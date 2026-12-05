package com.aichangeguard.orchestration.service;

import com.aichangeguard.analysis.model.ParsedFileMetadata;
import com.aichangeguard.analysis.model.SourceAnalysisReport;
import com.aichangeguard.analysis.service.JavaSourceParser;
import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.dependency.model.DependencyGraph;
import com.aichangeguard.dependency.model.GraphReport;
import com.aichangeguard.dependency.model.ImpactAnalysisResult;
import com.aichangeguard.dependency.service.DependencyGraphBuilder;
import com.aichangeguard.dependency.service.ImpactTraversalService;
import com.aichangeguard.impact.database.model.DatabaseImpactReport;
import com.aichangeguard.impact.database.service.DatabaseImpactAnalyzer;
import com.aichangeguard.impact.model.ApiImpactReport;
import com.aichangeguard.impact.service.ApiImpactAnalyzer;
import com.aichangeguard.integration.docker.model.DockerProperties;
import com.aichangeguard.integration.docker.model.TestExecutionRequest;
import com.aichangeguard.integration.docker.model.TestExecutionResult;
import com.aichangeguard.integration.docker.service.DockerTestExecutionEngine;
import com.aichangeguard.orchestration.model.AnalysisRequest;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.model.AnalysisRunStatus;
import com.aichangeguard.orchestration.model.AnalysisStage;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
import com.aichangeguard.repository.diff.model.ChangedFileEntry;
import com.aichangeguard.repository.diff.model.DiffAnalysisRequest;
import com.aichangeguard.repository.diff.model.DiffAnalysisResult;
import com.aichangeguard.repository.diff.service.GitCommandRunner;
import com.aichangeguard.repository.diff.service.GitDiffAnalyzer;
import com.aichangeguard.repository.model.RepositoryInspectionReport;
import com.aichangeguard.repository.model.RepositoryRegistrationRequest;
import com.aichangeguard.repository.model.SourceDirectoryInfo;
import com.aichangeguard.repository.security.RepositoryPathValidator;
import com.aichangeguard.repository.service.RepositoryInspectionService;
import com.aichangeguard.repository.service.RepositoryManagementService;
import com.aichangeguard.risk.model.RiskReport;
import com.aichangeguard.risk.service.ProductionRiskAssessmentEngine;
import com.aichangeguard.testing.model.SelectedTest;
import com.aichangeguard.testing.model.TestSelectionReport;
import com.aichangeguard.testing.service.TestIntelligenceEngine;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

/**
 * Main coordinator executing the end-to-end ChangeGuard analysis pipeline.
 */
@Service
public class AnalysisOrchestrationEngine {

    private static final Logger log = LoggerFactory.getLogger(AnalysisOrchestrationEngine.class);

    private final RepositoryPathValidator pathValidator;
    private final RepositoryInspectionService inspectionService;
    private final GitDiffAnalyzer diffAnalyzer;
    private final GitCommandRunner gitRunner;
    private final JavaSourceParser sourceParser;
    private final DependencyGraphBuilder graphBuilder;
    private final ImpactTraversalService impactTraversalService;
    private final ApiImpactAnalyzer apiImpactAnalyzer;
    private final DatabaseImpactAnalyzer dbImpactAnalyzer;
    private final TestIntelligenceEngine testIntelligenceEngine;
    private final DockerTestExecutionEngine dockerExecutionEngine;
    private final ProductionRiskAssessmentEngine riskAssessmentEngine;
    private final AnalysisRunRepository runRepository;
    private final DockerProperties dockerProperties;
    private final RepositoryManagementService repositoryManagementService;

    private final Executor asyncExecutor = Executors.newCachedThreadPool();

