package com.aichangeguard.repository.model;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;

/**
 * Domain representation of a registered, monitored code repository.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ManagedRepository(
        String id,
        String name,
        String repositoryPath,
        String defaultBranch,
        String description,
        String status,
        Instant createdAt,
        Instant updatedAt,
        RepositorySettingsDto settings,
        Instant lastAnalyzedAt,
        String lastRiskLevel,
        Integer lastRiskScore,
        String ownerId
) {
    public ManagedRepository(
            String id, String name, String repositoryPath, String defaultBranch,
            String description, String status, Instant createdAt, Instant updatedAt,
            RepositorySettingsDto settings, Instant lastAnalyzedAt, String lastRiskLevel, Integer lastRiskScore
    ) {
        this(id, name, repositoryPath, defaultBranch, description, status, createdAt, updatedAt, settings, lastAnalyzedAt, lastRiskLevel, lastRiskScore, null);
    }

    public ManagedRepository withSettings(RepositorySettingsDto newSettings) {
        return new ManagedRepository(
                id, name, repositoryPath, defaultBranch, description, status,
                createdAt, Instant.now(), newSettings, lastAnalyzedAt, lastRiskLevel, lastRiskScore, ownerId
        );
    }

    public ManagedRepository withAnalysisSummary(Instant analyzedAt, String riskLevel, Integer riskScore) {
        return new ManagedRepository(
                id, name, repositoryPath, defaultBranch, description, status,
                createdAt, Instant.now(), settings, analyzedAt, riskLevel, riskScore, ownerId
        );
    }

    public ManagedRepository withOwner(String newOwnerId) {
        return new ManagedRepository(
                id, name, repositoryPath, defaultBranch, description, status,
                createdAt, Instant.now(), settings, lastAnalyzedAt, lastRiskLevel, lastRiskScore, newOwnerId
        );
    }
}
