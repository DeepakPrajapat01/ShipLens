package com.aichangeguard.integration.github.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.GitHubCheckRunPayload;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.model.GitHubRepositoryInfo;
import com.aichangeguard.integration.github.model.InstallationAccessToken;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Client for communicating with GitHub REST API with rate limit monitoring,
 * installation token exchange, and error handling.
 */
@Service
public class GitHubApiClient {

    private static final Logger log = LoggerFactory.getLogger(GitHubApiClient.class);

    private final GitHubAppProperties properties;
    private final GitHubAppTokenService tokenService;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    // Per-installation lock to prevent duplicate concurrent access token requests
    private final Map<Long, Object> installationLocks = new ConcurrentHashMap<>();

    // Rate limit tracking
    private final AtomicInteger rateLimitRemaining = new AtomicInteger(5000);
    private final AtomicInteger rateLimitTotal = new AtomicInteger(5000);
    private final AtomicLong rateLimitResetEpoch = new AtomicLong(0);

    @Autowired
    public GitHubApiClient(GitHubAppProperties properties, GitHubAppTokenService tokenService, ObjectMapper objectMapper) {
        this(properties, tokenService, objectMapper, HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(properties.getConnectTimeoutMs()))
                .build());
    }

    public GitHubApiClient(
            GitHubAppProperties properties,
            GitHubAppTokenService tokenService,
            ObjectMapper objectMapper,
            HttpClient httpClient
    ) {
        this.properties = properties;
        this.tokenService = tokenService;
        this.objectMapper = objectMapper;
        this.httpClient = httpClient;
    }

    /**
     * Checks whether GitHub API calls should be deferred due to rate limit exhaustion.
     */
    public boolean isRateLimited() {
        int remaining = rateLimitRemaining.get();
        long resetEpoch = rateLimitResetEpoch.get();
        long now = Instant.now().getEpochSecond();

        if (remaining <= properties.getRateLimitThreshold()) {
            if (now < resetEpoch) {
                log.warn("GitHub API rate limit threshold reached: {} remaining (resets in {}s)",
                        remaining, resetEpoch - now);
                return true;
            }
        }
        return false;
    }

    /**
     * Updates recorded rate limit from GitHub response headers.
     */
    public void recordRateLimitHeaders(String limitHeader, String remainingHeader, String resetHeader) {
        try {
            if (limitHeader != null) {
                rateLimitTotal.set(Integer.parseInt(limitHeader));
            }
            if (remainingHeader != null) {
                rateLimitRemaining.set(Integer.parseInt(remainingHeader));
            }
            if (resetHeader != null) {
                rateLimitResetEpoch.set(Long.parseLong(resetHeader));
            }
        } catch (NumberFormatException e) {
            log.debug("Failed to parse GitHub rate limit headers: {}", e.getMessage());
        }
    }

    public RateLimitInfo getRateLimitInfo() {
        return new RateLimitInfo(
                rateLimitTotal.get(),
                rateLimitRemaining.get(),
                Instant.ofEpochSecond(rateLimitResetEpoch.get()),
                isRateLimited()
        );
    }

    /**
     * Exchanges a GitHub App JWT for a scoped installation access token via:
     * POST /app/installations/{installation_id}/access_tokens
     *
     * @param installationId GitHub App installation identifier
     * @return InstallationAccessToken containing raw token and expiration timestamp
     */
    public InstallationAccessToken createInstallationAccessToken(Long installationId) {
        if (installationId == null) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "Installation ID cannot be null");
        }

        if (isRateLimited()) {
            throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub API rate limit exceeded");
        }

        String jwt;
        try {
            jwt = tokenService.createSignedJwt();
        } catch (Exception e) {
            log.warn("Cannot create GitHub App JWT for installation token exchange (installation {}): {}",
                    installationId, e.getMessage());
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Failed to generate GitHub App JWT for token exchange: " + e.getMessage());
        }

        if (jwt == null || jwt.isBlank()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub App credentials are not configured");
        }

        try {
            String url = properties.getApiBaseUrl() + "/app/installations/" + installationId + "/access_tokens";
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("Authorization", "Bearer " + jwt)
                    .header("Accept", "application/vnd.github+json")
                    .header("X-GitHub-Api-Version", "2022-11-28")
                    .header("Content-Type", "application/json")
                    .header("User-Agent", "ai-changeguard")
                    .timeout(Duration.ofMillis(properties.getReadTimeoutMs()))
                    .POST(HttpRequest.BodyPublishers.ofString("{}"))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

            recordRateLimitHeaders(
                    response.headers().firstValue("x-ratelimit-limit").orElse(null),
                    response.headers().firstValue("x-ratelimit-remaining").orElse(null),
                    response.headers().firstValue("x-ratelimit-reset").orElse(null)
            );

            if (response.statusCode() == 401) {
                log.warn("GitHub App authentication failed when requesting installation token for installation {}", installationId);
                throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub App authentication failed. Check App ID and Private Key.");
            }

            if (response.statusCode() == 404) {
                log.warn("GitHub installation {} not found on GitHub", installationId);
                throw new ChangeGuardException(ErrorCode.RESOURCE_NOT_FOUND, "GitHub App installation not found: " + installationId);
            }

            if (response.statusCode() == 403) {
                log.warn("Access forbidden for installation token request {}", installationId);
                throw new ChangeGuardException(ErrorCode.FORBIDDEN, "GitHub installation " + installationId + " access forbidden.");
            }

            if (response.statusCode() != 201 && response.statusCode() != 200) {
                log.warn("GitHub API error requesting installation token for installation {}: HTTP {}",
                        installationId, response.statusCode());
                throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub API returned error HTTP " + response.statusCode());
            }

            JsonNode root = objectMapper.readTree(response.body());
            String token = root.path("token").asText(null);
            String expiresAtStr = root.path("expires_at").asText(null);

            if (token == null || token.isBlank()) {
                throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub API response did not contain an access token.");
            }

            Instant expiresAt = expiresAtStr != null && !expiresAtStr.isBlank()
                    ? Instant.parse(expiresAtStr)
                    : Instant.now().plusSeconds(3600);

            log.info("Successfully exchanged GitHub App JWT for installation access token (installation {})", installationId);
            return new InstallationAccessToken(token, expiresAt);
        } catch (ChangeGuardException cge) {
            throw cge;
        } catch (Exception e) {
            log.warn("Failed to exchange installation token for installation {}: {}", installationId, e.getMessage());
            throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "Failed to communicate with GitHub API: " + e.getMessage());
        }
    }

    /**
     * Retrieves an installation access token, reusing cached tokens and refreshing
     * before expiration. Thread-safe and deduplicates concurrent requests for the same installation.
     *
     * @param installationId GitHub App installation identifier
     * @return valid installation access token string
     */
    public String getInstallationAccessToken(Long installationId) {
        if (installationId == null) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "Installation ID cannot be null");
        }

        // 1. Fast cache check
        var cached = tokenService.getCachedInstallationToken(installationId);
        if (cached.isPresent()) {
            return cached.token();
        }

        // 2. Lock per installation to prevent duplicate simultaneous token requests
        Object lock = installationLocks.computeIfAbsent(installationId, k -> new Object());
        synchronized (lock) {
            // Re-check cache inside critical section
            cached = tokenService.getCachedInstallationToken(installationId);
            if (cached.isPresent()) {
                return cached.token();
            }

            InstallationAccessToken tokenData = createInstallationAccessToken(installationId);
            tokenService.cacheInstallationToken(installationId, tokenData.token(), tokenData.expiresAt());
            return tokenData.token();
        }
    }

    /**
     * Fetches repositories accessible to an installation using an Installation Access Token,
     * following GitHub REST API pagination across all pages.
     */
    public Set<String> fetchInstallationRepositories(Long installationId) {
        List<GitHubRepositoryInfo> detailed = fetchInstallationRepositoriesDetailed(installationId);
        Set<String> repos = new HashSet<>();
        for (GitHubRepositoryInfo info : detailed) {
            if (info.fullName() != null && !info.fullName().isBlank()) {
                repos.add(info.fullName());
            }
        }
        return repos;
    }

    /**
     * Fetches detailed repository metadata accessible to an installation across all pages of
     * {@code GET /installation/repositories}.
     */
    public List<GitHubRepositoryInfo> fetchInstallationRepositoriesDetailed(Long installationId) {
        if (installationId == null) {
            return Collections.emptyList();
        }

        if (isRateLimited()) {
            throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub API rate limit exceeded");
        }

        String installationToken = getInstallationAccessToken(installationId);
        if (installationToken == null || installationToken.isBlank()) {
            return Collections.emptyList();
        }

        Map<String, GitHubRepositoryInfo> collected = new LinkedHashMap<>();
        final int perPage = 100;
        final int maxPages = 50;

        try {
            String nextUrl = properties.getApiBaseUrl() + "/installation/repositories?per_page=" + perPage + "&page=1";
            int pageCount = 0;

            while (nextUrl != null && pageCount < maxPages) {
                pageCount++;
                HttpRequest request = HttpRequest.newBuilder()
                        .uri(URI.create(nextUrl))
                        .header("Authorization", "Bearer " + installationToken)
                        .header("Accept", "application/vnd.github+json")
                        .header("X-GitHub-Api-Version", "2022-11-28")
                        .header("User-Agent", "ai-changeguard")
                        .timeout(Duration.ofMillis(properties.getReadTimeoutMs()))
                        .GET()
                        .build();

                HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

                recordRateLimitHeaders(
                        response.headers().firstValue("x-ratelimit-limit").orElse(null),
                        response.headers().firstValue("x-ratelimit-remaining").orElse(null),
                        response.headers().firstValue("x-ratelimit-reset").orElse(null)
                );

                if (response.statusCode() == 401 || response.statusCode() == 403) {
                    log.warn("GitHub installation {} permissions revoked or forbidden: HTTP {}",
                            installationId, response.statusCode());
                    throw new ChangeGuardException(
                            ErrorCode.FORBIDDEN,
                            "GitHub App installation permissions were revoked or access is forbidden."
                    );
                }

                if (response.statusCode() == 404) {
                    log.warn("GitHub installation {} not found while listing repositories", installationId);
                    throw new ChangeGuardException(
                            ErrorCode.RESOURCE_NOT_FOUND,
                            "GitHub App installation was deleted or not found: " + installationId
                    );
                }

                if (response.statusCode() != 200) {
                    log.warn("GitHub API error fetching repositories for installation {}: HTTP {}",
                            installationId, response.statusCode());
                    throw new ChangeGuardException(
                            ErrorCode.INTEGRATION_ERROR,
                            "GitHub API returned error HTTP " + response.statusCode()
                    );
                }

                JsonNode root = objectMapper.readTree(response.body());
                JsonNode reposNode = root.path("repositories");
                int itemsOnPage = 0;
                if (reposNode.isArray()) {
                    for (JsonNode repo : reposNode) {
                        itemsOnPage++;
                        String fullName = repo.path("full_name").asText(null);
                        if (fullName != null && !fullName.isBlank()) {
                            String name = repo.path("name").asText(fullName.contains("/")
                                    ? fullName.substring(fullName.indexOf('/') + 1)
                                    : fullName);
                            collected.putIfAbsent(fullName, new GitHubRepositoryInfo(
                                    repo.path("id").asLong(0L),
                                    name,
                                    fullName,
                                    repo.path("default_branch").asText("main"),
                                    repo.path("private").asBoolean(false),
                                    repo.path("description").isTextual() ? repo.path("description").asText() : null,
                                    repo.path("html_url").isTextual() ? repo.path("html_url").asText() : null
                            ));
                        }
                    }
                }

                nextUrl = parseNextLinkHeader(response.headers().firstValue("link").orElse(null));
                if (nextUrl == null && itemsOnPage == perPage) {
                    nextUrl = properties.getApiBaseUrl()
                            + "/installation/repositories?per_page=" + perPage + "&page=" + (pageCount + 1);
                }
            }

            return new ArrayList<>(collected.values());
        } catch (ChangeGuardException cge) {
            throw cge;
        } catch (Exception e) {
            log.warn("Failed to fetch repositories for installation {}: {}", installationId, e.getMessage());
            throw new ChangeGuardException(
                    ErrorCode.INTEGRATION_ERROR,
                    "Failed to fetch repositories from GitHub: " + e.getMessage()
            );
        }
    }

    private String parseNextLinkHeader(String linkHeader) {
        if (linkHeader == null || linkHeader.isBlank()) {
            return null;
        }
        String[] parts = linkHeader.split(",");
        for (String part : parts) {
            String trimmed = part.trim();
            if (trimmed.contains("rel=\"next\"") || trimmed.contains("rel='next'")) {
                int start = trimmed.indexOf('<');
                int end = trimmed.indexOf('>');
                if (start >= 0 && end > start) {
                    return trimmed.substring(start + 1, end).trim();
                }
            }
        }
        return null;
    }

    /**
     * Fetches installation details directly from GitHub API using the signed GitHub App JWT.
     * Returns empty only when GitHub responds with HTTP 404 for the requested installation.
     * Missing or invalid GitHub App credentials propagate as {@link ChangeGuardException}.
     */
    public Optional<GitHubInstallation> fetchInstallation(Long installationId) {
        if (installationId == null) {
            return Optional.empty();
        }

        if (isRateLimited()) {
            throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub API rate limit exceeded");
        }

        if (properties.getAppId() == null || properties.getAppId().isBlank()) {
            log.warn("GitHub App ID is not configured when fetching installation {}", installationId);
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub App ID is not configured.");
        }

        if (properties.getPrivateKeyPem() == null || properties.getPrivateKeyPem().isBlank()) {
            log.warn("GitHub App private key is not configured when fetching installation {}", installationId);
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub App private key is not configured.");
        }

        String jwt;
        try {
            jwt = tokenService.createSignedJwt();
        } catch (ChangeGuardException cge) {
            log.warn("Cannot create GitHub App JWT to fetch installation {}: {}", installationId, cge.getMessage());
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub App authentication configuration is invalid.");
        } catch (Exception e) {
            log.warn("Cannot create GitHub App JWT to fetch installation {}: {}", installationId, e.getMessage());
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Failed to generate GitHub App authentication token.");
        }

        if (jwt == null || jwt.isBlank()) {
            log.warn("Generated GitHub App JWT was blank when fetching installation {}", installationId);
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub App credentials are not configured.");
        }

        try {
            String url = properties.getApiBaseUrl() + "/app/installations/" + installationId;
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("Authorization", "Bearer " + jwt)
                    .header("Accept", "application/vnd.github+json")
                    .header("X-GitHub-Api-Version", "2022-11-28")
                    .header("User-Agent", "ai-changeguard")
                    .timeout(Duration.ofMillis(properties.getReadTimeoutMs()))
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

            recordRateLimitHeaders(
                    response.headers().firstValue("x-ratelimit-limit").orElse(null),
                    response.headers().firstValue("x-ratelimit-remaining").orElse(null),
                    response.headers().firstValue("x-ratelimit-reset").orElse(null)
            );

            if (response.statusCode() == 404) {
                return Optional.empty();
            }

            if (response.statusCode() == 401) {
                log.warn("GitHub App authentication failed when fetching installation {}", installationId);
                throw new ChangeGuardException(
                        ErrorCode.UNAUTHORIZED,
                        "GitHub App authentication failed. Check App ID and Private Key."
                );
            }

            if (response.statusCode() == 403) {
                log.warn("Access forbidden when fetching GitHub installation {}", installationId);
                throw new ChangeGuardException(
                        ErrorCode.FORBIDDEN,
                        "GitHub installation " + installationId + " access forbidden."
                );
            }

            if (response.statusCode() != 200) {
                log.warn("GitHub API error fetching installation {}: HTTP {}", installationId, response.statusCode());
                throw new ChangeGuardException(
                        ErrorCode.INTEGRATION_ERROR,
                        "GitHub API returned error HTTP " + response.statusCode()
                );
            }

            JsonNode root = objectMapper.readTree(response.body());
            if (root.hasNonNull("app_id") && properties.getAppId() != null && !properties.getAppId().isBlank()) {
                String returnedAppId = root.path("app_id").asText();
                if (!properties.getAppId().trim().equals(returnedAppId)) {
                    throw new ChangeGuardException(
                            ErrorCode.INVALID_REQUEST,
                            "Installation does not belong to the configured GitHub App"
                    );
                }
            }
            String login = root.path("account").path("login").asText();
            String type = root.path("account").path("type").asText("User");
            String selection = root.path("repository_selection").asText("all");
            boolean active = !root.path("suspended_at").isTextual();

            Instant now = Instant.now();
            return Optional.of(new GitHubInstallation(
                    installationId,
                    login,
                    type,
                    selection,
                    active,
                    Collections.emptySet(),
                    now,
                    now
            ));
        } catch (ChangeGuardException cge) {
            throw cge;
        } catch (Exception e) {
            log.warn("Failed to fetch installation {} from GitHub API: {}", installationId, e.getMessage());
            throw new ChangeGuardException(
                    ErrorCode.INTEGRATION_ERROR,
                    "Failed to communicate with GitHub API: " + e.getMessage()
            );
        }
    }

    /**
     * Creates a GitHub Check Run via {@code POST /repos/{owner}/{repo}/check-runs}.
     * Automatically refreshes and retries once if the cached installation token returns 401.
     */
    public long createCheckRun(Long installationId, String repoFullName, GitHubCheckRunPayload payload) {
        validateRepoFullName(repoFullName);
        String url = properties.getApiBaseUrl() + "/repos/" + repoFullName + "/check-runs";
        HttpResponse<String> response = sendInstallationJsonRequest(installationId, "POST", url, payload);

        if (response.statusCode() != 201 && response.statusCode() != 200) {
            throw mapChecksApiError("create check run", installationId, repoFullName, response.statusCode());
        }

        try {
            JsonNode root = objectMapper.readTree(response.body());
            long checkRunId = root.path("id").asLong(0L);
            if (checkRunId <= 0) {
                throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub Checks API response missing check run id");
            }
            return checkRunId;
        } catch (ChangeGuardException cge) {
            throw cge;
        } catch (Exception e) {
            throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "Failed to parse GitHub check run response: " + e.getMessage());
        }
    }

    /**
     * Updates an existing GitHub Check Run via {@code PATCH /repos/{owner}/{repo}/check-runs/{check_run_id}}.
     * Automatically refreshes and retries once if the cached installation token returns 401.
     */
    public void updateCheckRun(Long installationId, String repoFullName, long checkRunId, GitHubCheckRunPayload payload) {
        validateRepoFullName(repoFullName);
        if (checkRunId <= 0) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "Valid positive checkRunId is required");
        }
        String url = properties.getApiBaseUrl() + "/repos/" + repoFullName + "/check-runs/" + checkRunId;
        HttpResponse<String> response = sendInstallationJsonRequest(installationId, "PATCH", url, payload);

        if (response.statusCode() != 200 && response.statusCode() != 201) {
            throw mapChecksApiError("update check run", installationId, repoFullName, response.statusCode());
        }
    }

    private HttpResponse<String> sendInstallationJsonRequest(
            Long installationId,
            String method,
            String url,
            Object bodyObj
    ) {
        if (isRateLimited()) {
            throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub API rate limit exceeded");
        }

        String jsonBody;
        try {
            jsonBody = objectMapper.writeValueAsString(bodyObj);
        } catch (Exception e) {
            throw new ChangeGuardException(ErrorCode.INTERNAL_SERVER_ERROR, "Failed to serialize GitHub Checks payload");
        }

        for (int attempt = 0; attempt < 2; attempt++) {
            String installationToken = getInstallationAccessToken(installationId);
            if (installationToken == null || installationToken.isBlank()) {
                throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub installation access token unavailable");
            }

            try {
                HttpRequest.Builder builder = HttpRequest.newBuilder()
                        .uri(URI.create(url))
                        .header("Authorization", "Bearer " + installationToken)
                        .header("Accept", "application/vnd.github+json")
                        .header("X-GitHub-Api-Version", "2022-11-28")
                        .header("Content-Type", "application/json")
                        .header("User-Agent", "ai-changeguard")
                        .timeout(Duration.ofMillis(properties.getReadTimeoutMs()));

                if ("PATCH".equalsIgnoreCase(method)) {
                    builder.method("PATCH", HttpRequest.BodyPublishers.ofString(jsonBody));
                } else {
                    builder.POST(HttpRequest.BodyPublishers.ofString(jsonBody));
                }

                HttpResponse<String> response = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());

                recordRateLimitHeaders(
                        response.headers().firstValue("x-ratelimit-limit").orElse(null),
                        response.headers().firstValue("x-ratelimit-remaining").orElse(null),
                        response.headers().firstValue("x-ratelimit-reset").orElse(null)
                );

                if (response.statusCode() == 401 && attempt == 0) {
                    log.warn("Installation token rejected (401) for installation {}; evicting cache and refreshing", installationId);
                    tokenService.evictInstallationToken(installationId);
                    continue;
                }

                return response;
            } catch (ChangeGuardException cge) {
                throw cge;
            } catch (Exception e) {
                log.warn("Network error calling GitHub Checks API for {} (installation {}): {}",
                        repoFullNameWithoutSecrets(url), installationId, e.getMessage());
                throw new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "Failed to communicate with GitHub Checks API: " + e.getMessage());
            }
        }

        throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub installation token rejected after refresh");
    }

    private ChangeGuardException mapChecksApiError(String op, Long installationId, String repoFullName, int status) {
        log.warn("GitHub API failed to {} for '{}' (installation {}): HTTP {}", op, repoFullName, installationId, status);
        if (status == 401) {
            return new ChangeGuardException(ErrorCode.UNAUTHORIZED, "GitHub installation token unauthorized for Checks API");
        }
        if (status == 403) {
            return new ChangeGuardException(ErrorCode.FORBIDDEN, "GitHub App lacks Checks permission or installation was revoked");
        }
        if (status == 404) {
            return new ChangeGuardException(ErrorCode.RESOURCE_NOT_FOUND, "GitHub repository or check run not found: " + repoFullName);
        }
        return new ChangeGuardException(ErrorCode.INTEGRATION_ERROR, "GitHub Checks API returned HTTP " + status);
    }

    private void validateRepoFullName(String repoFullName) {
        if (repoFullName == null || !repoFullName.matches("^[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+$")) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "Invalid repository full name");
        }
    }

    private String repoFullNameWithoutSecrets(String url) {
        return url;
    }

    public record RateLimitInfo(
            int totalLimit,
            int remaining,
            Instant resetAt,
            boolean isThrottled
    ) {}
}
