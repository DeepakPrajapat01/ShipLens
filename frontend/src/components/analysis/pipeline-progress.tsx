"use client";

import * as React from "react";
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
  X,
  MinusCircle,
  Layers,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
  GitCommit,
  FolderGit2,
  Database,
  FileCode,
  Terminal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  AnalysisStage,
  AnalysisStageDetailDto,
  AnalysisRunStatus,
  StageExecutionStatus,
} from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Stage Titles and Icons Mapping                                     */
/* ------------------------------------------------------------------ */

interface StageMeta {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  shortName: string;
}

const STAGE_METADATA: Record<AnalysisStage, StageMeta> = {
  INITIALIZING: {
    title: "Pipeline Initialization",
    shortName: "Init",
    icon: Layers,
  },
  INSPECTING_REPOSITORY: {
    title: "Repository Inspection",
    shortName: "Inspect",
    icon: FolderGit2,
  },
  ANALYZING_DIFF: {
    title: "Git Diff Analysis",
    shortName: "Diff",
    icon: GitCommit,
  },
  PARSING_SOURCES: {
    title: "Source Code AST Parsing",
    shortName: "Parsing",
    icon: FileCode,
  },
  BUILDING_DEPENDENCY_GRAPH: {
    title: "Dependency Graph Synthesis",
    shortName: "Graph",
    icon: Layers,
  },
  ANALYZING_API_IMPACT: {
    title: "REST API Surface Impact",
    shortName: "API",
    icon: Terminal,
  },
  ANALYZING_DATABASE_IMPACT: {
    title: "Database Migration Impact",
    shortName: "Database",
    icon: Database,
  },
  SELECTING_TESTS: {
    title: "Test Selection & Ranking",
    shortName: "Selection",
    icon: ShieldCheck,
  },
  EXECUTING_TESTS: {
    title: "Isolated Container Tests",
    shortName: "Execution",
    icon: Terminal,
  },
  ASSESSING_RISK: {
    title: "Multi-Factor Risk Assessment",
    shortName: "Risk",
    icon: ShieldAlert,
  },
  COMPLETED: {
    title: "Analysis Finalization",
    shortName: "Complete",
    icon: CheckCircle2,
  },
  FAILED: {
    title: "Pipeline Failure",
    shortName: "Failed",
    icon: AlertCircle,
  },
};

