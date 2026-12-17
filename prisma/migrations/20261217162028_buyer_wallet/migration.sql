-- CreateEnum
CREATE TYPE "BuyerWalletType" AS ENUM ('REFUND', 'PAYMENT', 'PAYMENT_RETURN', 'ADJUSTMENT');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "refundMethod" TEXT,
ADD COLUMN     "walletAmount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "BuyerWalletEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "BuyerWalletType" NOT NULL,
    "amount" INTEGER NOT NULL,
    "orderId" TEXT,
    "actorId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BuyerWalletEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BuyerWalletEntry_userId_createdAt_idx" ON "BuyerWalletEntry"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "BuyerWalletEntry_orderId_idx" ON "BuyerWalletEntry"("orderId");

-- AddForeignKey
ALTER TABLE "BuyerWalletEntry" ADD CONSTRAINT "BuyerWalletEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyerWalletEntry" ADD CONSTRAINT "BuyerWalletEntry_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
