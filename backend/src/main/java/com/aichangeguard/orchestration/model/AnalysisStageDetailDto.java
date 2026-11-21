package com.aichangeguard.orchestration.model;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;

/**
 * Progression and timing details for an individual analysis pipeline stage.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record AnalysisStageDetailDto(
        AnalysisStage stage,
        String name,
        String status,
        int progressPercent,
        String description,
        Instant startedAt,
        Instant completedAt,
        Long durationMs
) {}

