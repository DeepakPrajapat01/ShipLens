import { Edge, Node } from "@xyflow/react";
import {
  DependencyGraphDto,
  GraphEdgeDto,
  GraphNodeDto,
  SourceRange,
} from "../types";

export type NodeImpactStatus =
  | "CHANGED"
  | "DIRECT_IMPACT"
  | "TRANSITIVE_IMPACT"
  | "UNRESOLVED"
  | "UNCHANGED";

export interface CustomNodeData extends Record<string, unknown> {
  id: string;
  simpleName: string;
  qualifiedName: string;
  kind: string;
  parentTypeId?: string | null;
  sourceRange?: SourceRange | null;
  metadata?: Record<string, unknown> | null;
  impactStatus: NodeImpactStatus;
  incomingCount: number;
  outgoingCount: number;
  isSelected?: boolean;
}

export type DependencyFlowNode = Node<CustomNodeData, "dependencyNode">;

/**
 * Calculates impact statuses for all nodes:
 * 1. CHANGED: Nodes explicitly marked changed in metadata or matching changed symbols.
 * 2. DIRECT_IMPACT: Immediate 1-hop callers or dependencies of CHANGED nodes.
 * 3. TRANSITIVE_IMPACT: Multi-hop callers or dependencies of CHANGED nodes.
 * 4. UNRESOLVED: Nodes involved in unresolved invocations or edges.
 * 5. UNCHANGED: Remaining nodes.
 */
export function computeNodeImpactMap(
  nodes: GraphNodeDto[],
  edges: GraphEdgeDto[],
  unresolvedCallerIds: Set<string>
): Map<string, NodeImpactStatus> {
  const impactMap = new Map<string, NodeImpactStatus>();

  // Reverse adjacency (callers: target -> sources) and forward adjacency (callees: source -> targets)
  const incomingMap = new Map<string, Set<string>>();
  const outgoingMap = new Map<string, Set<string>>();

  nodes.forEach((n) => {
    incomingMap.set(n.id, new Set());
    outgoingMap.set(n.id, new Set());
  });

  edges.forEach((e) => {
    incomingMap.get(e.targetNodeId)?.add(e.sourceNodeId);
    outgoingMap.get(e.sourceNodeId)?.add(e.targetNodeId);
  });

  // Identify initially changed nodes
  const changedNodes = new Set<string>();
  nodes.forEach((n) => {
    const meta = n.metadata;
    const isChanged =
      meta?.isChanged === true ||
      meta?.status === "CHANGED" ||
      meta?.diffStatus === "MODIFIED" ||
      meta?.diffStatus === "ADDED";
    if (isChanged) {
      changedNodes.add(n.id);
      impactMap.set(n.id, "CHANGED");
    }
  });

  // Direct callers (1-hop)
  const directImpacted = new Set<string>();
  changedNodes.forEach((changedId) => {
    const callers = incomingMap.get(changedId);
    if (callers) {
      callers.forEach((callerId) => {
        if (!changedNodes.has(callerId)) {
          directImpacted.add(callerId);
          impactMap.set(callerId, "DIRECT_IMPACT");
        }
      });
    }
  });

  // Transitive callers (2+ hops)
  const transitiveImpacted = new Set<string>();
  const queue: Array<{ id: string; depth: number }> = [];
  directImpacted.forEach((id) => queue.push({ id, depth: 1 }));

  const visited = new Set<string>();
  changedNodes.forEach((id) => visited.add(id));
  directImpacted.forEach((id) => visited.add(id));
  while (queue.length > 0) {
    const item = queue.shift()!;
    if (item.depth < 10) {
      const callers = incomingMap.get(item.id);
      if (callers) {
        callers.forEach((callerId) => {
          if (!visited.has(callerId)) {
            visited.add(callerId);
            transitiveImpacted.add(callerId);
            impactMap.set(callerId, "TRANSITIVE_IMPACT");
            queue.push({ id: callerId, depth: item.depth + 1 });
          }
        });
      }
    }
  }

  // Unresolved callers
  unresolvedCallerIds.forEach((uid) => {
    if (!impactMap.has(uid) || impactMap.get(uid) === "UNCHANGED") {
      impactMap.set(uid, "UNRESOLVED");
    }
  });

  // Default the rest to UNCHANGED
  nodes.forEach((n) => {
    if (!impactMap.has(n.id)) {
      impactMap.set(n.id, "UNCHANGED");
    }
  });

  return impactMap;
}

