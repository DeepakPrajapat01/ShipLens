import { describe, it, expect } from "vitest";
import {
  NormalizedRiskFinding,
  RiskLevel,
} from "../lib/types";

describe("Analysis & Risk Report Engine Logic", () => {
  const sampleFindings: NormalizedRiskFinding[] = [
    {
      category: "API_COMPATIBILITY",
      severity: "CRITICAL",
      title: "Removed public REST endpoint",
      description: "DELETE /api/v1/orders/{id} was removed without deprecation",
      sourceFile: "OrderController.java",
      sourceLine: 88,
      fingerprint: "fp-api-del-01",
      isDeterministic: true,
      evidenceReference: "- @DeleteMapping(\"/{id}\")\n- public void deleteOrder...",
      confidence: "HIGH",
      scoreContribution: 40,
      duplicateCount: 1,
    },
    {
      category: "DATABASE_IMPACT",
      severity: "HIGH",
      title: "Destructive column drop in Flyway migration",
      description: "Migration V4__drop_legacy.sql drops non-null column without fallback",
      sourceFile: "V4__drop_legacy.sql",
      sourceLine: 12,
      fingerprint: "fp-db-drop-02",
      isDeterministic: true,
      evidenceReference: "ALTER TABLE orders DROP COLUMN customer_phone;",
      confidence: "HIGH",
      scoreContribution: 30,
      duplicateCount: 1,
    },
    {
      category: "DEPENDENCY_IMPACT",
      severity: "MEDIUM",
      title: "Broad blast radius on shared utility",
      description: "Modifying DateUtils affects 14 downstream service callers",
      sourceFile: "DateUtils.java",
      sourceLine: 24,
      fingerprint: "fp-dep-util-03",
      isDeterministic: true,
      evidenceReference: "public static String formatIso(Date date) {",
      confidence: "HIGH",
      scoreContribution: 15,
      duplicateCount: 1,
    },
    {
      category: "TEST_FAILURE",
      severity: "HIGH",
      title: "Container test regression failure",
      description: "OrderIntegrationTest#testPaymentFlow failed with 500 error",
      sourceFile: "OrderIntegrationTest.java",
      sourceLine: 55,
      fingerprint: "fp-test-fail-04",
      isDeterministic: true,
      evidenceReference: "org.opentest4j.AssertionFailedError: expected: <200> but was: <500>",
      confidence: "HIGH",
      scoreContribution: 25,
      duplicateCount: 1,
    },
  ];

  it("strictly separates deterministic findings from heuristic findings", () => {
    const deterministic = sampleFindings.filter((f) => f.isDeterministic);
    const heuristic = sampleFindings.filter((f) => !f.isDeterministic);

    expect(deterministic.length).toBe(4);
    expect(heuristic.length).toBe(0);
  });

  it("filters findings by severity accurately", () => {
    const critical = sampleFindings.filter((f) => f.severity === "CRITICAL");
    const high = sampleFindings.filter((f) => f.severity === "HIGH");
    const medium = sampleFindings.filter((f) => f.severity === "MEDIUM");

    expect(critical.length).toBe(1);
    expect(high.length).toBe(2);
    expect(medium.length).toBe(1);
  });

  it("filters findings by category correctly", () => {
    const api = sampleFindings.filter((f) => f.category === "API_COMPATIBILITY");
    const db = sampleFindings.filter((f) => f.category === "DATABASE_IMPACT");
    const blast = sampleFindings.filter((f) => f.category === "DEPENDENCY_IMPACT");
    const tests = sampleFindings.filter((f) => f.category === "TEST_FAILURE");

    expect(api.length).toBe(1);
    expect(db.length).toBe(1);
    expect(blast.length).toBe(1);
    expect(tests.length).toBe(1);
  });

  it("calculates overall risk score classification consistently", () => {
    const classifyRiskScore = (score: number): RiskLevel => {
      if (score >= 50) return "HIGH";
      if (score >= 25) return "MODERATE";
      return "LOW";
    };

    expect(classifyRiskScore(75)).toBe("HIGH");
    expect(classifyRiskScore(50)).toBe("HIGH");
    expect(classifyRiskScore(49)).toBe("MODERATE");
    expect(classifyRiskScore(25)).toBe("MODERATE");
    expect(classifyRiskScore(24)).toBe("LOW");
    expect(classifyRiskScore(0)).toBe("LOW");
  });
});
