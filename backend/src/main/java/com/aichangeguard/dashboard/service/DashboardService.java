package com.aichangeguard.dashboard.service;

import com.aichangeguard.dashboard.model.DashboardActivityItem;
import com.aichangeguard.dashboard.model.DashboardStatsResponse;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.model.AnalysisRunStatus;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.service.PullRequestService;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.service.RepositoryManagementService;
import com.aichangeguard.risk.model.RiskLevel;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Service calculating aggregate metrics and building activity feeds for the SaaS dashboard.
 */
@Service
public class DashboardService {

    private final RepositoryManagementService repositoryService;
    private final PullRequestService pullRequestService;
    private final AnalysisRunRepository runRepository;

    public DashboardService(
            RepositoryManagementService repositoryService,
            PullRequestService pullRequestService,
            AnalysisRunRepository runRepository
    ) {
        this.repositoryService = repositoryService;
        this.pullRequestService = pullRequestService;
        this.runRepository = runRepository;
    }

    public DashboardStatsResponse calculateStats() {
        List<ManagedRepository> repos = repositoryService.listRepositories(null);
        List<PullRequestSummaryDto> prs = pullRequestService.listPullRequests(null, null);
        List<AnalysisRun> runs = findRunsForCurrentUser();

        int activePrs = (int) prs.stream()
                .filter(pr -> "OPEN".equalsIgnoreCase(pr.state()))
                .count();

        int highRisk = 0;
        int modRisk = 0;
        int lowRisk = 0;
        int indRisk = 0;
        long totalDurationMs = 0;
        int completedWithDurationCount = 0;
        int runsWithTests = 0;
        int runsWithPassedTests = 0;

        for (AnalysisRun run : runs) {
            if (run.riskReport() != null) {
                RiskLevel level = run.riskReport().riskLevel();
                if (level == RiskLevel.HIGH) highRisk++;
                else if (level == RiskLevel.MODERATE) modRisk++;
                else if (level == RiskLevel.LOW) lowRisk++;
                else indRisk++;
            }

            if (run.startedAt() != null && run.completedAt() != null) {
                totalDurationMs += Duration.between(run.startedAt(), run.completedAt()).toMillis();
                completedWithDurationCount++;
            }

            if (run.testExecutionResult() != null) {
                runsWithTests++;
                if (run.testExecutionResult().failedCount() == 0 && run.testExecutionResult().passedCount() > 0) {
                    runsWithPassedTests++;
                }
            }
        }

        long avgDurationMs = completedWithDurationCount > 0 ? (totalDurationMs / completedWithDurationCount) : 0;
        double passRate = runsWithTests > 0 ? ((double) runsWithPassedTests / runsWithTests) * 100.0 : 100.0;

        return new DashboardStatsResponse(
                repos.size(),
                activePrs,
                runs.size(),
                highRisk,
                modRisk,
                lowRisk,
                indRisk,
                avgDurationMs,
                Math.round(passRate * 10.0) / 10.0,
                Instant.now()
        );
    }

    public List<DashboardActivityItem> getRecentActivity(int limit) {
        int boundedLimit = Math.max(1, Math.min(limit, 100));
        List<DashboardActivityItem> activities = new ArrayList<>();

        // Generate activities from analysis runs scoped to current tenant
        for (AnalysisRun run : findRunsForCurrentUser()) {
            String repoName = run.inspectionReport() != null && run.inspectionReport().projectName() != null
                    ? run.inspectionReport().projectName()
                    : run.repositoryPath();

            if (run.status() == AnalysisRunStatus.COMPLETED && run.riskReport() != null) {
                activities.add(new DashboardActivityItem(
                        "act-run-" + run.runId(),
                        "ANALYSIS_COMPLETED",
                        "Risk Analysis Completed",
                        String.format("Assessed %s (%s..%s) as %s risk (score: %d/100)",
                                repoName,
                                run.baseRevision().substring(0, Math.min(7, run.baseRevision().length())),
                                run.targetRevision().substring(0, Math.min(7, run.targetRevision().length())),
                                run.riskReport().riskLevel(),
                                run.riskReport().overallScore()),
                        run.repositoryPath(),
                        repoName,
                        run.runId(),
                        null,
                        run.riskReport().riskLevel(),
                        run.completedAt() != null ? run.completedAt() : run.createdAt()
                ));

                if (run.riskReport().riskLevel() == RiskLevel.HIGH) {
                    activities.add(new DashboardActivityItem(
                            "act-high-" + run.runId(),
                            "HIGH_RISK_DETECTED",
                            "High Production Risk Detected",
                            String.format("Identified %d risk findings in %s requiring review",
                                    run.riskReport().findings().size(), repoName),
                            run.repositoryPath(),
                            repoName,
                            run.runId(),
                            null,
                            RiskLevel.HIGH,
                            run.completedAt() != null ? run.completedAt() : run.createdAt()
                    ));
                }
            } else if (run.status() == AnalysisRunStatus.FAILED) {
                activities.add(new DashboardActivityItem(
                        "act-fail-" + run.runId(),
                        "ANALYSIS_FAILED",
                        "Analysis Pipeline Interrupted",
                        run.errorMessage() != null ? run.errorMessage() : "Pipeline execution failed",
                        run.repositoryPath(),
                        repoName,
                        run.runId(),
                        null,
                        RiskLevel.INDETERMINATE,
                        run.completedAt() != null ? run.completedAt() : run.createdAt()
                ));
            }
        }

        // Generate activities from pull requests
        for (PullRequestSummaryDto pr : pullRequestService.listPullRequests(null, null)) {
            activities.add(new DashboardActivityItem(
                    "act-pr-" + pr.id(),
                    "PR_OPENED",
                    "Pull Request Tracked",
                    String.format("PR #%d '%s' opened by %s", pr.prNumber(), pr.title(), pr.authorLogin() != null ? pr.authorLogin() : "contributor"),
                    pr.repositoryId(),
                    pr.repositoryFullName(),
                    pr.latestRunId(),
                    pr.prNumber(),
                    pr.latestRiskLevel(),
                    pr.createdAt()
            ));
        }

        return activities.stream()
                .sorted(Comparator.comparing(DashboardActivityItem::timestamp).reversed())
                .limit(boundedLimit)
                .toList();
    }

    private List<AnalysisRun> findRunsForCurrentUser() {
        var principalOpt = com.aichangeguard.security.context.SecurityContext.getPrincipal();
        if (principalOpt.isEmpty()) {
            return List.of();
        }
        var principal = principalOpt.get();
        List<AnalysisRun> all = runRepository.findAll();
        if (principal.isAdmin()) {
            return all;
        }
        return all.stream()
                .filter(run -> run.ownerId() != null && principal.id().equals(run.ownerId()))
                .toList();
    }
}
