BEGIN;

-- AlterTable
ALTER TABLE "asset_assignments" ADD COLUMN     "return_due_on" DATE;

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "promised_on" DATE,
ADD COLUMN     "tracking_reference" VARCHAR(100);

-- AlterTable
ALTER TABLE "clearance_cases" ADD COLUMN     "due_on" DATE;

-- AlterTable
ALTER TABLE "inventory_counts" ADD COLUMN     "schedule_id" UUID,
ADD COLUMN     "scheduled_for" DATE;

-- CreateTable
CREATE TABLE "inventory_count_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "counter_id" UUID NOT NULL,
    "definition_hash" CHAR(64) NOT NULL,
    "location_code" VARCHAR(32) NOT NULL,
    "category_code" VARCHAR(32),
    "spot_check" BOOLEAN NOT NULL DEFAULT false,
    "next_due_on" DATE NOT NULL,
    "interval_days" SMALLINT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "inventory_count_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inventory_count_schedules_active_next_due_on_id_idx" ON "inventory_count_schedules"("active", "next_due_on", "id");

-- CreateIndex
CREATE INDEX "inventory_count_schedules_counter_id_active_idx" ON "inventory_count_schedules"("counter_id", "active");

-- CreateIndex
CREATE INDEX "asset_assignments_return_due_on_id_idx" ON "asset_assignments"("return_due_on", "id");

-- CreateIndex
CREATE INDEX "purchase_orders_state_promised_on_id_idx" ON "purchase_orders"("state", "promised_on", "id");

-- CreateIndex
CREATE INDEX "clearance_cases_due_on_id_idx" ON "clearance_cases"("due_on", "id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_counts_schedule_id_scheduled_for_key" ON "inventory_counts"("schedule_id", "scheduled_for");

-- AddForeignKey
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "inventory_count_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_count_schedules" ADD CONSTRAINT "inventory_count_schedules_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_count_schedules" ADD CONSTRAINT "inventory_count_schedules_location_code_fkey" FOREIGN KEY ("location_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_count_schedules" ADD CONSTRAINT "inventory_count_schedules_category_code_fkey" FOREIGN KEY ("category_code") REFERENCES "item_categories"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventory_count_schedules"
    ADD CONSTRAINT "inventory_count_schedules_interval_check"
    CHECK ("interval_days" BETWEEN 1 AND 366),
    ADD CONSTRAINT "inventory_count_schedules_spot_check_category"
    CHECK (NOT "spot_check" OR "category_code" IS NOT NULL);

ALTER TABLE "inventory_counts"
    ADD CONSTRAINT "inventory_counts_schedule_occurrence_check"
    CHECK (("schedule_id" IS NULL) = ("scheduled_for" IS NULL));

COMMIT;
