"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode, type RefObject } from "react";
import { WorkspaceStatus } from "./workspace-status";

const features = [
  {
    icon: "▦",
    title: "Equipment custody",
    detail: "Track tagged equipment from first issue to return or repair.",
  },
  {
    icon: "↔",
    title: "Stock and purchasing",
    detail:
      "See what’s on hand, fulfill requests and follow supplier deliveries.",
  },
  {
    icon: "◎",
    title: "People and approvals",
    detail: "Coordinate onboarding and clearance with department-level access.",
  },
];

const steps = [
  {
    role: "HR",
    action: "Request equipment",
    detail:
      "Choose a new hire, add the items they need and set a due date. Submit the kit as one request.",
    status: "Awaiting department approval",
    tone: "warning",
  },
  {
    role: "Department Manager",
    action: "Review and approve",
    detail:
      "Review the requested items and due date for your department. Record an approval or reject the request with a reason.",
    status: "Approved for fulfillment",
    tone: "info",
  },
  {
    role: "Stores",
    action: "Issue the starter kit",
    detail:
      "Check availability, issue the supplies and record the tagged laptop handover. Any unissued items stay open.",
    status: "Awaiting acknowledgment",
    tone: "warning",
  },
  {
    role: "New Hire",
    action: "Acknowledge receipt",
    detail:
      "Open your handovers and confirm receipt of the laptop. HR sees the request as fulfilled once all items are issued and the laptop handover is acknowledged.",
    status: "Fulfilled",
    tone: "success",
  },
] as const;

const maxWidth = "mx-auto w-full max-w-[1320px] px-5 sm:px-8 lg:px-12";
const headingFont = "font-[Georgia,serif] font-normal tracking-[-0.057em]";

export const primaryAction =
  "inline-flex min-h-12 items-center justify-center gap-4 rounded-lg bg-office-action px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-office-action-hover disabled:opacity-50";

export function LandingHeader({ open }: { open: boolean }) {
  return (
    <header className="border-b border-office-border bg-office-canvas">
      <div
        className={
          maxWidth + " flex min-h-[70px] items-center justify-between gap-4"
        }
      >
        <div className="flex items-center gap-2.5 text-[15px] font-bold tracking-tight sm:text-base">
          <span
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-office-action text-[13px] font-bold tracking-[0.08em] text-office-nav-text sm:size-9"
            aria-hidden="true"
          >
            OI
          </span>
          Office Inventory
        </div>
        {!open && (
          <nav
            aria-label="Explore Office Inventory"
            className="hidden items-center gap-8 text-sm font-medium text-office-muted sm:flex"
          >
            <a
              className="underline-offset-4 hover:underline"
              href="#capabilities"
            >
              Capabilities
            </a>
            <a
              className="underline-offset-4 hover:underline"
              href="#onboarding-workflow"
            >
              How it works
            </a>
          </nav>
        )}
        <Link
          href={open ? "/" : "/sign-in"}
          className="inline-flex min-h-10 shrink-0 items-center rounded-lg border border-office-control bg-white px-3 text-sm font-semibold text-office-accent transition-colors hover:bg-office-subtle sm:px-4"
        >
          {open ? "Back to welcome" : "Sign in"}
        </Link>
      </div>
    </header>
  );
}

