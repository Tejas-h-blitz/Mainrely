import type { Express, Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import type { createAuth } from "../auth/auth.js";
import { getRequestSession } from "../auth/auth.js";
import { ApiError } from "../../http/errors.js";
import { requireOwnedRepository } from "../repos/ownership.js";
import { calculateComponentRisks } from "./riskEngine.js";
import { riskThresholds } from "./riskConfig.js";

type RiskRoutesOptions = {
  app: Express;
  auth: ReturnType<typeof createAuth>;
  database: PrismaClient;
};

async function requireUserId(
  auth: RiskRoutesOptions["auth"],
  request: Request,
) {
  const session = await getRequestSession(auth, request);
  if (!session?.user) {
    throw new ApiError(401, "UNAUTHENTICATED", "Authentication required");
  }
  return session.user.id;
}

function requireRepositoryId(request: Request) {
  const repositoryId = request.params.id;
  if (typeof repositoryId !== "string" || repositoryId.length === 0) {
    throw new ApiError(400, "INVALID_REPOSITORY_ID", "Invalid repository id");
  }
  return repositoryId;
}

export function registerRiskRoutes(options: RiskRoutesOptions) {
  const { app, auth, database } = options;

  app.get(
    "/api/repos/:id/risk",
    async (request: Request, response: Response) => {
      const ownerId = await requireUserId(auth, request);
      const repositoryId = requireRepositoryId(request);
      const repository = await requireOwnedRepository(
        database,
        ownerId,
        repositoryId,
      );
      if (repository.syncStatus !== "done") {
        throw new ApiError(
          409,
          "REPOSITORY_NOT_SYNCED",
          "Repository must finish syncing before risk can be calculated",
        );
      }

      const [components, commits] = await Promise.all([
        database.component.findMany({
          where: {
            repositoryId: repository.id,
            deletedAt: null,
            excluded: false,
          },
          orderBy: { name: "asc" },
          select: { id: true, name: true, paths: true },
        }),
        database.commit.findMany({
          where: { repositoryId: repository.id },
          orderBy: { committedAt: "asc" },
          select: {
            committedAt: true,
            authorLogin: true,
            files: { select: { path: true } },
          },
        }),
      ]);

      response.json({
        data: {
          riskModelVersion: riskThresholds.modelVersion,
          repositoryId: repository.id,
          calculatedAt: new Date().toISOString(),
          components: calculateComponentRisks(components, commits),
        },
      });
    },
  );
}
