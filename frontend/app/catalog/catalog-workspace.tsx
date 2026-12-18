"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  actionClass,
  fieldClass,
  secondaryClass,
  send,
} from "./catalog-client";
import { EmployeeImport } from "./employee-import";

const resources = {
  "org-units": {
    title: "Organization",
    singular: "organizational unit",
    fields: [
      { key: "kind", label: "Kind", choices: ["DEPARTMENT", "TEAM"] },
      { key: "parentCode", label: "Department code for a team" },
    ],
  },
  locations: {
    title: "Locations",
    singular: "location",
    fields: [
      {
        key: "kind",
        label: "Kind",
        choices: ["BUILDING", "FLOOR", "ROOM", "AREA", "BIN"],
      },
      { key: "parentCode", label: "Parent location code" },
    ],
  },
  vendors: {
    title: "Vendors",
    singular: "vendor",
    fields: [{ key: "countryCode", label: "Country code" }],
  },
  groups: { title: "Item groups", singular: "item group", fields: [] },
  categories: {
    title: "Categories",
    singular: "category",
    fields: [
      {
        key: "kind",
        label: "Tracking kind",
        choices: ["ASSET", "CONSUMABLE", "LICENSE"],
      },
      { key: "parentCode", label: "Item group code", required: true },
    ],
  },
  items: {
    title: "Item definitions",
    singular: "item",
    fields: [
      { key: "parentCode", label: "Category code", required: true },
      { key: "baseUnit", label: "Base unit", required: true },
    ],
  },
  employees: {
    title: "Employees",
    singular: "employee",
    fields: [
      { key: "orgUnitCode", label: "Department or team code" },
      { key: "managerRef", label: "Manager reference" },
    ],
  },
} satisfies Record<
  string,
  { title: string; singular: string; fields: readonly Field[] }
>;

type Resource = keyof typeof resources;
interface Field {
  key: string;
  label: string;
  choices?: readonly string[];
  required?: boolean;
}
interface CatalogRow {
  code?: string;
  employeeRef?: string;
  name?: string;
  displayName?: string;
  kind?: string;
  parentCode?: string | null;
  baseUnit?: string;
  countryCode?: string | null;
  orgUnitCode?: string | null;
  managerRef?: string | null;
  category?: { kind: string };
  active: boolean;
}
interface CatalogPage {
  items: CatalogRow[];
  nextCursor: string | null;
}

