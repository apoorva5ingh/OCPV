import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { parseYouTube } from '../lib/youtube.ts';
import { FORMATS } from '../lib/media.ts';
import type { Config } from './config.ts';
import type { Engine } from './engine.ts';
import { HttpError } from './errors.ts';
import { Queue } from './queue.ts';
import type { Storage } from './storage.ts';

export function safeName(title: string, extension: string) {
  const stem = title.normalize('NFKD').replace(/[^a-zA-Z0-9 _-]/g, '').trim().replace(/\s+/g, ' ').slice(0, 100).trim() || 'OCPV media';
  return `OCPV - ${stem}.${extension}`;
}
export function createApp(config: Config, engine: Engine, storage: Storage, development = false) {
  const app = express();
  const queue = new Queue(config.concurrent, config.maxQueue, config.queueTimeout);
  const active = new Set<AbortController>();
  // Shared bounded backoff: repeated upstream denials must not trigger a retry storm.
  let upstreamBlockedUntil = 0, failures = 0;
  let blockedCode = 'UPSTREAM_RATE_LIMIT';
  const blocked = () => new HttpError(503, blockedCode, 'YouTube is temporarily refusing requests from this server. Try again in about ' + Math.max(1, Math.ceil((upstreamBlockedUntil - Date.now()) / 60000)) + ' minute(s).');
  async function upstream<T>(work: () => Promise<T>): Promise<T> {
    if (Date.now() < upstreamBlockedUntil) throw blocked();
    try {
      const result = await work();
      failures = 0;
      upstreamBlockedUntil = 0;
      return result;
    } catch (error) {
      if (error instanceof HttpError && ['UPSTREAM_RATE_LIMIT', 'UPSTREAM'].includes(error.code)) {
        failures = Math.min(failures + 1, 5);
        blockedCode = error.code;
        const baseMinutes = error.code === 'UPSTREAM' ? 15 : 5;
        const cooldownMs = Math.min(60, baseMinutes * 2 ** (failures - 1)) * 60000;
        upstreamBlockedUntil = Math.max(upstreamBlockedUntil, Date.now() + cooldownMs);
        throw blocked();
      }
      throw error;
    }
  }
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(helmet({
    contentSecurityPolicy: development ? false : { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'", "'unsafe-inline'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'https://i.ytimg.com'], connectSrc: ["'self'"], upgradeInsecureRequests: null
    } }, strictTransportSecurity: development ? false : undefined, referrerPolicy: { policy: 'no-referrer' }
  }));
  app.get('/healthz', (_req, res) => { res.json({ status: 'ok' }); });
  const api = express.Router();
  app.use('/api', api);
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use((req, _res, next) => {
    const origin = req.get('origin');
    if (origin && !config.origins.includes(origin)) return next(new HttpError(403, 'ORIGIN', 'Request origin is not allowed.'));
    if (req.get('sec-fetch-site') === 'cross-site') return next(new HttpError(403, 'ORIGIN', 'Cross-site requests are not allowed.'));
    next();
  });
  api.use(cors({ origin: config.origins, methods: ['GET', 'POST'], credentials: false }));
  api.use(rateLimit({ windowMs: 60000, limit: config.rateLimit, standardHeaders: 'draft-8', legacyHeaders: false, handler: (_req, res) => { res.status(429).json({ code: 'RATE_LIMIT', error: 'Too many requests. Try again in one minute.' }); } }));
  api.use(express.json({ limit: '4kb', strict: true }));
  const task = (name: string, action: (req: Request, res: Response, signal: AbortSignal) => Promise<void>) => async (req: Request, res: Response, next: NextFunction) => {
    const controller = new AbortController(); active.add(controller);
    const stop = () => { if (!res.writableFinished) controller.abort(); };
    res.on('close', stop);
    const started = Date.now(); const id = randomUUID();
    let release: (() => void) | undefined;
    try { release = await queue.acquire(controller.signal); await action(req, res, controller.signal); }
    catch (error) {
      if (!controller.signal.aborted && !res.destroyed) next(error);
    } finally {
      release?.(); active.delete(controller); res.removeListener('close', stop);
      // Deliberately omit IP, URL, title, query string and upstream stderr.
      console.log(JSON.stringify({ event: name, requestId: id, status: res.statusCode, aborted: controller.signal.aborted, ms: Date.now() - started }));
    }
  };
  api.post('/info', task('info', async (req, res, signal) => {
    const link = parseYouTube(req.body?.url);
    if (!link) throw new HttpError(400, 'INVALID_URL', 'Enter a valid single YouTube video link.');
    if (req.body?.rights !== true) throw new HttpError(400, 'RIGHTS', 'Confirm that you have the right to download this content.');
    res.json(await upstream(() => engine.info(link, signal)));
  }));
  api.head('/download', (_req, res) => { res.set('Allow', 'GET'); res.status(405).end(); });
  api.get('/download', task('download', async (req, res, signal) => {
    const link = parseYouTube(req.query.url);
    const choice = FORMATS.find(f => f.id === req.query.format);
    if (!link) throw new HttpError(400, 'INVALID_URL', 'Enter a valid single YouTube video link.');
    if (!choice) throw new HttpError(400, 'INVALID_FORMAT', 'Choose a supported download format.');
    if (req.query.rights !== '1') throw new HttpError(400, 'RIGHTS', 'Confirm that you have the right to download this content.');
    const dir = await storage.create();
    try {
      const result = await upstream(() => engine.download(link, choice.id, dir, signal));
      const size = (await stat(result.file)).size;
      res.set({ 'Content-Type': choice.kind === 'audio' ? 'audio/mpeg' : 'video/mp4', 'Content-Disposition': `attachment; filename="${safeName(result.title, choice.extension)}"`, 'Content-Length': String(size), 'Accept-Ranges': 'none', 'X-Accel-Buffering': 'no' });
      const transfer = AbortSignal.any([signal, AbortSignal.timeout(config.transferTimeout)]);
      await pipeline(createReadStream(result.file), res, { signal: transfer });
    } finally { await storage.remove(dir).catch(() => console.error(JSON.stringify({ event: 'cleanup_failed' }))); }
  }));
  api.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'API endpoint not found.')));
  api.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) { res.destroy(); return; }
    const parsed = err as { type?: string };
    const error = err instanceof HttpError ? err : parsed?.type === 'entity.too.large' ? new HttpError(413, 'BODY_SIZE', 'Request is too large.') : parsed?.type === 'entity.parse.failed' ? new HttpError(400, 'JSON', 'Malformed JSON request.') : new HttpError(500, 'INTERNAL', 'Something went wrong. Try again later.');
    console.error(JSON.stringify({ event: 'api_error', code: error.code, status: error.status }));
    if (['UPSTREAM_RATE_LIMIT','UPSTREAM'].includes(error.code)) res.set('Retry-After', String(Math.max(1, Math.ceil((upstreamBlockedUntil - Date.now()) / 1000))));
    else if (error.status === 503) res.set('Retry-After', '30');
    res.status(error.status).json({ code: error.code, error: error.message });
  });
  return { app, abortAll: () => active.forEach(c => c.abort()) };
}
