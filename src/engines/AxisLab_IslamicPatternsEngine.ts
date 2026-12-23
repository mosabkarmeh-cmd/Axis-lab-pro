export type MakerPoint = [number, number];

export interface IPath {
  type: 'line' | 'circle' | 'arc';
  origin: MakerPoint;
  end?: MakerPoint;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  layer?: string;
}

export type IPathMap = Record<string, IPath>;

export interface IModel {
  origin?: MakerPoint;
  paths?: IPathMap;
  models?: Record<string, IModel>;
  layer?: string;
  __closedPoints?: MakerPoint[];
}

export interface EngineOutput {
  svg: string;
  dxf: string;
  widthMm: number;
  heightMm: number;
  partsCount: number;
  cutPathLengthMm: number;
}

class ConnectTheDotsModel implements IModel {
  public paths: IPathMap = {};
  public __closedPoints?: MakerPoint[];

  constructor(isClosed: boolean, points: MakerPoint[]) {
    if (!points || points.length < 2) return;
    const count = isClosed ? points.length : points.length - 1;
    for (let i = 0; i < count; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      this.paths[`line_${i}`] = {
        type: 'line',
        origin: [p1[0], p1[1]],
        end: [p2[0], p2[1]]
      };
    }
    if (isClosed && points.length >= 3) {
      this.__closedPoints = points.map((p) => [p[0], p[1]]);
    }
  }
}

class RectangleModel implements IModel {
  public paths: IPathMap = {};
  public __closedPoints?: MakerPoint[];

  constructor(width: number, height: number) {
    const pts: MakerPoint[] = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height]
    ];
    const poly = new ConnectTheDotsModel(true, pts);
    this.paths = poly.paths;
    this.__closedPoints = poly.__closedPoints;
  }
}

class CirclePath implements IPath {
  public type: 'circle' = 'circle';
  public origin: MakerPoint;
  public radius: number;

  constructor(originOrRadius: MakerPoint | number, maybeRadius?: number) {
    if (Array.isArray(originOrRadius)) {
      this.origin = [originOrRadius[0], originOrRadius[1]];
      this.radius = Number(maybeRadius) || 0;
    } else {
      this.origin = [0, 0];
      this.radius = Number(originOrRadius) || 0;
    }
  }
}

class LinePath implements IPath {
  public type: 'line' = 'line';
  public origin: MakerPoint;
  public end: MakerPoint;

  constructor(origin: MakerPoint, end: MakerPoint) {
    this.origin = [origin[0], origin[1]];
    this.end = [end[0], end[1]];
  }
}

function cloneModel(model: IModel): IModel {
  return JSON.parse(JSON.stringify(model));
}

function moveRelativeModel(model: IModel, delta: MakerPoint): IModel {
  const [dx, dy] = delta;
  if (model.__closedPoints) {
    model.__closedPoints = model.__closedPoints.map(([x, y]) => [x + dx, y + dy]);
  }
  if (model.paths) {
    for (const k of Object.keys(model.paths)) {
      const p = model.paths[k];
      p.origin = [p.origin[0] + dx, p.origin[1] + dy];
      if (p.end) {
        p.end = [p.end[0] + dx, p.end[1] + dy];
      }
    }
  }
  if (model.models) {
    for (const k of Object.keys(model.models)) {
      moveRelativeModel(model.models[k], delta);
    }
  }
  return model;
}

export const makerjs = {
  models: {
    ConnectTheDots: ConnectTheDotsModel,
    Rectangle: RectangleModel
  },
  paths: {
    Circle: CirclePath,
    Line: LinePath
  },
  model: {
    clone: cloneModel,
    moveRelative: moveRelativeModel
  }
};

export type IslamicPatternType =
  | 'FourPatternsShowcase'
  | 'FloralKhatam'
  | 'StarBurstTiling'
  | 'KnotworkTiling'
  | 'IslamicTessellation'
  | 'PatternA'
  | 'PatternB'
  | 'PatternC'
  | 'PatternD'
  | 'EightPointStar'
  | 'TwelvePointRosette'
  | 'MoorishCross'
  | 'HexagonalHoneycomb'
  | 'GirihTile'
  | 'SixPointGeometricStar'
  | 'TenPointMamlukStar'
  | 'InterlacedJaliLattice'
  | 'SixteenPointShamsa'
  | 'BreathOfCompassionate';

export type FloralKhatamSubPart = 'core' | 'petal' | 'diamond' | 'cross';

export type FloralKhatamUnitWebInput =
  | number
  | Partial<Record<FloralKhatamSubPart, number>>
  | ((row: number, col: number, part: FloralKhatamSubPart) => number);

const EPS = 1e-7;

function cleanCoord(v: number): number {
  return Math.abs(v) < 1e-9 ? 0 : Number(v.toFixed(6));
}

function dedupeSequentialPoints(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const p of pts) {
    const cp: [number, number] = [cleanCoord(p[0]), cleanCoord(p[1])];
    if (out.length === 0) {
      out.push(cp);
    } else {
      const prev = out[out.length - 1];
      if (Math.hypot(cp[0] - prev[0], cp[1] - prev[1]) > 1e-4) {
        out.push(cp);
      }
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-4) {
      out.pop();
    }
  }
  return out;
}

function signedPolygonArea(pts: [number, number][]): number {
  let area = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % n];
    area += x1 * y2 - x2 * y1;
  }
  return area * 0.5;
}

function ensureCCW(pts: [number, number][]): [number, number][] {
  const cleaned = dedupeSequentialPoints(pts);
  if (cleaned.length < 3) return cleaned;
  return signedPolygonArea(cleaned) < 0 ? [...cleaned].reverse() : cleaned;
}

/**
 * Exact mitered inward polygon offset by distance `d` (where `d = webThickness / 2`).
 * Guarantees that two adjacent tiles sharing a centerline edge remain separated
 * by exactly `2 * d = webThickness` (solid wood bridge).
 */
function offsetPolygonInward(points: [number, number][], insetDist: number): [number, number][] {
  const pts = ensureCCW(points);
  const n = pts.length;
  if (n < 3) return [];
  if (insetDist <= EPS) return pts;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const span = Math.min(maxX - minX, maxY - minY);
  if (span <= insetDist * 2.08) return [];

  const result: [number, number][] = [];

  for (let i = 0; i < n; i++) {
    const pPrev = pts[(i - 1 + n) % n];
    const pCurr = pts[i];
    const pNext = pts[(i + 1) % n];

    const dx1 = pCurr[0] - pPrev[0];
    const dy1 = pCurr[1] - pPrev[1];
    const len1 = Math.hypot(dx1, dy1);

    const dx2 = pNext[0] - pCurr[0];
    const dy2 = pNext[1] - pCurr[1];
    const len2 = Math.hypot(dx2, dy2);

    if (len1 < EPS || len2 < EPS) continue;

    const nx1 = -dy1 / len1;
    const ny1 = dx1 / len1;
    const nx2 = -dy2 / len2;
    const ny2 = dx2 / len2;

    const p1x = pPrev[0] + nx1 * insetDist;
    const p1y = pPrev[1] + ny1 * insetDist;
    const p2x = pCurr[0] + nx2 * insetDist;
    const p2y = pCurr[1] + ny2 * insetDist;

    const r1x = dx1 / len1;
    const r1y = dy1 / len1;
    const r2x = dx2 / len2;
    const r2y = dy2 / len2;

    const cross = r1x * r2y - r1y * r2x;
    if (Math.abs(cross) < 1e-4) {
      result.push([cleanCoord(pCurr[0] + nx1 * insetDist), cleanCoord(pCurr[1] + ny1 * insetDist)]);
    } else {
      const t = ((p2x - p1x) * r2y - (p2y - p1y) * r2x) / cross;
      let ix = p1x + t * r1x;
      let iy = p1y + t * r1y;

      const miterDist = Math.hypot(ix - pCurr[0], iy - pCurr[1]);
      const maxMiter = insetDist * 2.85;
      if (miterDist > maxMiter) {
        const avgNx = nx1 + nx2;
        const avgNy = ny1 + ny2;
        const avgLen = Math.hypot(avgNx, avgNy);
        if (avgLen > EPS) {
          ix = pCurr[0] + (avgNx / avgLen) * maxMiter;
          iy = pCurr[1] + (avgNy / avgLen) * maxMiter;
        }
      }
      result.push([cleanCoord(ix), cleanCoord(iy)]);
    }
  }

  const cleaned = dedupeSequentialPoints(result);
  if (cleaned.length < 3) return [];

  const origArea = Math.abs(signedPolygonArea(pts));
  const newArea = signedPolygonArea(cleaned);
  if (newArea <= origArea * 0.015 || newArea >= origArea) return [];

  for (const [x, y] of cleaned) {
    if (x < minX - 1e-3 || x > maxX + 1e-3 || y < minY - 1e-3 || y > maxY + 1e-3) {
      return [];
    }
  }

  return cleaned;
}

/**
 * Exact Sutherland-Hodgman polygon clipping against any CCW convex boundary polygon.
 */
function clipPolygonByConvexBoundary(
  subjectPts: [number, number][],
  clipBoundaryCCW: [number, number][]
): [number, number][] {
  let output = dedupeSequentialPoints(subjectPts);
  if (output.length < 3) return [];

  const clip = ensureCCW(clipBoundaryCCW);
  const m = clip.length;

  for (let i = 0; i < m; i++) {
    const A = clip[i];
    const B = clip[(i + 1) % m];
    const edgeDx = B[0] - A[0];
    const edgeDy = B[1] - A[1];

    const input = output;
    output = [];
    if (input.length === 0) break;

    const isInside = (p: [number, number]): boolean =>
      edgeDx * (p[1] - A[1]) - edgeDy * (p[0] - A[0]) >= -1e-6;

    const intersect = (S: [number, number], E: [number, number]): [number, number] => {
      const sDx = E[0] - S[0];
      const sDy = E[1] - S[1];
      const denom = edgeDx * sDy - edgeDy * sDx;
      if (Math.abs(denom) < EPS) return [cleanCoord(E[0]), cleanCoord(E[1])];
      const t = (edgeDx * (A[1] - S[1]) - edgeDy * (A[0] - S[0])) / denom;
      const clampedT = Math.max(0, Math.min(1, t));
      return [cleanCoord(S[0] + clampedT * sDx), cleanCoord(S[1] + clampedT * sDy)];
    };

    for (let j = 0; j < input.length; j++) {
      const S = input[j];
      const E = input[(j + 1) % input.length];
      const S_in = isInside(S);
      const E_in = isInside(E);

      if (S_in && E_in) {
        output.push(E);
      } else if (S_in && !E_in) {
        output.push(intersect(S, E));
      } else if (!S_in && E_in) {
        output.push(intersect(S, E));
        output.push(E);
      }
    }
    output = dedupeSequentialPoints(output);
  }

  if (output.length < 3) return [];
  const cleanSimple = extractLargestSimpleLoop(output);
  if (cleanSimple.length < 3) return [];
  const area = Math.abs(signedPolygonArea(cleanSimple));
  if (area < 0.75) return [];
  return cleanSimple;
}

/**
 * Splits a pinched / figure-8 polygon (such as a concave star clipped against a curved arch)
 * at repeated vertices or proper edge crossings, returning the largest simple non-self-intersecting loop.
 */
function extractLargestSimpleLoop(rawPts: [number, number][]): [number, number][] {
  let pts = dedupeSequentialPoints(rawPts);
  if (pts.length < 3) return [];

  const splitOnRepeatedVertex = (poly: [number, number][]): [number, number][][] => {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        if (Math.hypot(poly[i][0] - poly[j][0], poly[i][1] - poly[j][1]) < 1e-3) {
          const loopA = dedupeSequentialPoints(poly.slice(i, j));
          const loopB = dedupeSequentialPoints([...poly.slice(j), ...poly.slice(0, i)]);
          return [
            ...(loopA.length >= 3 ? splitOnRepeatedVertex(loopA) : []),
            ...(loopB.length >= 3 ? splitOnRepeatedVertex(loopB) : []),
          ];
        }
      }
    }
    return [poly];
  };

  const splitOnCrossing = (poly: [number, number][], depth: number): [number, number][][] => {
    if (depth > 8 || poly.length < 4) return [poly];
    const n = poly.length;
    const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
      (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = poly[j];
        const d = poly[(j + 1) % n];
        const d1 = cross(c, d, a);
        const d2 = cross(c, d, b);
        const d3 = cross(a, b, c);
        const d4 = cross(a, b, d);
        if (
          ((d1 > 1e-5 && d2 < -1e-5) || (d1 < -1e-5 && d2 > 1e-5)) &&
          ((d3 > 1e-5 && d4 < -1e-5) || (d3 < -1e-5 && d4 > 1e-5))
        ) {
          const denom = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
          if (Math.abs(denom) < EPS) continue;
          const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / denom;
          const ip: [number, number] = [cleanCoord(a[0] + t * (b[0] - a[0])), cleanCoord(a[1] + t * (b[1] - a[1]))];
          const loopA = dedupeSequentialPoints([ip, ...poly.slice(i + 1, j + 1)]);
          const loopB = dedupeSequentialPoints([ip, ...poly.slice(j + 1), ...poly.slice(0, i + 1)]);
          return [
            ...(loopA.length >= 3 ? splitOnCrossing(loopA, depth + 1) : []),
            ...(loopB.length >= 3 ? splitOnCrossing(loopB, depth + 1) : []),
          ];
        }
      }
    }
    return [poly];
  };

  let candidates: [number, number][][] = [];
  for (const r of splitOnRepeatedVertex(pts)) {
    candidates.push(...splitOnCrossing(r, 0));
  }
  candidates = candidates.filter((c) => {
    if (c.length < 3 || Math.abs(signedPolygonArea(c)) < 0.75) return false;
    // Reject degenerate/pinched sliver loops where a vertex sits within 0.015mm of a non-adjacent edge
    const cn = c.length;
    for (let i = 0; i < cn; i++) {
      const p = c[i];
      for (let j = 0; j < cn; j++) {
        if (j === i || (j + 1) % cn === i) continue;
        const a = c[j];
        const b = c[(j + 1) % cn];
        const abx = b[0] - a[0];
        const aby = b[1] - a[1];
        const ab2 = abx * abx + aby * aby;
        if (ab2 < 1e-8) continue;
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / ab2));
        if (Math.hypot(p[0] - (a[0] + t * abx), p[1] - (a[1] + t * aby)) < 0.015) {
          return false;
        }
      }
    }
    return true;
  });
  if (candidates.length === 0) return [];
  let best = candidates[0];
  let bestArea = Math.abs(signedPolygonArea(best));
  for (let i = 1; i < candidates.length; i++) {
    const a = Math.abs(signedPolygonArea(candidates[i]));
    if (a > bestArea) {
      best = candidates[i];
      bestArea = a;
    }
  }
  return ensureCCW(best);
}

function buildClosedModel(points: [number, number][], m: typeof makerjs = makerjs): IModel | null {
  const cleaned = dedupeSequentialPoints(points);
  if (cleaned.length < 3) return null;
  const model = new m.models.ConnectTheDots(true, cleaned) as IModel;
  model.__closedPoints = cleaned;
  return model;
}

function assignModelLayer(model: IModel, layer: string): IModel {
  model.layer = layer;
  if (model.paths) {
    for (const k of Object.keys(model.paths)) {
      model.paths[k].layer = layer;
    }
  }
  if (model.models) {
    for (const k of Object.keys(model.models)) {
      assignModelLayer(model.models[k], layer);
    }
  }
  return model;
}

