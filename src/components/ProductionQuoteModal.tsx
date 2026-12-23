import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_PRICING_PRESETS,
  PricingMaterialPreset,
  PricingWorkshopSettings,
  buildClientFacingQuoteHtml,
  computeAxisPricingBreakdown,
  extractPricingGeometry,
  formatMinutesReadable,
  loadSavedPricingPresets,
  loadSavedWorkshopSettings,
  savePricingPresets,
  saveWorkshopSettings,
} from '../engines/AxisLab_PricingEngine';
import type { QuoteInputItem } from '../engines/AxisLab_ProductionQuoteEngine';

interface ProductionQuoteModalProps {
  visible: boolean;
  items: QuoteInputItem[];
  sheetWidthMm: number;
  sheetHeightMm: number;
  sheetsCount: number;
  materialName: string;
  materialThicknessMm: number;
  cutSpeedMmPerSec: number;
  scoreSpeedMmPerSec: number;
  sharedCommonLineSavedMm: number;
  onInsertKerfCard: (thicknessMm: number) => void;
  onDownloadHtml: (filename: string, content: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'info') => void;
  onClose: () => void;
}

const CURRENCIES = ['$', 'ل.س', 'ر.س', 'د.إ', 'د.أ', '€'];

export const ProductionQuoteModal: React.FC<ProductionQuoteModalProps> = React.memo(
  ({
    visible,
    items,
    sheetWidthMm,
    sheetHeightMm,
    sheetsCount,
    sharedCommonLineSavedMm,
    onInsertKerfCard,
    onDownloadHtml,
    onNotify,
    onClose,
  }) => {
    const [presets, setPresets] = useState<PricingMaterialPreset[]>(() =>
      loadSavedPricingPresets()
    );
    const [settings, setSettings] = useState<PricingWorkshopSettings>(() =>
      loadSavedWorkshopSettings()
    );
    const [clientName, setClientName] = useState<string>('');
    const [quoteNotes, setQuoteNotes] = useState<string>('');
    const [quoteNumber] = useState<string>(() => `AX-${Date.now().toString().slice(-6)}`);

    useEffect(() => {
      saveWorkshopSettings(settings);
    }, [settings]);

    useEffect(() => {
      savePricingPresets(presets);
    }, [presets]);

    const activePreset = useMemo(() => {
      return (
        presets.find((p) => p.id === settings.selectedPresetId) ||
        presets[0] ||
        DEFAULT_PRICING_PRESETS[0]
      );
    }, [presets, settings.selectedPresetId]);

    const geometry = useMemo(
      () => extractPricingGeometry(items, sheetWidthMm, sheetHeightMm, sheetsCount),
      [items, sheetWidthMm, sheetHeightMm, sheetsCount]
    );

    const breakdown = useMemo(
      () =>
        computeAxisPricingBreakdown(
          geometry,
          activePreset,
          settings,
          sharedCommonLineSavedMm
        ),
      [geometry, activePreset, settings, sharedCommonLineSavedMm]
    );

    if (!visible) return null;

    const updateSetting = <K extends keyof PricingWorkshopSettings>(
      key: K,
      value: PricingWorkshopSettings[K]
    ) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
    };

    const updateActivePresetField = (
      field: 'sheetPrice' | 'cutSpeedMmS' | 'engraveSpeedMmS' | 'engraveRateMm2PerMin',
      rawValue: number
    ) => {
      const safeVal = Number.isFinite(rawValue) && rawValue >= 0 ? rawValue : 0;
      setPresets((prev) =>
        prev.map((p) => (p.id === activePreset.id ? { ...p, [field]: safeVal } : p))
      );
      if (field === 'sheetPrice') updateSetting('sheetPriceOverride', null);
      if (field === 'cutSpeedMmS') updateSetting('cutSpeedOverride', null);
      if (field === 'engraveSpeedMmS') updateSetting('engraveSpeedOverride', null);
      if (field === 'engraveRateMm2PerMin') updateSetting('engraveRateOverride', null);
    };

    const handleSelectPreset = (presetId: string) => {
      setSettings((prev) => ({
        ...prev,
        selectedPresetId: presetId,
        sheetPriceOverride: null,
        cutSpeedOverride: null,
        engraveSpeedOverride: null,
        engraveRateOverride: null,
      }));
    };

    const handlePrintClientPdf = () => {
      const html = buildClientFacingQuoteHtml(breakdown, {
        quoteNumber,
        clientName,
        notes: quoteNotes,
      });

      // Print offline cleanly inside sandboxed iframes without window.open popups
      try {
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        iframe.setAttribute('aria-hidden', 'true');
        iframe.srcdoc = html;
        document.body.appendChild(iframe);
        iframe.onload = () => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            onNotify('تم تجهيز عرض السعر للطباعة أو الحفظ بصيغة PDF.', 'success');
          } catch {
            onDownloadHtml(`AxisLab_Quote_${quoteNumber}.html`, html);
            onNotify('تم تنزيل عرض السعر بصيغة HTML جاهز للطباعة أو PDF.', 'info');
          } finally {
            window.setTimeout(() => {
              if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
            }, 2000);
          }
        };
      } catch {
        onDownloadHtml(`AxisLab_Quote_${quoteNumber}.html`, html);
        onNotify('تم تنزيل عرض السعر بصيغة HTML جاهز للطباعة أو PDF.', 'info');
      }
    };

    const handleDownloadHtmlFallback = () => {
      const html = buildClientFacingQuoteHtml(breakdown, {
        quoteNumber,
        clientName,
        notes: quoteNotes,
      });
      onDownloadHtml(`AxisLab_Quote_${quoteNumber}.html`, html);
      onNotify('تم تنزيل ملف عرض السعر (بدون أي تكاليف داخلية).', 'success');
    };

    const usedPct = Math.min(
      100,
      Math.round(
        (geometry.usedAreaMm2 /
          Math.max(1, geometry.sheetAreaMm2 * geometry.sheetsCount)) *
          100
      )
    );

    return (
      <div
        dir="rtl"
        className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        role="dialog"
        aria-modal="true"
        aria-label="محرك التسعير الآلي الاحترافي"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#0F1012] border border-[#2A2E35] rounded-xl overflow-hidden shadow-2xl">
          {/* Header */}
          <div className="px-5 py-3.5 bg-[#16181C] border-b border-[#2A2E35] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#1E2126] border border-[#C87D55]/60 flex items-center justify-center text-[#C87D55]">
                <i className="fa-solid fa-calculator text-sm" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#F1F5F9]">
                  محرك التسعير الآلي الاحترافي — AXIS LAB
                </h2>
                <p className="text-[11px] text-[#9BA3B0]">
                  {activePreset.nameAr} · {geometry.sheetWidthMm}×{geometry.sheetHeightMm} مم ·{' '}
                  {geometry.sheetsCount} لوح · {geometry.piecesCount} قطعة
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-lg bg-[#1E2126] hover:bg-[#2A2E35] border border-[#2A2E35] text-[#9BA3B0] hover:text-[#F1F5F9] flex items-center justify-center cursor-pointer"
            >
              <i className="fa-solid fa-xmark text-xs" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Live KPI Strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="bg-[#16181C] border border-[#2A2E35] rounded-lg p-3">
                <div className="text-[10px] text-[#9BA3B0]">زمن الماكينة الواقعي</div>
                <div className="text-sm font-mono font-bold text-[#F1F5F9] mt-1">
                  {formatMinutesReadable(breakdown.totalMachineMinutes)}
                </div>
                <div className="text-[9.5px] text-[#7D8594] mt-0.5">
                  شامل +{breakdown.travelOverheadPercent}% تنقل الرأس
                </div>
              </div>

              <div className="bg-[#16181C] border border-[#2A2E35] rounded-lg p-3">
                <div className="text-[10px] text-[#9BA3B0]">التكلفة الصافية (داخلي)</div>
                <div className="text-sm font-mono font-bold text-[#F1F5F9] mt-1">
                  {breakdown.netCost.toFixed(2)}{' '}
                  <span className="text-[11px] font-sans text-[#9BA3B0]">
                    {breakdown.currency}
                  </span>
                </div>
                <div className="text-[9.5px] text-[#7D8594] mt-0.5">
                  خامة {breakdown.materialCost.toFixed(2)} + ليزر{' '}
                  {breakdown.laserTimeCost.toFixed(2)}
                </div>
              </div>

              <div className="bg-[#16181C] border border-[#2A2E35] rounded-lg p-3">
                <div className="text-[10px] text-[#9BA3B0]">سعر القطعة الواحدة</div>
                <div className="text-sm font-mono font-bold text-[#F1F5F9] mt-1">
                  {breakdown.unitPrice.toFixed(2)}{' '}
                  <span className="text-[11px] font-sans text-[#9BA3B0]">
                    {breakdown.currency}
                  </span>
                </div>
                <div className="text-[9.5px] text-[#7D8594] mt-0.5">
                  موزّع على {geometry.piecesCount} قطعة
                </div>
              </div>

              <div className="bg-[#1E2126] border border-[#C87D55] rounded-lg p-3">
                <div className="text-[10px] text-[#C87D55] font-semibold">
                  السعر النهائي للعميل
                </div>
                <div className="text-lg font-mono font-extrabold text-[#F1F5F9] mt-0.5">
                  {breakdown.finalQuote.toFixed(2)}{' '}
                  <span className="text-xs font-sans text-[#C87D55]">
                    {breakdown.currency}
                  </span>
                </div>
                <div className="text-[9.5px] text-[#C87D55]/90 mt-0.5">
                  ربح: {breakdown.profitAmount.toFixed(2)} {breakdown.currency} (
                  {breakdown.profitMarginPercent}%)
                </div>
              </div>
            </div>

            {/* Dual Costing Mode + Geometry Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Left: Material & Mode Controls */}
              <div className="bg-[#16181C] border border-[#2A2E35] rounded-lg p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#F1F5F9]">
                    قاعدة بيانات الخامات وطريقة الحساب
                  </span>
                  <div className="flex items-center gap-1 bg-[#0F1012] p-0.5 rounded-md border border-[#2A2E35]">
                    {CURRENCIES.map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => updateSetting('currency', cur)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          settings.currency === cur
                            ? 'bg-[#C87D55] text-[#0F1012]'
                            : 'text-[#9BA3B0] hover:text-[#F1F5F9]'
                        }`}
                      >
                        {cur}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dual Material Costing Toggle */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateSetting('costingMode', 'used_area')}
                    className={`px-3 py-2 rounded-lg border text-[11px] font-semibold cursor-pointer text-right ${
                      settings.costingMode === 'used_area'
                        ? 'bg-[#C87D55]/15 border-[#C87D55] text-[#F1F5F9]'
                        : 'bg-[#1E2126] border-[#2A2E35] text-[#9BA3B0] hover:text-[#F1F5F9]'
                    }`}
                  >
                    <div>حسب المساحة + الهدر</div>
                    <div className="text-[9.5px] opacity-80 font-normal">
                      للطلبات الصغيرة والفضلات
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSetting('costingMode', 'full_sheets')}
                    className={`px-3 py-2 rounded-lg border text-[11px] font-semibold cursor-pointer text-right ${
                      settings.costingMode === 'full_sheets'
                        ? 'bg-[#C87D55]/15 border-[#C87D55] text-[#F1F5F9]'
                        : 'bg-[#1E2126] border-[#2A2E35] text-[#9BA3B0] hover:text-[#F1F5F9]'
                    }`}
                  >
                    <div>حسب الألواح الكاملة</div>
                    <div className="text-[9.5px] opacity-80 font-normal">
                      {geometry.sheetsCount} لوح × {breakdown.sheetPrice.toFixed(2)}{' '}
                      {breakdown.currency}
                    </div>
                  </button>
                </div>

                {/* Preset Selector */}
                <div className="space-y-1">
                  <label className="text-[10.5px] text-[#9BA3B0]">الخامة النشطة (محفوظة محلياً)</label>
                  <select
                    value={activePreset.id}
                    onChange={(e) => handleSelectPreset(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#0F1012] border border-[#2A2E35] text-xs text-[#F1F5F9] focus:border-[#C87D55] outline-none"
                  >
                    {presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nameAr} — {p.sheetPrice} {settings.currency} / لوح · قص {p.cutSpeedMmS} مم/ث
                      </option>
                    ))}
                  </select>
                </div>

                {/* Editable Preset Specs */}
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#9BA3B0]">
                      سعر اللوح ({settings.currency})
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={activePreset.sheetPrice}
                      onChange={(e) =>
                        updateActivePresetField('sheetPrice', Number(e.target.value))
                      }
                      className="w-full h-8 px-2 rounded-md bg-[#0F1012] border border-[#2A2E35] text-xs font-mono text-[#F1F5F9] focus:border-[#C87D55] outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#9BA3B0]">سرعة القص (mm/s)</span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={activePreset.cutSpeedMmS}
                      onChange={(e) =>
                        updateActivePresetField('cutSpeedMmS', Number(e.target.value))
                      }
                      className="w-full h-8 px-2 rounded-md bg-[#0F1012] border border-[#2A2E35] text-xs font-mono text-[#F1F5F9] focus:border-[#C87D55] outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#9BA3B0]">سرعة الحفر (mm/s)</span>
                    <input
                      type="number"
                      min={0}
                      step="5"
                      value={activePreset.engraveSpeedMmS}
                      onChange={(e) =>
                        updateActivePresetField('engraveSpeedMmS', Number(e.target.value))
                      }
                      className="w-full h-8 px-2 rounded-md bg-[#0F1012] border border-[#2A2E35] text-xs font-mono text-[#F1F5F9] focus:border-[#C87D55] outline-none"
                    />
                  </label>
                </div>

                {/* Extracted Geometry Readout */}
                <div className="pt-2 border-t border-[#2A2E35] grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-[#9BA3B0]">طول القص (CUT):</span>
                    <span className="font-mono text-[#F1F5F9]">
                      {(geometry.totalCutLengthMm / 1000).toFixed(2)} م
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9BA3B0]">طول الحفر (ENGRAVE):</span>
                    <span className="font-mono text-[#F1F5F9]">
                      {(geometry.totalEngraveLengthMm / 1000).toFixed(2)} م
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9BA3B0]">المساحة المستهلكة:</span>
                    <span className="font-mono text-[#F1F5F9]">{usedPct}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9BA3B0]">الفائض المتبقي:</span>
                    <span className="font-mono text-[#F1F5F9]">
                      {Math.round(geometry.surplusAreaMm2 / 100)} سم²
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Machine Rates, Margin & Client Info */}
              <div className="bg-[#16181C] border border-[#2A2E35] rounded-lg p-4 space-y-3.5">
                <div className="text-xs font-bold text-[#F1F5F9]">
                  تكلفة التشغيل، هامش الربح وبيانات العرض
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#9BA3B0]">
                      سعر دقيقة الليزر ({settings.currency})
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.05"
                      value={settings.laserMinuteRate}
                      onChange={(e) =>
                        updateSetting(
                          'laserMinuteRate',
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className="w-full h-8 px-2.5 rounded-md bg-[#0F1012] border border-[#2A2E35] text-xs font-mono text-[#F1F5F9] focus:border-[#C87D55] outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[10px] text-[#9BA3B0]">
                      رسوم تصميم / تجهيز ({settings.currency})
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={settings.setupDesignFee}
                      onChange={(e) =>
                        updateSetting(
                          'setupDesignFee',
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className="w-full h-8 px-2.5 rounded-md bg-[#0F1012] border border-[#2A2E35] text-xs font-mono text-[#F1F5F9] focus:border-[#C87D55] outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[10px] text-[#9BA3B0]">
                      معامل تنقل الرأس (%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="1"
                      value={settings.travelOverheadPercent}
                      onChange={(e) =>
                        updateSetting(
                          'travelOverheadPercent',
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className="w-full h-8 px-2.5 rounded-md bg-[#0F1012] border border-[#2A2E35] text-xs font-mono text-[#F1F5F9] focus:border-[#C87D55] outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[10px] text-[#9BA3B0]">
                      نسبة الهدر (لوضع المساحة %)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="1"
                      value={settings.wastePercent}
                      onChange={(e) =>
                        updateSetting(
                          'wastePercent',
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className="w-full h-8 px-2.5 rounded-md bg-[#0F1012] border border-[#2A2E35] text-xs font-mono text-[#F1F5F9] focus:border-[#C87D55] outline-none"
                    />
                  </label>
                </div>

                {/* Profit Margin Slider */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9BA3B0]">هامش الربح</span>
                    <span className="font-mono font-bold text-[#C87D55]">
                      {settings.profitMarginPercent}% (+{breakdown.profitAmount.toFixed(2)}{' '}
                      {breakdown.currency})
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    step={1}
                    value={settings.profitMarginPercent}
                    onChange={(e) =>
                      updateSetting('profitMarginPercent', Number(e.target.value) || 0)
                    }
                    className="w-full accent-[#C87D55] cursor-pointer"
                  />
                </div>

                {/* Client Details (Only Shown on Exported Quote) */}
                <div className="pt-2 border-t border-[#2A2E35] grid grid-cols-1 gap-2">
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="اسم العميل (اختياري — يظهر على عرض السعر)"
                    className="w-full h-8 px-2.5 rounded-md bg-[#0F1012] border border-[#2A2E35] text-xs text-[#F1F5F9] placeholder-[#6B7280] focus:border-[#C87D55] outline-none"
                  />
                  <input
                    type="text"
                    value={quoteNotes}
                    onChange={(e) => setQuoteNotes(e.target.value)}
                    placeholder="ملاحظات التسليم للعميل (اختياري)"
                    className="w-full h-8 px-2.5 rounded-md bg-[#0F1012] border border-[#2A2E35] text-xs text-[#F1F5F9] placeholder-[#6B7280] focus:border-[#C87D55] outline-none"
                  />
                </div>
              </div>
            </div>

            {sharedCommonLineSavedMm > 1 && (
              <div className="rounded-lg bg-[#1E2126] border border-[#9E5B37] px-3.5 py-2 text-[11px] text-[#E5C1A8] flex items-center gap-2">
                <i className="fa-solid fa-scissors text-[#C87D55]" />
                <span>
                  تم خصم <strong>{(sharedCommonLineSavedMm / 1000).toFixed(2)} م</strong> من زمن
                  القص بفضل دمج الحواف المشتركة.
                </span>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="px-5 py-3 bg-[#16181C] border-t border-[#2A2E35] flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => onInsertKerfCard(activePreset.thicknessMm)}
              className="px-3 py-2 rounded-lg bg-[#1E2126] hover:bg-[#2A2E35] border border-[#2A2E35] text-[11px] text-[#F1F5F9] flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-ruler-horizontal text-[#C87D55]" />
              <span>إدراج بطاقة معايرة Kerf</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadHtmlFallback}
                className="px-3 py-2 rounded-lg bg-[#1E2126] hover:bg-[#2A2E35] border border-[#2A2E35] text-[11px] text-[#F1F5F9] flex items-center gap-1.5 cursor-pointer"
              >
                <i className="fa-solid fa-file-arrow-down text-[#C87D55]" />
                <span>تنزيل HTML</span>
              </button>
              <button
                type="button"
                onClick={handlePrintClientPdf}
                className="px-4 py-2 rounded-lg bg-[#C87D55] hover:bg-[#9E5B37] text-[#0F1012] hover:text-[#F1F5F9] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
              >
                <i className="fa-solid fa-print" />
                <span>تصدير عرض سعر (PDF)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
