ALTER TABLE "Integration" ADD COLUMN "metaAuthorizedAt" TIMESTAMP(3);

CREATE TABLE "MetaPrivacyRequest" (
  "event" TEXT PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "provider" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "subject" TEXT,
  "matched" INTEGER NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3)
);
