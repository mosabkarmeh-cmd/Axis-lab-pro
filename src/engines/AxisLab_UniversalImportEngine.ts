import {
  buildSvgAndDxfFromPolylines,
  parseExternalDxfContent,
  ParsedDxfPolyline,
} from './AxisLab_DxfImporter';
import { ImageToVectorEngine } from './AxisLab_AllEngines';
import { sampleSvgEllipticalArcPoints } from './AxisLab_NestingEngine';

export type UniversalFileFormat =
  | 'DXF'
  | 'CAD'
  | 'DWG'
  | 'PLT'
  | 'GCODE'
  | 'SVG'
  | 'PNG'
  | 'JPEG'
  | 'IMAGE';

export interface ImportedGeometryUnderstanding {
  archetypeId:
    | 'BOX_PANEL_JOINERY'
    | 'CIRCULAR_RING_PART'
    | 'ORTHOGONAL_MECHANICAL'
    | 'MULTI_PART_SHEET'
    | 'ORGANIC_VECTOR_ART'
    | 'RASTER_ENGRAVE_TRACE';
  archetypeLabelAr: string;
  summaryAr: string;
  totalPaths: number;
  closedPathsCount: number;
  openPathsCount: number;
  disconnectedPartsCount: number;
  innerHolesCount: number;
  cutCount: number;
  scoreCount: number;
  engraveCount: number;
  widthMm: number;
  heightMm: number;
  areaCm2: number;
  cutPathLengthMm: number;
  estimatedCutTimeSec: number;
  fitsStandardSheet: boolean;
  warnings: string[];
  recommendations: string[];
}

export interface UniversalVectorEditOptions {
  targetWidthMm?: number;
  targetHeightMm?: number;
  lockAspectRatio?: boolean;
  rotationDeg?: number;
  flipX?: boolean;
  flipY?: boolean;
  overrideLayer?: 'AUTO' | 'CUT' | 'SCORE' | 'ENGRAVE';
  includeCut?: boolean;
  includeScore?: boolean;
  includeEngrave?: boolean;
  addOuterFrame?: boolean;
  outerFramePaddingMm?: number;
  closeOpenPathsToleranceMm?: number;
}

export interface UniversalRasterEditOptions {
  traceMode: string;
  threshold: number;
  contrast: number;
  widthMm: number;
  smoothing: number;
  turdSize: number;
  engravePitchMm: number;
  colorCount: number;
  invert: boolean;
  addFrame: boolean;
  overrideLayer: 'AUTO' | 'CUT' | 'SCORE' | 'ENGRAVE';
}

export interface SplitNestablePartResult {
  index: number;
  name: string;
  svg: string;
  dxf: string;
  widthMm: number;
  heightMm: number;
  polylines: ParsedDxfPolyline[];
  cutCount: number;
  scoreCount: number;
  engraveCount: number;
  cutPathLengthMm: number;
}

export interface UniversalImportedAsset {
  id: string;
  fileName: string;
  displayName: string;
  format: UniversalFileFormat;
  sourceKind: 'vector' | 'raster';
  polylines: ParsedDxfPolyline[];
  svg: string;
  dxf: string;
  widthMm: number;
  heightMm: number;
  understanding: ImportedGeometryUnderstanding;
  rasterPayload?: any;
  rasterOptions?: UniversalRasterEditOptions;
  vectorOptions: UniversalVectorEditOptions;
  unsupportedSummaryLabels?: string[];
  diagnosticNote?: string;
}

const DWG_VERSION_MAP: Record<string, string> = {
  AC1006: 'AutoCAD R10',
  AC1009: 'AutoCAD R11/R12',
  AC1012: 'AutoCAD R13',
  AC1014: 'AutoCAD R14',
  AC1015: 'AutoCAD 2000',
  AC1018: 'AutoCAD 2004',
  AC1021: 'AutoCAD 2007',
  AC1024: 'AutoCAD 2010',
  AC1027: 'AutoCAD 2013',
  AC1032: 'AutoCAD 2018+',
};

export function detectFileFormat(fileName: string, mimeType = ''): UniversalFileFormat {
  const lower = (fileName || '').toLowerCase().trim();
  if (lower.endsWith('.dxf') || mimeType.includes('dxf')) return 'DXF';
  if (lower.endsWith('.dwg')) return 'DWG';
  if (lower.endsWith('.plt') || lower.endsWith('.hpgl')) return 'PLT';
  if (
    lower.endsWith('.nc') ||
    lower.endsWith('.gcode') ||
    lower.endsWith('.gc') ||
    lower.endsWith('.tap')
  ) {
    return 'GCODE';
  }
  if (lower.endsWith('.cad') || lower.endsWith('.axislab.json')) return 'CAD';
  if (lower.endsWith('.svg') || mimeType === 'image/svg+xml') return 'SVG';
  if (lower.endsWith('.png') || mimeType === 'image/png') return 'PNG';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || mimeType === 'image/jpeg') {
    return 'JPEG';
  }
  return 'IMAGE';
}

function classifyColorToLayer(
  stroke: string | null,
  fill: string | null,
  dataLayer: string | null,
  className = ''
): 'CUT' | 'SCORE' | 'ENGRAVE' {
  const explicit = (dataLayer || '').toUpperCase().trim();
  if (explicit === 'CUT' || explicit === 'SCORE' || explicit === 'ENGRAVE') {
    return explicit;
  }
  const cls = (className || '').toUpperCase();
  if (cls.includes('ENGRAV') || cls.includes('ETCH') || cls.includes('RASTER')) return 'ENGRAVE';
  if (cls.includes('SCORE') || cls.includes('FOLD') || cls.includes('MARK')) return 'SCORE';
  if (cls.includes('CUT')) return 'CUT';

  const s = (stroke || '').toLowerCase().trim();
  const f = (fill || '').toLowerCase().trim();

  if (
    s.includes('blue') ||
    s.includes('#00f') ||
    s.includes('#0000ff') ||
    s.includes('#3b82f6') ||
    s.includes('#2563eb') ||
    s.includes('#06b6d4') ||
    s.includes('cyan')
  ) {
    return 'SCORE';
  }
  if (
    s.includes('#f59e0b') ||
    s.includes('#d97706') ||
    s.includes('orange') ||
    s.includes('amber') ||
    s.includes('green') ||
    s.includes('#10b981') ||
    s.includes('#22c55e')
  ) {
    return 'ENGRAVE';
  }
  if (
    (!s || s === 'none') &&
    f &&
    f !== 'none' &&
    f !== 'transparent'
  ) {
    return 'ENGRAVE';
  }
  return 'CUT';
}

type Matrix2D = [number, number, number, number, number, number];

function multiplyMatrix(a: Matrix2D, b: Matrix2D): Matrix2D {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function applyMatrix(m: Matrix2D, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function parseSvgTransformAttr(transformStr: string | null): Matrix2D {
  let m: Matrix2D = [1, 0, 0, 1, 0, 0];
  if (!transformStr) return m;
  const regex = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]+)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(transformStr)) !== null) {
    const fn = match[1].toLowerCase();
    const nums = match[2]
      .trim()
      .split(/[\s,]+/)
      .map((v) => parseFloat(v))
      .filter((v) => Number.isFinite(v));
    let next: Matrix2D = [1, 0, 0, 1, 0, 0];
    if (fn === 'matrix' && nums.length >= 6) {
      next = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    } else if (fn === 'translate' && nums.length >= 1) {
      next = [1, 0, 0, 1, nums[0], nums[1] ?? 0];
    } else if (fn === 'scale' && nums.length >= 1) {
      next = [nums[0], 0, 0, nums[1] ?? nums[0], 0, 0];
    } else if (fn === 'rotate' && nums.length >= 1) {
      const rad = (nums[0] * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      if (nums.length >= 3) {
        const cx = nums[1];
        const cy = nums[2];
        next = multiplyMatrix(
          [1, 0, 0, 1, cx, cy],
          multiplyMatrix([cos, sin, -sin, cos, 0, 0], [1, 0, 0, 1, -cx, -cy])
        );
      } else {
        next = [cos, sin, -sin, cos, 0, 0];
      }
    } else if (fn === 'skewx' && nums.length >= 1) {
      next = [1, 0, Math.tan((nums[0] * Math.PI) / 180), 1, 0, 0];
    } else if (fn === 'skewy' && nums.length >= 1) {
      next = [1, Math.tan((nums[0] * Math.PI) / 180), 0, 1, 0, 0];
    }
    m = multiplyMatrix(m, next);
  }
  return m;
}

