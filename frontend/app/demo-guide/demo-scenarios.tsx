"use client";

import Link from "next/link";
import { useState } from "react";
import { WorkspaceStatus } from "../workspace-status";
import { scenarios } from "./scenarios";

export function DemoScenarios() {
  const [selected, setSelected] = useState(scenarios[0]);
  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-sm text-stone-700">
        Follow the role handoffs below using the synthetic accounts. Start a
        fresh request or continue an existing example from its current stage.
      </p>
      <div className="grid gap-4 xl:grid-cols-[20rem_minmax(0,1fr)]">
        <nav aria-label="Walkthroughs" className="workspace-panel self-start">
          <ul className="space-y-1">
            {scenarios.map((scenario) => (
              <li key={scenario.id}>
                <button
                  type="button"
                  aria-pressed={selected.id === scenario.id}
                  onClick={() => setSelected(scenario)}
                  className="workspace-tab gap-2 w-full"
                >
                  {scenario.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <article className="space-y-5" aria-labelledby="scenario-title">
          <div className="workspace-panel">
            <WorkspaceStatus tone="neutral">{selected.group}</WorkspaceStatus>
            <h2 id="scenario-title" className="mt-2 text-xl font-semibold">
              {selected.title}
            </h2>
            <p className="mt-1 text-sm text-stone-700">{selected.summary}</p>
            <p className="mt-3 text-sm">
              <strong>Before you start</strong>
              <span className="block mt-1 text-stone-700">
                {selected.setup}
              </span>
            </p>
          </div>
          <ol className="workspace-panel divide-y divide-stone-200">
            {selected.steps.map(({ role, module, href, action }, index) => (
              <li
                key={role + action}
                className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span
                  aria-hidden="true"
                  className="grid size-8 place-items-center rounded-full bg-office-tint text-sm font-semibold text-office-accent"
                >
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="font-semibold">{role}</h3>
                  <p className="mt-1 text-sm">{action}</p>
                  <Link
                    href={href}
                    className="mt-2 inline-flex text-sm font-medium text-office-accent underline underline-offset-4"
                  >
                    {module}
                  </Link>
                </div>
              </li>
            ))}
          </ol>
          <div className="workspace-panel">
            <h3 className="font-semibold">What to verify</h3>
            <p className="mt-1 text-sm text-stone-700">{selected.result}</p>
          </div>
        </article>
      </div>
    </div>
  );
}