    public AnalysisOrchestrationEngine(
            RepositoryPathValidator pathValidator,
            RepositoryInspectionService inspectionService,
            GitDiffAnalyzer diffAnalyzer,
            GitCommandRunner gitRunner,
            JavaSourceParser sourceParser,
            DependencyGraphBuilder graphBuilder,
            ImpactTraversalService impactTraversalService,
            ApiImpactAnalyzer apiImpactAnalyzer,
            DatabaseImpactAnalyzer dbImpactAnalyzer,
            TestIntelligenceEngine testIntelligenceEngine,
            DockerTestExecutionEngine dockerExecutionEngine,
            ProductionRiskAssessmentEngine riskAssessmentEngine,
            AnalysisRunRepository runRepository,
            DockerProperties dockerProperties,
            @org.springframework.beans.factory.annotation.Autowired(required = false) RepositoryManagementService repositoryManagementService
    ) {
        this.pathValidator = pathValidator;
        this.inspectionService = inspectionService;
        this.diffAnalyzer = diffAnalyzer;
        this.gitRunner = gitRunner;
        this.sourceParser = sourceParser;
        this.graphBuilder = graphBuilder;
        this.impactTraversalService = impactTraversalService;
        this.apiImpactAnalyzer = apiImpactAnalyzer;
        this.dbImpactAnalyzer = dbImpactAnalyzer;
        this.testIntelligenceEngine = testIntelligenceEngine;
        this.dockerExecutionEngine = dockerExecutionEngine;
        this.riskAssessmentEngine = riskAssessmentEngine;
        this.runRepository = runRepository;
        this.dockerProperties = dockerProperties;
        this.repositoryManagementService = repositoryManagementService;
    }

    /**
     * Submits an analysis run. Checks for active duplicate runs, creates the record,
     * and triggers execution asynchronously.
     */
    public AnalysisRun submitAnalysis(AnalysisRequest request) {
        String ownerId = com.aichangeguard.security.context.SecurityContext.getPrincipal()
                .map(com.aichangeguard.security.context.UserPrincipal::id)
                .orElse(null);

        if (repositoryManagementService != null && ownerId != null) {
            try {
                Path validated = pathValidator.validate(request.repositoryPath());
                repositoryManagementService.verifyPathAccessForCurrentUser(validated);
            } catch (ChangeGuardException e) {
                if (e.getErrorCode() == ErrorCode.RESOURCE_NOT_FOUND || e.getErrorCode() == ErrorCode.UNAUTHORIZED) {
                    throw e;
                }
            }
        }

        // 1. Idempotency: check if an active run already exists for identical inputs and owner
        Optional<AnalysisRun> activeRun = runRepository.findActiveRun(
                request.repositoryPath(), request.baseRevision(), request.targetRevision(), ownerId
        );
        if (activeRun.isPresent()) {
            log.info("Reusing existing active analysis run {} for repository '{}' ({} -> {})",
                    activeRun.get().runId(), request.repositoryPath(), request.baseRevision(), request.targetRevision());
            return activeRun.get();
        }

        String runId = "run-" + UUID.randomUUID();
        AnalysisRun pendingRun = AnalysisRun.pending(runId, request, ownerId);
        runRepository.save(pendingRun);

        // Dispatch asynchronous pipeline execution
        CompletableFuture.runAsync(() -> executePipeline(runId, request), asyncExecutor)
                .exceptionally(ex -> {
                    log.error("Unhandled pipeline exception in run {}: {}", runId, ex.getMessage(), ex);
                    return null;
                });

        return pendingRun;
    }

