const glyphs = {
  dashboard: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  people:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8m7 0a4 4 0 0 1 0 8",
  inventory: "M21 8v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8m-1-5h20v5H2zM10 12h4",
  assets: "M5 4h14a1 1 0 0 1 1 1v11H4V5a1 1 0 0 1 1-1m-1 12-2 4h20l-2-4",
  stock: "M12 2 3 7v10l9 5 9-5V7l-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5",
  purchasing: "M4 3h2l2.3 12h10.9L22 6H7M10 20h.1m8 0h.1",
  maintenance:
    "M14 7.5a4 4 0 0 1 4.8-5L16 5.3 18.7 8l2.8-2.8a4 4 0 0 1-5 4.8L7 19.5a2.5 2.5 0 0 1-3.5-3.5L10 9.5",
  catalog: "M3 4h6v16H3zm6 0h6v16H9zm6 2 4-1 3 14-4 1z",
  labels:
    "M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m13-5v4a1 1 0 0 1-1 1h-4M7 12h10",
  counts: "M9 5H5v16h14V5h-4M9 3h6v5H9zm-1 12 3 3 5-6",
  pilot: "M4 20h16M7 16V8m5 8V4m5 12V11",
  clearance:
    "M14 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m14-9 2 2 4-4M8 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8",
  admin: "m12 2 8 4v6c0 5-3 8-8 10-5-2-8-5-8-10V6l8-4zm-3 10 2 2 4-4",
  reports: "M4 3h16v18H4zM8 16v-4m4 4V8m4 8v-6",
  audit: "M14 3H5v18h14V8l-5-5zm0 0v6h5M8 13h8m-8 4h6",
  finance: "M3 7h17v13H3zm0 0V4h15v3m-3 5h5v4h-5z",
  sourcing: "M4 4h16v13H8l-4 4V4zm4 4h8m-8 4h5",
  licenses: "M14.5 13.5a5 5 0 1 0-5-5l-6 6V20H9v-3h3l2.5-3.5zM15 7h.01",
  arrow: "M4 12h15m-6-6 6 6-6 6",
} as const;

export type WorkspaceIconName = keyof typeof glyphs;

export function WorkspaceIcon({
  name,
  className,
}: {
  name: WorkspaceIconName;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d={glyphs[name]} />
    </svg>
  );
}
