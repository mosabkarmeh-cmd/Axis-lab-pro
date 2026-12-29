/**
 * AXIS LAB PRO - New Sector Parametric Shapes Engine
 * يضيف 22 شكلاً وتصميماً بارامترياً جديداً موزعة على كافة القطاعات التسعة
 * كل مخرج يدعم طبقات الليزر القياسية (CUT / SCORE / ENGRAVE) وتصدير SVG + DXF دقيق 1:1
 */

export interface SectorEngineOutput {
  svg: string;
  dxf: string;
  widthMm: number;
  heightMm: number;
  partsCount: number;
  cutPathLengthMm: number;
}

type LayerType = 'CUT' | 'SCORE' | 'ENGRAVE';
type Pt = [number, number];

interface DxfEntry {
  layer: LayerType;
  points: Pt[];
  closed?: boolean;
}

const LAYER_STYLE: Record<LayerType, { stroke: string; width: string }> = {
  CUT: { stroke: '#ef4444', width: '0.35' },
  SCORE: { stroke: '#3b82f6', width: '0.3' },
  ENGRAVE: { stroke: '#eab308', width: '0.3' },
};

function escXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : '0';
}

function ptsToPath(pts: Pt[], closed = true): string {
  if (pts.length === 0) return '';
  let d = `M ${fmt(pts[0][0])} ${fmt(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${fmt(pts[i][0])} ${fmt(pts[i][1])}`;
  }
  return closed ? `${d} Z` : d;
}

function pathLen(pts: Pt[], closed = true): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  if (closed && pts.length > 2) {
    len += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
  }
  return len;
}

function regularPolyPts(cx: number, cy: number, r: number, sides: number, rotRad = -Math.PI / 2): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotRad + (i * Math.PI * 2) / sides;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function starPolyPts(cx: number, cy: number, rOuter: number, rInner: number, points: number, rotRad = -Math.PI / 2): Pt[] {
  const pts: Pt[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = rotRad + (i * Math.PI * 2) / total;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function circlePts(cx: number, cy: number, r: number, steps = 48): Pt[] {
  return regularPolyPts(cx, cy, r, steps, 0);
}

function roundedRectPts(x: number, y: number, w: number, h: number, r: number, segs = 6): Pt[] {
  const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  if (rr <= 0.1) {
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  }
  const pts: Pt[] = [];
  const corners: Array<[number, number, number]> = [
    [x + w - rr, y + rr, -Math.PI / 2],
    [x + w - rr, y + h - rr, 0],
    [x + rr, y + h - rr, Math.PI / 2],
    [x + rr, y + rr, Math.PI],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let s = 0; s <= segs; s++) {
      const a = a0 + (s / segs) * (Math.PI / 2);
      pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
    }
  }
  return pts;
}

function toDxf(entries: DxfEntry[]): string {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const entityLines: string[] = [];
  const layerColors: Record<string, number> = { CUT: 1, SCORE: 5, ENGRAVE: 7, GUIDE: 3 };
  const usedLayers = new Set<string>(['CUT', 'SCORE', 'ENGRAVE']);

  for (const e of entries) {
    if (!e.points || e.points.length < 2) continue;
    const rawLayer = String(e.layer || 'CUT').toUpperCase();
    const layer = rawLayer.includes('SCORE')
      ? 'SCORE'
      : rawLayer.includes('ENG')
      ? 'ENGRAVE'
      : rawLayer.includes('GUD') || rawLayer.includes('GUIDE')
      ? 'GUIDE'
      : 'CUT';
    usedLayers.add(layer);
    const aci = layerColors[layer] ?? 1;
    const cleanPts: Pt[] = [];
    for (const [x, y] of e.points) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const dy = -y;
      if (cleanPts.length > 0) {
        const prev = cleanPts[cleanPts.length - 1];
        if (Math.hypot(x - prev[0], dy - prev[1]) < 1e-4) continue;
      }
      cleanPts.push([x, dy]);
      if (x < minX) minX = x;
      if (dy < minY) minY = dy;
      if (x > maxX) maxX = x;
      if (dy > maxY) maxY = dy;
    }
    if (e.closed && cleanPts.length > 2) {
      const first = cleanPts[0];
      const last = cleanPts[cleanPts.length - 1];
      if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-3) cleanPts.pop();
    }
    if (cleanPts.length < 2) continue;
    const closedFlag = e.closed && cleanPts.length > 2 ? '1' : '0';
    entityLines.push(
      '0', 'POLYLINE',
      '8', layer,
      '62', String(aci),
      '66', '1',
      '10', '0.0',
      '20', '0.0',
      '30', '0.0',
      '70', closedFlag
    );
    for (const [x, dy] of cleanPts) {
      entityLines.push(
        '0', 'VERTEX',
        '8', layer,
        '62', String(aci),
        '10', x.toFixed(4),
        '20', dy.toFixed(4),
        '30', '0.0'
      );
    }
    entityLines.push('0', 'SEQEND', '8', layer);
  }

  if (!Number.isFinite(minX)) {
    minX = 0; minY = -100; maxX = 100; maxY = 0;
  }

  const layerNames = ['0', ...Array.from(usedLayers)];
  const lines: string[] = [
    '999', 'AXIS LAB PRO - Sector Shapes CAD/CAM DXF (AutoCAD R12 AC1009, mm)',
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$EXTMIN', '10', minX.toFixed(4), '20', minY.toFixed(4), '30', '0.0',
    '9', '$EXTMAX', '10', maxX.toFixed(4), '20', maxY.toFixed(4), '30', '0.0',
    '9', '$LIMMIN', '10', minX.toFixed(4), '20', minY.toFixed(4),
    '9', '$LIMMAX', '10', maxX.toFixed(4), '20', maxY.toFixed(4),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LTYPE', '70', '1',
    '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0',
    '0', 'ENDTAB',
    '0', 'TABLE', '2', 'LAYER', '70', String(layerNames.length),
  ];
  for (const ln of layerNames) {
    lines.push('0', 'LAYER', '2', ln, '70', '0', '62', ln === '0' ? '7' : String(layerColors[ln] ?? 1), '6', 'CONTINUOUS');
  }
  lines.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...entityLines, '0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n') + '\n';
}

function buildOutput(
  svgInner: string,
  dxfPaths: DxfEntry[],
  widthMm: number,
  heightMm: number,
  partsCount: number,
  pad = 6,
  vbX = -pad,
  vbY = -pad
): SectorEngineOutput {
  const w = Math.max(10, Number(widthMm.toFixed(2)));
  const h = Math.max(10, Number(heightMm.toFixed(2)));
  let cutLen = 0;
  for (const p of dxfPaths) {
    if (p.layer === 'CUT') cutLen += pathLen(p.points, p.closed !== false);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(vbX)} ${fmt(vbY)} ${fmt(w + pad * 2)} ${fmt(h + pad * 2)}" width="${fmt(w + pad * 2)}mm" height="${fmt(h + pad * 2)}mm">${svgInner}</svg>`;
  return {
    svg,
    dxf: toDxf(dxfPaths),
    widthMm: Number((w + pad * 2).toFixed(1)),
    heightMm: Number((h + pad * 2).toFixed(1)),
    partsCount,
    cutPathLengthMm: Math.round(cutLen),
  };
}

function svgPoly(pts: Pt[], layer: LayerType, closed = true): string {
  const st = LAYER_STYLE[layer];
  return `<path d="${ptsToPath(pts, closed)}" fill="none" stroke="${st.stroke}" stroke-width="${st.width}" vector-effect="non-scaling-stroke" data-layer="${layer}" />`;
}

function svgCircle(cx: number, cy: number, r: number, layer: LayerType): string {
  const st = LAYER_STYLE[layer];
  return `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="none" stroke="${st.stroke}" stroke-width="${st.width}" vector-effect="non-scaling-stroke" data-layer="${layer}" />`;
}

interface FontSpecLike {
  familyCss?: string;
  weight?: string;
  style?: 'normal' | 'italic';
}

function svgText(
  x: number,
  y: number,
  text: string,
  size: number,
  layer: LayerType = 'ENGRAVE',
  anchor = 'middle',
  fontSpec?: FontSpecLike
): string {
  const st = LAYER_STYLE[layer];
  const isArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(String(text || ''));
  const family = fontSpec?.familyCss || "'Cairo', 'Aref Ruqaa', Arial, sans-serif";
  const weight = fontSpec?.weight || '700';
  const style = fontSpec?.style || 'normal';
  const bidiAttrs = isArabic ? ' direction="rtl" unicode-bidi="plaintext"' : '';
  return `<text x="${fmt(x)}" y="${fmt(y)}" font-family="${family}" font-weight="${weight}" font-style="${style}" font-size="${fmt(size)}" fill="none" stroke="${st.stroke}" stroke-width="0.45px" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" text-anchor="${anchor}" dominant-baseline="central"${bidiAttrs} style="paint-order: stroke fill; font-kerning: normal; font-variant-ligatures: common-ligatures contextual; font-feature-settings: 'liga' 1, 'calt' 1, 'curs' 1, 'rlig' 1, 'kern' 1, 'mkmk' 1;" data-layer="${layer}">${escXml(text)}</text>`;
}

