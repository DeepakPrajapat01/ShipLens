package com.aichangeguard.security.context;

import com.aichangeguard.security.model.UserRole;

/**
 * Principal representing an authenticated user identity for the current thread/request.
 */
public record UserPrincipal(
        String id,
        String email,
        UserRole role
) {
    public boolean isAdmin() {
        return role == UserRole.ROLE_ADMIN;
    }
}

