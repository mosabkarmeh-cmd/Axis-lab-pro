/**
 * AxisLab_PricingEngine.ts
 * Isolated, offline-first CO2 Laser automated pricing & costing engine.
 * Zero dependencies on Canvas/DOM/Fabric — safe in browser, Web Workers, and Node QA tests.
 */

export type MaterialCostingMode = 'used_area' | 'full_sheets';

export interface PricingMaterialPreset {
  id: string;
  nameAr: string;
  thicknessMm: number;
  sheetPrice: number; // Price per 1200x800mm reference sheet
  cutSpeedMmS: number; // Default CO2 cut speed (mm/s)
  engraveSpeedMmS: number; // Default CO2 vector/mark engrave speed (mm/s)
  engraveRateMm2PerMin: number; // Default raster/area engrave throughput (mm²/min)
}

export interface PricingWorkshopSettings {
  currency: string;
  selectedPresetId: string;
  costingMode: MaterialCostingMode;
  sheetPriceOverride: number | null;
  cutSpeedOverride: number | null;
  engraveSpeedOverride: number | null;
  engraveRateOverride: number | null;
  wastePercent: number; // Used in 'used_area' mode
  travelOverheadPercent: number; // Head rapid travel & acceleration overhead (default 15%)
  laserMinuteRate: number; // Machine cost per minute
  setupDesignFee: number; // Optional design / setup fee
  profitMarginPercent: number; // Profit markup % applied to net cost
}

export interface PricingGeometryInputItem {
  id?: string;
  name?: string;
  cutLengthMm?: number;
  scoreLengthMm?: number;
  engraveLengthMm?: number;
  engraveAreaMm2?: number;
  engraveCount?: number;
  widthMm?: number;
  heightMm?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  excludeFromExport?: boolean;
}

export interface PricingGeometrySummary {
  piecesCount: number;
  sheetsCount: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  sheetAreaMm2: number;
  totalCutLengthMm: number;
  totalScoreLengthMm: number;
  totalEngraveLengthMm: number;
  totalEngraveAreaMm2: number;
  usedAreaMm2: number;
  surplusAreaMm2: number;
  usedSheetFraction: number;
}

export interface PricingBreakdown {
  geometry: PricingGeometrySummary;
  costingMode: MaterialCostingMode;
  currency: string;
  materialName: string;
  materialThicknessMm: number;
  cutSpeedMmS: number;
  engraveSpeedMmS: number;
  engraveRateMm2PerMin: number;
  sheetPrice: number;
  cutMinutes: number;
  scoreMinutes: number;
  engraveMinutes: number;
  rawMachineMinutes: number;
  travelOverheadPercent: number;
  totalMachineMinutes: number;
  materialCost: number;
  laserTimeCost: number;
  setupDesignFee: number;
  netCost: number;
  profitMarginPercent: number;
  profitAmount: number;
  finalQuote: number;
  unitPrice: number;
}

export interface ClientQuoteDocumentOptions {
  quoteNumber: string;
  dateIso?: string;
  clientName?: string;
  notes?: string;
}

export const PRICING_SETTINGS_STORAGE_KEY = 'axislab_pricing_settings_v2';
export const PRICING_PRESETS_STORAGE_KEY = 'axislab_pricing_presets_v2';

export const DEFAULT_PRICING_PRESETS: PricingMaterialPreset[] = [
  {
    id: 'plywood-3',
    nameAr: 'بليوود 3مم',
    thicknessMm: 3,
    sheetPrice: 12,
    cutSpeedMmS: 20,
    engraveSpeedMmS: 180,
    engraveRateMm2PerMin: 22000,
  },
  {
    id: 'plywood-4',
    nameAr: 'بليوود 4مم',
    thicknessMm: 4,
    sheetPrice: 16,
    cutSpeedMmS: 15,
    engraveSpeedMmS: 180,
    engraveRateMm2PerMin: 22000,
  },
  {
    id: 'plywood-6',
    nameAr: 'بليوود 6مم',
    thicknessMm: 6,
    sheetPrice: 24,
    cutSpeedMmS: 10,
    engraveSpeedMmS: 170,
    engraveRateMm2PerMin: 20000,
  },
  {
    id: 'mdf-3',
    nameAr: 'MDF 3مم',
    thicknessMm: 3,
    sheetPrice: 10,
    cutSpeedMmS: 22,
    engraveSpeedMmS: 200,
    engraveRateMm2PerMin: 24000,
  },
  {
    id: 'mdf-6',
    nameAr: 'MDF 6مم',
    thicknessMm: 6,
    sheetPrice: 18,
    cutSpeedMmS: 12,
    engraveSpeedMmS: 185,
    engraveRateMm2PerMin: 21000,
  },
  {
    id: 'acrylic-clear-3',
    nameAr: 'أكريليك شفاف 3مم',
    thicknessMm: 3,
    sheetPrice: 28,
    cutSpeedMmS: 16,
    engraveSpeedMmS: 210,
    engraveRateMm2PerMin: 20000,
  },
  {
    id: 'acrylic-black-3',
    nameAr: 'أكريليك أسود 3مم',
    thicknessMm: 3,
    sheetPrice: 30,
    cutSpeedMmS: 15,
    engraveSpeedMmS: 200,
    engraveRateMm2PerMin: 19000,
  },
  {
    id: 'acrylic-frosted-5',
    nameAr: 'أكريليك مثلج 5مم',
    thicknessMm: 5,
    sheetPrice: 46,
    cutSpeedMmS: 9,
    engraveSpeedMmS: 190,
    engraveRateMm2PerMin: 18000,
  },
  {
    id: 'natural-wood',
    nameAr: 'خشب طبيعي',
    thicknessMm: 5,
    sheetPrice: 36,
    cutSpeedMmS: 11,
    engraveSpeedMmS: 160,
    engraveRateMm2PerMin: 18000,
  },
];

