/**
 * AXIS LAB PRO - Unified CAD/CAM Mathematical Engines Dispatcher
 * يضم كافة المعادلات الهندسية من المحركات التسعة ويولد مخرجات SVG و DXF قياسية
 */
import type opentype from 'opentype.js';
export { DynamicProductionEngine, exportDynamicDXF, exportDynamicSVG } from './DynamicProductionEngine';
import { IslamicPatternsEngine, PatternLibrary } from './AxisLab_IslamicPatternsEngine';
import { buildSvgAndDxfFromPolylines, ParsedDxfPolyline } from './AxisLab_DxfImporter';
import { ExtendedBoxEngines, buildFingerJointBoxDetails } from './AxisLab_ExtendedBoxes';
import { buildSideWallPegLockPlan, type SideWallPegLockPlan } from './AxisLab_PegLockEngine';
import { buildBoxHingePlan, buildHingedLidOutline, type BoxHingePlan } from './AxisLab_BoxHingeEngine';
import { ExpandedCatalogEngines } from './AxisLab_ExpandedCatalogEngine';
import { NewSectorShapesEngine } from './AxisLab_NewSectorShapesEngine';
import { normalizeAndOrderCutPaths } from './AxisLab_LaserPathOptimizer';
export { IslamicPatternsEngine, PatternLibrary, ExtendedBoxEngines, ExpandedCatalogEngines, NewSectorShapesEngine };

type PotraceEngineModule = typeof import('./AxisLab_PotraceEngine').PotraceVectorEngine;
let registeredPotraceEngine: PotraceEngineModule | null = null;
let potraceLoadPromise: Promise<PotraceEngineModule> | null = null;

export function registerPotraceEngine(engine: PotraceEngineModule): void {
  registeredPotraceEngine = engine;
}

export async function ensurePotraceEngineLoaded(): Promise<PotraceEngineModule> {
  if (registeredPotraceEngine) return registeredPotraceEngine;
  if (!potraceLoadPromise) {
    potraceLoadPromise = import('./AxisLab_PotraceEngine').then((m) => {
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
export class IndustrialMathCore {
  static generateTrueInvoluteGear(moduleVal: number, teeth: number, pressureAngle = 20, centerHole = 8): EngineOutput {
    const m = Math.max(1, Number(moduleVal) || 3);
    const z = Math.max(6, Math.round(Number(teeth) || 24));
    const paRad = (Number(pressureAngle) || 20) * (Math.PI / 180);
    const holeR = (Number(centerHole) || 8) / 2;

    const pitchRadius = (m * z) / 2;
    const baseRadius = pitchRadius * Math.cos(paRad);
    const addendum = m;
    const dedendum = m * 1.25;
    const outerRadius = pitchRadius + addendum;
    const rootRadius = Math.max(holeR + 2, pitchRadius - dedendum);

    const anglePerTooth = (Math.PI * 2) / z;
    const halfToothAngle = Math.PI / (2 * z) + (Math.tan(paRad) - paRad);
    const maxT = outerRadius > baseRadius ? Math.sqrt(Math.pow(outerRadius / baseRadius, 2) - 1) : 0.4;
    const steps = 8;

    const gearPoints: [number, number][] = [];

    for (let i = 0; i < z; i++) {
      const centerAngle = i * anglePerTooth;

      // Left flank (climb)
      for (let j = 0; j <= steps; j++) {
        const t = (j / steps) * maxT;
        const r = Math.max(rootRadius, baseRadius * Math.sqrt(1 + t * t));
        const invAlpha = t - Math.atan(t);
        const theta = centerAngle - halfToothAngle + invAlpha;
        gearPoints.push([r * Math.cos(theta), r * Math.sin(theta)]);
      }

      // Right flank (descent)
      for (let j = steps; j >= 0; j--) {
        const t = (j / steps) * maxT;
        const r = Math.max(rootRadius, baseRadius * Math.sqrt(1 + t * t));
        const invAlpha = t - Math.atan(t);
        const theta = centerAngle + halfToothAngle - invAlpha;
        gearPoints.push([r * Math.cos(theta), r * Math.sin(theta)]);
      }
    }

    const dPath = gearPoints.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';
    const holePoints: [number, number][] = [];
    for (let a = 0; a < 36; a++) {
      const rad = (a * 10 * Math.PI) / 180;
      holePoints.push([holeR * Math.cos(rad), holeR * Math.sin(rad)]);
    }

    const size = Math.ceil((outerRadius + 10) * 2);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-outerRadius - 10} ${-outerRadius - 10} ${size} ${size}" width="${size}mm" height="${size}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${dPath}" stroke="#ef4444" data-layer="CUT" />
        <circle cx="0" cy="0" r="${holeR}" stroke="#ef4444" data-layer="CUT" />
        <circle cx="0" cy="0" r="${pitchRadius.toFixed(2)}" stroke="#3b82f6" stroke-dasharray="3,2" data-layer="SCORE" />
        <line x1="-5" y1="0" x2="5" y2="0" stroke="#22c55e" data-layer="GUIDE" />
        <line x1="0" y1="-5" x2="0" y2="5" stroke="#22c55e" data-layer="GUIDE" />
      </g>
    </svg>`;

    const pitchCirclePoints: [number, number][] = [];
    for (let a = 0; a < 36; a++) {
      const rad = (a * 10 * Math.PI) / 180;
      pitchCirclePoints.push([pitchRadius * Math.cos(rad), pitchRadius * Math.sin(rad)]);
    }

    return {
      svg,
      dxf: convertPathsToDXF([
        { layer: 'CUT', points: gearPoints, closed: true },
        { layer: 'CUT', points: holePoints, closed: true },
        { layer: 'SCORE', points: pitchCirclePoints, closed: true },
        { layer: 'GUIDE', points: [[-5, 0], [5, 0]], closed: false },
        { layer: 'GUIDE', points: [[0, -5], [0, 5]], closed: false },
      ]),
      widthMm: Math.round(outerRadius * 2),
      heightMm: Math.round(outerRadius * 2),
      partsCount: 1,
      cutPathLengthMm: Math.round(2 * Math.PI * outerRadius * 1.45),
    };
  }
}

// 1.5 Maker.js Boolean Guard Clauses (حماية عمليات الدمج والطرح من النماذج الفارغة أو التالفة)
export class MakerBooleanGuards {
  static isValidModel(model: any): boolean {
    if (!model || typeof model !== 'object') return false;
    const hasPaths =
      Boolean(model.paths) &&
      typeof model.paths === 'object' &&
      Object.keys(model.paths).some((k) => Boolean(model.paths[k]));
    if (hasPaths) return true;
    const hasSubModels =
      Boolean(model.models) &&
      typeof model.models === 'object' &&
      Object.keys(model.models).some((k) => MakerBooleanGuards.isValidModel(model.models[k]));
    return hasSubModels;
  }

  static safeCombineUnion(makerjs: any, modelA: any, modelB: any): any {
    const validA = MakerBooleanGuards.isValidModel(modelA);
    const validB = MakerBooleanGuards.isValidModel(modelB);
    if (!validA && !validB) return { paths: {}, models: {} };
    if (!validA) return modelB;
    if (!validB) return modelA;
    try {
      if (makerjs?.model?.combineUnion) {
        return makerjs.model.combineUnion(modelA, modelB) || { models: { a: modelA, b: modelB } };
      }
    } catch {
      // Fallback to non-destructive composite model on collinear/degenerate intersections
    }
    return { models: { a: modelA, b: modelB } };
  }

  static safeCombineSubtraction(makerjs: any, baseModel: any, cutModel: any): any {
    const validBase = MakerBooleanGuards.isValidModel(baseModel);
    const validCut = MakerBooleanGuards.isValidModel(cutModel);
    if (!validBase) return { paths: {}, models: {} };
    if (!validCut) return baseModel;
    try {
      if (makerjs?.model?.combineSubtraction) {
        return makerjs.model.combineSubtraction(baseModel, cutModel) || baseModel;
      }
    } catch {
      // Preserve baseModel if subtraction fails
    }
    return baseModel;
  }

  static safeCombineIntersection(makerjs: any, modelA: any, modelB: any): any {
    const validA = MakerBooleanGuards.isValidModel(modelA);
    const validB = MakerBooleanGuards.isValidModel(modelB);
    if (!validA || !validB) return validA ? modelA : validB ? modelB : { paths: {}, models: {} };
    try {
      if (makerjs?.model?.combineIntersection) {
        return makerjs.model.combineIntersection(modelA, modelB) || modelA;
      }
    } catch {
      // Fallback to modelA
    }
    return modelA;
  }

  static installGlobalGuards(makerjs: any): void {
    if (!makerjs || !makerjs.model || makerjs.model.__axisGuardsInstalled) return;
    const origUnion = makerjs.model.combineUnion?.bind(makerjs.model);
    const origSub = makerjs.model.combineSubtraction?.bind(makerjs.model);
    const origInter = makerjs.model.combineIntersection?.bind(makerjs.model);
    const origCombine = makerjs.model.combine?.bind(makerjs.model);

    if (origUnion) {
      makerjs.model.combineUnion = (a: any, b: any) => {
        if (!MakerBooleanGuards.isValidModel(a)) return MakerBooleanGuards.isValidModel(b) ? b : { paths: {}, models: {} };
        if (!MakerBooleanGuards.isValidModel(b)) return a;
        try {
          return origUnion(a, b) || { models: { a, b } };
        } catch {
          return { models: { a, b } };
        }
      };
    }

    if (origSub) {
      makerjs.model.combineSubtraction = (a: any, b: any) => {
        if (!MakerBooleanGuards.isValidModel(a)) return { paths: {}, models: {} };
        if (!MakerBooleanGuards.isValidModel(b)) return a;
        try {
          return origSub(a, b) || a;
        } catch {
          return a;
        }
      };
    }

    if (origInter) {
      makerjs.model.combineIntersection = (a: any, b: any) => {
        if (!MakerBooleanGuards.isValidModel(a) || !MakerBooleanGuards.isValidModel(b)) {
          return MakerBooleanGuards.isValidModel(a) ? a : MakerBooleanGuards.isValidModel(b) ? b : { paths: {}, models: {} };
        }
        try {
          return origInter(a, b) || a;
        } catch {
          return a;
        }
      };
    }

    if (origCombine) {
      makerjs.model.combine = (
        a: any,
        b: any,
        includeAInsideB?: boolean,
        includeAOutsideB?: boolean,
        includeBInsideA?: boolean,
        includeBOutsideA?: boolean,
        options?: any
      ) => {
        if (!MakerBooleanGuards.isValidModel(a)) return MakerBooleanGuards.isValidModel(b) ? b : { paths: {}, models: {} };
        if (!MakerBooleanGuards.isValidModel(b)) return a;
        try {
          return origCombine(a, b, includeAInsideB, includeAOutsideB, includeBInsideA, includeBOutsideA, options);
        } catch {
          return a;
        }
      };
    }

    makerjs.model.__axisGuardsInstalled = true;
  }
}

// 2. AxisLab_BoxMakerEngine (Clean Vector Edition - Continuous Path Finger-Joint Box)
export type EdgeJointMode = boolean | 'male' | 'female' | 'flat';
export type CombFingerMode = 'auto' | 'manual' | 'fine' | 'wide';
export type BoxDimensionMode = 'outer' | 'inner';
export type BoxFitTolerance = 'press' | 'snug' | 'easy' | 'custom';
export type CombEdgeProfile = 'male_odd' | 'female_even' | 'flat_outer';
export type BoxPanelRole = 'BOTTOM' | 'TOP' | 'FRONT' | 'BACK' | 'LEFT' | 'RIGHT';

export interface BoxJoineryToleranceMetrics {
  baseKerfMm: number;
  kerfCompensationPercent: number;
  fitTolerance: BoxFitTolerance;
  jointClearanceMm: number;
  totalTargetClearanceMm: number;
  fingerDepthAllowanceMm: number;
  jointDepthMm: number;
  effectiveKerfOffsetMm: number;
  predictedPhysicalGapMm: number;
  fitCategory: 'interference' | 'press' | 'snug' | 'loose';
}

export interface BoxGenerationOptions {
  fingerMode?: CombFingerMode | string;
  dimensionMode?: BoxDimensionMode | string;
  fitTolerance?: BoxFitTolerance | string;
  jointClearance?: number;
  kerfCompensationPercent?: number;
  fingerDepthAllowance?: number;
  autoCombJoints?: boolean;
  frontWindowStyle?: string;
  windowMargin?: number;
  sideHandles?: string;
  handlePlacement?: string;
  handleWidth?: number;
  handleHeight?: number;
  handleCornerRadius?: number;
  handleTopOffset?: number;
  handlePocketDepth?: number;
  handleFingerCount?: number;
  ventilationPattern?: string;
  internalDividerCount?: number;
  partitionGridCols?: number;
  partitionGridRows?: number;
  partitionJoineryMode?: string;
  partitionHeightPercent?: number;
  partitionFingerCount?: number;
  partitionSlotClearance?: number;
  partitionFingerScoop?: boolean | string;
  sideWallPegLocks?: string;
  pegLockStyle?: string;
  pegProtrusionMm?: number;
  pegClearance?: number;
  pegSpareCount?: number;
  hingeType?: string;
  livingHingePattern?: string;
  hingeBendRadiusMm?: number;
  hingeKerfPitchMm?: number;
  hingeBridgeMm?: number;
  pinHingeStyle?: string;
  pinHingeCount?: number;
  pinDiameterMm?: number;
  pinClearanceMm?: number;
  lidThumbNotch?: string | boolean;
  engraveDecoration?: string;
}

export interface BuiltBoxPanel {
  label: BoxPanelRole;
  w: number;
  h: number;
  ox: number;
  oy: number;
  tabsX: number;
  tabsY: number;
  pts: [number, number][];
}

function createConnectTheDotsModel(closed: boolean, points: [number, number][]): any {
  const mjs = (globalThis as any).makerjs;
  if (mjs?.models?.ConnectTheDots) {
    return new mjs.models.ConnectTheDots(closed, points);
  }
  const paths: Record<string, any> = {};
  const count = closed ? points.length : Math.max(0, points.length - 1);
  for (let i = 0; i < count; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    if (Math.abs(p1[0] - p2[0]) < 0.001 && Math.abs(p1[1] - p2[1]) < 0.001) continue;
    paths[`line_${i}`] = {
      type: 'line',
      origin: [p1[0], p1[1]],
      end: [p2[0], p2[1]],
      layer: 'CUT',
    };
  }
  return { paths, layer: 'CUT', units: 'mm' };
}

export class BoxMakerEngine {
  static parseCombFingerMode(raw?: string): CombFingerMode {
    const s = String(raw || '').toLowerCase();
    if (s.includes('manual') || s.includes('مخصص')) return 'manual';
    if (s.includes('fine') || s.includes('دقيق') || s.includes('متقارب')) return 'fine';
    if (s.includes('wide') || s.includes('عريض') || s.includes('سريع')) return 'wide';
    return 'auto';
  }

  static parseDimensionMode(raw?: string): BoxDimensionMode {
    const s = String(raw || '').toLowerCase();
    if (s.includes('inner') || s.includes('داخل')) return 'inner';
    return 'outer';
  }

  static parseFitTolerance(raw?: string): BoxFitTolerance {
    const s = String(raw || '').toLowerCase();
    if (s.includes('custom') || s.includes('مخصص') || s.includes('تخصيص')) return 'custom';
    if (s.includes('easy') || s.includes('سهل') || s.includes('loose')) return 'easy';
    if (s.includes('snug') || s.includes('غراء') || s.includes('قياسي')) return 'snug';
    return 'press';
  }

  /**
   * Resolves exact finger-joint clearance, kerf compensation scale, and tab depth allowance
   * into a signed per-edge kerf/clearance shoulder offset and predicted post-cut physical gap.
   */
  static resolveJoineryTolerance(
    kerf: number,
    thickness: number,
    options: BoxGenerationOptions = {}
  ): BoxJoineryToleranceMetrics {
    const baseKerfMm = Number(Math.max(0, Math.min(1.0, Number(kerf ?? 0.15))).toFixed(3));
    const fitTolerance = this.parseFitTolerance(options.fitTolerance);
    const kerfCompensationPercent = Math.round(
      Math.max(0, Math.min(150, Number(options.kerfCompensationPercent ?? 100)))
    );
    const jointClearanceMm = Number(
      Math.max(-0.25, Math.min(0.5, Number(options.jointClearance ?? 0))).toFixed(3)
    );
    const fingerDepthAllowanceMm = Number(
      Math.max(-0.25, Math.min(0.35, Number(options.fingerDepthAllowance ?? 0))).toFixed(3)
    );

    const presetBaseClearance =
      fitTolerance === 'easy' ? 0.18 : fitTolerance === 'snug' ? 0.08 : 0;
    const totalTargetClearanceMm = Number(
      ((fitTolerance === 'custom' ? 0 : presetBaseClearance) + jointClearanceMm).toFixed(3)
    );

    const compScale = kerfCompensationPercent / 100;
    // Signed shoulder offset: positive widens protruding tabs & narrows slots; negative widens clearance gap
    const effectiveKerfOffsetMm = Number(
      (baseKerfMm * compScale - totalTargetClearanceMm * 0.5).toFixed(4)
    );
    const predictedPhysicalGapMm = Number(
      (2 * baseKerfMm - 2 * effectiveKerfOffsetMm).toFixed(3)
    );
    const jointDepthMm = Number(
      Math.max(0.5, Math.min(thickness * 1.45, thickness + fingerDepthAllowanceMm)).toFixed(3)
    );

    const fitCategory: BoxJoineryToleranceMetrics['fitCategory'] =
      predictedPhysicalGapMm <= -0.02
        ? 'interference'
        : predictedPhysicalGapMm <= 0.04
        ? 'press'
        : predictedPhysicalGapMm <= 0.14
        ? 'snug'
        : 'loose';

    return {
      baseKerfMm,
      kerfCompensationPercent,
      fitTolerance,
      jointClearanceMm,
      totalTargetClearanceMm,
      fingerDepthAllowanceMm,
      jointDepthMm,
      effectiveKerfOffsetMm,
      predictedPhysicalGapMm,
      fitCategory,
    };
  }

  /**
   * Computes an odd, structurally safe comb finger count (>= 3) for a given inner edge span
   * and material thickness, automatically balancing finger strength and visual symmetry.
   */
  static computeAutoCombFingerCount(
    innerLengthMm: number,
    thicknessMm: number,
    mode: CombFingerMode = 'auto',
    manualTabWidth = 15
  ): number {
    const safeLen = Math.max(10, innerLengthMm);
    const minFingerW = Math.max(3.6, thicknessMm * 1.45);
    let targetPitch: number;

    if (mode === 'manual') {
      targetPitch = Math.max(minFingerW, Math.min(safeLen / 3, Number(manualTabWidth) || 15));
    } else if (mode === 'fine') {
      targetPitch = Math.max(minFingerW, Math.min(18, thicknessMm * 2.15));
    } else if (mode === 'wide') {
      targetPitch = Math.max(Math.max(10, thicknessMm * 4.5), Math.min(38, safeLen / 3.4));
    } else {
      // Auto optimal comb-finger pitch: scales gracefully with material thickness & edge length
      const thicknessGuided = Math.max(6.5, thicknessMm * 3.35);
      const spanGuided = safeLen / 5.5;
      targetPitch = Math.max(minFingerW, Math.min(28, Math.max(thicknessGuided, Math.min(thicknessMm * 5.2, spanGuided))));
    }

    let count = Math.max(3, Math.round(safeLen / Math.max(1, targetPitch)));
    if (count % 2 === 0) {
      count = safeLen / (count + 1) >= minFingerW ? count + 1 : Math.max(3, count - 1);
    }
    while (count > 3 && safeLen / count < minFingerW) {
      count -= 2;
    }
    return count;
  }

  /**
   * Traces one directed comb-finger edge in clockwise panel space (from start -> end).
   * Outer edge sits along line offset=0; inward recess sits at offset=+t along inward normal.
   * Kerf compensation symmetrically widens every protruding finger by +k/2 per shoulder
   * and narrows every recessed slot by -k/2 per shoulder — including 3-way corner transitions.
   */
  static traceCombSide(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    fingerCount: number,
    profile: CombEdgeProfile,
    kerf: number,
    startCornerInset: number,
    endCornerInset: number,
    startCornerOut: boolean,
    endCornerOut: boolean,
    includeCornerSpans = true,
    extendedFingerConfig?: { indices: Set<number>; extraDepthMm: number }
  ): [number, number][] {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const totalLen = Math.hypot(dx, dy);
    if (totalLen < 1e-4) return [];

    const ux = dx / totalLen;
    const uy = dy / totalLen;
    // Clockwise polygon in SVG Y-down space: inward normal points to the RIGHT of travel (-uy, ux)
    const inX = -uy;
    const inY = ux;

    const ptAt = (s: number, depthIn: number): [number, number] => [
      x1 + ux * s + inX * depthIn,
      y1 + uy * s + inY * depthIn,
    ];

    const pts: [number, number][] = [];
    const pushPt = (p: [number, number]) => {
      if (pts.length > 0) {
        const prev = pts[pts.length - 1];
        if (Math.abs(prev[0] - p[0]) < 1e-4 && Math.abs(prev[1] - p[1]) < 1e-4) return;
      }
      pts.push(p);
    };

    const sStart = startCornerInset;
    const sEnd = totalLen - endCornerInset;
    const innerLen = sEnd - sStart;

    if (profile === 'flat_outer' || innerLen <= 1e-3) {
      pushPt(ptAt(includeCornerSpans ? 0 : sStart, 0));
      pushPt(ptAt(includeCornerSpans ? totalLen : sEnd, 0));
      return pts;
    }

    const n = Math.max(3, fingerCount % 2 === 0 ? fingerCount + 1 : fingerCount);
    const step = innerLen / n;
    const maxSafeHk = Math.min(step * 0.24, Math.abs(thickness) * 0.45);
    const hk = Math.max(-maxSafeHk, Math.min(maxSafeHk, kerf * 0.5));
    const isSegOut = (idx: number) => (profile === 'male_odd' ? idx % 2 === 1 : idx % 2 === 0);
    const getSegDepth = (idx: number) => {
      if (!isSegOut(idx)) return thickness;
      if (
        extendedFingerConfig &&
        extendedFingerConfig.extraDepthMm > 0.05 &&
        extendedFingerConfig.indices.has(idx)
      ) {
        return -extendedFingerConfig.extraDepthMm;
      }
      return 0;
    };

    const startDepth = startCornerOut ? 0 : thickness;
    if (includeCornerSpans && startCornerInset > 1e-4) {
      pushPt(ptAt(0, startDepth));
    }

    for (let i = 0; i < n; i++) {
      const segOut = isSegOut(i);
      const segDepth = getSegDepth(i);

      if (i === 0) {
        if (includeCornerSpans && startCornerInset > 1e-4) {
          if (Math.abs(startDepth - segDepth) > 1e-4) {
            const shoulderS = sStart + (startCornerOut ? hk : -hk);
            pushPt(ptAt(shoulderS, startDepth));
            pushPt(ptAt(shoulderS, segDepth));
          } else {
            pushPt(ptAt(sStart, segDepth));
          }
        } else {
          pushPt(ptAt(sStart, segDepth));
        }
      } else {
        const prevOut = isSegOut(i - 1);
        const prevDepth = getSegDepth(i - 1);
        if (Math.abs(prevDepth - segDepth) > 1e-4) {
          // Stepping OUT (slot -> tab) shifts earlier by -hk; stepping IN (tab -> slot) shifts later by +hk
          const shoulderS = sStart + i * step + (segOut ? -hk : hk);
          pushPt(ptAt(shoulderS, prevDepth));
          pushPt(ptAt(shoulderS, segDepth));
        }
      }
    }

    const lastOut = isSegOut(n - 1);
    const lastDepth = getSegDepth(n - 1);
    const endDepth = endCornerOut ? 0 : thickness;
    if (includeCornerSpans && endCornerInset > 1e-4) {
      if (Math.abs(lastDepth - endDepth) > 1e-4) {
        const shoulderS = sEnd + (lastOut ? hk : -hk);
        pushPt(ptAt(shoulderS, lastDepth));
        pushPt(ptAt(shoulderS, endDepth));
      } else {
        pushPt(ptAt(sEnd, endDepth));
      }
      pushPt(ptAt(totalLen, endDepth));
    } else {
      pushPt(ptAt(sEnd, lastDepth));
    }

    return pts;
  }

  /**
   * Builds a single mathematically airtight comb-finger panel in SVG Y-down coordinates
   * with exact 3-way 3D corner ownership so all 6 faces interlock with zero collision and zero corner gaps.
   */
  static buildCombPanel(
    role: 'bottom_top' | 'front_back' | 'left_right',
    outerW: number,
    outerH: number,
    t: number,
    tabsX: number,
    tabsY: number,
    kerf = 0.15,
    ox = 0,
    oy = 0,
    isTopFlat = false,
    jointDepthOverride?: number,
    verticalExtConfig?: {
      rightIndices: Set<number>;
      leftIndices: Set<number>;
      extraDepthMm: number;
    }
  ): { models: { outline: any }; model: any; points: [number, number][] } {
    const allPoints: [number, number][] = [];
    const jd = jointDepthOverride !== undefined ? Math.max(0.5, jointDepthOverride) : t;
    const appendSide = (sidePts: [number, number][]) => {
      for (const p of sidePts) {
        if (allPoints.length > 0) {
          const prev = allPoints[allPoints.length - 1];
          if (Math.abs(prev[0] - p[0]) < 1e-3 && Math.abs(prev[1] - p[1]) < 1e-3) continue;
        }
        allPoints.push([Number(p[0].toFixed(3)), Number(p[1].toFixed(3))]);
      }
    };

    if (role === 'bottom_top') {
      // Yields all 4 corner cubes: use max(t, jd) so positive fingerDepthAllowance never crosses adjacent slot bottoms at corners
      const btInset = Math.max(t, jd);
      appendSide(this.traceCombSide(ox, oy, ox + outerW, oy, jd, tabsX, 'male_odd', kerf, btInset, btInset, false, false, false));
      appendSide(this.traceCombSide(ox + outerW, oy, ox + outerW, oy + outerH, jd, tabsY, 'male_odd', kerf, btInset, btInset, false, false, false));
      appendSide(this.traceCombSide(ox + outerW, oy + outerH, ox, oy + outerH, jd, tabsX, 'male_odd', kerf, btInset, btInset, false, false, false));
      appendSide(this.traceCombSide(ox, oy + outerH, ox, oy, jd, tabsY, 'male_odd', kerf, btInset, btInset, false, false, false));
    } else if (role === 'front_back') {
      // Owns all 4 corner cubes: top/bottom have female_even (flush corners), left/right have male_odd with outward corner tabs
      const topProfile: CombEdgeProfile = isTopFlat ? 'flat_outer' : 'female_even';
      appendSide(this.traceCombSide(ox, oy, ox + outerW, oy, jd, tabsX, topProfile, kerf, t, t, true, true, true));
      appendSide(this.traceCombSide(ox + outerW, oy, ox + outerW, oy + outerH, jd, tabsY, 'male_odd', kerf, t, t, true, true, true));
      appendSide(this.traceCombSide(ox + outerW, oy + outerH, ox, oy + outerH, jd, tabsX, 'female_even', kerf, t, t, true, true, true));
      appendSide(this.traceCombSide(ox, oy + outerH, ox, oy, jd, tabsY, 'male_odd', kerf, t, t, true, true, true));
    } else {
      // LEFT / RIGHT: yields X corner cubes to FRONT/BACK (tucked at x=t and x=W-t), owns female_even comb teeth on all 4 inner spans
      const topProfile: CombEdgeProfile = isTopFlat ? 'flat_outer' : 'female_even';
      const rightExt =
        verticalExtConfig && verticalExtConfig.extraDepthMm > 0.05
          ? { indices: verticalExtConfig.rightIndices, extraDepthMm: verticalExtConfig.extraDepthMm }
          : undefined;
      const leftExt =
        verticalExtConfig && verticalExtConfig.extraDepthMm > 0.05
          ? { indices: verticalExtConfig.leftIndices, extraDepthMm: verticalExtConfig.extraDepthMm }
          : undefined;
      appendSide(this.traceCombSide(ox, oy, ox + outerW, oy, jd, tabsX, topProfile, kerf, t, t, false, false, false));
      appendSide(this.traceCombSide(ox + outerW, oy, ox + outerW, oy + outerH, jd, tabsY, 'female_even', kerf, t, t, false, false, true, rightExt));
      appendSide(this.traceCombSide(ox + outerW, oy + outerH, ox, oy + outerH, jd, tabsX, 'female_even', kerf, t, t, false, false, false));
      appendSide(this.traceCombSide(ox, oy + outerH, ox, oy, jd, tabsY, 'female_even', kerf, t, t, false, false, true, leftExt));
    }

    const finalPts = this.cleanPolygonPoints(allPoints);
    const outline = createConnectTheDotsModel(true, finalPts);
    return {
      models: { outline },
      model: outline,
      points: finalPts,
    };
  }

  /**
   * Cleans a closed polygon polyline: deduplicates adjacent points, strips closing duplicate,
   * and removes redundant collinear mid-vertices for crisp laser-ready polylines.
   */
  static cleanPolygonPoints(rawPoints: [number, number][]): [number, number][] {
    const cleaned: [number, number][] = [];
    for (let i = 0; i < rawPoints.length; i++) {
      const p: [number, number] = [Number(rawPoints[i][0].toFixed(3)), Number(rawPoints[i][1].toFixed(3))];
      if (cleaned.length > 0) {
        const prev = cleaned[cleaned.length - 1];
        if (Math.abs(prev[0] - p[0]) < 1e-3 && Math.abs(prev[1] - p[1]) < 1e-3) continue;
      }
      cleaned.push(p);
    }
    if (cleaned.length > 2) {
      const first = cleaned[0];
      const last = cleaned[cleaned.length - 1];
      if (Math.abs(first[0] - last[0]) < 1e-3 && Math.abs(first[1] - last[1]) < 1e-3) {
        cleaned.pop();
      }
    }

    const simplified: [number, number][] = [];
    const m = cleaned.length;
    for (let i = 0; i < m; i++) {
      const prev = cleaned[(i - 1 + m) % m];
      const curr = cleaned[i];
      const next = cleaned[(i + 1) % m];
      const cross = (curr[0] - prev[0]) * (next[1] - curr[1]) - (curr[1] - prev[1]) * (next[0] - curr[0]);
      const dot = (curr[0] - prev[0]) * (next[0] - curr[0]) + (curr[1] - prev[1]) * (next[1] - curr[1]);
      if (Math.abs(cross) < 1e-4 && dot > 0) continue;
      simplified.push(curr);
    }

    return simplified.length >= 4 ? simplified : cleaned;
  }

  /**
   * Mirrors a closed polygon horizontally inside [ox, ox + width] while preserving clockwise winding.
   */
  static mirrorPolygonX(points: [number, number][], ox: number, width: number): [number, number][] {
    const mirrored = points.map(([x, y]): [number, number] => [
      Number((ox + width - (x - ox)).toFixed(3)),
      Number(y.toFixed(3)),
    ]);
    return mirrored.reverse();
  }

  /**
   * Builds an arbitrary 4-edge rectangular comb-finger panel with independent per-edge profiles,
   * corner ownership, and finger counts (ideal for asymmetric/open-top/stepped box corners).
   */
  static buildCustomCombPanel(
    outerW: number,
    outerH: number,
    t: number,
    edges: {
      top: { profile: CombEdgeProfile; fingers: number; startOut: boolean; endOut: boolean; includeCorners?: boolean };
      right: { profile: CombEdgeProfile; fingers: number; startOut: boolean; endOut: boolean; includeCorners?: boolean };
      bottom: { profile: CombEdgeProfile; fingers: number; startOut: boolean; endOut: boolean; includeCorners?: boolean };
      left: { profile: CombEdgeProfile; fingers: number; startOut: boolean; endOut: boolean; includeCorners?: boolean };
    },
    kerf = 0.15,
    ox = 0,
    oy = 0
  ): [number, number][] {
    const raw: [number, number][] = [
      ...this.traceCombSide(ox, oy, ox + outerW, oy, t, edges.top.fingers, edges.top.profile, kerf, t, t, edges.top.startOut, edges.top.endOut, edges.top.includeCorners ?? true),
      ...this.traceCombSide(ox + outerW, oy, ox + outerW, oy + outerH, t, edges.right.fingers, edges.right.profile, kerf, t, t, edges.right.startOut, edges.right.endOut, edges.right.includeCorners ?? true),
      ...this.traceCombSide(ox + outerW, oy + outerH, ox, oy + outerH, t, edges.bottom.fingers, edges.bottom.profile, kerf, t, t, edges.bottom.startOut, edges.bottom.endOut, edges.bottom.includeCorners ?? true),
      ...this.traceCombSide(ox, oy + outerH, ox, oy, t, edges.left.fingers, edges.left.profile, kerf, t, t, edges.left.startOut, edges.left.endOut, edges.left.includeCorners ?? true),
    ];
    return this.cleanPolygonPoints(raw);
  }

  /**
   * Backward-compatible legacy helper: generates a single tabbed edge array.
   */
  static getEdgePoints(
    length: number,
    thickness: number,
    tabCount: number,
    isMale: boolean,
    kerf = 0.1
  ): [number, number][] {
    const n = Math.max(3, tabCount % 2 === 0 ? tabCount + 1 : tabCount);
    const step = length / n;
    const hk = Math.max(0, Math.min(kerf * 0.5, step * 0.22));
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const isOut = isMale ? i % 2 === 1 : i % 2 === 0;
      const depth = isOut ? thickness : 0;
      const sStart = i === 0 ? 0 : i * step + (isOut ? -hk : hk);
      const sEnd = i === n - 1 ? length : (i + 1) * step + (isOut ? hk : -hk);
      if (i === 0) {
        pts.push([0, depth]);
      } else {
        const prevDepth = !isOut ? thickness : 0;
        pts.push([sStart, prevDepth]);
        pts.push([sStart, depth]);
      }
      pts.push([sEnd, depth]);
    }
    return pts;
  }

  /**
   * Backward-compatible panel builder delegating to exact comb-finger corner geometry.
   */
  static buildPanel(
    w: number,
    h: number,
    t: number,
    tabsX: number,
    tabsY: number,
    edgesMale: [EdgeJointMode, EdgeJointMode, EdgeJointMode, EdgeJointMode] | boolean[],
    kerf = 0.15,
    ox = 0,
    oy = 0
  ): { models: { outline: any }; model: any; points: [number, number][] } {
    const isTopFlat = edgesMale[0] === 'flat';
    const e0 = edgesMale[0] === true || edgesMale[0] === 'male';
    const e1 = edgesMale[1] === true || edgesMale[1] === 'male';
    const e2 = edgesMale[2] === true || edgesMale[2] === 'male';
    const e3 = edgesMale[3] === true || edgesMale[3] === 'male';
    const role: 'bottom_top' | 'front_back' | 'left_right' =
      e0 && e1 && e2 && e3 ? 'bottom_top' : e1 || e3 ? 'front_back' : 'left_right';
    return this.buildCombPanel(role, w, h, t, tabsX, tabsY, kerf, ox, oy, isTopFlat);
  }

  /**
   * Generates all 5 or 6 interlocking comb-finger box panels in local or laid-out coordinates.
   */
  static buildBoxPanels(
    width: number,
    depth: number,
    height: number,
    thickness: number,
    tabWidth: number,
    kerf: number,
    isClosed: boolean,
    options: BoxGenerationOptions = {}
  ): {
    panels: BuiltBoxPanel[];
    outerW: number;
    outerD: number;
    outerH: number;
    thickness: number;
    effectiveKerf: number;
    joineryTolerance: BoxJoineryToleranceMetrics;
    tabsW: number;
    tabsD: number;
    tabsH: number;
    gap: number;
    pegLockPlan: SideWallPegLockPlan;
    hingePlan: BoxHingePlan;
  } {
    const dimMode = this.parseDimensionMode(options.dimensionMode);
    const fingerMode = this.parseCombFingerMode(options.fingerMode);

    const rawW = Math.max(20, Number(width) || 150);
    const rawD = Math.max(20, Number(depth) || 100);
    const rawH = Math.max(20, Number(height) || 80);
    const rawT = Math.max(1, Number(thickness) || 3);

    const outerW = dimMode === 'inner' ? rawW + rawT * 2 : rawW;
    const outerD = dimMode === 'inner' ? rawD + rawT * 2 : rawD;
    const outerH = dimMode === 'inner' ? rawH + (isClosed ? rawT * 2 : rawT) : rawH;
    const minDim = Math.min(outerW, outerD, outerH);
    const t = Math.max(1, Math.min(minDim * 0.2, rawT));

    const joineryTolerance = this.resolveJoineryTolerance(kerf, t, options);
    const effectiveKerf = joineryTolerance.effectiveKerfOffsetMm;
    const jointDepth = joineryTolerance.jointDepthMm;

    const hingePlan = buildBoxHingePlan(
      outerW,
      outerD,
      outerH,
      t,
      effectiveKerf,
      isClosed,
      options
    );
    const wallH = hingePlan.enabled ? hingePlan.wallHeightMm : outerH;
    const topWallsFlat = !isClosed || hingePlan.enabled;

    const innerW = Math.max(10, outerW - 2 * t);
    const innerD = Math.max(10, outerD - 2 * t);
    const innerH = Math.max(10, wallH - 2 * t);

    const tabsW = this.computeAutoCombFingerCount(innerW, t, fingerMode, tabWidth);
    const tabsD = this.computeAutoCombFingerCount(innerD, t, fingerMode, tabWidth);
    const tabsH = this.computeAutoCombFingerCount(innerH, t, fingerMode, tabWidth);

    const pegLockPlan = buildSideWallPegLockPlan(
      outerW,
      outerD,
      wallH,
      t,
      tabsH,
      effectiveKerf,
      options
    );
    const pegExtConfig = pegLockPlan.enabled
      ? {
          rightIndices: new Set(pegLockPlan.lockedTabIndices),
          leftIndices: new Set(pegLockPlan.lockedLeftEdgeIndices),
          extraDepthMm: pegLockPlan.extraExtensionMm,
        }
      : undefined;

    const gap = Math.max(8, t * 2 + 6);
    const panels: BuiltBoxPanel[] = [];

    // Column 1: BOTTOM & optional TOP (W x D)
    panels.push({
      label: 'BOTTOM',
      w: outerW,
      h: outerD,
      ox: gap,
      oy: gap,
      tabsX: tabsW,
      tabsY: tabsD,
      pts: this.buildCombPanel('bottom_top', outerW, outerD, t, tabsW, tabsD, effectiveKerf, gap, gap, false, jointDepth).points,
    });

    if (isClosed) {
      const topPts = hingePlan.enabled
        ? buildHingedLidOutline(outerW, outerD, t, hingePlan.lidThumbNotchEnabled, gap, outerD + gap * 2)
        : this.buildCombPanel('bottom_top', outerW, outerD, t, tabsW, tabsD, effectiveKerf, gap, outerD + gap * 2, false, jointDepth).points;
      panels.push({
        label: 'TOP',
        w: outerW,
        h: outerD,
        ox: gap,
        oy: outerD + gap * 2,
        tabsX: hingePlan.enabled ? 0 : tabsW,
        tabsY: hingePlan.enabled ? 0 : tabsD,
        pts: topPts,
      });
    }

    // Column 2: FRONT & BACK (W x wallH)
    const col2X = outerW + gap * 2;
    panels.push({
      label: 'FRONT',
      w: outerW,
      h: wallH,
      ox: col2X,
      oy: gap,
      tabsX: tabsW,
      tabsY: tabsH,
      pts: this.buildCombPanel('front_back', outerW, wallH, t, tabsW, tabsH, effectiveKerf, col2X, gap, topWallsFlat, jointDepth).points,
    });

    panels.push({
      label: 'BACK',
      w: outerW,
      h: wallH,
      ox: col2X,
      oy: wallH + gap * 2,
      tabsX: tabsW,
      tabsY: tabsH,
      pts: this.buildCombPanel('front_back', outerW, wallH, t, tabsW, tabsH, effectiveKerf, col2X, wallH + gap * 2, topWallsFlat, jointDepth).points,
    });

    // Column 3: LEFT & RIGHT (D x wallH) — offset right by extraExtensionMm when peg locks extend vertical tenons
    const col3X = outerW * 2 + gap * 3 + (pegLockPlan.enabled ? pegLockPlan.extraExtensionMm : 0);
    panels.push({
      label: 'LEFT',
      w: outerD,
      h: wallH,
      ox: col3X,
      oy: gap,
      tabsX: tabsD,
      tabsY: tabsH,
      pts: this.buildCombPanel('left_right', outerD, wallH, t, tabsD, tabsH, effectiveKerf, col3X, gap, topWallsFlat, jointDepth, pegExtConfig).points,
    });

    panels.push({
      label: 'RIGHT',
      w: outerD,
      h: wallH,
      ox: col3X,
      oy: wallH + gap * 2,
      tabsX: tabsD,
      tabsY: tabsH,
      pts: this.buildCombPanel('left_right', outerD, wallH, t, tabsD, tabsH, effectiveKerf, col3X, wallH + gap * 2, topWallsFlat, jointDepth, pegExtConfig).points,
    });

    return {
      panels,
      outerW,
      outerD,
      outerH,
      thickness: t,
      effectiveKerf,
      joineryTolerance,
      tabsW,
      tabsD,
      tabsH,
      gap,
      pegLockPlan,
      hingePlan,
    };
  }

  static generateClosedBox(
    width: number,
    depth: number,
    height: number,
    thickness = 3,
    tabWidth = 15,
    kerf = 0.15
  ): { models: Record<string, any>; svg: string } {
    const built = this.buildBoxPanels(width, depth, height, thickness, tabWidth, kerf, true, { fingerMode: 'auto' });
    const models: Record<string, any> = {};
    for (const p of built.panels) {
      models[p.label.toLowerCase()] = {
        models: { outline: createConnectTheDotsModel(true, p.pts) },
        model: createConnectTheDotsModel(true, p.pts),
        points: p.pts,
      };
    }
    return {
      models,
      svg: this.generateBox(width, depth, height, thickness, tabWidth, kerf, true).svg,
    };
  }

  static generateOpenBox(
    width: number,
    depth: number,
    height: number,
    thickness: number,
    tabWidth: number,
    kerf = 0.15
  ): string {
    return this.generateBox(width, depth, height, thickness, tabWidth, kerf, false).svg;
  }

  static generateBox(
    width: number,
    depth: number,
    height: number,
    thickness: number,
    tabWidth: number,
    kerf: number,
    isClosed: boolean,
    options: BoxGenerationOptions = {}
  ): EngineOutput {
    const built = this.buildBoxPanels(width, depth, height, thickness, tabWidth, kerf, isClosed, options);
    const { panels: panelsData, outerW: w, outerD: d, outerH: h, gap, pegLockPlan, hingePlan } = built;

    const wallH = hingePlan.enabled ? hingePlan.wallHeightMm : h;
    const skipStandaloneTop = hingePlan.enabled && hingePlan.type === 'living_hinge' && Boolean(hingePlan.livingHingeWrapPart);
    const pegExtraW = pegLockPlan.enabled ? pegLockPlan.extraExtensionMm * 2 : 0;
    const totalW = w * 2 + d + gap * 4 + pegExtraW;
    const col1H = isClosed && !skipStandaloneTop ? d * 2 : d;
    const totalH = Math.max(col1H, wallH * 2) + gap * 3;

    let svgPaths = '';
    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [];
    let exactCutLengthMm = 0;
    let emittedPanels = 0;

    panelsData.forEach((p) => {
      if (skipStandaloneTop && p.label === 'TOP') return;
      emittedPanels++;
      const pathStr =
        p.pts
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(3)} ${pt[1].toFixed(3)}`)
          .join(' ') + ' Z';
      for (let i = 0; i < p.pts.length; i++) {
        const a = p.pts[i];
        const b = p.pts[(i + 1) % p.pts.length];
        exactCutLengthMm += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      const fontSize = Math.max(4.5, Math.min(12, Math.min(p.w, p.h) * 0.11));
      const subLabel =
        p.label === 'TOP' && hingePlan.enabled
          ? `${Math.round(p.w)}×${Math.round(p.h)}mm • HINGED LID`
          : `${Math.round(p.w)}×${Math.round(p.h)}mm • ${p.tabsX}×${p.tabsY}T`;
      svgPaths += `<path class="cut" d="${pathStr}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" data-panel-role="${p.label}" />\n`;
      const safeLabelAttr = String(p.label).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const safeSubLabel = String(subLabel).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      svgPaths += `<text class="score" x="${(p.ox + p.w / 2).toFixed(1)}" y="${(p.oy + p.h / 2).toFixed(1)}" fill="#3b82f6" font-size="${fontSize.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE" data-text-label="${safeLabelAttr}">${safeLabelAttr}</text>\n`;
      svgPaths += `<text class="score" x="${(p.ox + p.w / 2).toFixed(1)}" y="${(p.oy + p.h / 2 + fontSize * 1.15).toFixed(1)}" fill="#3b82f6" font-size="${(fontSize * 0.58).toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${safeSubLabel}</text>\n`;
      dxfPaths.push({ layer: 'CUT', points: p.pts, closed: true });
    });

    const details = buildFingerJointBoxDetails(
      panelsData,
      w,
      d,
      wallH,
      built.thickness,
      built.effectiveKerf,
      gap,
      isClosed && !skipStandaloneTop,
      { ...options, __pegLockPlan: pegLockPlan, __hingePlan: hingePlan, __maxRowWidthMm: totalW }
    );
    svgPaths += details.svgDetails;
    for (const dp of details.dxfDetails) {
      dxfPaths.push(dp);
    }
    exactCutLengthMm += details.extraCutLengthMm;
    const finalW = Math.max(totalW, details.extraWidthMm || 0);
    const finalH = totalH + details.extraHeightMm;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${finalW} ${finalH}" width="${finalW}mm" height="${finalH}mm">
      ${svgPaths}
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(finalW),
      heightMm: Math.round(finalH),
      partsCount: emittedPanels + details.extraPartsCount,
      cutPathLengthMm: Math.round(exactCutLengthMm),
    };
  }
}

// 3. AxisLab_PartUnfolder_EN (Automatic Comb-Finger Unfolding + Guillotine Bin Packing Nesting)
export class PartUnfolderEngine {
  static unfoldAndNest(
    width: number,
    depth: number,
    height: number,
    boardWidth: number,
    boardHeight: number,
    margin: number,
    thickness = 3,
    kerf = 0.15,
    fingerMode: CombFingerMode | string = 'auto',
    enableCombJoints = true,
    toleranceOptions: Pick<BoxGenerationOptions, 'fitTolerance' | 'jointClearance' | 'kerfCompensationPercent' | 'fingerDepthAllowance'> = {}
  ): EngineOutput {
    const w = Math.max(25, Number(width) || 120);
    const d = Math.max(25, Number(depth) || 90);
    const h = Math.max(25, Number(height) || 70);
    const t = Math.max(1, Math.min(Math.min(w, d, h) * 0.2, Number(thickness) || 3));
    const k = Math.max(0, Math.min(0.6, Number(kerf) || 0.15));
    const bw = Math.max(w + d + 20, Number(boardWidth) || 500);
    const bh = Math.max(d + h + 20, Number(boardHeight) || 350);
    const m = Math.max(2, Math.min(25, Number(margin) || 4));

    const built = BoxMakerEngine.buildBoxPanels(w, d, h, t, 14, k, true, {
      fingerMode,
      ...toleranceOptions,
    });
    // Normalize each comb-jointed panel to local origin (0, 0) for bin packing
    const rawParts = built.panels
      .map((p) => {
        const localPts: [number, number][] = enableCombJoints
          ? p.pts.map(([x, y]) => [Number((x - p.ox).toFixed(3)), Number((y - p.oy).toFixed(3))])
          : [
              [0, 0],
              [p.w, 0],
              [p.w, p.h],
              [0, p.h],
            ];
        return {
          id: p.label,
          w: p.w,
          h: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
          localPts,
        };
      })
      .sort((a, b) => b.w * b.h - a.w * a.h);

    const freeRects = [{ x: m, y: m, w: Math.max(10, bw - m * 2), h: Math.max(10, bh - m * 2) }];
    let svgContent = `<rect x="0" y="0" width="${bw}" height="${bh}" fill="none" stroke="#22c55e" stroke-width="0.35" vector-effect="non-scaling-stroke" stroke-dasharray="5,3" data-layer="GUIDE" />\n`;
    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
      {
        layer: 'GUIDE',
        points: [
          [0, 0],
          [bw, 0],
          [bw, bh],
          [0, bh],
        ],
        closed: true,
      },
    ];

    let placedCount = 0;
    let overflowCursorX = m;
    let maxExtentY = bh;
    let totalCutLen = 0;

    const placePolygon = (
      part: (typeof rawParts)[number],
      px: number,
      py: number,
      rotated: boolean,
      isOverflow = false
    ) => {
      const pw = rotated ? part.h : part.w;
      const ph = rotated ? part.w : part.h;
      const worldPts: [number, number][] = part.localPts.map(([lx, ly]) =>
        rotated ? [Number((px + (part.h - ly)).toFixed(3)), Number((py + lx).toFixed(3))] : [Number((px + lx).toFixed(3)), Number((py + ly).toFixed(3))]
      );
      for (let idx = 0; idx < worldPts.length; idx++) {
        const a = worldPts[idx];
        const b = worldPts[(idx + 1) % worldPts.length];
        totalCutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      const pathD =
        worldPts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(3)} ${pt[1].toFixed(3)}`).join(' ') + ' Z';
      const fontSize = Math.max(4.5, Math.min(11, Math.min(pw, ph) * 0.13));
      const dashAttr = isOverflow ? ' stroke-dasharray="3,2"' : '';
      svgContent += `<g>
        <path d="${pathD}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke"${dashAttr} data-layer="CUT" />
        <text x="${(px + pw / 2).toFixed(1)}" y="${(py + ph / 2).toFixed(1)}" fill="#3b82f6" font-size="${fontSize.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE" data-text-label="${String(part.id).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}">${String(part.id).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')} (${Math.round(part.w)}×${Math.round(part.h)})</text>
      </g>\n`;
      dxfPaths.push({ layer: 'CUT', points: worldPts, closed: true });
    };

    rawParts.forEach((part) => {
      let wasPlaced = false;
      for (let i = 0; i < freeRects.length; i++) {
        const free = freeRects[i];
        const fitsNormal = part.w <= free.w && part.h <= free.h;
        const fitsRotated = part.h <= free.w && part.w <= free.h;

        if (fitsNormal || fitsRotated) {
          const rotated = !fitsNormal && fitsRotated;
          const pw = rotated ? part.h : part.w;
          const ph = rotated ? part.w : part.h;
          placePolygon(part, free.x, free.y, rotated, false);

          const splitRight = { x: free.x + pw + m, y: free.y, w: free.w - pw - m, h: ph };
          const splitBottom = { x: free.x, y: free.y + ph + m, w: free.w, h: free.h - ph - m };
          freeRects.splice(i, 1);
          if (splitRight.w > 0 && splitRight.h > 0) freeRects.push(splitRight);
          if (splitBottom.w > 0 && splitBottom.h > 0) freeRects.push(splitBottom);
          placedCount++;
          wasPlaced = true;
          break;
        }
      }

      if (!wasPlaced) {
        const py = bh + m * 2;
        const px = overflowCursorX;
        overflowCursorX += part.w + m;
        maxExtentY = Math.max(maxExtentY, py + part.h + m);
        placePolygon(part, px, py, false, true);
      }
    });

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 ${Math.max(bw, overflowCursorX) + 10} ${maxExtentY + 10}" width="${bw}mm" height="${maxExtentY}mm">${svgContent}</svg>`;
    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: bw,
      heightMm: maxExtentY,
      partsCount: placedCount,
      cutPathLengthMm: Math.round(totalCutLen),
    };
  }
}

// 4. AxisLab_2DPartsEngine (T-Slot & Cross Halving Joints)
export class Joinery2DEngine {
  static generateTSlotPart(
    partWidth: number,
    partHeight: number,
    thickness: number,
    boltDiameter: number,
    nutWidth: number,
    kerf: number
  ): EngineOutput {
    const w = Number(partWidth) || 120;
    const h = Number(partHeight) || 80;
    const t = Math.max(1, Math.min(10, Number(thickness) || 3));
    const k = Number(kerf) || 0.15;
    const bd = Math.max(1.5, (Number(boltDiameter) || 3) - k);
    const nw = Math.max(3, (Number(nutWidth) || 5.5) - k);
    const nt = Math.max(1.5, 2.4 - k);

    const cx = w / 2;
    const boltDepth = t * 3.2;
    const nutY = t * 1.4;

    // Outer boundary with bottom T-Slot cutout
    const tSlotPath = `
      M 0 0
      L ${cx - bd / 2} 0
      L ${cx - bd / 2} ${nutY}
      L ${cx - nw / 2} ${nutY}
      L ${cx - nw / 2} ${nutY + nt}
      L ${cx - bd / 2} ${nutY + nt}
      L ${cx - bd / 2} ${boltDepth}
      L ${cx + bd / 2} ${boltDepth}
      L ${cx + bd / 2} ${nutY + nt}
      L ${cx + nw / 2} ${nutY + nt}
      L ${cx + nw / 2} ${nutY}
      L ${cx + bd / 2} ${nutY}
      L ${cx + bd / 2} 0
      L ${w} 0
      L ${w} ${h}
      L 0 ${h}
      Z
    `;

    // Mating plate with bolt hole and tenons
    const mateY = h + 15;
    const mateH = h * 0.65;
    const slotW = t - k;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${w + 20} ${mateY + mateH + 20}" width="${w + 20}mm" height="${mateY + mateH + 20}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${tSlotPath}" stroke="#ef4444" data-layer="CUT" />
        <text x="${cx}" y="${h * 0.65}" fill="#3b82f6" font-size="7" font-family="monospace" text-anchor="middle" data-layer="SCORE">T-SLOT PLATE (t=${t}mm, kerf=${k}mm)</text>
        
        <rect x="0" y="${mateY}" width="${w}" height="${mateH}" stroke="#ef4444" data-layer="CUT" />
        <circle cx="${cx}" cy="${mateY + mateH / 2}" r="${bd / 2}" stroke="#ef4444" data-layer="CUT" />
        <rect x="${w * 0.2 - slotW / 2}" y="${mateY + mateH / 2 - t}" width="${w * 0.15}" height="${slotW}" stroke="#ef4444" data-layer="CUT" />
        <rect x="${w * 0.65 - slotW / 2}" y="${mateY + mateH / 2 - t}" width="${w * 0.15}" height="${slotW}" stroke="#ef4444" data-layer="CUT" />
        <text x="${cx}" y="${mateY + mateH - 8}" fill="#3b82f6" font-size="6.5" font-family="monospace" text-anchor="middle" data-layer="SCORE">MATING MORTISE PLATE</text>
      </g>
    </svg>`;

    const tSlotPts: [number, number][] = [
      [0, 0],
      [cx - bd / 2, 0],
      [cx - bd / 2, nutY],
      [cx - nw / 2, nutY],
      [cx - nw / 2, nutY + nt],
      [cx - bd / 2, nutY + nt],
      [cx - bd / 2, boltDepth],
      [cx + bd / 2, boltDepth],
      [cx + bd / 2, nutY + nt],
      [cx + nw / 2, nutY + nt],
      [cx + nw / 2, nutY],
      [cx + bd / 2, nutY],
      [cx + bd / 2, 0],
      [w, 0],
      [w, h],
      [0, h],
    ];
    const boltHolePts: [number, number][] = Array.from({ length: 36 }, (_, idx) => {
      const a = (idx / 36) * Math.PI * 2;
      return [cx + (bd / 2) * Math.cos(a), mateY + mateH / 2 + (bd / 2) * Math.sin(a)] as [number, number];
    });
    const slot1X = w * 0.2 - slotW / 2;
    const slot2X = w * 0.65 - slotW / 2;
    const slotTopY = mateY + mateH / 2 - t;
    const slotLen = w * 0.15;

    return {
      svg,
      dxf: convertPathsToDXF([
        { layer: 'CUT', points: tSlotPts, closed: true },
        {
          layer: 'CUT',
          points: [
            [0, mateY],
            [w, mateY],
            [w, mateY + mateH],
            [0, mateY + mateH],
          ],
          closed: true,
        },
        { layer: 'CUT', points: boltHolePts, closed: true },
        {
          layer: 'CUT',
          points: [
            [slot1X, slotTopY],
            [slot1X + slotLen, slotTopY],
            [slot1X + slotLen, slotTopY + slotW],
            [slot1X, slotTopY + slotW],
          ],
          closed: true,
        },
        {
          layer: 'CUT',
          points: [
            [slot2X, slotTopY],
            [slot2X + slotLen, slotTopY],
            [slot2X + slotLen, slotTopY + slotW],
            [slot2X, slotTopY + slotW],
          ],
          closed: true,
        },
      ]),
      widthMm: w,
      heightMm: Math.round(mateY + mateH),
      partsCount: 2,
      cutPathLengthMm: Math.round((w + h) * 4 + Math.PI * bd + slotLen * 4),
    };
  }
}

// 5. AxisLab_TemplateEngine_Full & AxisLab_SmartStandEngine
export class ArchAndStandEngine {
  static getArchPath(shapeType: string, w: number, h: number): string {
    const midX = w / 2;
    switch (shapeType) {
      case 'archDome': {
        const r = w / 2;
        return `M 0 ${h} L 0 ${r} A ${r} ${r} 0 0 1 ${w} ${r} L ${w} ${h} Z`;
      }
      case 'archMosque': {
        const cY = h * 0.4;
        return `M 0 ${h} L 0 ${cY} C 0 ${cY * 0.5}, ${midX * 0.5} ${h * 0.1}, ${midX} 0 C ${w - midX * 0.5} ${h * 0.1}, ${w} ${cY * 0.5}, ${w} ${cY} L ${w} ${h} Z`;
      }
      case 'archOgee': {
        const h1 = h * 0.55;
        return `M 0 ${h} L 0 ${h1} C 0 ${h * 0.2}, ${midX * 0.8} ${h * 0.28}, ${midX} 0 C ${w - midX * 0.8} ${h * 0.28}, ${w} ${h * 0.2}, ${w} ${h1} L ${w} ${h} Z`;
      }
      case 'archOnion':
        return `M 0 ${h} L 0 ${h * 0.42} C ${-w * 0.08} ${h * 0.2}, ${w * 0.2} ${h * 0.05}, ${midX} 0 C ${w * 0.8} ${h * 0.05}, ${w * 1.08} ${h * 0.2}, ${w} ${h * 0.42} L ${w} ${h} Z`;
      case 'archTrefoil': {
        const r1 = w * 0.22;
        const r2 = w * 0.26;
        return `M 0 ${h} L 0 ${h * 0.48} A ${r1} ${r1} 0 0 1 ${w * 0.25} ${h * 0.28} A ${r2} ${r2} 0 0 1 ${w * 0.75} ${h * 0.28} A ${r1} ${r1} 0 0 1 ${w} ${h * 0.48} L ${w} ${h} Z`;
      }
      case 'archStepped': {
        const s1y = h * 0.55,
          s1x = w * 0.12;
        const s2y = h * 0.25,
          s2x = w * 0.26;
        return `M 0 ${h} L 0 ${s1y} L ${s1x} ${s1y} L ${s1x} ${s2y} L ${s2x} ${s2y} L ${s2x} 0 L ${w - s2x} 0 L ${w - s2x} ${s2y} L ${w - s1x} ${s2y} L ${w - s1x} ${s1y} L ${w} ${s1y} L ${w} ${h} Z`;
      }
      case 'archNotched':
        return `M 0 ${h} L 0 ${h * 0.3} L ${w * 0.18} ${h * 0.3} L ${midX} 0 L ${w * 0.82} ${h * 0.3} L ${w} ${h * 0.3} L ${w} ${h} Z`;
      case 'archBulb':
        return `M 0 ${h} L 0 ${h * 0.58} L ${w * 0.1} ${h * 0.58} C ${-w * 0.08} ${h * 0.2}, ${w * 0.3} 0, ${midX} 0 C ${w * 0.7} 0, ${w * 1.08} ${h * 0.2}, ${w * 0.9} ${h * 0.58} L ${w} ${h * 0.58} L ${w} ${h} Z`;
      case 'archSpire':
        return `M 0 ${h} L 0 ${h * 0.68} C ${w * 0.1} ${h * 0.48}, ${w * 0.44} ${h * 0.2}, ${midX} 0 C ${w * 0.56} ${h * 0.2}, ${w * 0.9} ${h * 0.48}, ${w} ${h * 0.68} L ${w} ${h} Z`;
      case 'circle': {
        const rx = w / 2,
          ry = h / 2;
        return `M 0 ${ry} A ${rx} ${ry} 0 1 1 ${w} ${ry} A ${rx} ${ry} 0 1 1 0 ${ry} Z`;
      }
      default:
        return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;
    }
  }

  static generateTemplateArch(params: Record<string, any>): EngineOutput {
    const w = Number(params.width) || 180;
    const h = Number(params.height) || 240;
    const holeType = params.holeType || 'one';
    const holeR = (Number(params.holeDiameter) || 4) / 2;
    const margin = 8;
    const hasBaseSlot = params.hasBaseSlot === 'نعم' || params.hasBaseSlot === true;

    const pathD = this.getArchPath(params.shapeType || 'archMosque', w, h);
    let extras = '';
    if (holeType === 'one') extras += `<circle cx="${w / 2}" cy="${margin + holeR + 12}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
    if (holeType === 'two' || holeType === 'four') {
      extras += `<circle cx="${margin + holeR + 10}" cy="${h * 0.35}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
      extras += `<circle cx="${w - margin - holeR - 10}" cy="${h * 0.35}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
    }
    if (holeType === 'four') {
      extras += `<circle cx="${margin + holeR + 10}" cy="${h - margin - holeR}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
      extras += `<circle cx="${w - margin - holeR - 10}" cy="${h - margin - holeR}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
    }
    if (hasBaseSlot) {
      const sw = w * 0.35;
      extras += `<rect x="${(w - sw) / 2}" y="${h - 10}" width="${sw}" height="3" stroke="#ef4444" data-layer="CUT" />`;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${pathD}" stroke="#ef4444" data-layer="CUT" />
        ${extras}
      </g>
    </svg>`;

    const dxfArchPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
      { layer: 'CUT', points: ArchAndStandEngine.sampleSimplePath(pathD), closed: true },
    ];
    const mkCirclePts = (cx: number, cy: number, r: number): [number, number][] =>
      Array.from({ length: 36 }, (_, idx) => {
        const a = (idx / 36) * Math.PI * 2;
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
      });
    if (holeType === 'one') {
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(w / 2, margin + holeR + 12, holeR), closed: true });
    }
    if (holeType === 'two' || holeType === 'four') {
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(margin + holeR + 10, h * 0.35, holeR), closed: true });
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(w - margin - holeR - 10, h * 0.35, holeR), closed: true });
    }
    if (holeType === 'four') {
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(margin + holeR + 10, h - margin - holeR, holeR), closed: true });
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(w - margin - holeR - 10, h - margin - holeR, holeR), closed: true });
    }
    if (hasBaseSlot) {
      const sw = w * 0.35;
      const sx = (w - sw) / 2;
      const sy = h - 10;
      dxfArchPaths.push({
        layer: 'CUT',
        points: [
          [sx, sy],
          [sx + sw, sy],
          [sx + sw, sy + 3],
          [sx, sy + 3],
        ],
        closed: true,
      });
    }
    return {
      svg,
      dxf: convertPathsToDXF(dxfArchPaths),
      widthMm: w,
      heightMm: h,
      partsCount: 1,
      cutPathLengthMm: Math.round((w + h) * 2.2),
    };
  }

  private static sampleSimplePath(dAttr: string): [number, number][] {
    const tokens = dAttr.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if (!tokens || tokens.length === 0) return [];
    const pts: [number, number][] = [];
    let i = 0;
    let cmd = '';
    let cx = 0;
    let cy = 0;
    let sx = 0;
    let sy = 0;
    const num = () => parseFloat(tokens[i++]);
    const push = (x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (pts.length > 0 && Math.hypot(x - pts[pts.length - 1][0], y - pts[pts.length - 1][1]) < 1e-4) return;
      pts.push([x, y]);
    };
    while (i < tokens.length) {
      if (/^[a-zA-Z]$/.test(tokens[i])) cmd = tokens[i++];
      if (cmd === 'M' || cmd === 'L') {
        const x = num();
        const y = num();
        if (cmd === 'M') {
          sx = x;
          sy = y;
        }
        cx = x;
        cy = y;
        push(x, y);
        if (cmd === 'M') cmd = 'L';
      } else if (cmd === 'C') {
        const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
        const steps = 20;
        for (let s = 1; s <= steps; s++) {
          const u = s / steps;
          const v = 1 - u;
          push(
            v * v * v * cx + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x,
            v * v * v * cy + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y
          );
        }
        cx = x;
        cy = y;
      } else if (cmd === 'A') {
        let rx = Math.abs(num()), ry = Math.abs(num());
        const rot = (num() * Math.PI) / 180;
        const largeArc = num() ? 1 : 0;
        const sweepFlag = num() ? 1 : 0;
        const x2 = num(), y2 = num();
        if (rx < 1e-6 || ry < 1e-6) {
          cx = x2;
          cy = y2;
          push(x2, y2);
        } else {
          const cosR = Math.cos(rot), sinR = Math.sin(rot);
          const dx2 = (cx - x2) / 2, dy2 = (cy - y2) / 2;
          const x1p = cosR * dx2 + sinR * dy2;
          const y1p = -sinR * dx2 + cosR * dy2;
          const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
          if (lambda > 1) {
            const sc = Math.sqrt(lambda);
            rx *= sc;
            ry *= sc;
          }
          const rx2 = rx * rx, ry2 = ry * ry;
          const x1p2 = x1p * x1p, y1p2 = y1p * y1p;
          const sign = largeArc === sweepFlag ? -1 : 1;
          const sq = Math.max(0, (rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2) / (rx2 * y1p2 + ry2 * x1p2));
          const coef = sign * Math.sqrt(sq);
          const cxp = coef * ((rx * y1p) / ry);
          const cyp = coef * (-(ry * x1p) / rx);
          const acx = cosR * cxp - sinR * cyp + (cx + x2) / 2;
          const acy = sinR * cxp + cosR * cyp + (cy + y2) / 2;
          const ux = (x1p - cxp) / rx, uy = (y1p - cyp) / ry;
          const vx = (-x1p - cxp) / rx, vy = (-y1p - cyp) / ry;
          const theta1 = Math.atan2(uy, ux);
          let dTheta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
          if (!sweepFlag && dTheta > 0) dTheta -= Math.PI * 2;
          if (sweepFlag && dTheta < 0) dTheta += Math.PI * 2;
          const steps = Math.max(12, Math.ceil((Math.abs(dTheta) * Math.max(rx, ry)) / 1.5));
          for (let s = 1; s <= steps; s++) {
            const th = theta1 + (dTheta * s) / steps;
            const px = rx * Math.cos(th), py = ry * Math.sin(th);
            push(cosR * px - sinR * py + acx, sinR * px + cosR * py + acy);
          }
          cx = x2;
          cy = y2;
        }
      } else if (cmd === 'Z' || cmd === 'z') {
        cx = sx;
        cy = sy;
      } else {
        i++;
      }
    }
    return pts;
  }

  static generateSmartStand(params: Record<string, any>): EngineOutput {
    const w = Number(params.standWidth) || 160;
    const h = Number(params.standHeight) || 210;
    const baseDepth = Number(params.baseDepth) || 65;
    const t = Math.max(1, Math.min(10, Number(params.thickness) || 3));
    const tabsCount = Math.max(1, Math.round(Number(params.tabsCount) || 2));
    const reqTabW = Number(params.tabWidth) || 30;
    const kerf = 0.15;

    // Auto-Shrink mathematical logic
    const maxAllowedTotal = w * 0.8;
    const actualTabW = reqTabW * tabsCount > maxAllowedTotal ? maxAllowedTotal / tabsCount : reqTabW;
    const gapW = (w - actualTabW * tabsCount) / (tabsCount + 1);

    const tabs: { x: number; w: number }[] = [];
    let curX = gapW;
    for (let i = 0; i < tabsCount; i++) {
      tabs.push({ x: curX, w: actualTabW });
      curX += actualTabW + gapW;
    }

    // Build bottom line with protruding male tabs
    let bottomTabsPath = `M 0 ${h}`;
    tabs.forEach((tab) => {
      bottomTabsPath += ` L ${tab.x.toFixed(2)} ${h} L ${tab.x.toFixed(2)} ${(h + t).toFixed(2)} L ${(tab.x + tab.w).toFixed(2)} ${(h + t).toFixed(2)} L ${(tab.x + tab.w).toFixed(2)} ${h}`;
    });
    bottomTabsPath += ` L ${w} ${h}`;

    const rawArch = this.getArchPath(params.shapeType || 'archMosque', w, h);
    // Replace bottom closure with tabbed edge
    const archWithoutBottom = rawArch.replace(new RegExp(`L ${w} ${h} Z$`), '');
    const fullTopPath = `${archWithoutBottom} L ${w} ${h} ${tabs
      .slice()
      .reverse()
      .map((tab) => `L ${(tab.x + tab.w).toFixed(2)} ${h} L ${(tab.x + tab.w).toFixed(2)} ${(h + t).toFixed(2)} L ${tab.x.toFixed(2)} ${(h + t).toFixed(2)} L ${tab.x.toFixed(2)} ${h}`)
      .join(' ')} L 0 ${h} Z`;

    const baseW = w + 30;
    const baseX = -15;
    const baseY = h + t + 16;
    const slotY = baseY + (baseDepth - (t - kerf)) / 2;

    let slotsSvg = '';
    tabs.forEach((tab) => {
      slotsSvg += `<rect x="${tab.x.toFixed(2)}" y="${slotY.toFixed(2)}" width="${(tab.w - kerf).toFixed(2)}" height="${(t - kerf).toFixed(2)}" stroke="#ef4444" data-layer="CUT" />\n`;
    });

    const totalH = baseY + baseDepth + 15;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -10 ${baseW + 20} ${totalH + 10}" width="${baseW + 20}mm" height="${totalH + 10}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${fullTopPath}" stroke="#ef4444" data-layer="CUT" />
        <rect x="${baseX}" y="${baseY}" width="${baseW}" height="${baseDepth}" rx="6" ry="6" stroke="#ef4444" data-layer="CUT" />
        ${slotsSvg}
        <text x="${w / 2}" y="${baseY + baseDepth - 6}" fill="#3b82f6" font-size="6" font-family="monospace" text-anchor="middle" data-layer="SCORE">SMART BASE (${tabsCount}x ${actualTabW.toFixed(1)}mm | Kerf -${kerf}mm)</text>
      </g>
    </svg>`;

    const rr = Math.min(6, baseW / 2, baseDepth / 2);
    const roundedBasePts: [number, number][] = [];
    const corners: [number, number, number][] = [
      [baseX + baseW - rr, baseY + rr, -Math.PI / 2],
      [baseX + baseW - rr, baseY + baseDepth - rr, 0],
      [baseX + rr, baseY + baseDepth - rr, Math.PI / 2],
      [baseX + rr, baseY + rr, Math.PI],
    ];
    for (const [ccx, ccy, startA] of corners) {
      for (let s = 0; s <= 6; s++) {
        const a = startA + (s / 6) * (Math.PI / 2);
        roundedBasePts.push([ccx + rr * Math.cos(a), ccy + rr * Math.sin(a)]);
      }
    }
    const standDxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
      { layer: 'CUT', points: ArchAndStandEngine.sampleSimplePath(fullTopPath), closed: true },
      { layer: 'CUT', points: roundedBasePts, closed: true },
    ];
    tabs.forEach((tab) => {
      const sw = tab.w - kerf;
      const sh = t - kerf;
      standDxfPaths.push({
        layer: 'CUT',
        points: [
          [tab.x, slotY],
          [tab.x + sw, slotY],
          [tab.x + sw, slotY + sh],
          [tab.x, slotY + sh],
        ],
        closed: true,
      });
    });

    return {
      svg,
      dxf: convertPathsToDXF(standDxfPaths),
      widthMm: baseW,
      heightMm: Math.round(totalH),
      partsCount: 2,
      cutPathLengthMm: Math.round((w + h) * 2 + (baseW + baseDepth) * 2),
    };
  }
}

// 6. AxisLab_Layered3DEngine (Multi-Layer 3D Mandala + Alignment Dowel Pins)
export class Layered3DEngine {
  static generateMandala3D(params: Record<string, any>): EngineOutput {
    const layersCount = Math.max(2, Math.min(10, Number(params.layersCount) || 5));
    const baseRadius = Number(params.baseRadius) || 110;
    const petalsCount = Math.max(6, Number(params.petalsCount) || 12);
    const holeRadius = Number(params.holeRadius) || 10;
    const addPins = params.addPins === 'نعم' || params.addPins === true;

    const layerColors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ec4899'];
    const angleStep = (Math.PI * 2) / petalsCount;

    let svgLayers = '';
    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [];

    for (let i = 0; i < layersCount; i++) {
      const currentR = baseRadius * (1 - i * (0.55 / layersCount));
      const innerR = currentR * 0.48;
      const pts: [number, number][] = [];

      for (let p = 0; p < petalsCount; p++) {
        const a1 = p * angleStep;
        const aMid = a1 + angleStep / 2;
        const tipR = currentR * (1.08 - i * 0.03);
        pts.push([innerR * Math.cos(a1), innerR * Math.sin(a1)]);
        pts.push([tipR * Math.cos(aMid), tipR * Math.sin(aMid)]);
      }

      const d = pts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';
      const color = layerColors[i % layerColors.length];

      svgLayers += `<g data-layer="LAYER_${i + 1}">
        <path d="${d}" fill="none" stroke="${color}" stroke-width="0.35" vector-effect="non-scaling-stroke" />
      </g>\n`;

      dxfPaths.push({ layer: `LAYER_${i + 1}`, points: pts, closed: true });
    }

    const mkMandalaCircle = (cx: number, cy: number, r: number): [number, number][] =>
      Array.from({ length: 36 }, (_, idx) => {
        const a = (idx / 36) * Math.PI * 2;
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
      });
    if (holeRadius > 0) {
      svgLayers += `<circle cx="0" cy="0" r="${holeRadius}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
      dxfPaths.push({ layer: 'CUT', points: mkMandalaCircle(0, 0, holeRadius), closed: true });
    }

    if (addPins) {
      const pinOffset = baseRadius * 0.35;
      svgLayers += `<circle cx="${-pinOffset.toFixed(1)}" cy="0" r="1.5" fill="none" stroke="#22c55e" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ALIGNMENT_PIN" />\n`;
      svgLayers += `<circle cx="${pinOffset.toFixed(1)}" cy="0" r="1.5" fill="none" stroke="#22c55e" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ALIGNMENT_PIN" />\n`;
      dxfPaths.push({ layer: 'ALIGNMENT_PIN', points: mkMandalaCircle(-pinOffset, 0, 1.5), closed: true });
      dxfPaths.push({ layer: 'ALIGNMENT_PIN', points: mkMandalaCircle(pinOffset, 0, 1.5), closed: true });
    }

    const boxSize = Math.ceil((baseRadius + 25) * 2);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-baseRadius - 25} ${-baseRadius - 25} ${boxSize} ${boxSize}" width="${boxSize}mm" height="${boxSize}mm">
      ${svgLayers}
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: boxSize,
      heightMm: boxSize,
      partsCount: layersCount,
      cutPathLengthMm: Math.round(layersCount * 2 * Math.PI * baseRadius * 1.3),
    };
  }
}

export interface ResolvedArabicFontSpec {
  familyCss: string;
  familyName: string;
  weight: string;
  style: 'normal' | 'italic';
  googleFamilyParam: string;
  category: 'ruqaa' | 'kufi' | 'hand' | 'decorative' | 'naskh' | 'modern' | 'script' | 'serif' | 'stencil';
  supportsArabic?: boolean;
}

export interface FontAutoScalerInput {
  text: string;
  fontOption: string;
  requestedFontSizeMm: number;
  shapeType: string;
  widthMm: number;
  heightMm: number;
  offsetMm?: number;
  holeRadiusMm?: number;
  hoopThicknessMm?: number;
  wordSpacingMm?: number;
  autoScaleMode?: string;
}

export interface FontAutoScalerResult {
  maxAllowableFontSizeMm: number;
  effectiveFontSizeMm: number;
  requestedFontSizeMm: number;
  isClamped: boolean;
  isMaximized: boolean;
  scaleRatio: number;
  safeWidthMm: number;
  safeHeightMm: number;
  centerYOffsetMm: number;
  effectiveGlyphCount: number;
  estimatedTextWidthMm: number;
  estimatedTextHeightMm: number;
  limitingAxis: 'width' | 'height' | 'ellipse-chord';
  utilizationPercent: number;
}

export interface TracedArabicVectorResult {
  svgPathD: string;
  dxfPolylines: [number, number][][];
  fittedFontSizeMm: number;
  maxAllowableFontSizeMm: number;
  inkWidthMm: number;
  inkHeightMm: number;
}

const arabicVectorCache = new Map<string, TracedArabicVectorResult>();
const fontMetricRatioCache = new Map<string, { kw: number; kh: number }>();

/**
 * FontAutoScaler Utility — موازن مقاس الخط الذكي
 * يحسب الحد الأقصى المسموح لمقاس الخط هندسياً بناءً على أبعاد الشكل، انحناء الحواف، ثقوب التعليق، وطول النص ونوع الخط
 */
export class FontAutoScaler {
  static normalizeShapeKind(
    rawShape: string
  ): 'oval' | 'circle' | 'roundRect' | 'hexagon' | 'contour' | 'hoop' | 'rectangle' | 'none' {
    const s = String(rawShape || 'oval').toLowerCase();
    if (s.includes('hoop') || s.includes('طوق')) return 'hoop';
    if (s.includes('دائري') || s === 'circle') return 'circle';
    if (s.includes('بيضاوي') || s === 'oval') return 'oval';
    if (s.includes('سداسي') || s.includes('hexagon')) return 'hexagon';
    if (s.includes('مستطيل ناعم') || s === 'roundrect') return 'roundRect';
    if (s.includes('أوفسيت حر') || s.includes('contour')) return 'contour';
    if (s === 'none') return 'none';
    return 'rectangle';
  }

  /**
   * حساب عدد المحارف البصري الفعلي (مع استبعاد التشكيل والحركات الصفرية وحساب المد والاتصال العربي)
   */
  static computeEffectiveGlyphLength(rawText: string): number {
    const clean = String(rawText || '')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .trim();
    if (!clean) return 1;
    let count = 0;
    for (const ch of clean) {
      if (ch === ' ') count += 0.42;
      else if (ch === 'ـ') count += 0.65;
      else if ('إأآا1!|lI'.includes(ch)) count += 0.58;
      else if ('سشصضطظكقفقكلمنهويىعغحجخ'.includes(ch)) count += 0.92;
      else count += 0.85;
    }
    return Math.max(1, Number(count.toFixed(2)));
  }

  /**
   * قياس معاملات العرض والارتفاع لكل وحدة حجم خط (kw, kh) عبر الـ Canvas أو المعاملات الهندسية للخط
   */
  static measureUnitFontRatios(
    text: string,
    fontOption: string,
    wordSpacingMm: number = 4
  ): { kw: number; kh: number } {
    const cleanText = String(text || '').trim() || 'أكسيس لاب';
    const spec = TopperAndHoopEngine.resolveFontSpec(fontOption);
    const isPureLtr = !/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(cleanText);
    const glyphLen = this.computeEffectiveGlyphLength(cleanText);
    const words = cleanText.split(/\s+/).filter(Boolean);
    const wordGapCount = Math.max(0, words.length - 1);
    const extraGapRatio = wordGapCount * Math.max(0.18, wordSpacingMm / 36);
    const cacheKey = `${cleanText}|${spec.familyName}|${spec.weight}|${spec.style}|${wordSpacingMm.toFixed(1)}`;
    let isFontLoaded = false;
    if (typeof document !== 'undefined') {
      ensureGoogleFontStylesheet(spec.googleFamilyParam);
      if ('fonts' in document) {
        try {
          isFontLoaded = document.fonts.check(`${spec.style} ${spec.weight} 36px ${spec.familyCss}`, cleanText);
        } catch {
          isFontLoaded = false;
        }
      }
    }
    if (isFontLoaded) {
      const cached = fontMetricRatioCache.get(cacheKey);
      if (cached) return cached;
    }

    const categoryWidthFactor: Record<ResolvedArabicFontSpec['category'], number> = {
      ruqaa: 0.56,
      kufi: 0.64,
      hand: 0.6,
      decorative: 0.63,
      naskh: 0.57,
      modern: 0.61,
      script: 0.54,
      serif: 0.62,
      stencil: 0.66,
    };
    const categoryHeightFactor: Record<ResolvedArabicFontSpec['category'], number> = {
      ruqaa: 1.1,
      kufi: 0.96,
      hand: 1.06,
      decorative: 1.04,
      naskh: 1.14,
      modern: 0.98,
      script: 1.16,
      serif: 1.02,
      stencil: 0.96,
    };

    let kw = Math.max(0.85, glyphLen * categoryWidthFactor[spec.category] + extraGapRatio);
    let kh = categoryHeightFactor[spec.category];

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const refPx = 100;
        ctx.direction = isPureLtr ? 'ltr' : 'rtl';
        ctx.font = `${spec.style} ${spec.weight} ${refPx}px ${spec.familyCss}`;
        let totalWordsInkPx = 0;
        let maxWordHeightPx = refPx * kh;
        for (const w of words.length > 0 ? words : [cleanText]) {
          const m = ctx.measureText(w);
          const wSpan =
            m.actualBoundingBoxLeft !== undefined && m.actualBoundingBoxRight !== undefined
              ? Math.max(m.width, Math.abs(m.actualBoundingBoxLeft) + Math.abs(m.actualBoundingBoxRight))
              : m.width;
          totalWordsInkPx += wSpan;
          if (m.actualBoundingBoxAscent !== undefined && m.actualBoundingBoxDescent !== undefined) {
            maxWordHeightPx = Math.max(
              maxWordHeightPx,
              Math.abs(m.actualBoundingBoxAscent) + Math.abs(m.actualBoundingBoxDescent)
            );
          }
        }
        const totalSpanPx = totalWordsInkPx + wordGapCount * Math.max(refPx * 0.22, (wordSpacingMm / 38) * refPx);

        if (totalSpanPx > 8) {
          kw = Math.max(0.75, (totalSpanPx / refPx) * 1.08);
        }
        if (maxWordHeightPx > 8) {
          kh = Math.max(0.75, Math.min(1.48, (maxWordHeightPx / refPx) * 1.08));
        }
      }
    }

    const res = { kw: Number(kw.toFixed(3)), kh: Number(kh.toFixed(3)) };
    if (isFontLoaded) {
      if (fontMetricRatioCache.size > 120) {
        const first = fontMetricRatioCache.keys().next().value;
        if (first) fontMetricRatioCache.delete(first);
      }
      fontMetricRatioCache.set(cacheKey, res);
    }
    return res;
  }

  /**
   * الدالة الرئيسية لحساب أقصى مقاس خط مسموح به بناءً على أبعاد الشكل وطول النص
   */
  static calculateMaxFontSize(input: FontAutoScalerInput): FontAutoScalerResult {
    const cleanText = String(input.text || '').trim() || 'أكسيس لاب';
    const shapeKind = this.normalizeShapeKind(input.shapeType);
    const requested = Math.max(8, Number(input.requestedFontSizeMm) || 38);
    const rawW = Math.max(30, Number(input.widthMm) || 150);
    const rawH = shapeKind === 'circle' || shapeKind === 'hoop' ? rawW : Math.max(25, Number(input.heightMm) || 100);
    const offsetMm = Math.max(0, Number(input.offsetMm) || 0);
    const hoopThicknessMm = Math.max(0, Number(input.hoopThicknessMm) || 0);
    const holeRadiusMm = Math.max(0, Number(input.holeRadiusMm) || 0);

    const topHoleClearance = holeRadiusMm > 0 && shapeKind !== 'none' ? holeRadiusMm * 2 + 6 : 0;
    const wallInset =
      shapeKind === 'hoop'
        ? hoopThicknessMm + 3
        : Math.max(4, offsetMm * 0.9 + 2.5);

    const bounds = TopperAndHoopEngine.computeSafeShapeTextBounds(
      shapeKind,
      rawW,
      rawH,
      wallInset,
      topHoleClearance
    );

    const wordSpacingMm = Math.max(0, Number(input.wordSpacingMm ?? 4));
    const { kw, kh } = this.measureUnitFontRatios(cleanText, input.fontOption, wordSpacingMm);
    const glyphCount = this.computeEffectiveGlyphLength(cleanText);

    // 1. Linear horizontal and vertical wall constraints
    const maxByWidth = bounds.maxW / kw;
    const maxByHeight = bounds.maxH / kh;

    // 2. Curved chord constraint for Circle, Oval, Hoop, and Hexagon so corners of text never clip curved walls
    const innerSemiA = Math.max(10, (rawW - wallInset * 2) / 2);
    const innerSemiB = Math.max(8, (rawH - wallInset * 2 - topHoleClearance) / 2);
    let maxByCurvedChord = Infinity;
    if (shapeKind === 'circle' || shapeKind === 'oval' || shapeKind === 'hoop') {
      const safetyEta = 0.88;
      const denom = Math.sqrt(
        Math.pow(kw / (2 * innerSemiA), 2) + Math.pow(kh / (2 * innerSemiB), 2)
      );
      if (denom > 0.0001) {
        maxByCurvedChord = safetyEta / denom;
      }
    } else if (shapeKind === 'hexagon') {
      const safetyEta = 0.91;
      const denom = Math.sqrt(
        Math.pow(kw / (2 * innerSemiA), 2) + Math.pow(kh / (2 * innerSemiB), 2)
      );
      if (denom > 0.0001) {
        maxByCurvedChord = safetyEta / denom;
      }
    }

    const rawMax = Math.min(maxByWidth, maxByHeight, maxByCurvedChord);
    const maxAllowableFontSizeMm = Math.max(8, Number(rawMax.toFixed(1)));

    let limitingAxis: 'width' | 'height' | 'ellipse-chord' = 'width';
    if (maxByCurvedChord <= maxByWidth && maxByCurvedChord <= maxByHeight) {
      limitingAxis = 'ellipse-chord';
    } else if (maxByHeight < maxByWidth) {
      limitingAxis = 'height';
    }

    const modeStr = String(input.autoScaleMode || '').toLowerCase();
    const isMaximized = modeStr.includes('maximize') || modeStr.includes('تكبير');
    const effectiveFontSizeMm = isMaximized
      ? maxAllowableFontSizeMm
      : Number(Math.min(requested, maxAllowableFontSizeMm).toFixed(1));
    const isClamped = !isMaximized && requested > maxAllowableFontSizeMm + 0.1;

    const estimatedTextWidthMm = Number(Math.min(bounds.maxW, effectiveFontSizeMm * kw).toFixed(1));
    const estimatedTextHeightMm = Number(Math.min(bounds.maxH, effectiveFontSizeMm * kh).toFixed(1));
    const utilizationPercent = Math.min(
      100,
      Math.max(10, Math.round((effectiveFontSizeMm / maxAllowableFontSizeMm) * 100))
    );

    return {
      maxAllowableFontSizeMm,
      effectiveFontSizeMm,
      requestedFontSizeMm: requested,
      isClamped,
      isMaximized,
      scaleRatio: Number((effectiveFontSizeMm / requested).toFixed(3)),
      safeWidthMm: Number(bounds.maxW.toFixed(1)),
      safeHeightMm: Number(bounds.maxH.toFixed(1)),
      centerYOffsetMm: Number(bounds.centerYOffsetMm.toFixed(1)),
      effectiveGlyphCount: glyphCount,
      estimatedTextWidthMm,
      estimatedTextHeightMm,
      limitingAxis,
      utilizationPercent,
    };
  }

  /**
   * مساعد مباشر لحساب موازن الخط من بارامترات الأداة الحالية في واجهة المستخدم
   */
  static fromToolParams(params: Record<string, any>): FontAutoScalerResult {
    const isHoop = 'hoopDiameter' in params;
    const isClassicTopper = 'shapeWidth' in params;
    const widthMm = isHoop
      ? Number(params.hoopDiameter) || 220
      : isClassicTopper
      ? Number(params.shapeWidth) || 180
      : Number(params.width) || 150;
    const heightMm = isHoop
      ? Number(params.hoopDiameter) || 220
      : isClassicTopper
      ? Number(params.shapeHeight) || 95
      : Number(params.height) || 150;

    return this.calculateMaxFontSize({
      text: String(params.text || 'مبروك التخرج'),
      fontOption: String(params.font || 'ArefRuqaa-Bold.ttf'),
      requestedFontSizeMm: Number(params.fontSize) || 40,
      shapeType: isHoop ? 'hoop' : String(params.shapeType || 'oval'),
      widthMm,
      heightMm,
      offsetMm: Number(params.offset) || 0,
      holeRadiusMm: Number(params.holeRadius) || 0,
      hoopThicknessMm: Number(params.hoopThickness) || 0,
      wordSpacingMm: Number(params.wordSpacing ?? 4),
      autoScaleMode: String(params.autoScaleFont || ''),
    });
  }
}

export class TopperAndHoopEngine {
  static resolveFontSpec(fontFile: string): ResolvedArabicFontSpec {
    const raw = String(fontFile || 'ArefRuqaa-Bold.ttf');
    const rawLower = raw.toLowerCase();
    const clean = rawLower.replace(/[\s_]+/g, '');
    const isItalic = clean.includes('italic') || clean.includes('diwanistyle') || raw.includes('مائل');
    const style: 'normal' | 'italic' = isItalic ? 'italic' : 'normal';
    const pickWeight = (defaultW = '700'): string => {
      if (clean.includes('black') || clean.includes('extrabol') || raw.includes('ثقيل')) return '900';
      if (clean.includes('semibold')) return '600';
      if (clean.includes('bold') || raw.includes('عريض')) return '700';
      if (clean.includes('medium') || raw.includes('متوسط')) return '500';
      if (clean.includes('light') || raw.includes('رفيع')) return '300';
      if (clean.includes('regular') || raw.includes('ناعم') || raw.includes('كلاسيكي')) return '400';
      return defaultW;
    };

    if (clean.includes('arefruqaaink')) {
      const w = pickWeight('700') === '300' || pickWeight('700') === '400' ? '400' : '700';
      return { familyCss: "'Aref Ruqaa Ink', serif", familyName: 'Aref Ruqaa Ink', weight: w, style, googleFamilyParam: 'Aref+Ruqaa+Ink:wght@400;700', category: 'ruqaa' };
    }
    if (clean.includes('notonastaliq')) {
      const w = pickWeight('700') === '400' ? '400' : '700';
      return { familyCss: "'Noto Nastaliq Urdu', serif", familyName: 'Noto Nastaliq Urdu', weight: w, style, googleFamilyParam: 'Noto+Nastaliq+Urdu:wght@400;700', category: 'ruqaa' };
    }
    if (clean.includes('ruqaa') || clean.includes('aref')) {
      const w = clean.includes('diwanistyle') || pickWeight('700') === '400' ? '400' : '700';
      return { familyCss: "'Aref Ruqaa', serif", familyName: 'Aref Ruqaa', weight: w, style, googleFamilyParam: 'Aref+Ruqaa:wght@400;700', category: 'ruqaa' };
    }
    if (clean.includes('reemkufifun')) {
      const w = pickWeight('700') === '500' || pickWeight('700') === '400' ? '500' : '700';
      return { familyCss: "'Reem Kufi Fun', sans-serif", familyName: 'Reem Kufi Fun', weight: w, style, googleFamilyParam: 'Reem+Kufi+Fun:wght@500;700', category: 'kufi' };
    }
    if (clean.includes('reemkufiink')) {
      return { familyCss: "'Reem Kufi Ink', sans-serif", familyName: 'Reem Kufi Ink', weight: '400', style: 'normal', googleFamilyParam: 'Reem+Kufi+Ink', category: 'kufi' };
    }
    if (clean.includes('notokufi')) {
      return { familyCss: "'Noto Kufi Arabic', sans-serif", familyName: 'Noto Kufi Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'Noto+Kufi+Arabic:wght@300;500;700;900', category: 'kufi' };
    }
    if (clean.includes('kufam')) {
      return { familyCss: "'Kufam', sans-serif", familyName: 'Kufam', weight: pickWeight('700'), style, googleFamilyParam: 'Kufam:ital,wght@0,500;0,600;0,700;0,900;1,700', category: 'kufi' };
    }
    if (clean.includes('reem')) {
      return { familyCss: "'Reem Kufi', sans-serif", familyName: 'Reem Kufi', weight: pickWeight('700'), style, googleFamilyParam: 'Reem+Kufi:wght@400;500;700', category: 'kufi' };
    }
    if (clean.includes('qahiri')) {
      return { familyCss: "'Qahiri', sans-serif", familyName: 'Qahiri', weight: '400', style: 'normal', googleFamilyParam: 'Qahiri', category: 'kufi' };
    }
    if (clean.includes('marhey')) {
      return { familyCss: "'Marhey', cursive", familyName: 'Marhey', weight: pickWeight('700'), style, googleFamilyParam: 'Marhey:wght@500;700', category: 'hand' };
    }
    if (clean.includes('lemonada')) {
      return { familyCss: "'Lemonada', cursive", familyName: 'Lemonada', weight: pickWeight('700'), style, googleFamilyParam: 'Lemonada:wght@300;500;700', category: 'hand' };
    }
    if (clean.includes('greatvibes')) {
      return { familyCss: "'Great Vibes', cursive", familyName: 'Great Vibes', weight: '400', style: 'normal', googleFamilyParam: 'Great+Vibes', category: 'script', supportsArabic: false };
    }
    if (clean.includes('vibes')) {
      return { familyCss: "'Vibes', cursive", familyName: 'Vibes', weight: '400', style: 'normal', googleFamilyParam: 'Vibes', category: 'hand', supportsArabic: true };
    }
    if (clean.includes('playpen')) {
      return { familyCss: "'Playpen Sans Arabic', cursive", familyName: 'Playpen Sans Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'Playpen+Sans+Arabic:wght@400;500;700', category: 'hand' };
    }
    if (clean.includes('baloo')) {
      const w = pickWeight('800') === '900' ? '800' : pickWeight('800');
      return { familyCss: "'Baloo Bhaijaan 2', cursive", familyName: 'Baloo Bhaijaan 2', weight: w, style, googleFamilyParam: 'Baloo+Bhaijaan+2:wght@500;600;800', category: 'hand' };
    }
    if (clean.includes('handjet')) {
      const w = pickWeight('700') === '900' ? '800' : '700';
      return { familyCss: "'Handjet', sans-serif", familyName: 'Handjet', weight: w, style, googleFamilyParam: 'Handjet:wght@500;700;800', category: 'hand' };
    }
    if (clean.includes('rakkas')) {
      return { familyCss: "'Rakkas', serif", familyName: 'Rakkas', weight: '400', style, googleFamilyParam: 'Rakkas', category: 'decorative' };
    }
    if (clean.includes('lalezar')) {
      return { familyCss: "'Lalezar', cursive", familyName: 'Lalezar', weight: '400', style, googleFamilyParam: 'Lalezar', category: 'decorative' };
    }
    if (clean.includes('katibeh')) {
      return { familyCss: "'Katibeh', serif", familyName: 'Katibeh', weight: '400', style, googleFamilyParam: 'Katibeh', category: 'ruqaa' };
    }
    if (clean.includes('messiri')) {
      return { familyCss: "'El Messiri', sans-serif", familyName: 'El Messiri', weight: pickWeight('700'), style, googleFamilyParam: 'El+Messiri:wght@400;500;700', category: 'decorative' };
    }
    if (clean.includes('alkalami')) {
      return { familyCss: "'Alkalami', serif", familyName: 'Alkalami', weight: '400', style: 'normal', googleFamilyParam: 'Alkalami', category: 'naskh' };
    }
    if (clean.includes('gulzar')) {
      return { familyCss: "'Gulzar', serif", familyName: 'Gulzar', weight: '400', style: 'normal', googleFamilyParam: 'Gulzar', category: 'ruqaa' };
    }
    if (clean.includes('mirza')) {
      return { familyCss: "'Mirza', serif", familyName: 'Mirza', weight: pickWeight('700'), style, googleFamilyParam: 'Mirza:wght@400;500;700', category: 'naskh' };
    }
    if (clean.includes('scheherazade')) {
      return { familyCss: "'Scheherazade New', serif", familyName: 'Scheherazade New', weight: pickWeight('700'), style, googleFamilyParam: 'Scheherazade+New:wght@400;500;700', category: 'naskh' };
    }
    if (clean.includes('lateef')) {
      return { familyCss: "'Lateef', serif", familyName: 'Lateef', weight: pickWeight('700'), style, googleFamilyParam: 'Lateef:wght@300;500;700', category: 'naskh' };
    }
    if (clean.includes('harmattan')) {
      return { familyCss: "'Harmattan', sans-serif", familyName: 'Harmattan', weight: pickWeight('700'), style, googleFamilyParam: 'Harmattan:wght@400;500;700', category: 'naskh' };
    }
    if (clean.includes('notonaskh')) {
      return { familyCss: "'Noto Naskh Arabic', serif", familyName: 'Noto Naskh Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'Noto+Naskh+Arabic:wght@400;500;700', category: 'naskh' };
    }
    if (clean.includes('markazi')) {
      return { familyCss: "'Markazi Text', serif", familyName: 'Markazi Text', weight: pickWeight('700'), style, googleFamilyParam: 'Markazi+Text:wght@500;700', category: 'naskh' };
    }
    if (clean.includes('blakaink')) {
      return { familyCss: "'Blaka Ink', cursive", familyName: 'Blaka Ink', weight: '400', style: 'normal', googleFamilyParam: 'Blaka+Ink', category: 'decorative' };
    }
    if (clean.includes('blakahollow')) {
      return { familyCss: "'Blaka Hollow', cursive", familyName: 'Blaka Hollow', weight: '400', style: 'normal', googleFamilyParam: 'Blaka+Hollow', category: 'decorative' };
    }
    if (clean.includes('blaka')) {
      return { familyCss: "'Blaka', cursive", familyName: 'Blaka', weight: '400', style: 'normal', googleFamilyParam: 'Blaka', category: 'decorative' };
    }
    if (clean.includes('alexandria')) {
      return { familyCss: "'Alexandria', sans-serif", familyName: 'Alexandria', weight: pickWeight('900'), style, googleFamilyParam: 'Alexandria:wght@300;500;700;900', category: 'decorative' };
    }
    if (clean.includes('amiriqu')) {
      return { familyCss: "'Amiri Quran', serif", familyName: 'Amiri Quran', weight: '400', style: 'normal', googleFamilyParam: 'Amiri+Quran', category: 'naskh' };
    }
    if (clean.includes('amiri')) {
      return { familyCss: "'Amiri', serif", familyName: 'Amiri', weight: pickWeight('700'), style, googleFamilyParam: 'Amiri:ital,wght@0,400;0,700;1,700', category: 'naskh' };
    }
    if (clean.includes('cairoplay')) {
      return { familyCss: "'Cairo Play', sans-serif", familyName: 'Cairo Play', weight: pickWeight('700'), style, googleFamilyParam: 'Cairo+Play:wght@500;700;900', category: 'modern' };
    }
    if (clean.includes('changa')) {
      const w = pickWeight('700') === '900' ? '800' : pickWeight('700');
      return { familyCss: "'Changa', sans-serif", familyName: 'Changa', weight: w, style, googleFamilyParam: 'Changa:wght@400;600;700;800', category: 'modern' };
    }
    if (clean.includes('tajawal')) {
      return { familyCss: "'Tajawal', sans-serif", familyName: 'Tajawal', weight: pickWeight('800'), style, googleFamilyParam: 'Tajawal:wght@400;500;700;800;900', category: 'modern' };
    }
    if (clean.includes('almarai')) {
      return { familyCss: "'Almarai', sans-serif", familyName: 'Almarai', weight: '800', style: 'normal', googleFamilyParam: 'Almarai:wght@400;700;800', category: 'modern' };
    }
    if (clean.includes('readex')) {
      return { familyCss: "'Readex Pro', sans-serif", familyName: 'Readex Pro', weight: pickWeight('700'), style, googleFamilyParam: 'Readex+Pro:wght@400;500;700', category: 'modern' };
    }
    // 50 Newly Added Fonts (Arabic Artistic/Modern + Luxury Wedding Script + Royal Serif/Monogram + Laser Stencil/Signage)
    if (clean.includes('notosansarabic')) {
      return { familyCss: "'Noto Sans Arabic', sans-serif", familyName: 'Noto Sans Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'Noto+Sans+Arabic:wght@400;700;900', category: 'modern' };
    }
    if (clean.includes('beiruti')) {
      return { familyCss: "'Beiruti', sans-serif", familyName: 'Beiruti', weight: pickWeight('700'), style, googleFamilyParam: 'Beiruti:wght@400;700;900', category: 'modern' };
    }
    if (clean.includes('fustat')) {
      const w = pickWeight('700') === '900' ? '800' : pickWeight('700');
      return { familyCss: "'Fustat', sans-serif", familyName: 'Fustat', weight: w, style, googleFamilyParam: 'Fustat:wght@400;700;800', category: 'modern' };
    }
    if (clean.includes('jomhuria')) {
      return { familyCss: "'Jomhuria', serif", familyName: 'Jomhuria', weight: '400', style: 'normal', googleFamilyParam: 'Jomhuria', category: 'decorative' };
    }
    if (clean.includes('ruwudu')) {
      const w = pickWeight('700') === '400' ? '400' : '700';
      return { familyCss: "'Ruwudu', serif", familyName: 'Ruwudu', weight: w, style: 'normal', googleFamilyParam: 'Ruwudu:wght@400;700', category: 'naskh' };
    }
    if (clean.includes('oi-regular') || /^oi(?:[-.\s]|$)/i.test(rawLower.trim()) || raw.includes('أو آي')) {
      return { familyCss: "'Oi', serif", familyName: 'Oi', weight: '400', style: 'normal', googleFamilyParam: 'Oi', category: 'decorative' };
    }
    if (clean.includes('rubikbubbles')) {
      return { familyCss: "'Rubik Bubbles', cursive", familyName: 'Rubik Bubbles', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Bubbles', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikdoodleshadow')) {
      return { familyCss: "'Rubik Doodle Shadow', cursive", familyName: 'Rubik Doodle Shadow', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Doodle+Shadow', category: 'hand', supportsArabic: false };
    }
    if (clean.includes('rubikmoonrocks')) {
      return { familyCss: "'Rubik Moonrocks', cursive", familyName: 'Rubik Moonrocks', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Moonrocks', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikglitch')) {
      return { familyCss: "'Rubik Glitch', cursive", familyName: 'Rubik Glitch', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Glitch', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikvinyl')) {
      return { familyCss: "'Rubik Vinyl', cursive", familyName: 'Rubik Vinyl', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Vinyl', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikwetpaint')) {
      return { familyCss: "'Rubik Wet Paint', cursive", familyName: 'Rubik Wet Paint', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Wet+Paint', category: 'hand', supportsArabic: false };
    }
    if (clean.includes('rubikgemstones')) {
      return { familyCss: "'Rubik Gemstones', cursive", familyName: 'Rubik Gemstones', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Gemstones', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubiklines')) {
      return { familyCss: "'Rubik Lines', cursive", familyName: 'Rubik Lines', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Lines', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikdistressed')) {
      return { familyCss: "'Rubik Distressed', cursive", familyName: 'Rubik Distressed', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Distressed', category: 'hand', supportsArabic: false };
    }
    if (clean.includes('rubikburned')) {
      return { familyCss: "'Rubik Burned', cursive", familyName: 'Rubik Burned', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Burned', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('alexbrush')) {
      return { familyCss: "'Alex Brush', cursive", familyName: 'Alex Brush', weight: '400', style: 'normal', googleFamilyParam: 'Alex+Brush', category: 'script', supportsArabic: false };
    }
    if (clean.includes('allura')) {
      return { familyCss: "'Allura', cursive", familyName: 'Allura', weight: '400', style: 'normal', googleFamilyParam: 'Allura', category: 'script', supportsArabic: false };
    }
    if (clean.includes('dancingscript')) {
      return { familyCss: "'Dancing Script', cursive", familyName: 'Dancing Script', weight: '700', style: 'normal', googleFamilyParam: 'Dancing+Script:wght@700', category: 'script', supportsArabic: false };
    }
    if (clean.includes('pacifico')) {
      return { familyCss: "'Pacifico', cursive", familyName: 'Pacifico', weight: '400', style: 'normal', googleFamilyParam: 'Pacifico', category: 'script', supportsArabic: false };
    }
    if (clean.includes('parisienne')) {
      return { familyCss: "'Parisienne', cursive", familyName: 'Parisienne', weight: '400', style: 'normal', googleFamilyParam: 'Parisienne', category: 'script', supportsArabic: false };
    }
    if (clean.includes('sacramento')) {
      return { familyCss: "'Sacramento', cursive", familyName: 'Sacramento', weight: '400', style: 'normal', googleFamilyParam: 'Sacramento', category: 'script', supportsArabic: false };
    }
    if (clean.includes('satisfy')) {
      return { familyCss: "'Satisfy', cursive", familyName: 'Satisfy', weight: '400', style: 'normal', googleFamilyParam: 'Satisfy', category: 'script', supportsArabic: false };
    }
    if (clean.includes('kaushanscript')) {
      return { familyCss: "'Kaushan Script', cursive", familyName: 'Kaushan Script', weight: '400', style: 'normal', googleFamilyParam: 'Kaushan+Script', category: 'script', supportsArabic: false };
    }
    if (clean.includes('lobster')) {
      return { familyCss: "'Lobster', cursive", familyName: 'Lobster', weight: '400', style: 'normal', googleFamilyParam: 'Lobster', category: 'script', supportsArabic: false };
    }
    if (clean.includes('cookie')) {
      return { familyCss: "'Cookie', cursive", familyName: 'Cookie', weight: '400', style: 'normal', googleFamilyParam: 'Cookie', category: 'script', supportsArabic: false };
    }
    if (clean.includes('yellowtail')) {
      return { familyCss: "'Yellowtail', cursive", familyName: 'Yellowtail', weight: '400', style: 'normal', googleFamilyParam: 'Yellowtail', category: 'script', supportsArabic: false };
    }
    if (clean.includes('playfairdisplay')) {
      return { familyCss: "'Playfair Display', serif", familyName: 'Playfair Display', weight: '700', style, googleFamilyParam: 'Playfair+Display:ital,wght@0,700;1,700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('cinzeldecorative')) {
      return { familyCss: "'Cinzel Decorative', serif", familyName: 'Cinzel Decorative', weight: '700', style: 'normal', googleFamilyParam: 'Cinzel+Decorative:wght@700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('cinzel')) {
      return { familyCss: "'Cinzel', serif", familyName: 'Cinzel', weight: '700', style: 'normal', googleFamilyParam: 'Cinzel:wght@700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('bodonimoda')) {
      return { familyCss: "'Bodoni Moda', serif", familyName: 'Bodoni Moda', weight: '700', style: 'normal', googleFamilyParam: 'Bodoni+Moda:wght@700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('abrilfatface')) {
      return { familyCss: "'Abril Fatface', serif", familyName: 'Abril Fatface', weight: '400', style: 'normal', googleFamilyParam: 'Abril+Fatface', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('cormorantgaramond')) {
      return { familyCss: "'Cormorant Garamond', serif", familyName: 'Cormorant Garamond', weight: '700', style: 'normal', googleFamilyParam: 'Cormorant+Garamond:wght@700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('alfaslabone')) {
      return { familyCss: "'Alfa Slab One', serif", familyName: 'Alfa Slab One', weight: '400', style: 'normal', googleFamilyParam: 'Alfa+Slab+One', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('yesevaone')) {
      return { familyCss: "'Yeseva One', serif", familyName: 'Yeseva One', weight: '400', style: 'normal', googleFamilyParam: 'Yeseva+One', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('uncialantiqua')) {
      return { familyCss: "'Uncial Antiqua', serif", familyName: 'Uncial Antiqua', weight: '400', style: 'normal', googleFamilyParam: 'Uncial+Antiqua', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('blackopsone')) {
      return { familyCss: "'Black Ops One', sans-serif", familyName: 'Black Ops One', weight: '400', style: 'normal', googleFamilyParam: 'Black+Ops+One', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('allertastencil')) {
      return { familyCss: "'Allerta Stencil', sans-serif", familyName: 'Allerta Stencil', weight: '400', style: 'normal', googleFamilyParam: 'Allerta+Stencil', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('bebasneue')) {
      return { familyCss: "'Bebas Neue', sans-serif", familyName: 'Bebas Neue', weight: '400', style: 'normal', googleFamilyParam: 'Bebas+Neue', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('anton')) {
      return { familyCss: "'Anton', sans-serif", familyName: 'Anton', weight: '400', style: 'normal', googleFamilyParam: 'Anton', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('orbitron')) {
      return { familyCss: "'Orbitron', sans-serif", familyName: 'Orbitron', weight: '700', style: 'normal', googleFamilyParam: 'Orbitron:wght@700', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('oswald')) {
      return { familyCss: "'Oswald', sans-serif", familyName: 'Oswald', weight: '700', style: 'normal', googleFamilyParam: 'Oswald:wght@700', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('fredoka')) {
      return { familyCss: "'Fredoka', sans-serif", familyName: 'Fredoka', weight: '700', style: 'normal', googleFamilyParam: 'Fredoka:wght@700', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('bangers')) {
      return { familyCss: "'Bangers', cursive", familyName: 'Bangers', weight: '400', style: 'normal', googleFamilyParam: 'Bangers', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('rubik')) {
      return { familyCss: "'Rubik', sans-serif", familyName: 'Rubik', weight: pickWeight('900'), style, googleFamilyParam: 'Rubik:ital,wght@0,500;0,700;0,900;1,700', category: 'modern' };
    }
    if (clean.includes('mada')) {
      return { familyCss: "'Mada', sans-serif", familyName: 'Mada', weight: pickWeight('900'), style, googleFamilyParam: 'Mada:wght@500;700;900', category: 'modern' };
    }
    if (clean.includes('ibmplex')) {
      return { familyCss: "'IBM Plex Sans Arabic', sans-serif", familyName: 'IBM Plex Sans Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'IBM+Plex+Sans+Arabic:wght@400;500;700', category: 'modern' };
    }
    if (clean.includes('vazirmatn') || raw.includes('وزيرستان')) {
      return { familyCss: "'Vazirmatn', sans-serif", familyName: 'Vazirmatn', weight: pickWeight('900'), style, googleFamilyParam: 'Vazirmatn:wght@500;700;900', category: 'modern' };
    }
    if (clean.includes('zain') || raw.includes('زين')) {
      const w = pickWeight('700') === '900' ? '800' : pickWeight('700');
      return { familyCss: "'Zain', sans-serif", familyName: 'Zain', weight: w, style, googleFamilyParam: 'Zain:wght@400;700;800', category: 'decorative' };
    }
    return { familyCss: "'Cairo', sans-serif", familyName: 'Cairo', weight: pickWeight('700'), style, googleFamilyParam: 'Cairo:wght@300;400;600;700;800;900', category: 'modern' };
  }

  static resolveFontFamily(fontFile: string): string {
    return this.resolveFontSpec(fontFile).familyCss;
  }

  /**
   * حساب مواضع الكلمات العربية من اليمين لليسار بدقة هندسية لمنع تداخل الكلمات أو ذيول الحروف (Swashes) نهائياً
   */
  static layoutArabicWordsNonOverlapping(
    rawText: string,
    spec: ResolvedArabicFontSpec,
    fontSizeMm: number,
    wordSpacingMm: number = 4
  ): { word: string; xMm: number; widthMm: number }[] {
    const clean = String(rawText || '').trim() || 'أكسيس لاب';
    const isPureLtr = !/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(clean);
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= 1) {
      return [{ word: clean, xMm: 0, widthMm: fontSizeMm * 1.8 }];
    }

    const minGapMm =
      fontSizeMm < 14
        ? Math.max(fontSizeMm * 0.14, Math.min(Number(wordSpacingMm ?? 2.2), fontSizeMm * 0.32))
        : Math.max(1.5, Number(wordSpacingMm ?? 4), fontSizeMm * 0.16);
    const wordBoxes: { word: string; leftExtMm: number; rightExtMm: number; spanMm: number }[] = [];

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const refPx = 100;
        ctx.direction = isPureLtr ? 'ltr' : 'rtl';
        ctx.textAlign = 'center';
        ctx.font = `${spec.style} ${spec.weight} ${refPx}px ${spec.familyCss}`;
        for (const w of words) {
          const m = ctx.measureText(w);
          const halfAdv = (m.width || refPx * w.length * 0.52) / 2;
          const leftPx =
            m.actualBoundingBoxLeft !== undefined ? Math.max(halfAdv, Math.abs(m.actualBoundingBoxLeft)) : halfAdv;
          const rightPx =
            m.actualBoundingBoxRight !== undefined ? Math.max(halfAdv, Math.abs(m.actualBoundingBoxRight)) : halfAdv;
          const leftExtMm = (leftPx / refPx) * fontSizeMm;
          const rightExtMm = (rightPx / refPx) * fontSizeMm;
          wordBoxes.push({
            word: w,
            leftExtMm,
            rightExtMm,
            spanMm: leftExtMm + rightExtMm,
          });
        }
      }
    }

    if (wordBoxes.length === 0) {
      for (const w of words) {
        const span = Math.max(fontSizeMm * 0.65, w.length * fontSizeMm * 0.55);
        wordBoxes.push({ word: w, leftExtMm: span / 2, rightExtMm: span / 2, spanMm: span });
      }
    }

    const totalRunWidthMm =
      wordBoxes.reduce((acc, b) => acc + b.spanMm, 0) + (wordBoxes.length - 1) * minGapMm;

    const positioned: { word: string; xMm: number; widthMm: number }[] = [];
    if (isPureLtr) {
      let cursorLeftEdgeMm = -totalRunWidthMm / 2;
      for (const box of wordBoxes) {
        const anchorXMm = cursorLeftEdgeMm + box.leftExtMm;
        positioned.push({
          word: box.word,
          xMm: Number(anchorXMm.toFixed(2)),
          widthMm: Number(box.spanMm.toFixed(2)),
        });
        cursorLeftEdgeMm += box.spanMm + minGapMm;
      }
      return positioned;
    }

    // Place Arabic/RTL words from Right (+totalRunWidthMm / 2) to Left (-totalRunWidthMm / 2)
    let cursorRightEdgeMm = totalRunWidthMm / 2;
    for (const box of wordBoxes) {
      const anchorXMm = cursorRightEdgeMm - box.rightExtMm;
      positioned.push({
        word: box.word,
        xMm: Number(anchorXMm.toFixed(2)),
        widthMm: Number(box.spanMm.toFixed(2)),
      });
      cursorRightEdgeMm -= box.spanMm + minGapMm;
    }

    return positioned;
  }

  /**
   * توليد عناصر SVG <text> للكلمات العربية المتصلة بدون أي تداخل بين الحروف أو الكلمات وبسماكة خط ثابتة (Hairline)
   */
  static buildNonOverlappingArabicSvgText(
    rawText: string,
    spec: ResolvedArabicFontSpec,
    effectiveFontSizeMm: number,
    centerYOffsetMm: number,
    textColor: string,
    layerName: string,
    wordSpacingMm: number = 4,
    shiftXMm: number = 0,
    shiftYMm: number = 0
  ): string {
    const wordLayouts = this.layoutArabicWordsNonOverlapping(
      rawText,
      spec,
      effectiveFontSizeMm,
      wordSpacingMm
    );
    const finalY = centerYOffsetMm + shiftYMm;
    const commonAttrs = `y="${finalY.toFixed(2)}" font-size="${effectiveFontSizeMm.toFixed(2)}" font-family="${spec.familyCss}" font-weight="${spec.weight}" font-style="${spec.style}" text-anchor="middle" dominant-baseline="central" direction="rtl" unicode-bidi="plaintext" fill="#121212" stroke="${textColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" style="paint-order: stroke fill; font-kerning: normal; font-variant-ligatures: common-ligatures contextual; font-feature-settings: 'liga' 1, 'calt' 1, 'curs' 1, 'rlig' 1, 'kern' 1, 'mkmk' 1;" data-layer="${layerName}"`;

    const escapeSvgXml = (str: string) =>
      String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    return wordLayouts
      .map((item) => `<text x="${(item.xMm + shiftXMm).toFixed(2)}" ${commonAttrs}>${escapeSvgXml(item.word)}</text>`)
      .join('\n        ');
  }

  /**
   * حساب المساحة الآمنة القصوى للنص داخل الشكل الهندسي لمنع خروج الخط خارج حدود الإطار نهائياً
   */
  static computeSafeShapeTextBounds(
    shapeKind: 'oval' | 'circle' | 'roundRect' | 'hexagon' | 'contour' | 'hoop' | 'rectangle' | 'none',
    w: number,
    h: number,
    insetMm: number,
    topHoleClearenceMm: number = 0
  ): { maxW: number; maxH: number; centerYOffsetMm: number } {
    const safeInset = Math.max(3, insetMm);
    const innerW = Math.max(18, w - safeInset * 2);
    const innerH = Math.max(14, h - safeInset * 2 - topHoleClearenceMm);
    const centerYOffsetMm = topHoleClearenceMm > 0 ? topHoleClearenceMm * 0.45 : 0;

    if (shapeKind === 'circle' || shapeKind === 'oval' || shapeKind === 'hoop') {
      // Inscribed rectangle inside ellipse so corners of text never touch or cross curved walls
      return {
        maxW: Math.max(16, innerW * 0.82),
        maxH: Math.max(12, innerH * 0.72),
        centerYOffsetMm,
      };
    }
    if (shapeKind === 'hexagon') {
      return {
        maxW: Math.max(16, innerW * 0.76),
        maxH: Math.max(12, innerH * 0.76),
        centerYOffsetMm,
      };
    }
    if (shapeKind === 'contour' || shapeKind === 'none') {
      return {
        maxW: Math.max(24, w - safeInset * 2),
        maxH: Math.max(16, h - safeInset * 2 - topHoleClearenceMm),
        centerYOffsetMm,
      };
    }
    // rectangle / roundRect
    return {
      maxW: Math.max(16, innerW * 0.88),
      maxH: Math.max(12, innerH * 0.82),
      centerYOffsetMm,
    };
  }

  /**
   * تحويل النص العربي المتصل إلى مسارات فيكتور حقيقية (SVG Path + DXF Polylines)
   * مع تحجيم تلقائي ذكي لضمان عدم خروج النص خارج حدود الشكل إطلاقاً وعدم اختفائه عند التصدير
   */
  static traceArabicTextToVector(
    rawText: string,
    fontOption: string,
    requestedFontSizeMm: number,
    maxWidthMm: number,
    maxHeightMm: number,
    centerYOffsetMm: number = 0,
    weldStrokeMm: number = 0,
    wordSpacingMm: number = 4
  ): TracedArabicVectorResult {
    const text = String(rawText || '').trim() || 'أكسيس لاب';
    const isPureLtrText = !/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
    const spec = this.resolveFontSpec(fontOption);
    const cacheKey = `v8|${text}|${spec.familyName}|${spec.weight}|${spec.style}|${requestedFontSizeMm.toFixed(1)}|${maxWidthMm.toFixed(1)}|${maxHeightMm.toFixed(1)}|${centerYOffsetMm.toFixed(1)}|${weldStrokeMm.toFixed(2)}|${wordSpacingMm.toFixed(1)}`;

    let isFontLoaded = false;
    if (typeof document !== 'undefined') {
      ensureGoogleFontStylesheet(spec.googleFamilyParam);
      if ('fonts' in document) {
        try {
          isFontLoaded = document.fonts.check(`${spec.style} ${spec.weight} 36px ${spec.familyCss}`, text);
        } catch {
          isFontLoaded = false;
        }
      }
    }

    if (isFontLoaded) {
      const cached = arabicVectorCache.get(cacheKey);
      if (cached) return cached;
    }

    if (typeof document === 'undefined') {
      const fallbackFit = Math.min(requestedFontSizeMm, maxHeightMm * 0.75);
      const fallback: TracedArabicVectorResult = {
        svgPathD: '',
        dxfPolylines: [],
        fittedFontSizeMm: fallbackFit,
        maxAllowableFontSizeMm: Number((maxHeightMm * 0.78).toFixed(1)),
        inkWidthMm: maxWidthMm * 0.7,
        inkHeightMm: maxHeightMm * 0.5,
      };
      return fallback;
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      const fallbackFit = Math.min(requestedFontSizeMm, maxHeightMm * 0.75);
      return {
        svgPathD: '',
        dxfPolylines: [],
        fittedFontSizeMm: fallbackFit,
        maxAllowableFontSizeMm: Number((maxHeightMm * 0.78).toFixed(1)),
        inkWidthMm: maxWidthMm * 0.7,
        inkHeightMm: maxHeightMm * 0.5,
      };
    }

    // High-resolution sub-pixel rendering (14 px/mm) for crisp straight stems & smooth curves
    const pxPerMm = 14.0;

    const renderWordsAtFontSize = (targetFontSizeMm: number) => {
      const bPxSize = Math.max(52, Math.round(targetFontSizeMm * pxPerMm));
      const fString = `${spec.style} ${spec.weight} ${bPxSize}px ${spec.familyCss}`;
      const wLayouts = this.layoutArabicWordsNonOverlapping(
        text,
        spec,
        targetFontSizeMm,
        wordSpacingMm
      );

      let spanMm = targetFontSizeMm * text.length * 0.65;
      if (wLayouts.length > 0) {
        let minWE = Infinity;
        let maxWE = -Infinity;
        for (const item of wLayouts) {
          minWE = Math.min(minWE, item.xMm - item.widthMm / 2);
          maxWE = Math.max(maxWE, item.xMm + item.widthMm / 2);
        }
        spanMm = Math.max(20, maxWE - minWE);
      }

      const estW = Math.max(220, Math.ceil(spanMm * pxPerMm + bPxSize * 2.0));
      const estH = Math.max(150, Math.ceil(bPxSize * 2.6));
      canvas.width = Math.min(3800, estW);
      canvas.height = Math.min(1250, estH);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.direction = isPureLtrText ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = fString;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineCap = 'round';

      const cX = canvas.width / 2;
      const cY = canvas.height / 2;

      for (const item of wLayouts) {
        const wordX = cX + item.xMm * pxPerMm;
        if (weldStrokeMm > 0) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1.2, weldStrokeMm * pxPerMm);
          ctx.strokeText(item.word, wordX, cY);
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillText(item.word, wordX, cY);
      }

      const imgObj = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const dArr = imgObj.data;
      const cW = canvas.width;
      const cH = canvas.height;

      let mnX = cW;
      let mnY = cH;
      let mxX = 0;
      let mxY = 0;
      let foundInk = false;

      for (let y = 0; y < cH; y++) {
        const rowOff = y * cW * 4;
        for (let x = 0; x < cW; x++) {
          if (dArr[rowOff + x * 4 + 3] > 80) {
            if (x < mnX) mnX = x;
            if (x > mxX) mxX = x;
            if (y < mnY) mnY = y;
            if (y > mxY) mxY = y;
            foundInk = true;
          }
        }
      }

      return { dArr, cW, cH, mnX, mnY, mxX, mxY, foundInk };
    };

    let pass = renderWordsAtFontSize(requestedFontSizeMm);

    if (!pass.foundInk) {
      return {
        svgPathD: '',
        dxfPolylines: [],
        fittedFontSizeMm: Math.min(requestedFontSizeMm, maxHeightMm * 0.7),
        maxAllowableFontSizeMm: Number((maxHeightMm * 0.75).toFixed(1)),
        inkWidthMm: maxWidthMm * 0.6,
        inkHeightMm: maxHeightMm * 0.4,
      };
    }

    const rawInkWidthPx = Math.max(4, pass.mxX - pass.mnX + 1);
    const rawInkHeightPx = Math.max(4, pass.mxY - pass.mnY + 1);
    const rawInkWidthMm = rawInkWidthPx / pxPerMm;
    const rawInkHeightMm = rawInkHeightPx / pxPerMm;

    const scaleW = maxWidthMm / rawInkWidthMm;
    const scaleH = maxHeightMm / rawInkHeightMm;
    const maxScaleFactor = Math.min(scaleW, scaleH);
    const minFontFloorMm = Math.min(requestedFontSizeMm, maxHeightMm < 18 ? 4.5 : 8);
    const maxAllowableFontSizeMm = Number(Math.max(minFontFloorMm, requestedFontSizeMm * maxScaleFactor).toFixed(1));
    const initialFitFactor = Math.min(1, maxScaleFactor);
    let fittedFontSizeMm = Number((requestedFontSizeMm * initialFitFactor).toFixed(2));

    // Re-render at exact fittedFontSizeMm if clamped so wordSpacingMm & glyph layout match generateTextContourOffset 1:1
    if (initialFitFactor < 0.995 && fittedFontSizeMm >= minFontFloorMm) {
      const secondPass = renderWordsAtFontSize(fittedFontSizeMm);
      if (secondPass.foundInk) {
        pass = secondPass;
        // Guard against minimum word-gap or hinting metric shift pushing ink past maxWidthMm/maxHeightMm
        const p2W = Math.max(4, pass.mxX - pass.mnX + 1) / pxPerMm;
        const p2H = Math.max(4, pass.mxY - pass.mnY + 1) / pxPerMm;
        const overFactor = Math.min(maxWidthMm / p2W, maxHeightMm / p2H);
        if (overFactor < 0.98) {
          const thirdSize = Number(Math.max(3.8, fittedFontSizeMm * overFactor * 0.96).toFixed(2));
          if (thirdSize < fittedFontSizeMm - 0.1) {
            const thirdPass = renderWordsAtFontSize(thirdSize);
            if (thirdPass.foundInk) {
              pass = thirdPass;
              fittedFontSizeMm = thirdSize;
            }
          }
        }
      }
    }

    const data = pass.dArr;
    const cw = pass.cW;
    const ch = pass.cH;
    const minX = pass.mnX;
    const minY = pass.mnY;
    const maxX = pass.mxX;
    const maxY = pass.mxY;

    const finalInkWidthMm = Math.max(4, maxX - minX + 1) / pxPerMm;
    const finalInkHeightMm = Math.max(4, maxY - minY + 1) / pxPerMm;
    const mmPerPixel = 1 / pxPerMm;

    const inkCenterX = (minX + maxX) / 2;
    const inkCenterY = (minY + maxY) / 2;

    const x0 = Math.max(0, minX - 3);
    const y0 = Math.max(0, minY - 3);
    const x1 = Math.min(cw - 1, maxX + 3);
    const y1 = Math.min(ch - 1, maxY + 3);
    const gw = x1 - x0 + 1;
    const gh = y1 - y0 + 1;

    const alphaField = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      const py = y0 + gy;
      const rowOff = py * cw * 4;
      for (let gx = 0; gx < gw; gx++) {
        const px = x0 + gx;
        alphaField[gy * gw + gx] = data[rowOff + px * 4 + 3];
      }
    }

    const iso = 127.5;
    const interp = (a: number, b: number): number => {
      const diff = b - a;
      if (Math.abs(diff) < 1e-4) return 0.5;
      return Math.max(0.02, Math.min(0.98, (iso - a) / diff));
    };

    interface SubPixelSeg {
      startKey: string;
      endKey: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
    const segments: SubPixelSeg[] = [];

    for (let gy = 0; gy < gh - 1; gy++) {
      for (let gx = 0; gx < gw - 1; gx++) {
        const vTL = alphaField[gy * gw + gx];
        const vTR = alphaField[gy * gw + (gx + 1)];
        const vBR = alphaField[(gy + 1) * gw + (gx + 1)];
        const vBL = alphaField[(gy + 1) * gw + gx];

        const tl = vTL >= iso ? 1 : 0;
        const tr = vTR >= iso ? 1 : 0;
        const br = vBR >= iso ? 1 : 0;
        const bl = vBL >= iso ? 1 : 0;
        const state = (tl << 3) | (tr << 2) | (br << 1) | bl;
        if (state === 0 || state === 15) continue;

        const topX = gx + interp(vTL, vTR);
        const topY = gy;
        const topKey = `H:${gx},${gy}`;

        const rightX = gx + 1;
        const rightY = gy + interp(vTR, vBR);
        const rightKey = `V:${gx + 1},${gy}`;

        const botX = gx + interp(vBL, vBR);
        const botY = gy + 1;
        const botKey = `H:${gx},${gy + 1}`;

        const leftX = gx;
        const leftY = gy + interp(vTL, vBL);
        const leftKey = `V:${gx},${gy}`;

        switch (state) {
          case 1:
            segments.push({ startKey: leftKey, endKey: botKey, x1: leftX, y1: leftY, x2: botX, y2: botY });
            break;
          case 2:
            segments.push({ startKey: botKey, endKey: rightKey, x1: botX, y1: botY, x2: rightX, y2: rightY });
            break;
          case 3:
            segments.push({ startKey: leftKey, endKey: rightKey, x1: leftX, y1: leftY, x2: rightX, y2: rightY });
            break;
          case 4:
            segments.push({ startKey: rightKey, endKey: topKey, x1: rightX, y1: rightY, x2: topX, y2: topY });
            break;
          case 5:
            segments.push({ startKey: leftKey, endKey: topKey, x1: leftX, y1: leftY, x2: topX, y2: topY });
            segments.push({ startKey: rightKey, endKey: botKey, x1: rightX, y1: rightY, x2: botX, y2: botY });
            break;
          case 6:
            segments.push({ startKey: botKey, endKey: topKey, x1: botX, y1: botY, x2: topX, y2: topY });
            break;
          case 7:
            segments.push({ startKey: leftKey, endKey: topKey, x1: leftX, y1: leftY, x2: topX, y2: topY });
            break;
          case 8:
            segments.push({ startKey: topKey, endKey: leftKey, x1: topX, y1: topY, x2: leftX, y2: leftY });
            break;
          case 9:
            segments.push({ startKey: topKey, endKey: botKey, x1: topX, y1: topY, x2: botX, y2: botY });
            break;
          case 10:
            segments.push({ startKey: topKey, endKey: rightKey, x1: topX, y1: topY, x2: rightX, y2: rightY });
            segments.push({ startKey: botKey, endKey: leftKey, x1: botX, y1: botY, x2: leftX, y2: leftY });
            break;
          case 11:
            segments.push({ startKey: topKey, endKey: rightKey, x1: topX, y1: topY, x2: rightX, y2: rightY });
            break;
          case 12:
            segments.push({ startKey: rightKey, endKey: leftKey, x1: rightX, y1: rightY, x2: leftX, y2: leftY });
            break;
          case 13:
            segments.push({ startKey: rightKey, endKey: botKey, x1: rightX, y1: rightY, x2: botX, y2: botY });
            break;
          case 14:
            segments.push({ startKey: botKey, endKey: leftKey, x1: botX, y1: botY, x2: leftX, y2: leftY });
            break;
        }
      }
    }

    const startMap = new Map<string, number[]>();
    segments.forEach((seg, idx) => {
      const list = startMap.get(seg.startKey);
      if (list) list.push(idx);
      else startMap.set(seg.startKey, [idx]);
    });

    const used = new Uint8Array(segments.length);
    const dxfPolylines: [number, number][][] = [];
    const svgSubPaths: string[] = [];

    const perpDistMm = (pt: [number, number], a: [number, number], b: [number, number]): number => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) return Math.hypot(pt[0] - a[0], pt[1] - a[1]);
      return Math.abs((pt[0] - a[0]) * dy - (pt[1] - a[1]) * dx) / len;
    };

    const rdpRangeIndices = (
      pts: [number, number][],
      startI: number,
      endI: number,
      eps: number,
      outIndices: number[]
    ) => {
      const n = pts.length;
      const count = (endI - startI + n) % n;
      if (count <= 1) return;
      const pA = pts[startI];
      const pB = pts[endI];
      let maxD = -1;
      let maxIdx = -1;
      for (let step = 1; step < count; step++) {
        const idx = (startI + step) % n;
        const d = perpDistMm(pts[idx], pA, pB);
        if (d > maxD) {
          maxD = d;
          maxIdx = idx;
        }
      }
      if (maxD > eps && maxIdx !== -1) {
        rdpRangeIndices(pts, startI, maxIdx, eps, outIndices);
        outIndices.push(maxIdx);
        rdpRangeIndices(pts, maxIdx, endI, eps, outIndices);
      }
    };

    for (let i = 0; i < segments.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const chain: [number, number][] = [
        [segments[i].x1, segments[i].y1],
        [segments[i].x2, segments[i].y2],
      ];

      let currKey = segments[i].endKey;
      const originKey = segments[i].startKey;

      let guard = 0;
      while (guard++ < 18000) {
        if (currKey === originKey) break;
        const candidates = startMap.get(currKey);
        if (!candidates || candidates.length === 0) break;
        let nextIdx = -1;
        for (const cIdx of candidates) {
          if (!used[cIdx]) {
            nextIdx = cIdx;
            break;
          }
        }
        if (nextIdx === -1) break;
        used[nextIdx] = 1;
        currKey = segments[nextIdx].endKey;
        chain.push([segments[nextIdx].x2, segments[nextIdx].y2]);
      }

      if (chain.length < 6) continue;
      if (currKey === originKey && chain.length > 3) {
        chain.pop();
      }

      const mmLoop: [number, number][] = chain.map(([gx, gy]) => {
        const px = x0 + gx;
        const py = y0 + gy;
        const mx = (px - inkCenterX) * mmPerPixel;
        const my = (py - inkCenterY) * mmPerPixel + centerYOffsetMm;
        return [mx, my];
      });

      const loopLen = mmLoop.length;
      const win = Math.min(5, Math.max(2, Math.floor(loopLen / 18)));
      const winLocal = 2;
      const cornerCos = new Float32Array(loopLen);
      const localCos = new Float32Array(loopLen);
      for (let k = 0; k < loopLen; k++) {
        const pPrev = mmLoop[(k - win + loopLen) % loopLen];
        const pCurr = mmLoop[k];
        const pNext = mmLoop[(k + win) % loopLen];
        const v1x = pCurr[0] - pPrev[0], v1y = pCurr[1] - pPrev[1];
        const v2x = pNext[0] - pCurr[0], v2y = pNext[1] - pCurr[1];
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        cornerCos[k] = l1 > 1e-4 && l2 > 1e-4 ? (v1x * v2x + v1y * v2y) / (l1 * l2) : 1;

        const pPrevL = mmLoop[(k - winLocal + loopLen) % loopLen];
        const pNextL = mmLoop[(k + winLocal) % loopLen];
        const lv1x = pCurr[0] - pPrevL[0], lv1y = pCurr[1] - pPrevL[1];
        const lv2x = pNextL[0] - pCurr[0], lv2y = pNextL[1] - pCurr[1];
        const ll1 = Math.hypot(lv1x, lv1y), ll2 = Math.hypot(lv2x, lv2y);
        localCos[k] = ll1 > 1e-4 && ll2 > 1e-4 ? (lv1x * lv2x + lv1y * lv2y) / (ll1 * ll2) : 1;
      }

      const isSharpCorner = new Uint8Array(loopLen);
      const sharpCornerIndices: number[] = [];
      for (let k = 0; k < loopLen; k++) {
        const cVal = cornerCos[k];
        // Detect sharp corners accurately even on narrow glyph stem caps
        if (cVal < 0.78 && localCos[k] < 0.90) {
          let isLocalMin = true;
          for (let d = -win; d <= win; d++) {
            if (d !== 0 && cornerCos[(k + d + loopLen) % loopLen] < cVal) {
              isLocalMin = false;
              break;
            }
          }
          if (isLocalMin) {
            isSharpCorner[k] = 1;
            sharpCornerIndices.push(k);
          }
        }
      }

      // Corner-pinned shrinkage-free Taubin smoothing (pins sharp corners with effW = 0 while smoothing curves)
      let smoothed = mmLoop;
      const taubinWeights = [0.48, -0.50, 0.48, -0.50, 0.46, -0.47];
      for (const w of taubinWeights) {
        const nextPts: [number, number][] = [];
        for (let k = 0; k < loopLen; k++) {
          const prev = smoothed[(k - 1 + loopLen) % loopLen];
          const curr = smoothed[k];
          const next = smoothed[(k + 1) % loopLen];
          const effW = isSharpCorner[k] ? 0 : w;
          const avgX = 0.5 * (prev[0] + next[0]);
          const avgY = 0.5 * (prev[1] + next[1]);
          nextPts.push([
            curr[0] + effW * (avgX - curr[0]),
            curr[1] + effW * (avgY - curr[1]),
          ]);
        }
        smoothed = nextPts;
      }

      // Fine closed-loop Ramer-Douglas-Peucker seeded at sharp corners (0.024mm preserves tight curves like inner hole of 9)
      const rdpEps = 0.024;
      let anchors = [...sharpCornerIndices];
      if (anchors.length < 2) {
        const idx0 = sharpCornerIndices[0] ?? 0;
        let oppIdx = (idx0 + Math.floor(loopLen / 2)) % loopLen;
        let maxDist = -1;
        for (let k = 0; k < loopLen; k++) {
          const d = Math.hypot(smoothed[k][0] - smoothed[idx0][0], smoothed[k][1] - smoothed[idx0][1]);
          if (d > maxDist) {
            maxDist = d;
            oppIdx = k;
          }
        }
        anchors = idx0 < oppIdx ? [idx0, oppIdx] : [oppIdx, idx0];
      }

      let keptIndices: number[] = [];
      for (let a = 0; a < anchors.length; a++) {
        const sIdx = anchors[a];
        const eIdx = anchors[(a + 1) % anchors.length];
        keptIndices.push(sIdx);
        rdpRangeIndices(smoothed, sIdx, eIdx, rdpEps, keptIndices);
      }

      // Consolidate only genuinely collinear straight spans (maxDev <= 0.018mm, cosTurn > 0.998)
      let changed = true;
      while (changed && keptIndices.length > 3) {
        changed = false;
        const mLen = keptIndices.length;
        for (let k = 0; k < mLen; k++) {
          const idxPrev = keptIndices[(k - 1 + mLen) % mLen];
          const idxCurr = keptIndices[k];
          const idxNext = keptIndices[(k + 1) % mLen];
          if (isSharpCorner[idxCurr]) continue;

          const pPrev = smoothed[idxPrev];
          const pCurr = smoothed[idxCurr];
          const pNext = smoothed[idxNext];
          const v1x = pCurr[0] - pPrev[0], v1y = pCurr[1] - pPrev[1];
          const v2x = pNext[0] - pCurr[0], v2y = pNext[1] - pCurr[1];
          const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
          const cosTurn = l1 > 1e-4 && l2 > 1e-4 ? (v1x * v2x + v1y * v2y) / (l1 * l2) : 1;

          if (cosTurn > 0.998) {
            const count = (idxNext - idxPrev + loopLen) % loopLen;
            let maxDev = 0;
            for (let step = 1; step < count; step++) {
              const testIdx = (idxPrev + step) % loopLen;
              const d = perpDistMm(smoothed[testIdx], pPrev, pNext);
              if (d > maxDev) maxDev = d;
            }
            if (maxDev <= 0.018) {
              keptIndices.splice(k, 1);
              changed = true;
              break;
            }
          }
        }
      }

      if (keptIndices.length < 3) continue;

      const K = keptIndices.length;
      const dxfLoopPts: [number, number][] = [];
      let svgPathCmds = `M ${smoothed[keptIndices[0]][0].toFixed(2)} ${smoothed[keptIndices[0]][1].toFixed(2)}`;

      for (let k = 0; k < K; k++) {
        const iA = keptIndices[k];
        const iB = keptIndices[(k + 1) % K];
        const pA = smoothed[iA];
        const pB = smoothed[iB];
        const chordL = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);

        const spanSteps = (iB - iA + loopLen) % loopLen;
        let maxSpanDev = 0;
        for (let s = 1; s < spanSteps; s++) {
          const d = perpDistMm(smoothed[(iA + s) % loopLen], pA, pB);
          if (d > maxSpanDev) maxSpanDev = d;
        }

        // Check both fine contour sharp-corner flags AND kept-polygon junction angle to eliminate stem-end spikes
        const pPrevKept = smoothed[keptIndices[(k - 1 + K) % K]];
        const pNextKept = smoothed[keptIndices[(k + 2) % K]];
        const inDx = pA[0] - pPrevKept[0], inDy = pA[1] - pPrevKept[1];
        const chDx = pB[0] - pA[0], chDy = pB[1] - pA[1];
        const outDx = pNextKept[0] - pB[0], outDy = pNextKept[1] - pB[1];
        const inLen = Math.hypot(inDx, inDy);
        const outLen = Math.hypot(outDx, outDy);
        const cosAtA = inLen > 1e-4 && chordL > 1e-4 ? (inDx * chDx + inDy * chDy) / (inLen * chordL) : 1;
        const cosAtB = chordL > 1e-4 && outLen > 1e-4 ? (chDx * outDx + chDy * outDy) / (chordL * outLen) : 1;

        const cornerAtA = isSharpCorner[iA] === 1 || cosAtA < 0.72;
        const cornerAtB = isSharpCorner[iB] === 1 || cosAtB < 0.72;
        const isStraightSpan =
          maxSpanDev <= 0.028 ||
          (cornerAtA && cornerAtB && maxSpanDev <= 0.048) ||
          chordL < 0.25;

        if (isStraightSpan) {
          // Exact straight line segment — eliminates Bezier overshoot loops on short flat stem ends
          dxfLoopPts.push([Number(pA[0].toFixed(3)), Number(pA[1].toFixed(3))]);
          svgPathCmds += ` L ${pB[0].toFixed(2)} ${pB[1].toFixed(2)}`;
        } else {
          // Smooth curve span: push dense smoothed points for DXF arc-bulge fitting
          dxfLoopPts.push([Number(pA[0].toFixed(3)), Number(pA[1].toFixed(3))]);
          for (let s = 1; s < spanSteps; s++) {
            const pt = smoothed[(iA + s) % loopLen];
            const prev = dxfLoopPts[dxfLoopPts.length - 1];
            if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= 0.11) {
              dxfLoopPts.push([Number(pt[0].toFixed(3)), Number(pt[1].toFixed(3))]);
            }
          }

          // Chord-clamped Catmull-Rom Cubic Bezier (strictly bounded <= 0.33 * chordL so tangents never spike)
          const p0 = cornerAtA ? pA : pPrevKept;
          const p3 = cornerAtB ? pB : pNextKept;
          const maxHandle = chordL * 0.33;
          const dirX = chordL > 1e-5 ? chDx / chordL : 0;
          const dirY = chordL > 1e-5 ? chDy / chordL : 0;

          let h1x = (pB[0] - p0[0]) * 0.18;
          let h1y = (pB[1] - p0[1]) * 0.18;
          const h1Len = Math.hypot(h1x, h1y);
          if (h1Len > maxHandle && h1Len > 1e-5) {
            const s1 = maxHandle / h1Len;
            h1x *= s1;
            h1y *= s1;
          }
          if (h1x * dirX + h1y * dirY < 0) {
            h1x = chDx * 0.22;
            h1y = chDy * 0.22;
          }

          let h2x = -(p3[0] - pA[0]) * 0.18;
          let h2y = -(p3[1] - pA[1]) * 0.18;
          const h2Len = Math.hypot(h2x, h2y);
          if (h2Len > maxHandle && h2Len > 1e-5) {
            const s2 = maxHandle / h2Len;
            h2x *= s2;
            h2y *= s2;
          }
          if (h2x * -dirX + h2y * -dirY < 0) {
            h2x = -chDx * 0.22;
            h2y = -chDy * 0.22;
          }

          const c1x = pA[0] + h1x;
          const c1y = pA[1] + h1y;
          const c2x = pB[0] + h2x;
          const c2y = pB[1] + h2y;
          svgPathCmds += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${pB[0].toFixed(2)} ${pB[1].toFixed(2)}`;
        }
      }

      svgPathCmds += ' Z';
      if (dxfLoopPts.length >= 3) {
        dxfPolylines.push(dxfLoopPts);
        svgSubPaths.push(svgPathCmds);
      }
    }

    const result: TracedArabicVectorResult = {
      svgPathD: svgSubPaths.join(' '),
      dxfPolylines,
      fittedFontSizeMm,
      maxAllowableFontSizeMm,
      inkWidthMm: Number(finalInkWidthMm.toFixed(2)),
      inkHeightMm: Number(finalInkHeightMm.toFixed(2)),
    };

    if (isFontLoaded && result.svgPathD.length > 0) {
      if (arabicVectorCache.size > 80) {
        const firstKey = arabicVectorCache.keys().next().value;
        if (firstKey) arabicVectorCache.delete(firstKey);
      }
      arabicVectorCache.set(cacheKey, result);
    }
    return result;
  }

  static buildStickBottomPath(
    halfStick: number,
    stickBottomY: number,
    stickLen: number,
    stickEndType: string
  ): string {
    const endMode = String(stickEndType || 'نهاية مدببة');
    if (endMode.includes('مستقيمة') || endMode.includes('Flat')) {
      return `L ${halfStick.toFixed(2)} ${stickBottomY.toFixed(2)} L ${(-halfStick).toFixed(2)} ${stickBottomY.toFixed(2)}`;
    }
    if (endMode.includes('مدببة') || endMode.includes('Spike') || endMode.includes('Pointed')) {
      const spikeH = Math.min(stickLen * 0.4, Math.max(halfStick * 2.4, 8));
      const shoulderY = stickBottomY - spikeH;
      return `L ${halfStick.toFixed(2)} ${shoulderY.toFixed(2)} L 0 ${stickBottomY.toFixed(2)} L ${(-halfStick).toFixed(2)} ${shoulderY.toFixed(2)}`;
    }
    // Standard Rounded Tip
    const tipR = halfStick;
    return `L ${halfStick.toFixed(2)} ${(stickBottomY - tipR).toFixed(2)} A ${tipR.toFixed(2)} ${tipR.toFixed(2)} 0 0 1 ${(-halfStick).toFixed(2)} ${(stickBottomY - tipR).toFixed(2)}`;
  }

  static buildStickBottomDxfPoints(
    halfStick: number,
    stickBottomY: number,
    stickLen: number,
    stickEndType: string
  ): [number, number][] {
    const endMode = String(stickEndType || 'نهاية مدببة');
    if (endMode.includes('مستقيمة') || endMode.includes('Flat')) {
      return [
        [-halfStick, stickBottomY],
        [halfStick, stickBottomY],
      ];
    }
    if (endMode.includes('مدببة') || endMode.includes('Spike') || endMode.includes('Pointed')) {
      const spikeH = Math.min(stickLen * 0.4, Math.max(halfStick * 2.4, 8));
      const shoulderY = stickBottomY - spikeH;
      return [
        [-halfStick, shoulderY],
        [0, stickBottomY],
        [halfStick, shoulderY],
      ];
    }
    return [
      [-halfStick, stickBottomY - halfStick],
      [0, stickBottomY],
      [halfStick, stickBottomY - halfStick],
    ];
  }

  static buildStickBottomClockwisePoints(
    halfStick: number,
    stickBottomY: number,
    stickLen: number,
    stickEndType: string
  ): [number, number][] {
    const endMode = String(stickEndType || 'نهاية مدببة');
    if (endMode.includes('مستقيمة') || endMode.includes('Flat')) {
      return [
        [Number(halfStick.toFixed(2)), Number(stickBottomY.toFixed(2))],
        [Number((-halfStick).toFixed(2)), Number(stickBottomY.toFixed(2))],
      ];
    }
    if (endMode.includes('مدببة') || endMode.includes('Spike') || endMode.includes('Pointed')) {
      const spikeH = Math.min(stickLen * 0.4, Math.max(halfStick * 2.4, 8));
      const shoulderY = stickBottomY - spikeH;
      return [
        [Number(halfStick.toFixed(2)), Number(shoulderY.toFixed(2))],
        [0, Number(stickBottomY.toFixed(2))],
        [Number((-halfStick).toFixed(2)), Number(shoulderY.toFixed(2))],
      ];
    }
    const tipR = halfStick;
    const cy = stickBottomY - tipR;
    const pts: [number, number][] = [];
    const arcSteps = 8;
    for (let i = 0; i <= arcSteps; i++) {
      const angle = (i / arcSteps) * Math.PI;
      pts.push([
        Number((tipR * Math.cos(angle)).toFixed(2)),
        Number((cy + tipR * Math.sin(angle)).toFixed(2)),
      ]);
    }
    return pts;
  }

  /**
   * توليد مسار الأوفسيت الحر المحيط بالاسم (Organic Text Contour Offset)
   * يعتمد على حقل المسافة الإقليدية الدقيق (2D Euclidean Distance Transform) ومركز الحبر الفعلي (inkCenterX, inkCenterY)
   * لضمان بقاء النص دائماً في المنتصف الهندسي الدقيق للأوفسيت من جميع الجهات
   */
  static generateTextContourOffset(opts: {
    rawText: string;
    fontOption: string;
    effectiveFontSizeMm: number;
    wordSpacingMm: number;
    offsetMm: number;
    centerYOffsetMm?: number;
    addStick?: boolean;
    stickWidthMm?: number;
    stickLengthMm?: number;
    stickEndType?: string;
    isHollowBridge?: boolean;
    topHoleRadiusMm?: number;
  }): {
    outerSvgPathD: string;
    innerHollowSvgPathD: string;
    outerDxfPoints: [number, number][];
    innerHollowDxfPolylines: [number, number][][];
    minXMm: number;
    maxXMm: number;
    minYMm: number;
    maxYMm: number;
    topHoleCenterYMm: number;
  } {
    const text = String(opts.rawText || '').trim() || 'أكسيس لاب';
    const spec = this.resolveFontSpec(opts.fontOption);
    const fontSizeMm = Math.max(10, Number(opts.effectiveFontSizeMm) || 38);
    const wordSpacingMm = Math.max(0.5, Number(opts.wordSpacingMm ?? 4));
    const offsetMm = Math.max(1.5, Number(opts.offsetMm) || 7);
    const centerYOffsetMm = Number(opts.centerYOffsetMm || 0);
    const addStick = Boolean(opts.addStick);
    const stickW = Math.max(2, Number(opts.stickWidthMm) || 7);
    const stickLen = Math.max(12, Number(opts.stickLengthMm) || 85);
    const stickEndType = String(opts.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
    const isHollowBridge = Boolean(opts.isHollowBridge);
    const topHoleR = Math.max(0, Number(opts.topHoleRadiusMm) || 0);
    const halfStick = stickW / 2;

    const wordLayouts = this.layoutArabicWordsNonOverlapping(text, spec, fontSizeMm, wordSpacingMm);
    let minWordEdge = -fontSizeMm * 1.2;
    let maxWordEdge = fontSizeMm * 1.2;
    if (wordLayouts.length > 0) {
      minWordEdge = Infinity;
      maxWordEdge = -Infinity;
      for (const item of wordLayouts) {
        minWordEdge = Math.min(minWordEdge, item.xMm - item.widthMm / 2);
        maxWordEdge = Math.max(maxWordEdge, item.xMm + item.widthMm / 2);
      }
    }
    const spanW = Math.max(28, maxWordEdge - minWordEdge);

    const buildFallback = () => {
      const rx = spanW / 2 + offsetMm;
      const ry = fontSizeMm * 0.65 + offsetMm;
      const pts: [number, number][] = [];
      const steps = 48;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        pts.push([Number((rx * Math.cos(a)).toFixed(2)), Number((centerYOffsetMm + ry * Math.sin(a)).toFixed(2))]);
      }
      const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ') + ' Z';
      return {
        outerSvgPathD: d,
        innerHollowSvgPathD: '',
        outerDxfPoints: pts,
        innerHollowDxfPolylines: [],
        minXMm: -rx,
        maxXMm: rx,
        minYMm: centerYOffsetMm - ry,
        maxYMm: centerYOffsetMm + ry + (addStick ? stickLen : 0),
        topHoleCenterYMm: centerYOffsetMm - ry + topHoleR + 3,
      };
    };

    if (typeof document === 'undefined') {
      return buildFallback();
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return buildFallback();
    }

    const pxPerMm = 6.0;
    const basePxSize = Math.max(32, Math.round(fontSizeMm * pxPerMm));
    const effectiveOffsetMm = isHollowBridge ? offsetMm + 2.2 : offsetMm;
    const offsetPx = Math.max(4, effectiveOffsetMm * pxPerMm);
    const padMm = effectiveOffsetMm * 2.6 + (topHoleR > 0 ? topHoleR * 2.6 + 10 : 14);

    const cw = Math.min(2800, Math.max(240, Math.ceil((spanW + padMm * 2) * pxPerMm)));
    const ch = Math.min(1400, Math.max(200, Math.ceil((fontSizeMm * 2.4 + padMm * 2) * pxPerMm)));
    canvas.width = cw;
    canvas.height = ch;

    const cx = cw / 2;
    const cy = ch / 2;
    const fontString = `${spec.style} ${spec.weight} ${basePxSize}px ${spec.familyCss}`;

    // Step 1: Render pure un-dilated text first to lock the exact same inkCenterX & inkCenterY as traceArabicTextToVector
    ctx.clearRect(0, 0, cw, ch);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = fontString;
    ctx.fillStyle = '#ffffff';

    for (const item of wordLayouts) {
      const wx = cx + item.xMm * pxPerMm;
      ctx.fillText(item.word, wx, cy);
    }

    const rawImg = ctx.getImageData(0, 0, cw, ch).data;
    let rawMinX = cw;
    let rawMinY = ch;
    let rawMaxX = 0;
    let rawMaxY = 0;
    let hasRawInk = false;

    for (let y = 0; y < ch; y++) {
      const rowOff = y * cw * 4;
      for (let x = 0; x < cw; x++) {
        if (rawImg[rowOff + x * 4 + 3] > 80) {
          if (x < rawMinX) rawMinX = x;
          if (x > rawMaxX) rawMaxX = x;
          if (y < rawMinY) rawMinY = y;
          if (y > rawMaxY) rawMaxY = y;
          hasRawInk = true;
        }
      }
    }

    if (!hasRawInk) {
      return buildFallback();
    }

    // Exact un-dilated text ink center — 100% identical to traceArabicTextToVector
    const inkCenterX = (rawMinX + rawMaxX) / 2;
    const inkCenterY = (rawMinY + rawMaxY) / 2;

    const padPx = Math.ceil(offsetPx + (topHoleR > 0 ? (topHoleR * 2.4 + 6) * pxPerMm : 8));
    const x0 = Math.max(0, rawMinX - padPx);
    const y0 = Math.max(0, rawMinY - padPx);
    const x1 = Math.min(cw - 1, rawMaxX + padPx);
    const y1 = Math.min(ch - 1, rawMaxY + padPx);
    const gw = x1 - x0 + 1;
    const gh = y1 - y0 + 1;

    // Step 2: Build seed foreground mask from un-dilated text + strictly internal dot/word connectors
    const seed = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      const py = y0 + gy;
      const rowOff = py * cw * 4;
      for (let gx = 0; gx < gw; gx++) {
        const px = x0 + gx;
        if (rawImg[rowOff + px * 4 + 3] > 80) {
          seed[gy * gw + gx] = 1;
        }
      }
    }

    // 2a. Connect detached Arabic dots vertically strictly between existing ink pixels in the same column
    const maxVerticalDotGapPx = Math.round((fontSizeMm * 0.55 + effectiveOffsetMm * 1.5) * pxPerMm);
    for (let gx = 1; gx < gw - 1; gx++) {
      let prevOneY = -1;
      for (let gy = 1; gy < gh - 1; gy++) {
        if (seed[gy * gw + gx] === 1) {
          if (prevOneY !== -1 && gy - prevOneY > 1 && gy - prevOneY <= maxVerticalDotGapPx) {
            for (let fillY = prevOneY + 1; fillY < gy; fillY++) {
              seed[fillY * gw + gx] = 1;
            }
          }
          prevOneY = gy;
        }
      }
    }

    // 2b. Connect adjacent words horizontally strictly between facing inner ink edges within the central band
    const maxHorizontalWordGapPx = Math.round((wordSpacingMm * 1.6 + fontSizeMm * 0.55 + effectiveOffsetMm * 1.8) * pxPerMm);
    const bandCenterGy = Math.round(inkCenterY - y0);
    const bandHalfHeightPx = Math.max(
      Math.round(offsetPx * 0.65),
      Math.round((rawMaxY - rawMinY) * 0.16)
    );
    const bandYStart = Math.max(1, bandCenterGy - bandHalfHeightPx);
    const bandYEnd = Math.min(gh - 2, bandCenterGy + bandHalfHeightPx);

    for (let gy = bandYStart; gy <= bandYEnd; gy++) {
      let prevOneX = -1;
      for (let gx = 1; gx < gw - 1; gx++) {
        if (seed[gy * gw + gx] === 1) {
          if (prevOneX !== -1 && gx - prevOneX > 1 && gx - prevOneX <= maxHorizontalWordGapPx) {
            for (let fillX = prevOneX + 1; fillX < gx; fillX++) {
              seed[gy * gw + fillX] = 1;
            }
          }
          prevOneX = gx;
        }
      }
    }

    // Step 3: Exact 2D Separable Euclidean Distance Transform (Felzenszwalb & Huttenlocher)
    const INF = 1e12;
    const dCol = new Float64Array(gw * gh);
    for (let gx = 0; gx < gw; gx++) {
      let dist = INF;
      for (let gy = 0; gy < gh; gy++) {
        if (seed[gy * gw + gx] === 1) dist = 0;
        else if (dist < INF) dist += 1;
        dCol[gy * gw + gx] = dist < INF ? dist * dist : INF;
      }
      dist = INF;
      for (let gy = gh - 1; gy >= 0; gy--) {
        if (seed[gy * gw + gx] === 1) dist = 0;
        else if (dist < INF) dist += 1;
        const dSq = dist < INF ? dist * dist : INF;
        if (dSq < dCol[gy * gw + gx]) {
          dCol[gy * gw + gx] = dSq;
        }
      }
    }

    const distField = new Float32Array(gw * gh);
    const vEnv = new Int32Array(gw + 1);
    const zEnv = new Float64Array(gw + 2);
    for (let gy = 0; gy < gh; gy++) {
      const rowOff = gy * gw;
      let k = 0;
      vEnv[0] = 0;
      zEnv[0] = -INF;
      zEnv[1] = INF;
      for (let q = 1; q < gw; q++) {
        const fq = dCol[rowOff + q];
        let s = (fq + q * q - (dCol[rowOff + vEnv[k]] + vEnv[k] * vEnv[k])) / (2 * q - 2 * vEnv[k]);
        while (s <= zEnv[k]) {
          k--;
          s = (fq + q * q - (dCol[rowOff + vEnv[k]] + vEnv[k] * vEnv[k])) / (2 * q - 2 * vEnv[k]);
        }
        k++;
        vEnv[k] = q;
        zEnv[k] = s;
        zEnv[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < gw; q++) {
        while (zEnv[k + 1] < q) k++;
        const dx = q - vEnv[k];
        const dSq = dx * dx + dCol[rowOff + vEnv[k]];
        distField[rowOff + q] = Math.sqrt(dSq);
      }
    }

    // Optional top hanging lug fusion at x = inkCenterX (so lug is also centered on the text!)
    let topHoleCenterYMm = (rawMinY - offsetPx - inkCenterY) / pxPerMm + centerYOffsetMm + topHoleR + 3;
    if (topHoleR > 0) {
      const centerGx = Math.max(0, Math.min(gw - 1, Math.round(inkCenterX - x0)));
      const bandHalfPx = Math.max(6, Math.round(topHoleR * pxPerMm));
      let topContourGy = Math.max(0, Math.round(rawMinY - offsetPx - y0));
      for (
        let gx = Math.max(0, centerGx - bandHalfPx);
        gx <= Math.min(gw - 1, centerGx + bandHalfPx);
        gx++
      ) {
        for (let gy = 0; gy < gh; gy++) {
          if (distField[gy * gw + gx] <= offsetPx) {
            if (gy < topContourGy) topContourGy = gy;
            break;
          }
        }
      }
      const lugOuterR = (topHoleR + Math.max(3.2, effectiveOffsetMm * 0.52)) * pxPerMm;
      const lugGy = Math.max(lugOuterR + 3, topContourGy - topHoleR * 0.35 * pxPerMm);
      topHoleCenterYMm = Number(((y0 + lugGy - inkCenterY) / pxPerMm + centerYOffsetMm).toFixed(2));

      for (let gy = 0; gy < gh; gy++) {
        const dy = gy - lugGy;
        const rowOff = gy * gw;
        for (let gx = 0; gx < gw; gx++) {
          const dx = gx - centerGx;
          const dLug = Math.hypot(dx, dy) - lugOuterR + offsetPx;
          if (dLug < distField[rowOff + gx]) {
            distField[rowOff + gx] = dLug;
          }
        }
      }
    }

    // Fill internal pinholes inside the iso = offsetPx contour via BFS exterior flood-fill from border (0,0)
    const exterior = new Uint8Array(gw * gh);
    const queue = new Int32Array(gw * gh);
    let qHead = 0;
    let qTail = 0;
    exterior[0] = 1;
    queue[qTail++] = 0;

    while (qHead < qTail) {
      const curr = queue[qHead++];
      const cxGrid = curr % gw;
      const cyGrid = (curr - cxGrid) / gw;

      if (cxGrid > 0) {
        const n = curr - 1;
        if (!exterior[n] && distField[n] > offsetPx) {
          exterior[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cxGrid < gw - 1) {
        const n = curr + 1;
        if (!exterior[n] && distField[n] > offsetPx) {
          exterior[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cyGrid > 0) {
        const n = curr - gw;
        if (!exterior[n] && distField[n] > offsetPx) {
          exterior[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cyGrid < gh - 1) {
        const n = curr + gw;
        if (!exterior[n] && distField[n] > offsetPx) {
          exterior[n] = 1;
          queue[qTail++] = n;
        }
      }
    }

    const solidDistField = new Float32Array(gw * gh);
    for (let i = 0; i < solidDistField.length; i++) {
      solidDistField[i] = !exterior[i] && distField[i] > offsetPx ? offsetPx * 0.45 : distField[i];
    }

    // Sub-pixel iso-contour extraction from a distance field at targetIsoPx, mapped relative to (inkCenterX, inkCenterY)
    const extractIsoLoopsFromDistanceField = (
      field: Float32Array,
      targetIsoPx: number
    ): [number, number][][] => {
      const interp = (dA: number, dB: number): number => {
        const diff = dB - dA;
        if (Math.abs(diff) < 1e-4) return 0.5;
        return Math.max(0.02, Math.min(0.98, (targetIsoPx - dA) / diff));
      };

      interface IsoSeg {
        startKey: string;
        endKey: string;
        x1: number;
        y1: number;
        x2: number;
        y2: number;
      }
      const segs: IsoSeg[] = [];

      for (let gy = 0; gy < gh - 1; gy++) {
        for (let gx = 0; gx < gw - 1; gx++) {
          const dTL = field[gy * gw + gx];
          const dTR = field[gy * gw + (gx + 1)];
          const dBR = field[(gy + 1) * gw + (gx + 1)];
          const dBL = field[(gy + 1) * gw + gx];

          const tl = dTL <= targetIsoPx ? 1 : 0;
          const tr = dTR <= targetIsoPx ? 1 : 0;
          const br = dBR <= targetIsoPx ? 1 : 0;
          const bl = dBL <= targetIsoPx ? 1 : 0;
          const state = (tl << 3) | (tr << 2) | (br << 1) | bl;
          if (state === 0 || state === 15) continue;

          const topX = gx + interp(dTL, dTR);
          const topY = gy;
          const topKey = `H:${gx},${gy}`;

          const rightX = gx + 1;
          const rightY = gy + interp(dTR, dBR);
          const rightKey = `V:${gx + 1},${gy}`;

          const botX = gx + interp(dBL, dBR);
          const botY = gy + 1;
          const botKey = `H:${gx},${gy + 1}`;

          const leftX = gx;
          const leftY = gy + interp(dTL, dBL);
          const leftKey = `V:${gx},${gy}`;

          switch (state) {
            case 1:
              segs.push({ startKey: leftKey, endKey: botKey, x1: leftX, y1: leftY, x2: botX, y2: botY });
              break;
            case 2:
              segs.push({ startKey: botKey, endKey: rightKey, x1: botX, y1: botY, x2: rightX, y2: rightY });
              break;
            case 3:
              segs.push({ startKey: leftKey, endKey: rightKey, x1: leftX, y1: leftY, x2: rightX, y2: rightY });
              break;
            case 4:
              segs.push({ startKey: rightKey, endKey: topKey, x1: rightX, y1: rightY, x2: topX, y2: topY });
              break;
            case 5:
              segs.push({ startKey: leftKey, endKey: topKey, x1: leftX, y1: leftY, x2: topX, y2: topY });
              segs.push({ startKey: rightKey, endKey: botKey, x1: rightX, y1: rightY, x2: botX, y2: botY });
              break;
            case 6:
              segs.push({ startKey: botKey, endKey: topKey, x1: botX, y1: botY, x2: topX, y2: topY });
              break;
            case 7:
              segs.push({ startKey: leftKey, endKey: topKey, x1: leftX, y1: leftY, x2: topX, y2: topY });
              break;
            case 8:
              segs.push({ startKey: topKey, endKey: leftKey, x1: topX, y1: topY, x2: leftX, y2: leftY });
              break;
            case 9:
              segs.push({ startKey: topKey, endKey: botKey, x1: topX, y1: topY, x2: botX, y2: botY });
              break;
            case 10:
              segs.push({ startKey: topKey, endKey: rightKey, x1: topX, y1: topY, x2: rightX, y2: rightY });
              segs.push({ startKey: botKey, endKey: leftKey, x1: botX, y1: botY, x2: leftX, y2: leftY });
              break;
            case 11:
              segs.push({ startKey: topKey, endKey: rightKey, x1: topX, y1: topY, x2: rightX, y2: rightY });
              break;
            case 12:
              segs.push({ startKey: rightKey, endKey: leftKey, x1: rightX, y1: rightY, x2: leftX, y2: leftY });
              break;
            case 13:
              segs.push({ startKey: rightKey, endKey: botKey, x1: rightX, y1: rightY, x2: botX, y2: botY });
              break;
            case 14:
              segs.push({ startKey: botKey, endKey: leftKey, x1: botX, y1: botY, x2: leftX, y2: leftY });
              break;
          }
        }
      }

      const startMap = new Map<string, number[]>();
      segs.forEach((seg, idx) => {
        const list = startMap.get(seg.startKey);
        if (list) list.push(idx);
        else startMap.set(seg.startKey, [idx]);
      });

      const used = new Uint8Array(segs.length);
      const loops: [number, number][][] = [];
      const taubinWeights = [0.46, -0.48, 0.46, -0.48, 0.42, -0.44];

      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue;
        used[i] = 1;
        const chain: [number, number][] = [
          [segs[i].x1, segs[i].y1],
          [segs[i].x2, segs[i].y2],
        ];
        let currKey = segs[i].endKey;
        const originKey = segs[i].startKey;

        let guard = 0;
        while (guard++ < 14000) {
          if (currKey === originKey) break;
          const candidates = startMap.get(currKey);
          if (!candidates || candidates.length === 0) break;
          let nextIdx = -1;
          for (const cIdx of candidates) {
            if (!used[cIdx]) {
              nextIdx = cIdx;
              break;
            }
          }
          if (nextIdx === -1) break;
          used[nextIdx] = 1;
          currKey = segs[nextIdx].endKey;
          chain.push([segs[nextIdx].x2, segs[nextIdx].y2]);
        }

        if (chain.length < 8) continue;
        if (currKey === originKey && chain.length > 3) {
          chain.pop();
        }

        // Convert to millimeters relative to the exact un-dilated text ink center (inkCenterX, inkCenterY)
        let smoothed: [number, number][] = chain.map(([gx, gy]) => [
          (x0 + gx - inkCenterX) / pxPerMm,
          (y0 + gy - inkCenterY) / pxPerMm + centerYOffsetMm,
        ]);

        // Shrinkage-free Taubin smoothing preserves the exact offsetMm radius
        for (const w of taubinWeights) {
          const nextPts: [number, number][] = [];
          const len = smoothed.length;
          for (let k = 0; k < len; k++) {
            const prev = smoothed[(k - 1 + len) % len];
            const curr = smoothed[k];
            const next = smoothed[(k + 1) % len];
            const avgX = 0.5 * (prev[0] + next[0]);
            const avgY = 0.5 * (prev[1] + next[1]);
            nextPts.push([
              curr[0] + w * (avgX - curr[0]),
              curr[1] + w * (avgY - curr[1]),
            ]);
          }
          smoothed = nextPts;
        }

        const simplified: [number, number][] = [];
        const minDistSq = 0.22 * 0.22;
        for (let k = 0; k < smoothed.length; k++) {
          const pt = smoothed[k];
          if (simplified.length === 0) {
            simplified.push([Number(pt[0].toFixed(3)), Number(pt[1].toFixed(3))]);
            continue;
          }
          const last = simplified[simplified.length - 1];
          const dx = pt[0] - last[0];
          const dy = pt[1] - last[1];
          if (dx * dx + dy * dy >= minDistSq) {
            simplified.push([Number(pt[0].toFixed(3)), Number(pt[1].toFixed(3))]);
          }
        }
        if (simplified.length >= 6) {
          loops.push(simplified);
        }
      }

      return loops;
    };

    const outerLoops = extractIsoLoopsFromDistanceField(solidDistField, offsetPx);
    if (outerLoops.length === 0) {
      return buildFallback();
    }

    outerLoops.sort((a, b) => b.length - a.length);
    let mainLoop = outerLoops[0];

    // Ensure clockwise orientation in SVG coordinates (+x right, +y down -> signedArea > 0)
    let area2 = 0;
    for (let i = 0; i < mainLoop.length; i++) {
      const p1 = mainLoop[i];
      const p2 = mainLoop[(i + 1) % mainLoop.length];
      area2 += p1[0] * p2[1] - p2[0] * p1[1];
    }
    if (area2 < 0) {
      mainLoop.reverse();
    }

    // Rotate mainLoop so index 0 is the topmost point near x = 0
    let topIdx = 0;
    let bestTopScore = Infinity;
    for (let i = 0; i < mainLoop.length; i++) {
      const score = mainLoop[i][1] + Math.abs(mainLoop[i][0]) * 0.15;
      if (score < bestTopScore) {
        bestTopScore = score;
        topIdx = i;
      }
    }
    if (topIdx > 0) {
      mainLoop = [...mainLoop.slice(topIdx), ...mainLoop.slice(0, topIdx)];
    }

    let cMinX = Infinity;
    let cMaxX = -Infinity;
    let cMinY = Infinity;
    let cMaxY = -Infinity;
    for (const [px, py] of mainLoop) {
      if (px < cMinX) cMinX = px;
      if (px > cMaxX) cMaxX = px;
      if (py < cMinY) cMinY = py;
      if (py > cMaxY) cMaxY = py;
    }

    // Seamlessly splice the geometric topper stick into the lowest boundary of the CW contour loop at x = ±safeHalfStick
    if (addStick) {
      const n = mainLoop.length;
      const maxContourHalfW = Math.max(1.2, Math.min(Math.abs(cMinX), Math.abs(cMaxX)) * 0.85);
      const safeHalfStick = Math.min(halfStick, maxContourHalfW);
      const stickCenterX = Math.max(cMinX + safeHalfStick * 1.15, Math.min(cMaxX - safeHalfStick * 1.15, (cMinX + cMaxX) * 0.5));
      const xR = stickCenterX + safeHalfStick;
      const xL = stickCenterX - safeHalfStick;

      const findLowestEdgeCross = (targetX: number): { idx: number; t: number; y: number } | null => {
        let best: { idx: number; t: number; y: number; rightToLeft: boolean } | null = null;
        for (let i = 0; i < n; i++) {
          const [x0, y0] = mainLoop[i];
          const [x1, y1] = mainLoop[(i + 1) % n];
          const dx = x1 - x0;
          if (Math.abs(dx) < 1e-6) continue;
          const tRaw = (targetX - x0) / dx;
          if (tRaw < -1e-5 || tRaw > 1 + 1e-5) continue;
          const t = Math.max(0, Math.min(1, tRaw));
          const y = y0 + t * (y1 - y0);
          const rightToLeft = dx < 0;
          if (
            !best ||
            y > best.y + 1e-4 ||
            (Math.abs(y - best.y) <= 1e-4 && rightToLeft && !best.rightToLeft)
          ) {
            best = { idx: i, t, y, rightToLeft };
          }
        }
        return best ? { idx: best.idx, t: best.t, y: best.y } : null;
      };

      const hitR = findLowestEdgeCross(xR);
      const hitL = findLowestEdgeCross(xL);
      if (hitR && hitL) {
        const ptR: [number, number] = [Number(xR.toFixed(2)), Number(hitR.y.toFixed(2))];
        const ptL: [number, number] = [Number(xL.toFixed(2)), Number(hitL.y.toFixed(2))];
        const anchorY = Math.max(hitR.y, hitL.y);
        const stickBottomY = Math.max(cMaxY, anchorY) + stickLen;
        const stickTipPts = this.buildStickBottomClockwisePoints(
          safeHalfStick,
          stickBottomY,
          stickLen,
          stickEndType
        ).map(([px, py]) => [Number((stickCenterX + px).toFixed(2)), py] as [number, number]);

        const spliced: [number, number][] = [ptL];
        const sameEdgeForward = hitL.idx === hitR.idx && hitR.t > hitL.t + 1e-5;
        if (!sameEdgeForward) {
          const startVert = (hitL.idx + 1) % n;
          const stopVert = (hitR.idx + 1) % n;
          let cur = startVert;
          let guard = 0;
          do {
            spliced.push(mainLoop[cur]);
            cur = (cur + 1) % n;
            guard++;
          } while (cur !== stopVert && guard <= n);
        }
        spliced.push(ptR, ...stickTipPts);

        const dedup: [number, number][] = [];
        for (const p of spliced) {
          const prev = dedup[dedup.length - 1];
          if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.01) {
            dedup.push(p);
          }
        }
        mainLoop = dedup;
        cMaxY = stickBottomY;
      }
    }

    const outerSvgPathD =
      mainLoop.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';

    // Optional Hollow Bridge inner contour cutout windows when "إطار مفرغ متصل (Hollow Bridge)" is chosen
    let innerHollowSvgPathD = '';
    const innerHollowDxfPolylines: [number, number][][] = [];
    if (isHollowBridge && offsetMm >= 3.5) {
      const innerIsoPx = Math.max(3, offsetMm * 0.55 * pxPerMm);
      const bridgeHalfPx = Math.max(4, Math.round(Math.max(2.2, offsetMm * 0.36) * pxPerMm));
      const innerField = new Float32Array(distField);
      const bridgeTopGy = Math.max(0, Math.round(inkCenterY - y0 - bridgeHalfPx));
      const bridgeBotGy = Math.min(gh - 1, Math.round(inkCenterY - y0 + bridgeHalfPx));
      for (let gy = bridgeTopGy; gy <= bridgeBotGy; gy++) {
        const rowOff = gy * gw;
        for (let gx = 0; gx < gw; gx++) {
          innerField[rowOff + gx] = innerIsoPx + 10;
        }
      }

      const innerLoops = extractIsoLoopsFromDistanceField(innerField, innerIsoPx);
      const innerSubPaths: string[] = [];
      for (const iloop of innerLoops) {
        if (iloop.length < 8) continue;
        innerHollowDxfPolylines.push(iloop);
        innerSubPaths.push(
          iloop.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z'
        );
      }
      innerHollowSvgPathD = innerSubPaths.join(' ');
    }

    return {
      outerSvgPathD,
      innerHollowSvgPathD,
      outerDxfPoints: mainLoop,
      innerHollowDxfPolylines,
      minXMm: Number(cMinX.toFixed(1)),
      maxXMm: Number(cMaxX.toFixed(1)),
      minYMm: Number(cMinY.toFixed(1)),
      maxYMm: Number(cMaxY.toFixed(1)),
      topHoleCenterYMm,
    };
  }

  static generateClassicTopper(params: Record<string, any>): EngineOutput {
    const text = String(params.text || 'مبروك التخرج');
    const fontSpec = this.resolveFontSpec(params.font);
    const requestedFontSize = Math.max(12, Number(params.fontSize) || 42);
    const shapeType = String(params.shapeType || 'بيضاوي (Oval)');
    const isCircle = shapeType.includes('دائري') || shapeType === 'circle';
    const isRoundRect = shapeType.includes('مستطيل') || shapeType === 'roundRect';
    const isHexagon = shapeType.includes('سداسي') || shapeType === 'hexagon';
    const isTextContour = shapeType.includes('أوفسيت حر') || shapeType === 'contour';

    const w = Math.max(50, Number(params.shapeWidth) || 180);
    const h = isCircle ? w : Math.max(35, Number(params.shapeHeight) || 95);
    const offset = Math.max(2, Number(params.offset) || 7);
    const addStick = params.addStick === 'نعم' || params.addStick === true;
    const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
    const stickLen = Math.max(15, Number(params.stickLength) || 95);
    const stickW = Math.max(2, Math.min(w * 0.45, Number(params.stickWidth) || 7));
    const textMode = String(params.textMode || 'مسار قص متصل (Welded Cut)');
    const isHollowBridge = textMode.includes('مفرغ');
    const isEngraveMode = textMode.includes('حفر');

    const rx = w / 2;
    const ry = h / 2;
    const halfStick = stickW / 2;
    const stickBottomY = ry + stickLen;
    const stickBottomSeg = this.buildStickBottomPath(halfStick, stickBottomY, stickLen, stickEndType);
    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [];

    // Compute strict inner shape safe bounds & FontAutoScaler max font size so text NEVER overflows outside the frame
    const shapeKind: 'oval' | 'circle' | 'roundRect' | 'hexagon' | 'contour' = isTextContour
      ? 'contour'
      : isCircle
      ? 'circle'
      : isRoundRect
      ? 'roundRect'
      : isHexagon
      ? 'hexagon'
      : 'oval';

    const wordSpacingMm = Math.max(0.5, Number(params.wordSpacing ?? 4));
    const autoScaled = FontAutoScaler.calculateMaxFontSize({
      text,
      fontOption: params.font,
      requestedFontSizeMm: requestedFontSize,
      shapeType: shapeKind,
      widthMm: w,
      heightMm: h,
      offsetMm: isHollowBridge ? offset + 3 : offset,
      autoScaleMode: params.autoScaleFont,
      wordSpacingMm,
    });

    const traced = this.traceArabicTextToVector(
      text,
      params.font,
      autoScaled.effectiveFontSizeMm,
      autoScaled.safeWidthMm,
      autoScaled.safeHeightMm,
      autoScaled.centerYOffsetMm,
      0,
      wordSpacingMm
    );

    const effectiveFontSize = traced.fittedFontSizeMm;

    let contourResult: ReturnType<typeof TopperAndHoopEngine.generateTextContourOffset> | null = null;
    if (isTextContour) {
      contourResult = this.generateTextContourOffset({
        rawText: text,
        fontOption: params.font,
        effectiveFontSizeMm: effectiveFontSize,
        wordSpacingMm,
        offsetMm: offset,
        centerYOffsetMm: autoScaled.centerYOffsetMm,
        addStick,
        stickWidthMm: stickW,
        stickLengthMm: stickLen,
        stickEndType,
        isHollowBridge,
      });
    }

    // Inner clip shape to guarantee zero visual protrusion even if fallback text renders
    const clipId = `topper-inner-clip-${Math.round(w)}-${Math.round(h)}-${Math.round(offset)}`;
    const clipRx = Math.max(10, rx - (isHollowBridge ? offset + 1.5 : 3.5));
    const clipRy = Math.max(8, ry - (isHollowBridge ? offset + 1.5 : 3.5));
    let clipShapeEl = `<ellipse cx="0" cy="0" rx="${clipRx.toFixed(1)}" ry="${clipRy.toFixed(1)}" />`;
    if (isRoundRect) {
      const cr = Math.max(2, Math.min(clipRx * 0.35, clipRy * 0.35, 16));
      clipShapeEl = `<rect x="${(-clipRx).toFixed(1)}" y="${(-clipRy).toFixed(1)}" width="${(clipRx * 2).toFixed(1)}" height="${(clipRy * 2).toFixed(1)}" rx="${cr.toFixed(1)}" />`;
    } else if (isHexagon) {
      const sx = clipRx * 0.65;
      clipShapeEl = `<polygon points="${(-sx).toFixed(1)},${(-clipRy).toFixed(1)} ${sx.toFixed(1)},${(-clipRy).toFixed(1)} ${clipRx.toFixed(1)},0 ${sx.toFixed(1)},${clipRy.toFixed(1)} ${(-sx).toFixed(1)},${clipRy.toFixed(1)} ${(-clipRx).toFixed(1)},0" />`;
    } else if (isTextContour && contourResult) {
      const cwClip = Math.max(w, contourResult.maxXMm - contourResult.minXMm + offset * 2);
      const chClip = Math.max(h, contourResult.maxYMm - contourResult.minYMm + offset * 2);
      clipShapeEl = `<rect x="${(-cwClip / 2).toFixed(1)}" y="${(-chClip / 2).toFixed(1)}" width="${cwClip.toFixed(1)}" height="${chClip.toFixed(1)}" />`;
    }

    let outerShapeSvg = '';
    let innerHollowSvg = '';

    if (isTextContour && contourResult) {
      outerShapeSvg = `<path d="${contourResult.outerSvgPathD}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" data-layer="CUT" />`;
      if (contourResult.innerHollowSvgPathD) {
        innerHollowSvg = `<path d="${contourResult.innerHollowSvgPathD}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      }
    } else if (isRoundRect) {
      const cornerR = Math.min(rx * 0.35, ry * 0.35, 18);
      if (addStick) {
        const d = [
          `M ${(-halfStick).toFixed(2)} ${ry.toFixed(2)}`,
          `L ${(-rx + cornerR).toFixed(2)} ${ry.toFixed(2)}`,
          `A ${cornerR} ${cornerR} 0 0 1 ${(-rx).toFixed(2)} ${(ry - cornerR).toFixed(2)}`,
          `L ${(-rx).toFixed(2)} ${(-ry + cornerR).toFixed(2)}`,
          `A ${cornerR} ${cornerR} 0 0 1 ${(-rx + cornerR).toFixed(2)} ${(-ry).toFixed(2)}`,
          `L ${(rx - cornerR).toFixed(2)} ${(-ry).toFixed(2)}`,
          `A ${cornerR} ${cornerR} 0 0 1 ${rx.toFixed(2)} ${(-ry + cornerR).toFixed(2)}`,
          `L ${rx.toFixed(2)} ${(ry - cornerR).toFixed(2)}`,
          `A ${cornerR} ${cornerR} 0 0 1 ${(rx - cornerR).toFixed(2)} ${ry.toFixed(2)}`,
          `L ${halfStick.toFixed(2)} ${ry.toFixed(2)}`,
          stickBottomSeg,
          `Z`,
        ].join(' ');
        outerShapeSvg = `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      } else {
        outerShapeSvg = `<rect x="${-rx}" y="${-ry}" width="${w}" height="${h}" rx="${cornerR}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`;
      }
      if (isHollowBridge && rx > offset + 6 && ry > offset + 6) {
        const irx = rx - offset;
        const iry = ry - offset;
        const icr = Math.max(2, cornerR - offset * 0.5);
        innerHollowSvg = `<rect x="${-irx}" y="${-iry}" width="${irx * 2}" height="${iry * 2}" rx="${icr}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`;
      }
    } else if (isHexagon) {
      const hexTopY = -ry;
      const hexMidY = 0;
      const hexBotY = ry;
      const shoulderX = rx * 0.65;
      if (addStick) {
        const d = [
          `M ${(-halfStick).toFixed(2)} ${hexBotY.toFixed(2)}`,
          `L ${(-shoulderX).toFixed(2)} ${hexBotY.toFixed(2)}`,
          `L ${(-rx).toFixed(2)} ${hexMidY.toFixed(2)}`,
          `L ${(-shoulderX).toFixed(2)} ${hexTopY.toFixed(2)}`,
          `L ${shoulderX.toFixed(2)} ${hexTopY.toFixed(2)}`,
          `L ${rx.toFixed(2)} ${hexMidY.toFixed(2)}`,
          `L ${shoulderX.toFixed(2)} ${hexBotY.toFixed(2)}`,
          `L ${halfStick.toFixed(2)} ${hexBotY.toFixed(2)}`,
          stickBottomSeg,
          `Z`,
        ].join(' ');
        outerShapeSvg = `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      } else {
        const d = `M ${-shoulderX} ${hexTopY} L ${shoulderX} ${hexTopY} L ${rx} 0 L ${shoulderX} ${hexBotY} L ${-shoulderX} ${hexBotY} L ${-rx} 0 Z`;
        outerShapeSvg = `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      }
    } else {
      if (addStick) {
        const ratio = Math.min(0.95, halfStick / rx);
        const intersectY = ry * Math.sqrt(Math.max(0, 1 - ratio * ratio));
        const d = [
          `M ${(-halfStick).toFixed(2)} ${intersectY.toFixed(2)}`,
          `A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 1 ${halfStick.toFixed(2)} ${intersectY.toFixed(2)}`,
          stickBottomSeg,
          `Z`,
        ].join(' ');
        outerShapeSvg = `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      } else {
        outerShapeSvg = `<ellipse cx="0" cy="0" rx="${rx}" ry="${ry}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`;
      }

      if (isHollowBridge && rx > offset + 6 && ry > offset + 6) {
        const irx = rx - offset;
        const iry = ry - offset;
        const bridgeHalfH = Math.max(2.5, offset * 0.42);
        const bridgeContour =
          isEngraveMode
            ? this.generateTextContourOffset({
                rawText: text,
                fontOption: params.font,
                effectiveFontSizeMm: effectiveFontSize,
                wordSpacingMm,
                offsetMm: Math.max(2.5, Math.min(offset, 4.5)),
                centerYOffsetMm: autoScaled.centerYOffsetMm,
                addStick: false,
              })
            : null;
        const cleanVoids = this.buildCleanBridgeVoidCutouts(
          irx,
          iry,
          bridgeHalfH,
          bridgeContour && bridgeContour.outerDxfPoints.length >= 3 ? bridgeContour.outerDxfPoints : null
        );
        innerHollowSvg = cleanVoids.svgPaths.join('\n');
        (this as any)._lastHollowBridgePolylines = cleanVoids.dxfPolylines;
      }
    }

    const textColor = isEngraveMode ? '#3b82f6' : '#ef4444';
    const textLayerName = isEngraveMode ? 'ENGRAVE' : 'CUT';

    const arabicWordsSvg = this.buildNonOverlappingArabicSvgText(
      text,
      fontSpec,
      effectiveFontSize,
      autoScaled.centerYOffsetMm,
      textColor,
      textLayerName,
      wordSpacingMm
    );

    const vectorArabicSvg = `
      <g clip-path="url(#${clipId})">
        ${
          traced.svgPathD
            ? `<path d="${traced.svgPathD}" fill="#121212" stroke="${textColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" fill-rule="evenodd" data-layer="${textLayerName}" />`
            : arabicWordsSvg
        }
      </g>
    `;

    if (isTextContour && contourResult) {
      dxfPaths.push({ layer: 'CUT', points: contourResult.outerDxfPoints, closed: true });
      for (const innerPoly of contourResult.innerHollowDxfPolylines) {
        dxfPaths.push({ layer: 'CUT', points: innerPoly, closed: true });
      }
    } else {
      const steps = 56;
      const outerPts: [number, number][] = [];
      if (addStick) {
        const ratio = Math.min(0.95, halfStick / rx);
        const startAngle = Math.PI / 2 - Math.asin(ratio);
        const endAngle = -Math.PI * 1.5 + Math.asin(ratio);
        for (let i = 0; i <= steps; i++) {
          const a = startAngle - (i / steps) * (startAngle - endAngle);
          outerPts.push([rx * Math.cos(a), ry * Math.sin(a)]);
        }
        outerPts.push(...this.buildStickBottomDxfPoints(halfStick, stickBottomY, stickLen, stickEndType));
      } else {
        for (let i = 0; i < steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          outerPts.push([rx * Math.cos(a), ry * Math.sin(a)]);
        }
      }
      dxfPaths.push({ layer: 'CUT', points: outerPts, closed: true });
      const hollowBridgePolys = (this as any)._lastHollowBridgePolylines as [number, number][][] | undefined;
      if (hollowBridgePolys && hollowBridgePolys.length > 0) {
        for (const bp of hollowBridgePolys) {
          dxfPaths.push({ layer: 'CUT', points: bp, closed: true });
        }
        (this as any)._lastHollowBridgePolylines = undefined;
      }
    }

    // Add real traced Arabic calligraphy vector polylines into DXF export so Arabic text never disappears!
    if (traced.dxfPolylines.length > 0) {
      for (const poly of traced.dxfPolylines) {
        dxfPaths.push({ layer: textLayerName, points: poly, closed: true });
      }
    }

    const minXBound = isTextContour && contourResult ? Math.min(-rx, contourResult.minXMm) : -rx;
    const maxXBound = isTextContour && contourResult ? Math.max(rx, contourResult.maxXMm) : rx;
    const minYBound = isTextContour && contourResult ? Math.min(-ry, contourResult.minYMm) : -ry;
    const maxYBound = isTextContour && contourResult ? Math.max(addStick ? ry + stickLen : ry, contourResult.maxYMm) : addStick ? ry + stickLen : ry;

    const actualW = Math.max(w, maxXBound - minXBound);
    const actualH = Math.max(addStick ? h + stickLen : h, maxYBound - minYBound);
    const vbX = minXBound;
    const vbY = minYBound;
    const vbW = Math.max(1, maxXBound - minXBound);
    const vbH = Math.max(1, maxYBound - minYBound);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX.toFixed(2)} ${vbY.toFixed(2)} ${vbW.toFixed(2)} ${vbH.toFixed(2)}" width="${Math.round(actualW)}mm" height="${Math.round(actualH)}mm">
      <defs>
        <style>@import url('https://fonts.googleapis.com/css2?family=${fontSpec.googleFamilyParam}&amp;display=swap'); path, rect, circle, ellipse, polygon, polyline, line { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: none; } text { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: #121212; paint-order: stroke fill; }</style>
        <clipPath id="${clipId}">
          ${clipShapeEl}
        </clipPath>
      </defs>
      <g>
        ${outerShapeSvg}
        ${innerHollowSvg}
        ${vectorArabicSvg}
      </g>
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(actualW),
      heightMm: Math.round(actualH),
      partsCount: 1,
      cutPathLengthMm: Math.round((actualW + actualH) * 2.2 + traced.dxfPolylines.length * 18),
    };
  }

  static generateHoopTopper(params: Record<string, any>): EngineOutput {
    const text = String(params.text || 'أكسيس لاب');
    const fontSpec = this.resolveFontSpec(params.font);
    const d = Math.max(80, Number(params.hoopDiameter) || 220);
    const hoopT = Math.max(4, Number(params.hoopThickness) || 12);
    const requestedFontSize = Math.max(16, Number(params.fontSize) || 48);
    const addStick = params.addStick === 'نعم' || params.addStick === true;
    const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
    const stickLen = Math.max(15, Number(params.stickLength) || 85);
    const stickW = Math.max(2, Number(params.stickWidth) || 7);

    const outerR = d / 2;
    const innerR = Math.max(14, outerR - hoopT);
    const halfStick = stickW / 2;
    const stickBottomY = outerR + stickLen;
    const stickBottomSeg = this.buildStickBottomPath(halfStick, stickBottomY, stickLen, stickEndType);

    const wordSpacingMm = Math.max(0.5, Number(params.wordSpacing ?? 4.5));
    // Safe inner hoop bounds & FontAutoScaler so Arabic writing never overflows outside the hoop ring
    const autoScaled = FontAutoScaler.calculateMaxFontSize({
      text,
      fontOption: params.font,
      requestedFontSizeMm: requestedFontSize,
      shapeType: 'hoop',
      widthMm: d,
      heightMm: d,
      hoopThicknessMm: hoopT,
      autoScaleMode: params.autoScaleFont,
      wordSpacingMm,
    });

    const traced = this.traceArabicTextToVector(
      text,
      params.font,
      autoScaled.effectiveFontSizeMm,
      autoScaled.safeWidthMm,
      autoScaled.safeHeightMm,
      0,
      0,
      wordSpacingMm
    );

    const effectiveFontSize = traced.fittedFontSizeMm;
    const clipId = `hoop-inner-clip-${Math.round(d)}-${Math.round(hoopT)}`;

    let outerHoopPath = '';
    if (addStick) {
      const ratio = Math.min(0.95, halfStick / outerR);
      const intersectY = outerR * Math.sqrt(Math.max(0, 1 - ratio * ratio));
      outerHoopPath = `<path d="M ${(-halfStick).toFixed(2)} ${intersectY.toFixed(2)} A ${outerR} ${outerR} 0 1 1 ${halfStick.toFixed(2)} ${intersectY.toFixed(2)} ${stickBottomSeg} Z" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
    } else {
      outerHoopPath = `<circle cx="0" cy="0" r="${outerR}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`;
    }

    // Boolean union: inner hoop ring ∪ horizontal support bridge ∪ Arabic text offset silhouette
    // Produces clean, closed, non-crossing void cutout paths (upper & lower crescents) with ZERO lines slicing through the text!
    const bridgeHalfH = Math.max(3, hoopT * 0.35);
    const hoopNameOffset = Math.max(0, Number(params.offset ?? 4));
    const effectiveBridgeOffset = Math.max(2.5, hoopNameOffset);
    const hoopNameContour = this.generateTextContourOffset({
      rawText: text,
      fontOption: params.font,
      effectiveFontSizeMm: effectiveFontSize,
      wordSpacingMm,
      offsetMm: effectiveBridgeOffset,
      centerYOffsetMm: 0,
      addStick: false,
    });

    const cleanHoopVoids = this.buildCleanBridgeVoidCutouts(
      innerR,
      innerR,
      bridgeHalfH,
      hoopNameContour && hoopNameContour.outerDxfPoints.length >= 3
        ? hoopNameContour.outerDxfPoints
        : null
    );
    const innerHoopBridgePaths = cleanHoopVoids.svgPaths.join('\n      ');

    const arabicWordsSvg = this.buildNonOverlappingArabicSvgText(
      text,
      fontSpec,
      effectiveFontSize,
      0,
      '#3b82f6',
      'ENGRAVE',
      wordSpacingMm
    );

    const vectorArabicSvg = `
      <g clip-path="url(#${clipId})">
        ${
          traced.svgPathD
            ? `<path d="${traced.svgPathD}" fill="#121212" stroke="#3b82f6" stroke-width="0.5px" vector-effect="non-scaling-stroke" fill-rule="evenodd" data-layer="ENGRAVE" />`
            : arabicWordsSvg
        }
      </g>
    `;

    const totalH = addStick ? d + stickLen : d;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-outerR} ${-outerR} ${d} ${totalH}" width="${d}mm" height="${Math.round(totalH)}mm">
      <defs>
        <style>@import url('https://fonts.googleapis.com/css2?family=${fontSpec.googleFamilyParam}&amp;display=swap'); path, rect, circle, ellipse, polygon, polyline, line { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: none; } text { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: #121212; paint-order: stroke fill; }</style>
        <clipPath id="${clipId}">
          <circle cx="0" cy="0" r="${(innerR + hoopT * 0.25).toFixed(1)}" />
        </clipPath>
      </defs>
      <g fill="none">
        ${outerHoopPath}
        ${innerHoopBridgePaths}
        ${vectorArabicSvg}
      </g>
    </svg>`;

    const hoopOuterPts: [number, number][] = [];
    const steps = 48;
    if (addStick) {
      const ratio = Math.min(0.95, halfStick / outerR);
      const startAngle = Math.PI / 2 - Math.asin(ratio);
      const endAngle = -Math.PI * 1.5 + Math.asin(ratio);
      for (let i = 0; i <= steps; i++) {
        const a = startAngle - (i / steps) * (startAngle - endAngle);
        hoopOuterPts.push([outerR * Math.cos(a), outerR * Math.sin(a)]);
      }
      hoopOuterPts.push(...this.buildStickBottomDxfPoints(halfStick, stickBottomY, stickLen, stickEndType));
    } else {
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        hoopOuterPts.push([outerR * Math.cos(a), outerR * Math.sin(a)]);
      }
    }

    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
      {
        layer: 'CUT',
        points: hoopOuterPts,
        closed: true,
      },
    ];

    for (const voidPoly of cleanHoopVoids.dxfPolylines) {
      dxfPaths.push({
        layer: 'CUT',
        points: voidPoly,
        closed: true,
      });
    }

    for (const poly of traced.dxfPolylines) {
      dxfPaths.push({
        layer: 'ENGRAVE',
        points: poly,
        closed: true,
      });
    }

    const voidPathLen = cleanHoopVoids.dxfPolylines.reduce((sum, poly) => {
      let l = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        l += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      return sum + l;
    }, 0);

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: d,
      heightMm: Math.round(totalH),
      partsCount: 1,
      cutPathLengthMm: Math.round(2 * Math.PI * outerR + voidPathLen + (addStick ? stickLen * 2 : 0) + traced.dxfPolylines.length * 18),
    };
  }

  /**
   * Pure-math 2D boolean subtraction: Ellipse(innerRx, innerRy) \ (Bridge(|y| <= bridgeHalfH) ∪ textContour)
   * Works identically in Browser and Node.js with zero overlapping/crossing lines.
   */
  static buildCleanBridgeVoidCutouts(
    innerRx: number,
    innerRy: number,
    bridgeHalfH: number,
    textContour: [number, number][] | null
  ): { svgPaths: string[]; dxfPolylines: [number, number][][] } {
    const safeRx = Math.max(8, innerRx);
    const safeRy = Math.max(8, innerRy);
    const safeBH = Math.max(1.5, Math.min(safeRy * 0.45, bridgeHalfH));

    const analyticalFallback = () => {
      const bx = safeRx * Math.sqrt(Math.max(0, 1 - (safeBH * safeBH) / (safeRy * safeRy)));
      const segs = 32;
      const topPts: [number, number][] = [];
      const botPts: [number, number][] = [];
      const a0 = Math.asin(Math.min(0.99, safeBH / safeRy));
      for (let i = 0; i <= segs; i++) {
        const aTop = Math.PI + a0 + (Math.PI - 2 * a0) * (i / segs);
        topPts.push([Number((safeRx * Math.cos(aTop)).toFixed(2)), Number((safeRy * Math.sin(aTop)).toFixed(2))]);
        const aBot = a0 + (Math.PI - 2 * a0) * (i / segs);
        botPts.push([Number((safeRx * Math.cos(aBot)).toFixed(2)), Number((safeRy * Math.sin(aBot)).toFixed(2))]);
      }
      const svgPaths = [
        `<path d="M ${(-bx).toFixed(2)} ${(-safeBH).toFixed(2)} A ${safeRx.toFixed(2)} ${safeRy.toFixed(2)} 0 0 1 ${bx.toFixed(2)} ${(-safeBH).toFixed(2)} Z" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`,
        `<path d="M ${bx.toFixed(2)} ${safeBH.toFixed(2)} A ${safeRx.toFixed(2)} ${safeRy.toFixed(2)} 0 0 1 ${(-bx).toFixed(2)} ${safeBH.toFixed(2)} Z" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`,
      ];
      return { svgPaths, dxfPolylines: [topPts, botPts] };
    };

    if (!textContour || textContour.length < 3) {
      return analyticalFallback();
    }

    const halfSpanX = safeRx + 2.5;
    const halfSpanY = safeRy + 2.5;
    const maxR = Math.max(safeRx, safeRy);
    const gw = Math.min(340, Math.max(220, Math.round(maxR * 3.0)));
    const gh = Math.min(340, Math.max(180, Math.round(gw * (halfSpanY / halfSpanX))));
    const cellX = (halfSpanX * 2) / (gw - 1);
    const cellY = (halfSpanY * 2) / (gh - 1);
    const cellAvg = 0.5 * (cellX + cellY);

    // 1. Scanline even-odd rasterize textContour into Uint8Array
    const insideText = new Uint8Array(gw * gh);
    const nPts = textContour.length;
    const xsCross: number[] = [];
    for (let gy = 0; gy < gh; gy++) {
      const y = -halfSpanY + gy * cellY;
      xsCross.length = 0;
      for (let i = 0, j = nPts - 1; i < nPts; j = i++) {
        const x1 = textContour[j][0], y1 = textContour[j][1];
        const x2 = textContour[i][0], y2 = textContour[i][1];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
          xsCross.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
        }
      }
      if (xsCross.length < 2) continue;
      xsCross.sort((a, b) => a - b);
      const rowOff = gy * gw;
      for (let k = 0; k + 1 < xsCross.length; k += 2) {
        const gxStart = Math.max(0, Math.ceil((xsCross[k] + halfSpanX) / cellX));
        const gxEnd = Math.min(gw - 1, Math.floor((xsCross[k + 1] + halfSpanX) / cellX));
        for (let gx = gxStart; gx <= gxEnd; gx++) insideText[rowOff + gx] = 1;
      }
    }

    // 2. Fast exact separable Euclidean Distance Transform (Felzenszwalb) for crisp sub-pixel contours
    const INF = 1e12;
    const computeEDT = (mask: Uint8Array, targetVal: number): Float32Array => {
      const dCol = new Float64Array(gw * gh);
      for (let gx = 0; gx < gw; gx++) {
        let d = INF;
        for (let gy = 0; gy < gh; gy++) {
          d = mask[gy * gw + gx] === targetVal ? 0 : d < INF ? d + 1 : INF;
          dCol[gy * gw + gx] = d < INF ? d * d : INF;
        }
        d = INF;
        for (let gy = gh - 1; gy >= 0; gy--) {
          d = mask[gy * gw + gx] === targetVal ? 0 : d < INF ? d + 1 : INF;
          const ds = d < INF ? d * d : INF;
          if (ds < dCol[gy * gw + gx]) dCol[gy * gw + gx] = ds;
        }
      }
      const out = new Float32Array(gw * gh);
      const v = new Int32Array(gw + 1);
      const z = new Float64Array(gw + 2);
      for (let gy = 0; gy < gh; gy++) {
        const ro = gy * gw;
        let k = 0;
        v[0] = 0;
        z[0] = -INF;
        z[1] = INF;
        for (let q = 1; q < gw; q++) {
          const fq = dCol[ro + q];
          let s = (fq + q * q - (dCol[ro + v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
          while (s <= z[k]) {
            k--;
            s = (fq + q * q - (dCol[ro + v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
          }
          k++;
          v[k] = q;
          z[k] = s;
          z[k + 1] = INF;
        }
        k = 0;
        for (let q = 0; q < gw; q++) {
          while (z[k + 1] < q) k++;
          const dx = q - v[k];
          out[ro + q] = Math.sqrt(dx * dx + dCol[ro + v[k]]) * cellAvg;
        }
      }
      return out;
    };

    const dOut = computeEDT(insideText, 1);
    const dIn = computeEDT(insideText, 0);

    // 3. Signed void field: <= 0 strictly inside empty cutout void (inside ellipse, outside bridge, outside text contour)
    const minEllR = Math.min(safeRx, safeRy);
    const voidField = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      const y = -halfSpanY + gy * cellY;
      const dBridge = safeBH - Math.abs(y);
      const ny = y / safeRy;
      const ro = gy * gw;
      for (let gx = 0; gx < gw; gx++) {
        const x = -halfSpanX + gx * cellX;
        const dEllipse = (Math.hypot(x / safeRx, ny) - 1) * minEllR;
        const signedText = dOut[ro + gx] - dIn[ro + gx];
        const negText = -signedText;
        let val = dEllipse > dBridge ? dEllipse : dBridge;
        if (negText > val) val = negText;
        voidField[ro + gx] = val;
      }
    }

    // 4. Marching squares at iso = 0
    const interp = (a: number, b: number) => {
      const diff = b - a;
      if (Math.abs(diff) < 1e-6) return 0.5;
      return Math.max(0.02, Math.min(0.98, -a / diff));
    };
    const segs: { sk: string; ek: string; x1: number; y1: number; x2: number; y2: number }[] = [];
    for (let gy = 0; gy < gh - 1; gy++) {
      for (let gx = 0; gx < gw - 1; gx++) {
        const dTL = voidField[gy * gw + gx];
        const dTR = voidField[gy * gw + gx + 1];
        const dBR = voidField[(gy + 1) * gw + gx + 1];
        const dBL = voidField[(gy + 1) * gw + gx];
        const st = ((dTL <= 0 ? 1 : 0) << 3) | ((dTR <= 0 ? 1 : 0) << 2) | ((dBR <= 0 ? 1 : 0) << 1) | (dBL <= 0 ? 1 : 0);
        if (st === 0 || st === 15) continue;
        const tX = gx + interp(dTL, dTR), tY = gy, tK = `H:${gx},${gy}`;
        const rX = gx + 1, rY = gy + interp(dTR, dBR), rK = `V:${gx + 1},${gy}`;
        const bX = gx + interp(dBL, dBR), bY = gy + 1, bK = `H:${gx},${gy + 1}`;
        const lX = gx, lY = gy + interp(dTL, dBL), lK = `V:${gx},${gy}`;
        switch (st) {
          case 1: segs.push({ sk: lK, ek: bK, x1: lX, y1: lY, x2: bX, y2: bY }); break;
          case 2: segs.push({ sk: bK, ek: rK, x1: bX, y1: bY, x2: rX, y2: rY }); break;
          case 3: segs.push({ sk: lK, ek: rK, x1: lX, y1: lY, x2: rX, y2: rY }); break;
          case 4: segs.push({ sk: rK, ek: tK, x1: rX, y1: rY, x2: tX, y2: tY }); break;
          case 5:
            segs.push({ sk: lK, ek: tK, x1: lX, y1: lY, x2: tX, y2: tY });
            segs.push({ sk: rK, ek: bK, x1: rX, y1: rY, x2: bX, y2: bY });
            break;
          case 6: segs.push({ sk: bK, ek: tK, x1: bX, y1: bY, x2: tX, y2: tY }); break;
          case 7: segs.push({ sk: lK, ek: tK, x1: lX, y1: lY, x2: tX, y2: tY }); break;
          case 8: segs.push({ sk: tK, ek: lK, x1: tX, y1: tY, x2: lX, y2: lY }); break;
          case 9: segs.push({ sk: tK, ek: bK, x1: tX, y1: tY, x2: bX, y2: bY }); break;
          case 10:
            segs.push({ sk: tK, ek: rK, x1: tX, y1: tY, x2: rX, y2: rY });
            segs.push({ sk: bK, ek: lK, x1: bX, y1: bY, x2: lX, y2: lY });
            break;
          case 11: segs.push({ sk: tK, ek: rK, x1: tX, y1: tY, x2: rX, y2: rY }); break;
          case 12: segs.push({ sk: rK, ek: lK, x1: rX, y1: rY, x2: lX, y2: lY }); break;
          case 13: segs.push({ sk: rK, ek: bK, x1: rX, y1: rY, x2: bX, y2: bY }); break;
          case 14: segs.push({ sk: bK, ek: lK, x1: bX, y1: bY, x2: lX, y2: lY }); break;
        }
      }
    }

    const startMap = new Map<string, number[]>();
    for (let i = 0; i < segs.length; i++) {
      const list = startMap.get(segs[i].sk);
      if (list) list.push(i);
      else startMap.set(segs[i].sk, [i]);
    }

    const rdpClosed = (pts: [number, number][], eps: number): [number, number][] => {
      if (pts.length <= 6) return pts;
      const distLine = (p: [number, number], a: [number, number], b: [number, number]) => {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const l2 = dx * dx + dy * dy;
        if (l2 < 1e-8) return Math.hypot(p[0] - a[0], p[1] - a[1]);
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
        return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
      };
      const rdp = (arr: [number, number][]): [number, number][] => {
        if (arr.length <= 2) return arr;
        let maxD = 0, idx = 0;
        const first = arr[0], last = arr[arr.length - 1];
        for (let i = 1; i < arr.length - 1; i++) {
          const d = distLine(arr[i], first, last);
          if (d > maxD) { maxD = d; idx = i; }
        }
        if (maxD <= eps) return [first, last];
        const left = rdp(arr.slice(0, idx + 1));
        const right = rdp(arr.slice(idx));
        return [...left.slice(0, -1), ...right];
      };
      // Split at farthest pair so closed loop preserves sharp bridge corners
      let farA = 0, farB = Math.floor(pts.length / 2), bestD = -1;
      for (let i = 0; i < pts.length; i++) {
        const opp = (i + Math.floor(pts.length / 2)) % pts.length;
        const d = Math.hypot(pts[i][0] - pts[opp][0], pts[i][1] - pts[opp][1]);
        if (d > bestD) { bestD = d; farA = i; farB = opp; }
      }
      const rot = [...pts.slice(farA), ...pts.slice(0, farA)];
      const splitIdx = (farB - farA + pts.length) % pts.length;
      const s1 = rdp(rot.slice(0, splitIdx + 1));
      const s2 = rdp([...rot.slice(splitIdx), rot[0]]);
      return [...s1.slice(0, -1), ...s2.slice(0, -1)];
    };

    const used = new Uint8Array(segs.length);
    const svgPaths: string[] = [];
    const dxfPolylines: [number, number][][] = [];
    const taubinW = [0.32, -0.33, 0.28, -0.29];

    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const chain: [number, number][] = [
        [segs[i].x1, segs[i].y1],
        [segs[i].x2, segs[i].y2],
      ];
      let currKey = segs[i].ek;
      const originKey = segs[i].sk;
      let guard = 0;
      while (guard++ < 14000) {
        if (currKey === originKey) break;
        const cands = startMap.get(currKey);
        if (!cands) break;
        let nextIdx = -1;
        for (let c = 0; c < cands.length; c++) {
          if (!used[cands[c]]) { nextIdx = cands[c]; break; }
        }
        if (nextIdx === -1) break;
        used[nextIdx] = 1;
        currKey = segs[nextIdx].ek;
        chain.push([segs[nextIdx].x2, segs[nextIdx].y2]);
      }
      if (currKey !== originKey || chain.length < 10) continue;
      chain.pop();

      let pts: [number, number][] = chain.map(([gx, gy]) => [
        -halfSpanX + gx * cellX,
        -halfSpanY + gy * cellY,
      ]);

      // Gentle shrinkage-free Taubin smoothing (skips straight bridge edges cleanly)
      for (const w of taubinW) {
        const next: [number, number][] = new Array(pts.length);
        const len = pts.length;
        for (let k = 0; k < len; k++) {
          const p = pts[k];
          if (Math.abs(Math.abs(p[1]) - safeBH) < cellY * 0.65) {
            next[k] = [p[0], p[1] < 0 ? -safeBH : safeBH];
            continue;
          }
          const prev = pts[(k - 1 + len) % len];
          const nxPt = pts[(k + 1) % len];
          next[k] = [
            p[0] + w * (0.5 * (prev[0] + nxPt[0]) - p[0]),
            p[1] + w * (0.5 * (prev[1] + nxPt[1]) - p[1]),
          ];
        }
        pts = next;
      }

      // Drop tiny pinhole voids (< 25 mm²)
      let area2 = 0;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], b = pts[(k + 1) % pts.length];
        area2 += a[0] * b[1] - b[0] * a[1];
      }
      if (Math.abs(area2) * 0.5 < 25) continue;

      const cleanPts = rdpClosed(pts, 0.16).map(([x, y]): [number, number] => [
        Number(x.toFixed(2)),
        Number(y.toFixed(2)),
      ]);
      if (cleanPts.length < 6) continue;

      const dStr = cleanPts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ') + ' Z';
      svgPaths.push(
        `<path d="${dStr}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`
      );
      dxfPolylines.push(cleanPts);
    }

    if (svgPaths.length === 0) {
      return analyticalFallback();
    }
    return { svgPaths, dxfPolylines };
  }
}

// 8. AxisLab_MegaMathEngines_Full (Lanterns, Organizers, Calendars, Cake Stands, Halftone)
export class MegaMathDispatch {
  static generateLantern(params: Record<string, any>): EngineOutput {
    const sides = Math.max(3, Math.round(Number(params.sides) || 6));
    const bR = Number(params.bottomRadius) || 90;
    const tR = Number(params.topRadius) || 45;
    const h = Number(params.height) || 180;
    const t = Number(params.thickness) || 3;
    const addHandle = params.addHandle === 'نعم' || params.addHandle === true;

    const bottomSideW = 2 * bR * Math.sin(Math.PI / sides);
    const topSideW = 2 * tR * Math.sin(Math.PI / sides);
    const dx = bR - tR;
    const slantH = Math.sqrt(dx * dx + h * h);
    const tabW = bottomSideW / 3;

    // Trapezoid side panel vertices (counter-clockwise)
    const sidePts: [number, number][] = [
      [-bottomSideW / 2, 0],
      [-tabW / 2, 0],
      [-tabW / 2, -t],
      [tabW / 2, -t],
      [tabW / 2, 0],
      [bottomSideW / 2, 0],
      [topSideW / 2, -slantH],
      [-topSideW / 2, -slantH],
    ];
    const sidePath =
      sidePts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';

    // Regular Polygon Base with edge mating slots matching the side panel tabs
    const baseCx = bR * 2.1;
    const baseCy = -slantH / 2;
    const polyPts: [number, number][] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides;
      polyPts.push([baseCx + bR * Math.cos(a), baseCy + bR * Math.sin(a)]);
    }
    const polyPath = polyPts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';

    const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [
      { layer: 'CUT', points: sidePts, closed: true },
      { layer: 'CUT', points: polyPts, closed: true },
    ];

    // Add mating base slots along each polygon edge (inset slightly from edge)
    let baseSlotsSvg = '';
    for (let i = 0; i < sides; i++) {
      const p1 = polyPts[i];
      const p2 = polyPts[(i + 1) % sides];
      const ex = p2[0] - p1[0];
      const ey = p2[1] - p1[1];
      const eLen = Math.hypot(ex, ey) || 1;
      const ux = ex / eLen;
      const uy = ey / eLen;
      // Inward normal toward base center
      let nx = -uy;
      let ny = ux;
      const midX = (p1[0] + p2[0]) * 0.5;
      const midY = (p1[1] + p2[1]) * 0.5;
      if ((baseCx - midX) * nx + (baseCy - midY) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const inset = Math.min(bR * 0.2, Math.max(4, t * 1.4));
      const sCx = midX + nx * inset;
      const sCy = midY + ny * inset;
      const hw = tabW * 0.5;
      const ht = t * 0.5;
      const slotPts: [number, number][] = [
        [sCx - ux * hw - nx * ht, sCy - uy * hw - ny * ht],
        [sCx + ux * hw - nx * ht, sCy + uy * hw - ny * ht],
        [sCx + ux * hw + nx * ht, sCy + uy * hw + ny * ht],
        [sCx - ux * hw + nx * ht, sCy - uy * hw + ny * ht],
      ];
      dxfPaths.push({ layer: 'CUT', points: slotPts, closed: true });
      baseSlotsSvg += `<path d="${slotPts.map((pt, k) => `${k === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ')} Z" stroke="#ef4444" data-layer="CUT" />\n`;
    }

    let handleSvg = '';
    if (addHandle) {
      const hx = baseCx;
      const hy = baseCy - bR - 45;
      const hw = tR * 1.2;
      const hh = tR * 0.7;
      const holeR = tR * 0.22;
      handleSvg = `<g transform="translate(${hx}, ${hy})">
          <rect x="${-hw / 2}" y="0" width="${hw}" height="${hh}" rx="8" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />
          <circle cx="0" cy="${hh / 2}" r="${holeR}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />
        </g>`;
      dxfPaths.push({
        layer: 'CUT',
        points: [
          [hx - hw / 2, hy],
          [hx + hw / 2, hy],
          [hx + hw / 2, hy + hh],
          [hx - hw / 2, hy + hh],
        ],
        closed: true,
      });
      const holePts: [number, number][] = [];
      for (let k = 0; k < 32; k++) {
        const a = (k * 2 * Math.PI) / 32;
        holePts.push([hx + holeR * Math.cos(a), hy + hh / 2 + holeR * Math.sin(a)]);
      }
      dxfPaths.push({ layer: 'CUT', points: holePts, closed: true });
    }

    const totalW = Math.ceil(bottomSideW + bR * 3.5);
    const totalH = Math.ceil(slantH + 80);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-bottomSideW / 2 - 20} ${-slantH - 60} ${totalW} ${totalH}" width="${totalW}mm" height="${totalH}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${sidePath}" stroke="#ef4444" data-layer="CUT" />
        <text x="0" y="${-slantH / 2}" fill="#3b82f6" font-size="7" font-family="monospace" text-anchor="middle" data-layer="SCORE">FACE x${sides}</text>
        <path d="${polyPath}" stroke="#ef4444" data-layer="CUT" />
        ${baseSlotsSvg}
        <text x="${baseCx}" y="${baseCy}" fill="#3b82f6" font-size="7" font-family="monospace" text-anchor="middle" data-layer="SCORE">BASE (${sides} SIDES)</text>
        ${handleSvg}
      </g>
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: totalW,
      heightMm: totalH,
      partsCount: sides + (addHandle ? 2 : 1),
      cutPathLengthMm: Math.round((bottomSideW + slantH * 2) * sides + sides * tabW * 2),
    };
  }

  static generateSteppedOrganizer(params: Record<string, any>): EngineOutput {
    const w = Math.max(50, Number(params.width) || 180);
    const d = Math.max(50, Number(params.depth) || 150);
    const baseH = Math.max(20, Number(params.baseHeight) || 45);
    const stepCount = Math.max(2, Math.min(6, Math.round(Number(params.stepCount) || 3)));
    const t = Math.max(1.5, Math.min(10, Number(params.thickness) || 3));
    const kerf = Math.max(0, Math.min(0.5, Number(params.kerf ?? 0.15)));
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const slotW = Math.max(0.8, t - kerf);
    const gap = Math.max(12, t * 3.5);

    const totalBackH = baseH * (stepCount + 1);
    const maxStepW = (d - 2 * t) / (stepCount + 0.45);
    const effStepW = Math.max(Math.max(12, t * 3), Math.min(Number(params.stepWidth) || 40, maxStepW));
    const u0 = Math.max(t + 10, d - t - stepCount * effStepW);

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, w - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, d - 2 * t), t, fingerMode);
    const tabsBackH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, totalBackH - 2 * t), t, fingerMode);
    const tabsFrontH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, baseH - 2 * t), t, fingerMode);

    const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [];
    let svgBody = '';

    const toSvgD = (pts: [number, number][]) =>
      pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(3)} ${p[1].toFixed(3)}`).join(' ') + ' Z';
    const addCutPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${toSvgD(pts)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
    };
    const addCutRect = (x: number, y: number, rw: number, rh: number) => {
      addCutPoly([
        [x, y],
        [x + rw, y],
        [x + rw, y + rh],
        [x, y + rh],
      ]);
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // Tier riser X-positions (from back to front) and divider heights
    const tierInfo: Array<{ x: number; topV: number; innerDivH: number; tabH: number; slotCenterV: number }> = [];
    const steppedTopPts: [number, number][] = [[t, 0]];
    for (let i = 0; i < stepCount; i++) {
      const tx = Number((u0 + i * effStepW).toFixed(3));
      const topV = (i + 1) * baseH;
      steppedTopPts.push([tx, i * baseH], [tx, topV]);
      const innerDivH = Math.max(10, totalBackH - topV - t);
      const tabH = Math.max(8, Math.min(innerDivH * 0.45, baseH * 0.55));
      tierInfo.push({
        x: tx,
        topV,
        innerDivH,
        tabH,
        slotCenterV: topV + innerDivH * 0.5,
      });
    }
    steppedTopPts.push([d - t, totalBackH - baseH]);

    // 1. Left & Right Stepped Side Walls (d x totalBackH) with full comb finger joints on Front, Bottom, and Back
    const buildSteppedSideLocal = (): [number, number][] => {
      const raw: [number, number][] = [
        ...steppedTopPts,
        ...BoxMakerEngine.traceCombSide(d, totalBackH - baseH, d, totalBackH, t, tabsFrontH, 'female_even', kerf, t, t, false, false, true),
        ...BoxMakerEngine.traceCombSide(d, totalBackH, 0, totalBackH, t, tabsD, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(0, totalBackH, 0, 0, t, tabsBackH, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };

    const leftWallLocal = buildSteppedSideLocal();
    const leftOx = 0;
    const leftOy = 0;
    addCutPoly(leftWallLocal.map(([x, y]) => [x + leftOx, y + leftOy]));
    for (const ti of tierInfo) {
      const sh = Math.max(4, ti.tabH - kerf);
      addCutRect(leftOx + ti.x - slotW * 0.5, leftOy + ti.slotCenterV - sh * 0.5, slotW, sh);
    }
    addLabel(leftOx + d * 0.38, leftOy + totalBackH - baseH * 0.55, `LEFT STEPPED WALL (${d}x${totalBackH})`);

    const rightOx = d + gap;
    const rightOy = 0;
    const rightWallPts = BoxMakerEngine.mirrorPolygonX(
      leftWallLocal.map(([x, y]) => [x + rightOx, y + rightOy]),
      rightOx,
      d
    );
    addCutPoly(rightWallPts);
    for (const ti of tierInfo) {
      const sh = Math.max(4, ti.tabH - kerf);
      const mirroredX = rightOx + (d - ti.x);
      addCutRect(mirroredX - slotW * 0.5, rightOy + ti.slotCenterV - sh * 0.5, slotW, sh);
    }
    addLabel(rightOx + d * 0.62, rightOy + totalBackH - baseH * 0.55, `RIGHT STEPPED WALL (${d}x${totalBackH})`);

    // 2. Back Wall (w x totalBackH, flat open top, comb fingers on Bottom, Left, Right)
    const backOx = rightOx + d + gap;
    const backOy = 0;
    addCutPoly(BoxMakerEngine.buildCombPanel('front_back', w, totalBackH, t, tabsW, tabsBackH, kerf, backOx, backOy, true).points);
    addLabel(backOx + w * 0.5, backOy + totalBackH * 0.5, `BACK WALL (${w}x${totalBackH})`);

    // 3. Row 2: Bottom Base Plate (w x d, comb fingers on all 4 edges + divider bottom lock slots) & Front Lip Wall (w x baseH)
    const row2Y = totalBackH + gap;
    const baseOx = 0;
    const baseOy = row2Y;
    addCutPoly(BoxMakerEngine.buildCombPanel('bottom_top', w, d, t, tabsW, tabsD, kerf, baseOx, baseOy, false).points);
    const baseTabW = Math.max(12, Math.min((w - 2 * t) * 0.34, 34));
    for (const ti of tierInfo) {
      const sw = Math.max(6, baseTabW - kerf);
      addCutRect(baseOx + (w - sw) * 0.5, baseOy + ti.x - slotW * 0.5, sw, slotW);
    }
    addLabel(baseOx + w * 0.5, baseOy + d * 0.5, `BASE PLATE (${w}x${d})`);

    const frontOx = baseOx + w + gap;
    const frontOy = row2Y;
    addCutPoly(BoxMakerEngine.buildCombPanel('front_back', w, baseH, t, tabsW, tabsFrontH, kerf, frontOx, frontOy, true).points);
    addLabel(frontOx + w * 0.5, frontOy + baseH * 0.5, `FRONT LIP (${w}x${baseH})`);

    // 4. Stepped Interior Tier Dividers (with kerf-compensated Left/Right wall tabs & Bottom base lock tab)
    let divY = frontOy + baseH + gap;
    let divX = frontOx;
    let maxDivBottomY = row2Y + d;
    const innerW = Math.max(20, w - 2 * t);
    for (let i = 0; i < tierInfo.length; i++) {
      const ti = tierInfo[i];
      const divH = ti.innerDivH;
      const drawnTabH = ti.tabH + kerf;
      const tabTop = Math.max(2, (divH - drawnTabH) * 0.5);
      const tabBot = Math.min(divH - 2, tabTop + drawnTabH);
      const drawnBaseTabW = baseTabW + kerf;
      const bTabLeft = (w - drawnBaseTabW) * 0.5;
      const bTabRight = bTabLeft + drawnBaseTabW;

      const divPts = BoxMakerEngine.cleanPolygonPoints([
        [divX + t, divY],
        [divX + t + innerW, divY],
        [divX + t + innerW, divY + tabTop],
        [divX + w, divY + tabTop],
        [divX + w, divY + tabBot],
        [divX + t + innerW, divY + tabBot],
        [divX + t + innerW, divY + divH],
        [divX + bTabRight, divY + divH],
        [divX + bTabRight, divY + divH + t],
        [divX + bTabLeft, divY + divH + t],
        [divX + bTabLeft, divY + divH],
        [divX + t, divY + divH],
        [divX + t, divY + tabBot],
        [divX, divY + tabBot],
        [divX, divY + tabTop],
        [divX + t, divY + tabTop],
      ]);
      addCutPoly(divPts);
      addLabel(divX + w * 0.5, divY + divH * 0.5, `TIER DIVIDER ${i + 1} (${w}x${Math.round(divH + t)})`);
      divY += divH + t + gap;
      maxDivBottomY = Math.max(maxDivBottomY, divY);
    }

    const totalW = Math.max(backOx + w, frontOx + w) + 20;
    const totalH = maxDivBottomY + 12;

    let cutPathLengthMm = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutPathLengthMm += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${totalW + 20} ${totalH + 20}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`;
    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 5 + tierInfo.length,
      cutPathLengthMm: Math.round(cutPathLengthMm),
    };
  }

  static generateCalendarDial(params: Record<string, any>): EngineOutput {
    const outerR = Number(params.outerRadius) || 120;
    const ringW = Number(params.ringWidth) || 35;
    const teeth = Math.max(7, Number(params.teethCount) || 31);
    const labels = String(params.labelsArray || '1,2,3,4,5,6,7,8,9,10,11,12')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const innerR = Math.max(15, outerR - ringW);
    const rootR = outerR - 4;
    const angleStep = (Math.PI * 2) / teeth;

    const gearPts: [number, number][] = [];
    for (let i = 0; i < teeth; i++) {
      const a1 = i * angleStep;
      const a2 = (i + 0.5) * angleStep;
      gearPts.push([rootR * Math.cos(a1), rootR * Math.sin(a1)]);
      gearPts.push([outerR * Math.cos(a2), outerR * Math.sin(a2)]);
    }
    const gearPath = gearPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ') + ' Z';

    const textR = innerR + ringW / 2;
    const labelAngle = 360 / Math.max(1, labels.length);
    let textSvg = '';
    labels.forEach((lbl, idx) => {
      textSvg += `<text x="0" y="${-textR.toFixed(1)}" transform="rotate(${(idx * labelAngle).toFixed(1)})" font-size="${(ringW * 0.28).toFixed(1)}" font-family="monospace" text-anchor="middle" fill="#3b82f6" data-layer="SCORE">${lbl}</text>\n`;
    });

    const box = (outerR + 15) * 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-outerR - 15} ${-outerR - 15} ${box} ${box}" width="${box}mm" height="${box}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${gearPath}" stroke="#ef4444" data-layer="CUT" />
        <circle cx="0" cy="0" r="${innerR}" stroke="#ef4444" data-layer="CUT" />
        ${textSvg}
      </g>
    </svg>`;

    const innerCirclePts: [number, number][] = [];
    for (let k = 0; k < 64; k++) {
      const a = (k * 2 * Math.PI) / 64;
      innerCirclePts.push([innerR * Math.cos(a), innerR * Math.sin(a)]);
    }

    return {
      svg,
      dxf: convertPathsToDXF([
        { layer: 'CUT', points: gearPts, closed: true },
        { layer: 'CUT', points: innerCirclePts, closed: true },
      ]),
      widthMm: box,
      heightMm: box,
      partsCount: 1,
      cutPathLengthMm: Math.round(2 * Math.PI * (outerR + innerR)),
    };
  }

  static generateCakeStand(params: Record<string, any>): EngineOutput {
    const tiers = Math.max(1, Math.min(6, Number(params.tiersCount) || 3));
    const bR = Number(params.bottomRadius) || 140;
    const tR = Number(params.topRadius) || 70;
    const totalH = Number(params.totalHeight) || 260;
    const t = Number(params.thickness) || 3;

    const rStep = tiers > 1 ? (bR - tR) / (tiers - 1) : 0;
    let curX = 0;
    let svgContent = '';
    const pillarW = bR * 0.45;
    const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [];

    for (let i = 0; i < tiers; i++) {
      const r = bR - i * rStep;
      const cx = curX + r;
      const cy = bR;
      const hw = pillarW / 2;
      const ht = Math.min(t / 2, hw - 0.5);
      const crossPts: [number, number][] = [
        [cx - ht, cy - hw],
        [cx + ht, cy - hw],
        [cx + ht, cy - ht],
        [cx + hw, cy - ht],
        [cx + hw, cy + ht],
        [cx + ht, cy + ht],
        [cx + ht, cy + hw],
        [cx - ht, cy + hw],
        [cx - ht, cy + ht],
        [cx - hw, cy + ht],
        [cx - hw, cy - ht],
        [cx - ht, cy - ht],
      ];
      const crossD =
        crossPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ') + ' Z';
      svgContent += `<circle cx="${cx}" cy="${cy}" r="${r}" stroke="#ef4444" data-layer="CUT" />\n`;
      svgContent += `<path d="${crossD}" stroke="#ef4444" data-layer="CUT" />\n`;

      const circlePts: [number, number][] = [];
      for (let k = 0; k < 64; k++) {
        const a = (k * 2 * Math.PI) / 64;
        circlePts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
      dxfPaths.push({ layer: 'CUT', points: circlePts, closed: true });
      dxfPaths.push({ layer: 'CUT', points: crossPts, closed: true });
      curX += r * 2 + 15;
    }

    const py = bR * 2 + 20;
    const halfH = totalH * 0.5;
    const p1Cx = pillarW * 0.5;
    const p2OffX = pillarW + 20;
    const p2Cx = p2OffX + pillarW * 0.5;
    // Pillar 1: central slot from top edge down to halfH
    const pillar1Pts: [number, number][] = [
      [0, py + totalH],
      [pillarW, py + totalH],
      [pillarW * 0.75, py],
      [p1Cx + t / 2, py],
      [p1Cx + t / 2, py + halfH],
      [p1Cx - t / 2, py + halfH],
      [p1Cx - t / 2, py],
      [pillarW * 0.25, py],
    ];
    // Pillar 2: central slot from bottom edge up to halfH
    const pillar2Pts: [number, number][] = [
      [p2OffX, py + totalH],
      [p2Cx - t / 2, py + totalH],
      [p2Cx - t / 2, py + halfH],
      [p2Cx + t / 2, py + halfH],
      [p2Cx + t / 2, py + totalH],
      [p2OffX + pillarW, py + totalH],
      [p2OffX + pillarW * 0.75, py],
      [p2OffX + pillarW * 0.25, py],
    ];
    const toPathD = (arr: [number, number][]) =>
      arr.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ') + ' Z';
    svgContent += `<path d="${toPathD(pillar1Pts)}" stroke="#ef4444" data-layer="CUT" />\n`;
    svgContent += `<path d="${toPathD(pillar2Pts)}" stroke="#ef4444" data-layer="CUT" />\n`;
    dxfPaths.push({ layer: 'CUT', points: pillar1Pts, closed: true });
    dxfPaths.push({ layer: 'CUT', points: pillar2Pts, closed: true });

    const totalW = Math.max(curX, pillarW * 2 + 40);
    const fullH = py + totalH + 15;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${totalW + 20} ${fullH + 20}" width="${Math.round(totalW)}mm" height="${Math.round(fullH)}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">${svgContent}</g>
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(fullH),
      partsCount: tiers + 2,
      cutPathLengthMm: Math.round(tiers * 2 * Math.PI * bR + totalH * 4),
    };
  }

  static generateWaveHalftone(params: Record<string, any>): EngineOutput {
    const w = Math.max(40, Number(params.width) || 220);
    const imgFile = params.imageFile;
    const hasImg =
      imgFile &&
      Array.isArray(imgFile.luma) &&
      Number(imgFile.gridW) > 2 &&
      Number(imgFile.gridH) > 2;
    const h = hasImg
      ? Math.max(40, Math.round(w / Math.max(0.25, Number(imgFile.aspectRatio) || 1.375)))
      : Math.max(40, Number(params.height) || 160);

    const rawStyle = String(params.style || 'dots');
    const styleKey = rawStyle.startsWith('hexagons')
      ? 'hexagons'
      : rawStyle.startsWith('diamonds')
      ? 'diamonds'
      : rawStyle.startsWith('waveModulation')
      ? 'waveModulation'
      : rawStyle.startsWith('spiralEngrave')
      ? 'spiralEngrave'
      : rawStyle.startsWith('crossHatch')
      ? 'crossHatch'
      : rawStyle.startsWith('lines')
      ? 'lines'
      : 'dots';

    const gridTopo = String(params.gridTopology || 'Hexagonal');
    const isHexGrid = gridTopo.includes('Hexagonal') || gridTopo.includes('سداسي');
    const isRotated45 = gridTopo.includes('45') || gridTopo.includes('مائلة');

    const res = Math.max(1.5, Number(params.resolution) || 4.5);
    const maxScale = Math.max(0.4, Number(params.maxScale) || 2.1);
    const gamma = Math.max(0.3, Math.min(3.0, Number(params.gamma) || 1.15));
    const contrastBoost = Number.isFinite(Number(params.contrastBoost))
      ? Number(params.contrastBoost)
      : 25;
    const invertTone =
      params.invertTone === true || params.invertTone === 'نعم' || params.invertTone === 'true';
    const cutMode = String(params.cutSilhouette || 'إطار مستطيل');

    // Preprocess image luminance field with Dynamic Histogram Normalization + Unsharp Edge Detail Boost
    let normDarknessGrid: Float32Array | null = null;
    let alphaGrid: Float32Array | null = null;
    let gW = 0;
    let gH = 0;

    if (hasImg) {
      gW = Number(imgFile.gridW);
      gH = Number(imgFile.gridH);
      const rawLuma = imgFile.luma as number[];
      const rawAlpha = Array.isArray(imgFile.alpha) ? (imgFile.alpha as number[]) : null;
      const n = gW * gH;
      const baseDark = new Float32Array(n);
      alphaGrid = new Float32Array(n);

      let minL = 255;
      let maxL = 0;
      for (let i = 0; i < n; i++) {
        const a = rawAlpha ? Number(rawAlpha[i] ?? 255) : 255;
        alphaGrid[i] = a;
        if (a >= 32) {
          const l = Number(rawLuma[i] ?? 255);
          if (l < minL) minL = l;
          if (l > maxL) maxL = l;
        }
      }
      const spanL = Math.max(18, maxL - minL);
      for (let i = 0; i < n; i++) {
        if (alphaGrid[i] < 32) {
          baseDark[i] = 0;
          continue;
        }
        const l = Number(rawLuma[i] ?? 255);
        const normL = Math.max(0, Math.min(1, (l - minL) / spanL));
        let d = invertTone ? normL : 1 - normL;
        baseDark[i] = d;
      }

      // Unsharp Masking (3x3 Laplacian detail boost) + Contrast S-curve + Gamma correction
      normDarknessGrid = new Float32Array(n);
      const sharpAmount = (contrastBoost / 100) * 0.85;
      const contrastFactor = 1 + (contrastBoost / 100) * 0.65;

      for (let y = 0; y < gH; y++) {
        for (let x = 0; x < gW; x++) {
          const idx = y * gW + x;
          if (alphaGrid[idx] < 32) {
            normDarknessGrid[idx] = 0;
            continue;
          }
          const c = baseDark[idx];
          const l = baseDark[y * gW + Math.max(0, x - 1)];
          const r = baseDark[y * gW + Math.min(gW - 1, x + 1)];
          const u = baseDark[Math.max(0, y - 1) * gW + x];
          const dn = baseDark[Math.min(gH - 1, y + 1) * gW + x];
          const blur = 0.2 * (c + l + r + u + dn);
          let boosted = c + sharpAmount * (c - blur);
          boosted = 0.5 + (boosted - 0.5) * contrastFactor;
          boosted = Math.max(0, Math.min(1, boosted));
          normDarknessGrid[idx] = Math.pow(boosted, 1 / gamma);
        }
      }
    }

    // Sub-pixel Bilinear Sampler in mm coordinates [0..w, 0..h]
    const sampleDensityAtMm = (xMm: number, yMm: number): number => {
      if (xMm < 0 || xMm > w || yMm < 0 || yMm > h) return 0;
      if (cutMode.includes('دائرية') || cutMode.includes('Circular')) {
        const rx = w * 0.48;
        const ry = h * 0.48;
        const dx = (xMm - w * 0.5) / rx;
        const dy = (yMm - h * 0.5) / ry;
        if (dx * dx + dy * dy > 0.96) return 0;
      }
      if (!hasImg || !normDarknessGrid || !alphaGrid) {
        // Rich mathematical interference wave field when no image is loaded
        const u = (xMm / w - 0.5) * 2;
        const v = (yMm / h - 0.5) * 2;
        const radial = Math.hypot(u, v);
        const wave =
          0.5 +
          0.32 * Math.cos(radial * 7.5 - Math.atan2(v, u) * 2) +
          0.18 * Math.sin(xMm * 0.08) * Math.cos(yMm * 0.08);
        const rawD = invertTone ? 1 - wave : wave;
        const contrastFactor = 1 + (contrastBoost / 100) * 0.65;
        const adj = Math.max(0, Math.min(1, 0.5 + (rawD - 0.5) * contrastFactor));
        return Math.pow(adj, 1 / gamma);
      }

      const fx = Math.max(0, Math.min(gW - 1.001, (xMm / w) * (gW - 1)));
      const fy = Math.max(0, Math.min(gH - 1.001, (yMm / h) * (gH - 1)));
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(gW - 1, x0 + 1);
      const y1 = Math.min(gH - 1, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;

      const a00 = alphaGrid[y0 * gW + x0];
      const a10 = alphaGrid[y0 * gW + x1];
      const a01 = alphaGrid[y1 * gW + x0];
      const a11 = alphaGrid[y1 * gW + x1];
      const aInterp =
        (1 - tx) * (1 - ty) * a00 +
        tx * (1 - ty) * a10 +
        (1 - tx) * ty * a01 +
        tx * ty * a11;
      if (aInterp < 48) return 0;

      const d00 = normDarknessGrid[y0 * gW + x0];
      const d10 = normDarknessGrid[y0 * gW + x1];
      const d01 = normDarknessGrid[y1 * gW + x0];
      const d11 = normDarknessGrid[y1 * gW + x1];
      return (
        (1 - tx) * (1 - ty) * d00 +
        tx * (1 - ty) * d10 +
        (1 - tx) * ty * d01 +
        tx * ty * d11
      );
    };

    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [];
    let svgCut = '';
    let svgEngravePaths = '';
    let svgEngraveShapes = '';
    let count = 0;
    let totalEngraveLenMm = 0;

    // 1. Outer CUT Contour (Rectangle / Circular Medallion / Auto Alpha Silhouette / None)
    if (cutMode.includes('دائرية') || cutMode.includes('Circular')) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const rx = w * 0.49;
      const ry = h * 0.49;
      const pts: [number, number][] = [];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push([
          Number((cx + rx * Math.cos(a)).toFixed(2)),
          Number((cy + ry * Math.sin(a)).toFixed(2)),
        ]);
      }
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgCut += `<ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
      totalEngraveLenMm += Math.PI * (rx + ry);
    } else if (
      (cutMode.includes('Alpha') || cutMode.includes('الشفافة')) &&
      hasImg &&
      alphaGrid
    ) {
      // Trace alpha silhouette with ImageToVectorEngine
      const alphaField = Array.from(alphaGrid).map((v) => Math.round(v));
      const alphaLoops = ImageToVectorEngine.traceAlphaSilhouetteLoops(alphaField, gW, gH, w, h);
      if (alphaLoops.length > 0) {
        for (const loop of alphaLoops) {
          dxfPaths.push({ layer: 'CUT', points: loop, closed: true });
          let d = `M ${loop[0][0].toFixed(2)} ${loop[0][1].toFixed(2)}`;
          for (let i = 1; i < loop.length; i++) {
            d += ` L ${loop[i][0].toFixed(2)} ${loop[i][1].toFixed(2)}`;
          }
          d += ' Z';
          svgCut += `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
        }
      } else {
        svgCut += `<rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
        dxfPaths.push({
          layer: 'CUT',
          points: [
            [0, 0],
            [w, 0],
            [w, h],
            [0, h],
          ],
          closed: true,
        });
      }
    } else if (!cutMode.includes('بدون') && !cutMode.includes('Engrave Only')) {
      svgCut += `<rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
      dxfPaths.push({
        layer: 'CUT',
        points: [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ],
        closed: true,
      });
      totalEngraveLenMm += (w + h) * 2;
    }

    // 2. Execute Selected Halftone / Engraving Topology
    if (styleKey === 'waveModulation') {
      // Continuous FM/AM Sinusoidal Wave Engraving in Boustrophedon (zig-zag) order
      const margin = Math.max(2, res * 0.6);
      const stepX = Math.max(0.45, Math.min(1.2, res * 0.22));
      let rowIdx = 0;

      for (let y0 = margin; y0 <= h - margin; y0 += res) {
        const isReverse = rowIdx % 2 === 1;
        rowIdx++;
        let currentSegment: [number, number][] = [];
        let phase = 0;

        const numSteps = Math.max(10, Math.floor((w - margin * 2) / stepX));
        for (let s = 0; s <= numSteps; s++) {
          const idx = isReverse ? numSteps - s : s;
          const x = margin + (idx / numSteps) * (w - margin * 2);
          const density = sampleDensityAtMm(x, y0);

          if (density < 0.04) {
            if (currentSegment.length >= 2) {
              dxfPaths.push({ layer: 'ENGRAVE', points: currentSegment, closed: false });
              let d = `M ${currentSegment[0][0]} ${currentSegment[0][1]}`;
              for (let k = 1; k < currentSegment.length; k++) {
                d += ` L ${currentSegment[k][0]} ${currentSegment[k][1]}`;
              }
              svgEngravePaths += `${d} `;
              count++;
            }
            currentSegment = [];
            continue;
          }

          // Frequency and amplitude both scale with local tonal density (FM + AM hybrid)
          const freqMm = (1.1 + density * 2.8) * ((Math.PI * 2) / Math.max(2.2, res * 1.15));
          phase += freqMm * stepX * (isReverse ? -1 : 1);
          const amp = Math.pow(density, 0.85) * maxScale * 0.92;
          const yMod = y0 + amp * Math.sin(phase);
          const pt: [number, number] = [Number(x.toFixed(2)), Number(yMod.toFixed(2))];
          if (currentSegment.length > 0) {
            const prev = currentSegment[currentSegment.length - 1];
            totalEngraveLenMm += Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
          }
          currentSegment.push(pt);
        }

        if (currentSegment.length >= 2) {
          dxfPaths.push({ layer: 'ENGRAVE', points: currentSegment, closed: false });
          let d = `M ${currentSegment[0][0]} ${currentSegment[0][1]}`;
          for (let k = 1; k < currentSegment.length; k++) {
            d += ` L ${currentSegment[k][0]} ${currentSegment[k][1]}`;
          }
          svgEngravePaths += `${d} `;
          count++;
        }
      }
    } else if (styleKey === 'spiralEngrave') {
      // Continuous Archimedean Spiral Engraving with FM/AM Tonal Wave Modulation
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.min(w, h) * 0.47;
      const pitchR = Math.max(1.4, res * 0.85);
      const maxTurns = maxR / pitchR;
      const maxTheta = maxTurns * Math.PI * 2;

      let theta = Math.PI * 0.5;
      let carrierPhase = 0;
      let currentRun: [number, number][] = [];

      while (theta <= maxTheta) {
        const baseR = (theta / (Math.PI * 2)) * pitchR;
        const arcStepMm = Math.max(0.45, Math.min(1.1, res * 0.22));
        const dTheta = arcStepMm / Math.max(2.5, baseR);
        const xCenter = cx + baseR * Math.cos(theta);
        const yCenter = cy + baseR * Math.sin(theta);
        const density = sampleDensityAtMm(xCenter, yCenter);

        if (density >= 0.03) {
          carrierPhase += (1.2 + density * 2.4) * (arcStepMm / Math.max(1.5, res * 0.45));
          const radialOffset = Math.pow(density, 0.85) * Math.min(maxScale, pitchR * 0.46) * Math.sin(carrierPhase);
          const rMod = baseR + radialOffset;
          const px = Number((cx + rMod * Math.cos(theta)).toFixed(2));
          const py = Number((cy + rMod * Math.sin(theta)).toFixed(2));
          if (currentRun.length > 0) {
            const prev = currentRun[currentRun.length - 1];
            totalEngraveLenMm += Math.hypot(px - prev[0], py - prev[1]);
          }
          currentRun.push([px, py]);
        } else if (currentRun.length >= 2) {
          dxfPaths.push({ layer: 'ENGRAVE', points: currentRun, closed: false });
          let d = `M ${currentRun[0][0]} ${currentRun[0][1]}`;
          for (let k = 1; k < currentRun.length; k++) {
            d += ` L ${currentRun[k][0]} ${currentRun[k][1]}`;
          }
          svgEngravePaths += `${d} `;
          count++;
          currentRun = [];
        } else {
          currentRun = [];
        }
        theta += dTheta;
      }

      if (currentRun.length >= 2) {
        dxfPaths.push({ layer: 'ENGRAVE', points: currentRun, closed: false });
        let d = `M ${currentRun[0][0]} ${currentRun[0][1]}`;
        for (let k = 1; k < currentRun.length; k++) {
          d += ` L ${currentRun[k][0]} ${currentRun[k][1]}`;
        }
        svgEngravePaths += `${d} `;
        count++;
      }
    } else if (styleKey === 'crossHatch') {
      // 4-Tier Multi-Angle Guilloche Cross-Hatching (45°, 135°, 0°, 90°) with Boustrophedon sorting
      const margin = Math.max(2, res * 0.5);
      const pitch = Math.max(1.4, res * 0.72);
      const layers: Array<{ angleDeg: number; threshold: number }> = [
        { angleDeg: 45, threshold: 0.18 },
        { angleDeg: 135, threshold: 0.42 },
        { angleDeg: 0, threshold: 0.66 },
        { angleDeg: 90, threshold: 0.84 },
      ];

      const cx = w * 0.5;
      const cy = h * 0.5;
      const diagR = Math.hypot(w, h) * 0.52;

      for (const layerSpec of layers) {
        const rad = (layerSpec.angleDeg * Math.PI) / 180;
        const cosA = Math.cos(rad);
        const sinA = Math.sin(rad);
        const nx = -sinA;
        const ny = cosA;
        const sampleStep = Math.max(0.6, pitch * 0.35);

        let lineIdx = 0;
        for (let offset = -diagR; offset <= diagR; offset += pitch) {
          const isRev = lineIdx % 2 === 1;
          lineIdx++;
          const lineOriginX = cx + nx * offset;
          const lineOriginY = cy + ny * offset;

          let inRun = false;
          let runStartPt: [number, number] = [0, 0];
          let lastValidPt: [number, number] = [0, 0];

          const totalSteps = Math.ceil((diagR * 2) / sampleStep);
          for (let s = 0; s <= totalSteps; s++) {
            const idx = isRev ? totalSteps - s : s;
            const tPos = -diagR + idx * sampleStep;
            const px = lineOriginX + cosA * tPos;
            const py = lineOriginY + sinA * tPos;

            const insideBounds =
              px >= margin && px <= w - margin && py >= margin && py <= h - margin;
            const density = insideBounds ? sampleDensityAtMm(px, py) : 0;
            const active = insideBounds && density >= layerSpec.threshold;

            if (active && !inRun) {
              inRun = true;
              runStartPt = [Number(px.toFixed(2)), Number(py.toFixed(2))];
              lastValidPt = runStartPt;
            } else if (active && inRun) {
              lastValidPt = [Number(px.toFixed(2)), Number(py.toFixed(2))];
            } else if (!active && inRun) {
              inRun = false;
              const segLen = Math.hypot(
                lastValidPt[0] - runStartPt[0],
                lastValidPt[1] - runStartPt[1]
              );
              if (segLen >= Math.max(0.9, pitch * 0.45)) {
                svgEngravePaths += `M ${runStartPt[0]} ${runStartPt[1]} L ${lastValidPt[0]} ${lastValidPt[1]} `;
                dxfPaths.push({
                  layer: 'ENGRAVE',
                  points: [runStartPt, lastValidPt],
                  closed: false,
                });
                totalEngraveLenMm += segLen;
                count++;
              }
            }
          }
          if (inRun) {
            const segLen = Math.hypot(
              lastValidPt[0] - runStartPt[0],
              lastValidPt[1] - runStartPt[1]
            );
            if (segLen >= Math.max(0.9, pitch * 0.45)) {
              svgEngravePaths += `M ${runStartPt[0]} ${runStartPt[1]} L ${lastValidPt[0]} ${lastValidPt[1]} `;
              dxfPaths.push({
                layer: 'ENGRAVE',
                points: [runStartPt, lastValidPt],
                closed: false,
              });
              totalEngraveLenMm += segLen;
              count++;
            }
          }
        }
      }
    } else {
      // Discrete Cell Topologies: Dots, Hexagons, Diamonds, or Variable Scanline Dashes
      // Generate sample centers using Hexagonal Staggered (60°), Rotated 45° Screen, or Orthogonal Lattice
      const margin = Math.max(2, res * 0.55);
      const cellCenters: [number, number][] = [];

      if (isRotated45) {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const diagR = Math.hypot(w, h) * 0.52;
        const cos45 = Math.SQRT1_2;
        const sin45 = Math.SQRT1_2;
        let rowIdx = 0;
        for (let v = -diagR; v <= diagR; v += res) {
          const isRev = rowIdx % 2 === 1;
          rowIdx++;
          const rowPts: [number, number][] = [];
          for (let u = -diagR; u <= diagR; u += res) {
            const px = cx + u * cos45 - v * sin45;
            const py = cy + u * sin45 + v * cos45;
            if (px >= margin && px <= w - margin && py >= margin && py <= h - margin) {
              rowPts.push([px, py]);
            }
          }
          if (isRev) rowPts.reverse();
          cellCenters.push(...rowPts);
        }
      } else {
        const rowPitchY = isHexGrid ? res * 0.8660254 : res;
        let rowIdx = 0;
        for (let y = margin; y <= h - margin; y += rowPitchY) {
          const isOddRow = rowIdx % 2 === 1;
          const xOffset = isHexGrid && isOddRow ? res * 0.5 : 0;
          const rowPts: [number, number][] = [];
          for (let x = margin + xOffset; x <= w - margin; x += res) {
            rowPts.push([x, y]);
          }
          // Boustrophedon alternating row order for fast CNC laser traversal
          if (isOddRow) rowPts.reverse();
          cellCenters.push(...rowPts);
          rowIdx++;
        }
      }

      for (const [x, y] of cellCenters) {
        const density = sampleDensityAtMm(x, y);
        if (density <= 0.04) continue;
        // True Area-Proportional Halftone Scaling: radius proportional to sqrt(density)
        const areaPropScale = Math.sqrt(density) * maxScale;
        if (areaPropScale < 0.24) continue;

        count++;
        if (styleKey === 'dots') {
          const r = Number(areaPropScale.toFixed(2));
          svgEngraveShapes += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          const circlePts: [number, number][] = [];
          const segs = r > 2.2 ? 16 : 12;
          for (let k = 0; k < segs; k++) {
            const ang = (k / segs) * Math.PI * 2;
            circlePts.push([
              Number((x + r * Math.cos(ang)).toFixed(2)),
              Number((y + r * Math.sin(ang)).toFixed(2)),
            ]);
          }
          dxfPaths.push({ layer: 'ENGRAVE', points: circlePts, closed: true });
          totalEngraveLenMm += 2 * Math.PI * r;
        } else if (styleKey === 'hexagons') {
          const r = areaPropScale * 1.05;
          const hexPts: [number, number][] = [];
          let polyStr = '';
          for (let k = 0; k < 6; k++) {
            const ang = (k * Math.PI) / 3 + Math.PI / 6;
            const px = Number((x + r * Math.cos(ang)).toFixed(2));
            const py = Number((y + r * Math.sin(ang)).toFixed(2));
            hexPts.push([px, py]);
            polyStr += `${px},${py} `;
          }
          svgEngraveShapes += `<polygon points="${polyStr.trim()}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          dxfPaths.push({ layer: 'ENGRAVE', points: hexPts, closed: true });
          totalEngraveLenMm += 6 * r;
        } else if (styleKey === 'lines') {
          const halfL = density * maxScale * 1.15;
          const x1 = Number((x - halfL).toFixed(2));
          const x2 = Number((x + halfL).toFixed(2));
          const yFixed = Number(y.toFixed(2));
          svgEngravePaths += `M ${x1} ${yFixed} L ${x2} ${yFixed} `;
          dxfPaths.push({
            layer: 'ENGRAVE',
            points: [
              [x1, yFixed],
              [x2, yFixed],
            ],
            closed: false,
          });
          totalEngraveLenMm += halfL * 2;
        } else {
          // Diamonds
          const sc = areaPropScale * 1.12;
          const pts: [number, number][] = [
            [Number(x.toFixed(2)), Number((y - sc).toFixed(2))],
            [Number((x + sc).toFixed(2)), Number(y.toFixed(2))],
            [Number(x.toFixed(2)), Number((y + sc).toFixed(2))],
            [Number((x - sc).toFixed(2)), Number(y.toFixed(2))],
          ];
          svgEngraveShapes += `<polygon points="${pts.map((p) => `${p[0]},${p[1]}`).join(' ')}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          dxfPaths.push({
            layer: 'ENGRAVE',
            points: pts,
            closed: true,
          });
          totalEngraveLenMm += sc * 5.66;
        }
      }
    }

    const combinedEngravePathTag = svgEngravePaths
      ? `<path d="${svgEngravePaths.trim()}" fill="none" stroke="#3b82f6" stroke-width="0.32" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`
      : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${w + 16} ${h + 16}" width="${w}mm" height="${h}mm">\n${svgCut}${combinedEngravePathTag}${svgEngraveShapes}</svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: w,
      heightMm: h,
      partsCount: Math.max(1, count + (svgCut ? 1 : 0)),
      cutPathLengthMm: Math.max(10, Math.round(totalEngraveLenMm)),
    };
  }
}

export interface ConvertToOutlinesOptions {
  decimalPlaces?: number;
  defaultFontSize?: number;
  defaultFontFamily?: string;
  preserveTextFill?: boolean;
}

const opentypeFontAtlas = new Map<string, opentype.Font>();
const requestedGoogleFontParams = new Set<string>([
  'IBM+Plex+Sans+Arabic:wght@400;500;600;700',
  'Tajawal:wght@500;700',
  'JetBrains+Mono:wght@400;500;600',
]);

function ensureGoogleFontStylesheet(googleFamilyParam?: string): void {
  if (typeof document === 'undefined' || !googleFamilyParam) return;
  const param = String(googleFamilyParam).trim();
  if (!param || requestedGoogleFontParams.has(param)) return;
  requestedGoogleFontParams.add(param);
  const id = `axislab-gfont-${param.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 64)}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${param}&display=swap`;
  document.head.appendChild(link);
}

let cachedOpentypeModule: typeof opentype | null = null;

async function ensureOpentypeModule(): Promise<typeof opentype> {
  if (cachedOpentypeModule) return cachedOpentypeModule;
  const mod = await import('opentype.js');
  cachedOpentypeModule = (mod as any).default ?? (mod as unknown as typeof opentype);
  return cachedOpentypeModule!;
}

export function registerOpentypeFont(fontFamily: string, fontOrBuffer: opentype.Font | ArrayBuffer): opentype.Font {
  const font =
    fontOrBuffer instanceof ArrayBuffer
      ? (() => {
          if (!cachedOpentypeModule) {
            throw new Error('opentype.js is not loaded yet; call loadOpentypeFont() or parseAndRegisterOpentypeFont() first.');
          }
          return cachedOpentypeModule.parse(fontOrBuffer);
        })()
      : fontOrBuffer;
  const key = String(fontFamily || 'default').trim().toLowerCase().replace(/['"]/g, '');
  opentypeFontAtlas.set(key, font);
  if (!opentypeFontAtlas.has('default')) {
    opentypeFontAtlas.set('default', font);
  }
  return font;
}

export async function parseAndRegisterOpentypeFont(
  fontFamily: string,
  fontOrBuffer: opentype.Font | ArrayBuffer
): Promise<opentype.Font> {
  if (fontOrBuffer instanceof ArrayBuffer) {
    const ot = await ensureOpentypeModule();
    return registerOpentypeFont(fontFamily, ot.parse(fontOrBuffer));
  }
  return registerOpentypeFont(fontFamily, fontOrBuffer);
}

export async function loadOpentypeFont(fontFamily: string, url: string): Promise<opentype.Font | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return await parseAndRegisterOpentypeFont(fontFamily, buf);
  } catch {
    return null;
  }
}

function buildFallbackGeometricTextPath(
  text: string,
  x: number,
  y: number,
  fontSize: number,
  textAnchor: string
): string {
  const clean = text.trim();
  if (!clean) return '';
  const charW = fontSize * 0.56;
  const charH = fontSize * 0.72;
  const gap = fontSize * 0.14;
  const totalW = clean.length * charW + Math.max(0, clean.length - 1) * gap;
  let startX = x;
  if (textAnchor === 'middle') startX = x - totalW / 2;
  else if (textAnchor === 'end') startX = x - totalW;
  const topY = y - charH * 0.78;
  const midY = y - charH * 0.39;
  const botY = y;

  const cmds: string[] = [];
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i].toUpperCase();
    if (ch === ' ') continue;
    const cx0 = startX + i * (charW + gap);
    const cx1 = cx0 + charW;
    const cxM = (cx0 + cx1) / 2;

    switch (ch) {
      case '0':
      case 'O':
      case 'D':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} Z`);
        break;
      case '1':
      case 'I':
      case '|':
        cmds.push(`M ${cxM.toFixed(2)} ${topY.toFixed(2)} L ${cxM.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '2':
      case 'Z':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '3':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} M ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case '4':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)} M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '5':
      case 'S':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '6':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case '7':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '8':
      case 'B':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} Z M ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case '9':
        cmds.push(`M ${cx1.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case 'A':
        cmds.push(`M ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cxM.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} M ${(cx0 + charW * 0.2).toFixed(2)} ${midY.toFixed(2)} L ${(cx1 - charW * 0.2).toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case 'C':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case 'E':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} M ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${(cx1 - charW * 0.15).toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case 'F':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} M ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${(cx1 - charW * 0.15).toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case 'X':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      default:
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} Z`);
        break;
    }
  }
  return cmds.join(' ');
}

/**
 * Pre-converts all <text> elements in an SVG string into pure vector <path> outlines
 * using opentype.js (when a binary Font is loaded in opentypeFontAtlas) and the sub-pixel
 * Bezier/Line vector tracer (TopperAndHoopEngine.traceArabicTextToVector), ensuring 100%
 * identical visual fidelity between the UI canvas and exported SVG/DXF files.
 */
export function convertToOutlines(svgString: string, options?: ConvertToOutlinesOptions): string {
  if (!svgString || typeof svgString !== 'string') return '';

  // Fast O(1) short-circuit when SVG contains neither <text> tags nor hidden companion paths
  if (
    !svgString.includes('<text') &&
    !svgString.includes('<TEXT') &&
    !svgString.includes('stroke-opacity="0.01"')
  ) {
    let out = svgString;
    if (!/\bstroke-linejoin=/i.test(out)) {
      out = out.replace(/<svg\b/i, '<svg stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="2"');
    }
    if (!out.includes('fill-rule=')) {
      out = out.replace(/<svg\b/i, '<svg fill-rule="evenodd" clip-rule="evenodd"');
    }
    return out;
  }

  const decimalPlaces = options?.decimalPlaces ?? 3;
  const preserveFill = Boolean(options?.preserveTextFill);

  // 1. Promote any companion hidden vector paths (stroke-opacity="0.01") and strip redundant <text class="axislab-word-text">
  const hasCompanionTracedPath =
    /<path\b[^>]*d="M[^"]+"[^>]*stroke-opacity="0\.01"/i.test(svgString) ||
    /<path\b[^>]*stroke-opacity="0\.01"[^>]*d="M[^"]+"/i.test(svgString);

  let processed = svgString.replace(
    /stroke-opacity="0\.01"/g,
    `stroke-opacity="1" fill="${preserveFill ? '#121212' : 'none'}" fill-rule="evenodd" clip-rule="evenodd"`
  );

  if (hasCompanionTracedPath) {
    processed = processed.replace(/<text\b[^>]*class="axislab-word-text"[^>]*>[\s\S]*?<\/text>/gi, '');
  }

  const getAttr = (attrs: string, name: string): string => {
    const dq = attrs.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'));
    if (dq) return dq[1].trim();
    const sq = attrs.match(new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, 'i'));
    return sq ? sq[1].trim() : '';
  };

  const decodeEntities = (raw: string): string =>
    raw
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();

  // 2. Convert every remaining <text> element into a pure <path> outline
  processed = processed.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi, (_fullMatch, attrStr: string, innerHtml: string) => {
    const plainText = decodeEntities(innerHtml);
    if (!plainText) return '';

    const x = parseFloat(getAttr(attrStr, 'x')) || 0;
    const y = parseFloat(getAttr(attrStr, 'y')) || 0;
    const fontSize = Math.max(2, parseFloat(getAttr(attrStr, 'font-size')) || options?.defaultFontSize || 12);
    const fontFamilyRaw = getAttr(attrStr, 'font-family') || options?.defaultFontFamily || 'Cairo';
    const textAnchor = (getAttr(attrStr, 'text-anchor') || 'start').toLowerCase();
    const dominantBaseline = (getAttr(attrStr, 'dominant-baseline') || '').toLowerCase();
    const strokeAttr = getAttr(attrStr, 'stroke');
    const fillAttr = getAttr(attrStr, 'fill');
    const strokeWidthAttr = getAttr(attrStr, 'stroke-width') || '0.5px';
    const dataLayer = getAttr(attrStr, 'data-layer') || 'SCORE';
    const existingTransform = getAttr(attrStr, 'transform');

    const effectiveStroke =
      strokeAttr && strokeAttr !== 'none'
        ? strokeAttr
        : fillAttr && fillAttr !== 'none' && fillAttr !== '#121212'
        ? fillAttr
        : dataLayer.toUpperCase() === 'CUT'
        ? '#ef4444'
        : '#3b82f6';

    const effectiveFill = preserveFill && fillAttr === '#121212' ? '#121212' : 'none';

    const cleanFamilyKey = fontFamilyRaw.split(',')[0].trim().toLowerCase().replace(/['"]/g, '');
    const otFont = opentypeFontAtlas.get(cleanFamilyKey) || opentypeFontAtlas.get('default') || null;

    let pathD = '';
    let pathTransform = existingTransform;

    // A) Try opentype.js binary Font outline generation first
    if (otFont) {
      try {
        const advWidth = otFont.getAdvanceWidth(plainText, fontSize);
        let anchorX = x;
        if (textAnchor === 'middle') anchorX = x - advWidth / 2;
        else if (textAnchor === 'end') anchorX = x - advWidth;
        const anchorY =
          dominantBaseline === 'central' || dominantBaseline === 'middle'
            ? y + fontSize * 0.34
            : y;
        const otPath = otFont.getPath(plainText, anchorX, anchorY, fontSize);
        pathD = otPath.toPathData(decimalPlaces);
      } catch {
        pathD = '';
      }
    }

    const fontWeightAttr = getAttr(attrStr, 'font-weight');
    const fontStyleAttr = getAttr(attrStr, 'font-style');
    const isArabicText = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(plainText);

    const fontWeightToken =
      fontWeightAttr === '900' ? 'black'
        : fontWeightAttr === '700' || fontWeightAttr === '800' ? 'bold'
        : fontWeightAttr === '600' ? 'semibold'
        : fontWeightAttr === '500' ? 'medium'
        : fontWeightAttr === '300' ? 'light'
        : fontWeightAttr === '400' ? 'regular'
        : '';
    const fontHintForTracer = [
      fontFamilyRaw.split(',')[0].trim().replace(/['"]/g, ''),
      fontWeightToken,
      fontStyleAttr === 'italic' ? 'italic' : '',
    ].filter(Boolean).join(' ');

    // B) Use high-resolution sub-pixel Bezier/Line vector tracer (TopperAndHoopEngine.traceArabicTextToVector)
    if (!pathD) {
      const traced = TopperAndHoopEngine.traceArabicTextToVector(
        plainText,
        fontHintForTracer,
        fontSize,
        Math.max(fontSize * plainText.length * 1.6, 240),
        Math.max(fontSize * 3.0, 120),
        0,
        0,
        Math.max(1.2, fontSize * 0.22)
      );
      if (traced.svgPathD) {
        pathD = traced.svgPathD;
        let offsetX = x;
        if (textAnchor === 'start') offsetX = x + traced.inkWidthMm / 2;
        else if (textAnchor === 'end') offsetX = x - traced.inkWidthMm / 2;
        const offsetY =
          dominantBaseline === 'central' || dominantBaseline === 'middle'
            ? y
            : y - traced.inkHeightMm * 0.35;
        const translateStr =
          Math.abs(offsetX) > 1e-3 || Math.abs(offsetY) > 1e-3
            ? `translate(${offsetX.toFixed(2)}, ${offsetY.toFixed(2)})`
            : '';
        pathTransform = [existingTransform, translateStr].filter(Boolean).join(' ');
      }
    }

    // C) Preserve shaped RTL Arabic <text> instead of replacing Arabic glyphs with tofu rectangles when no outline tracer is available
    if (!pathD) {
      if (isArabicText) {
        return _fullMatch;
      }
      pathD = buildFallbackGeometricTextPath(plainText, x, y, fontSize, textAnchor);
    }

    if (!pathD) return '';

    const transformAttr = pathTransform ? ` transform="${pathTransform}"` : '';
    const safeTextLabel = plainText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    return `<path d="${pathD}"${transformAttr} fill="${effectiveFill}" stroke="${effectiveStroke}" stroke-width="${strokeWidthAttr}" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" stroke-miterlimit="2" fill-rule="evenodd" clip-rule="evenodd" data-layer="${dataLayer}" data-text-label="${safeTextLabel}" />`;
  });

  if (!/\bstroke-linejoin=/i.test(processed)) {
    processed = processed.replace(/<svg\b/i, '<svg stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="2"');
  }
  if (!/\bfill-rule=/i.test(processed)) {
    processed = processed.replace(/<svg\b/i, '<svg fill-rule="evenodd" clip-rule="evenodd"');
  }

  return processed;
}

// 9. Master Dispatcher Function linking every Tool & Engine in CategoriesConfig
export function applySvgGradientWithLaserStroke(
  svgString: string,
  params?: Record<string, any>,
  uniqueSuffix?: string
): string {
  if (!svgString || !params) return svgString;
  const isEnabled =
    params.svgGradientEnabled === true ||
    params.svgGradientEnabled === 'نعم' ||
    params.svgGradientEnabled === 'true';
  if (!isEnabled) return svgString;

  const gradType = String(params.svgGradientType || 'linear') === 'radial' ? 'radial' : 'linear';
  const startColor = String(params.svgGradientStartColor || '#10b981');
  const endColor = String(params.svgGradientEndColor || '#f59e0b');
  const angleDeg = Number.isFinite(Number(params.svgGradientAngle))
    ? Number(params.svgGradientAngle)
    : 135;
  const fillOpacity = Number.isFinite(Number(params.svgGradientOpacity))
    ? Math.max(0.05, Math.min(1, Number(params.svgGradientOpacity)))
    : 0.35;

  const cleanColorHash = (c: string) => c.replace(/[^a-zA-Z0-9]/g, '');
  const gradId = `axis-laser-grad-${uniqueSuffix || `${cleanColorHash(startColor)}-${cleanColorHash(endColor)}-${Math.round(angleDeg)}`}`;

  const rad = (angleDeg * Math.PI) / 180;
  const x1 = `${Math.round(50 - Math.cos(rad) * 50)}%`;
  const y1 = `${Math.round(50 - Math.sin(rad) * 50)}%`;
  const x2 = `${Math.round(50 + Math.cos(rad) * 50)}%`;
  const y2 = `${Math.round(50 + Math.sin(rad) * 50)}%`;

  const gradDef =
    gradType === 'radial'
      ? `<defs id="${gradId}-defs"><radialGradient id="${gradId}" cx="50%" cy="50%" r="55%" fx="50%" fy="50%"><stop offset="0%" stop-color="${startColor}" stop-opacity="${fillOpacity}" /><stop offset="100%" stop-color="${endColor}" stop-opacity="${fillOpacity}" /></radialGradient></defs>`
      : `<defs id="${gradId}-defs"><linearGradient id="${gradId}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0%" stop-color="${startColor}" stop-opacity="${fillOpacity}" /><stop offset="100%" stop-color="${endColor}" stop-opacity="${fillOpacity}" /></linearGradient></defs>`;

  let updatedSvg = svgString.replace(/<defs id="axis-laser-grad-[^"]*-defs">[\s\S]*?<\/defs>/g, '');
  updatedSvg = updatedSvg.replace(/(<svg[^>]*>)/i, `$1\n  ${gradDef}`);

  updatedSvg = updatedSvg.replace(
    /<(path|rect|circle|ellipse|polygon)\b([^>]*?)(\/?>)/gi,
    (fullMatch, tagName, attrs, closeBracket) => {
      if (/data-layer\s*=\s*["']GUIDE["']/i.test(attrs) || /stroke-dasharray/i.test(attrs)) {
        return fullMatch;
      }
      let nextAttrs = attrs;
      if (/\bfill\s*=\s*["'][^"']*["']/i.test(nextAttrs)) {
        nextAttrs = nextAttrs.replace(/\bfill\s*=\s*["'][^"']*["']/i, `fill="url(#${gradId})"`);
      } else {
        nextAttrs += ` fill="url(#${gradId})"`;
      }
      if (/\bfill-opacity\s*=\s*["'][^"']*["']/i.test(nextAttrs)) {
        nextAttrs = nextAttrs.replace(
          /\bfill-opacity\s*=\s*["'][^"']*["']/i,
          `fill-opacity="${fillOpacity}"`
        );
      }
      // الحفاظ الصارم على مسار الـ Stroke للقص بالليزر
      if (!/\bstroke\s*=\s*["'][^"']*["']/i.test(nextAttrs) || /\bstroke\s*=\s*["']none["']/i.test(nextAttrs)) {
        nextAttrs = nextAttrs.replace(/\bstroke\s*=\s*["']none["']/i, '').trim();
        nextAttrs += ' stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke"';
      }
      return `<${tagName}${nextAttrs}${closeBracket}`;
    }
  );

  return updatedSvg;
}

export interface DogboneFilletOptions {
  enabled?: boolean;
  /** Dogbone circular relief radius in mm (default: 0.8mm or derived from kerf). */
  radiusMm?: number;
  /** Corner angle tolerance around 90° in degrees (default: 12°). */
  angleToleranceDeg?: number;
}

interface Pt2D {
  x: number;
  y: number;
}

function parseClosedLinearSubpath(subD: string): Pt2D[] | null {
  if (/[CcSsQqTtAa]/.test(subD)) return null;
  const tokens = subD.match(/[MmLlHhVvZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens || tokens.length < 4) return null;

  const pts: Pt2D[] = [];
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let explicitlyClosed = false;
  let i = 0;

  const readNum = (): number | null => {
    if (i >= tokens.length || /^[MmLlHhVvZz]$/.test(tokens[i])) return null;
    const v = parseFloat(tokens[i++]);
    return Number.isFinite(v) ? v : null;
  };

  while (i < tokens.length) {
    if (/^[MmLlHhVvZz]$/.test(tokens[i])) {
      cmd = tokens[i++];
    } else if (!cmd) {
      return null;
    }

    if (cmd === 'Z' || cmd === 'z') {
      explicitlyClosed = true;
      cx = sx;
      cy = sy;
      cmd = '';
      continue;
    }

    if (cmd === 'H' || cmd === 'h') {
      const x = readNum();
      if (x === null) return null;
      cx = cmd === 'h' ? cx + x : x;
      pts.push({ x: cx, y: cy });
      continue;
    }

    if (cmd === 'V' || cmd === 'v') {
      const y = readNum();
      if (y === null) return null;
      cy = cmd === 'v' ? cy + y : y;
      pts.push({ x: cx, y: cy });
      continue;
    }

    const x = readNum();
    const y = readNum();
    if (x === null || y === null) return null;

    if (cmd === 'M') {
      cx = x; cy = y; sx = x; sy = y;
      pts.push({ x: cx, y: cy });
      cmd = 'L';
    } else if (cmd === 'm') {
      cx += x; cy += y; sx = cx; sy = cy;
      pts.push({ x: cx, y: cy });
      cmd = 'l';
    } else if (cmd === 'L') {
      cx = x; cy = y;
      pts.push({ x: cx, y: cy });
    } else if (cmd === 'l') {
      cx += x; cy += y;
      pts.push({ x: cx, y: cy });
    } else {
      return null;
    }
  }

  // Remove consecutive duplicate vertices
  const cleaned: Pt2D[] = [];
  for (const p of pts) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-4) {
      cleaned.push(p);
    }
  }
  const implicitlyClosed =
    cleaned.length > 2 &&
    Math.hypot(cleaned[0].x - cleaned[cleaned.length - 1].x, cleaned[0].y - cleaned[cleaned.length - 1].y) <= 1e-3;
  if (implicitlyClosed) {
    cleaned.pop();
  }
  if ((!explicitlyClosed && !implicitlyClosed) || cleaned.length < 4) return null;
  return cleaned;
}

function signedAreaSvg(pts: Pt2D[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a * 0.5;
}

function pointInPoly(pt: Pt2D, poly: Pt2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isCutPathElement(attrs: string): boolean {
  if (/\bdata-text-label\s*=/i.test(attrs)) return false;
  const layerMatch = attrs.match(/\bdata-layer\s*=\s*["']([^"']*)["']/i);
  if (layerMatch) {
    const layer = layerMatch[1].trim().toUpperCase();
    return layer === 'CUT';
  }
  const classMatch = attrs.match(/\bclass\s*=\s*["']([^"']*)["']/i);
  if (classMatch) {
    const cls = classMatch[1].toLowerCase();
    if (/\b(score|engrave|text|guide|grid)\b/.test(cls)) return false;
    if (/\bcut\b/.test(cls)) return true;
  }
  const strokeMatch = attrs.match(/\bstroke\s*=\s*["']([^"']*)["']/i);
  if (strokeMatch) {
    const s = strokeMatch[1].trim().toLowerCase();
    return s === '#ef4444' || s === '#ff0000' || s === '#dc2626' || s === '#f87171' || s === 'red';
  }
  return false;
}

/**
 * Automatically adds circular dogbone fillet overcuts to interior (concave) right-angle
 * corners of closed CUT paths (including finger-joint notches on outer contours and all
 * four inside corners of nested rectangular mortise slots).
 */
export function applyDogboneFilletsToSvg(
  svgString: string,
  options?: DogboneFilletOptions
): string {
  if (!svgString || typeof svgString !== 'string' || !svgString.includes('<path')) {
    return svgString;
  }
  const radiusMm = Math.max(0.15, Math.min(6.0, Number(options?.radiusMm) || 0.8));
  const angleTolDeg = Math.max(1, Math.min(35, Number(options?.angleToleranceDeg) || 12));
  const SETBACK_RATIO = 0.55; // g = 0.55 * r -> circular pocket clears corner P by 0.468 * r

  interface PathRecord {
    start: number;
    end: number;
    fullMatch: string;
    dValue: string;
    dStartInMatch: number;
    dEndInMatch: number;
    transformKey: string;
    subpaths: { raw: string; pts: Pt2D[] | null }[];
  }

  interface LoopRef {
    pathIdx: number;
    subIdx: number;
    transformKey: string;
    pts: Pt2D[];
    absArea: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    depth: number;
  }

  const pathRecords: PathRecord[] = [];
  const allLoops: LoopRef[] = [];
  const pathRe = /<path\b([^>]*?)\/?>/gi;
  let m: RegExpExecArray | null;

  while ((m = pathRe.exec(svgString)) !== null) {
    const attrs = m[1];
    if (!isCutPathElement(attrs)) continue;

    const dMatch = /\bd\s*=\s*(["'])([\s\S]*?)\1/i.exec(m[0]);
    if (!dMatch) continue;
    const dValue = dMatch[2];
    const quoteIdx = dMatch.index + dMatch[0].indexOf(dMatch[1]) + 1;
    const dStartInMatch = quoteIdx;
    const dEndInMatch = quoteIdx + dValue.length;

    const tMatch = attrs.match(/\btransform\s*=\s*["']([^"']*)["']/i);
    const transformKey = tMatch ? tMatch[1].replace(/\s+/g, ' ').trim() : '';

    const rawSubs = dValue
      .split(/(?=[Mm])/)
      .map((s) => s.trim())
      .filter(Boolean);

    const pathIdx = pathRecords.length;
    const subpaths: { raw: string; pts: Pt2D[] | null }[] = [];

    for (let sIdx = 0; sIdx < rawSubs.length; sIdx++) {
      const raw = rawSubs[sIdx];
      const pts = parseClosedLinearSubpath(raw);
      subpaths.push({ raw, pts });
      if (pts) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        allLoops.push({
          pathIdx,
          subIdx: sIdx,
          transformKey,
          pts,
          absArea: Math.abs(signedAreaSvg(pts)),
          minX,
          maxX,
          minY,
          maxY,
          depth: 0,
        });
      }
    }

    pathRecords.push({
      start: m.index,
      end: m.index + m[0].length,
      fullMatch: m[0],
      dValue,
      dStartInMatch,
      dEndInMatch,
      transformKey,
      subpaths,
    });
  }

  if (allLoops.length === 0) return svgString;

  // Determine nesting depth among closed CUT loops sharing the same transform
  for (let i = 0; i < allLoops.length; i++) {
    const inner = allLoops[i];
    if (inner.absArea < 0.25) continue;
    let depth = 0;
    for (let j = 0; j < allLoops.length; j++) {
      if (i === j) continue;
      const outer = allLoops[j];
      if (outer.transformKey !== inner.transformKey) continue;
      if (outer.absArea <= inner.absArea * 1.01) continue;
      if (
        inner.minX < outer.minX - 1e-3 ||
        inner.maxX > outer.maxX + 1e-3 ||
        inner.minY < outer.minY - 1e-3 ||
        inner.maxY > outer.maxY + 1e-3
      ) {
        continue;
      }
      if (pointInPoly(inner.pts[0], outer.pts)) {
        depth++;
      }
    }
    inner.depth = depth;
  }

  const fmtC = (v: number) => (Math.abs(v) < 1e-9 ? '0.000' : v.toFixed(3));
  const modifiedDByPath = new Map<number, string>();

  const buildDogboneSubpath = (rawPts: Pt2D[], isHole: boolean): { d: string; added: number } => {
    const signed = signedAreaSvg(rawPts);
    if (Math.abs(signed) < 0.25) return { d: '', added: 0 };

    // Normalize so solid material is ALWAYS on the right side of every directed edge in SVG y-down:
    //   outer contour (even depth): CW (signedArea > 0)
    //   inner hole    (odd depth):  CCW (signedArea < 0)
    const shouldReverse = isHole ? signed > 0 : signed < 0;
    const pts = shouldReverse ? [...rawPts].reverse() : rawPts;
    const n = pts.length;

    const cmds: string[] = [];
    let added = 0;

    for (let i = 0; i < n; i++) {
      const pPrev = pts[(i - 1 + n) % n];
      const pCurr = pts[i];
      const pNext = pts[(i + 1) % n];

      const inDx = pCurr.x - pPrev.x;
      const inDy = pCurr.y - pPrev.y;
      const lenIn = Math.hypot(inDx, inDy);

      const outDx = pNext.x - pCurr.x;
      const outDy = pNext.y - pCurr.y;
      const lenOut = Math.hypot(outDx, outDy);

      let isInteriorRightAngle = false;
      let uInX = 0, uInY = 0, uOutX = 0, uOutY = 0;
      if (lenIn >= 0.5 && lenOut >= 0.5) {
        uInX = inDx / lenIn;
        uInY = inDy / lenIn;
        uOutX = outDx / lenOut;
        uOutY = outDy / lenOut;
        const cross = uInX * uOutY - uInY * uOutX;
        const dot = uInX * uOutX + uInY * uOutY;
        // With solid material on the right side, concave wood corners satisfy cross < 0
        if (cross < -0.5) {
          const turnAngleDeg = (Math.atan2(Math.abs(cross), dot) * 180) / Math.PI;
          if (Math.abs(turnAngleDeg - 90) <= angleTolDeg) {
            isInteriorRightAngle = true;
          }
        }
      }

      if (isInteriorRightAngle) {
        const maxG = Math.min(lenIn, lenOut) * 0.42;
        const g = Math.min(radiusMm * SETBACK_RATIO, maxG);
        if (g >= 0.12) {
          const R = g / SETBACK_RATIO;
          const ax = pCurr.x - uInX * g;
          const ay = pCurr.y - uInY * g;
          const bx = pCurr.x + uOutX * g;
          const by = pCurr.y + uOutY * g;
          cmds.push(`${cmds.length === 0 ? 'M' : 'L'} ${fmtC(ax)} ${fmtC(ay)}`);
          cmds.push(`A ${fmtC(R)} ${fmtC(R)} 0 1 0 ${fmtC(bx)} ${fmtC(by)}`);
          added++;
          continue;
        }
      }

      cmds.push(`${cmds.length === 0 ? 'M' : 'L'} ${fmtC(pCurr.x)} ${fmtC(pCurr.y)}`);
    }

    cmds.push('Z');
    return { d: cmds.join(' '), added };
  };

  // Group loop references per path
  const loopsByPath = new Map<number, Map<number, LoopRef>>();
  for (const lr of allLoops) {
    let subMap = loopsByPath.get(lr.pathIdx);
    if (!subMap) {
      subMap = new Map();
      loopsByPath.set(lr.pathIdx, subMap);
    }
    subMap.set(lr.subIdx, lr);
  }

  for (const [pathIdx, subMap] of loopsByPath.entries()) {
    const rec = pathRecords[pathIdx];
    let pathAdded = 0;
    const nextSubs = rec.subpaths.map((sp, sIdx) => {
      const lr = subMap.get(sIdx);
      if (!lr || !sp.pts) return sp.raw;
      const res = buildDogboneSubpath(sp.pts, lr.depth % 2 === 1);
      if (res.added > 0) {
        pathAdded += res.added;
        return res.d;
      }
      return sp.raw;
    });
    if (pathAdded > 0) {
      modifiedDByPath.set(pathIdx, nextSubs.join(' '));
    }
  }

  if (modifiedDByPath.size === 0) return svgString;

  // Rebuild SVG replacing only modified d="..." attributes from back to front
  let out = svgString;
  const indices = Array.from(modifiedDByPath.keys()).sort((a, b) => b - a);
  for (const idx of indices) {
    const rec = pathRecords[idx];
    const newD = modifiedDByPath.get(idx)!;
    const updatedTag =
      rec.fullMatch.slice(0, rec.dStartInMatch) +
      newD +
      rec.fullMatch.slice(rec.dEndInMatch);
    out = out.slice(0, rec.start) + updatedTag + out.slice(rec.end);
  }
  return out;
}

const engineExecutionCache = new Map<string, EngineOutput>();

function buildEngineCacheKey(toolKey: string, engineName: string, params: Record<string, any>): string {
  if (!params || typeof params !== 'object') return `${toolKey}::${engineName}`;
  const keys = Object.keys(params).sort();
  let keyAcc = `${toolKey}::${engineName}|`;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = params[k];
    if (v === undefined || typeof v === 'function') continue;
    if (v && typeof v === 'object') {
      const fName = v.name || '';
      const fUpd = v.updatedAt || '';
      const fLen = typeof v.content === 'string' ? v.content.length : typeof v.dataUrl === 'string' ? v.dataUrl.length : '';
      const fHead = typeof v.content === 'string' ? v.content.slice(0, 48) : typeof v.dataUrl === 'string' ? v.dataUrl.slice(0, 48) : '';
      keyAcc += `${k}:${fName}_${fUpd}_${fLen}_${fHead};`;
    } else if (typeof v === 'string' && v.length > 160) {
      keyAcc += `${k}:len${v.length}_${v.slice(0, 48)}_${v.slice(-48)};`;
    } else {
      keyAcc += `${k}:${String(v)};`;
    }
  }
  return keyAcc;
}

function sanitizeEngineParams(params: Record<string, any>): Record<string, any> {
  if (!params || typeof params !== 'object') return {};
  const cleaned: Record<string, any> = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'number' && !Number.isFinite(v)) {
      cleaned[k] = undefined;
    } else if (v === null && /^(width|depth|height|thickness|kerf|tabWidth|diameter|radius|size|outer|inner)/i.test(k)) {
      cleaned[k] = undefined;
    } else if (typeof v === 'number' && v < 0 && /^(width|depth|height|thickness|kerf|tabWidth|diameter|radius|size)/i.test(k)) {
      cleaned[k] = 0;
    } else {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

export function executeAxisLabEngine(toolKey: string, engineName: string, params: Record<string, any>): EngineOutput {
  const safeParams = sanitizeEngineParams(params);
  let fontPendingLoad = false;
  if (safeParams?.font && typeof document !== 'undefined' && 'fonts' in document) {
    try {
      const fSpec = TopperAndHoopEngine.resolveFontSpec(String(safeParams.font));
      const sampleText = String(safeParams.text || safeParams.title || safeParams.name || safeParams.label || 'أكسيس لاب');
      fontPendingLoad = !document.fonts.check(`${fSpec.style} ${fSpec.weight} 36px ${fSpec.familyCss}`, sampleText);
    } catch {
      fontPendingLoad = false;
    }
  }

  const cacheKey = buildEngineCacheKey(toolKey, engineName, safeParams);
  if (!fontPendingLoad) {
    const cached = engineExecutionCache.get(cacheKey);
    if (cached) {
      // Refresh LRU order
      engineExecutionCache.delete(cacheKey);
      engineExecutionCache.set(cacheKey, cached);
      return cached;
    }
  }

  const rawOutput = executeAxisLabEngineInternal(toolKey, engineName, safeParams);
  const outlinedSvg = convertToOutlines(rawOutput.svg, { preserveTextFill: true });
  const dogboneEnabled =
    params?.dogboneEnabled === true ||
    params?.dogboneEnabled === 'نعم' ||
    params?.dogboneEnabled === 'true' ||
    params?.dogboneFillets === true;
  const processedSvg = dogboneEnabled
    ? applyDogboneFilletsToSvg(outlinedSvg, {
        enabled: true,
        radiusMm:
          Number(params?.dogboneRadius) ||
          (Number(params?.kerf) > 0 ? Math.max(0.5, Number(params.kerf) * 2) : 0.8),
        angleToleranceDeg: Number(params?.dogboneAngleTolerance) || 12,
      })
    : outlinedSvg;
  const finalResult: EngineOutput = {
    ...rawOutput,
    svg: applySvgGradientWithLaserStroke(processedSvg, params),
  };

  if (!fontPendingLoad) {
    if (engineExecutionCache.size >= 256) {
      const oldestKey = engineExecutionCache.keys().next().value;
      if (oldestKey) engineExecutionCache.delete(oldestKey);
    }
    engineExecutionCache.set(cacheKey, finalResult);
  }
  return finalResult;
}

function executeAxisLabEngineInternal(toolKey: string, _engineName: string, params: Record<string, any>): EngineOutput {
  switch (toolKey) {
    case 'ClassicTopper':
      return TopperAndHoopEngine.generateClassicTopper(params);
    case 'HoopTopper':
      return TopperAndHoopEngine.generateHoopTopper(params);
    case 'DynamicNameTag': {
      const text = String(params.text || 'رمضان كريم');
      const fontSpec = TopperAndHoopEngine.resolveFontSpec(params.font);
      const requestedFontSize = Number(params.fontSize) || 38;
      const shapeType = String(params.shapeType || 'circle');
      const isTextContour =
        shapeType.includes('أوفسيت حر') || shapeType === 'contour' || shapeType === 'none';
      const w = Number(params.width) || 150;
      const h = shapeType === 'circle' ? w : Number(params.height) || 150;
      const offsetMm = Math.max(2, Number(params.offset) || 7);
      const holeR = Number(params.holeRadius) ?? 3.5;
      const textLayer = String(params.textLayer || 'ENGRAVE');
      const shapeLayer = String(params.shapeLayer || 'CUT');
      const addStick = params.addStick === 'نعم' || params.addStick === true;
      const stickL = Number(params.stickLength) || 75;
      const stickW = Math.min(w * 0.4, Number(params.stickWidth) || 6);

      const shapeColor = shapeLayer === 'SCORE' ? '#3b82f6' : '#ef4444';
      const textColor = textLayer === 'CUT' ? '#ef4444' : textLayer === 'SCORE' ? '#3b82f6' : '#f59e0b';

      const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
      const halfStick = stickW / 2;
      const stickBottomY = h / 2 + stickL - 1;
      const stickBottomSeg = TopperAndHoopEngine.buildStickBottomPath(halfStick, stickBottomY, stickL, stickEndType);

      const tagShapeKind: 'circle' | 'oval' | 'roundRect' | 'rectangle' | 'contour' =
        shapeType === 'circle'
          ? 'circle'
          : shapeType === 'oval'
          ? 'oval'
          : shapeType === 'roundRect'
          ? 'roundRect'
          : isTextContour
          ? 'contour'
          : 'rectangle';

      const wordSpacingMm = Math.max(0.5, Number(params.wordSpacing ?? 3.5));
      const autoScaled = FontAutoScaler.calculateMaxFontSize({
        text,
        fontOption: params.font,
        requestedFontSizeMm: requestedFontSize,
        shapeType: tagShapeKind,
        widthMm: w,
        heightMm: h,
        offsetMm: isTextContour ? offsetMm : 5,
        holeRadiusMm: isTextContour ? 0 : holeR,
        autoScaleMode: params.autoScaleFont,
        wordSpacingMm,
      });

      const traced = TopperAndHoopEngine.traceArabicTextToVector(
        text,
        params.font,
        autoScaled.effectiveFontSizeMm,
        autoScaled.safeWidthMm,
        autoScaled.safeHeightMm,
        autoScaled.centerYOffsetMm,
        0,
        wordSpacingMm
      );

      const effectiveFontSize = traced.fittedFontSizeMm;

      const tagContour = isTextContour
        ? TopperAndHoopEngine.generateTextContourOffset({
            rawText: text,
            fontOption: params.font,
            effectiveFontSizeMm: effectiveFontSize,
            wordSpacingMm,
            offsetMm,
            centerYOffsetMm: autoScaled.centerYOffsetMm,
            addStick,
            stickWidthMm: stickW,
            stickLengthMm: stickL,
            stickEndType,
            topHoleRadiusMm: holeR,
          })
        : null;

      let outlineSvg = '';
      if (isTextContour && tagContour) {
        outlineSvg = `<path d="${tagContour.outerSvgPathD}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" data-layer="${shapeLayer}" />`;
      } else if (addStick) {
        if (shapeType === 'circle' || shapeType === 'oval') {
          const rx = w / 2;
          const ry = h / 2;
          const intersectY = ry * Math.sqrt(Math.max(0, 1 - (halfStick * halfStick) / (rx * rx)));
          const unifiedD = `M ${-halfStick.toFixed(2)} ${intersectY.toFixed(2)} A ${rx} ${ry} 0 1 1 ${halfStick.toFixed(2)} ${intersectY.toFixed(2)} ${stickBottomSeg} Z`;
          outlineSvg = `<path d="${unifiedD}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="${shapeLayer}" />`;
        } else {
          const unifiedD = `M ${-halfStick} ${h / 2} L ${-w / 2} ${h / 2} L ${-w / 2} ${-h / 2} L ${w / 2} ${-h / 2} L ${w / 2} ${h / 2} L ${halfStick} ${h / 2} ${stickBottomSeg} Z`;
          outlineSvg = `<path d="${unifiedD}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="${shapeLayer}" />`;
        }
      } else {
        if (shapeType === 'circle') {
          outlineSvg = `<circle cx="0" cy="0" r="${w / 2}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="${shapeLayer}" />`;
        } else if (shapeType === 'oval') {
          outlineSvg = `<ellipse cx="0" cy="0" rx="${w / 2}" ry="${h / 2}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="${shapeLayer}" />`;
        } else if (shapeType === 'roundRect') {
          const rx = Math.min(w, h) * 0.12;
          outlineSvg = `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="${shapeLayer}" />`;
        } else {
          outlineSvg = `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="${shapeLayer}" />`;
        }
      }

      const holeY = isTextContour && tagContour ? tagContour.topHoleCenterYMm : -h / 2 + holeR + 4;
      const holeSvg =
        holeR > 0
          ? `<circle cx="0" cy="${holeY.toFixed(2)}" r="${holeR}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`
          : '';

      const clipId = `tag-inner-clip-${Math.round(w)}-${Math.round(h)}`;
      const clipRx = Math.max(10, w / 2 - 3);
      const clipRy = Math.max(10, h / 2 - 3);
      let clipShapeEl = `<rect x="${(-clipRx).toFixed(1)}" y="${(-clipRy).toFixed(1)}" width="${(clipRx * 2).toFixed(1)}" height="${(clipRy * 2).toFixed(1)}" />`;
      if (shapeType === 'circle' || shapeType === 'oval') {
        clipShapeEl = `<ellipse cx="0" cy="0" rx="${clipRx.toFixed(1)}" ry="${clipRy.toFixed(1)}" />`;
      } else if (isTextContour && tagContour) {
        const cwClip = Math.max(w, tagContour.maxXMm - tagContour.minXMm + offsetMm * 2);
        const chClip = Math.max(h, tagContour.maxYMm - tagContour.minYMm + offsetMm * 2);
        clipShapeEl = `<rect x="${(-cwClip / 2).toFixed(1)}" y="${(-chClip / 2).toFixed(1)}" width="${cwClip.toFixed(1)}" height="${chClip.toFixed(1)}" />`;
      }

      const arabicWordsSvg = TopperAndHoopEngine.buildNonOverlappingArabicSvgText(
        text,
        fontSpec,
        effectiveFontSize,
        autoScaled.centerYOffsetMm,
        textColor,
        textLayer,
        wordSpacingMm
      );

      const vectorArabicSvg = `
        <g clip-path="url(#${clipId})">
          ${
            traced.svgPathD
              ? `<path d="${traced.svgPathD}" fill="#121212" stroke="${textColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" fill-rule="evenodd" data-layer="${textLayer}" />`
              : arabicWordsSvg
          }
        </g>
      `;

      const minXBound = isTextContour && tagContour ? Math.min(-w / 2, tagContour.minXMm) : -w / 2;
      const maxXBound = isTextContour && tagContour ? Math.max(w / 2, tagContour.maxXMm) : w / 2;
      const minYBound = isTextContour && tagContour ? Math.min(-h / 2, tagContour.minYMm) : -h / 2;
      const maxYBound = isTextContour && tagContour ? Math.max(h / 2 + (addStick ? stickL - 1 : 0), tagContour.maxYMm) : h / 2 + (addStick ? stickL - 1 : 0);

      const actualW = Math.round(Math.max(w, maxXBound - minXBound));
      const actualH = Math.round(Math.max(h + (addStick ? stickL - 1 : 0), maxYBound - minYBound));
      const vbX = minXBound;
      const vbY = minYBound;
      const vbW = Math.max(1, maxXBound - minXBound);
      const vbH = Math.max(1, maxYBound - minYBound);

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX.toFixed(2)} ${vbY.toFixed(2)} ${vbW.toFixed(2)} ${vbH.toFixed(2)}" width="${actualW}mm" height="${actualH}mm">
        <defs>
          <style>@import url('https://fonts.googleapis.com/css2?family=${fontSpec.googleFamilyParam}&amp;display=swap'); path, rect, circle, ellipse, polygon, polyline, line { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: none; } text { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: #121212; paint-order: stroke fill; }</style>
          <clipPath id="${clipId}">
            ${clipShapeEl}
          </clipPath>
        </defs>
        ${outlineSvg}
        ${holeSvg}
        ${vectorArabicSvg}
      </svg>`;

      const holePts: [number, number][] = [];
      if (holeR > 0) {
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          holePts.push([holeR * Math.cos(a), holeY + holeR * Math.sin(a)]);
        }
      }

      const outerTagPts: [number, number][] = [];
      if (isTextContour && tagContour) {
        outerTagPts.push(...tagContour.outerDxfPoints);
      } else if (shapeType === 'circle' || shapeType === 'oval') {
        const rx = w / 2;
        const ry = h / 2;
        const steps = 48;
        if (addStick) {
          const ratio = Math.min(0.95, halfStick / rx);
          const startAngle = Math.PI / 2 - Math.asin(ratio);
          const endAngle = -Math.PI * 1.5 + Math.asin(ratio);
          for (let i = 0; i <= steps; i++) {
            const a = startAngle - (i / steps) * (startAngle - endAngle);
            outerTagPts.push([rx * Math.cos(a), ry * Math.sin(a)]);
          }
          outerTagPts.push(...TopperAndHoopEngine.buildStickBottomDxfPoints(halfStick, stickBottomY, stickL, stickEndType));
        } else {
          for (let i = 0; i < steps; i++) {
            const a = (i / steps) * Math.PI * 2;
            outerTagPts.push([rx * Math.cos(a), ry * Math.sin(a)]);
          }
        }
      } else if (addStick) {
        outerTagPts.push(
          [-halfStick, h / 2],
          [-w / 2, h / 2],
          [-w / 2, -h / 2],
          [w / 2, -h / 2],
          [w / 2, h / 2],
          [halfStick, h / 2],
          ...TopperAndHoopEngine.buildStickBottomDxfPoints(halfStick, stickBottomY, stickL, stickEndType)
        );
      } else {
        outerTagPts.push([-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]);
      }

      const tagDxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
        {
          layer: shapeLayer,
          points: outerTagPts,
          closed: true,
        },
      ];

      for (const poly of traced.dxfPolylines) {
        tagDxfPaths.push({
          layer: textLayer,
          points: poly,
          closed: true,
        });
      }

      if (holePts.length > 0) {
        tagDxfPaths.push({ layer: 'CUT', points: holePts, closed: true });
      }

      return {
        svg,
        dxf: convertPathsToDXF(tagDxfPaths),
        widthMm: actualW,
        heightMm: actualH,
        partsCount: 1,
        cutPathLengthMm: Math.round((actualW + actualH) * 2 + (addStick ? stickL * 2 : 0) + traced.dxfPolylines.length * 16),
      };
    }
    case 'FingerJointBox':
      return BoxMakerEngine.generateBox(
        params.width,
        params.depth,
        params.height,
        params.thickness,
        params.tabWidth,
        params.kerf,
        params.isClosed !== 'مفتوح (5 أوجه)',
        {
          fingerMode: params.fingerMode,
          dimensionMode: params.dimensionMode,
          fitTolerance: params.fitTolerance,
          jointClearance: params.jointClearance,
          kerfCompensationPercent: params.kerfCompensationPercent,
          fingerDepthAllowance: params.fingerDepthAllowance,
          frontWindowStyle: params.frontWindowStyle,
          windowMargin: params.windowMargin,
          sideHandles: params.sideHandles,
          handlePlacement: params.handlePlacement,
          handleWidth: params.handleWidth,
          handleHeight: params.handleHeight,
          handleCornerRadius: params.handleCornerRadius,
          handleTopOffset: params.handleTopOffset,
          handlePocketDepth: params.handlePocketDepth,
          handleFingerCount: params.handleFingerCount,
          ventilationPattern: params.ventilationPattern,
          internalDividerCount: params.internalDividerCount,
          partitionGridCols: params.partitionGridCols,
          partitionGridRows: params.partitionGridRows,
          partitionJoineryMode: params.partitionJoineryMode,
          partitionHeightPercent: params.partitionHeightPercent,
          partitionFingerCount: params.partitionFingerCount,
          partitionSlotClearance: params.partitionSlotClearance,
          partitionFingerScoop: params.partitionFingerScoop,
          sideWallPegLocks: params.sideWallPegLocks,
          pegLockStyle: params.pegLockStyle,
          pegProtrusionMm: params.pegProtrusionMm,
          pegClearance: params.pegClearance,
          pegSpareCount: params.pegSpareCount,
          hingeType: params.hingeType,
          livingHingePattern: params.livingHingePattern,
          hingeBendRadiusMm: params.hingeBendRadiusMm,
          hingeKerfPitchMm: params.hingeKerfPitchMm,
          hingeBridgeMm: params.hingeBridgeMm,
          pinHingeStyle: params.pinHingeStyle,
          pinHingeCount: params.pinHingeCount,
          pinDiameterMm: params.pinDiameterMm,
          pinClearanceMm: params.pinClearanceMm,
          lidThumbNotch: params.lidThumbNotch,
          engraveDecoration: params.engraveDecoration,
        }
      );
    case 'PartitionGridBox':
      return BoxMakerEngine.generateBox(
        params.width ?? 220,
        params.depth ?? 160,
        params.height ?? 75,
        params.thickness ?? 3,
        params.tabWidth ?? 15,
        params.kerf ?? 0.15,
        params.isClosed !== 'مفتوح (5 أوجه)',
        {
          fingerMode: params.fingerMode,
          dimensionMode: params.dimensionMode,
          fitTolerance: params.fitTolerance,
          jointClearance: params.jointClearance,
          kerfCompensationPercent: params.kerfCompensationPercent,
          fingerDepthAllowance: params.fingerDepthAllowance,
          partitionGridCols: params.partitionGridCols ?? 3,
          partitionGridRows: params.partitionGridRows ?? 2,
          partitionJoineryMode: params.partitionJoineryMode,
          partitionHeightPercent: params.partitionHeightPercent ?? 100,
          partitionFingerCount: params.partitionFingerCount ?? 2,
          partitionSlotClearance: params.partitionSlotClearance ?? 0.04,
          partitionFingerScoop: params.partitionFingerScoop,
          sideWallPegLocks: params.sideWallPegLocks,
          pegLockStyle: params.pegLockStyle,
          pegProtrusionMm: params.pegProtrusionMm,
          pegClearance: params.pegClearance,
          pegSpareCount: params.pegSpareCount,
          hingeType: params.hingeType,
          livingHingePattern: params.livingHingePattern,
          hingeBendRadiusMm: params.hingeBendRadiusMm,
          hingeKerfPitchMm: params.hingeKerfPitchMm,
          hingeBridgeMm: params.hingeBridgeMm,
          pinHingeStyle: params.pinHingeStyle,
          pinHingeCount: params.pinHingeCount,
          pinDiameterMm: params.pinDiameterMm,
          pinClearanceMm: params.pinClearanceMm,
          lidThumbNotch: params.lidThumbNotch,
          sideHandles: params.sideHandles,
          handlePlacement: params.handlePlacement,
          engraveDecoration: params.engraveDecoration,
        }
      );
    case 'UnfoldedLabeledBox':
      return PartUnfolderEngine.unfoldAndNest(
        params.width,
        params.depth,
        params.height,
        params.boardWidth,
        params.boardHeight,
        params.margin,
        params.thickness ?? 3,
        params.kerf ?? 0.15,
        params.fingerMode ?? 'auto',
        params.joineryType !== 'حواف مستقيمة بدون تعشيق (Butt Joint)',
        {
          fitTolerance: params.fitTolerance,
          jointClearance: params.jointClearance,
          kerfCompensationPercent: params.kerfCompensationPercent,
          fingerDepthAllowance: params.fingerDepthAllowance,
        }
      );
    case 'BoxDividers': {
      const w = Math.max(30, Number(params.width) || 180);
      const d = Math.max(30, Number(params.depth) || 140);
      const h = Math.max(15, Number(params.height) || 60);
      const t = Math.max(1, Number(params.thickness) || 3);
      const kerf = Math.max(0, Number(params.kerf ?? 0.15));
      const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
      const endModeStr = String(params.endTabMode || '').toLowerCase();
      const useEndTabs = !endModeStr.includes('flush') && !endModeStr.includes('بدون');
      const endInset = useEndTabs ? t : 0;
      const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, h), t, fingerMode);
      const slotW = Math.max(0.8, t - kerf);
      const halfSlot = slotW * 0.5;
      const rows = Math.max(2, Math.round(Number(params.rows) || 3));
      const cols = Math.max(2, Math.round(Number(params.cols) || 3));
      const slotH = h * 0.5;
      let yOff = 0;
      let svgInner = '';
      const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [];

      // Horizontal dividers (width = w, top-down interlocking cross-slots + automatic comb end tabs)
      const innerSpanW = Math.max(12, w - 2 * endInset);
      const cellW = innerSpanW / cols;
      for (let r = 1; r < rows; r++) {
        const rawPts: [number, number][] = [[endInset, 0]];
        for (let c = 1; c < cols; c++) {
          const x = endInset + c * cellW;
          const xL = Math.max(endInset + 0.5, x - halfSlot);
          const xR = Math.min(w - endInset - 0.5, x + halfSlot);
          rawPts.push([xL, 0], [xL, slotH], [xR, slotH], [xR, 0]);
        }
        rawPts.push([w - endInset, 0]);
        if (useEndTabs) {
          rawPts.push(...BoxMakerEngine.traceCombSide(w, 0, w, h, t, tabsH, 'male_odd', kerf, 0, 0, false, false, false));
          rawPts.push([endInset, h]);
          rawPts.push(...BoxMakerEngine.traceCombSide(0, h, 0, 0, t, tabsH, 'male_odd', kerf, 0, 0, false, false, false));
        } else {
          rawPts.push([w, h], [0, h]);
        }
        const pts = BoxMakerEngine.cleanPolygonPoints(rawPts);
        const p = pts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(3)} ${pt[1].toFixed(3)}`).join(' ') + ' Z';
        svgInner += `<g transform="translate(0, ${yOff})"><path d="${p}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/></g>\n`;
        dxfPaths.push({
          layer: 'CUT',
          points: pts.map(([px, py]) => [px, py + yOff]),
          closed: true,
        });
        yOff += h + 10;
      }

      // Vertical dividers (width = d, bottom-up interlocking cross-slots + automatic comb end tabs)
      const innerSpanD = Math.max(12, d - 2 * endInset);
      const cellD = innerSpanD / rows;
      for (let c = 1; c < cols; c++) {
        const rawPts: [number, number][] = [
          [endInset, 0],
          [d - endInset, 0],
        ];
        if (useEndTabs) {
          rawPts.push(...BoxMakerEngine.traceCombSide(d, 0, d, h, t, tabsH, 'male_odd', kerf, 0, 0, false, false, false));
        } else {
          rawPts.push([d, h]);
        }
        for (let r = rows - 1; r >= 1; r--) {
          const x = endInset + r * cellD;
          const xR = Math.min(d - endInset - 0.5, x + halfSlot);
          const xL = Math.max(endInset + 0.5, x - halfSlot);
          rawPts.push([xR, h], [xR, h - slotH], [xL, h - slotH], [xL, h]);
        }
        rawPts.push([endInset, h]);
        if (useEndTabs) {
          rawPts.push(...BoxMakerEngine.traceCombSide(0, h, 0, 0, t, tabsH, 'male_odd', kerf, 0, 0, false, false, false));
        }
        const pts = BoxMakerEngine.cleanPolygonPoints(rawPts);
        const p = pts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(3)} ${pt[1].toFixed(3)}`).join(' ') + ' Z';
        svgInner += `<g transform="translate(0, ${yOff})"><path d="${p}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/></g>\n`;
        dxfPaths.push({
          layer: 'CUT',
          points: pts.map(([px, py]) => [px, py + yOff]),
          closed: true,
        });
        yOff += h + 10;
      }
      const maxW = Math.max(w, d);
      let cutLen = 0;
      for (const path of dxfPaths) {
        for (let i = 0; i < path.points.length; i++) {
          const a = path.points[i];
          const b = path.points[(i + 1) % path.points.length];
          cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
        }
      }
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${maxW + 20} ${yOff + 10}" width="${maxW}mm" height="${yOff}mm">${svgInner}</svg>`,
        dxf: convertPathsToDXF(dxfPaths),
        widthMm: maxW,
        heightMm: yOff,
        partsCount: rows + cols - 2,
        cutPathLengthMm: Math.round(cutLen),
      };
    }
    case 'InvoluteGear':
      return IndustrialMathCore.generateTrueInvoluteGear(params.module, params.teeth, params.pressureAngle, params.centerHole);
    case 'ElectronicsVentEnclosure':
      return SpecializedEngineeringEngines.generateElectronicsVentEnclosure(params);
    case 'SlidingLidDrawerBox':
      return SpecializedEngineeringEngines.generateSlidingLidDrawerBox(params);
    case 'CantileverToolTray':
      return SpecializedEngineeringEngines.generateCantileverToolTray(params);
    case 'RemovableRimLidCover':
      return SpecializedEngineeringEngines.generateRemovableRimLidCover(params);
    case 'HingedLivingHingeBox':
      return ExtendedBoxEngines.generateHingedLivingHingeBox(params);
    case 'MultiDrawerCabinet':
      return ExtendedBoxEngines.generateMultiDrawerCabinet(params);
    case 'PolygonalGiftBox':
      return ExtendedBoxEngines.generatePolygonalGiftBox(params);
    case 'SlantedDisplayBin':
      return ExtendedBoxEngines.generateSlantedDisplayBin(params);
    case 'TissueDispenserBox':
      return ExpandedCatalogEngines.generateTissueDispenserBox(params);
    case 'BottleGiftBox':
      return ExpandedCatalogEngines.generateBottleGiftBox(params);
    case 'DeskPenCaddyBox':
      return ExpandedCatalogEngines.generateDeskPenCaddyBox(params);
    case 'BookKeepsakeBox':
      return ExpandedCatalogEngines.generateBookKeepsakeBox(params);
    case 'PyramidGiftBox':
      return ExpandedCatalogEngines.generatePyramidGiftBox(params);
    case 'SnapFitRelayEnclosure':
      return ExtendedBoxEngines.generateSnapFitRelayEnclosure(params);
    case 'TwoPartJewelryVaultBox':
      return ExtendedBoxEngines.generateTwoPartJewelryVaultBox(params);
    case 'AngledInstrumentConsole':
      return ExtendedBoxEngines.generateAngledInstrumentConsole(params);
    case 'CableOrganizerDockBox':
      return ExtendedBoxEngines.generateCableOrganizerDockBox(params);
    case 'DoubleLineCakeTopper':
      return ExpandedCatalogEngines.generateDoubleLineCakeTopper(params);
    case 'CrownBadgeTopper':
      return ExpandedCatalogEngines.generateCrownBadgeTopper(params);
    case 'WreathFloralTopper':
      return ExpandedCatalogEngines.generateWreathFloralTopper(params);
    case 'NumberAgeTopper':
      return ExpandedCatalogEngines.generateNumberAgeTopper(params);
    case 'CupcakePickSet':
      return ExpandedCatalogEngines.generateCupcakePickSet(params);
    case 'ParametricBasicShapes':
      return ExpandedCatalogEngines.generateParametricBasicShapes(params);
    case 'DecorativeFrameBorder':
      return ExpandedCatalogEngines.generateDecorativeFrameBorder(params);
    case 'CoasterSetGenerator':
      return ExpandedCatalogEngines.generateCoasterSetGenerator(params);
    case 'KeychainBadgeBuilder':
      return ExpandedCatalogEngines.generateKeychainBadgeBuilder(params);
    case 'BookmarkTemplate':
      return ExpandedCatalogEngines.generateBookmarkTemplate(params);
    case 'WallClockDial':
      return ExpandedCatalogEngines.generateWallClockDial(params);
    case 'PlanetaryGearSystem':
      return SpecializedEngineeringEngines.generatePlanetaryGearSystem(params);
    case 'RackAndPinionPair':
      return SpecializedEngineeringEngines.generateRackAndPinionPair(params);
    case 'GenevaDriveMechanism':
      return SpecializedEngineeringEngines.generateGenevaDriveMechanism(params);
    case 'NemaStepperBracket':
      return SpecializedEngineeringEngines.generateNemaStepperBracket(params);
    case 'IsoPipeFlange':
      return SpecializedEngineeringEngines.generateIsoPipeFlange(params);
    case 'LaptopErgonomicStand':
      return SpecializedEngineeringEngines.generateLaptopErgonomicStand(params);
    case 'VoronoiCellularPanel':
      return SpecializedEngineeringEngines.generateVoronoiCellularPanel(params);
    case 'ParametricWaffleGrid':
      return SpecializedEngineeringEngines.generateParametricWaffleGrid(params);
    case 'TSlotJoint':
      return Joinery2DEngine.generateTSlotPart(
        params.partWidth,
        params.partHeight,
        params.thickness,
        params.boltDiameter,
        params.nutWidth,
        params.kerf
      );
    case 'ParametricArch':
      return ArchAndStandEngine.generateTemplateArch(params);
    case 'SmartStand':
      return ArchAndStandEngine.generateSmartStand(params);
    case 'Layered3DMandala':
      return Layered3DEngine.generateMandala3D(params);
    case 'IslamicPatterns':
    case 'IslamicPatternsLayered':
    case 'IslamicMashrabiya':
      return IslamicPatternsEngine.generatePanelOutput(params);
    case 'IslamicArchMihrab':
      return IslamicPatternsEngine.generatePanelOutput({
        ...params,
        frameShape: 'قوس محراب مسجدي (Mihrab Arch)',
      });
    case 'IslamicRosetteMedallion':
      return IslamicPatternsEngine.generateRosetteMedallionOutput(params);
    case 'LivingHinge': {
      const cw = Math.max(15, Number(params.coverWidth) || 110);
      const ch = Math.max(20, Number(params.coverHeight) || 160);
      const hw = Math.max(6, Number(params.hingeWidth) || 30);
      const gap = Math.max(1, Number(params.gap) || 2);
      const cutL = Math.max(3, Number(params.cutLength) || 16);
      const bridgeL = Math.max(1, Number(params.bridgeLength) || 3);
      const totalW = cw * 2 + hw;
      let hingePath = '';
      const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [
        {
          layer: 'CUT',
          points: [
            [0, 0],
            [totalW, 0],
            [totalW, ch],
            [0, ch],
          ],
          closed: true,
        },
      ];
      let col = 0;
      for (let x = gap; x < hw; x += gap) {
        let y = col % 2 === 0 ? 0 : (cutL + bridgeL) / 2;
        while (y < ch) {
          const endY = Math.min(y + cutL, ch);
          if (endY > y) {
            const xPos = Number((cw + x).toFixed(2));
            const yStart = Number(y.toFixed(2));
            const yEnd = Number(endY.toFixed(2));
            hingePath += `M ${xPos} ${yStart} L ${xPos} ${yEnd} `;
            dxfPaths.push({
              layer: 'CUT',
              points: [
                [xPos, yStart],
                [xPos, yEnd],
              ],
              closed: false,
            });
          }
          y += cutL + bridgeL;
        }
        col++;
      }
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${totalW + 20} ${ch + 20}" width="${totalW}mm" height="${ch}mm">
          <rect x="0" y="0" width="${totalW}" height="${ch}" rx="4" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />
          <path d="${hingePath}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />
        </svg>`,
        dxf: convertPathsToDXF(dxfPaths),
        widthMm: totalW,
        heightMm: ch,
        partsCount: 1,
        cutPathLengthMm: Math.round((totalW + ch) * 2 + col * ch),
      };
    }
    case 'ParametricLantern':
      return MegaMathDispatch.generateLantern(params);
    case 'SteppedOrganizer':
      return MegaMathDispatch.generateSteppedOrganizer(params);
    case 'PerpetualCalendarDial':
      return MegaMathDispatch.generateCalendarDial(params);
    case 'CakeStandBase':
      return MegaMathDispatch.generateCakeStand(params);
    case 'WaveHalftone':
      return MegaMathDispatch.generateWaveHalftone(params);
    case 'ExternalDxfTool': {
      const dxfFile = params.dxfFile;
      const polylines: ParsedDxfPolyline[] = Array.isArray(dxfFile?.polylines)
        ? dxfFile.polylines
        : Array.isArray(params.dxfPolylines)
        ? params.dxfPolylines
        : [];
      const targetWidthMm = Number(params.width) > 0 ? Number(params.width) : undefined;
      const rawLayerMode = String(params.layerMode || 'AUTO');
      const overrideLayer: 'AUTO' | 'CUT' | 'SCORE' | 'ENGRAVE' = rawLayerMode.includes('CUT')
        ? 'CUT'
        : rawLayerMode.includes('SCORE')
        ? 'SCORE'
        : rawLayerMode.includes('ENGRAVE')
        ? 'ENGRAVE'
        : 'AUTO';
      const addOuterFrame =
        params.addFrame === true || params.addFrame === 'نعم' || params.addFrame === 'true';

      if (polylines.length > 0) {
        const res = buildSvgAndDxfFromPolylines(polylines, {
          targetWidthMm,
          overrideLayer,
          addOuterFrame,
        });
        return {
          svg: res.svg,
          dxf: res.dxf,
          widthMm: res.widthMm,
          heightMm: res.heightMm,
          partsCount: res.partsCount,
          cutPathLengthMm: res.cutPathLengthMm,
        };
      }

      // Sample CAD Flange Preview when no DXF file has been uploaded yet
      const samplePolys: ParsedDxfPolyline[] = [];
      const outerR = (targetWidthMm || 120) * 0.5;
      const boreR = outerR * 0.35;
      const boltCircleR = outerR * 0.68;
      const holeR = outerR * 0.08;
      const mkCircle = (cx: number, cy: number, r: number): [number, number][] => {
        const pts: [number, number][] = [];
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
        return pts;
      };
      samplePolys.push({ layer: 'CUT', points: mkCircle(0, 0, outerR), closed: true });
      samplePolys.push({ layer: 'CUT', points: mkCircle(0, 0, boreR), closed: true });
      samplePolys.push({ layer: 'SCORE', points: mkCircle(0, 0, boltCircleR), closed: true });
      for (let b = 0; b < 6; b++) {
        const ang = (b / 6) * Math.PI * 2;
        samplePolys.push({
          layer: 'CUT',
          points: mkCircle(boltCircleR * Math.cos(ang), boltCircleR * Math.sin(ang), holeR),
          closed: true,
        });
      }
      const fallback = buildSvgAndDxfFromPolylines(samplePolys, {
        targetWidthMm,
        overrideLayer,
        addOuterFrame,
      });
      return {
        svg: fallback.svg,
        dxf: fallback.dxf,
        widthMm: fallback.widthMm,
        heightMm: fallback.heightMm,
        partsCount: fallback.partsCount,
        cutPathLengthMm: fallback.cutPathLengthMm,
      };
    }
    case 'ImageTracerTool':
      return ImageToVectorEngine.generateTrace(params);
    case 'MuqarnasStarTile':
      return NewSectorShapesEngine.generateMuqarnasStarTile(params);
    case 'KhatamHexLatticePanel':
      return NewSectorShapesEngine.generateKhatamHexLatticePanel(params);
    case 'CrescentMoonTopper': {
      const f = TopperAndHoopEngine.resolveFontSpec(params.font);
      return NewSectorShapesEngine.generateCrescentMoonTopper({ ...params, __fontSpec: f });
    }
    case 'HeartBalloonsTopper': {
      const f = TopperAndHoopEngine.resolveFontSpec(params.font);
      return NewSectorShapesEngine.generateHeartBalloonsTopper({ ...params, __fontSpec: f });
    }
    case 'GraduationCapTopper': {
      const f = TopperAndHoopEngine.resolveFontSpec(params.font);
      return NewSectorShapesEngine.generateGraduationCapTopper({ ...params, __fontSpec: f });
    }
    case 'HexagonalJewelryBox':
      return NewSectorShapesEngine.generateHexagonalJewelryBox(params);
    case 'MagneticCardDeckBox':
      return NewSectorShapesEngine.generateMagneticCardDeckBox(params);
    case 'TeaBagOrganizerBox':
      return NewSectorShapesEngine.generateTeaBagOrganizerBox(params);
    case 'PuzzleTangramSet':
      return NewSectorShapesEngine.generatePuzzleTangramSet(params);
    case 'JewelryEarringOrganizer':
      return NewSectorShapesEngine.generateJewelryEarringOrganizer(params);
    case 'DoorSignHangerPlaque': {
      const f = TopperAndHoopEngine.resolveFontSpec(params.font);
      return NewSectorShapesEngine.generateDoorSignHangerPlaque({ ...params, __fontSpec: f });
    }
    case 'TimingBeltPulley':
      return NewSectorShapesEngine.generateTimingBeltPulley(params);
    case 'AdjustableAngleGusset':
      return NewSectorShapesEngine.generateAdjustableAngleGusset(params);
    case 'BoxFingerJointGauge':
      return NewSectorShapesEngine.generateBoxFingerJointGauge(params);
    case 'HeadphoneArchStand':
      return NewSectorShapesEngine.generateHeadphoneArchStand(params);
    case 'BookCookbookEasel':
      return NewSectorShapesEngine.generateBookCookbookEasel(params);
    case 'ParametricTopographyLayers':
      return NewSectorShapesEngine.generateParametricTopographyLayers(params);
    case 'OpticalGuillocheRosette':
      return NewSectorShapesEngine.generateOpticalGuillocheRosette(params);
    case 'SundialCompassPlate':
      return NewSectorShapesEngine.generateSundialCompassPlate(params);
    case 'GeodesicLampShade':
      return NewSectorShapesEngine.generateGeodesicLampShade(params);
    case 'QrCodeStencilFrame':
      return NewSectorShapesEngine.generateQrCodeStencilFrame(params);
    case 'VectorRegistrationJig':
      return NewSectorShapesEngine.generateVectorRegistrationJig(params);
    default:
      return IndustrialMathCore.generateTrueInvoluteGear(3, 24, 20, 8);
  }
}

export class SpecializedEngineeringEngines {
  private static circlePoints(cx: number, cy: number, r: number, steps = 36): [number, number][] {
    const pts: [number, number][] = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      pts.push([Number((cx + r * Math.cos(a)).toFixed(3)), Number((cy + r * Math.sin(a)).toFixed(3))]);
    }
    return pts;
  }

  private static rectPoints(x: number, y: number, w: number, h: number): [number, number][] {
    return [
      [Number(x.toFixed(3)), Number(y.toFixed(3))],
      [Number((x + w).toFixed(3)), Number(y.toFixed(3))],
      [Number((x + w).toFixed(3)), Number((y + h).toFixed(3))],
      [Number(x.toFixed(3)), Number((y + h).toFixed(3))],
    ];
  }

  private static pointsToSvgPath(pts: [number, number][], closed = true): string {
    if (pts.length === 0) return '';
    let d = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(2)}`;
    }
    if (closed) d += ' Z';
    return d;
  }

  private static buildGearContourPoints(
    cx: number,
    cy: number,
    moduleMm: number,
    teethCount: number,
    pressureAngleDeg: number,
    isInternalRing = false,
    backlashMm = 0
  ): [number, number][] {
    const m = Math.max(0.8, moduleMm);
    const Z = Math.max(6, Math.round(teethCount));
    const alpha = (pressureAngleDeg * Math.PI) / 180;
    const pitchR = (m * Z) / 2;
    const baseR = pitchR * Math.cos(alpha);
    const addendum = isInternalRing ? 0.85 * m : 1.0 * m;
    const dedendum = isInternalRing ? 1.25 * m : 1.25 * m;
    const outerR = isInternalRing ? pitchR + dedendum : pitchR + addendum;
    const rootR = isInternalRing ? Math.max(2, pitchR - addendum) : Math.max(2, pitchR - dedendum);

    const invAlpha = Math.tan(alpha) - alpha;
    const backlashAngle = pitchR > 1 ? backlashMm / (2 * pitchR) : 0;
    const halfToothAngle = Math.PI / (2 * Z) + invAlpha - (isInternalRing ? -backlashAngle : backlashAngle);

    const sampleInv = (r: number): number => {
      if (r <= baseR) return 0;
      const phi = Math.acos(Math.min(1, baseR / r));
      return Math.tan(phi) - phi;
    };

    const pts: [number, number][] = [];
    const stepsFlank = 6;
    for (let i = 0; i < Z; i++) {
      const centerAngle = (i * 2 * Math.PI) / Z;
      const nextCenterAngle = ((i + 1) * 2 * Math.PI) / Z;

      // Left root transition
      const rootStartAngle = centerAngle - Math.PI / Z + 0.08 / Z;
      const leftBaseAngle = centerAngle - halfToothAngle;
      pts.push([
        cx + rootR * Math.cos(rootStartAngle),
        cy + rootR * Math.sin(rootStartAngle),
      ]);

      // Left involute flank (root -> tip)
      for (let s = 0; s <= stepsFlank; s++) {
        const r = rootR + (outerR - rootR) * (s / stepsFlank);
        const inv = sampleInv(r);
        const ang = leftBaseAngle + inv;
        pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
      }

      // Right involute flank (tip -> root)
      const rightBaseAngle = centerAngle + halfToothAngle;
      for (let s = stepsFlank; s >= 0; s--) {
        const r = rootR + (outerR - rootR) * (s / stepsFlank);
        const inv = sampleInv(r);
        const ang = rightBaseAngle - inv;
        pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
      }

      // Right root land
      const rootEndAngle = nextCenterAngle - Math.PI / Z - 0.08 / Z;
      pts.push([
        cx + rootR * Math.cos(rootEndAngle),
        cy + rootR * Math.sin(rootEndAngle),
      ]);
    }
    return pts;
  }

  private static buildFingerPanel(
    ox: number,
    oy: number,
    w: number,
    h: number,
    t: number,
    role: 'bottom_top' | 'front_back' | 'left_right',
    tabsX: number,
    tabsY: number,
    kerf = 0.15,
    isTopFlat = false,
    jointDepth?: number
  ): [number, number][] {
    return BoxMakerEngine.buildCombPanel(role, w, h, t, tabsX, tabsY, kerf, ox, oy, isTopFlat, jointDepth).points;
  }

  /**
   * 1. IEC / DIN Industrial Electronics Ventilated PCB Enclosure (Full Auto Comb Finger Joints)
   */
  static generateElectronicsVentEnclosure(params: Record<string, any>): EngineOutput {
    const W = Math.max(60, Number(params.width) || 140);
    const D = Math.max(50, Number(params.depth) || 100);
    const H = Math.max(30, Number(params.height) || 55);
    const t = Math.max(1.5, Number(params.thickness) || 3);
    const rawKerf = Math.max(0, Number(params.kerf ?? 0.15));
    const joinTol = BoxMakerEngine.resolveJoineryTolerance(rawKerf, t, params);
    const kerf = joinTol.effectiveKerfOffsetMm;
    const jd = joinTol.jointDepthMm;
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const ventSlots = Math.max(2, Math.min(16, Number(params.ventSlotsCount) || 6));
    const pcbX = Math.min(W - 14, Math.max(16, Number(params.pcbHoleSpacingX) || 88));
    const pcbY = Math.min(D - 14, Math.max(16, Number(params.pcbHoleSpacingY) || 58));
    const fanDia = Number(params.fanDiameter ?? 40);
    const gap = Math.max(12, t * 3.5);

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
    const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, H - 2 * t), t, fingerMode);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';

    const addCutPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addCircleCut = (cx: number, cy: number, r: number) => {
      dxfPaths.push({ layer: 'CUT', points: this.circlePoints(cx, cy, r, 32), closed: true });
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // Row 1: Bottom Base (with 4 PCB M3 standoffs) + Top Lid (with Cooling Fan Grille)
    const baseOx = t;
    const baseOy = t;
    addCutPoly(this.buildFingerPanel(baseOx, baseOy, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false, jd));
    const bCx = baseOx + W / 2;
    const bCy = baseOy + D / 2;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        addCircleCut(bCx + (sx * pcbX) / 2, bCy + (sy * pcbY) / 2, 1.6);
      }
    }
    addLabel(bCx, bCy, `PCB BASE (${W}x${D}mm | ${tabsW}x${tabsD}T)`);

    const topOx = baseOx + W + gap;
    const topOy = t;
    addCutPoly(this.buildFingerPanel(topOx, topOy, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false, jd));
    const tCx = topOx + W / 2;
    const tCy = topOy + D / 2;
    if (fanDia >= 25) {
      const fanR = fanDia * 0.46;
      const mountPitch = fanDia === 60 ? 50 : fanDia === 40 ? 32 : 24;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          addCircleCut(tCx + (sx * mountPitch) / 2, tCy + (sy * mountPitch) / 2, 1.65);
        }
      }
      const ventSlotW = 3.2;
      const countFanBars = Math.max(3, Math.floor((fanR * 1.6) / (ventSlotW + 2.4)));
      for (let i = 0; i < countFanBars; i++) {
        const offset = (i - (countFanBars - 1) / 2) * (ventSlotW + 2.4);
        const chordHalf = Math.sqrt(Math.max(4, fanR * fanR - offset * offset)) - 2;
        if (chordHalf > 3) {
          addCutPoly(this.rectPoints(tCx - chordHalf, tCy + offset - ventSlotW / 2, chordHalf * 2, ventSlotW));
        }
      }
    }
    addLabel(tCx, topOy + D - 7, `TOP LID (FAN ${fanDia}mm)`);

    // Row 2: Front I/O Panel & Rear Panel (exact 3-way corner ownership via front_back)
    const row2Y = baseOy + D + gap;
    const frontOx = t;
    addCutPoly(this.buildFingerPanel(frontOx, row2Y, W, H, t, 'front_back', tabsW, tabsH, kerf, false, jd));
    addCircleCut(frontOx + W * 0.22, row2Y + H * 0.55, 4.0);
    addCutPoly(this.rectPoints(frontOx + W * 0.42, row2Y + H * 0.45, 16, 11));
    addCircleCut(frontOx + W * 0.75, row2Y + H * 0.4, 2.5);
    addCircleCut(frontOx + W * 0.82, row2Y + H * 0.4, 2.5);
    addLabel(frontOx + W / 2, row2Y + H - 6, `FRONT I/O (${W}x${H})`);

    const backOx = frontOx + W + gap;
    addCutPoly(this.buildFingerPanel(backOx, row2Y, W, H, t, 'front_back', tabsW, tabsH, kerf, false, jd));
    addCutPoly(this.rectPoints(backOx + W * 0.25, row2Y + H * 0.35, 19.5, 13));
    addCircleCut(backOx + W * 0.72, row2Y + H * 0.5, 6.2);
    addLabel(backOx + W / 2, row2Y + H - 6, `REAR PANEL (${W}x${H})`);

    // Row 3: Left & Right Walls with Cooling Louver Slots (exact complementary left_right)
    const row3Y = row2Y + H + gap;
    for (let s = 0; s < 2; s++) {
      const sideOx = t + s * (D + gap);
      addCutPoly(this.buildFingerPanel(sideOx, row3Y, D, H, t, 'left_right', tabsD, tabsH, kerf, false, jd));
      const slotSpanY = H * 0.58;
      const slotStartY = row3Y + (H - slotSpanY) / 2;
      const slotStep = ventSlots > 1 ? slotSpanY / (ventSlots - 1) : 0;
      const slotLen = Math.max(14, D * 0.56);
      const slotH = Math.max(2.0, Math.min(3.5, slotStep * 0.42));
      for (let v = 0; v < ventSlots; v++) {
        const sy = slotStartY + v * slotStep - slotH / 2;
        addCutPoly(this.rectPoints(sideOx + (D - slotLen) / 2, sy, slotLen, slotH));
      }
      addLabel(sideOx + D / 2, row3Y + H - 5, s === 0 ? `LEFT VENT (${D}x${H})` : `RIGHT VENT (${D}x${H})`);
    }

    const totalW = Math.max(W * 2 + gap + t * 2, D * 2 + gap + t * 2);
    const totalH = row3Y + H + t * 2;
    let cutLen = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 6,
      cutPathLengthMm: Math.round(cutLen),
    };
  }

  /**
   * 2. Sliding-Lid Rail Box with Full Interlocking Comb Finger Corners, Stepped Front Seam & Tabbed Guide Rails
   */
  static generateSlidingLidDrawerBox(params: Record<string, any>): EngineOutput {
    const W = Math.max(60, Number(params.width) || 150);
    const D = Math.max(60, Number(params.depth) || 110);
    const t = Math.max(1.5, Number(params.thickness) || 3);
    const kerf = Math.max(0, Number(params.kerf ?? 0.15));
    const clearance = Math.max(0.1, Number(params.railClearance) || 0.35);
    const H = Math.max(Math.max(35, t * 5.5 + clearance + 6), Number(params.height) || 70);
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const gap = Math.max(10, t * 3);

    const stepY = 2 * t + clearance;
    const frontH = Math.max(t * 3 + 4, H - stepY);
    const actualStepY = H - frontH;

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
    const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, H - 2 * t), t, fingerMode);
    const tabsFrontH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, frontH - 2 * t), t, fingerMode);

    const slotW = Math.max(0.8, t - kerf);
    const innerD = Math.max(20, D - 2 * t);
    const railTabW = Math.max(8, Math.min(20, innerD * 0.18));
    const railTabCenters = [t + innerD * 0.28, t + innerD * 0.72];
    const lidRearTabW = Math.max(12, Math.min(28, (W - 2 * t) * 0.24));

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addCutPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // 1. Base Plate (W x D, comb fingers on all 4 edges)
    const baseOx = t;
    const baseOy = t;
    addCutPoly(this.buildFingerPanel(baseOx, baseOy, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false));
    addLabel(baseOx + W / 2, baseOy + D / 2, `BASE (${W}x${D}mm | ${tabsW}x${tabsD}T)`);

    // 2. Sliding Lid with rear locking tongue & front semi-circular thumb recess
    const lidW = Math.max(20, W - 2 * t - 2 * clearance);
    const lidD = Math.max(20, D - t);
    const lidOx = baseOx + W + gap;
    const lidOy = t;
    const thumbR = Math.min(12, lidW * 0.15);
    const rearTabHalf = (lidRearTabW + kerf) * 0.5;
    const lidPts: [number, number][] = [
      [lidOx, lidOy + t],
      [lidOx + lidW / 2 - rearTabHalf, lidOy + t],
      [lidOx + lidW / 2 - rearTabHalf, lidOy],
      [lidOx + lidW / 2 + rearTabHalf, lidOy],
      [lidOx + lidW / 2 + rearTabHalf, lidOy + t],
      [lidOx + lidW, lidOy + t],
      [lidOx + lidW, lidOy + t + lidD],
    ];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI;
      lidPts.push([
        lidOx + lidW / 2 + thumbR * Math.cos(a),
        lidOy + t + lidD - thumbR * Math.sin(a),
      ]);
    }
    lidPts.push([lidOx, lidOy + t + lidD]);
    addCutPoly(BoxMakerEngine.cleanPolygonPoints(lidPts));
    addLabel(lidOx + lidW / 2, lidOy + t + lidD / 2, `SLIDING LID (${lidW.toFixed(1)}x${lidD.toFixed(1)}mm)`);

    // 3. Left & Right Outer Walls (D x H): flat open top, Rear comb (tabsH), stepped Front lower comb (tabsFrontH), Bottom comb (tabsD) + 2 rail ledge slots
    const row2Y = Math.max(baseOy + D, lidOy + t + lidD) + gap;
    const buildLeftWallLocal = (): [number, number][] => {
      const raw: [number, number][] = [
        [t, 0],
        [D, 0],
        [D, actualStepY],
        [D - t, actualStepY],
        ...BoxMakerEngine.traceCombSide(D, actualStepY, D, H, t, tabsFrontH, 'female_even', kerf, t, t, false, false, true),
        ...BoxMakerEngine.traceCombSide(D, H, 0, H, t, tabsD, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(0, H, 0, 0, t, tabsH, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };
    const leftLocal = buildLeftWallLocal();
    const leftOx = t;
    addCutPoly(leftLocal.map(([x, y]) => [leftOx + x, row2Y + y]));
    const railSlotLen = Math.max(4, railTabW - kerf);
    for (const rc of railTabCenters) {
      addCutPoly(this.rectPoints(leftOx + rc - railSlotLen * 0.5, row2Y + actualStepY, railSlotLen, slotW));
    }
    addLabel(leftOx + D / 2, row2Y + H * 0.56, `LEFT WALL (${D}x${H})`);

    const rightOx = leftOx + D + gap;
    const rightPts = BoxMakerEngine.mirrorPolygonX(
      leftLocal.map(([x, y]) => [rightOx + x, row2Y + y]),
      rightOx,
      D
    );
    addCutPoly(rightPts);
    for (const rc of railTabCenters) {
      const mrc = D - rc;
      addCutPoly(this.rectPoints(rightOx + mrc - railSlotLen * 0.5, row2Y + actualStepY, railSlotLen, slotW));
    }
    addLabel(rightOx + D / 2, row2Y + H * 0.56, `RIGHT WALL (${D}x${H})`);

    // 4. Rear Wall (W x H, open flat top + rear lid-lock slot) & Front Lower Wall (W x frontH, open flat top)
    const row3Y = row2Y + H + gap;
    const rearOx = t;
    addCutPoly(this.buildFingerPanel(rearOx, row3Y, W, H, t, 'front_back', tabsW, tabsH, kerf, true));
    const rearSlotW = Math.max(6, lidRearTabW - kerf);
    const rearSlotH = Math.max(0.8, t + clearance - kerf * 0.5);
    addCutPoly(this.rectPoints(rearOx + (W - rearSlotW) * 0.5, row3Y + t, rearSlotW, rearSlotH));
    addLabel(rearOx + W / 2, row3Y + H * 0.56, `REAR WALL (${W}x${H})`);

    const frontOx = rearOx + W + gap;
    addCutPoly(this.buildFingerPanel(frontOx, row3Y, W, frontH, t, 'front_back', tabsW, tabsFrontH, kerf, true));
    addLabel(frontOx + W / 2, row3Y + frontH * 0.52, `FRONT LOWER WALL (${W}x${frontH.toFixed(1)})`);

    // 5. Two Interlocking Inner Lid-Support Rail Ledges (click into Left/Right wall slots flush with Front Lower Wall)
    const railLedgeW = Math.max(6, Math.min(12, W * 0.09, t * 3));
    const row4Y = row3Y + H + gap;
    const drawnRailTabW = railTabW + kerf;
    for (let r = 0; r < 2; r++) {
      const rx = t + r * (innerD + gap);
      const rPts: [number, number][] = [[rx, row4Y + t]];
      for (const rc of railTabCenters) {
        const localC = rc - t;
        const x0 = Math.max(1, localC - drawnRailTabW * 0.5);
        const x1 = Math.min(innerD - 1, localC + drawnRailTabW * 0.5);
        rPts.push([rx + x0, row4Y + t], [rx + x0, row4Y], [rx + x1, row4Y], [rx + x1, row4Y + t]);
      }
      rPts.push([rx + innerD, row4Y + t], [rx + innerD, row4Y + t + railLedgeW], [rx, row4Y + t + railLedgeW]);
      addCutPoly(BoxMakerEngine.cleanPolygonPoints(rPts));
      addLabel(rx + innerD / 2, row4Y + t + railLedgeW * 0.55, `LID RAIL ${r + 1}`);
    }

    const totalW = Math.max(W * 2 + gap * 2 + t * 2, D * 2 + gap * 2 + t * 2, innerD * 2 + gap * 2 + t * 2);
    const totalH = row4Y + t + railLedgeW + t * 2;
    let cutLen = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 8,
      cutPathLengthMm: Math.round(cutLen),
    };
  }

  /**
   * 3. Industrial Cantilever / Carry Handle Tool Tote with Full Interlocking Comb Finger Corners & Tabbed Dividers
   */
  static generateCantileverToolTray(params: Record<string, any>): EngineOutput {
    const W = Math.max(100, Number(params.width) || 220);
    const D = Math.max(70, Number(params.depth) || 130);
    const H = Math.max(40, Number(params.height) || 75);
    const handleH = Math.max(H + 35, Number(params.handleHeight) || 135);
    const t = Math.max(2, Number(params.thickness) || 4);
    const kerf = Math.max(0, Number(params.kerf ?? 0.15));
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const compartments = Math.max(1, Math.min(6, Number(params.compartments) || 3));
    const gap = Math.max(12, t * 3);

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
    const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, H - 2 * t), t, fingerMode);
    const slotW = Math.max(0.8, t - kerf);
    const archH = handleH - H;
    const spineSlotH = Math.min(archH + H * 0.25, handleH * 0.45);
    const innerW = Math.max(20, W - 2 * t);
    const divH = Math.max(20, H - t - 4);
    const divSideTabH = Math.max(10, Math.min(divH * 0.45, 24));
    const divTabCenterY = H - t - divH * 0.5;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addCutPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // 1. Base Plate (W x D, comb fingers on all 4 edges)
    addCutPoly(this.buildFingerPanel(t, t, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false));
    addLabel(t + W / 2, t + D / 2, `TOTE BASE (${W}x${D}mm | ${tabsW}x${tabsD}T)`);

    // 2. Front & Back Side Walls (W x H, flat open top, comb fingers on Bottom, Left, Right + divider lock slots)
    const side1Ox = t + W + gap;
    const side2Oy = t + H + gap;
    const sidePositions = [
      { ox: side1Ox, oy: t, label: `SIDE WALL 1 (${W}x${H})` },
      { ox: side1Ox, oy: side2Oy, label: `SIDE WALL 2 (${W}x${H})` },
    ];
    for (const sp of sidePositions) {
      addCutPoly(this.buildFingerPanel(sp.ox, sp.oy, W, H, t, 'front_back', tabsW, tabsH, kerf, true));
      if (compartments > 1) {
        const sh = Math.max(4, divSideTabH - kerf);
        for (let c = 1; c < compartments; c++) {
          const cx = sp.ox + t + (c * innerW) / compartments;
          addCutPoly(this.rectPoints(cx - slotW * 0.5, sp.oy + divTabCenterY - sh * 0.5, slotW, sh));
        }
      }
      addLabel(sp.ox + W / 2, sp.oy + H / 2, sp.label);
    }

    // 3. Two End Gables (D x handleH): Trapezoidal Arch + Carry Spine Slot + FULL Comb Finger Joints on Left, Right, and Bottom
    const row2Y = Math.max(t + D, side2Oy + H) + gap;
    const topShoulders = Math.max(t * 5, D * 0.36);
    const buildGableLocal = (): [number, number][] => {
      const raw: [number, number][] = [
        [t, archH],
        [(D - topShoulders) / 2, 0],
        [D / 2 - slotW / 2, 0],
        [D / 2 - slotW / 2, spineSlotH],
        [D / 2 + slotW / 2, spineSlotH],
        [D / 2 + slotW / 2, 0],
        [(D + topShoulders) / 2, 0],
        [D - t, archH],
        ...BoxMakerEngine.traceCombSide(D, archH, D, handleH, t, tabsH, 'female_even', kerf, t, t, false, false, true),
        ...BoxMakerEngine.traceCombSide(D, handleH, 0, handleH, t, tabsD, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(0, handleH, 0, archH, t, tabsH, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };
    const gableLocal = buildGableLocal();
    for (let e = 0; e < 2; e++) {
      const gx = t + e * (D + gap);
      addCutPoly(gableLocal.map(([x, y]) => [gx + x, row2Y + y]));
      addLabel(gx + D / 2, row2Y + handleH * 0.72, `END GABLE ${e + 1} (${D}x${handleH})`);
    }

    // 4. Central Carry Handle Spine with Gable Interlocking Shoulders, Grip Cutout & Divider Cross-Slots
    const spineOx = t + (D + gap) * 2;
    const spineH = Math.max(spineSlotH + 12, handleH - t);
    const crossSlotDepth = divH * 0.5;
    const spineRaw: [number, number][] = [
      [spineOx, row2Y],
      [spineOx + W, row2Y],
      [spineOx + W, row2Y + spineSlotH],
      [spineOx + W - t, row2Y + spineSlotH],
      [spineOx + W - t, row2Y + spineH],
    ];
    if (compartments > 1) {
      for (let c = compartments - 1; c >= 1; c--) {
        const cx = spineOx + t + (c * innerW) / compartments;
        spineRaw.push(
          [cx + slotW * 0.5, row2Y + spineH],
          [cx + slotW * 0.5, row2Y + spineH - crossSlotDepth],
          [cx - slotW * 0.5, row2Y + spineH - crossSlotDepth],
          [cx - slotW * 0.5, row2Y + spineH]
        );
      }
    }
    spineRaw.push(
      [spineOx + t, row2Y + spineH],
      [spineOx + t, row2Y + spineSlotH],
      [spineOx, row2Y + spineSlotH]
    );
    addCutPoly(BoxMakerEngine.cleanPolygonPoints(spineRaw));
    const gripW = Math.min(95, innerW * 0.44);
    const gripH = Math.min(26, Math.max(14, spineSlotH * 0.42));
    addCutPoly(this.rectPoints(spineOx + (W - gripW) / 2, row2Y + Math.min(14, spineSlotH * 0.22), gripW, gripH));
    addLabel(spineOx + W / 2, row2Y + spineH * 0.65, `CENTRAL CARRY SPINE (${W}x${spineH.toFixed(0)})`);

    // 5. Internal Cross Dividers (with top spine cross-slot AND left/right interlocking wall tabs)
    let row3Y = row2Y + handleH + gap;
    if (compartments > 1) {
      const drawnDivTabH = divSideTabH + kerf;
      const tabTop = Math.max(2, (divH - drawnDivTabH) * 0.5);
      const tabBot = Math.min(divH - 2, tabTop + drawnDivTabH);
      for (let c = 0; c < compartments - 1; c++) {
        const dx = t + c * (D + gap);
        const divPts = BoxMakerEngine.cleanPolygonPoints([
          [dx + t, row3Y],
          [dx + D / 2 - slotW / 2, row3Y],
          [dx + D / 2 - slotW / 2, row3Y + crossSlotDepth],
          [dx + D / 2 + slotW / 2, row3Y + crossSlotDepth],
          [dx + D / 2 + slotW / 2, row3Y],
          [dx + D - t, row3Y],
          [dx + D - t, row3Y + tabTop],
          [dx + D, row3Y + tabTop],
          [dx + D, row3Y + tabBot],
          [dx + D - t, row3Y + tabBot],
          [dx + D - t, row3Y + divH],
          [dx + t, row3Y + divH],
          [dx + t, row3Y + tabBot],
          [dx, row3Y + tabBot],
          [dx, row3Y + tabTop],
          [dx + t, row3Y + tabTop],
        ]);
        addCutPoly(divPts);
        addLabel(dx + D / 2, row3Y + divH * 0.78, `DIVIDER ${c + 1}`);
      }
      row3Y += divH + gap;
    }

    const totalW = Math.max(W * 2 + gap * 2 + t * 2, (D + gap) * 2 + W + gap + t * 2);
    const totalH = row3Y + t;
    let cutLen = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 6 + Math.max(0, compartments - 1),
      cutPathLengthMm: Math.round(cutLen),
    };
  }

  /**
   * 3B. Parametric Lid & Removable Cover Generator with Interlocking Rim Lips
   * Supports Telescoping Over-Rim, Drop-In Inner-Lip, and Double-Lip Labyrinth Covers,
   * with optional matching open-top comb-finger box body and ergonomic lift handles.
   */
  static generateRemovableRimLidCover(params: Record<string, any>): EngineOutput {
    const W = Math.max(50, Number(params.width) || 150);
    const D = Math.max(50, Number(params.depth) || 110);
    const boxH = Math.max(30, Number(params.boxHeight) || 70);
    const t = Math.max(1.5, Math.min(10, Number(params.thickness) || 3));
    const kerf = Math.max(0, Math.min(0.5, Number(params.kerf ?? 0.15)));
    const clearance = Math.max(0.1, Math.min(2.0, Number(params.lidClearance ?? 0.35)));
    const lipH = Math.max(Math.max(12, t * 3.5), Number(params.lipHeight) || 22);
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);

    const styleRaw = String(params.lidStyle || '').toLowerCase();
    const lidStyle: 'telescoping' | 'dropin' | 'double' =
      styleRaw.includes('double') || styleRaw.includes('مزدوج') || styleRaw.includes('labyrinth')
        ? 'double'
        : styleRaw.includes('drop') || styleRaw.includes('inner') || styleRaw.includes('داخلي')
        ? 'dropin'
        : 'telescoping';

    const includeBoxRaw = String(params.includeBoxBody ?? 'full').toLowerCase();
    const includeBox = !includeBoxRaw.includes('only') && !includeBoxRaw.includes('فقط');

    const handleRaw = String(params.handleStyle || 'notch').toLowerCase();
    const handleStyle: 'notch' | 'hole' | 'slot' | 'none' =
      handleRaw.includes('none') || handleRaw.includes('clean') || handleRaw.includes('أملس')
        ? 'none'
        : handleRaw.includes('hole') || handleRaw.includes('دائري')
        ? 'hole'
        : handleRaw.includes('slot') || handleRaw.includes('سحب')
        ? 'slot'
        : 'notch';

    const gap = Math.max(10, t * 3.2);
    const slotW = Math.max(0.8, t - kerf);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    let partsCount = 0;

    const addCutPoly = (pts: [number, number][], isPart = true) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
      if (isPart) partsCount++;
    };
    const addCircleCut = (cx: number, cy: number, r: number) => {
      dxfPaths.push({ layer: 'CUT', points: this.circlePoints(cx, cy, r, 32), closed: true });
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.0" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    const addCenterHandleCutout = (cx: number, cy: number, spanW: number, spanD: number) => {
      if (handleStyle === 'hole') {
        const r = Math.min(12, Math.max(6, Math.min(spanW, spanD) * 0.14));
        addCircleCut(cx, cy, r);
      } else if (handleStyle === 'slot') {
        const sw = Math.min(54, Math.max(20, spanW * 0.32));
        const sh = Math.min(16, Math.max(9, spanD * 0.14));
        const r = sh * 0.5;
        const straight = Math.max(2, sw - sh);
        const pts: [number, number][] = [];
        for (let i = 0; i <= 10; i++) {
          const a = -Math.PI / 2 + (i / 10) * Math.PI;
          pts.push([cx + straight * 0.5 + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
        for (let i = 0; i <= 10; i++) {
          const a = Math.PI / 2 + (i / 10) * Math.PI;
          pts.push([cx - straight * 0.5 + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
        addCutPoly(BoxMakerEngine.cleanPolygonPoints(pts), false);
      }
    };

    // Helper: Outer Comb-Finger Rim Skirt Wall (Top mates lid cover, Bottom is flat open rim lip with optional finger notch)
    const buildOuterRimWall = (
      role: 'front_back' | 'left_right',
      w: number,
      h: number,
      tabsX: number,
      tabsY: number,
      ox: number,
      oy: number,
      withBottomNotch: boolean
    ): [number, number][] => {
      const notchR = withBottomNotch ? Math.min(10, Math.max(4, h * 0.42), w * 0.13) : 0;
      const canNotch = withBottomNotch && h - notchR > t + 3 && w - 2 * t > notchR * 2 + 10;

      const buildBottomEdge = (xStart: number, xEnd: number): [number, number][] => {
        if (!canNotch) return [[xStart, oy + h], [xEnd, oy + h]];
        const midX = ox + w * 0.5;
        const pts: [number, number][] = [[xStart, oy + h], [midX + notchR, oy + h]];
        for (let i = 0; i <= 12; i++) {
          const a = (i / 12) * Math.PI;
          pts.push([midX + notchR * Math.cos(a), oy + h - notchR * Math.sin(a)]);
        }
        pts.push([xEnd, oy + h]);
        return pts;
      };

      if (role === 'front_back') {
        const raw: [number, number][] = [
          ...BoxMakerEngine.traceCombSide(ox, oy, ox + w, oy, t, tabsX, 'female_even', kerf, t, t, true, true, true),
          ...BoxMakerEngine.traceCombSide(ox + w, oy, ox + w, oy + h, t, tabsY, 'male_odd', kerf, t, t, true, true, true),
          ...buildBottomEdge(ox + w, ox),
          ...BoxMakerEngine.traceCombSide(ox, oy + h, ox, oy, t, tabsY, 'male_odd', kerf, t, t, true, true, true),
        ];
        return BoxMakerEngine.cleanPolygonPoints(raw);
      }
      const raw: [number, number][] = [
        ...BoxMakerEngine.traceCombSide(ox, oy, ox + w, oy, t, tabsX, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(ox + w, oy, ox + w, oy + h, t, tabsY, 'female_even', kerf, t, t, false, false, true),
        ...buildBottomEdge(ox + w - t, ox + t),
        ...BoxMakerEngine.traceCombSide(ox, oy + h, ox, oy, t, tabsY, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };

    // Helper: Inner Drop-In Rim Collar Walls (Top has male_odd tenons for Cap mortise slots; Left/Right vertical corners interlock via comb fingers; Bottom is flat)
    const buildInnerCollarWall = (
      role: 'front_back' | 'left_right',
      w: number,
      exposedLipH: number,
      tabsX: number,
      tabsY: number,
      ox: number,
      oy: number
    ): [number, number][] => {
      const totalH = t + exposedLipH;
      if (role === 'front_back') {
        const raw: [number, number][] = [
          ...BoxMakerEngine.traceCombSide(ox, oy, ox + w, oy, t, tabsX, 'male_odd', kerf, t, t, false, false, true),
          ...BoxMakerEngine.traceCombSide(ox + w, oy + t, ox + w, oy + totalH, t, tabsY, 'male_odd', kerf, t, t, true, true, true),
          [ox + w, oy + totalH],
          [ox, oy + totalH],
          ...BoxMakerEngine.traceCombSide(ox, oy + totalH, ox, oy + t, t, tabsY, 'male_odd', kerf, t, t, true, true, true),
        ];
        return BoxMakerEngine.cleanPolygonPoints(raw);
      }
      const raw: [number, number][] = [
        ...BoxMakerEngine.traceCombSide(ox, oy, ox + w, oy, t, tabsX, 'male_odd', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(ox + w, oy + t, ox + w, oy + totalH, t, tabsY, 'female_even', kerf, t, t, false, false, true),
        [ox + w - t, oy + totalH],
        [ox + t, oy + totalH],
        ...BoxMakerEngine.traceCombSide(ox, oy + totalH, ox, oy + t, t, tabsY, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };

    // Helper: Cuts matching kerf-compensated mortise slots into Top Cap Plate for the 4 Inner Collar Walls
    const addCollarMortiseSlotsOnCap = (
      capOx: number,
      capOy: number,
      capW: number,
      capD: number,
      innerRimW: number,
      innerRimD: number,
      tabsInnerW: number,
      tabsInnerD: number
    ) => {
      const cx0 = capOx + (capW - innerRimW) * 0.5;
      const cy0 = capOy + (capD - innerRimD) * 0.5;
      const spanW = Math.max(10, innerRimW - 2 * t);
      const spanD = Math.max(10, innerRimD - 2 * t);
      const stepW = spanW / tabsInnerW;
      const stepD = spanD / tabsInnerD;
      const hk = Math.max(0, Math.min(kerf * 0.5, stepW * 0.22, stepD * 0.22, t * 0.35));

      // Front & Back inner collar mortise slots (odd segments)
      for (let i = 1; i < tabsInnerW; i += 2) {
        const sx = cx0 + t + i * stepW + hk;
        const sw = Math.max(1.2, stepW - 2 * hk);
        addCutPoly(this.rectPoints(sx, cy0 + (t - slotW) * 0.5, sw, slotW), false);
        addCutPoly(this.rectPoints(sx, cy0 + innerRimD - t + (t - slotW) * 0.5, sw, slotW), false);
      }
      // Left & Right inner collar mortise slots (odd segments)
      for (let i = 1; i < tabsInnerD; i += 2) {
        const sy = cy0 + t + i * stepD + hk;
        const sh = Math.max(1.2, stepD - 2 * hk);
        addCutPoly(this.rectPoints(cx0 + (t - slotW) * 0.5, sy, slotW, sh), false);
        addCutPoly(this.rectPoints(cx0 + innerRimW - t + (t - slotW) * 0.5, sy, slotW, sh), false);
      }
    };

    let cursorY = t;
    let maxRightX = t;

    const lidW = Number((W + 2 * (t + clearance)).toFixed(3));
    const lidD = Number((D + 2 * (t + clearance)).toFixed(3));
    const innerRimW = Math.max(24, Number((W - 2 * t - 2 * clearance).toFixed(3)));
    const innerRimD = Math.max(24, Number((D - 2 * t - 2 * clearance).toFixed(3)));
    const tabsLidW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, lidW - 2 * t), t, fingerMode);
    const tabsLidD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, lidD - 2 * t), t, fingerMode);
    const tabsLipH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, lipH - 2 * t), t, fingerMode);
    const tabsInnerW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, innerRimW - 2 * t), t, fingerMode);
    const tabsInnerD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, innerRimD - 2 * t), t, fingerMode);

    if (lidStyle === 'telescoping' || lidStyle === 'double') {
      // 1. Top Cover Plate (lidW x lidD) with perimeter comb fingers (+ inner collar mortise slots in Double-Lip mode)
      const capOx = t;
      const capOy = cursorY;
      addCutPoly(this.buildFingerPanel(capOx, capOy, lidW, lidD, t, 'bottom_top', tabsLidW, tabsLidD, kerf, false));
      const innerLipH = Math.max(Math.max(10, t * 3), Math.min(lipH - t, Math.round(lipH * 0.65)));
      const tabsInnerLipH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, innerLipH - 2 * t), t, fingerMode);

      if (lidStyle === 'double') {
        addCollarMortiseSlotsOnCap(capOx, capOy, lidW, lidD, innerRimW, innerRimD, tabsInnerW, tabsInnerD);
      }
      addCenterHandleCutout(capOx + lidW * 0.5, capOy + lidD * 0.5, innerRimW, innerRimD);
      addLabel(
        capOx + lidW * 0.5,
        capOy + lidD * 0.5 + (handleStyle === 'hole' || handleStyle === 'slot' ? 18 : 0),
        lidStyle === 'double'
          ? `DOUBLE-LIP TOP COVER (${lidW.toFixed(1)}x${lidD.toFixed(1)})`
          : `TELESCOPING LID TOP (${lidW.toFixed(1)}x${lidD.toFixed(1)})`
      );
      maxRightX = Math.max(maxRightX, capOx + lidW);

      // 2. Four Outer Interlocking Rim Skirt Walls (beside Top Cover or on Row 2)
      const skirtOx = capOx + lidW + gap;
      let sY = capOy;
      for (let i = 0; i < 2; i++) {
        addCutPoly(buildOuterRimWall('front_back', lidW, lipH, tabsLidW, tabsLipH, skirtOx, sY, false));
        addLabel(skirtOx + lidW * 0.5, sY + lipH * 0.54, `OUTER RIM F/B ${i + 1} (${lidW.toFixed(1)}x${lipH})`);
        sY += lipH + gap;
      }
      for (let i = 0; i < 2; i++) {
        addCutPoly(buildOuterRimWall('left_right', lidD, lipH, tabsLidD, tabsLipH, skirtOx, sY, handleStyle === 'notch'));
        addLabel(skirtOx + lidD * 0.5, sY + lipH * 0.48, `OUTER RIM L/R ${i + 1} (${lidD.toFixed(1)}x${lipH})`);
        sY += lipH + gap;
      }
      maxRightX = Math.max(maxRightX, skirtOx + Math.max(lidW, lidD));
      cursorY = Math.max(capOy + lidD + gap, sY);

      // 3. In Double-Lip Labyrinth mode, add the 4 interlocking Inner Rim Lip Collar Walls
      if (lidStyle === 'double') {
        const innerCollarTotalH = t + innerLipH;
        const innerRowY = cursorY;
        const c1Ox = t;
        const c2Ox = c1Ox + innerRimW + gap;
        addCutPoly(buildInnerCollarWall('front_back', innerRimW, innerLipH, tabsInnerW, tabsInnerLipH, c1Ox, innerRowY));
        addLabel(c1Ox + innerRimW * 0.5, innerRowY + t + innerLipH * 0.5, `INNER LIP F/B 1 (${innerRimW.toFixed(1)}x${innerLipH})`);
        addCutPoly(buildInnerCollarWall('front_back', innerRimW, innerLipH, tabsInnerW, tabsInnerLipH, c2Ox, innerRowY));
        addLabel(c2Ox + innerRimW * 0.5, innerRowY + t + innerLipH * 0.5, `INNER LIP F/B 2 (${innerRimW.toFixed(1)}x${innerLipH})`);
        maxRightX = Math.max(maxRightX, c2Ox + innerRimW);

        const innerRow2Y = innerRowY + innerCollarTotalH + gap;
        const c3Ox = t;
        const c4Ox = c3Ox + innerRimD + gap;
        addCutPoly(buildInnerCollarWall('left_right', innerRimD, innerLipH, tabsInnerD, tabsInnerLipH, c3Ox, innerRow2Y));
        addLabel(c3Ox + innerRimD * 0.5, innerRow2Y + t + innerLipH * 0.5, `INNER LIP L/R 1 (${innerRimD.toFixed(1)}x${innerLipH})`);
        addCutPoly(buildInnerCollarWall('left_right', innerRimD, innerLipH, tabsInnerD, tabsInnerLipH, c4Ox, innerRow2Y));
        addLabel(c4Ox + innerRimD * 0.5, innerRow2Y + t + innerLipH * 0.5, `INNER LIP L/R 2 (${innerRimD.toFixed(1)}x${innerLipH})`);
        maxRightX = Math.max(maxRightX, c4Ox + innerRimD);
        cursorY = innerRow2Y + innerCollarTotalH + gap;
      }
    } else {
      // Drop-In Stepped Inner-Lip Lid: Flush Outer Cap Plate (W x D, optional side lift tabs) + 4 Interlocking Inner Rim Collar Walls
      const capOx = t + (handleStyle === 'notch' ? Math.min(8, t * 2.5) : 0);
      const capOy = cursorY;
      if (handleStyle === 'notch') {
        const earDepth = Math.min(8, t * 2.5);
        const earSpan = Math.min(28, D * 0.28);
        const yTop = capOy + (D - earSpan) * 0.5;
        const yBot = yTop + earSpan;
        const capPts = BoxMakerEngine.cleanPolygonPoints([
          [capOx, capOy],
          [capOx + W, capOy],
          [capOx + W, yTop],
          [capOx + W + earDepth, yTop],
          [capOx + W + earDepth, yBot],
          [capOx + W, yBot],
          [capOx + W, capOy + D],
          [capOx, capOy + D],
          [capOx, yBot],
          [capOx - earDepth, yBot],
          [capOx - earDepth, yTop],
          [capOx, yTop],
        ]);
        addCutPoly(capPts);
      } else {
        addCutPoly(this.rectPoints(capOx, capOy, W, D));
      }
      addCollarMortiseSlotsOnCap(capOx, capOy, W, D, innerRimW, innerRimD, tabsInnerW, tabsInnerD);
      addCenterHandleCutout(capOx + W * 0.5, capOy + D * 0.5, innerRimW, innerRimD);
      addLabel(
        capOx + W * 0.5,
        capOy + D * 0.5 + (handleStyle === 'hole' || handleStyle === 'slot' ? 18 : 0),
        `DROP-IN LID CAP (${W}x${D}mm)`
      );

      const collarOx = capOx + W + (handleStyle === 'notch' ? Math.min(8, t * 2.5) : 0) + gap;
      let cY = capOy;
      const collarTotalH = t + lipH;
      for (let i = 0; i < 2; i++) {
        addCutPoly(buildInnerCollarWall('front_back', innerRimW, lipH, tabsInnerW, tabsLipH, collarOx, cY));
        addLabel(collarOx + innerRimW * 0.5, cY + t + lipH * 0.5, `INNER RIM F/B ${i + 1} (${innerRimW.toFixed(1)}x${lipH})`);
        cY += collarTotalH + gap;
      }
      for (let i = 0; i < 2; i++) {
        addCutPoly(buildInnerCollarWall('left_right', innerRimD, lipH, tabsInnerD, tabsLipH, collarOx, cY));
        addLabel(collarOx + innerRimD * 0.5, cY + t + lipH * 0.5, `INNER RIM L/R ${i + 1} (${innerRimD.toFixed(1)}x${lipH})`);
        cY += collarTotalH + gap;
      }
      maxRightX = Math.max(maxRightX, collarOx + Math.max(innerRimW, innerRimD));
      cursorY = Math.max(capOy + D + gap, cY);
    }

    // 4. Optional Matching 5-Panel Open-Top Box Body (W x D x boxH) with full automatic comb finger joints
    if (includeBox) {
      const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
      const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
      const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, boxH - 2 * t), t, fingerMode);

      const boxRow1Y = cursorY + 4;
      const baseOx = t;
      addCutPoly(this.buildFingerPanel(baseOx, boxRow1Y, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false));
      addLabel(baseOx + W * 0.5, boxRow1Y + D * 0.5, `BOX BASE (${W}x${D}mm | ${tabsW}x${tabsD}T)`);

      const fbOx = baseOx + W + gap;
      addCutPoly(this.buildFingerPanel(fbOx, boxRow1Y, W, boxH, t, 'front_back', tabsW, tabsH, kerf, true));
      addLabel(fbOx + W * 0.5, boxRow1Y + boxH * 0.5, `BOX FRONT (${W}x${boxH})`);

      const fb2Oy = boxRow1Y + boxH + gap;
      addCutPoly(this.buildFingerPanel(fbOx, fb2Oy, W, boxH, t, 'front_back', tabsW, tabsH, kerf, true));
      addLabel(fbOx + W * 0.5, fb2Oy + boxH * 0.5, `BOX BACK (${W}x${boxH})`);
      maxRightX = Math.max(maxRightX, fbOx + W);

      const boxRow2Y = Math.max(boxRow1Y + D, fb2Oy + boxH) + gap;
      const lr1Ox = t;
      const lr2Ox = lr1Ox + D + gap;
      addCutPoly(this.buildFingerPanel(lr1Ox, boxRow2Y, D, boxH, t, 'left_right', tabsD, tabsH, kerf, true));
      addLabel(lr1Ox + D * 0.5, boxRow2Y + boxH * 0.5, `BOX LEFT (${D}x${boxH})`);
      addCutPoly(this.buildFingerPanel(lr2Ox, boxRow2Y, D, boxH, t, 'left_right', tabsD, tabsH, kerf, true));
      addLabel(lr2Ox + D * 0.5, boxRow2Y + boxH * 0.5, `BOX RIGHT (${D}x${boxH})`);
      maxRightX = Math.max(maxRightX, lr2Ox + D);
      cursorY = boxRow2Y + boxH + gap;
    }

    const totalW = maxRightX + t * 2;
    const totalH = cursorY + t;
    let cutLen = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount,
      cutPathLengthMm: Math.round(cutLen),
    };
  }

  /**
   * 4. ISO 53 Planetary Gear System (Sun Gear + N Planet Gears + Internal Ring Gear + Carrier Plate)
   */
  static generatePlanetaryGearSystem(params: Record<string, any>): EngineOutput {
    const m = Math.max(1.2, Number(params.module) || 2.5);
    const Zs = Math.max(10, Math.round(Number(params.sunTeeth) || 18));
    const Zp = Math.max(8, Math.round(Number(params.planetTeeth) || 12));
    const Zr = Zs + 2 * Zp; // Exact kinematic planetary meshing constraint: Z_ring = Z_sun + 2 * Z_planet
    const planetsCount = Math.max(2, Math.min(6, Math.round(Number(params.planetsCount) || 3)));
    const alpha = Math.max(14.5, Math.min(25, Number(params.pressureAngle) || 20));
    const boreR = Math.max(1.5, (Number(params.shaftBore) || 6) / 2);
    const backlash = Math.max(0, Number(params.backlashMm) || 0.12);

    const sunPitchR = (m * Zs) / 2;
    const planetPitchR = (m * Zp) / 2;
    const ringPitchR = (m * Zr) / 2;
    const carrierOrbitR = sunPitchR + planetPitchR;
    const ringOuterR = ringPitchR + 4.2 * m;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][], layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: pts, closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      const dash = layer === 'SCORE' ? ' stroke-dasharray="2,2"' : '';
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="${stroke}" stroke-width="0.35"${dash} vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addCircle = (cx: number, cy: number, r: number, layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: this.circlePoints(cx, cy, r, 40), closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      const dash = layer === 'SCORE' ? ' stroke-dasharray="2,2"' : '';
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="${stroke}" stroke-width="0.35"${dash} vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // Layout parts neatly side by side so decomposeItemIntoIndividualParts separates Ring, Sun, and each Planet
    // Part 1: Internal Ring Gear with 4 outer housing bolt holes
    const ringCx = ringOuterR + 5;
    const ringCy = ringOuterR + 5;
    addCircle(ringCx, ringCy, ringOuterR, 'CUT');
    addPoly(this.buildGearContourPoints(ringCx, ringCy, m, Zr, alpha, true, backlash), 'CUT');
    addCircle(ringCx, ringCy, ringPitchR, 'SCORE');
    const boltCircleR = ringOuterR - 1.8 * m;
    for (let b = 0; b < 4; b++) {
      const ba = (b * Math.PI) / 2 + Math.PI / 4;
      addCircle(ringCx + boltCircleR * Math.cos(ba), ringCy + boltCircleR * Math.sin(ba), 2.1, 'CUT');
    }
    addLabel(ringCx, ringCy - ringPitchR - 2.2 * m, `RING Z=${Zr} (m=${m} | Ratio ${(1 + Zr / Zs).toFixed(2)}:1)`);

    // Part 2: Sun Gear placed to the right of the Ring Gear
    const sunOuterR = sunPitchR + m;
    const sunCx = ringCx + ringOuterR + sunOuterR + 14;
    const sunCy = sunOuterR + 8;
    addPoly(this.buildGearContourPoints(sunCx, sunCy, m, Zs, alpha, false, backlash), 'CUT');
    addCircle(sunCx, sunCy, boreR, 'CUT');
    addCircle(sunCx, sunCy, sunPitchR, 'SCORE');
    addLabel(sunCx, sunCy + boreR + 4, `SUN Z=${Zs}`);

    // Part 3..N: Planet Gears arranged in a row beside Sun Gear
    const planetOuterR = planetPitchR + m;
    let planetStartX = sunCx + sunOuterR + planetOuterR + 12;
    const planetY = planetOuterR + 8;
    for (let p = 0; p < planetsCount; p++) {
      const px = planetStartX + p * (planetOuterR * 2 + 10);
      addPoly(this.buildGearContourPoints(px, planetY, m, Zp, alpha, false, backlash), 'CUT');
      addCircle(px, planetY, boreR * 0.85, 'CUT');
      addCircle(px, planetY, planetPitchR, 'SCORE');
      addLabel(px, planetY + boreR + 3.5, `P${p + 1} Z=${Zp}`);
    }

    // Part 4: Planetary Y-Carrier Spider below Sun & Planets
    const carrierR = carrierOrbitR + boreR * 2.2 + 4;
    const carrierCx = sunCx + carrierR * 0.6;
    const carrierCy = Math.max(sunCy + sunOuterR, planetY + planetOuterR) + carrierR + 14;
    addCircle(carrierCx, carrierCy, carrierR, 'CUT');
    addCircle(carrierCx, carrierCy, boreR, 'CUT');
    addCircle(carrierCx, carrierCy, carrierOrbitR, 'SCORE');
    for (let p = 0; p < planetsCount; p++) {
      const pa = (p * 2 * Math.PI) / planetsCount;
      addCircle(
        carrierCx + carrierOrbitR * Math.cos(pa),
        carrierCy + carrierOrbitR * Math.sin(pa),
        boreR * 0.85,
        'CUT'
      );
    }
    addLabel(carrierCx, carrierCy + boreR + 5, `CARRIER (Orbit Ø${(carrierOrbitR * 2).toFixed(1)}mm)`);

    const totalW = Math.max(
      planetStartX + planetsCount * (planetOuterR * 2 + 10),
      carrierCx + carrierR + 10
    );
    const totalH = Math.max(ringCy + ringOuterR + 10, carrierCy + carrierR + 10);
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 ${totalW + 12} ${totalH + 12}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 2 + planetsCount + 1,
      cutPathLengthMm: Math.round(2 * Math.PI * (ringOuterR + ringPitchR * 1.4 + sunPitchR * 1.4 + planetsCount * planetPitchR * 1.4 + carrierR)),
    };
  }

  /**
   * 5. ISO 53 Linear Rack & Involute Pinion Pair
   */
  static generateRackAndPinionPair(params: Record<string, any>): EngineOutput {
    const m = Math.max(1.2, Number(params.module) || 3);
    const Zp = Math.max(10, Math.round(Number(params.pinionTeeth) || 16));
    const rackTeeth = Math.max(5, Math.round(Number(params.rackTeethCount) || 14));
    const rackBodyH = Math.max(10, Number(params.rackHeight) || 24);
    const alphaDeg = Math.max(14.5, Math.min(25, Number(params.pressureAngle) || 20));
    const alpha = (alphaDeg * Math.PI) / 180;
    const boreR = Math.max(1.5, (Number(params.boreDiameter) || 8) / 2);
    const mountHoles = Math.max(2, Math.min(8, Math.round(Number(params.mountHoles) || 3)));

    const pitch = Math.PI * m;
    const addendum = m;
    const dedendum = 1.25 * m;
    const toothDepth = addendum + dedendum;
    const slopeDX = toothDepth * Math.tan(alpha);
    const topLand = pitch * 0.5 - 2 * addendum * Math.tan(alpha);
    const bottomLand = Math.max(0.4, pitch - topLand - 2 * slopeDX);
    const rackTotalL = rackTeeth * pitch + pitch * 0.5;
    const rackTotalH = rackBodyH + toothDepth;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][], layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: pts, closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addCircle = (cx: number, cy: number, r: number, layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: this.circlePoints(cx, cy, r, 36), closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };

    // Part 1: Pinion Gear above the rack
    const pinionPitchR = (m * Zp) / 2;
    const pinionOuterR = pinionPitchR + m;
    const pinionCx = pinionOuterR + 6;
    const pinionCy = pinionOuterR + 6;
    addPoly(this.buildGearContourPoints(pinionCx, pinionCy, m, Zp, alphaDeg, false, 0.1), 'CUT');
    addCircle(pinionCx, pinionCy, boreR, 'CUT');
    addCircle(pinionCx, pinionCy, pinionPitchR, 'SCORE');
    svgBody += `<text x="${pinionCx.toFixed(1)}" y="${(pinionCy + boreR + 5).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">PINION Z=${Zp} (m=${m})</text>\n`;

    // Part 2: Linear Trapezoidal ISO 53 Rack below the pinion
    const rackOx = 6;
    const rackTopY = pinionCy + pinionOuterR + 12;
    const rackRootY = rackTopY + toothDepth;
    const rackBottomY = rackTopY + rackTotalH;

    const rackPts: [number, number][] = [[rackOx, rackRootY]];
    let curX = rackOx + pitch * 0.25;
    for (let i = 0; i < rackTeeth; i++) {
      rackPts.push([curX, rackRootY]);
      curX += slopeDX;
      rackPts.push([curX, rackTopY]);
      curX += topLand;
      rackPts.push([curX, rackTopY]);
      curX += slopeDX;
      rackPts.push([curX, rackRootY]);
      curX += bottomLand;
    }
    rackPts.push([rackOx + rackTotalL, rackRootY]);
    rackPts.push([rackOx + rackTotalL, rackBottomY]);
    rackPts.push([rackOx, rackBottomY]);
    addPoly(rackPts, 'CUT');

    // Rack mounting bolt holes along neutral axis
    const holeY = rackRootY + rackBodyH * 0.55;
    for (let h = 0; h < mountHoles; h++) {
      const hx = rackOx + ((h + 0.5) / mountHoles) * rackTotalL;
      addCircle(hx, holeY, 2.2, 'CUT');
    }
    svgBody += `<text x="${(rackOx + rackTotalL / 2).toFixed(1)}" y="${(rackBottomY - 4).toFixed(1)}" fill="#3b82f6" font-size="4" font-family="monospace" text-anchor="middle" data-layer="SCORE">ISO 53 RACK (L=${rackTotalL.toFixed(1)}mm | Pitch=${pitch.toFixed(2)}mm | α=${alphaDeg}°)</text>\n`;

    const totalW = Math.max(pinionCx + pinionOuterR + 10, rackOx + rackTotalL + 10);
    const totalH = rackBottomY + 10;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 ${totalW + 12} ${totalH + 12}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 2,
      cutPathLengthMm: Math.round(2 * Math.PI * pinionOuterR * 1.45 + rackTotalL * 2.6 + rackTotalH * 2),
    };
  }

  /**
   * 6. Geneva Intermittent Indexing Wheel & Drive Crank Rotor
   */
  static generateGenevaDriveMechanism(params: Record<string, any>): EngineOutput {
    const N = Math.max(4, Math.min(10, Math.round(Number(params.slotsCount) || 6)));
    const C = Math.max(45, Number(params.centerDistance) || 75);
    const pinR = Math.max(2, Number(params.pinRadius) || 4);
    const boreR = Math.max(2, (Number(params.shaftBore) || 8) / 2);
    const clearance = Math.max(0.1, Number(params.slotClearance) || 0.25);

    const halfBeta = Math.PI / N;
    const wheelR = C * Math.sin(halfBeta);
    const crankPinOrbitR = C * Math.cos(halfBeta);
    const maxSlotHalfW = Math.max(1.2, Math.min(wheelR * 0.42, wheelR * Math.sin(halfBeta) * 0.52));
    const slotHalfW = Math.min(pinR + clearance, maxSlotHalfW);
    const minSlotCenterRForNoOverlap = slotHalfW / Math.max(0.15, Math.sin(halfBeta)) + 1.2;
    const slotCenterMinR = Math.min(wheelR - slotHalfW - 2.5, Math.max(minSlotCenterRForNoOverlap, C - crankPinOrbitR));
    const maxSafeLockR = Math.max(8, C - slotCenterMinR - slotHalfW - 2);
    const lockRadius = Math.max(8, Math.min(C - wheelR * 0.72, maxSafeLockR));

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][], layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: pts, closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addCircle = (cx: number, cy: number, r: number, layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: this.circlePoints(cx, cy, r, 36), closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };

    // Part 1: Slotted Geneva Indexing Star Wheel
    const wCx = wheelR + 8;
    const wCy = wheelR + 8;
    const wheelPts: [number, number][] = [];
    const slotTipHalfAngle = Math.min(halfBeta * 0.72, Math.asin(Math.min(0.85, slotHalfW / wheelR)));
    const minRimR = Math.min(wheelR - 0.5, slotCenterMinR + slotHalfW + 0.8);
    // Exact radius along ray at angle `a` from wheel center clamped by the concave locking circle at `midAngle`
    const rimRadiusAt = (a: number, midAngle: number): number => {
      const b = C * Math.cos(a - midAngle);
      const disc = b * b - (C * C - lockRadius * lockRadius);
      if (disc > 0) {
        const rNear = b - Math.sqrt(disc);
        if (rNear > minRimR && rNear < wheelR) return rNear;
      }
      return wheelR;
    };

    for (let i = 0; i < N; i++) {
      const slotAngle = (i * 2 * Math.PI) / N;
      const prevSlotAngle = ((i - 1) * 2 * Math.PI) / N;
      const nextSlotAngle = ((i + 1) * 2 * Math.PI) / N;
      const prevMidAngle = (prevSlotAngle + slotAngle) * 0.5;
      const nextMidAngle = (slotAngle + nextSlotAngle) * 0.5;
      const ux = Math.cos(slotAngle);
      const uy = Math.sin(slotAngle);
      const nx = -uy;
      const ny = ux;

      // Left edge of radial slot from outer rim inward
      const leftLipAngle = slotAngle - slotTipHalfAngle;
      const leftLipR = rimRadiusAt(leftLipAngle, prevMidAngle);
      wheelPts.push([
        wCx + leftLipR * Math.cos(leftLipAngle),
        wCy + leftLipR * Math.sin(leftLipAngle),
      ]);
      wheelPts.push([
        wCx + slotCenterMinR * ux - slotHalfW * nx,
        wCy + slotCenterMinR * uy - slotHalfW * ny,
      ]);
      // Semi-circular slot bottom around (slotCenterMinR)
      for (let s = 1; s < 8; s++) {
        const phi = slotAngle - Math.PI / 2 - (s / 8) * Math.PI;
        wheelPts.push([
          wCx + slotCenterMinR * ux + slotHalfW * Math.cos(phi),
          wCy + slotCenterMinR * uy + slotHalfW * Math.sin(phi),
        ]);
      }
      // Right edge of radial slot back to outer rim
      wheelPts.push([
        wCx + slotCenterMinR * ux + slotHalfW * nx,
        wCy + slotCenterMinR * uy + slotHalfW * ny,
      ]);
      const rightLipAngle = slotAngle + slotTipHalfAngle;
      const rightLipR = rimRadiusAt(rightLipAngle, nextMidAngle);
      wheelPts.push([
        wCx + rightLipR * Math.cos(rightLipAngle),
        wCy + rightLipR * Math.sin(rightLipAngle),
      ]);

      // Concave locking scallop arc sampled strictly monotonically between slot i and slot i+1
      const scallopSteps = 12;
      for (let k = 1; k < scallopSteps; k++) {
        const t = k / scallopSteps;
        const a = slotAngle + slotTipHalfAngle + t * (2 * halfBeta - 2 * slotTipHalfAngle);
        const r = rimRadiusAt(a, nextMidAngle);
        wheelPts.push([wCx + r * Math.cos(a), wCy + r * Math.sin(a)]);
      }
    }

    addPoly(wheelPts, 'CUT');
    addCircle(wCx, wCy, boreR, 'CUT');
    svgBody += `<text x="${wCx.toFixed(1)}" y="${(wCy + boreR + 6).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">GENEVA WHEEL (${N}-Station | R=${wheelR.toFixed(1)}mm)</text>\n`;

    // Part 2: Drive Crank Disk with Pin Hole + Crescent Locking Disc
    const crankOuterR = crankPinOrbitR + pinR * 2.5 + 4;
    const cCx = wCx + wheelR + crankOuterR + 16;
    const cCy = wCy;
    addCircle(cCx, cCy, crankOuterR, 'CUT');
    addCircle(cCx, cCy, boreR, 'CUT');
    addCircle(cCx + crankPinOrbitR, cCy, pinR, 'CUT');
    addCircle(cCx, cCy, crankPinOrbitR, 'SCORE');
    svgBody += `<text x="${cCx.toFixed(1)}" y="${(cCy + boreR + 6).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">DRIVE CRANK (C=${C}mm)</text>\n`;

    const totalW = cCx + crankOuterR + 10;
    const totalH = Math.max(wheelR * 2, crankOuterR * 2) + 16;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 ${totalW + 12} ${totalH + 12}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 2,
      cutPathLengthMm: Math.round(2 * Math.PI * (wheelR * 1.65 + crankOuterR)),
    };
  }

  /**
   * 7. NEMA 17 / NEMA 23 / NEMA 34 Stepper Motor Mount Bracket & 90° Side Gussets
   */
  static generateNemaStepperBracket(params: Record<string, any>): EngineOutput {
    const stdStr = String(params.nemaStandard || 'NEMA 17');
    const isNema23 = stdStr.includes('23');
    const isNema34 = stdStr.includes('34');

    const frameSize = isNema34 ? 86.0 : isNema23 ? 57.2 : 42.3;
    const boltSpacing = isNema34 ? 69.6 : isNema23 ? 47.14 : 31.0;
    const pilotDia = isNema34 ? 73.0 : isNema23 ? 38.1 : 22.0;
    const boltDia = isNema34 ? 5.5 : isNema23 ? 5.0 : 3.2;

    const margin = Math.max(6, Number(params.plateMargin) || 12);
    const slotTravel = Math.max(0, Number(params.slotTravelMm) || 6);
    const t = Math.max(2, Number(params.thickness) || 4);
    const addGussets = params.addSideGussets !== 'لا';

    const plateW = frameSize + margin * 2 + slotTravel;
    const plateH = frameSize + margin * 2 + (addGussets ? t * 2 + 8 : 0);
    const cx = plateW / 2;
    const cy = plateH / 2;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][], layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: pts, closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addSlot = (scx: number, scy: number, travelX: number, radius: number) => {
      if (travelX <= 0.2) {
        const pts = this.circlePoints(scx, scy, radius, 28);
        addPoly(pts, 'CUT');
        return;
      }
      const halfL = travelX / 2;
      const pts: [number, number][] = [];
      for (let i = 0; i <= 12; i++) {
        const a = -Math.PI / 2 + (i / 12) * Math.PI;
        pts.push([scx + halfL + radius * Math.cos(a), scy + radius * Math.sin(a)]);
      }
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI / 2 + (i / 12) * Math.PI;
        pts.push([scx - halfL + radius * Math.cos(a), scy + radius * Math.sin(a)]);
      }
      addPoly(pts, 'CUT');
    };

    // Main Motor Faceplate
    addPoly(this.rectPoints(0, 0, plateW, plateH), 'CUT');
    // Motor outline score preview
    addPoly(this.rectPoints(cx - frameSize / 2, cy - frameSize / 2, frameSize, frameSize), 'SCORE');
    // Central Pilot Boss Slotted Cutout
    addSlot(cx, cy, slotTravel, pilotDia / 2 + 0.35);

    // 4 NEMA Mounting Bolt Slots
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        addSlot(cx + (sx * boltSpacing) / 2, cy + (sy * boltSpacing) / 2, slotTravel, boltDia / 2);
      }
    }

    // Mortise slots for 90° L-Bracket Base & Gussets
    const tabLen = plateH * 0.28;
    if (addGussets) {
      addPoly(this.rectPoints(margin * 0.45, cy - tabLen / 2, t, tabLen), 'CUT');
      addPoly(this.rectPoints(plateW - margin * 0.45 - t, cy - tabLen / 2, t, tabLen), 'CUT');
    }

    const nemaTitle = isNema34 ? 'NEMA 34' : isNema23 ? 'NEMA 23' : 'NEMA 17';
    svgBody += `<text x="${cx.toFixed(1)}" y="${(plateH - 4.5).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">${nemaTitle} MOUNT (${plateW.toFixed(1)}x${plateH.toFixed(1)}mm | PCD ${boltSpacing}mm)</text>\n`;

    let totalW = plateW;
    const totalH = plateH;

    // Add 2 Triangular 90-degree Reinforcement Gussets to the right
    if (addGussets) {
      const gussetW = frameSize * 0.85;
      const gussetH = plateH;
      for (let g = 0; g < 2; g++) {
        const gx = plateW + 12 + g * (gussetW + 10);
        const gPts: [number, number][] = [
          [gx, 0],
          [gx + gussetW * 0.3, 0],
          [gx + gussetW, gussetH - 12],
          [gx + gussetW, gussetH],
          [gx, gussetH],
          [gx, cy + tabLen / 2],
          [gx - t, cy + tabLen / 2],
          [gx - t, cy - tabLen / 2],
          [gx, cy - tabLen / 2],
        ];
        addPoly(gPts, 'CUT');
        svgBody += `<text x="${(gx + gussetW * 0.38).toFixed(1)}" y="${(gussetH - 6).toFixed(1)}" fill="#3b82f6" font-size="3.5" font-family="monospace" text-anchor="middle" data-layer="SCORE">GUSSET ${g + 1}</text>\n`;
      }
      totalW = plateW + 12 + (gussetW + 10) * 2;
    }

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: addGussets ? 3 : 1,
      cutPathLengthMm: Math.round((plateW + plateH) * 2 + Math.PI * pilotDia + (addGussets ? (plateH + frameSize) * 4 : 0)),
    };
  }

  /**
   * 8. DIN / ISO 7005 Standard Bolt-Circle Pipe & Shaft Coupling Flange
   */
  static generateIsoPipeFlange(params: Record<string, any>): EngineOutput {
    const od = Math.max(50, Number(params.outerDiameter) || 140);
    const id = Math.min(od - 20, Math.max(10, Number(params.innerBore) || 54));
    const pcd = Math.min(od - 12, Math.max(id + 12, Number(params.boltCircleDiameter) || 105));
    const bolts = Math.max(3, Math.min(20, Math.round(Number(params.boltCount) || 6)));
    const boltDia = Math.max(2.5, Number(params.boltHoleDiameter) || 10);
    const keywayW = Math.max(0, Number(params.keywayWidth) || 6);

    const R = od / 2;
    const rBore = id / 2;
    const rPcd = pcd / 2;
    const cx = R;
    const cy = R;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';

    // Outer flange perimeter
    const outerPts = this.circlePoints(cx, cy, R, 64);
    dxfPaths.push({ layer: 'CUT', points: outerPts, closed: true });
    svgBody += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;

    // Inner bore with optional DIN 6885 Keyway slot
    if (keywayW > 0.5) {
      const keyDepth = Math.max(2, keywayW * 0.48);
      const halfAngle = Math.asin(Math.min(0.6, (keywayW / 2) / rBore));
      const borePts: [number, number][] = [];
      const steps = 48;
      // Start from right edge of top keyway (-PI/2 + halfAngle) clockwise around circle to (-PI/2 - halfAngle + 2*PI)
      const startA = -Math.PI / 2 + halfAngle;
      const endA = (3 * Math.PI) / 2 - halfAngle;
      for (let i = 0; i <= steps; i++) {
        const a = startA + (i / steps) * (endA - startA);
        borePts.push([cx + rBore * Math.cos(a), cy + rBore * Math.sin(a)]);
      }
      const keyTopY = cy - rBore * Math.cos(halfAngle) - keyDepth;
      borePts.push([cx - keywayW / 2, keyTopY]);
      borePts.push([cx + keywayW / 2, keyTopY]);
      dxfPaths.push({ layer: 'CUT', points: borePts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(borePts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    } else {
      dxfPaths.push({ layer: 'CUT', points: this.circlePoints(cx, cy, rBore, 48), closed: true });
      svgBody += `<circle cx="${cx}" cy="${cy}" r="${rBore}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    }

    // PCD Reference Score Circle & Center Crosshairs
    dxfPaths.push({ layer: 'SCORE', points: this.circlePoints(cx, cy, rPcd, 48), closed: true });
    svgBody += `<circle cx="${cx}" cy="${cy}" r="${rPcd}" fill="none" stroke="#3b82f6" stroke-width="0.35" stroke-dasharray="3,2" vector-effect="non-scaling-stroke" data-layer="SCORE"/>\n`;

    // Perimeter Bolt Holes
    for (let b = 0; b < bolts; b++) {
      const a = (b * 2 * Math.PI) / bolts - Math.PI / 2;
      const bx = cx + rPcd * Math.cos(a);
      const by = cy + rPcd * Math.sin(a);
      dxfPaths.push({ layer: 'CUT', points: this.circlePoints(bx, by, boltDia / 2, 28), closed: true });
      svgBody += `<circle cx="${bx.toFixed(2)}" cy="${by.toFixed(2)}" r="${(boltDia / 2).toFixed(2)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    }

    svgBody += `<text x="${cx}" y="${(cy + rBore + (rPcd - rBore) * 0.52).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">ISO 7005 FLANGE (OD ${od} | PCD ${pcd} | ${bolts}xØ${boltDia})</text>\n`;

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 ${od + 12} ${od + 12}" width="${od}mm" height="${od}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: od,
      heightMm: od,
      partsCount: 1,
      cutPathLengthMm: Math.round(Math.PI * (od + id + bolts * boltDia)),
    };
  }

  /**
   * 9. Ergonomic Press-Fit Ventilated Laptop Stand (2 Sloped A-Frame Legs + 2 Crossbars)
   */
  static generateLaptopErgonomicStand(params: Record<string, any>): EngineOutput {
    const W = Math.max(140, Number(params.width) || 230);
    const D = Math.max(140, Number(params.depth) || 220);
    const rearH = Math.max(70, Number(params.rearHeight) || 125);
    const lipH = Math.max(14, Number(params.frontLipHeight) || 22);
    const t = Math.max(3, Number(params.thickness) || 5);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const slotW = Math.max(1.5, t - kerf);
    const frontBaseH = Math.max(24, rearH * 0.28);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    const legSlot1X = D * 0.24;
    const legSlot2X = D * 0.78;
    const slopeAt = (x: number) => rearH - ((rearH - frontBaseH) * (D - x)) / D;

    // 2 Sloped Side A-Frame Legs with Top Crossbar Slots, Laptop Stopper Lip & Weight-Reduction Triangle Cutout
    for (let l = 0; l < 2; l++) {
      const ox = l * (D + 16);
      const oy = 0;
      const topYAt0 = oy + (rearH - frontBaseH);
      const ySlot1 = oy + rearH - slopeAt(legSlot1X);
      const ySlot2 = oy + rearH - slopeAt(legSlot2X);
      const slotDepth = Math.max(18, rearH * 0.22);

      const legPts: [number, number][] = [
        // Front stopper hook lip
        [ox, topYAt0 - lipH],
        [ox + 16, topYAt0 - lipH],
        [ox + 16, topYAt0],
        // Sloped laptop deck with Slot 1
        [ox + legSlot1X - slotW / 2, ySlot1],
        [ox + legSlot1X - slotW / 2, ySlot1 + slotDepth],
        [ox + legSlot1X + slotW / 2, ySlot1 + slotDepth],
        [ox + legSlot1X + slotW / 2, ySlot1],
        // Sloped deck to Slot 2
        [ox + legSlot2X - slotW / 2, ySlot2],
        [ox + legSlot2X - slotW / 2, ySlot2 + slotDepth * 1.2],
        [ox + legSlot2X + slotW / 2, ySlot2 + slotDepth * 1.2],
        [ox + legSlot2X + slotW / 2, ySlot2],
        // Rear peak and bottom base arch
        [ox + D, oy],
        [ox + D, oy + rearH],
        [ox + D - 35, oy + rearH],
        [ox + D - 45, oy + rearH - 14],
        [ox + 45, oy + rearH - 14],
        [ox + 35, oy + rearH],
        [ox, oy + rearH],
      ];
      addPoly(legPts);

      // Weight-reduction & cooling airflow triangular window inside leg
      const winPts: [number, number][] = [
        [ox + D * 0.34, oy + rearH - 28],
        [ox + D * 0.72, oy + rearH * 0.42],
        [ox + D * 0.72, oy + rearH - 28],
      ];
      addPoly(winPts);
      addLabel(ox + D * 0.55, oy + rearH - 20, `LAPTOP LEG ${l + 1} (${D}x${rearH}mm)`);
    }

    // 2 Interlocking Crossbeam Braces with Ventilation Cutouts & Cable Routing Notch
    const braceStartY = rearH + 18;
    const braceFullW = W + 28;
    const braceH = Math.max(36, rearH * 0.36);
    for (let b = 0; b < 2; b++) {
      const by = braceStartY + b * (braceH + 14);
      const slotDepth = braceH * 0.5;
      const leftSlotX = 14 + t / 2;
      const rightSlotX = braceFullW - 14 - t / 2;

      const bracePts: [number, number][] = [
        [0, by],
        [braceFullW, by],
        [braceFullW, by + braceH],
        [rightSlotX + slotW / 2, by + braceH],
        [rightSlotX + slotW / 2, by + braceH - slotDepth],
        [rightSlotX - slotW / 2, by + braceH - slotDepth],
        [rightSlotX - slotW / 2, by + braceH],
        [leftSlotX + slotW / 2, by + braceH],
        [leftSlotX + slotW / 2, by + braceH - slotDepth],
        [leftSlotX - slotW / 2, by + braceH - slotDepth],
        [leftSlotX - slotW / 2, by + braceH],
        [0, by + braceH],
      ];
      addPoly(bracePts);
      addLabel(braceFullW / 2, by + braceH * 0.35, b === 0 ? `FRONT CROSSBAR (${braceFullW}x${braceH.toFixed(0)}mm)` : `REAR CROSSBAR (${braceFullW}x${braceH.toFixed(0)}mm)`);
    }

    const totalW = Math.max(D * 2 + 16, braceFullW);
    const totalH = braceStartY + (braceH + 14) * 2;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 4,
      cutPathLengthMm: Math.round((D + rearH) * 6 + (braceFullW + braceH) * 4),
    };
  }

  /**
   * 10. Structural Honeycomb / Auxetic Re-Entrant Metamaterial / Aerospace IsoGrid Panel
   */
  static generateVoronoiCellularPanel(params: Record<string, any>): EngineOutput {
    const topo = String(params.cellTopology || 'Hexagonal');
    const W = Math.max(80, Number(params.width) || 240);
    const H = Math.max(80, Number(params.height) || 180);
    const cellSize = Math.max(14, Number(params.cellSize) || 28);
    const strut = Math.max(2, Number(params.strutWidth) || 4);
    const margin = Math.max(6, Number(params.frameMargin) || 12);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };

    // Outer Reinforced Frame + 4 Corner Mounting Holes
    addPoly(this.rectPoints(0, 0, W, H));
    const holeOff = margin * 0.5;
    for (const [hx, hy] of [
      [holeOff, holeOff],
      [W - holeOff, holeOff],
      [W - holeOff, H - holeOff],
      [holeOff, H - holeOff],
    ]) {
      const cPts = this.circlePoints(hx, hy, 2.2, 24);
      dxfPaths.push({ layer: 'CUT', points: cPts, closed: true });
      svgBody += `<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="2.2" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    }

    const innerX0 = margin;
    const innerY0 = margin;
    const innerX1 = W - margin;
    const innerY1 = H - margin;
    let cellsCount = 0;

    if (topo.includes('Auxetic')) {
      // Re-Entrant Auxetic Bowtie Lattice (Negative Poisson's Ratio Metamaterial)
      const pitchX = cellSize * 1.35;
      const pitchY = cellSize * 0.95;
      const cols = Math.max(2, Math.floor((innerX1 - innerX0) / pitchX));
      const rows = Math.max(2, Math.floor((innerY1 - innerY0) / pitchY));
      const actualW = cols * pitchX;
      const actualH = rows * pitchY;
      const startX = (W - actualW) / 2;
      const startY = (H - actualH) / 2;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = startX + (c + 0.5) * pitchX;
          const cy = startY + (r + 0.5) * pitchY;
          const hw = (pitchX - strut) * 0.46;
          const hh = (pitchY - strut) * 0.44;
          const waist = hw * 0.48;
          const bowPts: [number, number][] = [
            [cx - hw, cy - hh],
            [cx, cy - hh * 0.42],
            [cx + hw, cy - hh],
            [cx + waist, cy],
            [cx + hw, cy + hh],
            [cx, cy + hh * 0.42],
            [cx - hw, cy + hh],
            [cx - waist, cy],
          ];
          addPoly(bowPts);
          cellsCount++;
        }
      }
    } else if (topo.includes('IsoGrid')) {
      // Aerospace Triangular Truss IsoGrid
      const pitchX = cellSize;
      const pitchY = cellSize * 0.866;
      const cols = Math.max(2, Math.floor((innerX1 - innerX0) / pitchX));
      const rows = Math.max(2, Math.floor((innerY1 - innerY0) / pitchY));
      const startX = (W - cols * pitchX) / 2;
      const startY = (H - rows * pitchY) / 2;
      const inset = strut * 0.55;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x0 = startX + c * pitchX;
          const y0 = startY + r * pitchY;
          // Upward triangle cell
          const upTri: [number, number][] = [
            [x0 + inset * 1.4, y0 + pitchY - inset],
            [x0 + pitchX - inset * 1.4, y0 + pitchY - inset],
            [x0 + pitchX * 0.5, y0 + inset * 1.3],
          ];
          addPoly(upTri);
          cellsCount++;
          // Downward triangle cell if within bounds
          if (c < cols - 1) {
            const dnTri: [number, number][] = [
              [x0 + pitchX * 0.5 + inset * 1.2, y0 + inset],
              [x0 + pitchX * 1.5 - inset * 1.2, y0 + inset],
              [x0 + pitchX, y0 + pitchY - inset * 1.3],
            ];
            addPoly(dnTri);
            cellsCount++;
          }
        }
      }
    } else {
      // Standard Hexagonal Structural Honeycomb Core
      const R = cellSize * 0.5;
      const innerR = Math.max(3, R - strut * 0.55);
      const dx = R * 1.5;
      const dy = R * Math.sqrt(3);
      for (let col = 0; ; col++) {
        const cx = innerX0 + R + col * dx;
        if (cx + innerR > innerX1) break;
        const yShift = (col % 2) * (dy * 0.5);
        for (let row = 0; ; row++) {
          const cy = innerY0 + R + yShift + row * dy;
          if (cy + innerR > innerY1) break;
          if (cy - innerR < innerY0) continue;
          const hexPts: [number, number][] = [];
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3;
            hexPts.push([cx + innerR * Math.cos(a), cy + innerR * Math.sin(a)]);
          }
          addPoly(hexPts);
          cellsCount++;
        }
      }
    }

    svgBody += `<text x="${(W / 2).toFixed(1)}" y="${(H - margin * 0.35).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">METAMATERIAL PANEL (${W}x${H}mm | ${cellsCount} Cells | Strut ${strut}mm)</text>\n`;

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${W + 16} ${H + 16}" width="${W}mm" height="${H}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: W,
      heightMm: H,
      partsCount: 1,
      cutPathLengthMm: Math.round((W + H) * 2 + cellsCount * cellSize * 2.8),
    };
  }

  /**
   * 11. 3D Interlocking Parametric Waffle Structural Grid (X-Ribs + Y-Ribs with Sinusoidal Canopy Profile)
   */
  static generateParametricWaffleGrid(params: Record<string, any>): EngineOutput {
    const spanX = Math.max(80, Number(params.spanX) || 200);
    const spanY = Math.max(80, Number(params.spanY) || 160);
    const baseH = Math.max(30, Number(params.baseHeight) || 50);
    const waveAmp = Math.max(0, Number(params.waveAmplitude) || 14);
    const nx = Math.max(2, Math.min(10, Math.round(Number(params.ribsXCount) || 4)));
    const ny = Math.max(2, Math.min(10, Math.round(Number(params.ribsYCount) || 4)));
    const t = Math.max(1.5, Number(params.thickness) || 3);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const slotW = Math.max(1.2, t - kerf);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // Parametric surface height field z(u, v) where u, v in [0, 1]
    const surfaceHeightAt = (u: number, v: number): number => {
      return baseH + waveAmp * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
    };

    const maxRibH = baseH + waveAmp;
    let curY = 0;

    // 1. Generate X-Ribs (length = spanX, top notches at Y-Rib intersections)
    for (let ix = 0; ix < nx; ix++) {
      const vNorm = (ix + 1) / (nx + 1);
      const pts: [number, number][] = [];
      const topYBase = curY + maxRibH;

      // Build top contour from x = 0 to spanX with top-down half-slots at each Y-Rib position
      let prevX = 0;
      const sampleTopSegment = (xStart: number, xEnd: number, steps = 8) => {
        for (let s = 0; s <= steps; s++) {
          const x = s === 0 ? xStart : s === steps ? xEnd : xStart + ((xEnd - xStart) * s) / steps;
          const h = surfaceHeightAt(x / spanX, vNorm);
          pts.push([x, topYBase - h]);
        }
      };

      for (let iy = 0; iy < ny; iy++) {
        const uNorm = (iy + 1) / (ny + 1);
        const slotCenterX = uNorm * spanX;
        const slotLeftX = slotCenterX - slotW / 2;
        const slotRightX = slotCenterX + slotW / 2;
        const hAtSlot = surfaceHeightAt(uNorm, vNorm);
        const slotMidY = topYBase - hAtSlot * 0.5;

        sampleTopSegment(prevX, slotLeftX, 5);
        pts.push([slotLeftX, slotMidY]);
        pts.push([slotRightX, slotMidY]);
        prevX = slotRightX;
      }
      sampleTopSegment(prevX, spanX, 5);

      pts.push([spanX, topYBase]);
      pts.push([0, topYBase]);
      addPoly(pts);
      addLabel(spanX / 2, topYBase - 6, `WAFFLE X-RIB X${ix + 1} (${spanX}mm | Slots: ${ny})`);
      curY += maxRibH + 10;
    }

    // 2. Generate Y-Ribs (length = spanY, bottom-up notches at X-Rib intersections)
    for (let iy = 0; iy < ny; iy++) {
      const uNorm = (iy + 1) / (ny + 1);
      const pts: [number, number][] = [];
      const topYBase = curY + maxRibH;

      // Smooth sinusoidal top wave along Y
      const stepsTop = 24;
      for (let s = 0; s <= stepsTop; s++) {
        const yPos = (spanY * s) / stepsTop;
        const h = surfaceHeightAt(uNorm, yPos / spanY);
        pts.push([yPos, topYBase - h]);
      }

      // Bottom edge from spanY back to 0 with bottom-up half-slots
      pts.push([spanY, topYBase]);
      for (let ix = nx - 1; ix >= 0; ix--) {
        const vNorm = (ix + 1) / (nx + 1);
        const slotCenterY = vNorm * spanY;
        const hAtSlot = surfaceHeightAt(uNorm, vNorm);
        const slotMidY = topYBase - hAtSlot * 0.5;

        pts.push([slotCenterY + slotW / 2, topYBase]);
        pts.push([slotCenterY + slotW / 2, slotMidY]);
        pts.push([slotCenterY - slotW / 2, slotMidY]);
        pts.push([slotCenterY - slotW / 2, topYBase]);
      }
      pts.push([0, topYBase]);
      addPoly(pts);
      addLabel(spanY / 2, topYBase - baseH * 0.72, `WAFFLE Y-RIB Y${iy + 1} (${spanY}mm | Slots: ${nx})`);
      curY += maxRibH + 10;
    }

    const totalW = Math.max(spanX, spanY) + 12;
    const totalH = curY;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: nx + ny,
      cutPathLengthMm: Math.round(nx * (spanX * 2.3 + maxRibH * 2) + ny * (spanY * 2.3 + maxRibH * 2)),
    };
  }
}


interface TracedContourLoop {
  points: [number, number][];
  areaMm2: number;
  absAreaMm2: number;
  perimeterMm: number;
}

type DXFPath = { layer: string; points: [number, number][]; closed?: boolean };

export class ImageToVectorEngine {
  private static perpDistance(
    pt: [number, number],
    lineStart: [number, number],
    lineEnd: [number, number]
  ): number {
    const dx = lineEnd[0] - lineStart[0];
    const dy = lineEnd[1] - lineStart[1];
    const magSq = dx * dx + dy * dy;
    if (magSq < 1e-10) {
      return Math.hypot(pt[0] - lineStart[0], pt[1] - lineStart[1]);
    }
    const u = ((pt[0] - lineStart[0]) * dx + (pt[1] - lineStart[1]) * dy) / magSq;
    const clampedU = Math.max(0, Math.min(1, u));
    const projX = lineStart[0] + clampedU * dx;
    const projY = lineStart[1] + clampedU * dy;
    return Math.hypot(pt[0] - projX, pt[1] - projY);
  }

  private static simplifyOpenRDP(
    pts: [number, number][],
    eps: number
  ): [number, number][] {
    if (pts.length <= 2 || eps <= 0) return pts;
    let maxDist = 0;
    let maxIdx = 0;
    const first = pts[0];
    const last = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = this.perpDistance(pts[i], first, last);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > eps) {
      const left = this.simplifyOpenRDP(pts.slice(0, maxIdx + 1), eps);
      const right = this.simplifyOpenRDP(pts.slice(maxIdx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [first, last];
  }

  private static simplifyClosedContour(
    pts: [number, number][],
    eps: number
  ): [number, number][] {
    if (pts.length <= 4 || eps <= 0) return pts;
    let farthestIdx = 1;
    let maxDistSq = -1;
    const p0 = pts[0];
    for (let i = 1; i < pts.length; i++) {
      const dSq = (pts[i][0] - p0[0]) ** 2 + (pts[i][1] - p0[1]) ** 2;
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        farthestIdx = i;
      }
    }
    const half1 = pts.slice(0, farthestIdx + 1);
    const half2 = pts.slice(farthestIdx).concat([pts[0]]);
    const s1 = this.simplifyOpenRDP(half1, eps);
    const s2 = this.simplifyOpenRDP(half2, eps);
    const merged = s1.slice(0, -1).concat(s2.slice(0, -1));
    return merged.length >= 3 ? merged : pts.slice(0, 3);
  }

  private static smoothClosedChaikin(
    pts: [number, number][],
    passes: number,
    cornerThresholdDeg = 85
  ): [number, number][] {
    if (passes <= 0 || pts.length < 3) return pts;
    let current = pts;
    const iterations = Math.min(3, Math.round(passes));
    const ratio = passes < 1 ? 0.15 : 0.24;
    const cosCornerLimit = Math.cos(((180 - cornerThresholdDeg) * Math.PI) / 180);

    for (let it = 0; it < iterations; it++) {
      if (current.length > 900) break;
      const next: [number, number][] = [];
      const n = current.length;
      for (let i = 0; i < n; i++) {
        const pPrev = current[(i - 1 + n) % n];
        const p0 = current[i];
        const p1 = current[(i + 1) % n];
        const pNext = current[(i + 2) % n];

        const v1x = p0[0] - pPrev[0];
        const v1y = p0[1] - pPrev[1];
        const v2x = p1[0] - p0[0];
        const v2y = p1[1] - p0[1];
        const v3x = pNext[0] - p1[0];
        const v3y = pNext[1] - p1[1];

        const l1 = Math.hypot(v1x, v1y);
        const l2 = Math.hypot(v2x, v2y);
        const l3 = Math.hypot(v3x, v3y);

        const isP0Corner =
          l1 > 1e-4 && l2 > 1e-4 && (v1x * v2x + v1y * v2y) / (l1 * l2) < cosCornerLimit;
        const isP1Corner =
          l2 > 1e-4 && l3 > 1e-4 && (v2x * v3x + v2y * v3y) / (l2 * l3) < cosCornerLimit;

        if (isP0Corner) {
          next.push([p0[0], p0[1]]);
        } else {
          next.push([
            p0[0] * (1 - ratio) + p1[0] * ratio,
            p0[1] * (1 - ratio) + p1[1] * ratio,
          ]);
        }

        if (!isP1Corner) {
          next.push([
            p0[0] * ratio + p1[0] * (1 - ratio),
            p0[1] * ratio + p1[1] * (1 - ratio),
          ]);
        }
      }
      current = next;
    }
    return current;
  }

  private static isPointInPolygon(pt: [number, number], poly: [number, number][]): boolean {
    let inside = false;
    const x = pt[0];
    const y = pt[1];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      const intersect =
        yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  private static classifyLoopsTopology(
    loops: TracedContourLoop[]
  ): { outerLoops: TracedContourLoop[]; innerLoops: TracedContourLoop[] } {
    if (loops.length <= 1) {
      return { outerLoops: loops, innerLoops: [] };
    }
    const outerLoops: TracedContourLoop[] = [];
    const innerLoops: TracedContourLoop[] = [];

    for (let i = 0; i < loops.length; i++) {
      const candidate = loops[i];
      const testPt = candidate.points[0];
      let containmentCount = 0;
      for (let j = 0; j < loops.length; j++) {
        if (i === j) continue;
        if (loops[j].absAreaMm2 <= candidate.absAreaMm2 * 1.02) continue;
        if (this.isPointInPolygon(testPt, loops[j].points)) {
          containmentCount++;
        }
      }
      if (containmentCount === 0) {
        outerLoops.push(candidate);
      } else {
        innerLoops.push(candidate);
      }
    }
    return {
      outerLoops: outerLoops.length > 0 ? outerLoops : [loops[0]],
      innerLoops: outerLoops.length > 0 ? innerLoops : loops.slice(1),
    };
  }

  private static traceMarchingSquares(
    field: number[],
    gridW: number,
    gridH: number,
    isoLevel: number,
    widthMm: number,
    heightMm: number,
    smoothing: number,
    cornerSharpness = 85
  ): TracedContourLoop[] {
    const padW = gridW + 2;
    const padH = gridH + 2;
    const samplePadded = (px: number, py: number): number => {
      if (px <= 0 || py <= 0 || px > gridW || py > gridH) return 0;
      return field[(py - 1) * gridW + (px - 1)];
    };

    const interp = (vA: number, vB: number): number => {
      const denom = vB - vA;
      if (Math.abs(denom) < 1e-6) return 0.5;
      return Math.max(0.02, Math.min(0.98, (isoLevel - vA) / denom));
    };

    interface DirectedEdgeSeg {
      startKey: string;
      endKey: string;
      startPt: [number, number];
      endPt: [number, number];
      used: boolean;
    }

    const segments: DirectedEdgeSeg[] = [];
    const outgoingMap = new Map<string, DirectedEdgeSeg[]>();

    const addSeg = (
      startKey: string,
      startPt: [number, number],
      endKey: string,
      endPt: [number, number]
    ) => {
      const seg: DirectedEdgeSeg = { startKey, endKey, startPt, endPt, used: false };
      segments.push(seg);
      const list = outgoingMap.get(startKey);
      if (list) list.push(seg);
      else outgoingMap.set(startKey, [seg]);
    };

    for (let py = 0; py < padH - 1; py++) {
      for (let px = 0; px < padW - 1; px++) {
        const v0 = samplePadded(px, py);
        const v1 = samplePadded(px + 1, py);
        const v2 = samplePadded(px + 1, py + 1);
        const v3 = samplePadded(px, py + 1);

        const mask =
          (v0 >= isoLevel ? 1 : 0) |
          (v1 >= isoLevel ? 2 : 0) |
          (v2 >= isoLevel ? 4 : 0) |
          (v3 >= isoLevel ? 8 : 0);

        if (mask === 0 || mask === 15) continue;

        const kTop = `H:${px}:${py}`;
        const kRight = `V:${px + 1}:${py}`;
        const kBottom = `H:${px}:${py + 1}`;
        const kLeft = `V:${px}:${py}`;

        const pTop = (): [number, number] => [px + interp(v0, v1), py];
        const pRight = (): [number, number] => [px + 1, py + interp(v1, v2)];
        const pBottom = (): [number, number] => [px + interp(v3, v2), py + 1];
        const pLeft = (): [number, number] => [px, py + interp(v0, v3)];

        switch (mask) {
          case 1:
            addSeg(kLeft, pLeft(), kTop, pTop());
            break;
          case 2:
            addSeg(kTop, pTop(), kRight, pRight());
            break;
          case 3:
            addSeg(kLeft, pLeft(), kRight, pRight());
            break;
          case 4:
            addSeg(kRight, pRight(), kBottom, pBottom());
            break;
          case 5: {
            const center = 0.25 * (v0 + v1 + v2 + v3);
            if (center >= isoLevel) {
              addSeg(kLeft, pLeft(), kBottom, pBottom());
              addSeg(kRight, pRight(), kTop, pTop());
            } else {
              addSeg(kLeft, pLeft(), kTop, pTop());
              addSeg(kRight, pRight(), kBottom, pBottom());
            }
            break;
          }
          case 6:
            addSeg(kTop, pTop(), kBottom, pBottom());
            break;
          case 7:
            addSeg(kLeft, pLeft(), kBottom, pBottom());
            break;
          case 8:
            addSeg(kBottom, pBottom(), kLeft, pLeft());
            break;
          case 9:
            addSeg(kBottom, pBottom(), kTop, pTop());
            break;
          case 10: {
            const center = 0.25 * (v0 + v1 + v2 + v3);
            if (center >= isoLevel) {
              addSeg(kTop, pTop(), kLeft, pLeft());
              addSeg(kBottom, pBottom(), kRight, pRight());
            } else {
              addSeg(kTop, pTop(), kRight, pRight());
              addSeg(kBottom, pBottom(), kLeft, pLeft());
            }
            break;
          }
          case 11:
            addSeg(kBottom, pBottom(), kRight, pRight());
            break;
          case 12:
            addSeg(kRight, pRight(), kLeft, pLeft());
            break;
          case 13:
            addSeg(kRight, pRight(), kTop, pTop());
            break;
          case 14:
            addSeg(kTop, pTop(), kLeft, pLeft());
            break;
        }
      }
    }

    const cellSizeMm = Math.max(widthMm / gridW, heightMm / gridH);
    const rdpEpsMm = Math.max(0.12, cellSizeMm * (0.28 + smoothing * 0.16));
    const minPerimeterMm = Math.max(1.8, cellSizeMm * 2.4);
    const minAreaMm2 = Math.max(0.25, cellSizeMm * cellSizeMm * 0.75);

    const toMm = (pt: [number, number]): [number, number] => {
      const xMm = ((pt[0] - 1) / gridW - 0.5) * widthMm;
      const yMm = ((pt[1] - 1) / gridH - 0.5) * heightMm;
      return [Number(xMm.toFixed(2)), Number(yMm.toFixed(2))];
    };

    const loops: TracedContourLoop[] = [];

    for (const seg of segments) {
      if (seg.used) continue;
      seg.used = true;
      const rawGridPts: [number, number][] = [seg.startPt, seg.endPt];
      let currKey = seg.endKey;
      const originKey = seg.startKey;

      let safety = 0;
      while (currKey !== originKey && safety < 20000) {
        safety++;
        const candidates = outgoingMap.get(currKey);
        if (!candidates) break;
        const nextSeg = candidates.find((c) => !c.used);
        if (!nextSeg) break;
        nextSeg.used = true;
        rawGridPts.push(nextSeg.endPt);
        currKey = nextSeg.endKey;
      }

      if (rawGridPts.length < 4) continue;
      let mmPts = rawGridPts.map(toMm);
      if (
        mmPts.length > 2 &&
        Math.hypot(
          mmPts[0][0] - mmPts[mmPts.length - 1][0],
          mmPts[0][1] - mmPts[mmPts.length - 1][1]
        ) < 0.05
      ) {
        mmPts.pop();
      }
      if (mmPts.length < 3) continue;

      let signedArea2 = 0;
      let perim = 0;
      for (let i = 0; i < mmPts.length; i++) {
        const pA = mmPts[i];
        const pB = mmPts[(i + 1) % mmPts.length];
        signedArea2 += pA[0] * pB[1] - pB[0] * pA[1];
        perim += Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
      }
      const areaMm2 = signedArea2 * 0.5;
      const absAreaMm2 = Math.abs(areaMm2);

      if (perim < minPerimeterMm || absAreaMm2 < minAreaMm2) continue;

      mmPts = this.simplifyClosedContour(mmPts, rdpEpsMm);
      if (smoothing > 0) {
        mmPts = this.smoothClosedChaikin(mmPts, smoothing, cornerSharpness);
      }
      const roundedPts: [number, number][] = mmPts.map((p) => [
        Number(p[0].toFixed(2)),
        Number(p[1].toFixed(2)),
      ]);
      loops.push({
        points: roundedPts,
        areaMm2,
        absAreaMm2,
        perimeterMm: perim,
      });
    }

    loops.sort((a, b) => b.absAreaMm2 - a.absAreaMm2);
    return loops;
  }

  static analyzeImageVisionProfile(
    luma: number[],
    alpha: number[] | undefined,
    gridW: number,
    gridH: number
  ): {
    visionProfile: 'transparent-cutout' | 'dark-bg-logo' | 'line-art-sketch' | 'shaded-photo' | 'high-contrast-logo';
    visionProfileLabel: string;
    isDarkBackground: boolean;
    borderMeanLuma: number;
    centerMeanLuma: number;
    otsuThreshold: number;
    recommendedMode: string;
  } {
    const n = gridW * gridH;
    let borderSum = 0;
    let borderCount = 0;
    let centerSum = 0;
    let centerCount = 0;
    let transparentCount = 0;
    let highGradCount = 0;
    let midToneCount = 0;

    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const idx = y * gridW + x;
        const a = alpha ? alpha[idx] : 255;
        const lum = luma[idx] ?? 255;
        if (a < 60) {
          transparentCount++;
          continue;
        }
        if (lum > 65 && lum < 190) midToneCount++;

        const isBorder = x <= 1 || x >= gridW - 2 || y <= 1 || y >= gridH - 2;
        if (isBorder) {
          borderSum += lum;
          borderCount++;
        } else if (
          x >= gridW * 0.2 &&
          x <= gridW * 0.8 &&
          y >= gridH * 0.2 &&
          y <= gridH * 0.8
        ) {
          centerSum += lum;
          centerCount++;
        }

        if (x > 0 && x < gridW - 1 && y > 0 && y < gridH - 1) {
          const gx = Math.abs(luma[idx + 1] - luma[idx - 1]);
          const gy = Math.abs(luma[idx + gridW] - luma[idx - gridW]);
          if (gx + gy > 65) highGradCount++;
        }
      }
    }

    const borderMeanLuma = borderCount > 0 ? Math.round(borderSum / borderCount) : 240;
    const centerMeanLuma = centerCount > 0 ? Math.round(centerSum / centerCount) : 128;
    const transparentRatio = transparentCount / Math.max(1, n);
    const midToneRatio = midToneCount / Math.max(1, n - transparentCount);
    const edgeRatio = highGradCount / Math.max(1, n);
    const isDarkBackground =
      transparentRatio < 0.25 &&
      borderMeanLuma < 105 &&
      centerMeanLuma > borderMeanLuma + 12;

    const otsuThreshold = this.computeOtsuThreshold(luma, alpha);

    if (transparentRatio >= 0.22) {
      return {
        visionProfile: 'transparent-cutout',
        visionProfileLabel: 'صورة مفرغة بشفافية (PNG Alpha Cutout)',
        isDarkBackground: false,
        borderMeanLuma,
        centerMeanLuma,
        otsuThreshold,
        recommendedMode: 'Black & White (Potrace)',
      };
    }
    if (isDarkBackground) {
      return {
        visionProfile: 'dark-bg-logo',
        visionProfileLabel: 'شعار فاتح على خلفية داكنة (عكس قطبية تلقائي)',
        isDarkBackground: true,
        borderMeanLuma,
        centerMeanLuma,
        otsuThreshold,
        recommendedMode: 'Black & White (Potrace)',
      };
    }
    if (edgeRatio > 0.14 && midToneRatio < 0.28) {
      return {
        visionProfile: 'line-art-sketch',
        visionProfileLabel: 'رسم خطي / مخطط عالي الحواف (Line Art)',
        isDarkBackground: false,
        borderMeanLuma,
        centerMeanLuma,
        otsuThreshold,
        recommendedMode: 'Black & White (Potrace)',
      };
    }
    if (midToneRatio > 0.42) {
      return {
        visionProfile: 'shaded-photo',
        visionProfileLabel: 'صورة ضوئية متدرجة الظلال (Adaptive Photo)',
        isDarkBackground: false,
        borderMeanLuma,
        centerMeanLuma,
        otsuThreshold,
        recommendedMode: 'Multi-Layer 3D Colors',
      };
    }
    return {
      visionProfile: 'high-contrast-logo',
      visionProfileLabel: 'شعار هندسي عالي التباين (High-Contrast Vector)',
      isDarkBackground: false,
      borderMeanLuma,
      centerMeanLuma,
      otsuThreshold,
      recommendedMode: 'Black & White (Potrace)',
    };
  }

  private static applyAdaptiveLocalAndBilateralFilter(
    field: number[],
    gridW: number,
    gridH: number,
    adaptiveBlend = 0.28
  ): number[] {
    const n = gridW * gridH;
    // 1. Integral Image (Summed-Area Table) for lighting/shadow normalization
    const integral = new Float64Array((gridW + 1) * (gridH + 1));
    const stride = gridW + 1;
    for (let y = 1; y <= gridH; y++) {
      let rowSum = 0;
      for (let x = 1; x <= gridW; x++) {
        rowSum += field[(y - 1) * gridW + (x - 1)];
        integral[y * stride + x] = integral[(y - 1) * stride + x] + rowSum;
      }
    }

    const winRadius = Math.max(6, Math.round(Math.min(gridW, gridH) / 9));
    const localNorm = new Array<number>(n);
    for (let y = 0; y < gridH; y++) {
      const y0 = Math.max(0, y - winRadius);
      const y1 = Math.min(gridH, y + winRadius + 1);
      for (let x = 0; x < gridW; x++) {
        const x0 = Math.max(0, x - winRadius);
        const x1 = Math.min(gridW, x + winRadius + 1);
        const count = (x1 - x0) * (y1 - y0);
        const sum =
          integral[y1 * stride + x1] -
          integral[y0 * stride + x1] -
          integral[y1 * stride + x0] +
          integral[y0 * stride + x0];
        const localMean = sum / Math.max(1, count);
        const orig = field[y * gridW + x];
        // Boost foreground pixels that stand out above their local neighborhood mean
        const localBoost = Math.max(0, Math.min(255, 128 + (orig - localMean) * 1.45));
        localNorm[y * gridW + x] = Math.round(
          orig * (1 - adaptiveBlend) + localBoost * adaptiveBlend
        );
      }
    }

    // 2. Edge-Preserving 3x3 Bilateral Filter to remove JPEG noise while keeping sharp edges
    const denoised = localNorm.slice();
    const sigmaRangeSq2 = 2 * 32 * 32;
    for (let y = 1; y < gridH - 1; y++) {
      for (let x = 1; x < gridW - 1; x++) {
        const centerIdx = y * gridW + x;
        const centerVal = localNorm[centerIdx];
        let wSum = 0;
        let valSum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nVal = localNorm[(y + dy) * gridW + (x + dx)];
            const diff = nVal - centerVal;
            const spatialW = dx === 0 && dy === 0 ? 1.0 : dx === 0 || dy === 0 ? 0.65 : 0.45;
            const rangeW = Math.exp(-(diff * diff) / sigmaRangeSq2);
            const w = spatialW * rangeW;
            wSum += w;
            valSum += nVal * w;
          }
        }
        denoised[centerIdx] = Math.round(valSum / Math.max(1e-6, wSum));
      }
    }
    return denoised;
  }

  private static buildEffectiveField(
    luma: number[],
    alpha: number[] | undefined,
    invert: boolean,
    preferAlphaSilhouette: boolean,
    gridW = 0,
    gridH = 0
  ): { field: number[]; minVal: number; maxVal: number } {
    const n = luma.length;
    const field = new Array<number>(n);

    let hasAlphaVariation = false;
    let minAlpha = 255;
    let maxAlpha = 0;
    if (Array.isArray(alpha) && alpha.length === n) {
      for (let i = 0; i < n; i++) {
        const a = alpha[i];
        if (a < minAlpha) minAlpha = a;
        if (a > maxAlpha) maxAlpha = a;
      }
      hasAlphaVariation = maxAlpha - minAlpha > 45 && minAlpha < 180;
    }

    let minOpaqueLuma = 255;
    let maxOpaqueLuma = 0;
    for (let i = 0; i < n; i++) {
      const a = alpha ? alpha[i] : 255;
      if (a > 40) {
        const l = luma[i];
        if (l < minOpaqueLuma) minOpaqueLuma = l;
        if (l > maxOpaqueLuma) maxOpaqueLuma = l;
      }
    }
    const opaqueLumaSpan = maxOpaqueLuma - minOpaqueLuma;
    const useAlphaPrimary =
      hasAlphaVariation && (preferAlphaSilhouette || opaqueLumaSpan < 25);

    const autoPolar =
      gridW > 4 && gridH > 4
        ? this.analyzeImageVisionProfile(luma, alpha, gridW, gridH).isDarkBackground
        : false;
    const effectiveInvert = autoPolar ? !invert : invert;

    let minVal = 255;
    let maxVal = 0;

    for (let i = 0; i < n; i++) {
      const a = alpha ? alpha[i] : 255;
      let val: number;
      if (useAlphaPrimary) {
        val = a;
      } else {
        const darkness = 255 - luma[i];
        val = hasAlphaVariation ? Math.round(darkness * (a / 255)) : darkness;
      }
      if (effectiveInvert) {
        val = 255 - val;
      }
      field[i] = val;
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
    }

    return { field, minVal, maxVal };
  }

  static computeOtsuThreshold(luma: number[], alpha?: number[]): number {
    const hist = new Array<number>(256).fill(0);
    let total = 0;
    for (let i = 0; i < luma.length; i++) {
      if (alpha && alpha[i] < 32) continue;
      const v = Math.max(0, Math.min(255, Math.round(luma[i])));
      hist[v]++;
      total++;
    }
    if (total < 16) return 128;

    let sumAll = 0;
    for (let t = 0; t < 256; t++) sumAll += t * hist[t];

    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let threshold = 128;

    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sumAll - sumB) / wF;
      const betweenVar = wB * wF * (mB - mF) * (mB - mF);
      if (betweenVar > maxVar) {
        maxVar = betweenVar;
        threshold = t;
      }
    }
    return Math.max(24, Math.min(232, Math.round(threshold)));
  }

  static sampleImageFileToTracerPayload(
    file: File,
    maxGrid = 220
  ): Promise<Record<string, any>> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) {
          reject(new Error('Empty image data URL'));
          return;
        }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onerror = () => reject(new Error('Failed to decode image'));
        img.onload = () => {
          const naturalW = img.naturalWidth || img.width || 200;
          const naturalH = img.naturalHeight || img.height || 200;
          const aspectRatio = naturalW / Math.max(1, naturalH);
          const gridW =
            aspectRatio >= 1
              ? maxGrid
              : Math.max(24, Math.min(maxGrid, Math.round(maxGrid * aspectRatio)));
          const gridH =
            aspectRatio >= 1
              ? Math.max(24, Math.min(maxGrid, Math.round(maxGrid / aspectRatio)))
              : maxGrid;

          const canvas = document.createElement('canvas');
          canvas.width = gridW;
          canvas.height = gridH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({
              name: file.name,
              dataUrl,
              naturalW,
              naturalH,
              aspectRatio,
              updatedAt: Date.now(),
            });
            return;
          }

          ctx.clearRect(0, 0, gridW, gridH);
          ctx.drawImage(img, 0, 0, gridW, gridH);
          const rgba = ctx.getImageData(0, 0, gridW, gridH).data;
          const totalPixels = gridW * gridH;
          const luma = new Array<number>(totalPixels);
          const alpha = new Array<number>(totalPixels);

          for (let i = 0; i < totalPixels; i++) {
            const idx = i * 4;
            const r = rgba[idx];
            const g = rgba[idx + 1];
            const b = rgba[idx + 2];
            const a = rgba[idx + 3];
            alpha[i] = a;
            const aNorm = a / 255;
            const rBlended = r * aNorm + 255 * (1 - aNorm);
            const gBlended = g * aNorm + 255 * (1 - aNorm);
            const bBlended = b * aNorm + 255 * (1 - aNorm);
            luma[i] = Math.round(0.299 * rBlended + 0.587 * gBlended + 0.114 * bBlended);
          }

          const visionAnalysis = this.analyzeImageVisionProfile(luma, alpha, gridW, gridH);

          let previewUrl = dataUrl;
          try {
            previewUrl = canvas.toDataURL('image/png');
          } catch {
            // Keep original dataUrl
          }

          resolve({
            name: file.name,
            dataUrl: previewUrl,
            naturalW,
            naturalH,
            aspectRatio,
            gridW,
            gridH,
            luma,
            alpha,
            otsuThreshold: visionAnalysis.otsuThreshold,
            visionProfile: visionAnalysis.visionProfile,
            visionProfileLabel: visionAnalysis.visionProfileLabel,
            isDarkBackground: visionAnalysis.isDarkBackground,
            recommendedMode: visionAnalysis.recommendedMode,
            updatedAt: Date.now(),
          });
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  private static applyContrastAndMorphology(
    baseField: number[],
    gridW: number,
    gridH: number,
    contrast: number,
    morphologyOffset: number
  ): { field: number[]; minVal: number; maxVal: number } {
    const n = gridW * gridH;
    let current = baseField.slice();

    if (Math.abs(contrast) > 0.5) {
      const c = Math.max(-90, Math.min(140, contrast * 1.35));
      const factor = (259 * (c + 255)) / (255 * (259 - c));
      for (let i = 0; i < n; i++) {
        current[i] = Math.max(0, Math.min(255, Math.round(factor * (current[i] - 128) + 128)));
      }
    }

    const steps = Math.min(2, Math.abs(Math.round(morphologyOffset)));
    if (steps > 0) {
      const isDilate = morphologyOffset > 0;
      for (let s = 0; s < steps; s++) {
        const next = current.slice();
        for (let y = 1; y < gridH - 1; y++) {
          for (let x = 1; x < gridW - 1; x++) {
            const idx = y * gridW + x;
            let best = current[idx];
            const n1 = current[idx - 1];
            const n2 = current[idx + 1];
            const n3 = current[idx - gridW];
            const n4 = current[idx + gridW];
            if (isDilate) {
              best = Math.max(best, n1, n2, n3, n4);
            } else {
              best = Math.min(best, n1, n2, n3, n4);
            }
            next[idx] = best;
          }
        }
        current = next;
      }
    }

    let minVal = 255;
    let maxVal = 0;
    for (let i = 0; i < n; i++) {
      if (current[i] < minVal) minVal = current[i];
      if (current[i] > maxVal) maxVal = current[i];
    }
    return { field: current, minVal, maxVal };
  }

  private static applyStencilBridges(
    field: number[],
    gridW: number,
    gridH: number
  ): number[] {
    const bridged = field.slice();
    const bridgeHalfWidthPx = Math.max(1, Math.round(Math.min(gridW, gridH) * 0.014));
    const numVerticalBridges = 2;
    for (let b = 1; b <= numVerticalBridges; b++) {
      const bx = Math.round((gridW * b) / (numVerticalBridges + 1));
      for (let y = 0; y < gridH; y++) {
        for (let dx = -bridgeHalfWidthPx; dx <= bridgeHalfWidthPx; dx++) {
          const x = bx + dx;
          if (x >= 0 && x < gridW) {
            bridged[y * gridW + x] = 0;
          }
        }
      }
    }
    return bridged;
  }

  private static computeSobelEdgeField(
    field: number[],
    gridW: number,
    gridH: number
  ): { field: number[]; minVal: number; maxVal: number } {
    const out = new Array<number>(gridW * gridH).fill(0);
    let minVal = 255;
    let maxVal = 0;
    const sample = (x: number, y: number): number => {
      const cx = Math.max(0, Math.min(gridW - 1, x));
      const cy = Math.max(0, Math.min(gridH - 1, y));
      return field[cy * gridW + cx];
    };
    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const gx =
          -sample(x - 1, y - 1) +
          sample(x + 1, y - 1) -
          2 * sample(x - 1, y) +
          2 * sample(x + 1, y) -
          sample(x - 1, y + 1) +
          sample(x + 1, y + 1);
        const gy =
          -sample(x - 1, y - 1) -
          2 * sample(x, y - 1) -
          sample(x + 1, y - 1) +
          sample(x - 1, y + 1) +
          2 * sample(x, y + 1) +
          sample(x + 1, y + 1);
        const mag = Math.min(255, Math.round(Math.hypot(gx, gy) * 0.45));
        out[y * gridW + x] = mag;
        if (mag < minVal) minVal = mag;
        if (mag > maxVal) maxVal = mag;
      }
    }
    return { field: out, minVal, maxVal };
  }

  private static loopsToCompoundPathD(
    loops: TracedContourLoop[],
    useBezier = true,
    tension = 0.2,
    preserveSharpCorners = true,
    cornerThresholdDeg = 85
  ): string {
    let d = '';
    const cosCornerLimit = Math.cos(((180 - cornerThresholdDeg) * Math.PI) / 180);

    const isSharpVertex = (
      prev: [number, number],
      curr: [number, number],
      next: [number, number]
    ): boolean => {
      const v1x = curr[0] - prev[0];
      const v1y = curr[1] - prev[1];
      const v2x = next[0] - curr[0];
      const v2y = next[1] - curr[1];
      const len1 = Math.hypot(v1x, v1y);
      const len2 = Math.hypot(v2x, v2y);
      if (len1 < 1e-4 || len2 < 1e-4) return false;
      const cosTheta = (v1x * v2x + v1y * v2y) / (len1 * len2);
      return cosTheta < cosCornerLimit;
    };

    for (const loop of loops) {
      const pts = loop.points;
      const n = pts.length;
      if (n < 3) continue;
      if (!useBezier || n < 4) {
        d += `M ${pts[0][0]} ${pts[0][1]}`;
        for (let i = 1; i < n; i++) {
          d += ` L ${pts[i][0]} ${pts[i][1]}`;
        }
        d += ' Z ';
        continue;
      }
      d += `M ${pts[0][0]} ${pts[0][1]}`;
      for (let i = 0; i < n; i++) {
        const p0 = pts[(i - 1 + n) % n];
        const p1 = pts[i];
        const p2 = pts[(i + 1) % n];
        const p3 = pts[(i + 2) % n];

        if (
          preserveSharpCorners &&
          (isSharpVertex(p0, p1, p2) || isSharpVertex(p1, p2, p3))
        ) {
          d += ` L ${p2[0]} ${p2[1]}`;
        } else {
          const cp1x = Number((p1[0] + (p2[0] - p0[0]) * tension).toFixed(2));
          const cp1y = Number((p1[1] + (p2[1] - p0[1]) * tension).toFixed(2));
          const cp2x = Number((p2[0] - (p3[0] - p1[0]) * tension).toFixed(2));
          const cp2y = Number((p2[1] - (p3[1] - p1[1]) * tension).toFixed(2));
          d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2[0]} ${p2[1]}`;
        }
      }
      d += ' Z ';
    }
    return d.trim();
  }

  static traceAlphaSilhouetteLoops(
    alphaField: number[],
    gridW: number,
    gridH: number,
    widthMm: number,
    heightMm: number
  ): [number, number][][] {
    const rawLoops = this.traceMarchingSquares(alphaField, gridW, gridH, 96, widthMm, heightMm, 1.2, 85);
    const { outerLoops } = this.classifyLoopsTopology(rawLoops);
    // Shift from centered [-w/2..w/2] to [0..w] for WaveHalftone coordinate frame
    return outerLoops.map((loop) =>
      loop.points.map((pt) => [
        Number((pt[0] + widthMm * 0.5).toFixed(2)),
        Number((pt[1] + heightMm * 0.5).toFixed(2)),
      ])
    );
  }

  private static applyUnsharpDetailBoost(
    field: number[],
    gridW: number,
    gridH: number,
    amount = 0.65
  ): number[] {
    if (amount <= 0.01) return field;
    const out = new Array<number>(gridW * gridH);
    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const idx = y * gridW + x;
        const c = field[idx];
        const l = field[y * gridW + Math.max(0, x - 1)];
        const r = field[y * gridW + Math.min(gridW - 1, x + 1)];
        const u = field[Math.max(0, y - 1) * gridW + x];
        const d = field[Math.min(gridH - 1, y + 1) * gridW + x];
        const mean = 0.2 * (c + l + r + u + d);
        out[idx] = Math.max(0, Math.min(255, Math.round(c + amount * (c - mean))));
      }
    }
    return out;
  }

  static generateTrace(params: Record<string, any>): EngineOutput {
    const mode = String(params.traceMode || 'Black & White (Potrace)');
    const rawThreshold = Math.max(20, Math.min(240, Number(params.threshold) || 128));
    const contrast = Number.isFinite(Number(params.contrast)) ? Number(params.contrast) : 15;
    const engravePitchMm = Math.max(1.2, Math.min(12, Number(params.engravePitchMm) || 2.8));
    const morphologyOffset = Number.isFinite(Number(params.morphologyOffset))
      ? Number(params.morphologyOffset)
      : 0;
    const cornerSharpness = Math.max(
      45,
      Math.min(135, Number(params.cornerSharpness) || 85)
    );
    const colorCount = Math.max(2, Math.min(8, Number(params.colorCount) || 4));
    const targetWidthMm = Math.max(30, Math.min(600, Number(params.width) || 180));
    const smoothing = Math.max(0, Math.min(3, Number(params.smoothing ?? 1)));
    const turdSize = Math.max(0, Math.min(50, Number(params.turdSize ?? 2)));
    const curveModeStr = String(params.curveMode || 'Smart Potrace Bezier');
    const useBezier = !curveModeStr.includes('Polylines');
    const preserveSharpCorners = curveModeStr.includes('Smart Potrace') || curveModeStr.includes('ذكية');
    const invert =
      params.invert === true || params.invert === 'نعم' || params.invert === 'true';
    const addFrame =
      params.addFrame === undefined
        ? false
        : params.addFrame !== false && params.addFrame !== 'لا' && params.addFrame !== 'false';

    const isAdvancedEngraveMode =
      mode.startsWith('Engrave Cross-Hatch') ||
      mode.startsWith('Halftone Laser Dots') ||
      mode.startsWith('FM Wave Scanlines') ||
      mode.startsWith('Dithered Stipple Engrave');

    const imgFile = params.imageFile;
    const hasPixelGrid =
      imgFile &&
      Array.isArray(imgFile.luma) &&
      Number(imgFile.gridW) > 4 &&
      Number(imgFile.gridH) > 4;

    if (hasPixelGrid) {
      const gridW = Number(imgFile.gridW);
      const gridH = Number(imgFile.gridH);
      const aspect = Math.max(0.2, Math.min(5, Number(imgFile.aspectRatio) || gridW / gridH));
      const widthMm = targetWidthMm;
      const heightMm = Math.max(20, Math.round((widthMm / aspect) * 10) / 10);
      const halfW = Number((widthMm / 2).toFixed(2));
      const halfH = Number((heightMm / 2).toFixed(2));

      const preferSilhouette =
        mode === 'Outline Cut Only' || mode === 'Stencil Laser Cut (Bridges)';
      const rawBase = this.buildEffectiveField(
        imgFile.luma as number[],
        imgFile.alpha as number[] | undefined,
        invert,
        preferSilhouette,
        gridW,
        gridH
      );
      const denoisedField = this.applyAdaptiveLocalAndBilateralFilter(
        rawBase.field,
        gridW,
        gridH,
        mode === 'Multi-Layer 3D Colors' || isAdvancedEngraveMode ? 0.2 : 0.26
      );
      const unsharpedField = isAdvancedEngraveMode
        ? this.applyUnsharpDetailBoost(denoisedField, gridW, gridH, 0.72)
        : denoisedField;
      const enhancedBase = this.applyContrastAndMorphology(
        unsharpedField,
        gridW,
        gridH,
        contrast,
        morphologyOffset
      );
      const activeFieldObj =
        mode === 'Edges / Line Art (Sobel)'
          ? this.computeSobelEdgeField(enhancedBase.field, gridW, gridH)
          : mode === 'Stencil Laser Cut (Bridges)'
          ? {
              ...enhancedBase,
              field: this.applyStencilBridges(enhancedBase.field, gridW, gridH),
            }
          : enhancedBase;

      const { field, minVal, maxVal } = activeFieldObj;

      const cellAreaMm2 = (widthMm / gridW) * (heightMm / gridH);
      const minSpeckleAreaMm2 = turdSize * cellAreaMm2 * 0.65;
      const filterLoopsBySpeckle = (rawLoops: TracedContourLoop[]): TracedContourLoop[] => {
        if (turdSize <= 0 || rawLoops.length <= 1) return rawLoops;
        const filtered = rawLoops.filter((l, idx) => idx === 0 || l.absAreaMm2 >= minSpeckleAreaMm2);
        return filtered.length > 0 ? filtered : rawLoops.slice(0, 1);
      };

      const dxfPaths: DXFPath[] = [];
      let svgElements = '';
      let totalLengthMm = 0;
      let totalContoursCount = 0;

      if (addFrame) {
        const framePad = 4;
        const fw = Number((widthMm + framePad * 2).toFixed(2));
        const fh = Number((heightMm + framePad * 2).toFixed(2));
        const fx = Number((-fw / 2).toFixed(2));
        const fy = Number((-fh / 2).toFixed(2));
        svgElements += `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" rx="4" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
        dxfPaths.push({
          layer: 'CUT',
          points: [
            [fx, fy],
            [fx + fw, fy],
            [fx + fw, fy + fh],
            [fx, fy + fh],
          ],
          closed: true,
        });
        totalLengthMm += (fw + fh) * 2;
        totalContoursCount += 1;
      }

      const resolveIsoFromThreshold = (userThreshold: number): number => {
        const desiredIso = 255 - userThreshold;
        if (maxVal - minVal < 8) return 128;
        if (desiredIso <= minVal + 2 || desiredIso >= maxVal - 2) {
          const norm = (240 - userThreshold) / 220;
          return minVal + Math.max(0.08, Math.min(0.92, norm)) * (maxVal - minVal);
        }
        return desiredIso;
      };

      // Sub-pixel bilinear darkness sampler in centered mm coordinates [-halfW..halfW, -halfH..halfH]
      const sampleNormalizedDarknessMm = (xMm: number, yMm: number): number => {
        const u = xMm / widthMm + 0.5;
        const v = yMm / heightMm + 0.5;
        if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
        const fx = Math.max(0, Math.min(gridW - 1.001, u * (gridW - 1)));
        const fy = Math.max(0, Math.min(gridH - 1.001, v * (gridH - 1)));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const x1 = Math.min(gridW - 1, x0 + 1);
        const y1 = Math.min(gridH - 1, y0 + 1);
        const tx = fx - x0;
        const ty = fy - y0;

        const val =
          (1 - tx) * (1 - ty) * field[y0 * gridW + x0] +
          tx * (1 - ty) * field[y0 * gridW + x1] +
          (1 - tx) * ty * field[y1 * gridW + x0] +
          tx * ty * field[y1 * gridW + x1];
        const span = Math.max(12, maxVal - minVal);
        return Math.max(0, Math.min(1, (val - minVal) / span));
      };

      if (mode === 'Multi-Layer 3D Colors') {
        const span = Math.max(20, maxVal - minVal);
        const layerPalette: Array<{ stroke: string; layer: 'CUT' | 'SCORE' | 'ENGRAVE' }> = [
          { stroke: '#ef4444', layer: 'CUT' },
          { stroke: '#22c55e', layer: 'SCORE' },
          { stroke: '#3b82f6', layer: 'ENGRAVE' },
          { stroke: '#f59e0b', layer: 'SCORE' },
          { stroke: '#a855f7', layer: 'ENGRAVE' },
          { stroke: '#06b6d4', layer: 'ENGRAVE' },
          { stroke: '#ec4899', layer: 'SCORE' },
          { stroke: '#84cc16', layer: 'ENGRAVE' },
        ];
        const bias = (128 - rawThreshold) * 0.25;

        for (let c = 0; c < colorCount; c++) {
          const frac = (c + 1) / (colorCount + 1);
          const iso = Math.max(
            minVal + 2,
            Math.min(maxVal - 2, minVal + frac * span + bias)
          );
          const loops = filterLoopsBySpeckle(
            this.traceMarchingSquares(
              field,
              gridW,
              gridH,
              iso,
              widthMm,
              heightMm,
              smoothing,
              cornerSharpness
            )
          );
          if (loops.length === 0) continue;

          const style = layerPalette[c % layerPalette.length];
          const compoundD = this.loopsToCompoundPathD(
            loops,
            useBezier,
            0.2,
            preserveSharpCorners,
            cornerSharpness
          );
          if (compoundD) {
            svgElements += `<path d="${compoundD}" fill="${style.stroke}" fill-opacity="0.06" fill-rule="evenodd" stroke="${style.stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${style.layer}" />\n`;
          }
          for (const loop of loops) {
            dxfPaths.push({
              layer: style.layer,
              points: loop.points,
              closed: true,
            });
            totalLengthMm += loop.perimeterMm;
            totalContoursCount += 1;
          }
        }
      } else if (
        mode === 'Outline Cut Only' ||
        mode === 'Stencil Laser Cut (Bridges)'
      ) {
        const iso = resolveIsoFromThreshold(rawThreshold);
        const potraceThreshold = Math.max(1, Math.min(254, Math.round(255 - iso)));
        const potraceLuma = field.map((v) => Math.max(0, Math.min(255, Math.round(255 - v))));
        const potraceRes =
          mode === 'Outline Cut Only' && useBezier && registeredPotraceEngine
            ? registeredPotraceEngine.traceLuminanceGrid(potraceLuma, gridW, gridH, {
                threshold: potraceThreshold,
                turdSize,
                alphaMax: Math.max(0.4, Math.min(1.34, (cornerSharpness / 85) * 1.0)),
                optCurve: true,
                optTolerance: Math.max(0.08, Math.min(0.6, 0.15 + smoothing * 0.12)),
                blackOnWhite: true,
                widthMm,
                heightMm,
              })
            : null;

        if (potraceRes && potraceRes.outerPaths.length > 0) {
          svgElements += `<path d="${potraceRes.compoundOuterD}" fill="#ef4444" fill-opacity="0.05" fill-rule="evenodd" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" data-engine="potrace" />\n`;
          for (const p of potraceRes.outerPaths) {
            dxfPaths.push({
              layer: 'CUT',
              points: p.polylinePointsMm,
              closed: true,
            });
            totalLengthMm += p.perimeterMm;
            totalContoursCount += 1;
          }
        } else {
          const allLoops = filterLoopsBySpeckle(
            this.traceMarchingSquares(
              field,
              gridW,
              gridH,
              iso,
              widthMm,
              heightMm,
              smoothing,
              cornerSharpness
            )
          );
          const { outerLoops } = this.classifyLoopsTopology(allLoops);
          const finalLoops =
            mode === 'Stencil Laser Cut (Bridges)'
              ? allLoops
              : outerLoops;
          const compoundD = this.loopsToCompoundPathD(
            finalLoops,
            useBezier,
            0.2,
            preserveSharpCorners,
            cornerSharpness
          );
          if (compoundD) {
            svgElements += `<path d="${compoundD}" fill="#ef4444" fill-opacity="0.05" fill-rule="evenodd" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
          }
          for (const loop of finalLoops) {
            dxfPaths.push({
              layer: 'CUT',
              points: loop.points,
              closed: true,
            });
            totalLengthMm += loop.perimeterMm;
            totalContoursCount += 1;
          }
        }
      } else {
        const iso = resolveIsoFromThreshold(rawThreshold);
        const potraceThreshold = Math.max(1, Math.min(254, Math.round(255 - iso)));
        const potraceLuma = field.map((v) => Math.max(0, Math.min(255, Math.round(255 - v))));
        const potraceRes =
          (mode === 'Black & White (Potrace)' || isAdvancedEngraveMode) && useBezier && registeredPotraceEngine
            ? registeredPotraceEngine.traceLuminanceGrid(potraceLuma, gridW, gridH, {
                threshold: potraceThreshold,
                turdSize,
                alphaMax: Math.max(0.4, Math.min(1.34, (cornerSharpness / 85) * 1.0)),
                optCurve: true,
                optTolerance: Math.max(0.08, Math.min(0.6, 0.15 + smoothing * 0.12)),
                blackOnWhite: true,
                widthMm,
                heightMm,
              })
            : null;

        if (potraceRes && potraceRes.allPaths.length > 0) {
          if (potraceRes.compoundOuterD) {
            svgElements += `<path d="${potraceRes.compoundOuterD}" fill="#3b82f6" fill-opacity="0.06" fill-rule="evenodd" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" data-engine="potrace" />\n`;
          }
          for (const outerP of potraceRes.outerPaths) {
            dxfPaths.push({
              layer: 'CUT',
              points: outerP.polylinePointsMm,
              closed: true,
            });
            totalLengthMm += outerP.perimeterMm;
            totalContoursCount += 1;
          }
          if (potraceRes.compoundInnerD) {
            const innerLayer = isAdvancedEngraveMode ? 'SCORE' : 'ENGRAVE';
            const innerColor = isAdvancedEngraveMode ? '#22c55e' : '#3b82f6';
            svgElements += `<path d="${potraceRes.compoundInnerD}" fill="none" stroke="${innerColor}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${innerLayer}" data-engine="potrace" />\n`;
            for (const innerP of potraceRes.innerPaths) {
              dxfPaths.push({
                layer: innerLayer,
                points: innerP.polylinePointsMm,
                closed: true,
              });
              totalLengthMm += innerP.perimeterMm;
              totalContoursCount += 1;
            }
          }
        } else {
          const loops = filterLoopsBySpeckle(
            this.traceMarchingSquares(
              field,
              gridW,
              gridH,
              iso,
              widthMm,
              heightMm,
              smoothing,
              cornerSharpness
            )
          );
          if (loops.length > 0) {
            const { outerLoops, innerLoops } = this.classifyLoopsTopology(loops);
            const outerD = this.loopsToCompoundPathD(
              outerLoops,
              useBezier,
              0.2,
              preserveSharpCorners,
              cornerSharpness
            );
            if (outerD) {
              svgElements += `<path d="${outerD}" fill="#3b82f6" fill-opacity="0.06" fill-rule="evenodd" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
            }
            for (const outerLoop of outerLoops) {
              dxfPaths.push({
                layer: 'CUT',
                points: outerLoop.points,
                closed: true,
              });
              totalLengthMm += outerLoop.perimeterMm;
              totalContoursCount += 1;
            }

            if (innerLoops.length > 0) {
              const innerD = this.loopsToCompoundPathD(
                innerLoops,
                useBezier,
                0.2,
                preserveSharpCorners,
                cornerSharpness
              );
              const innerLayer = isAdvancedEngraveMode ? 'SCORE' : 'ENGRAVE';
              const innerColor = isAdvancedEngraveMode ? '#22c55e' : '#3b82f6';
              if (innerD) {
                svgElements += `<path d="${innerD}" fill="none" stroke="${innerColor}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${innerLayer}" />\n`;
              }
              for (const loop of innerLoops) {
                dxfPaths.push({
                  layer: innerLayer,
                  points: loop.points,
                  closed: true,
                });
                totalLengthMm += loop.perimeterMm;
                totalContoursCount += 1;
              }
            }
          }
        }

        // Advanced Laser Engraving & Halftone Fill Generators
        const normIso = Math.max(0.12, Math.min(0.88, (iso - minVal) / Math.max(12, maxVal - minVal)));

        if (mode.startsWith('Engrave Cross-Hatch')) {
          // 4-Tier Multi-Angle Guilloche Tonal Cross-Hatching (45°, 135°, 0°, 90°) with Boustrophedon traversal
          let hatchD = '';
          const basePitch = Math.max(1.2, engravePitchMm);
          const hatchTiers: Array<{ angleDeg: number; minDarkness: number; pitchScale: number }> = [
            { angleDeg: 45, minDarkness: Math.max(0.14, normIso * 0.45), pitchScale: 1.15 },
            { angleDeg: 135, minDarkness: Math.max(0.32, normIso * 0.78), pitchScale: 1.05 },
            { angleDeg: 0, minDarkness: Math.max(0.52, normIso * 1.05), pitchScale: 0.92 },
            { angleDeg: 90, minDarkness: Math.max(0.74, normIso * 1.32), pitchScale: 0.92 },
          ];
          const diagR = Math.hypot(halfW, halfH);

          for (const tier of hatchTiers) {
            const pitch = basePitch * tier.pitchScale;
            const rad = (tier.angleDeg * Math.PI) / 180;
            const cosA = Math.cos(rad);
            const sinA = Math.sin(rad);
            const nx = -sinA;
            const ny = cosA;
            const sampleStep = Math.max(0.55, pitch * 0.35);

            let lineIdx = 0;
            for (let offset = -diagR; offset <= diagR; offset += pitch) {
              const isRev = lineIdx % 2 === 1;
              lineIdx++;
              const ox = nx * offset;
              const oy = ny * offset;

              let inRun = false;
              let runStart: [number, number] = [0, 0];
              let runEnd: [number, number] = [0, 0];

              const numSteps = Math.ceil((diagR * 2) / sampleStep);
              for (let s = 0; s <= numSteps; s++) {
                const idx = isRev ? numSteps - s : s;
                const tPos = -diagR + idx * sampleStep;
                const px = ox + cosA * tPos;
                const py = oy + sinA * tPos;

                const inBox =
                  px >= -halfW + 1 &&
                  px <= halfW - 1 &&
                  py >= -halfH + 1 &&
                  py <= halfH - 1;
                const dark = inBox ? sampleNormalizedDarknessMm(px, py) : 0;
                const isDark = inBox && dark >= tier.minDarkness;

                if (isDark && !inRun) {
                  inRun = true;
                  runStart = [Number(px.toFixed(2)), Number(py.toFixed(2))];
                  runEnd = runStart;
                } else if (isDark && inRun) {
                  runEnd = [Number(px.toFixed(2)), Number(py.toFixed(2))];
                } else if (!isDark && inRun) {
                  inRun = false;
                  const segL = Math.hypot(runEnd[0] - runStart[0], runEnd[1] - runStart[1]);
                  if (segL >= Math.max(0.85, pitch * 0.4)) {
                    hatchD += `M ${runStart[0]} ${runStart[1]} L ${runEnd[0]} ${runEnd[1]} `;
                    dxfPaths.push({
                      layer: 'ENGRAVE',
                      points: [runStart, runEnd],
                      closed: false,
                    });
                    totalLengthMm += segL;
                    totalContoursCount += 1;
                  }
                }
              }
              if (inRun) {
                const segL = Math.hypot(runEnd[0] - runStart[0], runEnd[1] - runStart[1]);
                if (segL >= Math.max(0.85, pitch * 0.4)) {
                  hatchD += `M ${runStart[0]} ${runStart[1]} L ${runEnd[0]} ${runEnd[1]} `;
                  dxfPaths.push({
                    layer: 'ENGRAVE',
                    points: [runStart, runEnd],
                    closed: false,
                  });
                  totalLengthMm += segL;
                  totalContoursCount += 1;
                }
              }
            }
          }
          if (hatchD) {
            svgElements += `<path d="${hatchD.trim()}" fill="none" stroke="#f59e0b" stroke-width="0.28" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          }
        } else if (mode.startsWith('Halftone Laser Dots')) {
          // Hexagonal Area-Proportional AM Halftone Dots clipped inside the silhouette
          const pitchX = Math.max(1.5, engravePitchMm);
          const pitchY = pitchX * 0.8660254;
          const maxDotR = pitchX * 0.47;
          const minTone = Math.max(0.08, normIso * 0.35);
          let halftoneCirclesSvg = '';
          let rowIdx = 0;

          for (let y = -halfH + pitchY; y <= halfH - pitchY; y += pitchY) {
            const isOdd = rowIdx % 2 === 1;
            const xShift = isOdd ? pitchX * 0.5 : 0;
            const rowCenters: number[] = [];
            for (let x = -halfW + pitchX + xShift; x <= halfW - pitchX; x += pitchX) {
              rowCenters.push(x);
            }
            if (isOdd) rowCenters.reverse();
            rowIdx++;

            for (const x of rowCenters) {
              const dark = sampleNormalizedDarknessMm(x, y);
              if (dark < minTone) continue;
              const effDark = Math.min(1, (dark - minTone) / Math.max(0.15, 1 - minTone));
              const r = Number((Math.sqrt(effDark) * maxDotR).toFixed(2));
              if (r < 0.22) continue;

              const cx = Number(x.toFixed(2));
              const cy = Number(y.toFixed(2));
              halftoneCirclesSvg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#3b82f6" stroke-width="0.32" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
              const pts: [number, number][] = [];
              const segs = r > 1.8 ? 14 : 10;
              for (let k = 0; k < segs; k++) {
                const a = (k / segs) * Math.PI * 2;
                pts.push([
                  Number((cx + r * Math.cos(a)).toFixed(2)),
                  Number((cy + r * Math.sin(a)).toFixed(2)),
                ]);
              }
              dxfPaths.push({ layer: 'ENGRAVE', points: pts, closed: true });
              totalLengthMm += 2 * Math.PI * r;
              totalContoursCount += 1;
            }
          }
          svgElements += halftoneCirclesSvg;
        } else if (mode.startsWith('FM Wave Scanlines')) {
          // Continuous Boustrophedon FM/AM Sinusoidal Wave Engraving Scanlines
          const pitchY = Math.max(1.4, engravePitchMm);
          const maxAmp = pitchY * 0.46;
          const stepX = Math.max(0.45, Math.min(1.0, pitchY * 0.24));
          const minTone = Math.max(0.06, normIso * 0.3);
          let wavePathD = '';
          let rowIdx = 0;

          for (let y0 = -halfH + pitchY; y0 <= halfH - pitchY; y0 += pitchY) {
            const isRev = rowIdx % 2 === 1;
            rowIdx++;
            let phase = 0;
            let currentSeg: [number, number][] = [];
            const numSteps = Math.max(12, Math.floor((widthMm - pitchY * 2) / stepX));

            for (let s = 0; s <= numSteps; s++) {
              const idx = isRev ? numSteps - s : s;
              const x = -halfW + pitchY + (idx / numSteps) * (widthMm - pitchY * 2);
              const dark = sampleNormalizedDarknessMm(x, y0);

              if (dark < minTone) {
                if (currentSeg.length >= 2) {
                  dxfPaths.push({ layer: 'ENGRAVE', points: currentSeg, closed: false });
                  let d = `M ${currentSeg[0][0]} ${currentSeg[0][1]}`;
                  for (let k = 1; k < currentSeg.length; k++) {
                    d += ` L ${currentSeg[k][0]} ${currentSeg[k][1]}`;
                  }
                  wavePathD += `${d} `;
                  totalContoursCount += 1;
                }
                currentSeg = [];
                continue;
              }

              const eff = Math.min(1, (dark - minTone) / Math.max(0.15, 1 - minTone));
              const omega = (1.15 + eff * 2.8) * ((Math.PI * 2) / Math.max(2.0, pitchY * 1.1));
              phase += omega * stepX * (isRev ? -1 : 1);
              const amp = Math.pow(eff, 0.85) * maxAmp;
              const pt: [number, number] = [
                Number(x.toFixed(2)),
                Number((y0 + amp * Math.sin(phase)).toFixed(2)),
              ];
              if (currentSeg.length > 0) {
                const prev = currentSeg[currentSeg.length - 1];
                totalLengthMm += Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
              }
              currentSeg.push(pt);
            }

            if (currentSeg.length >= 2) {
              dxfPaths.push({ layer: 'ENGRAVE', points: currentSeg, closed: false });
              let d = `M ${currentSeg[0][0]} ${currentSeg[0][1]}`;
              for (let k = 1; k < currentSeg.length; k++) {
                d += ` L ${currentSeg[k][0]} ${currentSeg[k][1]}`;
              }
              wavePathD += `${d} `;
              totalContoursCount += 1;
            }
          }
          if (wavePathD) {
            svgElements += `<path d="${wavePathD.trim()}" fill="none" stroke="#3b82f6" stroke-width="0.32" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          }
        } else if (mode.startsWith('Dithered Stipple Engrave')) {
          // 2D Serpentine Floyd-Steinberg Error-Diffusion Stipple & Micro-Dash Laser Engraving
          const pitchMm = Math.max(1.1, engravePitchMm * 0.68);
          const cols = Math.max(24, Math.min(220, Math.round(widthMm / pitchMm)));
          const rows = Math.max(24, Math.min(220, Math.round(heightMm / pitchMm)));
          const cellW = widthMm / cols;
          const cellH = heightMm / rows;
          const buf = new Float32Array(cols * rows);

          for (let r = 0; r < rows; r++) {
            const yMm = -halfH + (r + 0.5) * cellH;
            for (let c = 0; c < cols; c++) {
              const xMm = -halfW + (c + 0.5) * cellW;
              buf[r * cols + c] = sampleNormalizedDarknessMm(xMm, yMm);
            }
          }

          const ditherThresh = Math.max(0.22, Math.min(0.78, normIso));
          let stipplePathD = '';

          for (let r = 0; r < rows; r++) {
            const isSerpentineRev = r % 2 === 1;
            const yMm = Number((-halfH + (r + 0.5) * cellH).toFixed(2));
            let inDash = false;
            let dashStartX = 0;
            let dashLastX = 0;

            for (let step = 0; step < cols; step++) {
              const c = isSerpentineRev ? cols - 1 - step : step;
              const idx = r * cols + c;
              const oldVal = buf[idx];
              const newVal = oldVal >= ditherThresh ? 1 : 0;
              const err = (oldVal - newVal) * 0.92;
              buf[idx] = newVal;

              const dir = isSerpentineRev ? -1 : 1;
              if (c + dir >= 0 && c + dir < cols) {
                buf[r * cols + (c + dir)] += err * (7 / 16);
              }
              if (r + 1 < rows) {
                if (c - dir >= 0 && c - dir < cols) {
                  buf[(r + 1) * cols + (c - dir)] += err * (3 / 16);
                }
                buf[(r + 1) * cols + c] += err * (5 / 16);
                if (c + dir >= 0 && c + dir < cols) {
                  buf[(r + 1) * cols + (c + dir)] += err * (1 / 16);
                }
              }

              const xMm = Number((-halfW + (c + 0.5) * cellW).toFixed(2));
              if (newVal === 1) {
                if (!inDash) {
                  inDash = true;
                  dashStartX = xMm;
                  dashLastX = xMm;
                } else {
                  dashLastX = xMm;
                }
              }

              if ((newVal === 0 || step === cols - 1) && inDash) {
                inDash = false;
                const halfPulse = Number((cellW * 0.36).toFixed(2));
                const xA =
                  dashStartX === dashLastX
                    ? Number((dashStartX - halfPulse).toFixed(2))
                    : dashStartX;
                const xB =
                  dashStartX === dashLastX
                    ? Number((dashLastX + halfPulse).toFixed(2))
                    : dashLastX;
                stipplePathD += `M ${xA} ${yMm} L ${xB} ${yMm} `;
                dxfPaths.push({
                  layer: 'ENGRAVE',
                  points: [
                    [xA, yMm],
                    [xB, yMm],
                  ],
                  closed: false,
                });
                totalLengthMm += Math.abs(xB - xA);
                totalContoursCount += 1;
              }
            }
          }

          if (stipplePathD) {
            svgElements += `<path d="${stipplePathD.trim()}" fill="none" stroke="#f59e0b" stroke-width="0.32" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          }
        }
      }

      const padView = addFrame ? 10 : 4;
      const vbX = Number((-halfW - padView).toFixed(2));
      const vbY = Number((-halfH - padView).toFixed(2));
      const vbW = Number((widthMm + padView * 2).toFixed(2));
      const vbH = Number((heightMm + padView * 2).toFixed(2));

      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${vbW}mm" height="${vbH}mm">\n${svgElements}</svg>`,
        dxf: convertPathsToDXF(dxfPaths),
        widthMm: addFrame ? widthMm + 8 : widthMm,
        heightMm: addFrame ? heightMm + 8 : heightMm,
        partsCount: Math.max(1, totalContoursCount),
        cutPathLengthMm: Math.max(10, Math.round(totalLengthMm)),
      };
    }

    // Default interactive parametric sample emblem when no image file has been uploaded yet
    const sampleSize = targetWidthMm;
    const half = sampleSize / 2;
    const scaleRatio = sampleSize / 180;
    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    let pathLen = 0;

    if (addFrame) {
      const r = Number((half - 4).toFixed(2));
      svgBody += `<rect x="${-r}" y="${-r}" width="${r * 2}" height="${r * 2}" rx="${(10 * scaleRatio).toFixed(1)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
      dxfPaths.push({
        layer: 'CUT',
        points: [
          [-r, -r],
          [r, -r],
          [r, r],
          [-r, r],
        ],
        closed: true,
      });
      pathLen += r * 8;
    }

    const starPointsCount = Math.max(6, Math.min(16, Math.round(rawThreshold / 16)));
    const rings = mode === 'Multi-Layer 3D Colors' ? colorCount : mode === 'Outline Cut Only' ? 1 : 2;
    const layerColors: Array<{ stroke: string; layer: 'CUT' | 'SCORE' | 'ENGRAVE' }> = [
      { stroke: '#ef4444', layer: 'CUT' },
      { stroke: '#3b82f6', layer: 'ENGRAVE' },
      { stroke: '#22c55e', layer: 'SCORE' },
      { stroke: '#f59e0b', layer: 'SCORE' },
    ];

    for (let ringIdx = 0; ringIdx < rings; ringIdx++) {
      const outerR = (half * 0.72) * (1 - ringIdx * (0.65 / Math.max(1, rings)));
      const innerR = outerR * (invert ? 0.82 : 0.56);
      const pts: [number, number][] = [];
      const totalVerts = starPointsCount * 2;
      for (let i = 0; i < totalVerts; i++) {
        const angle = (i / totalVerts) * Math.PI * 2 - Math.PI / 2;
        const rad = i % 2 === 0 ? outerR : innerR;
        pts.push([
          Number((rad * Math.cos(angle)).toFixed(2)),
          Number((rad * Math.sin(angle)).toFixed(2)),
        ]);
      }
      const smoothed = smoothing > 0 ? this.smoothClosedChaikin(pts, smoothing) : pts;
      const style = layerColors[ringIdx % layerColors.length];
      const d = this.loopsToCompoundPathD([
        { points: smoothed, areaMm2: 100, absAreaMm2: 100, perimeterMm: 100 },
      ]);
      svgBody += `<path d="${d}" fill="none" stroke="${style.stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${style.layer}" />\n`;
      dxfPaths.push({
        layer: style.layer,
        points: smoothed,
        closed: true,
      });
      pathLen += outerR * Math.PI * 2;
    }

    // Preview of selected advanced engraving mode on the sample emblem
    if (isAdvancedEngraveMode) {
      const previewR = half * 0.42;
      const pitch = Math.max(2.0, engravePitchMm);
      let engravePreviewD = '';
      for (let y = -previewR; y <= previewR; y += pitch) {
        const chord = Math.sqrt(Math.max(0, previewR * previewR - y * y));
        if (chord < 2) continue;
        if (mode.startsWith('FM Wave Scanlines')) {
          const steps = Math.max(10, Math.floor((chord * 2) / 1.2));
          for (let s = 0; s <= steps; s++) {
            const x = -chord + (s / steps) * (chord * 2);
            const wy = y + Math.sin(x * 0.45) * (pitch * 0.35);
            engravePreviewD += `${s === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${wy.toFixed(2)} `;
          }
        } else {
          engravePreviewD += `M ${(-chord).toFixed(2)} ${y.toFixed(2)} L ${chord.toFixed(2)} ${y.toFixed(2)} `;
        }
      }
      if (engravePreviewD) {
        svgBody += `<path d="${engravePreviewD.trim()}" fill="none" stroke="#f59e0b" stroke-width="0.3" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
      }
    }

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-half} ${-half} ${sampleSize} ${sampleSize}" width="${sampleSize}mm" height="${sampleSize}mm">\n${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: sampleSize,
      heightMm: sampleSize,
      partsCount: dxfPaths.length,
      cutPathLengthMm: Math.round(pathLen),
    };
  }
}
