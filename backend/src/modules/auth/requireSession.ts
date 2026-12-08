import type { NextFunction, Request, Response } from "express";
import type { createAuth } from "./auth.js";
import { getRequestSession } from "./auth.js";
import { ApiError } from "../../http/errors.js";

export function requireSession(auth: ReturnType<typeof createAuth>) {
  return async (
    request: Request & { auth?: { userId: string } },
    _response: Response,
    next: NextFunction,
  ) => {
    try {
      const session = await getRequestSession(auth, request);
      if (!session?.user) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication required");
      }
      request.auth = { userId: session.user.id };
      next();
    } catch (error) {
      next(error);
    }
  };
}
