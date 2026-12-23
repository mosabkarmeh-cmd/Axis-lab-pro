import React from 'react';

export interface ShortcutBindingLike {
  code: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export interface ShortcutDefLike {
  id: string;
  category: string;
  titleAr: string;
  titleEn: string;
  description: string;
  icon: string;
}

interface ShortcutsModalProps {
  open: boolean;
  shortcutDefinitions: ShortcutDefLike[];
  shortcutBindings: Record<string, ShortcutBindingLike>;
  defaultBindings: Record<string, ShortcutBindingLike>;
  shortcutSearchQuery: string;
  setShortcutSearchQuery: (q: string) => void;
  recordingShortcutId: string | null;
  setRecordingShortcutId: (id: string | null) => void;
  shortcutConflictNotice: string | null;
  setShortcutConflictNotice: (msg: string | null) => void;
  formatShortcutBadge: (binding: ShortcutBindingLike) => string;
  onResetAll: () => void;
  onResetSingle: (id: string) => void;
  onExecuteAction: (id: string) => void;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  open,
  shortcutDefinitions,
  shortcutBindings,
  defaultBindings,
  shortcutSearchQuery,
  setShortcutSearchQuery,
  recordingShortcutId,
  setRecordingShortcutId,
  shortcutConflictNotice,
  setShortcutConflictNotice,
  formatShortcutBadge,
  onResetAll,
  onResetSingle,
  onExecuteAction,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 z-50 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="bg-[#162032] border border-emerald-500/40 rounded-2xl max-w-3xl w-full max-h-[86vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="p-4 bg-[#0f172a] border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-amber-400/50 flex items-center justify-center text-amber-400 text-base">
              <i className="fa-regular fa-keyboard"></i>
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white font-display">
                نظام إدارة وتخصيص اختصارات لوحة المفاتيح (Keyboard Shortcuts Manager)
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                خصّص مفاتيح الاختصار السريعة للإجراءات الأساسية مثل استيراد DXF، تشغيل التعشيش الآلي، وفتح مكتبة الخامات
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onClose();
            }}
            className="w-8 h-8 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
            title="إغلاق (Esc)"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="px-4 py-3 bg-[#131c2b] border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <i className="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute right-3 top-1/2 -translate-y-1/2"></i>
            <input
              type="text"
              value={shortcutSearchQuery}
              onChange={(e) => setShortcutSearchQuery(e.target.value)}
              placeholder="ابحث عن إجراء (مثال: استيراد DXF، تعشيش، مكتبة الخامات...)"
              className="w-full bg-[#0b111a] border border-slate-700/80 focus:border-emerald-400 rounded-lg pr-8 pl-3 py-1.5 text-xs text-slate-100 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onResetAll();
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <i className="fa-solid fa-rotate-left text-[11px]"></i>
            <span>استعادة الافتراضي للكل</span>
          </button>
        </div>

