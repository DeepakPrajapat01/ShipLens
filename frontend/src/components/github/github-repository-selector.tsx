"use client";

import * as React from "react";
import {
  CheckCircle2,
  FolderGit2,
  Globe,
  Loader2,
  Lock,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ApiClientError,
  getDashboardStats,
  listGitHubInstallationRepositories,
  listRepositories,
  selectGitHubInstallationRepositories,
} from "@/lib/api";
import { GitHubRepositoryInfo, ManagedRepository } from "@/lib/types";

export function isGitHubRepoRegistered(
  ghRepo: GitHubRepositoryInfo,
  registeredRepos: ManagedRepository[]
): boolean {
  const fullNameLower = ghRepo.fullName.toLowerCase();
  const githubUrlLower = `https://github.com/${fullNameLower}`;
  return registeredRepos.some(
    (r) =>
      r.name.toLowerCase() === fullNameLower ||
      r.repositoryPath.toLowerCase() === githubUrlLower
  );
}

interface GitHubRepositorySelectorProps {
  initialRegisteredRepos?: ManagedRepository[];
  onRegistered?: (registered: ManagedRepository[]) => void;
  onStatusChange?: (summary: {
    authorizedCount: number;
    registeredCount: number;
    unregisteredCount: number;
  }) => void;
  registerButtonLabel?: (selectedCount: number) => string;
  onAfterRegister?: () => void;
}

