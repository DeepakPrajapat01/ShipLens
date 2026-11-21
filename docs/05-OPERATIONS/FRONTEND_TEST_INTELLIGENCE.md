# AI ChangeGuard — Test Intelligence UI

## Overview

The **Test Intelligence** interface provides an evidence-based, explainable view of JUnit 5 test discovery, AST-driven candidate selection, selection rationales, and containerized Docker execution outcomes. Rather than executing full test suites indiscriminately or claiming exhaustive test coverage, AI ChangeGuard correlates changed AST symbols with test references and exposes explicit execution results, failure stack traces, and raw stdout/stderr logs.

---

## Route & Navigation

- **Path:** `/test-intelligence?runId={runId}`
- **Directory Fallback:** When accessed without `runId` (`/test-intelligence`), displays an interactive directory of all completed analysis runs with risk classifications, scores, commit revisions, and direct links to test intelligence.
- **Cross-page Navigation Links:**
  - **Risk Reports (`/risk-analysis?runId={runId}`):** Directly linked from Tab 5 ("Dedicated Test Intelligence Explorer" button) and from the header.
  - **Analysis Run Details (`/analysis/[id]`):** Footer navigation includes "Test Intelligence" alongside Dependency Graph and Risk Findings.
  - **Dependency Graph (`/dependency-graph?runId={runId}`):** Quick link in the header.
  - **Platform Sidebar:** Direct navigation item under "Platform" / "Pipeline".

---

## Backend API Endpoints & DTO Contracts

The Test Intelligence UI integrates directly with verified Spring Boot backend REST endpoints without inventing any new contracts:

| Endpoint | Method | Response Contract | Description |
|---|---|---|---|
| `/api/v1/analysis/{runId}/tests` | `GET` | `TestIntelligenceDto` | Retrieves discovery counts, candidate selection rationales, Docker execution outcomes, and raw container stdout/stderr. |
| `/api/v1/analysis/{runId}` | `GET` | `AnalysisRun` | Retrieves run metadata (repository, commit revisions, overall score, risk level). |
| `/api/v1/analysis` | `GET` | `List<AnalysisRunSummary>` | Historical runs listing for the directory fallback view. |

### TypeScript Data Models

```typescript
export interface TestSelectionSummaryDto {
  totalDiscovered: number;
  totalSelected: number;
  totalExecuted: number;
  passedCount: number;
  failedCount: number;
  skippedCount: number;
  fallbackTriggered: boolean;
  fallbackReason?: string | null;
}

export interface SelectedTestDto {
  testClass: string;
  testMethod: string;
  displayName: string;
  selectionReason: string;
  confidence: string;
  rationale?: string | null;
}

export interface TestExecutionDetailDto {
  testClass: string;
  testMethod: string;
  status: string; // PASSED, FAILED, SKIPPED, NOT_EXECUTED, RUNNING
  durationMs: number;
  failureMessage?: string | null;
  failureStackTrace?: string | null;
}

export interface TestIntelligenceDto {
  runId: string;
  summary: TestSelectionSummaryDto;
  selectedTests: SelectedTestDto[];
  executions: TestExecutionDetailDto[];
  executionLogs?: string | null;
}
```

---

## Key Features & Visual Components

### 1. Metric Summary Overview
Displays live metrics returned by the backend:
- **Discovered Tests (`totalDiscovered`):** Count of JUnit 5 test methods statically discovered across parsed test source roots (`@Test`, `@ParameterizedTest`, `@RepeatedTest`, `@TestFactory`, Spring test annotations).
- **Selected by Diff (`totalSelected`):** Number of candidate tests selected via AST diff correlation and reverse dependency traversal.
- **Container Executed (`totalExecuted`):** Tests executed inside isolated Docker worker containers.
- **Passed Tests (`passedCount`):** Green badge / metric for clean executions.
- **Failed Tests (`failedCount`):** Rose badge / metric for detected regressions.
- **Success Rate (%):** Computed as `Math.round((passed / executed) * 100)%` when execution data is available.

### 2. Conservative Fallback Policy Disclosure
When static dependency evidence or AST parsing is insufficient (`fallbackTriggered: true`), a prominent purple banner alerts the user:
- Displays `fallbackReason` (e.g. `INCOMPLETE_GRAPH`, `ZERO_MATCHES`, `BUILD_CONFIGURATION_CHANGED`).
- Explains that AI ChangeGuard broadened test selection conservatively to ensure safety rather than assuming untested code was safe.

