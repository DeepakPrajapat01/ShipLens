package com.aichangeguard.integration.github.service;

import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.AnalysisJobState;
import com.aichangeguard.integration.github.model.GitHubCheckRunPayload;
import com.aichangeguard.integration.github.model.GitHubCheckRunRecord;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.model.PullRequestAnalysisJob;
import com.aichangeguard.integration.github.store.GitHubCheckRunStore;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.model.AnalysisRunStatus;
import com.aichangeguard.orchestration.model.AnalysisStage;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.store.PullRequestStore;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.risk.model.AnalysisCompleteness;
import com.aichangeguard.risk.model.EvidenceConfidence;
import com.aichangeguard.risk.model.NormalizedRiskFinding;
import com.aichangeguard.risk.model.RiskCategory;
import com.aichangeguard.risk.model.RiskLevel;
import com.aichangeguard.risk.model.RiskReport;
import com.aichangeguard.risk.model.RiskSeverity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SpringBootTest
@ActiveProfiles("test")
class GitHubCheckFeedbackServiceTest {

    private static final String OWNER_ID = "usr-check-1";
    private static final long INSTALLATION_ID = 7777L;
    private static final String REPO_FULL_NAME = "acme/payments";
    private static final String HEAD_SHA = "headsha111222333";
    private static final String PR_ID = "pr-1";
    private static final String RUN_ID = "run-1";

    private GitHubApiClient apiClient;
    private GitHubInstallationManager installationManager;
    @Autowired
    private GitHubCheckRunStore checkRunStore;
    private PullRequestStore pullRequestStore;
    private GitHubAppProperties properties;
    private GitHubCheckFeedbackService feedbackService;

    @BeforeEach
    void setUp() {
        checkRunStore.clear();
        apiClient = mock(GitHubApiClient.class);
        installationManager = mock(GitHubInstallationManager.class);
        pullRequestStore = mock(PullRequestStore.class);
        properties = new GitHubAppProperties();
        properties.setFrontendBaseUrl("https://aiguard-six.vercel.app");

        feedbackService = new GitHubCheckFeedbackService(
                apiClient,
                installationManager,
                checkRunStore,
                pullRequestStore,
                properties
        );

        when(installationManager.getInstallation(INSTALLATION_ID)).thenReturn(Optional.of(
                new GitHubInstallation(
                        INSTALLATION_ID,
                        "acme",
                        "Organization",
                        "selected",
                        true,
                        Set.of(REPO_FULL_NAME),
                        Instant.now(),
                        Instant.now(),
                        OWNER_ID
                )
        ));
        when(pullRequestStore.findById(PR_ID)).thenReturn(Optional.of(prWithHeadSha(HEAD_SHA)));
    }

