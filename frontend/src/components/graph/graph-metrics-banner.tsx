"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FileCode,
  HelpCircle,
  Layers,
  RefreshCw,
  Repeat,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { GraphReport, UnresolvedInvocationDto } from "@/lib/types";

interface GraphMetricsBannerProps {
  summary?: GraphReport | null;
  unresolvedInvocations: UnresolvedInvocationDto[];
  directImpactCount: number;
  transitiveImpactCount: number;
  changedCount: number;
  onSelectNode?: (nodeId: string) => void;
}

export function GraphMetricsBanner({
  summary,
  unresolvedInvocations,
  directImpactCount,
  transitiveImpactCount,
  changedCount,
  onSelectNode,
}: GraphMetricsBannerProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [showUnresolvedTable, setShowUnresolvedTable] = React.useState(false);

  const totalNodes = summary?.totalNodes ?? 0;
  const totalEdges = summary?.totalEdges ?? 0;
  const totalTypes = summary?.totalTypeNodes ?? 0;
  const totalMethods = summary?.totalMethodNodes ?? 0;
  const resolvedEdges = summary?.resolvedCallEdges ?? 0;
  const unresolvedCount =
    summary?.unresolvedInvocationsCount ?? unresolvedInvocations.length;
  const cyclesCount = summary?.cyclesDetected ?? 0;

  return (
    <div className="w-full bg-card border rounded-lg shadow-sm font-mono text-xs">
      {/* Top Banner Bar */}
      <div className="p-3 flex flex-wrap items-center justify-between gap-3">
        {/* Quick Metric Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-muted/40 border">
            <Layers className="h-3.5 w-3.5 text-blue-500" />
            <span className="text-muted-foreground">Nodes:</span>
            <span className="font-bold text-foreground">{totalNodes}</span>
            <span className="text-[10px] text-muted-foreground">
              ({totalTypes} types, {totalMethods} methods)
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-muted/40 border">
            <FileCode className="h-3.5 w-3.5 text-emerald-500" />
            <span className="text-muted-foreground">Edges:</span>
            <span className="font-bold text-foreground">{totalEdges}</span>
            <span className="text-[10px] text-muted-foreground">
              ({resolvedEdges} resolved)
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-500/10 border border-rose-500/20 text-rose-400">
            <span className="font-bold">{changedCount}</span>
            <span className="text-[10px]">Changed</span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <span className="font-bold">{directImpactCount}</span>
            <span className="text-[10px]">Direct</span>
            <span className="text-muted-foreground">|</span>
            <span className="font-bold">{transitiveImpactCount}</span>
            <span className="text-[10px]">Transitive</span>
          </div>

          {cyclesCount > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-500/15 border border-rose-500/30 text-rose-400">
              <Repeat className="h-3.5 w-3.5" />
              <span>{cyclesCount} Cycles</span>
            </div>
          )}

          {unresolvedCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-purple-400 border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 gap-1.5 text-xs font-mono"
              onClick={() => setShowUnresolvedTable((v) => !v)}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>{unresolvedCount} Unresolved</span>
            </Button>
          )}
        </div>

        {/* Toggle Details Chevron */}
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1"
          onClick={() => setIsOpen((v) => !v)}
        >
          <span>Analysis Insights</span>
          {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </Button>
      </div>

      {/* Expanded Details Drawer */}
      {isOpen && (
        <div className="border-t p-4 bg-muted/10 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3 rounded border bg-card space-y-1">
              <div className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                <FileCode className="h-4 w-4 text-primary" />
                AST Call Graph Coverage
              </div>
              <p className="text-[11px] text-muted-foreground font-sans">
                Constructed deterministically using JavaParser symbol solver across modified methods
                and class hierarchies. Resolved calls link exact caller and callee AST definitions.
              </p>
            </div>

            <div className="p-3 rounded border bg-card space-y-1">
              <div className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Blast Radius Traversal
              </div>
              <p className="text-[11px] text-muted-foreground font-sans">
                Bounded depth-first traversal of reverse caller edges identifying all potential
                upstream consumers affected by modified code elements.
              </p>
            </div>

            <div className="p-3 rounded border bg-card space-y-1">
              <div className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 text-purple-500" />
                Engine Limitations & Boundary Disclosures
              </div>
              <p className="text-[11px] text-muted-foreground font-sans">
                {summary?.limitations && summary.limitations.length > 0
                  ? summary.limitations.join(" ")
                  : "Dynamic RPCs, reflection, and external framework dispatch boundaries that cannot be statically resolved are audited separately."}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Unresolved Invocations Table */}
      {showUnresolvedTable && unresolvedInvocations.length > 0 && (
        <div className="border-t p-4 bg-purple-500/5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-purple-400" />
              <span className="font-semibold text-foreground text-xs">
                Unresolved Dynamic Invocations ({unresolvedInvocations.length})
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 text-[10px] text-muted-foreground hover:text-foreground"
              onClick={() => setShowUnresolvedTable(false)}
            >
              Hide
            </Button>
          </div>

          <div className="rounded border overflow-x-auto max-h-56">
            <table className="w-full text-[11px] text-left">
              <thead className="bg-muted/50 border-b text-[10px] uppercase text-muted-foreground font-semibold">
                <tr>
                  <th className="p-2">Caller Node ID</th>
                  <th className="p-2">Target Scope</th>
                  <th className="p-2">Target Method</th>
                  <th className="p-2">Unresolved Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 font-mono">
                {unresolvedInvocations.map((u, idx) => (
                  <tr key={idx} className="hover:bg-muted/30">
                    <td className="p-2 font-semibold">
                      {onSelectNode ? (
                        <button
                          type="button"
                          className="text-primary hover:underline"
                          onClick={() => onSelectNode(u.callerNodeId)}
                        >
                          {u.callerNodeId}
                        </button>
                      ) : (
                        u.callerNodeId
                      )}
                    </td>
                    <td className="p-2 text-muted-foreground">{u.targetScope || "this"}</td>
                    <td className="p-2 text-purple-400 font-semibold">{u.targetMethodName}</td>
                    <td className="p-2 text-muted-foreground text-[10px] font-sans">
                      {u.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

