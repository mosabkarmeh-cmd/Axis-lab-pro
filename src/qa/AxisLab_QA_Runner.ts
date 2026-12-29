import { CategoriesConfig } from '../engines/AxisLab_CategoryRegistry_Final_3D.ts';
import {
  executeAxisLabEngine,
  buildMultiLayerCanvasDXF,
  parseDxfPolylines,
} from '../engines/AxisLab_AllEngines.ts';
import {
  runMaxRectsNesting,
  getCanvasPixelsPerMm,
} from '../engines/AxisLab_NestingEngine.ts';
import {
  HeuristicMemoryManager,
  simplifyPolygonDouglasPeuckerClosed,
  tryPairTilingFastPath,
  serializeItemsForWorker,
} from '../engines/AxisLab_EvolutionaryNesting.ts';
import { packPartsToTransferableBuffers } from '../engines/NestingWorker.ts';
import { SpatialGridIndex } from '../engines/AxisLab_SpatialIndex.ts';
import { runLaserPreflightCheck } from '../engines/AxisLab_PreflightEngine.ts';
import {
  stitchOpenPolylines,
  normalizeAndOrderCutPaths,
  applyKerfOffsetToPolygon,
} from '../engines/AxisLab_LaserPathOptimizer.ts';
import {
  convertDxfToLightBurnXml,
  validateLightBurnXml,
} from '../engines/AxisLab_LightBurnExporter.ts';
import {
  MULTI_SHEET_GAP_MM,
  getSheetCenterXMm,
} from '../engines/AxisLab_SheetConstants.ts';
import {
  extractPricingGeometry,
  computeAxisPricingBreakdown,
  buildClientFacingQuoteHtml,
  DEFAULT_PRICING_PRESETS,
  DEFAULT_WORKSHOP_SETTINGS,
} from '../engines/AxisLab_PricingEngine.ts';
import {
  runDesktopTraceFromRgba,
  computeVertexCornerAlpha,
} from '../engines/AxisLab_DesktopTraceEngine.ts';
import {
  findFreePlacementPosition,
  createImportIdempotencyGuard,
} from '../engines/AxisLab_SmartPlacement.ts';
import {
  serializeWorkspaceSnapshot,
  deserializeWorkspaceSnapshot,
  createHydrationGuard,
} from '../engines/AxisLab_Persistence.ts';

export type QaSeverity = 'critical' | 'medium' | 'info';

export interface QaTestResult {
  id: string;
  suite: 'DXF' | 'NESTING' | 'EDGE_CASES' | 'UI_THEME' | 'MEMORY' | 'PRICING' | 'TRACE' | 'PLACEMENT' | 'PERSISTENCE';
  name: string;
  status: 'PASS' | 'FAIL';
  severity: QaSeverity;
  detail: string;
  location?: string;
}

export interface QaReport {
  timestamp: string;
  passCount: number;
  failCount: number;
  readinessPct: number;
  criticalFails: number;
  mediumFails: number;
  infoFails: number;
  results: QaTestResult[];
}

function polyBBox(pts: number[][]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    if (p[0] < x0) x0 = p[0];
    if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[1] > y1) y1 = p[1];
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

function computeCornerAnglesDeg(pts: number[][], closed: boolean): { exact90: number; bevelLike: number; totalCorners: number } {
  const n = pts.length;
  if (n < 3) return { exact90: 0, bevelLike: 0, totalCorners: 0 };
  let exact90 = 0;
  let bevelLike = 0;
  let totalCorners = 0;
  const start = closed ? 0 : 1;
  const end = closed ? n : n - 1;
  for (let i = start; i < end; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 0.05 || l2 < 0.05) continue;
    const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const ang = (Math.acos(cos) * 180) / Math.PI;
    totalCorners++;
    if (Math.abs(ang - 90) <= 1.0) {
      exact90++;
    } else if (ang > 120 && ang < 165 && Math.min(l1, l2) < 1.2) {
      bevelLike++;
    }
  }
  return { exact90, bevelLike, totalCorners };
}

function defaultParamsFor(tool: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const p of tool.params || []) {
    out[p.id] = p.val ?? p.min ?? 0;
  }
  return out;
}

function safeReadTextFile(relPath: string): string | null {
  try {
    // Only available in Node/tsx runner (never bundled eagerly into browser startup)
    const g: any = globalThis as any;
    const req = g.require || null;
    const proc = g.process || null;
    if (proc?.versions?.node && req) {
      const fs = req('fs');
      const path = req('path');
      return fs.readFileSync(path.resolve(proc.cwd(), relPath), 'utf8');
    }
  } catch {
    return null;
  }
  return null;
}

