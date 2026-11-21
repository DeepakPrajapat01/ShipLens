# AI ChangeGuard — Settings & Notifications UI

## Overview

The **Settings & Notifications UI** provides authenticated users with a centralized interface to view verified account credentials, configure client-side notification routing preferences, manage application themes and dashboard limits, review security and session details, and track real-time operational alerts streamed from the backend analysis engine.

---

## Routes & Navigation

- **Settings Page:** `/settings`
- **Notifications Center:** `/notifications`
- **Header Dropdown:** Interactive notification panel accessible via the Bell icon in the main top header with an unread badge indicator.
- **Sidebar Integration:** Both pages are reachable from the platform sidebar and top navigation breadcrumbs.

---

## Backend API Endpoints & Data Sources

The implementation strictly consumes verified Spring Boot backend REST endpoints without inventing any new contracts:

| Endpoint | Method | Response Contract | Usage |
|---|---|---|---|
| `/api/v1/auth/me` | `GET` | `UserProfileResponse` | Authenticated user profile (ID, display name, email, role, creation timestamp). |
| `/api/v1/dashboard/activity` | `GET` | `List<DashboardActivityItem>` | Chronological feed of real operational events (analysis completed/failed, risk warnings, PR synchronizations). |
| `/api/v1/auth/logout` | `POST` | `Map<String, String>` | Invalidation of active JWT refresh tokens upon session termination. |
| `/api/v1/repositories/{id}/settings` | `GET` / `PUT` | `RepositorySettingsDto` | Backend-persisted per-repository threshold overrides linked from Engine Defaults tab. |

### Data Models

```typescript
export interface UserProfileResponse {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
}

export interface DashboardActivityItem {
  id: string;
  type: string;
  title: string;
  description?: string | null;
  repositoryId?: string | null;
  repositoryName?: string | null;
  runId?: string | null;
  prNumber?: number | null;
  riskLevel?: RiskLevel | null;
  timestamp: string;
}
```

---

## Implemented Screens & Components

### 1. Settings Interface (`/settings`)

Structured into 5 tabs:

1. **Account Profile (`account`):**
   - Displays authenticated user details (`displayName`, `email`, `id`, `role`, and registration date).
   - Clear architectural notice explaining that profile edits and password updates are governed by Spring Security identity provider configurations.
2. **Notification Preferences (`notifications`):**
   - Toggles for Analysis Run Completed, Pipeline Failures & Container Errors, High-Risk Change Block Warnings, and GitHub Pull Request Synchronization.
   - Client-side storage via `saveNotificationPreferences()` with immediate save feedback.
   - Explicit architectural disclosure stating that server-side notification webhooks and email subscriptions are planned for future backend phases.
3. **Application Preferences (`preferences`):**
   - Theme Mode: Dark (Default), Light, or System-synchronized.
   - Dashboard activity feed limit (10, 25, 50, 100 items).
   - Graph view defaults (auto-enable changed subgraph by default).
4. **Security & Session (`security`):**
   - Session status, token type (`Bearer JWT HMAC-SHA256`), refresh token deduplication policy.
   - Role-based authorization badge (`ROLE_USER` / `ROLE_ADMIN`).
   - "Terminate Active Session" button that calls `logout()` (`POST /api/v1/auth/logout`) and clears tokens.
5. **Engine Defaults (`engine`):**
   - Global risk score thresholds: HIGH risk (&ge; 50), MODERATE risk (&ge; 25).
   - Direct link to per-repository settings where thresholds are persisted to the backend via `PUT /api/v1/repositories/{id}/settings`.

### 2. Notifications Center (`/notifications`)

- **Feed Source:** Live operational events from `GET /api/v1/dashboard/activity?limit=50`.
- **Search & Categories:**
  - Real-time search by title, description, or repository name.
  - Category filters: All Categories, Risk Alerts & Blocks, Analysis Runs, Pull Request Updates.
  - "Unread Only" filter toggle.
- **Actions:**
  - "Mark Read" per item.
  - "Mark All Read" bulk action.
  - "Clear read marks" action.
  - Refresh action.
- **Card Metadata & Cross-Linking:**
  - Color-coded icons (Flame for high risk, CheckCircle2 for clean completion, XCircle for failure).
  - Direct links to Risk Report (`/risk-analysis?runId={runId}`) and Repository (`/repositories/{repoId}`).
  - Relative time and exact localized timestamp.

### 3. Header Notification Dropdown (`NotificationDropdown`)

- Integrated directly into the main application header.
- Displays an unread badge indicator (e.g. `9+` or red count).
- Shows the 10 most recent operational alerts with relative timestamps.
- "Mark all read" quick button.
- "View All Notifications & Alerts" link navigating to `/notifications`.
- Listens to cross-component storage events to synchronize unread counts immediately.

---

## Files Created & Modified

| File | Status | Description |
|---|---|---|
| `frontend/src/app/settings/page.tsx` | Modified (Replaced) | Implemented full tabbed Settings page covering Account, Notifications, Preferences, Security, and Engine Defaults. |
| `frontend/src/app/notifications/page.tsx` | Created | Complete Notifications Center with live backend feed, search, category filters, unread management, and deep links. |
| `frontend/src/components/layout/notification-dropdown.tsx` | Created | Interactive header notification popover with real-time unread counter and quick navigation. |
| `frontend/src/lib/notification-storage.ts` | Created | Reactive storage utility for notification read state, preference management, and cross-tab event synchronization. |
| `frontend/src/components/layout/header.tsx` | Modified | Integrated `NotificationDropdown` in place of the static bell icon; added route title mapping for `/notifications`. |
| `frontend/src/middleware.ts` | Modified | Added `/notifications/:path*` to the authenticated routes matcher. |
| `docs/05-OPERATIONS/FRONTEND_SETTINGS_NOTIFICATIONS.md` | Created | Documentation of settings and notifications architecture and validation results. |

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
  ✓ Generating static pages (16/16)
  Routes:
    ├ ○ /notifications (5.88 kB, 113 kB First Load JS)
    ├ ○ /settings      (6.9 kB, 114 kB First Load JS)
  Exit code: 0
  ```

---

## Limitations & Missing Backend Dependencies

1. **User Profile Mutations:** The backend provides `GET /api/v1/auth/me` to read identity, but does not currently expose `PUT /api/v1/auth/profile` or a password modification endpoint; account information is displayed in a verified read-only state.
2. **Server-Side Notification Queue:** The backend does not currently have a dedicated `/api/v1/notifications` persistence table or mutable read/unread endpoints. Notifications are derived live from `GET /api/v1/dashboard/activity`, and read states are maintained in client storage with clear architectural boundary disclosures.

