package com.aichangeguard.integration.github.model;

import jakarta.validation.constraints.NotEmpty;

import java.util.List;

/**
 * Request payload for registering selected repositories from a verified GitHub App installation.
 */
public record SelectGitHubRepositoriesRequest(
        @NotEmpty(message = "At least one repository fullName must be selected")
        List<String> repositories
) {}
