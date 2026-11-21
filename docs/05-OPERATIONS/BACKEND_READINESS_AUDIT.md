# AI ChangeGuard — Backend & Database Readiness Audit (Phase 14A)

**Audit Date:** November 2026  
**Auditor:** AI ChangeGuard Architecture Team  
**Scope:** Deep-dive inspection of backend code, persistence layer, API surface, GitHub integration, security posture, and database readiness against SaaS product requirements.  
**Constraint Verification:** Inspection only; no application code, schema, migrations, or entities were modified or fabricated.

---

## 1. Overall Readiness Executive Summary

AI ChangeGuard has successfully built an advanced, highly modular, deterministic Java analysis and risk evaluation engine across Phases 1 through 12, with a fully typed Next.js 14 frontend foundation established in Phase 13.

However, from an end-to-end SaaS application perspective, **the backend is currently operating as an in-memory, single-tenant, ephemeral prototype**:

```
+-----------------------------------------------------------------------------------+
| COMPONENT READINESS STATUS                                                        |
+-----------------------------------------------------------------------------------+
| Analysis & Risk Engine   | [████████████████████] 100% | Deterministic, 224 Tests |
| Test Selection & Docker  | [██████████████████░░]  90% | In-Memory, Needs Daemon  |
| GitHub Webhook Intake    | [████████████░░░░░░░░]  60% | Verified, Missing PR Run |
| REST API Surface         | [████████░░░░░░░░░░░░]  40% | Core Analysis Only       |
| Persistence & Database   | [████████████░░░░░░░░]  60% | Flyway V1 Baseline, H2/PG|
| Auth & Multi-Tenancy     | [████████████████░░░░]  80% | JWT, BCrypt, RBAC, Ownership |
| SaaS Dashboard Backend   | [████████████████████] 100% | Stats, Activity, REST APIs|
+-----------------------------------------------------------------------------------+
```

### Key Architectural Strengths
1. **Deterministic Core:** The AST parser (`JavaParser`), dependency graph builder (`DependencyGraphBuilder`), impact analyzers (REST API & Flyway/JPA database impact), and risk scorer (`ProductionRiskAssessmentEngine`) are 100% functional, highly cohesive, and verified by 224 automated unit and integration tests.
2. **Analysis Orchestration Pipeline:** The 12-stage asynchronous analysis pipeline (`AnalysisOrchestrationEngine`) cleanly decouples ingestion, parsing, graph construction, impact analysis, test selection, test execution, risk scoring, and reporting.
3. **Security Invariants Enforced:** Directory traversal protections (`RepositoryPathValidator`), HMAC-SHA256 GitHub signature verification (`GitHubWebhookSignatureVerifier`), Docker resource and network isolation (`DockerProperties`), and correlation ID propagation (`CorrelationIdFilter`) are already operational.

### Critical Production Deficits
1. **Zero Database Persistence:** The application does not include `spring-boot-starter-data-jpa`, PostgreSQL drivers, or Flyway in `pom.xml`. There are no database tables, Flyway migration scripts, or entity mappings. All state (`AnalysisRunRepository`, `GitHubInstallationManager`, `PullRequestJobService`, `WebhookDeduplicationService`) is stored in ephemeral `ConcurrentHashMap` instances and is wiped on process restart.
2. **Zero Authentication or Authorization:** The application has no Spring Security dependency, no user or organization model, and no session management. All API endpoints are publicly accessible without credentials.
3. **Disconnected GitHub Webhook Pipeline:** The GitHub webhook controller successfully receives and verifies PR events and stores `PullRequestAnalysisJob` objects in memory, but it does **not** trigger the `AnalysisOrchestrationEngine`, does not fetch or clone Git repositories from GitHub, and does not post Check Runs or PR comments back to GitHub.
4. **Missing UI Aggregation APIs:** The frontend created in Phase 13 expects dashboard stats (active repositories, open PRs, risk distributions), activity feeds, repository listings, and dependency visualization endpoints, none of which currently exist in the backend.
5. **CORS Configuration Missing:** `WebMvcConfig` does not configure Cross-Origin Resource Sharing (CORS). Requests from `localhost:3000` (Next.js) to `localhost:8080` (Spring Boot) will fail in a browser environment.

---

## 2. Database Readiness Audit

