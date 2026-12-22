import React, { useState } from 'react';
import {
  GeometricIntersectionEvent,
  ShapeAlgebraicInvariants,
  WorkspaceGeometricCognitionReport,
} from '../engines/AxisLab_GeometryCognitionEngine';

interface GeometryCognitionCanvasOverlayProps {
  report: WorkspaceGeometricCognitionReport | null;
  zoom: number;
  sheetWidthPx: number;
  sheetHeightPx: number;
  selectedItemId: string | null;
  highlightedEventId: string | null;
  showPrincipalAxes: boolean;
  showBoxMatingGraph: boolean;
  showConvexHulls: boolean;
}

export const GeometryCognitionCanvasOverlay: React.FC<GeometryCognitionCanvasOverlayProps> = ({
  report,
  zoom,
  sheetWidthPx,
  sheetHeightPx,
  selectedItemId,
  highlightedEventId,
  showPrincipalAxes,
  showBoxMatingGraph,
  showConvexHulls,
}) => {
  if (!report || report.shapes.length === 0) return null;

  const invZoom = 1 / Math.max(0.15, zoom);
  const svgSpanW = Math.max(sheetWidthPx + 900, 2600);
  const svgSpanH = Math.max(sheetHeightPx + 900, 2600);

  return (
    <svg
      style={{
        width: `${svgSpanW}px`,
        height: `${svgSpanH}px`,
      }}
      viewBox={`${-svgSpanW / 2} ${-svgSpanH / 2} ${svgSpanW} ${svgSpanH}`}
      className="absolute pointer-events-none z-30 overflow-visible"
    >
      <defs>
        <marker
          id="mtv-arrow-head"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#FB7185" />
        </marker>
        <filter id="active-box-face-shadow" x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx="0" dy="4" stdDeviation="5.5" floodColor="#000000" floodOpacity="0.68" />
          <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#38BDF8" floodOpacity="0.24" />
        </filter>
        <filter id="box-face-subtle-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="3.5" floodColor="#000000" floodOpacity="0.52" />
        </filter>
        <filter id="cognition-badge-shadow" x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#000000" floodOpacity="0.68" />
        </filter>
      </defs>

      {/* 1. Convex Hulls & Principal Inertia Axes per Shape */}
      {report.shapes.map((shape) => {
        const isSelected = selectedItemId === shape.itemId;
        const hullPts = shape.convexHullPx.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        const rad = (shape.principalAngleDeg * Math.PI) / 180;
        const axisLenPx = 34 * invZoom;
        const ax1 = shape.centroidWorldPx.x - Math.cos(rad) * axisLenPx;
        const ay1 = shape.centroidWorldPx.y - Math.sin(rad) * axisLenPx;
        const ax2 = shape.centroidWorldPx.x + Math.cos(rad) * axisLenPx;
        const ay2 = shape.centroidWorldPx.y + Math.sin(rad) * axisLenPx;

        return (
          <g key={`shape_cog_${shape.itemId}`}>
            {showConvexHulls && shape.convexHullPx.length >= 3 && (
              <polygon
                points={hullPts}
                fill={
                  isSelected && shape.isBoxComponent
                    ? 'rgba(56, 189, 248, 0.14)'
                    : isSelected
                    ? 'rgba(52, 211, 153, 0.11)'
                    : shape.isBoxComponent
                    ? 'rgba(56, 189, 248, 0.075)'
                    : 'rgba(218, 139, 92, 0.06)'
                }
                stroke={
                  isSelected
                    ? '#7DD3FC'
                    : shape.isBoxComponent
                    ? 'rgba(56, 189, 248, 0.68)'
                    : 'rgba(163, 174, 191, 0.52)'
                }
                strokeWidth={(isSelected ? 1.85 : shape.isBoxComponent ? 1.35 : 1.15) * invZoom}
                strokeDasharray={isSelected ? undefined : `${4 * invZoom} ${3 * invZoom}`}
                filter={
                  isSelected
                    ? 'url(#active-box-face-shadow)'
                    : shape.isBoxComponent
                    ? 'url(#box-face-subtle-shadow)'
                    : undefined
                }
              />
            )}

            {showPrincipalAxes && (
              <g>
                {/* Principal Axis of Inertia Line */}
                <line
                  x1={ax1}
                  y1={ay1}
                  x2={ax2}
                  y2={ay2}
                  stroke={isSelected ? '#7DD3FC' : '#38BDF8'}
                  strokeWidth={(isSelected ? 1.65 : 1.35) * invZoom}
                  strokeDasharray={`${3 * invZoom} ${2 * invZoom}`}
                />
                {/* Centroid Marker */}
                <circle
                  cx={shape.centroidWorldPx.x}
                  cy={shape.centroidWorldPx.y}
                  r={(isSelected ? 4.2 : 3.5) * invZoom}
                  fill="#0B0E14"
                  stroke={isSelected ? '#7DD3FC' : '#38BDF8'}
                  strokeWidth={1.6 * invZoom}
                />
                {/* Mathematical Invariant Tag at Centroid */}
                <g
                  transform={`translate(${shape.centroidWorldPx.x}, ${
                    shape.centroidWorldPx.y - 10 * invZoom
                  }) scale(${invZoom})`}
                  filter="url(#cognition-badge-shadow)"
                >
                  <rect
                    x={-56}
                    y={-16}
                    width={112}
                    height={16}
                    rx={3.5}
                    fill={isSelected ? 'rgba(12, 22, 36, 0.96)' : 'rgba(13, 17, 23, 0.94)'}
                    stroke={
                      isSelected
                        ? '#7DD3FC'
                        : shape.isBoxComponent
                        ? '#38BDF8'
                        : '#DA8B5C'
                    }
                    strokeWidth={isSelected ? 1.25 : 0.95}
                  />
                  <text
                    x={0}
                    y={-5}
                    textAnchor="middle"
                    fill="#F8FAFC"
                    fontSize={8.5}
                    fontFamily="monospace"
                    fontWeight="bold"
                  >
                    {shape.isBoxComponent
                      ? `BOX t=${shape.detectedMaterialThicknessMm}mm • σ=${shape.solidityRatio}`
                      : `Q=${shape.isoperimetricQuotient} • σ=${shape.solidityRatio}`}
                  </text>
                </g>
              </g>
            )}
          </g>
        );
      })}

      {/* 2. 3D Box Topology Mating Graph Connectors */}
      {showBoxMatingGraph &&
        report.boxTopology.matingPairs.map((pair, idx) => {
          const midX = 0.5 * (pair.connectorLinePx.from.x + pair.connectorLinePx.to.x);
          const midY = 0.5 * (pair.connectorLinePx.from.y + pair.connectorLinePx.to.y);
          const isPairActive =
            selectedItemId === pair.panelAId || selectedItemId === pair.panelBId;
          return (
            <g key={`mating_pair_${idx}`}>
              <line
                x1={pair.connectorLinePx.from.x}
                y1={pair.connectorLinePx.from.y}
                x2={pair.connectorLinePx.to.x}
                y2={pair.connectorLinePx.to.y}
                stroke={pair.isComplementaryPolarity ? '#38BDF8' : '#FBBF24'}
                strokeWidth={(isPairActive ? 2.1 : 1.55) * invZoom}
                strokeDasharray={`${5 * invZoom} ${3 * invZoom}`}
                opacity={isPairActive ? 1 : 0.88}
              />
              <g
                transform={`translate(${midX}, ${midY}) scale(${invZoom})`}
                filter="url(#cognition-badge-shadow)"
              >
                <rect
                  x={-46}
                  y={-8.5}
                  width={92}
                  height={17}
                  rx={4}
                  fill="rgba(10, 18, 30, 0.96)"
                  stroke={pair.isComplementaryPolarity ? '#7DD3FC' : '#FBBF24'}
                  strokeWidth={isPairActive ? 1.35 : 1}
                />
                <text
                  x={0}
                  y={3}
                  textAnchor="middle"
                  fill={pair.isComplementaryPolarity ? '#BAE6FD' : '#FDE68A'}
                  fontSize={8.5}
                  fontFamily="monospace"
                  fontWeight="bold"
                >
                  {`⇄ ${pair.spanLengthMm}mm (${pair.tabMatchScorePercent}%)`}
                </text>
              </g>
            </g>
          );
        })}

      {/* 3. Parametric Intersections, Overlap Regions, Shared Kerf Lines & SAT-MTV Vectors */}
      {report.intersections.map((ev) => {
        const isHighlighted = highlightedEventId === ev.id;
        const isCritical = ev.severity === 'CRITICAL';
        const isOptimalShared = ev.severity === 'OPTIMAL_SHARED';
        const strokeColor = isCritical
          ? '#F43F5E'
          : isOptimalShared
          ? '#10B981'
          : '#F59E0B';

        const overlapPts = ev.overlapPolygonPx
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' ');

        return (
          <g key={ev.id}>
            {/* Solid Overlap Polygon Shading */}
            {ev.overlapPolygonPx.length >= 3 && (
              <polygon
                points={overlapPts}
                fill="rgba(244, 63, 94, 0.28)"
                stroke="#F43F5E"
                strokeWidth={(isHighlighted ? 2.4 : 1.5) * invZoom}
              />
            )}

            {/* Highlighted Intersecting or Collinear Shared Segments */}
            {ev.highlightSegmentPathDPx && (
              <path
                d={ev.highlightSegmentPathDPx}
                fill="none"
                stroke={strokeColor}
                strokeWidth={(isHighlighted ? 3.2 : 2.2) * invZoom}
                strokeLinecap="round"
              />
            )}

            {/* Intersection Node Point */}
            <circle
              cx={ev.pointPx.x}
              cy={ev.pointPx.y}
              r={(isHighlighted ? 7.5 : 5) * invZoom}
              fill={strokeColor}
              fillOpacity={0.28}
              stroke={strokeColor}
              strokeWidth={(isHighlighted ? 2.2 : 1.6) * invZoom}
            />
            <circle
              cx={ev.pointPx.x}
              cy={ev.pointPx.y}
              r={2.2 * invZoom}
              fill="#FFFFFF"
            />

            {/* Coordinate & Angle Badge on Intersection */}
            <g
              transform={`translate(${ev.pointPx.x}, ${
                ev.pointPx.y + 15 * invZoom
              }) scale(${invZoom})`}
              filter="url(#cognition-badge-shadow)"
            >
              <rect
                x={-60}
                y={-8.5}
                width={120}
                height={17}
                rx={4}
                fill="rgba(10, 13, 19, 0.96)"
                stroke={strokeColor}
                strokeWidth={isHighlighted ? 1.6 : 1.1}
              />
              <text
                x={0}
                y={3}
                textAnchor="middle"
                fill={strokeColor}
                fontSize={8.5}
                fontFamily="monospace"
                fontWeight="bold"
              >
                {ev.classification === 'PROPER_CROSSING'
                  ? `⨯ (${ev.pointMm.x},${ev.pointMm.y}) ∠${ev.crossingAngleDeg}°`
                  : ev.classification === 'SHARED_COLLINEAR_KERF'
                  ? `∥ Kerf مشترك ${ev.sharedCollinearLengthMm}mm`
                  : ev.classification === 'SELF_INTERSECTION_LOOP'
                  ? `∞ عقدة ذاتية ∠${ev.crossingAngleDeg}°`
                  : `Δ=${ev.clearanceMm}mm`}
              </text>
            </g>
          </g>
        );
      })}

      {/* 4. Largest Reusable Rectangular Offcut Zone (Emerald Dashed) */}
      {report.reusableOffcut && (
        <g>
          <rect
            x={report.reusableOffcut.xPx}
            y={report.reusableOffcut.yPx}
            width={report.reusableOffcut.widthPx}
            height={report.reusableOffcut.heightPx}
            rx={6 * invZoom}
            fill="rgba(16, 185, 129, 0.05)"
            stroke="#34D399"
            strokeWidth={1.35 * invZoom}
            strokeDasharray={`${8 * invZoom} ${5 * invZoom}`}
          />
          <g
            transform={`translate(${
              report.reusableOffcut.xPx + report.reusableOffcut.widthPx * 0.5
            }, ${
              report.reusableOffcut.yPx + Math.min(24 * invZoom, report.reusableOffcut.heightPx * 0.5)
            }) scale(${invZoom})`}
            filter="url(#cognition-badge-shadow)"
          >
            <rect
              x={-76}
              y={-10}
              width={152}
              height={18}
              rx={4}
              fill="rgba(10, 18, 16, 0.94)"
              stroke="#34D399"
              strokeWidth={1}
            />
            <text
              x={0}
              y={2.5}
              textAnchor="middle"
              fill="#6EE7B7"
              fontSize={8.5}
              fontFamily="monospace"
              fontWeight="bold"
            >
              {`فائض ${report.reusableOffcut.widthMm}×${report.reusableOffcut.heightMm}mm (${report.reusableOffcut.areaCm2}cm²)`}
            </text>
          </g>
        </g>
      )}

      {/* 5. Concave Corridor Void Pockets beside Toppers (Sky Dashed) */}
      {(report.voidPockets || []).map((pk) => (
        <g key={`cog_pocket_${pk.id}`}>
          <rect
            x={pk.centerPx.x - pk.widthPx * 0.5}
            y={pk.centerPx.y - pk.heightPx * 0.5}
            width={pk.widthPx}
            height={pk.heightPx}
            rx={4 * invZoom}
            fill="rgba(56, 189, 248, 0.06)"
            stroke="#38BDF8"
            strokeWidth={1.0 * invZoom}
            strokeDasharray={`${4 * invZoom} ${3 * invZoom}`}
          />
          <g
            transform={`translate(${pk.centerPx.x}, ${pk.centerPx.y}) scale(${invZoom})`}
          >
            <rect
              x={-36}
              y={-8}
              width={72}
              height={15}
              rx={3}
              fill="rgba(9, 14, 22, 0.88)"
              stroke="#38BDF8"
              strokeWidth={0.8}
            />
            <text
              x={0}
              y={2.5}
              textAnchor="middle"
              fill="#7DD3FC"
              fontSize={7.8}
              fontFamily="monospace"
              fontWeight="bold"
            >
              {pk.recommendedAngleDeg ? `جيب ${pk.recommendedAngleDeg}°` : `${pk.widthMm}×${pk.heightMm}`}
            </text>
          </g>
        </g>
      ))}
    </svg>
  );
};

