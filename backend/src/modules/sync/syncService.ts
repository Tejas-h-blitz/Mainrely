import { randomUUID } from "node:crypto";
import type { App } from "@octokit/app";
import { Octokit } from "@octokit/rest";
import type { PrismaClient, Repository, SyncRun } from "@prisma/client";
import type { Logger } from "pino";
import { ApiError } from "../../http/errors.js";
import { requireOwnedRepository } from "../repos/ownership.js";

const MAX_COMMITS = 500;
const COMMITS_PER_PAGE = 100;
const FILE_INSERT_BATCH_SIZE = 1000;

type SyncedFile = {
  path: string;
  additions: number;
  deletions: number;
};

type SyncedCommit = {
  sha: string;
  authorLogin: string | null;
  committedAt: Date;
  files: SyncedFile[];
};

type RepositoryMetadata = {
  name: string;
  fullName: string;
  private: boolean;
  description: string | null;
  defaultBranch: string;
};

export interface SyncService {
  start(repositoryId: string, ownerId: string): Promise<SyncRun>;
}

export class InProcessSyncService implements SyncService {
  private readonly activeRepositories = new Set<string>();

  constructor(
    private readonly database: PrismaClient,
    private readonly githubApp: Pick<App, "getInstallationOctokit">,
    private readonly logger: Logger,
  ) {}

  async start(repositoryId: string, ownerId: string) {
    const repository = await requireOwnedRepository(
      this.database,
      ownerId,
      repositoryId,
    );

    if (this.activeRepositories.has(repository.id)) {
      throw new ApiError(
        409,
        "SYNC_ALREADY_RUNNING",
        "Repository sync is already running",
      );
    }

    const run = await this.database.$transaction(async (transaction) => {
      const claimed = await transaction.repository.updateMany({
        where: {
          id: repository.id,
          ownerId,
          syncStatus: { not: "running" },
        },
        data: {
          syncStatus: "running",
          syncStartedAt: new Date(),
          syncError: null,
        },
      });

      if (claimed.count !== 1) {
        throw new ApiError(
          409,
          "SYNC_ALREADY_RUNNING",
          "Repository sync is already running",
        );
      }

      return transaction.syncRun.create({
        data: {
          id: randomUUID(),
          repositoryId: repository.id,
          status: "running",
        },
      });
    });

    this.activeRepositories.add(repository.id);
    void this.execute(repository, run.id)
      .catch(async (error: unknown) => {
        const message =
          error instanceof Error
            ? error.message.slice(0, 1000)
            : "Unknown sync error";

        try {
          await this.database.$transaction([
            this.database.syncRun.update({
              where: { id: run.id },
              data: {
                status: "failed",
                finishedAt: new Date(),
                errorMessage: message,
              },
            }),
            this.database.repository.update({
              where: { id: repository.id },
              data: { syncStatus: "failed", syncError: message },
            }),
          ]);
        } catch (persistenceError: unknown) {
          this.logger.error(
            {
              repositoryId: repository.id,
              syncRunId: run.id,
              error:
                persistenceError instanceof Error
                  ? persistenceError.message
                  : "Failed to persist sync failure",
            },
            "Could not persist failed sync status",
          );
        }

        this.logger.error(
          { repositoryId: repository.id, syncRunId: run.id, error: message },
          "Repository sync failed",
        );
      })
      .finally(() => {
        this.activeRepositories.delete(repository.id);
      });

    return run;
  }

