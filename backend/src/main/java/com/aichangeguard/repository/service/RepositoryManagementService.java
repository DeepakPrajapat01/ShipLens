package com.aichangeguard.repository.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.repository.diff.service.GitCommandRunner;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RegisterRepositoryRequest;
import com.aichangeguard.repository.model.RepositoryInspectionReport;
import com.aichangeguard.repository.model.RepositoryRegistrationRequest;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.security.RepositoryPathValidator;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Service managing the lifecycle, registration, inspection, and configuration of code repositories.
 */
@Service
public class RepositoryManagementService {

    private static final Logger log = LoggerFactory.getLogger(RepositoryManagementService.class);

    private final ManagedRepositoryStore repositoryStore;
    private final RepositoryPathValidator pathValidator;
    private final RepositoryInspectionService inspectionService;
    private final GitCommandRunner gitRunner;

    public RepositoryManagementService(
            ManagedRepositoryStore repositoryStore,
            RepositoryPathValidator pathValidator,
            RepositoryInspectionService inspectionService,
            GitCommandRunner gitRunner
    ) {
        this.repositoryStore = repositoryStore;
        this.pathValidator = pathValidator;
        this.inspectionService = inspectionService;
        this.gitRunner = gitRunner;
    }

    /**
     * Connects and registers a repository after performing security path validation and initial inspection.
     */
    public ManagedRepository registerRepository(RegisterRepositoryRequest request) {
        Path validatedPath = pathValidator.validate(request.repositoryPath());
        String normalizedPath = validatedPath.toAbsolutePath().normalize().toString();

        String repoId = "repo-" + UUID.randomUUID().toString().substring(0, 8);
        Instant now = Instant.now();

        // Perform initial inspection
        RepositoryInspectionReport inspection;
        try {
            inspection = inspectionService.inspect(
                    new RepositoryRegistrationRequest(repoId, normalizedPath, request.name())
            );
        } catch (Exception e) {
            log.warn("Initial inspection for repository {} had warnings: {}", request.name(), e.getMessage());
            inspection = null;
        }

        String defaultBranch = request.defaultBranch() != null && !request.defaultBranch().isBlank()
                ? request.defaultBranch()
                : "main";

        RepositorySettingsDto settings = RepositorySettingsDto.defaults(repoId, defaultBranch);

        String ownerId = com.aichangeguard.security.context.SecurityContext.getPrincipal()
                .map(com.aichangeguard.security.context.UserPrincipal::id)
                .orElse(null);

        ManagedRepository repo = new ManagedRepository(
                repoId,
                request.name(),
                normalizedPath,
                defaultBranch,
                request.description(),
                "CONNECTED",
                now,
                now,
                settings,
                null,
                null,
                null,
                ownerId
        );

        return repositoryStore.save(repo);
    }

    public List<ManagedRepository> listRepositories(String search) {
        List<ManagedRepository> all = repositoryStore.findAll();

        var principalOpt = com.aichangeguard.security.context.SecurityContext.getPrincipal();
        if (principalOpt.isEmpty()) {
            return List.of();
        }
        if (!principalOpt.get().isAdmin()) {
            String currentUserId = principalOpt.get().id();
            all = all.stream()
                    .filter(r -> r.ownerId() != null && r.ownerId().equals(currentUserId))
                    .toList();
        }

        if (search == null || search.isBlank()) {
            return all;
        }

        String query = search.trim().toLowerCase();
        return all.stream()
                .filter(r -> r.name().toLowerCase().contains(query)
                        || r.repositoryPath().toLowerCase().contains(query)
                        || (r.description() != null && r.description().toLowerCase().contains(query)))
                .toList();
    }

