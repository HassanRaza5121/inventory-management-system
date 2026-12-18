BEGIN;

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('IN_STOCK', 'ASSIGNED', 'UNDER_MAINTENANCE', 'MISSING', 'LOST', 'RETIRED');

-- CreateEnum
CREATE TYPE "AssetCondition" AS ENUM ('NEW', 'GOOD', 'FAIR', 'DAMAGED');

-- CreateEnum
CREATE TYPE "HandoverResponse" AS ENUM ('ACKNOWLEDGED', 'DISPUTED');

-- CreateTable
CREATE TABLE "asset_tag_counters" (
    "group_code" VARCHAR(32) NOT NULL,
    "category_code" VARCHAR(32) NOT NULL,
    "last_value" BIGINT NOT NULL,

    CONSTRAINT "asset_tag_counters_pkey" PRIMARY KEY ("group_code","category_code")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tag" VARCHAR(96) NOT NULL,
    "item_code" VARCHAR(32) NOT NULL,
    "serial" VARCHAR(100),
    "legacy_identifier" VARCHAR(100),
    "condition" "AssetCondition" NOT NULL,
    "status" "AssetStatus" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "physical_location_code" VARCHAR(32) NOT NULL,
    "registration_key" UUID NOT NULL,
    "registration_hash" CHAR(64) NOT NULL,
    "registered_by_id" UUID NOT NULL,
    "registered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "employee_ref" VARCHAR(64),
    "department_code" VARCHAR(32),
    "custody_location_code" VARCHAR(32),
    "custodian_name" VARCHAR(120) NOT NULL,
    "issued_by_id" UUID NOT NULL,
    "issued_by_name" VARCHAR(120) NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issue_condition" "AssetCondition" NOT NULL,
    "issue_location_code" VARCHAR(32) NOT NULL,
    "response" "HandoverResponse",
    "response_reason" VARCHAR(500),
    "responded_by_id" UUID,
    "responded_at" TIMESTAMPTZ(3),
    "returned_by_id" UUID,
    "returned_by_name" VARCHAR(120),
    "returned_at" TIMESTAMPTZ(3),
    "return_condition" "AssetCondition",
    "return_location_code" VARCHAR(32),

    CONSTRAINT "asset_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "asset_tag_counters_category_code_idx" ON "asset_tag_counters"("category_code");

-- CreateIndex
CREATE UNIQUE INDEX "assets_tag_key" ON "assets"("tag");

-- CreateIndex
CREATE UNIQUE INDEX "assets_registration_key_key" ON "assets"("registration_key");

-- CreateIndex
CREATE INDEX "assets_item_code_idx" ON "assets"("item_code");

-- CreateIndex
CREATE INDEX "assets_physical_location_code_idx" ON "assets"("physical_location_code");

-- CreateIndex
CREATE INDEX "assets_status_tag_idx" ON "assets"("status", "tag");

-- CreateIndex
CREATE INDEX "asset_assignments_asset_id_issued_at_id_idx" ON "asset_assignments"("asset_id", "issued_at", "id");

-- CreateIndex
CREATE INDEX "asset_assignments_employee_ref_issued_at_id_idx" ON "asset_assignments"("employee_ref", "issued_at", "id");

-- AddForeignKey
ALTER TABLE "asset_tag_counters" ADD CONSTRAINT "asset_tag_counters_group_code_fkey" FOREIGN KEY ("group_code") REFERENCES "item_groups"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_tag_counters" ADD CONSTRAINT "asset_tag_counters_category_code_fkey" FOREIGN KEY ("category_code") REFERENCES "item_categories"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_item_code_fkey" FOREIGN KEY ("item_code") REFERENCES "item_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_physical_location_code_fkey" FOREIGN KEY ("physical_location_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_registered_by_id_fkey" FOREIGN KEY ("registered_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_employee_ref_fkey" FOREIGN KEY ("employee_ref") REFERENCES "employees"("employee_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_department_code_fkey" FOREIGN KEY ("department_code") REFERENCES "org_units"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_custody_location_code_fkey" FOREIGN KEY ("custody_location_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_issue_location_code_fkey" FOREIGN KEY ("issue_location_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_return_location_code_fkey" FOREIGN KEY ("return_location_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_issued_by_id_fkey" FOREIGN KEY ("issued_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_responded_by_id_fkey" FOREIGN KEY ("responded_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_returned_by_id_fkey" FOREIGN KEY ("returned_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Prisma models the relations. These PostgreSQL constraints protect custody invariants.
CREATE UNIQUE INDEX "asset_assignments_one_open_per_asset"
ON "asset_assignments" ("asset_id") WHERE "returned_at" IS NULL;

CREATE UNIQUE INDEX "assets_serial_normalized_key"
ON "assets" (upper("serial")) WHERE "serial" IS NOT NULL;

CREATE UNIQUE INDEX "assets_legacy_identifier_normalized_key"
ON "assets" (upper("legacy_identifier")) WHERE "legacy_identifier" IS NOT NULL;

ALTER TABLE "asset_assignments"
  ADD CONSTRAINT "asset_assignments_one_custodian"
    CHECK (num_nonnulls("employee_ref", "department_code", "custody_location_code") = 1),
  ADD CONSTRAINT "asset_assignments_complete_response"
    CHECK (num_nonnulls("response", "responded_by_id", "responded_at") IN (0, 3)
      AND ("response_reason" IS NOT NULL) = ("response" IS NOT DISTINCT FROM 'DISPUTED'::"HandoverResponse")),
  ADD CONSTRAINT "asset_assignments_complete_return"
    CHECK (num_nonnulls("returned_at", "returned_by_id", "returned_by_name", "return_condition", "return_location_code") IN (0, 5)),
  ADD CONSTRAINT "asset_assignments_chronological"
    CHECK (("responded_at" IS NULL OR "responded_at" >= "issued_at")
      AND ("returned_at" IS NULL OR "returned_at" >= "issued_at")
      AND ("returned_at" IS NULL OR "responded_at" IS NULL OR "responded_at" <= "returned_at"));

ALTER TABLE "assets" ADD CONSTRAINT "assets_damaged_unavailable"
CHECK ("condition" <> 'DAMAGED' OR "status" <> 'IN_STOCK');

ALTER TABLE "asset_tag_counters" ADD CONSTRAINT "asset_tag_counters_positive" CHECK ("last_value" > 0);

CREATE FUNCTION prevent_asset_tag_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.tag IS DISTINCT FROM OLD.tag THEN
        RAISE EXCEPTION 'Asset tags are permanent' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER permanent_asset_tag BEFORE UPDATE OF tag ON "assets"
FOR EACH ROW EXECUTE FUNCTION prevent_asset_tag_change();

COMMIT;
