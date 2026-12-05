package com.aichangeguard.integration.github.store;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;

/**
 * Relational persistence store for short-lived, single-use GitHub App installation callback states.
 * Stores only SHA-256 digests of state tokens and binds each state to the initiating user.
 */
@Repository
public class GitHubCallbackStateStore {

    private static final Logger log = LoggerFactory.getLogger(GitHubCallbackStateStore.class);
    private static final Duration STATE_TTL = Duration.ofMinutes(10);
    private static final int STATE_BYTES = 32;

    private final JdbcClient jdbcClient;
    private final SecureRandom secureRandom = new SecureRandom();

    public GitHubCallbackStateStore(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    /**
     * Generates and persists a new cryptographic state token bound to {@code userId}.
     *
     * @return the raw URL-safe state token to include in the GitHub installation redirect URL
     */
    public String issueState(String userId) {
        if (userId == null || userId.isBlank()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authenticated user required to issue callback state");
        }

        byte[] randomBytes = new byte[STATE_BYTES];
        secureRandom.nextBytes(randomBytes);
        String rawState = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
        String stateHash = sha256Hex(rawState);

        Instant now = Instant.now();
        Instant expiresAt = now.plus(STATE_TTL);

        jdbcClient.sql("""
                INSERT INTO github_callback_states (state_hash, user_id, expires_at, used, created_at)
                VALUES (:hash, :userId, :expiresAt, FALSE, :createdAt)
                """)
                .param("hash", stateHash)
                .param("userId", userId)
                .param("expiresAt", Timestamp.from(expiresAt))
                .param("createdAt", Timestamp.from(now))
                .update();

        log.debug("Issued GitHub installation callback state for user {}", userId);
        return rawState;
    }

    /**
     * Atomically validates and consumes a callback state token for {@code expectedUserId}.
     * Rejects missing, unknown, expired, already-used, or cross-user state tokens.
     */
    public void consumeAndValidateState(String rawState, String expectedUserId) {
        if (expectedUserId == null || expectedUserId.isBlank()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authenticated user required for callback verification");
        }
        if (rawState == null || rawState.isBlank()) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "Missing required GitHub callback state parameter");
        }

        String stateHash = sha256Hex(rawState.trim());
        Instant now = Instant.now();

        int updated = jdbcClient.sql("""
                UPDATE github_callback_states
                SET used = TRUE
                WHERE state_hash = :hash
                  AND user_id = :userId
                  AND used = FALSE
                  AND expires_at > :now
                """)
                .param("hash", stateHash)
                .param("userId", expectedUserId)
                .param("now", Timestamp.from(now))
                .update();

        if (updated != 1) {
            log.warn("Rejected invalid, expired, reused, or mismatched GitHub callback state for user {}", expectedUserId);
            throw new ChangeGuardException(
                    ErrorCode.INVALID_REQUEST,
                    "Invalid, expired, or already used GitHub callback state. Please restart GitHub App onboarding."
            );
        }
    }

    public void clear() {
        jdbcClient.sql("DELETE FROM github_callback_states").update();
    }

    private static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashBytes = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashBytes);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", e);
        }
    }
}
