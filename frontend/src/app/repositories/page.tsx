"use client";

import * as React from "react";
import Link from "next/link";
import {
  FolderGit2,
  Plus,
  GitBranch,
  Search,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Loader2,
  Trash2,
  X,
  Github,
  FolderOpen,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Info,
  Filter,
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
import { Input } from "@/components/ui/input";
import {
  listRepositories,
  registerRepository,
  deleteRepository,
  getGitHubConnectionStatus,
  ApiClientError,
} from "@/lib/api";
import { GitHubInstallationStatus, ManagedRepository } from "@/lib/types";
import { GitHubRepositorySelector } from "@/components/github/github-repository-selector";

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

function riskIcon(level: string | null | undefined) {
  const l = level?.toUpperCase();
  if (l === "LOW") return <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />;
  if (l === "MODERATE") return <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />;
  if (l === "HIGH") return <ShieldX className="h-3.5 w-3.5 text-rose-500" />;
  if (l === "INDETERMINATE") return <Info className="h-3.5 w-3.5 text-slate-500" />;
  return null;
}

function formatRelativeDate(iso: string | null | undefined) {
  if (!iso) return "Never";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

/* ------------------------------------------------------------------ */
/* Add Repository Dialog                                               */
/* ------------------------------------------------------------------ */

interface AddRepoDialogProps {
  onAdded: (repo: ManagedRepository) => void;
  onClose: () => void;
}

function AddRepositoryDialog({ onAdded, onClose }: AddRepoDialogProps) {
  const [name, setName] = React.useState("");
  const [path, setPath] = React.useState("");
  const [branch, setBranch] = React.useState("main");
  const [description, setDescription] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !path.trim()) {
      setSubmitError("Repository name and path are required.");
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const repo = await registerRepository({
        name: name.trim(),
        repositoryPath: path.trim(),
        defaultBranch: branch.trim() || "main",
        description: description.trim() || undefined,
      });
      onAdded(repo);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 409) {
          setSubmitError("A repository with this name or path is already registered.");
        } else if (err.status === 403) {
          setSubmitError("You do not have permission to register repositories.");
        } else if (err.status === 400) {
          setSubmitError(`Validation error: ${err.message}`);
        } else {
          setSubmitError(err.message);
        }
      } else {
        setSubmitError(err instanceof Error ? err.message : "Failed to register repository.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add repository"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4"
    >
      <Card className="w-full max-w-lg">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderGit2 className="h-5 w-5 text-primary" />
              <CardTitle className="text-base font-semibold">Register Repository</CardTitle>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 hover:bg-muted transition-colors"
              aria-label="Close"
            >
              <X className="h-4 w-4 text-muted-foreground" />
            </button>
          </div>
          <CardDescription className="text-xs mt-1">
            Register a local Java/Spring Boot repository for automated production risk analysis.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold font-mono text-foreground" htmlFor="repo-name">
                Repository Name <span className="text-rose-500">*</span>
              </label>
              <Input
                id="repo-name"
                className="font-mono text-xs"
                placeholder="e.g. retail-order-service"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isSubmitting}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold font-mono text-foreground" htmlFor="repo-path">
                Repository Path <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <FolderOpen className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  id="repo-path"
                  className="font-mono text-xs pl-8"
                  placeholder="e.g. /home/user/workspace/my-service"
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>
              <p className="text-[11px] text-muted-foreground font-sans">
                Absolute path accessible by the ChangeGuard backend server. Must be a valid Maven project directory.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold font-mono text-foreground" htmlFor="repo-branch">
                  Default Branch
                </label>
                <Input
                  id="repo-branch"
                  className="font-mono text-xs"
                  placeholder="main"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold font-mono text-foreground" htmlFor="repo-desc">
                Description <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <Input
                id="repo-desc"
                className="text-xs"
                placeholder="Short description of the repository's purpose"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isSubmitting}
              />
            </div>

            {submitError && (
              <div className="rounded border border-rose-500/30 bg-rose-500/5 p-3 text-xs font-mono text-rose-600 dark:text-rose-400">
                {submitError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClose}
                disabled={isSubmitting}
                className="font-mono text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting || !name.trim() || !path.trim()}
                className="font-mono text-xs gap-1.5"
              >
                {isSubmitting ? (
                  <><Loader2 className="h-3.5 w-3.5 animate-spin" />Registering…</>
                ) : (
                  <><Plus className="h-3.5 w-3.5" />Register Repository</>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Import from GitHub Dialog                                            */
/* ------------------------------------------------------------------ */

interface ImportGitHubDialogProps {
  existingRepos: ManagedRepository[];
  onImported: (updatedRepos: ManagedRepository[]) => void;
  onClose: () => void;
}

function ImportFromGitHubDialog({
  existingRepos,
  onImported,
  onClose,
}: ImportGitHubDialogProps) {
  const [status, setStatus] = React.useState<GitHubInstallationStatus | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = React.useState(true);
  const [statusError, setStatusError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    setIsCheckingStatus(true);
    setStatusError(null);
    getGitHubConnectionStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch((err: unknown) => {
        if (active) {
          setStatusError(
            err instanceof Error
              ? err.message
              : "Failed to verify GitHub App connection status."
          );
        }
      })
      .finally(() => {
        if (active) setIsCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-github-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4"
    >
      <Card className="w-full max-w-lg border-border shadow-xl">
        <CardHeader className="pb-3 border-b">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Github className="h-4 w-4 text-primary" />
              <CardTitle id="import-github-dialog-title" className="text-base font-semibold">
                Import Repositories from GitHub
              </CardTitle>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground rounded-md p-1"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <CardDescription className="text-xs">
            Select authorized repositories from your connected GitHub App installation to monitor in AI ChangeGuard.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          {isCheckingStatus && (
            <div className="py-6 text-center text-xs font-mono text-muted-foreground flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Checking GitHub App installation...</span>
            </div>
          )}

          {!isCheckingStatus && statusError && (
            <div className="rounded-md bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-500">
              {statusError}
            </div>
          )}

          {!isCheckingStatus && !statusError && !status?.connected && (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-4 space-y-3 text-xs">
              <div className="font-semibold text-amber-600 dark:text-amber-400">
                No Active GitHub App Installation
              </div>
              <p className="text-muted-foreground">
                Connect your GitHub account or organization first to authorize repositories for automated pull-request monitoring.
              </p>
              <Link href="/onboarding/github">
                <Button size="sm" className="gap-1.5 font-mono text-xs mt-1">
                  <Github className="h-3.5 w-3.5" />
                  <span>Connect GitHub App</span>
                </Button>
              </Link>
            </div>
          )}

          {!isCheckingStatus && !statusError && status?.connected && (
            <GitHubRepositorySelector
              initialRegisteredRepos={existingRepos}
              onRegistered={(updated) => onImported(updated)}
            />
          )}

          <div className="flex justify-end pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="font-mono text-xs"
            >
              Close
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Delete Confirmation                                                  */
/* ------------------------------------------------------------------ */

interface DeleteConfirmProps {
  repo: ManagedRepository;
  onConfirm: () => void;
  onCancel: () => void;
  isDeleting: boolean;
}

function DeleteConfirm({ repo, onConfirm, onCancel, isDeleting }: DeleteConfirmProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4"
    >
      <Card className="w-full max-w-sm border-rose-500/30">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-rose-500" />
            <CardTitle className="text-sm font-semibold text-rose-600 dark:text-rose-400">
              Remove Repository
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Remove <span className="font-semibold font-mono text-foreground">{repo.name}</span> from monitoring?
            Historical analysis data is retained.
          </p>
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
                <><Loader2 className="h-3.5 w-3.5 animate-spin" />Removing…</>
              ) : (
                "Remove"
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Repository Card                                                      */
/* ------------------------------------------------------------------ */

interface RepoCardProps {
  repo: ManagedRepository;
  onDelete: (repo: ManagedRepository) => void;
}

function RepositoryCard({ repo, onDelete }: RepoCardProps) {
  return (
    <Card className="hover:border-primary/40 transition-colors">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border bg-muted/50">
              <FolderGit2 className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-sm font-semibold truncate">{repo.name}</CardTitle>
              <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground font-mono flex-wrap">
                {repo.defaultBranch && (
                  <span className="flex items-center gap-1">
                    <GitBranch className="h-3 w-3" />
                    {repo.defaultBranch}
                  </span>
                )}
                {repo.lastRiskLevel && (
                  <>
                    <span>•</span>
                    <span className="flex items-center gap-0.5">
                      {riskIcon(repo.lastRiskLevel)}
                      {repo.lastRiskLevel}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="shrink-0">{statusBadge(repo.status)}</div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="rounded border bg-muted/40 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground truncate">
          {repo.repositoryPath}
        </div>

        {repo.description && (
          <p className="text-xs text-muted-foreground font-sans truncate">{repo.description}</p>
        )}

        <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
          <span className="font-mono text-[11px]">
            Analysed: {formatRelativeDate(repo.lastAnalyzedAt)}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); onDelete(repo); }}
              className="p-1.5 rounded hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
              aria-label={`Remove ${repo.name}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            <Link
              href={`/repositories/${repo.id}`}
              className="flex items-center gap-1 px-2 py-1 rounded hover:bg-accent font-mono text-primary transition-colors text-[11px]"
            >
              Inspect
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default function RepositoriesPage() {
  const [repos, setRepos] = React.useState<ManagedRepository[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [showAdd, setShowAdd] = React.useState(false);
  const [showGitHubImport, setShowGitHubImport] = React.useState(false);
  const [pendingDelete, setPendingDelete] = React.useState<ManagedRepository | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  // Debounce search
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadRepos = React.useCallback(async (q?: string) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await listRepositories(q || undefined);
      setRepos(data);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setLoadError("Session expired. Please log in again.");
      } else {
        setLoadError(err instanceof Error ? err.message : "Failed to load repositories.");
      }
      setRepos([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadRepos(debouncedSearch || undefined);
  }, [debouncedSearch, loadRepos]);

  const handleAdded = (repo: ManagedRepository) => {
    setRepos((prev) => [repo, ...prev]);
    setShowAdd(false);
  };

  const handleGitHubImported = () => {
    void loadRepos(debouncedSearch || undefined);
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      await deleteRepository(pendingDelete.id);
      setRepos((prev) => prev.filter((r) => r.id !== pendingDelete.id));
      setPendingDelete(null);
    } catch (err) {
      alert(
        err instanceof ApiClientError && err.status === 403
          ? "You do not have permission to remove this repository."
          : err instanceof Error ? err.message : "Failed to remove repository."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredRepos = repos; // server-side filtering via ?search= param; local list reflects server result

  return (
    <>
      {showAdd && (
        <AddRepositoryDialog
          onAdded={handleAdded}
          onClose={() => setShowAdd(false)}
        />
      )}
      {showGitHubImport && (
        <ImportFromGitHubDialog
          existingRepos={repos}
          onImported={handleGitHubImported}
          onClose={() => setShowGitHubImport(false)}
        />
      )}
      {pendingDelete && (
        <DeleteConfirm
          repo={pendingDelete}
          onConfirm={handleDelete}
          onCancel={() => setPendingDelete(null)}
          isDeleting={isDeleting}
        />
      )}

      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">Repositories</h1>
              <Badge variant="outline" className="text-[10px] font-mono">
                STAGE 2 INGESTION
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Java 21 / Spring Boot repositories registered for automated production risk analysis.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadRepos(debouncedSearch || undefined)}
              disabled={isLoading}
              className="gap-1.5 font-mono text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Link href="/onboarding/github">
              <Button variant="outline" size="sm" className="gap-1.5 font-mono text-xs">
                <Github className="h-3.5 w-3.5" />
                GitHub App
              </Button>
            </Link>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 font-mono text-xs"
              onClick={() => setShowGitHubImport(true)}
            >
              <Github className="h-3.5 w-3.5" />
              Import from GitHub
            </Button>
            <Button
              size="sm"
              className="gap-1.5 font-mono text-xs"
              onClick={() => setShowAdd(true)}
            >
              <Plus className="h-4 w-4" />
              Register Repository
            </Button>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              className="pl-8 font-mono text-xs h-8"
              placeholder="Search repositories by name…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search repositories"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
            <Filter className="h-3.5 w-3.5" />
            <span>
              {isLoading ? "Loading…" : `${filteredRepos.length} repository${filteredRepos.length !== 1 ? "ies" : ""}`}
            </span>
          </div>
        </div>

        {/* Error State */}
        {loadError && !isLoading && (
          <Card className="border-rose-500/30 bg-rose-500/5">
            <CardContent className="p-4 flex gap-3 items-start">
              <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="font-semibold text-sm text-rose-600 dark:text-rose-400">
                  Failed to load repositories
                </div>
                <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 font-mono text-xs gap-1.5"
                  onClick={() => loadRepos(debouncedSearch || undefined)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Loading State */}
        {isLoading && (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <Card key={i} className="animate-pulse">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-md bg-muted" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3.5 w-32 rounded bg-muted" />
                      <div className="h-2.5 w-20 rounded bg-muted" />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="h-7 rounded bg-muted" />
                  <div className="h-4 w-40 rounded bg-muted" />
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !loadError && filteredRepos.length === 0 && (
          <Card className="border-dashed bg-muted/10">
            <CardContent className="py-16 flex flex-col items-center gap-4 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full border bg-muted/40">
                <FolderGit2 className="h-7 w-7 text-muted-foreground" />
              </div>
              <div>
                <div className="font-semibold text-sm text-foreground">
                  {search ? "No repositories match your search" : "No repositories registered yet"}
                </div>
                <p className="text-xs text-muted-foreground mt-1 font-sans max-w-xs">
                  {search
                    ? "Try a different search term or clear the filter."
                    : "Register a local Java/Spring Boot Maven repository to start automated production risk analysis."}
                </p>
              </div>
              {search ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSearch("")}
                  className="font-mono text-xs gap-1.5"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear Search
                </Button>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowGitHubImport(true)}
                    className="font-mono text-xs gap-1.5"
                  >
                    <Github className="h-4 w-4" />
                    Import from GitHub
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setShowAdd(true)}
                    className="font-mono text-xs gap-1.5"
                  >
                    <Plus className="h-4 w-4" />
                    Register First Repository
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Repository Grid */}
        {!isLoading && !loadError && filteredRepos.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredRepos.map((repo) => (
              <RepositoryCard
                key={repo.id}
                repo={repo}
                onDelete={setPendingDelete}
              />
            ))}
          </div>
        )}

        {/* GitHub App Banner — shown when repos exist */}
        {!isLoading && filteredRepos.length > 0 && (
          <Card className="border-primary/20 bg-primary/5">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-md border bg-background shadow-xs shrink-0">
                  <Github className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    Automated Pull Request Integration
                  </div>
                  <p className="text-xs text-muted-foreground font-sans">
                    Install the AI ChangeGuard GitHub App to automatically evaluate pull requests.
                  </p>
                </div>
              </div>
              <Link href="/onboarding/github" className="shrink-0">
                <Button size="sm" className="gap-1.5 font-mono text-xs w-full sm:w-auto">
                  <span>Setup GitHub App</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
