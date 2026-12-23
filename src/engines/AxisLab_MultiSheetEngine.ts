import {
  runMaxRectsNesting,
  NestableItem,
  NestingStrategyId,
  getCanvasPixelsPerMm,
} from './AxisLab_NestingEngine';
import { MULTI_SHEET_GAP_MM } from './AxisLab_SheetConstants';

export interface MultiSheetPlanItem<T extends NestableItem> extends NestableItem {
  sheetIndex: number;
  original?: T;
}

export interface SingleSheetSummary<T extends NestableItem> {
  sheetIndex: number;
  labelAr: string;
  items: T[];
  itemCount: number;
  utilizationPercent: number;
  wastePercent: number;
  areaUsedCm2: number;
}

export interface MultiSheetNestingPlan<T extends NestableItem> {
  sheets: SingleSheetSummary<T>[];
  totalSheets: number;
  totalItems: number;
  itemSheetMap: Record<string, number>;
  avgUtilizationPercent: number;
  oversizedItemIds: string[];
}

export interface MultiSheetConfig {
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginMm?: number;
  partSpacingMm?: number;
  strategyId?: string;
}

/**
 * Automatically partitions items across multiple sheets (Sheet 1, Sheet 2, ...)
 * whenever parts exceed a single sheet's usable area or collide outside bounds.
 * Each sheet is individually packed with performAutoNesting for tight interlocking.
 */
