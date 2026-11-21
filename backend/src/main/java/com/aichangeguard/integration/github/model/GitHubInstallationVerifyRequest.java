package com.aichangeguard.integration.github.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Request payload sent during GitHub App installation callback verification.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GitHubInstallationVerifyRequest(
        Long installationId,
        String setupAction
) {}

