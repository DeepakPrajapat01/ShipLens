"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ShieldAlert,
  LayoutDashboard,
  FolderGit2,
  GitPullRequest,
  SlidersHorizontal,
  Terminal,
  Activity,
  FileCode2,
  ChevronRight,
  ExternalLink,
  Share2,
  Github,
  FlaskConical,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

const navItems: NavItem[] = [
  {
    title: "Overview",
    href: "/",
    icon: LayoutDashboard,
  },
  {
    title: "Repositories",
    href: "/repositories",
    icon: FolderGit2,
  },
  {
    title: "GitHub App",
    href: "/onboarding/github",
    icon: Github,
  },
  {
    title: "Pull Requests",
    href: "/pull-requests",
    icon: GitPullRequest,
  },
  {
    title: "Analysis Runs",
    href: "/analysis",
    icon: Activity,
  },
  {
    title: "Analysis Reports",
    href: "/risk-analysis",
    icon: ShieldAlert,
    badge: "12 Stages",
  },
  {
    title: "Dependency Graph",
    href: "/dependency-graph",
    icon: Share2,
  },
  {
    title: "Test Intelligence",
    href: "/test-intelligence",
    icon: FlaskConical,
  },
  {
    title: "Settings",
    href: "/settings",
    icon: SlidersHorizontal,
  },
];

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen = true, onClose }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      id="sidebar-navigation"
      aria-label="Application Navigation"
      className={cn(
        "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r bg-card transition-transform duration-200 ease-in-out lg:static lg:translate-x-0",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}
    >
      {/* Brand Header */}
      <div className="flex h-14 items-center justify-between border-b px-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 font-semibold tracking-tight transition-opacity hover:opacity-90"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-sm">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold leading-none tracking-tight">
              ChangeGuard
            </span>
            <span className="mt-0.5 font-mono text-[10px] text-muted-foreground">
              PRODUCTION GUARDRAIL
            </span>
          </div>
        </Link>
        <div className="flex items-center gap-1">
          <Badge variant="outline" className="text-[10px] uppercase font-mono px-1.5 py-0">
            v0.1
          </Badge>
          {onClose && (
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={onClose}
              aria-label="Close navigation sidebar"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground font-mono">
          Platform
        </div>
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={cn(
                  "group flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-accent text-accent-foreground font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                )}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={cn(
                      "h-4 w-4 transition-colors",
                      isActive
                        ? "text-primary"
                        : "text-muted-foreground group-hover:text-foreground"
                    )}
                  />
                  <span>{item.title}</span>
                </div>
                {item.badge && (
                  <Badge
                    variant={isActive ? "default" : "secondary"}
                    className="ml-auto text-[10px] px-1.5 py-0 h-4 font-mono"
                  >
                    {item.badge}
                  </Badge>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Engine Capabilities Section */}
        <div className="mt-8 mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground font-mono">
          Analysis Pipeline
        </div>
        <div className="space-y-1 text-xs text-muted-foreground">
          <div className="flex items-center gap-2 rounded px-3 py-1.5">
            <FileCode2 className="h-3.5 w-3.5 text-emerald-500" />
            <span>JavaParser AST Resolution</span>
          </div>
          <div className="flex items-center gap-2 rounded px-3 py-1.5">
            <Activity className="h-3.5 w-3.5 text-blue-500" />
            <span>Dependency Impact Graph</span>
          </div>
          <div className="flex items-center gap-2 rounded px-3 py-1.5">
            <Terminal className="h-3.5 w-3.5 text-amber-500" />
            <span>Isolated Docker Execution</span>
          </div>
        </div>
      </div>

      {/* Footer / System Status */}
      <div className="border-t p-3 space-y-2">
        <div className="flex items-center justify-between rounded-md border bg-muted/40 p-2.5">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <div className="flex flex-col">
              <span className="text-[11px] font-medium leading-none">Spring Boot API</span>
              <span className="text-[10px] text-muted-foreground font-mono mt-0.5">:8080 / READY</span>
            </div>
          </div>
          <Badge variant="outline" className="text-[9px] px-1.5 font-mono">
            LIVE
          </Badge>
        </div>

        <div className="flex items-center justify-between px-2 pt-1 text-[11px] text-muted-foreground">
          <span>AI ChangeGuard OS</span>
          <span className="font-mono text-[10px]">Java 21</span>
        </div>
      </div>
    </aside>
  );
}

