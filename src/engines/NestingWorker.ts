/**
 * ============================================================================
 * NestingWorker.ts (NestingWorker.js)
 * Multi-Threaded Genetic Algorithm & No-Fit Polygon (NFP) Nesting Worker
 * ============================================================================
 * Executes heavy geometric collision detection (NFP / Polygonal Skyline BLF)
 * and Genetic Evolution (Tournament Selection, OX1 Crossover, Adaptive Mutation)
 * inside isolated CPU Worker threads without blocking the UI Main Thread.
 *
 * STRICT SERIALIZATION RULE:
 * Receives only plain JSON/TypedArray DTOs (ID, width, height, polygon vertices,
 * shapeSignature) — never complex DOM/canvas adapter instances — preventing
 * DOM `DataCloneError`.
 * ============================================================================
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface SerializableNestPart {
  id: string;
  originalIndex: number;
  width: number;
  height: number;
  area: number;
  /** Normalized polygon vertices relative to part center (0,0), including finger joints */
  polygon: Point2D[];
  /** Geometric fingerprint for Heuristic Memory (aspect, vertex count, convexity) */
  signature: string;
  currentRotation: number;
  isTopper?: boolean;
  /** Optional empty interior closed cut hole polygons relative to part center (0,0) in mm */
  holes?: Point2D[][];
}

export interface Chromosome {
  /** Permutation of part indices [0 .. N-1] */
  sequence: number[];
  /** Allowed rotation angle per part index (0, 90, 180, 270) */
  rotations: number[];
  fitness?: number;
  evaluation?: WorkerNestEvaluation;
}

export interface PartPlacementDTO {
  id: string;
  originalIndex: number;
  sheetIndex: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  signature: string;
}

export interface WorkerNestEvaluation {
  fitness: number;
  sheetsUsed: number;
  placedCount: number;
  partsAreaMm2: number;
  boundingBoxWidthMm: number;
  boundingBoxHeightMm: number;
  utilizationPercent: number;
  compactEfficiencyPercent: number;
  totalContactPerimeterMm: number;
  gravityMomentNormalized?: number;
  compactFirstWeightModifier?: number;
  placements: PartPlacementDTO[];
  winningChromosome: {
    sequence: number[];
    rotations: number[];
  };
}

export interface PackedPartsTransferable {
  partCount: number;
  ids: string[];
  signatures: string[];
  /** Packed [originalIndex, width, height, area, currentRotation, isTopperFlag] per part (length = partCount * 6) */
  partScalars: Float32Array;
  /** Start vertex index in `polyCoords` (stride 2 floats) per part (length = partCount) */
  polyOffsets: Int32Array;
  /** Vertex count per outer polygon (length = partCount) */
  polyLengths: Int32Array;
  /** Flat interleaved [x0, y0, x1, y1, ...] for ALL outer polygons */
  polyCoords: Float32Array;
  /** Number of holes per part (length = partCount) */
  holeCounts: Int32Array;
  /** Start hole index in `holeVertOffsets`/`holeVertLengths` per part (length = partCount) */
  holeListOffsets: Int32Array;
  /** Start vertex index in `holeCoords` (stride 2 floats) per hole */
  holeVertOffsets: Int32Array;
  /** Vertex count per hole */
  holeVertLengths: Int32Array;
  /** Flat interleaved [x0, y0, x1, y1, ...] for ALL holes */
  holeCoords: Float32Array;
}

export interface NestingWorkerRequest {
  workerId: number;
  mode?: 'ISLAND_GA' | 'EVALUATE_BATCH';
  sessionKey?: string;
  batchId?: number;
  parts: SerializableNestPart[];
  /** Optional zero-copy Transferable Float32Array/Int32Array packed geometry payload */
  packedParts?: PackedPartsTransferable;
  sheetWidth: number;
  sheetHeight: number;
  partSpacing: number;
  sheetMargin: number;
  allowRotation90: boolean;
  allowRotation45?: boolean;
  prioritizeCompactness: boolean;
  /** 'compact-first' weight modifier (>= 1.0) favoring tighter part grouping before minimizing sheet area usage */
  compactFirstWeightModifier?: number;
  populationSize: number;
  generations: number;
  mutationRate: number;
  globalBestFitness?: number;
  coarseMode?: boolean;
  maxAllowedSheets?: number;
  seedChromosomes: Array<{ sequence: number[]; rotations: number[] }>;
}