    public ManagedRepository getRepository(String id) {
        ManagedRepository repo = repositoryStore.findById(id)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "Repository not found: " + id
                ));

        checkOwnership(repo);
        return repo;
    }

    public void deleteRepository(String id) {
        ManagedRepository repo = getRepository(id);
        checkOwnership(repo);

        if (!repositoryStore.deleteById(id)) {
            throw new ChangeGuardException(
                    ErrorCode.RESOURCE_NOT_FOUND,
                    "Repository not found: " + id
            );
        }
        log.info("Deleted repository {}", id);
    }

    private void checkOwnership(ManagedRepository repo) {
        var principalOpt = com.aichangeguard.security.context.SecurityContext.getPrincipal();
        if (principalOpt.isEmpty()) {
            throw new ChangeGuardException(
                    ErrorCode.UNAUTHORIZED,
                    "Authentication required for this resource"
            );
        }
        var principal = principalOpt.get();
        if (!principal.isAdmin() && (repo.ownerId() == null || !principal.id().equals(repo.ownerId()))) {
            throw new ChangeGuardException(
                    ErrorCode.RESOURCE_NOT_FOUND,
                    "Repository not found: " + repo.id()
            );
        }
    }

    /**
     * Verifies that a validated filesystem path does not belong to a repository registered by another tenant.
     */
    public void verifyPathAccessForCurrentUser(Path validatedRealPath) {
        if (validatedRealPath == null) {
            return;
        }
        var principalOpt = com.aichangeguard.security.context.SecurityContext.getPrincipal();
        if (principalOpt.isEmpty()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authentication required for this resource");
        }
        var principal = principalOpt.get();
        if (principal.isAdmin()) {
            return;
        }

        Path normalizedTarget = validatedRealPath.toAbsolutePath().normalize();
        for (ManagedRepository repo : repositoryStore.findAll()) {
            if (repo.repositoryPath() == null || repo.repositoryPath().isBlank()) {
                continue;
            }
            Path repoPath = canonicalOrNormalized(repo.repositoryPath());
            if (normalizedTarget.startsWith(repoPath) || repoPath.startsWith(normalizedTarget)) {
                if (repo.ownerId() == null || !principal.id().equals(repo.ownerId())) {
                    throw new ChangeGuardException(
                            ErrorCode.RESOURCE_NOT_FOUND,
                            "Repository path not found"
                    );
                }
            }
        }
    }

    private Path canonicalOrNormalized(String rawPath) {
        try {
            Path p = Path.of(rawPath);
            return java.nio.file.Files.exists(p) ? p.toRealPath() : p.toAbsolutePath().normalize();
        } catch (Exception e) {
            return Path.of(rawPath).toAbsolutePath().normalize();
        }
    }

    public List<String> listBranches(String id) {
        ManagedRepository repo = getRepository(id);
        List<String> branches = new ArrayList<>();
        branches.add(repo.defaultBranch());

        try {
            Path path = Path.of(repo.repositoryPath());
            if (gitRunner.isGitRepository(path)) {
                String headSha = gitRunner.resolveCommitSha(path, "HEAD");
                if (headSha != null && !headSha.isBlank()) {
                    branches.add("HEAD");
                }
            }
        } catch (Exception ignored) {}

        return branches.stream().distinct().toList();
    }

    public RepositorySettingsDto getSettings(String id) {
        ManagedRepository repo = getRepository(id);
        return repo.settings() != null ? repo.settings() : RepositorySettingsDto.defaults(id, repo.defaultBranch());
    }

    public RepositorySettingsDto updateSettings(String id, RepositorySettingsDto newSettings) {
        ManagedRepository repo = getRepository(id);
        RepositorySettingsDto updatedSettings = new RepositorySettingsDto(
                id,
                newSettings.defaultBranch() != null ? newSettings.defaultBranch() : repo.defaultBranch(),
                newSettings.autoAnalyzePrs(),
                newSettings.riskLowThreshold(),
                newSettings.riskModerateThreshold(),
                newSettings.maxDirectoryDepth(),
                newSettings.maxFileInspectionCount(),
                newSettings.testTimeoutSeconds(),
                newSettings.excludedPaths() != null ? newSettings.excludedPaths() : List.of()
        );

        ManagedRepository updatedRepo = repo.withSettings(updatedSettings);
        repositoryStore.save(updatedRepo);
        log.info("Updated settings for repository {}", id);
        return updatedSettings;
    }
}
