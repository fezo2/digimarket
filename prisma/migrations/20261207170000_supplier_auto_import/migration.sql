-- AlterTable
ALTER TABLE "SupplierSettings" ADD COLUMN "autoImport" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "aiKey" TEXT;

-- CreateTable
CREATE TABLE "SupplierKnownProduct" (
    "supplier" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierKnownProduct_pkey" PRIMARY KEY ("supplier","productId")
);
