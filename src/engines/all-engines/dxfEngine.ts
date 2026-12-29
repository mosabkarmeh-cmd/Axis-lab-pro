/**
 * Axis Lab Pro — DXF Serialization, Parsing, Arc Fitting & Potrace Bridge
 */
import { normalizeAndOrderCutPaths } from '../AxisLab_LaserPathOptimizer';

type PotraceEngineModule = typeof import('../AxisLab_PotraceEngine').PotraceVectorEngine;
let registeredPotraceEngine: PotraceEngineModule | null = null;
let potraceLoadPromise: Promise<PotraceEngineModule> | null = null;

export type DXFPath = { layer: string; points: [number, number][]; closed?: boolean };

export function getRegisteredPotraceEngine(): PotraceEngineModule | null {
  return registeredPotraceEngine;
}

export function registerPotraceEngine(engine: PotraceEngineModule): void {
  registeredPotraceEngine = engine;
}

export async function ensurePotraceEngineLoaded(): Promise<PotraceEngineModule> {
  if (registeredPotraceEngine) return registeredPotraceEngine;
  if (!potraceLoadPromise) {
    potraceLoadPromise = import('../AxisLab_PotraceEngine').then((m) => {
      registeredPotraceEngine = m.PotraceVectorEngine;
      return m.PotraceVectorEngine;
    });
  }
  return potraceLoadPromise;
}

export interface EngineOutput {
  svg: string;
  dxf: string;
  widthMm: number;
  heightMm: number;
  partsCount: number;
  cutPathLengthMm: number;
}

export type DxfCanonicalProcess = 'CUT' | 'ENGRAVE' | 'SCORE' | 'GUIDE';

export interface DxfProcessLayerMap {
  CUT: string;     // Laser Power High (Cutting)
  ENGRAVE: string; // Laser Power Low (Surface Engraving)
  SCORE: string;   // Laser Power Medium-Low (Vector Marking / Scoring)
  GUIDE: string;   // Non-firing Reference Guide
}

export interface DxfExportItemInput {
  id: string;
  name: string;
  dxf: string;
  svg?: string;
  xMm?: number;
  yMm?: number;
  rotationDeg?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  flipX?: boolean;
  flipY?: boolean;
  widthMm: number;
  heightMm: number;
  materialPresetId?: string;
  materialPresetName?: string;
  materialCategory?: string;
  thickness?: number;
  kerf?: number;
  cutPower?: number;
  cutSpeed?: number;
  engravePower?: number;
  engraveSpeed?: number;
  scorePower?: number;
  scoreSpeed?: number;
  layerMap?: Partial<DxfProcessLayerMap>;
  preParsedPolylines?: {
    layer: string;
    points: [number, number][];
    closed?: boolean;
    bulges?: number[];
  }[];
}

export interface DxfLayerSummaryEntry {
  layerName: string;
  canonicalProcess: DxfCanonicalProcess;
  aciColor: number;
  colorHex: string;
  processLabelAr: string;
  powerPercent: number;
  speedMmPerSec: number;
  materialName: string;
  entityCount: number;
}

// خريطة ألوان الكاد القياسية (AutoCAD Color Index - ACI) لبرامج RDWorks و LightBurn و AutoCAD
const DXF_LAYER_COLORS: Record<string, number> = {
  CUT: 1,     // Red (أحمر للقص - طاقة عالية)
  SCORE: 5,   // Blue (أزرق للمارك / الترقيم - طاقة متوسطة)
  ENGRAVE: 7, // Black/White (أسود للحفر - طاقة منخفضة)
  GUIDE: 3,   // Green (أخضر للإرشاد)
};

