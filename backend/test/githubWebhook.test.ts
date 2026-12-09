import { createHmac } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/http/errorHandler.js";
import { registerGitHubRoutes } from "../src/modules/github/routes.js";

const webhookSecret = "test-webhook-secret-at-least-32-characters";

function createWebhookTestApp() {
  const app = express();
  const prisma = {
    installation: {
      upsert: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    repository: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    $transaction: vi.fn(),
  };

  registerGitHubRoutes({
    app,
    auth: {} as never,
    prisma: prisma as never,
    githubApp: {} as never,
    webhookSecret,
    appSlug: "mainrely",
    frontendUrl: "http://localhost:5173",
  });
  app.use(errorHandler);

  return { app, prisma };
}

function signature(payload: Buffer) {
  const digest = createHmac("sha256", webhookSecret)
    .update(payload)
    .digest("hex");
  return `sha256=${digest}`;
}

describe("POST /webhooks/github", () => {
  it("rejects requests with an invalid signature", async () => {
    const { app, prisma } = createWebhookTestApp();
    const payload = Buffer.from('{"action":"created"}');
    const response = await request(app)
      .post("/webhooks/github")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", "sha256=invalid")
      .send(payload);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_WEBHOOK_SIGNATURE");
    expect(prisma.installation.upsert).not.toHaveBeenCalled();
  });

  it("stores a signed installation-created event without assigning an owner", async () => {
    const { app, prisma } = createWebhookTestApp();
    const payload = Buffer.from(
      JSON.stringify({
        action: "created",
        installation: {
          id: 42,
          account: { id: 7, login: "octo-team" },
        },
      }),
    );
    const response = await request(app)
      .post("/webhooks/github")
      .set("content-type", "application/json")
      .set("x-github-event", "installation")
      .set("x-hub-signature-256", signature(payload))
      .send(payload.toString("utf8"));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ received: true });
    expect(prisma.installation.upsert).toHaveBeenCalledWith({
      where: { githubId: 42 },
      create: {
        githubId: 42,
        accountId: "7",
        accountLogin: "octo-team",
      },
      update: {
        accountId: "7",
        accountLogin: "octo-team",
      },
    });
  });

  describe("GET /api/github/setup", () => {
    it("claims the installation for the initiating user using one-time state", async () => {
      const app = express();
      const transaction = {
        verification: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        installation: {
          upsert: vi.fn().mockResolvedValue({}),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          findUnique: vi.fn().mockResolvedValue({ ownerId: "user-1" }),
        },
      };
      const prisma = {
        verification: {
          findFirst: vi.fn().mockResolvedValue({ id: "verification-1" }),
        },
        installation: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({ id: "db-install-1", ownerId: "user-1" }),
        },
        repository: {
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        $transaction: vi.fn((operation: unknown) => {
          if (typeof operation === "function") {
            return operation(transaction);
          }
          return Promise.all(operation as Promise<unknown>[]);
        }),
      };
      const octokit = {
        rest: {
          apps: {
            getInstallation: vi.fn().mockResolvedValue({
              data: { account: { id: 7, login: "octo-team" } },
            }),
            listReposAccessibleToInstallation: vi.fn(),
          },
        },
        paginate: vi.fn().mockResolvedValue([
          {
            id: 101,
            name: "project",
            full_name: "octo-team/project",
            private: true,
          },
        ]),
      };
      const githubApp = {
        getInstallationOctokit: vi.fn().mockResolvedValue(octokit),
      };
      const auth = {
        api: {
          getSession: vi.fn().mockResolvedValue({ user: { id: "user-1" } }),
        },
      };

      registerGitHubRoutes({
        app,
        auth: auth as never,
        prisma: prisma as never,
        githubApp: githubApp as never,
        webhookSecret,
        appSlug: "mainrely",
        frontendUrl: "http://localhost:5173",
      });
      app.use(errorHandler);

      const response = await request(app).get(
        `/api/github/setup?installation_id=42&state=${"a".repeat(64)}`,
      );

      expect(response.status).toBe(302);
      expect(response.headers.location).toBe("http://localhost:5173/dashboard");
      expect(prisma.verification.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ value: "user-1" }),
        }),
      );
      expect(transaction.verification.deleteMany).toHaveBeenCalled();
      expect(transaction.installation.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ ownerId: "user-1" }),
        }),
      );
    });
  });

  it("rejects malformed installation event payloads", async () => {
    const { app, prisma } = createWebhookTestApp();
    const payload = Buffer.from(
      JSON.stringify({ action: "created", installation: { id: "42" } }),
    );
    const response = await request(app)
      .post("/webhooks/github")
      .set("content-type", "application/json")
      .set("x-github-event", "installation")
      .set("x-hub-signature-256", signature(payload))
      .send(payload.toString("utf8"));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_WEBHOOK_PAYLOAD");
    expect(prisma.installation.upsert).not.toHaveBeenCalled();
  });
});
