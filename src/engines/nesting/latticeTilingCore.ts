/**
 * Shared pure computational-geometry helpers for Opposing-Pair Lattice Tiling
 * and Staggered Brick / Zipper row-column packing.
 * Used identically by both `AxisLab_EvolutionaryNesting.ts` (fast path) and
 * `nestingWorkerEntry.ts` (module worker) to eliminate algorithm duplication.
 */

export interface LatticePoint2D {
  x: number;
  y: number;
}

export interface LatticeBounds2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface RankableLatticeCandidate {
  capacityParts: number;
  effectiveArea: number;
  isVerticalZipper: boolean;
}

export interface StaggeredBrickResult<TGeom> {
  mode: 'brick';
  angA: number;
  angB: number;
  gA: TGeom;
  gB: TGeom;
  strideX: number;
  strideY: number;
  shift: number;
  pairEffectiveArea: number;
  areaPerPart: number;
  capacityParts: number;
  isFlush: boolean;
  isHorizontalAxis: boolean;
  maxCols: number;
  maxRows: number;
  colsEven: number;
  colsOdd: number;
  rowsEven: number;
  rowsOdd: number;
}

export const BRICK_SHIFT_FRACS: readonly number[] = [0.15, 0.25, 0.35, 0.5, 0.65, 0.75, 0.85];

export function transformLocalPoly(
  poly: LatticePoint2D[],
  rotDeg: number,
  tx: number,
  ty: number
): LatticePoint2D[] {
  const rad = (rotDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const out: LatticePoint2D[] = new Array(poly.length);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    out[i] = { x: p.x * c - p.y * s + tx, y: p.x * s + p.y * c + ty };
  }
  return out;
}