export function sanitizeDxfAsciiText(raw: string): string {
  return String(raw || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeDxfLayerName(rawName: string, fallback = 'CUT'): string {
  const safeFallback =
    String(fallback || 'CUT')
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 31) || 'CUT';
  const cleaned = String(rawName || '')
    .trim()
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[<>/\\";:?*|,=`\s]+/g, '_')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 31)
    .replace(/_+$/g, '');
  return cleaned || safeFallback;
}

export function resolveCanonicalProcess(layerName: string): DxfCanonicalProcess {
  const upper = String(layerName || 'CUT').toUpperCase();
  if (upper.includes('ENG') || upper.includes('ETCH') || upper.includes('RASTER') || upper.includes('LOW')) {
    return 'ENGRAVE';
  }
  if (upper.includes('SCR') || upper.includes('SCORE') || upper.includes('MARK') || upper.includes('FOLD')) {
    return 'SCORE';
  }
  if (upper.includes('GUD') || upper.includes('GUIDE') || upper.includes('REF') || upper.includes('FRAME') || upper.includes('SHEET')) {
    return 'GUIDE';
  }
  return 'CUT';
}

export function resolveDxfAciColor(layerName: string, canonicalOverride?: DxfCanonicalProcess): number {
  const canonical = canonicalOverride || resolveCanonicalProcess(layerName);
  return DXF_LAYER_COLORS[canonical] ?? 1;
}

// تحويل مسارات SVG بسيطة ومضلعات إلى صيغة AutoCAD DXF R12 قياسية بالمليمتر مع جدول الطبقات الملونة
export function convertPathsToDXF(
  paths: { layer: string; points: [number, number][]; closed?: boolean }[],
  options?: {
    layerMap?: Partial<DxfProcessLayerMap>;
    headerComments?: string[];
  }
): string {
  const mapProcessLayer = (rawLayer: string): { finalName: string; canonical: DxfCanonicalProcess } => {
    const canonical = resolveCanonicalProcess(rawLayer);
    const customName = options?.layerMap?.[canonical] || rawLayer || canonical;
    return {
      finalName: sanitizeDxfLayerName(customName, canonical),
      canonical,
    };
  };

  const baseProcesses: DxfCanonicalProcess[] = ['CUT', 'ENGRAVE', 'SCORE', 'GUIDE'];
  const layerRegistry = new Map<string, DxfCanonicalProcess>();
  layerRegistry.set('0', 'CUT');

  baseProcesses.forEach((proc) => {
    const mapped = mapProcessLayer(proc);
    layerRegistry.set(mapped.finalName, mapped.canonical);
  });

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const updateBounds = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  paths.forEach((p) => {
    const mapped = mapProcessLayer(p.layer || 'CUT');
    layerRegistry.set(mapped.finalName, mapped.canonical);
    p.points.forEach((pt) => updateBounds(pt[0], -pt[1]));
  });

  if (!Number.isFinite(minX)) {
    minX = -100;
    minY = -100;
    maxX = 100;
    maxY = 100;
  }

  const commentLines: string[] = [
    '999',
    'AXIS LAB PRO - Multi-Layer Laser CAD/CAM DXF Output (AutoCAD R12 AC1009, mm)',
    ...(options?.headerComments || [])
      .map((c) => sanitizeDxfAsciiText(c))
      .filter(Boolean)
      .flatMap((c) => ['999', c]),
  ];

  let dxf =
    [
      ...commentLines,
      '0', 'SECTION',
      '2', 'HEADER',
      '9', '$ACADVER', '1', 'AC1009',
      '9', '$EXTMIN', '10', minX.toFixed(4), '20', minY.toFixed(4), '30', '0.0',
      '9', '$EXTMAX', '10', maxX.toFixed(4), '20', maxY.toFixed(4), '30', '0.0',
      '9', '$LIMMIN', '10', minX.toFixed(4), '20', minY.toFixed(4),
      '9', '$LIMMAX', '10', maxX.toFixed(4), '20', maxY.toFixed(4),
      '0', 'ENDSEC',
      '0', 'SECTION',
      '2', 'TABLES',
      '0', 'TABLE',
      '2', 'LTYPE',
      '70', '1',
      '0', 'LTYPE',
      '2', 'CONTINUOUS',
      '70', '0',
      '3', 'Solid line',
      '72', '65',
      '73', '0',
      '40', '0.0',
      '0', 'ENDTAB',
      '0', 'TABLE',
      '2', 'LAYER',
      '70', String(layerRegistry.size),
    ].join('\n') + '\n';

  layerRegistry.forEach((canonical, layerName) => {
    const aciColor = layerName === '0' ? 7 : resolveDxfAciColor(layerName, canonical);
    dxf +=
      [
        '0', 'LAYER',
        '2', layerName,
        '70', '0',
        '62', String(aciColor),
        '6', 'CONTINUOUS',
      ].join('\n') + '\n';
  });

  dxf += '0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n';

  paths.forEach((p) => {
    const pts = p.points;
    if (!pts || pts.length < 2) return;
    const mapped = mapProcessLayer(p.layer || 'CUT');
    const layerName = mapped.finalName;
    const aciColor = resolveDxfAciColor(layerName, mapped.canonical);
    dxf += serializePolylineWithLinesAndArcs(layerName, aciColor, pts, Boolean(p.closed));
  });

  dxf += '0\nENDSEC\n0\nEOF\n';
  return dxf;
}

export function fitPolylineToDxfVertices(
  dxfPts: [number, number][],
  closed: boolean
): { x: number; y: number; bulge: number }[] {
  const n = dxfPts.length;
  if (n < 2) return [];

  const seq: [number, number][] = closed ? [...dxfPts, dxfPts[0]] : [...dxfPts];
  const m = seq.length;

  const perpDist = (pt: [number, number], a: [number, number], b: [number, number]): number => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return Math.hypot(pt[0] - a[0], pt[1] - a[1]);
    return Math.abs((pt[0] - a[0]) * dy - (pt[1] - a[1]) * dx) / len;
  };

  const tryFitCircleArc = (
    startIdx: number,
    endIdx: number,
    arcTol: number
  ): { sweep: number; midIdx: number; firstHalfSweep: number } | null => {
    const span = endIdx - startIdx;
    if (span < 4) return null; // Require at least 5 vertices (4 segments) so V-angles & tabs stay straight

    const idx1 = startIdx;
    const idx2 = startIdx + Math.max(1, Math.floor(span / 3));
    const idx3 = startIdx + Math.max(2, Math.floor((span * 2) / 3));

    const p1 = seq[idx1];
    const p2 = seq[idx2];
    const p3 = seq[idx3];

    const x1 = p1[0], y1 = p1[1];
    const xm = p2[0], ym = p2[1];
    const x2 = p3[0], y2 = p3[1];

    const D = 2 * (x1 * (ym - y2) + xm * (y2 - y1) + x2 * (y1 - ym));
    if (Math.abs(D) < 1e-5) return null;

    const s1 = x1 * x1 + y1 * y1;
    const sm = xm * xm + ym * ym;
    const s2 = x2 * x2 + y2 * y2;

    const cx = (s1 * (ym - y2) + sm * (y2 - y1) + s2 * (y1 - ym)) / D;
    const cy = (s1 * (x2 - xm) + sm * (x1 - x2) + s2 * (xm - x1)) / D;
    const R = Math.hypot(x1 - cx, y1 - cy);
    if (!Number.isFinite(R) || R < 0.05 || R > 5000) return null;

    const radialTol = Math.min(Math.max(arcTol, R * 0.0025), Math.max(0.02, R * 0.015));
    const maxAllowedStep = Math.max(25.0, R * 0.48);
    const midIdx = Math.floor((startIdx + endIdx) / 2);

    let minStep = Infinity;
    let maxStep = 0;
    let totalSweep = 0;
    let firstHalfSweep = 0;
    let signDir = 0;

    for (let k = startIdx + 1; k <= endIdx; k++) {
      const pPrev = seq[k - 1];
      const pk = seq[k];
      const stepLen = Math.hypot(pk[0] - pPrev[0], pk[1] - pPrev[1]);
      if (stepLen < 1e-4 || stepLen > maxAllowedStep) return null;
      if (stepLen < minStep) minStep = stepLen;
      if (stepLen > maxStep) maxStep = stepLen;

      const distR = Math.hypot(pk[0] - cx, pk[1] - cy);
      if (Math.abs(distR - R) > radialTol) return null;

      // Verify chord midpoint matches theoretical circular chord midpoint radius
      const midX = 0.5 * (pPrev[0] + pk[0]);
      const midY = 0.5 * (pPrev[1] + pk[1]);
      const midDistR = Math.hypot(midX - cx, midY - cy);
      const expectedMidR = Math.sqrt(Math.max(0, R * R - 0.25 * stepLen * stepLen));
      if (Math.abs(midDistR - expectedMidR) > Math.max(radialTol * 1.25, 0.03)) return null;

      const ux = pPrev[0] - cx, uy = pPrev[1] - cy;
      const vx = pk[0] - cx, vy = pk[1] - cy;
      const dAng = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      if (Math.abs(dAng) < 1e-4 || Math.abs(dAng) > 0.48) return null;

      if (signDir === 0) {
        signDir = dAng > 0 ? 1 : -1;
      } else if (dAng * signDir < -1e-4) {
        return null;
      }
      totalSweep += dAng;
      if (k <= midIdx) firstHalfSweep += dAng;

      if (k < endIdx) {
        const pNext = seq[k + 1];
        const v1x = pk[0] - pPrev[0], v1y = pk[1] - pPrev[1];
        const v2x = pNext[0] - pk[0], v2y = pNext[1] - pk[1];
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        if (l1 > 1e-4 && l2 > 1e-4) {
          const cosTurn = (v1x * v2x + v1y * v2y) / (l1 * l2);
          if (cosTurn < 0.89) return null; // Stop at sharp corners > ~27 deg
        }
      }
    }

    if (maxStep > Math.max(minStep * 2.2, 0.35)) return null;
    if (Math.abs(totalSweep) < 0.05 || Math.abs(totalSweep) > Math.PI * 2 - 1e-3) return null;

    return {
      sweep: totalSweep,
      midIdx,
      firstHalfSweep,
    };
  };

  const out: { x: number; y: number; bulge: number }[] = [];
  let i = 0;
  while (i < m - 1) {
    // 1. Check only for genuinely collinear multi-segment straight lines (tolerance 0.004mm, turn < 1.8 deg)
    let jStraight = i + 1;
    while (jStraight + 1 < m) {
      const candEnd = jStraight + 1;
      const pPrev = seq[jStraight - 1];
      const pCurr = seq[jStraight];
      const pNext = seq[candEnd];
      const v1x = pCurr[0] - pPrev[0], v1y = pCurr[1] - pPrev[1];
      const v2x = pNext[0] - pCurr[0], v2y = pNext[1] - pCurr[1];
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      if (l1 > 1e-4 && l2 > 1e-4) {
        const cosTurn = (v1x * v2x + v1y * v2y) / (l1 * l2);
        if (cosTurn < 0.9995) break; // Never merge across curving vertices
      }

      let allCollinear = true;
      for (let k = i + 1; k < candEnd; k++) {
        if (perpDist(seq[k], seq[i], seq[candEnd]) > 0.004) {
          allCollinear = false;
          break;
        }
      }
      if (!allCollinear) break;
      jStraight = candEnd;
    }

    if (jStraight > i + 1) {
      out.push({ x: seq[i][0], y: seq[i][1], bulge: 0 });
      i = jStraight;
      continue;
    }

    // 2. Greedily fit the longest true circular arc (including 354° circular cake topper heads)
    let bestArcJ = -1;
    let bestArc: { sweep: number; midIdx: number; firstHalfSweep: number } | null = null;
    const maxLookahead = Math.min(m - 1, i + 128);
    for (let j = i + 4; j <= maxLookahead; j++) {
      const fit = tryFitCircleArc(i, j, 0.035);
      if (fit !== null) {
        bestArcJ = j;
        bestArc = fit;
      } else if (bestArcJ !== -1 && j - bestArcJ > 3) {
        break;
      } else if (bestArcJ === -1 && j >= i + 6) {
        break;
      }
    }

    if (bestArcJ >= i + 4 && bestArc !== null) {
      if (Math.abs(bestArc.sweep) > Math.PI * 0.95 && bestArc.midIdx > i && bestArc.midIdx < bestArcJ) {
        // Split reflex circular arcs (> 171°, such as ~354° circular topper heads) into 2 exact < 180° DXF circular arcs
        const sweep1 = bestArc.firstHalfSweep;
        const sweep2 = bestArc.sweep - sweep1;
        out.push({ x: seq[i][0], y: seq[i][1], bulge: Math.tan(sweep1 / 4) });
        out.push({
          x: seq[bestArc.midIdx][0],
          y: seq[bestArc.midIdx][1],
          bulge: Math.tan(sweep2 / 4),
        });
      } else {
        out.push({ x: seq[i][0], y: seq[i][1], bulge: Math.tan(bestArc.sweep / 4) });
      }
      i = bestArcJ;
    } else {
      out.push({ x: seq[i][0], y: seq[i][1], bulge: 0 });
      i = i + 1;
    }
  }

  if (!closed) {
    out.push({ x: seq[m - 1][0], y: seq[m - 1][1], bulge: 0 });
  }

  return out;
}

export function tryDetectFullCircle(
  dxfPts: [number, number][],
  closed: boolean
): { cx: number; cy: number; radius: number } | null {
  const n = dxfPts.length;
  if (!closed || n < 16) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;

  for (let i = 0; i < n; i++) {
    const [x, y] = dxfPts[i];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    sumX += x;
    sumY += y;
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX < 0.2 || spanY < 0.2) return null;
  if (Math.abs(spanX - spanY) > Math.max(0.06, Math.max(spanX, spanY) * 0.008)) return null;

  const meanX = sumX / n;
  const meanY = sumY / n;

  // Algebraic least-squares circle fit (Kåsa method) around centroid
  let Suu = 0;
  let Svv = 0;
  let Suv = 0;
  let Suz = 0;
  let Svz = 0;
  for (let i = 0; i < n; i++) {
    const u = dxfPts[i][0] - meanX;
    const v = dxfPts[i][1] - meanY;
    const z = u * u + v * v;
    Suu += u * u;
    Svv += v * v;
    Suv += u * v;
    Suz += 0.5 * u * z;
    Svz += 0.5 * v * z;
  }

  const det = Suu * Svv - Suv * Suv;
  let cx = (minX + maxX) / 2;
  let cy = (minY + maxY) / 2;
  if (Math.abs(det) > 1e-6) {
    const candCx = meanX + (Suz * Svv - Svz * Suv) / det;
    const candCy = meanY + (Suu * Svz - Suv * Suz) / det;
    if (
      Number.isFinite(candCx) &&
      Number.isFinite(candCy) &&
      Math.hypot(candCx - cx, candCy - cy) < Math.max(spanX, spanY) * 0.25
    ) {
      cx = candCx;
      cy = candCy;
    }
  }

  let sumR = 0;
  for (let i = 0; i < n; i++) {
    sumR += Math.hypot(dxfPts[i][0] - cx, dxfPts[i][1] - cy);
  }
  const R = sumR / n;
  if (!Number.isFinite(R) || R < 0.1 || R > 5000) return null;

  const radialTol = Math.max(0.025, R * 0.003);
  const maxChordLen = R * 0.82;
  let totalSweep = 0;
  let signDir = 0;

  for (let i = 0; i < n; i++) {
    const p1 = dxfPts[i];
    const p2 = dxfPts[(i + 1) % n];
    const distR = Math.hypot(p1[0] - cx, p1[1] - cy);
    if (Math.abs(distR - R) > radialTol) return null;

    const chord = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (chord > maxChordLen) return null;

    const a1 = Math.atan2(p1[1] - cy, p1[0] - cx);
    const a2 = Math.atan2(p2[1] - cy, p2[0] - cx);
    let dAng = a2 - a1;
    while (dAng <= -Math.PI) dAng += Math.PI * 2;
    while (dAng > Math.PI) dAng -= Math.PI * 2;

    if (Math.abs(dAng) > 0.48) return null;
    if (Math.abs(dAng) > 1e-4) {
      if (signDir === 0) signDir = dAng > 0 ? 1 : -1;
      else if (dAng * signDir < -1e-3) return null;
    }
    totalSweep += dAng;
  }

  if (Math.abs(Math.abs(totalSweep) - Math.PI * 2) > 0.18) return null;
  return { cx, cy, radius: R };
}

export function serializePolylineWithLinesAndArcs(
  layerName: string,
  aciColor: number,
  pts: [number, number][],
  closed?: boolean
): string {
  const cleanPts: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (cleanPts.length > 0) {
      const prev = cleanPts[cleanPts.length - 1];
      if (Math.hypot(x - prev[0], -y - prev[1]) < 1e-4) continue;
    }
    cleanPts.push([x, -y]); // Convert to DXF coordinates (Y up)
  }
  if (cleanPts.length > 2 && closed) {
    const first = cleanPts[0];
    const last = cleanPts[cleanPts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-3) {
      cleanPts.pop();
    }
  }
  if (cleanPts.length < 2) return '';

  const isClosed = Boolean(closed && cleanPts.length > 2);

  // Export true circles as native DXF CIRCLE entities instead of multi-segment POLYLINEs
  const detectedCircle = tryDetectFullCircle(cleanPts, isClosed);
  if (detectedCircle) {
    return (
      [
        '0',
        'CIRCLE',
        '8',
        layerName,
        '62',
        String(aciColor),
        '10',
        detectedCircle.cx.toFixed(4),
        '20',
        detectedCircle.cy.toFixed(4),
        '30',
        '0.0',
        '40',
        detectedCircle.radius.toFixed(4),
      ].join('\n') + '\n'
    );
  }

  const fittedVerts = fitPolylineToDxfVertices(cleanPts, isClosed);
  if (fittedVerts.length < 2) return '';

  const polyFlag = isClosed ? 1 : 0;
  const chunks: string[] = [
    '0', 'POLYLINE',
    '8', layerName,
    '62', String(aciColor),
    '66', '1',
    '10', '0.0',
    '20', '0.0',
    '30', '0.0',
    '70', String(polyFlag),
  ];

  for (let i = 0; i < fittedVerts.length; i++) {
    const v = fittedVerts[i];
    chunks.push(
      '0', 'VERTEX',
      '8', layerName,
      '62', String(aciColor),
      '10', v.x.toFixed(4),
      '20', v.y.toFixed(4),
      '30', '0.0'
    );
    if (Math.abs(v.bulge) > 1e-5) {
      chunks.push('42', v.bulge.toFixed(6));
    }
  }
  chunks.push('0', 'SEQEND', '8', layerName);
  return chunks.join('\n') + '\n';
}

