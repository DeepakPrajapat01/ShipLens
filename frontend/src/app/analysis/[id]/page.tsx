"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Activity,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Clock,
  X,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Info,
  FolderGit2,
  GitCommit,
  GitPullRequest,
  Loader2,
  Terminal,
  AlertTriangle,
  Radio,
  Share2,
  FlaskConical,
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
import {
  getAnalysisRun,
  getAnalysisStages,
  cancelAnalysisRun,
  listPullRequests,
  ApiClientError,
} from "@/lib/api";
import {
  AnalysisRun,
  AnalysisStageDetailDto,
  AnalysisRunStatus,
  RiskLevel,
  PullRequestSummaryDto,
} from "@/lib/types";
import { PipelineProgress } from "@/components/analysis/pipeline-progress";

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

function statusBadge(status: AnalysisRunStatus) {
  switch (status) {
    case "COMPLETED":
      return (
        <Badge variant="success" className="text-xs font-mono gap-1 py-0.5">
          <CheckCircle2 className="h-3.5 w-3.5" />
          COMPLETED
        </Badge>
      );
    case "RUNNING":
      return (
        <Badge variant="warning" className="text-xs font-mono gap-1 py-0.5">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          RUNNING
        </Badge>
      );
    case "PENDING":
      return (
        <Badge variant="outline" className="text-xs font-mono gap-1 py-0.5">
          <Clock className="h-3.5 w-3.5" />
          QUEUED
        </Badge>
      );
    case "FAILED":
      return (
        <Badge variant="destructive" className="text-xs font-mono gap-1 py-0.5">
          <AlertCircle className="h-3.5 w-3.5" />
          FAILED
        </Badge>
      );
    case "CANCELLED":
      return (
        <Badge variant="outline" className="text-xs font-mono gap-1 py-0.5 text-muted-foreground">
          <X className="h-3.5 w-3.5" />
          CANCELLED
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-xs font-mono py-0.5">
          {status}
        </Badge>
      );
  }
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

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

function formatDuration(
  startIso: string | null | undefined,
  endIso: string | null | undefined
): string | null {
  if (!startIso) return null;
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  const diff = Math.max(0, end - start);
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return `${secs} seconds`;
  const mins = Math.floor(secs / 60);
  const remSecs = secs % 60;
  return `${mins}m ${remSecs}s`;
}

function extractRepoName(path: string): string {
  if (!path) return "Repository";
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : path;
}

/* ------------------------------------------------------------------ */
/* Page Component                                                     */
/* ------------------------------------------------------------------ */

export default function AnalysisRunDetailPage() {
  const params = useParams();
  const router = useRouter();
  const runId =
    typeof params?.id === "string"
      ? params.id
      : Array.isArray(params?.id)
      ? params.id[0]
      : "";

  const [run, setRun] = React.useState<AnalysisRun | null>(null);
  const [stages, setStages] = React.useState<AnalysisStageDetailDto[]>([]);
  const [associatedPr, setAssociatedPr] = React.useState<PullRequestSummaryDto | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isCancelling, setIsCancelling] = React.useState(false);
  const [cancelNotice, setCancelNotice] = React.useState<string | null>(null);
  const [isLivePolling, setIsLivePolling] = React.useState(false);

  const isMountedRef = React.useRef(true);
  const isFetchingRef = React.useRef(false);

  const fetchRunData = React.useCallback(
    async (silent = false) => {
      if (!runId || isFetchingRef.current) return;
      isFetchingRef.current = true;
      if (!silent) setIsLoading(true);
      setError(null);

      try {
        const [runData, stagesData, prsData] = await Promise.all([
          getAnalysisRun(runId),
          getAnalysisStages(runId).catch(() => [] as AnalysisStageDetailDto[]),
          listPullRequests().catch(() => [] as PullRequestSummaryDto[]),
        ]);

        if (isMountedRef.current) {
          setRun(runData);
          setStages(stagesData);

          // Find associated PR by latestRunId or by matching revisions
          const matchedPr = prsData.find(
            (p) =>
              p.latestRunId === runId ||
              (p.baseSha === runData.baseRevision && p.headSha === runData.targetRevision)
          );
          setAssociatedPr(matchedPr ?? null);
        }
      } catch (err) {
        if (isMountedRef.current) {
          if (err instanceof ApiClientError) {
            if (err.status === 404) {
              setError("Analysis run not found. It may have been deleted or expired.");
            } else if (err.status === 403) {
              setError("You do not have permission to view this analysis run.");
            } else {
              setError(err.message);
            }
          } else {
            setError(err instanceof Error ? err.message : "Failed to load analysis run.");
          }
        }
      } finally {
        isFetchingRef.current = false;
        if (isMountedRef.current && !silent) {
          setIsLoading(false);
        }
      }
    },
    [runId]
  );

  // Initial mount load
  React.useEffect(() => {
    isMountedRef.current = true;
    fetchRunData(false);
    return () => {
      isMountedRef.current = false;
    };
  }, [fetchRunData]);

  // Controlled real-time polling (every 2.5 seconds while active)
  React.useEffect(() => {
    if (!run) return;

    const isActive = run.status === "RUNNING" || run.status === "PENDING";
    setIsLivePolling(isActive);

    if (!isActive) return;

    const intervalId = setInterval(() => {
      if (isMountedRef.current) {
        fetchRunData(true);
      }
    }, 2500);

    return () => {
      clearInterval(intervalId);
    };
  }, [run, fetchRunData]);

  // Cancellation handler
  const handleCancelRun = async () => {
    if (!runId || isCancelling) return;
    const confirmed = window.confirm(
      "Are you sure you want to cancel this active analysis run? Partial pipeline artifacts will be marked CANCELLED."
    );
    if (!confirmed) return;

    setIsCancelling(true);
    setCancelNotice(null);
    try {
      const updated = await cancelAnalysisRun(runId);
      setRun(updated);
      setCancelNotice("Analysis run cancelled successfully.");
      await fetchRunData(true);
    } catch (err) {
      setCancelNotice(
        err instanceof Error ? `Failed to cancel run: ${err.message}` : "Failed to cancel run."
      );
    } finally {
      setIsCancelling(false);
    }
  };

  /* Loading State */
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="text-center space-y-3 font-mono">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="text-xs text-muted-foreground">Loading analysis run #{runId}…</p>
        </div>
      </div>
    );
  }

  /* Error State */
  if (error || !run) {
    return (
      <div className="space-y-4">
        <Link href="/analysis">
          <Button variant="ghost" size="sm" className="gap-1.5 font-mono text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Analysis Runs
          </Button>
        </Link>
        <Card className="border-rose-500/30 bg-rose-500/5">
          <CardContent className="p-6 flex gap-3 items-start">
            <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-sm text-rose-600 dark:text-rose-400">
                Unable to load analysis run
              </div>
              <p className="text-xs text-muted-foreground mt-1">{error ?? "Run not found."}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 font-mono text-xs gap-1.5"
                onClick={() => fetchRunData(false)}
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

  const repoName = extractRepoName(run.repositoryPath);
  const duration = formatDuration(run.createdAt, run.completedAt);
  const isTerminal =
    run.status === "COMPLETED" || run.status === "FAILED" || run.status === "CANCELLED";

  return (
    <div className="space-y-6">
      {/* Breadcrumb Navigation */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
        <Link
          href="/analysis"
          className="hover:text-foreground transition-colors flex items-center gap-1"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Analysis Runs
        </Link>
        <span>/</span>
        <span className="text-foreground truncate max-w-xs">{run.runId}</span>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border bg-muted/50">
            <Activity className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold tracking-tight font-mono">{run.runId}</h1>
              {statusBadge(run.status)}
              {run.riskReport && (
                <Badge
                  variant={riskVariant(run.riskReport.riskLevel)}
                  className="text-xs font-mono gap-1 py-0.5"
                >
                  {riskIcon(run.riskReport.riskLevel)}
                  {run.riskReport.riskLevel} ({run.riskReport.overallScore})
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground font-mono flex-wrap">
              <span>Repository: <strong className="text-foreground">{repoName}</strong></span>
              {associatedPr && (
                <>
                  <span>•</span>
                  <Link
                    href={`/pull-requests/${associatedPr.id}`}
                    className="flex items-center gap-1 text-primary hover:underline"
                  >
                    <GitPullRequest className="h-3.5 w-3.5" />
                    PR #{associatedPr.prNumber} ({associatedPr.title})
                  </Link>
                </>
              )}
              <span>•</span>
              <span>Started {formatRelative(run.createdAt)}</span>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto flex-wrap">
          {isLivePolling && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border bg-primary/5 text-[11px] font-mono text-primary">
              <Radio className="h-3.5 w-3.5 animate-pulse text-primary" />
              <span>Live Updates (2.5s)</span>
            </div>
          )}

          {/* Cancel button if active */}
          {!isTerminal && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleCancelRun}
              disabled={isCancelling}
              className="gap-1.5 font-mono text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-500/10 border-rose-500/30"
            >
              {isCancelling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <X className="h-3.5 w-3.5" />
              )}
              Cancel Run
            </Button>
          )}

          {/* View Full Risk Report if completed */}
          {run.status === "COMPLETED" && (
            <Link href={`/risk-analysis?runId=${encodeURIComponent(run.runId)}`}>
              <Button size="sm" variant="default" className="gap-1.5 font-mono text-xs">
                <ShieldAlert className="h-3.5 w-3.5" />
                View Risk Report
                <ArrowRight className="h-3 w-3" />
              </Button>
            </Link>
          )}

          {/* Refresh button */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchRunData(false)}
            disabled={isLoading || isCancelling}
            className="gap-1.5 font-mono text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Cancellation Notice Banner */}
      {cancelNotice && (
        <div className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs font-mono text-amber-600 dark:text-amber-400">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0" />
            <span>{cancelNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setCancelNotice(null)}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Failure & Error Banner */}
      {run.status === "FAILED" && (
        <Card className="border-rose-500/40 bg-rose-500/5">
          <CardContent className="p-4 flex gap-3 items-start">
            <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
            <div className="space-y-1 font-mono text-xs">
              <div className="font-semibold text-rose-600 dark:text-rose-400">
                Pipeline Stage Failed: {run.stage.replace(/_/g, " ")}
              </div>
              <p className="text-foreground font-sans text-xs">
                {run.errorMessage ||
                  "The analysis pipeline encountered an unrecoverable failure during execution."}
              </p>
              <div className="text-[11px] text-muted-foreground pt-1">
                Completed stages remain valid. Review logs or check container isolation resources.
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Meta Information Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
        <div className="rounded-lg border bg-card p-3">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
            Repository Path
          </div>
          <div className="font-semibold text-foreground truncate" title={run.repositoryPath}>
            {run.repositoryPath}
          </div>
        </div>

        <div className="rounded-lg border bg-card p-3">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
            Revisions Evaluated
          </div>
          <div className="font-semibold text-foreground flex items-center gap-1">
            <GitCommit className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="truncate" title={`${run.baseRevision} → ${run.targetRevision}`}>
              {run.baseRevision?.slice(0, 7) ?? "—"} → {run.targetRevision?.slice(0, 7) ?? "—"}
            </span>
          </div>
        </div>

        <div className="rounded-lg border bg-card p-3">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
            Initiated At
          </div>
          <div className="font-semibold text-foreground">
            {formatRelative(run.createdAt)}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5 truncate">
            {formatDate(run.createdAt)}
          </div>
        </div>

        <div className="rounded-lg border bg-card p-3">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
            Total Duration
          </div>
          <div className="font-semibold text-foreground">
            {duration ?? (isTerminal ? "—" : "In progress…")}
          </div>
          {run.completedAt && (
            <div className="text-[10px] text-muted-foreground mt-0.5 truncate">
              Finished: {formatDate(run.completedAt)}
            </div>
          )}
        </div>
      </div>

      {/* Pipeline Stage Execution Breakdown */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold font-mono flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                Pipeline Execution Stages
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                11 discrete AST, static graph, impact analysis, and isolated container execution phases.
              </CardDescription>
            </div>
            {isLivePolling && (
              <span className="text-[11px] font-mono text-muted-foreground flex items-center gap-1.5">
                <RefreshCw className="h-3 w-3 animate-spin text-primary" />
                Auto-refreshing
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <PipelineProgress
            stages={stages}
            activeStage={run.stage}
            runStatus={run.status}
            overallProgress={run.progressPercent}
          />
        </CardContent>
      </Card>

      {/* Warnings & Diagnostic Notes (if any) */}
      {run.warnings && run.warnings.length > 0 && (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold font-mono flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4" />
              Analysis Diagnostics & Warnings ({run.warnings.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-xs font-mono text-muted-foreground">
              {run.warnings.map((w, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-amber-500">•</span>
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Footer navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs font-mono text-muted-foreground">
        <div>
          Analysis Run ID: <code className="text-foreground">{run.runId}</code>
        </div>
        {run.status === "COMPLETED" && (
          <div className="flex items-center gap-2">
            <Link href={`/test-intelligence?runId=${encodeURIComponent(run.runId)}`}>
              <Button variant="outline" size="sm" className="font-mono text-xs gap-1.5 h-7">
                <FlaskConical className="h-3.5 w-3.5 text-emerald-500" />
                Test Intelligence
              </Button>
            </Link>
            <Link href={`/dependency-graph?runId=${encodeURIComponent(run.runId)}`}>
              <Button variant="outline" size="sm" className="font-mono text-xs gap-1.5 h-7">
                <Share2 className="h-3.5 w-3.5 text-blue-500" />
                Dependency Graph
              </Button>
            </Link>
            <Link href={`/risk-analysis?runId=${encodeURIComponent(run.runId)}`}>
              <Button variant="ghost" size="sm" className="font-mono text-xs gap-1.5 h-7">
                <ShieldAlert className="h-3.5 w-3.5 text-primary" />
                Production Risk Findings
                <ArrowRight className="h-3 w-3" />
              </Button>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