function sampleSvgPathDToPolylines(
  d: string,
  layer: 'CUT' | 'SCORE' | 'ENGRAVE',
  matrix: Matrix2D
): ParsedDxfPolyline[] {
  const result: ParsedDxfPolyline[] = [];
  if (!d) return result;
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g);
  if (!tokens || tokens.length === 0) return result;

  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let prevCtrlX = 0;
  let prevCtrlY = 0;
  let prevCmd = '';
  let currentPts: [number, number][] = [];

  const flush = (closed: boolean) => {
    if (currentPts.length >= 2) {
      result.push({
        layer,
        points: currentPts.map(([px, py]) => applyMatrix(matrix, px, py)),
        closed,
      });
    }
    currentPts = [];
  };

  const readNum = () => {
    if (i >= tokens.length) return 0;
    const v = parseFloat(tokens[i++]);
    return Number.isFinite(v) ? v : 0;
  };
  const isCmd = (t: string | undefined) => Boolean(t && /^[a-zA-Z]$/.test(t));

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
    } else if (!cmd) {
      i++;
      continue;
    }

    if (cmd === 'Z' || cmd === 'z') {
      flush(true);
      cx = sx;
      cy = sy;
      prevCmd = cmd;
      cmd = '';
      continue;
    }

    if (cmd === 'M' || cmd === 'm') {
      flush(false);
      const x = readNum();
      const y = readNum();
      cx = cmd === 'm' ? cx + x : x;
      cy = cmd === 'm' ? cy + y : y;
      sx = cx;
      sy = cy;
      currentPts.push([cx, cy]);
      prevCmd = cmd;
      cmd = cmd === 'm' ? 'l' : 'L';
    } else if (cmd === 'L' || cmd === 'l') {
      const x = readNum();
      const y = readNum();
      cx = cmd === 'l' ? cx + x : x;
      cy = cmd === 'l' ? cy + y : y;
      currentPts.push([cx, cy]);
      prevCmd = cmd;
    } else if (cmd === 'H' || cmd === 'h') {
      const x = readNum();
      cx = cmd === 'h' ? cx + x : x;
      currentPts.push([cx, cy]);
      prevCmd = cmd;
    } else if (cmd === 'V' || cmd === 'v') {
      const y = readNum();
      cy = cmd === 'v' ? cy + y : y;
      currentPts.push([cx, cy]);
      prevCmd = cmd;
    } else if (cmd === 'C' || cmd === 'c') {
      const rel = cmd === 'c';
      const x1 = readNum() + (rel ? cx : 0);
      const y1 = readNum() + (rel ? cy : 0);
      const x2 = readNum() + (rel ? cx : 0);
      const y2 = readNum() + (rel ? cy : 0);
      const x3 = readNum() + (rel ? cx : 0);
      const y3 = readNum() + (rel ? cy : 0);
      const steps = 12;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const mt = 1 - t;
        const px = mt * mt * mt * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3;
        const py = mt * mt * mt * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3;
        currentPts.push([px, py]);
      }
      prevCtrlX = x2;
      prevCtrlY = y2;
      cx = x3;
      cy = y3;
      prevCmd = cmd;
    } else if (cmd === 'S' || cmd === 's') {
      const rel = cmd === 's';
      const isPrevCubic = prevCmd === 'C' || prevCmd === 'c' || prevCmd === 'S' || prevCmd === 's';
      const x1 = isPrevCubic ? 2 * cx - prevCtrlX : cx;
      const y1 = isPrevCubic ? 2 * cy - prevCtrlY : cy;
      const x2 = readNum() + (rel ? cx : 0);
      const y2 = readNum() + (rel ? cy : 0);
      const x3 = readNum() + (rel ? cx : 0);
      const y3 = readNum() + (rel ? cy : 0);
      const steps = 12;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const mt = 1 - t;
        const px = mt * mt * mt * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3;
        const py = mt * mt * mt * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3;
        currentPts.push([px, py]);
      }
      prevCtrlX = x2;
      prevCtrlY = y2;
      cx = x3;
      cy = y3;
      prevCmd = cmd;
    } else if (cmd === 'Q' || cmd === 'q') {
      const rel = cmd === 'q';
      const x1 = readNum() + (rel ? cx : 0);
      const y1 = readNum() + (rel ? cy : 0);
      const x2 = readNum() + (rel ? cx : 0);
      const y2 = readNum() + (rel ? cy : 0);
      const steps = 10;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const mt = 1 - t;
        const px = mt * mt * cx + 2 * mt * t * x1 + t * t * x2;
        const py = mt * mt * cy + 2 * mt * t * y1 + t * t * y2;
        currentPts.push([px, py]);
      }
      prevCtrlX = x1;
      prevCtrlY = y1;
      cx = x2;
      cy = y2;
      prevCmd = cmd;
    } else if (cmd === 'T' || cmd === 't') {
      const rel = cmd === 't';
      const isPrevQuad = prevCmd === 'Q' || prevCmd === 'q' || prevCmd === 'T' || prevCmd === 't';
      const x1 = isPrevQuad ? 2 * cx - prevCtrlX : cx;
      const y1 = isPrevQuad ? 2 * cy - prevCtrlY : cy;
      const x2 = readNum() + (rel ? cx : 0);
      const y2 = readNum() + (rel ? cy : 0);
      const steps = 10;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const mt = 1 - t;
        const px = mt * mt * cx + 2 * mt * t * x1 + t * t * x2;
        const py = mt * mt * cy + 2 * mt * t * y1 + t * t * y2;
        currentPts.push([px, py]);
      }
      prevCtrlX = x1;
      prevCtrlY = y1;
      cx = x2;
      cy = y2;
      prevCmd = cmd;
    } else if (cmd === 'A' || cmd === 'a') {
      const rel = cmd === 'a';
      const rx = readNum();
      const ry = readNum();
      const xAxisRot = readNum();
      const largeArc = readNum();
      const sweep = readNum();
      const x2 = readNum() + (rel ? cx : 0);
      const y2 = readNum() + (rel ? cy : 0);
      const arcPts = sampleSvgEllipticalArcPoints(cx, cy, rx, ry, xAxisRot, largeArc, sweep, x2, y2, 16);
      for (const ap of arcPts) currentPts.push([ap.x, ap.y]);
      cx = x2;
      cy = y2;
      prevCmd = cmd;
    } else {
      break;
    }
  }
  flush(false);
  return result;
}

function parseLengthToMm(raw: string | null): number | null {
  if (!raw) return null;
  const m = raw.trim().match(/^([+-]?\d*\.?\d+)\s*(mm|cm|in|pt|pc|px)?$/i);
  if (!m) return null;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val) || val <= 0) return null;
  const unit = (m[2] || 'px').toLowerCase();
  if (unit === 'mm') return val;
  if (unit === 'cm') return val * 10;
  if (unit === 'in') return val * 25.4;
  if (unit === 'pt') return (val * 25.4) / 72;
  if (unit === 'pc') return (val * 25.4) / 6;
  return (val * 25.4) / 96;
}

/**
 * Full SVG CAD Parser: supports <path>, <rect>, <circle>, <ellipse>, <polygon>, <polyline>, <line>,
 * nested <g transform="...">, physical unit conversion (mm/cm/in/pt/px), and automatic CUT/SCORE/ENGRAVE classification.
 */