export function resolvePatternType(raw?: string): IslamicPatternType {
  if (!raw) return 'FourPatternsShowcase';
  const r = String(raw).trim();
  if (r.includes('FourPatternsShowcase') || r.includes('الأنماط الأربعة')) return 'FourPatternsShowcase';
  if (r.includes('IslamicTessellation') || r.includes('Penrose') || r.includes('بينروز')) return 'IslamicTessellation';
  if (r.includes('KnotworkTiling') || r.includes('Knotwork') || r.includes('العقد الإسلامية') || r.includes('عقد إسلامية')) return 'KnotworkTiling';
  if (r.includes('StarBurstTiling') || r.includes('انفجار النجوم') || r.includes('Star-Burst') || r.includes('StarBurst')) return 'StarBurstTiling';
  if (r.includes('FloralKhatam') || r.includes('الخاتم الزهري') || r.includes('خاتم زهري')) return 'FloralKhatam';
  if (r.includes('PatternA') || r.includes('نمط A')) return 'PatternA';
  if (r.includes('PatternB') || r.includes('نمط B')) return 'PatternB';
  if (r.includes('PatternC') || r.includes('نمط C')) return 'PatternC';
  if (r.includes('PatternD') || r.includes('نمط D')) return 'PatternD';
  if (r.includes('EightPointStar') || r.includes('ثمانية')) return 'EightPointStar';
  if (r.includes('TwelvePointRosette') || r.includes('اثنا عشرية')) return 'TwelvePointRosette';
  if (r.includes('MoorishCross') || r.includes('أندلسي') || r.includes('موريسكي')) return 'MoorishCross';
  if (r.includes('HexagonalHoneycomb') || r.includes('خلية نحل')) return 'HexagonalHoneycomb';
  if (r.includes('GirihTile') || r.includes('السداسية المعقدة') || r.includes('Girih')) return 'GirihTile';
  if (r.includes('SixPointGeometricStar') || r.includes('سداسية')) return 'SixPointGeometricStar';
  if (r.includes('TenPointMamlukStar') || r.includes('عشرية') || r.includes('مملوكية')) return 'TenPointMamlukStar';
  if (r.includes('InterlacedJaliLattice') || r.includes('مشربية جالي')) return 'InterlacedJaliLattice';
  if (r.includes('SixteenPointShamsa') || r.includes('شمسة') || r.includes('16')) return 'SixteenPointShamsa';
  if (
    r.includes('BreathOfCompassionate') ||
    r.includes('نفس الرحمن') ||
    r.includes('قصر الحمراء') ||
    r.includes('Alhambra') ||
    r.includes('Nasrid')
  ) {
    return 'BreathOfCompassionate';
  }
  return 'FourPatternsShowcase';
}

function build8PointStarVertices(cx: number, cy: number, R: number, r: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    const rad = i % 2 === 0 ? R : r;
    pts.push([cleanCoord(cx + rad * Math.cos(angle)), cleanCoord(cy + rad * Math.sin(angle))]);
  }
  return pts;
}

function buildMoorishCrossVertices(cx: number, cy: number, halfPitch: number, R: number, r: number): [number, number][] {
  const s22 = Math.sin(Math.PI / 8);
  const c22 = Math.cos(Math.PI / 8);

  const vRight: [number, number] = [cx + halfPitch - r * c22, cy - r * s22];
  const tipSE: [number, number] = [cx + halfPitch - R * Math.SQRT1_2, cy - halfPitch + R * Math.SQRT1_2];
  const vBottom: [number, number] = [cx + r * s22, cy - halfPitch + r * c22];
  const tipSW: [number, number] = [cx - halfPitch + R * Math.SQRT1_2, cy - halfPitch + R * Math.SQRT1_2];
  const vLeft: [number, number] = [cx - halfPitch + r * c22, cy - r * s22];
  const vLeftUp: [number, number] = [cx - halfPitch + r * c22, cy + r * s22];
  const tipNW: [number, number] = [cx - halfPitch + R * Math.SQRT1_2, cy + halfPitch - R * Math.SQRT1_2];
  const vTopLeft: [number, number] = [cx - r * s22, cy + halfPitch - r * c22];
  const vTopRight: [number, number] = [cx + r * s22, cy + halfPitch - r * c22];
  const tipNE: [number, number] = [cx + halfPitch - R * Math.SQRT1_2, cy + halfPitch - R * Math.SQRT1_2];
  const vRightUp: [number, number] = [cx + halfPitch - r * c22, cy + r * s22];
  const vBottomLeft: [number, number] = [cx - r * s22, cy - halfPitch + r * c22];

  return [
    vRightUp,
    tipNE,
    vTopRight,
    [cx, cy + halfPitch],
    vTopLeft,
    tipNW,
    vLeftUp,
    [cx - halfPitch, cy],
    vLeft,
    tipSW,
    vBottomLeft,
    [cx, cy - halfPitch],
    vBottom,
    tipSE,
    vRight,
    [cx + halfPitch, cy]
  ];
}

function buildRegularPolygon(cx: number, cy: number, radius: number, sides: number, rotRad = 0): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotRad + (i * 2 * Math.PI) / sides;
    pts.push([cleanCoord(cx + radius * Math.cos(a)), cleanCoord(cy + radius * Math.sin(a))]);
  }
  return pts;
}

/**
 * Generates an exact tiling of faces for the Interlocking Floral Khatam ('الخاتم الزهري المتداخل')
 * unit centered at `(cx, cy)` with pitch `P`.
 */
function buildFloralKhatamUnitFaces(
  cx: number,
  cy: number,
  pitch: number
): { part: FloralKhatamSubPart; points: [number, number][] }[] {
  const faces: { part: FloralKhatamSubPart; points: [number, number][] }[] = [];
  const halfP = pitch * 0.5;

  const rCoreTip = halfP * 0.34;
  const rCoreValley = halfP * 0.21;
  const rPetalShoulder = halfP * 0.58;
  const rPetalTip = halfP * 0.88;
  const rDiamondOuter = halfP * 0.98;

  const ptPolar = (rad: number, deg: number): [number, number] => {
    const a = (deg * Math.PI) / 180;
    return [cleanCoord(cx + rad * Math.cos(a)), cleanCoord(cy + rad * Math.sin(a))];
  };

  // 1. Central 8-Fold Scalloped Floral Khatam Core ('core')
  const corePts: [number, number][] = [];
  for (let k = 0; k < 8; k++) {
    const baseDeg = k * 45;
    corePts.push(
      ptPolar(rCoreTip, baseDeg),
      ptPolar(rCoreValley * 1.08, baseDeg + 11.25),
      ptPolar(rCoreValley, baseDeg + 22.5),
      ptPolar(rCoreValley * 1.08, baseDeg + 33.75)
    );
  }
  faces.push({ part: 'core', points: corePts });

  // 2. 8 Interlocking Ogee Floral Petals ('petal') radiating around the Khatam core
  for (let k = 0; k < 8; k++) {
    const a0 = k * 45;
    const petalPts: [number, number][] = [
      ptPolar(rCoreTip, a0),
      ptPolar(rCoreValley * 1.08, a0 + 11.25),
      ptPolar(rCoreValley, a0 + 22.5),
      ptPolar(rPetalShoulder, a0 + 16),
      ptPolar(rPetalTip * 0.88, a0 + 8.5),
      ptPolar(rPetalTip, a0),
      ptPolar(rPetalTip * 0.88, a0 - 8.5),
      ptPolar(rPetalShoulder, a0 - 16),
      ptPolar(rCoreValley, a0 - 22.5),
      ptPolar(rCoreValley * 1.08, a0 - 11.25)
    ];
    faces.push({ part: 'petal', points: petalPts });
  }

  // 3. 8 Inter-Petal Khatam Rub el Hizb Diamonds ('diamond') nestled between adjacent petals
  for (let k = 0; k < 8; k++) {
    const aMid = k * 45 + 22.5;
    const diamondPts: [number, number][] = [
      ptPolar(rCoreValley, aMid),
      ptPolar(rPetalShoulder, aMid + 6.5),
      ptPolar(rPetalTip * 0.88, aMid + 14),
      ptPolar(rDiamondOuter, aMid),
      ptPolar(rPetalTip * 0.88, aMid - 14),
      ptPolar(rPetalShoulder, aMid - 6.5)
    ];
    faces.push({ part: 'diamond', points: diamondPts });
  }

  return faces;
}

type BreathOfCompassionateSubPart = 'star' | 'cross' | 'petal' | 'dart';

/**
 * Exact planar partition of a square unit cell into the classic Alhambra / Nasrid
 * "Breath of the Compassionate" (Nafas ar-Rahman) tessellation:
 * 1 central 8-point star, 4 axial half-cross spears (forming full breathing crosses
 * across cell seams), 8 concave almond petals, and 8 corner rosette darts.
 * Every interior edge is shared cleanly with exact area conservation (sum = cellSize^2).
 */
function buildBreathOfCompassionateUnitFaces(
  cx: number,
  cy: number,
  cellSize: number
): {
  cutFaces: { part: BreathOfCompassionateSubPart; points: [number, number][] }[];
  scoreRings: [number, number][][];
} {
  const h = cellSize * 0.5;
  const rOuter = h * 0.54;
  const rInner = h * 0.30;
  const edgeNeck = h * 0.32;
  const diagAnchor = h * 0.72;
  const qX = h * 0.78;
  const qY = h * 0.28;

  const c22 = Math.cos(Math.PI / 8);
  const s22 = Math.sin(Math.PI / 8);

  const rotK = (lx: number, ly: number, k: number): [number, number] => {
    let rx = lx;
    let ry = ly;
    if (k === 1) {
      rx = -ly;
      ry = lx;
    } else if (k === 2) {
      rx = -lx;
      ry = -ly;
    } else if (k === 3) {
      rx = ly;
      ry = -lx;
    }
    return [cleanCoord(cx + rx), cleanCoord(cy + ry)];
  };

  const cutFaces: { part: BreathOfCompassionateSubPart; points: [number, number][] }[] = [];

  // 1. Central 8-point Rub el-Hizb star
  const starPts = build8PointStarVertices(cx, cy, rOuter, rInner);
  cutFaces.push({ part: 'star', points: ensureCCW(starPts) });

  // Local quadrant anchor points (D4 symmetry)
  const S0: [number, number] = [rOuter, 0];
  const S1: [number, number] = [rInner * c22, rInner * s22];
  const S2: [number, number] = [rOuter * Math.SQRT1_2, rOuter * Math.SQRT1_2];
  const S3: [number, number] = [rInner * s22, rInner * c22];
  const S4: [number, number] = [0, rOuter];
  const E1: [number, number] = [h, edgeNeck];
  const E1n: [number, number] = [h, -edgeNeck];
  const N1: [number, number] = [edgeNeck, h];
  const Q: [number, number] = [qX, qY];
  const Qn: [number, number] = [qX, -qY];
  const Qup: [number, number] = [qY, qX];
  const P: [number, number] = [diagAnchor, diagAnchor];
  const C: [number, number] = [h, h];

  const outerStrapRing: [number, number][] = [];

  for (let k = 0; k < 4; k++) {
    // 2. Axial half-cross spear (meets neighboring cell's spear across the seam)
    cutFaces.push({
      part: 'cross',
      points: ensureCCW([rotK(S0[0], S0[1], k), rotK(Qn[0], Qn[1], k), rotK(E1n[0], E1n[1], k), rotK(E1[0], E1[1], k), rotK(Q[0], Q[1], k)])
    });

    // 3. Pair of symmetric Nasrid almond petals
    cutFaces.push({
      part: 'petal',
      points: ensureCCW([rotK(S0[0], S0[1], k), rotK(Q[0], Q[1], k), rotK(P[0], P[1], k), rotK(S2[0], S2[1], k), rotK(S1[0], S1[1], k)])
    });
    cutFaces.push({
      part: 'petal',
      points: ensureCCW([rotK(S2[0], S2[1], k), rotK(P[0], P[1], k), rotK(Qup[0], Qup[1], k), rotK(S4[0], S4[1], k), rotK(S3[0], S3[1], k)])
    });

    // 4. Pair of corner rosette darts (converge into 8-petal rosettes at grid corners)
    cutFaces.push({
      part: 'dart',
      points: ensureCCW([rotK(E1[0], E1[1], k), rotK(C[0], C[1], k), rotK(P[0], P[1], k), rotK(Q[0], Q[1], k)])
    });
    cutFaces.push({
      part: 'dart',
      points: ensureCCW([rotK(C[0], C[1], k), rotK(N1[0], N1[1], k), rotK(Qup[0], Qup[1], k), rotK(P[0], P[1], k)])
    });

    // Scalloped octagonal strapwork score collar linking shoulders and diagonal anchors
    outerStrapRing.push(rotK(Q[0], Q[1], k), rotK(P[0], P[1], k), rotK(Qup[0], Qup[1], k));
  }

  return { cutFaces, scoreRings: [outerStrapRing] };
}

/**
 * Generates the 4-lobed interlocking floral cross at the dual grid intersection `(ix, iy)`
 * between 4 surrounding Floral Khatam units.
 */
function buildFloralKhatamInterUnitCross(
  ix: number,
  iy: number,
  pitch: number
): [number, number][] {
  const halfP = pitch * 0.5;
  const armReach = halfP * 0.56;
  const armWaist = halfP * 0.20;
  const cornerNeck = halfP * 0.25;

  const ptPolar = (rad: number, deg: number): [number, number] => {
    const a = (deg * Math.PI) / 180;
    return [cleanCoord(ix + rad * Math.cos(a)), cleanCoord(iy + rad * Math.sin(a))];
  };

  const crossPts: [number, number][] = [];
  for (let k = 0; k < 4; k++) {
    const baseDeg = k * 90;
    crossPts.push(
      ptPolar(armReach, baseDeg),
      ptPolar(armReach * 0.76, baseDeg + 14),
      ptPolar(armWaist, baseDeg + 30),
      ptPolar(cornerNeck, baseDeg + 45),
      ptPolar(armWaist, baseDeg + 60),
      ptPolar(armReach * 0.76, baseDeg + 76)
    );
  }
  return crossPts;
}

