import { Point2D } from './NestingWorker';
import { getCanvasPixelsPerMm, NestableItem, performFastNesting } from './AxisLab_NestingEngine';
import { planMultiSheetNesting } from './AxisLab_MultiSheetEngine';
import { computeSelectedItemsNfpDebugData } from './AxisLab_EvolutionaryNesting';
import {
  MULTI_SHEET_GAP_MM,
  computeActiveSheetCount,
  getSheetCenterXMm,
  resolveNearestSheetIndex,
} from './AxisLab_SheetConstants';

export type PreflightIssueKind =
  | 'OVERLAP'
  | 'SELF_INTERSECTION'
  | 'THIN_WALL'
  | 'TIGHT_CLEARANCE'
  | 'OUT_OF_BOUNDS'
  | 'TINY_DETAIL';

export type PreflightSeverity = 'ERROR' | 'WARNING';

export interface PreflightIssue {
  id: string;
  kind: PreflightIssueKind;
  severity: PreflightSeverity;
  titleAr: string;
  detailAr: string;
  itemIds: string[];
  pointPx: Point2D;
  markerRadiusPx: number;
  measuredMm?: number;
  thresholdMm?: number;
  fixHintAr: string;
}

export interface PreflightCounts {
  overlaps: number;
  selfIntersections: number;
  thinWalls: number;
  tightClearances: number;
  outOfBounds: number;
  tinyDetails: number;
}

export interface PreflightReport {
  status: 'READY' | 'WARN' | 'BLOCKED';
  score: number;
  checkedItems: number;
  minWallMm: number;
  minClearanceMm: number;
  errorsCount: number;
  warningsCount: number;
  counts: PreflightCounts;
  issues: PreflightIssue[];
  durationMs: number;
}

export interface PreflightOptions {
  sheetWidthMm: number;
  sheetHeightMm: number;
  sheetMarginMm: number;
  partSpacingMm: number;
  minWallMm?: number;
  sheetGapMm?: number;
  activeSheetCount?: number;
}

type PreflightItem = NestableItem & {
  flipX?: boolean;
  flipY?: boolean;
  dxfData?: { layer: string; points: [number, number][]; closed?: boolean }[];
};

const cross2D = (a: Point2D, b: Point2D, c: Point2D): number =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

const segmentsProperlyCross = (
  a: Point2D,
  b: Point2D,
  c: Point2D,
  d: Point2D
): Point2D | null => {
  const d1 = cross2D(a, b, c);
  const d2 = cross2D(a, b, d);
  const d3 = cross2D(c, d, a);
  const d4 = cross2D(c, d, b);
  const eps = 1e-5;
  if (
    ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
    ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))
  ) {
    const denom = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    if (Math.abs(denom) < 1e-9) return null;
    const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / denom;
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  }
  return null;
};

const distPointToSegSq = (p: Point2D, a: Point2D, b: Point2D): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (p.x - px) ** 2 + (p.y - py) ** 2;
};

const minDistBetweenPolygons = (a: Point2D[], b: Point2D[]): { dist: number; point: Point2D } => {
  let bestSq = Infinity;
  let bestPt: Point2D = a[0] || { x: 0, y: 0 };
  const stepA = Math.max(1, Math.floor(a.length / 48));
  const stepB = Math.max(1, Math.floor(b.length / 48));
  for (let i = 0; i < a.length; i += stepA) {
    const p = a[i];
    for (let j = 0; j < b.length; j += stepB) {
      const q1 = b[j];
      const q2 = b[(j + stepB) % b.length];
      const dSq = distPointToSegSq(p, q1, q2);
      if (dSq < bestSq) {
        bestSq = dSq;
        bestPt = { x: (p.x + q1.x) * 0.5, y: (p.y + q1.y) * 0.5 };
      }
    }
  }
  for (let j = 0; j < b.length; j += stepB) {
    const p = b[j];
    for (let i = 0; i < a.length; i += stepA) {
      const q1 = a[i];
      const q2 = a[(i + stepA) % a.length];
      const dSq = distPointToSegSq(p, q1, q2);
      if (dSq < bestSq) {
        bestSq = dSq;
        bestPt = { x: (p.x + q1.x) * 0.5, y: (p.y + q1.y) * 0.5 };
      }
    }
  }
  return { dist: Math.sqrt(bestSq), point: bestPt };
};

