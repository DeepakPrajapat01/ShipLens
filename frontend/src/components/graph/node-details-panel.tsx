"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Flame,
  HelpCircle,
  Layers,
  Wrench,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  GraphEdgeDto,
  GraphNodeDto,
  UnresolvedInvocationDto,
} from "@/lib/types";
import { CustomNodeData, NodeImpactStatus } from "@/lib/utils/graph";

interface NodeDetailsPanelProps {
  nodeData: CustomNodeData | null;
  allNodes: GraphNodeDto[];
  allEdges: GraphEdgeDto[];
  unresolvedInvocations: UnresolvedInvocationDto[];
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
}

export function NodeDetailsPanel({
  nodeData,
  allNodes,
  allEdges,
  unresolvedInvocations,
  onSelectNode,
  onClose,
}: NodeDetailsPanelProps) {
  const [copied, setCopied] = React.useState(false);

  if (!nodeData) return null;

  const nodeMap = new Map<string, GraphNodeDto>();
  allNodes.forEach((n) => nodeMap.set(n.id, n));

  // Find incoming and outgoing edges for this node
  const incomingEdges = allEdges.filter((e) => e.targetNodeId === nodeData.id);
  const outgoingEdges = allEdges.filter((e) => e.sourceNodeId === nodeData.id);

  // Find unresolved invocations originating from this node
  const nodeUnresolved = unresolvedInvocations.filter(
    (u) => u.callerNodeId === nodeData.id
  );

  const handleCopyId = () => {
    navigator.clipboard.writeText(nodeData.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Card className="w-full sm:w-96 max-w-full sm:max-w-sm border-l shadow-xl flex flex-col h-full bg-card/95 backdrop-blur z-20">
      {/* Header */}
      <CardHeader className="p-4 border-b flex flex-row items-center justify-between space-y-0 pb-3">
        <div className="space-y-1 min-w-0 pr-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono uppercase font-bold text-muted-foreground">
              {nodeData.kind} NODE
            </span>
          </div>
          <CardTitle className="text-sm font-mono truncate" title={nodeData.simpleName}>
            {nodeData.simpleName}
          </CardTitle>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>

      {/* Scrollable Content */}
      <CardContent className="p-4 space-y-4 overflow-y-auto flex-1 text-xs font-mono">
        {/* Impact Status Banner */}
        <div className="p-2.5 rounded-md border bg-muted/40 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-foreground">Impact Assessment</span>
            <Badge
              variant={
                nodeData.impactStatus === "CHANGED"
                  ? "destructive"
                  : nodeData.impactStatus === "DIRECT_IMPACT"
                  ? "risk-high"
                  : nodeData.impactStatus === "TRANSITIVE_IMPACT"
                  ? "risk-moderate"
                  : "outline"
              }
              className="text-[9px] font-mono uppercase"
            >
              {nodeData.impactStatus.replace("_", " ")}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground font-sans">
            {nodeData.impactStatus === "CHANGED" &&
              "This symbol was directly added or modified in the target revision commit diff."}
            {nodeData.impactStatus === "DIRECT_IMPACT" &&
              "Immediate 1-hop caller or direct dependency of a modified AST symbol."}
            {nodeData.impactStatus === "TRANSITIVE_IMPACT" &&
              "Multi-hop reverse caller affected via transitive call hierarchy propagation."}
            {nodeData.impactStatus === "UNRESOLVED" &&
              "Involved in dynamic invocation or external symbol that could not be resolved statically."}
            {nodeData.impactStatus === "UNCHANGED" &&
              "No modifications or direct/transitive blast radius identified for this symbol."}
          </p>
        </div>

        {/* Node Identifier */}
        <div className="space-y-1">
          <span className="text-[10px] text-muted-foreground uppercase font-semibold">
            Symbol Identifier
          </span>
          <div className="p-1.5 rounded bg-muted/30 border flex items-center justify-between gap-2">
            <span className="text-[11px] truncate select-all text-foreground" title={nodeData.id}>
              {nodeData.id}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-5 w-5 shrink-0 text-muted-foreground hover:text-foreground"
              onClick={handleCopyId}
            >
              {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            </Button>
          </div>
        </div>

        {/* Qualified Name */}
        <div className="space-y-1">
          <span className="text-[10px] text-muted-foreground uppercase font-semibold">
            Qualified Name
          </span>
          <div className="p-1.5 rounded bg-muted/30 border text-[11px] break-all text-foreground">
            {nodeData.qualifiedName}
          </div>
        </div>

        {/* Source Range & Parent */}
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="space-y-1">
            <span className="text-[10px] text-muted-foreground uppercase font-semibold">
              Source Location
            </span>
            <div className="p-1.5 rounded bg-muted/30 border">
              {nodeData.sourceRange
                ? `L${nodeData.sourceRange.begin.line}:${nodeData.sourceRange.begin.column}`
                : "Unavailable"}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-[10px] text-muted-foreground uppercase font-semibold">
              Parent Type
            </span>
            <div className="p-1.5 rounded bg-muted/30 border truncate">
              {nodeData.parentTypeId ? (
                <button
                  type="button"
                  className="text-primary hover:underline truncate w-full text-left"
                  onClick={() => onSelectNode(nodeData.parentTypeId!)}
                  title={nodeData.parentTypeId}
                >
                  {nodeMap.get(nodeData.parentTypeId)?.simpleName || nodeData.parentTypeId}
                </button>
              ) : (
                "Root Type"
              )}
            </div>
          </div>
        </div>

        {/* Metadata Attributes */}
        {nodeData.metadata && Object.keys(nodeData.metadata).length > 0 && (
          <div className="space-y-1">
            <span className="text-[10px] text-muted-foreground uppercase font-semibold">
              AST Attributes
            </span>
            <div className="p-2 rounded bg-muted/30 border space-y-1 text-[11px]">
              {Object.entries(nodeData.metadata).map(([key, val]) => (
                <div key={key} className="flex justify-between items-center gap-2">
                  <span className="text-muted-foreground">{key}:</span>
                  <span className="text-foreground font-semibold truncate max-w-[180px]">
                    {String(val)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Incoming Dependencies (Callers) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground uppercase font-semibold">
            <span className="flex items-center gap-1">
              <ArrowDownRight className="h-3 w-3 text-blue-500" />
              Incoming Dependencies ({incomingEdges.length})
            </span>
          </div>
          {incomingEdges.length === 0 ? (
            <p className="text-[11px] text-muted-foreground font-sans italic">
              No callers or references point to this symbol.
            </p>
          ) : (
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {incomingEdges.map((e, idx) => {
                const sourceNode = nodeMap.get(e.sourceNodeId);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectNode(e.sourceNodeId)}
                    className="w-full text-left p-1.5 rounded border bg-muted/20 hover:bg-muted/50 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="truncate min-w-0">
                      <div className="font-semibold text-[11px] truncate text-foreground">
                        {sourceNode?.simpleName || e.sourceNodeId}
                      </div>
                      <div className="text-[9px] text-muted-foreground truncate">
                        {sourceNode?.qualifiedName || e.sourceNodeId}
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[8px] font-mono shrink-0">
                      {e.type}
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Outgoing Dependencies (Callees) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground uppercase font-semibold">
            <span className="flex items-center gap-1">
              <ArrowUpRight className="h-3 w-3 text-emerald-500" />
              Outgoing Dependencies ({outgoingEdges.length})
            </span>
          </div>
          {outgoingEdges.length === 0 ? (
            <p className="text-[11px] text-muted-foreground font-sans italic">
              This symbol does not invoke or extend other analyzed symbols.
            </p>
          ) : (
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {outgoingEdges.map((e, idx) => {
                const targetNode = nodeMap.get(e.targetNodeId);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectNode(e.targetNodeId)}
                    className="w-full text-left p-1.5 rounded border bg-muted/20 hover:bg-muted/50 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="truncate min-w-0">
                      <div className="font-semibold text-[11px] truncate text-foreground">
                        {targetNode?.simpleName || e.targetNodeId}
                      </div>
                      <div className="text-[9px] text-muted-foreground truncate">
                        {targetNode?.qualifiedName || e.targetNodeId}
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[8px] font-mono shrink-0">
                      {e.type}
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Unresolved Invocations for this Node */}
        {nodeUnresolved.length > 0 && (
          <div className="space-y-1.5 border-t border-purple-500/30 pt-2">
            <span className="text-[10px] text-purple-400 font-semibold uppercase flex items-center gap-1">
              <HelpCircle className="h-3 w-3 text-purple-400" />
              Unresolved Calls ({nodeUnresolved.length})
            </span>
            <div className="space-y-1.5">
              {nodeUnresolved.map((u, i) => (
                <div
                  key={i}
                  className="p-1.5 rounded border border-purple-500/40 bg-purple-500/10 text-[10px]"
                >
                  <div className="font-semibold text-purple-300 truncate">
                    {u.targetScope ? `${u.targetScope}.${u.targetMethodName}` : u.targetMethodName}
                  </div>
                  <div className="text-[9px] text-muted-foreground mt-0.5">{u.reason}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