/** Builds a finger-jointed rectangular panel outline (horizontal & vertical edge teeth). */
function buildCombRectPts(
  ox: number,
  oy: number,
  w: number,
  h: number,
  t: number,
  tabsX: number,
  tabsY: number,
  invertX: boolean,
  invertY: boolean,
  kerf: number
): Pt[] {
  const pts: Pt[] = [];
  const nx = Math.max(1, Math.round(tabsX)) * 2 + 1;
  const ny = Math.max(1, Math.round(tabsY)) * 2 + 1;
  const sx = w / nx;
  const sy = h / ny;
  const k = Math.max(0, kerf * 0.5);

  // Top edge (left -> right)
  for (let i = 0; i < nx; i++) {
    const out = i % 2 === 1 ? !invertX : invertX;
    const x0 = ox + i * sx + (out ? -k : k);
    const x1 = ox + (i + 1) * sx + (out ? k : -k);
    const yy = out ? oy - t : oy;
    if (i === 0) pts.push([ox, yy]);
    else pts.push([x0, yy]);
    if (i === nx - 1) pts.push([ox + w, yy]);
    else pts.push([x1, yy]);
  }
  // Right edge (top -> bottom)
  for (let i = 0; i < ny; i++) {
    const out = i % 2 === 1 ? !invertY : invertY;
    const y0 = oy + i * sy + (out ? -k : k);
    const y1 = oy + (i + 1) * sy + (out ? k : -k);
    const xx = out ? ox + w + t : ox + w;
    pts.push([xx, i === 0 ? oy : y0]);
    pts.push([xx, i === ny - 1 ? oy + h : y1]);
  }
  // Bottom edge (right -> left)
  for (let i = nx - 1; i >= 0; i--) {
    const out = i % 2 === 1 ? !invertX : invertX;
    const x1 = ox + (i + 1) * sx + (out ? k : -k);
    const x0 = ox + i * sx + (out ? -k : k);
    const yy = out ? oy + h + t : oy + h;
    pts.push([i === nx - 1 ? ox + w : x1, yy]);
    pts.push([i === 0 ? ox : x0, yy]);
  }
  // Left edge (bottom -> top)
  for (let i = ny - 1; i >= 0; i--) {
    const out = i % 2 === 1 ? !invertY : invertY;
    const y1 = oy + (i + 1) * sy + (out ? k : -k);
    const y0 = oy + i * sy + (out ? -k : k);
    const xx = out ? ox - t : ox;
    pts.push([xx, i === ny - 1 ? oy + h : y1]);
    pts.push([xx, i === 0 ? oy : y0]);
  }
  return pts;
}

export class NewSectorShapesEngine {
  /* =========================================================================
   * 1. ISLAMIC PATTERNS & JALI
   * ========================================================================= */
  static generateMuqarnasStarTile(params: Record<string, any>): SectorEngineOutput {
    const size = Math.max(80, Number(params.tileSize) || 180);
    const points = Math.max(6, Math.min(16, Math.round(Number(params.starPoints) || 8)));
    const frameW = Math.max(6, Math.min(size * 0.22, Number(params.frameWidth) || 14));
    const rings = Math.max(1, Math.min(4, Math.round(Number(params.rings) || 2)));
    const addHoles = String(params.mountingHoles ?? 'نعم') !== 'لا';

    const cx = size / 2;
    const cy = size / 2;
    const dxf: DxfEntry[] = [];
    let svg = '';

    const outer = roundedRectPts(0, 0, size, size, 6);
    svg += svgPoly(outer, 'CUT');
    dxf.push({ layer: 'CUT', points: outer, closed: true });

    const innerFrame = roundedRectPts(frameW, frameW, size - frameW * 2, size - frameW * 2, 4);
    svg += svgPoly(innerFrame, 'SCORE');
    dxf.push({ layer: 'SCORE', points: innerFrame, closed: true });

    const maxR = size / 2 - frameW - 6;
    let prevRIn = maxR;
    for (let k = 0; k < rings; k++) {
      const rOut = k === 0 ? maxR : prevRIn * 0.82;
      const rIn = rOut * (0.48 + (k % 2) * 0.06);
      if (rOut < 8) break;
      prevRIn = rIn;
      const rot = (k * Math.PI) / points;
      const star = starPolyPts(cx, cy, rOut, rIn, points, rot);
      const layer: LayerType = 'CUT';
      svg += svgPoly(star, layer);
      dxf.push({ layer, points: star, closed: true });
    }

    const rosette = starPolyPts(cx, cy, maxR * 0.28, maxR * 0.14, points, Math.PI / points);
    svg += svgPoly(rosette, 'SCORE');
    dxf.push({ layer: 'SCORE', points: rosette, closed: true });

    // Petal score lines from outer frame corners toward star valleys
    for (let i = 0; i < points; i++) {
      const a = (i * Math.PI * 2) / points + Math.PI / points;
      const p1: Pt = [cx + Math.cos(a) * (maxR * 0.45), cy + Math.sin(a) * (maxR * 0.45)];
      const p2: Pt = [cx + Math.cos(a) * (maxR * 0.96), cy + Math.sin(a) * (maxR * 0.96)];
      svg += svgPoly([p1, p2], 'ENGRAVE', false);
      dxf.push({ layer: 'ENGRAVE', points: [p1, p2], closed: false });
    }

    if (addHoles) {
      const m = frameW * 0.55;
      const rH = Math.min(3, Math.max(1.8, frameW * 0.18));
      for (const [hx, hy] of [[m, m], [size - m, m], [size - m, size - m], [m, size - m]]) {
        svg += svgCircle(hx, hy, rH, 'CUT');
        dxf.push({ layer: 'CUT', points: circlePts(hx, hy, rH, 20), closed: true });
      }
    }

    return buildOutput(svg, dxf, size, size, 1, 5, -5, -5);
  }

  static generateKhatamHexLatticePanel(params: Record<string, any>): SectorEngineOutput {
    const outerRadius = Math.max(60, Number(params.outerRadius) || 120);
    const cellRadius = Math.max(16, Math.min(outerRadius * 0.45, Number(params.cellRadius) || 28));
    const borderWidth = Math.max(6, Number(params.borderWidth) || 12);
    const showInlay = String(params.scoreInlay ?? 'نعم') !== 'لا';

    const w = outerRadius * 2;
    const h = outerRadius * Math.sqrt(3);
    const cx = w / 2;
    const cy = h / 2;
    const dxf: DxfEntry[] = [];
    let svg = '';

    const outerHex = regularPolyPts(cx, cy, outerRadius, 6, 0);
    svg += svgPoly(outerHex, 'CUT');
    dxf.push({ layer: 'CUT', points: outerHex, closed: true });

    const innerHex = regularPolyPts(cx, cy, outerRadius - borderWidth, 6, 0);
    svg += svgPoly(innerHex, 'SCORE');
    dxf.push({ layer: 'SCORE', points: innerHex, closed: true });

    const dx = cellRadius * 1.65;
    const dy = cellRadius * Math.sqrt(3) * 0.95;
    const maxSafeR = outerRadius - borderWidth - cellRadius * 0.72;
    for (let row = -6; row <= 6; row++) {
      for (let col = -6; col <= 6; col++) {
        const px = cx + col * dx + (Math.abs(row) % 2 === 1 ? dx * 0.5 : 0);
        const py = cy + row * dy;
        if (Math.hypot(px - cx, py - cy) > maxSafeR) continue;
        const star = starPolyPts(px, py, cellRadius * 0.62, cellRadius * 0.28, 6, 0);
        svg += svgPoly(star, 'CUT');
        dxf.push({ layer: 'CUT', points: star, closed: true });
        if (showInlay) {
          const halo = regularPolyPts(px, py, cellRadius * 0.76, 6, Math.PI / 6);
          svg += svgPoly(halo, 'ENGRAVE');
          dxf.push({ layer: 'ENGRAVE', points: halo, closed: true });
        }
      }
    }

    return buildOutput(svg, dxf, w, h, 1, 5, -5, -5);
  }

