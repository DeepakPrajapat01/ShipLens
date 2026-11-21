package com.aichangeguard.orchestration.api;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.orchestration.model.AnalysisFindingsDto;
import com.aichangeguard.orchestration.model.AnalysisRequest;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.model.AnalysisRunSummary;
import com.aichangeguard.orchestration.model.AnalysisStageDetailDto;
import com.aichangeguard.orchestration.model.DependencyGraphDto;
import com.aichangeguard.orchestration.model.SelectedTestDto;
import com.aichangeguard.orchestration.model.TestExecutionDetailDto;
import com.aichangeguard.orchestration.model.TestIntelligenceDto;
import com.aichangeguard.orchestration.model.TestSelectionSummaryDto;
import com.aichangeguard.orchestration.model.UnifiedAnalysisReport;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
import com.aichangeguard.orchestration.service.AnalysisOrchestrationEngine;
import com.aichangeguard.risk.model.EvidenceConfidence;
import com.aichangeguard.risk.model.NormalizedRiskFinding;
import com.aichangeguard.risk.model.RiskCategory;
import com.aichangeguard.risk.model.RiskSeverity;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * REST API for submitting analysis requests, checking run status, querying history,
 * cancelling runs, retrieving dependency graphs, findings, stages, and test intelligence.
 */
@RestController
@RequestMapping("/api/v1/analysis")
public class AnalysisController {

    private final AnalysisOrchestrationEngine orchestrationEngine;
    private final AnalysisRunRepository runRepository;

    public AnalysisController(
            AnalysisOrchestrationEngine orchestrationEngine,
            AnalysisRunRepository runRepository
    ) {
        this.orchestrationEngine = orchestrationEngine;
        this.runRepository = runRepository;
    }

    /**
     * Submits a code change for end-to-end ChangeGuard analysis.
     * Returns HTTP 202 ACCEPTED with the created or reused run representation immediately.
     */
    @PostMapping(consumes = "application/json", produces = "application/json")
    public ResponseEntity<AnalysisRun> submitAnalysis(@Valid @RequestBody AnalysisRequest request) {
        AnalysisRun run = orchestrationEngine.submitAnalysis(request);
        URI location = URI.create("/api/v1/analysis/" + run.runId());
        return ResponseEntity.status(HttpStatus.ACCEPTED).location(location).body(run);
    }

    /**
     * Cancels an active or pending analysis run.
     */
    @PostMapping("/{runId}/cancel")
    public ResponseEntity<AnalysisRun> cancelRun(@PathVariable String runId) {
        return ResponseEntity.ok(orchestrationEngine.cancelAnalysis(runId));
    }

