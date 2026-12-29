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
 * shapeSignature) — never complex `fabric.Object` instances — preventing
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
export const NESTING_WORKER_SOURCE = `
"use strict";

/**
 * Rotates a 2D polygon around (0,0) by angleDeg (0, 90, 180, 270), computes its AABB,
 * and precomputes flat Float32Array edge bounding boxes for half-RAM, zero-GC collision checks.
 */
let _rotScratchXY = new Float32Array(256);

function rotateAndNormalizePolygon(poly, angleDeg, spacingInflation, rawHoles) {
  const rad = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  // Remove duplicate closing point if present
  let cleanLen = poly.length;
  if (
    cleanLen > 3 &&
    Math.hypot(poly[0].x - poly[cleanLen - 1].x, poly[0].y - poly[cleanLen - 1].y) < 1e-3
  ) {
    cleanLen--;
  }

  const neededXY = cleanLen * 2;
  if (_rotScratchXY.length < neededXY) {
    _rotScratchXY = new Float32Array(Math.max(neededXY, _rotScratchXY.length * 2));
  }
  const rotXY = _rotScratchXY;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < cleanLen; i++) {
    const p = poly[i];
    const rx = p.x * cosA - p.y * sinA;
    const ry = p.x * sinA + p.y * cosA;
    rotXY[i * 2] = rx;
    rotXY[i * 2 + 1] = ry;
    if (rx < minX) minX = rx;
    if (ry < minY) minY = ry;
    if (rx > maxX) maxX = rx;
    if (ry > maxY) maxY = ry;
  }

  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;

  // Compute global polygon winding sign so outward normals never flip inward on non-convex shapes
  let signedArea2 = 0;
  for (let i = 0; i < cleanLen; i++) {
    const i2 = i * 2;
    const n2 = ((i + 1) % cleanLen) * 2;
    signedArea2 += rotXY[i2] * rotXY[n2 + 1] - rotXY[n2] * rotXY[i2 + 1];
  }
  const windingSign = signedArea2 >= 0 ? 1 : -1;

  // Enforce user-configured pairwise safety clearance (default 5.0 mm, configurable >= 0.5 mm)
  const effectiveGap = Math.max(0.5, Number(spacingInflation) || 5.0);
  const halfGap = effectiveGap * 0.5;
  const pad = halfGap + Math.min(0.15, halfGap * 0.10);
  const out = new Array(cleanLen);
  const rawVertices = new Array(cleanLen);

  for (let i = 0; i < cleanLen; i++) {
    const p2 = ((i - 1 + cleanLen) % cleanLen) * 2;
    const c2 = i * 2;
    const n2 = ((i + 1) % cleanLen) * 2;

    const prevX = rotXY[p2], prevY = rotXY[p2 + 1];
    const currX = rotXY[c2], currY = rotXY[c2 + 1];
    const nextX = rotXY[n2], nextY = rotXY[n2 + 1];

    const e1x = currX - prevX;
    const e1y = currY - prevY;
    const l1 = Math.hypot(e1x, e1y) || 1;
    const e2x = nextX - currX;
    const e2y = nextY - currY;
    const l2 = Math.hypot(e2x, e2y) || 1;

    const n1x = (windingSign * e1y) / l1;
    const n1y = (-windingSign * e1x) / l1;
    const n2x = (windingSign * e2y) / l2;
    const n2y = (-windingSign * e2x) / l2;

    let bnx = n1x + n2x;
    let bny = n1y + n2y;
    const bLen = Math.hypot(bnx, bny);
    if (bLen > 1e-3) {
      bnx /= bLen;
      bny /= bLen;
    } else {
      const rdx = currX - cx, rdy = currY - cy;
      const rLen = Math.hypot(rdx, rdy) || 1;
      bnx = rdx / rLen;
      bny = rdy / rLen;
    }

    const crossTurn = (e1x * e2y - e1y * e2x) * windingSign;
    let miterScale = 1.0;
    if (crossTurn > 1e-4) {
      const dotNormals = Math.max(-0.85, Math.min(1, n1x * n2x + n1y * n2y));
      const halfCos = Math.sqrt(Math.max(0.18, (1 + dotNormals) * 0.5));
      miterScale = Math.min(1.25, 1 / halfCos);
    }

    const vx = currX - minX;
    const vy = currY - minY;
    rawVertices[i] = {
      x: vx + halfGap,
      y: vy + halfGap
    };
    const effPad = pad * miterScale;
    out[i] = {
      x: Math.min(w + effectiveGap, Math.max(0, vx + bnx * effPad + halfGap)),
      y: Math.min(h + effectiveGap, Math.max(0, vy + bny * effPad + halfGap))
    };
  }

  // Strictly verify true axis-aligned rectangle (a 45°-rotated square or trapezoid is NOT axis-aligned!)
  let isTrueAxisAlignedRect = cleanLen === 4;
  if (isTrueAxisAlignedRect) {
    for (let i = 0; i < 4; i++) {
      const a2 = i * 2;
      const b2 = ((i + 1) % 4) * 2;
      const dx = Math.abs(rotXY[b2] - rotXY[a2]);
      const dy = Math.abs(rotXY[b2 + 1] - rotXY[a2 + 1]);
      if (dx > 0.05 && dy > 0.05) {
        isTrueAxisAlignedRect = false;
        break;
      }
    }
  }

  // Precompute local edge coordinates & AABBs into flat Float32Arrays (50% less RAM, fast L1 cache access)
  const edgeBounds = new Float32Array(cleanLen * 8);
  const rawEdgeBounds = new Float32Array(cleanLen * 8);
  const infXY = new Float32Array(cleanLen * 2);
  const rawXY = new Float32Array(cleanLen * 2);
  for (let i = 0; i < cleanLen; i++) {
    const inext = (i + 1) % cleanLen;
    const a1 = out[i], a2 = out[inext];
    const base = i * 8;
    infXY[i * 2] = a1.x;
    infXY[i * 2 + 1] = a1.y;
    edgeBounds[base] = a1.x;
    edgeBounds[base + 1] = a1.y;
    edgeBounds[base + 2] = a2.x;
    edgeBounds[base + 3] = a2.y;
    edgeBounds[base + 4] = a1.x < a2.x ? a1.x : a2.x;
    edgeBounds[base + 5] = a1.x > a2.x ? a1.x : a2.x;
    edgeBounds[base + 6] = a1.y < a2.y ? a1.y : a2.y;
    edgeBounds[base + 7] = a1.y > a2.y ? a1.y : a2.y;

    const r1 = rawVertices[i], r2 = rawVertices[inext];
    rawXY[i * 2] = r1.x;
    rawXY[i * 2 + 1] = r1.y;
    rawEdgeBounds[base] = r1.x;
    rawEdgeBounds[base + 1] = r1.y;
    rawEdgeBounds[base + 2] = r2.x;
    rawEdgeBounds[base + 3] = r2.y;
    rawEdgeBounds[base + 4] = r1.x < r2.x ? r1.x : r2.x;
    rawEdgeBounds[base + 5] = r1.x > r2.x ? r1.x : r2.x;
    rawEdgeBounds[base + 6] = r1.y < r2.y ? r1.y : r2.y;
    rawEdgeBounds[base + 7] = r1.y > r2.y ? r1.y : r2.y;
  }

  // Compute true fill ratio (polyArea / bboxArea) so triangles/wedges/toppers get 180° pairing & diagonal edge-mating!
  const polyAreaRaw = Math.abs(signedArea2) * 0.5;
  const fillRatio = polyAreaRaw / Math.max(1, w * h);

  // Rotate any genuine empty interior hole polygons into the exact same normalized local frame as rawVertices
  const normHoles = [];
  if (rawHoles && rawHoles.length > 0) {
    for (let hIdx = 0; hIdx < rawHoles.length; hIdx++) {
      const hp = rawHoles[hIdx];
      if (!hp || hp.length < 3) continue;
      let hMinX = Infinity, hMinY = Infinity, hMaxX = -Infinity, hMaxY = -Infinity;
      const rhp = new Array(hp.length);
      for (let k = 0; k < hp.length; k++) {
        const hx = hp[k].x * cosA - hp[k].y * sinA - minX + halfGap;
        const hy = hp[k].x * sinA + hp[k].y * cosA - minY + halfGap;
        rhp[k] = { x: hx, y: hy };
        if (hx < hMinX) hMinX = hx;
        if (hy < hMinY) hMinY = hy;
        if (hx > hMaxX) hMaxX = hx;
        if (hy > hMaxY) hMaxY = hy;
      }
      if (hMaxX - hMinX >= 22 && hMaxY - hMinY >= 22) {
        normHoles.push({ poly: rhp, minX: hMinX, minY: hMinY, maxX: hMaxX, maxY: hMaxY });
      }
    }
  }

  // Compute bounding circle radii around shared AABB center for O(1) exact collision reject
  const bcx = (w + effectiveGap) * 0.5;
  const bcy = (h + effectiveGap) * 0.5;
  let maxRawRSq = 0;
  let maxInfRSq = 0;
  for (let i = 0; i < cleanLen; i++) {
    const rdx = rawXY[i * 2] - bcx;
    const rdy = rawXY[i * 2 + 1] - bcy;
    const rrsq = rdx * rdx + rdy * rdy;
    if (rrsq > maxRawRSq) maxRawRSq = rrsq;
    const idx2 = infXY[i * 2] - bcx;
    const idy2 = infXY[i * 2 + 1] - bcy;
    const irsq = idx2 * idx2 + idy2 * idy2;
    if (irsq > maxInfRSq) maxInfRSq = irsq;
  }
  const boundR = Math.max(Math.sqrt(maxRawRSq) + halfGap, Math.sqrt(maxInfRSq));

  return {
    vertices: out,
    rawVertices,
    infXY,
    rawXY,
    edgeBounds,
    rawEdgeBounds,
    boundR,
    isAxisAlignedRect: isTrueAxisAlignedRect,
    fillRatio,
    holes: normHoles,
    effectiveGap,
    halfGap,
    minClearanceSq: (effectiveGap - 0.05) * (effectiveGap - 0.05),
    width: w + effectiveGap,
    height: h + effectiveGap,
    rawWidth: w,
    rawHeight: h,
    originOffsetX: -minX + halfGap,
    originOffsetY: -minY + halfGap,
    rotMinX: minX,
    rotMaxX: maxX,
    rotMinY: minY,
    rotMaxY: maxY
  };
}

/**
 * Checks whether a candidate part placed at (candX, candY) sits strictly inside a placed parent's
 * empty interior cutout hole polygon with full laser safety clearance from every hole edge.
 */
function fitsStrictlyInsideHole(holeWorld, candX, candY, candGeom) {
  const gap = candGeom.effectiveGap || 5.0;
  const holeGap = gap >= 2 ? gap + 1.0 : gap + 0.5;
  const gapSq = (holeGap - 0.05) * (holeGap - 0.05);
  const raw = candGeom.rawVertices;
  if (!raw || raw.length < 3) return false;
  if (
    candX < holeWorld.minX + holeGap * 0.5 ||
    candY < holeWorld.minY + holeGap * 0.5 ||
    candX + candGeom.width > holeWorld.maxX - holeGap * 0.5 ||
    candY + candGeom.height > holeWorld.maxY - holeGap * 0.5
  ) {
    return false;
  }
  const hPoly = holeWorld.poly;
  const hLen = hPoly.length;
  // Every candidate raw vertex must lie inside the hole AND stay >= holeGap from every hole boundary edge
  for (let i = 0; i < raw.length; i++) {
    const px = raw[i].x + candX;
    const py = raw[i].y + candY;
    if (!pointInPolygonOffset(px, py, hPoly, 0, 0)) return false;
    for (let e = 0; e < hLen; e++) {
      const a = hPoly[e];
      const b = hPoly[(e + 1) % hLen];
      if (pointToSegmentDistSq(px, py, a.x, a.y, b.x, b.y) < gapSq) return false;
    }
  }
  // Every hole vertex must stay >= holeGap from every candidate raw edge, and no edges may cross (handles concave crescents!)
  const rLen = raw.length;
  for (let e = 0; e < hLen; e++) {
    const a = hPoly[e];
    const b = hPoly[(e + 1) % hLen];
    const hMinX = a.x < b.x ? a.x : b.x;
    const hMaxX = a.x > b.x ? a.x : b.x;
    const hMinY = a.y < b.y ? a.y : b.y;
    const hMaxY = a.y > b.y ? a.y : b.y;
    for (let i = 0; i < rLen; i++) {
      const r1 = raw[i];
      const r2 = raw[(i + 1) % rLen];
      const rx1 = r1.x + candX;
      const ry1 = r1.y + candY;
      const rx2 = r2.x + candX;
      const ry2 = r2.y + candY;
      if (pointToSegmentDistSq(a.x, a.y, rx1, ry1, rx2, ry2) < gapSq) return false;
      const rMinX = rx1 < rx2 ? rx1 : rx2;
      const rMaxX = rx1 > rx2 ? rx1 : rx2;
      if (rMaxX < hMinX || rMinX > hMaxX) continue;
      const rMinY = ry1 < ry2 ? ry1 : ry2;
      const rMaxY = ry1 > ry2 ? ry1 : ry2;
      if (rMaxY < hMinY || rMinY > hMaxY) continue;
      if (segmentsIntersectCoords(rx1, ry1, rx2, ry2, a.x, a.y, b.x, b.y)) return false;
    }
  }
  return true;
}

function segmentsIntersectCoords(ax, ay, bx, by, cx, cy, dx, dy) {
  const ccw1 = (dy - ay) * (cx - ax) > (cy - ay) * (dx - ax);
  const ccw2 = (dy - by) * (cx - bx) > (cy - by) * (dx - bx);
  if (ccw1 === ccw2) return false;
  const ccw3 = (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
  const ccw4 = (dy - ay) * (bx - ax) > (by - ay) * (dx - ax);
  return ccw3 !== ccw4;
}

function pointToSegmentDistSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-8) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

/**
 * Ray-casting Point-in-Polygon test (supports optional offset ox, oy for poly)
 */
function pointInPolygonOffset(px, py, poly, ox, oy) {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x + ox, yi = poly[i].y + oy;
    const xj = poly[j].x + ox, yj = poly[j].y + oy;
    const intersect = ((yi > py) !== (yj > py)) &&
      (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Zero-Allocation Exact Polygonal Collision & Euclidean Safety Clearance Check
 * Accelerated with O(1) uninflated AABB Euclidean gap reject, O(1) exact rectangle short-circuit,
 * and precomputed Float64Array per-edge bounding-box pruning.
 */
function pointInFlatPolyOffset(px, py, xy, ox, oy) {
  const n = xy.length >> 1;
  let inside = false;
  const lx = px - ox;
  const ly = py - oy;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = xy[i * 2], yi = xy[i * 2 + 1];
    const xj = xy[j * 2], yj = xy[j * 2 + 1];
    if (((yi > ly) !== (yj > ly)) && (lx < ((xj - xi) * (ly - yi)) / (yj - yi + 1e-12) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function hitAnyInList(list, listLen, x, y, w, h, geom, oracle) {
  if (oracle) {
    const iFoot = oracle.iFoot;
    if (iFoot && x >= 0 && y >= 0) {
      const igx = (x * oracle.invICell) | 0;
      const igy = (y * oracle.invICell) | 0;
      if (igx + iFoot.rw <= oracle.iGw && igy + iFoot.rh <= oracle.iGh &&
          bitmaskCollides(oracle.iGrid, oracle.iWpr, iFoot, igx, igy)) {
        return true;
      }
    }
    const oFoot = oracle.oFoot;
    if (oFoot && x >= 0 && y >= 0) {
      const ogx = (x * oracle.invOCell) | 0;
      const ogy = (y * oracle.invOCell) | 0;
      if (ogx + oFoot.rw <= oracle.oGw && ogy + oFoot.rh <= oracle.oGh &&
          !bitmaskCollides(oracle.oGrid, oracle.oWpr, oFoot, ogx, ogy)) {
        return false;
      }
    }
  }
  const eps = 1e-4;
  const x2 = x + w - eps;
  const y2 = y + h - eps;
  const x1 = x + eps;
  const y1 = y + eps;
  for (let p = 0; p < listLen; p++) {
    const pl = list[p];
    if (x2 <= pl.x || pl.x + pl.w <= x1 || y2 <= pl.y || pl.y + pl.h <= y1) continue;
    if (polygonsCollide(pl, x, y, w, h, geom)) return true;
  }
  return false;
}

/**
 * Exact AABB-jump gravity slider (left / up / diagonal):
 * Jumps instantly across empty corridors before fine-stepping only against
 * nearby blocking polygons. 100% mathematically equivalent to stepping across
 * empty space with zero overlap risk.
 */
function fastSlideToGravity(list, x, y, w, h, geom, steps, nearBuf, nearSubBuf, oracle) {
  const eps = 1e-4;
  let nLen = 0;
  for (let i = 0; i < list.length; i++) {
    const pl = list[i];
    if (pl.x < x + w - eps && pl.y < y + h - eps) {
      nearBuf[nLen++] = pl;
    }
  }
  if (nLen === 0) {
    return [0, 0];
  }

  let cx = x;
  let cy = y;

  // Exact diagonal AABB jump toward (0,0) across completely empty space
  let maxD = cx < cy ? cx : cy;
  if (maxD > 0.5) {
    for (let i = 0; i < nLen; i++) {
      const pl = nearBuf[i];
      const dx = cx - (pl.x + pl.w);
      const dy = cy - (pl.y + pl.h);
      const d = dx > dy ? dx : dy;
      if (d <= eps) {
        // Already overlaps or touches pl's AABB (possible for concave shapes): do not jump!
        maxD = 0;
        break;
      }
      if (cy + h - d > pl.y + eps && cx + w - d > pl.x + eps && d < maxD) {
        maxD = d;
      }
    }
    if (maxD > 0.5) {
      cx -= maxD;
      cy -= maxD;
    }
  }

  // Exact left AABB jump across completely empty space (abort if ANY neighbor AABB already overlaps!)
  if (cx > 0.5) {
    let stopX = 0;
    let canJumpX = true;
    for (let i = 0; i < nLen; i++) {
      const pl = nearBuf[i];
      if (pl.y < cy + h - eps && pl.y + pl.h > cy + eps) {
        const right = pl.x + pl.w;
        if (pl.x < cx + w - eps && right > cx + eps) {
          canJumpX = false;
          break;
        }
        if (right <= cx + eps && right > stopX) stopX = right;
      }
    }
    if (canJumpX && stopX < cx - 0.5) cx = stopX;
  }

  // Exact up AABB jump across completely empty space (abort if ANY neighbor AABB already overlaps!)
  if (cy > 0.5) {
    let stopY = 0;
    let canJumpY = true;
    for (let i = 0; i < nLen; i++) {
      const pl = nearBuf[i];
      if (pl.x < cx + w - eps && pl.x + pl.w > cx + eps) {
        const bot = pl.y + pl.h;
        if (pl.y < cy + h - eps && bot > cy + eps) {
          canJumpY = false;
          break;
        }
        if (bot <= cy + eps && bot > stopY) stopY = bot;
      }
    }
    if (canJumpY && stopY < cy - 0.5) cy = stopY;
  }

  // Filter strictly to items still inside [0..cx+w, 0..cy+h] for fine polygon stepping
  let fLen = 0;
  for (let i = 0; i < nLen; i++) {
    const pl = nearBuf[i];
    if (pl.x < cx + w - eps && pl.y < cy + h - eps) {
      nearBuf[fLen++] = pl;
    }
  }
  if (fLen === 0) return [0, 0];

  for (let ts = 0; ts < steps.length; ts++) {
    const st = steps[ts];
    // Diagonal step against filtered fLen (+ O(1) bitmask oracle)
    while (cx - st >= 0 && cy - st >= 0) {
      const tx = cx - st;
      const ty = cy - st;
      if (hitAnyInList(nearBuf, fLen, tx, ty, w, h, geom, oracle)) break;
      cx = tx;
      cy = ty;
    }
    // Corridor filter for horizontal (-x) slide
    let xLen = 0;
    for (let i = 0; i < fLen; i++) {
      const pl = nearBuf[i];
      if (pl.x < cx + w - eps && pl.y < cy + h - eps && pl.y + pl.h > cy + eps) {
        nearSubBuf[xLen++] = pl;
      }
    }
    if (xLen === 0) {
      cx = 0;
    } else {
      while (cx - st >= 0) {
        const tx = cx - st;
        if (hitAnyInList(nearSubBuf, xLen, tx, cy, w, h, geom, oracle)) break;
        cx = tx;
      }
    }
    // Corridor filter for vertical (-y) slide
    let yLen = 0;
    for (let i = 0; i < fLen; i++) {
      const pl = nearBuf[i];
      if (pl.y < cy + h - eps && pl.x < cx + w - eps && pl.x + pl.w > cx + eps) {
        nearSubBuf[yLen++] = pl;
      }
    }
    if (yLen === 0) {
      cy = 0;
    } else {
      while (cy - st >= 0) {
        const ty = cy - st;
        if (hitAnyInList(nearSubBuf, yLen, cx, ty, w, h, geom, oracle)) break;
        cy = ty;
      }
    }
  }

  return [cx, cy];
}

function polygonsCollide(placedItem, candX, candY, candW, candH, candGeom) {
  const eps = 1e-4;
  if (
    candX + candW <= placedItem.x + eps ||
    placedItem.x + placedItem.w <= candX + eps ||
    candY + candH <= placedItem.y + eps ||
    placedItem.y + placedItem.h <= candY + eps
  ) {
    return false;
  }

  const halfGap = candGeom.halfGap || 2.5;
  const minClearSq = candGeom.minClearanceSq || 24.5;
  const clrRadius = (candGeom.effectiveGap || 5.0) - 0.04;

  // Fast-Reject #1: O(1) Euclidean distance between raw uninflated AABBs
  const rawAx1 = placedItem.x + halfGap;
  const rawAx2 = placedItem.x + placedItem.w - halfGap;
  const rawAy1 = placedItem.y + halfGap;
  const rawAy2 = placedItem.y + placedItem.h - halfGap;
  const rawBx1 = candX + halfGap;
  const rawBx2 = candX + candW - halfGap;
  const rawBy1 = candY + halfGap;
  const rawBy2 = candY + candH - halfGap;
  const gapX = rawBx1 > rawAx2 ? rawBx1 - rawAx2 : rawAx1 > rawBx2 ? rawAx1 - rawBx2 : 0;
  const gapY = rawBy1 > rawAy2 ? rawBy1 - rawAy2 : rawAy1 > rawBy2 ? rawAy1 - rawBy2 : 0;
  if (gapX * gapX + gapY * gapY >= minClearSq) {
    return false;
  }

  // Fast-Path #2: If both shapes are 4-vertex rectangles, AABB + Euclidean gap check is already exact!
  if (placedItem.isAxisAlignedRect && candGeom.isAxisAlignedRect) {
    return true;
  }

  // Fast-Reject #3: O(1) bounding-circle reject (kills corner-only AABB overlaps on stars, circles, arches, frames)
  const bRA = placedItem.geom ? placedItem.geom.boundR : 0;
  const bRB = candGeom.boundR || 0;
  if (bRA > 0 && bRB > 0) {
    const cdx = (candX + candW * 0.5) - (placedItem.x + placedItem.w * 0.5);
    const cdy = (candY + candH * 0.5) - (placedItem.y + placedItem.h * 0.5);
    const sumR = bRA + bRB;
    if (cdx * cdx + cdy * cdy >= sumR * sumR) {
      return false;
    }
  }

  // Fast-Accept #4: O(1) exact inscribed solid coreRect overlap (100% guaranteed collision in 4 comparisons!)
  const cA = placedItem.geom ? placedItem.geom.coreRect : null;
  const cB = candGeom.coreRect;
  if (cA && cB) {
    if (
      placedItem.x + cA.x1 < candX + cB.x2 &&
      placedItem.x + cA.x2 > candX + cB.x1 &&
      placedItem.y + cA.y1 < candY + cB.y2 &&
      placedItem.y + cA.y2 > candY + cB.y1
    ) {
      return true;
    }
  }

  const polyA = placedItem.worldPoly;
  const candPoly = candGeom.vertices || candGeom;
  const nA = polyA.length;
  const nB = candPoly.length;
  if (nA < 3 || nB < 3) return true;

  const ovMinX = candX > placedItem.x ? candX : placedItem.x;
  const ovMaxX = candX + candW < placedItem.x + placedItem.w ? candX + candW : placedItem.x + placedItem.w;
  const ovMinY = candY > placedItem.y ? candY : placedItem.y;
  const ovMaxY = candY + candH < placedItem.y + placedItem.h ? candY + candH : placedItem.y + placedItem.h;

  // 1. Exact inflated edge-edge intersection check using precomputed Float64Array edge bounds
  const ebA = placedItem.edgeBounds;
  const ebB = candGeom.edgeBounds;
  if (ebA && ebB) {
    const px = placedItem.x, py = placedItem.y;
    for (let i = 0; i < nA; i++) {
      const bA = i * 8;
      const aMinX = ebA[bA + 4] + px;
      const aMaxX = ebA[bA + 5] + px;
      if (aMaxX < ovMinX || aMinX > ovMaxX) continue;
      const aMinY = ebA[bA + 6] + py;
      const aMaxY = ebA[bA + 7] + py;
      if (aMaxY < ovMinY || aMinY > ovMaxY) continue;

      const a1x = ebA[bA] + px, a1y = ebA[bA + 1] + py;
      const a2x = ebA[bA + 2] + px, a2y = ebA[bA + 3] + py;

      for (let j = 0; j < nB; j++) {
        const bB = j * 8;
        const bMinX = ebB[bB + 4] + candX;
        const bMaxX = ebB[bB + 5] + candX;
        if (bMaxX < aMinX || bMinX > aMaxX) continue;
        const bMinY = ebB[bB + 6] + candY;
        const bMaxY = ebB[bB + 7] + candY;
        if (bMaxY < aMinY || bMinY > aMaxY) continue;

        const c1x = ebB[bB] + candX, c1y = ebB[bB + 1] + candY;
        const c2x = ebB[bB + 2] + candX, c2y = ebB[bB + 3] + candY;
        if (
          (((c2y - a1y) * (c1x - a1x) > (c1y - a1y) * (c2x - a1x)) !== ((c2y - a2y) * (c1x - a2x) > (c1y - a2y) * (c2x - a2x))) &&
          (((c1y - a1y) * (a2x - a1x) > (a2y - a1y) * (c1x - a1x)) !== ((c2y - a1y) * (a2x - a1x) > (a2y - a1y) * (c2x - a1x)))
        ) {
          return true;
        }
      }
    }
  } else {
    for (let i = 0; i < nA; i++) {
      const a1 = polyA[i];
      const a2 = polyA[(i + 1) % nA];
      const a1x = a1.x, a1y = a1.y;
      const a2x = a2.x, a2y = a2.y;
      const aMinX = a1x < a2x ? a1x : a2x;
      const aMaxX = a1x > a2x ? a1x : a2x;
      if (aMaxX < ovMinX || aMinX > ovMaxX) continue;
      const aMinY = a1y < a2y ? a1y : a2y;
      const aMaxY = a1y > a2y ? a1y : a2y;
      if (aMaxY < ovMinY || aMinY > ovMaxY) continue;

      for (let j = 0; j < nB; j++) {
        const b1 = candPoly[j];
        const b2 = candPoly[(j + 1) % nB];
        const b1x = b1.x + candX, b1y = b1.y + candY;
        const b2x = b2.x + candX, b2y = b2.y + candY;
        if ((b1x < aMinX && b2x < aMinX) || (b1x > aMaxX && b2x > aMaxX)) continue;
        if ((b1y < aMinY && b2y < aMinY) || (b1y > aMaxY && b2y > aMaxY)) continue;
        if (segmentsIntersectCoords(a1x, a1y, a2x, a2y, b1x, b1y, b2x, b2y)) {
          return true;
        }
      }
    }
  }

  // 2. Exact Raw-Edge vs Raw-Edge Intersection + Euclidean Minkowski capsule clearance check
  const rawA = placedItem.rawWorldPoly;
  const rawB = candGeom.rawVertices;
  const rebA = placedItem.rawEdgeBounds;
  const rebB = candGeom.rawEdgeBounds;
  const rXYA = placedItem.geom ? placedItem.geom.rawXY : null;
  const rXYB = candGeom.rawXY || null;
  if (rawA && rawB && rebA && rebB) {
    const rNA = rawA.length;
    const rNB = rawB.length;
    const px = placedItem.x, py = placedItem.y;

    // 2a. Exact raw edge-edge intersection (catches crossing long edges even when endpoints are far apart)
    for (let i = 0; i < rNA; i++) {
      const bA = i * 8;
      const aMinX = rebA[bA + 4] + px;
      const aMaxX = rebA[bA + 5] + px;
      if (aMaxX < rawBx1 || aMinX > rawBx2) continue;
      const aMinY = rebA[bA + 6] + py;
      const aMaxY = rebA[bA + 7] + py;
      if (aMaxY < rawBy1 || aMinY > rawBy2) continue;
      const a1x = rebA[bA] + px, a1y = rebA[bA + 1] + py;
      const a2x = rebA[bA + 2] + px, a2y = rebA[bA + 3] + py;
      for (let j = 0; j < rNB; j++) {
        const bB = j * 8;
        const bMinX = rebB[bB + 4] + candX;
        const bMaxX = rebB[bB + 5] + candX;
        if (bMaxX < aMinX || bMinX > aMaxX) continue;
        const bMinY = rebB[bB + 6] + candY;
        const bMaxY = rebB[bB + 7] + candY;
        if (bMaxY < aMinY || bMinY > aMaxY) continue;
        const c1x = rebB[bB] + candX, c1y = rebB[bB + 1] + candY;
        const c2x = rebB[bB + 2] + candX, c2y = rebB[bB + 3] + candY;
        if (
          (((c2y - a1y) * (c1x - a1x) > (c1y - a1y) * (c2x - a1x)) !== ((c2y - a2y) * (c1x - a2x) > (c1y - a2y) * (c2x - a2x))) &&
          (((c1y - a1y) * (a2x - a1x) > (a2y - a1y) * (c1x - a1x)) !== ((c2y - a1y) * (a2x - a1x) > (a2y - a1y) * (c2x - a1x)))
        ) {
          return true;
        }
      }
    }

    // 2b. Exact Euclidean vertex-to-edge clearance < effectiveGap (flat Float64Array path)
    if (rXYA && rXYB) {
      for (let i = 0; i < rNA; i++) {
        const bA = i * 8;
        const eMinX = rebA[bA + 4] + px - clrRadius;
        const eMaxX = rebA[bA + 5] + px + clrRadius;
        if (rawBx2 < eMinX || rawBx1 > eMaxX) continue;
        const eMinY = rebA[bA + 6] + py - clrRadius;
        const eMaxY = rebA[bA + 7] + py + clrRadius;
        if (rawBy2 < eMinY || rawBy1 > eMaxY) continue;

        const a1x = rebA[bA] + px, a1y = rebA[bA + 1] + py;
        const a2x = rebA[bA + 2] + px, a2y = rebA[bA + 3] + py;

        for (let j = 0; j < rNB; j++) {
          const bx = rXYB[j * 2] + candX;
          if (bx < eMinX || bx > eMaxX) continue;
          const by = rXYB[j * 2 + 1] + candY;
          if (by < eMinY || by > eMaxY) continue;
          if (pointToSegmentDistSq(bx, by, a1x, a1y, a2x, a2y) < minClearSq) {
            return true;
          }
        }
      }
      for (let j = 0; j < rNB; j++) {
        const bB = j * 8;
        const eMinX = rebB[bB + 4] + candX - clrRadius;
        const eMaxX = rebB[bB + 5] + candX + clrRadius;
        if (rawAx2 < eMinX || rawAx1 > eMaxX) continue;
        const eMinY = rebB[bB + 6] + candY - clrRadius;
        const eMaxY = rebB[bB + 7] + candY + clrRadius;
        if (rawAy2 < eMinY || rawAy1 > eMaxY) continue;

        const b1x = rebB[bB] + candX, b1y = rebB[bB + 1] + candY;
        const b2x = rebB[bB + 2] + candX, b2y = rebB[bB + 3] + candY;

        for (let i = 0; i < rNA; i++) {
          const ax = rXYA[i * 2] + px;
          if (ax < eMinX || ax > eMaxX) continue;
          const ay = rXYA[i * 2 + 1] + py;
          if (ay < eMinY || ay > eMaxY) continue;
          if (pointToSegmentDistSq(ax, ay, b1x, b1y, b2x, b2y) < minClearSq) {
            return true;
          }
        }
      }

      // 2c. Full unstrided raw vertex containment check (flat Float64Array path)
      for (let j = 0; j < rNB; j++) {
        const bx = rXYB[j * 2] + candX;
        const by = rXYB[j * 2 + 1] + candY;
        if (bx >= rawAx1 && bx <= rawAx2 && by >= rawAy1 && by <= rawAy2) {
          if (pointInFlatPolyOffset(bx, by, rXYA, px, py)) return true;
        }
      }
      for (let i = 0; i < rNA; i++) {
        const ax = rXYA[i * 2] + px;
        const ay = rXYA[i * 2 + 1] + py;
        if (ax >= rawBx1 && ax <= rawBx2 && ay >= rawBy1 && ay <= rawBy2) {
          if (pointInFlatPolyOffset(ax, ay, rXYB, candX, candY)) return true;
        }
      }
    } else {
      for (let i = 0; i < rNA; i++) {
        const bA = i * 8;
        const eMinX = rebA[bA + 4] + px - clrRadius;
        const eMaxX = rebA[bA + 5] + px + clrRadius;
        if (rawBx2 < eMinX || rawBx1 > eMaxX) continue;
        const eMinY = rebA[bA + 6] + py - clrRadius;
        const eMaxY = rebA[bA + 7] + py + clrRadius;
        if (rawBy2 < eMinY || rawBy1 > eMaxY) continue;

        const a1x = rebA[bA] + px, a1y = rebA[bA + 1] + py;
        const a2x = rebA[bA + 2] + px, a2y = rebA[bA + 3] + py;

        for (let j = 0; j < rNB; j++) {
          const bx = rawB[j].x + candX;
          if (bx < eMinX || bx > eMaxX) continue;
          const by = rawB[j].y + candY;
          if (by < eMinY || by > eMaxY) continue;
          if (pointToSegmentDistSq(bx, by, a1x, a1y, a2x, a2y) < minClearSq) {
            return true;
          }
        }
      }
      for (let j = 0; j < rNB; j++) {
        const bB = j * 8;
        const eMinX = rebB[bB + 4] + candX - clrRadius;
        const eMaxX = rebB[bB + 5] + candX + clrRadius;
        if (rawAx2 < eMinX || rawAx1 > eMaxX) continue;
        const eMinY = rebB[bB + 6] + candY - clrRadius;
        const eMaxY = rebB[bB + 7] + candY + clrRadius;
        if (rawAy2 < eMinY || rawAy1 > eMaxY) continue;

        const b1x = rebB[bB] + candX, b1y = rebB[bB + 1] + candY;
        const b2x = rebB[bB + 2] + candX, b2y = rebB[bB + 3] + candY;

        for (let i = 0; i < rNA; i++) {
          const ax = rawA[i].x;
          if (ax < eMinX || ax > eMaxX) continue;
          const ay = rawA[i].y;
          if (ay < eMinY || ay > eMaxY) continue;
          if (pointToSegmentDistSq(ax, ay, b1x, b1y, b2x, b2y) < minClearSq) {
            return true;
          }
        }
      }

      for (let j = 0; j < rNB; j++) {
        const bx = rawB[j].x + candX;
        const by = rawB[j].y + candY;
        if (bx >= rawAx1 && bx <= rawAx2 && by >= rawAy1 && by <= rawAy2) {
          if (pointInPolygonOffset(bx, by, rawA, 0, 0)) return true;
        }
      }
      for (let i = 0; i < rNA; i++) {
        const ax = rawA[i].x;
        const ay = rawA[i].y;
        if (ax >= rawBx1 && ax <= rawBx2 && ay >= rawBy1 && ay <= rawBy2) {
          if (pointInPolygonOffset(ax, ay, rawB, candX, candY)) return true;
        }
      }
    }
  }

  // 3. Inflated polygon center & full vertex containment check
  const iXYA = placedItem.geom ? placedItem.geom.infXY : null;
  const iXYB = candGeom.infXY || null;
  if (iXYA && iXYB) {
    const px = placedItem.x, py = placedItem.y;
    const px2 = px + placedItem.w, py2 = py + placedItem.h;
    const cx2 = candX + candW, cy2 = candY + candH;
    const midBx = candX + candW * 0.5, midBy = candY + candH * 0.5;
    if (midBx >= px && midBx <= px2 && midBy >= py && midBy <= py2) {
      if (pointInFlatPolyOffset(midBx, midBy, iXYA, px, py)) return true;
    }
    const midAx = px + placedItem.w * 0.5, midAy = py + placedItem.h * 0.5;
    if (midAx >= candX && midAx <= cx2 && midAy >= candY && midAy <= cy2) {
      if (pointInFlatPolyOffset(midAx, midAy, iXYB, candX, candY)) return true;
    }
    for (let j = 0; j < nB; j++) {
      const bx = iXYB[j * 2] + candX;
      if (bx < px || bx > px2) continue;
      const by = iXYB[j * 2 + 1] + candY;
      if (by < py || by > py2) continue;
      if (pointInFlatPolyOffset(bx, by, iXYA, px, py)) {
        return true;
      }
    }
    for (let i = 0; i < nA; i++) {
      const ax = iXYA[i * 2] + px;
      if (ax < candX || ax > cx2) continue;
      const ay = iXYA[i * 2 + 1] + py;
      if (ay < candY || ay > cy2) continue;
      if (pointInFlatPolyOffset(ax, ay, iXYB, candX, candY)) {
        return true;
      }
    }
  } else {
    if (pointInPolygonOffset(candX + candW * 0.5, candY + candH * 0.5, polyA, 0, 0)) {
      return true;
    }
    if (pointInPolygonOffset(placedItem.x + placedItem.w * 0.5, placedItem.y + placedItem.h * 0.5, candPoly, candX, candY)) {
      return true;
    }
    for (let j = 0; j < nB; j++) {
      if (pointInPolygonOffset(candPoly[j].x + candX, candPoly[j].y + candY, polyA, 0, 0)) {
        return true;
      }
    }
    for (let i = 0; i < nA; i++) {
      if (pointInPolygonOffset(polyA[i].x, polyA[i].y, candPoly, candX, candY)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Computes shared contact perimeter between candidate box and already placed items/walls
 */
function computeContactPerimeter(placedOnSheet, x, y, w, h, usableW, usableH) {
  let contact = 0;
  const tol = 1.8;
  if (x <= tol) contact += h * 0.95;
  if (y <= tol) contact += w * 0.95;

  for (let i = 0; i < placedOnSheet.length; i++) {
    const p = placedOnSheet[i];
    const ovX = Math.min(x + w, p.x + p.w) - Math.max(x, p.x);
    const ovY = Math.min(y + h, p.y + p.h) - Math.max(y, p.y);
    if (ovX > tol && ovY > tol) {
      contact += Math.max(ovX, ovY) * 1.35 + ((ovX * ovY) / Math.max(1, Math.min(w, h))) * 1.95;
    } else {
      if (Math.abs(x - (p.x + p.w)) <= tol || Math.abs(x + w - p.x) <= tol) {
        if (ovY > 0) contact += ovY;
      }
      if (Math.abs(y - (p.y + p.h)) <= tol || Math.abs(y + h - p.y) <= tol) {
        if (ovX > 0) contact += ovX;
      }
    }
  }
  return contact;
}

/**
 * Computes a fast rotation-symmetry signature for a normalized polygon (including holes)
 * so mathematically identical silhouettes (e.g. 6-point stars 0°==180°, octagons, frames, ovals)
 * are never redundantly evaluated across candidate angles.
 */
function buildSilhouetteSignature(poly, holes, angleDeg) {
  if (!poly || poly.length < 3 || poly.length > 96) return null;
  const rad = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  let len = poly.length;
  if (
    len > 3 &&
    Math.hypot(poly[0].x - poly[len - 1].x, poly[0].y - poly[len - 1].y) < 1e-3
  ) {
    len--;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const xs = new Float64Array(len);
  const ys = new Float64Array(len);
  for (let i = 0; i < len; i++) {
    const rx = poly[i].x * cosA - poly[i].y * sinA;
    const ry = poly[i].x * sinA + poly[i].y * cosA;
    xs[i] = rx;
    ys[i] = ry;
    if (rx < minX) minX = rx;
    if (ry < minY) minY = ry;
    if (rx > maxX) maxX = rx;
    if (ry > maxY) maxY = ry;
  }
  const w = Math.round((maxX - minX) * 2);
  const h = Math.round((maxY - minY) * 2);
  const pts = new Array(len);
  for (let i = 0; i < len; i++) {
    pts[i] = Math.round((xs[i] - minX) * 2) * 16384 + Math.round((ys[i] - minY) * 2);
  }
  pts.sort((a, b) => a - b);
  let holeSig = "";
  if (holes && holes.length > 0) {
    const hParts = [];
    for (let hi = 0; hi < holes.length; hi++) {
      const hp = holes[hi];
      if (!hp || hp.length < 3) continue;
      let hMinX = Infinity, hMinY = Infinity, hMaxX = -Infinity, hMaxY = -Infinity;
      for (let k = 0; k < hp.length; k++) {
        const hx = hp[k].x * cosA - hp[k].y * sinA - minX;
        const hy = hp[k].x * sinA + hp[k].y * cosA - minY;
        if (hx < hMinX) hMinX = hx;
        if (hy < hMinY) hMinY = hy;
        if (hx > hMaxX) hMaxX = hx;
        if (hy > hMaxY) hMaxY = hy;
      }
      hParts.push(
        Math.round(hMinX * 2) + ":" + Math.round(hMinY * 2) + ":" + Math.round(hMaxX * 2) + ":" + Math.round(hMaxY * 2)
      );
    }
    hParts.sort();
    holeSig = "|" + hParts.join(",");
  }
  return w + "x" + h + ":" + pts.join(",") + holeSig;
}

function deduplicateSymmetricAngles(part, orderedAngles) {
  if (orderedAngles.length <= 1) return orderedAngles;
  let sigCache = part._symSigCache;
  if (!sigCache) {
    sigCache = Object.create(null);
    part._symSigCache = sigCache;
  }
  const seenSigs = new Set();
  const out = [];
  for (let i = 0; i < orderedAngles.length; i++) {
    const a = orderedAngles[i];
    let sig = sigCache[a];
    if (sig === undefined) {
      sig = buildSilhouetteSignature(part.polygon, part.holes, a);
      sigCache[a] = sig === null ? false : sig;
    }
    if (sig === false) {
      if (!out.includes(a)) out.push(a);
    } else if (!seenSigs.has(sig)) {
      seenSigs.add(sig);
      out.push(a);
    }
  }
  return out;
}

/**
 * Deduplicates candidate rotation angles for symmetric shapes (squares = 1 angle, rectangles = 2 angles,
 * stars/frames/ovals/hexagons = exact silhouette-equivalence deduplication)
 * to avoid 2x-4x redundant NFP collision evaluations.
 */
function resolveUniqueCandidateAngles(part, primaryAngle, allowRotation90) {
  if (!allowRotation90) return [primaryAngle];
  const normPrimary = ((Math.round(primaryAngle) % 360) + 360) % 360;
  const flippedAngle = (normPrimary + 180) % 360;
  const isRect = part.polygon && part.polygon.length === 4;
  if (isRect) {
    if (Math.abs(part.width - part.height) < 0.15) {
      return [0];
    }
    return [normPrimary % 180, (normPrimary + 90) % 180];
  }
  const maxDim = Math.max(part.width || 0, part.height || 0);
  const fillRatio = part.area / Math.max(1, (part.width || 1) * (part.height || 1));
  const isSmallConcavePick =
    _gAllowRot45 || (Boolean(part.isTopper) && fillRatio < 0.72 && (part.area < 4800 || maxDim <= 105));
  if (isSmallConcavePick) {
    const ordered = [
      normPrimary,
      flippedAngle,
      (normPrimary + 90) % 360,
      (normPrimary + 270) % 360,
      45,
      135,
      225,
      315,
    ];
    const uniq = [];
    for (let i = 0; i < ordered.length; i++) {
      const a = ordered[i];
      if (!uniq.includes(a)) uniq.push(a);
    }
    return deduplicateSymmetricAngles(part, uniq);
  }
  // Right-triangles, L-brackets, toppers & irregular low-fill shapes prioritize 180° complement pairing first!
  if (part.isTopper || fillRatio < 0.78) {
    return deduplicateSymmetricAngles(part, [normPrimary, flippedAngle, (normPrimary + 90) % 360, (normPrimary + 270) % 360]);
  }
  return deduplicateSymmetricAngles(part, [normPrimary, (normPrimary + 90) % 360, flippedAngle, (normPrimary + 270) % 360]);
}

/**
 * Evaluates a single Chromosome using NFP Orbital Candidate Generation + Bottom-Left Fill (BLF)
 */
function getCanonicalPartAngle(part, rawAngle, allowRotation90) {
  if (!allowRotation90) return 0;
  const ptFill = part.area / Math.max(1, (part.width || 1) * (part.height || 1));
  const isSmallConcave =
    _gAllowRot45 || (Boolean(part.isTopper) && ptFill < 0.72 && (part.area < 4800 || Math.max(part.width || 0, part.height || 0) <= 105));
  const norm = isSmallConcave
    ? ((Math.round((rawAngle || 0) / 45) * 45) % 360 + 360) % 360
    : ((Math.round((rawAngle || 0) / 90) * 90) % 360 + 360) % 360;
  const isRect = part.polygon && part.polygon.length === 4;
  if (isRect) {
    if (Math.abs((part.width || 0) - (part.height || 0)) < 0.15) return 0;
    return norm % 180;
  }
  let cmap = part._canonAngleMap;
  if (!cmap) {
    cmap = Object.create(null);
    part._canonAngleMap = cmap;
    const pool = isSmallConcave ? [0, 45, 90, 135, 180, 225, 270, 315] : [0, 90, 180, 270];
    const sigToMin = new Map();
    for (let i = 0; i < pool.length; i++) {
      const a = pool[i];
      const sig = buildSilhouetteSignature(part.polygon, part.holes, a);
      if (sig === null) {
        cmap[a] = a;
      } else if (sigToMin.has(sig)) {
        cmap[a] = sigToMin.get(sig);
      } else {
        sigToMin.set(sig, a);
        cmap[a] = a;
      }
    }
  }
  return cmap[norm] !== undefined ? cmap[norm] : norm;
}

function getPartPhenoTag(part) {
  if (part._phenoTag !== undefined) return part._phenoTag;
  const tag =
    (part.signature || part.id || "") +
    ":" + Math.round((part.width || 0) * 2) +
    "x" + Math.round((part.height || 0) * 2) +
    ":" + Math.round(part.area || 0) +
    ":" + (part.holes ? part.holes.length : 0);
  part._phenoTag = tag;
  return tag;
}

function getPartAngleCode(angle) {
  return (((Math.round((angle || 0) / 45) % 8) + 8) & 7);
}

function buildCanonicalPhenotypeKey(seq, rots, parts, allowRotation90) {
  const n = seq.length;
  let out = "";
  for (let i = 0; i < n; i++) {
    const idx = seq[i];
    const part = parts[idx];
    if (!part) {
      out += idx + "@" + (rots[idx] || 0) + ",";
    } else {
      const pid = part._phenoId !== undefined ? part._phenoId : idx;
      const aCode = allowRotation90 ? getPartAngleCode(getCanonicalPartAngle(part, rots[idx] || 0, true)) : 0;
      out += String.fromCharCode(0x20 + ((pid * 8 + aCode) & 0x3fff));
    }
  }
  return out;
}

/**
 * Builds an L0-cache-resident 32-bit row-bitmask footprint for ultra-fast Stage-1 GA screening.
 * Every uint32 word packs 32 horizontal cells so collision tests check 32 cells in a single CPU instruction.
 * Cutout hole interiors remain 0 so hole-nesting candidates are accurately discovered and ranked!
 */
const _scanXBuf = [];

function _fillScanlinePoly(mask, fw, rw, rh, xy, cellSize, invCell, isSet) {
  const n = xy.length >> 1;
  if (n < 3) return;
  const half = cellSize * 0.5;
  for (let gy = 0; gy < rh; gy++) {
    const cy = gy * cellSize + half;
    let xCount = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = xy[i * 2 + 1];
      const yj = xy[j * 2 + 1];
      if ((yi > cy) !== (yj > cy)) {
        const xi = xy[i * 2];
        const xj = xy[j * 2];
        _scanXBuf[xCount++] = xi + ((cy - yi) * (xj - xi)) / (yj - yi);
      }
    }
    if (xCount < 2) continue;
    // Insertion sort (xCount is typically 2..8)
    for (let a = 1; a < xCount; a++) {
      const key = _scanXBuf[a];
      let b = a - 1;
      while (b >= 0 && _scanXBuf[b] > key) {
        _scanXBuf[b + 1] = _scanXBuf[b];
        b--;
      }
      _scanXBuf[b + 1] = key;
    }
    const rowBase = gy * fw;
    for (let k = 0; k + 1 < xCount; k += 2) {
      let gx0 = Math.ceil((_scanXBuf[k] - half) * invCell);
      let gx1 = Math.floor((_scanXBuf[k + 1] - half) * invCell);
      if (gx0 < 0) gx0 = 0;
      if (gx1 >= rw) gx1 = rw - 1;
      if (isSet) {
        for (let gx = gx0; gx <= gx1; gx++) mask[rowBase + (gx >>> 5)] |= 1 << (gx & 31);
      } else {
        for (let gx = gx0; gx <= gx1; gx++) mask[rowBase + (gx >>> 5)] &= ~(1 << (gx & 31));
      }
    }
  }
}

function _strokePolyEdges(mask, fw, rw, rh, xy, invCell) {
  const n = xy.length >> 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x1 = xy[i * 2], y1 = xy[i * 2 + 1];
    const x2 = xy[j * 2], y2 = xy[j * 2 + 1];
    const dx = x2 - x1, dy = y2 - y1;
    const dist = Math.abs(dx) > Math.abs(dy) ? Math.abs(dx) : Math.abs(dy);
    const steps = dist * invCell > 1 ? Math.ceil(dist * invCell * 1.4) : 1;
    const invS = 1 / steps;
    for (let s = 0; s <= steps; s++) {
      const t = s * invS;
      let gx = ((x1 + dx * t) * invCell) | 0;
      let gy = ((y1 + dy * t) * invCell) | 0;
      if (gx < 0) gx = 0; else if (gx >= rw) gx = rw - 1;
      if (gy < 0) gy = 0; else if (gy >= rh) gy = rh - 1;
      mask[gy * fw + (gx >>> 5)] |= 1 << (gx & 31);
    }
  }
}

function buildRasterFootprint(geom, cellSize) {
  const rw = Math.max(1, Math.ceil(geom.width / cellSize));
  const rh = Math.max(1, Math.ceil(geom.height / cellSize));
  const fw = Math.ceil(rw / 32);
  const invCell = 1 / cellSize;
  const infXY = geom.infXY;
  const holes = geom.holes;
  const mask = new Uint32Array(rh * fw);

  if (geom.isAxisAlignedRect && (!holes || holes.length === 0)) {
    const fullWords = rw >>> 5;
    const remBits = rw & 31;
    const tailMask = remBits > 0 ? ((1 << remBits) - 1) : 0;
    for (let gy = 0; gy < rh; gy++) {
      const rowBase = gy * fw;
      for (let wx = 0; wx < fullWords; wx++) mask[rowBase + wx] = 0xffffffff;
      if (remBits > 0) mask[rowBase + fullWords] = tailMask;
    }
    return { rw, rh, fw, mask, isRect: true };
  }

  if (infXY) {
    _fillScanlinePoly(mask, fw, rw, rh, infXY, cellSize, invCell, true);
    if (holes && holes.length > 0) {
      const holePad = (geom.effectiveGap || 4) * 0.5 + cellSize * 0.5;
      const half = cellSize * 0.5;
      for (let hi = 0; hi < holes.length; hi++) {
        const h = holes[hi];
        const hy0 = Math.max(0, Math.ceil((h.minY + holePad) * invCell));
        const hy1 = Math.min(rh - 1, Math.floor((h.maxY - holePad) * invCell));
        const hx0 = Math.max(0, Math.ceil((h.minX + holePad) * invCell));
        const hx1 = Math.min(rw - 1, Math.floor((h.maxX - holePad) * invCell));
        for (let gy = hy0; gy <= hy1; gy++) {
          const cy = gy * cellSize + half;
          const rowBase = gy * fw;
          for (let gx = hx0; gx <= hx1; gx++) {
            const cx = gx * cellSize + half;
            if (pointInPolygonOffset(cx, cy, h.poly, 0, 0)) {
              mask[rowBase + (gx >>> 5)] &= ~(1 << (gx & 31));
            }
          }
        }
      }
    }
    _strokePolyEdges(mask, fw, rw, rh, infXY, invCell);
  }
  return { rw, rh, fw, mask, isRect: false };
}

/**
 * Exact 2x2-dilated conservative outer bitmask for Stage-2 NFP O(1) collision rejection.
 * Because any fractional placement offset in [0, C) x [0, C) shifts a cell by at most
 * (+1, +1), bitmaskCollides(outerGrid, outerFoot, floor(x/C), floor(y/C)) === false
 * MATHEMATICALLY GUARANTEES zero polygon collision (0 false negatives!).
 */
function buildConservativeOuterFootprint(geom, cellSize) {
  const rawW = Math.max(1, Math.ceil(geom.width / cellSize));
  const rawH = Math.max(1, Math.ceil(geom.height / cellSize));
  const rw = rawW + 1;
  const rh = rawH + 1;
  const fw = Math.ceil(rw / 32);
  const invCell = 1 / cellSize;
  const mask = new Uint32Array(rh * fw);

  if (geom.isAxisAlignedRect && (!geom.holes || geom.holes.length === 0)) {
    const fullWords = rw >>> 5;
    const remBits = rw & 31;
    const tailMask = remBits > 0 ? ((1 << remBits) - 1) : 0;
    for (let gy = 0; gy < rh; gy++) {
      const rowBase = gy * fw;
      for (let wx = 0; wx < fullWords; wx++) mask[rowBase + wx] = 0xffffffff;
      if (remBits > 0) mask[rowBase + fullWords] = tailMask;
    }
    return { rw, rh, fw, mask, isRect: true };
  }

  // First fill & stroke both inflated and raw polygons into un-dilated region
  if (geom.infXY) {
    _fillScanlinePoly(mask, fw, rw, rh, geom.infXY, cellSize, invCell, true);
    _strokePolyEdges(mask, fw, rw, rh, geom.infXY, invCell);
  }
  if (geom.rawXY) {
    _strokePolyEdges(mask, fw, rw, rh, geom.rawXY, invCell);
  }
  // Dilate +1 in X (propagate bit 31 carry across words)
  for (let gy = 0; gy < rh; gy++) {
    const rowBase = gy * fw;
    let carry = 0;
    for (let wx = 0; wx < fw; wx++) {
      const v = mask[rowBase + wx];
      mask[rowBase + wx] = v | (v << 1) | carry;
      carry = v >>> 31;
    }
  }
  // Dilate +1 in Y (bottom-to-top so rows don't cascade)
  for (let gy = rh - 1; gy > 0; gy--) {
    const curBase = gy * fw;
    const prevBase = (gy - 1) * fw;
    for (let wx = 0; wx < fw; wx++) {
      mask[curBase + wx] |= mask[prevBase + wx];
    }
  }
  return attachFootRowBounds({ rw, rh, fw, mask, isRect: false });
}

// Reusable L0-cache Uint32Array bitmask grids & Int16Array skylines
const rasterGridPool = [];
const rasterSkylinePool = [];
const outerGridPool = [];
const innerGridPool = [];
const _gCandX = new Float32Array(256);
const _gCandY = new Float32Array(256);
const _gAncSeen = new Int32Array(1024);
const _gAncKeys = new Int32Array(1024);
let _gAncStamp = 0;
const _gTuckSeen = new Int32Array(1024);
const _gTuckKeys = new Int32Array(1024);
let _gTuckStamp = 0;
let _gRelocIGrid = new Uint32Array(1024);
let _gRelocOGrid = new Uint32Array(512);

function attachFootRowBounds(foot) {
  if (!foot) return foot;
  const mask = foot.mask;
  const rh = foot.rh;
  const fw = foot.fw;
  let y0 = 0;
  while (y0 < rh) {
    const base = y0 * fw;
    let nz = 0;
    for (let wx = 0; wx < fw; wx++) nz |= mask[base + wx];
    if (nz !== 0) break;
    y0++;
  }
  let y1 = rh;
  while (y1 > y0) {
    const base = (y1 - 1) * fw;
    let nz = 0;
    for (let wx = 0; wx < fw; wx++) nz |= mask[base + wx];
    if (nz !== 0) break;
    y1--;
  }
  foot.y0 = y0;
  foot.y1 = y1;
  return foot;
}

/**
 * Computes a mathematically exact inscribed solid coreRect (strictly inside infXY
 * and free of any holes or edges) for O(1) guaranteed collision acceptance in 4 float comparisons,
 * plus an eroded innerFoot 32-bit bitmask (0 false positives!) that rejects ~90% of colliding
 * candidate anchors in ~10 CPU instructions.
 */
function buildInnerOracleAndCoreRect(geom, cellSize) {
  const infXY = geom.infXY;
  if (!infXY) return { coreRect: null, innerFoot: null };
  const holes = geom.holes;
  const hasHoles = Boolean(holes && holes.length > 0);
  const rw = Math.max(1, Math.ceil(geom.width / cellSize));
  const rh = Math.max(1, Math.ceil(geom.height / cellSize));
  const fw = Math.ceil(rw / 32);
  if (rw < 2 || rh < 2) return { coreRect: null, innerFoot: null };

  const invCell = 1 / cellSize;
  const half = cellSize * 0.5;
  const fill = new Uint8Array(rw * rh);

  if (geom.isAxisAlignedRect && !hasHoles) {
    // Entire rect [0..width, 0..height] is strictly solid; mark every cell completely inside [0..width, 0..height]
    const maxGx = Math.floor(geom.width * invCell) - 1;
    const maxGy = Math.floor(geom.height * invCell) - 1;
    for (let gy = 0; gy <= maxGy && gy < rh; gy++) {
      const rOff = gy * rw;
      for (let gx = 0; gx <= maxGx && gx < rw; gx++) {
        fill[rOff + gx] = 1;
      }
    }
  } else {
    const n = infXY.length >> 1;
    for (let gy = 0; gy < rh; gy++) {
      const cy = gy * cellSize + half;
      const rOff = gy * rw;
      let xCount = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const yi = infXY[i * 2 + 1], yj = infXY[j * 2 + 1];
        if ((yi > cy) !== (yj > cy)) {
          _scanXBuf[xCount++] = infXY[i * 2] + ((cy - yi) * (infXY[j * 2] - infXY[i * 2])) / (yj - yi);
        }
      }
      if (xCount < 2) continue;
      for (let a = 1; a < xCount; a++) {
        const key = _scanXBuf[a]; let b = a - 1;
        while (b >= 0 && _scanXBuf[b] > key) { _scanXBuf[b + 1] = _scanXBuf[b]; b--; }
        _scanXBuf[b + 1] = key;
      }
      for (let k = 0; k + 1 < xCount; k += 2) {
        const gx0 = Math.max(0, Math.ceil((_scanXBuf[k] - half) * invCell));
        const gx1 = Math.min(rw - 1, Math.floor((_scanXBuf[k + 1] - half) * invCell));
        for (let gx = gx0; gx <= gx1; gx++) fill[rOff + gx] = 1;
      }
    }
    if (hasHoles) {
      for (let gy = 0; gy < rh; gy++) {
        const cy = gy * cellSize + half;
        const rOff = gy * rw;
        for (let gx = 0; gx < rw; gx++) {
          if (!fill[rOff + gx]) continue;
          const cx = gx * cellSize + half;
          for (let hi = 0; hi < holes.length; hi++) {
            const h = holes[hi];
            if (cx >= h.minX && cx <= h.maxX && cy >= h.minY && cy <= h.maxY) {
              if (pointInPolygonOffset(cx, cy, h.poly, 0, 0)) { fill[rOff + gx] = 0; break; }
            }
          }
        }
      }
    }
    // Clear ONLY the exact cells touched by each edge (dense DDA + tiny safety pad, NO 3x3 blowout!)
    const clearExactEdge = (xy) => {
      const en = xy.length >> 1;
      const epsPad = 0.08;
      for (let i = 0; i < en; i++) {
        const j = (i + 1) % en;
        const x1 = xy[i * 2], y1 = xy[i * 2 + 1];
        const x2 = xy[j * 2], y2 = xy[j * 2 + 1];
        const dist = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
        const steps = Math.max(1, Math.ceil(dist * invCell * 4));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const px = x1 + (x2 - x1) * t;
          const py = y1 + (y2 - y1) * t;
          const gx0 = ((px - epsPad) * invCell) | 0;
          const gx1 = ((px + epsPad) * invCell) | 0;
          const gy0 = ((py - epsPad) * invCell) | 0;
          const gy1 = ((py + epsPad) * invCell) | 0;
          for (let gy = gy0; gy <= gy1; gy++) {
            if (gy < 0 || gy >= rh) continue;
            const rOff = gy * rw;
            for (let gx = gx0; gx <= gx1; gx++) {
              if (gx >= 0 && gx < rw) fill[rOff + gx] = 0;
            }
          }
        }
      }
    };
    clearExactEdge(infXY);
    if (hasHoles) {
      for (let hi = 0; hi < holes.length; hi++) {
        const hp = holes[hi].poly;
        const hxy = new Float64Array(hp.length * 2);
        for (let k = 0; k < hp.length; k++) { hxy[k * 2] = hp[k].x; hxy[k * 2 + 1] = hp[k].y; }
        clearExactEdge(hxy);
      }
    }
  }

  // Exact shift-safe 2x2 innerFoot: bit (gx,gy) is set iff ALL 4 cells [gx..gx+1] x [gy..gy+1]
  // are completely inside infXY and outside holes. For ANY fractional shift (rx,ry) in [0,C)^2,
  // world square [(ox+gx+1)*C, (ox+gx+2)*C] x [(oy+gy+1)*C, (oy+gy+2)*C] is 100% INSIDE the part!
  // -> Mathematically ZERO false positives!
  const mask = new Uint32Array(rh * fw);
  let anyBit = false;
  for (let gy = 0; gy < rh - 1; gy++) {
    const rOff = gy * rw;
    const mBase = gy * fw;
    for (let gx = 0; gx < rw - 1; gx++) {
      if (fill[rOff + gx] && fill[rOff + gx + 1] && fill[rOff + rw + gx] && fill[rOff + rw + gx + 1]) {
        mask[mBase + (gx >>> 5)] |= 1 << (gx & 31);
        anyBit = true;
      }
    }
  }

  let coreRect = null;
  if (!hasHoles) {
    // Largest rectangle in histogram over strictly-interior fill cells -> exact coreRect
    const heights = new Int16Array(rw);
    let bestArea = 0;
    let bx0 = 0, by0 = 0, bx1 = -1, by1 = -1;
    const st = [];
    for (let gy = 0; gy < rh; gy++) {
      const rOff = gy * rw;
      for (let gx = 0; gx < rw; gx++) {
        heights[gx] = fill[rOff + gx] ? heights[gx] + 1 : 0;
      }
      st.length = 0;
      for (let gx = 0; gx <= rw; gx++) {
        const h = gx < rw ? heights[gx] : 0;
        while (st.length > 0 && heights[st[st.length - 1]] > h) {
          const ch = heights[st.pop()];
          const left = st.length === 0 ? 0 : st[st.length - 1] + 1;
          const cw = gx - left;
          if (cw * ch > bestArea) {
            bestArea = cw * ch;
            bx0 = left; bx1 = gx - 1;
            by1 = gy; by0 = gy - ch + 1;
          }
        }
        st.push(gx);
      }
    }
    if (bestArea >= 1 && bx1 >= bx0 && by1 >= by0) {
      const rx1 = bx0 * cellSize + 0.15;
      const ry1 = by0 * cellSize + 0.15;
      const rx2 = (bx1 + 1) * cellSize - 0.15;
      const ry2 = (by1 + 1) * cellSize - 0.15;
      if (rx2 - rx1 >= 4 && ry2 - ry1 >= 4) {
        const ok =
          pointInFlatPolyOffset(rx1, ry1, infXY, 0, 0) &&
          pointInFlatPolyOffset(rx2, ry1, infXY, 0, 0) &&
          pointInFlatPolyOffset(rx2, ry2, infXY, 0, 0) &&
          pointInFlatPolyOffset(rx1, ry2, infXY, 0, 0);
        if (ok) {
          let crosses = false;
          const n = infXY.length >> 1;
          for (let i = 0; i < n && !crosses; i++) {
            const j = (i + 1) % n;
            const ax = infXY[i * 2], ay = infXY[i * 2 + 1];
            const bx = infXY[j * 2], by = infXY[j * 2 + 1];
            if (ax > rx1 && ax < rx2 && ay > ry1 && ay < ry2) { crosses = true; break; }
            if (Math.max(ax, bx) < rx1 || Math.min(ax, bx) > rx2 || Math.max(ay, by) < ry1 || Math.min(ay, by) > ry2) continue;
            if (
              segmentsIntersectCoords(ax, ay, bx, by, rx1, ry1, rx2, ry1) ||
              segmentsIntersectCoords(ax, ay, bx, by, rx2, ry1, rx2, ry2) ||
              segmentsIntersectCoords(ax, ay, bx, by, rx2, ry2, rx1, ry2) ||
              segmentsIntersectCoords(ax, ay, bx, by, rx1, ry2, rx1, ry1)
            ) {
              crosses = true;
            }
          }
          if (!crosses) {
            coreRect = { x1: rx1, y1: ry1, x2: rx2, y2: ry2 };
          }
        }
      }
    }
  }
  return { coreRect, innerFoot: anyBit ? attachFootRowBounds({ rw, rh, fw, mask }) : null };
}

/**
 * Checks if a 32-bit bitmask footprint collides at cell (ox, oy) on a bitmask grid.
 * Note: grid has 1 extra guard word per row so bit-shifting never needs inner bounds checks.
 */
function bitmaskCollides(grid, wpr, foot, ox, oy) {
  const mask = foot.mask;
  const y0 = foot.y0 !== undefined ? foot.y0 : 0;
  const y1 = foot.y1 !== undefined ? foot.y1 : foot.rh;
  if (y0 >= y1) return false;
  const fw = foot.fw;
  const wShift = ox >>> 5;
  const bShift = ox & 31;
  if (fw === 1) {
    let gIdx = (oy + y0) * wpr + wShift;
    if (bShift === 0) {
      for (let ry = y0; ry < y1; ry++, gIdx += wpr) {
        if (grid[gIdx] & mask[ry]) return true;
      }
      return false;
    }
    const invShift = 32 - bShift;
    for (let ry = y0; ry < y1; ry++, gIdx += wpr) {
      const mv = mask[ry];
      if ((grid[gIdx] & (mv << bShift)) | (grid[gIdx + 1] & (mv >>> invShift))) return true;
    }
    return false;
  }
  if (bShift === 0) {
    for (let ry = y0; ry < y1; ry++) {
      const gBase = (oy + ry) * wpr + wShift;
      const mBase = ry * fw;
      for (let wx = 0; wx < fw; wx++) {
        if (grid[gBase + wx] & mask[mBase + wx]) return true;
      }
    }
    return false;
  }
  const invShift = 32 - bShift;
  for (let ry = y0; ry < y1; ry++) {
    const gBase = (oy + ry) * wpr + wShift;
    const mBase = ry * fw;
    for (let wx = 0; wx < fw; wx++) {
      const mv = mask[mBase + wx];
      if ((grid[gBase + wx] & (mv << bShift)) | (grid[gBase + wx + 1] & (mv >>> invShift))) {
        return true;
      }
    }
  }
  return false;
}

function bitmaskStamp(grid, wpr, foot, ox, oy) {
  const mask = foot.mask;
  const rh = foot.rh;
  const fw = foot.fw;
  const wShift = ox >>> 5;
  const bShift = ox & 31;
  if (bShift === 0) {
    for (let ry = 0; ry < rh; ry++) {
      const gBase = (oy + ry) * wpr + wShift;
      const mBase = ry * fw;
      for (let wx = 0; wx < fw; wx++) grid[gBase + wx] |= mask[mBase + wx];
    }
    return;
  }
  const invShift = 32 - bShift;
  for (let ry = 0; ry < rh; ry++) {
    const gBase = (oy + ry) * wpr + wShift;
    const mBase = ry * fw;
    for (let wx = 0; wx < fw; wx++) {
      const mv = mask[mBase + wx];
      grid[gBase + wx] |= mv << bShift;
      grid[gBase + wx + 1] |= mv >>> invShift;
    }
  }
}

/**
 * Ultra-fast Skyline-Indexed + Hole-Pocket 32-bit Bitmask BLF Evaluator for Stage-1 GA Screening.
 * Evaluates a full 22-part mixed chromosome in ~0.3-1.0ms using O(gw) skyline stops + O(1) hole probes,
 * with bitmask pocket tucking for concave parts. Always followed by 100% EXACT full-precision NFP polish in Stage 2.
 */
function evaluateChromosomeRasterCoarse(chromosome, parts, config, geoCache, evalCache, chromKey) {
  const seq = chromosome.sequence;
  const rots = chromosome.rotations;
  const sheetWidth = config.sheetWidth;
  const sheetHeight = config.sheetHeight;
  const sheetMargin = config.sheetMargin;
  const partSpacing = config.partSpacing;
  const prioritizeCompactness = config.prioritizeCompactness;
  const compactFirstWeight = Math.max(
    1.0,
    Number(config.compactFirstWeightModifier) || (prioritizeCompactness ? 2.85 : 1.75)
  );
  const usableW = Math.max(20, sheetWidth - sheetMargin * 2);
  const usableH = Math.max(20, sheetHeight - sheetMargin * 2);
  let hasConcaveParts = false;
  for (let pi = 0; pi < parts.length; pi++) {
    const pp = parts[pi];
    if (!pp) continue;
    const pFill = (pp.area || 0) / Math.max(1, (pp.width || 1) * (pp.height || 1));
    if (pp.isTopper || pFill < 0.72) {
      hasConcaveParts = true;
      break;
    }
  }
  const cellSize = hasConcaveParts
    ? Math.max(5, Math.min(7, Math.round(Math.max(sheetWidth, sheetHeight) / 180)))
    : Math.max(8, Math.min(14, Math.round(Math.max(sheetWidth, sheetHeight) / 96)));
  const invCell = 1 / cellSize;
  const gw = Math.max(16, Math.floor(usableW * invCell));
  const gh = Math.max(16, Math.floor(usableH * invCell));
  const wpr = Math.ceil(gw / 32) + 1;
  const gridWords = gh * wpr;
  const maxAllowedSheets = Number(config.maxAllowedSheets) || 0;

  const getGrid = (shIdx) => {
    while (rasterGridPool.length <= shIdx) rasterGridPool.push(new Uint32Array(gridWords));
    const g = rasterGridPool[shIdx];
    if (g.length !== gridWords) {
      const ng = new Uint32Array(gridWords);
      rasterGridPool[shIdx] = ng;
      return ng;
    }
    return g;
  };

  const getSkyline = (shIdx) => {
    while (rasterSkylinePool.length <= shIdx) rasterSkylinePool.push(new Int16Array(gw));
    const sk = rasterSkylinePool[shIdx];
    if (sk.length !== gw) {
      const nsk = new Int16Array(gw);
      rasterSkylinePool[shIdx] = nsk;
      return nsk;
    }
    sk.fill(0);
    return sk;
  };

  getGrid(0).fill(0);
  const sheetSkylines = [getSkyline(0)];
  const sheetHoles = [[]];
  const sheetHasConcave = [false];
  const sheetMaxGxs = [0];
  const sheetMaxGys = [0];
  const sheetCount = [0];
  let partsAreaMm2 = 0;
  let maxUsedX = 0;
  let maxUsedY = 0;
  let totalContact = 0;
  let gravityMoment = 0;

  for (let sIdx = 0; sIdx < seq.length; sIdx++) {
    const partIdx = seq[sIdx];
    const part = parts[partIdx];
    const rawAngle = config.allowRotation90 ? (rots[partIdx] || 0) : 0;
    const partFill = part.area / Math.max(1, (part.width || 1) * (part.height || 1));
    const isSmallConcave =
      Boolean(part.isTopper) && partFill < 0.72 && (part.area < 4800 || Math.max(part.width || 0, part.height || 0) <= 105);
    const primaryAngle = !config.allowRotation90
      ? 0
      : isSmallConcave
        ? (Math.round(rawAngle / 45) * 45 + 360) % 360
        : (Math.round(rawAngle / 90) * 90 + 360) % 360;
    const fullAngles = resolveUniqueCandidateAngles(part, primaryAngle, config.allowRotation90);
    const maxAngleTry = part.isTopper || partFill < 0.72 ? 4 : 2;
    const angleLimit = fullAngles.length > maxAngleTry ? maxAngleTry : fullAngles.length;

    let bestSheetIdx = -1;
    let bestOx = 0;
    let bestOy = 0;
    let bestScore = Infinity;
    let bestFoot = null;
    let bestGeom = null;
    let bestInHole = false;

    for (let aIdx = 0; aIdx < angleLimit; aIdx++) {
      const angle = fullAngles[aIdx];
      const pid = part._phenoId !== undefined ? part._phenoId : partIdx;
      const gKey = "P" + pid + "_" + angle;
      let geom = geoCache.get(gKey);
      if (!geom) {
        geom = rotateAndNormalizePolygon(part.polygon, angle, partSpacing, part.holes);
        geoCache.set(gKey, geom);
      }
      const rKey = gKey + "_bm" + cellSize;
      let foot = geoCache.get(rKey);
      if (!foot) {
        foot = buildRasterFootprint(geom, cellSize);
        geoCache.set(rKey, foot);
      }
      const rw = foot.rw;
      const rh = foot.rh;
      if (rw > gw || rh > gh) continue;
      const reqW = geom.width;
      const reqH = geom.height;
      const halfReqW = reqW * 0.5;
      const halfReqH = reqH * 0.5;
      const partAreaBonus = part.area * 1.15 + 7600 * compactFirstWeight;

      for (let shIdx = 0; shIdx < sheetCount.length; shIdx++) {
        const grid = getGrid(shIdx);
        const sky = sheetSkylines[shIdx];
        const holes = sheetHoles[shIdx];
        const curMx = sheetMaxGxs[shIdx];
        const curMy = sheetMaxGys[shIdx];
        const maxOx = gw - rw;
        const maxOy = gh - rh;
        const hasPlaced = sheetCount[shIdx] > 0;

        // Tier 1: O(1) interior hole-nesting probe on bitmask
        if (hasPlaced && holes.length > 0 && rw < gw * 0.5 && rh < gh * 0.5) {
          for (let hi = 0; hi < holes.length; hi++) {
            const hb = holes[hi];
            if (rw > hb.w || rh > hb.h) continue;
            const hx = hb.x + ((hb.w - rw) >> 1);
            const hy = hb.y + ((hb.h - rh) >> 1);
            if (hx < 0 || hy < 0 || hx > maxOx || hy > maxOy) continue;
            if (!bitmaskCollides(grid, wpr, foot, hx, hy)) {
              const hScore = -1e8 + hy * 2 + hx;
              if (hScore < bestScore) {
                bestScore = hScore;
                bestSheetIdx = shIdx;
                bestOx = hx;
                bestOy = hy;
                bestFoot = foot;
                bestGeom = geom;
                bestInHole = true;
              }
              break;
            }
          }
          if (bestInHole) break;
        }

        if (!hasPlaced) {
          const envW = rw * cellSize;
          const envH = rh * cellSize;
          const radial = Math.sqrt(halfReqW * halfReqW + halfReqH * halfReqH);
          const score = (radial * 13.0) * compactFirstWeight + (envW * envH * 0.44) / compactFirstWeight;
          if (score < bestScore) {
            bestScore = score;
            bestSheetIdx = shIdx;
            bestOx = 0;
            bestOy = 0;
            bestFoot = foot;
            bestGeom = geom;
            bestInHole = false;
          }
          continue;
        }

        // Tier 2: O(gw) Skyline BLF scan with spike-skip + lightweight bitmask concave tuck-down
        const canTuck = sheetHasConcave[shIdx] || !foot.isRect;
        const scanMaxX = maxOx < curMx ? maxOx : curMx;
        const xStep = scanMaxX > 120 ? 2 : 1;
        let lastOy = -1;
        for (let ox = 0; ox <= scanMaxX; ox += xStep) {
          let oy = 0;
          let blockedAt = -1;
          const endX = ox + rw;
          for (let kx = ox; kx < endX; kx++) {
            const sv = sky[kx];
            if (sv > maxOy) { blockedAt = kx; break; }
            if (sv > oy) oy = sv;
          }
          if (blockedAt >= 0) {
            ox = blockedAt;
            continue;
          }
          if (oy === lastOy && ox > 0 && ox < scanMaxX) continue;
          lastOy = oy;
          if (canTuck && oy > 0) {
            const maxDrop = Math.min(oy, 14);
            for (let d = 1; d <= maxDrop; d++) {
              if (bitmaskCollides(grid, wpr, foot, ox, oy - 1)) break;
              oy--;
            }
          }
          const gx2 = ox + rw;
          const gy2 = oy + rh;
          const growsX = gx2 > curMx ? (gx2 - curMx) * cellSize : 0;
          const growsY = gy2 > curMy ? (gy2 - curMy) * cellSize : 0;
          const fitsInside = growsX === 0 && growsY === 0;
          const cx = ox * cellSize;
          const cy = oy * cellSize;
          const envW = (gx2 > curMx ? gx2 : curMx) * cellSize;
          const envH = (gy2 > curMy ? gy2 : curMy) * cellSize;
          const rdx = cx + halfReqW;
          const rdy = cy + halfReqH;
          const radial = Math.sqrt(rdx * rdx + rdy * rdy);
          const bonus = fitsInside ? -partAreaBonus : (growsX + growsY) * 24.0;
          const score = (radial * 13.0) * compactFirstWeight + (cy * 2.1 + cx) + bonus + (envW * envH * 0.44) / compactFirstWeight;
          if (score < bestScore) {
            bestScore = score;
            bestSheetIdx = shIdx;
            bestOx = ox;
            bestOy = oy;
            bestFoot = foot;
            bestGeom = geom;
            bestInHole = false;
          }
        }

        // Always test exact right edge (curMx, 0) to allow horizontal strip growth
        if (curMx <= maxOx) {
          const ox = curMx;
          const oy = 0;
          const gx2 = ox + rw;
          const gy2 = oy + rh;
          const growsX = (gx2 - curMx) * cellSize;
          const growsY = gy2 > curMy ? (gy2 - curMy) * cellSize : 0;
          const cx = ox * cellSize;
          const envW = gx2 * cellSize;
          const envH = (gy2 > curMy ? gy2 : curMy) * cellSize;
          const rdx = cx + halfReqW;
          const radial = Math.sqrt(rdx * rdx + halfReqH * halfReqH);
          const score = (radial * 13.0) * compactFirstWeight + cx + (growsX + growsY) * 24.0 + (envW * envH * 0.44) / compactFirstWeight;
          if (score < bestScore) {
            bestScore = score;
            bestSheetIdx = shIdx;
            bestOx = ox;
            bestOy = oy;
            bestFoot = foot;
            bestGeom = geom;
            bestInHole = false;
          }
        }
      }
      if (bestInHole) break;
    }

    if (bestSheetIdx === -1) {
      bestSheetIdx = sheetCount.length;
      if (maxAllowedSheets > 0 && bestSheetIdx + 1 > maxAllowedSheets) {
        return {
          fitness: 1e12 + (bestSheetIdx + 1) * 1e9,
          rawFitness: 1e12,
          sheetsUsed: bestSheetIdx + 1,
          placements: [],
          partsAreaMm2: 0,
          usedWidthMm: sheetWidth,
          usedHeightMm: sheetHeight,
          utilizationPercent: 0,
          compactEfficiencyPercent: 0,
          contactPerimeterMm: 0,
          totalSheetAreaUsageRatio: 1,
          clusterBoundingBoxWasteRatio: 1,
          clusterBoundingBoxExcessRatio: 10,
          compactnessPenalty: 10,
          compactFirstWeightModifier: compactFirstWeight,
          aborted: true
        };
      }
      getGrid(bestSheetIdx).fill(0);
      sheetSkylines.push(getSkyline(bestSheetIdx));
      sheetHoles.push([]);
      sheetHasConcave.push(false);
      sheetCount.push(0);
      sheetMaxGxs.push(0);
      sheetMaxGys.push(0);
      const pidFb = part._phenoId !== undefined ? part._phenoId : partIdx;
      const cacheKey = "P" + pidFb + "_" + primaryAngle;
      bestGeom = geoCache.get(cacheKey) || rotateAndNormalizePolygon(part.polygon, primaryAngle, partSpacing, part.holes);
      geoCache.set(cacheKey, bestGeom);
      const rKey = cacheKey + "_bm" + cellSize;
      bestFoot = geoCache.get(rKey) || buildRasterFootprint(bestGeom, cellSize);
      geoCache.set(rKey, bestFoot);
      bestOx = 0;
      bestOy = 0;
      bestInHole = false;
    }

    bitmaskStamp(getGrid(bestSheetIdx), wpr, bestFoot, bestOx, bestOy);
    if (!bestInHole) {
      const sky = sheetSkylines[bestSheetIdx];
      const topY = bestOy + bestFoot.rh;
      const endX = bestOx + bestFoot.rw < gw ? bestOx + bestFoot.rw : gw;
      for (let kx = bestOx; kx < endX; kx++) {
        if (topY > sky[kx]) sky[kx] = topY;
      }
      if (endX > sheetMaxGxs[bestSheetIdx]) sheetMaxGxs[bestSheetIdx] = endX;
      if (topY > sheetMaxGys[bestSheetIdx]) sheetMaxGys[bestSheetIdx] = topY;
      if (!bestFoot.isRect) sheetHasConcave[bestSheetIdx] = true;
    }
    if (bestGeom.holes && bestGeom.holes.length > 0) {
      const hList = sheetHoles[bestSheetIdx];
      const hPad = (bestGeom.effectiveGap || 4) * 0.5;
      for (let hi = 0; hi < bestGeom.holes.length; hi++) {
        const bh = bestGeom.holes[hi];
        const hx1 = bestOx + Math.ceil((bh.minX + hPad) * invCell);
        const hy1 = bestOy + Math.ceil((bh.minY + hPad) * invCell);
        const hx2 = bestOx + Math.floor((bh.maxX - hPad) * invCell);
        const hy2 = bestOy + Math.floor((bh.maxY - hPad) * invCell);
        if (hx2 - hx1 >= 2 && hy2 - hy1 >= 2) {
          hList.push({ x: hx1, y: hy1, w: hx2 - hx1, h: hy2 - hy1 });
        }
      }
    }
    sheetCount[bestSheetIdx]++;
    partsAreaMm2 += part.area;
    if (bestSheetIdx === 0) {
      const ux = sheetMargin + (bestOx + bestFoot.rw) * cellSize;
      const uy = sheetMargin + (bestOy + bestFoot.rh) * cellSize;
      if (ux > maxUsedX) maxUsedX = ux;
      if (uy > maxUsedY) maxUsedY = uy;
    }
    const gcx = (bestOx + bestFoot.rw * 0.5) * cellSize;
    const gcy = (bestOy + bestFoot.rh * 0.5) * cellSize;
    gravityMoment += Math.sqrt(gcx * gcx + gcy * gcy) * part.area;
    totalContact += (bestGeom.width + bestGeom.height) * 0.4;
  }

  const sheetsUsed = sheetCount.length;
  const totalSheetArea = Math.max(1, sheetsUsed * sheetWidth * sheetHeight);
  const usedW = Math.min(sheetWidth, Math.max(1, maxUsedX));
  const usedH = Math.min(sheetHeight, Math.max(1, maxUsedY));
  const usedBoxArea = Math.max(partsAreaMm2, usedW * usedH);
  const utilizationPercent = Number(Math.min(100, (partsAreaMm2 / totalSheetArea) * 100).toFixed(1));
  const compactEfficiencyPercent = Number(Math.min(100, (partsAreaMm2 / usedBoxArea) * 100).toFixed(1));
  const clusterBoundingBoxWasteRatio = Math.max(0, 1 - partsAreaMm2 / usedBoxArea);
  const clusterBoundingBoxExcessRatio = Math.max(0, (usedBoxArea - partsAreaMm2) / Math.max(1, partsAreaMm2));
  const totalSheetAreaUsageRatio = Math.max(0, (totalSheetArea - partsAreaMm2) / totalSheetArea);
  const gravNorm = gravityMoment / Math.max(1, partsAreaMm2);
  const usedBoxPerim = 2 * (usedW + usedH);
  const idealPerim = 4 * Math.sqrt(Math.max(1, partsAreaMm2));
  const compactnessPenalty = Math.max(0, (usedBoxPerim - idealPerim) / Math.max(1, idealPerim));

  const fitness =
    sheetsUsed * sheetWidth * sheetHeight +
    usedBoxArea * 0.08 * compactFirstWeight +
    gravNorm * 45.0 * compactFirstWeight +
    clusterBoundingBoxWasteRatio * 24000 * compactFirstWeight -
    totalContact * 3.0;

  const result = {
    fitness,
    rawFitness: fitness,
    sheetsUsed,
    placements: [],
    partsAreaMm2: Math.round(partsAreaMm2),
    usedWidthMm: Math.round(usedW),
    usedHeightMm: Math.round(usedH),
    utilizationPercent,
    compactEfficiencyPercent,
    contactPerimeterMm: Math.round(totalContact),
    totalSheetAreaUsageRatio,
    clusterBoundingBoxWasteRatio,
    clusterBoundingBoxExcessRatio,
    compactnessPenalty,
    compactFirstWeightModifier: compactFirstWeight,
    isCoarseScreen: true
  };
  if (evalCache && evalCache.size < 1024) {
    evalCache.set(chromKey, result);
  }
  return result;
}

function evaluateChromosomeNFP(chromosome, parts, config, geoCache, evalCache) {
  const seq = chromosome.sequence;
  const rots = chromosome.rotations;
  const isCoarse = Boolean(config.coarseMode);
  const baseKey = buildCanonicalPhenotypeKey(seq, rots, parts, config.allowRotation90);
  const chromKey = (isCoarse ? "C:" : "F:") + baseKey;
  if (evalCache && evalCache.has(chromKey)) {
    return evalCache.get(chromKey);
  }
  if (isCoarse) {
    return evaluateChromosomeRasterCoarse(chromosome, parts, config, geoCache, evalCache, chromKey);
  }

  const sheetWidth = config.sheetWidth;
  const sheetHeight = config.sheetHeight;
  const sheetMargin = config.sheetMargin;
  const partSpacing = config.partSpacing;
  const prioritizeCompactness = config.prioritizeCompactness;
  const compactFirstWeight = Math.max(
    1.0,
    Number(config.compactFirstWeightModifier) || (prioritizeCompactness ? 2.85 : 1.75)
  );

  const usableW = Math.max(20, sheetWidth - sheetMargin * 2);
  const usableH = Math.max(20, sheetHeight - sheetMargin * 2);
  const sheetGapMm = 100; // Mirrors MULTI_SHEET_GAP_MM (kept literal for serialized Blob Worker scope)

  // Stage-2 exact conservative outer bitmask grid (cellSize = 10..14mm, 0 false negatives!)
  const oCell = Math.max(10, Math.min(14, Math.round(Math.max(usableW, usableH) / 96)));
  const invOCell = 1 / oCell;
  const oGw = Math.max(16, Math.ceil(usableW * invOCell) + 2);
  const oGh = Math.max(16, Math.ceil(usableH * invOCell) + 2);
  const oWpr = Math.ceil(oGw / 32) + 2;
  const oWords = oGh * oWpr;
  // Stage-2b razor-sharp shift-safe inner bitmask grid (cellSize = 6..8mm, 0 false positives, fits in L1 cache!)
  const iCell = Math.max(6, Math.min(8, Math.round(Math.max(usableW, usableH) / 160)));
  const invICell = 1 / iCell;
  const iGw = Math.max(16, Math.ceil(usableW * invICell) + 2);
  const iGh = Math.max(16, Math.ceil(usableH * invICell) + 2);
  const iWpr = Math.ceil(iGw / 32) + 2;
  const iWords = iGh * iWpr;
  const getOuterGrid = (shIdx) => {
    while (outerGridPool.length <= shIdx) outerGridPool.push(new Uint32Array(oWords));
    const g = outerGridPool[shIdx];
    if (g.length !== oWords) {
      const ng = new Uint32Array(oWords);
      outerGridPool[shIdx] = ng;
      return ng;
    }
    return g;
  };
  const getInnerGrid = (shIdx) => {
    while (innerGridPool.length <= shIdx) innerGridPool.push(new Uint32Array(iWords));
    const g = innerGridPool[shIdx];
    if (g.length !== iWords) {
      const ng = new Uint32Array(iWords);
      innerGridPool[shIdx] = ng;
      return ng;
    }
    return g;
  };
  getOuterGrid(0).fill(0);
  getInnerGrid(0).fill(0);
  const sheetMetaMaxX = [0];
  const sheetMetaMaxY = [0];
  const sheetMetaConcave = [false];
  const getOuterFoot = (pid, angle, geom) => {
    const oKey = "P" + pid + "_" + angle + "_ob" + oCell;
    let of = geoCache.get(oKey);
    if (!of) {
      of = buildConservativeOuterFootprint(geom, oCell);
      geoCache.set(oKey, of);
    }
    return of;
  };
  const ensureInnerOracle = (pid, angle, geom) => {
    const iKey = "P" + pid + "_" + angle + "_in" + iCell;
    let entry = geoCache.get(iKey);
    if (!entry) {
      entry = buildInnerOracleAndCoreRect(geom, iCell);
      geoCache.set(iKey, entry);
      if (entry.coreRect && !geom.coreRect) geom.coreRect = entry.coreRect;
    }
    return entry;
  };

  const sheets = [[]];
  const placements = [];
  let partsAreaMm2 = 0;
  let totalContactPerimeterMm = 0;
  let maxUsedX = 0;
  let maxUsedY = 0;
  let gravityMomentSum = 0;
  const nearBuf = [];
  const nearSubBuf = [];
  const preTuckSteps = [6.0];
  const preTuckStepsConcave = [6.0, 2.0];
  const relocTuckSteps = [6.0, 2.0];
  const relocPolishSteps = [6.0, 2.0, 0.5, 0.25];

  // ============================================================================
  // 3-Mode Concave Lattice Tiling:
  //   (a) Same-Axis Grid (baseline)
  //   (b) Opposing-Pair Lattice (0/180 & 90/270)
  //   (c) Staggered Brick / Zipper Rows & Columns (0/180 & 90/270)
  // For mixed jobs, non-lattice parts (large & holed first) are placed FIRST so
  // repeated concave groups fill remaining open pockets on sheet 1 seamlessly.
  // ============================================================================
  const latticePlacedSet = new Set();
  const deferredLatticeGroups = [];
  const preLatticeBlfSet = new Set();
  let runLatticeAfterBlf = false;

  const stampLatticeItem = (shIdx, partIdx, x, y, geom, angleDeg, outerFoot, innerFoot) => {
    const placedOnTargetSheet = sheets[shIdx];
    const worldPoly = new Array(geom.vertices.length);
    for (let i = 0; i < geom.vertices.length; i++) {
      worldPoly[i] = { x: geom.vertices[i].x + x, y: geom.vertices[i].y + y };
    }
    const rawWorldPoly = new Array(geom.rawVertices.length);
    for (let i = 0; i < geom.rawVertices.length; i++) {
      rawWorldPoly[i] = { x: geom.rawVertices[i].x + x, y: geom.rawVertices[i].y + y };
    }
    const worldHoles = [];
    if (geom.holes && geom.holes.length > 0) {
      for (let hIdx = 0; hIdx < geom.holes.length; hIdx++) {
        const bh = geom.holes[hIdx];
        worldHoles.push({
          poly: bh.poly.map((pt) => ({ x: pt.x + x, y: pt.y + y })),
          minX: bh.minX + x,
          minY: bh.minY + y,
          maxX: bh.maxX + x,
          maxY: bh.maxY + y
        });
      }
    }
    const placementRecordIdx = placements.length;
    placedOnTargetSheet.push({
      x,
      y,
      w: geom.width,
      h: geom.height,
      isAxisAlignedRect: geom.isAxisAlignedRect,
      fillRatio: geom.fillRatio || 1,
      edgeBounds: geom.edgeBounds,
      rawEdgeBounds: geom.rawEdgeBounds,
      worldPoly,
      rawWorldPoly,
      worldHoles,
      geom,
      innerFoot,
      outerFoot,
      nestedInParentIdx: -1,
      isLatticePairMember: true,
      partIdx,
      placementRecordIdx
    });
    if (x + geom.width > sheetMetaMaxX[shIdx]) sheetMetaMaxX[shIdx] = x + geom.width;
    if (y + geom.height > sheetMetaMaxY[shIdx]) sheetMetaMaxY[shIdx] = y + geom.height;
    if (!geom.isAxisAlignedRect) sheetMetaConcave[shIdx] = true;
    const sx = x > 0 ? (x * invOCell) | 0 : 0;
    const sy = y > 0 ? (y * invOCell) | 0 : 0;
    if (outerFoot && sx + outerFoot.rw <= oGw && sy + outerFoot.rh <= oGh) {
      bitmaskStamp(getOuterGrid(shIdx), oWpr, outerFoot, sx, sy);
    }
    if (innerFoot) {
      const isx = x > 0 ? (x * invICell) | 0 : 0;
      const isy = y > 0 ? (y * invICell) | 0 : 0;
      if (isx + innerFoot.rw <= iGw && isy + innerFoot.rh <= iGh) {
        bitmaskStamp(getInnerGrid(shIdx), iWpr, innerFoot, isx, isy);
      }
    }
    const sheetOffsetX = shIdx * (sheetWidth + sheetGapMm);
    const pivotOffsetX = Number.isFinite(geom.originOffsetX) ? geom.originOffsetX : geom.width * 0.5;
    const pivotOffsetY = Number.isFinite(geom.originOffsetY) ? geom.originOffsetY : geom.height * 0.5;
    const part = parts[partIdx];
    placements.push({
      id: part.id,
      originalIndex: part.originalIndex,
      sheetIndex: shIdx,
      xMm: sheetOffsetX + sheetMargin + x + pivotOffsetX,
      yMm: sheetMargin + y + pivotOffsetY,
      widthMm: geom.rawWidth,
      heightMm: geom.rawHeight,
      rotationDeg: ((angleDeg % 360) + 360) % 360,
      signature: part.signature
    });
    partsAreaMm2 += part.area;
    totalContactPerimeterMm += computeContactPerimeter(placedOnTargetSheet, x, y, geom.width, geom.height, usableW, usableH);
    latticePlacedSet.add(partIdx);
  };

  const ensureSheetReady = (shIdx) => {
    while (sheets.length <= shIdx) {
      sheets.push([]);
      getOuterGrid(sheets.length - 1).fill(0);
      getInnerGrid(sheets.length - 1).fill(0);
      sheetMetaMaxX.push(0);
      sheetMetaMaxY.push(0);
      sheetMetaConcave.push(false);
    }
  };

  const placeLatticeGroup = (grp, allowPocketSkip) => {
    const { groupIds, pid, chosen } = grp;
    const footAO = getOuterFoot(pid, chosen.angA, chosen.gA);
    const footAI = ensureInnerOracle(pid, chosen.angA, chosen.gA).innerFoot;
    const footBO = getOuterFoot(pid, chosen.angB, chosen.gB);
    const footBI = ensureInnerOracle(pid, chosen.angB, chosen.gB).innerFoot;

    const itemFitsOnSheet = (shIdx, x, y, geom) => {
      if (x < -0.01 || y < -0.01 || x + geom.width > usableW + 0.01 || y + geom.height > usableH + 0.01) return false;
      const cx = x < 0 ? 0 : x;
      const cy = y < 0 ? 0 : y;
      const shList = sheets[shIdx];
      for (let q = 0; q < shList.length; q++) {
        const pl = shList[q];
        if (polygonsCollide(pl, cx, cy, geom.width, geom.height, geom)) return false;
      }
      return true;
    };

    if (chosen.mode === "brick") {
      const isHoriz = chosen.isHorizontalAxis;
      const strideX = chosen.strideX;
      const strideY = chosen.strideY;
      const shift = chosen.shift;
      const maxDim = Math.max(chosen.gA.width, chosen.gA.height, chosen.gB.width, chosen.gB.height);
      const colLimit = Math.max(1, Math.floor((usableW + maxDim) / Math.max(1, strideX)) + 2);
      const rowLimit = Math.max(1, Math.floor((usableH + maxDim) / Math.max(1, strideY)) + 2);

      let nextIdx = 0;
      let curSheet = 0;
      let guardSheets = 0;
      while (nextIdx < groupIds.length && guardSheets++ < 64) {
        ensureSheetReady(curSheet);
        if (isHoriz) {
          for (let r = 0; r < rowLimit && nextIdx < groupIds.length; r++) {
            const isOdd = (r & 1) === 1;
            const g = isOdd ? chosen.gB : chosen.gA;
            const ang = isOdd ? chosen.angB : chosen.angA;
            const fO = isOdd ? footBO : footAO;
            const fI = isOdd ? footBI : footAI;
            const y = r * strideY;
            if (y + g.height > usableH + 0.01) break;
            const xOff = isOdd ? shift : 0;
            for (let c = -1; c < colLimit && nextIdx < groupIds.length; c++) {
              const x = c * strideX + xOff;
              if (x < -0.01) continue;
              if (x + g.width > usableW + 0.01) break;
              if (!itemFitsOnSheet(curSheet, x, y, g)) continue;
              stampLatticeItem(curSheet, groupIds[nextIdx++], Math.max(0, x), Math.max(0, y), g, ang, fO, fI);
            }
          }
        } else {
          for (let c = 0; c < colLimit && nextIdx < groupIds.length; c++) {
            const isOdd = (c & 1) === 1;
            const g = isOdd ? chosen.gB : chosen.gA;
            const ang = isOdd ? chosen.angB : chosen.angA;
            const fO = isOdd ? footBO : footAO;
            const fI = isOdd ? footBI : footAI;
            const x = c * strideX;
            if (x + g.width > usableW + 0.01) break;
            const yOff = isOdd ? shift : 0;
            for (let r = -1; r < rowLimit && nextIdx < groupIds.length; r++) {
              const y = r * strideY + yOff;
              if (y < -0.01) continue;
              if (y + g.height > usableH + 0.01) break;
              if (!itemFitsOnSheet(curSheet, x, y, g)) continue;
              stampLatticeItem(curSheet, groupIds[nextIdx++], Math.max(0, x), Math.max(0, y), g, ang, fO, fI);
            }
          }
        }
        if (!allowPocketSkip && nextIdx === 0 && sheets[curSheet].length > 0) {
          curSheet++;
          continue;
        }
        curSheet++;
      }
      return;
    }

    // Opposing-Pair Lattice stamping (with full pocket scanning in mixed jobs!)
    const isColZipper = !chosen.isHorizontalAxis && chosen.angA === 90 && chosen.angB === 270;
    const pairCount = Math.floor(groupIds.length / 2);
    const hasOdd = groupIds.length % 2 === 1;
    let curSheet = 0;
    let startCol = 0;
    let startRow = 0;
    let rowOffsetY = 0;
    if (!allowPocketSkip && sheets[curSheet] && sheets[curSheet].length > 0) {
      rowOffsetY = sheetMetaMaxY[curSheet] + 0.5;
    }

    for (let pi = 0; pi < pairCount; pi++) {
      const idxA = groupIds[pi * 2];
      const idxB = groupIds[pi * 2 + 1];
      let placedPair = false;
      let guard = 0;
      while (!placedPair && guard++ < 4096) {
        ensureSheetReady(curSheet);
        const ox = startCol * chosen.pairPitchX;
        const oy = rowOffsetY + startRow * chosen.pairPitchY;
        if (isColZipper) {
          if (oy + chosen.pairH > usableH) {
            startRow = 0;
            startCol++;
            continue;
          }
          if (ox + chosen.pairW > usableW) {
            curSheet++;
            startCol = 0;
            startRow = 0;
            rowOffsetY = !allowPocketSkip && sheets[curSheet] && sheets[curSheet].length > 0 ? sheetMetaMaxY[curSheet] + 0.5 : 0;
            continue;
          }
        } else {
          if (ox + chosen.pairW > usableW) {
            startCol = 0;
            startRow++;
            continue;
          }
          if (oy + chosen.pairH > usableH) {
            curSheet++;
            startCol = 0;
            startRow = 0;
            rowOffsetY = !allowPocketSkip && sheets[curSheet] && sheets[curSheet].length > 0 ? sheetMetaMaxY[curSheet] + 0.5 : 0;
            continue;
          }
        }
        const ax = ox + chosen.aX;
        const ay = oy + chosen.aY;
        const bx = ox + chosen.bX;
        const by = oy + chosen.bY;
        if (!itemFitsOnSheet(curSheet, ax, ay, chosen.gA) || !itemFitsOnSheet(curSheet, bx, by, chosen.gB)) {
          if (isColZipper) startRow++;
          else startCol++;
          continue;
        }
        stampLatticeItem(curSheet, idxA, ax, ay, chosen.gA, chosen.angA, footAO, footAI);
        stampLatticeItem(curSheet, idxB, bx, by, chosen.gB, chosen.angB, footBO, footBI);
        if (isColZipper) startRow++;
        else startCol++;
        placedPair = true;
      }
    }

    if (hasOdd) {
      const oddIdx = groupIds[groupIds.length - 1];
      let oddPlaced = false;
      let guard = 0;
      while (!oddPlaced && guard++ < 256) {
        ensureSheetReady(curSheet);
        const ox = startCol * chosen.pairPitchX;
        const oy = rowOffsetY + startRow * chosen.pairPitchY;
        const ax = ox + chosen.aX;
        const ay = oy + chosen.aY;
        if (ax + chosen.gA.width > usableW || ay + chosen.gA.height > usableH) {
          if (isColZipper) {
            if (ay + chosen.gA.height > usableH) { startRow = 0; startCol++; continue; }
            curSheet++; startCol = 0; startRow = 0;
            rowOffsetY = !allowPocketSkip && sheets[curSheet] && sheets[curSheet].length > 0 ? sheetMetaMaxY[curSheet] + 0.5 : 0;
            continue;
          }
          if (ax + chosen.gA.width > usableW) { startCol = 0; startRow++; continue; }
          curSheet++; startCol = 0; startRow = 0;
          rowOffsetY = !allowPocketSkip && sheets[curSheet] && sheets[curSheet].length > 0 ? sheetMetaMaxY[curSheet] + 0.5 : 0;
          continue;
        }
        if (!itemFitsOnSheet(curSheet, ax, ay, chosen.gA)) {
          if (isColZipper) startRow++;
          else startCol++;
          continue;
        }
        stampLatticeItem(curSheet, oddIdx, ax, ay, chosen.gA, chosen.angA, footAO, footAI);
        oddPlaced = true;
      }
    }
  };

  if (config.allowRotation90) {
    const makePlacedProbe = (g, px, py) => {
      const wp = new Array(g.vertices.length);
      for (let i = 0; i < g.vertices.length; i++) {
        wp[i] = { x: g.vertices[i].x + px, y: g.vertices[i].y + py };
      }
      const rwp = new Array(g.rawVertices.length);
      for (let i = 0; i < g.rawVertices.length; i++) {
        rwp[i] = { x: g.rawVertices[i].x + px, y: g.rawVertices[i].y + py };
      }
      return {
        x: px,
        y: py,
        w: g.width,
        h: g.height,
        isAxisAlignedRect: g.isAxisAlignedRect,
        fillRatio: g.fillRatio || 1,
        edgeBounds: g.edgeBounds,
        rawEdgeBounds: g.rawEdgeBounds,
        worldPoly: wp,
        rawWorldPoly: rwp,
        worldHoles: [],
        geom: g
      };
    };

    const getCachedGeom = (pid, partObj, ang) => {
      const ck = "P" + pid + "_" + ang;
      let g = geoCache.get(ck);
      if (!g) {
        g = rotateAndNormalizePolygon(partObj.polygon, ang, partSpacing, partObj.holes);
        geoCache.set(ck, g);
      }
      return g;
    };

    const pairCollides = (g1, x1, y1, g2, x2, y2) => {
      const pr = makePlacedProbe(g1, x1, y1);
      return polygonsCollide(pr, x2, y2, g2.width, g2.height, g2);
    };

    const refineAxis = (gFix, xFix, yFix, gMov, baseX, baseY, dirX, dirY, startFree) => {
      let hi = startFree;
      if (pairCollides(gFix, xFix, yFix, gMov, baseX + dirX * hi, baseY + dirY * hi)) return null;
      let probe = hi;
      while (probe - 6 >= 0 && !pairCollides(gFix, xFix, yFix, gMov, baseX + dirX * (probe - 6), baseY + dirY * (probe - 6))) {
        probe -= 6;
      }
      hi = probe;
      let lo = Math.max(0, probe - 6);
      while (hi - lo > 0.25) {
        const mid = (lo + hi) * 0.5;
        if (!pairCollides(gFix, xFix, yFix, gMov, baseX + dirX * mid, baseY + dirY * mid)) hi = mid;
        else lo = mid;
      }
      return hi;
    };

    const pairConfigClear = (pairA, pairB, gA, gB, shiftX, shiftY) => {
      if (pairCollides(gA, pairA.x, pairA.y, gA, pairA.x + shiftX, pairA.y + shiftY)) return false;
      if (pairCollides(gA, pairA.x, pairA.y, gB, pairB.x + shiftX, pairB.y + shiftY)) return false;
      if (pairCollides(gB, pairB.x, pairB.y, gA, pairA.x + shiftX, pairA.y + shiftY)) return false;
      if (pairCollides(gB, pairB.x, pairB.y, gB, pairB.x + shiftX, pairB.y + shiftY)) return false;
      return true;
    };

    const computeBestLatticeForAngles = (partObj, pid, angA, angB, isHorizontalAxis) => {
      const gA = getCachedGeom(pid, partObj, angA);
      const gB = getCachedGeom(pid, partObj, angB);
      if (gA.width > usableW || gA.height > usableH || gB.width > usableW || gB.height > usableH) return null;

      let best = null;
      const latSpan = isHorizontalAxis ? gA.height : gA.width;
      const latSteps = [0, -0.1, 0.1, -0.25, 0.25, -0.4, 0.4, -0.55, 0.55];
      const maxReachPrimary = isHorizontalAxis ? gA.width + gB.width + 2 : gA.height + gB.height + 2;

      for (let li = 0; li < latSteps.length; li++) {
        const latOff = latSteps[li] * latSpan;
        const baseX = isHorizontalAxis ? 0 : latOff;
        const baseY = isHorizontalAxis ? latOff : 0;
        const dirX = isHorizontalAxis ? 1 : 0;
        const dirY = isHorizontalAxis ? 0 : 1;

        const dPos = refineAxis(gA, 0, 0, gB, baseX, baseY, dirX, dirY, maxReachPrimary);
        if (dPos === null) continue;
        const rawBx = baseX + dirX * dPos;
        const rawBy = baseY + dirY * dPos;
        const minX = Math.min(0, rawBx);
        const minY = Math.min(0, rawBy);
        const maxX = Math.max(gA.width, rawBx + gB.width);
        const maxY = Math.max(gA.height, rawBy + gB.height);
        const pW = maxX - minX;
        const pH = maxY - minY;
        if (pW > usableW || pH > usableH) continue;

        const aX = -minX;
        const aY = -minY;
        const bX = rawBx - minX;
        const bY = rawBy - minY;
        const pA = { x: aX, y: aY };
        const pB = { x: bX, y: bY };

        let pairPitchX = pW + 0.5;
        let pairPitchY = pH + 0.5;
        if (!isHorizontalAxis) {
          let hiY = pH + 1;
          let loY = Math.max(10, Math.min(gA.height, gB.height) * 0.4);
          while (!pairConfigClear(pA, pB, gA, gB, 0, hiY)) hiY += 4;
          let probeY = hiY;
          while (probeY - 6 >= loY && pairConfigClear(pA, pB, gA, gB, 0, probeY - 6)) probeY -= 6;
          hiY = probeY;
          loY = Math.max(loY, probeY - 6);
          while (hiY - loY > 0.25) {
            const mid = (loY + hiY) * 0.5;
            if (pairConfigClear(pA, pB, gA, gB, 0, mid)) hiY = mid;
            else loY = mid;
          }
          pairPitchY = hiY;

          const horizAndDiagClear = (sx) =>
            pairConfigClear(pA, pB, gA, gB, sx, 0) &&
            pairConfigClear(pA, pB, gA, gB, sx, pairPitchY) &&
            pairConfigClear(pA, pB, gA, gB, sx, -pairPitchY);
          let hiX = pW + 1;
          let loX = Math.max(10, Math.min(gA.width, gB.width) * 0.4);
          while (!horizAndDiagClear(hiX)) hiX += 4;
          let probeX = hiX;
          while (probeX - 6 >= loX && horizAndDiagClear(probeX - 6)) probeX -= 6;
          hiX = probeX;
          loX = Math.max(loX, probeX - 6);
          while (hiX - loX > 0.25) {
            const mid = (loX + hiX) * 0.5;
            if (horizAndDiagClear(mid)) hiX = mid;
            else loX = mid;
          }
          pairPitchX = hiX;
        } else {
          let hiX = pW + 1;
          let loX = Math.max(10, Math.min(gA.width, gB.width) * 0.4);
          while (!pairConfigClear(pA, pB, gA, gB, hiX, 0)) hiX += 4;
          let probeX = hiX;
          while (probeX - 6 >= loX && pairConfigClear(pA, pB, gA, gB, probeX - 6, 0)) probeX -= 6;
          hiX = probeX;
          loX = Math.max(loX, probeX - 6);
          while (hiX - loX > 0.25) {
            const mid = (loX + hiX) * 0.5;
            if (pairConfigClear(pA, pB, gA, gB, mid, 0)) hiX = mid;
            else loX = mid;
          }
          pairPitchX = hiX;

          const vertAndDiagClear = (sy) =>
            pairConfigClear(pA, pB, gA, gB, 0, sy) &&
            pairConfigClear(pA, pB, gA, gB, pairPitchX, sy) &&
            pairConfigClear(pA, pB, gA, gB, -pairPitchX, sy);
          let hiY = pH + 1;
          let loY = Math.max(10, Math.min(gA.height, gB.height) * 0.4);
          while (!vertAndDiagClear(hiY)) hiY += 4;
          let probeY = hiY;
          while (probeY - 6 >= loY && vertAndDiagClear(probeY - 6)) probeY -= 6;
          hiY = probeY;
          loY = Math.max(loY, probeY - 6);
          while (hiY - loY > 0.25) {
            const mid = (loY + hiY) * 0.5;
            if (vertAndDiagClear(mid)) hiY = mid;
            else loY = mid;
          }
          pairPitchY = hiY;
        }

        const cols = Math.floor((usableW - pW) / Math.max(1, pairPitchX)) + 1;
        const rows = Math.floor((usableH - pH) / Math.max(1, pairPitchY)) + 1;
        if (cols < 1 || rows < 1) continue;
        const effArea = pairPitchX * pairPitchY;
        const isFlush = Math.abs(latSteps[li]) < 0.001;
        const pFill = (partObj.area || 0) / Math.max(1, (partObj.width || 1) * (partObj.height || 1));
        const pAsp = Math.max(partObj.width || 1, partObj.height || 1) / Math.max(1, Math.min(partObj.width || 1, partObj.height || 1));
        const isTopperLike = Boolean(partObj.isTopper) || (pFill < 0.62 && pAsp >= 1.15);
        const flushTol = isTopperLike ? 0.08 : 0.02;
        const isBetter =
          !best ||
          (isFlush && !best.isFlush
            ? effArea <= best.pairEffectiveArea * (1 + flushTol)
            : !isFlush && best.isFlush
              ? effArea < best.pairEffectiveArea * (1 - flushTol)
              : effArea < best.pairEffectiveArea);
        if (isBetter) {
          best = {
            mode: "pair",
            angA,
            angB,
            gA,
            gB,
            aX,
            aY,
            bX,
            bY,
            pairW: pW,
            pairH: pH,
            pairPitchX,
            pairPitchY,
            pairEffectiveArea: effArea,
            cols,
            rows,
            capacityParts: cols * rows * 2,
            isFlush,
            isHorizontalAxis
          };
        }
      }
      return best;
    };

    const computeBestStaggeredBrick = (partObj, pid, angA, angB, isHorizontalAxis) => {
      const gA = getCachedGeom(pid, partObj, angA);
      const gB = getCachedGeom(pid, partObj, angB);
      if (gA.width > usableW || gA.height > usableH || gB.width > usableW || gB.height > usableH) return null;

      const shiftFracs = [0.15, 0.25, 0.35, 0.5, 0.65, 0.75, 0.85];
      let best = null;

      if (isHorizontalAxis) {
        let strideX = Math.max(gA.width, gB.width) + partSpacing + 1;
        const minStrideX = Math.max(10, Math.max(gA.width, gB.width) * 0.65);
        let probe = strideX;
        while (probe - 6 >= minStrideX &&
               !pairCollides(gA, 0, 0, gA, probe - 6, 0) &&
               !pairCollides(gB, 0, 0, gB, probe - 6, 0)) {
          probe -= 6;
        }
        let hiX = probe, loX = Math.max(minStrideX, probe - 6);
        while (hiX - loX > 0.5) {
          const mid = (loX + hiX) * 0.5;
          if (!pairCollides(gA, 0, 0, gA, mid, 0) && !pairCollides(gB, 0, 0, gB, mid, 0)) hiX = mid;
          else loX = mid;
        }
        strideX = hiX;

        for (let si = 0; si < shiftFracs.length; si++) {
          const shift = shiftFracs[si] * strideX;
          const brickClear = (sy) => {
            if (pairCollides(gA, 0, 0, gB, shift, sy)) return false;
            if (pairCollides(gA, 0, 0, gB, shift - strideX, sy)) return false;
            if (pairCollides(gA, 0, 0, gB, shift + strideX, sy)) return false;
            if (pairCollides(gB, shift, sy, gA, 0, sy * 2)) return false;
            if (pairCollides(gB, shift, sy, gA, strideX, sy * 2)) return false;
            if (pairCollides(gB, shift, sy, gA, -strideX, sy * 2)) return false;
            if (pairCollides(gA, 0, 0, gA, 0, sy * 2)) return false;
            if (pairCollides(gA, 0, 0, gA, strideX, sy * 2)) return false;
            if (pairCollides(gA, 0, 0, gA, -strideX, sy * 2)) return false;
            if (pairCollides(gB, shift, sy, gB, shift, sy * 3)) return false;
            if (pairCollides(gB, shift, sy, gB, shift + strideX, sy * 3)) return false;
            if (pairCollides(gB, shift, sy, gB, shift - strideX, sy * 3)) return false;
            return true;
          };
          const loBase = Math.max(10, Math.min(gA.height, gB.height) * 0.45);
          let hiY = Math.max(gA.height, gB.height) + partSpacing + 2;
          let guardY = 0;
          while (!brickClear(hiY) && guardY++ < 20) hiY += 6;
          if (!brickClear(hiY)) continue;
          let py = hiY;
          while (py - 6 >= loBase && brickClear(py - 6)) py -= 6;
          hiY = py;
          let loY = Math.max(loBase, py - 6);
          while (hiY - loY > 0.5) {
            const mid = (loY + hiY) * 0.5;
            if (brickClear(mid)) hiY = mid;
            else loY = mid;
          }
          const strideY = hiY;
          const rows = Math.floor((usableH - Math.max(gA.height, gB.height)) / Math.max(1, strideY)) + 1;
          const colsEven = Math.floor((usableW - gA.width) / Math.max(1, strideX)) + 1;
          const colsOdd = Math.max(0, Math.floor((usableW - shift - gB.width) / Math.max(1, strideX)) + 1);
          const evenRows = Math.ceil(rows / 2);
          const oddRows = Math.floor(rows / 2);
          const capacityParts = evenRows * colsEven + oddRows * colsOdd;
          const effArea = strideX * strideY * 2;
          if (capacityParts >= 2 && (!best || effArea < best.pairEffectiveArea)) {
            best = {
              mode: "brick",
              angA,
              angB,
              gA,
              gB,
              strideX,
              strideY,
              shift,
              pairEffectiveArea: effArea,
              capacityParts,
              isFlush: true,
              isHorizontalAxis: true
            };
          }
        }
      } else {
        let strideY = Math.max(gA.height, gB.height) + partSpacing + 1;
        const minStrideY = Math.max(10, Math.max(gA.height, gB.height) * 0.65);
        let probe = strideY;
        while (probe - 6 >= minStrideY &&
               !pairCollides(gA, 0, 0, gA, 0, probe - 6) &&
               !pairCollides(gB, 0, 0, gB, 0, probe - 6)) {
          probe -= 6;
        }
        let hiY = probe, loY = Math.max(minStrideY, probe - 6);
        while (hiY - loY > 0.5) {
          const mid = (loY + hiY) * 0.5;
          if (!pairCollides(gA, 0, 0, gA, 0, mid) && !pairCollides(gB, 0, 0, gB, 0, mid)) hiY = mid;
          else loY = mid;
        }
        strideY = hiY;

        for (let si = 0; si < shiftFracs.length; si++) {
          const shift = shiftFracs[si] * strideY;
          const brickClear = (sx) => {
            if (pairCollides(gA, 0, 0, gB, sx, shift)) return false;
            if (pairCollides(gA, 0, 0, gB, sx, shift - strideY)) return false;
            if (pairCollides(gA, 0, 0, gB, sx, shift + strideY)) return false;
            if (pairCollides(gB, sx, shift, gA, sx * 2, 0)) return false;
            if (pairCollides(gB, sx, shift, gA, sx * 2, strideY)) return false;
            if (pairCollides(gB, sx, shift, gA, sx * 2, -strideY)) return false;
            if (pairCollides(gA, 0, 0, gA, sx * 2, 0)) return false;
            if (pairCollides(gA, 0, 0, gA, sx * 2, strideY)) return false;
            if (pairCollides(gA, 0, 0, gA, sx * 2, -strideY)) return false;
            if (pairCollides(gB, sx, shift, gB, sx * 3, shift)) return false;
            if (pairCollides(gB, sx, shift, gB, sx * 3, shift + strideY)) return false;
            if (pairCollides(gB, sx, shift, gB, sx * 3, shift - strideY)) return false;
            return true;
          };
          const loBase = Math.max(10, Math.min(gA.width, gB.width) * 0.45);
          let hiX = Math.max(gA.width, gB.width) + partSpacing + 2;
          let guardX = 0;
          while (!brickClear(hiX) && guardX++ < 20) hiX += 6;
          if (!brickClear(hiX)) continue;
          let px = hiX;
          while (px - 6 >= loBase && brickClear(px - 6)) px -= 6;
          hiX = px;
          let loX = Math.max(loBase, px - 6);
          while (hiX - loX > 0.5) {
            const mid = (loX + hiX) * 0.5;
            if (brickClear(mid)) hiX = mid;
            else loX = mid;
          }
          const strideX = hiX;
          const cols = Math.floor((usableW - Math.max(gA.width, gB.width)) / Math.max(1, strideX)) + 1;
          const rowsEven = Math.floor((usableH - gA.height) / Math.max(1, strideY)) + 1;
          const rowsOdd = Math.max(0, Math.floor((usableH - shift - gB.height) / Math.max(1, strideY)) + 1);
          const evenCols = Math.ceil(cols / 2);
          const oddCols = Math.floor(cols / 2);
          const capacityParts = evenCols * rowsEven + oddCols * rowsOdd;
          const effArea = strideX * strideY * 2;
          if (capacityParts >= 2 && (!best || effArea < best.pairEffectiveArea)) {
            best = {
              mode: "brick",
              angA,
              angB,
              gA,
              gB,
              strideX,
              strideY,
              shift,
              pairEffectiveArea: effArea,
              capacityParts,
              isFlush: true,
              isHorizontalAxis: false
            };
          }
        }
      }
      return best;
    };

    const sigGroups = new Map();
    for (let sIdx = 0; sIdx < seq.length; sIdx++) {
      const partIdx = seq[sIdx];
      const part = parts[partIdx];
      if (!part || !part.polygon || part.polygon.length < 3) continue;
      const fill = (part.area || 0) / Math.max(1, (part.width || 1) * (part.height || 1));
      if (!(fill < 0.78 || part.isTopper)) continue;
      const poly = part.polygon;
      let perim = 0;
      for (let pi = 0; pi < poly.length; pi++) {
        const a = poly[pi];
        const b = poly[(pi + 1) % poly.length];
        perim += Math.hypot(b.x - a.x, b.y - a.y);
      }
      const gKey = part.signature || (
        "GEO:" +
        Math.round((part.width || 0) * 2) + "x" +
        Math.round((part.height || 0) * 2) + ":" +
        Math.round(part.area || 0) + ":" +
        Math.round(perim) + ":" +
        poly.length + ":" +
        (part.holes ? part.holes.length : 0) + ":" +
        (part.isTopper ? 1 : 0)
      );
      if (!sigGroups.has(gKey)) sigGroups.set(gKey, []);
      sigGroups.get(gKey).push(partIdx);
    }

    const latticeCache = new Map();
    let totalQualifiedCount = 0;
    sigGroups.forEach((groupIds, gKey) => {
      if (groupIds.length < 2) return;
      const repIdx = groupIds[0];
      const repPart = parts[repIdx];
      const pid = repPart._phenoId !== undefined ? repPart._phenoId : repIdx;

      let chosen = latticeCache.get(gKey);
      if (chosen === undefined) {
        const oppVert = computeBestLatticeForAngles(repPart, pid, 0, 180, true);
        const baseVert = computeBestLatticeForAngles(repPart, pid, 0, 0, true);
        const oppHoriz = computeBestLatticeForAngles(repPart, pid, 90, 270, false);
        const baseHoriz = computeBestLatticeForAngles(repPart, pid, 90, 90, false);
        const useBrick = groupIds.length >= 4;
        const brickVert = useBrick ? computeBestStaggeredBrick(repPart, pid, 0, 180, true) : null;
        const brickHoriz = useBrick ? computeBestStaggeredBrick(repPart, pid, 90, 270, false) : null;

        const g0 = getCachedGeom(pid, repPart, 0);
        const g90 = getCachedGeom(pid, repPart, 90);
        const gridVertArea = g0.width * g0.height * 2;
        const gridHorizArea = g90.width * g90.height * 2;

        const qualified = [];
        const consider = (cand, gridArea, baseSameAxis) => {
          if (!cand) return;
          const beatsGrid = cand.pairEffectiveArea <= gridArea * 0.92;
          const nearStagger = !baseSameAxis || cand.pairEffectiveArea <= baseSameAxis.pairEffectiveArea * 1.05;
          if (beatsGrid && nearStagger) qualified.push(cand);
        };
        consider(oppVert, gridVertArea, baseVert);
        consider(oppHoriz, gridHorizArea, baseHoriz);
        consider(brickVert, gridVertArea, baseVert);
        consider(brickHoriz, gridHorizArea, baseHoriz);

        const repFill = (repPart.area || 0) / Math.max(1, (repPart.width || 1) * (repPart.height || 1));
        const repAsp = Math.max(repPart.width || 1, repPart.height || 1) / Math.max(1, Math.min(repPart.width || 1, repPart.height || 1));
        const repTopperLike = Boolean(repPart.isTopper) || (repFill < 0.62 && repAsp >= 1.15);
        const tieTol = repTopperLike ? 0.06 : 0.02;

        qualified.sort((a, b) => {
          const areaDiff = Math.abs(a.pairEffectiveArea - b.pairEffectiveArea);
          const nearTie = areaDiff <= Math.min(a.pairEffectiveArea, b.pairEffectiveArea) * tieTol;
          const aVertZip = a.angA === 90 && a.angB === 270 && a.isFlush;
          const bVertZip = b.angA === 90 && b.angB === 270 && b.isFlush;
          if (nearTie && aVertZip !== bVertZip) return aVertZip ? -1 : 1;
          if (b.capacityParts !== a.capacityParts) return b.capacityParts - a.capacityParts;
          return a.pairEffectiveArea - b.pairEffectiveArea;
        });
        chosen = qualified.length > 0 ? qualified[0] : null;
        latticeCache.set(gKey, chosen);
      }

      if (!chosen) return;
      totalQualifiedCount += groupIds.length;
      deferredLatticeGroups.push({ groupIds, pid, chosen });
    });

    if (deferredLatticeGroups.length > 0) {
      // Mixed job: if there are non-lattice (large/holed/other) parts, place them FIRST via BLF
      // so repeated concave groups seamlessly fill open pockets on sheet 1!
      const inDeferred = new Set();
      for (let gi = 0; gi < deferredLatticeGroups.length; gi++) {
        const ids = deferredLatticeGroups[gi].groupIds;
        for (let ii = 0; ii < ids.length; ii++) inDeferred.add(ids[ii]);
      }
      if (inDeferred.size < seq.length) {
        runLatticeAfterBlf = true;
        for (let sIdx = 0; sIdx < seq.length; sIdx++) {
          const pid = seq[sIdx];
          if (!inDeferred.has(pid)) preLatticeBlfSet.add(pid);
        }
      } else {
        for (let gi = 0; gi < deferredLatticeGroups.length; gi++) {
          placeLatticeGroup(deferredLatticeGroups[gi], false);
        }
      }
    }
  }

  const placeSinglePartBLF = (partIdx) => {
    if (latticePlacedSet.has(partIdx)) return;
    const part = parts[partIdx];
    const rawAngle = config.allowRotation90 ? (rots[partIdx] || 0) : 0;
    const partFill = part.area / Math.max(1, (part.width || 1) * (part.height || 1));
    const isSmallFiller = part.area < 4800 || (Boolean(part.isTopper) && Math.max(part.width || 0, part.height || 0) <= 105);
    const isSmallConcaveTopper =
      Boolean(part.isTopper) && partFill < 0.72 && (part.area < 4800 || Math.max(part.width || 0, part.height || 0) <= 105);
    const primaryAngle = !config.allowRotation90
      ? 0
      : isSmallConcaveTopper
        ? (Math.round(rawAngle / 45) * 45 + 360) % 360
        : (Math.round(rawAngle / 90) * 90 + 360) % 360;
    const candidateAngles = resolveUniqueCandidateAngles(part, primaryAngle, config.allowRotation90);

    let bestSheetIdx = -1;
    let bestX = 0;
    let bestY = 0;
    let bestScore = Infinity;
    let bestContact = 0;
    let bestAngle = primaryAngle;
    let bestGeom = null;
    let bestNestedParentIdx = -1;

    let bestOuterFoot = null;
    let bestInnerFoot = null;
    const pidCur = part._phenoId !== undefined ? part._phenoId : partIdx;

    for (let aIdx = 0; aIdx < candidateAngles.length; aIdx++) {
      const angle = candidateAngles[aIdx];
      const cacheKey = "P" + pidCur + "_" + angle;
      let geom = geoCache.get(cacheKey);
      if (!geom) {
        geom = rotateAndNormalizePolygon(part.polygon, angle, partSpacing, part.holes);
        geoCache.set(cacheKey, geom);
      }
      const candOuterFoot = getOuterFoot(pidCur, angle, geom);
      const candInnerFoot = ensureInnerOracle(pidCur, angle, geom).innerFoot;

      const reqW = geom.width;
      const reqH = geom.height;

      for (let shIdx = 0; shIdx < sheets.length; shIdx++) {
        const placedOnSheet = sheets[shIdx];
        if (reqW > usableW || reqH > usableH) continue;

        const sheetMaxX = sheetMetaMaxX[shIdx];
        const sheetMaxY = sheetMetaMaxY[shIdx];
        const hasPlacedConcave = sheetMetaConcave[shIdx];
        const oGrid = getOuterGrid(shIdx);
        const iGrid = getInnerGrid(shIdx);

        // TIER 1 (Deepnest IFP Hole Nesting): Try placing INSIDE any empty interior cutout hole first!
        // Zero extra sheet footprint — e.g. small picks/tags inside TissueBox oval, Hoop D-shapes, or Frame windows!
        if (placedOnSheet.length > 0 && reqW < usableW * 0.5 && reqH < usableH * 0.5) {
          for (let pIdx = 0; pIdx < placedOnSheet.length; pIdx++) {
            const parent = placedOnSheet[pIdx];
            if (!parent.worldHoles || parent.worldHoles.length === 0) continue;
            for (let hIdx = 0; hIdx < parent.worldHoles.length; hIdx++) {
              const hw = parent.worldHoles[hIdx];
              if (reqW + partSpacing > hw.maxX - hw.minX || reqH + partSpacing > hw.maxY - hw.minY) continue;
              const holePad = partSpacing * 0.5;
              const hx0 = hw.minX + holePad;
              const hy0 = hw.minY + holePad;
              const hxMax = hw.maxX - holePad - reqW;
              const hyMax = hw.maxY - holePad - reqH;
              if (hxMax < hx0 - 1.0 || hyMax < hy0 - 1.0) continue;
              const hSpanX = hw.maxX - hw.minX;
              const hSpanY = hw.maxY - hw.minY;
              const hCx = (hx0 + Math.max(hx0, hxMax)) * 0.5;
              const hCy = (hy0 + Math.max(hy0, hyMax)) * 0.5;
              const isWideMultiSlotHole = hSpanX > reqW * 1.85 || hSpanY > reqH * 1.85;
              const centerProbes = [
                { x: hCx, y: hCy },
                { x: (hx0 + hCx) * 0.5, y: hCy },
                { x: (hCx + Math.max(hx0, hxMax)) * 0.5, y: hCy },
                { x: hCx, y: (hy0 + hCy) * 0.5 },
                { x: hCx, y: (hCy + Math.max(hy0, hyMax)) * 0.5 },
              ];
              const gridProbes = [];
              const stepX = Math.max(8, reqW * (isWideMultiSlotHole ? 0.28 : 0.45));
              const stepY = Math.max(8, reqH * (isWideMultiSlotHole ? 0.28 : 0.45));
              for (let hy = hy0; hy <= Math.max(hy0, hyMax) + 0.1; hy += stepY) {
                for (let hx = hx0; hx <= Math.max(hx0, hxMax) + 0.1; hx += stepX) {
                  gridProbes.push({
                    x: Math.min(hx, Math.max(hx0, hxMax)),
                    y: Math.min(hy, Math.max(hy0, hyMax)),
                  });
                }
              }
              const holeCandidates = isWideMultiSlotHole
                ? [...gridProbes, ...centerProbes]
                : [...centerProbes, ...gridProbes];
              for (let hc = 0; hc < holeCandidates.length; hc++) {
                const tx = holeCandidates[hc].x;
                const ty = holeCandidates[hc].y;
                if (!fitsStrictlyInsideHole(hw, tx, ty, geom)) continue;
                let hitOther = false;
                for (let q = 0; q < placedOnSheet.length; q++) {
                  if (q === pIdx) continue;
                  if (polygonsCollide(placedOnSheet[q], tx, ty, reqW, reqH, geom)) {
                    hitOther = true;
                    break;
                  }
                }
                if (hitOther) continue;
                const holeScore = -1e8 + ty * 2 + tx;
                if (holeScore < bestScore) {
                  bestScore = holeScore;
                  bestSheetIdx = shIdx;
                  bestX = tx;
                  bestY = ty;
                  bestContact = reqW + reqH;
                  bestAngle = angle;
                  bestGeom = geom;
                  bestNestedParentIdx = pIdx;
                }
                break;
              }
              if (bestNestedParentIdx !== -1) break;
            }
            if (bestNestedParentIdx !== -1) break;
          }
          if (bestNestedParentIdx !== -1) break;
        }

        let candCount = 0;
        const _candMax = 256;
        const _ancStamp = (++_gAncStamp);
        if (_ancStamp > 0x7ffffff0) { _gAncSeen.fill(0); _gAncKeys.fill(0); _gAncStamp = 1; }
        const curAncStamp = _gAncStamp;
        const isSmallOrMedium = part.area < 38000 || Math.max(reqW, reqH) <= 260;
        const isHighFillBoxPanel = !part.isTopper && (geom.fillRatio || 1) >= 0.86;
        const maxAnchors = isCoarse
          ? (hasPlacedConcave || !geom.isAxisAlignedRect ? (isSmallFiller ? 44 : 36) : 28)
          : hasPlacedConcave || !geom.isAxisAlignedRect
            ? (isSmallFiller ? 150 : isHighFillBoxPanel ? Math.min(112, Math.max(72, 52 + placedOnSheet.length * 3)) : Math.max(128, 78 + placedOnSheet.length * 3))
            : Math.min(96, Math.max(52, 40 + placedOnSheet.length * 3));
        const pushCand = (ax, ay, limit = maxAnchors) => {
          if (candCount >= limit || candCount >= _candMax) return;
          if (ax < -1e-4 || ay < -1e-4 || ax + reqW > usableW + 1e-4 || ay + reqH > usableH + 1e-4) return;
          const rx = Math.round(ax);
          const ry = Math.round(ay);
          const key = (rx << 16) ^ ry;
          let slot = ((rx * 73856093) ^ (ry * 19349663)) & 1023;
          while (_gAncSeen[slot] === curAncStamp) {
            if (_gAncKeys[slot] === key) return;
            slot = (slot + 1) & 1023;
          }
          _gAncSeen[slot] = curAncStamp;
          _gAncKeys[slot] = key;
          _gCandX[candCount] = ax;
          _gCandY[candCount] = ay;
          candCount++;
        };

        // TIER 0 (Outer-box anchors — capped so interior concave pocket probes are NEVER starved!)
        const outerLimit = hasPlacedConcave ? Math.floor(maxAnchors * 0.45) : maxAnchors;
        pushCand(0, 0, outerLimit);
        if (placedOnSheet.length > 0) {
          pushCand(sheetMaxX, 0, outerLimit);
          pushCand(0, sheetMaxY, outerLimit);
        }
        for (let i = 0; i < placedOnSheet.length && candCount < outerLimit; i++) {
          const pl = placedOnSheet[i];
          if (pl.nestedInParentIdx >= 0) continue;
          pushCand(pl.x + pl.w, pl.y, outerLimit);
          pushCand(pl.x, pl.y + pl.h, outerLimit);
          pushCand(pl.x + pl.w - reqW, pl.y + pl.h, outerLimit);
          pushCand(pl.x + pl.w, pl.y + pl.h - reqH, outerLimit);
        }
        for (let i = 0; i < placedOnSheet.length && candCount < outerLimit; i++) {
          const pl = placedOnSheet[i];
          if (pl.nestedInParentIdx >= 0) continue;
          pushCand(pl.x + pl.w, 0, outerLimit);
          pushCand(0, pl.y + pl.h, outerLimit);
        }

        // TIER 2 (Concave Pocket, Stick-Corridor, Arch Shoulder, Crescent Bay & Corner-Triangle Anchors — FOR ALL SHAPES including box panels!)
        if (hasPlacedConcave && placedOnSheet.length > 0) {
          const interiorLimit = Math.max(candCount + 64, Math.floor(maxAnchors * 0.85));
          for (let i = 0; i < placedOnSheet.length && candCount < interiorLimit; i++) {
            const pl = placedOnSheet[i];
            if (pl.nestedInParentIdx >= 0 || pl.isAxisAlignedRect) continue;

            // Left/right stick corridors & upper shoulders (fills triangles beside circles, arches, toppers & sticks!)
            pushCand(pl.x + 2, pl.y + pl.h * 0.52, interiorLimit);
            pushCand(pl.x + pl.w - reqW - 2, pl.y + pl.h * 0.52, interiorLimit);
            pushCand(pl.x + 2, pl.y + pl.h * 0.64, interiorLimit);
            pushCand(pl.x + pl.w - reqW - 2, pl.y + pl.h * 0.64, interiorLimit);
            pushCand(pl.x + 2, pl.y + pl.h * 0.76, interiorLimit);
            pushCand(pl.x + pl.w - reqW - 2, pl.y + pl.h * 0.76, interiorLimit);
            pushCand(pl.x + 2, pl.y + pl.h - reqH, interiorLimit);
            pushCand(pl.x + pl.w - reqW - 2, pl.y + pl.h - reqH, interiorLimit);
            // Upper corners (arch / hexagon / octagon / circle shoulders)
            pushCand(pl.x + 1, pl.y + 1, interiorLimit);
            pushCand(pl.x + pl.w - reqW - 1, pl.y + 1, interiorLimit);
            // Center gap (between two-stick topper legs / inside crescent bay)
            pushCand(pl.x + pl.w * 0.5 - reqW * 0.5, pl.y + pl.h - reqH, interiorLimit);
            pushCand(pl.x + pl.w * 0.5 - reqW * 0.5, pl.y + pl.h * 0.56, interiorLimit);
            pushCand(pl.x + pl.w * 0.5 - reqW * 0.5, pl.y + pl.h * 0.36 - reqH * 0.4, interiorLimit);
            pushCand(pl.x + pl.w * 0.20, pl.y + pl.h * 0.25, interiorLimit);
            pushCand(pl.x + pl.w * 0.58, pl.y + pl.h * 0.25, interiorLimit);
            // Same-row / same-column concave offset anchors (slides heads into stick pockets on mixed jobs)
            const rowFracs = [0.35, 0.48, 0.60, 0.72, 0.84];
            for (let fi = 0; fi < rowFracs.length && candCount < interiorLimit; fi++) {
              const f = rowFracs[fi];
              pushCand(pl.x + pl.w * f, pl.y, interiorLimit);
              pushCand(pl.x + pl.w * f, pl.y + pl.h - reqH, interiorLimit);
              pushCand(pl.x, pl.y + pl.h * f, interiorLimit);
              pushCand(pl.x + pl.w - reqW, pl.y + pl.h * f, interiorLimit);
            }

            // TIER 3 (Diagonal Hypotenuse / Slanted Edge-Mating Anchors for hex, octagon, star, arch, crescent, triangles!)
            if (pl.fillRatio < 0.86 && pl.rawWorldPoly && pl.rawWorldPoly.length >= 3 && candCount < interiorLimit) {
              const rwp = pl.rawWorldPoly;
              const edgeCount = rwp.length;
              const eStep = Math.max(1, Math.ceil(edgeCount / (placedOnSheet.length > 16 ? 6 : 10)));
              const denseEdges = placedOnSheet.length <= 16;
              for (let e = 0; e < edgeCount && candCount < interiorLimit; e += eStep) {
                const a = rwp[e];
                const b = rwp[(e + 1) % edgeCount];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                if (Math.abs(dx) > 5 && Math.abs(dy) > 5) {
                  const mx = a.x + dx * 0.5;
                  const my = a.y + dy * 0.5;
                  pushCand(mx, my, interiorLimit);
                  pushCand(mx - reqW, my - reqH, interiorLimit);
                  if (denseEdges) {
                    pushCand(mx - reqW, my, interiorLimit);
                    pushCand(mx, my - reqH, interiorLimit);
                  }
                }
              }
            }
          }

          // TIER 4 (Adaptive Fine Interior Void Grid for ALL small/medium items inside existing cluster BBox!)
          if (!isCoarse && isSmallOrMedium && sheetMaxX > reqW + 4 && sheetMaxY > reqH + 4 && candCount < interiorLimit) {
            const maxGx = Math.min(sheetMaxX - reqW, usableW - reqW);
            const maxGy = Math.min(sheetMaxY - reqH, usableH - reqH);
            const cols = Math.min(isSmallFiller ? 10 : 8, Math.max(3, Math.floor(maxGx / Math.max(18, reqW * 0.55))));
            const rows = Math.min(isSmallFiller ? 8 : 7, Math.max(3, Math.floor(maxGy / Math.max(18, reqH * 0.55))));
            const sxStep = maxGx / Math.max(1, cols);
            const syStep = maxGy / Math.max(1, rows);
            for (let r = 0; r <= rows && candCount < interiorLimit; r++) {
              for (let col = 0; col <= cols && candCount < interiorLimit; col++) {
                pushCand(col * sxStep, r * syStep, interiorLimit);
              }
            }
          }

          // Concave vertex orbital anchors (fills remaining budget)
          const pStride = placedOnSheet.length > 22 ? 2 : 1;
          for (let i = 0; i < placedOnSheet.length && candCount < maxAnchors; i += pStride) {
            const pl = placedOnSheet[i];
            if (pl.nestedInParentIdx >= 0 || pl.isAxisAlignedRect) continue;
            const wp = pl.worldPoly;
            const step = Math.max(1, Math.ceil(wp.length / 6));
            for (let v = 0; v < wp.length && candCount < maxAnchors; v += step) {
              const vx = wp[v].x;
              const vy = wp[v].y;
              pushCand(vx, vy);
              pushCand(vx - reqW, vy - reqH);
              if (placedOnSheet.length <= 16) {
                pushCand(vx, pl.y);
                pushCand(vx - reqW, vy);
                pushCand(vx, vy - reqH);
              }
            }
          }
        }

        const tuckStamp = (++_gTuckStamp);
        if (tuckStamp > 0x7ffffff0) { _gTuckSeen.fill(0); _gTuckKeys.fill(0); _gTuckStamp = 1; }
        const curTuckStamp = _gTuckStamp;
        const hasSeenTuck = (k) => {
          let sl = ((k * 2654435761) >>> 0) & 1023;
          while (_gTuckSeen[sl] === curTuckStamp) {
            if (_gTuckKeys[sl] === k) return true;
            sl = (sl + 1) & 1023;
          }
          return false;
        };
        const markSeenTuck = (k) => {
          let sl = ((k * 2654435761) >>> 0) & 1023;
          while (_gTuckSeen[sl] === curTuckStamp) {
            if (_gTuckKeys[sl] === k) return false;
            sl = (sl + 1) & 1023;
          }
          _gTuckSeen[sl] = curTuckStamp;
          _gTuckKeys[sl] = k;
          return true;
        };
        let lastAnchorHit = -1;
        const pLen = placedOnSheet.length;
        const doPreTuck = !isCoarse && pLen > 0 && (hasPlacedConcave || !geom.isAxisAlignedRect);
        const eps = 1e-4;
        const freePreCandidates = [];
        for (let c = 0; c < candCount; c++) {
          let cx = _gCandX[c];
          let cy = _gCandY[c];

          // O(1) exact bitmask oracles: razor-sharp innerFoot (6..8mm) rejects GUARANTEED collisions in ~10 ops; outerFoot skips empty space!
          if (pLen > 0) {
            if (candInnerFoot) {
              const igx = cx > 0 ? (cx * invICell) | 0 : 0;
              const igy = cy > 0 ? (cy * invICell) | 0 : 0;
              if (igx + candInnerFoot.rw <= iGw && igy + candInnerFoot.rh <= iGh &&
                  bitmaskCollides(iGrid, iWpr, candInnerFoot, igx, igy)) {
                continue;
              }
            }
            const ogx = cx > 0 ? (cx * invOCell) | 0 : 0;
            const ogy = cy > 0 ? (cy * invOCell) | 0 : 0;
            let collides = false;
            if (ogx + candOuterFoot.rw > oGw || ogy + candOuterFoot.rh > oGh ||
                bitmaskCollides(oGrid, oWpr, candOuterFoot, ogx, ogy)) {
              const cx1 = cx + eps, cy1 = cy + eps;
              const cx2 = cx + reqW - eps, cy2 = cy + reqH - eps;
              if (lastAnchorHit >= 0 && lastAnchorHit < pLen) {
                const lh = placedOnSheet[lastAnchorHit];
                if (cx2 > lh.x && lh.x + lh.w > cx1 && cy2 > lh.y && lh.y + lh.h > cy1) {
                  if (polygonsCollide(lh, cx, cy, reqW, reqH, geom)) {
                    collides = true;
                  }
                }
              }
              if (!collides) {
                for (let p = 0; p < pLen; p++) {
                  if (p === lastAnchorHit) continue;
                  const pl = placedOnSheet[p];
                  if (cx2 <= pl.x || pl.x + pl.w <= cx1 || cy2 <= pl.y || pl.y + pl.h <= cy1) continue;
                  if (polygonsCollide(pl, cx, cy, reqW, reqH, geom)) {
                    lastAnchorHit = p;
                    collides = true;
                    break;
                  }
                }
              }
            }
            if (collides) continue;
          }
          // Rank surviving free anchors first (prioritizing zero-expansion interior pockets!) so gravity pre-tuck runs only on the best few!
          if (doPreTuck && (cx > 2.0 || cy > 2.0)) {
            const pKey = (Math.round(cx) << 13) ^ Math.round(cy);
            if (hasSeenTuck(pKey)) continue;
            const gX = Math.max(0, cx + reqW - sheetMaxX);
            const gY = Math.max(0, cy + reqH - sheetMaxY);
            const inClusterBonus = (gX <= 0.5 && gY <= 0.5) ? -(part.area * 0.65 + 4000) : 0;
            const rProxy = Math.hypot(cx + reqW * 0.5, cy + reqH * 0.5) * 13.0 * compactFirstWeight + (gX + gY) * 24.0 + cy * 2.1 + cx + inClusterBonus;
            freePreCandidates.push({ x: cx, y: cy, pKey, rProxy });
            continue;
          }

          const tKey = (Math.round(cx * 2) << 13) ^ Math.round(cy * 2);
          if (!markSeenTuck(tKey)) continue;

          const growsX = pLen > 0 ? Math.max(0, cx + reqW - sheetMaxX) : 0;
          const growsY = pLen > 0 ? Math.max(0, cy + reqH - sheetMaxY) : 0;
          const fitsInsideCluster = pLen > 0 && growsX <= 0.5 && growsY <= 0.5;
          const zeroExpansionBonus = fitsInsideCluster
            ? -(part.area * 1.15 + 7600 * compactFirstWeight)
            : (growsX + growsY) * 24.0;
          const curMaxX = cx + reqW > sheetMaxX ? cx + reqW : sheetMaxX;
          const curMaxY = cy + reqH > sheetMaxY ? cy + reqH : sheetMaxY;
          const contact = computeContactPerimeter(placedOnSheet, cx, cy, reqW, reqH, usableW, usableH);
          const envelopeArea = curMaxX * curMaxY;
          const radialDist = Math.hypot(cx + reqW * 0.5, cy + reqH * 0.5);
          const posScore =
            (radialDist * 13.0 - contact * 28.0) * compactFirstWeight +
            (cy * 2.1 + cx) +
            zeroExpansionBonus +
            (envelopeArea * 0.44) / compactFirstWeight;
          if (posScore < bestScore) {
            bestScore = posScore;
            bestSheetIdx = shIdx;
            bestX = Math.max(0, cx);
            bestY = Math.max(0, cy);
            bestContact = contact;
            bestAngle = angle;
            bestGeom = geom;
            bestOuterFoot = candOuterFoot;
            bestInnerFoot = candInnerFoot;
            bestNestedParentIdx = -1;
          }
        }

        if (freePreCandidates.length > 0) {
          freePreCandidates.sort((a, b) => a.rProxy - b.rProxy);
          const tuckBudget = pLen > 12 ? 2 : 3;
          const tuckLimit = freePreCandidates.length > tuckBudget ? tuckBudget : freePreCandidates.length;
          const slideOracle = {
            iGrid, iWpr, iGw, iGh, invICell, iFoot: candInnerFoot,
            oGrid, oWpr, oGw, oGh, invOCell, oFoot: candOuterFoot
          };
          for (let fi = 0; fi < tuckLimit; fi++) {
            const fc = freePreCandidates[fi];
            if (hasSeenTuck(fc.pKey)) continue;
            const activePreSteps = geom.isAxisAlignedRect ? preTuckSteps : preTuckStepsConcave;
            const tucked = fastSlideToGravity(placedOnSheet, fc.x, fc.y, reqW, reqH, geom, activePreSteps, nearBuf, nearSubBuf, slideOracle);
            const cx = tucked[0];
            const cy = tucked[1];
            const tKey = (Math.round(cx * 2) << 13) ^ Math.round(cy * 2);
            if (!markSeenTuck(tKey)) continue;

            const growsX = pLen > 0 ? Math.max(0, cx + reqW - sheetMaxX) : 0;
            const growsY = pLen > 0 ? Math.max(0, cy + reqH - sheetMaxY) : 0;
            const fitsInsideCluster = pLen > 0 && growsX <= 0.5 && growsY <= 0.5;
            const zeroExpansionBonus = fitsInsideCluster
              ? -(part.area * 1.15 + 7600 * compactFirstWeight)
              : (growsX + growsY) * 24.0;
            const curMaxX = cx + reqW > sheetMaxX ? cx + reqW : sheetMaxX;
            const curMaxY = cy + reqH > sheetMaxY ? cy + reqH : sheetMaxY;
            const contact = computeContactPerimeter(placedOnSheet, cx, cy, reqW, reqH, usableW, usableH);
            const envelopeArea = curMaxX * curMaxY;
            const radialDist = Math.hypot(cx + reqW * 0.5, cy + reqH * 0.5);
            const posScore =
              (radialDist * 13.0 - contact * 28.0) * compactFirstWeight +
              (cy * 2.1 + cx) +
              zeroExpansionBonus +
              (envelopeArea * 0.44) / compactFirstWeight;
            if (posScore < bestScore) {
              bestScore = posScore;
              bestSheetIdx = shIdx;
              bestX = Math.max(0, cx);
              bestY = Math.max(0, cy);
              bestContact = contact;
              bestAngle = angle;
              bestGeom = geom;
              bestOuterFoot = candOuterFoot;
              bestInnerFoot = candInnerFoot;
              bestNestedParentIdx = -1;
            }
          }
        }
      }
      if (bestNestedParentIdx !== -1) break;
    }

    if (!bestGeom) {
      const cacheKey = "P" + pidCur + "_" + primaryAngle;
      bestGeom = geoCache.get(cacheKey) || rotateAndNormalizePolygon(part.polygon, primaryAngle, partSpacing, part.holes);
      geoCache.set(cacheKey, bestGeom);
      bestOuterFoot = getOuterFoot(pidCur, primaryAngle, bestGeom);
      bestInnerFoot = ensureInnerOracle(pidCur, primaryAngle, bestGeom).innerFoot;
    } else {
      if (!bestOuterFoot) bestOuterFoot = getOuterFoot(pidCur, bestAngle, bestGeom);
      if (!bestInnerFoot) bestInnerFoot = ensureInnerOracle(pidCur, bestAngle, bestGeom).innerFoot;
    }

    const reqW = bestGeom.width;
    const reqH = bestGeom.height;

    if (bestSheetIdx === -1) {
      bestSheetIdx = sheets.length;
      if (isCoarse && config.maxAllowedSheets && bestSheetIdx + 1 > config.maxAllowedSheets) {
        return {
          fitness: 1e12 + (bestSheetIdx + 1) * 1e9,
          rawFitness: 1e12,
          sheetsUsed: bestSheetIdx + 1,
          placements: [],
          partsAreaMm2: 0,
          usedWidthMm: sheetWidth,
          usedHeightMm: sheetHeight,
          utilizationPercent: 0,
          compactEfficiencyPercent: 0,
          contactPerimeterMm: 0,
          totalSheetAreaUsageRatio: 1,
          clusterBoundingBoxWasteRatio: 1,
          clusterBoundingBoxExcessRatio: 10,
          compactnessPenalty: 10,
          compactFirstWeightModifier: compactFirstWeight,
          aborted: true
        };
      }
      sheets.push([]);
      getOuterGrid(bestSheetIdx).fill(0);
      getInnerGrid(bestSheetIdx).fill(0);
      sheetMetaMaxX.push(0);
      sheetMetaMaxY.push(0);
      sheetMetaConcave.push(false);
      bestX = 0;
      bestY = 0;
      bestContact = reqW + reqH;
    }

    const placedOnTargetSheet = sheets[bestSheetIdx];
    // Only run outer slide-tuck for non-hole-nested placements
    if (bestNestedParentIdx === -1 && placedOnTargetSheet.length > 0 && (bestX > 0.25 || bestY > 0.25)) {
      const slideSteps = isCoarse
        ? [8.0, 2.5]
        : bestGeom.isAxisAlignedRect ? [4.0, 1.0, 0.25] : [6.0, 2.0, 0.5, 0.25];
      const maxSweeps = isCoarse ? 1 : 2;
      const finalOracle = {
        iGrid: getInnerGrid(bestSheetIdx), iWpr, iGw, iGh, invICell, iFoot: bestInnerFoot,
        oGrid: getOuterGrid(bestSheetIdx), oWpr, oGw, oGh, invOCell, oFoot: bestOuterFoot
      };
      for (let sweep = 0; sweep < maxSweeps; sweep++) {
        const prevX = bestX, prevY = bestY;
        const tucked = fastSlideToGravity(placedOnTargetSheet, bestX, bestY, reqW, reqH, bestGeom, slideSteps, nearBuf, nearSubBuf, finalOracle);
        bestX = tucked[0];
        bestY = tucked[1];
        if (Math.abs(bestX - prevX) < 1e-4 && Math.abs(bestY - prevY) < 1e-4) break;
      }
      bestContact = computeContactPerimeter(
        placedOnTargetSheet,
        bestX,
        bestY,
        reqW,
        reqH,
        usableW,
        usableH
      );
    }

    const worldPoly = new Array(bestGeom.vertices.length);
    for (let i = 0; i < bestGeom.vertices.length; i++) {
      worldPoly[i] = {
        x: bestGeom.vertices[i].x + bestX,
        y: bestGeom.vertices[i].y + bestY
      };
    }

    const rawWorldPoly = new Array(bestGeom.rawVertices.length);
    for (let i = 0; i < bestGeom.rawVertices.length; i++) {
      rawWorldPoly[i] = {
        x: bestGeom.rawVertices[i].x + bestX,
        y: bestGeom.rawVertices[i].y + bestY
      };
    }

    const worldHoles = [];
    if (bestGeom.holes && bestGeom.holes.length > 0) {
      for (let hIdx = 0; hIdx < bestGeom.holes.length; hIdx++) {
        const bh = bestGeom.holes[hIdx];
        worldHoles.push({
          poly: bh.poly.map((pt) => ({ x: pt.x + bestX, y: pt.y + bestY })),
          minX: bh.minX + bestX,
          minY: bh.minY + bestY,
          maxX: bh.maxX + bestX,
          maxY: bh.maxY + bestY
        });
      }
    }

    const placementRecordIdx = placements.length;
    placedOnTargetSheet.push({
      x: bestX,
      y: bestY,
      w: reqW,
      h: reqH,
      isAxisAlignedRect: bestGeom.isAxisAlignedRect,
      fillRatio: bestGeom.fillRatio || 1,
      edgeBounds: bestGeom.edgeBounds,
      rawEdgeBounds: bestGeom.rawEdgeBounds,
      worldPoly,
      rawWorldPoly,
      worldHoles,
      geom: bestGeom,
      innerFoot: bestInnerFoot,
      outerFoot: bestOuterFoot,
      nestedInParentIdx: bestNestedParentIdx,
      partIdx,
      placementRecordIdx
    });

    // Update incremental sheet bounds & stamp exact outer/inner bitmasks
    if (bestX + reqW > sheetMetaMaxX[bestSheetIdx]) sheetMetaMaxX[bestSheetIdx] = bestX + reqW;
    if (bestY + reqH > sheetMetaMaxY[bestSheetIdx]) sheetMetaMaxY[bestSheetIdx] = bestY + reqH;
    if (!bestGeom.isAxisAlignedRect) sheetMetaConcave[bestSheetIdx] = true;
    {
      const sx = bestX > 0 ? (bestX * invOCell) | 0 : 0;
      const sy = bestY > 0 ? (bestY * invOCell) | 0 : 0;
      if (bestOuterFoot && sx + bestOuterFoot.rw <= oGw && sy + bestOuterFoot.rh <= oGh) {
        bitmaskStamp(getOuterGrid(bestSheetIdx), oWpr, bestOuterFoot, sx, sy);
      }
      if (bestInnerFoot) {
        const isx = bestX > 0 ? (bestX * invICell) | 0 : 0;
        const isy = bestY > 0 ? (bestY * invICell) | 0 : 0;
        if (isx + bestInnerFoot.rw <= iGw && isy + bestInnerFoot.rh <= iGh) {
          bitmaskStamp(getInnerGrid(bestSheetIdx), iWpr, bestInnerFoot, isx, isy);
        }
      }
    }

    const sheetOffsetX = bestSheetIdx * (sheetWidth + sheetGapMm);
    const pivotOffsetX = Number.isFinite(bestGeom.originOffsetX) ? bestGeom.originOffsetX : reqW * 0.5;
    const pivotOffsetY = Number.isFinite(bestGeom.originOffsetY) ? bestGeom.originOffsetY : reqH * 0.5;
    placements.push({
      id: part.id,
      originalIndex: part.originalIndex,
      sheetIndex: bestSheetIdx,
      xMm: sheetOffsetX + sheetMargin + bestX + pivotOffsetX,
      yMm: sheetMargin + bestY + pivotOffsetY,
      widthMm: bestGeom.rawWidth,
      heightMm: bestGeom.rawHeight,
      rotationDeg: ((bestAngle % 360) + 360) % 360,
      signature: part.signature
    });

    partsAreaMm2 += part.area;
    totalContactPerimeterMm += bestContact;
  };

  if (runLatticeAfterBlf) {
    // 1) Place large & holed non-lattice parts FIRST so holes & open pockets are ready
    const orderedPre = [];
    for (let sIdx = 0; sIdx < seq.length; sIdx++) {
      if (preLatticeBlfSet.has(seq[sIdx])) orderedPre.push(seq[sIdx]);
    }
    orderedPre.sort((a, b) => {
      const ha = (parts[a].holes && parts[a].holes.length > 0) ? 1 : 0;
      const hb = (parts[b].holes && parts[b].holes.length > 0) ? 1 : 0;
      if (ha !== hb) return hb - ha;
      return (parts[b].area || 0) - (parts[a].area || 0);
    });
    for (let i = 0; i < orderedPre.length; i++) placeSinglePartBLF(orderedPre[i]);
    // 2) Fill open pockets on sheet 1 (and continue cleanly on sheet 2) with winning lattice pattern
    for (let gi = 0; gi < deferredLatticeGroups.length; gi++) {
      placeLatticeGroup(deferredLatticeGroups[gi], true);
    }
    // 3) Safety net: route any leftover/unplaced part through BLF so zero parts are ever lost
    for (let sIdx = 0; sIdx < seq.length; sIdx++) {
      if (!latticePlacedSet.has(seq[sIdx]) && !preLatticeBlfSet.has(seq[sIdx])) {
        placeSinglePartBLF(seq[sIdx]);
      }
    }
  } else {
    for (let sIdx = 0; sIdx < seq.length; sIdx++) {
      placeSinglePartBLF(seq[sIdx]);
    }
  }

  // SPARROW-STYLE GLOBAL POST-PLACEMENT COMPRESSION SWEEP:
  // Tightens every top-level part diagonally/left/up after ALL parts are on the sheet,
  // carrying any hole-nested children rigidly with their parent!
  maxUsedX = 0;
  maxUsedY = 0;
  gravityMomentSum = 0;
  totalContactPerimeterMm = 0;

  for (let shIdx = 0; shIdx < sheets.length; shIdx++) {
    const placedOnSheet = sheets[shIdx];
    const kidsMap = new Map();
    for (let i = 0; i < placedOnSheet.length; i++) {
      const pIdx = placedOnSheet[i].nestedInParentIdx;
      if (pIdx >= 0) {
        if (!kidsMap.has(pIdx)) kidsMap.set(pIdx, []);
        kidsMap.get(pIdx).push(i);
      }
    }
    const shiftItemWithKids = (idx, dx, dy) => {
      if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return;
      const moveOne = (k) => {
        const item = placedOnSheet[k];
        item.x += dx;
        item.y += dy;
        for (let v = 0; v < item.worldPoly.length; v++) { item.worldPoly[v].x += dx; item.worldPoly[v].y += dy; }
        for (let v = 0; v < item.rawWorldPoly.length; v++) { item.rawWorldPoly[v].x += dx; item.rawWorldPoly[v].y += dy; }
        if (item.worldHoles) {
          for (let h = 0; h < item.worldHoles.length; h++) {
            const wh = item.worldHoles[h];
            wh.minX += dx; wh.maxX += dx; wh.minY += dy; wh.maxY += dy;
            for (let v = 0; v < wh.poly.length; v++) { wh.poly[v].x += dx; wh.poly[v].y += dy; }
          }
        }
        const pr = placements[item.placementRecordIdx];
        if (pr) { pr.xMm += dx; pr.yMm += dy; }
      };
      moveOne(idx);
      const kids = kidsMap.get(idx);
      if (kids) {
        for (let c = 0; c < kids.length; c++) moveOne(kids[c]);
      }
    };

    const canSlideItem = (idx, testX, testY) => {
      const item = placedOnSheet[idx];
      if (testX < 0 || testY < 0 || testX + item.w > usableW || testY + item.h > usableH) return false;
      const dx = testX - item.x;
      const dy = testY - item.y;
      const kids = kidsMap.get(idx);
      const eps = 1e-4;
      const tx1 = testX + eps, ty1 = testY + eps;
      const tx2 = testX + item.w - eps, ty2 = testY + item.h - eps;
      if (kids) {
        for (let c = 0; c < kids.length; c++) {
          const kd = placedOnSheet[kids[c]];
          const kx = kd.x + dx;
          const ky = kd.y + dy;
          if (kx < 0 || ky < 0 || kx + kd.w > usableW || ky + kd.h > usableH) return false;
        }
      }
      for (let q = 0; q < placedOnSheet.length; q++) {
        if (q === idx) continue;
        if (kids && kids.indexOf(q) !== -1) continue;
        const pq = placedOnSheet[q];
        if (tx2 > pq.x && pq.x + pq.w > tx1 && ty2 > pq.y && pq.y + pq.h > ty1) {
          if (polygonsCollide(pq, testX, testY, item.w, item.h, item.geom)) return false;
        }
        if (kids) {
          for (let c = 0; c < kids.length; c++) {
            const kd = placedOnSheet[kids[c]];
            const kx = kd.x + dx, ky = kd.y + dy;
            if (kx + kd.w - eps > pq.x && pq.x + pq.w > kx + eps && ky + kd.h - eps > pq.y && pq.y + pq.h > ky + eps) {
              if (polygonsCollide(pq, kx, ky, kd.w, kd.h, kd.geom)) return false;
            }
          }
        }
      }
      return true;
    };

    const compSteps = isCoarse ? [10.0, 3.0] : [8.0, 3.0, 1.0, 0.35];
    const compSweeps = isCoarse ? 0 : 3;
    for (let sweep = 0; sweep < compSweeps; sweep++) {
      let movedAny = false;
      const order = Array.from({ length: placedOnSheet.length }, (_, i) => i)
        .filter((i) => placedOnSheet[i].nestedInParentIdx < 0 && !placedOnSheet[i].isLatticePairMember)
        .sort((a, b) => (sweep % 2 === 0 ? placedOnSheet[a].y - placedOnSheet[b].y : placedOnSheet[a].x - placedOnSheet[b].x));
      for (let oi = 0; oi < order.length; oi++) {
        const idx = order[oi];
        const it = placedOnSheet[idx];
        const origX = it.x, origY = it.y;
        let nx = it.x, ny = it.y;
        for (let s = 0; s < compSteps.length; s++) {
          const st = compSteps[s];
          while (nx - st >= 0 && ny - st >= 0 && canSlideItem(idx, nx - st, ny - st)) { nx -= st; ny -= st; }
          while (nx - st >= 0 && ny - st * 0.5 >= 0 && canSlideItem(idx, nx - st, ny - st * 0.5)) { nx -= st; ny -= st * 0.5; }
          while (nx - st * 0.5 >= 0 && ny - st >= 0 && canSlideItem(idx, nx - st * 0.5, ny - st)) { nx -= st * 0.5; ny -= st; }
          while (nx - st >= 0 && canSlideItem(idx, nx - st, ny)) { nx -= st; }
          while (ny - st >= 0 && canSlideItem(idx, nx, ny - st)) { ny -= st; }
        }
        if (nx < origX - 0.1 || ny < origY - 0.1) {
          shiftItemWithKids(idx, nx - origX, ny - origY);
          movedAny = true;
        }
      }
      if (!movedAny) break;
    }

    // Polygon-verified, rotation-aware outlier pocket relocation: pull right/bottom-edge parts back into empty interior pockets
    const canPlaceGeomAt = (skipIdx, testX, testY, testGeom) => {
      if (testX < 0 || testY < 0 || testX + testGeom.width > usableW || testY + testGeom.height > usableH) return false;
      for (let q = 0; q < placedOnSheet.length; q++) {
        if (q === skipIdx) continue;
        if (polygonsCollide(placedOnSheet[q], testX, testY, testGeom.width, testGeom.height, testGeom)) return false;
      }
      return true;
    };

    const applyRelocatedItem = (idx, nextX, nextY, nextAngle, nextGeom) => {
      const item = placedOnSheet[idx];
      item.x = nextX;
      item.y = nextY;
      item.w = nextGeom.width;
      item.h = nextGeom.height;
      item.geom = nextGeom;
      item.innerFoot = null;
      item.outerFoot = null;
      item.isAxisAlignedRect = nextGeom.isAxisAlignedRect;
      item.fillRatio = nextGeom.fillRatio || 1;
      item.edgeBounds = nextGeom.edgeBounds;
      item.rawEdgeBounds = nextGeom.rawEdgeBounds;
      item.worldPoly = nextGeom.vertices.map((v) => ({ x: v.x + nextX, y: v.y + nextY }));
      item.rawWorldPoly = nextGeom.rawVertices.map((v) => ({ x: v.x + nextX, y: v.y + nextY }));
      item.worldHoles = [];
      if (nextGeom.holes && nextGeom.holes.length > 0) {
        for (let hIdx = 0; hIdx < nextGeom.holes.length; hIdx++) {
          const bh = nextGeom.holes[hIdx];
          item.worldHoles.push({
            minX: bh.minX + nextX,
            maxX: bh.maxX + nextX,
            minY: bh.minY + nextY,
            maxY: bh.maxY + nextY,
            poly: bh.poly.map((v) => ({ x: v.x + nextX, y: v.y + nextY })),
          });
        }
      }
      const pr = placements[item.placementRecordIdx];
      if (pr) {
        const sheetOffsetX = shIdx * (sheetWidth + sheetGapMm);
        const pivotOffsetX = Number.isFinite(nextGeom.originOffsetX) ? nextGeom.originOffsetX : nextGeom.width * 0.5;
        const pivotOffsetY = Number.isFinite(nextGeom.originOffsetY) ? nextGeom.originOffsetY : nextGeom.height * 0.5;
        pr.xMm = sheetOffsetX + sheetMargin + nextX + pivotOffsetX;
        pr.yMm = sheetMargin + nextY + pivotOffsetY;
        pr.widthMm = nextGeom.rawWidth;
        pr.heightMm = nextGeom.rawHeight;
        pr.rotationDeg = ((nextAngle % 360) + 360) % 360;
      }
    };

    const topIdsForReloc = Array.from({ length: placedOnSheet.length }, (_, i) => i)
      .filter((i) => placedOnSheet[i].nestedInParentIdx < 0 && !placedOnSheet[i].isLatticePairMember && !kidsMap.has(i));
    if (!isCoarse && topIdsForReloc.length >= 4) {
      const computeSheetBounds = () => {
        let bx = 0, by = 0;
        for (let i = 0; i < placedOnSheet.length; i++) {
          const rx = placedOnSheet[i].x + placedOnSheet[i].w;
          const ry = placedOnSheet[i].y + placedOnSheet[i].h;
          if (rx > bx) bx = rx;
          if (ry > by) by = ry;
        }
        return { bx, by };
      };
      const initB = computeSheetBounds();
      const sortedReloc = topIdsForReloc
        .filter((i) => {
          const it = placedOnSheet[i];
          return it.x + it.w >= initB.bx * 0.55 || it.y + it.h >= initB.by * 0.55;
        })
        .sort((a, b) => (placedOnSheet[a].w * placedOnSheet[a].h) - (placedOnSheet[b].w * placedOnSheet[b].h))
        .slice(0, Math.min(36, topIdsForReloc.length));

      for (let ri = 0; ri < sortedReloc.length; ri++) {
        const idx = sortedReloc[ri];
        const it = placedOnSheet[idx];
        const pr = placements[it.placementRecordIdx];
        if (!pr) continue;
        const partObj = typeof it.partIdx === 'number' ? parts[it.partIdx] : parts[pr.originalIndex];
        if (!partObj) continue;

        const curB = computeSheetBounds();
        const curEnvArea = curB.bx * curB.by;
        const origX = it.x, origY = it.y, origAngle = pr.rotationDeg || 0;
        const origDist = Math.hypot(origX + it.w * 0.5, origY + it.h * 0.5);
        const relocFill = (partObj.area || 0) / Math.max(1, (partObj.width || 1) * (partObj.height || 1));
        const relocAngles = config.allowRotation90
          ? (partObj.isTopper || relocFill < 0.78
              ? resolveUniqueCandidateAngles(partObj, origAngle, true)
              : resolveUniqueCandidateAngles(partObj, origAngle, true).slice(0, 2))
          : [origAngle];

        let bestCand = null;
        let bestEnv = curEnvArea;
        let bestDist = origDist;

        const relocNeighbors = [];
        let otherMaxX = 0, otherMaxY = 0;
        for (let k = 0; k < placedOnSheet.length; k++) {
          if (k === idx) continue;
          const pl = placedOnSheet[k];
          relocNeighbors.push(pl);
          const rx = pl.x + pl.w;
          const ry = pl.y + pl.h;
          if (rx > otherMaxX) otherMaxX = rx;
          if (ry > otherMaxY) otherMaxY = ry;
        }
        const rnLen = relocNeighbors.length;
        // Build temporary 2KB bitmask oracles for relocNeighbors (0 false positives / 0 false negatives!)
        if (_gRelocIGrid.length < iWords) _gRelocIGrid = new Uint32Array(iWords);
        if (_gRelocOGrid.length < oWords) _gRelocOGrid = new Uint32Array(oWords);
        const rIGrid = _gRelocIGrid.subarray(0, iWords);
        const rOGrid = _gRelocOGrid.subarray(0, oWords);
        rIGrid.fill(0);
        rOGrid.fill(0);
        let allHaveOuter = true;
        for (let k = 0; k < rnLen; k++) {
          const pl = relocNeighbors[k];
          if (pl.innerFoot && pl.x >= 0 && pl.y >= 0) {
            const isx = (pl.x * invICell) | 0;
            const isy = (pl.y * invICell) | 0;
            if (isx + pl.innerFoot.rw <= iGw && isy + pl.innerFoot.rh <= iGh) {
              bitmaskStamp(rIGrid, iWpr, pl.innerFoot, isx, isy);
            }
          }
          if (pl.outerFoot && pl.x >= 0 && pl.y >= 0) {
            const osx = (pl.x * invOCell) | 0;
            const osy = (pl.y * invOCell) | 0;
            if (osx + pl.outerFoot.rw <= oGw && osy + pl.outerFoot.rh <= oGh) {
              bitmaskStamp(rOGrid, oWpr, pl.outerFoot, osx, osy);
            } else {
              allHaveOuter = false;
            }
          } else {
            allHaveOuter = false;
          }
        }

        let bestInnerF = null;
        let bestOuterF = null;
        for (let ai = 0; ai < relocAngles.length; ai++) {
          const ang = relocAngles[ai];
          const rPid = partObj._phenoId !== undefined ? partObj._phenoId : pr.originalIndex;
          const cKey = "P" + rPid + "_" + ang;
          let testGeom = geoCache.get(cKey);
          if (!testGeom) {
            testGeom = rotateAndNormalizePolygon(partObj.polygon, ang, partSpacing, partObj.holes);
            geoCache.set(cKey, testGeom);
          }
          const tw = testGeom.width;
          const th = testGeom.height;
          const searchMaxX = Math.max(0, Math.min(usableW - tw, curB.bx - tw));
          const searchMaxY = Math.max(0, Math.min(usableH - th, curB.by - th));
          if (searchMaxX <= 2 && searchMaxY <= 2) continue;

          const rIFoot = ensureInnerOracle(rPid, ang, testGeom).innerFoot;
          const rOFoot = getOuterFoot(rPid, ang, testGeom);
          const relocOracle = {
            iGrid: rIGrid, iWpr, iGw, iGh, invICell, iFoot: rIFoot,
            oGrid: rOGrid, oWpr, oGw, oGh, invOCell, oFoot: allHaveOuter ? rOFoot : null
          };

          let probeCount = 0;
          const pMax = 96;
          let concaveAdded = 0;
          for (let k = 0; k < rnLen && concaveAdded < 10 && probeCount + 3 <= pMax - 36; k++) {
            const pl = relocNeighbors[k];
            if (pl.nestedInParentIdx >= 0 || pl.isAxisAlignedRect) continue;
            _gCandX[probeCount] = pl.x + 2; _gCandY[probeCount] = pl.y + pl.h * 0.55; probeCount++;
            _gCandX[probeCount] = pl.x + pl.w - tw - 2; _gCandY[probeCount] = pl.y + pl.h * 0.55; probeCount++;
            _gCandX[probeCount] = pl.x + pl.w * 0.5 - tw * 0.5; _gCandY[probeCount] = pl.y + pl.h - th; probeCount++;
            concaveAdded++;
          }
          const stepX = Math.max(28, Math.min(72, searchMaxX / 5));
          const stepY = Math.max(28, Math.min(72, searchMaxY / 4));
          for (let gy = 0; gy <= searchMaxY + 0.1 && probeCount < pMax; gy += stepY) {
            for (let gx = 0; gx <= searchMaxX + 0.1 && probeCount < pMax; gx += stepX) {
              _gCandX[probeCount] = Math.min(searchMaxX, gx);
              _gCandY[probeCount] = Math.min(searchMaxY, gy);
              probeCount++;
            }
          }

          const relStamp = (++_gTuckStamp);
          if (relStamp > 0x7ffffff0) { _gTuckSeen.fill(0); _gTuckKeys.fill(0); _gTuckStamp = 1; }
          const curRelStamp = _gTuckStamp;
          let lastRelocHit = -1;
          const epsR = 1e-4;
          for (let pi = 0; pi < probeCount; pi++) {
            const tx = _gCandX[pi];
            const ty = _gCandY[pi];
            if (tx < 0 || ty < 0 || tx > searchMaxX + 0.1 || ty > searchMaxY + 0.1) continue;
            if (rIFoot) {
              const igx = (tx * invICell) | 0;
              const igy = (ty * invICell) | 0;
              if (igx + rIFoot.rw <= iGw && igy + rIFoot.rh <= iGh &&
                  bitmaskCollides(rIGrid, iWpr, rIFoot, igx, igy)) {
                continue;
              }
            }
            const ogx = (tx * invOCell) | 0;
            const ogy = (ty * invOCell) | 0;
            let blocked = false;
            if (!allHaveOuter || ogx + rOFoot.rw > oGw || ogy + rOFoot.rh > oGh ||
                bitmaskCollides(rOGrid, oWpr, rOFoot, ogx, ogy)) {
              const tx1 = tx + epsR, ty1 = ty + epsR;
              const tx2 = tx + tw - epsR, ty2 = ty + th - epsR;
              if (lastRelocHit >= 0 && lastRelocHit < rnLen) {
                const lh = relocNeighbors[lastRelocHit];
                if (tx2 > lh.x && lh.x + lh.w > tx1 && ty2 > lh.y && lh.y + lh.h > ty1) {
                  if (polygonsCollide(lh, tx, ty, tw, th, testGeom)) blocked = true;
                }
              }
              if (!blocked) {
                for (let q = 0; q < rnLen; q++) {
                  if (q === lastRelocHit) continue;
                  const rn = relocNeighbors[q];
                  if (tx2 <= rn.x || rn.x + rn.w <= tx1 || ty2 <= rn.y || rn.y + rn.h <= ty1) continue;
                  if (polygonsCollide(rn, tx, ty, tw, th, testGeom)) {
                    lastRelocHit = q;
                    blocked = true;
                    break;
                  }
                }
              }
            }
            if (blocked) continue;
            const tucked = fastSlideToGravity(relocNeighbors, tx, ty, tw, th, testGeom, relocTuckSteps, nearBuf, nearSubBuf, relocOracle);
            const fx = tucked[0];
            const fy = tucked[1];
            const rKey = (Math.round(fx * 2) << 13) ^ Math.round(fy * 2);
            let rSlot = ((rKey * 2654435761) >>> 0) & 1023;
            let rDup = false;
            while (_gTuckSeen[rSlot] === curRelStamp) {
              if (_gTuckKeys[rSlot] === rKey) { rDup = true; break; }
              rSlot = (rSlot + 1) & 1023;
            }
            if (rDup) continue;
            _gTuckSeen[rSlot] = curRelStamp;
            _gTuckKeys[rSlot] = rKey;
            const nbx = Math.max(otherMaxX, fx + tw);
            const nby = Math.max(otherMaxY, fy + th);
            const env = nbx * nby;
            const dist = Math.hypot(fx + tw * 0.5, fy + th * 0.5);
            if (env < bestEnv - 200 || (env <= bestEnv + 5 && dist < bestDist - 8)) {
              bestEnv = env;
              bestDist = dist;
              bestCand = { x: fx, y: fy, angle: ang, geom: testGeom, oracle: relocOracle };
              bestInnerF = rIFoot;
              bestOuterF = rOFoot;
            }
          }
        }
        if (bestCand) {
          const polished = fastSlideToGravity(relocNeighbors, bestCand.x, bestCand.y, bestCand.geom.width, bestCand.geom.height, bestCand.geom, relocPolishSteps, nearBuf, nearSubBuf, bestCand.oracle);
          const polishedOk = canPlaceGeomAt(idx, polished[0], polished[1], bestCand.geom);
          const fx = polishedOk ? polished[0] : bestCand.x;
          const fy = polishedOk ? polished[1] : bestCand.y;
          if (polishedOk || canPlaceGeomAt(idx, fx, fy, bestCand.geom)) {
            applyRelocatedItem(idx, fx, fy, bestCand.angle, bestCand.geom);
            placedOnSheet[idx].innerFoot = bestInnerF;
            placedOnSheet[idx].outerFoot = bestOuterF;
          }
        }
      }
    }

    for (let i = 0; i < placedOnSheet.length; i++) {
      const it = placedOnSheet[i];
      if (shIdx === 0) {
        if (sheetMargin + it.x + it.w > maxUsedX) maxUsedX = sheetMargin + it.x + it.w;
        if (sheetMargin + it.y + it.h > maxUsedY) maxUsedY = sheetMargin + it.y + it.h;
      }
      totalContactPerimeterMm += computeContactPerimeter(placedOnSheet, it.x, it.y, it.w, it.h, usableW, usableH);
      gravityMomentSum += Math.hypot(it.x + it.w * 0.5, it.y + it.h * 0.5) * (it.w * it.h);
    }
  }

  // CROSS-SHEET COMPACTION: pull small/medium parts from overflow sheets back into earlier sheets' empty pockets or holes!
  if (sheets.length >= 2) {
    for (let srcIdx = sheets.length - 1; srcIdx >= 1; srcIdx--) {
      const srcSheet = sheets[srcIdx];
      const movedIndices = new Set();
      const candOrder = Array.from({ length: srcSheet.length }, (_, i) => i)
        .filter((i) => srcSheet[i].nestedInParentIdx < 0)
        .sort((a, b) => (srcSheet[a].w * srcSheet[a].h) - (srcSheet[b].w * srcSheet[b].h));

      for (let ci = 0; ci < candOrder.length; ci++) {
        const sItemIdx = candOrder[ci];
        if (srcSheet.some((x) => x.nestedInParentIdx === sItemIdx)) continue;
        const sItem = srcSheet[sItemIdx];
        const pr = placements[sItem.placementRecordIdx];
        if (!pr) continue;
        const resolvedPartIdx = typeof sItem.partIdx === 'number' ? sItem.partIdx : pr.originalIndex;
        const partObj = parts[resolvedPartIdx];
        if (!partObj) continue;
        const tryAngles = config.allowRotation90
          ? resolveUniqueCandidateAngles(partObj, pr.rotationDeg || 0, true)
          : [pr.rotationDeg || 0];

        const isClearOnSheet = (sheetList, skipIdx, tx, ty, tg) => {
          if (tx < 0 || ty < 0 || tx + tg.width > usableW || ty + tg.height > usableH) return false;
          const epsC = 1e-4;
          const x1 = tx + epsC, y1 = ty + epsC, x2 = tx + tg.width - epsC, y2 = ty + tg.height - epsC;
          for (let q = 0; q < sheetList.length; q++) {
            if (q === skipIdx) continue;
            const pq = sheetList[q];
            if (x2 <= pq.x || pq.x + pq.w <= x1 || y2 <= pq.y || pq.y + pq.h <= y1) continue;
            if (polygonsCollide(pq, tx, ty, tg.width, tg.height, tg)) return false;
          }
          return true;
        };

        let placedTarget = null;
        for (let dstIdx = 0; dstIdx < srcIdx && !placedTarget; dstIdx++) {
          const dstSheet = sheets[dstIdx];
          for (let ai = 0; ai < tryAngles.length && !placedTarget; ai++) {
            const ang = tryAngles[ai];
            const cPid = partObj._phenoId !== undefined ? partObj._phenoId : resolvedPartIdx;
            const cKey = "P" + cPid + "_" + ang;
            let tg = geoCache.get(cKey);
            if (!tg) {
              tg = rotateAndNormalizePolygon(partObj.polygon, ang, partSpacing, partObj.holes);
              geoCache.set(cKey, tg);
            }
            if (tg.width > usableW || tg.height > usableH) continue;

            // Check destination holes first
            for (let pIdx = 0; pIdx < dstSheet.length && !placedTarget; pIdx++) {
              const parent = dstSheet[pIdx];
              if (!parent.worldHoles || parent.worldHoles.length === 0) continue;
              for (let hIdx = 0; hIdx < parent.worldHoles.length && !placedTarget; hIdx++) {
                const hw = parent.worldHoles[hIdx];
                if (tg.width + partSpacing > hw.maxX - hw.minX || tg.height + partSpacing > hw.maxY - hw.minY) continue;
                const tx = (hw.minX + hw.maxX - tg.width) * 0.5;
                const ty = (hw.minY + hw.maxY - tg.height) * 0.5;
                if (!fitsStrictlyInsideHole(hw, tx, ty, tg)) continue;
                if (isClearOnSheet(dstSheet, pIdx, tx, ty, tg)) {
                  placedTarget = { dstIdx, x: tx, y: ty, angle: ang, geom: tg, parentIdx: pIdx, cPid };
                }
              }
            }
            if (placedTarget) break;

            // Probe concave pocket anchors around existing non-rectangular parts (e.g. stick/heart gaps)
            const sxMax = usableW - tg.width;
            const syMax = usableH - tg.height;
            for (let pIdx = 0; pIdx < dstSheet.length && !placedTarget; pIdx++) {
              const pl = dstSheet[pIdx];
              if (pl.nestedInParentIdx >= 0 || pl.isAxisAlignedRect) continue;
              const anchors = [
                [pl.x + pl.w * 0.5 - tg.width * 0.5, pl.y + pl.h * 0.5 - tg.height * 0.5],
                [pl.x + 1, pl.y + pl.h * 0.52],
                [pl.x + pl.w - tg.width - 1, pl.y + pl.h * 0.52],
                [pl.x + pl.w * 0.5 - tg.width * 0.5, pl.y + pl.h - tg.height],
                [pl.x + pl.w * 0.5 - tg.width * 0.5, pl.y]
              ];
              for (let k = 0; k < anchors.length && !placedTarget; k++) {
                const tx = Math.max(0, Math.min(sxMax, anchors[k][0]));
                const ty = Math.max(0, Math.min(syMax, anchors[k][1]));
                if (!isClearOnSheet(dstSheet, -1, tx, ty, tg)) continue;
                const tucked = fastSlideToGravity(dstSheet, tx, ty, tg.width, tg.height, tg, [6.0, 2.0, 0.5], nearBuf, nearSubBuf);
                const tuckedOk = isClearOnSheet(dstSheet, -1, tucked[0], tucked[1], tg);
                const fx = tuckedOk ? tucked[0] : tx;
                const fy = tuckedOk ? tucked[1] : ty;
                placedTarget = { dstIdx, x: fx, y: fy, angle: ang, geom: tg, parentIdx: -1, cPid };
              }
            }
            if (placedTarget) break;

            // Scan open pockets on dstSheet
            const stepX = Math.max(12, Math.min(28, tg.width * 0.45));
            const stepY = Math.max(12, Math.min(28, tg.height * 0.45));
            for (let gy = 0; gy <= syMax + 0.1 && !placedTarget; gy += stepY) {
              for (let gx = 0; gx <= sxMax + 0.1 && !placedTarget; gx += stepX) {
                const tx = Math.min(sxMax, gx);
                const ty = Math.min(syMax, gy);
                if (!isClearOnSheet(dstSheet, -1, tx, ty, tg)) continue;
                const tucked = fastSlideToGravity(dstSheet, tx, ty, tg.width, tg.height, tg, [6.0, 2.0, 0.5], nearBuf, nearSubBuf);
                const tuckedOk = isClearOnSheet(dstSheet, -1, tucked[0], tucked[1], tg);
                const fx = tuckedOk ? tucked[0] : tx;
                const fy = tuckedOk ? tucked[1] : ty;
                placedTarget = { dstIdx, x: fx, y: fy, angle: ang, geom: tg, parentIdx: -1, cPid };
              }
            }
          }
        }

        if (placedTarget) {
          const { dstIdx, x, y, angle, geom, parentIdx, cPid } = placedTarget;
          const dstSheet = sheets[dstIdx];
          const wp = geom.vertices.map((v) => ({ x: v.x + x, y: v.y + y }));
          const rwp = geom.rawVertices.map((v) => ({ x: v.x + x, y: v.y + y }));
          const wh = (geom.holes || []).map((bh) => ({
            minX: bh.minX + x, maxX: bh.maxX + x, minY: bh.minY + y, maxY: bh.maxY + y,
            poly: bh.poly.map((v) => ({ x: v.x + x, y: v.y + y })),
          }));
          const freshInnerFoot = ensureInnerOracle(cPid, angle, geom).innerFoot;
          const freshOuterFoot = getOuterFoot(cPid, angle, geom);
          dstSheet.push({
            ...sItem, x, y, w: geom.width, h: geom.height, geom,
            innerFoot: freshInnerFoot, outerFoot: freshOuterFoot,
            isAxisAlignedRect: geom.isAxisAlignedRect, fillRatio: geom.fillRatio || 1,
            edgeBounds: geom.edgeBounds, rawEdgeBounds: geom.rawEdgeBounds,
            worldPoly: wp, rawWorldPoly: rwp, worldHoles: wh, nestedInParentIdx: parentIdx,
          });
          const sheetOffsetX = dstIdx * (sheetWidth + sheetGapMm);
          const pivotOffsetX = Number.isFinite(geom.originOffsetX) ? geom.originOffsetX : geom.width * 0.5;
          const pivotOffsetY = Number.isFinite(geom.originOffsetY) ? geom.originOffsetY : geom.height * 0.5;
          pr.sheetIndex = dstIdx;
          pr.xMm = sheetOffsetX + sheetMargin + x + pivotOffsetX;
          pr.yMm = sheetMargin + y + pivotOffsetY;
          pr.widthMm = geom.rawWidth;
          pr.heightMm = geom.rawHeight;
          pr.rotationDeg = ((angle % 360) + 360) % 360;
          movedIndices.add(sItemIdx);
        }
      }

      if (movedIndices.size > 0) {
        const oldToNewIdx = new Map();
        const remaining = [];
        for (let oi = 0; oi < srcSheet.length; oi++) {
          if (movedIndices.has(oi)) continue;
          oldToNewIdx.set(oi, remaining.length);
          remaining.push(srcSheet[oi]);
        }
        if (remaining.length === 0) {
          sheets.splice(srcIdx, 1);
          // Re-index sheets above srcIdx if any
          for (let r = srcIdx; r < sheets.length; r++) {
            const newOffset = r * (sheetWidth + sheetGapMm);
            for (const item of sheets[r]) {
              const pr = placements[item.placementRecordIdx];
              if (pr) {
                const oldOffset = pr.sheetIndex * (sheetWidth + sheetGapMm);
                pr.xMm += newOffset - oldOffset;
                pr.sheetIndex = r;
              }
            }
          }
        } else {
          for (let ri = 0; ri < remaining.length; ri++) {
            if (remaining[ri].nestedInParentIdx >= 0) {
              const mapped = oldToNewIdx.get(remaining[ri].nestedInParentIdx);
              remaining[ri].nestedInParentIdx = typeof mapped === 'number' ? mapped : -1;
            }
          }
          sheets[srcIdx] = remaining;
          // Close any gap left on srcSheet by sliding remaining top-level items left/up toward (0,0)
          const hasChildren = new Set();
          for (let ri = 0; ri < remaining.length; ri++) {
            if (remaining[ri].nestedInParentIdx >= 0) hasChildren.add(remaining[ri].nestedInParentIdx);
          }
          const slideOrder = Array.from({ length: remaining.length }, (_, i) => i)
            .filter((i) => remaining[i].nestedInParentIdx < 0 && !hasChildren.has(i))
            .sort((a, b) => (remaining[a].y + remaining[a].x) - (remaining[b].y + remaining[b].x));
          const epsS = 1e-4;
          const isRemClear = (skipIdx, tx, ty, tg) => {
            if (tx < 0 || ty < 0 || tx + tg.width > usableW || ty + tg.height > usableH) return false;
            const x1 = tx + epsS, y1 = ty + epsS, x2 = tx + tg.width - epsS, y2 = ty + tg.height - epsS;
            for (let q = 0; q < remaining.length; q++) {
              if (q === skipIdx) continue;
              const pq = remaining[q];
              if (x2 <= pq.x || pq.x + pq.w <= x1 || y2 <= pq.y || pq.y + pq.h <= y1) continue;
              if (polygonsCollide(pq, tx, ty, tg.width, tg.height, tg)) return false;
            }
            return true;
          };
          for (let si = 0; si < slideOrder.length; si++) {
            const idx = slideOrder[si];
            const it = remaining[idx];
            if (it.x <= 0.25 && it.y <= 0.25) continue;
            const others = [];
            for (let q = 0; q < remaining.length; q++) if (q !== idx) others.push(remaining[q]);
            const tucked = fastSlideToGravity(others, it.x, it.y, it.w, it.h, it.geom, [8.0, 2.0, 0.5], nearBuf, nearSubBuf);
            const nx = tucked[0], ny = tucked[1];
            if ((nx < it.x - 0.5 || ny < it.y - 0.5) && isRemClear(idx, nx, ny, it.geom)) {
              const dx = nx - it.x, dy = ny - it.y;
              it.x = nx; it.y = ny;
              for (let v = 0; v < it.worldPoly.length; v++) { it.worldPoly[v].x += dx; it.worldPoly[v].y += dy; }
              for (let v = 0; v < it.rawWorldPoly.length; v++) { it.rawWorldPoly[v].x += dx; it.rawWorldPoly[v].y += dy; }
              if (it.worldHoles) {
                for (let h = 0; h < it.worldHoles.length; h++) {
                  const wh = it.worldHoles[h];
                  wh.minX += dx; wh.maxX += dx; wh.minY += dy; wh.maxY += dy;
                  for (let v = 0; v < wh.poly.length; v++) { wh.poly[v].x += dx; wh.poly[v].y += dy; }
                }
              }
              const pr = placements[it.placementRecordIdx];
              if (pr) { pr.xMm += dx; pr.yMm += dy; }
            }
          }
        }
      }
    }
    // Recompute sheet-0 maxUsedX/maxUsedY if any overflow items pulled onto sheet 0
    if (sheets.length > 0) {
      maxUsedX = 0; maxUsedY = 0;
      for (const it of sheets[0]) {
        if (sheetMargin + it.x + it.w > maxUsedX) maxUsedX = sheetMargin + it.x + it.w;
        if (sheetMargin + it.y + it.h > maxUsedY) maxUsedY = sheetMargin + it.y + it.h;
      }
    }
  }

  // FINAL ZERO-OVERLAP & BOUNDS SAFETY AUDIT for all sheets (strict exact polygonsCollide check)
  if (!isCoarse) {
    const epsA = 1e-4;
    const isItemClearAt = (sheetList, skipIdx, tx, ty, tg) => {
      if (tx < -0.01 || ty < -0.01 || tx + tg.width > usableW + 0.01 || ty + tg.height > usableH + 0.01) return false;
      const x1 = tx + epsA, y1 = ty + epsA, x2 = tx + tg.width - epsA, y2 = ty + tg.height - epsA;
      for (let q = 0; q < sheetList.length; q++) {
        if (q === skipIdx) continue;
        const pq = sheetList[q];
        if (x2 <= pq.x || pq.x + pq.w <= x1 || y2 <= pq.y || pq.y + pq.h <= y1) continue;
        if (polygonsCollide(pq, tx, ty, tg.width, tg.height, tg)) return false;
      }
      return true;
    };
    const updateItemCoords = (it, dstSheetIdx, nx, ny) => {
      const dx = nx - it.x;
      const dy = ny - it.y;
      it.x = nx;
      it.y = ny;
      for (let v = 0; v < it.worldPoly.length; v++) { it.worldPoly[v].x += dx; it.worldPoly[v].y += dy; }
      for (let v = 0; v < it.rawWorldPoly.length; v++) { it.rawWorldPoly[v].x += dx; it.rawWorldPoly[v].y += dy; }
      if (it.worldHoles) {
        for (let h = 0; h < it.worldHoles.length; h++) {
          const wh = it.worldHoles[h];
          wh.minX += dx; wh.maxX += dx; wh.minY += dy; wh.maxY += dy;
          for (let v = 0; v < wh.poly.length; v++) { wh.poly[v].x += dx; wh.poly[v].y += dy; }
        }
      }
      const pr = placements[it.placementRecordIdx];
      if (pr) {
        const sheetOffsetX = dstSheetIdx * (sheetWidth + sheetGapMm);
        const pivotOffsetX = Number.isFinite(it.geom.originOffsetX) ? it.geom.originOffsetX : it.geom.width * 0.5;
        const pivotOffsetY = Number.isFinite(it.geom.originOffsetY) ? it.geom.originOffsetY : it.geom.height * 0.5;
        pr.sheetIndex = dstSheetIdx;
        pr.xMm = sheetOffsetX + sheetMargin + nx + pivotOffsetX;
        pr.yMm = sheetMargin + ny + pivotOffsetY;
      }
    };
    let auditModified = false;
    for (let shIdx = 0; shIdx < sheets.length; shIdx++) {
      const sh = sheets[shIdx];
      const toOverflow = [];
      for (let i = 0; i < sh.length; i++) {
        const it = sh[i];
        let needsFix = it.x < -0.05 || it.y < -0.05 || it.x + it.w > usableW + 0.05 || it.y + it.h > usableH + 0.05;
        if (!needsFix && it.nestedInParentIdx >= 0) {
          const parent = sh[it.nestedInParentIdx];
          if (!parent || !parent.worldHoles || parent.worldHoles.length === 0) {
            needsFix = true;
          } else {
            let fitsAnyHole = false;
            for (let hi = 0; hi < parent.worldHoles.length; hi++) {
              if (fitsStrictlyInsideHole(parent.worldHoles[hi], it.x, it.y, it.geom)) {
                fitsAnyHole = true;
                break;
              }
            }
            if (!fitsAnyHole) needsFix = true;
          }
        }
        if (!needsFix) {
          for (let j = 0; j < i; j++) {
            const pj = sh[j];
            if (it.nestedInParentIdx === j || pj.nestedInParentIdx === i) continue;
            if (it.x + it.w - epsA <= pj.x || pj.x + pj.w <= it.x + epsA || it.y + it.h - epsA <= pj.y || pj.y + pj.h <= it.y + epsA) continue;
            if (polygonsCollide(pj, it.x, it.y, it.w, it.h, it.geom)) {
              needsFix = true;
              break;
            }
          }
        }
        if (!needsFix) continue;
        // Detach any children nested inside this parent's hole before relocating/overflowing it
        for (let ci = 0; ci < sh.length; ci++) {
          if (sh[ci].nestedInParentIdx === i) sh[ci].nestedInParentIdx = -1;
        }
        // 1) Try relocating cleanly into an open collision-free slot on the same sheet
        const sxMax = Math.max(0, usableW - it.w);
        const syMax = Math.max(0, usableH - it.h);
        let rescued = false;
        const stepX = Math.max(12, sxMax / 18);
        const stepY = Math.max(12, syMax / 14);
        for (let gy = 0; gy <= syMax + 0.05 && !rescued; gy += stepY) {
          for (let gx = 0; gx <= sxMax + 0.05 && !rescued; gx += stepX) {
            const tx = Math.min(sxMax, gx);
            const ty = Math.min(syMax, gy);
            if (isItemClearAt(sh, i, tx, ty, it.geom)) {
              it.nestedInParentIdx = -1;
              updateItemCoords(it, shIdx, tx, ty);
              rescued = true;
              auditModified = true;
            }
          }
        }
        if (!rescued) {
          toOverflow.push(i);
          auditModified = true;
        }
      }
      if (toOverflow.length > 0) {
        const dropSet = new Set(toOverflow);
        const oldToNewIdx = new Map();
        const kept = [];
        for (let i = 0; i < sh.length; i++) {
          if (dropSet.has(i)) {
            const bad = sh[i];
            bad.nestedInParentIdx = -1;
            let placedOv = false;
            for (let ovIdx = shIdx + 1; ovIdx < sheets.length && !placedOv; ovIdx++) {
              const ovSh = sheets[ovIdx];
              const ovMaxX = Math.max(0, usableW - bad.w);
              const ovMaxY = Math.max(0, usableH - bad.h);
              for (let gy = 0; gy <= ovMaxY + 0.05 && !placedOv; gy += Math.max(16, ovMaxY / 12)) {
                for (let gx = 0; gx <= ovMaxX + 0.05 && !placedOv; gx += Math.max(16, ovMaxX / 12)) {
                  const tx = Math.min(ovMaxX, gx);
                  const ty = Math.min(ovMaxY, gy);
                  if (isItemClearAt(ovSh, -1, tx, ty, bad.geom)) {
                    updateItemCoords(bad, ovIdx, tx, ty);
                    ovSh.push(bad);
                    placedOv = true;
                  }
                }
              }
            }
            if (!placedOv) {
              const newIdx = sheets.length;
              sheets.push([]);
              updateItemCoords(bad, newIdx, 0, 0);
              sheets[newIdx].push(bad);
            }
          } else {
            oldToNewIdx.set(i, kept.length);
            kept.push(sh[i]);
          }
        }
        for (let ki = 0; ki < kept.length; ki++) {
          if (kept[ki].nestedInParentIdx >= 0) {
            const mapped = oldToNewIdx.get(kept[ki].nestedInParentIdx);
            kept[ki].nestedInParentIdx = typeof mapped === 'number' ? mapped : -1;
          }
        }
        sheets[shIdx] = kept;
      }
    }
    if (auditModified && sheets.length > 0) {
      maxUsedX = 0;
      maxUsedY = 0;
      for (const it of sheets[0]) {
        if (sheetMargin + it.x + it.w > maxUsedX) maxUsedX = sheetMargin + it.x + it.w;
        if (sheetMargin + it.y + it.h > maxUsedY) maxUsedY = sheetMargin + it.y + it.h;
      }
    }
  }

  // Remove any empty sheets before computing utilization & box areas
  for (let sIdx = sheets.length - 1; sIdx >= 0; sIdx--) {
    if (sheets[sIdx].length === 0 && sheets.length > 1) {
      sheets.splice(sIdx, 1);
      for (let r = sIdx; r < sheets.length; r++) {
        const newOffset = r * (sheetWidth + sheetGapMm);
        for (const item of sheets[r]) {
          const pr = placements[item.placementRecordIdx];
          if (pr) {
            const oldOffset = pr.sheetIndex * (sheetWidth + sheetGapMm);
            pr.xMm += newOffset - oldOffset;
            pr.sheetIndex = r;
          }
        }
      }
    }
  }

  const sheetsUsed = sheets.length;
  const totalSheetArea = sheetWidth * sheetHeight * sheetsUsed;
  let sumUsedBoxArea = 0;
  for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
    const sh = sheets[sIdx];
    let sx = 0, sy = 0;
    for (let i = 0; i < sh.length; i++) {
      const it = sh[i];
      if (sheetMargin + it.x + it.w > sx) sx = sheetMargin + it.x + it.w;
      if (sheetMargin + it.y + it.h > sy) sy = sheetMargin + it.y + it.h;
    }
    sheetMetaMaxX[sIdx] = sx;
    sheetMetaMaxY[sIdx] = sy;
    sumUsedBoxArea += sx * sy;
  }
  if (sheets.length > 0) {
    maxUsedX = sheetMetaMaxX[0];
    maxUsedY = sheetMetaMaxY[0];
  }
  const usedBoxArea = Math.max(1, sumUsedBoxArea);

  const utilizationPercent = Number(Math.min(100, (partsAreaMm2 / Math.max(1, totalSheetArea)) * 100).toFixed(1));
  const compactEfficiencyPercent = Number(Math.min(100, (partsAreaMm2 / usedBoxArea) * 100).toFixed(1));
  const clusterBoundingBoxWasteRatio = Math.max(0, 1 - partsAreaMm2 / usedBoxArea);
  const clusterBoundingBoxExcessRatio = Math.max(0, (usedBoxArea - partsAreaMm2) / Math.max(1, partsAreaMm2));
  const clusterBoundingBoxPerimeter = 2 * (maxUsedX + maxUsedY);
  const idealSquarePerimeter = 4 * Math.sqrt(Math.max(1, partsAreaMm2));
  const clusterPerimeterExpansionRatio = clusterBoundingBoxPerimeter / Math.max(1, idealSquarePerimeter);
  const totalSheetAreaUsageRatio = Math.max(0, (totalSheetArea - partsAreaMm2) / Math.max(1, totalSheetArea));
  const gravityMomentNormalized = gravityMomentSum / Math.max(1, partsAreaMm2);

  const cleanOffcutRatio = Math.max(
    Math.max(0, sheetWidth - maxUsedX) * sheetHeight,
    sheetWidth * Math.max(0, sheetHeight - maxUsedY)
  ) / Math.max(1, sheetWidth * sheetHeight);
  const clusterBoundingBoxReductionTerm =
    (clusterBoundingBoxWasteRatio * 15000 +
      clusterBoundingBoxExcessRatio * 4200 +
      clusterPerimeterExpansionRatio * 850 +
      gravityMomentNormalized * 3.8 -
      cleanOffcutRatio * 2400 -
      totalContactPerimeterMm * 1.55) *
    compactFirstWeight;
  const totalSheetAreaUsageTerm = (totalSheetAreaUsageRatio * 3600) / compactFirstWeight;
  const fitness = sheetsUsed * 1e6 + clusterBoundingBoxReductionTerm + totalSheetAreaUsageTerm;

  const result = {
    fitness,
    sheetsUsed,
    placedCount: placements.length,
    partsAreaMm2: Math.round(partsAreaMm2),
    boundingBoxWidthMm: Math.round(maxUsedX),
    boundingBoxHeightMm: Math.round(maxUsedY),
    utilizationPercent,
    compactEfficiencyPercent,
    totalContactPerimeterMm: Math.round(totalContactPerimeterMm),
    gravityMomentNormalized: Number(gravityMomentNormalized.toFixed(2)),
    compactFirstWeightModifier: compactFirstWeight,
    placements,
    winningChromosome: {
      sequence: seq.slice(),
      rotations: rots.slice()
    }
  };

  if (evalCache && evalCache.size < 1024) {
    evalCache.set(chromKey, result);
  }
  return result;
}

/**
 * Order Crossover (OX1) for permutation sequences + uniform gene crossover for rotations
 */
function crossoverChromosomes(parentA, parentB, numParts) {
  if (numParts <= 2) {
    return {
      sequence: parentA.sequence.slice(),
      rotations: parentB.rotations.slice()
    };
  }

  const cut1 = Math.floor(Math.random() * (numParts - 1));
  const cut2 = cut1 + 1 + Math.floor(Math.random() * (numParts - cut1 - 1));

  const childSeq = new Array(numParts).fill(-1);
  const inChild = new Uint8Array(numParts);

  for (let i = cut1; i <= cut2; i++) {
    const gene = parentA.sequence[i];
    childSeq[i] = gene;
    inChild[gene] = 1;
  }

  let writeIdx = (cut2 + 1) % numParts;
  for (let i = 0; i < numParts; i++) {
    const cand = parentB.sequence[(cut2 + 1 + i) % numParts];
    if (!inChild[cand]) {
      childSeq[writeIdx] = cand;
      inChild[cand] = 1;
      writeIdx = (writeIdx + 1) % numParts;
    }
  }

  const childRots = new Array(numParts);
  for (let i = 0; i < numParts; i++) {
    childRots[i] = Math.random() < 0.5 ? parentA.rotations[i] : parentB.rotations[i];
  }

  return { sequence: childSeq, rotations: childRots };
}

/**
 * Hybrid Adaptive Mutation + 2-Opt Sequence Inversion Operator
 */
function mutateChromosome(chrom, mutationRate, allowRotation90, parts) {
  const n = chrom.sequence.length;
  if (n > 1 && Math.random() < mutationRate) {
    if (n >= 4 && Math.random() < 0.45) {
      let i = Math.floor(Math.random() * (n - 1));
      let j = i + 1 + Math.floor(Math.random() * (n - i - 1));
      while (i < j) {
        const tmp = chrom.sequence[i];
        chrom.sequence[i] = chrom.sequence[j];
        chrom.sequence[j] = tmp;
        i++;
        j--;
      }
    } else {
      // Pick two parts with distinct phenotype signatures so swap mutations never waste an evaluation
      let i = Math.floor(Math.random() * n);
      let j = Math.floor(Math.random() * n);
      if (parts) {
        const tagI = parts[chrom.sequence[i]] ? getPartPhenoTag(parts[chrom.sequence[i]]) : "";
        for (let t = 0; t < 6; t++) {
          const candJ = Math.floor(Math.random() * n);
          const tagJ = parts[chrom.sequence[candJ]] ? getPartPhenoTag(parts[chrom.sequence[candJ]]) : "";
          if (candJ !== i && tagJ !== tagI) {
            j = candJ;
            break;
          }
        }
      }
      const tmp = chrom.sequence[i];
      chrom.sequence[i] = chrom.sequence[j];
      chrom.sequence[j] = tmp;
    }
  }

  if (allowRotation90) {
    for (let i = 0; i < n; i++) {
      if (Math.random() < mutationRate * 0.65) {
        const pt = parts && parts[i];
        if (!pt) continue;
        const uniqueAngles = resolveUniqueCandidateAngles(pt, chrom.rotations[i] || 0, true);
        if (uniqueAngles.length <= 1) continue;
        // Pick a genuinely distinct orientation rather than re-picking the current angle
        chrom.rotations[i] = uniqueAngles[1 + Math.floor(Math.random() * (uniqueAngles.length - 1))];
      }
    }
  }
}

let persistentSessionKey = "";
const persistentGeoCache = new Map();
const persistentEvalCache = new Map();

function ensurePersistentSessionCaches(req, parts) {
  const sKey =
    req.sessionKey ||
    (parts.length +
      "_" +
      req.sheetWidth +
      "x" +
      req.sheetHeight +
      "_" +
      req.partSpacing +
      "_" +
      (parts[0] ? parts[0].signature : ""));
  // Always ensure compact integer _phenoId is assigned on the incoming parts array
  const tagToId = new Map();
  let nextPid = 0;
  for (let pIdx = 0; pIdx < parts.length; pIdx++) {
    const part = parts[pIdx];
    const tag = getPartPhenoTag(part);
    let pid = tagToId.get(tag);
    if (pid === undefined) {
      pid = nextPid++;
      tagToId.set(tag, pid);
    }
    part._phenoId = pid;
  }

  if (sKey !== persistentSessionKey) {
    persistentSessionKey = sKey;
    persistentGeoCache.clear();
    persistentEvalCache.clear();

    // Pre-warm each UNIQUE phenotype x rotation angle ONCE per session (4x-8x faster on duplicates!)
    const warmedPid = new Set();
    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      const part = parts[pIdx];
      const pid = part._phenoId;
      if (warmedPid.has(pid)) continue;
      warmedPid.add(pid);
      const uniqueAngles = resolveUniqueCandidateAngles(part, 0, req.allowRotation90);
      for (let a = 0; a < uniqueAngles.length; a++) {
        const ang = uniqueAngles[a];
        const cKey = "P" + pid + "_" + ang;
        if (!persistentGeoCache.has(cKey)) {
          persistentGeoCache.set(cKey, rotateAndNormalizePolygon(part.polygon, ang, req.partSpacing, part.holes));
        }
      }
    }
  }
  return { geoCache: persistentGeoCache, evalCache: persistentEvalCache };
}

function unpackPartsFromBuffers(packed) {
  if (!packed || !packed.partCount) return [];
  const n = packed.partCount;
  const scalars = packed.partScalars;
  const polyOff = packed.polyOffsets;
  const polyLen = packed.polyLengths;
  const polyCoords = packed.polyCoords;
  const holeCounts = packed.holeCounts;
  const holeListOff = packed.holeListOffsets;
  const holeVertOff = packed.holeVertOffsets;
  const holeVertLen = packed.holeVertLengths;
  const holeCoords = packed.holeCoords;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const sBase = i * 6;
    const pOff = polyOff[i] * 2;
    const pLen = polyLen[i];
    const polygon = new Array(pLen);
    for (let v = 0; v < pLen; v++) {
      polygon[v] = { x: polyCoords[pOff + v * 2], y: polyCoords[pOff + v * 2 + 1] };
    }
    const hCount = holeCounts[i];
    let holes = undefined;
    if (hCount > 0) {
      holes = new Array(hCount);
      const hStart = holeListOff[i];
      for (let h = 0; h < hCount; h++) {
        const hvOff = holeVertOff[hStart + h] * 2;
        const hvLen = holeVertLen[hStart + h];
        const hPoly = new Array(hvLen);
        for (let v = 0; v < hvLen; v++) {
          hPoly[v] = { x: holeCoords[hvOff + v * 2], y: holeCoords[hvOff + v * 2 + 1] };
        }
        holes[h] = hPoly;
      }
    }
    out[i] = {
      id: packed.ids[i],
      originalIndex: Math.round(scalars[sBase]),
      width: scalars[sBase + 1],
      height: scalars[sBase + 2],
      area: scalars[sBase + 3],
      currentRotation: scalars[sBase + 4],
      isTopper: scalars[sBase + 5] > 0.5,
      signature: packed.signatures[i],
      polygon,
      holes
    };
  }
  return out;
}

function packEvaluationForTransfer(ev) {
  if (!ev || !ev.placements || ev.placements.length === 0) {
    return { evaluation: ev, packedPlacements: null, transferList: [] };
  }
  const pls = ev.placements;
  const n = pls.length;
  const buf = new Float32Array(n * 7);
  for (let i = 0; i < n; i++) {
    const p = pls[i];
    const base = i * 7;
    buf[base] = Number.isFinite(p.originalIndex) ? p.originalIndex : -1;
    buf[base + 1] = p.sheetIndex || 0;
    buf[base + 2] = p.xMm || 0;
    buf[base + 3] = p.yMm || 0;
    buf[base + 4] = p.widthMm || 0;
    buf[base + 5] = p.heightMm || 0;
    buf[base + 6] = p.rotationDeg || 0;
  }
  const clonedEval = Object.assign({}, ev, { placements: [] });
  return {
    evaluation: clonedEval,
    packedPlacements: buf,
    transferList: [buf.buffer]
  };
}

let _gAllowRot45 = false;

self.onmessage = function(e) {
  const req = e.data;
  _gAllowRot45 = Boolean(req.allowRotation45);
  const parts = req.packedParts ? unpackPartsFromBuffers(req.packedParts) : (req.parts || []);
  const numParts = parts.length;

  if (numParts === 0) {
    self.postMessage({
      type: req.mode === "EVALUATE_BATCH" ? "BATCH_COMPLETE" : "COMPLETE",
      workerId: req.workerId,
      batchId: req.batchId || 0,
      evaluation: null,
      eliteChromosomes: [],
      evaluationsCount: 0,
      cacheHits: 0
    });
    return;
  }

  const { geoCache, evalCache } = ensurePersistentSessionCaches(req, parts);

  // Fast Work-Stealing Batch Evaluation Mode
  if (req.mode === "EVALUATE_BATCH") {
    const batchChroms = req.seedChromosomes || [];
    const evaluatedBatch = [];
    let batchBestEval = null;
    let cacheHits = 0;
    let evaluationsCount = 0;

    const isCoarseReq = Boolean(req.coarseMode);
    for (let i = 0; i < batchChroms.length; i++) {
      const ch = batchChroms[i];
      const chromKey = (isCoarseReq ? "C:" : "F:") + buildCanonicalPhenotypeKey(ch.sequence, ch.rotations, parts, req.allowRotation90);
      if (evalCache.has(chromKey)) {
        cacheHits++;
      } else {
        evaluationsCount++;
      }
      const ev = evaluateChromosomeNFP(ch, parts, req, geoCache, evalCache);
      evaluatedBatch.push({
        sequence: ch.sequence.slice(),
        rotations: ch.rotations.slice(),
        fitness: ev.fitness,
        evaluation: ev
      });
      if (!batchBestEval || ev.fitness < batchBestEval.fitness) {
        batchBestEval = ev;
      }
    }

    evaluatedBatch.sort((a, b) => a.fitness - b.fitness);

    // Targeted Elite 2-Opt Sequence/Orientation Probe (skipped in coarse screening for pure speed;
    // runs only on full-precision competitive batches!)
    const refBest = Number(req.globalBestFitness) > 0 && isFinite(Number(req.globalBestFitness))
      ? Number(req.globalBestFitness)
      : Infinity;
    const isCompetitiveBatch =
      !isCoarseReq &&
      (req.batchId || 0) < 9000 &&
      evaluatedBatch.length > 0 &&
      (refBest === Infinity ? ((req.batchId || 0) % 2 === 1) : evaluatedBatch[0].fitness <= refBest * 1.08);
    if (isCompetitiveBatch && numParts >= 3) {
      const top = evaluatedBatch[0];
      const probeSeq = top.sequence.slice();
      const probeRots = top.rotations.slice();
      const batchSeed = (req.batchId || 0) + (req.workerId || 0);
      let swapped = false;
      for (let t = 0; t < Math.min(numParts - 1, 6); t++) {
        const swapPos = (batchSeed + t) % (numParts - 1);
        const pA = parts[probeSeq[swapPos]];
        const pB = parts[probeSeq[swapPos + 1]];
        if (pA && pB && getPartPhenoTag(pA) !== getPartPhenoTag(pB)) {
          const tmp = probeSeq[swapPos];
          probeSeq[swapPos] = probeSeq[swapPos + 1];
          probeSeq[swapPos + 1] = tmp;
          swapped = true;
          break;
        }
      }
      if (!swapped && req.allowRotation90) {
        const idxA = batchSeed % numParts;
        const ptA = parts[idxA];
        if (ptA) {
          const uAngles = resolveUniqueCandidateAngles(ptA, probeRots[idxA] || 0, true);
          if (uAngles.length > 1) probeRots[idxA] = uAngles[1];
        }
      }
      const probeChrom = { sequence: probeSeq, rotations: probeRots };
      const probeKey = "F:" + buildCanonicalPhenotypeKey(probeSeq, probeRots, parts, req.allowRotation90);
      if (!evalCache.has(probeKey)) {
        evaluationsCount++;
        const probeEval = evaluateChromosomeNFP(probeChrom, parts, req, geoCache, evalCache);
        if (probeEval.fitness < top.fitness) {
          evaluatedBatch.unshift({
            sequence: probeSeq,
            rotations: probeRots,
            fitness: probeEval.fitness,
            evaluation: probeEval
          });
          batchBestEval = probeEval;
        }
      } else {
        cacheHits++;
      }
    }

    let fitnessCostSum = 0;
    let fitnessScoreSum = 0;
    let maxFitnessScore = 0;
    for (let i = 0; i < evaluatedBatch.length; i++) {
      const fCost = evaluatedBatch[i].fitness;
      fitnessCostSum += fCost;
      const ev = evaluatedBatch[i].evaluation;
      const normScore = Number(
        (
          (ev ? ev.compactEfficiencyPercent * 0.65 + ev.utilizationPercent * 0.35 : 50) +
          Math.max(0, (1200000 - fCost) / 25000)
        ).toFixed(2)
      );
      fitnessScoreSum += normScore;
      if (normScore > maxFitnessScore) maxFitnessScore = normScore;
    }

    const count = Math.max(1, evaluatedBatch.length);
    const xfer = packEvaluationForTransfer(batchBestEval);
    const lightElites = evaluatedBatch.slice(0, 3).map((el) => ({
      sequence: el.sequence,
      rotations: el.rotations,
      fitness: el.fitness
    }));
    const msgPayload = {
      type: "BATCH_COMPLETE",
      workerId: req.workerId,
      batchId: req.batchId || 0,
      generation: req.generations || 1,
      evaluation: xfer.evaluation,
      packedPlacements: xfer.packedPlacements,
      eliteChromosomes: lightElites,
      evaluationsCount,
      cacheHits,
      bestFitness: batchBestEval ? Number(batchBestEval.fitness.toFixed(2)) : 0,
      averageFitness: Number((fitnessCostSum / count).toFixed(2)),
      maxFitnessScore,
      averageFitnessScore: Number((fitnessScoreSum / count).toFixed(2)),
      compactEfficiencyPercent: batchBestEval ? batchBestEval.compactEfficiencyPercent : 0,
      utilizationPercent: batchBestEval ? batchBestEval.utilizationPercent : 0
    };
    if (xfer.transferList.length > 0) {
      self.postMessage(msgPayload, xfer.transferList);
    } else {
      self.postMessage(msgPayload);
    }
    return;
  }

  const popSize = Math.max(4, req.populationSize || 12);
  const generations = Math.max(1, req.generations || 6);
  const baseMutationRate = req.mutationRate || 0.22;

  const population = [];
  const seeds = req.seedChromosomes || [];

  for (let i = 0; i < Math.min(popSize, seeds.length); i++) {
    population.push({
      sequence: seeds[i].sequence.slice(),
      rotations: seeds[i].rotations.slice()
    });
  }

  const angles = [0, 90, 180, 270];
  while (population.length < popSize) {
    const baseSeq = Array.from({ length: numParts }, (_, idx) => idx);
    baseSeq.sort((a, b) => (parts[b].area * (0.75 + Math.random() * 0.5)) - (parts[a].area * (0.75 + Math.random() * 0.5)));
    const rots = Array.from({ length: numParts }, () =>
      req.allowRotation90 ? angles[Math.floor(Math.random() * angles.length)] : 0
    );
    population.push({ sequence: baseSeq, rotations: rots });
  }

  let globalBestEval = null;
  let prevBestFitness = Infinity;
  let stagnantGens = 0;
  const coarseReq = Object.assign({}, req, { coarseMode: true });
  const bestUniqueElites = [];
  const bestUniqueKeys = new Set();
  const trackElite = (ind) => {
    if (!ind || !ind.evaluation || ind.evaluation.aborted) return;
    const k = buildCanonicalPhenotypeKey(ind.sequence, ind.rotations, parts, req.allowRotation90);
    if (bestUniqueKeys.has(k)) return;
    bestUniqueKeys.add(k);
    bestUniqueElites.push({ sequence: ind.sequence.slice(), rotations: ind.rotations.slice(), fitness: ind.fitness });
    bestUniqueElites.sort((a, b) => a.fitness - b.fitness);
    if (bestUniqueElites.length > 6) bestUniqueElites.length = 6;
  };

  for (let gen = 0; gen < generations; gen++) {
    for (let i = 0; i < population.length; i++) {
      const indiv = population[i];
      if (!indiv.evaluation) {
        indiv.evaluation = evaluateChromosomeNFP(indiv, parts, coarseReq, geoCache, evalCache);
        indiv.fitness = indiv.evaluation.fitness;
      }
      if (!indiv.evaluation.aborted && (!globalBestEval || indiv.evaluation.fitness < globalBestEval.fitness)) {
        globalBestEval = indiv.evaluation;
        coarseReq.maxAllowedSheets = indiv.evaluation.sheetsUsed;
      }
    }

    population.sort((a, b) => a.fitness - b.fitness);
    for (let i = 0; i < Math.min(3, population.length); i++) trackElite(population[i]);

    // Targeted Elite Local Search Hill-Climbing Probe (in fast coarseMode)
    if (numParts >= 3) {
      const elite = population[0];
      const probeSeq = elite.sequence.slice();
      const probeRots = elite.rotations.slice();
      const seedOffset = gen + req.workerId;
      for (let t = 0; t < Math.min(numParts - 1, 5); t++) {
        const swapPos = (seedOffset + t) % (numParts - 1);
        const pA = parts[probeSeq[swapPos]];
        const pB = parts[probeSeq[swapPos + 1]];
        if (pA && pB && getPartPhenoTag(pA) !== getPartPhenoTag(pB)) {
          const tmp = probeSeq[swapPos];
          probeSeq[swapPos] = probeSeq[swapPos + 1];
          probeSeq[swapPos + 1] = tmp;
          break;
        }
      }
      const probeChrom = { sequence: probeSeq, rotations: probeRots };
      const probeEval = evaluateChromosomeNFP(probeChrom, parts, coarseReq, geoCache, evalCache);
      if (probeEval.fitness < elite.fitness) {
        probeChrom.evaluation = probeEval;
        probeChrom.fitness = probeEval.fitness;
        population[0] = probeChrom;
        trackElite(probeChrom);
        if (!probeEval.aborted && probeEval.fitness < globalBestEval.fitness) {
          globalBestEval = probeEval;
          coarseReq.maxAllowedSheets = probeEval.sheetsUsed;
        }
      }
    }

    if (prevBestFitness - globalBestEval.fitness < 0.05) {
      stagnantGens++;
    } else {
      stagnantGens = 0;
    }
    prevBestFitness = globalBestEval.fitness;

    let fitnessCostSum = 0;
    let fitnessScoreSum = 0;
    let maxFitnessScore = 0;
    for (let i = 0; i < population.length; i++) {
      const fCost = population[i].fitness;
      fitnessCostSum += fCost;
      const ev = population[i].evaluation;
      const normScore = Number(
        (
          (ev ? ev.compactEfficiencyPercent * 0.65 + ev.utilizationPercent * 0.35 : 50) +
          Math.max(0, (1200000 - fCost) / 25000)
        ).toFixed(2)
      );
      fitnessScoreSum += normScore;
      if (normScore > maxFitnessScore) maxFitnessScore = normScore;
    }
    const averageFitness = Number((fitnessCostSum / Math.max(1, population.length)).toFixed(2));
    const averageFitnessScore = Number((fitnessScoreSum / Math.max(1, population.length)).toFixed(2));
    const convergenceGap = Math.abs(maxFitnessScore - averageFitnessScore);

    self.postMessage({
      type: "PROGRESS",
      workerId: req.workerId,
      generation: gen + 1,
      totalGenerations: generations,
      bestFitness: Number(globalBestEval.fitness.toFixed(2)),
      averageFitness: averageFitness,
      maxFitnessScore: maxFitnessScore,
      averageFitnessScore: averageFitnessScore,
      compactEfficiencyPercent: globalBestEval.compactEfficiencyPercent,
      utilizationPercent: globalBestEval.utilizationPercent
    });

    // Early termination when convergence reaches near-optimal compact packing or stagnates
    if (
      gen === generations - 1 ||
      (gen >= 1 && globalBestEval.sheetsUsed === 1 && globalBestEval.compactEfficiencyPercent >= 93.5) ||
      (gen >= 1 && stagnantGens >= 2)
    ) {
      break;
    }

    const dynamicMutationRate =
      convergenceGap < 1.25 ? Math.min(0.55, baseMutationRate * 1.65) : baseMutationRate;

    const nextGen = [population[0]];
    if (population.length > 1) nextGen.push(population[1]);

    const seenPheno = new Set();
    for (let i = 0; i < nextGen.length; i++) {
      seenPheno.add(buildCanonicalPhenotypeKey(nextGen[i].sequence, nextGen[i].rotations, parts, req.allowRotation90));
    }

    const selectTournamentParent = () => {
      let bestIdx = Math.floor(Math.random() * population.length);
      for (let t = 0; t < 2; t++) {
        const candIdx = Math.floor(Math.random() * population.length);
        if (candIdx < bestIdx) bestIdx = candIdx;
      }
      return population[bestIdx];
    };

    let attempts = 0;
    const maxAttempts = popSize * 6;
    while (nextGen.length < popSize && attempts < maxAttempts) {
      attempts++;
      const p1 = selectTournamentParent();
      const p2 = selectTournamentParent();
      const child = crossoverChromosomes(p1, p2, numParts);
      mutateChromosome(child, dynamicMutationRate, req.allowRotation90, parts);
      const pKey = buildCanonicalPhenotypeKey(child.sequence, child.rotations, parts, req.allowRotation90);
      if (seenPheno.has(pKey) || evalCache.has("C:" + pKey)) continue;
      seenPheno.add(pKey);
      nextGen.push(child);
    }

    population.length = 0;
    for (let i = 0; i < nextGen.length; i++) population.push(nextGen[i]);
  }

  // Stage 2: Full-precision NFP polish on the top-3 unique elites discovered during coarse evolution
  const fullReq = Object.assign({}, req, { coarseMode: false });
  let polishedBest = null;
  const polishCount = Math.min(3, bestUniqueElites.length);
  for (let i = 0; i < polishCount; i++) {
    const evFull = evaluateChromosomeNFP(bestUniqueElites[i], parts, fullReq, geoCache, evalCache);
    if (evFull && evFull.placements && evFull.placements.length > 0 && (!polishedBest || evFull.fitness < polishedBest.fitness)) {
      polishedBest = evFull;
    }
  }
  if (!polishedBest && population.length > 0) {
    polishedBest = evaluateChromosomeNFP(population[0], parts, fullReq, geoCache, evalCache);
  }

  const finalXfer = packEvaluationForTransfer(polishedBest || globalBestEval);
  const completePayload = {
    type: "COMPLETE",
    workerId: req.workerId,
    evaluation: finalXfer.evaluation,
    packedPlacements: finalXfer.packedPlacements
  };
  if (finalXfer.transferList.length > 0) {
    self.postMessage(completePayload, finalXfer.transferList);
  } else {
    self.postMessage(completePayload);
  }
};
`;

interface PooledNestingWorker {
  id: number;
  worker: Worker;
  url: string;
  busy: boolean;
}

let sharedWorkerBlobUrl: string | null = null;
const warmWorkerPool: PooledNestingWorker[] = [];
let nextWorkerIdCounter = 0;

function getSharedWorkerBlobUrl(): string {
  if (!sharedWorkerBlobUrl) {
    const blob = new Blob([NESTING_WORKER_SOURCE], { type: 'application/javascript' });
    sharedWorkerBlobUrl = URL.createObjectURL(blob);
  }
  return sharedWorkerBlobUrl;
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
    const url = getSharedWorkerBlobUrl();
    while (warmWorkerPool.length < desired) {
      const worker = new Worker(url);
      warmWorkerPool.push({
        id: nextWorkerIdCounter++,
        worker,
        url,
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
    const url = getSharedWorkerBlobUrl();
    const worker = new Worker(url);
    pooled = { id: nextWorkerIdCounter++, worker, url, busy: true };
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


