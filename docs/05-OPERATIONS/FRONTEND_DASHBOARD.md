# Frontend Dashboard Implementation (Phase 15 — Prompt 19)

**Date:** November 2026  
**Status:** Implemented and Verified  
**Package:** `frontend/` (Next.js 14 App Router, TypeScript, Tailwind CSS, Lucide Icons)

---

## 1. Overview

The Main Overview Dashboard provides engineering teams and development managers with real-time change governance telemetry for Java 21 and Spring Boot repositories. It integrates directly with the ChangeGuard backend REST API without mock production data.

---

## 2. Integrated Backend Endpoints

| Endpoint | Method | DTO / Contract | Purpose |
|---|---|---|---|
| `/api/v1/dashboard/stats` | `GET` | `DashboardStatsResponse` | Fetches aggregated repository count, active PRs, analysis run metrics, duration, pass rate, and risk classification counts. |
| `/api/v1/dashboard/activity?limit=20` | `GET` | `List<DashboardActivityItem>` | Fetches chronological feed of recent repository scans, pull request evaluations, and risk classifications. |

---

## 3. Consumed Data Fields

### `DashboardStatsResponse`
- `totalRepositories`: Monitored repository count.
- `activePullRequests`: Current pull requests under evaluation.
- `totalAnalysisRuns`: Total historical analysis runs.
- `highRiskRuns`: Count of high-risk changes (breaking API, destructive Flyway migration, isolated test failure).
- `moderateRiskRuns`: Count of moderate risk changes.
- `lowRiskRuns`: Count of low-risk backward-compatible changes.
- `indeterminateRiskRuns`: Count of partial or in-progress runs.
- `averageDurationMs`: Average pipeline execution duration in milliseconds.
- `passRatePercent`: Isolated Docker test suite pass rate percentage.
- `generatedAt`: ISO-8601 generation timestamp.

### `DashboardActivityItem`
- `id`: Event identifier.
- `type`: Activity classification (e.g., `ANALYSIS_COMPLETED`, `REPOSITORY_REGISTERED`).
- `title`: Activity summary title.
- `description`: Optional detailed description.
- `repositoryId`: Repository identifier.
- `repositoryName`: Repository display name.
- `runId`: Optional linked analysis run ID.
- `prNumber`: Optional GitHub pull request number.
- `riskLevel`: `LOW` | `MODERATE` | `HIGH` | `INDETERMINATE`.
- `timestamp`: ISO-8601 event timestamp.

---

## 4. Components & Architecture

- **`frontend/src/lib/types.ts`**: Strict TypeScript interfaces matching backend models and error envelopes.
- **`frontend/src/lib/api.ts`**: Modular API client with URL normalization, Bearer token injection, typed error handling (`ApiClientError`), and 401/403/404/500 detection.
- **`frontend/src/app/page.tsx`**: Main dashboard controller component coordinating concurrent data loading, error boundaries, refresh actions, and telemetry headers.
- **`frontend/src/components/dashboard/overview-metrics.tsx`**: Metric cards with loading skeletons and accessible iconography.
- **`frontend/src/components/dashboard/risk-distribution.tsx`**: Proportional segmented distribution visualization with severity breakdown and empty state.
- **`frontend/src/components/dashboard/pipeline-blueprint.tsx`**: 12-stage deterministic pipeline visual summary.
- **`frontend/src/components/dashboard/recent-activity.tsx`**: Activity feed table with relative timestamps, risk severity badges, loading skeletons, error states, and direct navigation to `/risk-analysis?runId={runId}`.
- **`frontend/src/components/layout/header.tsx`**: Topbar with dynamic breadcrumbs, environment badges, search shortcut, GitHub status, non-functional notification bell, user profile placeholder, and theme toggle.
- **`frontend/src/components/layout/sidebar.tsx`**: Navigation sidebar supporting Overview, Repositories, Pull Requests, Analysis History, Dependency Graph, and Settings.
- **`frontend/src/app/dependency-graph/page.tsx`**: Clean shell for the Dependency Impact Graph.

---

## 5. Verification Results

- `npm run typecheck`: Passed with 0 errors (`tsc --noEmit`).
- `npm run lint`: Passed with 0 errors or warnings (`next lint`).
- `npm run build`: Production build succeeded (`next build`), prerendering all 9 static routes including `/`, `/dependency-graph`, `/repositories`, `/pull-requests`, `/risk-analysis`, and `/settings`.

