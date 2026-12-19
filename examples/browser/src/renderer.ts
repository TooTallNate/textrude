import type { LogEvent } from 'textrude';
import type {
  ExportFormat, ExportOptions, Model, RenderRequest, StampExportFormat, StampExportOptions, StampRequest, WorkerRequest, WorkerResponse,
} from './protocol';

export type RenderOutcome = { model: Model; logs: LogEvent[]; error?: undefined } | { error: string; logs: LogEvent[]; model?: undefined };

/**
 * The textrude worker. Renders are coalesced: while one is running, only the newest request
 * waits, and anything older is dropped.
 */
export class Renderer {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private nextId = 1;
  private busy = false;
  private pending: ({ type: 'render' } & RenderRequest) | ({ type: 'stamp' } & StampRequest) | null = null;
  private sentFonts = new Set<string>();
  private samples = new Map<number, (svg: string | null) => void>();
  private exports = new Map<number, { resolve: (data: Uint8Array | string) => void; reject: (err: Error) => void }>();

  /** Called with each finished render (only the newest request's). */
  onResult: (outcome: RenderOutcome) => void = () => {};
  /** Called when the worker starts or stops rendering. */
  onBusy: (busy: boolean) => void = () => {};

  constructor() {
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => this.receive(e.data);
    this.worker.onerror = (e) => {
      this.busy = false;
      this.onBusy(false);
      this.onResult({ error: e.message || 'the renderer crashed', logs: [] });
    };
  }

  /** Give the worker a font's data (once per key). */
  addFont(key: string, data: Uint8Array) {
    if (this.sentFonts.has(key)) return;
    this.sentFonts.add(key);
    this.send({ type: 'font', key, data });
  }

  previewFont(key: string, text: string, emoji: string | undefined, done: (svg: string | null) => void) {
    const id = this.nextId++;
    this.samples.set(id, done);
    this.send({ type: 'font-preview', id, key, text, emoji });
    return () => { this.samples.delete(id); };
  }

  render(req: RenderRequest) {
    this.pending = { type: 'render', ...req };
    this.flush();
  }

  /** Make a cookie stamp (coalesced like renders). */
  renderStamp(req: StampRequest) {
    this.pending = { type: 'stamp', ...req };
    this.flush();
  }

  export(format: ExportFormat, options: ExportOptions): Promise<Uint8Array | string> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.exports.set(id, { resolve, reject });
      this.send({ type: 'export', id, format, options });
    });
  }

  exportStamp(format: StampExportFormat, options: StampExportOptions): Promise<Uint8Array | string> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.exports.set(id, { resolve, reject });
      this.send({ type: 'stamp-export', id, format, options });
    });
  }

  dispose() {
    this.worker.terminate();
  }

  private send(msg: WorkerRequest) {
    this.worker.postMessage(msg);
  }

  private flush() {
    if (this.busy || !this.pending) return;
    const req = this.pending;
    this.pending = null;
    this.busy = true;
    this.onBusy(true);
    this.send({ ...req, id: this.nextId++ });
  }

  private receive(msg: WorkerResponse) {
    if (msg.type === 'font-preview') {
      this.samples.get(msg.id)?.(msg.svg);
      this.samples.delete(msg.id);
    } else if (msg.type === 'rendered' || msg.type === 'error') {
      this.busy = false;
      // A newer request is waiting, so this result is already stale.
      if (!this.pending) {
        this.onBusy(false);
        this.onResult(msg.type === 'rendered' ? { model: msg.model, logs: msg.logs } : { error: msg.message, logs: msg.logs });
      }
      this.flush();
    } else {
      const waiter = this.exports.get(msg.id);
      this.exports.delete(msg.id);
      if (msg.type === 'exported') waiter?.resolve(msg.data);
      else waiter?.reject(new Error(msg.message));
    }
  }
}
