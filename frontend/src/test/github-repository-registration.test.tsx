import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockPush = vi.fn();
const mockSearchParamsGet = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => ({ get: mockSearchParamsGet }),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => <a href={href}>{children}</a>,
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: "usr-1", email: "dev@example.com", displayName: "Dev", role: "ROLE_USER" },
    isAuthenticated: true,
    isLoading: false,
  }),
}));

const mockApi = vi.hoisted(() => ({
  getGitHubConnectionStatus: vi.fn(),
  getGitHubInstallUrl: vi.fn(),
  disconnectGitHubInstallation: vi.fn(),
  verifyGitHubInstallation: vi.fn(),
  listGitHubInstallationRepositories: vi.fn(),
  selectGitHubInstallationRepositories: vi.fn(),
  listRepositories: vi.fn(),
  registerRepository: vi.fn(),
  deleteRepository: vi.fn(),
  getDashboardStats: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  ...mockApi,
  ApiClientError: class ApiClientError extends Error {
    status: number;
    code: string;
    constructor(message: string, status = 500, code = "ERROR") {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

import GitHubOnboardingPage from "../app/onboarding/github/page";
import GitHubCallbackPage from "../app/onboarding/github/callback/page";
import RepositoriesPage from "../app/repositories/page";
import type { GitHubRepositoryInfo, ManagedRepository } from "../lib/types";

const GH_REPOS: GitHubRepositoryInfo[] = [
  {
    id: 101,
    name: "Fluxora",
    fullName: "DeepakPrajapat01/Fluxora",
    defaultBranch: "main",
    privateRepo: false,
  },
  {
    id: 102,
    name: "ShipLens",
    fullName: "DeepakPrajapat01/ShipLens",
    defaultBranch: "main",
    privateRepo: true,
  },
];

const REGISTERED_FLUXORA: ManagedRepository = {
  id: "repo-101",
  name: "DeepakPrajapat01/Fluxora",
  repositoryPath: "https://github.com/DeepakPrajapat01/Fluxora",
  defaultBranch: "main",
  description: "Connected via GitHub App",
  status: "CONNECTED",
  createdAt: "2026-12-05T00:00:00Z",
  updatedAt: "2026-12-05T00:00:00Z",
  settings: null,
  lastAnalyzedAt: null,
  lastRiskLevel: null,
  lastRiskScore: null,
  ownerId: "usr-1",
};

const REGISTERED_SHIPLENS: ManagedRepository = {
  ...REGISTERED_FLUXORA,
  id: "repo-102",
  name: "DeepakPrajapat01/ShipLens",
  repositoryPath: "https://github.com/DeepakPrajapat01/ShipLens",
};

describe("GitHub Repository Registration Workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.getDashboardStats.mockResolvedValue({
      totalRepositories: 0,
      activePullRequests: 0,
      totalAnalysisRuns: 0,
      highRiskRuns: 0,
      moderateRiskRuns: 0,
      lowRiskRuns: 0,
      indeterminateRiskRuns: 0,
      averageDurationMs: 0,
      passRatePercent: 100,
      generatedAt: "2026-12-05T00:00:00Z",
    });
  });

  it("1 & 2. Connected onboarding loads authorized repos and identifies already-registered ones", async () => {
    mockApi.getGitHubConnectionStatus.mockResolvedValue({
      connected: true,
      installationId: 189453209,
      accountLogin: "DeepakPrajapat01",
      accountType: "User",
      repositorySelection: "selected",
      permittedRepositories: ["DeepakPrajapat01/Fluxora", "DeepakPrajapat01/ShipLens"],
    });
    mockApi.listGitHubInstallationRepositories.mockResolvedValue(GH_REPOS);
    mockApi.listRepositories.mockResolvedValue([REGISTERED_FLUXORA]);

    render(<GitHubOnboardingPage />);

    expect(await screen.findByText("DeepakPrajapat01/Fluxora")).toBeInTheDocument();
    expect(screen.getByText("DeepakPrajapat01/ShipLens")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 registered")).toBeInTheDocument();
    expect(screen.getByText("Registered")).toBeInTheDocument();
    expect(screen.getByText("Not Registered")).toBeInTheDocument();
    expect(
      await screen.findByText("GitHub Connected — Repositories Pending Registration")
    ).toBeInTheDocument();

    const fluxoraCheckbox = screen.getByLabelText("Select DeepakPrajapat01/Fluxora") as HTMLInputElement;
    const shipLensCheckbox = screen.getByLabelText("Select DeepakPrajapat01/ShipLens") as HTMLInputElement;
    expect(fluxoraCheckbox.disabled).toBe(true);
    expect(shipLensCheckbox.disabled).toBe(false);
    expect(shipLensCheckbox.checked).toBe(true);
  });

  it("3, 4 & 6. Selecting unregistered repos calls selectGitHubInstallationRepositories without duplicating registered repos", async () => {
    mockApi.getGitHubConnectionStatus.mockResolvedValue({
      connected: true,
      installationId: 189453209,
      accountLogin: "DeepakPrajapat01",
    });
    mockApi.listGitHubInstallationRepositories.mockResolvedValue(GH_REPOS);
    mockApi.listRepositories
      .mockResolvedValueOnce([REGISTERED_FLUXORA])
      .mockResolvedValueOnce([REGISTERED_FLUXORA, REGISTERED_SHIPLENS]);
    mockApi.selectGitHubInstallationRepositories.mockResolvedValue([REGISTERED_SHIPLENS]);

    render(<GitHubOnboardingPage />);

    const registerBtn = await screen.findByRole("button", {
      name: /Register Selected Repositories \(1\)/i,
    });
    fireEvent.click(registerBtn);

    await waitFor(() => {
      expect(mockApi.selectGitHubInstallationRepositories).toHaveBeenCalledWith([
        "DeepakPrajapat01/ShipLens",
      ]);
    });

    expect(
      await screen.findByText(/Registered 1 repository in AI ChangeGuard/i)
    ).toBeInTheDocument();
    expect(screen.getByText("2 of 2 registered")).toBeInTheDocument();
    expect(screen.getByText("GitHub App is fully operational")).toBeInTheDocument();
  });

  it("5. Failed registration displays an error message", async () => {
    mockApi.getGitHubConnectionStatus.mockResolvedValue({
      connected: true,
      installationId: 189453209,
      accountLogin: "DeepakPrajapat01",
    });
    mockApi.listGitHubInstallationRepositories.mockResolvedValue(GH_REPOS);
    mockApi.listRepositories.mockResolvedValue([]);
    mockApi.selectGitHubInstallationRepositories.mockRejectedValue(
      new Error("Backend persistence failed")
    );

    render(<GitHubOnboardingPage />);

    const registerBtn = await screen.findByRole("button", {
      name: /Register Selected Repositories \(2\)/i,
    });
    fireEvent.click(registerBtn);

    expect(await screen.findByText("Backend persistence failed")).toBeInTheDocument();
  });

  it("7. Callback page warns when repositories are not yet registered and provides Register Repositories & Continue", async () => {
    mockSearchParamsGet.mockImplementation((key: string) => {
      if (key === "installation_id") return "189453209";
      if (key === "state") return "valid-state-token";
      if (key === "setup_action") return "install";
      return null;
    });
    mockApi.verifyGitHubInstallation.mockResolvedValue({
      verified: true,
      status: "ACTIVE",
      installation: {
        connected: true,
        installationId: 189453209,
        accountLogin: "DeepakPrajapat01",
        repositorySelection: "selected",
      },
    });
    mockApi.listGitHubInstallationRepositories.mockResolvedValue(GH_REPOS);
    mockApi.listRepositories.mockResolvedValue([]);

    render(<GitHubCallbackPage />);

    expect(
      await screen.findByText(/2 authorized repositories are not yet monitored/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Register Repositories & Continue \(2\)/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Skip Registration & Go to Repositories/i })
    ).toBeInTheDocument();
  });

  it("8. Repositories page supports Import from GitHub and refreshes repository list", async () => {
    mockApi.listRepositories
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([REGISTERED_FLUXORA, REGISTERED_SHIPLENS])
      .mockResolvedValueOnce([REGISTERED_FLUXORA, REGISTERED_SHIPLENS]);
    mockApi.getGitHubConnectionStatus.mockResolvedValue({
      connected: true,
      installationId: 189453209,
      accountLogin: "DeepakPrajapat01",
    });
    mockApi.listGitHubInstallationRepositories.mockResolvedValue(GH_REPOS);
    mockApi.selectGitHubInstallationRepositories.mockResolvedValue([
      REGISTERED_FLUXORA,
      REGISTERED_SHIPLENS,
    ]);

    render(<RepositoriesPage />);

    const importButtons = await screen.findAllByRole("button", { name: /Import from GitHub/i });
    fireEvent.click(importButtons[0]);

    expect(await screen.findByText("Import Repositories from GitHub")).toBeInTheDocument();
    const registerBtn = await screen.findByRole("button", {
      name: /Register Selected Repositories \(2\)/i,
    });
    fireEvent.click(registerBtn);

    await waitFor(() => {
      expect(mockApi.selectGitHubInstallationRepositories).toHaveBeenCalledWith([
        "DeepakPrajapat01/Fluxora",
        "DeepakPrajapat01/ShipLens",
      ]);
    });
    expect(await screen.findByText(/Registered 2 repositories in AI ChangeGuard/i)).toBeInTheDocument();
  });

  it("9. Existing local repository registration dialog still works", async () => {
    const localRepo: ManagedRepository = {
      id: "repo-local-1",
      name: "orders-service",
      repositoryPath: "/repos/orders-service",
      defaultBranch: "main",
      description: "Local service",
      status: "CONNECTED",
      createdAt: "2026-12-05T00:00:00Z",
      updatedAt: "2026-12-05T00:00:00Z",
      settings: null,
      lastAnalyzedAt: null,
      lastRiskLevel: null,
      lastRiskScore: null,
      ownerId: "usr-1",
    };

    mockApi.listRepositories.mockResolvedValue([]);
    mockApi.registerRepository.mockResolvedValue(localRepo);

    render(<RepositoriesPage />);

    const openModalBtn = await screen.findByRole("button", { name: /^Register Repository$/i });
    fireEvent.click(openModalBtn);

    fireEvent.change(screen.getByLabelText(/Repository Name/i), {
      target: { value: "orders-service" },
    });
    fireEvent.change(screen.getByLabelText(/Repository Path/i), {
      target: { value: "/repos/orders-service" },
    });

    const submitButtons = screen.getAllByRole("button", { name: /^Register Repository$/i });
    const submitBtn = submitButtons.find((btn) => (btn as HTMLButtonElement).type === "submit")!;
    fireEvent.submit(submitBtn.closest("form")!);

    await waitFor(() => {
      expect(mockApi.registerRepository).toHaveBeenCalledWith({
        name: "orders-service",
        repositoryPath: "/repos/orders-service",
        defaultBranch: "main",
        description: undefined,
      });
    });

    expect(await screen.findByText("orders-service")).toBeInTheDocument();
  });
});
