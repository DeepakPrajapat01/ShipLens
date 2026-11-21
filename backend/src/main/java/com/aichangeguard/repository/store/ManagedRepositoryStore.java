package com.aichangeguard.repository.store;

import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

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
    private final Map<String, ManagedRepository> cache = new ConcurrentHashMap<>();

    public ManagedRepositoryStore(JdbcClient jdbcClient, ObjectMapper objectMapper) {
        this.jdbcClient = jdbcClient;
        this.objectMapper = objectMapper;
    }

    public ManagedRepository save(ManagedRepository repo) {
        if (repo == null || repo.id() == null) {
            return null;
        }

        cache.put(repo.id(), repo);

        try {
            String settingsJson = repo.settings() != null ? objectMapper.writeValueAsString(repo.settings()) : null;

            jdbcClient.sql("""
                    MERGE INTO repositories (id, name, repository_path, default_branch, description, status, created_at, updated_at, settings_json, owner_id)
                    KEY(id)
                    VALUES (:id, :name, :path, :branch, :desc, :status, :created, :updated, :settings, :ownerId)
                    """)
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
        } catch (Exception e) {
            // Log persistence warning and maintain cache integrity
            log.warn("Relational repository persistence warning for {}: {}", repo.id(), e.getMessage());
        }

        return repo;
    }

    public Optional<ManagedRepository> findById(String id) {
        if (id == null) {
            return Optional.empty();
        }

        if (cache.containsKey(id)) {
            return Optional.of(cache.get(id));
        }

        try {
            return jdbcClient.sql("SELECT * FROM repositories WHERE id = :id")
                    .param("id", id)
                    .query((rs, rowNum) -> {
                        String settingsJson = rs.getString("settings_json");
                        RepositorySettingsDto settings = null;
                        if (settingsJson != null) {
                            try {
                                settings = objectMapper.readValue(settingsJson, RepositorySettingsDto.class);
                            } catch (Exception ignored) {}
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
                    })
                    .optional()
                    .map(repo -> {
                        cache.put(repo.id(), repo);
                        return repo;
                    });
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public List<ManagedRepository> findAll() {
        try {
            List<ManagedRepository> dbRepos = jdbcClient.sql("SELECT * FROM repositories ORDER BY updated_at DESC")
                    .query((rs, rowNum) -> {
                        String settingsJson = rs.getString("settings_json");
                        RepositorySettingsDto settings = null;
                        if (settingsJson != null) {
                            try {
                                settings = objectMapper.readValue(settingsJson, RepositorySettingsDto.class);
                            } catch (Exception ignored) {}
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
                    })
                    .list();

            for (ManagedRepository repo : dbRepos) {
                cache.putIfAbsent(repo.id(), repo);
            }
        } catch (Exception e) {
            log.debug("Falling back to cache for repository listing: {}", e.getMessage());
        }

        return List.copyOf(cache.values());
    }

    public boolean deleteById(String id) {
        if (id == null) {
            return false;
        }

        boolean removed = cache.remove(id) != null;
        try {
            int rows = jdbcClient.sql("DELETE FROM repositories WHERE id = :id")
                    .param("id", id)
                    .update();
            return rows > 0 || removed;
        } catch (Exception e) {
            return removed;
        }
    }

    public void clear() {
        cache.clear();
        try {
            jdbcClient.sql("DELETE FROM repositories").update();
        } catch (Exception ignored) {}
    }
}

