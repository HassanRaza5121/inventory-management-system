BEGIN;

-- CreateEnum
CREATE TYPE "SupplierSampleState" AS ENUM ('NOT_REQUIRED', 'EXPECTED', 'RECEIVED', 'PASSED', 'FAILED');

-- CreateEnum
CREATE TYPE "SourcingExceptionState" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "supply_requests" ADD COLUMN     "minimum_quotes" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "quote_id" UUID,
ADD COLUMN     "quote_version" INTEGER,
ADD COLUMN     "selection_reason" VARCHAR(300);

-- CreateTable
CREATE TABLE "sourcing_policy" (
    "id" SMALLINT NOT NULL,
    "minimum_quotes" SMALLINT NOT NULL,

    CONSTRAINT "sourcing_policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_quotes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_id" UUID NOT NULL,
    "vendor_code" VARCHAR(32) NOT NULL,
    "unit_price" DECIMAL(18,2) NOT NULL,
    "delivery_days" INTEGER NOT NULL,
    "terms" VARCHAR(300) NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "valid_until" DATE NOT NULL,
    "sample_state" "SupplierSampleState" NOT NULL DEFAULT 'NOT_REQUIRED',
    "sample_due" DATE,
    "sample_received_at" TIMESTAMPTZ(3),
    "sample_tested_at" TIMESTAMPTZ(3),
    "sample_tested_by" UUID,
    "sample_notes" VARCHAR(300),
    "sample_evidence" VARCHAR(120),

    CONSTRAINT "supplier_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sourcing_exceptions" (
    "request_id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "quote_version" INTEGER NOT NULL,
    "proposer_id" UUID NOT NULL,
    "rationale" VARCHAR(300) NOT NULL,
    "state" "SourcingExceptionState" NOT NULL DEFAULT 'PENDING',
    "reviewer_id" UUID,
    "review_note" VARCHAR(300),
    "reviewed_at" TIMESTAMPTZ(3),

    CONSTRAINT "sourcing_exceptions_pkey" PRIMARY KEY ("request_id")
);

-- CreateTable
CREATE TABLE "supplier_sample_attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "quote_id" UUID NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "content" BYTEA NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_sample_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_quotes_vendor_code_idx" ON "supplier_quotes"("vendor_code");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_quotes_request_id_vendor_code_key" ON "supplier_quotes"("request_id", "vendor_code");

-- CreateIndex
CREATE INDEX "sourcing_exceptions_quote_id_idx" ON "sourcing_exceptions"("quote_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_sample_attachments_quote_id_digest_key" ON "supplier_sample_attachments"("quote_id", "digest");

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "supplier_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_quotes" ADD CONSTRAINT "supplier_quotes_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "supply_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_quotes" ADD CONSTRAINT "supplier_quotes_vendor_code_fkey" FOREIGN KEY ("vendor_code") REFERENCES "vendors"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sourcing_exceptions" ADD CONSTRAINT "sourcing_exceptions_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "supply_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sourcing_exceptions" ADD CONSTRAINT "sourcing_exceptions_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "supplier_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_sample_attachments" ADD CONSTRAINT "supplier_sample_attachments_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "supplier_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "sourcing_policy" ADD CONSTRAINT "sourcing_policy_singleton"
CHECK ("id" = 1 AND "minimum_quotes" BETWEEN 1 AND 10);
INSERT INTO "sourcing_policy" ("id", "minimum_quotes") VALUES (1,3);

ALTER TABLE "supply_requests" ADD CONSTRAINT "supply_request_sourcing_minimum"
CHECK ("minimum_quotes" BETWEEN 0 AND 10);

ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_order_quote_version"
CHECK (("quote_id" IS NULL) = ("quote_version" IS NULL)
 AND ("quote_id" IS NOT NULL OR "selection_reason" IS NULL)
 AND ("quote_version" IS NULL OR "quote_version" >= 0));

ALTER TABLE "supplier_quotes" ADD CONSTRAINT "supplier_quote_terms"
CHECK ("unit_price" > 0 AND "delivery_days" BETWEEN 0 AND 365 AND "version" >= 0
 AND ("sample_state" = 'NOT_REQUIRED') = ("sample_due" IS NULL)
 AND ("sample_state" IN ('RECEIVED','PASSED','FAILED')) = ("sample_received_at" IS NOT NULL)
 AND num_nonnulls("sample_tested_at", "sample_tested_by") =
   CASE WHEN "sample_state" IN ('PASSED','FAILED') THEN 2 ELSE 0 END
 AND ("sample_tested_at" IS NULL OR "sample_tested_at" >= "sample_received_at"));

ALTER TABLE "sourcing_exceptions" ADD CONSTRAINT "sourcing_exception_independent"
CHECK (num_nonnulls("reviewer_id", "review_note", "reviewed_at") =
  CASE WHEN "state" = 'PENDING' THEN 0 ELSE 3 END
  AND ("reviewer_id" IS NULL OR "reviewer_id" <> "proposer_id"));

ALTER TABLE "supplier_sample_attachments" ADD CONSTRAINT "supplier_pdf_bounds"
CHECK (octet_length("content") BETWEEN 16 AND 2097152);

COMMIT;
