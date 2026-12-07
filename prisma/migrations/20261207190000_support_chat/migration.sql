-- CreateTable
CREATE TABLE "SupportChat" (
    "chatId" TEXT NOT NULL,
    "name" TEXT,
    "username" TEXT,
    "orderNumber" INTEGER,
    "ackedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportChat_pkey" PRIMARY KEY ("chatId")
);

-- CreateIndex
CREATE INDEX "SupportChat_orderNumber_idx" ON "SupportChat"("orderNumber");
