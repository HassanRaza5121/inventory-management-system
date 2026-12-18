BEGIN;

-- CreateEnum
CREATE TYPE "StockMovementKind" AS ENUM ('OPENING', 'RECEIPT', 'ISSUE', 'RETURN', 'TRANSFER', 'SUPPLIER_RETURN', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'REVERSAL');

-- CreateTable
CREATE TABLE "stock_item_policies" (
    "item_code" VARCHAR(32) NOT NULL,
    "scale" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "stock_item_policies_pkey" PRIMARY KEY ("item_code")
);

-- CreateTable
CREATE TABLE "stock_unit_conversions" (
    "item_code" VARCHAR(32) NOT NULL,
    "unit" VARCHAR(24) NOT NULL,
    "factor" DECIMAL(18,3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "stock_unit_conversions_pkey" PRIMARY KEY ("item_code","unit")
);

-- CreateTable
CREATE TABLE "stock_positions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_code" VARCHAR(32) NOT NULL,
    "location_code" VARCHAR(32) NOT NULL,
    "on_hand" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "reorder_point" DECIMAL(18,3),
    "target" DECIMAL(18,3),
    "inbound" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "inbound_reference" VARCHAR(100),

    CONSTRAINT "stock_positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" "StockMovementKind" NOT NULL,
    "item_code" VARCHAR(32) NOT NULL,
    "from_code" VARCHAR(32),
    "to_code" VARCHAR(32),
    "unit" VARCHAR(24) NOT NULL,
    "entered" DECIMAL(18,3) NOT NULL,
    "factor" DECIMAL(18,3) NOT NULL,
    "base_quantity" DECIMAL(18,3) NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "reason" VARCHAR(300),
    "actor_id" UUID NOT NULL,
    "actor_name" VARCHAR(120) NOT NULL,
    "request_key" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "posted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reverses_id" UUID,
    "related_issue_id" UUID,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_entries" (
    "movement_id" UUID NOT NULL,
    "location_code" VARCHAR(32) NOT NULL,
    "delta" DECIMAL(18,3) NOT NULL,

    CONSTRAINT "stock_entries_pkey" PRIMARY KEY ("movement_id","location_code")
);

-- CreateIndex
CREATE INDEX "stock_positions_location_code_idx" ON "stock_positions"("location_code");

-- CreateIndex
CREATE UNIQUE INDEX "stock_positions_item_code_location_code_key" ON "stock_positions"("item_code", "location_code");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_request_key_key" ON "stock_movements"("request_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_reverses_id_key" ON "stock_movements"("reverses_id");

-- CreateIndex
CREATE INDEX "stock_movements_item_code_posted_at_id_idx" ON "stock_movements"("item_code", "posted_at", "id");

-- CreateIndex
CREATE INDEX "stock_movements_related_issue_id_idx" ON "stock_movements"("related_issue_id");

-- CreateIndex
CREATE INDEX "stock_movements_from_code_idx" ON "stock_movements"("from_code");

-- CreateIndex
CREATE INDEX "stock_movements_to_code_idx" ON "stock_movements"("to_code");

-- CreateIndex
CREATE INDEX "stock_entries_location_code_idx" ON "stock_entries"("location_code");

