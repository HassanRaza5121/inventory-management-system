BEGIN;

-- CreateEnum
CREATE TYPE "PurchaseState" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'ISSUED', 'CANCELLED');

-- CreateTable
CREATE TABLE "supply_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "requester_id" UUID NOT NULL,
    "employee_ref" VARCHAR(64) NOT NULL,
    "department" VARCHAR(32) NOT NULL,
    "item_code" VARCHAR(32) NOT NULL,
    "location_code" VARCHAR(32) NOT NULL,
    "kind" "ItemKind" NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "fulfilled" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "purpose" VARCHAR(300) NOT NULL,
    "need_by" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "request_key" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,

    CONSTRAINT "supply_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_id" UUID NOT NULL,
    "vendor_code" VARCHAR(32) NOT NULL,
    "proposed_by" UUID NOT NULL,
    "approved_by" UUID,
    "issued_by" UUID,
    "state" "PurchaseState" NOT NULL DEFAULT 'PENDING',
    "quantity" DECIMAL(18,3) NOT NULL,
    "accepted" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "unit_price" DECIMAL(18,2) NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'PKR',
    "note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "issued_at" TIMESTAMPTZ(3),

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "received_by" UUID NOT NULL,
    "accepted" DECIMAL(18,3) NOT NULL,
    "rejected" DECIMAL(18,3) NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "rejection_reason" VARCHAR(300),
    "request_key" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "stock_movement_id" UUID,
    "asset_ids" UUID[],
    "posted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipt_corrections" (
    "receipt_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "posted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stock_movement_id" UUID,

    CONSTRAINT "receipt_corrections_pkey" PRIMARY KEY ("receipt_id")
);

-- CreateTable
CREATE TABLE "supply_fulfillments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_id" UUID NOT NULL,
    "request_key" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "actor_id" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "stock_movement_id" UUID,
    "assignment_ids" UUID[],
    "posted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supply_fulfillments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "supply_requests_request_key_key" ON "supply_requests"("request_key");

-- CreateIndex
CREATE INDEX "supply_requests_requester_id_created_at_id_idx" ON "supply_requests"("requester_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "supply_requests_item_code_location_code_idx" ON "supply_requests"("item_code", "location_code");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_request_id_key" ON "purchase_orders"("request_id");

-- CreateIndex
CREATE INDEX "purchase_orders_state_created_at_id_idx" ON "purchase_orders"("state", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_request_key_key" ON "purchase_receipts"("request_key");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_stock_movement_id_key" ON "purchase_receipts"("stock_movement_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_order_id_reference_key" ON "purchase_receipts"("order_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "receipt_corrections_stock_movement_id_key" ON "receipt_corrections"("stock_movement_id");

-- CreateIndex
CREATE UNIQUE INDEX "supply_fulfillments_request_key_key" ON "supply_fulfillments"("request_key");

-- CreateIndex
CREATE UNIQUE INDEX "supply_fulfillments_stock_movement_id_key" ON "supply_fulfillments"("stock_movement_id");

-- CreateIndex
CREATE INDEX "supply_fulfillments_request_id_idx" ON "supply_fulfillments"("request_id");

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "supply_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_corrections" ADD CONSTRAINT "receipt_corrections_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "purchase_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supply_fulfillments" ADD CONSTRAINT "supply_fulfillments_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "supply_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "supply_requests" ADD CONSTRAINT "supply_request_quantities"
CHECK ("quantity" > 0 AND "fulfilled" >= 0 AND "fulfilled" <= "quantity" AND "kind" <> 'LICENSE');

ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_order_terms"
CHECK ("quantity" > 0 AND "accepted" >= 0 AND "accepted" <= "quantity"
  AND "unit_price" > 0 AND "total" > 0 AND "total" = round("unit_price" * "quantity", 2)
  AND "currency" = 'PKR'
  AND ("state" NOT IN ('APPROVED', 'ISSUED') OR ("approved_by" IS NOT NULL AND "decided_at" IS NOT NULL))
  AND ("state" <> 'ISSUED' OR ("issued_by" IS NOT NULL AND "issued_at" IS NOT NULL))
  AND ("approved_by" IS NULL OR "approved_by" <> "proposed_by"));

ALTER TABLE "purchase_receipts" ADD CONSTRAINT "receipt_quantities"
CHECK ("accepted" >= 0 AND "rejected" >= 0 AND "accepted" + "rejected" > 0
  AND ("rejected" = 0 OR ("rejection_reason" IS NOT NULL AND length(btrim("rejection_reason")) > 0)));

ALTER TABLE "supply_fulfillments" ADD CONSTRAINT "supply_fulfillment_positive" CHECK ("quantity" > 0);

CREATE FUNCTION ensure_independent_purchase_receiving()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM "purchase_orders"
       WHERE id = NEW."order_id" AND "state" = 'ISSUED' AND "issued_by" <> NEW."received_by") THEN
        RAISE EXCEPTION 'Receiving requires an issued order and independent actor' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER independent_purchase_receiving BEFORE INSERT ON "purchase_receipts"
FOR EACH ROW EXECUTE FUNCTION ensure_independent_purchase_receiving();

CREATE FUNCTION reject_purchase_history_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Posted purchasing history is append-only' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER immutable_purchase_receipt BEFORE UPDATE OR DELETE OR TRUNCATE ON "purchase_receipts"
FOR EACH STATEMENT EXECUTE FUNCTION reject_purchase_history_mutation();
CREATE TRIGGER immutable_receipt_correction BEFORE UPDATE OR DELETE OR TRUNCATE ON "receipt_corrections"
FOR EACH STATEMENT EXECUTE FUNCTION reject_purchase_history_mutation();
CREATE TRIGGER immutable_supply_fulfillment BEFORE UPDATE OR DELETE OR TRUNCATE ON "supply_fulfillments"
FOR EACH STATEMENT EXECUTE FUNCTION reject_purchase_history_mutation();

COMMIT;
