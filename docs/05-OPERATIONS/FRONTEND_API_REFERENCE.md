# AI ChangeGuard — Frontend API Reference

**Version:** 1.0  
**Scope:** Backend REST endpoints for frontend integration  
**Base URL:** `http://localhost:8080` (or `NEXT_PUBLIC_API_URL`)  
**Specification:** Implements [API_CONVENTIONS.md](../API_CONVENTIONS.md)

---

## 1. Authentication & Session

All protected endpoints require `Authorization: Bearer <access_token>`.

### Register User
- **Method:** `POST /api/v1/auth/register`
- **Auth:** Public
- **Request Body:**
  ```json
  {
    "email": "developer@example.com",
    "password": "Password123!",
    "name": "Jane Developer"
  }
  ```
- **Response (`201 Created`):**
  ```json
  {
    "accessToken": "eyJhbGciOi...",
    "refreshToken": "7f8b9c...",
    "tokenType": "Bearer",
    "expiresInSeconds": 900,
    "user": {
      "id": "usr-12345",
      "email": "developer@example.com",
      "name": "Jane Developer",
      "role": "ROLE_USER",
      "createdAt": "2026-11-04T12:00:00Z"
    }
  }
  ```

### Login
- **Method:** `POST /api/v1/auth/login`
- **Auth:** Public
- **Request Body:**
  ```json
  {
    "email": "developer@example.com",
    "password": "Password123!"
  }
  ```
- **Response (`200 OK`):** `AuthResponse` (same structure as Register).

### Refresh Token
- **Method:** `POST /api/v1/auth/refresh`
- **Auth:** Public
- **Request Body:**
  ```json
  {
    "refreshToken": "7f8b9c..."
  }
  ```
- **Response (`200 OK`):** `AuthResponse`.

### Logout
- **Method:** `POST /api/v1/auth/logout`
- **Auth:** Bearer Token (optional body with `refreshToken`)
- **Response (`200 OK`):**
  ```json
  {
    "message": "Logged out successfully"
  }
  ```

### Current User Profile
- **Method:** `GET /api/v1/auth/me`
- **Auth:** Bearer Token
- **Response (`200 OK`):**
  ```json
  {
    "id": "usr-12345",
    "email": "developer@example.com",
    "name": "Jane Developer",
    "role": "ROLE_USER",
    "createdAt": "2026-11-04T12:00:00Z"
  }
  ```

---

## 2. Dashboard

### Aggregated Dashboard Metrics
- **Method:** `GET /api/v1/dashboard/stats`
- **Auth:** Bearer Token
- **Response (`200 OK`):**
  ```json
  {
    "totalRepositories": 5,
    "activePullRequests": 8,
    "totalAnalysisRuns": 42,
    "highRiskRuns": 3,
    "moderateRiskRuns": 9,
    "lowRiskRuns": 28,
    "indeterminateRiskRuns": 2,
    "averageDurationMs": 4250,
    "passRatePercent": 92.5,
    "generatedAt": "2026-11-04T16:00:00Z"
  }
  ```

### Recent Activity Feed
- **Method:** `GET /api/v1/dashboard/activity?limit=20`
- **Auth:** Bearer Token
- **Query Params:** `limit` (integer, default: 20)
- **Response (`200 OK`):**
  ```json
  [
    {
      "id": "act-1",
      "type": "ANALYSIS_COMPLETED",
      "title": "Analysis completed for PR #42",
      "description": "High risk detected due to API breaking change",
      "repositoryId": "repo-order-service",
      "repositoryName": "retail-order-service",
      "runId": "run-8f3a9e1b-41",
      "prNumber": 42,
      "riskLevel": "HIGH",
      "timestamp": "2026-11-04T15:55:00Z"
    }
  ]
  ```

---

## 3. Repositories

### List Repositories
- **Method:** `GET /api/v1/repositories?search={query}`
- **Auth:** Bearer Token
- **Response (`200 OK`):** `List<ManagedRepository>`

### Register Repository
- **Method:** `POST /api/v1/repositories`
- **Auth:** Bearer Token
- **Request Body:**
  ```json
  {
    "name": "retail-order-service",
    "repositoryPath": "/home/user/workspace/retail-order-service",
    "defaultBranch": "main",
    "description": "Optional description"
  }
  ```
  > **Note:** `repositoryPath` is the absolute filesystem path accessible by the backend server. `gitUrl` is not supported — the backend inspects local Maven project directories.
- **Response (`201 Created`):** `ManagedRepository`

