"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  Filter,
  Flame,
  FolderGit2,
  GitPullRequest,
  Info,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getDashboardActivity } from "@/lib/api";
import { DashboardActivityItem, RiskLevel } from "@/lib/types";
import {
  clearReadNotifications,
  getReadNotificationIds,
  markAllNotificationsRead,
  markNotificationRead,
  onNotificationsUpdated,
} from "@/lib/notification-storage";

function formatTimestamp(timestamp: string): { relative: string; exact: string } {
  try {
    const d = new Date(timestamp);
    const diffMs = Date.now() - d.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    let relative = "just now";
    if (diffSec >= 60) {
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) relative = `${diffMin}m ago`;
      else {
        const diffHours = Math.floor(diffMin / 60);
        if (diffHours < 24) relative = `${diffHours}h ago`;
        else relative = `${Math.floor(diffHours / 24)}d ago`;
      }
    }
    return {
      relative,
      exact: d.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    };
  } catch {
    return { relative: timestamp, exact: timestamp };
  }
}

function riskBadge(level?: RiskLevel | null) {
  switch (level) {
    case "HIGH":
      return (
        <Badge variant="risk-high" className="text-[10px] font-mono gap-1">
          <Flame className="h-3 w-3" />
          HIGH RISK
        </Badge>
      );
    case "MODERATE":
      return (
        <Badge variant="risk-moderate" className="text-[10px] font-mono gap-1">
          <ShieldAlert className="h-3 w-3" />
          MODERATE
        </Badge>
      );
    case "LOW":
      return (
        <Badge variant="risk-low" className="text-[10px] font-mono gap-1">
          <CheckCircle2 className="h-3 w-3" />
          LOW RISK
        </Badge>
      );
    default:
      return null;
  }
}

function getEventIcon(type: string, riskLevel?: RiskLevel | null) {
  if (riskLevel === "HIGH" || type === "HIGH_RISK_DETECTED") {
    return <Flame className="h-5 w-5 text-rose-500 shrink-0" />;
  }
  if (type === "ANALYSIS_FAILED") {
    return <XCircle className="h-5 w-5 text-rose-500 shrink-0" />;
  }
  if (type === "ANALYSIS_COMPLETED") {
    return <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />;
  }
  if (type === "PR_ANALYZED" || type === "PULL_REQUEST_OPENED") {
    return <GitPullRequest className="h-5 w-5 text-blue-500 shrink-0" />;
  }
  if (type === "REPOSITORY_REGISTERED") {
    return <FolderGit2 className="h-5 w-5 text-indigo-500 shrink-0" />;
  }
  return <Activity className="h-5 w-5 text-primary shrink-0" />;
}

