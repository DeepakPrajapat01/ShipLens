package com.aichangeguard.orchestration.model;

import com.aichangeguard.risk.model.NormalizedRiskFinding;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;
import java.util.Map;

/**
 * Filtered findings and category distribution for an analysis run.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record AnalysisFindingsDto(
        String runId,
        int totalFindings,
        Map<String, Integer> severityCounts,
        Map<String, Integer> categoryCounts,
        List<NormalizedRiskFinding> findings
) {}

