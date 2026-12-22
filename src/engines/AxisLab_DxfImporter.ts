import { convertPathsToDXF } from './AxisLab_AllEngines';

export interface ParsedDxfPolyline {
  layer: 'CUT' | 'SCORE' | 'ENGRAVE';
  points: [number, number][];
  closed: boolean;
}

export interface DxfImportResult {
  fileName: string;
  svg: string;
  dxf: string;
  widthMm: number;
  heightMm: number;
  partsCount: number;
  cutPathLengthMm: number;
  polylines: ParsedDxfPolyline[];
  cutCount: number;
  scoreCount: number;
  engraveCount: number;
  unsupportedEntities?: Record<string, number>;
  unsupportedTotalCount?: number;
  unsupportedSummaryLabels?: string[];
}

export const DXF_UNSUPPORTED_ENTITY_LABELS: Record<string, string> = {
  TEXT: 'نصوص غير مفرغة (TEXT)',
  MTEXT: 'نصوص متعددة الأسطر (MTEXT)',
  ARCTEXT: 'نصوص قوسية (ARCTEXT)',
  RTEXT: 'نصوص تفاعلية (RTEXT)',
  ATTDEF: 'تعريف خصائص نصية (ATTDEF)',
  ATTRIB: 'سمات نصية (ATTRIB)',
  HATCH: 'تهشير وتعبئة لونية (HATCH)',
  MPOLYGON: 'مضلعات مهشرة (MPOLYGON)',
  SOLID: 'تعبئة صلبة ثنائية الأبعاد (SOLID)',
  TRACE: 'شريط تعبئة سميك (TRACE)',
  WIPEOUT: 'قناع تغطية (WIPEOUT)',
  DIMENSION: 'خطوط أبعاد هندسية (DIMENSION)',
  LEADER: 'مؤشرات وأسهم توضيحية (LEADER)',
  MLEADER: 'مؤشرات متعددة (MLEADER)',
  TOLERANCE: 'رموز تفاوت هندسي (TOLERANCE)',
  INSERT: 'بلوكات مجمعة غير مفككة (INSERT/BLOCK)',
  MINSERT: 'مصفوفة بلوكات (MINSERT)',
  IMAGE: 'صورة نقطية مدمجة (IMAGE)',
  UNDERLAY: 'ملف مرجعي مدمج (UNDERLAY)',
  PDFUNDERLAY: 'ملف PDF مدمج (PDFUNDERLAY)',
  OLEFRAME: 'كائن خارجي مدمج (OLEFRAME)',
  OLE2FRAME: 'كائن خارجي مدمج (OLE2FRAME)',
  '3DFACE': 'أوجه ثلاثية الأبعاد (3DFACE)',
  '3DSOLID': 'مجسم ثلاثي الأبعاد (3DSOLID)',
  MESH: 'شبكة ثلاثية الأبعاد (MESH)',
  REGION: 'منطقة مصمتة (REGION)',
  BODY: 'كتلة مجسمة (BODY)',
  SURFACE: 'سطح ثلاثي الأبعاد (SURFACE)',
  POINT: 'نقاط منفردة (POINT)',
  XLINE: 'خطوط إنشاء لا نهائية (XLINE)',
  RAY: 'أشعة إنشاء (RAY)',
  MLINE: 'خطوط متوازية مزدوجة (MLINE)',
  HELIX: 'مسار حلزوني ثلاثي الأبعاد (HELIX)',
  SHAPE: 'رموز أشكال خارجية (SHAPE)',
};

const STRUCTURAL_DXF_TOKENS = new Set<string>([
  'SECTION',
  'ENDSEC',
  'EOF',
  'TABLE',
  'ENDTAB',
  'BLOCK',
  'ENDBLK',
  'VERTEX',
  'SEQEND',
  'DICTIONARY',
  'ACDBDICTIONARYWDFLT',
  'APPID',
  'DIMSTYLE',
  'LAYER',
  'LTYPE',
  'STYLE',
  'UCS',
  'VIEW',
  'VPORT',
  'VIEWPORT',
  'BLOCK_RECORD',
  'LAYOUT',
  'MATERIAL',
  'VISUALSTYLE',
  'MLINESTYLE',
  'GROUP',
  'SCALE',
  'TABLESTYLE',
  'CELLSTYLEMAP',
  'OBJECT_PTR',
  'ACDBPLACEHOLDER',
  'XRECORD',
  'SORTENTSTABLE',
  'IDBUFFER',
  'SPATIAL_FILTER',
  'IMAGEDEF',
  'IMAGEDEF_REACTOR',
  'RASTERVARIABLES',
  'WIPEOUTVARIABLES',
  'DICTIONARYVAR',
  'FIELD',
  'DATATABLE',
  'SUN',
  'LIGHT',
  'MLEADSTYLE',
  'MLEADERSTYLE',
]);

