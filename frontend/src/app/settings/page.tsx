"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  FileCode,
  Github,
  Key,
  Layers,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  Save,
  Flame,
  Info,
  Share2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Terminal,
  User,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth-context";
import {
  AppPreferences,
  DEFAULT_APP_PREFS,
  DEFAULT_NOTIFICATION_PREFS,
  NotificationPreferences,
  getStoredAppPreferences,
  getStoredNotificationPreferences,
  saveAppPreferences,
  saveNotificationPreferences,
} from "@/lib/notification-storage";

export default function SettingsPage() {
  const { user, logout, isAuthenticated } = useAuth();

  // Notification Preferences State
  const [notifPrefs, setNotifPrefs] = React.useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFS
  );
  const [notifSavedFeedback, setNotifSavedFeedback] = React.useState(false);

  // Application Preferences State
  const [appPrefs, setAppPrefs] = React.useState<AppPreferences>(DEFAULT_APP_PREFS);
  const [appSavedFeedback, setAppSavedFeedback] = React.useState(false);

  // Load preferences on mount
  React.useEffect(() => {
    setNotifPrefs(getStoredNotificationPreferences());
    setAppPrefs(getStoredAppPreferences());
  }, []);

  const handleSaveNotifPrefs = (e: React.FormEvent) => {
    e.preventDefault();
    saveNotificationPreferences(notifPrefs);
    setNotifSavedFeedback(true);
    setTimeout(() => setNotifSavedFeedback(false), 2500);
  };

  const handleSaveAppPrefs = (e: React.FormEvent) => {
    e.preventDefault();
    saveAppPreferences(appPrefs);

    // Apply theme change directly if necessary
    if (typeof window !== "undefined") {
      const root = document.documentElement;
      if (appPrefs.theme === "dark") {
        root.classList.add("dark");
      } else if (appPrefs.theme === "light") {
        root.classList.remove("dark");
      }
    }

    setAppSavedFeedback(true);
    setTimeout(() => setAppSavedFeedback(false), 2500);
  };

  const formatAccountCreatedDate = (dateString?: string) => {
    if (!dateString) return "Active Session";
    try {
      return new Date(dateString).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } catch {
      return dateString;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Settings &amp; Preferences</h1>
            <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
              WORKSPACE CONFIGURATION
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your account identity, client notification preferences, security session, and
            risk model parameters.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="account" className="space-y-6">
        <TabsList className="flex flex-wrap sm:inline-flex w-full sm:w-auto font-mono text-xs h-auto p-1 gap-1">
          <TabsTrigger value="account">Account Profile</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          <TabsTrigger value="preferences">App Preferences</TabsTrigger>
          <TabsTrigger value="security">Security &amp; Session</TabsTrigger>
          <TabsTrigger value="engine">Engine Defaults</TabsTrigger>
        </TabsList>

        {/* ================================================================= */}
        {/* TAB 1: Account Settings                                            */}
        {/* ================================================================= */}
        <TabsContent value="account" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold font-mono flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                User Account Profile
              </CardTitle>
              <CardDescription className="text-xs">
                Verified user identity returned from backend endpoint{" "}
                <code className="text-foreground font-mono">GET /api/v1/auth/me</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 font-mono text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-semibold">Display Name</label>
                  <Input
                    value={user?.displayName || "Authenticated User"}
                    readOnly
                    className="font-mono text-xs bg-muted/30"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-semibold">Email Address</label>
                  <Input
                    value={user?.email || "user@example.com"}
                    readOnly
                    className="font-mono text-xs bg-muted/30"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-semibold">User ID</label>
                  <Input
                    value={user?.id || "Unavailable"}
                    readOnly
                    className="font-mono text-xs bg-muted/30 text-muted-foreground"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-semibold">Assigned Role</label>
                  <div className="flex items-center h-9 px-3 rounded-md border bg-muted/30">
                    <Badge variant="outline" className="text-[10px] font-mono">
                      {user?.role || "ROLE_USER"}
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="rounded-md border bg-muted/20 p-3 space-y-1 font-sans">
                <div className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  Account Active Since {formatAccountCreatedDate(user?.createdAt)}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  User accounts and RBAC authorizations are managed securely via Spring Security JWT tokens.
                  Profile edits and self-service password updates will be available when the backend exposes
                  dedicated update mutations.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 2: Notification Preferences                                   */}
        {/* ================================================================= */}
        <TabsContent value="notifications" className="space-y-4">
          <form onSubmit={handleSaveNotifPrefs}>
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base font-semibold font-mono flex items-center gap-2">
                      <Bell className="h-4 w-4 text-primary" />
                      Client Notification Routing
                    </CardTitle>
                    <CardDescription className="text-xs mt-1">
                      Control which operational alerts appear in your header notification dropdown and alert center.
                    </CardDescription>
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    className="gap-1.5 font-mono text-xs"
                  >
                    {notifSavedFeedback ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Saved!
                      </>
                    ) : (
                      <>
                        <Save className="h-3.5 w-3.5" />
                        Save Preferences
                      </>
                    )}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 font-mono text-xs">
                <div className="space-y-3">
                  {/* Analysis Completed */}
                  <label className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifPrefs.notifyAnalysisCompleted}
                      onChange={(e) =>
                        setNotifPrefs({
                          ...notifPrefs,
                          notifyAnalysisCompleted: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-border"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-foreground text-xs">
                        Analysis Run Completed
                      </div>
                      <div className="text-[11px] text-muted-foreground font-sans">
                        Receive alerts when an end-to-end code analysis and test execution pipeline finishes.
                      </div>
                    </div>
                  </label>

                  {/* Analysis Failed */}
                  <label className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifPrefs.notifyAnalysisFailed}
                      onChange={(e) =>
                        setNotifPrefs({
                          ...notifPrefs,
                          notifyAnalysisFailed: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-border"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-foreground text-xs">
                        Pipeline Failures &amp; Container Errors
                      </div>
                      <div className="text-[11px] text-muted-foreground font-sans">
                        Immediate high-priority notifications when AST parsing or test container execution fails.
                      </div>
                    </div>
                  </label>

                  {/* High Risk Alerts */}
                  <label className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifPrefs.notifyHighRisk}
                      onChange={(e) =>
                        setNotifPrefs({
                          ...notifPrefs,
                          notifyHighRisk: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-border"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-rose-500 text-xs flex items-center gap-1.5">
                        <Flame className="h-3.5 w-3.5" />
                        High-Risk Change Block Warnings
                      </div>
                      <div className="text-[11px] text-muted-foreground font-sans">
                        Alerts when overall risk score exceeds the deployment block threshold (score &ge; 50).
                      </div>
                    </div>
                  </label>

                  {/* Pull Request Events */}
                  <label className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifPrefs.notifyPrEvents}
                      onChange={(e) =>
                        setNotifPrefs({
                          ...notifPrefs,
                          notifyPrEvents: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-border"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-foreground text-xs">
                        GitHub Pull Request Synchronization
                      </div>
                      <div className="text-[11px] text-muted-foreground font-sans">
                        Notifications when webhook triggers synchronize new PR revisions and automated runs.
                      </div>
                    </div>
                  </label>
                </div>

                <div className="rounded border bg-muted/20 p-3 text-[11px] text-muted-foreground font-sans space-y-1">
                  <div className="font-semibold text-foreground flex items-center gap-1">
                    <Info className="h-3.5 w-3.5 text-primary" />
                    Backend Notification Architecture Note
                  </div>
                  <p>
                    These routing toggles apply immediately to client-side alert streams. Server-side notification
                    webhooks and email subscriptions are planned for future backend roadmap phases.
                  </p>
                </div>
              </CardContent>
            </Card>
          </form>
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 3: Application Preferences                                    */}
        {/* ================================================================= */}
        <TabsContent value="preferences" className="space-y-4">
          <form onSubmit={handleSaveAppPrefs}>
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base font-semibold font-mono flex items-center gap-2">
                      <SlidersHorizontal className="h-4 w-4 text-primary" />
                      Display &amp; Dashboard Preferences
                    </CardTitle>
                    <CardDescription className="text-xs mt-1">
                      Customize theme display and default workspace analysis view limits.
                    </CardDescription>
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    className="gap-1.5 font-mono text-xs"
                  >
                    {appSavedFeedback ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Saved!
                      </>
                    ) : (
                      <>
                        <Save className="h-3.5 w-3.5" />
                        Save Preferences
                      </>
                    )}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 font-mono text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Theme Mode */}
                  <div className="space-y-1.5">
                    <label className="text-muted-foreground font-semibold">Theme Mode</label>
                    <select
                      value={appPrefs.theme}
                      onChange={(e) =>
                        setAppPrefs({
                          ...appPrefs,
                          theme: e.target.value as "dark" | "light" | "system",
                        })
                      }
                      className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs font-mono"
                    >
                      <option value="system">System Synchronized</option>
                      <option value="dark">Dark Mode (Default)</option>
                      <option value="light">Light Mode</option>
                    </select>
                  </div>

                  {/* Activity Limit */}
                  <div className="space-y-1.5">
                    <label className="text-muted-foreground font-semibold">
                      Dashboard Activity Feed Limit
                    </label>
                    <select
                      value={appPrefs.activityLimit}
                      onChange={(e) =>
                        setAppPrefs({
                          ...appPrefs,
                          activityLimit: Number(e.target.value),
                        })
                      }
                      className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs font-mono"
                    >
                      <option value={10}>10 Recent Events</option>
                      <option value={25}>25 Recent Events</option>
                      <option value={50}>50 Recent Events</option>
                      <option value={100}>100 Recent Events</option>
                    </select>
                  </div>
                </div>

                {/* Graph Defaults */}
                <div className="pt-2">
                  <label className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors cursor-pointer">
                    <input
                      type="checkbox"
                      checked={appPrefs.graphChangedOnlyDefault}
                      onChange={(e) =>
                        setAppPrefs({
                          ...appPrefs,
                          graphChangedOnlyDefault: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-border"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-foreground text-xs">
                        Focus Dependency Graph on Changed Subgraph by Default
                      </div>
                      <div className="text-[11px] text-muted-foreground font-sans">
                        Automatically enables the changed-only filter when opening interactive dependency graphs.
                      </div>
                    </div>
                  </label>
                </div>
              </CardContent>
            </Card>
          </form>
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 4: Security & Authentication                                  */}
        {/* ================================================================= */}
        <TabsContent value="security" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold font-mono flex items-center gap-2">
                <Lock className="h-4 w-4 text-primary" />
                Session Security &amp; Token Architecture
              </CardTitle>
              <CardDescription className="text-xs">
                Active JWT credentials and authorization boundaries per SECURITY_ARCHITECTURE.md.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 font-mono text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded border bg-card space-y-1">
                  <div className="text-muted-foreground text-[10px] uppercase">Session Status</div>
                  <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    Authenticated
                  </div>
                </div>

                <div className="p-3 rounded border bg-card space-y-1">
                  <div className="text-muted-foreground text-[10px] uppercase">Token Type</div>
                  <div className="font-bold text-foreground">Bearer JWT (HMAC-SHA256)</div>
                </div>

                <div className="p-3 rounded border bg-card space-y-1">
                  <div className="text-muted-foreground text-[10px] uppercase">Rotation Policy</div>
                  <div className="font-bold text-foreground">Refresh Token Deduplication</div>
                </div>
              </div>

              <div className="rounded border bg-muted/20 p-3 space-y-2 font-sans text-xs">
                <div className="font-semibold text-foreground font-mono flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  Least-Privilege Security Controls
                </div>
                <p className="text-muted-foreground text-[11px]">
                  ChangeGuard protects all repository endpoints with Spring Security filters. Authentication tokens
                  are stored safely and never written to repository logs or generated reports.
                </p>
              </div>

              <div className="pt-2 flex justify-between items-center border-t">
                <div>
                  <div className="font-semibold text-foreground text-xs">Terminate Active Session</div>
                  <div className="text-[11px] text-muted-foreground font-sans">
                    Clears client tokens and notifies the backend to invalidate refresh credentials.
                  </div>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={logout}
                  className="gap-1.5 font-mono text-xs"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 5: System & Risk Engine Config                                */}
        {/* ================================================================= */}
        <TabsContent value="engine" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold font-mono flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" />
                Global Risk Scoring Engine Defaults
              </CardTitle>
              <CardDescription className="text-xs">
                Default baseline thresholds defined in{" "}
                <code className="text-foreground font-mono">RISK_ASSESSMENT_MODEL.md</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 font-mono text-xs">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-medium">HIGH Risk Threshold Score</label>
                  <Input value="50" readOnly className="font-mono text-xs bg-muted/30" />
                  <p className="text-[11px] text-muted-foreground font-sans">
                    Scores at or above 50 trigger automated deployment blocking recommendations.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-muted-foreground font-medium">MODERATE Risk Threshold Score</label>
                  <Input value="25" readOnly className="font-mono text-xs bg-muted/30" />
                  <p className="text-[11px] text-muted-foreground font-sans">
                    Scores between 25 and 49 indicate moderate risk requiring senior peer sign-off.
                  </p>
                </div>
              </div>

              <div className="rounded border bg-muted/20 p-3 space-y-2 font-sans text-xs">
                <div className="font-semibold text-foreground font-mono flex items-center justify-between">
                  <span>Custom Per-Repository Threshold Overrides</span>
                  <Link href="/repositories">
                    <Button variant="outline" size="sm" className="h-7 text-xs font-mono gap-1">
                      <span>Manage Repositories</span>
                      <ArrowRight className="h-3 w-3" />
                    </Button>
                  </Link>
                </div>
                <p className="text-muted-foreground text-[11px]">
                  Per-repository thresholds (e.g., custom timeout budgets, risk cutoffs, and path exclusions) are
                  persisted on the server via <code className="font-mono text-foreground">PUT /api/v1/repositories/&#123;id&#125;/settings</code>.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
