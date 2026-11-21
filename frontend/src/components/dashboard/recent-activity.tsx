import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  Clock,
  FolderGit2,
  GitPullRequest,
  RefreshCw,
  AlertCircle,
  FileText,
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
import { DashboardActivityItem, RiskLevel } from "@/lib/types";

interface RecentActivityProps {
  items: DashboardActivityItem[] | null;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
}

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (isNaN(diffSec) || diffSec < 0) {
      return dateString;
    }
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    return `${diffDay}d ago`;
  } catch {
    return dateString;
  }
}

function getRiskBadgeVariant(
  riskLevel?: RiskLevel | null
): "risk-low" | "risk-moderate" | "risk-high" | "risk-indeterminate" {
  switch (riskLevel) {
    case "LOW":
      return "risk-low";
    case "MODERATE":
      return "risk-moderate";
    case "HIGH":
      return "risk-high";
    default:
      return "risk-indeterminate";
  }
}

export function RecentActivity({
  items,
  isLoading,
  error,
  onRetry,
}: RecentActivityProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <div>
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            Recent Activity & Analysis Runs
          </CardTitle>
          <CardDescription className="text-xs">
            Chronological audit log of repository scans, pull request evaluations, and risk classifications.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onRetry}
            disabled={isLoading}
            className="h-8 gap-1.5 text-xs font-mono text-muted-foreground hover:text-foreground"
            title="Refresh activity feed"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <Link href="/analysis">
            <Button variant="outline" size="sm" className="h-8 gap-1 text-xs font-mono">
              <span>View All</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {/* Loading State */}
        {isLoading && (
          <div className="divide-y font-mono text-xs">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="p-4 flex items-center justify-between animate-pulse">
                <div className="space-y-2 flex-1">
                  <div className="h-3 w-48 bg-muted rounded" />
                  <div className="h-3 w-72 bg-muted rounded" />
                </div>
                <div className="h-6 w-20 bg-muted rounded ml-4" />
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {!isLoading && error && (
          <div className="p-6 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-rose-500/10 text-rose-500 mb-2">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h4 className="text-sm font-semibold text-foreground">
              Unable to Load Activity Feed
            </h4>
            <p className="text-xs text-muted-foreground max-w-md mx-auto mt-1 font-mono">
              {error.message}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={onRetry}
              className="mt-3 font-mono text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Connection
            </Button>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !error && (!items || items.length === 0) && (
          <div className="p-8 text-center border-t border-dashed">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground mb-2">
              <FolderGit2 className="h-5 w-5" />
            </div>
            <h4 className="text-sm font-semibold text-foreground">
              No Activity Recorded Yet
            </h4>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1">
              Connect a Git repository or trigger an analysis run to view real-time pull request activity and risk scores.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <Link href="/repositories">
                <Button size="sm" className="font-mono text-xs">
                  Connect Repository
                </Button>
              </Link>
            </div>
          </div>
        )}

        {/* Table / Feed List */}
        {!isLoading && !error && items && items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-y bg-muted/40 font-mono text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Activity / PR</th>
                  <th className="py-2.5 px-4 font-medium">Repository</th>
                  <th className="py-2.5 px-4 font-medium">Risk Level</th>
                  <th className="py-2.5 px-4 font-medium">Type</th>
                  <th className="py-2.5 px-4 font-medium">Time</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y font-mono text-xs">
                {items.map((item) => {
                  const riskVariant = getRiskBadgeVariant(item.riskLevel);
                  const repoLabel = item.repositoryName || item.repositoryId || "Unnamed Repository";
                  const prLabel = item.prNumber ? `PR #${item.prNumber}` : null;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-muted/30 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5">
                            {item.riskLevel === "HIGH" ? (
                              <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0" />
                            ) : item.riskLevel === "LOW" ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                            ) : (
                              <Activity className="h-4 w-4 text-blue-500 shrink-0" />
                            )}
                          </div>
                          <div>
                            <div className="font-sans font-medium text-foreground flex items-center gap-1.5">
                              {prLabel && (
                                <Badge variant="secondary" className="font-mono text-[10px] px-1 py-0 h-4">
                                  {prLabel}
                                </Badge>
                              )}
                              <span>{item.title}</span>
                            </div>
                            {item.description && (
                              <div className="text-[11px] text-muted-foreground font-sans mt-0.5 line-clamp-1 max-w-md">
                                {item.description}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-foreground font-sans font-medium">
                          <FolderGit2 className="h-3.5 w-3.5 text-muted-foreground" />
                          <span className="truncate max-w-[160px]">{repoLabel}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant={riskVariant} className="text-[10px] font-mono">
                          {item.riskLevel || "INDETERMINATE"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground text-[11px]">
                        <span className="rounded bg-muted/60 px-1.5 py-0.5 font-mono">
                          {item.type}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground text-[11px] whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Clock className="h-3 w-3 text-muted-foreground/70" />
                          <span>{formatRelativeTime(item.timestamp)}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {item.runId ? (
                          <Link href={`/risk-analysis?runId=${encodeURIComponent(item.runId)}`}>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs font-mono gap-1"
                            >
                              <FileText className="h-3 w-3" />
                              Report
                            </Button>
                          </Link>
                        ) : (
                          <span className="text-[11px] text-muted-foreground/60 font-mono">
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

