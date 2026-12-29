import { getCanvasPixelsPerMm } from '../engines/AxisLab_NestingEngine';
import { MULTI_SHEET_GAP_MM } from '../engines/AxisLab_SheetConstants';
import { findFreePlacementPosition } from '../engines/AxisLab_SmartPlacement';
import type { CanvasItem } from './types';

export interface SpawnRectBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export function getItemAxisAlignedBoxPx(
  item: Pick<CanvasItem, 'widthMm' | 'heightMm' | 'rotation' | 'scale' | 'scaleX' | 'scaleY'>,
  xPos: number,
  yPos: number,
  scalePx: number
): SpawnRectBox {
  const sx = Math.max(0.05, Number(item.scaleX ?? item.scale ?? 1) || 1);
  const sy = Math.max(0.05, Number(item.scaleY ?? item.scale ?? 1) || 1);
  const baseW = Math.max(16, (Number(item.widthMm) || 40) * sx * scalePx);
  const baseH = Math.max(16, (Number(item.heightMm) || 40) * sy * scalePx);
  const rad = ((Number(item.rotation) || 0) * Math.PI) / 180;
  const cosA = Math.abs(Math.cos(rad));
  const sinA = Math.abs(Math.sin(rad));
  const w = Math.max(16, baseW * cosA + baseH * sinA);
  const h = Math.max(16, baseW * sinA + baseH * cosA);
  return {
    left: xPos - w / 2,
    right: xPos + w / 2,
    top: yPos - h / 2,
    bottom: yPos + h / 2,
    cx: xPos,
    cy: yPos,
    w,
    h,
  };
}

export function rectsOverlapWithGap(a: SpawnRectBox, b: SpawnRectBox, gapPx: number): boolean {
  return (
    a.left < b.right + gapPx - 0.25 &&
    a.right > b.left - gapPx + 0.25 &&
    a.top < b.bottom + gapPx - 0.25 &&
    a.bottom > b.top - gapPx + 0.25
  );
}

