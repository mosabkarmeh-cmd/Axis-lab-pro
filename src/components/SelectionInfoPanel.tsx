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
      className="cad-elevated-overlay cad-snap-badge-in absolute bottom-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-3.5 py-1.5 rounded-lg bg-[#05070B] border-[1.5px] border-[#7DD3FC] text-[11px] font-mono tabular-nums text-[#F8FAFC] select-none"
    >
      <div className="flex items-center gap-1.5 text-[#7DD3FC] font-sans font-extrabold whitespace-nowrap">
        <i className="fa-solid fa-object-group text-[10px]" />
        <span>التحديد المتعدد</span>
      </div>

      <span aria-hidden="true" className="w-px h-3.5 bg-[#3B4B64]" />

      <div
        className="flex items-center gap-1.5 whitespace-nowrap cursor-default"
        data-cad-tooltip="إجمالي عدد القطع المحددة"
        data-cad-tooltip-pos="top"
      >
        <span className="font-sans text-[#CBD5E1] font-semibold">القطع</span>
        <span className="text-[#FFFFFF] font-extrabold">{partsCount}</span>
      </div>

      <span aria-hidden="true" className="w-px h-3.5 bg-[#3B4B64]" />

      <div
        className="flex items-center gap-1 whitespace-nowrap cursor-default"
        data-cad-tooltip={
          sumWidthMm
            ? `العرض الكلي للإطار المحيط: ${totalWidthMm} مم (مجموع عروض القطع: ${sumWidthMm} مم)`
            : `العرض الكلي للتحديد: ${totalWidthMm} مم`
        }
        data-cad-tooltip-accent="copper"
        data-cad-tooltip-pos="top"
      >
        <span className="text-[#CBD5E1] font-bold">W</span>
        <span className="text-[#F8B488] font-extrabold">{totalWidthMm}</span>
        <span className="text-[#CBD5E1] text-[9.5px]">mm</span>
      </div>

      <span aria-hidden="true" className="text-[#64748B] font-bold">×</span>

      <div
        className="flex items-center gap-1 whitespace-nowrap cursor-default"
        data-cad-tooltip={
          sumHeightMm
            ? `الارتفاع الكلي للإطار المحيط: ${totalHeightMm} مم (مجموع ارتفاعات القطع: ${sumHeightMm} مم)`
            : `الارتفاع الكلي للتحديد: ${totalHeightMm} مم`
        }
        data-cad-tooltip-accent="copper"
        data-cad-tooltip-pos="top"
      >
        <span className="text-[#CBD5E1] font-bold">H</span>
        <span className="text-[#F8B488] font-extrabold">{totalHeightMm}</span>
        <span className="text-[#CBD5E1] text-[9.5px]">mm</span>
      </div>

      {onClearSelection && (
        <>
          <span aria-hidden="true" className="w-px h-3.5 bg-[#3B4B64]" />
          <button
            type="button"
            onClick={onClearSelection}
            data-cad-tooltip="إلغاء تحديد المتعدد"
            data-cad-shortcut="Esc"
            data-cad-tooltip-accent="danger"
            data-cad-tooltip-pos="top"
            aria-label="إلغاء تحديد المتعدد (Esc)"
            className="px-2 py-0.5 rounded bg-[#141B26] hover:bg-rose-950 text-[#F1F5F9] hover:text-rose-100 border border-[#475569] hover:border-rose-400 font-sans text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            إلغاء التحديد
          </button>
        </>
      )}
    </div>
  );
};
