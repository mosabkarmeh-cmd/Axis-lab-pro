import React, { useMemo, useRef, useState } from 'react';
import { CategoriesConfig } from '../engines/AxisLab_CategoryRegistry_Final_3D';
import {
  CUSTOM_SAVED_MENU_KEY,
  ProgramArchiveItem,
  serializeArchiveToBackupJson,
} from '../engines/AxisLab_ArchiveStore';

interface ProgramArchivePanelProps {
  items: ProgramArchiveItem[];
  hasSelectedCanvasItem: boolean;
  onOpenImportStudio: () => void;
  onSaveSelectedCanvasItem: () => void;
  onInsertArchiveItem: (item: ProgramArchiveItem, autoNest?: boolean) => void;
  onEditArchiveItem: (item: ProgramArchiveItem) => void;
  onTogglePinToMenu: (item: ProgramArchiveItem) => void;
  onChangeMenuCategory: (item: ProgramArchiveItem, nextMenuCategoryKey: string) => void;
  onDeleteArchiveItem: (id: string) => void;
  onImportArchiveBackup: (items: ProgramArchiveItem[]) => void;
  onPreviewArchiveItem3D?: (item: ProgramArchiveItem) => void;
}

type FormatFilter = 'ALL' | 'CAD_DXF' | 'SVG' | 'IMAGE' | 'PINNED';

