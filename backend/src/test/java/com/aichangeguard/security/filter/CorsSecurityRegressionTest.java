package com.aichangeguard.security.filter;

import com.aichangeguard.configuration.CorrelationIdFilter;
import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.security.GitHubWebhookSignatureVerifierTest;
import com.aichangeguard.integration.github.service.GitHubInstallationManager;
import com.aichangeguard.integration.github.service.WebhookDeduplicationService;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.security.model.User;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.service.JwtTokenService;
import com.aichangeguard.security.store.UserStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.OrderUtils;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.filter.CorsFilter;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "cors.allowed-origins=https://aiguard-six.vercel.app,https://preview.aiguard.example"
})
class CorsSecurityRegressionTest {

    private static final String APPROVED_ORIGIN = "https://aiguard-six.vercel.app";
    private static final String SECOND_APPROVED_ORIGIN = "https://preview.aiguard.example";
    private static final String UNAPPROVED_ORIGIN = "https://evil.example.com";
    private static final String WEBHOOK_SECRET = "changeguard-test-secret";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CorrelationIdFilter correlationIdFilter;

    @Autowired
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @Autowired
    @Qualifier("corsFilterRegistration")
    private FilterRegistrationBean<CorsFilter> corsFilterRegistration;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Autowired
    private GitHubAppProperties gitHubAppProperties;

    @Autowired
    private GitHubInstallationManager installationManager;

    @Autowired
    private WebhookDeduplicationService deduplicationService;

    @Autowired
    private UserStore userStore;

    @Autowired
    private ManagedRepositoryStore repositoryStore;

    @BeforeEach
    void setUp() {
        gitHubAppProperties.setWebhookSecret(WEBHOOK_SECRET);
        deduplicationService.clear();
        installationManager.clear();
        repositoryStore.clear();
        userStore.clear();

        userStore.save(new User(
                "usr-cors-wh", "cors-wh@acme.com", "hash", "CORS WH",
                UserRole.ROLE_USER, true, Instant.now(), Instant.now()
        ));
        installationManager.registerInstallation(new GitHubInstallation(
                9999L, "acme-corp", "Organization", "all", true,
                Set.of(), Instant.now(), Instant.now(), "usr-cors-wh"
        ));
        repositoryStore.save(new ManagedRepository(
                "repo-cors-wh", "acme-corp/service", "https://github.com/acme-corp/service",
                "main", "CORS WH Repo", "CONNECTED", Instant.now(), Instant.now(),
                RepositorySettingsDto.defaults("repo-cors-wh", "main"),
                null, null, null, "usr-cors-wh"
        ));
    }

    @Test
    @DisplayName("Servlet filter chain orders CorrelationIdFilter -> CorsFilter -> JwtAuthenticationFilter")
    void verifiesServletFilterExecutionOrder() {
        Integer correlationOrder = OrderUtils.getOrder(correlationIdFilter.getClass());
        int corsOrder = corsFilterRegistration.getOrder();
        Integer jwtOrder = OrderUtils.getOrder(jwtAuthenticationFilter.getClass());

        assertThat(correlationOrder).isEqualTo(Ordered.HIGHEST_PRECEDENCE);
        assertThat(corsOrder).isEqualTo(Ordered.HIGHEST_PRECEDENCE + 5);
        assertThat(jwtOrder).isEqualTo(Ordered.HIGHEST_PRECEDENCE + 10);
        assertThat(correlationOrder).isLessThan(corsOrder);
        assertThat(corsOrder).isLessThan(jwtOrder);
    }

