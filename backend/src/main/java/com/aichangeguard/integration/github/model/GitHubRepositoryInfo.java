package com.aichangeguard.integration.github.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Metadata for a GitHub repository accessible to a verified GitHub App installation.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GitHubRepositoryInfo(
        long id,
        String name,
        String fullName,
        String defaultBranch,
        boolean privateRepo,
        String description,
        String htmlUrl
) {}
