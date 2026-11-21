import { describe, it, expect } from "vitest";
import { transformDtoToReactFlow } from "../lib/utils/graph";
import { DependencyGraphDto } from "../lib/types";
import {
  getStoredAppPreferences,
  saveAppPreferences,
  DEFAULT_APP_PREFS,
} from "../lib/notification-storage";

describe("Dependency Graph Transformation & Preferences", () => {
  const sampleGraphDto: DependencyGraphDto = {
    runId: "run-test-123",
    nodes: [
      {
        id: "com.example.OrderService#placeOrder()",
        simpleName: "placeOrder()",
        qualifiedName: "com.example.OrderService.placeOrder",
        kind: "METHOD",
        metadata: { isChanged: true, status: "CHANGED" },
      },
      {
        id: "com.example.OrderController#submitOrder()",
        simpleName: "submitOrder()",
        qualifiedName: "com.example.OrderController.submitOrder",
        kind: "METHOD",
        metadata: {},
      },
      {
        id: "com.example.PaymentGateway#charge()",
        simpleName: "charge()",
        qualifiedName: "com.example.PaymentGateway.charge",
        kind: "METHOD",
        metadata: {},
      },
    ],
    edges: [
      {
        sourceNodeId: "com.example.OrderController#submitOrder()",
        targetNodeId: "com.example.OrderService#placeOrder()",
        type: "CALLS",
        resolutionStatus: "RESOLVED",
      },
      {
        sourceNodeId: "com.example.OrderService#placeOrder()",
        targetNodeId: "com.example.PaymentGateway#charge()",
        type: "CALLS",
        resolutionStatus: "RESOLVED",
      },
    ],
    summary: {
      totalNodes: 3,
      totalTypeNodes: 0,
      totalMethodNodes: 3,
      totalEdges: 2,
      resolvedCallEdges: 2,
      unresolvedInvocationsCount: 0,
      cyclesDetected: 0,
      limitations: ["Reflection invocations excluded"],
    },
    unresolvedInvocations: [],
  };

  it("transforms DependencyGraphDto into React Flow nodes and edges", () => {
    const { nodes, edges } = transformDtoToReactFlow(sampleGraphDto, null);

    expect(nodes.length).toBe(3);
    expect(edges.length).toBe(2);

    const changedNode = nodes.find(
      (n) => n.id === "com.example.OrderService#placeOrder()"
    );
    expect(changedNode).toBeDefined();
    expect(changedNode?.data.impactStatus).toBe("CHANGED");

    const directImpactNode = nodes.find(
      (n) => n.id === "com.example.OrderController#submitOrder()"
    );
    expect(directImpactNode).toBeDefined();
    expect(directImpactNode?.data.impactStatus).toBe("DIRECT_IMPACT");
  });

  it("generates deterministic unique edge IDs without collisions", () => {
    const { edges } = transformDtoToReactFlow(sampleGraphDto, null);
    const edgeIds = new Set(edges.map((e) => e.id));
    expect(edgeIds.size).toBe(edges.length);
    expect(edges[0].id).toContain("edge__");
  });

  it("sets isSelected true when node is selected", () => {
    const selectedId = "com.example.OrderService#placeOrder()";
    const { nodes } = transformDtoToReactFlow(sampleGraphDto, selectedId);

    const targetNode = nodes.find((n) => n.id === selectedId);
    expect(targetNode?.data.isSelected).toBe(true);

    const otherNode = nodes.find(
      (n) => n.id === "com.example.OrderController#submitOrder()"
    );
    expect(otherNode?.data.isSelected).toBe(false);
  });

  it("persists and reads changed-subgraph default preference", () => {
    localStorage.clear();
    expect(getStoredAppPreferences().graphChangedOnlyDefault).toBe(false);

    saveAppPreferences({
      ...DEFAULT_APP_PREFS,
      graphChangedOnlyDefault: true,
    });

    expect(getStoredAppPreferences().graphChangedOnlyDefault).toBe(true);
  });
});
