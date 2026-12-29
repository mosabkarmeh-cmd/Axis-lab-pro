import {
  BoxMakerEngine,
  TopperAndHoopEngine,
  convertPathsToDXF,
  type EngineOutput,
} from './AxisLab_AllEngines';

interface VecPath {
  layer: 'CUT' | 'SCORE' | 'ENGRAVE';
  points: [number, number][];
  closed?: boolean;
}

function r3(n: number): number {
  return Number(n.toFixed(3));
}

function ptsToSvgD(pts: [number, number][], closed = true): string {
  if (!pts.length) return '';
  return (
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ') +
    (closed ? ' Z' : '')
  );
}

function rectPts(x: number, y: number, w: number, h: number): [number, number][] {
  return [
    [r3(x), r3(y)],
    [r3(x + w), r3(y)],
    [r3(x + w), r3(y + h)],
    [r3(x), r3(y + h)],
  ];
}

function roundedRectPts(x: number, y: number, w: number, h: number, rad: number, segs = 6): [number, number][] {
  const cr = Math.max(0, Math.min(rad, w * 0.48, h * 0.48));
  if (cr < 0.25) return rectPts(x, y, w, h);
  const pts: [number, number][] = [];
  const corners: Array<[number, number, number, number]> = [
    [x + w - cr, y + cr, -Math.PI / 2, 0],
    [x + w - cr, y + h - cr, 0, Math.PI / 2],
    [x + cr, y + h - cr, Math.PI / 2, Math.PI],
    [x + cr, y + cr, Math.PI, Math.PI * 1.5],
  ];
  for (const [cx, cy, a0, a1] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (a1 - a0) * (i / segs);
      pts.push([r3(cx + cr * Math.cos(a)), r3(cy + cr * Math.sin(a))]);
    }
  }
  return pts;
}

function circlePts(cx: number, cy: number, radius: number, segs = 40): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([r3(cx + radius * Math.cos(a)), r3(cy + radius * Math.sin(a))]);
  }
  return pts;
}

function ellipsePts(cx: number, cy: number, rx: number, ry: number, segs = 48): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([r3(cx + rx * Math.cos(a)), r3(cy + ry * Math.sin(a))]);
  }
  return pts;
}

function regularPolyPts(cx: number, cy: number, radius: number, sides: number, rotOffset = -Math.PI / 2): [number, number][] {
  const n = Math.max(3, Math.round(sides));
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = rotOffset + (i / n) * Math.PI * 2;
    pts.push([r3(cx + radius * Math.cos(a)), r3(cy + radius * Math.sin(a))]);
  }
  return pts;
}

function starPts(cx: number, cy: number, outerR: number, innerR: number, points: number, rotOffset = -Math.PI / 2): [number, number][] {
  const n = Math.max(3, Math.round(points));
  const pts: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rotOffset + (i / (n * 2)) * Math.PI * 2;
    const rad = i % 2 === 0 ? outerR : innerR;
    pts.push([r3(cx + rad * Math.cos(a)), r3(cy + rad * Math.sin(a))]);
  }
  return pts;
}

function heartPts(cx: number, cy: number, w: number, h: number, segs = 96): [number, number][] {
  const n = Math.max(64, segs);
  const raw: [number, number][] = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    raw.push([x, y]);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const rw = Math.max(1e-4, maxX - minX);
  const rh = Math.max(1e-4, maxY - minY);
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;
  return raw.map(([x, y]) => [
    r3(cx + ((x - midX) / rw) * w),
    r3(cy + ((y - midY) / rh) * h),
  ]);
}

function crescentPts(cx: number, cy: number, radius: number, thicknessRatio = 0.55, segs = 64): [number, number][] {
  const rOut = radius;
  const shift = radius * Math.max(0.24, Math.min(0.76, thicknessRatio));
  const rIn = radius * 0.82;
  // Exact intersection angle between outer circle (0,0,rOut) and inner circle (shift,0,rIn)
  const cosA = Math.max(-0.92, Math.min(0.92, (rOut * rOut + shift * shift - rIn * rIn) / (2 * rOut * shift)));
  const aOut = Math.acos(cosA);
  const pts: [number, number][] = [];
  // Outer arc from aOut around left side to 2*PI - aOut
  const startOut = aOut;
  const endOut = Math.PI * 2 - aOut;
  for (let i = 0; i <= segs; i++) {
    const a = startOut + (endOut - startOut) * (i / segs);
    pts.push([r3(cx + rOut * Math.cos(a)), r3(cy + rOut * Math.sin(a))]);
  }
  // Exact inner arc back from top intersection to bottom intersection
  const pBotX = rOut * Math.cos(endOut);
  const pBotY = rOut * Math.sin(endOut);
  const pTopX = rOut * Math.cos(startOut);
  const pTopY = rOut * Math.sin(startOut);
  let aInBot = Math.atan2(pBotY, pBotX - shift);
  let aInTop = Math.atan2(pTopY, pTopX - shift);
  if (aInBot < 0) aInBot += Math.PI * 2;
  if (aInTop < 0) aInTop += Math.PI * 2;
  if (aInBot < aInTop) aInBot += Math.PI * 2;
  for (let i = 1; i < segs; i++) {
    const a = aInBot - (aInBot - aInTop) * (i / segs);
    pts.push([r3(cx + shift + rIn * Math.cos(a)), r3(cy + rIn * Math.sin(a))]);
  }
  return pts;
}

function scallopedPts(cx: number, cy: number, rx: number, ry: number, lobes: number, depthRatio = 0.14): [number, number][] {
  const n = Math.max(6, Math.round(lobes));
  const depth = Math.max(0.05, Math.min(0.32, depthRatio));
  const steps = Math.max(120, n * 16);
  const raw: [number, number][] = [];
  let maxX = 1e-4, maxY = 1e-4;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    // Rounded floral petal wave: gentle broad crowns with smooth non-pinched valleys
    const lobe = 0.5 + 0.5 * Math.cos(n * a);
    const wave = 1 - depth + depth * Math.pow(lobe, 0.78);
    const px = wave * Math.cos(a);
    const py = wave * Math.sin(a);
    raw.push([px, py]);
    if (Math.abs(px) > maxX) maxX = Math.abs(px);
    if (Math.abs(py) > maxY) maxY = Math.abs(py);
  }
  return raw.map(([px, py]) => [r3(cx + (px / maxX) * rx), r3(cy + (py / maxY) * ry)]);
}

function cloudPts(cx: number, cy: number, w: number, h: number): [number, number][] {
  const rx = w * 0.5;
  const ry = h * 0.5;
  const pts: [number, number][] = [];
  const segs = 72;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const mod = 1 + 0.12 * Math.cos(6 * a) + 0.06 * Math.sin(3 * a);
    const x = cx + rx * 0.88 * mod * Math.cos(a);
    const y = cy + ry * 0.86 * mod * Math.sin(a);
    pts.push([r3(x), r3(y)]);
  }
  return pts;
}

function shieldPts(cx: number, cy: number, w: number, h: number): [number, number][] {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const pts: [number, number][] = [
    [r3(cx - hw), r3(cy - hh * 0.82)],
    [r3(cx - hw * 0.5), r3(cy - hh)],
    [r3(cx), r3(cy - hh * 0.88)],
    [r3(cx + hw * 0.5), r3(cy - hh)],
    [r3(cx + hw), r3(cy - hh * 0.82)],
    [r3(cx + hw * 0.94), r3(cy + hh * 0.05)],
    [r3(cx + hw * 0.62), r3(cy + hh * 0.64)],
    [r3(cx), r3(cy + hh)],
    [r3(cx - hw * 0.62), r3(cy + hh * 0.64)],
    [r3(cx - hw * 0.94), r3(cy + hh * 0.05)],
  ];
  return pts;
}

function crownPts(cx: number, cy: number, w: number, h: number, peaks = 5): [number, number][] {
  const n = Math.max(3, Math.min(7, Math.round(peaks)));
  const hw = w * 0.5;
  const hh = h * 0.5;
  const pts: [number, number][] = [
    [r3(cx - hw * 0.84), r3(cy + hh)],
    [r3(cx - hw), r3(cy - hh * 0.45)],
  ];
  const stepX = (w * 2 * 0.5) / (n - 1);
  for (let i = 0; i < n; i++) {
    const px = cx - hw + i * stepX;
    const distCenter = Math.abs(i - (n - 1) / 2) / Math.max(1, (n - 1) / 2);
    const peakY = cy - hh * (1 - distCenter * 0.25);
    pts.push([r3(px), r3(peakY)]);
    if (i < n - 1) {
      const vx = px + stepX * 0.5;
      pts.push([r3(vx), r3(cy + hh * 0.05)]);
    }
  }
  pts.push([r3(cx + hw), r3(cy - hh * 0.45)]);
  pts.push([r3(cx + hw * 0.84), r3(cy + hh)]);
  return pts;
}

function archWindowPts(cx: number, cy: number, w: number, h: number, segs = 28): [number, number][] {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const archR = Math.min(hw, h * 0.48);
  const archCenterY = cy - hh + archR;
  const pts: [number, number][] = [
    [r3(cx - hw), r3(cy + hh)],
    [r3(cx - hw), r3(archCenterY)],
  ];
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI + (i / segs) * Math.PI;
    pts.push([r3(cx + hw * Math.cos(a)), r3(archCenterY + archR * Math.sin(a))]);
  }
  pts.push([r3(cx + hw), r3(cy + hh)]);
  return pts;
}

function teardropPts(cx: number, cy: number, w: number, h: number, segs = 48): [number, number][] {
  const rx = w * 0.5;
  const ry = h * 0.5;
  const pts: [number, number][] = [];
  for (let i = 0; i < segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    const x = rx * Math.sin(t) * Math.pow(Math.sin(t * 0.5), 1.05);
    const y = -ry * Math.cos(t);
    pts.push([r3(cx + x * 1.28), r3(cy + y)]);
  }
  return pts;
}

function butterflyPts(cx: number, cy: number, w: number, h: number, segs = 128): [number, number][] {
  // Exact bilateral symmetric laser-cut butterfly built from 4 smooth cubic Bezier arcs per wing
  // (guaranteed zero self-intersections, upright orientation, crisp forewing/hindwing waist).
  const cubic = (
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    p3: [number, number],
    steps: number,
    includeStart: boolean
  ): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = includeStart ? 0 : 1; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      out.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ]);
    }
    return out;
  };
  const perSeg = Math.max(12, Math.round(segs / 8));
  const rightSide: [number, number][] = [
    // Head crown curving to upper forewing shoulder
    ...cubic([0, -0.34], [0.16, -0.58], [0.56, -1.04], [0.94, -0.84], perSeg, true),
    // Outer forewing sweeping smoothly to wing waist
    ...cubic([0.94, -0.84], [1.14, -0.68], [0.98, -0.08], [0.46, 0.04], perSeg, false),
    // Upper hindwing lobe
    ...cubic([0.46, 0.04], [0.84, 0.14], [0.88, 0.62], [0.54, 0.84], perSeg, false),
    // Lower hindwing curving cleanly to abdomen tip
    ...cubic([0.54, 0.84], [0.28, 1.00], [0.09, 0.84], [0, 0.62], perSeg, false),
  ];
  const full: [number, number][] = [...rightSide];
  for (let i = rightSide.length - 2; i >= 1; i--) {
    full.push([-rightSide[i][0], rightSide[i][1]]);
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of full) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const rw = Math.max(1e-4, maxX - minX);
  const rh = Math.max(1e-4, maxY - minY);
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;
  return full.map(([x, y]) => [
    r3(cx + ((x - midX) / rw) * w),
    r3(cy + ((y - midY) / rh) * h),
  ]);
}

function isPointInPolygon(px: number, py: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distPointToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function minDistToPolygon(px: number, py: number, poly: [number, number][]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const d = distPointToSeg(px, py, a[0], a[1], b[0], b[1]);
    if (d < best) best = d;
  }
  return best;
}

function polygonCentroid(poly: [number, number][]): [number, number] {
  let area = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  area *= 0.5;
  if (Math.abs(area) < 1e-4) {
    let sx = 0, sy = 0;
    for (const [x, y] of poly) { sx += x; sy += y; }
    return [sx / Math.max(1, poly.length), sy / Math.max(1, poly.length)];
  }
  return [cx / (6 * area), cy / (6 * area)];
}

/**
 * Returns all positive ray-segment intersection distances `t > 0` from `(ox, oy)` along `(dx, dy)`.
 */
function rayPolygonDistances(ox: number, oy: number, angleRad: number, poly: [number, number][]): number[] {
  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);
  const hits: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const ex = bx - ax, ey = by - ay;
    const denom = dx * ey - dy * ex;
    if (Math.abs(denom) < 1e-9) continue;
    const qpx = ax - ox, qpy = ay - oy;
    const t = (qpx * ey - qpy * ex) / denom;
    const u = (qpx * dy - qpy * dx) / denom;
    if (t >= 0 && u >= -1e-6 && u <= 1 + 1e-6) {
      hits.push(t);
    }
  }
  hits.sort((a, b) => a - b);
  // Dedupe near-identical vertex hits
  const out: number[] = [];
  for (const h of hits) {
    if (out.length === 0 || h - out[out.length - 1] > 1e-3) out.push(h);
  }
  return out;
}

function isCircleStrictlyInShape(
  px: number,
  py: number,
  r: number,
  outerPoly: [number, number][],
  innerPoly: [number, number][] | null,
  minEdgeGap = 1.6
): boolean {
  if (!isPointInPolygon(px, py, outerPoly)) return false;
  if (minDistToPolygon(px, py, outerPoly) < r + minEdgeGap) return false;
  if (innerPoly) {
    if (isPointInPolygon(px, py, innerPoly)) return false;
    if (minDistToPolygon(px, py, innerPoly) < r + minEdgeGap) return false;
  }
  return true;
}

/**
 * Anchors a candidate hole/cutout coordinate strictly inside `outerPoly` (and outside `innerPoly`
 * when the shape is a hollow frame) by pulling along its radial ray toward the shape centroid/center.
 */
function anchorPointInsideShape(
  targetX: number,
  targetY: number,
  centerX: number,
  centerY: number,
  radius: number,
  outerPoly: [number, number][],
  innerPoly: [number, number][] | null = null,
  minEdgeGap = 1.6
): [number, number] | null {
  if (isCircleStrictlyInShape(targetX, targetY, radius, outerPoly, innerPoly, minEdgeGap)) {
    return [r3(targetX), r3(targetY)];
  }
  const angle = Math.atan2(targetY - centerY, targetX - centerX);
  const outerHits = rayPolygonDistances(centerX, centerY, angle, outerPoly);
  const innerHits = innerPoly ? rayPolygonDistances(centerX, centerY, angle, innerPoly) : [];

  // Search inward from the farthest outer boundary crossing along the target angle
  if (outerHits.length >= 1) {
    const maxT = outerHits[outerHits.length - 1];
    const minT = innerHits.length >= 1 ? innerHits[innerHits.length - 1] : 0;
    const steps = 40;
    let bestPt: [number, number] | null = null;
    let bestDist = Infinity;
    for (let s = 0; s <= steps; s++) {
      const t = minT + (maxT - minT) * (1 - s / steps);
      const px = centerX + t * Math.cos(angle);
      const py = centerY + t * Math.sin(angle);
      if (isCircleStrictlyInShape(px, py, radius, outerPoly, innerPoly, minEdgeGap)) {
        const d = Math.hypot(px - targetX, py - targetY);
        if (d < bestDist) {
          bestDist = d;
          bestPt = [r3(px), r3(py)];
        }
        // First valid point closest to outer edge when pulling from outside
        break;
      }
    }
    if (bestPt) return bestPt;
  }

  // Fallback: pull toward true area centroid
  const [cX, cY] = polygonCentroid(outerPoly);
  if (isCircleStrictlyInShape(cX, cY, radius, outerPoly, innerPoly, minEdgeGap)) {
    return [r3(cX), r3(cY)];
  }
  return null;
}

