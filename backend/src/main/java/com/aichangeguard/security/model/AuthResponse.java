package com.aichangeguard.security.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Successful authentication response containing JWT access token, refresh token, and user profile.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record AuthResponse(
        String accessToken,
        String refreshToken,
        String tokenType,
        long expiresInSeconds,
        UserProfileResponse user
) {}

