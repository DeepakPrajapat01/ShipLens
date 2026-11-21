# Frontend Authentication & Session Management (Phase 16 — Prompt 20)

**Date:** November 2026  
**Status:** Implemented and Verified  
**Package:** `frontend/` (Next.js 14 App Router, TypeScript, Tailwind CSS)

---

## 1. Overview

Frontend authentication integrates directly with the AI ChangeGuard Spring Boot REST API (`/api/v1/auth/*`), implementing:
- User login (`/login`) with email and password.
- User registration (`/register`) with display name, email, and password confirmation.
- Concurrent-safe JWT token refresh on 401 Unauthorized responses.
- Client and server-side route guarding redirecting unauthenticated users to `/login`.
- Session state restoration on page reload.
- Full session invalidation and cleanup on logout.

---

## 2. Integrated Backend Endpoints

| Endpoint | Method | Request DTO | Response DTO | Purpose |
|---|---|---|---|---|
| `/api/v1/auth/login` | `POST` | `LoginRequest` (`email`, `password`) | `AuthResponse` | Authenticates user and returns JWT access + refresh tokens. |
| `/api/v1/auth/register` | `POST` | `RegisterRequest` (`email`, `password`, `displayName`) | `AuthResponse` | Creates user account with `ROLE_USER` and returns tokens. |
| `/api/v1/auth/refresh` | `POST` | `RefreshTokenRequest` (`refreshToken`) | `AuthResponse` | Rotates refresh token and issues a fresh 15-minute access token. |
| `/api/v1/auth/logout` | `POST` | `RefreshTokenRequest` (optional) | `Map<String, String>` | Revokes access/refresh tokens in backend store. |
| `/api/v1/auth/me` | `GET` | — (Bearer Token) | `UserProfileResponse` | Retrieves authenticated user profile and permissions. |

---

## 3. Session Architecture & Token Storage Strategy

### Token Storage Strategy
The backend returns access and refresh tokens as JSON fields in `AuthResponse`. The frontend stores tokens in synchronized dual storage:
1. **`localStorage`**: Kept under `cg_access_token`, `cg_refresh_token`, and `cg_user` for browser client-side REST API calls (`Authorization: Bearer <token>`).
2. **Browser Cookies**: `cg_access_token` (15 min TTL) and `cg_refresh_token` (7 days TTL) set with `SameSite=Lax` and `Secure` (when running over HTTPS). This enables Next.js server-side edge middleware (`middleware.ts`) to immediately evaluate authentication status and redirect unauthenticated requests before rendering protected page shells.

### Security Considerations & Backend Contract Limitations
- **HttpOnly Cookies**: The backend currently issues tokens strictly via JSON response bodies rather than setting `Set-Cookie: ...; HttpOnly`. In decoupled cross-origin or API-driven architectures, browser-side JavaScript requires access to the token to supply `Authorization: Bearer <token>` headers.
- **Limitation Documented**: If the deployment topology transitions to a unified reverse-proxy (e.g. Next.js rewriting `/api/*` to the backend), the backend or Next.js BFF can transition to strict `HttpOnly; Secure; SameSite=Strict` cookies, preventing any client script access to refresh tokens.
- **XSS Mitigation**: Input fields are strictly validated, tokens are never rendered in DOM nodes or templates, and no third-party tracking scripts exist.
- **Concurrent Refresh Deduplication**: `api.ts` maintains a shared `refreshPromise` to ensure that multiple simultaneous 401 responses trigger exactly one `/api/v1/auth/refresh` request, preventing refresh token invalidation race conditions.

---

## 4. Route Protection Matrix

| Route | Type | Unauthenticated Behavior | Authenticated Behavior |
|---|---|---|---|
| `/login` | Public | Render login form | Redirect to `/` |
| `/register` | Public | Render registration form | Redirect to `/` |
| `/` (Overview) | Protected | Redirect to `/login?from=/` | Render dashboard shell |
| `/repositories` | Protected | Redirect to `/login?from=/repositories` | Render repositories view |
| `/pull-requests` | Protected | Redirect to `/login?from=/pull-requests` | Render pull requests view |
| `/risk-analysis` | Protected | Redirect to `/login?from=/risk-analysis` | Render analysis history |
| `/dependency-graph` | Protected | Redirect to `/login?from=/dependency-graph` | Render dependency graph |
| `/settings` | Protected | Redirect to `/login?from=/settings` | Render settings view |

---

## 5. Files Created and Modified

### Created
- `frontend/src/app/login/page.tsx` — Login view with show/hide password, validation, and error banner.
- `frontend/src/app/register/page.tsx` — Registration view with password confirmation and input validation.
- `frontend/src/lib/auth-storage.ts` — Synchronized cookie and localStorage manager.
- `frontend/src/lib/auth-context.tsx` — React context provider for authentication state and user session.
- `frontend/src/middleware.ts` — Next.js Edge route guard protecting private endpoints.

### Modified
- `frontend/src/lib/types.ts` — Added `UserProfileResponse`, `AuthResponse`, `LoginRequest`, `RegisterRequest`, and `RefreshTokenRequest`.
- `frontend/src/lib/api.ts` — Integrated token injection, concurrency-safe token refresh, and auth endpoints.
- `frontend/src/app/layout.tsx` — Wrapped application with `<AuthProvider>`.
- `frontend/src/components/layout/app-shell.tsx` — Added client-side session guard and unstyled wrapper for auth routes.
- `frontend/src/components/layout/header.tsx` — Integrated real user profile display (initials, name, email) and sign out action.
- `docs/05-OPERATIONS/FRONTEND_API_REFERENCE.md` — Verified and updated DTO field mappings.

