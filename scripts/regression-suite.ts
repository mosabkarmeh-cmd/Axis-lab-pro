import { CategoriesConfig } from '../src/engines/AxisLab_CategoryRegistry_Final_3D.ts';
import {
  executeAxisLabEngine,
  buildMultiLayerCanvasDXF,
  parseDxfPolylines,
} from '../src/engines/AxisLab_AllEngines.ts';
import {
  runMaxRectsNesting,
  getCanvasPixelsPerMm,
  decomposeItemIntoIndividualParts,
} from '../src/engines/AxisLab_NestingEngine.ts';
import { runLaserPreflightCheck } from '../src/engines/AxisLab_PreflightEngine.ts';
import {
  stitchOpenPolylines,
  normalizeAndOrderCutPaths,
  computeTotalRapidTravelMm,
} from '../src/engines/AxisLab_LaserPathOptimizer.ts';
import { parseAndValidateBackupJson } from '../src/engines/AxisLab_BackupRecovery.ts';
import {
  convertDxfToLightBurnXml,
  validateLightBurnXml,
} from '../src/engines/AxisLab_LightBurnExporter.ts';

import { MULTI_SHEET_GAP_MM } from '../src/engines/AxisLab_SheetConstants.ts';

const BAD_TOKENS = /\bNaN\b|\bInfinity\b|-Infinity|\bundefined\b|\[object Object\]/;
const SHEET_W_MM = 1200;
const SHEET_H_MM = 800;
const SHEET_MARGIN_MM = 5;
const PART_SPACING_MM = 4;
const SHEET_PITCH_MM = SHEET_W_MM + MULTI_SHEET_GAP_MM;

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

function checkDxfStructure(dxf: string, label: string): string[] {
  const errs: string[] = [];
  if (!dxf.includes('AC1009')) errs.push(`${label}:missing-AC1009`);
  if (!dxf.includes('HEADER') || !dxf.includes('TABLES') || !dxf.includes('ENTITIES')) {
    errs.push(`${label}:missing-sections`);
  }
  if (!dxf.trim().endsWith('EOF')) errs.push(`${label}:missing-EOF`);
  if (BAD_TOKENS.test(dxf)) errs.push(`${label}:dxf-bad-token`);

  const lines = dxf.split(/\r?\n/);
  let polyCount = 0;
  let seqEndCount = 0;
  let badBulge = 0;
  let nonFinite = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    if (code === '0' && val === 'POLYLINE') polyCount++;
    if (code === '0' && val === 'SEQEND') seqEndCount++;
    if (code === '42') {
      const b = Number(val);
      if (!Number.isFinite(b) || Math.abs(b) > 10) badBulge++;
    }
    if (code === '10' || code === '20' || code === '30') {
      if (!Number.isFinite(Number(val))) nonFinite++;
    }
  }
  if (polyCount !== seqEndCount) errs.push(`${label}:unbalanced-POLYLINE(${polyCount}!=${seqEndCount})`);
  if (badBulge > 0) errs.push(`${label}:bad-bulge(${badBulge})`);
  if (nonFinite > 0) errs.push(`${label}:nonfinite-coord(${nonFinite})`);
  return errs;
}

function buildParams(tool: any, mode: 'default' | 'min' | 'max'): Record<string, any> {
  const vals: Record<string, any> = {};
  for (const p of tool.params || []) {
    if (p.type === 'range' || p.type === 'number') {
      if (mode === 'min' && Number.isFinite(Number(p.min))) vals[p.id] = Number(p.min);
      else if (mode === 'max' && Number.isFinite(Number(p.max))) vals[p.id] = Number(p.max);
      else vals[p.id] = p.val ?? p.min ?? 50;
    } else {
      vals[p.id] = p.val ?? '';
    }
  }
  return vals;
}

