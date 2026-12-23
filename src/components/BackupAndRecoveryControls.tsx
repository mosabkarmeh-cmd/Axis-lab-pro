import React from 'react';
import type { CrashRecoverySnapshot } from '../engines/AxisLab_BackupRecovery';

interface CrashRecoveryBannerProps {
  snapshot: CrashRecoverySnapshot | null;
  onRestore: (snapshot: CrashRecoverySnapshot) => void;
  onDismiss: () => void;
}

export const CrashRecoveryBanner: React.FC<CrashRecoveryBannerProps> = ({
  snapshot,
  onRestore,
  onDismiss,
}) => {
  if (!snapshot) return null;
  const timeStr = new Date(snapshot.savedAt).toLocaleTimeString('ar', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className="fixed top-14 left-1/2 -translate-x-1/2 z-[90] max-w-xl w-[calc(100%-2rem)] rounded-xl bg-[#161B24]/95 border border-[#D98A54]/60 px-4 py-2.5 shadow-2xl backdrop-blur-md flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5 text-[11px] text-[#F1F5F9]">
        <i className="fa-solid fa-clock-rotate-left text-[#D98A54]" aria-hidden="true" />
        <span>
          تم العثور على جلسة غير مغلقة بأمان (<strong className="font-mono text-[#F3A87A]">{snapshot.itemCount}</strong> قطعة • الساعة {timeStr}).
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onDismiss}
          className="px-2.5 py-1 rounded-md bg-[#1F2937] hover:bg-[#2B374B] text-[11px] text-[#CBD5E1] cursor-pointer"
        >
          تجاهل
        </button>
        <button
          type="button"
          onClick={() => onRestore(snapshot)}
          className="px-3 py-1 rounded-md bg-[#D98A54] hover:bg-[#E39A67] text-[#070A0F] text-[11px] font-bold cursor-pointer"
        >
          استعادة الجلسة
        </button>
      </div>
    </div>
  );
};
