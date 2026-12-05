package com.aichangeguard.integration.github.service;

import com.aichangeguard.integration.github.model.AnalysisJobState;
import com.aichangeguard.integration.github.model.PullRequestAnalysisJob;
import com.aichangeguard.orchestration.model.AnalysisRequest;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.model.AnalysisRunStatus;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
import com.aichangeguard.orchestration.service.AnalysisOrchestrationEngine;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.store.PullRequestStore;
import com.aichangeguard.repository.diff.service.GitCommandRunner;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.security.RepositoryProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

/**
 * Bridges validated GitHub pull request webhook jobs to {@link AnalysisOrchestrationEngine}.
 *
 * <p>Executes analysis asynchronously outside the webhook HTTP thread, binds {@link AnalysisRun}
 * ownership to the installation owner, handles GitHub repository cloning when needed, and prevents
 * stale results from older commits overwriting newer {@code synchronize} commits.</p>
 */
@Service
public class WebhookAnalysisOrchestrator {

    private static final Logger log = LoggerFactory.getLogger(WebhookAnalysisOrchestrator.class);

    private final PullRequestJobService jobService;
    private final PullRequestStore pullRequestStore;
    private final AnalysisRunRepository runRepository;
    private final AnalysisOrchestrationEngine orchestrationEngine;
    private final GitHubApiClient gitHubApiClient;
    private final GitCommandRunner gitCommandRunner;
    private final RepositoryProperties repositoryProperties;
    private final GitHubCheckFeedbackService checkFeedbackService;
    private final Executor asyncExecutor = Executors.newCachedThreadPool();

    // jobId -> runId mapping for supersession cancellation
    private final Map<String, String> jobToRunId = new ConcurrentHashMap<>();

    @Autowired
    public WebhookAnalysisOrchestrator(
            PullRequestJobService jobService,
            PullRequestStore pullRequestStore,
            AnalysisRunRepository runRepository,
            AnalysisOrchestrationEngine orchestrationEngine,
            GitHubApiClient gitHubApiClient,
            GitCommandRunner gitCommandRunner,
            RepositoryProperties repositoryProperties,
            @Autowired(required = false) GitHubCheckFeedbackService checkFeedbackService
    ) {
        this.jobService = jobService;
        this.pullRequestStore = pullRequestStore;
        this.runRepository = runRepository;
        this.orchestrationEngine = orchestrationEngine;
        this.gitHubApiClient = gitHubApiClient;
        this.gitCommandRunner = gitCommandRunner;
        this.repositoryProperties = repositoryProperties;
        this.checkFeedbackService = checkFeedbackService;
    }

    /**
     * Cancels an active/pending job and its underlying {@link AnalysisRun} when superseded by a newer commit.
     */
    public void supersedeJob(PullRequestAnalysisJob olderJob, String newerHeadSha) {
        if (olderJob == null) {
            return;
        }
        jobService.updateJobState(
                olderJob.jobId(),
                AnalysisJobState.CANCELLED,
                "Superseded by newer commit " + newerHeadSha
        );
        String runId = jobToRunId.get(olderJob.jobId());
        if (runId != null) {
            runRepository.findById(runId).ifPresent(run -> {
                if (run.status() == AnalysisRunStatus.PENDING || run.status() == AnalysisRunStatus.RUNNING) {
                    runRepository.save(run.withCancelled());
                }
            });
        }
    }

    /**
     * Dispatches asynchronous analysis for a validated webhook pull request job.
     */
    public CompletableFuture<Void> triggerAnalysisAsync(
            PullRequestAnalysisJob job,
            ManagedRepository managedRepo,
            String pullRequestId,
            String ownerId
    ) {
        return CompletableFuture.runAsync(() -> executeWebhookAnalysis(job, managedRepo, pullRequestId, ownerId), asyncExecutor);
    }

