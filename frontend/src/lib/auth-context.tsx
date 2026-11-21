"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  UserProfileResponse,
} from "./types";
import {
  getCurrentUser,
  login as apiLogin,
  logout as apiLogout,
  onUnauthorized,
  refreshTokens,
  register as apiRegister,
} from "./api";
import {
  clearStoredAuth,
  getStoredAccessToken,
  getStoredRefreshToken,
  getStoredUser,
  setStoredAuth,
} from "./auth-storage";

interface AuthContextValue {
  user: UserProfileResponse | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (request: LoginRequest) => Promise<AuthResponse>;
  register: (request: RegisterRequest) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<UserProfileResponse | null>;
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = React.useState<UserProfileResponse | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  // Initial session restoration on mount
  React.useEffect(() => {
    let mounted = true;

    async function initAuth() {
      const accessToken = getStoredAccessToken();
      const cachedUser = getStoredUser();

      if (cachedUser && mounted) {
        setUser(cachedUser);
      }

      if (accessToken) {
        try {
          const profile = await getCurrentUser();
          if (mounted) {
            setUser(profile);
            const refreshToken = getStoredRefreshToken();
            if (refreshToken) {
              setStoredAuth({
                accessToken,
                refreshToken,
                user: profile,
              });
            }
          }
        } catch (err: unknown) {
          // Token expired or invalid, attempt refresh
          const refreshToken = getStoredRefreshToken();
          if (refreshToken) {
            try {
              const refreshed = await refreshTokens(refreshToken);
              if (mounted) {
                setUser(refreshed.user);
              }
            } catch {
              if (mounted) {
                clearStoredAuth();
                setUser(null);
              }
            }
          } else {
            if (mounted) {
              clearStoredAuth();
              setUser(null);
            }
          }
        }
      } else {
        if (mounted) {
          clearStoredAuth();
          setUser(null);
        }
      }

      if (mounted) {
        setIsLoading(false);
      }
    }

    initAuth();

    // Subscribe to unrecoverable 401 events from the API client
    const unsubscribe = onUnauthorized(() => {
      if (mounted) {
        clearStoredAuth();
        setUser(null);
        router.push("/login");
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [router]);

  const handleLogin = async (request: LoginRequest): Promise<AuthResponse> => {
    const res = await apiLogin(request);
    setUser(res.user);
    return res;
  };

  const handleRegister = async (request: RegisterRequest): Promise<AuthResponse> => {
    const res = await apiRegister(request);
    setUser(res.user);
    return res;
  };

  const handleLogout = async (): Promise<void> => {
    try {
      await apiLogout();
    } finally {
      setUser(null);
      router.push("/login");
    }
  };

  const refreshProfile = async (): Promise<UserProfileResponse | null> => {
    try {
      const profile = await getCurrentUser();
      setUser(profile);
      return profile;
    } catch {
      return null;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login: handleLogin,
        register: handleRegister,
        logout: handleLogout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