export const DEFAULT_WORKSHOP_SETTINGS: PricingWorkshopSettings = {
  currency: '$',
  selectedPresetId: 'plywood-3',
  costingMode: 'full_sheets',
  sheetPriceOverride: null,
  cutSpeedOverride: null,
  engraveSpeedOverride: null,
  engraveRateOverride: null,
  wastePercent: 12,
  travelOverheadPercent: 15,
  laserMinuteRate: 0.75,
  setupDesignFee: 5,
  profitMarginPercent: 35,
};

function finiteNonNeg(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function finitePos(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function loadSavedPricingPresets(): PricingMaterialPreset[] {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_PRICING_PRESETS;
    const raw = localStorage.getItem(PRICING_PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRICING_PRESETS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_PRICING_PRESETS;
    const clean: PricingMaterialPreset[] = parsed
      .filter((p) => p && typeof p.id === 'string' && typeof p.nameAr === 'string')
      .map((p) => ({
        id: String(p.id),
        nameAr: String(p.nameAr),
        thicknessMm: finitePos(p.thicknessMm, 3),
        sheetPrice: finiteNonNeg(p.sheetPrice, 12),
        cutSpeedMmS: finitePos(p.cutSpeedMmS, 15),
        engraveSpeedMmS: finitePos(p.engraveSpeedMmS, 180),
        engraveRateMm2PerMin: finitePos(p.engraveRateMm2PerMin, 20000),
      }));
    return clean.length > 0 ? clean : DEFAULT_PRICING_PRESETS;
  } catch {
    return DEFAULT_PRICING_PRESETS;
  }
}

export function savePricingPresets(presets: PricingMaterialPreset[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PRICING_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function loadSavedWorkshopSettings(): PricingWorkshopSettings {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_WORKSHOP_SETTINGS;
    const raw = localStorage.getItem(PRICING_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_WORKSHOP_SETTINGS;
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return DEFAULT_WORKSHOP_SETTINGS;
    return {
      currency: typeof p.currency === 'string' && p.currency.trim() ? p.currency.trim().slice(0, 8) : '$',
      selectedPresetId: typeof p.selectedPresetId === 'string' ? p.selectedPresetId : 'plywood-3',
      costingMode: p.costingMode === 'used_area' ? 'used_area' : 'full_sheets',
      sheetPriceOverride: p.sheetPriceOverride === null || p.sheetPriceOverride === undefined ? null : finiteNonNeg(p.sheetPriceOverride, 0),
      cutSpeedOverride: p.cutSpeedOverride === null || p.cutSpeedOverride === undefined ? null : finiteNonNeg(p.cutSpeedOverride, 0),
      engraveSpeedOverride: p.engraveSpeedOverride === null || p.engraveSpeedOverride === undefined ? null : finiteNonNeg(p.engraveSpeedOverride, 0),
      engraveRateOverride: p.engraveRateOverride === null || p.engraveRateOverride === undefined ? null : finiteNonNeg(p.engraveRateOverride, 0),
      wastePercent: finiteNonNeg(p.wastePercent, 12),
      travelOverheadPercent: finiteNonNeg(p.travelOverheadPercent, 15),
      laserMinuteRate: finiteNonNeg(p.laserMinuteRate, 0.75),
      setupDesignFee: finiteNonNeg(p.setupDesignFee, 5),
      profitMarginPercent: finiteNonNeg(p.profitMarginPercent, 35),
    };
  } catch {
    return DEFAULT_WORKSHOP_SETTINGS;
  }
}

export function saveWorkshopSettings(settings: PricingWorkshopSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PRICING_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Extracts real cutting, scoring, engraving, and occupied area geometry from workspace items.
 * Strictly ignores any helper/guide frame marked `excludeFromExport: true`.
 */
export function extractPricingGeometry(
  items: PricingGeometryInputItem[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  sheetsCount: number
): PricingGeometrySummary {
  const safeW = finitePos(sheetWidthMm, 1200);
  const safeH = finitePos(sheetHeightMm, 800);
  const sheetAreaMm2 = safeW * safeH;
  const safeSheets = Math.max(1, Math.floor(finitePos(sheetsCount, 1)));

  let piecesCount = 0;
  let totalCutLengthMm = 0;
  let totalScoreLengthMm = 0;
  let totalEngraveLengthMm = 0;
  let totalEngraveAreaMm2 = 0;
  let usedAreaMm2 = 0;

  for (const it of items || []) {
    if (!it || it.excludeFromExport) continue;
    piecesCount++;
    const cutMm = finiteNonNeg(it.cutLengthMm, 0);
    const scoreMm = finiteNonNeg(it.scoreLengthMm, 0);
    const engraveLenMm = finiteNonNeg(it.engraveLengthMm, 0);
    const engraveCount = finiteNonNeg(it.engraveCount, 0);
    const sx = Math.abs(finitePos(it.scaleX ?? it.scale, 1));
    const sy = Math.abs(finitePos(it.scaleY ?? it.scale, 1));
    const wMm = finiteNonNeg(it.widthMm, 0) * sx;
    const hMm = finiteNonNeg(it.heightMm, 0) * sy;

    totalCutLengthMm += cutMm;
    totalScoreLengthMm += scoreMm;
    totalEngraveLengthMm += engraveLenMm > 0 ? engraveLenMm : engraveCount * 22;
    totalEngraveAreaMm2 += finiteNonNeg(it.engraveAreaMm2, 0);
    usedAreaMm2 += wMm * hMm;
  }

  const totalCapacityMm2 = sheetAreaMm2 * safeSheets;
  const surplusAreaMm2 = Math.max(0, totalCapacityMm2 - usedAreaMm2);
  const usedSheetFraction = sheetAreaMm2 > 0 ? usedAreaMm2 / sheetAreaMm2 : 0;

  return {
    piecesCount,
    sheetsCount: safeSheets,
    sheetWidthMm: safeW,
    sheetHeightMm: safeH,
    sheetAreaMm2,
    totalCutLengthMm: round2(totalCutLengthMm),
    totalScoreLengthMm: round2(totalScoreLengthMm),
    totalEngraveLengthMm: round2(totalEngraveLengthMm),
    totalEngraveAreaMm2: round2(totalEngraveAreaMm2),
    usedAreaMm2: round2(usedAreaMm2),
    surplusAreaMm2: round2(surplusAreaMm2),
    usedSheetFraction: Number.isFinite(usedSheetFraction) ? Number(usedSheetFraction.toFixed(4)) : 0,
  };
}

/**
 * Computes full financial breakdown & realistic CO2 laser runtime with strict
 * zero-division / NaN / Infinity safety guarantees.
 */
export function computeAxisPricingBreakdown(
  geometry: PricingGeometrySummary,
  preset: PricingMaterialPreset,
  settings: PricingWorkshopSettings,
  sharedCommonLineSavedMm = 0
): PricingBreakdown {
  const sheetPrice =
    settings.sheetPriceOverride !== null && settings.sheetPriceOverride !== undefined
      ? finiteNonNeg(settings.sheetPriceOverride, preset.sheetPrice)
      : finiteNonNeg(preset.sheetPrice, 0);
  const cutSpeedMmS =
    settings.cutSpeedOverride !== null && settings.cutSpeedOverride !== undefined
      ? finiteNonNeg(settings.cutSpeedOverride, preset.cutSpeedMmS)
      : finiteNonNeg(preset.cutSpeedMmS, 15);
  const engraveSpeedMmS =
    settings.engraveSpeedOverride !== null && settings.engraveSpeedOverride !== undefined
      ? finiteNonNeg(settings.engraveSpeedOverride, preset.engraveSpeedMmS)
      : finiteNonNeg(preset.engraveSpeedMmS, 180);
  const engraveRateMm2PerMin =
    settings.engraveRateOverride !== null && settings.engraveRateOverride !== undefined
      ? finiteNonNeg(settings.engraveRateOverride, preset.engraveRateMm2PerMin)
      : finiteNonNeg(preset.engraveRateMm2PerMin, 20000);

  const effectiveCutMm = Math.max(0, geometry.totalCutLengthMm - finiteNonNeg(sharedCommonLineSavedMm, 0));
  const cutMinutes = cutSpeedMmS > 0 ? effectiveCutMm / (cutSpeedMmS * 60) : 0;
  const scoreMinutes = cutSpeedMmS > 0 ? geometry.totalScoreLengthMm / (Math.max(1, cutSpeedMmS * 3) * 60) : 0;
  const engraveAreaMin = engraveRateMm2PerMin > 0 ? geometry.totalEngraveAreaMm2 / engraveRateMm2PerMin : 0;
  const engraveLineMin = engraveSpeedMmS > 0 ? geometry.totalEngraveLengthMm / (engraveSpeedMmS * 60) : 0;
  const engraveMinutes = engraveAreaMin + engraveLineMin;

  const rawMachineMinutes = cutMinutes + scoreMinutes + engraveMinutes;
  const travelOverheadPercent = finiteNonNeg(settings.travelOverheadPercent, 15);
  const totalMachineMinutes = rawMachineMinutes * (1 + travelOverheadPercent / 100);

  const wastePercent = finiteNonNeg(settings.wastePercent, 12);
  const sheetAreaMm2 = Math.max(1, geometry.sheetAreaMm2);
  const materialCost =
    settings.costingMode === 'used_area'
      ? (geometry.usedAreaMm2 / sheetAreaMm2) * sheetPrice * (1 + wastePercent / 100)
      : geometry.sheetsCount * sheetPrice;

  const laserMinuteRate = finiteNonNeg(settings.laserMinuteRate, 0);
  const laserTimeCost = totalMachineMinutes * laserMinuteRate;
  const setupDesignFee = finiteNonNeg(settings.setupDesignFee, 0);
  const netCost = materialCost + laserTimeCost + setupDesignFee;

  const profitMarginPercent = finiteNonNeg(settings.profitMarginPercent, 0);
  const profitAmount = netCost * (profitMarginPercent / 100);
  const finalQuote = netCost + profitAmount;
  const unitPrice = geometry.piecesCount > 0 ? finalQuote / geometry.piecesCount : 0;

  return {
    geometry,
    costingMode: settings.costingMode,
    currency: settings.currency || '$',
    materialName: preset.nameAr,
    materialThicknessMm: preset.thicknessMm,
    cutSpeedMmS: round2(cutSpeedMmS),
    engraveSpeedMmS: round2(engraveSpeedMmS),
    engraveRateMm2PerMin: round2(engraveRateMm2PerMin),
    sheetPrice: round2(sheetPrice),
    cutMinutes: round2(cutMinutes),
    scoreMinutes: round2(scoreMinutes),
    engraveMinutes: round2(engraveMinutes),
    rawMachineMinutes: round2(rawMachineMinutes),
    travelOverheadPercent: round2(travelOverheadPercent),
    totalMachineMinutes: round2(totalMachineMinutes),
    materialCost: round2(materialCost),
    laserTimeCost: round2(laserTimeCost),
    setupDesignFee: round2(setupDesignFee),
    netCost: round2(netCost),
    profitMarginPercent: round2(profitMarginPercent),
    profitAmount: round2(profitAmount),
    finalQuote: round2(finalQuote),
    unitPrice: round2(unitPrice),
  };
}

export function formatMinutesReadable(minutes: number): string {
  const safe = finiteNonNeg(minutes, 0);
  const totalSec = Math.round(safe * 60);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins} د ${String(secs).padStart(2, '0')} ث`;
}

/**
 * Generates a commercially safe client-facing printable HTML/PDF quote.
 * STRICT COMMERCIAL SECURITY: Never includes netCost, sheetPrice, laserMinuteRate,
 * profitAmount, or profitMarginPercent.
 */
export function buildClientFacingQuoteHtml(
  breakdown: PricingBreakdown,
  docOptions: ClientQuoteDocumentOptions
): string {
  const c = escapeHtml(breakdown.currency || '$');
  const qNum = escapeHtml(docOptions.quoteNumber || `AX-${Date.now().toString().slice(-6)}`);
  const dateStr = escapeHtml(
    docOptions.dateIso || new Date().toLocaleDateString('ar', { year: 'numeric', month: '2-digit', day: '2-digit' })
  );
  const clientLine = docOptions.clientName?.trim()
    ? `<div class="meta"><strong>العميل:</strong> ${escapeHtml(docOptions.clientName.trim())}</div>`
    : '';
  const notesBlock = docOptions.notes?.trim()
    ? `<div class="notes"><strong>ملاحظات:</strong> ${escapeHtml(docOptions.notes.trim())}</div>`
    : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>عرض سعر ${qNum} — AXIS LAB</title>
<style>
  @page { size: A4; margin: 18mm; }
  * { box-sizing: border-box; }
  body { font-family: "IBM Plex Sans Arabic", "Tajawal", "Segoe UI", sans-serif; margin: 0; padding: 24px; background: #f4f5f7; color: #0f1012; }
  .sheet { max-width: 760px; margin: 0 auto; background: #ffffff; border: 1px solid #d4d8de; border-top: 5px solid #C87D55; padding: 32px; }
  .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #e2e5ea; padding-bottom: 18px; margin-bottom: 24px; }
  .brand { font-size: 24px; font-weight: 800; letter-spacing: 0.04em; color: #0f1012; }
  .brand span { color: #9E5B37; }
  .sub { font-size: 12px; color: #525866; margin-top: 4px; }
  .meta { font-size: 13px; color: #2a2e35; line-height: 1.7; text-align: left; }
  table { width: 100%; border-collapse: collapse; margin: 20px 0; }
  th { background: #16181C; color: #f1f5f9; font-size: 12px; font-weight: 600; padding: 11px 14px; text-align: right; }
  td { border-bottom: 1px solid #e2e5ea; padding: 12px 14px; font-size: 13px; color: #1e2126; }
  .mono { font-family: "JetBrains Mono", monospace; direction: ltr; text-align: left; }
  .total-box { margin-top: 24px; margin-right: auto; width: 320px; border: 1px solid #C87D55; background: #faf7f4; padding: 16px 20px; }
  .total-row { display: flex; justify-content: space-between; font-size: 13px; color: #3d424b; margin-bottom: 8px; }
  .grand { display: flex; justify-content: space-between; font-size: 19px; font-weight: 800; color: #0f1012; border-top: 1px solid #C87D55; padding-top: 10px; margin-top: 8px; }
  .notes { margin-top: 20px; font-size: 12px; color: #525866; background: #f8f9fb; border-right: 3px solid #C87D55; padding: 10px 14px; }
  .footer { margin-top: 28px; border-top: 1px solid #e2e5ea; padding-top: 12px; font-size: 11px; color: #6b7280; display: flex; justify-content: space-between; }
  @media print {
    body { background: #ffffff; padding: 0; }
    .sheet { border: none; border-top: 5px solid #C87D55; padding: 12px 0; max-width: 100%; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="hdr">
      <div>
        <div class="brand">AXIS <span>LAB</span></div>
        <div class="sub">عرض سعر تصنيع وقص بالليزر (CO2 Laser Quote)</div>
      </div>
      <div>
        <div class="meta"><strong>رقم العرض:</strong> ${qNum}</div>
        <div class="meta"><strong>التاريخ:</strong> ${dateStr}</div>
        ${clientLine}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>البند / المواصفات</th>
          <th>الخامة والسماكة</th>
          <th>الألواح</th>
          <th>عدد القطع</th>
          <th>سعر القطعة</th>
          <th>الإجمالي</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>تصنيع وقص بالليزر (${breakdown.geometry.sheetWidthMm}×${breakdown.geometry.sheetHeightMm} مم)</td>
          <td>${escapeHtml(breakdown.materialName)} (${breakdown.materialThicknessMm} مم)</td>
          <td class="mono">${breakdown.geometry.sheetsCount}</td>
          <td class="mono">${breakdown.geometry.piecesCount}</td>
          <td class="mono">${breakdown.unitPrice.toFixed(2)} ${c}</td>
          <td class="mono"><strong>${breakdown.finalQuote.toFixed(2)} ${c}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="total-box">
      <div class="total-row">
        <span>إجمالي القطع</span>
        <span class="mono">${breakdown.geometry.piecesCount}</span>
      </div>
      <div class="total-row">
        <span>سعر القطعة الواحدة</span>
        <span class="mono">${breakdown.unitPrice.toFixed(2)} ${c}</span>
      </div>
      <div class="grand">
        <span>المجموع النهائي</span>
        <span class="mono">${breakdown.finalQuote.toFixed(2)} ${c}</span>
      </div>
    </div>

    ${notesBlock}

    <div class="footer">
      <span>AXIS LAB — Precision Laser Manufacturing</span>
      <span>هذا العرض صالح لمدة 7 أيام من تاريخ الإصدار</span>
    </div>
  </div>
</body>
</html>`;
}
