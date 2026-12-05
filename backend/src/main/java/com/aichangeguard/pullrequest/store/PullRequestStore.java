package com.aichangeguard.pullrequest.store;

import com.aichangeguard.common.persistence.DatabaseDialect;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.risk.model.RiskLevel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;

import java.sql.Timestamp;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Thread-safe persistence store for pull requests.
 */
@Repository
public class PullRequestStore {

    private static final Logger log = LoggerFactory.getLogger(PullRequestStore.class);

    private final JdbcClient jdbcClient;
    private final boolean postgreSql;
    private final Map<String, PullRequestSummaryDto> cache = new ConcurrentHashMap<>();
    private final Map<String, Object> prUpdateLocks = new ConcurrentHashMap<>();

    public PullRequestStore(JdbcClient jdbcClient, DataSource dataSource) {
        this.jdbcClient = jdbcClient;
        this.postgreSql = DatabaseDialect.isPostgreSql(dataSource);
    }

    public PullRequestSummaryDto save(PullRequestSummaryDto pr) {
        if (pr == null || pr.id() == null) {
            throw new IllegalArgumentException("PullRequest and pull request id must not be null");
        }

        String sql = postgreSql ? """
                INSERT INTO pull_requests (
                    id, repository_id, repository_full_name, pr_number, title,
                    base_ref, base_sha, head_ref, head_sha, author_login,
                    state, latest_run_id, created_at, updated_at
                )
                VALUES (
                    :id, :repoId, :repoFullName, :prNum, :title,
                    :baseRef, :baseSha, :headRef, :headSha, :author,
                    :state, :latestRunId, :created, :updated
                )
                ON CONFLICT (id) DO UPDATE SET
                    repository_id = EXCLUDED.repository_id,
                    repository_full_name = EXCLUDED.repository_full_name,
                    pr_number = EXCLUDED.pr_number,
                    title = EXCLUDED.title,
                    base_ref = EXCLUDED.base_ref,
                    base_sha = EXCLUDED.base_sha,
                    head_ref = EXCLUDED.head_ref,
                    head_sha = EXCLUDED.head_sha,
                    author_login = EXCLUDED.author_login,
                    state = EXCLUDED.state,
                    latest_run_id = EXCLUDED.latest_run_id,
                    updated_at = EXCLUDED.updated_at
                """ : """
                MERGE INTO pull_requests (id, repository_id, repository_full_name, pr_number, title, base_ref, base_sha, head_ref, head_sha, author_login, state, latest_run_id, created_at, updated_at)
                KEY(id)
                VALUES (:id, :repoId, :repoFullName, :prNum, :title, :baseRef, :baseSha, :headRef, :headSha, :author, :state, :latestRunId, :created, :updated)
                """;

        Object lock = prUpdateLocks.computeIfAbsent(pr.id(), k -> new Object());
        synchronized (lock) {
            try {
                jdbcClient.sql(sql)
                        .param("id", pr.id())
                        .param("repoId", pr.repositoryId())
                        .param("repoFullName", pr.repositoryFullName())
                        .param("prNum", pr.prNumber())
                        .param("title", pr.title())
                        .param("baseRef", pr.baseRef())
                        .param("baseSha", pr.baseSha())
                        .param("headRef", pr.headRef())
                        .param("headSha", pr.headSha())
                        .param("author", pr.authorLogin())
                        .param("state", pr.state())
                        .param("latestRunId", pr.latestRunId())
                        .param("created", Timestamp.from(pr.createdAt()))
                        .param("updated", Timestamp.from(pr.updatedAt()))
                        .update();
            } catch (RuntimeException e) {
                log.error("Failed to persist pull request id={}: {}", pr.id(), e.getMessage());
                throw e;
            }

            cache.put(pr.id(), pr);
            return pr;
        }
    }

    public Optional<PullRequestSummaryDto> findById(String id) {
        if (id == null) {
            return Optional.empty();
        }

        if (cache.containsKey(id)) {
            return Optional.of(cache.get(id));
        }

        return jdbcClient.sql("SELECT * FROM pull_requests WHERE id = :id")
                .param("id", id)
                .query((rs, rowNum) -> mapRow(rs))
                .optional()
                .map(pr -> {
                    cache.put(pr.id(), pr);
                    return pr;
                });
    }

    public List<PullRequestSummaryDto> findAll() {
        List<PullRequestSummaryDto> dbList = jdbcClient.sql("SELECT * FROM pull_requests ORDER BY updated_at DESC")
                .query((rs, rowNum) -> mapRow(rs))
                .list();

        for (PullRequestSummaryDto pr : dbList) {
            cache.put(pr.id(), pr);
        }

        return dbList.stream()
                .sorted(Comparator.comparing(PullRequestSummaryDto::updatedAt).reversed())
                .toList();
    }

    public List<PullRequestSummaryDto> findByRepositoryId(String repositoryId) {
        if (repositoryId == null) {
            return findAll();
        }
        return findAll().stream()
                .filter(pr -> repositoryId.equalsIgnoreCase(pr.repositoryId())
                        || repositoryId.equalsIgnoreCase(pr.repositoryFullName()))
                .toList();
    }

    public void clear() {
        jdbcClient.sql("DELETE FROM pull_requests").update();
        cache.clear();
    }

    public void evictCache() {
        cache.clear();
    }

    /**
     * Atomically updates the latest run metadata on a pull request only if its current head SHA
     * still matches {@code expectedHeadSha}, preventing stale async results from overwriting newer commits.
     */
    public void updateLatestRunIfHeadMatches(
            String pullRequestId,
            String expectedHeadSha,
            String runId,
            RiskLevel riskLevel,
            Integer riskScore
    ) {
        if (pullRequestId == null || expectedHeadSha == null) {
            return;
        }
        Object lock = prUpdateLocks.computeIfAbsent(pullRequestId, k -> new Object());
        synchronized (lock) {
            findById(pullRequestId).ifPresent(pr -> {
                if (expectedHeadSha.equalsIgnoreCase(pr.headSha())) {
                    save(pr.withLatestRun(runId, riskLevel, riskScore));
                }
            });
        }
    }

    private PullRequestSummaryDto mapRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new PullRequestSummaryDto(
                rs.getString("id"),
                rs.getString("repository_id"),
                rs.getString("repository_full_name"),
                rs.getInt("pr_number"),
                rs.getString("title"),
                rs.getString("base_ref"),
                rs.getString("base_sha"),
                rs.getString("head_ref"),
                rs.getString("head_sha"),
                rs.getString("author_login"),
                rs.getString("state"),
                rs.getString("latest_run_id"),
                null,
                null,
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant()
        );
    }
}

