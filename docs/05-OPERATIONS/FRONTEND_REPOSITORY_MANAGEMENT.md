# AI ChangeGuard — Frontend Repository Management

**Phase:** 18 — Prompt 22  
**Status:** Complete  
**Build:** ✅ Passing

---

## 1. Implemented Pages & Components

### Pages

| Route | File | Description |
|-------|------|-------------|
| `/repositories` | `src/app/repositories/page.tsx` | Full repository listing with search, add, delete |
| `/repositories/[id]` | `src/app/repositories/[id]/page.tsx` | Repository detail, branches, settings |

### Components (inline, within pages)

| Component | Location | Purpose |
|-----------|----------|---------|
| `RepositoryCard` | `repositories/page.tsx` | Card for each repository in the list grid |
| `AddRepositoryDialog` | `repositories/page.tsx` | Modal dialog for registering a new repository |
| `DeleteConfirm` | `repositories/page.tsx` | Modal for confirming quick removal from list page |
| `SettingsForm` | `repositories/[id]/page.tsx` | Full settings editor with live save |
| `DeleteDialog` | `repositories/[id]/page.tsx` | Full confirmation dialog on the detail page |

---

## 2. API Endpoints Integrated

| Method | Endpoint | Used In |
|--------|----------|---------|
| `GET` | `/api/v1/repositories?search={q}` | Repositories list page (server-side search) |
| `POST` | `/api/v1/repositories` | Add Repository dialog |
| `GET` | `/api/v1/repositories/{id}` | Repository detail page |
| `DELETE` | `/api/v1/repositories/{id}` | List and detail pages |
| `GET` | `/api/v1/repositories/{id}/branches` | Branches tab (lazy-loaded on tab activation) |
| `GET` | `/api/v1/repositories/{id}/settings` | Settings tab |
| `PUT` | `/api/v1/repositories/{id}/settings` | Settings form save |

**New API functions added to `src/lib/api.ts`:**
- `listRepositories(search?)`
- `registerRepository(request)`
- `getRepository(id)`
- `deleteRepository(id)`
- `listRepositoryBranches(id)`
- `getRepositorySettings(id)`
- `updateRepositorySettings(id, settings)`

**New types added to `src/lib/types.ts`:**
- `ManagedRepository`
- `RepositorySettingsDto`
- `RegisterRepositoryRequest`

---

## 3. User Workflows

### View Repositories
1. Navigate to `/repositories`.
2. Backend `GET /api/v1/repositories` is called.
3. Repository cards display name, path, branch, status badge, risk badge, and last analysis date.
4. Loading skeleton is shown during fetch; error card with retry on failure; empty state with Register CTA when no repositories exist.

### Search Repositories
1. Type in the search box — input is debounced (300 ms).
2. `GET /api/v1/repositories?search=<query>` is called (server-side filtering).
3. Results update in place; a clear (×) button resets the search.

### Register a Repository
1. Click **Register Repository** button.
2. Modal dialog opens with fields: Name (required), Repository Path (required), Default Branch, Description.
3. On submit, `POST /api/v1/repositories` is called with `{ name, repositoryPath, defaultBranch, description }`.
4. On success, the new repository is prepended to the list without a full reload.
5. On failure, the specific error (409 Conflict, 400 Validation, 403 Forbidden, network error) is shown inline.

### View Repository Detail
1. Click **Inspect** on a repository card → `/repositories/{id}`.
2. `GET /api/v1/repositories/{id}` and `GET /api/v1/repositories/{id}/settings` are called.
3. Three tabs: **Overview** (metadata + last analysis), **Branches** (lazy-loaded), **Settings** (live editable form).

### View Branches
1. Click the **Branches** tab on the detail page.
2. `GET /api/v1/repositories/{id}/branches` is called on first activation.
3. Results show each branch name with a "default" badge for the default branch.
4. Refresh button available; empty state shown if backend returns no branches.

### Edit Settings
1. Click the **Settings** tab on the detail page.
2. All backend-supported fields are shown:
   - Default branch
   - Auto-analyse PRs (toggle)
   - Low / moderate risk thresholds
   - Max directory depth
   - Max file inspection count
   - Test timeout (seconds)
   - Excluded paths (add/remove)
3. Click **Save Settings** → `PUT /api/v1/repositories/{id}/settings`.
4. Success confirmation shown inline; error shown inline on failure.

