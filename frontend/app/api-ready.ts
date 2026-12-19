export async function isApiReady(): Promise<boolean> {
  try {
    const origin = process.env.INVENTORY_API_ORIGIN ?? "http://127.0.0.1:3001";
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