  private async execute(repository: Repository, syncRunId: string) {
    const installation = await this.database.installation.findUnique({
      where: { id: repository.installationId },
      select: { githubId: true },
    });
    if (!installation) {
      throw new Error(
        "The GitHub installation for this repository no longer exists",
      );
    }

    const [owner, repo] = repository.fullName.split("/");
    if (!owner || !repo || repository.fullName.split("/").length !== 2) {
      throw new Error("Repository has an invalid GitHub full name");
    }

    const octokit = (await this.githubApp.getInstallationOctokit(
      installation.githubId,
    )) as Octokit;
    const repositoryResponse = await octokit.rest.repos.get({ owner, repo });
    this.logRateLimit(
      repository.id,
      "GET /repos/{owner}/{repo}",
      repositoryResponse.headers,
    );

    const metadata: RepositoryMetadata = {
      name: repositoryResponse.data.name,
      fullName: repositoryResponse.data.full_name,
      private: repositoryResponse.data.private,
      description: repositoryResponse.data.description,
      defaultBranch: repositoryResponse.data.default_branch,
    };

    const syncedCommits = await this.fetchCommits(
      octokit,
      repository.id,
      owner,
      repo,
    );

    await this.persistSnapshot(repository, syncRunId, metadata, syncedCommits);
  }

  private async fetchCommits(
    octokit: Octokit,
    repositoryId: string,
    owner: string,
    repo: string,
  ): Promise<SyncedCommit[]> {
    const since = new Date();
    const targetYear = since.getUTCFullYear() - 1;
    const targetMonth = since.getUTCMonth();
    const lastDayOfTargetMonth = new Date(
      Date.UTC(targetYear, targetMonth + 1, 0),
    ).getUTCDate();
    since.setUTCFullYear(
      targetYear,
      targetMonth,
      Math.min(since.getUTCDate(), lastDayOfTargetMonth),
    );
    const commits: SyncedCommit[] = [];
    let page = 1;
    let reachedOlderCommit = false;

    while (commits.length < MAX_COMMITS && !reachedOlderCommit) {
      const response = await octokit.rest.repos.listCommits({
        owner,
        repo,
        since: since.toISOString(),
        per_page: COMMITS_PER_PAGE,
        page,
      });
      this.logRateLimit(
        repositoryId,
        "GET /repos/{owner}/{repo}/commits",
        response.headers,
      );

      if (response.data.length === 0) {
        break;
      }

      for (const summary of response.data) {
        if (commits.length >= MAX_COMMITS) {
          break;
        }

        const summaryDate =
          summary.commit.committer?.date ?? summary.commit.author?.date;
        if (!summaryDate) {
          continue;
        }
        const summaryCommittedAt = new Date(summaryDate);
        if (Number.isNaN(summaryCommittedAt.getTime())) {
          continue;
        }
        if (summaryCommittedAt < since) {
          reachedOlderCommit = true;
          break;
        }

        const detail = await this.fetchCommitDetail(
          octokit,
          repositoryId,
          owner,
          repo,
          summary.sha,
        );
        const committedAtValue =
          detail.commit.committer?.date ??
          detail.commit.author?.date ??
          summaryDate;
        const committedAt = new Date(committedAtValue);
        if (Number.isNaN(committedAt.getTime()) || committedAt < since) {
          continue;
        }

        commits.push({
          sha: detail.sha,
          authorLogin: detail.author?.login ?? summary.author?.login ?? null,
          committedAt,
          files: detail.files,
        });
      }

      if (response.data.length < COMMITS_PER_PAGE) {
        break;
      }
      page += 1;
    }

    return commits;
  }

  private async fetchCommitDetail(
    octokit: Octokit,
    repositoryId: string,
    owner: string,
    repo: string,
    sha: string,
  ) {
    let page = 1;
    let commitData:
      | Awaited<ReturnType<Octokit["rest"]["repos"]["getCommit"]>>["data"]
      | undefined;
    const files: SyncedFile[] = [];

    while (true) {
      const response = await octokit.rest.repos.getCommit({
        owner,
        repo,
        ref: sha,
        per_page: COMMITS_PER_PAGE,
        page,
      });
      this.logRateLimit(
        repositoryId,
        "GET /repos/{owner}/{repo}/commits/{ref}",
        response.headers,
      );
      commitData ??= response.data;
      const pageFiles = response.data.files ?? [];
      files.push(
        ...pageFiles.map((file) => ({
          path: file.filename,
          additions: file.additions,
          deletions: file.deletions,
        })),
      );

      if (pageFiles.length < COMMITS_PER_PAGE) {
        break;
      }
      page += 1;
    }

    if (!commitData) {
      throw new Error(`GitHub returned no details for commit ${sha}`);
    }

    return {
      sha: commitData.sha,
      author: commitData.author,
      commit: commitData.commit,
      files,
    };
  }