function formatDuration(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || ms < 0) return null;
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${mins}m ${secs}s`;
}

function statusBadge(status: StageExecutionStatus) {
  switch (status) {
    case "COMPLETED":
      return (
        <Badge variant="success" className="text-[10px] font-mono gap-1 py-0.5">
          <CheckCircle2 className="h-3 w-3" />
          DONE
        </Badge>
      );
    case "RUNNING":
      return (
        <Badge variant="warning" className="text-[10px] font-mono gap-1 py-0.5">
          <RefreshCw className="h-3 w-3 animate-spin" />
          ACTIVE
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
    case "SKIPPED":
      return (
        <Badge variant="outline" className="text-[10px] font-mono gap-1 py-0.5 text-muted-foreground">
          <MinusCircle className="h-3 w-3" />
          SKIPPED
        </Badge>
      );
    case "PENDING":
    default:
      return (
        <Badge variant="outline" className="text-[10px] font-mono gap-1 py-0.5 text-muted-foreground">
          <Clock className="h-3 w-3" />
          QUEUED
        </Badge>
      );
  }
}

function stageStatusIcon(status: StageExecutionStatus) {
  switch (status) {
    case "COMPLETED":
      return (
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/30">
          <CheckCircle2 className="h-4 w-4" />
        </div>
      );
    case "RUNNING":
      return (
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-primary border border-primary animate-pulse">
          <RefreshCw className="h-4 w-4 animate-spin" />
        </div>
      );
    case "FAILED":
      return (
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500/10 text-rose-500 border border-rose-500/40">
          <AlertCircle className="h-4 w-4" />
        </div>
      );
    case "CANCELLED":
      return (
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-muted-foreground border">
          <X className="h-4 w-4" />
        </div>
      );
    case "SKIPPED":
      return (
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted/50 text-muted-foreground border border-dashed">
          <MinusCircle className="h-3.5 w-3.5" />
        </div>
      );
    case "PENDING":
    default:
      return (
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted/40 text-muted-foreground border">
          <Clock className="h-3.5 w-3.5" />
        </div>
      );
  }
}

interface PipelineProgressProps {
  stages: AnalysisStageDetailDto[];
  activeStage?: AnalysisStage;
  runStatus: AnalysisRunStatus;
  overallProgress: number;
}

export function PipelineProgress({
  stages,
  activeStage,
  runStatus,
  overallProgress,
}: PipelineProgressProps) {
  // If backend provided stages breakdown, render ordered stages
  const displayStages = React.useMemo(() => {
    if (stages && stages.length > 0) return stages;

    // Fallback: Default ordered pipeline stages based on enum
    const defaultOrder: AnalysisStage[] = [
      "INITIALIZING",
      "INSPECTING_REPOSITORY",
      "ANALYZING_DIFF",
      "PARSING_SOURCES",
      "BUILDING_DEPENDENCY_GRAPH",
      "ANALYZING_API_IMPACT",
      "ANALYZING_DATABASE_IMPACT",
      "SELECTING_TESTS",
      "EXECUTING_TESTS",
      "ASSESSING_RISK",
      "COMPLETED",
    ];

    const activeIndex = activeStage ? defaultOrder.indexOf(activeStage) : -1;

    return defaultOrder.map((st, idx) => {
      let stStatus: StageExecutionStatus = "PENDING";
      let pct = 0;

      if (runStatus === "COMPLETED") {
        stStatus = "COMPLETED";
        pct = 100;
      } else if (runStatus === "FAILED" || runStatus === "CANCELLED") {
        if (st === activeStage) {
          stStatus = runStatus;
          pct = overallProgress;
        } else if (activeIndex >= 0 && idx < activeIndex) {
          stStatus = "COMPLETED";
          pct = 100;
        } else {
          stStatus = "SKIPPED";
          pct = 0;
        }
      } else {
        if (st === activeStage) {
          stStatus = "RUNNING";
          pct = overallProgress;
        } else if (activeIndex >= 0 && idx < activeIndex) {
          stStatus = "COMPLETED";
          pct = 100;
        } else {
          stStatus = "PENDING";
          pct = 0;
        }
      }

      return {
        stage: st,
        name: st,
        status: stStatus,
        progressPercent: pct,
        description: STAGE_METADATA[st]?.title ?? st,
        startedAt: null,
        completedAt: null,
        durationMs: null,
      } as AnalysisStageDetailDto;
    });
  }, [stages, activeStage, runStatus, overallProgress]);

  const activeStageMeta = activeStage ? STAGE_METADATA[activeStage] : null;

  return (
    <div className="space-y-6">
      {/* Top Overall Progress Header */}
      <div className="rounded-lg border bg-card p-4 space-y-3 font-mono">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-[11px] text-muted-foreground uppercase tracking-wider">
              Execution Progress
            </div>
            <div className="text-sm font-semibold text-foreground flex items-center gap-2">
              <span>{activeStageMeta ? activeStageMeta.title : "Pipeline Execution"}</span>
              {runStatus === "RUNNING" && (
                <span className="flex h-2 w-2 rounded-full bg-primary animate-ping" />
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <div className="text-right">
              <span className="text-xl font-bold text-foreground">{overallProgress}%</span>
            </div>
          </div>
        </div>

        {/* Overall Progress Bar */}
        <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              runStatus === "FAILED"
                ? "bg-rose-500"
                : runStatus === "CANCELLED"
                ? "bg-amber-500"
                : "bg-primary"
            }`}
            style={{ width: `${Math.min(100, Math.max(0, overallProgress))}%` }}
          />
        </div>
      </div>

      {/* Stage Breakdown List */}
      <div className="space-y-2" role="list" aria-label="Pipeline Stages">
        {displayStages.map((st, index) => {
          const meta = STAGE_METADATA[st.stage] || {
            title: st.name.replace(/_/g, " "),
            shortName: st.name,
            icon: Layers,
          };
          const Icon = meta.icon;
          const duration = formatDuration(st.durationMs);
          const isCurrent = st.stage === activeStage && runStatus === "RUNNING";

          return (
            <div
              key={st.stage}
              role="listitem"
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border p-3 transition-colors ${
                isCurrent
                  ? "border-primary/50 bg-primary/5 shadow-sm"
                  : st.status === "FAILED"
                  ? "border-rose-500/40 bg-rose-500/5"
                  : st.status === "COMPLETED"
                  ? "border-border/80 bg-card"
                  : "border-border/40 bg-card/40 opacity-75"
              }`}
            >
              {/* Left: Icon, Number, Title & Description */}
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="shrink-0 mt-0.5">{stageStatusIcon(st.status)}</div>
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs text-muted-foreground font-semibold">
                      {(index + 1).toString().padStart(2, "0")}.
                    </span>
                    <span className="text-sm font-semibold text-foreground truncate">
                      {meta.title}
                    </span>
                    {statusBadge(st.status)}
                  </div>
                  <p className="text-xs text-muted-foreground font-sans line-clamp-1">
                    {st.description || meta.title}
                  </p>
                </div>
              </div>

              {/* Right: Metrics & Timing */}
              <div className="flex items-center gap-4 text-xs font-mono text-muted-foreground shrink-0 self-end sm:self-center pl-10 sm:pl-0">
                {st.status === "RUNNING" && st.progressPercent > 0 && (
                  <span className="text-primary font-bold">{st.progressPercent}%</span>
                )}
                {duration && (
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {duration}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

