import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from './errors.ts';
export class Storage {
  private active = new Set<string>();
  constructor(private root: string) {}
  async init() { await mkdir(this.root, { recursive: true, mode: 0o700 }); await this.sweep(); }
  async create() { const dir = await mkdtemp(path.join(this.root, 'job-')); this.active.add(dir); return dir; }
  async remove(dir: string) { try { await rm(dir, { recursive: true, force: true }); } finally { this.active.delete(dir); } }
  async sweep() {
    for (const ent of await readdir(this.root, { withFileTypes: true })) {
      const dir = path.join(this.root, ent.name);
      if (!ent.isDirectory() || !ent.name.startsWith('job-') || this.active.has(dir)) continue;
      try { if (Date.now() - (await stat(dir)).mtimeMs >= 600000) await rm(dir, { recursive: true, force: true }); } catch { /* concurrent cleanup */ }
    }
  }
  async enforce(dir: string, max: number) {
    let total = 0;
    for (const ent of await readdir(dir, { withFileTypes: true })) {
      if (ent.isFile()) { try { total += (await stat(path.join(dir, ent.name))).size; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; } }
    }
    if (total > max) throw new HttpError(413, 'SIZE', 'This download exceeds the server storage limit. Try a lower resolution.');
  }
}
