package com.aichangeguard.integration.github.service;

import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.AnalysisJobState;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.model.GitHubWebhookProcessingResult;
import com.aichangeguard.integration.github.model.PullRequestAnalysisJob;
import com.aichangeguard.integration.github.security.GitHubWebhookSignatureVerifierTest;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.model.AnalysisRunStatus;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.store.PullRequestStore;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.security.model.User;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.store.UserStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class WebhookAnalysisOrchestrationTest {

    private static final String SECRET = "changeguard-test-secret";
    private static final String OWNER_A = "usr-wh-a";
    private static final String OWNER_B = "usr-wh-b";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private GitHubAppProperties properties;

    @Autowired
    private GitHubWebhookProcessor webhookProcessor;

    @Autowired
    private GitHubInstallationManager installationManager;

    @Autowired
    private WebhookDeduplicationService deduplicationService;

    @Autowired
    private PullRequestJobService jobService;

    @Autowired
    private ManagedRepositoryStore repositoryStore;

    @Autowired
    private PullRequestStore pullRequestStore;

    @Autowired
    private AnalysisRunRepository runRepository;

    @Autowired
    private UserStore userStore;

    @TempDir
    Path tempDir;

    private Path localGitRepo;
    private String baseSha;
    private String headSha1;
    private String headSha2;

    @BeforeEach
    void setUp() throws Exception {
        properties.setWebhookSecret(SECRET);
        jobService.clear();
        deduplicationService.clear();
        runRepository.clear();
        pullRequestStore.clear();
        repositoryStore.clear();
        installationManager.clear();
        userStore.clear();

        userStore.save(new User(OWNER_A, "a@acme.com", "h", "User A", UserRole.ROLE_USER, true, Instant.now(), Instant.now()));
        userStore.save(new User(OWNER_B, "b@acme.com", "h", "User B", UserRole.ROLE_USER, true, Instant.now(), Instant.now()));

        // Create a real local Git repository with 3 commits for end-to-end pipeline execution
        localGitRepo = Files.createDirectories(tempDir.resolve("acme-service"));
        runGit(localGitRepo, "init");
        runGit(localGitRepo, "config", "user.name", "Tester");
        runGit(localGitRepo, "config", "user.email", "test@acme.com");
        runGit(localGitRepo, "config", "commit.gpgsign", "false");

        Path srcDir = Files.createDirectories(localGitRepo.resolve("src/main/java/com/acme"));
        Files.writeString(localGitRepo.resolve("pom.xml"), "<project><modelVersion>4.0.0</modelVersion><artifactId>acme</artifactId></project>");
        Files.writeString(srcDir.resolve("OrderService.java"), "package com.acme; public class OrderService { public void create() {} }");
        runGit(localGitRepo, "add", ".");
        runGit(localGitRepo, "commit", "-m", "base");
        baseSha = revParse(localGitRepo, "HEAD");

        Files.writeString(srcDir.resolve("OrderService.java"), "package com.acme; public class OrderService { public void create() { int x = 1; } }");
        runGit(localGitRepo, "add", ".");
        runGit(localGitRepo, "commit", "-m", "head1");
        headSha1 = revParse(localGitRepo, "HEAD");

        Files.writeString(srcDir.resolve("OrderService.java"), "package com.acme; public class OrderService { public void create() { int x = 2; } }");
        runGit(localGitRepo, "add", ".");
        runGit(localGitRepo, "commit", "-m", "head2");
        headSha2 = revParse(localGitRepo, "HEAD");

        installationManager.registerInstallation(new GitHubInstallation(
                1001L, "acme-corp", "Organization", "all", true,
                Set.of(), Instant.now(), Instant.now(), OWNER_A
        ));
        repositoryStore.save(new ManagedRepository(
                "repo-acme-1", "acme-corp/order-service", localGitRepo.toString(),
                "main", "Order service", "CONNECTED", Instant.now(), Instant.now(),
                RepositorySettingsDto.defaults("repo-acme-1", "main"),
                null, null, null, OWNER_A
        ));
    }

    @Test
    @DisplayName("Rejects unknown, suspended, disconnected installations, unregistered and cross-tenant repositories")
    void rejectsUnauthorizedOrUnregisteredTargets() throws Exception {
        // 1. Unknown installation
        sendPrWebhook("del-unknown-inst", 999999L, "acme-corp/order-service", "opened", baseSha, headSha1, 10)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value("INACCESSIBLE_REPOSITORY"));

        // 2. Suspended installation
        installationManager.registerInstallation(new GitHubInstallation(
                1002L, "suspended-org", "Organization", "all", false,
                Set.of(), Instant.now(), Instant.now(), OWNER_A
        ));
        sendPrWebhook("del-susp-inst", 1002L, "acme-corp/order-service", "opened", baseSha, headSha1, 10)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value("INACCESSIBLE_REPOSITORY"));

        // 3. Disconnected (unowned) installation
        installationManager.registerInstallation(new GitHubInstallation(
                1003L, "unowned-org", "Organization", "all", true,
                Set.of(), Instant.now(), Instant.now(), null
        ));
        sendPrWebhook("del-unowned-inst", 1003L, "acme-corp/order-service", "opened", baseSha, headSha1, 10)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value("INACCESSIBLE_REPOSITORY"));

        // 4. Unregistered repository
        sendPrWebhook("del-unreg-repo", 1001L, "acme-corp/not-registered", "opened", baseSha, headSha1, 10)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value("INACCESSIBLE_REPOSITORY"));

        // 5. Cross-tenant repository (owned by OWNER_B, installation 1001 owned by OWNER_A)
        repositoryStore.save(new ManagedRepository(
                "repo-b-only", "acme-corp/b-secret", "https://github.com/acme-corp/b-secret",
                "main", "B Repo", "CONNECTED", Instant.now(), Instant.now(),
                RepositorySettingsDto.defaults("repo-b-only", "main"),
                null, null, null, OWNER_B
        ));
        sendPrWebhook("del-cross-tenant", 1001L, "acme-corp/b-secret", "opened", baseSha, headSha1, 10)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value("INACCESSIBLE_REPOSITORY"));
    }

    @Test
    @DisplayName("PR opened, reopened, and synchronize trigger analysis bound to installation owner and update PR state")
    void prOpenedReopenedAndSynchronizeTriggerPipelineWithOwner() throws Exception {
        // 1. PR opened with headSha1
        String resp1 = sendPrWebhook("del-open-1", 1001L, "acme-corp/order-service", "opened", baseSha, headSha1, 77)
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("ACCEPTED"))
                .andReturn().getResponse().getContentAsString();
        String jobId1 = resp1.replaceAll(".*\"jobId\":\"([^\"]+)\".*", "$1");

        PullRequestAnalysisJob completed1 = awaitJobTerminalState(jobId1);
        assertThat(completed1.state()).isEqualTo(AnalysisJobState.COMPLETED);

        PullRequestSummaryDto prAfterOpen = pullRequestStore.findById("pr-repo-acme-1-77").orElseThrow();
        assertThat(prAfterOpen.headSha()).isEqualTo(headSha1);
        assertThat(prAfterOpen.latestRunId()).isNotBlank();

        AnalysisRun run1 = runRepository.findById(prAfterOpen.latestRunId()).orElseThrow();
        assertThat(run1.ownerId()).isEqualTo(OWNER_A);
        assertThat(run1.targetRevision()).isEqualTo(headSha1);
        assertThat(run1.status()).isEqualTo(AnalysisRunStatus.COMPLETED);

        // 2. PR synchronize with headSha2
        String resp2 = sendPrWebhook("del-sync-2", 1001L, "acme-corp/order-service", "synchronize", baseSha, headSha2, 77)
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("ACCEPTED"))
                .andReturn().getResponse().getContentAsString();
        String jobId2 = resp2.replaceAll(".*\"jobId\":\"([^\"]+)\".*", "$1");

        PullRequestAnalysisJob completed2 = awaitJobTerminalState(jobId2);
        assertThat(completed2.state()).isEqualTo(AnalysisJobState.COMPLETED);

        PullRequestSummaryDto prAfterSync = pullRequestStore.findById("pr-repo-acme-1-77").orElseThrow();
        assertThat(prAfterSync.headSha()).isEqualTo(headSha2);
        assertThat(prAfterSync.latestRunId()).isNotEqualTo(run1.runId());

        // 3. PR reopened with headSha2 (new delivery ID after completed run)
        sendPrWebhook("del-reopen-3", 1001L, "acme-corp/order-service", "reopened", baseSha, headSha2, 77)
                .andExpect(status().isAccepted());
    }

    @Test
    @DisplayName("Concurrent duplicate deliveries create only one analysis job")
    void concurrentDuplicateDeliveriesCreateSingleJob() throws Exception {
        byte[] body = prPayload("opened", 1001L, "acme-corp/order-service", 88, baseSha, headSha1);
        String sig = GitHubWebhookSignatureVerifierTest.computeSignature(body, SECRET);

        try (var pool = Executors.newFixedThreadPool(4)) {
            List<Callable<GitHubWebhookProcessingResult>> tasks = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                tasks.add(() -> webhookProcessor.processWebhook("del-concurrent-1", "pull_request", sig, body));
            }
            List<Future<GitHubWebhookProcessingResult>> futures = pool.invokeAll(tasks);

            long acceptedCount = 0;
            long duplicateCount = 0;
            String acceptedJobId = null;
            for (Future<GitHubWebhookProcessingResult> f : futures) {
                var res = f.get();
                if (res.status() == GitHubWebhookProcessingResult.Status.ACCEPTED) {
                    acceptedCount++;
                    acceptedJobId = res.jobId();
                }
                if (res.status() == GitHubWebhookProcessingResult.Status.IGNORED_DUPLICATE) duplicateCount++;
            }
            assertThat(acceptedCount).isEqualTo(1);
            assertThat(duplicateCount).isEqualTo(3);
            assertThat(acceptedJobId).isNotBlank();
            awaitJobTerminalState(acceptedJobId);
        }
    }

    @Test
    @DisplayName("Rapid successive synchronize events supersede older job and keep latest commit SHA")
    void rapidSuccessiveSynchronizeSupersedesOlderJob() throws Exception {
        byte[] body1 = prPayload("synchronize", 1001L, "acme-corp/order-service", 99, baseSha, headSha1);
        byte[] body2 = prPayload("synchronize", 1001L, "acme-corp/order-service", 99, baseSha, headSha2);
        String sig1 = GitHubWebhookSignatureVerifierTest.computeSignature(body1, SECRET);
        String sig2 = GitHubWebhookSignatureVerifierTest.computeSignature(body2, SECRET);

        var res1 = webhookProcessor.processWebhook("del-rapid-1", "pull_request", sig1, body1);
        var res2 = webhookProcessor.processWebhook("del-rapid-2", "pull_request", sig2, body2);

        assertThat(res1.status()).isEqualTo(GitHubWebhookProcessingResult.Status.ACCEPTED);
        assertThat(res2.status()).isEqualTo(GitHubWebhookProcessingResult.Status.ACCEPTED);

        PullRequestAnalysisJob final2 = awaitJobTerminalState(res2.jobId());
        assertThat(final2.state()).isEqualTo(AnalysisJobState.COMPLETED);

        PullRequestSummaryDto pr = pullRequestStore.findById("pr-repo-acme-1-99").orElseThrow();
        assertThat(pr.headSha()).isEqualTo(headSha2);
    }

    @Test
    @DisplayName("Records FAILED state when repository analysis fails (e.g. unresolvable commit SHA)")
    void recordsFailureStateWhenAnalysisFails() throws Exception {
        String missingSha = "ffffffffffffffffffffffffffffffffffffffff";
        String resp = sendPrWebhook("del-fail-1", 1001L, "acme-corp/order-service", "opened", baseSha, missingSha, 55)
                .andExpect(status().isAccepted())
                .andReturn().getResponse().getContentAsString();
        String jobId = resp.replaceAll(".*\"jobId\":\"([^\"]+)\".*", "$1");

        PullRequestAnalysisJob failed = awaitJobTerminalState(jobId);
        assertThat(failed.state()).isEqualTo(AnalysisJobState.FAILED);
        assertThat(failed.failureReason()).isNotBlank();
    }

    private org.springframework.test.web.servlet.ResultActions sendPrWebhook(
            String deliveryId,
            Long installationId,
            String repoFullName,
            String action,
            String base,
            String head,
            int prNumber
    ) throws Exception {
        byte[] body = prPayload(action, installationId, repoFullName, prNumber, base, head);
        String sig = GitHubWebhookSignatureVerifierTest.computeSignature(body, SECRET);
        return mockMvc.perform(post("/api/v1/integrations/github/webhook")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-GitHub-Delivery", deliveryId)
                .header("X-GitHub-Event", "pull_request")
                .header("X-Hub-Signature-256", sig)
                .content(body));
    }

    private byte[] prPayload(String action, Long installationId, String repoFullName, int prNumber, String base, String head) {
        return """
                {
                  "action": "%s",
                  "number": %d,
                  "pull_request": {
                    "number": %d,
                    "title": "Test PR",
                    "user": { "login": "octocat" },
                    "base": { "ref": "main", "sha": "%s" },
                    "head": { "ref": "feat", "sha": "%s" }
                  },
                  "repository": {
                    "id": 12345,
                    "full_name": "%s"
                  },
                  "installation": {
                    "id": %d
                  }
                }
                """.formatted(action, prNumber, prNumber, base, head, repoFullName, installationId)
                .getBytes(StandardCharsets.UTF_8);
    }

    private PullRequestAnalysisJob awaitJobTerminalState(String jobId) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            PullRequestAnalysisJob job = jobService.getJob(jobId).orElseThrow();
            if (job.state() == AnalysisJobState.COMPLETED
                    || job.state() == AnalysisJobState.FAILED
                    || job.state() == AnalysisJobState.CANCELLED) {
                return job;
            }
            Thread.sleep(50);
        }
        return jobService.getJob(jobId).orElseThrow();
    }

    private void runGit(Path dir, String... args) throws Exception {
        List<String> cmd = new ArrayList<>();
        cmd.add("git");
        cmd.add("-C");
        cmd.add(dir.toAbsolutePath().toString());
        cmd.addAll(List.of(args));
        Process p = new ProcessBuilder(cmd).redirectErrorStream(true).start();
        assertThat(p.waitFor()).isZero();
    }

    private String revParse(Path dir, String rev) throws Exception {
        Process p = new ProcessBuilder("git", "-C", dir.toAbsolutePath().toString(), "rev-parse", rev)
                .redirectErrorStream(true)
                .start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
        assertThat(p.waitFor()).isZero();
        return out;
    }
}
