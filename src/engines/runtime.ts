import type { EngineId } from '../config.ts';

/**
 * 每引擎并发闸门。同一引擎同时只跑一个抓取请求（结构化 API 允许两个），
 * 避免多次工具调用叠加时把免费额度或反爬门槛一次打爆。
 */
export class EngineGate {
  private readonly active = new Map<EngineId, number>();
  private readonly waiters = new Map<EngineId, Array<() => void>>();

  async run<T>(id: EngineId, limit: number, signal: AbortSignal | undefined, task: () => Promise<T>): Promise<T> {
    await this.acquire(id, Math.max(1, limit), signal);
    try {
      return await task();
    } finally {
      this.release(id);
    }
  }

  private acquire(id: EngineId, limit: number, signal: AbortSignal | undefined): Promise<void> {
    const current = this.active.get(id) ?? 0;
    if (current < limit) {
      this.active.set(id, current + 1);
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const queue = this.waiters.get(id) ?? [];
      this.waiters.set(id, queue);
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        const index = queue.indexOf(waiter);
        if (index >= 0) queue.splice(index, 1);
        reject(signal?.reason instanceof Error ? signal.reason : new Error('aborted'));
      };
      const waiter = () => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        this.active.set(id, (this.active.get(id) ?? 0) + 1);
        resolve();
      };
      if (signal) {
        if (signal.aborted) {
          reject(signal.reason instanceof Error ? signal.reason : new Error('aborted'));
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }
      queue.push(waiter);
    });
  }

  private release(id: EngineId): void {
    const current = Math.max(0, (this.active.get(id) ?? 1) - 1);
    this.active.set(id, current);
    const next = this.waiters.get(id)?.shift();
    if (next) next();
  }
}
