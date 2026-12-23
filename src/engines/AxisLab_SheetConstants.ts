/**
 * Single source of truth for horizontal multi-sheet pagination geometry
 * shared across NestingEngine, NestingWorker, MultiSheetEngine, PreflightEngine, and Canvas UI.
 */
export const MULTI_SHEET_GAP_MM = 100;

export function getSheetPitchMm(
  sheetWidthMm: number,
  sheetGapMm: number = MULTI_SHEET_GAP_MM
): number {
  return Math.max(10, Number(sheetWidthMm) || 1200) + Math.max(0, Number(sheetGapMm) || 0);
}

export function getSheetCenterXMm(
  sheetIndex: number,
  sheetWidthMm: number,
  sheetGapMm: number = MULTI_SHEET_GAP_MM
): number {
  return Math.max(0, sheetIndex) * getSheetPitchMm(sheetWidthMm, sheetGapMm);
}

/**
 * Determines how many horizontal sheets are currently occupied by items (minimum 1).
 * Uses each item's center X coordinate mapped onto sheet pitch intervals.
 */
export function computeActiveSheetCount(
  items: Array<{ x?: number }>,
  pxPerMm: number,
  sheetWidthMm: number,
  sheetGapMm: number = MULTI_SHEET_GAP_MM,
  hintedSheetsCount: number = 1
): number {
  const safePx = pxPerMm > 0 ? pxPerMm : 1;
  const safeW = Math.max(10, Number(sheetWidthMm) || 1200);
  const pitch = getSheetPitchMm(safeW, sheetGapMm);
  let maxSheetIdx = Math.max(0, Math.floor((Number(hintedSheetsCount) || 1) - 1));
  for (const it of items) {
    const xMm = (Number(it?.x) || 0) / safePx;
    if (xMm > safeW * 0.5) {
      const idx = Math.floor((xMm + safeW * 0.5 + sheetGapMm * 0.5) / pitch);
      if (idx > maxSheetIdx && idx < 100) maxSheetIdx = idx;
    }
  }
  return maxSheetIdx + 1;
}

/**
 * Returns the nearest sheet index (0-based) whose horizontal center is closest to `xMm`.
 */
export function resolveNearestSheetIndex(
  xMm: number,
  sheetWidthMm: number,
  sheetGapMm: number = MULTI_SHEET_GAP_MM,
  maxSheetCount: number = 1
): number {
  const pitch = getSheetPitchMm(sheetWidthMm, sheetGapMm);
  const rawIdx = Math.round(xMm / pitch);
  return Math.max(0, Math.min(Math.max(0, maxSheetCount - 1), rawIdx));
}
