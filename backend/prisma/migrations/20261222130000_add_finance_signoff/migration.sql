BEGIN;

-- AlterEnum
ALTER TYPE "AppRole" ADD VALUE 'FINANCE_MANAGER';

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "finance_approval_note" VARCHAR(300),
ADD COLUMN     "finance_approved_at" TIMESTAMPTZ(3),
ADD COLUMN     "finance_approved_by" UUID,
ADD COLUMN     "finance_signoff_required" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "purchase_approval_policies" ADD COLUMN     "finance_signoff_required" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE purchase_orders ADD CONSTRAINT finance_signoff_consistency CHECK (
  ((finance_approved_by IS NULL) = (finance_approved_at IS NULL))
  AND (finance_approved_by IS NOT NULL OR finance_approval_note IS NULL)
  AND (finance_approved_by IS NULL OR (finance_signoff_required AND finance_approved_by <> proposed_by
    AND finance_approved_by IS DISTINCT FROM approved_by AND finance_approved_by IS DISTINCT FROM first_approver))
  AND (NOT finance_signoff_required OR state NOT IN ('APPROVED', 'ISSUED') OR finance_approved_by IS NOT NULL)
);
COMMIT;
