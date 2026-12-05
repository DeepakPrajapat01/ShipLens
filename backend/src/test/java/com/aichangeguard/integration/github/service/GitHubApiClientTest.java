package com.aichangeguard.integration.github.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.GitHubCheckRunPayload;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.model.InstallationAccessToken;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.io.IOException;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class GitHubApiClientTest {

    private GitHubAppProperties properties;
    private GitHubAppTokenService tokenService;
    private ObjectMapper objectMapper;
    private HttpClient mockHttpClient;
    private GitHubApiClient apiClient;

    @BeforeEach
    void setUp() throws Exception {
        properties = new GitHubAppProperties();
        properties.setAppId("88888");
        properties.setApiBaseUrl("https://api.github.test");
        properties.setRateLimitThreshold(10);
        properties.setConnectTimeoutMs(2000);
        properties.setReadTimeoutMs(2000);

        // Generate dynamic RSA key for JWT generation
        KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");
        kpg.initialize(2048);
        KeyPair kp = kpg.generateKeyPair();
        String pem = "-----BEGIN PRIVATE KEY-----\n" +
                Base64.getMimeEncoder(64, new byte[]{'\n'}).encodeToString(kp.getPrivate().getEncoded()) +
                "\n-----END PRIVATE KEY-----";
        properties.setPrivateKeyPem(pem);

        tokenService = new GitHubAppTokenService(properties);
        objectMapper = new ObjectMapper();
        mockHttpClient = mock(HttpClient.class);

        apiClient = new GitHubApiClient(properties, tokenService, objectMapper, mockHttpClient);
    }

    @Test
    @DisplayName("Successfully exchanges GitHub App JWT for installation access token")
    void createInstallationAccessTokenSuccess() throws Exception {
        Long installationId = 12345L;
        Instant futureExpiry = Instant.now().plusSeconds(3600);
        String responseBody = String.format("""
                {
                  "token": "ghs_installation_token_abc123",
                  "expires_at": "%s",
                  "permissions": { "issues": "write" },
                  "repository_selection": "all"
                }
                """, futureExpiry.toString());

        HttpResponse<String> mockResponse = mockResponse(201, responseBody, Map.of(
                "x-ratelimit-limit", List.of("5000"),
                "x-ratelimit-remaining", List.of("4990"),
                "x-ratelimit-reset", List.of(String.valueOf(Instant.now().getEpochSecond() + 3600))
        ));
        when(mockHttpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenReturn(mockResponse);

        InstallationAccessToken tokenData = apiClient.createInstallationAccessToken(installationId);

        assertThat(tokenData.token()).isEqualTo("ghs_installation_token_abc123");
        assertThat(tokenData.expiresAt()).isEqualTo(futureExpiry);
        assertThat(tokenData.isValid()).isTrue();

        // Verify request structure and headers
        ArgumentCaptor<HttpRequest> requestCaptor = ArgumentCaptor.forClass(HttpRequest.class);
        verify(mockHttpClient).send(requestCaptor.capture(), any());
        HttpRequest captured = requestCaptor.getValue();

        assertThat(captured.uri().toString())
                .isEqualTo("https://api.github.test/app/installations/12345/access_tokens");
        assertThat(captured.method()).isEqualTo("POST");
        assertThat(captured.headers().firstValue("Authorization")).isPresent();
        assertThat(captured.headers().firstValue("Authorization").get()).startsWith("Bearer ");
        assertThat(captured.headers().firstValue("Accept").get()).isEqualTo("application/vnd.github+json");
        assertThat(captured.headers().firstValue("X-GitHub-Api-Version").get()).isEqualTo("2022-11-28");
    }

    @Test
    @DisplayName("getInstallationAccessToken reuses cached token without redundant HTTP calls")
    void getInstallationAccessTokenReusesCache() throws Exception {
        Long installationId = 5555L;
        Instant futureExpiry = Instant.now().plusSeconds(3600);
        String responseBody = String.format("""
                {
                  "token": "ghs_cached_token_xyz",
                  "expires_at": "%s"
                }
                """, futureExpiry.toString());

        HttpResponse<String> mockResponse = mockResponse(201, responseBody, Map.of());
        when(mockHttpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenReturn(mockResponse);

        // First call: fetches from API and caches
        String token1 = apiClient.getInstallationAccessToken(installationId);
        assertThat(token1).isEqualTo("ghs_cached_token_xyz");

        // Second call: returns cached token without calling HTTP client again
        String token2 = apiClient.getInstallationAccessToken(installationId);
        assertThat(token2).isEqualTo("ghs_cached_token_xyz");

        verify(mockHttpClient, times(1)).send(any(), any());
    }

    @Test
    @DisplayName("Refreshes installation token when expired or near expiry")
    void refreshesTokenWhenNearExpiry() throws Exception {
        Long installationId = 7777L;

        // Pre-populate cache with a token expiring in 2 minutes (inside 5-minute safety threshold)
        tokenService.cacheInstallationToken(installationId, "ghs_almost_expired", Instant.now().plusSeconds(120));

        Instant freshExpiry = Instant.now().plusSeconds(3600);
        String refreshResponseBody = String.format("""
                {
                  "token": "ghs_fresh_refreshed_token",
                  "expires_at": "%s"
                }
                """, freshExpiry.toString());
        HttpResponse<String> mockResponse = mockResponse(201, refreshResponseBody, Map.of());
        when(mockHttpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenReturn(mockResponse);

        String refreshedToken = apiClient.getInstallationAccessToken(installationId);

        assertThat(refreshedToken).isEqualTo("ghs_fresh_refreshed_token");
        verify(mockHttpClient, times(1)).send(any(), any());
    }

    @Test
    @DisplayName("Throws UNAUTHORIZED on 401 response from GitHub API")
    void throwsUnauthorizedOn401() throws Exception {
        Long installationId = 9999L;
        HttpResponse<String> mockResponse = mockResponse(401, "{\"message\":\"Bad credentials\"}", Map.of());
        doReturn(mockResponse).when(mockHttpClient).send(any(), any());

        assertThatThrownBy(() -> apiClient.createInstallationAccessToken(installationId))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED);
                });
    }

    @Test
    @DisplayName("Throws RESOURCE_NOT_FOUND on 404 response from GitHub API")
    void throwsNotFoundOn404() throws Exception {
        Long installationId = 9999L;
        HttpResponse<String> mockResponse = mockResponse(404, "{\"message\":\"Not Found\"}", Map.of());
        doReturn(mockResponse).when(mockHttpClient).send(any(), any());

        assertThatThrownBy(() -> apiClient.createInstallationAccessToken(installationId))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.RESOURCE_NOT_FOUND);
                });
    }

    @Test
    @DisplayName("Throws FORBIDDEN on 403 response from GitHub API")
    void throwsForbiddenOn403() throws Exception {
        Long installationId = 9999L;
        HttpResponse<String> mockResponse = mockResponse(403, "{\"message\":\"Resource not accessible by integration\"}", Map.of());
        doReturn(mockResponse).when(mockHttpClient).send(any(), any());

        assertThatThrownBy(() -> apiClient.createInstallationAccessToken(installationId))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN);
                });
    }

    @Test
    @DisplayName("Tracks rate limits and blocks calls when threshold is breached")
    void tracksRateLimitAndBlocksWhenExhausted() throws Exception {
        long resetTime = Instant.now().getEpochSecond() + 1800;
        // Simulate response with 5 remaining calls (less than threshold of 10)
        apiClient.recordRateLimitHeaders("5000", "5", String.valueOf(resetTime));

        assertThat(apiClient.isRateLimited()).isTrue();

        assertThatThrownBy(() -> apiClient.createInstallationAccessToken(12345L))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.INTEGRATION_ERROR);
                    assertThat(cge.getMessage()).contains("rate limit exceeded");
                });
    }

    @Test
    @DisplayName("fetchInstallationRepositories uses installation access token")
    void fetchInstallationRepositoriesUsesInstallationToken() throws Exception {
        Long installationId = 6666L;

        // Mock token exchange response
        String tokenJson = """
                {
                  "token": "ghs_repo_access_token_111",
                  "expires_at": "2026-11-20T19:00:00Z"
                }
                """;
        HttpResponse<String> tokenResponse = mockResponse(201, tokenJson, Map.of());

        // Mock repositories response
        String reposJson = """
                {
                  "total_count": 2,
                  "repositories": [
                    { "full_name": "acme-corp/service-a" },
                    { "full_name": "acme-corp/service-b" }
                  ]
                }
                """;
        HttpResponse<String> reposResponse = mockResponse(200, reposJson, Map.of());

        doReturn(tokenResponse, reposResponse).when(mockHttpClient).send(any(), any());

        Set<String> repos = apiClient.fetchInstallationRepositories(installationId);

        assertThat(repos).containsExactlyInAnyOrder("acme-corp/service-a", "acme-corp/service-b");

        ArgumentCaptor<HttpRequest> requestCaptor = ArgumentCaptor.forClass(HttpRequest.class);
        verify(mockHttpClient, times(2)).send(requestCaptor.capture(), any());

        HttpRequest repoRequest = requestCaptor.getAllValues().get(1);
        assertThat(repoRequest.uri().toString())
                .startsWith("https://api.github.test/installation/repositories");
        assertThat(repoRequest.headers().firstValue("Authorization").get())
                .isEqualTo("Bearer ghs_repo_access_token_111"); // Must use installation token, not App JWT!
    }

    @Test
    @DisplayName("fetchInstallationRepositoriesDetailed follows Link rel=next pagination across pages")
    void fetchInstallationRepositoriesPaginatesAcrossPages() throws Exception {
        Long installationId = 7777L;

        HttpResponse<String> tokenResponse = mockResponse(201, """
                { "token": "ghs_paginated_token", "expires_at": "2026-11-20T19:00:00Z" }
                """, Map.of());

        HttpResponse<String> page1 = mockResponse(200, """
                {
                  "repositories": [
                    { "id": 1, "name": "repo-1", "full_name": "acme-corp/repo-1", "default_branch": "main", "private": true }
                  ]
                }
                """, Map.of("Link", List.of("<https://api.github.test/installation/repositories?per_page=100&page=2>; rel=\"next\"")));

        HttpResponse<String> page2 = mockResponse(200, """
                {
                  "repositories": [
                    { "id": 2, "name": "repo-2", "full_name": "acme-corp/repo-2", "default_branch": "develop", "private": false }
                  ]
                }
                """, Map.of());

        doReturn(tokenResponse, page1, page2).when(mockHttpClient).send(any(), any());

        var repos = apiClient.fetchInstallationRepositoriesDetailed(installationId);

        assertThat(repos).hasSize(2);
        assertThat(repos.get(0).fullName()).isEqualTo("acme-corp/repo-1");
        assertThat(repos.get(1).fullName()).isEqualTo("acme-corp/repo-2");
        assertThat(repos.get(1).defaultBranch()).isEqualTo("develop");
    }

    @Test
    @DisplayName("fetchInstallation rejects installation belonging to a different GitHub App ID")
    void fetchInstallationRejectsAppIdMismatch() throws Exception {
        Long installationId = 4444L;
        String installJson = """
                {
                  "id": 4444,
                  "app_id": 999999,
                  "account": { "login": "wrong-app-org", "type": "Organization" },
                  "repository_selection": "all"
                }
                """;
        HttpResponse<String> mockResponse = mockResponse(200, installJson, Map.of());
        doReturn(mockResponse).when(mockHttpClient).send(any(), any());

        assertThatThrownBy(() -> apiClient.fetchInstallation(installationId))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST);
                    assertThat(cge.getMessage()).contains("does not belong to the configured GitHub App");
                });
    }

    @Test
    @DisplayName("fetchInstallation uses GitHub App JWT")
    void fetchInstallationUsesAppJwt() throws Exception {
        Long installationId = 4444L;
        String installJson = """
                {
                  "id": 4444,
                  "account": { "login": "test-org", "type": "Organization" },
                  "repository_selection": "selected"
                }
                """;
        HttpResponse<String> mockResponse = mockResponse(200, installJson, Map.of());
        doReturn(mockResponse).when(mockHttpClient).send(any(), any());

        Optional<GitHubInstallation> instOpt = apiClient.fetchInstallation(installationId);

        assertThat(instOpt).isPresent();
        assertThat(instOpt.get().installationId()).isEqualTo(4444L);
        assertThat(instOpt.get().accountLogin()).isEqualTo("test-org");

        ArgumentCaptor<HttpRequest> requestCaptor = ArgumentCaptor.forClass(HttpRequest.class);
        verify(mockHttpClient).send(requestCaptor.capture(), any());

        HttpRequest captured = requestCaptor.getValue();
        assertThat(captured.uri().toString()).isEqualTo("https://api.github.test/app/installations/4444");
        assertThat(captured.headers().firstValue("Authorization").get()).startsWith("Bearer ");
    }

    @Test
    @DisplayName("createCheckRun and updateCheckRun send Checks API payloads and refresh expired token on 401")
    void checkRunCreateUpdateAndTokenRefresh() throws Exception {
        Long installationId = 5555L;
        String tokenJson1 = """
                {
                  "token": "ghs_token_old",
                  "expires_at": "2026-12-31T23:59:59Z"
                }
                """;
        String tokenJson2 = """
                {
                  "token": "ghs_token_fresh",
                  "expires_at": "2027-01-01T23:59:59Z"
                }
                """;
        String createdCheckJson = """
                {
                  "id": 987654,
                  "status": "in_progress"
                }
                """;

        HttpResponse<String> tokenResp1 = mockResponse(201, tokenJson1, Map.of());
        HttpResponse<String> unauthorizedResp = mockResponse(401, "{\"message\":\"Bad credentials\"}", Map.of());
        HttpResponse<String> tokenResp2 = mockResponse(201, tokenJson2, Map.of());
        HttpResponse<String> createResp = mockResponse(201, createdCheckJson, Map.of());
        HttpResponse<String> patchResp = mockResponse(200, "{\"id\":987654,\"status\":\"completed\"}", Map.of());

        doReturn(tokenResp1, unauthorizedResp, tokenResp2, createResp, patchResp)
                .when(mockHttpClient).send(any(), any());

        GitHubCheckRunPayload inProgress = new GitHubCheckRunPayload(
                "AI ChangeGuard Risk Analysis",
                "abc12345",
                "https://aiguard-six.vercel.app/analysis/run-99",
                "run-99",
                "in_progress",
                null,
                Instant.now().toString(),
                null,
                new GitHubCheckRunPayload.Output("Analysis in progress", "Running...", null, List.of())
        );

        long checkRunId = apiClient.createCheckRun(installationId, "acme/payments", inProgress);
        assertThat(checkRunId).isEqualTo(987654L);

        GitHubCheckRunPayload completed = new GitHubCheckRunPayload(
                "AI ChangeGuard Risk Analysis",
                "abc12345",
                "https://aiguard-six.vercel.app/analysis/run-99",
                "run-99",
                "completed",
                "success",
                null,
                Instant.now().toString(),
                new GitHubCheckRunPayload.Output("LOW Risk", "Score: 10/100", null, List.of())
        );

        apiClient.updateCheckRun(installationId, "acme/payments", checkRunId, completed);

        ArgumentCaptor<HttpRequest> requestCaptor = ArgumentCaptor.forClass(HttpRequest.class);
        verify(mockHttpClient, times(5)).send(requestCaptor.capture(), any());
        List<HttpRequest> requests = requestCaptor.getAllValues();

        assertThat(requests.get(1).uri().toString())
                .isEqualTo("https://api.github.test/repos/acme/payments/check-runs");
        assertThat(requests.get(1).headers().firstValue("Authorization").get())
                .isEqualTo("Bearer ghs_token_old");

        assertThat(requests.get(3).uri().toString())
                .isEqualTo("https://api.github.test/repos/acme/payments/check-runs");
        assertThat(requests.get(3).headers().firstValue("Authorization").get())
                .isEqualTo("Bearer ghs_token_fresh");

        assertThat(requests.get(4).method()).isEqualTo("PATCH");
        assertThat(requests.get(4).uri().toString())
                .isEqualTo("https://api.github.test/repos/acme/payments/check-runs/987654");
    }

    @Test
    @DisplayName("fetchInstallation throws UNAUTHORIZED when GITHUB_APP_ID is missing")
    void fetchInstallationRejectsMissingAppId() {
        properties.setAppId("  ");

        assertThatThrownBy(() -> apiClient.fetchInstallation(189447675L))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED);
                    assertThat(cge.getMessage()).contains("GitHub App ID is not configured");
                });
    }

    @Test
    @DisplayName("fetchInstallation throws UNAUTHORIZED when private key PEM is missing")
    void fetchInstallationRejectsMissingPrivateKey() {
        properties.setPrivateKeyPem("");

        assertThatThrownBy(() -> apiClient.fetchInstallation(189447675L))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED);
                    assertThat(cge.getMessage()).contains("GitHub App private key is not configured");
                });
    }

    @Test
    @DisplayName("fetchInstallation throws UNAUTHORIZED when private key PEM is invalid")
    void fetchInstallationRejectsInvalidPrivateKey() {
        properties.setPrivateKeyPem("not-a-valid-pem-key");

        assertThatThrownBy(() -> apiClient.fetchInstallation(189447675L))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED);
                    assertThat(cge.getMessage()).contains("authentication configuration is invalid");
                    assertThat(cge.getMessage()).doesNotContain("not-a-valid-pem-key");
                });
    }

    @Test
    @DisplayName("fetchInstallation returns empty only on genuine GitHub HTTP 404")
    void fetchInstallationReturnsEmptyOn404() throws Exception {
        HttpResponse<String> mockResponse = mockResponse(404, "{\"message\":\"Not Found\"}", Map.of());
        doReturn(mockResponse).when(mockHttpClient).send(any(), any());

        assertThat(apiClient.fetchInstallation(189447675L)).isEmpty();
    }

    @Test
    @DisplayName("fetchInstallation throws UNAUTHORIZED on GitHub HTTP 401")
    void fetchInstallationThrowsUnauthorizedOn401() throws Exception {
        HttpResponse<String> mockResponse = mockResponse(401, "{\"message\":\"Bad credentials\"}", Map.of());
        doReturn(mockResponse).when(mockHttpClient).send(any(), any());

        assertThatThrownBy(() -> apiClient.fetchInstallation(189447675L))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED);
                });
    }

    @Test
    @DisplayName("fetchInstallation throws FORBIDDEN on GitHub HTTP 403")
    void fetchInstallationThrowsForbiddenOn403() throws Exception {
        HttpResponse<String> mockResponse = mockResponse(403, "{\"message\":\"Forbidden\"}", Map.of());
        doReturn(mockResponse).when(mockHttpClient).send(any(), any());

        assertThatThrownBy(() -> apiClient.fetchInstallation(189447675L))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN);
                });
    }

    @SuppressWarnings("unchecked")
    private HttpResponse<String> mockResponse(int statusCode, String body, Map<String, List<String>> headerMap) {
        HttpResponse<String> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(statusCode);
        when(response.body()).thenReturn(body);
        HttpHeaders headers = HttpHeaders.of(headerMap, (k, v) -> true);
        when(response.headers()).thenReturn(headers);
        return response;
    }
}
