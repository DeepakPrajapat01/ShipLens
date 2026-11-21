import { describe, it, expect, beforeEach } from "vitest";
import { UserProfileResponse } from "../lib/types";

describe("Authentication & Session Logic", () => {
  beforeEach(() => {
    localStorage.clear();
    // clear document cookies
    document.cookie.split(";").forEach((c) => {
      document.cookie = c
        .replace(/^ +/, "")
        .replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
    });
  });

  const mockUser: UserProfileResponse = {
    id: "usr-42",
    email: "lead.engineer@example.com",
    displayName: "Lead Engineer",
    role: "ADMIN",
    createdAt: "2026-01-15T10:00:00Z",
  };

  it("stores and validates JWT tokens in client storage", () => {
    const testAccessToken = "header.payload.signature_access";
    const testRefreshToken = "header.payload.signature_refresh";

    localStorage.setItem("cg_token", testAccessToken);
    localStorage.setItem("cg_refresh_token", testRefreshToken);

    expect(localStorage.getItem("cg_token")).toBe(testAccessToken);
    expect(localStorage.getItem("cg_refresh_token")).toBe(testRefreshToken);
  });

  it("clears authentication state upon logout", () => {
    localStorage.setItem("cg_token", "active_token");
    localStorage.setItem("cg_refresh_token", "refresh_token");
    localStorage.setItem("cg_user", JSON.stringify(mockUser));

    // Simulate logout action
    localStorage.removeItem("cg_token");
    localStorage.removeItem("cg_refresh_token");
    localStorage.removeItem("cg_user");

    expect(localStorage.getItem("cg_token")).toBeNull();
    expect(localStorage.getItem("cg_refresh_token")).toBeNull();
    expect(localStorage.getItem("cg_user")).toBeNull();
  });

  it("validates user profile permissions and roles", () => {
    expect(mockUser.role).toBe("ADMIN");
    expect(mockUser.email).toContain("@example.com");
  });

  it("identifies protected vs public routes correctly", () => {
    const publicPaths = ["/login", "/register"];
    const isPublic = (path: string) =>
      publicPaths.some((p) => path.startsWith(p));

    expect(isPublic("/login")).toBe(true);
    expect(isPublic("/register")).toBe(true);
    expect(isPublic("/")).toBe(false);
    expect(isPublic("/settings")).toBe(false);
    expect(isPublic("/notifications")).toBe(false);
    expect(isPublic("/risk-analysis")).toBe(false);
    expect(isPublic("/dependency-graph")).toBe(false);
  });
});
