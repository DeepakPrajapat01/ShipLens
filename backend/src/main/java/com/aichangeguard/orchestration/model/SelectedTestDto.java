package com.aichangeguard.orchestration.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Representation of a test selected for execution and its selection rationale.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record SelectedTestDto(
        String testClass,
        String testMethod,
        String displayName,
        String selectionReason,
        String confidence,
        String rationale
) {}

