import { AccessPanel } from "./access-panel";

export const dynamic = "force-dynamic";

async function isApiReady(): Promise<boolean> {
  const origin = process.env.INVENTORY_API_ORIGIN ?? "http://127.0.0.1:3001";
  try {
    const response = await fetch(new URL("/api/health/ready", origin), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export default async function Home() {
  const isReady = await isApiReady();
  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-5xl px-6 py-5 text-sm font-semibold tracking-wide">
          Office Inventory
        </div>
      </header>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-5xl px-6 py-14 sm:py-20"
      >
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Inventory workspace
        </h1>
        <section
          aria-labelledby="connection-title"
          className="mt-8 max-w-xl rounded-xl border border-stone-200 bg-white p-6"
        >
          <h2 id="connection-title" className="text-base font-semibold">
            API and database
          </h2>
          <p
            className={`mt-2 text-sm font-medium ${isReady ? "text-emerald-800" : "text-amber-900"}`}
          >
            {isReady ? "Connected" : "Unavailable"}
          </p>
          {!isReady && (
            <p className="mt-2 text-sm text-stone-700">
              Check that the API is running and the database migration has been
              applied, then refresh.
            </p>
          )}
        </section>
        <AccessPanel />
      </main>
    </>
  );
}
