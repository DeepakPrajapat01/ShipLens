# AI ChangeGuard — Interactive Dependency Graph Explorer

## Overview

The **Interactive Dependency Graph Explorer** provides visual code intelligence for Java and Spring Boot pull requests. Powered by static AST symbol extraction (`JavaParser`) and reverse call graph traversal, it models method-level and class-level call hierarchies, blast radius propagation, and dynamic framework dispatch boundaries directly in the ChangeGuard frontend.

---

## Route & Navigation

- **Path:** `/dependency-graph?runId={runId}`
- **Directory Fallback:** When accessed without `runId` (`/dependency-graph`), displays an interactive directory of all completed and historical analysis runs with risk levels, scores, and one-click navigation to explore their graphs.
- **Cross-page Navigation Links:**
  - **Risk Reports (`/risk-analysis?runId={runId}`):** Directly accessible from the header and from the "Code Impact & Blast Radius" tab.
  - **Analysis Progress (`/analysis/[id]`):** Footer contains a dedicated "Dependency Graph" button linking directly to the run's graph canvas.
  - **Platform Sidebar:** Direct navigation item under the "Pipeline" section.

---

## Backend API Contract & Data Sources

The graph explorer integrates with verified Spring Boot backend endpoints:

| Endpoint | Method | Response Contract | Description |
|---|---|---|---|
| `/api/v1/analysis/{runId}/graph` | `GET` | `DependencyGraphDto` | Complete AST dependency graph containing nodes, edges, summary report, and unresolved invocations. Supports `?changedOnly=true` query param. |
| `/api/v1/analysis/{runId}` | `GET` | `AnalysisRun` | Analysis run metadata (repository, commit revisions, overall score, risk level). |
| `/api/v1/analysis` | `GET` | `List<AnalysisRunSummary>` | Historical runs listing for the directory fallback view. |

### DTO Structure

```typescript
export interface DependencyGraphDto {
  runId: string;
  nodes: GraphNodeDto[];
  edges: GraphEdgeDto[];
  summary: GraphReport;
  unresolvedInvocations: UnresolvedInvocationDto[];
}

export interface GraphNodeDto {
  id: string;
  kind: "TYPE" | "METHOD" | "CONSTRUCTOR" | "FIELD" | string;
  qualifiedName: string;
  simpleName: string;
  parentTypeId?: string | null;
  sourceRange?: SourceRange | null;
  metadata?: Record<string, unknown> | null;
}

export interface GraphEdgeDto {
  sourceNodeId: string;
  targetNodeId: string;
  type: "CALLS" | "EXTENDS" | "IMPLEMENTS" | "CONSTRUCTS" | "REFERENCES_TYPE" | string;
  resolutionStatus: "RESOLVED" | "HEURISTIC" | "UNRESOLVED" | string;
  evidence?: string | null;
  callSite?: SourceRange | null;
}
```

---

## Key Features & Visual Representations

### 1. Interactive Graph Canvas
- Implemented with `@xyflow/react` (React Flow v12).
- Full interactive controls: Zoom, Pan, Fit-to-View, Minimap, and Background grid.
- Dynamic hierarchical layout: Groups member methods and fields under their parent Type cluster, ordered by impact severity.

### 2. Node Visual States & Impact Hierarchy
Every AST node is categorized into a distinct visual state based on AST diffs and caller traversals:

| State | Visual Style | Criteria |
|---|---|---|
| **CHANGED** | Red border / background, Flame icon, `CHANGED` badge | Symbol modified, added, or deleted in the PR diff. |
| **DIRECT IMPACT** | Orange border / background, Alert-triangle icon, `DIRECT IMPACT` badge | Immediate 1-hop caller or direct dependency of a changed symbol. |
| **TRANSITIVE IMPACT** | Amber border, Alert-circle icon, `TRANSITIVE` badge | Multi-hop reverse caller affected via call hierarchy traversal. |
| **UNRESOLVED** | Purple dashed border, Help-circle icon, `UNRESOLVED` badge | Target or caller in reflection / dynamic invocation. |
| **UNCHANGED** | Slate border, File-code icon, `UNCHANGED` badge | Static symbol outside the modified blast radius. |

