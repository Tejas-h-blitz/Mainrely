import express from "express";
import cors from "cors";
import type { NextFunction, Request, Response } from "express";
import { toNodeHandler } from "better-auth/node";
import type { AppEnv } from "./env.js";
import { createAuth } from "./modules/auth/auth.js";
import { errorHandler } from "./http/errorHandler.js";
import { ApiError } from "./http/errors.js";
import { createGitHubApp } from "./modules/github/githubApp.js";
import { registerGitHubRoutes } from "./modules/github/routes.js";
import { prisma } from "./prisma.js";
import pino from "pino";
import type { Logger } from "pino";
import type { PrismaClient } from "@prisma/client";
import { InProcessSyncService } from "./modules/sync/syncService.js";
import type { SyncService } from "./modules/sync/syncService.js";
import { registerRepositoryRoutes } from "./modules/repos/routes.js";
import { registerComponentRoutes } from "./modules/components/routes.js";
import { registerRiskRoutes } from "./modules/risk/routes.js";

type AppDependencies = {
  database?: PrismaClient;
  logger?: Logger;
  syncService?: SyncService;
};

export function createApp(env: AppEnv, dependencies: AppDependencies = {}) {
  const app = express();
  const auth = createAuth(env);
  const githubApp = createGitHubApp(env);
  const database = dependencies.database ?? prisma;
  const logger = dependencies.logger ?? pino();
  const syncService =
    dependencies.syncService ??
    new InProcessSyncService(database, githubApp, logger);

  app.use(
    cors({
      origin: (origin, callback) => callback(null, origin === env.FRONTEND_URL),
      credentials: true,
    }),
  );

  app.get("/api/health", (_request: Request, response: Response) => {
    response.json({ status: "ok" });
  });

  registerGitHubRoutes({
    app,
    auth,
    prisma,
    githubApp,
    webhookSecret: env.GITHUB_APP_WEBHOOK_SECRET,
    appSlug: env.GITHUB_APP_SLUG,
    frontendUrl: env.FRONTEND_URL,
  });
  app.all("/api/auth/*splat", toNodeHandler(auth));
  app.use(express.json({ limit: "1mb" }));
  registerRepositoryRoutes({ app, auth, database, syncService });
  registerComponentRoutes({ app, auth, database });
  registerRiskRoutes({ app, auth, database });

  app.use((_request: Request, _response: Response, next: NextFunction) => {
    next(new ApiError(404, "NOT_FOUND", "Route not found"));
  });
  app.use(errorHandler);

  return app;
}
