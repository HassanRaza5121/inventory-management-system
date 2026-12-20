import { isApiReady } from "./api-ready";
import { AccessPanel } from "./access-panel";

export const dynamic = "force-dynamic";

export default async function Home() {
  const isReady = await isApiReady();
  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-4 sm:px-8">
          <span
            className="grid size-9 place-items-center rounded-lg bg-[#12362b] text-xs font-bold tracking-wider text-white"
            aria-hidden="true"
          >
            OI
          </span>
          <span className="font-semibold tracking-tight">Office Inventory</span>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        <AccessPanel ready={isReady} />
      </main>
    </>
  );
}
