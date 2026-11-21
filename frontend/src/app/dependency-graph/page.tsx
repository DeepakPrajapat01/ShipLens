"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Background,
  Controls,
  Edge,
  MiniMap,
  Node,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Code2,
  Download,
  Eye,
  FileCode,
  Filter,
  Flame,
  HelpCircle,
  Layers,
  Loader2,
  Maximize2,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ApiClientError,
  getAnalysisGraph,
  getAnalysisRun,
  listAnalysisRuns,
} from "@/lib/api";
import {
  AnalysisRun,
  AnalysisRunSummary,
  DependencyGraphDto,
  RiskLevel,
} from "@/lib/types";
import {
  CustomNodeData,
  DependencyFlowNode,
  NodeImpactStatus,
  transformDtoToReactFlow,
} from "@/lib/utils/graph";
import { DependencyNode } from "@/components/graph/dependency-node";
import { NodeDetailsPanel } from "@/components/graph/node-details-panel";
import { GraphMetricsBanner } from "@/components/graph/graph-metrics-banner";
import { getStoredAppPreferences } from "@/lib/notification-storage";

const nodeTypes = {
  dependencyNode: DependencyNode,
};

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

/* ========================================================================= */
/* Inner Graph Canvas Controller                                             */
/* ========================================================================= */

interface GraphCanvasProps {
  graphDto: DependencyGraphDto;
  runSummary?: AnalysisRun | null;
  onRefresh: () => void;
  changedOnly: boolean;
  onToggleChangedOnly: () => void;
}