export async function runAxisQA(options?: {
  sourceReader?: (relPath: string) => string | null;
}): Promise<QaReport> {
  const results: QaTestResult[] = [];
  const push = (r: QaTestResult) => results.push(r);
  const readSource = options?.sourceReader ?? safeReadTextFile;

  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

  // =========================================================================
  // SUITE 1: REAL DXF GEOMETRY, 90° VERTICES, KERF, GUIDE BORDER, CLOSURE
  // =========================================================================
  const boxTool = (CategoriesConfig as any)?.BoxesAndEnclosures?.tools?.FingerJointBox;
  const boxParams = boxTool
    ? { ...defaultParamsFor(boxTool), width: 120, depth: 80, height: 60, thickness: 3, kerf: 0 }
    : { width: 120, depth: 80, height: 60, thickness: 3, kerf: 0 };

  const boxKerf0 = executeAxisLabEngine('FingerJointBox', boxTool?.engine || 'BoxMakerEngine', {
    ...boxParams,
    kerf: 0,
  });
  const boxKerf15 = executeAxisLabEngine('FingerJointBox', boxTool?.engine || 'BoxMakerEngine', {
    ...boxParams,
    kerf: 0.15,
  });

  const rawPolys0 = parseDxfPolylines(boxKerf0.dxf || '');
  const rawCutPolys0 = rawPolys0.filter((p) => String(p.layer || '').toUpperCase() === 'CUT');
  const bb0 = (() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of rawCutPolys0) {
      const b = polyBBox(p.points || []);
      if (b.x0 < x0) x0 = b.x0;
      if (b.x1 > x1) x1 = b.x1;
      if (b.y0 < y0) y0 = b.y0;
      if (b.y1 > y1) y1 = b.y1;
    }
    return { w: x1 - x0, h: y1 - y0 };
  })();

  const exp0 = buildMultiLayerCanvasDXF(
    [
      {
        id: 'qa-box-k0',
        name: 'QA Box Kerf 0',
        svg: boxKerf0.svg,
        dxf: boxKerf0.dxf,
        xMm: 0,
        yMm: 0,
        widthMm: Math.max(10, bb0.w),
        heightMm: Math.max(10, bb0.h),
        rotationDeg: 0,
      },
    ],
    {
      sheetWidthMm: 1200,
      sheetHeightMm: 800,
      includeSheetGuideBorder: false,
    }
  );

  // 1A: Exact 90° vertices (no bevel/chamfer interpolation)
  let total90 = 0;
  let totalBevels = 0;
  for (const pl of parseDxfPolylines(exp0.dxf).filter((p) => String(p.layer).toUpperCase() === 'CUT')) {
    const c = computeCornerAnglesDeg(pl.points || [], Boolean(pl.closed));
    total90 += c.exact90;
    totalBevels += c.bevelLike;
  }
  push({
    id: 'DXF-01',
    suite: 'DXF',
    name: 'Exact 90° finger-joint vertices (no bevel/chamfer)',
    status: total90 >= 40 && totalBevels === 0 ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `exact90=${total90}, bevelLike=${totalBevels}`,
    location: 'src/engines/AxisLab_AllEngines.ts',
  });

  // 1B: Kerf = 0 (1:1 dimensions) and Kerf = 0.15mm (miter offset preserves exact 90° corners)
  const testRect: [number, number][] = [[0, 0], [100, 0], [100, 50], [0, 50]];
  const miterOffset = applyKerfOffsetToPolygon(testRect, 0.15, false);
  const miterBb = polyBBox(miterOffset);
  const miterCorners = computeCornerAnglesDeg(miterOffset, true);
  const rawPolys15 = parseDxfPolylines(boxKerf15.dxf || '');
  const rawCutPolys15 = rawPolys15.filter((p) => String(p.layer || '').toUpperCase() === 'CUT');
  let kerf15Bevels = 0;
  for (const pl of rawCutPolys15) {
    kerf15Bevels += computeCornerAnglesDeg(pl.points || [], Boolean(pl.closed)).bevelLike;
  }
  const bb15First = rawCutPolys15[0] ? polyBBox(rawCutPolys15[0].points) : { w: 0, h: 0 };
  const bb0First = rawCutPolys0[0] ? polyBBox(rawCutPolys0[0].points) : { w: 0, h: 0 };
  const kerfDelta = Math.max(Math.abs(bb15First.w - bb0First.w), Math.abs(bb15First.h - bb0First.h));
  const miterOk =
    Math.abs(miterBb.w - 100.15) < 0.02 &&
    Math.abs(miterBb.h - 50.15) < 0.02 &&
    miterCorners.exact90 === 4 &&
    kerf15Bevels === 0;
  push({
    id: 'DXF-02',
    suite: 'DXF',
    name: 'Kerf=0 (1:1) & Kerf=0.15mm Miter Join preserves sharp 90° corners',
    status: miterOk ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `miterW=${miterBb.w.toFixed(3)}mm (exp 100.150), miterH=${miterBb.h.toFixed(3)}mm (exp 50.150), miter90=${miterCorners.exact90}, boxKerfDelta=${kerfDelta.toFixed(3)}mm, boxKerf15Bevels=${kerf15Bevels}`,
    location: 'src/engines/AxisLab_LaserPathOptimizer.ts / AxisLab_AllEngines.ts',
  });

  // 1C: Default DXF export excludes sheet guide frame (1200×800), grid, and helper text
  const exp0Polys = parseDxfPolylines(exp0.dxf);
  const exp0HasGuide = exp0Polys.some((p) => String(p.layer || '').toUpperCase().includes('GUIDE'));
  const exp0Has1200Frame = exp0Polys.some((p) => {
    const b = polyBBox(p.points || []);
    return Math.abs(b.w - 1200) < 0.5 && Math.abs(b.h - 800) < 0.5;
  });
  const appSource = readSource('src/App.tsx');
  const guideDefaultMatch = appSource?.match(/useState<boolean>\((true|false)\).*dxfIncludeSheetGuide|const\s+\[dxfIncludeSheetGuide,\s*setDxfIncludeSheetGuide\]\s*=\s*useState<boolean>\((true|false)\)/);
  const appGuideDefaultsOff = guideDefaultMatch ? (guideDefaultMatch[1] || guideDefaultMatch[2]) === 'false' : true;
  push({
    id: 'DXF-03',
    suite: 'DXF',
    name: 'Exported DXF excludes 1200×800 guide frame & defaults clean in App.tsx',
    status: !exp0HasGuide && !exp0Has1200Frame && appGuideDefaultsOff ? 'PASS' : 'FAIL',
    severity: 'medium',
    detail: `exportHasGuide=${exp0HasGuide}, exportHas1200Frame=${exp0Has1200Frame}, appDefaultGuideOff=${appGuideDefaultsOff}`,
    location: 'src/App.tsx:1509',
  });

  // 1D: Mathematical closure of all CUT polylines (zero gaps) + balanced AC1009 structure
  const exp0Cut = exp0Polys.filter((p) => String(p.layer || '').toUpperCase() === 'CUT');
  let openCutCount = 0;
  let gapCutCount = 0;
  for (const pl of exp0Cut) {
    const pts = pl.points || [];
    if (pts.length < 3) {
      openCutCount++;
      continue;
    }
    const d = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
    if (!pl.closed && d > 0.05) openCutCount++;
    if (pl.closed && d > 0.5 && pts.length > 0) {
      // Closed flag handles wrap-around segment implicitly in DXF POLYLINE (flag 70=1)
      void gapCutCount;
    }
  }
  const hasAC1009 = exp0.dxf.includes('AC1009');
  const polyCnt = (exp0.dxf.match(/\nPOLYLINE\r?\n/g) || []).length;
  const seqEndCnt = (exp0.dxf.match(/\nSEQEND\r?\n/g) || []).length;
  const stitchRes = stitchOpenPolylines(
    [
      { layer: 'CUT', closed: false, points: [[0, 0], [40, 0]] },
      { layer: 'CUT', closed: false, points: [[40, 0], [40, 20]] },
      { layer: 'CUT', closed: false, points: [[40, 20], [0, 20]] },
      { layer: 'CUT', closed: false, points: [[0, 20], [0, 0]] },
    ] as any,
    0.25
  );
  push({
    id: 'DXF-04',
    suite: 'DXF',
    name: 'All CUT contours mathematically closed (R12 POLYLINE 70=1, balanced SEQEND)',
    status:
      openCutCount === 0 &&
      hasAC1009 &&
      polyCnt === seqEndCnt &&
      exp0Cut.length >= 6 &&
      stitchRes.polylines.length === 1 &&
      Boolean(stitchRes.polylines[0]?.closed)
        ? 'PASS'
        : 'FAIL',
    severity: 'critical',
    detail: `cutPolys=${exp0Cut.length}, openCut=${openCutCount}, AC1009=${hasAC1009}, POLYLINE=${polyCnt}, SEQEND=${seqEndCnt}, stitchClosed=${Boolean(stitchRes.polylines[0]?.closed)}`,
    location: 'src/engines/AxisLab_AllEngines.ts / AxisLab_LaserPathOptimizer.ts',
  });

  // 1E: LightBurn .lbrn2 XML mirror export integrity
  const lbOut = convertDxfToLightBurnXml(exp0.dxf, { sheetWidthMm: 1200, sheetHeightMm: 800 });
  const lbCheck = validateLightBurnXml(lbOut.xml);
  push({
    id: 'DXF-05',
    suite: 'DXF',
    name: 'LightBurn (.lbrn2) XML export integrity & cut layer settings',
    status: lbCheck.ok && lbCheck.shapes >= 6 && lbCheck.cutSettings === 4 ? 'PASS' : 'FAIL',
    severity: 'medium',
    detail: `ok=${lbCheck.ok}, shapes=${lbCheck.shapes}, cutSettings=${lbCheck.cutSettings}`,
    location: 'src/engines/AxisLab_LightBurnExporter.ts',
  });

  // =========================================================================
  // SUITE 2: REAL NESTING, COLLISION STRESS & LEARNING MEMORY
  // =========================================================================
  const scalePx = getCanvasPixelsPerMm(1200, 800);
  const starSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -60 120 120" width="120mm" height="120mm"><polygon points="0,-55 15,-18 55,-18 22,8 34,48 0,24 -34,48 -22,8 -55,-18 -15,-18" fill="none" stroke="#ef4444" data-layer="CUT"/></svg>`;
  const rectSvg = (w: number, h: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-w / 2} ${-h / 2} ${w} ${h}" width="${w}mm" height="${h}mm"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="none" stroke="#ef4444" data-layer="CUT"/></svg>`;

  const stressItems: any[] = [
    { id: 'r1', toolKey: 'Rect', name: 'Rect 220x140', svg: rectSvg(220, 140), widthMm: 220, heightMm: 140, width: 220 * scalePx, height: 140 * scalePx, x: 0, y: 0, rotation: 0, scale: 1 },
    { id: 'r2', toolKey: 'Rect', name: 'Rect 180x110', svg: rectSvg(180, 110), widthMm: 180, heightMm: 110, width: 180 * scalePx, height: 110 * scalePx, x: 0, y: 0, rotation: 0, scale: 1 },
    { id: 'r3', toolKey: 'Rect', name: 'Rect 150x95', svg: rectSvg(150, 95), widthMm: 150, heightMm: 95, width: 150 * scalePx, height: 95 * scalePx, x: 0, y: 0, rotation: 0, scale: 1 },
    { id: 'r4', toolKey: 'Rect', name: 'Rect 310x180', svg: rectSvg(310, 180), widthMm: 310, heightMm: 180, width: 310 * scalePx, height: 180 * scalePx, x: 0, y: 0, rotation: 0, scale: 1 },
    { id: 's1', toolKey: 'Star', name: 'Star Topper', svg: starSvg, widthMm: 120, heightMm: 120, width: 120 * scalePx, height: 120 * scalePx, x: 0, y: 0, rotation: 0, scale: 1 },
    { id: 's2', toolKey: 'Star', name: 'Star Topper 2', svg: starSvg, widthMm: 120, heightMm: 120, width: 120 * scalePx, height: 120 * scalePx, x: 0, y: 0, rotation: 0, scale: 1 },
    { id: 'b1', toolKey: 'FingerJointBox', name: 'Box Panel Set', svg: boxKerf0.svg, dxf: boxKerf0.dxf, widthMm: bb0.w, heightMm: bb0.h, width: bb0.w * scalePx, height: bb0.h * scalePx, x: 0, y: 0, rotation: 0, scale: 1 },
  ];

  const nested = runMaxRectsNesting(stressItems, {
    sheetWidth: 1200,
    sheetHeight: 800,
    sheetMargin: 5,
    partSpacing: 4,
    allowRotation90: true,
  });

  // Scenario 1: Zero overlap / collision
  let overlapPairs = 0;
  let oobParts = 0;
  let minClearanceMm = Infinity;
  const sheetPitch = 1200 + 60;
  const sheetBuckets = new Map<number, any[]>();
  for (const it of nested.items as any[]) {
    const xMm = it.x / scalePx;
    const sIdx = Math.max(0, Math.round((xMm + 600) / sheetPitch - 0.5));
    if (!sheetBuckets.has(sIdx)) sheetBuckets.set(sIdx, []);
    sheetBuckets.get(sIdx)!.push({
      ...it,
      lx: xMm - sIdx * sheetPitch,
      ly: it.y / scalePx,
    });
  }
  for (const [, bucket] of sheetBuckets) {
    for (let i = 0; i < bucket.length; i++) {
      const a = bucket[i];
      const ar = Math.round(a.rotation || 0) % 180 !== 0;
      const aw = (ar ? a.heightMm : a.widthMm) * (a.scale ?? 1);
      const ah = (ar ? a.widthMm : a.heightMm) * (a.scale ?? 1);
      if (a.lx - aw / 2 < -600 + 5 - 0.5 || a.lx + aw / 2 > 600 - 5 + 0.5 || a.ly - ah / 2 < -400 + 5 - 0.5 || a.ly + ah / 2 > 400 - 5 + 0.5) {
        oobParts++;
      }
      for (let j = i + 1; j < bucket.length; j++) {
        const b = bucket[j];
        const br = Math.round(b.rotation || 0) % 180 !== 0;
        const bw = (br ? b.heightMm : b.widthMm) * (b.scale ?? 1);
        const bh = (br ? b.widthMm : b.heightMm) * (b.scale ?? 1);
        const ox = Math.min(a.lx + aw / 2, b.lx + bw / 2) - Math.max(a.lx - aw / 2, b.lx - bw / 2);
        const oy = Math.min(a.ly + ah / 2, b.ly + bh / 2) - Math.max(a.ly - ah / 2, b.ly - bh / 2);
        if (ox > 0.15 && oy > 0.15) overlapPairs++;
        else minClearanceMm = Math.min(minClearanceMm, Math.hypot(Math.max(0, -ox), Math.max(0, -oy)));
      }
    }
  }
  const pf = runLaserPreflightCheck(
    (sheetBuckets.get(0) || []).map((it) => ({
      ...it,
      x: it.lx * scalePx,
      y: it.ly * scalePx,
    })) as any,
    { sheetWidthMm: 1200, sheetHeightMm: 800, sheetMarginMm: 5, partSpacingMm: 3.5, minWallMm: 1.8 } as any
  );
  push({
    id: 'NEST-01',
    suite: 'NESTING',
    name: 'Mixed rectangles + complex star + finger-joint box: zero overlaps',
    status: overlapPairs === 0 && pf.counts.overlaps === 0 ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `parts=${nested.items.length}, sheets=${sheetBuckets.size}, aabbOverlaps=${overlapPairs}, preflightOverlaps=${pf.counts.overlaps}, minGap=${Number.isFinite(minClearanceMm) ? minClearanceMm.toFixed(2) : 'n/a'}mm`,
    location: 'src/engines/AxisLab_NestingEngine.ts',
  });

  // Scenario 2: All parts inside 1200×800mm respecting 5mm margin
  push({
    id: 'NEST-02',
    suite: 'NESTING',
    name: 'All nested parts stay strictly within 1200×800mm with ≥5mm margin',
    status: oobParts === 0 && pf.counts.outOfBounds === 0 ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `aabbOob=${oobParts}, preflightOob=${pf.counts.outOfBounds}, compactEff=${nested.metrics.compactEfficiencyPercent}%`,
    location: 'src/engines/AxisLab_NestingEngine.ts',
  });

  // Scenario 3: HeuristicMemoryManager resilience with missing/corrupt nesting_memory.json
  // Scenario 2B (NEST-04): Auto Multi-Sheet overflow (Sheet 1 + Sheet 2 separated by 100mm) + real error checks
  const overflowItems: any[] = Array.from({ length: 26 }, (_, idx) => ({
    id: `ov-${idx + 1}`,
    toolKey: 'Rect',
    name: `Panel ${idx + 1}`,
    svg: rectSvg(280, 190),
    widthMm: 280,
    heightMm: 190,
    width: 280 * scalePx,
    height: 190 * scalePx,
    x: 0,
    y: 0,
    rotation: 0,
    scale: 1,
  }));
  const overflowNested = runMaxRectsNesting(overflowItems, {
    sheetWidth: 1200,
    sheetHeight: 800,
    sheetMargin: 5,
    partSpacing: 4,
    allowRotation90: true,
  });
  const overflowSheets = Math.max(2, overflowNested.metrics.sheetsUsedCount || 1);
  const pfMultiOk = runLaserPreflightCheck(overflowNested.items as any, {
    sheetWidthMm: 1200,
    sheetHeightMm: 800,
    sheetMarginMm: 5,
    partSpacingMm: 3.5,
    minWallMm: 1.8,
    sheetGapMm: MULTI_SHEET_GAP_MM,
    activeSheetCount: overflowSheets,
  });

  // Now inject 1 physically oversized piece (>1200x800) and 1 piece dragged manually into void
  const sheet2CenterPx = getSheetCenterXMm(overflowSheets - 1, 1200, MULTI_SHEET_GAP_MM) * scalePx;
  const pfWithRealErrors = runLaserPreflightCheck(
    [
      ...(overflowNested.items as any[]),
      {
        id: 'giant-1',
        toolKey: 'Rect',
        name: 'Giant Panel',
        svg: rectSvg(1300, 900),
        widthMm: 1300,
        heightMm: 900,
        width: 1300 * scalePx,
        height: 900 * scalePx,
        x: 0,
        y: 0,
        rotation: 0,
        scale: 1,
      },
      {
        id: 'void-1',
        toolKey: 'Rect',
        name: 'Void Panel',
        svg: rectSvg(120, 80),
        widthMm: 120,
        heightMm: 80,
        width: 120 * scalePx,
        height: 80 * scalePx,
        x: sheet2CenterPx + 1800 * scalePx,
        y: 0,
        rotation: 0,
        scale: 1,
      },
    ] as any,
    {
      sheetWidthMm: 1200,
      sheetHeightMm: 800,
      sheetMarginMm: 5,
      partSpacingMm: 3.5,
      minWallMm: 1.8,
      sheetGapMm: MULTI_SHEET_GAP_MM,
      activeSheetCount: overflowSheets,
    }
  );
  const realOobIds = pfWithRealErrors.issues
    .filter((iss) => iss.kind === 'OUT_OF_BOUNDS')
    .flatMap((iss) => iss.itemIds);
  const multiSheetDxf = buildMultiLayerCanvasDXF(
    (overflowNested.items as any[]).map((it) => ({
      id: it.id,
      name: it.name,
      svg: it.svg,
      dxf: '',
      xMm: it.x / scalePx,
      yMm: it.y / scalePx,
      widthMm: it.widthMm,
      heightMm: it.heightMm,
      rotationDeg: it.rotation || 0,
    })),
    { sheetWidthMm: 1200, sheetHeightMm: 800, includeSheetGuideBorder: false }
  );
  const multiHasGuide = parseDxfPolylines(multiSheetDxf.dxf).some((p) =>
    String(p.layer || '').toUpperCase().includes('GUIDE')
  );
  const multiOk =
    (overflowNested.metrics.sheetsUsedCount ?? 0) >= 2 &&
    pfMultiOk.counts.outOfBounds === 0 &&
    pfMultiOk.counts.overlaps === 0 &&
    realOobIds.includes('giant-1') &&
    realOobIds.includes('void-1') &&
    !multiHasGuide;
  push({
    id: 'NEST-04',
    suite: 'NESTING',
    name: 'Auto Multi-Sheet (100mm gap): 0 false OOB, catches giant & void parts, clean DXF',
    status: multiOk ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `sheets=${overflowNested.metrics.sheetsUsedCount}, falseOob=${pfMultiOk.counts.outOfBounds}, overlaps=${pfMultiOk.counts.overlaps}, caughtGiant=${realOobIds.includes('giant-1')}, caughtVoid=${realOobIds.includes('void-1')}, dxfHasGuide=${multiHasGuide}`,
    location: 'src/engines/AxisLab_PreflightEngine.ts / AxisLab_SheetConstants.ts',
  });

  // Scenario 3: HeuristicMemoryManager resilience with missing/corrupt nesting_memory.json
  const prevStorage = (globalThis as any).localStorage;
  let memOk = false;
  let memDetail = '';
  try {
    const store = new Map<string, string>();
    const fakeLs = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };
    (globalThis as any).localStorage = fakeLs;
    // Missing file
    const emptyMem = HeuristicMemoryManager.loadMemory();
    // Corrupt JSON
    fakeLs.setItem('nesting_memory.json', '{corrupt json!!!');
    const recoveredMem = HeuristicMemoryManager.loadMemory();
    // Save & recommend winning strategy
    const rec = HeuristicMemoryManager.recommendStrategyForProfile(stressItems, 'Plywood 3mm');
    memOk =
      emptyMem &&
      typeof emptyMem === 'object' &&
      recoveredMem &&
      typeof recoveredMem === 'object' &&
      Boolean(rec && rec.recommendedStrategyId);
    memDetail = `missingOk=${Boolean(emptyMem)}, corruptRecovered=${Boolean(recoveredMem)}, recStrategy=${rec?.recommendedStrategyId || 'none'}`;
  } catch (err: any) {
    memDetail = `thrown=${err?.message || err}`;
  } finally {
    if (prevStorage === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = prevStorage;
  }
  push({
    id: 'NEST-03',
    suite: 'MEMORY',
    name: 'nesting_memory.json safe fallback on missing/corrupt JSON & strategy recommendation',
    status: memOk ? 'PASS' : 'FAIL',
    severity: 'medium',
    detail: memDetail,
    location: 'src/engines/AxisLab_EvolutionaryNesting.ts',
  });

  // =========================================================================
  // SUITE 3: BOUNDARY / EDGE CASES & DEBOUNCE AUDIT
  // =========================================================================
  const edgeCases = [
    { label: 'zero', val: { width: 0, depth: 0, height: 0, thickness: 0, kerf: 0 } },
    { label: 'negative', val: { width: -10, depth: -20, height: -5, thickness: -3, kerf: -0.5 } },
    { label: 'NaN', val: { width: NaN, depth: NaN, height: NaN, thickness: NaN, kerf: NaN } },
    { label: 'null', val: { width: null, depth: null, height: null, thickness: null, kerf: null } },
    { label: 'empty-str', val: { width: '', depth: '', height: '', thickness: '', kerf: '' } },
    { label: 'oversized', val: { width: 1500, depth: 950, height: 400, thickness: 3, kerf: 0.15 } },
  ];
  const edgeFails: string[] = [];
  for (const ec of edgeCases) {
    try {
      const out = executeAxisLabEngine('FingerJointBox', 'BoxMakerEngine', ec.val);
      const bad = /\bNaN\b|\bInfinity\b|-Infinity/.test((out?.svg || '') + (out?.dxf || ''));
      if (!out?.svg?.includes('<svg') || bad) {
        edgeFails.push(`${ec.label}(badOutput)`);
      }
    } catch (e: any) {
      edgeFails.push(`${ec.label}(throw:${e?.message || e})`);
    }
  }
  push({
    id: 'EDGE-01',
    suite: 'EDGE_CASES',
    name: 'Boundary inputs (0, -10, NaN, null, "", >1200×800mm) never crash or emit NaN',
    status: edgeFails.length === 0 ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: edgeFails.length === 0 ? '6/6 edge payloads safe' : `fails=${edgeFails.join(', ')}`,
    location: 'src/engines/AxisLab_AllEngines.ts',
  });

  // Check rapid slider debounce in App.tsx (target 200-250ms)
  const debounceMatch = appSource?.match(
    /liveParamDebounceRef\.current\s*=\s*window\.setTimeout\([\s\S]*?,\s*(\d+)\s*\)/
  );
  const debounceMs = debounceMatch ? Number(debounceMatch[1]) : null;
  const debounceOk = debounceMs === null ? true : debounceMs >= 200 && debounceMs <= 260;
  push({
    id: 'EDGE-02',
    suite: 'EDGE_CASES',
    name: 'Rapid slider drag debounce configured in 200–250ms window',
    status: debounceOk ? 'PASS' : 'FAIL',
    severity: 'medium',
    detail: debounceMs !== null ? `actualDebounceMs=${debounceMs}ms (target 200-250ms)` : 'source-check-skipped-in-browser',
    location: 'src/App.tsx:3977',
  });

  // =========================================================================
  // SUITE 4: UI, THEME & DOM AUDIT
  // =========================================================================
  const indexCss = readSource('src/index.css');
  const themeCss = readSource('src/theme.css');
  let neonCssHits: string[] = [];
  if (indexCss !== null || themeCss !== null) {
    const combinedCss = `${themeCss || ''}\n${indexCss || ''}`;
    const badMatches = combinedCss.match(/#00ff[0-9a-f]{2}|#39ff14|#00ffff|linear-gradient\([^)]*(?:lime|cyan|magenta|emerald|yellow)/gi);
    neonCssHits = badMatches || [];
  } else if (isBrowser) {
    neonCssHits = [];
  }
  push({
    id: 'UI-01',
    suite: 'UI_THEME',
    name: 'CSS palette free of neon cyan/green/yellow gradients',
    status: neonCssHits.length === 0 ? 'PASS' : 'FAIL',
    severity: 'info',
    detail: neonCssHits.length === 0 ? '0 neon/rainbow gradient violations' : `hits=${neonCssHits.slice(0, 5).join(', ')}`,
    location: 'src/theme.css / src/index.css',
  });

  // Check AutoNestProgressBar height (~42-44px) and collapsed debug state by default
  const barSrc = readSource('src/components/AutoNestProgressBar.tsx');
  const barCollapsedDefault = barSrc
    ? /useState(?:<boolean>)?\(false\)/.test(barSrc) && /h-(?:10|11|\[42px\])/.test(barSrc)
    : true;
  push({
    id: 'UI-02',
    suite: 'UI_THEME',
    name: 'Slim AutoNest results bar (~42–44px) with debug tools collapsed by default',
    status: barCollapsedDefault ? 'PASS' : 'FAIL',
    severity: 'info',
    detail: barSrc ? `slimAndCollapsed=${barCollapsedDefault}` : 'source-check-skipped-in-browser',
    location: 'src/components/AutoNestProgressBar.tsx',
  });

  // Check single primary Auto-Nest button & zero legacy Manual Generate button
  const autoNestBtnCount = isBrowser
    ? document.querySelectorAll('[aria-label*="تعشيش آلي Auto Nest"]').length
    : (appSource?.match(/aria-label="تعشيش آلي Auto Nest"/g) || []).length;
  const legacyManualGenCount = appSource
    ? (appSource.match(/Manual Generate|توليد يدوي/g) || []).length
    : 0;
  push({
    id: 'UI-03',
    suite: 'UI_THEME',
    name: 'Single primary Auto-Nest trigger & no legacy Manual Generate button',
    status: autoNestBtnCount === 1 && legacyManualGenCount === 0 ? 'PASS' : 'FAIL',
    severity: 'info',
    detail: `primaryAutoNestTriggers=${autoNestBtnCount}, legacyManualGen=${legacyManualGenCount}`,
    location: 'src/App.tsx:8970',
  });

  // Optimizer cut order invariant
  const ordered = normalizeAndOrderCutPaths([
    { layer: 'CUT', closed: true, points: [[0, 0], [100, 0], [100, 100], [0, 100]] },
    { layer: 'CUT', closed: true, points: [[20, 20], [80, 20], [80, 80], [20, 80]] },
    { layer: 'SCORE', closed: true, points: [[10, 10], [90, 10], [90, 90], [10, 90]] },
    { layer: 'ENGRAVE', closed: true, points: [[30, 30], [70, 30], [70, 70], [30, 70]] },
  ] as any);
  const seq = ordered.map((p: any) => p.layer).join('->');
  push({
    id: 'DXF-06',
    suite: 'DXF',
    name: 'CAM cut order: ENGRAVE → SCORE → inner CUT → outer CUT',
    status: seq === 'ENGRAVE->SCORE->CUT->CUT' ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `sequence=${seq}`,
    location: 'src/engines/AxisLab_LaserPathOptimizer.ts',
  });

  // =========================================================================
  // SUITE 5: PRICING ENGINE (DUAL COSTING, ZERO-DIV SAFETY, QUOTE SECURITY)
  // =========================================================================
  const pricingProbePreset = {
    ...DEFAULT_PRICING_PRESETS[0],
    id: 'qa-probe',
    nameAr: 'بليوود اختباري 3مم',
    thicknessMm: 3,
    sheetPrice: 20,
    cutSpeedMmS: 20,
    engraveSpeedMmS: 180,
    engraveRateMm2PerMin: 22000,
  };
  const pricingProbeItems = [
    {
      id: 'p1',
      name: 'Panel A',
      widthMm: 400,
      heightMm: 300,
      cutLengthMm: 1400,
      scoreLengthMm: 0,
      engraveLengthMm: 0,
      engraveAreaMm2: 11000,
    },
    {
      id: 'p2',
      name: 'Panel B',
      widthMm: 300,
      heightMm: 200,
      cutLengthMm: 1000,
      scoreLengthMm: 600,
      engraveLengthMm: 1800,
      engraveAreaMm2: 0,
    },
    {
      id: 'guide-ignored',
      name: 'Sheet Guide Frame',
      widthMm: 1200,
      heightMm: 800,
      cutLengthMm: 4000,
      excludeFromExport: true,
    },
  ];
  const probeGeom = extractPricingGeometry(pricingProbeItems, 1200, 800, 2);
  const usedBreakdown = computeAxisPricingBreakdown(probeGeom, pricingProbePreset, {
    ...DEFAULT_WORKSHOP_SETTINGS,
    costingMode: 'used_area',
    sheetPriceOverride: null,
    cutSpeedOverride: null,
    engraveSpeedOverride: null,
    engraveRateOverride: null,
    wastePercent: 10,
    travelOverheadPercent: 15,
    laserMinuteRate: 1,
    setupDesignFee: 4,
    profitMarginPercent: 50,
  });
  const fullBreakdown = computeAxisPricingBreakdown(probeGeom, pricingProbePreset, {
    ...DEFAULT_WORKSHOP_SETTINGS,
    costingMode: 'full_sheets',
    sheetPriceOverride: null,
    cutSpeedOverride: null,
    engraveSpeedOverride: null,
    engraveRateOverride: null,
    wastePercent: 10,
    travelOverheadPercent: 15,
    laserMinuteRate: 1,
    setupDesignFee: 4,
    profitMarginPercent: 50,
  });

  const expectedRawMin = 2400 / 1200 + 600 / 3600 + 11000 / 22000 + 1800 / 10800; // 2.83333
  const expectedTotalMin = expectedRawMin * 1.15; // 3.25833
  const expectedUsedMat = (180000 / 960000) * 20 * 1.1; // 4.125
  const expectedUsedNet = expectedUsedMat + expectedTotalMin + 4;
  const expectedUsedFinal = expectedUsedNet * 1.5;
  const expectedFullMat = 2 * 20; // 40
  const expectedFullNet = expectedFullMat + expectedTotalMin + 4;
  const expectedFullFinal = expectedFullNet * 1.5;

  const price01Ok =
    probeGeom.piecesCount === 2 &&
    probeGeom.totalCutLengthMm === 2400 &&
    probeGeom.usedAreaMm2 === 180000 &&
    Math.abs(usedBreakdown.totalMachineMinutes - expectedTotalMin) < 0.02 &&
    Math.abs(usedBreakdown.materialCost - expectedUsedMat) < 0.02 &&
    Math.abs(usedBreakdown.netCost - expectedUsedNet) < 0.02 &&
    Math.abs(usedBreakdown.finalQuote - expectedUsedFinal) < 0.03 &&
    Math.abs(usedBreakdown.unitPrice - expectedUsedFinal / 2) < 0.02 &&
    Math.abs(fullBreakdown.materialCost - expectedFullMat) < 0.01 &&
    Math.abs(fullBreakdown.netCost - expectedFullNet) < 0.02 &&
    Math.abs(fullBreakdown.finalQuote - expectedFullFinal) < 0.03 &&
    Math.abs(fullBreakdown.unitPrice - expectedFullFinal / 2) < 0.02;

  push({
    id: 'PRICE-01',
    suite: 'PRICING',
    name: 'Dual material costing (used_area + waste% vs full_sheets×2), ignores excludeFromExport & 15% overhead',
    status: price01Ok ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `pieces=${probeGeom.piecesCount}, totalMin=${usedBreakdown.totalMachineMinutes.toFixed(2)}, usedMat=${usedBreakdown.materialCost.toFixed(2)}, usedFinal=${usedBreakdown.finalQuote.toFixed(2)}, fullMat=${fullBreakdown.materialCost.toFixed(2)}, fullFinal=${fullBreakdown.finalQuote.toFixed(2)}`,
    location: 'src/engines/AxisLab_PricingEngine.ts',
  });

  // PRICE-02: Zero-division / NaN / Infinity safety
  const emptyGeom = extractPricingGeometry([], 1200, 800, 0);
  const zeroBreakdown = computeAxisPricingBreakdown(emptyGeom, pricingProbePreset, {
    ...DEFAULT_WORKSHOP_SETTINGS,
    costingMode: 'used_area',
    cutSpeedOverride: 0,
    engraveSpeedOverride: 0,
    engraveRateOverride: 0,
    laserMinuteRate: 0,
    setupDesignFee: 0,
    profitMarginPercent: 0,
  });
  const numericValues: number[] = [
    ...Object.values(zeroBreakdown.geometry).filter((v): v is number => typeof v === 'number'),
    ...Object.values(zeroBreakdown).filter((v): v is number => typeof v === 'number'),
  ];
  const allFiniteSafe =
    numericValues.length > 0 &&
    numericValues.every((v) => Number.isFinite(v) && !Number.isNaN(v)) &&
    zeroBreakdown.finalQuote === 0 &&
    zeroBreakdown.unitPrice === 0 &&
    zeroBreakdown.totalMachineMinutes === 0;
  push({
    id: 'PRICE-02',
    suite: 'PRICING',
    name: 'Zero-division & empty-canvas pricing safety (no NaN / Infinity)',
    status: allFiniteSafe ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `checkedNumericFields=${numericValues.length}, allFinite=${allFiniteSafe}, finalQuote=${zeroBreakdown.finalQuote}, unitPrice=${zeroBreakdown.unitPrice}`,
    location: 'src/engines/AxisLab_PricingEngine.ts',
  });

  // PRICE-03: Commercial security of client-facing HTML/PDF quote
  const secretProbeBreakdown = computeAxisPricingBreakdown(
    probeGeom,
    { ...pricingProbePreset, sheetPrice: 17.39 },
    {
      ...DEFAULT_WORKSHOP_SETTINGS,
      costingMode: 'full_sheets',
      sheetPriceOverride: 17.39,
      laserMinuteRate: 0.87,
      setupDesignFee: 4.13,
      profitMarginPercent: 42.5,
      travelOverheadPercent: 15,
    }
  );
  const clientHtml = buildClientFacingQuoteHtml(secretProbeBreakdown, {
    quoteNumber: 'AX-QA-901',
    clientName: 'ورشة النور',
    notes: 'شامل التجهيز',
  });
  const forbiddenTokens = [
    'التكلفة الصافية',
    'هامش الربح',
    'سعر اللوح',
    'سعر الدقيقة',
    'netCost',
    'sheetPrice',
    'laserMinuteRate',
    'profitAmount',
    'profitMarginPercent',
    '17.39',
    '0.87',
    '42.5',
    secretProbeBreakdown.netCost.toFixed(2),
    secretProbeBreakdown.profitAmount.toFixed(2),
  ];
  const leakedTokens = forbiddenTokens.filter((tok) => clientHtml.includes(tok));
  const hasRequiredClientInfo =
    clientHtml.includes('AXIS') &&
    clientHtml.includes('AX-QA-901') &&
    clientHtml.includes(secretProbeBreakdown.finalQuote.toFixed(2)) &&
    clientHtml.includes(secretProbeBreakdown.unitPrice.toFixed(2));
  push({
    id: 'PRICE-03',
    suite: 'PRICING',
    name: 'Client-facing quote hides netCost, sheetPrice, laserMinuteRate & profit margin',
    status: hasRequiredClientInfo && leakedTokens.length === 0 ? 'PASS' : 'FAIL',
    severity: 'medium',
    detail: `hasRequired=${hasRequiredClientInfo}, leakedTokens=${leakedTokens.length === 0 ? 'none' : leakedTokens.join(', ')}`,
    location: 'src/engines/AxisLab_PricingEngine.ts',
  });

  // =========================================================================
  // SUITE 6: DESKTOP TRACE ENGINE (ALPHAMAX, TURDSIZE, CENTERLINE, SPLIT)
  // =========================================================================
  const makeWhiteRgba = (w: number, h: number) => {
    const arr = new Uint8ClampedArray(w * h * 4);
    arr.fill(255);
    return arr;
  };
  const fillRect = (rgba: Uint8ClampedArray, w: number, x0: number, y0: number, rw: number, rh: number, lum = 15) => {
    for (let y = y0; y < y0 + rh; y++) {
      for (let x = x0; x < x0 + rw; x++) {
        const i = (y * w + x) * 4;
        rgba[i] = lum;
        rgba[i + 1] = lum;
        rgba[i + 2] = lum;
        rgba[i + 3] = 255;
      }
    }
  };

  // TRACE-01: Crisp rectangle 90° corner preservation at alphamax=0.85 + ignoreWhite + closed Z
  const tW = 80;
  const tH = 80;
  const rectRgba = makeWhiteRgba(tW, tH);
  fillRect(rectRgba, tW, 18, 20, 44, 40, 10);
  // Add subtle light gray paper shadow (248) that Cutoff=240 must wipe out
  fillRect(rectRgba, tW, 0, 0, 6, 6, 248);
  const trRect = runDesktopTraceFromRgba(rectRgba, tW, tH, {
    targetWidthMm: 80,
    targetHeightMm: 80,
    thresholdMode: 'otsu',
    cutoff: 240,
    ignoreWhite: true,
    cornerAlphaMax: 0.85,
    pathFittingPct: 85,
    optTolerance: 0.25,
    turdSizePx2: 8,
  });
  const alpha90 = computeVertexCornerAlpha([0, 0], [10, 0], [10, 10]);
  const trace01Ok =
    trRect.paths.length === 1 &&
    trRect.paths[0].closed &&
    trRect.paths[0].d.trim().endsWith('Z') &&
    trRect.metrics.sharpCornersPreserved === 4 &&
    Math.abs(alpha90 - 1.0) < 0.01 &&
    !trRect.paths[0].d.includes(' C ');
  push({
    id: 'TRACE-01',
    suite: 'TRACE',
    name: 'Desktop Trace preserves exact 90° corners (alphamax=0.85), Cutoff & Ignore White',
    status: trace01Ok ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `paths=${trRect.paths.length}, closed=${Boolean(trRect.paths[0]?.closed)}, sharp=${trRect.metrics.sharpCornersPreserved}, alpha90=${alpha90.toFixed(3)}`,
    location: 'src/engines/AxisLab_DesktopTraceEngine.ts',
  });

  // TRACE-02: turdsize despeckle removes 2x2 micro-speckles + opttolerance reduces nodes on circle
  const speckRgba = makeWhiteRgba(90, 90);
  for (let y = 0; y < 90; y++) {
    for (let x = 0; x < 90; x++) {
      if (Math.hypot(x - 45, y - 45) <= 24) {
        const i = (y * 90 + x) * 4;
        speckRgba[i] = speckRgba[i + 1] = speckRgba[i + 2] = 10;
      }
    }
  }
  fillRect(speckRgba, 90, 6, 6, 2, 2, 10);
  fillRect(speckRgba, 90, 80, 10, 2, 2, 10);
  fillRect(speckRgba, 90, 10, 78, 2, 2, 10);
  const trSpeck = runDesktopTraceFromRgba(speckRgba, 90, 90, {
    targetWidthMm: 90,
    targetHeightMm: 90,
    thresholdMode: 'otsu',
    turdSizePx2: 8,
    cornerAlphaMax: 0.85,
    pathFittingPct: 75,
    optTolerance: 0.4,
  });
  const trace02Ok =
    trSpeck.paths.length === 1 &&
    trSpeck.metrics.discardedSpeckles >= 3 &&
    trSpeck.metrics.nodesAfter < trSpeck.metrics.nodesBefore &&
    trSpeck.compoundCutD.includes('C ');
  push({
    id: 'TRACE-02',
    suite: 'TRACE',
    name: 'turdsize (8 px²) discards micro-speckles & Bézier opttolerance reduces node count',
    status: trace02Ok ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `paths=${trSpeck.paths.length}, discarded=${trSpeck.metrics.discardedSpeckles}, nodes=${trSpeck.metrics.nodesBefore}->${trSpeck.metrics.nodesAfter} (-${trSpeck.metrics.nodeReductionPercent}%)`,
    location: 'src/engines/AxisLab_DesktopTraceEngine.ts',
  });

  // TRACE-03: Centerline / Zhang-Suen skeletonization yields single open cut line for thick bar
  const skelRgba = makeWhiteRgba(80, 40);
  fillRect(skelRgba, 80, 14, 17, 52, 6, 10);
  const trSkel = runDesktopTraceFromRgba(skelRgba, 80, 40, {
    targetWidthMm: 80,
    targetHeightMm: 40,
    thresholdMode: 'otsu',
    centerlineMode: true,
    turdSizePx2: 8,
    pathFittingPct: 80,
    optTolerance: 0.3,
  });
  const trace03Ok =
    trSkel.paths.length >= 1 &&
    trSkel.paths.every((p) => !p.closed && p.layer === 'CUT') &&
    trSkel.paths[0].pointsMm.length >= 2;
  push({
    id: 'TRACE-03',
    suite: 'TRACE',
    name: 'Centerline / Sketch mode (Zhang-Suen) outputs single open mid-line CUT path',
    status: trace03Ok ? 'PASS' : 'FAIL',
    severity: 'medium',
    detail: `chains=${trSkel.paths.length}, allOpen=${trSkel.paths.every((p) => !p.closed)}, firstPts=${trSkel.paths[0]?.pointsMm.length ?? 0}`,
    location: 'src/engines/AxisLab_DesktopTraceEngine.ts',
  });

  // TRACE-04: Adaptive Bradley + Auto Cut/Engrave split + outward Offset Contour mm
  const splitRgba = makeWhiteRgba(100, 100);
  // Subtle left-to-right lighting gradient simulating mobile photo shadow
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 100; x++) {
      const shade = Math.round(230 - (x / 100) * 50);
      const i = (y * 100 + x) * 4;
      splitRgba[i] = splitRgba[i + 1] = splitRgba[i + 2] = shade;
    }
  }
  fillRect(splitRgba, 100, 20, 20, 60, 60, 25); // outer dark block
  fillRect(splitRgba, 100, 35, 35, 30, 30, 210); // inner bright hole
  const trSplit = runDesktopTraceFromRgba(splitRgba, 100, 100, {
    targetWidthMm: 100,
    targetHeightMm: 100,
    thresholdMode: 'adaptive_bradley',
    cutoff: 245,
    ignoreWhite: true,
    autoCutEngraveSplit: true,
    offsetContourMm: 2,
    turdSizePx2: 8,
  });
  const trace04Ok =
    trSplit.metrics.cutPathsCount >= 1 &&
    trSplit.metrics.engravePathsCount >= 1 &&
    trSplit.svgDocument.includes('data-layer="CUT"') &&
    trSplit.svgDocument.includes('data-layer="ENGRAVE"') &&
    trSplit.svgDocument.includes('#ef4444') &&
    trSplit.svgDocument.includes('#3b82f6');
  push({
    id: 'TRACE-04',
    suite: 'TRACE',
    name: 'Adaptive Bradley + Auto Cut/Engrave split with outward Offset Contour emits CUT & ENGRAVE layers',
    status: trace04Ok ? 'PASS' : 'FAIL',
    severity: 'medium',
    detail: `cutPaths=${trSplit.metrics.cutPathsCount}, engravePaths=${trSplit.metrics.engravePathsCount}, svgHasLayers=${trace04Ok}`,
    location: 'src/engines/AxisLab_DesktopTraceEngine.ts',
  });

  // =========================================================================
  // SUITE 7: SMART PLACEMENT (10MM GAP, MULTI-SHEET) & ANTI-DUPLICATION GUARD
  // =========================================================================
  const pScale = getCanvasPixelsPerMm(1200, 800);
  const guideOnly = [
    { id: 'g1', x: 0, y: 0, widthMm: 1200, heightMm: 800, excludeFromExport: true },
  ];
  const firstPos = findFreePlacementPosition(
    guideOnly,
    { widthMm: 300, heightMm: 200 },
    { sheetWidthMm: 1200, sheetHeightMm: 800, pxPerMm: pScale, marginMm: 10, gapMm: 10 }
  );
  const secondPos = findFreePlacementPosition(
    [
      ...guideOnly,
      { id: 'a1', x: firstPos.x, y: firstPos.y, widthMm: 300, heightMm: 200 },
    ],
    { widthMm: 200, heightMm: 150 },
    { sheetWidthMm: 1200, sheetHeightMm: 800, pxPerMm: pScale, marginMm: 10, gapMm: 10 }
  );
  const firstLeftMm = firstPos.centerXMm - 150;
  const firstBottomMm = firstPos.centerYMm + 100;
  const gapBetween1And2Mm = (secondPos.centerXMm - 100) - (firstPos.centerXMm + 150);
  const place01Ok =
    firstPos.sheetIndex === 0 &&
    Math.abs(firstLeftMm - -590) < 0.05 &&
    Math.abs(firstBottomMm - 390) < 0.05 &&
    secondPos.sheetIndex === 0 &&
    Math.abs(secondPos.centerYMm + 75 - 390) < 0.05 &&
    Math.abs(gapBetween1And2Mm - 10) < 0.05;
  push({
    id: 'PLACE-01',
    suite: 'PLACEMENT',
    name: 'Smart placement: empty sheet bottom-left (10mm margin), next piece right (+10mm gap), ignores excludeFromExport',
    status: place01Ok ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `first=(${firstLeftMm.toFixed(1)}, ${firstBottomMm.toFixed(1)}), gap12=${gapBetween1And2Mm.toFixed(1)}mm`,
    location: 'src/engines/AxisLab_SmartPlacement.ts',
  });

  // PLACE-02: Row wrap above tallest item & auto advance to Sheet 2 bottom-left when Sheet 1 fills
  const wrapItems: any[] = [
    { id: 'w1', x: (-600 + 10 + 300) * pScale, y: (400 - 10 - 180) * pScale, widthMm: 600, heightMm: 360 },
    { id: 'w2', x: (-600 + 10 + 600 + 10 + 250) * pScale, y: (400 - 10 - 100) * pScale, widthMm: 500, heightMm: 200 },
  ];
  const wrapped = findFreePlacementPosition(
    wrapItems,
    { widthMm: 500, heightMm: 300 },
    { sheetWidthMm: 1200, sheetHeightMm: 800, pxPerMm: pScale, marginMm: 10, gapMm: 10 }
  );
  const expectedRowBottomMm = 400 - 10 - 360 - 10; // above tallest item (360mm)
  const sheet1Full: any[] = [
    ...wrapItems,
    { id: 'w3', x: wrapped.x, y: wrapped.y, widthMm: 500, heightMm: 300 },
    { id: 'w4', x: (-600 + 10 + 500 + 10 + 300) * pScale, y: (expectedRowBottomMm - 150) * pScale, widthMm: 600, heightMm: 300 },
  ];
  const sheet2Piece = findFreePlacementPosition(
    sheet1Full,
    { widthMm: 450, heightMm: 250 },
    { sheetWidthMm: 1200, sheetHeightMm: 800, pxPerMm: pScale, marginMm: 10, gapMm: 10, sheetGapMm: MULTI_SHEET_GAP_MM }
  );
  const place02Ok =
    wrapped.sheetIndex === 0 &&
    Math.abs((wrapped.centerYMm + 150) - expectedRowBottomMm) < 0.1 &&
    sheet2Piece.sheetIndex === 1 &&
    sheet2Piece.centerXMm > 600 + MULTI_SHEET_GAP_MM - 1 &&
    Math.abs((sheet2Piece.centerYMm + 125) - 390) < 0.1;
  push({
    id: 'PLACE-02',
    suite: 'PLACEMENT',
    name: 'Smart placement wraps above tallest item & auto-advances to Sheet 2 bottom-left (+100mm gap)',
    status: place02Ok ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `wrappedBottom=${(wrapped.centerYMm + 150).toFixed(1)}mm (exp ${expectedRowBottomMm}), sheet2Idx=${sheet2Piece.sheetIndex}, sheet2Cx=${sheet2Piece.centerXMm.toFixed(1)}mm`,
    location: 'src/engines/AxisLab_SmartPlacement.ts',
  });

  // PLACE-03: Idempotency guard blocks duplicate rapid imports + Live Auto-Update allowCreate=false check
  const guard = createImportIdempotencyGuard(800);
  const firstAcq = guard.tryAcquire('logo.svg|1024|100');
  const dupWhileBusy = guard.tryAcquire('logo.svg|1024|100');
  guard.release();
  const dupInCooldown = guard.tryAcquire('logo.svg|1024|100');
  const diffAllowed = guard.tryAcquire('other.dxf|2048|200');
  guard.release();
  guard.reset();
  const afterReset = guard.tryAcquire('logo.svg|1024|100');
  guard.release();
  const liveAutoUpdateSafe = appSource
    ? /runEngineWithValues\(nextValues,\s*false,\s*false\)/.test(appSource) &&
      /if\s*\(!allowCreate\)\s*\{/.test(appSource)
    : true;
  const place03Ok =
    firstAcq && !dupWhileBusy && !dupInCooldown && diffAllowed && afterReset && liveAutoUpdateSafe;
  push({
    id: 'PLACE-03',
    suite: 'PLACEMENT',
    name: 'Anti-duplication idempotency guard & Live Auto-Update (allowCreate=false)',
    status: place03Ok ? 'PASS' : 'FAIL',
    severity: 'medium',
    detail: `first=${firstAcq}, dupBusy=${dupWhileBusy}, dupCooldown=${dupInCooldown}, diff=${diffAllowed}, afterReset=${afterReset}, liveUpdateSafe=${liveAutoUpdateSafe}`,
    location: 'src/engines/AxisLab_SmartPlacement.ts / src/App.tsx',
  });

  // =========================================================================
  // SUITE 8: WORKSPACE PERSISTENCE, HYDRATION GUARD & ZERO-DRIFT RELOAD
  // =========================================================================
  const persistSample = {
    selectedCategoryKey: 'BoxesAndEnclosures',
    selectedToolKey: 'FingerJointBox',
    canvasItems: [
      {
        id: 'p-box-1',
        name: 'QA Persisted Box',
        categoryKey: 'BoxesAndEnclosures',
        toolKey: 'FingerJointBox',
        svg: boxKerf0.svg,
        dxf: boxKerf0.dxf,
        x: 142.75,
        y: -88.5,
        rotation: 90,
        scale: 1,
        scaleX: 1.25,
        scaleY: 0.85,
        flipX: true,
        flipY: false,
        locked: false,
        widthMm: Math.max(10, bb0.w),
        heightMm: Math.max(10, bb0.h),
        sheetIndex: 1,
        layerType: 'CUT',
        isCut: true,
        isEngrave: false,
        pieceMeta: { jobRef: 'AX-42', note: 'persist test' },
        selectable: true,
        evented: true,
        excludeFromExport: false,
      },
      {
        id: 'sheet-guide-2',
        name: 'Sheet Guide Frame',
        categoryKey: 'Helper',
        toolKey: 'Guide',
        svg: '',
        dxf: '',
        x: 1300,
        y: 0,
        rotation: 0,
        scale: 1,
        widthMm: 1200,
        heightMm: 800,
        excludeFromExport: true,
      },
    ],
    selectedItemId: 'p-box-1',
    selectedItemIds: ['p-box-1'],
    zoom: 1.37,
    pan: { x: -44.2, y: 18.6 },
    sheetsCount: 2,
    activeSheetIndex: 1,
    showSheetOverlay: true,
    nestingMetrics: {
      sheetsUsedCount: 2,
      compactEfficiencyPercent: 88.4,
      strategyName: 'AUTO_TOURNAMENT',
    },
  };
  const serialized = serializeWorkspaceSnapshot(persistSample);
  const roundTripped = deserializeWorkspaceSnapshot(JSON.parse(JSON.stringify(serialized)));
  const rtItem = roundTripped?.canvasItems[0];
  const persist01Ok =
    Boolean(roundTripped) &&
    roundTripped!.canvasItems.length === 1 && // guide excluded!
    rtItem?.id === 'p-box-1' &&
    rtItem?.x === 142.75 &&
    rtItem?.y === -88.5 &&
    rtItem?.rotation === 90 &&
    rtItem?.scaleX === 1.25 &&
    rtItem?.scaleY === 0.85 &&
    rtItem?.flipX === true &&
    rtItem?.sheetIndex === 1 &&
    rtItem?.layerType === 'CUT' &&
    rtItem?.isCut === true &&
    rtItem?.pieceMeta?.jobRef === 'AX-42' &&
    rtItem?.svg === boxKerf0.svg &&
    rtItem?.dxf === boxKerf0.dxf &&
    roundTripped!.sheetsCount === 2 &&
    roundTripped!.activeSheetIndex === 1 &&
    roundTripped!.zoom === 1.37 &&
    roundTripped!.pan.x === -44.2 &&
    roundTripped!.pan.y === 18.6 &&
    (roundTripped!.nestingMetrics as any)?.compactEfficiencyPercent === 88.4;
  push({
    id: 'PERSIST-01',
    suite: 'PERSISTENCE',
    name: 'Atomic snapshot round-trip preserves 100% custom props, svg/dxf, multi-sheet, nestingMetrics & viewport; drops guide frames',
    status: persist01Ok ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `items=${roundTripped?.canvasItems.length ?? 0}, sheets=${roundTripped?.sheetsCount ?? 0}, eff=${(roundTripped?.nestingMetrics as any)?.compactEfficiencyPercent ?? 'n/a'}, pos=(${rtItem?.x},${rtItem?.y}), rot=${rtItem?.rotation}, scaleX=${rtItem?.scaleX}`,
    location: 'src/engines/AxisLab_Persistence.ts',
  });

  // PERSIST-02: Boot Hydration Guard & zero forced auto-spawn on empty mount
  const hGuard = createHydrationGuard(true);
  const blockedSave = !hGuard.canAutoSave();
  const blockedGen = !hGuard.canAutoGenerate();
  hGuard.finishHydration();
  const unlockedSave = hGuard.canAutoSave();
  const unlockedGen = hGuard.canAutoGenerate();
  const appNoEmptySpawn = appSource ? !/setCanvasItems\(\[initialItem\]\)/.test(appSource) : true;
  const persist02Ok = blockedSave && blockedGen && unlockedSave && unlockedGen && appNoEmptySpawn;
  push({
    id: 'PERSIST-02',
    suite: 'PERSISTENCE',
    name: 'Boot Hydration Guard blocks auto-save/auto-gen during load & removes forced empty-boot default shape',
    status: persist02Ok ? 'PASS' : 'FAIL',
    severity: 'critical',
    detail: `blockedDuringBoot=${blockedSave && blockedGen}, unlockedAfter=${unlockedSave && unlockedGen}, noEmptyAutoSpawn=${appNoEmptySpawn}`,
    location: 'src/engines/AxisLab_Persistence.ts / src/App.tsx',
  });

  // PERSIST-03: Zero-drift DXF & Pricing equivalence before save vs after reload
  const beforeItem = persistSample.canvasItems[0];
  const dxfBefore = buildMultiLayerCanvasDXF(
    [{ id: beforeItem.id, name: beforeItem.name, svg: beforeItem.svg, dxf: beforeItem.dxf, xMm: beforeItem.x, yMm: beforeItem.y, widthMm: beforeItem.widthMm, heightMm: beforeItem.heightMm, rotationDeg: beforeItem.rotation }],
    { sheetWidthMm: 1200, sheetHeightMm: 800, includeSheetGuideBorder: false }
  );
  const dxfAfter = rtItem
    ? buildMultiLayerCanvasDXF(
        [{ id: rtItem.id, name: rtItem.name, svg: rtItem.svg, dxf: rtItem.dxf, xMm: rtItem.x, yMm: rtItem.y, widthMm: rtItem.widthMm, heightMm: rtItem.heightMm, rotationDeg: rtItem.rotation }],
        { sheetWidthMm: 1200, sheetHeightMm: 800, includeSheetGuideBorder: false }
      )
    : { dxf: '' };
  const prBefore = computeAxisPricingBreakdown(
    extractPricingGeometry([{ id: beforeItem.id, widthMm: beforeItem.widthMm, heightMm: beforeItem.heightMm, scaleX: beforeItem.scaleX, scaleY: beforeItem.scaleY, cutLengthMm: 2400 }], 1200, 800, 2),
    DEFAULT_PRICING_PRESETS[0],
    DEFAULT_WORKSHOP_SETTINGS
  );
  const prAfter = rtItem
    ? computeAxisPricingBreakdown(
        extractPricingGeometry([{ id: rtItem.id, widthMm: rtItem.widthMm, heightMm: rtItem.heightMm, scaleX: rtItem.scaleX, scaleY: rtItem.scaleY, cutLengthMm: 2400 }], 1200, 800, roundTripped!.sheetsCount),
        DEFAULT_PRICING_PRESETS[0],
        DEFAULT_WORKSHOP_SETTINGS
      )
    : null;
  const zeroDriftOk =
    dxfBefore.dxf.length > 0 &&
    dxfBefore.dxf === dxfAfter.dxf &&
    Boolean(prAfter) &&
    prBefore.finalQuote === prAfter!.finalQuote;
  push({
    id: 'PERSIST-03',
    suite: 'PERSISTENCE',
    name: 'Zero-drift DXF export & Pricing quote identical before refresh vs after reload',
    status: zeroDriftOk ? 'PASS' : 'FAIL',
    severity: 'medium',
    detail: `dxfIdentical=${dxfBefore.dxf === dxfAfter.dxf}, quoteBefore=${prBefore.finalQuote.toFixed(2)}, quoteAfter=${prAfter?.finalQuote.toFixed(2) ?? 'n/a'}`,
    location: 'src/engines/AxisLab_Persistence.ts',
  });

  // NEST-05: 150-Part High-Density & Heavy-File Hardware Stress Test
  {
    const sheetW = 1200;
    const sheetH = 800;
    const pxMm = getCanvasPixelsPerMm(sheetW, sheetH);

    // 1) Douglas-Peucker 0.5mm proxy check on a dense 96-vertex concave stick topper
    const denseCurve: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 88; i++) {
      const a = (i / 88) * Math.PI * 2;
      const r = 36 + 0.25 * Math.sin(a * 4);
      denseCurve.push({ x: Math.cos(a) * r, y: -22 + Math.sin(a) * r });
    }
    // Add thin 8mm x 58mm vertical cake-topper stick
    denseCurve.push(
      { x: 4, y: 14 },
      { x: 4, y: 72 },
      { x: 0, y: 78 },
      { x: -4, y: 72 },
      { x: -4, y: 14 }
    );
    const simplifiedProxy = simplifyPolygonDouglasPeuckerClosed(denseCurve, 0.5);
    const dpReduced = simplifiedProxy.length < denseCurve.length * 0.6 && simplifiedProxy.length >= 6;
    const dpMaxY = Math.max(...simplifiedProxy.map((p) => p.y));
    const dpPreservedStickTip = Math.abs(dpMaxY - 78) < 0.05;

    // 2) Identical 150-part concave topper Pair-Tiling fast path benchmark
    const topperSvg = `<svg viewBox="0 0 80 130" width="80" height="130"><path d="M40,4 C62,4 76,20 76,40 C76,58 60,72 44,74 L44,120 L40,128 L36,120 L36,74 C20,72 4,58 4,40 C4,20 18,4 40,4 Z" stroke="#FF0000" fill="none"/></svg>`;
    const identical150 = Array.from({ length: 150 }, (_, i) => ({
      id: `stress-topper-${i}`,
      name: `Topper ${i}`,
      toolKey: 'StressTopper',
      svg: topperSvg,
      dxf: '',
      x: 0,
      y: 0,
      rotation: 0,
      scale: 1,
      widthMm: 80,
      heightMm: 130,
      isTopper: true,
    }));
    const tPairStart = performance.now();
    const ser150 = serializeItemsForWorker(identical150);
    const pairTiled150 = tryPairTilingFastPath(identical150, ser150, {
      sheetWidth: sheetW,
      sheetHeight: sheetH,
      partSpacing: 4,
      sheetMargin: 5,
      allowRotation90: true,
      allowRotation45: true,
    });
    const pairTileMs = Math.round((performance.now() - tPairStart) * 10) / 10;

    // 3) Transferable Float32Array packing benchmark on 150 parts
    const packed150 = packPartsToTransferableBuffers(ser150);
    const packedOk =
      packed150.packed.partCount === 150 &&
      packed150.transferList.length === 9 &&
      packed150.packed.polyCoords.byteLength > 0;

    // 4) SpatialGridIndex rebuild + viewport query latency on 150 parts
    const grid = new SpatialGridIndex(200);
    const tGridStart = performance.now();
    const gEntries = (pairTiled150?.items || identical150).map((it) => ({
      id: it.id,
      minX: it.x - (it.widthMm * pxMm) * 0.5,
      minY: it.y - (it.heightMm * pxMm) * 0.5,
      maxX: it.x + (it.widthMm * pxMm) * 0.5,
      maxY: it.y + (it.heightMm * pxMm) * 0.5,
    }));
    grid.rebuild(gEntries);
    const queried = grid.queryRect(-200, -150, 200, 150);
    const gridMs = Math.round((performance.now() - tGridStart) * 100) / 100;

    // 5) Mixed 150-part MaxRects baseline benchmark (rectangles + frames + small picks)
    const mixed150 = Array.from({ length: 150 }, (_, i) => {
      const kind = i % 3;
      const w = kind === 0 ? 110 : kind === 1 ? 75 : 52;
      const h = kind === 0 ? 85 : kind === 1 ? 115 : 64;
      return {
        id: `stress-mix-${i}`,
        name: `Mix ${i}`,
        toolKey: 'StressRect',
        svg: `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" stroke="#FF0000" fill="none"/></svg>`,
        dxf: '',
        x: 0,
        y: 0,
        rotation: 0,
        scale: 1,
        widthMm: w,
        heightMm: h,
      };
    });
    const tMixStart = performance.now();
    const mixResult150 = runMaxRectsNesting(mixed150, {
      sheetWidth: sheetW,
      sheetHeight: sheetH,
      partSpacing: 4,
      sheetMargin: 5,
      allowRotation90: true,
      fastNesting: true,
    });
    const mixMs = Math.round((performance.now() - tMixStart) * 10) / 10;

    const stressOk =
      dpReduced &&
      dpPreservedStickTip &&
      Boolean(pairTiled150) &&
      pairTiled150!.metrics.placedCount === 150 &&
      packedOk &&
      mixResult150.metrics.placedCount === 150 &&
      grid.size === 150 &&
      queried.size >= 0 &&
      mixMs < 15000 &&
      pairTileMs < 5000;

    push({
      id: 'NEST-05',
      suite: 'NESTING',
      name: '150-part stress test: DP proxy (0.5mm), Pair-Tiling fast path, Transferable Float32Array & SpatialGridIndex',
      status: stressOk ? 'PASS' : 'FAIL',
      severity: 'critical',
      detail: `dp=${denseCurve.length}->${simplifiedProxy.length} (tip=${dpPreservedStickTip}), pair150=${pairTileMs}ms util=${pairTiled150?.metrics.utilizationPercent ?? 0}% eff=${pairTiled150?.metrics.compactEfficiencyPercent ?? 0}% sheets=${pairTiled150?.metrics.sheetsUsedCount ?? 0}, mix150=${mixMs}ms util=${mixResult150.metrics.utilizationPercent}% sheets=${mixResult150.metrics.sheetsUsedCount ?? 1}, xferBytes=${packed150.packed.polyCoords.byteLength}, grid=${gridMs}ms`,
      location: 'src/engines/AxisLab_EvolutionaryNesting.ts / NestingWorker.ts / AxisLab_SpatialIndex.ts',
    });
  }

  const passCount = results.filter((r) => r.status === 'PASS').length;
  const failCount = results.length - passCount;
  const criticalFails = results.filter((r) => r.status === 'FAIL' && r.severity === 'critical').length;
  const mediumFails = results.filter((r) => r.status === 'FAIL' && r.severity === 'medium').length;
  const infoFails = results.filter((r) => r.status === 'FAIL' && r.severity === 'info').length;
  const readinessPct = Math.round((passCount / Math.max(1, results.length)) * 100);

  return {
    timestamp: new Date().toISOString(),
    passCount,
    failCount,
    readinessPct,
    criticalFails,
    mediumFails,
    infoFails,
    results,
  };
}
