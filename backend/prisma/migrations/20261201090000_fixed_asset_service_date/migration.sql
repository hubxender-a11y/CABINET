ALTER TABLE "FixedAsset"
ADD COLUMN "inServiceAt" TIMESTAMP(3);

UPDATE "FixedAsset"
SET "inServiceAt" = "acquiredAt"
WHERE "inServiceAt" IS NULL;

ALTER TABLE "FixedAsset"
ALTER COLUMN "inServiceAt" SET NOT NULL;
