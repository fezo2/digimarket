-- AlterTable
ALTER TABLE "User" ADD COLUMN     "renewalRemindersOffAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "subscriptionDays" INTEGER;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "renewalReminderAt" TIMESTAMP(3),
ADD COLUMN     "subscriptionDays" INTEGER;

-- CreateTable
CREATE TABLE "RenewalReminderSettings" (
    "id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "daysBefore" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RenewalReminderSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderItem_renewalReminderAt_deliveredAt_idx" ON "OrderItem"("renewalReminderAt", "deliveredAt");
