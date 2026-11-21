package com.aichangeguard.integration.github.store;

import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Persistence store for GitHub App installations.
 * Uses Spring JdbcClient for relational persistence with an in-memory cache for fast lookups.
 */
@Repository
public class GitHubInstallationStore {

    private static final Logger log = LoggerFactory.getLogger(GitHubInstallationStore.class);

    private final JdbcClient jdbcClient;
    private final ObjectMapper objectMapper;
    private final Map<Long, GitHubInstallation> cache = new ConcurrentHashMap<>();

    public GitHubInstallationStore(JdbcClient jdbcClient, ObjectMapper objectMapper) {
        this.jdbcClient = jdbcClient;
        this.objectMapper = objectMapper;
    }

    public GitHubInstallation save(GitHubInstallation installation) {
        if (installation == null || installation.installationId() == null) {
            return null;
        }

        cache.put(installation.installationId(), installation);

        try {
            String reposJson = installation.permittedRepositories() != null
                    ? objectMapper.writeValueAsString(installation.permittedRepositories())
                    : "[]";

            jdbcClient.sql("""
                    MERGE INTO github_installations (
                        installation_id, owner_id, account_login, account_type,
                        repository_selection, active, permitted_repositories_json,
                        created_at, updated_at
                    )
                    KEY(installation_id)
                    VALUES (
                        :instId, :ownerId, :login, :type,
                        :selection, :active, :reposJson,
                        :createdAt, :updatedAt
                    )
                    """)
                    .param("instId", installation.installationId())
                    .param("ownerId", installation.ownerId())
                    .param("login", installation.accountLogin())
                    .param("type", installation.accountType())
                    .param("selection", installation.repositorySelection())
                    .param("active", installation.active())
                    .param("reposJson", reposJson)
                    .param("createdAt", Timestamp.from(installation.createdAt()))
                    .param("updatedAt", Timestamp.from(installation.updatedAt()))
                    .update();
        } catch (Exception e) {
            log.warn("Relational GitHub installation persistence warning for {}: {}",
                    installation.installationId(), e.getMessage());
        }

        return installation;
    }

    public Optional<GitHubInstallation> findById(Long installationId) {
        if (installationId == null) {
            return Optional.empty();
        }

        if (cache.containsKey(installationId)) {
            return Optional.of(cache.get(installationId));
        }

        try {
            return jdbcClient.sql("SELECT * FROM github_installations WHERE installation_id = :id")
                    .param("id", installationId)
                    .query((rs, rowNum) -> mapRow(rs))
                    .optional()
                    .map(inst -> {
                        cache.put(inst.installationId(), inst);
                        return inst;
                    });
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public Optional<GitHubInstallation> findByOwnerId(String ownerId) {
        if (ownerId == null || ownerId.isBlank()) {
            return Optional.empty();
        }

        // Check cache first for active installation
        for (GitHubInstallation inst : cache.values()) {
            if (ownerId.equals(inst.ownerId()) && inst.active()) {
                return Optional.of(inst);
            }
        }

        try {
            return jdbcClient.sql("SELECT * FROM github_installations WHERE owner_id = :ownerId AND active = TRUE ORDER BY updated_at DESC")
                    .param("ownerId", ownerId)
                    .query((rs, rowNum) -> mapRow(rs))
                    .optional()
                    .map(inst -> {
                        cache.put(inst.installationId(), inst);
                        return inst;
                    });
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public List<GitHubInstallation> findAll() {
        try {
            List<GitHubInstallation> dbList = jdbcClient.sql("SELECT * FROM github_installations ORDER BY updated_at DESC")
                    .query((rs, rowNum) -> mapRow(rs))
                    .list();

            for (GitHubInstallation inst : dbList) {
                cache.putIfAbsent(inst.installationId(), inst);
            }
        } catch (Exception ignored) {}

        return List.copyOf(cache.values());
    }

    public boolean deleteById(Long installationId) {
        if (installationId == null) {
            return false;
        }

        boolean removed = cache.remove(installationId) != null;
        try {
            int rows = jdbcClient.sql("DELETE FROM github_installations WHERE installation_id = :id")
                    .param("id", installationId)
                    .update();
            return rows > 0 || removed;
        } catch (Exception e) {
            return removed;
        }
    }

    public void clear() {
        cache.clear();
        try {
            jdbcClient.sql("DELETE FROM github_installations").update();
        } catch (Exception ignored) {}
    }

    private GitHubInstallation mapRow(ResultSet rs) throws SQLException {
        String reposJson = rs.getString("permitted_repositories_json");
        Set<String> repos = Collections.emptySet();
        if (reposJson != null && !reposJson.isBlank()) {
            try {
                repos = objectMapper.readValue(reposJson, new TypeReference<Set<String>>() {});
            } catch (Exception ignored) {}
        }

        return new GitHubInstallation(
                rs.getLong("installation_id"),
                rs.getString("account_login"),
                rs.getString("account_type"),
                rs.getString("repository_selection"),
                rs.getBoolean("active"),
                repos,
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant(),
                rs.getString("owner_id")
        );
    }
}

