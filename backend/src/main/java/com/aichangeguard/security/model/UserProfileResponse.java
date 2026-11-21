package com.aichangeguard.security.model;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;

/**
 * Publicly viewable profile information for an authenticated user.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record UserProfileResponse(
        String id,
        String email,
        String displayName,
        String role,
        Instant createdAt
) {}

