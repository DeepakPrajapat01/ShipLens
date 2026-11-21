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
  ChevronRight,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  FileCode,
  Filter,
  Flame,
  FlaskConical,
  HelpCircle,
  Layers,
  Loader2,
  Maximize2,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Timer,
  X,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ApiClientError,
  getAnalysisRun,
  getTestIntelligence,
  listAnalysisRuns,
} from "@/lib/api";
import {
  AnalysisRun,
  AnalysisRunSummary,
  RiskLevel,
  SelectedTestDto,
  TestExecutionDetailDto,
  TestIntelligenceDto,
} from "@/lib/types";

/* ========================================================================= */
/* Helper Formatters & Badge Functions                                       */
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
          INDETERMINATE
        </Badge>
      );
  }
}

function confidenceBadge(conf: string) {
  const normalized = (conf || "").toUpperCase();
  switch (normalized) {
    case "HIGH":
    case "CONFIRMED":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/50 text-emerald-400 bg-emerald-500/10">
          HIGH CONFIDENCE
        </Badge>
      );
    case "MEDIUM":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-blue-500/50 text-blue-400 bg-blue-500/10">
          MEDIUM
        </Badge>
      );
    case "LOW":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-slate-500/50 text-slate-400 bg-slate-500/10">
          LOW
        </Badge>
      );
    case "FALLBACK":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-purple-500/50 text-purple-400 bg-purple-500/10">
          CONSERVATIVE FALLBACK
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10px] font-mono">
          {conf || "UNKNOWN"}
        </Badge>
      );
  }
}

function reasonBadge(reasonType: string) {
  const norm = (reasonType || "").toUpperCase();
  switch (norm) {
    case "DIRECT_METHOD_CALL":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-rose-500/40 text-rose-400 bg-rose-500/10">
          DIRECT CALL
        </Badge>
      );
    case "TRANSITIVE_DEPENDENCY":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-amber-500/40 text-amber-400 bg-amber-500/10">
          TRANSITIVE CALLER
        </Badge>
      );
    case "DIRECT_CLASS_REFERENCE":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-blue-500/40 text-blue-400 bg-blue-500/10">
          CLASS REFERENCE
        </Badge>
      );
    case "INHERITANCE_HIERARCHY":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/40 text-emerald-400 bg-emerald-500/10">
          INHERITANCE
        </Badge>
      );
    case "CHANGED_TEST_FILE":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-indigo-500/40 text-indigo-400 bg-indigo-500/10">
          TEST MODIFIED
        </Badge>
      );
    case "BUILD_CONFIGURATION_CHANGED":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-purple-500/40 text-purple-400 bg-purple-500/10">
          POM / BUILD CHANGE
        </Badge>
      );
    case "FALLBACK_INCOMPLETE_GRAPH":
    case "FALLBACK_ZERO_MATCHES":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-purple-500/40 text-purple-400 bg-purple-500/10">
          FALLBACK SELECTION
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10px] font-mono">
          {reasonType}
        </Badge>
      );
  }
}

function statusBadge(status: string) {
  const norm = (status || "").toUpperCase();
  switch (norm) {
    case "PASSED":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/50 text-emerald-400 bg-emerald-500/10 font-bold gap-1">
          <CheckCircle2 className="h-3 w-3" />
          PASSED
        </Badge>
      );
    case "FAILED":
      return (
        <Badge variant="destructive" className="text-[10px] font-mono font-bold gap-1 bg-rose-600">
          <XCircle className="h-3 w-3" />
          FAILED
        </Badge>
      );
    case "SKIPPED":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-amber-500/50 text-amber-400 bg-amber-500/10 gap-1">
          <AlertCircle className="h-3 w-3" />
          SKIPPED
        </Badge>
      );
    case "RUNNING":
      return (
        <Badge variant="outline" className="text-[10px] font-mono border-primary/50 text-primary bg-primary/10 gap-1 animate-pulse">
          <Loader2 className="h-3 w-3 animate-spin" />
          RUNNING
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10px] font-mono text-muted-foreground">
          NOT EXECUTED
        </Badge>
      );
  }
}

/* ========================================================================= */
/* Test Intelligence Content Component                                       */
/* ========================================================================= */