### Current Database State
| Attribute | Actual Implementation State |
|---|---|
| **RDBMS Driver** | **Absent.** Neither `org.postgresql:postgresql` nor any database driver is present in `pom.xml`. |
| **ORM / Data Access** | **Absent.** `spring-boot-starter-data-jpa` is not included. |
| **Migration Framework** | **Absent.** Neither `org.flywaydb:flyway-core` nor `flyway-database-postgresql` is configured. |
| **Migration Scripts** | **Absent.** Directory `backend/src/main/resources/db/migration/` does not exist. |
| **Entities (`@Entity`)** | **0 entities exist.** (Classes named `JpaEntity` in `com.aichangeguard.impact.database.model` represent AST targets from parsed customer code, not ChangeGuard's internal schema). |
| **Spring Data Repositories** | **0 repositories exist.** `AnalysisRunRepository` is an in-memory `@Repository` bean wrapping a `ConcurrentHashMap<String, AnalysisRun>`. |
| **Database Configuration** | **Absent.** `backend/src/main/resources/application.yml` has no `spring.datasource` or `spring.jpa` properties. |

### Technical Decision Alignment (TD-005)
`docs/TECHNICAL_DECISIONS.md` (TD-005) explicitly mandates:
> *"Use PostgreSQL with Flyway-managed schema migrations. Schema changes are version-controlled and applied through migration scripts."*

The current project is in direct divergence from TD-005. The persistence layer was deferred during earlier analysis engine phases (Phases 1-12) to focus on deterministic algorithm correctness. The database layer must now be introduced before multi-user or persistent SaaS operations can begin.

---

## 3. Product Feature Readiness Matrix

Below is the exhaustive audit of the 10 required product features evaluating backend implementation status, database persistence, existing API endpoints, functional gaps, and immediate dependencies:

| Feature | Backend Status | Database Entities & Migrations | Existing APIs | Gaps & Missing Functionality | Prerequisites / Dependencies |
|---|---|---|---|---|---|
| **1. Dashboard Statistics & Activity** | **Missing** | None (No tables for aggregated stats, history, or events) | None | No aggregation service for repository counts, open PR counts, high-risk trends, recent analysis runs, average analysis duration, or event feeds. | Database schema for runs and repositories; JPA aggregation queries. |
| **2. User Accounts & Sessions** | **Implemented (Phase 14C)** | `users`, `refresh_tokens`, `login_attempts` tables (V2 migration); `owner_id` on `repositories` | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`, `GET /api/v1/admin/users` | No email verification; no password reset; no GitHub OAuth; no multi-instance token revocation. | None (operational for single-instance). |
| **3. GitHub Onboarding** | **Partial** | None (Installations stored in in-memory `ConcurrentHashMap`) | `POST /api/v1/integrations/github/webhook` | No GitHub App installation URL generator; no installation listing API (`GET /api/v1/integrations/github/installations`); no GitHub repo sync; installations lost on restart. | Database `github_installations` table; GitHub App credentials configured; User/Tenant context. |
| **4. Repository Management** | **Partial** | None (No `repositories` table; inspected purely by local disk path) | `POST /api/v1/repositories/inspect`<br>`POST /api/v1/repositories/diff` | No repository CRUD; no repository listing endpoint; no connection between GitHub App repos and analysis runs; only operates on local host paths. | Database `repositories` table; repository entity & CRUD controller. |
| **5. Pull Request Management** | **Partial** | None (Jobs stored in in-memory `ConcurrentHashMap`) | `POST /api/v1/integrations/github/webhook`<br>`GET /api/v1/integrations/github/jobs/{jobId}` | Webhook does not trigger `AnalysisOrchestrationEngine`; no remote Git clone into workspace; no PR listing API; no PR comment or Check Run publishing. | Remote Git workspace manager; database `pull_requests` and `jobs` tables; GitHub API publishing client. |
| **6. Analysis Progress** | **Implemented (In-Memory)** | None (Analysis runs stored in in-memory `ConcurrentHashMap`) | `POST /api/v1/analysis`<br>`GET /api/v1/analysis/{runId}`<br>`GET /api/v1/analysis` | Ephemeral; state wiped on restart; no WebSocket or Server-Sent Events (SSE) for real-time frontend streaming (requires polling); no cancellation endpoint. | Database `analysis_runs` and `analysis_stages` tables. |
| **7. Risk Reports** | **Implemented (In-Memory)** | None (Reports held inside in-memory `AnalysisRun`) | `GET /api/v1/analysis/{runId}/report` | Reports lost on restart; cannot query historical risk trends or compare PR risk over time; no PDF/Markdown export endpoint. | Database `risk_assessments` and `findings` tables. |
| **8. Dependency Visualization** | **Partial** | None (Graph built in memory during analysis, discarded after) | None | No API endpoint to expose graph nodes/edges to the frontend; no graph serialization DTO (`GET /api/v1/analysis/{runId}/graph`); no subgraph impact filtering endpoint. | Graph DTO model and REST endpoint in `AnalysisController`. |
| **9. Test Intelligence** | **Implemented (In-Memory)** | None (Selection & execution results stored in memory) | Exposed via `GET /api/v1/analysis/{runId}` (inside run payload) | No dedicated test intelligence endpoint (`GET /api/v1/analysis/{runId}/tests`); no test history or flakiness tracking over time. | Database `test_candidates` and `test_executions` tables. |
| **10. Settings & Notifications** | **Missing** | None (No settings or notification tables) | None | No organization/repo analysis settings (threshold overrides, excluded paths); no notification dispatchers (Slack, email, GitHub issue comments). | Database `tenant_settings` table; settings CRUD REST endpoints. |

---

## 4. Missing APIs and Database Entities Specification

To transition AI ChangeGuard from an in-memory analysis engine to a multi-tenant SaaS backend, the following entities, migrations, and API endpoints must be created:

### 4.1 Missing Database Schema (Planned Flyway Migrations)

#### `V1__init_tenancy_and_auth.sql`
- `tenants`: `id` (UUID), `name`, `slug`, `plan`, `created_at`, `updated_at`
- `users`: `id` (UUID), `tenant_id` (FK), `email`, `password_hash`, `display_name`, `role`, `created_at`, `updated_at`
- `user_sessions`: `id` (UUID), `user_id` (FK), `token_hash`, `expires_at`, `created_at`

#### `V2__init_github_and_repositories.sql`
- `github_installations`: `id` (BIGINT PK, GitHub installationId), `tenant_id` (FK), `account_login`, `account_type`, `repository_selection`, `is_active`, `created_at`, `updated_at`
- `repositories`: `id` (UUID), `tenant_id` (FK), `github_installation_id` (FK, nullable), `github_repo_id` (BIGINT), `full_name` (e.g. `owner/repo`), `default_branch`, `is_active`, `local_path` (nullable), `created_at`, `updated_at`
- `pull_requests`: `id` (UUID), `repository_id` (FK), `pr_number` (INT), `title`, `base_ref`, `base_sha`, `head_ref`, `head_sha`, `author_login`, `state` (OPEN, CLOSED, MERGED), `created_at`, `updated_at`

#### `V3__init_analysis_and_risk.sql`
- `analysis_runs`: `id` (VARCHAR PK, `run-xxx`), `tenant_id` (FK), `repository_id` (FK), `pull_request_id` (FK, nullable), `base_revision`, `target_revision`, `status` (PENDING, RUNNING, COMPLETED, FAILED, CANCELLED), `stage` (VARCHAR), `progress_percent` (INT), `error_message`, `created_at`, `updated_at`, `completed_at`
- `analysis_stages`: `id` (UUID), `run_id` (FK), `stage_name`, `status`, `duration_ms`, `error_details`, `created_at`
- `risk_assessments`: `id` (UUID), `run_id` (FK UNIQUE), `overall_score` (INT), `risk_level` (LOW, MODERATE, HIGH, INDETERMINATE), `model_version`, `completeness_score` (DOUBLE), `recommendations_json` (JSONB), `limitations_json` (JSONB), `created_at`
- `risk_findings`: `id` (UUID), `run_id` (FK), `category` (VARCHAR), `severity` (VARCHAR), `confidence` (VARCHAR), `title`, `description`, `source_file`, `source_line`, `evidence_json` (JSONB)
- `test_candidates`: `id` (UUID), `run_id` (FK), `test_class`, `test_method`, `selection_reason`, `confidence`, `executed` (BOOLEAN), `status` (PASSED, FAILED, SKIPPED, ERROR), `duration_ms`, `failure_message`

### 4.2 Missing REST API Endpoints

#### Authentication & User Management
- `POST /api/v1/auth/login` — Authenticate with email/password or GitHub OAuth
- `POST /api/v1/auth/logout` — Invalidate session token
- `GET /api/v1/auth/me` — Return authenticated user profile and active tenant
- `GET /api/v1/tenants/current` — Return tenant metadata and plan limits

#### Dashboard Statistics & Activity
- `GET /api/v1/dashboard/stats` — Return total repositories, active PRs, high-risk counts, recent analyses
- `GET /api/v1/dashboard/activity` — Return chronological activity feed (new analyses, PR evaluations)

#### Repository Management
- `GET /api/v1/repositories` — List monitored repositories for current tenant (paginated)
- `GET /api/v1/repositories/{id}` — Get single repository details and analysis history
- `POST /api/v1/repositories` — Register a repository (local path or GitHub connection)
- `DELETE /api/v1/repositories/{id}` — De-register or archive a repository
- `GET /api/v1/repositories/{id}/branches` — List analyzed branches

#### Pull Request Management
- `GET /api/v1/pull-requests` — List monitored pull requests with latest risk score
- `GET /api/v1/pull-requests/{id}` — Get pull request details and associated analysis runs
- `POST /api/v1/pull-requests/{id}/trigger-analysis` — Manually trigger analysis on PR head commit

#### Analysis & Graph Exploration
- `GET /api/v1/analysis/{runId}/graph` — Export interactive node-link graph payload for frontend visualization
- `POST /api/v1/analysis/{runId}/cancel` — Abort a pending or in-progress analysis run
- `GET /api/v1/analysis/{runId}/logs` — Retrieve test execution and diagnostic logs

---

## 5. Critical Blockers to Frontend Integration

The Phase 13 frontend foundation is ready to render live data, but currently cannot connect to the backend due to three hard architectural blockers:

1. **CORS Rejection:**
   - **Issue:** The Spring Boot backend runs on `http://localhost:8080`, while Next.js runs on `http://localhost:3000`.
   - **Root Cause:** `WebMvcConfig.java` has no `addCorsMappings` implementation.
   - **Impact:** Any `fetch()` call from the browser immediately fails with a `CORS Missing Allow Origin` error.

2. **No Persistent Repositories or Analysis Runs:**
   - **Issue:** The frontend Repositories (`/repositories`), Pull Requests (`/pull-requests`), and Dashboard (`/`) pages expect database-backed IDs and lists.
   - **Root Cause:** `AnalysisRunRepository` only holds runs in memory by `runId` string, and there is no repository listing endpoint.
   - **Impact:** Refreshing the browser or restarting the backend clears all runs and makes repository drill-down impossible.

3. **Webhook-to-Orchestration Gap:**
   - **Issue:** Opening a pull request on GitHub does not trigger analysis.
   - **Root Cause:** `GitHubWebhookProcessor` records a `PullRequestAnalysisJob`, but does not invoke `AnalysisOrchestrationEngine.submitAnalysis(...)` because ChangeGuard requires a local filesystem repository path, whereas GitHub delivers remote repository clone URLs.
   - **Impact:** End-to-end automation from GitHub webhook to risk report is broken.

---

## 6. Recommended Implementation Order

To maintain stability and follow the `AGENTS.md` guidelines ("prefer the smallest coherent change, do not replace working code"), the implementation should follow this strict phased sequence:

```
+-------------------------------------------------------------------------------+
| PHASE 14 IMPLEMENTATION ROADMAP                                               |
+-------------------------------------------------------------------------------+
|  Step 1: Database Foundation                                                  |
|          - Add PostgreSQL, Flyway, Spring Data JPA dependencies to pom.xml   |
|          - Configure application.yml datasource and Flyway                    |
|          - Create V1 Flyway migration for core entities                       |
+-------------------------------------------------------------------------------+
                                    │
                                    ▼
+-------------------------------------------------------------------------------+
|  Step 2: CORS & Web Layer Unblocking                                          |
|          - Configure CORS in WebMvcConfig for http://localhost:3000           |
|          - Expose dependency graph API in AnalysisController                  |
+-------------------------------------------------------------------------------+
                                    │
                                    ▼
+-------------------------------------------------------------------------------+
|  Step 3: Repository & PR Persistence                                          |
|          - Implement RepositoryEntity and PullRequestEntity                   |
|          - Implement RepositoryService and RepositoryController CRUD          |
|          - Implement DashboardStatsService and DashboardController            |
+-------------------------------------------------------------------------------+
                                    │
                                    ▼
+-------------------------------------------------------------------------------+
|  Step 4: Analysis Run & Finding Persistence                                   |
|          - Migrate AnalysisRunRepository from ConcurrentHashMap to JPA        |
|          - Persist NormalizedRiskFindings and RiskReport to PostgreSQL        |
+-------------------------------------------------------------------------------+
                                    │
                                    ▼
+-------------------------------------------------------------------------------+
|  Step 5: Frontend API Client Integration                                      |
|          - Replace mock data in Next.js page shells with real backend API     |
|          - Verify end-to-end Dashboard, Repositories, PR, and Risk views      |
+-------------------------------------------------------------------------------+
```

---

## 7. Exact Next Implementation Step

### Action Required: **Phase 14B — Persistence Layer & Database Baseline Setup**

The immediate, exact next task to execute is:
1. **Update `backend/pom.xml`** to add:
   - `org.springframework.boot:spring-boot-starter-data-jpa`
   - `org.postgresql:postgresql`
   - `org.flywaydb:flyway-core`
   - `org.flywaydb:flyway-database-postgresql`
   - `com.h2database:h2` (with `test` scope, ensuring existing unit/integration test suite continues passing without requiring a live external PostgreSQL instance during builds).
2. **Update `backend/src/main/resources/application.yml`** to configure datasource connection parameters and Flyway auto-migration under the `spring` namespace.
3. **Update `backend/src/main/resources/application-test.yml`** to configure in-memory H2 for integration tests.
4. **Create Flyway migration `V1__init_schema.sql`** in `backend/src/main/resources/db/migration/` establishing the core relational tables (`repositories`, `analysis_runs`, `analysis_stages`, `risk_assessments`, `risk_findings`, `github_installations`, `pull_request_jobs`).
5. **Run the full test suite** (`mvn test`) to ensure all 224 existing tests continue to pass without regressions.

---

## 8. Phase 14B Implementation Report: Missing Application APIs

**Date:** November 2026  
**Status:** Completed & Verified  

### 8.1 APIs Implemented
| Domain | HTTP Method & Path | Description |
|---|---|---|
| **Dashboard** | `GET /api/v1/dashboard/stats` | Aggregate dashboard statistics (repositories, active PRs, runs, risk levels, pass rate, avg duration). |
| **Dashboard** | `GET /api/v1/dashboard/activity` | Chronological activity feed for repository and risk events. |
| **Repositories** | `GET /api/v1/repositories` | Lists all monitored repositories with optional search filtering. |
| **Repositories** | `POST /api/v1/repositories` | Registers and connects a repository after path security validation and inspection. |
| **Repositories** | `GET /api/v1/repositories/{id}` | Retrieves details and inspection status of a specific repository. |
| **Repositories** | `DELETE /api/v1/repositories/{id}` | Unregisters and removes a repository. |
| **Repositories** | `GET /api/v1/repositories/{id}/branches` | Lists analyzed branches for a repository. |
| **Repositories** | `GET /api/v1/repositories/{id}/settings` | Retrieves configuration settings (thresholds, timeouts, exclusions). |
| **Repositories** | `PUT /api/v1/repositories/{id}/settings` | Updates configuration settings for a repository. |
| **Pull Requests** | `GET /api/v1/pull-requests` | Lists monitored pull requests with filtering by repository and state. |
| **Pull Requests** | `GET /api/v1/pull-requests/{id}` | Retrieves pull request details, latest risk summary, and associated runs. |
| **Pull Requests** | `POST /api/v1/pull-requests/{id}/trigger-analysis` | Manually triggers ChangeGuard analysis for a pull request (202 ACCEPTED). |
| **Analysis** | `POST /api/v1/analysis/{runId}/cancel` | Cancels an active or pending analysis run. |
| **Analysis** | `GET /api/v1/analysis/{runId}/stages` | Returns detailed stage-by-stage progression breakdown and timing. |
| **Analysis** | `GET /api/v1/analysis/{runId}/findings` | Queries risk findings with category, severity, confidence, and text filters. |
| **Analysis** | `GET /api/v1/analysis/{runId}/graph` | Serializes dependency graph nodes, edges, and unresolved invocations for UI. |
| **Analysis** | `GET /api/v1/analysis/{runId}/tests` | Returns test intelligence, selection rationales, and execution results. |

### 8.2 Existing APIs Reused
| Existing Endpoint | Original Module | Role in Integrated Workflow |
|---|---|---|
| `GET /api/v1/health` | `common.api.HealthController` | Service health and snapshot metadata. |
| `POST /api/v1/repositories/inspect` | `repository.api.RepositoryController` | Initial AST and Maven POM structure validation. |
| `POST /api/v1/repositories/diff` | `repository.api.RepositoryController` | Two-revision Git diff analysis. |
| `POST /api/v1/analysis` | `orchestration.api.AnalysisController` | End-to-end asynchronous analysis run dispatch. |
| `GET /api/v1/analysis/{runId}` | `orchestration.api.AnalysisController` | Lifecycle status and progress polling. |
| `GET /api/v1/analysis/{runId}/report` | `orchestration.api.AnalysisController` | Unified explainable risk report. |
| `GET /api/v1/analysis` | `orchestration.api.AnalysisController` | Historical analysis runs summary listing. |
| `POST /api/v1/integrations/github/webhook` | `github.api.GitHubWebhookController` | GitHub App webhook intake with HMAC signature verification. |
| `GET /api/v1/integrations/github/jobs/{jobId}` | `github.api.GitHubWebhookController` | Asynchronous webhook processing job status. |

### 8.3 Database Changes
- **Flyway Versioned Migration:** Created `V1__init_schema.sql` under `backend/src/main/resources/db/migration/`.
- **Relational Tables Created:**
  - `repositories`: `id` (PK), `name`, `repository_path`, `default_branch`, `description`, `status`, `created_at`, `updated_at`, `settings_json`.
  - `pull_requests`: `id` (PK), `repository_id`, `repository_full_name`, `pr_number`, `title`, `base_ref`, `base_sha`, `head_ref`, `head_sha`, `author_login`, `state`, `latest_run_id`, `created_at`, `updated_at`.
  - `analysis_runs`: `id` (PK), `repository_path`, `base_revision`, `target_revision`, `status`, `stage`, `progress_percent`, `error_message`, `created_at`, `started_at`, `completed_at`.
- **Database Indexing:** Added indexes on `repositories(status)`, `pull_requests(repository_id)`, `pull_requests(state)`, `analysis_runs(status)`.
- **Multi-Environment Support:** H2 in-memory configured with PostgreSQL syntax compatibility mode (`MODE=PostgreSQL`) for testing and local dev; PostgreSQL supported via `SPRING_DATASOURCE_URL`.

### 8.4 Files Created or Modified
- **Build & Configuration:**
  - `backend/pom.xml`: Added `spring-boot-starter-jdbc`, `flyway-core`, `flyway-database-postgresql`, `postgresql`, `h2`.
  - `backend/src/main/resources/application.yml`: Configured datasource and Flyway.
  - `backend/src/test/resources/application-test.yml`: Configured test profile datasource.
  - `backend/src/main/java/com/aichangeguard/configuration/WebMvcConfig.java`: Configured CORS for `http://localhost:3000`.
- **Database Migrations:**
  - `backend/src/main/resources/db/migration/V1__init_schema.sql`: Core schema baseline.
- **Repository Management:**
  - `backend/src/main/java/com/aichangeguard/repository/model/ManagedRepository.java`
  - `backend/src/main/java/com/aichangeguard/repository/model/RepositorySettingsDto.java`
  - `backend/src/main/java/com/aichangeguard/repository/model/RegisterRepositoryRequest.java`
  - `backend/src/main/java/com/aichangeguard/repository/store/ManagedRepositoryStore.java`
  - `backend/src/main/java/com/aichangeguard/repository/service/RepositoryManagementService.java`
  - `backend/src/main/java/com/aichangeguard/repository/api/RepositoryController.java` (updated with 7 new endpoints)
- **Pull Request Management:**
  - `backend/src/main/java/com/aichangeguard/pullrequest/model/PullRequestSummaryDto.java`
  - `backend/src/main/java/com/aichangeguard/pullrequest/model/PullRequestDetailDto.java`
  - `backend/src/main/java/com/aichangeguard/pullrequest/store/PullRequestStore.java`
  - `backend/src/main/java/com/aichangeguard/pullrequest/service/PullRequestService.java`
  - `backend/src/main/java/com/aichangeguard/pullrequest/api/PullRequestController.java`
- **Dashboard Statistics & Activity:**
  - `backend/src/main/java/com/aichangeguard/dashboard/model/DashboardStatsResponse.java`
  - `backend/src/main/java/com/aichangeguard/dashboard/model/DashboardActivityItem.java`
  - `backend/src/main/java/com/aichangeguard/dashboard/service/DashboardService.java`
  - `backend/src/main/java/com/aichangeguard/dashboard/api/DashboardController.java`
- **Analysis Orchestration Extensions:**
  - `backend/src/main/java/com/aichangeguard/orchestration/model/AnalysisStageDetailDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/AnalysisFindingsDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/GraphNodeDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/GraphEdgeDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/UnresolvedInvocationDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/DependencyGraphDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/TestSelectionSummaryDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/SelectedTestDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/TestExecutionDetailDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/TestIntelligenceDto.java`
  - `backend/src/main/java/com/aichangeguard/orchestration/model/AnalysisRun.java` (added `withCancelled()`)
  - `backend/src/main/java/com/aichangeguard/orchestration/service/AnalysisOrchestrationEngine.java` (added cancellation, graph serialization, stage breakdown)
  - `backend/src/main/java/com/aichangeguard/orchestration/api/AnalysisController.java` (added 5 new endpoints)
- **Integration Tests:**
  - `backend/src/test/java/com/aichangeguard/dashboard/api/DashboardControllerTest.java`
  - `backend/src/test/java/com/aichangeguard/pullrequest/api/PullRequestControllerTest.java`
  - `backend/src/test/java/com/aichangeguard/repository/api/RepositoryManagementControllerTest.java`
  - `backend/src/test/java/com/aichangeguard/orchestration/api/AnalysisControllerTest.java` (updated with cancellation, stages, findings, graph, test intelligence tests)

### 8.5 Tests Executed and Actual Results
- **Command:** `mvn test`
- **Outcome:** **BUILD SUCCESS**
- **Results:** **235 tests run, 0 failures, 0 errors, 0 skipped.**
- **Flyway Migrations:** Applied `V1__init_schema.sql` cleanly in test environment during Spring Boot context initialization.

### 8.6 Remaining Missing Functionality
1. **GitHub App Webhook Automated Dispatch:** GitHub webhook intake creates a `PullRequestAnalysisJob`, but does not yet invoke `AnalysisOrchestrationEngine` to clone remote Git revisions into a temporary workspace.
2. **GitHub Check Run / PR Comment Publishing:** Output findings and risk scores are not yet posted back to GitHub PR discussions or Check Runs.
3. **Real-time Live Streaming:** Analysis progress is currently polled via HTTP GET; WebSocket / SSE streaming is not yet implemented.

### 8.7 Blockers for Authentication and Authorization (Resolved — Phase 14C)
1. ~~No user account or tenant schema~~ — **Resolved:** `users`, `refresh_tokens`, `login_attempts` tables created (V2 migration); `owner_id` added to `repositories`.
2. ~~Spring Security is not yet included in `pom.xml`~~ — **Resolved:** `spring-security-crypto` added for BCrypt; custom `JwtAuthenticationFilter` implemented (full Spring Security filter chain intentionally avoided).
3. ~~OAuth2 login / GitHub App user authentication handshake has not been wired~~ — **Deferred:** User auth uses email/password + JWT. GitHub OAuth is a future option per `SECURITY_ARCHITECTURE.md`.

### 8.8 Recommended Next Phase
- **Phase 15: Frontend API Integration & Live Dashboard Connection**
  Connect the Next.js 14 frontend pages (`/`, `/repositories`, `/pull-requests`, `/risk-analysis`, `/settings`) directly to the newly implemented REST APIs, replacing mock data with real backend data, verifying end-to-end user workflows.

---

## 9. Phase 14C Implementation Report: Authentication & Authorization

**Date:** November 2026
**Status:** Completed & Verified

### 9.1 Authentication Architecture Implemented

| Component | Implementation |
|---|---|
| **Password hashing** | BCrypt (cost factor 12) via `spring-security-crypto` |
| **Access token** | HMAC-SHA256 signed JWT; 15-minute TTL; claims: `sub`, `email`, `role`, `iat`, `exp` |
| **Refresh token** | 64-char cryptographic hex; SHA-256 hashed in database; 7-day TTL |
| **Token rotation** | Each refresh rotates both tokens; old refresh token immediately revoked |
| **Token revocation** | Access: in-memory signature revocation set; Refresh: database flag |
| **Brute-force protection** | Account lockout after 5 consecutive failures within 15-minute window |
| **Role-based access** | `ROLE_USER` (default), `ROLE_ADMIN`; admin routes enforce `ROLE_ADMIN` |
| **Resource ownership** | `owner_id` column on `repositories` table; ownership validated per request |
| **Filter architecture** | `JwtAuthenticationFilter` (`OncePerRequestFilter`, `@Order(HIGHEST_PRECEDENCE + 10)`) |
| **Security context** | ThreadLocal-based `SecurityContext`; cleared in filter's `finally` block |

### 9.2 Endpoints Created or Modified

#### New Authentication Endpoints
| Method & Path | Description | Auth Required |
|---|---|---|
| `POST /api/v1/auth/register` | Create user account; returns JWT + refresh token | No |
| `POST /api/v1/auth/login` | Authenticate with email/password | No |
| `POST /api/v1/auth/refresh` | Rotate access + refresh tokens | No (uses refresh token) |
| `POST /api/v1/auth/logout` | Invalidate access + refresh tokens | Yes (Bearer JWT) |
| `GET /api/v1/auth/me` | Return authenticated user profile | Yes (Bearer JWT) |

#### New Administrative Endpoint
| Method & Path | Description | Auth Required |
|---|---|---|
| `GET /api/v1/admin/users` | List all registered users | Yes (ROLE_ADMIN) |

#### Modified Existing Endpoints
| Endpoint | Change |
|---|---|
| `POST /api/v1/repositories` | Sets `owner_id` from authenticated user's SecurityContext |
| `GET /api/v1/repositories/{id}` | Enforces ownership check (403 if non-owner, non-admin) |
| `DELETE /api/v1/repositories/{id}` | Enforces ownership check (403 if non-owner, non-admin) |
| `GET /api/v1/repositories` | Filters results by owner for non-admin users |

### 9.3 Database Changes

#### Flyway Migration: `V2__init_auth_schema.sql`
| Table | Columns | Purpose |
|---|---|---|
| `users` | `id`, `email` (UNIQUE), `password_hash`, `display_name`, `role`, `is_active`, `created_at`, `updated_at` | User accounts |
| `refresh_tokens` | `id`, `user_id` (FK), `token_hash`, `expires_at`, `revoked`, `created_at` | Refresh token sessions |
| `login_attempts` | `id`, `email`, `attempt_time`, `success`, `ip_address` | Brute-force tracking |

**Schema modification:**
- `ALTER TABLE repositories ADD COLUMN IF NOT EXISTS owner_id VARCHAR(64)` — links repositories to creating user

**Indexes added:**
- `idx_users_email` on `users(email)`
- `idx_refresh_tokens_hash` on `refresh_tokens(token_hash)`
- `idx_refresh_tokens_user` on `refresh_tokens(user_id)`
- `idx_login_attempts_email_time` on `login_attempts(email, attempt_time)`
- `idx_repositories_owner` on `repositories(owner_id)`

### 9.4 Security Controls Implemented

| Control | Detail |
|---|---|
| No plaintext passwords | BCrypt hashing; `@JsonIgnore` on `passwordHash` |
| No secrets in responses | Tokens returned only on login/register/refresh; never echoed back |
| No secrets in logs | Password values excluded from log statements |
| JWT secret externalized | Configured via `JWT_SECRET` env var (`changeguard.security.jwt.secret`) |
| CORS | Configured in `WebMvcConfig` for `http://localhost:3000` |
| Consistent error responses | `401 Unauthorized` and `403 Forbidden` use standard `ErrorResponse` envelope |
| Input validation | `@Email`, `@Size(min=8, max=128)` on registration; `@NotBlank` on login |
| Token expiry enforcement | JWT `exp` claim validated on every request; expired tokens rejected |

### 9.5 Files Created

| File | Purpose |
|---|---|
| `backend/src/main/resources/db/migration/V2__init_auth_schema.sql` | Auth database schema |
| `backend/src/main/java/com/aichangeguard/security/model/User.java` | User domain record |
| `backend/src/main/java/com/aichangeguard/security/model/UserRole.java` | Role enum |
| `backend/src/main/java/com/aichangeguard/security/model/UserProfileResponse.java` | Profile DTO |
| `backend/src/main/java/com/aichangeguard/security/model/RegisterRequest.java` | Registration DTO |
| `backend/src/main/java/com/aichangeguard/security/model/LoginRequest.java` | Login DTO |
| `backend/src/main/java/com/aichangeguard/security/model/RefreshTokenRequest.java` | Refresh DTO |
| `backend/src/main/java/com/aichangeguard/security/model/AuthResponse.java` | Auth response DTO |
| `backend/src/main/java/com/aichangeguard/security/context/UserPrincipal.java` | Authenticated identity |
| `backend/src/main/java/com/aichangeguard/security/context/SecurityContext.java` | ThreadLocal context |
| `backend/src/main/java/com/aichangeguard/security/store/UserStore.java` | User persistence |
| `backend/src/main/java/com/aichangeguard/security/store/RefreshTokenStore.java` | Token persistence |
| `backend/src/main/java/com/aichangeguard/security/service/PasswordService.java` | BCrypt operations |
| `backend/src/main/java/com/aichangeguard/security/service/JwtTokenService.java` | JWT creation/validation |
| `backend/src/main/java/com/aichangeguard/security/service/BruteForceProtectionService.java` | Lockout logic |
| `backend/src/main/java/com/aichangeguard/security/service/AuthService.java` | Auth orchestration |
| `backend/src/main/java/com/aichangeguard/security/filter/JwtAuthenticationFilter.java` | HTTP filter |
| `backend/src/main/java/com/aichangeguard/security/api/AuthController.java` | Auth REST API |
| `backend/src/main/java/com/aichangeguard/security/api/AdminController.java` | Admin REST API |
| `backend/src/test/java/com/aichangeguard/security/api/AuthControllerTest.java` | 12 integration tests |
| `docs/API_CONVENTIONS.md` | API design conventions |

### 9.6 Files Modified

| File | Change |
|---|---|
| `backend/pom.xml` | Added `spring-security-crypto` dependency |
| `backend/src/main/resources/application.yml` | Added `changeguard.security.jwt.secret` and brute-force config |
| `backend/src/main/java/com/aichangeguard/repository/model/ManagedRepository.java` | Added `ownerId` field (13th constructor arg) |
| `backend/src/main/java/com/aichangeguard/repository/store/ManagedRepositoryStore.java` | Added `owner_id` to MERGE SQL and row mappers |
| `backend/src/main/java/com/aichangeguard/repository/service/RepositoryManagementService.java` | Added `checkOwnership()`, owner-filtered listing, SecurityContext integration |
| `docs/SECURITY_ARCHITECTURE.md` | Added Phase 14C authentication implementation details |
| `docs/05-OPERATIONS/BACKEND_READINESS_AUDIT.md` | Added Phase 14C section (this section) |

### 9.7 Tests Executed and Actual Results

**Command:** `mvn test`
**Outcome:** BUILD SUCCESS
**Results:** 247 tests run, 0 failures, 0 errors, 0 skipped

| Test Class | Tests | Status |
|---|---|---|
| `AuthControllerTest` (new) | 12 | ✅ All passed |
| All pre-existing test classes | 235 | ✅ All passed (zero regressions) |

**New test coverage:**
| Test | Validates |
|---|---|
| `registerSuccess` | Registration returns JWT, refresh token, user profile |
| `registerDuplicateEmailFails` | Duplicate email returns 400 |
| `loginSuccess` | Correct credentials return tokens |
| `loginInvalidCredentials` | Wrong password returns 401 |
| `bruteForceLockout` | 5 failures → 403 lockout |
| `getMeUnauthenticatedFails` | No token → 401 |
| `getMeAuthenticatedSuccess` | Valid token → user profile |
| `invalidTokenRejected` | Malformed token → 401 |
| `refreshTokenSuccess` | Token rotation works; old token revoked |
| `logoutInvalidatesTokens` | Access + refresh tokens invalidated |
| `roleBasedAuthorization` | USER → 403; ADMIN → 200 on admin endpoint |
| `resourceOwnershipEnforcement` | Owner A can access; Intruder B gets 403; Owner A can delete |

### 9.8 Remaining Security Gaps

1. **Multi-instance access token revocation:** In-memory signature revocation set does not replicate across instances. Acceptable for single-instance deployment; requires Redis or shared store for horizontal scaling.
2. **Rate limiting on public endpoints:** Registration and login endpoints are protected by brute-force lockout per email, but do not have global rate limiting (IP-based) to prevent distributed attacks.
3. **Email verification:** No email verification flow for registration. Users can register with any email address.
4. **Password reset:** No password reset / forgot-password flow.
5. **GitHub OAuth integration:** User authentication is email/password only. GitHub OAuth login is a future option.
6. **Audit logging:** Login successes and failures are logged but not persisted to a dedicated audit table.
7. **HTTPS enforcement:** No TLS termination configured in Spring Boot (expected to be handled by reverse proxy in production).

### 9.9 Recommended Next Phase

**Phase 15: Frontend API Integration & Live Dashboard Connection**
- Connect Next.js frontend pages to backend REST APIs
- Implement frontend authentication flow (login, register, token management)
- Replace mock data with real backend data
- Verify end-to-end user workflows

