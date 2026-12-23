import React, { useRef, useState } from 'react';
import {
  FullBackupBundle,
  downloadFullBackupJson,
  parseAndValidateBackupJson,
  restoreFullBackupBundle,
} from '../engines/AxisLab_BackupRecovery';

interface FullBackupModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (message: string, variant?: 'success' | 'info' | 'error') => void;
  onAfterRestore: (options: { reloadWorkspace: boolean; refreshArchive: boolean }) => void;
}

export const FullBackupModal: React.FC<FullBackupModalProps> = ({
  open,
  onClose,
  onNotify,
  onAfterRestore,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingBundle, setPendingBundle] = useState<FullBackupBundle | null>(null);
  const [pendingKind, setPendingKind] = useState<'full' | 'legacy-archive' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [restoreMode, setRestoreMode] = useState<'replace' | 'merge'>('replace');

  if (!open) return null;

  const handleExport = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const bundle = await downloadFullBackupJson();
      onNotify(
        `تم تصدير نسخة احتياطية شاملة (${bundle.summary.canvasItemCount} قطعة + ${bundle.summary.archiveItemCount} تصميم محفوظ).`,
        'success'
      );
    } catch {
      setErrorMsg('تعذّر إنشاء ملف النسخة الاحتياطية. تحقق من أذونات التخزين في المتصفح.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setErrorMsg('');
    setPendingBundle(null);
    setPendingKind(null);
    try {
      const text = await file.text();
      const result = parseAndValidateBackupJson(text);
      if (!result.ok || !result.bundle) {
        setErrorMsg(result.error || 'ملف النسخة الاحتياطية غير صالح.');
        return;
      }
      setPendingBundle(result.bundle);
      setPendingKind(result.kind === 'legacy-archive' ? 'legacy-archive' : 'full');
      setRestoreMode(result.kind === 'legacy-archive' ? 'merge' : 'replace');
    } catch {
      setErrorMsg('تعذّرت قراءة الملف المختار.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBundle) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await restoreFullBackupBundle(pendingBundle, restoreMode);
      onNotify(
        `تمت الاستعادة بنجاح (${res.restoredArchiveCount} تصميم أرشيف${
          res.restoredWorkspace ? ' + تحديث مساحة العمل' : ''
        }).`,
        'success'
      );
      setPendingBundle(null);
      setPendingKind(null);
      onAfterRestore({
        reloadWorkspace: Boolean(pendingBundle.workspace || pendingBundle.nestingConfig || pendingBundle.materialPresets || pendingBundle.shortcuts),
        refreshArchive: res.restoredArchiveCount > 0,
      });
      onClose();
    } catch {
      setErrorMsg('حدث خطأ أثناء استعادة النسخة الاحتياطية.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[115] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="النسخ الاحتياطي الشامل للمشاريع"
    >
      <div className="w-full max-w-md rounded-xl bg-[#0E131B] border border-[#212C3D] p-5 space-y-4 shadow-2xl text-right">
        <div className="flex items-center justify-between border-b border-[#212C3D] pb-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-[#F1F5F9]">النسخ الاحتياطي الشامل والاستعادة</h2>
            <p className="text-[11px] text-[#8B9BB2]">
              حفظ واسترجاع اللوح الحالي، الإعدادات، الخامات، الاختصارات، وأرشيف التصاميم محلياً.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-7 h-7 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#212C3D] text-[#8B9BB2] hover:text-[#F1F5F9] flex items-center justify-center text-xs cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleExport}
            className="py-2.5 px-3 rounded-lg bg-[#D98A54] hover:bg-[#E39A67] disabled:opacity-50 text-[#070A0F] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <i className="fa-solid fa-file-export text-[11px]" aria-hidden="true" />
            <span>تصدير نسخة كاملة</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="py-2.5 px-3 rounded-lg bg-[#141B26] hover:bg-[#1B2433] disabled:opacity-50 border border-[#2B374B] text-[#E2E8F0] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <i className="fa-solid fa-file-import text-[11px] text-[#D98A54]" aria-hidden="true" />
            <span>استيراد نسخة</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.axislab.json,application/json"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
          />
        </div>

        {errorMsg && (
          <div className="rounded-lg bg-[#FF4D57]/10 border border-[#FF4D57]/40 px-3 py-2 text-[11px] text-[#FF8A91]">
            {errorMsg}
          </div>
        )}

        {pendingBundle && (
          <div className="rounded-lg bg-[#0A0E15] border border-[#2B374B] p-3.5 space-y-3">
            <div className="text-[11px] font-bold text-[#F3A87A]">
              {pendingKind === 'legacy-archive'
                ? 'تم التعرف على ملف أرشيف تصاميم قديم (متوافق):'
                : 'معاينة النسخة الاحتياطية الجاهزة للاستعادة:'}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#CBD5E1]">
              <div>قطع اللوح: <span className="font-mono text-[#F1F5F9]">{pendingBundle.summary.canvasItemCount}</span></div>
              <div>الأرشيف: <span className="font-mono text-[#F1F5F9]">{pendingBundle.summary.archiveItemCount}</span></div>
              <div>الخامات: <span className="font-mono text-[#F1F5F9]">{pendingBundle.summary.materialPresetCount}</span></div>
              <div>التعشيش: <span className="text-[#F1F5F9]">{pendingBundle.summary.hasNestingConfig ? 'مضمّن' : '—'}</span></div>
            </div>

            {pendingBundle.workspace && (
              <div className="flex items-center gap-3 text-[11px] pt-1 border-t border-[#212C3D]">
                <label className="flex items-center gap-1.5 cursor-pointer text-[#E2E8F0]">
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'replace'}
                    onChange={() => setRestoreMode('replace')}
                    className="accent-[#D98A54]"
                  />
                  <span>استبدال اللوح الحالي</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer text-[#E2E8F0]">
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'merge'}
                    onChange={() => setRestoreMode('merge')}
                    className="accent-[#D98A54]"
                  />
                  <span>دمج مع الحالي</span>
                </label>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingBundle(null);
                  setPendingKind(null);
                }}
                className="px-3 py-1.5 rounded-md bg-[#141B26] border border-[#212C3D] text-[11px] text-[#9BA8BC] hover:text-[#F1F5F9] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmRestore}
                className="px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer transition-colors"
              >
                تأكيد الاستعادة
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
