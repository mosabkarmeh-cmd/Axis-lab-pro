import React from 'react';
import { PreflightIssue, PreflightIssueKind, PreflightReport } from '../engines/AxisLab_PreflightEngine';

interface PreflightCheckPanelProps {
  report: PreflightReport;
  isOpen: boolean;
  onToggleOpen: () => void;
  minWallMm: number;
  onMinWallChange: (val: number) => void;
  focusedIssueId: string | null;
  onFocusIssue: (issue: PreflightIssue) => void;
  onAutoFix: () => void;
  onRecheck: () => void;
  showMarkers: boolean;
  onToggleShowMarkers: () => void;
  pendingExportLabel?: string | null;
  onProceedExport?: () => void;
  onCancelPendingExport?: () => void;
}

const KIND_META: Record<PreflightIssueKind, { label: string; icon: string }> = {
  OVERLAP: { label: 'تداخل قص', icon: 'fa-object-ungroup' },
  SELF_INTERSECTION: { label: 'تقاطع ذاتي', icon: 'fa-triangle-exclamation' },
  THIN_WALL: { label: 'جدار رفيع', icon: 'fa-ruler-horizontal' },
  TIGHT_CLEARANCE: { label: 'مسافة حرارية', icon: 'fa-fire' },
  OUT_OF_BOUNDS: { label: 'خارج اللوح', icon: 'fa-up-right-from-square' },
  TINY_DETAIL: { label: 'تفاصيل دقيقة', icon: 'fa-magnifying-glass-minus' },
};

export const PreflightStatusTrigger: React.FC<{
  report: PreflightReport;
  isOpen: boolean;
  onClick: () => void;
}> = React.memo(({ report, isOpen, onClick }) => {
  const tone =
    report.status === 'BLOCKED'
      ? 'border-rose-500/60 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
      : report.status === 'WARN'
      ? 'border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
      : 'border-emerald-500/50 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20';

  const dot =
    report.status === 'BLOCKED'
      ? 'bg-rose-400 animate-pulse'
      : report.status === 'WARN'
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  const label =
    report.status === 'BLOCKED'
      ? `أخطاء (${report.errorsCount})`
      : report.status === 'WARN'
      ? `تحذيرات (${report.warningsCount})`
      : 'جاهز للقص';

  return (
    <button
      type="button"
      onClick={onClick}
      title="فحص الجاهزية قبل القص بالليزر (تداخل / تقاطع ذاتي / جدران رفيعة)"
      className={`h-7 px-2.5 rounded-md border text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${tone} ${
        isOpen ? 'ring-1 ring-[#D98A54]' : ''
      }`}
    >
      <span className={`w-2 h-2 rounded-full ${dot}`} />
      <i className="fa-solid fa-shield-halved text-[10px]" />
      <span>{label}</span>
    </button>
  );
});