    /**
     * Retrieves the lifecycle status, stage progress, and intermediate results of an analysis run.
     */
    @GetMapping("/{runId}")
    public ResponseEntity<AnalysisRun> getRun(@PathVariable String runId) {
        return runRepository.findById(runId)
                .map(ResponseEntity::ok)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "Analysis run not found: " + runId
                ));
    }

    /**
     * Retrieves stage-by-stage progression breakdown for an analysis run.
     */
    @GetMapping("/{runId}/stages")
    public ResponseEntity<List<AnalysisStageDetailDto>> getStages(@PathVariable String runId) {
        return ResponseEntity.ok(orchestrationEngine.getStagesForRun(runId));
    }

    /**
     * Retrieves the unified, explainable production risk report for a completed or evaluated run.
     */
    @GetMapping("/{runId}/report")
    public ResponseEntity<UnifiedAnalysisReport> getReport(@PathVariable String runId) {
        AnalysisRun run = runRepository.findById(runId)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "Analysis run not found: " + runId
                ));

        return ResponseEntity.ok(UnifiedAnalysisReport.from(run));
    }

    /**
     * Retrieves filtered risk findings for an analysis run.
     */
    @GetMapping("/{runId}/findings")
    public ResponseEntity<AnalysisFindingsDto> getFindings(
            @PathVariable String runId,
            @RequestParam(required = false) RiskCategory category,
            @RequestParam(required = false) RiskSeverity severity,
            @RequestParam(required = false) EvidenceConfidence confidence,
            @RequestParam(required = false) String search
    ) {
        AnalysisRun run = runRepository.findById(runId)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "Analysis run not found: " + runId
                ));

        List<NormalizedRiskFinding> allFindings = (run.riskReport() != null && run.riskReport().findings() != null)
                ? run.riskReport().findings()
                : Collections.emptyList();

        List<NormalizedRiskFinding> filtered = allFindings.stream()
                .filter(f -> category == null || f.category() == category)
                .filter(f -> severity == null || f.severity() == severity)
                .filter(f -> confidence == null || f.confidence() == confidence)
                .filter(f -> {
                    if (search == null || search.isBlank()) return true;
                    String q = search.trim().toLowerCase();
                    return (f.title() != null && f.title().toLowerCase().contains(q))
                            || (f.description() != null && f.description().toLowerCase().contains(q))
                            || (f.sourceFile() != null && f.sourceFile().toLowerCase().contains(q));
                })
                .toList();

        Map<String, Integer> severityCounts = new LinkedHashMap<>();
        for (RiskSeverity s : RiskSeverity.values()) {
            severityCounts.put(s.name(), (int) allFindings.stream().filter(f -> f.severity() == s).count());
        }

        Map<String, Integer> categoryCounts = new LinkedHashMap<>();
        for (RiskCategory c : RiskCategory.values()) {
            categoryCounts.put(c.name(), (int) allFindings.stream().filter(f -> f.category() == c).count());
        }

        return ResponseEntity.ok(new AnalysisFindingsDto(
                runId,
                filtered.size(),
                severityCounts,
                categoryCounts,
                filtered
        ));
    }

    /**
     * Retrieves the serialized dependency graph for an analysis run.
     */
    @GetMapping("/{runId}/graph")
    public ResponseEntity<DependencyGraphDto> getGraph(
            @PathVariable String runId,
            @RequestParam(defaultValue = "false") boolean changedOnly
    ) {
        return ResponseEntity.ok(orchestrationEngine.getGraphForRun(runId, changedOnly));
    }

    /**
     * Retrieves test intelligence, candidate selection rationales, and execution results.
     */
    @GetMapping("/{runId}/tests")
    public ResponseEntity<TestIntelligenceDto> getTests(@PathVariable String runId) {
        AnalysisRun run = runRepository.findById(runId)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "Analysis run not found: " + runId
                ));

        TestSelectionSummaryDto summary;
        List<SelectedTestDto> selectedDtos = new ArrayList<>();
        List<TestExecutionDetailDto> execDtos = new ArrayList<>();
        String rawOutput = null;

        if (run.testSelectionReport() != null) {
            var report = run.testSelectionReport();
            int executed = run.testExecutionResult() != null ? run.testExecutionResult().totalTests() : 0;
            int passed = run.testExecutionResult() != null ? run.testExecutionResult().passedCount() : 0;
            int failed = run.testExecutionResult() != null ? (run.testExecutionResult().failedCount() + run.testExecutionResult().errorCount()) : 0;
            int skipped = run.testExecutionResult() != null ? run.testExecutionResult().skippedCount() : 0;

            summary = new TestSelectionSummaryDto(
                    report.totalDiscoveredTests(),
                    report.selectedCount(),
                    executed,
                    passed,
                    failed,
                    skipped,
                    report.isFallbackTriggered(),
                    report.fallbackReason() != null ? report.fallbackReason().name() : null
            );

            if (report.selectedTests() != null) {
                for (var st : report.selectedTests()) {
                    selectedDtos.add(new SelectedTestDto(
                            st.testClass(),
                            st.testMethod(),
                            st.displayName(),
                            st.reasonType() != null ? st.reasonType().name() : "DIRECT_DIFF",
                            st.confidence() != null ? st.confidence().name() : "CONFIRMED",
                            st.selectionReason()
                    ));
                }
            }
        } else {
            summary = new TestSelectionSummaryDto(0, 0, 0, 0, 0, 0, false, null);
        }

        if (run.testExecutionResult() != null) {
            rawOutput = run.testExecutionResult().stdoutLog();
            if (run.testExecutionResult().failureDetails() != null) {
                for (String failure : run.testExecutionResult().failureDetails()) {
                    execDtos.add(new TestExecutionDetailDto(
                            "TestExecution",
                            "failure",
                            "FAILED",
                            run.testExecutionResult().durationMs(),
                            failure,
                            null
                    ));
                }
            }
        }

        return ResponseEntity.ok(new TestIntelligenceDto(
                runId,
                summary,
                selectedDtos,
                execDtos,
                rawOutput
        ));
    }

    /**
     * Lists historical analysis runs, optionally filtered by repository path.
     */
    @GetMapping(produces = "application/json")
    public ResponseEntity<List<AnalysisRunSummary>> listRuns(
            @RequestParam(required = false) String repositoryPath
    ) {
        List<AnalysisRun> runs = (repositoryPath != null && !repositoryPath.isBlank())
                ? runRepository.findByRepository(repositoryPath)
                : runRepository.findAll();

        List<AnalysisRunSummary> summaries = runs.stream()
                .map(AnalysisRunSummary::from)
                .toList();

        return ResponseEntity.ok(summaries);
    }
}
