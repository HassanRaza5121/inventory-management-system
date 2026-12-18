BEGIN;

-- CreateEnum
CREATE TYPE "SupplierCreditState" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "supply_requests" ADD COLUMN     "finance_required" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "budget_year" SMALLINT,
ADD COLUMN     "duties" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "exchange_date" DATE,
ADD COLUMN     "exchange_rate" DECIMAL(12,6) NOT NULL DEFAULT 1,
ADD COLUMN     "exchange_source" VARCHAR(100),
ADD COLUMN     "first_approval_note" VARCHAR(300),
ADD COLUMN     "first_approved_at" TIMESTAMPTZ(3),
ADD COLUMN     "first_approver" UUID,
ADD COLUMN     "freight" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "policy_version" INTEGER,
ADD COLUMN     "reporting_total" DECIMAL(18,2),
ADD COLUMN     "requires_second" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "supplier_quotes" ADD COLUMN     "currency" CHAR(3) NOT NULL DEFAULT 'PKR',
ADD COLUMN     "duties" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "exchange_date" DATE,
ADD COLUMN     "exchange_rate" DECIMAL(12,6) NOT NULL DEFAULT 1,
ADD COLUMN     "exchange_source" VARCHAR(100),
ADD COLUMN     "freight" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "department_budgets" (
    "department_code" VARCHAR(32) NOT NULL,
    "year" SMALLINT NOT NULL,
    "allocation" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "department_budgets_pkey" PRIMARY KEY ("department_code","year")
);

-- CreateTable
CREATE TABLE "purchase_approval_policies" (
    "version" SERIAL NOT NULL,
    "second_approval_from" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_approval_policies_pkey" PRIMARY KEY ("version")
);

-- CreateTable
CREATE TABLE "supplier_credits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "reporting_pkr" DECIMAL(18,2) NOT NULL,
    "proposer_id" UUID NOT NULL,
    "reviewer_id" UUID,
    "state" "SupplierCreditState" NOT NULL DEFAULT 'PENDING',
    "reason" VARCHAR(300) NOT NULL,
    "review_note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "supplier_credits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "department_budgets_year_idx" ON "department_budgets"("year");

-- CreateIndex
CREATE INDEX "supplier_credits_order_id_state_idx" ON "supplier_credits"("order_id", "state");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_credits_order_id_reference_key" ON "supplier_credits"("order_id", "reference");

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_policy_version_fkey" FOREIGN KEY ("policy_version") REFERENCES "purchase_approval_policies"("version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_budgets" ADD CONSTRAINT "department_budgets_department_code_fkey" FOREIGN KEY ("department_code") REFERENCES "org_units"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_credits" ADD CONSTRAINT "supplier_credits_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


UPDATE "purchase_orders" SET "reporting_total" = "total";
ALTER TABLE "purchase_orders" ALTER COLUMN "reporting_total" SET NOT NULL;
ALTER TABLE "purchase_orders" DROP CONSTRAINT "purchase_order_terms";

ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_order_finance_terms"
CHECK ("quantity" > 0 AND "accepted" >= 0 AND "accepted" <= "quantity"
  AND "unit_price" > 0 AND "freight" >= 0 AND "duties" >= 0 AND "total" > 0
  AND "total" = round("unit_price" * "quantity", 2) + "freight" + "duties"
  AND "reporting_total" > 0 AND "reporting_total" = round("total" * "exchange_rate", 2)
  AND "currency" IN ('PKR','USD','EUR','GBP','AED','SAR') AND "exchange_rate" > 0
  AND ("currency" <> 'PKR' OR "exchange_rate" = 1)
  AND num_nonnulls("exchange_date", "exchange_source") = CASE WHEN "currency" = 'PKR' THEN 0 ELSE 2 END
  AND ("budget_year" IS NULL) = ("policy_version" IS NULL)
  AND (NOT "requires_second" OR "policy_version" IS NOT NULL)
  AND ("first_approver" IS NULL) = ("first_approved_at" IS NULL)
  AND ("first_approver" IS NULL OR ("requires_second" AND "first_approver" <> "proposed_by"))
  AND ("approved_by" IS NULL OR ("approved_by" <> "proposed_by" AND "approved_by" IS DISTINCT FROM "first_approver"))
  AND ("state" NOT IN ('APPROVED','ISSUED') OR ("approved_by" IS NOT NULL AND "decided_at" IS NOT NULL
    AND (NOT "requires_second" OR "first_approver" IS NOT NULL)))
  AND ("state" <> 'ISSUED' OR ("issued_by" IS NOT NULL AND "issued_at" IS NOT NULL)));

ALTER TABLE "supplier_quotes" ADD CONSTRAINT "supplier_quote_currency"
CHECK ("currency" IN ('PKR','USD','EUR','GBP','AED','SAR') AND "freight" >= 0 AND "duties" >= 0 AND "exchange_rate" > 0
  AND ("currency" <> 'PKR' OR "exchange_rate" = 1)
  AND num_nonnulls("exchange_date", "exchange_source") = CASE WHEN "currency" = 'PKR' THEN 0 ELSE 2 END);

ALTER TABLE "department_budgets" ADD CONSTRAINT "department_budget_amount"
CHECK ("year" BETWEEN 2000 AND 2100 AND "allocation" >= 0);

ALTER TABLE "purchase_approval_policies" ADD CONSTRAINT "purchase_approval_threshold"
CHECK ("second_approval_from" > 0);
INSERT INTO "purchase_approval_policies" ("second_approval_from") VALUES (250000);

ALTER TABLE "supplier_credits" ADD CONSTRAINT "supplier_credit_complete_decision"
CHECK ("amount" > 0 AND "reporting_pkr" > 0
  AND num_nonnulls("reviewer_id", "review_note", "decided_at") =
    CASE WHEN "state" = 'PENDING' THEN 0 ELSE 3 END
  AND ("reviewer_id" IS NULL OR "reviewer_id" <> "proposer_id"));

COMMIT;