    /**
     * Synchronous pipeline execution (used by async task and direct integration testing).
     */
    public AnalysisRun executePipeline(String runId, AnalysisRequest request) {
        log.info("Starting pipeline execution for run {} on '{}' ({} -> {})",
                runId, request.repositoryPath(), request.baseRevision(), request.targetRevision());

        List<String> warnings = new ArrayList<>();
        AnalysisRun currentRun = runRepository.findById(runId)
                .orElse(AnalysisRun.pending(runId, request));

        Path repoPath;
        try {
            // Stage 1: Validate repository path
            repoPath = pathValidator.validate(request.repositoryPath());
        } catch (Exception e) {
            log.error("Repository validation failed for run {}: {}", runId, e.getMessage());
            AnalysisRun failedRun = currentRun.withFailure("Repository path validation failed: " + e.getMessage());
            runRepository.save(failedRun);
            return failedRun;
        }

        RepositoryInspectionReport inspectionReport = null;
        DiffAnalysisResult diffResult = null;
        SourceAnalysisReport sourceReport = null;
        GraphReport graphReport = null;
        DependencyGraph graph = null;
        List<ImpactAnalysisResult> impactResults = new ArrayList<>();
        ApiImpactReport apiReport = null;
        DatabaseImpactReport dbReport = null;
        TestSelectionReport testSelectionReport = null;
        TestExecutionResult testExecutionResult = null;

        try {
            // Stage 2: Inspect repository
            updateStage(runId, AnalysisStage.INSPECTING_REPOSITORY, 10);
            try {
                inspectionReport = inspectionService.inspect(
                        new RepositoryRegistrationRequest(runId, request.repositoryPath(), "Analysis-" + runId)
                );
            } catch (Exception e) {
                log.warn("Repository inspection failed in run {}: {}", runId, e.getMessage());
                warnings.add("Repository inspection limitation: " + e.getMessage());
            }

            // Stage 3: Analyze Git diff
            updateStage(runId, AnalysisStage.ANALYZING_DIFF, 20);
            try {
                diffResult = diffAnalyzer.analyzeDiff(
                        new DiffAnalysisRequest(request.repositoryPath(), request.baseRevision(), request.targetRevision())
                );
            } catch (Exception e) {
                log.error("Git diff analysis failed in run {}: {}", runId, e.getMessage());
                AnalysisRun failedRun = currentRun.withFailure("Git diff analysis failed: " + e.getMessage());
                runRepository.save(failedRun);
                return failedRun;
            }

            SourceAnalysisReport baseSourceReport = null;
            // Stage 4: Parse relevant Java sources
            updateStage(runId, AnalysisStage.PARSING_SOURCES, 35);
            try {
                List<String> javaFilesToParse = discoverJavaFiles(repoPath, inspectionReport, diffResult);
                sourceReport = sourceParser.parseRepository(repoPath, javaFilesToParse);

                // Parse base revision sources to compare AST differences
                List<ParsedFileMetadata> baseParsedFiles = new ArrayList<>();
                List<com.aichangeguard.analysis.model.ParsingDiagnostic> baseDiagnostics = new ArrayList<>();
                for (String relPath : javaFilesToParse) {
                    gitRunner.showFileAtRevision(repoPath, request.baseRevision(), relPath)
                            .ifPresent(content -> {
                                ParsedFileMetadata meta = sourceParser.parseSource(relPath, content);
                                baseParsedFiles.add(meta);
                                baseDiagnostics.addAll(meta.diagnostics());
                            });
                }
                baseSourceReport = new SourceAnalysisReport(
                        request.repositoryPath(),
                        baseParsedFiles.size(),
                        baseParsedFiles.size(),
                        0,
                        100.0,
                        baseParsedFiles,
                        baseDiagnostics,
                        java.time.Instant.now(),
                        Collections.emptyList()
                );
            } catch (Exception e) {
                log.warn("Java source parsing encountered errors in run {}: {}", runId, e.getMessage());
                warnings.add("Source parsing limitation: " + e.getMessage());
            }

            // Stage 5: Construct Dependency Graph
            updateStage(runId, AnalysisStage.BUILDING_DEPENDENCY_GRAPH, 50);
            try {
                List<ParsedFileMetadata> parsedFiles = (sourceReport != null && sourceReport.parsedFiles() != null)
                        ? sourceReport.parsedFiles() : Collections.emptyList();
                graph = graphBuilder.buildGraph(parsedFiles);
                graphReport = graph.generateReport();

                // Traverse impact for candidate changed methods
                List<String> changedSymbols = extractChangedSymbols(diffResult, parsedFiles);
                for (String symbol : changedSymbols) {
                    try {
                        ImpactAnalysisResult impact = impactTraversalService.findAffectedCallers(graph, symbol, 10);
                        impactResults.add(impact);
                    } catch (Exception ex) {
                        log.debug("Traversal failed for symbol '{}': {}", symbol, ex.getMessage());
                    }
                }
            } catch (Exception e) {
                log.warn("Dependency graph construction failed in run {}: {}", runId, e.getMessage());
                warnings.add("Dependency graph limitation: " + e.getMessage());
            }

            // Stage 6: REST API Impact Analysis
            updateStage(runId, AnalysisStage.ANALYZING_API_IMPACT, 60);
            try {
                apiReport = apiImpactAnalyzer.analyze(
                        request.repositoryPath(),
                        request.baseRevision(),
                        request.targetRevision(),
                        baseSourceReport != null ? baseSourceReport : sourceReport,
                        sourceReport
                );
            } catch (Exception e) {
                log.warn("API impact analysis failed in run {}: {}", runId, e.getMessage());
                warnings.add("API impact analysis limitation: " + e.getMessage());
            }

            // Stage 7: Database Impact Analysis
            updateStage(runId, AnalysisStage.ANALYZING_DATABASE_IMPACT, 70);
            try {
                dbReport = dbImpactAnalyzer.analyze(
                        request.repositoryPath(),
                        request.baseRevision(),
                        request.targetRevision(),
                        baseSourceReport != null ? baseSourceReport : sourceReport,
                        sourceReport
                );
            } catch (Exception e) {
                log.warn("Database impact analysis failed in run {}: {}", runId, e.getMessage());
                warnings.add("Database impact analysis limitation: " + e.getMessage());
            }

            // Stage 8: Test Selection
            updateStage(runId, AnalysisStage.SELECTING_TESTS, 80);
            try {
                List<String> changedSymbols = extractChangedSymbols(
                        diffResult,
                        sourceReport != null ? sourceReport.parsedFiles() : Collections.emptyList()
                );
                testSelectionReport = testIntelligenceEngine.selectTests(
                        request.repositoryPath(),
                        request.baseRevision(),
                        request.targetRevision(),
                        sourceReport,
                        graph,
                        changedSymbols,
                        diffResult
                );
            } catch (Exception e) {
                log.warn("Test selection failed in run {}: {}", runId, e.getMessage());
                warnings.add("Test selection limitation: " + e.getMessage());
            }

            // Stage 9: Test Execution (if requested and Docker permitted)
            updateStage(runId, AnalysisStage.EXECUTING_TESTS, 90);
            if (request.executeTests() && dockerProperties.isEnabled()) {
                if (testSelectionReport != null && testSelectionReport.selectedTests() != null
                        && !testSelectionReport.selectedTests().isEmpty()) {
                    List<String> testNames = testSelectionReport.selectedTests().stream()
                            .map(t -> (t.testMethod() != null && !t.testMethod().isBlank()) ? t.displayName() : t.testClass())
                            .toList();

                    TestExecutionRequest execRequest = TestExecutionRequest.builder(runId, request.repositoryPath())
                            .revisionSha(request.targetRevision())
                            .selectedTests(testNames)
                            .timeoutSeconds(dockerProperties.getDefaultTimeoutSeconds())
                            .cpuLimit(dockerProperties.getDefaultCpuLimit())
                            .memoryLimit(dockerProperties.getDefaultMemoryLimit())
                            .networkDisabled(dockerProperties.isNetworkDisabled())
                            .dockerImage(dockerProperties.getImage())
                            .build();
                    testExecutionResult = dockerExecutionEngine.executeTests(execRequest);
                }
            } else if (request.executeTests() && !dockerProperties.isEnabled()) {
                log.info("Test execution requested for run {}, but Docker isolation is disabled in this environment.", runId);
                warnings.add("Dynamic test execution was skipped: Docker isolation is disabled in this environment (DOCKER_ENABLED=false).");
            }

            // Stage 10: Production Risk Assessment
            updateStage(runId, AnalysisStage.ASSESSING_RISK, 95);
            RiskReport riskReport = null;
            try {
                riskReport = riskAssessmentEngine.assessRisk(
                        diffResult,
                        impactResults,
                        graphReport,
                        apiReport,
                        dbReport,
                        testSelectionReport,
                        testExecutionResult,
                        null
                );
            } catch (Exception e) {
                log.error("Risk assessment calculation failed in run {}: {}", runId, e.getMessage());
                warnings.add("Risk assessment computation failure: " + e.getMessage());
            }

            // Stage 11: Finalize and Persist
            AnalysisRun completedRun = currentRun.withCompletedReports(
                    warnings,
                    inspectionReport,
                    diffResult,
                    sourceReport,
                    graphReport,
                    apiReport,
                    dbReport,
                    testSelectionReport,
                    testExecutionResult,
                    riskReport
            );
            runRepository.save(completedRun);
            log.info("Analysis pipeline completed successfully for run {}", runId);
            return completedRun;

        } catch (Exception e) {
            log.error("Fatal pipeline failure for run {}: {}", runId, e.getMessage(), e);
            AnalysisRun failedRun = currentRun.withFailure("Pipeline failure: " + e.getMessage());
            runRepository.save(failedRun);
            return failedRun;
        }
    }

