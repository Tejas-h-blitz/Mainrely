import express from "express";
import type { NextFunction, Request, Response } from "express";
import { toNodeHandler } from "better-auth/node";
import type { AppEnv } from "./env.js";
import { createAuth } from "./modules/auth/auth.js";
import { errorHandler } from "./http/errorHandler.js";
import { ApiError } from "./http/errors.js";

export function createApp(env: AppEnv) {
  const app = express();
  const auth = createAuth(env);

  app.get("/api/health", (_request: Request, response: Response) => {
    response.json({ status: "ok" });
  });

  app.all("/api/auth/*splat", toNodeHandler(auth));

  app.use((_request: Request, _response: Response, next: NextFunction) => {
    next(new ApiError(404, "NOT_FOUND", "Route not found"));
  });
  app.use(errorHandler);

  return app;
}
