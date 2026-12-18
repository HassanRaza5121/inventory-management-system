import { createApp } from "./app";
import { readEnvironment } from "./config/environment";

async function start(): Promise<void> {
  const settings = readEnvironment(process.env);
  const app = await createApp(settings);
  await app.listen(settings.port, settings.host);
}

void start().catch(() => {
  // Startup failures can include driver details. Keep connection strings out of logs.
  console.error(
    "Inventory API failed to start. Check API settings and listener availability.",
  );
  process.exitCode = 1;
});
