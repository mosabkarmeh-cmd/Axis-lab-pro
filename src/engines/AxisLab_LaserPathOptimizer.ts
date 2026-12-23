export type Pt2D = [number, number];

export interface LaserOptimizablePolyline {
  layer: string;
  closed: boolean;
  points: Pt2D[];
  /** Optional per-vertex DXF R12 bulge factors (group code 42) aligned with points */
  bulges?: number[];
}

export interface LaserPathOptimizationOptions {
  /** Ramer-Douglas-Peucker simplification tolerance in mm (0 = disabled) */
  simplifyToleranceMm?: number;
  /** Fit circular arcs into DXF R12 POLYLINE VERTEX bulge (group code 42) */
  enableArcFitting?: boolean;
  /** Max chord deviation for arc fitting in mm */
  arcFitToleranceMm?: number;
  /** Total laser kerf width in mm (offsets outer contours +kerf/2, inner holes -kerf/2) */
  kerfCompensationMm?: number;
  /** Remove duplicate coincident/overlapping segments (Arabic stroke welding cleanup) */
  weldDuplicateSegments?: boolean;
  /** Snap tolerance for closing near-closed contours in mm */
  closeSnapToleranceMm?: number;
}

export interface LaserPathOptimizationStats {
  verticesBefore: number;
  verticesAfter: number;
  arcsFitted: number;
  duplicatesRemoved: number;
  commonLineLengthSavedMm: number;
  closedLoopsSnapped: number;
  kerfAppliedCount: number;
  reductionPercent: number;
  stitchedChains?: number;
  rapidTravelMmBefore?: number;
  rapidTravelMmAfter?: number;
}

export function computeSignedPolygonArea(pts: Pt2D[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum * 0.5;
}

export function pointInPolygon2D(pt: Pt2D, poly: Pt2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distPtToSegment(p: Pt2D, a: Pt2D, b: Pt2D): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Remove consecutive zero-length points, backtracking spikes, and snap near-closed contours.
 */
export function deduplicateAndClosePolyline(
  rawPoints: Pt2D[],
  closed: boolean,
  snapEps = 0.08
): { points: Pt2D[]; closed: boolean; snappedClosed: boolean } {
  const out: Pt2D[] = [];
  for (const pt of rawPoints) {
    if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 0.004) {
      out.push([pt[0], pt[1]]);
    }
  }
  let isClosed = closed;
  let snappedClosed = false;
  if (out.length >= 3) {
    const first = out[0];
    const last = out[out.length - 1];
    const endDist = Math.hypot(first[0] - last[0], first[1] - last[1]);
    if (isClosed && endDist <= 0.005) {
      out.pop();
    } else if (!isClosed && endDist <= snapEps) {
      out.pop();
      isClosed = true;
      snappedClosed = true;
    }
  }

  // Remove immediate reversal spikes (A -> B -> A)
  if (out.length >= 3) {
    const cleaned: Pt2D[] = [];
    for (let i = 0; i < out.length; i++) {
      const p = out[i];
      if (cleaned.length >= 2) {
        const prev = cleaned[cleaned.length - 1];
        const prev2 = cleaned[cleaned.length - 2];
        const dSeg = distPtToSegment(p, prev2, prev);
        const backDist = Math.hypot(p[0] - prev2[0], p[1] - prev2[1]);
        if (dSeg < 0.005 && backDist < 0.01) {
          cleaned.pop();
          continue;
        }
      }
      cleaned.push(p);
    }
    if (cleaned.length >= 2) return { points: cleaned, closed: isClosed, snappedClosed };
  }
  return { points: out, closed: isClosed, snappedClosed };
}

function rdpOpen(pts: Pt2D[], tol: number): Pt2D[] {
  if (pts.length <= 2 || tol <= 0) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [s, e] = stack.pop()!;
    let maxD = -1;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = distPtToSegment(pts[i], pts[s], pts[e]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tol && idx > s && idx < e) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  const res: Pt2D[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) res.push(pts[i]);
  }
  return res;
}

/**
 * Ramer-Douglas-Peucker simplification safe for both open and closed contours.
 */
export function simplifyPolylineRDP(
  points: Pt2D[],
  closed: boolean,
  toleranceMm: number
): Pt2D[] {
  if (toleranceMm <= 0 || points.length <= 3) return points;
  if (!closed) return rdpOpen(points, toleranceMm);
  // Split closed ring at vertex farthest from index 0 to preserve loop extremes
  let farIdx = 1;
  let farDist = -1;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
    if (d > farDist) {
      farDist = d;
      farIdx = i;
    }
  }
  const a = rdpOpen(points.slice(0, farIdx + 1), toleranceMm);
  const b = rdpOpen([...points.slice(farIdx), points[0]], toleranceMm);
  const merged = [...a.slice(0, -1), ...b.slice(0, -1)];
  return merged.length >= 3 ? merged : points;
}

