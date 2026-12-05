package com.aichangeguard.repository.store;

import com.aichangeguard.common.persistence.DatabaseDialect;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Thread-safe persistence store for managed repositories.
 * Persists records to the relational 'repositories' table using Spring JdbcClient
 * while keeping an in-memory cache for ultra-fast lookups.
 */
@Repository
public class ManagedRepositoryStore {

    private static final Logger log = LoggerFactory.getLogger(ManagedRepositoryStore.class);

    private final JdbcClient jdbcClient;
    private final ObjectMapper objectMapper;
    private final boolean postgreSql;
    private final Map<String, ManagedRepository> cache = new ConcurrentHashMap<>();

    public ManagedRepositoryStore(JdbcClient jdbcClient, ObjectMapper objectMapper, DataSource dataSource) {
        this.jdbcClient = jdbcClient;
        this.objectMapper = objectMapper;
        this.postgreSql = DatabaseDialect.isPostgreSql(dataSource);
    }

    public ManagedRepository save(ManagedRepository repo) {
        if (repo == null || repo.id() == null) {
            throw new IllegalArgumentException("Repository and repository id must not be null");
        }

        final String settingsJson;
        try {
            settingsJson = repo.settings() != null ? objectMapper.writeValueAsString(repo.settings()) : null;
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize repository settings for " + repo.id(), e);
        }

        String sql = postgreSql ? """
                INSERT INTO repositories (id, name, repository_path, default_branch, description, status, created_at, updated_at, settings_json, owner_id)
                VALUES (:id, :name, :path, :branch, :desc, :status, :created, :updated, :settings, :ownerId)
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    repository_path = EXCLUDED.repository_path,
                    default_branch = EXCLUDED.default_branch,
                    description = EXCLUDED.description,
                    status = EXCLUDED.status,
                    updated_at = EXCLUDED.updated_at,
                    settings_json = EXCLUDED.settings_json,
                    owner_id = EXCLUDED.owner_id
                """ : """
                MERGE INTO repositories (id, name, repository_path, default_branch, description, status, created_at, updated_at, settings_json, owner_id)
                KEY(id)
                VALUES (:id, :name, :path, :branch, :desc, :status, :created, :updated, :settings, :ownerId)
                """;

        try {
            jdbcClient.sql(sql)
                    .param("id", repo.id())
                    .param("name", repo.name())
                    .param("path", repo.repositoryPath())
                    .param("branch", repo.defaultBranch())
                    .param("desc", repo.description())
                    .param("status", repo.status())
                    .param("created", Timestamp.from(repo.createdAt()))
                    .param("updated", Timestamp.from(repo.updatedAt()))
                    .param("settings", settingsJson)
                    .param("ownerId", repo.ownerId())
                    .update();
        } catch (RuntimeException e) {
            log.error("Failed to persist repository id={}: {}", repo.id(), e.getMessage());
            throw e;
        }

        cache.put(repo.id(), repo);
        return repo;
    }

    public Optional<ManagedRepository> findById(String id) {
        if (id == null) {
            return Optional.empty();
        }

        if (cache.containsKey(id)) {
            return Optional.of(cache.get(id));
        }

        return jdbcClient.sql("SELECT * FROM repositories WHERE id = :id")
                .param("id", id)
                .query((rs, rowNum) -> mapRow(rs))
                .optional()
                .map(repo -> {
                    cache.put(repo.id(), repo);
                    return repo;
                });
    }

    public List<ManagedRepository> findAll() {
        List<ManagedRepository> dbRepos = jdbcClient.sql("SELECT * FROM repositories ORDER BY updated_at DESC")
                .query((rs, rowNum) -> mapRow(rs))
                .list();

        for (ManagedRepository repo : dbRepos) {
            cache.put(repo.id(), repo);
        }

        return dbRepos;
    }

    public boolean deleteById(String id) {
        if (id == null) {
            return false;
        }

        int rows = jdbcClient.sql("DELETE FROM repositories WHERE id = :id")
                .param("id", id)
                .update();
        boolean removed = cache.remove(id) != null;
        return rows > 0 || removed;
    }

    public void clear() {
        jdbcClient.sql("DELETE FROM repositories").update();
        cache.clear();
    }

    public void evictCache() {
        cache.clear();
    }

    private ManagedRepository mapRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        String settingsJson = rs.getString("settings_json");
        RepositorySettingsDto settings = null;
        if (settingsJson != null) {
            try {
                settings = objectMapper.readValue(settingsJson, RepositorySettingsDto.class);
            } catch (Exception e) {
                log.warn("Failed to deserialize settings_json for repository id={}: {}", rs.getString("id"), e.getMessage());
            }
        }
        return new ManagedRepository(
                rs.getString("id"),
                rs.getString("name"),
                rs.getString("repository_path"),
                rs.getString("default_branch"),
                rs.getString("description"),
                rs.getString("status"),
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant(),
                settings,
                null, null, null,
                rs.getString("owner_id")
        );
    }
}