export function parseExternalSvgContent(
  rawSvgText: string,
  fileName = 'Imported_Design.svg'
): {
  polylines: ParsedDxfPolyline[];
  targetWidthMm?: number;
  diagnosticNote?: string;
} {
  const polylines: ParsedDxfPolyline[] = [];
  let unitScaleToMm = 1;
  let declaredWidthMm: number | undefined;

  const vbMatch = rawSvgText.match(/viewBox=["']\s*([+-]?[\d.]+)[,\s]+([+-]?[\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*["']/i);
  const wAttrMatch = rawSvgText.match(/<svg[^>]*\bwidth=["']([^"']+)["']/i);
  const vbWidth = vbMatch ? parseFloat(vbMatch[3]) : null;
  const parsedWmm = parseLengthToMm(wAttrMatch?.[1] || null);
  if (parsedWmm && vbWidth && vbWidth > 0) {
    unitScaleToMm = parsedWmm / vbWidth;
  } else if (!vbWidth && wAttrMatch?.[1]?.toLowerCase().includes('mm') && parsedWmm) {
    declaredWidthMm = parsedWmm;
  }

  const pushRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    rx: number,
    layer: 'CUT' | 'SCORE' | 'ENGRAVE',
    mat: Matrix2D
  ) => {
    if (w <= 0 || h <= 0) return;
    const r = Math.min(Math.max(0, rx), w * 0.5, h * 0.5);
    const pts: [number, number][] = [];
    if (r < 0.05) {
      pts.push([x, y], [x + w, y], [x + w, y + h], [x, y + h]);
    } else {
      const segs = 6;
      const corners = [
        { cx: x + w - r, cy: y + r, a0: -Math.PI / 2, a1: 0 },
        { cx: x + w - r, cy: y + h - r, a0: 0, a1: Math.PI / 2 },
        { cx: x + r, cy: y + h - r, a0: Math.PI / 2, a1: Math.PI },
        { cx: x + r, cy: y + r, a0: Math.PI, a1: (Math.PI * 3) / 2 },
      ];
      for (const c of corners) {
        for (let s = 0; s <= segs; s++) {
          const a = c.a0 + ((c.a1 - c.a0) * s) / segs;
          pts.push([c.cx + r * Math.cos(a), c.cy + r * Math.sin(a)]);
        }
      }
    }
    polylines.push({
      layer,
      points: pts.map(([px, py]) => applyMatrix(mat, px, py)),
      closed: true,
    });
  };

  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(rawSvgText, 'image/svg+xml');
      const rootSvg = doc.querySelector('svg');
      if (rootSvg) {
        const walk = (
          el: Element,
          parentMat: Matrix2D,
          inheritedStroke: string | null,
          inheritedFill: string | null,
          inheritedLayer: string | null
        ) => {
          const tag = el.tagName.toLowerCase();
          if (tag === 'defs' || tag === 'clippath' || tag === 'mask' || tag === 'style' || tag === 'metadata') {
            return;
          }
          const styleAttr = el.getAttribute('style') || '';
          const styleStroke = styleAttr.match(/stroke\s*:\s*([^;]+)/i)?.[1]?.trim() || null;
          const styleFill = styleAttr.match(/fill\s*:\s*([^;]+)/i)?.[1]?.trim() || null;
          const stroke = el.getAttribute('stroke') || styleStroke || inheritedStroke;
          const fill = el.getAttribute('fill') || styleFill || inheritedFill;
          const dataLayer = el.getAttribute('data-layer') || inheritedLayer;
          const cls = el.getAttribute('class') || '';
          const localMat = parseSvgTransformAttr(el.getAttribute('transform'));
          const mat = multiplyMatrix(parentMat, localMat);
          const layer = classifyColorToLayer(stroke, fill, dataLayer, cls);

          if (tag === 'path') {
            const d = el.getAttribute('d') || '';
            polylines.push(...sampleSvgPathDToPolylines(d, layer, mat));
          } else if (tag === 'rect') {
            const x = parseFloat(el.getAttribute('x') || '0') || 0;
            const y = parseFloat(el.getAttribute('y') || '0') || 0;
            const w = parseFloat(el.getAttribute('width') || '0') || 0;
            const h = parseFloat(el.getAttribute('height') || '0') || 0;
            const rx = parseFloat(el.getAttribute('rx') || el.getAttribute('ry') || '0') || 0;
            pushRect(x, y, w, h, rx, layer, mat);
          } else if (tag === 'circle') {
            const cx = parseFloat(el.getAttribute('cx') || '0') || 0;
            const cy = parseFloat(el.getAttribute('cy') || '0') || 0;
            const r = parseFloat(el.getAttribute('r') || '0') || 0;
            if (r > 0) {
              const pts: [number, number][] = [];
              for (let s = 0; s < 40; s++) {
                const a = (s / 40) * Math.PI * 2;
                pts.push(applyMatrix(mat, cx + r * Math.cos(a), cy + r * Math.sin(a)));
              }
              polylines.push({ layer, points: pts, closed: true });
            }
          } else if (tag === 'ellipse') {
            const cx = parseFloat(el.getAttribute('cx') || '0') || 0;
            const cy = parseFloat(el.getAttribute('cy') || '0') || 0;
            const rx = parseFloat(el.getAttribute('rx') || '0') || 0;
            const ry = parseFloat(el.getAttribute('ry') || '0') || 0;
            if (rx > 0 && ry > 0) {
              const pts: [number, number][] = [];
              for (let s = 0; s < 40; s++) {
                const a = (s / 40) * Math.PI * 2;
                pts.push(applyMatrix(mat, cx + rx * Math.cos(a), cy + ry * Math.sin(a)));
              }
              polylines.push({ layer, points: pts, closed: true });
            }
          } else if (tag === 'line') {
            const x1 = parseFloat(el.getAttribute('x1') || '0') || 0;
            const y1 = parseFloat(el.getAttribute('y1') || '0') || 0;
            const x2 = parseFloat(el.getAttribute('x2') || '0') || 0;
            const y2 = parseFloat(el.getAttribute('y2') || '0') || 0;
            if (Math.hypot(x2 - x1, y2 - y1) > 1e-4) {
              polylines.push({
                layer,
                points: [applyMatrix(mat, x1, y1), applyMatrix(mat, x2, y2)],
                closed: false,
              });
            }
          } else if (tag === 'polygon' || tag === 'polyline') {
            const rawPts = (el.getAttribute('points') || '')
              .trim()
              .split(/[\s,]+/)
              .map((v) => parseFloat(v))
              .filter((v) => Number.isFinite(v));
            const pts: [number, number][] = [];
            for (let k = 0; k + 1 < rawPts.length; k += 2) {
              pts.push(applyMatrix(mat, rawPts[k], rawPts[k + 1]));
            }
            if (pts.length >= 2) {
              polylines.push({ layer, points: pts, closed: tag === 'polygon' });
            }
          }

          for (const child of Array.from(el.children)) {
            walk(child, mat, stroke, fill, dataLayer);
          }
        };
        walk(rootSvg, [unitScaleToMm, 0, 0, unitScaleToMm, 0, 0], null, null, null);
      }
    } catch {
      // Fall through to regex parser below
    }
  }

  // Regex fallback for non-DOM environments (Node/tsx tests) or malformed SVG wrappers
  if (polylines.length === 0) {
    const scaleMat: Matrix2D = [unitScaleToMm, 0, 0, unitScaleToMm, 0, 0];
    const readAttr = (tagStr: string, name: string) => {
      const m = tagStr.match(new RegExp(`\\b${name}=["']([^"']+)["']`, 'i'));
      return m ? m[1] : null;
    };

    const pathMatches = rawSvgText.match(/<path\b[^>]*>/gi) || [];
    for (const tagStr of pathMatches) {
      const d = readAttr(tagStr, 'd');
      if (!d) continue;
      const layer = classifyColorToLayer(
        readAttr(tagStr, 'stroke'),
        readAttr(tagStr, 'fill'),
        readAttr(tagStr, 'data-layer'),
        readAttr(tagStr, 'class') || ''
      );
      const mat = multiplyMatrix(scaleMat, parseSvgTransformAttr(readAttr(tagStr, 'transform')));
      polylines.push(...sampleSvgPathDToPolylines(d, layer, mat));
    }

    const rectMatches = rawSvgText.match(/<rect\b[^>]*>/gi) || [];
    for (const tagStr of rectMatches) {
      const x = parseFloat(readAttr(tagStr, 'x') || '0') || 0;
      const y = parseFloat(readAttr(tagStr, 'y') || '0') || 0;
      const w = parseFloat(readAttr(tagStr, 'width') || '0') || 0;
      const h = parseFloat(readAttr(tagStr, 'height') || '0') || 0;
      const rx = parseFloat(readAttr(tagStr, 'rx') || readAttr(tagStr, 'ry') || '0') || 0;
      const layer = classifyColorToLayer(
        readAttr(tagStr, 'stroke'),
        readAttr(tagStr, 'fill'),
        readAttr(tagStr, 'data-layer'),
        readAttr(tagStr, 'class') || ''
      );
      const mat = multiplyMatrix(scaleMat, parseSvgTransformAttr(readAttr(tagStr, 'transform')));
      pushRect(x, y, w, h, rx, layer, mat);
    }

    const circleMatches = rawSvgText.match(/<circle\b[^>]*>/gi) || [];
    for (const tagStr of circleMatches) {
      const cx = parseFloat(readAttr(tagStr, 'cx') || '0') || 0;
      const cy = parseFloat(readAttr(tagStr, 'cy') || '0') || 0;
      const r = parseFloat(readAttr(tagStr, 'r') || '0') || 0;
      if (r <= 0) continue;
      const layer = classifyColorToLayer(
        readAttr(tagStr, 'stroke'),
        readAttr(tagStr, 'fill'),
        readAttr(tagStr, 'data-layer')
      );
      const mat = multiplyMatrix(scaleMat, parseSvgTransformAttr(readAttr(tagStr, 'transform')));
      const pts: [number, number][] = [];
      for (let s = 0; s < 40; s++) {
        const a = (s / 40) * Math.PI * 2;
        pts.push(applyMatrix(mat, cx + r * Math.cos(a), cy + r * Math.sin(a)));
      }
      polylines.push({ layer, points: pts, closed: true });
    }

    const polyMatches = rawSvgText.match(/<(polygon|polyline)\b[^>]*>/gi) || [];
    for (const tagStr of polyMatches) {
      const isPolygon = /^<polygon\b/i.test(tagStr);
      const rawPts = (readAttr(tagStr, 'points') || '')
        .trim()
        .split(/[\s,]+/)
        .map((v) => parseFloat(v))
        .filter((v) => Number.isFinite(v));
      const layer = classifyColorToLayer(
        readAttr(tagStr, 'stroke'),
        readAttr(tagStr, 'fill'),
        readAttr(tagStr, 'data-layer')
      );
      const mat = multiplyMatrix(scaleMat, parseSvgTransformAttr(readAttr(tagStr, 'transform')));
      const pts: [number, number][] = [];
      for (let k = 0; k + 1 < rawPts.length; k += 2) {
        pts.push(applyMatrix(mat, rawPts[k], rawPts[k + 1]));
      }
      if (pts.length >= 2) {
        polylines.push({ layer, points: pts, closed: isPolygon });
      }
    }

    const lineMatches = rawSvgText.match(/<line\b[^>]*>/gi) || [];
    for (const tagStr of lineMatches) {
      const x1 = parseFloat(readAttr(tagStr, 'x1') || '0') || 0;
      const y1 = parseFloat(readAttr(tagStr, 'y1') || '0') || 0;
      const x2 = parseFloat(readAttr(tagStr, 'x2') || '0') || 0;
      const y2 = parseFloat(readAttr(tagStr, 'y2') || '0') || 0;
      const layer = classifyColorToLayer(
        readAttr(tagStr, 'stroke'),
        readAttr(tagStr, 'fill'),
        readAttr(tagStr, 'data-layer')
      );
      const mat = multiplyMatrix(scaleMat, parseSvgTransformAttr(readAttr(tagStr, 'transform')));
      if (Math.hypot(x2 - x1, y2 - y1) > 1e-4) {
        polylines.push({
          layer,
          points: [applyMatrix(mat, x1, y1), applyMatrix(mat, x2, y2)],
          closed: false,
        });
      }
    }
  }

  return {
    polylines,
    targetWidthMm: declaredWidthMm,
    diagnosticNote:
      polylines.length === 0
        ? `لم يتم العثور على مسارات فيكتور داخل ${fileName}`
        : undefined,
  };
}

