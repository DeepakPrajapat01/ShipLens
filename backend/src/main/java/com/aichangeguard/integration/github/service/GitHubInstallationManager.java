package com.aichangeguard.integration.github.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.integration.github.model.GitHubInstallation;
import com.aichangeguard.integration.github.model.GitHubRepositoryInfo;
import com.aichangeguard.integration.github.store.GitHubInstallationStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Manages GitHub App installation lifecycle, repository authorizations, and tenant associations.
 */
@Service
public class GitHubInstallationManager {

    private static final Logger log = LoggerFactory.getLogger(GitHubInstallationManager.class);

    private final Map<Long, GitHubInstallation> installations = new ConcurrentHashMap<>();
    private final GitHubInstallationStore installationStore;
    private final GitHubApiClient apiClient;

    public GitHubInstallationManager() {
        this(null, null);
    }

    @Autowired
    public GitHubInstallationManager(
            @Autowired(required = false) GitHubInstallationStore installationStore,
            @Autowired(required = false) GitHubApiClient apiClient
    ) {
        this.installationStore = installationStore;
        this.apiClient = apiClient;
    }

    /**
     * Checks if a repository is accessible and authorized under an active installation.
     */
    public boolean isRepositoryAccessible(Long installationId, String repositoryFullName) {
        if (installationId == null || repositoryFullName == null) {
            return false;
        }

        GitHubInstallation installation = getInstallation(installationId).orElse(null);
        if (installation == null) {
            return false;
        }

        return installation.allowsRepository(repositoryFullName);
    }

    /**
     * Registers or updates an installation record across in-memory cache and persistence store.
     */
    public void registerInstallation(GitHubInstallation installation) {
        if (installation != null && installation.installationId() != null) {
            installations.put(installation.installationId(), installation);
            if (installationStore != null) {
                installationStore.save(installation);
            }
            log.info("Registered GitHub App installation {} for account '{}' (owner: {})",
                    installation.installationId(), installation.accountLogin(),
                    installation.ownerId() != null ? installation.ownerId() : "unassigned");
        }
    }

    public Optional<GitHubInstallation> getInstallation(Long installationId) {
        if (installationId == null) {
            return Optional.empty();
        }
        GitHubInstallation cached = installations.get(installationId);
        if (cached != null) {
            return Optional.of(cached);
        }
        if (installationStore != null) {
            Optional<GitHubInstallation> fromDb = installationStore.findById(installationId);
            fromDb.ifPresent(inst -> installations.put(inst.installationId(), inst));
            return fromDb;
        }
        return Optional.empty();
    }

    /**
     * Retrieves the active GitHub installation associated with a specific tenant/user.
     */
    public Optional<GitHubInstallation> getInstallationForOwner(String ownerId) {
        if (ownerId == null || ownerId.isBlank()) {
            return Optional.empty();
        }

        // Check in-memory map first
        for (GitHubInstallation inst : installations.values()) {
            if (ownerId.equals(inst.ownerId()) && inst.active()) {
                return Optional.of(inst);
            }
        }

        if (installationStore != null) {
            Optional<GitHubInstallation> fromDb = installationStore.findByOwnerId(ownerId);
            fromDb.ifPresent(inst -> installations.put(inst.installationId(), inst));
            return fromDb;
        }

        return Optional.empty();
    }

