package com.aichangeguard.integration.github.api;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.GitHubInstallUrlResponse;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.model.GitHubInstallationStatusDto;
import com.aichangeguard.integration.github.model.GitHubInstallationVerifyRequest;
import com.aichangeguard.integration.github.model.GitHubInstallationVerifyResponse;
import com.aichangeguard.integration.github.model.GitHubRepositoryInfo;
import com.aichangeguard.integration.github.model.SelectGitHubRepositoriesRequest;
import com.aichangeguard.integration.github.service.GitHubInstallationManager;
import com.aichangeguard.integration.github.store.GitHubCallbackStateStore;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.security.context.SecurityContext;
import com.aichangeguard.security.context.UserPrincipal;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * REST controller managing tenant GitHub App onboarding, connection status,
 * installation verification, and accessible repository selection.
 */
@RestController
@RequestMapping("/api/v1/integrations/github")
public class GitHubInstallationController {

    private static final Logger log = LoggerFactory.getLogger(GitHubInstallationController.class);

    private final GitHubInstallationManager installationManager;
    private final GitHubAppProperties appProperties;
    private final GitHubCallbackStateStore callbackStateStore;
    private final ManagedRepositoryStore repositoryStore;

    public GitHubInstallationController(
            GitHubInstallationManager installationManager,
            GitHubAppProperties appProperties,
            GitHubCallbackStateStore callbackStateStore,
            ManagedRepositoryStore repositoryStore
    ) {
        this.installationManager = installationManager;
        this.appProperties = appProperties;
        this.callbackStateStore = callbackStateStore;
        this.repositoryStore = repositoryStore;
    }

    /**
     * Retrieves the current authenticated tenant's GitHub App connection status.
     */
    @GetMapping(value = "/status", produces = "application/json")
    public ResponseEntity<GitHubInstallationStatusDto> getStatus() {
        UserPrincipal user = requireAuthenticatedUser();
        GitHubInstallationStatusDto status = installationManager.getInstallationForOwner(user.id())
                .map(GitHubInstallationStatusDto::connected)
                .orElseGet(GitHubInstallationStatusDto::disconnected);

        return ResponseEntity.ok(status);
    }

    /**
     * Generates the GitHub App installation URL with a single-use cryptographic state
     * bound to the authenticated user.
     */
    @GetMapping(value = "/install-url", produces = "application/json")
    public ResponseEntity<GitHubInstallUrlResponse> getInstallUrl() {
        UserPrincipal user = requireAuthenticatedUser();

        String configuredUrl = appProperties.getInstallUrl();
        String appName = appProperties.getAppName() != null && !appProperties.getAppName().isBlank()
                ? appProperties.getAppName()
                : "ai-changeguard";

        String baseInstallUrl = (configuredUrl != null && !configuredUrl.isBlank())
                ? configuredUrl
                : "https://github.com/apps/" + appName + "/installations/new";

        String state = callbackStateStore.issueState(user.id());
        String separator = baseInstallUrl.contains("?") ? "&" : "?";
        String installUrlWithState = baseInstallUrl + separator + "state="
                + URLEncoder.encode(state, StandardCharsets.UTF_8);

        return ResponseEntity.ok(new GitHubInstallUrlResponse(
                installUrlWithState,
                appProperties.getAppId(),
                appName,
                state
        ));
    }

    /**
     * Validates the single-use callback state bound to the authenticated user, verifies the
     * installation ID against GitHub, and associates it with the initiating tenant.
     */
    @PostMapping(value = "/verify", consumes = "application/json", produces = "application/json")
    public ResponseEntity<GitHubInstallationVerifyResponse> verifyInstallation(
            @RequestBody GitHubInstallationVerifyRequest request
    ) {
        UserPrincipal user = requireAuthenticatedUser();

        if (request == null) {
            throw new ChangeGuardException(
                    ErrorCode.INVALID_REQUEST,
                    "Verification request payload is required"
            );
        }

        // Validate and consume the single-use CSRF state bound to this user first
        callbackStateStore.consumeAndValidateState(request.state(), user.id());

        if (request.installationId() == null || request.installationId() <= 0) {
            throw new ChangeGuardException(
                    ErrorCode.INVALID_REQUEST,
                    "Missing or invalid installationId in verification request"
            );
        }

        GitHubInstallation verified = installationManager.verifyInstallation(
                request.installationId(),
                user.id()
        );

        GitHubInstallationVerifyResponse response = new GitHubInstallationVerifyResponse(
                true,
                "ACTIVE",
                GitHubInstallationStatusDto.connected(verified),
                "GitHub App installation verified and associated with user tenant."
        );

        return ResponseEntity.ok(response);
    }

