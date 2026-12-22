"use client";

import Image from "next/image";
import { useState, type ReactNode, type RefObject } from "react";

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
  },
  {
    role: "Department Manager",
    action: "Review and approve",
    detail:
      "Review the requested items and due date for your department. Record an approval or reject the request with a reason.",
    status: "Approved for fulfillment",
  },
  {
    role: "Stores",
    action: "Issue the starter kit",
    detail:
      "Check availability, issue the supplies and record the tagged laptop handover. Any unissued items stay open.",
    status: "Awaiting acknowledgment",
  },
  {
    role: "New Hire",
    action: "Acknowledge receipt",
    detail:
      "Open your handovers and confirm receipt of the laptop. HR sees the request as fulfilled once all items are issued and the laptop handover is acknowledged.",
    status: "Fulfilled",
  },
];

const maxWidth = "mx-auto w-full max-w-[1320px] px-5 sm:px-8 lg:px-12";
const headingFont = "font-[Georgia,serif] font-normal tracking-[-0.057em]";

export const primaryAction =
  "inline-flex min-h-12 items-center justify-center gap-4 rounded-lg bg-[#184334] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#255c49] disabled:opacity-50";

export function LandingHeader({
  open,
  onChange,
}: {
  open: boolean;
  onChange: () => void;
}) {
  return (
    <header className="border-b border-[#dedfd5] bg-[#fbfaf5]">
      <div
        className={
          maxWidth + " flex min-h-[70px] items-center justify-between gap-4"
        }
      >
        <div className="flex items-center gap-2.5 text-[15px] font-bold tracking-tight sm:text-base">
          <span
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#184334] text-[13px] font-bold tracking-[0.08em] text-[#edecd9] sm:size-9"
            aria-hidden="true"
          >
            OI
          </span>
          Office Inventory
        </div>
        {!open && (
          <nav
            aria-label="Explore Office Inventory"
            className="hidden items-center gap-8 text-sm font-medium text-[#394e45] sm:flex"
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
        <button
          type="button"
          onClick={onChange}
          className="min-h-10 shrink-0 rounded-lg border border-[#c8d2c4] bg-white px-3 text-sm font-semibold text-[#184334] transition-colors hover:bg-[#e8eee4] sm:px-4"
        >
          {open ? "Back to welcome" : "Sign in"}
        </button>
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
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#3f5c4e]">
            <span className="h-px w-7 bg-[#628473]" aria-hidden="true" />
            Internal operations
          </span>
          <h1
            className={
              headingFont +
              " mt-5 text-[clamp(2.7rem,5.3vw,5.4rem)] leading-[0.99] text-[#142c23]"
            }
          >
            Know what you have.
            <em className="mt-2 block font-normal text-[#365f4c]">
              Know where it is.
            </em>
          </h1>
          <p className="mt-5 max-w-md text-base leading-7 text-[#46584f] lg:mt-7 lg:text-lg lg:leading-8">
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
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#284d3e] underline-offset-4 hover:underline"
            >
              Explore onboarding <span aria-hidden="true">↓</span>
            </a>
          </div>
        </div>
        <figure className="relative isolate min-h-[270px] overflow-hidden rounded-[1.3rem] bg-[#263e34] shadow-[0_24px_56px_-35px_#172b23] sm:min-h-[365px] md:min-h-[440px] lg:min-h-[510px]">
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
            className="absolute inset-0 bg-gradient-to-t from-[#12271f]/65 via-transparent to-transparent"
          />
          <figcaption className="absolute bottom-4 left-4 right-4 rounded-xl border border-white/75 bg-[#fbfaf5] p-3.5 text-[#182f25] shadow-lg sm:bottom-6 sm:left-6 sm:right-auto sm:min-w-[242px] sm:p-4">
            <div className="flex items-center gap-3.5">
              <span
                className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#e1ece1] text-lg font-semibold text-[#315944]"
                aria-hidden="true"
              >
                ↗︎
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[#496358]">
                  Example handover
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  Client Services starter kit
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-[#dce1d8] pt-3 text-xs font-medium text-[#3b5448]">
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
        className="scroll-mt-5 border-y border-[#dfe2d8] bg-[#eef1e8]"
      >
        <ul
          className={
            maxWidth +
            " grid divide-y divide-[#d7ddd0] md:grid-cols-3 md:divide-x md:divide-y-0"
          }
        >
          {features.map(({ icon, title, detail }) => (
            <li
              key={title}
              className="flex items-start gap-4 py-5 md:px-5 md:py-7 md:first:pl-0 md:last:pr-0 lg:px-7"
            >
              <span
                className="grid size-10 shrink-0 place-items-center rounded-lg border border-[#d2dcd0] bg-[#f9faf5] text-xl leading-none text-[#345d49]"
                aria-hidden="true"
              >
                {icon}
              </span>
              <div>
                <h2 className="text-sm font-semibold text-[#18372b]">
                  {title}
                </h2>
                <p className="mt-1 text-sm leading-6 text-[#485b51]">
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
        <div className="grid gap-8 rounded-2xl bg-[#173b2f] p-6 text-[#f8f7ee] md:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)] md:p-9 lg:gap-14 lg:p-11">
          <div>
            <h2
              id="workflow-title"
              className={
                headingFont + " text-[clamp(2rem,3.6vw,3.7rem)] leading-[1.06]"
              }
            >
              Get a new hire ready for day one.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-6 text-[#d6e4d9] sm:text-base">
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
                    "min-h-11 rounded-lg border px-2 py-2 text-center text-xs font-semibold transition-colors focus-visible:outline-[#e5f2e0] sm:px-3 sm:text-sm " +
                    (index === activeStep
                      ? "border-[#e0ebda] bg-[#e0ebda] text-[#173b2f]"
                      : "border-[#729084] text-[#f8f7ee] hover:bg-white/10")
                  }
                >
                  {role}
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-h-[227px] flex-col justify-center rounded-xl bg-[#fbfaf5] p-5 text-[#19382c] sm:p-7">
            <div aria-live="polite">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#526b5d]">
                {step.role}
              </p>
              <h3 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
                {step.action}
              </h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-[#46584f]">
                {step.detail}
              </p>
              <p className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#e5ede1] px-2.5 py-1.5 text-xs font-semibold text-[#284938]">
                <span
                  className="size-1.5 rounded-full bg-[#457d5c]"
                  aria-hidden="true"
                />{" "}
                {step.status}
              </p>
            </div>
            {demoRoles.includes(step.role) && (
              <button
                type="button"
                onClick={() => onStart(step.role)}
                className="mt-3 self-start py-2 text-sm font-semibold text-[#284d3e] underline decoration-[#9caea3] underline-offset-4 hover:decoration-current"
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
