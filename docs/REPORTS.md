# Inventory reports

Open **Inventory reports** to see the reports and dashboard measures available to your role.

| Report                     | Contents and scope                                                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monthly procurement spend  | Received value, physical receipt corrections and approved supplier credits by month and department. Annual budget amounts use the order’s captured budget year. |
| Asset holdings             | Current open custody, accountable employee or delegate, asset status and location. HR sees holdings only in explicitly covered departments.                     |
| Low stock                  | Active stock positions at or below the reorder point, current inbound and suggested request quantity. The request shortcut prefills the item and location.      |
| Monthly repairs and cost   | Incidents opened, repair outcomes and recorded PKR cost by month, department and category.                                                                      |
| License usage and renewals | Current purchased and allocated units, billing costs in their contract currencies and renewal dates. Available to IT Head, Executive and Super Admin.           |

Reporting months use Asia/Karachi time. Procurement reports recognize partial receipts proportionally at the captured landed value and subtract credits and physical corrections in the month they are posted. The annual budget figures report allocations, current commitments, recognized actuals and available balance. Compare monthly actuals with the matching month and annual figures with their budget year. Repair department and category are recorded when an incident is opened. Existing incidents without a recorded value appear as **Unrecorded**.

Apply filters before exporting. The screen shows up to 50 rows per page. CSV and Excel downloads include up to 500 matching rows. Narrow the filters if prompted. Exports obey the same access rules as the screen and create an audit record. Formula-like text is escaped in CSV and written as text in Excel. Large exact amounts are preserved as text where Excel’s numeric precision would change them.

Report type, applied filters and page are reflected in the address bar. Bookmark the view or use browser Back and Forward to revisit it. Reopening the link applies the current account’s permissions.

## Operational reports and role dashboards

Open **Inventory reports** from the sidebar. **Current stock by location** uses ledger balances and base units. **Monthly stock consumption** nets issues, employee returns and the corresponding reversals in the month they were posted. It excludes transfers and incidental stock adjustments. **Pending equipment returns** lists open handovers with a due date or return request and applies existing custody and department scope. **Equipment warranty expiry** lists expiry dates and remaining days for recorded warranties on active equipment in the IT and Executive scope.

The workspace dashboard shows action counts for the signed-in role. Department Managers see pending requests in their assigned department. HR sees onboarding and clearance in covered departments. Technicians see assigned open repairs. Finance sees orders awaiting a separate Finance decision. These measures use the same authentication and business scope as the underlying workflow.
