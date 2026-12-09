import express from "express";
import type { NextFunction, Request, Response } from "express";
import { toNodeHandler } from "better-auth/node";
import type { AppEnv } from "./env.js";
import { createAuth } from "./modules/auth/auth.js";
import { errorHandler } from "./http/errorHandler.js";
import { ApiError } from "./http/errors.js";
import { createGitHubApp } from "./modules/github/githubApp.js";
import { registerGitHubRoutes } from "./modules/github/routes.js";
import { prisma } from "./prisma.js";

export function createApp(env: AppEnv) {
  const app = express();
  const auth = createAuth(env);
  const githubApp = createGitHubApp(env);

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

  app.use((_request: Request, _response: Response, next: NextFunction) => {
    next(new ApiError(404, "NOT_FOUND", "Route not found"));
  });
  app.use(errorHandler);

  return app;
}
