package com.aichangeguard.security.context;

import java.util.Optional;

/**
 * Thread-local security context storing the authenticated UserPrincipal.
 */
public final class SecurityContext {

    private static final ThreadLocal<UserPrincipal> CURRENT_USER = new ThreadLocal<>();

    private SecurityContext() {}

    public static void setPrincipal(UserPrincipal principal) {
        CURRENT_USER.set(principal);
    }

    public static Optional<UserPrincipal> getPrincipal() {
        return Optional.ofNullable(CURRENT_USER.get());
    }

    public static void clear() {
        CURRENT_USER.remove();
    }
}

