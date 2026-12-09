CREATE TABLE "FixedAssetInventory" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "inventoryDate" TIMESTAMP(3) NOT NULL,
    "site" TEXT NOT NULL,
    "note" TEXT,
    "itemCount" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "createdById" UUID,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FixedAssetInventory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FixedAssetInventory_companyId_year_key"
    ON "FixedAssetInventory"("companyId", "year");
CREATE INDEX "FixedAssetInventory_companyId_inventoryDate_idx"
    ON "FixedAssetInventory"("companyId", "inventoryDate");

ALTER TABLE "FixedAssetInventory"
    ADD CONSTRAINT "FixedAssetInventory_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FixedAssetInventory"
    ADD CONSTRAINT "FixedAssetInventory_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
