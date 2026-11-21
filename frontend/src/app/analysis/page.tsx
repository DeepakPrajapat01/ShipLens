"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Clock,
  ArrowRight,
  Filter,
  Search,
  X,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Info,
  FolderGit2,
  GitCommit,
  GitPullRequest,
  Layers,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  listAnalysisRuns,
  listPullRequests,
  ApiClientError,
} from "@/lib/api";
import {
  AnalysisRunSummary,
  AnalysisRunStatus,
  AnalysisStage,
  RiskLevel,
  PullRequestSummaryDto,
} from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

type StatusFilter = "ALL" | AnalysisRunStatus;

function riskVariant(
  level: RiskLevel | null | undefined
): "risk-low" | "risk-moderate" | "risk-high" | "risk-indeterminate" {
  if (level === "LOW") return "risk-low";
  if (level === "MODERATE") return "risk-moderate";
  if (level === "HIGH") return "risk-high";
  return "risk-indeterminate";
}

function riskIcon(level: RiskLevel | null | undefined) {
  if (level === "LOW") return <ShieldCheck className="h-3 w-3" />;
  if (level === "MODERATE") return <ShieldAlert className="h-3 w-3" />;
  if (level === "HIGH") return <ShieldX className="h-3 w-3" />;
  return <Info className="h-3 w-3" />;
}

