import {
  AnalysisFindingsDto,
  AnalysisRun,
  AnalysisRunSummary,
  AnalysisStageDetailDto,
  ApiErrorResponse,
  AuthResponse,
  DashboardActivityItem,
  DashboardStatsResponse,
  DependencyGraphDto,
  EvidenceConfidence,
  GitHubInstallationStatus,
  GitHubInstallUrlResponse,
  GitHubInstallationVerifyRequest,
  GitHubInstallationVerifyResponse,
  GitHubRepositoryInfo,
  LoginRequest,
  ManagedRepository,
  PullRequestDetailDto,
  PullRequestSummaryDto,
  RefreshTokenRequest,
  RegisterRequest,
  RegisterRepositoryRequest,
  RepositorySettingsDto,
  RiskCategory,
  RiskSeverity,
  SubmitAnalysisRequest,
  TestIntelligenceDto,
  UnifiedAnalysisReport,
  UserProfileResponse,
} from "./types";
import {
  clearStoredAuth,
  getStoredAccessToken,
  getStoredRefreshToken,
  setStoredAuth,
} from "./auth-storage";

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly correlationId?: string;

  constructor(
    message: string,
    status: number,
    code = "UNKNOWN_ERROR",
    correlationId?: string
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.correlationId = correlationId;
  }
}

export function getApiBaseUrl(): string {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/+$/, "");
  }
  return "http://localhost:8080";
}

// Single active refresh promise to deduplicate concurrent 401 refreshes
let refreshPromise: Promise<string> | null = null;

// Callback listeners for unauthorized session expiry
type UnauthorizedHandler = () => void;
const unauthorizedHandlers: Set<UnauthorizedHandler> = new Set();

export function onUnauthorized(handler: UnauthorizedHandler): () => void {
  unauthorizedHandlers.add(handler);
  return () => {
    unauthorizedHandlers.delete(handler);
  };
}

function notifyUnauthorized(): void {
  unauthorizedHandlers.forEach((handler) => {
    try {
      handler();
    } catch {
      // ignore handler errors
    }
  });
}

interface FetchOptions extends RequestInit {
  _retry?: boolean;
}

/**
 * Base HTTP fetch wrapper providing JSON headers, Bearer authorization,
 * concurrency-safe token refresh on 401, and typed error responses.
 */
export async function fetchApi<T>(
  path: string,
  options: FetchOptions = {}
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers["Content-Type"]
  ) {
    headers["Content-Type"] = "application/json";
  }

  const token = getStoredAccessToken();
  if (token && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
    });
  } catch (err: unknown) {
    const errorMsg =
      err instanceof Error ? err.message : "Failed to connect to ChangeGuard backend";
    throw new ApiClientError(
      `Network error connecting to ChangeGuard backend (${url}): ${errorMsg}`,
      0,
      "NETWORK_ERROR"
    );
  }

  // Handle 401 Unauthorized with token refresh if possible
  const isAuthEndpoint =
    normalizedPath.startsWith("/api/v1/auth/login") ||
    normalizedPath.startsWith("/api/v1/auth/register") ||
    normalizedPath.startsWith("/api/v1/auth/refresh");

  if (response.status === 401 && !options._retry && !isAuthEndpoint) {
    const refreshToken = getStoredRefreshToken();
    if (refreshToken) {
      try {
        if (!refreshPromise) {
          refreshPromise = (async () => {
            try {
              const res = await rawRefreshToken(refreshToken);
              setStoredAuth({
                accessToken: res.accessToken,
                refreshToken: res.refreshToken,
                user: res.user,
              });
              return res.accessToken;
            } catch (refreshErr) {
              clearStoredAuth();
              notifyUnauthorized();
              throw refreshErr;
            } finally {
              refreshPromise = null;
            }
          })();
        }

        const newAccessToken = await refreshPromise;
        // Retry original request once with new token
        return fetchApi<T>(path, {
          ...options,
          _retry: true,
          headers: {
            ...headers,
            Authorization: `Bearer ${newAccessToken}`,
          },
        });
      } catch {
        // Refresh failed, proceed to raise 401 error
      }
    } else {
      notifyUnauthorized();
    }
  }

  if (!response.ok) {
    let errorCode = "HTTP_" + response.status;
    let errorMessage = response.statusText || `Request failed with status ${response.status}`;
    let correlationId: string | undefined;

    try {
      const errorJson = (await response.json()) as Partial<ApiErrorResponse>;
      if (errorJson.message) {
        errorMessage = errorJson.message;
      }
      if (errorJson.code) {
        errorCode = errorJson.code;
      }
      if (errorJson.correlationId) {
        correlationId = errorJson.correlationId;
      }
    } catch {
      // Body was not JSON
    }

    throw new ApiClientError(errorMessage, response.status, errorCode, correlationId);
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return undefined as unknown as T;
  }

  return (await response.json()) as T;
}

