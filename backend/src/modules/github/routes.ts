import type { Express, Request, Response } from "express";
import express from "express";
import type { App } from "@octokit/app";
import { Octokit } from "@octokit/rest";
import type { PrismaClient } from "@prisma/client";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { createAuth } from "../auth/auth.js";
import { getRequestSession } from "../auth/auth.js";
import { ApiError } from "../../http/errors.js";
import { verifyGitHubSignature } from "./signature.js";
import { refreshInstallationRepositories } from "./githubApp.js";

type GitHubRoutesOptions = {
  app: Express;
  auth: ReturnType<typeof createAuth>;
  prisma: PrismaClient;
  githubApp: App;
  webhookSecret: string;
  appSlug: string;
  frontendUrl: string;
};

const installationAccountSchema = z
  .object({
    id: z.number().int().positive(),
    login: z.string().optional(),
  })
  .nullable()
  .optional();

const installationEventSchema = z.object({
  action: z.string(),
  installation: z.object({
    id: z.number().int().positive(),
    account: installationAccountSchema,
  }),
});

const installationRepositoriesEventSchema = z.object({
  installation: z.object({
    id: z.number().int().positive(),
    account: installationAccountSchema,
  }),
});

export function registerGitHubRoutes(options: GitHubRoutesOptions) {
  const { app, auth, prisma, githubApp, webhookSecret, appSlug, frontendUrl } =
    options;

  app.get(
    "/api/github/install-url",
    async (request: Request, response: Response) => {
      const session = await getRequestSession(auth, request);
      if (!session?.user) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication required");
      }
      const state = randomBytes(32).toString("hex");
      await prisma.verification.create({
        data: {
          id: randomUUID(),
          identifier: `github-install:${state}`,
          value: session.user.id,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      });
      const installUrl = new URL(
        `https://github.com/apps/${encodeURIComponent(appSlug)}/installations/new`,
      );
      installUrl.searchParams.set("state", state);
      response.json({
        url: installUrl.toString(),
      });
    },
  );

  app.get("/api/github/setup", async (request: Request, response: Response) => {
    const session = await getRequestSession(auth, request);
    if (!session?.user) {
      throw new ApiError(401, "UNAUTHENTICATED", "Authentication required");
    }

    const installationId = Number(request.query.installation_id);
    const state = request.query.state;
    if (!Number.isInteger(installationId) || installationId <= 0) {
      throw new ApiError(
        400,
        "INVALID_INSTALLATION",
        "Invalid installation id",
      );
    }
    if (typeof state !== "string" || !/^[a-f0-9]{64}$/.test(state)) {
      throw new ApiError(
        400,
        "INVALID_INSTALLATION_STATE",
        "Invalid installation state",
      );
    }

    const stateRecord = await prisma.verification.findFirst({
      where: {
        identifier: `github-install:${state}`,
        value: session.user.id,
        expiresAt: { gt: new Date() },
      },
    });
    if (!stateRecord) {
      throw new ApiError(
        403,
        "INVALID_INSTALLATION_STATE",
        "Installation state expired or invalid",
      );
    }

    const octokit = (await githubApp.getInstallationOctokit(
      installationId,
    )) as Octokit;
    const { data: installation } = await octokit.rest.apps.getInstallation({
      installation_id: installationId,
    });

    const existing = await prisma.installation.findUnique({
      where: { githubId: installationId },
    });
    if (existing?.ownerId && existing.ownerId !== session.user.id) {
      throw new ApiError(
        409,
        "INSTALLATION_ALREADY_CLAIMED",
        "This GitHub installation is already linked to another user",
      );
    }

    const accountLogin =
      installation.account && "login" in installation.account
        ? installation.account.login
        : null;
    await prisma.$transaction(async (transaction) => {
      const consumedState = await transaction.verification.deleteMany({
        where: {
          id: stateRecord.id,
          value: session.user.id,
          expiresAt: { gt: new Date() },
        },
      });
      if (consumedState.count !== 1) {
        throw new ApiError(
          403,
          "INVALID_INSTALLATION_STATE",
          "Installation state expired or already used",
        );
      }

      await transaction.installation.upsert({
        where: { githubId: installationId },
        create: {
          githubId: installationId,
          accountId: String(installation.account?.id ?? 0),
          accountLogin,
          ownerId: session.user.id,
        },
        update: {
          accountId: String(installation.account?.id ?? 0),
          accountLogin,
        },
      });
      await transaction.installation.updateMany({
        where: { githubId: installationId, ownerId: null },
        data: { ownerId: session.user.id },
      });

      const linked = await transaction.installation.findUnique({
        where: { githubId: installationId },
        select: { ownerId: true },
      });
      if (linked?.ownerId !== session.user.id) {
        throw new ApiError(
          409,
          "INSTALLATION_ALREADY_CLAIMED",
          "This GitHub installation is already linked to another user",
        );
      }
    });
    await refreshInstallationRepositories(
      githubApp,
      installationId,
      session.user.id,
      prisma,
    );

    response.redirect(new URL("/dashboard", frontendUrl).toString());
  });

  app.post(
    "/webhooks/github",
    express.raw({ type: "application/json", limit: "1mb" }),
    async (request: Request, response: Response) => {
      const payload = Buffer.isBuffer(request.body)
        ? request.body
        : Buffer.from("");
      const signature = request.get("x-hub-signature-256");
      if (!verifyGitHubSignature(webhookSecret, signature, payload)) {
        throw new ApiError(
          401,
          "INVALID_WEBHOOK_SIGNATURE",
          "Invalid webhook signature",
        );
      }

      const event = request.get("x-github-event");
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(payload.toString("utf8")) as Record<string, unknown>;
      } catch {
        throw new ApiError(
          400,
          "INVALID_WEBHOOK_PAYLOAD",
          "Webhook body must be valid JSON",
        );
      }

      if (event === "installation") {
        const parsed = installationEventSchema.safeParse(body);
        if (!parsed.success) {
          throw new ApiError(
            400,
            "INVALID_WEBHOOK_PAYLOAD",
            "Invalid installation event payload",
          );
        }
        const { action, installation } = parsed.data;
        const accountLogin = installation.account?.login ?? null;

        if (action === "deleted") {
          await prisma.installation.deleteMany({
            where: { githubId: installation.id },
          });
        } else if (
          action === "created" ||
          action === "suspended" ||
          action === "unsuspended"
        ) {
          await prisma.installation.upsert({
            where: { githubId: installation.id },
            create: {
              githubId: installation.id,
              accountId: String(installation.account?.id ?? 0),
              accountLogin,
            },
            update: {
              accountId: String(installation.account?.id ?? 0),
              accountLogin,
            },
          });
        }
      }

      if (event === "installation_repositories") {
        const parsed = installationRepositoriesEventSchema.safeParse(body);
        if (!parsed.success) {
          throw new ApiError(
            400,
            "INVALID_WEBHOOK_PAYLOAD",
            "Invalid installation repositories payload",
          );
        }
        const { installation } = parsed.data;
        await prisma.installation.upsert({
          where: { githubId: installation.id },
          create: {
            githubId: installation.id,
            accountId: String(installation.account?.id ?? 0),
            accountLogin: installation.account?.login ?? null,
          },
          update: {
            accountId: String(installation.account?.id ?? 0),
            accountLogin: installation.account?.login ?? null,
          },
        });
        const stored = await prisma.installation.findUnique({
          where: { githubId: installation.id },
        });
        if (stored?.ownerId) {
          await refreshInstallationRepositories(
            githubApp,
            installation.id,
            stored.ownerId,
            prisma,
          );
        }
      }

      response.status(200).json({ received: true });
    },
  );
}
