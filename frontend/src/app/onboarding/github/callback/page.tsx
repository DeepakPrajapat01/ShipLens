"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Github,
  XCircle,
  LogIn,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  verifyGitHubInstallation,
  ApiClientError,
} from "@/lib/api";
import { GitHubInstallationVerifyResponse } from "@/lib/types";
import { useAuth } from "@/lib/auth-context";
import { GitHubRepositorySelector } from "@/components/github/github-repository-selector";

type CallbackStatus =
  | "VERIFYING"
  | "SUCCESS"
  | "CANCELLED"
  | "INVALID_CALLBACK"
  | "SESSION_EXPIRED"
  | "ERROR";

function GitHubCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [status, setStatus] = React.useState<CallbackStatus>("VERIFYING");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [verificationResult, setVerificationResult] =
    React.useState<GitHubInstallationVerifyResponse | null>(null);
  const [repoSummary, setRepoSummary] = React.useState<{
    authorizedCount: number;
    registeredCount: number;
    unregisteredCount: number;
  } | null>(null);

  const installationIdParam = searchParams.get("installation_id");
  const setupAction = searchParams.get("setup_action");
  const stateParam = searchParams.get("state");
  const errorParam = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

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
    []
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

            {/* Accessible & Registered Repositories */}
            <GitHubRepositorySelector
              onStatusChange={setRepoSummary}
              registerButtonLabel={(n) => `Register Repositories & Continue (${n})`}
              onAfterRegister={() => router.push("/repositories")}
            />

            {repoSummary && repoSummary.unregisteredCount > 0 && (
              <div className="rounded border bg-amber-500/10 border-amber-500/30 p-3 text-xs text-amber-700 dark:text-amber-300">
                GitHub App is connected, but{" "}
                <span className="font-semibold">
                  {repoSummary.unregisteredCount} authorized{" "}
                  {repoSummary.unregisteredCount === 1 ? "repository is" : "repositories are"} not yet monitored
                </span>
                . Register them above before continuing, or import them later from Repositories.
              </div>
            )}

            {repoSummary && repoSummary.authorizedCount > 0 && repoSummary.unregisteredCount === 0 && (
              <div className="rounded border bg-emerald-500/10 border-emerald-500/20 p-3 text-xs text-emerald-700 dark:text-emerald-400">
                All {repoSummary.authorizedCount} authorized repositories are registered and ready for monitoring.
              </div>
            )}
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            <Link href="/repositories" className="w-full sm:w-auto flex-1">
              <Button
                variant={repoSummary && repoSummary.unregisteredCount > 0 ? "outline" : "default"}
                size="default"
                className="w-full gap-1.5 font-mono text-xs"
              >
                <span>
                  {repoSummary && repoSummary.unregisteredCount > 0
                    ? "Skip Registration & Go to Repositories"
                    : "Go to Repositories"}
                </span>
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
