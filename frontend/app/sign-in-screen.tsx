"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  LandingExperience,
  LandingHeader,
  primaryAction,
} from "./landing-experience";

export interface DemoCredential {
  persona: string;
  description: string;
  login: string;
  password: string;
}

const field =
  "mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900";
const button = primaryAction + " w-full";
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
            className="absolute inset-y-0 right-3 px-1 text-xs font-semibold text-office-accent"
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

function accountDepartment(persona: string) {
  if (persona === "Design Manager") return "Design and Communications";
  if (persona === "Department Manager") return "Client Services";
}

function accountLabel(persona: string) {
  return accountDepartment(persona) ? "Department Manager" : persona;
}

export function SignInScreen({
  ready,
  loaded,
  methods,
  busy,
  message,
  onSignIn,
  open,
  initialProfile,
}: {
  ready: boolean;
  loaded: boolean;
  methods?: { entra: boolean; emergency: boolean; demo?: DemoCredential[] };
  busy: boolean;
  message: string;
  open: boolean;
  initialProfile?: string;
  onSignIn: (method: "demo" | "emergency", input: object) => Promise<void>;
}) {
  const router = useRouter();
  const [persona, setPersona] = useState(initialProfile);
  const signInHeading = useRef<HTMLHeadingElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) signInHeading.current?.focus();
  }, [open]);

  const demo =
    methods?.demo?.find((credential) => credential.persona === persona) ??
    methods?.demo?.[0];

  function start(role?: string) {
    router.push(
      role ? "/sign-in?" + new URLSearchParams({ profile: role }) : "/sign-in",
    );
  }

  const notice = (
    <>
      {message && (
        <p
          role="status"
          className="mt-4 rounded-lg border border-office-border bg-office-subtle px-3 py-2 text-sm text-office-accent"
        >
          {message}
        </p>
      )}
      {!ready && (
        <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
          The inventory service is temporarily unavailable.
        </p>
      )}
      {!loaded && (
        <p role="status" className="mt-4 text-sm text-office-muted">
          Checking sign-in options…
        </p>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-office-canvas text-office-ink">
      <LandingHeader open={open} />
      <main id="main-content" tabIndex={-1}>
        {!open ? (
          <LandingExperience
            onStart={start}
            startButton={startButton}
            demoRoles={methods?.demo?.map(({ persona }) => persona) ?? []}
          >
            {notice}
          </LandingExperience>
        ) : (
          <section className="mx-auto grid max-w-[1120px] gap-4 px-4 py-6 sm:px-8 sm:py-10 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:gap-7">
            <div className="self-start rounded-2xl border border-office-border bg-office-subtle p-5 sm:p-7 md:p-8">
              <h1
                ref={signInHeading}
                tabIndex={-1}
                className="font-[Georgia,serif] text-4xl tracking-[-0.05em] sm:text-5xl"
              >
                Sign in
              </h1>
              <p className="mt-2 text-sm leading-6 text-office-muted sm:text-base">
                {demo
                  ? "Choose an account to open its workspace."
                  : "Use your work account to continue."}
              </p>
              {demo && (
                <div
                  className="mt-5 grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3"
                  role="group"
                  aria-label="Available accounts"
                >
                  {methods?.demo?.map(({ persona: option }) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={option === demo.persona}
                      disabled={busy}
                      className={
                        "min-h-11 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors disabled:opacity-60 " +
                        (option === demo.persona
                          ? "border-office-action bg-office-action text-white"
                          : "border-office-control bg-office-surface text-office-muted hover:bg-white")
                      }
                      onClick={() => setPersona(option)}
                    >
                      {accountLabel(option)}
                      {accountDepartment(option) && (
                        <span className="mt-0.5 block text-[11px] font-normal">
                          {accountDepartment(option)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="min-w-0 self-start rounded-2xl border border-office-border bg-white p-5 shadow-[0_24px_55px_-46px_#101828] sm:p-8">
              <h2 className="text-xl font-semibold tracking-tight">
                {demo ? accountLabel(demo.persona) : "Workspace access"}
              </h2>
              {demo && (
                <p className="mt-2 text-sm leading-6 text-office-muted">
                  {accountDepartment(demo.persona) &&
                    accountDepartment(demo.persona) + " · "}
                  {demo.description}
                </p>
              )}
              {notice}
              {demo && (
                <>
                  <div className="my-5 rounded-lg border border-office-border bg-office-subtle px-3 py-2 text-xs leading-6 text-office-muted sm:px-4">
                    <span className="font-semibold">Account credentials</span>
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
                </>
              )}
              {methods?.entra && (
                <a className={button + " mt-5"} href="/api/auth/entra">
                  Sign in with Microsoft
                </a>
              )}
              {methods?.emergency && (
                <details className="mt-5">
                  <summary className="cursor-pointer text-sm font-medium text-office-accent">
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
              {methods && !methods.entra && !methods.emergency && !demo && (
                <p className="mt-3 text-sm text-office-muted">
                  Sign-in is awaiting configuration by IT.
                </p>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
