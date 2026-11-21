# Security Architecture

## Purpose
Define security principles, threat boundaries, and minimum controls for a platform that ingests and executes untrusted source repositories.

## Scope
Covers GitHub authorization, dashboard/API access, tenant isolation, source handling, Docker test execution, secrets, data retention, and auditability. It is a design baseline, not a completed security assessment.

## Threat model
Assets include GitHub credentials, customer source code, repository metadata, test output, reports, tenant identities, and platform infrastructure.

Threat actors and risks include:
- Malicious repository content attempting to compromise analysis or execution.
- Malicious or forged webhooks.
- Cross-tenant data access.
- Credential theft or accidental secret disclosure.
- Dependency/build scripts attempting network exfiltration.
- Resource exhaustion through oversized repositories, pathological source, or tests.
- Prompt/instruction injection in source files or PR text if future AI features are introduced.
- Compromised worker or container escape.

## Identity and authorization
- Use GitHub App installation permissions with least privilege.
- Validate webhook signatures using the configured secret and reject invalid requests.
- Enforce tenant and repository authorization on every backend request.
- Do not trust tenant identifiers supplied only by clients.
- Support installation revocation and credential rotation.

### User authentication (Phase 14C — Implemented)
User authentication is handled by a custom JWT-based scheme using the `spring-security-crypto` module for password hashing. The full Spring Security filter chain is **not** used; authentication is enforced by `JwtAuthenticationFilter` (a `OncePerRequestFilter` at `HIGHEST_PRECEDENCE + 10`).

**Authentication flow:**
1. User registers via `POST /api/v1/auth/register` (email, password, display name).
2. Password is hashed with BCrypt (cost factor 12) before storage.
3. On success, the server returns a JWT access token (15-minute TTL) and a refresh token (7-day TTL).
4. The client includes `Authorization: Bearer <access_token>` on subsequent requests.
5. The filter extracts and validates the JWT, sets a `SecurityContext` (ThreadLocal-based), and clears it in the `finally` block.
6. When the access token nears expiry, the client submits the refresh token to `POST /api/v1/auth/refresh` to receive a rotated token pair (the old refresh token is immediately revoked).
7. On logout (`POST /api/v1/auth/logout`), the access token signature is added to an in-memory revocation set and all refresh tokens for the user are revoked in the database.

**JWT implementation details:**
- Signing algorithm: HMAC-SHA256 (`javax.crypto.Mac`, no third-party JWT library)
- Secret configured via `changeguard.security.jwt.secret` / `JWT_SECRET` environment variable
- Claims: `sub` (user ID), `email`, `role`, `iat`, `exp`
- Access token validity: 900 seconds (15 minutes)
- Refresh token: 64-character cryptographically random hex string; stored as SHA-256 hash in database; raw value returned to client only once
- Refresh token validity: 604,800 seconds (7 days)
- Access token revocation: in-memory signature set (acceptable given 15-minute TTL; cleared on restart)

**Password security:**
- Algorithm: BCrypt with cost factor 12 (`spring-security-crypto`)
- Passwords are never stored in plaintext, logged, or included in API responses
- Password field has `@JsonIgnore` annotation on the `User` record's `passwordHash` accessor

**Brute-force protection:**
- After 5 failed login attempts within a 15-minute sliding window, the account is temporarily locked
- Lockout is enforced in-memory and recorded in the `login_attempts` database table
- Lockout returns `403 Forbidden` with a message indicating temporary lock

### Role-based authorization (Phase 14C — Implemented)
- Two roles: `ROLE_USER` (default) and `ROLE_ADMIN`
- Role is encoded in the JWT and checked by `JwtAuthenticationFilter`
- Administrative endpoints (`/api/v1/admin/**`) require `ROLE_ADMIN`; non-admin users receive `403 Forbidden`
- `GET /api/v1/admin/users` lists all registered users (admin only)

### Resource ownership enforcement (Phase 14C — Implemented)
- Repositories have an `owner_id` column linking to the creating user
- `RepositoryManagementService.checkOwnership()` validates that the authenticated user owns the requested repository
- Non-owners receive `403 Forbidden` when attempting to view, modify, or delete another user's repository
- Ownership enforcement is skipped when `owner_id` is null (backward compatibility for pre-auth repositories)
- Admin users bypass ownership checks

## Secret management
- Store private keys, webhook secrets, database credentials, and signing keys in a dedicated secret-management mechanism appropriate to deployment.
- Never commit secrets or place them in repository execution environments.
- Redact secrets from logs, exception messages, traces, and test output.
- Prefer short-lived installation access tokens and restrict their use to the required adapter.
- Define rotation and incident revocation procedures before hosted onboarding.

## Untrusted repository processing
- Treat filenames, source, build files, Maven plugins, wrapper scripts, test code, and output as untrusted.
- Parse source in a bounded process with memory/time limits.
- Do not run Maven or tests on the control-plane host.
- Do not mount host home directories, Docker socket, credentials, or control-plane configuration into execution containers.
- Use non-root execution, read-only base layers where practical, bounded writable workspace, CPU/memory/PID limits, and timeouts.
- Disable network by default during test execution; any exception requires an explicit allowlist and security review.
- Clean up containers, volumes, temporary credentials, and workspaces after completion.
- Docker reduces risk but does not provide an absolute security guarantee; evaluate stronger isolation if threat model or hosting environment requires it.

## Application security
- Validate inputs and enforce size/range limits.
- Use parameterized database access.
- Apply CSRF/CORS/session protections appropriate to the selected authentication model.
- Rate-limit externally reachable endpoints and webhook processing.
- Avoid exposing stack traces, internal paths, or secrets in API errors.
- Keep dependencies patched and scan build artifacts.
- Protect administrative and audit functions with explicit authorization.

## Data protection
- Encrypt network traffic in transit and use encrypted storage where supported by deployment.
- Restrict access to source artifacts and logs.
- Define retention and deletion for source snapshots, diffs, test output, and reports.
- Avoid sending private source to third-party AI services; no LLM integration is in initial scope.
- Ensure logs contain identifiers and summaries, not unnecessary source excerpts.

## Audit and incident readiness
Record installation changes, repository access changes, run creation/cancellation, authorization failures, and sensitive administrative actions. Audit records must not contain secret values. Define incident response, credential revocation, and customer notification procedures before production.

## Dependencies
See `../04-INTEGRATIONS/GITHUB_INTEGRATION.md`, `../04-INTEGRATIONS/DOCKER_EXECUTION.md`, and `DATABASE_DESIGN.md`.

## Acceptance criteria
- A documented threat model exists before external repository execution.
- No untrusted code runs on the control-plane host.
- Tenant authorization is server-side and tested.
- Secrets are absent from execution containers and logs.
- Retention, deletion, and incident procedures are defined before hosted customer use.

## Open questions
- What isolation technology is sufficient for the intended hosting threat model?
- Will test containers have any network access, and if so, which destinations?
- ~~Which secret manager and authentication provider will be selected?~~ **Resolved (Phase 14C):** Custom JWT (HMAC-SHA256) + BCrypt password hashing via `spring-security-crypto`. GitHub App auth remains separate (HMAC-SHA256 webhook signature + RS256 installation JWT). GitHub OAuth for user login is a future option.
- What data residency, retention, and deletion commitments apply?
- Is an independent penetration test required before general availability?
- What is the session/token eviction strategy for scaled-out deployments? (In-memory access-token revocation set does not survive restarts or replicate across instances; acceptable for current single-instance deployment.)
