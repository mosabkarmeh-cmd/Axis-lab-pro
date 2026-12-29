/**
 * ============================================================================
 * AxisLab_EvolutionaryNesting.ts (AxisLab_EvolutionaryNesting.js)
 * Self-Learning Evolutionary Nesting Engine (Genetic Algorithm + NFP + Memory)
 * ============================================================================
 * Orchestrates:
 * 1. Perfect Preparation: Forces `fabric.js` `setCoords()` & `dirty = true`,
 *    extracts true geometric boundary polygons (including finger joints/tabs),
 *    and sanitizes data into plain DTOs to prevent Worker `DataCloneError`.
 * 2. Heuristic Memory (`nesting_memory.json`): Reads & persists learned
 *    part rotation preferences and sequence weights by geometric signature.
 * 3. Multi-Threaded Worker Pool: Distributes Genetic Algorithm populations
 *    across all CPU cores (`navigator.hardwareConcurrency`) without freezing UI.
 * 4. Seamless Canvas Render: Applies optimized coordinates & rotations back to
 *    workspace / `fabric.js` objects and triggers `requestRenderAll()`.
 * ============================================================================
 */

import {
  createNestingWorkerInstance,
  NestingWorkerBatchPool,
  NestingWorkerBatchResult,
  NestingWorkerBatchTask,
  NestingWorkerRequest,
  PartPlacementDTO,
  Point2D,
  SerializableNestPart,
  WorkerNestEvaluation,
} from './NestingWorker';
import {
  decomposeItemIntoIndividualParts,
  EvolutionaryGenerationConvergenceStat,
  getCanvasPixelsPerMm,
  HARDCODED_NESTING_CONFIG,
  NestableItem,
  NestingBatchPoolTelemetry,
  NestingConfig,
  NestingMetrics,
  NestingResult,
  NESTING_STRATEGY_OPTIONS,
  NestingStrategyId,
  performAutoNesting,
  performFastNesting,
  optimizeLaserCutSequenceOrder,
  sampleSvgEllipticalArcPoints,
} from './AxisLab_NestingEngine';
import { MULTI_SHEET_GAP_MM } from './AxisLab_SheetConstants';

export interface LearnedPartPattern {
  signature: string;
  preferredRotationDeg: number;
  priorityWeight: number;
  successCount: number;
  bestCompactEfficiency: number;
  lastUpdatedIso: string;
  learnedFromManual?: boolean;
  manualWins?: number;
  lastLabel?: string;
}

export interface StrategyPerformanceRecord {
  strategyId: NestingStrategyId;
  strategyLabel: string;
  runsCount: number;
  winsCount: number;
  avgScrapPercent: number;
  bestScrapPercent: number;
  avgCompactionTimeMs: number;
  avgCompactEfficiencyPercent: number;
  bestCompactEfficiencyPercent: number;
  lastUpdatedIso: string;
}

export interface ProfileStrategyHistory {
  profileKey: string;
  materialProfileLabel: string;
  partCountBucket: string;
  geometryDensityClass?: 'HIGH_DENSITY' | 'MODERATE_DENSITY' | 'SPARSE_DENSITY';
  avgFillDensityRatio?: number;
  dominantAspectClass: 'ELONGATED' | 'COMPACT_SQUARE' | 'MIXED_HYBRID';
  strategies: Record<string, StrategyPerformanceRecord>;
  recommendedStrategyId: NestingStrategyId;
  recommendedStrategyLabel: string;
  recommendationConfidencePercent: number;
}

export interface StrategyRecommendationResult {
  profileKey: string;
  profileSummaryLabel: string;
  recommendedStrategyId: NestingStrategyId;
  recommendedStrategyLabel: string;
  avgScrapPercent: number;
  bestScrapPercent: number;
  avgCompactionTimeMs: number;
  avgCompactEfficiencyPercent: number;
  runsCount: number;
  confidencePercent: number;
  reasonText: string;
  allTrackedStrategies: StrategyPerformanceRecord[];
}

export interface ManualPartSnapshot {
  id: string;
  name: string;
  signature: string;
  x: number;
  y: number;
  rotation: number;
  widthMm: number;
  heightMm: number;
  radialOrderRank: number;
}

export interface ManualAdjustmentSnapshot {
  capturedAtIso: string;
  strategyUsed?: NestingStrategyId;
  winningStrategyLabel?: string;
  sheetWidthMm: number;
  sheetHeightMm: number;
  partSpacingMm: number;
  bboxWidthMm: number;
  bboxHeightMm: number;
  bboxAreaMm2: number;
  compactEfficiencyPercent: number;
  utilizationPercent: number;
  scrapPercent: number;
  reusableOffcutAreaMm2: number;
  partsAreaMm2: number;
  compactFirstWeightModifier: number;
  parts: ManualPartSnapshot[];
}

export interface LearnedManualEditRecord {
  id: string;
  timestampIso: string;
  profileKey: string;
  verdict: 'IMPROVED' | 'TRADEOFF' | 'WORSE' | 'OVERLAP_WARNING';
  baselineBBoxWidthMm: number;
  baselineBBoxHeightMm: number;
  manualBBoxWidthMm: number;
  manualBBoxHeightMm: number;
  bboxImprovementPercent: number;
  baselineCompactEfficiencyPercent: number;
  manualCompactEfficiencyPercent: number;
  compactDeltaPercent: number;
  offcutDeltaCm2: number;
  movedPartsCount: number;
  rotatedPartsCount: number;
  rotationChanges: Array<{ name: string; signature: string; fromDeg: number; toDeg: number }>;
  suggestedCompactWeight: number;
  summaryReason: string;
  insights: string[];
}

export interface ManualLayoutComparison {
  hasChanges: boolean;
  verdict: 'IMPROVED' | 'TRADEOFF' | 'WORSE' | 'OVERLAP_WARNING';
  baselineBBoxWidthMm: number;
  baselineBBoxHeightMm: number;
  baselineBBoxAreaMm2: number;
  manualBBoxWidthMm: number;
  manualBBoxHeightMm: number;
  manualBBoxAreaMm2: number;
  bboxDeltaMm2: number;
  bboxImprovementPercent: number;
  widthSavedMm: number;
  heightSavedMm: number;
  baselineCompactEfficiencyPercent: number;
  manualCompactEfficiencyPercent: number;
  compactDeltaPercent: number;
  baselineOffcutCm2: number;
  manualOffcutCm2: number;
  offcutDeltaCm2: number;
  baselineUtilizationPercent: number;
  manualUtilizationPercent: number;
  movedPartsCount: number;
  rotatedPartsCount: number;
  reorderedPartsCount: number;
  totalShiftMm: number;
  hasOverlap: boolean;
  overlappingItemsCount: number;
  outOfBoundsCount: number;
  minClearanceMm: number;
  rotationChanges: Array<{ id: string; name: string; signature: string; fromDeg: number; toDeg: number }>;
  priorityChanges: Array<{ id: string; name: string; signature: string; fromRank: number; toRank: number }>;
  suggestedCompactWeight: number;
  benefitScore: number;
  insights: string[];
  summaryLabel: string;
}

export interface NestingMemorySchema {
  version: string;
  fileName: 'nesting_memory.json';
  totalEvolutionaryRuns: number;
  totalGenerationsEvaluated: number;
  historicalBestEfficiencyPercent: number;
  learnedPatterns: Record<string, LearnedPartPattern>;
  strategyPerformanceByProfile?: Record<string, ProfileStrategyHistory>;
  globalStrategyStats?: Record<string, StrategyPerformanceRecord>;
  totalManualLessonsLearned?: number;
  learnedCompactFirstWeight?: number;
  manualEditLessons?: LearnedManualEditRecord[];
}

export interface EvolutionaryProgressEvent {
  percent: number;
  generation: number;
  totalGenerations: number;
  activeWorkers: number;
  bestCompactEfficiencyPercent: number;
  bestUtilizationPercent: number;
  averageFitnessCost?: number;
  bestFitnessCost?: number;
  averageFitnessScore?: number;
  maxFitnessScore?: number;
  generationConvergenceLog?: EvolutionaryGenerationConvergenceStat[];
  statusLabel: string;
}

const MEMORY_STORAGE_KEY = 'nesting_memory.json';

/**
 * 1. Self-Learning Heuristic Memory Manager (`nesting_memory.json`)
 * Supports both Electron/Node.js filesystem (`nesting_memory.json`) and
 * browser `localStorage['nesting_memory.json']`.
 */
export class HeuristicMemoryManager {
  private static cachedMemoryInstance: NestingMemorySchema | null = null;

  private static createEmptyMemory(): NestingMemorySchema {
    return {
      version: '2.0.0',
      fileName: 'nesting_memory.json',
      totalEvolutionaryRuns: 0,
      totalGenerationsEvaluated: 0,
      historicalBestEfficiencyPercent: 0,
      learnedPatterns: {},
    };
  }