function endpoint(resource: Resource): string {
  return resource === "employees"
    ? "/api/directory/employees"
    : `/api/catalog/${resource}`;
}
async function fetchPage(
  resource: Resource,
  filters: { search: string; activity: string },
  cursor?: string,
  signal?: AbortSignal,
): Promise<CatalogPage> {
  const params = new URLSearchParams(filters);
  if (cursor) params.set("after", cursor);
  const response = await fetch(`${endpoint(resource)}?${params}`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error();
  return (await response.json()) as CatalogPage;
}

function recordKey(row: CatalogRow): string {
  return row.code ?? row.employeeRef ?? "";
}
function recordName(row: CatalogRow): string {
  return row.name ?? row.displayName ?? "";
}

function RecordForm({
  resource,
  record,
  onClose,
  onSaved,
}: {
  resource: Resource;
  record?: CatalogRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.focus();
  }, []);
  const employee = resource === "employees";
  const editable = new Set(["orgUnitCode", "managerRef", "countryCode"]);
  const configuration = resources[resource];
  const fields: readonly Field[] = record
    ? configuration.fields.filter((field) => editable.has(field.key))
    : configuration.fields;
  const initial: Record<string, string | null | undefined> = {
    countryCode: record?.countryCode,
    managerRef: record?.managerRef,
    orgUnitCode: record?.orgUnitCode,
  };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const input: Record<string, string | null> = {};
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string") {
        if (value.trim()) input[key] = value.trim();
        else if (record && editable.has(key)) input[key] = null;
      }
    }
    try {
      const response = await send(
        record
          ? `${endpoint(resource)}/${encodeURIComponent(recordKey(record))}`
          : endpoint(resource),
        record ? "PATCH" : "POST",
        input,
      );
      if (!response.ok) {
        setMessage(
          response.status === 409
            ? "This conflicts with an existing code, inactive parent or invalid hierarchy."
            : "Could not save the record. Check the fields and your access.",
        );
        return;
      }
      onSaved();
    } catch {
      setMessage("Request failed. Try saving again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-labelledby="catalog-record-form-title"
      onSubmit={save}
      className="space-y-3 rounded-xl border border-stone-200 bg-white p-5"
    >
      <h2 id="catalog-record-form-title" className="font-semibold">
        {record ? "Edit" : "Add"} {configuration.singular}
      </h2>
      {!record && (
        <label className="block text-sm">
          {employee ? "Employee reference" : "Code"}
          <input
            className={fieldClass}
            name={employee ? "employeeRef" : "code"}
            maxLength={employee ? 64 : 32}
            required
          />
        </label>
      )}
      <label className="block text-sm">
        Name
        <input
          className={fieldClass}
          name={employee ? "displayName" : "name"}
          defaultValue={record && recordName(record)}
          maxLength={120}
          required
        />
      </label>
      {fields.map((field) => (
        <label key={field.key} className="block text-sm">
          <span id={`catalog-field-${field.key}`}>{field.label}</span>
          {field.choices ? (
            <select
              name={field.key}
              aria-labelledby={`catalog-field-${field.key}`}
              className={fieldClass}
              required
              defaultValue=""
            >
              <option value="">Select a kind</option>
              {field.choices.map((choice) => (
                <option key={choice} value={choice}>
                  {choice.toLowerCase()}
                </option>
              ))}
            </select>
          ) : (
            <input
              className={fieldClass}
              name={field.key}
              defaultValue={initial[field.key] ?? ""}
              required={field.required}
              maxLength={
                field.key === "countryCode"
                  ? 2
                  : field.key === "baseUnit"
                    ? 24
                    : field.key === "managerRef"
                      ? 64
                      : 32
              }
            />
          )}
        </label>
      ))}
      {message && (
        <p role="alert" className="text-sm text-red-900">
          {message}
        </p>
      )}
      <div className="flex gap-3">
        <button className={actionClass} disabled={busy}>
          Save record
        </button>
        <button
          type="button"
          className={secondaryClass}
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function ResourcePanel({
  resource,
  canEdit,
}: {
  resource: Resource;
  canEdit: boolean;
}) {
  const [data, setData] = useState<CatalogPage>();
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState({ search: "", activity: "active" });
  const generation = useRef(0);
  const [edit, setEdit] = useState<CatalogRow | "new">();
  const configuration = resources[resource];

  const loadError =
    "Could not load records. Check your access or reload the page.";

  async function load(
    filters: { search: string; activity: string },
    cursor?: string,
  ) {
    const id = ++generation.current;
    try {
      const next = await fetchPage(resource, filters, cursor);
      if (id === generation.current) {
        setData((previous) =>
          cursor && previous
            ? { ...next, items: [...previous.items, ...next.items] }
            : next,
        );
      }
    } catch {
      if (id === generation.current) setMessage(loadError);
    } finally {
      if (id === generation.current) setBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const id = ++generation.current;
    const isCurrent = () =>
      id === generation.current && !controller.signal.aborted;
    void fetchPage(
      resource,
      { search: "", activity: "active" },
      undefined,
      controller.signal,
    )
      .then(
        (initialPage) => {
          if (isCurrent()) setData(initialPage);
        },
        () => {
          if (isCurrent()) setMessage(loadError);
        },
      )
      .finally(() => {
        if (isCurrent()) setBusy(false);
      });
    return () => controller.abort();
  }, [resource]);

  function refresh(filters = applied, cursor?: string) {
    setBusy(true);
    setMessage("");
    setApplied(filters);
    void load(filters, cursor);
  }

  async function toggle(row: CatalogRow) {
    setBusy(true);
    setMessage("");
    try {
      const response = await send(
        `${endpoint(resource)}/${encodeURIComponent(recordKey(row))}`,
        "PATCH",
        { active: !row.active },
      );
      if (response.status === 409) {
        setMessage(
          row.active
            ? "Reassign active dependents or disable linked account access before archiving."
            : "Restore the parent or manager before restoring this record.",
        );
        return;
      }
      if (!response.ok) throw new Error();
      await load(applied);
      setMessage(row.active ? "Record archived." : "Record restored.");
    } catch {
      setMessage(
        "Could not change the record status. Check your access and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 space-y-5">
      {resource === "employees" && canEdit && (
        <EmployeeImport onCommitted={refresh} />
      )}
      <section
        className="rounded-xl border border-stone-200 bg-white p-5"
        aria-labelledby="resource-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="resource-heading" className="text-xl font-semibold">
            {configuration.title}
          </h2>
          {canEdit && (
            <button
              type="button"
              className={actionClass}
              onClick={() => setEdit("new")}
            >
              Add {configuration.singular}
            </button>
          )}
        </div>
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            refresh({ ...applied, search });
          }}
        >
          <label className="text-sm">
            Search
            <input
              className={fieldClass}
              value={search}
              maxLength={80}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label className="text-sm">
            <span id="catalog-status-label">Status</span>
            <select
              aria-labelledby="catalog-status-label"
              className={fieldClass}
              value={applied.activity}
              onChange={(event) => {
                refresh({ ...applied, activity: event.target.value });
              }}
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="all">All statuses</option>
            </select>
          </label>
          <button className={secondaryClass} disabled={busy}>
            Apply filters
          </button>
        </form>
        {message && (
          <p role="status" className="mt-3 text-sm">
            {message}
          </p>
        )}
        {busy && (
          <p role="status" className="mt-3 text-sm">
            Loading…
          </p>
        )}
        {!busy && data?.items.length === 0 && (
          <p className="mt-4 text-sm text-stone-700">
            No records match these filters.
          </p>
        )}
        {data && data.items.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{configuration.title}</caption>
              <thead className="bg-stone-100">
                <tr>
                  {[
                    "Code / reference",
                    "Name",
                    "Details",
                    "Status",
                    ...(canEdit ? ["Actions"] : []),
                  ].map((label) => (
                    <th key={label} scope="col" className="p-2">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr
                    key={recordKey(row)}
                    className="border-b border-stone-200"
                  >
                    <td className="p-2">{recordKey(row)}</td>
                    <td className="p-2 font-medium">{recordName(row)}</td>
                    <td className="p-2 text-stone-700">
                      {[
                        row.kind ?? row.category?.kind,
                        row.parentCode,
                        row.baseUnit,
                        row.countryCode,
                        row.orgUnitCode,
                        row.managerRef
                          ? `Manager ${row.managerRef}`
                          : undefined,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td className="p-2">
                      {row.active ? "Active" : "Archived"}
                    </td>
                    {canEdit && (
                      <td className="space-x-2 p-2">
                        <button
                          type="button"
                          className={secondaryClass}
                          onClick={() => setEdit(row)}
                          aria-label={`Edit ${recordName(row)}`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={secondaryClass}
                          disabled={busy}
                          onClick={() => void toggle(row)}
                          aria-label={`${row.active ? "Archive" : "Restore"} ${recordName(row)}`}
                        >
                          {row.active ? "Archive" : "Restore"}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data?.nextCursor && (
          <button
            type="button"
            className={`mt-3 ${secondaryClass}`}
            disabled={busy}
            onClick={() => refresh(applied, data.nextCursor ?? undefined)}
          >
            Load more
          </button>
        )}
      </section>
      {edit && (
        <RecordForm
          key={edit === "new" ? "new" : recordKey(edit)}
          resource={resource}
          record={edit === "new" ? undefined : edit}
          onClose={() => setEdit(undefined)}
          onSaved={() => {
            setEdit(undefined);
            refresh();
          }}
        />
      )}
    </div>
  );
}

export function CatalogWorkspace() {
  const [roles, setRoles] = useState<string[]>();
  const [failure, setFailure] = useState("");
  const [selected, setSelected] = useState<Resource>();
  useEffect(() => {
    const controller = new AbortController();
    async function start() {
      try {
        const response = await fetch("/api/auth/session", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          setFailure(
            response.status === 401
              ? "Sign in to view catalog records."
              : "The catalog is unavailable.",
          );
          return;
        }
        const session = (await response.json()) as { roles: string[] };
        setRoles(session.roles);
      } catch {
        if (!controller.signal.aborted)
          setFailure("The catalog is unavailable.");
      }
    }
    void start();
    return () => controller.abort();
  }, []);
  if (failure)
    return (
      <p role="status">
        {failure}{" "}
        <Link href="/" className="underline">
          Back to workspace
        </Link>
      </p>
    );
  if (!roles) return <p role="status">Checking access…</p>;
  const canEdit = roles.includes("SUPER_ADMIN");
  const canReadCatalog =
    canEdit ||
    roles.some((role) =>
      ["IT_HEAD", "STORE_ADMIN", "EXECUTIVE"].includes(role),
    );
  const canReadVendors =
    canEdit ||
    roles.some((role) =>
      ["IT_HEAD", "EXECUTIVE", "PROCUREMENT"].includes(role),
    );
  const allowed = (Object.keys(resources) as Resource[]).filter((resource) =>
    resource === "employees"
      ? canEdit
      : resource === "vendors"
        ? canReadVendors
        : canReadCatalog,
  );
  const resource = selected ?? allowed[0];
  if (!resource)
    return <p role="status">Your account does not have catalog access.</p>;

  return (
    <>
      <nav aria-label="Catalog sections" className="flex flex-wrap gap-2">
        {allowed.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setSelected(item)}
            aria-pressed={item === resource}
            className={item === resource ? actionClass : secondaryClass}
          >
            {resources[item].title}
          </button>
        ))}
      </nav>
      <ResourcePanel key={resource} resource={resource} canEdit={canEdit} />
    </>
  );
}
