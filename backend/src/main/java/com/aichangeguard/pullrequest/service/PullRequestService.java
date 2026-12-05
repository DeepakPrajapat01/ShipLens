package com.aichangeguard.pullrequest.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.orchestration.model.AnalysisRequest;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.model.AnalysisRunSummary;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
import com.aichangeguard.orchestration.service.AnalysisOrchestrationEngine;
import com.aichangeguard.pullrequest.model.PullRequestDetailDto;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.store.PullRequestStore;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.service.RepositoryManagementService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Service managing pull request tracking, query, and analysis triggering.
 */
@Service
public class PullRequestService {

    private static final Logger log = LoggerFactory.getLogger(PullRequestService.class);

    private final PullRequestStore pullRequestStore;
    private final AnalysisRunRepository runRepository;
    private final AnalysisOrchestrationEngine orchestrationEngine;
    private final RepositoryManagementService repositoryService;

    public PullRequestService(
            PullRequestStore pullRequestStore,
            AnalysisRunRepository runRepository,
            AnalysisOrchestrationEngine orchestrationEngine,
            RepositoryManagementService repositoryService
    ) {
        this.pullRequestStore = pullRequestStore;
        this.runRepository = runRepository;
        this.orchestrationEngine = orchestrationEngine;
        this.repositoryService = repositoryService;
    }

    public List<PullRequestSummaryDto> listPullRequests(String repositoryId, String state) {
        var principalOpt = com.aichangeguard.security.context.SecurityContext.getPrincipal();
        if (principalOpt.isEmpty()) {
            return List.of();
        }

        List<PullRequestSummaryDto> list = (repositoryId != null && !repositoryId.isBlank())
                ? pullRequestStore.findByRepositoryId(repositoryId)
                : pullRequestStore.findAll();

        if (!principalOpt.get().isAdmin()) {
            java.util.Set<String> ownedRepoIds = repositoryService.listRepositories(null).stream()
                    .map(ManagedRepository::id)
                    .collect(java.util.stream.Collectors.toSet());
            list = list.stream()
                    .filter(pr -> pr.repositoryId() != null && ownedRepoIds.contains(pr.repositoryId()))
                    .toList();
        }

        if (state != null && !state.isBlank()) {
            list = list.stream()
                    .filter(pr -> state.equalsIgnoreCase(pr.state()))
                    .toList();
        }

        return list;
    }

    public PullRequestDetailDto getPullRequest(String id) {
        PullRequestSummaryDto pr = pullRequestStore.findById(id)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "Pull request not found: " + id
                ));

        // Enforce parent repository ownership (throws 404 if not owned by caller)
        ManagedRepository repo = repositoryService.getRepository(pr.repositoryId());

        // Find associated analysis runs scoped to this repository
        List<AnalysisRunSummary> associatedRuns = runRepository.findAll().stream()
                .filter(run -> repo.repositoryPath().equalsIgnoreCase(run.repositoryPath()))
                .filter(run -> (run.baseRevision().equalsIgnoreCase(pr.baseSha()) && run.targetRevision().equalsIgnoreCase(pr.headSha()))
                        || (pr.latestRunId() != null && pr.latestRunId().equalsIgnoreCase(run.runId())))
                .map(AnalysisRunSummary::from)
                .toList();

        return new PullRequestDetailDto(pr, associatedRuns);
    }

    public PullRequestSummaryDto registerOrUpdatePullRequest(
            String id,
            String repositoryId,
            String repositoryFullName,
            int prNumber,
            String title,
            String baseRef,
            String baseSha,
            String headRef,
            String headSha,
            String authorLogin,
            String state
    ) {
        Instant now = Instant.now();
        Optional<PullRequestSummaryDto> existing = pullRequestStore.findById(id);

        PullRequestSummaryDto pr = new PullRequestSummaryDto(
                id,
                repositoryId,
                repositoryFullName,
                prNumber,
                title,
                baseRef,
                baseSha,
                headRef,
                headSha,
                authorLogin,
                state != null ? state : "OPEN",
                existing.map(PullRequestSummaryDto::latestRunId).orElse(null),
                existing.map(PullRequestSummaryDto::latestRiskLevel).orElse(null),
                existing.map(PullRequestSummaryDto::latestRiskScore).orElse(null),
                existing.map(PullRequestSummaryDto::createdAt).orElse(now),
                now
        );

        return pullRequestStore.save(pr);
    }

    public AnalysisRun triggerAnalysis(String id) {
        PullRequestSummaryDto pr = pullRequestStore.findById(id)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "Pull request not found: " + id
                ));

        // Resolve repository path
        ManagedRepository repo = repositoryService.getRepository(pr.repositoryId());

        AnalysisRequest request = new AnalysisRequest(
                repo.repositoryPath(),
                pr.baseSha(),
                pr.headSha()
        );

        AnalysisRun run = orchestrationEngine.submitAnalysis(request);

        // Associate latest run with this PR
        PullRequestSummaryDto updatedPr = pr.withLatestRun(run.runId(), null, null);
        pullRequestStore.save(updatedPr);

        log.info("Triggered analysis run {} for PR #{} ({})", run.runId(), pr.prNumber(), pr.repositoryFullName());
        return run;
    }
}