/**
 * Arranges nodes in a hierarchical layout based on node kind and dependency rank.
 */
export function layoutGraphNodes(
  nodes: GraphNodeDto[],
  edges: GraphEdgeDto[],
  impactMap: Map<string, NodeImpactStatus>
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();

  // Group nodes by parentTypeId or kind
  const typeNodes = nodes.filter((n) => n.kind === "TYPE");
  const memberNodes = nodes.filter((n) => n.kind !== "TYPE");

  // Map typeId -> member nodes
  const membersByType = new Map<string, GraphNodeDto[]>();
  const standaloneMembers: GraphNodeDto[] = [];

  memberNodes.forEach((m) => {
    if (m.parentTypeId) {
      if (!membersByType.has(m.parentTypeId)) {
        membersByType.set(m.parentTypeId, []);
      }
      membersByType.get(m.parentTypeId)!.push(m);
    } else {
      standaloneMembers.push(m);
    }
  });

  // Layout parameters
  const NODE_WIDTH = 260;
  const NODE_HEIGHT = 100;
  const HORIZONTAL_GAP = 80;
  const VERTICAL_GAP = 60;
  const CLUSTER_GAP = 120;

  let currentX = 50;

  // Lay out each Type node as a cluster header with its methods/fields underneath
  if (typeNodes.length > 0) {
    typeNodes.forEach((typeNode) => {
      let clusterY = 50;
      positions.set(typeNode.id, { x: currentX, y: clusterY });
      clusterY += NODE_HEIGHT + VERTICAL_GAP;

      const members = membersByType.get(typeNode.id) || [];
      // Sort members: CHANGED first, then DIRECT_IMPACT, then others
      members.sort((a, b) => {
        const order: Record<NodeImpactStatus, number> = {
          CHANGED: 0,
          DIRECT_IMPACT: 1,
          TRANSITIVE_IMPACT: 2,
          UNRESOLVED: 3,
          UNCHANGED: 4,
        };
        const statusA = impactMap.get(a.id) || "UNCHANGED";
        const statusB = impactMap.get(b.id) || "UNCHANGED";
        return order[statusA] - order[statusB];
      });

      members.forEach((member) => {
        positions.set(member.id, { x: currentX, y: clusterY });
        clusterY += NODE_HEIGHT + 24;
      });

      currentX += NODE_WIDTH + CLUSTER_GAP;
    });
  }

  // Lay out any standalone members
  if (standaloneMembers.length > 0) {
    let colY = 50;
    standaloneMembers.forEach((m, idx) => {
      positions.set(m.id, { x: currentX, y: colY });
      colY += NODE_HEIGHT + 24;
      if ((idx + 1) % 6 === 0) {
        currentX += NODE_WIDTH + HORIZONTAL_GAP;
        colY = 50;
      }
    });
  }

  // Fallback for empty positions
  nodes.forEach((n, idx) => {
    if (!positions.has(n.id)) {
      const col = idx % 5;
      const row = Math.floor(idx / 5);
      positions.set(n.id, {
        x: 50 + col * (NODE_WIDTH + HORIZONTAL_GAP),
        y: 50 + row * (NODE_HEIGHT + VERTICAL_GAP),
      });
    }
  });

  return positions;
}

/**
 * Converts DependencyGraphDto into React Flow Nodes and Edges with distinct visual states
 * and strictly unique edge IDs.
 */