function buildArchitecturalPatternCells(
  variant: 'PatternA' | 'PatternB' | 'PatternC' | 'PatternD',
  cx: number,
  cy: number,
  boxW: number,
  boxH: number,
  webThickness: number
): { cutPolys: [number, number][][]; scorePolys: [number, number][][] } {
  const cutPolys: [number, number][][] = [];
  const scorePolys: [number, number][][] = [];
  const halfWeb = Math.max(0, (Number(webThickness ?? 0) || 0) * 0.5);

  const rx = boxW * 0.5;
  const ry = boxH * 0.5;

  const ptPolar = (rNormX: number, rNormY: number, deg: number): [number, number] => {
    const rad = (deg * Math.PI) / 180;
    return [cleanCoord(cx + rx * rNormX * Math.cos(rad)), cleanCoord(cy + ry * rNormY * Math.sin(rad))];
  };

  const addCellWithScore = (rawPoly: [number, number][], customInset = halfWeb) => {
    const cut = offsetPolygonInward(rawPoly, customInset);
    if (cut.length >= 3) {
      cutPolys.push(cut);
    }
  };

  const N = variant === 'PatternC' ? 16 : 12;
  const stepDeg = 360 / N;
  const halfStep = stepDeg * 0.5;

  const rCoreOuter = variant === 'PatternC' ? 0.24 : 0.22;
  const rCoreInner = variant === 'PatternC' ? 0.15 : 0.135;
  const coreStar: [number, number][] = [];
  for (let i = 0; i < N * 2; i++) {
    const deg = i * (stepDeg * 0.5);
    const r = i % 2 === 0 ? rCoreOuter : rCoreInner;
    coreStar.push(ptPolar(r, r, deg));
  }
  addCellWithScore(coreStar, halfWeb);

  const rPetalInner = rCoreOuter + 0.01;
  const rPetalMid = variant === 'PatternB' ? 0.42 : variant === 'PatternC' ? 0.44 : 0.40;
  const rPetalTip = variant === 'PatternB' ? 0.56 : variant === 'PatternC' ? 0.57 : 0.54;

  for (let i = 0; i < N; i++) {
    const a0 = i * stepDeg;
    if (variant === 'PatternB') {
      const petal: [number, number][] = [
        ptPolar(rCoreOuter, rCoreOuter, a0),
        ptPolar(rPetalMid * 0.82, rPetalMid * 0.82, a0 + halfStep * 0.52),
        ptPolar(rPetalMid, rPetalMid, a0 + halfStep * 0.64),
        ptPolar(rPetalTip * 0.94, rPetalTip * 0.94, a0 + halfStep * 0.36),
        ptPolar(rPetalTip, rPetalTip, a0),
        ptPolar(rPetalTip * 0.94, rPetalTip * 0.94, a0 - halfStep * 0.36),
        ptPolar(rPetalMid, rPetalMid, a0 - halfStep * 0.64),
        ptPolar(rPetalMid * 0.82, rPetalMid * 0.82, a0 - halfStep * 0.52)
      ];
      addCellWithScore(petal);
    } else {
      const kite: [number, number][] = [
        ptPolar(rPetalInner, rPetalInner, a0),
        ptPolar(rPetalMid, rPetalMid, a0 + halfStep * 0.58),
        ptPolar(rPetalTip, rPetalTip, a0),
        ptPolar(rPetalMid, rPetalMid, a0 - halfStep * 0.58)
      ];
      addCellWithScore(kite);
    }
  }

  const rDartInner = rPetalMid * 0.88;
  const rDartMid = rPetalTip + 0.03;
  const rDartOuter = variant === 'PatternC' ? 0.75 : 0.72;

  for (let i = 0; i < N; i++) {
    const aMid = i * stepDeg + halfStep;
    const dart: [number, number][] = [
      ptPolar(rDartInner, rDartInner, aMid),
      ptPolar(rDartMid, rDartMid, aMid + halfStep * 0.52),
      ptPolar(rDartOuter, rDartOuter, aMid),
      ptPolar(rDartMid, rDartMid, aMid - halfStep * 0.52)
    ];
    addCellWithScore(dart);
  }

  const rOuterShieldIn = rPetalTip + 0.01;
  const rOuterShieldMid = variant === 'PatternC' ? 0.79 : 0.76;
  const rOuterShieldTip = variant === 'PatternC' ? 0.92 : 0.89;

  for (let i = 0; i < N; i++) {
    const a0 = i * stepDeg;
    const scaleY = variant === 'PatternC' ? 0.98 : 0.93;
    const scaleX = variant === 'PatternC' ? 0.88 : 0.93;
    const shield: [number, number][] = [
      ptPolar(rOuterShieldIn * scaleX, rOuterShieldIn * scaleY, a0),
      ptPolar(rOuterShieldMid * scaleX, rOuterShieldMid * scaleY, a0 + halfStep * 0.48),
      ptPolar(rOuterShieldTip * scaleX, rOuterShieldTip * scaleY, a0 + halfStep * 0.22),
      ptPolar((rOuterShieldTip + 0.02) * scaleX, (rOuterShieldTip + 0.02) * scaleY, a0),
      ptPolar(rOuterShieldTip * scaleX, rOuterShieldTip * scaleY, a0 - halfStep * 0.22),
      ptPolar(rOuterShieldMid * scaleX, rOuterShieldMid * scaleY, a0 - halfStep * 0.48)
    ];
    addCellWithScore(shield);
  }

  const signs: [number, number][] = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1]
  ];

  const toCornerPt = (sx: number, sy: number, nx: number, ny: number): [number, number] => [
    cleanCoord(cx + sx * rx * nx),
    cleanCoord(cy + sy * ry * ny)
  ];

  if (variant === 'PatternA') {
    for (const [sx, sy] of signs) {
      const cornerTri1: [number, number][] = [
        toCornerPt(sx, sy, 0.96, 0.96),
        toCornerPt(sx, sy, 0.56, 0.96),
        toCornerPt(sx, sy, 0.96, 0.56)
      ];
      addCellWithScore(cornerTri1);

      const cornerBand1: [number, number][] = [
        toCornerPt(sx, sy, 0.52, 0.96),
        toCornerPt(sx, sy, 0.36, 0.96),
        toCornerPt(sx, sy, 0.66, 0.66),
        toCornerPt(sx, sy, 0.74, 0.74)
      ];
      addCellWithScore(cornerBand1);

      const cornerBand2: [number, number][] = [
        toCornerPt(sx, sy, 0.96, 0.52),
        toCornerPt(sx, sy, 0.74, 0.74),
        toCornerPt(sx, sy, 0.66, 0.66),
        toCornerPt(sx, sy, 0.96, 0.36)
      ];
      addCellWithScore(cornerBand2);
    }
  } else if (variant === 'PatternB') {
    for (const [sx, sy] of signs) {
      const outerLBracket: [number, number][] = [
        toCornerPt(sx, sy, 0.97, 0.97),
        toCornerPt(sx, sy, 0.48, 0.97),
        toCornerPt(sx, sy, 0.48, 0.86),
        toCornerPt(sx, sy, 0.86, 0.86),
        toCornerPt(sx, sy, 0.86, 0.48),
        toCornerPt(sx, sy, 0.97, 0.48)
      ];
      addCellWithScore(outerLBracket);

      const innerCornerKite: [number, number][] = [
        toCornerPt(sx, sy, 0.82, 0.82),
        toCornerPt(sx, sy, 0.52, 0.82),
        toCornerPt(sx, sy, 0.62, 0.62),
        toCornerPt(sx, sy, 0.82, 0.52)
      ];
      addCellWithScore(innerCornerKite);
    }
  } else if (variant === 'PatternC') {
    for (let i = 0; i < N; i++) {
      const aMid = i * stepDeg + halfStep;
      const outerDiamond: [number, number][] = [
        ptPolar(0.75 * 0.88, 0.75 * 0.98, aMid),
        ptPolar(0.86 * 0.88, 0.86 * 0.98, aMid + halfStep * 0.38),
        ptPolar(0.96 * 0.88, 0.96 * 0.98, aMid),
        ptPolar(0.86 * 0.88, 0.86 * 0.98, aMid - halfStep * 0.38)
      ];
      addCellWithScore(outerDiamond);
    }
  } else if (variant === 'PatternD') {
    for (const [sx, sy] of signs) {
      const cornerStarSpandrel: [number, number][] = [
        toCornerPt(sx, sy, 0.96, 0.96),
        toCornerPt(sx, sy, 0.62, 0.96),
        toCornerPt(sx, sy, 0.68, 0.78),
        toCornerPt(sx, sy, 0.56, 0.56),
        toCornerPt(sx, sy, 0.78, 0.68),
        toCornerPt(sx, sy, 0.96, 0.62)
      ];
      addCellWithScore(cornerStarSpandrel);

      const sideSlitH: [number, number][] = [
        toCornerPt(sx, sy, 0.58, 0.96),
        toCornerPt(sx, sy, 0.34, 0.96),
        toCornerPt(sx, sy, 0.42, 0.84),
        toCornerPt(sx, sy, 0.62, 0.84)
      ];
      addCellWithScore(sideSlitH);

      const sideSlitV: [number, number][] = [
        toCornerPt(sx, sy, 0.96, 0.58),
        toCornerPt(sx, sy, 0.84, 0.62),
        toCornerPt(sx, sy, 0.84, 0.42),
        toCornerPt(sx, sy, 0.96, 0.34)
      ];
      addCellWithScore(sideSlitV);
    }
  }

  return { cutPolys, scorePolys };
}

function buildLanternPanelOuterModel(
  width: number,
  height: number,
  m: typeof makerjs = makerjs
): IModel {
  const wingW = Math.max(8, Math.round(width * 0.065));
  const topTabH = Math.max(8, Math.round(height * 0.055));
  const bottomFootH = Math.max(14, Math.round(height * 0.14));
  const chamfer = wingW;

  const outlinePts: [number, number][] = [
    [0, -bottomFootH],
    [width, -bottomFootH],
    [width, 0],
    [width + wingW, chamfer],
    [width + wingW, height - chamfer],
    [width, height],
    [width, height + topTabH],
    [0, height + topTabH],
    [0, height],
    [-wingW, height - chamfer],
    [-wingW, chamfer],
    [0, 0]
  ];

  const panelModel: IModel = {
    models: {},
    paths: {}
  };

  const outerPoly = buildClosedModel(outlinePts, m);
  if (outerPoly) {
    panelModel.models!.outerContour = outerPoly;
  }

  const slotW = Math.max(2.8, wingW * 0.38);
  const slotH = Math.max(24, height * 0.52);
  const slotY = (height - slotH) * 0.5;

  const leftSlotX = -wingW * 0.68;
  const rightSlotX = width + wingW * 0.68 - slotW;

  const leftSlot = buildClosedModel(
    [
      [leftSlotX, slotY],
      [leftSlotX + slotW, slotY],
      [leftSlotX + slotW, slotY + slotH],
      [leftSlotX, slotY + slotH]
    ],
    m
  );
  if (leftSlot) panelModel.models!.leftWingSlot = leftSlot;

  const rightSlot = buildClosedModel(
    [
      [rightSlotX, slotY],
      [rightSlotX + slotW, slotY],
      [rightSlotX + slotW, slotY + slotH],
      [rightSlotX, slotY + slotH]
    ],
    m
  );
  if (rightSlot) panelModel.models!.rightWingSlot = rightSlot;

  const scoreGroup: IModel = {
    layer: 'SCORE',
    models: {
      innerFrameRect: new m.models.Rectangle(width, height)
    }
  };
  assignModelLayer(scoreGroup, 'SCORE');
  panelModel.models!.panelFoldLines = scoreGroup;

  return panelModel;
}

export const MIN_UNIFIED_WEB_THICKNESS = 0;

export const PatternLibrary: Record<
  IslamicPatternType,
  (size: number, m?: typeof makerjs, webThickness?: number) => IModel
> = {
  FourPatternsShowcase(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    return IslamicPatternsEngine.generateArchitecturalRosettePanel(
      size * 2.2,
      size * 2.2,
      'FourPatternsShowcase',
      webThickness,
      size * 0.12,
      'LanternPanel',
      m
    );
  },

  FloralKhatam(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const models: { [id: string]: IModel } = {};
    const faces = buildFloralKhatamUnitFaces(0, 0, size);
    const halfWeb = Math.max(0, (Number(webThickness ?? 0) || 0) * 0.5);
    faces.forEach((f, idx) => {
      const inset = offsetPolygonInward(f.points, halfWeb);
      const poly = buildClosedModel(inset, m);
      if (poly) models[`fk_${f.part}_${idx}`] = poly;
    });
    return { models };
  },

  StarBurstTiling(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    return IslamicPatternsEngine.generateStarBurstTiling(size * 2.4, size * 2.4, 16, webThickness, 0, 'Rectangle', m);
  },

  KnotworkTiling(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    return IslamicPatternsEngine.generateKnotworkTiling(size * 2.4, size * 2.4, webThickness, size, 0, 'Rectangle', m);
  },

  IslamicTessellation(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    return IslamicPatternsEngine.generateIslamicTessellation(size * 2.4, size * 2.4, webThickness, 4, 0, 'Rectangle', m);
  },

  PatternA(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const { cutPolys, scorePolys } = buildArchitecturalPatternCells('PatternA', 0, 0, size, size, webThickness);
    const models: { [id: string]: IModel } = {};
    cutPolys.forEach((p, idx) => {
      const poly = buildClosedModel(p, m);
      if (poly) models[`cut_${idx}`] = assignModelLayer(poly, 'CUT');
    });
    scorePolys.forEach((p, idx) => {
      const poly = buildClosedModel(p, m);
      if (poly) models[`score_${idx}`] = assignModelLayer(poly, 'SCORE');
    });
    return { models };
  },

  PatternB(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const { cutPolys, scorePolys } = buildArchitecturalPatternCells('PatternB', 0, 0, size, size, webThickness);
    const models: { [id: string]: IModel } = {};
    cutPolys.forEach((p, idx) => {
      const poly = buildClosedModel(p, m);
      if (poly) models[`cut_${idx}`] = assignModelLayer(poly, 'CUT');
    });
    scorePolys.forEach((p, idx) => {
      const poly = buildClosedModel(p, m);
      if (poly) models[`score_${idx}`] = assignModelLayer(poly, 'SCORE');
    });
    return { models };
  },

  PatternC(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const { cutPolys, scorePolys } = buildArchitecturalPatternCells('PatternC', 0, 0, size, size, webThickness);
    const models: { [id: string]: IModel } = {};
    cutPolys.forEach((p, idx) => {
      const poly = buildClosedModel(p, m);
      if (poly) models[`cut_${idx}`] = assignModelLayer(poly, 'CUT');
    });
    scorePolys.forEach((p, idx) => {
      const poly = buildClosedModel(p, m);
      if (poly) models[`score_${idx}`] = assignModelLayer(poly, 'SCORE');
    });
    return { models };
  },

  PatternD(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const { cutPolys, scorePolys } = buildArchitecturalPatternCells('PatternD', 0, 0, size, size, webThickness);
    const models: { [id: string]: IModel } = {};
    cutPolys.forEach((p, idx) => {
      const poly = buildClosedModel(p, m);
      if (poly) models[`cut_${idx}`] = assignModelLayer(poly, 'CUT');
    });
    scorePolys.forEach((p, idx) => {
      const poly = buildClosedModel(p, m);
      if (poly) models[`score_${idx}`] = assignModelLayer(poly, 'SCORE');
    });
    return { models };
  },

  EightPointStar(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const R = size * 0.5;
    const r = R * 0.41421356;
    const raw = build8PointStarVertices(0, 0, R, r);
    const inset = offsetPolygonInward(raw, webThickness * 0.5);
    return buildClosedModel(inset.length >= 3 ? inset : raw, m) || { models: {} };
  },

  MoorishCross(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const halfPitch = size * 0.5;
    const R = halfPitch * 0.62;
    const r = R * 0.38268343;
    const raw = buildMoorishCrossVertices(0, 0, halfPitch, R, r);
    const inset = offsetPolygonInward(raw, webThickness * 0.5);
    return buildClosedModel(inset.length >= 3 ? inset : raw, m) || { models: {} };
  },

  HexagonalHoneycomb(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const R = size * 0.5;
    const raw = buildRegularPolygon(0, 0, R, 6, 0);
    const inset = offsetPolygonInward(raw, webThickness * 0.5);
    return buildClosedModel(inset.length >= 3 ? inset : raw, m) || { models: {} };
  },

  SixPointGeometricStar(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const R = size * 0.5;
    const raw = buildRegularPolygon(0, 0, R, 6, Math.PI / 6);
    const inset = offsetPolygonInward(raw, webThickness * 0.5);
    return buildClosedModel(inset.length >= 3 ? inset : raw, m) || { models: {} };
  },

  TwelvePointRosette(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    return IslamicPatternsEngine.drawComplexRosette(size * 0.5, 12, m, webThickness);
  },

  TenPointMamlukStar(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    return IslamicPatternsEngine.drawComplexRosette(size * 0.5, 10, m, webThickness);
  },

  SixteenPointShamsa(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    return IslamicPatternsEngine.drawComplexRosette(size * 0.5, 16, m, webThickness);
  },

  GirihTile(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    return IslamicPatternsEngine.generateLatticePattern(
      size * 2.2,
      size * 2.2,
      webThickness,
      size,
      0,
      'Rectangle',
      m
    );
  },

  InterlacedJaliLattice(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    return IslamicPatternsEngine.generateLatticePattern(
      size * 2.2,
      size * 2.2,
      webThickness,
      size,
      0,
      'Rectangle',
      m
    );
  },

  BreathOfCompassionate(size: number, m: typeof makerjs = makerjs, webThickness = MIN_UNIFIED_WEB_THICKNESS): IModel {
    const models: { [id: string]: IModel } = {};
    const { cutFaces, scoreRings } = buildBreathOfCompassionateUnitFaces(0, 0, size);
    const halfWeb = Math.max(0, (Number(webThickness ?? 0) || 0) * 0.5);
    cutFaces.forEach((f, idx) => {
      const inset = offsetPolygonInward(f.points, halfWeb);
      const poly = buildClosedModel(inset, m);
      if (poly) models[`boc_${f.part}_${idx}`] = assignModelLayer(poly, 'CUT');
    });
    scoreRings.forEach((ring, idx) => {
      const scorePoly = buildClosedModel(ring, m);
      if (scorePoly) models[`boc_score_${idx}`] = assignModelLayer(scorePoly, 'SCORE');
    });
    return { models };
  }
};

