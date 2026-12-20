"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

export interface DemoCredential {
  persona: "Administrator" | "Employee" | "HR";
  login: string;
  password: string;
}

const field =
  "mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900";
const button =
  "block w-full rounded-lg bg-[#12362b] px-4 py-3 text-center text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50";
const personaAccess = {
  Administrator: "Account administration, inventory and audit",
  Employee: "Personal equipment, handovers and supply requests",
  HR: "Department clearance and scoped staff reports",
};

function PasswordForm({
  busy,
  onSubmit,
  demo,
}: {
  busy: boolean;
  demo?: DemoCredential;
  onSubmit: (input: object) => Promise<void>;
}) {
  const [login, setLogin] = useState(demo?.login ?? "");
  const [password, setPassword] = useState(demo?.password ?? "");
  const [showPassword, setShowPassword] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void onSubmit({ login, password });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium">
        Username
        <input
          className={field}
          name="login"
          autoComplete="username"
          maxLength={64}
          value={login}
          onChange={(event) => setLogin(event.target.value)}
          required
        />
      </label>
      <div>
        <label
          className="block text-sm font-medium"
          htmlFor={demo ? "demo-password" : "emergency-password"}
        >
          Password
        </label>
        <div className="relative">
          <input
            className={field + " pr-20"}
            id={demo ? "demo-password" : "emergency-password"}
            type={showPassword ? "text" : "password"}
            name="password"
            autoComplete="current-password"
            maxLength={256}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          <button
            type="button"
            className="absolute inset-y-0 right-3 px-1 text-xs font-semibold text-emerald-900"
            aria-pressed={showPassword}
            onClick={() => setShowPassword(!showPassword)}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </div>
      <button className={button} disabled={busy}>
        {busy
          ? "Signing in…"
          : demo
            ? "Sign in"
            : "Sign in to emergency account"}
      </button>
    </form>
  );
}

export function SignInScreen({
  ready,
  loaded,
  methods,
  busy,
  message,
  onSignIn,
}: {
  ready: boolean;
  loaded: boolean;
  methods?: { entra: boolean; emergency: boolean; demo?: DemoCredential[] };
  busy: boolean;
  message: string;
  onSignIn: (method: "demo" | "emergency", input: object) => Promise<void>;
}) {
  const [persona, setPersona] =
    useState<DemoCredential["persona"]>("Administrator");
  const [open, setOpen] = useState(false);
  const signInHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open) signInHeading.current?.focus();
  }, [open]);
  const demo = methods?.demo?.find(
    (credential) => credential.persona === persona,
  );
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-5 py-6 sm:px-8 sm:py-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]">
      <section className="flex min-h-[31rem] flex-col justify-center rounded-2xl border border-stone-200 bg-white px-6 py-8 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          {open && (
            <button
              type="button"
              className="mb-4 text-sm font-semibold text-emerald-950 underline-offset-4 hover:underline"
              onClick={() => setOpen(false)}
            >
              Back to welcome
            </button>
          )}
          <h1
            ref={signInHeading}
            tabIndex={-1}
            className="text-3xl font-semibold leading-[1.13] tracking-tight text-[#102d23] sm:text-4xl"
          >
            {open ? "Sign in" : "Office inventory workspace"}
          </h1>
          <p className="mt-3 text-sm leading-6 text-stone-600">
            {open
              ? demo
                ? "Choose a demo account to open its workspace."
                : "Use your work account to continue."
              : "Manage your equipment, supply requests and employee handovers in one place."}
          </p>
          {message && (
            <p
              role="status"
              className="mt-5 rounded-lg bg-stone-100 px-3 py-2 text-sm"
            >
              {message}
            </p>
          )}
          {!ready && (
            <p className="mt-5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
              The inventory service is temporarily unavailable.
            </p>
          )}
          {!loaded && (
            <p className="mt-5 text-sm text-stone-600" role="status">
              Checking sign-in options…
            </p>
          )}
          {!open && (
            <button
              type="button"
              className={button + " mt-6"}
              onClick={() => setOpen(true)}
            >
              Sign in
            </button>
          )}
          {open && demo && (
            <div className="mt-6">
              <div
                className="grid grid-cols-3 gap-1 rounded-lg bg-[#eff3ef] p-1"
                role="group"
                aria-label="Demo accounts"
              >
                {methods?.demo?.map(({ persona: option }) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={option === persona}
                    disabled={busy}
                    className={
                      "rounded-md px-1 py-2 text-xs font-semibold sm:text-sm " +
                      (option === persona
                        ? "bg-white text-emerald-950 shadow-sm"
                        : "text-stone-700 hover:bg-white/60")
                    }
                    onClick={() => setPersona(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-stone-600">
                {personaAccess[persona]}
              </p>
              <div className="my-4 rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-xs leading-6 text-emerald-950">
                <span className="font-semibold">Demo credentials</span>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3">
                  <dt>Username</dt>
                  <dd className="break-all font-mono">{demo.login}</dd>
                  <dt>Password</dt>
                  <dd className="break-all font-mono">{demo.password}</dd>
                </dl>
              </div>
              <PasswordForm
                key={demo.login}
                demo={demo}
                busy={busy}
                onSubmit={(input) => onSignIn("demo", input)}
              />
            </div>
          )}
          {open && methods?.entra && (
            <a className={button + " mt-6"} href="/api/auth/entra">
              Sign in with Microsoft
            </a>
          )}
          {open && methods?.emergency && (
            <details className="mt-6">
              <summary className="cursor-pointer text-sm font-medium text-emerald-950">
                Emergency access
              </summary>
              <div className="mt-3">
                <PasswordForm
                  busy={busy}
                  onSubmit={(input) => onSignIn("emergency", input)}
                />
              </div>
            </details>
          )}
          {open && methods && !methods.entra && !methods.emergency && !demo && (
            <p className="mt-5 text-sm text-stone-700">
              Sign-in is awaiting configuration by IT.
            </p>
          )}
        </div>
      </section>
      <aside
        aria-labelledby="inventory-overview"
        className="relative flex min-h-64 overflow-hidden rounded-2xl bg-[#12362b] text-white lg:min-h-[38rem]"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[url('/inventory-room.webp')] bg-cover bg-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#06231a] via-[#0b2b20]/55 to-[#142c24]/5"
        />
        <div className="relative mt-auto max-w-md p-7 sm:p-10">
          <h2
            id="inventory-overview"
            className="max-w-sm text-3xl font-semibold leading-tight tracking-tight sm:text-4xl"
          >
            Equipment, supplies and staff records
          </h2>
          <p className="mt-3 max-w-sm text-sm leading-6 text-emerald-50 sm:text-base">
            See what is available, who has it and what needs attention.
          </p>
        </div>
      </aside>
    </div>
  );
}