/**
 * Computes evenly distributed points strictly centered inside the solid band between
 * `outerPoly` and `innerPoly` along rays cast from `(centerX, centerY)`.
 * Automatically shrinks feature radius if needed so adjacent cutouts stay separated and
 * inside the band for any requested count.
 */
function distributeFeaturesInFrameBand(
  count: number,
  centerX: number,
  centerY: number,
  outerPoly: [number, number][],
  innerPoly: [number, number][],
  desiredR: number,
  minEdgeGap = 1.6,
  startAngle = -Math.PI / 2
): { cx: number; cy: number; r: number }[] {
  const n = Math.max(1, Math.round(count));
  const raw: { cx: number; cy: number; maxR: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = startAngle + (i / n) * Math.PI * 2;
    const oHits = rayPolygonDistances(centerX, centerY, a, outerPoly);
    const iHits = rayPolygonDistances(centerX, centerY, a, innerPoly);
    if (oHits.length === 0 || iHits.length === 0) continue;
    const rOut = oHits[oHits.length - 1];
    const rIn = iHits[0];
    if (rOut <= rIn + minEdgeGap * 2) continue;
    const midR = (rOut + rIn) * 0.5;
    const px = centerX + midR * Math.cos(a);
    const py = centerY + midR * Math.sin(a);
    const dOut = minDistToPolygon(px, py, outerPoly);
    const dIn = minDistToPolygon(px, py, innerPoly);
    const localMaxR = Math.min(dOut, dIn) - minEdgeGap;
    if (localMaxR > 0.9 && isPointInPolygon(px, py, outerPoly) && !isPointInPolygon(px, py, innerPoly)) {
      raw.push({ cx: px, cy: py, maxR: localMaxR });
    }
  }
  if (raw.length === 0) return [];
  // Also enforce neighbor spacing so higher cutout counts never overlap each other
  let minNeighborDist = Infinity;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    if (raw.length > 1) {
      const d = Math.hypot(b.cx - a.cx, b.cy - a.cy);
      if (d < minNeighborDist) minNeighborDist = d;
    }
  }
  const spacingCapR = Number.isFinite(minNeighborDist) ? (minNeighborDist - minEdgeGap) * 0.5 : desiredR;
  return raw
    .map((p) => ({
      cx: r3(p.cx),
      cy: r3(p.cy),
      r: r3(Math.min(desiredR, p.maxR, Math.max(0.8, spacingCapR))),
    }))
    .filter((p) => p.r >= 1.2 && isCircleStrictlyInShape(p.cx, p.cy, p.r, outerPoly, innerPoly, minEdgeGap * 0.85));
}

function leafPts(cx: number, cy: number, w: number, h: number, segs = 32): [number, number][] {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const pts: [number, number][] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const y = cy - hh + u * h;
    const x = cx + hw * Math.sin(u * Math.PI);
    pts.push([r3(x), r3(y)]);
  }
  for (let i = segs - 1; i >= 1; i--) {
    const u = i / segs;
    const y = cy - hh + u * h;
    const x = cx - hw * Math.sin(u * Math.PI);
    pts.push([r3(x), r3(y)]);
  }
  return pts;
}

function ticketBadgePts(cx: number, cy: number, w: number, h: number, notchR: number): [number, number][] {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const nr = Math.min(notchR, hw * 0.25, hh * 0.35);
  const segs = 8;
  const pts: [number, number][] = [];
  // Top-left notch (concave)
  for (let i = 0; i <= segs; i++) {
    const a = (Math.PI / 2) * (1 - i / segs);
    pts.push([r3(cx - hw + nr * Math.cos(a)), r3(cy - hh + nr * Math.sin(a))]);
  }
  // Top-right notch
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI - (Math.PI / 2) * (i / segs);
    pts.push([r3(cx + hw + nr * Math.cos(a)), r3(cy - hh + nr * Math.sin(a))]);
  }
  // Bottom-right notch
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI * 1.5 - (Math.PI / 2) * (i / segs);
    pts.push([r3(cx + hw + nr * Math.cos(a)), r3(cy + hh + nr * Math.sin(a))]);
  }
  // Bottom-left notch
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (1 - i / segs);
    pts.push([r3(cx - hw + nr * Math.cos(a)), r3(cy + hh + nr * Math.sin(a))]);
  }
  return pts;
}

function ribbonBannerPts(cx: number, cy: number, w: number, h: number): [number, number][] {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const notch = Math.min(w * 0.14, h * 0.45);
  return [
    [r3(cx - hw), r3(cy - hh)],
    [r3(cx + hw), r3(cy - hh)],
    [r3(cx + hw - notch), r3(cy)],
    [r3(cx + hw), r3(cy + hh)],
    [r3(cx - hw), r3(cy + hh)],
    [r3(cx - hw + notch), r3(cy)],
  ];
}

function arrowPts(cx: number, cy: number, w: number, h: number): [number, number][] {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const shaftH = h * 0.24;
  const headX = cx + hw * 0.15;
  return [
    [r3(cx - hw), r3(cy - shaftH)],
    [r3(headX), r3(cy - shaftH)],
    [r3(headX), r3(cy - hh)],
    [r3(cx + hw), r3(cy)],
    [r3(headX), r3(cy + hh)],
    [r3(headX), r3(cy + shaftH)],
    [r3(cx - hw), r3(cy + shaftH)],
  ];
}

function speechBubblePts(cx: number, cy: number, w: number, h: number): [number, number][] {
  const hw = w * 0.5;
  const bodyH = h * 0.78;
  const topY = cy - h * 0.5;
  const botY = topY + bodyH;
  const r = Math.min(hw * 0.3, bodyH * 0.35, 14);
  const pts: [number, number][] = [];
  const segs = 6;
  // Top-left to top-right
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI + (Math.PI / 2) * (i / segs);
    pts.push([r3(cx - hw + r + r * Math.cos(a)), r3(topY + r + r * Math.sin(a))]);
  }
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / segs);
    pts.push([r3(cx + hw - r + r * Math.cos(a)), r3(topY + r + r * Math.sin(a))]);
  }
  for (let i = 0; i <= segs; i++) {
    const a = (Math.PI / 2) * (i / segs);
    pts.push([r3(cx + hw - r + r * Math.cos(a)), r3(botY - r + r * Math.sin(a))]);
  }
  // Tail
  pts.push([r3(cx - hw * 0.12), r3(botY)]);
  pts.push([r3(cx - hw * 0.42), r3(cy + h * 0.5)]);
  pts.push([r3(cx - hw * 0.36), r3(botY)]);
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI / 2 + (Math.PI / 2) * (i / segs);
    pts.push([r3(cx - hw + r + r * Math.cos(a)), r3(botY - r + r * Math.sin(a))]);
  }
  return pts;
}

function keySilhouettePts(cx: number, cy: number, w: number, h: number): [number, number][] {
  const bowR = Math.min(h * 0.48, w * 0.24);
  const bowCx = cx - w * 0.5 + bowR;
  const shaftHalfH = Math.max(2.8, bowR * 0.22);
  const rightX = cx + w * 0.5;
  const toothStart = rightX - w * 0.28;
  const toothDepth = bowR * 0.65;
  const pts: [number, number][] = [];
  const startA = Math.asin(Math.min(0.95, shaftHalfH / bowR));
  const segs = 28;
  for (let i = 0; i <= segs; i++) {
    const a = startA + (Math.PI * 2 - 2 * startA) * (i / segs);
    pts.push([r3(bowCx + bowR * Math.cos(a)), r3(cy + bowR * Math.sin(a))]);
  }
  pts.push([r3(rightX), r3(cy - shaftHalfH)]);
  pts.push([r3(rightX), r3(cy + shaftHalfH + toothDepth)]);
  pts.push([r3(rightX - w * 0.08), r3(cy + shaftHalfH + toothDepth)]);
  pts.push([r3(rightX - w * 0.08), r3(cy + shaftHalfH + toothDepth * 0.35)]);
  pts.push([r3(toothStart + w * 0.09), r3(cy + shaftHalfH + toothDepth * 0.35)]);
  pts.push([r3(toothStart + w * 0.09), r3(cy + shaftHalfH + toothDepth * 0.85)]);
  pts.push([r3(toothStart), r3(cy + shaftHalfH + toothDepth * 0.85)]);
  pts.push([r3(toothStart), r3(cy + shaftHalfH)]);
  return pts;
}