function buildOuterFrameContour(
  width: number,
  height: number,
  frameShape: string,
  m: typeof makerjs = makerjs
): IModel {
  const shape = String(frameShape || 'Rectangle');
  if (shape.includes('Lantern') || shape.includes('فانوس')) {
    return buildLanternPanelOuterModel(width, height, m);
  }
  if (shape.includes('Circle') || shape.includes('دائري')) {
    const d = Math.min(width, height);
    const pts = buildRegularPolygon(width * 0.5, height * 0.5, d * 0.5, 64, 0);
    return buildClosedModel(pts, m) || new m.models.Rectangle(width, height);
  }
  if (shape.includes('Octagon') || shape.includes('مثمن')) {
    const rx = width * 0.5;
    const ry = height * 0.5;
    const cx = rx;
    const cy = ry;
    const pts: [number, number][] = [];
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      pts.push([cleanCoord(cx + rx * Math.cos(a)), cleanCoord(cy + ry * Math.sin(a))]);
    }
    return buildClosedModel(pts, m) || new m.models.Rectangle(width, height);
  }
  if (shape.includes('Mihrab') || shape.includes('محراب')) {
    const pts = buildInnerClipBoundaryPoints(width, height, 0, 'Mihrab');
    return buildClosedModel(pts, m) || new m.models.Rectangle(width, height);
  }
  return new m.models.Rectangle(width, height);
}

function buildInnerClipBoundaryPoints(
  width: number,
  height: number,
  margin: number,
  frameShape: string
): [number, number][] {
  const safeMargin = Math.max(2, Math.min(margin, Math.min(width, height) * 0.35));
  const x0 = safeMargin;
  const y0 = safeMargin;
  const x1 = width - safeMargin;
  const y1 = height - safeMargin;
  const w = x1 - x0;
  const h = y1 - y0;
  const cx = width * 0.5;
  const cy = height * 0.5;

  const shape = String(frameShape || 'Rectangle');

  if (shape.includes('Circle') || shape.includes('دائري')) {
    const r = Math.min(w, h) * 0.5;
    return buildRegularPolygon(cx, cy, r, 48, 0);
  }

  if (shape.includes('Octagon') || shape.includes('مثمن')) {
    const rx = w * 0.5;
    const ry = h * 0.5;
    const pts: [number, number][] = [];
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      pts.push([cleanCoord(cx + rx * Math.cos(a)), cleanCoord(cy + ry * Math.sin(a))]);
    }
    return ensureCCW(pts);
  }

  if (shape.includes('Mihrab') || shape.includes('محراب')) {
    const springY = y0 + h * 0.56;
    const archH = y1 - springY;
    const pts: [number, number][] = [
      [x0, y0],
      [x1, y0],
      [x1, springY]
    ];
    const steps = 28;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const angle = t * Math.PI;
      const px = cx + (w * 0.5) * Math.cos(angle);
      const pointedBoost = Math.pow(Math.sin(angle), 1.35);
      const py = springY + archH * pointedBoost;
      pts.push([cleanCoord(px), cleanCoord(py)]);
    }
    pts.push([x0, springY]);
    return ensureCCW(pts);
  }

  return [
    [cleanCoord(x0), cleanCoord(y0)],
    [cleanCoord(x1), cleanCoord(y0)],
    [cleanCoord(x1), cleanCoord(y1)],
    [cleanCoord(x0), cleanCoord(y1)]
  ];
}

/**
 * Converts a hierarchical `IModel` into AxisLab's `EngineOutput` (`{ svg, dxf, widthMm, heightMm, partsCount, cutPathLengthMm }`).
 */
export function modelToEngineOutput(model: IModel, fallbackWidth = 220, fallbackHeight = 220): EngineOutput {
  const polygons: { layer: 'CUT' | 'SCORE'; points: [number, number][]; closed: boolean }[] = [];

  const collectFromModel = (m: IModel, inheritedLayer: 'CUT' | 'SCORE' = 'CUT', offset: [number, number] = [0, 0]) => {
    const ox = offset[0] + (m.origin ? m.origin[0] : 0);
    const oy = offset[1] + (m.origin ? m.origin[1] : 0);
    const currentLayer: 'CUT' | 'SCORE' =
      m.layer && String(m.layer).toUpperCase().includes('SCORE') ? 'SCORE' : inheritedLayer;

    if (m.__closedPoints && m.__closedPoints.length >= 3) {
      polygons.push({
        layer: currentLayer,
        points: m.__closedPoints.map(([x, y]) => [cleanCoord(x + ox), cleanCoord(y + oy)]),
        closed: true
      });
    } else if (m.paths) {
      for (const k of Object.keys(m.paths)) {
        const p = m.paths[k];
        const pLayer: 'CUT' | 'SCORE' =
          p.layer && String(p.layer).toUpperCase().includes('SCORE') ? 'SCORE' : currentLayer;
        if (p.type === 'circle' && p.radius) {
          const cx = p.origin[0] + ox;
          const cy = p.origin[1] + oy;
          polygons.push({
            layer: pLayer,
            points: buildRegularPolygon(cx, cy, p.radius, 36, 0),
            closed: true
          });
        } else if (p.type === 'line' && p.end) {
          polygons.push({
            layer: pLayer,
            points: [
              [cleanCoord(p.origin[0] + ox), cleanCoord(p.origin[1] + oy)],
              [cleanCoord(p.end[0] + ox), cleanCoord(p.end[1] + oy)]
            ],
            closed: false
          });
        }
      }
    }

    if (m.models) {
      for (const k of Object.keys(m.models)) {
        collectFromModel(m.models[k], currentLayer, [ox, oy]);
      }
    }
  };

  collectFromModel(model, 'CUT', [0, 0]);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let totalPathLen = 0;

  for (const poly of polygons) {
    const pts = poly.points;
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (i > 0) {
        totalPathLen += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
      }
    }
    if (poly.closed && pts.length > 2) {
      totalPathLen += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = fallbackWidth;
    maxY = fallbackHeight;
  }

  const widthMm = Math.max(10, Math.round((maxX - minX) * 10) / 10);
  const heightMm = Math.max(10, Math.round((maxY - minY) * 10) / 10);
  const pad = 12;
  const vbW = widthMm + pad * 2;
  const vbH = heightMm + pad * 2;

  const cutDParts: string[] = [];
  const scoreDParts: string[] = [];

  for (const poly of polygons) {
    const pts = poly.points;
    if (pts.length < 2) continue;
    let d = '';
    for (let i = 0; i < pts.length; i++) {
      const sx = (pts[i][0] - minX + pad).toFixed(3);
      const sy = (maxY - pts[i][1] + pad).toFixed(3);
      d += i === 0 ? `M${sx} ${sy}` : `L${sx} ${sy}`;
    }
    if (poly.closed) d += 'Z';
    if (poly.layer === 'SCORE') {
      scoreDParts.push(d);
    } else {
      cutDParts.push(d);
    }
  }

  const scoreSvgPaths =
    scoreDParts.length > 0
      ? `<path d="${scoreDParts.join(' ')}" fill="none" stroke="#10b981" stroke-width="0.25" vector-effect="non-scaling-stroke" stroke-opacity="0.85" data-layer="SCORE" data-score-count="${scoreDParts.length}" />`
      : '';
  const cutSvgPaths =
    cutDParts.length > 0
      ? `<path d="${cutDParts.join(' ')}" fill="none" stroke="#ef4444" stroke-width="0.25" vector-effect="non-scaling-stroke" data-layer="CUT" data-cut-count="${cutDParts.length}" />`
      : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW.toFixed(1)} ${vbH.toFixed(1)}" width="${vbW.toFixed(1)}mm" height="${vbH.toFixed(1)}mm">
  <g id="SCORE_LAYER">${scoreSvgPaths}</g>
  <g id="CUT_LAYER">${cutSvgPaths}</g>
