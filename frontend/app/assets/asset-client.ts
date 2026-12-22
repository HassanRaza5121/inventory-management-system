export const buttonClass = "workspace-primary";
export const secondaryClass = "workspace-secondary";
export const inputClass = "workspace-input";
export const panelClass = "workspace-panel";
export const conditions = ["NEW", "GOOD", "FAIR", "DAMAGED"] as const;
export const statuses = [
  "IN_STOCK",
  "ASSIGNED",
  "UNDER_MAINTENANCE",
  "MISSING",
  "LOST",
  "RETIRED",
] as const;
export type Condition = (typeof conditions)[number];
export type Status = (typeof statuses)[number];

export function statusLabel(value: Status): string {
  switch (value) {
    case "IN_STOCK":
      return "In stock";
    case "ASSIGNED":
      return "Assigned";
    case "UNDER_MAINTENANCE":
      return "Pending inspection";
    case "MISSING":
      return "Missing";
    case "LOST":
      return "Lost";
    case "RETIRED":
      return "Retired";
  }
}

export interface Asset {
  id: string;
  tag: string;
  status: Status;
  version: number;
  serial: string | null;
  legacyIdentifier: string | null;
  condition: Condition;
  itemCode: string;
  item: { name: string };
  registeredAt: string;
  physicalLocationCode: string;
  physicalLocation: { name: string };
}

export interface Handover {
  id: string;
  assetId: string;
  dispositionAt: string | null;
  employeeRef: string | null;
  departmentCode: string | null;
  custodyLocationCode: string | null;
  custodianName: string;
  issuedByName: string;
  issuedAt: string;
  returnDueOn: string | null;
  issueCondition: Condition;
  issueLocationCode: string;
  response: "ACKNOWLEDGED" | "DISPUTED" | null;
  responseReason: string | null;
  respondedAt: string | null;
  returnedAt: string | null;
  transferredAt: string | null;
  transferredByName: string | null;
  transferReason: string | null;
  delegateRef: string | null;
  evidence: { id: string; createdAt: string }[];
  returnedByName: string | null;
  returnRequestedAt: string | null;
  returnRequestNote: string | null;
  returnAccessories: "COMPLETE" | "MISSING" | "NOT_APPLICABLE" | null;
  returnAccessoriesNote: string | null;
  returnCondition: Condition | null;
  returnLocationCode: string | null;
  asset: {
    tag: string;
    serial: string | null;
    itemCode: string;
    item: { name: string };
  };
}
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
export interface AssetDetail {
  asset: Asset;
  history: Page<Handover>;
}

export function post(path: string, input: object): Promise<Response> {
  return fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function value(form: FormData, field: string): string {
  const result = form.get(field);
  return typeof result === "string" ? result.trim() : "";
}

export function dateText(raw: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(raw));
}