export function parseDxfPolylines(
  dxfContent: string
): { layer: string; points: [number, number][]; closed: boolean }[] {
  if (!dxfContent) return [];
  const lines = dxfContent.split(/\r?\n/).map((l) => l.trim());
  const polylines: { layer: string; points: [number, number][]; closed: boolean }[] = [];
  const rawSegments: { layer: string; x1: number; y1: number; x2: number; y2: number }[] = [];

  let inEntities = false;
  let i = 0;
  while (i < lines.length - 1) {
    const code = lines[i];
    const val = lines[i + 1];
    if (code === '2' && val === 'ENTITIES') {
      inEntities = true;
      i += 2;
      continue;
    }
    if (inEntities && code === '0' && val === 'ENDSEC') {
      break;
    }
    if (inEntities && code === '0' && val === 'CIRCLE') {
      i += 2;
      let layer = 'CUT';
      let cx = 0;
      let cyDxf = 0;
      let r = 0;
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8') layer = v;
        else if (c === '10') cx = parseFloat(v) || 0;
        else if (c === '20') cyDxf = parseFloat(v) || 0;
        else if (c === '40') r = parseFloat(v) || 0;
        i += 2;
      }
      if (r > 1e-4) {
        const cy = -cyDxf;
        const steps = 64;
        const pts: [number, number][] = [];
        for (let s = 0; s < steps; s++) {
          const ang = (s / steps) * Math.PI * 2;
          pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
        }
        polylines.push({ layer, points: pts, closed: true });
      }
      continue;
    }
    if (inEntities && code === '0' && val === 'POLYLINE') {
      i += 2;
      let layer = 'CUT';
      let closed = false;
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8') layer = v;
        else if (c === '70') closed = (parseInt(v, 10) & 1) === 1;
        i += 2;
      }
      const rawVerts: { x: number; yDxf: number; bulge: number }[] = [];
      while (i < lines.length - 1) {
        if (lines[i] === '0' && lines[i + 1] === 'VERTEX') {
          i += 2;
          let vx = 0;
          let vyDxf = 0;
          let vBulge = 0;
          while (i < lines.length - 1 && lines[i] !== '0') {
            const c = lines[i];
            const v = lines[i + 1];
            if (c === '10') vx = parseFloat(v) || 0;
            else if (c === '20') vyDxf = parseFloat(v) || 0;
            else if (c === '42') vBulge = parseFloat(v) || 0;
            i += 2;
          }
          rawVerts.push({ x: vx, yDxf: vyDxf, bulge: vBulge });
          continue;
        }
        if (lines[i] === '0' && lines[i + 1] === 'SEQEND') {
          i += 2;
          while (i < lines.length - 1 && lines[i] !== '0') {
            i += 2;
          }
          break;
        }
        break;
      }
      if (rawVerts.length >= 2) {
        const pts: [number, number][] = [];
        const vCount = rawVerts.length;
        const segCount = closed ? vCount : vCount - 1;
        for (let k = 0; k < segCount; k++) {
          const v1 = rawVerts[k];
          const v2 = rawVerts[(k + 1) % vCount];
          pts.push([v1.x, -v1.yDxf]);
          if (Math.abs(v1.bulge) > 1e-5) {
            const b = v1.bulge;
            const dx = v2.x - v1.x;
            const dy = v2.yDxf - v1.yDxf;
            const cLen = Math.hypot(dx, dy);
            if (cLen > 1e-4) {
              const mx = 0.5 * (v1.x + v2.x);
              const my = 0.5 * (v1.yDxf + v2.yDxf);
              const factor = (1 - b * b) / (4 * b);
              const cx = mx - dy * factor;
              const cy = my + dx * factor;
              const radius = Math.hypot(v1.x - cx, v1.yDxf - cy);
              const startAng = Math.atan2(v1.yDxf - cy, v1.x - cx);
              const sweep = 4 * Math.atan(b);
              const arcLen = Math.abs(sweep) * radius;
              const steps = Math.max(12, Math.min(64, Math.ceil(arcLen / 0.25)));
              for (let s = 1; s < steps; s++) {
                const ang = startAng + (sweep * s) / steps;
                pts.push([cx + radius * Math.cos(ang), -(cy + radius * Math.sin(ang))]);
              }
            }
          }
        }
        if (!closed) {
          const lastV = rawVerts[vCount - 1];
          pts.push([lastV.x, -lastV.yDxf]);
        }
        polylines.push({ layer, points: pts, closed });
      }
      continue;
    }
    if (inEntities && code === '0' && val === 'ARC') {
      i += 2;
      let layer = 'CUT';
      let cx = 0;
      let cyDxf = 0;
      let r = 0;
      let startDeg = 0;
      let endDeg = 0;
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8') layer = v;
        else if (c === '10') cx = parseFloat(v) || 0;
        else if (c === '20') cyDxf = parseFloat(v) || 0;
        else if (c === '40') r = parseFloat(v) || 0;
        else if (c === '50') startDeg = parseFloat(v) || 0;
        else if (c === '51') endDeg = parseFloat(v) || 0;
        i += 2;
      }
      if (r > 1e-4) {
        let sweepDeg = endDeg - startDeg;
        while (sweepDeg <= 0) sweepDeg += 360;
        while (sweepDeg > 360) sweepDeg -= 360;
        const arcLen = ((sweepDeg * Math.PI) / 180) * r;
        const steps = Math.max(12, Math.min(96, Math.ceil(arcLen / 0.35)));
        const pts: [number, number][] = [];
        for (let s = 0; s <= steps; s++) {
          const ang = ((startDeg + (sweepDeg * s) / steps) * Math.PI) / 180;
          pts.push([cx + r * Math.cos(ang), -(cyDxf + r * Math.sin(ang))]);
        }
        polylines.push({ layer, points: pts, closed: Math.abs(sweepDeg - 360) < 0.01 });
      }
      continue;
    }
    if (inEntities && code === '0' && val === 'ELLIPSE') {
      i += 2;
      let layer = 'CUT';
      let cx = 0;
      let cyDxf = 0;
      let mx = 1;
      let my = 0;
      let ratio = 1;
      let pStart = 0;
      let pEnd = Math.PI * 2;
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8') layer = v;
        else if (c === '10') cx = parseFloat(v) || 0;
        else if (c === '20') cyDxf = parseFloat(v) || 0;
        else if (c === '11') mx = parseFloat(v) || 0;
        else if (c === '21') my = parseFloat(v) || 0;
        else if (c === '40') ratio = parseFloat(v) || 1;
        else if (c === '41') pStart = parseFloat(v) || 0;
        else if (c === '42') pEnd = parseFloat(v) || Math.PI * 2;
        i += 2;
      }
      const majLen = Math.hypot(mx, my);
      if (majLen > 1e-4 && ratio > 1e-4) {
        const ux = mx / majLen;
        const uy = my / majLen;
        const vx = -uy * majLen * ratio;
        const vy = ux * majLen * ratio;
        let sweep = pEnd - pStart;
        if (sweep <= 0) sweep += Math.PI * 2;
        const isClosed = Math.abs(sweep - Math.PI * 2) < 0.02;
        const steps = isClosed ? 64 : Math.max(16, Math.min(96, Math.ceil((sweep / (Math.PI * 2)) * 64)));
        const pts: [number, number][] = [];
        const endS = isClosed ? steps - 1 : steps;
        for (let s = 0; s <= endS; s++) {
          const t = pStart + (sweep * s) / steps;
          const x = cx + mx * Math.cos(t) + vx * Math.sin(t);
          const yDxf = cyDxf + my * Math.cos(t) + vy * Math.sin(t);
          pts.push([x, -yDxf]);
        }
        polylines.push({ layer, points: pts, closed: isClosed });
      }
      continue;
    }
    if (inEntities && code === '0' && val === 'LWPOLYLINE') {
      i += 2;
      let layer = 'CUT';
      let closed = false;
      const rawVerts: { x: number; yDxf: number; bulge: number }[] = [];
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8') layer = v;
        else if (c === '70') closed = (parseInt(v, 10) & 1) === 1;
        else if (c === '10') {
          rawVerts.push({ x: parseFloat(v) || 0, yDxf: 0, bulge: 0 });
        } else if (c === '20' && rawVerts.length > 0) {
          rawVerts[rawVerts.length - 1].yDxf = parseFloat(v) || 0;
        } else if (c === '42' && rawVerts.length > 0) {
          rawVerts[rawVerts.length - 1].bulge = parseFloat(v) || 0;
        }
        i += 2;
      }
      if (rawVerts.length >= 2) {
        const pts: [number, number][] = [];
        const vCount = rawVerts.length;
        const segCount = closed ? vCount : vCount - 1;
        for (let k = 0; k < segCount; k++) {
          const v1 = rawVerts[k];
          const v2 = rawVerts[(k + 1) % vCount];
          pts.push([v1.x, -v1.yDxf]);
          if (Math.abs(v1.bulge) > 1e-5) {
            const b = v1.bulge;
            const dx = v2.x - v1.x;
            const dy = v2.yDxf - v1.yDxf;
            const cLen = Math.hypot(dx, dy);
            if (cLen > 1e-4) {
              const mx = 0.5 * (v1.x + v2.x);
              const my = 0.5 * (v1.yDxf + v2.yDxf);
              const factor = (1 - b * b) / (4 * b);
              const cx = mx - dy * factor;
              const cy = my + dx * factor;
              const radius = Math.hypot(v1.x - cx, v1.yDxf - cy);
              const startAng = Math.atan2(v1.yDxf - cy, v1.x - cx);
              const sweep = 4 * Math.atan(b);
              const steps = Math.max(12, Math.min(64, Math.ceil((Math.abs(sweep) * radius) / 0.25)));
              for (let s = 1; s < steps; s++) {
                const ang = startAng + (sweep * s) / steps;
                pts.push([cx + radius * Math.cos(ang), -(cy + radius * Math.sin(ang))]);
              }
            }
          }
        }
        if (!closed) {
          const lastV = rawVerts[vCount - 1];
          pts.push([lastV.x, -lastV.yDxf]);
        }
        polylines.push({ layer, points: pts, closed });
      }
      continue;
    }
    if (inEntities && code === '0' && val === 'LINE') {
      i += 2;
      let layer = 'CUT';
      let x1 = 0;
      let y1 = 0;
      let x2 = 0;
      let y2 = 0;
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8') layer = v;
        else if (c === '10') x1 = parseFloat(v) || 0;
        else if (c === '20') y1 = -(parseFloat(v) || 0);
        else if (c === '11') x2 = parseFloat(v) || 0;
        else if (c === '21') y2 = -(parseFloat(v) || 0);
        i += 2;
      }
      if (Math.hypot(x2 - x1, y2 - y1) > 1e-4) {
        rawSegments.push({ layer, x1, y1, x2, y2 });
      }
      continue;
    }
    i += 2;
  }

  // Chain unordered contiguous LINE segments (both forward and reversed) per layer
  if (rawSegments.length > 0) {
    const byLayer = new Map<string, { x1: number; y1: number; x2: number; y2: number; used: boolean }[]>();
    for (const seg of rawSegments) {
      let arr = byLayer.get(seg.layer);
      if (!arr) {
        arr = [];
        byLayer.set(seg.layer, arr);
      }
      arr.push({ x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2, used: false });
    }
    const tol = 0.02;
    byLayer.forEach((segs, layer) => {
      for (let sIdx = 0; sIdx < segs.length; sIdx++) {
        if (segs[sIdx].used) continue;
        segs[sIdx].used = true;
        const pts: [number, number][] = [
          [segs[sIdx].x1, segs[sIdx].y1],
          [segs[sIdx].x2, segs[sIdx].y2],
        ];
        // Extend forward
        let extended = true;
        while (extended) {
          extended = false;
          const tail = pts[pts.length - 1];
          for (let j = 0; j < segs.length; j++) {
            const sg = segs[j];
            if (sg.used) continue;
            if (Math.hypot(sg.x1 - tail[0], sg.y1 - tail[1]) <= tol) {
              sg.used = true;
              pts.push([sg.x2, sg.y2]);
              extended = true;
              break;
            }
            if (Math.hypot(sg.x2 - tail[0], sg.y2 - tail[1]) <= tol) {
              sg.used = true;
              pts.push([sg.x1, sg.y1]);
              extended = true;
              break;
            }
          }
        }
        // Extend backward
        extended = true;
        while (extended) {
          extended = false;
          const head = pts[0];
          for (let j = 0; j < segs.length; j++) {
            const sg = segs[j];
            if (sg.used) continue;
            if (Math.hypot(sg.x2 - head[0], sg.y2 - head[1]) <= tol) {
              sg.used = true;
              pts.unshift([sg.x1, sg.y1]);
              extended = true;
              break;
            }
            if (Math.hypot(sg.x1 - head[0], sg.y1 - head[1]) <= tol) {
              sg.used = true;
              pts.unshift([sg.x2, sg.y2]);
              extended = true;
              break;
            }
          }
        }
        const firstPt = pts[0];
        const lastPt = pts[pts.length - 1];
        const isClosed = pts.length > 3 && Math.hypot(lastPt[0] - firstPt[0], lastPt[1] - firstPt[1]) <= tol;
        if (isClosed) pts.pop();
        polylines.push({ layer, points: pts, closed: isClosed });
      }
    });
  }

  return polylines;
}

