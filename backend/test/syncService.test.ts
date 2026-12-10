import { describe, expect, it, vi } from "vitest";
import { InProcessSyncService } from "../src/modules/sync/syncService.js";

const committedAt = new Date().toISOString();

function createSyncHarness(options: {
  pageData: (
    page: number,
  ) => Array<{ sha: string; commit: { committer: { date: string } } }>;
  getCommit?: (sha: string, page: number) => unknown;
}) {
  const repository = {
    id: "repo-db-id",
    githubId: 7,
    fullName: "octo-team/project",
    installationId: "installation-db-id",
  };
  const run = {
    id: "sync-run-id",
    repositoryId: repository.id,
    status: "running",
  };
  const transaction = {
    repository: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      update: vi.fn().mockResolvedValue(repository),
    },
    syncRun: {
      create: vi.fn().mockResolvedValue(run),
      update: vi.fn().mockResolvedValue(run),
    },
    commit: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi
        .fn()
        .mockImplementation(({ where }: { where: { sha: { in: string[] } } }) =>
          where.sha.in.map((sha) => ({ id: `id-${sha}`, sha })),
        ),
    },
    commitFile: {
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    contributor: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi
        .fn()
        .mockResolvedValue([{ id: "contributor-id", login: "octocat" }]),
    },
  };

  const database = {
    repository: {
      findFirst: vi.fn().mockResolvedValue(repository),
      update: transaction.repository.update,
    },
    installation: {
      findUnique: vi.fn().mockResolvedValue({ githubId: 70 }),
    },
    syncRun: transaction.syncRun,
    $transaction: vi.fn((operation: unknown) => {
      if (Array.isArray(operation)) {
        return Promise.all(operation as Promise<unknown>[]);
      }
      if (typeof operation === "function") {
        return operation(transaction);
      }
      throw new Error("Unsupported transaction operation");
    }),
  };

  const octokit = {
    rest: {
      repos: {
        get: vi.fn().mockResolvedValue({
          data: {
            name: "project",
            full_name: "octo-team/project",
            private: true,
            description: "Test repository",
            default_branch: "main",
          },
          headers: { "x-ratelimit-remaining": "499" },
        }),
        listCommits: vi
          .fn()
          .mockImplementation(({ page }: { page: number }) => ({
            data: options.pageData(page),
            headers: { "x-ratelimit-remaining": "498" },
          })),
        getCommit: vi
          .fn()
          .mockImplementation(
            ({ ref, page }: { ref: string; page: number }) => ({
              data: options.getCommit?.(ref, page) ?? {
                sha: ref,
                author: { login: "octocat" },
                commit: {
                  author: { date: committedAt },
                  committer: { date: committedAt },
                },
                files: [
                  { filename: "src/index.ts", additions: 3, deletions: 1 },
                ],
              },
              headers: { "x-ratelimit-remaining": "497" },
            }),
          ),
      },
    },
  };
  const githubApp = {
    getInstallationOctokit: vi.fn().mockResolvedValue(octokit),
  };
  const logger = { info: vi.fn(), error: vi.fn() };
  const service = new InProcessSyncService(
    database as never,
    githubApp as never,
    logger as never,
  );

  return { service, database, transaction, octokit, logger };
}

function summary(sha: string) {
  return {
    sha,
    author: { login: "octocat" },
    commit: { author: { date: committedAt }, committer: { date: committedAt } },
  };
}