### Repository Details, Branches & Settings
- `GET /api/v1/repositories/{id}` -> `ManagedRepository`
- `DELETE /api/v1/repositories/{id}` -> `204 No Content`
- `GET /api/v1/repositories/{id}/branches` -> `List<String>`
- `GET /api/v1/repositories/{id}/settings` -> `RepositorySettingsDto`
- `PUT /api/v1/repositories/{id}/settings` -> `RepositorySettingsDto`

---

## 4. Pull Requests & Analysis Runs

### List Pull Requests
- **Method:** `GET /api/v1/pull-requests?repositoryId={id}&state={open|closed|all}`
- **Auth:** Bearer Token
- **Response (`200 OK`):** `List<PullRequestSummaryDto>`

### Pull Request Details
- **Method:** `GET /api/v1/pull-requests/{id}`
- **Auth:** Bearer Token
- **Response (`200 OK`):** `PullRequestDetailDto`

### Trigger Pull Request Analysis
- **Method:** `POST /api/v1/pull-requests/{id}/trigger-analysis`
- **Auth:** Bearer Token
- **Response (`202 Accepted`):** `AnalysisRun`

### Submit Standalone Analysis
- **Method:** `POST /api/v1/analysis`
- **Auth:** Bearer Token
- **Request Body:** `AnalysisRequest`
- **Response (`202 Accepted`):** `AnalysisRun`

### Analysis Run Details & Sub-resources
- `GET /api/v1/analysis/{runId}` -> `AnalysisRun`
- `GET /api/v1/analysis/{runId}/stages` -> `List<AnalysisStageDetailDto>`
- `GET /api/v1/analysis/{runId}/report` -> `UnifiedAnalysisReport`
- `GET /api/v1/analysis/{runId}/findings?category=&severity=&confidence=&search=` -> `AnalysisFindingsDto`
- `GET /api/v1/analysis/{runId}/graph?changedOnly=false` -> `DependencyGraphDto`
- `GET /api/v1/analysis/{runId}/tests` -> `TestIntelligenceDto`
- `POST /api/v1/analysis/{runId}/cancel` -> `AnalysisRun`

---

## 5. GitHub Integration & Onboarding

### GitHub Connection Status
- **Method:** `GET /api/v1/integrations/github/status`
- **Auth:** Bearer Token
- **Response (`200 OK`):**
  ```json
  {
    "connected": true,
    "installationId": 1049281,
    "accountLogin": "octocat-org",
    "accountType": "Organization",
    "repositorySelection": "all",
    "repositoryCount": 12,
    "permittedRepositories": [
      "octocat-org/order-service",
      "octocat-org/payment-gateway"
    ],
    "createdAt": "2026-11-12T14:30:00Z",
    "updatedAt": "2026-11-12T15:00:00Z"
  }
  ```
- **Disconnected Response (`200 OK`):**
  ```json
  {
    "connected": false
  }
  ```

### Installation URL Generation
- **Method:** `GET /api/v1/integrations/github/install-url`
- **Auth:** Bearer Token
- **Response (`200 OK`):**
  ```json
  {
    "installUrl": "https://github.com/apps/ai-changeguard/installations/new",
    "appId": "1049281",
    "appName": "ai-changeguard"
  }
  ```

### Installation Verification (Callback)
- **Method:** `POST /api/v1/integrations/github/verify`
- **Auth:** Bearer Token
- **Request Body:**
  ```json
  {
    "installationId": 1049281,
    "setupAction": "install"
  }
  ```
- **Response (`200 OK`):**
  ```json
  {
    "verified": true,
    "status": "ACTIVE",
    "installation": {
      "connected": true,
      "installationId": 1049281,
      "accountLogin": "octocat-org",
      "accountType": "Organization",
      "repositorySelection": "all",
      "repositoryCount": 12
    },
    "message": "GitHub App installation verified and associated with user tenant."
  }
  ```

### Disconnect GitHub Installation
- **Method:** `DELETE /api/v1/integrations/github/installations/{installationId}`
- **Auth:** Bearer Token
- **Response (`204 No Content`)**

---

## 6. Standard Error Envelope

All error responses from `/api/v1/*` conform to:
```json
{
  "code": "INVALID_REQUEST",
  "message": "Human readable explanation",
  "correlationId": "req-12345",
  "timestamp": "2026-11-04T12:00:00Z"
}
```
StatusCodes: `400` (INVALID_REQUEST), `401` (UNAUTHORIZED), `403` (FORBIDDEN), `404` (NOT_FOUND), `409` (CONFLICT), `500` (INTERNAL_ERROR).