export function formatUnsupportedDxfEntityLabel(entityType: string): string {
  const upper = (entityType || '').toUpperCase().trim();
  return DXF_UNSUPPORTED_ENTITY_LABELS[upper] || `عنصر غير مدعوم (${upper})`;
}

interface DxfPair {
  code: number;
  value: string;
}

function tokenizeDxf(rawText: string): DxfPair[] {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const pairs: DxfPair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const codeStr = lines[i].trim();
    if (!codeStr) continue;
    const code = parseInt(codeStr, 10);
    if (Number.isNaN(code)) continue;
    const value = lines[i + 1].trim();
    pairs.push({ code, value });
  }
  return pairs;
}

function classifyDxfEntityLayer(
  layerName: string,
  aciColor: number
): 'CUT' | 'SCORE' | 'ENGRAVE' {
  const upper = (layerName || '').toUpperCase();
  if (
    upper.includes('ENG') ||
    upper.includes('ETCH') ||
    upper.includes('RASTER') ||
    upper.includes('GRAV') ||
    aciColor === 3 ||
    aciColor === 2
  ) {
    return 'ENGRAVE';
  }
  if (
    upper.includes('SCR') ||
    upper.includes('SCORE') ||
    upper.includes('MARK') ||
    upper.includes('FOLD') ||
    upper.includes('TEXT') ||
    aciColor === 5 ||
    aciColor === 4
  ) {
    return 'SCORE';
  }
  return 'CUT';
}

function bulgeToArcPoints(
  p1: [number, number],
  p2: [number, number],
  bulge: number
): [number, number][] {
  if (Math.abs(bulge) < 1e-5) return [p2];
  const chordDx = p2[0] - p1[0];
  const chordDy = p2[1] - p1[1];
  const chordLen = Math.hypot(chordDx, chordDy);
  if (chordLen < 1e-6) return [p2];

  const includedAngle = 4 * Math.atan(bulge);
  const radius = chordLen / (2 * Math.sin(Math.abs(includedAngle) / 2));
  const midX = (p1[0] + p2[0]) * 0.5;
  const midY = (p1[1] + p2[1]) * 0.5;
  const apothem = radius * Math.cos(includedAngle / 2);
  const sign = bulge >= 0 ? 1 : -1;
  const normalX = (-chordDy / chordLen) * sign;
  const normalY = (chordDx / chordLen) * sign;
  const cx = midX + normalX * apothem;
  const cy = midY + normalY * apothem;

  const startAngle = Math.atan2(p1[1] - cy, p1[0] - cx);
  const steps = Math.max(4, Math.min(24, Math.ceil(Math.abs(includedAngle) / (Math.PI / 18))));
  const pts: [number, number][] = [];
  for (let s = 1; s <= steps; s++) {
    const ang = startAngle + (includedAngle * s) / steps;
    pts.push([cx + radius * Math.cos(ang), cy + radius * Math.sin(ang)]);
  }
  return pts;
}

