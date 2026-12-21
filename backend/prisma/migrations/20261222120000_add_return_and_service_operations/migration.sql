BEGIN;

-- CreateEnum
CREATE TYPE "AssetReturnAccessories" AS ENUM ('COMPLETE', 'MISSING', 'NOT_APPLICABLE');

-- AlterEnum
ALTER TYPE "AppRole" ADD VALUE 'TECHNICIAN';

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "warranty_expires_on" DATE,
ADD COLUMN     "warranty_provider" VARCHAR(120),
ADD COLUMN     "warranty_reference" VARCHAR(120);

-- AlterTable
ALTER TABLE "asset_assignments" ADD COLUMN     "return_accessories" "AssetReturnAccessories",
ADD COLUMN     "return_accessories_note" VARCHAR(300),
ADD COLUMN     "return_request_note" VARCHAR(300),
ADD COLUMN     "return_requested_at" TIMESTAMPTZ(3),
ADD COLUMN     "return_requested_by_id" UUID,
ADD COLUMN     "return_verified_serial" VARCHAR(100);

-- AlterTable
ALTER TABLE "clearance_cases" ADD COLUMN     "return_instructions" VARCHAR(500);

-- AlterTable
ALTER TABLE "asset_incidents" ADD COLUMN     "technician_id" UUID;

-- CreateIndex
CREATE INDEX "assets_warranty_expires_on_id_idx" ON "assets"("warranty_expires_on", "id");

-- CreateIndex
CREATE INDEX "asset_incidents_technician_id_closed_at_id_idx" ON "asset_incidents"("technician_id", "closed_at", "id");

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_return_requested_by_id_fkey" FOREIGN KEY ("return_requested_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_incidents" ADD CONSTRAINT "asset_incidents_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE asset_assignments ADD CONSTRAINT return_request_fields CHECK (
  (return_requested_at IS NULL AND return_requested_by_id IS NULL AND return_request_note IS NULL)
  OR (return_requested_at IS NOT NULL AND return_requested_by_id IS NOT NULL AND length(btrim(return_request_note)) > 0 AND return_request_note IS NOT NULL)
);
ALTER TABLE asset_assignments ADD CONSTRAINT return_verification_fields CHECK (
  (return_accessories IS NULL OR returned_at IS NOT NULL) AND
  (return_accessories IS DISTINCT FROM 'MISSING' OR coalesce(length(btrim(return_accessories_note)), 0) > 0)
);
ALTER TABLE assets ADD CONSTRAINT warranty_date_required CHECK (
  warranty_expires_on IS NOT NULL OR (warranty_provider IS NULL AND warranty_reference IS NULL)
);
COMMIT;