  /* =========================================================================
   * 2. NAMES & TOPPERS
   * ========================================================================= */
  static generateCrescentMoonTopper(params: Record<string, any>): SectorEngineOutput {
    const text = params.text !== undefined ? String(params.text).trim() : 'رمضان كريم';
    const dia = Math.max(80, Number(params.diameter) || 150);
    const stickL = Math.max(30, Number(params.stickLength) || 70);
    const stickW = Math.max(4, Math.min(dia * 0.14, Number(params.stickWidth) || 7));
    const requestedFontSize = Math.max(12, Math.min(36, Number(params.fontSize) || 20));
    const R = dia / 2;
    const cx = R;
    const cy = R;
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Exact circle-circle intersection crescent:
    // outer circle (cx, cy, R), inner cutout circle (cx + d, cy, rIn)
    const d = R * 0.44;
    const rIn = R * 0.78;
    const icx = cx + d;
    const icy = cy;
    const cosA = (R * R + d * d - rIn * rIn) / (2 * R * d);
    const aOut = Math.acos(Math.max(-0.92, Math.min(0.92, cosA)));
    const pTopX = cx + R * Math.cos(2 * Math.PI - aOut);
    const pTopY = cy + R * Math.sin(2 * Math.PI - aOut);
    const pBotX = cx + R * Math.cos(aOut);
    const pBotY = cy + R * Math.sin(aOut);

    const normalizePosAngle = (a: number) => (a < 0 ? a + Math.PI * 2 : a);
    const aInTop = normalizePosAngle(Math.atan2(pTopY - icy, pTopX - icx)); // ~286.8°
    const aInBot = normalizePosAngle(Math.atan2(pBotY - icy, pBotX - icx)); // ~73.2°

    const pts: Pt[] = [];
    const segs = 48;
    const halfStakeAngle = Math.asin(Math.min(0.32, (stickW * 0.5) / R));
    const stakeStartA = Math.PI * 0.5 - halfStakeAngle;
    const stakeEndA = Math.PI * 0.5 + halfStakeAngle;

    // 1. Outer arc from bottom-right tip to right shoulder of bottom stake
    const seg1 = Math.max(8, Math.round(segs * ((stakeStartA - aOut) / (Math.PI * 2 - 2 * aOut))));
    for (let i = 0; i <= seg1; i++) {
      const a = aOut + (stakeStartA - aOut) * (i / seg1);
      pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
    }

    // 2. Seamlessly welded bottom stake (zero diagonal slash across crescent)
    const spikeDrop = Math.min(10, stickL * 0.22);
    const stakeTopY = cy + Math.sin(stakeStartA) * R;
    pts.push([cx + stickW * 0.5, stakeTopY + stickL - spikeDrop]);
    pts.push([cx, stakeTopY + stickL]);
    pts.push([cx - stickW * 0.5, stakeTopY + stickL - spikeDrop]);

    // 3. Outer arc from left shoulder of stake around thick left belly to top-right tip
    const seg2 = Math.max(24, Math.round(segs * ((2 * Math.PI - aOut - stakeEndA) / (Math.PI * 2 - 2 * aOut))));
    for (let i = 0; i <= seg2; i++) {
      const a = stakeEndA + (2 * Math.PI - aOut - stakeEndA) * (i / seg2);
      pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
    }

    // Precompute connected hanging 5-point star inside upper crescent bay
    const starCx = cx + R * 0.24;
    const starCy = cy - R * 0.28;
    const starR = R * 0.19;
    const starInnerR = starR * 0.44;
    const stemHW = Math.max(1.4, Math.min(starInnerR * 0.45, stickW * 0.24));
    const starStemTopRightX = starCx + stemHW;
    const starStemTopLeftX = starCx - stemHW;
    const starWallYRight = icy - Math.sqrt(Math.max(1, rIn * rIn - (starStemTopRightX - icx) ** 2));
    const starWallYLeft = icy - Math.sqrt(Math.max(1, rIn * rIn - (starStemTopLeftX - icx) ** 2));
    const aStarRight = normalizePosAngle(Math.atan2(starWallYRight - icy, starStemTopRightX - icx));
    const aStarLeft = normalizePosAngle(Math.atan2(starWallYLeft - icy, starStemTopLeftX - icx));

    // Star vertices ordered CW from right of top peak around bottom back to left of top peak
    const starRing = starPolyPts(starCx, starCy, starR, starInnerR, 5, -Math.PI / 2);
    // starRing[0] = top peak; indices 1..9 go clockwise around the star
    const starAttachY = starCy - starR * 0.72;

    // Precompute integrated horizontal text ribbon anchored to lower crescent belly
    const banTopY = cy + R * 0.14;
    const banBotY = cy + R * 0.56;
    const banH = banBotY - banTopY;
    const banCy = (banTopY + banBotY) * 0.5;
    const banCapR = banH * 0.42;
    const banRightX = cx + R * 0.62;
    const xInTop = icx - Math.sqrt(Math.max(1, rIn * rIn - (banTopY - icy) ** 2));
    const xInBot = icx - Math.sqrt(Math.max(1, rIn * rIn - (banBotY - icy) ** 2));
    const aBanTop = normalizePosAngle(Math.atan2(banTopY - icy, xInTop - icx));
    const aBanBot = normalizePosAngle(Math.atan2(banBotY - icy, xInBot - icx));

    const pushInnerArc = (aStart: number, aEnd: number, stepsCount: number) => {
      for (let i = 1; i <= stepsCount; i++) {
        const a = aStart + (aEnd - aStart) * (i / stepsCount);
        pts.push([icx + Math.cos(a) * rIn, icy + Math.sin(a) * rIn]);
      }
    };

    // 4. Inner concave arc descending from top tip -> hanging star -> left belly -> name ribbon -> bottom tip
    pushInnerArc(aInTop, aStarRight, 10);

    // Hanging star detour (solid wood stem + 5-point star)
    pts.push([starStemTopRightX, starAttachY]);
    for (let i = 1; i < starRing.length; i++) {
      pts.push(starRing[i]);
    }
    pts.push([starStemTopLeftX, starAttachY]);
    pts.push([starStemTopLeftX, starWallYLeft]);

    if (text) {
      pushInnerArc(aStarLeft, aBanTop, 22);

      // Name ribbon detour extending right across lower crescent bay
      pts.push([banRightX - banCapR, banTopY]);
      const capSteps = 12;
      for (let i = 1; i <= capSteps; i++) {
        const a = -Math.PI * 0.5 + (i / capSteps) * Math.PI;
        pts.push([banRightX - banCapR + Math.cos(a) * banCapR, banCy + Math.sin(a) * banCapR]);
      }
      pts.push([xInBot, banBotY]);

      pushInnerArc(aBanBot, aInBot, 14);
    } else {
      pushInnerArc(aStarLeft, aInBot, 34);
    }

    svg += svgPoly(pts, 'CUT');
    dxf.push({ layer: 'CUT', points: pts, closed: true });

    // Decorative inner SCORE frame + auto-fitted Arabic/English text inside solid crescent belly + ribbon
    if (text) {
      const safeLeft = cx - Math.sqrt(Math.max(1, R * R - (banBotY - cy) ** 2)) + 6;
      const safeRight = banRightX - 5;
      const frameW = Math.max(24, safeRight - safeLeft);
      const frameH = Math.max(14, banH - 6);
      const frameX = safeLeft;
      const frameY = banTopY + 3;
      const innerFrame = roundedRectPts(frameX, frameY, frameW, frameH, Math.min(frameH * 0.36, 10));
      svg += svgPoly(innerFrame, 'SCORE');
      dxf.push({ layer: 'SCORE', points: innerFrame, closed: true });

      // Auto-scale font so longer phrases never overflow the solid wood ribbon
      const hasArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
      const avgCharWidthFactor = hasArabic ? 0.54 : 0.6;
      const maxTextW = frameW - 8;
      const maxTextH = frameH * 0.68;
      const estCharUnits = Math.max(2, text.length * avgCharWidthFactor);
      const fittedFontSize = Math.max(
        9,
        Math.min(requestedFontSize, maxTextH, maxTextW / estCharUnits)
      );
      const textCx = frameX + frameW * 0.5;
      const textCy = frameY + frameH * 0.5;
      svg += svgText(textCx, textCy, text, fittedFontSize, 'ENGRAVE', 'middle', params.__fontSpec);
    }

    // Small engraved center dot motif inside star for extra laser detail
    const starAccent = starPolyPts(starCx, starCy, starR * 0.46, starR * 0.22, 5, -Math.PI / 2);
    svg += svgPoly(starAccent, 'SCORE');
    dxf.push({ layer: 'SCORE', points: starAccent, closed: true });

    return buildOutput(svg, dxf, dia, dia + stickL, 1, 5, -5, -5);
  }

  static generateHeartBalloonsTopper(params: Record<string, any>): SectorEngineOutput {
    const text = String(params.text || 'ألف مبروك').trim();
    const width = Math.max(90, Number(params.width) || 150);
    const stickL = Math.max(30, Number(params.stickLength) || 70);
    const stickW = Math.max(4, Math.min(width * 0.14, Number(params.stickWidth) || 7));
    const requestedFontSize = Math.max(10, Math.min(34, Number(params.fontSize) || 18));
    const cx = width / 2;
    const hBody = width * 0.82;
    const dxf: DxfEntry[] = [];
    let svg = '';

    const sc = width / 34;
    const hy = hBody * 0.48;
    const heartAt = (t: number, s = 1): Pt => [
      16 * Math.pow(Math.sin(t), 3) * sc * s + cx,
      -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * sc * s + hy,
    ];

    // Closed-form stake intersection on lower heart flanks (zero overlap / single welded CUT contour)
    const sinDelta = Math.max(0.05, Math.min(0.45, Math.cbrt((stickW * 0.5) / (16 * sc))));
    const delta = Math.asin(sinDelta);
    const halfN = Math.max(96, Math.min(180, Math.round(width * 0.72)));
    const heartPts: Pt[] = [];
    // Left half: lower-left stake shoulder -> left lobe -> exact top cleft (t = 2π)
    for (let i = 0; i <= halfN; i++) {
      const t = Math.PI + delta + (Math.PI - delta) * (i / halfN);
      heartPts.push(heartAt(t, 1));
    }
    // Right half: exact top cleft (t = 2π) -> right lobe -> lower-right stake shoulder
    for (let i = 1; i <= halfN; i++) {
      const t = Math.PI * 2 + (Math.PI - delta) * (i / halfN);
      heartPts.push(heartAt(t, 1));
    }
    const [joinRightX] = heartPts[heartPts.length - 1];
    const [joinLeftX] = heartPts[0];
    const tipY = heartAt(Math.PI, 1)[1];
    const stakeBotY = tipY + stickL;
    const spikeDrop = Math.min(10, stickL * 0.22);
    heartPts.push([joinRightX, stakeBotY - spikeDrop]);
    heartPts.push([cx, stakeBotY]);
    heartPts.push([joinLeftX, stakeBotY - spikeDrop]);

    svg += svgPoly(heartPts, 'CUT');
    dxf.push({ layer: 'CUT', points: heartPts, closed: true });

    // Smooth symmetric inner heart frame (SCORE) with safe clearance from outer curve & stake join
    const innerScale = 0.8;
    const innerHeart: Pt[] = [];
    const innerSteps = halfN * 2;
    for (let i = 0; i < innerSteps; i++) {
      const t = (i / innerSteps) * Math.PI * 2;
      innerHeart.push(heartAt(t, innerScale));
    }
    svg += svgPoly(innerHeart, 'SCORE');
    dxf.push({ layer: 'SCORE', points: innerHeart, closed: true });

    // Three floating balloon accents in upper lobes with smooth circles & shared knot strictly above text
    const balloons: Array<[number, number, number]> = [
      [cx - width * 0.195, hy - width * 0.125, width * 0.068],
      [cx + width * 0.195, hy - width * 0.125, width * 0.068],
      [cx, hy - width * 0.03, width * 0.056],
    ];
    const knotY = hy + width * 0.07;
    for (const [bx, by, br] of balloons) {
      svg += svgCircle(bx, by, br, 'ENGRAVE');
      dxf.push({ layer: 'ENGRAVE', points: circlePts(bx, by, br, 48), closed: true });
      svg += svgPoly([[bx, by + br], [cx, knotY]], 'SCORE', false);
      dxf.push({ layer: 'SCORE', points: [[bx, by + br], [cx, knotY]], closed: false });
    }

    // Auto-fitted Arabic/Latin engraving placed cleanly below the shared knot inside the inner heart
    if (text) {
      const textY = hy + width * 0.155;
      let innerHalfW = width * 0.18;
      for (let i = 0; i <= 360; i++) {
        const t = (i / 360) * Math.PI;
        const [ix, iy] = heartAt(t, innerScale);
        if (Math.abs(iy - textY) < Math.max(0.5, width * 0.004)) {
          innerHalfW = Math.max(innerHalfW, ix - cx);
        }
      }
      const maxTextW = Math.max(20, innerHalfW * 2 * 0.84);
      const maxTextH = Math.max(8, (textY - knotY) * 1.15);
      const estCharUnits = Math.max(2.6, text.replace(/\s+/g, '').length * 0.56 + (text.split(/\s+/).length - 1) * 0.25);
      const fittedFontSize = Math.max(
        8,
        Math.min(requestedFontSize, maxTextH, maxTextW / estCharUnits)
      );
      svg += svgText(cx, textY, text, fittedFontSize, 'ENGRAVE', 'middle', params.__fontSpec);
    }

    return buildOutput(svg, dxf, width, stakeBotY, 1, 5, -5, -5);
  }

