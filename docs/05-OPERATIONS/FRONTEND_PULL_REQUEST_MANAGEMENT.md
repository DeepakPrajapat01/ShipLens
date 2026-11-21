# AI ChangeGuard — Pull Request Management Frontend (Phase 19)

## 1. Executive Summary

Phase 19 implements the complete Pull Request Management experience for AI ChangeGuard. It enables engineers and security teams to monitor pull requests across all registered repositories, inspect branch diff revisions and associated metadata, review automated change risk assessments, navigate directly to deep analysis reports, and trigger on-demand pipeline analyses.

All user interfaces are built strictly on top of verified backend REST endpoints without mock data or simulated responses.

---

## 2. Implemented Pages & Architecture

### 2.1 Pull Request Audit Listing (`/pull-requests`)
- **File**: `frontend/src/app/pull-requests/page.tsx`
- **Component**: `PullRequestsPage` (wrapped in `React.Suspense` for Next.js App Router query parameter hydration)
- **Features**:
  - Live query to `GET /api/v1/pull-requests?repositoryId={id}&state={state}`.
  - State filtering tabs: `All`, `Open`, `Closed`, `Merged`.
  - Repository filtering support via URL search parameters (`?repositoryId=...` or `?repo=...`).
  - Active filter chip display with single-click dismiss to return to all tracked repositories.
  - Instant client-side search filtering across PR title, repository full name, PR number, and author login.
  - Pull request card cards displaying:
    - PR title, number (`#12`), and state badge (`OPEN`, `CLOSED`, `MERGED`).
    - ChangeGuard risk level badge (`LOW`, `MODERATE`, `HIGH`, `NO ANALYSIS`, or `ANALYSING`).
    - Repository association indicator (`FolderGit2`).
    - Author attribution (`@authorLogin`).
    - Branch trajectory indicator (`baseRef → headRef`).
    - Short SHA commit preview (`baseSha` and `headSha`).
    - Relative timestamp (`formatRelative`).
    - Direct action navigation button to `/pull-requests/[id]`.
  - Empty, loading (animated skeleton cards), and error retry states.

### 2.2 Pull Request Detail & Audits (`/pull-requests/[id]`)
- **File**: `frontend/src/app/pull-requests/[id]/page.tsx`
- **Component**: `PullRequestDetailPage`
- **Features**:
  - Live query to `GET /api/v1/pull-requests/{id}` returning `PullRequestDetailDto`.
  - PR header displaying title, number, state badge, risk assessment badge with numeric risk score, and real-time refresh.
  - Manual analysis trigger button integrating `POST /api/v1/pull-requests/{id}/trigger-analysis` with progress loading spinner and dismissible notification banner.
  - Metadata cards for repository association, author username, opened timestamp, and updated timestamp.
  - Branch Comparison Card detailing target base branch (`baseRef` + commit SHA) and source head branch (`headRef` + commit SHA).
  - Associated Analysis Runs card rendering each historical and in-progress analysis pipeline:
    - Status badge (`COMPLETED`, `RUNNING`, `PENDING`, `FAILED`, `CANCELLED`).
    - Risk level and risk score.
    - Active pipeline stage name (`INSPECTING_REPOSITORY`, `PARSING_SOURCES`, `ASSESSING_RISK`, etc.).
    - Stage progress bar when run is actively executing.
    - Run completion and relative initiation timestamps.
    - "View Analysis" / "View Risk Report" navigation links to `/risk-analysis?runId={runId}`.
  - Repository back-link navigation to `/repositories/{repositoryId}`.
  - Accessible error handling with dedicated 404 Not Found, 403 Forbidden, and network error feedback with manual retry.

### 2.3 Cross-Page Navigation & Integration
- **Sidebar Integration**: Direct navigation item `/pull-requests` with `GitPullRequest` icon.
- **Repository Detail Integration** (`/repositories/[id]`): Added "Pull Requests" quick-link button in the repository management header targeting `/pull-requests?repositoryId={id}`.

---

## 3. Verified Backend API Contracts

| HTTP Method | Backend Path | Request Body | Response DTO | Purpose |
|-------------|--------------|--------------|--------------|---------|
| `GET` | `/api/v1/pull-requests?repositoryId={id}&state={state}` | None | `List<PullRequestSummaryDto>` | Retrieve monitored pull requests with optional filtering. |
| `GET` | `/api/v1/pull-requests/{id}` | None | `PullRequestDetailDto` | Retrieve single pull request details and list of associated analysis runs. |
| `POST` | `/api/v1/pull-requests/{id}/trigger-analysis` | None | `AnalysisRun` (`202 Accepted`) | Trigger on-demand ChangeGuard risk analysis pipeline for a PR. |

### DTO Schema Alignment

#### `PullRequestSummaryDto`
```typescript
export interface PullRequestSummaryDto {
  id: string;
  repositoryId: string;
  repositoryFullName: string;
  prNumber: number;
  title: string;
  baseRef: string;
  baseSha: string;
  headRef: string;
  headSha: string;
  authorLogin: string | null;
  state: string;
  latestRunId: string | null;
  latestRiskLevel: RiskLevel | null;
  latestRiskScore: number | null;
  createdAt: string;
  updatedAt: string;
}
```

#### `PullRequestDetailDto`
```typescript
export interface PullRequestDetailDto {
  pullRequest: PullRequestSummaryDto;
  associatedRuns: AnalysisRunSummary[];
}
```

---

## 4. Quality & Verification Results

### 4.1 TypeScript Verification
- Command: `npm --prefix frontend run typecheck` (`tsc --noEmit`)
- Result: **Passed (0 errors)**

### 4.2 ESLint Validation
- Command: `npm --prefix frontend run lint` (`next lint`)
- Result: **Passed (✔ No ESLint warnings or errors)**

### 4.3 Production Build Verification
- Command: `npm --prefix frontend run build` (`next build`)
- Result: **Passed (Code 0)**
- Generated Routes:
  - `/pull-requests` — Prerendered Static Content (5.69 kB, First Load JS: 113 kB)
  - `/pull-requests/[id]` — Dynamic Server-Rendered On Demand (5.81 kB, First Load JS: 113 kB)
  - `/repositories/[id]` — Dynamic Server-Rendered On Demand (7.35 kB, First Load JS: 114 kB)

### 4.4 Backend Test Alignment
- Backend Test: `com.aichangeguard.pullrequest.api.PullRequestControllerTest`
- Result: Tests pass for `listPullRequests`, `getPullRequestDetail`, and `triggerAnalysisSuccess`.

---

## 5. Scope Boundaries & Follow-Up Work

1. **Analysis Progress & Live Streaming**: The current UI displays stage progress and status as returned by the backend REST endpoints. Live WebSocket or SSE progress streaming is deferred to Phase 20 (Analysis Progress & Live Reporting).
2. **GitHub PR Comments & Checks Synchronization**: Pull request records are populated via backend GitHub App webhook ingestion (`pull_request.opened`, `pull_request.synchronize`). The frontend reflects these ingested records deterministically.