### 3. Docker Sandbox Execution Boundary
Prominently indicates that all test executions ran inside isolated Docker containers with read-only repository mounts and memory caps, ensuring no untrusted repository code ran on the host system (`docs/04-INTEGRATIONS/DOCKER_EXECUTION.md`).

### 4. Search & Multi-dimensional Filtering
- **Keyword Search:** Filters by test class, method name, display name, or selection rationale.
- **Filter by Selection Reason:**
  - `DIRECT_METHOD_CALL`: Direct method invocation of modified production symbol.
  - `TRANSITIVE_DEPENDENCY`: Transitive caller chain traversal.
  - `DIRECT_CLASS_REFERENCE`: Class-level instantiation, injection, or reference.
  - `INHERITANCE_HIERARCHY`: Subclass or interface implementation.
  - `CHANGED_TEST_FILE`: Test source itself was added or modified.
  - `BUILD_CONFIGURATION_CHANGED`: Build configuration change (e.g., `pom.xml`).
  - `FALLBACK_INCOMPLETE_GRAPH` / `FALLBACK_ZERO_MATCHES`: Conservative fallback.
- **Filter by Confidence:** `HIGH` / `CONFIRMED`, `MEDIUM`, `LOW`, `FALLBACK`.
- **Filter by Execution Status:** `PASSED`, `FAILED`, `SKIPPED`, `NOT_EXECUTED`.
- **Reset Filters:** One-click reset to restore all selected tests.

### 5. Expandable Test Details Panel
For each candidate test, users can expand a detailed inspection drawer:
- **Copyable Target Identifier:** Full `TestClass#testMethod` string with one-click clipboard copy.
- **Duration:** Execution time in milliseconds (`${durationMs}ms`).
- **Selection Attribution:** Detailed reason type, confidence level, and explainable rationale string from the backend.
- **Failure Message & Stack Trace:** Formatted in syntax-highlighted code blocks with dedicated "Copy Trace" buttons.

### 6. Container Execution Output (Stdout/Stderr)
Displays raw terminal execution logs from the isolated container worker with:
- One-click "Copy Raw Logs" button.
- Scrollable terminal view with max-height cap to prevent UI performance degradation on large log outputs.
- Sensitive environment variables and secrets sanitized per `AGENTS.md`.

---

## Files Created & Modified

| File | Status | Description |
|---|---|---|
| `frontend/src/app/test-intelligence/page.tsx` | Created | Complete dedicated Test Intelligence interface with directory fallback, metrics, filters, test list, details drawer, and raw logs. |
| `frontend/src/middleware.ts` | Modified | Added `/test-intelligence/:path*` to protected routes matcher. |
| `frontend/src/components/layout/sidebar.tsx` | Modified | Added Test Intelligence navigation item under Platform with `FlaskConical` icon. |
| `frontend/src/components/layout/header.tsx` | Modified | Added route title mapping for `/test-intelligence`. |
| `frontend/src/app/analysis/[id]/page.tsx` | Modified | Added "Test Intelligence" navigation button in run details footer. |
| `frontend/src/app/risk-analysis/page.tsx` | Modified | Added "Dedicated Test Intelligence Explorer" link in Tab 5 header. |
| `docs/05-OPERATIONS/FRONTEND_TEST_INTELLIGENCE.md` | Created | Operational and architectural documentation for Test Intelligence. |

---

## Verification & Validation Results

- **TypeScript Typecheck:**
  ```
  cd frontend; npm run typecheck
  > tsc --noEmit
  Exit code: 0 (0 errors)
  ```
- **ESLint:**
  ```
  cd frontend; npm run lint
  > next lint
  ✔ No ESLint warnings or errors
  Exit code: 0
  ```
- **Production Build:**
  ```
  cd frontend; npm run build
  > next build
  ✓ Compiled successfully
  ✓ Generating static pages (15/15)
  Route: /test-intelligence (8.14 kB, 115 kB First Load JS)
  Exit code: 0
  ```

---

## Limitations & Boundaries

1. **Discovery Scope:** Static test discovery is tuned for Maven repositories utilizing JUnit 5 annotations (`@Test`, `@ParameterizedTest`, etc.). Other test runners or dynamic suite runners are reported under fallback boundaries.
2. **Read-Only / No Backend Mutation:** The interface is strictly consumer-facing and does not mutate backend state or re-execute tests from the frontend.

