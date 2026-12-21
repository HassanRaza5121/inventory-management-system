\set ON_ERROR_STOP on
BEGIN READ ONLY ISOLATION LEVEL REPEATABLE READ;
SET LOCAL statement_timeout = '45s';

SELECT metric, value FROM (
  SELECT 'active_preventive_plans' AS metric, count(*)::text AS value
    FROM preventive_plans WHERE active
  UNION ALL SELECT 'eligible_warranties', count(*)::text
    FROM assets WHERE warranty_expires_on IS NOT NULL AND status NOT IN ('LOST', 'RETIRED')
  UNION ALL SELECT 'open_return_requests', count(*)::text FROM asset_assignments
    WHERE return_requested_at IS NOT NULL AND returned_at IS NULL
      AND transferred_at IS NULL AND disposition_at IS NULL
  UNION ALL SELECT 'equipment_requests', count(*)::text FROM equipment_requests
  UNION ALL SELECT 'approved_equipment_requests', count(*)::text
    FROM equipment_requests WHERE decision = 'APPROVED'
  UNION ALL SELECT 'open_assigned_repairs', count(*)::text
    FROM asset_incidents WHERE closed_at IS NULL AND technician_id IS NOT NULL
  UNION ALL SELECT 'finance_signoffs', count(*)::text
    FROM purchase_orders WHERE finance_approved_at IS NOT NULL
  UNION ALL SELECT 'lot_positions_with_stock', count(*)::text
    FROM stock_lot_positions WHERE on_hand > 0
  UNION ALL SELECT 'stock_lot_balance_digest',
    encode(sha256(convert_to(coalesce(jsonb_agg(
      jsonb_build_array(lot_id, location_code, on_hand) ORDER BY lot_id, location_code
    )::text, '[]'), 'UTF8')), 'hex')
    FROM stock_lot_positions
) evidence ORDER BY metric;

COMMIT;
