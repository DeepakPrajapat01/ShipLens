package com.aichangeguard.orchestration.model;

import com.aichangeguard.dependency.model.GraphReport;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * Complete serialized representation of the code dependency graph for frontend interactive visualization.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record DependencyGraphDto(
        String runId,
        List<GraphNodeDto> nodes,
        List<GraphEdgeDto> edges,
        GraphReport summary,
        List<UnresolvedInvocationDto> unresolvedInvocations
) {}

