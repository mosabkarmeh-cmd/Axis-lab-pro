export interface QuoteSettings {
  sheetPrice: number;
  machineHourlyRate: number;
  setupFee: number;
  profitMarginPercent: number;
  taxPercent: number;
  discountPercent: number;
  quantity: number;
  currency: string;
  chargeFullSheet: boolean;
  customerName: string;
  jobTitle: string;
  notes: string;
}

export interface QuoteInputItem {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  cutCount: number;
  scoreCount: number;
  engraveCount: number;
  cutLengthMm: number;
  estimatedSeconds: number;
}

export interface ProductionQuoteBreakdown {
  itemsCount: number;
  sheetsCount: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  totalSheetAreaM2: number;
  usedAreaM2: number;
  utilizationPercent: number;
  wastePercent: number;
  totalCutLengthM: number;
  totalScoreLengthM: number;
  totalEngraveCount: number;
  totalCutSeconds: number;
  totalTravelSeconds: number;
  totalJobSeconds: number;
  materialCostPerRun: number;
  machineCostPerRun: number;
  subtotalPerRun: number;
  marginAmountPerRun: number;
  discountAmountPerRun: number;
  taxAmountPerRun: number;
  unitPrice: number;
  totalBeforeTax: number;
  grandTotal: number;
  formattedJobTime: string;
  estimatedSavingsFromCommonLineM: number;
  estimatedSavingsAmount: number;
}

export const DEFAULT_QUOTE_SETTINGS: QuoteSettings = {
  sheetPrice: 45,
  machineHourlyRate: 120,
  setupFee: 15,
  profitMarginPercent: 35,
  taxPercent: 0,
  discountPercent: 0,
  quantity: 1,
  currency: 'ر.س',
  chargeFullSheet: false,
  customerName: '',
  jobTitle: 'مشروع قص ليزر Axis Lab',
  notes: '',
};

