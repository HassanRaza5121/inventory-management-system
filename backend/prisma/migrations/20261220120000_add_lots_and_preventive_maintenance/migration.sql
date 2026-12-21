BEGIN;

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "lot_id" UUID;

-- CreateTable
CREATE TABLE "stock_lots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_code" VARCHAR(32) NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "expires_on" DATE,

    CONSTRAINT "stock_lots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_lot_positions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lot_id" UUID NOT NULL,
    "location_code" VARCHAR(32) NOT NULL,
    "on_hand" DECIMAL(18,3) NOT NULL DEFAULT 0,

    CONSTRAINT "stock_lot_positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preventive_plans" (
    "id" UUID NOT NULL,
    "definition_hash" CHAR(64) NOT NULL,
    "asset_id" UUID NOT NULL,
    "task" VARCHAR(120) NOT NULL,
    "instructions" VARCHAR(600),
    "next_due_on" DATE NOT NULL,
    "interval_days" SMALLINT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "preventive_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preventive_completions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plan_id" UUID NOT NULL,
    "due_on" DATE NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "technician_id" UUID NOT NULL,
    "notes" VARCHAR(600) NOT NULL,

    CONSTRAINT "preventive_completions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_lots_expires_on_id_idx" ON "stock_lots"("expires_on", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_lots_item_code_code_key" ON "stock_lots"("item_code", "code");

-- CreateIndex
CREATE UNIQUE INDEX "stock_lots_id_item_code_key" ON "stock_lots"("id", "item_code");

-- CreateIndex
CREATE INDEX "stock_lot_positions_location_code_lot_id_idx" ON "stock_lot_positions"("location_code", "lot_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_lot_positions_lot_id_location_code_key" ON "stock_lot_positions"("lot_id", "location_code");

-- CreateIndex
CREATE INDEX "preventive_plans_active_next_due_on_id_idx" ON "preventive_plans"("active", "next_due_on", "id");

-- CreateIndex
CREATE INDEX "preventive_plans_asset_id_active_idx" ON "preventive_plans"("asset_id", "active");

-- CreateIndex
CREATE UNIQUE INDEX "preventive_completions_plan_id_due_on_key" ON "preventive_completions"("plan_id", "due_on");

-- CreateIndex
CREATE INDEX "stock_movements_lot_id_idx" ON "stock_movements"("lot_id");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_lot_id_item_code_fkey" FOREIGN KEY ("lot_id", "item_code") REFERENCES "stock_lots"("id", "item_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_lots" ADD CONSTRAINT "stock_lots_item_code_fkey" FOREIGN KEY ("item_code") REFERENCES "item_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_lot_positions" ADD CONSTRAINT "stock_lot_positions_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "stock_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_lot_positions" ADD CONSTRAINT "stock_lot_positions_location_code_fkey" FOREIGN KEY ("location_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preventive_plans" ADD CONSTRAINT "preventive_plans_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preventive_completions" ADD CONSTRAINT "preventive_completions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "preventive_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preventive_completions" ADD CONSTRAINT "preventive_completions_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE stock_lot_positions ADD CONSTRAINT stock_lot_nonnegative CHECK (on_hand >= 0);
ALTER TABLE preventive_plans ADD CONSTRAINT preventive_interval CHECK (interval_days BETWEEN 1 AND 366);

CREATE FUNCTION apply_stock_lot_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    posting_lot uuid;
    posting_item varchar(32);
BEGIN
    SELECT lot_id, item_code INTO STRICT posting_lot, posting_item
    FROM stock_movements WHERE id = NEW.movement_id;
    -- The aggregate projection trigger executes before this trigger.
    IF posting_lot IS NULL THEN
        IF NEW.delta < 0 AND (SELECT p.on_hand FROM stock_positions p
            WHERE p.item_code = posting_item AND p.location_code = NEW.location_code)
            < (SELECT COALESCE(SUM(p.on_hand), 0) FROM stock_lot_positions p
                JOIN stock_lots l ON l.id = p.lot_id
                WHERE l.item_code = posting_item AND p.location_code = NEW.location_code)
        THEN
            RAISE EXCEPTION 'Insufficient untracked stock' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.delta > 0 THEN
        INSERT INTO stock_lot_positions (lot_id, location_code, on_hand)
        VALUES (posting_lot, NEW.location_code, NEW.delta)
        ON CONFLICT (lot_id, location_code) DO UPDATE
        SET on_hand = stock_lot_positions.on_hand + EXCLUDED.on_hand;
    ELSE
        UPDATE stock_lot_positions SET on_hand = on_hand + NEW.delta
        WHERE lot_id = posting_lot AND location_code = NEW.location_code;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No balance exists for the stock lot at this location';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER stock_lot_entry_projection AFTER INSERT ON stock_entries
FOR EACH ROW EXECUTE FUNCTION apply_stock_lot_entry();

CREATE OR REPLACE FUNCTION validate_posted_stock()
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
            OR posted."lot_id" IS DISTINCT FROM upstream."lot_id"
            OR posted."base_quantity" <> upstream."base_quantity"
            OR posted."entered" <> upstream."entered" OR posted."unit" <> upstream."unit" OR posted."factor" <> upstream."factor" THEN
            RAISE EXCEPTION 'Reversal must offset its original movement' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF posted."related_issue_id" IS NOT NULL THEN
        SELECT * INTO STRICT upstream FROM "stock_movements" WHERE "id" = posted."related_issue_id";
        IF upstream."kind" <> 'ISSUE' OR posted."item_code" <> upstream."item_code"
            OR posted."lot_id" IS DISTINCT FROM upstream."lot_id" THEN
            RAISE EXCEPTION 'Return must reference an issue for the same item and lot' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER preventive_completions_immutable
BEFORE UPDATE OR DELETE OR TRUNCATE ON preventive_completions
FOR EACH STATEMENT EXECUTE FUNCTION reject_stock_mutation();

COMMIT;
