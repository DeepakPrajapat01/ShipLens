package com.aichangeguard.persistence;

import com.aichangeguard.integration.github.model.GitHubCheckRunRecord;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.service.WebhookDeduplicationService;
import com.aichangeguard.integration.github.store.GitHubCallbackStateStore;
import com.aichangeguard.integration.github.store.GitHubCheckRunStore;
import com.aichangeguard.integration.github.store.GitHubInstallationStore;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.store.PullRequestStore;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.security.model.RegisterRequest;
import com.aichangeguard.security.model.User;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.service.AuthService;
import com.aichangeguard.security.store.RefreshTokenStore;
import com.aichangeguard.security.store.UserStore;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import javax.sql.DataSource;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Testcontainers(disabledWithoutDocker = true)
class PostgreSqlPersistenceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("changeguard")
            .withUsername("changeguard_test")
            .withPassword("changeguard_test_pw");

    @DynamicPropertySource
    static void configurePostgreSqlProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
        registry.add("spring.flyway.enabled", () -> "true");
    }

    @Autowired
    private DataSource dataSource;

    @Autowired
    private JdbcClient jdbcClient;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private TransactionTemplate transactionTemplate;

    @Autowired
    private AuthService authService;

    @Autowired
    private UserStore userStore;

    @Autowired
    private RefreshTokenStore refreshTokenStore;

    @Autowired
    private ManagedRepositoryStore repositoryStore;

    @Autowired
    private PullRequestStore pullRequestStore;

    @Autowired
    private GitHubInstallationStore installationStore;

    @Autowired
    private GitHubCallbackStateStore callbackStateStore;

    @Autowired
    private WebhookDeduplicationService deduplicationService;

    @Autowired
    private GitHubCheckRunStore checkRunStore;

    @BeforeEach
    void cleanDatabase() {
        checkRunStore.clear();
        deduplicationService.clear();
        callbackStateStore.clear();
        installationStore.clear();
        pullRequestStore.clear();
        repositoryStore.clear();
        refreshTokenStore.clear();
        userStore.clear();
    }

    @Test
    @DisplayName("A & B. User registration persists to PostgreSQL and survives service/cache restart")
    void userRegistrationPersistsAndSurvivesRestart() {
        var authResponse = authService.register(
                new RegisterRequest("pg.user@example.com", "StrongPass123!", "PG User")
        );
        String userId = authResponse.user().id();

        Long dbCount = jdbcClient.sql("SELECT COUNT(*) FROM users WHERE id = :id")
                .param("id", userId)
                .query(Long.class)
                .single();
        assertThat(dbCount).isEqualTo(1L);

        // Simulate application/service restart with a fresh empty in-memory cache
        userStore.evictCache();
        UserStore restartedStore = new UserStore(jdbcClient, dataSource);

        User reloaded = restartedStore.findByEmail("pg.user@example.com").orElseThrow();
        assertThat(reloaded.id()).isEqualTo(userId);
        assertThat(reloaded.displayName()).isEqualTo("PG User");
        assertThat(reloaded.role()).isEqualTo(UserRole.ROLE_USER);
        assertThat(restartedStore.findById(userId)).isPresent();
    }

    @Test
    @DisplayName("C. Repository creation persists to PostgreSQL and reloads with settings after cache eviction")
    void repositoryCreationAndRetrieval() {
        Instant created = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        ManagedRepository repo = new ManagedRepository(
                "repo-pg-1",
                "order-service",
                "/repos/order-service",
                "main",
                "Core order service",
                "CONNECTED",
                created,
                created,
                RepositorySettingsDto.defaults("repo-pg-1", "main"),
                null, null, null,
                "usr-owner-1"
        );

        repositoryStore.save(repo);
        repositoryStore.evictCache();

        ManagedRepositoryStore restartedStore = new ManagedRepositoryStore(jdbcClient, objectMapper, dataSource);
        ManagedRepository reloaded = restartedStore.findById("repo-pg-1").orElseThrow();

        assertThat(reloaded.name()).isEqualTo("order-service");
        assertThat(reloaded.ownerId()).isEqualTo("usr-owner-1");
        assertThat(reloaded.settings()).isNotNull();
        assertThat(reloaded.settings().defaultBranch()).isEqualTo("main");
    }

    @Test
    @DisplayName("D. Pull request creation persists to PostgreSQL and reloads after cache eviction")
    void pullRequestCreationAndRetrieval() {
        Instant created = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        PullRequestSummaryDto pr = new PullRequestSummaryDto(
                "pr-pg-1",
                "repo-pg-1",
                "acme/order-service",
                101,
                "Fix transaction boundary",
                "main",
                "1111111111111111111111111111111111111111",
                "fix/tx",
                "2222222222222222222222222222222222222222",
                "alice",
                "OPEN",
                "run-1",
                null,
                null,
                created,
                created
        );

        pullRequestStore.save(pr);
        pullRequestStore.evictCache();

        PullRequestStore restartedStore = new PullRequestStore(jdbcClient, dataSource);
        PullRequestSummaryDto reloaded = restartedStore.findById("pr-pg-1").orElseThrow();

        assertThat(reloaded.prNumber()).isEqualTo(101);
        assertThat(reloaded.title()).isEqualTo("Fix transaction boundary");
        assertThat(reloaded.repositoryFullName()).isEqualTo("acme/order-service");
    }

    @Test
    @DisplayName("E. GitHub installation persists to PostgreSQL and reloads by ID and owner")
    void githubInstallationPersistence() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        User owner = userStore.save(new User(
                "usr-gh-1", "gh.owner@example.com", "hash", "GH Owner",
                UserRole.ROLE_USER, true, now, now
        ));

        GitHubInstallation installation = new GitHubInstallation(
                987654L,
                "acme-org",
                "Organization",
                "selected",
                true,
                Set.of("acme-org/repo-a", "acme-org/repo-b"),
                now,
                now,
                owner.id()
        );

        installationStore.save(installation);
        installationStore.evictCache();

        GitHubInstallationStore restartedStore = new GitHubInstallationStore(jdbcClient, objectMapper, dataSource);
        GitHubInstallation byId = restartedStore.findById(987654L).orElseThrow();
        GitHubInstallation byOwner = restartedStore.findByOwnerId(owner.id()).orElseThrow();

        assertThat(byId.accountLogin()).isEqualTo("acme-org");
        assertThat(byId.permittedRepositories()).containsExactlyInAnyOrder("acme-org/repo-a", "acme-org/repo-b");
        assertThat(byOwner.installationId()).isEqualTo(987654L);
    }

    @Test
    @DisplayName("F. ON CONFLICT updates existing records without overwriting created_at")
    void updatesExistingRecordsViaOnConflictPreservingCreatedAt() {
        Instant originalCreatedAt = Instant.parse("2025-01-01T10:00:00Z");
        Instant laterUpdatedAt = Instant.parse("2025-01-02T12:00:00Z");

        // User upsert
        userStore.save(new User(
                "usr-upsert", "upsert@example.com", "hash1", "Original Name",
                UserRole.ROLE_USER, true, originalCreatedAt, originalCreatedAt
        ));
        userStore.save(new User(
                "usr-upsert", "upsert@example.com", "hash2", "Updated Name",
                UserRole.ROLE_ADMIN, true, laterUpdatedAt, laterUpdatedAt
        ));
        userStore.evictCache();
        User reloadedUser = userStore.findById("usr-upsert").orElseThrow();
        assertThat(reloadedUser.displayName()).isEqualTo("Updated Name");
        assertThat(reloadedUser.role()).isEqualTo(UserRole.ROLE_ADMIN);
        assertThat(reloadedUser.createdAt()).isEqualTo(originalCreatedAt);
        assertThat(reloadedUser.updatedAt()).isEqualTo(laterUpdatedAt);

        // Repository upsert
        repositoryStore.save(new ManagedRepository(
                "repo-upsert", "old-name", "/path/1", "main", "d1", "CONNECTED",
                originalCreatedAt, originalCreatedAt, null, null, null, null, null
        ));
        repositoryStore.save(new ManagedRepository(
                "repo-upsert", "new-name", "/path/2", "develop", "d2", "PAUSED",
                laterUpdatedAt, laterUpdatedAt, null, null, null, null, null
        ));
        repositoryStore.evictCache();
        ManagedRepository reloadedRepo = repositoryStore.findById("repo-upsert").orElseThrow();
        assertThat(reloadedRepo.name()).isEqualTo("new-name");
        assertThat(reloadedRepo.defaultBranch()).isEqualTo("develop");
        assertThat(reloadedRepo.createdAt()).isEqualTo(originalCreatedAt);
        assertThat(reloadedRepo.updatedAt()).isEqualTo(laterUpdatedAt);

        // PullRequest upsert
        pullRequestStore.save(new PullRequestSummaryDto(
                "pr-upsert", "repo-upsert", "org/repo", 7, "Old Title",
                "main", "sha1", "feat", "sha2", "dev", "OPEN", null, null, null,
                originalCreatedAt, originalCreatedAt
        ));
        pullRequestStore.save(new PullRequestSummaryDto(
                "pr-upsert", "repo-upsert", "org/repo", 7, "New Title",
                "main", "sha1", "feat", "sha3", "dev", "MERGED", "run-9", null, null,
                laterUpdatedAt, laterUpdatedAt
        ));
        pullRequestStore.evictCache();
        PullRequestSummaryDto reloadedPr = pullRequestStore.findById("pr-upsert").orElseThrow();
        assertThat(reloadedPr.title()).isEqualTo("New Title");
        assertThat(reloadedPr.state()).isEqualTo("MERGED");
        assertThat(reloadedPr.createdAt()).isEqualTo(originalCreatedAt);
        assertThat(reloadedPr.updatedAt()).isEqualTo(laterUpdatedAt);

        // GitHubInstallation upsert
        installationStore.save(new GitHubInstallation(
                555L, "old-org", "Organization", "all", true, Set.of(),
                originalCreatedAt, originalCreatedAt, "usr-upsert"
        ));
        installationStore.save(new GitHubInstallation(
                555L, "new-org", "Organization", "selected", false, Set.of("new-org/api"),
                laterUpdatedAt, laterUpdatedAt, "usr-upsert"
        ));
        installationStore.evictCache();
        GitHubInstallation reloadedInst = installationStore.findById(555L).orElseThrow();
        assertThat(reloadedInst.accountLogin()).isEqualTo("new-org");
        assertThat(reloadedInst.active()).isFalse();
        assertThat(reloadedInst.createdAt()).isEqualTo(originalCreatedAt);
        assertThat(reloadedInst.updatedAt()).isEqualTo(laterUpdatedAt);
    }

    @Test
    @DisplayName("G & J. Duplicate email insert throws DataIntegrityViolationException and keeps cache clean")
    void duplicateInsertFailsAndDoesNotPolluteCache() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        userStore.save(new User(
                "usr-1", "dup@example.com", "hash", "First",
                UserRole.ROLE_USER, true, now, now
        ));

        User duplicateEmailUser = new User(
                "usr-2", "dup@example.com", "hash", "Second",
                UserRole.ROLE_USER, true, now, now
        );

        assertThatThrownBy(() -> userStore.save(duplicateEmailUser))
                .isInstanceOf(DataIntegrityViolationException.class);

        // Cache must not contain the failed entity
        assertThat(userStore.findById("usr-2")).isEmpty();
        assertThat(userStore.findByEmail("dup@example.com"))
                .isPresent()
                .get()
                .extracting(User::id)
                .isEqualTo("usr-1");
    }

    @Test
    @DisplayName("H & J. Foreign key violations fail loudly and keep caches consistent")
    void foreignKeyViolationFailsAndDoesNotPolluteCache() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        GitHubInstallation orphanInstallation = new GitHubInstallation(
                7777L, "orphan-org", "Organization", "all", true, Set.of(),
                now, now, "nonexistent-user-id"
        );

        assertThatThrownBy(() -> installationStore.save(orphanInstallation))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThat(installationStore.findById(7777L)).isEmpty();
        assertThat(installationStore.findByOwnerId("nonexistent-user-id")).isEmpty();

        assertThatThrownBy(() -> refreshTokenStore.saveToken(
                "tok-1", "nonexistent-user-id", "hash-orphan-1", now.plusSeconds(3600)
        )).isInstanceOf(DataIntegrityViolationException.class);

        assertThat(refreshTokenStore.findValidToken("hash-orphan-1")).isEmpty();
    }

    @Test
    @DisplayName("I. Transaction rolls back prior writes when a subsequent persistence step fails")
    void transactionRollsBackWhenWriteFails() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        User txUser = new User(
                "usr-tx-1", "tx.user@example.com", "hash", "TX User",
                UserRole.ROLE_USER, true, now, now
        );
        GitHubInstallation invalidInstallation = new GitHubInstallation(
                8888L, "tx-org", "Organization", "all", true, Set.of(),
                now, now, "missing-fk-user"
        );

        assertThatThrownBy(() -> transactionTemplate.executeWithoutResult(status -> {
            userStore.save(txUser);
            installationStore.save(invalidInstallation);
        })).isInstanceOf(DataIntegrityViolationException.class);

        userStore.evictCache();
        assertThat(userStore.findById("usr-tx-1")).isEmpty();
        Long count = jdbcClient.sql("SELECT COUNT(*) FROM users WHERE id = 'usr-tx-1'")
                .query(Long.class)
                .single();
        assertThat(count).isZero();
    }

    @Test
    @DisplayName("K. GitHub callback state persists in PostgreSQL, is single-use, and rejects cross-user/reused states")
    void githubCallbackStatePersistsAndIsSingleUseInPostgreSql() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        userStore.save(new User(
                "usr-cb-a", "cb.a@example.com", "hash", "CB A",
                UserRole.ROLE_USER, true, now, now
        ));
        userStore.save(new User(
                "usr-cb-b", "cb.b@example.com", "hash", "CB B",
                UserRole.ROLE_USER, true, now, now
        ));

        String rawState = callbackStateStore.issueState("usr-cb-a");
        assertThat(rawState).isNotBlank();

        // Simulate restart with fresh store instance
        GitHubCallbackStateStore restartedStateStore = new GitHubCallbackStateStore(jdbcClient);

        // Cross-user consumption fails
        assertThatThrownBy(() -> restartedStateStore.consumeAndValidateState(rawState, "usr-cb-b"))
                .isInstanceOf(com.aichangeguard.common.error.ChangeGuardException.class);

        // Valid owner consumption succeeds once
        restartedStateStore.consumeAndValidateState(rawState, "usr-cb-a");

        // Reuse fails
        assertThatThrownBy(() -> restartedStateStore.consumeAndValidateState(rawState, "usr-cb-a"))
                .isInstanceOf(com.aichangeguard.common.error.ChangeGuardException.class);
    }

    @Test
    @DisplayName("L. Webhook delivery IDs persist in PostgreSQL (V5) and deduplicate across restarts")
    void webhookDeliveryPersistsAndDeduplicatesInPostgreSql() {
        assertThat(deduplicationService.recordDeliveryIfNew("del-pg-1", "pull_request")).isTrue();
        assertThat(deduplicationService.recordDeliveryIfNew("del-pg-1", "pull_request")).isFalse();

        // Simulate restart with fresh service instance
        WebhookDeduplicationService restarted = new WebhookDeduplicationService(jdbcClient, dataSource);
        assertThat(restarted.recordDeliveryIfNew("del-pg-1", "pull_request")).isFalse();
        assertThat(restarted.recordDeliveryIfNew("del-pg-2", "pull_request")).isTrue();
    }

    @Test
    @DisplayName("M. GitHub Check Run records persist in PostgreSQL (V6) and upsert by repo/sha/name across restarts")
    void githubCheckRunPersistsAndUpsertsInPostgreSql() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        GitHubCheckRunRecord initial = new GitHubCheckRunRecord(
                "chk-pg-1",
                9001L,
                "usr-pg-check",
                "acme/payments",
                12,
                "sha-pg-123",
                "run-pg-1",
                555001L,
                "AI ChangeGuard Risk Analysis",
                "in_progress",
                null,
                "IN_PROGRESS",
                1,
                null,
                now,
                now
        );
        checkRunStore.save(initial);

        GitHubCheckRunRecord updated = new GitHubCheckRunRecord(
                "chk-pg-1",
                9001L,
                "usr-pg-check",
                "acme/payments",
                12,
                "sha-pg-123",
                "run-pg-1",
                555001L,
                "AI ChangeGuard Risk Analysis",
                "completed",
                "failure",
                "PUBLISHED",
                1,
                null,
                now,
                now.plusSeconds(5)
        );
        checkRunStore.save(updated);

        // Simulate restart with fresh store instance
        GitHubCheckRunStore restarted = new GitHubCheckRunStore(jdbcClient, dataSource);
        GitHubCheckRunRecord reloaded = restarted
                .findByRepoShaAndName("acme/payments", "sha-pg-123", "AI ChangeGuard Risk Analysis")
                .orElseThrow();
        assertThat(reloaded.checkRunId()).isEqualTo(555001L);
        assertThat(reloaded.status()).isEqualTo("completed");
        assertThat(reloaded.conclusion()).isEqualTo("failure");
        assertThat(reloaded.publicationState()).isEqualTo("PUBLISHED");
        assertThat(restarted.findById("chk-pg-1")).isPresent();
    }
}
