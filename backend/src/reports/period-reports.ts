import { Prisma } from "../generated/prisma/client";
import { ReportFilters } from "./dto";
import { ReportRow } from "./report-definitions";

export function reportingMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}`;
}

const bounds = (month: string) => Prisma.sql`
bounds AS (
  SELECT (${month + "-01"}::date::timestamp AT TIME ZONE 'Asia/Karachi') AS lower,
    ((${month + "-01"}::date + interval '1 month') AT TIME ZONE 'Asia/Karachi') AS upper
)`;

export function spending(
  tx: Prisma.TransactionClient,
  filters: ReportFilters,
  offset: number,
  limit: number,
) {
  const month = filters.month ?? reportingMonth();
  const year = Number(month.slice(0, 4));
  const department = filters.departmentCode ?? null;
  return tx.$queryRaw<ReportRow[]>`
    WITH ${bounds(month)}, events AS (
      SELECT r.order_id, r.posted_at AS occurred, r.id AS reference, r.accepted AS quantity, 0 AS stage
      FROM purchase_receipts r WHERE r.accepted > 0
      UNION ALL
      SELECT r.order_id, c.posted_at, c.receipt_id, -r.accepted, 1
      FROM receipt_corrections c JOIN purchase_receipts r ON r.id = c.receipt_id WHERE r.accepted > 0
    ), running AS (
      SELECT e.*,
        sum(e.quantity) OVER (PARTITION BY e.order_id ORDER BY e.occurred,e.stage,e.reference ROWS UNBOUNDED PRECEDING) AS accepted
      FROM events e CROSS JOIN bounds b WHERE e.occurred < b.upper
    ), entries AS (
      SELECT sr.department,
        round(o.reporting_total * r.accepted / o.quantity, 2)
        - round(o.reporting_total * (r.accepted - r.quantity) / o.quantity, 2) AS amount
      FROM running r JOIN purchase_orders o ON o.id = r.order_id
      JOIN supply_requests sr ON sr.id = o.request_id CROSS JOIN bounds b WHERE r.occurred >= b.lower
      UNION ALL
      SELECT sr.department, -c.reporting_pkr
      FROM supplier_credits c JOIN purchase_orders o ON o.id = c.order_id JOIN supply_requests sr ON sr.id = o.request_id
      CROSS JOIN bounds b WHERE c.state = 'APPROVED' AND c.decided_at >= b.lower AND c.decided_at < b.upper
    ), monthly AS (
      SELECT department, sum(amount) AS amount FROM entries GROUP BY department
    ), attributed AS (
      SELECT sr.department, o.id, round(o.reporting_total * o.accepted / o.quantity, 2) AS gross, o.reporting_total, o.state
      FROM purchase_orders o JOIN supply_requests sr ON sr.id = o.request_id WHERE o.budget_year = ${year}
    ), year_totals AS (
      SELECT a.department, sum(a.gross - coalesce(c.amount, 0)) AS actual,
        sum(CASE WHEN a.state IN ('APPROVED','ISSUED') THEN a.reporting_total - a.gross ELSE 0 END) AS committed
      FROM attributed a LEFT JOIN LATERAL (
        SELECT sum(reporting_pkr) AS amount FROM supplier_credits WHERE order_id = a.id AND state = 'APPROVED'
      ) c ON true GROUP BY a.department
    ), departments AS (
      SELECT department_code AS department FROM department_budgets WHERE year = ${year}
      UNION SELECT department FROM monthly
      UNION SELECT department FROM year_totals
    )
    SELECT d.department, ${month}::text AS month, coalesce(m.amount, 0)::numeric(30,2)::text AS "monthlyActual",
      b.allocation::text AS budget, coalesce(y.committed, 0)::numeric(30,2)::text AS commitments,
      coalesce(y.actual, 0)::numeric(30,2)::text AS actual,
      (b.allocation - coalesce(y.actual, 0) - coalesce(y.committed, 0))::numeric(30,2)::text AS available
    FROM departments d LEFT JOIN monthly m USING (department)
    LEFT JOIN year_totals y USING (department)
    LEFT JOIN department_budgets b ON b.department_code = d.department AND b.year = ${year}
    WHERE (${department}::varchar IS NULL OR d.department = ${department}::varchar)
    ORDER BY d.department OFFSET ${offset} LIMIT ${limit}
  `;
}

export function repairs(
  tx: Prisma.TransactionClient,
  filters: ReportFilters,
  offset: number,
  limit: number,
) {
  const month = filters.month ?? reportingMonth();
  const department = filters.departmentCode ?? null;
  const category = filters.categoryCode ?? null;
  return tx.$queryRaw<ReportRow[]>`
    WITH ${bounds(month)}, measures AS (
      SELECT i.report_department AS department, i.report_category AS category, 1 AS reported, 0 AS findings, 0::numeric AS cost
      FROM asset_incidents i CROSS JOIN bounds b WHERE i.reported_at >= b.lower AND i.reported_at < b.upper
      UNION ALL
      SELECT i.report_department, i.report_category, 0, 1,
        CASE WHEN (a.details->>'repairCost') ~ '^[0-9]{1,13}(\\.[0-9]{1,2})?$'
          THEN (a.details->>'repairCost')::numeric ELSE 0 END
      FROM audit_events a JOIN asset_incidents i ON i.id::text = a.entity_id CROSS JOIN bounds b
      WHERE a.entity_type = 'asset-incident' AND a.action IN ('asset.incident_repaired','asset.incident_unrepairable')
        AND a.occurred_at >= b.lower AND a.occurred_at < b.upper
    )
    SELECT ${month}::text AS month, coalesce(department, 'Unrecorded') AS department,
      coalesce(category, 'Unrecorded') AS category, sum(reported)::int AS reported,
      sum(findings)::int AS findings, sum(cost)::numeric(30,2)::text AS cost
    FROM measures WHERE (${department}::varchar IS NULL OR department = ${department}::varchar)
      AND (${category}::varchar IS NULL OR category = ${category}::varchar)
    GROUP BY department, category ORDER BY department NULLS LAST, category NULLS LAST OFFSET ${offset} LIMIT ${limit}
  `;
}

export function consumption(
  tx: Prisma.TransactionClient,
  filters: ReportFilters,
  offset: number,
  limit: number,
) {
  const month = filters.month ?? reportingMonth();
  return tx.$queryRaw<ReportRow[]>`
    WITH ${bounds(month)}
    SELECT ${month}::text AS month, m.item_code AS "itemCode", i.name AS item,
        e.location_code AS location, i.base_unit AS unit, (-SUM(e.delta))::text AS quantity
    FROM stock_movements m
    JOIN stock_entries e ON e.movement_id = m.id
    JOIN item_definitions i ON i.code = m.item_code
    LEFT JOIN stock_movements prior ON prior.id = m.reverses_id
    CROSS JOIN bounds b
    WHERE m.posted_at >= b.lower AND m.posted_at < b.upper
      AND (m.kind IN ('ISSUE', 'RETURN') OR prior.kind IN ('ISSUE', 'RETURN'))
      AND (${filters.locationCode ?? null}::text IS NULL OR e.location_code = ${filters.locationCode ?? null})
      AND (${filters.categoryCode ?? null}::text IS NULL OR i.category_code = ${filters.categoryCode ?? null})
    GROUP BY m.item_code, i.name, e.location_code, i.base_unit
    ORDER BY m.item_code, e.location_code
    LIMIT ${limit} OFFSET ${offset}
  `;
}