/**
 * Fit 3-point circle through a, b, c. Returns center & radius or null if nearly collinear.
 */
function fitCircle3(a: Pt2D, b: Pt2D, c: Pt2D): { cx: number; cy: number; r: number } | null {
  const ax = a[0], ay = a[1];
  const bx = b[0], by = b[1];
  const cx = c[0], cy = c[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-6) return null;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const r = Math.hypot(ax - ux, ay - uy);
  if (!Number.isFinite(r) || r < 0.25 || r > 5000) return null;
  return { cx: ux, cy: uy, r };
}

/**
 * Convert smooth runs of polyline segments into DXF R12 circular arc bulges (group code 42).
 * Uses strict geometric guards (minimum span, corner-angle cutoff, monotonic winding,
 * step-length uniformity, radial/chord-midpoint tolerance, and <171° sweep cap) so straight
 * edges, rectangular finger-joint tabs, polygons, and sharp corners are never turned into arcs.
 */
export function fitCircularArcBulges(
  points: Pt2D[],
  closed: boolean,
  toleranceMm = 0.04
): { points: Pt2D[]; bulges: number[]; arcsFitted: number } {
  const n = points.length;
  if (n < 5 || toleranceMm <= 0) {
    return { points, bulges: new Array(n).fill(0), arcsFitted: 0 };
  }
  const work = closed ? [...points, points[0]] : points;
  const m = work.length;
  const outPts: Pt2D[] = [];
  const outBulges: number[] = [];
  let arcsFitted = 0;

  const tryValidateArc = (startIdx: number, endIdx: number): number | null => {
    const span = endIdx - startIdx;
    if (span < 4) return null; // Require at least 5 vertices (4 consecutive segments)

    // Use well-separated sample points for robust 3-point circle fit
    const idx2 = startIdx + Math.max(2, Math.floor(span / 2));
    const circle = fitCircle3(work[startIdx], work[idx2], work[endIdx]);
    if (!circle) return null;

    const r = circle.r;
    const radialTol = Math.min(toleranceMm, Math.max(0.02, r * 0.015));
    const maxAllowedStep = Math.max(25.0, r * 0.48);

    let minStep = Infinity;
    let maxStep = 0;
    let totalSweep = 0;
    let signDir = 0;

    for (let k = startIdx + 1; k <= endIdx; k++) {
      const pPrev = work[k - 1];
      const pk = work[k];
      const stepLen = Math.hypot(pk[0] - pPrev[0], pk[1] - pPrev[1]);
      if (stepLen < 1e-4 || stepLen > maxAllowedStep) return null;
      if (stepLen < minStep) minStep = stepLen;
      if (stepLen > maxStep) maxStep = stepLen;

      // Reject any vertex deviating from the fitted circle radius
      const distR = Math.hypot(pk[0] - circle.cx, pk[1] - circle.cy);
      if (Math.abs(distR - r) > radialTol) return null;

      // Verify chord midpoint matches theoretical circular chord midpoint radius
      const midX = 0.5 * (pPrev[0] + pk[0]);
      const midY = 0.5 * (pPrev[1] + pk[1]);
      const midDistR = Math.hypot(midX - circle.cx, midY - circle.cy);
      const expectedMidR = Math.sqrt(Math.max(0, r * r - 0.25 * stepLen * stepLen));
      if (Math.abs(midDistR - expectedMidR) > Math.max(radialTol * 1.25, 0.03)) return null;

      // Monotonic, small angular step check (blocks rectangles, hexagons, octagons, 12-gons, S-curves)
      const ux = pPrev[0] - circle.cx;
      const uy = pPrev[1] - circle.cy;
      const vx = pk[0] - circle.cx;
      const vy = pk[1] - circle.cy;
      const dAng = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      if (Math.abs(dAng) < 1e-4 || Math.abs(dAng) > 0.48) return null;

      if (signDir === 0) {
        signDir = dAng > 0 ? 1 : -1;
      } else if (dAng * signDir < -1e-4) {
        return null;
      }
      totalSweep += dAng;
      if (Math.abs(totalSweep) > Math.PI * 0.95) return null; // Keep bulges <= ~0.92 (never reflex bubbles)

      // Strict corner turn-angle check at every interior vertex (rejects turns > ~27 deg)
      if (k < endIdx) {
        const pNext = work[k + 1];
        const v1x = pk[0] - pPrev[0];
        const v1y = pk[1] - pPrev[1];
        const v2x = pNext[0] - pk[0];
        const v2y = pNext[1] - pk[1];
        const l1 = Math.hypot(v1x, v1y);
        const l2 = Math.hypot(v2x, v2y);
        if (l1 > 1e-4 && l2 > 1e-4) {
          const cosTurn = (v1x * v2x + v1y * v2y) / (l1 * l2);
          if (cosTurn < 0.89) return null;
        }
      }
    }

    // Step-length uniformity prevents absorbing adjacent straight walls into a corner arc
    if (maxStep > Math.max(minStep * 2.2, 0.35)) return null;
    if (Math.abs(totalSweep) < 0.08) return null;

    // Require meaningful curvature relative to the chord so near-flat segments remain lines
    const sagitta = r * (1 - Math.cos(Math.abs(totalSweep) * 0.5));
    if (sagitta < 0.04) return null;

    const bulge = Math.tan(totalSweep / 4);
    if (!Number.isFinite(bulge) || Math.abs(bulge) <= 0.008 || Math.abs(bulge) > 0.95) return null;
    return bulge;
  };

  let i = 0;
  while (i < m - 1) {
    let bestEnd = -1;
    let bestBulge = 0;
    if (i + 4 < m) {
      const maxProbe = Math.min(m - 1, i + 48);
      for (let j = i + 4; j <= maxProbe; j++) {
        const bulge = tryValidateArc(i, j);
        if (bulge !== null) {
          bestEnd = j;
          bestBulge = bulge;
        } else if (bestEnd !== -1 && j - bestEnd > 2) {
          break;
        } else if (bestEnd === -1 && j >= i + 6) {
          break;
        }
      }
    }

    if (bestEnd >= i + 4) {
      outPts.push(work[i]);
      outBulges.push(Number(bestBulge.toFixed(6)));
      arcsFitted++;
      i = bestEnd;
    } else {
      outPts.push(work[i]);
      outBulges.push(0);
      i++;
    }
  }

  if (!closed) {
    outPts.push(work[m - 1]);
    outBulges.push(0);
  }
  if (closed && outPts.length < 3) {
    return { points, bulges: new Array(n).fill(0), arcsFitted: 0 };
  }
  return { points: outPts, bulges: outBulges, arcsFitted };
}