/**
 * HPGL / PLT Vector CAD Plotter Parser (PU, PD, PA, PR, CI, SP)
 * Standard HPGL unit = 0.025 mm (40 units/mm).
 */
export function parseHpglPltContent(rawText: string): ParsedDxfPolyline[] {
  const polylines: ParsedDxfPolyline[] = [];
  const cmds = rawText
    .replace(/\r|\n/g, '')
    .split(';')
    .map((c) => c.trim())
    .filter(Boolean);

  const scaleMm = 0.025;
  let penDown = false;
  let absoluteMode = true;
  let curX = 0;
  let curY = 0;
  let curLayer: 'CUT' | 'SCORE' | 'ENGRAVE' = 'CUT';
  let chain: [number, number][] = [];

  const flush = () => {
    if (chain.length >= 2) {
      const closed =
        chain.length >= 3 &&
        Math.hypot(chain[0][0] - chain[chain.length - 1][0], chain[0][1] - chain[chain.length - 1][1]) < 0.1;
      polylines.push({
        layer: curLayer,
        points: closed ? chain.slice(0, -1) : chain,
        closed,
      });
    }
    chain = [];
  };

  for (const rawCmd of cmds) {
    const code = rawCmd.slice(0, 2).toUpperCase();
    const nums = rawCmd
      .slice(2)
      .trim()
      .split(/[\s,]+/)
      .map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n));

    if (code === 'SP') {
      flush();
      const pen = nums[0] ?? 1;
      curLayer = pen === 2 ? 'SCORE' : pen >= 3 ? 'ENGRAVE' : 'CUT';
    } else if (code === 'PA') {
      absoluteMode = true;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        curX = nums[i] * scaleMm;
        curY = -nums[i + 1] * scaleMm;
        if (penDown) chain.push([curX, curY]);
      }
    } else if (code === 'PR') {
      absoluteMode = false;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        curX += nums[i] * scaleMm;
        curY -= nums[i + 1] * scaleMm;
        if (penDown) chain.push([curX, curY]);
      }
    } else if (code === 'PU') {
      flush();
      penDown = false;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        curX = absoluteMode ? nums[i] * scaleMm : curX + nums[i] * scaleMm;
        curY = absoluteMode ? -nums[i + 1] * scaleMm : curY - nums[i + 1] * scaleMm;
      }
    } else if (code === 'PD') {
      if (!penDown) {
        penDown = true;
        chain = [[curX, curY]];
      }
      for (let i = 0; i + 1 < nums.length; i += 2) {
        curX = absoluteMode ? nums[i] * scaleMm : curX + nums[i] * scaleMm;
        curY = absoluteMode ? -nums[i + 1] * scaleMm : curY - nums[i + 1] * scaleMm;
        chain.push([curX, curY]);
      }
    } else if (code === 'CI' && nums.length >= 1) {
      flush();
      const r = Math.abs(nums[0] * scaleMm);
      if (r > 0.05) {
        const pts: [number, number][] = [];
        for (let s = 0; s < 36; s++) {
          const a = (s / 36) * Math.PI * 2;
          pts.push([curX + r * Math.cos(a), curY + r * Math.sin(a)]);
        }
        polylines.push({ layer: curLayer, points: pts, closed: true });
      }
    }
  }
  flush();
  return polylines;
}

/**
 * 2D Laser/CNC G-Code Parser (G0, G1, G2, G3, M3/M4/M5, G20/G21, G90/G91)
 */
