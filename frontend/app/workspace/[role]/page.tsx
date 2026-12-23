import { notFound, redirect } from "next/navigation";
import { workspacePath } from "../../workspace-access";

const legacyRoles = new Set([
  "administrator",
  "department",
  "employee",
  "executive",
  "finance",
  "hr",
  "inventory",
  "it",
  "procurement",
  "stores",
  "technician",
]);

export default async function LegacyWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ access?: string }>;
}) {
  const [{ role }, { access }] = await Promise.all([params, searchParams]);
  if (!legacyRoles.has(role)) notFound();
  redirect(
    typeof access === "string"
      ? workspacePath + "?" + new URLSearchParams({ access })
      : workspacePath,
  );
}