export function transformDtoToReactFlow(
  dto: DependencyGraphDto,
  selectedNodeId?: string | null
): {
  nodes: DependencyFlowNode[];
  edges: Edge[];
} {
  const unresolvedCallers = new Set(
    (dto.unresolvedInvocations || []).map((u) => u.callerNodeId)
  );

  const impactMap = computeNodeImpactMap(
    dto.nodes,
    dto.edges,
    unresolvedCallers
  );
  const positions = layoutGraphNodes(dto.nodes, dto.edges, impactMap);

  // Degree count
  const incomingCounts = new Map<string, number>();
  const outgoingCounts = new Map<string, number>();
  dto.edges.forEach((e) => {
    incomingCounts.set(e.targetNodeId, (incomingCounts.get(e.targetNodeId) || 0) + 1);
    outgoingCounts.set(e.sourceNodeId, (outgoingCounts.get(e.sourceNodeId) || 0) + 1);
  });

  const nodes: DependencyFlowNode[] = dto.nodes.map((node) => {
    const pos = positions.get(node.id) || { x: 0, y: 0 };
    const impactStatus = impactMap.get(node.id) || "UNCHANGED";
    const isSelected = selectedNodeId === node.id;

    return {
      id: node.id,
      type: "dependencyNode",
      position: pos,
      data: {
        id: node.id,
        simpleName: node.simpleName || node.qualifiedName || node.id,
        qualifiedName: node.qualifiedName || node.id,
        kind: node.kind,
        parentTypeId: node.parentTypeId,
        sourceRange: node.sourceRange,
        metadata: node.metadata,
        impactStatus,
        incomingCount: incomingCounts.get(node.id) || 0,
        outgoingCount: outgoingCounts.get(node.id) || 0,
        isSelected,
      },
    };
  });

  // Unique edge creation
  const edgeCountMap = new Map<string, number>();
  const edges: Edge[] = [];

  dto.edges.forEach((edge) => {
    // Make key unique even if same source & target share multiple relationship types
    const baseKey = `${edge.sourceNodeId}__${edge.targetNodeId}__${edge.type}`;
    const seq = (edgeCountMap.get(baseKey) || 0) + 1;
    edgeCountMap.set(baseKey, seq);
    const edgeId = `edge__${baseKey}__${seq}`;

    const isUnresolved = edge.resolutionStatus === "UNRESOLVED";
    const isHeuristic = edge.resolutionStatus === "HEURISTIC";

    let strokeColor = "#64748b"; // slate-500
    let strokeDasharray: string | undefined;

    switch (edge.type) {
      case "CALLS":
        strokeColor = isUnresolved ? "#a855f7" : "#3b82f6"; // purple or blue
        if (isUnresolved) strokeDasharray = "5,5";
        break;
      case "EXTENDS":
      case "IMPLEMENTS":
        strokeColor = "#10b981"; // emerald
        strokeDasharray = "6,4";
        break;
      case "CONSTRUCTS":
      case "REFERENCES_TYPE":
        strokeColor = "#f59e0b"; // amber
        strokeDasharray = "3,3";
        break;
      default:
        strokeColor = isHeuristic ? "#94a3b8" : "#64748b";
        break;
    }

    edges.push({
      id: edgeId,
      source: edge.sourceNodeId,
      target: edge.targetNodeId,
      type: "smoothstep",
      animated: isUnresolved || edge.type === "CALLS",
      label: edge.type,
      labelStyle: {
        fontSize: 10,
        fontWeight: 600,
        fill: strokeColor,
      },
      labelBgStyle: {
        fill: "hsl(var(--card))",
        fillOpacity: 0.9,
      },
      labelBgPadding: [4, 2],
      labelBgBorderRadius: 4,
      style: {
        stroke: strokeColor,
        strokeWidth: isUnresolved ? 1.5 : 2,
        strokeDasharray,
      },
    });
  });

  return { nodes, edges };
}
