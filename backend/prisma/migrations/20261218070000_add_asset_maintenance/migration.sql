BEGIN;

-- CreateEnum
CREATE TYPE "IncidentState" AS ENUM ('REPORTED', 'INSPECTING', 'REPAIRING', 'REPAIRED', 'UNREPAIRABLE', 'MISSING', 'PROPOSED', 'RELEASED', 'FINALIZED');

-- CreateEnum
CREATE TYPE "AssetDisposition" AS ENUM ('LOSS', 'RETIREMENT', 'WRITE_OFF');

-- AlterTable
ALTER TABLE "asset_assignments" ADD COLUMN     "disposition_at" TIMESTAMPTZ(3),
ADD COLUMN     "disposition_id" UUID;

-- CreateTable
CREATE TABLE "asset_incidents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "state" "IncidentState" NOT NULL,
    "description" VARCHAR(600) NOT NULL,
    "reported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inspection_at" TIMESTAMPTZ(3),
    "repair_started_at" TIMESTAMPTZ(3),
    "repair_finished_at" TIMESTAMPTZ(3),
    "vendor_code" VARCHAR(32),
    "repair_cost" DECIMAL(15,2),
    "disposition" "AssetDisposition",
    "proposer_id" UUID,
    "proposal_reason" VARCHAR(600),
    "evidence_ref" VARCHAR(120),
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "asset_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_fault_photos" (
    "incident_id" UUID NOT NULL,
    "mime" VARCHAR(16) NOT NULL,
    "content" BYTEA NOT NULL,

    CONSTRAINT "asset_fault_photos_pkey" PRIMARY KEY ("incident_id")
);

-- CreateIndex
CREATE INDEX "asset_incidents_asset_id_id_idx" ON "asset_incidents"("asset_id", "id");

-- CreateIndex
CREATE INDEX "asset_incidents_reporter_id_id_idx" ON "asset_incidents"("reporter_id", "id");

-- CreateIndex
CREATE INDEX "asset_incidents_state_id_idx" ON "asset_incidents"("state", "id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_assignments_disposition_id_key" ON "asset_assignments"("disposition_id");

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_disposition_id_fkey" FOREIGN KEY ("disposition_id") REFERENCES "asset_incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_incidents" ADD CONSTRAINT "asset_incidents_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_incidents" ADD CONSTRAINT "asset_incidents_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_incidents" ADD CONSTRAINT "asset_incidents_proposer_id_fkey" FOREIGN KEY ("proposer_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_incidents" ADD CONSTRAINT "asset_incidents_vendor_code_fkey" FOREIGN KEY ("vendor_code") REFERENCES "vendors"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_fault_photos" ADD CONSTRAINT "asset_fault_photos_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "asset_incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


DROP INDEX "asset_assignments_one_open_per_asset";
CREATE UNIQUE INDEX "asset_assignments_one_open_per_asset" ON "asset_assignments" ("asset_id")
WHERE "returned_at" IS NULL AND "transferred_at" IS NULL AND "disposition_at" IS NULL;

CREATE UNIQUE INDEX "asset_incidents_one_open_per_asset" ON "asset_incidents" ("asset_id")
WHERE "closed_at" IS NULL;

ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_disposition_closure"
CHECK (("disposition_at" IS NULL) = ("disposition_id" IS NULL)
  AND num_nonnulls("disposition_at", "transferred_at", "returned_at") <= 1
  AND ("disposition_at" IS NULL OR ("disposition_at" >= "issued_at"
    AND ("responded_at" IS NULL OR "responded_at" <= "disposition_at"))));

ALTER TABLE "asset_incidents" ADD CONSTRAINT "asset_incidents_complete_decision"
CHECK (("closed_at" IS NOT NULL) = ("state" IN ('RELEASED','FINALIZED'))
  AND num_nonnulls("proposer_id", "disposition", "proposal_reason", "evidence_ref") =
    CASE WHEN "state" IN ('PROPOSED','FINALIZED') THEN 4 ELSE 0 END
  AND ("repair_cost" IS NULL OR "repair_cost" >= 0));

ALTER TABLE "asset_fault_photos" ADD CONSTRAINT "asset_fault_photo_bounds"
CHECK ("mime" IN ('image/jpeg','image/png') AND octet_length("content") BETWEEN 16 AND 2097152);

COMMIT;
