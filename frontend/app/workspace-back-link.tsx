import Link from "next/link";

export function WorkspaceBackLink() {
  return (
    <Link
      href="/workspace"
      prefetch={false}
      className="inline-flex min-h-8 items-center gap-2 rounded-sm pr-2 text-sm font-medium text-office-muted underline-offset-4 hover:underline"
    >
      <span aria-hidden="true">←</span>
      Back to workspace
    </Link>
  );
}