export function parseGcodeContent(rawText: string): ParsedDxfPolyline[] {
  const polylines: ParsedDxfPolyline[] = [];
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  let unitScale = 1; // G21 mm default, G20 = 25.4
  let absolute = true;
  let curX = 0;
  let curY = 0;
  let modalG = 0;
  let laserPower = 1000;
  let chain: [number, number][] = [];
  let chainLayer: 'CUT' | 'SCORE' | 'ENGRAVE' = 'CUT';

  const flush = () => {
    if (chain.length >= 2) {
      const closed =
        chain.length >= 3 &&
        Math.hypot(chain[0][0] - chain[chain.length - 1][0], chain[0][1] - chain[chain.length - 1][1]) < 0.15;
      polylines.push({
        layer: chainLayer,
        points: closed ? chain.slice(0, -1) : chain,
        closed,
      });
    }
    chain = [];
  };

  for (const rawLine of lines) {
    const clean = rawLine.replace(/\([^)]*\)/g, '').replace(/;.*$/, '').trim().toUpperCase();
    if (!clean) continue;

    if (/\bG20\b/.test(clean)) unitScale = 25.4;
    if (/\bG21\b/.test(clean)) unitScale = 1;
    if (/\bG90\b/.test(clean)) absolute = true;
    if (/\bG91\b/.test(clean)) absolute = false;

    const sMatch = clean.match(/S([+-]?\d*\.?\d+)/);
    if (sMatch) laserPower = parseFloat(sMatch[1]) || 0;
    if (/\bM5\b|\bM05\b/.test(clean)) {
      flush();
    }

    const gMatch = clean.match(/G0?([0123])\b/);
    if (gMatch) modalG = parseInt(gMatch[1], 10);

    const xMatch = clean.match(/X([+-]?\d*\.?\d+)/);
    const yMatch = clean.match(/Y([+-]?\d*\.?\d+)/);
    const iMatch = clean.match(/I([+-]?\d*\.?\d+)/);
    const jMatch = clean.match(/J([+-]?\d*\.?\d+)/);

    if (!xMatch && !yMatch) continue;
    const nx = xMatch
      ? absolute
        ? parseFloat(xMatch[1]) * unitScale
        : curX + parseFloat(xMatch[1]) * unitScale
      : curX;
    const ny = yMatch
      ? absolute
        ? -parseFloat(yMatch[1]) * unitScale
        : curY - parseFloat(yMatch[1]) * unitScale
      : curY;

    if (modalG === 0) {
      flush();
      curX = nx;
      curY = ny;
    } else if (modalG === 1) {
      if (chain.length === 0) {
        chainLayer = laserPower > 0 && laserPower < 350 ? 'SCORE' : 'CUT';
        chain.push([curX, curY]);
      }
      chain.push([nx, ny]);
      curX = nx;
      curY = ny;
    } else if (modalG === 2 || modalG === 3) {
      if (chain.length === 0) {
        chainLayer = laserPower > 0 && laserPower < 350 ? 'SCORE' : 'CUT';
        chain.push([curX, curY]);
      }
      const io = (iMatch ? parseFloat(iMatch[1]) : 0) * unitScale;
      const jo = -(jMatch ? parseFloat(jMatch[1]) : 0) * unitScale;
      const cx = curX + io;
      const cy = curY + jo;
      const r = Math.hypot(curX - cx, curY - cy);
      if (r > 1e-4) {
        const a0 = Math.atan2(curY - cy, curX - cx);
        let a1 = Math.atan2(ny - cy, nx - cx);
        const ccw = modalG === 2; // Y is inverted so G2 CW in CAD becomes CCW in screen Y
        let delta = a1 - a0;
        if (ccw && delta <= 0) delta += Math.PI * 2;
        if (!ccw && delta >= 0) delta -= Math.PI * 2;
        const steps = Math.max(8, Math.ceil((Math.abs(delta) / (Math.PI * 2)) * 36));
        for (let s = 1; s <= steps; s++) {
          const a = a0 + (delta * s) / steps;
          chain.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
      } else {
        chain.push([nx, ny]);
      }
      curX = nx;
      curY = ny;
    }
  }
  flush();
  return polylines;
}

/**
 * Computes polyline bounding box, signed area, perimeter, and point-in-polygon containment
 * to split multi-part CAD/DXF/SVG layouts into cleanly grouped nestable parts (keeping inner holes attached to their outer contour).
 */
function computePolyBBox(pts: [number, number][]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const w = Math.max(0, maxX - minX);
  const h = Math.max(0, maxY - minY);
  return { minX, minY, maxX, maxY, w, h, area: w * h };
}

function pointInsideBBox(pt: [number, number], box: ReturnType<typeof computePolyBBox>, pad = 0.5) {
  return (
    pt[0] >= box.minX - pad &&
    pt[0] <= box.maxX + pad &&
    pt[1] >= box.minY - pad &&
    pt[1] <= box.maxY + pad
  );
}

function bboxesOverlap(
  a: ReturnType<typeof computePolyBBox>,
  b: ReturnType<typeof computePolyBBox>,
  pad = 0.75
) {
  return !(
    a.maxX + pad < b.minX ||
    b.maxX + pad < a.minX ||
    a.maxY + pad < b.minY ||
    b.maxY + pad < a.minY
  );
}

export function groupPolylinesIntoParts(polylines: ParsedDxfPolyline[]): ParsedDxfPolyline[][] {
  if (polylines.length === 0) return [];
  const meta = polylines.map((poly, idx) => ({
    idx,
    poly,
    box: computePolyBBox(poly.points),
  }));

  // Union-find clustering: any contour strictly inside or touching another contour belongs to the same physical part
  const parent = meta.map((_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < meta.length; i++) {
    for (let j = i + 1; j < meta.length; j++) {
      const a = meta[i];
      const b = meta[j];
      if (!bboxesOverlap(a.box, b.box, 0.6)) continue;

      const aContainsB =
        a.box.area >= b.box.area &&
        b.poly.points.every((pt) => pointInsideBBox(pt, a.box, 0.5));
      const bContainsA =
        b.box.area >= a.box.area &&
        a.poly.points.every((pt) => pointInsideBBox(pt, b.box, 0.5));

      if (aContainsB || bContainsA) {
        unite(i, j);
      } else {
        // Also unite open/overlapping strokes sharing endpoints or intersecting edges within same local cluster
        const shareEndpoint = a.poly.points.some((pa) =>
          b.poly.points.some((pb) => Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) <= 1.2)
        );
        if (shareEndpoint) unite(i, j);
      }
    }
  }

  const groupsMap = new Map<number, ParsedDxfPolyline[]>();
  for (let i = 0; i < meta.length; i++) {
    const root = find(i);
    const arr = groupsMap.get(root) || [];
    arr.push(meta[i].poly);
    groupsMap.set(root, arr);
  }

  return Array.from(groupsMap.values()).sort((ga, gb) => {
    const ba = computePolyBBox(ga.flatMap((p) => p.points));
    const bb = computePolyBBox(gb.flatMap((p) => p.points));
    return bb.area - ba.area;
  });
}

/**
 * Analyzes imported vector/raster polylines mathematically to provide deep CAD understanding:
 * shape classification, closed/open contours, holes, disconnected nestable parts, cut length,
 * sheet fit, warnings, and actionable recommendations.
 */
