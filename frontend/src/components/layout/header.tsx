"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  Moon,
  Sun,
  Github,
  Search,
  CheckCircle2,
  Bell,
  User,
  ChevronRight,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import { NotificationDropdown } from "@/components/layout/notification-dropdown";

interface HeaderProps {
  onToggleSidebar?: () => void;
  isSidebarOpen?: boolean;
}

const ROUTE_TITLES: Record<string, { title: string; section: string }> = {
  "/": { title: "Overview", section: "Platform" },
  "/repositories": { title: "Repositories", section: "Platform" },
  "/pull-requests": { title: "Pull Requests", section: "Platform" },
  "/risk-analysis": { title: "Analysis History", section: "Pipeline" },
  "/dependency-graph": { title: "Dependency Graph", section: "Pipeline" },
  "/test-intelligence": { title: "Test Intelligence", section: "Pipeline" },
  "/notifications": { title: "Notifications", section: "Workspace" },
  "/settings": { title: "Settings", section: "Configuration" },
};

export function Header({ onToggleSidebar, isSidebarOpen }: HeaderProps) {
  const [isDark, setIsDark] = React.useState(false);
  const pathname = usePathname();
  const { user, logout, isAuthenticated } = useAuth();

  const currentRouteInfo =
    ROUTE_TITLES[pathname] || {
      title: pathname.replace(/^\//, "").replace(/-/g, " "),
      section: "Workspace",
    };

  React.useEffect(() => {
    const root = document.documentElement;
    const initialDark =
      root.classList.contains("dark") ||
      (window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    setIsDark(initialDark);
    if (initialDark) {
      root.classList.add("dark");
    }
  }, []);

  const toggleTheme = () => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.remove("dark");
      setIsDark(false);
    } else {
      root.classList.add("dark");
      setIsDark(true);
    }
  };

  const getInitials = (name?: string, email?: string): string => {
    if (name && name.trim()) {
      const parts = name.trim().split(/\s+/);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
      return name.slice(0, 2).toUpperCase();
    }
    if (email) {
      return email.slice(0, 2).toUpperCase();
    }
    return "CG";
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between border-b bg-card/95 px-4 backdrop-blur-md">
      {/* Left: Mobile Toggle, Breadcrumbs & Page Title */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden h-8 w-8 text-muted-foreground"
          onClick={onToggleSidebar}
          aria-label={isSidebarOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={isSidebarOpen}
          aria-controls="sidebar-navigation"
        >
          <Menu className="h-5 w-5" />
        </Button>

        {/* Dynamic Breadcrumbs */}
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs font-mono"
        >
          <Link
            href="/"
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            ChangeGuard
          </Link>
          <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
          <span className="text-muted-foreground hidden sm:inline">
            {currentRouteInfo.section}
          </span>
          <ChevronRight className="h-3 w-3 text-muted-foreground/60 hidden sm:inline" />
          <span className="font-semibold text-foreground capitalize">
            {currentRouteInfo.title}
          </span>
        </nav>

        {/* Environment & Engine Status Badges */}
        <div className="hidden xl:flex items-center gap-1.5 ml-4">
          <Badge
            variant="outline"
            className="text-[10px] font-mono border-emerald-500/30 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400 gap-1"
          >
            <CheckCircle2 className="h-3 w-3" />
            SPRING BOOT 3.3.5
          </Badge>
          <Badge
            variant="outline"
            className="text-[10px] font-mono border-border text-muted-foreground"
          >
            JAVA 21 AST
          </Badge>
        </div>
      </div>

      {/* Right: Actions, Notification, Profile, Theme, and Integrations */}
      <div className="flex items-center gap-2">
        <div className="hidden md:flex items-center rounded-md border bg-muted/30 px-2.5 py-1 text-xs text-muted-foreground font-mono">
          <Search className="mr-2 h-3.5 w-3.5" />
          <span>Quick search...</span>
          <kbd className="ml-3 rounded border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground shadow-xs">
            Ctrl K
          </kbd>
        </div>

        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs font-mono hidden sm:inline-flex"
        >
          <Github className="h-3.5 w-3.5" />
          <span>GitHub App</span>
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        </Button>

        {/* Notifications Dropdown */}
        <NotificationDropdown />

        {/* Theme Toggle */}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={toggleTheme}
          aria-label="Toggle theme"
        >
          {isDark ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </Button>

        {/* User Profile Area */}
        {isAuthenticated && user ? (
          <div className="flex items-center gap-2 pl-2 border-l ml-1">
            <div
              className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 border border-primary/20 text-primary font-mono text-xs font-bold"
              title={`${user.displayName} (${user.role})`}
            >
              {getInitials(user.displayName, user.email)}
            </div>
            <div className="hidden lg:flex flex-col text-left">
              <span className="text-xs font-semibold leading-none truncate max-w-[130px]">
                {user.displayName}
              </span>
              <span className="text-[10px] text-muted-foreground font-mono mt-0.5 truncate max-w-[130px]">
                {user.email}
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={logout}
              className="h-8 w-8 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors ml-0.5"
              title="Sign out of session"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Link href="/login" className="pl-2 border-l ml-1">
            <Button size="sm" variant="outline" className="h-8 font-mono text-xs">
              Sign In
            </Button>
          </Link>
        )}
      </div>
    </header>
  );
}
