import { createApp } from './app.js';
import { getDb } from './db/database.js';
import { ensureSeeded } from './db/seed.js';

const PORT = Number(process.env.PORT || 3001);

async function main() {
  getDb();
  await ensureSeeded();

  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Reclaim AI Lost & Found server listening on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
