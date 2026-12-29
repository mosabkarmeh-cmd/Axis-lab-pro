import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  EvolutionaryGenerationConvergenceStat,
  NESTING_STRATEGY_OPTIONS,
  NestingMetrics,
  NestingStrategyId,
} from '../engines/AxisLab_NestingEngine';
import {
  LearnedManualEditRecord,
  ManualLayoutComparison,
  NfpVisualDebugItem,
  StrategyRecommendationResult,
} from '../engines/AxisLab_EvolutionaryNesting';

export interface AutoNestProgressBarProps {
  visible: boolean;
  progress: number;
  stageLabel: string;
  itemsCount: number;
  sheetWidthMm?: number;
  sheetHeightMm?: number;
  marginMm?: number;
  metrics?: NestingMetrics | null;
  selectedStrategy?: NestingStrategyId;
  onSelectStrategy?: (strategyId: NestingStrategyId) => void;
  showNfpPaths?: boolean;
  onToggleNfpPaths?: () => void;
  nfpDebugItems?: NfpVisualDebugItem[];
  strategyRecommendation?: StrategyRecommendationResult | null;
  liveConvergenceLog?: EvolutionaryGenerationConvergenceStat[];
  activeWorkers?: number;
  totalCpuCores?: number;
  compactFirstWeight?: number;
  onChangeCompactFirstWeight?: (weight: number) => void;
  onExportMemoryJson?: () => void;
  onStopNesting?: () => void;
  manualComparison?: ManualLayoutComparison | null;
  manualLessonsCount?: number;
  learnedManualPartsCount?: number;
  recentManualLessons?: LearnedManualEditRecord[];
  onLearnFromManualEdit?: (allowWithOverlap?: boolean) => void;
  onRevertToAutoNest?: () => void;
  onClearManualLessons?: () => void;
  onRunMultiSheetSplit?: () => void;
  multiSheetTotalSheets?: number;
  activeSheetIndex?: number;
  multiSheetSummaries?: Array<{
    sheetIndex: number;
    labelAr: string;
    itemCount: number;
    utilizationPercent: number;
  }>;
  onSwitchMultiSheet?: (sheetIndex: number) => void;
  onExportAllSheetsDxf?: () => void;
}

function useAnimatedNumber(target: number, durationMs = 520, decimals = 1): number {
  const [display, setDisplay] = useState<number>(target);
  const fromRef = useRef<number>(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const startVal = fromRef.current;
    const delta = target - startVal;
    if (!Number.isFinite(target) || Math.abs(delta) < 0.01) {
      fromRef.current = target;
      setDisplay(target);
      return;
    }

    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, Math.max(0, elapsed / durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + delta * eased;
      const factor = Math.pow(10, decimals);
      const rounded = Math.round(next * factor) / factor;
      setDisplay(rounded);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
        setDisplay(target);
      }
    };

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [target, durationMs, decimals]);

  return display;
}

