package com.aichangeguard.integration.github.store;

import com.aichangeguard.common.persistence.DatabaseDialect;
import com.aichangeguard.integration.github.model.GitHubCheckRunRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.Optional;

/**
 * Relational persistence store for GitHub Check Run publication state and retry metadata.
 */
@Repository
public class GitHubCheckRunStore {

    private static final Logger log = LoggerFactory.getLogger(GitHubCheckRunStore.class);

    private final JdbcClient jdbcClient;
    private final boolean postgreSql;

    public GitHubCheckRunStore(JdbcClient jdbcClient, DataSource dataSource) {
        this.jdbcClient = jdbcClient;
        this.postgreSql = DatabaseDialect.isPostgreSql(dataSource);
    }

    public GitHubCheckRunRecord save(GitHubCheckRunRecord record) {
        if (record == null || record.id() == null) {
            throw new IllegalArgumentException("GitHubCheckRunRecord and id must not be null");
        }

        String sql = postgreSql ? """
                INSERT INTO github_check_runs (
                    id, installation_id, owner_id, repository_full_name, pull_request_number,
                    head_sha, run_id, check_run_id, check_name, status, conclusion,
                    publication_state, attempt_count, last_error, created_at, updated_at
                )
                VALUES (
                    :id, :instId, :ownerId, :repoFullName, :prNum,
                    :headSha, :runId, :checkRunId, :checkName, :status, :conclusion,
                    :pubState, :attempts, :lastError, :createdAt, :updatedAt
                )
                ON CONFLICT (repository_full_name, head_sha, check_name) DO UPDATE SET
                    installation_id = EXCLUDED.installation_id,
                    owner_id = EXCLUDED.owner_id,
                    pull_request_number = EXCLUDED.pull_request_number,
                    run_id = EXCLUDED.run_id,
                    check_run_id = COALESCE(EXCLUDED.check_run_id, github_check_runs.check_run_id),
                    status = EXCLUDED.status,
                    conclusion = EXCLUDED.conclusion,
                    publication_state = EXCLUDED.publication_state,
                    attempt_count = EXCLUDED.attempt_count,
                    last_error = EXCLUDED.last_error,
                    updated_at = EXCLUDED.updated_at
                """ : """
                MERGE INTO github_check_runs (
                    id, installation_id, owner_id, repository_full_name, pull_request_number,
                    head_sha, run_id, check_run_id, check_name, status, conclusion,
                    publication_state, attempt_count, last_error, created_at, updated_at
                )
                KEY(repository_full_name, head_sha, check_name)
                VALUES (
                    :id, :instId, :ownerId, :repoFullName, :prNum,
                    :headSha, :runId, :checkRunId, :checkName, :status, :conclusion,
                    :pubState, :attempts, :lastError, :createdAt, :updatedAt
                )
                """;

        try {
            jdbcClient.sql(sql)
                    .param("id", record.id())
                    .param("instId", record.installationId())
                    .param("ownerId", record.ownerId())
                    .param("repoFullName", record.repositoryFullName())
                    .param("prNum", record.pullRequestNumber())
                    .param("headSha", record.headSha())
                    .param("runId", record.runId())
                    .param("checkRunId", record.checkRunId())
                    .param("checkName", record.checkName())
                    .param("status", record.status())
                    .param("conclusion", record.conclusion())
                    .param("pubState", record.publicationState())
                    .param("attempts", record.attemptCount())
                    .param("lastError", truncateError(record.lastError()))
                    .param("createdAt", Timestamp.from(record.createdAt()))
                    .param("updatedAt", Timestamp.from(record.updatedAt()))
                    .update();
        } catch (RuntimeException e) {
            log.error("Failed to persist GitHub check run record id={}: {}", record.id(), e.getMessage());
            throw e;
        }

        return findByRepoShaAndName(record.repositoryFullName(), record.headSha(), record.checkName())
                .orElse(record);
    }

    public Optional<GitHubCheckRunRecord> findByRepoShaAndName(
            String repositoryFullName,
            String headSha,
            String checkName
    ) {
        if (repositoryFullName == null || headSha == null || checkName == null) {
            return Optional.empty();
        }
        return jdbcClient.sql("""
                SELECT * FROM github_check_runs
                WHERE repository_full_name = :repo AND head_sha = :sha AND check_name = :name
                """)
                .param("repo", repositoryFullName)
                .param("sha", headSha)
                .param("name", checkName)
                .query((rs, rowNum) -> mapRow(rs))
                .optional();
    }

    public Optional<GitHubCheckRunRecord> findById(String id) {
        if (id == null) {
            return Optional.empty();
        }
        return jdbcClient.sql("SELECT * FROM github_check_runs WHERE id = :id")
                .param("id", id)
                .query((rs, rowNum) -> mapRow(rs))
                .optional();
    }

    public void clear() {
        jdbcClient.sql("DELETE FROM github_check_runs").update();
    }

    private GitHubCheckRunRecord mapRow(ResultSet rs) throws SQLException {
        long rawCheckId = rs.getLong("check_run_id");
        Long checkRunId = rs.wasNull() ? null : rawCheckId;
        return new GitHubCheckRunRecord(
                rs.getString("id"),
                rs.getLong("installation_id"),
                rs.getString("owner_id"),
                rs.getString("repository_full_name"),
                rs.getInt("pull_request_number"),
                rs.getString("head_sha"),
                rs.getString("run_id"),
                checkRunId,
                rs.getString("check_name"),
                rs.getString("status"),
                rs.getString("conclusion"),
                rs.getString("publication_state"),
                rs.getInt("attempt_count"),
                rs.getString("last_error"),
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant()
        );
    }

    private String truncateError(String err) {
        if (err == null) {
            return null;
        }
        return err.length() > 2000 ? err.substring(0, 2000) : err;
    }
}
