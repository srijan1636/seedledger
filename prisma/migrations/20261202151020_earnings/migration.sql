-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "liveAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Earning" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "reportedPaise" INTEGER NOT NULL,
    "sharePaise" INTEGER NOT NULL,
    "paidPaise" INTEGER NOT NULL,
    "note" TEXT,
    "clientKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Earning_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" TEXT NOT NULL,
    "earningId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "backerId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Earning_clientKey_key" ON "Earning"("clientKey");

-- CreateIndex
CREATE INDEX "Earning_campaignId_idx" ON "Earning"("campaignId");

-- CreateIndex
CREATE INDEX "Payout_campaignId_idx" ON "Payout"("campaignId");

-- CreateIndex
CREATE INDEX "Payout_backerId_idx" ON "Payout"("backerId");

-- CreateIndex
CREATE INDEX "Payout_earningId_idx" ON "Payout"("earningId");

-- AddForeignKey
ALTER TABLE "Earning" ADD CONSTRAINT "Earning_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_earningId_fkey" FOREIGN KEY ("earningId") REFERENCES "Earning"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_backerId_fkey" FOREIGN KEY ("backerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
