import type { Role } from "./workspace-access";

export const reminderDestinations = {
  return: { title: "Asset return", href: "/assets" },
  delivery: { title: "Supplier delivery", href: "/purchasing?queue=receiving" },
  clearance: { title: "Employee clearance", href: "/clearance?queue=open" },
  license: { title: "License renewal", href: "/licenses" },
  expiry: { title: "Stock expiry", href: "/stock?view=lots" },
  maintenance: {
    title: "Preventive maintenance",
    href: "/maintenance#preventive",
  },
  warranty: { title: "Equipment warranty", href: "/maintenance#warranties" },
  count: { title: "Scheduled count", href: "/counts#count-schedules" },
};

export type Reminder = {
  id: string;
  kind: keyof typeof reminderDestinations;
  label: string;
  dueOn: string;
  daysLeft: number;
};

export type WorkspaceTile = {
  label: string;
  count: number;
  href: string;
  action?: true;
  focus?: Role[];
};

export function reminderTiming(daysLeft: number) {
  return daysLeft < 0 ? "Overdue" : daysLeft === 0 ? "Due today" : "Due";
}
