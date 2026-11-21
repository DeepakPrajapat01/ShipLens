# AI ChangeGuard — Frontend GitHub Onboarding Specification

**Document Version:** 1.0  
**Phase:** Phase 17 — GitHub Onboarding Frontend  
**Related Documents:**
- `docs/GITHUB_INTEGRATION.md`
- `docs/SECURITY_ARCHITECTURE.md`
- `docs/05-OPERATIONS/FRONTEND_API_REFERENCE.md`
- `docs/05-OPERATIONS/FRONTEND_AUTHENTICATION.md`

---

## 1. Executive Summary

This document specifies the frontend architecture, UX flows, security boundaries, and backend REST integration contracts for GitHub App onboarding in AI ChangeGuard.

The GitHub onboarding experience enables authenticated developers and organization administrators to connect their GitHub accounts or organizations via the AI ChangeGuard GitHub App. Once installed, AI ChangeGuard receives pull request webhooks and automates JavaParser AST impact analysis and Docker test execution.

---

## 2. Onboarding Flow & Architecture

### User Flow Sequence

```mermaid
sequenceDiagram
    actor User as Authenticated Developer
    participant UI as Next.js Frontend (/onboarding/github)
    participant API as ChangeGuard Backend (:8080)
    participant GH as GitHub (github.com)

    User->>UI: Navigate to /onboarding/github
    UI->>API: GET /api/v1/integrations/github/status (Bearer JWT)
    API-->>UI: 200 OK { connected: false }
    UI->>User: Display "Connect GitHub" call-to-action

    User->>UI: Click "Connect GitHub App"
    UI->>API: GET /api/v1/integrations/github/install-url
    API-->>UI: 200 OK { installUrl: "https://github.com/apps/..." }
    UI->>GH: External redirect to GitHub App installation page

    Note over User,GH: User selects account & authorized repositories on GitHub
    GH->>API: Webhook (event: installation, action: created) [HMAC-SHA256 verified]
    API->>API: GitHubInstallationManager records installation & repo whitelist
    GH->>UI: Browser redirect to /onboarding/github/callback?installation_id=...&setup_action=install

    UI->>API: POST /api/v1/integrations/github/verify { installationId, setupAction }
    API-->>UI: 200 OK { verified: true, status: "ACTIVE", installation: { ... } }
    UI->>User: Display "Connected Successfully!" + "Proceed to Repositories"
```

---

## 3. Pages and Components Implemented

| Path | Component | Description |
|------|-----------|-------------|
| `/onboarding/github` | `GitHubOnboardingPage` | Primary onboarding overview, connection status card, authorized repository list, security guarantees, and disconnect actions. |
| `/onboarding/github/callback` | `GitHubCallbackPage` | Dedicated callback handler for GitHub redirects, verifying `installation_id` against backend with `<React.Suspense>` boundary. |
| `/repositories` | `RepositoriesPage` | Added quick-action banner and header action linking to `/onboarding/github`. |
| `/settings` | `SettingsPage` | Added direct link to `/onboarding/github` from the GitHub App configuration section. |
| `components/layout/sidebar.tsx` | `Sidebar` | Added "GitHub App" navigation entry with Github icon. |
| `lib/api.ts` | API Client | Implemented `getGitHubConnectionStatus`, `getGitHubInstallUrl`, `verifyGitHubInstallation`, and `disconnectGitHubInstallation`. |
| `lib/types.ts` | Data Models | Defined `GitHubInstallationStatus`, `GitHubInstallUrlResponse`, `GitHubInstallationVerifyRequest`, `GitHubInstallationVerifyResponse`. |
| `middleware.ts` | Route Guard | Protected `/onboarding/:path*` ensuring unauthenticated visits redirect to `/login?from=...`. |

---

## 4. Error Handling Matrix

| Scenario | Trigger | Frontend Handling | User Recovery Action |
|----------|---------|-------------------|----------------------|
| **Installation Cancelled** | User cancels at GitHub (`error=access_denied`) | Displays amber warning card explaining no permissions were granted | "Retry Connection" button or "Return to Dashboard" |
| **Invalid Callback** | Missing or non-numeric `installation_id` without error | Displays rose error card indicating malformed callback parameters | "Start GitHub Onboarding" button |
| **Session Expired** | 401 Unauthorized during callback verification | Displays authentication required card | "Log In & Resume Verification" (preserves `from` return URL) |
| **Backend Endpoint Pending** | 404 Not Found on `GET /status` or `POST /verify` | Displays informational notice explaining backend REST API requirement | Shows exact endpoint contract and links to repositories |
| **Missing Installation** | Backend returns `verified: false` / `NOT_FOUND` | Displays error explaining backend has not received webhook yet | "Retry Verification" button |
| **Insufficient Permissions** | 403 Forbidden from backend | Displays access restricted error message | Contact administrator or retry with proper tenant permissions |
| **Backend Connection Failure** | Network error / backend offline | Displays connection notice with retry button | "Retry Verification" button |

---

## 5. Security & Boundary Compliance

1. **Zero Secret Handling in Browser:**
   - Private key PEM material (`changeguard.github.private-key-pem`) and webhook secrets (`changeguard.github.webhook-secret`) remain strictly in backend environment variables.
   - Frontend never requests, accesses, or caches GitHub App private credentials.

2. **No Untrusted Client Assertions:**
   - The browser never establishes a "connected" status based purely on URL query parameters.
   - The callback page treats `installation_id` from the URL as untrusted until verified by the backend (`verifyGitHubInstallation`).

3. **Session Authentication Enforcement:**
   - `/onboarding/:path*` is enforced via Next.js `middleware.ts` checking `cg_access_token` and `cg_refresh_token`.
   - All API client calls attach `Authorization: Bearer <token>`.

4. **No Direct GitHub Token Issuance to Frontend:**
   - Short-lived installation access tokens are generated exclusively on the backend for Git operations.

---

## 6. Missing Backend Requirements (Documented for Follow-up Phase)

The backend (`GitHubInstallationManager`) currently handles incoming GitHub webhooks (`POST /api/v1/integrations/github/webhook`) but lacks the following authenticated REST endpoints for client consumption:

1. **`GET /api/v1/integrations/github/status`**
   - Returns active installation details, repository selection mode, and permitted repository list for the authenticated tenant.
2. **`GET /api/v1/integrations/github/install-url`**
   - Returns the preconfigured GitHub App installation URL (`https://github.com/apps/{app-slug}/installations/new`).
3. **`POST /api/v1/integrations/github/verify`**
   - Verifies an installation ID against recorded installations in `GitHubInstallationManager` and binds it to the authenticated user's tenant.
4. **`DELETE /api/v1/integrations/github/installations/{id}`**
   - Revokes tenant association and invalidates stored installation metadata.

