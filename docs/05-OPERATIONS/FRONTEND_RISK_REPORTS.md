# AI ChangeGuard — Risk Reports & Evidence Visualization

## Overview

The **Risk Reports & Evidence Visualization** interface provides an evidence-based, explainable assessment of code changes before production deployment. Rather than providing generic risk summaries, AI ChangeGuard surfaces traceable evidence linking risk scores directly to modified AST symbols, call graph propagation paths, breaking REST endpoint changes, Flyway database schema modifications, and containerized test execution outcomes.

---

## Route & Navigation

- **Path:** `/risk-analysis?runId={runId}`
- **Fallback Directory:** When accessed without `runId` (`/risk-analysis`), the page displays an interactive directory of historical and completed analysis runs with their respective risk levels, overall scores, and quick navigation links.
- **Cross-page Navigation:**
  - Linked from **Analysis Pipeline Progress** (`/analysis/[id]`) via "View Risk Report" when a run is completed.
  - Linked from **Pull Request Details** (`/pull-requests/[id]`) under Associated Analysis Runs.
  - Accessible directly from the main sidebar under **Analysis Reports**.

---

## Backend API Integration

All risk report views rely strictly on verified Spring Boot backend REST endpoints:

| Endpoint | Method | Response Contract | Description |
|---|---|---|---|
| `/api/v1/analysis/{runId}/report` | `GET` | `UnifiedAnalysisReport` | Unified deliverable containing overall score, risk classification, file diff metrics, findings, recommendations, limitations, and safety disclaimer. |
| `/api/v1/analysis/{runId}/findings` | `GET` | `AnalysisFindingsDto` | Filtered list of normalized risk findings with category and severity distribution metrics. |
| `/api/v1/analysis/{runId}/graph` | `GET` | `DependencyGraphDto` | Complete AST dependency graph containing nodes, edges, resolved calls, cycles, and unresolved dynamic invocations. |
| `/api/v1/analysis/{runId}/tests` | `GET` | `TestIntelligenceDto` | Test candidate selection summary, selection rationales, confidence levels, and isolated container execution results. |
| `/api/v1/analysis` | `GET` | `List<AnalysisRunSummary>` | Listing of historical runs used for the report selection directory. |

---

## Key Features & User Experience

### 1. Production Guardrail Verdict & Score Gauge
- **Risk Level Classification:**
  - `HIGH`: Red banner (`risk-high`), flame icon, "Deployment Block Recommended". Triggered when overall score $\ge 50$ or critical breaking findings exist.
  - `MODERATE`: Amber banner (`risk-moderate`), warning icon, "Caution: Peer Review Required". Triggered when score $\ge 25$.
  - `LOW`: Emerald banner (`risk-low`), check icon, "Safe to Deploy".
  - `INDETERMINATE`: Slate banner (`risk-indeterminate`), info icon, indicating unverified dynamic boundaries or missing tests.
- **Explainable Overall Score:** Numeric score ($0 - 100$) calibrated against the block threshold ($50$).
- **Safety Disclaimer:** Prominently displays ChangeGuard's core principle: *"AI ChangeGuard findings are evidence-based heuristics and static AST call-graph traversals. Missing evidence does not prove absence of production risk."*

### 2. Diff Footprint & Pipeline Metrics
- **Diff Footprint:** Total files changed, lines added ($+$), and lines deleted ($-$).
- **Test Candidate Selection:** Number of tests selected by AST diff analysis, and whether isolated container execution passed or failed.
- **Normalized Findings Count:** Deduplicated findings categorized by severity.
- **Remediations Count:** Actionable recommendations categorized by priority.

