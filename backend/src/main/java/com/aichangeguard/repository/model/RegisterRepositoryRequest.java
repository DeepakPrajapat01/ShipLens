package com.aichangeguard.repository.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload to connect and register a repository for ongoing monitoring.
 */
public record RegisterRepositoryRequest(
        @NotBlank(message = "Repository name must not be blank")
        @Size(min = 1, max = 255, message = "Repository name must be between 1 and 255 characters")
        String name,

        @NotBlank(message = "Repository path must not be blank")
        String repositoryPath,

        String defaultBranch,

        String description
) {}

