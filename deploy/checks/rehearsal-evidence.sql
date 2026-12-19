\set ON_ERROR_STOP on
BEGIN READ ONLY ISOLATION LEVEL REPEATABLE READ;
SET LOCAL statement_timeout = '45s';

SELECT metric, value FROM (
  SELECT 'assets' AS metric, count(*)::text AS value FROM assets
  UNION ALL SELECT 'open_custody', count(*)::text FROM asset_assignments
    WHERE returned_at IS NULL AND transferred_at IS NULL AND disposition_at IS NULL
  UNION ALL SELECT 'stock_entries', count(*)::text FROM stock_entries
  UNION ALL SELECT 'stock_quantity_by_item_and_location',
    encode(sha256(convert_to(coalesce(jsonb_agg(
      jsonb_build_array(item_code, location_code, on_hand) ORDER BY item_code, location_code
    )::text, '[]'), 'UTF8')), 'hex') FROM stock_positions
  UNION ALL SELECT 'purchase_receipts', count(*)::text FROM purchase_receipts
  UNION ALL SELECT 'purchase_receipt_quantity', coalesce(sum(accepted), 0)::text FROM purchase_receipts
  UNION ALL SELECT 'license_entitlements', count(*)::text FROM software_licenses
  UNION ALL SELECT 'active_license_grants', count(*)::text FROM license_grants WHERE revoked_at IS NULL
  UNION ALL SELECT 'handover_files', count(*)::text FROM handover_evidence
  UNION ALL SELECT 'fault_photos', count(*)::text FROM asset_fault_photos
  UNION ALL SELECT 'supplier_sample_files', count(*)::text FROM supplier_sample_attachments
  UNION ALL SELECT 'attachment_digest',
    encode(sha256(convert_to(coalesce(jsonb_agg(
      jsonb_build_array(source, digest) ORDER BY source, digest
    )::text, '[]'), 'UTF8')), 'hex')
  FROM (
    SELECT 'handover' AS source, encode(sha256(content), 'hex') AS digest FROM handover_evidence
    UNION ALL SELECT 'incident', encode(sha256(content), 'hex') FROM asset_fault_photos
    UNION ALL SELECT 'supplier', encode(sha256(content), 'hex') FROM supplier_sample_attachments
  ) files
) evidence ORDER BY metric;

COMMIT;
