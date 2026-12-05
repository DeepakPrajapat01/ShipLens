package com.aichangeguard.integration.github.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

/**
 * GitHub Checks API payload for creating or updating a Check Run.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GitHubCheckRunPayload(
        String name,
        @JsonProperty("head_sha") String headSha,
        @JsonProperty("details_url") String detailsUrl,
        @JsonProperty("external_id") String externalId,
        String status,
        String conclusion,
        @JsonProperty("started_at") String startedAt,
        @JsonProperty("completed_at") String completedAt,
        Output output
) {
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Output(
            String title,
            String summary,
            String text,
            List<Annotation> annotations
    ) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Annotation(
            String path,
            @JsonProperty("start_line") int startLine,
            @JsonProperty("end_line") int endLine,
            @JsonProperty("annotation_level") String annotationLevel,
            String message,
            String title
    ) {}
}
