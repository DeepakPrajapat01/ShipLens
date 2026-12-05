package com.aichangeguard.integration.github.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Response containing the installation URL and bound CSRF state for the AI ChangeGuard GitHub App.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GitHubInstallUrlResponse(
        String installUrl,
        String appId,
        String appName,
        String state
) {
    public GitHubInstallUrlResponse(String installUrl, String appId, String appName) {
        this(installUrl, appId, appName, null);
    }
}
