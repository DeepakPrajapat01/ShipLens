import { describe, it, expect } from "vitest";
import { ManagedRepository, PullRequestSummaryDto } from "../lib/types";

describe("Repositories & Pull Requests Domain Logic", () => {
  const sampleRepositories: ManagedRepository[] = [
    {
      id: "repo-1",
      name: "payment-gateway",
      repositoryPath: "/srv/git/payment-gateway",
      defaultBranch: "main",
      status: "HEALTHY",
      lastRiskLevel: "LOW",
      description: "Payment processing integration",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-02-01T00:00:00Z",
      settings: null,
      lastAnalyzedAt: "2026-02-01T00:00:00Z",
      lastRiskScore: 15,
      ownerId: "user-1",
    },
    {
      id: "repo-2",
      name: "auth-service",
      repositoryPath: "/srv/git/auth-service",
      defaultBranch: "master",
      status: "ACTIVE",
      lastRiskLevel: "HIGH",
      description: "Authentication and OAuth service",
      createdAt: "2026-01-02T00:00:00Z",
      updatedAt: "2026-02-02T00:00:00Z",
      settings: null,
      lastAnalyzedAt: "2026-02-02T00:00:00Z",
      lastRiskScore: 80,
      ownerId: "user-1",
    },
    {
      id: "repo-3",
      name: "inventory-worker",
      repositoryPath: "/srv/git/inventory-worker",
      defaultBranch: "main",
      status: "PENDING",
      lastRiskLevel: "MODERATE",
      description: "Inventory processing queue",
      createdAt: "2026-01-03T00:00:00Z",
      updatedAt: "2026-02-03T00:00:00Z",
      settings: null,
      lastAnalyzedAt: null,
      lastRiskScore: null,
      ownerId: "user-1",
    },
  ];

  const samplePullRequests: PullRequestSummaryDto[] = [
    {
      id: "pr-1",
      prNumber: 42,
      repositoryId: "repo-1",
      repositoryFullName: "acme/payment-gateway",
      title: "Add Stripe webhooks handler",
      headRef: "feat/webhooks",
      headSha: "abcdef1",
      baseRef: "main",
      baseSha: "1234567",
      state: "OPEN",
      authorLogin: "alice",
      latestRunId: "run-1",
      latestRiskScore: 15,
      latestRiskLevel: "LOW",
      createdAt: "2026-02-01T10:00:00Z",
      updatedAt: "2026-02-01T12:00:00Z",
    },
    {
      id: "pr-2",
      prNumber: 43,
      repositoryId: "repo-2",
      repositoryFullName: "acme/auth-service",
      title: "Upgrade Spring Security to 6.3",
      headRef: "chore/deps",
      headSha: "fedcba2",
      baseRef: "master",
      baseSha: "7654321",
      state: "MERGED",
      authorLogin: "bob",
      latestRunId: "run-2",
      latestRiskScore: 75,
      latestRiskLevel: "HIGH",
      createdAt: "2026-02-02T11:00:00Z",
      updatedAt: "2026-02-02T14:30:00Z",
    },
    {
      id: "pr-3",
      prNumber: 44,
      repositoryId: "repo-3",
      repositoryFullName: "acme/inventory-worker",
      title: "Refactor database migrations",
      headRef: "fix/flyway",
      headSha: "1122334",
      baseRef: "main",
      baseSha: "9988776",
      state: "CLOSED",
      authorLogin: "carol",
      latestRunId: null,
      latestRiskScore: 35,
      latestRiskLevel: "MODERATE",
      createdAt: "2026-02-03T08:00:00Z",
      updatedAt: "2026-02-03T09:15:00Z",
    },
  ];

  it("filters repositories accurately by search term", () => {
    const filterRepos = (query: string) => {
      const q = query.toLowerCase().trim();
      return sampleRepositories.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.repositoryPath.toLowerCase().includes(q)
      );
    };

    expect(filterRepos("payment").length).toBe(1);
    expect(filterRepos("payment")[0].name).toBe("payment-gateway");

    expect(filterRepos("service").length).toBe(1);
    expect(filterRepos("service")[0].name).toBe("auth-service");

    expect(filterRepos("srv/git").length).toBe(3);
    expect(filterRepos("nonexistent").length).toBe(0);
  });

  it("filters pull requests by lifecycle state", () => {
    const filterByState = (state: string) => {
      if (state === "all") return samplePullRequests;
      return samplePullRequests.filter(
        (pr) => pr.state.toLowerCase() === state.toLowerCase()
      );
    };

    expect(filterByState("all").length).toBe(3);
    expect(filterByState("open").length).toBe(1);
    expect(filterByState("open")[0].prNumber).toBe(42);

    expect(filterByState("merged").length).toBe(1);
    expect(filterByState("merged")[0].prNumber).toBe(43);

    expect(filterByState("closed").length).toBe(1);
    expect(filterByState("closed")[0].prNumber).toBe(44);
  });

  it("calculates high risk PR alerts based on threshold", () => {
    const highRiskPRs = samplePullRequests.filter(
      (pr) => pr.latestRiskLevel === "HIGH" || (pr.latestRiskScore ?? 0) >= 50
    );
    expect(highRiskPRs.length).toBe(1);
    expect(highRiskPRs[0].title).toBe("Upgrade Spring Security to 6.3");
  });
});
