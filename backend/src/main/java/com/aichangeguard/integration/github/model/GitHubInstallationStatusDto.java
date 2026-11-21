package com.aichangeguard.integration.github.model;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.Set;

/**
 * Data transfer object representing the tenant's GitHub App connection status.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GitHubInstallationStatusDto(
        boolean connected,
        Long installationId,
        String accountLogin,
        String accountType,
        String repositorySelection,
        Integer repositoryCount,
        Set<String> permittedRepositories,
        Instant createdAt,
        Instant updatedAt,
        String installedBy
) {
    public static GitHubInstallationStatusDto disconnected() {
        return new GitHubInstallationStatusDto(
                false, null, null, null, null, null, null, null, null, null
        );
    }

    public static GitHubInstallationStatusDto connected(GitHubInstallation installation) {
        if (installation == null) {
            return disconnected();
        }
        int count = installation.permittedRepositories() != null ? installation.permittedRepositories().size() : 0;
        return new GitHubInstallationStatusDto(
                true,
                installation.installationId(),
                installation.accountLogin(),
                installation.accountType(),
                installation.repositorySelection(),
                count,
                installation.permittedRepositories(),
                installation.createdAt(),
                installation.updatedAt(),
                installation.ownerId()
        );
    }
}

