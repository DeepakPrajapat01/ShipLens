import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { OverviewMetrics } from "../components/dashboard/overview-metrics";
import { PipelineBlueprint } from "../components/dashboard/pipeline-blueprint";
import { RecentActivity } from "../components/dashboard/recent-activity";
import { DashboardStatsResponse, DashboardActivityItem } from "../lib/types";
import {
  getStoredAppPreferences,
  saveAppPreferences,
  DEFAULT_APP_PREFS,
} from "../lib/notification-storage";

describe("Dashboard Components & Preference Integration", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const mockStats: DashboardStatsResponse = {
    totalRepositories: 8,
    activePullRequests: 3,
    totalAnalysisRuns: 42,
    highRiskRuns: 5,
    moderateRiskRuns: 12,
    lowRiskRuns: 25,
    indeterminateRiskRuns: 0,
    averageDurationMs: 4500,
    passRatePercent: 88.5,
    generatedAt: new Date().toISOString(),
  };

  it("renders overview metrics with correct stats and percentages", () => {
    render(<OverviewMetrics stats={mockStats} isLoading={false} />);

    expect(screen.getByText("Connected Repositories")).toBeInTheDocument();
    expect(screen.getByText("8")).toBeInTheDocument();

    expect(screen.getByText("Active Pull Requests")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();

    expect(screen.getByText("Isolated Test Pass Rate")).toBeInTheDocument();
    expect(screen.getByText("88.5%")).toBeInTheDocument();

    expect(screen.getByText("High Risk Changes")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
  });

  it("renders pipeline blueprint with all 12 deterministic stages", () => {
    render(<PipelineBlueprint />);

    expect(screen.getByText("Deterministic 12-Stage Analysis Engine")).toBeInTheDocument();
    expect(screen.getByText("Path Validation")).toBeInTheDocument();
    expect(screen.getByText("AST Parsing")).toBeInTheDocument();
    expect(screen.getByText("Dependency Graph")).toBeInTheDocument();
    expect(screen.getByText("Docker Execution")).toBeInTheDocument();
    expect(screen.getByText("Report Generation")).toBeInTheDocument();
  });

  it("renders recent activity items correctly", () => {
    const mockActivity: DashboardActivityItem[] = [
      {
        id: "act-1",
        type: "ANALYSIS_COMPLETED",
        title: "Analysis Completed",
        description: "PR #14 evaluated with 0 critical risks",
        timestamp: new Date().toISOString(),
        runId: "run-101",
        riskLevel: "LOW",
        repositoryName: "order-service",
      },
    ];

    render(
      <RecentActivity
        items={mockActivity}
        isLoading={false}
        error={null}
        onRetry={() => {}}
      />
    );

    expect(screen.getByText("Analysis Completed")).toBeInTheDocument();
    expect(screen.getByText("order-service")).toBeInTheDocument();
    expect(screen.getByText("LOW")).toBeInTheDocument();
  });

  it("renders empty state when no recent activity is available", () => {
    render(
      <RecentActivity
        items={[]}
        isLoading={false}
        error={null}
        onRetry={() => {}}
      />
    );

    expect(screen.getByText("No Activity Recorded Yet")).toBeInTheDocument();
  });

  it("reads and integrates activity limit preference correctly", () => {
    expect(getStoredAppPreferences().activityLimit).toBe(25);

    saveAppPreferences({
      ...DEFAULT_APP_PREFS,
      activityLimit: 50,
    });

    const prefs = getStoredAppPreferences();
    expect(prefs.activityLimit).toBe(50);
  });
});
