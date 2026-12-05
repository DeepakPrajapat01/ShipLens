"use client";

import * as React from "react";
import Link from "next/link";
import {
  Github,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  FolderGit2,
  ArrowRight,
  Lock,
  Layers,
  GitBranch,
  Info,
  Server,
  AlertTriangle,
  Unplug,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  getGitHubConnectionStatus,
  getGitHubInstallUrl,
  disconnectGitHubInstallation,
  ApiClientError,
} from "@/lib/api";
import { GitHubInstallationStatus } from "@/lib/types";
import { useAuth } from "@/lib/auth-context";
import { GitHubRepositorySelector } from "@/components/github/github-repository-selector";

export default function GitHubOnboardingPage() {
  const { user } = useAuth();
  const [status, setStatus] = React.useState<GitHubInstallationStatus | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = React.useState(true);
  const [statusError, setStatusError] = React.useState<ApiClientError | Error | null>(null);
  const [isEndpointMissing, setIsEndpointMissing] = React.useState(false);

  // Connecting state
  const [isConnecting, setIsConnecting] = React.useState(false);
  const [connectError, setConnectError] = React.useState<string | null>(null);

  // Disconnecting state
  const [isDisconnecting, setIsDisconnecting] = React.useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = React.useState(false);
  const [repoSummary, setRepoSummary] = React.useState<{
    authorizedCount: number;
    registeredCount: number;
    unregisteredCount: number;
  } | null>(null);

  const loadStatus = React.useCallback(async () => {
    setIsLoadingStatus(true);
    setStatusError(null);
    setIsEndpointMissing(false);

    try {
      const data = await getGitHubConnectionStatus();
      setStatus(data);
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.status === 404) {
        setIsEndpointMissing(true);
      }
      setStatusError(
        err instanceof Error
          ? err
          : new Error("Failed to check GitHub integration status")
      );
      setStatus(null);
    } finally {
      setIsLoadingStatus(false);
    }
  }, []);

  React.useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleConnectGitHub = async () => {
    setIsConnecting(true);
    setConnectError(null);

    try {
      const { installUrl } = await getGitHubInstallUrl();
      if (installUrl) {
        // Safe external redirect to GitHub App installation page
        window.location.href = installUrl;
      } else {
        setConnectError("No GitHub App installation URL returned by backend or configuration.");
        setIsConnecting(false);
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.status === 404) {
        setConnectError(
          "GitHub installation URL endpoint (GET /api/v1/integrations/github/install-url) is not yet implemented on the backend. Please configure NEXT_PUBLIC_GITHUB_APP_NAME or NEXT_PUBLIC_GITHUB_APP_INSTALL_URL."
        );
      } else {
        setConnectError(
          err instanceof Error
            ? err.message
            : "Failed to initiate GitHub App installation flow."
        );
      }
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!status?.installationId) return;

    setIsDisconnecting(true);
    try {
      await disconnectGitHubInstallation(status.installationId);
      setConfirmDisconnect(false);
      await loadStatus();
    } catch (err: unknown) {
      alert(
        err instanceof Error
          ? `Disconnect failed: ${err.message}`
          : "Failed to disconnect GitHub App"
      );
    } finally {
      setIsDisconnecting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">GitHub App Onboarding</h1>
            <Badge variant="outline" className="text-[10px] font-mono">
              STAGE 1 INTEGRATION
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Connect your GitHub account or organization to enable automated pull-request risk governance, AST impact inspection, and isolated test execution.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadStatus}
            disabled={isLoadingStatus}
            className="gap-1.5 font-mono text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingStatus ? "animate-spin" : ""}`} />
            <span>Check Status</span>
          </Button>

          <Link href="/repositories">
            <Button variant="secondary" size="sm" className="gap-1.5 font-mono text-xs">
              <FolderGit2 className="h-3.5 w-3.5" />
              <span>Repositories</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Main Connection Status Card */}
      <Card>
        <CardHeader className="border-b bg-muted/20 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border bg-background text-foreground shadow-xs">
                <Github className="h-6 w-6" />
              </div>
              <div>
                <CardTitle className="text-base font-semibold">GitHub App Connection Status</CardTitle>
                <CardDescription className="text-xs">
                  Direct webhook integration with least-privilege repository access
                </CardDescription>
              </div>
            </div>

            {/* Status Indicator Badge */}
            <div>
              {isLoadingStatus ? (
                <Badge variant="outline" className="text-[11px] font-mono gap-1.5 py-1">
                  <RefreshCw className="h-3 w-3 animate-spin text-primary" />
                  <span>VERIFYING STATUS</span>
                </Badge>
              ) : status?.connected ? (
                <Badge variant="success" className="text-[11px] font-mono gap-1.5 py-1">
                  <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                  <span>CONNECTED &amp; ACTIVE</span>
                </Badge>
              ) : isEndpointMissing ? (
                <Badge variant="warning" className="text-[11px] font-mono gap-1.5 py-1">
                  <Server className="h-3 w-3 text-amber-500" />
                  <span>BACKEND ENDPOINT PENDING</span>
                </Badge>
              ) : (
                <Badge variant="outline" className="text-[11px] font-mono gap-1.5 py-1 text-muted-foreground">
                  <AlertCircle className="h-3 w-3" />
                  <span>NOT CONNECTED</span>
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-6 space-y-6">
          {/* Loading Skeleton */}
          {isLoadingStatus && (
            <div className="py-8 text-center space-y-3">
              <RefreshCw className="h-7 w-7 animate-spin mx-auto text-primary opacity-80" />
              <div className="font-mono text-xs text-muted-foreground">
                Connecting to ChangeGuard backend to query GitHub App status...
              </div>
            </div>
          )}

          {/* Connected State */}
          {!isLoadingStatus && status?.connected && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs font-mono">
                <div className="rounded-lg border bg-card p-3">
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wider block mb-1">
                    Connected Account
                  </span>
                  <div className="font-bold text-sm text-foreground flex items-center gap-1.5">
                    <Github className="h-4 w-4 text-primary" />
                    <span>{status.accountLogin || "Connected"}</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">
                    Type: {status.accountType || "Organization / User"}
                  </span>
                </div>

                <div className="rounded-lg border bg-card p-3">
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wider block mb-1">
                    Installation ID
                  </span>
                  <div className="font-bold text-sm text-foreground">
                    #{status.installationId || "N/A"}
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">
                    Verified via Backend
                  </span>
                </div>

                <div className="rounded-lg border bg-card p-3">
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wider block mb-1">
                    Repository Scope
                  </span>
                  <div className="font-bold text-sm text-foreground capitalize">
                    {status.repositorySelection || "All"}
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">
                    {status.repositoryCount ?? (status.permittedRepositories?.length ?? "All authorized")} repos
                  </span>
                </div>

                <div className="rounded-lg border bg-card p-3">
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wider block mb-1">
                    Last Synchronized
                  </span>
                  <div className="font-bold text-xs text-foreground truncate">
                    {status.updatedAt
                      ? new Date(status.updatedAt).toLocaleDateString()
                      : "Active"}
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">
                    Webhook Listener Live
                  </span>
                </div>
              </div>

              {/* Authorized & Registered Repositories */}
              <GitHubRepositorySelector onStatusChange={setRepoSummary} />

              {/* Operational / Pending Registration Callout */}
              {repoSummary && repoSummary.unregisteredCount > 0 ? (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-lg border bg-amber-500/5 border-amber-500/30 text-xs">
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0" />
                    <div>
                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                        GitHub Connected — Repositories Pending Registration
                      </span>
                      <p className="text-muted-foreground font-sans mt-0.5">
                        {repoSummary.unregisteredCount} authorized{" "}
                        {repoSummary.unregisteredCount === 1 ? "repository is" : "repositories are"} not yet registered in AI ChangeGuard. Select and register them above to enable dashboard tracking and PR analysis.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link href="/repositories">
                      <Button variant="outline" size="sm" className="gap-1.5 font-mono text-xs">
                        <span>Manage Repositories</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>

                    {status.installationId && (
                      <a
                        href={`https://github.com/settings/installations/${status.installationId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Button variant="outline" size="sm" className="gap-1.5 font-mono text-xs">
                          <span>GitHub Settings</span>
                          <ExternalLink className="h-3 w-3" />
                        </Button>
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-lg border bg-emerald-500/5 border-emerald-500/20 text-xs">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                    <div>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        GitHub App is fully operational
                      </span>
                      <p className="text-muted-foreground font-sans mt-0.5">
                        ChangeGuard automatically monitors incoming pull requests and evaluates PR revisions for production risk.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link href="/repositories">
                      <Button size="sm" className="gap-1.5 font-mono text-xs">
                        <span>Manage Repositories</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>

                    {status.installationId && (
                      <a
                        href={`https://github.com/settings/installations/${status.installationId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Button variant="outline" size="sm" className="gap-1.5 font-mono text-xs">
                          <span>GitHub Settings</span>
                          <ExternalLink className="h-3 w-3" />
                        </Button>
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Disconnect Control */}
              <div className="border-t pt-4 flex items-center justify-between">
                <div className="text-xs text-muted-foreground">
                  Need to change granted repositories or re-install?
                </div>
                {confirmDisconnect ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-rose-500 font-medium">Are you sure?</span>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={handleDisconnect}
                      disabled={isDisconnecting}
                      className="font-mono text-xs h-7"
                    >
                      {isDisconnecting ? "Disconnecting..." : "Confirm Disconnect"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDisconnect(false)}
                      className="font-mono text-xs h-7"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmDisconnect(true)}
                    className="text-xs font-mono text-muted-foreground hover:text-rose-600 gap-1.5"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    <span>Disconnect GitHub</span>
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Missing Backend Endpoint Notice */}
          {!isLoadingStatus && isEndpointMissing && (
            <div className="space-y-4">
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-xs font-mono">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                  <div className="space-y-2">
                    <div className="font-semibold text-amber-700 dark:text-amber-400">
                      Backend Integration API Contract Pending
                    </div>
                    <p className="font-sans text-muted-foreground leading-relaxed">
                      The frontend requested <code className="text-foreground font-semibold">GET /api/v1/integrations/github/status</code>, but the backend returned HTTP 404 Not Found.
                    </p>
                    <p className="font-sans text-muted-foreground leading-relaxed">
                      In the current backend architecture, <code className="text-foreground">GitHubInstallationManager</code> receives installation records via GitHub webhooks (<code className="text-foreground">POST /api/v1/integrations/github/webhook</code>), but does not yet expose REST endpoints for frontend querying.
                    </p>
                    <div className="rounded border bg-background/80 p-3 space-y-1.5 font-mono text-[11px]">
                      <div className="text-muted-foreground font-semibold">Required Backend Endpoints Contract:</div>
                      <div>• <code className="text-primary">GET /api/v1/integrations/github/status</code> → Current tenant GitHub installation status</div>
                      <div>• <code className="text-primary">GET /api/v1/integrations/github/install-url</code> → GitHub App public installation redirect URL</div>
                      <div>• <code className="text-primary">POST /api/v1/integrations/github/verify</code> → Verify callback installation ID against backend</div>
                      <div>• <code className="text-primary">DELETE /api/v1/integrations/github/installations/&#123;id&#125;</code> → Revoke or remove installation mapping</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action options for developer/evaluator */}
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  onClick={handleConnectGitHub}
                  disabled={isConnecting}
                  className="gap-2 font-mono text-xs"
                >
                  <Github className="h-4 w-4" />
                  <span>{isConnecting ? "Redirecting..." : "Attempt Connect GitHub"}</span>
                </Button>

                <Link href="/onboarding/github/callback?installation_id=1049281&setup_action=install">
                  <Button variant="outline" className="gap-1.5 font-mono text-xs w-full sm:w-auto">
                    <span>Test Callback Page Handler</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>

              {connectError && (
                <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-mono text-rose-600 dark:text-rose-400">
                  {connectError}
                </div>
              )}
            </div>
          )}

          {/* Disconnected State (when endpoint exists but connected: false) */}
          {!isLoadingStatus && !status?.connected && !isEndpointMissing && (
            <div className="space-y-6">
              <div className="grid md:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-lg border bg-muted/20 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <ShieldCheck className="h-4 w-4 text-emerald-500" />
                    <span>Zero Secret Exposure</span>
                  </div>
                  <p className="text-muted-foreground font-sans text-[11px] leading-relaxed">
                    Private keys and webhook secrets remain strictly encapsulated within the Spring Boot backend. The frontend handles only signed session credentials.
                  </p>
                </div>

                <div className="p-4 rounded-lg border bg-muted/20 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <GitBranch className="h-4 w-4 text-blue-500" />
                    <span>Automated PR Intake</span>
                  </div>
                  <p className="text-muted-foreground font-sans text-[11px] leading-relaxed">
                    GitHub automatically notifies ChangeGuard when PRs are opened or synchronized. Every commit SHA is deterministically evaluated.
                  </p>
                </div>

                <div className="p-4 rounded-lg border bg-muted/20 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <Lock className="h-4 w-4 text-amber-500" />
                    <span>Least-Privilege Scopes</span>
                  </div>
                  <p className="text-muted-foreground font-sans text-[11px] leading-relaxed">
                    ChangeGuard requires only repository metadata, pull requests, and commit contents. No administrative access is requested.
                  </p>
                </div>
              </div>

              {connectError && (
                <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-mono text-rose-600 dark:text-rose-400">
                  {connectError}
                </div>
              )}

              {/* Connect Button */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-lg border bg-card">
                <div>
                  <div className="text-sm font-semibold text-foreground">Ready to install AI ChangeGuard</div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    You will be redirected to GitHub to select the repositories you want ChangeGuard to monitor.
                  </p>
                </div>

                <Button
                  size="default"
                  onClick={handleConnectGitHub}
                  disabled={isConnecting}
                  className="gap-2 font-mono text-xs w-full sm:w-auto shrink-0 shadow-sm"
                >
                  <Github className="h-4 w-4" />
                  <span>{isConnecting ? "Redirecting to GitHub..." : "Connect GitHub App"}</span>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Security and Architectural Assurance Card */}
      <Card className="border-dashed bg-muted/10">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2 font-mono">
            <Lock className="h-4 w-4 text-primary" />
            Security Architecture &amp; Trust Boundary
          </CardTitle>
          <CardDescription className="text-xs">
            How AI ChangeGuard protects code, credentials, and tenant isolation (SECURITY_ARCHITECTURE.md)
          </CardDescription>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-2 gap-4 text-xs font-mono text-muted-foreground">
          <div className="space-y-1">
            <div className="font-semibold text-foreground text-xs flex items-center gap-1.5">
              <span>1. Short-Lived Installation Tokens</span>
            </div>
            <p className="font-sans text-[11px] leading-relaxed">
              Tokens are generated on-demand by the backend using RS256 JWTs with a 1-hour expiration window. No persistent access tokens are stored in the database.
            </p>
          </div>

          <div className="space-y-1">
            <div className="font-semibold text-foreground text-xs flex items-center gap-1.5">
              <span>2. HMAC-SHA256 Webhook Verification</span>
            </div>
            <p className="font-sans text-[11px] leading-relaxed">
              Every incoming webhook from GitHub is cryptographically verified against the secret key before any payload bytes are parsed or processed.
            </p>
          </div>

          <div className="space-y-1">
            <div className="font-semibold text-foreground text-xs flex items-center gap-1.5">
              <span>3. Untrusted Code Isolation</span>
            </div>
            <p className="font-sans text-[11px] leading-relaxed">
              Tests discovered via AST analysis are executed exclusively inside disposable Docker containers with memory limits, timeouts, and network disabled (--network none).
            </p>
          </div>

          <div className="space-y-1">
            <div className="font-semibold text-foreground text-xs flex items-center gap-1.5">
              <span>4. Browser Credential Shield</span>
            </div>
            <p className="font-sans text-[11px] leading-relaxed">
              The Next.js frontend never receives GitHub private keys, installation access tokens, or repository source code.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

