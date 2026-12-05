package com.aichangeguard.integration.github.api;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.model.GitHubInstallationVerifyRequest;
import com.aichangeguard.integration.github.model.SelectGitHubRepositoriesRequest;
import com.aichangeguard.integration.github.service.GitHubApiClient;
import com.aichangeguard.integration.github.service.GitHubInstallationManager;
import com.aichangeguard.integration.github.store.GitHubCallbackStateStore;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.service.JwtTokenService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.hamcrest.Matchers.containsString;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GitHubInstallationControllerTest {

    private static final String ALICE_ID = "usr-alice";
    private static final String ALICE_EMAIL = "alice@example.com";

    private static final String BOB_ID = "usr-bob";
    private static final String BOB_EMAIL = "bob@example.com";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private GitHubInstallationManager installationManager;

    @Autowired
    private GitHubAppProperties appProperties;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Autowired
    private com.aichangeguard.security.store.UserStore userStore;

    @Autowired
    private com.aichangeguard.security.service.PasswordService passwordService;

    @Autowired
    private GitHubCallbackStateStore callbackStateStore;

    @Autowired
    private ManagedRepositoryStore repositoryStore;

    @Autowired
    private JdbcClient jdbcClient;

    @MockBean
    private GitHubApiClient apiClient;

    private String aliceToken;
    private String bobToken;

    @BeforeEach
    void setUp() {
        callbackStateStore.clear();
        repositoryStore.clear();
        installationManager.clear();
        userStore.clear();

        userStore.save(new com.aichangeguard.security.model.User(
                ALICE_ID, ALICE_EMAIL, passwordService.hash("Password123!"),
                "Alice", UserRole.ROLE_USER, true, Instant.now(), Instant.now()
        ));
        userStore.save(new com.aichangeguard.security.model.User(
                BOB_ID, BOB_EMAIL, passwordService.hash("Password123!"),
                "Bob", UserRole.ROLE_USER, true, Instant.now(), Instant.now()
        ));

        appProperties.setAppName("ai-changeguard");
        appProperties.setAppId("1049281");
        appProperties.setInstallUrl("");

        aliceToken = "Bearer " + jwtTokenService.createAccessToken(ALICE_ID, ALICE_EMAIL, UserRole.ROLE_USER);
        bobToken = "Bearer " + jwtTokenService.createAccessToken(BOB_ID, BOB_EMAIL, UserRole.ROLE_USER);
    }

    /* ------------------------------------------------------------------------- */
    /* 1. Connection Status Tests                                                */
    /* ------------------------------------------------------------------------- */

    @Test
    @DisplayName("GET /status returns disconnected when authenticated user has no installation")
    void testGetStatusDisconnected() throws Exception {
        mockMvc.perform(get("/api/v1/integrations/github/status")
                        .header("Authorization", aliceToken)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connected").value(false));
    }

    @Test
    @DisplayName("GET /status returns connected details when authenticated user owns an active installation")
    void testGetStatusConnected() throws Exception {
        GitHubInstallation aliceInst = new GitHubInstallation(
                123456L, "alice-org", "Organization", "selected", true,
                Set.of("alice-org/order-service", "alice-org/inventory"),
                Instant.now(), Instant.now(), ALICE_ID
        );
        installationManager.registerInstallation(aliceInst);

        mockMvc.perform(get("/api/v1/integrations/github/status")
                        .header("Authorization", aliceToken)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connected").value(true))
                .andExpect(jsonPath("$.installationId").value(123456))
                .andExpect(jsonPath("$.accountLogin").value("alice-org"))
                .andExpect(jsonPath("$.accountType").value("Organization"))
                .andExpect(jsonPath("$.repositorySelection").value("selected"))
                .andExpect(jsonPath("$.repositoryCount").value(2))
                .andExpect(jsonPath("$.installedBy").value(ALICE_ID));
    }

    /* ------------------------------------------------------------------------- */
    /* 2. Unauthenticated Access Tests                                           */
    /* ------------------------------------------------------------------------- */

    @Test
    @DisplayName("Unauthenticated requests to all four endpoints are rejected with 401")
    void testUnauthenticatedRequests() throws Exception {
        mockMvc.perform(get("/api/v1/integrations/github/status"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/integrations/github/install-url"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        GitHubInstallationVerifyRequest req = new GitHubInstallationVerifyRequest(123L, "install");
        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(delete("/api/v1/integrations/github/installations/123"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    /* ------------------------------------------------------------------------- */
    /* 3. Install URL Generation Tests                                           */
    /* ------------------------------------------------------------------------- */

    @Test
    @DisplayName("GET /install-url generates expected GitHub installation URL with bound state")
    void testGetInstallUrlDefault() throws Exception {
        mockMvc.perform(get("/api/v1/integrations/github/install-url")
                        .header("Authorization", aliceToken)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.installUrl", containsString("https://github.com/apps/ai-changeguard/installations/new?state=")))
                .andExpect(jsonPath("$.state").isString())
                .andExpect(jsonPath("$.appName").value("ai-changeguard"))
                .andExpect(jsonPath("$.appId").value("1049281"));
    }

    @Test
    @DisplayName("GET /install-url returns configured custom install URL with bound state")
    void testGetInstallUrlCustomOverride() throws Exception {
        appProperties.setInstallUrl("https://github.com/enterprises/my-corp/apps/changeguard/installations/new");

        mockMvc.perform(get("/api/v1/integrations/github/install-url")
                        .header("Authorization", aliceToken)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.installUrl", containsString("https://github.com/enterprises/my-corp/apps/changeguard/installations/new?state=")))
                .andExpect(jsonPath("$.state").isString());
    }

    /* ------------------------------------------------------------------------- */
    /* 4. Installation Verification Tests                                        */
    /* ------------------------------------------------------------------------- */

    @Test
    @DisplayName("POST /verify successfully associates unassigned installation with authenticated user")
    void testVerifyInstallationSuccess() throws Exception {
        // Installation ingested via webhook with no owner assigned yet
        GitHubInstallation unassigned = new GitHubInstallation(
                55555L, "cloud-retail", "Organization", "all", true,
                Set.of("cloud-retail/service-a"), Instant.now(), Instant.now(), null
        );
        installationManager.registerInstallation(unassigned);

        String state = callbackStateStore.issueState(ALICE_ID);
        GitHubInstallationVerifyRequest req = new GitHubInstallationVerifyRequest(55555L, "install", state);

        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verified").value(true))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.installation.installationId").value(55555))
                .andExpect(jsonPath("$.installation.accountLogin").value("cloud-retail"))
                .andExpect(jsonPath("$.installation.installedBy").value(ALICE_ID));

        // Alice now owns the installation
        Optional<GitHubInstallation> aliceInst = installationManager.getInstallationForOwner(ALICE_ID);
        org.junit.jupiter.api.Assertions.assertTrue(aliceInst.isPresent());
        org.junit.jupiter.api.Assertions.assertEquals(55555L, aliceInst.get().installationId());
    }

    @Test
    @DisplayName("POST /verify successfully re-verifies installation already owned by same user")
    void testVerifyInstallationIdempotentSameUser() throws Exception {
        GitHubInstallation alreadyAlice = new GitHubInstallation(
                66666L, "alice-org", "User", "all", true,
                Set.of(), Instant.now(), Instant.now(), ALICE_ID
        );
        installationManager.registerInstallation(alreadyAlice);

        String state = callbackStateStore.issueState(ALICE_ID);
        GitHubInstallationVerifyRequest req = new GitHubInstallationVerifyRequest(66666L, "update", state);

        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verified").value(true))
                .andExpect(jsonPath("$.installation.installedBy").value(ALICE_ID));
    }

    @Test
    @DisplayName("POST /verify rejects invalid (non-positive or null) installation IDs with 400")
    void testVerifyInstallationInvalidId() throws Exception {
        String state = callbackStateStore.issueState(ALICE_ID);
        GitHubInstallationVerifyRequest invalidReq = new GitHubInstallationVerifyRequest(-1L, "install", state);

        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidReq)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("POST /verify returns 404 when installation ID is unknown in backend and GitHub")
    void testVerifyInstallationUnknownId() throws Exception {
        when(apiClient.fetchInstallation(eq(999999L))).thenReturn(Optional.empty());

        String state = callbackStateStore.issueState(ALICE_ID);
        GitHubInstallationVerifyRequest unknownReq = new GitHubInstallationVerifyRequest(999999L, "install", state);

        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(unknownReq)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    @DisplayName("POST /verify surfaces UNAUTHORIZED instead of RESOURCE_NOT_FOUND when GitHub App credentials are invalid")
    void testVerifyInstallationInvalidCredentialsNotMaskedAsNotFound() throws Exception {
        when(apiClient.fetchInstallation(eq(189447675L)))
                .thenThrow(new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub App authentication configuration is invalid."));

        String state = callbackStateStore.issueState(ALICE_ID);
        GitHubInstallationVerifyRequest req = new GitHubInstallationVerifyRequest(189447675L, "install", state);

        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("POST /verify rejects claiming an installation belonging to another tenant with 404 (non-disclosure)")
    void testVerifyInstallationAnotherTenantForbidden() throws Exception {
        // Bob owns installation 77777L
        GitHubInstallation bobInst = new GitHubInstallation(
                77777L, "bob-org", "Organization", "all", true,
                Set.of(), Instant.now(), Instant.now(), BOB_ID
        );
        installationManager.registerInstallation(bobInst);

        // Alice attempts to claim Bob's installation
        String state = callbackStateStore.issueState(ALICE_ID);
        GitHubInstallationVerifyRequest hijackReq = new GitHubInstallationVerifyRequest(77777L, "install", state);

        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(hijackReq)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));

        // Verify Bob's ownership was not disturbed
        Optional<GitHubInstallation> inst = installationManager.getInstallation(77777L);
        org.junit.jupiter.api.Assertions.assertTrue(inst.isPresent());
        org.junit.jupiter.api.Assertions.assertEquals(BOB_ID, inst.get().ownerId());
    }

    @Test
    @DisplayName("POST /verify rejects missing, invalid, reused, expired, and cross-user callback states")
    void testVerifyCallbackStateValidation() throws Exception {
        GitHubInstallation unassigned = new GitHubInstallation(
                55111L, "state-org", "Organization", "all", true,
                Set.of("state-org/svc"), Instant.now(), Instant.now(), null
        );
        installationManager.registerInstallation(unassigned);

        // 1. Missing state
        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GitHubInstallationVerifyRequest(55111L, "install", null))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        // 2. Invalid/unknown state
        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GitHubInstallationVerifyRequest(55111L, "install", "forged-state"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        // 3. Cross-user state (Alice's state used by Bob)
        String aliceState = callbackStateStore.issueState(ALICE_ID);
        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", bobToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GitHubInstallationVerifyRequest(55111L, "install", aliceState))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        // 4. Valid state succeeds once, then reuse fails
        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GitHubInstallationVerifyRequest(55111L, "install", aliceState))))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GitHubInstallationVerifyRequest(55111L, "install", aliceState))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        // 5. Expired state
        String expiredState = callbackStateStore.issueState(ALICE_ID);
        jdbcClient.sql("UPDATE github_callback_states SET expires_at = :past")
                .param("past", Timestamp.from(Instant.now().minusSeconds(60)))
                .update();

        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GitHubInstallationVerifyRequest(55111L, "install", expiredState))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("GET /repositories and POST /repositories/select enforce installation ownership and register repos")
    void testListAndSelectInstallationRepositories() throws Exception {
        GitHubInstallation aliceInst = new GitHubInstallation(
                55222L, "alice-org", "Organization", "selected", true,
                Set.of("alice-org/order-service", "alice-org/billing-service"),
                Instant.now(), Instant.now(), ALICE_ID
        );
        installationManager.registerInstallation(aliceInst);

        mockMvc.perform(get("/api/v1/integrations/github/repositories")
                        .header("Authorization", aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].fullName").value("alice-org/billing-service"))
                .andExpect(jsonPath("$[1].fullName").value("alice-org/order-service"));

        // Select permitted repository
        mockMvc.perform(post("/api/v1/integrations/github/repositories/select")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SelectGitHubRepositoriesRequest(List.of("alice-org/order-service")))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("alice-org/order-service"));

        // Attempting to select a repository outside installation permissions fails with 403
        mockMvc.perform(post("/api/v1/integrations/github/repositories/select")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SelectGitHubRepositoriesRequest(List.of("evil-org/secret-repo")))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    /* ------------------------------------------------------------------------- */
    /* 5. Disconnect Tests                                                       */
    /* ------------------------------------------------------------------------- */

    @Test
    @DisplayName("DELETE /installations/{id} allows tenant to disconnect their own installation")
    void testDisconnectOwnedInstallationSuccess() throws Exception {
        GitHubInstallation aliceInst = new GitHubInstallation(
                88888L, "alice-org", "Organization", "all", true,
                Set.of(), Instant.now(), Instant.now(), ALICE_ID
        );
        installationManager.registerInstallation(aliceInst);

        mockMvc.perform(delete("/api/v1/integrations/github/installations/88888")
                        .header("Authorization", aliceToken))
                .andExpect(status().isNoContent());

        // Alice's status is now disconnected
        mockMvc.perform(get("/api/v1/integrations/github/status")
                        .header("Authorization", aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connected").value(false));
    }

    @Test
    @DisplayName("DELETE /installations/{id} rejects disconnecting another tenant's installation with 404 (non-disclosure)")
    void testDisconnectAnotherTenantForbidden() throws Exception {
        // Bob owns installation 44444L
        GitHubInstallation bobInst = new GitHubInstallation(
                44444L, "bob-org", "Organization", "all", true,
                Set.of(), Instant.now(), Instant.now(), BOB_ID
        );
        installationManager.registerInstallation(bobInst);

        // Alice attempts to disconnect Bob's installation
        mockMvc.perform(delete("/api/v1/integrations/github/installations/44444")
                        .header("Authorization", aliceToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));

        // Bob still owns it
        Optional<GitHubInstallation> inst = installationManager.getInstallation(44444L);
        org.junit.jupiter.api.Assertions.assertTrue(inst.isPresent());
        org.junit.jupiter.api.Assertions.assertEquals(BOB_ID, inst.get().ownerId());
    }

    @Test
    @DisplayName("DELETE /installations/{id} returns 404 for unknown installation ID")
    void testDisconnectUnknownInstallationNotFound() throws Exception {
        mockMvc.perform(delete("/api/v1/integrations/github/installations/999999")
                        .header("Authorization", aliceToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    }

    /* ------------------------------------------------------------------------- */
    /* 6. GitHub API Failure and Resilience Tests                                */
    /* ------------------------------------------------------------------------- */

    @Test
    @DisplayName("GitHub API integration error during verification returns 502 error envelope")
    void testGitHubApiFailureDuringVerification() throws Exception {
        when(apiClient.fetchInstallation(eq(123999L)))
                .thenThrow(new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub API rate limit exceeded"));

        String state = callbackStateStore.issueState(ALICE_ID);
        GitHubInstallationVerifyRequest req = new GitHubInstallationVerifyRequest(123999L, "install", state);

        mockMvc.perform(post("/api/v1/integrations/github/verify")
                        .header("Authorization", aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("INTEGRATION_ERROR"))
                .andExpect(jsonPath("$.message").value("GitHub API rate limit exceeded"));
    }
}