function statusBadge(status: AnalysisRunStatus) {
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
          QUEUED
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

function formatRelative(iso: string | null | undefined) {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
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
  if (secs < 60) return `${secs}s`;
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
/* Analysis Run Card                                                  */
/* ------------------------------------------------------------------ */

function AnalysisRunCard({
  run,
  associatedPr,
}: {
  run: AnalysisRunSummary;
  associatedPr?: PullRequestSummaryDto;
}) {
  const duration = formatDuration(run.createdAt, run.completedAt);
  const repoName = extractRepoName(run.repositoryPath);

  return (
    <Card className="hover:border-primary/40 transition-colors">
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          {/* Left Details */}
          <div className="space-y-2 min-w-0 flex-1">
            {/* Header row */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-foreground">
                {run.runId}
              </span>
              {statusBadge(run.status)}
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
              <span className="text-[11px] font-mono text-muted-foreground">
                Stage: <span className="text-foreground">{run.stage.replace(/_/g, " ")}</span>
              </span>
            </div>

            {/* Meta Row: Repository, PR, Revisions, Timing */}
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono flex-wrap">
              <span className="flex items-center gap-1 text-foreground font-sans font-medium">
                <FolderGit2 className="h-3 w-3 text-primary" />
                {repoName}
              </span>

              {associatedPr && (
                <>
                  <span>•</span>
                  <Link
                    href={`/pull-requests/${associatedPr.id}`}
                    className="flex items-center gap-1 text-primary hover:underline"
                  >
                    <GitPullRequest className="h-3 w-3" />
                    PR #{associatedPr.prNumber}
                  </Link>
                </>
              )}

              <span>•</span>
              <span className="flex items-center gap-1">
                <GitCommit className="h-3 w-3" />
                <span>
                  {run.baseRevision?.slice(0, 7) ?? "—"} → {run.targetRevision?.slice(0, 7) ?? "—"}
                </span>
              </span>

              <span>•</span>
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatRelative(run.createdAt)}
              </span>

              {duration && (
                <>
                  <span>•</span>
                  <span>Duration: {duration}</span>
                </>
              )}
            </div>

            {/* Progress bar if running */}
            {(run.status === "RUNNING" || run.status === "PENDING") && (
              <div className="mt-2 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                  <span>Pipeline Execution</span>
                  <span>{run.progressPercent}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${run.progressPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Error preview */}
            {run.errorMessage && (
              <p className="text-xs text-rose-500 font-mono line-clamp-1 mt-1">
                {run.errorMessage}
              </p>
            )}
          </div>

          {/* Right Action */}
          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
            <Link href={`/analysis/${run.runId}`}>
              <Button size="sm" variant="outline" className="h-8 gap-1.5 font-mono text-xs">
                <Activity className="h-3.5 w-3.5 text-primary" />
                <span>View Progress</span>
                <ArrowRight className="h-3 w-3" />
              </Button>
            </Link>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */

const STATUS_FILTERS: { label: string; value: StatusFilter }[] = [
  { label: "All", value: "ALL" },
  { label: "Running", value: "RUNNING" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Failed", value: "FAILED" },
  { label: "Cancelled", value: "CANCELLED" },
];

export default function AnalysisPage() {
  const [runs, setRuns] = React.useState<AnalysisRunSummary[]>([]);
  const [prs, setPrs] = React.useState<PullRequestSummaryDto[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("ALL");
  const [search, setSearch] = React.useState("");
  const [isPollingActive, setIsPollingActive] = React.useState(false);

  const isMountedRef = React.useRef(true);
  const isFetchingRef = React.useRef(false);

  const fetchRuns = React.useCallback(async (silent = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    if (!silent) setIsLoading(true);
    setError(null);

    try {
      const [runsData, prsData] = await Promise.all([
        listAnalysisRuns(),
        listPullRequests().catch(() => [] as PullRequestSummaryDto[]),
      ]);

      if (isMountedRef.current) {
        setRuns(runsData);
        setPrs(prsData);
      }
    } catch (err) {
      if (isMountedRef.current) {
        if (err instanceof ApiClientError && err.status === 401) {
          setError("Session expired. Please log in again.");
        } else {
          setError(err instanceof Error ? err.message : "Failed to load analysis runs.");
        }
      }
    } finally {
      isFetchingRef.current = false;
      if (isMountedRef.current && !silent) {
        setIsLoading(false);
      }
    }
  }, []);

  // Initial load
  React.useEffect(() => {
    isMountedRef.current = true;
    fetchRuns(false);
    return () => {
      isMountedRef.current = false;
    };
  }, [fetchRuns]);

  // Controlled polling when active runs exist
  React.useEffect(() => {
    const hasActiveRuns = runs.some(
      (r) => r.status === "RUNNING" || r.status === "PENDING"
    );
    setIsPollingActive(hasActiveRuns);

    if (!hasActiveRuns) return;

    const intervalId = setInterval(() => {
      if (isMountedRef.current) {
        fetchRuns(true);
      }
    }, 3000);

    return () => clearInterval(intervalId);
  }, [runs, fetchRuns]);

  // Map PR by runId for easy lookup
  const prByRunId = React.useMemo(() => {
    const map = new Map<string, PullRequestSummaryDto>();
    for (const pr of prs) {
      if (pr.latestRunId) {
        map.set(pr.latestRunId, pr);
      }
    }
    return map;
  }, [prs]);

  // Filtering + Searching
  const filteredRuns = React.useMemo(() => {
    return runs.filter((run) => {
      // Status filter
      if (statusFilter !== "ALL" && run.status !== statusFilter) {
        return false;
      }
      // Search query
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesId = run.runId.toLowerCase().includes(q);
        const matchesRepo = run.repositoryPath.toLowerCase().includes(q);
        const matchesBase = run.baseRevision?.toLowerCase().includes(q);
        const matchesTarget = run.targetRevision?.toLowerCase().includes(q);
        const matchesPr = prByRunId.get(run.runId)?.prNumber.toString().includes(q);

        if (!matchesId && !matchesRepo && !matchesBase && !matchesTarget && !matchesPr) {
          return false;
        }
      }
      return true;
    });
  }, [runs, statusFilter, search, prByRunId]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Analysis Runs</h1>
            <Badge variant="outline" className="text-[10px] font-mono">
              ORCHESTRATION ENGINE
            </Badge>
            {isPollingActive && (
              <span className="flex items-center gap-1.5 text-[11px] font-mono text-primary font-medium">
                <span className="flex h-2 w-2 rounded-full bg-primary animate-pulse" />
                Live Polling (3s)
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            End-to-end ChangeGuard pipeline executions, AST inspection, test execution, and multi-factor risk assessment.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchRuns(false)}
          disabled={isLoading}
          className="gap-1.5 font-mono text-xs shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            className="pl-8 font-mono text-xs h-8"
            placeholder="Search by Run ID, repository, revision SHA, or PR number…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search analysis runs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Status filter buttons */}
        <div
          className="inline-flex h-8 items-center gap-0.5 rounded-lg border bg-muted p-1 text-muted-foreground shrink-0 overflow-x-auto"
          role="group"
          aria-label="Filter by run status"
        >
          {STATUS_FILTERS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setStatusFilter(opt.value)}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-xs font-mono font-medium transition-colors ${
                statusFilter === opt.value
                  ? "bg-background text-foreground shadow-sm"
                  : "hover:bg-background/50 hover:text-foreground"
              }`}
            >
              <Filter className="h-3 w-3" />
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono shrink-0 self-center">
          {isLoading ? "Loading…" : `${filteredRuns.length} run${filteredRuns.length !== 1 ? "s" : ""}`}
        </div>
      </div>

      {/* Error state */}
      {error && !isLoading && (
        <Card className="border-rose-500/30 bg-rose-500/5">
          <CardContent className="p-4 flex gap-3 items-start">
            <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="font-semibold text-sm text-rose-600 dark:text-rose-400">
                Failed to load analysis runs
              </div>
              <p className="text-xs text-muted-foreground mt-1">{error}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 font-mono text-xs gap-1.5"
                onClick={() => fetchRuns(false)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-5 space-y-3">
                <div className="flex gap-2 items-start">
                  <div className="h-4 w-48 rounded bg-muted" />
                  <div className="h-4 w-20 rounded bg-muted" />
                </div>
                <div className="h-3 w-80 rounded bg-muted" />
                <div className="h-1.5 w-full rounded bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && filteredRuns.length === 0 && (
        <Card className="border-dashed bg-muted/10">
          <CardContent className="py-16 flex flex-col items-center gap-4 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border bg-muted/40">
              <Activity className="h-7 w-7 text-muted-foreground" />
            </div>
            <div>
              <div className="font-semibold text-sm text-foreground">
                {search
                  ? "No analysis runs match your search"
                  : statusFilter !== "ALL"
                  ? `No ${statusFilter.toLowerCase()} runs found`
                  : "No analysis runs recorded yet"}
              </div>
              <p className="text-xs text-muted-foreground mt-1 font-sans max-w-sm">
                {search
                  ? "Try searching for a different Run ID or commit SHA."
                  : "Analysis runs execute automatically when PR webhooks are delivered, or when manually triggered from the Pull Request audit view."}
              </p>
            </div>
            {search ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSearch("")}
                className="font-mono text-xs gap-1.5"
              >
                <X className="h-3.5 w-3.5" />
                Clear Search
              </Button>
            ) : (
              <div className="flex gap-2">
                <Link href="/pull-requests">
                  <Button variant="outline" size="sm" className="font-mono text-xs gap-1.5">
                    <GitPullRequest className="h-3.5 w-3.5" />
                    Pull Requests
                  </Button>
                </Link>
                <Link href="/repositories">
                  <Button variant="outline" size="sm" className="font-mono text-xs gap-1.5">
                    <FolderGit2 className="h-3.5 w-3.5" />
                    Repositories
                  </Button>
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Runs List */}
      {!isLoading && !error && filteredRuns.length > 0 && (
        <div className="space-y-3">
          {filteredRuns.map((run) => (
            <AnalysisRunCard
              key={run.runId}
              run={run}
              associatedPr={prByRunId.get(run.runId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