  static generateGraduationCapTopper(params: Record<string, any>): SectorEngineOutput {
    const year = String(params.yearText || '2026').trim();
    const name = String(params.nameText || 'مبروك التخرج').trim();
    const width = Math.max(100, Number(params.width) || 170);
    const stickL = Math.max(30, Number(params.stickLength) || 70);
    const stickW = Math.max(5, Number(params.stickWidth) || 8);
    const cx = width / 2;
    const capH = width * 0.56;
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Mortarboard diamond + skullcap base + bottom stick as single continuous outer silhouette
    const diamondTop = 0;
    const diamondMidY = capH * 0.34;
    const diamondBotY = capH * 0.64;
    const skullW = width * 0.46;
    const skullBotY = capH * 0.96;

    const pts: Pt[] = [
      [cx, diamondTop],
      [width, diamondMidY],
      [cx + skullW * 0.52, capH * 0.52],
      [cx + skullW * 0.5, skullBotY],
      [cx + stickW * 0.5, skullBotY],
      [cx + stickW * 0.5, skullBotY + stickL - 8],
      [cx, skullBotY + stickL],
      [cx - stickW * 0.5, skullBotY + stickL - 8],
      [cx - stickW * 0.5, skullBotY],
      [cx - skullW * 0.5, skullBotY],
      [cx - skullW * 0.52, capH * 0.52],
      [0, diamondMidY],
    ];
    svg += svgPoly(pts, 'CUT');
    dxf.push({ layer: 'CUT', points: pts, closed: true });

    // Lower diamond score crease
    svg += svgPoly([[0, diamondMidY], [cx, diamondBotY], [width, diamondMidY]], 'SCORE', false);
    dxf.push({ layer: 'SCORE', points: [[0, diamondMidY], [cx, diamondBotY], [width, diamondMidY]], closed: false });

    // Tassel cord & hanging drop on right side
    const tasselX = width * 0.87;
    svg += svgPoly([[cx, diamondMidY], [tasselX, diamondMidY + 8], [tasselX, capH * 0.78]], 'ENGRAVE', false);
    dxf.push({ layer: 'ENGRAVE', points: [[cx, diamondMidY], [tasselX, diamondMidY + 8], [tasselX, capH * 0.78]], closed: false });
    svg += svgCircle(tasselX, capH * 0.82, Math.max(4, width * 0.03), 'ENGRAVE');
    dxf.push({ layer: 'ENGRAVE', points: circlePts(tasselX, capH * 0.82, Math.max(4, width * 0.03), 18), closed: true });

    // Button center
    svg += svgCircle(cx, diamondMidY, Math.max(3, width * 0.024), 'SCORE');
    dxf.push({ layer: 'SCORE', points: circlePts(cx, diamondMidY, Math.max(3, width * 0.024), 16), closed: true });

    if (year) svg += svgText(cx, diamondMidY * 0.65, year, Math.max(12, width * 0.12), 'ENGRAVE', 'middle', params.__fontSpec);
    if (name) svg += svgText(cx, capH * 0.78, name, Math.max(10, width * 0.078), 'ENGRAVE', 'middle', params.__fontSpec);

    return buildOutput(svg, dxf, width, skullBotY + stickL, 1, 5, -5, -5);
  }

