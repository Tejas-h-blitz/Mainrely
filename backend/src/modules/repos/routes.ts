import type { Express, Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import type { createAuth } from "../auth/auth.js";
import { getRequestSession } from "../auth/auth.js";
import { ApiError } from "../../http/errors.js";
import { listOwnedRepositories, requireOwnedRepository } from "./ownership.js";
import type { SyncService } from "../sync/syncService.js";

type RepositoryRoutesOptions = {
  app: Express;
  auth: ReturnType<typeof createAuth>;
  database: PrismaClient;
  syncService: SyncService;
};

async function requireUserId(
  auth: RepositoryRoutesOptions["auth"],
  request: Request,
) {
  const session = await getRequestSession(auth, request);
  if (!session?.user) {
    throw new ApiError(401, "UNAUTHENTICATED", "Authentication required");
  }
  return session.user.id;
}

export function registerRepositoryRoutes(options: RepositoryRoutesOptions) {
  const { app, auth, database, syncService } = options;

  app.get("/api/repos", async (request: Request, response: Response) => {
    const ownerId = await requireUserId(auth, request);
    const repositories = await listOwnedRepositories(database, ownerId);
    response.json({ data: repositories });
  });

  app.post(
    "/api/repos/:id/sync",
    async (request: Request, response: Response) => {
      const ownerId = await requireUserId(auth, request);
      const repositoryId = requireRepositoryId(request);
      const run = await syncService.start(repositoryId, ownerId);
      response.status(202).json({ data: run });
    },
  );

  app.get(
    "/api/repos/:id/sync",
    async (request: Request, response: Response) => {
      const ownerId = await requireUserId(auth, request);
      const repository = await requireOwnedRepository(
        database,
        ownerId,
        requireRepositoryId(request),
      );
      const latestRun = await database.syncRun.findFirst({
        where: { repositoryId: repository.id },
        orderBy: { startedAt: "desc" },
      });

      response.json({
        data: {
          status: repository.syncStatus,
          startedAt: repository.syncStartedAt,
          lastSyncedAt: repository.lastSyncedAt,
          errorMessage: repository.syncError,
          latestRun,
        },
      });
    },
  );
}

function requireRepositoryId(request: Request) {
  const repositoryId = request.params.id;
  if (typeof repositoryId !== "string" || repositoryId.length === 0) {
    throw new ApiError(400, "INVALID_REPOSITORY_ID", "Invalid repository id");
  }
  return repositoryId;
}
