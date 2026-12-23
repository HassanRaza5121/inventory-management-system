import type { ReactNode } from "react";
import { WorkspaceBackLink } from "./workspace-back-link";

export function ModulePage({
  title,
  related,
  children,
}: {
  title: string;
  related?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="workspace-frame module-page"
    >
      <header className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3 border-b border-office-border pb-5">
        <div className="min-w-0">
          <WorkspaceBackLink />
          <h1 className="mt-2 font-[Georgia,serif] text-[clamp(1.85rem,3.4vw,3.25rem)] leading-[1.06] tracking-[-0.045em] text-office-ink">
            {title}
          </h1>
        </div>
        {related}
      </header>
      {children}
    </main>
  );
}