  private async persistSnapshot(
    repository: Repository,
    syncRunId: string,
    metadata: RepositoryMetadata,
    commits: SyncedCommit[],
  ) {
    await this.database.$transaction(
      async (transaction) => {
        await transaction.commit.deleteMany({
          where: { repositoryId: repository.id },
        });
        await transaction.contributor.deleteMany({
          where: { repositoryId: repository.id },
        });

        const logins = [
          ...new Set(
            commits
              .map((commit) => commit.authorLogin)
              .filter((login): login is string => login !== null),
          ),
        ];

        if (logins.length > 0) {
          await transaction.contributor.createMany({
            data: logins.map((login) => ({
              repositoryId: repository.id,
              login,
            })),
          });
        }

        const contributors = await transaction.contributor.findMany({
          where: { repositoryId: repository.id },
          select: { id: true, login: true },
        });
        const contributorIds = new Map(
          contributors.map((contributor) => [
            contributor.login,
            contributor.id,
          ]),
        );
        if (commits.length > 0) {
          await transaction.commit.createMany({
            data: commits.map((commit) => ({
              repositoryId: repository.id,
              sha: commit.sha,
              authorLogin: commit.authorLogin,
              committedAt: commit.committedAt,
              contributorId: commit.authorLogin
                ? (contributorIds.get(commit.authorLogin) ?? null)
                : null,
            })),
          });
        }

        const savedCommits =
          commits.length > 0
            ? await transaction.commit.findMany({
                where: {
                  repositoryId: repository.id,
                  sha: { in: commits.map((commit) => commit.sha) },
                },
                select: { id: true, sha: true },
              })
            : [];
        if (savedCommits.length !== commits.length) {
          throw new Error("Could not verify all synced commits were stored");
        }

        const commitIds = new Map(
          savedCommits.map((savedCommit) => [savedCommit.sha, savedCommit.id]),
        );
        const fileRows = commits.flatMap((commit) => {
          const commitId = commitIds.get(commit.sha);
          if (!commitId) {
            throw new Error(`Could not find stored commit ${commit.sha}`);
          }
          return commit.files.map((file) => ({ ...file, commitId }));
        });
        if (fileRows.length > 0) {
          for (
            let offset = 0;
            offset < fileRows.length;
            offset += FILE_INSERT_BATCH_SIZE
          ) {
            await transaction.commitFile.createMany({
              data: fileRows.slice(offset, offset + FILE_INSERT_BATCH_SIZE),
            });
          }
        }

        await transaction.syncRun.update({
          where: { id: syncRunId },
          data: {
            status: "done",
            finishedAt: new Date(),
            commitCount: commits.length,
            fileCount: fileRows.length,
            errorMessage: null,
          },
        });
        await transaction.repository.update({
          where: { id: repository.id },
          data: {
            name: metadata.name,
            fullName: metadata.fullName,
            private: metadata.private,
            description: metadata.description,
            defaultBranch: metadata.defaultBranch,
            syncStatus: "done",
            lastSyncedAt: new Date(),
            syncError: null,
          },
        });
      },
      { timeout: 60_000 },
    );
  }

  private logRateLimit(
    repositoryId: string,
    route: string,
    headers: Record<string, string | number | undefined>,
  ) {
    this.logger.info(
      {
        repositoryId,
        route,
        rateLimit: {
          limit: headers["x-ratelimit-limit"],
          remaining: headers["x-ratelimit-remaining"],
          reset: headers["x-ratelimit-reset"],
          resource: headers["x-ratelimit-resource"],
        },
      },
      "GitHub API rate limit",
    );
  }
}
