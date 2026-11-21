package com.aichangeguard.security.model;

import jakarta.validation.constraints.NotBlank;

/**
 * Request payload to refresh an expired access token using a long-lived refresh token.
 */
public record RefreshTokenRequest(
        @NotBlank(message = "Refresh token must not be blank")
        String refreshToken
) {}