### 3. Traceable Evidence Findings Explorer
- **Interactive Filtering:** Filter findings by keyword search (title, description, file, fingerprint), category, severity, and deterministic-only flag.
- **Finding Cards:**
  - Finding title, description, and score contribution ($+X\text{ pts}$).
  - Categorization badge (`API_COMPATIBILITY`, `DATABASE_IMPACT`, `DEPENDENCY_IMPACT`, `TEST_FAILURE`, `SECURITY`, `CODE_CHANGE_COMPLEXITY`, `ANALYSIS_UNCERTAINTY`).
  - Severity badge (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO`).
  - Determinism indicator: `Deterministic AST` (fact-based from AST or container test) vs `Heuristic Inference`.
  - Confidence classification: `HIGH`, `MEDIUM`, `LOW`.
  - Merged duplicate occurrence count (`xN merged`).
- **Expandable Evidence Drawer:**
  - Exact source file path and line position (`file:L{line}`).
  - Base revision value vs. Target revision value side-by-side diff.
  - Raw evidence reference (SQL snippet, AST call site, exception stack trace).
  - One-click copy for finding fingerprint hashes.

### 4. Code Impact & Blast Radius
- **Graph Metrics:** Total nodes (classes and methods), resolved call edges, unresolved invocations, and circular call cycles detected.
- **Unresolved Dynamic Invocations:** Dedicated audit table detailing reflection calls, dynamic RPCs, and framework dispatch boundaries that static analysis could not deterministically resolve.
- **Blast Radius Findings:** Propagated caller blast radius and complexity warnings.

### 5. API Backward Compatibility Guardrails
- Inspects Spring Web controller annotations (`@GetMapping`, `@PostMapping`, `@RequestParam`, `@PathVariable`, `@RequestBody`).
- Detects tightened parameter constraints (e.g. `@NotNull` added without default), changed HTTP methods, removed endpoints, and modified payload structures.
- Provides a clean verified state when no compatibility regressions are found.

### 6. Database Schema & Migration Guardrails
- Inspects Flyway SQL migration scripts and JPA entity mappings.
- Flags non-nullable column additions without default clauses, destructive table/column drops, and lock-inducing DDL.
- Clear empty state when no destructive schema operations are detected.

### 7. Test Intelligence & Containerized Verification
- **Discovery vs Selection:** Total discovered JUnit 5 tests vs. AST-selected candidate tests.
- **Selection Rationales:** Shows why each test was chosen (e.g., direct diff modification, transitive caller of changed method) and selection confidence.
- **Isolated Docker Execution:** Displays pass/fail status, test duration ($ms$), failure messages, and stack traces executed inside isolated containers without host execution.

### 8. Actionable Recommendations
- Prioritized remediation steps (`BLOCKING`, `HIGH`, `MEDIUM`, `LOW`).
- Clear rationale for each remediation.
- Affected targets list (classes, endpoints, SQL tables).

### 9. Explicit Audit Limitations & Boundary Disclosures
- Prevents false confidence by recording all unresolved module boundaries, unanalyzed Spring Cloud RPC calls, and external microservice dependencies.
- Displays analysis engine warnings recorded during pipeline execution.

### 10. Operational Tools
- **Export JSON:** One-click client-side download of the complete `UnifiedAnalysisReport` payload for archiving or CI/CD auditing.
- **Active Run Polling Notice:** If accessed while the analysis run is `RUNNING` or `PENDING`, alerts the user and provides a link to the real-time stage execution monitor.


---
## Implementation Status (Phase 21A)

| Feature | Backend Support | Frontend Implemented | Status |
|---|---|---|---|
| Risk level badge & verdict banner | ✅ (UnifiedAnalysisReport.riskLevel) | ✅ (riskLevelBadge, getVerdict) | Implemented |
| Diff footprint metrics (files/lines) | ✅ (UnifiedAnalysisReport) | ✅ (display in header) | Implemented |
| Findings explorer with filters, categories, severity, determinism, confidence | ✅ (AnalysisFindingsDto) | ✅ (filter UI, badges, expand drawer) | Implemented |
| Evidence drawer with source location, values, raw reference, copy fingerprint | ✅ (NormalizedRiskFinding) | ✅ (expandable card) | Implemented |
| Code impact & blast radius graph metrics | ✅ (DependencyGraphDto) | ✅ (graph summary section) | Implemented |
| Unresolved dynamic invocations table | ✅ (DependencyGraphDto.unresolvedInvocations) | ✅ (table in Code Impact tab) | Implemented |
| API compatibility findings | ✅ (NormalizedRiskFinding.category) | ✅ (API Compatibility tab) | Implemented |
| Database migration findings | ✅ (NormalizedRiskFinding.category) | ✅ (Database Impact tab) | Implemented |
| Test intelligence summary & execution results | ✅ (TestIntelligenceDto) | ✅ (Test Intelligence tab) | Implemented |
| Actionable recommendations with priority badges | ✅ (UnifiedAnalysisReport.recommendations) | ✅ (Recommendations tab) | Implemented |
| Limitations & engine warnings display | ✅ (UnifiedAnalysisReport.limitations) | ✅ (Limitations tab) | Implemented |
| JSON export of full report | ✅ (UnifiedAnalysisReport) | ✅ (Export button) | Implemented |
| Run selection directory when `runId` missing | ✅ (listAnalysisRuns) | ✅ (directory view) | Implemented |
| Loading, empty, error states | ✅ (API returns) | ✅ (skeletons, messages) | Implemented |

**Validation Results**:
- `npm run typecheck` – passed with no errors.
- `npm run lint` – no warnings or errors.
- `npm run build` – production build succeeded.
- All TypeScript types align with backend contracts defined in `ApiClient` wrappers.

**Remaining Backend Dependencies**:
- None identified for the scoped features. All required endpoints are present and documented in `FRONTEND_API_REFERENCE.md`.

**Next Steps**:
- No further frontend work required for Phase 21A.
- Monitor for any future backend contract changes and update the UI accordingly.