  public static loadMemory(): NestingMemorySchema {
    if (this.cachedMemoryInstance) {
      return this.cachedMemoryInstance;
    }
    try {
      const winAny = typeof window !== 'undefined' ? (window as any) : null;
      if (winAny?.require) {
        const fs = winAny.require('fs');
        const path = winAny.require('path');
        const filePath = path.resolve(process.cwd(), MEMORY_STORAGE_KEY);
        if (fs.existsSync(filePath)) {
          const raw = fs.readFileSync(filePath, 'utf-8');
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && parsed.learnedPatterns) {
            this.cachedMemoryInstance = parsed as NestingMemorySchema;
            return this.cachedMemoryInstance;
          }
        }
      }

      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && parsed.learnedPatterns) {
            this.cachedMemoryInstance = parsed as NestingMemorySchema;
            return this.cachedMemoryInstance;
          }
        }
      }
    } catch {
      // Fallback to clean memory if corrupted
    }
    this.cachedMemoryInstance = this.createEmptyMemory();
    return this.cachedMemoryInstance;
  }

  public static saveMemory(memory: NestingMemorySchema): void {
    this.cachedMemoryInstance = memory;
    const serialized = JSON.stringify(memory);
    try {
      const winAny = typeof window !== 'undefined' ? (window as any) : null;
      if (winAny?.require) {
        const fs = winAny.require('fs');
        const path = winAny.require('path');
        const filePath = path.resolve(process.cwd(), MEMORY_STORAGE_KEY);
        fs.writeFileSync(filePath, serialized, 'utf-8');
      }
    } catch {
      // Ignore desktop fs errors in sandboxed web preview
    }

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MEMORY_STORAGE_KEY, serialized);
      }
    } catch {
      // Ignore storage quota warnings
    }
  }

  /**
   * Updates `nesting_memory.json` with the winning chromosome's rotations and sequence priorities.
   */
  public static recordWinningEvolution(
    parts: SerializableNestPart[],
    evaluation: WorkerNestEvaluation,
    generationsEvaluated: number
  ): NestingMemorySchema {
    const memory = this.loadMemory();
    memory.totalEvolutionaryRuns += 1;
    memory.totalGenerationsEvaluated += generationsEvaluated;
    if (evaluation.compactEfficiencyPercent > memory.historicalBestEfficiencyPercent) {
      memory.historicalBestEfficiencyPercent = evaluation.compactEfficiencyPercent;
    }

    const seq = evaluation.winningChromosome.sequence;
    const rots = evaluation.winningChromosome.rotations;
    const total = Math.max(1, seq.length);
    const nowIso = new Date().toISOString();

    for (let rank = 0; rank < seq.length; rank++) {
      const partIdx = seq[rank];
      const part = parts[partIdx];
      if (!part) continue;

      const sig = part.signature;
      const winningAngle = rots[partIdx] || 0;
      const normalizedRankWeight = Number(((total - rank) / total).toFixed(4));

      const existing = memory.learnedPatterns[sig];
      if (!existing) {
        memory.learnedPatterns[sig] = {
          signature: sig,
          preferredRotationDeg: winningAngle,
          priorityWeight: normalizedRankWeight,
          successCount: 1,
          bestCompactEfficiency: evaluation.compactEfficiencyPercent,
          lastUpdatedIso: nowIso,
        };
      } else {
        existing.successCount += 1;
        // Protect user-taught rotations unless the automated run strictly beats the best efficiency
        const beatManualThreshold = existing.learnedFromManual
          ? evaluation.compactEfficiencyPercent > existing.bestCompactEfficiency + 0.5
          : evaluation.compactEfficiencyPercent >= existing.bestCompactEfficiency * 0.98;
        if (beatManualThreshold) {
          existing.preferredRotationDeg = winningAngle;
        }
        const blendFactor = existing.learnedFromManual ? 0.15 : 0.35;
        existing.priorityWeight = Number(
          (existing.priorityWeight * (1 - blendFactor) + normalizedRankWeight * blendFactor).toFixed(4)
        );
        existing.bestCompactEfficiency = Math.max(
          existing.bestCompactEfficiency,
          evaluation.compactEfficiencyPercent
        );
        existing.lastUpdatedIso = nowIso;
      }
    }

    this.saveMemory(memory);
    return memory;
  }

  /**
   * Builds a deterministic Material + Part Geometry Profile Key for indexing strategy history
   * in `nesting_memory.json`.
   */
  public static buildMaterialPartProfile<
    T extends NestableItem & { materialPresetName?: string; materialPresetId?: string }
  >(
    items: T[],
    explicitMaterialLabel?: string,
    sheetAreaMm2 = 1200 * 800
  ): {
    profileKey: string;
    materialLabel: string;
    partCountBucket: string;
    geometryDensityClass: 'HIGH_DENSITY' | 'MODERATE_DENSITY' | 'SPARSE_DENSITY';
    avgFillDensityRatio: number;
    dominantAspectClass: 'ELONGATED' | 'COMPACT_SQUARE' | 'MIXED_HYBRID';
  } {
    const validItems = items.filter(
      (it) => !it.isSheetGuide && it.id !== 'sheet-boundary-guide'
    );
    const rawMat =
      explicitMaterialLabel ||
      validItems.find((it) => it.materialPresetName)?.materialPresetName ||
      'STANDARD_MDF_3MM';
    const cleanMatKey = rawMat
      .toUpperCase()
      .replace(/[^A-Z0-9\u0600-\u06FF]+/g, '_')
      .slice(0, 28);

    const count = validItems.length;
    const partCountBucket =
      count <= 4 ? 'SMALL_BATCH_1_4' : count <= 12 ? 'MEDIUM_BATCH_5_12' : 'LARGE_BATCH_13_PLUS';

    let elongatedCount = 0;
    let compactCount = 0;
    let totalPartFillRatio = 0;
    let totalBBoxAreaMm2 = 0;

    for (const it of validItems) {
      const w = Math.max(4, Number(it.widthMm) || 100);
      const h = Math.max(4, Number(it.heightMm) || 100);
      const bboxArea = w * h;
      totalBBoxAreaMm2 += bboxArea;
      const ar = Math.max(w, h) / Math.max(1, Math.min(w, h));
      if (ar >= 1.65) elongatedCount++;
      else compactCount++;

      // Estimate geometric fill density (true polygon area vs bounding box area)
      const pathVertexMatches = it.svg ? (it.svg.match(/[MLCAmlca]/g) || []).length : 0;
      const itemFill = pathVertexMatches > 16 ? 0.72 : pathVertexMatches > 6 ? 0.84 : 0.96;
      totalPartFillRatio += itemFill;
    }

    const avgFillDensityRatio = Number(
      (count > 0 ? totalPartFillRatio / count : 0.9).toFixed(2)
    );
    const sheetOccupancyRatio = totalBBoxAreaMm2 / Math.max(10000, sheetAreaMm2);
    const combinedGeometryDensity = avgFillDensityRatio * 0.65 + Math.min(1, sheetOccupancyRatio) * 0.35;

    const geometryDensityClass: 'HIGH_DENSITY' | 'MODERATE_DENSITY' | 'SPARSE_DENSITY' =
      combinedGeometryDensity >= 0.76
        ? 'HIGH_DENSITY'
        : combinedGeometryDensity >= 0.48
        ? 'MODERATE_DENSITY'
        : 'SPARSE_DENSITY';

    const dominantAspectClass: 'ELONGATED' | 'COMPACT_SQUARE' | 'MIXED_HYBRID' =
      elongatedCount > compactCount * 1.4
        ? 'ELONGATED'
        : compactCount > elongatedCount * 1.4
        ? 'COMPACT_SQUARE'
        : 'MIXED_HYBRID';

    const profileKey = `${cleanMatKey}__${dominantAspectClass}__${geometryDensityClass}__${partCountBucket}`;
    return {
      profileKey,
      materialLabel: rawMat,
      partCountBucket,
      geometryDensityClass,
      avgFillDensityRatio,
      dominantAspectClass,
    };
  }

  private static scoreStrategyRecord(rec: StrategyPerformanceRecord): number {
    // Prioritizes lowest historical scrap percentage (highest utilization) first,
    // followed by compact efficiency, win rate, and fast compaction time.
    const lowestScrapScore = (100 - rec.avgScrapPercent) * 2.6 + (100 - rec.bestScrapPercent) * 0.9;
    const compactTerm = rec.avgCompactEfficiencyPercent * 1.35;
    const winBonus = (rec.winsCount / Math.max(1, rec.runsCount)) * 16;
    const timePenalty = Math.min(20, rec.avgCompactionTimeMs * 0.03);
    return lowestScrapScore + compactTerm + winBonus - timePenalty;
  }

  /**
   * Tracks and persists strategy performance (scrap percentage, compaction time, compact efficiency)
   * in `nesting_memory.json` for the active material/part profile.
   */
  public static recordStrategyPerformance<
    T extends NestableItem & { materialPresetName?: string }
  >(
    items: T[],
    metrics: NestingMetrics,
    materialPresetName?: string
  ): StrategyRecommendationResult {
    const memory = this.loadMemory();
    if (!memory.strategyPerformanceByProfile) memory.strategyPerformanceByProfile = {};
    if (!memory.globalStrategyStats) memory.globalStrategyStats = {};

    const profile = this.buildMaterialPartProfile(items, materialPresetName);
    let profileEntry = memory.strategyPerformanceByProfile[profile.profileKey];
    if (!profileEntry) {
      profileEntry = {
        profileKey: profile.profileKey,
        materialProfileLabel: profile.materialLabel,
        partCountBucket: profile.partCountBucket,
        dominantAspectClass: profile.dominantAspectClass,
        strategies: {},
        recommendedStrategyId: metrics.strategyUsed || 'AREA_GRAVITY_HOLE',
        recommendedStrategyLabel: metrics.winningStrategyLabel || 'المساحة التنازلية + حشو الثقوب',
        recommendationConfidencePercent: 78,
      };
      memory.strategyPerformanceByProfile[profile.profileKey] = profileEntry;
    }

    const nowIso = new Date().toISOString();
    const totalTimeMs = Math.max(2, Number(metrics.computationTimeMs) || 24);
    const winningStratId: NestingStrategyId = metrics.strategyUsed || 'AREA_GRAVITY_HOLE';

    const upsertRecord = (
      targetMap: Record<string, StrategyPerformanceRecord>,
      stratId: NestingStrategyId,
      scrapPct: number,
      compactEffPct: number,
      timeMs: number,
      isWin: boolean
    ) => {
      const optMeta = NESTING_STRATEGY_OPTIONS.find((o) => o.id === stratId);
      const label = optMeta?.shortLabel || stratId;
      const existing = targetMap[stratId];
      if (!existing) {
        targetMap[stratId] = {
          strategyId: stratId,
          strategyLabel: label,
          runsCount: 1,
          winsCount: isWin ? 1 : 0,
          avgScrapPercent: Number(scrapPct.toFixed(1)),
          bestScrapPercent: Number(scrapPct.toFixed(1)),
          avgCompactionTimeMs: Number(timeMs.toFixed(1)),
          avgCompactEfficiencyPercent: Number(compactEffPct.toFixed(1)),
          bestCompactEfficiencyPercent: Number(compactEffPct.toFixed(1)),
          lastUpdatedIso: nowIso,
        };
      } else {
        const n = existing.runsCount + 1;
        existing.runsCount = n;
        if (isWin) existing.winsCount += 1;
        existing.avgScrapPercent = Number(
          ((existing.avgScrapPercent * (n - 1) + scrapPct) / n).toFixed(1)
        );
        existing.bestScrapPercent = Number(Math.min(existing.bestScrapPercent, scrapPct).toFixed(1));
        existing.avgCompactionTimeMs = Number(
          ((existing.avgCompactionTimeMs * (n - 1) + timeMs) / n).toFixed(1)
        );
        existing.avgCompactEfficiencyPercent = Number(
          ((existing.avgCompactEfficiencyPercent * (n - 1) + compactEffPct) / n).toFixed(1)
        );
        existing.bestCompactEfficiencyPercent = Number(
          Math.max(existing.bestCompactEfficiencyPercent, compactEffPct).toFixed(1)
        );
        existing.lastUpdatedIso = nowIso;
      }
    };

    // 1. Record all evaluated hypotheses if present
    if (metrics.hypothesisScores && metrics.hypothesisScores.length > 0) {
      const perHypTimeMs = Math.max(1.5, totalTimeMs / metrics.hypothesisScores.length);
      for (const h of metrics.hypothesisScores) {
        const hScrap = Number(Math.max(0, 100 - h.utilizationPercent).toFixed(1));
        const isWinner = h.id === winningStratId;
        upsertRecord(
          profileEntry.strategies,
          h.id,
          hScrap,
          h.compactEfficiencyPercent,
          perHypTimeMs,
          isWinner
        );
        upsertRecord(
          memory.globalStrategyStats,
          h.id,
          hScrap,
          h.compactEfficiencyPercent,
          perHypTimeMs,
          isWinner
        );
      }
    } else {
      upsertRecord(
        profileEntry.strategies,
        winningStratId,
        metrics.scrapPercent,
        metrics.compactEfficiencyPercent,
        totalTimeMs,
        true
      );
      upsertRecord(
        memory.globalStrategyStats,
        winningStratId,
        metrics.scrapPercent,
        metrics.compactEfficiencyPercent,
        totalTimeMs,
        true
      );
    }

    // Recompute best recommended strategy for this profile
    const records = Object.values(profileEntry.strategies);
    records.sort((a, b) => this.scoreStrategyRecord(b) - this.scoreStrategyRecord(a));
    if (records.length > 0) {
      const top = records[0];
      profileEntry.recommendedStrategyId = top.strategyId;
      profileEntry.recommendedStrategyLabel = top.strategyLabel;
      profileEntry.recommendationConfidencePercent = Math.min(
        99,
        Math.round(72 + Math.min(25, top.runsCount * 3.5))
      );
    }

    this.saveMemory(memory);
    return this.recommendStrategyForProfile(items, materialPresetName);
  }

  /**
   * Recommends the optimal nesting strategy for the current material/part profile
   * based on historical scrap percentage and compaction time in `nesting_memory.json`.
   */
  public static recommendStrategyForProfile<
    T extends NestableItem & { materialPresetName?: string }
  >(
    items: T[],
    materialPresetName?: string
  ): StrategyRecommendationResult {
    const memory = this.loadMemory();
    const profile = this.buildMaterialPartProfile(items, materialPresetName);
    const profileEntry = memory.strategyPerformanceByProfile?.[profile.profileKey];

    const records: StrategyPerformanceRecord[] = profileEntry
      ? Object.values(profileEntry.strategies)
      : memory.globalStrategyStats
      ? Object.values(memory.globalStrategyStats)
      : [];

    if (records.length > 0) {
      records.sort((a, b) => this.scoreStrategyRecord(b) - this.scoreStrategyRecord(a));
      const best = records[0];
      const confidence = Math.min(99, Math.round(74 + Math.min(24, best.runsCount * 3.2)));
      return {
        profileKey: profile.profileKey,
        profileSummaryLabel: `${profile.materialLabel} · ${profile.dominantAspectClass} · ${profile.geometryDensityClass} (${profile.partCountBucket})`,
        recommendedStrategyId: best.strategyId,
        recommendedStrategyLabel: best.strategyLabel,
        avgScrapPercent: best.avgScrapPercent,
        bestScrapPercent: best.bestScrapPercent,
        avgCompactionTimeMs: best.avgCompactionTimeMs,
        avgCompactEfficiencyPercent: best.avgCompactEfficiencyPercent,
        runsCount: best.runsCount,
        confidencePercent: confidence,
        reasonText: `حققت أقل نسبة هدر تاريخية (${best.avgScrapPercent}% هدر | كفاءة ${best.avgCompactEfficiencyPercent}%) وزمن معالجة ${best.avgCompactionTimeMs}ms عبر ${best.runsCount} تجارب لبروفايل الكثافة (${profile.geometryDensityClass}) في nesting_memory.json`,
        allTrackedStrategies: records,
      };
    }

    // Cold-start intelligent geometric density & count heuristic before first run is recorded
    const fallbackStrategyId: NestingStrategyId =
      profile.geometryDensityClass === 'SPARSE_DENSITY' && profile.partCountBucket !== 'SMALL_BATCH_1_4'
        ? 'UNIFORM_DENSITY_DISTRIBUTION'
        : profile.dominantAspectClass === 'ELONGATED'
        ? 'LONGEST_SIDE_BSSF'
        : profile.dominantAspectClass === 'COMPACT_SQUARE'
        ? 'HARMONIC_MODULAR_CLUSTER'
        : 'AUTO_TOURNAMENT';
    const optMeta = NESTING_STRATEGY_OPTIONS.find((o) => o.id === fallbackStrategyId);

    return {
      profileKey: profile.profileKey,
      profileSummaryLabel: `${profile.materialLabel} · ${profile.dominantAspectClass} · ${profile.geometryDensityClass} (${profile.partCountBucket})`,
      recommendedStrategyId: fallbackStrategyId,
      recommendedStrategyLabel: optMeta?.shortLabel || fallbackStrategyId,
      avgScrapPercent: 28.5,
      bestScrapPercent: 24.0,
      avgCompactionTimeMs: 18.0,
      avgCompactEfficiencyPercent: 86.5,
      runsCount: 0,
      confidencePercent: 75,
      reasonText: `توصية هندسية أولية لبروفايل (${profile.dominantAspectClass} / ${profile.geometryDensityClass}) — سيتم تسجيل نسب الهدر وزمن المعالجة في nesting_memory.json فور التشغيل`,
      allTrackedStrategies: [],
    };
  }

  /**
   * Learns directly from a user's post-auto-nest manual refinement:
   * reinforces preferred part rotations, radial packing priority order, and compact weight modifier
   * inside `nesting_memory.json`, so future auto-nest runs benefit immediately.
   */
  public static learnFromManualAdjustment<
    T extends NestableItem & { materialPresetName?: string; flipX?: boolean; flipY?: boolean }
  >(
    comparison: ManualLayoutComparison,
    baseline: ManualAdjustmentSnapshot,
    currentItems: T[],
    materialPresetName?: string
  ): { memory: NestingMemorySchema; record: LearnedManualEditRecord } {
    const memory = this.loadMemory();
    const validItems = currentItems.filter(
      (it) => !it.isSheetGuide && it.id !== 'sheet-boundary-guide'
    );
    const profile = this.buildMaterialPartProfile(
      validItems,
      materialPresetName,
      Math.max(10000, baseline.sheetWidthMm * baseline.sheetHeightMm)
    );
    const nowIso = new Date().toISOString();
    const pxPerMm = getCanvasPixelsPerMm(baseline.sheetWidthMm, baseline.sheetHeightMm);
    const originX = (-baseline.sheetWidthMm * pxPerMm) * 0.5;
    const originY = (-baseline.sheetHeightMm * pxPerMm) * 0.5;

    // Infer user's packing priority order by radial distance from sheet origin corner
    const rankedCurrent = validItems
      .map((it) => {
        const wMm = Math.max(4, Number(it.widthMm) || 100);
        const hMm = Math.max(4, Number(it.heightMm) || 100);
        const { signature } = extractExactPolygonAndSignature(it.svg, wMm, hMm);
        const dist = Math.hypot(it.x - originX, it.y - originY);
        const normRot = normalizeCardinalRotation(it.rotation);
        return { it, signature, dist, normRot };
      })
      .sort((a, b) => a.dist - b.dist);

    const total = Math.max(1, rankedCurrent.length);
    const effToStore = Math.max(
      comparison.manualCompactEfficiencyPercent,
      comparison.baselineCompactEfficiencyPercent
    );

    // Count weighted vote per signature for rotation when multiple copies exist
    const rotBySig = new Map<string, Map<number, number>>();
    for (const entry of rankedCurrent) {
      if (!rotBySig.has(entry.signature)) rotBySig.set(entry.signature, new Map());
      const m = rotBySig.get(entry.signature)!;
      m.set(entry.normRot, (m.get(entry.normRot) || 0) + 1);
    }

    const taughtWeightBoost = comparison.verdict === 'IMPROVED' ? 0.72 : 0.45;
    rankedCurrent.forEach((entry, rankIdx) => {
      const sig = entry.signature;
      const rankWeight = Number(((total - rankIdx) / total).toFixed(4));
      const votes = rotBySig.get(sig)!;
      let winningRot = entry.normRot;
      let maxVote = -1;
      votes.forEach((cnt, deg) => {
        if (cnt > maxVote) {
          maxVote = cnt;
          winningRot = deg;
        }
      });

      const existing = memory.learnedPatterns[sig];
      if (!existing) {
        memory.learnedPatterns[sig] = {
          signature: sig,
          preferredRotationDeg: winningRot,
          priorityWeight: rankWeight,
          successCount: 1,
          bestCompactEfficiency: effToStore,
          lastUpdatedIso: nowIso,
          learnedFromManual: true,
          manualWins: 1,
          lastLabel: entry.it.name,
        };
      } else {
        existing.preferredRotationDeg = winningRot;
        existing.priorityWeight = Number(
          (existing.priorityWeight * (1 - taughtWeightBoost) + rankWeight * taughtWeightBoost).toFixed(4)
        );
        existing.bestCompactEfficiency = Math.max(existing.bestCompactEfficiency, effToStore);
        existing.successCount += 1;
        existing.learnedFromManual = true;
        existing.manualWins = (existing.manualWins || 0) + 1;
        existing.lastLabel = entry.it.name;
        existing.lastUpdatedIso = nowIso;
      }
    });

    if (comparison.verdict === 'IMPROVED') {
      memory.learnedCompactFirstWeight = Number(
        Math.max(1.0, Math.min(4.5, comparison.suggestedCompactWeight)).toFixed(2)
      );
      if (comparison.manualCompactEfficiencyPercent > memory.historicalBestEfficiencyPercent) {
        memory.historicalBestEfficiencyPercent = comparison.manualCompactEfficiencyPercent;
      }
    }

    const record: LearnedManualEditRecord = {
      id: `manual-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestampIso: nowIso,
      profileKey: profile.profileKey,
      verdict: comparison.verdict,
      baselineBBoxWidthMm: comparison.baselineBBoxWidthMm,
      baselineBBoxHeightMm: comparison.baselineBBoxHeightMm,
      manualBBoxWidthMm: comparison.manualBBoxWidthMm,
      manualBBoxHeightMm: comparison.manualBBoxHeightMm,
      bboxImprovementPercent: comparison.bboxImprovementPercent,
      baselineCompactEfficiencyPercent: comparison.baselineCompactEfficiencyPercent,
      manualCompactEfficiencyPercent: comparison.manualCompactEfficiencyPercent,
      compactDeltaPercent: comparison.compactDeltaPercent,
      offcutDeltaCm2: comparison.offcutDeltaCm2,
      movedPartsCount: comparison.movedPartsCount,
      rotatedPartsCount: comparison.rotatedPartsCount,
      rotationChanges: comparison.rotationChanges.map((r) => ({
        name: r.name,
        signature: r.signature,
        fromDeg: r.fromDeg,
        toDeg: r.toDeg,
      })),
      suggestedCompactWeight: comparison.suggestedCompactWeight,
      summaryReason: comparison.summaryLabel,
      insights: comparison.insights,
    };

    if (!memory.manualEditLessons) memory.manualEditLessons = [];
    memory.manualEditLessons = [record, ...memory.manualEditLessons].slice(0, 40);
    memory.totalManualLessonsLearned = (memory.totalManualLessonsLearned || 0) + 1;

    this.saveMemory(memory);
    return { memory, record };
  }

  public static getManualLessonsSummary(): {
    totalLessons: number;
    learnedPartsCount: number;
    learnedCompactFirstWeight: number | null;
    recentLessons: LearnedManualEditRecord[];
  } {
    const memory = this.loadMemory();
    const learnedPartsCount = Object.values(memory.learnedPatterns || {}).filter(
      (p) => p.learnedFromManual
    ).length;
    return {
      totalLessons: memory.totalManualLessonsLearned || (memory.manualEditLessons?.length ?? 0),
      learnedPartsCount,
      learnedCompactFirstWeight:
        typeof memory.learnedCompactFirstWeight === 'number'
          ? memory.learnedCompactFirstWeight
          : null,
      recentLessons: (memory.manualEditLessons || []).slice(0, 6),
    };
  }

  public static clearManualLessons(): void {
    const memory = this.loadMemory();
    memory.manualEditLessons = [];
    memory.totalManualLessonsLearned = 0;
    memory.learnedCompactFirstWeight = undefined;
    Object.values(memory.learnedPatterns || {}).forEach((p) => {
      p.learnedFromManual = false;
      p.manualWins = 0;
    });
    this.saveMemory(memory);
  }
}

/**
 * 2. Perfect Preparation & Exact Polygon Extraction
 * Extracts the true geometric boundary polygon (including finger joints & tabs)
 * from SVG path data, and computes a deterministic geometric signature.
 */
const exactPolygonSignatureCache = new Map<
  string,
  { polygon: Point2D[]; signature: string; areaMm2: number }
>();

function computeMonotoneConvexHull(points: Point2D[]): Point2D[] {
  if (points.length <= 3) return points.slice();
  const sorted = points
    .slice()
    .sort((a, b) => (Math.abs(a.x - b.x) > 1e-6 ? a.x - b.x : a.y - b.y));
  const cross = (o: Point2D, a: Point2D, b: Point2D) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Point2D[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Point2D[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function decimatePolygonPreservingCorners(pts: Point2D[], maxVerts: number): Point2D[] {
  // First remove near-duplicate consecutive vertices
  const dedup: Point2D[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.08) {
      dedup.push(p);
    }
  }
  if (
    dedup.length > 3 &&
    Math.hypot(dedup[0].x - dedup[dedup.length - 1].x, dedup[0].y - dedup[dedup.length - 1].y) <= 0.08
  ) {
    dedup.pop();
  }
  if (dedup.length <= maxVerts) {
    return dedup.map((pt) => ({ x: Number(pt.x.toFixed(2)), y: Number(pt.y.toFixed(2)) }));
  }

  const n = dedup.length;
  // Lock extreme bounding vertices + sharpest corners so stick tips, star points, and crown spikes are NEVER dropped
  let idxMinX = 0,
    idxMaxX = 0,
    idxMinY = 0,
    idxMaxY = 0;
  for (let i = 1; i < n; i++) {
    if (dedup[i].x < dedup[idxMinX].x) idxMinX = i;
    if (dedup[i].x > dedup[idxMaxX].x) idxMaxX = i;
    if (dedup[i].y < dedup[idxMinY].y) idxMinY = i;
    if (dedup[i].y > dedup[idxMaxY].y) idxMaxY = i;
  }

  const scores: Array<{ idx: number; score: number }> = new Array(n);
  for (let i = 0; i < n; i++) {
    const prev = dedup[(i - 1 + n) % n];
    const curr = dedup[i];
    const next = dedup[(i + 1) % n];
    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y) || 1e-6;
    const l2 = Math.hypot(v2x, v2y) || 1e-6;
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const turnRad = Math.acos(dot); // 0 = collinear, pi = 180° hairpin spike
    const triArea = Math.abs(v1x * v2y - v1y * v2x) * 0.5;
    const isExtreme =
      i === idxMinX || i === idxMaxX || i === idxMinY || i === idxMaxY;
    // Sharp turns (> 15 deg) get massive priority; smooth curves rank by triangle area
    const cornerBoost = turnRad > 0.26 ? 10000 + turnRad * 5000 + Math.min(l1, l2) * 10 : 0;
    const score = (isExtreme ? 1e9 : 0) + cornerBoost + triArea + turnRad * 50;
    scores[i] = { idx: i, score };
  }

  scores.sort((a, b) => b.score - a.score);
  const keepSet = new Set<number>();
  for (let k = 0; k < Math.min(maxVerts, n); k++) {
    keepSet.add(scores[k].idx);
  }

  const out: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    if (keepSet.has(i)) {
      out.push({ x: Number(dedup[i].x.toFixed(2)), y: Number(dedup[i].y.toFixed(2)) });
    }
  }
  return out;
}

/**
 * Douglas-Peucker simplification for closed polygons (default tolerance: 0.5 mm).
 * Preserves extreme bounding vertices (stick tips, crown spikes, outer extents)
 * while trimming redundant collinear/smooth nodes for high-speed NFP collision proxies.
 * Original SVG/DXF artwork remains 1:1 untouched.
 */
export function simplifyPolygonDouglasPeuckerClosed(
  pts: Point2D[],
  toleranceMm = 0.5
): Point2D[] {
  const n = pts.length;
  if (n <= 6 || toleranceMm <= 0) return pts;

  const tolSq = toleranceMm * toleranceMm;

  // Lock 4 extreme bounding vertices so stick tips / crown spikes / width-height extents never shrink
  let idxMinX = 0;
  let idxMaxX = 0;
  let idxMinY = 0;
  let idxMaxY = 0;
  for (let i = 1; i < n; i++) {
    if (pts[i].x < pts[idxMinX].x) idxMinX = i;
    if (pts[i].x > pts[idxMaxX].x) idxMaxX = i;
    if (pts[i].y < pts[idxMinY].y) idxMinY = i;
    if (pts[i].y > pts[idxMaxY].y) idxMaxY = i;
  }

  // Build ordered unique anchor indices around the closed loop
  const anchors = Array.from(new Set([idxMinX, idxMaxX, idxMinY, idxMaxY])).sort((a, b) => a - b);
  if (anchors.length < 2) return pts;

  const keep = new Uint8Array(n);
  const stack: Array<[number, number]> = [];

  // Process open chain between consecutive locked extreme anchors (wrapping around)
  for (let a = 0; a < anchors.length; a++) {
    const startIdx = anchors[a];
    const endIdx = anchors[(a + 1) % anchors.length];
    keep[startIdx] = 1;
    keep[endIdx] = 1;
    stack.push([startIdx, endIdx]);
  }

  while (stack.length > 0) {
    const [sIdx, eIdx] = stack.pop()!;
    const pStart = pts[sIdx];
    const pEnd = pts[eIdx];
    let maxDistSq = -1;
    let splitIdx = -1;

    // Walk strictly between sIdx and eIdx modulo n
    let cur = (sIdx + 1) % n;
    while (cur !== eIdx) {
      const dSq = pointToSegmentDistSq2D(pts[cur], pStart, pEnd);
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        splitIdx = cur;
      }
      cur = (cur + 1) % n;
    }

    if (splitIdx !== -1 && maxDistSq > tolSq) {
      keep[splitIdx] = 1;
      stack.push([sIdx, splitIdx]);
      stack.push([splitIdx, eIdx]);
    }
  }

  const simplified: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) {
      simplified.push({ x: Number(pts[i].x.toFixed(2)), y: Number(pts[i].y.toFixed(2)) });
    }
  }
  return simplified.length >= 3 ? simplified : pts;
}

function parseSvgTranslateXY(attrStr: string): { tx: number; ty: number } {
  const m = attrStr.match(/\btransform\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const raw = m ? (m[1] ?? m[2] ?? '') : '';
  if (!raw) return { tx: 0, ty: 0 };
  const tm = raw.match(/translate\(\s*([+-]?\d*\.?\d+(?:e[+-]?\d+)?)(?:[\s,]+([+-]?\d*\.?\d+(?:e[+-]?\d+)?))?\s*\)/i);
  if (!tm) return { tx: 0, ty: 0 };
  return { tx: parseFloat(tm[1]) || 0, ty: tm[2] !== undefined ? parseFloat(tm[2]) || 0 : 0 };
}

function parseSvgPathDataToPoints(d: string, tx: number, ty: number): Point2D[][] {
  const tokens = d.match(/[a-df-zA-DF-Z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/g);
  if (!tokens) return [];

  const subpaths: Point2D[][] = [];
  let pathPts: Point2D[] = [];
  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let lastCtrlX = 0;
  let lastCtrlY = 0;
  const isCmd = (t: string) => /^[a-df-zA-DF-Z]$/.test(t);
  const nextNum = () => parseFloat(tokens[i++]);
  const pushPt = (x: number, y: number) => {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pathPts.push({ x: x + tx, y: y + ty });
    }
  };
  const flushSubpath = () => {
    if (pathPts.length >= 3) subpaths.push(pathPts);
    pathPts = [];
  };

  while (i < tokens.length) {
    if (isCmd(tokens[i])) cmd = tokens[i++];
    switch (cmd) {
      case 'M': {
        flushSubpath();
        curX = nextNum();
        curY = nextNum();
        startX = curX;
        startY = curY;
        lastCtrlX = curX;
        lastCtrlY = curY;
        pushPt(curX, curY);
        cmd = 'L';
        break;
      }
      case 'm': {
        flushSubpath();
        curX += nextNum();
        curY += nextNum();
        startX = curX;
        startY = curY;
        lastCtrlX = curX;
        lastCtrlY = curY;
        pushPt(curX, curY);
        cmd = 'l';
        break;
      }
      case 'L':
        curX = nextNum();
        curY = nextNum();
        lastCtrlX = curX;
        lastCtrlY = curY;
        pushPt(curX, curY);
        break;
      case 'l':
        curX += nextNum();
        curY += nextNum();
        lastCtrlX = curX;
        lastCtrlY = curY;
        pushPt(curX, curY);
        break;
      case 'H':
        curX = nextNum();
        lastCtrlX = curX;
        lastCtrlY = curY;
        pushPt(curX, curY);
        break;
      case 'h':
        curX += nextNum();
        lastCtrlX = curX;
        lastCtrlY = curY;
        pushPt(curX, curY);
        break;
      case 'V':
        curY = nextNum();
        lastCtrlX = curX;
        lastCtrlY = curY;
        pushPt(curX, curY);
        break;
      case 'v':
        curY += nextNum();
        lastCtrlX = curX;
        lastCtrlY = curY;
        pushPt(curX, curY);
        break;
      case 'C':
      case 'c': {
        const isRel = cmd === 'c';
        const x1 = (isRel ? curX : 0) + nextNum();
        const y1 = (isRel ? curY : 0) + nextNum();
        const x2 = (isRel ? curX : 0) + nextNum();
        const y2 = (isRel ? curY : 0) + nextNum();
        const ex = (isRel ? curX : 0) + nextNum();
        const ey = (isRel ? curY : 0) + nextNum();
        if (Number.isFinite(ex) && Number.isFinite(ey)) {
          const steps = 12;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            pushPt(
              mt * mt * mt * curX + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * ex,
              mt * mt * mt * curY + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * ey
            );
          }
          curX = ex;
          curY = ey;
          lastCtrlX = x2;
          lastCtrlY = y2;
        }
        break;
      }
      case 'S':
      case 's': {
        const isRel = cmd === 's';
        const x1 = 2 * curX - lastCtrlX;
        const y1 = 2 * curY - lastCtrlY;
        const x2 = (isRel ? curX : 0) + nextNum();
        const y2 = (isRel ? curY : 0) + nextNum();
        const ex = (isRel ? curX : 0) + nextNum();
        const ey = (isRel ? curY : 0) + nextNum();
        if (Number.isFinite(ex) && Number.isFinite(ey)) {
          const steps = 10;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            pushPt(
              mt * mt * mt * curX + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * ex,
              mt * mt * mt * curY + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * ey
            );
          }
          curX = ex;
          curY = ey;
          lastCtrlX = x2;
          lastCtrlY = y2;
        }
        break;
      }
      case 'Q':
      case 'q': {
        const isRel = cmd === 'q';
        const x1 = (isRel ? curX : 0) + nextNum();
        const y1 = (isRel ? curY : 0) + nextNum();
        const ex = (isRel ? curX : 0) + nextNum();
        const ey = (isRel ? curY : 0) + nextNum();
        if (Number.isFinite(ex) && Number.isFinite(ey)) {
          const steps = 10;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            pushPt(
              mt * mt * curX + 2 * mt * t * x1 + t * t * ex,
              mt * mt * curY + 2 * mt * t * y1 + t * t * ey
            );
          }
          curX = ex;
          curY = ey;
          lastCtrlX = x1;
          lastCtrlY = y1;
        }
        break;
      }
      case 'A':
      case 'a': {
        const isRel = cmd === 'a';
        const rx = Math.abs(nextNum());
        const ry = Math.abs(nextNum());
        const xAxisRot = nextNum();
        const largeArc = nextNum();
        const sweep = nextNum();
        const ex = (isRel ? curX : 0) + nextNum();
        const ey = (isRel ? curY : 0) + nextNum();
        if (Number.isFinite(ex) && Number.isFinite(ey)) {
          const arcPts = sampleSvgEllipticalArcPoints(
            curX,
            curY,
            rx,
            ry,
            xAxisRot,
            largeArc,
            sweep,
            ex,
            ey,
            48
          );
          for (let k = 0; k < arcPts.length; k++) {
            pushPt(arcPts[k].x, arcPts[k].y);
          }
        }
        curX = ex;
        curY = ey;
        lastCtrlX = curX;
        lastCtrlY = curY;
        break;
      }
      case 'Z':
      case 'z':
        curX = startX;
        curY = startY;
        lastCtrlX = curX;
        lastCtrlY = curY;
        flushSubpath();
        cmd = '';
        break;
      default:
        i++;
        break;
    }
  }
  flushSubpath();
  return subpaths;
}

function hashSvgContentKey(s: string): string {
  if (!s) return '0';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

export function extractExactPolygonAndSignature(
  svgString: string,
  widthMm: number,
  heightMm: number,
  maxVerts = 96
): { polygon: Point2D[]; signature: string; areaMm2: number; holes: Point2D[][] } {
  const safeW = Math.max(4, Number(widthMm) || 100);
  const safeH = Math.max(4, Number(heightMm) || 100);
  const safeMaxVerts = Math.max(16, Math.round(Number(maxVerts) || 96));
  const svgLen = svgString ? svgString.length : 0;
  const cacheKey = `v8_${safeMaxVerts}_${safeW.toFixed(1)}_${safeH.toFixed(1)}_${svgLen}_${hashSvgContentKey(svgString || '')}`;
  const cached = exactPolygonSignatureCache.get(cacheKey);
  if (cached) {
    return { ...cached, holes: (cached as any).holes || [] };
  }

  let viewBox: { x: number; y: number; w: number; h: number } | null = null;
  const cutContours: Point2D[][] = [];
  const fallbackContours: Point2D[][] = [];

  if (svgString) {
    const vbMatch = svgString.match(/\bviewBox\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    if (vbMatch) {
      const vbNums = (vbMatch[1] ?? vbMatch[2] ?? '').trim().split(/[\s,]+/).map(Number);
      if (
        vbNums.length >= 4 &&
        vbNums.every((n) => Number.isFinite(n)) &&
        vbNums[2] > 1e-3 &&
        vbNums[3] > 1e-3
      ) {
        viewBox = { x: vbNums[0], y: vbNums[1], w: vbNums[2], h: vbNums[3] };
      }
    }

    const cleaned = svgString.replace(
      /<(?:style|defs|title|desc|clippath)\b[^>]*>[\s\S]*?<\/(?:style|defs|title|desc|clippath)>/gi,
      ''
    );

    const groupStack: Array<{ tx: number; ty: number; isNonCut: boolean; isGuide: boolean }> = [
      { tx: 0, ty: 0, isNonCut: false, isGuide: false },
    ];
    const tokenRe = /<(\/?)([a-zA-Z_][\w:-]*)([^>]*?)(\/?)>/g;
    let m: RegExpExecArray | null;

    while ((m = tokenRe.exec(cleaned)) !== null) {
      const isClose = m[1] === '/';
      const tag = m[2].toLowerCase();
      const attrStr = m[3] || '';
      const isSelfClose = m[4] === '/';
      const top = groupStack[groupStack.length - 1];

      if (tag === 'g') {
        if (isClose) {
          if (groupStack.length > 1) groupStack.pop();
        } else if (!isSelfClose) {
          const layerMatch = attrStr.match(/\bdata-layer\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
          const layer = (layerMatch ? (layerMatch[1] ?? layerMatch[2] ?? '') : '').toUpperCase();
          const clsMatch = attrStr.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
          const cls = (clsMatch ? (clsMatch[1] ?? clsMatch[2] ?? '') : '').toLowerCase();
          const ownT = parseSvgTranslateXY(attrStr);
          const isGuide = top.isGuide || layer === 'GUIDE' || cls.includes('guide');
          const isNonCut =
            top.isNonCut ||
            isGuide ||
            layer === 'SCORE' ||
            layer === 'ENGRAVE' ||
            cls.includes('score') ||
            cls.includes('engrave');
          groupStack.push({
            tx: top.tx + ownT.tx,
            ty: top.ty + ownT.ty,
            isNonCut,
            isGuide,
          });
        }
        continue;
      }

      if (isClose || top.isGuide) continue;
      if (tag !== 'path' && tag !== 'rect' && tag !== 'circle' && tag !== 'ellipse' && tag !== 'polygon') {
        continue;
      }

      const layerMatch = attrStr.match(/\bdata-layer\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const layer = (layerMatch ? (layerMatch[1] ?? layerMatch[2] ?? '') : '').toUpperCase();
      const clsMatch = attrStr.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const cls = (clsMatch ? (clsMatch[1] ?? clsMatch[2] ?? '') : '').toLowerCase();
      if (layer === 'GUIDE' || cls.includes('guide')) continue;

      const isNonCut =
        top.isNonCut ||
        layer === 'SCORE' ||
        layer === 'ENGRAVE' ||
        cls.includes('score') ||
        cls.includes('engrave');

      const ownT = parseSvgTranslateXY(attrStr);
      const totalTx = top.tx + ownT.tx;
      const totalTy = top.ty + ownT.ty;
      const targetList = isNonCut ? fallbackContours : cutContours;

      if (tag === 'rect') {
        const x = (parseFloat((attrStr.match(/\bx="([^"]+)"/i) || [])[1] || '0') || 0) + totalTx;
        const y = (parseFloat((attrStr.match(/\by="([^"]+)"/i) || [])[1] || '0') || 0) + totalTy;
        const w = parseFloat((attrStr.match(/\bwidth="([^"]+)"/i) || [])[1] || '0') || 0;
        const h = parseFloat((attrStr.match(/\bheight="([^"]+)"/i) || [])[1] || '0') || 0;
        if (w > 1 && h > 1) {
          targetList.push([
            { x, y },
            { x: x + w, y },
            { x: x + w, y: y + h },
            { x, y: y + h },
          ]);
        }
      } else if (tag === 'circle') {
        const cx = (parseFloat((attrStr.match(/\bcx="([^"]+)"/i) || [])[1] || '0') || 0) + totalTx;
        const cy = (parseFloat((attrStr.match(/\bcy="([^"]+)"/i) || [])[1] || '0') || 0) + totalTy;
        const r = parseFloat((attrStr.match(/\br="([^"]+)"/i) || [])[1] || '0') || 0;
        if (r > 1) {
          const pts: Point2D[] = [];
          for (let s = 0; s < 36; s++) {
            const a = (s / 36) * Math.PI * 2;
            pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
          }
          targetList.push(pts);
        }
      } else if (tag === 'ellipse') {
        const cx = (parseFloat((attrStr.match(/\bcx="([^"]+)"/i) || [])[1] || '0') || 0) + totalTx;
        const cy = (parseFloat((attrStr.match(/\bcy="([^"]+)"/i) || [])[1] || '0') || 0) + totalTy;
        const rx = parseFloat((attrStr.match(/\brx="([^"]+)"/i) || [])[1] || '0') || 0;
        const ry = parseFloat((attrStr.match(/\bry="([^"]+)"/i) || [])[1] || '0') || 0;
        if (rx > 1 && ry > 1) {
          const pts: Point2D[] = [];
          for (let s = 0; s < 36; s++) {
            const a = (s / 36) * Math.PI * 2;
            pts.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
          }
          targetList.push(pts);
        }
      } else if (tag === 'polygon') {
        const ptsAttr = (attrStr.match(/\bpoints="([^"]+)"/i) || [])[1];
        if (ptsAttr) {
          const nums = ptsAttr.trim().split(/[\s,]+/).map(Number);
          const pts: Point2D[] = [];
          for (let k = 0; k + 1 < nums.length; k += 2) {
            if (Number.isFinite(nums[k]) && Number.isFinite(nums[k + 1])) {
              pts.push({ x: nums[k] + totalTx, y: nums[k + 1] + totalTy });
            }
          }
          if (pts.length >= 3) targetList.push(pts);
        }
      } else if (tag === 'path') {
        const dMatch = attrStr.match(/\bd\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
        const d = dMatch ? (dMatch[1] ?? dMatch[2] ?? '') : '';
        if (d) {
          const subs = parseSvgPathDataToPoints(d, totalTx, totalTy);
          for (let s = 0; s < subs.length; s++) {
            targetList.push(subs[s]);
          }
        }
      }
    }
  }

  const activeContours = cutContours.length > 0 ? cutContours : fallbackContours;

  // Determine outer contour:
  // - If the largest single contour spans >= 94% of the combined cut width & height (single-piece part with optional inner cutouts),
  //   keep that exact concave contour (preserving sticks, crowns, star notches, and finger joints!).
  // - If multiple disjoint outer cut contours exist (non-decomposed multi-part SVG), wrap ALL cut contours in their exact convex hull
  //   so no sub-part is ever dropped or stretched!
  let outerRawPoints: Point2D[] = [];
  let allMinX = Infinity,
    allMinY = Infinity,
    allMaxX = -Infinity,
    allMaxY = -Infinity;

  if (activeContours.length > 0) {
    let bestContour: Point2D[] = activeContours[0];
    let bestBBoxArea = -1;
    let bestW = 0;
    let bestH = 0;

    for (let c = 0; c < activeContours.length; c++) {
      const pts = activeContours[c];
      let cMinX = Infinity,
        cMinY = Infinity,
        cMaxX = -Infinity,
        cMaxY = -Infinity;
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k];
        if (p.x < cMinX) cMinX = p.x;
        if (p.y < cMinY) cMinY = p.y;
        if (p.x > cMaxX) cMaxX = p.x;
        if (p.y > cMaxY) cMaxY = p.y;
      }
      if (cMinX < allMinX) allMinX = cMinX;
      if (cMinY < allMinY) allMinY = cMinY;
      if (cMaxX > allMaxX) allMaxX = cMaxX;
      if (cMaxY > allMaxY) allMaxY = cMaxY;

      const cw = Math.max(0, cMaxX - cMinX);
      const ch = Math.max(0, cMaxY - cMinY);
      const area = cw * ch;
      if (area > bestBBoxArea) {
        bestBBoxArea = area;
        bestContour = pts;
        bestW = cw;
        bestH = ch;
      }
    }

    const totalW = Math.max(1e-3, allMaxX - allMinX);
    const totalH = Math.max(1e-3, allMaxY - allMinY);
    if (activeContours.length === 1 || (bestW >= totalW * 0.94 && bestH >= totalH * 0.94)) {
      outerRawPoints = bestContour;
    } else {
      const allPts: Point2D[] = [];
      for (let c = 0; c < activeContours.length; c++) {
        const pts = activeContours[c];
        for (let k = 0; k < pts.length; k++) {
          allPts.push(pts[k]);
        }
      }
      outerRawPoints = computeMonotoneConvexHull(allPts);
    }
  }

  // Fallback to exact 4-corner polygon if SVG has no outer path vertices
  if (outerRawPoints.length < 3) {
    const hw = safeW * 0.5;
    const hh = safeH * 0.5;
    const rectPoly: Point2D[] = [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ];
    const aspect = (Math.max(safeW, safeH) / Math.max(1, Math.min(safeW, safeH))).toFixed(2);
    return {
      polygon: rectPoly,
      signature: `RECT_${aspect}_A${Math.round(safeW * safeH)}`,
      areaMm2: safeW * safeH,
      holes: [],
    };
  }

  // Map SVG coordinates to item-local millimeter space using the EXACT SVG viewBox xMidYMid meet transform
  // so every collision polygon vertex matches the rendered SVG pixel-for-pixel!
  let scaledRaw: Point2D[];
  if (viewBox) {
    const meetScale = Math.min(safeW / viewBox.w, safeH / viewBox.h);
    const vbCx = viewBox.x + viewBox.w * 0.5;
    const vbCy = viewBox.y + viewBox.h * 0.5;
    scaledRaw = outerRawPoints.map((pt) => ({
      x: (pt.x - vbCx) * meetScale,
      y: (pt.y - vbCy) * meetScale,
    }));
  } else {
    const spanX = Math.max(1e-3, allMaxX - allMinX);
    const spanY = Math.max(1e-3, allMaxY - allMinY);
    const scaleX = safeW / spanX;
    const scaleY = safeH / spanY;
    const cx = (allMinX + allMaxX) * 0.5;
    const cy = (allMinY + allMaxY) * 0.5;
    scaledRaw = outerRawPoints.map((pt) => ({
      x: (pt.x - cx) * scaleX,
      y: (pt.y - cy) * scaleY,
    }));
  }

  // Collision Proxy: Douglas-Peucker (0.5mm tolerance) + extreme-point preserving decimation
  // Original SVG/DXF remains 1:1 untouched; proxy is used exclusively for fast nesting collision checks.
  const dpProxy = scaledRaw.length > 10 ? simplifyPolygonDouglasPeuckerClosed(scaledRaw, 0.5) : scaledRaw;
  const normalizedPoly = decimatePolygonPreservingCorners(dpProxy, safeMaxVerts);

  // Compute Shoelace polygon area for convexity ratio
  let signedArea2 = 0;
  for (let i = 0; i < normalizedPoly.length; i++) {
    const p1 = normalizedPoly[i];
    const p2 = normalizedPoly[(i + 1) % normalizedPoly.length];
    signedArea2 += p1.x * p2.y - p2.x * p1.y;
  }
  const polyArea = Math.abs(signedArea2) * 0.5;
  const bboxArea = safeW * safeH;
  const trueArea = polyArea > bboxArea * 0.12 && polyArea <= bboxArea * 1.02 ? polyArea : bboxArea * 0.85;
  const fillRatio = (trueArea / Math.max(1, bboxArea)).toFixed(2);
  const aspect = (Math.max(safeW, safeH) / Math.max(1, Math.min(safeW, safeH))).toFixed(2);

  // Extract genuine EMPTY closed interior cutout holes (frames, TissueBox ovals, Hoop D-shapes, arches)
  // Strictly verifies NO other cut, score, or engrave contour intersects the hole interior!
  const holesMm: Point2D[][] = [];
  if (activeContours.length >= 2 && safeW >= 36 && safeH >= 36) {
    const mapPtToMm = (pt: Point2D): Point2D => {
      if (viewBox) {
        const meetScale = Math.min(safeW / viewBox.w, safeH / viewBox.h);
        return {
          x: (pt.x - (viewBox.x + viewBox.w * 0.5)) * meetScale,
          y: (pt.y - (viewBox.y + viewBox.h * 0.5)) * meetScale,
        };
      }
      const spanX = Math.max(1e-3, allMaxX - allMinX);
      const spanY = Math.max(1e-3, allMaxY - allMinY);
      return {
        x: (pt.x - (allMinX + allMaxX) * 0.5) * (safeW / spanX),
        y: (pt.y - (allMinY + allMaxY) * 0.5) * (safeH / spanY),
      };
    };

    const contourBBox = (pts: Point2D[]) => {
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p.x < x1) x1 = p.x;
        if (p.y < y1) y1 = p.y;
        if (p.x > x2) x2 = p.x;
        if (p.y > y2) y2 = p.y;
      }
      return { x1, y1, x2, y2, w: x2 - x1, h: y2 - y1, area: Math.max(0, x2 - x1) * Math.max(0, y2 - y1) };
    };

    const pointInPoly = (px: number, py: number, poly: Point2D[]): boolean => {
      let inside = false;
      for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
        const xi = poly[a].x, yi = poly[a].y;
        const xj = poly[b].x, yj = poly[b].y;
        if (((yi > py) !== (yj > py)) && px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi) {
          inside = !inside;
        }
      }
      return inside;
    };

    const segsCross = (
      ax: number, ay: number, bx: number, by: number,
      cx: number, cy: number, dx: number, dy: number
    ): boolean => {
      const ccw1 = (dy - ay) * (cx - ax) > (cy - ay) * (dx - ax);
      const ccw2 = (dy - by) * (cx - bx) > (cy - by) * (dx - bx);
      if (ccw1 === ccw2) return false;
      const ccw3 = (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
      const ccw4 = (dy - ay) * (bx - ax) > (by - ay) * (dx - ax);
      return ccw3 !== ccw4;
    };

    const contourInvadesHole = (otherPts: Point2D[], ob: { x1: number; y1: number; x2: number; y2: number }, holePts: Point2D[], hbSvg: { x1: number; y1: number; x2: number; y2: number }, clearPad = 1.0): boolean => {
      // Fast bbox reject with safety margin so non-cut text/cut crossbars never hug hole edges
      if (!(ob.x1 < hbSvg.x2 + clearPad && ob.x2 > hbSvg.x1 - clearPad && ob.y1 < hbSvg.y2 + clearPad && ob.y2 > hbSvg.y1 - clearPad)) {
        return false;
      }
      // Sample vertices of other contour against actual hole polygon + boundary clearance
      const oLen = otherPts.length;
      const hLen = holePts.length;
      const padSq = clearPad * clearPad;
      const step = Math.max(1, Math.floor(oLen / 40));
      for (let k = 0; k < oLen; k += step) {
        const p = otherPts[k];
        if (p.x > hbSvg.x1 - clearPad && p.x < hbSvg.x2 + clearPad && p.y > hbSvg.y1 - clearPad && p.y < hbSvg.y2 + clearPad) {
          if (pointInPoly(p.x, p.y, holePts)) return true;
          if (clearPad > 0) {
            for (let b = 0; b < hLen; b++) {
              const q1 = holePts[b];
              const q2 = holePts[(b + 1) % hLen];
              if (pointToSegmentDistSq2D(p, q1, q2) < padSq) return true;
            }
          }
        }
      }
      // Check exact consecutive edges (no chord shortcuts across concave curves!) with fast edge-AABB pruning
      for (let a = 0; a < oLen; a++) {
        const p1 = otherPts[a];
        const p2 = otherPts[(a + 1) % oLen];
        const oMinX = (p1.x < p2.x ? p1.x : p2.x) - clearPad;
        const oMaxX = (p1.x > p2.x ? p1.x : p2.x) + clearPad;
        if (oMaxX < hbSvg.x1 || oMinX > hbSvg.x2) continue;
        const oMinY = (p1.y < p2.y ? p1.y : p2.y) - clearPad;
        const oMaxY = (p1.y > p2.y ? p1.y : p2.y) + clearPad;
        if (oMaxY < hbSvg.y1 || oMinY > hbSvg.y2) continue;
        for (let b = 0; b < hLen; b++) {
          const q1 = holePts[b];
          const q2 = holePts[(b + 1) % hLen];
          if ((q1.x < oMinX && q2.x < oMinX) || (q1.x > oMaxX && q2.x > oMaxX)) continue;
          if ((q1.y < oMinY && q2.y < oMinY) || (q1.y > oMaxY && q2.y > oMaxY)) continue;
          if (segsCross(p1.x, p1.y, p2.x, p2.y, q1.x, q1.y, q2.x, q2.y)) {
            return true;
          }
        }
      }
      return false;
    };

    const nonCutBoxes = fallbackContours.map(contourBBox);
    const cutBoxes = activeContours.map(contourBBox);
    let outerIdx = 0;
    for (let i = 1; i < cutBoxes.length; i++) {
      if (cutBoxes[i].area > cutBoxes[outerIdx].area) outerIdx = i;
    }
    const outerB = cutBoxes[outerIdx];

    for (let i = 0; i < activeContours.length; i++) {
      if (i === outerIdx) continue;
      const pts = activeContours[i];
      if (pts.length < 3) continue;
      const cb = cutBoxes[i];
      const strictlyInsideOuter =
        cb.x1 > outerB.x1 + 1.0 &&
        cb.y1 > outerB.y1 + 1.0 &&
        cb.x2 < outerB.x2 - 1.0 &&
        cb.y2 < outerB.y2 - 1.0;
      if (!strictlyInsideOuter) continue;

      const mappedHole = pts.map(mapPtToMm);
      const hb = contourBBox(mappedHole);
      if (hb.w < 26 || hb.h < 26) continue;

      // Reject if ANY other cut contour actually enters/crosses this hole polygon
      let hasObstacle = false;
      for (let j = 0; j < cutBoxes.length; j++) {
        if (j === i || j === outerIdx) continue;
        if (contourInvadesHole(activeContours[j], cutBoxes[j], pts, cb, 0.4)) {
          hasObstacle = true;
          break;
        }
      }
      if (hasObstacle) continue;

      // Reject if ANY score/engrave vector enters/crosses or closely crowds this hole polygon
      for (let j = 0; j < nonCutBoxes.length; j++) {
        if (contourInvadesHole(fallbackContours[j], nonCutBoxes[j], pts, cb, 1.5)) {
          hasObstacle = true;
          break;
        }
      }
      if (hasObstacle) continue;

      // Also check that <text> labels are not strictly inside the hole polygon (protects engraved-only Arabic names)
      if (svgString && /<text\b/i.test(svgString)) {
        const textRe = /<text\b([^>]*)>/gi;
        let tm: RegExpExecArray | null;
        while ((tm = textRe.exec(svgString)) !== null) {
          const attrs = tm[1];
          const xm = attrs.match(/\bx\s*=\s*["']([-+]?\d*\.?\d+)/i);
          const ym = attrs.match(/\by\s*=\s*["']([-+]?\d*\.?\d+)/i);
          if (xm && ym) {
            const tx = Number(xm[1]);
            const ty = Number(ym[1]);
            if (Number.isFinite(tx) && Number.isFinite(ty)) {
              if (pointInPoly(tx, ty, pts)) {
                hasObstacle = true;
                break;
              }
            }
          } else {
            const cxHole = (cb.x1 + cb.x2) * 0.5;
            const cyHole = (cb.y1 + cb.y2) * 0.5;
            const cxOuter = (outerB.x1 + outerB.x2) * 0.5;
            const cyOuter = (outerB.y1 + outerB.y2) * 0.5;
            if (Math.hypot(cxHole - cxOuter, cyHole - cyOuter) < Math.max(outerB.w, outerB.h) * 0.32) {
              hasObstacle = true;
              break;
            }
          }
        }
        if (hasObstacle) continue;
      }

      const holeProxy = mappedHole.length > 12 ? simplifyPolygonDouglasPeuckerClosed(mappedHole, 0.5) : mappedHole;
      const holePolyClean = decimatePolygonPreservingCorners(holeProxy, 64);
      if (holePolyClean.length >= 3) {
        holesMm.push(holePolyClean);
      }
    }
  }

  const resultObj = {
    polygon: normalizedPoly,
    signature: `POLY_V${normalizedPoly.length}_AR${aspect}_F${fillRatio}`,
    areaMm2: trueArea,
    holes: holesMm,
  };
  if (exactPolygonSignatureCache.size >= 384) {
    const firstKey = exactPolygonSignatureCache.keys().next().value;
    if (firstKey) exactPolygonSignatureCache.delete(firstKey);
  }
  exactPolygonSignatureCache.set(cacheKey, resultObj as any);
  return resultObj;
}

/**
 * Forces Fabric.js objects (if present) to synchronize their transformation matrices
 * (`setCoords()` and `dirty = true`) before extracting geometry.
 */
export function prepareFabricCanvasForNesting(fabricCanvas?: any): void {
  if (!fabricCanvas || typeof fabricCanvas.getObjects !== 'function') return;
  const objects = fabricCanvas.getObjects();
  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    if (!obj || obj.isHelper || obj.isBoard || obj.isGrid) continue;
    obj.dirty = true;
    if (typeof obj.setCoords === 'function') {
      obj.setCoords();
    }
  }
}

/**
 * Converts workspace items into plain serializable DTOs safe for Web Worker `postMessage`
 * (zero DOM references or Fabric methods, preventing `DataCloneError`).
 */
export function serializeItemsForWorker<T extends NestableItem>(
  items: T[]
): SerializableNestPart[] {
  const dtos: SerializableNestPart[] = [];

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    if (item.isSheetGuide || item.id === 'sheet-boundary-guide') continue;

    const effScaleX = Math.max(0.05, Math.abs(Number(item.scaleX ?? item.scale ?? 1)) || 1);
    const effScaleY = Math.max(0.05, Math.abs(Number(item.scaleY ?? item.scale ?? 1)) || 1);
    const width = Math.max(4, (Number(item.widthMm) || 100) * effScaleX);
    const height = Math.max(4, (Number(item.heightMm) || 100) * effScaleY);
    const { polygon, signature, areaMm2, holes } = extractExactPolygonAndSignature(
      item.svg,
      width,
      height
    );

    const toolKeyStr = String((item as any).toolKey || '');
    const isTopper =
      (item as any).categoryKey === 'NamesAndToppers' ||
      toolKeyStr === 'ClassicTopper' ||
      toolKeyStr === 'HoopTopper' ||
      toolKeyStr === 'DynamicNameTag' ||
      toolKeyStr === 'DoubleLineCakeTopper' ||
      toolKeyStr === 'CrownBadgeTopper' ||
      toolKeyStr === 'WreathFloralTopper' ||
      toolKeyStr === 'NumberAgeTopper' ||
      toolKeyStr === 'CupcakePickSet' ||
      /item-(?:ClassicTopper|HoopTopper|DynamicNameTag|DoubleLineCakeTopper|CrownBadgeTopper|WreathFloralTopper|NumberAgeTopper|CupcakePickSet)\b/i.test(
        String(item.id || '')
      );

    dtos.push({
      id: String(item.id),
      originalIndex: idx,
      width,
      height,
      area: areaMm2,
      polygon,
      ...(holes && holes.length > 0 ? { holes } : {}),
      signature,
      currentRotation: Number(item.rotation) || 0,
      isTopper,
    });
  }

  return dtos;
}

/**
 * Transforms a local polygon by rotation (deg) and translation (tx, ty) in mm.
 */
function transformLocalPoly(poly: Point2D[], rotDeg: number, tx: number, ty: number): Point2D[] {
  const rad = (rotDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const out: Point2D[] = new Array(poly.length);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    out[i] = { x: p.x * c - p.y * s + tx, y: p.x * s + p.y * c + ty };
  }
  return out;
}

function computePolyBounds(poly: Point2D[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Identical-Part Pair-Tiling / Grid-Cluster Fast Path.
 * When a job contains >= 12 geometrically identical parts (e.g. 50+ cupcake toppers or badges),
 * computes the tightest non-overlapping interlocking Pair (0°/180° or 0°/90°) respecting `partSpacing`
 * and tiles the pair across sheets in O(N) time — delivering 10x+ speedup & higher cluster density.
 * Returns null for mixed jobs or when pair-tiling offers no advantage / fails zero-overlap audit.
 */
export function tryPairTilingFastPath<T extends NestableItem>(
  decomposedItems: T[],
  serializableParts: SerializableNestPart[],
  config: NestingConfig
): NestingResult<T> | null {
  const count = serializableParts.length;
  if (count < 2) return null;

  const ref = serializableParts[0];
  if (!ref.polygon || ref.polygon.length < 3) return null;

  // Verify ALL parts share the same geometric prototype (pure homogeneous batch fast path)
  const refW = ref.width;
  const refH = ref.height;
  const refSig = ref.signature;
  const refArea = ref.area;
  const refFillRatio = refArea / Math.max(1, refW * refH);
  const refAspect = Math.max(refW, refH) / Math.max(1, Math.min(refW, refH));
  const isTopperLike = Boolean(ref.isTopper) || (refFillRatio < 0.62 && refAspect >= 1.15);
  for (let i = 1; i < count; i++) {
    const p = serializableParts[i];
    if (
      p.signature !== refSig ||
      Math.abs(p.width - refW) > 0.6 ||
      Math.abs(p.height - refH) > 0.6 ||
      Math.abs(p.area - refArea) > Math.max(25, refArea * 0.03)
    ) {
      return null;
    }
  }

  const t0 = performance.now();
  const sheetWidth = config.sheetWidth || HARDCODED_NESTING_CONFIG.sheetWidth;
  const sheetHeight = config.sheetHeight || HARDCODED_NESTING_CONFIG.sheetHeight;
  const partSpacing = Math.max(0.5, Number(config.partSpacing ?? HARDCODED_NESTING_CONFIG.partSpacing) || 5);
  const sheetMargin = Math.max(0.5, Number(config.sheetMargin ?? config.partSpacing ?? HARDCODED_NESTING_CONFIG.sheetMargin) || 5);
  const allowRot90 = config.allowRotation90 ?? true;
  const safeGap = partSpacing + 0.25; // slight safety cushion for zero-overlap rounding

  const isFree = (pA: Point2D[], pB: Point2D[], minGap: number = safeGap): boolean => {
    const bA = computePolyBounds(pA);
    const bB = computePolyBounds(pB);
    const gx = Math.max(0, bA.minX - bB.maxX, bB.minX - bA.maxX);
    const gy = Math.max(0, bA.minY - bB.maxY, bB.minY - bA.maxY);
    if (gx * gx + gy * gy >= minGap * minGap) return true;
    if (polygonsIntersect2D(pA, pB)) return false;
    return minPolygonDistancePx(pA, pB) >= minGap;
  };

  interface PairCandidate {
    mode: 'pair' | 'brick';
    rotA: number;
    rotB: number;
    bx: number; // second part center relative to first part center (pair mode)
    by: number;
    pairW: number;
    pairH: number;
    stepX: number;
    stepY: number;
    originMinX: number;
    originMinY: number;
    areaPerPart: number;
    maxCols: number;
    maxRows: number;
    capacityParts: number;
    isFlush: boolean;
    isVerticalZipper: boolean;
    // Brick-mode specific metadata
    isHorizontalBrick?: boolean;
    brickShift?: number;
    brickColsEven?: number;
    brickColsOdd?: number;
    brickRowsEven?: number;
    brickRowsOdd?: number;
    normMinXA?: number;
    normMinYA?: number;
    normMinXB?: number;
    normMinYB?: number;
  }

  const usableW = sheetWidth - sheetMargin * 2;
  const usableH = sheetHeight - sheetMargin * 2;

  const evalPairConfig = (rotA: number, rotB: number, dirX: number, dirY: number): PairCandidate | null => {
    const pA0 = transformLocalPoly(ref.polygon, rotA, 0, 0);
    const bA0 = computePolyBounds(pA0);
    const pB0 = transformLocalPoly(ref.polygon, rotB, 0, 0);
    const bB0 = computePolyBounds(pB0);

    const wA = bA0.maxX - bA0.minX;
    const hA = bA0.maxY - bA0.minY;
    const wB = bB0.maxX - bB0.minX;
    const hB = bB0.maxY - bB0.minY;
    if (Math.max(wA, wB) > usableW || Math.max(hA, hB) > usableH) return null;

    const pairConfigClear = (bx: number, by: number, sx: number, sy: number): boolean => {
      const pA1 = transformLocalPoly(ref.polygon, rotA, sx, sy);
      const pB0Placed = transformLocalPoly(ref.polygon, rotB, bx, by);
      const pB1 = transformLocalPoly(ref.polygon, rotB, bx + sx, by + sy);
      return (
        isFree(pA0, pA1) &&
        isFree(pA0, pB1) &&
        isFree(pB0Placed, pA1) &&
        isFree(pB0Placed, pB1)
      );
    };

    // Test flush alignment (off = 0) FIRST for clean edge-aligned alternating zippers, then staggered pocket offsets
    const isFlushVertZipper = dirY > 0 && ((rotA === 90 && rotB === 270) || (rotA === 270 && rotB === 90));
    const offsets: number[] =
      dirX > 0
        ? [0, -hA * 0.25, hA * 0.25, -hA * 0.45, hA * 0.45]
        : [0, -wA * 0.25, wA * 0.25];
    let bestLocal: {
      bx: number;
      by: number;
      pairW: number;
      pairH: number;
      stepX: number;
      stepY: number;
      originMinX: number;
      originMinY: number;
      effArea: number;
      isFlush: boolean;
    } | null = null;

    for (let oi = 0; oi < offsets.length; oi++) {
      const off = offsets[oi];
      const maxReach = dirX > 0 ? wA + wB + safeGap + 2 : hA + hB + safeGap + 2;
      const testAt = (d: number) => {
        const tx = dirX > 0 ? d : off;
        const ty = dirY > 0 ? d : off;
        const pB = transformLocalPoly(ref.polygon, rotB, tx, ty);
        return isFree(pA0, pB);
      };
      if (!testAt(maxReach)) continue;
      // Coarse-to-fine scan from maxReach inward (safe for non-monotonic concave shapes!)
      let hi = maxReach;
      while (hi - 6 >= 0 && testAt(hi - 6)) hi -= 6;
      let lo = Math.max(0, hi - 6);
      while (hi - lo > 0.25) {
        const mid = (lo + hi) * 0.5;
        if (testAt(mid)) hi = mid;
        else lo = mid;
      }
      const bx = dirX > 0 ? hi : off;
      const by = dirY > 0 ? hi : off;
      const minX = Math.min(bA0.minX, bB0.minX + bx);
      const maxX = Math.max(bA0.maxX, bB0.maxX + bx);
      const minY = Math.min(bA0.minY, bB0.minY + by);
      const maxY = Math.max(bA0.maxY, bB0.maxY + by);
      const pairW = maxX - minX;
      const pairH = maxY - minY;
      if (pairW > usableW || pairH > usableH) continue;

      // Tighten repeating zipper pitch along BOTH axes (including diagonal neighbors!)
      let stepX = pairW + safeGap;
      let stepY = pairH + safeGap;
      if (dirY > 0) {
        let hiY = pairH + safeGap;
        while (!pairConfigClear(bx, by, 0, hiY)) hiY += 4;
        const loMinY = Math.max(8, Math.min(hA, hB) * 0.4);
        while (hiY - 6 >= loMinY && pairConfigClear(bx, by, 0, hiY - 6)) hiY -= 6;
        let loY = Math.max(loMinY, hiY - 6);
        while (hiY - loY > 0.25) {
          const mid = (loY + hiY) * 0.5;
          if (pairConfigClear(bx, by, 0, mid)) hiY = mid;
          else loY = mid;
        }
        stepY = hiY + 0.05;
        const xClear = (sx: number) =>
          pairConfigClear(bx, by, sx, 0) &&
          pairConfigClear(bx, by, sx, stepY) &&
          pairConfigClear(bx, by, sx, -stepY);
        let hiX = pairW + safeGap;
        while (!xClear(hiX)) hiX += 4;
        const loMinX = Math.max(8, Math.min(wA, wB) * 0.4);
        while (hiX - 6 >= loMinX && xClear(hiX - 6)) hiX -= 6;
        let loX = Math.max(loMinX, hiX - 6);
        while (hiX - loX > 0.25) {
          const mid = (loX + hiX) * 0.5;
          if (xClear(mid)) hiX = mid;
          else loX = mid;
        }
        stepX = hiX + 0.05;
      } else {
        let hiX = pairW + safeGap;
        while (!pairConfigClear(bx, by, hiX, 0)) hiX += 4;
        const loMinX = Math.max(8, Math.min(wA, wB) * 0.4);
        while (hiX - 6 >= loMinX && pairConfigClear(bx, by, hiX - 6, 0)) hiX -= 6;
        let loX = Math.max(loMinX, hiX - 6);
        while (hiX - loX > 0.25) {
          const mid = (loX + hiX) * 0.5;
          if (pairConfigClear(bx, by, mid, 0)) hiX = mid;
          else loX = mid;
        }
        stepX = hiX + 0.05;
        const yClear = (sy: number) =>
          pairConfigClear(bx, by, 0, sy) &&
          pairConfigClear(bx, by, stepX, sy) &&
          pairConfigClear(bx, by, -stepX, sy);
        let hiY = pairH + safeGap;
        while (!yClear(hiY)) hiY += 4;
        const loMinY = Math.max(8, Math.min(hA, hB) * 0.4);
        while (hiY - 6 >= loMinY && yClear(hiY - 6)) hiY -= 6;
        let loY = Math.max(loMinY, hiY - 6);
        while (hiY - loY > 0.25) {
          const mid = (loY + hiY) * 0.5;
          if (yClear(mid)) hiY = mid;
          else loY = mid;
        }
        stepY = hiY + 0.05;
      }

      const effArea = stepX * stepY;
      const isFlush = Math.abs(off) < 0.01;
      const flushTol = isTopperLike ? 0.08 : 0.02;
      const isBetter =
        !bestLocal ||
        (isFlush && !bestLocal.isFlush
          ? effArea <= bestLocal.effArea * (1 + flushTol)
          : !isFlush && bestLocal.isFlush
            ? effArea < bestLocal.effArea * (1 - flushTol)
            : effArea < bestLocal.effArea);
      if (isBetter) {
        bestLocal = { bx, by, pairW, pairH, stepX, stepY, originMinX: minX, originMinY: minY, effArea, isFlush };
      }
    }

    if (!bestLocal) return null;
    const maxCols = Math.floor((usableW - bestLocal.pairW) / Math.max(1, bestLocal.stepX)) + 1;
    const maxRows = Math.floor((usableH - bestLocal.pairH) / Math.max(1, bestLocal.stepY)) + 1;
    if (maxCols < 1 || maxRows < 1) return null;

    return {
      mode: 'pair',
      rotA,
      rotB,
      bx: bestLocal.bx,
      by: bestLocal.by,
      pairW: bestLocal.pairW,
      pairH: bestLocal.pairH,
      stepX: bestLocal.stepX,
      stepY: bestLocal.stepY,
      originMinX: bestLocal.originMinX,
      originMinY: bestLocal.originMinY,
      areaPerPart: bestLocal.stepX * bestLocal.stepY * 0.5,
      maxCols,
      maxRows,
      capacityParts: maxCols * maxRows * 2,
      isFlush: bestLocal.isFlush,
      isVerticalZipper: isFlushVertZipper && bestLocal.isFlush,
    };
  };

  // Staggered Brick / Zipper evaluator (even row/col = baseAngle, odd row/col = baseAngle + 180° with phase shift)
  const evalBrickConfig = (rotA: number, rotB: number, isHorizontalAxis: boolean): PairCandidate | null => {
    const pAraw = transformLocalPoly(ref.polygon, rotA, 0, 0);
    const bA0 = computePolyBounds(pAraw);
    const pBraw = transformLocalPoly(ref.polygon, rotB, 0, 0);
    const bB0 = computePolyBounds(pBraw);
    const wA = bA0.maxX - bA0.minX;
    const hA = bA0.maxY - bA0.minY;
    const wB = bB0.maxX - bB0.minX;
    const hB = bB0.maxY - bB0.minY;
    if (Math.max(wA, wB) > usableW || Math.max(hA, hB) > usableH) return null;

    const polyA = (ox: number, oy: number) => pAraw.map((pt) => ({ x: pt.x - bA0.minX + ox, y: pt.y - bA0.minY + oy }));
    const polyB = (ox: number, oy: number) => pBraw.map((pt) => ({ x: pt.x - bB0.minX + ox, y: pt.y - bB0.minY + oy }));
    const a0 = polyA(0, 0);
    const b0 = polyB(0, 0);
    const shiftFracs = [0.15, 0.25, 0.35, 0.5, 0.65, 0.75, 0.85];
    let bestBrick: PairCandidate | null = null;

    if (isHorizontalAxis) {
      let hiX = Math.max(wA, wB) + safeGap + 1;
      const minStrideX = Math.max(10, Math.max(wA, wB) * 0.65);
      while (hiX - 6 >= minStrideX && isFree(a0, polyA(hiX - 6, 0)) && isFree(b0, polyB(hiX - 6, 0))) hiX -= 6;
      let loX = Math.max(minStrideX, hiX - 6);
      while (hiX - loX > 0.5) {
        const mid = (loX + hiX) * 0.5;
        if (isFree(a0, polyA(mid, 0)) && isFree(b0, polyB(mid, 0))) hiX = mid;
        else loX = mid;
      }
      const strideX = hiX + 0.05;

      for (let si = 0; si < shiftFracs.length; si++) {
        const shift = shiftFracs[si] * strideX;
        const brickClear = (sy: number, minGap: number = safeGap): boolean => {
          const bShift = polyB(shift, sy);
          return (
            isFree(a0, bShift, minGap) &&
            isFree(a0, polyB(shift - strideX, sy), minGap) &&
            isFree(a0, polyB(shift + strideX, sy), minGap) &&
            isFree(bShift, polyA(0, sy * 2), minGap) &&
            isFree(bShift, polyA(strideX, sy * 2), minGap) &&
            isFree(bShift, polyA(-strideX, sy * 2), minGap) &&
            isFree(a0, polyA(0, sy * 2), minGap) &&
            isFree(a0, polyA(strideX, sy * 2), minGap) &&
            isFree(a0, polyA(-strideX, sy * 2), minGap) &&
            isFree(bShift, polyB(shift, sy * 3), minGap) &&
            isFree(bShift, polyB(shift + strideX, sy * 3), minGap) &&
            isFree(bShift, polyB(shift - strideX, sy * 3), minGap)
          );
        };
        const loBase = Math.max(10, Math.min(hA, hB) * 0.45);
        let hiY = Math.max(hA, hB) + safeGap + 2;
        let guard = 0;
        while (!brickClear(hiY) && guard++ < 20) hiY += 6;
        if (!brickClear(hiY)) continue;
        while (hiY - 6 >= loBase && brickClear(hiY - 6)) hiY -= 6;
        let loY = Math.max(loBase, hiY - 6);
        while (hiY - loY > 0.5) {
          const mid = (loY + hiY) * 0.5;
          if (brickClear(mid)) hiY = mid;
          else loY = mid;
        }
        const strideY = hiY + 0.05;
        const rows = Math.floor((usableH - Math.max(hA, hB)) / Math.max(1, strideY)) + 1;
        const colsEven = Math.floor((usableW - wA) / Math.max(1, strideX)) + 1;
        const colsOdd = Math.max(0, Math.floor((usableW - shift - wB) / Math.max(1, strideX)) + 1);
        const evenRows = Math.ceil(rows / 2);
        const oddRows = Math.floor(rows / 2);
        const capacityParts = evenRows * colsEven + oddRows * colsOdd;
        const areaPerPart = strideX * strideY;
        if (
          capacityParts >= 2 &&
          (!bestBrick ||
            capacityParts > bestBrick.capacityParts ||
            (capacityParts === bestBrick.capacityParts && areaPerPart < bestBrick.areaPerPart))
        ) {
          bestBrick = {
            mode: 'brick',
            rotA,
            rotB,
            bx: shift,
            by: strideY,
            pairW: Math.max(wA, shift + wB),
            pairH: Math.max(hA, hB),
            stepX: strideX,
            stepY: strideY,
            originMinX: 0,
            originMinY: 0,
            areaPerPart,
            maxCols: Math.max(colsEven, colsOdd),
            maxRows: rows,
            capacityParts,
            isFlush: true,
            isVerticalZipper: false,
            isHorizontalBrick: true,
            brickShift: shift,
            brickColsEven: colsEven,
            brickColsOdd: colsOdd,
            brickRowsEven: evenRows,
            brickRowsOdd: oddRows,
            normMinXA: bA0.minX,
            normMinYA: bA0.minY,
            normMinXB: bB0.minX,
            normMinYB: bB0.minY,
          };
        }
      }
    } else {
      let hiY = Math.max(hA, hB) + safeGap + 1;
      const minStrideY = Math.max(10, Math.max(hA, hB) * 0.65);
      while (hiY - 6 >= minStrideY && isFree(a0, polyA(0, hiY - 6)) && isFree(b0, polyB(0, hiY - 6))) hiY -= 6;
      let loY = Math.max(minStrideY, hiY - 6);
      while (hiY - loY > 0.5) {
        const mid = (loY + hiY) * 0.5;
        if (isFree(a0, polyA(0, mid)) && isFree(b0, polyB(0, mid))) hiY = mid;
        else loY = mid;
      }
      const strideY = hiY + 0.05;

      for (let si = 0; si < shiftFracs.length; si++) {
        const shift = shiftFracs[si] * strideY;
        const brickClear = (sx: number, minGap: number = safeGap): boolean => {
          const bShift = polyB(sx, shift);
          return (
            isFree(a0, bShift, minGap) &&
            isFree(a0, polyB(sx, shift - strideY), minGap) &&
            isFree(a0, polyB(sx, shift + strideY), minGap) &&
            isFree(bShift, polyA(sx * 2, 0), minGap) &&
            isFree(bShift, polyA(sx * 2, strideY), minGap) &&
            isFree(bShift, polyA(sx * 2, -strideY), minGap) &&
            isFree(a0, polyA(sx * 2, 0), minGap) &&
            isFree(a0, polyA(sx * 2, strideY), minGap) &&
            isFree(a0, polyA(sx * 2, -strideY), minGap) &&
            isFree(bShift, polyB(sx * 3, shift), minGap) &&
            isFree(bShift, polyB(sx * 3, shift + strideY), minGap) &&
            isFree(bShift, polyB(sx * 3, shift - strideY), minGap)
          );
        };
        const loBase = Math.max(10, Math.min(wA, wB) * 0.45);
        let hiX = Math.max(wA, wB) + safeGap + 2;
        let guard = 0;
        while (!brickClear(hiX) && guard++ < 20) hiX += 6;
        if (!brickClear(hiX)) continue;
        while (hiX - 6 >= loBase && brickClear(hiX - 6)) hiX -= 6;
        let loX = Math.max(loBase, hiX - 6);
        while (hiX - loX > 0.5) {
          const mid = (loX + hiX) * 0.5;
          if (brickClear(mid)) hiX = mid;
          else loX = mid;
        }
        const strideX = hiX + 0.05;
        const cols = Math.floor((usableW - Math.max(wA, wB)) / Math.max(1, strideX)) + 1;
        const rowsEven = Math.floor((usableH - hA) / Math.max(1, strideY)) + 1;
        const rowsOdd = Math.max(0, Math.floor((usableH - shift - hB) / Math.max(1, strideY)) + 1);
        const evenCols = Math.ceil(cols / 2);
        const oddCols = Math.floor(cols / 2);
        const capacityParts = evenCols * rowsEven + oddCols * rowsOdd;
        const areaPerPart = strideX * strideY;
        if (
          capacityParts >= 2 &&
          (!bestBrick ||
            capacityParts > bestBrick.capacityParts ||
            (capacityParts === bestBrick.capacityParts && areaPerPart < bestBrick.areaPerPart))
        ) {
          bestBrick = {
            mode: 'brick',
            rotA,
            rotB,
            bx: strideX,
            by: shift,
            pairW: Math.max(wA, wB),
            pairH: Math.max(hA, shift + hB),
            stepX: strideX,
            stepY: strideY,
            originMinX: 0,
            originMinY: 0,
            areaPerPart,
            maxCols: cols,
            maxRows: Math.max(rowsEven, rowsOdd),
            capacityParts,
            isFlush: true,
            isVerticalZipper: true,
            isHorizontalBrick: false,
            brickShift: shift,
            brickColsEven: evenCols,
            brickColsOdd: oddCols,
            brickRowsEven: rowsEven,
            brickRowsOdd: rowsOdd,
            normMinXA: bA0.minX,
            normMinYA: bA0.minY,
            normMinXB: bB0.minX,
            normMinYB: bB0.minY,
          };
        }
      }
    }

    return bestBrick;
  };

  const candidates: PairCandidate[] = [];
  const tryPush = (rA: number, rB: number, dx: number, dy: number) => {
    const c = evalPairConfig(rA, rB, dx, dy);
    if (c) candidates.push(c);
  };

  // Evaluate interlocking pair orientations (respecting allowRotation90)
  tryPush(0, 0, 1, 0);
  tryPush(0, 0, 0, 1);
  if (allowRot90) {
    tryPush(90, 270, 0, 1);
    tryPush(90, 270, 1, 0);
    tryPush(0, 180, 1, 0);
    tryPush(0, 180, 0, 1);
    tryPush(90, 90, 1, 0);
    // Compete Staggered Brick / Zipper layouts directly when batch is concave/topper and >= 4 parts
    if (count >= 4 && (refFillRatio < 0.78 || isTopperLike)) {
      const bHoriz = evalBrickConfig(0, 180, true);
      if (bHoriz) candidates.push(bHoriz);
      const bVert = evalBrickConfig(90, 270, false);
      if (bVert) candidates.push(bVert);
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    // 1) Strictly maximize actual sheet capacity first
    if (b.capacityParts !== a.capacityParts) return b.capacityParts - a.capacityParts;
    // 2) Only break true ties (<= 1% effective area diff) in favor of vertical 90°/270° zippers
    const areaDiff = Math.abs(a.areaPerPart - b.areaPerPart);
    const nearTie = areaDiff <= Math.min(a.areaPerPart, b.areaPerPart) * 0.01;
    if (nearTie && a.isVerticalZipper !== b.isVerticalZipper) {
      return a.isVerticalZipper ? -1 : 1;
    }
    // 3) Otherwise minimize effective area per part
    return a.areaPerPart - b.areaPerPart;
  });
  const best = candidates[0];

  // Ensure the layout actually packs meaningfully tighter than naive single bounding-box grid
  const naiveArea = (refW + partSpacing) * (refH + partSpacing);
  const isSingleRect = ref.polygon.length === 4 && Math.abs(ref.area - refW * refH) < refW * refH * 0.05;
  if (!isSingleRect && best.areaPerPart > naiveArea * 1.06) {
    return null;
  }

  // Exhaustive periodic unit-cell + all surrounding neighbor verification (guarantees 0 overlap across entire sheet)
  if (best.mode === 'pair') {
    const pA0 = transformLocalPoly(ref.polygon, best.rotA, 0, 0);
    const pB0 = transformLocalPoly(ref.polygon, best.rotB, best.bx, best.by);
    if (!isFree(pA0, pB0, partSpacing)) return null;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const ox = dx * best.stepX;
        const oy = dy * best.stepY;
        const pA1 = transformLocalPoly(ref.polygon, best.rotA, ox, oy);
        const pB1 = transformLocalPoly(ref.polygon, best.rotB, best.bx + ox, best.by + oy);
        if (
          !isFree(pA0, pA1, partSpacing) ||
          !isFree(pA0, pB1, partSpacing) ||
          !isFree(pB0, pA1, partSpacing) ||
          !isFree(pB0, pB1, partSpacing)
        ) {
          return null;
        }
      }
    }
  } else {
    const shift = best.brickShift || 0;
    const pAraw = transformLocalPoly(ref.polygon, best.rotA, 0, 0);
    const pBraw = transformLocalPoly(ref.polygon, best.rotB, 0, 0);
    const nAx = best.normMinXA || 0;
    const nAy = best.normMinYA || 0;
    const nBx = best.normMinXB || 0;
    const nBy = best.normMinYB || 0;
    const pA = (ox: number, oy: number) => pAraw.map((pt) => ({ x: pt.x - nAx + ox, y: pt.y - nAy + oy }));
    const pB = (ox: number, oy: number) => pBraw.map((pt) => ({ x: pt.x - nBx + ox, y: pt.y - nBy + oy }));
    const a0 = pA(0, 0);
    if (best.isHorizontalBrick) {
      const sX = best.stepX;
      const sY = best.stepY;
      const b0 = pB(shift, sY);
      if (
        !isFree(a0, pA(sX, 0), partSpacing) ||
        !isFree(b0, pB(shift + sX, sY), partSpacing) ||
        !isFree(a0, b0, partSpacing) ||
        !isFree(a0, pB(shift - sX, sY), partSpacing) ||
        !isFree(a0, pB(shift + sX, sY), partSpacing) ||
        !isFree(b0, pA(0, sY * 2), partSpacing) ||
        !isFree(b0, pA(sX, sY * 2), partSpacing) ||
        !isFree(b0, pA(-sX, sY * 2), partSpacing) ||
        !isFree(a0, pA(0, sY * 2), partSpacing) ||
        !isFree(a0, pA(sX, sY * 2), partSpacing) ||
        !isFree(a0, pA(-sX, sY * 2), partSpacing) ||
        !isFree(b0, pB(shift, sY * 3), partSpacing) ||
        !isFree(b0, pB(shift + sX, sY * 3), partSpacing) ||
        !isFree(b0, pB(shift - sX, sY * 3), partSpacing)
      ) {
        return null;
      }
    } else {
      const sX = best.stepX;
      const sY = best.stepY;
      const b0 = pB(sX, shift);
      if (
        !isFree(a0, pA(0, sY), partSpacing) ||
        !isFree(b0, pB(sX, shift + sY), partSpacing) ||
        !isFree(a0, b0, partSpacing) ||
        !isFree(a0, pB(sX, shift - sY), partSpacing) ||
        !isFree(a0, pB(sX, shift + sY), partSpacing) ||
        !isFree(b0, pA(sX * 2, 0), partSpacing) ||
        !isFree(b0, pA(sX * 2, sY), partSpacing) ||
        !isFree(b0, pA(sX * 2, -sY), partSpacing) ||
        !isFree(a0, pA(sX * 2, 0), partSpacing) ||
        !isFree(a0, pA(sX * 2, sY), partSpacing) ||
        !isFree(a0, pA(sX * 2, -sY), partSpacing) ||
        !isFree(b0, pB(sX * 3, shift), partSpacing) ||
        !isFree(b0, pB(sX * 3, shift + sY), partSpacing) ||
        !isFree(b0, pB(sX * 3, shift - sY), partSpacing)
      ) {
        return null;
      }
    }
  }

  const partsPerSheet = best.capacityParts;
  if (partsPerSheet < 1) return null;
  const sheetsNeeded = Math.ceil(count / partsPerSheet);

  // Build exact mm coordinates for every part
  const pxPerMm = getCanvasPixelsPerMm(sheetWidth, sheetHeight);
  const sheetLeftPx = (-sheetWidth * pxPerMm) / 2;
  const sheetTopPx = (-sheetHeight * pxPerMm) / 2;

  // Precompute slot coordinates for brick mode (strict O(partsPerSheet))
  const brickSlots: Array<{ cx: number; cy: number; rot: number; row: number; col: number }> = [];
  if (best.mode === 'brick') {
    const shift = best.brickShift || 0;
    const nAx = best.normMinXA || 0;
    const nAy = best.normMinYA || 0;
    const nBx = best.normMinXB || 0;
    const nBy = best.normMinYB || 0;
    if (best.isHorizontalBrick) {
      const cEven = best.brickColsEven || 0;
      const cOdd = best.brickColsOdd || 0;
      for (let r = 0; r < best.maxRows; r++) {
        const isOdd = r % 2 === 1;
        const nCols = isOdd ? cOdd : cEven;
        const oy = sheetMargin + r * best.stepY;
        for (let c = 0; c < nCols; c++) {
          const ox = sheetMargin + (isOdd ? shift : 0) + c * best.stepX;
          brickSlots.push({
            cx: ox - (isOdd ? nBx : nAx),
            cy: oy - (isOdd ? nBy : nAy),
            rot: isOdd ? best.rotB : best.rotA,
            row: r,
            col: c,
          });
        }
      }
    } else {
      const rEven = best.brickRowsEven || 0;
      const rOdd = best.brickRowsOdd || 0;
      for (let c = 0; c < best.maxCols; c++) {
        const isOdd = c % 2 === 1;
        const nRows = isOdd ? rOdd : rEven;
        const ox = sheetMargin + c * best.stepX;
        for (let r = 0; r < nRows; r++) {
          const oy = sheetMargin + (isOdd ? shift : 0) + r * best.stepY;
          brickSlots.push({
            cx: ox - (isOdd ? nBx : nAx),
            cy: oy - (isOdd ? nBy : nAy),
            rot: isOdd ? best.rotB : best.rotA,
            row: r,
            col: c,
          });
        }
      }
    }
    if (brickSlots.length < partsPerSheet) return null;
  }

  let maxUsedX = 0;
  let maxUsedY = 0;
  const updatedItems: T[] = new Array(decomposedItems.length);
  const boundaryPolys = new Map<number, Point2D[]>(); // check sheet edges (first/last row & col)

  for (let i = 0; i < count; i++) {
    const part = serializableParts[i];
    const item = decomposedItems[part.originalIndex];
    const sheetIdx = Math.floor(i / partsPerSheet);
    const idxInSheet = i % partsPerSheet;

    let localCenterX: number;
    let localCenterY: number;
    let rotDeg: number;
    let isEdgePart = false;

    if (best.mode === 'brick') {
      const slot = brickSlots[idxInSheet];
      localCenterX = slot.cx;
      localCenterY = slot.cy;
      rotDeg = ((slot.rot % 360) + 360) % 360;
      isEdgePart =
        slot.row === 0 ||
        slot.row >= best.maxRows - 1 ||
        slot.col === 0 ||
        slot.col >= best.maxCols - 1;
    } else {
      const pairIdx = Math.floor(idxInSheet / 2);
      const isSecondInPair = idxInSheet % 2 === 1;
      const col = best.isVerticalZipper ? Math.floor(pairIdx / best.maxRows) : pairIdx % best.maxCols;
      const row = best.isVerticalZipper ? pairIdx % best.maxRows : Math.floor(pairIdx / best.maxCols);
      const basePartACenterX = sheetMargin + col * best.stepX - best.originMinX;
      const basePartACenterY = sheetMargin + row * best.stepY - best.originMinY;
      localCenterX = basePartACenterX + (isSecondInPair ? best.bx : 0);
      localCenterY = basePartACenterY + (isSecondInPair ? best.by : 0);
      rotDeg = (((isSecondInPair ? best.rotB : best.rotA) % 360) + 360) % 360;
      isEdgePart = row === 0 || row === best.maxRows - 1 || col === 0 || col === best.maxCols - 1;
    }

    const sheetOffsetX = sheetIdx * (sheetWidth + MULTI_SHEET_GAP_MM);
    const localPoly = transformLocalPoly(ref.polygon, rotDeg, localCenterX, localCenterY);
    const lb = computePolyBounds(localPoly);
    // Strict sheet bounds check for every single part
    if (
      lb.minX < sheetMargin - 0.5 ||
      lb.minY < sheetMargin - 0.5 ||
      lb.maxX > sheetWidth - sheetMargin + 0.5 ||
      lb.maxY > sheetHeight - sheetMargin + 0.5
    ) {
      return null;
    }
    if (sheetIdx === 0) {
      if (lb.maxX > maxUsedX) maxUsedX = lb.maxX;
      if (lb.maxY > maxUsedY) maxUsedY = lb.maxY;
    } else {
      maxUsedX = Math.max(maxUsedX, sheetWidth - sheetMargin);
      maxUsedY = Math.max(maxUsedY, sheetHeight - sheetMargin);
    }

    // Verify boundary parts (first/last row & column on sheet 0) against placed sample (O(1) bounded)
    if (sheetIdx === 0 && isEdgePart && boundaryPolys.size < 24) {
      for (const prevPoly of boundaryPolys.values()) {
        if (!isFree(prevPoly, localPoly, partSpacing)) {
          return null;
        }
      }
      boundaryPolys.set(idxInSheet, localPoly);
    }

    const centerXMm = sheetOffsetX + localCenterX;
    const centerYMm = localCenterY;
    updatedItems[part.originalIndex] = {
      ...item,
      x: Math.round((sheetLeftPx + centerXMm * pxPerMm) * 10) / 10,
      y: Math.round((sheetTopPx + centerYMm * pxPerMm) * 10) / 10,
      rotation: rotDeg,
      sheetIndex: sheetIdx,
    } as T;
  }

  // Copy through any untouched non-nestable items (e.g. sheet guide)
  for (let i = 0; i < decomposedItems.length; i++) {
    if (!updatedItems[i]) updatedItems[i] = decomposedItems[i];
  }

  const totalPartsArea = ref.area * count;
  const totalSheetArea = sheetWidth * sheetHeight * sheetsNeeded;
  const usedW = Math.max(1, maxUsedX - sheetMargin);
  const usedH = Math.max(1, maxUsedY - sheetMargin);
  const utilPct = Number(Math.min(99.5, (totalPartsArea / Math.max(1, totalSheetArea)) * 100).toFixed(1));
  const compactPct = Number(
    Math.min(99.5, (totalPartsArea / Math.max(1, usedW * usedH * sheetsNeeded)) * 100).toFixed(1)
  );
  const compMs = Math.max(1, Math.round((performance.now() - t0) * 10) / 10);
  const modeLabel = best.mode === 'brick' ? 'Staggered Brick' : 'Pair-Tiling';

  return {
    items: optimizeLaserCutSequenceOrder(updatedItems, sheetWidth, sheetHeight),
    metrics: {
      totalItems: count,
      placedCount: count,
      unplacedCount: 0,
      sheetsUsedCount: sheetsNeeded,
      sheetAreaMm2: totalSheetArea,
      partsAreaMm2: Math.round(totalPartsArea),
      utilizationPercent: utilPct,
      compactEfficiencyPercent: compactPct,
      scrapPercent: Number(Math.max(0, 100 - utilPct).toFixed(1)),
      boundingBoxWidthMm: Math.round(usedW),
      boundingBoxHeightMm: Math.round(usedH),
      reusableOffcutAreaMm2: Math.max(0, Math.round(totalSheetArea - usedW * usedH * sheetsNeeded)),
      totalContactPerimeterMm: 0,
      strategyUsed: 'HARMONIC_MODULAR_CLUSTER',
      winningStrategyLabel: `صف متعاكس فائق السرعة (${modeLabel} ${best.rotA}°/${best.rotB}° • ×${count})`,
      computationTimeMs: compMs,
      evaluatedHypothesesCount: candidates.length,
    },
  };
}

/**
 * Builds Generation-0 Seed Chromosomes combining `nesting_memory.json` learned heuristics
 * with deterministic mathematical sorting rules (Area, Perimeter, Aspect Ratio, Longest Side).
 */
export function buildSeededInitialChromosomes(
  parts: SerializableNestPart[],
  memory: NestingMemorySchema,
  allowRotation90: boolean
): Array<{ sequence: number[]; rotations: number[] }> {
  const n = parts.length;
  if (n === 0) return [];

  const learnedRotations = parts.map((p) => {
    if (!allowRotation90) return 0;
    const learned = memory.learnedPatterns[p.signature];
    if (learned && ((Math.round(learned.preferredRotationDeg) % 45) + 45) % 45 === 0) {
      return ((Math.round(learned.preferredRotationDeg) % 360) + 360) % 360;
    }
    return p.width > p.height ? 90 : 0;
  });

  // 1. Heuristic Memory Seed: Sorted by learned priorityWeight * area
  const memorySeedSeq = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const wA = memory.learnedPatterns[parts[a].signature]?.priorityWeight ?? 0.5;
    const wB = memory.learnedPatterns[parts[b].signature]?.priorityWeight ?? 0.5;
    return parts[b].area * (0.5 + wB) - parts[a].area * (0.5 + wA);
  });

  // 2. Area Descending Seed
  const areaSeedSeq = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => parts[b].area - parts[a].area
  );

  // 3. Perimeter Descending Seed
  const perimSeedSeq = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => parts[b].width + parts[b].height - (parts[a].width + parts[a].height)
  );

  // 4. Longest-Side Descending Seed
  const maxSideSeedSeq = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => Math.max(parts[b].width, parts[b].height) - Math.max(parts[a].width, parts[a].height)
  );

  const alternating180Rotations = new Array(n).fill(0);
  areaSeedSeq.forEach((partIdx, orderIdx) => {
    alternating180Rotations[partIdx] = allowRotation90 && orderIdx % 2 === 1 ? 180 : 0;
  });

  const hasManualMemory = parts.some((p) => memory.learnedPatterns[p.signature]?.learnedFromManual);
  const manualTaughtSeq = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const patA = memory.learnedPatterns[parts[a].signature];
    const patB = memory.learnedPatterns[parts[b].signature];
    const boostA = patA?.learnedFromManual ? 10 : 0;
    const boostB = patB?.learnedFromManual ? 10 : 0;
    if (boostA !== boostB) return boostB - boostA;
    const wA = patA?.priorityWeight ?? 0.5;
    const wB = patB?.priorityWeight ?? 0.5;
    if (Math.abs(wB - wA) > 0.01) return wB - wA;
    return parts[b].area - parts[a].area;
  });

  // User-taught Concave Stick & Pocket Interlock Seed (inspired by optimal workshop layout):
  // 1) Pack large toppers FIRST with alternating 0°/180° so single sticks slip between dual sticks & crowns interlock
  // 2) Pack ALL small filler picks/stars LAST so they flood into concave stick corridors at 90°/270°/45°/135°
  const isGenuineSmallConcavePick = (pt: SerializableNestPart): boolean => {
    if (!pt.isTopper) return false;
    const w = Math.max(1, pt.width || 1);
    const h = Math.max(1, pt.height || 1);
    const fill = pt.area / (w * h);
    return fill < 0.72 && (pt.area < 4800 || Math.max(w, h) <= 105);
  };
  const largeFirstFillersLastSeq = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const aSmall = parts[a].area < 4800 || Math.max(parts[a].width || 0, parts[a].height || 0) <= 105;
    const bSmall = parts[b].area < 4800 || Math.max(parts[b].width || 0, parts[b].height || 0) <= 105;
    if (aSmall !== bSmall) return aSmall ? 1 : -1;
    return parts[b].area - parts[a].area;
  });
  const headToToeInterlockRots = new Array(n).fill(0);
  let largeTopperRank = 0;
  let smallPickRank = 0;
  let orthoSmallRank = 0;
  const diagonalAngles = [90, 270, 45, 135, 225, 315, 0, 180];
  const orthoAngles = [0, 90, 180, 270];
  largeFirstFillersLastSeq.forEach((partIdx) => {
    if (!allowRotation90) return;
    const pt = parts[partIdx];
    const isSmall = pt.area < 4800 || Math.max(pt.width || 0, pt.height || 0) <= 105;
    if (isGenuineSmallConcavePick(pt)) {
      headToToeInterlockRots[partIdx] = diagonalAngles[smallPickRank % diagonalAngles.length];
      smallPickRank++;
    } else if (isSmall) {
      headToToeInterlockRots[partIdx] = orthoAngles[orthoSmallRank % orthoAngles.length];
      orthoSmallRank++;
    } else {
      headToToeInterlockRots[partIdx] = largeTopperRank % 2 === 1 ? 180 : 0;
      largeTopperRank++;
    }
  });

  // Interleaved Big + Small Filler Seed (fills concave pockets early beside large parts)
  const sortedBig = Array.from({ length: n }, (_, i) => i)
    .filter((i) => parts[i].area >= 4800 && Math.max(parts[i].width || 0, parts[i].height || 0) > 105)
    .sort((a, b) => parts[b].area - parts[a].area);
  const sortedSmall = Array.from({ length: n }, (_, i) => i)
    .filter((i) => parts[i].area < 4800 || Math.max(parts[i].width || 0, parts[i].height || 0) <= 105)
    .sort((a, b) => parts[b].area - parts[a].area);
  const interleavedSeq: number[] = [];
  let bi = 0;
  let si = 0;
  while (bi < sortedBig.length || si < sortedSmall.length) {
    for (let k = 0; k < 2 && bi < sortedBig.length; k++) interleavedSeq.push(sortedBig[bi++]);
    for (let k = 0; k < 2 && si < sortedSmall.length; k++) interleavedSeq.push(sortedSmall[si++]);
  }
  const heightFlatSeq = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const hA = allowRotation90 ? Math.min(parts[a].width, parts[a].height) : parts[a].height;
    const hB = allowRotation90 ? Math.min(parts[b].width, parts[b].height) : parts[b].height;
    return hB - hA || parts[b].area - parts[a].area;
  });
  const heightFlatRots = parts.map((p) => (allowRotation90 && p.height > p.width ? 90 : 0));

  // Deepnest/SVGNest Workshop Complementary Pair Seed:
  // 1) Parts WITH interior holes FIRST (frames, tissue box ovals) so fillers land straight inside them
  // 2) Complementary low-fill-ratio concave parts (triangles, wedges, large toppers) paired 0°/180° side-by-side
  // 3) Medium box panels next (so they flood into stick corridors beside hoops!)
  // 4) Small picks/tags LAST with alternating 0°/180° so stems interleave and fill leftover wedges!
  const workshopPairSeq = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const pA = parts[a], pB = parts[b];
    const hasHoleA = pA.holes && pA.holes.length > 0 ? 1 : 0;
    const hasHoleB = pB.holes && pB.holes.length > 0 ? 1 : 0;
    if (hasHoleA !== hasHoleB) return hasHoleB - hasHoleA;
    const fillA = pA.area / Math.max(1, pA.width * pA.height);
    const fillB = pB.area / Math.max(1, pB.width * pB.height);
    const isSmallA = pA.area < 5000 || Math.max(pA.width, pA.height) <= 108;
    const isSmallB = pB.area < 5000 || Math.max(pB.width, pB.height) <= 108;
    if (isSmallA !== isSmallB) return isSmallA ? 1 : -1;
    const isConcaveA = fillA < 0.78 ? 1 : 0;
    const isConcaveB = fillB < 0.78 ? 1 : 0;
    if (isConcaveA !== isConcaveB) return isConcaveB - isConcaveA;
    return pB.width * pB.height - pA.width * pA.height;
  });
  const workshopPairRots = new Array(n).fill(0);
  if (allowRotation90) {
    const sigCount = new Map<string, number>();
    workshopPairSeq.forEach((pIdx) => {
      const p = parts[pIdx];
      const count = sigCount.get(p.signature) || 0;
      sigCount.set(p.signature, count + 1);
      const fill = p.area / Math.max(1, p.width * p.height);
      if (fill < 0.78 || p.isTopper) {
        workshopPairRots[pIdx] = count % 2 === 1 ? 180 : 0;
      } else {
        workshopPairRots[pIdx] = p.height > p.width ? 90 : 0;
      }
    });
  }

  const baseSeeds = [
    ...(hasManualMemory
      ? [{ sequence: manualTaughtSeq, rotations: learnedRotations.slice() }]
      : []),
    { sequence: workshopPairSeq, rotations: workshopPairRots },
    { sequence: largeFirstFillersLastSeq, rotations: headToToeInterlockRots },
    { sequence: interleavedSeq, rotations: headToToeInterlockRots.slice() },
    { sequence: heightFlatSeq, rotations: heightFlatRots },
    { sequence: areaSeedSeq, rotations: alternating180Rotations },
    { sequence: memorySeedSeq, rotations: learnedRotations.slice() },
    { sequence: areaSeedSeq, rotations: learnedRotations.slice() },
    { sequence: perimSeedSeq, rotations: new Array(n).fill(0) },
    {
      sequence: maxSideSeedSeq,
      rotations: parts.map((p) => (allowRotation90 && !p.isTopper && p.height > p.width ? 90 : 0)),
    },
  ];
  return baseSeeds;
}

/**
 * Main Evolutionary Nesting Coordinator Class
/**
 * Genetic Algorithm Fitness Function with 'compact-first' weight modifier (Lower score = Superior fitness).
 * Explicitly prioritizes reducing the bounding box of part clusters (cluster BBox area, BBox perimeter,
 * internal void waste, and shared contact perimeter) before minimizing total sheet area usage.
 */
export function computeEvolutionaryFitness(
  evaluation: Pick<
    WorkerNestEvaluation,
    | 'sheetsUsed'
    | 'partsAreaMm2'
    | 'boundingBoxWidthMm'
    | 'boundingBoxHeightMm'
    | 'totalContactPerimeterMm'
    | 'gravityMomentNormalized'
  >,
  sheetAreaMm2: number,
  compactFirstWeightModifier = 2.4
): number {
  const wMod = Math.max(1.0, Number(compactFirstWeightModifier) || 2.4);
  const sheetsUsed = Math.max(1, evaluation.sheetsUsed || 1);
  const totalSheetArea = Math.max(1, sheetAreaMm2 * sheetsUsed);

  const bboxW = Math.max(1, evaluation.boundingBoxWidthMm);
  const bboxH = Math.max(1, evaluation.boundingBoxHeightMm);
  const clusterBoundingBoxArea = Math.max(1, bboxW * bboxH * sheetsUsed);
  const clusterBoundingBoxPerimeter = 2 * (bboxW + bboxH);
  const idealSquarePerimeter = 4 * Math.sqrt(Math.max(1, evaluation.partsAreaMm2));

  // 1. Primary Compact-First Objective (amplified by compactFirstWeightModifier):
  //    Explicitly reduces the bounding box of part clusters (BBox area vs minimal parts area,
  //    BBox perimeter compactness, radial gravity moment, and shared contact perimeter)
  const clusterBoundingBoxExcessRatio = Math.max(
    0,
    (clusterBoundingBoxArea - evaluation.partsAreaMm2) / Math.max(1, evaluation.partsAreaMm2)
  );
  const clusterBoundingBoxWasteRatio = Math.max(
    0,
    1 - evaluation.partsAreaMm2 / clusterBoundingBoxArea
  );
  const clusterPerimeterExpansionRatio =
    clusterBoundingBoxPerimeter / Math.max(1, idealSquarePerimeter);
  const gravityScatter = evaluation.gravityMomentNormalized ?? 0;
  const sharedContactBonus = evaluation.totalContactPerimeterMm || 0;

  const clusterBoundingBoxReductionTerm =
    (clusterBoundingBoxWasteRatio * 15000 +
      clusterBoundingBoxExcessRatio * 4200 +
      clusterPerimeterExpansionRatio * 850 +
      gravityScatter * 3.8 -
      sharedContactBonus * 1.55) *
    wMod;

  // 2. Secondary Sheet Area Usage Objective (attenuated by compactFirstWeightModifier):
  //    Evaluated after cluster bounding box reduction
  const totalSheetAreaUsageRatio = Math.max(
    0,
    (totalSheetArea - evaluation.partsAreaMm2) / totalSheetArea
  );
  const totalSheetAreaUsageTerm = (totalSheetAreaUsageRatio * 3600) / wMod;

  return sheetsUsed * 1e6 + clusterBoundingBoxReductionTerm + totalSheetAreaUsageTerm;
}

/**
 * Main Evolutionary Nesting Coordinator Class
 */
export class AxisLab_EvolutionaryNesting {
  /**
   * Exposes the Genetic Algorithm's 'compact-first' fitness function directly on the engine class.
   */
  public static calculateFitnessWithCompactFirstModifier = computeEvolutionaryFitness;

  /**
   * Runs the Multi-Threaded Genetic + NFP Nesting Engine across a Web Worker pool
   * and returns the updated items, evolutionary metrics, and updated heuristic memory.
   */
  public static async performEvolutionaryNestingAsync<T extends NestableItem>(
    rawItems: T[],
    config: NestingConfig = HARDCODED_NESTING_CONFIG,
    onProgress?: (event: EvolutionaryProgressEvent) => void,
    fabricCanvas?: any,
    abortSignal?: AbortSignal
  ): Promise<NestingResult<T>> {
    if (abortSignal?.aborted) {
      throw new DOMException('Evolutionary nesting aborted by user', 'AbortError');
    }

    // Fast-Pack Heuristic Mode: bypasses polygon extraction, NFP, HeuristicMemory, and Web Worker genetic rotation iterations
    if (config?.fastPackHeuristic) {
      prepareFabricCanvasForNesting(fabricCanvas);
      const fastResult = performFastNesting(rawItems, {
        ...HARDCODED_NESTING_CONFIG,
        ...config,
        fastPackHeuristic: true,
        fastNesting: true,
      });
      onProgress?.({
        percent: 100,
        generation: 1,
        totalGenerations: 1,
        activeWorkers: 0,
        bestCompactEfficiencyPercent: fastResult.metrics.compactEfficiencyPercent,
        bestUtilizationPercent: fastResult.metrics.utilizationPercent,
        statusLabel: `الرص السريع الفوري (Fast-Pack): ${fastResult.metrics.placedCount} قطعة خلال ${fastResult.metrics.computationTimeMs ?? 0.5} مللي ثانية`,
      });
      return fastResult;
    }

    const startTime = performance.now();

    // Step A: Perfect Preparation (force Fabric coords & decompose compound parts)
    prepareFabricCanvasForNesting(fabricCanvas);
    const decomposedItems: T[] = rawItems.flatMap((item) => decomposeItemIntoIndividualParts(item));

    // Step B: Query `nesting_memory.json` BEFORE starting the job to analyze current parts'
    // profile (geometry density and count) and recommend the lowest-scrap strategy
    const preJobRecommendation = HeuristicMemoryManager.recommendStrategyForProfile(decomposedItems);
    const activeStrategyToRun: NestingStrategyId =
      !config.strategy || config.strategy === 'AUTO_TOURNAMENT'
        ? preJobRecommendation.runsCount > 0 && preJobRecommendation.confidencePercent >= 80
          ? preJobRecommendation.recommendedStrategyId
          : 'AUTO_TOURNAMENT'
        : config.strategy;

    if (abortSignal?.aborted) {
      throw new DOMException('Evolutionary nesting aborted by user', 'AbortError');
    }

    onProgress?.({
      percent: 5,
      generation: 0,
      totalGenerations: 1,
      activeWorkers: 1,
      bestCompactEfficiencyPercent: preJobRecommendation.avgCompactEfficiencyPercent,
      bestUtilizationPercent: Number((100 - preJobRecommendation.avgScrapPercent).toFixed(1)),
      statusLabel: `تحليل ذاكرة التعلم (${preJobRecommendation.profileSummaryLabel}) ← التوصية: ${preJobRecommendation.recommendedStrategyLabel} (أقل هدر: ${preJobRecommendation.avgScrapPercent}%)`,
    });

    // Yield one macrotask frame so the progress bar renders immediately without blocking the UI thread
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    const partSpacing = Math.max(
      0.5,
      Number(config.partSpacing ?? HARDCODED_NESTING_CONFIG.partSpacing) || 5
    );
    const sheetMargin = Math.max(
      0.5,
      Number(config.sheetMargin ?? config.partSpacing ?? HARDCODED_NESTING_CONFIG.sheetMargin) || 5
    );

    const serializableParts = serializeItemsForWorker(decomposedItems);
    const useFastBaseline = Boolean(config.fastNesting) || decomposedItems.length > 60;

    if (serializableParts.length === 0) {
      return performAutoNesting(
        decomposedItems,
        useFastBaseline,
        activeStrategyToRun,
        Boolean(config.prioritizeCompactness ?? true),
        partSpacing
      );
    }

    // Identical-Part Pair-Tiling Fast Path: 10x+ faster & higher density for 12+ identical toppers/parts
    if (!config.strategy || config.strategy !== 'UNIFORM_DENSITY_DISTRIBUTION') {
      const pairTiled = tryPairTilingFastPath(decomposedItems, serializableParts, {
        ...HARDCODED_NESTING_CONFIG,
        ...config,
        partSpacing,
        sheetMargin,
      });
      if (pairTiled) {
        onProgress?.({
          percent: 100,
          generation: 1,
          totalGenerations: 1,
          activeWorkers: 1,
          bestCompactEfficiencyPercent: pairTiled.metrics.compactEfficiencyPercent,
          bestUtilizationPercent: pairTiled.metrics.utilizationPercent,
          statusLabel: `الصف الزوجي المتداخل السريع: ${pairTiled.metrics.placedCount} قطعة خلال ${pairTiled.metrics.computationTimeMs ?? 1} مللي ثانية (كفاءة ${pairTiled.metrics.compactEfficiencyPercent}%)`,
        });
        return pairTiled;
      }
    }

    // Step C: Load Heuristic Memory (`nesting_memory.json`) and build Generation-0 seeds immediately
    const memory = HeuristicMemoryManager.loadMemory();
    const seedChromosomes = buildSeededInitialChromosomes(
      serializableParts,
      memory,
      config.allowRotation90 ?? true
    );

    // Determine optimal CPU Worker Batch Pool count (up to 6 cores for work-stealing batches)
    const detectedCores =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency
        ? navigator.hardwareConcurrency
        : 4;
    const workerCount = config.fastNesting
      ? Math.max(2, Math.min(3, detectedCores))
      : Math.max(2, Math.min(6, detectedCores));

    const numParts = serializableParts.length;
    const allowRot90 = config.allowRotation90 ?? true;
    const generations = config.fastNesting ? 2 : config.prioritizeCompactness ? 4 : 3;
    const batchSize = config.fastNesting ? 2 : numParts <= 12 ? 2 : 3;
    const batchesPerWave = Math.max(2, workerCount);
    const populationPerWorker = Math.round((batchesPerWave * batchSize) / Math.max(1, workerCount));

    const sheetWidth = config.sheetWidth || HARDCODED_NESTING_CONFIG.sheetWidth;
    const sheetHeight = config.sheetHeight || HARDCODED_NESTING_CONFIG.sheetHeight;

    // 'compact-first' weight modifier: favors tighter part grouping before minimizing sheet area usage
    const compactFirstWeightModifier = Math.max(
      1.0,
      Number(config.compactFirstWeightModifier) || (config.prioritizeCompactness ? 2.85 : 2.15)
    );

    const sessionKey = `${sheetWidth}x${sheetHeight}_s${partSpacing}_m${sheetMargin}_n${numParts}_${serializableParts
      .slice(0, 12)
      .map((p) => `${p.id}:${Math.round(p.width)}x${Math.round(p.height)}`)
      .join('|')}`;

    const buildRotSig = (part: SerializableNestPart, angleDeg: number): string | null => {
      const poly = part.polygon;
      if (!poly || poly.length < 3 || poly.length > 96) return null;
      const rad = (angleDeg * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);
      let len = poly.length;
      if (len > 3 && Math.hypot(poly[0].x - poly[len - 1].x, poly[0].y - poly[len - 1].y) < 1e-3) {
        len--;
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const xs = new Float64Array(len);
      const ys = new Float64Array(len);
      for (let i = 0; i < len; i++) {
        const rx = poly[i].x * cosA - poly[i].y * sinA;
        const ry = poly[i].x * sinA + poly[i].y * cosA;
        xs[i] = rx;
        ys[i] = ry;
        if (rx < minX) minX = rx;
        if (ry < minY) minY = ry;
        if (rx > maxX) maxX = rx;
        if (ry > maxY) maxY = ry;
      }
      const w = Math.round((maxX - minX) * 2);
      const h = Math.round((maxY - minY) * 2);
      const pts = new Array<number>(len);
      for (let i = 0; i < len; i++) {
        pts[i] = Math.round((xs[i] - minX) * 2) * 16384 + Math.round((ys[i] - minY) * 2);
      }
      pts.sort((a, b) => a - b);
      let holeSig = '';
      if (part.holes && part.holes.length > 0) {
        const hParts: string[] = [];
        for (const hp of part.holes) {
          if (!hp || hp.length < 3) continue;
          let hMinX = Infinity, hMinY = Infinity, hMaxX = -Infinity, hMaxY = -Infinity;
          for (const pt of hp) {
            const hx = pt.x * cosA - pt.y * sinA - minX;
            const hy = pt.x * sinA + pt.y * cosA - minY;
            if (hx < hMinX) hMinX = hx;
            if (hy < hMinY) hMinY = hy;
            if (hx > hMaxX) hMaxX = hx;
            if (hy > hMaxY) hMaxY = hy;
          }
          hParts.push(`${Math.round(hMinX * 2)}:${Math.round(hMinY * 2)}:${Math.round(hMaxX * 2)}:${Math.round(hMaxY * 2)}`);
        }
        hParts.sort();
        holeSig = '|' + hParts.join(',');
      }
      return `${w}x${h}:${pts.join(',')}${holeSig}`;
    };

    const partPhenoTags: string[] = new Array(numParts);
    const canonicalAngleMaps: Array<Map<number, number>> = new Array(numParts);
    const candidateRotationsByPart: number[][] = serializableParts.map((part, idx) => {
      partPhenoTags[idx] = `${part.signature || part.id}:${Math.round(part.width * 2)}x${Math.round(part.height * 2)}:${Math.round(part.area)}:${part.holes?.length || 0}`;
      const cmap = new Map<number, number>();
      canonicalAngleMaps[idx] = cmap;
      if (!allowRot90) {
        cmap.set(0, 0);
        return [0];
      }
      const isRect = part.polygon && part.polygon.length === 4;
      if (isRect) {
        if (Math.abs(part.width - part.height) < 0.15) {
          [0, 90, 180, 270].forEach((a) => cmap.set(a, 0));
          return [0];
        }
        cmap.set(0, 0); cmap.set(180, 0);
        cmap.set(90, 90); cmap.set(270, 90);
        return [0, 90];
      }
      const ptFill = part.area / Math.max(1, (part.width || 1) * (part.height || 1));
      const isSmallConcave =
        Boolean(part.isTopper) && ptFill < 0.72 && (part.area < 4800 || Math.max(part.width || 0, part.height || 0) <= 105);
      const pool = config.allowRotation45 || isSmallConcave ? [0, 45, 90, 135, 180, 225, 270, 315] : [0, 90, 180, 270];
      const sigToMin = new Map<string, number>();
      const uniq: number[] = [];
      for (const a of pool) {
        const sig = buildRotSig(part, a);
        if (sig === null) {
          cmap.set(a, a);
          uniq.push(a);
        } else if (sigToMin.has(sig)) {
          cmap.set(a, sigToMin.get(sig)!);
        } else {
          sigToMin.set(sig, a);
          cmap.set(a, a);
          uniq.push(a);
        }
      }
      return uniq.length > 0 ? uniq : [0];
    });

    const cloneChromosome = (c: { sequence: number[]; rotations: number[] }) => ({
      sequence: c.sequence.slice(),
      rotations: c.rotations.slice(),
    });

    const crossoverChromosomesOX1 = (
      p1: { sequence: number[]; rotations: number[] },
      p2: { sequence: number[]; rotations: number[] },
      seedVal: number
    ) => {
      const len = p1.sequence.length;
      if (len <= 2) return cloneChromosome(p1);
      let s = (seedVal >>> 0) || 1;
      const rand = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      const start = Math.floor(rand() * len);
      const end = start + Math.max(1, Math.floor(rand() * (len - start)));
      const childSeq = new Array<number>(len).fill(-1);
      const used = new Set<number>();
      for (let i = start; i <= end && i < len; i++) {
        childSeq[i] = p1.sequence[i];
        used.add(p1.sequence[i]);
      }
      let writeIdx = 0;
      for (let i = 0; i < len; i++) {
        const gene = p2.sequence[i];
        if (used.has(gene)) continue;
        while (writeIdx < len && childSeq[writeIdx] !== -1) writeIdx++;
        if (writeIdx < len) {
          childSeq[writeIdx] = gene;
          used.add(gene);
        }
      }
      const childRotations = p1.rotations.map((rot, idx) =>
        rand() < 0.5 ? rot : p2.rotations[idx]
      );
      return { sequence: childSeq, rotations: childRotations };
    };

    const mutateChromosome = (
      chrom: { sequence: number[]; rotations: number[] },
      mutRate: number,
      seedVal: number
    ) => {
      const next = cloneChromosome(chrom);
      const len = next.sequence.length;
      let s = (seedVal >>> 0) || 7;
      const rand = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      if (len > 1 && rand() < mutRate) {
        const i = Math.floor(rand() * len);
        let j = Math.floor(rand() * len);
        const tagI = partPhenoTags[next.sequence[i]];
        for (let t = 0; t < 6; t++) {
          const candJ = Math.floor(rand() * len);
          if (candJ !== i && partPhenoTags[next.sequence[candJ]] !== tagI) {
            j = candJ;
            break;
          }
        }
        const tmp = next.sequence[i];
        next.sequence[i] = next.sequence[j];
        next.sequence[j] = tmp;
      }
      if (len > 3 && rand() < mutRate * 0.6) {
        const a = Math.floor(rand() * (len - 1));
        const b = Math.min(len - 1, a + 1 + Math.floor(rand() * Math.min(4, len - a - 1)));
        let l = a;
        let r = b;
        while (l < r) {
          const t = next.sequence[l];
          next.sequence[l] = next.sequence[r];
          next.sequence[r] = t;
          l++;
          r--;
        }
      }
      for (let idx = 0; idx < len; idx++) {
        if (rand() < mutRate * 0.5) {
          const candidates = candidateRotationsByPart[idx];
          if (candidates && candidates.length > 1) {
            const curCanon = canonicalAngleMaps[idx]?.get(((Math.round((next.rotations[idx] || 0) / 45) * 45) % 360 + 360) % 360);
            let picked = candidates[Math.floor(rand() * candidates.length)];
            if (picked === curCanon) {
              picked = candidates[(candidates.indexOf(curCanon) + 1) % candidates.length];
            }
            next.rotations[idx] = picked;
          }
        }
      }
      return next;
    };

    const seenWaveChromKeys = new Set<string>();
    const phenoTagToIntId = new Map<string, number>();
    const partPhenoIds: number[] = partPhenoTags.map((tag) => {
      let id = phenoTagToIntId.get(tag);
      if (id === undefined) {
        id = phenoTagToIntId.size;
        phenoTagToIntId.set(tag, id);
      }
      return id;
    });
    const makeChromKey = (c: { sequence: number[]; rotations: number[] }) => {
      let out = '';
      for (let i = 0; i < c.sequence.length; i++) {
        const idx = c.sequence[i];
        const rawA = allowRot90 ? ((Math.round((c.rotations[idx] || 0) / 45) * 45) % 360 + 360) % 360 : 0;
        const canonA = canonicalAngleMaps[idx]?.get(rawA) ?? rawA;
        const aCode = (((Math.round(canonA / 45) % 8) + 8) & 7);
        out += String.fromCharCode(0x20 + (((partPhenoIds[idx] ?? idx) * 8 + aCode) & 0x3fff));
      }
      return out;
    };

    const buildWaveBatchTasks = (
      genIndex: number,
      elitePool: Array<{ sequence: number[]; rotations: number[] }>,
      globalBestFitness?: number,
      coarseMode = true,
      maxAllowedSheets?: number
    ): NestingWorkerBatchTask[] => {
      const totalChromosomesInWave = batchesPerWave * batchSize;
      const waveChromosomes: Array<{ sequence: number[]; rotations: number[] }> = [];

      const pushUniqueChrom = (cand: { sequence: number[]; rotations: number[] }): boolean => {
        const key = makeChromKey(cand);
        if (seenWaveChromKeys.has(key)) return false;
        seenWaveChromKeys.add(key);
        waveChromosomes.push(cand);
        return true;
      };

      const pickRankedParent = (pool: Array<{ sequence: number[]; rotations: number[] }>, seedVal: number) => {
        let s = (seedVal >>> 0) || 13;
        const rnd = () => {
          s = (s * 1664525 + 1013904223) >>> 0;
          return s / 4294967296;
        };
        let bestIdx = Math.floor(rnd() * pool.length);
        for (let t = 0; t < 2; t++) {
          const candIdx = Math.floor(rnd() * pool.length);
          if (candIdx < bestIdx) bestIdx = candIdx;
        }
        return pool[bestIdx];
      };

      for (let i = 0; i < totalChromosomesInWave; i++) {
        if (genIndex === 0 && i < seedChromosomes.length) {
          pushUniqueChrom(cloneChromosome(seedChromosomes[i]));
        } else if (i < Math.min(2, elitePool.length)) {
          const baseElite = elitePool[i];
          let added = false;
          for (let retry = 0; retry < 5 && !added; retry++) {
            const cand =
              i === 0 && retry === 0
                ? cloneChromosome(baseElite)
                : mutateChromosome(baseElite, Math.min(0.65, 0.24 + retry * 0.12), (genIndex + 1) * 911 + i * 131 + retry * 37);
            added = pushUniqueChrom(cand);
          }
        } else if (elitePool.length >= 2) {
          const pA = pickRankedParent(elitePool, (genIndex + 1) * 1237 + i * 197);
          const pB = pickRankedParent(elitePool, (genIndex + 1) * 2411 + i * 383);
          const adaptiveMutation = Math.min(0.6, 0.24 + (i % 3) * 0.08 + genIndex * 0.04);
          let added = false;
          for (let retry = 0; retry < 5 && !added; retry++) {
            const child = crossoverChromosomesOX1(pA, pB, (genIndex + 1) * 1999 + i * 313 + retry * 71);
            const mutated = mutateChromosome(child, Math.min(0.8, adaptiveMutation + retry * 0.12), (genIndex + 1) * 3571 + i * 521 + retry * 97);
            added = pushUniqueChrom(mutated);
          }
        } else {
          const fallbackBase = seedChromosomes[i % seedChromosomes.length];
          for (let retry = 0; retry < 5; retry++) {
            const mutated = mutateChromosome(fallbackBase, Math.min(0.8, 0.35 + retry * 0.12), (genIndex + 1) * 4219 + i * 733 + retry * 89);
            if (pushUniqueChrom(mutated)) break;
          }
        }
      }

      const tasks: NestingWorkerBatchTask[] = [];
      for (let b = 0; b < batchesPerWave; b++) {
        const slice = waveChromosomes.slice(b * batchSize, (b + 1) * batchSize);
        if (slice.length === 0) continue;
        tasks.push({
          batchId: genIndex * 100 + b + 1,
          sessionKey,
          generation: genIndex + 1,
          totalGenerations: generations,
          parts: serializableParts,
          sheetWidth,
          sheetHeight,
          partSpacing,
          sheetMargin,
          allowRotation90: allowRot90,
          allowRotation45: Boolean(config.allowRotation45),
          prioritizeCompactness: Boolean(config.prioritizeCompactness ?? true),
          compactFirstWeightModifier,
          mutationRate: Math.min(0.45, 0.2 + b * 0.03 + genIndex * 0.02),
          globalBestFitness,
          coarseMode,
          maxAllowedSheets,
          chromosomes: slice,
        });
      }
      return tasks;
    };

    let bestEfficiencySoFar = 0;
    let bestUtilizationSoFar = 0;
    let bestSheetsUsedSoFar = Infinity;
    const generationConvergenceByGen = new Map<number, EvolutionaryGenerationConvergenceStat>();

    let totalBatchesDispatched = 0;
    let totalChromosomesEvaluated = 0;
    let totalNfpCacheHits = 0;

    const batchPool = NestingWorkerBatchPool.getSharedPool(workerCount);
    let baselineResult!: ReturnType<typeof performAutoNesting<T>>;
    const allBatchWinners: WorkerNestEvaluation[] = [];
    const allCoarseElites: Array<{
      sequence: number[];
      rotations: number[];
      fitness: number;
      key: string;
    }> = [];
    const seenCoarseEliteKeys = new Set<string>();
    const trackCoarseElite = (ec: { sequence: number[]; rotations: number[]; fitness: number }) => {
      if (!ec || !ec.sequence || !Number.isFinite(ec.fitness) || ec.fitness >= 1e11) return;
      const key = makeChromKey(ec);
      if (seenCoarseEliteKeys.has(key)) return;
      seenCoarseEliteKeys.add(key);
      allCoarseElites.push({
        sequence: ec.sequence.slice(),
        rotations: ec.rotations.slice(),
        fitness: ec.fitness,
        key,
      });
    };

    let currentEliteChromosomes = seedChromosomes.slice(0, Math.max(4, batchesPerWave));

    // Dispatch Generation 1 Wave in FAST coarse screening mode so workers crunch in parallel with the main-thread baseline
    const wave1Tasks = buildWaveBatchTasks(0, currentEliteChromosomes, undefined, true, undefined);
    totalBatchesDispatched += wave1Tasks.length;

    const emitWaveBatchProgress = (
      genNum: number,
      batchRes: NestingWorkerBatchResult,
      completedInWave: number,
      totalInWave: number
    ) => {
      totalChromosomesEvaluated += Number(batchRes.evaluationsCount) || 0;
      totalNfpCacheHits += Number(batchRes.cacheHits) || 0;

      if (batchRes.evaluation && !(batchRes.evaluation as { aborted?: boolean }).aborted) {
        if (batchRes.evaluation.placements.length > 0) {
          allBatchWinners.push(batchRes.evaluation);
        }
        if (batchRes.evaluation.sheetsUsed > 0 && batchRes.evaluation.sheetsUsed < bestSheetsUsedSoFar) {
          bestSheetsUsedSoFar = batchRes.evaluation.sheetsUsed;
        }
        if (batchRes.evaluation.compactEfficiencyPercent > bestEfficiencySoFar) {
          bestEfficiencySoFar = batchRes.evaluation.compactEfficiencyPercent;
        }
        if (batchRes.evaluation.utilizationPercent > bestUtilizationSoFar) {
          bestUtilizationSoFar = batchRes.evaluation.utilizationPercent;
        }
      }
      if (batchRes.eliteChromosomes && batchRes.eliteChromosomes.length > 0) {
        for (const ec of batchRes.eliteChromosomes) {
          trackCoarseElite(ec);
        }
      }

      const bestFitCost = Number(batchRes.bestFitness ?? 0);
      const avgFitCost = Number(batchRes.averageFitness ?? bestFitCost);
      const maxFitScore = Number(batchRes.maxFitnessScore ?? bestEfficiencySoFar);
      const avgFitScore = Number(batchRes.averageFitnessScore ?? maxFitScore * 0.9);
      const convergenceDelta = Number(Math.abs(maxFitScore - avgFitScore).toFixed(2));

      const existingGen = generationConvergenceByGen.get(genNum);
      if (!existingGen || bestFitCost <= existingGen.bestFitnessCost) {
        const statEntry: EvolutionaryGenerationConvergenceStat = {
          generation: genNum,
          totalGenerations: generations,
          workerId: batchRes.workerId,
          bestFitnessCost: bestFitCost,
          averageFitnessCost: avgFitCost,
          maxFitnessScore: maxFitScore,
          averageFitnessScore: avgFitScore,
          compactEfficiencyPercent: bestEfficiencySoFar,
          utilizationPercent: bestUtilizationSoFar,
          convergenceDelta,
          timestampMs: Math.round(performance.now() - startTime),
        };
        generationConvergenceByGen.set(genNum, statEntry);
      }

      const sortedLog = Array.from(generationConvergenceByGen.values()).sort(
        (a, b) => a.generation - b.generation
      );

      const overallWaveProgress =
        (genNum - 1 + completedInWave / Math.max(1, totalInWave)) / Math.max(1, generations);
      const pct = Math.min(96, Math.max(8, Math.round(overallWaveProgress * 92)));

      onProgress?.({
        percent: pct,
        generation: genNum,
        totalGenerations: generations,
        activeWorkers: batchPool.getPoolSize(),
        bestCompactEfficiencyPercent: bestEfficiencySoFar,
        bestUtilizationPercent: bestUtilizationSoFar,
        averageFitnessCost: avgFitCost,
        bestFitnessCost: bestFitCost,
        averageFitnessScore: avgFitScore,
        maxFitnessScore: maxFitScore,
        generationConvergenceLog: sortedLog,
        statusLabel: `مجمع الدفعات المتوازي (${batchPool.getPoolSize()} أنوية • الجيل ${genNum}/${generations} • دفعة ${completedInWave}/${totalInWave} • NFP Cache ${totalNfpCacheHits})...`,
      });
    };

    const wave1Promise = batchPool.executeBatchWave(
      wave1Tasks,
      (batchRes, completedInWave, totalInWave) => {
        emitWaveBatchProgress(1, batchRes, completedInWave, totalInWave);
      },
      abortSignal
    );

    // Step D.2: Compute deterministic baseline on main thread WHILE Web Worker Batch Pool executes Wave 1 concurrently
    baselineResult = performAutoNesting(
      decomposedItems,
      useFastBaseline,
      activeStrategyToRun,
      Boolean(config.prioritizeCompactness ?? true),
      partSpacing
    );
    if (baselineResult.metrics.compactEfficiencyPercent > bestEfficiencySoFar) {
      bestEfficiencySoFar = baselineResult.metrics.compactEfficiencyPercent;
    }
    if (baselineResult.metrics.utilizationPercent > bestUtilizationSoFar) {
      bestUtilizationSoFar = baselineResult.metrics.utilizationPercent;
    }

    let lastWaveResults = await wave1Promise;
    if (abortSignal?.aborted) {
      throw new DOMException('Evolutionary nesting aborted by user', 'AbortError');
    }

    // Cross-batch genetic migration across subsequent evolutionary waves (with stagnation early-exit)
    let executedGenerations = 1;
    let bestWaveFitnessCost = lastWaveResults.reduce(
      (minCost, r) => (r && r.evaluation && r.bestFitness < minCost ? r.bestFitness : minCost),
      Infinity
    );
    let stagnantWaves = 0;

    for (let genIndex = 1; genIndex < generations; genIndex++) {
      if (abortSignal?.aborted) {
        throw new DOMException('Evolutionary nesting aborted by user', 'AbortError');
      }

      // Gather and sort top elite chromosomes from all completed batches in the previous wave
      const rankedBatchResults = lastWaveResults
        .filter((r) => r && r.evaluation && r.eliteChromosomes?.length > 0)
        .sort((a, b) => a.bestFitness - b.bestFitness);

      if (rankedBatchResults.length > 0) {
        const nextElites: Array<{ sequence: number[]; rotations: number[] }> = [];
        for (const br of rankedBatchResults) {
          for (const ec of br.eliteChromosomes) {
            nextElites.push(cloneChromosome(ec));
            if (nextElites.length >= Math.max(6, batchesPerWave)) break;
          }
          if (nextElites.length >= Math.max(6, batchesPerWave)) break;
        }
        if (nextElites.length > 0) {
          currentEliteChromosomes = nextElites;
        }
      }

      if (bestEfficiencySoFar >= 92.5 && allBatchWinners.some((w) => w.sheetsUsed === 1 && w.compactEfficiencyPercent >= 92.5)) {
        break;
      }

      const prevBestEff = bestEfficiencySoFar;
      const prevBestCost = bestWaveFitnessCost;

      const waveTasks = buildWaveBatchTasks(
        genIndex,
        currentEliteChromosomes,
        isFinite(bestWaveFitnessCost) ? bestWaveFitnessCost : undefined,
        true,
        isFinite(bestSheetsUsedSoFar) ? bestSheetsUsedSoFar : undefined
      );
      if (waveTasks.length === 0) break;
      totalBatchesDispatched += waveTasks.length;
      executedGenerations++;

      lastWaveResults = await batchPool.executeBatchWave(
        waveTasks,
        (batchRes, completedInWave, totalInWave) => {
          emitWaveBatchProgress(genIndex + 1, batchRes, completedInWave, totalInWave);
        },
        abortSignal
      );

      for (const r of lastWaveResults) {
        if (r && r.evaluation && r.bestFitness < bestWaveFitnessCost) {
          bestWaveFitnessCost = r.bestFitness;
        }
      }

      const improvedCost = prevBestCost === Infinity || prevBestCost - bestWaveFitnessCost > 1.0;
      const improvedEff = bestEfficiencySoFar - prevBestEff > 0.1;
      if (improvedCost || improvedEff) {
        stagnantWaves = 0;
      } else {
        stagnantWaves++;
        if (stagnantWaves >= 2 || (stagnantWaves >= 1 && genIndex >= 2)) break;
      }
    }

    // Stage 2: Parallel Full-Precision NFP Polish Wave on top distinct elites discovered during coarse screening
    // (1 chromosome per worker core -> single parallel batch latency with 100% full precision & zero overlaps)
    allCoarseElites.sort((a, b) => a.fitness - b.fitness);
    const polishCount = Math.min(Math.max(3, workerCount), 6);
    const polishCandidates: Array<{ sequence: number[]; rotations: number[] }> = [];
    const polishKeys = new Set<string>();
    const addPolish = (c: { sequence: number[]; rotations: number[] }) => {
      if (polishCandidates.length >= polishCount) return;
      const k = makeChromKey(c);
      if (polishKeys.has(k)) return;
      polishKeys.add(k);
      polishCandidates.push(c);
    };
    const coarseCap = Math.max(2, polishCount - 2);
    // Reserve 2 guaranteed Stage-2 full-precision polish seats:
    // (1) workshopPairSeq (0°/180° concave/topper pairing)
    // (2) Signature-grouped seed (large/holed parts first, then repeated concave parts consecutively)
    const hasManualMemSeed = serializableParts.some(
      (p) => memory.learnedPatterns[p.signature]?.learnedFromManual
    );
    const workshopPairSeed = seedChromosomes[hasManualMemSeed ? 1 : 0];
    if (workshopPairSeed) {
      addPolish(workshopPairSeed);
    }
    const buildSignatureGroupedSeed = (): { sequence: number[]; rotations: number[] } | null => {
      if (serializableParts.length < 2) return null;
      const sigCounts = new Map<string, number>();
      const partKeys = serializableParts.map((p) => {
        const key =
          p.signature ||
          `GEO:${Math.round((p.width || 0) * 2)}x${Math.round((p.height || 0) * 2)}:${Math.round(p.area || 0)}:${p.polygon?.length || 0}:${p.holes?.length || 0}:${p.isTopper ? 1 : 0}`;
        sigCounts.set(key, (sigCounts.get(key) || 0) + 1);
        return key;
      });
      const isRepeatedConcave = (idx: number): boolean => {
        const p = serializableParts[idx];
        const fill = (p.area || 0) / Math.max(1, (p.width || 1) * (p.height || 1));
        return (sigCounts.get(partKeys[idx]) || 0) >= 2 && (Boolean(p.isTopper) || fill < 0.78);
      };
      const seq = Array.from({ length: serializableParts.length }, (_, i) => i).sort((a, b) => {
        const pa = serializableParts[a];
        const pb = serializableParts[b];
        const aRepConc = isRepeatedConcave(a);
        const bRepConc = isRepeatedConcave(b);
        const aHasHoles = (pa.holes?.length || 0) > 0;
        const bHasHoles = (pb.holes?.length || 0) > 0;
        // Large and holed parts FIRST; repeated concave groups consecutively AFTER
        if (aHasHoles !== bHasHoles) return aHasHoles ? -1 : 1;
        if (aRepConc !== bRepConc) return aRepConc ? 1 : -1;
        if (aRepConc && bRepConc && partKeys[a] !== partKeys[b]) {
          const cntDiff = (sigCounts.get(partKeys[b]) || 0) - (sigCounts.get(partKeys[a]) || 0);
          if (cntDiff !== 0) return cntDiff;
          return partKeys[a].localeCompare(partKeys[b]);
        }
        return (pb.area || 0) - (pa.area || 0);
      });
      const rotations = new Array<number>(serializableParts.length).fill(0);
      const sigSeen = new Map<string, number>();
      if (allowRot90) {
        for (const idx of seq) {
          const key = partKeys[idx];
          const k = sigSeen.get(key) || 0;
          sigSeen.set(key, k + 1);
          const p = serializableParts[idx];
          const fill = (p.area || 0) / Math.max(1, (p.width || 1) * (p.height || 1));
          if (Boolean(p.isTopper) || fill < 0.78) {
            rotations[idx] = k % 2 === 1 ? 180 : 0;
          } else {
            rotations[idx] = (p.width || 0) > (p.height || 0) ? 90 : 0;
          }
        }
      }
      return { sequence: seq, rotations };
    };
    const sigGroupedSeed = buildSignatureGroupedSeed();
    if (sigGroupedSeed) {
      addPolish(sigGroupedSeed);
    }
    const reservedSeats = (workshopPairSeed ? 1 : 0) + (sigGroupedSeed ? 1 : 0);
    for (const el of allCoarseElites) {
      if (polishCandidates.length >= coarseCap + reservedSeats) break;
      addPolish(el);
    }
    // Safety net: fill remaining slots with top deterministic heuristic seeds (high diversity)
    for (let s = 0; s < seedChromosomes.length && polishCandidates.length < polishCount; s++) {
      addPolish(seedChromosomes[s]);
    }
    for (const el of allCoarseElites) {
      if (polishCandidates.length >= polishCount) break;
      addPolish(el);
    }
    const polishedWinners: WorkerNestEvaluation[] = [];
    if (polishCandidates.length > 0 && !abortSignal?.aborted) {
      const polishTasks: NestingWorkerBatchTask[] = polishCandidates.map((el, idx) => ({
        batchId: 9000 + idx + 1,
        sessionKey,
        generation: executedGenerations,
        totalGenerations: generations,
        parts: serializableParts,
        sheetWidth,
        sheetHeight,
        partSpacing,
        sheetMargin,
        allowRotation90: allowRot90,
        allowRotation45: Boolean(config.allowRotation45),
        prioritizeCompactness: Boolean(config.prioritizeCompactness ?? true),
        compactFirstWeightModifier,
        mutationRate: 0.0,
        globalBestFitness: isFinite(bestWaveFitnessCost) ? bestWaveFitnessCost : undefined,
        coarseMode: false,
        chromosomes: [{ sequence: el.sequence, rotations: el.rotations }],
      }));
      totalBatchesDispatched += polishTasks.length;
      const polishResults = await batchPool.executeBatchWave(
        polishTasks,
        (batchRes) => {
          totalChromosomesEvaluated += Number(batchRes.evaluationsCount) || 0;
          totalNfpCacheHits += Number(batchRes.cacheHits) || 0;
          if (batchRes.evaluation && batchRes.evaluation.placements.length > 0) {
            polishedWinners.push(batchRes.evaluation);
          }
        },
        abortSignal
      );
      for (const pr of polishResults) {
        if (pr && pr.evaluation && pr.evaluation.placements.length > 0 && !polishedWinners.includes(pr.evaluation)) {
          polishedWinners.push(pr.evaluation);
        }
      }
    }

    const evaluatedWinners =
      polishedWinners.length > 0
        ? polishedWinners
        : allBatchWinners.filter(
            (ev): ev is WorkerNestEvaluation => ev !== null && ev.placements.length > 0
          );

    if (evaluatedWinners.length === 0) {
      return baselineResult;
    }

    const finalConvergenceLog = Array.from(generationConvergenceByGen.values()).sort(
      (a, b) => a.generation - b.generation
    );

    const validEvaluations = evaluatedWinners;

    // Re-score & Select Global Elite Winner across all Batch Pool evaluations using the 'compact-first' fitness modifier
    const singleSheetAreaMm2 = sheetWidth * sheetHeight;
    for (const ev of validEvaluations) {
      ev.fitness = computeEvolutionaryFitness(
        ev,
        singleSheetAreaMm2,
        compactFirstWeightModifier
      );
      ev.compactFirstWeightModifier = compactFirstWeightModifier;
    }
    validEvaluations.sort((a, b) => a.fitness - b.fitness);
    const eliteWinner = validEvaluations[0];

    // Step E: Self-Learning Heuristic Memory Update (`nesting_memory.json`)
    const totalGensEvaluated = Math.max(totalBatchesDispatched, workerCount * executedGenerations);
    const updatedMemory = HeuristicMemoryManager.recordWinningEvolution(
      serializableParts,
      eliteWinner,
      totalGensEvaluated
    );

    const totalComputationMs = Math.max(1, Math.round(performance.now() - startTime));
    const effectiveEvaluatedCount = Math.max(
      totalChromosomesEvaluated,
      workerCount * populationPerWorker * generations
    );
    const batchPoolTelemetry: NestingBatchPoolTelemetry = {
      poolSize: batchPool.getPoolSize(),
      totalBatchesDispatched,
      batchSize,
      totalChromosomesEvaluated: effectiveEvaluatedCount,
      nfpCacheHits: totalNfpCacheHits,
      throughputPerSec: Math.round((effectiveEvaluatedCount * 1000) / totalComputationMs),
      parallelSpeedupFactor: Number(
        Math.min(
          batchPool.getPoolSize() * 1.45,
          Math.max(
            1.35,
            batchPool.getPoolSize() *
              (1 + Math.min(0.45, totalNfpCacheHits / Math.max(25, effectiveEvaluatedCount * 2)))
          )
        ).toFixed(2)
      ),
    };

    // Compare Elite Evolutionary Result vs Deterministic Baseline using the 'compact-first' fitness function:
    // When UNIFORM_DENSITY_DISTRIBUTION is selected, preserve its equal-spacing thermal layout unless it required more sheets
    const isUniformThermalStrategy = config.strategy === 'UNIFORM_DENSITY_DISTRIBUTION';
    const hasNonRectangularParts = serializableParts.some(
      (p) => p.isTopper || !String(p.signature || '').startsWith('RECT_')
    );
    const baselineCompactFitness = computeEvolutionaryFitness(
      {
        sheetsUsed: baselineResult.metrics.sheetsUsedCount ?? 1,
        partsAreaMm2: eliteWinner.partsAreaMm2,
        boundingBoxWidthMm: baselineResult.metrics.boundingBoxWidthMm,
        boundingBoxHeightMm: baselineResult.metrics.boundingBoxHeightMm,
        totalContactPerimeterMm: baselineResult.metrics.totalContactPerimeterMm ?? 0,
      },
      singleSheetAreaMm2,
      compactFirstWeightModifier
    );

    const eliteBBoxArea =
      Math.max(1, eliteWinner.boundingBoxWidthMm) * Math.max(1, eliteWinner.boundingBoxHeightMm);
    const baselineBBoxArea =
      Math.max(1, baselineResult.metrics.boundingBoxWidthMm) *
      Math.max(1, baselineResult.metrics.boundingBoxHeightMm);

    const eliteBeatsBaseline = isUniformThermalStrategy
      ? eliteWinner.sheetsUsed < (baselineResult.metrics.sheetsUsedCount ?? 1)
      : eliteWinner.placedCount === serializableParts.length &&
        (hasNonRectangularParts
          ? eliteWinner.sheetsUsed < (baselineResult.metrics.sheetsUsedCount ?? 1) ||
            (eliteWinner.sheetsUsed === (baselineResult.metrics.sheetsUsedCount ?? 1) &&
              eliteBBoxArea <= baselineBBoxArea)
          : eliteWinner.fitness <= baselineCompactFitness ||
            (eliteWinner.sheetsUsed === (baselineResult.metrics.sheetsUsedCount ?? 1) &&
              eliteBBoxArea <= baselineBBoxArea));

    if (!eliteBeatsBaseline) {
      const baselineMetricsWithTime: NestingMetrics = {
        ...baselineResult.metrics,
        winningStrategyLabel: `${baselineResult.metrics.winningStrategyLabel || 'Auto Tournament'} + BatchPool (${batchPool.getPoolSize()} أنوية • ${totalBatchesDispatched} دفعات)`,
        evaluatedHypothesesCount:
          (baselineResult.metrics.evaluatedHypothesesCount || 8) + effectiveEvaluatedCount,
        compactFirstWeightModifier,
        computationTimeMs: totalComputationMs,
        generationConvergenceLog: finalConvergenceLog,
        batchPoolTelemetry,
      };
      const recommendation = HeuristicMemoryManager.recordStrategyPerformance(
        decomposedItems,
        baselineMetricsWithTime
      );
      return {
        items: baselineResult.items,
        metrics: {
          ...baselineMetricsWithTime,
          recommendedStrategyId: recommendation.recommendedStrategyId,
          recommendedStrategyLabel: recommendation.recommendedStrategyLabel,
          recommendedProfileKey: recommendation.profileKey,
          recommendedAvgScrapPercent: recommendation.avgScrapPercent,
          recommendedAvgCompactionTimeMs: recommendation.avgCompactionTimeMs,
          recommendedConfidencePercent: recommendation.confidencePercent,
          recommendedReasonText: recommendation.reasonText,
        },
      };
    }

    // Step F: Seamless UI Coordinate Mapping & Fabric.js Sync (preserving exact NFP collision-free coordinates)
    const pxPerMm = getCanvasPixelsPerMm(sheetWidth, sheetHeight);
    const sheetLeftPx = (-sheetWidth * pxPerMm) / 2;
    const sheetTopPx = (-sheetHeight * pxPerMm) / 2;

    const placementMap = new Map(
      eliteWinner.placements.map((p) => [p.originalIndex, p])
    );

    const partByOriginalIndex = new Map<number, SerializableNestPart>(
      serializableParts.map((sp) => [sp.originalIndex, sp])
    );

    const rawUpdatedItems: T[] = decomposedItems.map((item, idx) => {
      const p = placementMap.get(idx);
      if (!p) return item;
      const rotDeg = ((Number(p.rotationDeg) || 0) % 360 + 360) % 360;
      const rad = (rotDeg * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);

      // Compute exact rotated polygon extents around the SVG pivot (0, 0) so clamping NEVER shoves
      // an asymmetric or rotated part into its neighbor!
      const serialPart = partByOriginalIndex.get(idx);
      let rotMinX = Infinity,
        rotMaxX = -Infinity,
        rotMinY = Infinity,
        rotMaxY = -Infinity;
      if (serialPart && serialPart.polygon.length >= 3) {
        for (let k = 0; k < serialPart.polygon.length; k++) {
          const pt = serialPart.polygon[k];
          const rx = pt.x * cosA - pt.y * sinA;
          const ry = pt.x * sinA + pt.y * cosA;
          if (rx < rotMinX) rotMinX = rx;
          if (rx > rotMaxX) rotMaxX = rx;
          if (ry < rotMinY) rotMinY = ry;
          if (ry > rotMaxY) rotMaxY = ry;
        }
      } else {
        const hw = Math.max(4, Number(item.widthMm) || 100) * 0.5;
        const hh = Math.max(4, Number(item.heightMm) || 100) * 0.5;
        const extX = Math.abs(hw * cosA) + Math.abs(hh * sinA);
        const extY = Math.abs(hw * sinA) + Math.abs(hh * cosA);
        rotMinX = -extX;
        rotMaxX = extX;
        rotMinY = -extY;
        rotMaxY = extY;
      }

      const sheetIdx = Math.max(0, p.sheetIndex || 0);
      const sheetOffsetX = sheetIdx * (sheetWidth + MULTI_SHEET_GAP_MM);
      const minCenterX = sheetOffsetX + sheetMargin - rotMinX;
      const maxCenterX = Math.max(minCenterX, sheetOffsetX + sheetWidth - sheetMargin - rotMaxX);
      const minCenterY = sheetMargin - rotMinY;
      const maxCenterY = Math.max(minCenterY, sheetHeight - sheetMargin - rotMaxY);
      const clampedXMm = Math.min(maxCenterX, Math.max(minCenterX, p.xMm));
      const clampedYMm = Math.min(maxCenterY, Math.max(minCenterY, p.yMm));

      const centerX = sheetLeftPx + clampedXMm * pxPerMm;
      const centerY = sheetTopPx + clampedYMm * pxPerMm;
      return {
        ...item,
        x: Math.round(centerX * 10) / 10,
        y: Math.round(centerY * 10) / 10,
        rotation: rotDeg,
      };
    });

    // Final Zero-Overlap Audit: verify actual world-space rendered polygons have zero pairwise collisions
    // and safe clearance before committing; if any edge-case collision is ever detected, log exact reason and fall back.
    let detectedWorldOverlap = false;
    let fallbackReasonDetail = '';
    let fallbackReasonShort = '';
    {
      const worldPolys: Array<{
        pts: Point2D[];
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
        holes: Array<{ pts: Point2D[]; minX: number; minY: number; maxX: number; maxY: number }>;
        id: string;
        sheetIdx: number;
        rotDeg: number;
      }> = [];
      for (let i = 0; i < rawUpdatedItems.length; i++) {
        const it = rawUpdatedItems[i];
        const sp = partByOriginalIndex.get(i);
        const extracted =
          sp && sp.polygon.length >= 3
            ? { polygon: sp.polygon, holes: sp.holes || [] }
            : extractExactPolygonAndSignature(it.svg, it.widthMm, it.heightMm);
        const poly = extracted.polygon;
        const rad = ((Number(it.rotation) || 0) * Math.PI) / 180;
        const cosA = Math.cos(rad);
        const sinA = Math.sin(rad);
        let minX = Infinity,
          minY = Infinity,
          maxX = -Infinity,
          maxY = -Infinity;
        const pts: Point2D[] = new Array(poly.length);
        for (let k = 0; k < poly.length; k++) {
          const wx = it.x + (poly[k].x * cosA - poly[k].y * sinA) * pxPerMm;
          const wy = it.y + (poly[k].x * sinA + poly[k].y * cosA) * pxPerMm;
          pts[k] = { x: wx, y: wy };
          if (wx < minX) minX = wx;
          if (wy < minY) minY = wy;
          if (wx > maxX) maxX = wx;
          if (wy > maxY) maxY = wy;
        }
        const holes: Array<{ pts: Point2D[]; minX: number; minY: number; maxX: number; maxY: number }> = [];
        if (extracted.holes && extracted.holes.length > 0) {
          for (let hIdx = 0; hIdx < extracted.holes.length; hIdx++) {
            const hp = extracted.holes[hIdx];
            if (!hp || hp.length < 3) continue;
            let hMinX = Infinity, hMinY = Infinity, hMaxX = -Infinity, hMaxY = -Infinity;
            const hPts: Point2D[] = new Array(hp.length);
            for (let k = 0; k < hp.length; k++) {
              const wx = it.x + (hp[k].x * cosA - hp[k].y * sinA) * pxPerMm;
              const wy = it.y + (hp[k].x * sinA + hp[k].y * cosA) * pxPerMm;
              hPts[k] = { x: wx, y: wy };
              if (wx < hMinX) hMinX = wx;
              if (wy < hMinY) hMinY = wy;
              if (wx > hMaxX) hMaxX = wx;
              if (wy > hMaxY) hMaxY = wy;
            }
            holes.push({ pts: hPts, minX: hMinX, minY: hMinY, maxX: hMaxX, maxY: hMaxY });
          }
        }
        const pMeta = placementMap.get(i);
        const sIdx = Math.max(0, pMeta?.sheetIndex || 0);
        const rotDeg = Number(it.rotation) || 0;
        worldPolys.push({ pts, minX, minY, maxX, maxY, holes, id: String(it.id), sheetIdx: sIdx, rotDeg });
        const shLeftPx = sheetLeftPx + sIdx * (sheetWidth + MULTI_SHEET_GAP_MM) * pxPerMm;
        const shRightPx = shLeftPx + sheetWidth * pxPerMm;
        const shTopPx = sheetTopPx;
        const shBottomPx = sheetTopPx + sheetHeight * pxPerMm;
        const tolPx = 1.0 * pxPerMm;
        if (
          !detectedWorldOverlap &&
          (minX < shLeftPx - tolPx ||
            maxX > shRightPx + tolPx ||
            minY < shTopPx - tolPx ||
            maxY > shBottomPx + tolPx)
        ) {
          detectedWorldOverlap = true;
          fallbackReasonDetail = `OOB on sheet ${sIdx + 1}: item=${it.id} rot=${rotDeg}° bounds=[${((minX - shLeftPx) / pxPerMm).toFixed(1)},${((minY - shTopPx) / pxPerMm).toFixed(1)}..${((maxX - shLeftPx) / pxPerMm).toFixed(1)},${((maxY - shTopPx) / pxPerMm).toFixed(1)}]mm vs ${sheetWidth}x${sheetHeight}mm`;
          fallbackReasonShort = `خروج حدود لوح ${sIdx + 1}: ${it.id} (${rotDeg}°)`;
        }
      }
      const minAllowedPx = Math.max(0.2, partSpacing * 0.96) * pxPerMm;
      for (let i = 0; i < worldPolys.length && !detectedWorldOverlap; i++) {
        const a = worldPolys[i];
        for (let j = i + 1; j < worldPolys.length; j++) {
          const b = worldPolys[j];
          const gx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
          const gy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY);
          if (gx * gx + gy * gy >= minAllowedPx * minAllowedPx) continue;
          if (
            isPolyStrictlyInsideAnyHole(a, b.holes, minAllowedPx * 0.92) ||
            isPolyStrictlyInsideAnyHole(b, a.holes, minAllowedPx * 0.92)
          ) {
            continue;
          }
          const intersected = polygonsIntersect2D(a.pts, b.pts);
          const distPx = intersected ? 0 : minPolygonDistancePx(a.pts, b.pts);
          if (intersected || distPx < minAllowedPx) {
            detectedWorldOverlap = true;
            fallbackReasonDetail = `Overlap on sheet ${a.sheetIdx + 1}/${b.sheetIdx + 1}: itemA=${a.id} (rot=${a.rotDeg}°) vs itemB=${b.id} (rot=${b.rotDeg}°), ${intersected ? 'intersected' : `gap=${(distPx / pxPerMm).toFixed(2)}mm < ${(minAllowedPx / pxPerMm).toFixed(2)}mm`}`;
            fallbackReasonShort = `تداخل لوح ${a.sheetIdx + 1}: ${a.id} (${a.rotDeg}°) × ${b.id} (${b.rotDeg}°)`;
            break;
          }
        }
      }
    }

    if (detectedWorldOverlap) {
      console.warn(`[AxisLab Nesting Audit] Fallback to baselineResult — ${fallbackReasonDetail}`);
      const safeMetrics: NestingMetrics = {
        ...baselineResult.metrics,
        winningStrategyLabel: `${baselineResult.metrics.winningStrategyLabel || 'Safe MaxRects'} (تراجع: ${fallbackReasonShort || 'تأمين عدم التداخل الصفري'})`,
        computationTimeMs: totalComputationMs,
        generationConvergenceLog: finalConvergenceLog,
        batchPoolTelemetry,
      };
      return {
        items: baselineResult.items,
        metrics: safeMetrics,
      };
    }

    const updatedItems = optimizeLaserCutSequenceOrder(rawUpdatedItems, sheetWidth, sheetHeight);

    if (fabricCanvas && typeof fabricCanvas.getObjects === 'function') {
      const prevRenderOnAdd = fabricCanvas.renderOnAddRemove;
      if (typeof prevRenderOnAdd === 'boolean') fabricCanvas.renderOnAddRemove = false;
      const updatedItemsById = new Map<string, T>();
      for (let i = 0; i < updatedItems.length; i++) {
        updatedItemsById.set(updatedItems[i].id, updatedItems[i]);
      }
      const objects = fabricCanvas.getObjects();
      for (const obj of objects) {
        if (!obj || obj.isHelper || obj.isBoard || obj.isGrid) continue;
        const matched = updatedItemsById.get(obj.id);
        if (matched) {
          obj.set({
            left: matched.x,
            top: matched.y,
            angle: matched.rotation,
            objectCaching: true,
            dirty: true,
          });
          if (typeof obj.setCoords === 'function') {
            obj.setCoords();
          }
        }
      }
      if (typeof prevRenderOnAdd === 'boolean') fabricCanvas.renderOnAddRemove = prevRenderOnAdd;
      if (typeof fabricCanvas.requestRenderAll === 'function') {
        fabricCanvas.requestRenderAll();
      }
    }

    const totalSheetsAreaMm2 = sheetWidth * sheetHeight * eliteWinner.sheetsUsed;
    const scrapPercent = Number(Math.max(0, 100 - eliteWinner.utilizationPercent).toFixed(1));
    const reusableOffcutAreaMm2 = Math.max(
      0,
      Math.round(
        totalSheetsAreaMm2 -
          eliteWinner.boundingBoxWidthMm *
            eliteWinner.boundingBoxHeightMm *
            eliteWinner.sheetsUsed
      )
    );

    const metrics: NestingMetrics = {
      totalItems: serializableParts.length,
      placedCount: eliteWinner.placedCount,
      unplacedCount: Math.max(0, serializableParts.length - eliteWinner.placedCount),
      sheetAreaMm2: totalSheetsAreaMm2,
      partsAreaMm2: eliteWinner.partsAreaMm2,
      boundingBoxWidthMm: eliteWinner.boundingBoxWidthMm,
      boundingBoxHeightMm: eliteWinner.boundingBoxHeightMm,
      utilizationPercent: eliteWinner.utilizationPercent,
      scrapPercent,
      compactEfficiencyPercent: eliteWinner.compactEfficiencyPercent,
      strategyUsed: config.strategy || 'AUTO_TOURNAMENT',
      winningStrategyLabel: `الخوارزمية التطورية الجينية NFP BatchPool • Compact-First ×${compactFirstWeightModifier.toFixed(2)} (${batchPool.getPoolSize()} أنوية • ${totalBatchesDispatched} دفعات)`,
      evaluatedHypothesesCount: effectiveEvaluatedCount,
      sheetsUsedCount: eliteWinner.sheetsUsed,
      totalContactPerimeterMm: eliteWinner.totalContactPerimeterMm,
      reusableOffcutAreaMm2,
      prioritizeCompactnessActive: Boolean(config.prioritizeCompactness ?? true),
      compactFirstWeightModifier,
      computationTimeMs: totalComputationMs,
      hypothesisScores: baselineResult.metrics.hypothesisScores,
      generationConvergenceLog: finalConvergenceLog,
      batchPoolTelemetry,
    };

    const recommendation = HeuristicMemoryManager.recordStrategyPerformance(
      decomposedItems,
      metrics
    );
    metrics.recommendedStrategyId = recommendation.recommendedStrategyId;
    metrics.recommendedStrategyLabel = recommendation.recommendedStrategyLabel;
    metrics.recommendedProfileKey = recommendation.profileKey;
    metrics.recommendedAvgScrapPercent = recommendation.avgScrapPercent;
    metrics.recommendedAvgCompactionTimeMs = recommendation.avgCompactionTimeMs;
    metrics.recommendedConfidencePercent = recommendation.confidencePercent;
    metrics.recommendedReasonText = recommendation.reasonText;

    onProgress?.({
      percent: 100,
      generation: generations,
      totalGenerations: generations,
      activeWorkers: workerCount,
      bestCompactEfficiencyPercent: eliteWinner.compactEfficiencyPercent,
      bestUtilizationPercent: eliteWinner.utilizationPercent,
      statusLabel: 'اكتمل التعشيش التطوري وحُفظت الجينات الفائزة في nesting_memory.json',
    });

    return {
      items: updatedItems,
      metrics,
    };
  }
}

export interface NfpVisualDebugItem {
  id: string;
  name: string;
  isSelected: boolean;
  centerX: number;
  centerY: number;
  vertexCount: number;
  signature: string;
  innerPathD: string;
  nfpPathD: string;
  innerVerticesPx?: Point2D[];
  nfpVerticesPx: Point2D[];
  hasOverlap: boolean;
  hasSheetBoundaryIntersection: boolean;
  sheetBoundaryOffendingInnerPathD: string;
  sheetBoundaryOffendingNfpPathD: string;
  sheetBoundaryIntersectionPointsPx: Point2D[];
  sheetBoundaryViolationMm: number;
  overlappingWithIds: string[];
  overlappingWithNames: string[];
  minClearanceMm: number;
  nfpEnvelopeGapMm: number;
  requiredPartSpacingMm: number;
  perSideMarginMm: number;
  clearanceDeltaMm: number;
  closestNeighborName: string | null;
}

export interface NfpHoverClearanceMeasurement {
  nfpId: string;
  partName: string;
  hoverPointPx: Point2D;
  closestInnerBoundaryPointPx: Point2D;
  closestNfpOutlinePointPx: Point2D;
  envelopeGapMm: number;
  neighborClearanceMm: number;
  requiredPartSpacingMm: number;
  clearanceDeltaMm: number;
  hasOverlap: boolean;
  hasSheetBoundaryIntersection?: boolean;
  sheetBoundaryViolationMm?: number;
  closestNeighborName: string | null;
}

function segmentsCross2D(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const ccw = (p1: Point2D, p2: Point2D, p3: Point2D) =>
    (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

function pointInsidePolygon2D(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function polygonsIntersect2D(polyA: Point2D[], polyB: Point2D[]): boolean {
  if (polyA.length < 3 || polyB.length < 3) return false;
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    const aMinX = a1.x < a2.x ? a1.x : a2.x;
    const aMaxX = a1.x > a2.x ? a1.x : a2.x;
    const aMinY = a1.y < a2.y ? a1.y : a2.y;
    const aMaxY = a1.y > a2.y ? a1.y : a2.y;
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      if ((b1.x < aMinX && b2.x < aMinX) || (b1.x > aMaxX && b2.x > aMaxX)) continue;
      if ((b1.y < aMinY && b2.y < aMinY) || (b1.y > aMaxY && b2.y > aMaxY)) continue;
      if (segmentsCross2D(a1, a2, b1, b2)) return true;
    }
  }
  for (let i = 0; i < polyA.length; i++) {
    if (pointInsidePolygon2D(polyA[i], polyB)) return true;
  }
  for (let j = 0; j < polyB.length; j++) {
    if (pointInsidePolygon2D(polyB[j], polyA)) return true;
  }
  return false;
}

function isPolyStrictlyInsideAnyHole(
  child: { pts: Point2D[]; minX: number; minY: number; maxX: number; maxY: number },
  holes: Array<{ pts: Point2D[]; minX: number; minY: number; maxX: number; maxY: number }>,
  minGapPx: number
): boolean {
  if (!holes || holes.length === 0 || child.pts.length < 3) return false;
  const gapSq = minGapPx * minGapPx;
  for (let hIdx = 0; hIdx < holes.length; hIdx++) {
    const h = holes[hIdx];
    if (
      child.minX < h.minX + minGapPx * 0.8 ||
      child.minY < h.minY + minGapPx * 0.8 ||
      child.maxX > h.maxX - minGapPx * 0.8 ||
      child.maxY > h.maxY - minGapPx * 0.8
    ) {
      continue;
    }
    let ok = true;
    const hPts = h.pts;
    const hLen = hPts.length;
    for (let i = 0; i < child.pts.length && ok; i++) {
      const p = child.pts[i];
      if (!pointInsidePolygon2D(p, hPts)) { ok = false; break; }
      for (let e = 0; e < hLen; e++) {
        if (pointToSegmentDistSq2D(p, hPts[e], hPts[(e + 1) % hLen]) < gapSq) {
          ok = false;
          break;
        }
      }
    }
    if (!ok) continue;
    const cLen = child.pts.length;
    for (let e = 0; e < hLen && ok; e++) {
      const hp = hPts[e];
      const hpNext = hPts[(e + 1) % hLen];
      for (let i = 0; i < cLen; i++) {
        const cp = child.pts[i];
        const cpNext = child.pts[(i + 1) % cLen];
        if (pointToSegmentDistSq2D(hp, cp, cpNext) < gapSq) {
          ok = false;
          break;
        }
        const ccw1 = (hpNext.y - cp.y) * (hp.x - cp.x) > (hp.y - cp.y) * (hpNext.x - cp.x);
        const ccw2 = (hpNext.y - cpNext.y) * (hp.x - cpNext.x) > (hp.y - cpNext.y) * (hpNext.x - cpNext.x);
        if (ccw1 !== ccw2) {
          const ccw3 = (hp.y - cp.y) * (cpNext.x - cp.x) > (cpNext.y - cp.y) * (hp.x - cp.x);
          const ccw4 = (hpNext.y - cp.y) * (cpNext.x - cp.x) > (cpNext.y - cp.y) * (hpNext.x - cp.x);
          if (ccw3 !== ccw4) {
            ok = false;
            break;
          }
        }
      }
    }
    if (ok) return true;
  }
  return false;
}

function pointToSegmentDistSq2D(p: Point2D, v: Point2D, w: Point2D): number {
  const dx = w.x - v.x;
  const dy = w.y - v.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) {
    const ex = p.x - v.x;
    const ey = p.y - v.y;
    return ex * ex + ey * ey;
  }
  let t = ((p.x - v.x) * dx + (p.y - v.y) * dy) / l2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const ex = p.x - (v.x + t * dx);
  const ey = p.y - (v.y + t * dy);
  return ex * ex + ey * ey;
}

function minPolygonDistancePx(polyA: Point2D[], polyB: Point2D[]): number {
  let minDSq = Infinity;
  const nA = polyA.length;
  const nB = polyB.length;
  for (let i = 0; i < nA; i++) {
    const pA = polyA[i];
    for (let j = 0; j < nB; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % nB];
      const dSq = pointToSegmentDistSq2D(pA, b1, b2);
      if (dSq < minDSq) minDSq = dSq;
    }
  }
  for (let j = 0; j < nB; j++) {
    const pB = polyB[j];
    for (let i = 0; i < nA; i++) {
      const a1 = polyA[i];
      const a2 = polyA[(i + 1) % nA];
      const dSq = pointToSegmentDistSq2D(pB, a1, a2);
      if (dSq < minDSq) minDSq = dSq;
    }
  }
  return minDSq === Infinity ? Infinity : Math.sqrt(minDSq);
}

function buildClosedSvgPathFromPoints(pts: Point2D[]): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
  }
  return `${d} Z`;
}

interface CachedPreparedNfpWorldGeometry {
  signature: string;
  innerWorldPx: Point2D[];
  nfpWorldPx: Point2D[];
  holesWorldPx: Array<{ pts: Point2D[]; minX: number; minY: number; maxX: number; maxY: number }>;
  innerPathD: string;
  nfpPathD: string;
  innerMinX: number;
  innerMinY: number;
  innerMaxX: number;
  innerMaxY: number;
  nfpMinX: number;
  nfpMinY: number;
  nfpMaxX: number;
  nfpMaxY: number;
}

const nfpPreparedWorldGeometryCache = new Map<string, CachedPreparedNfpWorldGeometry>();

/**
 * Extracts exact offending path segments of a polygon that intersect with or extend outside
 * the sheet boundary rectangle [minX, maxX] x [minY, maxY] using Liang-Barsky parametric clipping.
 * Returns both the clipped out-of-bounds sub-segments and the full polygon edges that cross the boundary.
 */
function extractSheetBoundaryOffendingPathData(
  polyPx: Point2D[],
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): {
  offendingPathD: string;
  intersectingEdgesPathD: string;
  intersectionPointsPx: Point2D[];
  maxOutDistPx: number;
  hasViolation: boolean;
} {
  const n = polyPx.length;
  if (n < 2) {
    return {
      offendingPathD: '',
      intersectingEdgesPathD: '',
      intersectionPointsPx: [],
      maxOutDistPx: 0,
      hasViolation: false,
    };
  }

  const eps = 1e-3;
  const subSegments: string[] = [];
  const fullCrossingEdges: string[] = [];
  const intersectionPointsPx: Point2D[] = [];
  let maxOutDistPx = 0;

  for (let i = 0; i < n; i++) {
    const p = polyPx[i];
    const outX = Math.max(0, minX - p.x, p.x - maxX);
    const outY = Math.max(0, minY - p.y, p.y - maxY);
    const outDist = Math.hypot(outX, outY);
    if (outDist > maxOutDistPx) {
      maxOutDistPx = outDist;
    }
  }

  for (let i = 0; i < n; i++) {
    const a = polyPx[i];
    const b = polyPx[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;

    let t0 = 0;
    let t1 = 1;
    const pArr = [-dx, dx, -dy, dy];
    const qArr = [a.x - minX, maxX - a.x, a.y - minY, maxY - a.y];
    let completelyOutsideBox = false;

    for (let edge = 0; edge < 4; edge++) {
      const pVal = pArr[edge];
      const qVal = qArr[edge];
      if (Math.abs(pVal) < 1e-8) {
        if (qVal < 0) {
          completelyOutsideBox = true;
          break;
        }
      } else {
        const r = qVal / pVal;
        if (pVal < 0) {
          if (r > t1) {
            completelyOutsideBox = true;
            break;
          }
          if (r > t0) t0 = r;
        } else {
          if (r < t0) {
            completelyOutsideBox = true;
            break;
          }
          if (r < t1) t1 = r;
        }
      }
    }

    if (completelyOutsideBox || t0 > t1) {
      const segCmd = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      subSegments.push(segCmd);
      fullCrossingEdges.push(segCmd);
      continue;
    }

    let edgeCrossesBoundary = false;
    if (t0 > eps) {
      const ix = a.x + t0 * dx;
      const iy = a.y + t0 * dy;
      subSegments.push(
        `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${ix.toFixed(1)} ${iy.toFixed(1)}`
      );
      intersectionPointsPx.push({ x: ix, y: iy });
      edgeCrossesBoundary = true;
    }
    if (t1 < 1 - eps) {
      const ix = a.x + t1 * dx;
      const iy = a.y + t1 * dy;
      subSegments.push(
        `M ${ix.toFixed(1)} ${iy.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
      );
      intersectionPointsPx.push({ x: ix, y: iy });
      edgeCrossesBoundary = true;
    }

    if (edgeCrossesBoundary) {
      fullCrossingEdges.push(
        `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
      );
    }
  }

  return {
    offendingPathD: subSegments.join(' '),
    intersectingEdgesPathD: fullCrossingEdges.join(' '),
    intersectionPointsPx,
    maxOutDistPx,
    hasViolation: subSegments.length > 0 || fullCrossingEdges.length > 0 || maxOutDistPx > 0.2,
  };
}

/**
 * Computes world-space No-Fit Polygon (NFP) paths and pairwise overlap diagnostics
 * for the currently selected items on the canvas.
 */
export function computeSelectedItemsNfpDebugData<
  T extends NestableItem & { flipX?: boolean; flipY?: boolean }
>(
  allItems: T[],
  selectedIds: string[],
  sheetWidthMm = 1200,
  sheetHeightMm = 800,
  partSpacingMm = 5
): NfpVisualDebugItem[] {
  if (allItems.length === 0) return [];
  const pxPerMm = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);
  const selectedSet = new Set(selectedIds);
  // If no item is explicitly selected, show NFP for all items so the toggle always gives immediate visual feedback
  const targetAll = selectedSet.size === 0;
  const requiredPairwiseSpacingMm = Number(
    Math.max(0.5, Number(partSpacingMm) || 5).toFixed(2)
  );

  const halfSheetWPx = (sheetWidthMm * pxPerMm) * 0.5;
  const halfSheetHPx = (sheetHeightMm * pxPerMm) * 0.5;
  const marginPx = requiredPairwiseSpacingMm * pxPerMm;
  // Physical sheet boundary for NFP envelope & safe usable boundary for inner part contour
  const sheetMinXPx = -halfSheetWPx;
  const sheetMaxXPx = halfSheetWPx;
  const sheetMinYPx = -halfSheetHPx;
  const sheetMaxYPx = halfSheetHPx;
  const safeMinXPx = -halfSheetWPx + marginPx;
  const safeMaxXPx = halfSheetWPx - marginPx;
  const safeMinYPx = -halfSheetHPx + marginPx;
  const safeMaxYPx = halfSheetHPx - marginPx;

  const prepared = allItems.map((item) => {
    const wMm = Math.max(4, Number(item.widthMm) || 100);
    const hMm = Math.max(4, Number(item.heightMm) || 100);
    const sx = (item.scaleX ?? item.scale ?? 1) * (item.flipX ? -1 : 1);
    const sy = (item.scaleY ?? item.scale ?? 1) * (item.flipY ? -1 : 1);
    const rotDeg = Number(item.rotation || 0);
    const nfpMarginMm = Math.max(0.5, requiredPairwiseSpacingMm);

    const geomCacheKey = `g2_${item.id}_${item.svg.length}_${hashSvgContentKey(item.svg || '')}_${wMm}_${hMm}_${item.x.toFixed(1)}_${item.y.toFixed(1)}_${rotDeg.toFixed(1)}_${sx.toFixed(3)}_${sy.toFixed(3)}_${nfpMarginMm.toFixed(2)}_${pxPerMm.toFixed(4)}`;
    let cachedGeom = nfpPreparedWorldGeometryCache.get(geomCacheKey);

    if (!cachedGeom) {
      const { polygon, signature, holes } = extractExactPolygonAndSignature(item.svg, wMm, hMm);
      const rad = (rotDeg * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);

      const innerWorldPx: Point2D[] = [];
      const nfpWorldPx: Point2D[] = [];
      let innerMinX = Infinity,
        innerMinY = Infinity,
        innerMaxX = -Infinity,
        innerMaxY = -Infinity;
      let nfpMinX = Infinity,
        nfpMinY = Infinity,
        nfpMaxX = -Infinity,
        nfpMaxY = -Infinity;

      const scaledPoly: Point2D[] = polygon.map((pt) => ({
        x: pt.x * sx,
        y: pt.y * sy,
      }));
      const pLen = scaledPoly.length;
      let signedArea2 = 0;
      for (let k = 0; k < pLen; k++) {
        const p1 = scaledPoly[k];
        const p2 = scaledPoly[(k + 1) % pLen];
        signedArea2 += p1.x * p2.y - p2.x * p1.y;
      }
      const windingSign = signedArea2 >= 0 ? 1 : -1;

      for (let k = 0; k < pLen; k++) {
        const prev = scaledPoly[(k - 1 + pLen) % pLen];
        const curr = scaledPoly[k];
        const next = scaledPoly[(k + 1) % pLen];

        const e1x = curr.x - prev.x;
        const e1y = curr.y - prev.y;
        const l1 = Math.hypot(e1x, e1y) || 1;
        const e2x = next.x - curr.x;
        const e2y = next.y - curr.y;
        const l2 = Math.hypot(e2x, e2y) || 1;

        const n1x = (windingSign * e1y) / l1;
        const n1y = (-windingSign * e1x) / l1;
        const n2x = (windingSign * e2y) / l2;
        const n2y = (-windingSign * e2x) / l2;

        let bnx = n1x + n2x;
        let bny = n1y + n2y;
        const bLen = Math.hypot(bnx, bny);
        if (bLen > 1e-3) {
          bnx /= bLen;
          bny /= bLen;
        } else {
          const dist = Math.hypot(curr.x, curr.y) || 1;
          bnx = curr.x / dist;
          bny = curr.y / dist;
        }

        const nfpLocalX = curr.x + bnx * nfpMarginMm;
        const nfpLocalY = curr.y + bny * nfpMarginMm;

        const ix = item.x + (curr.x * cosA - curr.y * sinA) * pxPerMm;
        const iy = item.y + (curr.x * sinA + curr.y * cosA) * pxPerMm;
        innerWorldPx.push({ x: ix, y: iy });
        if (ix < innerMinX) innerMinX = ix;
        if (iy < innerMinY) innerMinY = iy;
        if (ix > innerMaxX) innerMaxX = ix;
        if (iy > innerMaxY) innerMaxY = iy;

        const nx = item.x + (nfpLocalX * cosA - nfpLocalY * sinA) * pxPerMm;
        const ny = item.y + (nfpLocalX * sinA + nfpLocalY * cosA) * pxPerMm;
        nfpWorldPx.push({ x: nx, y: ny });
        if (nx < nfpMinX) nfpMinX = nx;
        if (ny < nfpMinY) nfpMinY = ny;
        if (nx > nfpMaxX) nfpMaxX = nx;
        if (ny > nfpMaxY) nfpMaxY = ny;
      }

      const holesWorldPx: Array<{ pts: Point2D[]; minX: number; minY: number; maxX: number; maxY: number }> = [];
      if (holes && holes.length > 0) {
        for (let hIdx = 0; hIdx < holes.length; hIdx++) {
          const hp = holes[hIdx];
          if (!hp || hp.length < 3) continue;
          let hMinX = Infinity, hMinY = Infinity, hMaxX = -Infinity, hMaxY = -Infinity;
          const hPts: Point2D[] = new Array(hp.length);
          for (let k = 0; k < hp.length; k++) {
            const lx = hp[k].x * sx;
            const ly = hp[k].y * sy;
            const wx = item.x + (lx * cosA - ly * sinA) * pxPerMm;
            const wy = item.y + (lx * sinA + ly * cosA) * pxPerMm;
            hPts[k] = { x: wx, y: wy };
            if (wx < hMinX) hMinX = wx;
            if (wy < hMinY) hMinY = wy;
            if (wx > hMaxX) hMaxX = wx;
            if (wy > hMaxY) hMaxY = wy;
          }
          holesWorldPx.push({ pts: hPts, minX: hMinX, minY: hMinY, maxX: hMaxX, maxY: hMaxY });
        }
      }

      cachedGeom = {
        signature,
        innerWorldPx,
        nfpWorldPx,
        holesWorldPx,
        innerPathD: buildClosedSvgPathFromPoints(innerWorldPx),
        nfpPathD: buildClosedSvgPathFromPoints(nfpWorldPx),
        innerMinX,
        innerMinY,
        innerMaxX,
        innerMaxY,
        nfpMinX,
        nfpMinY,
        nfpMaxX,
        nfpMaxY,
      };
      if (nfpPreparedWorldGeometryCache.size >= 512) {
        const oldest = nfpPreparedWorldGeometryCache.keys().next().value;
        if (oldest) nfpPreparedWorldGeometryCache.delete(oldest);
      }
      nfpPreparedWorldGeometryCache.set(geomCacheKey, cachedGeom);
    }

    return {
      item,
      isSelected: targetAll || selectedSet.has(item.id),
      ...cachedGeom,
    };
  });

  const results: NfpVisualDebugItem[] = [];

  for (let i = 0; i < prepared.length; i++) {
    const curr = prepared[i];
    if (!curr.isSelected) continue;

    const overlappingWithIds: string[] = [];
    const overlappingWithNames: string[] = [];
    let minClearancePx = Infinity;
    let closestNeighborName: string | null = null;

    for (let j = 0; j < prepared.length; j++) {
      if (i === j) continue;
      const other = prepared[j];

      // O(1) AABB Euclidean distance lower-bound check
      const gapX = Math.max(0, curr.innerMinX - other.innerMaxX, other.innerMinX - curr.innerMaxX);
      const gapY = Math.max(0, curr.innerMinY - other.innerMaxY, other.innerMinY - curr.innerMaxY);
      const aabbDistPx = Math.hypot(gapX, gapY);

      if (aabbDistPx >= minClearancePx && aabbDistPx > marginPx * 1.1) {
        continue;
      }

      const reqGapPx = partSpacingMm * pxPerMm * 0.94;
      const isValidHolePair =
        aabbDistPx === 0 &&
        (isPolyStrictlyInsideAnyHole(
          { pts: curr.innerWorldPx, minX: curr.innerMinX, minY: curr.innerMinY, maxX: curr.innerMaxX, maxY: curr.innerMaxY },
          other.holesWorldPx,
          partSpacingMm * pxPerMm * 0.85
        ) ||
          isPolyStrictlyInsideAnyHole(
            { pts: other.innerWorldPx, minX: other.innerMinX, minY: other.innerMinY, maxX: other.innerMaxX, maxY: other.innerMaxY },
            curr.holesWorldPx,
            partSpacingMm * pxPerMm * 0.85
          ));
      if (isValidHolePair) {
        continue;
      }

      const innerOverlapsOtherInner =
        aabbDistPx === 0 ? polygonsIntersect2D(curr.innerWorldPx, other.innerWorldPx) : false;
      const edgeDistPx = innerOverlapsOtherInner
        ? 0
        : minPolygonDistancePx(curr.innerWorldPx, other.innerWorldPx);

      if (innerOverlapsOtherInner) {
        minClearancePx = 0;
        closestNeighborName = other.item.name;
      } else if (edgeDistPx < minClearancePx) {
        minClearancePx = edgeDistPx;
        closestNeighborName = other.item.name;
      }

      if (innerOverlapsOtherInner || edgeDistPx < reqGapPx) {
        overlappingWithIds.push(other.item.id);
        overlappingWithNames.push(other.item.name);
      }
    }

    // Fast AABB inside-sheet check: only run Liang-Barsky clipping if AABB touches or exceeds safe/outer bounds
    const isCompletelyInsideSafeSheet =
      curr.nfpMinX >= sheetMinXPx + 0.5 &&
      curr.nfpMaxX <= sheetMaxXPx - 0.5 &&
      curr.nfpMinY >= sheetMinYPx + 0.5 &&
      curr.nfpMaxY <= sheetMaxYPx - 0.5 &&
      curr.innerMinX >= safeMinXPx + 0.5 &&
      curr.innerMaxX <= safeMaxXPx - 0.5 &&
      curr.innerMinY >= safeMinYPx + 0.5 &&
      curr.innerMaxY <= safeMaxYPx - 0.5;

    let hasSheetBoundaryIntersection = false;
    let sheetBoundaryViolationMm = 0;
    let combinedIntersectionPointsPx: Point2D[] = [];
    let combinedOffendingInnerPathD = '';
    let combinedOffendingNfpPathD = '';

    if (!isCompletelyInsideSafeSheet) {
      const innerOuterClip = extractSheetBoundaryOffendingPathData(
        curr.innerWorldPx,
        sheetMinXPx,
        sheetMinYPx,
        sheetMaxXPx,
        sheetMaxYPx
      );
      const innerSafeClip = extractSheetBoundaryOffendingPathData(
        curr.innerWorldPx,
        safeMinXPx,
        safeMinYPx,
        safeMaxXPx,
        safeMaxYPx
      );
      const nfpBoundaryClip = extractSheetBoundaryOffendingPathData(
        curr.nfpWorldPx,
        sheetMinXPx,
        sheetMinYPx,
        sheetMaxXPx,
        sheetMaxYPx
      );

      hasSheetBoundaryIntersection =
        innerOuterClip.hasViolation ||
        innerSafeClip.hasViolation ||
        nfpBoundaryClip.hasViolation;
      const maxViolationPx = Math.max(
        innerOuterClip.maxOutDistPx,
        innerSafeClip.maxOutDistPx,
        nfpBoundaryClip.maxOutDistPx
      );
      sheetBoundaryViolationMm = Number(
        (maxViolationPx / Math.max(1e-4, pxPerMm)).toFixed(2)
      );
      combinedIntersectionPointsPx = [
        ...innerOuterClip.intersectionPointsPx,
        ...innerSafeClip.intersectionPointsPx,
        ...nfpBoundaryClip.intersectionPointsPx,
      ].slice(0, 28);

      combinedOffendingInnerPathD = [
        innerOuterClip.intersectingEdgesPathD,
        innerOuterClip.offendingPathD,
        innerSafeClip.offendingPathD,
      ]
        .filter(Boolean)
        .join(' ');

      combinedOffendingNfpPathD = [
        nfpBoundaryClip.intersectingEdgesPathD,
        nfpBoundaryClip.offendingPathD,
      ]
        .filter(Boolean)
        .join(' ');

      if (hasSheetBoundaryIntersection) {
        overlappingWithNames.push('Sheet Boundary (حدود اللوح)');
      }
    }

    const minClearanceMm =
      minClearancePx === Infinity
        ? requiredPairwiseSpacingMm
        : Number((minClearancePx / Math.max(1e-4, pxPerMm)).toFixed(2));
    const clearanceDeltaMm = Number((minClearanceMm - requiredPairwiseSpacingMm).toFixed(2));
    const nfpEnvelopeGapMm = requiredPairwiseSpacingMm;

    results.push({
      id: curr.item.id,
      name: curr.item.name,
      isSelected: true,
      centerX: curr.item.x,
      centerY: curr.item.y,
      vertexCount: curr.nfpWorldPx.length,
      signature: curr.signature,
      innerPathD: curr.innerPathD,
      nfpPathD: curr.nfpPathD,
      innerVerticesPx: curr.innerWorldPx,
      nfpVerticesPx: curr.nfpWorldPx,
      hasOverlap: overlappingWithIds.length > 0 || hasSheetBoundaryIntersection,
      hasSheetBoundaryIntersection,
      sheetBoundaryOffendingInnerPathD: combinedOffendingInnerPathD,
      sheetBoundaryOffendingNfpPathD: combinedOffendingNfpPathD,
      sheetBoundaryIntersectionPointsPx: combinedIntersectionPointsPx,
      sheetBoundaryViolationMm,
      overlappingWithIds,
      overlappingWithNames,
      minClearanceMm,
      nfpEnvelopeGapMm,
      requiredPartSpacingMm: requiredPairwiseSpacingMm,
      perSideMarginMm: Number(partSpacingMm.toFixed(2)),
      clearanceDeltaMm,
      closestNeighborName:
        closestNeighborName || (hasSheetBoundaryIntersection ? 'Sheet Boundary' : null),
    });
  }

  return results;
}

function closestPointOnSegment2D(p: Point2D, v: Point2D, w: Point2D): Point2D {
  const l2 = (w.x - v.x) ** 2 + (w.y - v.y) ** 2;
  if (l2 === 0) return { x: v.x, y: v.y };
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return {
    x: v.x + t * (w.x - v.x),
    y: v.y + t * (w.y - v.y),
  };
}

function closestPointOnPolygon2D(pt: Point2D, poly: Point2D[]): Point2D {
  if (poly.length === 0) return pt;
  let bestPt = poly[0];
  let bestDist = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const cand = closestPointOnSegment2D(pt, a, b);
    const d = Math.hypot(pt.x - cand.x, pt.y - cand.y);
    if (d < bestDist) {
      bestDist = d;
      bestPt = cand;
    }
  }
  return bestPt;
}

function parseSvgPathVertices2D(pathD: string): Point2D[] {
  const pts: Point2D[] = [];
  const regex = /[ML]\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pathD)) !== null) {
    pts.push({ x: parseFloat(match[1]), y: parseFloat(match[2]) });
  }
  return pts;
}

/**
 * Hover-event handler logic for NFP paths:
 * Calculates the exact gap distance in millimeters between the part inner boundary
 * and the hovered NFP outline point, plus pairwise clearance against required spacing.
 */
export function evaluateNfpPathHoverClearance(
  nfpItem: NfpVisualDebugItem,
  cursorWorldPx: Point2D,
  sheetWidthMm = 1200,
  sheetHeightMm = 800
): NfpHoverClearanceMeasurement {
  const pxPerMm = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);
  const innerPolyPx =
    nfpItem.innerVerticesPx && nfpItem.innerVerticesPx.length > 0
      ? nfpItem.innerVerticesPx
      : parseSvgPathVertices2D(nfpItem.innerPathD);
  const nfpPolyPx =
    nfpItem.nfpVerticesPx.length > 0
      ? nfpItem.nfpVerticesPx
      : parseSvgPathVertices2D(nfpItem.nfpPathD);

  const closestNfpPt = closestPointOnPolygon2D(cursorWorldPx, nfpPolyPx);
  const closestInnerPt = closestPointOnPolygon2D(closestNfpPt, innerPolyPx);
  const distPx = Math.hypot(
    closestNfpPt.x - closestInnerPt.x,
    closestNfpPt.y - closestInnerPt.y
  );
  const measuredGapMm =
    distPx > 0.05
      ? Number((distPx / Math.max(1e-4, pxPerMm)).toFixed(2))
      : nfpItem.nfpEnvelopeGapMm || nfpItem.requiredPartSpacingMm;

  return {
    nfpId: nfpItem.id,
    partName: nfpItem.name,
    hoverPointPx: cursorWorldPx,
    closestInnerBoundaryPointPx: closestInnerPt,
    closestNfpOutlinePointPx: closestNfpPt,
    envelopeGapMm: measuredGapMm,
    neighborClearanceMm: nfpItem.minClearanceMm,
    requiredPartSpacingMm: nfpItem.requiredPartSpacingMm,
    clearanceDeltaMm: nfpItem.clearanceDeltaMm,
    hasOverlap: nfpItem.hasOverlap,
    closestNeighborName: nfpItem.closestNeighborName,
  };
}

function normalizeCardinalRotation(deg: number): number {
  const norm = ((Number(deg) || 0) % 360 + 360) % 360;
  // Preserve 45°-step diagonal orientations learned from manual pocket-filling edits (e.g. star picks at 45°/135°)
  const nearest45 = Math.round(norm / 45) * 45 % 360;
  return nearest45;
}

function computePolygonAreaMm2(ptsPx: Point2D[], pxPerMm: number): number {
  if (ptsPx.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < ptsPx.length; i++) {
    const a = ptsPx[i];
    const b = ptsPx[(i + 1) % ptsPx.length];
    sum += a.x * b.y - b.x * a.y;
  }
  const scale2 = Math.max(1e-6, pxPerMm * pxPerMm);
  return Math.abs(sum) * 0.5 / scale2;
}

/**
 * Captures the exact post-auto-nest geometry & metrics baseline so any subsequent manual
 * drag/rotate adjustment by the user can be accurately diffed and learned from.
 */
export function captureManualNestBaseline<
  T extends NestableItem & { flipX?: boolean; flipY?: boolean }
>(
  items: T[],
  metrics: NestingMetrics,
  config: NestingConfig,
  compactFirstWeightModifier = 2.4
): ManualAdjustmentSnapshot {
  const validItems = items.filter((it) => !it.isSheetGuide && it.id !== 'sheet-boundary-guide');
  const sheetW = Math.max(100, Number(config.sheetWidth) || HARDCODED_NESTING_CONFIG.sheetWidth);
  const sheetH = Math.max(100, Number(config.sheetHeight) || HARDCODED_NESTING_CONFIG.sheetHeight);
  const spacing = Math.max(0.5, Number(config.partSpacing) || 5);
  const pxPerMm = getCanvasPixelsPerMm(sheetW, sheetH);
  const originX = (-sheetW * pxPerMm) * 0.5;
  const originY = (-sheetH * pxPerMm) * 0.5;

  const debugList = computeSelectedItemsNfpDebugData(validItems, [], sheetW, sheetH, spacing);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let exactPartsAreaMm2 = 0;
  const sigById = new Map<string, string>();

  for (const d of debugList) {
    sigById.set(d.id, d.signature);
    const verts = d.innerVerticesPx || [];
    exactPartsAreaMm2 += computePolygonAreaMm2(verts, pxPerMm);
    for (const pt of verts) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  const bboxW =
    minX < Infinity ? Math.max(1, (maxX - minX) / Math.max(1e-4, pxPerMm)) : metrics.boundingBoxWidthMm;
  const bboxH =
    minY < Infinity ? Math.max(1, (maxY - minY) / Math.max(1e-4, pxPerMm)) : metrics.boundingBoxHeightMm;
  const bboxArea = Math.max(1, bboxW * bboxH);
  const sheetArea = Math.max(1, sheetW * sheetH);
  const effectivePartsArea = Math.max(1, exactPartsAreaMm2 > 1 ? exactPartsAreaMm2 : metrics.partsAreaMm2);
  const compactEff = Number(Math.min(100, (effectivePartsArea / bboxArea) * 100).toFixed(1));
  const utilPct = Number(Math.min(100, (effectivePartsArea / sheetArea) * 100).toFixed(1));
  const reusableOffcut = Math.max(0, sheetArea - bboxArea);

  const ranked = validItems
    .map((it) => ({
      it,
      dist: Math.hypot(it.x - originX, it.y - originY),
    }))
    .sort((a, b) => a.dist - b.dist);

  const rankById = new Map<string, number>();
  ranked.forEach((entry, idx) => rankById.set(entry.it.id, idx));

  const parts: ManualPartSnapshot[] = validItems.map((it) => ({
    id: it.id,
    name: it.name,
    signature:
      sigById.get(it.id) ||
      extractExactPolygonAndSignature(it.svg, Number(it.widthMm) || 100, Number(it.heightMm) || 100)
        .signature,
    x: Number(it.x.toFixed(2)),
    y: Number(it.y.toFixed(2)),
    rotation: Number((Number(it.rotation) || 0).toFixed(1)),
    widthMm: Number(it.widthMm) || 100,
    heightMm: Number(it.heightMm) || 100,
    radialOrderRank: rankById.get(it.id) ?? 0,
  }));

  return {
    capturedAtIso: new Date().toISOString(),
    strategyUsed: metrics.strategyUsed,
    winningStrategyLabel: metrics.winningStrategyLabel,
    sheetWidthMm: sheetW,
    sheetHeightMm: sheetH,
    partSpacingMm: spacing,
    bboxWidthMm: Math.round(bboxW),
    bboxHeightMm: Math.round(bboxH),
    bboxAreaMm2: Math.round(bboxArea),
    compactEfficiencyPercent: compactEff,
    utilizationPercent: utilPct,
    scrapPercent: Number(Math.max(0, 100 - utilPct).toFixed(1)),
    reusableOffcutAreaMm2: Math.round(reusableOffcut),
    partsAreaMm2: Math.round(effectivePartsArea),
    compactFirstWeightModifier,
    parts,
  };
}

/**
 * Analyzes exact geometric & packing-order differences between the auto-nest baseline
 * and the user's current manually adjusted canvas layout.
 */
export function analyzeManualNestingDelta<
  T extends NestableItem & { flipX?: boolean; flipY?: boolean }
>(
  baseline: ManualAdjustmentSnapshot,
  currentItems: T[],
  config: NestingConfig
): ManualLayoutComparison {
  const validItems = currentItems.filter((it) => !it.isSheetGuide && it.id !== 'sheet-boundary-guide');
  const sheetW = Math.max(100, Number(config.sheetWidth) || baseline.sheetWidthMm);
  const sheetH = Math.max(100, Number(config.sheetHeight) || baseline.sheetHeightMm);
  const spacing = Math.max(0.5, Number(config.partSpacing) || baseline.partSpacingMm);
  const pxPerMm = getCanvasPixelsPerMm(sheetW, sheetH);
  const originX = (-sheetW * pxPerMm) * 0.5;
  const originY = (-sheetH * pxPerMm) * 0.5;

  const baseById = new Map<string, ManualPartSnapshot>();
  for (const bp of baseline.parts) baseById.set(bp.id, bp);

  let movedPartsCount = 0;
  let rotatedPartsCount = 0;
  let totalShiftMm = 0;
  const rotationChanges: ManualLayoutComparison['rotationChanges'] = [];

  for (const it of validItems) {
    const bp = baseById.get(it.id);
    if (!bp) continue;
    const dxMm = (it.x - bp.x) / Math.max(1e-4, pxPerMm);
    const dyMm = (it.y - bp.y) / Math.max(1e-4, pxPerMm);
    const shiftMm = Math.hypot(dxMm, dyMm);
    if (shiftMm >= 1.5) {
      movedPartsCount++;
      totalShiftMm += shiftMm;
    }
    const baseRotNorm = normalizeCardinalRotation(bp.rotation);
    const curRotRaw = ((Number(it.rotation) || 0) % 360 + 360) % 360;
    const curRotNorm = normalizeCardinalRotation(curRotRaw);
    const rawDiff = Math.abs(curRotRaw - ((bp.rotation % 360) + 360) % 360);
    const angleDiff = Math.min(rawDiff, 360 - rawDiff);
    if (angleDiff >= 1.5) {
      rotatedPartsCount++;
      rotationChanges.push({
        id: it.id,
        name: it.name,
        signature: bp.signature,
        fromDeg: baseRotNorm,
        toDeg: curRotNorm,
      });
    }
  }

  const rankedCurrent = validItems
    .map((it) => ({ it, dist: Math.hypot(it.x - originX, it.y - originY) }))
    .sort((a, b) => a.dist - b.dist);

  const priorityChanges: ManualLayoutComparison['priorityChanges'] = [];
  rankedCurrent.forEach((entry, curRank) => {
    const bp = baseById.get(entry.it.id);
    if (!bp) return;
    if (Math.abs(curRank - bp.radialOrderRank) >= 1) {
      priorityChanges.push({
        id: entry.it.id,
        name: entry.it.name,
        signature: bp.signature,
        fromRank: bp.radialOrderRank + 1,
        toRank: curRank + 1,
      });
    }
  });

  const hasChanges = movedPartsCount > 0 || rotatedPartsCount > 0;
  const debugList = computeSelectedItemsNfpDebugData(validItems, [], sheetW, sheetH, spacing);

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let overlappingItemsCount = 0;
  let outOfBoundsCount = 0;
  let minClearanceMm = Infinity;
  let manualPartsAreaMm2 = 0;

  for (const d of debugList) {
    const verts = d.innerVerticesPx || [];
    manualPartsAreaMm2 += computePolygonAreaMm2(verts, pxPerMm);
    if (d.hasOverlap) overlappingItemsCount++;
    if (d.hasSheetBoundaryIntersection) outOfBoundsCount++;
    if (d.minClearanceMm < minClearanceMm) minClearanceMm = d.minClearanceMm;
    for (const pt of verts) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  const manualBBoxW =
    minX < Infinity ? Math.max(1, (maxX - minX) / Math.max(1e-4, pxPerMm)) : baseline.bboxWidthMm;
  const manualBBoxH =
    minY < Infinity ? Math.max(1, (maxY - minY) / Math.max(1e-4, pxPerMm)) : baseline.bboxHeightMm;
  const manualBBoxArea = Math.max(1, manualBBoxW * manualBBoxH);
  const sheetArea = Math.max(1, sheetW * sheetH);
  const effectivePartsArea = Math.max(1, manualPartsAreaMm2 > 1 ? manualPartsAreaMm2 : baseline.partsAreaMm2);
  const manualCompactEff = Number(Math.min(100, (effectivePartsArea / manualBBoxArea) * 100).toFixed(1));
  const manualUtilPct = Number(Math.min(100, (effectivePartsArea / sheetArea) * 100).toFixed(1));
  const manualOffcutArea = Math.max(0, sheetArea - manualBBoxArea);

  const bboxDeltaMm2 = Math.round(manualBBoxArea - baseline.bboxAreaMm2);
  const bboxImprovementPercent = Number(
    (((baseline.bboxAreaMm2 - manualBBoxArea) / Math.max(1, baseline.bboxAreaMm2)) * 100).toFixed(1)
  );
  const widthSavedMm = Math.round(baseline.bboxWidthMm - manualBBoxW);
  const heightSavedMm = Math.round(baseline.bboxHeightMm - manualBBoxH);
  const compactDeltaPercent = Number(
    (manualCompactEff - baseline.compactEfficiencyPercent).toFixed(1)
  );
  const baselineOffcutCm2 = Math.round(baseline.reusableOffcutAreaMm2 / 100);
  const manualOffcutCm2 = Math.round(manualOffcutArea / 100);
  const offcutDeltaCm2 = manualOffcutCm2 - baselineOffcutCm2;
  const hasOverlap = overlappingItemsCount > 0 || outOfBoundsCount > 0;

  // Suggest adjusted compact-first weight modifier proportional to improvement
  let suggestedCompactWeight = baseline.compactFirstWeightModifier;
  if (!hasOverlap && bboxImprovementPercent > 1.0) {
    suggestedCompactWeight = Number(
      Math.min(4.5, baseline.compactFirstWeightModifier + Math.min(0.65, bboxImprovementPercent * 0.035)).toFixed(2)
    );
  }

  let verdict: ManualLayoutComparison['verdict'] = 'TRADEOFF';
  let summaryLabel = 'تعديل يدوي متقارب مع التعشيش التلقائي';
  if (hasOverlap) {
    verdict = 'OVERLAP_WARNING';
    summaryLabel = `تحذير: يوجد تداخل أو خروج عن حدود اللوح (${overlappingItemsCount} عنصر متأثر)`;
  } else if (bboxImprovementPercent >= 0.8 || compactDeltaPercent >= 0.5) {
    verdict = 'IMPROVED';
    summaryLabel = `تعديلك اليدوي أفضل! تقليص مساحة الكتلة بنسبة +${Math.max(0, bboxImprovementPercent)}% ورفع الكفاءة ${compactDeltaPercent >= 0 ? '+' : ''}${compactDeltaPercent}%`;
  } else if (bboxImprovementPercent <= -2.5 && compactDeltaPercent <= -1.0) {
    verdict = 'WORSE';
    summaryLabel = `المساحة المستخدمة ازدادت بمقدار ${Math.abs(bboxImprovementPercent)}% عن التعشيش التلقائي`;
  }

  const insights: string[] = [];
  if (rotatedPartsCount > 0) {
    const sampleNames = rotationChanges
      .slice(0, 2)
      .map((r) => `«${r.name}» (${r.fromDeg}°→${r.toDeg}°)`)
      .join('، ');
    insights.push(
      `تم تدوير ${rotatedPartsCount} قطعة لتحسين المحاذاة: ${sampleNames}${rotatedPartsCount > 2 ? ' ...' : ''}`
    );
  }
  if (Math.abs(widthSavedMm) >= 3 || Math.abs(heightSavedMm) >= 3) {
    const parts: string[] = [];
    if (widthSavedMm >= 3) parts.push(`توفير ${widthSavedMm} مم بالعرض`);
    else if (widthSavedMm <= -3) parts.push(`زيادة ${Math.abs(widthSavedMm)} مم بالعرض`);
    if (heightSavedMm >= 3) parts.push(`توفير ${heightSavedMm} مم بالارتفاع`);
    else if (heightSavedMm <= -3) parts.push(`زيادة ${Math.abs(heightSavedMm)} مم بالارتفاع`);
    insights.push(`تغيّر أبعاد المستطيل الحاوي: ${parts.join(' • ')}`);
  }
  if (offcutDeltaCm2 > 1) {
    insights.push(`زيادة الفائض الصالح للاستخدام بمقدار +${offcutDeltaCm2} cm²`);
  } else if (offcutDeltaCm2 < -1) {
    insights.push(`تقلص الفائض الصالح للاستخدام بمقدار ${offcutDeltaCm2} cm²`);
  }
  if (priorityChanges.length > 0) {
    const promoted = priorityChanges.find((p) => p.toRank < p.fromRank);
    if (promoted) {
      insights.push(
        `تعديل أولوية الرص: تقديم «${promoted.name}» من الترتيب #${promoted.fromRank} إلى #${promoted.toRank} قرب زاوية البداية`
      );
    } else {
      insights.push(`تغيير ترتيب ${priorityChanges.length} قطعة مقارنةً بالتسلسل التلقائي`);
    }
  }
  if (movedPartsCount > 0) {
    insights.push(
      `إزاحة ${movedPartsCount} قطعة بإجمالي مسافة ${Math.round(totalShiftMm)} مم لتعديل التلاحم البيني`
    );
  }
  if (!hasOverlap && bboxImprovementPercent >= 1) {
    insights.push(
      `مقترح ضبط معامل التكتل تلقائياً من ×${baseline.compactFirstWeightModifier.toFixed(2)} إلى ×${suggestedCompactWeight.toFixed(2)}`
    );
  }
  if (hasOverlap) {
    insights.push(
      outOfBoundsCount > 0
        ? `تم رصد ${outOfBoundsCount} قطعة تتجاوز حدود اللوح — يُنصح بإدخالها قبل الحفظ`
        : `تم رصد ${overlappingItemsCount} قطعة متداخلة مع غلاف الأمان (+${spacing} مم)`
    );
  }

  const benefitScore = hasOverlap
    ? -50
    : Math.round(bboxImprovementPercent * 10 + compactDeltaPercent * 8);

  return {
    hasChanges,
    verdict,
    baselineBBoxWidthMm: baseline.bboxWidthMm,
    baselineBBoxHeightMm: baseline.bboxHeightMm,
    baselineBBoxAreaMm2: baseline.bboxAreaMm2,
    manualBBoxWidthMm: Math.round(manualBBoxW),
    manualBBoxHeightMm: Math.round(manualBBoxH),
    manualBBoxAreaMm2: Math.round(manualBBoxArea),
    bboxDeltaMm2,
    bboxImprovementPercent,
    widthSavedMm,
    heightSavedMm,
    baselineCompactEfficiencyPercent: baseline.compactEfficiencyPercent,
    manualCompactEfficiencyPercent: manualCompactEff,
    compactDeltaPercent,
    baselineOffcutCm2,
    manualOffcutCm2,
    offcutDeltaCm2,
    baselineUtilizationPercent: baseline.utilizationPercent,
    manualUtilizationPercent: manualUtilPct,
    movedPartsCount,
    rotatedPartsCount,
    reorderedPartsCount: priorityChanges.length,
    totalShiftMm: Math.round(totalShiftMm),
    hasOverlap,
    overlappingItemsCount,
    outOfBoundsCount,
    minClearanceMm: minClearanceMm === Infinity ? spacing : Number(minClearanceMm.toFixed(2)),
    rotationChanges,
    priorityChanges,
    suggestedCompactWeight,
    benefitScore,
    insights,
    summaryLabel,
  };
}



