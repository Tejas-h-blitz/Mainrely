import { riskThresholds } from "./riskConfig.js";

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export type RiskFile = {
  path: string;
};

export type RiskCommit = {
  committedAt: Date | string;
  authorLogin: string | null;
  files: readonly RiskFile[];
};

export type RiskComponent = {
  id: string;
  name: string;
  paths: readonly string[];
};

export type RiskLevel = "low" | "medium" | "high";

export type ComponentRisk = {
  componentId: string;
  componentName: string;
  riskModelVersion: typeof riskThresholds.modelVersion;
  contributorCount: number;
  activeContributorCount: number;
  topContributor: string | null;
  topContributorShare: number;
  matchingCommitCount: number;
  lastCommitAt: string | null;
  daysSinceLastCommit: number | null;
  riskLevel: RiskLevel;
  reasons: string[];
};

type WeightedCommit = {
  authorLogin: string | null;
  committedAt: Date;
  weight: number;
};

function isPathInComponent(filePath: string, prefix: string) {
  const normalizedPath = filePath.replace(/\\/g, "/");
  const normalizedPrefix = prefix.replace(/\\/g, "/");
  if (
    !normalizedPath ||
    !normalizedPrefix ||
    normalizedPrefix.startsWith("/")
  ) {
    return false;
  }

  const directoryPrefix = normalizedPrefix.endsWith("/")
    ? normalizedPrefix
    : `${normalizedPrefix}/`;
  return (
    normalizedPath === normalizedPrefix ||
    normalizedPath.startsWith(directoryPrefix)
  );
}

function toValidDate(value: Date | string): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function percentage(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function scoreComponent(
  component: RiskComponent,
  commits: readonly RiskCommit[],
  asOf: Date,
): ComponentRisk {
  const componentCommits: WeightedCommit[] = [];

  for (const commit of commits) {
    const committedAt = toValidDate(commit.committedAt);
    if (
      !committedAt ||
      !commit.files.some((file) =>
        component.paths.some((prefix) => isPathInComponent(file.path, prefix)),
      )
    ) {
      continue;
    }

    const ageDays = Math.max(
      0,
      (asOf.getTime() - committedAt.getTime()) / DAY_IN_MILLISECONDS,
    );
    componentCommits.push({
      authorLogin: commit.authorLogin,
      committedAt,
      weight: 2 ** (-ageDays / riskThresholds.decayHalfLifeDays),
    });
  }

  const contributorWeights = new Map<string, number>();
  const activeContributors = new Set<string>();
  const activeSince =
    asOf.getTime() - riskThresholds.activeWindowDays * DAY_IN_MILLISECONDS;

  for (const commit of componentCommits) {
    if (!commit.authorLogin) {
      continue;
    }
    contributorWeights.set(
      commit.authorLogin,
      (contributorWeights.get(commit.authorLogin) ?? 0) + commit.weight,
    );
    if (commit.committedAt.getTime() >= activeSince) {
      activeContributors.add(commit.authorLogin);
    }
  }

  const rankedContributors = [...contributorWeights.entries()].sort(
    ([loginA, weightA], [loginB, weightB]) =>
      weightB - weightA || loginA.localeCompare(loginB),
  );
  const totalWeight = rankedContributors.reduce(
    (total, [, weight]) => total + weight,
    0,
  );
  const topContributor = rankedContributors[0]?.[0] ?? null;
  const topContributorShare =
    totalWeight > 0 ? (rankedContributors[0]?.[1] ?? 0) / totalWeight : 0;
  const latestCommit = componentCommits.reduce<Date | null>(
    (latest, commit) =>
      !latest || commit.committedAt > latest ? commit.committedAt : latest,
    null,
  );
  const daysSinceLastCommit = latestCommit
    ? Math.max(
        0,
        Math.floor(
          (asOf.getTime() - latestCommit.getTime()) / DAY_IN_MILLISECONDS,
        ),
      )
    : null;

  const reasons: string[] = [];
  let riskLevel: RiskLevel = "low";

  if (componentCommits.length === 0) {
    riskLevel = "high";
    reasons.push(
      "No synced commits touched this component, so maintainer coverage cannot be verified (0 matching commits).",
    );
  } else if (contributorWeights.size === 0) {
    riskLevel = "high";
    reasons.push(
      `${componentCommits.length} matching commits have no recognized GitHub author, so maintainer coverage cannot be verified.`,
    );
  } else if (
    contributorWeights.size <= riskThresholds.highMaxContributorCount
  ) {
    riskLevel = "high";
    reasons.push(
      `Only ${contributorWeights.size} known contributor is recorded across ${componentCommits.length} matching commits; there is no second recorded maintainer.`,
    );
  }

  if (
    topContributor &&
    topContributorShare >= riskThresholds.highTopContributorShare
  ) {
    riskLevel = "high";
    reasons.push(
      `Top contributor @${topContributor} accounts for ${percentage(topContributorShare)} of time-decayed contribution weight (high-risk threshold: ${percentage(riskThresholds.highTopContributorShare)}; half-life: ${riskThresholds.decayHalfLifeDays} days).`,
    );
  } else if (
    topContributor &&
    topContributorShare >= riskThresholds.mediumTopContributorShare
  ) {
    if (riskLevel === "low") {
      riskLevel = "medium";
    }
    reasons.push(
      `Top contributor @${topContributor} accounts for ${percentage(topContributorShare)} of time-decayed contribution weight (medium-risk threshold: ${percentage(riskThresholds.mediumTopContributorShare)}; half-life: ${riskThresholds.decayHalfLifeDays} days).`,
    );
  } else if (topContributor) {
    reasons.push(
      `${contributorWeights.size} contributors share the work; the top share is ${percentage(topContributorShare)}, below the ${percentage(riskThresholds.mediumTopContributorShare)} concentration threshold.`,
    );
  }

  if (
    daysSinceLastCommit !== null &&
    daysSinceLastCommit >= riskThresholds.highStaleDays
  ) {
    riskLevel = "high";
    reasons.push(
      `The latest matching commit was ${daysSinceLastCommit} days ago (high staleness threshold: ${riskThresholds.highStaleDays} days).`,
    );
  } else if (
    daysSinceLastCommit !== null &&
    daysSinceLastCommit >= riskThresholds.mediumStaleDays
  ) {
    if (riskLevel === "low") {
      riskLevel = "medium";
    }
    reasons.push(
      `The latest matching commit was ${daysSinceLastCommit} days ago (medium staleness threshold: ${riskThresholds.mediumStaleDays} days).`,
    );
  }

  reasons.push(
    `${activeContributors.size} of ${contributorWeights.size} known contributors were active in the last ${riskThresholds.activeWindowDays} days.`,
  );

  if (riskLevel === "low" && componentCommits.length > 0) {
    reasons.push(
      `${componentCommits.length} matching commits from ${contributorWeights.size} known contributors show no concentration or staleness threshold exceeded.`,
    );
  }

  return {
    componentId: component.id,
    componentName: component.name,
    riskModelVersion: riskThresholds.modelVersion,
    contributorCount: contributorWeights.size,
    activeContributorCount: activeContributors.size,
    topContributor,
    topContributorShare,
    matchingCommitCount: componentCommits.length,
    lastCommitAt: latestCommit?.toISOString() ?? null,
    daysSinceLastCommit,
    riskLevel,
    reasons,
  };
}

export function calculateComponentRisks(
  components: readonly RiskComponent[],
  commits: readonly RiskCommit[],
  asOf: Date = new Date(),
): ComponentRisk[] {
  return components.map((component) =>
    scoreComponent(component, commits, asOf),
  );
}
