import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/http/errorHandler.js";
import { registerComponentRoutes } from "../src/modules/components/routes.js";

function createHarness(options: {
  userId?: string;
  repository?: Record<string, unknown> | null;
  component?: Record<string, unknown> | null;
  existingComponents?: Array<Record<string, unknown>>;
  detectedPaths?: string[];
}) {
  const app = express();
  app.use(express.json());
  const database = {
    repository: {
      findFirst: vi.fn().mockResolvedValue(options.repository ?? null),
    },
    commitFile: {
      findMany: vi
        .fn()
        .mockResolvedValue(
          (options.detectedPaths ?? []).map((path) => ({ path })),
        ),
    },
    component: {
      findMany: vi.fn().mockResolvedValue(options.existingComponents ?? []),
      findFirst: vi.fn().mockResolvedValue(options.component ?? null),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      create: vi.fn().mockResolvedValue({
        id: "component-new",
        name: "manual",
        paths: ["src/manual/"],
        source: "manual",
      }),
      update: vi.fn().mockResolvedValue({
        id: "component-1",
        name: "renamed",
        paths: ["src/new/"],
        source: "manual",
      }),
    },
    $transaction: vi.fn(async (operation: unknown) => {
      if (typeof operation === "function") {
        return operation(database);
      }
      return Promise.all(operation as Promise<unknown>[]);
    }),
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

  registerComponentRoutes({
    app,
    auth: auth as never,
    database: database as never,
  });
  app.use(errorHandler);

  return { app, database };
}

describe("component routes", () => {
  it("detects and persists auto components after checking repository ownership", async () => {
    const { app, database } = createHarness({
      userId: "user-1",
      repository: { id: "repo-1", ownerId: "user-1" },
      detectedPaths: ["src/auth/login.ts", "src/index.ts"],
    });

    const response = await request(app).get("/api/repos/repo-1/components");

    expect(response.status).toBe(200);
    expect(database.repository.findFirst).toHaveBeenCalledWith({
      where: { id: "repo-1", ownerId: "user-1" },
    });
    expect(database.component.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            repositoryId: "repo-1",
            name: "src",
            paths: ["src/"],
            source: "auto",
          }),
        ],
        skipDuplicates: true,
      }),
    );
    expect(database.component.deleteMany).toHaveBeenCalled();
  });

  it("creates a manual component with validated path prefixes", async () => {
    const { app, database } = createHarness({
      userId: "user-1",
      repository: { id: "repo-1", ownerId: "user-1" },
    });

    const response = await request(app)
      .post("/api/repos/repo-1/components")
      .send({ name: "manual", paths: ["src/manual/", "src/manual/"] });

    expect(response.status).toBe(201);
    expect(database.component.create).toHaveBeenCalledWith({
      data: {
        repositoryId: "repo-1",
        name: "manual",
        paths: ["src/manual/"],
        source: "manual",
      },
    });
  });

  it("preserves manually edited components and deleted auto components during detection", async () => {
    const { app, database } = createHarness({
      userId: "user-1",
      repository: { id: "repo-1", ownerId: "user-1" },
      detectedPaths: ["src/auth/login.ts", "src/api/index.ts"],
      existingComponents: [
        { name: "src/auth", source: "manual", deletedAt: null },
        { name: "src/api", source: "auto", deletedAt: new Date() },
      ],
    });

    const response = await request(app).get("/api/repos/repo-1/components");

    expect(response.status).toBe(200);
    expect(database.component.createMany).not.toHaveBeenCalled();
    expect(database.component.updateMany).not.toHaveBeenCalled();
    expect(database.component.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          repositoryId: "repo-1",
          source: "auto",
          deletedAt: null,
        }),
      }),
    );
  });

  it("rejects unsafe path prefixes and scopes updates to the repository", async () => {
    const { app, database } = createHarness({
      userId: "user-1",
      repository: { id: "repo-1", ownerId: "user-1" },
    });

    const invalid = await request(app)
      .post("/api/repos/repo-1/components")
      .send({ name: "invalid", paths: ["../other-repo/"] });
    expect(invalid.status).toBe(400);

    const missing = await request(app)
      .patch("/api/repos/repo-1/components/component-from-another-repo")
      .send({ excluded: true });
    expect(missing.status).toBe(404);
    expect(database.component.findFirst).toHaveBeenCalledWith({
      where: {
        id: "component-from-another-repo",
        repositoryId: "repo-1",
      },
    });
  });

  it("marks edited components as manual and deletes only repository-owned components", async () => {
    const component = {
      id: "component-1",
      repositoryId: "repo-1",
      source: "auto",
    };
    const { app, database } = createHarness({
      userId: "user-1",
      repository: { id: "repo-1", ownerId: "user-1" },
      component,
    });

    const updated = await request(app)
      .patch("/api/repos/repo-1/components/component-1")
      .send({ name: "renamed", paths: ["src/new/"], excluded: true });
    expect(updated.status).toBe(200);
    expect(database.component.update).toHaveBeenNthCalledWith(1, {
      where: { id: "component-1" },
      data: {
        name: "renamed",
        paths: ["src/new/"],
        excluded: true,
        source: "manual",
        deletedAt: null,
      },
    });

    const deleted = await request(app).delete(
      "/api/repos/repo-1/components/component-1",
    );
    expect(deleted.status).toBe(204);
    expect(database.component.update).toHaveBeenNthCalledWith(2, {
      where: { id: "component-1" },
      data: { deletedAt: expect.any(Date) },
    });
  });
});
