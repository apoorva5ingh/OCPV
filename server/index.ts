import 'dotenv/config';
import next from 'next';
import { createServer } from 'node:http';
import { loadConfig } from './config.ts';
import { createApp } from './api.ts';
import { YtEngine } from './engine.ts';
import { Storage } from './storage.ts';

async function main() {
  const config = loadConfig();
  const dev = process.env.NODE_ENV !== 'production';
  const storage = new Storage(config.tempRoot); await storage.init();
  const timer = setInterval(() => storage.sweep().catch(() => console.error(JSON.stringify({ event: 'sweep_failed' }))), 30000); timer.unref();
  const { app, abortAll } = createApp(config, new YtEngine(config, storage), storage, dev);
  const frontend = next({ dev, hostname: config.host, port: config.port });
  await frontend.prepare();
  const handle = frontend.getRequestHandler();
  app.use((req, res) => { void handle(req, res).catch(() => { if (!res.headersSent) res.status(500).end('Internal server error'); else res.destroy(); }); });
  const server = createServer(app);
  server.headersTimeout = 15000;
  server.requestTimeout = 30000;
  server.listen(config.port, config.host, () => console.log(JSON.stringify({ event: 'listening', port: config.port })));
  let closing = false;
  const shutdown = () => {
    if (closing) return; closing = true; clearInterval(timer);
    abortAll(); server.close(() => { void frontend.close().finally(() => process.exit(0)); });
    setTimeout(() => { server.closeAllConnections(); process.exit(1); }, 15000).unref();
  };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
}
main().catch(() => { console.error(JSON.stringify({ event: 'startup_failed' })); process.exit(1); });
