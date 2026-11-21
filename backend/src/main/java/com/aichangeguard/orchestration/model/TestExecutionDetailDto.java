package com.aichangeguard.orchestration.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Result details of an individual test case executed in the isolated Docker container.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TestExecutionDetailDto(
        String testClass,
        String testMethod,
        String status,
        long durationMs,
        String failureMessage,
        String failureStackTrace
) {}