export function buildSvgAndDxfFromPolylines(
  rawPolylines: ParsedDxfPolyline[],
  options?: {
    targetWidthMm?: number;
    overrideLayer?: 'AUTO' | 'CUT' | 'SCORE' | 'ENGRAVE';
    addOuterFrame?: boolean;
  }
): Omit<DxfImportResult, 'fileName'> {
  if (!rawPolylines || rawPolylines.length === 0) {
    const fallbackW = options?.targetWidthMm || 100;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100" width="100mm" height="100mm"><rect x="-45" y="-45" width="90" height="90" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" /></svg>`,
      dxf: convertPathsToDXF([
        {
          layer: 'CUT',
          points: [
            [-45, -45],
            [45, -45],
            [45, 45],
            [-45, 45],
          ],
          closed: true,
        },
      ]),
      widthMm: fallbackW,
      heightMm: fallbackW,
      partsCount: 1,
      cutPathLengthMm: fallbackW * 4,
      polylines: [],
      cutCount: 1,
      scoreCount: 0,
      engraveCount: 0,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const poly of rawPolylines) {
    for (const [x, y] of poly.points) {
      if (Number.isFinite(x) && Number.isFinite(y)) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    minX = -50;
    maxX = 50;
    minY = -50;
    maxY = 50;
  }

  const rawW = Math.max(0.5, maxX - minX);
  const rawH = Math.max(0.5, maxY - minY);
  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;

  const scaleFactor =
    options?.targetWidthMm && options.targetWidthMm > 1
      ? options.targetWidthMm / rawW
      : 1;

  const widthMm = Math.max(4, Number((rawW * scaleFactor).toFixed(2)));
  const heightMm = Math.max(4, Number((rawH * scaleFactor).toFixed(2)));

  const normalizedPolylines: ParsedDxfPolyline[] = [];
  let totalLengthMm = 0;
  let cutCount = 0;
  let scoreCount = 0;
  let engraveCount = 0;

  const cutPathsD: string[] = [];
  const scorePathsD: string[] = [];
  const engravePathsD: string[] = [];

  for (const poly of rawPolylines) {
    if (poly.points.length < 2) continue;
    const effectiveLayer: 'CUT' | 'SCORE' | 'ENGRAVE' =
      options?.overrideLayer && options.overrideLayer !== 'AUTO'
        ? options.overrideLayer
        : poly.layer;

    const pts: [number, number][] = poly.points.map(([px, py]) => [
      Number(((px - centerX) * scaleFactor).toFixed(3)),
      Number(((py - centerY) * scaleFactor).toFixed(3)),
    ]);

    for (let i = 0; i < pts.length - 1; i++) {
      totalLengthMm += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    }
    if (poly.closed && pts.length > 2) {
      totalLengthMm += Math.hypot(
        pts[0][0] - pts[pts.length - 1][0],
        pts[0][1] - pts[pts.length - 1][1]
      );
    }

    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${pts[i][0]} ${pts[i][1]}`;
    }
    if (poly.closed) {
      d += ' Z';
    }

    if (effectiveLayer === 'SCORE') {
      scorePathsD.push(d);
      scoreCount++;
    } else if (effectiveLayer === 'ENGRAVE') {
      engravePathsD.push(d);
      engraveCount++;
    } else {
      cutPathsD.push(d);
      cutCount++;
    }

    normalizedPolylines.push({
      layer: effectiveLayer,
      points: pts,
      closed: poly.closed,
    });
  }

  if (options?.addOuterFrame) {
    const pad = 3;
    const fw = Number((widthMm + pad * 2).toFixed(2));
    const fh = Number((heightMm + pad * 2).toFixed(2));
    const fx = Number((-fw / 2).toFixed(2));
    const fy = Number((-fh / 2).toFixed(2));
    const framePts: [number, number][] = [
      [fx, fy],
      [fx + fw, fy],
      [fx + fw, fy + fh],
      [fx, fy + fh],
    ];
    cutPathsD.push(
      `M ${fx} ${fy} L ${fx + fw} ${fy} L ${fx + fw} ${fy + fh} L ${fx} ${fy + fh} Z`
    );
    normalizedPolylines.push({
      layer: 'CUT',
      points: framePts,
      closed: true,
    });
    cutCount++;
    totalLengthMm += (fw + fh) * 2;
  }

  const finalW = options?.addOuterFrame ? Number((widthMm + 6).toFixed(2)) : widthMm;
  const finalH = options?.addOuterFrame ? Number((heightMm + 6).toFixed(2)) : heightMm;
  const margin = Math.max(1.5, Math.min(6, Math.max(finalW, finalH) * 0.02));
  const vbX = Number((-finalW / 2 - margin).toFixed(2));
  const vbY = Number((-finalH / 2 - margin).toFixed(2));
  const vbW = Number((finalW + margin * 2).toFixed(2));
  const vbH = Number((finalH + margin * 2).toFixed(2));

  let svgBody = '';
  if (engravePathsD.length > 0) {
    svgBody += `<path d="${engravePathsD.join(' ')}" fill="none" stroke="#f59e0b" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
  }
  if (scorePathsD.length > 0) {
    svgBody += `<path d="${scorePathsD.join(' ')}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="SCORE" />\n`;
  }
  if (cutPathsD.length > 0) {
    svgBody += `<path d="${cutPathsD.join(' ')}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${finalW}mm" height="${finalH}mm" data-cut-count="${Math.max(1, cutCount)}" data-score-count="${scoreCount}">\n${svgBody}</svg>`;
  const dxf = convertPathsToDXF(normalizedPolylines);

  return {
    svg,
    dxf,
    widthMm: finalW,
    heightMm: finalH,
    partsCount: normalizedPolylines.length,
    cutPathLengthMm: Math.max(4, Math.round(totalLengthMm)),
    polylines: normalizedPolylines,
    cutCount: Math.max(1, cutCount),
    scoreCount,
    engraveCount,
  };
}

