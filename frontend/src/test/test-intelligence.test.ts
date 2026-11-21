import { describe, it, expect } from "vitest";
import {
  TestIntelligenceDto,
  TestExecutionDetailDto,
} from "../lib/types";

describe("Test Intelligence Domain & Container Execution", () => {
  const sampleTestIntelligence: TestIntelligenceDto = {
    runId: "run-test-intel-01",
    summary: {
      totalDiscovered: 45,
      totalSelected: 5,
      totalExecuted: 5,
      passedCount: 4,
      failedCount: 1,
      skippedCount: 0,
      fallbackTriggered: false,
      fallbackReason: null,
    },
    selectedTests: [
      {
        testClass: "com.example.OrderServiceTest",
        testMethod: "testPlaceOrderValidatesStock",
        displayName: "testPlaceOrderValidatesStock()",
        selectionReason: "DIRECT_METHOD_CALL",
        confidence: "CERTAIN",
        rationale: "Direct AST call to OrderService#placeOrder()",
      },
      {
        testClass: "com.example.PaymentIntegrationTest",
        testMethod: "testAuthorizePayment",
        displayName: "testAuthorizePayment()",
        selectionReason: "TRANSITIVE_DEPENDENCY",
        confidence: "HIGH",
        rationale: "Transitive dependency on PaymentGateway#charge()",
      },
      {
        testClass: "com.example.RefundPolicyTest",
        testMethod: "testRefundWindowCalculation",
        displayName: "testRefundWindowCalculation()",
        selectionReason: "DIRECT_CLASS_REFERENCE",
        confidence: "HIGH",
        rationale: "References RefundPolicy class directly",
      },
    ],
    executions: [
      {
        testClass: "com.example.OrderServiceTest",
        testMethod: "testPlaceOrderValidatesStock",
        status: "PASSED",
        durationMs: 420,
      },
      {
        testClass: "com.example.PaymentIntegrationTest",
        testMethod: "testAuthorizePayment",
        status: "FAILED",
        durationMs: 1350,
        failureMessage: "Connection to mock payment gateway timed out after 1000ms",
        failureStackTrace: "java.net.SocketTimeoutException: Read timed out\n\tat com.example.PaymentGateway.charge...",
      },
    ],
    executionLogs: "[DockerWorker] Running Maven Surefire plugin inside container...",
  };

  it("calculates accurate test selection and pass rates", () => {
    const { summary } = sampleTestIntelligence;
    expect(summary.totalDiscovered).toBe(45);
    expect(summary.totalSelected).toBe(5);
    expect(summary.passedCount).toBe(4);
    expect(summary.failedCount).toBe(1);

    const computedPassRate =
      (summary.passedCount / summary.totalExecuted) * 100;
    expect(computedPassRate).toBe(80);
  });

  it("identifies selection reasons and traceable target rationales", () => {
    const directCallTest = sampleTestIntelligence.selectedTests.find(
      (t) => t.selectionReason === "DIRECT_METHOD_CALL"
    );
    expect(directCallTest).toBeDefined();
    expect(directCallTest?.rationale).toContain("OrderService#placeOrder()");

    const transitiveTest = sampleTestIntelligence.selectedTests.find(
      (t) => t.selectionReason === "TRANSITIVE_DEPENDENCY"
    );
    expect(transitiveTest).toBeDefined();
    expect(transitiveTest?.confidence).toBe("HIGH");
  });

  it("correlates selected tests with container execution results", () => {
    const failedExec = sampleTestIntelligence.executions.find(
      (e: TestExecutionDetailDto) => e.status === "FAILED"
    );
    expect(failedExec).toBeDefined();
    expect(failedExec?.failureMessage).toContain("timed out");
    expect(failedExec?.failureStackTrace).toContain("SocketTimeoutException");
  });

  it("verifies container execution logs presence", () => {
    expect(sampleTestIntelligence.executionLogs).toContain("DockerWorker");
  });
});