  /* =========================================================================
   * 3. BOXES & ENCLOSURES
   * ========================================================================= */
  static generateHexagonalJewelryBox(params: Record<string, any>): SectorEngineOutput {
    const side = Math.max(28, Number(params.sideLength) || 52);
    const height = Math.max(25, Number(params.height) || 48);
    const t = Math.max(1.5, Number(params.thickness) || 3);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const gap = 8;
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Base hexagon + Lift-off lid hexagon with engraved star medallion
    const hexW = side * 2;
    const hexH = side * Math.sqrt(3);
    const baseHex = regularPolyPts(hexW / 2, hexH / 2, side, 6, 0);
    svg += `<g data-panel-role="base">${svgPoly(baseHex, 'CUT')}${svgText(hexW / 2, hexH / 2, 'BASE', 8, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: baseHex, closed: true });

    const lidCx = hexW + gap + hexW / 2 + t;
    const lidHex = regularPolyPts(lidCx, hexH / 2, side + t, 6, 0);
    const lidStar = starPolyPts(lidCx, hexH / 2, side * 0.62, side * 0.3, 6, 0);
    const lidRing = regularPolyPts(lidCx, hexH / 2, side * 0.78, 6, 0);
    svg += `<g data-panel-role="lid">${svgPoly(lidHex, 'CUT')}${svgPoly(lidRing, 'SCORE')}${svgPoly(lidStar, 'ENGRAVE')}</g>`;
    dxf.push({ layer: 'CUT', points: lidHex, closed: true });
    dxf.push({ layer: 'SCORE', points: lidRing, closed: true });
    dxf.push({ layer: 'ENGRAVE', points: lidStar, closed: true });

    // 6 interlocked side panels laid out in 2 rows of 3
    const tabsX = Math.max(2, Math.floor(side / 16));
    const tabsY = Math.max(2, Math.floor(height / 16));
    const rowY0 = hexH + gap + t;
    for (let i = 0; i < 6; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const px = col * (side + t * 2 + gap) + t;
      const py = rowY0 + row * (height + t * 2 + gap);
      const wall = buildCombRectPts(px, py, side, height, t, tabsX, tabsY, false, i % 2 === 0, kerf);
      svg += `<g data-panel-role="side_${i + 1}">${svgPoly(wall, 'CUT')}${svgText(px + side / 2, py + height / 2, `S${i + 1}`, 7, 'SCORE')}</g>`;
      dxf.push({ layer: 'CUT', points: wall, closed: true });
    }

    const totalW = Math.max(lidCx + side + t, 3 * (side + t * 2 + gap));
    const totalH = rowY0 + 2 * (height + t * 2 + gap);
    return buildOutput(svg, dxf, totalW, totalH, 8, 5, -5, -5);
  }

  static generateMagneticCardDeckBox(params: Record<string, any>): SectorEngineOutput {
    const W = Math.max(55, Number(params.cardWidth) || 68);
    const H = Math.max(70, Number(params.cardHeight) || 96);
    const D = Math.max(18, Number(params.depth) || 34);
    const t = Math.max(1.5, Number(params.thickness) || 3);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const gap = 8;
    const dxf: DxfEntry[] = [];
    let svg = '';

    const txW = Math.max(2, Math.floor(W / 18));
    const txD = Math.max(1, Math.floor(D / 14));
    const tyH = Math.max(2, Math.floor(H / 22));

    // Front (with thumb scoop notch), Back, Left, Right, Bottom, Slip Lid
    let ox = t;
    let oy = t;
    const front = buildCombRectPts(ox, oy, W, H, t, txW, tyH, false, true, kerf);
    const notch = circlePts(ox + W / 2, oy + 4, Math.min(14, W * 0.2), 24);
    svg += `<g data-panel-role="front">${svgPoly(front, 'CUT')}${svgPoly(notch, 'SCORE')}${svgText(ox + W / 2, oy + H * 0.55, 'FRONT', 7, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: front, closed: true });
    dxf.push({ layer: 'SCORE', points: notch, closed: true });

    ox += W + t * 2 + gap;
    const back = buildCombRectPts(ox, oy, W, H, t, txW, tyH, false, true, kerf);
    svg += `<g data-panel-role="back">${svgPoly(back, 'CUT')}${svgText(ox + W / 2, oy + H * 0.5, 'BACK', 7, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: back, closed: true });

    ox += W + t * 2 + gap;
    const left = buildCombRectPts(ox, oy, D, H, t, txD, tyH, false, false, kerf);
    svg += `<g data-panel-role="left">${svgPoly(left, 'CUT')}${svgText(ox + D / 2, oy + H * 0.5, 'L', 7, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: left, closed: true });

    ox += D + t * 2 + gap;
    const right = buildCombRectPts(ox, oy, D, H, t, txD, tyH, false, false, kerf);
    svg += `<g data-panel-role="right">${svgPoly(right, 'CUT')}${svgText(ox + D / 2, oy + H * 0.5, 'R', 7, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: right, closed: true });

    const r2Y = oy + H + t * 2 + gap;
    const bottom = buildCombRectPts(t, r2Y, W, D, t, txW, txD, true, true, kerf);
    svg += `<g data-panel-role="bottom">${svgPoly(bottom, 'CUT')}${svgText(t + W / 2, r2Y + D / 2, 'BASE', 7, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: bottom, closed: true });

    const lidX = t + W + t * 2 + gap;
    const lid = roundedRectPts(lidX, r2Y, W + t * 2, D + t * 2, 3);
    svg += `<g data-panel-role="lid">${svgPoly(lid, 'CUT')}${svgText(lidX + (W + t * 2) / 2, r2Y + (D + t * 2) / 2, 'LID', 7, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: lid, closed: true });

    const totalW = ox + D + t * 2;
    const totalH = r2Y + D + t * 2;
    return buildOutput(svg, dxf, totalW, totalH, 6, 5, -5, -5);
  }

  static generateTeaBagOrganizerBox(params: Record<string, any>): SectorEngineOutput {
    const W = Math.max(120, Number(params.width) || 210);
    const D = Math.max(80, Number(params.depth) || 140);
    const H = Math.max(50, Number(params.height) || 75);
    const cols = Math.max(2, Math.min(5, Math.round(Number(params.columns) || 3)));
    const rows = Math.max(1, Math.min(3, Math.round(Number(params.rows) || 2)));
    const t = Math.max(2, Number(params.thickness) || 3);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const gap = 8;
    const dxf: DxfEntry[] = [];
    let svg = '';

    const txW = Math.max(2, Math.floor(W / 34));
    const txD = Math.max(2, Math.floor(D / 30));
    const tyH = Math.max(2, Math.floor(H / 22));
    const slotW = Math.max(0.8, t - kerf);

    // Base panel
    const base = buildCombRectPts(t, t, W, D, t, txW, txD, true, true, kerf);
    svg += `<g data-panel-role="base">${svgPoly(base, 'CUT')}${svgText(t + W / 2, t + D / 2, 'BASE', 9, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: base, closed: true });

    // Front wall (with scoop cutouts per bay)
    const fx = t + W + t * 2 + gap;
    const front = buildCombRectPts(fx, t, W, H, t, txW, tyH, false, true, kerf);
    let frontInner = svgPoly(front, 'CUT');
    dxf.push({ layer: 'CUT', points: front, closed: true });
    for (let c = 0; c < cols; c++) {
      const bayCx = fx + ((c + 0.5) * W) / cols;
      const scoop = roundedRectPts(bayCx - 11, t + 4, 22, 16, 7);
      frontInner += svgPoly(scoop, 'CUT');
      dxf.push({ layer: 'CUT', points: scoop, closed: true });
    }
    svg += `<g data-panel-role="front">${frontInner}</g>`;

    // Back wall
    const by = t + D + t * 2 + gap;
    const back = buildCombRectPts(t, by, W, H, t, txW, tyH, false, true, kerf);
    svg += `<g data-panel-role="back">${svgPoly(back, 'CUT')}${svgText(t + W / 2, by + H / 2, 'BACK', 8, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: back, closed: true });

    // Side walls
    const sx1 = fx;
    const side1 = buildCombRectPts(sx1, by, D, H, t, txD, tyH, false, false, kerf);
    svg += `<g data-panel-role="left">${svgPoly(side1, 'CUT')}${svgText(sx1 + D / 2, by + H / 2, 'SIDE L', 8, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: side1, closed: true });

    const sx2 = sx1 + D + t * 2 + gap;
    const side2 = buildCombRectPts(sx2, by, D, H, t, txD, tyH, false, false, kerf);
    svg += `<g data-panel-role="right">${svgPoly(side2, 'CUT')}${svgText(sx2 + D / 2, by + H / 2, 'SIDE R', 8, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: side2, closed: true });

    // Slotted dividers (longitudinal + transverse)
    const divH = Math.max(25, H - 10);
    let dy = by + H + t * 2 + gap;
    const numLong = rows - 1;
    const numCross = cols - 1;
    for (let r = 0; r < numLong; r++) {
      const pts: Pt[] = [[t, dy]];
      for (let c = 1; c < cols; c++) {
        const slX = t + (c * W) / cols;
        pts.push([slX - slotW / 2, dy], [slX - slotW / 2, dy + divH / 2], [slX + slotW / 2, dy + divH / 2], [slX + slotW / 2, dy]);
      }
      pts.push([t + W, dy], [t + W, dy + divH], [t, dy + divH]);
      svg += `<g data-panel-role="div_x_${r + 1}">${svgPoly(pts, 'CUT')}</g>`;
      dxf.push({ layer: 'CUT', points: pts, closed: true });
      dy += divH + gap;
    }
    let cxDiv = t;
    for (let c = 0; c < numCross; c++) {
      const pts: Pt[] = [[cxDiv, dy], [cxDiv + D, dy], [cxDiv + D, dy + divH]];
      for (let r = rows - 1; r >= 1; r--) {
        const slX = cxDiv + (r * D) / rows;
        pts.push([slX + slotW / 2, dy + divH], [slX + slotW / 2, dy + divH / 2], [slX - slotW / 2, dy + divH / 2], [slX - slotW / 2, dy + divH]);
      }
      pts.push([cxDiv, dy + divH]);
      svg += `<g data-panel-role="div_y_${c + 1}">${svgPoly(pts, 'CUT')}</g>`;
      dxf.push({ layer: 'CUT', points: pts, closed: true });
      cxDiv += D + gap;
    }

    const totalW = Math.max(fx + W + t * 2, sx2 + D + t * 2, cxDiv);
    const totalH = dy + (numCross > 0 ? divH : 0) + t;
    return buildOutput(svg, dxf, totalW, totalH, 5 + numLong + numCross, 5, -5, -5);
  }

  /* =========================================================================
   * 4. SHAPES & CRAFT
   * ========================================================================= */
  static generatePuzzleTangramSet(params: Record<string, any>): SectorEngineOutput {
    const size = Math.max(80, Number(params.size) || 140);
    const frameBorder = Math.max(6, Number(params.frameBorder) || 12);
    const pieceGap = Math.max(0.5, Number(params.pieceGap) || 2.5);
    const includeTray = String(params.includeTray ?? 'نعم') !== 'لا';
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Classic 7 Tangram polygons normalized to [0..size] x [0..size]
    const S = size;
    const rawPieces: Pt[][] = [
      [[0, 0], [S, 0], [S / 2, S / 2]],
      [[0, 0], [S / 2, S / 2], [0, S]],
      [[S, 0], [S, S / 2], [S * 0.75, S * 0.75], [S * 0.75, S * 0.25]],
      [[S * 0.75, S * 0.25], [S * 0.75, S * 0.75], [S / 2, S / 2]],
      [[S / 2, S / 2], [S * 0.75, S * 0.75], [S / 2, S], [S * 0.25, S * 0.75]],
      [[0, S], [S * 0.25, S * 0.75], [S / 2, S]],
      [[S, S / 2], [S, S], [S / 2, S]],
    ];

    const shrinkPoly = (poly: Pt[], amount: number): Pt[] => {
      const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length;
      const cy = poly.reduce((a, p) => a + p[1], 0) / poly.length;
      return poly.map(([x, y]) => {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy) || 1;
        return [x - (dx / d) * amount, y - (dy / d) * amount];
      });
    };

    const off = includeTray ? frameBorder : 0;
    if (includeTray) {
      const outer = roundedRectPts(0, 0, S + frameBorder * 2, S + frameBorder * 2, 5);
      const inner = [[frameBorder, frameBorder], [frameBorder + S, frameBorder], [frameBorder + S, frameBorder + S], [frameBorder, frameBorder + S]] as Pt[];
      svg += svgPoly(outer, 'CUT');
      svg += svgPoly(inner, 'SCORE');
      dxf.push({ layer: 'CUT', points: outer, closed: true });
      dxf.push({ layer: 'SCORE', points: inner, closed: true });
    }

    rawPieces.forEach((p, idx) => {
      const inset = shrinkPoly(p, pieceGap * 0.5).map(([x, y]) => [x + off, y + off] as Pt);
      svg += `<g data-panel-role="tangram_${idx + 1}">${svgPoly(inset, 'CUT')}</g>`;
      dxf.push({ layer: 'CUT', points: inset, closed: true });
    });

    const total = S + off * 2;
    return buildOutput(svg, dxf, total, total, includeTray ? 8 : 7, 5, -5, -5);
  }

  static generateJewelryEarringOrganizer(params: Record<string, any>): SectorEngineOutput {
    const W = Math.max(80, Number(params.width) || 140);
    const H = Math.max(100, Number(params.height) || 180);
    const rows = Math.max(2, Math.min(6, Math.round(Number(params.rows) || 4)));
    const cols = Math.max(2, Math.min(6, Math.round(Number(params.cols) || 4)));
    const t = Math.max(2, Number(params.thickness) || 3);
    const title = String(params.title || 'ACCESSORIES').trim();
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Arched upright panel with bottom mounting tab
    const archR = W / 2;
    const bodyTopY = archR;
    const tabW = Math.min(W * 0.45, 50);
    const pts: Pt[] = [];
    for (let i = 0; i <= 32; i++) {
      const a = Math.PI + (i / 32) * Math.PI;
      pts.push([W / 2 + Math.cos(a) * archR, bodyTopY + Math.sin(a) * archR]);
    }
    pts.push([W, H], [W / 2 + tabW / 2, H], [W / 2 + tabW / 2, H + t], [W / 2 - tabW / 2, H + t], [W / 2 - tabW / 2, H], [0, H]);
    svg += `<g data-panel-role="arch">${svgPoly(pts, 'CUT')}`;
    dxf.push({ layer: 'CUT', points: pts, closed: true });

    // Earring stud holes grid
    const startY = archR * 0.85;
    const usableH = H - startY - 22;
    const marginX = 18;
    for (let r = 0; r < rows; r++) {
      const y = startY + (rows === 1 ? usableH / 2 : (r * usableH) / (rows - 1));
      for (let c = 0; c < cols; c++) {
        const x = marginX + (cols === 1 ? (W - marginX * 2) / 2 : (c * (W - marginX * 2)) / (cols - 1));
        svg += svgCircle(x - 3.2, y, 1.3, 'CUT');
        svg += svgCircle(x + 3.2, y, 1.3, 'CUT');
        dxf.push({ layer: 'CUT', points: circlePts(x - 3.2, y, 1.3, 14), closed: true });
        dxf.push({ layer: 'CUT', points: circlePts(x + 3.2, y, 1.3, 14), closed: true });
      }
    }
    if (title) svg += svgText(W / 2, archR * 0.45, title, Math.max(8, W * 0.08), 'ENGRAVE');
    svg += '</g>';

    // Matching slotted stand base
    const baseD = Math.max(36, H * 0.25);
    const baseY = H + t + 10;
    const baseOuter = roundedRectPts(0, baseY, W, baseD, 8);
    const slot = [[W / 2 - tabW / 2, baseY + baseD / 2 - t / 2], [W / 2 + tabW / 2, baseY + baseD / 2 - t / 2], [W / 2 + tabW / 2, baseY + baseD / 2 + t / 2], [W / 2 - tabW / 2, baseY + baseD / 2 + t / 2]] as Pt[];
    svg += `<g data-panel-role="base">${svgPoly(baseOuter, 'CUT')}${svgPoly(slot, 'CUT')}</g>`;
    dxf.push({ layer: 'CUT', points: baseOuter, closed: true });
    dxf.push({ layer: 'CUT', points: slot, closed: true });

    return buildOutput(svg, dxf, W, baseY + baseD, 2, 5, -5, -5);
  }

  static generateDoorSignHangerPlaque(params: Record<string, any>): SectorEngineOutput {
    const title = String(params.title || 'ممنوع الإزعاج').trim();
    const subtitle = String(params.subtitle || 'DO NOT DISTURB').trim();
    const W = Math.max(70, Number(params.width) || 95);
    const H = Math.max(160, Number(params.height) || 235);
    const knobR = Math.max(18, Math.min(W * 0.36, Number(params.knobRadius) || 28));
    const dxf: DxfEntry[] = [];
    let svg = '';

    const outer = roundedRectPts(0, 0, W, H, W * 0.26);
    svg += svgPoly(outer, 'CUT');
    dxf.push({ layer: 'CUT', points: outer, closed: true });

    const border = roundedRectPts(7, 7, W - 14, H - 14, W * 0.2);
    svg += svgPoly(border, 'SCORE');
    dxf.push({ layer: 'SCORE', points: border, closed: true });

    // Door knob keyhole cutout
    const kx = W / 2;
    const ky = knobR + 22;
    svg += svgCircle(kx, ky, knobR, 'CUT');
    dxf.push({ layer: 'CUT', points: circlePts(kx, ky, knobR, 36), closed: true });

    if (title) svg += svgText(W / 2, ky + knobR + (H - ky - knobR) * 0.36, title, Math.max(10, W * 0.14), 'ENGRAVE', 'middle', params.__fontSpec);
    if (subtitle) svg += svgText(W / 2, ky + knobR + (H - ky - knobR) * 0.62, subtitle, Math.max(7, W * 0.08), 'SCORE', 'middle', params.__fontSpec);

    return buildOutput(svg, dxf, W, H, 1, 5, -5, -5);
  }

  /* =========================================================================
   * 5. JOINERY & INDUSTRIAL
   * ========================================================================= */
  static generateTimingBeltPulley(params: Record<string, any>): SectorEngineOutput {
    const teeth = Math.max(12, Math.min(80, Math.round(Number(params.teeth) || 24)));
    const pitch = Math.max(2, Number(params.pitchMm) || 3);
    const bore = Math.max(3, Number(params.boreDiameter) || 8);
    const dFlat = String(params.dShaft ?? 'نعم') !== 'لا';
    const lightenHoles = Math.max(0, Math.min(8, Math.round(Number(params.lightenHoles) || 6)));

    const pitchR = (teeth * pitch) / (2 * Math.PI);
    const tipR = pitchR + pitch * 0.22;
    const rootR = Math.max(bore + 3, pitchR - pitch * 0.28);
    const cx = tipR;
    const cy = tipR;
    const dxf: DxfEntry[] = [];
    let svg = '';

    const pts: Pt[] = [];
    const sub = 4;
    for (let i = 0; i < teeth; i++) {
      const a0 = (i * Math.PI * 2) / teeth;
      const step = (Math.PI * 2) / teeth;
      pts.push([cx + Math.cos(a0) * rootR, cy + Math.sin(a0) * rootR]);
      pts.push([cx + Math.cos(a0 + step * 0.18) * tipR, cy + Math.sin(a0 + step * 0.18) * tipR]);
      for (let s = 1; s < sub; s++) {
        const a = a0 + step * (0.18 + (0.34 * s) / sub);
        pts.push([cx + Math.cos(a) * tipR, cy + Math.sin(a) * tipR]);
      }
      pts.push([cx + Math.cos(a0 + step * 0.64) * rootR, cy + Math.sin(a0 + step * 0.64) * rootR]);
    }
    svg += svgPoly(pts, 'CUT');
    dxf.push({ layer: 'CUT', points: pts, closed: true });

    // Bore hole (with optional D-flat)
    const borePts: Pt[] = [];
    const br = bore / 2;
    const flatY = cy - br * 0.72;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const x = cx + Math.cos(a) * br;
      const y = dFlat ? Math.max(flatY, cy + Math.sin(a) * br) : cy + Math.sin(a) * br;
      borePts.push([x, y]);
    }
    svg += svgPoly(borePts, 'CUT');
    dxf.push({ layer: 'CUT', points: borePts, closed: true });

    // Pitch reference circle (SCORE)
    svg += svgCircle(cx, cy, pitchR, 'SCORE');
    dxf.push({ layer: 'SCORE', points: circlePts(cx, cy, pitchR, 48), closed: true });

    // Radial lightening holes
    const radialSpan = rootR - br;
    if (lightenHoles > 0 && radialSpan > 12) {
      const hr = Math.min(radialSpan * 0.28, (Math.PI * (br + radialSpan * 0.55)) / (lightenHoles * 1.6));
      const hDist = br + radialSpan * 0.55;
      if (hr >= 2.2) {
        for (let i = 0; i < lightenHoles; i++) {
          const a = (i * Math.PI * 2) / lightenHoles;
          const hx = cx + Math.cos(a) * hDist;
          const hy = cy + Math.sin(a) * hDist;
          svg += svgCircle(hx, hy, hr, 'CUT');
          dxf.push({ layer: 'CUT', points: circlePts(hx, hy, hr, 20), closed: true });
        }
      }
    }

    return buildOutput(svg, dxf, tipR * 2, tipR * 2, 1, 5, -5, -5);
  }

  static generateAdjustableAngleGusset(params: Record<string, any>): SectorEngineOutput {
    const legA = Math.max(50, Number(params.legWidth) || 110);
    const legB = Math.max(50, Number(params.legHeight) || 110);
    const arm = Math.max(18, Math.min(Math.min(legA, legB) * 0.45, Number(params.armWidth) || 28));
    const boltDia = Math.max(3, Number(params.boltDiameter) || 5);
    const includeGusset = String(params.includeGusset ?? 'نعم') !== 'لا';
    const dxf: DxfEntry[] = [];
    let svg = '';

    // L-bracket outline with chamfered corners
    const ch = 6;
    const bracket: Pt[] = [
      [ch, 0], [arm, 0], [arm, legB - arm], [legA, legB - arm], [legA, legB - ch],
      [legA - ch, legB], [ch, legB], [0, legB - ch], [0, ch],
    ];
    svg += `<g data-panel-role="l_bracket">${svgPoly(bracket, 'CUT')}`;
    dxf.push({ layer: 'CUT', points: bracket, closed: true });

    // Slotted mounting holes along both arms
    const slotW = boltDia;
    const slotV = roundedRectPts(arm * 0.5 - slotW * 0.5, 16, slotW, Math.max(14, legB * 0.25), slotW * 0.5);
    const slotH = roundedRectPts(legA - 16 - Math.max(14, legA * 0.25), legB - arm * 0.5 - slotW * 0.5, Math.max(14, legA * 0.25), slotW, slotW * 0.5);
    svg += svgPoly(slotV, 'CUT') + svgPoly(slotH, 'CUT');
    dxf.push({ layer: 'CUT', points: slotV, closed: true });
    dxf.push({ layer: 'CUT', points: slotH, closed: true });
    svg += svgCircle(arm * 0.5, legB - arm * 0.5, boltDia * 0.5, 'CUT') + '</g>';
    dxf.push({ layer: 'CUT', points: circlePts(arm * 0.5, legB - arm * 0.5, boltDia * 0.5, 18), closed: true });

    let totalW = legA;
    if (includeGusset) {
      const gx = legA + 12;
      const gSize = Math.min(legA, legB) - arm;
      const gusset: Pt[] = [[gx, legB], [gx + gSize, legB], [gx, legB - gSize]];
      svg += `<g data-panel-role="gusset">${svgPoly(gusset, 'CUT')}`;
      dxf.push({ layer: 'CUT', points: gusset, closed: true });
      if (gSize >= 42) {
        const triIn: Pt[] = [[gx + 10, legB - 10], [gx + gSize - 22, legB - 10], [gx + 10, legB - gSize + 22]];
        svg += svgPoly(triIn, 'CUT');
        dxf.push({ layer: 'CUT', points: triIn, closed: true });
      }
      svg += '</g>';
      totalW = gx + gSize;
    }

    return buildOutput(svg, dxf, totalW, legB, includeGusset ? 2 : 1, 5, -5, -5);
  }

  static generateBoxFingerJointGauge(params: Record<string, any>): SectorEngineOutput {
    const baseT = Math.max(1.5, Number(params.nominalThickness) || 3);
    const step = Math.max(0.05, Number(params.stepMm) || 0.1);
    const slots = Math.max(5, Math.min(9, Math.round(Number(params.slotsCount) || 7)));
    const slotDepth = Math.max(12, Number(params.slotDepth) || 18);
    const gap = 9;
    const width = slots * (baseT + gap) + gap + 36;
    const height = slotDepth + 28;
    const dxf: DxfEntry[] = [];
    let svg = '';

    const half = Math.floor(slots / 2);
    const pts: Pt[] = [[0, 0], [width, 0], [width, height], [0, height]];
    const outline = roundedRectPts(0, 0, width, height, 5);
    // Replace top edge with test slots
    void pts;
    const comb: Pt[] = [[0, height], [0, 5], [5, 0]];
    let cx = gap;
    for (let i = 0; i < slots; i++) {
      const sw = Number((baseT + (i - half) * step).toFixed(2));
      comb.push([cx, 0], [cx, slotDepth], [cx + sw, slotDepth], [cx + sw, 0]);
      svg += svgText(cx + sw / 2, slotDepth + 9, sw.toFixed(2), 4.6, 'ENGRAVE');
      cx += sw + gap;
    }
    comb.push([width - 5, 0], [width, 5], [width, height]);
    svg += svgPoly(comb, 'CUT');
    dxf.push({ layer: 'CUT', points: comb, closed: true });
    void outline;

    // Bonus circular hole diameter testers on right side
    const hx = width - 16;
    for (const [dy, dMm] of [[14, 3], [26, 4], [38, 5]] as Array<[number, number]>) {
      if (dy + dMm < height - 2) {
        svg += svgCircle(hx, dy, dMm / 2, 'CUT');
        dxf.push({ layer: 'CUT', points: circlePts(hx, dy, dMm / 2, 18), closed: true });
        svg += svgText(hx - dMm - 5, dy, `Ø${dMm}`, 4, 'SCORE', 'end');
      }
    }
    svg += svgText(cx * 0.5, height - 6, 'KERF / FIT GAUGE (mm)', 5, 'SCORE');

    return buildOutput(svg, dxf, width, height, 1, 5, -5, -5);
  }

  /* =========================================================================
   * 6. STANDS & ARCHES
   * ========================================================================= */
  static generateHeadphoneArchStand(params: Record<string, any>): SectorEngineOutput {
    const H = Math.max(180, Number(params.height) || 250);
    const baseW = Math.max(90, Number(params.baseWidth) || 135);
    const t = Math.max(3, Number(params.thickness) || 5);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const slotW = Math.max(1, t - kerf);
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Upright curved spine silhouette
    const spineW = baseW * 0.65;
    const spine: Pt[] = [
      [0, H], [spineW * 0.25, H * 0.6], [spineW * 0.28, 38],
      [spineW * 0.05, 22], [spineW * 0.5, 0], [spineW * 0.95, 22],
      [spineW * 0.72, 38], [spineW * 0.75, H * 0.6], [spineW, H],
      [spineW * 0.5 + slotW * 0.5, H], [spineW * 0.5 + slotW * 0.5, H - 18],
      [spineW * 0.5 - slotW * 0.5, H - 18], [spineW * 0.5 - slotW * 0.5, H],
    ];
    svg += `<g data-panel-role="spine">${svgPoly(spine, 'CUT')}`;
    dxf.push({ layer: 'CUT', points: spine, closed: true });
    // Decorative cable-wrap notch hole
    const hole = roundedRectPts(spineW * 0.5 - 7, H * 0.28, 14, H * 0.28, 7);
    svg += svgPoly(hole, 'CUT') + '</g>';
    dxf.push({ layer: 'CUT', points: hole, closed: true });

    // Interlocking X-base foot plate A & B
    const fx = spineW + 14;
    const footH = Math.max(26, baseW * 0.28);
    const footA: Pt[] = [
      [fx, 0], [fx + baseW * 0.5 - slotW * 0.5, 0], [fx + baseW * 0.5 - slotW * 0.5, footH * 0.5],
      [fx + baseW * 0.5 + slotW * 0.5, footH * 0.5], [fx + baseW * 0.5 + slotW * 0.5, 0],
      [fx + baseW, 0], [fx + baseW, footH], [fx, footH],
    ];
    svg += `<g data-panel-role="base_a">${svgPoly(footA, 'CUT')}</g>`;
    dxf.push({ layer: 'CUT', points: footA, closed: true });

    const footBY = footH + 12;
    const footB: Pt[] = [
      [fx, footBY], [fx + baseW, footBY], [fx + baseW, footBY + footH],
      [fx + baseW * 0.5 + slotW * 0.5, footBY + footH], [fx + baseW * 0.5 + slotW * 0.5, footBY + footH * 0.5],
      [fx + baseW * 0.5 - slotW * 0.5, footBY + footH * 0.5], [fx + baseW * 0.5 - slotW * 0.5, footBY + footH],
      [fx, footBY + footH],
    ];
    svg += `<g data-panel-role="base_b">${svgPoly(footB, 'CUT')}</g>`;
    dxf.push({ layer: 'CUT', points: footB, closed: true });

    return buildOutput(svg, dxf, fx + baseW, H, 3, 5, -5, -5);
  }

  static generateBookCookbookEasel(params: Record<string, any>): SectorEngineOutput {
    const W = Math.max(110, Number(params.width) || 175);
    const H = Math.max(140, Number(params.height) || 230);
    const t = Math.max(3, Number(params.thickness) || 5);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const slotW = Math.max(1, t - kerf);
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Main slotted reading panel (Panel A — slot from bottom to mid)
    const pA: Pt[] = roundedRectPts(0, 0, W, H, 14);
    const slotA = [[W / 2 - slotW / 2, H * 0.45], [W / 2 + slotW / 2, H * 0.45], [W / 2 + slotW / 2, H], [W / 2 - slotW / 2, H]] as Pt[];
    svg += `<g data-panel-role="panel_a">${svgPoly(pA, 'CUT')}${svgPoly(slotA, 'CUT')}${svgPoly(roundedRectPts(14, 18, W - 28, H * 0.34, 8), 'ENGRAVE')}</g>`;
    dxf.push({ layer: 'CUT', points: pA, closed: true });
    dxf.push({ layer: 'CUT', points: slotA, closed: true });
    dxf.push({ layer: 'ENGRAVE', points: roundedRectPts(14, 18, W - 28, H * 0.34, 8), closed: true });

    // Interlocking rear panel (Panel B — slot from top to mid)
    const bx = W + 12;
    const pB: Pt[] = roundedRectPts(bx, 0, W, H, 14);
    const slotB = [[bx + W / 2 - slotW / 2, 0], [bx + W / 2 + slotW / 2, 0], [bx + W / 2 + slotW / 2, H * 0.55], [bx + W / 2 - slotW / 2, H * 0.55]] as Pt[];
    svg += `<g data-panel-role="panel_b">${svgPoly(pB, 'CUT')}${svgPoly(slotB, 'CUT')}${svgPoly(roundedRectPts(bx + 14, H * 0.56, W - 28, H * 0.32, 8), 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: pB, closed: true });
    dxf.push({ layer: 'CUT', points: slotB, closed: true });
    dxf.push({ layer: 'SCORE', points: roundedRectPts(bx + 14, H * 0.56, W - 28, H * 0.32, 8), closed: true });

    return buildOutput(svg, dxf, bx + W, H, 2, 5, -5, -5);
  }

