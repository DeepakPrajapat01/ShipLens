package com.aichangeguard.security.store;

import com.aichangeguard.security.model.User;
import com.aichangeguard.security.model.UserRole;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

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
    private final Map<String, User> cacheById = new ConcurrentHashMap<>();
    private final Map<String, String> idByEmail = new ConcurrentHashMap<>();

    public UserStore(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public User save(User user) {
        if (user == null || user.id() == null) {
            return null;
        }

        cacheById.put(user.id(), user);
        idByEmail.put(user.email().toLowerCase(), user.id());

        try {
            jdbcClient.sql("""
                    MERGE INTO users (id, email, password_hash, display_name, role, is_active, created_at, updated_at)
                    KEY(id)
                    VALUES (:id, :email, :passwordHash, :displayName, :role, :isActive, :created, :updated)
                    """)
                    .param("id", user.id())
                    .param("email", user.email().toLowerCase())
                    .param("passwordHash", user.passwordHash())
                    .param("displayName", user.displayName())
                    .param("role", user.role().name())
                    .param("isActive", user.isActive())
                    .param("created", Timestamp.from(user.createdAt()))
                    .param("updated", Timestamp.from(user.updatedAt()))
                    .update();
        } catch (Exception e) {
            log.warn("Relational user persistence warning for {}: {}", user.id(), e.getMessage());
        }

        return user;
    }

    public Optional<User> findById(String id) {
        if (id == null) return Optional.empty();

        if (cacheById.containsKey(id)) {
            return Optional.of(cacheById.get(id));
        }

        try {
            return jdbcClient.sql("SELECT * FROM users WHERE id = :id")
                    .param("id", id)
                    .query((rs, rowNum) -> mapRow(rs))
                    .optional()
                    .map(u -> {
                        cacheById.put(u.id(), u);
                        idByEmail.put(u.email().toLowerCase(), u.id());
                        return u;
                    });
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public Optional<User> findByEmail(String email) {
        if (email == null) return Optional.empty();

        String normalized = email.trim().toLowerCase();
        if (idByEmail.containsKey(normalized)) {
            return findById(idByEmail.get(normalized));
        }

        try {
            return jdbcClient.sql("SELECT * FROM users WHERE email = :email")
                    .param("email", normalized)
                    .query((rs, rowNum) -> mapRow(rs))
                    .optional()
                    .map(u -> {
                        cacheById.put(u.id(), u);
                        idByEmail.put(u.email().toLowerCase(), u.id());
                        return u;
                    });
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public boolean existsByEmail(String email) {
        return findByEmail(email).isPresent();
    }

    public List<User> findAll() {
        try {
            List<User> list = jdbcClient.sql("SELECT * FROM users ORDER BY created_at ASC")
                    .query((rs, rowNum) -> mapRow(rs))
                    .list();

            for (User u : list) {
                cacheById.putIfAbsent(u.id(), u);
                idByEmail.putIfAbsent(u.email().toLowerCase(), u.id());
            }
        } catch (Exception ignored) {}

        return List.copyOf(cacheById.values());
    }

    public void clear() {
        cacheById.clear();
        idByEmail.clear();
        try {
            jdbcClient.sql("DELETE FROM users").update();
        } catch (Exception ignored) {}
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

