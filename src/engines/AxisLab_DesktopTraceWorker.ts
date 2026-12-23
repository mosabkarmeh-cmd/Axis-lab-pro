/**
 * AxisLab_DesktopTraceWorker.ts
 * Dedicated Web Worker executing AxisLab_DesktopTraceEngine completely off the UI thread.
 * Receives pixel buffer via Transferable ArrayBuffer for zero-copy responsiveness.
 */

import {
  DesktopTraceOptions,
  DesktopTraceResult,
  runDesktopTraceFromRgba,
} from './AxisLab_DesktopTraceEngine';

export interface DesktopTraceWorkerRequest {
  requestId: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  options: Partial<DesktopTraceOptions>;
}

export interface DesktopTraceWorkerResponse {
  requestId: number;
  ok: boolean;
  result?: DesktopTraceResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<DesktopTraceWorkerRequest>) => {
  const { requestId, width, height, buffer, options } = event.data;
  try {
    const rgba = new Uint8ClampedArray(buffer);
    const result = runDesktopTraceFromRgba(rgba, width, height, options);
    const response: DesktopTraceWorkerResponse = { requestId, ok: true, result };
    (self as unknown as Worker).postMessage(response);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'فشل تتبع الصورة داخل Web Worker';
    const response: DesktopTraceWorkerResponse = { requestId, ok: false, error: message };
    (self as unknown as Worker).postMessage(response);
  }
};
