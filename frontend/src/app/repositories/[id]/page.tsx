"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  FolderGit2,
  GitBranch,
  GitPullRequest,
  ArrowLeft,
  RefreshCw,
  Settings,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Clock,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Loader2,
  Info,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getRepository,
  listRepositoryBranches,
  getRepositorySettings,
  updateRepositorySettings,
  deleteRepository,
  ApiClientError,
} from "@/lib/api";
import { ManagedRepository, RepositorySettingsDto } from "@/lib/types";
import { Input } from "@/components/ui/input";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function statusBadge(status: string | undefined) {
  if (!status) return null;
  const s = status.toUpperCase();
  if (s === "HEALTHY" || s === "ACTIVE") {
    return (
      <Badge variant="success" className="text-[10px] font-mono gap-1 py-0.5">
        <CheckCircle2 className="h-3 w-3" />
        {s}
      </Badge>
    );
  }
  if (s === "PENDING") {
    return (
      <Badge variant="warning" className="text-[10px] font-mono gap-1 py-0.5">
        <Clock className="h-3 w-3" />
        {s}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-[10px] font-mono gap-1 py-0.5">
      <AlertCircle className="h-3 w-3" />
      {s}
    </Badge>
  );
}

function riskBadge(level: string | null | undefined) {
  if (!level) return null;
  const l = level.toUpperCase();
  const variants: Record<string, "risk-low" | "risk-moderate" | "risk-high" | "risk-indeterminate"> = {
    LOW: "risk-low",
    MODERATE: "risk-moderate",
    HIGH: "risk-high",
    INDETERMINATE: "risk-indeterminate",
  };
  const icons: Record<string, React.ReactNode> = {
    LOW: <ShieldCheck className="h-3 w-3" />,
    MODERATE: <ShieldAlert className="h-3 w-3" />,
    HIGH: <ShieldX className="h-3 w-3" />,
    INDETERMINATE: <Info className="h-3 w-3" />,
  };
  return (
    <Badge variant={variants[l] ?? "outline"} className="text-[10px] font-mono gap-1 py-0.5">
      {icons[l]}
      {l}
    </Badge>
  );
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

/* ------------------------------------------------------------------ */
/* Settings Form                                                        */
/* ------------------------------------------------------------------ */

interface SettingsFormProps {
  repoId: string;
  initial: RepositorySettingsDto;
}

function SettingsForm({ repoId, initial }: SettingsFormProps) {
  const [form, setForm] = React.useState<RepositorySettingsDto>(initial);
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = React.useState(false);
  const [excludedPathInput, setExcludedPathInput] = React.useState("");

  const field = <K extends keyof RepositorySettingsDto>(key: K, value: RepositorySettingsDto[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSaveSuccess(false);
    setSaveError(null);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);
    try {
      const updated = await updateRepositorySettings(repoId, form);
      setForm(updated);
      setSaveSuccess(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setIsSaving(false);
    }
  };

  const addExcludedPath = () => {
    const p = excludedPathInput.trim();
    if (p && !form.excludedPaths.includes(p)) {
      field("excludedPaths", [...form.excludedPaths, p]);
      setExcludedPathInput("");
    }
  };

  const removeExcludedPath = (path: string) => {
    field("excludedPaths", form.excludedPaths.filter((x) => x !== path));
  };

  const LabelRow = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
    <div className="grid sm:grid-cols-3 gap-3 items-start py-3 border-b last:border-b-0">
      <div>
        <div className="text-xs font-semibold text-foreground font-mono">{label}</div>
        {hint && <div className="text-[11px] text-muted-foreground font-sans mt-0.5">{hint}</div>}
      </div>
      <div className="sm:col-span-2">{children}</div>
    </div>
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold font-mono">Repository Configuration</CardTitle>
          <CardDescription className="text-xs">Analysis behaviour, risk thresholds, and path filtering.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          <LabelRow label="Default Branch" hint="Branch used for baseline analysis.">
            <Input
              className="font-mono text-xs h-8"
              value={form.defaultBranch}
              onChange={(e) => field("defaultBranch", e.target.value)}
              placeholder="main"
            />
          </LabelRow>

          <LabelRow label="Auto-Analyse PRs" hint="Automatically trigger analysis when a pull request is opened or synchronised.">
            <div className="flex items-center gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={form.autoAnalyzePrs}
                onClick={() => field("autoAnalyzePrs", !form.autoAnalyzePrs)}
                className={`relative inline-flex h-5 w-9 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  form.autoAnalyzePrs ? "bg-primary" : "bg-muted-foreground/30"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                    form.autoAnalyzePrs ? "translate-x-4" : "translate-x-0.5"
                  }`}
                />
              </button>
              <span className="text-xs text-muted-foreground font-mono">
                {form.autoAnalyzePrs ? "Enabled" : "Disabled"}
              </span>
            </div>
          </LabelRow>

          <LabelRow label="Low Risk Threshold" hint="Score boundary (1–99) below which risk is considered LOW.">
            <Input
              type="number"
              className="font-mono text-xs h-8 w-24"
              min={1}
              max={99}
              value={form.riskLowThreshold}
              onChange={(e) => field("riskLowThreshold", Number(e.target.value))}
            />
          </LabelRow>

          <LabelRow label="Moderate Risk Threshold" hint="Score boundary (1–99) below which risk is MODERATE (above = HIGH).">
            <Input
              type="number"
              className="font-mono text-xs h-8 w-24"
              min={1}
              max={99}
              value={form.riskModerateThreshold}
              onChange={(e) => field("riskModerateThreshold", Number(e.target.value))}
            />
          </LabelRow>

          <LabelRow label="Max Directory Depth" hint="Maximum directory traversal depth during inspection.">
            <Input
              type="number"
              className="font-mono text-xs h-8 w-24"
              min={1}
              value={form.maxDirectoryDepth}
              onChange={(e) => field("maxDirectoryDepth", Number(e.target.value))}
            />
          </LabelRow>

          <LabelRow label="Max File Inspection Count" hint="Maximum number of files inspected per analysis run (min 100).">
            <Input
              type="number"
              className="font-mono text-xs h-8 w-32"
              min={100}
              value={form.maxFileInspectionCount}
              onChange={(e) => field("maxFileInspectionCount", Number(e.target.value))}
            />
          </LabelRow>

          <LabelRow label="Test Timeout (seconds)" hint="Isolated Docker container test execution timeout (min 10 s).">
            <Input
              type="number"
              className="font-mono text-xs h-8 w-28"
              min={10}
              value={form.testTimeoutSeconds}
              onChange={(e) => field("testTimeoutSeconds", Number(e.target.value))}
            />
          </LabelRow>

          <LabelRow label="Excluded Paths" hint="Relative paths excluded from analysis (e.g. target/, .mvn/).">
            <div className="space-y-2">
              <div className="flex gap-2">
                <Input
                  className="font-mono text-xs h-8"
                  value={excludedPathInput}
                  onChange={(e) => setExcludedPathInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addExcludedPath(); } }}
                  placeholder="e.g. target/"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addExcludedPath}
                  className="font-mono text-xs h-8 shrink-0"
                >
                  Add
                </Button>
              </div>
              {form.excludedPaths.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {form.excludedPaths.map((p) => (
                    <span
                      key={p}
                      className="inline-flex items-center gap-1 rounded border bg-muted/40 px-2 py-0.5 text-[11px] font-mono text-muted-foreground"
                    >
                      {p}
                      <button
                        type="button"
                        onClick={() => removeExcludedPath(p)}
                        className="ml-0.5 text-muted-foreground hover:text-destructive"
                        aria-label={`Remove ${p}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </LabelRow>
        </CardContent>
      </Card>

      {/* Save controls */}
      <div className="flex items-center justify-between">
        <div>
          {saveError && (
            <p className="text-xs text-rose-500 font-mono">{saveError}</p>
          )}
          {saveSuccess && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-mono flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Settings saved successfully.
            </p>
          )}
        </div>
        <Button
          onClick={handleSave}
          disabled={isSaving}
          className="font-mono text-xs gap-1.5"
          size="sm"
        >
          {isSaving ? (
            <><Loader2 className="h-3.5 w-3.5 animate-spin" />Saving...</>
          ) : (
            "Save Settings"
          )}
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Delete Dialog                                                        */
/* ------------------------------------------------------------------ */

interface DeleteDialogProps {
  repoName: string;
  onConfirm: () => void;
  onCancel: () => void;
  isDeleting: boolean;
}

function DeleteDialog({ repoName, onConfirm, onCancel, isDeleting }: DeleteDialogProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Delete repository confirmation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4"
    >
      <Card className="w-full max-w-md border-rose-500/30">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Trash2 className="h-5 w-5 text-rose-500" />
            <CardTitle className="text-base font-semibold text-rose-600 dark:text-rose-400">
              Remove Repository
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            You are about to remove{" "}
            <span className="font-semibold font-mono text-foreground">{repoName}</span>{" "}
            from AI ChangeGuard. This will stop all automated analysis for this repository.
          </p>
          <div className="rounded border border-rose-500/20 bg-rose-500/5 p-3 text-xs font-sans text-rose-600 dark:text-rose-400">
            This action cannot be undone. Historical analysis data will be retained.
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={onCancel}
              disabled={isDeleting}
              className="font-mono text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={onConfirm}
              disabled={isDeleting}
              className="font-mono text-xs gap-1.5"
            >
              {isDeleting ? (
                <><Loader2 className="h-3.5 w-3.5 animate-spin" />Removing...</>
              ) : (
                <><Trash2 className="h-3.5 w-3.5" />Confirm Removal</>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default function RepositoryDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = typeof params?.id === "string" ? params.id : Array.isArray(params?.id) ? params.id[0] : "";

  const [repo, setRepo] = React.useState<ManagedRepository | null>(null);
  const [branches, setBranches] = React.useState<string[]>([]);
  const [settings, setSettings] = React.useState<RepositorySettingsDto | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [showDelete, setShowDelete] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [isBranchLoading, setIsBranchLoading] = React.useState(false);
  const [branchError, setBranchError] = React.useState<string | null>(null);

  const loadRepo = React.useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      const r = await getRepository(id);
      setRepo(r);
      // Load settings in background
      try {
        const s = await getRepositorySettings(id);
        setSettings(s);
      } catch {
        // Settings may not exist yet — non-fatal
        if (r.settings) setSettings(r.settings);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        setError("Repository not found. It may have been removed.");
      } else if (err instanceof ApiClientError && err.status === 403) {
        setError("You do not have permission to view this repository.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to load repository.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  const loadBranches = React.useCallback(async () => {
    if (!id) return;
    setIsBranchLoading(true);
    setBranchError(null);
    try {
      const b = await listRepositoryBranches(id);
      setBranches(b);
    } catch (err) {
      setBranchError(err instanceof Error ? err.message : "Failed to load branches.");
    } finally {
      setIsBranchLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    loadRepo();
  }, [loadRepo]);

  const handleTabChange = (tab: string) => {
    if (tab === "branches" && branches.length === 0 && !branchError) {
      loadBranches();
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteRepository(id);
      router.replace("/repositories");
    } catch (err) {
      alert(err instanceof ApiClientError && err.status === 403
        ? "You do not have permission to remove this repository."
        : err instanceof Error ? err.message : "Failed to remove repository.");
      setIsDeleting(false);
      setShowDelete(false);
    }
  };

  /* Loading skeleton */
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="text-xs font-mono text-muted-foreground">Loading repository…</p>
        </div>
      </div>
    );
  }

  /* Error state */
  if (error || !repo) {
    return (
      <div className="space-y-4">
        <Link href="/repositories">
          <Button variant="ghost" size="sm" className="gap-1.5 font-mono text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Repositories
          </Button>
        </Link>
        <Card className="border-rose-500/30 bg-rose-500/5">
          <CardContent className="p-6 flex gap-3 items-start">
            <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-sm text-rose-600 dark:text-rose-400">
                Unable to load repository
              </div>
              <p className="text-xs text-muted-foreground mt-1">{error ?? "Unknown error."}</p>
              <Button variant="outline" size="sm" className="mt-3 font-mono text-xs gap-1.5" onClick={loadRepo}>
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <>
      {showDelete && (
        <DeleteDialog
          repoName={repo.name}
          onConfirm={handleDelete}
          onCancel={() => setShowDelete(false)}
          isDeleting={isDeleting}
        />
      )}

      <div className="space-y-6">
        {/* Breadcrumb / back */}
        <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
          <Link href="/repositories" className="hover:text-foreground transition-colors flex items-center gap-1">
            <ArrowLeft className="h-3.5 w-3.5" />
            Repositories
          </Link>
          <span>/</span>
          <span className="text-foreground">{repo.name}</span>
        </div>

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border bg-muted/50">
              <FolderGit2 className="h-5 w-5 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold tracking-tight">{repo.name}</h1>
                {statusBadge(repo.status)}
                {riskBadge(repo.lastRiskLevel)}
              </div>
              <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground font-mono">
                {repo.defaultBranch && (
                  <span className="flex items-center gap-1">
                    <GitBranch className="h-3 w-3" />
                    {repo.defaultBranch}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href={`/pull-requests?repositoryId=${encodeURIComponent(repo.id)}`}>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 font-mono text-xs"
              >
                <GitPullRequest className="h-3.5 w-3.5 text-primary" />
                Pull Requests
              </Button>
            </Link>
            <Button
              variant="outline"
              size="sm"
              onClick={loadRepo}
              className="gap-1.5 font-mono text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowDelete(true)}
              className="gap-1.5 font-mono text-xs text-muted-foreground hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </Button>
          </div>
        </div>

        {/* Meta Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
          <div className="rounded-lg border bg-card p-3">
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Repository Path</div>
            <div className="font-semibold text-foreground truncate" title={repo.repositoryPath}>
              {repo.repositoryPath}
            </div>
          </div>
          <div className="rounded-lg border bg-card p-3">
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Default Branch</div>
            <div className="font-semibold text-foreground flex items-center gap-1">
              <GitBranch className="h-3 w-3 text-primary" />
              {repo.defaultBranch ?? "—"}
            </div>
          </div>
          <div className="rounded-lg border bg-card p-3">
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Last Analysed</div>
            <div className="font-semibold text-foreground">
              {repo.lastAnalyzedAt ? formatDate(repo.lastAnalyzedAt) : "Never"}
            </div>
          </div>
          <div className="rounded-lg border bg-card p-3">
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Last Risk Score</div>
            <div className="font-semibold text-foreground">
              {repo.lastRiskScore !== null && repo.lastRiskScore !== undefined
                ? repo.lastRiskScore
                : "—"}
            </div>
          </div>
        </div>

        {repo.description && (
          <div className="text-sm text-muted-foreground border rounded-md p-3 bg-muted/20">
            {repo.description}
          </div>
        )}

        {/* Tabs */}
        <Tabs defaultValue="overview" onValueChange={handleTabChange}>
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="branches">Branches</TabsTrigger>
            <TabsTrigger value="settings">
              <Settings className="h-3.5 w-3.5 mr-1.5" />
              Settings
            </TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview">
            <div className="grid md:grid-cols-2 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold font-mono">Repository Information</CardTitle>
                </CardHeader>
                <CardContent className="text-xs space-y-3 font-mono">
                  {[
                    ["ID", repo.id],
                    ["Name", repo.name],
                    ["Status", repo.status ?? "—"],
                    ["Default Branch", repo.defaultBranch ?? "—"],
                    ["Created", formatDate(repo.createdAt)],
                    ["Updated", formatDate(repo.updatedAt)],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4">
                      <span className="text-muted-foreground shrink-0">{label}</span>
                      <span className="text-foreground text-right truncate max-w-[200px]" title={String(value)}>
                        {value}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold font-mono">Last Analysis</CardTitle>
                </CardHeader>
                <CardContent className="text-xs space-y-3 font-mono">
                  {repo.lastAnalyzedAt ? (
                    <>
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Analysed At</span>
                        <span className="text-foreground">{formatDate(repo.lastAnalyzedAt)}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Risk Level</span>
                        <span>{riskBadge(repo.lastRiskLevel)}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Risk Score</span>
                        <span className="text-foreground">{repo.lastRiskScore ?? "—"}</span>
                      </div>
                    </>
                  ) : (
                    <div className="py-6 text-center text-muted-foreground">
                      <Clock className="h-6 w-6 mx-auto mb-2 opacity-40" />
                      <p>No analysis runs yet.</p>
                      <p className="text-[11px] mt-0.5 font-sans">
                        Analysis will run automatically when a pull request is opened.
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Branches Tab */}
          <TabsContent value="branches">
            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-semibold font-mono">Repository Branches</CardTitle>
                  <CardDescription className="text-xs">
                    Branches available in the connected repository.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={loadBranches}
                  disabled={isBranchLoading}
                  className="font-mono text-xs gap-1.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isBranchLoading ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
              </CardHeader>
              <CardContent>
                {isBranchLoading && (
                  <div className="flex items-center gap-2 py-6 justify-center text-xs text-muted-foreground font-mono">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    Loading branches…
                  </div>
                )}
                {!isBranchLoading && branchError && (
                  <div className="rounded border border-rose-500/30 bg-rose-500/5 p-3 text-xs font-mono text-rose-500">
                    {branchError}
                  </div>
                )}
                {!isBranchLoading && !branchError && branches.length === 0 && (
                  <div className="py-8 text-center text-muted-foreground text-xs font-mono">
                    <GitBranch className="h-6 w-6 mx-auto mb-2 opacity-40" />
                    <p>No branches returned by backend.</p>
                    <p className="text-[11px] font-sans mt-0.5">
                      Branches are discovered by inspecting the repository path on the server.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={loadBranches}
                      className="mt-3 font-mono text-xs gap-1.5"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Load Branches
                    </Button>
                  </div>
                )}
                {!isBranchLoading && !branchError && branches.length > 0 && (
                  <div className="space-y-1">
                    {branches.map((branch) => (
                      <div
                        key={branch}
                        className="flex items-center gap-2 rounded border bg-muted/20 px-3 py-2 text-xs font-mono"
                      >
                        <GitBranch className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span className="text-foreground">{branch}</span>
                        {branch === repo.defaultBranch && (
                          <Badge variant="outline" className="ml-auto text-[9px] font-mono px-1.5 py-0">
                            default
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Settings Tab */}
          <TabsContent value="settings">
            {settings ? (
              <SettingsForm repoId={id} initial={settings} />
            ) : (
              <Card>
                <CardContent className="p-6 text-center text-xs text-muted-foreground font-mono">
                  <Settings className="h-6 w-6 mx-auto mb-2 opacity-40" />
                  <p>Settings could not be loaded from the backend.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={loadRepo}
                    className="mt-3 font-mono text-xs gap-1.5"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}

