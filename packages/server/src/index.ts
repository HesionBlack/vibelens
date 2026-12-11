import { createApp } from './app.js';

async function main() {
  const { app, config } = await createApp({
    autoSeedIfEmpty: process.env.TESTLENS_AUTO_SEED === 'true',
    serveWebDist: true,
  });

  await app.listen({ host: config.host, port: config.port });
  console.log(`\n  TestLens AI Local Server running at http://${config.host}:${config.port}`);
  console.log(`  SQLite DB:     ${config.dbPath}`);
  console.log(`  Artifacts Dir: ${config.artifactsDir}\n`);
}

main().catch((err) => {
  console.error('Failed to start TestLens server:', err);
  process.exit(1);
});