/**
 * Raw refresh token call without recursive interceptor.
 */
async function rawRefreshToken(refreshToken: string): Promise<AuthResponse> {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}/api/v1/auth/refresh`;

  const payload: RefreshTokenRequest = { refreshToken };
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let message = "Failed to refresh token";
    try {
      const json = await response.json();
      if (json.message) message = json.message;
    } catch {
      // ignore
    }
    throw new ApiClientError(message, response.status, "UNAUTHORIZED");
  }

  return (await response.json()) as AuthResponse;
}

/* ========================================================================= */
/* Authentication Endpoints                                                  */
/* ========================================================================= */

/**
 * Registers a new account.
 * Endpoint: POST /api/v1/auth/register
 */
export async function register(request: RegisterRequest): Promise<AuthResponse> {
  const auth = await fetchApi<AuthResponse>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(request),
  });
  setStoredAuth({
    accessToken: auth.accessToken,
    refreshToken: auth.refreshToken,
    user: auth.user,
  });
  return auth;
}

/**
 * Authenticates user credentials.
 * Endpoint: POST /api/v1/auth/login
 */
export async function login(request: LoginRequest): Promise<AuthResponse> {
  const auth = await fetchApi<AuthResponse>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(request),
  });
  setStoredAuth({
    accessToken: auth.accessToken,
    refreshToken: auth.refreshToken,
    user: auth.user,
  });
  return auth;
}

/**
 * Refreshes JWT credentials using long-lived refresh token.
 * Endpoint: POST /api/v1/auth/refresh
 */
export async function refreshTokens(refreshToken: string): Promise<AuthResponse> {
  const auth = await rawRefreshToken(refreshToken);
  setStoredAuth({
    accessToken: auth.accessToken,
    refreshToken: auth.refreshToken,
    user: auth.user,
  });
  return auth;
}

/**
 * Logs out user, informs backend to invalidate tokens, and clears local storage/cookies.
 * Endpoint: POST /api/v1/auth/logout
 */
export async function logout(): Promise<void> {
  const refreshToken = getStoredRefreshToken();
  try {
    await fetchApi<{ message: string }>("/api/v1/auth/logout", {
      method: "POST",
      body: refreshToken ? JSON.stringify({ refreshToken }) : undefined,
    });
  } catch {
    // If network fails, proceed with local cleanup regardless
  } finally {
    clearStoredAuth();
  }
}

/**
 * Retrieves the currently authenticated user's profile.
 * Endpoint: GET /api/v1/auth/me
 */
export async function getCurrentUser(): Promise<UserProfileResponse> {
  return fetchApi<UserProfileResponse>("/api/v1/auth/me");
}

/* ========================================================================= */
/* Dashboard Endpoints                                                       */
/* ========================================================================= */

/**
 * Retrieves aggregated dashboard metrics.
 * Endpoint: GET /api/v1/dashboard/stats
 */
export async function getDashboardStats(): Promise<DashboardStatsResponse> {
  return fetchApi<DashboardStatsResponse>("/api/v1/dashboard/stats");
}

/**
 * Retrieves the recent activity feed.
 * Endpoint: GET /api/v1/dashboard/activity?limit={limit}
 */
export async function getDashboardActivity(
  limit = 20
): Promise<DashboardActivityItem[]> {
  return fetchApi<DashboardActivityItem[]>(
    `/api/v1/dashboard/activity?limit=${encodeURIComponent(limit)}`
  );
}

/* ========================================================================= */
/* GitHub Integration & Onboarding Endpoints                                 */
/* ========================================================================= */

/**
 * Retrieves the current GitHub App connection status and installation details.
 * Endpoint: GET /api/v1/integrations/github/status
 */
export async function getGitHubConnectionStatus(): Promise<GitHubInstallationStatus> {
  return fetchApi<GitHubInstallationStatus>("/api/v1/integrations/github/status");
}

/**
 * Retrieves the installation URL for the GitHub App.
 * Endpoint: GET /api/v1/integrations/github/install-url
 */
export async function getGitHubInstallUrl(): Promise<GitHubInstallUrlResponse> {
  return fetchApi<GitHubInstallUrlResponse>(
    "/api/v1/integrations/github/install-url"
  );
}

/**
 * Verifies and associates a GitHub App installation following GitHub callback redirect.
 * Endpoint: POST /api/v1/integrations/github/verify
 */
export async function verifyGitHubInstallation(
  request: GitHubInstallationVerifyRequest
): Promise<GitHubInstallationVerifyResponse> {
  return fetchApi<GitHubInstallationVerifyResponse>(
    "/api/v1/integrations/github/verify",
    {
      method: "POST",
      body: JSON.stringify(request),
    }
  );
}

/**
 * Disconnects or removes an existing GitHub App installation.
 * Endpoint: DELETE /api/v1/integrations/github/installations/{installationId}
 */
export async function disconnectGitHubInstallation(
  installationId: number
): Promise<void> {
  return fetchApi<void>(
    `/api/v1/integrations/github/installations/${encodeURIComponent(installationId)}`,
    {
      method: "DELETE",
    }
  );
}

/**
 * Lists repositories accessible to the authenticated user's active GitHub App installation.
 * Endpoint: GET /api/v1/integrations/github/repositories
 */
export async function listGitHubInstallationRepositories(): Promise<GitHubRepositoryInfo[]> {
  return fetchApi<GitHubRepositoryInfo[]>("/api/v1/integrations/github/repositories");
}

/**
 * Registers selected GitHub repositories for the authenticated user.
 * Endpoint: POST /api/v1/integrations/github/repositories/select
 */
export async function selectGitHubInstallationRepositories(
  repositories: string[]
): Promise<ManagedRepository[]> {
  return fetchApi<ManagedRepository[]>(
    "/api/v1/integrations/github/repositories/select",
    {
      method: "POST",
      body: JSON.stringify({ repositories }),
    }
  );
}

/* ========================================================================= */
/* Repository Management Endpoints                                           */
/* ========================================================================= */

/**
 * Lists all managed repositories, optionally filtered by a search query.
 * Endpoint: GET /api/v1/repositories?search={query}
 */
export async function listRepositories(
  search?: string
): Promise<ManagedRepository[]> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  return fetchApi<ManagedRepository[]>(`/api/v1/repositories${qs}`);
}

/**
 * Registers a new repository for monitoring.
 * Endpoint: POST /api/v1/repositories
 */
export async function registerRepository(
  request: RegisterRepositoryRequest
): Promise<ManagedRepository> {
  return fetchApi<ManagedRepository>("/api/v1/repositories", {
    method: "POST",
    body: JSON.stringify(request),
  });
}

/**
 * Retrieves details of a specific managed repository.
 * Endpoint: GET /api/v1/repositories/{id}
 */
export async function getRepository(id: string): Promise<ManagedRepository> {
  return fetchApi<ManagedRepository>(`/api/v1/repositories/${encodeURIComponent(id)}`);
}

/**
 * Deletes / unregisters a managed repository.
 * Endpoint: DELETE /api/v1/repositories/{id}
 */
export async function deleteRepository(id: string): Promise<void> {
  return fetchApi<void>(`/api/v1/repositories/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/**
 * Retrieves branches for a managed repository.
 * Endpoint: GET /api/v1/repositories/{id}/branches
 */