/**
 * استخراج مقاطع الخطوط (LINE entities) من ملف DXF فردي لإعادة توظيفها وتدويرها وتعيين طبقات الخامة لها
 */
export function parseDxfLineSegments(
  dxfContent: string
): { layer: string; x1: number; y1: number; x2: number; y2: number }[] {
  const polys = parseDxfPolylines(dxfContent);
  const segments: { layer: string; x1: number; y1: number; x2: number; y2: number }[] = [];
  polys.forEach((poly) => {
    const pts = poly.points;
    for (let i = 0; i < pts.length - 1; i++) {
      segments.push({
        layer: poly.layer,
        x1: pts[i][0],
        y1: pts[i][1],
        x2: pts[i + 1][0],
        y2: pts[i + 1][1],
      });
    }
    if (poly.closed && pts.length > 2) {
      const last = pts[pts.length - 1];
      const first = pts[0];
      segments.push({
        layer: poly.layer,
        x1: last[0],
        y1: last[1],
        x2: first[0],
        y2: first[1],
      });
    }
  });
  return segments;
}

export function extractDxfPolylinesFromSvg(
  svgMarkup?: string
): { layer: string; points: [number, number][]; closed: boolean }[] {
  if (!svgMarkup || typeof document === 'undefined') return [];
  const polylines: { layer: string; points: [number, number][]; closed: boolean }[] = [];
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:-99999px;width:2000px;height:2000px;overflow:hidden;opacity:0;pointer-events:none;';
  try {
    host.innerHTML = svgMarkup.trim();
    document.body.appendChild(host);
    const svgEl = host.querySelector('svg');
    if (!svgEl) return [];

    const vbAttr = svgEl.getAttribute('viewBox');
    let vbCx = 0;
    let vbCy = 0;
    if (vbAttr) {
      const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
        vbCx = parts[0] + parts[2] / 2;
        vbCy = parts[1] + parts[3] / 2;
      }
    }

    const rootCtm = svgEl.getCTM();
    let rootInv: DOMMatrix | null = null;
    if (rootCtm) {
      const det = rootCtm.a * rootCtm.d - rootCtm.b * rootCtm.c;
      if (Number.isFinite(det) && Math.abs(det) > 1e-8) {
        try {
          rootInv = rootCtm.inverse();
        } catch {
          rootInv = null;
        }
      }
    }

    /**
     * Analytic SVG path d parser that preserves exact corner vertices for M/L/H/V/Z commands
     * and only subdivides actual curves (C, S, Q, T, A) so right-angle corners never get beveled.
     */
    const parseExactSvgPathSubpaths = (
      dAttr: string,
      applyMatrix: (x: number, y: number) => [number, number]
    ): { points: [number, number][]; closed: boolean }[] => {
      const tokens = dAttr.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
      if (!tokens || tokens.length === 0) return [];

      const subpaths: { points: [number, number][]; closed: boolean }[] = [];
      let currentPts: [number, number][] = [];
      let curX = 0;
      let curY = 0;
      let startX = 0;
      let startY = 0;
      let prevCmd = '';
      let prevCtrlX = 0;
      let prevCtrlY = 0;
      let idx = 0;

      const pushPt = (lx: number, ly: number) => {
        const pt = applyMatrix(lx, ly);
        if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return;
        if (currentPts.length > 0) {
          const last = currentPts[currentPts.length - 1];
          if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) <= 1e-5) return;
        }
        currentPts.push(pt);
      };

      const flushSubpath = (closed: boolean) => {
        if (currentPts.length >= 2) {
          if (closed && currentPts.length > 2) {
            const first = currentPts[0];
            const last = currentPts[currentPts.length - 1];
            if (Math.hypot(last[0] - first[0], last[1] - first[1]) <= 1e-4) {
              currentPts.pop();
            }
          }
          if (currentPts.length >= 2) {
            subpaths.push({ points: currentPts, closed });
          }
        }
        currentPts = [];
      };

      const isCommandToken = (tok: string) => /^[a-zA-Z]$/.test(tok);
      const nextNum = (): number => {
        if (idx >= tokens.length) return 0;
        const val = parseFloat(tokens[idx++]);
        return Number.isFinite(val) ? val : 0;
      };
      // SVG arc flags (large-arc-flag / sweep-flag) may be packed directly without spaces (e.g. "0120")
      const nextFlag = (): boolean => {
        if (idx >= tokens.length) return false;
        const tok = tokens[idx];
        if (/^[01]$/.test(tok)) {
          idx++;
          return tok === '1';
        }
        if (/^[01][01.+\-]/.test(tok) || /^[01]\d/.test(tok)) {
          const flag = tok[0] === '1';
          tokens[idx] = tok.slice(1);
          return flag;
        }
        return nextNum() !== 0;
      };

      let cmd = '';
      while (idx < tokens.length) {
        if (isCommandToken(tokens[idx])) {
          cmd = tokens[idx++];
        } else if (!cmd) {
          break;
        }

        switch (cmd) {
          case 'M':
          case 'm': {
            flushSubpath(false);
            const nx = nextNum();
            const ny = nextNum();
            curX = cmd === 'm' ? curX + nx : nx;
            curY = cmd === 'm' ? curY + ny : ny;
            startX = curX;
            startY = curY;
            pushPt(curX, curY);
            prevCtrlX = curX;
            prevCtrlY = curY;
            prevCmd = cmd;
            cmd = cmd === 'm' ? 'l' : 'L';
            break;
          }
          case 'L':
          case 'l': {
            const nx = nextNum();
            const ny = nextNum();
            curX = cmd === 'l' ? curX + nx : nx;
            curY = cmd === 'l' ? curY + ny : ny;
            pushPt(curX, curY);
            prevCtrlX = curX;
            prevCtrlY = curY;
            prevCmd = cmd;
            break;
          }
          case 'H':
          case 'h': {
            const nx = nextNum();
            curX = cmd === 'h' ? curX + nx : nx;
            pushPt(curX, curY);
            prevCtrlX = curX;
            prevCtrlY = curY;
            prevCmd = cmd;
            break;
          }
          case 'V':
          case 'v': {
            const ny = nextNum();
            curY = cmd === 'v' ? curY + ny : ny;
            pushPt(curX, curY);
            prevCtrlX = curX;
            prevCtrlY = curY;
            prevCmd = cmd;
            break;
          }
          case 'C':
          case 'c': {
            const x1 = cmd === 'c' ? curX + nextNum() : nextNum();
            const y1 = cmd === 'c' ? curY + nextNum() : nextNum();
            const x2 = cmd === 'c' ? curX + nextNum() : nextNum();
            const y2 = cmd === 'c' ? curY + nextNum() : nextNum();
            const x = cmd === 'c' ? curX + nextNum() : nextNum();
            const y = cmd === 'c' ? curY + nextNum() : nextNum();
            const chord = Math.hypot(x - curX, y - curY) + Math.hypot(x1 - curX, y1 - curY) + Math.hypot(x2 - x1, y2 - y1);
            const steps = Math.max(12, Math.min(72, Math.ceil(chord / 0.25)));
            for (let s = 1; s <= steps; s++) {
              const t = s / steps;
              const mt = 1 - t;
              const bx = mt * mt * mt * curX + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x;
              const by = mt * mt * mt * curY + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y;
              pushPt(bx, by);
            }
            curX = x;
            curY = y;
            prevCtrlX = x2;
            prevCtrlY = y2;
            prevCmd = cmd;
            break;
          }
          case 'S':
          case 's': {
            const x1 = prevCmd === 'C' || prevCmd === 'c' || prevCmd === 'S' || prevCmd === 's' ? 2 * curX - prevCtrlX : curX;
            const y1 = prevCmd === 'C' || prevCmd === 'c' || prevCmd === 'S' || prevCmd === 's' ? 2 * curY - prevCtrlY : curY;
            const x2 = cmd === 's' ? curX + nextNum() : nextNum();
            const y2 = cmd === 's' ? curY + nextNum() : nextNum();
            const x = cmd === 's' ? curX + nextNum() : nextNum();
            const y = cmd === 's' ? curY + nextNum() : nextNum();
            const chord = Math.hypot(x - curX, y - curY) + Math.hypot(x2 - curX, y2 - curY);
            const steps = Math.max(12, Math.min(72, Math.ceil(chord / 0.25)));
            for (let s = 1; s <= steps; s++) {
              const t = s / steps;
              const mt = 1 - t;
              const bx = mt * mt * mt * curX + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x;
              const by = mt * mt * mt * curY + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y;
              pushPt(bx, by);
            }
            curX = x;
            curY = y;
            prevCtrlX = x2;
            prevCtrlY = y2;
            prevCmd = cmd;
            break;
          }
          case 'Q':
          case 'q': {
            const x1 = cmd === 'q' ? curX + nextNum() : nextNum();
            const y1 = cmd === 'q' ? curY + nextNum() : nextNum();
            const x = cmd === 'q' ? curX + nextNum() : nextNum();
            const y = cmd === 'q' ? curY + nextNum() : nextNum();
            const chord = Math.hypot(x - curX, y - curY) + Math.hypot(x1 - curX, y1 - curY);
            const steps = Math.max(10, Math.min(64, Math.ceil(chord / 0.25)));
            for (let s = 1; s <= steps; s++) {
              const t = s / steps;
              const mt = 1 - t;
              const bx = mt * mt * curX + 2 * mt * t * x1 + t * t * x;
              const by = mt * mt * curY + 2 * mt * t * y1 + t * t * y;
              pushPt(bx, by);
            }
            curX = x;
            curY = y;
            prevCtrlX = x1;
            prevCtrlY = y1;
            prevCmd = cmd;
            break;
          }
          case 'T':
          case 't': {
            const x1 = prevCmd === 'Q' || prevCmd === 'q' || prevCmd === 'T' || prevCmd === 't' ? 2 * curX - prevCtrlX : curX;
            const y1 = prevCmd === 'Q' || prevCmd === 'q' || prevCmd === 'T' || prevCmd === 't' ? 2 * curY - prevCtrlY : curY;
            const x = cmd === 't' ? curX + nextNum() : nextNum();
            const y = cmd === 't' ? curY + nextNum() : nextNum();
            const chord = Math.hypot(x - curX, y - curY) + Math.hypot(x1 - curX, y1 - curY);
            const steps = Math.max(10, Math.min(64, Math.ceil(chord / 0.25)));
            for (let s = 1; s <= steps; s++) {
              const t = s / steps;
              const mt = 1 - t;
              const bx = mt * mt * curX + 2 * mt * t * x1 + t * t * x;
              const by = mt * mt * curY + 2 * mt * t * y1 + t * t * y;
              pushPt(bx, by);
            }
            curX = x;
            curY = y;
            prevCtrlX = x1;
            prevCtrlY = y1;
            prevCmd = cmd;
            break;
          }
          case 'A':
          case 'a': {
            let rx = Math.abs(nextNum());
            let ry = Math.abs(nextNum());
            const xAxisRotDeg = nextNum();
            const largeArcFlag = nextFlag();
            const sweepFlag = nextFlag();
            const x = cmd === 'a' ? curX + nextNum() : nextNum();
            const y = cmd === 'a' ? curY + nextNum() : nextNum();

            if (rx < 1e-5 || ry < 1e-5 || (Math.abs(x - curX) < 1e-6 && Math.abs(y - curY) < 1e-6)) {
              curX = x;
              curY = y;
              pushPt(curX, curY);
            } else {
              const phi = (xAxisRotDeg * Math.PI) / 180;
              const cosPhi = Math.cos(phi);
              const sinPhi = Math.sin(phi);
              const dx2 = (curX - x) / 2;
              const dy2 = (curY - y) / 2;
              const x1p = cosPhi * dx2 + sinPhi * dy2;
              const y1p = -sinPhi * dx2 + cosPhi * dy2;

              const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
              if (lambda > 1) {
                const sqrtL = Math.sqrt(lambda);
                rx *= sqrtL;
                ry *= sqrtL;
              }

              const rx2 = rx * rx;
              const ry2 = ry * ry;
              const x1p2 = x1p * x1p;
              const y1p2 = y1p * y1p;
              const denom = rx2 * y1p2 + ry2 * x1p2;
              const num = Math.max(0, rx2 * ry2 - denom);
              const sign = largeArcFlag === sweepFlag ? -1 : 1;
              const coef = denom > 1e-9 ? sign * Math.sqrt(num / denom) : 0;
              const cxp = coef * ((rx * y1p) / ry);
              const cyp = coef * (-(ry * x1p) / rx);

              const cx = cosPhi * cxp - sinPhi * cyp + (curX + x) / 2;
              const cy = sinPhi * cxp + cosPhi * cyp + (curY + y) / 2;

              const vecAngle = (ux: number, uy: number, vx: number, vy: number) => {
                const dot = ux * vx + uy * vy;
                const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
                const ang = Math.acos(Math.max(-1, Math.min(1, len > 1e-9 ? dot / len : 1)));
                return ux * vy - uy * vx < 0 ? -ang : ang;
              };

              const theta1 = vecAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
              let dTheta = vecAngle(
                (x1p - cxp) / rx,
                (y1p - cyp) / ry,
                (-x1p - cxp) / rx,
                (-y1p - cyp) / ry
              );
              if (!sweepFlag && dTheta > 0) dTheta -= 2 * Math.PI;
              else if (sweepFlag && dTheta < 0) dTheta += 2 * Math.PI;

              const arcLen = Math.abs(dTheta) * Math.max(rx, ry);
              const minArcSteps = Math.abs(dTheta) >= 1.5 ? 24 : 8;
              const steps = Math.max(minArcSteps, Math.min(64, Math.ceil(arcLen / 0.45)));
              for (let s = 1; s <= steps; s++) {
                const ang = theta1 + (dTheta * s) / steps;
                const px = cosPhi * rx * Math.cos(ang) - sinPhi * ry * Math.sin(ang) + cx;
                const py = sinPhi * rx * Math.cos(ang) + cosPhi * ry * Math.sin(ang) + cy;
                pushPt(px, py);
              }
              curX = x;
              curY = y;
            }
            prevCtrlX = curX;
            prevCtrlY = curY;
            prevCmd = cmd;
            break;
          }
          case 'Z':
          case 'z': {
            curX = startX;
            curY = startY;
            flushSubpath(true);
            prevCtrlX = curX;
            prevCtrlY = curY;
            prevCmd = cmd;
            cmd = '';
            break;
          }
          default: {
            idx++;
            break;
          }
        }
      }

      flushSubpath(false);
      return subpaths;
    };

    const geomNodes = svgEl.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon');

    geomNodes.forEach((node) => {
      const geom = node as SVGGeometryElement;
      if (geom.closest('defs, clipPath, clippath, mask, pattern, symbol, marker')) {
        return;
      }
      const tag = geom.tagName.toLowerCase();

      const cls = (geom.getAttribute('class') || '').toLowerCase();
      const stroke = (geom.getAttribute('stroke') || '').toLowerCase();
      const fill = (geom.getAttribute('fill') || '').toLowerCase();
      const styleAttr = (geom.getAttribute('style') || '').toLowerCase();
      const dataLayer = (geom.getAttribute('data-layer') || '').toUpperCase();

      const displayAttr = (geom.getAttribute('display') || '').toLowerCase();
      const visAttr = (geom.getAttribute('visibility') || '').toLowerCase();
      const opacityAttr = geom.getAttribute('opacity');
      if (
        displayAttr === 'none' ||
        visAttr === 'hidden' ||
        (opacityAttr !== null && parseFloat(opacityAttr) === 0) ||
        (stroke === 'none' && fill === 'none') ||
        styleAttr.includes('display:none') ||
        styleAttr.includes('display: none') ||
        styleAttr.includes('visibility:hidden') ||
        styleAttr.includes('visibility: hidden')
      ) {
        return;
      }

      if (!dataLayer && (fill === '#121212' || fill === '#18181b') && (!stroke || stroke === 'none') && !cls.includes('cut') && !cls.includes('score') && !cls.includes('engrave')) {
        return;
      }

      let layer: DxfCanonicalProcess = 'CUT';
      if (dataLayer === 'SCORE' || cls.includes('score') || cls.includes('fold') || stroke.includes('3b82f6') || stroke.includes('10b981') || stroke === 'blue' || styleAttr.includes('3b82f6')) {
        layer = 'SCORE';
      } else if (dataLayer === 'ENGRAVE' || cls.includes('engrave') || cls.includes('etch') || stroke.includes('f59e0b') || fill.includes('f59e0b')) {
        layer = 'ENGRAVE';
      } else if (dataLayer === 'GUIDE' || cls.includes('guide') || stroke.includes('22c55e')) {
        layer = 'GUIDE';
      }

      const ctm = geom.getCTM();
      const relMatrix = rootInv && ctm ? rootInv.multiply(ctm) : ctm;
      const applyMatrix = (x: number, y: number): [number, number] => {
        if (!relMatrix) return [x - vbCx, y - vbCy];
        const nx = relMatrix.a * x + relMatrix.c * y + relMatrix.e;
        const ny = relMatrix.b * x + relMatrix.d * y + relMatrix.f;
        return [nx - vbCx, ny - vbCy];
      };

      // 1. Exact analytic corners (and exact arc corners when rounded) for <rect>
      if (tag === 'rect') {
        const x = parseFloat(geom.getAttribute('x') || '0') || 0;
        const y = parseFloat(geom.getAttribute('y') || '0') || 0;
        const w = parseFloat(geom.getAttribute('width') || '0') || 0;
        const h = parseFloat(geom.getAttribute('height') || '0') || 0;
        const rawRx = parseFloat(geom.getAttribute('rx') || '0') || 0;
        const rawRy = parseFloat(geom.getAttribute('ry') || '0') || 0;
        const rx = Math.min(w * 0.5, rawRx > 0 ? rawRx : rawRy);
        const ry = Math.min(h * 0.5, rawRy > 0 ? rawRy : rawRx);
        if (w <= 0.05 || h <= 0.05) return;
        if (rx <= 1e-3 || ry <= 1e-3) {
          polylines.push({
            layer,
            closed: true,
            points: [
              applyMatrix(x, y),
              applyMatrix(x + w, y),
              applyMatrix(x + w, y + h),
              applyMatrix(x, y + h),
            ],
          });
          return;
        }
        const pts: [number, number][] = [];
        const corners: Array<[number, number, number]> = [
          [x + w - rx, y + ry, -Math.PI / 2],
          [x + w - rx, y + h - ry, 0],
          [x + rx, y + h - ry, Math.PI / 2],
          [x + rx, y + ry, Math.PI],
        ];
        const segs = 12;
        for (const [cx, cy, a0] of corners) {
          for (let s = 0; s <= segs; s++) {
            const a = a0 + (s / segs) * (Math.PI / 2);
            pts.push(applyMatrix(cx + rx * Math.cos(a), cy + ry * Math.sin(a)));
          }
        }
        polylines.push({ layer, closed: true, points: pts });
        return;
      }

      // 1b. Exact analytic trigonometry for <circle> and <ellipse>
      if (tag === 'circle' || tag === 'ellipse') {
        const cx = parseFloat(geom.getAttribute('cx') || '0') || 0;
        const cy = parseFloat(geom.getAttribute('cy') || '0') || 0;
        const rx =
          tag === 'circle'
            ? parseFloat(geom.getAttribute('r') || '0') || 0
            : parseFloat(geom.getAttribute('rx') || '0') || 0;
        const ry =
          tag === 'circle'
            ? rx
            : parseFloat(geom.getAttribute('ry') || '0') || 0;
        if (rx > 0.05 && ry > 0.05) {
          const steps = 64;
          const pts: [number, number][] = [];
          for (let s = 0; s < steps; s++) {
            const ang = (s / steps) * Math.PI * 2;
            pts.push(applyMatrix(cx + rx * Math.cos(ang), cy + ry * Math.sin(ang)));
          }
          polylines.push({
            layer,
            closed: true,
            points: pts,
          });
          return;
        }
      }

      // 2. Exact analytic endpoints for <line>
      if (tag === 'line') {
        const x1 = parseFloat(geom.getAttribute('x1') || '0') || 0;
        const y1 = parseFloat(geom.getAttribute('y1') || '0') || 0;
        const x2 = parseFloat(geom.getAttribute('x2') || '0') || 0;
        const y2 = parseFloat(geom.getAttribute('y2') || '0') || 0;
        if (Math.hypot(x2 - x1, y2 - y1) > 1e-4) {
          polylines.push({
            layer,
            closed: false,
            points: [applyMatrix(x1, y1), applyMatrix(x2, y2)],
          });
        }
        return;
      }

      // 3. Exact analytic vertices for <polygon> and <polyline>
      if (tag === 'polygon' || tag === 'polyline') {
        const rawPts = (geom.getAttribute('points') || '').trim();
        const nums = rawPts.split(/[\s,]+/).map(Number).filter(Number.isFinite);
        const pts: [number, number][] = [];
        for (let i = 0; i + 1 < nums.length; i += 2) {
          pts.push(applyMatrix(nums[i], nums[i + 1]));
        }
        if (pts.length >= 2) {
          polylines.push({
            layer,
            closed: tag === 'polygon',
            points: pts,
          });
        }
        return;
      }

      // 4. Exact analytic command parsing for <path> (preserves sharp 90-degree corners at line intersections)
      if (tag === 'path') {
        const dAttr = (geom.getAttribute('d') || '').trim();
        if (dAttr) {
          const parsedSubpaths = parseExactSvgPathSubpaths(dAttr, applyMatrix);
          if (parsedSubpaths.length > 0) {
            for (const sp of parsedSubpaths) {
              polylines.push({
                layer,
                closed: sp.closed,
                points: sp.points,
              });
            }
            return;
          }
        }
      }

      // 5. Fallback for rounded <rect> or custom SVG geometry elements
      if (typeof geom.getTotalLength !== 'function') return;
      let totalLen = 0;
      try {
        totalLen = geom.getTotalLength();
      } catch {
        return;
      }
      if (!Number.isFinite(totalLen) || totalLen < 0.05) return;

      const steps = Math.max(16, Math.min(360, Math.ceil(totalLen / 0.5)));
      const maxJump = Math.max((totalLen / steps) * 3.5, 4.5);
      let currentChain: [number, number][] = [];

      for (let s = 0; s <= steps; s++) {
        const pt = geom.getPointAtLength((s / steps) * totalLen);
        const curPt = applyMatrix(pt.x, pt.y);
        if (currentChain.length > 0) {
          const prevPt = currentChain[currentChain.length - 1];
          const dist = Math.hypot(curPt[0] - prevPt[0], curPt[1] - prevPt[1]);
          if (dist > maxJump) {
            if (currentChain.length >= 2) {
              const first = currentChain[0];
              const last = currentChain[currentChain.length - 1];
              const closed = currentChain.length > 3 && Math.hypot(last[0] - first[0], last[1] - first[1]) < 0.8;
              polylines.push({ layer, points: currentChain, closed });
            }
            currentChain = [curPt];
            continue;
          }
          if (dist < 1e-4) continue;
        }
        currentChain.push(curPt);
      }

      if (currentChain.length >= 2) {
        const first = currentChain[0];
        const last = currentChain[currentChain.length - 1];
        const closed = currentChain.length > 3 && Math.hypot(last[0] - first[0], last[1] - first[1]) < 0.8;
        polylines.push({ layer, points: currentChain, closed });
      }
    });
  } catch {
    // Fallback if DOM SVG parsing is unavailable
  } finally {
    if (host.parentNode) host.parentNode.removeChild(host);
  }
  return polylines;
}

