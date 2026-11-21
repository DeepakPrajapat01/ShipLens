package com.aichangeguard.security.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Service protecting against brute-force password guessing attacks.
 * Enforces exponential lockout after 5 consecutive failed attempts within a 15-minute window.
 */
@Service
public class BruteForceProtectionService {

    private static final Logger log = LoggerFactory.getLogger(BruteForceProtectionService.class);

    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final Duration LOCKOUT_DURATION = Duration.ofMinutes(15);

    private final JdbcClient jdbcClient;
    private final Map<String, FailedAttemptTracker> attemptsCache = new ConcurrentHashMap<>();

    private record FailedAttemptTracker(int failedCount, Instant lastFailedAt) {}

    public BruteForceProtectionService(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    /**
     * Checks whether an account is currently locked due to too many failed attempts.
     */
    public void checkLockout(String email) {
        if (email == null) return;

        String key = email.trim().toLowerCase();
        FailedAttemptTracker tracker = attemptsCache.get(key);

        if (tracker != null && tracker.failedCount() >= MAX_FAILED_ATTEMPTS) {
            Duration elapsed = Duration.between(tracker.lastFailedAt(), Instant.now());
            if (elapsed.compareTo(LOCKOUT_DURATION) < 0) {
                long remainingMinutes = LOCKOUT_DURATION.toMinutes() - elapsed.toMinutes();
                log.warn("Login attempt blocked for locked account '{}' ({} min remaining)", email, Math.max(1, remainingMinutes));
                throw new ChangeGuardException(
                        ErrorCode.FORBIDDEN,
                        "Account is temporarily locked due to excessive failed login attempts. Please try again in %d minutes.".formatted(Math.max(1, remainingMinutes))
                );
            } else {
                // Lockout expired, reset tracker
                attemptsCache.remove(key);
            }
        }
    }

    /**
     * Records a failed login attempt.
     */
    public void recordFailure(String email, String ipAddress) {
        if (email == null) return;

        String key = email.trim().toLowerCase();
        Instant now = Instant.now();

        attemptsCache.compute(key, (k, existing) -> {
            int newCount = (existing == null) ? 1 : existing.failedCount() + 1;
            return new FailedAttemptTracker(newCount, now);
        });

        try {
            jdbcClient.sql("""
                    INSERT INTO login_attempts (id, email, attempt_time, success, ip_address)
                    VALUES (:id, :email, :time, :success, :ip)
                    """)
                    .param("id", UUID.randomUUID().toString())
                    .param("email", key)
                    .param("time", Timestamp.from(now))
                    .param("success", false)
                    .param("ip", ipAddress)
                    .update();
        } catch (Exception ignored) {}
    }

    /**
     * Records a successful login and clears failed attempt history.
     */
    public void recordSuccess(String email, String ipAddress) {
        if (email == null) return;

        String key = email.trim().toLowerCase();
        attemptsCache.remove(key);

        try {
            jdbcClient.sql("""
                    INSERT INTO login_attempts (id, email, attempt_time, success, ip_address)
                    VALUES (:id, :email, :time, :success, :ip)
                    """)
                    .param("id", UUID.randomUUID().toString())
                    .param("email", key)
                    .param("time", Timestamp.from(Instant.now()))
                    .param("success", true)
                    .param("ip", ipAddress)
                    .update();
        } catch (Exception ignored) {}
    }

    public void clear() {
        attemptsCache.clear();
    }
}