/**
 * Miter-clamped laser kerf offset for a closed polygon.
 * Expands outer contours outward by +kerf/2 and shrinks inner holes inward by -kerf/2.
 */
export function applyKerfOffsetToPolygon(
  points: Pt2D[],
  kerfWidthMm: number,
  isInnerHole: boolean
): Pt2D[] {
  const n = points.length;
  if (n < 3 || Math.abs(kerfWidthMm) < 0.001) return points;
  const area = computeSignedPolygonArea(points);
  if (Math.abs(area) < 4) return points; // Skip ultra-tiny micro details to avoid self-collapse

  // Outward normal direction depends on winding order (CCW area > 0 vs CW area < 0)
  const isCcw = area > 0;
  const signedDist = (isInnerHole ? -1 : 1) * (kerfWidthMm * 0.5);
  const maxMiter = Math.abs(signedDist) * 2.4;

  const res: Pt2D[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];

    const dx1 = curr[0] - prev[0];
    const dy1 = curr[1] - prev[1];
    const l1 = Math.hypot(dx1, dy1);
    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const l2 = Math.hypot(dx2, dy2);
    if (l1 < 1e-6 || l2 < 1e-6) {
      res.push([curr[0], curr[1]]);
      continue;
    }

    // For CCW polygon, outward normal of edge (dx, dy) is (dy, -dx) / len
    const nx1 = isCcw ? dy1 / l1 : -dy1 / l1;
    const ny1 = isCcw ? -dx1 / l1 : dx1 / l1;
    const nx2 = isCcw ? dy2 / l2 : -dy2 / l2;
    const ny2 = isCcw ? -dx2 / l2 : dx2 / l2;

    let bx = nx1 + nx2;
    let by = ny1 + ny2;
    const bLen = Math.hypot(bx, by);
    if (bLen < 1e-4) {
      res.push([curr[0] + nx1 * signedDist, curr[1] + ny1 * signedDist]);
      continue;
    }
    bx /= bLen;
    by /= bLen;
    const cosHalf = Math.max(0.38, bx * nx1 + by * ny1);
    const rawShift = signedDist / cosHalf;
    const clampedShift = Math.max(-maxMiter, Math.min(maxMiter, rawShift));
    res.push([
      Number((curr[0] + bx * clampedShift).toFixed(4)),
      Number((curr[1] + by * clampedShift).toFixed(4)),
    ]);
  }
  return res;
}

/**
 * True collinear common-line cut deduplication (handles both identical and partially overlapping
 * shared straight edges across adjacent parts/boxes so the laser cuts shared borders once).
 */
