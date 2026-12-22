"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const destinations = {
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

type Reminder = {
  id: string;
  kind: keyof typeof destinations;
  label: string;
  dueOn: string;
  daysLeft: number;
};

export function WorkspaceReminders() {
  const [items, setItems] = useState<Reminder[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/reminders", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = (await response.json()) as { items: Reminder[] };
        if (!controller.signal.aborted) setItems(result.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  if (failed)
    return (
      <p role="status" className="mt-6 text-sm text-stone-700">
        Reminders are temporarily unavailable.
      </p>
    );
  if (!items?.length) return null;

  return (
    <section
      className="mt-6 rounded-xl border border-stone-200 bg-white p-4 sm:p-5"
      aria-labelledby="reminder-heading"
    >
      <h2 id="reminder-heading" className="text-lg font-semibold">
        Due soon and overdue
      </h2>
      <ul className="mt-2 divide-y divide-stone-200">
        {items.map(({ id, kind, label, dueOn, daysLeft }) => (
          <li
            key={kind + id}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm"
          >
            <div className="min-w-0 wrap-anywhere">
              <span className="mr-2 text-stone-600">
                {destinations[kind].title}
              </span>
              <Link
                href={destinations[kind].href}
                className="font-semibold text-emerald-950 underline underline-offset-4"
              >
                {label}
              </Link>
            </div>
            <div
              className={
                daysLeft < 0 ? "font-semibold text-red-800" : "text-stone-700"
              }
            >
              {daysLeft < 0 ? "Overdue" : daysLeft === 0 ? "Due today" : "Due"}{" "}
              <time dateTime={dueOn}>{dueOn}</time>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
