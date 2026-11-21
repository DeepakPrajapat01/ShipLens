"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileCode,
  Filter,
  Flame,
  GitCommit,
  GitPullRequest,
  Info,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Terminal,
  XCircle,
  FlaskConical,
} from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ApiClientError,
  getAnalysisGraph,
  getAnalysisReport,
  getTestIntelligence,
  listAnalysisRuns,
} from "@/lib/api";
import {
  AnalysisRunSummary,
  DependencyGraphDto,
  EvidenceConfidence,
  NormalizedRiskFinding,
  RecommendationPriority,
  RiskCategory,
  RiskLevel,
  RiskSeverity,
  TestIntelligenceDto,
  UnifiedAnalysisReport,
} from "@/lib/types";

/* ========================================================================= */
/* Helper Functions & Formatters                                             */
/* ========================================================================= */

function riskLevelBadge(level: RiskLevel | null | undefined) {
  switch (level) {
    case "LOW":
      return (
        <Badge variant="risk-low" className="text-xs font-mono gap-1">
          <ShieldCheck className="h-3.5 w-3.5" />
          LOW RISK
        </Badge>
      );
    case "MODERATE":
      return (
        <Badge variant="risk-moderate" className="text-xs font-mono gap-1">
          <ShieldAlert className="h-3.5 w-3.5" />
          MODERATE RISK
        </Badge>
      );
    case "HIGH":
      return (
        <Badge variant="risk-high" className="text-xs font-mono gap-1">
          <Flame className="h-3.5 w-3.5" />
          HIGH RISK
        </Badge>
      );
    default:
      return (
        <Badge variant="risk-indeterminate" className="text-xs font-mono gap-1">
          <Info className="h-3.5 w-3.5" />
          INDETERMINATE
        </Badge>
      );
  }
}

function severityBadge(severity: RiskSeverity) {
  switch (severity) {
    case "CRITICAL":
      return (
        <Badge variant="destructive" className="text-[10px] font-mono font-bold">
          CRITICAL
        </Badge>
      );
    case "HIGH":
      return (
        <Badge variant="risk-high" className="text-[10px] font-mono font-bold">
          HIGH
        </Badge>
      );
    case "MEDIUM":
      return (
        <Badge variant="risk-moderate" className="text-[10px] font-mono font-bold">
          MEDIUM
        </Badge>
      );
    case "LOW":
      return (
        <Badge variant="risk-low" className="text-[10px] font-mono font-bold">
          LOW
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10px] font-mono">
          INFO
        </Badge>
      );
  }
}

function priorityBadge(priority: RecommendationPriority) {
  switch (priority) {
    case "BLOCKING":
      return (
        <Badge variant="destructive" className="text-[10px] font-mono font-bold">
          BLOCKING
        </Badge>
      );
    case "HIGH":
      return (
        <Badge variant="risk-high" className="text-[10px] font-mono font-bold">
          HIGH PRIORITY
        </Badge>
      );
    case "MEDIUM":
      return (
        <Badge variant="risk-moderate" className="text-[10px] font-mono">
          MEDIUM
        </Badge>
      );
    case "LOW":
      return (
        <Badge variant="outline" className="text-[10px] font-mono">
          LOW
        </Badge>
      );
  }
}

function categoryLabel(cat: RiskCategory): string {
  switch (cat) {
    case "API_COMPATIBILITY":
      return "API Compatibility";
    case "DATABASE_IMPACT":
      return "Database & Migrations";
    case "DEPENDENCY_IMPACT":
      return "Dependency Blast Radius";
    case "TEST_FAILURE":
      return "Test Verification Failure";
    case "SECURITY":
      return "Security & Hardening";
    case "CODE_CHANGE_COMPLEXITY":
      return "Code Complexity";
    case "ANALYSIS_UNCERTAINTY":
      return "Analysis Uncertainty";
  }
}

function getVerdict(level: RiskLevel, score: number) {
  if (level === "HIGH" || score >= 50) {
    return {
      title: "Deployment Block Recommended",
      desc: "High-risk changes detected. Breaking API modifications, destructive migrations, or regression test failures were identified.",
      color: "rose",
    };
  }
  if (level === "MODERATE" || score >= 25) {
    return {
      title: "Caution: Peer Review Required",
      desc: "Moderate architectural risk detected. Wide blast radius or non-trivial structural changes require senior engineer sign-off.",
      color: "amber",
    };
  }
  if (level === "LOW") {
    return {
      title: "Safe to Deploy",
      desc: "Changes are backward-compatible with localized blast radius. All containerized tests passed cleanly.",
      color: "emerald",
    };
  }
  return {
    title: "Analysis Indeterminate",
    desc: "Incomplete AST coverage, unresolved dynamic calls, or missing test suites prevented confident safety verification.",
    color: "slate",
  };
}

function formatTimestamp(ts?: string | null): string {
  if (!ts) return "—";
  try {
    const d = new Date(ts);
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return ts;
  }
}

/* ========================================================================= */
/* Inner Page Content Component                                              */
/* ========================================================================= */

