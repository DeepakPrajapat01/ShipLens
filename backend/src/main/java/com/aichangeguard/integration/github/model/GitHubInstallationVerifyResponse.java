package com.aichangeguard.integration.github.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Response payload returned after verifying and associating a GitHub App installation.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GitHubInstallationVerifyResponse(
        boolean verified,
        String status,
        GitHubInstallationStatusDto installation,
        String message
) {}

