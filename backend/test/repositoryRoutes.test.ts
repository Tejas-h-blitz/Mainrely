import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/http/errorHandler.js";
import { registerRepositoryRoutes } from "../src/modules/repos/routes.js";

function createRoutesHarness(options: {
  userId?: string;
  repository?: Record<string, unknown> | null;
}) {
  const app = express();
  const repository = options.repository ?? null;
  const database = {
    repository: {
      findMany: vi
        .fn()
        .mockResolvedValue([{ id: "repo-1", ownerId: "user-1" }]),
      findFirst: vi.fn().mockResolvedValue(repository),
    },
    syncRun: {
      findFirst: vi.fn().mockResolvedValue({ id: "run-1", status: "done" }),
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
  const syncService = {
    start: vi.fn().mockResolvedValue({ id: "run-2", status: "running" }),
  };

  registerRepositoryRoutes({
    app,
    auth: auth as never,
    database: database as never,
    syncService,
  });
  app.use(errorHandler);

  return { app, database, syncService };
}

describe("repository routes", () => {
  it("lists only repositories belonging to the authenticated user", async () => {
    const { app, database } = createRoutesHarness({ userId: "user-1" });

    const response = await request(app).get("/api/repos");

    expect(response.status).toBe(200);
    expect(database.repository.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: "user-1" } }),
    );
  });

  it("starts sync only through the authenticated user's service scope", async () => {
    const { app, syncService } = createRoutesHarness({ userId: "user-1" });

    const response = await request(app).post("/api/repos/repo-1/sync");

    expect(response.status).toBe(202);
    expect(response.body.data).toMatchObject({
      id: "run-2",
      status: "running",
    });
    expect(syncService.start).toHaveBeenCalledWith("repo-1", "user-1");
  });

  it("returns status only after verifying repository ownership", async () => {
    const repository = {
      id: "repo-1",
      ownerId: "user-1",
      syncStatus: "done",
      syncStartedAt: new Date("2026-12-10T10:00:00Z"),
      lastSyncedAt: new Date("2026-12-10T10:05:00Z"),
      syncError: null,
    };
    const { app, database } = createRoutesHarness({
      userId: "user-1",
      repository,
    });

    const response = await request(app).get("/api/repos/repo-1/sync");

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: "done",
      latestRun: { id: "run-1", status: "done" },
    });
    expect(database.repository.findFirst).toHaveBeenCalledWith({
      where: { id: "repo-1", ownerId: "user-1" },
    });
    expect(database.syncRun.findFirst).toHaveBeenCalledWith({
      where: { repositoryId: "repo-1" },
      orderBy: { startedAt: "desc" },
    });
  });

  it("requires authentication before listing repositories", async () => {
    const { app, database } = createRoutesHarness({});

    const response = await request(app).get("/api/repos");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
    expect(database.repository.findMany).not.toHaveBeenCalled();
  });

  it("does not query sync run details when repository ownership fails", async () => {
    const { app, database } = createRoutesHarness({
      userId: "user-1",
      repository: null,
    });

    const response = await request(app).get("/api/repos/other-repo/sync");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("REPOSITORY_NOT_FOUND");
    expect(database.syncRun.findFirst).not.toHaveBeenCalled();
  });
});