export function planMultiSheetNesting<T extends NestableItem>(
  rawItems: T[],
  config: MultiSheetConfig
): MultiSheetNestingPlan<T> {
  const sheetW = Math.max(100, Number(config.sheetWidthMm) || 1200);
  const sheetH = Math.max(100, Number(config.sheetHeightMm) || 800);
  const margin = Math.max(2, Number(config.marginMm) || 5);
  const spacing = Math.max(1, Number(config.partSpacingMm) || 5);
  const usableW = Math.max(20, sheetW - margin * 2);
  const usableH = Math.max(20, sheetH - margin * 2);
  const usableArea = usableW * usableH;
  const pxPerMm = getCanvasPixelsPerMm(sheetW, sheetH);

  const validItems = rawItems.filter(
    (it) => it && !it.isSheetGuide && it.id !== 'sheet-boundary-guide'
  );
  if (validItems.length === 0) {
    return {
      sheets: [],
      totalSheets: 0,
      totalItems: 0,
      itemSheetMap: {},
      avgUtilizationPercent: 0,
      oversizedItemIds: [],
    };
  }

  // Sort largest area first (First-Fit Decreasing bin packing across sheets)
  const sorted = [...validItems].sort((a, b) => {
    const aArea = (Number(a.widthMm) || 100) * (Number(a.heightMm) || 100);
    const bArea = (Number(b.widthMm) || 100) * (Number(b.heightMm) || 100);
    return bArea - aArea;
  });

  const oversizedItemIds: string[] = [];
  const buckets: T[][] = [];
  const bucketArea: number[] = [];

  for (const item of sorted) {
    const w = Math.max(4, Number(item.widthMm) || 80) + spacing;
    const h = Math.max(4, Number(item.heightMm) || 80) + spacing;
    const fitsNormal = w <= usableW + spacing && h <= usableH + spacing;
    const fitsRot = h <= usableW + spacing && w <= usableH + spacing;
    if (!fitsNormal && !fitsRot) {
      oversizedItemIds.push(item.id);
    }
    // Use tighter footprint budget (0.94 of padded bbox for mixed shapes, 0.98 usable sheet target)
    // to prevent premature splitting into underfilled extra sheets.
    const partBudget = Math.max(1, w * h * 0.9);

    let placedBucket = -1;
    let bestRemaining = Number.POSITIVE_INFINITY;
    for (let s = 0; s < buckets.length; s++) {
      const remaining = usableArea * 0.98 - (bucketArea[s] + partBudget);
      if (remaining >= 0 && remaining < bestRemaining) {
        bestRemaining = remaining;
        placedBucket = s;
      }
    }
    if (placedBucket < 0) {
      buckets.push([]);
      bucketArea.push(0);
      placedBucket = buckets.length - 1;
    }
    buckets[placedBucket].push(item);
    bucketArea[placedBucket] += partBudget;
  }

  // Refine each sheet with real runMaxRectsNesting & split out any item that still overflows bounds
  const finalSheetsItems: T[][] = [];
  const pendingOverflow: T[] = [];
  const halfW = sheetW * 0.5 + 1.5;
  const halfH = sheetH * 0.5 + 1.5;

  const isInsideSheet = (it: NestableItem): boolean => {
    const sx = Math.abs(Number(it.scaleX ?? it.scale ?? 1));
    const sy = Math.abs(Number(it.scaleY ?? it.scale ?? 1));
    const w = Math.max(4, Number(it.widthMm) || 50) * sx;
    const h = Math.max(4, Number(it.heightMm) || 50) * sy;
    const rad = ((Number(it.rotation) || 0) * Math.PI) / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    const effHalfW = (w * c + h * s) * 0.5;
    const effHalfH = (w * s + h * c) * 0.5;
    const cxMm = (Number(it.x) || 0) / pxPerMm;
    const cyMm = (Number(it.y) || 0) / pxPerMm;
    return (
      cxMm - effHalfW >= -halfW &&
      cxMm + effHalfW <= halfW &&
      cyMm - effHalfH >= -halfH &&
      cyMm + effHalfH <= halfH
    );
  };

  const nestOnSheet = (batch: T[]) =>
    runMaxRectsNesting(batch, {
      sheetWidth: sheetW,
      sheetHeight: sheetH,
      sheetMargin: margin,
      partSpacing: spacing,
      allowRotation90: true,
      fastNesting: false,
      strategy: (config.strategyId as NestingStrategyId) || 'AUTO_TOURNAMENT',
      prioritizeCompactness: true,
    });

  for (const bucket of buckets) {
    const res = nestOnSheet(bucket);
    const keep: T[] = [];
    for (const placed of res.items) {
      if (oversizedItemIds.includes(placed.id) || isInsideSheet(placed)) {
        keep.push(placed as T);
      } else {
        pendingOverflow.push(placed as T);
      }
    }
    if (keep.length > 0) finalSheetsItems.push(keep);
  }

  // First attempt to backfill overflow items directly into spare space on existing sheets
  // (biggest win: eliminates nearly empty trailing sheets with only a few small items!)
  if (pendingOverflow.length > 0 && finalSheetsItems.length > 0) {
    const stillOverflow: T[] = [];
    pendingOverflow.sort((a, b) => {
      const aA = (Number(a.widthMm) || 50) * (Number(a.heightMm) || 50);
      const bA = (Number(b.widthMm) || 50) * (Number(b.heightMm) || 50);
      return bA - aA;
    });
    for (const item of pendingOverflow) {
      if (oversizedItemIds.includes(item.id)) {
        stillOverflow.push(item);
        continue;
      }
      let backfilled = false;
      for (let s = 0; s < finalSheetsItems.length; s++) {
        const trial = nestOnSheet([...finalSheetsItems[s], item]);
        if (trial.metrics.sheetsUsedCount === 1 && trial.items.every(isInsideSheet)) {
          finalSheetsItems[s] = trial.items as T[];
          backfilled = true;
          break;
        }
      }
      if (!backfilled) {
        stillOverflow.push(item);
      }
    }
    pendingOverflow.splice(0, pendingOverflow.length, ...stillOverflow);
  }

  // Drain any remaining overflow items onto additional sheets (bounded loop safety)
  let safety = 0;
  while (pendingOverflow.length > 0 && safety < 20) {
    safety++;
    const batch = pendingOverflow.splice(0, pendingOverflow.length);
    const res = nestOnSheet(batch);
    const keep: T[] = [];
    for (const placed of res.items) {
      if (keep.length === 0 || isInsideSheet(placed)) {
        keep.push(placed as T);
      } else {
        pendingOverflow.push(placed as T);
      }
    }
    if (keep.length > 0) finalSheetsItems.push(keep);
  }

  // Also compare against direct full-batch MaxRects auto-pagination:
  // if MaxRects packs all parts onto STRICTLY fewer sheets, adopt it to eliminate wasted trailing sheets!
  if (validItems.length <= 120 && finalSheetsItems.length >= 2) {
    const directRes = nestOnSheet(validItems);
    const directSheetsCount = directRes.metrics.sheetsUsedCount || 1;
    if (directSheetsCount < finalSheetsItems.length && directRes.metrics.unplacedCount === 0) {
      const sheetGapMm = MULTI_SHEET_GAP_MM;
      const pitchMm = sheetW + sheetGapMm;
      const regrouped: T[][] = Array.from({ length: directSheetsCount }, () => []);
      for (const placed of directRes.items) {
        const cxMm = (Number(placed.x) || 0) / pxPerMm;
        // Sheet 0 is centered at 0; sheet k is shifted by k * (sheetW + sheetGapMm)
        const sIdx = Math.max(
          0,
          Math.min(directSheetsCount - 1, Math.round((cxMm + sheetW * 0.5 - sheetW * 0.5) / pitchMm))
        );
        const recenteredX = placed.x - sIdx * pitchMm * pxPerMm;
        regrouped[sIdx].push({ ...(placed as T), x: Math.round(recenteredX * 10) / 10 });
      }
      const nonEmpty = regrouped.filter((g) => g.length > 0);
      if (nonEmpty.length < finalSheetsItems.length && nonEmpty.every((g) => g.every(isInsideSheet))) {
        finalSheetsItems.splice(0, finalSheetsItems.length, ...nonEmpty);
      }
    }
  }

  const itemSheetMap: Record<string, number> = {};
  const sheets: SingleSheetSummary<T>[] = finalSheetsItems.map((itemsOnSheet, sheetIdx) => {
    let areaMm2 = 0;
    for (const it of itemsOnSheet) {
      const sx = Math.abs(Number(it.scaleX ?? it.scale ?? 1));
      const sy = Math.abs(Number(it.scaleY ?? it.scale ?? 1));
      areaMm2 += Math.max(1, (Number(it.widthMm) || 50) * sx * (Number(it.heightMm) || 50) * sy);
      itemSheetMap[it.id] = sheetIdx;
    }
    const util = Number(Math.min(100, (areaMm2 / Math.max(1, sheetW * sheetH)) * 100).toFixed(1));
    return {
      sheetIndex: sheetIdx,
      labelAr: `لوح ${sheetIdx + 1}`,
      items: itemsOnSheet,
      itemCount: itemsOnSheet.length,
      utilizationPercent: util,
      wastePercent: Number(Math.max(0, 100 - util).toFixed(1)),
      areaUsedCm2: Math.round(areaMm2 / 100),
    };
  });

  const avgUtil =
    sheets.length > 0
      ? Number(
          (sheets.reduce((acc, s) => acc + s.utilizationPercent, 0) / sheets.length).toFixed(1)
        )
      : 0;

  return {
    sheets,
    totalSheets: sheets.length,
    totalItems: validItems.length,
    itemSheetMap,
    avgUtilizationPercent: avgUtil,
    oversizedItemIds,
  };
}