  /* =========================================================================
   * 7. LAYERED 3D & PATTERNS
   * ========================================================================= */
  static generateParametricTopographyLayers(params: Record<string, any>): SectorEngineOutput {
    const layers = Math.max(3, Math.min(8, Math.round(Number(params.layersCount) || 5)));
    const radius = Math.max(40, Number(params.outerRadius) || 75);
    const lobes = Math.max(2, Math.min(9, Math.round(Number(params.lobes) || 5)));
    const wobble = Math.max(0, Math.min(0.28, Number(params.wobble) || 0.16));
    const alignHoles = String(params.alignmentHoles ?? 'نعم') !== 'لا';

    const gap = 8;
    const cols = Math.min(3, layers);
    const rows = Math.ceil(layers / cols);
    const cell = radius * 2;
    const dxf: DxfEntry[] = [];
    let svg = '';

    for (let l = 0; l < layers; l++) {
      const col = l % cols;
      const row = Math.floor(l / cols);
      const cx = col * (cell + gap) + radius;
      const cy = row * (cell + gap) + radius;
      const scale = 1 - l * (0.62 / layers);
      const rBase = radius * scale;
      const pts: Pt[] = [];
      const steps = 64;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const r = rBase * (1 + wobble * Math.sin(lobes * a + l * 0.55) + wobble * 0.45 * Math.cos((lobes - 2) * a - l * 0.3));
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      let inner = svgPoly(pts, 'CUT') + svgText(cx, cy + 4, `L${l + 1}`, 7, 'SCORE');
      dxf.push({ layer: 'CUT', points: pts, closed: true });
      if (alignHoles) {
        for (const dx of [-10, 10]) {
          inner += svgCircle(cx + dx, cy - 6, 1.5, 'CUT');
          dxf.push({ layer: 'CUT', points: circlePts(cx + dx, cy - 6, 1.5, 12), closed: true });
        }
      }
      svg += `<g data-panel-role="topo_layer_${l + 1}">${inner}</g>`;
    }

    return buildOutput(svg, dxf, cols * cell + (cols - 1) * gap, rows * cell + (rows - 1) * gap, layers, 5, -5, -5);
  }