### 3. Edge Visualizations
- **CALLS (Resolved):** Solid blue line with animated direction arrow indicating method invocation.
- **CALLS (Unresolved):** Purple dashed line indicating missing classpath or reflection invocation.
- **EXTENDS / IMPLEMENTS:** Dashed emerald line indicating inheritance and interface contract fulfillment.
- **CONSTRUCTS / REFERENCES_TYPE:** Dotted amber line indicating instantiation or type reference.
- **Edge ID Uniqueness:** Edge IDs are constructed as `edge__{source}__{target}__{type}__{seq}` to prevent collisions when multiple relationship types connect the same pair of nodes.

### 4. Node Details Drawer
Clicking any node opens a right-side inspection drawer:
- **Symbol Identifier & Qualified Name:** Full package, class, and method signature with one-click copy.
- **Source Code Location:** Line and column numbers (`L{line}:{col}`).
- **Parent Type Link:** Instant navigation to enclosing class/interface.
- **AST Attributes:** Return type, abstract modifier, constructor flag.
- **Incoming Dependencies (Callers):** Interactive list of callers; clicking any caller selects and focuses it in the graph.
- **Outgoing Dependencies (Callees):** Interactive list of invoked symbols with relationship type badges.
- **Unresolved Calls:** Lists unresolved framework or dynamic calls originating from this symbol.

### 5. Filters & Search
- **Search Bar:** Real-time search matching simple names, fully qualified names, and node IDs.
- **Kind Filter:** Filter by `TYPE`, `METHOD`, `CONSTRUCTOR`, or `FIELD`.
- **Impact Level Filter:** Filter by `CHANGED`, `DIRECT_IMPACT`, `TRANSITIVE_IMPACT`, `UNRESOLVED`, or `UNCHANGED`.
- **Changed Subgraph Scope Toggle:** Queries backend with `changedOnly=true` to focus purely on the diff and 1-hop boundary.
- **Reset Filters:** Instant restoration of complete view.

### 6. Graph Analysis Insights Banner
- Aggregated metrics: Total nodes (types vs methods), total edges (resolved count), changed count, direct and transitive blast radius counts, circular dependencies count.
- **Unresolved Invocations Drawer:** Dedicated table detailing caller ID, target method, target scope, and resolution failure reason.

---

## Performance Considerations

- **Memoized Layout:** Node layout and edge transformations are computed using `useMemo` and recalculate only when the raw DTO changes.
- **Virtual DOM Efficiency:** React Flow renders nodes with `React.memo` to avoid re-rendering untouched nodes during zoom, pan, or selection.
- **Non-blocking Subgraph Filtering:** Subgraph filtering operates on memoized node ID sets to maintain 60 FPS canvas interactions.

---

## Verification & Build Results

- **TypeScript Typecheck:**
  ```
  npm run typecheck
  > tsc --noEmit
  Exit code: 0 (0 errors)
  ```
- **ESLint:**
  ```
  npm run lint
  > next lint
  ✔ No ESLint warnings or errors
  Exit code: 0
  ```
- **Production Build:**
  ```
  npm run build
  > next build
  ✓ Compiled successfully
  ✓ Generating static pages (14/14)
  Route: /dependency-graph (69.9 kB, 177 kB First Load JS)
  Exit code: 0
  ```

---

## Missing Backend Dependencies & Known Limitations

1. **Static AST Approximation:** Call graph edges are derived from JavaParser AST analysis without full runtime profiling. Reflection, dynamic proxy invocations, and Spring Cloud messaging dispatch are flagged as unresolved.
2. **Cluster Positioning:** Very large enterprise repositories with >1,000 methods may experience wide canvas dimensions; using the "Filter Changed Scope" toggle or the Kind filter is recommended for optimal inspection.

