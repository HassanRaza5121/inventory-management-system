import type { ReportKind } from "./dto";

export type Cell = string | number | null;
export type ReportRow = Record<string, Cell>;

export interface Column {
  key: string;
  label: string;
  number?: boolean;
}

const col = (key: string, label: string, number = false): Column => ({
  key,
  label,
  ...(number ? { number } : {}),
});

export const definitions: Record<
  ReportKind,
  { title: string; columns: Column[] }
> = {
  spending: {
    title: "Monthly procurement spend",
    columns: [
      col("department", "Department"),
      col("month", "Month"),
      col("monthlyActual", "Monthly actual (PKR)", true),
      col("budget", "Annual allocation (PKR)", true),
      col("commitments", "Open commitments (PKR)", true),
      col("actual", "Annual recognized actual (PKR)", true),
      col("available", "Available allocation (PKR)", true),
    ],
  },
  holdings: {
    title: "Asset holdings",
    columns: [
      col("tag", "Asset tag"),
      col("item", "Item"),
      col("condition", "Condition"),
      col("status", "Status"),
      col("employeeRef", "Employee or delegate"),
      col("holder", "Accountable holder"),
      col("department", "Department"),
      col("location", "Physical location"),
    ],
  },
  shortages: {
    title: "Low stock",
    columns: [
      col("itemCode", "Item code"),
      col("item", "Item"),
      col("location", "Location"),
      col("unit", "Base unit"),
      col("onHand", "On hand", true),
      col("reorder", "Reorder point", true),
      col("inbound", "Expected inbound", true),
      col("suggested", "Suggested request", true),
    ],
  },
  repairs: {
    title: "Monthly repairs and cost",
    columns: [
      col("month", "Month"),
      col("department", "Department"),
      col("category", "Category"),
      col("reported", "Incidents opened", true),
      col("findings", "Repair outcomes", true),
      col("cost", "Recorded repair cost (PKR)", true),
    ],
  },
  stock: {
    title: "Current stock by location",
    columns: [
      col("itemCode", "Item code"),
      col("item", "Item"),
      col("location", "Location"),
      col("unit", "Base unit"),
      col("onHand", "On hand", true),
      col("inbound", "Expected inbound", true),
    ],
  },
  consumption: {
    title: "Monthly stock consumption",
    columns: [
      col("month", "Month"),
      col("itemCode", "Item code"),
      col("item", "Item"),
      col("location", "Location"),
      col("unit", "Base unit"),
      col("quantity", "Net issued", true),
    ],
  },
  returns: {
    title: "Pending equipment returns",
    columns: [
      col("tag", "Asset tag"),
      col("item", "Item"),
      col("holder", "Accountable holder"),
      col("department", "Department"),
      col("location", "Physical location"),
      col("requestedOn", "Return requested"),
      col("dueOn", "Expected return"),
    ],
  },
  warranties: {
    title: "Equipment warranty expiry",
    columns: [
      col("tag", "Asset tag"),
      col("item", "Item"),
      col("location", "Location"),
      col("provider", "Provider"),
      col("reference", "Warranty reference"),
      col("expiresOn", "Expiry date"),
      col("days", "Days to expiry", true),
    ],
  },
  licenses: {
    title: "License usage and renewals",
    columns: [
      col("item", "Product"),
      col("vendor", "Vendor"),
      col("entitlement", "Entitlement unit"),
      col("allocated", "Allocated", true),
      col("quantity", "Purchased", true),
      col("currency", "Currency"),
      col("cost", "Cost per billing cycle", true),
      col("cycle", "Billing cycle"),
      col("renewsOn", "Renewal date"),
      col("days", "Days to renewal", true),
    ],
  },
};
