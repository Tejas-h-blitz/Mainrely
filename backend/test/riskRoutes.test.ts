import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/http/errorHandler.js";
import { registerRiskRoutes } from "../src/modules/risk/routes.js";

function createHarness(options: {
  userId?: string;
  repository?: Record<string, unknown> | null;
  components?: Array<Record<string, unknown>>;
  commits?: Array<Record<string, unknown>>;
}) {
  const app = express();
  const database = {
    repository: {
      findFirst: vi.fn().mockResolvedValue(options.repository ?? null),
    },
    component: {
      findMany: vi.fn().mockResolvedValue(options.components ?? []),
    },
    commit: {
      findMany: vi.fn().mockResolvedValue(options.commits ?? []),
    },
  };
  const auth = {
    api: {
      getSession: vi
        .fn()
        .mockResolvedValue(
          options.userId ? { user: { id: options.userId } } : null,
        ),
    },
  };

  registerRiskRoutes({
    app,
    auth: auth as never,
    database: database as never,
  });
  app.use(errorHandler);

  return { app, database };
}

describe("GET /api/repos/:id/risk", () => {
  it("returns explainable risk only for non-excluded components in the owned synced repository", async () => {
    const { app, database } = createHarness({
      userId: "user-1",
      repository: {
        id: "repo-1",
        ownerId: "user-1",
        syncStatus: "done",
      },
      components: [{ id: "component-1", name: "src/api", paths: ["src/api/"] }],
      commits: [
        {
          authorLogin: "octocat",
          committedAt: new Date("2026-12-09T12:00:00.000Z"),
          files: [{ path: "src/api/handler.ts" }],
        },
      ],
    });

    const response = await request(app).get("/api/repos/repo-1/risk");

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      riskModelVersion: 1,
      repositoryId: "repo-1",
      components: [
        {
          componentId: "component-1",
          componentName: "src/api",
          contributorCount: 1,
          topContributor: "octocat",
          riskLevel: "high",
        },
      ],
    });
    expect(
      response.body.data.components[0].reasons.some((reason: string) =>
        reason.includes("Only 1 known contributor is recorded"),
      ),
    ).toBe(true);
    expect(database.component.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { repositoryId: "repo-1", deletedAt: null, excluded: false },
      }),
    );
    expect(database.commit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { repositoryId: "repo-1" } }),
    );
  });

  it("does not read commits if the repository is not owned", async () => {
    const { app, database } = createHarness({
      userId: "other-user",
      repository: null,
    });

    const response = await request(app).get("/api/repos/repo-1/risk");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("REPOSITORY_NOT_FOUND");
    expect(database.commit.findMany).not.toHaveBeenCalled();
  });

  it("requires a successful sync before risk calculation", async () => {
    const { app, database } = createHarness({
      userId: "user-1",
      repository: { id: "repo-1", ownerId: "user-1", syncStatus: "running" },
    });

    const response = await request(app).get("/api/repos/repo-1/risk");

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("REPOSITORY_NOT_SYNCED");
    expect(database.component.findMany).not.toHaveBeenCalled();
    expect(database.commit.findMany).not.toHaveBeenCalled();
  });

  it("requires authentication", async () => {
    const { app, database } = createHarness({});

    const response = await request(app).get("/api/repos/repo-1/risk");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
    expect(database.repository.findFirst).not.toHaveBeenCalled();
  });
});
