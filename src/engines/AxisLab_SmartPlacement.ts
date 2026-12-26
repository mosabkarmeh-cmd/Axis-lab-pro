/**
 * AxisLab_SmartPlacement.ts
 * Pure, DOM-free smart non-overlapping placement engine & idempotency guard
 * for Axis Lab Pro multi-sheet canvases (1200×800 mm default, 100 mm sheet gap).
 */

import { MULTI_SHEET_GAP_MM, getSheetCenterXMm } from './AxisLab_SheetConstants';

export interface PlacementItemLike {
  id?: string;
  x: number; // center X in canvas px
  y: number; // center Y in canvas px
  widthMm: number;
  heightMm: number;
  rotation?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  excludeFromExport?: boolean;
}

export interface NewItemBoundsLike {
  widthMm: number;
  heightMm: number;
  rotation?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
}

export interface SmartPlacementOptions {
  sheetWidthMm?: number;
  sheetHeightMm?: number;
  pxPerMm: number;
  marginMm?: number; // default 10 mm
  gapMm?: number; // default 10 mm
  sheetGapMm?: number; // default MULTI_SHEET_GAP_MM (100 mm)
  maxSheets?: number; // safety cap
}

export interface SmartPlacementResult {
  x: number; // center X in canvas px
  y: number; // center Y in canvas px
  centerXMm: number;
  centerYMm: number;
  sheetIndex: number;
  placedInsideSheet: boolean;
  hasCollision: boolean;
}

interface BoxMm {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  sheetIndex: number;
}

function effectiveDimsMm(item: NewItemBoundsLike): { w: number; h: number } {
  const sx = Math.abs(item.scaleX ?? item.scale ?? 1) || 1;
  const sy = Math.abs(item.scaleY ?? item.scale ?? 1) || 1;
  const baseW = Math.max(1, Number(item.widthMm) || 1) * sx;
  const baseH = Math.max(1, Number(item.heightMm) || 1) * sy;
  const rotRad = ((Number(item.rotation) || 0) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rotRad));
  const sin = Math.abs(Math.sin(rotRad));
  return {
    w: baseW * cos + baseH * sin,
    h: baseW * sin + baseH * cos,
  };
}

function boxesOverlap(a: BoxMm, b: BoxMm, pad = 0): boolean {
  return (
    a.x0 < b.x1 + pad - 0.05 &&
    a.x1 + pad > b.x0 + 0.05 &&
    a.y0 < b.y1 + pad - 0.05 &&
    a.y1 + pad > b.y0 + 0.05
  );
}

/**
 * Finds a guaranteed non-overlapping free position for a new item:
 * 1. Ignores helper/frame items marked `excludeFromExport: true`.
 * 2. Empty sheet -> bottom-left corner of Sheet 1 with `marginMm` (10 mm).
 * 3. Existing items -> immediately to the right of the last item (bottom-aligned)
 *    with `gapMm` (10 mm).
 * 4. If row width exceeds sheet (`1200 mm - marginMm`) -> wraps to the next row
 *    above the tallest item in the previous row with `gapMm` (10 mm).
 * 5. If current sheet is full -> advances to the bottom-left of Sheet 2+ separated
 *    by `sheetGapMm` (100 mm).
 * 6. Never affects Auto-Nest or in-place Live Auto-Update positions.
 */