export interface NestingWorkerBatchTask {
  batchId: number;
  generation: number;
  totalGenerations: number;
  sessionKey: string;
  parts: SerializableNestPart[];
  sheetWidth: number;
  sheetHeight: number;
  partSpacing: number;
  sheetMargin: number;
  allowRotation90: boolean;
  allowRotation45?: boolean;
  prioritizeCompactness: boolean;
  compactFirstWeightModifier: number;
  mutationRate: number;
  globalBestFitness?: number;
  coarseMode?: boolean;
  maxAllowedSheets?: number;
  chromosomes: Array<{ sequence: number[]; rotations: number[] }>;
}

export interface NestingWorkerBatchResult {
  workerId: number;
  batchId: number;
  generation: number;
  totalGenerations: number;
  evaluation: WorkerNestEvaluation | null;
  eliteChromosomes: Array<{
    sequence: number[];
    rotations: number[];
    fitness: number;
    evaluation?: WorkerNestEvaluation;
  }>;
  evaluationsCount: number;
  cacheHits: number;
  bestFitness: number;
  averageFitness: number;
  maxFitnessScore: number;
  averageFitnessScore: number;
  compactEfficiencyPercent: number;
  utilizationPercent: number;
}

/**
 * Self-contained Worker execution script so it can be spawned via Inline Blob URL
 * across all CPU cores in both Vite/Browser and Electron environments.
 */

interface PooledNestingWorker {
  id: number;
  worker: Worker;
  busy: boolean;
}

const warmWorkerPool: PooledNestingWorker[] = [];
let nextWorkerIdCounter = 0;

function spawnNestingWorker(): Worker {
  return new Worker(new URL('./nesting/nestingWorkerEntry.ts', import.meta.url), { type: 'module' });
}

/**
 * Packs polygon & hole coordinates into flat zero-copy Transferable TypedArrays
 * (`Float32Array` + `Int32Array`) so Web Workers receive geometry without JSON structured cloning.
 */
export function packPartsToTransferableBuffers(
  parts: SerializableNestPart[]
): { packed: PackedPartsTransferable; transferList: Transferable[] } {
  const partCount = parts.length;
  const ids = new Array<string>(partCount);
  const signatures = new Array<string>(partCount);
  const partScalars = new Float32Array(partCount * 6);
  const polyOffsets = new Int32Array(partCount);
  const polyLengths = new Int32Array(partCount);
  const holeCounts = new Int32Array(partCount);
  const holeListOffsets = new Int32Array(partCount);

  let totalPolyVerts = 0;
  let totalHoles = 0;
  let totalHoleVerts = 0;
  for (let i = 0; i < partCount; i++) {
    const p = parts[i];
    totalPolyVerts += p.polygon ? p.polygon.length : 0;
    if (p.holes && p.holes.length > 0) {
      totalHoles += p.holes.length;
      for (let h = 0; h < p.holes.length; h++) {
        totalHoleVerts += p.holes[h] ? p.holes[h].length : 0;
      }
    }
  }

  const polyCoords = new Float32Array(totalPolyVerts * 2);
  const holeVertOffsets = new Int32Array(totalHoles);
  const holeVertLengths = new Int32Array(totalHoles);
  const holeCoords = new Float32Array(totalHoleVerts * 2);

  let pVertCursor = 0;
  let holeCursor = 0;
  let hVertCursor = 0;

  for (let i = 0; i < partCount; i++) {
    const p = parts[i];
    ids[i] = p.id;
    signatures[i] = p.signature;
    const sBase = i * 6;
    partScalars[sBase] = p.originalIndex;
    partScalars[sBase + 1] = p.width;
    partScalars[sBase + 2] = p.height;
    partScalars[sBase + 3] = p.area;
    partScalars[sBase + 4] = p.currentRotation || 0;
    partScalars[sBase + 5] = p.isTopper ? 1 : 0;

    const poly = p.polygon || [];
    polyOffsets[i] = pVertCursor;
    polyLengths[i] = poly.length;
    for (let v = 0; v < poly.length; v++) {
      const fIdx = (pVertCursor + v) * 2;
      polyCoords[fIdx] = poly[v].x;
      polyCoords[fIdx + 1] = poly[v].y;
    }
    pVertCursor += poly.length;

    const holes = p.holes || [];
    holeCounts[i] = holes.length;
    holeListOffsets[i] = holeCursor;
    for (let h = 0; h < holes.length; h++) {
      const hp = holes[h] || [];
      holeVertOffsets[holeCursor] = hVertCursor;
      holeVertLengths[holeCursor] = hp.length;
      for (let v = 0; v < hp.length; v++) {
        const fIdx = (hVertCursor + v) * 2;
        holeCoords[fIdx] = hp[v].x;
        holeCoords[fIdx + 1] = hp[v].y;
      }
      hVertCursor += hp.length;
      holeCursor++;
    }
  }

  const packed: PackedPartsTransferable = {
    partCount,
    ids,
    signatures,
    partScalars,
    polyOffsets,
    polyLengths,
    polyCoords,
    holeCounts,
    holeListOffsets,
    holeVertOffsets,
    holeVertLengths,
    holeCoords,
  };

  const transferList: Transferable[] = [
    partScalars.buffer,
    polyOffsets.buffer,
    polyLengths.buffer,
    polyCoords.buffer,
    holeCounts.buffer,
    holeListOffsets.buffer,
    holeVertOffsets.buffer,
    holeVertLengths.buffer,
    holeCoords.buffer,
  ];
  return { packed, transferList };
}

