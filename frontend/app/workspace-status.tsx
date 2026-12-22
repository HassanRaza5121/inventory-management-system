import type { ReactNode } from "react";

const tones = {
  neutral: "bg-[#e9ede8] text-[#3d5145]",
  success: "bg-[#e2f1e5] text-[#205638]",
  warning: "bg-[#faedcf] text-[#724d11]",
  info: "bg-[#e4edf8] text-[#2a4c73]",
  danger: "bg-[#f9e8e5] text-[#8b3c32]",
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
