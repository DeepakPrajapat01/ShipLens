package com.aichangeguard.integration.github.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.GitHubCheckRunPayload;
import com.aichangeguard.integration.github.model.GitHubCheckRunPayload.Annotation;
import com.aichangeguard.integration.github.model.GitHubCheckRunPayload.Output;
import com.aichangeguard.integration.github.model.GitHubCheckRunRecord;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.model.PullRequestAnalysisJob;
import com.aichangeguard.integration.github.store.GitHubCheckRunStore;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.model.AnalysisRunStatus;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.store.PullRequestStore;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.risk.model.NormalizedRiskFinding;
import com.aichangeguard.risk.model.RiskLevel;
import com.aichangeguard.risk.model.RiskReport;
import com.aichangeguard.risk.model.RiskSeverity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Publishes AI ChangeGuard analysis lifecycle and risk findings to GitHub Pull Requests
 * via the GitHub Checks API, with stale-commit protection, annotation batching, and retry state.
 */
@Service
public class GitHubCheckFeedbackService {

    public static final String CHECK_NAME = "AI ChangeGuard Risk Analysis";
    public static final int MAX_ANNOTATIONS_PER_REQUEST = 50;
    private static final int MAX_TRANSIENT_ATTEMPTS = 3;

    private static final Logger log = LoggerFactory.getLogger(GitHubCheckFeedbackService.class);

    private final GitHubApiClient gitHubApiClient;
    private final GitHubInstallationManager installationManager;
    private final GitHubCheckRunStore checkRunStore;
    private final PullRequestStore pullRequestStore;
    private final GitHubAppProperties properties;

    public GitHubCheckFeedbackService(
            GitHubApiClient gitHubApiClient,
            GitHubInstallationManager installationManager,
            GitHubCheckRunStore checkRunStore,
            PullRequestStore pullRequestStore,
            GitHubAppProperties properties
    ) {
        this.gitHubApiClient = gitHubApiClient;
        this.installationManager = installationManager;
        this.checkRunStore = checkRunStore;
        this.pullRequestStore = pullRequestStore;
        this.properties = properties;
    }

    /**
     * Publishes an {@code in_progress} GitHub Check Run when analysis begins.
     * Failures are recorded in {@link GitHubCheckRunStore} without aborting the analysis pipeline.
     */
    public void publishInProgress(
            PullRequestAnalysisJob job,
            ManagedRepository repo,
            String pullRequestId,
            String ownerId,
            String runId
    ) {
        if (!isAuthorizedForFeedback(job, repo, ownerId)) {
            return;
        }
        if (isStaleCommit(pullRequestId, job.headSha())) {
            log.debug("Skipping in_progress Check Run for stale commit {} on PR #{}", job.headSha(), job.pullRequestNumber());
            return;
        }

        Optional<GitHubCheckRunRecord> existingOpt = checkRunStore.findByRepoShaAndName(
                job.repositoryFullName(), job.headSha(), CHECK_NAME
        );
        if (existingOpt.isPresent() && existingOpt.get().checkRunId() != null) {
            return;
        }

        String detailsUrl = buildDetailsUrl(runId);
        GitHubCheckRunPayload payload = new GitHubCheckRunPayload(
                CHECK_NAME,
                job.headSha(),
                detailsUrl,
                runId,
                "in_progress",
                null,
                Instant.now().toString(),
                null,
                new Output(
                        "Analysis in progress",
                        "AI ChangeGuard is analyzing commit `" + shortSha(job.headSha()) + "` for production risks.",
                        null,
                        null
                )
        );

        Instant now = Instant.now();
        String recordId = existingOpt.map(GitHubCheckRunRecord::id)
                .orElseGet(() -> "chk-" + UUID.randomUUID().toString().substring(0, 8));
        int prevAttempts = existingOpt.map(GitHubCheckRunRecord::attemptCount).orElse(0);
        Instant createdAt = existingOpt.map(GitHubCheckRunRecord::createdAt).orElse(now);

        try {
            long checkRunId = executeWithRetry(() ->
                    gitHubApiClient.createCheckRun(job.installationId(), job.repositoryFullName(), payload)
            );
            checkRunStore.save(new GitHubCheckRunRecord(
                    recordId,
                    job.installationId(),
                    ownerId,
                    job.repositoryFullName(),
                    job.pullRequestNumber(),
                    job.headSha(),
                    runId,
                    checkRunId,
                    CHECK_NAME,
                    "in_progress",
                    null,
                    "IN_PROGRESS_PUBLISHED",
                    prevAttempts + 1,
                    null,
                    createdAt,
                    Instant.now()
            ));
        } catch (Exception e) {
            log.warn("Failed to publish in_progress Check Run for {}@{}: {}",
                    job.repositoryFullName(), shortSha(job.headSha()), e.getMessage());
            checkRunStore.save(new GitHubCheckRunRecord(
                    recordId,
                    job.installationId(),
                    ownerId,
                    job.repositoryFullName(),
                    job.pullRequestNumber(),
                    job.headSha(),
                    runId,
                    null,
                    CHECK_NAME,
                    "in_progress",
                    null,
                    "FAILED",
                    prevAttempts + 1,
                    e.getMessage(),
                    createdAt,
                    Instant.now()
            ));
        }
    }

