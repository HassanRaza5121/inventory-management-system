import { isApiReady } from "../../api-ready";

export const dynamic = "force-dynamic";

export async function GET() {
  const ready = await isApiReady();
  return Response.json(
    { status: ready ? "ok" : "unavailable" },
    {
      status: ready ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
