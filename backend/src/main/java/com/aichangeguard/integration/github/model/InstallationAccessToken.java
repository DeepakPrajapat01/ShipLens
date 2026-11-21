package com.aichangeguard.integration.github.model;

import java.time.Instant;

/**
 * Installation access token issued by GitHub for repository operations.
 */
public record InstallationAccessToken(
        String token,
        Instant expiresAt
) {
    public boolean isValid() {
        // Buffer 5 minutes before expiration to avoid edge-of-expiry race conditions
        return expiresAt != null && Instant.now().plusSeconds(300).isBefore(expiresAt);
    }

    @Override
    public String toString() {
        return "[REDACTED_INSTALLATION_TOKEN]";
    }
}
