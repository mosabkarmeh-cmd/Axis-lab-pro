import React from 'react';
import type { CanvasGuideLine } from '../../app/types';

export interface CanvasRulersProps {
  viewportSize: { width: number; height: number };
  pan: { x: number; y: number };
  zoom: number;
  pxPerMm: number;
  sheetWidthPx: number;
  sheetHeightPx: number;
  showSheetOverlay: boolean;
  showAxes: boolean;
  userGuides: CanvasGuideLine[];
  smartSnapEnabled: boolean;
  isAltSnapOverridden: boolean;
  cursorTickXRef: React.RefObject<SVGLineElement | null>;
  cursorTickYRef: React.RefObject<SVGLineElement | null>;
  cursorChipRef: React.RefObject<HTMLDivElement | null>;
  cursorChipXRef: React.RefObject<HTMLSpanElement | null>;
  cursorChipYRef: React.RefObject<HTMLSpanElement | null>;
  onAddGuideFromRuler: (axis: 'x' | 'y', e: React.MouseEvent) => void;
  onAddCenteredGuides: () => void;
  onClearUserGuides: () => void;
}

export const CanvasRulers = React.memo(function CanvasRulers({
  viewportSize,
  pan,
  zoom,
  pxPerMm,
  sheetWidthPx,
  sheetHeightPx,
  showSheetOverlay,
  showAxes,
  userGuides,
  smartSnapEnabled,
  isAltSnapOverridden,
  cursorTickXRef,
  cursorTickYRef,
  cursorChipRef,
  cursorChipXRef,
  cursorChipYRef,
  onAddGuideFromRuler,
  onAddCenteredGuides,
  onClearUserGuides,
}: CanvasRulersProps) {
  const rulerThickness = 26;
  const centerScreenX = viewportSize.width / 2 + pan.x;
  const centerScreenY = viewportSize.height / 2 + pan.y;
  const effectivePxPerMm = pxPerMm * zoom;
  const majorStepMm =
    effectivePxPerMm >= 3.2
      ? 20
      : effectivePxPerMm >= 1.5
      ? 50
      : effectivePxPerMm >= 0.7
      ? 100
      : 200;
  const mediumStepMm = majorStepMm / 2;
  const minorStepMm = majorStepMm / 10;

  const originScreenX = centerScreenX - (sheetWidthPx * zoom) / 2;
  const originScreenY = centerScreenY + (sheetHeightPx * zoom) / 2;
  const minMmX = Math.floor(((rulerThickness - originScreenX) / effectivePxPerMm) / minorStepMm) * minorStepMm;
  const maxMmX = Math.ceil(((viewportSize.width - originScreenX) / effectivePxPerMm) / minorStepMm) * minorStepMm;
  const minMmY = Math.floor(((originScreenY - viewportSize.height) / effectivePxPerMm) / minorStepMm) * minorStepMm;
  const maxMmY = Math.ceil(((originScreenY - rulerThickness) / effectivePxPerMm) / minorStepMm) * minorStepMm;

  const hTicks: { mm: number; screenX: number; isMajor: boolean; isMedium: boolean }[] = [];
  for (let mm = minMmX; mm <= maxMmX; mm += minorStepMm) {
    const roundedMm = Math.round(mm * 10) / 10;
    const screenX = originScreenX + roundedMm * effectivePxPerMm;
    if (screenX < rulerThickness || screenX > viewportSize.width) continue;
    const isMajor = Math.abs(roundedMm % majorStepMm) < 0.01;
    const isMedium = !isMajor && Math.abs(roundedMm % mediumStepMm) < 0.01;
    hTicks.push({ mm: roundedMm, screenX, isMajor, isMedium });
  }

  const vTicks: { mm: number; screenY: number; isMajor: boolean; isMedium: boolean }[] = [];
  for (let mm = minMmY; mm <= maxMmY; mm += minorStepMm) {
    const roundedMm = Math.round(mm * 10) / 10;
    const screenY = originScreenY - roundedMm * effectivePxPerMm;
    if (screenY < rulerThickness || screenY > viewportSize.height) continue;
    const isMajor = Math.abs(roundedMm % majorStepMm) < 0.01;
    const isMedium = !isMajor && Math.abs(roundedMm % mediumStepMm) < 0.01;
    vTicks.push({ mm: roundedMm, screenY, isMajor, isMedium });
  }

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (e.shiftKey) {
            onClearUserGuides();
          } else {
            onAddCenteredGuides();
          }
        }}
        title="نقطة الأصل (0,0) في الزاوية السفلى اليسار للوح | انقر لإضافة محاور المركز | Shift+Click لمسح الإرشادات"
        style={{ width: `${rulerThickness}px`, height: `${rulerThickness}px` }}
        className="absolute top-0 left-0 z-40 bg-[#0E1218] border-b border-r border-[#333D4F] flex items-center justify-center text-[9px] font-mono font-extrabold text-[#E59462] hover:bg-[#19202B] hover:text-[#F8FAFC] cursor-pointer"
      >
        mm
      </button>

      <div
        onMouseDown={(e) => {
          if (e.button === 0) onAddGuideFromRuler('x', e);
        }}
        title="انقر في أي موضع على المسطرة العلوية لإضافة خط إرشاد عمودي (X Guide) — اضغط Shift للتقريب كل 5 مم"
        style={{
          left: `${rulerThickness}px`,
          height: `${rulerThickness}px`,
          width: `calc(100% - ${rulerThickness}px)`,
        }}
        className="absolute top-0 z-30 bg-[#0E1218]/96 border-b border-[#333D4F] cursor-col-resize overflow-hidden"
      >
        <svg className="w-full h-full block pointer-events-none">
          {showSheetOverlay && (
            <rect
              x={centerScreenX - (sheetWidthPx * zoom) / 2 - rulerThickness}
              y={0}
              width={sheetWidthPx * zoom}
              height={rulerThickness}
              fill="rgba(224, 145, 98, 0.12)"
            />
          )}
          {hTicks.map((t, idx) => {
            const x = t.screenX - rulerThickness;
            const tickH = t.isMajor ? 11 : t.isMedium ? 7 : 4;
            return (
              <g key={idx}>
                <line
                  x1={x}
                  y1={rulerThickness - tickH}
                  x2={x}
                  y2={rulerThickness}
                  stroke={
                    t.mm === 0
                      ? '#E59462'
                      : t.isMajor
                      ? '#CBD5E1'
                      : t.isMedium
                      ? '#7B879B'
                      : '#3D4859'
                  }
                  strokeWidth={t.mm === 0 ? 1.6 : 1}
                />
                {t.isMajor && (
                  <text
                    x={x + 3}
                    y={10}
                    fill={t.mm === 0 ? '#F3A87A' : '#F1F5F9'}
                    fontSize="9"
                    fontFamily="monospace"
                    fontWeight={t.mm === 0 ? 'bold' : '600'}
                  >
                    {t.mm}
                  </text>
                )}
              </g>
            );
          })}
          {showAxes &&
            userGuides
              .filter((g) => g.axis === 'x')
              .map((g) => {
                const gx = centerScreenX + g.pos * zoom - rulerThickness;
                return (
                  <polygon
                    key={g.id}
                    points={`${gx - 4},${rulerThickness - 7} ${gx + 4},${rulerThickness - 7} ${gx},${rulerThickness}`}
                    fill="#E59462"
                  />
                );
              })}
          <line
            ref={cursorTickXRef}
            x1={0}
            y1={0}
            x2={0}
            y2={rulerThickness}
            stroke="#F3A87A"
            strokeWidth="1.6"
            style={{ opacity: 0 }}
          />
        </svg>
      </div>

      <div
        onMouseDown={(e) => {
          if (e.button === 0) onAddGuideFromRuler('y', e);
        }}
        title="انقر في أي موضع على المسطرة الجانبية لإضافة خط إرشاد أفقي (Y Guide) — اضغط Shift للتقريب كل 5 مم"
        style={{
          top: `${rulerThickness}px`,
          width: `${rulerThickness}px`,
          height: `calc(100% - ${rulerThickness}px)`,
        }}
        className="absolute left-0 z-30 bg-[#0E1218]/96 border-r border-[#333D4F] cursor-row-resize overflow-hidden"
      >
        <svg className="w-full h-full block pointer-events-none">
          {showSheetOverlay && (
            <rect
              x={0}
              y={centerScreenY - (sheetHeightPx * zoom) / 2 - rulerThickness}
              width={rulerThickness}
              height={sheetHeightPx * zoom}
              fill="rgba(224, 145, 98, 0.12)"
            />
          )}
          {vTicks.map((t, idx) => {
            const y = t.screenY - rulerThickness;
            const tickW = t.isMajor ? 11 : t.isMedium ? 7 : 4;
            return (
              <g key={idx}>
                <line
                  x1={rulerThickness - tickW}
                  y1={y}
                  x2={rulerThickness}
                  y2={y}
                  stroke={
                    t.mm === 0
                      ? '#E59462'
                      : t.isMajor
                      ? '#CBD5E1'
                      : t.isMedium
                      ? '#7B879B'
                      : '#3D4859'
                  }
                  strokeWidth={t.mm === 0 ? 1.6 : 1}
                />
                {t.isMajor && (
                  <text
                    x={9}
                    y={y - 3}
                    fill={t.mm === 0 ? '#F3A87A' : '#F1F5F9'}
                    fontSize="9"
                    fontFamily="monospace"
                    fontWeight={t.mm === 0 ? 'bold' : '600'}
                    transform={`rotate(-90, 9, ${y - 3})`}
                  >
                    {t.mm}
                  </text>
                )}
              </g>
            );
          })}
          {showAxes &&
            userGuides
              .filter((g) => g.axis === 'y')
              .map((g) => {
                const gy = centerScreenY + g.pos * zoom - rulerThickness;
                return (
                  <polygon
                    key={g.id}
                    points={`${rulerThickness - 7},${gy - 4} ${rulerThickness - 7},${gy + 4} ${rulerThickness},${gy}`}
                    fill="#E59462"
                  />
                );
              })}
          <line
            ref={cursorTickYRef}
            x1={0}
            y1={0}
            x2={rulerThickness}
            y2={0}
            stroke="#F3A87A"
            strokeWidth="1.6"
            style={{ opacity: 0 }}
          />
        </svg>
      </div>

      <div
        ref={cursorChipRef}
        dir="ltr"
        style={{ opacity: 0, transition: 'opacity 120ms ease-out' }}
        className="cad-elevated-overlay absolute top-8 right-3 z-30 pointer-events-none bg-[#05070B] border-[1.5px] border-[#94A3B8] px-2.5 py-1 rounded-md text-[10.5px] font-mono tabular-nums text-[#FFFFFF] flex items-center gap-2"
      >
        <span ref={cursorChipXRef} className="text-[#F8B488] font-extrabold">
          X: +0.0 mm
        </span>
        <span className="text-[#64748B]">|</span>
        <span ref={cursorChipYRef} className="text-[#FFFFFF] font-extrabold">
          Y: +0.0 mm
        </span>
        {smartSnapEnabled && isAltSnapOverridden && (
          <span className="px-1.5 py-0.5 rounded bg-[#F5A46E] text-[#05070B] text-[9px] font-extrabold">
            ALT: FREE
          </span>
        )}
      </div>
    </>
  );
});