    /**
     * Lists repositories accessible to the authenticated tenant's active GitHub App installation.
     */
    @GetMapping(value = "/repositories", produces = "application/json")
    public ResponseEntity<List<GitHubRepositoryInfo>> listInstallationRepositories() {
        UserPrincipal user = requireAuthenticatedUser();
        return ResponseEntity.ok(installationManager.listAccessibleRepositories(user.id()));
    }

    /**
     * Registers selected repositories from the authenticated tenant's GitHub App installation.
     */
    @PostMapping(value = "/repositories/select", consumes = "application/json", produces = "application/json")
    public ResponseEntity<List<ManagedRepository>> selectInstallationRepositories(
            @Valid @RequestBody SelectGitHubRepositoriesRequest request
    ) {
        UserPrincipal user = requireAuthenticatedUser();

        GitHubInstallation installation = installationManager.getInstallationForOwner(user.id())
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "No active GitHub App installation found for your account"
                ));

        if (!installation.active()) {
            throw new ChangeGuardException(
                    ErrorCode.FORBIDDEN,
                    "GitHub App installation is suspended or inactive"
            );
        }

        List<GitHubRepositoryInfo> accessibleList = installationManager.listAccessibleRepositories(user.id());
        Set<String> accessibleNames = accessibleList.stream()
                .map(GitHubRepositoryInfo::fullName)
                .collect(Collectors.toSet());

        List<ManagedRepository> existingOwned = repositoryStore.findAll().stream()
                .filter(r -> user.id().equals(r.ownerId()))
                .toList();

        List<ManagedRepository> registered = new ArrayList<>();
        Instant now = Instant.now();

        for (String rawFullName : request.repositories()) {
            String fullName = rawFullName != null ? rawFullName.trim() : "";
            if (fullName.isBlank()) {
                throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "Repository fullName cannot be blank");
            }

            boolean allowed = installation.allowsRepository(fullName)
                    && (accessibleNames.isEmpty() || accessibleNames.contains(fullName));
            if (!allowed) {
                throw new ChangeGuardException(
                        ErrorCode.FORBIDDEN,
                        "Repository is not accessible under your GitHub App installation: " + fullName
                );
            }

            String repoUrl = "https://github.com/" + fullName;
            ManagedRepository existing = existingOwned.stream()
                    .filter(r -> repoUrl.equalsIgnoreCase(r.repositoryPath()) || fullName.equalsIgnoreCase(r.name()))
                    .findFirst()
                    .orElse(null);

            if (existing != null) {
                registered.add(existing);
                continue;
            }

            GitHubRepositoryInfo meta = accessibleList.stream()
                    .filter(r -> fullName.equalsIgnoreCase(r.fullName()))
                    .findFirst()
                    .orElse(null);

            String repoId = "repo-" + UUID.randomUUID().toString().substring(0, 8);
            String defaultBranch = (meta != null && meta.defaultBranch() != null && !meta.defaultBranch().isBlank())
                    ? meta.defaultBranch()
                    : "main";
            String description = meta != null ? meta.description() : "Connected via GitHub App";

            ManagedRepository created = new ManagedRepository(
                    repoId,
                    fullName,
                    repoUrl,
                    defaultBranch,
                    description,
                    "CONNECTED",
                    now,
                    now,
                    RepositorySettingsDto.defaults(repoId, defaultBranch),
                    null,
                    null,
                    null,
                    user.id()
            );
            registered.add(repositoryStore.save(created));
        }

        log.info("Tenant {} registered {} GitHub repositories from installation {}",
                user.id(), registered.size(), installation.installationId());
        return ResponseEntity.ok(registered);
    }

    /**
     * Disconnects an existing GitHub App installation for the authenticated tenant.
     * Enforces tenant isolation: users may only disconnect installations they own.
     */
    @DeleteMapping("/installations/{id}")
    public ResponseEntity<Void> disconnectInstallation(@PathVariable Long id) {
        UserPrincipal user = requireAuthenticatedUser();

        if (id == null || id <= 0) {
            throw new ChangeGuardException(
                    ErrorCode.INVALID_REQUEST,
                    "Missing or invalid installationId in disconnect request"
            );
        }

        installationManager.disconnectInstallation(id, user.id());
        log.info("Tenant {} disconnected installation {}", user.id(), id);

        return ResponseEntity.noContent().build();
    }

    private UserPrincipal requireAuthenticatedUser() {
        return SecurityContext.getPrincipal()
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.UNAUTHORIZED,
                        "Authentication required for this resource"
                ));
    }
}

