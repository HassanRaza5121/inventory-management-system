BEGIN;

-- CreateEnum
CREATE TYPE "EquipmentRequestDecision" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "supply_requests" ADD COLUMN     "equipment_request_id" UUID;

-- CreateTable
CREATE TABLE "equipment_requests" (
    "id" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "submitted_by_id" UUID NOT NULL,
    "employee_ref" VARCHAR(64) NOT NULL,
    "department_code" VARCHAR(32) NOT NULL,
    "onboarding" BOOLEAN NOT NULL DEFAULT false,
    "decision" "EquipmentRequestDecision" NOT NULL DEFAULT 'PENDING',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "equipment_requests_department_code_decision_created_at_id_idx" ON "equipment_requests"("department_code", "decision", "created_at", "id");

-- CreateIndex
CREATE INDEX "equipment_requests_employee_ref_created_at_id_idx" ON "equipment_requests"("employee_ref", "created_at", "id");

-- CreateIndex
CREATE INDEX "equipment_requests_submitted_by_id_created_at_id_idx" ON "equipment_requests"("submitted_by_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "supply_requests_equipment_request_id_idx" ON "supply_requests"("equipment_request_id");

-- AddForeignKey
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_employee_ref_fkey" FOREIGN KEY ("employee_ref") REFERENCES "employees"("employee_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_department_code_fkey" FOREIGN KEY ("department_code") REFERENCES "org_units"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supply_requests" ADD CONSTRAINT "supply_requests_equipment_request_id_fkey" FOREIGN KEY ("equipment_request_id") REFERENCES "equipment_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE equipment_requests ADD CONSTRAINT equipment_request_decision_fields
CHECK (
    ((decision = 'PENDING') = (decided_by_id IS NULL))
    AND ((decision = 'PENDING') = (decided_at IS NULL))
    AND (decision <> 'PENDING' OR decision_note IS NULL)
    AND (decision <> 'REJECTED' OR length(btrim(coalesce(decision_note, ''))) > 0)
    AND (decision NOT IN ('APPROVED', 'REJECTED') OR decided_by_id <> submitted_by_id)
    AND (decision <> 'CANCELLED' OR decided_by_id = submitted_by_id)
);

COMMIT;