    private void updateStage(String runId, AnalysisStage stage, int progress) {
        runRepository.findById(runId).ifPresent(run -> {
            if (run.status() == AnalysisRunStatus.CANCELLED) {
                return;
            }
            AnalysisRun updated = run.withProgress(stage, progress);
            runRepository.save(updated);
        });
    }

    /**
     * Retrieves an analysis run owned by the currently authenticated user (or any run for ROLE_ADMIN).
     * Returns 404 RESOURCE_NOT_FOUND if the run does not exist or belongs to another tenant.
     */
    public AnalysisRun getRunForCurrentUser(String runId) {
        var principalOpt = com.aichangeguard.security.context.SecurityContext.getPrincipal();
        if (principalOpt.isEmpty()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authentication required for this resource");
        }
        AnalysisRun run = runRepository.findById(runId)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "Analysis run not found: " + runId
                ));
        var principal = principalOpt.get();
        if (!principal.isAdmin() && (run.ownerId() == null || !principal.id().equals(run.ownerId()))) {
            throw new ChangeGuardException(
                    ErrorCode.RESOURCE_NOT_FOUND,
                    "Analysis run not found: " + runId
            );
        }
        return run;
    }

    /**
     * Lists analysis runs visible to the currently authenticated user.
     */
    public List<AnalysisRun> listRunsForCurrentUser(String repositoryPath) {
        var principalOpt = com.aichangeguard.security.context.SecurityContext.getPrincipal();
        if (principalOpt.isEmpty()) {
            return List.of();
        }
        List<AnalysisRun> runs = (repositoryPath != null && !repositoryPath.isBlank())
                ? runRepository.findByRepository(repositoryPath)
                : runRepository.findAll();

        var principal = principalOpt.get();
        if (principal.isAdmin()) {
            return runs;
        }
        return runs.stream()
                .filter(run -> run.ownerId() != null && principal.id().equals(run.ownerId()))
                .toList();
    }

    /**
     * Cancels an active or pending analysis run owned by the caller.
     */
    public AnalysisRun cancelAnalysis(String runId) {
        AnalysisRun run = getRunForCurrentUser(runId);

        if (run.status() == AnalysisRunStatus.COMPLETED || run.status() == AnalysisRunStatus.FAILED || run.status() == AnalysisRunStatus.CANCELLED) {
            return run;
        }

        AnalysisRun cancelled = run.withCancelled();
        runRepository.save(cancelled);
        log.info("Analysis run {} was cancelled by user request", runId);
        return cancelled;
    }

    /**
     * Reconstructs or extracts the dependency graph representation for a run owned by the caller.
     */
    public com.aichangeguard.orchestration.model.DependencyGraphDto getGraphForRun(String runId, boolean changedOnly) {
        AnalysisRun run = getRunForCurrentUser(runId);

        List<com.aichangeguard.orchestration.model.GraphNodeDto> nodeDtos = new ArrayList<>();
        List<com.aichangeguard.orchestration.model.GraphEdgeDto> edgeDtos = new ArrayList<>();
        List<com.aichangeguard.orchestration.model.UnresolvedInvocationDto> unresolvedDtos = new ArrayList<>();

        if (run.sourceReport() != null && run.sourceReport().parsedFiles() != null && !run.sourceReport().parsedFiles().isEmpty()) {
            com.aichangeguard.dependency.model.DependencyGraph graph = graphBuilder.buildGraph(run.sourceReport().parsedFiles());

            Set<String> targetNodeIds = new HashSet<>();
            if (changedOnly && run.diffResult() != null) {
                List<String> changed = extractChangedSymbols(run.diffResult(), run.sourceReport().parsedFiles());
                targetNodeIds.addAll(changed);
                // Also add direct 1-hop callers
                for (String sym : changed) {
                    for (var edge : graph.getIncomingEdges(sym)) {
                        targetNodeIds.add(edge.sourceNodeId());
                    }
                    for (var edge : graph.getOutgoingEdges(sym)) {
                        targetNodeIds.add(edge.targetNodeId());
                    }
                }
            }

            for (var node : graph.getNodes().values()) {
                if (changedOnly && !targetNodeIds.isEmpty() && !targetNodeIds.contains(node.id())) {
                    continue;
                }
                nodeDtos.add(new com.aichangeguard.orchestration.model.GraphNodeDto(
                        node.id(),
                        node.kind() != null ? node.kind().name() : "UNKNOWN",
                        node.qualifiedName(),
                        node.simpleName(),
                        node.parentTypeId(),
                        node.sourceRange(),
                        node.metadata()
                ));

                for (var edge : graph.getOutgoingEdges(node.id())) {
                    if (changedOnly && !targetNodeIds.isEmpty() && !targetNodeIds.contains(edge.targetNodeId())) {
                        continue;
                    }
                    edgeDtos.add(new com.aichangeguard.orchestration.model.GraphEdgeDto(
                            edge.sourceNodeId(),
                            edge.targetNodeId(),
                            edge.type() != null ? edge.type().name() : "CALLS",
                            edge.resolutionStatus() != null ? edge.resolutionStatus().name() : "RESOLVED",
                            edge.evidence(),
                            edge.callSite()
                    ));
                }
            }

            for (var inv : graph.getUnresolvedInvocations()) {
                if (changedOnly && !targetNodeIds.isEmpty() && !targetNodeIds.contains(inv.callerMethodId())) {
                    continue;
                }
                unresolvedDtos.add(new com.aichangeguard.orchestration.model.UnresolvedInvocationDto(
                        inv.callerMethodId(),
                        inv.invokedName(),
                        inv.invokedScope(),
                        inv.reason(),
                        inv.callSite()
                ));
            }
        }

        return new com.aichangeguard.orchestration.model.DependencyGraphDto(
                runId,
                nodeDtos,
                edgeDtos,
                run.graphReport(),
                unresolvedDtos
        );
    }

    /**
     * Returns detailed stage-by-stage progression breakdown for an analysis run.
     */
    public List<com.aichangeguard.orchestration.model.AnalysisStageDetailDto> getStagesForRun(String runId) {
        AnalysisRun run = getRunForCurrentUser(runId);

        AnalysisStage[] orderedStages = {
                AnalysisStage.INITIALIZING,
                AnalysisStage.INSPECTING_REPOSITORY,
                AnalysisStage.ANALYZING_DIFF,
                AnalysisStage.PARSING_SOURCES,
                AnalysisStage.BUILDING_DEPENDENCY_GRAPH,
                AnalysisStage.ANALYZING_API_IMPACT,
                AnalysisStage.ANALYZING_DATABASE_IMPACT,
                AnalysisStage.SELECTING_TESTS,
                AnalysisStage.EXECUTING_TESTS,
                AnalysisStage.ASSESSING_RISK,
                AnalysisStage.COMPLETED
        };

        List<com.aichangeguard.orchestration.model.AnalysisStageDetailDto> details = new ArrayList<>();
        int currentOrdinal = run.stage().ordinal();

        for (AnalysisStage st : orderedStages) {
            String status;
            int pct;
            if (run.status() == AnalysisRunStatus.COMPLETED) {
                status = "COMPLETED";
                pct = 100;
            } else if (run.status() == AnalysisRunStatus.FAILED || run.status() == AnalysisRunStatus.CANCELLED) {
                if (st == run.stage()) {
                    status = run.status().name();
                    pct = run.progressPercent();
                } else if (st.ordinal() < currentOrdinal) {
                    status = "COMPLETED";
                    pct = 100;
                } else {
                    status = "SKIPPED";
                    pct = 0;
                }
            } else { // PENDING or RUNNING
                if (st == run.stage()) {
                    status = "RUNNING";
                    pct = run.progressPercent();
                } else if (st.ordinal() < currentOrdinal) {
                    status = "COMPLETED";
                    pct = 100;
                } else {
                    status = "PENDING";
                    pct = 0;
                }
            }

            details.add(new com.aichangeguard.orchestration.model.AnalysisStageDetailDto(
                    st,
                    st.name(),
                    status,
                    pct,
                    getStageDescription(st),
                    run.startedAt(),
                    st == AnalysisStage.COMPLETED ? run.completedAt() : null,
                    null
            ));
        }

        return details;
    }

    private String getStageDescription(AnalysisStage stage) {
        return switch (stage) {
            case INITIALIZING -> "Validating input parameters and repository paths";
            case INSPECTING_REPOSITORY -> "Scanning project layout, Maven POM, and Java source files";
            case ANALYZING_DIFF -> "Computing Git diff and identifying changed symbols and hunks";
            case PARSING_SOURCES -> "Deterministic AST parsing of changed Java classes";
            case BUILDING_DEPENDENCY_GRAPH -> "Building caller/callee directed dependency graph";
            case ANALYZING_API_IMPACT -> "Detecting REST API endpoint contract modifications";
            case ANALYZING_DATABASE_IMPACT -> "Detecting JPA entity, column, and Flyway migration changes";
            case SELECTING_TESTS -> "Selecting impacted tests using graph reachability";
            case EXECUTING_TESTS -> "Running selected tests in isolated Docker container";
            case ASSESSING_RISK -> "Synthesizing evidence and computing risk scores";
            case COMPLETED -> "Analysis pipeline complete";
            case FAILED -> "Analysis pipeline encountered an error";
        };
    }

    private List<String> discoverJavaFiles(Path repoPath, RepositoryInspectionReport inspection, DiffAnalysisResult diff) {
        Set<String> files = new HashSet<>();

        // 1. Files from Git Diff
        if (diff != null && diff.changedFiles() != null) {
            for (ChangedFileEntry entry : diff.changedFiles()) {
                if (entry.isJavaFile() && entry.effectivePath() != null) {
                    files.add(entry.effectivePath().replace('\\', '/'));
                }
            }
        }

        // 2. Discover all .java files under repository source directories
        if (Files.isDirectory(repoPath)) {
            try (Stream<Path> walk = Files.walk(repoPath, 15)) {
                walk.filter(Files::isRegularFile)
                        .filter(p -> p.getFileName().toString().endsWith(".java"))
                        .filter(p -> !p.toString().contains("target") && !p.toString().contains(".git"))
                        .map(p -> repoPath.relativize(p).toString().replace('\\', '/'))
                        .forEach(files::add);
            } catch (IOException e) {
                log.debug("Directory walk failed: {}", e.getMessage());
            }
        }

        return new ArrayList<>(files);
    }

    private List<String> extractChangedSymbols(DiffAnalysisResult diff, List<ParsedFileMetadata> files) {
        Set<String> symbols = new HashSet<>();
        if (diff != null && diff.changedFiles() != null) {
            for (ChangedFileEntry file : diff.changedFiles()) {
                if (file.candidateMethods() != null) {
                    file.candidateMethods().forEach(m -> symbols.add(m.candidateName()));
                }
            }
        }

        // Fallback: collect declared method IDs from parsed files
        if (symbols.isEmpty() && files != null) {
            for (ParsedFileMetadata file : files) {
                file.types().forEach(t -> t.methods().forEach(m -> symbols.add(m.symbolId())));
            }
        }
        return new ArrayList<>(symbols);
    }
}