export function parseExternalDxfContent(
  rawDxfText: string,
  fileName = 'Imported_Part.dxf'
): DxfImportResult {
  const pairs = tokenizeDxf(rawDxfText);
  const rawPolylines: ParsedDxfPolyline[] = [];
  const unsupportedEntities: Record<string, number> = {};

  // Map layer table ACI colors if defined in TABLES -> LAYER
  const layerColors = new Map<string, number>();
  let inLayerTable = false;
  let currentLayerName = '';
  for (let i = 0; i < pairs.length; i++) {
    const { code, value } = pairs[i];
    if (code === 0 && value === 'LAYER') {
      inLayerTable = true;
      currentLayerName = '';
    } else if (code === 0 && value === 'ENDTAB') {
      inLayerTable = false;
    } else if (inLayerTable) {
      if (code === 2) currentLayerName = value;
      if (code === 62 && currentLayerName) {
        layerColors.set(currentLayerName, Math.abs(parseInt(value, 10) || 7));
      }
    }
  }

  // Parse BLOCK definitions so INSERT entities in ENTITIES can be expanded with transform
  const blockDefinitions = new Map<
    string,
    { baseX: number; baseY: number; polylines: ParsedDxfPolyline[] }
  >();
  {
    let inBlocksSec = false;
    let inBlockDef = false;
    let curBlockName = '';
    let curBaseX = 0;
    let curBaseY = 0;
    let curBlockPolys: ParsedDxfPolyline[] = [];
    let bi = 0;
    while (bi < pairs.length) {
      const bp = pairs[bi];
      if (bp.code === 0 && bp.value === 'SECTION') {
        const next = pairs[bi + 1];
        inBlocksSec = Boolean(next && next.code === 2 && next.value.toUpperCase() === 'BLOCKS');
        bi += 2;
        continue;
      }
      if (bp.code === 0 && bp.value === 'ENDSEC') {
        inBlocksSec = false;
        inBlockDef = false;
        bi++;
        continue;
      }
      if (!inBlocksSec) {
        bi++;
        continue;
      }
      if (bp.code === 0 && bp.value.toUpperCase() === 'BLOCK') {
        inBlockDef = true;
        curBlockName = '';
        curBaseX = 0;
        curBaseY = 0;
        curBlockPolys = [];
        bi++;
        while (bi < pairs.length && pairs[bi].code !== 0) {
          if (pairs[bi].code === 2) curBlockName = pairs[bi].value;
          if (pairs[bi].code === 10) curBaseX = parseFloat(pairs[bi].value) || 0;
          if (pairs[bi].code === 20) curBaseY = parseFloat(pairs[bi].value) || 0;
          bi++;
        }
        continue;
      }
      if (bp.code === 0 && bp.value.toUpperCase() === 'ENDBLK') {
        if (curBlockName && curBlockPolys.length > 0) {
          blockDefinitions.set(curBlockName, {
            baseX: curBaseX,
            baseY: curBaseY,
            polylines: curBlockPolys,
          });
        }
        inBlockDef = false;
        bi++;
        while (bi < pairs.length && pairs[bi].code !== 0) bi++;
        continue;
      }
      if (!inBlockDef || bp.code !== 0) {
        bi++;
        continue;
      }
      const bEnt = bp.value.toUpperCase();
      bi++;
      const bPairs: DxfPair[] = [];
      while (bi < pairs.length && pairs[bi].code !== 0) {
        bPairs.push(pairs[bi]);
        bi++;
      }
      let bLayer = '0';
      let bColor = 0;
      for (const ep of bPairs) {
        if (ep.code === 8) bLayer = ep.value;
        if (ep.code === 62) bColor = Math.abs(parseInt(ep.value, 10) || 0);
      }
      const bCanonLayer = classifyDxfEntityLayer(bLayer, bColor || layerColors.get(bLayer) || 7);
      if (bEnt === 'LINE') {
        let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
        for (const ep of bPairs) {
          if (ep.code === 10) x1 = parseFloat(ep.value) || 0;
          if (ep.code === 20) y1 = parseFloat(ep.value) || 0;
          if (ep.code === 11) x2 = parseFloat(ep.value) || 0;
          if (ep.code === 21) y2 = parseFloat(ep.value) || 0;
        }
        if (Math.hypot(x2 - x1, y2 - y1) > 1e-4) {
          curBlockPolys.push({ layer: bCanonLayer, points: [[x1, y1], [x2, y2]], closed: false });
        }
      } else if (bEnt === 'LWPOLYLINE') {
        let flags = 0;
        const verts: { x: number; y: number; bulge: number }[] = [];
        let cv: { x: number; y: number; bulge: number } | null = null;
        for (const ep of bPairs) {
          if (ep.code === 70) flags = parseInt(ep.value, 10) || 0;
          else if (ep.code === 10) {
            if (cv) verts.push(cv);
            cv = { x: parseFloat(ep.value) || 0, y: 0, bulge: 0 };
          } else if (ep.code === 20 && cv) cv.y = parseFloat(ep.value) || 0;
          else if (ep.code === 42 && cv) cv.bulge = parseFloat(ep.value) || 0;
        }
        if (cv) verts.push(cv);
        if (verts.length >= 2) {
          const closed = (flags & 1) === 1;
          const pts: [number, number][] = [[verts[0].x, verts[0].y]];
          const segCount = closed ? verts.length : verts.length - 1;
          for (let v = 0; v < segCount; v++) {
            const c = verts[v];
            const n = verts[(v + 1) % verts.length];
            for (const ap of bulgeToArcPoints([c.x, c.y], [n.x, n.y], c.bulge)) pts.push(ap);
          }
          curBlockPolys.push({ layer: bCanonLayer, points: pts, closed });
        }
      } else if (bEnt === 'CIRCLE') {
        let cx = 0, cy = 0, r = 0;
        for (const ep of bPairs) {
          if (ep.code === 10) cx = parseFloat(ep.value) || 0;
          if (ep.code === 20) cy = parseFloat(ep.value) || 0;
          if (ep.code === 40) r = parseFloat(ep.value) || 0;
        }
        if (r > 1e-4) {
          const pts: [number, number][] = [];
          for (let s = 0; s < 32; s++) {
            const a = (s / 32) * Math.PI * 2;
            pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
          }
          curBlockPolys.push({ layer: bCanonLayer, points: pts, closed: true });
        }
      }
    }
  }

  // Parse ENTITIES (and BLOCKS fallback if ENTITIES is empty)
  const extractFromSection = (onlyEntitiesSection: boolean) => {
    let inTargetSection = !onlyEntitiesSection;
    let i = 0;

    while (i < pairs.length) {
      const p = pairs[i];
      if (onlyEntitiesSection) {
        if (p.code === 0 && p.value === 'SECTION') {
          const next = pairs[i + 1];
          if (next && next.code === 2 && next.value.toUpperCase() === 'ENTITIES') {
            inTargetSection = true;
            i += 2;
            continue;
          }
        }
        if (inTargetSection && p.code === 0 && p.value === 'ENDSEC') {
          inTargetSection = false;
          i++;
          continue;
        }
        if (!inTargetSection) {
          i++;
          continue;
        }
      } else {
        // Skip HEADER, CLASSES, TABLES, OBJECTS when scanning fallback
        if (p.code === 0 && p.value === 'SECTION') {
          const next = pairs[i + 1];
          const secName = next?.value?.toUpperCase() || '';
          inTargetSection = secName === 'ENTITIES' || secName === 'BLOCKS';
          i += 2;
          continue;
        }
        if (!inTargetSection) {
          i++;
          continue;
        }
      }

      if (p.code !== 0) {
        i++;
        continue;
      }

      const entityType = p.value.toUpperCase();

      if (entityType === 'POLYLINE') {
        let layerName = '0';
        let aciColor = 0;
        let flags = 0;
        i++;
        while (i < pairs.length && pairs[i].code !== 0) {
          if (pairs[i].code === 8) layerName = pairs[i].value;
          if (pairs[i].code === 62) aciColor = Math.abs(parseInt(pairs[i].value, 10) || 0);
          if (pairs[i].code === 70) flags = parseInt(pairs[i].value, 10) || 0;
          i++;
        }
        const verts: { x: number; y: number; bulge: number }[] = [];
        while (i < pairs.length) {
          if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === 'VERTEX') {
            i++;
            let vx = 0;
            let vy = 0;
            let vBulge = 0;
            let vFlags = 0;
            while (i < pairs.length && pairs[i].code !== 0) {
              if (pairs[i].code === 10) vx = parseFloat(pairs[i].value) || 0;
              if (pairs[i].code === 20) vy = parseFloat(pairs[i].value) || 0;
              if (pairs[i].code === 42) vBulge = parseFloat(pairs[i].value) || 0;
              if (pairs[i].code === 70) vFlags = parseInt(pairs[i].value, 10) || 0;
              i++;
            }
            if ((vFlags & 16) === 0) {
              verts.push({ x: vx, y: vy, bulge: vBulge });
            }
          } else if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === 'SEQEND') {
            i++;
            while (i < pairs.length && pairs[i].code !== 0) i++;
            break;
          } else {
            break;
          }
        }
        if (verts.length >= 2) {
          const closed = (flags & 1) === 1;
          const pts: [number, number][] = [[verts[0].x, -verts[0].y]];
          const count = closed ? verts.length : verts.length - 1;
          for (let v = 0; v < count; v++) {
            const curr = verts[v];
            const next = verts[(v + 1) % verts.length];
            const arcPts = bulgeToArcPoints(
              [curr.x, -curr.y],
              [next.x, -next.y],
              -curr.bulge
            );
            for (const ap of arcPts) pts.push(ap);
          }
          const resolvedColor = aciColor || layerColors.get(layerName) || 7;
          rawPolylines.push({
            layer: classifyDxfEntityLayer(layerName, resolvedColor),
            points: pts,
            closed,
          });
        }
        continue;
      }

      // Collect standard single-record entity properties
      i++;
      const entityPairs: DxfPair[] = [];
      while (i < pairs.length && pairs[i].code !== 0) {
        entityPairs.push(pairs[i]);
        i++;
      }

      let layerName = '0';
      let aciColor = 0;
      for (const ep of entityPairs) {
        if (ep.code === 8) layerName = ep.value;
        if (ep.code === 62) aciColor = Math.abs(parseInt(ep.value, 10) || 0);
      }
      const resolvedColor = aciColor || layerColors.get(layerName) || 7;
      const canonicalLayer = classifyDxfEntityLayer(layerName, resolvedColor);

      if (entityType === 'LINE') {
        let x1 = 0,
          y1 = 0,
          x2 = 0,
          y2 = 0;
        for (const ep of entityPairs) {
          if (ep.code === 10) x1 = parseFloat(ep.value) || 0;
          if (ep.code === 20) y1 = parseFloat(ep.value) || 0;
          if (ep.code === 11) x2 = parseFloat(ep.value) || 0;
          if (ep.code === 21) y2 = parseFloat(ep.value) || 0;
        }
        if (Math.hypot(x2 - x1, y2 - y1) > 1e-4) {
          rawPolylines.push({
            layer: canonicalLayer,
            points: [
              [x1, -y1],
              [x2, -y2],
            ],
            closed: false,
          });
        }
      } else if (entityType === 'LWPOLYLINE') {
        let flags = 0;
        const verts: { x: number; y: number; bulge: number }[] = [];
        let currentVert: { x: number; y: number; bulge: number } | null = null;
        for (const ep of entityPairs) {
          if (ep.code === 70) flags = parseInt(ep.value, 10) || 0;
          else if (ep.code === 10) {
            if (currentVert) verts.push(currentVert);
            currentVert = { x: parseFloat(ep.value) || 0, y: 0, bulge: 0 };
          } else if (ep.code === 20 && currentVert) {
            currentVert.y = parseFloat(ep.value) || 0;
          } else if (ep.code === 42 && currentVert) {
            currentVert.bulge = parseFloat(ep.value) || 0;
          }
        }
        if (currentVert) verts.push(currentVert);

        if (verts.length >= 2) {
          const closed =
            (flags & 1) === 1 ||
            (verts.length > 2 &&
              Math.hypot(
                verts[0].x - verts[verts.length - 1].x,
                verts[0].y - verts[verts.length - 1].y
              ) < 0.05);
          const pts: [number, number][] = [[verts[0].x, -verts[0].y]];
          const segCount = closed ? verts.length : verts.length - 1;
          for (let v = 0; v < segCount; v++) {
            const curr = verts[v];
            const next = verts[(v + 1) % verts.length];
            const arcPts = bulgeToArcPoints(
              [curr.x, -curr.y],
              [next.x, -next.y],
              -curr.bulge
            );
            for (const ap of arcPts) pts.push(ap);
          }
          rawPolylines.push({
            layer: canonicalLayer,
            points: pts,
            closed,
          });
        }
      } else if (entityType === 'CIRCLE') {
        let cx = 0,
          cy = 0,
          r = 0;
        for (const ep of entityPairs) {
          if (ep.code === 10) cx = parseFloat(ep.value) || 0;
          if (ep.code === 20) cy = parseFloat(ep.value) || 0;
          if (ep.code === 40) r = parseFloat(ep.value) || 0;
        }
        if (r > 1e-4) {
          const steps = 40;
          const pts: [number, number][] = [];
          for (let s = 0; s < steps; s++) {
            const a = (s / steps) * Math.PI * 2;
            pts.push([cx + r * Math.cos(a), -(cy + r * Math.sin(a))]);
          }
          rawPolylines.push({
            layer: canonicalLayer,
            points: pts,
            closed: true,
          });
        }
      } else if (entityType === 'ARC') {
        let cx = 0,
          cy = 0,
          r = 0,
          startDeg = 0,
          endDeg = 360;
        for (const ep of entityPairs) {
          if (ep.code === 10) cx = parseFloat(ep.value) || 0;
          if (ep.code === 20) cy = parseFloat(ep.value) || 0;
          if (ep.code === 40) r = parseFloat(ep.value) || 0;
          if (ep.code === 50) startDeg = parseFloat(ep.value) || 0;
          if (ep.code === 51) endDeg = parseFloat(ep.value) || 0;
        }
        if (r > 1e-4) {
          let sweepDeg = endDeg - startDeg;
          while (sweepDeg <= 0) sweepDeg += 360;
          const steps = Math.max(6, Math.ceil((sweepDeg / 360) * 40));
          const pts: [number, number][] = [];
          for (let s = 0; s <= steps; s++) {
            const deg = startDeg + (sweepDeg * s) / steps;
            const rad = (deg * Math.PI) / 180;
            pts.push([cx + r * Math.cos(rad), -(cy + r * Math.sin(rad))]);
          }
          rawPolylines.push({
            layer: canonicalLayer,
            points: pts,
            closed: sweepDeg >= 359.9,
          });
        }
      } else if (entityType === 'ELLIPSE') {
        let cx = 0,
          cy = 0,
          mx = 10,
          my = 0,
          ratio = 1,
          startParam = 0,
          endParam = Math.PI * 2;
        for (const ep of entityPairs) {
          if (ep.code === 10) cx = parseFloat(ep.value) || 0;
          if (ep.code === 20) cy = parseFloat(ep.value) || 0;
          if (ep.code === 11) mx = parseFloat(ep.value) || 0;
          if (ep.code === 21) my = parseFloat(ep.value) || 0;
          if (ep.code === 40) ratio = parseFloat(ep.value) || 1;
          if (ep.code === 41) startParam = parseFloat(ep.value) || 0;
          if (ep.code === 42) endParam = parseFloat(ep.value) || Math.PI * 2;
        }
        const majorR = Math.hypot(mx, my);
        const minorR = majorR * ratio;
        const rot = Math.atan2(my, mx);
        if (majorR > 1e-4) {
          let sweep = endParam - startParam;
          if (sweep <= 0) sweep += Math.PI * 2;
          const steps = 40;
          const pts: [number, number][] = [];
          for (let s = 0; s <= steps; s++) {
            const t = startParam + (sweep * s) / steps;
            const lx = majorR * Math.cos(t);
            const ly = minorR * Math.sin(t);
            const wx = cx + lx * Math.cos(rot) - ly * Math.sin(rot);
            const wy = cy + lx * Math.sin(rot) + ly * Math.cos(rot);
            pts.push([wx, -wy]);
          }
          rawPolylines.push({
            layer: canonicalLayer,
            points: pts,
            closed: Math.abs(sweep - Math.PI * 2) < 0.02,
          });
        }
      } else if (entityType === 'SPLINE') {
        let flags = 0;
        const ctrlPts: [number, number][] = [];
        const fitPts: [number, number][] = [];
        let currCtrl: [number, number] | null = null;
        let currFit: [number, number] | null = null;
        for (const ep of entityPairs) {
          if (ep.code === 70) flags = parseInt(ep.value, 10) || 0;
          else if (ep.code === 10) {
            if (currCtrl) ctrlPts.push(currCtrl);
            currCtrl = [parseFloat(ep.value) || 0, 0];
          } else if (ep.code === 20 && currCtrl) {
            currCtrl[1] = -(parseFloat(ep.value) || 0);
          } else if (ep.code === 11) {
            if (currFit) fitPts.push(currFit);
            currFit = [parseFloat(ep.value) || 0, 0];
          } else if (ep.code === 21 && currFit) {
            currFit[1] = -(parseFloat(ep.value) || 0);
          }
        }
        if (currCtrl) ctrlPts.push(currCtrl);
        if (currFit) fitPts.push(currFit);

        const basePts = fitPts.length >= 2 ? fitPts : ctrlPts;
        if (basePts.length >= 2) {
          // Chaikin subdivision for smooth spline approximation
          let smoothPts = basePts.slice();
          for (let pass = 0; pass < 2; pass++) {
            if (smoothPts.length > 250) break;
            const next: [number, number][] = [smoothPts[0]];
            for (let k = 0; k < smoothPts.length - 1; k++) {
              const p0 = smoothPts[k];
              const p1 = smoothPts[k + 1];
              next.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
              next.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
            }
            next.push(smoothPts[smoothPts.length - 1]);
            smoothPts = next;
          }
          rawPolylines.push({
            layer: canonicalLayer,
            points: smoothPts,
            closed: (flags & 1) === 1,
          });
        }
      } else if (entityType === 'INSERT') {
        let blockName = '';
        let insX = 0;
        let insY = 0;
        let scaleX = 1;
        let scaleY = 1;
        let rotDeg = 0;
        for (const ep of entityPairs) {
          if (ep.code === 2) blockName = ep.value;
          if (ep.code === 10) insX = parseFloat(ep.value) || 0;
          if (ep.code === 20) insY = parseFloat(ep.value) || 0;
          if (ep.code === 41) scaleX = parseFloat(ep.value) || 1;
          if (ep.code === 42) scaleY = parseFloat(ep.value) || 1;
          if (ep.code === 50) rotDeg = parseFloat(ep.value) || 0;
        }
        const blk = blockDefinitions.get(blockName);
        if (blk && blk.polylines.length > 0) {
          const rad = (rotDeg * Math.PI) / 180;
          const cosR = Math.cos(rad);
          const sinR = Math.sin(rad);
          for (const bp of blk.polylines) {
            const transformedPts: [number, number][] = bp.points.map(([bx, by]) => {
              const lx = (bx - blk.baseX) * scaleX;
              const ly = (by - blk.baseY) * scaleY;
              const wx = insX + lx * cosR - ly * sinR;
              const wy = insY + lx * sinR + ly * cosR;
              return [wx, -wy];
            });
            rawPolylines.push({
              layer: bp.layer || canonicalLayer,
              points: transformedPts,
              closed: bp.closed,
            });
          }
        } else {
          unsupportedEntities[entityType] = (unsupportedEntities[entityType] || 0) + 1;
        }
      } else if (entityType === 'SOLID' || entityType === '3DFACE') {
        let x0 = 0, y0 = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0;
        let has3 = false;
        for (const ep of entityPairs) {
          if (ep.code === 10) x0 = parseFloat(ep.value) || 0;
          if (ep.code === 20) y0 = parseFloat(ep.value) || 0;
          if (ep.code === 11) x1 = parseFloat(ep.value) || 0;
          if (ep.code === 21) y1 = parseFloat(ep.value) || 0;
          if (ep.code === 12) x2 = parseFloat(ep.value) || 0;
          if (ep.code === 22) y2 = parseFloat(ep.value) || 0;
          if (ep.code === 13) { x3 = parseFloat(ep.value) || 0; has3 = true; }
          if (ep.code === 23) { y3 = parseFloat(ep.value) || 0; has3 = true; }
        }
        const pts: [number, number][] =
          has3 && (Math.hypot(x3 - x2, y3 - y2) > 1e-4)
            ? [[x0, -y0], [x1, -y1], [x3, -y3], [x2, -y2]]
            : [[x0, -y0], [x1, -y1], [x2, -y2]];
        rawPolylines.push({
          layer: canonicalLayer,
          points: pts,
          closed: true,
        });
      } else if (
        entityType &&
        !STRUCTURAL_DXF_TOKENS.has(entityType) &&
        (onlyEntitiesSection || entityType in DXF_UNSUPPORTED_ENTITY_LABELS)
      ) {
        unsupportedEntities[entityType] = (unsupportedEntities[entityType] || 0) + 1;
      }
    }
  };

  extractFromSection(true);
  if (rawPolylines.length === 0) {
    extractFromSection(false);
  }

  const unsupportedTotalCount = Object.values(unsupportedEntities).reduce(
    (sum, count) => sum + count,
    0
  );
  const unsupportedSummaryLabels = Object.entries(unsupportedEntities).map(
    ([type, count]) => `${formatUnsupportedDxfEntityLabel(type)} ×${count}`
  );

  // Stitch connected open LINE segments sharing endpoints within 0.08mm tolerance into continuous paths
  const stitchedPolylines = stitchOpenLineSegments(rawPolylines, 0.08);
  const built = buildSvgAndDxfFromPolylines(stitchedPolylines);

  return {
    fileName,
    ...built,
    unsupportedEntities,
    unsupportedTotalCount,
    unsupportedSummaryLabels,
  };
}

