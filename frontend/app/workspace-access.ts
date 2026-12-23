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
  label: string;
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
    label: "AS",
    group: "inventory",
    roles: inventoryRoles,
    staff: true,
  },
  {
    path: "/stock",
    title: "Stock ledger",
    description: "Review available supplies, movements and reorder levels.",
    label: "ST",
    group: "inventory",
    roles: inventoryRoles,
  },
  {
    path: "/purchasing",
    title: "Requests and purchasing",
    description:
      "Submit equipment requests, review approvals and follow purchasing activity.",
    label: "PO",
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
    label: "MT",
    group: "inventory",
    roles: ["IT_HEAD", "EXECUTIVE", "TECHNICIAN"],
    staff: true,
  },
  {
    path: "/catalog",
    title: "Open inventory catalog",
    description: "Browse item definitions, vendors and office locations.",
    label: "CA",
    group: "inventory",
    roles: [...inventoryRoles, "SUPER_ADMIN", "PROCUREMENT"],
  },
  {
    path: "/labels",
    title: "Scan inventory labels",
    description: "Look up equipment and stock by barcode or tag.",
    label: "LB",
    group: "inventory",
    roles: inventoryRoles,
    staff: true,
  },
  {
    path: "/counts",
    title: "Inventory counts",
    description: "Record and review physical inventory counts.",
    label: "CT",
    group: "inventory",
    roles: inventoryRoles,
  },
  {
    path: "/pilot",
    title: "Opening inventory and reconciliation",
    description: "Import opening inventory and review mismatches.",
    label: "RE",
    group: "inventory",
    roles: inventoryRoles,
  },
  {
    path: "/clearance",
    title: "Employee clearance",
    description: "Track outstanding equipment and access during offboarding.",
    label: "HR",
    group: "people",
    roles: ["HR", "IT_HEAD", "SUPER_ADMIN"],
  },
  {
    path: "/admin",
    title: "Administration",
    description: "Provision staff accounts and manage roles and sign-in.",
    label: "AD",
    group: "people",
    roles: ["SUPER_ADMIN"],
  },
  {
    path: "/reports",
    title: "Inventory reports",
    description: "Review available summaries and export records in scope.",
    label: "RP",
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
    label: "AU",
    group: "oversight",
    roles: ["SUPER_ADMIN", "EXECUTIVE"],
  },
  {
    path: "/finance",
    title: "Procurement budgets",
    description: "Review department allocations and purchase commitments.",
    label: "FN",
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
    label: "QT",
    group: "oversight",
    roles: ["SUPER_ADMIN"],
  },
  {
    path: "/licenses",
    title: "Software licenses",
    description: "Review entitlements, allocations and renewal deadlines.",
    label: "SW",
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

export function workspaceHome(account: Account) {
  if (account.roles.includes("SUPER_ADMIN")) {
    return {
      path: "/workspace/administrator",
      title: "Administrator workspace",
    };
  }
  if (account.roles.includes("HR")) {
    return { path: "/workspace/hr", title: "HR workspace" };
  }
  if (account.roles.includes("FINANCE_MANAGER")) {
    return { path: "/workspace/finance", title: "Finance workspace" };
  }
  if (account.roles.includes("DEPARTMENT_HEAD")) {
    return {
      path: "/workspace/department",
      title: "Department manager workspace",
    };
  }
  const operations = [
    { role: "IT_HEAD", path: "/workspace/it", title: "IT Head workspace" },
    {
      role: "TECHNICIAN",
      path: "/workspace/technician",
      title: "Technician workspace",
    },
    {
      role: "STORE_ADMIN",
      path: "/workspace/stores",
      title: "Stores workspace",
    },
    {
      role: "PROCUREMENT",
      path: "/workspace/procurement",
      title: "Procurement workspace",
    },
    {
      role: "EXECUTIVE",
      path: "/workspace/executive",
      title: "Executive workspace",
    },
  ] as const;
  const workspace = operations.find(({ role }) => account.roles.includes(role));
  if (workspace) return { path: workspace.path, title: workspace.title };
  if (account.roles.length === 1 && account.roles.includes("EMPLOYEE")) {
    return { path: "/workspace/employee", title: "Employee workspace" };
  }
  return { path: "/workspace/inventory", title: "Inventory workspace" };
}
