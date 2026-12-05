package com.aichangeguard.security.store;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Thread-safe persistence store for refresh tokens and session records.
 */
@Repository
public class RefreshTokenStore {

    private static final Logger log = LoggerFactory.getLogger(RefreshTokenStore.class);

    private final JdbcClient jdbcClient;
    private final Map<String, RefreshTokenRecord> cache = new ConcurrentHashMap<>();

    public record RefreshTokenRecord(
            String id,
            String userId,
            String tokenHash,
            Instant expiresAt,
            boolean revoked,
            Instant createdAt
    ) {}

    public RefreshTokenStore(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public void saveToken(String id, String userId, String tokenHash, Instant expiresAt) {
        Instant now = Instant.now();
        RefreshTokenRecord record = new RefreshTokenRecord(id, userId, tokenHash, expiresAt, false, now);

        try {
            jdbcClient.sql("""
                    INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked, created_at)
                    VALUES (:id, :userId, :tokenHash, :expiresAt, :revoked, :createdAt)
                    """)
                    .param("id", id)
                    .param("userId", userId)
                    .param("tokenHash", tokenHash)
                    .param("expiresAt", Timestamp.from(expiresAt))
                    .param("revoked", false)
                    .param("createdAt", Timestamp.from(now))
                    .update();
        } catch (RuntimeException e) {
            log.error("Failed to persist refresh token id={} for userId={}: {}", id, userId, e.getMessage());
            throw e;
        }

        cache.put(tokenHash, record);
    }

    public Optional<RefreshTokenRecord> findValidToken(String tokenHash) {
        if (tokenHash == null) return Optional.empty();

        if (cache.containsKey(tokenHash)) {
            RefreshTokenRecord rec = cache.get(tokenHash);
            if (!rec.revoked() && rec.expiresAt().isAfter(Instant.now())) {
                return Optional.of(rec);
            }
            return Optional.empty();
        }

        return jdbcClient.sql("""
                SELECT id, user_id, token_hash, expires_at, revoked, created_at
                FROM refresh_tokens
                WHERE token_hash = :hash AND revoked = FALSE AND expires_at > :now
                """)
                .param("hash", tokenHash)
                .param("now", Timestamp.from(Instant.now()))
                .query((rs, rowNum) -> new RefreshTokenRecord(
                        rs.getString("id"),
                        rs.getString("user_id"),
                        rs.getString("token_hash"),
                        rs.getTimestamp("expires_at").toInstant(),
                        rs.getBoolean("revoked"),
                        rs.getTimestamp("created_at").toInstant()
                ))
                .optional()
                .map(r -> {
                    cache.put(r.tokenHash(), r);
                    return r;
                });
    }

    public void revokeToken(String tokenHash) {
        if (tokenHash == null) return;

        jdbcClient.sql("UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = :hash")
                .param("hash", tokenHash)
                .update();

        cache.computeIfPresent(tokenHash, (k, v) -> new RefreshTokenRecord(
                v.id(), v.userId(), v.tokenHash(), v.expiresAt(), true, v.createdAt()
        ));
    }

    public void revokeAllForUser(String userId) {
        if (userId == null) return;

        jdbcClient.sql("UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = :userId")
                .param("userId", userId)
                .update();

        cache.values().removeIf(r -> r.userId().equals(userId));
    }

    public void clear() {
        jdbcClient.sql("DELETE FROM refresh_tokens").update();
        cache.clear();
    }
}

