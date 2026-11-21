"use client";

import * as React from "react";
import { Handle, Position, NodeProps } from "@xyflow/react";
import {
  AlertCircle,
  AlertTriangle,
  Code2,
  FileCode,
  Flame,
  HelpCircle,
  Layers,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { CustomNodeData, NodeImpactStatus } from "@/lib/utils/graph";

function getStatusBadge(status: NodeImpactStatus) {
  switch (status) {
    case "CHANGED":
      return (
        <Badge
          variant="destructive"
          className="text-[9px] font-mono font-bold px-1 py-0 h-4 gap-1 bg-rose-600"
        >
          <Flame className="h-2.5 w-2.5" />
          CHANGED
        </Badge>
      );
    case "DIRECT_IMPACT":
      return (
        <Badge
          variant="risk-high"
          className="text-[9px] font-mono font-bold px-1 py-0 h-4 gap-1 bg-amber-600 text-white"
        >
          <AlertTriangle className="h-2.5 w-2.5" />
          DIRECT IMPACT
        </Badge>
      );
    case "TRANSITIVE_IMPACT":
      return (
        <Badge
          variant="risk-moderate"
          className="text-[9px] font-mono font-bold px-1 py-0 h-4 gap-1 bg-amber-500/80 text-white"
        >
          <AlertCircle className="h-2.5 w-2.5" />
          TRANSITIVE
        </Badge>
      );
    case "UNRESOLVED":
      return (
        <Badge
          variant="outline"
          className="text-[9px] font-mono font-bold px-1 py-0 h-4 gap-1 border-purple-500 text-purple-400 bg-purple-500/10"
        >
          <HelpCircle className="h-2.5 w-2.5" />
          UNRESOLVED
        </Badge>
      );
    default:
      return (
        <Badge
          variant="outline"
          className="text-[9px] font-mono text-muted-foreground px-1 py-0 h-4"
        >
          UNCHANGED
        </Badge>
      );
  }
}

function getKindIcon(kind: string) {
  switch (kind) {
    case "TYPE":
      return <Layers className="h-3.5 w-3.5 text-blue-400 shrink-0" />;
    case "METHOD":
      return <Code2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />;
    case "CONSTRUCTOR":
      return <Wrench className="h-3.5 w-3.5 text-amber-400 shrink-0" />;
    default:
      return <FileCode className="h-3.5 w-3.5 text-slate-400 shrink-0" />;
  }
}

function getStatusBorderClass(status: NodeImpactStatus, isSelected?: boolean) {
  if (isSelected) {
    return "ring-2 ring-primary border-primary shadow-lg shadow-primary/20";
  }
  switch (status) {
    case "CHANGED":
      return "border-rose-500 bg-rose-500/5 hover:border-rose-400";
    case "DIRECT_IMPACT":
      return "border-amber-500 bg-amber-500/5 hover:border-amber-400";
    case "TRANSITIVE_IMPACT":
      return "border-amber-500/60 bg-amber-500/5 hover:border-amber-400";
    case "UNRESOLVED":
      return "border-purple-500/80 border-dashed bg-purple-500/5 hover:border-purple-400";
    default:
      return "border-border hover:border-foreground/40 bg-card";
  }
}

export function DependencyNodeComponent({ data, selected }: NodeProps) {
  const nodeData = data as unknown as CustomNodeData;
  const isSelected = selected || nodeData.isSelected;

  return (
    <div
      className={cn(
        "rounded-md border p-2.5 text-xs w-[250px] shadow-sm transition-all duration-150 cursor-pointer select-none",
        getStatusBorderClass(nodeData.impactStatus, isSelected)
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="w-2.5 h-2.5 !bg-primary border-2 border-background"
      />

      {/* Top Header: Kind & Impact Status Badge */}
      <div className="flex items-center justify-between gap-1 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {getKindIcon(nodeData.kind)}
          <span className="text-[10px] font-mono font-semibold text-muted-foreground uppercase tracking-wider">
            {nodeData.kind}
          </span>
        </div>
        {getStatusBadge(nodeData.impactStatus)}
      </div>

      {/* Node Main Title */}
      <div className="font-semibold text-xs text-foreground truncate font-mono" title={nodeData.simpleName}>
        {nodeData.simpleName}
      </div>

      {/* Qualified / Enclosing Scope */}
      <div
        className="text-[10px] text-muted-foreground truncate font-mono mt-0.5"
        title={nodeData.qualifiedName}
      >
        {nodeData.qualifiedName}
      </div>

      {/* Footer Info: Line numbers & Degree counts */}
      <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground border-t border-border/50 pt-1.5 mt-2">
        <span>
          {nodeData.sourceRange
            ? `L${nodeData.sourceRange.begin.line}:${nodeData.sourceRange.begin.column}`
            : "AST Node"}
        </span>
        <span className="text-[9px] text-muted-foreground">
          in:{nodeData.incomingCount} | out:{nodeData.outgoingCount}
        </span>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        className="w-2.5 h-2.5 !bg-primary border-2 border-background"
      />
    </div>
  );
}

export const DependencyNode = React.memo(DependencyNodeComponent);

