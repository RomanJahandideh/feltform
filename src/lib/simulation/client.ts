import type { SimResult } from '../schemas';
import { runSimulation, type SimInput } from './engine';

export class SimulationCancelled extends Error {
  constructor() {
    super('Calculation cancelled');
  }
}

interface Pending {
  resolve: (r: SimResult) => void;
  reject: (e: Error) => void;
}

/**
 * Runs the proxy engine off the main thread. `cancel()` terminates the worker (the calculation
 * stops immediately) and rejects anything pending. Falls back to a direct call where Worker is
 * unavailable (tests, very old browsers).
 */
export class SimulationClient {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      this.worker = new Worker(new URL('../../workers/simulation.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (
        e: MessageEvent<{ id: number; ok: boolean; result?: SimResult; error?: string }>,
      ) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.ok && e.data.result) p.resolve(e.data.result);
        else p.reject(new Error(e.data.error ?? 'Simulation failed'));
      };
      this.worker.onerror = (e) => {
        for (const p of this.pending.values()) p.reject(new Error(e.message || 'Worker error'));
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    }
    return this.worker;
  }

  run(input: SimInput): Promise<SimResult> {
    const w = this.ensureWorker();
    if (!w) return Promise.resolve(runSimulation(input));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      w.postMessage({ id, input });
    });
  }

  cancel(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const p of this.pending.values()) p.reject(new SimulationCancelled());
    this.pending.clear();
  }

  get busy(): boolean {
    return this.pending.size > 0;
  }
}
