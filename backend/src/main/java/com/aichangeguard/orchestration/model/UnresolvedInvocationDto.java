package com.aichangeguard.orchestration.model;

import com.aichangeguard.analysis.model.SourceRange;
import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Representation of an unresolved method invocation or dynamic call in the graph.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record UnresolvedInvocationDto(
        String callerNodeId,
        String targetMethodName,
        String targetScope,
        String reason,
        SourceRange callSite
) {}