export async function listRepositoryBranches(id: string): Promise<string[]> {
  return fetchApi<string[]>(
    `/api/v1/repositories/${encodeURIComponent(id)}/branches`
  );
}

/**
 * Retrieves configuration settings for a repository.
 * Endpoint: GET /api/v1/repositories/{id}/settings
 */
export async function getRepositorySettings(
  id: string
): Promise<RepositorySettingsDto> {
  return fetchApi<RepositorySettingsDto>(
    `/api/v1/repositories/${encodeURIComponent(id)}/settings`
  );
}

/**
 * Updates configuration settings for a repository.
 * Endpoint: PUT /api/v1/repositories/{id}/settings
 */
export async function updateRepositorySettings(
  id: string,
  settings: RepositorySettingsDto
): Promise<RepositorySettingsDto> {
  return fetchApi<RepositorySettingsDto>(
    `/api/v1/repositories/${encodeURIComponent(id)}/settings`,
    {
      method: "PUT",
      body: JSON.stringify(settings),
    }
  );
}

/* ========================================================================= */
/* Pull Request Endpoints                                                    */
/* ========================================================================= */

/**
 * Lists pull requests with optional filtering by repositoryId and state.
 * Endpoint: GET /api/v1/pull-requests?repositoryId={id}&state={state}
 */
export async function listPullRequests(
  repositoryId?: string,
  state?: string
): Promise<PullRequestSummaryDto[]> {
  const params = new URLSearchParams();
  if (repositoryId) params.set("repositoryId", repositoryId);
  if (state && state !== "all") params.set("state", state);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return fetchApi<PullRequestSummaryDto[]>(`/api/v1/pull-requests${qs}`);
}

/**
 * Retrieves details and associated analysis runs for a single pull request.
 * Endpoint: GET /api/v1/pull-requests/{id}
 */
export async function getPullRequest(id: string): Promise<PullRequestDetailDto> {
  return fetchApi<PullRequestDetailDto>(
    `/api/v1/pull-requests/${encodeURIComponent(id)}`
  );
}

