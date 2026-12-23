"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  reminderDestinations,
  reminderTiming,
  type Reminder,
  type WorkspaceTile,
} from "./workspace-alerts";
import { WorkspaceStatus } from "./workspace-status";

type Notice = {
  key: string;
  label: string;
  href: string;
  category: string;
  reminder?: Reminder;
};

const refreshMilliseconds = 15_000;

async function load<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Notifications unavailable");
  return (await response.json()) as T;
}

function readKeys(storageKey: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(value)
      ? value
          .filter((item): item is string => typeof item === "string")
          .slice(0, 120)
      : [];
  } catch {
    return [];
  }
}

export function WorkspaceNotifications({
  accountId,
  path,
}: {
  accountId: string;
  path: string;
}) {
  const storageKey = `office-inventory:notifications:${accountId}`;
  const [seen, setSeen] = useState(() => readKeys(storageKey));
  const notificationArea = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{
    notices: Notice[];
    failed: boolean;
  }>();

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;

    async function refresh() {
      if (document.visibilityState === "hidden" || pending) return;
      pending = true;
      const [reminders, tiles] = await Promise.allSettled([
        load<{ items: Reminder[] }>("/api/reminders", controller.signal),
        load<{ tiles: WorkspaceTile[] }>(
          "/api/reports/workspace",
          controller.signal,
        ),
      ]);
      pending = false;
      if (controller.signal.aborted) return;
      const notices: Notice[] = [];
      if (reminders.status === "fulfilled") {
        for (const reminder of reminders.value.items) {
          const destination = reminderDestinations[reminder.kind];
          notices.push({
            key: `reminder:${reminder.kind}:${reminder.id}:${reminder.dueOn}`,
            label: reminder.label,
            category: destination.title,
            href: destination.href,
            reminder,
          });
        }
      }
      if (tiles.status === "fulfilled") {
        for (const tile of tiles.value.tiles) {
          if (!tile.action || tile.count <= 0) continue;
          notices.push({
            key: `queue:${tile.label}:${tile.count}`,
            label: `${tile.label} (${tile.count.toLocaleString()})`,
            category: "Work queue",
            href: tile.href,
          });
        }
      }
      setResult({
        notices,
        failed: reminders.status === "rejected" || tiles.status === "rejected",
      });
    }

    void refresh();
    const interval = window.setInterval(
      () => void refresh(),
      refreshMilliseconds,
    );
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [path]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !notificationArea.current?.contains(event.target)
      )
        setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey) setSeen(readKeys(storageKey));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [storageKey]);

  const notices = result?.notices ?? [];
  const unread = notices.filter((notice) => !seen.includes(notice.key)).length;

  function markRead(keys: string[]) {
    const next = [...new Set([...keys, ...seen])].slice(0, 120);
    setSeen(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Keep the current read state when browser storage is unavailable.
    }
  }

  return (
    <div ref={notificationArea} className="relative">
      <button
        ref={trigger}
        type="button"
        className="workspace-secondary gap-2"
        aria-controls="workspace-notifications"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 20a2 2 0 0 0 4 0" />
        </svg>
        <span>Notifications</span>
        {unread > 0 && (
          <span className="min-w-6 rounded-full bg-office-tint px-1.5 text-xs text-office-accent">
            {unread}
            <span className="sr-only"> unread</span>
          </span>
        )}
      </button>
      <section
        id="workspace-notifications"
        aria-labelledby="workspace-notifications-title"
        hidden={!open}
        className="workspace-panel absolute right-0 top-full z-30 mt-2 w-[min(25rem,calc(100vw-2rem))] shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="workspace-notifications-title" className="font-semibold">
            Notifications
          </h2>
          {unread > 0 && (
            <button
              type="button"
              className="workspace-secondary"
              onClick={() => {
                markRead(notices.map((notice) => notice.key));
                trigger.current?.focus();
              }}
            >
              Mark all as read
            </button>
          )}
        </div>
        {!result && (
          <p role="status" className="mt-3 text-sm text-stone-700">
            Loading notifications…
          </p>
        )}
        {result?.failed && (
          <p role="status" className="mt-3 text-sm text-stone-700">
            {notices.length
              ? "Some notifications could not be loaded."
              : "Notifications are temporarily unavailable."}
          </p>
        )}
        {result && !result.failed && !notices.length && (
          <p className="mt-3 text-sm text-stone-700">
            No notifications right now.
          </p>
        )}
        {notices.length > 0 && (
          <ul className="mt-2 max-h-[min(56vh,24rem)] divide-y divide-stone-200 overflow-y-auto">
            {notices.map(({ key, label, href, category, reminder }) => {
              const isNew = !seen.includes(key);
              return (
                <li key={key}>
                  <Link
                    href={href}
                    className="block rounded-md px-2 py-2.5 [overflow-wrap:anywhere] hover:bg-stone-50 focus-visible:outline-offset-[-2px]"
                    onClick={() => {
                      markRead([key]);
                      setOpen(false);
                    }}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-stone-600">
                        {category}
                      </span>
                      {isNew && (
                        <WorkspaceStatus tone="info">Unread</WorkspaceStatus>
                      )}
                    </span>
                    <span className="mt-1 block text-sm font-semibold">
                      {label}
                    </span>
                    {reminder && (
                      <span
                        className={`mt-1 block text-xs ${reminder.daysLeft < 0 ? "font-semibold text-red-800" : "text-stone-700"}`}
                      >
                        {reminderTiming(reminder.daysLeft)}{" "}
                        <time dateTime={reminder.dueOn}>{reminder.dueOn}</time>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
