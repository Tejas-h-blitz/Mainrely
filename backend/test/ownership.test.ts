import { describe, expect, it, vi } from "vitest";
import { requireOwnedRepository } from "../src/modules/repos/ownership.js";

describe("requireOwnedRepository", () => {
  it("returns a repository owned by the authenticated user", async () => {
    const repository = { id: "repo-1", ownerId: "user-1" };
    const prisma = {
      repository: {
        findFirst: vi.fn().mockResolvedValue(repository),
      },
    };

    await expect(
      requireOwnedRepository(prisma as never, "user-1", "repo-1"),
    ).resolves.toBe(repository);
  });

  it("rejects a repository owned by another user", async () => {
    const prisma = {
      repository: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };

    await expect(
      requireOwnedRepository(prisma as never, "user-1", "repo-2"),
    ).rejects.toMatchObject({
      status: 404,
      code: "REPOSITORY_NOT_FOUND",
    });
  });
});
