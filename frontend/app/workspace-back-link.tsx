import Link from "next/link";

export function WorkspaceBackLink() {
  return (
    <Link
      href="/workspace"
      prefetch={false}
      className="inline-flex w-fit items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-950 transition-colors hover:border-emerald-300 hover:bg-emerald-100"
    >
      <span aria-hidden="true">←</span>
      Back to workspace
    </Link>
  );
}