function stitchOpenLineSegments(
  polylines: ParsedDxfPolyline[],
  tolerance = 0.08
): ParsedDxfPolyline[] {
  const closedOrMulti: ParsedDxfPolyline[] = [];
  const openPool: ParsedDxfPolyline[] = [];

  for (const p of polylines) {
    if (p.closed || p.points.length > 16) {
      closedOrMulti.push(p);
    } else if (p.points.length >= 2) {
      openPool.push({
        layer: p.layer,
        points: p.points.map((pt) => [pt[0], pt[1]]),
        closed: false,
      });
    }
  }

  const used = new Array<boolean>(openPool.length).fill(false);
  const tolSq = tolerance * tolerance;
  const distSq = (a: [number, number], b: [number, number]) =>
    (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

  for (let i = 0; i < openPool.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const chain = openPool[i].points.slice();
    const layer = openPool[i].layer;

    let grew = true;
    while (grew) {
      grew = false;
      const head = chain[0];
      const tail = chain[chain.length - 1];

      for (let j = 0; j < openPool.length; j++) {
        if (used[j] || openPool[j].layer !== layer) continue;
        const cand = openPool[j].points;
        const cHead = cand[0];
        const cTail = cand[cand.length - 1];

        if (distSq(tail, cHead) <= tolSq) {
          used[j] = true;
          for (let k = 1; k < cand.length; k++) chain.push(cand[k]);
          grew = true;
          break;
        } else if (distSq(tail, cTail) <= tolSq) {
          used[j] = true;
          for (let k = cand.length - 2; k >= 0; k--) chain.push(cand[k]);
          grew = true;
          break;
        } else if (distSq(head, cTail) <= tolSq) {
          used[j] = true;
          for (let k = cand.length - 2; k >= 0; k--) chain.unshift(cand[k]);
          grew = true;
          break;
        } else if (distSq(head, cHead) <= tolSq) {
          used[j] = true;
          for (let k = 1; k < cand.length; k++) chain.unshift(cand[k]);
          grew = true;
          break;
        }
      }
    }

    let isClosed = false;
    if (chain.length >= 3 && distSq(chain[0], chain[chain.length - 1]) <= tolSq) {
      chain.pop();
      isClosed = true;
    }

    closedOrMulti.push({
      layer,
      points: chain,
      closed: isClosed,
    });
  }

  return closedOrMulti;
}
