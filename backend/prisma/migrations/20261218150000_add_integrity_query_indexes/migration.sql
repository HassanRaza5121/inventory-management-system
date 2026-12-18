-- DropIndex
DROP INDEX "assets_physical_location_code_idx";

-- CreateIndex
CREATE INDEX "audit_events_entity_type_action_occurred_at_idx" ON "audit_events"("entity_type", "action", "occurred_at");

-- CreateIndex
CREATE INDEX "assets_physical_location_code_status_idx" ON "assets"("physical_location_code", "status");

-- CreateIndex
CREATE INDEX "purchase_orders_budget_year_idx" ON "purchase_orders"("budget_year");

-- CreateIndex
CREATE INDEX "purchase_receipts_posted_at_idx" ON "purchase_receipts"("posted_at");

-- CreateIndex
CREATE INDEX "asset_incidents_reported_at_idx" ON "asset_incidents"("reported_at");

-- CreateIndex
CREATE INDEX "supplier_credits_state_decided_at_idx" ON "supplier_credits"("state", "decided_at");