export function LandingExperience({
  onStart,
  demoRoles,
  startButton,
  children,
}: {
  onStart: (persona?: string) => void;
  demoRoles: readonly string[];
  startButton: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const [activeStep, setActiveStep] = useState(0);
  const step = steps[activeStep];

  return (
    <>
      <section
        className={
          maxWidth +
          " grid items-center gap-9 pb-10 pt-11 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:gap-10 md:pb-14 md:pt-14 lg:gap-16 lg:pb-16 lg:pt-17"
        }
      >
        <div>
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-office-muted">
            <span className="h-px w-7 bg-office-control" aria-hidden="true" />
            Internal operations
          </span>
          <h1
            className={
              headingFont +
              " mt-5 text-[clamp(2.7rem,5.3vw,5.4rem)] leading-[0.99] text-office-ink"
            }
          >
            Know what you have.
            <em className="mt-2 block font-normal text-office-accent">
              Know where it is.
            </em>
          </h1>
          <p className="mt-5 max-w-md text-base leading-7 text-office-muted lg:mt-7 lg:text-lg lg:leading-8">
            Manage office equipment, stock and employee handovers in one
            workspace, from a new hire’s first request to their final return.
          </p>
          {children}
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 lg:mt-8">
            <button
              ref={startButton}
              type="button"
              className={primaryAction}
              onClick={() => onStart()}
            >
              Open workspace <span aria-hidden="true">→</span>
            </button>
            <a
              href="#onboarding-workflow"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-office-accent underline-offset-4 hover:underline"
            >
              Explore onboarding <span aria-hidden="true">↓</span>
            </a>
          </div>
        </div>
        <figure className="relative isolate min-h-[270px] overflow-hidden rounded-[1.3rem] bg-office-nav shadow-[0_24px_56px_-35px_#101828] sm:min-h-[365px] md:min-h-[440px] lg:min-h-[510px]">
          <Image
            src="/inventory-workbench.webp"
            alt=""
            fill
            preload
            sizes="(min-width: 1320px) 640px, (min-width: 768px) 52vw, 100vw"
            className="object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-office-nav/65 via-transparent to-transparent"
          />
          <figcaption className="absolute bottom-4 left-4 right-4 rounded-xl border border-white/75 bg-office-canvas p-3.5 text-office-ink shadow-lg sm:bottom-6 sm:left-6 sm:right-auto sm:min-w-[242px] sm:p-4">
            <div className="flex items-center gap-3.5">
              <span
                className="grid size-10 shrink-0 place-items-center rounded-lg bg-office-tint text-lg font-semibold text-office-accent"
                aria-hidden="true"
              >
                ↗︎
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.11em] text-office-muted">
                  Example handover
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  Client Services starter kit
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-office-border pt-3 text-xs font-medium text-office-muted">
              <span
                className="size-1.5 rounded-full bg-[#3f775b]"
                aria-hidden="true"
              />
              Ready for acknowledgment
            </div>
          </figcaption>
        </figure>
      </section>
      <section
        id="capabilities"
        aria-label="Capabilities"
        className="scroll-mt-5 border-y border-office-border bg-office-subtle"
      >
        <ul
          className={
            maxWidth +
            " grid divide-y divide-office-border md:grid-cols-3 md:divide-x md:divide-y-0"
          }
        >
          {features.map(({ icon, title, detail }) => (
            <li
              key={title}
              className="flex items-start gap-4 py-5 md:px-5 md:py-7 md:first:pl-0 md:last:pr-0 lg:px-7"
            >
              <span
                className="grid size-10 shrink-0 place-items-center rounded-lg border border-office-border bg-office-surface text-xl leading-none text-office-accent"
                aria-hidden="true"
              >
                {icon}
              </span>
              <div>
                <h2 className="text-sm font-semibold text-office-ink">
                  {title}
                </h2>
                <p className="mt-1 text-sm leading-6 text-office-muted">
                  {detail}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section
        id="onboarding-workflow"
        aria-labelledby="workflow-title"
        className={maxWidth + " scroll-mt-5 py-12 lg:py-18"}
      >
        <div className="grid gap-8 rounded-2xl bg-office-nav p-6 text-office-nav-text md:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)] md:p-9 lg:gap-14 lg:p-11">
          <div>
            <h2
              id="workflow-title"
              className={
                headingFont + " text-[clamp(2rem,3.6vw,3.7rem)] leading-[1.06]"
              }
            >
              Get a new hire ready for day one.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-6 text-office-nav-muted sm:text-base">
              Follow one equipment request from HR submission to the employee’s
              acknowledgment.
            </p>
            <div
              role="group"
              aria-label="Onboarding stages"
              className="mt-6 grid grid-cols-2 gap-2"
            >
              {steps.map(({ role }, index) => (
                <button
                  key={role}
                  type="button"
                  aria-pressed={index === activeStep}
                  onClick={() => setActiveStep(index)}
                  className={
                    "min-h-11 rounded-lg border px-2 py-2 text-center text-xs font-semibold transition-colors focus-visible:outline-office-tint sm:px-3 sm:text-sm " +
                    (index === activeStep
                      ? "border-office-tint bg-office-tint text-office-nav"
                      : "border-office-control text-office-nav-text hover:bg-white/10")
                  }
                >
                  {role}
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-h-[227px] flex-col justify-center rounded-xl bg-office-canvas p-5 text-office-ink sm:p-7">
            <div aria-live="polite">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-office-muted">
                {step.role}
              </p>
              <h3 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
                {step.action}
              </h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-office-muted">
                {step.detail}
              </p>
              <div className="mt-4">
                <WorkspaceStatus tone={step.tone}>
                  {step.status}
                </WorkspaceStatus>
              </div>
            </div>
            {demoRoles.includes(step.role) && (
              <button
                type="button"
                onClick={() => onStart(step.role)}
                className="mt-3 self-start py-2 text-sm font-semibold text-office-accent underline decoration-office-control underline-offset-4 hover:decoration-current"
              >
                Try as {step.role} <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
