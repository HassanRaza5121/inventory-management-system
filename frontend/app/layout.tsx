import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./workspace-dark.css";
import { themeBootstrap } from "./workspace-theme-bootstrap";
import { WorkspaceNavigation } from "./workspace-navigation";

export const metadata: Metadata = {
  title: { default: "TallyDock", template: "%s | TallyDock" },
  description: "Inventory and asset management for office teams.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="min-h-screen antialiased">
        <a
          href="#main-content"
          className="sr-only fixed left-4 top-4 z-50 rounded bg-white px-4 py-2 text-office-accent underline shadow focus:not-sr-only"
        >
          Skip to main content
        </a>
        <WorkspaceNavigation>{children}</WorkspaceNavigation>
      </body>
    </html>
  );
}