function calcCutLen(paths: VecPath[]): number {
  let len = 0;
  for (const p of paths) {
    if (p.layer !== 'CUT') continue;
    const count = p.closed === false ? p.points.length - 1 : p.points.length;
    for (let i = 0; i < count; i++) {
      const a = p.points[i];
      const b = p.points[(i + 1) % p.points.length];
      len += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
  }
  return Math.round(len);
}

function buildFinalSvgAndDxf(
  paths: VecPath[],
  extraSvgElements: string[] = [],
  partsCount = 1,
  googleFontFamilyParam?: string
): EngineOutput {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of paths) {
    for (const [x, y] of p.points) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) {
    minX = 0; maxX = 100; minY = 0; maxY = 100;
  }
  const pad = 4;
  const vbX = minX - pad;
  const vbY = minY - pad;
  const vbW = Math.max(10, maxX - minX + pad * 2);
  const vbH = Math.max(10, maxY - minY + pad * 2);

  const layerColor = (layer: VecPath['layer']) =>
    layer === 'CUT' ? '#ef4444' : layer === 'SCORE' ? '#3b82f6' : '#f59e0b';

  const svgPaths = paths
    .map(
      (p) =>
        `<path d="${ptsToSvgD(p.points, p.closed !== false)}" fill="none" stroke="${layerColor(p.layer)}" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" data-layer="${p.layer}" />`
    )
    .join('\n');

  const fontImport = googleFontFamilyParam
    ? `@import url('https://fonts.googleapis.com/css2?family=${googleFontFamilyParam}&amp;display=swap'); `
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX.toFixed(2)} ${vbY.toFixed(2)} ${vbW.toFixed(2)} ${vbH.toFixed(2)}" width="${Math.round(vbW)}mm" height="${Math.round(vbH)}mm">
    <defs><style>${fontImport}path, rect, circle, ellipse, polygon, polyline, line { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: none; }</style></defs>
    ${svgPaths}
    ${extraSvgElements.join('\n')}
  </svg>`;

  return {
    svg,
    dxf: convertPathsToDXF(paths),
    widthMm: Math.round(vbW),
    heightMm: Math.round(vbH),
    partsCount,
    cutPathLengthMm: calcCutLen(paths),
  };
}

function buildTextSvgAndDxf(
  text: string,
  fontOption: string | undefined,
  fontSizeMm: number,
  maxWidthMm: number,
  maxHeightMm: number,
  centerX: number,
  centerY: number,
  layer: 'CUT' | 'SCORE' | 'ENGRAVE',
  wordSpacingMm = 3.5
): { svgEl: string; dxfPaths: VecPath[]; fittedFontSize: number } {
  const safeFont = fontOption || '';
  const fontSpec = TopperAndHoopEngine.resolveFontSpec(safeFont);
  const color = layer === 'CUT' ? '#ef4444' : layer === 'SCORE' ? '#3b82f6' : '#f59e0b';
  const safeWordSpacing = fontSizeMm < 14 ? Math.max(1.0, wordSpacingMm) : Math.max(2.0, wordSpacingMm);

  // Always trace centered at (0, 0) with weldStrokeMm = 0 so Arabic letters never bloat/collide and cache hits across batch copies!
  const traced = TopperAndHoopEngine.traceArabicTextToVector(
    text,
    safeFont,
    fontSizeMm,
    maxWidthMm,
    maxHeightMm,
    0,
    0,
    safeWordSpacing
  );

  // Hard geometric guarantee: compute actual polyline bbox and uniformly clamp inside (maxWidthMm x maxHeightMm)
  let rawMinX = Infinity, rawMaxX = -Infinity, rawMinY = Infinity, rawMaxY = -Infinity;
  const nonEmptyPolys = traced.dxfPolylines.filter((poly) => poly.length >= 3);
  for (const poly of nonEmptyPolys) {
    for (const [px, py] of poly) {
      if (px < rawMinX) rawMinX = px;
      if (px > rawMaxX) rawMaxX = px;
      if (py < rawMinY) rawMinY = py;
      if (py > rawMaxY) rawMaxY = py;
    }
  }
  const actualW = Number.isFinite(rawMinX) ? Math.max(0.1, rawMaxX - rawMinX) : 0;
  const actualH = Number.isFinite(rawMinY) ? Math.max(0.1, rawMaxY - rawMinY) : 0;
  const midX = Number.isFinite(rawMinX) ? (rawMinX + rawMaxX) * 0.5 : 0;
  const midY = Number.isFinite(rawMinY) ? (rawMinY + rawMaxY) * 0.5 : 0;
  const clampScale =
    actualW > 0 && actualH > 0
      ? Math.min(1, (maxWidthMm * 0.96) / actualW, (maxHeightMm * 0.96) / actualH)
      : 1;

  const translatedPolys: [number, number][][] = nonEmptyPolys.map((poly) =>
    poly.map(
      ([px, py]) =>
        [
          r3((px - midX) * clampScale + centerX),
          r3((py - midY) * clampScale + centerY),
        ] as [number, number]
    )
  );

  const dxfPaths: VecPath[] = translatedPolys.map((poly) => ({
    layer,
    points: poly,
    closed: true,
  }));

  // When vector polylines were traced, buildFinalSvgAndDxf renders dxfPaths directly to both SVG & DXF (single pass, no duplicates).
  // Only emit fallback <text> SVG markup when canvas tracing is unavailable.
  const svgEl =
    translatedPolys.length > 0
      ? ''
      : TopperAndHoopEngine.buildNonOverlappingArabicSvgText(
          text,
          fontSpec,
          traced.fittedFontSizeMm,
          0,
          color,
          layer,
          safeWordSpacing,
          centerX,
          centerY
        );

  return { svgEl, dxfPaths, fittedFontSize: traced.fittedFontSizeMm };
}

function signedAreaYDown(pts: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    a += x0 * y1 - x1 * y0;
  }
  return a * 0.5;
}

function ensureClockwiseYDown(pts: [number, number][]): [number, number][] {
  const clean: [number, number][] = [];
  for (const p of pts) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-3) {
      clean.push([r3(p[0]), r3(p[1])]);
    }
  }
  if (clean.length >= 2) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-3) {
      clean.pop();
    }
  }
  if (signedAreaYDown(clean) < 0) {
    clean.reverse();
  }
  return clean;
}

/**
 * Watertight geometric laser-weld: intersects the stick's left & right vertical edges with the lowest
 * boundary of ANY closed polygon (convex or concave — Star, Heart, Crown, Crescent, Shield, Butterfly, etc.),
 * removes the covered bottom segment, and splices the non-crossing stick tip seamlessly into one closed contour.
 */
function weldStickToClosedPolygon(
  rawPoly: [number, number][],
  stickCx: number,
  stickW: number,
  stickLen: number,
  stickEndType: string,
  targetStickBotY?: number
): [number, number][] {
  const poly = ensureClockwiseYDown(rawPoly);
  const n = poly.length;
  if (n < 3) return poly;

  let minX = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of poly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const maxAllowedHw = Math.max(1.0, Math.min(stickCx - minX, maxX - stickCx) * 0.85);
  const hw = Math.min(stickW * 0.5, maxAllowedHw);
  const xR = stickCx + hw;
  const xL = stickCx - hw;

  const findLowestCross = (targetX: number): { idx: number; t: number; y: number } | null => {
    let best: { idx: number; t: number; y: number; rightToLeft: boolean } | null = null;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = poly[i];
      const [x1, y1] = poly[(i + 1) % n];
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

  const hitR = findLowestCross(xR);
  const hitL = findLowestCross(xL);
  if (!hitR || !hitL) return poly;

  const ptR: [number, number] = [r3(xR), r3(hitR.y)];
  const ptL: [number, number] = [r3(xL), r3(hitL.y)];

  const anchorY = Math.max(hitR.y, hitL.y);
  const computedBotY =
    targetStickBotY !== undefined
      ? Math.max(anchorY + Math.max(14, stickLen * 0.5), targetStickBotY)
      : Math.max(anchorY + stickLen, maxY + Math.max(14, stickLen * 0.72));
  const effectiveLen = Math.max(12, computedBotY - anchorY);

  // Clockwise tip points go RIGHT (+hw) -> TIP (0) -> LEFT (-hw), guaranteeing zero bowtie twist!
  const tipPts = TopperAndHoopEngine.buildStickBottomClockwisePoints(
    hw,
    computedBotY,
    Math.min(stickLen, effectiveLen),
    stickEndType
  ).map(([x, y]) => [r3(stickCx + x), r3(y)] as [number, number]);

  // Walk clockwise from ptL around the left, top, and right of the polygon to ptR
  const out: [number, number][] = [ptL];
  const sameEdgeForwardShort = hitL.idx === hitR.idx && hitR.t > hitL.t + 1e-5;
  if (!sameEdgeForwardShort) {
    const startVert = (hitL.idx + 1) % n;
    const stopVert = (hitR.idx + 1) % n;
    let cur = startVert;
    let guard = 0;
    do {
      out.push(poly[cur]);
      cur = (cur + 1) % n;
      guard++;
    } while (cur !== stopVert && guard <= n);
  }
  out.push(ptR);
  out.push(...tipPts);

  // Remove any accidental consecutive duplicates at weld seams
  const dedup: [number, number][] = [];
  for (const p of out) {
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-3) {
      dedup.push(p);
    }
  }
  if (dedup.length >= 2 && Math.hypot(dedup[0][0] - dedup[dedup.length - 1][0], dedup[0][1] - dedup[dedup.length - 1][1]) < 1e-3) {
    dedup.pop();
  }

  // Self-intersection guard: verify spliced contour has no crossed bowtie edges (fallback to safe bottom-center weld if ever crossed)
  const segsCross = (a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean => {
    const cross = (p: [number, number], q: [number, number], r: [number, number]) =>
      (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const d1 = cross(a, b, c);
    const d2 = cross(a, b, d);
    const d3 = cross(c, d, a);
    const d4 = cross(c, d, b);
    return ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) &&
      ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6));
  };
  let hasCross = false;
  const m = dedup.length;
  for (let i = 0; i < m && !hasCross; i++) {
    const a = dedup[i];
    const b = dedup[(i + 1) % m];
    for (let j = i + 2; j < m; j++) {
      if (i === 0 && j === m - 1) continue;
      if (segsCross(a, b, dedup[j], dedup[(j + 1) % m])) {
        hasCross = true;
        break;
      }
    }
  }
  if (hasCross && hw > 1.2) {
    // Retry once with narrower centered stick so neck stays strictly inside narrow concave valleys
    return weldStickToClosedPolygon(rawPoly, stickCx, Math.max(2.0, hw * 1.15), stickLen, stickEndType, targetStickBotY);
  }
  return dedup;
}

export class ExpandedCatalogEngines {
  // =========================================================================
  // PART 1: 5 NEW PARAMETRIC LASER-CUT BOXES
  // =========================================================================

  /**
   * 1. Parametric Tissue Dispenser Box (with customizable top slot & refill base/lid)
   */
  static generateTissueDispenserBox(params: Record<string, any>): EngineOutput {
    const W = Math.max(100, Number(params.width) || 240);
    const D = Math.max(70, Number(params.depth) || 130);
    const H = Math.max(55, Number(params.height) || 95);
    const t = Math.max(2, Math.min(8, Number(params.thickness) || 3));
    const kerf = Math.max(0, Number(params.kerf ?? 0.15));
    const fingerMode = String(params.fingerMode || 'تلقائي ذكي (Auto Comb Fingers)');
    const slotStyle = String(params.slotStyle || 'بيضاوي كلاسيكي (Oval Slot)');
    const slotW = Math.max(40, Math.min(W - 36, Number(params.slotWidth) || Math.round(W * 0.54)));
    const slotD = Math.max(16, Math.min(D - 34, Number(params.slotDepth) || 36));
    const refillStyle = String(params.refillStyle || 'قاعدة منزلقة سفلية (Sliding Bottom Refill)');
    const sidePattern = String(params.sideDecoration || 'بدون زخرفة (Clean Walls)');

    const built = BoxMakerEngine.buildBoxPanels(W, D, H, t, 15, kerf, true, { fingerMode });
    const paths: VecPath[] = [];
    const labels: string[] = [];

    for (const p of built.panels) {
      paths.push({ layer: 'CUT', points: p.pts, closed: true });
      const cx = p.ox + p.w * 0.5;
      const cy = p.oy + p.h * 0.5;
      labels.push(
        `<text x="${cx.toFixed(1)}" y="${(p.oy + p.h - 6).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5.5" font-family="monospace" data-layer="SCORE">${p.label} (${Math.round(p.w)}x${Math.round(p.h)})</text>`
      );

      if (p.label === 'TOP') {
        if (slotStyle.includes('موج') || slotStyle.includes('Cloud')) {
          paths.push({ layer: 'CUT', points: cloudPts(cx, cy, slotW, slotD * 1.18), closed: true });
        } else if (slotStyle.includes('مستطيل') || slotStyle.includes('Rounded')) {
          paths.push({ layer: 'CUT', points: roundedRectPts(cx - slotW * 0.5, cy - slotD * 0.5, slotW, slotD, slotD * 0.48), closed: true });
        } else if (slotStyle.includes('قطرة') || slotStyle.includes('Teardrop')) {
          const td = teardropPts(0, 0, slotD * 1.1, slotW * 0.92).map(([x, y]) => [r3(cx + y), r3(cy + x)] as [number, number]);
          paths.push({ layer: 'CUT', points: td, closed: true });
        } else {
          paths.push({ layer: 'CUT', points: ellipsePts(cx, cy, slotW * 0.5, slotD * 0.5), closed: true });
        }
        // Decorative score rim around tissue slot
        paths.push({
          layer: 'SCORE',
          points: roundedRectPts(p.ox + t + 7, p.oy + t + 7, p.w - 2 * t - 14, p.h - 2 * t - 14, 6),
          closed: true,
        });
      }

      if (p.label === 'BOTTOM' && refillStyle.includes('منزلقة')) {
        // Finger pull thumb-hole for sliding bottom refill plate
        paths.push({ layer: 'CUT', points: circlePts(cx, p.oy + p.h - Math.max(18, t + 14), 9), closed: true });
      }

      if ((p.label === 'FRONT' || p.label === 'BACK') && !sidePattern.includes('بدون')) {
        if (sidePattern.includes('نجوم') || sidePattern.includes('Stars')) {
          const count = 3;
          const span = p.w * 0.56;
          for (let i = 0; i < count; i++) {
            const sx = cx - span * 0.5 + (span / (count - 1)) * i;
            paths.push({ layer: 'CUT', points: starPts(sx, cy, Math.min(12, p.h * 0.18), Math.min(5.2, p.h * 0.08), 5), closed: true });
          }
        } else if (sidePattern.includes('قوس') || sidePattern.includes('Arch')) {
          paths.push({
            layer: 'SCORE',
            points: archWindowPts(cx, cy + 2, p.w * 0.58, p.h * 0.62),
            closed: true,
          });
        } else if (sidePattern.includes('موج') || sidePattern.includes('Waves')) {
          const wavePts: [number, number][] = [];
          const wSpan = p.w - 2 * t - 22;
          for (let i = 0; i <= 36; i++) {
            const u = i / 36;
            wavePts.push([r3(cx - wSpan * 0.5 + u * wSpan), r3(cy + Math.sin(u * Math.PI * 4) * (p.h * 0.12))]);
          }
          paths.push({ layer: 'SCORE', points: wavePts, closed: false });
        }
      }
    }

    return buildFinalSvgAndDxf(paths, labels, built.panels.length);
  }

  /**
   * 2. Tall Wine / Perfume Bottle Gift Box with Display Window, Internal Neck Stabilizer Collar & Handle/Sliding Front
   */
  static generateBottleGiftBox(params: Record<string, any>): EngineOutput {
    const W = Math.max(65, Number(params.width) || 105);
    const D = Math.max(65, Number(params.depth) || 105);
    const H = Math.max(150, Number(params.height) || 320);
    const t = Math.max(2, Math.min(8, Number(params.thickness) || 3));
    const kerf = Math.max(0, Number(params.kerf ?? 0.15));
    const fingerMode = String(params.fingerMode || 'تلقائي ذكي (Auto Comb Fingers)');
    const windowShape = String(params.windowShape || 'قوس معماري (Arch Display Window)');
    const neckDiam = Math.max(22, Math.min(Math.min(W, D) - 22, Number(params.neckCollarDiameter) || 38));
    const topStyle = String(params.topHandleMode || 'مقبض حمل مدمج علوي (Integrated Carry Handle)');

    const built = BoxMakerEngine.buildBoxPanels(W, D, H, t, 18, kerf, true, { fingerMode });
    const paths: VecPath[] = [];
    const labels: string[] = [];
    let maxY = 0;

    for (const p of built.panels) {
      paths.push({ layer: 'CUT', points: p.pts, closed: true });
      const cx = p.ox + p.w * 0.5;
      const cy = p.oy + p.h * 0.5;
      maxY = Math.max(maxY, p.oy + p.h);
      labels.push(
        `<text x="${cx.toFixed(1)}" y="${(p.oy + p.h - 6).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">${p.label}</text>`
      );

      if (p.label === 'FRONT' && !windowShape.includes('بدون')) {
        const winW = Math.max(28, p.w - Math.max(26, t * 8));
        const winH = Math.max(55, p.h * 0.58);
        if (windowShape.includes('مستطيل') || windowShape.includes('Rounded')) {
          paths.push({ layer: 'CUT', points: roundedRectPts(cx - winW * 0.5, cy - winH * 0.5, winW, winH, 10), closed: true });
        } else if (windowShape.includes('ماسة') || windowShape.includes('Diamond')) {
          paths.push({
            layer: 'CUT',
            points: [
              [r3(cx), r3(cy - winH * 0.5)],
              [r3(cx + winW * 0.5), r3(cy)],
              [r3(cx), r3(cy + winH * 0.5)],
              [r3(cx - winW * 0.5), r3(cy)],
            ],
            closed: true,
          });
        } else if (windowShape.includes('قلب') || windowShape.includes('Heart')) {
          paths.push({ layer: 'CUT', points: heartPts(cx, cy, winW, winW * 0.94), closed: true });
        } else {
          paths.push({ layer: 'CUT', points: archWindowPts(cx, cy, winW, winH), closed: true });
        }
      }

      if (p.label === 'TOP' && topStyle.includes('مقبض')) {
        // Carry handle grip slot in top lid
        const gw = Math.min(p.w * 0.58, 72);
        const gh = Math.min(20, p.h * 0.24);
        paths.push({ layer: 'CUT', points: roundedRectPts(cx - gw * 0.5, cy - gh * 0.5, gw, gh, gh * 0.48), closed: true });
      }

      // Neck stabilizer collar mortise slots in LEFT and RIGHT walls at 72% height
      if (p.label === 'LEFT' || p.label === 'RIGHT') {
        const collarY = p.oy + p.h * 0.28;
        const slotW = Math.max(12, Math.min(28, (D - 2 * t) * 0.35));
        paths.push({
          layer: 'CUT',
          points: rectPts(cx - slotW * 0.5, collarY - (t - kerf) * 0.5, slotW, Math.max(0.8, t - kerf)),
          closed: true,
        });
      }
    }

    // Internal Bottle-Neck Stabilizer Collar Plate (with locking side tabs!)
    const gap = 8;
    const collarX = gap;
    const collarY = maxY + gap;
    const innerW = W - 2 * t;
    const innerD = D - 2 * t;
    const tabLen = Math.max(12, Math.min(28, innerD * 0.35));
    const ty1 = collarY + (innerD - tabLen) * 0.5;
    const ty2 = ty1 + tabLen;
    const collarPts: [number, number][] = [
      [collarX + t, collarY],
      [collarX + t + innerW, collarY],
      [collarX + t + innerW, ty1],
      [collarX + W, ty1],
      [collarX + W, ty2],
      [collarX + t + innerW, ty2],
      [collarX + t + innerW, collarY + innerD],
      [collarX + t, collarY + innerD],
      [collarX + t, ty2],
      [collarX, ty2],
      [collarX, ty1],
      [collarX + t, ty1],
    ];
    paths.push({ layer: 'CUT', points: collarPts, closed: true });
    paths.push({
      layer: 'CUT',
      points: circlePts(collarX + W * 0.5, collarY + innerD * 0.5, neckDiam * 0.5),
      closed: true,
    });
    labels.push(
      `<text x="${(collarX + W * 0.5).toFixed(1)}" y="${(collarY + innerD - 4).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">NECK COLLAR Ø${neckDiam}</text>`
    );

    return buildFinalSvgAndDxf(paths, labels, built.panels.length + 1);
  }

  /**
   * 3. Tiered Desk Pen & Brush Caddy Box (2 or 3 Stepped Heights + Multi-Column Dividers)
   */
  static generateDeskPenCaddyBox(params: Record<string, any>): EngineOutput {
    const W = Math.max(100, Number(params.width) || 210);
    const D = Math.max(75, Number(params.depth) || 120);
    const backH = Math.max(70, Number(params.backHeight) || 115);
    const frontH = Math.max(30, Math.min(backH - 20, Number(params.frontHeight) || 52));
    const tiers = Math.max(2, Math.min(3, Math.round(Number(params.tiers) || 2)));
    const cols = Math.max(2, Math.min(5, Math.round(Number(params.cols) || 3)));
    const t = Math.max(2, Math.min(8, Number(params.thickness) || 3));
    const kerf = Math.max(0, Number(params.kerf ?? 0.15));
    const frontStyle = String(params.frontStyle || 'ثلم أصبع ناعم (U-Scoop)');
    const gap = 8;

    const paths: VecPath[] = [];
    const labels: string[] = [];
    const innerW = W - 2 * t;
    const innerD = D - 2 * t;
    const tierStepD = innerD / tiers;
    const tierHeights: number[] = [];
    for (let i = 0; i < tiers; i++) {
      const frac = tiers === 1 ? 1 : i / (tiers - 1);
      tierHeights.push(r3(backH - frac * (backH - frontH)));
    }

    // 1. Base panel with mortise slots for tier cross-walls and column dividers
    const baseOx = gap;
    const baseOy = gap;
    paths.push({ layer: 'CUT', points: rectPts(baseOx, baseOy, W, D), closed: true });
    // Perimeter base-to-wall alignment mortises (segmented per column cell so horizontal & vertical slots never cross)
    const slotW = Math.max(0.8, t - kerf);
    const colXs: number[] = [];
    for (let c = 1; c < cols; c++) {
      colXs.push(baseOx + t + (c / cols) * innerW);
    }
    const bridgeHalf = slotW * 0.5 + 2.5;
    for (let i = 1; i < tiers; i++) {
      const sy = baseOy + t + i * tierStepD;
      let segStart = baseOx + t + 10;
      const segLimit = baseOx + t + innerW - 10;
      for (const cxSlot of colXs) {
        const segEnd = cxSlot - bridgeHalf;
        if (segEnd - segStart >= 6) {
          paths.push({ layer: 'CUT', points: rectPts(r3(segStart), r3(sy - slotW * 0.5), r3(segEnd - segStart), slotW), closed: true });
        }
        segStart = cxSlot + bridgeHalf;
      }
      if (segLimit - segStart >= 6) {
        paths.push({ layer: 'CUT', points: rectPts(r3(segStart), r3(sy - slotW * 0.5), r3(segLimit - segStart), slotW), closed: true });
      }
    }
    for (const sx of colXs) {
      paths.push({ layer: 'CUT', points: rectPts(r3(sx - slotW * 0.5), baseOy + t + 8, slotW, innerD - 16), closed: true });
    }
    labels.push(`<text x="${(baseOx + W * 0.5).toFixed(1)}" y="${(baseOy + D - 5).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">BASE (${W}x${D})</text>`);

    // 2. Stepped Left & Right Side Walls (identical profile!)
    const buildSteppedSide = (ox: number, oy: number, label: string) => {
      const pts: [number, number][] = [[ox, oy + backH]];
      pts.push([ox, oy]); // top-back corner
      for (let i = 0; i < tiers; i++) {
        const yTop = oy + (backH - tierHeights[i]);
        const xStart = ox + (i === 0 ? 0 : t + i * tierStepD);
        const xEnd = ox + (i === tiers - 1 ? D : t + (i + 1) * tierStepD);
        pts.push([r3(xStart), r3(yTop)]);
        pts.push([r3(xEnd), r3(yTop)]);
      }
      pts.push([r3(ox + D), r3(oy + backH)]);
      paths.push({ layer: 'CUT', points: pts, closed: true });
      labels.push(`<text x="${(ox + D * 0.5).toFixed(1)}" y="${(oy + backH - 6).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">${label}</text>`);
    };
    buildSteppedSide(baseOx + W + gap, baseOy, 'SIDE LEFT');
    buildSteppedSide(baseOx + W + gap + D + gap, baseOy, 'SIDE RIGHT');

    // 3. Back Wall, Front Wall, and Intermediate Tier Dividers
    const row2Y = baseOy + Math.max(D, backH) + gap;
    let curX = gap;
    // Back Wall
    paths.push({ layer: 'CUT', points: rectPts(curX, row2Y, W, backH), closed: true });
    labels.push(`<text x="${(curX + W * 0.5).toFixed(1)}" y="${(row2Y + backH - 6).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">BACK (${W}x${backH})</text>`);
    curX += W + gap;

    // Front Wall with customizable top profile
    const fPts: [number, number][] = [];
    if (frontStyle.includes('موج') || frontStyle.includes('Wave')) {
      fPts.push([curX, row2Y + frontH], [curX, row2Y + 8]);
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        fPts.push([r3(curX + u * W), r3(row2Y + 6 - Math.sin(u * Math.PI * 3) * 5)]);
      }
      fPts.push([curX + W, row2Y + frontH]);
    } else if (frontStyle.includes('ثلم') || frontStyle.includes('Scoop')) {
      const scoopW = Math.min(W * 0.42, 66);
      const scoopD = Math.min(frontH * 0.32, 16);
      fPts.push([curX, row2Y + frontH], [curX, row2Y], [curX + (W - scoopW) * 0.5, row2Y]);
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI - (i / 14) * Math.PI;
        fPts.push([r3(curX + W * 0.5 + (scoopW * 0.5) * Math.cos(a)), r3(row2Y + scoopD * Math.sin(a))]);
      }
      fPts.push([curX + W, row2Y], [curX + W, row2Y + frontH]);
    } else {
      fPts.push(...rectPts(curX, row2Y, W, frontH));
    }
    paths.push({ layer: 'CUT', points: fPts, closed: true });
    labels.push(`<text x="${(curX + W * 0.5).toFixed(1)}" y="${(row2Y + frontH - 6).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">FRONT (${W}x${frontH})</text>`);
    curX += W + gap;

    // Intermediate Tier Cross-Walls + Column Dividers
    let partsCount = 5;
    for (let i = 1; i < tiers; i++) {
      const th = tierHeights[i];
      const slotDepth = r3(Math.min(th * 0.5, th - 2));
      const tierPts: [number, number][] = [[curX, row2Y + th], [curX, row2Y]];
      for (let c = 1; c < cols; c++) {
        const sx = curX + (c / cols) * innerW;
        const xL = r3(Math.max(curX + 1.5, sx - slotW * 0.5));
        const xR = r3(Math.min(curX + innerW - 1.5, sx + slotW * 0.5));
        tierPts.push([xL, row2Y], [xL, r3(row2Y + slotDepth)], [xR, r3(row2Y + slotDepth)], [xR, row2Y]);
      }
      tierPts.push([curX + innerW, row2Y], [curX + innerW, row2Y + th]);
      paths.push({ layer: 'CUT', points: tierPts, closed: true });
      labels.push(`<text x="${(curX + innerW * 0.5).toFixed(1)}" y="${(row2Y + th - 5).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">TIER ${i}</text>`);
      curX += innerW + gap;
      partsCount++;
    }

    const row3Y = row2Y + backH + gap;
    curX = gap;
    for (let c = 1; c < cols; c++) {
      buildSteppedSide(curX, row3Y, `DIV-${c}`);
      curX += D + gap;
      partsCount++;
    }

    return buildFinalSvgAndDxf(paths, labels, partsCount);
  }

  /**
   * 4. Hollow Book-Shaped Keepsake Box with Living-Hinge Curved Spine & Decorative Spine Ribs
   */
  static generateBookKeepsakeBox(params: Record<string, any>): EngineOutput {
    const W = Math.max(90, Number(params.width) || 155);
    const D = Math.max(120, Number(params.depth) || 215);
    const H = Math.max(28, Math.min(90, Number(params.height) || 46));
    const overhang = Math.max(2, Math.min(12, Number(params.coverOverhang) || 5));
    const pitch = Math.max(1.8, Math.min(4.0, Number(params.spineBendPitch) || 2.4));
    const ribCount = Math.max(0, Math.min(6, Math.round(Number(params.spineRibCount) || 4)));
    const frameStyle = String(params.coverFrameStyle || 'إطار كلاسيكي مزدوج (Classic Book Border)');
    const t = Math.max(2, Math.min(6, Number(params.thickness) || 3));
    const kerf = Math.max(0, Number(params.kerf ?? 0.15));
    const gap = 8;

    const paths: VecPath[] = [];
    const labels: string[] = [];

    // Continuous Wrap Cover: Back Cover + Living Hinge Curved Spine + Front Cover
    const coverW = W + overhang;
    const coverH = D + overhang * 2;
    const spineArc = r3(Math.max(H + t * 1.4, (Math.PI * 0.5) * (H * 0.5 + t * 0.5) * 1.2));
    const totalWrapW = coverW * 2 + spineArc;
    const ox = gap;
    const oy = gap;

    // Outer continuous book-cover jacket
    paths.push({ layer: 'CUT', points: roundedRectPts(ox, oy, totalWrapW, coverH, 3), closed: true });
    // Spine boundary score lines
    const spX0 = ox + coverW;
    const spX1 = spX0 + spineArc;
    paths.push({ layer: 'SCORE', points: [[r3(spX0), oy + 2], [r3(spX0), oy + coverH - 2]], closed: false });
    paths.push({ layer: 'SCORE', points: [[r3(spX1), oy + 2], [r3(spX1), oy + coverH - 2]], closed: false });

    // Staggered living-hinge kerf slits across book spine
    const rows = Math.max(6, Math.floor((spineArc - 2) / pitch));
    const stepX = (spineArc - 2) / rows;
    const bridge = Math.max(3, t * 1.1);
    const segLen = Math.max(14, (coverH - 8) / 4);
    for (let r = 0; r <= rows; r++) {
      const x = r3(spX0 + 1 + r * stepX);
      const isOdd = r % 2 === 1;
      if (isOdd) {
        let y = oy + 4;
        while (y < oy + coverH - 6) {
          const y2 = Math.min(oy + coverH - 4, y + segLen);
          paths.push({ layer: 'CUT', points: [[x, r3(y)], [x, r3(y2)]], closed: false });
          y = y2 + bridge;
        }
      } else {
        paths.push({ layer: 'CUT', points: [[x, oy], [x, r3(oy + segLen * 0.45)]], closed: false });
        let y = oy + segLen * 0.45 + bridge;
        while (y < oy + coverH - segLen * 0.55) {
          const y2 = Math.min(oy + coverH - segLen * 0.55, y + segLen);
          paths.push({ layer: 'CUT', points: [[x, r3(y)], [x, r3(y2)]], closed: false });
          y = y2 + bridge;
        }
        paths.push({ layer: 'CUT', points: [[x, r3(oy + coverH - segLen * 0.45)], [x, oy + coverH]], closed: false });
      }
    }

    // Decorative horizontal book-spine raised rib score lines
    for (let rb = 1; rb <= ribCount; rb++) {
      const ry = r3(oy + (rb / (ribCount + 1)) * coverH);
      paths.push({ layer: 'SCORE', points: [[r3(spX0 + 2), ry], [r3(spX1 - 2), ry]], closed: false });
    }

    // Front Cover ornamental frame engraving (right half)
    if (!frameStyle.includes('أملس')) {
      const fx = spX1 + 10;
      const fy = oy + 10;
      const fw = coverW - 20;
      const fh = coverH - 20;
      paths.push({ layer: 'SCORE', points: roundedRectPts(fx, fy, fw, fh, 4), closed: true });
      if (frameStyle.includes('مزدوج') || frameStyle.includes('زخرفة')) {
        paths.push({ layer: 'SCORE', points: roundedRectPts(fx + 5, fy + 5, fw - 10, fh - 10, 2.5), closed: true });
      }
      if (frameStyle.includes('زخرفة')) {
        // Center diamond book emblem
        const fcx = fx + fw * 0.5;
        const fcy = fy + fh * 0.5;
        const dr = Math.min(fw, fh) * 0.18;
        paths.push({
          layer: 'SCORE',
          points: [[fcx, fcy - dr], [fcx + dr * 0.75, fcy], [fcx, fcy + dr], [fcx - dr * 0.75, fcy]],
          closed: true,
        });
      }
    }

    labels.push(
      `<text x="${(ox + coverW * 0.5).toFixed(1)}" y="${(oy + coverH - 6).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">BACK COVER</text>`,
      `<text x="${(spX1 + coverW * 0.5).toFixed(1)}" y="${(oy + coverH - 6).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">FRONT COVER</text>`
    );

    // Inner Page-Block Cavity Walls (3-sided U-cavity glued inside the book jacket: Top Edge, Bottom Edge, Fore-Edge)
    const wallY = oy + coverH + gap;
    const innerH = Math.max(16, H - 2 * t);
    const cavityW = W - t;
    const cavityD = D;
    // Fore-edge vertical page wall (with page-line horizontal score marks!)
    paths.push({ layer: 'CUT', points: rectPts(ox, wallY, cavityD, innerH), closed: true });
    for (let l = 1; l <= 4; l++) {
      const ly = r3(wallY + (l / 5) * innerH);
      paths.push({ layer: 'SCORE', points: [[ox + 3, ly], [ox + cavityD - 3, ly]], closed: false });
    }
    labels.push(`<text x="${(ox + cavityD * 0.5).toFixed(1)}" y="${(wallY + innerH - 4).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="4.8" font-family="monospace" data-layer="SCORE">PAGE FORE-EDGE</text>`);

    // Top & Bottom page-block walls
    const topWallX = ox + cavityD + gap;
    paths.push({ layer: 'CUT', points: rectPts(topWallX, wallY, cavityW, innerH), closed: true });
    paths.push({ layer: 'CUT', points: rectPts(topWallX, wallY + innerH + gap, cavityW, innerH), closed: true });
    labels.push(
      `<text x="${(topWallX + cavityW * 0.5).toFixed(1)}" y="${(wallY + innerH - 4).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="4.8" font-family="monospace" data-layer="SCORE">PAGE TOP EDGE</text>`,
      `<text x="${(topWallX + cavityW * 0.5).toFixed(1)}" y="${(wallY + innerH * 2 + gap - 4).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="4.8" font-family="monospace" data-layer="SCORE">PAGE BOTTOM EDGE</text>`
    );

    return buildFinalSvgAndDxf(paths, labels, 4);
  }

  /**
   * 5. Faceted Pyramid / Truncated Jewel Gift Box (4, 5, 6, or 8 Sided Frustum)
   */
  static generatePyramidGiftBox(params: Record<string, any>): EngineOutput {
    const sides = Math.max(4, Math.min(8, Math.round(Number(params.sides) || 6)));
    const baseR = Math.max(35, Number(params.baseRadius) || 72);
    const topR = Math.max(12, Math.min(baseR - 8, Number(params.topRadius) || 34));
    const H = Math.max(40, Number(params.height) || 95);
    const t = Math.max(1.5, Math.min(6, Number(params.thickness) || 3));
    const kerf = Math.max(0, Number(params.kerf ?? 0.15));
    const windowCutout = String(params.windowCutout || 'قوس معماري (Arch)');
    const ribbonHole = params.topFinialHole === 'نعم' || params.topFinialHole === true || params.topFinialHole === undefined;

    const paths: VecPath[] = [];
    const labels: string[] = [];
    const gap = 8;

    const baseSide = 2 * baseR * Math.sin(Math.PI / sides);
    const topSide = 2 * topR * Math.sin(Math.PI / sides);
    const apothemBase = baseR * Math.cos(Math.PI / sides);
    const apothemTop = topR * Math.cos(Math.PI / sides);
    const slantH = Math.hypot(H, apothemBase - apothemTop);

    // 1. Base Polygon + Base alignment mortise slots on each side
    const bCx = gap + baseR;
    const bCy = gap + baseR;
    paths.push({ layer: 'CUT', points: regularPolyPts(bCx, bCy, baseR, sides), closed: true });
    const tabW = Math.max(10, Math.min(24, baseSide * 0.36));
    const slotT = Math.max(0.8, t - kerf);
    for (let i = 0; i < sides; i++) {
      const aMid = -Math.PI / 2 + ((i + 0.5) / sides) * Math.PI * 2;
      const dist = apothemBase - t * 1.6;
      const sx = bCx + dist * Math.cos(aMid);
      const sy = bCy + dist * Math.sin(aMid);
      const tx = -Math.sin(aMid);
      const ty = Math.cos(aMid);
      const nx = Math.cos(aMid);
      const ny = Math.sin(aMid);
      const hw = tabW * 0.5;
      const ht = slotT * 0.5;
      paths.push({
        layer: 'CUT',
        points: [
          [r3(sx - tx * hw - nx * ht), r3(sy - ty * hw - ny * ht)],
          [r3(sx + tx * hw - nx * ht), r3(sy + ty * hw - ny * ht)],
          [r3(sx + tx * hw + nx * ht), r3(sy + ty * hw + ny * ht)],
          [r3(sx - tx * hw + nx * ht), r3(sy - ty * hw + ny * ht)],
        ],
        closed: true,
      });
    }
    labels.push(`<text x="${bCx.toFixed(1)}" y="${(bCy + 3).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">BASE (${sides}-SIDED)</text>`);

    // 2. Top Cap Lid Polygon (with optional ribbon finial hole)
    const lidCx = bCx + baseR + gap + topR + 6;
    const lidCy = gap + topR + 6;
    paths.push({ layer: 'CUT', points: regularPolyPts(lidCx, lidCy, topR + 4, sides), closed: true });
    if (ribbonHole) {
      paths.push({ layer: 'CUT', points: circlePts(lidCx, lidCy, 3.2), closed: true });
    }
    labels.push(`<text x="${lidCx.toFixed(1)}" y="${(lidCy + topR - 4).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="4.8" font-family="monospace" data-layer="SCORE">TOP CAP</text>`);

    // 3. N Trapezoidal Faceted Side Panels (with bottom mating tab!)
    const rowY = gap + baseR * 2 + gap;
    const colsPerRow = Math.min(sides, 4);
    for (let i = 0; i < sides; i++) {
      const col = i % colsPerRow;
      const row = Math.floor(i / colsPerRow);
      const fx = gap + col * (baseSide + gap);
      const fy = rowY + row * (slantH + t + gap);
      const topInset = (baseSide - topSide) * 0.5;
      const tabL = (baseSide - tabW) * 0.5;
      const trapPts: [number, number][] = [
        [r3(fx + topInset), r3(fy)],
        [r3(fx + topInset + topSide), r3(fy)],
        [r3(fx + baseSide), r3(fy + slantH)],
        [r3(fx + tabL + tabW), r3(fy + slantH)],
        [r3(fx + tabL + tabW), r3(fy + slantH + t)],
        [r3(fx + tabL), r3(fy + slantH + t)],
        [r3(fx + tabL), r3(fy + slantH)],
        [r3(fx), r3(fy + slantH)],
      ];
      paths.push({ layer: 'CUT', points: trapPts, closed: true });

      const fcx = fx + baseSide * 0.5;
      const fcy = fy + slantH * 0.56;
      const cutoutSize = Math.min(topSide * 0.65, slantH * 0.36);
      if (cutoutSize >= 10 && !windowCutout.includes('بدون')) {
        if (windowCutout.includes('قلب') || windowCutout.includes('Heart')) {
          paths.push({ layer: 'CUT', points: heartPts(fcx, fcy, cutoutSize, cutoutSize * 0.94), closed: true });
        } else if (windowCutout.includes('نجمة') || windowCutout.includes('Star')) {
          paths.push({ layer: 'CUT', points: starPts(fcx, fcy, cutoutSize * 0.55, cutoutSize * 0.24, 5), closed: true });
        } else {
          paths.push({ layer: 'CUT', points: archWindowPts(fcx, fcy, cutoutSize * 0.85, cutoutSize * 1.15), closed: true });
        }
      }
      labels.push(`<text x="${fcx.toFixed(1)}" y="${(fy + slantH - 4).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="4.6" font-family="monospace" data-layer="SCORE">FACE ${i + 1}</text>`);
    }

    return buildFinalSvgAndDxf(paths, labels, sides + 2);
  }

  // =========================================================================
  // PART 2: 5 NEW PARAMETRIC CAKE TOPPERS & PICKS
  // =========================================================================

  /**
   * 6. Dual-Line Cake Topper with Top Ornament Accent & Single or Dual Welded Sticks
   */
  static generateDoubleLineCakeTopper(params: Record<string, any>): EngineOutput {
    const line1 = String(params.line1 || 'عيد ميلاد سعيد');
    const line2 = String(params.line2 || 'سارة');
    const fontSpec = TopperAndHoopEngine.resolveFontSpec(params.font);
    const fs1 = Math.max(14, Number(params.fontSize1) || 32);
    const fs2 = Math.max(16, Number(params.fontSize2) || 44);
    const lineGap = Math.max(2, Number(params.lineGap) || 12);
    const offset = Math.max(3, Number(params.offset) || 8);
    const accent = String(params.crownAccent || 'تاج ملكي (Royal Crown)');
    const hasAccent = !accent.includes('بدون');
    const dualSticks = String(params.stickCount || '').includes('عمودين') || String(params.stickCount || '').includes('Dual');
    const stickLen = Math.max(25, Number(params.stickLength) || 90);
    const stickW = Math.max(3, Number(params.stickWidth) || 6.5);
    const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
    const wordSpacing = Math.max(2.0, Number(params.wordSpacing ?? 3.5));

    const accentPadTop = hasAccent ? 28 : 0;
    const bodyW = Math.max(110, Math.min(260, Math.max(line1.length * fs1 * 0.45, line2.length * fs2 * 0.52) + offset * 4));
    const bodyH = fs1 + fs2 + lineGap + offset * 2.8 + accentPadTop;
    const rx = bodyW * 0.5;
    const ry = bodyH * 0.5;

    const paths: VecPath[] = [];
    const extraSvg: string[] = [];

    const cr = Math.min(24, ry * 0.42);
    let outerPoly = roundedRectPts(-rx, -ry, bodyW, bodyH, cr, 10);
    const stickBotY = ry + stickLen;
    if (dualSticks) {
      const dx = Math.min(rx - cr - stickW, Math.max(22, bodyW * 0.28));
      outerPoly = weldStickToClosedPolygon(outerPoly, dx, stickW, stickLen, stickEndType, stickBotY);
      outerPoly = weldStickToClosedPolygon(outerPoly, -dx, stickW, stickLen, stickEndType, stickBotY);
    } else {
      outerPoly = weldStickToClosedPolygon(outerPoly, 0, stickW, stickLen, stickEndType, stickBotY);
    }

    paths.push({ layer: 'CUT', points: outerPoly, closed: true });
    // Inner decorative score frame
    paths.push({
      layer: 'SCORE',
      points: roundedRectPts(-rx + offset * 0.45, -ry + offset * 0.45, bodyW - offset * 0.9, bodyH - offset * 0.9, Math.max(4, cr - 4)),
      closed: true,
    });

    // Optional Top Ornament Accent (cleanly engraved inside upper header — zero floating/severed cuts!)
    if (hasAccent) {
      const ay = -ry + offset * 0.75 + 14;
      if (accent.includes('تاج') || accent.includes('Crown')) {
        paths.push({ layer: 'ENGRAVE', points: crownPts(0, ay, 36, 18, 5), closed: true });
      } else if (accent.includes('قلب') || accent.includes('Heart')) {
        paths.push({ layer: 'ENGRAVE', points: heartPts(-11, ay + 1, 16, 15), closed: true });
        paths.push({ layer: 'ENGRAVE', points: heartPts(11, ay - 1, 20, 18), closed: true });
      } else if (accent.includes('هلال') || accent.includes('Crescent')) {
        paths.push({ layer: 'ENGRAVE', points: crescentPts(-5, ay, 10, 0.52), closed: true });
        paths.push({ layer: 'ENGRAVE', points: starPts(10, ay - 1, 6, 2.7, 5), closed: true });
      } else {
        paths.push({ layer: 'ENGRAVE', points: starPts(-20, ay + 2, 6.5, 3, 5), closed: true });
        paths.push({ layer: 'ENGRAVE', points: starPts(0, ay - 2, 9.5, 4.2, 5), closed: true });
        paths.push({ layer: 'ENGRAVE', points: starPts(20, ay + 2, 6.5, 3, 5), closed: true });
      }
    }

    // Two lines of calligraphy text
    const y1 = -ry + accentPadTop + offset * 1.15 + fs1 * 0.52;
    const y2 = y1 + fs1 * 0.48 + lineGap + fs2 * 0.42;
    const t1 = buildTextSvgAndDxf(line1, params.font, fs1, bodyW - offset * 2.2, fs1 * 1.3, 0, y1, 'ENGRAVE', wordSpacing);
    const t2 = buildTextSvgAndDxf(line2, params.font, fs2, bodyW - offset * 2.2, fs2 * 1.3, 0, y2, 'ENGRAVE', wordSpacing);
    extraSvg.push(t1.svgEl, t2.svgEl);
    paths.push(...t1.dxfPaths, ...t2.dxfPaths);

    return buildFinalSvgAndDxf(paths, extraSvg, 1, fontSpec.googleFamilyParam);
  }

  /**
   * 7. Royal Crown / Crest / Heart / Butterfly Badge Topper (with Watertight Welded Stick)
   */
  static generateCrownBadgeTopper(params: Record<string, any>): EngineOutput {
    const text = String(params.text || 'الأميرة ليان');
    const subText = String(params.subText || '2026');
    const fontSpec = TopperAndHoopEngine.resolveFontSpec(params.font);
    const fontSize = Math.max(14, Number(params.fontSize) || 34);
    const crestShape = String(params.crestShape || 'تاج ملكي (Royal Crown)');
    const W = Math.max(85, Number(params.width) || 165);
    const H = Math.max(70, Number(params.height) || 135);
    const crownPoints = Math.max(3, Math.min(7, Math.round(Number(params.crownPoints) || 5)));
    const addStick = params.addStick === 'نعم' || params.addStick === true;
    const stickLen = Math.max(20, Number(params.stickLength) || 85);
    const stickW = Math.max(3, Number(params.stickWidth) || 6.5);
    const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');

    const paths: VecPath[] = [];
    const extraSvg: string[] = [];

    let outerPts: [number, number][];
    let textCy = 0;
    if (crestShape.includes('درع') || crestShape.includes('Shield')) {
      outerPts = shieldPts(0, 0, W, H);
      textCy = -H * 0.08;
    } else if (crestShape.includes('قلب') || crestShape.includes('Heart')) {
      outerPts = heartPts(0, 0, W, H);
      textCy = -H * 0.1;
    } else if (crestShape.includes('فراشة') || crestShape.includes('Butterfly')) {
      outerPts = butterflyPts(0, 0, W, H);
      textCy = 0;
    } else {
      outerPts = crownPts(0, 0, W, H, crownPoints);
      textCy = H * 0.16;
      const hw = W * 0.5;
      const stepX = W / (crownPoints - 1);
      for (let i = 0; i < crownPoints; i++) {
        const px = -hw + i * stepX;
        const distCenter = Math.abs(i - (crownPoints - 1) / 2) / Math.max(1, (crownPoints - 1) / 2);
        const py = -H * 0.5 * (1 - distCenter * 0.25) + 12;
        paths.push({ layer: 'SCORE', points: circlePts(px, py, 3.2), closed: true });
      }
    }

    const finalOuter = addStick
      ? weldStickToClosedPolygon(outerPts, 0, stickW, stickLen, stickEndType)
      : outerPts;
    paths.push({ layer: 'CUT', points: finalOuter, closed: true });

    const mainT = buildTextSvgAndDxf(text, params.font, fontSize, W * 0.66, H * 0.34, 0, textCy, 'ENGRAVE', 3.5);
    extraSvg.push(mainT.svgEl);
    paths.push(...mainT.dxfPaths);

    if (subText.trim()) {
      const subT = buildTextSvgAndDxf(subText.trim(), params.font, Math.max(11, fontSize * 0.5), W * 0.44, H * 0.2, 0, textCy + fontSize * 0.62, 'SCORE', 2.5);
      extraSvg.push(subT.svgEl);
      paths.push(...subT.dxfPaths);
    }

    return buildFinalSvgAndDxf(paths, extraSvg, 1, fontSpec.googleFamilyParam);
  }

  /**
   * 8. Botanical Wreath & Olive-Branch Name Topper (Watertight Single-Piece Cut + Engraved Leaves)
   */
  static generateWreathFloralTopper(params: Record<string, any>): EngineOutput {
    const text = String(params.text || 'أحمد & سارة');
    const subText = String(params.subText || '');
    const fontSpec = TopperAndHoopEngine.resolveFontSpec(params.font);
    const fontSize = Math.max(14, Number(params.fontSize) || 36);
    const diam = Math.max(100, Number(params.wreathDiameter) || 180);
    const ringT = Math.max(6, Math.min(24, Number(params.ringThickness) || 11));
    const leafStyle = String(params.leafStyle || 'أوراق زيتون (Olive Leaves)');
    const leafPairs = Math.max(6, Math.min(16, Math.round(Number(params.leafPairs) || 10)));
    const addStick = params.addStick === 'نعم' || params.addStick === true;
    const stickLen = Math.max(20, Number(params.stickLength) || 85);
    const stickW = Math.max(3, Number(params.stickWidth) || 6.5);
    const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');

    const R = diam * 0.5;
    const rIn = Math.max(24, R - ringT);
    const rMid = (R + rIn) * 0.5;
    const paths: VecPath[] = [];
    const extraSvg: string[] = [];

    const outerCircle = circlePts(0, 0, R, 72);
    const finalOuter = addStick
      ? weldStickToClosedPolygon(outerCircle, 0, stickW, stickLen, stickEndType)
      : outerCircle;
    paths.push({ layer: 'CUT', points: finalOuter, closed: true });
    paths.push({ layer: 'CUT', points: circlePts(0, 0, rIn, 64), closed: true });

    // Parametric botanical leaves / petals / stars / hearts engraved cleanly along the wreath ring band (zero crossing cuts!)
    const leafL = Math.max(6, Math.min(ringT * 1.15, 18));
    const leafW = Math.min(ringT * 0.65, leafL * 0.52);
    for (let i = 0; i < leafPairs; i++) {
      const frac = (i + 0.5) / leafPairs;
      const angle = -Math.PI * 0.42 + frac * Math.PI * 0.84;
      for (const side of [1, -1]) {
        const a = side === 1 ? angle : Math.PI - angle;
        const bx = rMid * Math.cos(a);
        const by = rMid * Math.sin(a);
        const tangent = a + (side === 1 ? Math.PI * 0.5 : -Math.PI * 0.5);
        const rotateLocal = (pts: [number, number][]) =>
          pts.map(([x, y]) => [
            r3(bx + x * Math.cos(tangent) - y * Math.sin(tangent)),
            r3(by + x * Math.sin(tangent) + y * Math.cos(tangent)),
          ] as [number, number]);

        if (leafStyle.includes('نجوم') || leafStyle.includes('Stars')) {
          paths.push({ layer: 'ENGRAVE', points: starPts(bx, by, leafW * 0.65, leafW * 0.3, 5), closed: true });
        } else if (leafStyle.includes('قلوب') || leafStyle.includes('Hearts')) {
          paths.push({ layer: 'ENGRAVE', points: heartPts(bx, by, leafW * 0.95, leafW * 0.9), closed: true });
        } else if (leafStyle.includes('زهور') || leafStyle.includes('Petals')) {
          paths.push({ layer: 'ENGRAVE', points: rotateLocal(ellipsePts(0, 0, leafW * 0.46, leafL * 0.52, 16)), closed: true });
        } else {
          paths.push({ layer: 'ENGRAVE', points: rotateLocal(leafPts(0, 0, leafW * 0.78, leafL, 12)), closed: true });
        }
      }
    }

    // Center calligraphy name inside inner wreath ring
    const safeW = rIn * 1.66;
    const mainT = buildTextSvgAndDxf(text, params.font, fontSize, safeW, rIn * 0.86, 0, subText.trim() ? -fontSize * 0.22 : 0, 'ENGRAVE', 3.5);
    extraSvg.push(mainT.svgEl);
    paths.push(...mainT.dxfPaths);

    if (subText.trim()) {
      const subT = buildTextSvgAndDxf(subText.trim(), params.font, Math.max(11, fontSize * 0.5), safeW * 0.74, rIn * 0.42, 0, fontSize * 0.52, 'SCORE', 2.5);
      extraSvg.push(subT.svgEl);
      paths.push(...subT.dxfPaths);
    }

    return buildFinalSvgAndDxf(paths, extraSvg, 1, fontSpec.googleFamilyParam);
  }

  /**
   * 9. Milestone Age / Year Number Cake Topper with Banner Name & Welded Stick
   */
  static generateNumberAgeTopper(params: Record<string, any>): EngineOutput {
    const numberText = String(params.numberText || '2026').trim() || '2026';
    const nameText = String(params.nameText || 'مبروك التخرج');
    const fontSpec = TopperAndHoopEngine.resolveFontSpec(params.font);
    const numH = Math.max(36, Number(params.numberHeight) || 68);
    const nameFs = Math.max(14, Number(params.nameFontSize) || 28);
    const accent = String(params.accentStyle || 'تاج مائل (Tilted Crown)');
    const hasAccent = !accent.includes('بدون');
    const offset = Math.max(3, Number(params.offset) || 7);
    const addStick = params.addStick === 'نعم' || params.addStick === true;
    const stickLen = Math.max(25, Number(params.stickLength) || 90);
    const stickW = Math.max(3, Number(params.stickWidth) || 7);
    const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');

    const accentPadTop = hasAccent ? 28 : 0;
    const bannerW = Math.max(110, Math.max(numberText.length * numH * 0.62, nameText.length * nameFs * 0.48) + offset * 4);
    const topBoxH = numH + offset * 1.8;
    const bannerH = nameFs + offset * 2.2;
    const totalH = accentPadTop + topBoxH + bannerH - 2;
    const hw = bannerW * 0.5;
    const topY = -totalH * 0.5;

    const paths: VecPath[] = [];
    const extraSvg: string[] = [];

    // Outer unified plaque seamlessly welded with stick
    const plaquePts = roundedRectPts(-hw, topY, bannerW, totalH, 16, 10);
    const finalPlaque = addStick
      ? weldStickToClosedPolygon(plaquePts, 0, stickW, stickLen, stickEndType)
      : plaquePts;
    paths.push({ layer: 'CUT', points: finalPlaque, closed: true });

    // Banner divider score line
    const divY = topY + accentPadTop + topBoxH - 2;
    paths.push({ layer: 'SCORE', points: [[-hw + 12, divY], [hw - 12, divY]], closed: false });

    // Optional celebration top accent engraved cleanly inside top header
    if (hasAccent) {
      const ay = topY + 16;
      if (accent.includes('تاج') || accent.includes('Crown')) {
        paths.push({ layer: 'ENGRAVE', points: crownPts(0, ay, 34, 18, 5), closed: true });
      } else if (accent.includes('تخرج') || accent.includes('Graduation')) {
        paths.push({
          layer: 'ENGRAVE',
          points: [
            [-22, ay + 1],
            [0, ay - 9],
            [22, ay + 1],
            [12, ay + 6],
            [12, ay + 11],
            [-12, ay + 11],
            [-12, ay + 6],
          ],
          closed: true,
        });
      } else if (accent.includes('بالون') || accent.includes('Balloon')) {
        paths.push({ layer: 'ENGRAVE', points: ellipsePts(-10, ay, 8, 10), closed: true });
        paths.push({ layer: 'ENGRAVE', points: ellipsePts(10, ay - 2, 7, 9), closed: true });
      } else {
        paths.push({ layer: 'ENGRAVE', points: starPts(-22, ay + 1, 7, 3.2, 5), closed: true });
        paths.push({ layer: 'ENGRAVE', points: starPts(0, ay - 2, 9.5, 4.2, 5), closed: true });
        paths.push({ layer: 'ENGRAVE', points: starPts(22, ay + 1, 7, 3.2, 5), closed: true });
      }
    }

    const numRes = buildTextSvgAndDxf(numberText, params.font, numH, bannerW - offset * 2.4, topBoxH * 0.88, 0, topY + accentPadTop + topBoxH * 0.5, 'ENGRAVE', 3.0);
    const nameRes = buildTextSvgAndDxf(nameText, params.font, nameFs, bannerW - offset * 2.4, bannerH * 0.82, 0, divY + bannerH * 0.5, 'ENGRAVE', 3.5);
    extraSvg.push(numRes.svgEl, nameRes.svgEl);
    paths.push(...numRes.dxfPaths, ...nameRes.dxfPaths);

    return buildFinalSvgAndDxf(paths, extraSvg, 1, fontSpec.googleFamilyParam);
  }

  /**
   * 10. Multi-Pick Cupcake Topper Sheet (Batch Array of 8 Selectable Mini Topper Shapes with Welded Sticks!)
   */
  static generateCupcakePickSet(params: Record<string, any>): EngineOutput {
    const text = String(params.text || 'عيد سعيد');
    const fontSpec = TopperAndHoopEngine.resolveFontSpec(params.font);
    const pickShape = String(params.pickShape || 'قلب (Heart)');
    const size = Math.max(28, Math.min(85, Number(params.pickSize) || 46));
    const cols = Math.max(1, Math.min(6, Math.round(Number(params.columns) || 4)));
    const rows = Math.max(1, Math.min(4, Math.round(Number(params.rows) || 2)));
    const spacing = Math.max(3, Number(params.spacing) || 6);
    const stickLen = Math.max(25, Number(params.stickLength) || 48);
    const stickW = Math.max(2.5, Number(params.stickWidth) || 4.5);
    const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
    const textLayer = (String(params.textLayer || 'ENGRAVE') as 'CUT' | 'SCORE' | 'ENGRAVE');

    const paths: VecPath[] = [];
    const extraSvg: string[] = [];

    const buildPickHead = (cx: number, cy: number): [number, number][] => {
      if (pickShape.includes('نجمة') || pickShape.includes('Star')) return starPts(cx, cy, size * 0.52, size * 0.30, 5);
      if (pickShape.includes('تاج') || pickShape.includes('Crown')) return crownPts(cx, cy, size, size * 0.82, 5);
      if (pickShape.includes('هلال') || pickShape.includes('Crescent')) return crescentPts(cx, cy, size * 0.5, 0.52);
      if (pickShape.includes('سحابة') || pickShape.includes('Cloud')) return cloudPts(cx, cy, size * 1.08, size * 0.84);
      if (pickShape.includes('وردة') || pickShape.includes('Scallop')) return scallopedPts(cx, cy, size * 0.5, size * 0.5, 10, 0.14);
      if (pickShape.includes('سداسي') || pickShape.includes('Hexagon')) return regularPolyPts(cx, cy, size * 0.5, 6);
      if (pickShape.includes('دائرة') || pickShape.includes('Circle')) return circlePts(cx, cy, size * 0.5, 40);
      return heartPts(cx, cy, size, size * 0.94);
    };

    // Measure actual welded prototype bounds so multi-row grid spacing is always exact with zero overlap
    const protoWelded = weldStickToClosedPolygon(buildPickHead(0, 0), 0, stickW, stickLen, stickEndType);
    const protoMinX = Math.min(...protoWelded.map((p) => p[0]));
    const protoMaxX = Math.max(...protoWelded.map((p) => p[0]));
    const protoMinY = Math.min(...protoWelded.map((p) => p[1]));
    const protoMaxY = Math.max(...protoWelded.map((p) => p[1]));
    const cellW = (protoMaxX - protoMinX) + spacing;
    const cellH = (protoMaxY - protoMinY) + spacing;

    // Shape-aware text safe box so Arabic/English text sits right inside the widest part of every silhouette
    let textMaxW = size * 0.68;
    let textMaxH = size * 0.36;
    let textOffsetX = 0;
    let textOffsetY = 0;
    if (pickShape.includes('نجمة') || pickShape.includes('Star')) {
      textMaxW = size * 0.48;
      textMaxH = size * 0.24;
      textOffsetY = size * 0.01;
    } else if (pickShape.includes('تاج') || pickShape.includes('Crown')) {
      textMaxW = size * 0.64;
      textMaxH = size * 0.26;
      textOffsetY = size * 0.14;
    } else if (pickShape.includes('قلب') || pickShape.includes('Heart')) {
      textMaxW = size * 0.56;
      textMaxH = size * 0.27;
      textOffsetY = -size * 0.09;
    } else if (pickShape.includes('هلال') || pickShape.includes('Crescent')) {
      textMaxW = size * 0.38;
      textMaxH = size * 0.24;
      textOffsetX = -size * 0.15;
    }

    const fontSize = Math.max(6, size * 0.21);
    const pickWordSpacing = Math.max(1.2, fontSize * 0.24);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = c * cellW - protoMinX;
        const cy = r * cellH - protoMinY;
        const headPts = buildPickHead(cx, cy);
        const weldedPts = weldStickToClosedPolygon(headPts, cx, stickW, stickLen, stickEndType);
        paths.push({ layer: 'CUT', points: weldedPts, closed: true });

        if (text.trim()) {
          const txt = buildTextSvgAndDxf(
            text.trim(),
            params.font,
            fontSize,
            textMaxW,
            textMaxH,
            cx + textOffsetX,
            cy + textOffsetY,
            textLayer,
            pickWordSpacing
          );
          extraSvg.push(txt.svgEl);
          paths.push(...txt.dxfPaths);
        }
      }
    }

    return buildFinalSvgAndDxf(paths, extraSvg, cols * rows, fontSpec.googleFamilyParam);
  }

  // =========================================================================
  // PART 3: 6 NEW PARAMETRIC SHAPES & CRAFT TEMPLATES
  // =========================================================================

  /**
   * 11. Parametric Customizable Shape Library (18 Geometric & Craft Silhouettes + Hollow Frame + Holes + Grid Batch)
   */
  static generateParametricBasicShapes(params: Record<string, any>): EngineOutput {
    const kind = String(params.shapeKind || 'نجمة متعددة الرؤوس (Star)');
    const W = Math.max(20, Number(params.width) || 120);
    const H = Math.max(20, Number(params.height) || 120);
    const pointsOrLobes = Math.max(3, Math.min(24, Math.round(Number(params.pointsOrLobes) || 6)));
    const innerRatio = Math.max(0.2, Math.min(0.85, Number(params.innerRatio) || 0.46));
    const cornerRadius = Math.max(0, Math.min(40, Number(params.cornerRadius) || 10));
    const frameOffset = Math.max(0, Math.min(Math.min(W, H) * 0.35, Number(params.innerFrameOffset) || 0));
    const holeCount = String(params.holeCount || 'ثقب تعليق علوي (1 Top Hole)');
    const holeDiam = Math.max(1.5, Math.min(18, Number(params.holeDiameter) || 4));
    const scoreBorder = params.scoreInnerBorder === 'نعم' || params.scoreInnerBorder === true;
    const gridCols = Math.max(1, Math.min(6, Math.round(Number(params.gridCols) || 1)));
    const gridRows = Math.max(1, Math.min(6, Math.round(Number(params.gridRows) || 1)));
    const gap = 6;

    const buildSingleShape = (cx: number, cy: number, sw: number, sh: number): [number, number][] => {
      const r = Math.min(sw, sh) * 0.5;
      if (kind.includes('نجمة') || kind.includes('Star')) return starPts(cx, cy, r, r * innerRatio, pointsOrLobes);
      if (kind.includes('قلب') || kind.includes('Heart')) return heartPts(cx, cy, sw, sh);
      if (kind.includes('هلال') || kind.includes('Crescent')) return crescentPts(cx, cy, r, innerRatio);
      if (kind.includes('سحابة') || kind.includes('Cloud')) return cloudPts(cx, cy, sw, sh);
      if (kind.includes('وردة') || kind.includes('Scallop')) return scallopedPts(cx, cy, sw * 0.5, sh * 0.5, Math.max(6, pointsOrLobes), Math.max(0.08, (1 - innerRatio) * 0.35));
      if (kind.includes('درع') || kind.includes('Shield')) return shieldPts(cx, cy, sw, sh);
      if (kind.includes('معين') || kind.includes('Diamond')) {
        return [[cx, cy - sh * 0.5], [cx + sw * 0.5, cy], [cx, cy + sh * 0.5], [cx - sw * 0.5, cy]];
      }
      if (kind.includes('مضلع') || kind.includes('Polygon')) return regularPolyPts(cx, cy, r, pointsOrLobes);
      if (kind.includes('قطرة') || kind.includes('Teardrop')) return teardropPts(cx, cy, sw, sh);
      if (kind.includes('تذكرة') || kind.includes('Ticket')) return ticketBadgePts(cx, cy, sw, sh, Math.max(6, cornerRadius));
      if (kind.includes('شريط') || kind.includes('Ribbon')) return ribbonBannerPts(cx, cy, sw, sh);
      if (kind.includes('فراشة') || kind.includes('Butterfly')) return butterflyPts(cx, cy, sw, sh);
      if (kind.includes('ورقة') || kind.includes('Leaf')) return leafPts(cx, cy, sw, sh);
      if (kind.includes('مفتاح') || kind.includes('Key')) return keySilhouettePts(cx, cy, sw, sh);
      if (kind.includes('تاج') || kind.includes('Crown')) return crownPts(cx, cy, sw, sh, Math.max(3, Math.min(7, pointsOrLobes)));
      if (kind.includes('سهم') || kind.includes('Arrow')) return arrowPts(cx, cy, sw, sh);
      if (kind.includes('قوس') || kind.includes('Arch')) return archWindowPts(cx, cy, sw, sh);
      if (kind.includes('فقاعة') || kind.includes('Bubble')) return speechBubblePts(cx, cy, sw, sh);
      return roundedRectPts(cx - sw * 0.5, cy - sh * 0.5, sw, sh, cornerRadius);
    };

    const paths: VecPath[] = [];
    for (let gr = 0; gr < gridRows; gr++) {
      for (let gc = 0; gc < gridCols; gc++) {
        const cx = gc * (W + gap) + W * 0.5;
        const cy = gr * (H + gap) + H * 0.5;
        const outerPoly = buildSingleShape(cx, cy, W, H);
        paths.push({ layer: 'CUT', points: outerPoly, closed: true });

        let innerPoly: [number, number][] | null = null;
        if (frameOffset >= 3 && W - frameOffset * 2 >= 14 && H - frameOffset * 2 >= 14) {
          innerPoly = buildSingleShape(cx, cy, W - frameOffset * 2, H - frameOffset * 2);
          paths.push({ layer: 'CUT', points: innerPoly, closed: true });
        }
        if (scoreBorder && W >= 24 && H >= 24) {
          const inset = Math.max(4, Math.min(10, Math.min(W, H) * 0.08));
          paths.push({ layer: 'SCORE', points: buildSingleShape(cx, cy, W - inset * 2, H - inset * 2), closed: true });
        }

        const hr = holeDiam * 0.5;
        const [shapeCx, shapeCy] = polygonCentroid(outerPoly);
        const holeEdgeGap = Math.max(1.5, Math.min(3.5, Math.min(W, H) * 0.025));

        const addAnchoredHole = (tx: number, ty: number) => {
          const safe = anchorPointInsideShape(tx, ty, shapeCx, shapeCy, hr, outerPoly, innerPoly, holeEdgeGap);
          if (safe) {
            paths.push({ layer: 'CUT', points: circlePts(safe[0], safe[1], hr, 24), closed: true });
          }
        };

        if (holeCount.includes('1') || holeCount.includes('علوي')) {
          addAnchoredHole(shapeCx, cy - H * 0.5 + hr + 5);
        } else if (holeCount.includes('2')) {
          addAnchoredHole(shapeCx - W * 0.28, cy - H * 0.34);
          addAnchoredHole(shapeCx + W * 0.28, cy - H * 0.34);
        } else if (holeCount.includes('4')) {
          if (innerPoly) {
            const bandHoles = distributeFeaturesInFrameBand(4, shapeCx, shapeCy, outerPoly, innerPoly, hr, holeEdgeGap, -Math.PI * 0.75);
            for (const bh of bandHoles) {
              paths.push({ layer: 'CUT', points: circlePts(bh.cx, bh.cy, bh.r, 24), closed: true });
            }
          } else {
            const angles = [-Math.PI * 0.75, -Math.PI * 0.25, Math.PI * 0.25, Math.PI * 0.75];
            for (const a of angles) {
              const hits = rayPolygonDistances(shapeCx, shapeCy, a, outerPoly);
              if (hits.length > 0) {
                const dist = Math.max(0, hits[hits.length - 1] - hr - Math.max(holeEdgeGap, Math.min(W, H) * 0.06));
                addAnchoredHole(shapeCx + Math.cos(a) * dist, shapeCy + Math.sin(a) * dist);
              }
            }
          }
        }
      }
    }

    return buildFinalSvgAndDxf(paths, [], gridCols * gridRows);
  }

  /**
   * 12. Ornate Parametric Decorative Frame / Photo & Mirror Border (with optional Easel Stand)
   */
  static generateDecorativeFrameBorder(params: Record<string, any>): EngineOutput {
    const style = String(params.frameStyle || 'قوس أندلسي (Arch Frame)');
    const W = Math.max(70, Number(params.outerWidth) || 180);
    const H = Math.max(70, Number(params.outerHeight) || 230);
    const border = Math.max(8, Math.min(Math.min(W, H) * 0.36, Number(params.borderWidth) || 24));
    const accent = String(params.cornerAccent || 'إطار حفر مزدوج (Double Score Trim)');
    const addStand = params.addBackStandSlot === 'نعم' || params.addBackStandSlot === true;
    const hangHoles = Math.max(0, Math.min(2, Math.round(Number(params.hangingHoles) || 1)));

    const paths: VecPath[] = [];
    const labels: string[] = [];
    const cx = W * 0.5;
    const cy = H * 0.5;
    const iw = Math.max(20, W - border * 2);
    const ih = Math.max(20, H - border * 2);

    const makeLoop = (sw: number, sh: number): [number, number][] => {
      if (style.includes('بيضاوي') || style.includes('Oval')) return ellipsePts(cx, cy, sw * 0.5, sh * 0.5, 64);
      if (style.includes('قوس') || style.includes('Arch')) return archWindowPts(cx, cy, sw, sh, 32);
      if (style.includes('مقعرة') || style.includes('Baroque')) return ticketBadgePts(cx, cy, sw, sh, Math.min(20, sw * 0.12));
      if (style.includes('ثماني') || style.includes('Octagon')) return regularPolyPts(cx, cy, Math.min(sw, sh) * 0.5, 8, Math.PI / 8);
      if (style.includes('قلب') || style.includes('Heart')) return heartPts(cx, cy, sw, sh);
      return roundedRectPts(cx - sw * 0.5, cy - sh * 0.5, sw, sh, 8);
    };

    const outerLoop = makeLoop(W, H);
    const innerLoop = makeLoop(iw, ih);
    paths.push({ layer: 'CUT', points: outerLoop, closed: true });
    paths.push({ layer: 'CUT', points: innerLoop, closed: true });

    const accentCount = Math.max(4, Math.min(24, Math.round(Number(params.accentCount) || 4)));
    const frameEdgeGap = Math.max(1.8, Math.min(4.0, border * 0.14));

    if (accent.includes('مزدوج') || accent.includes('Score')) {
      paths.push({ layer: 'SCORE', points: makeLoop(W - border * 0.65, H - border * 0.65), closed: true });
      paths.push({ layer: 'SCORE', points: makeLoop(W - border * 1.35, H - border * 1.35), closed: true });
    } else if (accent.includes('نجمات') || accent.includes('Stars')) {
      const desiredR = Math.min(border * 0.34, 8);
      const startAngle = accentCount === 4 ? -Math.PI * 0.75 : -Math.PI * 0.5;
      const placed = distributeFeaturesInFrameBand(accentCount, cx, cy, outerLoop, innerLoop, desiredR, frameEdgeGap, startAngle);
      for (const p of placed) {
        paths.push({ layer: 'CUT', points: starPts(p.cx, p.cy, p.r, p.r * 0.44, 6), closed: true });
      }
    } else if (accent.includes('ثقوب') || accent.includes('Circles')) {
      const desiredR = Math.min(border * 0.28, 6);
      const startAngle = accentCount === 4 ? -Math.PI * 0.75 : -Math.PI * 0.5;
      const placed = distributeFeaturesInFrameBand(accentCount, cx, cy, outerLoop, innerLoop, desiredR, frameEdgeGap, startAngle);
      for (const p of placed) {
        paths.push({ layer: 'CUT', points: circlePts(p.cx, p.cy, p.r, 24), closed: true });
      }
    }

    const hangR = Math.min(2.5, Math.max(1.5, border * 0.18));
    if (hangHoles === 1) {
      const safe = anchorPointInsideShape(cx, border * 0.5, cx, cy, hangR, outerLoop, innerLoop, frameEdgeGap);
      if (safe) paths.push({ layer: 'CUT', points: circlePts(safe[0], safe[1], hangR, 20), closed: true });
    } else if (hangHoles === 2) {
      const leftSafe = anchorPointInsideShape(cx - iw * 0.32, border * 0.5, cx, cy, hangR, outerLoop, innerLoop, frameEdgeGap);
      const rightSafe = anchorPointInsideShape(cx + iw * 0.32, border * 0.5, cx, cy, hangR, outerLoop, innerLoop, frameEdgeGap);
      if (leftSafe) paths.push({ layer: 'CUT', points: circlePts(leftSafe[0], leftSafe[1], hangR, 20), closed: true });
      if (rightSafe) paths.push({ layer: 'CUT', points: circlePts(rightSafe[0], rightSafe[1], hangR, 20), closed: true });
    }

    let partsCount = 1;
    if (addStand) {
      // Slotted tabletop base + support foot next to the frame
      const standX = W + 10;
      const baseW = Math.max(60, W * 0.68);
      const baseD = Math.max(40, H * 0.24);
      paths.push({ layer: 'CUT', points: roundedRectPts(standX, 0, baseW, baseD, 6), closed: true });
      paths.push({ layer: 'CUT', points: rectPts(standX + baseW * 0.2, baseD * 0.42, baseW * 0.6, 3.1), closed: true });
      labels.push(`<text x="${(standX + baseW * 0.5).toFixed(1)}" y="${(baseD - 4).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">FRAME STAND BASE</text>`);
      partsCount = 2;
    }

    return buildFinalSvgAndDxf(paths, labels, partsCount);
  }

  /**
   * 13. Parametric Laser Coaster Set Generator (5 Shapes × 6 Geometric Motifs + Optional Holder)
   */
  static generateCoasterSetGenerator(params: Record<string, any>): EngineOutput {
    const shape = String(params.coasterShape || 'دائري (Circle)');
    const D = Math.max(65, Math.min(140, Number(params.diameter) || 96));
    const motif = String(params.patternMode || 'أشعة شمسية (Sunburst)');
    const density = Math.max(4, Math.min(16, Math.round(Number(params.patternDensity) || 10)));
    const rim = Math.max(4, Math.min(20, Number(params.rimWidth) || 8));
    const count = Math.max(1, Math.min(6, Math.round(Number(params.count) || 4)));
    const includeHolder = params.includeHolder === 'نعم' || params.includeHolder === true;

    const R = D * 0.5;
    const innerR = Math.max(12, R - rim);
    const gap = 6;
    const cols = Math.min(count, 3);
    const paths: VecPath[] = [];
    const labels: string[] = [];

    const makeCoasterOuter = (cx: number, cy: number, rad: number): [number, number][] => {
      if (shape.includes('سداسي') || shape.includes('Hexagon')) return regularPolyPts(cx, cy, rad, 6);
      if (shape.includes('مثمن') || shape.includes('Octagon')) return regularPolyPts(cx, cy, rad, 8, Math.PI / 8);
      if (shape.includes('مربع') || shape.includes('Squircle')) return roundedRectPts(cx - rad, cy - rad, rad * 2, rad * 2, rad * 0.34, 8);
      if (shape.includes('وردة') || shape.includes('Scallop')) return scallopedPts(cx, cy, rad, rad, 12, 0.12);
      return circlePts(cx, cy, rad, 56);
    };

    let maxY = 0;
    for (let idx = 0; idx < count; idx++) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = col * (D + gap) + R;
      const cy = row * (D + gap) + R;
      maxY = Math.max(maxY, cy + R);

      const outerPoly = makeCoasterOuter(cx, cy, R);
      const innerPoly = makeCoasterOuter(cx, cy, innerR);
      paths.push({ layer: 'CUT', points: outerPoly, closed: true });
      paths.push({ layer: 'SCORE', points: innerPoly, closed: true });

      // Compute safe inscribed radius inside the ACTUAL coaster shape (prevents overflow on Hex/Octagon/Scallop)
      const safeCoasterR = Math.max(8, minDistToPolygon(cx, cy, innerPoly));

      if (motif.includes('دوائر') || motif.includes('Concentric')) {
        const rings = Math.max(3, Math.min(8, Math.round(density * 0.5)));
        for (let k = 1; k <= rings; k++) {
          paths.push({ layer: k % 2 === 0 ? 'CUT' : 'SCORE', points: circlePts(cx, cy, (safeCoasterR * k) / (rings + 1), 40), closed: true });
        }
      } else if (motif.includes('أشعة') || motif.includes('Sunburst')) {
        const rays = Math.max(6, density);
        for (let k = 0; k < rays; k++) {
          const a = (k / rays) * Math.PI * 2;
          const hits = rayPolygonDistances(cx, cy, a, innerPoly);
          const maxLen = hits.length > 0 ? hits[0] * 0.92 : safeCoasterR * 0.92;
          const x1 = cx + Math.min(safeCoasterR * 0.25, maxLen * 0.3) * Math.cos(a);
          const y1 = cy + Math.min(safeCoasterR * 0.25, maxLen * 0.3) * Math.sin(a);
          const x2 = cx + maxLen * Math.cos(a);
          const y2 = cy + maxLen * Math.sin(a);
          paths.push({ layer: 'SCORE', points: [[r3(x1), r3(y1)], [r3(x2), r3(y2)]], closed: false });
        }
        paths.push({ layer: 'CUT', points: starPts(cx, cy, safeCoasterR * 0.42, safeCoasterR * 0.2, rays), closed: true });
      } else if (motif.includes('نحل') || motif.includes('Honeycomb')) {
        const cellR = Math.max(5.5, (safeCoasterR * 1.4) / Math.max(4, density * 0.55));
        const dx = cellR * 1.65;
        const dy = cellR * Math.sqrt(3) * 0.95;
        for (let gy = -5; gy <= 5; gy++) {
          for (let gx = -5; gx <= 5; gx++) {
            const hx = cx + gx * dx;
            const hy = cy + gy * dy + (Math.abs(gx) % 2 === 1 ? dy * 0.5 : 0);
            if (isCircleStrictlyInShape(hx, hy, cellR * 0.78, innerPoly, null, 1.5)) {
              paths.push({ layer: 'CUT', points: regularPolyPts(hx, hy, cellR * 0.78, 6, 0), closed: true });
            }
          }
        }
      } else if (motif.includes('موج') || motif.includes('Waves')) {
        const lines = Math.max(4, Math.min(10, Math.round(density * 0.6)));
        for (let l = 0; l < lines; l++) {
          const yOff = -safeCoasterR * 0.72 + (l / Math.max(1, lines - 1)) * (safeCoasterR * 1.44);
          const chord = Math.sqrt(Math.max(0, safeCoasterR * safeCoasterR - yOff * yOff)) * 0.9;
          if (chord < 8) continue;
          const pts: [number, number][] = [];
          for (let s = 0; s <= 24; s++) {
            const u = s / 24;
            pts.push([r3(cx - chord + u * chord * 2), r3(cy + yOff + Math.sin(u * Math.PI * 4) * Math.min(3.5, safeCoasterR * 0.1))]);
          }
          paths.push({ layer: 'SCORE', points: pts, closed: false });
        }
      } else if (motif.includes('شبكي') || motif.includes('Lattice')) {
        const step = Math.max(8, (safeCoasterR * 2) / Math.max(4, density * 0.65));
        for (let k = -safeCoasterR + step * 0.6; k < safeCoasterR; k += step) {
          const span = Math.sqrt(Math.max(0, safeCoasterR * safeCoasterR - k * k)) * 0.92;
          paths.push({ layer: 'SCORE', points: [[r3(cx - span), r3(cy + k)], [r3(cx + span), r3(cy + k)]], closed: false });
          paths.push({ layer: 'SCORE', points: [[r3(cx + k), r3(cy - span)], [r3(cx + k), r3(cy + span)]], closed: false });
        }
      }
    }

    let partsCount = count;
    if (includeHolder) {
      const hy = maxY + gap + 4;
      const baseD = D + 18;
      const bCx = baseD * 0.5;
      const bCy = hy + baseD * 0.5;
      paths.push({ layer: 'CUT', points: circlePts(bCx, bCy, baseD * 0.5, 64), closed: true });
      // 4 tangentially oriented perimeter holder pillar mortise slots safely inside rim
      const slotRad = R + 3.2;
      const slotHalfTang = 5;
      const slotHalfNorm = 1.5;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const tx = -sinA;
        const ty = cosA;
        const sx = bCx + slotRad * cosA;
        const sy = bCy + slotRad * sinA;
        const slotPts: [number, number][] = [
          [r3(sx - tx * slotHalfTang - cosA * slotHalfNorm), r3(sy - ty * slotHalfTang - sinA * slotHalfNorm)],
          [r3(sx + tx * slotHalfTang - cosA * slotHalfNorm), r3(sy + ty * slotHalfTang - sinA * slotHalfNorm)],
          [r3(sx + tx * slotHalfTang + cosA * slotHalfNorm), r3(sy + ty * slotHalfTang + sinA * slotHalfNorm)],
          [r3(sx - tx * slotHalfTang + cosA * slotHalfNorm), r3(sy - ty * slotHalfTang + sinA * slotHalfNorm)],
        ];
        paths.push({ layer: 'CUT', points: slotPts, closed: true });
      }
      labels.push(`<text x="${bCx.toFixed(1)}" y="${(bCy + 3).toFixed(1)}" text-anchor="middle" fill="#38bdf8" font-size="5" font-family="monospace" data-layer="SCORE">HOLDER BASE</text>`);
      // 4 side retaining pillars
      const pillarH = Math.max(24, count * 4.5 + 10);
      for (let i = 0; i < 4; i++) {
        const px = baseD + gap + i * 20;
        paths.push({ layer: 'CUT', points: roundedRectPts(px, hy, 14, pillarH, 3), closed: true });
      }
      partsCount += 5;
    }

    return buildFinalSvgAndDxf(paths, labels, partsCount);
  }

  /**
   * 14. Custom Keychain & Bag Tag Generator (8 Silhouettes + Custom Arabic/English Text + Batch Copies)
   */
  static generateKeychainBadgeBuilder(params: Record<string, any>): EngineOutput {
    const text = String(params.text || 'أحمد');
    const fontSpec = TopperAndHoopEngine.resolveFontSpec(params.font);
    const fontSize = Math.max(9, Number(params.fontSize) || 18);
    const badgeShape = String(params.badgeShape || 'كبسولة ناعمة (Pill Tag)');
    const W = Math.max(32, Math.min(140, Number(params.width) || 68));
    const H = Math.max(20, Math.min(110, Number(params.height) || 34));
    const ringDiam = Math.max(2.5, Math.min(10, Number(params.ringHoleDiameter) || 4.5));
    const tabPos = String(params.ringTabPosition || 'يسار (Left Side)');
    const borderScore = params.borderScore === 'نعم' || params.borderScore === true;
    const copies = Math.max(1, Math.min(8, Math.round(Number(params.copies) || 2)));

    const gap = 6;
    const cols = Math.min(copies, 4);
    const paths: VecPath[] = [];
    const extraSvg: string[] = [];

    const makeTagPts = (cx: number, cy: number, sw: number, sh: number): [number, number][] => {
      if (badgeShape.includes('قلب') || badgeShape.includes('Heart')) return heartPts(cx, cy, sw, sh);
      if (badgeShape.includes('نجمة') || badgeShape.includes('Star')) return starPts(cx, cy, Math.min(sw, sh) * 0.5, Math.min(sw, sh) * 0.25, 5);
      if (badgeShape.includes('درع') || badgeShape.includes('Shield')) return shieldPts(cx, cy, sw, sh);
      if (badgeShape.includes('سداسي') || badgeShape.includes('Hexagon')) return regularPolyPts(cx, cy, Math.min(sw, sh) * 0.5, 6);
      if (badgeShape.includes('قوس') || badgeShape.includes('Arch')) return archWindowPts(cx, cy, sw, sh);
      if (badgeShape.includes('مائل') || badgeShape.includes('Luggage')) {
        const hw = sw * 0.5;
        const hh = sh * 0.5;
        const ch = Math.min(hh * 0.65, 10);
        return [
          [cx - hw + ch, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh],
          [cx - hw + ch, cy + hh], [cx - hw, cy + hh - ch], [cx - hw, cy - hh + ch],
        ];
      }
      return roundedRectPts(cx - sw * 0.5, cy - sh * 0.5, sw, sh, Math.min(sw, sh) * 0.45, 8);
    };

    for (let i = 0; i < copies; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = col * (W + gap) + W * 0.5;
      const cy = row * (H + gap) + H * 0.5;

      paths.push({ layer: 'CUT', points: makeTagPts(cx, cy, W, H), closed: true });
      if (borderScore && W > 18 && H > 14) {
        paths.push({ layer: 'SCORE', points: makeTagPts(cx, cy, W - 6, H - 6), closed: true });
      }

      const hr = ringDiam * 0.5;
      let hx = cx - W * 0.5 + hr + 4.5;
      let hy = cy;
      let textShiftX = hr + 2;
      if (tabPos.includes('يمين') || tabPos.includes('Right')) {
        hx = cx + W * 0.5 - hr - 4.5;
        textShiftX = -(hr + 2);
      } else if (tabPos.includes('أعلى') || tabPos.includes('Top')) {
        hx = cx;
        hy = cy - H * 0.5 + hr + 4;
        textShiftX = 0;
      }
      paths.push({ layer: 'CUT', points: circlePts(hx, hy, hr, 24), closed: true });

      const txt = buildTextSvgAndDxf(
        text,
        params.font,
        fontSize,
        W - ringDiam - 14,
        H * 0.65,
        cx + textShiftX * 0.5,
        tabPos.includes('أعلى') ? cy + hr * 0.6 : cy,
        'ENGRAVE',
        2.5
      );
      extraSvg.push(txt.svgEl);
      paths.push(...txt.dxfPaths);
    }

    return buildFinalSvgAndDxf(paths, extraSvg, copies, fontSpec.googleFamilyParam);
  }

  /**
   * 15. Parametric Laser Bookmark Template (6 Top Profiles × 5 Cutout Motifs + Text + Tassel Hole)
   */
  static generateBookmarkTemplate(params: Record<string, any>): EngineOutput {
    const text = String(params.text || 'اقرأ لترتقي');
    const fontSpec = TopperAndHoopEngine.resolveFontSpec(params.font);
    const fontSize = Math.max(9, Number(params.fontSize) || 16);
    const W = Math.max(30, Math.min(80, Number(params.width) || 48));
    const H = Math.max(100, Math.min(240, Number(params.height) || 165));
    const topProfile = String(params.topProfile || 'قوس إسلامي (Islamic Arch)');
    const motif = String(params.cutoutMotif || 'نجمة وهلال (Crescent & Star)');
    const holeDiam = Math.max(2.5, Math.min(10, Number(params.tasselHoleDiameter) || 5));
    const copies = Math.max(1, Math.min(6, Math.round(Number(params.copies) || 2)));

    const gap = 7;
    const paths: VecPath[] = [];
    const extraSvg: string[] = [];

    for (let i = 0; i < copies; i++) {
      const ox = i * (W + gap);
      const cx = ox + W * 0.5;
      const cy = H * 0.5;

      let outer: [number, number][];
      if (topProfile.includes('تاج') || topProfile.includes('Crown')) {
        outer = [
          [ox, H - 5], [ox, 18], [ox + W * 0.2, 4], [ox + W * 0.35, 14],
          [cx, 0], [ox + W * 0.65, 14], [ox + W * 0.8, 4], [ox + W, 18],
          [ox + W, H - 5], [ox + W - 5, H], [ox + 5, H],
        ];
      } else if (topProfile.includes('مثلث') || topProfile.includes('Pointed')) {
        outer = [[ox, H - 5], [ox, 20], [cx, 0], [ox + W, 20], [ox + W, H - 5], [ox + W - 5, H], [ox + 5, H]];
      } else if (topProfile.includes('مقصوص') || topProfile.includes('Chamfer')) {
        outer = [[ox, H - 8], [ox, 10], [ox + 10, 0], [ox + W - 10, 0], [ox + W, 10], [ox + W, H - 8], [ox + W - 8, H], [ox + 8, H]];
      } else if (topProfile.includes('دائري') || topProfile.includes('Rounded')) {
        outer = roundedRectPts(ox, 0, W, H, W * 0.45, 10);
      } else {
        outer = archWindowPts(cx, cy, W, H, 28);
      }
      paths.push({ layer: 'CUT', points: outer, closed: true });
      paths.push({ layer: 'SCORE', points: roundedRectPts(ox + 4, 24, W - 8, H - 30, 4), closed: true });

      // Tassel hole near top
      paths.push({ layer: 'CUT', points: circlePts(cx, 15, holeDiam * 0.5, 24), closed: true });

      // Decorative cutout motif in upper-middle section
      const my = 48;
      const ms = Math.min(W * 0.56, 26);
      if (!motif.includes('بدون')) {
        if (motif.includes('قلب') || motif.includes('Heart')) {
          paths.push({ layer: 'CUT', points: heartPts(cx, my, ms, ms * 0.92), closed: true });
        } else if (motif.includes('أوراق') || motif.includes('Leaf')) {
          paths.push({ layer: 'CUT', points: leafPts(cx, my, ms * 0.65, ms * 1.25), closed: true });
        } else if (motif.includes('معيني') || motif.includes('Diamond')) {
          paths.push({
            layer: 'CUT',
            points: [[cx, my - ms * 0.6], [cx + ms * 0.5, my], [cx, my + ms * 0.6], [cx - ms * 0.5, my]],
            closed: true,
          });
        } else {
          paths.push({ layer: 'CUT', points: crescentPts(cx - 2, my, ms * 0.48, 0.52), closed: true });
          paths.push({ layer: 'CUT', points: starPts(cx + ms * 0.34, my - 2, ms * 0.22, ms * 0.1, 5), closed: true });
        }
      }

      if (text.trim()) {
        const txt = buildTextSvgAndDxf(text.trim(), params.font, fontSize, W - 12, H * 0.32, cx, H * 0.66, 'ENGRAVE', 2.2);
        extraSvg.push(txt.svgEl);
        paths.push(...txt.dxfPaths);
      }
    }

    return buildFinalSvgAndDxf(paths, extraSvg, copies, fontSpec.googleFamilyParam);
  }

  /**
   * 16. Parametric Wall Clock Dial Generator (5 Outer Rim Styles + Quartz Center Bore + Hour Markers)
   */
  static generateWallClockDial(params: Record<string, any>): EngineOutput {
    const outerShape = String(params.outerShape || 'دائري كلاسيكي (Classic Circle)');
    const D = Math.max(120, Math.min(480, Number(params.diameter) || 260));
    const shaftHole = Math.max(6, Math.min(18, Number(params.centerShaftHole) || 8.5));
    const markerStyle = String(params.markerStyle || 'شرطات هندسية (Geometric Ticks)');
    const innerStyle = String(params.innerRingStyle || 'مفرغ بالأشعة (Openwork Spokes)');
    const spokesCount = Math.max(4, Math.min(12, Math.round(Number(params.spokesCount) || 6)));

    const R = D * 0.5;
    const paths: VecPath[] = [];
    const extraSvg: string[] = [];

    // Outer clock silhouette
    if (outerShape.includes('مثمن') || outerShape.includes('Octagon')) {
      paths.push({ layer: 'CUT', points: regularPolyPts(0, 0, R, 8, Math.PI / 8), closed: true });
    } else if (outerShape.includes('سداسي') || outerShape.includes('Hexagon')) {
      paths.push({ layer: 'CUT', points: regularPolyPts(0, 0, R, 6), closed: true });
    } else if (outerShape.includes('وردة') || outerShape.includes('Scallop')) {
      paths.push({ layer: 'CUT', points: scallopedPts(0, 0, R, R, 12, 0.08), closed: true });
    } else if (outerShape.includes('تروس') || outerShape.includes('Gear')) {
      const teeth = 24;
      const pts: [number, number][] = [];
      for (let i = 0; i < teeth; i++) {
        const a0 = (i / teeth) * Math.PI * 2;
        const da = (Math.PI * 2) / teeth;
        const rIn = R - 8;
        pts.push(
          [r3(rIn * Math.cos(a0)), r3(rIn * Math.sin(a0))],
          [r3(R * Math.cos(a0 + da * 0.2)), r3(R * Math.sin(a0 + da * 0.2))],
          [r3(R * Math.cos(a0 + da * 0.55)), r3(R * Math.sin(a0 + da * 0.55))],
          [r3(rIn * Math.cos(a0 + da * 0.75)), r3(rIn * Math.sin(a0 + da * 0.75))]
        );
      }
      paths.push({ layer: 'CUT', points: pts, closed: true });
    } else {
      paths.push({ layer: 'CUT', points: circlePts(0, 0, R, 72), closed: true });
    }

    // Center quartz clock-mechanism shaft hole + inner hub score ring
    paths.push({ layer: 'CUT', points: circlePts(0, 0, shaftHole * 0.5, 32), closed: true });
    const hubR = Math.max(shaftHole * 1.4, R * 0.16);
    paths.push({ layer: 'SCORE', points: circlePts(0, 0, hubR, 40), closed: true });

    // Optional openwork spoke cutouts between hubR and chapter ring
    const chapterInnerR = R * 0.68;
    if (innerStyle.includes('مفرغ') || innerStyle.includes('Spokes')) {
      const spokeGapAngle = Math.min(0.18, (Math.PI * 2) / (spokesCount * 4.5));
      for (let i = 0; i < spokesCount; i++) {
        const aStart = (i / spokesCount) * Math.PI * 2 + spokeGapAngle;
        const aEnd = ((i + 1) / spokesCount) * Math.PI * 2 - spokeGapAngle;
        if (aEnd <= aStart + 0.05) continue;
        const sector: [number, number][] = [];
        const steps = 10;
        for (let s = 0; s <= steps; s++) {
          const a = aStart + (aEnd - aStart) * (s / steps);
          sector.push([r3(chapterInnerR * Math.cos(a)), r3(chapterInnerR * Math.sin(a))]);
        }
        for (let s = steps; s >= 0; s--) {
          const a = aStart + (aEnd - aStart) * (s / steps);
          sector.push([r3((hubR + 5) * Math.cos(a)), r3((hubR + 5) * Math.sin(a))]);
        }
        paths.push({ layer: 'CUT', points: sector, closed: true });
      }
    } else if (innerStyle.includes('حلقات') || innerStyle.includes('Concentric')) {
      paths.push({ layer: 'SCORE', points: circlePts(0, 0, R * 0.42, 48), closed: true });
      paths.push({ layer: 'SCORE', points: circlePts(0, 0, chapterInnerR, 56), closed: true });
    }

    // 12 Hour Markers around chapter ring
    const markerR = R * 0.81;
    const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    for (let h = 0; h < 12; h++) {
      const a = -Math.PI / 2 + (h / 12) * Math.PI * 2;
      const isQuarter = h % 3 === 0;
      const mx = markerR * Math.cos(a);
      const my = markerR * Math.sin(a);

      if (markerStyle.includes('دوائر') || markerStyle.includes('Circles')) {
        paths.push({ layer: 'CUT', points: circlePts(mx, my, isQuarter ? R * 0.048 : R * 0.028, 24), closed: true });
      } else if (markerStyle.includes('نجوم') || markerStyle.includes('Stars')) {
        paths.push({ layer: 'CUT', points: starPts(mx, my, isQuarter ? R * 0.058 : R * 0.036, isQuarter ? R * 0.025 : R * 0.016, 5), closed: true });
      } else if (markerStyle.includes('رومانية') || markerStyle.includes('Roman') || markerStyle.includes('أرقام')) {
        const label = markerStyle.includes('رومانية') || markerStyle.includes('Roman') ? roman[h] : String(h === 0 ? 12 : h);
        const fs = isQuarter ? R * 0.14 : R * 0.105;
        extraSvg.push(
          `<text x="${mx.toFixed(2)}" y="${(my + fs * 0.35).toFixed(2)}" text-anchor="middle" fill="#f59e0b" stroke="#f59e0b" stroke-width="0.35px" font-size="${fs.toFixed(1)}" font-family="serif" font-weight="700" data-layer="ENGRAVE">${label}</text>`
        );
      } else {
        // Geometric radial tick slots
        const len = isQuarter ? R * 0.13 : R * 0.075;
        const wTick = isQuarter ? Math.max(3, R * 0.026) : Math.max(1.8, R * 0.015);
        const nx = Math.cos(a);
        const ny = Math.sin(a);
        const tx = -ny;
        const ty = nx;
        const p1x = (markerR - len * 0.5) * nx;
        const p1y = (markerR - len * 0.5) * ny;
        const p2x = (markerR + len * 0.5) * nx;
        const p2y = (markerR + len * 0.5) * ny;
        paths.push({
          layer: 'CUT',
          points: [
            [r3(p1x - tx * wTick * 0.5), r3(p1y - ty * wTick * 0.5)],
            [r3(p2x - tx * wTick * 0.5), r3(p2y - ty * wTick * 0.5)],
            [r3(p2x + tx * wTick * 0.5), r3(p2y + ty * wTick * 0.5)],
            [r3(p1x + tx * wTick * 0.5), r3(p1y + ty * wTick * 0.5)],
          ],
          closed: true,
        });
      }
    }

    return buildFinalSvgAndDxf(paths, extraSvg, 1);
  }
}
