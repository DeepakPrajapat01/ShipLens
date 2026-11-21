"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Flame,
  FolderGit2,
  GitPullRequest,
  Loader2,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getDashboardActivity } from "@/lib/api";
import { DashboardActivityItem } from "@/lib/types";
import {
  getReadNotificationIds,
  markAllNotificationsRead,
  markNotificationRead,
  onNotificationsUpdated,
} from "@/lib/notification-storage";

function formatRelativeTime(timestamp: string): string {
  try {
    const diffMs = Date.now() - new Date(timestamp).getTime();
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60) return "just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  } catch {
    return timestamp;
  }
}

function getActivityIcon(type: string, riskLevel?: string | null) {
  if (riskLevel === "HIGH" || type === "HIGH_RISK_DETECTED") {
    return <Flame className="h-4 w-4 text-rose-500 shrink-0" />;
  }
  if (type === "ANALYSIS_FAILED") {
    return <XCircle className="h-4 w-4 text-rose-500 shrink-0" />;
  }
  if (type === "ANALYSIS_COMPLETED") {
    return <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />;
  }
  if (type === "PR_ANALYZED" || type === "PULL_REQUEST_OPENED") {
    return <GitPullRequest className="h-4 w-4 text-blue-500 shrink-0" />;
  }
  if (type === "REPOSITORY_REGISTERED") {
    return <FolderGit2 className="h-4 w-4 text-indigo-500 shrink-0" />;
  }
  return <Activity className="h-4 w-4 text-primary shrink-0" />;
}

export function NotificationDropdown() {
  const [isOpen, setIsOpen] = React.useState(false);
  const [items, setItems] = React.useState<DashboardActivityItem[]>([]);
  const [readIds, setReadIds] = React.useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  const refreshReadState = React.useCallback(() => {
    setReadIds(getReadNotificationIds());
  }, []);

  const loadNotifications = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await getDashboardActivity(10);
      setItems(data);
    } catch {
      // Non-blocking
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    refreshReadState();
    loadNotifications();
    const unsubscribe = onNotificationsUpdated(() => {
      refreshReadState();
    });
    return () => unsubscribe();
  }, [refreshReadState, loadNotifications]);

  // Click outside and Escape key listener
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const unreadCount = React.useMemo(() => {
    return items.filter((item) => !readIds.has(item.id)).length;
  }, [items, readIds]);

  const handleMarkAllRead = () => {
    markAllNotificationsRead(items.map((i) => i.id));
    refreshReadState();
  };

  const handleItemClick = (item: DashboardActivityItem) => {
    markNotificationRead(item.id);
    refreshReadState();
    setIsOpen(false);
  };

  const getItemTargetUrl = (item: DashboardActivityItem): string => {
    if (item.runId) {
      return `/risk-analysis?runId=${encodeURIComponent(item.runId)}`;
    }
    if (item.repositoryId) {
      return `/repositories/${encodeURIComponent(item.repositoryId)}`;
    }
    return "/notifications";
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <Button
        variant="ghost"
        size="icon"
        className="relative h-8 w-8 text-muted-foreground hover:text-foreground"
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : "Notifications, no unread"
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title="Notifications"
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-rose-600 text-[9px] font-bold text-white shadow-xs">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : (
          <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500/60" />
        )}
      </Button>

      {/* Popover Dropdown Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Recent notifications"
          className="absolute right-0 mt-2 w-[calc(100vw-2rem)] max-w-sm sm:w-96 rounded-lg border bg-card/98 shadow-2xl backdrop-blur-md z-50 text-xs font-mono overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b px-3.5 py-2.5 bg-muted/40">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-foreground text-xs">Notifications</span>
              {unreadCount > 0 && (
                <Badge variant="destructive" className="text-[9px] font-mono px-1.5 py-0 h-4">
                  {unreadCount} UNREAD
                </Badge>
              )}
            </div>
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[10px] text-muted-foreground hover:text-foreground gap-1"
                onClick={handleMarkAllRead}
              >
                <Check className="h-3 w-3" />
                Mark all read
              </Button>
            )}
          </div>

          {/* List of items */}
          <div className="max-h-80 overflow-y-auto divide-y divide-border/50">
            {isLoading && items.length === 0 ? (
              <div className="flex items-center justify-center p-8 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">
                <Bell className="h-6 w-6 mx-auto mb-2 text-muted-foreground/40" />
                <p className="text-xs">No recent notifications</p>
              </div>
            ) : (
              items.map((item) => {
                const isRead = readIds.has(item.id);
                const targetUrl = getItemTargetUrl(item);

                return (
                  <Link
                    key={item.id}
                    href={targetUrl}
                    onClick={() => handleItemClick(item)}
                    className={`flex items-start gap-3 p-3 transition-colors hover:bg-muted/40 ${
                      !isRead ? "bg-primary/5" : ""
                    }`}
                  >
                    <div className="mt-0.5">{getActivityIcon(item.type, item.riskLevel)}</div>
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`truncate text-xs font-medium ${
                            !isRead ? "text-foreground font-semibold" : "text-muted-foreground"
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="text-[10px] text-muted-foreground shrink-0 font-sans">
                          {formatRelativeTime(item.timestamp)}
                        </span>
                      </div>
                      {item.description && (
                        <p className="text-[11px] text-muted-foreground line-clamp-2 font-sans">
                          {item.description}
                        </p>
                      )}
                      {item.repositoryName && (
                        <div className="text-[10px] text-muted-foreground truncate">
                          repo: <span className="text-foreground">{item.repositoryName}</span>
                        </div>
                      )}
                    </div>
                    {!isRead && (
                      <span className="mt-1.5 h-2 w-2 rounded-full bg-primary shrink-0" />
                    )}
                  </Link>
                );
              })
            )}
          </div>

          {/* Footer Link */}
          <div className="border-t p-2 text-center bg-muted/20">
            <Link
              href="/notifications"
              onClick={() => setIsOpen(false)}
              className="text-[11px] text-primary hover:underline font-semibold flex items-center justify-center gap-1"
            >
              <span>View All Notifications &amp; Alerts</span>
              <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

