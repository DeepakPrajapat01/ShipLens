package com.aichangeguard.repository.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

import java.util.Collections;
import java.util.List;

/**
 * Configuration settings for a managed repository.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record RepositorySettingsDto(
        String repositoryId,
        String defaultBranch,
        boolean autoAnalyzePrs,
        @Min(value = 1, message = "Low risk threshold must be at least 1")
        @Max(value = 99, message = "Low risk threshold must be under 100")
        int riskLowThreshold,
        @Min(value = 1, message = "Moderate risk threshold must be at least 1")
        @Max(value = 99, message = "Moderate risk threshold must be under 100")
        int riskModerateThreshold,
        @Min(value = 1, message = "Max directory depth must be at least 1")
        int maxDirectoryDepth,
        @Min(value = 100, message = "Max file inspection count must be at least 100")
        int maxFileInspectionCount,
        @Min(value = 10, message = "Test timeout must be at least 10 seconds")
        int testTimeoutSeconds,
        List<String> excludedPaths
) {
    public static RepositorySettingsDto defaults(String repositoryId, String defaultBranch) {
        return new RepositorySettingsDto(
                repositoryId,
                defaultBranch != null && !defaultBranch.isBlank() ? defaultBranch : "main",
                true,
                29,
                69,
                15,
                50000,
                180,
                Collections.emptyList()
        );
    }
}

