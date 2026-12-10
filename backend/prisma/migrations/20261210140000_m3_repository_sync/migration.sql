CREATE TYPE "SyncStatus" AS ENUM ('idle', 'running', 'failed', 'done');

ALTER TABLE "Repository"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "defaultBranch" TEXT,
  ADD COLUMN "syncStatus" "SyncStatus" NOT NULL DEFAULT 'idle',
  ADD COLUMN "syncStartedAt" TIMESTAMP(3),
  ADD COLUMN "lastSyncedAt" TIMESTAMP(3),
  ADD COLUMN "syncError" TEXT;

CREATE TABLE "SyncRun" (
  "id" TEXT NOT NULL,
  "repositoryId" TEXT NOT NULL,
  "status" "SyncStatus" NOT NULL DEFAULT 'running',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "errorMessage" TEXT,
  "commitCount" INTEGER NOT NULL DEFAULT 0,
  "fileCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SyncRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Contributor" (
  "id" TEXT NOT NULL,
  "repositoryId" TEXT NOT NULL,
  "login" TEXT NOT NULL,
  CONSTRAINT "Contributor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Commit" (
  "id" TEXT NOT NULL,
  "repositoryId" TEXT NOT NULL,
  "contributorId" TEXT,
  "sha" TEXT NOT NULL,
  "authorLogin" TEXT,
  "committedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Commit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CommitFile" (
  "id" TEXT NOT NULL,
  "commitId" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "additions" INTEGER NOT NULL DEFAULT 0,
  "deletions" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "CommitFile_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SyncRun_repositoryId_startedAt_idx" ON "SyncRun"("repositoryId", "startedAt");
CREATE UNIQUE INDEX "Contributor_repositoryId_login_key" ON "Contributor"("repositoryId", "login");
CREATE INDEX "Contributor_repositoryId_idx" ON "Contributor"("repositoryId");
CREATE UNIQUE INDEX "Commit_repositoryId_sha_key" ON "Commit"("repositoryId", "sha");
CREATE INDEX "Commit_repositoryId_committedAt_idx" ON "Commit"("repositoryId", "committedAt");
CREATE INDEX "CommitFile_commitId_idx" ON "CommitFile"("commitId");
CREATE INDEX "CommitFile_path_idx" ON "CommitFile"("path");

ALTER TABLE "SyncRun" ADD CONSTRAINT "SyncRun_repositoryId_fkey"
  FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Contributor" ADD CONSTRAINT "Contributor_repositoryId_fkey"
  FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Commit" ADD CONSTRAINT "Commit_repositoryId_fkey"
  FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Commit" ADD CONSTRAINT "Commit_contributorId_fkey"
  FOREIGN KEY ("contributorId") REFERENCES "Contributor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CommitFile" ADD CONSTRAINT "CommitFile_commitId_fkey"
  FOREIGN KEY ("commitId") REFERENCES "Commit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
