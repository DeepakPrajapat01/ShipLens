package com.aichangeguard.security;

import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.security.GitHubWebhookSignatureVerifierTest;
import com.aichangeguard.integration.github.service.GitHubInstallationManager;
import com.aichangeguard.integration.github.service.PullRequestJobService;
import com.aichangeguard.integration.github.service.WebhookDeduplicationService;
import com.aichangeguard.orchestration.model.AnalysisRequest;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.store.PullRequestStore;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.security.model.LoginRequest;
import com.aichangeguard.security.model.RegisterRequest;
import com.aichangeguard.security.model.User;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.service.BruteForceProtectionService;
import com.aichangeguard.security.service.JwtTokenService;
import com.aichangeguard.security.service.PasswordService;
import com.aichangeguard.security.store.RefreshTokenStore;
import com.aichangeguard.security.store.UserStore;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class TenantIsolationSecurityTest {

    private static final String USER_A_ID = "usr-tenant-a";
    private static final String USER_B_ID = "usr-tenant-b";
    private static final String WEBHOOK_SECRET = "changeguard-test-secret";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserStore userStore;

    @Autowired
    private RefreshTokenStore refreshTokenStore;

    @Autowired
    private BruteForceProtectionService bruteForceService;

    @Autowired
    private PasswordService passwordService;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Autowired
    private ManagedRepositoryStore repositoryStore;

    @Autowired
    private PullRequestStore pullRequestStore;

    @Autowired
    private AnalysisRunRepository runRepository;

    @Autowired
    private GitHubInstallationManager installationManager;

    @Autowired
    private PullRequestJobService jobService;

    @Autowired
    private WebhookDeduplicationService deduplicationService;

    @Autowired
    private GitHubAppProperties gitHubAppProperties;

    @TempDir
    Path tempDir;

    private String tokenA;
    private String tokenB;

    @BeforeEach
    void setUp() {
        jobService.clear();
        deduplicationService.clear();
        installationManager.clear();
        runRepository.clear();
        pullRequestStore.clear();
        repositoryStore.clear();
        refreshTokenStore.clear();
        bruteForceService.clear();
        userStore.clear();
        gitHubAppProperties.setWebhookSecret(WEBHOOK_SECRET);

        userStore.save(new User(
                USER_A_ID, "tenant-a@example.com", passwordService.hash("Pass1234!"),
                "Tenant A", UserRole.ROLE_USER, true, Instant.now(), Instant.now()
        ));
        userStore.save(new User(
                USER_B_ID, "tenant-b@example.com", passwordService.hash("Pass1234!"),
                "Tenant B", UserRole.ROLE_USER, true, Instant.now(), Instant.now()
        ));

        tokenA = "Bearer " + jwtTokenService.createAccessToken(USER_A_ID, "tenant-a@example.com", UserRole.ROLE_USER);
        tokenB = "Bearer " + jwtTokenService.createAccessToken(USER_B_ID, "tenant-b@example.com", UserRole.ROLE_USER);
    }

    @Test
    @DisplayName("Unauthenticated requests to all private /api/v1/** endpoints return 401")
    void unauthenticatedRequestsRejectedForAllPrivateEndpoints() throws Exception {
        mockMvc.perform(get("/api/v1/repositories")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/repositories").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/repositories/repo-1")).andExpect(status().isUnauthorized());
        mockMvc.perform(delete("/api/v1/repositories/repo-1")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/repositories/repo-1/branches")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/repositories/repo-1/settings")).andExpect(status().isUnauthorized());
        mockMvc.perform(put("/api/v1/repositories/repo-1/settings").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/repositories/inspect").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/repositories/diff").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/pull-requests")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/pull-requests/pr-1")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/pull-requests/pr-1/trigger-analysis")).andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/v1/analysis").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/analysis")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/analysis/run-1")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/analysis/run-1/cancel")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/analysis/run-1/stages")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/analysis/run-1/report")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/analysis/run-1/findings")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/analysis/run-1/graph")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/analysis/run-1/tests")).andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/dashboard/stats")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/dashboard/activity")).andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/integrations/github/status")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/integrations/github/install-url")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/integrations/github/verify").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        mockMvc.perform(delete("/api/v1/integrations/github/installations/123")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/integrations/github/jobs/job-1")).andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/auth/me")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/auth/logout")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/admin/users")).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("User A cannot access User B's repository or nested repository endpoints (404 non-disclosure)")
    void crossTenantRepositoryAndNestedAccessReturns404() throws Exception {
        repositoryStore.save(new ManagedRepository(
                "repo-b-1", "b-service", "/path/b", "main", "B repo", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-b-1", "main"),
                null, null, null, USER_B_ID
        ));
        repositoryStore.save(new ManagedRepository(
                "repo-legacy", "legacy", "/path/legacy", "main", "Unowned", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-legacy", "main"),
                null, null, null, null
        ));

        // User A cannot see B's repo or unowned legacy repo in list
        mockMvc.perform(get("/api/v1/repositories").header("Authorization", tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // User A cannot access B's repo or nested endpoints
        mockMvc.perform(get("/api/v1/repositories/repo-b-1").header("Authorization", tokenA)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/repositories/repo-b-1/branches").header("Authorization", tokenA)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/repositories/repo-b-1/settings").header("Authorization", tokenA)).andExpect(status().isNotFound());
        mockMvc.perform(put("/api/v1/repositories/repo-b-1/settings")
                        .header("Authorization", tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(RepositorySettingsDto.defaults("repo-b-1", "main"))))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/v1/repositories/repo-b-1").header("Authorization", tokenA)).andExpect(status().isNotFound());

        // User A cannot access unowned legacy repo either
        mockMvc.perform(get("/api/v1/repositories/repo-legacy").header("Authorization", tokenA)).andExpect(status().isNotFound());

        // User B (owner) can access their own repository
        mockMvc.perform(get("/api/v1/repositories/repo-b-1").header("Authorization", tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("repo-b-1"));
    }

    @Test
    @DisplayName("User A cannot access User B's pull requests or trigger analysis on them")
    void crossTenantPullRequestIsolation() throws Exception {
        repositoryStore.save(new ManagedRepository(
                "repo-a", "a-svc", "/path/a", "main", "A", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-a", "main"),
                null, null, null, USER_A_ID
        ));
        repositoryStore.save(new ManagedRepository(
                "repo-b", "b-svc", "/path/b", "main", "B", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-b", "main"),
                null, null, null, USER_B_ID
        ));

        pullRequestStore.save(new PullRequestSummaryDto(
                "pr-a", "repo-a", "org/a-svc", 1, "PR A",
                "main", "sha1", "feat", "sha2", "alice", "OPEN",
                null, null, null, Instant.now(), Instant.now()
        ));
        pullRequestStore.save(new PullRequestSummaryDto(
                "pr-b", "repo-b", "org/b-svc", 2, "PR B",
                "main", "sha3", "feat", "sha4", "bob", "OPEN",
                null, null, null, Instant.now(), Instant.now()
        ));

        // List is scoped to User A
        mockMvc.perform(get("/api/v1/pull-requests").header("Authorization", tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value("pr-a"));

        // Querying User B's repositoryId returns empty list
        mockMvc.perform(get("/api/v1/pull-requests?repositoryId=repo-b").header("Authorization", tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // Direct IDOR on User B's PR returns 404
        mockMvc.perform(get("/api/v1/pull-requests/pr-b").header("Authorization", tokenA))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/pull-requests/pr-b/trigger-analysis").header("Authorization", tokenA))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("User A cannot access User B's analysis runs, reports, findings, stages, graphs, or tests")
    void crossTenantAnalysisIsolation() throws Exception {
        runRepository.save(AnalysisRun.pending("run-a", new AnalysisRequest("/path/a", "b1", "t1", false), USER_A_ID));
        runRepository.save(AnalysisRun.pending("run-b", new AnalysisRequest("/path/b", "b2", "t2", false), USER_B_ID));

        // List is scoped to User A
        mockMvc.perform(get("/api/v1/analysis").header("Authorization", tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].runId").value("run-a"));

        // User A cannot access any of User B's analysis endpoints
        mockMvc.perform(get("/api/v1/analysis/run-b").header("Authorization", tokenA)).andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/analysis/run-b/cancel").header("Authorization", tokenA)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/analysis/run-b/stages").header("Authorization", tokenA)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/analysis/run-b/report").header("Authorization", tokenA)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/analysis/run-b/findings").header("Authorization", tokenA)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/analysis/run-b/graph").header("Authorization", tokenA)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/analysis/run-b/tests").header("Authorization", tokenA)).andExpect(status().isNotFound());

        // Owner can access
        mockMvc.perform(get("/api/v1/analysis/run-a").header("Authorization", tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runId").value("run-a"));
    }

    @Test
    @DisplayName("Dashboard stats/activity and GitHub jobs are tenant-isolated")
    void dashboardAndGitHubJobsAreTenantIsolated() throws Exception {
        repositoryStore.save(new ManagedRepository(
                "repo-b", "b-svc", "/path/b", "main", "B", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-b", "main"),
                null, null, null, USER_B_ID
        ));
        pullRequestStore.save(new PullRequestSummaryDto(
                "pr-b", "repo-b", "org/b-svc", 9, "Secret B PR",
                "main", "sha1", "feat", "sha2", "bob", "OPEN",
                null, null, null, Instant.now(), Instant.now()
        ));
        runRepository.save(AnalysisRun.pending("run-b", new AnalysisRequest("/path/b", "b", "t", false), USER_B_ID));

        // User A's dashboard shows 0 for all metrics and empty activity
        mockMvc.perform(get("/api/v1/dashboard/stats").header("Authorization", tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalRepositories").value(0))
                .andExpect(jsonPath("$.activePullRequests").value(0))
                .andExpect(jsonPath("$.totalAnalysisRuns").value(0));

        mockMvc.perform(get("/api/v1/dashboard/activity").header("Authorization", tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // GitHub job owned by User B's installation is invisible to User A
        installationManager.registerInstallation(new GitHubInstallation(
                4444L, "org-b", "Organization", "all", true, Set.of(), Instant.now(), Instant.now(), USER_B_ID
        ));
        var job = jobService.createJob("del-b-1", 4444L, 1L, "org-b/svc", 1, "opened", "main", "s1", "feat", "s2");

        mockMvc.perform(get("/api/v1/integrations/github/jobs/" + job.jobId()).header("Authorization", tokenA))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/integrations/github/jobs/" + job.jobId()).header("Authorization", tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jobId").value(job.jobId()));
    }

    @Test
    @DisplayName("Client-supplied ownerId in request body is ignored; server binds authenticated principal")
    void clientSuppliedOwnerIdCannotOverrideOwnership() throws Exception {
        Path repoPath = Files.createDirectories(tempDir.resolve("spoof-repo"));
        Files.writeString(repoPath.resolve("pom.xml"), "<project><modelVersion>4.0.0</modelVersion><artifactId>spoof</artifactId></project>");

        String spoofedPayload = objectMapper.writeValueAsString(java.util.Map.of(
                "name", "Spoofed Repo",
                "repositoryPath", repoPath.toString(),
                "defaultBranch", "main",
                "description", "Attempting ownerId spoof",
                "ownerId", USER_B_ID
        ));

        String response = mockMvc.perform(post("/api/v1/repositories")
                        .header("Authorization", tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(spoofedPayload))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        String createdId = objectMapper.readTree(response).get("id").asText();
        ManagedRepository persisted = repositoryStore.findById(createdId).orElseThrow();
        assertThat(persisted.ownerId()).isEqualTo(USER_A_ID);

        // User B cannot access it
        mockMvc.perform(get("/api/v1/repositories/" + createdId).header("Authorization", tokenB))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Public endpoints (health, register, login, signed GitHub webhook) remain accessible without JWT")
    void publicEndpointsAndSignedWebhookRemainAccessible() throws Exception {
        mockMvc.perform(get("/api/v1/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RegisterRequest("public.new@example.com", "StrongPass123!", "New User"))))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest("public.new@example.com", "StrongPass123!"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isString());

        byte[] pingBody = "{\"zen\":\"Keep it logically awesome.\"}".getBytes(StandardCharsets.UTF_8);
        String sig = GitHubWebhookSignatureVerifierTest.computeSignature(pingBody, WEBHOOK_SECRET);
        mockMvc.perform(post("/api/v1/integrations/github/webhook")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-GitHub-Delivery", "del-pub-ping-1")
                        .header("X-GitHub-Event", "ping")
                        .header("X-Hub-Signature-256", sig)
                        .content(pingBody))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Cross-tenant filesystem path access via /inspect, /diff, and /analysis is rejected with 404")
    void crossTenantFilesystemPathAccessRejected() throws Exception {
        Path userBRepoDir = Files.createDirectories(tempDir.resolve("user-b-private-repo"));
        Files.writeString(userBRepoDir.resolve("pom.xml"), "<project><modelVersion>4.0.0</modelVersion><artifactId>b</artifactId></project>");

        // User B registers their repository
        String bRegPayload = objectMapper.writeValueAsString(java.util.Map.of(
                "name", "User B Repo",
                "repositoryPath", userBRepoDir.toString(),
                "defaultBranch", "main",
                "description", "Private"
        ));
        mockMvc.perform(post("/api/v1/repositories")
                        .header("Authorization", tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bRegPayload))
                .andExpect(status().isCreated());

        // User A attempts to inspect, diff, or analyze User B's registered path
        String inspectPayload = objectMapper.writeValueAsString(java.util.Map.of(
                "repositoryId", "spoof-inspect",
                "repositoryPath", userBRepoDir.toString(),
                "projectName", "Spoof"
        ));
        mockMvc.perform(post("/api/v1/repositories/inspect")
                        .header("Authorization", tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(inspectPayload))
                .andExpect(status().isNotFound());

        String diffPayload = objectMapper.writeValueAsString(java.util.Map.of(
                "repositoryPath", userBRepoDir.toString(),
                "baseRevision", "HEAD~1",
                "targetRevision", "HEAD"
        ));
        mockMvc.perform(post("/api/v1/repositories/diff")
                        .header("Authorization", tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(diffPayload))
                .andExpect(status().isNotFound());

        String analysisPayload = objectMapper.writeValueAsString(java.util.Map.of(
                "repositoryPath", userBRepoDir.toString(),
                "baseRevision", "HEAD~1",
                "targetRevision", "HEAD",
                "executeTests", false
        ));
        mockMvc.perform(post("/api/v1/analysis")
                        .header("Authorization", tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(analysisPayload))
                .andExpect(status().isNotFound());

        // User B can still inspect their own registered path
        mockMvc.perform(post("/api/v1/repositories/inspect")
                        .header("Authorization", tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(inspectPayload))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Disconnecting an unowned GitHub installation returns 404")
    void disconnectUnownedInstallationReturns404() throws Exception {
        installationManager.registerInstallation(new GitHubInstallation(
                9090L, "unowned-org", "Organization", "all", true, Set.of(), Instant.now(), Instant.now(), null
        ));

        mockMvc.perform(delete("/api/v1/integrations/github/installations/9090")
                        .header("Authorization", tokenA))
                .andExpect(status().isNotFound());
    }
}
