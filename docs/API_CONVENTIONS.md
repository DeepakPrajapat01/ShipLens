# API Conventions

**Version:** 1.0  
**Applies to:** AI ChangeGuard Backend REST API (`/api/v1/`)  
**Last Updated:** November 2026

---

## 1. URL Structure

All backend REST endpoints are versioned under `/api/v1/`.

```
http://localhost:8080/api/v1/{resource}[/{id}][/{sub-resource}]
```

**Examples:**
- `POST /api/v1/auth/register`
- `GET /api/v1/repositories/{id}/branches`
- `GET /api/v1/analysis/{runId}/report`

Do not omit the `/api/v1/` prefix. Version bumps (`/api/v2/`) are introduced only for breaking changes and require a Technical Decision record.

---

## 2. Authentication

### Bearer Token (JWT)

All protected endpoints require an `Authorization` header containing a Bearer access token obtained from `POST /api/v1/auth/login` or `POST /api/v1/auth/register`.

```
Authorization: Bearer <access_token>
```

**Token characteristics:**
- Format: HMAC-SHA256 signed JWT
- Expiry: 15 minutes (`expiresInSeconds: 900`)
- Payload claims: `sub` (user ID), `email`, `role`, `iat`, `exp`

### Public Endpoints

The following endpoints do **not** require an `Authorization` header:

| Endpoint | Purpose |
|---|---|
| `POST /api/v1/auth/register` | Create new user account |
| `POST /api/v1/auth/login` | Obtain JWT credentials |
| `POST /api/v1/auth/refresh` | Rotate tokens using refresh token |
| `GET /api/v1/health` | Service liveness probe |
| `POST /api/v1/integrations/github/webhook` | GitHub App webhook (HMAC-verified separately) |

### Strictly Protected Endpoints

The following endpoints return `401 Unauthorized` if no valid `Authorization` header is present — the filter enforces this before the controller is invoked:

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/auth/me` | Get authenticated user profile |
| `POST /api/v1/auth/logout` | Invalidate current session |
| `GET /api/v1/admin/**` | Administrative operations |

---

## 3. Token Lifecycle

### Refresh Token Rotation

```
Client → POST /api/v1/auth/login    → { accessToken, refreshToken }
   After ~14 minutes:
Client → POST /api/v1/auth/refresh  → { accessToken (new), refreshToken (new) }
   Old refresh token is immediately revoked.
```

**Refresh token characteristics:**
- Format: 64-character cryptographically random hex string (returned raw to client once; stored as SHA-256 hash in database)
- Expiry: 7 days (604,800 seconds)
- Rotation: each `POST /api/v1/auth/refresh` invalidates the submitted token and issues a new one
- Concurrent reuse detection: re-submitting an already-rotated token returns `401 Unauthorized`

### Token Invalidation on Logout

`POST /api/v1/auth/logout` immediately:
1. Revokes the access token signature (in-memory revocation set, effective for the token's remaining TTL)
2. Revokes all refresh tokens for the authenticated user

---

## 4. Standard Error Envelope

All error responses use a consistent JSON envelope regardless of HTTP status code.

```json
{
  "code": "INVALID_REQUEST",
  "message": "Email address is already registered",
  "correlationId": "req-abc-1234567890",
  "timestamp": "2026-11-04T10:00:00Z"
}
```

| Field | Type | Description |
|---|---|---|
| `code` | `string` | Machine-readable error code (see §4.1) |
| `message` | `string` | Human-readable explanation |
| `correlationId` | `string` | Request correlation ID for log tracing (from `X-Correlation-ID` header or generated) |
| `timestamp` | `string` | ISO-8601 timestamp of the error |

### 4.1 Standard Error Codes

| Code | HTTP Status | Meaning |
|---|---|---|
| `INVALID_REQUEST` | 400 | Input validation failure, missing required field, or business rule violation |
| `UNAUTHORIZED` | 401 | Missing, expired, or invalid authentication token |
| `FORBIDDEN` | 403 | Authenticated but not authorized for this resource or action |
| `NOT_FOUND` | 404 | Requested resource does not exist |
| `CONFLICT` | 409 | Resource already exists (e.g., duplicate email) |
| `ANALYSIS_FAILED` | 422 | Analysis could not complete due to repository or revision issues |
| `INTERNAL_ERROR` | 500 | Unexpected server-side failure; details in server logs, not response |

**Stack traces and internal paths are never exposed in error responses.**

---

## 5. Pagination

List endpoints that may return large result sets support optional cursor-style or offset-based pagination.

### Query Parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `page` | `int` | `0` | Zero-based page number |
| `size` | `int` | `20` | Number of items per page (max 100) |
| `sort` | `string` | endpoint-specific | Sort field and direction, e.g. `updatedAt,desc` |

### Response Shape

```json
{
  "content": [ ... ],
  "page": 0,
  "size": 20,
  "totalElements": 142,
  "totalPages": 8,
  "last": false
}
```

> [!NOTE]
> Current Phase 14B/14C implementations return flat arrays for list endpoints. Pagination wrappers will be added when result sets grow beyond prototype scale. Front-end clients should not assume flat arrays are the final contract.

---

## 6. HTTP Status Codes

| Status | Usage |
|---|---|
| `200 OK` | Successful read or update |
| `201 Created` | Resource successfully created; `Location` header points to the new resource |
| `202 Accepted` | Asynchronous operation accepted (e.g., analysis dispatch) |
| `204 No Content` | Successful deletion or action with no response body |
| `400 Bad Request` | Input validation failure |
| `401 Unauthorized` | Authentication required or token invalid |
| `403 Forbidden` | Authenticated but insufficient permissions |
| `404 Not Found` | Resource does not exist |
| `409 Conflict` | Duplicate resource |
| `422 Unprocessable Entity` | Valid format but business logic rejection |
| `500 Internal Server Error` | Unexpected server error |

---

## 7. Request Conventions

### Content-Type

All request bodies must be `application/json`. The `Content-Type: application/json` header is required for all `POST` and `PUT` requests.

### Correlation ID

Include `X-Correlation-ID: <client-generated-id>` to propagate trace context. If absent, the server generates a UUID and includes it in the response error envelope and server logs.

### Idempotency

`GET` and `DELETE` operations are idempotent. `POST` operations that create resources are **not** idempotent unless stated otherwise. Callers should not retry `POST` without checking prior state.

---

## 8. CORS Policy

The backend allows cross-origin requests from the frontend development origin:

| Origin | Allowed |
|---|---|
| `http://localhost:3000` | Yes (all methods, all headers) |

Production CORS origins are configured via environment variable and require a Technical Decision record before expanding.

---

## 9. Security Headers

The backend sets the following HTTP response headers:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- Correlation ID is echoed in the error envelope but not as a dedicated response header

---

## 10. Webhook Authentication (GitHub App)

The GitHub App webhook endpoint uses HMAC-SHA256 request signature verification independent of user JWT authentication.

```
X-Hub-Signature-256: sha256=<hmac_hex>
```

The signature is computed using the `GITHUB_WEBHOOK_SECRET` environment variable. Requests without a valid signature are rejected with `401 Unauthorized` before processing.

---

## 11. Versioning Policy

- **Non-breaking additions** (new optional fields, new endpoints): deployed without version bump
- **Breaking changes** (removed fields, changed types, removed endpoints): require new major version (`/api/v2/`) and a Technical Decision record
- **Deprecation**: endpoints marked for removal will carry a `Deprecation` response header for at least one full release cycle before removal

