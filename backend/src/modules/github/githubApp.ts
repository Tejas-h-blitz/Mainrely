import { App } from "@octokit/app";
import { Octokit } from "@octokit/rest";
import type { PrismaClient } from "@prisma/client";
import type { AppEnv } from "../../env.js";
import { prisma } from "../../prisma.js";

export function createGitHubApp(env: AppEnv) {
  return new App({
    appId: env.GITHUB_APP_ID,
    privateKey: env.GITHUB_APP_PRIVATE_KEY.replace(/\\n/g, "\n"),
    webhooks: { secret: env.GITHUB_APP_WEBHOOK_SECRET },
  });
}

export async function refreshInstallationRepositories(
  app: App,
  installationId: number,
  ownerId: string,
  database: PrismaClient = prisma,
) {
  const installation = await database.installation.findUnique({
    where: { githubId: installationId },
  });
  if (!installation?.ownerId) {
    return;
  }

  const octokit = (await app.getInstallationOctokit(installationId)) as Octokit;
  const repositories = await octokit.paginate(
    octokit.rest.apps.listReposAccessibleToInstallation,
    { per_page: 100 },
  );

  await database.$transaction([
    database.repository.deleteMany({
      where: { installationId: installation.id },
    }),
    database.repository.createMany({
      data: repositories.map((repository) => ({
        githubId: repository.id,
        name: repository.name,
        fullName: repository.full_name,
        private: repository.private,
        ownerId,
        installationId: installation.id,
      })),
      skipDuplicates: true,
    }),
  ]);
}
