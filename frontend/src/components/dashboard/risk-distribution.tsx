import * as React from "react";
import { ShieldAlert, Info, AlertCircle } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DashboardStatsResponse } from "@/lib/types";

interface RiskDistributionProps {
  stats: DashboardStatsResponse | null;
  isLoading: boolean;
}

export function RiskDistribution({ stats, isLoading }: RiskDistributionProps) {
  if (isLoading) {
    return (
      <Card className="animate-pulse">
        <CardHeader className="pb-3">
          <div className="h-4 w-40 bg-muted rounded" />
          <div className="h-3 w-64 bg-muted rounded mt-2" />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="h-4 w-full bg-muted rounded" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 bg-muted rounded" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const totalRuns = stats ? stats.totalAnalysisRuns : 0;
  const high = stats ? stats.highRiskRuns : 0;
  const moderate = stats ? stats.moderateRiskRuns : 0;
  const low = stats ? stats.lowRiskRuns : 0;
  const indeterminate = stats ? stats.indeterminateRiskRuns : 0;

  const totalEvaluated = high + moderate + low + indeterminate;

  const highPct = totalEvaluated > 0 ? (high / totalEvaluated) * 100 : 0;
  const modPct = totalEvaluated > 0 ? (moderate / totalEvaluated) * 100 : 0;
  const lowPct = totalEvaluated > 0 ? (low / totalEvaluated) * 100 : 0;
  const indPct = totalEvaluated > 0 ? (indeterminate / totalEvaluated) * 100 : 0;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-primary" />
              Risk Classification Distribution
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              Deterministic categorization across all evaluated Pull Request & repository analysis runs.
            </CardDescription>
          </div>
          <Badge variant="outline" className="font-mono text-[10px] w-fit">
            {totalEvaluated} EVALUATED RUNS
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {totalEvaluated === 0 ? (
          <div className="flex flex-col items-center justify-center p-6 text-center border rounded-md border-dashed bg-muted/20">
            <Info className="h-8 w-8 text-muted-foreground/60 mb-2" />
            <h4 className="text-xs font-semibold text-foreground">
              No Risk Evaluations Recorded
            </h4>
            <p className="text-[11px] text-muted-foreground max-w-sm mt-1">
              Risk distribution will automatically populate as pull requests and repositories undergo AST call-graph and regression analysis.
            </p>
          </div>
        ) : (
          <>
            {/* Proportional Segmented Bar */}
            <div
              className="flex h-3.5 w-full overflow-hidden rounded-full bg-muted/50 p-0.5 border"
              role="progressbar"
              aria-label="Risk Distribution Bar"
              aria-valuenow={totalEvaluated}
            >
              {highPct > 0 && (
                <div
                  style={{ width: `${highPct}%` }}
                  className="bg-rose-500 rounded-l-full transition-all duration-300"
                  title={`High Risk: ${high} runs (${highPct.toFixed(1)}%)`}
                />
              )}
              {modPct > 0 && (
                <div
                  style={{ width: `${modPct}%` }}
                  className="bg-amber-500 transition-all duration-300"
                  title={`Moderate Risk: ${moderate} runs (${modPct.toFixed(1)}%)`}
                />
              )}
              {lowPct > 0 && (
                <div
                  style={{ width: `${lowPct}%` }}
                  className="bg-emerald-500 transition-all duration-300"
                  title={`Low Risk: ${low} runs (${lowPct.toFixed(1)}%)`}
                />
              )}
              {indPct > 0 && (
                <div
                  style={{ width: `${indPct}%` }}
                  className="bg-slate-400 dark:bg-slate-600 rounded-r-full transition-all duration-300"
                  title={`Indeterminate: ${indeterminate} runs (${indPct.toFixed(1)}%)`}
                />
              )}
            </div>

            {/* Segment Breakdown Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              <div className="border rounded-md p-2.5 bg-rose-500/5 border-rose-500/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold text-rose-600 dark:text-rose-400 uppercase">
                    High Risk
                  </span>
                  <span className="text-xs font-mono font-bold text-rose-600 dark:text-rose-400">
                    {highPct.toFixed(1)}%
                  </span>
                </div>
                <div className="text-lg font-bold font-mono mt-1 text-foreground">
                  {high}
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                  Breaking changes / test failures
                </p>
              </div>

              <div className="border rounded-md p-2.5 bg-amber-500/5 border-amber-500/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold text-amber-600 dark:text-amber-400 uppercase">
                    Moderate
                  </span>
                  <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
                    {modPct.toFixed(1)}%
                  </span>
                </div>
                <div className="text-lg font-bold font-mono mt-1 text-foreground">
                  {moderate}
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                  Notable blast radius surface
                </p>
              </div>

              <div className="border rounded-md p-2.5 bg-emerald-500/5 border-emerald-500/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                    Low Risk
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {lowPct.toFixed(1)}%
                  </span>
                </div>
                <div className="text-lg font-bold font-mono mt-1 text-foreground">
                  {low}
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                  Backward-compatible & verified
                </p>
              </div>

              <div className="border rounded-md p-2.5 bg-slate-500/5 border-slate-500/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-400 uppercase">
                    Indeterminate
                  </span>
                  <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-400">
                    {indPct.toFixed(1)}%
                  </span>
                </div>
                <div className="text-lg font-bold font-mono mt-1 text-foreground">
                  {indeterminate}
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                  Incomplete or in-progress
                </p>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

