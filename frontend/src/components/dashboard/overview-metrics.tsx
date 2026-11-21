import * as React from "react";
import {
  FolderGit2,
  GitPullRequest,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Activity,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardStatsResponse } from "@/lib/types";

interface OverviewMetricsProps {
  stats: DashboardStatsResponse | null;
  isLoading: boolean;
}

export function OverviewMetrics({ stats, isLoading }: OverviewMetricsProps) {
  if (isLoading || !stats) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="animate-pulse">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <div className="h-3 w-28 bg-muted rounded" />
              <div className="h-4 w-4 bg-muted rounded-full" />
            </CardHeader>
            <CardContent>
              <div className="h-7 w-16 bg-muted rounded mt-1" />
              <div className="h-3 w-32 bg-muted rounded mt-2.5" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  const durationSec = (stats.averageDurationMs / 1000).toFixed(1);
  const formattedPassRate =
    stats.passRatePercent !== undefined && stats.passRatePercent !== null
      ? `${stats.passRatePercent.toFixed(1)}%`
      : "N/A";

  const metricCards = [
    {
      title: "Connected Repositories",
      value: stats.totalRepositories.toString(),
      subtext: "Monitored via GitHub & Local",
      icon: FolderGit2,
      accent: "text-blue-500",
      bgAccent: "bg-blue-500/10",
    },
    {
      title: "Active Pull Requests",
      value: stats.activePullRequests.toString(),
      subtext: `${stats.totalAnalysisRuns} total runs executed`,
      icon: GitPullRequest,
      accent: "text-purple-500",
      bgAccent: "bg-purple-500/10",
    },
    {
      title: "High Risk Changes",
      value: stats.highRiskRuns.toString(),
      subtext:
        stats.highRiskRuns > 0
          ? "Potential production risk detected"
          : "Zero high risk blockers",
      icon: AlertTriangle,
      accent: stats.highRiskRuns > 0 ? "text-rose-500" : "text-emerald-500",
      bgAccent: stats.highRiskRuns > 0 ? "bg-rose-500/10" : "bg-emerald-500/10",
    },
    {
      title: "Isolated Test Pass Rate",
      value: formattedPassRate,
      subtext: `Avg duration: ${durationSec}s`,
      icon: CheckCircle2,
      accent: "text-emerald-500",
      bgAccent: "bg-emerald-500/10",
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {metricCards.map((metric) => {
        const Icon = metric.icon;
        return (
          <Card key={metric.title} className="relative overflow-hidden transition-all hover:shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase font-mono">
                {metric.title}
              </CardTitle>
              <div className={`p-1.5 rounded-md ${metric.bgAccent}`}>
                <Icon className={`h-4 w-4 ${metric.accent}`} />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold font-mono tracking-tight text-foreground">
                {metric.value}
              </div>
              <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1 font-mono">
                <span>{metric.subtext}</span>
              </p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

