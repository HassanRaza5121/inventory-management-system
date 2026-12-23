import type { WorkspaceIconName } from "./workspace-icon";

const roles = [
  "EMPLOYEE",
  "HR",
  "IT_HEAD",
  "TECHNICIAN",
  "STORE_ADMIN",
  "DEPARTMENT_HEAD",
  "PROCUREMENT",
  "FINANCE_MANAGER",
  "EXECUTIVE",
  "SUPER_ADMIN",
] as const;

export { roles };
export type Role = (typeof roles)[number];

export interface Account {
  blindCounting?: boolean;
  demoEnabled?: boolean;
  id: string;
  displayName: string;
  employeeRef: string | null;
  enabled: boolean;
  employmentStatus: "ACTIVE" | "LEAVING" | "LEFT";
  roles: Role[];
}

type Workspace = {
  path: string;
  title: string;
  description: string;
  icon: WorkspaceIconName;
  group: "inventory" | "people" | "oversight";
  roles?: readonly Role[];
  staff?: boolean;
};

const inventoryRoles = ["STORE_ADMIN", "IT_HEAD", "EXECUTIVE"] as const;

const workspaces: Workspace[] = [
  {
    path: "/assets",
    title: "Assets and handovers",
    description: "View tagged equipment, custody and handover receipts.",
    icon: "assets",
    group: "inventory",
    roles: inventoryRoles,
    staff: true,
  },
  {
    path: "/stock",
    title: "Stock ledger",
    description: "Review available supplies, movements and reorder levels.",
    icon: "stock",
    group: "inventory",
    roles: inventoryRoles,
  },
  {
    path: "/purchasing",
    title: "Requests and purchasing",
    description:
      "Submit equipment requests, review approvals and follow purchasing activity.",
    icon: "purchasing",
    group: "inventory",
    roles: [
      ...inventoryRoles,
      "PROCUREMENT",
      "HR",
      "DEPARTMENT_HEAD",
      "FINANCE_MANAGER",
    ],
    staff: true,
  },
  {
    path: "/maintenance",
    title: "Asset maintenance",
    description: "Report equipment faults and follow repair progress.",
    icon: "maintenance",
    group: "inventory",
    roles: ["IT_HEAD", "EXECUTIVE", "TECHNICIAN"],
    staff: true,
  },
  {
    path: "/catalog",
    title: "Open inventory catalog",
    description: "Browse item definitions, vendors and office locations.",
    icon: "catalog",
    group: "inventory",
    roles: [...inventoryRoles, "SUPER_ADMIN", "PROCUREMENT"],
  },
  {
    path: "/labels",
    title: "Scan inventory labels",
    description: "Look up equipment and stock by barcode or tag.",
    icon: "labels",
    group: "inventory",
    roles: inventoryRoles,
    staff: true,
  },
  {
    path: "/counts",
    title: "Inventory counts",
    description: "Record and review physical inventory counts.",
    icon: "counts",
    group: "inventory",
    roles: inventoryRoles,
  },
  {
    path: "/pilot",
    title: "Opening inventory and reconciliation",
    description: "Import opening inventory and review mismatches.",
    icon: "pilot",
    group: "inventory",
    roles: inventoryRoles,
  },
  {
    path: "/clearance",
    title: "Employee clearance",
    description: "Track outstanding equipment and access during offboarding.",
    icon: "clearance",
    group: "people",
    roles: ["HR", "IT_HEAD", "SUPER_ADMIN"],
  },
  {
    path: "/admin",
    title: "Administration",
    description: "Provision staff accounts and manage roles and sign-in.",
    icon: "admin",
    group: "people",
    roles: ["SUPER_ADMIN"],
  },
  {
    path: "/reports",
    title: "Inventory reports",
    description: "Review available summaries and export records in scope.",
    icon: "reports",
    group: "oversight",
    roles: [
      ...inventoryRoles,
      "PROCUREMENT",
      "HR",
      "SUPER_ADMIN",
      "FINANCE_MANAGER",
    ],
  },
  {
    path: "/audit",
    title: "Audit review",
    description: "Trace changes and review individual audit events.",
    icon: "audit",
    group: "oversight",
    roles: ["SUPER_ADMIN", "EXECUTIVE"],
  },
  {
    path: "/finance",
    title: "Procurement budgets",
    description: "Review department allocations and purchase commitments.",
    icon: "finance",
    group: "oversight",
    roles: [
      "SUPER_ADMIN",
      "IT_HEAD",
      "PROCUREMENT",
      "EXECUTIVE",
      "FINANCE_MANAGER",
    ],
  },
  {
    path: "/sourcing",
    title: "Quotation policy",
    description: "Manage requirements for supplier quotations.",
    icon: "sourcing",
    group: "oversight",
    roles: ["SUPER_ADMIN"],
  },
  {
    path: "/licenses",
    title: "Software licenses",
    description: "Review entitlements, allocations and renewal deadlines.",
    icon: "licenses",
    group: "oversight",
    roles: ["IT_HEAD", "EXECUTIVE", "SUPER_ADMIN"],
  },
];

export function availableWorkspaces(account: Account): Workspace[] {
  if (!account.enabled || account.employmentStatus !== "ACTIVE") return [];
  return workspaces.filter(
    ({ path, roles, staff }) =>
      (!account.blindCounting || path === "/counts") &&
      ((staff && account.employeeRef) ||
        roles?.some((role) => account.roles.includes(role))),
  );
}

export const workspacePath = "/workspace";

const workspaceTitles: readonly [Role, string][] = [
  ["SUPER_ADMIN", "Super Administrator"],
  ["HR", "HR"],
  ["FINANCE_MANAGER", "Finance"],
  ["DEPARTMENT_HEAD", "Department Manager"],
  ["IT_HEAD", "IT Head"],
  ["TECHNICIAN", "Technician"],
  ["STORE_ADMIN", "Stores"],
  ["PROCUREMENT", "Procurement"],
  ["EXECUTIVE", "Executive"],
  ["EMPLOYEE", "Employee"],
];

export function primaryWorkspaceRole(account: Account) {
  return workspaceTitles.find(([role]) => account.roles.includes(role))?.[0];
}

export function workspaceTitle(account: Account) {
  const role = primaryWorkspaceRole(account);
  return `${role ? workspaceRoleLabel(role) : "Inventory"} workspace`;
}

export function workspaceRoleLabel(role: Role) {
  return workspaceTitles.find(([value]) => value === role)?.[1] ?? role;
}

export function workspaceDisplayName(account: Account) {
  if (!account.demoEnabled) return account.displayName;
  if (account.roles.includes("DEPARTMENT_HEAD")) return "Department Manager";
  return account.displayName.replace(/^demo\s+/i, "");
}
