export const buttonStyle = "workspace-primary";
export const secondaryStyle = "workspace-secondary";
export const inputStyle = "workspace-input";
export const panelStyle = "workspace-panel";
export const kinds = {
  OPENING: "Opening balance",
  RECEIPT: "Receipt",
  ISSUE: "Issue",
  RETURN: "Usable return",
  TRANSFER: "Transfer",
  SUPPLIER_RETURN: "Supplier return",
  ADJUSTMENT_IN: "Increase adjustment",
  ADJUSTMENT_OUT: "Decrease adjustment",
  REVERSAL: "Reversal",
} as const;

export type Kind = keyof typeof kinds;
export type PostingKind = Exclude<Kind, "REVERSAL">;
export const storeKinds: PostingKind[] = [
  "RECEIPT",
  "ISSUE",
  "RETURN",
  "TRANSFER",
  "SUPPLIER_RETURN",
];
export const itKinds: PostingKind[] = [
  "OPENING",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
];

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
export interface Position {
  id: string;
  itemCode: string;
  locationCode: string;
  onHand: string;
  reorderPoint: string | null;
  target: string | null;
  inbound: string;
  inboundReference: string | null;
  manualInbound?: string;
  manualInboundReference?: string | null;
  suggestedOrder: string;
  active: boolean;
  low: boolean;
  item: { name: string; baseUnit: string };
  location: { name: string };
}
export interface LotBalance {
  id: string;
  onHand: string;
  locationCode: string;
  daysLeft: number | null;
  lot: {
    code: string;
    itemCode: string;
    expiresOn: string | null;
    item: { name: string; baseUnit: string };
  };
}
export interface Movement {
  lot: { code: string; expiresOn: string | null } | null;
  id: string;
  kind: Kind;
  itemCode: string;
  fromCode: string | null;
  toCode: string | null;
  unit: string;
  entered: string;
  factor: string;
  baseQuantity: string;
  reference: string;
  reason: string | null;
  actorName: string;
  postedAt: string;
  reversesId: string | null;
  relatedIssueId: string | null;
  reversal: { id: string } | null;
  entries: { locationCode: string; delta: string }[];
}
export interface ItemSettings {
  itemCode: string;
  name: string;
  baseUnit: string;
  scale: number;
  conversions: { unit: string; factor: string; active: boolean }[];
}
export interface ReturnDraft {
  itemCode: string;
  relatedIssueId: string;
  locationCode: string;
  unit: string;
}
export interface Reconciliation {
  position: Position;
  ledgerOnHand: string;
  matches: boolean;
}

export function write(
  path: string,
  method: "POST" | "PUT",
  payload: object,
): Promise<Response> {
  return fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
export function text(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === "string" ? value.trim() : "";
}
