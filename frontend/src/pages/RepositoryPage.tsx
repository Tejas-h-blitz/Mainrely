import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  GitBranch,
  Pencil,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ErrorState, LoadingState } from "../components/PageStates";
import { RiskBadge } from "../components/RiskBadge";
import { SiteHeader } from "../components/SiteHeader";
import { apiRequest } from "../lib/api";
import type {
  Component,
  ComponentRisk,
  Repository,
  SyncStatus,
} from "../types";

type DataResponse<T> = { data: T };
type SyncRunResponse = { data: { id: string; status: string } };
type RiskResponse = {
  data: {
    riskModelVersion: number;
    components: ComponentRisk[];
  };
};

function EditComponentDialog({
  component,
  onClose,
  onSaved,
}: {
  component: Component;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(component.name);
  const [paths, setPaths] = useState(component.paths.join("\n"));
  const [excluded, setExcluded] = useState(component.excluded);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest(
        `/api/repos/${component.repositoryId}/components/${component.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            name,
            paths: paths
              .split(/\r?\n/)
              .map((path) => path.trim())
              .filter(Boolean),
            excluded,
          }),
        },
      );
      onSaved();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save component.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-component-title"
      >
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">Component settings</span>
            <h2 id="edit-component-title">Edit component</h2>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>
        <form className="edit-form" onSubmit={save}>
          <label className="field-label">
            Component name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
            />
          </label>
          <label className="field-label">
            Path prefixes
            <textarea
              value={paths}
              onChange={(event) => setPaths(event.target.value)}
              rows={5}
              required
              aria-describedby="path-help"
            />
            <small className="field-help" id="path-help">
              One repository-relative path prefix per line.
            </small>
          </label>
          <label className="exclude-toggle">
            <input
              type="checkbox"
              checked={excluded}
              onChange={(event) => setExcluded(event.target.checked)}
            />
            <span>
              <strong>Exclude from risk analysis</strong>
              <small>
                Keep this component available, but leave it out of risk results.
              </small>
            </span>
          </label>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="dialog-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="button button-primary"
              disabled={busy}
            >
              {busy ? "Saving..." : "Save changes"}
              {!busy && <Check size={16} />}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function RiskSummary({ risks }: { risks: ComponentRisk[] }) {
  return (
    <div className="risk-summary">
      {(["high", "medium", "low"] as const).map((level) => {
        const count = risks.filter((risk) => risk.riskLevel === level).length;
        return (
          <div className="risk-summary-item" key={level}>
            <span className={`risk-dot risk-dot-${level}`} />
            <span>{level} risk</span>
            <strong>{count}</strong>
          </div>
        );
      })}
    </div>
  );
}

export function RepositoryPage() {
  const { id = "" } = useParams();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Component | null>(null);
  const [expandedRiskId, setExpandedRiskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const repositoriesQuery = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiRequest<DataResponse<Repository[]>>("/api/repos"),
  });
  const repository = repositoriesQuery.data?.data.find(
    (item) => item.id === id,
  );
  const statusQuery = useQuery({
    queryKey: ["repository-sync-status", id],
    queryFn: () =>
      apiRequest<DataResponse<SyncStatus>>(`/api/repos/${id}/sync`),
    refetchInterval: (query) =>
      query.state.data?.data.status === "running" ? 2000 : false,
  });
  const status = statusQuery.data?.data;
  const componentsQuery = useQuery({
    queryKey: ["repository-components", id],
    queryFn: () =>
      apiRequest<DataResponse<Component[]>>(`/api/repos/${id}/components`),
    enabled: status?.status === "done",
  });
  const riskQuery = useQuery({
    queryKey: ["repository-risk", id],
    queryFn: () => apiRequest<RiskResponse>(`/api/repos/${id}/risk`),
    enabled: status?.status === "done",
  });
  const syncMutation = useMutation({
    mutationFn: () =>
      apiRequest<SyncRunResponse>(`/api/repos/${id}/sync`, { method: "POST" }),
    onSuccess: async () => {
      setActionError("");
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["repository-sync-status", id],
        }),
        queryClient.invalidateQueries({ queryKey: ["repositories"] }),
      ]);
    },
    onError: (error) => {
      setActionError(
        error instanceof Error ? error.message : "Could not start sync.",
      );
    },
  });

  const risksByComponentId = useMemo(() => {
    return new Map(
      (riskQuery.data?.data.components ?? []).map((risk) => [
        risk.componentId,
        risk,
      ]),
    );
  }, [riskQuery.data]);
  const components = componentsQuery.data?.data ?? [];
  const risks = riskQuery.data?.data.components ?? [];
  const activeComponents = components.filter(
    (component) => !component.excluded,
  );
  const isRepositoryMissing = repositoriesQuery.isSuccess && !repository;

  if (repositoriesQuery.isLoading || statusQuery.isLoading) {
    return (
      <div className="app-page">
        <SiteHeader signedIn />
        <main className="content-main">
          <LoadingState label="Loading repository..." />
        </main>
      </div>
    );
  }
  if (repositoriesQuery.isError) {
    return (
      <div className="app-page">
        <SiteHeader signedIn />
        <main className="content-main">
          <ErrorState
            message={repositoriesQuery.error.message}
            onRetry={() => void repositoriesQuery.refetch()}
          />
        </main>
      </div>
    );
  }
  if (isRepositoryMissing) {
    return (
      <div className="app-page">
        <SiteHeader signedIn />
        <main className="content-main">
          <Link className="back-link" to="/dashboard">
            <ArrowLeft size={16} /> Dashboard
          </Link>
          <div className="empty-dashboard compact-empty">
            <h2>Repository not found</h2>
            <p>
              This repository may have been disconnected or is not available to
              your account.
            </p>
            <Link className="button button-primary" to="/dashboard">
              Back to dashboard
            </Link>
          </div>
        </main>
      </div>
    );
  }
  if (statusQuery.isError) {
    return (
      <div className="app-page">
        <SiteHeader signedIn />
        <main className="content-main">
          <Link className="back-link" to="/dashboard">
            <ArrowLeft size={16} /> Dashboard
          </Link>
          <ErrorState
            message={statusQuery.error.message}
            onRetry={() => void statusQuery.refetch()}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="app-page">
      <SiteHeader signedIn />
      <main className="content-main">
        <Link className="back-link" to="/dashboard">
          <ArrowLeft size={16} /> All repositories
        </Link>
        <section className="repository-heading">
          <div className="repository-title">
            <span className="repo-avatar repo-avatar-large">
              <GitBranch size={21} />
            </span>
            <div>
              <span className="eyebrow">Repository analysis</span>
              <h1>{repository?.fullName ?? "Repository"}</h1>
              <p>
                {repository?.description ||
                  "Maintainer coverage and component risk overview"}
                {repository?.private && (
                  <span className="private-pill">
                    <span /> Private
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            className="button button-primary"
            disabled={status?.status === "running" || syncMutation.isPending}
            onClick={() => {
              setActionError("");
              syncMutation.mutate();
            }}
          >
            {status?.status === "running" ? (
              <>
                <RefreshCw size={16} className="spin" /> Syncing history...
              </>
            ) : (
              <>
                <ArrowDownToLine size={16} />{" "}
                {status?.status === "done" ? "Sync again" : "Sync history"}
              </>
            )}
          </button>
        </section>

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

        {status?.status === "failed" && (
          <div className="inline-alert inline-alert-error" role="alert">
            <ShieldAlert size={18} />
            <span>
              {status.errorMessage ||
                "The last sync failed. Try again to refresh repository history."}
            </span>
          </div>
        )}

        <section className="analysis-stats">
          <div>
            <span className="stat-label">Sync status</span>
            <strong
              className={`sync-status status-${status?.status ?? "idle"}`}
            >
              {status?.status === "done" ? (
                <Check size={15} />
              ) : status?.status === "running" ? (
                <RefreshCw className="spin" size={15} />
              ) : (
                <span className="status-dot" />
              )}
              {status?.status === "done"
                ? "Up to date"
                : status?.status === "running"
                  ? "Sync in progress"
                  : status?.status === "failed"
                    ? "Sync failed"
                    : "Not synced"}
            </strong>
          </div>
          <div>
            <span className="stat-label">Last synced</span>
            <strong>
              {status?.lastSyncedAt
                ? new Date(status.lastSyncedAt).toLocaleString()
                : "—"}
            </strong>
          </div>
          <div>
            <span className="stat-label">Commits analyzed</span>
            <strong>{status?.latestRun?.commitCount ?? 0}</strong>
          </div>
          <div>
            <span className="stat-label">Changed files</span>
            <strong>{status?.latestRun?.fileCount ?? 0}</strong>
          </div>
        </section>

        {status?.status !== "done" ? (
          <section className="sync-first-card">
            <div className="sync-first-icon">
              <GitBranch size={22} />
            </div>
            <div>
              <h2>
                {status?.status === "running"
                  ? "Your repository is syncing"
                  : "Sync history to see component insights"}
              </h2>
              <p>
                {status?.status === "running"
                  ? "We’re fetching up to 500 commits from the last 12 months. This page will update automatically."
                  : "Mainrely needs recent commit history to identify components and explain maintainer risk."}
              </p>
            </div>
            {status?.status !== "running" && (
              <button
                className="button button-primary"
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
              >
                <ArrowDownToLine size={16} /> Start sync
              </button>
            )}
          </section>
        ) : (
          <>
            <section className="components-section">
              <div className="section-title-row">
                <div>
                  <span className="eyebrow">Repository map</span>
                  <h2>Components & maintainer risk</h2>
                  <p>
                    Risk levels include the reasons and history behind each
                    signal.
                  </p>
                </div>
                {riskQuery.isSuccess && <RiskSummary risks={risks} />}
              </div>

              {componentsQuery.isLoading || riskQuery.isLoading ? (
                <LoadingState label="Mapping components and calculating risk..." />
              ) : componentsQuery.isError ? (
                <ErrorState
                  message={componentsQuery.error.message}
                  onRetry={() => void componentsQuery.refetch()}
                />
              ) : riskQuery.isError ? (
                <ErrorState
                  message={riskQuery.error.message}
                  onRetry={() => void riskQuery.refetch()}
                />
              ) : components.length === 0 ? (
                <div className="empty-components">
                  <span className="empty-component-icon">
                    <GitBranch size={22} />
                  </span>
                  <h3>No components detected yet</h3>
                  <p>
                    Sync repository history again after adding commits that
                    include changed files.
                  </p>
                </div>
              ) : (
                <div className="component-table-wrap">
                  <table className="component-table">
                    <thead>
                      <tr>
                        <th>Component</th>
                        <th>Ownership</th>
                        <th>Top contributor</th>
                        <th>Top share</th>
                        <th>Risk</th>
                        <th>
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {components.map((component) => {
                        const risk = risksByComponentId.get(component.id);
                        const expanded = expandedRiskId === component.id;
                        return (
                          <ComponentRows
                            key={component.id}
                            component={component}
                            risk={risk}
                            expanded={expanded}
                            onToggle={() =>
                              setExpandedRiskId(expanded ? null : component.id)
                            }
                            onEdit={() => setEditing(component)}
                          />
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {activeComponents.length > 0 && (
                <div className="component-footnote">
                  <CircleHelp size={15} />
                  Concentration uses a 90-day exponential time decay. Risk model
                  v1.
                </div>
              )}
            </section>
          </>
        )}
      </main>
      <footer className="app-footer">
        <span>
          Mainrely · Risk is a signal for investigation, not a judgment of
          individuals.
        </span>
        <Link to="/dashboard">Dashboard</Link>
      </footer>
      {editing && (
        <EditComponentDialog
          component={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void Promise.all([
              queryClient.invalidateQueries({
                queryKey: ["repository-components", id],
              }),
              queryClient.invalidateQueries({
                queryKey: ["repository-risk", id],
              }),
            ]);
          }}
        />
      )}
    </div>
  );
}

function ComponentRows({
  component,
  risk,
  expanded,
  onToggle,
  onEdit,
}: {
  component: Component;
  risk?: ComponentRisk;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  return (
    <>
      <tr
        className={
          expanded ? "component-row component-row-open" : "component-row"
        }
      >
        <td>
          <button
            className="component-name-button"
            onClick={onToggle}
            aria-expanded={expanded}
          >
            {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            <span>
              <strong>{component.name}</strong>
              <small>
                {component.excluded
                  ? "Excluded from risk analysis"
                  : component.paths.join(", ")}
              </small>
            </span>
          </button>
        </td>
        <td>
          <span className="ownership-number">
            {risk?.contributorCount ?? "—"}
          </span>
          <small className="ownership-detail">
            {risk
              ? `${risk.activeContributorCount} active · 90 days`
              : "contributors"}
          </small>
        </td>
        <td>{risk?.topContributor ? `@${risk.topContributor}` : "—"}</td>
        <td>
          {risk ? `${(risk.topContributorShare * 100).toFixed(1)}%` : "—"}
        </td>
        <td>
          <button
            className="risk-expand-button"
            onClick={onToggle}
            aria-label={`Show risk reasons for ${component.name}`}
          >
            {component.excluded ? (
              <span className="risk-badge risk-excluded">Excluded</span>
            ) : (
              <RiskBadge risk={risk} />
            )}
          </button>
        </td>
        <td>
          <button
            className="button button-quiet button-small edit-component"
            onClick={onEdit}
          >
            <Pencil size={14} /> Edit
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="reason-row">
          <td colSpan={6}>
            <div className="reason-content">
              <div className="reason-heading">
                <ShieldAlert size={16} />
                <strong>Why this risk level?</strong>
                {risk && (
                  <span>
                    {risk.matchingCommitCount} matching commits ·{" "}
                    {risk.daysSinceLastCommit === null
                      ? "no activity found"
                      : `${risk.daysSinceLastCommit} days since last change`}
                  </span>
                )}
              </div>
              {risk ? (
                <ul>
                  {risk.reasons.map((reason, index) => (
                    <li key={`${component.id}-${index}`}>{reason}</li>
                  ))}
                </ul>
              ) : (
                <p>
                  Risk data is not available yet. Try refreshing after the sync
                  is complete.
                </p>
              )}
              <span className={`source-pill ${component.source}`}>
                {component.source === "manual"
                  ? "Manually maintained"
                  : "Auto-detected"}
              </span>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
