import * as React from "react";
import { Layers } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const PIPELINE_STAGES = [
  "Path Validation",
  "Repo Inspection",
  "Git Diff",
  "AST Parsing",
  "Dependency Graph",
  "Impact Traversal",
  "REST API Impact",
  "DB Migration Impact",
  "Test Intelligence",
  "Docker Execution",
  "Risk Assessment",
  "Report Generation",
];

export function PipelineBlueprint() {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              Deterministic 12-Stage Analysis Engine
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              Every code change executes through this isolated pipeline. Results contain zero fabricated findings.
            </CardDescription>
          </div>
          <Badge variant="outline" className="font-mono text-[10px] w-fit">
            PIPELINE ORCHESTRATION
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {PIPELINE_STAGES.map((stage, idx) => (
            <div
              key={stage}
              className="flex items-center gap-2 rounded-md border bg-muted/30 p-2 text-xs font-mono"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                {idx + 1}
              </span>
              <span className="truncate text-muted-foreground">{stage}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