</svg>`;

  let dxfMinX = Infinity;
  let dxfMinY = Infinity;
  let dxfMaxX = -Infinity;
  let dxfMaxY = -Infinity;
  const usedLayers = new Set<string>(['CUT', 'SCORE']);
  let dxfEntities = '';
  for (const poly of polygons) {
    const pts = poly.points;
    if (pts.length < 2) continue;
    const rawLayer = String(poly.layer || 'CUT').toUpperCase();
    const layer = rawLayer.includes('SCORE')
      ? 'SCORE'
      : rawLayer.includes('ENG')
      ? 'ENGRAVE'
      : rawLayer.includes('GUD') || rawLayer.includes('GUIDE')
      ? 'GUIDE'
      : 'CUT';
    usedLayers.add(layer);
    const color = layer === 'SCORE' ? 5 : layer === 'ENGRAVE' ? 7 : layer === 'GUIDE' ? 3 : 1;
    const closedFlag = poly.closed ? 1 : 0;
    const validPts = pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (validPts.length < 2) continue;
    dxfEntities += `0\nPOLYLINE\n8\n${layer}\n62\n${color}\n66\n1\n70\n${closedFlag}\n10\n0.0\n20\n0.0\n30\n0.0\n`;
    for (const p of validPts) {
      if (p[0] < dxfMinX) dxfMinX = p[0];
      if (p[1] < dxfMinY) dxfMinY = p[1];
      if (p[0] > dxfMaxX) dxfMaxX = p[0];
      if (p[1] > dxfMaxY) dxfMaxY = p[1];
      dxfEntities += `0\nVERTEX\n8\n${layer}\n62\n${color}\n10\n${p[0].toFixed(4)}\n20\n${p[1].toFixed(4)}\n30\n0.0\n`;
    }
    dxfEntities += `0\nSEQEND\n8\n${layer}\n`;
  }
  if (!Number.isFinite(dxfMinX)) {
    dxfMinX = 0; dxfMinY = 0; dxfMaxX = widthMm; dxfMaxY = heightMm;
  }
  const layerColorMap: Record<string, number> = { CUT: 1, SCORE: 5, ENGRAVE: 7, GUIDE: 3 };
  const layerEntries = ['0', ...Array.from(usedLayers)].map((ln) => {
    const col = ln === '0' ? 7 : (layerColorMap[ln] ?? 1);
    return `0\nLAYER\n2\n${ln}\n70\n0\n62\n${col}\n6\nCONTINUOUS`;
  });
  const dxf = [
    '999', 'AXIS LAB PRO - Islamic Pattern CAD/CAM DXF (AutoCAD R12 AC1009, mm)',
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$EXTMIN', '10', dxfMinX.toFixed(4), '20', dxfMinY.toFixed(4), '30', '0.0',
    '9', '$EXTMAX', '10', dxfMaxX.toFixed(4), '20', dxfMaxY.toFixed(4), '30', '0.0',
    '9', '$LIMMIN', '10', dxfMinX.toFixed(4), '20', dxfMinY.toFixed(4),
    '9', '$LIMMAX', '10', dxfMaxX.toFixed(4), '20', dxfMaxY.toFixed(4),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LTYPE', '70', '1',
    '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0',
    '0', 'ENDTAB',
    '0', 'TABLE', '2', 'LAYER', '70', String(layerEntries.length),
    ...layerEntries,
    '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
  ].join('\n') + `\n${dxfEntities}0\nENDSEC\n0\nEOF\n`;

  return {
    svg,
    dxf,
    widthMm,
    heightMm,
    partsCount: polygons.length,
    cutPathLengthMm: Math.round(totalPathLen)
  };
}

export class IslamicPatternsEngine {
  /**
   * 1. Generates an Architectural Rosette Panel or the 4-Panel Lantern Showcase
   *    matching Patterns A, B, C, and D from the reference design.
   */
  static generateArchitecturalRosettePanel(
    width: number,
    height: number,
    patternType: 'FourPatternsShowcase' | 'PatternA' | 'PatternB' | 'PatternC' | 'PatternD' = 'FourPatternsShowcase',
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    margin: number = 12,
    frameShape: string = 'LanternPanel',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0,
    unitSize?: number
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(60, Number(width) || 220);
    const H = Math.max(60, Number(height) || 220);
    const web = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, 18));
    const safeMargin = Math.max(4, Math.min(Number(margin) || 12, Math.min(W, H) * 0.25));
    const density = normalizePatternDensity(patternDensity);

    if (patternType === 'FourPatternsShowcase') {
      const showcaseModel: IModel = { models: {} };
      const variants: ('PatternA' | 'PatternC' | 'PatternB' | 'PatternD')[] = [
        'PatternA',
        'PatternC',
        'PatternB',
        'PatternD'
      ];
      const gapX = Math.max(36, W * 0.22);
      const gapY = Math.max(42, H * 0.25);

      variants.forEach((v, idx) => {
        const col = idx % 2;
        const row = idx < 2 ? 1 : 0;
        const singlePanel = this.generateArchitecturalRosettePanel(
          W,
          H,
          v,
          web,
          safeMargin,
          frameShape,
          m,
          density,
          unitSize
        );
        const offsetX = col * (W + gapX);
        const offsetY = row * (H + gapY);
        m.model.moveRelative(singlePanel, [cleanCoord(offsetX), cleanCoord(offsetY)]);
        showcaseModel.models![`lantern_${v}`] = singlePanel;
      });

      return showcaseModel;
    }

    const panelModel: IModel = { models: {} };
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);
    panelModel.models!.outerPanelFrame = outerFrame;

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const innerW = W - 2 * safeMargin;
    const innerH = H - 2 * safeMargin;

    const windowBorder = buildClosedModel(clipBoundary, m);
    if (windowBorder) {
      panelModel.models!.windowBorderScore = assignModelLayer(windowBorder, 'SCORE');
    }

    const cutGroup: IModel = { layer: 'CUT', models: {} };
    const scoreGroup: IModel = { layer: 'SCORE', models: {} };

    let cutIdx = 0;
    let scoreIdx = 0;

    if (Math.abs(density - 1.0) < 0.08 && !unitSize) {
      const { cutPolys, scorePolys } = buildArchitecturalPatternCells(
        patternType,
        W * 0.5,
        H * 0.5,
        innerW,
        innerH,
        web
      );
      for (const rawCut of cutPolys) {
        const clipped = clipPolygonByConvexBoundary(rawCut, clipBoundary);
        if (clipped.length >= 3) {
          const poly = buildClosedModel(clipped, m);
          if (poly) cutGroup.models![`cut_${cutIdx++}`] = assignModelLayer(poly, 'CUT');
        }
      }
      for (const rawScore of scorePolys) {
        const clipped = clipPolygonByConvexBoundary(rawScore, clipBoundary);
        if (clipped.length >= 3) {
          const poly = buildClosedModel(clipped, m);
          if (poly) scoreGroup.models![`score_${scoreIdx++}`] = assignModelLayer(poly, 'SCORE');
        }
      }
    } else {
      const baseCellW = unitSize ? Math.max(36, Math.min(innerW, Number(unitSize) * 2.2)) : innerW;
      const baseCellH = unitSize ? Math.max(36, Math.min(innerH, Number(unitSize) * 2.2)) : innerH;
      const stepX = Math.max(28, baseCellW / density);
      const stepY = Math.max(28, baseCellH / density);
      const colsHalf = Math.ceil((innerW * 0.5) / stepX);
      const rowsHalf = Math.ceil((innerH * 0.5) / stepY);

      for (let r = -rowsHalf; r <= rowsHalf; r++) {
        for (let c = -colsHalf; c <= colsHalf; c++) {
          const ux = W * 0.5 + c * stepX;
          const uy = H * 0.5 + r * stepY;
          const { cutPolys, scorePolys } = buildArchitecturalPatternCells(
            patternType,
            ux,
            uy,
            baseCellW,
            baseCellH,
            web
          );
          for (const rawCut of cutPolys) {
            const clipped = clipPolygonByConvexBoundary(rawCut, clipBoundary);
            if (clipped.length >= 3) {
              const poly = buildClosedModel(clipped, m);
              if (poly) cutGroup.models![`cut_${cutIdx++}`] = assignModelLayer(poly, 'CUT');
            }
          }
          for (const rawScore of scorePolys) {
            const clipped = clipPolygonByConvexBoundary(rawScore, clipBoundary);
            if (clipped.length >= 3) {
              const poly = buildClosedModel(clipped, m);
              if (poly) scoreGroup.models![`score_${scoreIdx++}`] = assignModelLayer(poly, 'SCORE');
            }
          }
        }
      }
    }

    panelModel.models!.rosetteCutouts = cutGroup;
    panelModel.models!.rosetteStrapworkScore = scoreGroup;
    return panelModel;
  }

  /**
   * 2. Generates the Interlocking Floral Khatam Lattice ('الخاتم الزهري المتداخل' — `generateFloralKhatamGrid`).
   *    Supports controlling both the inter-unit lattice bridge thickness (`webThickness`) AND
   *    per-unit / per-zone internal web thickness (`unitWebThickness`) separately so every
   *    unit maintains structural cohesion when laser-cut.
   */
  static generateFloralKhatamGrid(
    width: number,
    height: number,
    unitSize: number = 64,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    unitWebThickness?: FloralKhatamUnitWebInput,
    margin: number = 12,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 240);
    const H = Math.max(40, Number(height) || 320);
    const P = Math.max(20, Math.min(Number(unitSize) || 64, Math.min(W, H) * 0.9));
    const density = normalizePatternDensity(patternDensity);
    const stepP = Math.max(14, P / density);
    const globalWeb = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, P * 0.28));
    const safeMargin = Math.max(4, Math.min(Number(margin) || 12, Math.min(W, H) * 0.3));

    const resolveUnitWeb = (row: number, col: number, part: FloralKhatamSubPart): number => {
      let rawWeb = globalWeb;
      if (typeof unitWebThickness === 'number' && !Number.isNaN(unitWebThickness)) {
        rawWeb = unitWebThickness;
      } else if (typeof unitWebThickness === 'function') {
        const v = unitWebThickness(row, col, part);
        if (typeof v === 'number' && !Number.isNaN(v)) rawWeb = v;
      } else if (unitWebThickness && typeof unitWebThickness === 'object') {
        const partVal = unitWebThickness[part];
        if (typeof partVal === 'number' && !Number.isNaN(partVal)) {
          rawWeb = partVal;
        }
      }
      const minSafe = 0;
      const maxSafe = P * 0.26;
      return Math.max(minSafe, Math.min(rawWeb, maxSafe));
    };

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);

    const cutoutsGroup: IModel = { layer: 'CUT', models: {} };
    const scoreGroup: IModel = { layer: 'SCORE', models: {} };

    const windowBorder = buildClosedModel(clipBoundary, m);
    if (windowBorder) {
      scoreGroup.models!.windowBorder = assignModelLayer(windowBorder, 'SCORE');
    }

    const cx = W * 0.5;
    const cy = H * 0.5;
    const colsHalf = Math.ceil((W * 0.5) / stepP) + 1;
    const rowsHalf = Math.ceil((H * 0.5) / stepP) + 1;

    let cutId = 0;

    const addClippedUnitFace = (
      rawPts: [number, number][],
      insetDist: number,
      prefix: string
    ) => {
      const insetPts = offsetPolygonInward(rawPts, insetDist);
      if (insetPts.length < 3) return;
      const clippedCut = clipPolygonByConvexBoundary(insetPts, clipBoundary);
      if (clippedCut.length < 3) return;

      const cutModel = buildClosedModel(clippedCut, m);
      if (cutModel) {
        cutoutsGroup.models![`${prefix}_cut_${cutId++}`] = assignModelLayer(cutModel, 'CUT');
      }
    };

    for (let r = -rowsHalf; r <= rowsHalf; r++) {
      for (let c = -colsHalf; c <= colsHalf; c++) {
        const ux = cx + c * stepP;
        const uy = cy + r * stepP;

        const unitFaces = buildFloralKhatamUnitFaces(ux, uy, P);
        for (const face of unitFaces) {
          const localUnitWeb = resolveUnitWeb(r, c, face.part);
          const effectiveWeb =
            face.part === 'diamond'
              ? (localUnitWeb + globalWeb) * 0.5
              : localUnitWeb;
          addClippedUnitFace(face.points, effectiveWeb * 0.5, `fk_${r}_${c}_${face.part}`);
        }
      }
    }

    for (let r = -rowsHalf; r < rowsHalf; r++) {
      for (let c = -colsHalf; c < colsHalf; c++) {
        const ix = cx + (c + 0.5) * stepP;
        const iy = cy + (r + 0.5) * stepP;
        const crossPts = buildFloralKhatamInterUnitCross(ix, iy, P);
        const crossWeb = (resolveUnitWeb(r, c, 'cross') + globalWeb) * 0.5;
        addClippedUnitFace(crossPts, crossWeb * 0.5, `fk_cross_${r}_${c}`);
      }
    }

    return {
      models: {
        outerFrame,
        floralKhatamCutouts: cutoutsGroup,
        floralKhatamStrapworkScore: scoreGroup
      }
    };
  }

  /**
   * 3. Classic 8-Point Star & Moorish Cross Interlocking Mashrabiya Lattice.
   */
  static generateMashrabiya(
    width: number,
    height: number,
    starSize: number = 48,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    margin: number = 12,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 240);
    const H = Math.max(40, Number(height) || 320);
    const P = Math.max(16, Math.min(Number(starSize) || 48, Math.min(W, H) * 0.85));
    const density = normalizePatternDensity(patternDensity);
    const stepP = Math.max(12, P / density);
    const web = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, P * 0.32));
    const safeMargin = Math.max(4, Math.min(Number(margin) || 12, Math.min(W, H) * 0.3));

    const halfPitch = P * 0.5;
    const R = halfPitch * 0.64;
    const r = R * 0.38268343;
    const insetDist = web * 0.5;

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);

    const cutoutsGroup: IModel = { models: {} };
    const cx = W * 0.5;
    const cy = H * 0.5;

    const colsHalf = Math.ceil((W * 0.5) / stepP) + 1;
    const rowsHalf = Math.ceil((H * 0.5) / stepP) + 1;

    let cellId = 0;

    const addClippedCell = (rawPolygon: [number, number][], prefix: string) => {
      const insetPoly = offsetPolygonInward(rawPolygon, insetDist);
      if (insetPoly.length < 3) return;
      const clipped = clipPolygonByConvexBoundary(insetPoly, clipBoundary);
      if (clipped.length < 3) return;
      const cellModel = buildClosedModel(clipped, m);
      if (cellModel) {
        cutoutsGroup.models![`${prefix}_${cellId++}`] = cellModel;
      }
    };

    for (let row = -rowsHalf; row <= rowsHalf; row++) {
      for (let col = -colsHalf; col <= colsHalf; col++) {
        const sx = cx + col * stepP;
        const sy = cy + row * stepP;
        const starPts = build8PointStarVertices(sx, sy, R, r);
        addClippedCell(starPts, 'star');
      }
    }

    for (let row = -rowsHalf; row < rowsHalf; row++) {
      for (let col = -colsHalf; col < colsHalf; col++) {
        const mx = cx + (col + 0.5) * stepP;
        const my = cy + (row + 0.5) * stepP;
        const crossPts = buildMoorishCrossVertices(mx, my, halfPitch, R, r);
        addClippedCell(crossPts, 'cross');
      }
    }

    return {
      models: {
        outerFrame,
        latticeCutouts: cutoutsGroup
      }
    };
  }

  /**
   * 4. Connected Hexagonal / Honeycomb & Islamic Kagome (Hexagon + Star-Triangle) Jali.
   */
  static generateHexagonalJali(
    width: number,
    height: number,
    cellSize: number = 42,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    margin: number = 12,
    variant: 'Honeycomb' | 'KagomeStar' = 'Honeycomb',
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 240);
    const H = Math.max(40, Number(height) || 320);
    const S = Math.max(14, Math.min(Number(cellSize) || 42, Math.min(W, H) * 0.8));
    const density = normalizePatternDensity(patternDensity);
    const web = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, S * 0.35));
    const safeMargin = Math.max(4, Math.min(Number(margin) || 12, Math.min(W, H) * 0.3));
    const insetDist = web * 0.5;

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);
    const cutoutsGroup: IModel = { models: {} };

    const cx = W * 0.5;
    const cy = H * 0.5;
    let cellId = 0;

    const addClippedCell = (rawPolygon: [number, number][], prefix: string) => {
      const insetPoly = offsetPolygonInward(rawPolygon, insetDist);
      if (insetPoly.length < 3) return;
      const clipped = clipPolygonByConvexBoundary(insetPoly, clipBoundary);
      if (clipped.length < 3) return;
      const cellModel = buildClosedModel(clipped, m);
      if (cellModel) {
        cutoutsGroup.models![`${prefix}_${cellId++}`] = cellModel;
      }
    };

    if (variant === 'Honeycomb') {
      const R = S * 0.5;
      const colStep = Math.max(8, (1.5 * R) / density);
      const rowStep = Math.max(8, (Math.sqrt(3) * R) / density);
      const colsHalf = Math.ceil((W * 0.5) / colStep) + 2;
      const rowsHalf = Math.ceil((H * 0.5) / rowStep) + 2;

      for (let col = -colsHalf; col <= colsHalf; col++) {
        for (let row = -rowsHalf; row <= rowsHalf; row++) {
          const hx = cx + col * colStep;
          const hy = cy + row * rowStep + (Math.abs(col) % 2 === 1 ? rowStep * 0.5 : 0);
          const hexPts = buildRegularPolygon(hx, hy, R, 6, 0);
          addClippedCell(hexPts, 'hex');
        }
      }
    } else {
      const a = S * 0.36;
      const L = Math.max(10, (2 * a) / density);
      const rowStep = (Math.sqrt(3) * 0.5) * L;
      const colsHalf = Math.ceil((W * 0.5) / L) + 2;
      const rowsHalf = Math.ceil((H * 0.5) / rowStep) + 2;

      for (let row = -rowsHalf; row <= rowsHalf; row++) {
        for (let col = -colsHalf; col <= colsHalf; col++) {
          const hx = cx + (col + (row & 1 ? 0.5 : 0)) * L;
          const hy = cy + row * rowStep;

          const hexPts = buildRegularPolygon(hx, hy, a, 6, Math.PI / 6);
          addClippedCell(hexPts, 'khex');

          const v0 = hexPts[0];
          const v1 = hexPts[1];
          const hxRight = hx + L;
          const hyRight = hy;
          const hxUpRight = hx + 0.5 * L;
          const hyUpRight = hy + rowStep;

          const v3UpRight: [number, number] = [
            cleanCoord(hxUpRight + a * Math.cos((7 * Math.PI) / 6)),
            cleanCoord(hyUpRight + a * Math.sin((7 * Math.PI) / 6))
          ];
          const v5UpRight: [number, number] = [
            cleanCoord(hxUpRight + a * Math.cos((11 * Math.PI) / 6)),
            cleanCoord(hyUpRight + a * Math.sin((11 * Math.PI) / 6))
          ];
          const v2Right: [number, number] = [
            cleanCoord(hxRight + a * Math.cos((5 * Math.PI) / 6)),
            cleanCoord(hyRight + a * Math.sin((5 * Math.PI) / 6))
          ];

          const triUp: [number, number][] = [v1, v5UpRight, v3UpRight];
          addClippedCell(triUp, 'triU');

          const triDown: [number, number][] = [v0, v2Right, v5UpRight];
          addClippedCell(triDown, 'triD');
        }
      }
    }

    return {
      models: {
        outerFrame,
        latticeCutouts: cutoutsGroup
      }
    };
  }

  /**
   * 5. Multi-Fold Rosette & Girih Connected Negative-Space Lattice (10, 12, 16-fold).
   */
  static generateRosetteLattice(
    width: number,
    height: number,
    cellSize: number = 56,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    margin: number = 12,
    fold: 10 | 12 | 16 = 12,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 240);
    const H = Math.max(40, Number(height) || 320);
    const S = Math.max(22, Math.min(Number(cellSize) || 56, Math.min(W, H) * 0.9));
    const density = normalizePatternDensity(patternDensity);
    const web = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, S * 0.25));
    const safeMargin = Math.max(4, Math.min(Number(margin) || 12, Math.min(W, H) * 0.3));
    const insetDist = web * 0.5;

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);
    const cutoutsGroup: IModel = { models: {} };

    const cx = W * 0.5;
    const cy = H * 0.5;
    let cellId = 0;

    const addClippedCell = (rawPolygon: [number, number][], prefix: string) => {
      const insetPoly = offsetPolygonInward(rawPolygon, insetDist);
      if (insetPoly.length < 3) return;
      const clipped = clipPolygonByConvexBoundary(insetPoly, clipBoundary);
      if (clipped.length < 3) return;
      const cellModel = buildClosedModel(clipped, m);
      if (cellModel) {
        cutoutsGroup.models![`${prefix}_${cellId++}`] = cellModel;
      }
    };

    const R = S * 0.5;
    const colStep = Math.max(14, (fold === 12 ? Math.sqrt(3) * R : S) / density);
    const rowStep = Math.max(14, (fold === 12 ? 1.5 * R : S) / density);
    const colsHalf = Math.ceil((W * 0.5) / colStep) + 1;
    const rowsHalf = Math.ceil((H * 0.5) / rowStep) + 1;

    for (let row = -rowsHalf; row <= rowsHalf; row++) {
      for (let col = -colsHalf; col <= colsHalf; col++) {
        const rx = cx + col * colStep + (fold === 12 && Math.abs(row) % 2 === 1 ? colStep * 0.5 : 0);
        const ry = cy + row * rowStep;

        const rCore = R * 0.32;
        const rInner = R * 0.21;
        const rPetalMid = R * 0.64;
        const rPetalTip = R * 0.96;

        const corePts: [number, number][] = [];
        for (let i = 0; i < fold * 2; i++) {
          const a = (i * Math.PI) / fold;
          const rad = i % 2 === 0 ? rCore : rInner;
          corePts.push([cleanCoord(rx + rad * Math.cos(a)), cleanCoord(ry + rad * Math.sin(a))]);
        }
        addClippedCell(corePts, 'core');

        const stepA = (2 * Math.PI) / fold;
        const halfA = stepA * 0.5;

        for (let i = 0; i < fold; i++) {
          const a0 = i * stepA;
          const pIn: [number, number] = [cleanCoord(rx + rCore * Math.cos(a0)), cleanCoord(ry + rCore * Math.sin(a0))];
          const pRight: [number, number] = [
            cleanCoord(rx + rPetalMid * Math.cos(a0 - halfA * 0.55)),
            cleanCoord(ry + rPetalMid * Math.sin(a0 - halfA * 0.55))
          ];
          const pTip: [number, number] = [
            cleanCoord(rx + rPetalTip * Math.cos(a0)),
            cleanCoord(ry + rPetalTip * Math.sin(a0))
          ];
          const pLeft: [number, number] = [
            cleanCoord(rx + rPetalMid * Math.cos(a0 + halfA * 0.55)),
            cleanCoord(ry + rPetalMid * Math.sin(a0 + halfA * 0.55))
          ];
          addClippedCell([pIn, pRight, pTip, pLeft], 'petal');

          const aMid = a0 + halfA;
          const dIn: [number, number] = [
            cleanCoord(rx + rPetalMid * 0.92 * Math.cos(aMid)),
            cleanCoord(ry + rPetalMid * 0.92 * Math.sin(aMid))
          ];
          const dRight: [number, number] = [
            cleanCoord(rx + rPetalTip * 0.92 * Math.cos(aMid - halfA * 0.42)),
            cleanCoord(ry + rPetalTip * 0.92 * Math.sin(aMid - halfA * 0.42))
          ];
          const dOut: [number, number] = [
            cleanCoord(rx + R * 1.04 * Math.cos(aMid)),
            cleanCoord(ry + R * 1.04 * Math.sin(aMid))
          ];
          const dLeft: [number, number] = [
            cleanCoord(rx + rPetalTip * 0.92 * Math.cos(aMid + halfA * 0.42)),
            cleanCoord(ry + rPetalTip * 0.92 * Math.sin(aMid + halfA * 0.42))
          ];
          addClippedCell([dIn, dRight, dOut, dLeft], 'dart');
        }
      }
    }

    return {
      models: {
        outerFrame,
        latticeCutouts: cutoutsGroup
      }
    };
  }

  /**
   * 6. Interlocking Girih Tiles Lattice (`generateLatticePattern(width, height, webThickness)`).
   *    Builds a continuous, mathematically edge-sharing Islamic Girih tessellation
   *    (12-fold Girih Stars, Radial Kites, Inter-Tile Sormeh-dan Bowties spanning shared tile edges,
   *    and Triradiate Corner Stars at triple-tile junctions) where every negative-space cutout is
   *    offset inward by `webThickness / 2`, leaving a strictly constant solid wood bridge of
   *    width `webThickness` across the entire Mashrabiya panel.
   *
   * @param width            Panel width in mm
   * @param height           Panel height in mm
   * @param webThickness     Constant solid wood bridge thickness (mm) remaining between laser cutouts
   * @param cellSize         Pitch / diameter of each Girih tile unit in mm (default: 56)
   * @param margin           Safe solid outer frame margin in mm (default: 12)
   * @param frameShape       Outer frame contour ('Rectangle', 'LanternPanel', 'Mihrab', 'Circle', 'Octagon')
   * @param makerjsInstance  Optional makerjs reference
   */
  static generateLatticePattern(
    width: number,
    height: number,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    cellSize: number = 56,
    margin: number = 12,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 240);
    const H = Math.max(40, Number(height) || 320);
    const S = Math.max(22, Math.min(Number(cellSize) || 56, Math.min(W, H) * 0.85));
    const density = normalizePatternDensity(patternDensity);
    const stepS = Math.max(16, S / density);
    const effectiveScale = Math.min(S, stepS);
    const web = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, effectiveScale * 0.26));
    const safeMargin = Math.max(0, Math.min(Number(margin) ?? 12, Math.min(W, H) * 0.3));
    const insetDist = web * 0.5;

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);

    const cutoutsGroup: IModel = { layer: 'CUT', models: {} };
    const scoreGroup: IModel = { layer: 'SCORE', models: {} };

    const windowBorder = buildClosedModel(clipBoundary, m);
    if (windowBorder) {
      scoreGroup.models!.windowBorder = assignModelLayer(windowBorder, 'SCORE');
    }

    const cx = W * 0.5;
    const cy = H * 0.5;

    let cutId = 0;

    const addGirihCell = (rawPolygon: [number, number][], prefix: string) => {
      const insetPoly = offsetPolygonInward(rawPolygon, insetDist);
      if (insetPoly.length < 3) return;
      const clippedCut = clipPolygonByConvexBoundary(insetPoly, clipBoundary);
      if (clippedCut.length < 3) return;

      const closedCCW = ensureCCW(clippedCut);
      if (closedCCW.length < 3) return;

      const cutModel = buildClosedModel(closedCCW, m);
      if (cutModel) {
        cutoutsGroup.models![`${prefix}_cut_${cutId++}`] = assignModelLayer(cutModel, 'CUT');
      }
    };

    const halfUnit = Math.min(S * 0.5, stepS * 0.5);
    const halfStep = stepS * 0.5;
    const R_vertex = stepS / Math.sqrt(3);
    const colStep = stepS;
    const rowStep = stepS * (Math.sqrt(3) * 0.5);

    const colsHalf = Math.ceil((W * 0.5) / colStep) + 2;
    const rowsHalf = Math.ceil((H * 0.5) / rowStep) + 2;

    const rStarTip = halfUnit * 0.38;
    const rStarValley = halfUnit * 0.23;
    const rKiteShoulder = halfUnit * 0.66;
    const rKiteTip = halfUnit * 0.90;
    const rBowtieWaist = halfStep * 0.72;

    const polarPt = (ox: number, oy: number, rad: number, angleRad: number): [number, number] => [
      cleanCoord(ox + rad * Math.cos(angleRad)),
      cleanCoord(oy + rad * Math.sin(angleRad))
    ];

    for (let row = -rowsHalf; row <= rowsHalf; row++) {
      for (let col = -colsHalf; col <= colsHalf; col++) {
        const gx = cx + (col + (row & 1 ? 0.5 : 0)) * colStep;
        const gy = cy + row * rowStep;

        const starPts: [number, number][] = [];
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI) / 12;
          const rad = i % 2 === 0 ? rStarTip : rStarValley;
          starPts.push(polarPt(gx, gy, rad, a));
        }
        addGirihCell(starPts, `gstar_${row}_${col}`);

        const step12 = Math.PI / 6;
        const half12 = Math.PI / 12;

        for (let i = 0; i < 12; i++) {
          const a0 = i * step12;
          const kitePts: [number, number][] = [
            polarPt(gx, gy, rStarTip, a0),
            polarPt(gx, gy, rStarValley, a0 + half12),
            polarPt(gx, gy, rKiteShoulder, a0 + half12 * 0.62),
            polarPt(gx, gy, rKiteTip, a0),
            polarPt(gx, gy, rKiteShoulder, a0 - half12 * 0.62),
            polarPt(gx, gy, rStarValley, a0 - half12)
          ];
          addGirihCell(kitePts, `gkite_${row}_${col}_${i}`);
        }

        for (let d = 0; d < 3; d++) {
          const dirA = (d * Math.PI) / 3;
          const nx = gx + stepS * Math.cos(dirA);
          const ny = gy + stepS * Math.sin(dirA);
          const oppA = dirA + Math.PI;

          const vLeft = polarPt(gx, gy, R_vertex, dirA + Math.PI / 6);
          const vRight = polarPt(gx, gy, R_vertex, dirA - Math.PI / 6);
          const edgeMid: [number, number] = [cleanCoord((gx + nx) * 0.5), cleanCoord((gy + ny) * 0.5)];

          const bowtieLeft: [number, number][] = [
            edgeMid,
            polarPt(gx, gy, rKiteTip, dirA),
            polarPt(gx, gy, rKiteShoulder, dirA + half12 * 0.62),
            polarPt(gx, gy, rBowtieWaist, dirA + Math.PI / 6),
            vLeft,
            polarPt(nx, ny, rBowtieWaist, oppA - Math.PI / 6),
            polarPt(nx, ny, rKiteShoulder, oppA - half12 * 0.62),
            polarPt(nx, ny, rKiteTip, oppA)
          ];
          addGirihCell(bowtieLeft, `gbowL_${row}_${col}_${d}`);

          const bowtieRight: [number, number][] = [
            edgeMid,
            polarPt(nx, ny, rKiteTip, oppA),
            polarPt(nx, ny, rKiteShoulder, oppA + half12 * 0.62),
            polarPt(nx, ny, rBowtieWaist, oppA + Math.PI / 6),
            vRight,
            polarPt(gx, gy, rBowtieWaist, dirA - Math.PI / 6),
            polarPt(gx, gy, rKiteShoulder, dirA - half12 * 0.62),
            polarPt(gx, gy, rKiteTip, dirA)
          ];
          addGirihCell(bowtieRight, `gbowR_${row}_${col}_${d}`);
        }

        for (const vDeg of [30, 90]) {
          const vRad = (vDeg * Math.PI) / 180;
          const vx = gx + R_vertex * Math.cos(vRad);
          const vy = gy + R_vertex * Math.sin(vRad);
          const rTriOuter = Math.max(web * 1.4, R_vertex - rBowtieWaist);
          const rTriInner = rTriOuter * 0.48;

          const triStarPts: [number, number][] = [];
          for (let k = 0; k < 12; k++) {
            const ka = (k * Math.PI) / 6 + Math.PI / 6;
            const kr = k % 2 === 0 ? rTriOuter : rTriInner;
            triStarPts.push(polarPt(vx, vy, kr, ka));
          }
          addGirihCell(triStarPts, `gtri_${row}_${col}_${vDeg}`);
        }
      }
    }

    return {
      models: {
        outerFrame,
        girihLatticeCutouts: cutoutsGroup,
        girihStrapworkScore: scoreGroup
      }
    };
  }

  /**
   * 7. Central Star-Burst Tessellation (`generateStarBurstTiling(width, height, starCount, webThickness)`).
   */
  static generateStarBurstTiling(
    width: number,
    height: number,
    starCount: number = 16,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    margin: number = 12,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 240);
    const H = Math.max(40, Number(height) || 320);
    const density = normalizePatternDensity(patternDensity);
    const rawCount = Math.max(1, Math.round(Number(starCount) || 16));
    const N =
      rawCount >= 6 && rawCount <= 36
        ? rawCount % 2 === 0
          ? rawCount
          : rawCount + 1
        : rawCount < 6
          ? 12
          : 16;

    const minDim = Math.min(W, H);
    const web = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, minDim * 0.08));
    const safeMargin = Math.max(4, Math.min(Number(margin) || 12, minDim * 0.3));
    const insetDist = web * 0.5;

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);

    const cutoutsGroup: IModel = { layer: 'CUT', models: {} };
    const scoreGroup: IModel = { layer: 'SCORE', models: {} };

    const windowBorder = buildClosedModel(clipBoundary, m);
    if (windowBorder) {
      scoreGroup.models!.windowBorder = assignModelLayer(windowBorder, 'SCORE');
    }

    let cutId = 0;

    const addStarBurstCell = (rawPolygon: [number, number][], prefix: string) => {
      const insetPoly = offsetPolygonInward(rawPolygon, insetDist);
      if (insetPoly.length < 3) return;
      const clippedCut = clipPolygonByConvexBoundary(insetPoly, clipBoundary);
      if (clippedCut.length < 3) return;

      const cutModel = buildClosedModel(clippedCut, m);
      if (cutModel) {
        cutoutsGroup.models![`${prefix}_cut_${cutId++}`] = assignModelLayer(cutModel, 'CUT');
      }
    };

    const polarPt = (ox: number, oy: number, rad: number, angleRad: number): [number, number] => [
      cleanCoord(ox + rad * Math.cos(angleRad)),
      cleanCoord(oy + rad * Math.sin(angleRad))
    ];

    const buildBurstAtCenter = (bx: number, by: number, maxRadius: number, hubTag: string) => {
      const dTheta = (2 * Math.PI) / N;
      const halfTheta = dTheta * 0.5;

      const R0 = Math.max(web * 2.6, Math.min(minDim * 0.11, maxRadius * 0.16));
      const r0Valley = R0 * 0.62;

      const corePts: [number, number][] = [];
      for (let i = 0; i < N * 2; i++) {
        const a = i * halfTheta;
        const rad = i % 2 === 0 ? R0 : r0Valley;
        corePts.push(polarPt(bx, by, rad, a));
      }
      addStarBurstCell(corePts, `${hubTag}_core`);

      const R1 = R0 * (1 + 0.68 / Math.sqrt(density));
      for (let i = 0; i < N; i++) {
        const aMid = i * dTheta + halfTheta;
        const innerPetal: [number, number][] = [
          polarPt(bx, by, r0Valley, aMid),
          polarPt(bx, by, R0, aMid - halfTheta),
          polarPt(bx, by, R1, aMid),
          polarPt(bx, by, R0, aMid + halfTheta)
        ];
        addStarBurstCell(innerPetal, `${hubTag}_inpetal_${i}`);
      }

      const radii: number[] = [R0, R1];
      let currR = R1;
      const growthFactor = 1 + (Math.sin(halfTheta) * 1.45) / density;
      while (currR < maxRadius * 1.18 && radii.length < 26) {
        const stepR = Math.max(web * 2.4, currR * (growthFactor - 1));
        currR += stepR;
        radii.push(currR);
      }

      for (let mRing = 1; mRing < radii.length - 1; mRing++) {
        const rIn = radii[mRing - 1];
        const rMid = radii[mRing];
        const rOut = radii[mRing + 1];
        const phase = mRing % 2 === 1 ? 0 : halfTheta;

        for (let i = 0; i < N; i++) {
          const a0 = i * dTheta + phase;
          const burstCell: [number, number][] = [
            polarPt(bx, by, rIn, a0),
            polarPt(bx, by, rMid, a0 - halfTheta),
            polarPt(bx, by, rOut, a0),
            polarPt(bx, by, rMid, a0 + halfTheta)
          ];
          addStarBurstCell(burstCell, `${hubTag}_ring_${mRing}_${i}`);
        }
      }
    };

    const hubCols = rawCount >= 2 && rawCount <= 5 ? rawCount : density >= 1.65 ? Math.round(density) : 1;
    if (hubCols >= 2) {
      const innerW = W - 2 * safeMargin;
      const innerH = H - 2 * safeMargin;
      const pitch = innerW / hubCols;
      const rows = Math.max(1, Math.round(innerH / pitch));
      const stepX = innerW / hubCols;
      const stepY = innerH / rows;
      const hubRadius = Math.hypot(stepX, stepY) * 0.52;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < hubCols; c++) {
          const hx = safeMargin + (c + 0.5) * stepX;
          const hy = safeMargin + (r + 0.5) * stepY;
          buildBurstAtCenter(hx, hy, hubRadius, `sb_${r}_${c}`);
        }
      }
    } else {
      const maxCornerDist = Math.hypot(W * 0.5, H * 0.5);
      buildBurstAtCenter(W * 0.5, H * 0.5, maxCornerDist, 'sb_main');
    }

    return {
      models: {
        outerFrame,
        starBurstCutouts: cutoutsGroup,
        starBurstStrapworkScore: scoreGroup
      }
    };
  }

  /**
   * 8. Interlaced Islamic Knotwork Tessellation (`generateKnotworkTiling(width, height, webThickness)`).
   */
  static generateKnotworkTiling(
    width: number,
    height: number,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    cellSize: number = 52,
    margin: number = 12,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 240);
    const H = Math.max(40, Number(height) || 320);
    const P = Math.max(20, Math.min(Number(cellSize) || 52, Math.min(W, H) * 0.85));
    const density = normalizePatternDensity(patternDensity);
    const stepP = Math.max(14, P / density);
    const web = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, P * 0.25));
    const safeMargin = Math.max(4, Math.min(Number(margin) || 12, Math.min(W, H) * 0.3));
    const insetDist = web * 0.5;

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);

    const cutoutsGroup: IModel = { layer: 'CUT', models: {} };
    const scoreGroup: IModel = { layer: 'SCORE', models: {} };

    const windowBorder = buildClosedModel(clipBoundary, m);
    if (windowBorder) {
      scoreGroup.models!.windowBorder = assignModelLayer(windowBorder, 'SCORE');
    }

    const cx = W * 0.5;
    const cy = H * 0.5;
    const halfP = P * 0.5;

    const colsHalf = Math.ceil((W * 0.5) / stepP) + 1;
    const rowsHalf = Math.ceil((H * 0.5) / stepP) + 1;

    let cutId = 0;

    const addKnotCell = (rawPolygon: [number, number][], prefix: string) => {
      const insetPoly = offsetPolygonInward(rawPolygon, insetDist);
      if (insetPoly.length < 3) return;
      const clippedCut = clipPolygonByConvexBoundary(insetPoly, clipBoundary);
      if (clippedCut.length < 3) return;

      const cutModel = buildClosedModel(clippedCut, m);
      if (cutModel) {
        cutoutsGroup.models![`${prefix}_cut_${cutId++}`] = assignModelLayer(cutModel, 'CUT');
      }
    };

    const a1 = halfP * 0.14;
    const a2 = halfP * 0.34;
    const a3 = halfP * 0.68;
    const a4 = halfP * 0.86;
    const h = halfP;

    const rotPt = (ux: number, uy: number, lx: number, ly: number, rotIdx: number): [number, number] => {
      let rx = lx;
      let ry = ly;
      if (rotIdx === 1) {
        rx = -ly;
        ry = lx;
      } else if (rotIdx === 2) {
        rx = -lx;
        ry = -ly;
      } else if (rotIdx === 3) {
        rx = ly;
        ry = -lx;
      }
      return [cleanCoord(ux + rx), cleanCoord(uy + ry)];
    };

    for (let r = -rowsHalf; r <= rowsHalf; r++) {
      for (let c = -colsHalf; c <= colsHalf; c++) {
        const ux = cx + c * stepP;
        const uy = cy + r * stepP;

        const eyePts: [number, number][] = [
          [cleanCoord(ux + a2), cleanCoord(uy + a1)],
          [cleanCoord(ux + a1), cleanCoord(uy + a2)],
          [cleanCoord(ux - a1), cleanCoord(uy + a2)],
          [cleanCoord(ux - a2), cleanCoord(uy + a1)],
          [cleanCoord(ux - a2), cleanCoord(uy - a1)],
          [cleanCoord(ux - a1), cleanCoord(uy - a2)],
          [cleanCoord(ux + a1), cleanCoord(uy - a2)],
          [cleanCoord(ux + a2), cleanCoord(uy - a1)]
        ];
        addKnotCell(eyePts, `knot_eye_${r}_${c}`);

        for (let k = 0; k < 4; k++) {
          const loopPts: [number, number][] = [
            rotPt(ux, uy, a2, -a1, k),
            rotPt(ux, uy, a3, -a2, k),
            rotPt(ux, uy, h, -a1, k),
            rotPt(ux, uy, h, a1, k),
            rotPt(ux, uy, a3, a2, k),
            rotPt(ux, uy, a2, a1, k)
          ];
          addKnotCell(loopPts, `knot_loop_${r}_${c}_${k}`);
        }

        for (let k = 0; k < 4; k++) {
          const cordPts: [number, number][] = [
            rotPt(ux, uy, a1, a2, k),
            rotPt(ux, uy, a2, a1, k),
            rotPt(ux, uy, a3, a2, k),
            rotPt(ux, uy, a4, a3, k),
            rotPt(ux, uy, a3, a4, k),
            rotPt(ux, uy, a2, a3, k)
          ];
          addKnotCell(cordPts, `knot_cord_${r}_${c}_${k}`);
        }

        for (let k = 0; k < 4; k++) {
          const pocketRight: [number, number][] = [
            rotPt(ux, uy, a3, a2, k),
            rotPt(ux, uy, h, a1, k),
            rotPt(ux, uy, h, a4, k),
            rotPt(ux, uy, a4, a3, k)
          ];
          addKnotCell(pocketRight, `knot_pockR_${r}_${c}_${k}`);

          const pocketTop: [number, number][] = [
            rotPt(ux, uy, a2, a3, k),
            rotPt(ux, uy, a3, a4, k),
            rotPt(ux, uy, a4, h, k),
            rotPt(ux, uy, a1, h, k)
          ];
          addKnotCell(pocketTop, `knot_pockT_${r}_${c}_${k}`);
        }
      }
    }

    const cGap = h - a4;
    for (let r = -rowsHalf; r < rowsHalf; r++) {
      for (let c = -colsHalf; c < colsHalf; c++) {
        const ix = cx + (c + 0.5) * stepP;
        const iy = cy + (r + 0.5) * stepP;
        const crossDiamond: [number, number][] = [
          [cleanCoord(ix + cGap * 1.45), cleanCoord(iy)],
          [cleanCoord(ix), cleanCoord(iy + cGap * 1.45)],
          [cleanCoord(ix - cGap * 1.45), cleanCoord(iy)],
          [cleanCoord(ix), cleanCoord(iy - cGap * 1.45)]
        ];
        addKnotCell(crossDiamond, `knot_cross_${r}_${c}`);
      }
    }

    return {
      models: {
        outerFrame,
        knotworkCutouts: cutoutsGroup,
        knotworkWeaveScore: scoreGroup
      }
    };
  }

  /**
   * 8b. Alhambra / Nasrid "Breath of the Compassionate" (Nafas ar-Rahman) Tessellation
   *     (`generateBreathOfCompassionateTiling`).
   */
  static generateBreathOfCompassionateTiling(
    width: number,
    height: number,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    cellSize: number = 56,
    margin: number = 12,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 240);
    const H = Math.max(40, Number(height) || 320);
    const minDim = Math.min(W, H);
    const density = normalizePatternDensity(patternDensity);
    const baseCell = Math.max(20, Math.min(Number(cellSize) || 56, minDim * 0.85));
    const stepP = Math.max(16, baseCell / density);
    const web = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, stepP * 0.16));
    const safeMargin = Math.max(4, Math.min(Number(margin) || 12, minDim * 0.3));
    const insetDist = web * 0.5;

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);

    const cutoutsGroup: IModel = { layer: 'CUT', models: {} };
    const scoreGroup: IModel = { layer: 'SCORE', models: {} };

    const windowBorder = buildClosedModel(clipBoundary, m);
    if (windowBorder) {
      scoreGroup.models!.windowBorder = assignModelLayer(windowBorder, 'SCORE');
    }

    const cx = W * 0.5;
    const cy = H * 0.5;
    const colsHalf = Math.ceil((W * 0.5) / stepP) + 1;
    const rowsHalf = Math.ceil((H * 0.5) / stepP) + 1;

    let cutId = 0;
    let scoreId = 0;

    for (let r = -rowsHalf; r <= rowsHalf; r++) {
      for (let c = -colsHalf; c <= colsHalf; c++) {
        const ux = cx + c * stepP;
        const uy = cy + r * stepP;
        const { cutFaces, scoreRings } = buildBreathOfCompassionateUnitFaces(ux, uy, stepP);

        for (const face of cutFaces) {
          const insetPoly = offsetPolygonInward(face.points, insetDist);
          if (insetPoly.length < 3) continue;
          const clippedCut = clipPolygonByConvexBoundary(insetPoly, clipBoundary);
          if (clippedCut.length < 3) continue;
          const cutModel = buildClosedModel(clippedCut, m);
          if (cutModel) {
            cutoutsGroup.models![`boc_${face.part}_${cutId++}`] = assignModelLayer(cutModel, 'CUT');
          }
        }

        for (const ring of scoreRings) {
          const clippedScore = clipPolygonByConvexBoundary(ring, clipBoundary);
          if (clippedScore.length < 3) continue;
          const scoreModel = buildClosedModel(clippedScore, m);
          if (scoreModel) {
            scoreGroup.models![`boc_strap_${scoreId++}`] = assignModelLayer(scoreModel, 'SCORE');
          }
        }
      }
    }

    return {
      models: {
        outerFrame,
        breathCutouts: cutoutsGroup,
        breathStrapworkScore: scoreGroup
      }
    };
  }

  /**
   * 9. Quasi-Crystalline Penrose-Girih Recursive Interlocking Tessellation
   *    (`generateIslamicTessellation(width, height, webThickness)`).
   */
  static generateIslamicTessellation(
    width: number,
    height: number,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    subdivisions: number = 4,
    margin: number = 12,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 240);
    const H = Math.max(40, Number(height) || 320);
    const minDim = Math.min(W, H);
    const density = normalizePatternDensity(patternDensity);
    const web = Math.max(0, Math.min(Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0, minDim * 0.08));
    const safeMargin = Math.max(4, Math.min(Number(margin) || 12, minDim * 0.3));
    const insetDist = web * 0.5;

    const rawSub = Number(subdivisions) || 4;
    const baseDepth =
      rawSub >= 2 && rawSub <= 5
        ? Math.round(rawSub)
        : rawSub > 68
          ? 3
          : 4;
    const depthOffset = density >= 1.55 ? 1 : density <= 0.65 ? -1 : 0;
    const depth = Math.max(2, Math.min(5, baseDepth + depthOffset));

    const clipBoundary = buildInnerClipBoundaryPoints(W, H, safeMargin, frameShape);
    const outerFrame = buildOuterFrameContour(W, H, frameShape, m);

    const cutoutsGroup: IModel = { layer: 'CUT', models: {} };
    const scoreGroup: IModel = { layer: 'SCORE', models: {} };

    const windowBorder = buildClosedModel(clipBoundary, m);
    if (windowBorder) {
      scoreGroup.models!.windowBorder = assignModelLayer(windowBorder, 'SCORE');
    }

    const cx = W * 0.5;
    const cy = H * 0.5;
    const PHI = (1 + Math.sqrt(5)) * 0.5;
    const INV_PHI = 1 / PHI;

    interface RobinsonTri {
      type: 0 | 1;
      A: [number, number];
      B: [number, number];
      C: [number, number];
    }

    const lerpPt = (p1: [number, number], p2: [number, number], t: number): [number, number] => [
      p1[0] + (p2[0] - p1[0]) * t,
      p1[1] + (p2[1] - p1[1]) * t
    ];

    const densityScale = Math.pow(PHI, depthOffset) / density;
    const initRadius = Math.hypot(W, H) * 0.68 * Math.max(0.65, Math.min(1.55, densityScale));
    let triangles: RobinsonTri[] = [];
    for (let i = 0; i < 10; i++) {
      const a1 = ((2 * i - 1) * Math.PI) / 10;
      const a2 = ((2 * i + 1) * Math.PI) / 10;
      let B: [number, number] = [cx + initRadius * Math.cos(a1), cy + initRadius * Math.sin(a1)];
      let C: [number, number] = [cx + initRadius * Math.cos(a2), cy + initRadius * Math.sin(a2)];
      if (i % 2 === 1) {
        const tmp = B;
        B = C;
        C = tmp;
      }
      triangles.push({
        type: 0,
        A: [cx, cy],
        B,
        C
      });
    }

    for (let step = 0; step < depth; step++) {
      const nextTris: RobinsonTri[] = [];
      for (const tri of triangles) {
        const { type, A, B, C } = tri;
        if (type === 0) {
          const P = lerpPt(A, B, INV_PHI);
          nextTris.push({ type: 0, A: C, B: P, C: B });
          nextTris.push({ type: 1, A: P, B: C, C: A });
        } else {
          const Q = lerpPt(B, A, INV_PHI);
          const R = lerpPt(B, C, INV_PHI);
          nextTris.push({ type: 1, A: R, B: C, C: A });
          nextTris.push({ type: 0, A: Q, B: R, C: B });
          nextTris.push({ type: 1, A: R, B: Q, C: A });
        }
      }
      triangles = nextTris;
    }

    const edgeKey = (p1: [number, number], p2: [number, number]): string => {
      const k1 = `${Math.round(p1[0] * 100)},${Math.round(p1[1] * 100)}`;
      const k2 = `${Math.round(p2[0] * 100)},${Math.round(p2[1] * 100)}`;
      return k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
    };

    const baseEdgeMap = new Map<string, RobinsonTri[]>();
    for (const tri of triangles) {
      const key = edgeKey(tri.B, tri.C);
      const list = baseEdgeMap.get(key);
      if (list) {
        list.push(tri);
      } else {
        baseEdgeMap.set(key, [tri]);
      }
    }

    let cutId = 0;

    const addClosedPenroseGirihCell = (rawPolygon: [number, number][], prefix: string) => {
      const insetPoly = offsetPolygonInward(rawPolygon, insetDist);
      if (insetPoly.length < 3) return;
      const clippedCut = clipPolygonByConvexBoundary(insetPoly, clipBoundary);
      if (clippedCut.length < 3) return;

      const closedCCW = ensureCCW(clippedCut);
      if (closedCCW.length < 3) return;

      const cutModel = buildClosedModel(closedCCW, m);
      if (cutModel) {
        cutoutsGroup.models![`${prefix}_cut_${cutId++}`] = assignModelLayer(cutModel, 'CUT');
      }
    };

    baseEdgeMap.forEach((group, _key) => {
      if (group.length === 2 && group[0].type === group[1].type) {
        const t1 = group[0];
        const t2 = group[1];
        const rhombPts: [number, number][] = [
          [cleanCoord(t1.A[0]), cleanCoord(t1.A[1])],
          [cleanCoord(t1.B[0]), cleanCoord(t1.B[1])],
          [cleanCoord(t2.A[0]), cleanCoord(t2.A[1])],
          [cleanCoord(t1.C[0]), cleanCoord(t1.C[1])]
        ];
        addClosedPenroseGirihCell(rhombPts, t1.type === 0 ? 'pg_thick_rhomb' : 'pg_thin_rhomb');
      } else {
        for (const t of group) {
          const triPts: [number, number][] = [
            [cleanCoord(t.A[0]), cleanCoord(t.A[1])],
            [cleanCoord(t.B[0]), cleanCoord(t.B[1])],
            [cleanCoord(t.C[0]), cleanCoord(t.C[1])]
          ];
          addClosedPenroseGirihCell(triPts, 'pg_tri');
        }
      }
    });

    return {
      models: {
        outerFrame,
        penroseGirihCutouts: cutoutsGroup,
        penroseGirihStrapworkScore: scoreGroup
      }
    };
  }

  static drawIslamicStar(
    radius: number,
    points: number = 8,
    innerRadiusRatio: number = 0.42,
    makerjsInstance: typeof makerjs = makerjs
  ): IModel {
    const rOuter = Math.max(4, Number(radius) || 30);
    const n = Math.max(4, Math.round(Number(points) || 8));
    const ratio = Math.max(0.15, Math.min(0.88, Number(innerRadiusRatio) || 0.42));
    const rInner = rOuter * ratio;

    const pts: [number, number][] = [];
    for (let i = 0; i < n * 2; i++) {
      const a = (i * Math.PI) / n;
      const r = i % 2 === 0 ? rOuter : rInner;
      pts.push([cleanCoord(r * Math.cos(a)), cleanCoord(r * Math.sin(a))]);
    }
    return buildClosedModel(pts, makerjsInstance) || new makerjsInstance.models.ConnectTheDots(true, pts);
  }

  static drawComplexRosette(
    radius: number,
    points: number = 12,
    makerjsInstance: typeof makerjs = makerjs,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS
  ): IModel {
    const m = makerjsInstance;
    const R = Math.max(12, Number(radius) || 50);
    const N = Math.max(6, Math.round(Number(points) || 12));
    const insetDist = Math.max(0, (Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0) * 0.5);

    const models: { [id: string]: IModel } = {};
    const rCore = R * 0.30;
    const rInner = R * 0.19;
    const rPetalMid = R * 0.62;
    const rPetalTip = R * 0.94;

    const corePts: [number, number][] = [];
    for (let i = 0; i < N * 2; i++) {
      const a = (i * Math.PI) / N;
      const rad = i % 2 === 0 ? rCore : rInner;
      corePts.push([cleanCoord(rad * Math.cos(a)), cleanCoord(rad * Math.sin(a))]);
    }
    const coreInset = offsetPolygonInward(corePts, insetDist);
    const coreModel = buildClosedModel(coreInset.length >= 3 ? coreInset : corePts, m);
    if (coreModel) models.coreStar = coreModel;

    const stepA = (2 * Math.PI) / N;
    const halfA = stepA * 0.5;

    for (let i = 0; i < N; i++) {
      const a0 = i * stepA;
      const petalRaw: [number, number][] = [
        [cleanCoord(rCore * Math.cos(a0)), cleanCoord(rCore * Math.sin(a0))],
        [cleanCoord(rPetalMid * Math.cos(a0 - halfA * 0.55)), cleanCoord(rPetalMid * Math.sin(a0 - halfA * 0.55))],
        [cleanCoord(rPetalTip * Math.cos(a0)), cleanCoord(rPetalTip * Math.sin(a0))],
        [cleanCoord(rPetalMid * Math.cos(a0 + halfA * 0.55)), cleanCoord(rPetalMid * Math.sin(a0 + halfA * 0.55))]
      ];
      const petalInset = offsetPolygonInward(petalRaw, insetDist);
      const petalModel = buildClosedModel(petalInset, m);
      if (petalModel) models[`petal_${i}`] = petalModel;

      const aMid = a0 + halfA;
      const dartRaw: [number, number][] = [
        [cleanCoord(rPetalMid * 0.92 * Math.cos(aMid)), cleanCoord(rPetalMid * 0.92 * Math.sin(aMid))],
        [cleanCoord(rPetalTip * 0.94 * Math.cos(aMid - halfA * 0.44)), cleanCoord(rPetalTip * 0.94 * Math.sin(aMid - halfA * 0.44))],
        [cleanCoord(R * 0.98 * Math.cos(aMid)), cleanCoord(R * 0.98 * Math.sin(aMid))],
        [cleanCoord(rPetalTip * 0.94 * Math.cos(aMid + halfA * 0.44)), cleanCoord(rPetalTip * 0.94 * Math.sin(aMid + halfA * 0.44))]
      ];
      const dartInset = offsetPolygonInward(dartRaw, insetDist);
      const dartModel = buildClosedModel(dartInset, m);
      if (dartModel) models[`dart_${i}`] = dartModel;
    }

    return { models };
  }

  static generateSeamlessGrid(
    width: number,
    height: number,
    patternType: string = 'FourPatternsShowcase',
    size: number = 48,
    spacing: number = MIN_UNIFIED_WEB_THICKNESS,
    margin: number = 12,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    unitWebThickness?: FloralKhatamUnitWebInput,
    patternDensity: number = 1.0
  ): IModel {
    const resolved = resolvePatternType(patternType);
    const density = normalizePatternDensity(patternDensity);

    switch (resolved) {
      case 'FourPatternsShowcase':
      case 'PatternA':
      case 'PatternB':
      case 'PatternC':
      case 'PatternD':
        return this.generateArchitecturalRosettePanel(
          width,
          height,
          resolved,
          spacing,
          margin,
          frameShape,
          makerjsInstance,
          density,
          size
        );

      case 'FloralKhatam':
        return this.generateFloralKhatamGrid(
          width,
          height,
          size,
          spacing,
          unitWebThickness !== undefined ? unitWebThickness : spacing,
          margin,
          frameShape,
          makerjsInstance,
          density
        );

      case 'IslamicTessellation': {
        const subDepth = size >= 75 ? 3 : 4;
        const sizeScaledDensity = Math.max(0.35, Math.min(3.5, density * (56 / Math.max(20, size))));
        return this.generateIslamicTessellation(
          width,
          height,
          spacing,
          subDepth,
          margin,
          frameShape,
          makerjsInstance,
          sizeScaledDensity
        );
      }

      case 'KnotworkTiling':
        return this.generateKnotworkTiling(
          width,
          height,
          spacing,
          size,
          margin,
          frameShape,
          makerjsInstance,
          density
        );

      case 'BreathOfCompassionate':
        return this.generateBreathOfCompassionateTiling(
          width,
          height,
          spacing,
          size,
          margin,
          frameShape,
          makerjsInstance,
          density
        );

      case 'StarBurstTiling': {
        const starRays = Math.max(8, Math.min(32, Math.round(size / 4) * 2));
        return this.generateStarBurstTiling(
          width,
          height,
          starRays,
          spacing,
          margin,
          frameShape,
          makerjsInstance,
          density
        );
      }

      case 'GirihTile':
      case 'InterlacedJaliLattice':
        return this.generateLatticePattern(
          width,
          height,
          spacing,
          size,
          margin,
          frameShape,
          makerjsInstance,
          density
        );

      case 'EightPointStar':
      case 'MoorishCross':
        return this.generateMashrabiya(
          width,
          height,
          size,
          spacing,
          margin,
          frameShape,
          makerjsInstance,
          density
        );

      case 'HexagonalHoneycomb':
        return this.generateHexagonalJali(
          width,
          height,
          size,
          spacing,
          margin,
          'Honeycomb',
          frameShape,
          makerjsInstance,
          density
        );

      case 'SixPointGeometricStar':
        return this.generateHexagonalJali(
          width,
          height,
          size,
          spacing,
          margin,
          'KagomeStar',
          frameShape,
          makerjsInstance,
          density
        );

      case 'TenPointMamlukStar':
        return this.generateRosetteLattice(
          width,
          height,
          size,
          spacing,
          margin,
          10,
          frameShape,
          makerjsInstance,
          density
        );

      case 'SixteenPointShamsa':
        return this.generateRosetteLattice(
          width,
          height,
          size,
          spacing,
          margin,
          16,
          frameShape,
          makerjsInstance,
          density
        );

      case 'TwelvePointRosette':
      default:
        return this.generateRosetteLattice(
          width,
          height,
          size,
          spacing,
          margin,
          12,
          frameShape,
          makerjsInstance,
          density
        );
    }
  }

  static applyJaliToPanel(
    panelModel: IModel,
    patternOrType: IModel | string = 'GirihTile',
    width: number = 220,
    height: number = 220,
    padding: number = 10,
    materialThickness: number = 3,
    webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
    cellSize: number = 52,
    frameShape: string = 'Rectangle',
    makerjsInstance: typeof makerjs = makerjs,
    patternDensity: number = 1.0
  ): IModel {
    const m = makerjsInstance;
    const W = Math.max(40, Number(width) || 220);
    const H = Math.max(40, Number(height) || 220);
    const matThick = Math.max(0, Number(materialThickness) || 3);
    const rawPad = Math.max(2, Number(padding) || 10);
    const web = Math.max(0, Number(webThickness ?? MIN_UNIFIED_WEB_THICKNESS) || 0);
    const density = normalizePatternDensity(patternDensity);

    const maxAllowedBuffer = Math.min(W, H) * 0.38;
    const effectiveSafetyBuffer = Math.min(maxAllowedBuffer, matThick + rawPad);

    const safeClipBoundary = buildInnerClipBoundaryPoints(W, H, effectiveSafetyBuffer, frameShape);

    const resultPanel: IModel = m.model.clone(panelModel || { models: {} });
    if (!resultPanel.models) {
      resultPanel.models = {};
    }

    let sourceJaliModel: IModel;
    if (typeof patternOrType === 'string') {
      sourceJaliModel = this.generateSeamlessGrid(
        W,
        H,
        patternOrType,
        cellSize,
        web,
        effectiveSafetyBuffer,
        frameShape,
        m,
        undefined,
        density
      );
    } else {
      sourceJaliModel = patternOrType;
    }

    // Recursively collect all closed polygons from sourceJaliModel (excluding any outer panel frame)
    const rawPolys: { layer: 'CUT' | 'SCORE'; points: [number, number][] }[] = [];
    const extractPolygons = (
      node: IModel,
      inheritedLayer: 'CUT' | 'SCORE' = 'CUT',
      offset: [number, number] = [0, 0],
      modelKey: string = ''
    ) => {
      if (!node) return;
      if (modelKey === 'outerFrame' || modelKey === 'outerPanelFrame' || modelKey === 'outerContour') {
        return;
      }
      const ox = offset[0] + (node.origin ? node.origin[0] : 0);
      const oy = offset[1] + (node.origin ? node.origin[1] : 0);
      const currLayer: 'CUT' | 'SCORE' =
        node.layer && String(node.layer).toUpperCase().includes('SCORE') ? 'SCORE' : inheritedLayer;

      if (node.__closedPoints && node.__closedPoints.length >= 3) {
        rawPolys.push({
          layer: currLayer,
          points: node.__closedPoints.map(([x, y]) => [cleanCoord(x + ox), cleanCoord(y + oy)])
        });
      } else if (node.paths) {
        // Reconstruct closed chain from line segments if __closedPoints wasn't cached
        const pts: [number, number][] = [];
        for (const pk of Object.keys(node.paths)) {
          const p = node.paths[pk];
          if (p.type === 'line' && p.origin) {
            pts.push([cleanCoord(p.origin[0] + ox), cleanCoord(p.origin[1] + oy)]);
          }
        }
        if (pts.length >= 3) {
          rawPolys.push({ layer: currLayer, points: pts });
        }
      }

      if (node.models) {
        for (const k of Object.keys(node.models)) {
          extractPolygons(node.models[k], currLayer, [ox, oy], k);
        }
      }
    };

    extractPolygons(sourceJaliModel, 'CUT', [0, 0], 'root');

    const jaliCutGroup: IModel = { layer: 'CUT', models: {} };
    const jaliScoreGroup: IModel = { layer: 'SCORE', models: {} };

    // Add safety-buffer window border on SCORE layer
    const safeBorderModel = buildClosedModel(safeClipBoundary, m);
    if (safeBorderModel) {
      jaliScoreGroup.models!.safetyBufferBorder = assignModelLayer(safeBorderModel, 'SCORE');
    }

    let cutIdx = 0;
    let scoreIdx = 0;

    for (const item of rawPolys) {
      const clipped = clipPolygonByConvexBoundary(item.points, safeClipBoundary);
      if (clipped.length < 3) continue;
      // Filter out tiny sliver piercings near the safety boundary so structural integrity stays 100% intact
      if (Math.abs(signedPolygonArea(clipped)) < 1.2) continue;

      const closedCCW = ensureCCW(clipped);
      const polyModel = buildClosedModel(closedCCW, m);
      if (!polyModel) continue;

      if (item.layer === 'SCORE') {
        jaliScoreGroup.models![`jali_safe_score_${scoreIdx++}`] = assignModelLayer(polyModel, 'SCORE');
      } else {
        jaliCutGroup.models![`jali_safe_cut_${cutIdx++}`] = assignModelLayer(polyModel, 'CUT');
      }
    }

    resultPanel.models.jaliSafeCutouts = jaliCutGroup;
    resultPanel.models.jaliSafeScore = jaliScoreGroup;

    return resultPanel;
  }

  static generatePatternGrid(
    width: number,
    height: number,
    _patternModel: IModel,
    spacing: number = MIN_UNIFIED_WEB_THICKNESS,
    margin: number = 12,
    makerjsInstance: typeof makerjs = makerjs
  ): IModel {
    return this.generateMashrabiya(width, height, 48, spacing, margin, 'Rectangle', makerjsInstance);
  }

  static generateRosetteMedallionOutput(
    params: Record<string, any> = {},
    makerjsInstance: typeof makerjs = makerjs
  ): EngineOutput {
    const m = makerjsInstance;
    const diameter = Math.max(60, Number(params.diameter) || 220);
    const points = Math.max(6, Number(params.points) || 12);
    const webThickness = Math.max(0, Number(params.spacing ?? MIN_UNIFIED_WEB_THICKNESS) || 0);
    const margin = Math.max(5, Number(params.margin) || 12);
    const frameShape = String(params.frameShape || 'Circle');
    const addHole = String(params.addHole || 'نعم') === 'نعم';

    const outerRadius = diameter * 0.5;
    const innerRadius = Math.max(16, outerRadius - margin);

    const rosette = this.drawComplexRosette(innerRadius, points, m, webThickness);
    m.model.moveRelative(rosette, [outerRadius, outerRadius]);

    const outerFrame = buildOuterFrameContour(diameter, diameter, frameShape, m);
    const models: { [id: string]: IModel } = {
      outerFrame,
      rosetteCutouts: rosette
    };

    if (addHole) {
      const holeY = diameter - margin * 0.5;
      const holePts = buildRegularPolygon(outerRadius, holeY, Math.max(2, Math.min(4, margin * 0.25)), 24, 0);
      const holeModel = buildClosedModel(holePts, m);
      if (holeModel) {
        models.hangingRing = holeModel;
      }
    }

    return modelToEngineOutput({ models }, diameter, diameter);
  }

  static generatePanelOutput(
    paramsOrToolId: Record<string, any> | string,
    maybeParams?: Record<string, any>,
    makerjsInstance: typeof makerjs = makerjs
  ): EngineOutput {
    const m = makerjsInstance;
    const isToolIdFirst = typeof paramsOrToolId === 'string';
    const toolId = isToolIdFirst ? paramsOrToolId : 'IslamicPatterns';
    const params: Record<string, any> = (isToolIdFirst ? maybeParams : paramsOrToolId) || {};

    if (toolId === 'IslamicRosetteMedallion') {
      return this.generateRosetteMedallionOutput(params, m);
    }

    const width = Math.max(60, Number(params.width) || 220);
    const height = Math.max(60, Number(params.height) || 220);
    const size = Math.max(20, Number(params.size || params.starSize) || 56);
    const webThickness = Math.max(0, Number(params.spacing ?? params.gap ?? MIN_UNIFIED_WEB_THICKNESS) || 0);
    const unitWebThickness =
      params.unitWebThickness !== undefined && params.unitWebThickness !== ''
        ? Math.max(0, Number(params.unitWebThickness) || 0)
        : webThickness;
    const patternDensity = normalizePatternDensity(
      params.patternDensity ?? params.density ?? 1.0
    );
    const baseMargin = Math.max(4, Number(params.margin) || 12);
    const safetyPadding = Math.max(0, Number(params.padding ?? params.safetyBuffer ?? 0));
    const effectiveMargin = Math.min(Math.min(width, height) * 0.35, baseMargin + safetyPadding);
    const patternType = String(params.patternType || 'FloralKhatam');
    const frameShape =
      toolId === 'IslamicArchMihrab'
        ? 'Mihrab'
        : String(params.frameShape || 'Lantern Panel with Tabs');

    const effectiveSpacing =
      patternType === 'FloralKhatam' || params.unitWebThickness === undefined || params.unitWebThickness === ''
        ? webThickness
        : Number(((webThickness + unitWebThickness) * 0.5).toFixed(3));

    const model = this.generateSeamlessGrid(
      width,
      height,
      patternType,
      size,
      effectiveSpacing,
      effectiveMargin,
      frameShape,
      m,
      unitWebThickness,
      patternDensity
    );

    return modelToEngineOutput(model, width, height);
  }
}

export function normalizePatternDensity(densityInput?: number): number {
  const raw = Number(densityInput);
  if (!Number.isFinite(raw) || raw <= 0) return 1.0;
  const normalized = raw > 10 ? raw / 100 : raw;
  return Math.max(0.35, Math.min(3.0, normalized));
}

export function computeLatticeGridCounts(
  width: number = 220,
  height: number = 220,
  margin: number = 12,
  unitSize: number = 56,
  patternDensity: number = 1.0
): { rows: number; cols: number; stepMm: number; density: number } {
  const W = Math.max(40, Number(width) || 220);
  const H = Math.max(40, Number(height) || 220);
  const safeMargin = Math.max(4, Math.min(Number(margin) || 12, Math.min(W, H) * 0.35));
  const innerW = Math.max(20, W - 2 * safeMargin);
  const innerH = Math.max(20, H - 2 * safeMargin);
  const P = Math.max(16, Number(unitSize) || 56);
  const density = normalizePatternDensity(patternDensity);
  const stepMm = Math.round((P / density) * 10) / 10;
  const cols = Math.max(1, Math.round(innerW / Math.max(10, stepMm)));
  const rows = Math.max(1, Math.round(innerH / Math.max(10, stepMm)));
  return { rows, cols, stepMm, density };
}

export function generateLatticePattern(
  width: number,
  height: number,
  webThickness: number = MIN_UNIFIED_WEB_THICKNESS,
  cellSize: number = 56,
  margin: number = 12,
  frameShape: string = 'Rectangle',
  makerjsInstance: typeof makerjs = makerjs,
  patternDensity: number = 1.0
): IModel {
  return IslamicPatternsEngine.generateLatticePattern(
    width,
    height,
    webThickness,
    cellSize,
    margin,
    frameShape,
    makerjsInstance,
    patternDensity
  );
}

export default IslamicPatternsEngine;
