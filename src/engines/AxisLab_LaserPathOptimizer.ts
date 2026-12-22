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

function signedArcBulge(pStart: Pt2D, pMid: Pt2D, pEnd: Pt2D, center: { cx: number; cy: number; r: number }): number | null {
  const a1 = Math.atan2(pStart[1] - center.cy, pStart[0] - center.cx);
  const am = Math.atan2(pMid[1] - center.cy, pMid[0] - center.cx);
  const a2 = Math.atan2(pEnd[1] - center.cy, pEnd[0] - center.cx);
  const norm = (ang: number) => {
    let x = ang % (Math.PI * 2);
    if (x < 0) x += Math.PI * 2;
    return x;
  };
  const ccwDelta = (from: number, to: number) => {
    const d = norm(to - from);
    return d;
  };
  const dTotalCcw = ccwDelta(a1, a2);
  const dMidCcw = ccwDelta(a1, am);
  let sweep: number;
  if (dMidCcw > 0 && dMidCcw < dTotalCcw) {
    sweep = dTotalCcw;
  } else {
    sweep = -(Math.PI * 2 - dTotalCcw);
  }
  if (!Number.isFinite(sweep) || Math.abs(sweep) > Math.PI * 1.45 || Math.abs(sweep) < 0.04) return null;
  const bulge = Math.tan(sweep / 4);
  return Math.abs(bulge) > 0.008 ? bulge : null;
}

/**
 * Convert smooth runs of polyline segments into DXF R12 circular arc bulges (group code 42).
 * Significantly lowers DXF size and prevents laser controller micro-segment stutter.
 */
export function fitCircularArcBulges(
  points: Pt2D[],
  closed: boolean,
  toleranceMm = 0.09
): { points: Pt2D[]; bulges: number[]; arcsFitted: number } {
  const n = points.length;
  if (n < 4 || toleranceMm <= 0) {
    return { points, bulges: new Array(n).fill(0), arcsFitted: 0 };
  }
  const work = closed ? [...points, points[0]] : points;
  const m = work.length;
  const outPts: Pt2D[] = [];
  const outBulges: number[] = [];
  let arcsFitted = 0;

  let i = 0;
  while (i < m - 1) {
    let bestEnd = -1;
    let bestBulge = 0;
    // Try extending a circular arc run starting at i
    if (i + 3 < m) {
      const maxProbe = Math.min(m - 1, i + 26);
      for (let j = i + 3; j <= maxProbe; j++) {
        const midIdx = Math.floor((i + j) / 2);
        const circle = fitCircle3(work[i], work[midIdx], work[j]);
        if (!circle) break;
        const bulge = signedArcBulge(work[i], work[midIdx], work[j], circle);
        if (bulge === null) break;
        let ok = true;
        for (let k = i + 1; k < j; k++) {
          const radErr = Math.abs(Math.hypot(work[k][0] - circle.cx, work[k][1] - circle.cy) - circle.r);
          if (radErr > toleranceMm) {
            ok = false;
            break;
          }
        }
        if (ok) {
          bestEnd = j;
          bestBulge = bulge;
        } else {
          break;
        }
      }
    }

    if (bestEnd > i + 2) {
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
    simplifyToleranceMm = 0.08,
    enableArcFitting = true,
    arcFitToleranceMm = 0.09,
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
  let duplicatesRemoved = 0;
  let commonLineLengthSavedMm = 0;
  if (weldDuplicateSegments) {
    const res = deduplicateCommonLineSegments(working, Math.max(0.05, closeSnapToleranceMm));
    working = res.polylines;
    duplicatesRemoved = res.duplicatesRemoved;
    commonLineLengthSavedMm = res.commonLineLengthSavedMm;
  }

  // Classify inner holes strictly inside another closed CUT contour for kerf sign flipping
  let kerfAppliedCount = 0;
  const closedCutPolys = working.filter((p) => p.closed && p.points.length >= 3 && p.layer.toUpperCase().includes('CUT'));
  if (Math.abs(kerfCompensationMm) >= 0.01 && closedCutPolys.length > 0) {
    working = working.map((poly) => {
      if (!poly.closed || poly.points.length < 3 || !poly.layer.toUpperCase().includes('CUT')) {
        return poly;
      }
      const probe = poly.points[0];
      let nestingDepth = 0;
      const myAbsArea = Math.abs(computeSignedPolygonArea(poly.points));
      for (const other of closedCutPolys) {
        if (other === poly) continue;
        if (Math.abs(computeSignedPolygonArea(other.points)) <= myAbsArea) continue;
        if (pointInPolygon2D(probe, other.points)) nestingDepth++;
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
  const finalized: LaserOptimizablePolyline[] = working.map((poly) => {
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
        chunks.push('42', bulge.toFixed(6));
      }
    }
    chunks.push('0', 'SEQEND', '8', layerName);
  }
  chunks.push('0', 'ENDSEC', '0', 'EOF');
  return chunks.join('\n') + '\n';
}
