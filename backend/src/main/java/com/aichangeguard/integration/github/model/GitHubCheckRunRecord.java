package com.aichangeguard.integration.github.model;

import java.time.Instant;

/**
 * Persistent record tracking GitHub Check Run publication and retry state.
 */
public record GitHubCheckRunRecord(
        String id,
        long installationId,
        String ownerId,
        String repositoryFullName,
        int pullRequestNumber,
        String headSha,
        String runId,
        Long checkRunId,
        String checkName,
        String status,
        String conclusion,
        String publicationState,
        int attemptCount,
        String lastError,
        Instant createdAt,
        Instant updatedAt
) {}