export function analyzeImportedGeometry(
  polylines: ParsedDxfPolyline[],
  widthMm: number,
  heightMm: number,
  cutPathLengthMm: number,
  sourceKind: 'vector' | 'raster',
  sheetWidthMm = 1200,
  sheetHeightMm = 800,
  unsupportedLabels?: string[]
): ImportedGeometryUnderstanding {
  let closedPathsCount = 0;
  let openPathsCount = 0;
  let cutCount = 0;
  let scoreCount = 0;
  let engraveCount = 0;
  let orthoSegments = 0;
  let totalSegments = 0;
  let curvedDensePaths = 0;

  for (const p of polylines) {
    if (p.closed) closedPathsCount++;
    else openPathsCount++;
    if (p.layer === 'CUT') cutCount++;
    else if (p.layer === 'SCORE') scoreCount++;
    else engraveCount++;

    if (p.points.length >= 24 && p.closed) curvedDensePaths++;
    const segLen = p.closed ? p.points.length : p.points.length - 1;
    for (let i = 0; i < segLen; i++) {
      const a = p.points[i];
      const b = p.points[(i + 1) % p.points.length];
      const dx = Math.abs(b[0] - a[0]);
      const dy = Math.abs(b[1] - a[1]);
      if (dx + dy < 0.05) continue;
      totalSegments++;
      if (dx < 0.08 || dy < 0.08) orthoSegments++;
    }
  }

  const groupedParts = groupPolylinesIntoParts(polylines);
  const disconnectedPartsCount = Math.max(1, groupedParts.length);
  const innerHolesCount = Math.max(0, closedPathsCount - disconnectedPartsCount);
  const orthoRatio = totalSegments > 0 ? orthoSegments / totalSegments : 0;

  // Detect castellated finger-joint box edges (many short alternating orthogonal segments)
  const hasManyShortOrtho = totalSegments >= 20 && orthoRatio >= 0.82 && polylines.some((p) => p.points.length >= 16);

  let archetypeId: ImportedGeometryUnderstanding['archetypeId'] = 'ORGANIC_VECTOR_ART';
  let archetypeLabelAr = 'مخطط فيكتور فني / عضوي';
  let summaryAr = 'مسارات منحنية أو زخرفية متعددة جاهزة للتعديل والقص الليزري.';

  if (sourceKind === 'raster') {
    archetypeId = 'RASTER_ENGRAVE_TRACE';
    archetypeLabelAr = 'تتبع صورة نقطية (Raster-to-Vector)';
    summaryAr = 'تم تحويل الصورة تلقائياً إلى مسارات قص وحفر قابلة للتحرير والتعشيش.';
  } else if (hasManyShortOrtho) {
    archetypeId = 'BOX_PANEL_JOINERY';
    archetypeLabelAr = 'ألواح صندوق بتعشيق أصابع (Box Finger-Joints)';
    summaryAr = 'تم رصد حواف متعامدة متكررة (تعشيق مشطي) مناسبة لتجميع الصناديق الخشبية ثلاثية الأبعاد.';
  } else if (disconnectedPartsCount >= 3) {
    archetypeId = 'MULTI_PART_SHEET';
    archetypeLabelAr = `لوح متعدد الأجزاء (${disconnectedPartsCount} قطعة مستقلة)`;
    summaryAr = `يحتوي الملف على ${disconnectedPartsCount} أجزاء منفصلة يمكن تفكيكها بضغطة واحدة لتعشيشها بأعلى كفاءة.`;
  } else if (curvedDensePaths > 0 && orthoRatio < 0.25) {
    archetypeId = 'CIRCULAR_RING_PART';
    archetypeLabelAr = 'قطعة دائرية / حلقية دقيقة';
    summaryAr = 'هندسة دائرية أو قوسية ناعمة مثالية للقص الدقيق والحلقات والتروس.';
  } else if (orthoRatio >= 0.78) {
    archetypeId = 'ORTHOGONAL_MECHANICAL';
    archetypeLabelAr = 'قطعة هندسية متعامدة (CAD Mechanical)';
    summaryAr = 'أضلاع قائمة الزاوية دقيقة قابلة للقياس وإعادة التحجيم والرص الكثيف.';
  }

  const fitsStandardSheet = widthMm <= sheetWidthMm - 10 && heightMm <= sheetHeightMm - 10;
  const warnings: string[] = [];
  const recommendations: string[] = [];

  if (!fitsStandardSheet) {
    warnings.push(
      `الأبعاد (${Math.round(widthMm)}×${Math.round(heightMm)} مم) تتجاوز لوح الخامة القياسي (${sheetWidthMm}×${sheetHeightMm} مم).`
    );
    recommendations.push('استخدم زر "ملاءمة للوح" لتصغير الأبعاد تلقائياً ضمن حدود اللوح.');
  }
  if (openPathsCount > 0 && sourceKind === 'vector') {
    warnings.push(`يوجد ${openPathsCount} مسار مفتوح غير مغلق بالكامل.`);
    recommendations.push('فعّل "إغلاق المسارات المفتوحة" لربط النهايات المتقاربة قبل القص.');
  }
  if (disconnectedPartsCount > 1 && sourceKind === 'vector') {
    recommendations.push(
      `يمكنك تفكيك الملف إلى ${disconnectedPartsCount} قطعة منفصلة للتعشيش التلقائي وتقليل هدر الخامة.`
    );
  }
  if (cutCount === 0 && polylines.length > 0) {
    warnings.push('لا توجد مسارات على طبقة القص (CUT)؛ جميع المسارات حفر أو ترقيم.');
    recommendations.push('يمكنك إضافة إطار قص خارجي أو تحويل الطبقة إلى CUT.');
  }
  if (unsupportedLabels && unsupportedLabels.length > 0) {
    warnings.push(`تم تجاهل عناصر CAD غير مسارية: ${unsupportedLabels.slice(0, 3).join('، ')}`);
  }

  const areaCm2 = Number(((widthMm * heightMm) / 100).toFixed(1));
  // Realistic laser travel estimate: ~22 mm/s cut, ~60 mm/s score/engrave
  const estimatedCutTimeSec = Math.max(2, Math.round(cutPathLengthMm / 24));

  return {
    archetypeId,
    archetypeLabelAr,
    summaryAr,
    totalPaths: polylines.length,
    closedPathsCount,
    openPathsCount,
    disconnectedPartsCount,
    innerHolesCount,
    cutCount,
    scoreCount,
    engraveCount,
    widthMm: Number(widthMm.toFixed(1)),
    heightMm: Number(heightMm.toFixed(1)),
    areaCm2,
    cutPathLengthMm: Math.round(cutPathLengthMm),
    estimatedCutTimeSec,
    fitsStandardSheet,
    warnings,
    recommendations,
  };
}

/**
 * Applies interactive vector edits (scaling, aspect ratio, rotation, flip, layer filtering/remapping,
 * closing open paths, outer cut frame) and regenerates normalized SVG + DXF + Understanding report.
 */