/**
 * Rehydrates zero-copy Transferable `Float32Array` placement buffers returned by Web Workers
 * back into full `WorkerNestPlacement` records without structured cloning overhead.
 */
export function unpackPlacementsFromFloat32(
  buf: Float32Array,
  sourceParts: SerializableNestPart[]
): WorkerNestEvaluation['placements'] {
  const count = Math.floor(buf.length / 7);
  const partByOrig = new Map<number, SerializableNestPart>();
  for (let i = 0; i < sourceParts.length; i++) {
    partByOrig.set(sourceParts[i].originalIndex, sourceParts[i]);
  }
  const out: WorkerNestEvaluation['placements'] = new Array(count);
  for (let i = 0; i < count; i++) {
    const base = i * 7;
    const origIdx = Math.round(buf[base]);
    const refPart = partByOrig.get(origIdx) || sourceParts[i];
    out[i] = {
      id: refPart ? refPart.id : `part_${i}`,
      originalIndex: origIdx >= 0 ? origIdx : refPart ? refPart.originalIndex : i,
      sheetIndex: Math.round(buf[base + 1]),
      xMm: buf[base + 2],
      yMm: buf[base + 3],
      widthMm: buf[base + 4],
      heightMm: buf[base + 5],
      rotationDeg: Math.round(buf[base + 6]),
      signature: refPart ? refPart.signature : '',
    };
  }
  return out;
}

/**
 * Pre-warms idle Nesting Web Workers across available CPU cores in the background so that
 * "Auto Nest" starts with zero OS thread spawn latency across all islands.
 */
export function prewarmNestingWorkerPool(targetCount?: number): void {
  if (typeof Worker === 'undefined') return;
  try {
    const detectedCores =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency
        ? navigator.hardwareConcurrency
        : 4;
    const desired = targetCount ?? Math.max(2, Math.min(6, detectedCores));
    while (warmWorkerPool.length < desired) {
      const worker = spawnNestingWorker();
      warmWorkerPool.push({
        id: nextWorkerIdCounter++,
        worker,
        busy: false,
      });
    }
  } catch {
    // Ignore worker pre-warm errors in restricted environments
  }
}

if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
  const scheduleWarmup =
    typeof (window as any).requestIdleCallback === 'function'
      ? (cb: () => void) => (window as any).requestIdleCallback(cb, { timeout: 250 })
      : (cb: () => void) => window.setTimeout(cb, 120);
  scheduleWarmup(() => {
    prewarmNestingWorkerPool();
  });
}