function main() {
  const t0 = Date.now();
  const scalePx = getCanvasPixelsPerMm(SHEET_W_MM, SHEET_H_MM);
  const failures: string[] = [];
  const uniqueSvgFingerprints = new Set<string>();
  const realSizedItems: any[] = [];
  const oversizedDefaultTools: string[] = [];

  let totalTools = 0;
  let defaultPassed = 0;
  let stressMinPassed = 0;
  let stressMaxPassed = 0;
  let rotTested = 0;
  let rotPassed = 0;
  let totalRawPolys = 0;
  let degenerateCutCount = 0;
  let zeroAreaClosedCut = 0;
  let boxDecompChecked = 0;
  let boxDecompParts = 0;

  for (const [catKey, cat] of Object.entries(CategoriesConfig) as [string, any][]) {
    for (const [toolKey, tool] of Object.entries(cat.tools) as [string, any][]) {
      totalTools++;
      const label = `${catKey}/${toolKey}`;

      for (const mode of ['default', 'min', 'max'] as const) {
        try {
          const params = buildParams(tool, mode);
          const out = executeAxisLabEngine(toolKey, tool.engine, params);
          const svg = typeof out === 'string' ? out : out?.svg || '';
          const rawDxf = typeof out === 'object' ? out?.dxf || '' : '';

          if (!svg || !svg.includes('<svg') || !svg.includes('</svg>')) {
            failures.push(`${label}[${mode}]:invalid-svg`);
            continue;
          }
          if (BAD_TOKENS.test(svg)) {
            failures.push(`${label}[${mode}]:svg-bad-token`);
            continue;
          }
          if (rawDxf && BAD_TOKENS.test(rawDxf)) {
            failures.push(`${label}[${mode}]:rawDxf-bad-token`);
            continue;
          }

          const vbMatch = svg.match(/viewBox=["']([^"']+)["']/i);
          if (vbMatch) {
            const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
            if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n)) || parts[2] <= 0 || parts[3] <= 0) {
              failures.push(`${label}[${mode}]:bad-viewBox(${vbMatch[1]})`);
              continue;
            }
          }

          let wMm = 120;
          let hMm = 100;
          const rawPolys = rawDxf ? parseDxfPolylines(rawDxf) : [];
          if (rawPolys.length > 0) {
            let x0 = Infinity;
            let y0 = Infinity;
            let x1 = -Infinity;
            let y1 = -Infinity;
            for (const pl of rawPolys) {
              const bb = polyBBox(pl.points || []);
              if (Number.isFinite(bb.x0)) {
                if (bb.x0 < x0) x0 = bb.x0;
                if (bb.x1 > x1) x1 = bb.x1;
                if (bb.y0 < y0) y0 = bb.y0;
                if (bb.y1 > y1) y1 = bb.y1;
              }
              if (mode === 'default' && String(pl.layer || '').toUpperCase() === 'CUT') {
                if (!pl.points || pl.points.length < 2 || (bb.w < 0.01 && bb.h < 0.01)) {
                  degenerateCutCount++;
                  failures.push(`${label}:degenerate-cut-poly`);
                }
                if (pl.closed && pl.points.length >= 3) {
                  let area = 0;
                  for (let k = 0; k < pl.points.length; k++) {
                    const a = pl.points[k];
                    const b = pl.points[(k + 1) % pl.points.length];
                    area += a[0] * b[1] - b[0] * a[1];
                  }
                  if (Math.abs(area * 0.5) < 0.01) {
                    zeroAreaClosedCut++;
                    failures.push(`${label}:zero-area-cut-poly`);
                  }
                }
              }
            }
            if (Number.isFinite(x0) && x1 > x0 && y1 > y0) {
              wMm = Math.max(10, x1 - x0);
              hMm = Math.max(10, y1 - y0);
            }
          }

          // Export on a sheet sized to contain the part's true physical dimensions
          const expW = Math.max(SHEET_W_MM, Math.ceil(wMm + 100));
          const expH = Math.max(SHEET_H_MM, Math.ceil(hMm + 100));
          const exp = buildMultiLayerCanvasDXF(
            [
              {
                id: toolKey,
                title: tool.name || toolKey,
                svg,
                dxf: rawDxf,
                x: 0,
                y: 0,
                widthMm: wMm,
                heightMm: hMm,
                rotationDeg: 0,
              },
            ],
            { sheetWidthMm: expW, sheetHeightMm: expH, includeSheetGuideBorder: true }
          );

          const structErrs = checkDxfStructure(exp.dxf, `${label}[${mode}]`);
          if (structErrs.length > 0) {
            failures.push(...structErrs);
            continue;
          }

          if (mode === 'default') {
            defaultPassed++;
            totalRawPolys += rawPolys.length;
            uniqueSvgFingerprints.add(`${svg.length}:${svg.slice(0, 120)}:${svg.slice(-80)}`);
            if (wMm > SHEET_W_MM - 20 || hMm > SHEET_H_MM - 20) {
              oversizedDefaultTools.push(`${label}(${Math.round(wMm)}x${Math.round(hMm)}mm)`);
            }
            const item = {
              id: `r-${totalTools}`,
              toolKey,
              categoryKey: catKey,
              title: tool.name || toolKey,
              svg,
              dxf: rawDxf,
              x: 0,
              y: 0,
              width: wMm * scalePx,
              height: hMm * scalePx,
              widthMm: wMm,
              heightMm: hMm,
              scale: 1,
              rotation: 0,
            };
            realSizedItems.push(item);

            if (/BoxesAndEnclosures/i.test(catKey)) {
              const parts = decomposeItemIntoIndividualParts(item as any);
              boxDecompChecked++;
              boxDecompParts += parts.length;
              if (parts.length === 0) failures.push(`${label}:decomp-empty`);
            }

            if (totalTools % 3 === 0) {
              for (const rot of [90, 270]) {
                rotTested++;
                const rexp = buildMultiLayerCanvasDXF(
                  [
                    {
                      id: `${toolKey}-r${rot}`,
                      title: tool.name || toolKey,
                      svg,
                      dxf: rawDxf,
                      x: 0,
                      y: 0,
                      widthMm: wMm,
                      heightMm: hMm,
                      rotationDeg: rot,
                    },
                  ],
                  {
                    sheetWidthMm: Math.max(SHEET_W_MM, Math.ceil(Math.max(wMm, hMm) + 120)),
                    sheetHeightMm: Math.max(SHEET_H_MM, Math.ceil(Math.max(wMm, hMm) + 120)),
                    includeSheetGuideBorder: true,
                  }
                );
                const rErrs = checkDxfStructure(rexp.dxf, `${label}[rot${rot}]`);
                if (rErrs.length === 0) rotPassed++;
                else failures.push(...rErrs);
              }
            }
          } else if (mode === 'min') {
            stressMinPassed++;
          } else {
            stressMaxPassed++;
          }
        } catch (err: any) {
          failures.push(`${label}[${mode}]:throw:${err?.message || err}`);
        }
      }
    }
  }

  // Multi-sheet nesting across ALL 79 real-sized generators
  const nested = runMaxRectsNesting(realSizedItems as any, {
    sheetWidth: SHEET_W_MM,
    sheetHeight: SHEET_H_MM,
    margin: SHEET_MARGIN_MM,
    partSpacing: PART_SPACING_MM,
    allowRotation: true,
  });

  const sheetGroups = new Map<number, any[]>();
  for (const it of nested.items as any[]) {
    const xMm = it.x / scalePx;
    const sIdx = Math.max(0, Math.round((xMm + SHEET_W_MM / 2) / SHEET_PITCH_MM - 0.5));
    if (!sheetGroups.has(sIdx)) sheetGroups.set(sIdx, []);
    sheetGroups.get(sIdx)!.push({
      ...it,
      localXMm: xMm - sIdx * SHEET_PITCH_MM,
      localYMm: it.y / scalePx,
    });
  }

  let totalAabbOverlaps = 0;
  let totalAabbOob = 0;
  let totalPreflightOverlaps = 0;
  let totalPreflightOob = 0;
  let totalPreflightSelf = 0;
  let totalPreflightThin = 0;
  let totalPreflightTight = 0;
  let totalPreflightTiny = 0;
  let minGapMm = Infinity;
  const sheetReport: any[] = [];

  for (const [sIdx, sItems] of [...sheetGroups.entries()].sort((a, b) => a[0] - b[0])) {
    let aabbOvl = 0;
    let aabbOob = 0;
    for (let i = 0; i < sItems.length; i++) {
      const a = sItems[i];
      const ar = Math.round(a.rotation || 0) % 180 !== 0;
      const aw = (ar ? a.heightMm : a.widthMm) * (a.scale ?? 1);
      const ah = (ar ? a.widthMm : a.heightMm) * (a.scale ?? 1);
      if (
        a.localXMm - aw / 2 < -SHEET_W_MM / 2 + SHEET_MARGIN_MM - 0.5 ||
        a.localXMm + aw / 2 > SHEET_W_MM / 2 - SHEET_MARGIN_MM + 0.5 ||
        a.localYMm - ah / 2 < -SHEET_H_MM / 2 + SHEET_MARGIN_MM - 0.5 ||
        a.localYMm + ah / 2 > SHEET_H_MM / 2 - SHEET_MARGIN_MM + 0.5
      ) {
        aabbOob++;
      }
      for (let j = i + 1; j < sItems.length; j++) {
        const b = sItems[j];
        const br = Math.round(b.rotation || 0) % 180 !== 0;
        const bw = (br ? b.heightMm : b.widthMm) * (b.scale ?? 1);
        const bh = (br ? b.widthMm : b.heightMm) * (b.scale ?? 1);
        const ox = Math.min(a.localXMm + aw / 2, b.localXMm + bw / 2) - Math.max(a.localXMm - aw / 2, b.localXMm - bw / 2);
        const oy = Math.min(a.localYMm + ah / 2, b.localYMm + bh / 2) - Math.max(a.localYMm - ah / 2, b.localYMm - bh / 2);
        if (ox > 0.15 && oy > 0.15) {
          aabbOvl++;
        } else {
          const gap = Math.hypot(Math.max(0, -ox), Math.max(0, -oy));
          if (gap < minGapMm) minGapMm = gap;
        }
      }
    }
    totalAabbOverlaps += aabbOvl;
    totalAabbOob += aabbOob;

    const aud = runLaserPreflightCheck(
      sItems.map((it) => ({
        ...it,
        x: it.localXMm * scalePx,
        y: it.localYMm * scalePx,
        width: it.widthMm * scalePx,
        height: it.heightMm * scalePx,
        rotation: it.rotation || 0,
      })) as any,
      {
        sheetWidthMm: SHEET_W_MM,
        sheetHeightMm: SHEET_H_MM,
        sheetMarginMm: SHEET_MARGIN_MM,
        partSpacingMm: 3.5,
        minWallMm: 1.8,
      } as any
    );
    totalPreflightOverlaps += aud.counts.overlaps;
    totalPreflightOob += aud.counts.outOfBounds;
    totalPreflightSelf += aud.counts.selfIntersections;
    totalPreflightThin += aud.counts.thinWalls;
    totalPreflightTight += aud.counts.tightClearances;
    totalPreflightTiny += aud.counts.tinyDetails;

    if (aabbOvl > 0 || aabbOob > 0 || aud.counts.overlaps > 0 || aud.counts.outOfBounds > 0) {
      failures.push(
        `sheet-${sIdx + 1}:aabbOvl=${aabbOvl},aabbOob=${aabbOob},pfOvl=${aud.counts.overlaps},pfOob=${aud.counts.outOfBounds}`
      );
    }

    sheetReport.push({
      sheet: sIdx + 1,
      parts: sItems.length,
      aabbOvl,
      aabbOob,
      preflightScore: aud.score,
      preflightOvl: aud.counts.overlaps,
      preflightOob: aud.counts.outOfBounds,
    });
  }

  // Combined multi-sheet DXF export of all nested parts
  const combinedExp = buildMultiLayerCanvasDXF(
    (nested.items as any[]).map((it) => ({
      id: it.id,
      title: it.title,
      svg: it.svg,
      dxf: it.dxf,
      x: it.x / scalePx,
      y: it.y / scalePx,
      widthMm: it.widthMm,
      heightMm: it.heightMm,
      rotationDeg: it.rotation || 0,
      scaleX: it.scaleX ?? 1,
      scaleY: it.scaleY ?? 1,
    })),
    { sheetWidthMm: SHEET_W_MM, sheetHeightMm: SHEET_H_MM, includeSheetGuideBorder: true }
  );
  const combinedStructErrs = checkDxfStructure(combinedExp.dxf, 'ALL_79_COMBINED_DXF');
  failures.push(...combinedStructErrs);

  // LightBurn .lbrn2 XML export verification on combined multi-sheet DXF
  const lbOut = convertDxfToLightBurnXml(combinedExp.dxf, {
    sheetWidthMm: SHEET_W_MM,
    sheetHeightMm: SHEET_H_MM,
    layerSettings: {
      cutPowerPct: 75,
      cutSpeedMmS: 15,
      cutKerfMm: 0.15,
      scorePowerPct: 34,
      scoreSpeedMmS: 90,
      engravePowerPct: 23,
      engraveSpeedMmS: 180,
    },
    projectNotes: 'Regression suite combined export',
  });
  const lbCheck = validateLightBurnXml(lbOut.xml);
  if (!lbCheck.ok || lbCheck.shapes === 0 || lbCheck.cutSettings !== 4) {
    failures.push(
      `lightburn:invalid(ok=${lbCheck.ok},shapes=${lbCheck.shapes},cutSettings=${lbCheck.cutSettings},err=${lbCheck.error || ''})`
    );
  }
  if (/c0x1c0y1/.test(lbOut.xml)) {
    failures.push('lightburn:invalid-control-point');
  }

  // LaserPathOptimizer invariants
  const stitchRes = stitchOpenPolylines(
    [
      { layer: 'CUT', closed: false, points: [[0, 0], [50, 0]] },
      { layer: 'CUT', closed: false, points: [[50, 50], [0, 50]] },
      { layer: 'CUT', closed: false, points: [[50, 0], [50, 50]] },
      { layer: 'CUT', closed: false, points: [[0, 50], [0, 0]] },
    ] as any,
    0.25
  );
  const stitchOk = stitchRes.polylines.length === 1 && Boolean(stitchRes.polylines[0]?.closed);
  if (!stitchOk) failures.push('optimizer:stitch-loop-failed');

  const ordered = normalizeAndOrderCutPaths([
    { layer: 'CUT', closed: true, points: [[0, 0], [100, 0], [100, 100], [0, 100]] },
    { layer: 'CUT', closed: true, points: [[20, 20], [80, 20], [80, 80], [20, 80]] },
    { layer: 'SCORE', closed: true, points: [[10, 10], [90, 10], [90, 90], [10, 90]] },
    { layer: 'ENGRAVE', closed: true, points: [[30, 30], [70, 30], [70, 70], [30, 70]] },
  ] as any);
  const orderSeq = ordered.map((p: any) => p.layer).join('->');
  const orderOk = orderSeq === 'ENGRAVE->SCORE->CUT->CUT';
  if (!orderOk) failures.push(`optimizer:bad-order(${orderSeq})`);

  const scattered = Array.from({ length: 16 }, (_, idx) => {
    const x = (idx * 173) % 900;
    const y = (idx * 257) % 600;
    return {
      layer: 'CUT',
      closed: true,
      points: [[x, y], [x + 30, y], [x + 30, y + 30], [x, y + 30]] as [number, number][],
    };
  });
  const travelBefore = computeTotalRapidTravelMm(scattered as any);
  const travelAfter = computeTotalRapidTravelMm(normalizeAndOrderCutPaths(scattered as any) as any);
  const travelSavedPct = Number(((1 - travelAfter / Math.max(1, travelBefore)) * 100).toFixed(1));

  // Backup validator invariants
  const bFull = parseAndValidateBackupJson(
    JSON.stringify({
      format: 'AxisLab_FullBackup',
      version: 1,
      exportedAt: new Date().toISOString(),
      workspace: { canvasItems: [{ id: 'a' }] },
      archiveItems: [],
    })
  );
  const bLegacy = parseAndValidateBackupJson(
    JSON.stringify({
      format: 'AxisLab_ProgramArchive',
      version: 1,
      items: [{ id: 'old-1', svg: '<svg></svg>' }],
    })
  );
  const bBad = parseAndValidateBackupJson('{broken');
  const backupOk =
    bFull.ok && bFull.kind === 'full' && bLegacy.ok && bLegacy.kind === 'legacy-archive' && !bBad.ok;
  if (!backupOk) failures.push('backup:validation-failed');

  const summary = {
    durationMs: Date.now() - t0,
    totalTools,
    uniqueSvgOutputs: uniqueSvgFingerprints.size,
    defaultPassed,
    stressMinPassed,
    stressMaxPassed,
    rotTested,
    rotPassed,
    totalRawPolys,
    degenerateCutCount,
    zeroAreaClosedCut,
    boxDecompChecked,
    boxDecompParts,
    oversizedDefaultTools,
    nesting: {
      totalParts: nested.items.length,
      sheetsUsed: nested.metrics.sheetsUsedCount,
      compactEfficiencyPct: nested.metrics.compactEfficiencyPercent,
      utilizationPct: nested.metrics.utilizationPercent,
      minGapMm: Number.isFinite(minGapMm) ? Number(minGapMm.toFixed(2)) : null,
      totalAabbOverlaps,
      totalAabbOob,
      totalPreflightOverlaps,
      totalPreflightOob,
      totalPreflightSelf,
      totalPreflightThin,
      totalPreflightTight,
      totalPreflightTiny,
      sheetReport,
    },
    combinedDxfBytes: combinedExp.dxf.length,
    lightBurn: {
      ok: lbCheck.ok,
      bytes: lbOut.xml.length,
      shapes: lbCheck.shapes,
      cutSettings: lbCheck.cutSettings,
      countsByProcess: lbOut.countsByProcess,
    },
    optimizer: { stitchOk, orderSeq, travelSavedPct },
    backupOk,
    totalFailures: failures.length,
    failures,
  };

  console.log(JSON.stringify(summary, null, 2));
  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

main();