const localToWorldPx = (
  ptMm: [number, number],
  item: PreflightItem,
  centerLocalMm: Point2D,
  pxPerMm: number
): Point2D => {
  const sx = (item.scaleX ?? item.scale ?? 1) * (item.flipX ? -1 : 1);
  const sy = (item.scaleY ?? item.scale ?? 1) * (item.flipY ? -1 : 1);
  const lx = (ptMm[0] - centerLocalMm.x) * sx * pxPerMm;
  const ly = (ptMm[1] - centerLocalMm.y) * sy * pxPerMm;
  const rad = ((Number(item.rotation) || 0) * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  return {
    x: item.x + lx * cosA - ly * sinA,
    y: item.y + lx * sinA + ly * cosA,
  };
};

const extractItemCenterMm = (item: PreflightItem): Point2D => {
  const paths = item.dxfData;
  if (!paths || paths.length === 0) return { x: 0, y: 0 };
  let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity;
  for (const p of paths) {
    if (String(p.layer || '').toUpperCase() !== 'CUT') continue;
    for (const [x, y] of p.points || []) {
      if (x < mnX) mnX = x;
      if (x > mxX) mxX = x;
      if (y < mnY) mnY = y;
      if (y > mxY) mxY = y;
    }
  }
  if (!Number.isFinite(mnX)) return { x: 0, y: 0 };
  return { x: (mnX + mxX) * 0.5, y: (mnY + mxY) * 0.5 };
};

const checkClosedLoopSelfIntersection = (pts: Point2D[]): Point2D | null => {
  const n = pts.length;
  if (n < 4) return null;
  const maxVerts = 400;
  const step = n > maxVerts ? Math.ceil(n / maxVerts) : 1;
  const sampled = step === 1 ? pts : pts.filter((_, i) => i % step === 0);
  const m = sampled.length;
  if (m < 4) return null;
  for (let i = 0; i < m; i++) {
    const a = sampled[i];
    const b = sampled[(i + 1) % m];
    const adx = b.x - a.x;
    const ady = b.y - a.y;
    if (adx * adx + ady * ady < 1e-8) continue;
    const aMinX = a.x < b.x ? a.x : b.x;
    const aMaxX = a.x > b.x ? a.x : b.x;
    const aMinY = a.y < b.y ? a.y : b.y;
    const aMaxY = a.y > b.y ? a.y : b.y;
    for (let j = i + 2; j < m; j++) {
      if (i === 0 && j === m - 1) continue;
      const c = sampled[j];
      const d = sampled[(j + 1) % m];
      const cMinX = c.x < d.x ? c.x : d.x;
      if (cMinX > aMaxX) continue;
      const cMaxX = c.x > d.x ? c.x : d.x;
      if (cMaxX < aMinX) continue;
      const cMinY = c.y < d.y ? c.y : d.y;
      if (cMinY > aMaxY) continue;
      const cMaxY = c.y > d.y ? c.y : d.y;
      if (cMaxY < aMinY) continue;
      const cdx = d.x - c.x;
      const cdy = d.y - c.y;
      if (cdx * cdx + cdy * cdy < 1e-8) continue;
      const hit = segmentsProperlyCross(a, b, c, d);
      if (hit) return hit;
    }
  }
  return null;
};

const detectThinWallPinchMm = (
  ptsMm: [number, number][],
  scaleAvg: number,
  minWallMm: number
): { minDistMm: number; midLocalMm: Point2D } | null => {
  const n = ptsMm.length;
  if (n < 6) return null;
  const cum = new Float64Array(n + 1);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = ptsMm[i];
    const b = ptsMm[(i + 1) % n];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cum[i + 1] = total;
  }
  const scaledMinArcMm = Math.max(minWallMm * 2.8, 7.5);
  if (total * scaleAvg < scaledMinArcMm * 2.5) return null;

  const invScale = 1 / Math.max(1e-6, scaleAvg);
  const step = Math.max(1, Math.floor(n / 90));
  let bestDistMm = minWallMm;
  let bestLocalLimit = minWallMm * invScale;
  let bestLocalSq = bestLocalLimit * bestLocalLimit;
  const minLocalSq = (0.08 * invScale) * (0.08 * invScale);
  let bestMid: Point2D | null = null;

  for (let i = 0; i < n; i += step) {
    const p: Point2D = { x: ptsMm[i][0], y: ptsMm[i][1] };
    const piArc = cum[i];
    for (let j = i + 2; j < n; j += step) {
      const a0 = ptsMm[j];
      const b0 = ptsMm[(j + 1) % n];
      const sMinX = (a0[0] < b0[0] ? a0[0] : b0[0]) - bestLocalLimit;
      if (p.x < sMinX) continue;
      const sMaxX = (a0[0] > b0[0] ? a0[0] : b0[0]) + bestLocalLimit;
      if (p.x > sMaxX) continue;
      const sMinY = (a0[1] < b0[1] ? a0[1] : b0[1]) - bestLocalLimit;
      if (p.y < sMinY) continue;
      const sMaxY = (a0[1] > b0[1] ? a0[1] : b0[1]) + bestLocalLimit;
      if (p.y > sMaxY) continue;

      const rawArcDiff = Math.abs(cum[j] - piArc);
      const wrapArc = Math.min(rawArcDiff, total - rawArcDiff) * scaleAvg;
      if (wrapArc < scaledMinArcMm) continue;

      const a: Point2D = { x: a0[0], y: a0[1] };
      const b: Point2D = { x: b0[0], y: b0[1] };
      const dSq = distPointToSegSq(p, a, b);
      // Ignore near-zero self-intersections (handled separately)
      if (dSq > minLocalSq && dSq < bestLocalSq) {
        bestLocalSq = dSq;
        const dLocal = Math.sqrt(dSq);
        bestLocalLimit = dLocal;
        bestDistMm = dLocal * scaleAvg;
        bestMid = { x: (p.x + a.x) * 0.5, y: (p.y + a.y) * 0.5 };
      }
    }
  }
  if (!bestMid) return null;
  return { minDistMm: bestDistMm, midLocalMm: bestMid };
};

