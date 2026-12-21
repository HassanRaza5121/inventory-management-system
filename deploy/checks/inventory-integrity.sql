\set ON_ERROR_STOP on
BEGIN READ ONLY ISOLATION LEVEL REPEATABLE READ;
SET LOCAL statement_timeout = '45s';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (
      SELECT m.item_code, e.location_code, sum(e.delta) AS quantity
      FROM stock_entries e JOIN stock_movements m ON m.id = e.movement_id
      GROUP BY m.item_code, e.location_code
    ) ledger FULL JOIN stock_positions p USING (item_code, location_code)
    WHERE coalesce(p.on_hand, 0) <> coalesce(ledger.quantity, 0)
  ) THEN RAISE EXCEPTION 'Stock projection differs from posted ledger'; END IF;

  IF to_regclass('public.stock_lot_positions') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM (
        SELECT m.lot_id, e.location_code, sum(e.delta) AS quantity
        FROM stock_entries e JOIN stock_movements m ON m.id = e.movement_id
        WHERE m.lot_id IS NOT NULL GROUP BY m.lot_id, e.location_code
      ) ledger FULL JOIN stock_lot_positions p USING (lot_id, location_code)
      WHERE coalesce(p.on_hand, 0) <> coalesce(ledger.quantity, 0)
    ) THEN RAISE EXCEPTION 'Stock lot projection differs from posted ledger'; END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM assets a LEFT JOIN LATERAL (
      SELECT count(*) AS open_count FROM asset_assignments h
      WHERE h.asset_id = a.id AND h.returned_at IS NULL AND h.transferred_at IS NULL AND h.disposition_at IS NULL
    ) h ON true WHERE h.open_count > 1
      OR (a.status = 'ASSIGNED' AND h.open_count <> 1)
      OR (a.status IN ('IN_STOCK','LOST','RETIRED') AND h.open_count <> 0)
  ) THEN RAISE EXCEPTION 'Asset status and open custody disagree'; END IF;

  IF EXISTS (
    SELECT 1 FROM purchase_orders o LEFT JOIN LATERAL (
      SELECT sum(r.accepted) AS quantity FROM purchase_receipts r
      WHERE r.order_id = o.id AND NOT EXISTS (
        SELECT 1 FROM receipt_corrections c WHERE c.receipt_id = r.id
      )
    ) r ON true LEFT JOIN LATERAL (
      SELECT sum(c.reporting_pkr) AS credit FROM supplier_credits c
      WHERE c.order_id = o.id AND c.state = 'APPROVED'
    ) c ON true WHERE o.accepted <> coalesce(r.quantity, 0)
      OR coalesce(c.credit, 0) > round(o.reporting_total * o.accepted / o.quantity, 2)
  ) THEN RAISE EXCEPTION 'Order acceptance or supplier credit differs from recorded receipts'; END IF;

  IF EXISTS (
    SELECT 1 FROM software_licenses l JOIN license_grants g ON g.license_id = l.id
    WHERE g.revoked_at IS NULL GROUP BY l.id HAVING count(*) > l.quantity
  ) THEN RAISE EXCEPTION 'Active license allocations exceed purchased quantity'; END IF;
END;
$$;

SELECT 'inventory integrity checks passed' AS result;
COMMIT;
