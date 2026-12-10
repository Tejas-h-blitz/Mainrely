import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowRight,
  Boxes,
  CircleCheck,
  Clock3,
  ExternalLink,
  GitBranch,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ErrorState, LoadingState } from "../components/PageStates";
import { SiteHeader } from "../components/SiteHeader";
import { apiRequest } from "../lib/api";
import { authClient } from "../lib/authClient";
import type { Repository } from "../types";

type RepositoryResponse = { data: Repository[] };
type InstallUrlResponse = { url: string };
type SyncResponse = { data: { id: string } };

function formatDate(value: string | null) {
  if (!value) return "Not synced yet";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function statusLabel(status: Repository["syncStatus"]) {
  if (status === "done") return "Synced";
  if (status === "running") return "Syncing";
  if (status === "failed") return "Sync failed";
  return "Ready to sync";
}

export function DashboardPage() {
  const session = authClient.useSession();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState("");
  const [search, setSearch] = useState("");
  const repositoriesQuery = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiRequest<RepositoryResponse>("/api/repos"),
    enabled: Boolean(session.data?.user),
    refetchInterval: (query) =>
      query.state.data?.data.some(
        (repository) => repository.syncStatus === "running",
      )
        ? 2000
        : false,
  });
  const installMutation = useMutation({
    mutationFn: async () => {
      const { url } = await apiRequest<InstallUrlResponse>(
        "/api/github/install-url",
      );
      return url;
    },
    onSuccess: (url) => {
      window.location.assign(url);
    },
    onError: (error) => {
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not start GitHub setup.",
      );
    },
  });
  const syncMutation = useMutation({
    mutationFn: (repositoryId: string) =>
      apiRequest<SyncResponse>(`/api/repos/${repositoryId}/sync`, {
        method: "POST",
      }),
    onSuccess: () => {
      setActionError("");
      void queryClient.invalidateQueries({ queryKey: ["repositories"] });
    },
    onError: (error) => {
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not start repository sync.",
      );
    },
  });

  const repositories = repositoriesQuery.data?.data ?? [];
  const filteredRepositories = repositories.filter((repository) =>
    repository.fullName.toLowerCase().includes(search.toLowerCase()),
  );
  const syncingCount = repositories.filter(
    (repository) => repository.syncStatus === "running",
  ).length;

  return (
    <div className="app-page">
      <SiteHeader signedIn />
      <main className="dashboard-main">
        <div className="dashboard-heading">
          <div>
            <span className="eyebrow">Workspace overview</span>
            <h1>Your repositories</h1>
            <p>
              Understand where your codebase depends on individual contributors.
            </p>
          </div>
          <button
            className="button button-primary"
            onClick={() => installMutation.mutate()}
            disabled={installMutation.isPending}
          >
            <Plus size={17} />
            {installMutation.isPending
              ? "Opening GitHub..."
              : "Install GitHub App"}
            <ArrowRight size={16} />
          </button>
        </div>

        {actionError && (
          <div className="inline-alert" role="alert">
            <ShieldAlert size={18} />
            <span>{actionError}</span>
            <button
              onClick={() => setActionError("")}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {repositoriesQuery.isLoading ? (
          <LoadingState label="Loading your connected repositories..." />
        ) : repositoriesQuery.isError ? (
          <ErrorState
            message={repositoriesQuery.error.message}
            onRetry={() => void repositoriesQuery.refetch()}
          />
        ) : repositories.length === 0 ? (
          <section className="empty-dashboard">
            <div className="empty-illustration">
              <div className="empty-icon">
                <GitBranch size={27} />
              </div>
              <span className="empty-orbit orbit-a" />
              <span className="empty-orbit orbit-b" />
            </div>
            <span className="eyebrow">A useful first step</span>
            <h2>Connect your first repository</h2>
            <p>
              Install the Mainrely GitHub App on a repository you own. We’ll
              analyze recent history and surface component ownership patterns.
            </p>
            <button
              className="button button-primary button-large"
              onClick={() => installMutation.mutate()}
              disabled={installMutation.isPending}
            >
              <GitBranch size={18} />
              {installMutation.isPending
                ? "Opening GitHub..."
                : "Install GitHub App"}
              <ArrowRight size={16} />
            </button>
            <div className="permission-note">
              <LockKeyhole size={14} /> Read-only access to repository contents
              and metadata
            </div>
          </section>
        ) : (
          <>
            <section className="metric-grid">
              <div className="metric-card">
                <span className="metric-icon metric-blue">
                  <GitBranch size={18} />
                </span>
                <span className="metric-label">Connected repositories</span>
                <strong>{repositories.length}</strong>
                <small>Available to your workspace</small>
              </div>
              <div className="metric-card">
                <span className="metric-icon metric-violet">
                  <Boxes size={18} />
                </span>
                <span className="metric-label">Ready for insights</span>
                <strong>
                  {
                    repositories.filter(
                      (repository) => repository.syncStatus === "done",
                    ).length
                  }
                </strong>
                <small>Successfully synced</small>
              </div>
              <div className="metric-card">
                <span className="metric-icon metric-amber">
                  <Clock3 size={18} />
                </span>
                <span className="metric-label">Currently syncing</span>
                <strong>{syncingCount}</strong>
                <small>Updates happen in the background</small>
              </div>
            </section>

            <section className="repo-panel">
              <div className="panel-heading">
                <div>
                  <h2>Connected repositories</h2>
                  <p>Private repository data stays scoped to your account.</p>
                </div>
                <label className="search-field">
                  <Search size={16} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search repositories"
                    aria-label="Search repositories"
                  />
                </label>
              </div>
              {filteredRepositories.length === 0 ? (
                <div className="empty-filter">
                  <Search size={20} />
                  <span>No repositories match “{search}”.</span>
                </div>
              ) : (
                <div className="repository-list">
                  {filteredRepositories.map((repository) => (
                    <article className="repository-card" key={repository.id}>
                      <Link
                        className="repo-main-link"
                        to={`/repos/${repository.id}`}
                      >
                        <span className="repo-avatar">
                          <GitBranch size={19} />
                        </span>
                        <span className="repo-name-block">
                          <strong>{repository.fullName}</strong>
                          <small>
                            {repository.private ? (
                              <>
                                <LockKeyhole size={12} /> Private
                              </>
                            ) : (
                              "Public"
                            )}
                            {repository.installation.accountLogin && (
                              <>
                                {" "}
                                · Installed for{" "}
                                {repository.installation.accountLogin}
                              </>
                            )}
                          </small>
                        </span>
                      </Link>
                      <div className="repo-meta">
                        <span
                          className={`sync-status status-${repository.syncStatus}`}
                        >
                          {repository.syncStatus === "done" ? (
                            <CircleCheck size={14} />
                          ) : repository.syncStatus === "running" ? (
                            <RefreshCw size={14} className="spin" />
                          ) : (
                            <span className="status-dot" />
                          )}
                          {statusLabel(repository.syncStatus)}
                        </span>
                        <small>{formatDate(repository.lastSyncedAt)}</small>
                      </div>
                      <div className="repo-actions">
                        <button
                          className="button button-outline button-small"
                          disabled={
                            repository.syncStatus === "running" ||
                            syncMutation.isPending
                          }
                          onClick={() => {
                            setActionError("");
                            syncMutation.mutate(repository.id);
                          }}
                        >
                          <ArrowDownToLine size={15} />
                          {repository.syncStatus === "done"
                            ? "Sync again"
                            : "Sync history"}
                        </button>
                        <Link
                          className="icon-button"
                          to={`/repos/${repository.id}`}
                          aria-label={`Open ${repository.fullName}`}
                          title="Open repository"
                        >
                          <ExternalLink size={16} />
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <div className="panel-footer">
                <span>
                  <LockKeyhole size={13} /> Your installations are private to
                  your account
                </span>
                <button
                  className="text-button"
                  onClick={() => void repositoriesQuery.refetch()}
                >
                  <RefreshCw size={14} /> Refresh list
                </button>
              </div>
            </section>
          </>
        )}
      </main>
      <footer className="app-footer">
        <span>Mainrely · Repository maintainer insights</span>
        <Link to="/">Back to home</Link>
      </footer>
    </div>
  );
}
