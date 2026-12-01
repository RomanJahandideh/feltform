/// <reference lib="webworker" />
import { runSimulation, type SimInput } from '../lib/simulation/engine';

interface Req {
  id: number;
  input: SimInput;
}

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, input } = e.data;
  try {
    const result = runSimulation(input);
    (self as DedicatedWorkerGlobalScope).postMessage({ id, ok: true, result });
  } catch (err) {
    (self as DedicatedWorkerGlobalScope).postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Simulation failed',
    });
  }
};
