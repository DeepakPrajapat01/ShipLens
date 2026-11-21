package com.aichangeguard.integration.github.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Response containing the public installation URL for the AI ChangeGuard GitHub App.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GitHubInstallUrlResponse(
        String installUrl,
        String appId,
        String appName
) {}

