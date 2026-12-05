package com.aichangeguard.security.store;

import com.aichangeguard.common.persistence.DatabaseDialect;
import com.aichangeguard.security.model.User;
import com.aichangeguard.security.model.UserRole;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Thread-safe persistence store for user accounts.
 */
@Repository
public class UserStore {

    private static final Logger log = LoggerFactory.getLogger(UserStore.class);

    private final JdbcClient jdbcClient;
    private final boolean postgreSql;
    private final Map<String, User> cacheById = new ConcurrentHashMap<>();
    private final Map<String, String> idByEmail = new ConcurrentHashMap<>();

    public UserStore(JdbcClient jdbcClient, DataSource dataSource) {
        this.jdbcClient = jdbcClient;
        this.postgreSql = DatabaseDialect.isPostgreSql(dataSource);
    }

    public User save(User user) {
        if (user == null || user.id() == null) {
            throw new IllegalArgumentException("User and user id must not be null");
        }

        String normalizedEmail = user.email().toLowerCase();
        String sql = postgreSql ? """
                INSERT INTO users (id, email, password_hash, display_name, role, is_active, created_at, updated_at)
                VALUES (:id, :email, :passwordHash, :displayName, :role, :isActive, :created, :updated)
                ON CONFLICT (id) DO UPDATE SET
                    email = EXCLUDED.email,
                    password_hash = EXCLUDED.password_hash,
                    display_name = EXCLUDED.display_name,
                    role = EXCLUDED.role,
                    is_active = EXCLUDED.is_active,
                    updated_at = EXCLUDED.updated_at
                """ : """
                MERGE INTO users (id, email, password_hash, display_name, role, is_active, created_at, updated_at)
                KEY(id)
                VALUES (:id, :email, :passwordHash, :displayName, :role, :isActive, :created, :updated)
                """;

        try {
            jdbcClient.sql(sql)
                    .param("id", user.id())
                    .param("email", normalizedEmail)
                    .param("passwordHash", user.passwordHash())
                    .param("displayName", user.displayName())
                    .param("role", user.role().name())
                    .param("isActive", user.isActive())
                    .param("created", Timestamp.from(user.createdAt()))
                    .param("updated", Timestamp.from(user.updatedAt()))
                    .update();
        } catch (RuntimeException e) {
            log.error("Failed to persist user id={}: {}", user.id(), e.getMessage());
            throw e;
        }

        cacheById.put(user.id(), user);
        idByEmail.put(normalizedEmail, user.id());
        return user;
    }

    public Optional<User> findById(String id) {
        if (id == null) return Optional.empty();

        if (cacheById.containsKey(id)) {
            return Optional.of(cacheById.get(id));
        }

        return jdbcClient.sql("SELECT * FROM users WHERE id = :id")
                .param("id", id)
                .query((rs, rowNum) -> mapRow(rs))
                .optional()
                .map(u -> {
                    cacheById.put(u.id(), u);
                    idByEmail.put(u.email().toLowerCase(), u.id());
                    return u;
                });
    }

    public Optional<User> findByEmail(String email) {
        if (email == null) return Optional.empty();

        String normalized = email.trim().toLowerCase();
        if (idByEmail.containsKey(normalized)) {
            return findById(idByEmail.get(normalized));
        }

        return jdbcClient.sql("SELECT * FROM users WHERE email = :email")
                .param("email", normalized)
                .query((rs, rowNum) -> mapRow(rs))
                .optional()
                .map(u -> {
                    cacheById.put(u.id(), u);
                    idByEmail.put(u.email().toLowerCase(), u.id());
                    return u;
                });
    }

    public boolean existsByEmail(String email) {
        return findByEmail(email).isPresent();
    }

    public List<User> findAll() {
        List<User> list = jdbcClient.sql("SELECT * FROM users ORDER BY created_at ASC")
                .query((rs, rowNum) -> mapRow(rs))
                .list();

        for (User u : list) {
            cacheById.put(u.id(), u);
            idByEmail.put(u.email().toLowerCase(), u.id());
        }

        return list;
    }

    public void clear() {
        jdbcClient.sql("DELETE FROM users").update();
        cacheById.clear();
        idByEmail.clear();
    }

    public void evictCache() {
        cacheById.clear();
        idByEmail.clear();
    }

    private User mapRow(ResultSet rs) throws SQLException {
        return new User(
                rs.getString("id"),
                rs.getString("email"),
                rs.getString("password_hash"),
                rs.getString("display_name"),
                UserRole.valueOf(rs.getString("role")),
                rs.getBoolean("is_active"),
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant()
        );
    }
}