-- AddForeignKey
ALTER TABLE "stock_item_policies" ADD CONSTRAINT "stock_item_policies_item_code_fkey" FOREIGN KEY ("item_code") REFERENCES "item_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_unit_conversions" ADD CONSTRAINT "stock_unit_conversions_item_code_fkey" FOREIGN KEY ("item_code") REFERENCES "item_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_positions" ADD CONSTRAINT "stock_positions_item_code_fkey" FOREIGN KEY ("item_code") REFERENCES "item_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_positions" ADD CONSTRAINT "stock_positions_location_code_fkey" FOREIGN KEY ("location_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_item_code_fkey" FOREIGN KEY ("item_code") REFERENCES "item_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_from_code_fkey" FOREIGN KEY ("from_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_to_code_fkey" FOREIGN KEY ("to_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_reverses_id_fkey" FOREIGN KEY ("reverses_id") REFERENCES "stock_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_related_issue_id_fkey" FOREIGN KEY ("related_issue_id") REFERENCES "stock_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_movement_id_fkey" FOREIGN KEY ("movement_id") REFERENCES "stock_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_location_code_fkey" FOREIGN KEY ("location_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "stock_item_policies" ADD CONSTRAINT "stock_scale_allowed" CHECK ("scale" BETWEEN 0 AND 3);
ALTER TABLE "stock_unit_conversions" ADD CONSTRAINT "stock_conversion_positive" CHECK ("factor" > 0);
ALTER TABLE "stock_positions" ADD CONSTRAINT "stock_position_nonnegative" CHECK ("on_hand" >= 0);
ALTER TABLE "stock_positions" ADD CONSTRAINT "stock_reorder_bounds"
CHECK (("reorder_point" IS NULL AND "target" IS NULL AND "inbound" = 0 AND "inbound_reference" IS NULL)
    OR ("reorder_point" IS NOT NULL AND "target" IS NOT NULL
        AND "reorder_point" >= 0 AND "target" >= "reorder_point"
        AND "inbound" >= 0 AND ("inbound" > 0) = ("inbound_reference" IS NOT NULL)));
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entry_nonzero" CHECK ("delta" <> 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movement_exact_quantity"
CHECK ("entered" > 0 AND "factor" > 0 AND "base_quantity" > 0 AND "entered" * "factor" = "base_quantity");
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movement_locations"
CHECK (
    ("kind" IN ('OPENING', 'RECEIPT', 'RETURN', 'ADJUSTMENT_IN') AND "from_code" IS NULL AND "to_code" IS NOT NULL)
 OR ("kind" IN ('ISSUE', 'SUPPLIER_RETURN', 'ADJUSTMENT_OUT') AND "from_code" IS NOT NULL AND "to_code" IS NULL)
 OR ("kind" = 'TRANSFER' AND "from_code" IS NOT NULL AND "to_code" IS NOT NULL AND "from_code" <> "to_code")
 OR ("kind" = 'REVERSAL' AND "from_code" IS DISTINCT FROM "to_code")
);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movement_links"
CHECK (("kind" = 'REVERSAL') = ("reverses_id" IS NOT NULL)
   AND ("kind" = 'RETURN') = ("related_issue_id" IS NOT NULL)
   AND "id" IS DISTINCT FROM "reverses_id" AND "id" IS DISTINCT FROM "related_issue_id");
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movement_reason_required"
CHECK ("kind" NOT IN ('ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'SUPPLIER_RETURN', 'REVERSAL')
   OR ("reason" IS NOT NULL AND length(btrim("reason")) > 0));

CREATE UNIQUE INDEX "stock_opening_per_location" ON "stock_movements" ("item_code", "to_code") WHERE "kind" = 'OPENING';

CREATE FUNCTION reject_stock_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Posted stock is append-only' USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER stock_movements_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "stock_movements"
FOR EACH STATEMENT EXECUTE FUNCTION reject_stock_mutation();
CREATE TRIGGER stock_entries_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "stock_entries"
FOR EACH STATEMENT EXECUTE FUNCTION reject_stock_mutation();

CREATE FUNCTION apply_stock_entry()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    item varchar(32);
BEGIN
    SELECT "item_code" INTO STRICT item FROM "stock_movements" WHERE "id" = NEW."movement_id";
    INSERT INTO "stock_positions" ("item_code", "location_code")
    VALUES (item, NEW."location_code") ON CONFLICT ("item_code", "location_code") DO NOTHING;
    UPDATE "stock_positions" SET "on_hand" = "on_hand" + NEW."delta"
    WHERE "item_code" = item AND "location_code" = NEW."location_code" AND "on_hand" + NEW."delta" >= 0;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Insufficient stock' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER stock_entry_projection AFTER INSERT ON "stock_entries"
FOR EACH ROW EXECUTE FUNCTION apply_stock_entry();

CREATE FUNCTION validate_posted_stock()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    posted "stock_movements"%ROWTYPE;
    upstream "stock_movements"%ROWTYPE;
    total integer;
    expected integer;
    matching integer;
BEGIN
    IF TG_TABLE_NAME = 'stock_entries' THEN
        SELECT * INTO STRICT posted FROM "stock_movements" WHERE "id" = NEW."movement_id";
    ELSE
        posted := NEW;
    END IF;
    expected := num_nonnulls(posted."from_code", posted."to_code");
    SELECT count(*), count(*) FILTER (WHERE ("location_code" = posted."from_code" AND "delta" = -posted."base_quantity")
        OR ("location_code" = posted."to_code" AND "delta" = posted."base_quantity"))
    INTO total, matching FROM "stock_entries" WHERE "movement_id" = posted."id";
    IF total <> expected OR matching <> expected THEN
        RAISE EXCEPTION 'Stock entries must match the posted movement' USING ERRCODE = '23514';
    END IF;
    IF posted."reverses_id" IS NOT NULL THEN
        SELECT * INTO STRICT upstream FROM "stock_movements" WHERE "id" = posted."reverses_id";
        IF upstream."kind" = 'REVERSAL' OR posted."item_code" <> upstream."item_code"
            OR posted."from_code" IS DISTINCT FROM upstream."to_code" OR posted."to_code" IS DISTINCT FROM upstream."from_code"
            OR posted."base_quantity" <> upstream."base_quantity"
            OR posted."entered" <> upstream."entered" OR posted."unit" <> upstream."unit" OR posted."factor" <> upstream."factor" THEN
            RAISE EXCEPTION 'Reversal must offset its original movement' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF posted."related_issue_id" IS NOT NULL THEN
        SELECT * INTO STRICT upstream FROM "stock_movements" WHERE "id" = posted."related_issue_id";
        IF upstream."kind" <> 'ISSUE' OR posted."item_code" <> upstream."item_code" THEN
            RAISE EXCEPTION 'Return must reference an issue for the same item' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER stock_movement_balanced AFTER INSERT ON "stock_movements"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_posted_stock();
CREATE CONSTRAINT TRIGGER stock_entry_matches_movement AFTER INSERT ON "stock_entries"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_posted_stock();

COMMIT;
