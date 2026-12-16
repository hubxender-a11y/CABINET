BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "FixedAsset" ADD COLUMN "registryNumber" INTEGER;
CREATE TABLE "FixedAssetRegistryCounter" (
  "companyId" UUID NOT NULL,
  "lastNumber" INTEGER NOT NULL,
  CONSTRAINT "FixedAssetRegistryCounter_pkey" PRIMARY KEY ("companyId"),
  CONSTRAINT "FixedAssetRegistryCounter_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "FixedAsset_companyId_registryNumber_key" ON "FixedAsset"("companyId", "registryNumber");
CREATE INDEX "FixedAsset_companyId_assetNumber_idx" ON "FixedAsset"("companyId", "assetNumber");
DROP INDEX "FixedAsset_companyId_assetNumber_key";
COMMIT;
