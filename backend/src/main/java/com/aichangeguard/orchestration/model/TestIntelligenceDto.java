package com.aichangeguard.orchestration.model;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * Complete test intelligence report containing selection metrics, candidate rationales, and execution outcomes.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TestIntelligenceDto(
        String runId,
        TestSelectionSummaryDto summary,
        List<SelectedTestDto> selectedTests,
        List<TestExecutionDetailDto> executions,
        String executionLogs
) {}