    @Test
    @DisplayName("Publishes in_progress Check Run and updates same checkRunId on completion")
    void publishInProgressThenCompletionUpdatesSameCheckRun() {
        when(apiClient.createCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), any())).thenReturn(9001L);

        PullRequestAnalysisJob job = sampleJob(HEAD_SHA);
        ManagedRepository repo = sampleRepo(OWNER_ID);

        feedbackService.publishInProgress(job, repo, PR_ID, OWNER_ID, RUN_ID);

        ArgumentCaptor<GitHubCheckRunPayload> createCaptor = ArgumentCaptor.forClass(GitHubCheckRunPayload.class);
        verify(apiClient).createCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), createCaptor.capture());
        GitHubCheckRunPayload createdPayload = createCaptor.getValue();
        assertThat(createdPayload.name()).isEqualTo(GitHubCheckFeedbackService.CHECK_NAME);
        assertThat(createdPayload.headSha()).isEqualTo(HEAD_SHA);
        assertThat(createdPayload.status()).isEqualTo("in_progress");
        assertThat(createdPayload.conclusion()).isNull();
        assertThat(createdPayload.detailsUrl()).isEqualTo("https://aiguard-six.vercel.app/analysis/run-1");

        AnalysisRun completedRun = sampleRun(AnalysisRunStatus.COMPLETED, RiskLevel.LOW, 15, List.of());
        GitHubCheckRunRecord record = feedbackService.publishCompletion(job, repo, PR_ID, OWNER_ID, completedRun);

        assertThat(record.checkRunId()).isEqualTo(9001L);
        assertThat(record.status()).isEqualTo("completed");
        assertThat(record.conclusion()).isEqualTo("success");
        assertThat(record.publicationState()).isEqualTo("PUBLISHED");

        ArgumentCaptor<GitHubCheckRunPayload> updateCaptor = ArgumentCaptor.forClass(GitHubCheckRunPayload.class);
        verify(apiClient).updateCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), eq(9001L), updateCaptor.capture());
        GitHubCheckRunPayload updated = updateCaptor.getValue();
        assertThat(updated.status()).isEqualTo("completed");
        assertThat(updated.conclusion()).isEqualTo("success");
        assertThat(updated.output().summary()).contains("**Overall Risk Score:** **15 / 100**");
        assertThat(updated.output().summary()).contains("https://aiguard-six.vercel.app/analysis/run-1");
    }

    @Test
    @DisplayName("Maps MODERATE -> neutral, HIGH -> failure, FAILED -> failure, CANCELLED -> neutral")
    void mapsConclusionsAccurately() {
        when(apiClient.createCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), any()))
                .thenReturn(101L, 102L, 103L, 104L);

        ManagedRepository repo = sampleRepo(OWNER_ID);

        checkRunStore.clear();
        GitHubCheckRunRecord moderate = feedbackService.publishCompletion(
                sampleJob(HEAD_SHA), repo, PR_ID, OWNER_ID,
                sampleRun(AnalysisRunStatus.COMPLETED, RiskLevel.MODERATE, 48, List.of())
        );
        assertThat(moderate.conclusion()).isEqualTo("neutral");

        checkRunStore.clear();
        GitHubCheckRunRecord high = feedbackService.publishCompletion(
                sampleJob(HEAD_SHA), repo, PR_ID, OWNER_ID,
                sampleRun(AnalysisRunStatus.COMPLETED, RiskLevel.HIGH, 82, List.of())
        );
        assertThat(high.conclusion()).isEqualTo("failure");

        checkRunStore.clear();
        GitHubCheckRunRecord failed = feedbackService.publishCompletion(
                sampleJob(HEAD_SHA), repo, PR_ID, OWNER_ID,
                failedRun("Container timed out")
        );
        assertThat(failed.conclusion()).isEqualTo("failure");

        checkRunStore.clear();
        GitHubCheckRunRecord cancelled = feedbackService.publishCompletion(
                sampleJob(HEAD_SHA), repo, PR_ID, OWNER_ID,
                sampleRun(AnalysisRunStatus.CANCELLED, RiskLevel.LOW, 0, List.of())
        );
        assertThat(cancelled.conclusion()).isEqualTo("neutral");
    }

    @Test
    @DisplayName("Batches annotations in chunks of 50 and skips findings without sourceFile")
    void batchesLargeAnnotationsAndSkipsMissingLocation() {
        when(apiClient.createCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), any())).thenReturn(5001L);

        List<NormalizedRiskFinding> findings = new ArrayList<>();
        findings.add(new NormalizedRiskFinding(
                "fp-missing", RiskCategory.CODE_CHANGE_COMPLEXITY, RiskSeverity.MEDIUM, EvidenceConfidence.MEDIUM,
                "Missing file location finding", "No file path attached",
                null, null, null, null, "ref", true, 5, 1
        ));
        for (int i = 1; i <= 65; i++) {
            findings.add(new NormalizedRiskFinding(
                    "fp-" + i, RiskCategory.DATABASE_IMPACT, i <= 5 ? RiskSeverity.HIGH : RiskSeverity.LOW, EvidenceConfidence.HIGH,
                    "Finding #" + i, "Detail for finding " + i,
                    "src/main/java/App" + i + ".java", i, null, null, "ev-" + i, true, 10, 1
            ));
        }

        AnalysisRun run = sampleRun(AnalysisRunStatus.COMPLETED, RiskLevel.HIGH, 88, findings);
        GitHubCheckRunRecord record = feedbackService.publishCompletion(
                sampleJob(HEAD_SHA), sampleRepo(OWNER_ID), PR_ID, OWNER_ID, run
        );

        assertThat(record.publicationState()).isEqualTo("PUBLISHED");

        ArgumentCaptor<GitHubCheckRunPayload> createCaptor = ArgumentCaptor.forClass(GitHubCheckRunPayload.class);
        verify(apiClient).createCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), createCaptor.capture());
        assertThat(createCaptor.getValue().output().annotations()).hasSize(50);

        ArgumentCaptor<GitHubCheckRunPayload> patchCaptor = ArgumentCaptor.forClass(GitHubCheckRunPayload.class);
        verify(apiClient, times(1)).updateCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), eq(5001L), patchCaptor.capture());
        assertThat(patchCaptor.getValue().output().annotations()).hasSize(15);
    }

    @Test
    @DisplayName("Ignores duplicate completion events once Check Run is PUBLISHED")
    void duplicateCompletionIsIdempotent() {
        when(apiClient.createCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), any())).thenReturn(6001L);

        PullRequestAnalysisJob job = sampleJob(HEAD_SHA);
        ManagedRepository repo = sampleRepo(OWNER_ID);
        AnalysisRun run = sampleRun(AnalysisRunStatus.COMPLETED, RiskLevel.LOW, 10, List.of());

        feedbackService.publishCompletion(job, repo, PR_ID, OWNER_ID, run);
        feedbackService.publishCompletion(job, repo, PR_ID, OWNER_ID, run);

        verify(apiClient, times(1)).createCheckRun(anyLong(), anyString(), any());
        verify(apiClient, never()).updateCheckRun(anyLong(), anyString(), anyLong(), any());
    }

    @Test
    @DisplayName("Skips stale commit when PullRequestStore already tracks a newer headSha")
    void skipsStaleCommitWhenNewerHeadShaExists() {
        when(pullRequestStore.findById(PR_ID)).thenReturn(Optional.of(prWithHeadSha("newer-sha-999")));

        GitHubCheckRunRecord record = feedbackService.publishCompletion(
                sampleJob(HEAD_SHA),
                sampleRepo(OWNER_ID),
                PR_ID,
                OWNER_ID,
                sampleRun(AnalysisRunStatus.COMPLETED, RiskLevel.HIGH, 90, List.of())
        );

        assertThat(record).isNull();
        verify(apiClient, never()).createCheckRun(anyLong(), anyString(), any());
        verify(apiClient, never()).updateCheckRun(anyLong(), anyString(), anyLong(), any());
    }

    @Test
    @DisplayName("Rejects cross-tenant repository feedback publication")
    void rejectsCrossTenantFeedback() {
        ManagedRepository otherOwnersRepo = sampleRepo("usr-other-tenant");

        GitHubCheckRunRecord record = feedbackService.publishCompletion(
                sampleJob(HEAD_SHA),
                otherOwnersRepo,
                PR_ID,
                OWNER_ID,
                sampleRun(AnalysisRunStatus.COMPLETED, RiskLevel.LOW, 5, List.of())
        );

        assertThat(record).isNull();
        verify(apiClient, never()).createCheckRun(anyLong(), anyString(), any());
    }

    @Test
    @DisplayName("Records FAILED publication state on GitHub API error and succeeds on retry")
    void recordsFailureAndSupportsRetry() {
        doThrow(new RuntimeException("503 Service Unavailable"))
                .when(apiClient).createCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), any());

        AnalysisRun run = sampleRun(AnalysisRunStatus.COMPLETED, RiskLevel.LOW, 12, List.of());
        GitHubCheckRunRecord failedRecord = feedbackService.publishCompletion(
                sampleJob(HEAD_SHA), sampleRepo(OWNER_ID), PR_ID, OWNER_ID, run
        );

        assertThat(failedRecord.publicationState()).isEqualTo("FAILED");
        assertThat(failedRecord.lastError()).contains("503 Service Unavailable");

        // Now GitHub recovers
        when(apiClient.createCheckRun(eq(INSTALLATION_ID), eq(REPO_FULL_NAME), any())).thenReturn(8888L);
        GitHubCheckRunRecord retried = feedbackService.retryFailedCheckRun(failedRecord.id(), run);

        assertThat(retried.publicationState()).isEqualTo("PUBLISHED");
        assertThat(retried.checkRunId()).isEqualTo(8888L);
    }

    private PullRequestAnalysisJob sampleJob(String headSha) {
        return new PullRequestAnalysisJob(
                "job-1",
                "del-1",
                INSTALLATION_ID,
                1001L,
                REPO_FULL_NAME,
                42,
                "synchronize",
                "main",
                "basesha000",
                "feature/payments",
                headSha,
                AnalysisJobState.RUNNING,
                Instant.now(),
                Instant.now(),
                null
        );
    }

    private ManagedRepository sampleRepo(String ownerId) {
        return new ManagedRepository(
                "repo-1",
                REPO_FULL_NAME,
                "/tmp/repo",
                "main",
                "Payments service",
                "ACTIVE",
                Instant.now(),
                Instant.now(),
                RepositorySettingsDto.defaults("/tmp/repo", "main"),
                null,
                null,
                null,
                ownerId
        );
    }

    private PullRequestSummaryDto prWithHeadSha(String headSha) {
        return new PullRequestSummaryDto(
                PR_ID,
                "repo-1",
                REPO_FULL_NAME,
                42,
                "Update payment flow",
                "main",
                "basesha000",
                "feature/payments",
                headSha,
                "alice",
                "OPEN",
                RUN_ID,
                RiskLevel.LOW,
                10,
                Instant.now(),
                Instant.now()
        );
    }

    private AnalysisRun sampleRun(
            AnalysisRunStatus status,
            RiskLevel level,
            int score,
            List<NormalizedRiskFinding> findings
    ) {
        RiskReport report = new RiskReport(
                "/tmp/repo",
                "basesha000",
                HEAD_SHA,
                level,
                score,
                AnalysisCompleteness.COMPLETE,
                Map.of(RiskCategory.DATABASE_IMPACT, score),
                findings,
                List.of(),
                List.of(),
                List.of(),
                Instant.now(),
                "1.0",
                "Advisory only"
        );
        return new AnalysisRun(
                RUN_ID, "/tmp/repo", "basesha000", HEAD_SHA,
                status, AnalysisStage.COMPLETED, 100,
                Instant.now(), Instant.now(), Instant.now(),
                null, List.of(), null, null, null, null, null, null, null, null,
                report, OWNER_ID
        );
    }

    private AnalysisRun failedRun(String errorMessage) {
        return new AnalysisRun(
                RUN_ID, "/tmp/repo", "basesha000", HEAD_SHA,
                AnalysisRunStatus.FAILED, AnalysisStage.EXECUTING_TESTS, 70,
                Instant.now(), Instant.now(), Instant.now(),
                errorMessage, List.of(), null, null, null, null, null, null, null, null,
                null, OWNER_ID
        );
    }
}