const preflightReportCache = new Map<string, PreflightReport>();
const MAX_PREFLIGHT_CACHE = 24;

function fastPreflightItemsKey(items: PreflightItem[], options: PreflightOptions): string {
  let k = `${options.sheetWidthMm}x${options.sheetHeightMm}|${options.sheetMarginMm}|${options.partSpacingMm}|${options.minWallMm ?? 1.8}|${items.length}`;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const svg = it.svg || '';
    const sLen = svg.length;
    let h = 2166136261 >>> 0;
    const step = sLen > 2048 ? Math.max(1, (sLen / 192) | 0) : 1;
    for (let j = 0; j < sLen; j += step) {
      h ^= svg.charCodeAt(j);
      h = Math.imul(h, 16777619) >>> 0;
    }
    k += `|${it.id}:${(it.x || 0).toFixed(1)},${(it.y || 0).toFixed(1)},${(it.rotation || 0).toFixed(1)},${(it.scaleX ?? it.scale ?? 1).toFixed(2)},${(it.scaleY ?? it.scale ?? 1).toFixed(2)},${sLen}:${h.toString(36)}`;
  }
  return k;
}

export function runLaserPreflightCheck(
  items: PreflightItem[],
  options: PreflightOptions
): PreflightReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const pfCacheKey = items.length > 0 ? fastPreflightItemsKey(items, options) : '';
  if (pfCacheKey) {
    const hit = preflightReportCache.get(pfCacheKey);
    if (hit) return hit;
  }
  const minWallMm = Math.max(0.6, Number(options.minWallMm ?? 1.8));
  const safePartSpacingMm = Number.isFinite(Number(options.partSpacingMm))
    ? Math.max(0, Number(options.partSpacingMm))
    : 3;
  const minClearanceMm = Math.max(
    0.5,
    Math.min(safePartSpacingMm || 5, Math.max(1.2, (safePartSpacingMm || 5) * 0.72))
  );
  const pxPerMm = getCanvasPixelsPerMm(options.sheetWidthMm, options.sheetHeightMm);
  const issues: PreflightIssue[] = [];
  const counts: PreflightCounts = {
    overlaps: 0,
    selfIntersections: 0,
    thinWalls: 0,
    tightClearances: 0,
    outOfBounds: 0,
    tinyDetails: 0,
  };

  if (items.length === 0) {
    return {
      status: 'READY',
      score: 100,
      checkedItems: 0,
      minWallMm,
      minClearanceMm,
      errorsCount: 0,
      warningsCount: 0,
      counts,
      issues: [],
      durationMs: 0,
    };
  }

  // 1. Multi-sheet aware exact world-space NFP check for Overlaps & Out-of-Bounds
  const sheetGapMm = Number.isFinite(Number(options.sheetGapMm))
    ? Math.max(0, Number(options.sheetGapMm))
    : MULTI_SHEET_GAP_MM;
  const activeSheetCount =
    Number.isFinite(Number(options.activeSheetCount)) && Number(options.activeSheetCount) >= 1
      ? Math.floor(Number(options.activeSheetCount))
      : computeActiveSheetCount(
          items,
          pxPerMm,
          options.sheetWidthMm,
          sheetGapMm,
          1
        );

  // Bucket items by nearest valid sheet index so Sheet 2, 3, ... are validated in their own frame
  const sheetBuckets = new Map<number, PreflightItem[]>();
  const itemSheetOffsetPx = new Map<string, number>();
  const itemSheetIdxMap = new Map<string, number>();

  for (const it of items) {
    const cxMm = (Number(it.x) || 0) / (pxPerMm || 1);
    const sIdx = resolveNearestSheetIndex(cxMm, options.sheetWidthMm, sheetGapMm, activeSheetCount);
    const offsetPx = getSheetCenterXMm(sIdx, options.sheetWidthMm, sheetGapMm) * pxPerMm;
    itemSheetOffsetPx.set(it.id, offsetPx);
    itemSheetIdxMap.set(it.id, sIdx);
    const bucket = sheetBuckets.get(sIdx);
    const localItem: PreflightItem = offsetPx !== 0 ? { ...it, x: it.x - offsetPx } : it;
    if (bucket) bucket.push(localItem);
    else sheetBuckets.set(sIdx, [localItem]);
  }

  const nfpItems: ReturnType<typeof computeSelectedItemsNfpDebugData> = [];
  for (const [sIdx, bucket] of sheetBuckets.entries()) {
    const offsetPx = getSheetCenterXMm(sIdx, options.sheetWidthMm, sheetGapMm) * pxPerMm;
    const localNfp = computeSelectedItemsNfpDebugData(
      bucket,
      [],
      options.sheetWidthMm,
      options.sheetHeightMm,
      safePartSpacingMm
    );
    for (const entry of localNfp) {
      if (offsetPx !== 0) {
        nfpItems.push({
          ...entry,
          innerVerticesPx: (entry.innerVerticesPx || []).map((v) => ({ x: v.x + offsetPx, y: v.y })),
          sheetBoundaryIntersectionPointsPx: (entry.sheetBoundaryIntersectionPointsPx || []).map((p) => ({
            x: p.x + offsetPx,
            y: p.y,
          })),
        });
      } else {
        nfpItems.push(entry);
      }
    }
  }

  const byId = new Map(items.map((it) => [it.id, it]));
  const seenOverlapPairs = new Set<string>();
  const seenClearancePairs = new Set<string>();
  const usableW = Math.max(10, options.sheetWidthMm - Math.max(0, options.sheetMarginMm) * 2);
  const usableH = Math.max(10, options.sheetHeightMm - Math.max(0, options.sheetMarginMm) * 2);

  for (const d of nfpItems) {
    const it = byId.get(d.id);
    if (!it) continue;
    const sx = Math.abs(Number(it.scaleX ?? it.scale ?? 1));
    const sy = Math.abs(Number(it.scaleY ?? it.scale ?? 1));
    const partW = Math.max(0, Number(it.widthMm) || 0) * sx;
    const partH = Math.max(0, Number(it.heightMm) || 0) * sy;
    const physicallyTooLarge =
      !(partW <= usableW + 0.5 && partH <= usableH + 0.5) &&
      !(partH <= usableW + 0.5 && partW <= usableH + 0.5);

    if (d.hasSheetBoundaryIntersection || physicallyTooLarge) {
      counts.outOfBounds++;
      const pt = d.sheetBoundaryIntersectionPointsPx?.[0] || { x: it.x, y: it.y };
      const sIdx = itemSheetIdxMap.get(d.id) ?? 0;
      issues.push({
        id: `oob_${d.id}`,
        kind: 'OUT_OF_BOUNDS',
        severity: 'ERROR',
        titleAr: physicallyTooLarge
          ? `أكبر من مقاس اللوح: ${it.name}`
          : `خارج حدود لوح ${sIdx + 1}: ${it.name}`,
        detailAr: physicallyTooLarge
          ? `أبعاد القطعة (${Math.round(partW)}×${Math.round(partH)} مم) أكبر من مساحة القص الصالحة للوح (${Math.round(usableW)}×${Math.round(usableH)} مم).`
          : `القطعة تتجاوز الهامش الآمن خارج جميع الألواح النشطة (${activeSheetCount} لوح · ${options.sheetWidthMm}×${options.sheetHeightMm} مم).`,
        itemIds: [d.id],
        pointPx: pt,
        markerRadiusPx: 22,
        measuredMm: Number(Math.max(0.1, d.sheetBoundaryViolationMm).toFixed(1)),
        fixHintAr: physicallyTooLarge
          ? 'صغّر أبعاد القطعة لتناسب مقاس اللوح أو قسّمها'
          : 'اسحب القطعة لداخل أحد الألواح أو أعد تشغيل التعشيش',
      });
    }

    if (d.hasOverlap && d.overlappingWithIds.length > 0) {
      for (const otherId of d.overlappingWithIds) {
        const pairKey = d.id < otherId ? `${d.id}|${otherId}` : `${otherId}|${d.id}`;
        if (seenOverlapPairs.has(pairKey)) continue;
        seenOverlapPairs.add(pairKey);
        const other = byId.get(otherId);
        counts.overlaps++;
        const pt = {
          x: (it.x + (other?.x ?? it.x)) * 0.5,
          y: (it.y + (other?.y ?? it.y)) * 0.5,
        };
        issues.push({
          id: `ov_${pairKey}`,
          kind: 'OVERLAP',
          severity: 'ERROR',
          titleAr: `تداخل قص بين قطعتين`,
          detailAr: `${it.name} متداخلة مع ${other?.name || 'قطعة أخرى'} — الليزر سيحرق أو يفصل المسارين.`,
          itemIds: [d.id, otherId],
          pointPx: pt,
          markerRadiusPx: 24,
          measuredMm: 0,
          thresholdMm: options.partSpacingMm,
          fixHintAr: 'استخدم الإصلاح التلقائي للفصل أو فعّل جذب التباعد',
        });
      }
    }
  }

  // 2. Pairwise Thermal Clearance (non-overlapping pairs within the same sheet)
  for (let i = 0; i < nfpItems.length; i++) {
    const a = nfpItems[i];
    const polyA = a.innerVerticesPx || [];
    if (polyA.length < 3) continue;
    const itA = byId.get(a.id);
    if (!itA) continue;
    const sheetA = itemSheetIdxMap.get(a.id) ?? 0;
    const radA = Math.max(itA.widthMm || 60, itA.heightMm || 60) * pxPerMm * 0.72;

    for (let j = i + 1; j < nfpItems.length; j++) {
      const b = nfpItems[j];
      if ((itemSheetIdxMap.get(b.id) ?? 0) !== sheetA) continue;
      const pairKey = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
      if (seenOverlapPairs.has(pairKey) || seenClearancePairs.has(pairKey)) continue;
      const itB = byId.get(b.id);
      if (!itB) continue;
      const radB = Math.max(itB.widthMm || 60, itB.heightMm || 60) * pxPerMm * 0.72;
      if (Math.hypot(itA.x - itB.x, itA.y - itB.y) > radA + radB + minClearanceMm * pxPerMm * 2) {
        continue;
      }
      const polyB = b.innerVerticesPx || [];
      if (polyB.length < 3) continue;
      const { dist, point } = minDistBetweenPolygons(polyA, polyB);
      const distMm = dist / pxPerMm;
      if (distMm > 0.05 && distMm < minClearanceMm) {
        seenClearancePairs.add(pairKey);
        counts.tightClearances++;
        issues.push({
          id: `clr_${pairKey}`,
          kind: 'TIGHT_CLEARANCE',
          severity: 'WARNING',
          titleAr: `مسافة حرارية ضيقة (${distMm.toFixed(1)} مم)`,
          detailAr: `${itA.name} قريبة جداً من ${itB.name} (الحد الآمن ${minClearanceMm.toFixed(1)} مم).`,
          itemIds: [a.id, b.id],
          pointPx: point,
          markerRadiusPx: 18,
          measuredMm: Number(distMm.toFixed(2)),
          thresholdMm: minClearanceMm,
          fixHintAr: 'أبعد القطعتين قليلاً لتفادي الاحتراق أو تليين الحافة',
        });
      }
    }
  }

  // 3. Per-Item Geometry Integrity: Self-Intersections, Thin Walls & Tiny Micro-Cutouts
  for (const item of items) {
    const scaleAvg =
      (Math.abs(item.scaleX ?? item.scale ?? 1) + Math.abs(item.scaleY ?? item.scale ?? 1)) * 0.5;
    const centerMm = extractItemCenterMm(item);
    const cutPaths = (item.dxfData || []).filter(
      (p) => String(p.layer || '').toUpperCase() === 'CUT' && (p.points || []).length >= 3
    );

    if (cutPaths.length > 0) {
      let itemSelfHitReported = false;
      let itemThinWallReported = false;
      let tinyLoopCount = 0;
      let firstTinyPt: Point2D | null = null;

      for (let pIdx = 0; pIdx < cutPaths.length; pIdx++) {
        const path = cutPaths[pIdx];
        const ptsMm = path.points;
        const ptsPx = ptsMm.map((pt) => localToWorldPx(pt, item, centerMm, pxPerMm));

        // Micro/tiny closed cutout check
        if (path.closed !== false) {
          let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity;
          for (const [x, y] of ptsMm) {
            if (x < mnX) mnX = x;
            if (x > mxX) mxX = x;
            if (y < mnY) mnY = y;
            if (y > mxY) mxY = y;
          }
          const spanW = (mxX - mnX) * scaleAvg;
          const spanH = (mxY - mnY) * scaleAvg;
          if (spanW > 0.05 && spanH > 0.05 && spanW < 1.3 && spanH < 1.3) {
            tinyLoopCount++;
            if (!firstTinyPt) {
              firstTinyPt = localToWorldPx([(mnX + mxX) * 0.5, (mnY + mxY) * 0.5], item, centerMm, pxPerMm);
            }
            continue;
          }

          // Self-intersection (twisted stick / crossed contour) check
          if (!itemSelfHitReported) {
            const selfHit = checkClosedLoopSelfIntersection(ptsPx);
            if (selfHit) {
              itemSelfHitReported = true;
              counts.selfIntersections++;
              issues.push({
                id: `self_${item.id}_${pIdx}`,
                kind: 'SELF_INTERSECTION',
                severity: 'ERROR',
                titleAr: `تقاطع ذاتي في المسار: ${item.name}`,
                detailAr: `يوجد مسار قص يلتف أو يتقاطع مع نفسه (مثل عنق عمود ملتف) مما يسبب كسر القطعة.`,
                itemIds: [item.id],
                pointPx: selfHit,
                markerRadiusPx: 20,
                fixHintAr: 'أعد توليد التصميم أو عدّل عرض العمود / الزاوية',
              });
            }
          }

          // Thin-wall pinch check on outer contours (skip very small holes)
          if (!itemThinWallReported && spanW >= 8 && spanH >= 8 && cutPaths.length <= 24) {
            const pinch = detectThinWallPinchMm(ptsMm, scaleAvg, minWallMm);
            if (pinch) {
              itemThinWallReported = true;
              counts.thinWalls++;
              issues.push({
                id: `thin_${item.id}_${pIdx}`,
                kind: 'THIN_WALL',
                severity: 'WARNING',
                titleAr: `جدار رفيع (${pinch.minDistMm.toFixed(1)} مم): ${item.name}`,
                detailAr: `أضيق نقطة في المسار أقل من الحد الآمن (${minWallMm.toFixed(1)} مم) وقد تنكسر عند القص.`,
                itemIds: [item.id],
                pointPx: localToWorldPx([pinch.midLocalMm.x, pinch.midLocalMm.y], item, centerMm, pxPerMm),
                markerRadiusPx: 18,
                measuredMm: Number(pinch.minDistMm.toFixed(2)),
                thresholdMm: minWallMm,
                fixHintAr: 'زِد عرض العمود أو سماكة الإطار أو كبّر الحجم',
              });
            }
          }
        }
      }

      if (tinyLoopCount > 0 && firstTinyPt) {
        counts.tinyDetails++;
        issues.push({
          id: `tiny_${item.id}`,
          kind: 'TINY_DETAIL',
          severity: 'WARNING',
          titleAr: `تفاصيل قص دقيقة جداً (${tinyLoopCount}): ${item.name}`,
          detailAr: `توجد ثقوب/قطع أصغر من 1.3 مم قد تحترق أو تسقط داخل شبكة الليزر.`,
          itemIds: [item.id],
          pointPx: firstTinyPt,
          markerRadiusPx: 16,
          measuredMm: 1.2,
          thresholdMm: 1.3,
          fixHintAr: 'حوّل التفاصيل الصغيرة إلى حفر (ENGRAVE) أو كبّر التصميم',
        });
      }
    } else {
      // Fallback: check extracted NFP polygon for self-intersection
      const nfp = nfpItems.find((d) => d.id === item.id);
      if (nfp && (nfp.innerVerticesPx || []).length >= 4) {
        const hit = checkClosedLoopSelfIntersection(nfp.innerVerticesPx || []);
        if (hit) {
          counts.selfIntersections++;
          issues.push({
            id: `self_${item.id}_poly`,
            kind: 'SELF_INTERSECTION',
            severity: 'ERROR',
            titleAr: `تقاطع ذاتي في المسار: ${item.name}`,
            detailAr: `تم اكتشاف تقاطع داخلي في الحدود الخارجية للقطعة.`,
            itemIds: [item.id],
            pointPx: hit,
            markerRadiusPx: 20,
            fixHintAr: 'راجع المسار المستورد أو أعد توليد الشكل',
          });
        }
      }
    }
  }

  const errorsCount = issues.filter((i) => i.severity === 'ERROR').length;
  const warningsCount = issues.filter((i) => i.severity === 'WARNING').length;
  const penalty = errorsCount * 22 + warningsCount * 7;
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const status: PreflightReport['status'] =
    errorsCount > 0 ? 'BLOCKED' : warningsCount > 0 ? 'WARN' : 'READY';
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  // Sort errors first, then warnings
  issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'ERROR' ? -1 : 1));

  const report: PreflightReport = {
    status,
    score,
    checkedItems: items.length,
    minWallMm,
    minClearanceMm,
    errorsCount,
    warningsCount,
    counts,
    issues,
    durationMs: Number((t1 - t0).toFixed(1)),
  };
  if (pfCacheKey) {
    if (preflightReportCache.size >= MAX_PREFLIGHT_CACHE) {
      const oldest = preflightReportCache.keys().next().value;
      if (oldest !== undefined) preflightReportCache.delete(oldest);
    }
    preflightReportCache.set(pfCacheKey, report);
  }
  return report;
}

