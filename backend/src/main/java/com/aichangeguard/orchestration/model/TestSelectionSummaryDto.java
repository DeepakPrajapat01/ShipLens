package com.aichangeguard.orchestration.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Summary metrics of test discovery, selection, and isolated execution.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TestSelectionSummaryDto(
        int totalDiscovered,
        int totalSelected,
        int totalExecuted,
        int passedCount,
        int failedCount,
        int skippedCount,
        boolean fallbackTriggered,
        String fallbackReason
) {}