function TestIntelligenceContent() {
  const searchParams = useSearchParams();
  const runId = searchParams.get("runId");

  const [testIntel, setTestIntel] = React.useState<TestIntelligenceDto | null>(null);
  const [runDetails, setRunDetails] = React.useState<AnalysisRun | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Available runs for directory fallback
  const [availableRuns, setAvailableRuns] = React.useState<AnalysisRunSummary[]>([]);
  const [isLoadingRuns, setIsLoadingRuns] = React.useState(false);

  // Search & Filters state
  const [searchQuery, setSearchQuery] = React.useState("");
  const [filterReason, setFilterReason] = React.useState("ALL");
  const [filterConfidence, setFilterConfidence] = React.useState("ALL");
  const [filterStatus, setFilterStatus] = React.useState("ALL");

  // Expanded rows state
  const [expandedTests, setExpandedTests] = React.useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [copiedLogs, setCopiedLogs] = React.useState(false);

  const loadData = React.useCallback(async (targetRunId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const intel = await getTestIntelligence(targetRunId);
      setTestIntel(intel);

      // Best effort fetch of run details for commit / repo metadata
      try {
        const run = await getAnalysisRun(targetRunId);
        setRunDetails(run);
      } catch {
        // Non-blocking
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        if (err.status === 404) {
          setError(
            `Analysis run "${targetRunId}" was not found or has expired. Please select an existing run.`
          );
        } else {
          setError(err.message || "Failed to load test intelligence.");
        }
      } else {
        setError(err instanceof Error ? err.message : "Failed to load test intelligence.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadRunsDirectory = React.useCallback(async () => {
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
      loadData(runId);
    } else {
      setIsLoading(false);
      loadRunsDirectory();
    }
  }, [runId, loadData, loadRunsDirectory]);

  // Map executions by class#method key for quick lookup
  const executionMap = React.useMemo(() => {
    const map = new Map<string, TestExecutionDetailDto>();
    if (testIntel?.executions) {
      testIntel.executions.forEach((e) => {
        const key = `${e.testClass}#${e.testMethod}`;
        map.set(key, e);
      });
    }
    return map;
  }, [testIntel]);

  // Combined selected tests with their execution details
  const combinedTests = React.useMemo(() => {
    if (!testIntel?.selectedTests) return [];
    return testIntel.selectedTests.map((t) => {
      const key = `${t.testClass}#${t.testMethod}`;
      const exec = executionMap.get(key);

      // Derive execution status: if an execution record exists, use its status;
      // otherwise, if the test summary shows passed executions and zero failures, mark PASSED;
      // or NOT_EXECUTED if executions were not attempted.
      let execStatus = "NOT_EXECUTED";
      if (exec) {
        execStatus = exec.status;
      } else if (testIntel.summary.totalExecuted > 0 && testIntel.summary.failedCount === 0) {
        execStatus = "PASSED";
      }

      return {
        ...t,
        executionStatus: execStatus,
        executionDetail: exec,
      };
    });
  }, [testIntel, executionMap]);

  // Filtered tests list
  const filteredTests = React.useMemo(() => {
    return combinedTests.filter((t) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesClass = t.testClass.toLowerCase().includes(q);
        const matchesMethod = (t.testMethod || "").toLowerCase().includes(q);
        const matchesName = (t.displayName || "").toLowerCase().includes(q);
        const matchesRationale = (t.rationale || "").toLowerCase().includes(q);
        if (!matchesClass && !matchesMethod && !matchesName && !matchesRationale) {
          return false;
        }
      }
      if (filterReason !== "ALL" && t.selectionReason !== filterReason) {
        return false;
      }
      if (filterConfidence !== "ALL" && t.confidence !== filterConfidence) {
        return false;
      }
      if (filterStatus !== "ALL" && t.executionStatus !== filterStatus) {
        return false;
      }
      return true;
    });
  }, [combinedTests, searchQuery, filterReason, filterConfidence, filterStatus]);

  const toggleTestExpand = (key: string) => {
    setExpandedTests((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCopyLogs = () => {
    if (!testIntel?.executionLogs) return;
    navigator.clipboard.writeText(testIntel.executionLogs);
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 2000);
  };

  /* ======================================================================= */
  /* Render: Directory view when runId is missing                            */
  /* ======================================================================= */
  if (!runId) {
    return (
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Test Intelligence Explorer</h1>
            <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
              JUNIT 5 SELECTION & ISOLATION
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Explore AST-driven JUnit 5 test selection, candidate execution rationales, and isolated
            Docker container test verification outcomes.
          </p>
        </div>

        {isLoadingRuns ? (
          <div className="flex flex-col items-center justify-center p-12 text-muted-foreground font-mono">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-xs mt-3">Loading analysis runs...</p>
          </div>
        ) : availableRuns.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center space-y-4">
              <FlaskConical className="h-10 w-10 text-muted-foreground mx-auto" />
              <div>
                <h3 className="font-semibold text-base">No Analysis Runs Available</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                  Run a change analysis from a pull request to trigger AST test candidate selection
                  and isolated containerized execution.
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
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm truncate font-mono">
                        {r.repositoryPath}
                      </span>
                      {riskLevelBadge(r.riskLevel)}
                    </div>
                    <div className="text-xs font-mono text-muted-foreground flex flex-wrap items-center gap-3">
                      <span>
                        Run: <code className="text-foreground">{r.runId.substring(0, 8)}</code>
                      </span>
                      <span>•</span>
                      <span>
                        Diff:{" "}
                        <code className="text-foreground">
                          {r.baseRevision.substring(0, 7)}..{r.targetRevision.substring(0, 7)}
                        </code>
                      </span>
                      <span>•</span>
                      <span>Score: {r.overallScore}/100</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link href={`/risk-analysis?runId=${encodeURIComponent(r.runId)}`}>
                      <Button variant="outline" size="sm" className="font-mono text-xs">
                        Risk Report
                      </Button>
                    </Link>
                    <Link href={`/test-intelligence?runId=${encodeURIComponent(r.runId)}`}>
                      <Button size="sm" className="font-mono text-xs gap-1.5">
                        <FlaskConical className="h-3.5 w-3.5" />
                        Explore Tests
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
  /* Render: Main Test Intelligence Report for runId                         */
  /* ======================================================================= */
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Test Intelligence</h1>
            <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
              AST TEST SELECTION & CONTAINER RESULTS
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Traceable JUnit 5 candidate selection rationales, discovery metrics, and isolated Docker
            execution outcomes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href={`/risk-analysis?runId=${encodeURIComponent(runId)}`}>
            <Button variant="outline" size="sm" className="gap-1.5 font-mono text-xs">
              <ShieldAlert className="h-3.5 w-3.5 text-primary" />
              Risk Report
            </Button>
          </Link>
          <Link href={`/dependency-graph?runId=${encodeURIComponent(runId)}`}>
            <Button variant="outline" size="sm" className="gap-1.5 font-mono text-xs">
              <Share2 className="h-3.5 w-3.5 text-blue-500" />
              Dependency Graph
            </Button>
          </Link>
          <Link href="/test-intelligence">
            <Button variant="ghost" size="sm" className="gap-1.5 font-mono text-xs">
              <ArrowLeft className="h-3.5 w-3.5" />
              All Runs
            </Button>
          </Link>
        </div>
      </div>

      {/* Loading State */}
      {isLoading ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center p-16 space-y-3 font-mono">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-xs text-muted-foreground">
              Loading test intelligence, candidate rationales, and execution logs...
            </p>
          </CardContent>
        </Card>
      ) : error ? (
        /* Error State */
        <Card className="border-destructive/50 bg-destructive/5">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" />
              <CardTitle className="text-base">Unable to load test intelligence</CardTitle>
            </div>
            <CardDescription className="text-xs font-mono text-muted-foreground mt-1">
              {error}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => loadData(runId)}
              className="font-mono text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
            <Link href="/test-intelligence">
              <Button size="sm" variant="ghost" className="font-mono text-xs">
                Back to Runs Directory
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : testIntel ? (
        <div className="space-y-6">
          {/* Metadata Banner */}
          {runDetails && (
            <Card className="p-3 font-mono text-xs bg-muted/20">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-foreground">
                    Repository: {runDetails.repositoryPath}
                  </span>
                  <span>•</span>
                  <span>
                    Diff: <code className="text-foreground">{runDetails.baseRevision.substring(0, 7)}..{runDetails.targetRevision.substring(0, 7)}</code>
                  </span>
                  <span>•</span>
                  <span>Status: <code className="text-foreground">{runDetails.status}</code></span>
                </div>
                <div>{riskLevelBadge(runDetails.riskReport?.riskLevel)}</div>
              </div>
            </Card>
          )}

          {/* Metric Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono text-xs">
            <Card className="p-3">
              <div className="text-muted-foreground text-[10px] uppercase font-semibold">
                Discovered Tests
              </div>
              <div className="text-xl font-bold mt-1 text-foreground">
                {testIntel.summary.totalDiscovered}
              </div>
              <div className="text-[10px] text-muted-foreground">JUnit 5 test methods</div>
            </Card>

            <Card className="p-3">
              <div className="text-muted-foreground text-[10px] uppercase font-semibold">
                Selected by Diff
              </div>
              <div className="text-xl font-bold mt-1 text-foreground">
                {testIntel.summary.totalSelected}
              </div>
              <div className="text-[10px] text-muted-foreground">AST change-correlated</div>
            </Card>

            <Card className="p-3">
              <div className="text-muted-foreground text-[10px] uppercase font-semibold">
                Executed
              </div>
              <div className="text-xl font-bold mt-1 text-foreground">
                {testIntel.summary.totalExecuted}
              </div>
              <div className="text-[10px] text-muted-foreground">Isolated Docker worker</div>
            </Card>

            <Card className="p-3 border-emerald-500/20 bg-emerald-500/5">
              <div className="text-emerald-500 text-[10px] uppercase font-semibold">
                Passed Tests
              </div>
              <div className="text-xl font-bold mt-1 text-emerald-400">
                {testIntel.summary.passedCount}
              </div>
              <div className="text-[10px] text-muted-foreground">Verified clean</div>
            </Card>

            <Card
              className={
                testIntel.summary.failedCount > 0
                  ? "p-3 border-rose-500/30 bg-rose-500/5"
                  : "p-3"
              }
            >
              <div
                className={
                  testIntel.summary.failedCount > 0
                    ? "text-rose-500 text-[10px] uppercase font-semibold"
                    : "text-muted-foreground text-[10px] uppercase font-semibold"
                }
              >
                Failed Tests
              </div>
              <div
                className={
                  testIntel.summary.failedCount > 0
                    ? "text-xl font-bold mt-1 text-rose-400"
                    : "text-xl font-bold mt-1 text-foreground"
                }
              >
                {testIntel.summary.failedCount}
              </div>
              <div className="text-[10px] text-muted-foreground">Regressions detected</div>
            </Card>

            <Card className="p-3">
              <div className="text-muted-foreground text-[10px] uppercase font-semibold">
                Success Rate
              </div>
              <div className="text-xl font-bold mt-1 text-foreground">
                {testIntel.summary.totalExecuted > 0
                  ? `${Math.round(
                      (testIntel.summary.passedCount / testIntel.summary.totalExecuted) * 100
                    )}%`
                  : "—"}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {testIntel.summary.skippedCount > 0
                  ? `${testIntel.summary.skippedCount} skipped`
                  : "Pass ratio"}
              </div>
            </Card>
          </div>

          {/* Conservative Fallback Notice (if triggered) */}
          {testIntel.summary.fallbackTriggered && (
            <div className="rounded-lg border border-purple-500/30 bg-purple-500/10 p-4 space-y-1 font-mono text-xs">
              <div className="flex items-center gap-2 font-semibold text-purple-400">
                <AlertTriangle className="h-4 w-4" />
                Conservative Fallback Policy Triggered ({testIntel.summary.fallbackReason || "INSUFFICIENT_EVIDENCE"})
              </div>
              <p className="text-[11px] text-muted-foreground font-sans">
                Due to incomplete static dependency evidence, build configuration modifications, or ambiguous
                symbol resolution, AI ChangeGuard broadened test selection conservatively rather than assuming
                untested code was safe.
              </p>
            </div>
          )}

          {/* Container Isolation Boundary Disclosure */}
          <div className="rounded-lg border border-border bg-card p-3 font-mono text-xs flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Terminal className="h-4 w-4 text-primary shrink-0" />
              <span>
                Isolated Container Verification: Tests run within Docker execution workers under read-only mounts
                with memory caps. No untrusted repository code executed on host.
              </span>
            </div>
            <Badge variant="outline" className="text-[9px] uppercase shrink-0">
              Docker Sandbox
            </Badge>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search test class or method..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 h-8 text-xs font-mono w-full"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Filter by Selection Reason */}
              <select
                value={filterReason}
                onChange={(e) => setFilterReason(e.target.value)}
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="ALL">All Selection Reasons</option>
                <option value="DIRECT_METHOD_CALL">Direct Method Call</option>
                <option value="TRANSITIVE_DEPENDENCY">Transitive Dependency</option>
                <option value="DIRECT_CLASS_REFERENCE">Class Reference</option>
                <option value="INHERITANCE_HIERARCHY">Inheritance Hierarchy</option>
                <option value="CHANGED_TEST_FILE">Changed Test File</option>
                <option value="BUILD_CONFIGURATION_CHANGED">Build Config Change</option>
                <option value="FALLBACK_INCOMPLETE_GRAPH">Fallback: Incomplete Graph</option>
                <option value="FALLBACK_ZERO_MATCHES">Fallback: Zero Matches</option>
              </select>

              {/* Filter by Confidence */}
              <select
                value={filterConfidence}
                onChange={(e) => setFilterConfidence(e.target.value)}
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="ALL">All Confidence Levels</option>
                <option value="HIGH">High / Confirmed</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
                <option value="FALLBACK">Fallback</option>
              </select>

              {/* Filter by Status */}
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="ALL">All Execution Statuses</option>
                <option value="PASSED">Passed</option>
                <option value="FAILED">Failed</option>
                <option value="SKIPPED">Skipped</option>
                <option value="NOT_EXECUTED">Not Executed</option>
              </select>

              {(searchQuery || filterReason !== "ALL" || filterConfidence !== "ALL" || filterStatus !== "ALL") && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setFilterReason("ALL");
                    setFilterConfidence("ALL");
                    setFilterStatus("ALL");
                  }}
                  className="h-8 text-xs font-mono text-muted-foreground hover:text-foreground"
                >
                  Reset Filters
                </Button>
              )}
            </div>

            <div className="text-xs font-mono text-muted-foreground">
              Showing {filteredTests.length} of {combinedTests.length} selected tests
            </div>
          </div>

          {/* Selected Tests Table / Cards */}
          <Card>
            <CardHeader className="p-4 border-b">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileCode className="h-4 w-4 text-primary" />
                  <CardTitle className="text-sm font-mono font-semibold">
                    AST Selected Candidate Tests ({combinedTests.length})
                  </CardTitle>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0 font-mono text-xs">
              {filteredTests.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground space-y-2">
                  <FileCode className="h-8 w-8 mx-auto text-muted-foreground/60" />
                  <p className="text-xs">No selected tests match the current search or filters.</p>
                </div>
              ) : (
                <div className="divide-y divide-border/60">
                  {filteredTests.map((t, idx) => {
                    const testKey = `${t.testClass}#${t.testMethod || t.displayName}`;
                    const isExpanded = expandedTests[testKey] ?? false;
                    const exec = t.executionDetail;

                    return (
                      <div key={idx} className="p-3 hover:bg-muted/10 transition-colors space-y-2">
                        {/* Main Summary Row */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground text-xs truncate">
                                {t.testClass}
                              </span>
                              {statusBadge(t.executionStatus)}
                              {reasonBadge(t.selectionReason)}
                              {confidenceBadge(t.confidence)}
                            </div>
                            <div className="text-muted-foreground text-[11px] truncate">
                              method: <span className="text-foreground">{t.testMethod || t.displayName}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {exec?.durationMs !== undefined && (
                              <span className="text-[11px] text-muted-foreground font-mono flex items-center gap-1">
                                <Timer className="h-3 w-3" />
                                {exec.durationMs}ms
                              </span>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs font-mono gap-1 text-muted-foreground hover:text-foreground"
                              onClick={() => toggleTestExpand(testKey)}
                            >
                              <span>{isExpanded ? "Hide Details" : "Details"}</span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </div>
                        </div>

                        {/* Rationale Sentence */}
                        {t.rationale && (
                          <div className="text-[11px] text-muted-foreground font-sans pl-1 border-l-2 border-primary/40">
                            {t.rationale}
                          </div>
                        )}

                        {/* Expanded Drawer / Details Panel */}
                        {isExpanded && (
                          <div className="mt-3 pt-3 border-t border-border/50 space-y-3 bg-muted/20 p-3 rounded-md">
                            {/* Copyable Test Identifier */}
                            <div className="flex items-center justify-between gap-2 p-2 rounded bg-card border">
                              <div className="truncate text-[11px]">
                                <span className="text-muted-foreground">Target: </span>
                                <span className="text-foreground font-semibold">{testKey}</span>
                              </div>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 shrink-0"
                                onClick={() => handleCopy(testKey, testKey)}
                              >
                                {copiedKey === testKey ? (
                                  <Check className="h-3 w-3 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </Button>
                            </div>

                            {/* Failure Details (if failed) */}
                            {exec?.failureMessage && (
                              <div className="space-y-1.5 border border-rose-500/30 bg-rose-500/10 p-2.5 rounded">
                                <div className="text-[11px] font-semibold text-rose-400 flex items-center gap-1.5">
                                  <XCircle className="h-3.5 w-3.5" />
                                  Failure Message
                                </div>
                                <div className="text-[11px] font-mono text-rose-300 break-all">
                                  {exec.failureMessage}
                                </div>
                              </div>
                            )}

                            {/* Stack Trace (if present) */}
                            {exec?.failureStackTrace && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[10px] text-muted-foreground uppercase font-semibold">
                                  <span>Stack Trace</span>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-5 px-1.5 text-[10px]"
                                    onClick={() => handleCopy(exec.failureStackTrace!, `trace-${testKey}`)}
                                  >
                                    {copiedKey === `trace-${testKey}` ? "Copied" : "Copy Trace"}
                                  </Button>
                                </div>
                                <pre className="p-2.5 rounded bg-black/40 border text-[10px] text-muted-foreground overflow-x-auto max-h-48 whitespace-pre-wrap">
                                  {exec.failureStackTrace}
                                </pre>
                              </div>
                            )}

                            {/* Selection Attribution Evidence */}
                            <div className="space-y-1 text-[11px]">
                              <span className="text-[10px] text-muted-foreground uppercase font-semibold">
                                Selection Attribution
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="p-2 rounded bg-card border space-y-0.5">
                                  <div className="text-muted-foreground text-[10px]">Reason Type</div>
                                  <div className="font-semibold text-foreground">{t.selectionReason}</div>
                                </div>
                                <div className="p-2 rounded bg-card border space-y-0.5">
                                  <div className="text-muted-foreground text-[10px]">Confidence Level</div>
                                  <div className="font-semibold text-foreground">{t.confidence}</div>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Container Stdout/Stderr Execution Logs */}
          {testIntel.executionLogs && (
            <Card>
              <CardHeader className="p-4 border-b flex flex-row items-center justify-between space-y-0">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-primary" />
                  <CardTitle className="text-sm font-mono font-semibold">
                    Container Execution Stdout/Stderr
                  </CardTitle>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs font-mono gap-1"
                  onClick={handleCopyLogs}
                >
                  {copiedLogs ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  {copiedLogs ? "Copied" : "Copy Raw Logs"}
                </Button>
              </CardHeader>
              <CardContent className="p-3">
                <pre className="p-3 rounded-md bg-black/40 border text-[11px] font-mono text-muted-foreground overflow-x-auto max-h-80 overflow-y-auto whitespace-pre-wrap">
                  {testIntel.executionLogs}
                </pre>
              </CardContent>
            </Card>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function TestIntelligencePage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex flex-col items-center justify-center p-16 space-y-3 font-mono">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-xs text-muted-foreground">Loading Test Intelligence...</p>
        </div>
      }
    >
      <TestIntelligenceContent />
    </React.Suspense>
  );
}

