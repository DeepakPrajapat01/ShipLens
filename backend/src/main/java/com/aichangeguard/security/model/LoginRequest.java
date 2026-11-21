package com.aichangeguard.security.model;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

/**
 * Request payload for user authentication.
 */
public record LoginRequest(
        @NotBlank(message = "Email address must not be blank")
        @Email(message = "Must provide a valid email format")
        String email,

        @NotBlank(message = "Password must not be blank")
        String password
) {}

