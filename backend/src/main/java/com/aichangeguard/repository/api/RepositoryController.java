package com.aichangeguard.repository.api;

import com.aichangeguard.repository.diff.model.DiffAnalysisRequest;
import com.aichangeguard.repository.diff.model.DiffAnalysisResult;
import com.aichangeguard.repository.diff.service.GitDiffAnalyzer;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RegisterRepositoryRequest;
import com.aichangeguard.repository.model.RepositoryInspectionReport;
import com.aichangeguard.repository.model.RepositoryRegistrationRequest;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.security.RepositoryPathValidator;
import com.aichangeguard.repository.service.RepositoryInspectionService;
import com.aichangeguard.repository.service.RepositoryManagementService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.List;

/**
 * Controller providing repository registration, read-only inspection, Git diff analysis,
 * connected repository management, and repository configuration settings.
 */
@RestController
@RequestMapping("/api/v1/repositories")
public class RepositoryController {

    private final RepositoryInspectionService inspectionService;
    private final GitDiffAnalyzer diffAnalyzer;
    private final RepositoryManagementService managementService;
    private final RepositoryPathValidator pathValidator;

    public RepositoryController(
            RepositoryInspectionService inspectionService,
            GitDiffAnalyzer diffAnalyzer,
            RepositoryManagementService managementService,
            RepositoryPathValidator pathValidator
    ) {
        this.inspectionService = inspectionService;
        this.diffAnalyzer = diffAnalyzer;
        this.managementService = managementService;
        this.pathValidator = pathValidator;
    }

    /**
     * Lists connected repositories, optionally filtered by a search query.
     */
    @GetMapping
    public ResponseEntity<List<ManagedRepository>> listRepositories(
            @RequestParam(required = false) String search
    ) {
        return ResponseEntity.ok(managementService.listRepositories(search));
    }

    /**
     * Registers and connects a repository for monitoring.
     */
    @PostMapping
    public ResponseEntity<ManagedRepository> registerRepository(
            @Valid @RequestBody RegisterRepositoryRequest request
    ) {
        ManagedRepository created = managementService.registerRepository(request);
        URI location = URI.create("/api/v1/repositories/" + created.id());
        return ResponseEntity.status(HttpStatus.CREATED).location(location).body(created);
    }

    /**
     * Retrieves details of a specific managed repository.
     */
    @GetMapping("/{id}")
    public ResponseEntity<ManagedRepository> getRepository(@PathVariable String id) {
        return ResponseEntity.ok(managementService.getRepository(id));
    }

    /**
     * Unregisters/deletes a managed repository.
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteRepository(@PathVariable String id) {
        managementService.deleteRepository(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * Retrieves branches for a repository.
     */
    @GetMapping("/{id}/branches")
    public ResponseEntity<List<String>> listBranches(@PathVariable String id) {
        return ResponseEntity.ok(managementService.listBranches(id));
    }

    /**
     * Retrieves configuration settings for a repository.
     */
    @GetMapping("/{id}/settings")
    public ResponseEntity<RepositorySettingsDto> getSettings(@PathVariable String id) {
        return ResponseEntity.ok(managementService.getSettings(id));
    }

    /**
     * Updates configuration settings for a repository.
     */
    @PutMapping("/{id}/settings")
    public ResponseEntity<RepositorySettingsDto> updateSettings(
            @PathVariable String id,
            @Valid @RequestBody RepositorySettingsDto settings
    ) {
        return ResponseEntity.ok(managementService.updateSettings(id, settings));
    }

    /**
     * Inspects a local repository path and returns structural metadata.
     */
    @PostMapping("/inspect")
    public ResponseEntity<RepositoryInspectionReport> inspectRepository(
            @Valid @RequestBody RepositoryRegistrationRequest request
    ) {
        java.nio.file.Path validated = pathValidator.validate(request.repositoryPath());
        managementService.verifyPathAccessForCurrentUser(validated);
        RepositoryInspectionReport report = inspectionService.inspect(request);
        return ResponseEntity.ok(report);
    }

    /**
     * Analyzes Git diff between two revisions in a local repository.
     */
    @PostMapping("/diff")
    public ResponseEntity<DiffAnalysisResult> analyzeDiff(
            @Valid @RequestBody DiffAnalysisRequest request
    ) {
        java.nio.file.Path validated = pathValidator.validate(request.repositoryPath());
        managementService.verifyPathAccessForCurrentUser(validated);
        DiffAnalysisResult result = diffAnalyzer.analyzeDiff(request);
        return ResponseEntity.ok(result);
    }
}