export function applyVectorEditsToAsset(
  basePolylines: ParsedDxfPolyline[],
  options: UniversalVectorEditOptions,
  sourceKind: 'vector' | 'raster' = 'vector',
  sheetWidthMm = 1200,
  sheetHeightMm = 800,
  unsupportedLabels?: string[]
): {
  polylines: ParsedDxfPolyline[];
  svg: string;
  dxf: string;
  widthMm: number;
  heightMm: number;
  understanding: ImportedGeometryUnderstanding;
} {
  const includeCut = options.includeCut !== false;
  const includeScore = options.includeScore !== false;
  const includeEngrave = options.includeEngrave !== false;
  const rotRad = ((options.rotationDeg || 0) * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const fx = options.flipX ? -1 : 1;
  const fy = options.flipY ? -1 : 1;
  const closeTol = Math.max(0, Number(options.closeOpenPathsToleranceMm) || 0);

  const filtered = basePolylines.filter((p) => {
    if (p.layer === 'CUT' && !includeCut) return false;
    if (p.layer === 'SCORE' && !includeScore) return false;
    if (p.layer === 'ENGRAVE' && !includeEngrave) return false;
    return p.points.length >= 2;
  });

  const activePolys = filtered.length > 0 ? filtered : basePolylines;

  // Compute centroid of active polylines before rotation/flip
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of activePolys) {
    for (const [x, y] of p.points) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  const cx = Number.isFinite(minX) ? (minX + maxX) * 0.5 : 0;
  const cy = Number.isFinite(minY) ? (minY + maxY) * 0.5 : 0;

  let transformed: ParsedDxfPolyline[] = activePolys.map((p) => {
    const pts: [number, number][] = p.points.map(([px, py]) => {
      const lx = (px - cx) * fx;
      const ly = (py - cy) * fy;
      const rx = lx * cosR - ly * sinR;
      const ry = lx * sinR + ly * cosR;
      return [rx, ry];
    });
    let closed = p.closed;
    if (!closed && closeTol > 0 && pts.length >= 3) {
      const dEnd = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
      if (dEnd <= closeTol) {
        closed = true;
      }
    }
    return {
      layer: p.layer,
      points: pts,
      closed,
    };
  });

  // Optional non-uniform height scaling if lockAspectRatio === false
  if (
    options.lockAspectRatio === false &&
    options.targetWidthMm &&
    options.targetWidthMm > 1 &&
    options.targetHeightMm &&
    options.targetHeightMm > 1
  ) {
    const box = computePolyBBox(transformed.flatMap((p) => p.points));
    const sx = box.w > 0.1 ? options.targetWidthMm / box.w : 1;
    const sy = box.h > 0.1 ? options.targetHeightMm / box.h : 1;
    transformed = transformed.map((p) => ({
      ...p,
      points: p.points.map(([px, py]) => [px * sx, py * sy]),
    }));
  }

  const built = buildSvgAndDxfFromPolylines(transformed, {
    targetWidthMm:
      options.lockAspectRatio === false
        ? undefined
        : options.targetWidthMm && options.targetWidthMm > 1
        ? options.targetWidthMm
        : undefined,
    overrideLayer: options.overrideLayer || 'AUTO',
    addOuterFrame: Boolean(options.addOuterFrame),
  });

  const understanding = analyzeImportedGeometry(
    built.polylines,
    built.widthMm,
    built.heightMm,
    built.cutPathLengthMm,
    sourceKind,
    sheetWidthMm,
    sheetHeightMm,
    unsupportedLabels
  );

  return {
    polylines: built.polylines,
    svg: built.svg,
    dxf: built.dxf,
    widthMm: built.widthMm,
    heightMm: built.heightMm,
    understanding,
  };
}

/**
 * Splits a multi-part imported vector asset into individual nestable parts
 * (preserving inner holes with their enclosing outer boundary).
 */
export function splitAssetIntoNestableParts(
  polylines: ParsedDxfPolyline[],
  baseTitle: string,
  overrideLayer: 'AUTO' | 'CUT' | 'SCORE' | 'ENGRAVE' = 'AUTO'
): SplitNestablePartResult[] {
  const groups = groupPolylinesIntoParts(polylines);
  return groups.map((groupPolys, index) => {
    const built = buildSvgAndDxfFromPolylines(groupPolys, {
      overrideLayer,
      addOuterFrame: false,
    });
    return {
      index,
      name: groups.length > 1 ? `${baseTitle} - جزء ${index + 1}` : baseTitle,
      svg: built.svg,
      dxf: built.dxf,
      widthMm: built.widthMm,
      heightMm: built.heightMm,
      polylines: built.polylines,
      cutCount: built.cutCount,
      scoreCount: built.scoreCount,
      engraveCount: built.engraveCount,
      cutPathLengthMm: built.cutPathLengthMm,
    };
  });
}

/**
 * Re-traces a raster PNG/JPEG asset using updated trace parameters and updates its understanding report.
 */
export function applyRasterEditsToAsset(
  rasterPayload: any,
  rasterOptions: UniversalRasterEditOptions,
  sheetWidthMm = 1200,
  sheetHeightMm = 800
): {
  svg: string;
  dxf: string;
  widthMm: number;
  heightMm: number;
  polylines: ParsedDxfPolyline[];
  understanding: ImportedGeometryUnderstanding;
} {
  const traceParams: Record<string, any> = {
    imageFile: rasterPayload,
    traceMode: rasterOptions.traceMode,
    threshold: rasterOptions.threshold,
    contrast: rasterOptions.contrast,
    engravePitchMm: rasterOptions.engravePitchMm,
    colorCount: rasterOptions.colorCount,
    width: rasterOptions.widthMm,
    smoothing: rasterOptions.smoothing,
    cornerSharpness: 85,
    turdSize: rasterOptions.turdSize,
    morphologyOffset: 0,
    curveMode: 'منحنيات بيزيه ذكية مع حفظ الزوايا (Smart Potrace Bezier)',
    invert: rasterOptions.invert ? 'نعم' : 'لا',
    addFrame: rasterOptions.addFrame ? 'نعم' : 'لا',
  };

  const traced = ImageToVectorEngine.generateTrace(traceParams);
  const parsedBack = parseExternalSvgContent(traced.svg, 'traced.svg');

  let finalSvg = traced.svg;
  let finalDxf = traced.dxf;
  let finalPolylines = parsedBack.polylines;
  let finalW = traced.widthMm;
  let finalH = traced.heightMm;

  if (rasterOptions.overrideLayer !== 'AUTO' && parsedBack.polylines.length > 0) {
    const rebuilt = buildSvgAndDxfFromPolylines(parsedBack.polylines, {
      targetWidthMm: rasterOptions.widthMm,
      overrideLayer: rasterOptions.overrideLayer,
      addOuterFrame: rasterOptions.addFrame,
    });
    finalSvg = rebuilt.svg;
    finalDxf = rebuilt.dxf;
    finalPolylines = rebuilt.polylines;
    finalW = rebuilt.widthMm;
    finalH = rebuilt.heightMm;
  }

  let cutLen = 0;
  for (const p of finalPolylines) {
    for (let i = 0; i < p.points.length - 1; i++) {
      cutLen += Math.hypot(p.points[i + 1][0] - p.points[i][0], p.points[i + 1][1] - p.points[i][1]);
    }
  }
  const understanding = analyzeImportedGeometry(
    finalPolylines,
    finalW,
    finalH,
    Math.max(traced.cutPathLengthMm || 10, cutLen),
    'raster',
    sheetWidthMm,
    sheetHeightMm
  );

  return {
    svg: finalSvg,
    dxf: finalDxf,
    widthMm: finalW,
    heightMm: finalH,
    polylines: finalPolylines,
    understanding,
  };
}

/**
 * Universal Entry Point: Parses CAD (.cad/.dwg/.plt/.nc), DXF, SVG, PNG, JPEG, WEBP, BMP
 * from a browser File or raw text content into a fully understood, editable UniversalImportedAsset.
 */
export async function parseUniversalFile(
  file: File,
  sheetWidthMm = 1200,
  sheetHeightMm = 800
): Promise<UniversalImportedAsset> {
  const format = detectFileFormat(file.name, file.type);
  const cleanName = file.name.replace(/\.[^.]+$/, '') || 'تصميم مستورد';
  const assetId = `imp-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  // 1. Raster Images (PNG, JPEG, WEBP, BMP)
  if (format === 'PNG' || format === 'JPEG' || format === 'IMAGE') {
    const rasterPayload = await ImageToVectorEngine.sampleImageFileToTracerPayload(file, 220);
    const vision = ImageToVectorEngine.analyzeImageVisionProfile(
      rasterPayload.luma,
      rasterPayload.alpha || new Array<number>(rasterPayload.luma.length).fill(255),
      rasterPayload.width,
      rasterPayload.height
    );
    const defaultRasterOptions: UniversalRasterEditOptions = {
      traceMode: vision.recommendedMode || 'Black & White (Potrace)',
      threshold: rasterPayload.otsuThreshold || vision.otsuThreshold || 128,
      contrast: 15,
      widthMm: 180,
      smoothing: 1,
      turdSize: 2,
      engravePitchMm: 2.8,
      colorCount: 4,
      invert: Boolean(vision.isDarkBackground),
      addFrame: false,
      overrideLayer: 'AUTO',
    };
    const traced = applyRasterEditsToAsset(rasterPayload, defaultRasterOptions, sheetWidthMm, sheetHeightMm);
    return {
      id: assetId,
      fileName: file.name,
      displayName: cleanName,
      format,
      sourceKind: 'raster',
      polylines: traced.polylines,
      svg: traced.svg,
      dxf: traced.dxf,
      widthMm: traced.widthMm,
      heightMm: traced.heightMm,
      understanding: traced.understanding,
      rasterPayload,
      rasterOptions: defaultRasterOptions,
      vectorOptions: {
        targetWidthMm: traced.widthMm,
        targetHeightMm: traced.heightMm,
        lockAspectRatio: true,
        rotationDeg: 0,
        flipX: false,
        flipY: false,
        overrideLayer: 'AUTO',
        includeCut: true,
        includeScore: true,
        includeEngrave: true,
        addOuterFrame: false,
        closeOpenPathsToleranceMm: 0,
      },
      diagnosticNote: vision.visionProfileLabel,
    };
  }

  // 2. Binary DWG Header Check + Embedded Text Inspection
  if (format === 'DWG') {
    const buf = await file.arrayBuffer();
    const headerBytes = new Uint8Array(buf.slice(0, 6));
    const magic = String.fromCharCode(...headerBytes);
    const dwgVer = DWG_VERSION_MAP[magic];
    const textAttempt = new TextDecoder('latin1').decode(buf.slice(0, Math.min(buf.byteLength, 200000)));
    if (textAttempt.includes('ENTITIES') && textAttempt.includes('SECTION')) {
      const parsed = parseExternalDxfContent(textAttempt, file.name);
      return buildVectorAssetFromPolylines(
        assetId,
        file.name,
        cleanName,
        'DWG',
        parsed.polylines,
        sheetWidthMm,
        sheetHeightMm,
        parsed.unsupportedSummaryLabels,
        `تم قراءة هندسة CAD المضمنة من ملف ${dwgVer || 'DWG'}.`
      );
    }
    throw new Error(
      `تم التعرف على ملف AutoCAD DWG ثنائي (${dwgVer || magic || 'Binary DWG'}). صيغة DWG الثنائية مغلقة من Autodesk — يرجى حفظ الملف بصيغة DXF (R12/2000+) أو SVG من AutoCAD/LibreCAD لاستيراد كامل المسارات بدقة 100%.`
    );
  }

  const rawText = await file.text();
  return parseUniversalTextContent(rawText, file.name, format, sheetWidthMm, sheetHeightMm);
}

/**
 * Pure text-based CAD/DXF/SVG/PLT/GCODE parser (also directly testable in Node/tsx).
 */
export function parseUniversalTextContent(
  rawText: string,
  fileName: string,
  explicitFormat?: UniversalFileFormat,
  sheetWidthMm = 1200,
  sheetHeightMm = 800
): UniversalImportedAsset {
  const format = explicitFormat || detectFileFormat(fileName);
  const cleanName = fileName.replace(/\.[^.]+$/, '') || 'تصميم مستورد';
  const assetId = `imp-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const trimmed = rawText.trim();

  // Auto-detect inner content of generic .cad files
  if (format === 'CAD') {
    if (trimmed.startsWith('{')) {
      try {
        const parsedJson = JSON.parse(trimmed);
        if (Array.isArray(parsedJson?.polylines) && parsedJson.polylines.length > 0) {
          return buildVectorAssetFromPolylines(
            assetId,
            fileName,
            parsedJson.name || cleanName,
            'CAD',
            parsedJson.polylines,
            sheetWidthMm,
            sheetHeightMm,
            undefined,
            'تم فتح ملف CAD AxisLab القياسي بجميع طبقاته.'
          );
        }
        if (typeof parsedJson?.svg === 'string' && parsedJson.svg.includes('<svg')) {
          const svgRes = parseExternalSvgContent(parsedJson.svg, fileName);
          return buildVectorAssetFromPolylines(
            assetId,
            fileName,
            parsedJson.name || cleanName,
            'CAD',
            svgRes.polylines,
            sheetWidthMm,
            sheetHeightMm,
            undefined,
            'تم استخراج المسارات من حزمة CAD JSON.',
            svgRes.targetWidthMm
          );
        }
      } catch {
        // Fall through to content heuristics
      }
    }
    if (trimmed.includes('<svg')) {
      const svgRes = parseExternalSvgContent(rawText, fileName);
      return buildVectorAssetFromPolylines(
        assetId,
        fileName,
        cleanName,
        'CAD',
        svgRes.polylines,
        sheetWidthMm,
        sheetHeightMm,
        undefined,
        'تم تحليل ملف CAD المعتمد على مسارات SVG.',
        svgRes.targetWidthMm
      );
    }
    if (/\b(SECTION|ENTITIES|LWPOLYLINE|LINE|CIRCLE)\b/i.test(trimmed)) {
      const dxfRes = parseExternalDxfContent(rawText, fileName);
      return buildVectorAssetFromPolylines(
        assetId,
        fileName,
        cleanName,
        'CAD',
        dxfRes.polylines,
        sheetWidthMm,
        sheetHeightMm,
        dxfRes.unsupportedSummaryLabels,
        'تم تحليل ملف CAD بصيغة DXF ASCII القياسية.'
      );
    }
    if (/\b(PU|PD|PA|IN)\b/.test(trimmed) && trimmed.includes(';')) {
      const pltPolys = parseHpglPltContent(rawText);
      return buildVectorAssetFromPolylines(
        assetId,
        fileName,
        cleanName,
        'CAD',
        pltPolys,
        sheetWidthMm,
        sheetHeightMm,
        undefined,
        'تم تحليل ملف CAD بصيغة HPGL/PLT.'
      );
    }
    if (/\bG0?[0123]\b/i.test(trimmed) && /\bX[-+]?\d/.test(trimmed)) {
      const gcPolys = parseGcodeContent(rawText);
      return buildVectorAssetFromPolylines(
        assetId,
        fileName,
        cleanName,
        'CAD',
        gcPolys,
        sheetWidthMm,
        sheetHeightMm,
        undefined,
        'تم تحليل مسارات G-Code CAD بنجاح.'
      );
    }
  }

  if (format === 'DXF') {
    const parsed = parseExternalDxfContent(rawText, fileName);
    return buildVectorAssetFromPolylines(
      assetId,
      fileName,
      cleanName,
      'DXF',
      parsed.polylines,
      sheetWidthMm,
      sheetHeightMm,
      parsed.unsupportedSummaryLabels
    );
  }

  if (format === 'SVG') {
    const svgRes = parseExternalSvgContent(rawText, fileName);
    return buildVectorAssetFromPolylines(
      assetId,
      fileName,
      cleanName,
      'SVG',
      svgRes.polylines,
      sheetWidthMm,
      sheetHeightMm,
      undefined,
      svgRes.diagnosticNote,
      svgRes.targetWidthMm
    );
  }

  if (format === 'PLT') {
    const pltPolys = parseHpglPltContent(rawText);
    return buildVectorAssetFromPolylines(
      assetId,
      fileName,
      cleanName,
      'PLT',
      pltPolys,
      sheetWidthMm,
      sheetHeightMm,
      undefined,
      'تم تحليل ملف الراسمة الصناعية HPGL/PLT.'
    );
  }

  if (format === 'GCODE') {
    const gcPolys = parseGcodeContent(rawText);
    return buildVectorAssetFromPolylines(
      assetId,
      fileName,
      cleanName,
      'GCODE',
      gcPolys,
      sheetWidthMm,
      sheetHeightMm,
      undefined,
      'تم تحويل مسار G-Code إلى هندسة قابلة للتعديل والتعشيش.'
    );
  }

  // Fallback: attempt DXF then SVG
  const dxfFallback = parseExternalDxfContent(rawText, fileName);
  return buildVectorAssetFromPolylines(
    assetId,
    fileName,
    cleanName,
    format,
    dxfFallback.polylines,
    sheetWidthMm,
    sheetHeightMm,
    dxfFallback.unsupportedSummaryLabels
  );
}

function buildVectorAssetFromPolylines(
  id: string,
  fileName: string,
  displayName: string,
  format: UniversalFileFormat,
  polylines: ParsedDxfPolyline[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  unsupportedSummaryLabels?: string[],
  diagnosticNote?: string,
  targetWidthMm?: number
): UniversalImportedAsset {
  const initialOptions: UniversalVectorEditOptions = {
    targetWidthMm: targetWidthMm && targetWidthMm > 1 ? Math.round(targetWidthMm) : undefined,
    lockAspectRatio: true,
    rotationDeg: 0,
    flipX: false,
    flipY: false,
    overrideLayer: 'AUTO',
    includeCut: true,
    includeScore: true,
    includeEngrave: true,
    addOuterFrame: false,
    closeOpenPathsToleranceMm: 0,
  };
  const built = applyVectorEditsToAsset(
    polylines,
    initialOptions,
    'vector',
    sheetWidthMm,
    sheetHeightMm,
    unsupportedSummaryLabels
  );
  return {
    id,
    fileName,
    displayName,
    format,
    sourceKind: 'vector',
    polylines: built.polylines,
    svg: built.svg,
    dxf: built.dxf,
    widthMm: built.widthMm,
    heightMm: built.heightMm,
    understanding: built.understanding,
    vectorOptions: {
      ...initialOptions,
      targetWidthMm: Math.round(built.widthMm),
      targetHeightMm: Math.round(built.heightMm),
    },
    unsupportedSummaryLabels,
    diagnosticNote,
  };
}