  static generateOpticalGuillocheRosette(params: Record<string, any>): SectorEngineOutput {
    const outerR = Math.max(50, Number(params.outerRadius) || 100);
    const petals = Math.max(5, Math.min(24, Math.round(Number(params.petals) || 12)));
    const waves = Math.max(3, Math.min(10, Math.round(Number(params.waveLayers) || 6)));
    const addCenterHole = String(params.centerCutout ?? 'نعم') !== 'لا';

    const cx = outerR;
    const cy = outerR;
    const dxf: DxfEntry[] = [];
    let svg = '';

    const outer = circlePts(cx, cy, outerR, 72);
    svg += svgPoly(outer, 'CUT');
    dxf.push({ layer: 'CUT', points: outer, closed: true });

    const border = circlePts(cx, cy, outerR - 6, 64);
    svg += svgPoly(border, 'SCORE');
    dxf.push({ layer: 'SCORE', points: border, closed: true });

    for (let w = 0; w < waves; w++) {
      const rMid = outerR * (0.28 + (0.62 * w) / Math.max(1, waves - 1));
      const amp = outerR * (0.045 + (w % 2) * 0.025);
      const pts: Pt[] = [];
      const steps = 160;
      const phase = (w * Math.PI) / petals;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const r = rMid + Math.sin(petals * a + phase) * amp;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      const layer: LayerType = w % 2 === 0 ? 'ENGRAVE' : 'SCORE';
      svg += svgPoly(pts, layer);
      dxf.push({ layer, points: pts, closed: true });
    }

    if (addCenterHole) {
      const hr = Math.max(6, outerR * 0.14);
      svg += svgCircle(cx, cy, hr, 'CUT');
      dxf.push({ layer: 'CUT', points: circlePts(cx, cy, hr, 32), closed: true });
    }

    return buildOutput(svg, dxf, outerR * 2, outerR * 2, 1, 5, -5, -5);
  }

