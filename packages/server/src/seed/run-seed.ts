import { loadServerConfig } from '../config.js';
import { openDatabase } from '../db/database.js';
import { SseBus } from '../events/sseBus.js';
import { ArtifactStorage } from '../storage/artifacts.js';
import { PlatformService } from '../services/platformService.js';
import { seedDemoProject } from './seedDemo.js';

const config = loadServerConfig();
const db = openDatabase(config.dbPath);
const storage = new ArtifactStorage(config.artifactsDir);
const sse = new SseBus();
const service = new PlatformService(db, storage, sse);

const force = process.argv.includes('--force');
const result = seedDemoProject(service, force);
console.log(
  JSON.stringify(
    {
      ok: true,
      ...result,
      dbPath: config.dbPath,
    },
    null,
    2,
  ),
);
sse.close();
db.close();
