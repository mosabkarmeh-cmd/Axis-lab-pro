import React from 'react';

export interface SelectionInfoPanelProps {
  partsCount: number;
  totalWidthMm: number;
  totalHeightMm: number;
  sumWidthMm?: number;
  sumHeightMm?: number;
  onClearSelection?: () => void;
}

export const SelectionInfoPanel: React.FC<SelectionInfoPanelProps> = ({
  partsCount,
  totalWidthMm,
  totalHeightMm,
  sumWidthMm,
  sumHeightMm,
  onClearSelection,
}) => {
  if (partsCount <= 1) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="cad-elevated-overlay absolute bottom-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-3.5 py-1.5 rounded-lg bg-[#0E131B]/96 border border-[#38BDF8]/55 text-[11px] font-mono tabular-nums text-[#CBD5E1] select-none"
    >
      <div className="flex items-center gap-1.5 text-[#38BDF8] font-sans font-semibold whitespace-nowrap">
        <i className="fa-solid fa-object-group text-[10px]" />
        <span>التحديد المتعدد</span>
      </div>

      <span aria-hidden="true" className="w-px h-3.5 bg-[#212C3D]" />

      <div className="flex items-center gap-1.5 whitespace-nowrap" title="إجمالي عدد القطع المحددة">
        <span className="font-sans text-[#64748B]">القطع</span>
        <span className="text-[#F1F5F9] font-semibold">{partsCount}</span>
      </div>

      <span aria-hidden="true" className="w-px h-3.5 bg-[#212C3D]" />

      <div
        className="flex items-center gap-1 whitespace-nowrap"
        title={
          sumWidthMm
            ? `العرض الكلي للإطار المحيط: ${totalWidthMm} مم (مجموع عروض القطع: ${sumWidthMm} مم)`
            : `العرض الكلي للتحديد: ${totalWidthMm} مم`
        }
      >
        <span className="text-[#64748B]">W</span>
        <span className="text-[#D98A54] font-semibold">{totalWidthMm}</span>
        <span className="text-[#64748B] text-[9.5px]">mm</span>
      </div>

      <span aria-hidden="true" className="text-[#324158]">×</span>

      <div
        className="flex items-center gap-1 whitespace-nowrap"
        title={
          sumHeightMm
            ? `الارتفاع الكلي للإطار المحيط: ${totalHeightMm} مم (مجموع ارتفاعات القطع: ${sumHeightMm} مم)`
            : `الارتفاع الكلي للتحديد: ${totalHeightMm} مم`
        }
      >
        <span className="text-[#64748B]">H</span>
        <span className="text-[#D98A54] font-semibold">{totalHeightMm}</span>
        <span className="text-[#64748B] text-[9.5px]">mm</span>
      </div>

      {onClearSelection && (
        <>
          <span aria-hidden="true" className="w-px h-3.5 bg-[#212C3D]" />
          <button
            type="button"
            onClick={onClearSelection}
            title="إلغاء تحديد المتعدد (Esc)"
            className="px-2 py-0.5 rounded bg-[#141B26] hover:bg-rose-500/20 text-[#9BA8BC] hover:text-rose-300 border border-[#212C3D] hover:border-rose-500/40 font-sans text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            إلغاء التحديد
          </button>
        </>
      )}
    </div>
  );
};