export function GitHubRepositorySelector({
  initialRegisteredRepos,
  onRegistered,
  onStatusChange,
  registerButtonLabel,
  onAfterRegister,
}: GitHubRepositorySelectorProps) {
  const [authorizedRepos, setAuthorizedRepos] = React.useState<GitHubRepositoryInfo[]>([]);
  const [registeredRepos, setRegisteredRepos] = React.useState<ManagedRepository[]>(
    initialRegisteredRepos ?? []
  );
  const [selectedRepos, setSelectedRepos] = React.useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = React.useState(true);
  const [isRegistering, setIsRegistering] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [ghRepos, existing] = await Promise.all([
        listGitHubInstallationRepositories(),
        listRepositories(),
      ]);
      setAuthorizedRepos(ghRepos);
      setRegisteredRepos(existing);

      const unregisteredNames = ghRepos
        .filter((repo) => !isGitHubRepoRegistered(repo, existing))
        .map((repo) => repo.fullName);
      setSelectedRepos(new Set(unregisteredNames));
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        if (err.status === 403) {
          setError(
            "GitHub App permissions were revoked or access to repositories was denied. Please check your GitHub App permissions."
          );
        } else if (err.status === 404) {
          setError(
            "The GitHub App installation was deleted or could not be found. Please reconnect your GitHub App."
          );
        } else {
          setError(err.message);
        }
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load authorized GitHub repositories."
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const registeredCount = React.useMemo(
    () =>
      authorizedRepos.filter((repo) =>
        isGitHubRepoRegistered(repo, registeredRepos)
      ).length,
    [authorizedRepos, registeredRepos]
  );

  React.useEffect(() => {
    if (!isLoading && onStatusChange) {
      onStatusChange({
        authorizedCount: authorizedRepos.length,
        registeredCount,
        unregisteredCount: Math.max(0, authorizedRepos.length - registeredCount),
      });
    }
  }, [authorizedRepos.length, isLoading, onStatusChange, registeredCount]);

  const toggleRepo = (fullName: string) => {
    setSelectedRepos((prev) => {
      const next = new Set(prev);
      if (next.has(fullName)) {
        next.delete(fullName);
      } else {
        next.add(fullName);
      }
      return next;
    });
  };

  const handleRegisterSelected = async () => {
    const toRegister = authorizedRepos
      .filter(
        (repo) =>
          !isGitHubRepoRegistered(repo, registeredRepos) &&
          selectedRepos.has(repo.fullName)
      )
      .map((repo) => repo.fullName);

    if (toRegister.length === 0) return;

    setIsRegistering(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const newlyRegistered = await selectGitHubInstallationRepositories(toRegister);
      const updatedExisting = await listRepositories();
      void getDashboardStats().catch(() => undefined);

      setRegisteredRepos(updatedExisting);
      const remainingUnregistered = authorizedRepos
        .filter((repo) => !isGitHubRepoRegistered(repo, updatedExisting))
        .map((repo) => repo.fullName);
      setSelectedRepos(new Set(remainingUnregistered));

      setSuccessMessage(
        `Registered ${newlyRegistered.length} ${
          newlyRegistered.length === 1 ? "repository" : "repositories"
        } in AI ChangeGuard.`
      );
      onRegistered?.(updatedExisting);
      onAfterRegister?.();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to register selected repositories."
      );
    } finally {
      setIsRegistering(false);
    }
  };

  const unregisteredSelectedCount = authorizedRepos.filter(
    (repo) =>
      !isGitHubRepoRegistered(repo, registeredRepos) &&
      selectedRepos.has(repo.fullName)
  ).length;

  const buttonText = registerButtonLabel
    ? registerButtonLabel(unregisteredSelectedCount)
    : `Register Selected Repositories (${unregisteredSelectedCount})`;

  return (
    <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <FolderGit2 className="h-4 w-4 text-primary" />
          <span>Authorized GitHub Repositories ({authorizedRepos.length})</span>
        </div>
        <div className="flex items-center gap-2">
          {!isLoading && authorizedRepos.length > 0 && (
            <span className="text-[11px] font-mono text-muted-foreground">
              {registeredCount} of {authorizedRepos.length} registered
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void loadData()}
            disabled={isLoading || isRegistering}
            className="h-7 px-2 text-xs font-mono"
          >
            <RefreshCw className={`h-3 w-3 mr-1 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {isLoading && (
        <div className="py-4 text-center text-xs font-mono text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Loading authorized repositories from GitHub...</span>
        </div>
      )}

      {error && (
        <div className="rounded border bg-rose-500/10 border-rose-500/20 p-3 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {successMessage && (
        <div className="rounded border bg-emerald-500/10 border-emerald-500/20 p-2.5 text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {!isLoading && !error && authorizedRepos.length === 0 && (
        <div className="py-3 text-xs text-muted-foreground">
          No repositories were returned for this installation. Update repository access in GitHub settings if needed.
        </div>
      )}

      {!isLoading && authorizedRepos.length > 0 && (
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {authorizedRepos.map((repo) => {
            const alreadyRegistered = isGitHubRepoRegistered(repo, registeredRepos);
            const checked = alreadyRegistered || selectedRepos.has(repo.fullName);

            return (
              <label
                key={repo.fullName}
                className={`flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs ${
                  alreadyRegistered
                    ? "bg-emerald-500/5 border-emerald-500/20 cursor-default"
                    : "bg-background cursor-pointer hover:bg-muted/40"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={alreadyRegistered || isRegistering}
                    onChange={() => toggleRepo(repo.fullName)}
                    aria-label={`Select ${repo.fullName}`}
                    className="h-4 w-4 rounded border-input"
                  />
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-foreground truncate">
                      {repo.fullName}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {repo.name} • branch: {repo.defaultBranch || "main"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {alreadyRegistered ? (
                    <Badge variant="success" className="text-[10px] font-mono">
                      Registered
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] font-mono text-amber-500 border-amber-500/30">
                      Not Registered
                    </Badge>
                  )}
                  <Badge variant="outline" className="text-[10px] font-mono gap-1">
                    {repo.privateRepo ? (
                      <>
                        <Lock className="h-2.5 w-2.5" />
                        Private
                      </>
                    ) : (
                      <>
                        <Globe className="h-2.5 w-2.5" />
                        Public
                      </>
                    )}
                  </Badge>
                </div>
              </label>
            );
          })}
        </div>
      )}

      {!isLoading && authorizedRepos.length > 0 && unregisteredSelectedCount > 0 && (
        <Button
          type="button"
          size="sm"
          onClick={() => void handleRegisterSelected()}
          disabled={isRegistering}
          className="w-full font-mono text-xs gap-1.5"
        >
          {isRegistering ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Registering Repositories...</span>
            </>
          ) : (
            <span>{buttonText}</span>
          )}
        </Button>
      )}
    </div>
  );
}
