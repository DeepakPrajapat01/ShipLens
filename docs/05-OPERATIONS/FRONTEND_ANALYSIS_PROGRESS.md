# AI ChangeGuard — Analysis Progress & Live Reporting (Phase 20)

## 1. Executive Summary

Phase 20 implements the complete Analysis Progress and Live Reporting experience in the AI ChangeGuard frontend. It enables engineers and security reviewers to observe pipeline executions across all 11 discrete AST, static call graph, REST API impact, database schema migration, containerized test selection, and multi-factor risk assessment stages.

The implementation relies strictly on verified backend Spring Boot REST endpoints (`/api/v1/analysis`), implements controlled non-blocking polling, includes accessible stage-by-stage pipeline visualization, handles cancellation and failure diagnostics, and links runs directly to pull requests and risk reports.

---

## 2. Implemented Pages & Architecture

### 2.1 Analysis Runs Directory (`/analysis`)
- **Route**: `frontend/src/app/analysis/page.tsx`
- **Features**:
  - Live query to `GET /api/v1/analysis` returning `List<AnalysisRunSummary>`.
  - Automatic cross-correlation with pull requests via `GET /api/v1/pull-requests` to display PR badge (`PR #12`) and links.
  - Status filters: `ALL`, `RUNNING`, `COMPLETED`, `FAILED`, `CANCELLED`.
  - Client-side search across Run ID, repository path, Git base/target commit SHAs, and PR numbers.
  - Active auto-refresh: Automatically polls every 3 seconds when active (`RUNNING` or `PENDING`) runs are present, immediately stopping once all runs reach terminal states.
  - Visual run cards displaying:
    - Run ID and status badge (`COMPLETED`, `RUNNING`, `QUEUED`, `FAILED`, `CANCELLED`).
    - Risk level badge and score (`LOW`, `MODERATE`, `HIGH`).
    - Current active stage label.
    - Repository name with `FolderGit2` icon.
    - Associated Pull Request navigation link (`GitPullRequest`).
    - Git commit revision trajectory (`baseSha → targetSha`).
    - Relative start time and formatted execution duration.
    - Mini execution progress bar during active pipeline runs.
    - Error preview text on failure.
    - "View Progress" action button navigating to `/analysis/[id]`.
  - Empty, loading (animated skeleton cards), and error retry states.

### 2.2 Analysis Run Details & Live Progress (`/analysis/[id]`)
- **Route**: `frontend/src/app/analysis/[id]/page.tsx`
- **Features**:
  - Query to `GET /api/v1/analysis/{runId}` returning `AnalysisRun` and `GET /api/v1/analysis/{runId}/stages` returning `List<AnalysisStageDetailDto>`.
  - Header with run ID, status badge, risk badge, repository name, PR back-link, and relative timestamp.
  - **Live Progress Polling**: Polls every 2.5 seconds when the run is `RUNNING` or `PENDING`. Shows live pulsing badge (`Live Updates (2.5s)`). Stops polling when terminal (`COMPLETED`, `FAILED`, `CANCELLED`) or when unmounted.
  - **Manual Cancellation**: Exposes "Cancel Run" action calling `POST /api/v1/analysis/{runId}/cancel` with user confirmation dialog and dismissible notice banner.
  - **Risk Report Navigation**: When run status is `COMPLETED`, provides direct navigation to `/risk-analysis?runId={runId}`.
  - **Metadata Grid**:
    - Repository filesystem path.
    - Base commit SHA → Target commit SHA.
    - Initiated timestamp (relative and full localized date).
    - Total elapsed duration or final execution time.
  - **Pipeline Stage Breakdown**: Integrates the `PipelineProgress` component.
  - **Diagnostics & Failure Alerts**:
    - Dedicated Failure card displaying the exact failed stage and backend `run.errorMessage`.
    - Warning notes list if backend returns warnings during inspection.

### 2.3 Reusable Pipeline Progress Component
- **Component**: `frontend/src/components/analysis/pipeline-progress.tsx`
- **Features**:
  - Top overall progress header with backend percentage (`run.progressPercent%`) and animated progress bar.
  - Ordered sequential breakdown of all 11 ChangeGuard pipeline stages:
    1. `INITIALIZING` ("Pipeline Initialization")
    2. `INSPECTING_REPOSITORY` ("Repository Inspection")
    3. `ANALYZING_DIFF` ("Git Diff Analysis")
    4. `PARSING_SOURCES` ("Source Code AST Parsing")
    5. `BUILDING_DEPENDENCY_GRAPH` ("Dependency Graph Synthesis")
    6. `ANALYZING_API_IMPACT` ("REST API Surface Impact")
    7. `ANALYZING_DATABASE_IMPACT` ("Database Migration Impact")
    8. `SELECTING_TESTS` ("Test Selection & Ranking")
    9. `EXECUTING_TESTS` ("Isolated Container Tests")
    10. `ASSESSING_RISK` ("Multi-Factor Risk Assessment")
    11. `COMPLETED` ("Analysis Finalization")
  - Stage state indicators:
    - `COMPLETED`: Emerald checkmark (`CheckCircle2`).
    - `RUNNING`: Blue spinning refresh (`RefreshCw animate-spin`) with pulse ring.
    - `FAILED`: Red alert circle (`AlertCircle`).
    - `CANCELLED`: Amber cross (`X`).
    - `SKIPPED`: Dashed minus circle (`MinusCircle`).
    - `PENDING`: Gray clock (`Clock`).
  - Stage duration metric display (`durationMs` formatted in ms, s, or m/s).
  - Stage description explanation.