function GraphCanvas({
  graphDto,
  runSummary,
  onRefresh,
  changedOnly,
  onToggleChangedOnly,
}: GraphCanvasProps) {
  const { fitView } = useReactFlow();

  // Selected node state
  const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);

  // Filters state
  const [searchQuery, setSearchQuery] = React.useState("");
  const [filterKind, setFilterKind] = React.useState<string>("ALL");
  const [filterStatus, setFilterStatus] = React.useState<string>("ALL");
  const [showUnresolvedOnly, setShowUnresolvedOnly] = React.useState(false);

  // Transform DTO into React Flow elements
  const { nodes: rawNodes, edges: rawEdges } = React.useMemo(() => {
    return transformDtoToReactFlow(graphDto, selectedNodeId);
  }, [graphDto, selectedNodeId]);

  // Filter nodes according to search and status filters
  const filteredNodes = React.useMemo(() => {
    return rawNodes.filter((node) => {
      const data = node.data;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = data.simpleName.toLowerCase().includes(q);
        const matchesQual = data.qualifiedName.toLowerCase().includes(q);
        const matchesId = data.id.toLowerCase().includes(q);
        if (!matchesName && !matchesQual && !matchesId) return false;
      }
      if (filterKind !== "ALL" && data.kind !== filterKind) {
        return false;
      }
      if (filterStatus !== "ALL" && data.impactStatus !== filterStatus) {
        return false;
      }
      if (showUnresolvedOnly && data.impactStatus !== "UNRESOLVED") {
        return false;
      }
      return true;
    });
  }, [rawNodes, searchQuery, filterKind, filterStatus, showUnresolvedOnly]);

  const visibleNodeIds = React.useMemo(() => {
    return new Set(filteredNodes.map((n) => n.id));
  }, [filteredNodes]);

  // Keep edges that connect visible nodes
  const filteredEdges = React.useMemo(() => {
    return rawEdges.filter(
      (e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)
    );
  }, [rawEdges, visibleNodeIds]);

  const [nodes, setNodes, onNodesChange] = useNodesState(filteredNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(filteredEdges);

  // Sync state when filtered nodes/edges change
  React.useEffect(() => {
    setNodes(filteredNodes);
    setEdges(filteredEdges);
  }, [filteredNodes, filteredEdges, setNodes, setEdges]);

  // Selected node details data
  const selectedNodeData = React.useMemo(() => {
    if (!selectedNodeId) return null;
    const found = rawNodes.find((n) => n.id === selectedNodeId);
    return found ? found.data : null;
  }, [selectedNodeId, rawNodes]);

  const handleNodeClick = (_: React.MouseEvent, node: Node) => {
    setSelectedNodeId(node.id);
  };

  const handleSelectNodeById = (nodeId: string) => {
    setSelectedNodeId(nodeId);
  };

  const handleFitView = () => {
    fitView({ padding: 0.2, duration: 400 });
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setFilterKind("ALL");
    setFilterStatus("ALL");
    setShowUnresolvedOnly(false);
  };

  // Calculate impact metrics for banner
  const changedCount = React.useMemo(() => {
    return rawNodes.filter((n) => n.data.impactStatus === "CHANGED").length;
  }, [rawNodes]);

  const directImpactCount = React.useMemo(() => {
    return rawNodes.filter((n) => n.data.impactStatus === "DIRECT_IMPACT").length;
  }, [rawNodes]);

  const transitiveImpactCount = React.useMemo(() => {
    return rawNodes.filter((n) => n.data.impactStatus === "TRANSITIVE_IMPACT").length;
  }, [rawNodes]);

  return (
    <div className="space-y-4">
      {/* Top Action Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search class or method..."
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

          {/* Filter by Node Kind */}
          <select
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="ALL">All Kinds</option>
            <option value="TYPE">Classes / Types</option>
            <option value="METHOD">Methods</option>
            <option value="CONSTRUCTOR">Constructors</option>
            <option value="FIELD">Fields</option>
          </select>

          {/* Filter by Impact Status */}
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="ALL">All Impact Levels</option>
            <option value="CHANGED">Changed Only</option>
            <option value="DIRECT_IMPACT">Direct Impact (1-Hop)</option>
            <option value="TRANSITIVE_IMPACT">Transitive Impact (2+ Hops)</option>
            <option value="UNRESOLVED">Unresolved Symbols</option>
            <option value="UNCHANGED">Unchanged</option>
          </select>

          {/* Changed Only backend toggle */}
          <Button
            variant={changedOnly ? "default" : "outline"}
            size="sm"
            onClick={onToggleChangedOnly}
            className="h-8 text-xs font-mono gap-1.5"
          >
            <Flame className="h-3 w-3" />
            <span>{changedOnly ? "Changed Subgraph Active" : "Filter Changed Scope"}</span>
          </Button>

          {/* Reset Filters button */}
          {(searchQuery || filterKind !== "ALL" || filterStatus !== "ALL" || showUnresolvedOnly) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="h-8 text-xs font-mono text-muted-foreground hover:text-foreground"
            >
              Reset Filters
            </Button>
          )}
        </div>

        {/* View Controls */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleFitView}
            className="h-8 text-xs font-mono gap-1"
          >
            <Maximize2 className="h-3 w-3" />
            Fit View
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            className="h-8 text-xs font-mono gap-1"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Metrics Banner */}
      <GraphMetricsBanner
        summary={graphDto.summary}
        unresolvedInvocations={graphDto.unresolvedInvocations || []}
        changedCount={changedCount}
        directImpactCount={directImpactCount}
        transitiveImpactCount={transitiveImpactCount}
        onSelectNode={handleSelectNodeById}
      />

      {/* Main Interactive Canvas Area */}
      <div className="relative w-full h-[650px] border rounded-lg overflow-hidden bg-background/50 shadow-inner">
        {filteredNodes.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center space-y-3 z-10">
            <FileCode className="h-10 w-10 text-muted-foreground" />
            <div>
              <h3 className="font-semibold text-sm">No matching graph nodes found</h3>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                No AST nodes matched the active search or impact filters. Clear your filters to
                inspect the complete repository call hierarchy.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleResetFilters}
              className="text-xs font-mono"
            >
              Clear Filters
            </Button>
          </div>
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={handleNodeClick}
            nodeTypes={nodeTypes}
            fitView
            minZoom={0.15}
            maxZoom={2.5}
            defaultEdgeOptions={{
              type: "smoothstep",
              animated: true,
            }}
          >
            <Background gap={18} size={1} color="hsl(var(--muted-foreground) / 0.15)" />
            <Controls className="!bg-card !border !shadow-md !rounded-md" />
            <MiniMap
              nodeStrokeColor="#64748b"
              nodeColor={(n) => {
                const data = n.data as unknown as CustomNodeData;
                switch (data?.impactStatus) {
                  case "CHANGED":
                    return "#e11d48";
                  case "DIRECT_IMPACT":
                    return "#f59e0b";
                  case "TRANSITIVE_IMPACT":
                    return "#fbbf24";
                  case "UNRESOLVED":
                    return "#a855f7";
                  default:
                    return "#94a3b8";
                }
              }}
              className="!bg-card/90 !border !rounded-md"
            />
          </ReactFlow>
        )}

        {/* Selected Node Details Drawer */}
        {selectedNodeData && (
          <div className="absolute top-0 right-0 bottom-0 z-30">
            <NodeDetailsPanel
              nodeData={selectedNodeData}
              allNodes={graphDto.nodes}
              allEdges={graphDto.edges}
              unresolvedInvocations={graphDto.unresolvedInvocations || []}
              onSelectNode={handleSelectNodeById}
              onClose={() => setSelectedNodeId(null)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/* ========================================================================= */
/* Main Dependency Graph Page Component                                      */
/* ========================================================================= */

function DependencyGraphContent() {
  const searchParams = useSearchParams();
  const runId = searchParams.get("runId");

  const [graphDto, setGraphDto] = React.useState<DependencyGraphDto | null>(null);
  const [runDetails, setRunDetails] = React.useState<AnalysisRun | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [changedOnly, setChangedOnly] = React.useState(false);
  const [prefLoaded, setPrefLoaded] = React.useState(false);

  // Available runs for directory fallback view
  const [availableRuns, setAvailableRuns] = React.useState<AnalysisRunSummary[]>([]);
  const [isLoadingRuns, setIsLoadingRuns] = React.useState(false);

  // Initialize preference safely on client mount to avoid SSR hydration mismatch
  React.useEffect(() => {
    const prefs = getStoredAppPreferences();
    if (typeof prefs?.graphChangedOnlyDefault === "boolean") {
      setChangedOnly(prefs.graphChangedOnlyDefault);
    }
    setPrefLoaded(true);
  }, []);

  // Load graph data for specified runId
  const loadGraph = React.useCallback(
    async (targetRunId: string, changedFilter: boolean) => {
      setIsLoading(true);
      setError(null);
      try {
        const dto = await getAnalysisGraph(targetRunId, changedFilter);
        setGraphDto(dto);

        // Fetch run details if available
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
              `Analysis run "${targetRunId}" was not found or has expired. Please select a completed analysis run.`
            );
          } else {
            setError(err.message || "Failed to load dependency graph.");
          }
        } else {
          setError(err instanceof Error ? err.message : "Failed to load dependency graph.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Load runs directory when runId is not present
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
    if (!prefLoaded) return;

    if (runId) {
      loadGraph(runId, changedOnly);
    } else {
      setIsLoading(false);
      loadRunsDirectory();
    }
  }, [runId, changedOnly, prefLoaded, loadGraph, loadRunsDirectory]);

  /* ======================================================================= */
  /* Render: Directory view when runId is missing                            */
  /* ======================================================================= */
  if (!runId) {
    return (
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Dependency Graph Explorer</h1>
            <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
              AST IMPACT TRAVERSAL
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Select a completed code analysis run to explore its interactive Java class hierarchy,
            method-level call graphs, and blast radius propagation.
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
              <Share2 className="h-10 w-10 text-muted-foreground mx-auto" />
              <div>
                <h3 className="font-semibold text-base">No Analysis Runs Available</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                  Run an analysis on a repository pull request to construct an AST-derived
                  dependency graph and blast radius tree.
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
                    <Link href={`/dependency-graph?runId=${encodeURIComponent(r.runId)}`}>
                      <Button size="sm" className="font-mono text-xs gap-1.5">
                        <Share2 className="h-3.5 w-3.5" />
                        Explore Graph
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
  /* Render: Graph Canvas for runId                                          */
  /* ======================================================================= */
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Dependency Graph</h1>
            <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
              AST IMPACT TRAVERSAL
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Static call graph, transitive impact trees, and reverse caller blast radius for Java repositories.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/risk-analysis?runId=${encodeURIComponent(runId)}`}>
            <Button variant="outline" size="sm" className="gap-1.5 font-mono text-xs">
              <ShieldAlert className="h-3.5 w-3.5 text-primary" />
              Risk Report
            </Button>
          </Link>
          <Link href="/dependency-graph">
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
              Extracting AST call graph and computing blast radius...
            </p>
          </CardContent>
        </Card>
      ) : error ? (
        /* Error State */
        <Card className="border-destructive/50 bg-destructive/5">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" />
              <CardTitle className="text-base">Unable to load dependency graph</CardTitle>
            </div>
            <CardDescription className="text-xs font-mono text-muted-foreground mt-1">
              {error}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => loadGraph(runId, changedOnly)}
              className="font-mono text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
            <Link href="/dependency-graph">
              <Button size="sm" variant="ghost" className="font-mono text-xs">
                Back to Runs Directory
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : graphDto ? (
        /* Interactive React Flow Canvas wrapped in Provider */
        <ReactFlowProvider>
          <GraphCanvas
            graphDto={graphDto}
            runSummary={runDetails}
            onRefresh={() => loadGraph(runId, changedOnly)}
            changedOnly={changedOnly}
            onToggleChangedOnly={() => setChangedOnly((v) => !v)}
          />
        </ReactFlowProvider>
      ) : null}
    </div>
  );
}

export default function DependencyGraphPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex flex-col items-center justify-center p-16 space-y-3 font-mono">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-xs text-muted-foreground">Loading Dependency Graph...</p>
        </div>
      }
    >
      <DependencyGraphContent />
    </React.Suspense>
  );
}