export const ProgramArchivePanel: React.FC<ProgramArchivePanelProps> = ({
  items,
  hasSelectedCanvasItem,
  onOpenImportStudio,
  onSaveSelectedCanvasItem,
  onInsertArchiveItem,
  onEditArchiveItem,
  onTogglePinToMenu,
  onChangeMenuCategory,
  onDeleteArchiveItem,
  onImportArchiveBackup,
  onPreviewArchiveItem3D,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('ALL');
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const menuOptions = useMemo(() => {
    const builtIn = Object.entries(CategoriesConfig).map(([key, cat]) => ({
      key,
      label: cat.title,
    }));
    return [
      { key: CUSTOM_SAVED_MENU_KEY, label: 'قائمة التصاميم المحفوظة' },
      ...builtIn,
    ];
  }, []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (formatFilter === 'CAD_DXF') {
        if (!['CAD', 'DXF', 'DWG', 'PLT', 'GCODE'].includes(it.format)) return false;
      } else if (formatFilter === 'SVG') {
        if (it.format !== 'SVG') return false;
      } else if (formatFilter === 'IMAGE') {
        if (!['PNG', 'JPEG', 'IMAGE'].includes(it.format)) return false;
      } else if (formatFilter === 'PINNED') {
        if (!it.pinnedToProgramMenu) return false;
      }
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.originalFileName.toLowerCase().includes(q) ||
        it.format.toLowerCase().includes(q) ||
        (it.archetypeLabelAr || '').toLowerCase().includes(q) ||
        (it.notes || '').toLowerCase().includes(q) ||
        it.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [items, searchQuery, formatFilter]);

  const handleExportBackup = () => {
    if (items.length === 0) return;
    const json = serializeArchiveToBackupJson(items);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AxisLab_Archive_${new Date().toISOString().slice(0, 10)}.axislab.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackupFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.items)
        ? parsed.items
        : [];
      if (list.length > 0) {
        onImportArchiveBackup(list);
      }
    } catch {
      // Ignore malformed JSON backup
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#0E131B] text-right">
      {/* Top Action Header */}
      <div className="p-2.5 border-b border-[#212C3D] space-y-2 bg-[#0A0E15]">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onOpenImportStudio}
            className="py-1.5 px-2 rounded-md bg-[#D98A54] hover:bg-[#E39A67] text-[#070A0F] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <i className="fa-solid fa-file-import text-[10px]"></i>
            <span>استيراد ملفات</span>
          </button>
          <button
            type="button"
            onClick={onSaveSelectedCanvasItem}
            disabled={!hasSelectedCanvasItem}
            title="حفظ القطعة المحددة حالياً في اللوح داخل الأرشيف أو قوائم البرنامج"
            className="py-1.5 px-2 rounded-md bg-[#141B26] hover:bg-[#1B2433] disabled:opacity-40 disabled:pointer-events-none border border-[#212C3D] text-[#E2E8F0] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <i className="fa-solid fa-bookmark text-[#D98A54] text-[10px]"></i>
            <span>حفظ المحدد</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative">
          <i className="fa-solid fa-magnifying-glass absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[#64748B] pointer-events-none"></i>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث في الأرشيف والملفات المستوردة..."
            className="w-full bg-[#141B26] border border-[#212C3D] focus:border-[#D98A54] rounded-md pr-7 pl-6 py-1.5 text-xs text-[#E2E8F0] placeholder-[#64748B] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          )}
        </div>

        {/* Interactive Format Filter Tabs */}
        <div className="grid grid-cols-5 gap-1 p-0.5 bg-[#070A0F] rounded-md border border-[#212C3D]">
          {(
            [
              { id: 'ALL', label: 'الكل' },
              { id: 'CAD_DXF', label: 'CAD' },
              { id: 'SVG', label: 'SVG' },
              { id: 'IMAGE', label: 'صور' },
              { id: 'PINNED', label: 'قوائم' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFormatFilter(tab.id)}
              className={`py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                formatFilter === tab.id
                  ? 'bg-[#D98A54] text-[#070A0F] font-bold'
                  : 'text-[#94A3B8] hover:text-[#E2E8F0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Archive List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#212C3D]">
        {filteredItems.length === 0 ? (
          <div className="p-6 text-center space-y-2.5 mt-4">
            <div className="w-9 h-9 mx-auto rounded-md bg-[#141B26] border border-[#212C3D] flex items-center justify-center text-[#D98A54] text-sm">
              <i className="fa-solid fa-box-archive"></i>
            </div>
            <div className="text-xs font-bold text-[#E2E8F0]">
              {items.length === 0 ? 'أرشيف البرنامج فارغ حالياً' : 'لا توجد نتائج مطابقة للبحث'}
            </div>
            <p className="text-[11px] text-[#94A3B8] leading-relaxed">
              استورد ملفات CAD وDXF وSVG وPNG وJPEG، عدّلها واحفظها هنا أو ثبّتها مباشرة في قوائم الأدوات لإعادة استخدامها وتعشيشها.
            </p>
            {items.length === 0 && (
              <button
                type="button"
                onClick={onOpenImportStudio}
                className="px-3.5 py-1.5 rounded-md bg-[#D98A54] hover:bg-[#E39A67] text-[#070A0F] text-xs font-bold cursor-pointer transition-colors"
              >
                استيراد أول ملف الآن
              </button>
            )}
          </div>
        ) : (
          filteredItems.map((item) => (
            <div
              key={item.id}
              className="px-3 py-2.5 hover:bg-[#141B26]/60 transition-colors space-y-2"
            >
              <div className="flex items-start gap-2.5">
                {/* Crisp SVG Thumbnail */}
                <button
                  type="button"
                  onClick={() => onInsertArchiveItem(item, false)}
                  title="إدراج التصميم في اللوح"
                  className="w-13 h-13 rounded-md border border-[#212C3D] bg-[#070A0F] shrink-0 flex items-center justify-center p-1.5 overflow-hidden cursor-pointer hover:border-[#D98A54] [&>svg]:max-w-full [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:h-auto transition-colors"
                  dangerouslySetInnerHTML={{ __html: item.svg }}
                />

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="text-[12px] font-semibold text-[#E2E8F0] truncate">
                      {item.name}
                    </div>
                    <button
                      type="button"
                      onClick={() => onTogglePinToMenu(item)}
                      title={
                        item.pinnedToProgramMenu
                          ? 'مثبّت في قوائم البرنامج — انقر لإلغاء التثبيت'
                          : 'تثبيت في قوائم أدوات البرنامج'
                      }
                      className={`text-[11px] shrink-0 cursor-pointer transition-colors ${
                        item.pinnedToProgramMenu
                          ? 'text-[#D98A54]'
                          : 'text-[#64748B] hover:text-[#E2E8F0]'
                      }`}
                    >
                      <i className="fa-solid fa-thumbtack"></i>
                    </button>
                  </div>

                  {/* Clean unboxed tabular metadata */}
                  <div className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums text-[#94A3B8] truncate">
                    <span className="text-[#D98A54] font-semibold">{item.format}</span>
                    <span className="text-[#475569]">·</span>
                    <span>
                      {Math.round(item.widthMm)}×{Math.round(item.heightMm)}mm
                    </span>
                    <span className="text-[#475569]">·</span>
                    <span>{item.partsCount} جزء</span>
                  </div>

                  <div className="text-[10px] text-[#64748B] truncate">
                    {item.archetypeLabelAr}
                  </div>
                </div>
              </div>

              {/* Menu Assignment Row */}
              <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[#212C3D]/60">
                <select
                  value={item.menuCategoryKey || CUSTOM_SAVED_MENU_KEY}
                  onChange={(e) => onChangeMenuCategory(item, e.target.value)}
                  title="القائمة المرتبطة في شريط الأدوات"
                  className="flex-1 min-w-0 bg-[#0A0E15] border border-[#212C3D] rounded px-1.5 py-1 text-[10px] text-[#94A3B8] focus:outline-none focus:border-[#D98A54]"
                >
                  {menuOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onTogglePinToMenu(item)}
                  className={`px-2 py-1 rounded text-[10px] font-semibold border cursor-pointer shrink-0 transition-colors ${
                    item.pinnedToProgramMenu
                      ? 'bg-[#D98A54]/15 border-[#D98A54]/60 text-[#E2E8F0]'
                      : 'bg-[#0A0E15] border-[#212C3D] text-[#94A3B8] hover:text-[#E2E8F0]'
                  }`}
                >
                  {item.pinnedToProgramMenu ? 'بالقائمة' : 'تثبيت'}
                </button>
              </div>

              {/* Action Buttons */}
              <div className={`grid gap-1 ${onPreviewArchiveItem3D ? 'grid-cols-5' : 'grid-cols-4'}`}>
                {onPreviewArchiveItem3D && (
                  <button
                    type="button"
                    onClick={() => onPreviewArchiveItem3D(item)}
                    title="معاينة الملف ثلاثي الأبعاد 3D مباشرة"
                    className="py-1 rounded bg-[#0A0E15] hover:bg-[#141B26] border border-[#38BDF8]/40 text-[10px] font-bold text-[#38BDF8] cursor-pointer flex items-center justify-center gap-1 transition-colors"
                  >
                    <i className="fa-solid fa-cube text-[9px]"></i>
                    <span>3D</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onInsertArchiveItem(item, false)}
                  className="py-1 rounded bg-[#141B26] hover:bg-[#1B2433] border border-[#212C3D] text-[10px] font-semibold text-[#E2E8F0] cursor-pointer transition-colors"
                >
                  إدراج
                </button>
                <button
                  type="button"
                  onClick={() => onInsertArchiveItem(item, true)}
                  className="py-1 rounded bg-[#D98A54]/15 hover:bg-[#D98A54]/25 border border-[#D98A54]/40 text-[10px] font-semibold text-[#E2E8F0] cursor-pointer transition-colors"
                >
                  تعشيش
                </button>
                <button
                  type="button"
                  onClick={() => onEditArchiveItem(item)}
                  className="py-1 rounded bg-[#141B26] hover:bg-[#1B2433] border border-[#212C3D] text-[10px] font-semibold text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer transition-colors"
                >
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteArchiveItem(item.id)}
                  className="py-1 rounded bg-[#141B26] hover:bg-rose-950/50 border border-[#212C3D] text-[10px] font-semibold text-rose-400 cursor-pointer transition-colors"
                >
                  حذف
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Backup / Restore Footer */}
      <div className="px-2.5 py-2 border-t border-[#212C3D] bg-[#0A0E15] flex items-center justify-between gap-1.5 text-[10px]">
        <span className="font-mono tabular-nums text-[#94A3B8]">
          {items.length} تصميم محفوظ
        </span>
        <div className="flex items-center gap-1.5">
          <input
            ref={backupFileInputRef}
            type="file"
            accept=".json,.axislab.json"
            onChange={(e) => {
              handleRestoreBackupFile(e.target.files?.[0] || null);
              e.target.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => backupFileInputRef.current?.click()}
            className="px-2 py-1 rounded bg-[#141B26] hover:bg-[#1B2433] border border-[#212C3D] text-[#94A3B8] hover:text-[#E2E8F0] font-semibold cursor-pointer transition-colors"
          >
            استعادة
          </button>
          <button
            type="button"
            onClick={handleExportBackup}
            disabled={items.length === 0}
            className="px-2 py-1 rounded bg-[#141B26] hover:bg-[#1B2433] disabled:opacity-40 border border-[#212C3D] text-[#94A3B8] hover:text-[#E2E8F0] font-semibold cursor-pointer transition-colors"
          >
            نسخة احتياطية
          </button>
        </div>
      </div>
    </div>
  );
};
