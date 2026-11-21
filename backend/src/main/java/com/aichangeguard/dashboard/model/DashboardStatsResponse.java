package com.aichangeguard.dashboard.model;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;

/**
 * Aggregated statistics and health metrics for the SaaS dashboard view.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record DashboardStatsResponse(
        int totalRepositories,
        int activePullRequests,
        int totalAnalysisRuns,
        int highRiskRuns,
        int moderateRiskRuns,
        int lowRiskRuns,
        int indeterminateRiskRuns,
        long averageDurationMs,
        double passRatePercent,
        Instant generatedAt
) {}