export default function NotificationsPage() {
  const [items, setItems] = React.useState<DashboardActivityItem[]>([]);
  const [readIds, setReadIds] = React.useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = React.useState<string>("ALL");
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");

  const refreshReadState = React.useCallback(() => {
    setReadIds(getReadNotificationIds());
  }, []);

  const loadNotifications = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getDashboardActivity(50);
      setItems(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load operational notification events."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    refreshReadState();
    loadNotifications();
    const unsub = onNotificationsUpdated(() => {
      refreshReadState();
    });
    return () => unsub();
  }, [refreshReadState, loadNotifications]);

  const filteredItems = React.useMemo(() => {
    return items.filter((item) => {
      const isRead = readIds.has(item.id);
      if (unreadOnly && isRead) return false;

      if (categoryFilter !== "ALL") {
        if (categoryFilter === "RISK" && item.riskLevel !== "HIGH" && item.riskLevel !== "MODERATE" && item.type !== "HIGH_RISK_DETECTED") {
          return false;
        }
        if (categoryFilter === "ANALYSIS" && !item.type.startsWith("ANALYSIS_")) {
          return false;
        }
        if (categoryFilter === "PR" && !item.type.includes("PULL_REQUEST") && item.type !== "PR_ANALYZED") {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesDesc = (item.description || "").toLowerCase().includes(q);
        const matchesRepo = (item.repositoryName || "").toLowerCase().includes(q);
        if (!matchesTitle && !matchesDesc && !matchesRepo) return false;
      }

      return true;
    });
  }, [items, readIds, unreadOnly, categoryFilter, searchQuery]);

  const unreadCount = React.useMemo(() => {
    return items.filter((i) => !readIds.has(i.id)).length;
  }, [items, readIds]);

  const handleToggleRead = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    markNotificationRead(id);
    refreshReadState();
  };

  const handleMarkAllRead = () => {
    markAllNotificationsRead(items.map((i) => i.id));
    refreshReadState();
  };

  const handleClearRead = () => {
    clearReadNotifications();
    refreshReadState();
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Notifications Center</h1>
            {unreadCount > 0 && (
              <Badge variant="destructive" className="font-mono text-xs">
                {unreadCount} UNREAD
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Real-time feed of code analysis pipeline completions, high-risk security alerts, and repository events.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleMarkAllRead}
              className="gap-1.5 font-mono text-xs"
            >
              <Check className="h-3.5 w-3.5" />
              Mark All Read
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={loadNotifications}
            className="gap-1.5 font-mono text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Architecture Disclaimer */}
      <div className="rounded-lg border border-border bg-card p-3 font-mono text-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Info className="h-4 w-4 text-primary shrink-0" />
          <span>
            Operational Event Stream: Sourced directly from ChangeGuard backend activity (
            <code className="text-foreground">GET /api/v1/dashboard/activity</code>). Read and dismiss states are
            persisted in local session storage.
          </span>
        </div>
        <Badge variant="outline" className="text-[9px] uppercase shrink-0">
          Live Backend Feed
        </Badge>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search notifications..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-8 text-xs font-mono w-full"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="ALL">All Categories</option>
            <option value="RISK">Risk Alerts &amp; Blocks</option>
            <option value="ANALYSIS">Analysis Runs</option>
            <option value="PR">Pull Request Updates</option>
          </select>

          {/* Unread Toggle */}
          <Button
            variant={unreadOnly ? "default" : "outline"}
            size="sm"
            onClick={() => setUnreadOnly((v) => !v)}
            className="h-8 text-xs font-mono gap-1.5"
          >
            <Bell className="h-3 w-3" />
            <span>Unread Only</span>
          </Button>

          {(searchQuery || categoryFilter !== "ALL" || unreadOnly) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setCategoryFilter("ALL");
                setUnreadOnly(false);
              }}
              className="h-8 text-xs font-mono text-muted-foreground hover:text-foreground"
            >
              Reset
            </Button>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs font-mono text-muted-foreground">
          <span>
            {filteredItems.length} of {items.length} events
          </span>
          {readIds.size > 0 && (
            <button
              type="button"
              onClick={handleClearRead}
              className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-[11px]"
              title="Reset read marks in this browser"
            >
              <Trash2 className="h-3 w-3" />
              Clear read marks
            </button>
          )}
        </div>
      </div>

      {/* Notifications List */}
      <Card>
        <CardContent className="p-0 font-mono text-xs">
          {isLoading && items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-16 space-y-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground">Loading operational alerts...</p>
            </div>
          ) : error ? (
            <div className="p-8 text-center space-y-3">
              <AlertCircle className="h-8 w-8 mx-auto text-destructive" />
              <p className="text-xs text-destructive">{error}</p>
              <Button size="sm" variant="outline" onClick={loadNotifications} className="text-xs font-mono">
                Retry
              </Button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground space-y-2">
              <Bell className="h-10 w-10 mx-auto text-muted-foreground/40" />
              <h3 className="font-semibold text-sm text-foreground">No notifications found</h3>
              <p className="text-xs font-sans max-w-sm mx-auto">
                {unreadOnly
                  ? "You have caught up with all operational alerts! Turn off 'Unread Only' to view past events."
                  : "No events match the selected category or search query."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {filteredItems.map((item) => {
                const isRead = readIds.has(item.id);
                const { relative, exact } = formatTimestamp(item.timestamp);

                return (
                  <div
                    key={item.id}
                    className={`p-4 transition-colors hover:bg-muted/30 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                      !isRead ? "bg-primary/[0.03] border-l-2 border-l-primary" : ""
                    }`}
                  >
                    {/* Left: Icon and Details */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="mt-0.5">{getEventIcon(item.type, item.riskLevel)}</div>

                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm truncate ${
                              !isRead ? "font-bold text-foreground" : "font-semibold text-foreground/90"
                            }`}
                          >
                            {item.title}
                          </span>
                          {!isRead && (
                            <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-primary text-primary">
                              NEW
                            </Badge>
                          )}
                          {riskBadge(item.riskLevel)}
                          <Badge variant="outline" className="text-[9px] text-muted-foreground">
                            {item.type}
                          </Badge>
                        </div>

                        {item.description && (
                          <p className="text-xs text-muted-foreground font-sans line-clamp-2">
                            {item.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground pt-1">
                          {item.repositoryName && (
                            <span>
                              Repository: <span className="text-foreground">{item.repositoryName}</span>
                            </span>
                          )}
                          {item.prNumber && (
                            <span>
                              PR: <span className="text-foreground">#{item.prNumber}</span>
                            </span>
                          )}
                          {item.runId && (
                            <span>
                              Run: <code className="text-foreground">{item.runId.substring(0, 8)}</code>
                            </span>
                          )}
                          <span>•</span>
                          <span title={exact} className="font-sans">
                            {relative} ({exact})
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Quick Actions */}
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {!isRead ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => handleToggleRead(item.id, e)}
                          className="h-7 text-xs font-mono text-muted-foreground hover:text-foreground"
                          title="Mark as read"
                        >
                          <Check className="h-3.5 w-3.5 mr-1 text-emerald-500" />
                          Mark Read
                        </Button>
                      ) : (
                        <span className="text-[10px] text-muted-foreground/60 font-sans px-2">Read</span>
                      )}

                      {item.runId && (
                        <Link href={`/risk-analysis?runId=${encodeURIComponent(item.runId)}`}>
                          <Button size="sm" variant="outline" className="h-7 text-xs font-mono gap-1">
                            <span>Risk Report</span>
                            <ArrowRight className="h-3 w-3" />
                          </Button>
                        </Link>
                      )}
                      {item.repositoryId && !item.runId && (
                        <Link href={`/repositories/${encodeURIComponent(item.repositoryId)}`}>
                          <Button size="sm" variant="outline" className="h-7 text-xs font-mono gap-1">
                            <span>View Repo</span>
                            <ArrowRight className="h-3 w-3" />
                          </Button>
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

