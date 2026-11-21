import { UserProfileResponse } from "./types";

const ACCESS_TOKEN_KEY = "cg_access_token";
const REFRESH_TOKEN_KEY = "cg_refresh_token";
const USER_KEY = "cg_user";

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function getCookie(name: string): string | null {
  if (!isBrowser()) return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function setCookie(name: string, value: string, maxAgeSeconds: number): void {
  if (!isBrowser()) return;
  const isSecure = window.location.protocol === "https:";
  const secureFlag = isSecure ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax${secureFlag}`;
}

function deleteCookie(name: string): void {
  if (!isBrowser()) return;
  document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
}

export function setStoredAuth(data: {
  accessToken: string;
  refreshToken: string;
  user?: UserProfileResponse;
}): void {
  if (!isBrowser()) return;

  try {
    localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken);
    if (data.user) {
      localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    }
  } catch {
    // localStorage might fail in restricted iframe / storage disabled
  }

  // 15 minutes for access token, 7 days for refresh token
  setCookie(ACCESS_TOKEN_KEY, data.accessToken, 15 * 60);
  setCookie(REFRESH_TOKEN_KEY, data.refreshToken, 7 * 24 * 60 * 60);
}

export function getStoredAccessToken(): string | null {
  if (!isBrowser()) return null;
  try {
    const fromStorage = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (fromStorage) return fromStorage;
  } catch {
    // ignore
  }
  return getCookie(ACCESS_TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  if (!isBrowser()) return null;
  try {
    const fromStorage = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (fromStorage) return fromStorage;
  } catch {
    // ignore
  }
  return getCookie(REFRESH_TOKEN_KEY);
}

export function getStoredUser(): UserProfileResponse | null {
  if (!isBrowser()) return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (raw) return JSON.parse(raw) as UserProfileResponse;
  } catch {
    // ignore
  }
  return null;
}

export function clearStoredAuth(): void {
  if (!isBrowser()) return;
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    // Also remove legacy keys if any
    localStorage.removeItem("changeguard_access_token");
    localStorage.removeItem("access_token");
  } catch {
    // ignore
  }
  deleteCookie(ACCESS_TOKEN_KEY);
  deleteCookie(REFRESH_TOKEN_KEY);
}

