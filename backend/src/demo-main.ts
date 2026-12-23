import { createApp } from "./app";
import { loadDemoAccess } from "./auth/demo-access";
import { readEnvironment } from "./config/environment";

async function start(): Promise<void> {
  const settings = readEnvironment(process.env, {
    allowDemoReviewOrigin: true,
  });
  const file = process.env.INVENTORY_DEMO_ACCOUNTS_FILE;
  if (!file) throw new Error("Select the private demonstration account file");
  const app = await createApp(settings, undefined, await loadDemoAccess(file));
  await app.listen(settings.port, settings.host);
}

void start().catch(() => {
  console.error(
    "Demo API failed to start. Check the demo account file, loopback listener and isolated preview database.",
  );
  process.exitCode = 1;
});
