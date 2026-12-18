BEGIN;

-- CreateEnum
CREATE TYPE "ReconciliationStatus" AS ENUM ('PENDING', 'APPLIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReconciliationKind" AS ENUM ('ASSET_MISSING', 'STOCK_COUNT');

-- CreateTable
CREATE TABLE "opening_imports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "token_hash" CHAR(64) NOT NULL,
    "actor_id" UUID NOT NULL,
    "file_hash" CHAR(64) NOT NULL,
    "state_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "committed_at" TIMESTAMPTZ(3),
    "result" JSONB,

    CONSTRAINT "opening_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_reconciliations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" "ReconciliationKind" NOT NULL,
    "status" "ReconciliationStatus" NOT NULL DEFAULT 'PENDING',
    "proposer_id" UUID NOT NULL,
    "reviewer_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "reason" VARCHAR(300) NOT NULL,
    "decision_note" VARCHAR(300),
    "snapshot" JSONB NOT NULL,
    "correction_id" UUID,

    CONSTRAINT "inventory_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "opening_imports_token_hash_key" ON "opening_imports"("token_hash");

-- CreateIndex
CREATE INDEX "opening_imports_expires_at_idx" ON "opening_imports"("expires_at");

-- CreateIndex
CREATE INDEX "inventory_reconciliations_status_id_idx" ON "inventory_reconciliations"("status", "id");

-- AddForeignKey
ALTER TABLE "opening_imports" ADD CONSTRAINT "opening_imports_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reconciliations" ADD CONSTRAINT "inventory_reconciliations_proposer_id_fkey" FOREIGN KEY ("proposer_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reconciliations" ADD CONSTRAINT "inventory_reconciliations_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "opening_imports" ADD CONSTRAINT "opening_import_complete_commit"
CHECK (("committed_at" IS NULL) = ("result" IS NULL));

ALTER TABLE "inventory_reconciliations" ADD CONSTRAINT "inventory_reconciliation_complete_decision"
CHECK (num_nonnulls("reviewer_id", "decided_at", "decision_note") =
  CASE WHEN "status" = 'PENDING' THEN 0 ELSE 3 END
  AND ("status" = 'APPLIED') = ("correction_id" IS NOT NULL)
  AND ("reviewer_id" IS NULL OR "reviewer_id" <> "proposer_id"));

COMMIT;
