import { prismaAdapter } from "better-auth/adapters/prisma";
import { betterAuth } from "better-auth";
import { fromNodeHeaders } from "better-auth/node";
import type { IncomingHttpHeaders } from "node:http";
import type { AppEnv } from "../../env.js";
import { prisma } from "../../prisma.js";

export function createAuth(env: AppEnv) {
  return betterAuth({
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: [env.FRONTEND_URL],
    emailAndPassword: {
      enabled: true,
    },
  });
}

export async function getRequestSession(
  auth: ReturnType<typeof createAuth>,
  request: { headers: IncomingHttpHeaders },
) {
  return auth.api.getSession({
    headers: fromNodeHeaders(request.headers as IncomingHttpHeaders),
  });
}