export function deduplicateCommonLineSegments(
  polylines: LaserOptimizablePolyline[],
  tolMm = 0.08
): {
  polylines: LaserOptimizablePolyline[];
  duplicatesRemoved: number;
  commonLineLengthSavedMm: number;
} {
  interface SegEntry {
    layer: string;
    a: Pt2D;
    b: Pt2D;
    nx: number;
    ny: number;
    c: number; // perpendicular signed offset
    tMin: number;
    tMax: number;
    len: number;
  }

  const keptPolys: LaserOptimizablePolyline[] = [];
  const acceptedSegsByLayer = new Map<string, SegEntry[]>();
  let duplicatesRemoved = 0;
  let commonLineLengthSavedMm = 0;

  const pushCanonicalSeg = (
    layer: string,
    a: Pt2D,
    b: Pt2D,
    emitAsOpen: boolean
  ) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 0.05) return;

    // Canonicalize unit direction so reversed segments share identical (nx, ny)
    let ux = dx / len;
    let uy = dy / len;
    if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) {
      ux = -ux;
      uy = -uy;
    }
    const nx = -uy;
    const ny = ux;
    const c = nx * a[0] + ny * a[1];
    const tA = ux * a[0] + uy * a[1];
    const tB = ux * b[0] + uy * b[1];
    let intervals: Array<[number, number]> = [[Math.min(tA, tB), Math.max(tA, tB)]];

    let bucket = acceptedSegsByLayer.get(layer);
    if (!bucket) {
      bucket = [];
      acceptedSegsByLayer.set(layer, bucket);
    }

    for (let i = 0; i < bucket.length && intervals.length > 0; i++) {
      const s = bucket[i];
      if (Math.abs(s.nx - nx) > 0.015 || Math.abs(s.ny - ny) > 0.015) continue;
      if (Math.abs(s.c - c) > tolMm) continue;

      const nextIntervals: Array<[number, number]> = [];
      for (const [lo, hi] of intervals) {
        const ovLo = Math.max(lo, s.tMin);
        const ovHi = Math.min(hi, s.tMax);
        if (ovHi - ovLo > tolMm) {
          commonLineLengthSavedMm += ovHi - ovLo;
          duplicatesRemoved++;
          if (ovLo - lo > tolMm) nextIntervals.push([lo, ovLo]);
          if (hi - ovHi > tolMm) nextIntervals.push([ovHi, hi]);
        } else {
          nextIntervals.push([lo, hi]);
        }
      }
      intervals = nextIntervals;
    }

    for (const [lo, hi] of intervals) {
      const p1: Pt2D = [
        Number((ux * lo + nx * c).toFixed(4)),
        Number((uy * lo + ny * c).toFixed(4)),
      ];
      const p2: Pt2D = [
        Number((ux * hi + nx * c).toFixed(4)),
        Number((uy * hi + ny * c).toFixed(4)),
      ];
      bucket.push({
        layer,
        a: p1,
        b: p2,
        nx,
        ny,
        c,
        tMin: lo,
        tMax: hi,
        len: hi - lo,
      });
      if (emitAsOpen) {
        keptPolys.push({
          layer,
          closed: false,
          points: [p1, p2],
        });
      }
    }
  };

  for (const poly of polylines) {
    const isCutLayer = (poly.layer || 'CUT').toUpperCase().includes('CUT');
    if (!isCutLayer || poly.points.length < 2) {
      keptPolys.push(poly);
      continue;
    }
    if (!poly.closed && poly.points.length === 2) {
      pushCanonicalSeg(poly.layer, poly.points[0], poly.points[1], true);
      continue;
    }
    // Check if any edge of this closed/multi-vertex contour overlaps an already-seen cut segment
    const n = poly.points.length;
    const edgeCount = poly.closed ? n : n - 1;
    const bucket = acceptedSegsByLayer.get(poly.layer);
    let hasPotentialOverlap = false;
    if (bucket && bucket.length > 0 && edgeCount <= 400) {
      for (let e = 0; e < edgeCount && !hasPotentialOverlap; e++) {
        const a = poly.points[e];
        const b = poly.points[(e + 1) % n];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        if (len < 0.05) continue;
        let ux = dx / len;
        let uy = dy / len;
        if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) {
          ux = -ux;
          uy = -uy;
        }
        const nx = -uy;
        const ny = ux;
        const c = nx * a[0] + ny * a[1];
        const tA = ux * a[0] + uy * a[1];
        const tB = ux * b[0] + uy * b[1];
        const lo = Math.min(tA, tB);
        const hi = Math.max(tA, tB);
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i];
          if (Math.abs(s.nx - nx) > 0.015 || Math.abs(s.ny - ny) > 0.015) continue;
          if (Math.abs(s.c - c) > tolMm) continue;
          if (Math.min(hi, s.tMax) - Math.max(lo, s.tMin) > tolMm) {
            hasPotentialOverlap = true;
            break;
          }
        }
      }
    }

    if (hasPotentialOverlap) {
      // Split contour into non-overlapping open segments so shared edges are cut only once
      for (let e = 0; e < edgeCount; e++) {
        pushCanonicalSeg(poly.layer, poly.points[e], poly.points[(e + 1) % n], true);
      }
    } else {
      // Preserve closed contour intact while registering its edges for future overlap detection
      keptPolys.push(poly);
      if (edgeCount <= 400) {
        for (let e = 0; e < edgeCount; e++) {
          pushCanonicalSeg(poly.layer, poly.points[e], poly.points[(e + 1) % n], false);
        }
      }
    }
  }

  return {
    polylines: keptPolys,
    duplicatesRemoved,
    commonLineLengthSavedMm: Number(commonLineLengthSavedMm.toFixed(1)),
  };
}