export function findNonOverlappingSpawnClusterOffset(
  existingItems: CanvasItem[],
  movingItems: Array<Pick<CanvasItem, 'x' | 'y' | 'widthMm' | 'heightMm' | 'rotation' | 'scale' | 'scaleX' | 'scaleY'>>,
  sheetWidthMm: number,
  sheetHeightMm: number,
  marginMm: number,
  gapMm: number,
  preferOrigin = false
): { dx: number; dy: number; placedInsideSheet: boolean; hasCollision: boolean } {
  const scalePx = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);
  const halfSheetW = (sheetWidthMm * scalePx) / 2;
  const halfSheetH = (sheetHeightMm * scalePx) / 2;
  const marginPx = Math.max(0, marginMm * scalePx);
  const gapPx = Math.max(2, gapMm * scalePx);
  const minX = -halfSheetW + marginPx;
  const maxX = halfSheetW - marginPx;
  const minY = -halfSheetH + marginPx;
  const maxY = halfSheetH - marginPx;

  const existingBoxes = existingItems.map((it) =>
    getItemAxisAlignedBoxPx(it, it.x, it.y, scalePx)
  );
  const movingBoxes = movingItems.map((it) =>
    getItemAxisAlignedBoxPx(it, it.x, it.y, scalePx)
  );

  if (movingBoxes.length === 0) {
    return { dx: 0, dy: 0, placedInsideSheet: true, hasCollision: false };
  }

  let clusterLeft = Infinity;
  let clusterRight = -Infinity;
  let clusterTop = Infinity;
  let clusterBottom = -Infinity;
  for (const b of movingBoxes) {
    if (b.left < clusterLeft) clusterLeft = b.left;
    if (b.right > clusterRight) clusterRight = b.right;
    if (b.top < clusterTop) clusterTop = b.top;
    if (b.bottom > clusterBottom) clusterBottom = b.bottom;
  }
  const clusterW = clusterRight - clusterLeft;
  const clusterH = clusterBottom - clusterTop;

  const fitsInSheet = (dx: number, dy: number): boolean =>
    clusterLeft + dx >= minX - 0.5 &&
    clusterRight + dx <= maxX + 0.5 &&
    clusterTop + dy >= minY - 0.5 &&
    clusterBottom + dy <= maxY + 0.5;

  const hitsExisting = (dx: number, dy: number): boolean => {
    for (let i = 0; i < movingBoxes.length; i++) {
      const m = movingBoxes[i];
      const moved: SpawnRectBox = {
        left: m.left + dx,
        right: m.right + dx,
        top: m.top + dy,
        bottom: m.bottom + dy,
        cx: m.cx + dx,
        cy: m.cy + dy,
        w: m.w,
        h: m.h,
      };
      for (let j = 0; j < existingBoxes.length; j++) {
        if (rectsOverlapWithGap(moved, existingBoxes[j], gapPx)) {
          return true;
        }
      }
    }
    return false;
  };

  if (existingBoxes.length === 0 && fitsInSheet(0, 0)) {
    return { dx: 0, dy: 0, placedInsideSheet: true, hasCollision: false };
  }

  if (!preferOrigin) {
    // Try immediate neighbors around the original cluster first (Right, Above, Left, Below, Diagonals)
    const stepX = clusterW + gapPx;
    const stepY = clusterH + gapPx;
    const directCandidates: Array<[number, number]> = [
      [stepX, 0],
      [0, -stepY],
      [-stepX, 0],
      [0, stepY],
      [stepX, -stepY],
      [-stepX, -stepY],
      [stepX, stepY],
      [-stepX, stepY],
      [stepX * 2, 0],
      [0, -stepY * 2],
    ];
    for (const [dx, dy] of directCandidates) {
      const rdx = Math.round(dx * 10) / 10;
      const rdy = Math.round(dy * 10) / 10;
      if (fitsInSheet(rdx, rdy) && !hitsExisting(rdx, rdy)) {
        return { dx: rdx, dy: rdy, placedInsideSheet: true, hasCollision: false };
      }
    }
  } else if (fitsInSheet(0, 0) && !hitsExisting(0, 0)) {
    return { dx: 0, dy: 0, placedInsideSheet: true, hasCollision: false };
  }

  // Full sheet grid scan (bottom-left -> top-right) with adaptive stride
  const strideX = Math.max(12, Math.min(Math.max(18, clusterW * 0.5), 48 * scalePx));
  const strideY = Math.max(12, Math.min(Math.max(18, clusterH * 0.5), 48 * scalePx));
  const startLeft = minX;
  const endLeft = maxX - clusterW;
  const startTop = maxY - clusterH;
  const endTop = minY;

  if (endLeft >= startLeft && startTop >= endTop) {
    let iterations = 0;
    const maxIterations = 2400;
    for (let top = startTop; top >= endTop - 0.5 && iterations < maxIterations; top -= strideY) {
      const clampedTop = Math.max(top, endTop);
      for (let left = startLeft; left <= endLeft + 0.5 && iterations < maxIterations; left += strideX) {
        const clampedLeft = Math.min(left, endLeft);
        iterations += 1;
        const dx = Math.round((clampedLeft - clusterLeft) * 10) / 10;
        const dy = Math.round((clampedTop - clusterTop) * 10) / 10;
        if (!hitsExisting(dx, dy)) {
          return { dx, dy, placedInsideSheet: true, hasCollision: false };
        }
      }
    }

    // Second pass: snap tightly to right/above edges of existing parts (bottom-aligned)
    for (let i = 0; i < existingBoxes.length; i++) {
      const ex = existingBoxes[i];
      const snapCandidates: Array<[number, number]> = [
        [ex.right + gapPx - clusterLeft, ex.bottom - clusterH - clusterTop],
        [ex.left - clusterLeft, ex.top - gapPx - clusterH - clusterTop],
        [ex.left - gapPx - clusterW - clusterLeft, ex.bottom - clusterH - clusterTop],
        [ex.left - clusterLeft, ex.bottom + gapPx - clusterTop],
      ];
      for (const [dx, dy] of snapCandidates) {
        const rdx = Math.round(dx * 10) / 10;
        const rdy = Math.round(dy * 10) / 10;
        if (fitsInSheet(rdx, rdy) && !hitsExisting(rdx, rdy)) {
          return { dx: rdx, dy: rdy, placedInsideSheet: true, hasCollision: false };
        }
      }
    }
  }

  // Fallback: place neatly offset inside sheet bounds if sheet is completely full
  const nudgeStep = Math.max(10, Math.min(28, gapPx * 1.5));
  const fallbackIdx = (existingItems.length % 8) + 1;
  let fdx = fallbackIdx * nudgeStep;
  let fdy = fallbackIdx * nudgeStep;
  if (!fitsInSheet(fdx, fdy)) {
    const clampedLeft = Math.max(minX, Math.min(maxX - clusterW, clusterLeft + (fallbackIdx % 4) * nudgeStep));
    const clampedTop = Math.max(minY, Math.min(maxY - clusterH, clusterTop + (fallbackIdx % 4) * nudgeStep));
    fdx = Math.round((clampedLeft - clusterLeft) * 10) / 10;
    fdy = Math.round((clampedTop - clusterTop) * 10) / 10;
  }
  return {
    dx: Math.round(fdx * 10) / 10,
    dy: Math.round(fdy * 10) / 10,
    placedInsideSheet: fitsInSheet(fdx, fdy),
    hasCollision: true,
  };
}

export function findNonOverlappingSpawnPosition(
  existingItems: CanvasItem[],
  newItem: Pick<CanvasItem, 'widthMm' | 'heightMm' | 'rotation' | 'scale' | 'scaleX' | 'scaleY'>,
  sheetWidthMm: number,
  sheetHeightMm: number,
  marginMm: number,
  gapMm: number
): { x: number; y: number; placedInsideSheet: boolean; hasCollision: boolean } {
  const pxScale = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);
  const res = findFreePlacementPosition(existingItems, newItem, {
    sheetWidthMm,
    sheetHeightMm,
    pxPerMm: pxScale,
    marginMm: Math.max(10, Number(marginMm) || 10),
    gapMm: Math.max(10, Number(gapMm) || 10),
    sheetGapMm: MULTI_SHEET_GAP_MM,
  });
  return {
    x: res.x,
    y: res.y,
    placedInsideSheet: res.placedInsideSheet,
    hasCollision: res.hasCollision,
  };
}
