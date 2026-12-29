import {
  executeWorkerJob,
  type WorkerJobRequest,
  type WorkerJobResponse,
} from './sim.worker';

export function getPoolConcurrency(): number {
  if (typeof navigator === 'undefined') return 1;
  const cores = navigator.hardwareConcurrency || 4;
  return Math.max(1, Math.min(8, cores >= 2 ? cores - 1 : 1));
}

interface WorkerSlot {
  worker: Worker;
  busy: boolean;
}

export class SimWorkerPool {
  private readonly size: number;
  private slots: WorkerSlot[] = [];
  private nextJobId = 1;

  constructor(size = getPoolConcurrency()) {
    this.size = Math.max(1, Math.min(8, size));
  }

  get concurrency(): number {
    return this.size;
  }

  private ensureWorkers(): WorkerSlot[] {
    if (typeof Worker === 'undefined') return [];
    if (this.slots.length === this.size) return this.slots;
    this.terminate();
    for (let i = 0; i < this.size; i++) {
      const worker = new Worker(new URL('./sim.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.slots.push({ worker, busy: false });
    }
    return this.slots;
  }

  terminate(): void {
    for (const slot of this.slots) {
      try {
        slot.worker.terminate();
      } catch {
        // Ignore termination errors
      }
    }
    this.slots = [];
  }

  async runJobs<TRes extends WorkerJobResponse>(
    jobs: WorkerJobRequest[],
    onProgress?: (completed: number, total: number) => void,
    signal?: AbortSignal
  ): Promise<TRes[]> {
    if (jobs.length === 0) return [];
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    // Synchronous fallback for environments without Web Worker (e.g. Node tests)
    if (typeof Worker === 'undefined') {
      const results: TRes[] = [];
      for (let i = 0; i < jobs.length; i++) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        results.push(executeWorkerJob(jobs[i]) as TRes);
        onProgress?.(i + 1, jobs.length);
      }
      return results;
    }

    const slots = this.ensureWorkers();
    const results: TRes[] = new Array(jobs.length);
    let nextIndex = 0;
    let completed = 0;
    let aborted = false;
    let settled = false;

    return new Promise<TRes[]>((resolve, reject) => {
      const activeCleanups = new Set<() => void>();

      const cleanupAll = () => {
        signal?.removeEventListener('abort', onAbort);
        for (const fn of activeCleanups) fn();
        activeCleanups.clear();
      };

      const onAbort = () => {
        if (settled) return;
        aborted = true;
        settled = true;
        cleanupAll();
        this.terminate();
        reject(new DOMException('Aborted', 'AbortError'));
      };

      signal?.addEventListener('abort', onAbort, { once: true });

      const dispatch = (slot: WorkerSlot) => {
        if (aborted || settled) return;
        if (nextIndex >= jobs.length) return;
        const jobIdx = nextIndex++;
        const jobId = this.nextJobId++;
        slot.busy = true;

        const detach = () => {
          slot.worker.removeEventListener('message', handleMessage);
          slot.worker.removeEventListener('error', handleError);
          slot.busy = false;
          activeCleanups.delete(detach);
        };

        const handleMessage = (
          e: MessageEvent<{
            jobId: number;
            ok: boolean;
            result?: TRes;
            error?: string;
          }>
        ) => {
          if (e.data.jobId !== jobId) return;
          detach();

          if (aborted || settled) return;

          if (!e.data.ok || !e.data.result) {
            settled = true;
            cleanupAll();
            this.terminate();
            reject(new Error(e.data.error ?? 'Erreur dans le Web Worker'));
            return;
          }

          results[jobIdx] = e.data.result;
          completed++;
          onProgress?.(completed, jobs.length);

          if (completed >= jobs.length) {
            settled = true;
            cleanupAll();
            resolve(results);
          } else {
            dispatch(slot);
          }
        };

        const handleError = (err: ErrorEvent) => {
          detach();
          if (aborted || settled) return;
          settled = true;
          cleanupAll();
          this.terminate();
          reject(new Error(err.message || 'Crash du Web Worker'));
        };

        activeCleanups.add(detach);
        slot.worker.addEventListener('message', handleMessage);
        slot.worker.addEventListener('error', handleError);
        slot.worker.postMessage({ jobId, payload: jobs[jobIdx] });
      };

      for (const slot of slots) {
        if (nextIndex < jobs.length) {
          dispatch(slot);
        }
      }
    });
  }
}

let singletonPool: SimWorkerPool | null = null;

export function getSimWorkerPool(): SimWorkerPool {
  if (!singletonPool) {
    singletonPool = new SimWorkerPool();
  }
  return singletonPool;
}
