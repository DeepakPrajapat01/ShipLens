package com.aichangeguard.pullrequest.store;

import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.risk.model.RiskLevel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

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
    private final Map<String, PullRequestSummaryDto> cache = new ConcurrentHashMap<>();

    public PullRequestStore(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public PullRequestSummaryDto save(PullRequestSummaryDto pr) {
        if (pr == null || pr.id() == null) {
            return null;
        }

        cache.put(pr.id(), pr);

        try {
            jdbcClient.sql("""
                    MERGE INTO pull_requests (id, repository_id, repository_full_name, pr_number, title, base_ref, base_sha, head_ref, head_sha, author_login, state, latest_run_id, created_at, updated_at)
                    KEY(id)
                    VALUES (:id, :repoId, :repoFullName, :prNum, :title, :baseRef, :baseSha, :headRef, :headSha, :author, :state, :latestRunId, :created, :updated)
                    """)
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
        } catch (Exception e) {
            log.warn("Relational pull request persistence warning for {}: {}", pr.id(), e.getMessage());
        }

        return pr;
    }

    public Optional<PullRequestSummaryDto> findById(String id) {
        if (id == null) {
            return Optional.empty();
        }

        if (cache.containsKey(id)) {
            return Optional.of(cache.get(id));
        }

        try {
            return jdbcClient.sql("SELECT * FROM pull_requests WHERE id = :id")
                    .param("id", id)
                    .query((rs, rowNum) -> mapRow(rs))
                    .optional()
                    .map(pr -> {
                        cache.put(pr.id(), pr);
                        return pr;
                    });
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public List<PullRequestSummaryDto> findAll() {
        try {
            List<PullRequestSummaryDto> dbList = jdbcClient.sql("SELECT * FROM pull_requests ORDER BY updated_at DESC")
                    .query((rs, rowNum) -> mapRow(rs))
                    .list();

            for (PullRequestSummaryDto pr : dbList) {
                cache.putIfAbsent(pr.id(), pr);
            }
        } catch (Exception e) {
            log.debug("Falling back to cache for pull request listing: {}", e.getMessage());
        }

        return cache.values().stream()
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
        cache.clear();
        try {
            jdbcClient.sql("DELETE FROM pull_requests").update();
        } catch (Exception ignored) {}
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

