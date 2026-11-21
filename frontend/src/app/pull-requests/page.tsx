"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  GitPullRequest,
  GitCommit,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Filter,
  Search,
  X,
  Loader2,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Info,
  Github,
  FolderGit2,
  User,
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
import { listPullRequests, ApiClientError } from "@/lib/api";
import { PullRequestSummaryDto, RiskLevel } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

type PRState = "all" | "open" | "closed" | "merged";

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
  if (s === "CLOSED") {
    return (
      <Badge variant="outline" className="text-[10px] font-mono gap-1 py-0.5 text-muted-foreground">
        <X className="h-3 w-3" />
        CLOSED
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-[10px] font-mono gap-1 py-0.5">
      {s}
    </Badge>
  );
}

function analysisStatusBadge(pr: PullRequestSummaryDto) {
  if (!pr.latestRunId) {
    return (
      <Badge variant="outline" className="text-[10px] font-mono py-0.5 text-muted-foreground">
        NO ANALYSIS
      </Badge>
    );
  }
  if (pr.latestRiskLevel) {
    return (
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
    );
  }
  return (
    <Badge variant="warning" className="text-[10px] font-mono gap-1 py-0.5">
      <RefreshCw className="h-3 w-3 animate-spin" />
      ANALYSING
    </Badge>
  );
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

/* ------------------------------------------------------------------ */
/* PR Card                                                              */
/* ------------------------------------------------------------------ */

function PullRequestCard({ pr }: { pr: PullRequestSummaryDto }) {
  return (
    <Card className="hover:border-primary/40 transition-colors">
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          {/* Left side */}
          <div className="space-y-2 min-w-0 flex-1">
            {/* Title row */}
            <div className="flex items-start gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-muted-foreground shrink-0">
                #{pr.prNumber}
              </span>
              <h3 className="font-semibold text-foreground text-sm leading-snug">
                {pr.title}
              </h3>
            </div>

            {/* Badges row */}
            <div className="flex items-center gap-2 flex-wrap">
              {stateBadge(pr.state)}
              {analysisStatusBadge(pr)}
            </div>

            {/* Meta row */}
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono flex-wrap">
              <span className="flex items-center gap-1 text-foreground font-sans font-medium">
                <FolderGit2 className="h-3 w-3 text-primary" />
                {pr.repositoryFullName ?? pr.repositoryId}
              </span>
              {pr.authorLogin && (
                <>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <User className="h-3 w-3" />
                    @{pr.authorLogin}
                  </span>
                </>
              )}
              <span>•</span>
              <span className="flex items-center gap-1">
                <GitCommit className="h-3 w-3" />
                <span className="truncate max-w-[180px]" title={`${pr.baseRef} → ${pr.headRef}`}>
                  {pr.baseRef} → {pr.headRef}
                </span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatRelative(pr.createdAt)}
              </span>
            </div>

            {/* SHA preview */}
            <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground">
              <span>base: <code className="text-foreground">{pr.baseSha?.slice(0, 7) ?? "—"}</code></span>
              <span>→</span>
              <span>head: <code className="text-foreground">{pr.headSha?.slice(0, 7) ?? "—"}</code></span>
            </div>
          </div>

          {/* Right: action */}
          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
            <Link href={`/pull-requests/${pr.id}`}>
              <Button size="sm" variant="outline" className="h-8 gap-1.5 font-mono text-xs">
                <ShieldAlert className="h-3.5 w-3.5 text-primary" />
                <span>View Details</span>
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
/* Page                                                                 */
/* ------------------------------------------------------------------ */

const STATE_OPTIONS: { label: string; value: PRState }[] = [
  { label: "All", value: "all" },
  { label: "Open", value: "open" },
  { label: "Closed", value: "closed" },
  { label: "Merged", value: "merged" },
];

function PullRequestsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const repoParam = searchParams.get("repositoryId") || searchParams.get("repo") || "";

  const [prs, setPrs] = React.useState<PullRequestSummaryDto[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [stateFilter, setStateFilter] = React.useState<PRState>("all");
  const [search, setSearch] = React.useState("");

  const load = React.useCallback(async (state: PRState, repoId?: string) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await listPullRequests(
        repoId && repoId.trim() !== "" ? repoId.trim() : undefined,
        state === "all" ? undefined : state
      );
      setPrs(data);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setLoadError("Session expired. Please log in again.");
      } else {
        setLoadError(err instanceof Error ? err.message : "Failed to load pull requests.");
      }
      setPrs([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load(stateFilter, repoParam);
  }, [stateFilter, repoParam, load]);

  const clearRepoFilter = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("repositoryId");
    params.delete("repo");
    const qs = params.toString() ? `?${params.toString()}` : "";
    router.push(`/pull-requests${qs}`);
  };

  // Client-side search filter (title or repository)
  const filtered = React.useMemo(() => {
    if (!search.trim()) return prs;
    const q = search.toLowerCase();
    return prs.filter(
      (pr) =>
        pr.title.toLowerCase().includes(q) ||
        (pr.repositoryFullName ?? "").toLowerCase().includes(q) ||
        String(pr.prNumber).includes(q) ||
        (pr.authorLogin ?? "").toLowerCase().includes(q)
    );
  }, [prs, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Pull Request Audits</h1>
            <Badge variant="outline" className="text-[10px] font-mono">
              GITHUB APP WEBHOOKS
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Automated change risk assessment triggered on opened, synchronised, and reopened pull requests.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => load(stateFilter, repoParam)}
          disabled={isLoading}
          className="gap-1.5 font-mono text-xs shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Active Repository Filter Indicator */}
      {repoParam && (
        <div className="flex items-center gap-2 rounded-lg border bg-primary/5 border-primary/20 p-2.5 text-xs font-mono">
          <FolderGit2 className="h-4 w-4 text-primary shrink-0" />
          <span className="text-muted-foreground">Filtered by repository:</span>
          <span className="font-semibold text-foreground">{repoParam}</span>
          <button
            type="button"
            onClick={clearRepoFilter}
            className="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground underline"
          >
            <X className="h-3 w-3" />
            Show all repositories
          </button>
        </div>
      )}

      {/* Search + State Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            className="pl-8 font-mono text-xs h-8"
            placeholder="Search by title, repository, number, or author…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search pull requests"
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

        {/* State filter buttons */}
        <div
          className="inline-flex h-8 items-center gap-0.5 rounded-lg border bg-muted p-1 text-muted-foreground shrink-0"
          role="group"
          aria-label="Filter by state"
        >
          {STATE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setStateFilter(opt.value)}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-xs font-mono font-medium transition-colors ${
                stateFilter === opt.value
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
          {isLoading ? "Loading…" : `${filtered.length} PR${filtered.length !== 1 ? "s" : ""}`}
        </div>
      </div>

      {/* Error */}
      {loadError && !isLoading && (
        <Card className="border-rose-500/30 bg-rose-500/5">
          <CardContent className="p-4 flex gap-3 items-start">
            <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="font-semibold text-sm text-rose-600 dark:text-rose-400">
                Failed to load pull requests
              </div>
              <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 font-mono text-xs gap-1.5"
                onClick={() => load(stateFilter, repoParam)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Loading skeleton */}
      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-5 space-y-3">
                <div className="flex gap-2 items-start">
                  <div className="h-3.5 w-10 rounded bg-muted" />
                  <div className="h-4 w-72 rounded bg-muted" />
                </div>
                <div className="flex gap-2">
                  <div className="h-5 w-16 rounded bg-muted" />
                  <div className="h-5 w-24 rounded bg-muted" />
                </div>
                <div className="h-3 w-96 rounded bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !loadError && filtered.length === 0 && (
        <Card className="border-dashed bg-muted/10">
          <CardContent className="py-16 flex flex-col items-center gap-4 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border bg-muted/40">
              <GitPullRequest className="h-7 w-7 text-muted-foreground" />
            </div>
            <div>
              <div className="font-semibold text-sm text-foreground">
                {search
                  ? "No pull requests match your search"
                  : stateFilter !== "all"
                  ? `No ${stateFilter} pull requests found`
                  : repoParam
                  ? `No pull requests tracked for repository ${repoParam}`
                  : "No pull requests tracked yet"}
              </div>
              <p className="text-xs text-muted-foreground mt-1 font-sans max-w-sm">
                {search
                  ? "Try a different search term or clear the filter."
                  : repoParam
                  ? "Ensure pull requests exist for this repository and webhooks are active."
                  : "Pull requests are automatically tracked when the GitHub App webhook delivers events. Ensure the GitHub App is installed and repositories are registered."}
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
            ) : repoParam ? (
              <Button
                variant="outline"
                size="sm"
                onClick={clearRepoFilter}
                className="font-mono text-xs gap-1.5"
              >
                <FolderGit2 className="h-3.5 w-3.5" />
                View All Repositories
              </Button>
            ) : (
              <div className="flex gap-2">
                <Link href="/onboarding/github">
                  <Button variant="outline" size="sm" className="font-mono text-xs gap-1.5">
                    <Github className="h-3.5 w-3.5" />
                    GitHub App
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

      {/* PR list */}
      {!isLoading && !loadError && filtered.length > 0 && (
        <div className="space-y-3">
          {filtered.map((pr) => (
            <PullRequestCard key={pr.id} pr={pr} />
          ))}
        </div>
      )}

      {/* Info about data source */}
      {!isLoading && !loadError && prs.length > 0 && (
        <div className="text-[11px] text-muted-foreground font-mono text-center pt-2">
          Pull requests are ingested automatically via GitHub App webhook events ·{" "}
          <Link href="/onboarding/github" className="underline hover:text-foreground">
            Manage GitHub App
          </Link>
        </div>
      )}
    </div>
  );
}

export default function PullRequestsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-6">
          <div className="h-8 w-48 rounded bg-muted animate-pulse" />
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="animate-pulse">
                <CardContent className="p-5 space-y-3">
                  <div className="h-4 w-72 rounded bg-muted" />
                  <div className="h-3 w-48 rounded bg-muted" />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      }
    >
      <PullRequestsContent />
    </React.Suspense>
  );
}
