package com.aichangeguard.dashboard.model;

import com.aichangeguard.risk.model.RiskLevel;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;

/**
 * Event entry in the chronological dashboard activity feed.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record DashboardActivityItem(
        String id,
        String type,
        String title,
        String description,
        String repositoryId,
        String repositoryName,
        String runId,
        Integer prNumber,
        RiskLevel riskLevel,
        Instant timestamp
) {}

