CREATE TYPE "ComponentSource" AS ENUM ('auto', 'manual');

CREATE TABLE "Component" (
  "id" TEXT NOT NULL,
  "repositoryId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "paths" TEXT[] NOT NULL,
  "source" "ComponentSource" NOT NULL DEFAULT 'auto',
  "excluded" BOOLEAN NOT NULL DEFAULT false,
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Component_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Component_repositoryId_name_key"
  ON "Component"("repositoryId", "name");
CREATE INDEX "Component_repositoryId_idx" ON "Component"("repositoryId");

ALTER TABLE "Component"
  ADD CONSTRAINT "Component_repositoryId_fkey"
  FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