/**
 * Computes non-overlapping, in-bounds nudge positions for overlapping or out-of-bounds items
 * without disturbing already clean parts.
 */
export function autoSeparateOverlappingItems<T extends PreflightItem>(
  items: T[],
  options: PreflightOptions
): { items: T[]; movedCount: number; sheets?: T[][]; totalSheets?: number; remainingOverlaps?: number; remainingOob?: number } {
  if (items.length === 0) return { items, movedCount: 0, totalSheets: 0, remainingOverlaps: 0, remainingOob: 0 };
  const pxPerMm = getCanvasPixelsPerMm(options.sheetWidthMm, options.sheetHeightMm);
  const halfW = (options.sheetWidthMm * pxPerMm) * 0.5;
  const halfH = (options.sheetHeightMm * pxPerMm) * 0.5;
  const marginPx = Math.max(1, options.sheetMarginMm) * pxPerMm;
  const gapPx = Math.max(2, options.partSpacingMm) * pxPerMm;

  const working: T[] = items.map((it) => ({ ...it }));
  const movedSet = new Set<string>();

  const getVisualHalfExtents = (it: T) => {
    const sx = Math.abs(it.scaleX ?? it.scale ?? 1);
    const sy = Math.abs(it.scaleY ?? it.scale ?? 1);
    const wPx = (Number(it.widthMm) || 100) * sx * pxPerMm;
    const hPx = (Number(it.heightMm) || 100) * sy * pxPerMm;
    const rad = ((Number(it.rotation) || 0) * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    return {
      hx: (wPx * cos + hPx * sin) * 0.5,
      hy: (wPx * sin + hPx * cos) * 0.5,
    };
  };

  const countAabbOverlapsAndOob = (list: T[]): { overlaps: number; oob: number } => {
    const tol = 0.5 * pxPerMm;
    let overlaps = 0;
    let oob = 0;
    const boxes = list.map((it) => {
      const { hx, hy } = getVisualHalfExtents(it);
      if (
        it.x - hx < -halfW - tol ||
        it.x + hx > halfW + tol ||
        it.y - hy < -halfH - tol ||
        it.y + hy > halfH + tol
      ) {
        oob++;
      }
      return { x1: it.x - hx, x2: it.x + hx, y1: it.y - hy, y2: it.y + hy };
    });
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > tol && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) > tol) {
          overlaps++;
        }
      }
    }
    return { overlaps, oob };
  };

  const clampPosInsideSheet = (it: T, x: number, y: number) => {
    const { hx, hy } = getVisualHalfExtents(it);
    const minX = -halfW + marginPx + hx;
    const maxX = halfW - marginPx - hx;
    const minY = -halfH + marginPx + hy;
    const maxY = halfH - marginPx - hy;
    return {
      x: Math.round(minX <= maxX ? Math.max(minX, Math.min(maxX, x)) : 0),
      y: Math.round(minY <= maxY ? Math.max(minY, Math.min(maxY, y)) : 0),
    };
  };

  const clampInsideSheet = (it: T) => {
    const p = clampPosInsideSheet(it, it.x, it.y);
    if (Math.abs(p.x - it.x) > 0.5 || Math.abs(p.y - it.y) > 0.5) {
      it.x = p.x;
      it.y = p.y;
      movedSet.add(it.id);
    }
  };

  working.forEach(clampInsideSheet);

  const countConflictsForItem = (itemId: string) => {
    const nfp = computeSelectedItemsNfpDebugData(
      working,
      [itemId],
      options.sheetWidthMm,
      options.sheetHeightMm,
      options.partSpacingMm
    );
    const entry = nfp[0];
    if (!entry) return 0;
    return entry.overlappingWithIds.length + (entry.hasSheetBoundaryIntersection ? 2 : 0);
  };

  const radialAngles = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 4, -(3 * Math.PI) / 4, Math.PI];

  const usableAreaMm2 = Math.max(
    1,
    Math.max(10, options.sheetWidthMm - options.sheetMarginMm * 2) *
      Math.max(10, options.sheetHeightMm - options.sheetMarginMm * 2)
  );
  let totalPartsAreaMm2 = 0;
  for (const it of working) {
    const sx = Math.abs(it.scaleX ?? it.scale ?? 1);
    const sy = Math.abs(it.scaleY ?? it.scale ?? 1);
    totalPartsAreaMm2 += Math.max(1, (Number(it.widthMm) || 100) * sx * (Number(it.heightMm) || 100) * sy);
  }
  const initialAudit = countAabbOverlapsAndOob(working);
  const shouldSkipRadialNudge =
    totalPartsAreaMm2 > usableAreaMm2 * 0.9 ||
    initialAudit.overlaps > 8 ||
    working.length > 40;

  for (let pass = 0; pass < (shouldSkipRadialNudge ? 0 : 10); pass++) {
    const nfp = computeSelectedItemsNfpDebugData(
      working,
      [],
      options.sheetWidthMm,
      options.sheetHeightMm,
      options.partSpacingMm
    );
    const overlapping = nfp.filter((d) => d.hasOverlap);
    if (overlapping.length === 0) break;

    let improvedAny = false;
    for (const d of overlapping) {
      const idxB = working.findIndex((x) => x.id === d.id);
      if (idxB < 0) continue;
      const b = working[idxB];
      const origX = b.x;
      const origY = b.y;
      const origRot = b.rotation;
      const baseConflicts = countConflictsForItem(b.id);
      if (baseConflicts === 0) continue;

      let baseAngle = 0;
      if (d.overlappingWithIds.length > 0) {
        const a = working.find((x) => x.id === d.overlappingWithIds[0]);
        if (a) {
          baseAngle = Math.atan2(b.y - a.y, b.x - a.x);
          if (!Number.isFinite(baseAngle)) baseAngle = 0;
        }
      }

      let bestX = origX;
      let bestY = origY;
      let bestConflicts = baseConflicts;
      const stepBase = Math.max(gapPx * 0.85, 8);
      const multipliers = [1, 2, 3, 5, 8, 12];

      for (let mi = 0; mi < multipliers.length && bestConflicts > 0; mi++) {
        const dist = stepBase * multipliers[mi];
        for (let ai = 0; ai < radialAngles.length; ai++) {
          const ang = baseAngle + radialAngles[ai];
          const p = clampPosInsideSheet(b, origX + Math.cos(ang) * dist, origY + Math.sin(ang) * dist);
          if (Math.abs(p.x - origX) < 0.5 && Math.abs(p.y - origY) < 0.5) continue;
          b.x = p.x;
          b.y = p.y;
          const c = countConflictsForItem(b.id);
          if (c < bestConflicts) {
            bestConflicts = c;
            bestX = p.x;
            bestY = p.y;
            if (c === 0) break;
          }
        }
      }

      if (bestConflicts < baseConflicts) {
        b.x = bestX;
        b.y = bestY;
        movedSet.add(b.id);
        improvedAny = true;
      } else {
        b.x = origX;
        b.y = origY;
        b.rotation = origRot;
      }
    }

    if (!improvedAny) break;
  }

  working.forEach(clampInsideSheet);

  const nudgeAudit = countAabbOverlapsAndOob(working);
  const finalNfp = computeSelectedItemsNfpDebugData(
    working,
    [],
    options.sheetWidthMm,
    options.sheetHeightMm,
    options.partSpacingMm
  );
  const hasRealConflict =
    nudgeAudit.overlaps > 0 ||
    nudgeAudit.oob > 0 ||
    finalNfp.some((d) => d.overlappingWithIds.length > 0 || d.sheetBoundaryViolationMm > 0.5);

  if (!hasRealConflict) {
    return { items: working, movedCount: movedSet.size, sheets: [working], totalSheets: 1, remainingOverlaps: 0, remainingOob: 0 };
  }

  // Mandatory Repair Loop: repack deterministically with MaxRects and verify zero overlaps + strict per-sheet bounds
  const normalizedForPack = working.map((it) => ({
    ...it,
    rotation: Math.round((Number(it.rotation) || 0) / 90) * 90,
  }));

  const multiPlan = planMultiSheetNesting(normalizedForPack, {
    sheetWidthMm: options.sheetWidthMm,
    sheetHeightMm: options.sheetHeightMm,
    marginMm: options.sheetMarginMm,
    partSpacingMm: options.partSpacingMm,
    strategyId: 'AUTO_TOURNAMENT',
  });

  if (multiPlan.sheets.length > 0) {
    const verifiedSheets: T[][] = [];
    let totalOverlaps = 0;
    let totalOob = 0;
    for (const sh of multiPlan.sheets) {
      let shItems = sh.items as T[];
      let audit = countAabbOverlapsAndOob(shItems);
      // Safety re-pack pass if any sheet still reports an overlap/OOB
      for (let retry = 0; retry < 2 && (audit.overlaps > 0 || audit.oob > 0); retry++) {
        const repacked = performFastNesting(shItems, {
          sheetWidth: options.sheetWidthMm,
          sheetHeight: options.sheetHeightMm,
          sheetMargin: Math.max(1, options.sheetMarginMm),
          partSpacing: Math.max(1, options.partSpacingMm + retry * 1.0),
          allowRotation90: true,
          prioritizeCompactness: false,
        });
        shItems = repacked.items;
        audit = countAabbOverlapsAndOob(shItems);
      }
      totalOverlaps += audit.overlaps;
      totalOob += audit.oob;
      verifiedSheets.push(shItems);
    }

    return {
      items: verifiedSheets[0],
      movedCount: working.length,
      sheets: verifiedSheets,
      totalSheets: verifiedSheets.length,
      remainingOverlaps: totalOverlaps,
      remainingOob: totalOob,
    };
  }

  return {
    items: working,
    movedCount: movedSet.size,
    sheets: [working],
    totalSheets: 1,
    remainingOverlaps: nudgeAudit.overlaps,
    remainingOob: nudgeAudit.oob,
  };
}
