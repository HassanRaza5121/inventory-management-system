BEGIN;

-- CreateEnum
CREATE TYPE "InventoryCountState" AS ENUM ('OPEN', 'SUBMITTED', 'APPROVED', 'RECOUNTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ObservationKind" AS ENUM ('ASSET', 'STOCK');

-- CreateTable
CREATE TABLE "inventory_counts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "counter_id" UUID NOT NULL,
    "proposed_by" UUID NOT NULL,
    "reviewed_by" UUID,
    "location_code" VARCHAR(32) NOT NULL,
    "category_code" VARCHAR(32),
    "spot_check" BOOLEAN NOT NULL DEFAULT false,
    "location_codes" VARCHAR(32)[],
    "state" "InventoryCountState" NOT NULL DEFAULT 'OPEN',
    "snapshot" JSONB NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMPTZ(3),
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" VARCHAR(300),
    "previous_id" UUID,
    "posted" JSONB,

    CONSTRAINT "inventory_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "count_observations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "count_id" UUID NOT NULL,
    "key" VARCHAR(105) NOT NULL,
    "kind" "ObservationKind" NOT NULL,
    "code" VARCHAR(96) NOT NULL,
    "location_code" VARCHAR(32) NOT NULL,
    "quantity" DECIMAL(18,3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "count_observations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_counts_previous_id_key" ON "inventory_counts"("previous_id");

-- CreateIndex
CREATE INDEX "inventory_counts_counter_id_state_idx" ON "inventory_counts"("counter_id", "state");

-- CreateIndex
CREATE INDEX "inventory_counts_state_id_idx" ON "inventory_counts"("state", "id");

-- CreateIndex
CREATE INDEX "count_observations_count_id_id_idx" ON "count_observations"("count_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "count_observations_count_id_key_key" ON "count_observations"("count_id", "key");

-- AddForeignKey
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_previous_id_fkey" FOREIGN KEY ("previous_id") REFERENCES "inventory_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "count_observations" ADD CONSTRAINT "count_observations_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "inventory_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE UNIQUE INDEX "inventory_count_one_open_per_counter" ON "inventory_counts" ("counter_id")
WHERE "state" = 'OPEN';

ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_count_completed_state"
CHECK (cardinality("location_codes") BETWEEN 1 AND 500
  AND ("reviewed_by" IS NULL OR "reviewed_by" <> "counter_id")
  AND ("state" <> 'OPEN' OR "submitted_at" IS NULL)
  AND ("state" NOT IN ('SUBMITTED','APPROVED','RECOUNTED') OR "submitted_at" IS NOT NULL)
  AND num_nonnulls("reviewed_at","reviewed_by","review_note") =
      CASE WHEN "state" IN ('APPROVED','RECOUNTED','CANCELLED') THEN 3 ELSE 0 END
  AND ("state" = 'APPROVED') = ("posted" IS NOT NULL));

ALTER TABLE "count_observations" ADD CONSTRAINT "count_observation_quantity"
CHECK (("kind" = 'STOCK') = ("quantity" IS NOT NULL) AND ("quantity" IS NULL OR "quantity" >= 0));

COMMIT;