### 2.4 Cross-Page Navigation & Dashboard Integration
- **Sidebar**: Added "Analysis Runs" (`/analysis`) to `sidebar.tsx` with `Activity` icon.
- **Dashboard Overview** (`/`): Updated header action button to route directly to `/analysis`.
- **Recent Activity Card**: Updated "View All" button on activity widget to route to `/analysis`.
- **Pull Request Details** (`/pull-requests/[id]`): Updated all associated analysis runs to route directly to `/analysis/${run.runId}`.

---

## 3. Verified Backend Endpoints & Real-Time Mechanism

### 3.1 Endpoints Inspected & Integrated
| HTTP Method | Backend Path | Request Body | Response DTO | Purpose |
|-------------|--------------|--------------|--------------|---------|
| `GET` | `/api/v1/analysis` | None | `List<AnalysisRunSummary>` | Lists runs, supports `repositoryPath` filter. |
| `GET` | `/api/v1/analysis/{runId}` | None | `AnalysisRun` | Retrieves full run lifecycle, stage, progress, and risk report. |
| `GET` | `/api/v1/analysis/{runId}/stages` | None | `List<AnalysisStageDetailDto>` | Retrieves granular breakdown for each of the 11 stages. |
| `POST` | `/api/v1/analysis/{runId}/cancel` | None | `AnalysisRun` | Transitions active/pending run status to `CANCELLED`. |
| `POST` | `/api/v1/analysis` | `AnalysisRequest` | `AnalysisRun` (`202 Accepted`) | Submits code change for analysis. |

### 3.2 Real-Time Update Mechanism
- **Inspection Outcome**: Backend inspection of Spring Boot controllers and configuration confirmed **no SSE or WebSocket endpoints** exist in the backend.
- **Selected Mechanism**: **Controlled Polling**.
  - Poll interval: 2500ms (2.5 seconds) on `/analysis/[id]`, 3000ms (3.0 seconds) on `/analysis`.
  - Termination condition: Automatically stops when run status is terminal (`COMPLETED`, `FAILED`, `CANCELLED`).
  - Cleanup condition: Unmount cleanup via `clearInterval` and `isMountedRef`.
  - Concurrency guard: `isFetchingRef` prevents overlapping requests if network latency exceeds polling interval.
  - Temporary error tolerance: Network hiccups do not overwrite already rendered analysis state.

---

## 4. Pipeline Stages Supported

The 11 pipeline stages implemented match the backend `AnalysisStage` enum:

| Stage Ordinal | Enum Value | Display Title | Default Progress % |
|:---:|---|---|:---:|
| 0 | `INITIALIZING` | Pipeline Initialization | 0% |
| 1 | `INSPECTING_REPOSITORY` | Repository Inspection | 10% |
| 2 | `ANALYZING_DIFF` | Git Diff Analysis | 20% |
| 3 | `PARSING_SOURCES` | Source Code AST Parsing | 35% |
| 4 | `BUILDING_DEPENDENCY_GRAPH` | Dependency Graph Synthesis | 50% |
| 5 | `ANALYZING_API_IMPACT` | REST API Surface Impact | 60% |
| 6 | `ANALYZING_DATABASE_IMPACT` | Database Migration Impact | 70% |
| 7 | `SELECTING_TESTS` | Test Selection & Ranking | 80% |
| 8 | `EXECUTING_TESTS` | Isolated Container Tests | 90% |
| 9 | `ASSESSING_RISK` | Multi-Factor Risk Assessment | 95% |
| 10 | `COMPLETED` | Analysis Finalization | 100% |

---

## 5. Failure & Recovery Handling

1. **Unrecoverable Pipeline Failure (`FAILED`)**:
   - Status badge displays red `FAILED`.
   - Pipeline progress highlights the exact stage where failure occurred with red outline.
   - Subsequent stages are marked as `SKIPPED`.
   - Dedicated Failure Card displays `run.errorMessage`.
2. **Explicit Cancellation (`CANCELLED`)**:
   - Status badge displays neutral `CANCELLED`.
   - Interrupted stage marked `CANCELLED`, remaining stages marked `SKIPPED`.
   - Cancellation banner confirms termination.
3. **HTTP 404 / Non-Existent Run**:
   - Friendly error card: *"Analysis run not found. It may have been deleted or expired."*
   - Direct button to return to `/analysis`.
4. **HTTP 401 / Session Expiry**:
   - Interceptor triggers automatic refresh token exchange; if failed, alerts user to re-authenticate.
5. **Transient Network Disconnection**:
   - Polling suppresses error flashes on silent poll ticks, preserving existing data while retrying.

---

## 6. Verification Results

| Check | Exact Command | Result |
|-------|---------------|--------|
| **TypeScript Typecheck** | `npm --prefix frontend run typecheck` (`tsc --noEmit`) | **Passed** (`0 errors`) |
| **ESLint Validation** | `npm --prefix frontend run lint` (`next lint`) | **Passed** (`✔ No ESLint warnings or errors`) |
| **Production Build** | `npm --prefix frontend run build` (`next build`) | **Passed** (`Code 0`)<br>• `/analysis`: Static Prerendered (5.6 kB)<br>• `/analysis/[id]`: Dynamic On-Demand (7.77 kB) |
| **Backend Integration Tests** | `com.aichangeguard.orchestration.api.AnalysisControllerTest` | Verified passing contract for list, getRun, getStages, cancelRun, and submitAnalysis |

---

## 7. Scope Boundaries & Follow-Up Work

- **Full Risk Report Experience**: Detailed multi-tab finding filters, AST diff inspect, and container stdout test logs are accessed via `/risk-analysis?runId=...` (Phase 21).
- **Standalone Analysis Submission Form**: API client supports `submitAnalysis(request)`. A future interactive modal can trigger ad-hoc analysis on arbitrary commit SHAs.

