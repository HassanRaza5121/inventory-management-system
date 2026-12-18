BEGIN;

-- AlterTable
ALTER TABLE "asset_assignments" ADD COLUMN     "delegate_ref" VARCHAR(64),
ADD COLUMN     "transfer_from_id" UUID,
ADD COLUMN     "transfer_reason" VARCHAR(300),
ADD COLUMN     "transferred_at" TIMESTAMPTZ(3),
ADD COLUMN     "transferred_by_id" UUID,
ADD COLUMN     "transferred_by_name" VARCHAR(120);

-- CreateTable
CREATE TABLE "handover_evidence" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "content" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "handover_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_coverage" (
    "account_id" UUID NOT NULL,
    "department_code" VARCHAR(32) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "hr_coverage_pkey" PRIMARY KEY ("account_id","department_code")
);

-- CreateTable
CREATE TABLE "clearance_cases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_ref" VARCHAR(64) NOT NULL,
    "department_code" VARCHAR(32) NOT NULL,
    "started_by" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "access_required" BOOLEAN NOT NULL,
    "access_cleared_by" UUID,
    "access_cleared_at" TIMESTAMPTZ(3),
    "closed_by" UUID,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "clearance_cases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "handover_evidence_assignment_id_digest_key" ON "handover_evidence"("assignment_id", "digest");

-- CreateIndex
CREATE INDEX "hr_coverage_department_code_idx" ON "hr_coverage"("department_code");

-- CreateIndex
CREATE UNIQUE INDEX "clearance_cases_employee_ref_key" ON "clearance_cases"("employee_ref");

-- CreateIndex
CREATE INDEX "clearance_cases_department_code_started_at_id_idx" ON "clearance_cases"("department_code", "started_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_assignments_transfer_from_id_key" ON "asset_assignments"("transfer_from_id");

-- CreateIndex
CREATE INDEX "asset_assignments_delegate_ref_issued_at_id_idx" ON "asset_assignments"("delegate_ref", "issued_at", "id");

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_delegate_ref_fkey" FOREIGN KEY ("delegate_ref") REFERENCES "employees"("employee_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_transferred_by_id_fkey" FOREIGN KEY ("transferred_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_transfer_from_id_fkey" FOREIGN KEY ("transfer_from_id") REFERENCES "asset_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_evidence" ADD CONSTRAINT "handover_evidence_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "asset_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_coverage" ADD CONSTRAINT "hr_coverage_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_coverage" ADD CONSTRAINT "hr_coverage_department_code_fkey" FOREIGN KEY ("department_code") REFERENCES "org_units"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clearance_cases" ADD CONSTRAINT "clearance_cases_employee_ref_fkey" FOREIGN KEY ("employee_ref") REFERENCES "employees"("employee_ref") ON DELETE RESTRICT ON UPDATE CASCADE;


DROP INDEX "asset_assignments_one_open_per_asset";
CREATE UNIQUE INDEX "asset_assignments_one_open_per_asset" ON "asset_assignments" ("asset_id")
WHERE "returned_at" IS NULL AND "transferred_at" IS NULL;
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_transfer_closure"
CHECK (num_nonnulls("transferred_at", "transferred_by_id", "transferred_by_name", "transfer_reason") IN (0,4)
 AND ("transferred_at" IS NULL OR ("returned_at" IS NULL AND "transferred_at" >= "issued_at"
   AND ("responded_at" IS NULL OR "responded_at" <= "transferred_at")))
 AND "transfer_from_id" IS DISTINCT FROM "id");
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_transfer_delegate"
CHECK ("delegate_ref" IS NULL OR "employee_ref" IS NULL);
ALTER TABLE "handover_evidence" ADD CONSTRAINT "handover_evidence_size"
CHECK (octet_length("content") BETWEEN 16 AND 2097152);
ALTER TABLE "clearance_cases" ADD CONSTRAINT "clearance_milestones"
CHECK (("closed_by" IS NULL) = ("closed_at" IS NULL)
 AND ("access_cleared_by" IS NULL) = ("access_cleared_at" IS NULL)
 AND ("access_cleared_at" IS NULL OR "access_required")
 AND ("closed_at" IS NULL OR NOT "access_required" OR "access_cleared_at" IS NOT NULL));
COMMIT;