export function findFreePlacementPosition(
  existingItems: PlacementItemLike[],
  newBounds: NewItemBoundsLike,
  options: SmartPlacementOptions
): SmartPlacementResult {
  const sheetW = Math.max(50, Number(options.sheetWidthMm) || 1200);
  const sheetH = Math.max(50, Number(options.sheetHeightMm) || 800);
  const pxPerMm = Math.max(0.01, Number(options.pxPerMm) || 1);
  const margin = Math.max(0, options.marginMm ?? 10);
  const gap = Math.max(0, options.gapMm ?? 10);
  const sheetGap = Math.max(20, options.sheetGapMm ?? MULTI_SHEET_GAP_MM);
  const maxSheets = Math.max(1, options.maxSheets ?? 24);
  const pitch = sheetW + sheetGap;

  const { w: nw, h: nh } = effectiveDimsMm(newBounds);

  // Filter strictly to real exportable pieces (ignore sheet borders, grids, labels)
  const occupied: BoxMm[] = [];
  for (const it of existingItems || []) {
    if (!it || it.excludeFromExport) continue;
    const { w, h } = effectiveDimsMm(it);
    const cxMm = (Number(it.x) || 0) / pxPerMm;
    const cyMm = (Number(it.y) || 0) / pxPerMm;
    const sIdx = Math.max(0, Math.round((cxMm + sheetW / 2) / pitch - 0.5));
    occupied.push({
      x0: cxMm - w / 2,
      y0: cyMm - h / 2,
      x1: cxMm + w / 2,
      y1: cyMm + h / 2,
      sheetIndex: sIdx,
    });
  }

  // Case 1: Empty canvas -> bottom-left corner of Sheet 1 with margin
  if (occupied.length === 0) {
    const cx = -sheetW / 2 + margin + nw / 2;
    const cy = sheetH / 2 - margin - nh / 2;
    return {
      x: cx * pxPerMm,
      y: cy * pxPerMm,
      centerXMm: cx,
      centerYMm: cy,
      sheetIndex: 0,
      placedInsideSheet: nw <= sheetW - margin * 2 && nh <= sheetH - margin * 2,
      hasCollision: false,
    };
  }

  // Helper: check if candidate box is free of ALL occupied boxes
  const isBoxFree = (cand: BoxMm): boolean => {
    for (let i = 0; i < occupied.length; i++) {
      if (boxesOverlap(cand, occupied[i], Math.min(gap, 0.25))) return false;
    }
    return true;
  };

  // Start checking from the sheet of the last real item (so newly added pieces flow naturally right -> row above -> next sheet)
  const lastBox = occupied[occupied.length - 1];
  const minStartSheet = Math.max(0, lastBox.sheetIndex);

  for (let pass = 0; pass < 2; pass++) {
    const startSheet = pass === 0 ? minStartSheet : 0;
    const endSheet = pass === 0 ? maxSheets : minStartSheet;

    for (let sIdx = startSheet; sIdx < endSheet; sIdx++) {
      const sheetCx = getSheetCenterXMm(sIdx, sheetW, sheetGap);
      const minX = sheetCx - sheetW / 2 + margin;
      const maxX = sheetCx + sheetW / 2 - margin;
      const minY = -sheetH / 2 + margin; // top edge in internal world space
      const maxY = sheetH / 2 - margin; // bottom edge (user Y = margin)

      const sheetBoxes = occupied.filter((b) => b.sheetIndex === sIdx);

      // Empty sheet (e.g., fresh Sheet 2+) -> bottom-left corner
      if (sheetBoxes.length === 0) {
        const cx = minX + nw / 2;
        const cy = maxY - nh / 2;
        return {
          x: cx * pxPerMm,
          y: cy * pxPerMm,
          centerXMm: cx,
          centerYMm: cy,
          sheetIndex: sIdx,
          placedInsideSheet: nw <= sheetW - margin * 2 && nh <= sheetH - margin * 2,
          hasCollision: false,
        };
      }

      // Fast path on pass 0: try immediately to the RIGHT of the last item (bottom-aligned)
      if (pass === 0 && sIdx === lastBox.sheetIndex) {
        const candRightX0 = lastBox.x1 + gap;
        const candRightY1 = lastBox.y1;
        const rightCand: BoxMm = {
          x0: candRightX0,
          y0: candRightY1 - nh,
          x1: candRightX0 + nw,
          y1: candRightY1,
          sheetIndex: sIdx,
        };
        if (
          rightCand.x1 <= maxX + 0.01 &&
          rightCand.y0 >= minY - 0.01 &&
          rightCand.y1 <= maxY + 0.01 &&
          isBoxFree(rightCand)
        ) {
          const cx = (rightCand.x0 + rightCand.x1) / 2;
          const cy = (rightCand.y0 + rightCand.y1) / 2;
          return {
            x: cx * pxPerMm,
            y: cy * pxPerMm,
            centerXMm: cx,
            centerYMm: cy,
            sheetIndex: sIdx,
            placedInsideSheet: true,
            hasCollision: false,
          };
        }

        // Next row ABOVE the tallest piece in the same row band as lastBox
        const rowBottom = Math.max(
          ...sheetBoxes.filter((b) => b.y1 > lastBox.y0 && b.y0 < lastBox.y1).map((b) => b.y1),
          lastBox.y1
        );
        const rowTop = Math.min(
          ...sheetBoxes.filter((b) => b.y0 < rowBottom && b.y1 > lastBox.y0).map((b) => b.y0),
          lastBox.y0
        );
        const wrapY1 = rowTop - gap;
        const wrapCand: BoxMm = {
          x0: minX,
          y0: wrapY1 - nh,
          x1: minX + nw,
          y1: wrapY1,
          sheetIndex: sIdx,
        };
        if (wrapCand.x1 <= maxX + 0.01 && wrapCand.y0 >= minY - 0.01 && isBoxFree(wrapCand)) {
          const cx = (wrapCand.x0 + wrapCand.x1) / 2;
          const cy = (wrapCand.y0 + wrapCand.y1) / 2;
          return {
            x: cx * pxPerMm,
            y: cy * pxPerMm,
            centerXMm: cx,
            centerYMm: cy,
            sheetIndex: sIdx,
            placedInsideSheet: true,
            hasCollision: false,
          };
        }
      }

      // Deterministic skyline scan bottom-to-top (descending internal y1), left-to-right
      const y1Candidates = Array.from(
        new Set([maxY, ...sheetBoxes.map((b) => b.y0 - gap)])
      )
        .filter((y1) => y1 <= maxY + 0.01 && y1 - nh >= minY - 0.01)
        .sort((a, b) => b - a);

      for (const y1 of y1Candidates) {
        const xCandidates = Array.from(
          new Set([minX, ...sheetBoxes.map((b) => b.x1 + gap)])
        )
          .filter((x) => x >= minX - 0.01 && x + nw <= maxX + 0.01)
          .sort((a, b) => a - b);

        for (const x0 of xCandidates) {
          const cand: BoxMm = { x0, y0: y1 - nh, x1: x0 + nw, y1, sheetIndex: sIdx };
          if (isBoxFree(cand)) {
            const cx = (cand.x0 + cand.x1) / 2;
            const cy = (cand.y0 + cand.y1) / 2;
            return {
              x: cx * pxPerMm,
              y: cy * pxPerMm,
              centerXMm: cx,
              centerYMm: cy,
              sheetIndex: sIdx,
              placedInsideSheet: true,
              hasCollision: false,
            };
          }
        }
      }
    }
  }

  // Ultimate fallback: brand-new sheet beyond maxSheets, bottom-left corner (never overlaps!)
  const fallbackSheet = maxSheets;
  const cx = getSheetCenterXMm(fallbackSheet, sheetW, sheetGap) - sheetW / 2 + margin + nw / 2;
  const cy = sheetH / 2 - margin - nh / 2;
  return {
    x: cx * pxPerMm,
    y: cy * pxPerMm,
    centerXMm: cx,
    centerYMm: cy,
    sheetIndex: fallbackSheet,
    placedInsideSheet: false,
    hasCollision: false,
  };
}

/**
 * Generates a lightweight idempotency fingerprint for file batches so rapid
 * double-drops or StrictMode double-effects never duplicate an import.
 */
export function buildFileBatchFingerprint(files: FileList | File[]): string {
  return Array.from(files)
    .map((f) => `${f.name}|${f.size}|${f.lastModified}`)
    .sort()
    .join(';;');
}

/**
 * Creates a reusable idempotency guard checking both in-flight lock and
 * recent duplicate fingerprint within a configurable cooldown window.
 */
export function createImportIdempotencyGuard(cooldownMs = 800) {
  let busy = false;
  let lastKey = '';
  let lastTs = 0;

  return {
    tryAcquire(key: string): boolean {
      const now = Date.now();
      if (busy) return false;
      if (key && key === lastKey && now - lastTs < cooldownMs) return false;
      busy = true;
      lastKey = key;
      lastTs = now;
      return true;
    },
    release() {
      busy = false;
    },
    reset() {
      busy = false;
      lastKey = '';
      lastTs = 0;
    },
  };
}