    /**
     * Publishes final completion status, conclusion, risk summary, and batched annotations
     * to GitHub Checks API for the analyzed commit SHA.
     */
    public GitHubCheckRunRecord publishCompletion(
            PullRequestAnalysisJob job,
            ManagedRepository repo,
            String pullRequestId,
            String ownerId,
            AnalysisRun run
    ) {
        if (!isAuthorizedForFeedback(job, repo, ownerId)) {
            return null;
        }

        if (isStaleCommit(pullRequestId, job.headSha()) && run.status() != AnalysisRunStatus.CANCELLED) {
            log.info("Skipping Check Run completion for stale commit {} (PR #{} moved to newer head SHA)",
                    shortSha(job.headSha()), job.pullRequestNumber());
            return null;
        }

        String conclusion = mapConclusion(run);
        Optional<GitHubCheckRunRecord> existingOpt = checkRunStore.findByRepoShaAndName(
                job.repositoryFullName(), job.headSha(), CHECK_NAME
        );

        // Idempotency: do not duplicate if already published with the same completed conclusion for this run
        if (existingOpt.isPresent()) {
            GitHubCheckRunRecord existing = existingOpt.get();
            if ("PUBLISHED".equals(existing.publicationState())
                    && "completed".equals(existing.status())
                    && conclusion.equals(existing.conclusion())
                    && run.runId().equals(existing.runId())) {
                log.debug("Check Run already published for {}@{} (run {})",
                        job.repositoryFullName(), shortSha(job.headSha()), run.runId());
                return existing;
            }
        }

        return publishToGitHub(
                existingOpt.orElse(null),
                job.installationId(),
                ownerId,
                job.repositoryFullName(),
                job.pullRequestNumber(),
                job.headSha(),
                run,
                conclusion
        );
    }

