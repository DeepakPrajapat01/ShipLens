package com.aichangeguard.pullrequest.model;

import com.aichangeguard.risk.model.RiskLevel;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;

/**
 * Summary DTO of a tracked pull request and its latest risk status.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PullRequestSummaryDto(
        String id,
        String repositoryId,
        String repositoryFullName,
        int prNumber,
        String title,
        String baseRef,
        String baseSha,
        String headRef,
        String headSha,
        String authorLogin,
        String state,
        String latestRunId,
        RiskLevel latestRiskLevel,
        Integer latestRiskScore,
        Instant createdAt,
        Instant updatedAt
) {
    public PullRequestSummaryDto withLatestRun(String runId, RiskLevel riskLevel, Integer riskScore) {
        return new PullRequestSummaryDto(
                id, repositoryId, repositoryFullName, prNumber, title,
                baseRef, baseSha, headRef, headSha, authorLogin, state,
                runId, riskLevel, riskScore, createdAt, Instant.now()
        );
    }
}

