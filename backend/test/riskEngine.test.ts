import { describe, expect, it } from "vitest";
import { riskThresholds } from "../src/modules/risk/riskConfig.js";
import {
  calculateComponentRisks,
  type RiskCommit,
  type RiskComponent,
} from "../src/modules/risk/riskEngine.js";

const asOf = new Date("2026-12-10T12:00:00.000Z");
const components: RiskComponent[] = [
  { id: "component-1", name: "src/api", paths: ["src/api/"] },
];

function commit(
  authorLogin: string | null,
  daysAgo: number,
  path = "src/api/handler.ts",
): RiskCommit {
  return {
    authorLogin,
    committedAt: new Date(asOf.getTime() - daysAgo * 24 * 60 * 60 * 1000),
    files: [{ path }],
  };
}

describe("calculateComponentRisks", () => {
  it("reports single-contributor components as high risk with an explanation", () => {
    const [risk] = calculateComponentRisks(
      components,
      [commit("octocat", 2), commit("octocat", 1)],
      asOf,
    );

    expect(risk).toMatchObject({
      riskModelVersion: 1,
      contributorCount: 1,
      activeContributorCount: 1,
      topContributor: "octocat",
      topContributorShare: 1,
      riskLevel: "high",
    });
    expect(risk?.reasons.join(" ")).toContain(
      "Only 1 known contributor is recorded across 2 matching commits",
    );
    expect(risk?.reasons.join(" ")).toContain("100.0%");
  });

  it("scores two balanced contributors as low risk", () => {
    const [risk] = calculateComponentRisks(
      components,
      [commit("octocat", 1), commit("hubot", 1)],
      asOf,
    );

    expect(risk).toMatchObject({
      contributorCount: 2,
      activeContributorCount: 2,
      topContributorShare: 0.5,
      riskLevel: "low",
    });
    expect(risk?.reasons.join(" ")).toContain(
      "below the 55.0% concentration threshold",
    );
  });

  it("detects concentrated but recently active work using time decay", () => {
    const commits = [
      ...Array.from({ length: 8 }, () => commit("octocat", 90)),
      commit("hubot", 0),
    ];
    const [risk] = calculateComponentRisks(components, commits, asOf);

    expect(risk?.riskLevel).toBe("high");
    expect(risk?.activeContributorCount).toBe(2);
    expect(risk?.topContributor).toBe("octocat");
    expect(risk?.topContributorShare).toBeCloseTo(0.8);
    expect(risk?.reasons.join(" ")).toContain("high-risk threshold: 75.0%");
  });

  it("detects stale components with zero contributors active in the recent window", () => {
    const [risk] = calculateComponentRisks(
      components,
      [commit("octocat", 200)],
      asOf,
    );

    expect(risk?.riskLevel).toBe("high");
    expect(risk?.activeContributorCount).toBe(0);
    expect(risk?.daysSinceLastCommit).toBe(200);
    expect(risk?.reasons.join(" ")).toContain(
      `high staleness threshold: ${riskThresholds.highStaleDays} days`,
    );
  });

  it("matches exact paths and directory boundaries, not similarly prefixed siblings", () => {
    const [risk] = calculateComponentRisks(
      components,
      [
        commit("api-maintainer", 1, "src/api/index.ts"),
        commit("unrelated", 1, "src/api-client/index.ts"),
      ],
      asOf,
    );

    expect(risk?.matchingCommitCount).toBe(1);
    expect(risk?.contributorCount).toBe(1);
  });

  it("returns an explicit high-risk explanation when no synced commit matches", () => {
    const [risk] = calculateComponentRisks(
      components,
      [commit("octocat", 1, "src/web/index.ts")],
      asOf,
    );

    expect(risk?.riskLevel).toBe("high");
    expect(risk?.matchingCommitCount).toBe(0);
    expect(risk?.reasons[0]).toContain("0 matching commits");
  });
});