    /**
     * Safely retries a previously failed Check Run publication using its persisted record and {@link AnalysisRun}.
     */
    public GitHubCheckRunRecord retryFailedCheckRun(String checkRecordId, AnalysisRun run) {
        GitHubCheckRunRecord existing = checkRunStore.findById(checkRecordId)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND, "Check run record not found: " + checkRecordId
                ));

        if (!isInstallationActiveAndOwned(existing.installationId(), existing.ownerId(), existing.repositoryFullName())) {
            throw new ChangeGuardException(ErrorCode.FORBIDDEN, "Installation or repository no longer authorized");
        }

        String conclusion = mapConclusion(run);
        return publishToGitHub(
                existing,
                existing.installationId(),
                existing.ownerId(),
                existing.repositoryFullName(),
                existing.pullRequestNumber(),
                existing.headSha(),
                run,
                conclusion
        );
    }

    private GitHubCheckRunRecord publishToGitHub(
            GitHubCheckRunRecord existing,
            long installationId,
            String ownerId,
            String repoFullName,
            int prNumber,
            String headSha,
            AnalysisRun run,
            String conclusion
    ) {
        String detailsUrl = buildDetailsUrl(run.runId());
        String title = buildTitle(run);
        String summary = buildSummary(run, headSha, detailsUrl);
        List<Annotation> allAnnotations = buildAnnotations(run.riskReport());
        List<List<Annotation>> batches = partitionAnnotations(allAnnotations, MAX_ANNOTATIONS_PER_REQUEST);

        List<Annotation> firstBatch = batches.isEmpty() ? Collections.emptyList() : batches.get(0);
        String completedAt = Instant.now().toString();

        Instant now = Instant.now();
        String recordId = existing != null ? existing.id() : "chk-" + UUID.randomUUID().toString().substring(0, 8);
        Long knownCheckRunId = existing != null ? existing.checkRunId() : null;
        int attempts = existing != null ? existing.attemptCount() : 0;
        Instant createdAt = existing != null ? existing.createdAt() : now;

        try {
            long checkRunId;
            GitHubCheckRunPayload completionPayload = new GitHubCheckRunPayload(
                    CHECK_NAME,
                    headSha,
                    detailsUrl,
                    run.runId(),
                    "completed",
                    conclusion,
                    run.startedAt() != null ? run.startedAt().toString() : null,
                    completedAt,
                    new Output(title, summary, null, firstBatch.isEmpty() ? null : firstBatch)
            );

            if (knownCheckRunId != null) {
                executeWithRetry(() -> {
                    gitHubApiClient.updateCheckRun(installationId, repoFullName, knownCheckRunId, completionPayload);
                    return knownCheckRunId;
                });
                checkRunId = knownCheckRunId;
            } else {
                checkRunId = executeWithRetry(() ->
                        gitHubApiClient.createCheckRun(installationId, repoFullName, completionPayload)
                );
            }

            // Send remaining annotation batches (50 per PATCH) if > 50 annotations
            for (int i = 1; i < batches.size(); i++) {
                List<Annotation> batch = batches.get(i);
                GitHubCheckRunPayload batchPayload = new GitHubCheckRunPayload(
                        CHECK_NAME,
                        headSha,
                        detailsUrl,
                        run.runId(),
                        "completed",
                        conclusion,
                        null,
                        completedAt,
                        new Output(title, summary, null, batch)
                );
                long targetCheckId = checkRunId;
                executeWithRetry(() -> {
                    gitHubApiClient.updateCheckRun(installationId, repoFullName, targetCheckId, batchPayload);
                    return targetCheckId;
                });
            }

            return checkRunStore.save(new GitHubCheckRunRecord(
                    recordId,
                    installationId,
                    ownerId,
                    repoFullName,
                    prNumber,
                    headSha,
                    run.runId(),
                    checkRunId,
                    CHECK_NAME,
                    "completed",
                    conclusion,
                    "PUBLISHED",
                    attempts + 1,
                    null,
                    createdAt,
                    Instant.now()
            ));
        } catch (Exception e) {
            log.warn("Failed to publish Check Run completion for {}@{} (run {}): {}",
                    repoFullName, shortSha(headSha), run.runId(), e.getMessage());
            return checkRunStore.save(new GitHubCheckRunRecord(
                    recordId,
                    installationId,
                    ownerId,
                    repoFullName,
                    prNumber,
                    headSha,
                    run.runId(),
                    knownCheckRunId,
                    CHECK_NAME,
                    "completed",
                    conclusion,
                    "FAILED",
                    attempts + 1,
                    e.getMessage(),
                    createdAt,
                    Instant.now()
            ));
        }
    }

    String mapConclusion(AnalysisRun run) {
        if (run.status() == AnalysisRunStatus.FAILED) {
            return "failure";
        }
        if (run.status() == AnalysisRunStatus.CANCELLED) {
            return "neutral";
        }
        RiskReport report = run.riskReport();
        if (report == null || report.riskLevel() == null) {
            return "neutral";
        }
        return switch (report.riskLevel()) {
            case LOW -> "success";
            case MODERATE, INDETERMINATE -> "neutral";
            case HIGH -> "failure";
        };
    }

    String buildTitle(AnalysisRun run) {
        if (run.status() == AnalysisRunStatus.FAILED) {
            return "Analysis Failed";
        }
        if (run.status() == AnalysisRunStatus.CANCELLED) {
            return "Analysis Cancelled / Superseded";
        }
        RiskReport report = run.riskReport();
        if (report == null) {
            return "Analysis Completed (No Risk Report)";
        }
        int count = report.totalFindingsCount();
        return String.format("%s Risk (Score: %d/100) — %d %s",
                report.riskLevel(),
                report.overallScore(),
                count,
                count == 1 ? "finding" : "findings");
    }

    String buildSummary(AnalysisRun run, String headSha, String detailsUrl) {
        StringBuilder sb = new StringBuilder();
        sb.append("### AI ChangeGuard Production Risk Assessment\n\n");
        sb.append("- **Commit:** `").append(shortSha(headSha)).append("`\n");
        sb.append("- **Status:** `").append(run.status()).append("`\n");
        sb.append("- **Detailed Report:** [View in AI ChangeGuard](").append(detailsUrl).append(")\n\n");

        if (run.status() == AnalysisRunStatus.FAILED) {
            sb.append("**Failure Reason:** ")
                    .append(run.errorMessage() != null ? run.errorMessage() : "Analysis pipeline failed")
                    .append("\n");
            return sb.toString();
        }
        if (run.status() == AnalysisRunStatus.CANCELLED) {
            sb.append(run.errorMessage() != null ? run.errorMessage() : "Analysis was cancelled or superseded by a newer commit.")
                    .append("\n");
            return sb.toString();
        }

        RiskReport report = run.riskReport();
        if (report == null) {
            sb.append("Analysis completed without a structured risk report.\n");
            return sb.toString();
        }

        sb.append("- **Risk Classification:** **").append(report.riskLevel()).append("**\n");
        sb.append("- **Overall Risk Score:** **").append(report.overallScore()).append(" / 100**\n\n");

        Map<RiskSeverity, Integer> counts = new EnumMap<>(RiskSeverity.class);
        for (RiskSeverity sev : RiskSeverity.values()) {
            counts.put(sev, 0);
        }
        if (report.findings() != null) {
            for (NormalizedRiskFinding f : report.findings()) {
                if (f.severity() != null) {
                    counts.merge(f.severity(), 1, Integer::sum);
                }
            }
        }

        sb.append("#### Findings by Severity\n");
        sb.append("| Critical | High | Medium | Low | Info |\n");
        sb.append("| :---: | :---: | :---: | :---: | :---: |\n");
        sb.append(String.format("| %d | %d | %d | %d | %d |\n\n",
                counts.get(RiskSeverity.CRITICAL),
                counts.get(RiskSeverity.HIGH),
                counts.get(RiskSeverity.MEDIUM),
                counts.get(RiskSeverity.LOW),
                counts.get(RiskSeverity.INFO)));

        if (report.findings() != null && !report.findings().isEmpty()) {
            sb.append("#### Primary Risks\n");
            int limit = Math.min(10, report.findings().size());
            for (int i = 0; i < limit; i++) {
                NormalizedRiskFinding f = report.findings().get(i);
                sb.append("- **[").append(f.severity()).append("] ").append(f.title()).append("**");
                if (f.sourceFile() != null && !f.sourceFile().isBlank()) {
                    sb.append(" (`").append(normalizePath(f.sourceFile()));
                    if (f.sourceLine() != null && f.sourceLine() > 0) {
                        sb.append(":").append(f.sourceLine());
                    }
                    sb.append("`)");
                }
                if (f.description() != null && !f.description().isBlank()) {
                    sb.append(" — ").append(f.description());
                }
                sb.append("\n");
            }
            if (report.findings().size() > limit) {
                sb.append("- _...and ").append(report.findings().size() - limit).append(" more findings in the full report._\n");
            }
        } else {
            sb.append("No risk findings were detected for this commit.\n");
        }

        return sb.toString();
    }

    List<Annotation> buildAnnotations(RiskReport report) {
        if (report == null || report.findings() == null || report.findings().isEmpty()) {
            return Collections.emptyList();
        }
        List<Annotation> annotations = new ArrayList<>();
        for (NormalizedRiskFinding finding : report.findings()) {
            if (finding.sourceFile() == null || finding.sourceFile().isBlank()) {
                continue;
            }
            String path = normalizePath(finding.sourceFile());
            int line = (finding.sourceLine() != null && finding.sourceLine() > 0) ? finding.sourceLine() : 1;
            String level = mapAnnotationLevel(finding.severity());
            String title = truncate("[" + finding.severity() + "] " + (finding.title() != null ? finding.title() : "Risk Finding"), 255);
            String message = finding.description() != null && !finding.description().isBlank()
                    ? finding.description()
                    : title;
            if (finding.evidenceReference() != null && !finding.evidenceReference().isBlank()) {
                message = message + " (Evidence: " + finding.evidenceReference() + ")";
            }
            annotations.add(new Annotation(path, line, line, level, truncate(message, 4000), title));
        }
        return annotations;
    }

    private List<List<Annotation>> partitionAnnotations(List<Annotation> all, int batchSize) {
        if (all.isEmpty()) {
            return Collections.emptyList();
        }
        List<List<Annotation>> batches = new ArrayList<>();
        for (int i = 0; i < all.size(); i += batchSize) {
            batches.add(all.subList(i, Math.min(i + batchSize, all.size())));
        }
        return batches;
    }

    private String mapAnnotationLevel(RiskSeverity severity) {
        if (severity == null) {
            return "notice";
        }
        return switch (severity) {
            case CRITICAL, HIGH -> "failure";
            case MEDIUM -> "warning";
            case LOW, INFO -> "notice";
        };
    }

    private boolean isAuthorizedForFeedback(PullRequestAnalysisJob job, ManagedRepository repo, String ownerId) {
        if (job == null || repo == null || ownerId == null || ownerId.isBlank()) {
            return false;
        }
        if (!ownerId.equals(repo.ownerId())) {
            log.warn("Rejected Check Run feedback for cross-tenant repository {} (expected owner {})",
                    repo.id(), ownerId);
            return false;
        }
        return isInstallationActiveAndOwned(job.installationId(), ownerId, job.repositoryFullName());
    }

    private boolean isInstallationActiveAndOwned(Long installationId, String ownerId, String repoFullName) {
        if (installationId == null || ownerId == null) {
            return false;
        }
        Optional<GitHubInstallation> instOpt = installationManager.getInstallation(installationId);
        if (instOpt.isEmpty()) {
            return false;
        }
        GitHubInstallation inst = instOpt.get();
        return inst.active()
                && ownerId.equals(inst.ownerId())
                && inst.allowsRepository(repoFullName);
    }

    private boolean isStaleCommit(String pullRequestId, String headSha) {
        if (pullRequestId == null || headSha == null) {
            return false;
        }
        Optional<PullRequestSummaryDto> prOpt = pullRequestStore.findById(pullRequestId);
        return prOpt.isPresent()
                && prOpt.get().headSha() != null
                && !headSha.equalsIgnoreCase(prOpt.get().headSha());
    }

    private <T> T executeWithRetry(CheckApiCall<T> call) {
        ChangeGuardException lastEx = null;
        for (int attempt = 1; attempt <= MAX_TRANSIENT_ATTEMPTS; attempt++) {
            try {
                return call.execute();
            } catch (ChangeGuardException cge) {
                lastEx = cge;
                // Do not retry non-transient client/permission/not-found errors
                if (cge.getErrorCode() == ErrorCode.FORBIDDEN
                        || cge.getErrorCode() == ErrorCode.RESOURCE_NOT_FOUND
                        || cge.getErrorCode() == ErrorCode.INVALID_REQUEST
                        || cge.getErrorCode() == ErrorCode.UNAUTHORIZED) {
                    throw cge;
                }
                if (attempt < MAX_TRANSIENT_ATTEMPTS) {
                    try {
                        Thread.sleep(50L * attempt);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        throw cge;
                    }
                }
            }
        }
        throw lastEx != null ? lastEx : new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub Checks API call failed");
    }

    @FunctionalInterface
    private interface CheckApiCall<T> {
        T execute();
    }

    private String buildDetailsUrl(String runId) {
        String base = properties != null && properties.getFrontendBaseUrl() != null && !properties.getFrontendBaseUrl().isBlank()
                ? properties.getFrontendBaseUrl().replaceAll("/+$", "")
                : "https://aiguard-six.vercel.app";
        return base + "/analysis/" + runId;
    }

    private String normalizePath(String rawPath) {
        String normalized = rawPath.replace('\\', '/').trim();
        while (normalized.startsWith("/")) {
            normalized = normalized.substring(1);
        }
        return normalized;
    }

    private String shortSha(String sha) {
        if (sha == null) return "unknown";
        return sha.length() > 7 ? sha.substring(0, 7) : sha;
    }

    private String truncate(String s, int maxLen) {
        if (s == null) return null;
        return s.length() > maxLen ? s.substring(0, maxLen) : s;
    }
}
