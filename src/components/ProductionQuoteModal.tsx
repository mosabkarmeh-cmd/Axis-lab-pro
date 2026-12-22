import React, { useMemo, useState } from 'react';
import {
  buildPrintableQuoteHtml,
  computeProductionQuote,
  DEFAULT_QUOTE_SETTINGS,
  formatWhatsAppQuoteText,
  QuoteInputItem,
  QuoteSettings,
} from '../engines/AxisLab_ProductionQuoteEngine';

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

const CURRENCIES = ['ر.س', 'د.إ', 'د.أ', 'ج.م', 'د.ك', '$', '€'];

export const ProductionQuoteModal: React.FC<ProductionQuoteModalProps> = React.memo(
  ({
    visible,
    items,
    sheetWidthMm,
    sheetHeightMm,
    sheetsCount,
    materialName,
    materialThicknessMm,
    cutSpeedMmPerSec,
    scoreSpeedMmPerSec,
    sharedCommonLineSavedMm,
    onInsertKerfCard,
    onDownloadHtml,
    onNotify,
    onClose,
  }) => {
    const [settings, setSettings] = useState<QuoteSettings>(() => {
      try {
        const raw = localStorage.getItem('axislab_quote_settings_v1');
        if (raw) {
          return { ...DEFAULT_QUOTE_SETTINGS, ...JSON.parse(raw) };
        }
      } catch {
        // ignore storage errors
      }
      return DEFAULT_QUOTE_SETTINGS;
    });

    const updateSetting = <K extends keyof QuoteSettings>(key: K, val: QuoteSettings[K]) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: val };
        try {
          localStorage.setItem('axislab_quote_settings_v1', JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
    };

    const quote = useMemo(
      () =>
        computeProductionQuote(
          items,
          sheetWidthMm,
          sheetHeightMm,
          sheetsCount,
          cutSpeedMmPerSec,
          scoreSpeedMmPerSec,
          sharedCommonLineSavedMm,
          settings
        ),
      [
        items,
        sheetWidthMm,
        sheetHeightMm,
        sheetsCount,
        cutSpeedMmPerSec,
        scoreSpeedMmPerSec,
        sharedCommonLineSavedMm,
        settings,
      ]
    );

    if (!visible) return null;

    const handleCopyWhatsApp = async () => {
      const txt = formatWhatsAppQuoteText(quote, settings, materialName);
      try {
        await navigator.clipboard.writeText(txt);
        onNotify('تم نسخ عرض السعر الجاهز للواتساب إلى الحافظة.', 'success');
      } catch {
        const ta = document.createElement('textarea');
        ta.value = txt;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        onNotify('تم نسخ عرض السعر الجاهز للواتساب.', 'success');
      }
    };

    const handleExportHtmlInvoice = () => {
      const html = buildPrintableQuoteHtml(quote, settings, materialName);
      const stamp = new Date().toISOString().slice(0, 10);
      onDownloadHtml(`AxisLab_Quote_${stamp}.html`, html);
      onNotify('تم تنزيل الفاتورة / عرض السعر بصيغة HTML جاهزة للطباعة أو PDF.', 'success');
    };

    return (
      <div
        dir="rtl"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <div className="cad-glass-panel w-full max-w-[780px] max-h-[90vh] flex flex-col rounded-2xl border border-[#2C3A50] text-[#F1F5F9] overflow-hidden shadow-2xl">
          {/* Header */}
          <div className="px-4 py-3 bg-[#0C121B]/95 border-b border-[#212C3D] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#D98A54]/15 border border-[#D98A54]/45 flex items-center justify-center text-[#D98A54] shrink-0">
                <i className="fa-solid fa-file-invoice-dollar text-sm" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">حاسبة التسعير والتكلفة الإنتاجية</h3>
                <div className="text-[10.5px] text-[#8B9BB2] font-mono tabular-nums truncate">
                  {materialName} · {sheetWidthMm}×{sheetHeightMm} مم · {sheetsCount} لوح
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-[#162030] hover:bg-[#243044] text-[#8B9BB2] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <i className="fa-solid fa-xmark" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 overflow-y-auto space-y-4 flex-1 min-h-0 custom-scrollbar">
            {/* Live KPI Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums">
              <div className="p-2.5 rounded-xl bg-[#0A0F17] border border-[#212C3D]">
                <div className="text-[10px] font-sans text-[#8B9BB2]">طول القص الفعلي</div>
                <div className="text-base font-bold text-[#D98A54] mt-0.5">{quote.totalCutLengthM} م</div>
                <div className="text-[9.5px] text-[#64748B]">{quote.itemsCount} قطعة · استغلال {quote.utilizationPercent}%</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0A0F17] border border-[#212C3D]">
                <div className="text-[10px] font-sans text-[#8B9BB2]">الزمن التقديري للماكينة</div>
                <div className="text-base font-bold text-sky-300 mt-0.5">{quote.formattedJobTime}</div>
                <div className="text-[9.5px] text-[#64748B]">سرعة {cutSpeedMmPerSec} mm/s</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0A0F17] border border-[#212C3D]">
                <div className="text-[10px] font-sans text-[#8B9BB2]">سعر الوحدة</div>
                <div className="text-base font-bold text-[#F1F5F9] mt-0.5">
                  {quote.unitPrice.toFixed(2)} <span className="text-xs font-sans text-[#8B9BB2]">{settings.currency}</span>
                </div>
                <div className="text-[9.5px] text-[#64748B]">الكمية: {settings.quantity}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-950/35 border border-emerald-500/45">
                <div className="text-[10px] font-sans text-emerald-300">الإجمالي النهائي</div>
                <div className="text-base font-extrabold text-emerald-300 mt-0.5">
                  {quote.grandTotal.toFixed(2)} <span className="text-xs font-sans">{settings.currency}</span>
                </div>
                <div className="text-[9.5px] text-emerald-400/80">
                  {quote.taxAmountPerRun > 0 ? `شامل الضريبة (${settings.taxPercent}%)` : 'قبل الضريبة'}
                </div>
              </div>
            </div>

            {quote.estimatedSavingsFromCommonLineM > 0 && (
              <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-[11px] text-emerald-200 flex items-center gap-2">
                <i className="fa-solid fa-scissors text-emerald-400" />
                <span>
                  وفّر القص المشترك (Common-Line) نحو{' '}
                  <b className="font-mono tabular-nums">{quote.estimatedSavingsFromCommonLineM} م</b> من مسار الليزر
                  ({quote.estimatedSavingsAmount.toFixed(2)} {settings.currency}).
                </span>
              </div>
            )}

            {/* Settings Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#0C121B] border border-[#212C3D] space-y-2.5">
                <div className="font-bold text-[#D98A54] text-[11px]">بيانات العرض</div>
                <input
                  type="text"
                  value={settings.jobTitle}
                  onChange={(e) => updateSetting('jobTitle', e.target.value)}
                  placeholder="عنوان الطلب أو المشروع"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] text-xs focus:outline-none focus:border-[#D98A54]"
                />
                <input
                  type="text"
                  value={settings.customerName}
                  onChange={(e) => updateSetting('customerName', e.target.value)}
                  placeholder="اسم العميل (اختياري)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] text-xs focus:outline-none focus:border-[#D98A54]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#8B9BB2] block">الكمية (دفعات)</span>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={settings.quantity}
                      onChange={(e) => updateSetting('quantity', Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] font-mono tabular-nums text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#8B9BB2] block">العملة</span>
                    <select
                      value={settings.currency}
                      onChange={(e) => updateSetting('currency', e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] text-xs"
                    >
                      {CURRENCIES.map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-[#CBD5E1] cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={settings.chargeFullSheet}
                    onChange={(e) => updateSetting('chargeFullSheet', e.target.checked)}
                    className="accent-[#D98A54]"
                  />
                  <span>احتساب تكلفة اللوح بالكامل بدلاً من المساحة المستخدمة</span>
                </label>
              </div>

              <div className="p-3 rounded-xl bg-[#0C121B] border border-[#212C3D] space-y-2">
                <div className="font-bold text-sky-300 text-[11px]">أسعار الخامة والتشغيل</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#8B9BB2] block">سعر اللوح الواحد</span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={settings.sheetPrice}
                      onChange={(e) => updateSetting('sheetPrice', Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] font-mono tabular-nums text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#8B9BB2] block">ساعة الماكينة</span>
                    <input
                      type="number"
                      min={0}
                      step={5}
                      value={settings.machineHourlyRate}
                      onChange={(e) => updateSetting('machineHourlyRate', Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] font-mono tabular-nums text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#8B9BB2] block">رسوم تجهيز الملف</span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={settings.setupFee}
                      onChange={(e) => updateSetting('setupFee', Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] font-mono tabular-nums text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#8B9BB2] block">هامش الربح (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={300}
                      value={settings.profitMarginPercent}
                      onChange={(e) => updateSetting('profitMarginPercent', Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] font-mono tabular-nums text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#8B9BB2] block">الخصم (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={settings.discountPercent}
                      onChange={(e) => updateSetting('discountPercent', Math.max(0, Math.min(90, Number(e.target.value) || 0)))}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] font-mono tabular-nums text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#8B9BB2] block">الضريبة (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={settings.taxPercent}
                      onChange={(e) => updateSetting('taxPercent', Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0A0F17] border border-[#243044] font-mono tabular-nums text-xs"
                    />
                  </label>
                </div>
              </div>
            </div>

            <textarea
              value={settings.notes}
              onChange={(e) => updateSetting('notes', e.target.value)}
              rows={2}
              placeholder="ملاحظات إضافية تظهر في عرض السعر (مدة التسليم، طريقة التغليف، إلخ...)"
              className="w-full px-3 py-2 rounded-xl bg-[#0A0F17] border border-[#212C3D] text-xs focus:outline-none focus:border-[#D98A54] resize-none"
            />
          </div>

          {/* Footer Actions */}
          <div className="px-4 py-3 bg-[#0C121B]/95 border-t border-[#212C3D] flex items-center justify-between gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => {
                onInsertKerfCard(materialThicknessMm);
                onClose();
              }}
              className="px-3 py-1.5 rounded-lg bg-[#162030] hover:bg-[#1E2A3D] border border-sky-500/45 text-sky-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              title="إدراج بطاقة معايرة الكيرف وفتحات التعشيق مباشرة على اللوح"
            >
              <i className="fa-solid fa-ruler-combined text-sky-400" />
              <span>بطاقة اختبار الكيرف ({materialThicknessMm}mm)</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyWhatsApp}
                className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/50 text-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <i className="fa-brands fa-whatsapp text-emerald-400" />
                <span>نسخ واتساب</span>
              </button>
              <button
                type="button"
                onClick={handleExportHtmlInvoice}
                className="px-3.5 py-1.5 rounded-lg bg-[#D98A54] hover:bg-[#E59A66] text-[#070A0F] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <i className="fa-solid fa-print" />
                <span>تنزيل عرض سعر HTML</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