interface GeometryCognitionHudPanelProps {
  visible: boolean;
  report: WorkspaceGeometricCognitionReport | null;
  selectedItemId: string | null;
  onSelectItemId: (id: string) => void;
  highlightedEventId: string | null;
  onHoverEventId: (id: string | null) => void;
  showPrincipalAxes: boolean;
  onTogglePrincipalAxes: () => void;
  showBoxMatingGraph: boolean;
  onToggleBoxMatingGraph: () => void;
  showConvexHulls: boolean;
  onToggleConvexHulls: () => void;
  onAutoResolveIntersections: () => void;
  onApplyAllCognitionSuggestions?: () => void;
  onApplyInterlockOpportunity?: (itemBId: string, rotationDeg: number) => void;
  onApplyPocketPlacement?: (candidateId: string, centerPx: { x: number; y: number }, angleDeg: number) => void;
  onApplyCutOrder?: (orderedIds: string[]) => void;
  onRunMultiSheetSplit?: () => void;
  onClose: () => void;
}

export const GeometryCognitionHudPanel: React.FC<GeometryCognitionHudPanelProps> = React.memo(({
  visible,
  report,
  selectedItemId,
  onSelectItemId,
  highlightedEventId,
  onHoverEventId,
  showPrincipalAxes,
  onTogglePrincipalAxes,
  showBoxMatingGraph,
  onToggleBoxMatingGraph,
  showConvexHulls,
  onToggleConvexHulls,
  onAutoResolveIntersections,
  onApplyAllCognitionSuggestions,
  onApplyInterlockOpportunity,
  onApplyPocketPlacement,
  onApplyCutOrder,
  onRunMultiSheetSplit,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<
    'intelligence' | 'intersections' | 'box_topology' | 'invariants'
  >('intelligence');

  if (!visible || !report) return null;

  const actionableConflictsCount = report.intersections.filter(
    (e) =>
      e.classification === 'PROPER_CROSSING' ||
      e.classification === 'CONTAINMENT_OVERLAP_SOLID' ||
      e.classification === 'KERF_THERMAL_PROXIMITY'
  ).length;

  return (
    <div
      dir="rtl"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="cad-elevated-overlay cad-glass-panel absolute top-7 left-7 z-40 w-[348px] max-w-[calc(100%-36px)] max-h-[calc(100%-82px)] flex flex-col rounded-xl border border-[#2C3A50] overflow-hidden text-[#F1F5F9]"
    >
      {/* Header */}
      <div className="px-3 py-2 bg-[#0C121B]/90 border-b border-[#212C3D] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-[#D98A54]/14 border border-[#D98A54]/40 flex items-center justify-center text-[#D98A54] shrink-0">
            <i className="fa-solid fa-cubes-stacked text-[11px]"></i>
          </div>
          <div className="min-w-0">
            <div className="text-[11.5px] font-bold flex items-center gap-1.5 whitespace-nowrap">
              <span className="truncate">الإدراك الرياضي والتقاطعات</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-mono tabular-nums font-bold shrink-0 ${
                  report.overallGeometricHealthPercent >= 90
                    ? 'bg-emerald-950/70 border border-emerald-500/40 text-emerald-300'
                    : report.overallGeometricHealthPercent >= 70
                    ? 'bg-amber-950/70 border border-amber-500/40 text-amber-300'
                    : 'bg-rose-950/70 border border-rose-500/40 text-rose-300'
                }`}
              >
                {report.overallGeometricHealthPercent}%
              </span>
            </div>
            <div className="text-[9.5px] text-[#8B9BB2] font-mono tabular-nums truncate">
              {report.totalAnalyzedParts} عنصر هندسي · {report.timestampMs} ms
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-md bg-[#162030] hover:bg-[#243044] text-[#8B9BB2] hover:text-white flex items-center justify-center text-[11px] cursor-pointer shrink-0 transition-colors"
          title="إغلاق لوحة الإدراك الهندسي"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>
      </div>

      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-4 gap-1 px-2.5 py-1.5 bg-[#070B12]/90 border-b border-[#212C3D] text-center font-mono tabular-nums shrink-0">
        <div className="py-1 px-1 rounded-md bg-[#111824]/90 border border-[#212C3D]">
          <div className="text-[8.5px] text-[#8B9BB2] font-sans whitespace-nowrap">تقاطعات</div>
          <div
            className={`text-[11px] font-bold whitespace-nowrap ${
              report.criticalCrossingsCount > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {report.criticalCrossingsCount}
          </div>
        </div>
        <div className="py-1 px-1 rounded-md bg-[#111824]/90 border border-[#212C3D]">
          <div className="text-[8.5px] text-[#8B9BB2] font-sans whitespace-nowrap">قص مشترك</div>
          <div className="text-[11px] font-bold text-emerald-400 whitespace-nowrap">
            {report.sharedCollinearKerfLengthMm}mm
          </div>
        </div>
        <div className="py-1 px-1 rounded-md bg-[#111824]/90 border border-[#212C3D]">
          <div className="text-[8.5px] text-[#8B9BB2] font-sans whitespace-nowrap">أوجه بوكس</div>
          <div className="text-[11px] font-bold text-sky-400 whitespace-nowrap">
            {report.boxTopology.detectedBoxPanelsCount + report.boxTopology.detectedDividersCount}
          </div>
        </div>
        <div className="py-1 px-1 rounded-md bg-[#111824]/90 border border-[#212C3D]">
          <div className="text-[8.5px] text-[#8B9BB2] font-sans whitespace-nowrap">التداخل</div>
          <div
            className={`text-[11px] font-bold whitespace-nowrap ${
              report.totalOverlapAreaMm2 > 0 ? 'text-rose-400' : 'text-[#F1F5F9]'
            }`}
          >
            {report.totalOverlapAreaMm2}mm²
          </div>
        </div>
      </div>

      {/* Canvas Overlay Visual Toggles */}
      <div className="px-2.5 py-1.5 bg-[#0C121B]/80 border-b border-[#212C3D] flex items-center justify-between gap-1 flex-wrap text-[9.5px] shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onTogglePrincipalAxes}
            className={`px-2 py-1 rounded border font-bold cursor-pointer transition-colors ${
              showPrincipalAxes
                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                : 'bg-[#0C121B] border-[#243044] text-[#8B9BB2]'
            }`}
            title="إظهار محاور العطالة الرئيسية (θ_p) ومركز الثقل (Centroid)"
          >
            محاور العطالة θ_p
          </button>
          <button
            type="button"
            onClick={onToggleBoxMatingGraph}
            className={`px-2 py-1 rounded border font-bold cursor-pointer transition-colors ${
              showBoxMatingGraph
                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                : 'bg-[#0C121B] border-[#243044] text-[#8B9BB2]'
            }`}
            title="إظهار شبكة تطابق حواف البوكس الثلاثي الأبعاد على اللوح"
          >
            شبكة تعشيق البوكس
          </button>
          <button
            type="button"
            onClick={onToggleConvexHulls}
            className={`px-2 py-1 rounded border font-bold cursor-pointer transition-colors ${
              showConvexHulls
                ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                : 'bg-[#0C121B] border-[#243044] text-[#8B9BB2]'
            }`}
            title="إظهار الغلاف المحدب الرياضي (Convex Hull)"
          >
            الغلاف المحدب σ
          </button>
        </div>

        {actionableConflictsCount > 0 && (
          <button
            type="button"
            onClick={onAutoResolveIntersections}
            className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1 cursor-pointer shadow-sm"
            title="فصل التقاطعات والتداخلات تلقائياً باستخدام مبرهنة المحور الفاصل (SAT Minimum Translation Vector)"
          >
            <i className="fa-solid fa-wand-magic-sparkles"></i>
            <span>فصل التقاطعات رياضياً ({actionableConflictsCount})</span>
          </button>
        )}
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-4 bg-[#070B12] border-b border-[#212C3D] text-[10px] font-bold shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('intelligence')}
          className={`py-2 border-b-2 transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
            activeTab === 'intelligence'
              ? 'border-emerald-400 text-emerald-300 bg-[#111824]'
              : 'border-transparent text-[#8B9BB2] hover:text-[#F1F5F9]'
          }`}
        >
          <i className="fa-solid fa-brain text-[9.5px]"></i>
          <span>الذكاء</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('intersections')}
          className={`py-2 border-b-2 transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
            activeTab === 'intersections'
              ? 'border-[#D98A54] text-[#D98A54] bg-[#111824]'
              : 'border-transparent text-[#8B9BB2] hover:text-[#F1F5F9]'
          }`}
        >
          <i className="fa-solid fa-vector-square text-[9.5px]"></i>
          <span>تقاطعات ({report.intersections.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('box_topology')}
          className={`py-2 border-b-2 transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
            activeTab === 'box_topology'
              ? 'border-[#38BDF8] text-[#38BDF8] bg-[#111824]'
              : 'border-transparent text-[#8B9BB2] hover:text-[#F1F5F9]'
          }`}
        >
          <i className="fa-solid fa-box-open text-[9.5px]"></i>
          <span>بوكس ({report.boxTopology.matingPairs.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('invariants')}
          className={`py-2 border-b-2 transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
            activeTab === 'invariants'
              ? 'border-amber-400 text-amber-300 bg-[#111824]'
              : 'border-transparent text-[#8B9BB2] hover:text-[#F1F5F9]'
          }`}
        >
          <i className="fa-solid fa-square-root-variable text-[9.5px]"></i>
          <span>أشكال ({report.shapes.length})</span>
        </button>
      </div>

      {/* Tab Body */}
      <div className="p-2.5 overflow-y-auto space-y-2 flex-1 min-h-0 custom-scrollbar">
        {/* TAB 0: EXPANDED COGNITION, VOIDS, INTERLOCKS & PRODUCTION FORECAST */}
        {activeTab === 'intelligence' && (() => {
          const pf = report.productionForecast;
          const mins = Math.floor(pf.estimatedJobSeconds / 60);
          const secs = pf.estimatedJobSeconds % 60;
          const formattedTime = `${mins}:${String(secs).padStart(2, '0')}`;
          return (
            <div className="space-y-2.5">
              {/* Smart Arabic Insights */}
              <div className="p-2.5 rounded-lg bg-[#111824] border border-[#243044] space-y-1.5">
                <div className="text-[11px] font-extrabold text-emerald-300 flex items-center gap-1.5">
                  <i className="fa-solid fa-wand-magic-sparkles"></i>
                  <span>ملخّص الإدراك الذكي للّوح</span>
                </div>
                <ul className="space-y-1 pr-4 list-disc text-[10.5px] text-[#F1F5F9] leading-relaxed">
                  {report.smartInsightsAr.map((line, i) => (
                    <li key={`insight_${i}`}>{line}</li>
                  ))}
                </ul>
              </div>

              {/* Laser Job Production Forecast */}
              <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums text-[10px]">
                <div className="p-2 rounded-lg bg-[#111824]/90 border border-[#212C3D]">
                  <div className="text-[#8B9BB2] font-sans text-[9px]">طول القص الكلي</div>
                  <div className="text-[#D98A54] font-bold text-xs whitespace-nowrap">
                    {(pf.totalCutLengthMm / 1000).toFixed(2)} م
                  </div>
                  <div className="text-[#8B9BB2] text-[8.5px] whitespace-nowrap">
                    انتقال فارغ: {(pf.estimatedTravelDistanceMm / 1000).toFixed(2)} م
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#111824]/90 border border-[#212C3D]">
                  <div className="text-[#8B9BB2] font-sans text-[9px]">الزمن التقديري للقص</div>
                  <div className="text-emerald-300 font-bold text-xs whitespace-nowrap">{formattedTime} د</div>
                  <div className="text-[#8B9BB2] text-[8.5px] whitespace-nowrap">
                    كفاءة الليزر: {pf.laserDutyEfficiencyPercent}%
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#111824]/90 border border-[#212C3D]">
                  <div className="text-[#8B9BB2] font-sans text-[9px]">أكبر فائض نظيف</div>
                  <div className="text-sky-300 font-bold text-[11px] whitespace-nowrap">
                    {report.reusableOffcut
                      ? `${report.reusableOffcut.widthMm}×${report.reusableOffcut.heightMm} مم`
                      : 'غير متوفر'}
                  </div>
                  <div className="text-[#8B9BB2] text-[8.5px] truncate">
                    {report.reusableOffcut
                      ? `${report.reusableOffcut.areaCm2} cm² (${report.reusableOffcut.labelAr})`
                      : `فراغات مقعرة: ${pf.totalConcaveWasteCm2} cm²`}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#111824]/90 border border-[#212C3D]">
                  <div className="text-[#8B9BB2] font-sans text-[9px]">استغلال اللوح</div>
                  <div className="text-[#F1F5F9] font-bold text-xs whitespace-nowrap">
                    {pf.sheetUtilizationPercent}%
                  </div>
                  <div className="text-[#8B9BB2] text-[8.5px] whitespace-nowrap">
                    ثقوب أولاً: {pf.insideFirstReadyCount} قطعة
                  </div>
                </div>
              </div>

              {/* One-Click Cognition Quick Actions */}
              {(onApplyAllCognitionSuggestions || onRunMultiSheetSplit) && (
                <div className="flex items-center gap-1.5">
                  {onApplyAllCognitionSuggestions && (
                    <button
                      type="button"
                      onClick={onApplyAllCognitionSuggestions}
                      disabled={
                        report.interlockOpportunities.length === 0 &&
                        !report.voidPockets.some((pk) => Boolean(pk.recommendedCandidateId))
                      }
                      className="flex-1 px-2 py-1.5 rounded-lg bg-[#D98A54]/20 hover:bg-[#D98A54]/30 disabled:opacity-40 disabled:cursor-not-allowed border border-[#D98A54]/60 text-[#F1F5F9] text-[10.5px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      title="تطبيق جميع اقتراحات التعشيق وإدراج القطع الصغيرة في الجيوب الفارغة (Alt+I)"
                    >
                      <i className="fa-solid fa-bolt text-[#D98A54]"></i>
                      <span>تطبيق الاقتراحات</span>
                      <kbd className="text-[8.5px] font-mono opacity-75 px-1 rounded bg-[#0A0F17]">Alt+I</kbd>
                    </button>
                  )}
                  {onRunMultiSheetSplit && (
                    <button
                      type="button"
                      onClick={onRunMultiSheetSplit}
                      className="px-2 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/50 text-emerald-200 text-[10.5px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
                      title="تقسيم تلقائي للقطع على عدة ألواح عند امتلاء اللوح (Alt+M)"
                    >
                      <i className="fa-solid fa-layer-group"></i>
                      <span>تقسيم ألواح</span>
                    </button>
                  )}
                </div>
              )}

              {/* Interlock Opportunities (0° <-> 180°) */}
              {report.interlockOpportunities.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-bold text-[#D98A54] px-0.5 flex items-center gap-1.5">
                    <i className="fa-solid fa-arrows-rotate"></i>
                    <span>فرص التعشيق رأساً لعقب (0° ↔ 180°)</span>
                  </div>
                  {report.interlockOpportunities.map((op) => (
                    <div
                      key={op.id}
                      onClick={() => onSelectItemId(op.itemBId)}
                      className="w-full text-right p-2 rounded-lg bg-[#111824] hover:bg-[#192334] border border-[#D98A54]/35 cursor-pointer space-y-1.5 transition-colors"
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold gap-1.5">
                        <span className="text-[#F1F5F9] truncate">
                          {op.itemAName} ⇄ {op.itemBName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#D98A54]/20 text-[#D98A54] font-mono shrink-0">
                          ~{op.estimatedGainPercent}% توفير
                        </span>
                      </div>
                      <div className="text-[10px] text-[#CBD5E1] leading-snug">
                        {op.descriptionAr}
                      </div>
                      {onApplyInterlockOpportunity && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onApplyInterlockOpportunity(op.itemBId, op.suggestedRotationDeg);
                          }}
                          className="w-full py-1 rounded bg-[#D98A54]/15 hover:bg-[#D98A54]/30 border border-[#D98A54]/50 text-[#F1F5F9] text-[10px] font-bold cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-rotate ml-1 text-[#D98A54]"></i>
                          تطبيق تدوير {op.suggestedRotationDeg}° الآن
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Concave Void Pockets */}
              {report.voidPockets.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-bold text-sky-300 px-0.5 flex items-center gap-1.5">
                    <i className="fa-solid fa-vector-square"></i>
                    <span>الفراغات والجيوب المقعرة المكتشفة ({report.voidPockets.length})</span>
                  </div>
                  {report.voidPockets.map((pk) => (
                    <div
                      key={pk.id}
                      onClick={() => onSelectItemId(pk.hostItemId)}
                      className="w-full text-right p-2 rounded-lg bg-[#111824] hover:bg-[#192334] border border-sky-500/30 cursor-pointer space-y-1.5 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10.5px] font-bold text-[#F1F5F9] truncate">
                            {pk.labelAr}
                          </div>
                          <div className="text-[9.5px] text-[#8B9BB2] font-mono">
                            {pk.recommendedCandidateName
                              ? `يناسبه: ${pk.recommendedCandidateName} (زاوية ${pk.recommendedAngleDeg}°)`
                              : `مقاس متاح: ${pk.widthMm}×${pk.heightMm} مم (${pk.areaCm2} cm²)`}
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[9px] font-mono shrink-0">
                          {pk.widthMm}×{pk.heightMm}
                        </span>
                      </div>
                      {onApplyPocketPlacement && pk.recommendedCandidateId && pk.recommendedAngleDeg !== null && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onApplyPocketPlacement(
                              pk.recommendedCandidateId!,
                              pk.centerPx,
                              pk.recommendedAngleDeg!
                            );
                          }}
                          className="w-full py-1 rounded bg-sky-500/15 hover:bg-sky-500/30 border border-sky-500/45 text-sky-100 text-[10px] font-bold cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-down-left-and-up-right-to-center ml-1 text-sky-300"></i>
                          إدراج «{pk.recommendedCandidateName}» داخل الجيب بزاوية {pk.recommendedAngleDeg}°
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Recommended Cut Order Strip */}
              {pf.recommendedCutOrderLabelsAr.length > 0 && (
                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10px] font-bold text-[#8B9BB2] flex items-center gap-1.5">
                      <i className="fa-solid fa-list-ol text-[#D98A54]"></i>
                      <span>ترتيب القص الذكي المقترح:</span>
                    </div>
                    {onApplyCutOrder && pf.recommendedCutOrderIds.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onApplyCutOrder(pf.recommendedCutOrderIds)}
                        className="px-2 py-0.5 rounded bg-[#162030] hover:bg-[#243044] border border-[#D98A54]/45 text-[#F1F5F9] text-[9.5px] font-bold cursor-pointer transition-colors"
                      >
                        تطبيق الترتيب
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-wrap text-[9.5px]">
                    {pf.recommendedCutOrderLabelsAr.map((lbl, idx) => (
                      <span
                        key={`cutord_${idx}`}
                        className="px-1.5 py-0.5 rounded bg-[#0A0F17] border border-[#243044] text-[#F1F5F9]"
                      >
                        <b className="text-[#D98A54] font-mono ml-1">{idx + 1}.</b>
                        {lbl}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB 1: INTERSECTION CALCULUS */}
        {activeTab === 'intersections' && (
          <>
            {report.intersections.length === 0 ? (
              <div className="p-4 rounded-lg bg-[#111824] border border-emerald-500/30 text-center space-y-1">
                <div className="text-emerald-400 text-sm font-bold">
                  <i className="fa-solid fa-circle-check ml-1.5"></i>
                  لا توجد تقاطعات قطعية أو تداخلات حرجة بين المسارات
                </div>
                <div className="text-[11px] text-[#8B9BB2]">
                  تم التحقق رياضياً من جميع الأضلاع بالمحدد الشعاعي D = (A₂-A₁) × (B₂-B₁) وفحص الاحتواء الطوبولوجي.
                </div>
              </div>
            ) : (
              report.intersections.map((ev: GeometricIntersectionEvent) => {
                const isCrit = ev.severity === 'CRITICAL';
                const isOpt = ev.severity === 'OPTIMAL_SHARED';
                return (
                  <div
                    key={ev.id}
                    onMouseEnter={() => onHoverEventId(ev.id)}
                    onMouseLeave={() => onHoverEventId(null)}
                    onClick={() => onSelectItemId(ev.itemAId)}
                    className={`p-2.5 rounded-lg border transition-all cursor-pointer space-y-1.5 ${
                      highlightedEventId === ev.id
                        ? 'bg-[#192334] border-[#D98A54]'
                        : isCrit
                        ? 'bg-rose-950/25 border-rose-500/40 hover:border-rose-400'
                        : isOpt
                        ? 'bg-emerald-950/20 border-emerald-500/40 hover:border-emerald-400'
                        : 'bg-amber-950/20 border-amber-500/40 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[11px] font-extrabold ${
                          isCrit
                            ? 'text-rose-300'
                            : isOpt
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {ev.classificationLabelAr}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#0A0F17] border border-[#243044] text-[9px] font-mono text-[#8B9BB2]">
                        ({ev.pointMm.x}, {ev.pointMm.y}) مم
                      </span>
                    </div>

                    <div className="text-[10px] text-[#F1F5F9] flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-[#0A0F17] font-bold">
                        {ev.itemAName}
                      </span>
                      <i className="fa-solid fa-arrows-left-right text-[#8B9BB2] text-[9px]"></i>
                      <span className="px-1.5 py-0.5 rounded bg-[#0A0F17] font-bold">
                        {ev.itemBName}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono text-[#8B9BB2] pt-1 border-t border-[#243044]/60">
                      <span>
                        زاوية التقاطع: <b className="text-[#F1F5F9]">{ev.crossingAngleDeg}°</b>
                      </span>
                      {ev.overlapAreaMm2 > 0 && (
                        <span>
                          مساحة التداخل: <b className="text-rose-300">{ev.overlapAreaMm2} مم²</b>
                        </span>
                      )}
                      {ev.sharedCollinearLengthMm > 0 && (
                        <span>
                          طول مشترك: <b className="text-emerald-300">{ev.sharedCollinearLengthMm} مم</b>
                        </span>
                      )}
                      {(Math.abs(ev.mtvVectorMm.x) > 0 || Math.abs(ev.mtvVectorMm.y) > 0) && (
                        <span>
                          متجه الفصل MTV:{' '}
                          <b className="text-sky-300">
                            ({ev.mtvVectorMm.x}, {ev.mtvVectorMm.y}) مم
                          </b>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </>
        )}

        {/* TAB 2: 3D BOX TOPOLOGY & FINGER-JOINT MATRIX */}
        {activeTab === 'box_topology' && (
          <div className="space-y-2.5">
            <div className="p-2.5 rounded-lg bg-[#111824] border border-[#243044] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-sky-300">
                  الاستنتاج الطوبولوجي ثلاثي الأبعاد للبوكس
                </span>
                <span className="px-1.5 py-0.5 rounded bg-sky-950/70 border border-sky-500/40 text-sky-300 text-[10px] font-mono font-bold">
                  اكتمال الإغلاق {report.boxTopology.closureCompletenessPercent}%
                </span>
              </div>
              <p className="text-[11px] text-[#F1F5F9] leading-relaxed">
                {report.boxTopology.topologySummaryAr}
              </p>

              {report.boxTopology.estimated3DBoxDimensionsMm && (
                <div className="grid grid-cols-3 gap-1.5 pt-1 font-mono text-[10px] text-center">
                  <div className="p-1.5 rounded bg-[#0A0F17] border border-[#243044]">
                    <div className="text-[#8B9BB2] font-sans text-[9px]">أبعاد الصندوق 3D</div>
                    <div className="text-[#F1F5F9] font-bold">
                      {report.boxTopology.estimated3DBoxDimensionsMm.widthMm}×
                      {report.boxTopology.estimated3DBoxDimensionsMm.depthMm}×
                      {report.boxTopology.estimated3DBoxDimensionsMm.heightMm}
                    </div>
                  </div>
                  <div className="p-1.5 rounded bg-[#0A0F17] border border-[#243044]">
                    <div className="text-[#8B9BB2] font-sans text-[9px]">سماكة المادة t</div>
                    <div className="text-sky-300 font-bold">
                      {report.boxTopology.consensusThicknessMm} مم
                    </div>
                  </div>
                  <div className="p-1.5 rounded bg-[#0A0F17] border border-[#243044]">
                    <div className="text-[#8B9BB2] font-sans text-[9px]">خطوة المسننات p</div>
                    <div className="text-[#D98A54] font-bold">
                      {report.boxTopology.consensusFingerPitchMm} مم
                    </div>
                  </div>
                </div>
              )}
            </div>

            {report.boxTopology.matingPairs.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-[#8B9BB2] px-1">
                  مصفوفة تطابق الحواف المسننة (Male Tab ⇄ Female Slot):
                </div>
                {report.boxTopology.matingPairs.map((pair, idx) => (
                  <div
                    key={`pair_row_${idx}`}
                    onClick={() => onSelectItemId(pair.panelAId)}
                    className="p-2 rounded-lg bg-[#111824] hover:bg-[#162030] border border-[#243044] cursor-pointer space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[#F1F5F9]">
                        {pair.panelAName} ({pair.edgeADirection}) ⇄ {pair.panelBName} (
                        {pair.edgeBDirection})
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                          pair.isComplementaryPolarity
                            ? 'bg-sky-950/80 text-sky-300 border border-sky-500/40'
                            : 'bg-amber-950/80 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        تطابق {pair.tabMatchScorePercent}%
                      </span>
                    </div>
                    <div className="text-[10px] text-[#8B9BB2] font-mono">
                      {pair.statusLabelAr}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ALGEBRAIC & DIFFERENTIAL SHAPE INVARIANTS */}
        {activeTab === 'invariants' && (
          <div className="space-y-2">
            {report.shapes.map((shape: ShapeAlgebraicInvariants) => {
              const isSelected = selectedItemId === shape.itemId;
              return (
                <div
                  key={`inv_${shape.itemId}`}
                  onClick={() => onSelectItemId(shape.itemId)}
                  className={`p-2.5 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                    isSelected
                      ? 'bg-[#192334] border-[#D98A54]'
                      : 'bg-[#111824] hover:bg-[#192334] border-[#212C3D]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#F1F5F9] truncate">
                      {shape.itemName}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                        shape.isBoxComponent
                          ? 'bg-sky-950/80 border border-sky-500/40 text-sky-300'
                          : 'bg-[#0A0F17] border border-[#243044] text-[#D98A54]'
                      }`}
                    >
                      {shape.isBoxComponent ? shape.boxRoleLabelAr : shape.archetypeLabelAr}
                    </span>
                  </div>

                  <div className="px-2 py-1 rounded bg-[#0A0F17] border border-[#243044] font-mono text-[10px] text-emerald-300">
                    {shape.mathematicalFormulaSummary}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono text-[#8B9BB2]">
                    <div>
                      المساحة: <b className="text-[#F1F5F9]">{shape.areaMm2} مم²</b>
                    </div>
                    <div>
                      المحيط: <b className="text-[#F1F5F9]">{shape.perimeterMm} مم</b>
                    </div>
                    <div>
                      التعامد: <b className="text-[#F1F5F9]">{shape.orthogonalRatioPercent}%</b>
                    </div>
                    <div>
                      رؤوس مقعرة:{' '}
                      <b className="text-[#D98A54]">{shape.reflexConcaveVertexCount}</b>
                    </div>
                    <div>
                      فجوات داخلية: <b className="text-sky-300">{shape.innerHoleCount}</b>
                    </div>
                    <div>
                      اللامركزية ε: <b className="text-[#F1F5F9]">{shape.eccentricity}</b>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
