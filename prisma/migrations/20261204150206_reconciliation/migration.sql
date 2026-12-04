-- CreateEnum
CREATE TYPE "ReconKind" AS ENUM ('UNREPORTED_PAYMENT', 'UNSUPPORTED_REPORT', 'AMOUNT_MISMATCH', 'DUPLICATE_PAYMENT');

-- CreateEnum
CREATE TYPE "ReconStatus" AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "RiskRule" AS ENUM ('EARNINGS_DROP', 'BACKER_CONCENTRATION', 'REPEATED_UNDERREPORTING');

-- CreateEnum
CREATE TYPE "RiskSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "RiskStatus" AS ENUM ('OPEN', 'REVIEWED');

-- CreateTable
CREATE TABLE "ReceivedPayment" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "reference" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SIMULATED_STATEMENT',
    "demoEarningId" TEXT,
    "demoKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReceivedPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconRun" (
    "id" TEXT NOT NULL,
    "reportedCount" INTEGER NOT NULL,
    "receivedCount" INTEGER NOT NULL,
    "matchedCount" INTEGER NOT NULL,
    "exceptionCount" INTEGER NOT NULL,
    "newExceptions" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReconRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconException" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "kind" "ReconKind" NOT NULL,
    "earningId" TEXT,
    "receivedIds" TEXT[],
    "reportedPaise" INTEGER,
    "receivedPaise" INTEGER,
    "diffPaise" INTEGER,
    "status" "ReconStatus" NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "fingerprint" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "ReconException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RiskFlag" (
    "id" TEXT NOT NULL,
    "rule" "RiskRule" NOT NULL,
    "severity" "RiskSeverity" NOT NULL,
    "subjectUserId" TEXT NOT NULL,
    "relatedUserId" TEXT,
    "campaignId" TEXT,
    "message" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "status" "RiskStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "RiskFlag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReceivedPayment_campaignId_idx" ON "ReceivedPayment"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "ReceivedPayment_demoEarningId_demoKey_key" ON "ReceivedPayment"("demoEarningId", "demoKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReconException_fingerprint_key" ON "ReconException"("fingerprint");

-- CreateIndex
CREATE INDEX "ReconException_status_idx" ON "ReconException"("status");

-- CreateIndex
CREATE INDEX "ReconException_campaignId_idx" ON "ReconException"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "RiskFlag_fingerprint_key" ON "RiskFlag"("fingerprint");

-- CreateIndex
CREATE INDEX "RiskFlag_status_idx" ON "RiskFlag"("status");

-- CreateIndex
CREATE INDEX "RiskFlag_subjectUserId_idx" ON "RiskFlag"("subjectUserId");

-- AddForeignKey
ALTER TABLE "ReceivedPayment" ADD CONSTRAINT "ReceivedPayment_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconException" ADD CONSTRAINT "ReconException_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReconRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconException" ADD CONSTRAINT "ReconException_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiskFlag" ADD CONSTRAINT "RiskFlag_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiskFlag" ADD CONSTRAINT "RiskFlag_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
