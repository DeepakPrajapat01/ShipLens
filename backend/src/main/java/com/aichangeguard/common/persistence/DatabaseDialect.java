package com.aichangeguard.common.persistence;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Locale;

/**
 * Lightweight JDBC dialect detector to select PostgreSQL-native upsert syntax
 * in production while preserving H2 compatibility for local/in-memory test runs.
 */
public final class DatabaseDialect {

    private DatabaseDialect() {}

    public static boolean isPostgreSql(DataSource dataSource) {
        if (dataSource == null) {
            return false;
        }
        try (Connection connection = dataSource.getConnection()) {
            String productName = connection.getMetaData().getDatabaseProductName();
            return productName != null && productName.toLowerCase(Locale.ROOT).contains("postgresql");
        } catch (SQLException e) {
            throw new IllegalStateException("Failed to inspect database product metadata", e);
        }
    }
}