        {shortcutConflictNotice && (
          <div className="mx-4 mt-3 px-3.5 py-2 rounded-lg bg-amber-500/15 border border-amber-400/50 text-amber-200 text-xs flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-circle-info text-amber-400"></i>
              <span>{shortcutConflictNotice}</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setShortcutConflictNotice(null);
              }}
              className="text-amber-300 hover:text-white text-[11px] font-bold cursor-pointer"
            >
              إخفاء
            </button>
          </div>
        )}

        {recordingShortcutId && (
          <div className="mx-4 mt-3 px-4 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400 text-emerald-200 text-xs flex items-center justify-between gap-3 animate-pulse">
            <div className="flex items-center gap-2 font-bold">
              <i className="fa-solid fa-circle-dot text-emerald-400"></i>
              <span>
                اضغط الآن على لوحة المفاتيح لتعيين الاختصار الجديد لـ:{' '}
                <b className="text-amber-300">
                  {shortcutDefinitions.find((d) => d.id === recordingShortcutId)?.titleAr}
                </b>{' '}
                (اضغط Esc للإلغاء)
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setRecordingShortcutId(null);
              }}
              className="px-2.5 py-1 rounded bg-slate-900/90 text-slate-200 hover:text-white text-[11px] font-bold cursor-pointer"
            >
              إلغاء التسجيل
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!shortcutSearchQuery.trim() && (
            <div className="space-y-2">
              <h3 className="text-xs font-extrabold text-amber-400 flex items-center gap-2 px-1">
                <i className="fa-solid fa-computer-mouse text-[11px]"></i>
                <span>اختصارات التحكم المباشر بالماوس والكيبورد (CAD Direct Controls)</span>
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { keys: 'الأسهم ← ↑ ↓ →', desc: 'تحريك دقيق 1 مم' },
                  { keys: 'Shift + الأسهم', desc: 'تحريك سريع 10 مم' },
                  { keys: 'Alt + الأسهم', desc: 'تحريك مجهري 0.2 مم' },
                  { keys: '[  أو  ]', desc: 'تدوير حر ±15°' },
                  { keys: '+  /  -  /  0', desc: 'تكبير / تصغير / 100%' },
                  { keys: 'Space + سحب', desc: 'تحريك الكانفاس باليد' },
                  { keys: 'Alt + سحب قطعة', desc: 'تجاوز الجذب المغناطيسي' },
                  { keys: 'Ctrl+Z / Ctrl+Y', desc: 'تراجع / إعادة' },
                  { keys: 'Ctrl+A / Delete', desc: 'تحديد الكل / حذف' },
                  { keys: 'Ctrl+G / Shift+G', desc: 'تجميع / فك تجميع' },
                  { keys: 'نقر مزدوج بالخلفية', desc: 'احتواء اللوح بالكامل' },
                  { keys: 'F1  أو  Ctrl+K', desc: 'فتح لوحة الاختصارات' },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2 rounded-lg bg-[#0f1623] border border-slate-800 flex flex-col justify-between gap-1"
                  >
                    <kbd
                      dir="ltr"
                      className="px-2 py-0.5 rounded bg-[#090e17] border border-slate-700/80 text-amber-300 font-mono text-[10px] font-extrabold w-fit"
                    >
                      {item.keys}
                    </kbd>
                    <span className="text-[11px] text-slate-300 font-bold">{item.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(
            [
              'التحكم بالكانفاس',
              'الشبكة والعرض الهندسي',
              'الملفات والتعشيش',
              'الخامات والتوليد',
            ] as const
          ).map((catName) => {
            const q = shortcutSearchQuery.trim().toLowerCase();
            const filteredDefs = shortcutDefinitions.filter((def) => {
              if (def.category !== catName) return false;
              if (!q) return true;
              return (
                def.titleAr.toLowerCase().includes(q) ||
                def.titleEn.toLowerCase().includes(q) ||
                def.description.toLowerCase().includes(q) ||
                formatShortcutBadge(shortcutBindings[def.id]).toLowerCase().includes(q)
              );
            });

            if (filteredDefs.length === 0) return null;

            return (
              <div key={catName} className="space-y-2">
                <h3 className="text-xs font-extrabold text-emerald-400 flex items-center gap-2 px-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                  <span>{catName}</span>
                </h3>
                <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-[#0f1623] overflow-hidden">
                  {filteredDefs.map((def) => {
                    const currentBinding = shortcutBindings[def.id];
                    const defaultBinding = defaultBindings[def.id];
                    const isRecording = recordingShortcutId === def.id;
                    const isCustomized =
                      currentBinding.code !== defaultBinding.code ||
                      Boolean(currentBinding.ctrl) !== Boolean(defaultBinding.ctrl) ||
                      Boolean(currentBinding.shift) !== Boolean(defaultBinding.shift) ||
                      Boolean(currentBinding.alt) !== Boolean(defaultBinding.alt);

                    return (
                      <div
                        key={def.id}
                        className={`p-3 flex items-center justify-between gap-4 transition-colors ${
                          isRecording ? 'bg-emerald-950/40' : 'hover:bg-slate-900/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-[#162032] border border-slate-700/80 flex items-center justify-center text-amber-400 text-xs shrink-0">
                            <i className={`fa-solid ${def.icon}`}></i>
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-extrabold text-slate-100 truncate">
                                {def.titleAr}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">
                                ({def.titleEn})
                              </span>
                              {isCustomized && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">
                                  مخصص
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {def.description}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <kbd
                            dir="ltr"
                            className={`px-3 py-1.5 rounded-lg font-mono text-xs font-extrabold border min-w-[88px] text-center ${
                              isRecording
                                ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.5)]'
                                : 'bg-[#090e17] text-amber-300 border-slate-700'
                            }`}
                          >
                            {isRecording ? 'اضغط مفتاحاً...' : formatShortcutBadge(currentBinding)}
                          </kbd>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setRecordingShortcutId(isRecording ? null : def.id);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                              isRecording
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {isRecording ? 'إلغاء' : 'تخصيص'}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              onExecuteAction(def.id);
                            }}
                            title="تنفيذ هذا الإجراء الآن"
                            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-300 flex items-center justify-center text-xs cursor-pointer"
                          >
                            <i className="fa-solid fa-play text-[10px]"></i>
                          </button>

                          {isCustomized && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                onResetSingle(def.id);
                              }}
                              title={`استعادة الافتراضي (${formatShortcutBadge(defaultBinding)})`}
                              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center text-xs cursor-pointer"
                            >
                              <i className="fa-solid fa-rotate-left text-[10px]"></i>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-4 py-3 bg-[#0f172a] border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-shield-halved text-emerald-400"></i>
            <span>يتم حفظ الاختصارات المخصصة تلقائياً في ذاكرة البرنامج (localStorage).</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onClose();
            }}
            className="px-4 py-1.5 rounded-lg bg-gradient-to-l from-emerald-500 to-amber-500 hover:from-emerald-400 hover:to-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer"
          >
            تم وحفظ الإعدادات
          </button>
        </div>
      </div>
    </div>
  );
};
