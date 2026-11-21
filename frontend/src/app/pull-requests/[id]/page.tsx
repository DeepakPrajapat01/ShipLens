"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  GitPullRequest,
  GitCommit,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Loader2,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Info,
  User,
  FolderGit2,
  X,
  Activity,
  GitBranch,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getPullRequest, triggerPullRequestAnalysis, ApiClientError } from "@/lib/api";
import {
  PullRequestDetailDto,
  RiskLevel,
  AnalysisRunSummary,
  AnalysisRunStatus,
} from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function riskVariant(
  level: RiskLevel | null | undefined
): "risk-low" | "risk-moderate" | "risk-high" | "risk-indeterminate" {
  if (level === "LOW") return "risk-low";
  if (level === "MODERATE") return "risk-moderate";
  if (level === "HIGH") return "risk-high";
  return "risk-indeterminate";
}

function riskIcon(level: RiskLevel | null | undefined) {
  if (level === "LOW") return <ShieldCheck className="h-3.5 w-3.5" />;
  if (level === "MODERATE") return <ShieldAlert className="h-3.5 w-3.5" />;
  if (level === "HIGH") return <ShieldX className="h-3.5 w-3.5" />;
  return <Info className="h-3.5 w-3.5" />;
}

function stateBadge(state: string | undefined) {
  const s = state?.toUpperCase() ?? "OPEN";
  if (s === "OPEN") {
    return (
      <Badge variant="success" className="text-[10px] font-mono gap-1 py-0.5">
        <GitPullRequest className="h-3 w-3" />
        OPEN
      </Badge>
    );
  }
  if (s === "MERGED") {
    return (
      <Badge variant="default" className="text-[10px] font-mono gap-1 py-0.5">
        <CheckCircle2 className="h-3 w-3" />
        MERGED
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-[10px] font-mono gap-1 py-0.5 text-muted-foreground">
      <X className="h-3 w-3" />
      {s}
    </Badge>
  );
}

function runStatusBadge(status: AnalysisRunStatus) {
  switch (status) {
    case "COMPLETED":
      return (
        <Badge variant="success" className="text-[10px] font-mono gap-1 py-0.5">
          <CheckCircle2 className="h-3 w-3" />
          COMPLETED
        </Badge>
      );
    case "RUNNING":
      return (
        <Badge variant="warning" className="text-[10px] font-mono gap-1 py-0.5">
          <RefreshCw className="h-3 w-3 animate-spin" />
          RUNNING
        </Badge>
      );
    case "PENDING":
      return (
        <Badge variant="outline" className="text-[10px] font-mono gap-1 py-0.5">
          <Clock className="h-3 w-3" />
          PENDING
        </Badge>
      );
    case "FAILED":
      return (
        <Badge variant="destructive" className="text-[10px] font-mono gap-1 py-0.5">
          <AlertCircle className="h-3 w-3" />
          FAILED
        </Badge>
      );
    case "CANCELLED":
      return (
        <Badge variant="outline" className="text-[10px] font-mono gap-1 py-0.5 text-muted-foreground">
          <X className="h-3 w-3" />
          CANCELLED
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10px] font-mono py-0.5">
          {status}
        </Badge>
      );
  }
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

function formatRelative(iso: string | null | undefined) {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

/* ------------------------------------------------------------------ */
/* Analysis Run Row                                                     */
/* ------------------------------------------------------------------ */

function AnalysisRunRow({ run }: { run: AnalysisRunSummary }) {
  const isLatest = run.riskLevel !== null;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border bg-card p-3">
      {/* Left */}
      <div className="space-y-1.5 min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          {runStatusBadge(run.status)}
          {run.riskLevel && (
            <Badge
              variant={riskVariant(run.riskLevel)}
              className="text-[10px] font-mono gap-1 py-0.5"
            >
              {riskIcon(run.riskLevel)}
              {run.riskLevel}
              {run.overallScore >= 0 ? ` (${run.overallScore})` : ""}
            </Badge>
          )}
          <span className="font-mono text-[11px] text-muted-foreground">
            {run.stage?.replace(/_/g, " ")}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground flex-wrap">
          <span>
            base: <code className="text-foreground">{run.baseRevision?.slice(0, 7) ?? "—"}</code>
          </span>
          <span>→</span>
          <span>
            head: <code className="text-foreground">{run.targetRevision?.slice(0, 7) ?? "—"}</code>
          </span>
          <span>•</span>
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatRelative(run.createdAt)}
          </span>
          {run.completedAt && (
            <>
              <span>•</span>
              <span>Completed: {formatDate(run.completedAt)}</span>
            </>
          )}
        </div>

        {/* Progress bar for running */}
        {(run.status === "RUNNING" || run.status === "PENDING") && (
          <div className="mt-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground mb-0.5">
              <span>Progress</span>
              <span>{run.progressPercent}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${run.progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {run.errorMessage && (
          <p className="text-[11px] text-rose-500 font-mono truncate">{run.errorMessage}</p>
        )}
      </div>

      {/* Right: navigate to analysis */}
      <div className="shrink-0 flex items-center gap-2">
        <Link href={`/analysis/${encodeURIComponent(run.runId)}`}>
          <Button size="sm" variant="outline" className="font-mono text-xs gap-1.5 h-7">
            <Activity className="h-3.5 w-3.5 text-primary" />
            <span>View Progress</span>
            <ArrowRight className="h-3 w-3" />
          </Button>
        </Link>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default function PullRequestDetailPage() {
  const params = useParams();
  const id =
    typeof params?.id === "string"
      ? params.id
      : Array.isArray(params?.id)
      ? params.id[0]
      : "";

  const [detail, setDetail] = React.useState<PullRequestDetailDto | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isTriggering, setIsTriggering] = React.useState(false);
  const [triggerNotice, setTriggerNotice] = React.useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleTriggerAnalysis = async () => {
    if (!id || isTriggering) return;
    setIsTriggering(true);
    setTriggerNotice(null);
    try {
      const res = await triggerPullRequestAnalysis(id);
      setTriggerNotice({
        type: "success",
        text: `Analysis run initiated (${res.runId}). Progress will update as pipeline stages complete.`,
      });
      await load();
    } catch (err) {
      setTriggerNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to trigger analysis.",
      });
    } finally {
      setIsTriggering(false);
    }
  };

  const load = React.useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await getPullRequest(id);
      setDetail(data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 404) {
          setError("Pull request not found. It may have been removed or not yet tracked.");
        } else if (err.status === 403) {
          setError("You do not have permission to view this pull request.");
        } else {
          setError(err.message);
        }
      } else {
        setError(err instanceof Error ? err.message : "Failed to load pull request.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    load();
  }, [load]);

  /* Loading */
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="text-xs font-mono text-muted-foreground">Loading pull request…</p>
        </div>
      </div>
    );
  }

  /* Error */
  if (error || !detail) {
    return (
      <div className="space-y-4">
        <Link href="/pull-requests">
          <Button variant="ghost" size="sm" className="gap-1.5 font-mono text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Pull Requests
          </Button>
        </Link>
        <Card className="border-rose-500/30 bg-rose-500/5">
          <CardContent className="p-6 flex gap-3 items-start">
            <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-sm text-rose-600 dark:text-rose-400">
                Unable to load pull request
              </div>
              <p className="text-xs text-muted-foreground mt-1">{error ?? "Unknown error."}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 font-mono text-xs gap-1.5"
                onClick={load}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { pullRequest: pr, associatedRuns } = detail;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
        <Link
          href="/pull-requests"
          className="hover:text-foreground transition-colors flex items-center gap-1"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Pull Requests
        </Link>
        <span>/</span>
        <span className="text-foreground">#{pr.prNumber}</span>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border bg-muted/50">
            <GitPullRequest className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-bold text-muted-foreground">
                #{pr.prNumber}
              </span>
              <h1 className="text-xl font-bold tracking-tight leading-snug">
                {pr.title}
              </h1>
            </div>
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              {stateBadge(pr.state)}
              {pr.latestRiskLevel && (
                <Badge
                  variant={riskVariant(pr.latestRiskLevel)}
                  className="text-[10px] font-mono gap-1 py-0.5"
                >
                  {riskIcon(pr.latestRiskLevel)}
                  {pr.latestRiskLevel}
                  {pr.latestRiskScore !== null && pr.latestRiskScore !== undefined && pr.latestRiskScore >= 0
                    ? ` (${pr.latestRiskScore})`
                    : ""}
                </Badge>
              )}
              {!pr.latestRiskLevel && pr.latestRunId && (
                <Badge variant="warning" className="text-[10px] font-mono gap-1 py-0.5">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  ANALYSING
                </Badge>
              )}
              {!pr.latestRunId && (
                <Badge variant="outline" className="text-[10px] font-mono py-0.5 text-muted-foreground">
                  NO ANALYSIS
                </Badge>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="default"
            size="sm"
            onClick={handleTriggerAnalysis}
            disabled={isTriggering || isLoading}
            className="gap-1.5 font-mono text-xs"
          >
            {isTriggering ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Activity className="h-3.5 w-3.5" />
            )}
            <span>{isTriggering ? "Triggering…" : "Trigger Analysis"}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={load}
            disabled={isLoading || isTriggering}
            className="gap-1.5 font-mono text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Trigger Notice Banner */}
      {triggerNotice && (
        <div
          className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs font-mono ${
            triggerNotice.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400"
              : "border-rose-500/30 bg-rose-500/5 text-rose-600 dark:text-rose-400"
          }`}
        >
          {triggerNotice.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          )}
          <div className="flex-1">
            <div className="font-semibold">
              {triggerNotice.type === "success" ? "Analysis Initiated" : "Analysis Trigger Error"}
            </div>
            <p className="mt-0.5 text-[11px] font-sans opacity-90">{triggerNotice.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setTriggerNotice(null)}
            className="text-muted-foreground hover:text-foreground shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Meta cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
        <div className="rounded-lg border bg-card p-3">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
            Repository
          </div>
          <div className="font-semibold text-foreground flex items-center gap-1 truncate">
            <FolderGit2 className="h-3 w-3 text-primary shrink-0" />
            <span className="truncate" title={pr.repositoryFullName ?? pr.repositoryId}>
              {pr.repositoryFullName ?? pr.repositoryId}
            </span>
          </div>
        </div>
        <div className="rounded-lg border bg-card p-3">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
            Author
          </div>
          <div className="font-semibold text-foreground flex items-center gap-1">
            <User className="h-3 w-3 text-primary" />
            {pr.authorLogin ? `@${pr.authorLogin}` : "—"}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-3">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
            Opened
          </div>
          <div className="font-semibold text-foreground">
            {formatRelative(pr.createdAt)}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            {formatDate(pr.createdAt)}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-3">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
            Updated
          </div>
          <div className="font-semibold text-foreground">
            {formatRelative(pr.updatedAt)}
          </div>
        </div>
      </div>

      {/* Branch comparison */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold font-mono flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-primary" />
            Branch Comparison
          </CardTitle>
          <CardDescription className="text-xs">
            Commits being evaluated for production risk.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            {/* Base */}
            <div className="flex-1 rounded-lg border bg-muted/30 p-3 font-mono text-xs">
              <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                Base (target)
              </div>
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-muted-foreground" />
                {pr.baseRef}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                SHA: <code className="text-foreground">{pr.baseSha?.slice(0, 12) ?? "—"}</code>
              </div>
            </div>

            <ArrowRight className="h-5 w-5 text-muted-foreground shrink-0 self-center rotate-0" />

            {/* Head */}
            <div className="flex-1 rounded-lg border bg-primary/5 border-primary/20 p-3 font-mono text-xs">
              <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                Head (source)
              </div>
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <GitCommit className="h-3.5 w-3.5 text-primary" />
                {pr.headRef}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                SHA: <code className="text-foreground">{pr.headSha?.slice(0, 12) ?? "—"}</code>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Associated Analysis Runs */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold font-mono flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                Analysis Runs
                {associatedRuns.length > 0 && (
                  <Badge variant="secondary" className="text-[10px] font-mono ml-1">
                    {associatedRuns.length}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                ChangeGuard analysis pipeline executions associated with this pull request.
              </CardDescription>
            </div>
            {pr.latestRunId && associatedRuns.some((r) => r.riskLevel !== null) && (
              <Link
                href={`/risk-analysis?runId=${encodeURIComponent(
                  associatedRuns.find((r) => r.riskLevel !== null)?.runId ?? ""
                )}`}
              >
                <Button size="sm" variant="outline" className="font-mono text-xs gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 text-primary" />
                  View Risk Report
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {associatedRuns.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground text-xs font-mono">
              <Activity className="h-6 w-6 mx-auto mb-2 opacity-40" />
              <p>No analysis runs associated with this pull request.</p>
              <p className="text-[11px] font-sans mt-0.5">
                Analysis is triggered automatically when GitHub delivers a PR webhook event, or
                manually via the backend API.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {associatedRuns.map((run) => (
                <AnalysisRunRow key={run.runId} run={run} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Repository navigation */}
      <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground font-mono">
        <div>
          Repository ID:{" "}
          <code className="text-foreground">{pr.repositoryId}</code>
        </div>
        <Link href={`/repositories/${pr.repositoryId}`}>
          <Button variant="ghost" size="sm" className="font-mono text-xs gap-1.5 h-7">
            <FolderGit2 className="h-3.5 w-3.5" />
            View Repository
            <ArrowRight className="h-3 w-3" />
          </Button>
        </Link>
      </div>
    </div>
  );
}