> [!IMPORTANT]
> Only settings fields returned by `GET /api/v1/repositories/{id}/settings` and accepted by `PUT` are shown. No invented or undocumented settings are presented.

### Remove a Repository
- **From list page:** Click the trash icon on a card → confirmation modal → `DELETE /api/v1/repositories/{id}` → item removed from list.
- **From detail page:** Click **Remove** button → full confirmation dialog with warning → `DELETE /api/v1/repositories/{id}` → redirected to `/repositories`.
- Ownership/authorization errors (403) are reported with a specific message.

---

## 4. Error Handling

| Error | Handling |
|-------|---------|
| Network failure | `ApiClientError` with `status: 0` / `NETWORK_ERROR` — user-facing message shown |
| `401 Unauthorized` | Intercepted by `fetchApi` → token refresh attempted → on failure, user redirected to `/login` |
| `403 Forbidden` | Specific message: "You do not have permission…" |
| `404 Not Found` | Detail page shows "Repository not found. It may have been removed." |
| `409 Conflict` | Add dialog: "A repository with this name or path is already registered." |
| `400 Bad Request` | Add dialog: validation error message from backend surfaced verbatim |
| Backend unavailable | Catch-all error message with Retry button |
| Settings load failure | Non-fatal — settings tab shows retry CTA |
| Branches load failure | Non-fatal — branches tab shows error with retry option |

---

## 5. Test & Build Results

| Check | Result |
|-------|--------|
| `npx tsc --noEmit` | ✅ 0 errors |
| `npx next lint` | ✅ No ESLint warnings or errors |
| `npx next build` | ✅ Exit code 0 — production build successful |

**Build output summary:**
```
Route (app)                              Size     First Load JS
├ ○ /repositories                        6.19 kB         113 kB
├ ƒ /repositories/[id]                   7.22 kB         114 kB
```

- `/repositories` is statically prerendered (no server-side data requirements at build time).
- `/repositories/[id]` is dynamic (server-rendered on demand; uses dynamic `[id]` route segment).

---

## 6. Missing Backend Dependencies

The existing backend fully supports all required endpoints. No backend changes are needed for this phase.

However, the following are noted for completeness:

| Item | Notes |
|------|-------|
| **GitHub repository listing** | No endpoint exists to list repositories available from a connected GitHub installation. The Add dialog therefore uses a manual path-entry form rather than a GitHub repository picker. This is correct — the backend ingests repositories by filesystem path, not GitHub clone URLs. |
| **`repositoryPath` vs `gitUrl`** | The `FRONTEND_API_REFERENCE.md` previously documented `gitUrl` as the POST field. The actual backend uses `repositoryPath`. The API reference has been updated to reflect the actual contract. |
| **Pagination** | `GET /api/v1/repositories` returns all results without pagination. If the repository count grows large, a `page`/`size` query param should be added to the backend and reflected here. |

---

## 7. Remaining Limitations

1. **No GitHub repository picker** — Users must know the absolute server-side filesystem path of the repository. This is by design given the current backend architecture (local path inspection, not GitHub clone).
2. **Branch availability** — `GET /api/v1/repositories/{id}/branches` depends on the backend being able to read the filesystem path. If the path is unavailable on the backend host, an empty array or error will be returned.
3. **Analysis history** — The detail page shows only the most recent analysis summary (risk level, score, date) stored in `ManagedRepository`. Full analysis run history is not surfaced here (Phase 19 / Risk Analysis History page).
4. **Pull request list** — Not implemented in this phase per prompt restrictions.
5. **Real-time updates** — Repository status and analysis results are not live-updated; users must click **Refresh** to get the latest data.

---

## 8. Files Created / Modified

| File | Change |
|------|--------|
| `src/lib/types.ts` | Added `ManagedRepository`, `RepositorySettingsDto`, `RegisterRepositoryRequest` types |
| `src/lib/api.ts` | Added 7 repository API functions; updated import list |
| `src/app/repositories/page.tsx` | Full rewrite — live backend integration, search, add dialog, delete confirmation, loading/empty/error states |
| `src/app/repositories/[id]/page.tsx` | **New file** — repository detail page with Overview / Branches / Settings tabs |
| `docs/05-OPERATIONS/FRONTEND_REPOSITORY_MANAGEMENT.md` | **New file** — this document |

---

*Report generated by Antigravity — AI ChangeGuard Phase 18.*