    /**
     * Verifies an installation ID and associates it with the authenticated tenant.
     * Enforces tenant isolation: rejects claims if already owned by another tenant.
     */
    public GitHubInstallation verifyInstallation(Long installationId, String ownerId) {
        if (installationId == null || installationId <= 0) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "Valid positive installationId is required");
        }
        if (ownerId == null || ownerId.isBlank()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authenticated user required for verification");
        }

        GitHubInstallation existing = getInstallation(installationId).orElse(null);

        // If not found in local cache/DB, attempt to fetch directly from GitHub API
        if (existing == null && apiClient != null) {
            try {
                existing = apiClient.fetchInstallation(installationId).orElse(null);
                if (existing != null) {
                    if ("selected".equalsIgnoreCase(existing.repositorySelection())
                            && existing.permittedRepositories().isEmpty()) {
                        Set<String> repos = apiClient.fetchInstallationRepositories(installationId);
                        if (!repos.isEmpty()) {
                            existing = new GitHubInstallation(
                                    existing.installationId(),
                                    existing.accountLogin(),
                                    existing.accountType(),
                                    existing.repositorySelection(),
                                    existing.active(),
                                    repos,
                                    existing.createdAt(),
                                    existing.updatedAt(),
                                    existing.ownerId()
                            );
                        }
                    }
                    registerInstallation(existing);
                }
            } catch (Exception e) {
                log.warn("GitHub API check failed during installation verification {}: {}", installationId, e.getMessage());
                if (e instanceof ChangeGuardException cge) {
                    throw cge;
                }
            }
        }

        if (existing == null) {
            throw new ChangeGuardException(
                    ErrorCode.RESOURCE_NOT_FOUND,
                    "GitHub App installation not found: " + installationId
            );
        }

        // Tenant ownership check: prevent taking over an installation belonging to another tenant (non-disclosure 404)
        if (existing.ownerId() != null && !existing.ownerId().equals(ownerId)) {
            log.warn("Security violation: user {} attempted to claim installation {} owned by {}",
                    ownerId, installationId, existing.ownerId());
            throw new ChangeGuardException(
                    ErrorCode.RESOURCE_NOT_FOUND,
                    "GitHub App installation not found: " + installationId
            );
        }

        if (!existing.active()) {
            throw new ChangeGuardException(
                    ErrorCode.INVALID_REQUEST,
                    "GitHub App installation is suspended or inactive"
            );
        }

        GitHubInstallation updated = existing.withOwnerId(ownerId);
        registerInstallation(updated);
        log.info("Successfully verified and associated GitHub App installation {} with tenant {}",
                installationId, ownerId);
        return updated;
    }

    /**
     * Lists repositories accessible to the authenticated tenant's active GitHub App installation.
     */
    public List<GitHubRepositoryInfo> listAccessibleRepositories(String ownerId) {
        if (ownerId == null || ownerId.isBlank()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authenticated user required");
        }

        GitHubInstallation installation = getInstallationForOwner(ownerId)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "No active GitHub App installation found for your account"
                ));

        if (!installation.active()) {
            throw new ChangeGuardException(
                    ErrorCode.FORBIDDEN,
                    "GitHub App installation is suspended or inactive"
            );
        }

        if (apiClient != null) {
            try {
                List<GitHubRepositoryInfo> liveRepos =
                        apiClient.fetchInstallationRepositoriesDetailed(installation.installationId());
                if (!liveRepos.isEmpty()) {
                    Set<String> fullNames = new HashSet<>();
                    for (GitHubRepositoryInfo info : liveRepos) {
                        fullNames.add(info.fullName());
                    }
                    GitHubInstallation refreshed = new GitHubInstallation(
                            installation.installationId(),
                            installation.accountLogin(),
                            installation.accountType(),
                            installation.repositorySelection(),
                            installation.active(),
                            fullNames,
                            installation.createdAt(),
                            Instant.now(),
                            installation.ownerId()
                    );
                    registerInstallation(refreshed);
                    return liveRepos;
                }
            } catch (ChangeGuardException e) {
                if (e.getErrorCode() == ErrorCode.FORBIDDEN || e.getErrorCode() == ErrorCode.RESOURCE_NOT_FOUND) {
                    throw e;
                }
                log.debug("Falling back to cached permitted repositories for installation {}: {}",
                        installation.installationId(), e.getMessage());
            }
        }

        if (installation.permittedRepositories() == null || installation.permittedRepositories().isEmpty()) {
            return Collections.emptyList();
        }

        return installation.permittedRepositories().stream()
                .sorted()
                .map(fullName -> {
                    String name = fullName.contains("/")
                            ? fullName.substring(fullName.indexOf('/') + 1)
                            : fullName;
                    return new GitHubRepositoryInfo(
                            0L,
                            name,
                            fullName,
                            "main",
                            true,
                            null,
                            "https://github.com/" + fullName
                    );
                })
                .toList();
    }

    /**
     * Disconnects an installation for the authenticated tenant.
     * Enforces that tenants can only disconnect their own installations.
     */
    public void disconnectInstallation(Long installationId, String ownerId) {
        if (installationId == null || installationId <= 0) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "Valid positive installationId is required");
        }
        if (ownerId == null || ownerId.isBlank()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authenticated user required for disconnect");
        }

        GitHubInstallation existing = getInstallation(installationId)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "GitHub App installation not found: " + installationId
                ));

        if (existing.ownerId() == null || !existing.ownerId().equals(ownerId)) {
            log.warn("Security violation: user {} attempted to disconnect installation {} owned by {}",
                    ownerId, installationId, existing.ownerId());
            throw new ChangeGuardException(
                    ErrorCode.RESOURCE_NOT_FOUND,
                    "GitHub App installation not found: " + installationId
            );
        }

        // Disassociate installation from tenant
        GitHubInstallation disassociated = existing.withOwnerId(null);
        installations.put(installationId, disassociated);
        if (installationStore != null) {
            installationStore.save(disassociated);
        }
        log.info("Disconnected GitHub App installation {} for tenant {}", installationId, ownerId);
    }

    /**
     * Handles lifecycle updates from GitHub 'installation' webhook events.
     */
    public void handleInstallationEvent(
            String action,
            Long installationId,
            String accountLogin,
            String accountType,
            String repoSelection,
            List<String> repositories
    ) {
        if (installationId == null) {
            return;
        }

        Instant now = Instant.now();
        GitHubInstallation existing = getInstallation(installationId).orElse(null);
        String existingOwnerId = existing != null ? existing.ownerId() : null;

        switch (action.toLowerCase()) {
            case "created" -> {
                Set<String> repos = repositories != null ? new HashSet<>(repositories) : Collections.emptySet();
                GitHubInstallation installation = new GitHubInstallation(
                        installationId, accountLogin, accountType, repoSelection, true, repos, now, now, existingOwnerId
                );
                registerInstallation(installation);
                log.info("GitHub App installed: id={}, account={}", installationId, accountLogin);
            }
            case "deleted" -> {
                installations.remove(installationId);
                if (installationStore != null) {
                    installationStore.deleteById(installationId);
                }
                log.info("GitHub App uninstalled: id={}, account={}", installationId, accountLogin);
            }
            case "suspend" -> {
                if (existing != null) {
                    GitHubInstallation suspended = new GitHubInstallation(
                            existing.installationId(), existing.accountLogin(), existing.accountType(),
                            existing.repositorySelection(), false, existing.permittedRepositories(),
                            existing.createdAt(), now, existing.ownerId()
                    );
                    registerInstallation(suspended);
                    log.info("GitHub App installation suspended: id={}", installationId);
                }
            }
            case "unsuspend" -> {
                if (existing != null) {
                    GitHubInstallation unsuspended = new GitHubInstallation(
                            existing.installationId(), existing.accountLogin(), existing.accountType(),
                            existing.repositorySelection(), true, existing.permittedRepositories(),
                            existing.createdAt(), now, existing.ownerId()
                    );
                    registerInstallation(unsuspended);
                    log.info("GitHub App installation unsuspended: id={}", installationId);
                }
            }
            default -> log.debug("Unhandled installation action: {}", action);
        }
    }

    /**
     * Handles repository permission updates from 'installation_repositories' events.
     */
    public void handleInstallationRepositoriesEvent(
            String action,
            Long installationId,
            List<String> added,
            List<String> removed
    ) {
        if (installationId == null) {
            return;
        }

        GitHubInstallation existing = getInstallation(installationId).orElse(null);
        if (existing == null) {
            return;
        }

        Set<String> updatedRepos = new HashSet<>(existing.permittedRepositories());
        if (added != null) {
            updatedRepos.addAll(added);
        }
        if (removed != null) {
            updatedRepos.removeAll(removed);
        }

        GitHubInstallation updated = new GitHubInstallation(
                existing.installationId(), existing.accountLogin(), existing.accountType(),
                existing.repositorySelection(), existing.active(), updatedRepos,
                existing.createdAt(), Instant.now(), existing.ownerId()
        );
        registerInstallation(updated);
        log.info("Updated repository permissions for installation {}: +{} repos, -{} repos",
                installationId, added != null ? added.size() : 0, removed != null ? removed.size() : 0);
    }

    /**
     * Retrieves an active installation access token for repository operations.
     *
     * @param installationId GitHub App installation identifier
     * @return Optional containing the active installation token, or empty if installation is missing or inactive
     */
    public Optional<String> getInstallationAccessToken(Long installationId) {
        if (installationId == null || apiClient == null) {
            return Optional.empty();
        }
        Optional<GitHubInstallation> inst = getInstallation(installationId);
        if (inst.isEmpty() || !inst.get().active()) {
            log.warn("Cannot acquire token: installation {} not found or inactive", installationId);
            return Optional.empty();
        }
        return Optional.ofNullable(apiClient.getInstallationAccessToken(installationId));
    }

    /**
     * Retrieves an active installation access token for the tenant owner.
     *
     * @param ownerId tenant owner identifier
     * @return Optional containing the active installation token, or empty if not connected
     */
    public Optional<String> getInstallationAccessTokenForOwner(String ownerId) {
        if (ownerId == null || ownerId.isBlank() || apiClient == null) {
            return Optional.empty();
        }
        return getInstallationForOwner(ownerId)
                .flatMap(inst -> getInstallationAccessToken(inst.installationId()));
    }

    public void clear() {
        installations.clear();
        if (installationStore != null) {
            installationStore.clear();
        }
    }
}