/**
 * Acquires a warm Nesting Web Worker from the persistent multi-core pool (or spawns one if needed).
 * Eliminates ~80ms OS worker thread creation latency on subsequent runs while supporting instant abort termination.
 */
export function createNestingWorkerInstance(): {
  worker: Worker;
  workerId: number;
  revoke: (forceTerminate?: boolean) => void;
} {
  let pooled = warmWorkerPool.find((w) => !w.busy);
  if (!pooled) {
    const worker = spawnNestingWorker();
    pooled = { id: nextWorkerIdCounter++, worker, busy: true };
    warmWorkerPool.push(pooled);
  } else {
    pooled.busy = true;
  }

  const activeEntry = pooled;
  return {
    worker: activeEntry.worker,
    workerId: activeEntry.id,
    revoke: (forceTerminate = false) => {
      activeEntry.worker.onmessage = null;
      activeEntry.worker.onerror = null;
      if (forceTerminate) {
        try {
          activeEntry.worker.terminate();
        } catch {
          // Ignore terminate errors
        }
        const idx = warmWorkerPool.indexOf(activeEntry);
        if (idx !== -1) warmWorkerPool.splice(idx, 1);
      } else {
        activeEntry.busy = false;
      }
    },
  };
}

/**
 * High-Throughput Work-Stealing Web Worker Batch Pool (`NestingWorkerBatchPool`)
 * Distributes micro-batches of evolutionary NFP chromosomes across warm CPU Worker threads.
 * As soon as any worker completes a batch, it immediately pulls the next pending batch
 * from the shared queue, eliminating straggler bottlenecks and maximizing multi-core utilization.
 */
export class NestingWorkerBatchPool {
  private static sharedInstance: NestingWorkerBatchPool | null = null;

  public static getSharedPool(desiredWorkers?: number): NestingWorkerBatchPool {
    if (!this.sharedInstance) {
      this.sharedInstance = new NestingWorkerBatchPool(desiredWorkers);
    } else if (desiredWorkers && desiredWorkers > this.sharedInstance.getPoolSize()) {
      prewarmNestingWorkerPool(desiredWorkers);
    }
    return this.sharedInstance;
  }

  private readonly maxConcurrency: number;

  constructor(desiredWorkers?: number) {
    const detectedCores =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency
        ? navigator.hardwareConcurrency
        : 4;
    this.maxConcurrency = desiredWorkers ?? Math.max(2, Math.min(6, detectedCores));
    prewarmNestingWorkerPool(this.maxConcurrency);
  }

  public getPoolSize(limit?: number): number {
    return limit ? Math.max(1, Math.min(limit, this.maxConcurrency)) : this.maxConcurrency;
  }

