CREATE TABLE "FixedAssetIntakeRemoval" (
    "companyId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "removedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FixedAssetIntakeRemoval_pkey" PRIMARY KEY ("companyId", "sourceId", "code"),
    CONSTRAINT "FixedAssetIntakeRemoval_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
