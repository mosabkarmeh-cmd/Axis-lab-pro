import {
  DxfExportItemInput,
  buildMultiLayerCanvasDXF,
  parseDxfPolylines,
} from './AxisLab_AllEngines';

export interface LightBurnLayerSettings {
  cutPowerPct: number;
  cutSpeedMmS: number;
  cutKerfMm: number;
  scorePowerPct: number;
  scoreSpeedMmS: number;
  engravePowerPct: number;
  engraveSpeedMmS: number;
}

export interface LightBurnExportOptions {
  sheetWidthMm: number;
  sheetHeightMm: number;
  includeSheetGuideBorder?: boolean;
  layerSettings?: Partial<LightBurnLayerSettings>;
  projectNotes?: string;
}

export interface LightBurnExportResult {
  xml: string;
  shapeCount: number;
  countsByProcess: {
    ENGRAVE: number;
    SCORE: number;
    CUT: number;
    GUIDE: number;
  };
}

function escapeXmlAttr(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function mapLayerToCutIndex(layerName: string): {
  index: number;
  key: 'ENGRAVE' | 'SCORE' | 'CUT' | 'GUIDE';
} {
  const up = String(layerName || 'CUT').toUpperCase();
  if (up.includes('ENGRAVE') || up.includes('FILL') || up.includes('ETCH') || up.includes('MARK')) {
    return { index: 0, key: 'ENGRAVE' };
  }
  if (up.includes('SCORE') || up.includes('CREASE') || up.includes('FOLD')) {
    return { index: 1, key: 'SCORE' };
  }
  if (up.includes('GUIDE') || up.includes('FRAME') || up.includes('SHEET')) {
    return { index: 3, key: 'GUIDE' };
  }
  return { index: 2, key: 'CUT' };
}

function buildCutSettingBlock(
  index: number,
  name: string,
  priority: number,
  speedMmS: number,
  powerPct: number,
  doOutput: boolean,
  kerfMm = 0,
  isScan = false
): string {
  const p = Math.max(0, Math.min(100, Number(powerPct) || 0));
  const s = Math.max(0.1, Number(speedMmS) || 10);
  const k = Math.max(0, Number(kerfMm) || 0);
  const typeAttr = isScan ? 'Scan' : 'Cut';
  return [
    `    <CutSetting type="${typeAttr}">`,
    `        <index Value="${index}"/>`,
    `        <name Value="${escapeXmlAttr(name)}"/>`,
    `        <maxPower Value="${p.toFixed(1)}"/>`,
    `        <minPower Value="${Math.max(0, p * (isScan ? 0.65 : 0.85)).toFixed(1)}"/>`,
    `        <speed Value="${s.toFixed(1)}"/>`,
    `        <priority Value="${priority}"/>`,
    `        <doOutput Value="${doOutput ? 1 : 0}"/>`,
    ...(k > 0 ? [`        <kerf Value="${k.toFixed(3)}"/>`] : []),
    `        <numPasses Value="1"/>`,
    `    </CutSetting>`,
  ].join('\n');
}

function fmt(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  return v.toFixed(3).replace(/\.?0+$/, '') || '0';
}

export function convertDxfToLightBurnXml(
  dxfContent: string,
  options: LightBurnExportOptions
): LightBurnExportResult {
  const sheetW = Math.max(10, Number(options.sheetWidthMm) || 1200);
  const sheetH = Math.max(10, Number(options.sheetHeightMm) || 800);

  const ls: LightBurnLayerSettings = {
    cutPowerPct: options.layerSettings?.cutPowerPct ?? 75,
    cutSpeedMmS: options.layerSettings?.cutSpeedMmS ?? 15,
    cutKerfMm: options.layerSettings?.cutKerfMm ?? 0.15,
    scorePowerPct: options.layerSettings?.scorePowerPct ?? 34,
    scoreSpeedMmS: options.layerSettings?.scoreSpeedMmS ?? 90,
    engravePowerPct: options.layerSettings?.engravePowerPct ?? 23,
    engraveSpeedMmS: options.layerSettings?.engraveSpeedMmS ?? 180,
  };

  const polylines = parseDxfPolylines(dxfContent);
  const countsByProcess = { ENGRAVE: 0, SCORE: 0, CUT: 0, GUIDE: 0 };
  const shapeBlocks: string[] = [];

  const halfW = sheetW * 0.5;
  const halfH = sheetH * 0.5;

  for (const poly of polylines) {
    const pts = poly.points || [];
    if (pts.length < 2) continue;

    const cleanPts: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const px = Number(pts[i][0]);
      const py = Number(pts[i][1]);
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      if (cleanPts.length > 0) {
        const prev = cleanPts[cleanPts.length - 1];
        if (Math.hypot(px - prev[0], py - prev[1]) < 0.002) continue;
      }
      cleanPts.push([px + halfW, halfH + py]);
    }
    if (cleanPts.length < 2) continue;

    let isClosed = Boolean(poly.closed) && cleanPts.length >= 3;
    if (isClosed) {
      const first = cleanPts[0];
      const last = cleanPts[cleanPts.length - 1];
      if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.005) {
        cleanPts.pop();
      }
      if (cleanPts.length < 3) isClosed = false;
    }

    const mapped = mapLayerToCutIndex(poly.layer);
    countsByProcess[mapped.key]++;

    const vertParts: string[] = [];
    for (let i = 0; i < cleanPts.length; i++) {
      const [x, y] = cleanPts[i];
      vertParts.push(`V${fmt(x)} ${fmt(y)}`);
    }

    const primParts: string[] = [];
    const segCount = isClosed ? cleanPts.length : cleanPts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const next = (i + 1) % cleanPts.length;
      primParts.push(`L${i} ${next}`);
    }

    shapeBlocks.push(
      [
        `    <Shape Type="Path" CutIndex="${mapped.index}">`,
        `        <XForm>1 0 0 1 0 0</XForm>`,
        `        <VertList>${vertParts.join('')}</VertList>`,
        `        <PrimList>${primParts.join('')}</PrimList>`,
        `    </Shape>`,
      ].join('\n')
    );
  }

  const cutSettings = [
    buildCutSettingBlock(0, 'ENGRAVE', 0, ls.engraveSpeedMmS, ls.engravePowerPct, true, 0, true),
    buildCutSettingBlock(1, 'SCORE', 1, ls.scoreSpeedMmS, ls.scorePowerPct, true, 0, false),
    buildCutSettingBlock(2, 'CUT', 2, ls.cutSpeedMmS, ls.cutPowerPct, true, ls.cutKerfMm, false),
    buildCutSettingBlock(3, 'GUIDE', 3, 200, 0, false, 0, false),
  ].join('\n');

  const notesText = escapeXmlAttr(
    options.projectNotes || `Exported by Axis Lab Pro (${sheetW}x${sheetH}mm)`
  );

  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<LightBurnProject AppVersion="1.6.00" FormatVersion="1" MaterialHeight="0" MirrorX="False" MirrorY="False">`,
    `    <Thumbnail Source=""/>`,
    `    <VariableText>`,
    `        <Start Value="0"/>`,
    `        <End Value="999"/>`,
    `        <Current Value="0"/>`,
    `        <Increment Value="1"/>`,
    `        <AutoAdvance Value="0"/>`,
    `    </VariableText>`,
    `    <UIPrefs>`,
    `        <Optimize_ByLayer Value="1"/>`,
    `        <Optimize_ByGroup Value="0"/>`,
    `        <Optimize_InnerToOuter Value="1"/>`,
    `        <Optimize_RemoveOverlaps Value="1"/>`,
    `    </UIPrefs>`,
    `    <Notes ShowOnLoad="0" Notes="${notesText}"/>`,
    cutSettings,
    shapeBlocks.join('\n'),
    `</LightBurnProject>`,
  ].join('\n');

  return {
    xml,
    shapeCount: shapeBlocks.length,
    countsByProcess,
  };
}

export function buildLightBurnProjectXML(
  items: DxfExportItemInput[],
  options: LightBurnExportOptions
): LightBurnExportResult {
  const sheetW = Math.max(10, Number(options.sheetWidthMm) || 1200);
  const sheetH = Math.max(10, Number(options.sheetHeightMm) || 800);
  const dxfOut = buildMultiLayerCanvasDXF(items, {
    sheetWidthMm: sheetW,
    sheetHeightMm: sheetH,
    includeSheetGuideBorder: options.includeSheetGuideBorder ?? true,
  });
  return convertDxfToLightBurnXml(dxfOut.dxf, options);
}

export function validateLightBurnXml(xml: string): { ok: boolean; error?: string; shapes: number; cutSettings: number } {
  if (!xml.includes('<LightBurnProject') || !xml.includes('</LightBurnProject>')) {
    return { ok: false, error: 'Missing LightBurnProject root element', shapes: 0, cutSettings: 0 };
  }
  if (/\bNaN\b|\bInfinity\b|-Infinity|\bundefined\b/.test(xml)) {
    return { ok: false, error: 'Non-finite token found in LightBurn XML', shapes: 0, cutSettings: 0 };
  }
  const openShapes = (xml.match(/<Shape\s/g) || []).length;
  const closeShapes = (xml.match(/<\/Shape>/g) || []).length;
  const openCut = (xml.match(/<CutSetting\s/g) || []).length;
  const closeCut = (xml.match(/<\/CutSetting>/g) || []).length;
  if (openShapes !== closeShapes) {
    return { ok: false, error: `Unbalanced Shape tags: ${openShapes} != ${closeShapes}`, shapes: openShapes, cutSettings: openCut };
  }
  if (openCut !== closeCut) {
    return { ok: false, error: `Unbalanced CutSetting tags: ${openCut} != ${closeCut}`, shapes: openShapes, cutSettings: openCut };
  }
  return { ok: true, shapes: openShapes, cutSettings: openCut };
}