  /* =========================================================================
   * 8. MEGA MATH ENGINES
   * ========================================================================= */
  static generateSundialCompassPlate(params: Record<string, any>): SectorEngineOutput {
    const R = Math.max(60, Number(params.radius) || 100);
    const latitude = Math.max(10, Math.min(70, Number(params.latitude) || 25));
    const t = Math.max(2, Number(params.thickness) || 3);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const slotW = Math.max(1, t - kerf);
    const cx = R;
    const cy = R;
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Dial disc
    svg += `<g data-panel-role="dial">${svgCircle(cx, cy, R, 'CUT')}${svgCircle(cx, cy, R - 8, 'SCORE')}`;
    dxf.push({ layer: 'CUT', points: circlePts(cx, cy, R, 72), closed: true });
    dxf.push({ layer: 'SCORE', points: circlePts(cx, cy, R - 8, 64), closed: true });

    // Hour tick lines + labels
    const latRad = (latitude * Math.PI) / 180;
    for (let h = -6; h <= 6; h++) {
      const ha = (h * 15 * Math.PI) / 180;
      const theta = Math.atan(Math.sin(latRad) * Math.tan(ha)) - Math.PI / 2;
      const p1: Pt = [cx + Math.cos(theta) * (R * 0.25), cy + Math.sin(theta) * (R * 0.25)];
      const p2: Pt = [cx + Math.cos(theta) * (R - 12), cy + Math.sin(theta) * (R - 12)];
      svg += svgPoly([p1, p2], 'ENGRAVE', false);
      dxf.push({ layer: 'ENGRAVE', points: [p1, p2], closed: false });
      const lx = cx + Math.cos(theta) * (R - 18);
      const ly = cy + Math.sin(theta) * (R - 18);
      svg += svgText(lx, ly, String(h === 0 ? 12 : (12 + h + 12) % 12 || 12), 6, 'SCORE');
    }

    // Center mounting slot for gnomon fin
    const slotL = R * 0.55;
    const slot = [[cx - slotW / 2, cy - slotL], [cx + slotW / 2, cy - slotL], [cx + slotW / 2, cy + 4], [cx - slotW / 2, cy + 4]] as Pt[];
    svg += svgPoly(slot, 'CUT') + '</g>';
    dxf.push({ layer: 'CUT', points: slot, closed: true });

    // Companion angled gnomon fin (latitude angle)
    const gx = R * 2 + 12;
    const gBase = slotL;
    const gH = Math.min(R * 0.9, gBase * Math.tan(latRad));
    const gnomon: Pt[] = [
      [gx, cy + t], [gx + gBase, cy + t], [gx + gBase, cy - gH],
    ];
    svg += `<g data-panel-role="gnomon">${svgPoly(gnomon, 'CUT')}${svgText(gx + gBase * 0.65, cy - gH * 0.25, `${latitude}°`, 6, 'SCORE')}</g>`;
    dxf.push({ layer: 'CUT', points: gnomon, closed: true });

    return buildOutput(svg, dxf, gx + gBase, R * 2, 2, 5, -5, -5);
  }

  static generateGeodesicLampShade(params: Record<string, any>): SectorEngineOutput {
    const shadeH = Math.max(120, Number(params.height) || 210);
    const maxR = Math.max(55, Number(params.radius) || 105);
    const ribsCount = Math.max(6, Math.min(16, Math.round(Number(params.ribsCount) || 10)));
    const socketDia = Math.max(24, Number(params.socketDiameter) || 40);
    const t = Math.max(2, Number(params.thickness) || 3);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const slotW = Math.max(1, t - kerf);
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Top socket lock ring + bottom stabilizer ring
    const ringR = maxR * 0.62;
    const cx1 = ringR;
    const cy1 = ringR;
    svg += `<g data-panel-role="top_ring">${svgCircle(cx1, cy1, ringR, 'CUT')}${svgCircle(cx1, cy1, socketDia / 2, 'CUT')}`;
    dxf.push({ layer: 'CUT', points: circlePts(cx1, cy1, ringR, 48), closed: true });
    dxf.push({ layer: 'CUT', points: circlePts(cx1, cy1, socketDia / 2, 32), closed: true });
    for (let i = 0; i < ribsCount; i++) {
      const a = (i * Math.PI * 2) / ribsCount;
      const sx = cx1 + Math.cos(a) * (ringR - 8);
      const sy = cy1 + Math.sin(a) * (ringR - 8);
      const sl = [[sx - slotW / 2, sy - 5], [sx + slotW / 2, sy - 5], [sx + slotW / 2, sy + 5], [sx - slotW / 2, sy + 5]] as Pt[];
      svg += svgPoly(sl, 'CUT');
      dxf.push({ layer: 'CUT', points: sl, closed: true });
    }
    svg += '</g>';

    // Nested curved ribs laid horizontally in 2 columns
    const ribW = maxR * 0.42;
    const ribBaseX = ringR * 2 + 16;
    const cols = 2;
    const shownRibs = ribsCount;
    for (let r = 0; r < shownRibs; r++) {
      const col = r % cols;
      const row = Math.floor(r / cols);
      const ox = ribBaseX + col * (ribW + 10);
      const oy = row * (shadeH * 0.42 + 8);
      const rh = shadeH * 0.4;
      const pts: Pt[] = [];
      for (let s = 0; s <= 12; s++) {
        const u = s / 12;
        const bulge = Math.sin(u * Math.PI) * ribW * 0.65;
        pts.push([ox + ribW * 0.35 + bulge, oy + u * rh]);
      }
      pts.push([ox, oy + rh], [ox, oy + rh - 8], [ox + 6, oy + rh - 8], [ox + 6, oy + 8], [ox, oy + 8], [ox, oy]);
      svg += `<g data-panel-role="rib_${r + 1}">${svgPoly(pts, 'CUT')}</g>`;
      dxf.push({ layer: 'CUT', points: pts, closed: true });
    }

    const totalW = ribBaseX + cols * (ribW + 10);
    const totalH = Math.max(ringR * 2, Math.ceil(shownRibs / cols) * (shadeH * 0.42 + 8));
    return buildOutput(svg, dxf, totalW, totalH, shownRibs + 1, 5, -5, -5);
  }

  /* =========================================================================
   * 9. IMAGE TO VECTOR / CAM
   * ========================================================================= */
  static generateQrCodeStencilFrame(params: Record<string, any>): SectorEngineOutput {
    const size = Math.max(80, Number(params.size) || 140);
    const margin = Math.max(10, Number(params.margin) || 16);
    const label = String(params.label || 'SCAN ME').trim();
    const gridN = Math.max(5, Math.min(11, Math.round(Number(params.gridDensity) || 7)));
    const dxf: DxfEntry[] = [];
    let svg = '';

    const labelH = label ? 22 : 0;
    const totalH = size + labelH;
    const outer = roundedRectPts(0, 0, size, totalH, 8);
    svg += svgPoly(outer, 'CUT');
    dxf.push({ layer: 'CUT', points: outer, closed: true });

    const frameIn = roundedRectPts(margin * 0.5, margin * 0.5, size - margin, size - margin, 4);
    svg += svgPoly(frameIn, 'SCORE');
    dxf.push({ layer: 'SCORE', points: frameIn, closed: true });

    // Stencil-safe bridged finder squares + sample pattern cells
    const innerSize = size - margin * 2;
    const cell = innerSize / gridN;
    const bridge = Math.max(1.2, cell * 0.16);
    for (let r = 0; r < gridN; r++) {
      for (let c = 0; c < gridN; c++) {
        const isCorner = (r < 2 && c < 2) || (r < 2 && c >= gridN - 2) || (r >= gridN - 2 && c < 2);
        const hash = (r * 7 + c * 13 + gridN * 3) % 5;
        if (!isCorner && hash !== 0 && hash !== 2) continue;
        const x = margin + c * cell + bridge;
        const y = margin + r * cell + bridge;
        const s = Math.max(1.5, cell - bridge * 2);
        const cellRect = roundedRectPts(x, y, s, s, 0.8);
        svg += svgPoly(cellRect, 'CUT');
        dxf.push({ layer: 'CUT', points: cellRect, closed: true });
      }
    }

    // Registration crosshairs at corners
    for (const [hx, hy] of [[7, 7], [size - 7, 7], [7, totalH - 7], [size - 7, totalH - 7]]) {
      svg += svgCircle(hx, hy, 2, 'CUT');
      dxf.push({ layer: 'CUT', points: circlePts(hx, hy, 2, 16), closed: true });
    }

    if (label) svg += svgText(size / 2, size + labelH * 0.45, label, Math.max(8, size * 0.08), 'ENGRAVE');

    return buildOutput(svg, dxf, size, totalH, 1, 5, -5, -5);
  }

  static generateVectorRegistrationJig(params: Record<string, any>): SectorEngineOutput {
    const W = Math.max(100, Number(params.width) || 220);
    const H = Math.max(100, Number(params.height) || 180);
    const arm = Math.max(20, Number(params.armWidth) || 34);
    const tickStep = Math.max(5, Number(params.tickStepMm) || 10);
    const clampDia = Math.max(3, Number(params.clampBoltMm) || 5);
    const dxf: DxfEntry[] = [];
    let svg = '';

    // Heavy L-square calibration frame with ruler markings
    const jig: Pt[] = [
      [0, 0], [W, 0], [W, arm], [arm, arm], [arm, H], [0, H],
    ];
    svg += svgPoly(jig, 'CUT');
    dxf.push({ layer: 'CUT', points: jig, closed: true });

    // X-axis engraved millimeter ticks & labels
    for (let x = arm; x <= W - 5; x += tickStep) {
      const mm = Math.round(x - arm);
      const big = mm % (tickStep * 2) === 0;
      const len = big ? 9 : 5;
      svg += svgPoly([[x, arm], [x, arm - len]], 'ENGRAVE', false);
      dxf.push({ layer: 'ENGRAVE', points: [[x, arm], [x, arm - len]], closed: false });
      if (big && mm > 0) svg += svgText(x, arm - 14, String(mm), 4.6, 'SCORE');
    }
    // Y-axis engraved millimeter ticks & labels
    for (let y = arm; y <= H - 5; y += tickStep) {
      const mm = Math.round(y - arm);
      const big = mm % (tickStep * 2) === 0;
      const len = big ? 9 : 5;
      svg += svgPoly([[arm, y], [arm - len, y]], 'ENGRAVE', false);
      dxf.push({ layer: 'ENGRAVE', points: [[arm, y], [arm - len, y]], closed: false });
      if (big && mm > 0) svg += svgText(arm - 15, y, String(mm), 4.6, 'SCORE');
    }

    // Origin crosshair target (0, 0)
    const ox = arm * 0.5;
    const oy = arm * 0.5;
    svg += svgCircle(ox, oy, 7, 'SCORE') + svgPoly([[ox - 10, oy], [ox + 10, oy]], 'ENGRAVE', false) + svgPoly([[ox, oy - 10], [ox, oy + 10]], 'ENGRAVE', false);
    dxf.push({ layer: 'SCORE', points: circlePts(ox, oy, 7, 24), closed: true });
    svg += svgText(arm + 16, 10, '0,0 ORIGIN', 5, 'SCORE', 'start');

    // Clamp bolt mounting holes
    for (const [hx, hy] of [[W - 14, arm * 0.5], [arm * 0.5, H - 14], [W * 0.55, arm * 0.5], [arm * 0.5, H * 0.55]]) {
      svg += svgCircle(hx, hy, clampDia * 0.5, 'CUT');
      dxf.push({ layer: 'CUT', points: circlePts(hx, hy, clampDia * 0.5, 20), closed: true });
    }

    return buildOutput(svg, dxf, W, H, 1, 5, -5, -5);
  }
}
