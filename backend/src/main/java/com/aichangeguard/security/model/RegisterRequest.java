package com.aichangeguard.security.model;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload to create a new user account.
 */
public record RegisterRequest(
        @NotBlank(message = "Email address must not be blank")
        @Email(message = "Must provide a valid email format")
        String email,

        @NotBlank(message = "Password must not be blank")
        @Size(min = 8, max = 128, message = "Password must be between 8 and 128 characters")
        String password,

        @NotBlank(message = "Display name must not be blank")
        @Size(min = 2, max = 100, message = "Display name must be between 2 and 100 characters")
        String displayName
) {}

