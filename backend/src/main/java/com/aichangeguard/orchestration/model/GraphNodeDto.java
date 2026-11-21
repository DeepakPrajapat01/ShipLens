package com.aichangeguard.orchestration.model;

import com.aichangeguard.analysis.model.SourceRange;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.Map;

/**
 * Node in the visual dependency graph representation.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GraphNodeDto(
        String id,
        String kind,
        String qualifiedName,
        String simpleName,
        String parentTypeId,
        SourceRange sourceRange,
        Map<String, Object> metadata
) {}