export function computePolyBounds(poly: LatticePoint2D[]): LatticeBounds2D {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Unified unbiased lattice ranking:
 * 1. Strictly maximize actual sheet capacity (`capacityParts` descending).
 * 2. Only break true ties (<= 1% effective area diff) in favor of vertical 90°/270° zippers.
 * 3. Otherwise minimize effective area ascending.
 */
export function compareLatticeCandidates(
  a: RankableLatticeCandidate,
  b: RankableLatticeCandidate
): number {
  if (b.capacityParts !== a.capacityParts) return b.capacityParts - a.capacityParts;
  const areaDiff = Math.abs(a.effectiveArea - b.effectiveArea);
  const nearTie = areaDiff <= Math.min(a.effectiveArea, b.effectiveArea) * 0.01;
  if (nearTie && a.isVerticalZipper !== b.isVerticalZipper) {
    return a.isVerticalZipper ? -1 : 1;
  }
  return a.effectiveArea - b.effectiveArea;
}

/**
 * Shared Staggered Brick / Zipper solver using an injected collision predicate.
 */
export function evaluateStaggeredBrickLayout<TGeom extends { width: number; height: number }>(params: {
  angA: number;
  angB: number;
  gA: TGeom;
  gB: TGeom;
  usableW: number;
  usableH: number;
  spacing: number;
  isHorizontalAxis: boolean;
  stridePadMm?: number;
  preferHigherCapacity?: boolean;
  pairCollides: (ga: TGeom, ax: number, ay: number, gb: TGeom, bx: number, by: number) => boolean;
}): StaggeredBrickResult<TGeom> | null {
  const {
    angA,
    angB,
    gA,
    gB,
    usableW,
    usableH,
    spacing,
    isHorizontalAxis,
    stridePadMm = 0,
    preferHigherCapacity = false,
    pairCollides,
  } = params;

  if (gA.width > usableW || gA.height > usableH || gB.width > usableW || gB.height > usableH) {
    return null;
  }

  let best: StaggeredBrickResult<TGeom> | null = null;
  const shouldTake = (capacityParts: number, effArea: number): boolean => {
    if (capacityParts < 2) return false;
    if (!best) return true;
    if (preferHigherCapacity) {
      return (
        capacityParts > best.capacityParts ||
        (capacityParts === best.capacityParts && effArea < best.pairEffectiveArea)
      );
    }
    return effArea < best.pairEffectiveArea;
  };

  if (isHorizontalAxis) {
    let hiX = Math.max(gA.width, gB.width) + spacing + 1;
    const minStrideX = Math.max(10, Math.max(gA.width, gB.width) * 0.65);
    while (
      hiX - 6 >= minStrideX &&
      !pairCollides(gA, 0, 0, gA, hiX - 6, 0) &&
      !pairCollides(gB, 0, 0, gB, hiX - 6, 0)
    ) {
      hiX -= 6;
    }
    let loX = Math.max(minStrideX, hiX - 6);
    while (hiX - loX > 0.5) {
      const mid = (loX + hiX) * 0.5;
      if (!pairCollides(gA, 0, 0, gA, mid, 0) && !pairCollides(gB, 0, 0, gB, mid, 0)) hiX = mid;
      else loX = mid;
    }
    const strideX = hiX + stridePadMm;

    for (let si = 0; si < BRICK_SHIFT_FRACS.length; si++) {
      const shift = BRICK_SHIFT_FRACS[si] * strideX;
      const brickClear = (sy: number): boolean => {
        if (pairCollides(gA, 0, 0, gB, shift, sy)) return false;
        if (pairCollides(gA, 0, 0, gB, shift - strideX, sy)) return false;
        if (pairCollides(gA, 0, 0, gB, shift + strideX, sy)) return false;
        if (pairCollides(gB, shift, sy, gA, 0, sy * 2)) return false;
        if (pairCollides(gB, shift, sy, gA, strideX, sy * 2)) return false;
        if (pairCollides(gB, shift, sy, gA, -strideX, sy * 2)) return false;
        if (pairCollides(gA, 0, 0, gA, 0, sy * 2)) return false;
        if (pairCollides(gA, 0, 0, gA, strideX, sy * 2)) return false;
        if (pairCollides(gA, 0, 0, gA, -strideX, sy * 2)) return false;
        if (pairCollides(gB, shift, sy, gB, shift, sy * 3)) return false;
        if (pairCollides(gB, shift, sy, gB, shift + strideX, sy * 3)) return false;
        if (pairCollides(gB, shift, sy, gB, shift - strideX, sy * 3)) return false;
        return true;
      };
      const loBase = Math.max(10, Math.min(gA.height, gB.height) * 0.45);
      let hiY = Math.max(gA.height, gB.height) + spacing + 2;
      let guardY = 0;
      while (!brickClear(hiY) && guardY++ < 20) hiY += 6;
      if (!brickClear(hiY)) continue;
      while (hiY - 6 >= loBase && brickClear(hiY - 6)) hiY -= 6;
      let loY = Math.max(loBase, hiY - 6);
      while (hiY - loY > 0.5) {
        const mid = (loY + hiY) * 0.5;
        if (brickClear(mid)) hiY = mid;
        else loY = mid;
      }
      const strideY = hiY + stridePadMm;
      const rows = Math.floor((usableH - Math.max(gA.height, gB.height)) / Math.max(1, strideY)) + 1;
      const colsEven = Math.floor((usableW - gA.width) / Math.max(1, strideX)) + 1;
      const colsOdd = Math.max(0, Math.floor((usableW - shift - gB.width) / Math.max(1, strideX)) + 1);
      const evenRows = Math.ceil(rows / 2);
      const oddRows = Math.floor(rows / 2);
      const capacityParts = evenRows * colsEven + oddRows * colsOdd;
      const effArea = strideX * strideY * 2;
      if (shouldTake(capacityParts, effArea)) {
        best = {
          mode: 'brick',
          angA,
          angB,
          gA,
          gB,
          strideX,
          strideY,
          shift,
          pairEffectiveArea: effArea,
          areaPerPart: strideX * strideY,
          capacityParts,
          isFlush: true,
          isHorizontalAxis: true,
          maxCols: Math.max(colsEven, colsOdd),
          maxRows: rows,
          colsEven,
          colsOdd,
          rowsEven: evenRows,
          rowsOdd: oddRows,
        };
      }
    }
  } else {
    let hiY = Math.max(gA.height, gB.height) + spacing + 1;
    const minStrideY = Math.max(10, Math.max(gA.height, gB.height) * 0.65);
    while (
      hiY - 6 >= minStrideY &&
      !pairCollides(gA, 0, 0, gA, 0, hiY - 6) &&
      !pairCollides(gB, 0, 0, gB, 0, hiY - 6)
    ) {
      hiY -= 6;
    }
    let loY = Math.max(minStrideY, hiY - 6);
    while (hiY - loY > 0.5) {
      const mid = (loY + hiY) * 0.5;
      if (!pairCollides(gA, 0, 0, gA, 0, mid) && !pairCollides(gB, 0, 0, gB, 0, mid)) hiY = mid;
      else loY = mid;
    }
    const strideY = hiY + stridePadMm;

    for (let si = 0; si < BRICK_SHIFT_FRACS.length; si++) {
      const shift = BRICK_SHIFT_FRACS[si] * strideY;
      const brickClear = (sx: number): boolean => {
        if (pairCollides(gA, 0, 0, gB, sx, shift)) return false;
        if (pairCollides(gA, 0, 0, gB, sx, shift - strideY)) return false;
        if (pairCollides(gA, 0, 0, gB, sx, shift + strideY)) return false;
        if (pairCollides(gB, sx, shift, gA, sx * 2, 0)) return false;
        if (pairCollides(gB, sx, shift, gA, sx * 2, strideY)) return false;
        if (pairCollides(gB, sx, shift, gA, sx * 2, -strideY)) return false;
        if (pairCollides(gA, 0, 0, gA, sx * 2, 0)) return false;
        if (pairCollides(gA, 0, 0, gA, sx * 2, strideY)) return false;
        if (pairCollides(gA, 0, 0, gA, sx * 2, -strideY)) return false;
        if (pairCollides(gB, sx, shift, gB, sx * 3, shift)) return false;
        if (pairCollides(gB, sx, shift, gB, sx * 3, shift + strideY)) return false;
        if (pairCollides(gB, sx, shift, gB, sx * 3, shift - strideY)) return false;
        return true;
      };
      const loBase = Math.max(10, Math.min(gA.width, gB.width) * 0.45);
      let hiX = Math.max(gA.width, gB.width) + spacing + 2;
      let guardX = 0;
      while (!brickClear(hiX) && guardX++ < 20) hiX += 6;
      if (!brickClear(hiX)) continue;
      while (hiX - 6 >= loBase && brickClear(hiX - 6)) hiX -= 6;
      let loX = Math.max(loBase, hiX - 6);
      while (hiX - loX > 0.5) {
        const mid = (loX + hiX) * 0.5;
        if (brickClear(mid)) hiX = mid;
        else loX = mid;
      }
      const strideX = hiX + stridePadMm;
      const cols = Math.floor((usableW - Math.max(gA.width, gB.width)) / Math.max(1, strideX)) + 1;
      const rowsEven = Math.floor((usableH - gA.height) / Math.max(1, strideY)) + 1;
      const rowsOdd = Math.max(0, Math.floor((usableH - shift - gB.height) / Math.max(1, strideY)) + 1);
      const evenCols = Math.ceil(cols / 2);
      const oddCols = Math.floor(cols / 2);
      const capacityParts = evenCols * rowsEven + oddCols * rowsOdd;
      const effArea = strideX * strideY * 2;
      if (shouldTake(capacityParts, effArea)) {
        best = {
          mode: 'brick',
          angA,
          angB,
          gA,
          gB,
          strideX,
          strideY,
          shift,
          pairEffectiveArea: effArea,
          areaPerPart: strideX * strideY,
          capacityParts,
          isFlush: true,
          isHorizontalAxis: false,
          maxCols: cols,
          maxRows: Math.max(rowsEven, rowsOdd),
          colsEven: evenCols,
          colsOdd: oddCols,
          rowsEven,
          rowsOdd,
        };
      }
    }
  }

  return best;
}
