package com.aichangeguard.security.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;

/**
 * Domain entity representing an authenticated user account.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record User(
        String id,
        String email,
        @JsonIgnore String passwordHash,
        String displayName,
        UserRole role,
        boolean isActive,
        Instant createdAt,
        Instant updatedAt
) {
    public UserProfileResponse toProfile() {
        return new UserProfileResponse(id, email, displayName, role.name(), createdAt);
    }
}

