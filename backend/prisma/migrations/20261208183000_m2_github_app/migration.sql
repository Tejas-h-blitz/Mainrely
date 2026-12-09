ALTER TABLE "Installation"
  ADD COLUMN "accountLogin" TEXT,
  ALTER COLUMN "ownerId" DROP NOT NULL;