/**
 * Triggers ChangeGuard risk analysis for a monitored pull request.
 * Endpoint: POST /api/v1/pull-requests/{id}/trigger-analysis
 */
export async function triggerPullRequestAnalysis(
  id: string
): Promise<{ runId: string; status: string }> {
  return fetchApi<{ runId: string; status: string }>(
    `/api/v1/pull-requests/${encodeURIComponent(id)}/trigger-analysis`,
    {
      method: "POST",
    }
  );
}

/* ========================================================================= */
/* Analysis Runs & Pipeline Orchestration Endpoints                          */
/* ========================================================================= */

/**
 * Lists historical and active analysis runs, optionally filtered by repositoryPath.
 * Endpoint: GET /api/v1/analysis?repositoryPath={path}
 */
export async function listAnalysisRuns(
  repositoryPath?: string
): Promise<AnalysisRunSummary[]> {
  const qs = repositoryPath ? `?repositoryPath=${encodeURIComponent(repositoryPath)}` : "";
  return fetchApi<AnalysisRunSummary[]>(`/api/v1/analysis${qs}`);
}

/**
 * Retrieves details, status, and intermediate results of a specific analysis run.
 * Endpoint: GET /api/v1/analysis/{runId}
 */
export async function getAnalysisRun(runId: string): Promise<AnalysisRun> {
  return fetchApi<AnalysisRun>(`/api/v1/analysis/${encodeURIComponent(runId)}`);
}

/**
 * Retrieves stage-by-stage progression breakdown for an analysis run.
 * Endpoint: GET /api/v1/analysis/{runId}/stages
 */
export async function getAnalysisStages(
  runId: string
): Promise<AnalysisStageDetailDto[]> {
  return fetchApi<AnalysisStageDetailDto[]>(
    `/api/v1/analysis/${encodeURIComponent(runId)}/stages`
  );
}

/**
 * Cancels an active or pending analysis run.
 * Endpoint: POST /api/v1/analysis/{runId}/cancel
 */
export async function cancelAnalysisRun(runId: string): Promise<AnalysisRun> {
  return fetchApi<AnalysisRun>(
    `/api/v1/analysis/${encodeURIComponent(runId)}/cancel`,
    {
      method: "POST",
    }
  );
}

/**
 * Submits a new code change for ChangeGuard analysis.
 * Endpoint: POST /api/v1/analysis
 */
export async function submitAnalysis(
  request: SubmitAnalysisRequest
): Promise<AnalysisRun> {
  return fetchApi<AnalysisRun>("/api/v1/analysis", {
    method: "POST",
    body: JSON.stringify(request),
  });
}

/**
 * Retrieves the unified, explainable production risk report for an analysis run.
 * Endpoint: GET /api/v1/analysis/{runId}/report
 */
export async function getAnalysisReport(
  runId: string
): Promise<UnifiedAnalysisReport> {
  return fetchApi<UnifiedAnalysisReport>(
    `/api/v1/analysis/${encodeURIComponent(runId)}/report`
  );
}

/**
 * Retrieves filtered risk findings for an analysis run.
 * Endpoint: GET /api/v1/analysis/{runId}/findings?category=&severity=&confidence=&search=
 */
export async function getAnalysisFindings(
  runId: string,
  params?: {
    category?: RiskCategory;
    severity?: RiskSeverity;
    confidence?: EvidenceConfidence;
    search?: string;
  }
): Promise<AnalysisFindingsDto> {
  const query = new URLSearchParams();
  if (params?.category) query.set("category", params.category);
  if (params?.severity) query.set("severity", params.severity);
  if (params?.confidence) query.set("confidence", params.confidence);
  if (params?.search && params.search.trim()) query.set("search", params.search.trim());

  const qs = query.toString() ? `?${query.toString()}` : "";
  return fetchApi<AnalysisFindingsDto>(
    `/api/v1/analysis/${encodeURIComponent(runId)}/findings${qs}`
  );
}

/**
 * Retrieves the serialized dependency graph for an analysis run.
 * Endpoint: GET /api/v1/analysis/{runId}/graph?changedOnly={boolean}
 */
export async function getAnalysisGraph(
  runId: string,
  changedOnly = false
): Promise<DependencyGraphDto> {
  const qs = changedOnly ? "?changedOnly=true" : "";
  return fetchApi<DependencyGraphDto>(
    `/api/v1/analysis/${encodeURIComponent(runId)}/graph${qs}`
  );
}

/**
 * Retrieves test intelligence, candidate selection rationales, and execution results.
 * Endpoint: GET /api/v1/analysis/{runId}/tests
 */
export async function getTestIntelligence(
  runId: string
): Promise<TestIntelligenceDto> {
  return fetchApi<TestIntelligenceDto>(
    `/api/v1/analysis/${encodeURIComponent(runId)}/tests`
  );
}

