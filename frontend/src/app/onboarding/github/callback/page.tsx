"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Github,
  FolderGit2,
  XCircle,
  LogIn,
  Lock,
  Globe,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  verifyGitHubInstallation,
  listGitHubInstallationRepositories,
  selectGitHubInstallationRepositories,
  ApiClientError,
} from "@/lib/api";
import {
  GitHubInstallationVerifyResponse,
  GitHubRepositoryInfo,
  ManagedRepository,
} from "@/lib/types";
import { useAuth } from "@/lib/auth-context";

type CallbackStatus =
  | "VERIFYING"
  | "SUCCESS"
  | "CANCELLED"
  | "INVALID_CALLBACK"
  | "SESSION_EXPIRED"
  | "ERROR";

function GitHubCallbackContent() {
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [status, setStatus] = React.useState<CallbackStatus>("VERIFYING");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [verificationResult, setVerificationResult] =
    React.useState<GitHubInstallationVerifyResponse | null>(null);

  // Repository listing & selection state
  const [repositories, setRepositories] = React.useState<GitHubRepositoryInfo[]>([]);
  const [isLoadingRepos, setIsLoadingRepos] = React.useState(false);
  const [repoError, setRepoError] = React.useState<string | null>(null);
  const [selectedRepos, setSelectedRepos] = React.useState<Set<string>>(new Set());
  const [isRegistering, setIsRegistering] = React.useState(false);
  const [registeredRepos, setRegisteredRepos] = React.useState<ManagedRepository[] | null>(null);

  const installationIdParam = searchParams.get("installation_id");
  const setupAction = searchParams.get("setup_action");
  const stateParam = searchParams.get("state");
  const errorParam = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  const loadAccessibleRepositories = React.useCallback(async () => {
    setIsLoadingRepos(true);
    setRepoError(null);
    try {
      const repos = await listGitHubInstallationRepositories();
      setRepositories(repos);
      setSelectedRepos(new Set(repos.map((r) => r.fullName)));
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        if (err.status === 403) {
          setRepoError(
            "GitHub App permissions were revoked or access to repositories was denied. Please check your GitHub App permissions."
          );
        } else if (err.status === 404) {
          setRepoError(
            "The GitHub App installation was deleted or could not be found. Please reconnect your GitHub App."
          );
        } else {
          setRepoError(err.message);
        }
      } else {
        setRepoError(
          err instanceof Error
            ? err.message
            : "Failed to load accessible GitHub repositories."
        );
      }
    } finally {
      setIsLoadingRepos(false);
    }
  }, []);

  const runVerification = React.useCallback(
    async (numericId: number, action: string | null, state: string) => {
      setStatus("VERIFYING");
      setErrorMessage(null);
      setErrorCode(null);

      try {
        const result = await verifyGitHubInstallation({
          installationId: numericId,
          setupAction: action,
          state,
        });
        setVerificationResult(result);
        if (result.verified) {
          setStatus("SUCCESS");
          void loadAccessibleRepositories();
        } else {
          setStatus("ERROR");
          setErrorMessage(
            result.message ||
              "Backend reported unverified GitHub installation. Check permissions or webhook configuration."
          );
        }
      } catch (err: unknown) {
        if (err instanceof ApiClientError) {
          if (err.status === 401) {
            setStatus("SESSION_EXPIRED");
            setErrorMessage(
              "Your ChangeGuard session expired while completing installation on GitHub. Please log in again to verify the connection."
            );
            return;
          }
          setErrorCode(err.code);
          setErrorMessage(err.message);
        } else {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : "Failed to connect to ChangeGuard backend for verification."
          );
        }
        setStatus("ERROR");
      }
    },
    [loadAccessibleRepositories]
  );

  React.useEffect(() => {
    if (isAuthLoading) return;

    // 1. Check if user cancelled or denied authorization at GitHub
    if (
      errorParam === "access_denied" ||
      errorParam === "user_cancelled" ||
      setupAction === "cancel" ||
      setupAction === "cancelled"
    ) {
      setStatus("CANCELLED");
      setErrorMessage(
        errorDescription ||
          "Installation was cancelled on GitHub. No permissions or repositories were granted."
      );
      return;
    }

    if (errorParam) {
      setStatus("ERROR");
      setErrorCode(errorParam);
      setErrorMessage(
        errorDescription || "GitHub returned an error during the installation flow."
      );
      return;
    }

    // 2. Validate installation_id and state parameters
    if (!installationIdParam) {
      setStatus("INVALID_CALLBACK");
      setErrorMessage(
        "Missing required 'installation_id' query parameter in GitHub callback."
      );
      return;
    }

    const numericId = parseInt(installationIdParam, 10);
    if (isNaN(numericId) || numericId <= 0) {
      setStatus("INVALID_CALLBACK");
      setErrorMessage(
        `Invalid installation_id '${installationIdParam}'. Expected a positive numeric identifier.`
      );
      return;
    }

    if (!stateParam || !stateParam.trim()) {
      setStatus("INVALID_CALLBACK");
      setErrorMessage(
        "Missing required 'state' security parameter in GitHub callback. Please restart onboarding from ChangeGuard."
      );
      return;
    }

    // 3. Check authentication status
    if (!isAuthenticated) {
      setStatus("SESSION_EXPIRED");
      setErrorMessage(
        "You must be signed in to ChangeGuard to verify and link a GitHub App installation."
      );
      return;
    }

    // 4. Run backend verification
    void runVerification(numericId, setupAction, stateParam.trim());
  }, [
    isAuthLoading,
    isAuthenticated,
    installationIdParam,
    setupAction,
    stateParam,
    errorParam,
    errorDescription,
    runVerification,
  ]);

  const toggleRepo = (fullName: string) => {
    setSelectedRepos((prev) => {
      const next = new Set(prev);
      if (next.has(fullName)) {
        next.delete(fullName);
      } else {
        next.add(fullName);
      }
      return next;
    });
  };

  const handleRegisterSelected = async () => {
    if (selectedRepos.size === 0) return;
    setIsRegistering(true);
    setRepoError(null);
    try {
      const created = await selectGitHubInstallationRepositories(Array.from(selectedRepos));
      setRegisteredRepos(created);
    } catch (err: unknown) {
      setRepoError(
        err instanceof Error
          ? err.message
          : "Failed to register selected repositories."
      );
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-10 space-y-6">
      {/* 1. Verifying State */}
      {status === "VERIFYING" && (
        <Card className="text-center">
          <CardHeader className="pb-4">
            <RefreshCw className="h-10 w-10 animate-spin text-primary mx-auto mb-2" />
            <CardTitle className="text-lg font-semibold">
              Verifying GitHub Installation
            </CardTitle>
            <CardDescription className="text-xs">
              Validating callback state, installation identity, and repository permissions...
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 font-mono text-xs text-muted-foreground pb-6">
            <div className="rounded border bg-muted/30 p-3 text-left space-y-1">
              <div>• Callback parameter: <span className="text-foreground">installation_id={installationIdParam}</span></div>
              {setupAction && <div>• Setup action: <span className="text-foreground">{setupAction}</span></div>}
              <div>• State validation: <span className="text-foreground">Bound cryptographic token</span></div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 2. Success State + Repository Selection */}
      {status === "SUCCESS" && (
        <Card className="border-emerald-500/30">
          <CardHeader className="text-center pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500 mx-auto mb-2">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <CardTitle className="text-lg font-semibold text-foreground">
              GitHub App Connected Successfully!
            </CardTitle>
            <CardDescription className="text-xs">
              Installation #{installationIdParam} has been verified and linked to your ChangeGuard account.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {verificationResult?.installation && (
              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                <div className="rounded border bg-card p-2.5">
                  <span className="text-[10px] text-muted-foreground uppercase block">Account</span>
                  <span className="font-bold text-foreground">
                    {verificationResult.installation.accountLogin || "Connected"}
                  </span>
                </div>
                <div className="rounded border bg-card p-2.5">
                  <span className="text-[10px] text-muted-foreground uppercase block">Repository Scope</span>
                  <span className="font-bold text-foreground capitalize">
                    {verificationResult.installation.repositorySelection || "All"}
                  </span>
                </div>
              </div>
            )}

            {/* Accessible Repositories */}
            <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <FolderGit2 className="h-4 w-4 text-primary" />
                  <span>Accessible Repositories</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={loadAccessibleRepositories}
                  disabled={isLoadingRepos}
                  className="h-7 px-2 text-xs font-mono"
                >
                  <RefreshCw className={`h-3 w-3 mr-1 ${isLoadingRepos ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
              </div>

              {isLoadingRepos && (
                <div className="py-4 text-center text-xs font-mono text-muted-foreground">
                  Loading repositories from GitHub installation...
                </div>
              )}

              {repoError && (
                <div className="rounded border bg-rose-500/10 border-rose-500/20 p-3 text-xs text-rose-600 dark:text-rose-400">
                  {repoError}
                </div>
              )}

              {!isLoadingRepos && !repoError && repositories.length === 0 && (
                <div className="py-3 text-xs text-muted-foreground">
                  No repositories were returned for this installation. Update repository access in GitHub settings if needed.
                </div>
              )}

              {!isLoadingRepos && repositories.length > 0 && (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {repositories.map((repo) => {
                    const checked = selectedRepos.has(repo.fullName);
                    return (
                      <label
                        key={repo.fullName}
                        className="flex items-center justify-between rounded border bg-background px-3 py-2 text-xs cursor-pointer hover:bg-muted/40"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRepo(repo.fullName)}
                            className="h-4 w-4 rounded border-input"
                          />
                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-foreground truncate">
                              {repo.fullName}
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {repo.name} • branch: {repo.defaultBranch || "main"}
                            </div>
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px] font-mono shrink-0 gap-1">
                          {repo.privateRepo ? (
                            <>
                              <Lock className="h-2.5 w-2.5" />
                              Private
                            </>
                          ) : (
                            <>
                              <Globe className="h-2.5 w-2.5" />
                              Public
                            </>
                          )}
                        </Badge>
                      </label>
                    );
                  })}
                </div>
              )}

              {registeredRepos && (
                <div className="rounded border bg-emerald-500/10 border-emerald-500/20 p-2.5 text-xs text-emerald-700 dark:text-emerald-400">
                  Registered {registeredRepos.length} {registeredRepos.length === 1 ? "repository" : "repositories"} to your ChangeGuard workspace.
                </div>
              )}

              {!isLoadingRepos && repositories.length > 0 && (
                <Button
                  size="sm"
                  onClick={handleRegisterSelected}
                  disabled={isRegistering || selectedRepos.size === 0}
                  className="w-full font-mono text-xs"
                >
                  {isRegistering
                    ? "Registering Repositories..."
                    : `Register Selected (${selectedRepos.size})`}
                </Button>
              )}
            </div>
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            <Link href="/repositories" className="w-full sm:w-auto flex-1">
              <Button size="default" className="w-full gap-1.5 font-mono text-xs">
                <span>Go to Repositories</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/onboarding/github" className="w-full sm:w-auto">
              <Button variant="outline" size="default" className="w-full font-mono text-xs">
                View Status
              </Button>
            </Link>
          </CardFooter>
        </Card>
      )}

      {/* 3. User Cancelled State */}
      {status === "CANCELLED" && (
        <Card className="border-amber-500/30">
          <CardHeader className="text-center pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500 mx-auto mb-2">
              <AlertCircle className="h-7 w-7" />
            </div>
            <CardTitle className="text-lg font-semibold text-foreground">
              Installation Cancelled
            </CardTitle>
            <CardDescription className="text-xs">
              The GitHub App authorization was cancelled before completion.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 text-xs">
            <p className="text-muted-foreground text-center font-sans">
              {errorMessage}
            </p>
            <p className="text-muted-foreground text-center font-sans text-[11px]">
              No repositories or permissions were modified. You can restart the onboarding process whenever you are ready.
            </p>
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            <Link href="/onboarding/github" className="w-full sm:w-auto flex-1">
              <Button size="default" className="w-full gap-1.5 font-mono text-xs">
                <Github className="h-4 w-4" />
                <span>Retry Connection</span>
              </Button>
            </Link>
            <Link href="/" className="w-full sm:w-auto">
              <Button variant="outline" size="default" className="w-full font-mono text-xs">
                Return to Dashboard
              </Button>
            </Link>
          </CardFooter>
        </Card>
      )}

      {/* 4. Invalid Callback State */}
      {status === "INVALID_CALLBACK" && (
        <Card className="border-rose-500/30">
          <CardHeader className="text-center pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10 text-rose-500 mx-auto mb-2">
              <XCircle className="h-7 w-7" />
            </div>
            <CardTitle className="text-lg font-semibold text-foreground">
              Invalid Installation Callback
            </CardTitle>
            <CardDescription className="text-xs">
              The URL parameters received from GitHub were malformed or missing.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 text-xs font-mono">
            <div className="rounded border bg-rose-500/10 border-rose-500/20 p-3 text-rose-600 dark:text-rose-400">
              {errorMessage}
            </div>
            <p className="text-muted-foreground font-sans text-[11px]">
              To securely connect your GitHub account, start the installation flow from the ChangeGuard onboarding page.
            </p>
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            <Link href="/onboarding/github" className="w-full">
              <Button size="default" className="w-full gap-1.5 font-mono text-xs">
                <span>Start GitHub Onboarding</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardFooter>
        </Card>
      )}

      {/* 5. Session Expired State */}
      {status === "SESSION_EXPIRED" && (
        <Card className="border-amber-500/30">
          <CardHeader className="text-center pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500 mx-auto mb-2">
              <LogIn className="h-7 w-7" />
            </div>
            <CardTitle className="text-lg font-semibold text-foreground">
              Session Authentication Required
            </CardTitle>
            <CardDescription className="text-xs">
              Your ChangeGuard session needs authentication to verify this GitHub installation.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 text-xs font-mono">
            <p className="text-muted-foreground font-sans text-center">
              {errorMessage}
            </p>
            {installationIdParam && (
              <div className="rounded border bg-muted/40 p-2.5 text-center text-[11px] text-muted-foreground">
                Installation ID: <span className="text-foreground font-bold">#{installationIdParam}</span>
              </div>
            )}
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            <Link
              href={`/login?from=${encodeURIComponent(
                `/onboarding/github/callback?installation_id=${installationIdParam || ""}&setup_action=${setupAction || ""}&state=${stateParam || ""}`
              )}`}
              className="w-full"
            >
              <Button size="default" className="w-full gap-1.5 font-mono text-xs">
                <LogIn className="h-4 w-4" />
                <span>Log In &amp; Resume Verification</span>
              </Button>
            </Link>
          </CardFooter>
        </Card>
      )}

      {/* 6. General Error State */}
      {status === "ERROR" && (
        <Card className="border-rose-500/30">
          <CardHeader className="text-center pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10 text-rose-500 mx-auto mb-2">
              <AlertCircle className="h-7 w-7" />
            </div>
            <CardTitle className="text-lg font-semibold text-foreground">
              Verification Failed
            </CardTitle>
            <CardDescription className="text-xs">
              Unable to confirm GitHub App installation with ChangeGuard backend
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 text-xs font-mono">
            <div className="rounded border bg-rose-500/10 border-rose-500/20 p-3 text-rose-600 dark:text-rose-400">
              {errorCode && <div className="font-bold mb-1">Code: {errorCode}</div>}
              <div>{errorMessage || "Unknown error occurred during installation verification."}</div>
            </div>
            <p className="text-muted-foreground font-sans text-[11px]">
              Restart GitHub App onboarding to issue a fresh verification state if your previous state expired or was already used.
            </p>
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            <Link href="/onboarding/github" className="w-full">
              <Button size="default" className="w-full font-mono text-xs">
                Restart GitHub Onboarding
              </Button>
            </Link>
          </CardFooter>
        </Card>
      )}
    </div>
  );
}

export default function GitHubCallbackPage() {
  return (
    <React.Suspense
      fallback={
        <div className="max-w-xl mx-auto py-16 text-center space-y-3 font-mono text-xs text-muted-foreground">
          <RefreshCw className="h-8 w-8 animate-spin mx-auto text-primary" />
          <div>Loading GitHub callback context...</div>
        </div>
      }
    >
      <GitHubCallbackContent />
    </React.Suspense>
  );
}