    void executeWebhookAnalysis(
            PullRequestAnalysisJob job,
            ManagedRepository managedRepo,
            String pullRequestId,
            String ownerId
    ) {
        if (isJobCancelled(job.jobId())) {
            return;
        }

        jobService.updateJobState(job.jobId(), AnalysisJobState.RUNNING, null);

        String runId = "run-" + UUID.randomUUID();
        jobToRunId.put(job.jobId(), runId);

        Path tempWorkspace = null;
        boolean cleanupWorkspace = false;

        try {
            Path localRepoPath = resolveLocalDirectory(managedRepo.repositoryPath());
            if (localRepoPath == null) {
                tempWorkspace = createWorkspaceDirectory(job.jobId());
                cleanupWorkspace = true;
                String token = gitHubApiClient.getInstallationAccessToken(job.installationId());
                gitCommandRunner.cloneAndFetchCommits(
                        job.repositoryFullName(),
                        tempWorkspace,
                        token,
                        job.baseSha(),
                        job.headSha()
                );
                localRepoPath = tempWorkspace;
            }

            if (isJobCancelled(job.jobId())) {
                return;
            }

            AnalysisRequest request = new AnalysisRequest(
                    localRepoPath.toAbsolutePath().toString(),
                    job.baseSha(),
                    job.headSha(),
                    false
            );

            AnalysisRun pendingRun = AnalysisRun.pending(runId, request, ownerId);
            runRepository.save(pendingRun);

            updatePullRequestRunIfCurrent(pullRequestId, job.headSha(), runId, null, null);
            if (checkFeedbackService != null) {
                checkFeedbackService.publishInProgress(job, managedRepo, pullRequestId, ownerId, runId);
            }

            AnalysisRun result = orchestrationEngine.executePipeline(runId, request);

            if (isJobCancelled(job.jobId())) {
                if (checkFeedbackService != null) {
                    checkFeedbackService.publishCompletion(job, managedRepo, pullRequestId, ownerId, result.withCancelled());
                }
                return;
            }

            if (result.status() == AnalysisRunStatus.COMPLETED) {
                jobService.updateJobState(job.jobId(), AnalysisJobState.COMPLETED, null);
                var riskLevel = result.riskReport() != null ? result.riskReport().riskLevel() : null;
                var riskScore = result.riskReport() != null ? result.riskReport().overallScore() : null;
                updatePullRequestRunIfCurrent(pullRequestId, job.headSha(), runId, riskLevel, riskScore);
            } else if (result.status() == AnalysisRunStatus.CANCELLED) {
                jobService.updateJobState(job.jobId(), AnalysisJobState.CANCELLED, result.errorMessage());
            } else {
                jobService.updateJobState(
                        job.jobId(),
                        AnalysisJobState.FAILED,
                        result.errorMessage() != null ? result.errorMessage() : "Analysis pipeline failed"
                );
            }

            if (checkFeedbackService != null) {
                checkFeedbackService.publishCompletion(job, managedRepo, pullRequestId, ownerId, result);
            }
        } catch (Exception e) {
            log.error("Webhook analysis failed for job {} (PR #{}): {}",
                    job.jobId(), job.pullRequestNumber(), e.getMessage());
            AnalysisRun failedRun = runRepository.findById(runId)
                    .map(run -> {
                        AnalysisRun f = run.withFailure(e.getMessage());
                        runRepository.save(f);
                        return f;
                    })
                    .orElseGet(() -> {
                        AnalysisRun f = AnalysisRun.pending(
                                runId,
                                new AnalysisRequest(managedRepo.repositoryPath(), job.baseSha(), job.headSha(), false),
                                ownerId
                        ).withFailure(e.getMessage());
                        runRepository.save(f);
                        return f;
                    });
            if (!isJobCancelled(job.jobId())) {
                jobService.updateJobState(job.jobId(), AnalysisJobState.FAILED, e.getMessage());
            }
            if (checkFeedbackService != null) {
                checkFeedbackService.publishCompletion(job, managedRepo, pullRequestId, ownerId, failedRun);
            }
        } finally {
            if (cleanupWorkspace && tempWorkspace != null) {
                deleteDirectoryQuietly(tempWorkspace);
            }
        }
    }

    private void updatePullRequestRunIfCurrent(
            String pullRequestId,
            String jobHeadSha,
            String runId,
            com.aichangeguard.risk.model.RiskLevel riskLevel,
            Integer riskScore
    ) {
        pullRequestStore.updateLatestRunIfHeadMatches(pullRequestId, jobHeadSha, runId, riskLevel, riskScore);
    }

    private boolean isJobCancelled(String jobId) {
        return jobService.getJob(jobId)
                .map(j -> j.state() == AnalysisJobState.CANCELLED)
                .orElse(false);
    }

    private Path resolveLocalDirectory(String repositoryPath) {
        if (repositoryPath == null || repositoryPath.isBlank()) {
            return null;
        }
        String lower = repositoryPath.trim().toLowerCase();
        if (lower.startsWith("http://") || lower.startsWith("https://") || lower.startsWith("git@")) {
            return null;
        }
        Path p = Path.of(repositoryPath);
        return Files.isDirectory(p) ? p : null;
    }

    private Path createWorkspaceDirectory(String jobId) throws IOException {
        Path base = Path.of(System.getProperty("java.io.tmpdir"));
        if (repositoryProperties != null && repositoryProperties.getAllowedBaseDirectories() != null) {
            for (String configured : repositoryProperties.getAllowedBaseDirectories()) {
                if (configured != null && !configured.isBlank()) {
                    Path candidate = Path.of(configured.trim());
                    if (Files.isDirectory(candidate)) {
                        base = candidate;
                        break;
                    }
                }
            }
        }
        Path workspace = base.resolve("changeguard-wh-" + jobId);
        Files.createDirectories(workspace);
        return workspace;
    }

    private void deleteDirectoryQuietly(Path root) {
        try (Stream<Path> walk = Files.walk(root)) {
            walk.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {}
            });
        } catch (IOException ignored) {}
    }
}
