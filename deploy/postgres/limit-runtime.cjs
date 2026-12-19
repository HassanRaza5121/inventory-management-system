const { Client } = require("pg");

async function apply() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(`
      REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON _prisma_migrations FROM inventory_app;
      REVOKE UPDATE, DELETE, TRUNCATE ON audit_events, stock_movements, stock_entries FROM inventory_app;
    `);
  } finally {
    await client.end();
  }
}

apply().catch(() => {
  console.error("Could not apply inventory runtime database permissions.");
  process.exitCode = 1;
});
