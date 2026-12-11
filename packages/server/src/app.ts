import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { loadServerConfig, type ServerConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { SseBus } from './events/sseBus.js';
import { ArtifactStorage } from './storage/artifacts.js';
import { PlatformService } from './services/platformService.js';
import { LifecycleService } from './services/lifecycleService.js';
import { RunnerService } from './services/runnerService.js';
import { registerApiRoutes } from './routes/api.js';
import { seedDemoProject } from './seed/seedDemo.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CreateServerOptions {
  config?: Partial<ServerConfig>;
  autoSeedIfEmpty?: boolean;
  serveWebDist?: boolean;
}

export async function createApp(options: CreateServerOptions = {}) {
  const config = loadServerConfig(options.config);
  const db = openDatabase(config.dbPath);
  const storage = new ArtifactStorage(config.artifactsDir);
  const sse = new SseBus();
  const service = new PlatformService(db, storage, sse);
  const lifecycle = new LifecycleService(db, service, storage, sse);
  const runner = new RunnerService(db, service, lifecycle, sse);
  runner.startScheduler();

  if (options.autoSeedIfEmpty !== false && service.listProjects().length === 0) {
    seedDemoProject(service, false);
  }

  const app = Fastify({
    logger: false,
    bodyLimit: 32 * 1024 * 1024,
  });

  await app.register(cors, { origin: true });
  await app.register(multipart, { limits: { fileSize: 20 * 1024 * 1024 } });

  // Serve locally stored evidence artifacts
  await app.register(fastifyStatic, {
    root: config.artifactsDir,
    prefix: '/artifacts/',
    decorateReply: false,
  });

  // Unified error handler
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: 'Validation Error',
        details: err.issues,
      });
    }
    const statusCode =
      typeof (err as { statusCode?: number }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;
    return reply.code(statusCode).send({
      error: (err as Error).message || 'Internal Server Error',
    });
  });

  registerApiRoutes(app, service, lifecycle, runner, sse, config);

  // Serve built Web UI from single port when available
  const webDistPath = path.resolve(__dirname, '../../web/dist');
  if (options.serveWebDist !== false && fs.existsSync(path.join(webDistPath, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webDistPath,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/artifacts/')) {
        return reply.code(404).send({ error: `Not Found: ${req.url}` });
      }
      return reply.sendFile('index.html');
    });
  }

  app.addHook('onClose', async () => {
    runner.stopScheduler();
    sse.close();
    db.close();
  });

  return { app, config, service, lifecycle, runner, db, sse };
}
