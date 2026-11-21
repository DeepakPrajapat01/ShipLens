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
        cache.put(tokenHash, record);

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
        } catch (Exception e) {
            log.warn("Relational refresh token persistence warning: {}", e.getMessage());
        }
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

        try {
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
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public void revokeToken(String tokenHash) {
        if (tokenHash == null) return;

        cache.computeIfPresent(tokenHash, (k, v) -> new RefreshTokenRecord(
                v.id(), v.userId(), v.tokenHash(), v.expiresAt(), true, v.createdAt()
        ));

        try {
            jdbcClient.sql("UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = :hash")
                    .param("hash", tokenHash)
                    .update();
        } catch (Exception e) {
            log.warn("Relational token revocation warning: {}", e.getMessage());
        }
    }

    public void revokeAllForUser(String userId) {
        if (userId == null) return;

        cache.values().removeIf(r -> r.userId().equals(userId));

        try {
            jdbcClient.sql("UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = :userId")
                    .param("userId", userId)
                    .update();
        } catch (Exception ignored) {}
    }

    public void clear() {
        cache.clear();
        try {
            jdbcClient.sql("DELETE FROM refresh_tokens").update();
        } catch (Exception ignored) {}
    }
}

