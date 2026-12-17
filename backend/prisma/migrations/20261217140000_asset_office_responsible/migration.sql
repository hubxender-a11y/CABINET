CREATE TABLE "FixedAssetOfficeResponsible" (
    "companyId" UUID NOT NULL,
    "officeKey" VARCHAR(160) NOT NULL,
    "name" VARCHAR(160),
    CONSTRAINT "FixedAssetOfficeResponsible_pkey" PRIMARY KEY ("companyId", "officeKey"),
    CONSTRAINT "FixedAssetOfficeResponsible_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