export function formatDurationMmSs(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function computeProductionQuote(
  items: QuoteInputItem[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  sheetsCount: number,
  cutSpeedMmPerSec: number,
  scoreSpeedMmPerSec: number,
  sharedCommonLineSavedMm: number,
  settings: QuoteSettings
): ProductionQuoteBreakdown {
  const safeSheetW = Math.max(50, sheetWidthMm || 1200);
  const safeSheetH = Math.max(50, sheetHeightMm || 800);
  const safeSheets = Math.max(1, Math.round(sheetsCount || 1));
  const qty = Math.max(1, Math.round(settings.quantity || 1));
  const singleSheetAreaM2 = (safeSheetW * safeSheetH) / 1_000_000;
  const totalSheetAreaM2 = singleSheetAreaM2 * safeSheets;

  let usedAreaMm2 = 0;
  let totalCutLengthMm = 0;
  let totalScoreCount = 0;
  let totalEngraveCount = 0;
  let baseSeconds = 0;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    usedAreaMm2 += Math.max(0, it.widthMm * it.heightMm * 0.72);
    totalCutLengthMm += Math.max(0, it.cutLengthMm);
    totalScoreCount += Math.max(0, it.scoreCount);
    totalEngraveCount += Math.max(0, it.engraveCount);
    baseSeconds += Math.max(1, it.estimatedSeconds);
  }

  const usedAreaM2 = usedAreaMm2 / 1_000_000;
  const utilizationPercent =
    totalSheetAreaM2 > 0
      ? Math.min(100, Number(((usedAreaM2 / totalSheetAreaM2) * 100).toFixed(1)))
      : 0;
  const wastePercent = Number(Math.max(0, 100 - utilizationPercent).toFixed(1));

  const effCutLenMm = Math.max(0, totalCutLengthMm - Math.max(0, sharedCommonLineSavedMm));
  const totalCutLengthM = Number((effCutLenMm / 1000).toFixed(2));
  const totalScoreLengthM = Number(((totalScoreCount * 28) / 1000).toFixed(2));

  const safeCutSpeed = Math.max(3, cutSpeedMmPerSec || 18);
  const safeScoreSpeed = Math.max(15, scoreSpeedMmPerSec || 90);
  const calcCutSec = effCutLenMm / safeCutSpeed + (totalScoreLengthM * 1000) / safeScoreSpeed;
  const totalCutSeconds = Math.round(Math.max(calcCutSec, items.length > 0 ? baseSeconds * 0.6 : 0) + totalEngraveCount * 2.2);
  const totalTravelSeconds = Math.round(items.length * 1.4 + totalCutSeconds * 0.14);
  const totalJobSeconds = totalCutSeconds + totalTravelSeconds;

  const billableSheetFraction = settings.chargeFullSheet
    ? safeSheets
    : Math.max(0.15, Math.min(safeSheets, (usedAreaM2 * 1.18) / Math.max(0.01, singleSheetAreaM2)));
  const materialCostPerRun = Number((billableSheetFraction * Math.max(0, settings.sheetPrice)).toFixed(2));
  const machineCostPerRun = Number(((totalJobSeconds / 3600) * Math.max(0, settings.machineHourlyRate)).toFixed(2));
  const subtotalPerRun = Number((materialCostPerRun + machineCostPerRun).toFixed(2));

  const marginRatio = Math.max(0, settings.profitMarginPercent) / 100;
  const marginAmountPerRun = Number((subtotalPerRun * marginRatio).toFixed(2));
  const rawTotalBeforeDiscount = (subtotalPerRun + marginAmountPerRun) * qty + Math.max(0, settings.setupFee);
  const discountRatio = Math.max(0, Math.min(90, settings.discountPercent)) / 100;
  const discountAmountTotal = Number((rawTotalBeforeDiscount * discountRatio).toFixed(2));
  const totalBeforeTax = Number(Math.max(0, rawTotalBeforeDiscount - discountAmountTotal).toFixed(2));
  const taxRatio = Math.max(0, settings.taxPercent) / 100;
  const taxAmountTotal = Number((totalBeforeTax * taxRatio).toFixed(2));
  const grandTotal = Number((totalBeforeTax + taxAmountTotal).toFixed(2));
  const unitPrice = Number((grandTotal / qty).toFixed(2));

  const savedM = Number((Math.max(0, sharedCommonLineSavedMm) / 1000).toFixed(2));
  const savedSec = Math.max(0, sharedCommonLineSavedMm) / safeCutSpeed;
  const savedAmount = Number(((savedSec / 3600) * Math.max(0, settings.machineHourlyRate) * qty).toFixed(2));

  return {
    itemsCount: items.length,
    sheetsCount: safeSheets,
    sheetWidthMm: safeSheetW,
    sheetHeightMm: safeSheetH,
    totalSheetAreaM2: Number(totalSheetAreaM2.toFixed(2)),
    usedAreaM2: Number(usedAreaM2.toFixed(2)),
    utilizationPercent,
    wastePercent,
    totalCutLengthM,
    totalScoreLengthM,
    totalEngraveCount,
    totalCutSeconds,
    totalTravelSeconds,
    totalJobSeconds,
    materialCostPerRun,
    machineCostPerRun,
    subtotalPerRun,
    marginAmountPerRun,
    discountAmountPerRun: discountAmountTotal,
    taxAmountPerRun: taxAmountTotal,
    unitPrice,
    totalBeforeTax,
    grandTotal,
    formattedJobTime: formatDurationMmSs(totalJobSeconds),
    estimatedSavingsFromCommonLineM: savedM,
    estimatedSavingsAmount: savedAmount,
  };
}

export function formatWhatsAppQuoteText(
  q: ProductionQuoteBreakdown,
  settings: QuoteSettings,
  materialName: string
): string {
  const c = settings.currency || 'ر.س';
  const lines = [
    `عرض سعر — ${settings.jobTitle || 'Axis Lab Pro'}`,
    settings.customerName ? `العميل: ${settings.customerName}` : null,
    `الخامة: ${materialName} (${q.sheetWidthMm}×${q.sheetHeightMm} مم)`,
    `عدد القطع: ${q.itemsCount} قطعة · عدد الألواح: ${q.sheetsCount}`,
    `طول القص: ${q.totalCutLengthM} م · الزمن التقديري: ${q.formattedJobTime} د`,
    `الكمية: ${settings.quantity} · سعر الوحدة: ${q.unitPrice.toFixed(2)} ${c}`,
    q.discountAmountPerRun > 0 ? `الخصم: -${q.discountAmountPerRun.toFixed(2)} ${c}` : null,
    q.taxAmountPerRun > 0 ? `الضريبة (${settings.taxPercent}%): ${q.taxAmountPerRun.toFixed(2)} ${c}` : null,
    `الإجمالي النهائي: ${q.grandTotal.toFixed(2)} ${c}`,
    settings.notes ? `ملاحظات: ${settings.notes}` : null,
  ].filter(Boolean);
  return lines.join('\n');
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPrintableQuoteHtml(
  q: ProductionQuoteBreakdown,
  settings: QuoteSettings,
  materialName: string
): string {
  const c = escapeHtml(settings.currency || 'ر.س');
  const today = new Date().toISOString().slice(0, 10);
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<title>عرض سعر - ${escapeHtml(settings.jobTitle)}</title>
<style>
  body { font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif; background:#f8fafc; color:#0f172a; margin:0; padding:32px; }
  .card { max-width:760px; margin:0 auto; background:#fff; border:1px solid #cbd5e1; border-radius:12px; padding:32px; }
  .hdr { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #0f172a; padding-bottom:16px; margin-bottom:24px; }
  h1 { margin:0; font-size:22px; }
  .meta { color:#475569; font-size:13px; margin-top:4px; }
  .grid { display:grid; grid-template-columns:repeat(4,1fr); gap:12px; margin-bottom:24px; }
  .kpi { background:#f1f5f9; border:1px solid #e2e8f0; border-radius:8px; padding:12px; text-align:center; }
  .kpi .lbl { font-size:11px; color:#64748b; }
  .kpi .val { font-size:17px; font-weight:700; margin-top:4px; font-variant-numeric:tabular-nums; }
  table { width:100%; border-collapse:collapse; margin-bottom:24px; font-size:14px; }
  th, td { padding:10px 12px; border-bottom:1px solid #e2e8f0; text-align:right; }
  th { background:#f8fafc; color:#334155; font-size:12px; }
  .num { font-variant-numeric:tabular-nums; text-align:left; font-family:ui-monospace, monospace; }
  .total-row td { font-weight:800; font-size:18px; background:#0f172a; color:#fff; border:none; }
  .note { background:#fff7ed; border:1px solid #fdba74; color:#9a3412; padding:10px 12px; border-radius:8px; font-size:13px; }
  @media print { body { background:#fff; padding:0; } .card { border:none; } }
</style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <div>
        <h1>${escapeHtml(settings.jobTitle || 'عرض سعر قص ليزر')}</h1>
        <div class="meta">العميل: ${escapeHtml(settings.customerName || '—')} &nbsp;·&nbsp; الخامة: ${escapeHtml(materialName)}</div>
      </div>
      <div style="text-align:left;font-size:13px;color:#475569;">
        <div><strong>Axis Lab Pro</strong></div>
        <div>التاريخ: ${today}</div>
      </div>
    </div>
    <div class="grid">
      <div class="kpi"><div class="lbl">عدد القطع</div><div class="val">${q.itemsCount}</div></div>
      <div class="kpi"><div class="lbl">الألواح المطلوبة</div><div class="val">${q.sheetsCount}</div></div>
      <div class="kpi"><div class="lbl">طول القص الكلي</div><div class="val">${q.totalCutLengthM} م</div></div>
      <div class="kpi"><div class="lbl">الزمن التقديري</div><div class="val">${q.formattedJobTime}</div></div>
    </div>
    <table>
      <thead><tr><th>البند</th><th class="num">القيمة</th></tr></thead>
      <tbody>
        <tr><td>تكلفة الخامة (${q.sheetWidthMm}×${q.sheetHeightMm} مم · استغلال ${q.utilizationPercent}%)</td><td class="num">${(q.materialCostPerRun * settings.quantity).toFixed(2)} ${c}</td></tr>
        <tr><td>تكلفة تشغيل ماكينة الليزر (${q.formattedJobTime} × ${settings.quantity})</td><td class="num">${(q.machineCostPerRun * settings.quantity).toFixed(2)} ${c}</td></tr>
        <tr><td>هامش الربح (${settings.profitMarginPercent}%)</td><td class="num">${(q.marginAmountPerRun * settings.quantity).toFixed(2)} ${c}</td></tr>
        <tr><td>تجهيز وإعداد الملف</td><td class="num">${settings.setupFee.toFixed(2)} ${c}</td></tr>
        ${q.discountAmountPerRun > 0 ? `<tr><td>الخصم (${settings.discountPercent}%)</td><td class="num">-${q.discountAmountPerRun.toFixed(2)} ${c}</td></tr>` : ''}
        ${q.taxAmountPerRun > 0 ? `<tr><td>الضريبة (${settings.taxPercent}%)</td><td class="num">${q.taxAmountPerRun.toFixed(2)} ${c}</td></tr>` : ''}
        <tr class="total-row"><td>الإجمالي النهائي (${settings.quantity} دفعة · سعر الوحدة ${q.unitPrice.toFixed(2)} ${c})</td><td class="num">${q.grandTotal.toFixed(2)} ${c}</td></tr>
      </tbody>
    </table>
    ${settings.notes ? `<div class="note"><strong>ملاحظات:</strong> ${escapeHtml(settings.notes)}</div>` : ''}
  </div>
</body>
</html>`;
}

/**
 * Generates a precision laser Kerf & Finger-Joint Comb Calibration Card (SVG + DXF R12)
 * with labeled slots stepping in 0.05mm increments from 0.00 to 0.40mm kerf offset.
 */
export function generateKerfCalibrationCard(thicknessMm = 3): {
  svg: string;
  dxf: string;
  widthMm: number;
  heightMm: number;
  name: string;
} {
  const t = Math.max(1.5, Math.min(18, Number(thicknessMm) || 3));
  const kerfSteps = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4];
  const slotDepth = Math.max(12, Math.min(18, t * 4));
  const gapX = 11;
  const padX = 14;
  const widthMm = Math.round(padX * 2 + (kerfSteps.length - 1) * gapX + t + 10);
  const heightMm = Math.round(slotDepth + 44);
  const r = 4;

  const cutPaths: string[] = [];
  const scorePaths: string[] = [];

  // Rounded outer card contour
  const outer = `M ${r} 0 H ${widthMm - r} A ${r} ${r} 0 0 1 ${widthMm} ${r} V ${heightMm - r} A ${r} ${r} 0 0 1 ${widthMm - r} ${heightMm} H ${r} A ${r} ${r} 0 0 1 0 ${heightMm - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
  cutPaths.push(`<path d="${outer}" fill="none" stroke="#ff0000" stroke-width="0.35" data-layer="CUT" />`);

  // Hanging hole
  cutPaths.push(`<circle cx="8" cy="8" r="2.2" fill="none" stroke="#ff0000" stroke-width="0.3" data-layer="CUT" />`);

  // Header label & reference ticks (score layer)
  scorePaths.push(
    `<text x="${widthMm / 2}" y="9.5" text-anchor="middle" fill="#38bdf8" font-size="4.4" font-family="monospace" font-weight="700" data-layer="SCORE">KERF GAUGE · T=${t.toFixed(1)}mm</text>`
  );

  // Reference test rectangle (20x10mm) for caliper check
  const refX = widthMm - 34;
  const refY = 14;
  cutPaths.push(
    `<rect x="${refX}" y="${refY}" width="20" height="10" fill="none" stroke="#ff0000" stroke-width="0.3" data-layer="CUT" />`
  );
  scorePaths.push(
    `<text x="${refX + 10}" y="${refY + 6.3}" text-anchor="middle" fill="#38bdf8" font-size="2.9" font-family="monospace" data-layer="SCORE">20×10</text>`
  );
  // Fit plug tab matching exact thickness
  cutPaths.push(
    `<rect x="14" y="14" width="22" height="10" rx="1" fill="none" stroke="#ff0000" stroke-width="0.3" data-layer="CUT" />`
  );
  scorePaths.push(
    `<text x="25" y="20.3" text-anchor="middle" fill="#38bdf8" font-size="2.8" font-family="monospace" data-layer="SCORE">PLUG</text>`
  );

  const dxfLines: string[] = [
    '999', 'AXIS LAB PRO - Kerf Test Card DXF (AutoCAD R12 AC1009, mm)',
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$EXTMIN', '10', '0.0000', '20', '0.0000', '30', '0.0',
    '9', '$EXTMAX', '10', widthMm.toFixed(4), '20', heightMm.toFixed(4), '30', '0.0',
    '9', '$LIMMIN', '10', '0.0000', '20', '0.0000',
    '9', '$LIMMAX', '10', widthMm.toFixed(4), '20', heightMm.toFixed(4),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LTYPE', '70', '1',
    '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0',
    '0', 'ENDTAB',
    '0', 'TABLE', '2', 'LAYER', '70', '3',
    '0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'CUT', '70', '0', '62', '1', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'SCORE', '70', '0', '62', '5', '6', 'CONTINUOUS',
    '0', 'ENDTAB',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
  ];
  const pushRectDxf = (x: number, y: number, w: number, h: number, layer = 'CUT') => {
    const pts: Array<[number, number]> = [
      [x, heightMm - y],
      [x + w, heightMm - y],
      [x + w, heightMm - (y + h)],
      [x, heightMm - (y + h)],
    ];
    dxfLines.push('0', 'POLYLINE', '8', layer, '62', layer === 'SCORE' ? '5' : '1', '66', '1', '10', '0.0', '20', '0.0', '30', '0.0', '70', '1');
    for (const [px, py] of pts) {
      dxfLines.push('0', 'VERTEX', '8', layer, '62', layer === 'SCORE' ? '5' : '1', '10', px.toFixed(4), '20', py.toFixed(4), '30', '0.0');
    }
    dxfLines.push('0', 'SEQEND', '8', layer);
  };

  pushRectDxf(0, 0, widthMm, heightMm, 'CUT');
  pushRectDxf(refX, refY, 20, 10, 'CUT');
  pushRectDxf(14, 14, 22, 10, 'CUT');

  kerfSteps.forEach((k, idx) => {
    const slotW = Math.max(0.8, Number((t - k).toFixed(3)));
    const sx = padX + idx * gapX + (t - slotW) * 0.5;
    const sy = heightMm - slotDepth;
    cutPaths.push(
      `<path d="M ${sx.toFixed(2)} ${heightMm} V ${sy.toFixed(2)} H ${(sx + slotW).toFixed(2)} V ${heightMm}" fill="none" stroke="#ff0000" stroke-width="0.3" data-layer="CUT" />`
    );
    scorePaths.push(
      `<text x="${(sx + slotW * 0.5).toFixed(2)}" y="${(sy - 2.6).toFixed(2)}" text-anchor="middle" fill="#38bdf8" font-size="2.7" font-family="monospace" data-layer="SCORE">-${k.toFixed(2)}</text>`
    );
    dxfLines.push('0', 'POLYLINE', '8', 'CUT', '62', '1', '66', '1', '10', '0.0', '20', '0.0', '30', '0.0', '70', '0');
    dxfLines.push('0', 'VERTEX', '8', 'CUT', '62', '1', '10', sx.toFixed(4), '20', '0.0000', '30', '0.0');
    dxfLines.push('0', 'VERTEX', '8', 'CUT', '62', '1', '10', sx.toFixed(4), '20', slotDepth.toFixed(4), '30', '0.0');
    dxfLines.push('0', 'VERTEX', '8', 'CUT', '62', '1', '10', (sx + slotW).toFixed(4), '20', slotDepth.toFixed(4), '30', '0.0');
    dxfLines.push('0', 'VERTEX', '8', 'CUT', '62', '1', '10', (sx + slotW).toFixed(4), '20', '0.0000', '30', '0.0');
    dxfLines.push('0', 'SEQEND', '8', 'CUT');
  });

  dxfLines.push('0', 'ENDSEC', '0', 'EOF');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${widthMm} ${heightMm}" width="${widthMm}mm" height="${heightMm}mm" data-cut-count="12" data-score-count="12">${cutPaths.join('')}${scorePaths.join('')}</svg>`;

  return {
    svg,
    dxf: dxfLines.join('\n'),
    widthMm,
    heightMm,
    name: `بطاقة اختبار الكيرف (${t.toFixed(1)}mm)`,
  };
}