    @Test
    @DisplayName("A. OPTIONS /api/v1/auth/me succeeds without JWT and returns CORS preflight headers")
    void preflightAuthMeSucceedsWithoutJwt() throws Exception {
        mockMvc.perform(options("/api/v1/auth/me")
                        .header(HttpHeaders.ORIGIN, APPROVED_ORIGIN)
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization,content-type"))
                .andExpect(status().isOk())
                .andExpect(header().exists(CorrelationIdFilter.CORRELATION_ID_HEADER))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, APPROVED_ORIGIN))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS, containsString("GET")))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS, containsString("OPTIONS")))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS, containsString("authorization")));
    }

    @Test
    @DisplayName("B. OPTIONS /api/v1/integrations/github/status succeeds without JWT")
    void preflightGitHubStatusSucceedsWithoutJwt() throws Exception {
        mockMvc.perform(options("/api/v1/integrations/github/status")
                        .header(HttpHeaders.ORIGIN, APPROVED_ORIGIN)
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, APPROVED_ORIGIN))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"));
    }

    @Test
    @DisplayName("C. OPTIONS /api/v1/integrations/github/install-url succeeds without JWT")
    void preflightGitHubInstallUrlSucceedsWithoutJwt() throws Exception {
        mockMvc.perform(options("/api/v1/integrations/github/install-url")
                        .header(HttpHeaders.ORIGIN, APPROVED_ORIGIN)
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, APPROVED_ORIGIN))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"));
    }

    @Test
    @DisplayName("D. OPTIONS /api/v1/integrations/github/verify succeeds without JWT")
    void preflightGitHubVerifySucceedsWithoutJwt() throws Exception {
        mockMvc.perform(options("/api/v1/integrations/github/verify")
                        .header(HttpHeaders.ORIGIN, SECOND_APPROVED_ORIGIN)
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization,content-type"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, SECOND_APPROVED_ORIGIN))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS, containsString("POST")));
    }

    @Test
    @DisplayName("E. GET /api/v1/auth/me without JWT still returns 401 with CORS headers")
    void getAuthMeWithoutJwtReturns401WithCorsHeaders() throws Exception {
        mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.ORIGIN, APPROVED_ORIGIN))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, APPROVED_ORIGIN))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("E2. GET /api/v1/admin/users with non-admin JWT returns 403 with CORS headers")
    void getAdminWithoutAdminRoleReturns403WithCorsHeaders() throws Exception {
        String userToken = "Bearer " + jwtTokenService.createAccessToken("usr-1", "user@example.com", UserRole.ROLE_USER);

        mockMvc.perform(get("/api/v1/admin/users")
                        .header(HttpHeaders.ORIGIN, APPROVED_ORIGIN)
                        .header(HttpHeaders.AUTHORIZATION, userToken))
                .andExpect(status().isForbidden())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, APPROVED_ORIGIN))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"))
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("F. GET /api/v1/repositories without JWT returns 401 with CORS headers after Phase C")
    void getRepositoriesWithoutJwtReturns401WithCorsHeaders() throws Exception {
        mockMvc.perform(get("/api/v1/repositories")
                        .header(HttpHeaders.ORIGIN, APPROVED_ORIGIN))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, APPROVED_ORIGIN))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"));
    }

    @Test
    @DisplayName("G. Requests from an unapproved origin do not receive Access-Control-Allow-Origin")
    void unapprovedOriginDoesNotReceiveCorsAllowOrigin() throws Exception {
        mockMvc.perform(options("/api/v1/auth/me")
                        .header(HttpHeaders.ORIGIN, UNAPPROVED_ORIGIN)
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization"))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));

        mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.ORIGIN, UNAPPROVED_ORIGIN))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }

    @Test
    @DisplayName("H. GitHub webhook remains publicly reachable without JWT and enforces HMAC signature")
    void githubWebhookRemainsPublicWithoutJwtAndEnforcesHmac() throws Exception {
        byte[] body = """
                {
                  "action": "opened",
                  "number": 42,
                  "pull_request": {
                    "number": 42,
                    "base": { "ref": "main", "sha": "1111111111111111111111111111111111111111" },
                    "head": { "ref": "feat", "sha": "2222222222222222222222222222222222222222" }
                  },
                  "repository": { "id": 12345, "full_name": "acme-corp/service" },
                  "installation": { "id": 9999 }
                }
                """.getBytes(StandardCharsets.UTF_8);

        // Invalid signature without JWT -> 401 from HMAC verifier
        mockMvc.perform(post("/api/v1/integrations/github/webhook")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-GitHub-Delivery", "del-cors-bad-sig")
                        .header("X-GitHub-Event", "pull_request")
                        .header("X-Hub-Signature-256", "sha256=deadbeef")
                        .content(body))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        // Valid signature without JWT -> 202 ACCEPTED
        String validSignature = GitHubWebhookSignatureVerifierTest.computeSignature(body, WEBHOOK_SECRET);
        mockMvc.perform(post("/api/v1/integrations/github/webhook")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-GitHub-Delivery", "del-cors-valid-sig")
                        .header("X-GitHub-Event", "pull_request")
                        .header("X-Hub-Signature-256", validSignature)
                        .content(body))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("ACCEPTED"));
    }
}