function RiskAnalysisContent() {
  const searchParams = useSearchParams();
  const runId = searchParams.get("runId");

  // State for specific report view
  const [report, setReport] = React.useState<UnifiedAnalysisReport | null>(null);
  const [testIntel, setTestIntel] = React.useState<TestIntelligenceDto | null>(null);
  const [graphData, setGraphData] = React.useState<DependencyGraphDto | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // State for runs list selector view (when runId is absent)
  const [availableRuns, setAvailableRuns] = React.useState<AnalysisRunSummary[]>([]);
  const [isLoadingRuns, setIsLoadingRuns] = React.useState(false);

  // Finding filters & search
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedCategory, setSelectedCategory] = React.useState<string>("ALL");
  const [selectedSeverity, setSelectedSeverity] = React.useState<string>("ALL");
  const [deterministicOnly, setDeterministicOnly] = React.useState(false);
  const [expandedFindings, setExpandedFindings] = React.useState<Record<string, boolean>>({});
  const [copiedFingerprint, setCopiedFingerprint] = React.useState<string | null>(null);

  // Load report data when runId changes
  const loadReport = React.useCallback(async (targetRunId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      // Fetch unified report
      const rep = await getAnalysisReport(targetRunId);
      setReport(rep);

      // Best-effort secondary fetches (do not block main report if unavailable)
      try {
        const tests = await getTestIntelligence(targetRunId);
        setTestIntel(tests);
      } catch {
        // Test intelligence might be empty or 404
      }

      try {
        const graph = await getAnalysisGraph(targetRunId, false);
        setGraphData(graph);
      } catch {
        // Graph might be 404
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        if (err.status === 404) {
          setError(
            `Analysis run "${targetRunId}" was not found. It may have expired or not yet completed.`
          );
        } else if (err.status === 403) {
          setError("You do not have permission to view this analysis report.");
        } else {
          setError(err.message || "Failed to load risk analysis report.");
        }
      } else {
        setError(err instanceof Error ? err.message : "Failed to load risk analysis report.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load runs list when runId is not provided
  const loadAvailableRuns = React.useCallback(async () => {
    setIsLoadingRuns(true);
    try {
      const runs = await listAnalysisRuns();
      setAvailableRuns(runs);
    } catch {
      // ignore
    } finally {
      setIsLoadingRuns(false);
    }
  }, []);

  React.useEffect(() => {
    if (runId) {
      loadReport(runId);
    } else {
      setIsLoading(false);
      loadAvailableRuns();
    }
  }, [runId, loadReport, loadAvailableRuns]);

  // Export JSON handler
  const handleExportJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `changeguard-risk-report-${report.runId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const toggleFindingExpand = (fingerprint: string) => {
    setExpandedFindings((prev) => ({
      ...prev,
      [fingerprint]: !prev[fingerprint],
    }));
  };

  const handleCopyFingerprint = (fingerprint: string) => {
    navigator.clipboard.writeText(fingerprint);
    setCopiedFingerprint(fingerprint);
    setTimeout(() => setCopiedFingerprint(null), 2000);
  };

  /* ======================================================================= */
  /* Render: No runId provided -> Run Selection Directory                   */
  /* ======================================================================= */
  if (!runId) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Risk Assessment Reports</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Select an analysis run to inspect its explainable risk score, evidence breakdown,
            and remediation guidance.
          </p>
        </div>

        {isLoadingRuns ? (
          <div className="flex flex-col items-center justify-center p-12 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-xs font-mono mt-3">Loading historical analysis runs...</p>
          </div>
        ) : availableRuns.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center space-y-4">
              <ShieldAlert className="h-10 w-10 text-muted-foreground mx-auto" />
              <div>
                <h3 className="font-semibold text-base">No Analysis Runs Found</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                  No code changes have been analyzed yet. Run an analysis from a pull request
                  or repository to generate an evidence-based risk report.
                </p>
              </div>
              <div className="flex justify-center gap-2 pt-2">
                <Link href="/analysis">
                  <Button size="sm" variant="outline" className="font-mono text-xs">
                    View Analysis Pipeline
                  </Button>
                </Link>
                <Link href="/repositories">
                  <Button size="sm" className="font-mono text-xs">
                    Browse Repositories
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3">
            {availableRuns.map((r) => (
              <Card key={r.runId} className="hover:border-primary/50 transition-colors">
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        href={`/risk-analysis?runId=${encodeURIComponent(r.runId)}`}
                        className="font-mono font-semibold text-sm hover:underline text-foreground"
                      >
                        {r.runId}
                      </Link>
                      {riskLevelBadge(r.riskLevel)}
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {r.status}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground font-mono flex items-center gap-2 flex-wrap">
                      <span>Repository: {r.repositoryPath}</span>
                      <span>•</span>
                      <span>
                        {r.baseRevision.slice(0, 7)} &rarr; {r.targetRevision.slice(0, 7)}
                      </span>
                      <span>•</span>
                      <span>{formatTimestamp(r.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    {r.overallScore >= 0 && (
                      <div className="text-right font-mono">
                        <div className="text-[10px] text-muted-foreground uppercase">Score</div>
                        <div className="text-lg font-bold">{r.overallScore}/100</div>
                      </div>
                    )}
                    <Link href={`/risk-analysis?runId=${encodeURIComponent(r.runId)}`}>
                      <Button size="sm" className="gap-1 font-mono text-xs">
                        View Report
                        <ArrowRight className="h-3 w-3" />
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ======================================================================= */
  /* Render: Loading State                                                   */
  /* ======================================================================= */
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-16 space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <div className="text-center font-mono">
          <p className="text-sm font-semibold">Generating Risk Assessment Report...</p>
          <p className="text-xs text-muted-foreground mt-1">
            Loading AST findings, database validations, and container test execution logs for{" "}
            {runId}
          </p>
        </div>
      </div>
    );
  }

  /* ======================================================================= */
  /* Render: Error State                                                     */
  /* ======================================================================= */
  if (error || !report) {
    return (
      <div className="space-y-4">
        <Link href="/risk-analysis" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Reports Directory
        </Link>
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-6 w-6 text-destructive shrink-0 mt-0.5" />
              <div>
                <h3 className="font-semibold text-base text-destructive">
                  Unable to Load Risk Report
                </h3>
                <p className="text-xs text-muted-foreground mt-1 font-mono">
                  {error || "An unexpected error occurred while fetching the analysis report."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadReport(runId)}
                className="font-mono text-xs gap-1"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
              <Link href={`/analysis/${encodeURIComponent(runId)}`}>
                <Button size="sm" variant="secondary" className="font-mono text-xs gap-1">
                  <Activity className="h-3.5 w-3.5" />
                  Check Run Execution Status
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  /* ======================================================================= */
  /* Active / In-Progress Warning Notice                                     */
  /* ======================================================================= */
  const isStillRunning = report.status === "RUNNING" || report.status === "PENDING";
  const verdict = getVerdict(report.riskLevel, report.overallScore);

  // Filtered findings calculation
  const allFindings = report.findings || [];
  const filteredFindings = allFindings.filter((f) => {
    if (selectedCategory !== "ALL" && f.category !== selectedCategory) return false;
    if (selectedSeverity !== "ALL" && f.severity !== selectedSeverity) return false;
    if (deterministicOnly && !f.isDeterministic) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchTitle = f.title?.toLowerCase().includes(q);
      const matchDesc = f.description?.toLowerCase().includes(q);
      const matchFile = f.sourceFile?.toLowerCase().includes(q);
      const matchFingerprint = f.fingerprint?.toLowerCase().includes(q);
      if (!matchTitle && !matchDesc && !matchFile && !matchFingerprint) return false;
    }
    return true;
  });

  // Category counts
  const apiFindings = allFindings.filter((f) => f.category === "API_COMPATIBILITY");
  const dbFindings = allFindings.filter((f) => f.category === "DATABASE_IMPACT");
  const depFindings = allFindings.filter(
    (f) => f.category === "DEPENDENCY_IMPACT" || f.category === "CODE_CHANGE_COMPLEXITY"
  );
  const testFindings = allFindings.filter((f) => f.category === "TEST_FAILURE");

  // Severity counts
  const criticalCount = allFindings.filter((f) => f.severity === "CRITICAL").length;
  const highCount = allFindings.filter((f) => f.severity === "HIGH").length;
  const mediumCount = allFindings.filter((f) => f.severity === "MEDIUM").length;
  const lowCount = allFindings.filter((f) => f.severity === "LOW").length;

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Action Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/risk-analysis"
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Reports
            </Link>
            <span className="text-muted-foreground">/</span>
            <h1 className="text-2xl font-bold tracking-tight">Risk Assessment Report</h1>
            <Badge variant="outline" className="font-mono text-xs">
              {report.runId}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground font-mono truncate">
            Repository: <span className="text-foreground">{report.repositoryPath}</span> (
            {report.baseRevision.slice(0, 7)} &rarr; {report.targetRevision.slice(0, 7)}) • Analyzed{" "}
            {formatTimestamp(report.completedAt)}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Link href={`/analysis/${encodeURIComponent(report.runId)}`}>
            <Button variant="outline" size="sm" className="font-mono text-xs gap-1.5">
              <Activity className="h-3.5 w-3.5" />
              Pipeline Stages
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportJson}
            className="font-mono text-xs gap-1.5"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadReport(report.runId)}
            className="font-mono text-xs gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Notice if still running */}
      {isStillRunning && (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardContent className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Loader2 className="h-4 w-4 animate-spin text-amber-500 shrink-0" />
              <div className="text-xs font-mono">
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  ANALYSIS RUN IN PROGRESS:
                </span>{" "}
                This assessment reflects intermediate findings while tests and graph traversals are
                executing.
              </div>
            </div>
            <Link href={`/analysis/${encodeURIComponent(report.runId)}`}>
              <Button size="sm" variant="outline" className="font-mono text-xs shrink-0">
                Monitor Live Progress
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Top Banner: Risk Level and Score */}
      <Card
        className={`border-${verdict.color}-500/30 bg-${verdict.color}-500/5`}
      >
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border bg-${verdict.color}-500/10 text-${verdict.color}-500 border-${verdict.color}-500/20`}
              >
                {report.riskLevel === "HIGH" ? (
                  <Flame className="h-7 w-7 text-rose-500" />
                ) : report.riskLevel === "MODERATE" ? (
                  <AlertTriangle className="h-7 w-7 text-amber-500" />
                ) : report.riskLevel === "LOW" ? (
                  <ShieldCheck className="h-7 w-7 text-emerald-500" />
                ) : (
                  <Info className="h-7 w-7 text-slate-500" />
                )}
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-xs font-mono uppercase tracking-wider font-bold text-${verdict.color}-600 dark:text-${verdict.color}-400`}
                  >
                    Production Guardrail Verdict
                  </span>
                  {riskLevelBadge(report.riskLevel)}
                  <Badge variant="outline" className="font-mono text-[10px]">
                    Status: {report.status}
                  </Badge>
                </div>
                <h2 className="text-xl font-bold tracking-tight">{verdict.title}</h2>
                <p className="text-xs text-muted-foreground max-w-2xl">{verdict.desc}</p>
                <p className="text-[11px] text-muted-foreground/80 font-mono pt-1">
                  {report.disclaimer}
                </p>
              </div>
            </div>

            {/* Score Metric Gauge */}
            <div className="flex sm:flex-col items-center sm:items-end justify-between border-t sm:border-t-0 sm:border-l sm:pl-6 pt-3 sm:pt-0 shrink-0">
              <span className="text-xs font-mono text-muted-foreground uppercase tracking-wider">
                Overall Risk Score
              </span>
              <div className="flex items-baseline gap-1 font-mono">
                <span
                  className={`text-4xl font-extrabold ${
                    report.overallScore >= 50
                      ? "text-rose-600 dark:text-rose-400"
                      : report.overallScore >= 25
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {report.overallScore >= 0 ? report.overallScore : "—"}
                </span>
                <span className="text-xs text-muted-foreground">/ 100</span>
              </div>
              <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                Block Threshold: &gt;= 50
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Metrics Row: 4 key indicators */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
        <Card className="p-3.5 space-y-1">
          <div className="text-muted-foreground text-[10px] uppercase tracking-wider flex items-center justify-between">
            <span>Diff Footprint</span>
            <Code2 className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
          <div className="text-lg font-bold text-foreground">{report.filesChanged} files</div>
          <div className="text-[11px] text-muted-foreground">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              +{report.linesAdded}
            </span>{" "}
            /{" "}
            <span className="text-rose-600 dark:text-rose-400 font-semibold">
              -{report.linesDeleted}
            </span>{" "}
            lines
          </div>
        </Card>

        <Card className="p-3.5 space-y-1">
          <div className="text-muted-foreground text-[10px] uppercase tracking-wider flex items-center justify-between">
            <span>Test Intelligence</span>
            <Terminal className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
          <div className="text-lg font-bold text-foreground">
            {report.selectedTestsCount} selected
          </div>
          <div className="text-[11px] text-muted-foreground">
            {report.testExecutionAttempted ? (
              report.testExecutionPassed ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Container Tests Passed
                </span>
              ) : (
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  Execution Regressions Detected
                </span>
              )
            ) : (
              <span>Execution not required</span>
            )}
          </div>
        </Card>

        <Card className="p-3.5 space-y-1">
          <div className="text-muted-foreground text-[10px] uppercase tracking-wider flex items-center justify-between">
            <span>Normalized Findings</span>
            <Layers className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
          <div className="text-lg font-bold text-foreground">{allFindings.length} findings</div>
          <div className="text-[11px] text-muted-foreground">
            {criticalCount > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {criticalCount} Critical, {highCount} High
              </span>
            ) : highCount > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {highCount} High, {mediumCount} Med
              </span>
            ) : (
              <span>{mediumCount} Med, {lowCount} Low</span>
            )}
          </div>
        </Card>

        <Card className="p-3.5 space-y-1">
          <div className="text-muted-foreground text-[10px] uppercase tracking-wider flex items-center justify-between">
            <span>Remediations</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
          <div className="text-lg font-bold text-foreground">
            {report.recommendations.length} actions
          </div>
          <div className="text-[11px] text-muted-foreground">
            {report.recommendations.filter((r) => r.priority === "BLOCKING").length > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {report.recommendations.filter((r) => r.priority === "BLOCKING").length} Blocking
              </span>
            ) : (
              <span>Actionable next steps</span>
            )}
          </div>
        </Card>
      </div>

      {/* Main Tabs Navigation */}
      <Tabs defaultValue="findings" className="w-full">
        <TabsList className="font-mono text-xs w-full justify-start overflow-x-auto flex-nowrap h-auto p-1">
          <TabsTrigger value="findings" className="gap-1.5 py-1.5">
            <Layers className="h-3.5 w-3.5" />
            Evidence Findings ({allFindings.length})
          </TabsTrigger>
          <TabsTrigger value="code-impact" className="gap-1.5 py-1.5">
            <Code2 className="h-3.5 w-3.5" />
            Code &amp; Blast Radius ({depFindings.length})
          </TabsTrigger>
          <TabsTrigger value="api-impact" className="gap-1.5 py-1.5">
            <ExternalLink className="h-3.5 w-3.5" />
            API Impact ({apiFindings.length})
          </TabsTrigger>
          <TabsTrigger value="database-impact" className="gap-1.5 py-1.5">
            <Database className="h-3.5 w-3.5" />
            Database Impact ({dbFindings.length})
          </TabsTrigger>
          <TabsTrigger value="test-intelligence" className="gap-1.5 py-1.5">
            <Terminal className="h-3.5 w-3.5" />
            Test Intelligence ({report.selectedTestsCount})
          </TabsTrigger>
          <TabsTrigger value="recommendations" className="gap-1.5 py-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Recommendations ({report.recommendations.length})
          </TabsTrigger>
          <TabsTrigger value="limitations" className="gap-1.5 py-1.5">
            <Info className="h-3.5 w-3.5" />
            Audit Limitations ({report.limitations.length})
          </TabsTrigger>
        </TabsList>

        {/* ================================================================= */}
        {/* TAB 1: Evidence Findings Explorer                                 */}
        {/* ================================================================= */}
        <TabsContent value="findings" className="space-y-4 mt-4">
          {/* Finding Search & Filter Controls */}
          <Card className="p-3 font-mono text-xs">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Filter findings by symbol, message, file, or fingerprint..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 text-xs font-mono h-8"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs font-mono text-foreground"
                >
                  <option value="ALL">All Categories ({allFindings.length})</option>
                  <option value="API_COMPATIBILITY">API Compatibility ({apiFindings.length})</option>
                  <option value="DATABASE_IMPACT">Database ({dbFindings.length})</option>
                  <option value="DEPENDENCY_IMPACT">Blast Radius ({depFindings.length})</option>
                  <option value="TEST_FAILURE">Test Failures ({testFindings.length})</option>
                </select>

                <select
                  value={selectedSeverity}
                  onChange={(e) => setSelectedSeverity(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs font-mono text-foreground"
                >
                  <option value="ALL">All Severities</option>
                  <option value="CRITICAL">Critical ({criticalCount})</option>
                  <option value="HIGH">High ({highCount})</option>
                  <option value="MEDIUM">Medium ({mediumCount})</option>
                  <option value="LOW">Low ({lowCount})</option>
                </select>

                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={deterministicOnly}
                    onChange={(e) => setDeterministicOnly(e.target.checked)}
                    className="rounded border-input text-primary focus:ring-primary"
                  />
                  <span>Deterministic only</span>
                </label>
              </div>
            </div>
          </Card>

          {/* Finding Cards List */}
          {filteredFindings.length === 0 ? (
            <Card className="p-8 text-center space-y-2">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
              <h3 className="text-sm font-semibold">No Risk Findings Matched</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                No findings match your current filters. Clear the search or category filters to see
                all evidence.
              </p>
              {(searchQuery || selectedCategory !== "ALL" || selectedSeverity !== "ALL" || deterministicOnly) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("ALL");
                    setSelectedSeverity("ALL");
                    setDeterministicOnly(false);
                  }}
                  className="font-mono text-xs mt-2"
                >
                  Clear Filters
                </Button>
              )}
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredFindings.map((finding) => {
                const isExpanded = !!expandedFindings[finding.fingerprint];

                return (
                  <Card key={finding.fingerprint} className="overflow-hidden">
                    {/* Header bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b bg-muted/30 px-4 py-2.5 text-xs font-mono gap-2">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        {severityBadge(finding.severity)}
                        <Badge variant="outline" className="text-[10px]">
                          {categoryLabel(finding.category)}
                        </Badge>
                        {finding.isDeterministic ? (
                          <Badge variant="success" className="text-[10px]">
                            Deterministic AST
                          </Badge>
                        ) : (
                          <Badge variant="warning" className="text-[10px]">
                            Heuristic Inference
                          </Badge>
                        )}
                        <span className="text-muted-foreground truncate max-w-xs text-[11px]">
                          {finding.fingerprint}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-muted-foreground shrink-0 text-xs">
                        <span>Confidence: <strong className="text-foreground">{finding.confidence}</strong></span>
                        <span>•</span>
                        <span className="text-rose-600 dark:text-rose-400 font-bold">
                          +{finding.scoreContribution} pts
                        </span>
                        {finding.duplicateCount > 1 && (
                          <Badge variant="secondary" className="text-[10px]">
                            x{finding.duplicateCount} merged
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Finding Content */}
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <h4 className="font-semibold text-sm text-foreground">
                            {finding.title}
                          </h4>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {finding.description}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleFindingExpand(finding.fingerprint)}
                          className="font-mono text-xs gap-1 shrink-0"
                        >
                          {isExpanded ? (
                            <>
                              Hide Evidence
                              <ChevronUp className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              Inspect Evidence
                              <ChevronDown className="h-3.5 w-3.5" />
                            </>
                          )}
                        </Button>
                      </div>

                      {/* Source Location */}
                      {finding.sourceFile && (
                        <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                          <FileCode className="h-3.5 w-3.5 text-primary" />
                          <span className="text-foreground">{finding.sourceFile}</span>
                          {finding.sourceLine && (
                            <span className="text-primary font-semibold">
                              :L{finding.sourceLine}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Expandable Traceable Evidence Box */}
                      {isExpanded && (
                        <div className="rounded-md border bg-muted/40 p-3 space-y-3 font-mono text-xs mt-3">
                          <div className="flex items-center justify-between border-b pb-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Traceable Evidence
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleCopyFingerprint(finding.fingerprint)}
                              className="h-6 px-2 text-[10px] gap-1"
                            >
                              {copiedFingerprint === finding.fingerprint ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-500" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Copy Fingerprint
                                </>
                              )}
                            </Button>
                          </div>

                          {/* Base vs Target Comparison */}
                          {(finding.baseValue || finding.targetValue) && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                              <div className="rounded border bg-rose-500/5 border-rose-500/20 p-2">
                                <div className="text-[10px] text-rose-600 dark:text-rose-400 font-bold uppercase mb-1">
                                  Base Revision Value
                                </div>
                                <code className="text-foreground break-all whitespace-pre-wrap">
                                  {finding.baseValue || "(none / compatible)"}
                                </code>
                              </div>
                              <div className="rounded border bg-emerald-500/5 border-emerald-500/20 p-2">
                                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase mb-1">
                                  Target Revision Value
                                </div>
                                <code className="text-foreground break-all whitespace-pre-wrap">
                                  {finding.targetValue || "(none / removed)"}
                                </code>
                              </div>
                            </div>
                          )}

                          {/* Raw Evidence Reference */}
                          {finding.evidenceReference && (
                            <div>
                              <div className="text-[10px] text-muted-foreground uppercase font-semibold mb-1">
                                AST / SQL / Execution Reference:
                              </div>
                              <pre className="rounded bg-black/20 p-2 text-[11px] text-foreground overflow-x-auto whitespace-pre-wrap font-mono">
                                {finding.evidenceReference}
                              </pre>
                            </div>
                          )}

                          {/* Traceability Metadata */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] text-muted-foreground border-t pt-2">
                            <div>
                              <span>Deterministic: </span>
                              <strong className="text-foreground">
                                {finding.isDeterministic ? "Yes (AST Fact)" : "No (Heuristic)"}
                              </strong>
                            </div>
                            <div>
                              <span>Confidence: </span>
                              <strong className="text-foreground">{finding.confidence}</strong>
                            </div>
                            <div>
                              <span>Risk Score: </span>
                              <strong className="text-rose-600 dark:text-rose-400">
                                +{finding.scoreContribution}
                              </strong>
                            </div>
                            <div>
                              <span>Merged duplicates: </span>
                              <strong className="text-foreground">{finding.duplicateCount}</strong>
                            </div>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 2: Code Impact & Blast Radius                                 */}
        {/* ================================================================= */}
        <TabsContent value="code-impact" className="space-y-4 mt-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-semibold font-mono flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-primary" />
                    AST Call Graph Blast Radius &amp; Propagation
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Static AST call-graph traversal calculates reverse callers and transitive impact
                    originating from modified methods and types.
                  </CardDescription>
                </div>
                <Link href={`/dependency-graph?runId=${encodeURIComponent(report.runId)}`}>
                  <Button variant="outline" size="sm" className="font-mono text-xs gap-1.5 shrink-0">
                    <Share2 className="h-3.5 w-3.5" />
                    Interactive Graph
                  </Button>
                </Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 font-mono text-xs">
              {graphData ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-lg border p-3">
                    <div className="text-[10px] text-muted-foreground uppercase">Total Nodes</div>
                    <div className="text-lg font-bold mt-1">{graphData.summary?.totalNodes ?? graphData.nodes?.length ?? 0}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {graphData.summary?.totalMethodNodes ?? 0} methods, {graphData.summary?.totalTypeNodes ?? 0} classes
                    </div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="text-[10px] text-muted-foreground uppercase">Call Edges</div>
                    <div className="text-lg font-bold mt-1">{graphData.summary?.totalEdges ?? graphData.edges?.length ?? 0}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {graphData.summary?.resolvedCallEdges ?? 0} resolved static calls
                    </div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="text-[10px] text-muted-foreground uppercase">Unresolved Calls</div>
                    <div className="text-lg font-bold mt-1">
                      {graphData.summary?.unresolvedInvocationsCount ?? graphData.unresolvedInvocations?.length ?? 0}
                    </div>
                    <div className="text-[10px] text-muted-foreground">Reflection or dynamic RPC</div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="text-[10px] text-muted-foreground uppercase">Cycles Detected</div>
                    <div className="text-lg font-bold mt-1">{graphData.summary?.cyclesDetected ?? 0}</div>
                    <div className="text-[10px] text-muted-foreground">Circular call hierarchies</div>
                  </div>
                </div>
              ) : (
                <div className="text-muted-foreground">
                  Dependency graph summary available via backend engine.
                </div>
              )}

              {/* Unresolved Invocations List */}
              {graphData && graphData.unresolvedInvocations && graphData.unresolvedInvocations.length > 0 && (
                <div className="space-y-2 border-t pt-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="h-4 w-4" />
                    Unresolved Dynamic Invocations (Uncertainty Path)
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    These calls could not be deterministically resolved through static AST and may
                    introduce undetected runtime caller blast radius:
                  </p>
                  <div className="rounded-md border bg-muted/30 overflow-hidden">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-muted/60 border-b">
                        <tr>
                          <th className="p-2">Caller Node</th>
                          <th className="p-2">Target Method</th>
                          <th className="p-2">Target Scope</th>
                          <th className="p-2">Unresolved Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {graphData.unresolvedInvocations.map((u, i) => (
                          <tr key={i} className="hover:bg-muted/40">
                            <td className="p-2 font-mono truncate max-w-xs">{u.callerNodeId}</td>
                            <td className="p-2 font-mono font-semibold">{u.targetMethodName}</td>
                            <td className="p-2 font-mono text-muted-foreground">{u.targetScope || "—"}</td>
                            <td className="p-2 font-mono text-amber-600 dark:text-amber-400">{u.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Dependency Impact Findings */}
              <div className="space-y-2 border-t pt-3">
                <h4 className="font-semibold text-xs text-foreground">
                  Blast Radius &amp; Complexity Findings ({depFindings.length})
                </h4>
                {depFindings.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No high blast-radius propagation or circular dependencies detected.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {depFindings.map((f) => (
                      <div
                        key={f.fingerprint}
                        className="rounded-md border p-3 bg-muted/20 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {severityBadge(f.severity)}
                            <span className="font-semibold text-foreground">{f.title}</span>
                          </div>
                          <span className="text-rose-600 dark:text-rose-400 font-bold">
                            +{f.scoreContribution} pts
                          </span>
                        </div>
                        <p className="text-muted-foreground text-[11px]">{f.description}</p>
                        {f.sourceFile && (
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {f.sourceFile}:{f.sourceLine}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 3: API Impact                                                 */}
        {/* ================================================================= */}
        <TabsContent value="api-impact" className="space-y-4 mt-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold font-mono flex items-center gap-2">
                <ExternalLink className="h-4 w-4 text-primary" />
                REST API &amp; Endpoint Backward Compatibility
              </CardTitle>
              <CardDescription className="text-xs">
                Inspects Spring MVC/WebFlux controller mappings (@GetMapping, @PostMapping,
                @RequestParam, @PathVariable, @RequestBody constraints) to catch client-breaking
                changes before release.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 font-mono text-xs">
              {apiFindings.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <ShieldCheck className="h-8 w-8 text-emerald-500 mx-auto" />
                  <h4 className="font-semibold text-sm">No Breaking API Changes Detected</h4>
                  <p className="text-muted-foreground text-xs max-w-md mx-auto">
                    All modified endpoints retain existing parameter contracts, HTTP methods, and
                    payload schemas without introducing mandatory constraints.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {apiFindings.map((finding) => (
                    <Card key={finding.fingerprint} className="border-rose-500/20 bg-rose-500/5">
                      <CardContent className="p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {severityBadge(finding.severity)}
                            <h4 className="font-semibold text-sm text-foreground">
                              {finding.title}
                            </h4>
                          </div>
                          <span className="text-rose-600 dark:text-rose-400 font-bold">
                            +{finding.scoreContribution} pts
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{finding.description}</p>
                        {finding.sourceFile && (
                          <div className="flex items-center gap-2 text-[11px] text-muted-foreground pt-1">
                            <FileCode className="h-3.5 w-3.5 text-primary" />
                            <span>
                              {finding.sourceFile}:{finding.sourceLine}
                            </span>
                          </div>
                        )}
                        {finding.evidenceReference && (
                          <pre className="rounded bg-black/20 p-2 text-[10px] text-foreground mt-2 overflow-x-auto">
                            {finding.evidenceReference}
                          </pre>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 4: Database Impact                                            */}
        {/* ================================================================= */}
        <TabsContent value="database-impact" className="space-y-4 mt-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold font-mono flex items-center gap-2">
                <Database className="h-4 w-4 text-primary" />
                Database Schema &amp; Flyway Migration Guardrails
              </CardTitle>
              <CardDescription className="text-xs">
                Inspects Flyway SQL migration scripts and JPA entity annotations to detect
                destructive DDL, un-defaulted NOT NULL additions, and column drops that lock tables
                or cause downtime.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 font-mono text-xs">
              {dbFindings.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <ShieldCheck className="h-8 w-8 text-emerald-500 mx-auto" />
                  <h4 className="font-semibold text-sm">No Database Schema Risks Detected</h4>
                  <p className="text-muted-foreground text-xs max-w-md mx-auto">
                    No destructive DDL statements, dropped tables, or unsafe column constraints
                    were found in Flyway migration scripts.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {dbFindings.map((finding) => (
                    <Card key={finding.fingerprint} className="border-rose-500/20 bg-rose-500/5">
                      <CardContent className="p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {severityBadge(finding.severity)}
                            <h4 className="font-semibold text-sm text-foreground">
                              {finding.title}
                            </h4>
                          </div>
                          <span className="text-rose-600 dark:text-rose-400 font-bold">
                            +{finding.scoreContribution} pts
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{finding.description}</p>
                        {finding.sourceFile && (
                          <div className="flex items-center gap-2 text-[11px] text-muted-foreground pt-1">
                            <FileCode className="h-3.5 w-3.5 text-primary" />
                            <span>
                              {finding.sourceFile}:{finding.sourceLine}
                            </span>
                          </div>
                        )}
                        {finding.evidenceReference && (
                          <pre className="rounded bg-black/20 p-2 text-[10px] text-foreground mt-2 overflow-x-auto">
                            {finding.evidenceReference}
                          </pre>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 5: Test Intelligence                                          */}
        {/* ================================================================= */}
        <TabsContent value="test-intelligence" className="space-y-4 mt-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground font-mono">
              JUnit 5 test selection and isolated Docker container verification summary.
            </p>
            <Link href={`/test-intelligence?runId=${encodeURIComponent(report.runId)}`}>
              <Button size="sm" variant="outline" className="font-mono text-xs gap-1.5 h-7">
                <FlaskConical className="h-3.5 w-3.5 text-emerald-500" />
                Dedicated Test Intelligence Explorer
                <ArrowRight className="h-3 w-3" />
              </Button>
            </Link>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
            <Card className="p-3">
              <div className="text-muted-foreground text-[10px] uppercase">Discovered Tests</div>
              <div className="text-lg font-bold mt-1">
                {testIntel?.summary?.totalDiscovered ?? "—"}
              </div>
              <div className="text-[10px] text-muted-foreground">JUnit 5 test methods</div>
            </Card>
            <Card className="p-3">
              <div className="text-muted-foreground text-[10px] uppercase">Impact Selected</div>
              <div className="text-lg font-bold mt-1">
                {testIntel?.summary?.totalSelected ?? report.selectedTestsCount}
              </div>
              <div className="text-[10px] text-muted-foreground">AST diff candidate tests</div>
            </Card>
            <Card className="p-3">
              <div className="text-muted-foreground text-[10px] uppercase">Container Executed</div>
              <div className="text-lg font-bold mt-1">
                {testIntel?.summary?.totalExecuted ?? (report.testExecutionAttempted ? "Yes" : "0")}
              </div>
              <div className="text-[10px] text-muted-foreground">Isolated Docker worker</div>
            </Card>
            <Card className="p-3">
              <div className="text-muted-foreground text-[10px] uppercase">Pass / Fail</div>
              <div className="text-lg font-bold mt-1">
                {testIntel?.summary ? (
                  <span
                    className={
                      testIntel.summary.failedCount > 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }
                  >
                    {testIntel.summary.passedCount}P / {testIntel.summary.failedCount}F
                  </span>
                ) : report.testExecutionAttempted ? (
                  report.testExecutionPassed ? (
                    <span className="text-emerald-600 dark:text-emerald-400">PASSED</span>
                  ) : (
                    <span className="text-rose-600 dark:text-rose-400">FAILED</span>
                  )
                ) : (
                  "—"
                )}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {testIntel?.summary?.fallbackTriggered
                  ? "Fallback: Full suite run"
                  : "Targeted test execution"}
              </div>
            </Card>
          </div>

          {/* Selected Tests List */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold font-mono flex items-center gap-2">
                <Terminal className="h-4 w-4 text-primary" />
                Targeted Test Selection Rationales
              </CardTitle>
              <CardDescription className="text-xs">
                ChangeGuard inspects the modified AST symbols and traverses the call graph to select
                only tests that exercise the changed logic.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 font-mono text-xs">
              {testIntel?.selectedTests && testIntel.selectedTests.length > 0 ? (
                <div className="rounded-md border overflow-hidden">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-muted/60 border-b">
                      <tr>
                        <th className="p-2.5">Test Class &amp; Method</th>
                        <th className="p-2.5">Selection Reason</th>
                        <th className="p-2.5">Confidence</th>
                        <th className="p-2.5">Rationale</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {testIntel.selectedTests.map((t, idx) => (
                        <tr key={idx} className="hover:bg-muted/40">
                          <td className="p-2.5 font-semibold text-foreground">
                            <div>{t.testClass}</div>
                            <div className="text-muted-foreground text-[10px] font-normal">
                              {t.testMethod || t.displayName}
                            </div>
                          </td>
                          <td className="p-2.5">
                            <Badge variant="outline" className="text-[10px]">
                              {t.selectionReason}
                            </Badge>
                          </td>
                          <td className="p-2.5">
                            <Badge variant="secondary" className="text-[10px]">
                              {t.confidence}
                            </Badge>
                          </td>
                          <td className="p-2.5 text-muted-foreground max-w-xs truncate">
                            {t.rationale || "Direct or transitive caller of modified method"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-muted-foreground text-xs">
                  {report.selectedTestsCount > 0
                    ? `${report.selectedTestsCount} test candidates selected based on AST diff impact.`
                    : "No test candidates were selected for this change."}
                </p>
              )}

              {/* Execution Failures if any */}
              {testIntel?.executions && testIntel.executions.length > 0 && (
                <div className="space-y-2 border-t pt-3">
                  <h4 className="font-semibold text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <XCircle className="h-4 w-4" />
                    Containerized Execution Failures ({testIntel.executions.length})
                  </h4>
                  <div className="space-y-2">
                    {testIntel.executions.map((e, idx) => (
                      <div
                        key={idx}
                        className="rounded-md border border-rose-500/30 bg-rose-500/5 p-3 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-foreground">
                            {e.testClass}#{e.testMethod}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {e.durationMs}ms
                          </span>
                        </div>
                        {e.failureMessage && (
                          <div className="text-rose-600 dark:text-rose-400 text-[11px]">
                            {e.failureMessage}
                          </div>
                        )}
                        {e.failureStackTrace && (
                          <pre className="rounded bg-black/20 p-2 text-[10px] overflow-x-auto text-foreground">
                            {e.failureStackTrace}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Raw Container Execution Logs */}
              {testIntel?.executionLogs && (
                <div className="space-y-2 border-t pt-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5 text-primary" />
                      Container Execution Stdout/Stderr
                    </h4>
                  </div>
                  <pre className="rounded-md bg-black/30 border p-3 text-[11px] font-mono text-muted-foreground overflow-x-auto max-h-60 overflow-y-auto whitespace-pre-wrap">
                    {testIntel.executionLogs}
                  </pre>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 6: Actionable Recommendations                                 */}
        {/* ================================================================= */}
        <TabsContent value="recommendations" className="space-y-3 mt-4">
          {report.recommendations.length === 0 ? (
            <Card className="p-8 text-center space-y-2">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
              <h4 className="font-semibold text-sm">No Actionable Warnings</h4>
              <p className="text-muted-foreground text-xs max-w-sm mx-auto">
                No blocking remediations or architectural cautions were generated for this change.
              </p>
            </Card>
          ) : (
            <div className="space-y-3">
              {report.recommendations.map((rec, i) => (
                <Card key={i} className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-mono text-xs font-bold">
                      {i + 1}
                    </div>
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {priorityBadge(rec.priority)}
                        <h4 className="font-semibold text-sm text-foreground">{rec.action}</h4>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {rec.rationale}
                      </p>
                      {rec.affectedTargets && rec.affectedTargets.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          <span className="text-[10px] font-mono text-muted-foreground uppercase">
                            Affected:
                          </span>
                          {rec.affectedTargets.map((target, tidx) => (
                            <Badge
                              key={tidx}
                              variant="outline"
                              className="text-[10px] font-mono px-1.5 py-0"
                            >
                              {target}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 7: Audit Limitations & Warnings                               */}
        {/* ================================================================= */}
        <TabsContent value="limitations" className="space-y-4 mt-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2 font-mono">
                <Info className="h-4 w-4 text-blue-500" />
                Explicit Analysis Limitations &amp; Boundary Warnings
              </CardTitle>
              <CardDescription className="text-xs">
                In strict accordance with AI ChangeGuard safety integrity rules, all unresolved
                boundaries, unverified dynamic paths, and incomplete AST constructs are explicitly
                disclosed. Absence of evidence is not proof of safety.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 font-mono text-xs">
              {report.limitations.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  No boundary limitations were recorded for this analysis run.
                </p>
              ) : (
                <ul className="space-y-2 text-muted-foreground">
                  {report.limitations.map((lim, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-primary font-bold shrink-0">•</span>
                      <span className="leading-relaxed">{lim}</span>
                    </li>
                  ))}
                </ul>
              )}

              {report.warnings && report.warnings.length > 0 && (
                <div className="space-y-2 border-t pt-3">
                  <h4 className="font-semibold text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" />
                    Engine Warnings ({report.warnings.length})
                  </h4>
                  <ul className="space-y-1.5 text-muted-foreground text-[11px]">
                    {report.warnings.map((warn, widx) => (
                      <li key={widx} className="flex items-start gap-2">
                        <span className="text-amber-500 font-bold shrink-0">•</span>
                        <span>{warn}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ========================================================================= */
/* Export Default Page Component with Suspense Boundary                      */
/* ========================================================================= */

export default function RiskAnalysisPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex flex-col items-center justify-center p-16 space-y-3 font-mono">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-xs text-muted-foreground">Loading Risk Analysis...</p>
        </div>
      }
    >
      <RiskAnalysisContent />
    </React.Suspense>
  );
}