/**
 * Chain touching open segments/polylines per layer (forward or reversed) back into continuous
 * toolpaths and auto-close newly formed loops. Prevents fragmented 2-point laser start/stops
 * after DXF import or common-line deduplication.
 */
export function stitchOpenPolylines(
  polylines: LaserOptimizablePolyline[],
  tolMm = 0.08
): { polylines: LaserOptimizablePolyline[]; stitchedChains: number; closedLoopsSnapped: number } {
  const result: LaserOptimizablePolyline[] = [];
  const openByLayer = new Map<string, LaserOptimizablePolyline[]>();
  let stitchedChains = 0;
  let closedLoopsSnapped = 0;

  for (const poly of polylines) {
    if (poly.closed || poly.points.length < 2 || (poly.bulges && poly.bulges.some((b) => Math.abs(b) > 1e-5))) {
      result.push(poly);
      continue;
    }
    const layerKey = poly.layer || 'CUT';
    let bucket = openByLayer.get(layerKey);
    if (!bucket) {
      bucket = [];
      openByLayer.set(layerKey, bucket);
    }
    bucket.push(poly);
  }

  for (const [layer, list] of openByLayer.entries()) {
    const used = new Uint8Array(list.length);
    for (let i = 0; i < list.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const chain: Pt2D[] = list[i].points.map((p) => [p[0], p[1]]);
      let merges = 0;
      let extended = true;
      while (extended) {
        extended = false;
        const head = chain[0];
        const tail = chain[chain.length - 1];
        // Stop extending if loop already closed tightly
        if (chain.length >= 3 && Math.hypot(head[0] - tail[0], head[1] - tail[1]) <= tolMm) {
          break;
        }
        let bestIdx = -1;
        let bestMode = 0; // 0: tail<-start, 1: tail<-end(rev), 2: head<-end, 3: head<-start(rev)
        let bestDist = tolMm;
        for (let j = 0; j < list.length; j++) {
          if (used[j]) continue;
          const pts = list[j].points;
          const s = pts[0];
          const e = pts[pts.length - 1];
          const d0 = Math.hypot(tail[0] - s[0], tail[1] - s[1]);
          if (d0 <= bestDist) { bestDist = d0; bestIdx = j; bestMode = 0; }
          const d1 = Math.hypot(tail[0] - e[0], tail[1] - e[1]);
          if (d1 <= bestDist) { bestDist = d1; bestIdx = j; bestMode = 1; }
          const d2 = Math.hypot(head[0] - e[0], head[1] - e[1]);
          if (d2 <= bestDist) { bestDist = d2; bestIdx = j; bestMode = 2; }
          const d3 = Math.hypot(head[0] - s[0], head[1] - s[1]);
          if (d3 <= bestDist) { bestDist = d3; bestIdx = j; bestMode = 3; }
        }
        if (bestIdx >= 0) {
          used[bestIdx] = 1;
          const pts = list[bestIdx].points;
          if (bestMode === 0) {
            for (let k = 1; k < pts.length; k++) chain.push([pts[k][0], pts[k][1]]);
          } else if (bestMode === 1) {
            for (let k = pts.length - 2; k >= 0; k--) chain.push([pts[k][0], pts[k][1]]);
          } else if (bestMode === 2) {
            for (let k = pts.length - 2; k >= 0; k--) chain.unshift([pts[k][0], pts[k][1]]);
          } else {
            for (let k = 1; k < pts.length; k++) chain.unshift([pts[k][0], pts[k][1]]);
          }
          merges++;
          extended = true;
        }
      }
      if (merges > 0) stitchedChains++;
      let isClosed = false;
      if (chain.length >= 3) {
        const dClose = Math.hypot(chain[0][0] - chain[chain.length - 1][0], chain[0][1] - chain[chain.length - 1][1]);
        if (dClose <= tolMm) {
          chain.pop();
          isClosed = true;
          if (chain.length >= 3) closedLoopsSnapped++;
        }
      }
      if (chain.length >= 2) {
        result.push({ layer, closed: isClosed, points: chain });
      }
    }
  }
  return { polylines: result, stitchedChains, closedLoopsSnapped };
}

