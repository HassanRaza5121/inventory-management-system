import type { ReactNode } from "react";

const tones = {
  neutral: "bg-office-subtle text-office-muted",
  success: "bg-emerald-50 text-emerald-900",
  warning: "bg-amber-50 text-amber-900",
  info: "bg-office-tint text-office-accent",
  danger: "bg-red-50 text-red-900",
};

export function WorkspaceStatus({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: keyof typeof tones;
}) {
  return (
    <span
      className={
        "inline-flex max-w-full items-center rounded-md px-2.5 py-1 text-xs font-semibold leading-5 " +
        tones[tone]
      }
    >
      {children}
    </span>
  );
}
