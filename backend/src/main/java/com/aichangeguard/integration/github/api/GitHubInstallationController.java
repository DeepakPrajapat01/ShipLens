package com.aichangeguard.integration.github.api;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.integration.github.config.GitHubAppProperties;
import com.aichangeguard.integration.github.model.GitHubInstallUrlResponse;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.model.GitHubInstallationStatusDto;
import com.aichangeguard.integration.github.model.GitHubInstallationVerifyRequest;
import com.aichangeguard.integration.github.model.GitHubInstallationVerifyResponse;
import com.aichangeguard.integration.github.service.GitHubInstallationManager;
import com.aichangeguard.security.context.SecurityContext;
import com.aichangeguard.security.context.UserPrincipal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller managing tenant GitHub App onboarding, connection status, and installation verification.
 */
@RestController
@RequestMapping("/api/v1/integrations/github")
public class GitHubInstallationController {

    private static final Logger log = LoggerFactory.getLogger(GitHubInstallationController.class);

    private final GitHubInstallationManager installationManager;
    private final GitHubAppProperties appProperties;

    public GitHubInstallationController(
            GitHubInstallationManager installationManager,
            GitHubAppProperties appProperties
    ) {
        this.installationManager = installationManager;
        this.appProperties = appProperties;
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
     * Generates or retrieves the public GitHub App installation URL for the onboarding redirect.
     */
    @GetMapping(value = "/install-url", produces = "application/json")
    public ResponseEntity<GitHubInstallUrlResponse> getInstallUrl() {
        requireAuthenticatedUser();

        String configuredUrl = appProperties.getInstallUrl();
        String appName = appProperties.getAppName() != null && !appProperties.getAppName().isBlank()
                ? appProperties.getAppName()
                : "ai-changeguard";

        String installUrl = (configuredUrl != null && !configuredUrl.isBlank())
                ? configuredUrl
                : "https://github.com/apps/" + appName + "/installations/new";

        return ResponseEntity.ok(new GitHubInstallUrlResponse(
                installUrl,
                appProperties.getAppId(),
                appName
        ));
    }

    /**
     * Verifies an installation ID received via GitHub callback and binds it to the authenticated tenant.
     * Enforces tenant isolation and rejects claims on installations belonging to other tenants.
     */
    @PostMapping(value = "/verify", consumes = "application/json", produces = "application/json")
    public ResponseEntity<GitHubInstallationVerifyResponse> verifyInstallation(
            @RequestBody GitHubInstallationVerifyRequest request
    ) {
        UserPrincipal user = requireAuthenticatedUser();

        if (request == null || request.installationId() == null || request.installationId() <= 0) {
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