  /**
   * Executes an array of chromosome batch tasks across the Web Worker pool using a
   * dynamic work-stealing queue.
   */
  public async executeBatchWave(
    tasks: NestingWorkerBatchTask[],
    onBatchCompleted?: (result: NestingWorkerBatchResult, completedCount: number, totalTasks: number) => void,
    abortSignal?: AbortSignal,
    maxWorkersLimit?: number
  ): Promise<NestingWorkerBatchResult[]> {
    if (tasks.length === 0) return [];
    if (abortSignal?.aborted) {
      throw new DOMException('Batch pool execution aborted', 'AbortError');
    }

    const activeWorkersCount = Math.min(tasks.length, this.getPoolSize(maxWorkersLimit));
    prewarmNestingWorkerPool(activeWorkersCount);

    const results: NestingWorkerBatchResult[] = new Array(tasks.length);
    let nextTaskIndex = 0;
    let completedCount = 0;
    const activeHandles: Array<{ revoke: (forceTerminate?: boolean) => void }> = [];

    const abortCleanup = () => {
      while (activeHandles.length > 0) {
        const h = activeHandles.pop();
        h?.revoke(true);
      }
    };
    abortSignal?.addEventListener('abort', abortCleanup, { once: true });

    try {
      const workerRunners = Array.from({ length: activeWorkersCount }, (_, slotIdx) => {
        return new Promise<void>((resolveRunner) => {
          const handle = createNestingWorkerInstance();
          activeHandles.push(handle);

          const runNextTask = () => {
            if (abortSignal?.aborted || nextTaskIndex >= tasks.length) {
              handle.revoke(false);
              resolveRunner();
              return;
            }

            const taskIdx = nextTaskIndex++;
            const task = tasks[taskIdx];

            handle.worker.onmessage = (e: MessageEvent) => {
              if (abortSignal?.aborted) {
                handle.revoke(true);
                resolveRunner();
                return;
              }
              const msg = e.data;
              if (!msg || msg.type !== 'BATCH_COMPLETE') return;

              const rawEval = (msg.evaluation as WorkerNestEvaluation) || null;
              if (rawEval && msg.packedPlacements instanceof Float32Array && msg.packedPlacements.length >= 7) {
                rawEval.placements = unpackPlacementsFromFloat32(msg.packedPlacements, task.parts);
              }

              const batchResult: NestingWorkerBatchResult = {
                workerId: slotIdx,
                batchId: task.batchId,
                generation: task.generation,
                totalGenerations: task.totalGenerations,
                evaluation: rawEval,
                eliteChromosomes: msg.eliteChromosomes || [],
                evaluationsCount: Number(msg.evaluationsCount) || task.chromosomes.length,
                cacheHits: Number(msg.cacheHits) || 0,
                bestFitness: Number(msg.bestFitness) || 0,
                averageFitness: Number(msg.averageFitness) || 0,
                maxFitnessScore: Number(msg.maxFitnessScore) || 0,
                averageFitnessScore: Number(msg.averageFitnessScore) || 0,
                compactEfficiencyPercent: Number(msg.compactEfficiencyPercent) || 0,
                utilizationPercent: Number(msg.utilizationPercent) || 0,
              };

              results[taskIdx] = batchResult;
              completedCount++;
              onBatchCompleted?.(batchResult, completedCount, tasks.length);

              // Immediately steal the next pending batch in the queue
              runNextTask();
            };

            handle.worker.onerror = () => {
              completedCount++;
              runNextTask();
            };

            let totalVerts = 0;
            if (task.parts.length < 2) {
              for (let pi = 0; pi < task.parts.length; pi++) {
                totalVerts += task.parts[pi].polygon?.length || 0;
              }
            }
            const useTransferable = task.parts.length >= 2 || totalVerts >= 128;
            const packedBundle = useTransferable ? packPartsToTransferableBuffers(task.parts) : null;

            const payload: NestingWorkerRequest = {
              workerId: slotIdx,
              mode: 'EVALUATE_BATCH',
              sessionKey: task.sessionKey,
              batchId: task.batchId,
              parts: packedBundle ? [] : task.parts,
              ...(packedBundle ? { packedParts: packedBundle.packed } : {}),
              sheetWidth: task.sheetWidth,
              sheetHeight: task.sheetHeight,
              partSpacing: task.partSpacing,
              sheetMargin: task.sheetMargin,
              allowRotation90: task.allowRotation90,
              allowRotation45: task.allowRotation45,
              prioritizeCompactness: task.prioritizeCompactness,
              compactFirstWeightModifier: task.compactFirstWeightModifier,
              populationSize: task.chromosomes.length,
              generations: task.generation,
              mutationRate: task.mutationRate,
              globalBestFitness: task.globalBestFitness,
              coarseMode: task.coarseMode,
              maxAllowedSheets: task.maxAllowedSheets,
              seedChromosomes: task.chromosomes,
            };

            if (packedBundle) {
              handle.worker.postMessage(payload, packedBundle.transferList);
            } else {
              handle.worker.postMessage(payload);
            }
          };

          runNextTask();
        });
      });

      await Promise.all(workerRunners);
      if (abortSignal?.aborted) {
        throw new DOMException('Batch pool execution aborted', 'AbortError');
      }
      return results.filter(Boolean);
    } finally {
      abortSignal?.removeEventListener('abort', abortCleanup);
    }
  }
}


