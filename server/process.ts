import { spawn } from 'node:child_process';
import { HttpError, cancelled, extractionError } from './errors.ts';
/** No shell, no user-controlled command or selectors. Linux process groups include ffmpeg. */
export function run(bin: string, args: string[], signal: AbortSignal, timeout: number, guard?: () => void | Promise<void>): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(cancelled()); return; }
    const grouped = process.platform !== 'win32';
    const child = spawn(bin, args, { shell: false, detached: grouped, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '', stderr = '', reason: Error | undefined, done = false, checking = false;
    const stop = (error: Error) => {
      if (done || reason) return;
      reason = error;
      try { if (grouped && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch { /* already gone */ }
    };
    const abort = () => stop(cancelled());
    const timer = setTimeout(() => stop(new HttpError(504, 'TIMEOUT', 'Processing took too long. Try a smaller format.')), timeout);
    const poll = guard ? setInterval(async () => {
      if (checking || done || reason) return;
      checking = true;
      try { await guard(); } catch (e) { stop(e instanceof Error ? e : new Error('Storage guard failed')); } finally { checking = false; }
    }, 500) : undefined;
    const finish = () => { done = true; clearTimeout(timer); if (poll) clearInterval(poll); signal.removeEventListener('abort', abort); };
    signal.addEventListener('abort', abort, { once: true });
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (b: string) => { stdout += b; if (stdout.length > 16 * 1024 * 1024) stop(new HttpError(502, 'OUTPUT', 'Media metadata was too large.')); });
    child.stderr.on('data', (b: string) => { stderr = (stderr + b).slice(-32768); });
    child.on('error', () => { finish(); reject(new HttpError(503, 'ENGINE', 'Media engine is unavailable.')); });
    child.on('close', (code, exitSignal) => { if (done) return; finish(); if (reason) reject(reason); else if (code !== 0) reject(extractionError(stderr, code, exitSignal)); else resolve(stdout); });
  });
}