function getPolyBBox(pts: Pt2D[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0], y = pts[i][1];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Robust containment check using multiple distributed vertices + edge midpoints so a hole
 * sharing an edge or corner vertex with an outer contour never misclassifies its depth.
 */
function isPolyInsidePolyRobust(inner: Pt2D[], outer: Pt2D[], outerBox?: { minX: number; minY: number; maxX: number; maxY: number }): boolean {
  if (inner.length < 3 || outer.length < 3) return false;
  if (outerBox) {
    const ib = getPolyBBox(inner);
    if (ib.minX < outerBox.minX - 0.1 || ib.maxX > outerBox.maxX + 0.1 || ib.minY < outerBox.minY - 0.1 || ib.maxY > outerBox.maxY + 0.1) {
      return false;
    }
  }
  const n = inner.length;
  const probes: Pt2D[] = [];
  const step = Math.max(1, Math.floor(n / 5));
  for (let i = 0; i < n && probes.length < 5; i += step) {
    probes.push(inner[i]);
  }
  let insideCount = 0;
  for (let i = 0; i < probes.length; i++) {
    if (pointInPolygon2D(probes[i], outer)) insideCount++;
  }
  return insideCount * 2 > probes.length;
}

/**
 * Total air/rapid travel distance (mm) between consecutive toolpaths starting from origin (0,0).
 */
export function computeTotalRapidTravelMm(polylines: LaserOptimizablePolyline[]): number {
  let curX = 0;
  let curY = 0;
  let travel = 0;
  for (const poly of polylines) {
    if (!poly.points || poly.points.length < 2) continue;
    const start = poly.points[0];
    const end = poly.closed ? start : poly.points[poly.points.length - 1];
    travel += Math.hypot(start[0] - curX, start[1] - curY);
    curX = end[0];
    curY = end[1];
  }
  return Number(travel.toFixed(1));
}

function classifyLayerPriority(layerName: string): number {
  const u = (layerName || 'CUT').toUpperCase();
  if (u.includes('GUIDE') || u.includes('REF') || u.includes('FRAME_ONLY')) return 4;
  if (u.includes('ENGRAVE') || u.includes('ETCH') || u.includes('RASTER') || u.includes('FILL') || u.includes('TEXT')) return 0;
  if (u.includes('SCORE') || u.includes('CREASE') || u.includes('MARK') || u.includes('FOLD')) return 1;
  return 2; // CUT
}

function reversePolylineWithBulges<T extends LaserOptimizablePolyline>(poly: T): T {
  const n = poly.points.length;
  const revPts = poly.points.slice().reverse();
  if (!poly.bulges || poly.bulges.length !== n) {
    return { ...poly, points: revPts };
  }
  // When reversing a polyline, segment k's bulge moves to the opposite edge endpoint with negated sign
  const revBulges = new Array<number>(n).fill(0);
  if (poly.closed) {
    for (let i = 0; i < n; i++) {
      const origSegStart = (n - 2 - i + n) % n;
      revBulges[i] = -(poly.bulges[origSegStart] ?? 0);
    }
  } else {
    for (let i = 0; i < n - 1; i++) {
      const origSegStart = n - 2 - i;
      revBulges[i] = -(poly.bulges[origSegStart] ?? 0);
    }
  }
  return { ...poly, points: revPts, bulges: revBulges };
}

/**
 * Industrial laser-cutting topology & travel optimizer:
 * 1) Process order: ENGRAVE -> SCORE -> inner CUT holes (deepest first) -> outer CUT perimeters -> GUIDE.
 * 2) Winding normalization: outer closed CUT loops CCW (positive area), inner holes CW (negative area), preserving arc bulges.
 * 3) Greedy nearest-neighbor travel ordering within each tier, reversing open paths when closer from their end.
 */
export function normalizeAndOrderCutPaths<T extends LaserOptimizablePolyline>(
  polylines: T[]
): T[] {
  if (polylines.length <= 1) return polylines.slice();

  const cutClosedIndices: number[] = [];
  const meta = polylines.map((p, idx) => {
    const pri = classifyLayerPriority(p.layer);
    const area = p.closed && p.points.length >= 3 ? Math.abs(computeSignedPolygonArea(p.points)) : 0;
    const box = getPolyBBox(p.points);
    if (pri === 2 && p.closed && p.points.length >= 3 && area > 0.01) {
      cutClosedIndices.push(idx);
    }
    return { pri, area, box, depth: 0 };
  });

  // Compute true polygon nesting depth across closed CUT loops
  for (let i = 0; i < cutClosedIndices.length; i++) {
    const ci = cutClosedIndices[i];
    const mInner = meta[ci];
    let depth = 0;
    for (let j = 0; j < cutClosedIndices.length; j++) {
      if (i === j) continue;
      const cj = cutClosedIndices[j];
      const mOuter = meta[cj];
      if (mOuter.area <= mInner.area * 1.005) continue;
      if (isPolyInsidePolyRobust(polylines[ci].points, polylines[cj].points, mOuter.box)) {
        depth++;
      }
    }
    mInner.depth = depth;
  }

  // Group into ordered execution tiers: ENGRAVE -> SCORE -> CUT holes (deepest first) -> CUT outers -> GUIDE
  const tiers = new Map<string, { sortRank: number; items: T[] }>();
  for (let idx = 0; idx < polylines.length; idx++) {
    let poly = polylines[idx];
    const m = meta[idx];
    let tierKey: string;
    let sortRank: number;
    if (m.pri === 0) {
      tierKey = 'ENGRAVE';
      sortRank = 0;
    } else if (m.pri === 1) {
      tierKey = 'SCORE';
      sortRank = 100;
    } else if (m.pri === 2) {
      if (poly.closed && poly.points.length >= 3) {
        const isInnerHole = m.depth % 2 === 1;
        const signed = computeSignedPolygonArea(poly.points);
        // Normalize winding: outer CCW (+area), inner hole CW (-area)
        if ((isInnerHole && signed > 0) || (!isInnerHole && signed < 0)) {
          poly = reversePolylineWithBulges(poly);
        }
        // Cut deepest nested holes FIRST, outer depth 0 LAST
        sortRank = 200 + Math.max(0, 50 - m.depth);
        tierKey = `CUT_D${m.depth}`;
      } else {
        // Open cut slots/tabs before outer closed perimeters
        sortRank = 249;
        tierKey = 'CUT_OPEN';
      }
    } else {
      tierKey = 'GUIDE';
      sortRank = 900;
    }
    let bucket = tiers.get(tierKey);
    if (!bucket) {
      bucket = { sortRank, items: [] };
      tiers.set(tierKey, bucket);
    }
    bucket.items.push(poly);
  }

  const orderedTiers = Array.from(tiers.values()).sort((a, b) => a.sortRank - b.sortRank);
  const output: T[] = [];
  let curX = 0;
  let curY = 0;

  for (const tier of orderedTiers) {
    const pool = tier.items;
    const used = new Uint8Array(pool.length);
    for (let step = 0; step < pool.length; step++) {
      let bestIdx = -1;
      let bestDistSq = Infinity;
      let bestReverse = false;
      for (let j = 0; j < pool.length; j++) {
        if (used[j]) continue;
        const p = pool[j];
        if (!p.points || p.points.length < 2) continue;
        const s = p.points[0];
        const ds = (s[0] - curX) * (s[0] - curX) + (s[1] - curY) * (s[1] - curY);
        if (ds < bestDistSq) {
          bestDistSq = ds;
          bestIdx = j;
          bestReverse = false;
        }
        if (!p.closed && (!p.bulges || !p.bulges.some((b) => Math.abs(b) > 1e-5))) {
          const e = p.points[p.points.length - 1];
          const de = (e[0] - curX) * (e[0] - curX) + (e[1] - curY) * (e[1] - curY);
          if (de < bestDistSq) {
            bestDistSq = de;
            bestIdx = j;
            bestReverse = true;
          }
        }
      }
      if (bestIdx < 0) break;
      used[bestIdx] = 1;
      let chosen = pool[bestIdx];
      if (bestReverse) chosen = reversePolylineWithBulges(chosen);
      output.push(chosen);
      const endPt = chosen.closed ? chosen.points[0] : chosen.points[chosen.points.length - 1];
      curX = endPt[0];
      curY = endPt[1];
    }
  }
  return output;
}

/**
 * Full deterministic laser-cutting path optimization pipeline:
 * 1) Cleanup & close near-closed loops
 * 2) Remove duplicate overlapping cut segments (Arabic stroke welding hygiene)
 * 3) Optional kerf compensation (+kerf/2 outer, -kerf/2 inner holes)
 * 4) Optional Ramer-Douglas-Peucker simplification
 * 5) Optional DXF R12 circular arc bulge fitting
 */
export function optimizePolylinesForLaser(
  rawPolylines: LaserOptimizablePolyline[],
  options: LaserPathOptimizationOptions = {}
): { polylines: LaserOptimizablePolyline[]; stats: LaserPathOptimizationStats } {
  const {
    simplifyToleranceMm = 0.035,
    enableArcFitting = true,
    arcFitToleranceMm = 0.04,
    kerfCompensationMm = 0,
    weldDuplicateSegments = true,
    closeSnapToleranceMm = 0.08,
  } = options;

  let verticesBefore = 0;
  let closedLoopsSnapped = 0;

  const cleaned: LaserOptimizablePolyline[] = [];
  for (const poly of rawPolylines) {
    verticesBefore += poly.points.length;
    const dedup = deduplicateAndClosePolyline(poly.points, poly.closed, closeSnapToleranceMm);
    if (dedup.snappedClosed) closedLoopsSnapped++;
    if (dedup.points.length < 2) continue;
    cleaned.push({
      layer: poly.layer || 'CUT',
      closed: dedup.closed,
      points: dedup.points,
    });
  }

  let working = cleaned;
  const rapidTravelMmBefore = computeTotalRapidTravelMm(working);
  let duplicatesRemoved = 0;
  let commonLineLengthSavedMm = 0;
  let stitchedChains = 0;
  if (weldDuplicateSegments) {
    const res = deduplicateCommonLineSegments(working, Math.max(0.05, closeSnapToleranceMm));
    working = res.polylines;
    duplicatesRemoved = res.duplicatesRemoved;
    commonLineLengthSavedMm = res.commonLineLengthSavedMm;
    const stitched = stitchOpenPolylines(working, Math.max(0.05, closeSnapToleranceMm));
    working = stitched.polylines;
    stitchedChains = stitched.stitchedChains;
    closedLoopsSnapped += stitched.closedLoopsSnapped;
  }

  // Classify inner holes robustly inside outer closed CUT contours for kerf sign flipping
  let kerfAppliedCount = 0;
  const closedCutPolys = working.filter((p) => p.closed && p.points.length >= 3 && p.layer.toUpperCase().includes('CUT'));
  const closedCutBoxes = closedCutPolys.map((p) => ({ poly: p, box: getPolyBBox(p.points), area: Math.abs(computeSignedPolygonArea(p.points)) }));
  if (Math.abs(kerfCompensationMm) >= 0.01 && closedCutPolys.length > 0) {
    working = working.map((poly) => {
      if (!poly.closed || poly.points.length < 3 || !poly.layer.toUpperCase().includes('CUT')) {
        return poly;
      }
      let nestingDepth = 0;
      const myAbsArea = Math.abs(computeSignedPolygonArea(poly.points));
      for (const other of closedCutBoxes) {
        if (other.poly === poly) continue;
        if (other.area <= myAbsArea * 1.005) continue;
        if (isPolyInsidePolyRobust(poly.points, other.poly.points, other.box)) nestingDepth++;
      }
      const isInnerHole = nestingDepth % 2 === 1;
      kerfAppliedCount++;
      return {
        ...poly,
        points: applyKerfOffsetToPolygon(poly.points, kerfCompensationMm, isInnerHole),
      };
    });
  }

  let verticesAfter = 0;
  let arcsFitted = 0;
  const fittedList: LaserOptimizablePolyline[] = working.map((poly) => {
    const simplified =
      simplifyToleranceMm > 0
        ? simplifyPolylineRDP(poly.points, poly.closed, simplifyToleranceMm)
        : poly.points;
    if (enableArcFitting && simplified.length >= 4) {
      const fitted = fitCircularArcBulges(simplified, poly.closed, arcFitToleranceMm);
      verticesAfter += fitted.points.length;
      arcsFitted += fitted.arcsFitted;
      return {
        ...poly,
        points: fitted.points,
        bulges: fitted.bulges,
      };
    }
    verticesAfter += simplified.length;
    return {
      ...poly,
      points: simplified,
    };
  });

  // Order paths strictly inside-out (ENGRAVE -> SCORE -> CUT holes deepest-first -> CUT outers -> GUIDE)
  const finalized = normalizeAndOrderCutPaths(fittedList);
  const rapidTravelMmAfter = computeTotalRapidTravelMm(finalized);

  const reductionPercent =
    verticesBefore > 0
      ? Number(Math.max(0, ((verticesBefore - verticesAfter) / verticesBefore) * 100).toFixed(1))
      : 0;

  return {
    polylines: finalized,
    stats: {
      verticesBefore,
      verticesAfter,
      arcsFitted,
      duplicatesRemoved,
      commonLineLengthSavedMm,
      closedLoopsSnapped,
      kerfAppliedCount,
      reductionPercent,
      stitchedChains,
      rapidTravelMmBefore,
      rapidTravelMmAfter,
    },
  };
}

/**
 * Serialize optimized polylines (including R12 VERTEX bulge code 42) into AC1009 DXF ENTITIES stream.
 */
export function serializeOptimizedPolylinesToR12Dxf(polylines: LaserOptimizablePolyline[]): string {
  const chunks: string[] = ['0', 'SECTION', '2', 'ENTITIES'];
  for (const poly of polylines) {
    if (!poly.points || poly.points.length < 2) continue;
    const layerName = poly.layer || 'CUT';
    chunks.push(
      '0', 'POLYLINE',
      '8', layerName,
      '66', '1',
      '70', poly.closed ? '1' : '0',
      '10', '0.0',
      '20', '0.0',
      '30', '0.0'
    );
    for (let i = 0; i < poly.points.length; i++) {
      const [px, py] = poly.points[i];
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      chunks.push(
        '0', 'VERTEX',
        '8', layerName,
        '10', px.toFixed(4),
        '20', (-py).toFixed(4),
        '30', '0.0'
      );
      const bulge = poly.bulges?.[i] ?? 0;
      if (Math.abs(bulge) > 1e-5 && Number.isFinite(bulge)) {
        // Flipping Y (screen Y-down -> DXF Y-up) reverses arc bulge handedness
        chunks.push('42', (-bulge).toFixed(6));
      }
    }
    chunks.push('0', 'SEQEND', '8', layerName);
  }
  chunks.push('0', 'ENDSEC', '0', 'EOF');
  return chunks.join('\n') + '\n';
}