function formatDurationCompact(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0.0s';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms >= 60000) {
    const mins = Math.floor(ms / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${(ms / 1000).toFixed(1)}s`;
}

function getStageIndex(progress: number): number {
  if (progress >= 88) return 3;
  if (progress >= 55) return 2;
  if (progress >= 18) return 1;
  return 0;
}

const STAGE_STEPS = ['تحضير', 'مسح خشن', 'تحسين NFP', 'تدقيق'];

const LiveSparkline: React.FC<{
  stats: EvolutionaryGenerationConvergenceStat[];
  color?: string;
}> = ({ stats, color = '#D98A54' }) => {
  if (stats.length < 2) return null;
  const w = 78;
  const h = 20;
  const pad = 2;
  const maxVals = stats.map((s) => s.maxFitnessScore);
  const avgVals = stats.map((s) => s.averageFitnessScore);
  const allVals = [...maxVals, ...avgVals];
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const span = Math.max(0.001, maxV - minV);
  const toPt = (v: number, i: number) => {
    const x = pad + (i / (stats.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - minV) / span) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };
  const maxPts = maxVals.map(toPt);
  const avgPts = avgVals.map(toPt);
  const areaPts = `${pad},${h - pad} ${maxPts.join(' ')} ${w - pad},${h - pad}`;
  const last = maxPts[maxPts.length - 1].split(',');
  const gradId = `autonest-spark-${color.replace('#', '')}`;

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="overflow-visible shrink-0"
      aria-label="منحنى تقارب الأجيال"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <line
        x1={pad}
        y1={h - pad}
        x2={w - pad}
        y2={h - pad}
        stroke="#243044"
        strokeWidth="0.75"
      />
      <polygon points={areaPts} fill={`url(#${gradId})`} />
      <polyline
        points={avgPts.join(' ')}
        fill="none"
        stroke="#38BDF8"
        strokeWidth="1"
        strokeDasharray="2 2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.75"
      />
      <polyline
        points={maxPts.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last[0]} cy={last[1]} r="2.3" fill={color} />
    </svg>
  );
};

export const AutoNestProgressBar: React.FC<AutoNestProgressBarProps> = React.memo(({
  visible,
  progress,
  stageLabel,
  itemsCount,
  sheetWidthMm = 1200,
  sheetHeightMm = 800,
  marginMm = 2.5,
  metrics = null,
  selectedStrategy,
  onSelectStrategy,
  showNfpPaths = false,
  onToggleNfpPaths,
  nfpDebugItems = [],
  liveConvergenceLog = [],
  activeWorkers = 0,
  totalCpuCores,
  compactFirstWeight = 2.4,
  onChangeCompactFirstWeight,
  onExportMemoryJson,
  onStopNesting,
  manualComparison = null,
  manualLessonsCount = 0,
  learnedManualPartsCount = 0,
  recentManualLessons = [],
  onLearnFromManualEdit,
  onRevertToAutoNest,
  onClearManualLessons,
  onRunMultiSheetSplit,
  multiSheetTotalSheets = 0,
  activeSheetIndex = 0,
  multiSheetSummaries = [],
  onSwitchMultiSheet,
  onExportAllSheetsDxf,
}) => {
  const [isDebugExpanded, setIsDebugExpanded] = useState<boolean>(false);
  const [isManualPanelOpen, setIsManualPanelOpen] = useState<boolean>(false);
  const [showConvergenceOverlay, setShowConvergenceOverlay] = useState<boolean>(false);
  const [isDismissed, setIsDismissed] = useState<boolean>(false);

  // Live elapsed timer & smooth completion pulse state
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [justCompleted, setJustCompleted] = useState<boolean>(false);
  const [completionRunKey, setCompletionRunKey] = useState<number>(0);
  const wasVisibleRef = useRef<boolean>(false);
  const startTimeRef = useRef<number | null>(null);
  const completeTimerRef = useRef<number | null>(null);

  const [isClosing, setIsClosing] = useState<boolean>(false);
  const [effDeltaFromPrev, setEffDeltaFromPrev] = useState<number | null>(null);
  const prevCompactEffRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const elapsedRafRef = useRef<number | null>(null);
  const lastElapsedTickRef = useRef<number>(0);

  const handleDismiss = () => {
    if (closeTimerRef.current !== null) return;
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setIsDismissed(true);
      setIsClosing(false);
      closeTimerRef.current = null;
    }, 190);
  };

  useEffect(() => {
    if (visible) {
      if (!wasVisibleRef.current) {
        const now0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        startTimeRef.current = now0;
        lastElapsedTickRef.current = now0;
        setElapsedMs(0);
        setJustCompleted(false);
        setEffDeltaFromPrev(null);
        if (metrics?.compactEfficiencyPercent) {
          prevCompactEffRef.current = Number(metrics.compactEfficiencyPercent.toFixed(1));
        }
        if (completeTimerRef.current !== null) {
          window.clearTimeout(completeTimerRef.current);
          completeTimerRef.current = null;
        }
      }
      const step = (now: number) => {
        if (startTimeRef.current !== null && now - lastElapsedTickRef.current >= 90) {
          lastElapsedTickRef.current = now;
          setElapsedMs(now - startTimeRef.current);
        }
        elapsedRafRef.current = requestAnimationFrame(step);
      };
      elapsedRafRef.current = requestAnimationFrame(step);
      wasVisibleRef.current = true;
      return () => {
        if (elapsedRafRef.current !== null) {
          cancelAnimationFrame(elapsedRafRef.current);
          elapsedRafRef.current = null;
        }
      };
    }

    if (wasVisibleRef.current && metrics) {
      const nextEff = Number((metrics.compactEfficiencyPercent ?? 0).toFixed(1));
      if (prevCompactEffRef.current !== null) {
        const diff = Math.round((nextEff - prevCompactEffRef.current) * 10) / 10;
        setEffDeltaFromPrev(Math.abs(diff) >= 0.1 ? diff : null);
      }
      prevCompactEffRef.current = nextEff;
      setJustCompleted(true);
      setCompletionRunKey((k) => k + 1);
      if (startTimeRef.current !== null) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        setElapsedMs(now - startTimeRef.current);
      }
      if (completeTimerRef.current !== null) window.clearTimeout(completeTimerRef.current);
      completeTimerRef.current = window.setTimeout(() => {
        setJustCompleted(false);
        completeTimerRef.current = null;
      }, 2800);
    }
    wasVisibleRef.current = false;
  }, [visible, metrics]);

  useEffect(() => {
    return () => {
      if (completeTimerRef.current !== null) window.clearTimeout(completeTimerRef.current);
      if (elapsedRafRef.current !== null) cancelAnimationFrame(elapsedRafRef.current);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (visible || metrics || showNfpPaths || manualComparison?.hasChanges) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsClosing(false);
      setIsDismissed(false);
    }
  }, [visible, metrics, showNfpPaths, manualComparison?.hasChanges]);

  useEffect(() => {
    if (!manualComparison?.hasChanges) {
      setIsManualPanelOpen(false);
    }
  }, [manualComparison?.hasChanges]);

  const compactEff = Number((metrics?.compactEfficiencyPercent ?? 0).toFixed(1));
  const utilPct = Number((metrics?.utilizationPercent ?? 0).toFixed(1));
  const scrapPct = Number((metrics?.scrapPercent ?? 0).toFixed(1));
  const usableOffcutCm2Raw = Math.round((metrics?.reusableOffcutAreaMm2 ?? 0) / 100);
  const partsAreaCm2Raw = Math.round((metrics?.partsAreaMm2 ?? 0) / 100);
  const contactPerimeterRaw = Math.round(metrics?.totalContactPerimeterMm ?? 0);

  const rawLiveConvergence =
    liveConvergenceLog.length > 0
      ? liveConvergenceLog
      : metrics?.generationConvergenceLog || [];
  const latestConvRaw =
    rawLiveConvergence.length > 0
      ? rawLiveConvergence[rawLiveConvergence.length - 1]
      : null;
  const firstConvRaw = rawLiveConvergence.length > 0 ? rawLiveConvergence[0] : null;
  const latestFitnessRaw = latestConvRaw?.maxFitnessScore ?? 0;
  const fitnessDelta =
    latestConvRaw && firstConvRaw && rawLiveConvergence.length >= 2
      ? latestConvRaw.maxFitnessScore - firstConvRaw.maxFitnessScore
      : 0;

  const animatedProgress = useAnimatedNumber(
    visible ? Math.max(0, Math.min(100, progress)) : 100,
    260,
    0
  );
  const animatedCompactEff = useAnimatedNumber(compactEff, 650, 1);
  const animatedUtilPct = useAnimatedNumber(utilPct, 620, 1);
  const animatedScrapPct = useAnimatedNumber(scrapPct, 620, 1);
  const animatedOffcutCm2 = useAnimatedNumber(usableOffcutCm2Raw, 680, 0);
  const animatedPartsAreaCm2 = useAnimatedNumber(partsAreaCm2Raw, 600, 0);
  const animatedContactMm = useAnimatedNumber(contactPerimeterRaw, 600, 0);
  const animatedLatestFitness = useAnimatedNumber(latestFitnessRaw, 380, 1);
  const detectedCores = useMemo(() => {
    if (typeof totalCpuCores === 'number' && totalCpuCores > 0) return Math.round(totalCpuCores);
    if (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) {
      return Math.max(1, navigator.hardwareConcurrency);
    }
    return 4;
  }, [totalCpuCores]);

  const effectiveActiveWorkers = visible
    ? activeWorkers > 0
      ? Math.min(detectedCores, Math.max(0, Math.round(activeWorkers)))
      : metrics?.batchPoolTelemetry?.poolSize
      ? Math.min(detectedCores, metrics.batchPoolTelemetry.poolSize)
      : 1
    : 0;
  const rawCpuLoadPct = detectedCores > 0 ? Math.min(100, Math.round((effectiveActiveWorkers / detectedCores) * 100)) : 0;
  const animatedCpuLoadPct = useAnimatedNumber(rawCpuLoadPct, 360, 0);
  const animatedPoolThroughput = useAnimatedNumber(
    metrics?.batchPoolTelemetry?.throughputPerSec ?? 0,
    520,
    0
  );

  const strategyDropdownOptions = useMemo(() => {
    const scoreMap = new Map<NestingStrategyId, number>();
    if (metrics?.hypothesisScores) {
      for (const h of metrics.hypothesisScores) {
        scoreMap.set(h.id, Number(h.compactEfficiencyPercent.toFixed(1)));
      }
    }
    return NESTING_STRATEGY_OPTIONS.map((opt) => {
      const score =
        scoreMap.get(opt.id) ??
        (opt.id === 'AUTO_TOURNAMENT' && compactEff > 0 ? compactEff : undefined);
      return {
        id: opt.id,
        label:
          score !== undefined && score > 0
            ? `${opt.shortLabel} — ${score}%`
            : opt.shortLabel,
        score,
      };
    });
  }, [metrics?.hypothesisScores, compactEff]);

  const shouldRender = visible || showNfpPaths || (metrics !== null && !isDismissed);
  if (!shouldRender) return null;

  const isNestingFinished = !visible && (metrics !== null || showNfpPaths);
  const clampedProgress = visible ? Math.max(0, Math.min(100, Math.round(progress))) : 100;
  const usableOffcutCm2 = Math.round(animatedOffcutCm2);
  const sheetsCount = metrics?.sheetsUsedCount && metrics.sheetsUsedCount > 0 ? metrics.sheetsUsedCount : 1;
  const placedCount = metrics?.placedCount ?? itemsCount;
  const totalCount = metrics?.totalItems ?? itemsCount;
  const computedTimeMs =
    metrics?.computationTimeMs && metrics.computationTimeMs > 0
      ? metrics.computationTimeMs
      : elapsedMs;

  const winningLabel =
    metrics?.winningStrategyLabel ||
    NESTING_STRATEGY_OPTIONS.find((o) => o.id === (metrics?.strategyUsed || selectedStrategy))?.shortLabel ||
    'مفاضلة شاملة (8 احتمالات)';

  const overlappingItemsCount = nfpDebugItems.filter((d) => d.hasOverlap).length;
  const outOfBoundsCount = nfpDebugItems.filter((d) => d.hasSheetBoundaryIntersection).length;
  const unplacedCount = Math.max(0, totalCount - placedCount);
  const overflowCount = Math.max(unplacedCount, outOfBoundsCount);
  const hasMultiSheetActive = multiSheetTotalSheets > 1 && multiSheetSummaries.length > 1;
  const activeConvergenceStats = rawLiveConvergence;
  const latestGenStat = latestConvRaw;
  const activeStageIndex = getStageIndex(clampedProgress);
  const progressRatio = Math.max(0, Math.min(1, clampedProgress / 100));
  const etaMs =
    visible && clampedProgress >= 6 && clampedProgress < 99 && elapsedMs >= 250
      ? (elapsedMs * (100 - clampedProgress)) / clampedProgress
      : null;
  const livePartsPerSec =
    visible && elapsedMs >= 250 && clampedProgress >= 4 && itemsCount > 0
      ? Math.round(((itemsCount * (clampedProgress / 100)) / (elapsedMs / 1000)) * 10) / 10
      : null;

  const activeStrategyValue: NestingStrategyId =
    selectedStrategy ||
    (metrics?.strategyUsed as NestingStrategyId) ||
    'AUTO_TOURNAMENT';

  const barAccentColor = justCompleted
    ? '#34D399'
    : showNfpPaths && overlappingItemsCount > 0
    ? '#FB7185'
    : '#D98A54';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`${isClosing ? 'autonest-exit' : 'autonest-enter'} relative bg-[#111824] border-b border-[#243044] flex flex-col shrink-0 z-40 select-none overflow-hidden`}
    >
      {/* Subtle completion glow wash */}
      {justCompleted && (
        <div
          key={`complete-wash-${completionRunKey}`}
          aria-hidden="true"
          className="autonest-complete-wash pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-emerald-400/35 to-transparent z-0"
        />
      )}

      {/* Single-Row Compact Bar (44px height) */}
      <div className="relative z-10 h-11 px-3 flex items-center justify-between gap-2 text-xs overflow-x-auto no-scrollbar">
        {/* Right Side: Animated Status Indicator + Live/Summary Readout */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1.5 font-bold text-[#F1F5F9]">
            {visible ? (
              <span className="relative flex items-center justify-center w-4 h-4 shrink-0">
                <span className="autonest-pulse-ring absolute inset-0 rounded-full bg-[#D98A54]/50" />
                <i className="fa-solid fa-circle-notch fa-spin text-[#D98A54] text-[11px] relative" />
              </span>
            ) : showNfpPaths && overlappingItemsCount > 0 ? (
              <i className="fa-solid fa-triangle-exclamation text-rose-500 text-xs shrink-0" />
            ) : justCompleted ? (
              <span
                key={`check-${completionRunKey}`}
                className="autonest-badge-pop relative flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500/20 border border-emerald-400/70 shrink-0"
              >
                <span className="autonest-pulse-ring-once absolute inset-0 rounded-full border border-emerald-400" />
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                  <path
                    className="autonest-check-draw"
                    d="M2.2 6.4L4.8 9L9.8 3.2"
                    stroke="#34D399"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            ) : (
              <span className="w-2 h-2 rounded-full bg-[#D98A54] shrink-0" />
            )}

            {visible ? (
              <span
                key={stageLabel || 'running'}
                className="autonest-stage-swap text-[11px] text-[#F1F5F9] truncate max-w-[260px]"
              >
                {stageLabel || 'جاري حساب التعشيش الآلي...'}
              </span>
            ) : (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-[11px] font-mono font-bold text-[#F1F5F9]">
                  {sheetsCount} لوح · {placedCount}/{totalCount} قطعة
                </span>
                {justCompleted && (
                  <span
                    key={`done-badge-${completionRunKey}`}
                    className="autonest-badge-pop inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/18 border border-emerald-400/50 text-emerald-300 text-[9.5px] font-bold tabular-nums"
                  >
                    <span>اكتمل {formatDurationCompact(computedTimeMs)}</span>
                    {effDeltaFromPrev !== null && (
                      <span
                        className={effDeltaFromPrev > 0 ? 'text-emerald-200' : 'text-amber-300'}
                      >
                        ({effDeltaFromPrev > 0 ? '+' : ''}
                        {effDeltaFromPrev.toFixed(1)}%)
                      </span>
                    )}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Finished Compact Live-Animated Readout Pills */}
          {metrics && !visible && (
            <>
              <span className="w-px h-3.5 bg-[#243044] shrink-0" />

              <div className="flex items-center gap-1.5 text-[11px] whitespace-nowrap">
                <span className="text-[#8B9BB2]">الكفاءة:</span>
                <span
                  className={`font-mono font-extrabold tabular-nums transition-colors duration-500 ${
                    justCompleted ? 'text-emerald-300' : 'text-[#D98A54]'
                  }`}
                >
                  {animatedCompactEff.toFixed(1)}%
                </span>
                <span
                  dir="ltr"
                  className="w-10 h-1 rounded-full bg-[#0A0F17] border border-[#243044] overflow-hidden hidden sm:inline-block align-middle"
                >
                  <span
                    className="autonest-bar-fill block w-full h-full rounded-full"
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, compactEff / 100))})`,
                      backgroundColor: justCompleted ? '#34D399' : '#D98A54',
                    }}
                  />
                </span>
              </div>

              <span className="w-px h-3.5 bg-[#243044] shrink-0 hidden md:inline-block" />

              <div className="hidden md:flex items-center gap-1 text-[11px] whitespace-nowrap">
                <span className="text-[#8B9BB2]">الهدر:</span>
                <span className="font-mono font-bold text-[#F1F5F9] tabular-nums">
                  {animatedScrapPct.toFixed(1)}%
                </span>
              </div>

              <span className="w-px h-3.5 bg-[#243044] shrink-0" />

              <div className="flex items-center gap-1 text-[11px] whitespace-nowrap">
                <span className="text-[#8B9BB2]">الفائض:</span>
                <span className="font-mono font-extrabold text-[#F1F5F9] tabular-nums">
                  {usableOffcutCm2} cm²
                </span>
              </div>

              {computedTimeMs > 0 && !justCompleted && (
                <>
                  <span className="w-px h-3.5 bg-[#243044] shrink-0 hidden lg:inline-block" />
                  <div className="hidden lg:flex items-center gap-1 text-[10.5px] whitespace-nowrap font-mono text-[#8B9BB2]">
                    <i className="fa-regular fa-clock text-[9px] text-[#D98A54]" />
                    <span className="tabular-nums">{formatDurationCompact(computedTimeMs)}</span>
                  </div>
                </>
              )}
            </>
          )}

          {/* Live Running Telemetry Badge: Progress %, CPU Worker Usage & Estimated Completion Time */}
          {visible && (
            <div
              className="inline-flex items-center gap-2 shrink-0 px-2 py-0.5 rounded-md bg-[#0A0F17] border border-[#243044] text-[10.5px] font-mono tabular-nums"
              aria-label="إحصاءات التعشيش المباشرة"
            >
              <span className="text-[#D98A54] font-extrabold" aria-label="نسبة التقدم">
                {Math.round(animatedProgress)}%
              </span>

              <span aria-hidden="true" className="w-px h-3 bg-[#243044]" />

              <span
                className="inline-flex items-center gap-1.5 text-[#F1F5F9]"
                title={`استخدام أنوية المعالج: ${effectiveActiveWorkers} من أصل ${detectedCores} أنوية`}
              >
                <i className="fa-solid fa-microchip text-[9px] text-sky-400" aria-hidden="true" />
                <span>
                  {effectiveActiveWorkers}/{detectedCores}
                </span>
                <span className="hidden sm:inline text-[#8B9BB2] text-[9.5px]">
                  ({Math.round(animatedCpuLoadPct)}%)
                </span>
                <span
                  dir="ltr"
                  className="hidden md:inline-block w-7 h-1 rounded-full bg-[#162030] overflow-hidden align-middle"
                >
                  <span
                    className="autonest-bar-fill block w-full h-full rounded-full"
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0.05, rawCpuLoadPct / 100))})`,
                      backgroundColor:
                        rawCpuLoadPct >= 80
                          ? '#34D399'
                          : rawCpuLoadPct >= 45
                          ? '#38BDF8'
                          : '#D98A54',
                    }}
                  />
                </span>
              </span>

              <span aria-hidden="true" className="hidden sm:inline-block w-px h-3 bg-[#243044]" />

              <span
                className="hidden sm:inline-flex items-center gap-1 text-[#8B9BB2]"
                title="الوقت المنقضي والزمن التقديري للإنجاز"
              >
                <i className="fa-regular fa-clock text-[9px] text-[#D98A54]" aria-hidden="true" />
                <span className="text-[#F1F5F9]">{formatDurationCompact(elapsedMs)}</span>
                <span aria-hidden="true" className="text-[#64748B]">/</span>
                <span className={etaMs !== null ? 'text-emerald-300' : 'text-[#64748B]'}>
                  {etaMs !== null
                    ? etaMs < 600
                      ? 'أقل من ثانية'
                      : `~${formatDurationCompact(etaMs)}`
                    : 'جاري التقدير...'}
                </span>
              </span>
            </div>
          )}
        </div>

        {/* Left Side: 8-Strategy Compact Dropdown + Collapsible "تفاصيل ▾" Button + Close Button × */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onSelectStrategy && (
            <select
              value={activeStrategyValue}
              disabled={visible}
              onChange={(e) => onSelectStrategy(e.target.value as NestingStrategyId)}
              title="اختر استراتيجية التعشيش لتطبيق توزيعها فوراً على الكانفاس"
              aria-label="استراتيجية التعشيش"
              className="h-7 px-2 rounded-md bg-[#162030] hover:bg-[#1E2A3D] text-[#F1F5F9] border border-[#243044] focus:outline-none focus:border-[#D98A54] text-[11px] font-bold cursor-pointer disabled:opacity-50 max-w-[230px] truncate"
            >
              {strategyDropdownOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          {visible && onStopNesting && (
            <button
              type="button"
              onClick={onStopNesting}
              className="h-7 px-2.5 rounded-md bg-[#162030] hover:bg-rose-950/50 border border-[#243044] text-rose-400 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="إيقاف عملية التعشيش فوراً"
            >
              <i className="fa-solid fa-stop text-[9px]" />
              <span>إيقاف</span>
            </button>
          )}

          {!visible && manualComparison?.hasChanges && (
            <button
              type="button"
              onClick={() => setIsManualPanelOpen((prev) => !prev)}
              className={`autonest-badge-pop h-7 px-2.5 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                manualComparison.verdict === 'OVERLAP_WARNING'
                  ? 'bg-rose-950/70 border-rose-500 text-rose-200 hover:bg-rose-900/60'
                  : manualComparison.verdict === 'IMPROVED'
                  ? 'bg-emerald-950/80 border-emerald-500/80 text-emerald-200 hover:bg-emerald-900/70'
                  : 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9] hover:bg-[#D98A54]/30'
              }`}
              title="تحليل تعديلك اليدوي مقارنةً بالتعشيش التلقائي وتعليم البرنامج منه"
            >
              <i
                className={`fa-solid ${
                  manualComparison.verdict === 'OVERLAP_WARNING'
                    ? 'fa-triangle-exclamation text-rose-400'
                    : manualComparison.verdict === 'IMPROVED'
                    ? 'fa-graduation-cap text-emerald-400'
                    : 'fa-code-compare text-[#D98A54]'
                } text-[10px]`}
              />
              <span>
                {manualComparison.verdict === 'OVERLAP_WARNING'
                  ? 'تعديل بتداخل'
                  : manualComparison.verdict === 'IMPROVED'
                  ? `تعلّم تعديلي (${manualComparison.compactDeltaPercent >= 0 ? '+' : ''}${manualComparison.compactDeltaPercent}%)`
                  : 'مقارنة تعديلي وتعلّمه'}
              </span>
            </button>
          )}

          {!visible && onRunMultiSheetSplit && itemsCount > 0 && (
            <button
              type="button"
              onClick={onRunMultiSheetSplit}
              className={`h-7 px-2.5 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                overflowCount > 0 || sheetsCount > 1
                  ? 'bg-amber-950/70 border-amber-500/80 text-amber-200 hover:bg-amber-900/60'
                  : hasMultiSheetActive
                  ? 'bg-emerald-950/70 border-emerald-500/70 text-emerald-200 hover:bg-emerald-900/60'
                  : 'bg-[#162030] hover:bg-[#1E2A3D] border-[#243044] text-emerald-300'
              }`}
              title="تقسيم وتوزيع القطع الفائضة تلقائياً على ألواح ثانوية (Alt+M)"
            >
              <i className="fa-solid fa-layer-group text-[10px]" />
              <span>
                {overflowCount > 0
                  ? `تقسيم ألواح (${overflowCount} فائضة)`
                  : hasMultiSheetActive
                  ? `إعادة تقسيم (${multiSheetTotalSheets} ألواح)`
                  : 'تقسيم ألواح'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsDebugExpanded((prev) => !prev)}
            className={`h-7 px-2 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              isDebugExpanded
                ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#D98A54]'
                : 'bg-[#162030] hover:bg-[#1E2A3D] border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9]'
            }`}
            title="إظهار أو طي التفاصيل الهندسية وأدوات الفحص"
          >
            <span>تفاصيل</span>
            <span
              className={`text-[10px] leading-none inline-block transition-transform duration-200 ${
                isDebugExpanded ? 'rotate-180' : ''
              }`}
            >
              ▾
            </span>
          </button>

          {isNestingFinished && (
            <button
              type="button"
              onClick={handleDismiss}
              className="w-7 h-7 rounded-md bg-[#162030] hover:bg-[#1E2A3D] border border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9] flex items-center justify-center text-xs cursor-pointer transition-colors"
              title="إغلاق شريط نتائج التعشيش"
              aria-label="إغلاق"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Animated Progress Hairline (GPU scaleX) with Shimmer Sweep & Luminous Leading Tip */}
      <div
        dir="ltr"
        className="relative z-10 w-full h-[3px] bg-[#0A0F17] overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clampedProgress}
      >
        <div
          className="autonest-bar-fill relative w-full h-full overflow-hidden"
          style={{
            transform: `scaleX(${progressRatio})`,
            backgroundColor: barAccentColor,
          }}
        >
          {visible && (
            <div
              aria-hidden="true"
              className="autonest-shimmer absolute inset-0 bg-gradient-to-r from-transparent via-white/50 to-transparent"
            />
          )}
        </div>
        {visible && clampedProgress > 2 && clampedProgress < 100 && (
          <div
            aria-hidden="true"
            className="autonest-bar-tip-track pointer-events-none absolute inset-0"
            style={{ transform: `translate3d(${clampedProgress}%, 0, 0)` }}
          >
            <span
              className="autonest-bar-tip block w-2 h-full -ml-1 rounded-full bg-white/85"
              style={{ boxShadow: `0 0 8px 1px ${barAccentColor}` }}
            />
          </div>
        )}
      </div>

      {/* Detailed Live Telemetry Strip (smooth collapse shown while nesting is running) */}
      <div
        className="autonest-collapse relative z-10 bg-[#111317] border-t border-[#23272F]"
        data-open={visible ? 'true' : 'false'}
      >
        <div>
          <div className="px-3 py-1.5 flex items-center justify-between gap-3 flex-wrap text-[10px] font-mono tabular-nums">
            <div className="flex items-center gap-2.5 flex-wrap text-[#8B9BB2]">
              <span>
                القطع:{' '}
                <b className="text-[#F1F5F9]">{itemsCount}</b>
              </span>
              <span aria-hidden="true" className="text-[#243044]">·</span>
              <span>
                اللوح:{' '}
                <b className="text-[#F1F5F9]">
                  {sheetWidthMm}×{sheetHeightMm} مم
                </b>
              </span>
              <span aria-hidden="true" className="text-[#243044]">·</span>
              <span>
                الخلوص:{' '}
                <b className="text-[#F1F5F9]">{marginMm} مم</b>
              </span>
              <span aria-hidden="true" className="text-[#243044]">·</span>
              <span>
                الأنوية:{' '}
                <b className="text-sky-300">
                  {effectiveActiveWorkers}/{detectedCores}
                </b>{' '}
                <span className="inline-flex items-center gap-0.5 align-middle mr-0.5" aria-hidden="true">
                  {Array.from({ length: Math.min(detectedCores, 8) }).map((_, ci) => {
                    const activeScaled = Math.round(
                      (effectiveActiveWorkers / Math.max(1, detectedCores)) * Math.min(detectedCores, 8)
                    );
                    return (
                      <span
                        key={ci}
                        className={`inline-block w-1 h-2 rounded-[1px] transition-colors duration-200 ${
                          ci < Math.max(effectiveActiveWorkers > 0 ? 1 : 0, activeScaled)
                            ? 'bg-sky-400'
                            : 'bg-[#243044]'
                        }`}
                      />
                    );
                  })}
                </span>
              </span>
              <span aria-hidden="true" className="text-[#243044]">·</span>
              <span>
                الوقت:{' '}
                <b className="text-[#D98A54]">
                  {formatDurationCompact(elapsedMs)}
                </b>
              </span>
              <span aria-hidden="true" className="text-[#243044]">·</span>
              <span>
                المتبقي:{' '}
                <b className={etaMs !== null ? 'text-emerald-400' : 'text-[#8B9BB2]'}>
                  {etaMs !== null
                    ? etaMs < 600
                      ? '< 0.6s'
                      : `~${formatDurationCompact(etaMs)}`
                    : '...'}
                </b>
              </span>
              {livePartsPerSec !== null && (
                <>
                  <span aria-hidden="true" className="text-[#243044] hidden lg:inline">·</span>
                  <span className="hidden lg:inline">
                    السرعة:{' '}
                    <b className="text-[#F1F5F9]">{livePartsPerSec} قطعة/ث</b>
                  </span>
                </>
              )}
              {latestGenStat && (
                <>
                  <span aria-hidden="true" className="text-[#243044]">·</span>
                  <span>
                    الجيل:{' '}
                    <b
                      key={`gen-${latestGenStat.generation}`}
                      className="autonest-stat-tick inline-block text-sky-300"
                    >
                      {latestGenStat.generation}/{latestGenStat.totalGenerations}
                    </b>
                    {latestGenStat.workerId !== undefined && (
                      <span className="text-[#64748B] mr-1">(W{latestGenStat.workerId})</span>
                    )}
                  </span>
                  <span aria-hidden="true" className="text-[#243044]">·</span>
                  <span>
                    أفضل لياقة:{' '}
                    <b className="text-emerald-400">
                      {animatedLatestFitness.toFixed(1)}
                    </b>
                    {fitnessDelta > 0.05 && (
                      <span
                        key={`delta-${latestGenStat.generation}`}
                        className="autonest-stat-tick inline-block text-emerald-300/90 mr-1"
                      >
                        (+{fitnessDelta.toFixed(1)})
                      </span>
                    )}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {/* Compact 4-stage progress rail */}
              <div className="hidden xl:flex items-center gap-1.5 font-sans text-[9.5px]">
                {STAGE_STEPS.map((label, idx) => {
                  const isDone = idx < activeStageIndex;
                  const isActive = idx === activeStageIndex;
                  return (
                    <React.Fragment key={label}>
                      {idx > 0 && (
                        <span
                          aria-hidden="true"
                          className={`w-3 h-px transition-colors duration-300 ${
                            idx <= activeStageIndex ? 'bg-[#D98A54]' : 'bg-[#243044]'
                          }`}
                        />
                      )}
                      <span
                        className={`transition-colors duration-300 whitespace-nowrap ${
                          isActive
                            ? 'text-[#D98A54] font-bold'
                            : isDone
                            ? 'text-emerald-400/90'
                            : 'text-[#64748B]'
                        }`}
                      >
                        {label}
                      </span>
                    </React.Fragment>
                  );
                })}
              </div>

              {activeConvergenceStats.length >= 2 && (
                <div className="flex items-center gap-1.5 text-[#8B9BB2]">
                  <span className="font-sans text-[9.5px]">منحنى التحسّن</span>
                  <LiveSparkline stats={activeConvergenceStats} color="#34D399" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Post-Auto-Nest Manual Adjustment Analysis & Self-Learning Panel */}
      <div
        className="autonest-collapse relative z-10 bg-[#0A0F17] border-t border-[#243044]"
        data-open={!visible && isManualPanelOpen && manualComparison?.hasChanges ? 'true' : 'false'}
      >
        <div>
          {manualComparison?.hasChanges && (
            <div className="px-3 py-2.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 font-bold">
                  <i
                    className={`fa-solid ${
                      manualComparison.verdict === 'OVERLAP_WARNING'
                        ? 'fa-triangle-exclamation text-rose-400'
                        : manualComparison.verdict === 'IMPROVED'
                        ? 'fa-circle-check text-emerald-400'
                        : manualComparison.verdict === 'WORSE'
                        ? 'fa-circle-minus text-amber-400'
                        : 'fa-scale-balanced text-[#D98A54]'
                    }`}
                  />
                  <span
                    className={
                      manualComparison.verdict === 'OVERLAP_WARNING'
                        ? 'text-rose-200'
                        : manualComparison.verdict === 'IMPROVED'
                        ? 'text-emerald-200'
                        : 'text-[#F1F5F9]'
                    }
                  >
                    {manualComparison.summaryLabel}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {onRevertToAutoNest && (
                    <button
                      type="button"
                      onClick={onRevertToAutoNest}
                      className="h-7 px-2.5 rounded-md bg-[#162030] hover:bg-[#1E2A3D] border border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9] text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <i className="fa-solid fa-rotate-left text-[10px]" />
                      <span>التراجع للتلقائي</span>
                    </button>
                  )}
                  {onLearnFromManualEdit && (
                    <button
                      type="button"
                      onClick={() => onLearnFromManualEdit(manualComparison.hasOverlap)}
                      className={`h-7 px-3 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        manualComparison.verdict === 'OVERLAP_WARNING'
                          ? 'bg-rose-950/70 hover:bg-rose-900/70 border-rose-500 text-rose-100'
                          : manualComparison.verdict === 'IMPROVED'
                          ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white'
                          : 'bg-[#D98A54] hover:bg-[#d68c64] border-[#D98A54] text-[#0A0F17]'
                      }`}
                    >
                      <i className="fa-solid fa-brain text-[10px]" />
                      <span>
                        {manualComparison.hasOverlap
                          ? 'حفظ على أي حال'
                          : 'حفظ التعديل وتدريب المحرك'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsManualPanelOpen(false)}
                    className="w-7 h-7 rounded-md bg-[#162030] hover:bg-[#1E2A3D] border border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9] flex items-center justify-center text-xs cursor-pointer"
                    aria-label="طي مقارنة التعديل"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 font-mono text-[10px]">
                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] space-y-0.5">
                  <div className="text-[#8B9BB2] font-sans font-bold">أبعاد الكتلة (BBox)</div>
                  <div className="text-[#F1F5F9] font-bold">
                    {manualComparison.baselineBBoxWidthMm}×{manualComparison.baselineBBoxHeightMm} ←{' '}
                    <span className="text-[#D98A54]">
                      {manualComparison.manualBBoxWidthMm}×{manualComparison.manualBBoxHeightMm} مم
                    </span>
                  </div>
                  <div
                    className={
                      manualComparison.bboxImprovementPercent >= 0
                        ? 'text-emerald-400 font-bold'
                        : 'text-rose-400 font-bold'
                    }
                  >
                    {manualComparison.bboxImprovementPercent >= 0
                      ? `توفير ${manualComparison.bboxImprovementPercent}% من المساحة`
                      : `زيادة ${Math.abs(manualComparison.bboxImprovementPercent)}% بالمساحة`}
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] space-y-0.5">
                  <div className="text-[#8B9BB2] font-sans font-bold">كفاءة التكتل</div>
                  <div className="text-[#F1F5F9] font-bold">
                    {manualComparison.baselineCompactEfficiencyPercent}% ←{' '}
                    <span className="text-[#D98A54]">
                      {manualComparison.manualCompactEfficiencyPercent}%
                    </span>
                  </div>
                  <div
                    className={
                      manualComparison.compactDeltaPercent >= 0
                        ? 'text-emerald-400 font-bold'
                        : 'text-rose-400 font-bold'
                    }
                  >
                    الفرق: {manualComparison.compactDeltaPercent >= 0 ? '+' : ''}
                    {manualComparison.compactDeltaPercent}%
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] space-y-0.5">
                  <div className="text-[#8B9BB2] font-sans font-bold">الفائض القابل للاستخدام</div>
                  <div className="text-[#F1F5F9] font-bold">
                    {manualComparison.baselineOffcutCm2} ←{' '}
                    <span className="text-[#D98A54]">{manualComparison.manualOffcutCm2} cm²</span>
                  </div>
                  <div
                    className={
                      manualComparison.offcutDeltaCm2 >= 0
                        ? 'text-emerald-400 font-bold'
                        : 'text-rose-400 font-bold'
                    }
                  >
                    {manualComparison.offcutDeltaCm2 >= 0 ? '+' : ''}
                    {manualComparison.offcutDeltaCm2} cm²
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] space-y-0.5">
                  <div className="text-[#8B9BB2] font-sans font-bold">فحص الأمان والتعديلات</div>
                  <div className="text-[#F1F5F9] font-bold">
                    نُقل: {manualComparison.movedPartsCount} · دُوّر: {manualComparison.rotatedPartsCount}
                  </div>
                  <div
                    className={
                      manualComparison.hasOverlap
                        ? 'text-rose-400 font-bold'
                        : 'text-emerald-400 font-bold'
                    }
                  >
                    {manualComparison.hasOverlap
                      ? `تحذير: ${manualComparison.overlappingItemsCount} تداخل / ${manualComparison.outOfBoundsCount} خارج اللوح`
                      : `سليم (أقل خلوص ${manualComparison.minClearanceMm} مم)`}
                  </div>
                </div>
              </div>

              {manualComparison.insights.length > 0 && (
                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] space-y-1">
                  <div className="text-[10px] font-bold text-[#D98A54] flex items-center gap-1.5">
                    <i className="fa-solid fa-lightbulb" />
                    <span>الفرق والفائدة التي فهمها البرنامج من تعديلك:</span>
                  </div>
                  <ul className="space-y-0.5 pr-4 list-disc text-[10px] text-[#F1F5F9]">
                    {manualComparison.insights.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] text-[#8B9BB2] px-0.5">
                <span>
                  دروس متعلَّمة من تعديلاتك اليدوية:{' '}
                  <b className="text-[#F1F5F9]">{manualLessonsCount}</b> · أنماط قطع محفوظة:{' '}
                  <b className="text-[#D98A54]">{learnedManualPartsCount}</b>
                </span>
                {onClearManualLessons && manualLessonsCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearManualLessons}
                    className="text-rose-400 hover:text-rose-300 font-bold cursor-pointer underline"
                  >
                    مسح دروس التعديلات اليدوية
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Debug Drawer — smoothly animated with CSS grid-template-rows */}
      <div
        className="autonest-collapse relative z-10 bg-[#0A0F17] border-t border-[#243044]"
        data-open={isDebugExpanded ? 'true' : 'false'}
      >
        <div>
          <div className="px-3 py-2.5 space-y-2.5 text-xs">
            {/* Row 1: Developer & Inspection Controls */}
            <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-[#243044]">
              <div className="flex items-center gap-2 text-[11px] text-[#8B9BB2] font-mono flex-wrap">
                <span>
                  اللوح: <b className="text-[#F1F5F9]">{sheetWidthMm}×{sheetHeightMm} مم</b>
                </span>
                <span>·</span>
                <span>
                  خلوص الأمان: <b className="text-[#F1F5F9]">{marginMm} مم</b>
                </span>
                {metrics?.evaluatedHypothesesCount && (
                  <>
                    <span>·</span>
                    <span>
                      الاحتمالات المفحوصة:{' '}
                      <b className="text-[#D98A54]">{metrics.evaluatedHypothesesCount}</b>
                    </span>
                  </>
                )}
                {computedTimeMs > 0 && (
                  <>
                    <span>·</span>
                    <span>
                      الزمن:{' '}
                      <b className="text-emerald-400 tabular-nums">
                        {formatDurationCompact(computedTimeMs)}
                      </b>
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {onChangeCompactFirstWeight && (
                  <div
                    className="flex items-center gap-1.5 px-2 h-7 rounded-md bg-[#111824] border border-[#243044] text-[10px]"
                    title="معامل أولوية تكتل القطع وتقليص المستطيل الحاوي"
                  >
                    <span className="text-[#8B9BB2] font-bold">معامل التكتل:</span>
                    <input
                      type="range"
                      min={1.0}
                      max={4.5}
                      step={0.15}
                      value={compactFirstWeight}
                      onChange={(e) => onChangeCompactFirstWeight(parseFloat(e.target.value))}
                      className="w-16 accent-[#D98A54] cursor-pointer"
                    />
                    <span className="text-[#D98A54] font-mono font-bold">
                      ×{compactFirstWeight.toFixed(2)}
                    </span>
                  </div>
                )}

                {onToggleNfpPaths && (
                  <button
                    type="button"
                    onClick={onToggleNfpPaths}
                    className={`h-7 px-2.5 rounded-md border text-[10px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      showNfpPaths
                        ? overlappingItemsCount > 0
                          ? 'bg-rose-950/60 border-rose-500 text-rose-200'
                          : 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                        : 'bg-[#111824] hover:bg-[#162030] border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9]'
                    }`}
                    title="إظهار أو إخفاء مسارات المضلع المانع للتداخل (NFP) للعناصر المحددة"
                  >
                    <i className="fa-solid fa-draw-polygon text-[#D98A54]" />
                    <span>{showNfpPaths ? 'إخفاء مسارات NFP' : 'فحص مسارات NFP'}</span>
                    {showNfpPaths && (
                      <span
                        className={`px-1 rounded text-[9px] font-mono ${
                          overlappingItemsCount > 0
                            ? 'bg-rose-600 text-white font-bold'
                            : 'bg-[#162030] text-[#D98A54] font-bold'
                        }`}
                      >
                        {overlappingItemsCount > 0 ? `${overlappingItemsCount} تداخل` : 'سليم'}
                      </span>
                    )}
                  </button>
                )}

                {activeConvergenceStats.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowConvergenceOverlay((prev) => !prev)}
                    className={`h-7 px-2.5 rounded-md border text-[10px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      showConvergenceOverlay
                        ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                        : 'bg-[#111824] hover:bg-[#162030] border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9]'
                    }`}
                    title="إظهار أو إخفاء سجل تقارب الأجيال للخوارزمية الجينية"
                  >
                    <i className="fa-solid fa-chart-line text-[#D98A54]" />
                    <span>سجل تقارب الأجيال ({activeConvergenceStats.length})</span>
                  </button>
                )}

                {onExportMemoryJson && (
                  <button
                    type="button"
                    onClick={onExportMemoryJson}
                    className="h-7 px-2.5 rounded-md bg-[#111824] hover:bg-[#162030] border border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9] text-[10px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                    title="تصدير ملف ذاكرة التعلم الذاتي"
                  >
                    <i className="fa-solid fa-file-export text-[#D98A54]" />
                    <span>تصدير ذاكرة التعلم</span>
                  </button>
                )}
              </div>
            </div>

            {/* Manual Learning History Strip */}
            {(manualLessonsCount > 0 || recentManualLessons.length > 0) && (
              <div className="px-2.5 py-2 rounded-lg bg-[#111824] border border-[#243044] space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap text-[10px]">
                  <div className="flex items-center gap-1.5 font-bold text-[#F1F5F9]">
                    <i className="fa-solid fa-graduation-cap text-[#D98A54]" />
                    <span>
                      سجل التعلم من التعديلات اليدوية: {manualLessonsCount} درس · {learnedManualPartsCount} نمط قطعة محفوظ
                    </span>
                  </div>
                  {onClearManualLessons && (
                    <button
                      type="button"
                      onClick={onClearManualLessons}
                      className="text-rose-400 hover:text-rose-300 font-bold cursor-pointer"
                    >
                      مسح السجل
                    </button>
                  )}
                </div>
                {recentManualLessons.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-1.5 text-[10px]">
                    {recentManualLessons.slice(0, 3).map((rec) => (
                      <div
                        key={rec.id}
                        className="px-2 py-1 rounded bg-[#0A0F17] border border-[#243044] flex flex-col gap-0.5"
                      >
                        <div className="flex items-center justify-between font-mono">
                          <span
                            className={
                              rec.verdict === 'IMPROVED'
                                ? 'text-emerald-400 font-bold'
                                : rec.verdict === 'OVERLAP_WARNING'
                                ? 'text-rose-400 font-bold'
                                : 'text-[#D98A54] font-bold'
                            }
                          >
                            {rec.bboxImprovementPercent >= 0 ? '+' : ''}
                            {rec.bboxImprovementPercent}% مساحة
                          </span>
                          <span className="text-[#8B9BB2]">
                            {rec.rotatedPartsCount} تدوير · {rec.movedPartsCount} إزاحة
                          </span>
                        </div>
                        <div className="text-[#F1F5F9] truncate">{rec.summaryReason}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Row 2: Detailed 4-Card Metrics Readout */}
            {metrics && (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#8B9BB2]">كفاءة التكتل</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#162030] border border-[#243044] text-[#D98A54] text-xs font-mono font-extrabold tabular-nums">
                      {animatedCompactEff.toFixed(1)}%
                    </span>
                  </div>
                  <div dir="ltr" className="w-full h-1.5 bg-[#0A0F17] rounded-full overflow-hidden border border-[#243044]">
                    <div
                      style={{ transform: `scaleX(${Math.min(1, Math.max(0, compactEff / 100))})` }}
                      className="autonest-bar-fill w-full h-full bg-[#D98A54]"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#8B9BB2]">
                    <span>استغلال: {animatedUtilPct.toFixed(1)}%</span>
                    <span>هدر: {animatedScrapPct.toFixed(1)}%</span>
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] flex flex-col justify-between gap-1 font-mono text-[10px]">
                  <div className="flex items-center justify-between text-[#8B9BB2]">
                    <span>مساحة القطع:</span>
                    <b className="text-[#F1F5F9] tabular-nums">
                      {Math.round(animatedPartsAreaCm2)} cm²
                    </b>
                  </div>
                  <div className="flex items-center justify-between text-[#8B9BB2]">
                    <span>مساحة اللوح:</span>
                    <b className="text-[#F1F5F9] tabular-nums">
                      {Math.round((metrics.sheetAreaMm2 ?? 0) / 100)} cm²
                    </b>
                  </div>
                  <div className="flex items-center justify-between text-[#8B9BB2]">
                    <span>الفائض القابل للاستخدام:</span>
                    <b className="text-emerald-400 tabular-nums">{usableOffcutCm2} cm²</b>
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] flex flex-col justify-between gap-1 font-mono text-[10px]">
                  <div className="flex items-center justify-between text-[#8B9BB2]">
                    <span>أبعاد الكتلة (BBox):</span>
                    <b className="text-[#F1F5F9] tabular-nums">
                      {metrics.boundingBoxWidthMm}×{metrics.boundingBoxHeightMm} مم
                    </b>
                  </div>
                  <div className="flex items-center justify-between text-[#8B9BB2]">
                    <span>طول التلاحم المشترك:</span>
                    <b className="text-[#D98A54] tabular-nums">
                      {Math.round(animatedContactMm)} مم
                    </b>
                  </div>
                  <div className="flex items-center justify-between text-[#8B9BB2]">
                    <span>الأجزاء الموزّعة:</span>
                    <b className="text-[#F1F5F9] tabular-nums">
                      {placedCount}/{totalCount} ({sheetsCount} لوح)
                    </b>
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] flex flex-col justify-between gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#8B9BB2]">الاستراتيجية</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#162030] border border-[#D98A54]/40 text-[#D98A54] text-[9px] font-bold">
                      الأعلى كفاءة
                    </span>
                  </div>
                  <div className="text-[11.5px] font-extrabold text-[#F1F5F9] truncate" title={winningLabel}>
                    <i className="fa-solid fa-check-double text-[#D98A54] ml-1.5" />
                    {winningLabel}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#8B9BB2]">
                    <span className="truncate">
                      {computedTimeMs > 0
                        ? `أُنجز خلال ${formatDurationCompact(computedTimeMs)}`
                        : 'وفق ذاكرة التعلم الذاتي'}
                    </span>
                    <LiveSparkline stats={activeConvergenceStats} color="#D98A54" />
                  </div>
                </div>
              </div>
            )}

            {/* Row 2.2: Multi-Sheet Split Planning Strip */}
            {!visible && onRunMultiSheetSplit && (
              <div
                className={`p-2 rounded-lg border flex items-center justify-between flex-wrap gap-2 text-[10.5px] ${
                  overflowCount > 0
                    ? 'bg-amber-950/35 border-amber-500/45'
                    : 'bg-[#111824] border-[#243044]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span
                    className={`font-bold flex items-center gap-1.5 ${
                      overflowCount > 0 ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    <i className="fa-solid fa-layer-group text-[10px]" />
                    <span>
                      {overflowCount > 0
                        ? `يوجد ${overflowCount} قطعة تتجاوز سعة اللوح (${sheetWidthMm}×${sheetHeightMm} مم)`
                        : hasMultiSheetActive
                        ? `تم توزيع القطع على ${multiSheetTotalSheets} ألواح`
                        : 'تخطيط الألواح المتعددة'}
                    </span>
                  </span>
                  {hasMultiSheetActive &&
                    multiSheetSummaries.map((sh) => (
                      <button
                        key={`res_sheet_${sh.sheetIndex}`}
                        type="button"
                        onClick={() => onSwitchMultiSheet?.(sh.sheetIndex)}
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                          sh.sheetIndex === activeSheetIndex
                            ? 'bg-[#D98A54]/25 border-[#D98A54] text-[#F1F5F9]'
                            : 'bg-[#0A0F17] border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9]'
                        }`}
                      >
                        {sh.labelAr}: {sh.itemCount} قطعة ({sh.utilizationPercent}%)
                      </button>
                    ))}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onRunMultiSheetSplit}
                    className={`px-2.5 py-1 rounded-md border text-[10.5px] font-extrabold cursor-pointer transition-colors flex items-center gap-1.5 ${
                      overflowCount > 0
                        ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/70 text-amber-100'
                        : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/50 text-emerald-200'
                    }`}
                  >
                    <i className="fa-solid fa-table-cells-large text-[10px]" />
                    <span>
                      {hasMultiSheetActive ? 'إعادة تقسيم الألواح' : 'توزيع على عدة ألواح'}
                    </span>
                    <kbd className="text-[8.5px] font-mono px-1 rounded bg-[#0A0F17]/80 opacity-80">
                      Alt+M
                    </kbd>
                  </button>
                  {hasMultiSheetActive && onExportAllSheetsDxf && (
                    <button
                      type="button"
                      onClick={onExportAllSheetsDxf}
                      className="px-2 py-1 rounded-md bg-[#162030] hover:bg-[#1E2A3D] border border-emerald-500/45 text-emerald-200 text-[10px] font-bold cursor-pointer transition-colors"
                    >
                      تصدير كل الألواح DXF
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Row 2.5: Web Worker Batch Pool Telemetry Strip */}
            {metrics?.batchPoolTelemetry && (
              <div className="px-2.5 py-1.5 rounded-lg bg-[#111824] border border-[#243044] flex items-center justify-between flex-wrap gap-2 text-[10px] font-mono">
                <div className="flex items-center gap-1.5 text-[#F1F5F9] font-sans font-bold">
                  <i className="fa-solid fa-microchip text-[#D98A54]" />
                  <span>مجمع دفعات Web Worker المتوازي (NFP Batch Pool):</span>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap text-[#8B9BB2]">
                  <span>
                    الأنوية النشطة:{' '}
                    <b className="text-[#F1F5F9]">{metrics.batchPoolTelemetry.poolSize} Workers</b>
                  </span>
                  <span>·</span>
                  <span>
                    الدفعات الموزعة:{' '}
                    <b className="text-[#D98A54]">
                      {metrics.batchPoolTelemetry.totalBatchesDispatched}×
                      {metrics.batchPoolTelemetry.batchSize}
                    </b>
                  </span>
                  <span>·</span>
                  <span>
                    معدل المعالجة:{' '}
                    <b className="text-emerald-400 tabular-nums">
                      {Math.round(animatedPoolThroughput)} جين/ث
                    </b>
                  </span>
                  <span>·</span>
                  <span>
                    إصابات ذاكرة NFP:{' '}
                    <b className="text-sky-400">{metrics.batchPoolTelemetry.nfpCacheHits}</b>
                  </span>
                  <span>·</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#D98A54]/15 border border-[#D98A54]/40 text-[#D98A54] font-bold">
                    تسريع ×{metrics.batchPoolTelemetry.parallelSpeedupFactor}
                  </span>
                </div>
              </div>
            )}

            {/* Row 3: Optional NFP Diagnostics */}
            {showNfpPaths && (
              <div
                className={`p-2 rounded-lg border flex flex-col gap-1.5 ${
                  overlappingItemsCount > 0
                    ? 'bg-rose-950/30 border-rose-500/60 text-rose-200'
                    : 'bg-[#111824] border-[#243044] text-[#F1F5F9]'
                }`}
              >
                <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] font-bold">
                  <span className="flex items-center gap-1.5">
                    <i
                      className={`fa-solid ${
                        overlappingItemsCount > 0
                          ? 'fa-triangle-exclamation text-rose-400'
                          : 'fa-shield-halved text-[#D98A54]'
                      }`}
                    />
                    <span>
                      {overlappingItemsCount > 0
                        ? `تنبيه تداخل هندسي: تم رصد ${overlappingItemsCount} قطعة متقاطعة داخل غلاف الأمان!`
                        : `فحص مسارات منع التداخل سليم (غلاف الأمان +${(marginMm * 2).toFixed(1)} مم).`}
                    </span>
                  </span>
                </div>

                {nfpDebugItems.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 pt-1">
                    {nfpDebugItems.slice(0, 8).map((nfpItem) => (
                      <div
                        key={nfpItem.id}
                        className={`px-2 py-1 rounded border text-[10px] font-mono flex items-center justify-between gap-2 ${
                          nfpItem.hasSheetBoundaryIntersection
                            ? 'bg-red-950/80 border-red-500 text-red-200'
                            : nfpItem.hasOverlap
                            ? 'bg-rose-950/70 border-rose-500/70 text-rose-200'
                            : 'bg-[#162030] border-[#243044] text-[#F1F5F9]'
                        }`}
                      >
                        <div className="truncate">
                          <div className="font-bold truncate">{nfpItem.name}</div>
                          <div className="text-[9px] text-[#8B9BB2]">
                            {nfpItem.hasSheetBoundaryIntersection
                              ? `تجاوز حدود اللوح: +${nfpItem.sheetBoundaryViolationMm} مم`
                              : `الخلوص: ${nfpItem.minClearanceMm} مم / المطلوب: ${nfpItem.requiredPartSpacingMm} مم`}
                          </div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                            nfpItem.hasSheetBoundaryIntersection
                              ? 'bg-red-600 text-white'
                              : nfpItem.hasOverlap
                              ? 'bg-rose-600 text-white'
                              : 'bg-[#0A0F17] border border-[#243044] text-[#D98A54]'
                          }`}
                        >
                          {nfpItem.hasSheetBoundaryIntersection
                            ? 'خارج اللوح'
                            : nfpItem.hasOverlap
                            ? 'تداخل'
                            : 'آمن'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Row 4: Optional GA Generation Convergence Telemetry */}
            {showConvergenceOverlay && activeConvergenceStats.length > 0 && (
              <div className="p-2 rounded-lg bg-[#111824] border border-[#243044] space-y-1.5 font-mono text-[10px]">
                <div className="flex items-center justify-between text-[#F1F5F9] font-bold border-b border-[#243044] pb-1">
                  <span>سجل تقارب الأجيال للخوارزمية الجينية</span>
                  <span className="text-[#8B9BB2] text-[9px]">
                    معامل التكتل ×{(metrics?.compactFirstWeightModifier ?? compactFirstWeight).toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5">
                  {activeConvergenceStats.map((g) => {
                    const ratioPct = Math.min(
                      100,
                      Math.max(15, Math.round((g.averageFitnessScore / Math.max(1, g.maxFitnessScore)) * 100))
                    );
                    return (
                      <div
                        key={`ga_gen_${g.generation}`}
                        className="p-1.5 rounded bg-[#162030] border border-[#243044] flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between text-[9px]">
                          <span className="text-[#D98A54] font-bold">
                            جيل #{g.generation}/{g.totalGenerations}
                          </span>
                          <span className="text-[#8B9BB2]">معالج {g.workerId}</span>
                        </div>
                        <div className="flex items-center justify-between text-[9px]">
                          <span className="text-[#8B9BB2]">المتوسط:</span>
                          <b className="text-[#F1F5F9]">{g.averageFitnessScore.toFixed(1)}</b>
                        </div>
                        <div className="flex items-center justify-between text-[9px]">
                          <span className="text-[#8B9BB2]">الأعلى:</span>
                          <b className="text-[#D98A54]">{g.maxFitnessScore.toFixed(1)}</b>
                        </div>
                        <div dir="ltr" className="w-full h-1 bg-[#0A0F17] rounded-full overflow-hidden">
                          <div
                            style={{ transform: `scaleX(${Math.min(1, Math.max(0.15, ratioPct / 100))})` }}
                            className="autonest-bar-fill w-full h-full bg-[#D98A54]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
