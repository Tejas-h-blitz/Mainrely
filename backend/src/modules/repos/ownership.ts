import type { PrismaClient } from "@prisma/client";
import { ApiError } from "../../http/errors.js";

export async function requireOwnedRepository(
  prisma: Pick<PrismaClient, "repository">,
  ownerId: string,
  repositoryId: string,
) {
  const repository = await prisma.repository.findFirst({
    where: { id: repositoryId, ownerId },
  });

  if (!repository) {
    throw new ApiError(404, "REPOSITORY_NOT_FOUND", "Repository not found");
  }

  return repository;
}

export async function listOwnedRepositories(
  prisma: Pick<PrismaClient, "repository">,
  ownerId: string,
) {
  return prisma.repository.findMany({
    where: { ownerId },
    include: { installation: { select: { accountLogin: true } } },
    orderBy: { name: "asc" },
  });
}