export function extractDxfSegmentsFromSvg(
  svgMarkup?: string
): { layer: string; x1: number; y1: number; x2: number; y2: number }[] {
  const polys = extractDxfPolylinesFromSvg(svgMarkup);
  const segments: { layer: string; x1: number; y1: number; x2: number; y2: number }[] = [];
  polys.forEach((poly) => {
    const pts = poly.points;
    for (let i = 0; i < pts.length - 1; i++) {
      segments.push({
        layer: poly.layer,
        x1: pts[i][0],
        y1: pts[i][1],
        x2: pts[i + 1][0],
        y2: pts[i + 1][1],
      });
    }
    if (poly.closed && pts.length > 2) {
      const last = pts[pts.length - 1];
      const first = pts[0];
      segments.push({
        layer: poly.layer,
        x1: last[0],
        y1: last[1],
        x2: first[0],
        y2: first[1],
      });
    }
  });
  return segments;
}

/**
 * بناء ملف DXF هندسي متعدد الطبقات لكافة عناصر الكانفاس بناءً على قالب الخامة المخصص لكل عنصر
 */
export function buildMultiLayerCanvasDXF(
  items: DxfExportItemInput[],
  options?: {
    sheetWidthMm?: number;
    sheetHeightMm?: number;
    includeSheetGuideBorder?: boolean;
    appendLaserParamsToLayer?: boolean;
    globalLayerOverride?: Partial<DxfProcessLayerMap>;
  }
): { dxf: string; layerSummary: DxfLayerSummaryEntry[] } {
  const sheetW = Number(options?.sheetWidthMm) || 600;
  const sheetH = Number(options?.sheetHeightMm) || 400;
  const appendParams = Boolean(options?.appendLaserParamsToLayer);

  const resolveItemProcessLayerName = (
    item: DxfExportItemInput,
    canonical: DxfCanonicalProcess
  ): {
    layerName: string;
    powerPercent: number;
    speedMmPerSec: number;
    aciColor: number;
    colorHex: string;
    processLabelAr: string;
  } => {
    const baseName =
      options?.globalLayerOverride?.[canonical] ||
      item.layerMap?.[canonical] ||
      canonical;

    let powerPercent = item.cutPower ?? 75;
    let speedMmPerSec = item.cutSpeed ?? 15;
    let aciColor = 1;
    let colorHex = '#ef4444';
    let processLabelAr = 'قص ليزر (طاقة عالية - High Power)';

    if (canonical === 'ENGRAVE') {
      powerPercent = item.engravePower ?? Math.max(12, Math.round((item.cutPower ?? 75) * 0.3));
      speedMmPerSec = item.engraveSpeed ?? 180;
      aciColor = 7;
      colorHex = '#f59e0b';
      processLabelAr = 'حفر سطحي (طاقة منخفضة - Low Power)';
    } else if (canonical === 'SCORE') {
      powerPercent = item.scorePower ?? Math.max(18, Math.round((item.cutPower ?? 75) * 0.45));
      speedMmPerSec = item.scoreSpeed ?? 90;
      aciColor = 5;
      colorHex = '#3b82f6';
      processLabelAr = 'ترقيم وتحديد (طاقة متوسطة - Score)';
    } else if (canonical === 'GUIDE') {
      powerPercent = 0;
      speedMmPerSec = 0;
      aciColor = 3;
      colorHex = '#22c55e';
      processLabelAr = 'إطار إرشادي (بدون حرق - Guide)';
    }

    const sanitizedBase = sanitizeDxfLayerName(baseName, canonical);
    const finalLayerName =
      appendParams && canonical !== 'GUIDE'
        ? sanitizeDxfLayerName(`${sanitizedBase}_P${Math.round(powerPercent)}_S${Math.round(speedMmPerSec)}`, canonical)
        : sanitizedBase;

    return {
      layerName: finalLayerName,
      powerPercent,
      speedMmPerSec,
      aciColor,
      colorHex,
      processLabelAr,
    };
  };

  const layerSummaryMap = new Map<string, DxfLayerSummaryEntry>();
  const finalPaths: { layer: string; aciColor: number; points: [number, number][]; closed?: boolean; bulges?: number[] }[] = [];

  const registerLayerEntry = (
    layerName: string,
    canonical: DxfCanonicalProcess,
    aciColor: number,
    colorHex: string,
    processLabelAr: string,
    powerPercent: number,
    speedMmPerSec: number,
    materialName: string,
    incrementEntities = 1
  ) => {
    const existing = layerSummaryMap.get(layerName);
    if (existing) {
      existing.entityCount += incrementEntities;
    } else {
      layerSummaryMap.set(layerName, {
        layerName,
        canonicalProcess: canonical,
        aciColor,
        colorHex,
        processLabelAr,
        powerPercent,
        speedMmPerSec,
        materialName: materialName || 'افتراضي',
        entityCount: incrementEntities,
      });
    }
  };

  const primaryItem = items[0];
  if (primaryItem) {
    (['CUT', 'ENGRAVE', 'SCORE', 'GUIDE'] as DxfCanonicalProcess[]).forEach((proc) => {
      const info = resolveItemProcessLayerName(primaryItem, proc);
      registerLayerEntry(
        info.layerName,
        proc,
        info.aciColor,
        info.colorHex,
        info.processLabelAr,
        info.powerPercent,
        info.speedMmPerSec,
        primaryItem.materialPresetName || 'افتراضي',
        0
      );
    });
  }

  if (options?.includeSheetGuideBorder) {
    const guideInfo = primaryItem
      ? resolveItemProcessLayerName(primaryItem, 'GUIDE')
      : {
          layerName: sanitizeDxfLayerName(options?.globalLayerOverride?.GUIDE || 'GUIDE', 'GUIDE'),
          aciColor: 3,
          colorHex: '#22c55e',
          processLabelAr: 'إطار إرشادي (بدون حرق - Guide)',
          powerPercent: 0,
          speedMmPerSec: 0,
        };

    const halfW = sheetW / 2;
    const halfH = sheetH / 2;
    const occupiedSheetIndices = new Set<number>([0]);
    const sheetPitch = sheetW + 60;
    for (const it of items) {
      const cx = Number(it.xMm) || 0;
      if (cx > halfW + 1) {
        const sIdx = Math.max(0, Math.round(cx / sheetPitch));
        occupiedSheetIndices.add(sIdx);
      } else if (cx < -halfW - 1) {
        const sIdx = Math.round(cx / sheetPitch);
        occupiedSheetIndices.add(sIdx);
      }
    }
    const sortedSheets = Array.from(occupiedSheetIndices).sort((a, b) => a - b);
    registerLayerEntry(
      guideInfo.layerName,
      'GUIDE',
      guideInfo.aciColor,
      guideInfo.colorHex,
      guideInfo.processLabelAr,
      0,
      0,
      primaryItem?.materialPresetName || 'لوح الخامة',
      sortedSheets.length
    );
    for (const sIdx of sortedSheets) {
      const offsetX = sIdx * sheetPitch;
      finalPaths.push({
        layer: guideInfo.layerName,
        aciColor: guideInfo.aciColor,
        points: [
          [offsetX - halfW, -halfH],
          [offsetX + halfW, -halfH],
          [offsetX + halfW, halfH],
          [offsetX - halfW, halfH],
        ],
        closed: true,
      });
    }
  }

  items.forEach((item) => {
    const usedPreParsed = Boolean(item.preParsedPolylines && item.preParsedPolylines.length > 0);
    let polylines: { layer: string; points: [number, number][]; closed?: boolean; bulges?: number[] }[] =
      usedPreParsed
        ? item.preParsedPolylines!
        : parseDxfPolylines(item.dxf);
    if (polylines.length === 0 && item.svg) {
      polylines = extractDxfPolylinesFromSvg(item.svg);
    }
    if (polylines.length === 0) {
      const rawW = Math.max(2, Number(item.widthMm) || 100);
      const rawH = Math.max(2, Number(item.heightMm) || 100);
      const localHalfW = rawW / 2;
      const localHalfH = rawH / 2;
      polylines = [
        {
          layer: 'CUT',
          points: [
            [-localHalfW, -localHalfH],
            [localHalfW, -localHalfH],
            [localHalfW, localHalfH],
            [-localHalfW, localHalfH],
          ],
          closed: true,
        },
      ];
    }
    let pivotX = 0;
    let pivotY = 0;
    if (!usedPreParsed && polylines.length > 0) {
      let bMinX = Infinity;
      let bMinY = Infinity;
      let bMaxX = -Infinity;
      let bMaxY = -Infinity;
      for (const poly of polylines) {
        for (const [px, py] of poly.points) {
          if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
          if (px < bMinX) bMinX = px;
          if (py < bMinY) bMinY = py;
          if (px > bMaxX) bMaxX = px;
          if (py > bMaxY) bMaxY = py;
        }
      }
      if (Number.isFinite(bMinX) && Number.isFinite(bMaxX)) {
        pivotX = (bMinX + bMaxX) / 2;
        pivotY = (bMinY + bMaxY) / 2;
      }
    }
    const baseScale = Number.isFinite(Number(item.scale)) && Number(item.scale) > 0 ? Number(item.scale) : 1;
    const scaleX = Number.isFinite(Number(item.scaleX)) && Number(item.scaleX) > 0 ? Number(item.scaleX) : baseScale;
    const scaleY = Number.isFinite(Number(item.scaleY)) && Number(item.scaleY) > 0 ? Number(item.scaleY) : baseScale;
    const flipSignX = item.flipX ? -1 : 1;
    const flipSignY = item.flipY ? -1 : 1;
    const rad = ((Number(item.rotationDeg) || 0) * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const tx = Number(item.xMm) || 0;
    const ty = Number(item.yMm) || 0;
    // Flipping exactly one axis inverts arc bulge handedness
    const invertBulge = flipSignX * flipSignY < 0;
    const isNonUniformScale = Math.abs(scaleX - scaleY) > 1e-3;

    const flattenBulgePolyline = (
      pts: [number, number][],
      bulges: number[],
      closed: boolean
    ): [number, number][] => {
      const out: [number, number][] = [];
      const count = pts.length;
      const segs = closed ? count : Math.max(0, count - 1);
      for (let i = 0; i < segs; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) % count];
        const b = bulges[i] ?? 0;
        out.push(p0);
        if (!Number.isFinite(b) || Math.abs(b) <= 1e-5) continue;
        const dx = p1[0] - p0[0];
        const dy = p1[1] - p0[1];
        const chord = Math.hypot(dx, dy);
        if (chord < 1e-5) continue;
        const sweep = 4 * Math.atan(b);
        const sinHalf = Math.sin(sweep / 2);
        if (Math.abs(sinHalf) < 1e-6) continue;
        const radius = chord / (2 * Math.abs(sinHalf));
        const mx = (p0[0] + p1[0]) * 0.5;
        const my = (p0[1] + p1[1]) * 0.5;
        const h = (chord * 0.5) * (1 - b * b) / (2 * b);
        const nx = -dy / chord;
        const ny = dx / chord;
        const cx = mx + nx * h;
        const cy = my + ny * h;
        const a0 = Math.atan2(p0[1] - cy, p0[0] - cx);
        const steps = Math.max(6, Math.min(96, Math.ceil(Math.abs(sweep) / 0.14)));
        for (let s = 1; s < steps; s++) {
          const ang = a0 + (sweep * s) / steps;
          out.push([cx + radius * Math.cos(ang), cy + radius * Math.sin(ang)]);
        }
      }
      if (!closed && count > 0) {
        out.push(pts[count - 1]);
      }
      return out;
    };

    const transformPt = (px: number, py: number): [number, number] => {
      const sx = (px - pivotX) * scaleX * flipSignX;
      const sy = (py - pivotY) * scaleY * flipSignY;
      const rx = sx * cosA - sy * sinA;
      const ry = sx * sinA + sy * cosA;
      return [rx + tx, ry + ty];
    };

    polylines.forEach((poly) => {
      if (!poly.points || poly.points.length < 2) return;
      const hasBulge = Boolean(poly.bulges && poly.bulges.some((b) => Number.isFinite(b) && Math.abs(b) > 1e-5));
      const srcPts =
        hasBulge && isNonUniformScale
          ? flattenBulgePolyline(poly.points, poly.bulges!, Boolean(poly.closed))
          : poly.points;
      const nextBulges =
        hasBulge && !isNonUniformScale
          ? poly.bulges!.map((b) => (Number.isFinite(b) ? (invertBulge ? -b : b) : 0))
          : undefined;
      if (srcPts.length < 2) return;

      const canonical = resolveCanonicalProcess(poly.layer);
      const info = resolveItemProcessLayerName(item, canonical);
      registerLayerEntry(
        info.layerName,
        canonical,
        info.aciColor,
        info.colorHex,
        info.processLabelAr,
        info.powerPercent,
        info.speedMmPerSec,
        item.materialPresetName || 'افتراضي',
        1
      );

      finalPaths.push({
        layer: info.layerName,
        aciColor: info.aciColor,
        points: srcPts.map(([px, py]) => transformPt(px, py)),
        closed: poly.closed,
        bulges: nextBulges,
      });
    });
  });

  const orderedFinalPaths = normalizeAndOrderCutPaths(
    finalPaths.map((fp) => ({ ...fp, closed: Boolean(fp.closed) }))
  );
  const layerSummary = Array.from(layerSummaryMap.values());

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  orderedFinalPaths.forEach((p) => {
    p.points.forEach(([x, y]) => {
      const dy = -y;
      if (!Number.isFinite(x) || !Number.isFinite(dy)) return;
      if (x < minX) minX = x;
      if (dy < minY) minY = dy;
      if (x > maxX) maxX = x;
      if (dy > maxY) maxY = dy;
    });
  });
  if (!Number.isFinite(minX)) {
    minX = -sheetW / 2;
    minY = -sheetH / 2;
    maxX = sheetW / 2;
    maxY = sheetH / 2;
  }

  const headerComments: string[] = [
    '999',
    `AXIS LAB PRO - Multi-Layer DXF Export (AutoCAD R12 AC1009, mm) | Items: ${items.length} | Sheet: ${sheetW}x${sheetH}mm`,
    ...layerSummary.flatMap((entry) => [
      '999',
      sanitizeDxfAsciiText(
        `LAYER [${entry.layerName}] Process: ${entry.canonicalProcess} | Power: ${entry.powerPercent}% | Speed: ${entry.speedMmPerSec}mm/s | ACI: ${entry.aciColor}`
      ),
    ]),
  ];

  const hasLayerZero = layerSummary.some((l) => l.layerName === '0');
  const totalLayerCount = layerSummary.length + (hasLayerZero ? 0 : 1);

  let dxf =
    [
      ...headerComments,
      '0', 'SECTION',
      '2', 'HEADER',
      '9', '$ACADVER', '1', 'AC1009',
      '9', '$EXTMIN', '10', minX.toFixed(4), '20', minY.toFixed(4), '30', '0.0',
      '9', '$EXTMAX', '10', maxX.toFixed(4), '20', maxY.toFixed(4), '30', '0.0',
      '9', '$LIMMIN', '10', minX.toFixed(4), '20', minY.toFixed(4),
      '9', '$LIMMAX', '10', maxX.toFixed(4), '20', maxY.toFixed(4),
      '0', 'ENDSEC',
      '0', 'SECTION',
      '2', 'TABLES',
      '0', 'TABLE',
      '2', 'LTYPE',
      '70', '1',
      '0', 'LTYPE',
      '2', 'CONTINUOUS',
      '70', '0',
      '3', 'Solid line',
      '72', '65',
      '73', '0',
      '40', '0.0',
      '0', 'ENDTAB',
      '0', 'TABLE',
      '2', 'LAYER',
      '70', String(totalLayerCount),
    ].join('\n') + '\n';

  if (!hasLayerZero) {
    dxf += ['0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS'].join('\n') + '\n';
  }

  layerSummary.forEach((entry) => {
    dxf +=
      [
        '0', 'LAYER',
        '2', entry.layerName,
        '70', '0',
        '62', String(entry.aciColor),
        '6', 'CONTINUOUS',
      ].join('\n') + '\n';
  });

  dxf += '0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n';

  orderedFinalPaths.forEach((p) => {
    if (p.bulges && p.bulges.some((b) => Number.isFinite(b) && Math.abs(b) > 1e-5)) {
      const cleanVerts: { x: number; y: number; bulge: number }[] = [];
      for (let i = 0; i < p.points.length; i++) {
        const [x, y] = p.points[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const dy = -y;
        const rawB = p.bulges[i] ?? 0;
        const b = Number.isFinite(rawB) && Math.abs(rawB) > 1e-5 ? -rawB : 0;
        if (cleanVerts.length > 0) {
          const prev = cleanVerts[cleanVerts.length - 1];
          if (Math.hypot(x - prev.x, dy - prev.y) < 1e-4) {
            prev.bulge = b;
            continue;
          }
        }
        cleanVerts.push({ x, y: dy, bulge: b });
      }
      const isClosed = Boolean(p.closed && cleanVerts.length > 2);
      if (isClosed && cleanVerts.length > 2) {
        const first = cleanVerts[0];
        const last = cleanVerts[cleanVerts.length - 1];
        if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-3) {
          cleanVerts.pop();
        }
      }
      if (cleanVerts.length < 2 || (isClosed && cleanVerts.length < 3)) return;
      const chunks: string[] = [
        '0', 'POLYLINE',
        '8', p.layer,
        '62', String(p.aciColor),
        '66', '1',
        '10', '0.0',
        '20', '0.0',
        '30', '0.0',
        '70', isClosed ? '1' : '0',
      ];
      for (let i = 0; i < cleanVerts.length; i++) {
        const v = cleanVerts[i];
        chunks.push(
          '0', 'VERTEX',
          '8', p.layer,
          '62', String(p.aciColor),
          '10', v.x.toFixed(4),
          '20', v.y.toFixed(4),
          '30', '0.0'
        );
        const allowBulge = isClosed || i < cleanVerts.length - 1;
        if (allowBulge && Math.abs(v.bulge) > 1e-5) {
          chunks.push('42', v.bulge.toFixed(6));
        }
      }
      chunks.push('0', 'SEQEND', '8', p.layer);
      dxf += chunks.join('\n') + '\n';
    } else {
      dxf += serializePolylineWithLinesAndArcs(p.layer, p.aciColor, p.points, Boolean(p.closed));
    }
  });

  dxf += '0\nENDSEC\n0\nEOF\n';
  return { dxf, layerSummary };
}

// 1. AxisLab_IndustrialMathCore (Involute Gears & Bin Packing)
