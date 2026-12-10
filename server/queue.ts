import { busy, cancelled } from './errors.ts';
type Entry = { start: () => void };
/** FIFO admission control. A slot is held until the response stream completes. */
export class Queue {
  private active = 0;
  private waiting: Entry[] = [];
  constructor(private limit: number, private maxWaiting: number, private timeout: number) {}
  async acquire(signal: AbortSignal): Promise<() => void> {
    if (signal.aborted) throw cancelled();
    if (this.active < this.limit && this.waiting.length === 0) return this.take();
    if (this.waiting.length >= this.maxWaiting) throw busy();
    return new Promise((resolve, reject) => {
      const remove = () => { this.waiting = this.waiting.filter(x => x !== entry); clearTimeout(timer); signal.removeEventListener('abort', onAbort); };
      const onAbort = () => { remove(); reject(cancelled()); };
      const entry: Entry = { start: () => { remove(); resolve(this.take()); } };
      const timer = setTimeout(() => { remove(); reject(busy()); }, this.timeout);
      this.waiting.push(entry);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }
  private take() {
    this.active++;
    let released = false;
    return () => {
      if (released) return;
      released = true; this.active--;
      this.waiting[0]?.start();
    };
  }
}
