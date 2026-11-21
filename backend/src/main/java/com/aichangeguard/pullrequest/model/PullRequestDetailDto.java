package com.aichangeguard.pullrequest.model;

import com.aichangeguard.orchestration.model.AnalysisRunSummary;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * Detailed view of a monitored pull request including historical analysis runs.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PullRequestDetailDto(
        PullRequestSummaryDto pullRequest,
        List<AnalysisRunSummary> analysisRuns
) {}
