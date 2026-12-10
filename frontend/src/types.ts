export type Repository = {
  id: string;
  githubId: number;
  name: string;
  fullName: string;
  private: boolean;
  description: string | null;
  defaultBranch: string | null;
  syncStatus: "idle" | "running" | "failed" | "done";
  syncStartedAt: string | null;
  lastSyncedAt: string | null;
  syncError: string | null;
  installation: { accountLogin: string | null };
};

export type Component = {
  id: string;
  repositoryId: string;
  name: string;
  paths: string[];
  source: "auto" | "manual";
  excluded: boolean;
  deletedAt: string | null;
};

export type ComponentRisk = {
  componentId: string;
  componentName: string;
  riskModelVersion: number;
  contributorCount: number;
  activeContributorCount: number;
  topContributor: string | null;
  topContributorShare: number;
  matchingCommitCount: number;
  lastCommitAt: string | null;
  daysSinceLastCommit: number | null;
  riskLevel: "low" | "medium" | "high";
  reasons: string[];
};

export type SyncStatus = {
  status: Repository["syncStatus"];
  startedAt: string | null;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  latestRun: {
    id: string;
    status: Repository["syncStatus"];
    commitCount: number;
    fileCount: number;
    startedAt: string;
    finishedAt: string | null;
  } | null;
};
