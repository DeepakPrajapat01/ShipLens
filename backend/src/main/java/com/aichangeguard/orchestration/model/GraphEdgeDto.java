package com.aichangeguard.orchestration.model;

import com.aichangeguard.analysis.model.SourceRange;
import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Directed edge in the visual dependency graph representation.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GraphEdgeDto(
        String sourceNodeId,
        String targetNodeId,
        String type,
        String resolutionStatus,
        String evidence,
        SourceRange callSite
) {}

