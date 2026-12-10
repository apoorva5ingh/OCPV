import path from 'node:path';
function integer(name: string, fallback: number, min: number, max: number) {
  const raw = process.env[name];
  const n = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`Invalid ${name}`);
  return n;
}
export function loadConfig() {
  return {
    port: integer('PORT', 3000, 1, 65535), host: process.env.HOST || '0.0.0.0',
    trustProxy: integer('TRUST_PROXY_HOPS', 0, 0, 5), rateLimit: integer('RATE_LIMIT', 10, 1, 1000),
    origins: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',').map(x => x.trim()).filter(Boolean),
    maxDuration: integer('MAX_DURATION_SECONDS', 7200, 1, 86400),
    maxBytes: integer('MAX_JOB_BYTES', 2147483648, 1048576, 20 * 1024 ** 3),
    concurrent: integer('MAX_CONCURRENT_JOBS', 2, 1, 16), maxQueue: integer('MAX_QUEUE', 8, 0, 100),
    queueTimeout: integer('QUEUE_TIMEOUT_MS', 20000, 1000, 120000), infoTimeout: integer('INFO_TIMEOUT_MS', 45000, 1000, 300000),
    downloadTimeout: integer('DOWNLOAD_TIMEOUT_MS', 600000, 1000, 3600000), transferTimeout: integer('TRANSFER_TIMEOUT_MS', 600000, 1000, 3600000),
    tempRoot: path.resolve(process.env.TEMP_ROOT || '/tmp/ocpv-media'),
    blocklist: path.resolve(process.env.BLOCKLIST_FILE || './config/blocklist.json'),
    bin: process.env.YTDLP_BIN || 'yt-dlp', requireAllowlist: process.env.REQUIRE_ALLOWLIST === 'true'
  };
}
export type Config = ReturnType<typeof loadConfig>;
