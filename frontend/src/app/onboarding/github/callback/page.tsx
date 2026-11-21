"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Github,
  FolderGit2,
  ShieldAlert,
  Server,
  XCircle,
  LogIn,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  verifyGitHubInstallation,
  ApiClientError,
} from "@/lib/api";
import {
  GitHubInstallationStatus,
  GitHubInstallationVerifyResponse,
} from "@/lib/types";
import { useAuth } from "@/lib/auth-context";

type CallbackStatus =
  | "VERIFYING"
  | "SUCCESS"
  | "CANCELLED"
  | "INVALID_CALLBACK"
  | "SESSION_EXPIRED"
  | "ENDPOINT_PENDING"
  | "ERROR";

function GitHubCallbackContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [status, setStatus] = React.useState<CallbackStatus>("VERIFYING");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [verificationResult, setVerificationResult] =
    React.useState<GitHubInstallationVerifyResponse | null>(null);

  const installationIdParam = searchParams.get("installation_id");
  const setupAction = searchParams.get("setup_action");
  const errorParam = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  const runVerification = React.useCallback(
    async (numericId: number, action: string | null) => {
      setStatus("VERIFYING");
      setErrorMessage(null);
      setErrorCode(null);

      try {
        const result = await verifyGitHubInstallation({
          installationId: numericId,
          setupAction: action,
        });
        setVerificationResult(result);
        if (result.verified) {
          setStatus("SUCCESS");
        } else {
          setStatus("ERROR");
          setErrorMessage(
            result.message ||
              "Backend reported unverified GitHub installation. Check permissions or webhook logs."
          );
        }
      } catch (err: unknown) {
        if (err instanceof ApiClientError) {
          if (err.status === 404) {
            // Backend endpoint is pending implementation
            setStatus("ENDPOINT_PENDING");
            setErrorMessage(
              "Backend verification endpoint (POST /api/v1/integrations/github/verify) is pending implementation."
            );
            return;
          }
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

    // 1. Check if user cancelled at GitHub
    if (errorParam === "access_denied" || errorParam === "user_cancelled") {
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

    // 2. Validate installation_id parameter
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

    // 3. Check authentication status
    if (!isAuthenticated) {
      setStatus("SESSION_EXPIRED");
      setErrorMessage(
        "You must be signed in to ChangeGuard to verify and link a GitHub App installation."
      );
      return;
    }

    // 4. Run backend verification
    runVerification(numericId, setupAction);
  }, [
    isAuthLoading,
    isAuthenticated,
    installationIdParam,
    setupAction,
    errorParam,
    errorDescription,
    runVerification,
  ]);

  return (
    <div className="max-w-xl mx-auto py-10 space-y-6">
      {/* 1. Verifying State */}
      {status === "VERIFYING" && (
        <Card className="text-center">
          <CardHeader className="pb-4">
            <RefreshCw className="h-10 w-10 animate-spin text-primary mx-auto mb-2" />
            <CardTitle className="text-lg font-semibold">
              Verifying GitHub Installation
            </CardTitle>
            <CardDescription className="text-xs">
              Validating installation identity and repository permissions with ChangeGuard backend...
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 font-mono text-xs text-muted-foreground pb-6">
            <div className="rounded border bg-muted/30 p-3 text-left space-y-1">
              <div>• Callback parameter: <span className="text-foreground">installation_id={installationIdParam}</span></div>
              {setupAction && <div>• Setup action: <span className="text-foreground">{setupAction}</span></div>}
              <div>• Communicating with: <span className="text-foreground">POST /api/v1/integrations/github/verify</span></div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 2. Success State */}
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
              Installation #{installationIdParam} has been verified and registered with ChangeGuard.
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

            <div className="rounded border bg-emerald-500/5 border-emerald-500/20 p-3 text-xs space-y-1 font-mono text-muted-foreground">
              <div className="text-emerald-600 dark:text-emerald-400 font-semibold font-sans">
                Next Steps
              </div>
              <p className="font-sans text-[11px]">
                ChangeGuard will automatically intake pull-request webhooks for all authorized repositories and execute deterministic JavaParser AST impact analysis.
              </p>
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
                `/onboarding/github/callback?installation_id=${installationIdParam || ""}&setup_action=${setupAction || ""}`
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

      {/* 6. Backend Endpoint Pending State */}
      {status === "ENDPOINT_PENDING" && (
        <Card className="border-amber-500/30">
          <CardHeader className="text-center pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500 mx-auto mb-2">
              <Server className="h-7 w-7" />
            </div>
            <CardTitle className="text-lg font-semibold text-foreground">
              Installation Callback Captured
            </CardTitle>
            <CardDescription className="text-xs">
              Installation ID #{installationIdParam} safely received from GitHub
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 text-xs font-mono">
            <div className="rounded-lg border bg-amber-500/10 border-amber-500/20 p-3 space-y-2">
              <div className="font-semibold text-amber-700 dark:text-amber-400 font-sans">
                Backend Verification Endpoint Pending Implementation
              </div>
              <p className="text-muted-foreground font-sans text-[11px] leading-relaxed">
                The frontend successfully captured the callback with installation_id ={" "}
                <span className="font-semibold text-foreground">{installationIdParam}</span>.
                However, the backend endpoint <code className="text-foreground">POST /api/v1/integrations/github/verify</code> returned HTTP 404 Not Found.
              </p>
              <p className="text-muted-foreground font-sans text-[11px] leading-relaxed">
                In Phase 8, the backend was configured to receive installations directly via webhook deliveries (<code className="text-foreground">POST /api/v1/integrations/github/webhook</code>). The client verification REST endpoint contract is documented for the backend phase.
              </p>
            </div>

            <div className="rounded border bg-muted/30 p-3 text-[11px] space-y-1 text-muted-foreground">
              <div>• Callback ID: <span className="text-foreground font-bold">#{installationIdParam}</span></div>
              <div>• Setup action: <span className="text-foreground">{setupAction || "install"}</span></div>
              <div>• Status: <span className="text-amber-600 dark:text-amber-400 font-bold">Captured &amp; Pending Server Endpoint</span></div>
            </div>
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            <Link href="/onboarding/github" className="w-full sm:w-auto flex-1">
              <Button size="default" className="w-full gap-1.5 font-mono text-xs">
                <span>View Onboarding Status</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/repositories" className="w-full sm:w-auto">
              <Button variant="outline" size="default" className="w-full font-mono text-xs">
                <span>Repositories</span>
              </Button>
            </Link>
          </CardFooter>
        </Card>
      )}

      {/* 7. General Error State */}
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
              If this error persists, check that the Spring Boot backend is reachable at localhost:8080 and that your user token is valid.
            </p>
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            {installationIdParam && (
              <Button
                size="default"
                onClick={() =>
                  runVerification(parseInt(installationIdParam, 10), setupAction)
                }
                className="w-full sm:w-auto flex-1 gap-1.5 font-mono text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry Verification</span>
              </Button>
            )}
            <Link href="/onboarding/github" className="w-full sm:w-auto">
              <Button variant="outline" size="default" className="w-full font-mono text-xs">
                Back to Onboarding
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

