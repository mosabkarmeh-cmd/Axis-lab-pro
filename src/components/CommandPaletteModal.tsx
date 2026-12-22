import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface CommandPaletteItem {
  id: string;
  label: string;
  subtitle?: string;
  group: 'action' | 'tool' | 'export' | 'project';
  icon: string;
  shortcut?: string;
  keywords?: string;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  visible: boolean;
  items: CommandPaletteItem[];
  onClose: () => void;
}

const GROUP_LABELS: Record<CommandPaletteItem['group'], string> = {
  action: 'أوامر سريعة',
  export: 'تصدير وإنتاج',
  project: 'إدارة المشروع',
  tool: 'أدوات التصميم والتوليد',
};

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = React.memo(
  ({ visible, items, onClose }) => {
    const [query, setQuery] = useState('');
    const [activeIdx, setActiveIdx] = useState(0);
    const inputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
      if (!visible) return;
      setQuery('');
      setActiveIdx(0);
      const t = window.setTimeout(() => inputRef.current?.focus(), 10);
      return () => window.clearTimeout(t);
    }, [visible]);

    const filtered = useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q) return items.slice(0, 36);
      const terms = q.split(/\s+/);
      return items
        .filter((it) => {
          const hay = `${it.label} ${it.subtitle || ''} ${it.keywords || ''} ${GROUP_LABELS[it.group]}`.toLowerCase();
          return terms.every((t) => hay.includes(t));
        })
        .slice(0, 40);
    }, [items, query]);

    useEffect(() => {
      setActiveIdx(0);
    }, [query]);

    if (!visible) return null;

    const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && filtered[activeIdx]) {
        e.preventDefault();
        const picked = filtered[activeIdx];
        onClose();
        picked.onSelect();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    return (
      <div
        dir="rtl"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-[130] bg-black/65 backdrop-blur-sm flex items-start justify-center pt-[10vh] p-4"
      >
        <div
          onKeyDown={handleKeyDown}
          className="cad-glass-panel w-full max-w-[600px] rounded-2xl border border-[#2C3A50] overflow-hidden shadow-2xl text-[#F1F5F9]"
        >
          {/* Search Input */}
          <div className="px-3.5 py-3 bg-[#0C121B]/95 border-b border-[#212C3D] flex items-center gap-2.5">
            <i className="fa-solid fa-magnifying-glass text-[#D98A54] text-sm" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن أداة، أمر، تصدير، تسعير، أو بطاقة اختبار الكيرف..."
              className="flex-1 bg-transparent text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none"
            />
            <kbd className="px-1.5 py-0.5 rounded bg-[#162030] border border-[#2C3A50] text-[10px] font-mono text-[#8B9BB2]">
              Esc
            </kbd>
          </div>

          {/* Results */}
          <div className="max-h-[420px] overflow-y-auto p-1.5 space-y-0.5 custom-scrollbar">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#8B9BB2]">
                لا توجد نتائج مطابقة لـ «{query}»
              </div>
            ) : (
              filtered.map((item, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      onClose();
                      item.onSelect();
                    }}
                    className={`w-full text-right px-3 py-2 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#D98A54]/18 border border-[#D98A54]/50 text-[#F1F5F9]'
                        : 'border border-transparent text-[#CBD5E1] hover:bg-[#162030]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 ${
                          isActive
                            ? 'bg-[#D98A54]/25 text-[#D98A54]'
                            : 'bg-[#111824] text-[#8B9BB2]'
                        }`}
                      >
                        <i className={`fa-solid ${item.icon}`} />
                      </span>
                      <div className="min-w-0">
                        <div dir="auto" className="text-xs font-bold truncate">
                          {item.label}
                        </div>
                        {item.subtitle && (
                          <div className="text-[10px] text-[#8B9BB2] truncate">{item.subtitle}</div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[9.5px] text-[#64748B] font-sans hidden sm:inline">
                        {GROUP_LABELS[item.group]}
                      </span>
                      {item.shortcut && (
                        <kbd className="px-1.5 py-0.5 rounded bg-[#0A0F17] border border-[#243044] text-[9.5px] font-mono text-[#D98A54]">
                          {item.shortcut}
                        </kbd>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Hint */}
          <div className="px-3.5 py-2 bg-[#070B12] border-t border-[#212C3D] flex items-center justify-between text-[10px] text-[#64748B]">
            <span>تنقّل بالأسهم ↑ ↓ واضغط Enter للتنفيذ الفوري</span>
            <span className="font-mono tabular-nums">{filtered.length} أمر</span>
          </div>
        </div>
      </div>
    );
  }
);