export const PreflightCheckDrawer: React.FC<PreflightCheckPanelProps> = React.memo(({
  report,
  isOpen,
  onToggleOpen,
  minWallMm,
  onMinWallChange,
  focusedIssueId,
  onFocusIssue,
  onAutoFix,
  onRecheck,
  showMarkers,
  onToggleShowMarkers,
  pendingExportLabel,
  onProceedExport,
  onCancelPendingExport,
}) => {
  if (!isOpen) return null;

  const canAutoFix = report.counts.overlaps > 0 || report.counts.outOfBounds > 0;
  const statusColor =
    report.status === 'BLOCKED'
      ? 'text-rose-300 border-rose-500/40 bg-rose-500/10'
      : report.status === 'WARN'
      ? 'text-amber-300 border-amber-500/40 bg-amber-500/10'
      : 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10';

  return (
    <div
      dir="rtl"
      className="fixed top-14 left-3 z-[85] w-[348px] max-w-[92vw] max-h-[78vh] flex flex-col rounded-xl border border-[#243044] bg-[#111824]/96 backdrop-blur-md shadow-2xl overflow-hidden text-[#F1F5F9]"
    >
      {/* Header */}
      <div className="px-3 py-2.5 bg-[#0A0F17] border-b border-[#243044] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <i className="fa-solid fa-shield-halved text-[#D98A54] text-sm" />
          <div className="min-w-0">
            <div className="text-[12px] font-bold truncate">فحص الجاهزية قبل القص</div>
            <div className="text-[10px] text-[#8B9BB2] font-mono">
              {report.checkedItems} قطعة • {report.durationMs}ms
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`px-2 py-0.5 rounded border text-[11px] font-mono font-bold ${statusColor}`}>
            {report.score}%
          </span>
          <button
            type="button"
            onClick={onToggleOpen}
            className="w-6 h-6 rounded hover:bg-[#1E2A3D] text-[#8B9BB2] hover:text-[#F1F5F9] flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-xs" />
          </button>
        </div>
      </div>

      {/* Pending export notice */}
      {pendingExportLabel && (
        <div className="px-3 py-2 bg-rose-500/15 border-b border-rose-500/40 text-[11px] space-y-1.5">
          <div className="font-bold text-rose-200 flex items-center gap-1.5">
            <i className="fa-solid fa-circle-exclamation" />
            <span>تم رصد أخطاء قبل تصدير {pendingExportLabel}</span>
          </div>
          <div className="flex items-center gap-1.5">
            {onProceedExport && (
              <button
                type="button"
                onClick={onProceedExport}
                className="flex-1 py-1 px-2 rounded bg-rose-600/80 hover:bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
              >
                تصدير على أي حال
              </button>
            )}
            {onCancelPendingExport && (
              <button
                type="button"
                onClick={onCancelPendingExport}
                className="py-1 px-2.5 rounded bg-[#1E2A3D] hover:bg-[#323741] text-[#F1F5F9] text-[10px] font-bold cursor-pointer"
              >
                مراجعة أولاً
              </button>
            )}
          </div>
        </div>
      )}

      {/* Compact Counts Grid */}
      <div className="grid grid-cols-3 gap-1.5 p-2.5 bg-[#121418] border-b border-[#243044] text-[10px]">
        {[
          { label: 'تداخل', val: report.counts.overlaps, err: report.counts.overlaps > 0 },
          { label: 'تقاطع ذاتي', val: report.counts.selfIntersections, err: report.counts.selfIntersections > 0 },
          { label: 'خارج اللوح', val: report.counts.outOfBounds, err: report.counts.outOfBounds > 0 },
          { label: 'جدران رفيعة', val: report.counts.thinWalls, warn: report.counts.thinWalls > 0 },
          { label: 'حراري ضيق', val: report.counts.tightClearances, warn: report.counts.tightClearances > 0 },
          { label: 'تفاصيل دقيقة', val: report.counts.tinyDetails, warn: report.counts.tinyDetails > 0 },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`px-2 py-1.5 rounded border flex items-center justify-between ${
              stat.err
                ? 'border-rose-500/45 bg-rose-500/12 text-rose-200'
                : stat.warn
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-[#1E2A3D] bg-[#1A1D22] text-[#8B9BB2]'
            }`}
          >
            <span>{stat.label}</span>
            <span className="font-mono font-bold text-[11px]">{stat.val}</span>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="px-3 py-2 border-b border-[#243044] flex items-center justify-between gap-2 text-[10px]">
        <div className="flex items-center gap-1.5 text-[#8B9BB2]">
          <span>أدنى جدار:</span>
          {[1.2, 1.8, 2.5, 3.0].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onMinWallChange(v)}
              className={`px-1.5 py-0.5 rounded font-mono border cursor-pointer ${
                Math.abs(minWallMm - v) < 0.05
                  ? 'bg-[#D98A54] text-[#0A0F17] border-[#D98A54] font-bold'
                  : 'bg-[#0A0F17] text-[#8B9BB2] border-[#243044] hover:text-[#F1F5F9]'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onToggleShowMarkers}
          className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
            showMarkers
              ? 'border-[#D98A54]/60 bg-[#D98A54]/15 text-[#D98A54]'
              : 'border-[#243044] bg-[#0A0F17] text-[#8B9BB2]'
          }`}
        >
          {showMarkers ? 'إخفاء العلامات' : 'إظهار العلامات'}
        </button>
      </div>

      {/* Issues List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 min-h-[90px]">
        {report.issues.length === 0 ? (
          <div className="py-6 text-center space-y-1.5">
            <div className="w-9 h-9 mx-auto rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <i className="fa-solid fa-check text-sm" />
            </div>
            <div className="text-[12px] font-bold text-emerald-300">اللوح جاهز تماماً للقص بالليزر</div>
            <div className="text-[10px] text-[#8B9BB2]">
              لا توجد تداخلات أو مسارات ملتفة أو جدران أرفع من {minWallMm} مم.
            </div>
          </div>
        ) : (
          report.issues.map((issue) => {
            const meta = KIND_META[issue.kind];
            const isFocused = focusedIssueId === issue.id;
            const isErr = issue.severity === 'ERROR';
            return (
              <button
                key={issue.id}
                type="button"
                onClick={() => onFocusIssue(issue)}
                className={`w-full text-right rounded-lg p-2 border transition-colors cursor-pointer space-y-1 ${
                  isFocused
                    ? isErr
                      ? 'border-rose-400 bg-rose-500/20'
                      : 'border-amber-400 bg-amber-500/20'
                    : isErr
                    ? 'border-rose-500/35 bg-[#1B171A] hover:bg-rose-500/12'
                    : 'border-amber-500/30 bg-[#1B1A16] hover:bg-amber-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <i
                      className={`fa-solid ${meta.icon} text-[10px] ${
                        isErr ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    />
                    <span className="text-[11px] font-bold truncate">{issue.titleAr}</span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                      isErr ? 'bg-rose-500/25 text-rose-200' : 'bg-amber-500/20 text-amber-200'
                    }`}
                  >
                    {meta.label}
                  </span>
                </div>
                <div className="text-[10px] text-[#CBD5E1] leading-snug">{issue.detailAr}</div>
                <div className="text-[9.5px] text-[#D98A54] flex items-center justify-between">
                  <span>{issue.fixHintAr}</span>
                  <span className="font-mono text-[#8B9BB2]">تحديد ↗</span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Footer actions */}
      <div className="p-2.5 bg-[#0A0F17] border-t border-[#243044] flex items-center gap-2">
        {canAutoFix && (
          <button
            type="button"
            onClick={onAutoFix}
            className="flex-1 py-1.5 px-2.5 rounded-md bg-[#D98A54] hover:bg-[#D58A63] text-[#0A0F17] text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <i className="fa-solid fa-wand-magic-sparkles text-[10px]" />
            <span>إصلاح التداخل والحدود</span>
          </button>
        )}
        <button
          type="button"
          onClick={onRecheck}
          className={`${canAutoFix ? '' : 'flex-1'} py-1.5 px-3 rounded-md bg-[#162030] hover:bg-[#1E2A3D] border border-[#243044] text-[#F1F5F9] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer`}
        >
          <i className="fa-solid fa-rotate text-[10px]" />
          <span>إعادة الفحص</span>
        </button>
      </div>
    </div>
  );
});

export const PreflightCanvasOverlay: React.FC<{
  report: PreflightReport;
  visible: boolean;
  focusedIssueId: string | null;
  zoom: number;
  sheetWidthPx: number;
  sheetHeightPx: number;
}> = React.memo(({ report, visible, focusedIssueId, zoom, sheetWidthPx, sheetHeightPx }) => {
  if (!visible || report.issues.length === 0) return null;
  const invZoom = 1 / Math.max(0.15, zoom);
  const spanW = Math.max(sheetWidthPx + 900, 2600);
  const spanH = Math.max(sheetHeightPx + 900, 2600);

  return (
    <svg
      style={{ width: `${spanW}px`, height: `${spanH}px` }}
      viewBox={`${-spanW / 2} ${-spanH / 2} ${spanW} ${spanH}`}
      className="absolute pointer-events-none z-40 overflow-visible"
    >
      {report.issues.map((issue, issueIdx) => {
        const isErr = issue.severity === 'ERROR';
        const isFocused = focusedIssueId === issue.id;
        const color = isErr ? '#FB7185' : '#FBBF24';
        const r = (isFocused ? issue.markerRadiusPx * 1.35 : issue.markerRadiusPx) * invZoom;
        return (
          <g key={`pfm_${issue.id}_${issueIdx}`} transform={`translate(${issue.pointPx.x}, ${issue.pointPx.y})`}>
            <circle
              r={r}
              fill={isErr ? 'rgba(251, 113, 133, 0.14)' : 'rgba(251, 191, 36, 0.12)'}
              stroke={color}
              strokeWidth={(isFocused ? 2.4 : 1.5) * invZoom}
              strokeDasharray={`${5 * invZoom} ${3 * invZoom}`}
            />
            <circle r={3.5 * invZoom} fill={color} />
            {isFocused && (
              <g transform={`translate(0, ${-(r + 12 * invZoom)}) scale(${invZoom})`}>
                <rect
                  x={-54}
                  y={-15}
                  width={108}
                  height={16}
                  rx={4}
                  fill="rgba(15, 16, 18, 0.94)"
                  stroke={color}
                  strokeWidth={1.1}
                />
                <text
                  x={0}
                  y={-4}
                  fill={color}
                  fontSize="9.5"
                  fontWeight="700"
                  textAnchor="middle"
                >
                  {KIND_META[issue.kind].label}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
});
