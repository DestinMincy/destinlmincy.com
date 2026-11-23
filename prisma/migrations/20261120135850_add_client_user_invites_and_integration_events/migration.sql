-- Unit 17 (owner decision 2026-11-20): client user invitations and the
-- integration event log behind the admin Today "Signals" panel.
--
-- Additive only. INVITED is appended to ClientUserStatus; clerkUserId becomes
-- nullable because an invited person has no Clerk account yet (every existing
-- row keeps its value); two nullable invitation columns; a new
-- integration_events table. No existing row is rewritten.

-- CreateEnum
CREATE TYPE "IntegrationEventSource" AS ENUM ('DOCUSIGN_WEBHOOK', 'CONTRACT_PDF_ARCHIVE');

-- AlterEnum
ALTER TYPE "ClientUserStatus" ADD VALUE 'INVITED';

-- AlterTable
ALTER TABLE "client_users" ADD COLUMN     "clerkInvitationId" TEXT,
ADD COLUMN     "invitedAt" TIMESTAMP(3),
ALTER COLUMN "clerkUserId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "integration_events" (
    "id" TEXT NOT NULL,
    "source" "IntegrationEventSource" NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "detail" TEXT,
    "contractId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "integration_events_source_createdAt_idx" ON "integration_events"("source", "createdAt");

-- CreateIndex
CREATE INDEX "integration_events_contractId_idx" ON "integration_events"("contractId");

-- CreateIndex
CREATE INDEX "client_users_email_status_idx" ON "client_users"("email", "status");
