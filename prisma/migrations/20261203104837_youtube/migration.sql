/*
  Warnings:

  - A unique constraint covering the columns `[youtubeChannelId]` on the table `User` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "youtubeChannelId" TEXT,
ADD COLUMN     "youtubeHandle" TEXT,
ADD COLUMN     "youtubeLinkedAt" TIMESTAMP(3),
ADD COLUMN     "youtubeSubs" INTEGER,
ADD COLUMN     "youtubeThumb" TEXT,
ADD COLUMN     "youtubeTitle" TEXT,
ADD COLUMN     "youtubeVideos" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "User_youtubeChannelId_key" ON "User"("youtubeChannelId");
