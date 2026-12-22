BEGIN;

CREATE TABLE "stock_receipt_imports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_id" UUID NOT NULL,
    "sheet_hash" CHAR(64) NOT NULL,
    "posted_hash" CHAR(64),
    "preview" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "committed_at" TIMESTAMPTZ(3),
    "movement_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    CONSTRAINT "stock_receipt_imports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_receipt_imports_actor_id_fkey"
        FOREIGN KEY ("actor_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "stock_receipt_imports_posted_hash_key" ON "stock_receipt_imports"("posted_hash");
CREATE INDEX "stock_receipt_imports_actor_id_expires_at_idx" ON "stock_receipt_imports"("actor_id", "expires_at");

COMMIT;
