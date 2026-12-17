-- Seller API: API keys, webhook settings and the outgoing webhook queue.
-- AlterTable
ALTER TABLE "SellerProfile" ADD COLUMN     "webhookSecret" TEXT,
ADD COLUMN     "webhookUrl" TEXT;

-- CreateTable
CREATE TABLE "SellerApiKey" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SellerApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SellerWebhookEvent" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastStatus" INTEGER,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SellerWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SellerApiKey_keyHash_key" ON "SellerApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "SellerApiKey_sellerId_idx" ON "SellerApiKey"("sellerId");

-- CreateIndex
CREATE UNIQUE INDEX "SellerWebhookEvent_dedupeKey_key" ON "SellerWebhookEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "SellerWebhookEvent_status_nextAt_idx" ON "SellerWebhookEvent"("status", "nextAt");

-- CreateIndex
CREATE INDEX "SellerWebhookEvent_sellerId_createdAt_idx" ON "SellerWebhookEvent"("sellerId", "createdAt");

-- AddForeignKey
ALTER TABLE "SellerApiKey" ADD CONSTRAINT "SellerApiKey_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerWebhookEvent" ADD CONSTRAINT "SellerWebhookEvent_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