describe("InProcessSyncService", () => {
  it("fetches metadata and changed files, then stores a successful run", async () => {
    const harness = createSyncHarness({
      pageData: (page) => (page === 1 ? [summary("commit-1")] : []),
    });

    const run = await harness.service.start("repo-db-id", "user-1");

    expect(run.status).toBe("running");
    await vi.waitFor(() =>
      expect(harness.transaction.syncRun.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "done",
            commitCount: 1,
            fileCount: 1,
          }),
        }),
      ),
    );
    expect(harness.octokit.rest.repos.listCommits).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: "octo-team",
        repo: "project",
        per_page: 100,
        page: 1,
        since: expect.any(String),
      }),
    );
    expect(harness.transaction.commit.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            sha: "commit-1",
            authorLogin: "octocat",
            contributorId: "contributor-id",
          }),
        ],
      }),
    );
    expect(harness.transaction.commitFile.createMany).toHaveBeenCalledWith({
      data: [
        {
          commitId: "id-commit-1",
          path: "src/index.ts",
          additions: 3,
          deletions: 1,
        },
      ],
    });
    expect(harness.transaction.repository.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          defaultBranch: "main",
          syncStatus: "done",
          lastSyncedAt: expect.any(Date),
        }),
      }),
    );
    expect(harness.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        route: "GET /repos/{owner}/{repo}",
        rateLimit: expect.objectContaining({ remaining: "499" }),
      }),
      "GitHub API rate limit",
    );
  });

  it("paginates and stops after the 500-commit cap", async () => {
    const harness = createSyncHarness({
      pageData: (page) =>
        page <= 5
          ? Array.from({ length: 100 }, (_, index) =>
              summary(`commit-${(page - 1) * 100 + index + 1}`),
            )
          : [],
      getCommit: (sha) => ({
        sha,
        author: { login: "octocat" },
        commit: {
          author: { date: committedAt },
          committer: { date: committedAt },
        },
        files: [],
      }),
    });

    await harness.service.start("repo-db-id", "user-1");

    await vi.waitFor(
      () =>
        expect(harness.transaction.syncRun.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ status: "done", commitCount: 500 }),
          }),
        ),
      { timeout: 10000 },
    );
    expect(harness.octokit.rest.repos.listCommits).toHaveBeenCalledTimes(5);
    expect(harness.octokit.rest.repos.getCommit).toHaveBeenCalledTimes(500);
    expect(harness.transaction.commit.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([expect.any(Object)]),
      }),
    );
    expect(
      (
        harness.transaction.commit.createMany.mock.calls[0]?.[0] as {
          data: unknown[];
        }
      ).data,
    ).toHaveLength(500);
  });

  it("requests only the last twelve months and skips older commits", async () => {
    const oldDate = new Date();
    oldDate.setUTCMonth(oldDate.getUTCMonth() - 13);
    const harness = createSyncHarness({
      pageData: (page) =>
        page === 1
          ? [
              {
                sha: "old-commit",
                commit: {
                  committer: { date: oldDate.toISOString() },
                },
              },
            ]
          : [],
    });

    await harness.service.start("repo-db-id", "user-1");

    await vi.waitFor(() =>
      expect(harness.transaction.syncRun.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "done", commitCount: 0 }),
        }),
      ),
    );
    const listCommitsArgs = harness.octokit.rest.repos.listCommits.mock
      .calls[0]?.[0] as { since: string };
    const sinceDate = new Date(listCommitsArgs.since);
    const expected = new Date();
    expected.setUTCFullYear(expected.getUTCFullYear() - 1);
    expect(Math.abs(sinceDate.getTime() - expected.getTime())).toBeLessThan(
      1000,
    );
    expect(harness.octokit.rest.repos.getCommit).not.toHaveBeenCalled();
  });

  it("paginates changed files for commits with more than 100 files", async () => {
    const harness = createSyncHarness({
      pageData: (page) => (page === 1 ? [summary("large-commit")] : []),
      getCommit: (sha, page) => ({
        sha,
        author: { login: "octocat" },
        commit: {
          author: { date: committedAt },
          committer: { date: committedAt },
        },
        files:
          page === 1
            ? Array.from({ length: 100 }, (_, index) => ({
                filename: `src/file-${index}.ts`,
                additions: 1,
                deletions: 0,
              }))
            : [
                {
                  filename: "src/file-final.ts",
                  additions: 2,
                  deletions: 1,
                },
              ],
      }),
    });

    await harness.service.start("repo-db-id", "user-1");

    await vi.waitFor(() =>
      expect(harness.transaction.syncRun.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "done", fileCount: 101 }),
        }),
      ),
    );
    expect(harness.octokit.rest.repos.getCommit).toHaveBeenCalledTimes(2);
    expect(harness.transaction.commitFile.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({
            path: "src/file-final.ts",
            additions: 2,
            deletions: 1,
          }),
        ]),
      }),
    );
  });

  it("records GitHub failures on both the run and repository", async () => {
    const harness = createSyncHarness({
      pageData: () => [],
    });
    harness.octokit.rest.repos.get.mockRejectedValueOnce(
      new Error("GitHub repository request failed"),
    );

    await harness.service.start("repo-db-id", "user-1");

    await vi.waitFor(() =>
      expect(harness.transaction.syncRun.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "failed",
            finishedAt: expect.any(Date),
            errorMessage: "GitHub repository request failed",
          }),
        }),
      ),
    );
    expect(harness.transaction.repository.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ syncStatus: "failed" }),
      }),
    );
    expect(harness.logger.error).toHaveBeenCalled();
  });
});
