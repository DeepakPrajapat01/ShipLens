"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  PlayCircle,
  RefreshCw,
  FolderGit2,
  AlertCircle,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OverviewMetrics } from "@/components/dashboard/overview-metrics";
import { RiskDistribution } from "@/components/dashboard/risk-distribution";
import { PipelineBlueprint } from "@/components/dashboard/pipeline-blueprint";
import { RecentActivity } from "@/components/dashboard/recent-activity";
import {
  getDashboardStats,
  getDashboardActivity,
  ApiClientError,
} from "@/lib/api";
import { DashboardStatsResponse, DashboardActivityItem } from "@/lib/types";
import {
  getStoredAppPreferences,
  onNotificationsUpdated,
} from "@/lib/notification-storage";

export default function DashboardPage() {
  const [stats, setStats] = React.useState<DashboardStatsResponse | null>(null);
  const [activity, setActivity] = React.useState<DashboardActivityItem[] | null>(null);

  const [isLoadingStats, setIsLoadingStats] = React.useState(true);
  const [isLoadingActivity, setIsLoadingActivity] = React.useState(true);

  const [statsError, setStatsError] = React.useState<Error | null>(null);
  const [activityError, setActivityError] = React.useState<Error | null>(null);

  const [lastRefreshed, setLastRefreshed] = React.useState<Date | null>(null);

  const loadData = React.useCallback(async () => {
    setIsLoadingStats(true);
    setIsLoadingActivity(true);
    setStatsError(null);
    setActivityError(null);

    // Fetch Stats
    getDashboardStats()
      .then((data) => {
        setStats(data);
        setStatsError(null);
      })
      .catch((err: unknown) => {
        setStatsError(
          err instanceof Error
            ? err
            : new Error("Failed to load dashboard metrics")
        );
      })
      .finally(() => {
        setIsLoadingStats(false);
      });

    // Fetch Activity with user-configured activity limit preference
    const prefs = getStoredAppPreferences();
    const limit = typeof prefs?.activityLimit === "number" && prefs.activityLimit > 0
      ? prefs.activityLimit
      : 25;

    getDashboardActivity(limit)
      .then((data) => {
        setActivity(data);
        setActivityError(null);
      })
      .catch((err: unknown) => {
        setActivityError(
          err instanceof Error
            ? err
            : new Error("Failed to load recent activity feed")
        );
      })
      .finally(() => {
        setIsLoadingActivity(false);
        setLastRefreshed(new Date());
      });
  }, []);

  React.useEffect(() => {
    loadData();
    // Reactively refresh dashboard data if settings/preferences change
    const unsubscribe = onNotificationsUpdated(() => {
      loadData();
    });
    return () => unsubscribe();
  }, [loadData]);

  const hasAnyError = statsError || activityError;
  const isRefreshing = isLoadingStats || isLoadingActivity;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Overview Dashboard</h1>
            <Badge variant="outline" className="text-[10px] font-mono text-muted-foreground">
              PRODUCTION TELEMETRY
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Real-time change governance, AST call-graph impact, and Docker regression verification for Java & Spring Boot repositories.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={isRefreshing}
            className="gap-1.5 font-mono text-xs"
            title="Reload metrics and activity from backend"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            <span>Sync</span>
          </Button>

          <Link href="/repositories">
            <Button size="sm" className="gap-1.5 font-mono text-xs">
              <FolderGit2 className="h-3.5 w-3.5" />
              <span>Repositories</span>
            </Button>
          </Link>

          <Link href="/analysis">
            <Button variant="secondary" size="sm" className="gap-1.5 font-mono text-xs">
              <Activity className="h-3.5 w-3.5" />
              <span>Analysis Runs</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Global Connection / Auth Notice Banner if Error Occurred */}
      {hasAnyError && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-4 text-xs font-mono text-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-rose-600 dark:text-rose-400">
                Backend Connection Notice
              </div>
              <p className="text-muted-foreground mt-0.5 font-sans">
                {statsError?.message || activityError?.message || "Failed to communicate with ChangeGuard backend REST API."}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                Ensure Spring Boot backend is running at{" "}
                <code className="text-foreground font-semibold">http://localhost:8080</code>.
                If authentication is enabled, verify access token headers.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            className="shrink-0 font-mono text-xs h-8 gap-1.5"
          >
            <RefreshCw className="h-3 w-3" />
            Retry Request
          </Button>
        </div>
      )}

      {/* Overview Metrics Cards */}
      <OverviewMetrics stats={stats} isLoading={isLoadingStats} />

      {/* Risk Distribution Visualization */}
      <RiskDistribution stats={stats} isLoading={isLoadingStats} />

      {/* Deterministic Pipeline Blueprint */}
      <PipelineBlueprint />

      {/* Recent Activity Feed */}
      <RecentActivity
        items={activity}
        isLoading={isLoadingActivity}
        error={activityError}
        onRetry={loadData}
      />

      {/* Telemetry Footer */}
      {lastRefreshed && (
        <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono pt-2 border-t">
          <span>AI ChangeGuard Control Plane v0.1.0</span>
          <span>Last synchronized: {lastRefreshed.toLocaleTimeString()}</span>
        </div>
      )}
    </div>
  );
}
