package com.aichangeguard.integration.github.service;

import com.aichangeguard.common.persistence.DatabaseDialect;
import com.aichangeguard.integration.github.model.AnalysisJobState;
import com.aichangeguard.integration.github.model.PullRequestAnalysisJob;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Thread-safe deduplication service for GitHub webhook deliveries and analysis jobs.
 *
 * <p>Persists processed {@code X-GitHub-Delivery} IDs to PostgreSQL (via {@code webhook_deliveries})
 * when a {@link JdbcClient} is available, while also coordinating active-job deduplication and
 * supersession for rapid successive synchronize events.</p>
 */
@Service
public class WebhookDeduplicationService {

    private static final int MAX_CACHE_SIZE = 10_000;
    private static final Duration DELIVERY_EXPIRY = Duration.ofHours(24);

    private final JdbcClient jdbcClient;
    private final boolean postgreSql;

    // deliveryId -> receivedAt
    private final Map<String, Instant> processedDeliveries = new ConcurrentHashMap<>();

    // compositeKey (repoId:prNumber:headSha) -> PullRequestAnalysisJob
    private final Map<String, PullRequestAnalysisJob> activeJobs = new ConcurrentHashMap<>();

    public WebhookDeduplicationService() {
        this.jdbcClient = null;
        this.postgreSql = false;
    }

    @Autowired
    public WebhookDeduplicationService(
            @Autowired(required = false) JdbcClient jdbcClient,
            @Autowired(required = false) DataSource dataSource
    ) {
        this.jdbcClient = jdbcClient;
        this.postgreSql = DatabaseDialect.isPostgreSql(dataSource);
    }

    /**
     * Atomically records a delivery ID.
     *
     * @param deliveryId GitHub delivery GUID from X-GitHub-Delivery header
     * @return true if the delivery is new; false if it was already processed
     */
    public boolean recordDeliveryIfNew(String deliveryId) {
        return recordDeliveryIfNew(deliveryId, "unknown");
    }

    /**
     * Atomically records a delivery ID with its event type in persistent storage.
     */
    public boolean recordDeliveryIfNew(String deliveryId, String eventType) {
        if (deliveryId == null || deliveryId.isBlank()) {
            return false;
        }

        String normalizedId = deliveryId.trim();
        Instant now = Instant.now();

        if (jdbcClient != null) {
            String normalizedEvent = (eventType != null && !eventType.isBlank()) ? eventType.trim() : "unknown";
            if (postgreSql) {
                int inserted = jdbcClient.sql("""
                        INSERT INTO webhook_deliveries (delivery_id, event_type, received_at)
                        VALUES (:id, :eventType, :receivedAt)
                        ON CONFLICT (delivery_id) DO NOTHING
                        """)
                        .param("id", normalizedId)
                        .param("eventType", normalizedEvent)
                        .param("receivedAt", Timestamp.from(now))
                        .update();
                if (inserted == 0) {
                    return false;
                }
            } else {
                try {
                    jdbcClient.sql("""
                            INSERT INTO webhook_deliveries (delivery_id, event_type, received_at)
                            VALUES (:id, :eventType, :receivedAt)
                            """)
                            .param("id", normalizedId)
                            .param("eventType", normalizedEvent)
                            .param("receivedAt", Timestamp.from(now))
                            .update();
                } catch (DuplicateKeyException e) {
                    return false;
                }
            }
            processedDeliveries.put(normalizedId, now);
            return true;
        }

        pruneIfNecessary();
        return processedDeliveries.putIfAbsent(normalizedId, now) == null;
    }

    /**
     * Checks if an active job already exists for the given repository, pull request, and head SHA.
     */
    public Optional<PullRequestAnalysisJob> findActiveJob(Long repositoryId, int pullRequestNumber, String headSha) {
        if (repositoryId == null || headSha == null) {
            return Optional.empty();
        }

        String key = buildJobKey(repositoryId, pullRequestNumber, headSha);
        PullRequestAnalysisJob job = activeJobs.get(key);
        if (job != null && (job.state() == AnalysisJobState.PENDING || job.state() == AnalysisJobState.RUNNING)) {
            return Optional.of(job);
        }
        return Optional.empty();
    }

    /**
     * Finds all active (PENDING or RUNNING) jobs for the same PR that have a different (older) head SHA.
     */
    public List<PullRequestAnalysisJob> findActiveJobsForPrDifferentSha(Long repositoryId, int pullRequestNumber, String newHeadSha) {
        if (repositoryId == null || newHeadSha == null) {
            return List.of();
        }
        String prefix = repositoryId + ":" + pullRequestNumber + ":";
        String targetKey = buildJobKey(repositoryId, pullRequestNumber, newHeadSha);
        List<PullRequestAnalysisJob> result = new ArrayList<>();
        for (Map.Entry<String, PullRequestAnalysisJob> entry : activeJobs.entrySet()) {
            if (entry.getKey().startsWith(prefix) && !entry.getKey().equals(targetKey)) {
                PullRequestAnalysisJob job = entry.getValue();
                if (job.state() == AnalysisJobState.PENDING || job.state() == AnalysisJobState.RUNNING) {
                    result.add(job);
                }
            }
        }
        return result;
    }

    /**
     * Registers an analysis job for idempotency tracking.
     */
    public void registerJob(PullRequestAnalysisJob job) {
        if (job != null && job.repositoryId() != null && job.headSha() != null) {
            String key = buildJobKey(job.repositoryId(), job.pullRequestNumber(), job.headSha());
            activeJobs.put(key, job);
        }
    }

    public void evictCache() {
        processedDeliveries.clear();
        activeJobs.clear();
    }

    public void clear() {
        if (jdbcClient != null) {
            jdbcClient.sql("DELETE FROM webhook_deliveries").update();
        }
        processedDeliveries.clear();
        activeJobs.clear();
    }

    private String buildJobKey(Long repositoryId, int pullRequestNumber, String headSha) {
        return repositoryId + ":" + pullRequestNumber + ":" + headSha.toLowerCase();
    }

    private void pruneIfNecessary() {
        if (processedDeliveries.size() > MAX_CACHE_SIZE) {
            Instant threshold = Instant.now().minus(DELIVERY_EXPIRY);
            processedDeliveries.entrySet().removeIf(entry -> entry.getValue().isBefore(threshold));
        }
    }
}
