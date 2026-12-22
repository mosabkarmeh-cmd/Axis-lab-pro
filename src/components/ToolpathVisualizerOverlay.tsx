import React from 'react';

export type ToolpathLayerFilter = 'ALL' | 'CUT' | 'SCORE' | 'ENGRAVE';

export interface ToolpathItemSummary {
  id: string;
  orderIndex: number;
  name: string;
  xPx: number;
  yPx: number;
  widthMm: number;
  heightMm: number;
  widthPx?: number;
  heightPx?: number;
  rotationDeg?: number;
  cutCount: number;
  scoreCount: number;
  engraveCount: number;
  cutLengthMm: number;
  estimatedSeconds: number;
}

export type LaserSimOperationMode = 'G00' | 'ENGRAVE' | 'SCORE' | 'CUT';

export interface LaserSimulationSegment {
  id: string;
  partOrderIndex: number;
  partName: string;
  mode: LaserSimOperationMode;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lengthPx: number;
  durationWeight: number;
  cumStart: number;
  cumEnd: number;
}

export function compileToolpathSimulationSegments(
  itemsSummary: ToolpathItemSummary[],
  layerFilter: ToolpathLayerFilter
): LaserSimulationSegment[] {
  if (itemsSummary.length === 0) return [];

  const rawSegments: Omit<LaserSimulationSegment, 'cumStart' | 'cumEnd'>[] = [];
  let curX = 0;
  let curY = 0;

  const rotateLocal = (
    cx: number,
    cy: number,
    lx: number,
    ly: number,
    rotRad: number
  ): [number, number] => {
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);
    return [cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR];
  };

  const pushSeg = (
    id: string,
    partOrderIndex: number,
    partName: string,
    mode: LaserSimOperationMode,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ) => {
    const lengthPx = Math.hypot(x2 - x1, y2 - y1);
    if (lengthPx < 0.25) return;
    // G00 rapid moves are ~4x faster than G01 cutting moves
    const speedFactor =
      mode === 'G00' ? 0.26 : mode === 'ENGRAVE' ? 0.55 : mode === 'SCORE' ? 0.65 : 1.0;
    const durationWeight = Math.max(1.2, lengthPx * speedFactor);
    rawSegments.push({
      id,
      partOrderIndex,
      partName,
      mode,
      x1,
      y1,
      x2,
      y2,
      lengthPx,
      durationWeight,
    });
    curX = x2;
    curY = y2;
  };

  for (let idx = 0; idx < itemsSummary.length; idx++) {
    const item = itemsSummary[idx];
    const partNo = idx + 1;
    const wPx = Math.max(22, item.widthPx ?? item.widthMm * 2.2);
    const hPx = Math.max(22, item.heightPx ?? item.heightMm * 2.2);
    const halfW = wPx * 0.44;
    const halfH = hPx * 0.44;
    const rotRad = ((item.rotationDeg ?? 0) * Math.PI) / 180;

    const includeEngrave =
      item.engraveCount > 0 && (layerFilter === 'ALL' || layerFilter === 'ENGRAVE');
    const includeScore =
      item.scoreCount > 0 && (layerFilter === 'ALL' || layerFilter === 'SCORE');
    const includeCut =
      item.cutCount > 0 && (layerFilter === 'ALL' || layerFilter === 'CUT');

    if (!includeEngrave && !includeScore && !includeCut) {
      // Still traverse part center if filtered out
      pushSeg(`g00_${item.id}`, partNo, item.name, 'G00', curX, curY, item.xPx, item.yPx);
      continue;
    }

    // 1. ENGRAVE Boustrophedon Raster Scan Passes (always executed first before scoring/cutting)
    if (includeEngrave) {
      const scanRows = Math.min(7, Math.max(3, Math.round(Math.min(hPx, 90) / 14)));
      const engraveW = halfW * 0.65;
      const engraveH = halfH * 0.55;
      for (let r = 0; r < scanRows; r++) {
        const fracY = scanRows === 1 ? 0 : -1 + (2 * r) / (scanRows - 1);
        const ly = fracY * engraveH;
        const isRev = r % 2 === 1;
        const [sx, sy] = rotateLocal(
          item.xPx,
          item.yPx,
          isRev ? engraveW : -engraveW,
          ly,
          rotRad
        );
        const [ex, ey] = rotateLocal(
          item.xPx,
          item.yPx,
          isRev ? -engraveW : engraveW,
          ly,
          rotRad
        );
        if (r === 0) {
          pushSeg(`g00_eng_${item.id}`, partNo, item.name, 'G00', curX, curY, sx, sy);
        } else {
          pushSeg(`eng_step_${item.id}_${r}`, partNo, item.name, 'ENGRAVE', curX, curY, sx, sy);
        }
        pushSeg(`eng_scan_${item.id}_${r}`, partNo, item.name, 'ENGRAVE', sx, sy, ex, ey);
      }
    }

    // 2. SCORE Vector Marking Pass (inner feature contour)
    if (includeScore) {
      const scoreR = Math.min(halfW, halfH) * 0.58;
      const scoreSides = 8;
      const [firstSx, firstSy] = rotateLocal(item.xPx, item.yPx, scoreR, 0, rotRad);
      pushSeg(`g00_scr_${item.id}`, partNo, item.name, 'G00', curX, curY, firstSx, firstSy);
      for (let s = 1; s <= scoreSides; s++) {
        const a = (s / scoreSides) * Math.PI * 2;
        const [nx, ny] = rotateLocal(
          item.xPx,
          item.yPx,
          scoreR * Math.cos(a),
          scoreR * Math.sin(a),
          rotRad
        );
        pushSeg(`scr_${item.id}_${s}`, partNo, item.name, 'SCORE', curX, curY, nx, ny);
      }
    }

    // 3. CUT Outer Perimeter Contour Pass (executed last so part does not shift before engraving/scoring)
    if (includeCut) {
      const bevel = Math.min(halfW, halfH) * 0.18;
      const localLoop: [number, number][] = [
        [-halfW + bevel, -halfH],
        [halfW - bevel, -halfH],
        [halfW, -halfH + bevel],
        [halfW, halfH - bevel],
        [halfW - bevel, halfH],
        [-halfW + bevel, halfH],
        [-halfW, halfH - bevel],
        [-halfW, -halfH + bevel],
        [-halfW + bevel, -halfH],
      ];
      const [startCx, startCy] = rotateLocal(
        item.xPx,
        item.yPx,
        localLoop[0][0],
        localLoop[0][1],
        rotRad
      );
      pushSeg(`g00_cut_${item.id}`, partNo, item.name, 'G00', curX, curY, startCx, startCy);
      for (let k = 1; k < localLoop.length; k++) {
        const [px, py] = rotateLocal(
          item.xPx,
          item.yPx,
          localLoop[k][0],
          localLoop[k][1],
          rotRad
        );
        pushSeg(`cut_${item.id}_${k}`, partNo, item.name, 'CUT', curX, curY, px, py);
      }
    }
  }

  // Final G00 return to HOME (0,0)
  if (Math.hypot(curX, curY) > 1) {
    pushSeg('g00_return_home', itemsSummary.length, 'HOME (0,0)', 'G00', curX, curY, 0, 0);
  }

  const totalWeight = rawSegments.reduce((acc, s) => acc + s.durationWeight, 0) || 1;
  let accum = 0;
  return rawSegments.map((seg) => {
    const cumStart = accum / totalWeight;
    accum += seg.durationWeight;
    const cumEnd = Math.min(1, accum / totalWeight);
    return {
      ...seg,
      cumStart,
      cumEnd,
    };
  });
}

export interface ToolpathPiercingPoint {
  id: string;
  partOrderIndex: number;
  partName: string;
  mode: Exclude<LaserSimOperationMode, 'G00'>;
  xPx: number;
  yPx: number;
  cumProgress: number;
  nominalPowerPct: number;
  dwellMs: number;
}

export interface ToolpathPowerBandStat {
  mode: LaserSimOperationMode;
  labelAr: string;
  labelEn: string;
  nominalPowerPct: number;
  colorHex: string;
  timeSharePct: number;
  energySharePct: number;
  distanceMm: number;
  estimatedSec: number;
  energyKilojoules: number;
  piercingCount: number;
}

export interface ToolpathAnalyticsSummary {
  totalPiercingPoints: number;
  completedPiercingPoints: number;
  cutPiercingPoints: number;
  scorePiercingPoints: number;
  engravePiercingPoints: number;
  totalPiercingDwellSec: number;
  averageEffectivePowerPct: number;
  activeFiringPowerPct: number;
  beamDutyCyclePct: number;
  totalEnergyKilojoules: number;
  activeCutAndMarkDistanceMm: number;
  rapidTravelG00DistanceMm: number;
  piercingPoints: ToolpathPiercingPoint[];
  powerBands: Record<LaserSimOperationMode, ToolpathPowerBandStat>;
  perPartAnalytics: Array<{
    id: string;
    orderIndex: number;
    name: string;
    totalPiercings: number;
    cutPiercings: number;
    scorePiercings: number;
    engravePiercings: number;
    avgPowerPct: number;
    cutLengthMm: number;
    estimatedSeconds: number;
  }>;
}

export function computeToolpathAnalytics(
  itemsSummary: ToolpathItemSummary[],
  segments: LaserSimulationSegment[],
  simProgress = 1,
  pxPerMm = 2.2
): ToolpathAnalyticsSummary {
  const safeScale = Math.max(0.5, pxPerMm);
  const clampedProg = Math.max(0, Math.min(1, simProgress));

  // Extract exact geometric piercing points where G00 transitions to an active laser firing pass
  const piercingPoints: ToolpathPiercingPoint[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.mode === 'G00') continue;
    const prevMode = i === 0 ? 'G00' : segments[i - 1].mode;
    if (prevMode === 'G00' || prevMode !== seg.mode) {
      const nominalPowerPct = seg.mode === 'CUT' ? 96 : seg.mode === 'ENGRAVE' ? 58 : 38;
      const dwellMs = seg.mode === 'CUT' ? 180 : seg.mode === 'ENGRAVE' ? 35 : 55;
      piercingPoints.push({
        id: `pierce_${seg.id}_${i}`,
        partOrderIndex: seg.partOrderIndex,
        partName: seg.partName,
        mode: seg.mode,
        xPx: seg.x1,
        yPx: seg.y1,
        cumProgress: seg.cumStart,
        nominalPowerPct,
        dwellMs,
      });
    }
  }

  // Compute entity-level piercing counts per part (every closed/open CUT, SCORE, and ENGRAVE contour requires a laser pierce)
  let cutPiercingPoints = 0;
  let scorePiercingPoints = 0;
  let engravePiercingPoints = 0;

  const perPartAnalytics = itemsSummary.map((it, idx) => {
    const cPierce = Math.max(0, it.cutCount);
    const sPierce = Math.max(0, it.scoreCount);
    const ePierce = Math.max(0, it.engraveCount);
    const partTotalPiercings = Math.max(1, cPierce + sPierce + ePierce);

    cutPiercingPoints += cPierce;
    scorePiercingPoints += sPierce;
    engravePiercingPoints += ePierce;

    const weightedPwr =
      (cPierce * 96 * 1.4 + ePierce * 58 * 1.0 + sPierce * 38 * 0.7) /
      Math.max(1, cPierce * 1.4 + ePierce * 1.0 + sPierce * 0.7);

    return {
      id: it.id,
      orderIndex: idx + 1,
      name: it.name,
      totalPiercings: partTotalPiercings,
      cutPiercings: cPierce,
      scorePiercings: sPierce,
      engravePiercings: ePierce,
      avgPowerPct: Math.round(weightedPwr || 78),
      cutLengthMm: Math.round(it.cutLengthMm),
      estimatedSeconds: Number(it.estimatedSeconds.toFixed(1)),
    };
  });

  const totalEntityPiercings = cutPiercingPoints + scorePiercingPoints + engravePiercingPoints;
  const totalPiercingPoints = Math.max(totalEntityPiercings, piercingPoints.length);

  // Calculate how many piercings have been executed at current simProgress
  const completedSimPiercings =
    piercingPoints.length > 0
      ? piercingPoints.filter((p) => clampedProg >= p.cumProgress).length
      : 0;
  const completedPiercingPoints =
    piercingPoints.length > 0
      ? Math.min(
          totalPiercingPoints,
          Math.round((completedSimPiercings / piercingPoints.length) * totalPiercingPoints)
        )
      : Math.round(clampedProg * totalPiercingPoints);

  const totalPiercingDwellSec = Number(
    ((cutPiercingPoints * 180 + scorePiercingPoints * 55 + engravePiercingPoints * 35) / 1000).toFixed(
      2
    )
  );

  // Accumulate segment weights and distances by mode
  const weightByMode: Record<LaserSimOperationMode, number> = {
    CUT: 0,
    ENGRAVE: 0,
    SCORE: 0,
    G00: 0,
  };
  const distPxByMode: Record<LaserSimOperationMode, number> = {
    CUT: 0,
    ENGRAVE: 0,
    SCORE: 0,
    G00: 0,
  };

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    weightByMode[s.mode] += s.durationWeight;
    distPxByMode[s.mode] += s.lengthPx;
  }

  const totalWeight =
    weightByMode.CUT + weightByMode.ENGRAVE + weightByMode.SCORE + weightByMode.G00 || 1;
  const totalEstimatedSec = Math.max(
    1,
    itemsSummary.reduce((acc, it) => acc + it.estimatedSeconds, 0)
  );

  // Reference 80W CO2 industrial laser tube for thermal energy calculation (Watts * Seconds / 1000 = kJ)
  const referenceTubeWatts = 80;
  const nominalPowers: Record<LaserSimOperationMode, number> = {
    CUT: 96,
    ENGRAVE: 58,
    SCORE: 38,
    G00: 0,
  };

  const modeSeconds: Record<LaserSimOperationMode, number> = {
    CUT: (weightByMode.CUT / totalWeight) * totalEstimatedSec,
    ENGRAVE: (weightByMode.ENGRAVE / totalWeight) * totalEstimatedSec,
    SCORE: (weightByMode.SCORE / totalWeight) * totalEstimatedSec,
    G00: (weightByMode.G00 / totalWeight) * totalEstimatedSec,
  };

  const modeEnergyKj: Record<LaserSimOperationMode, number> = {
    CUT: (referenceTubeWatts * (nominalPowers.CUT / 100) * modeSeconds.CUT) / 1000,
    ENGRAVE: (referenceTubeWatts * (nominalPowers.ENGRAVE / 100) * modeSeconds.ENGRAVE) / 1000,
    SCORE: (referenceTubeWatts * (nominalPowers.SCORE / 100) * modeSeconds.SCORE) / 1000,
    G00: 0,
  };

  const totalEnergyKilojoules = Number(
    (modeEnergyKj.CUT + modeEnergyKj.ENGRAVE + modeEnergyKj.SCORE).toFixed(2)
  );
  const safeTotalEnergy = Math.max(0.001, totalEnergyKilojoules);

  // Scale active distances to match total reported cutLengthMm while preserving mode proportions
  const rawActiveMm =
    (distPxByMode.CUT + distPxByMode.ENGRAVE + distPxByMode.SCORE) / safeScale;
  const reportedTotalCutMm = itemsSummary.reduce((acc, it) => acc + it.cutLengthMm, 0);
  const mmCorrectionRatio =
    rawActiveMm > 1 && reportedTotalCutMm > 1 ? reportedTotalCutMm / rawActiveMm : 1;

  const powerBands: Record<LaserSimOperationMode, ToolpathPowerBandStat> = {
    CUT: {
      mode: 'CUT',
      labelAr: 'قص كامل (CUT)',
      labelEn: 'G01 High-Power Cut',
      nominalPowerPct: nominalPowers.CUT,
      colorHex: '#ff2e4c',
      timeSharePct: Number(((weightByMode.CUT / totalWeight) * 100).toFixed(1)),
      energySharePct: Number(((modeEnergyKj.CUT / safeTotalEnergy) * 100).toFixed(1)),
      distanceMm: Math.round((distPxByMode.CUT / safeScale) * mmCorrectionRatio),
      estimatedSec: Number(modeSeconds.CUT.toFixed(1)),
      energyKilojoules: Number(modeEnergyKj.CUT.toFixed(2)),
      piercingCount: cutPiercingPoints,
    },
    ENGRAVE: {
      mode: 'ENGRAVE',
      labelAr: 'حفر ونقش (ENGRAVE)',
      labelEn: 'G01 Raster Engrave',
      nominalPowerPct: nominalPowers.ENGRAVE,
      colorHex: '#fbbf24',
      timeSharePct: Number(((weightByMode.ENGRAVE / totalWeight) * 100).toFixed(1)),
      energySharePct: Number(((modeEnergyKj.ENGRAVE / safeTotalEnergy) * 100).toFixed(1)),
      distanceMm: Math.round((distPxByMode.ENGRAVE / safeScale) * mmCorrectionRatio),
      estimatedSec: Number(modeSeconds.ENGRAVE.toFixed(1)),
      energyKilojoules: Number(modeEnergyKj.ENGRAVE.toFixed(2)),
      piercingCount: engravePiercingPoints,
    },
    SCORE: {
      mode: 'SCORE',
      labelAr: 'ترقيم سطحي (SCORE)',
      labelEn: 'G01 Vector Score',
      nominalPowerPct: nominalPowers.SCORE,
      colorHex: '#00d2ff',
      timeSharePct: Number(((weightByMode.SCORE / totalWeight) * 100).toFixed(1)),
      energySharePct: Number(((modeEnergyKj.SCORE / safeTotalEnergy) * 100).toFixed(1)),
      distanceMm: Math.round((distPxByMode.SCORE / safeScale) * mmCorrectionRatio),
      estimatedSec: Number(modeSeconds.SCORE.toFixed(1)),
      energyKilojoules: Number(modeEnergyKj.SCORE.toFixed(2)),
      piercingCount: scorePiercingPoints,
    },
    G00: {
      mode: 'G00',
      labelAr: 'تنقل سريع (G00 Idle)',
      labelEn: 'G00 Rapid Travel',
      nominalPowerPct: 0,
      colorHex: '#10b981',
      timeSharePct: Number(((weightByMode.G00 / totalWeight) * 100).toFixed(1)),
      energySharePct: 0,
      distanceMm: Math.round(distPxByMode.G00 / safeScale),
      estimatedSec: Number(modeSeconds.G00.toFixed(1)),
      energyKilojoules: 0,
      piercingCount: 0,
    },
  };

  const activeWeight = weightByMode.CUT + weightByMode.ENGRAVE + weightByMode.SCORE;
  const beamDutyCyclePct = Number(((activeWeight / totalWeight) * 100).toFixed(1));
  const averageEffectivePowerPct = Number(
    (
      (weightByMode.CUT * nominalPowers.CUT +
        weightByMode.ENGRAVE * nominalPowers.ENGRAVE +
        weightByMode.SCORE * nominalPowers.SCORE) /
      totalWeight
    ).toFixed(1)
  );
  const activeFiringPowerPct =
    activeWeight > 0
      ? Number(
          (
            (weightByMode.CUT * nominalPowers.CUT +
              weightByMode.ENGRAVE * nominalPowers.ENGRAVE +
              weightByMode.SCORE * nominalPowers.SCORE) /
            activeWeight
          ).toFixed(1)
        )
      : 0;

  return {
    totalPiercingPoints,
    completedPiercingPoints,
    cutPiercingPoints,
    scorePiercingPoints,
    engravePiercingPoints,
    totalPiercingDwellSec,
    averageEffectivePowerPct,
    activeFiringPowerPct,
    beamDutyCyclePct,
    totalEnergyKilojoules,
    activeCutAndMarkDistanceMm:
      powerBands.CUT.distanceMm + powerBands.ENGRAVE.distanceMm + powerBands.SCORE.distanceMm,
    rapidTravelG00DistanceMm: powerBands.G00.distanceMm,
    piercingPoints,
    powerBands,
    perPartAnalytics,
  };
}

export interface ToolpathLaserSimulationCanvasOverlayProps {
  enabled: boolean;
  isSimPlaying: boolean;
  simProgress: number;
  simTick: number;
  showTravelPath: boolean;
  layerFilter: ToolpathLayerFilter;
  itemsSummary: ToolpathItemSummary[];
  sheetWidthPx: number;
  sheetHeightPx: number;
  pxPerMm: number;
}

function findActiveSegmentIndexBinary(
  segments: LaserSimulationSegment[],
  progress: number
): number {
  const len = segments.length;
  if (len === 0) return -1;
  if (progress <= segments[0].cumEnd) return 0;
  if (progress >= segments[len - 1].cumStart) return len - 1;

  let low = 0;
  let high = len - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const seg = segments[mid];
    if (progress < seg.cumStart) {
      high = mid - 1;
    } else if (progress > seg.cumEnd) {
      low = mid + 1;
    } else {
      return mid;
    }
  }
  return Math.max(0, Math.min(len - 1, low));
}

export const ToolpathLaserSimulationCanvasOverlay: React.FC<
  ToolpathLaserSimulationCanvasOverlayProps
> = React.memo(({
  enabled,
  isSimPlaying,
  simProgress,
  simTick,
  showTravelPath,
  layerFilter,
  itemsSummary,
  sheetWidthPx,
  sheetHeightPx,
  pxPerMm,
}) => {
  const segments = React.useMemo(
    () => compileToolpathSimulationSegments(itemsSummary, layerFilter),
    [itemsSummary, layerFilter]
  );

  const analytics = React.useMemo(
    () => computeToolpathAnalytics(itemsSummary, segments, 1, pxPerMm),
    [itemsSummary, segments, pxPerMm]
  );

  if (!enabled || itemsSummary.length === 0) return null;

  const spanW = Math.max(sheetWidthPx + 800, 2400);
  const spanH = Math.max(sheetHeightPx + 800, 2400);

  // Locate active segment at current simProgress [0..1] in O(log S)
  const clampedProgress = Math.max(0, Math.min(1, simProgress));
  const activeSegIdx = findActiveSegmentIndexBinary(segments, clampedProgress);
  const activeSeg = activeSegIdx >= 0 ? segments[activeSegIdx] : undefined;

  const localT =
    activeSeg && activeSeg.cumEnd > activeSeg.cumStart
      ? Math.max(
          0,
          Math.min(
            1,
            (clampedProgress - activeSeg.cumStart) / (activeSeg.cumEnd - activeSeg.cumStart)
          )
        )
      : 0;

  const headX = activeSeg ? activeSeg.x1 + (activeSeg.x2 - activeSeg.x1) * localT : 0;
  const headY = activeSeg ? activeSeg.y1 + (activeSeg.y2 - activeSeg.y1) * localT : 0;
  const activeMode: LaserSimOperationMode = activeSeg ? activeSeg.mode : 'G00';
  const isBeamFiring = activeMode !== 'G00' && clampedProgress > 0 && clampedProgress < 0.999;

  // Batch all completed segments (0 .. activeSegIdx - 1) into 4 consolidated SVG path strings
  let completedCutPathD = '';
  let completedScorePathD = '';
  let completedEngravePathD = '';
  let completedG00PathD = '';
  for (let i = 0; i < activeSegIdx; i++) {
    const seg = segments[i];
    const cmd = `M${seg.x1.toFixed(1)} ${seg.y1.toFixed(1)}L${seg.x2.toFixed(1)} ${seg.y2.toFixed(1)}`;
    if (seg.mode === 'CUT') completedCutPathD += cmd;
    else if (seg.mode === 'SCORE') completedScorePathD += cmd;
    else if (seg.mode === 'ENGRAVE') completedEngravePathD += cmd;
    else if (showTravelPath) completedG00PathD += cmd;
  }

  // High-frequency multi-harmonic plasma beam flicker model
  const timePhase = simTick * 0.18 + clampedProgress * 340;
  const flickerWave =
    0.82 +
    0.11 * Math.sin(timePhase * 17.3) +
    0.07 * Math.cos(timePhase * 31.7) * Math.sin(timePhase * 53.1);
  const beamFlicker = isBeamFiring
    ? isSimPlaying
      ? Math.max(0.58, Math.min(1.18, flickerWave))
      : 0.92
    : 0;

  const modePalette: Record<
    LaserSimOperationMode,
    { core: string; glow: string; label: string; powerPct: number }
  > = {
    CUT: {
      core: '#fff1f2',
      glow: '#ff2e4c',
      label: 'G01 LASER CUT',
      powerPct: Math.round(92 + beamFlicker * 7),
    },
    SCORE: {
      core: '#e0f2fe',
      glow: '#00d2ff',
      label: 'G01 VECTOR SCORE',
      powerPct: Math.round(36 + beamFlicker * 6),
    },
    ENGRAVE: {
      core: '#fef3c7',
      glow: '#fbbf24',
      label: 'G01 RASTER ENGRAVE',
      powerPct: Math.round(54 + beamFlicker * 9),
    },
    G00: {
      core: '#10b981',
      glow: '#10b981',
      label: 'G00 RAPID TRAVEL',
      powerPct: 0,
    },
  };

  const activeStyle = modePalette[activeMode];
  const scaleMm = Math.max(0.5, pxPerMm);
  const headXMm = ((headX + sheetWidthPx / 2) / scaleMm).toFixed(1);
  const headYMm = ((headY + sheetHeightPx / 2) / scaleMm).toFixed(1);

  // Direction angle of current travel for directional spark ejection
  const segAngleRad = activeSeg
    ? Math.atan2(activeSeg.y2 - activeSeg.y1, activeSeg.x2 - activeSeg.x1)
    : 0;

  // Generate 6 dynamic spark particles when firing
  const sparks: Array<{ x: number; y: number; r: number; opacity: number }> = [];
  if (isBeamFiring) {
    for (let sp = 0; sp < 6; sp++) {
      const seed = timePhase * 9.4 + sp * 2.094;
      const spreadAngle = segAngleRad + Math.PI + Math.sin(seed * 3.1) * 1.15;
      const dist = (4 + ((seed * 7.3) % 16)) * beamFlicker;
      sparks.push({
        x: headX + Math.cos(spreadAngle) * dist,
        y: headY + Math.sin(spreadAngle) * dist,
        r: Math.max(0.8, 2.1 - (dist / 18) * 1.2),
        opacity: Math.max(0.25, Math.min(0.95, 1.1 - dist / 18)),
      });
    }
  }

  const activeStrokeColor =
    activeMode === 'CUT'
      ? '#ff2e4c'
      : activeMode === 'SCORE'
      ? '#00d2ff'
      : activeMode === 'ENGRAVE'
      ? '#fbbf24'
      : '#34d399';

  return (
    <svg
      style={{
        width: `${spanW}px`,
        height: `${spanH}px`,
      }}
      viewBox={`${-spanW / 2} ${-spanH / 2} ${spanW} ${spanH}`}
      className="absolute pointer-events-none z-30 overflow-visible"
    >
      <defs>
        <marker
          id="toolpath-g00-arrow"
          viewBox="0 0 10 10"
          refX="6"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
        </marker>

        <radialGradient id="laser-plasma-cut-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="30%" stopColor="#ff2e4c" stopOpacity="0.95" />
          <stop offset="70%" stopColor="#ff2e4c" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ff2e4c" stopOpacity="0" />
        </radialGradient>

        <radialGradient id="laser-plasma-score-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="35%" stopColor="#00d2ff" stopOpacity="0.9" />
          <stop offset="75%" stopColor="#00d2ff" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#00d2ff" stopOpacity="0" />
        </radialGradient>

        <radialGradient id="laser-plasma-engrave-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="35%" stopColor="#fbbf24" stopOpacity="0.9" />
          <stop offset="75%" stopColor="#f59e0b" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Laser Origin Home Marker (0,0) */}
      <g transform="translate(0, 0)">
        <circle r="6" fill="rgba(16, 185, 129, 0.2)" stroke="#10b981" strokeWidth="1.5" />
        <circle r="2" fill="#10b981" />
        <text
          x="10"
          y="-6"
          fill="#34d399"
          fontSize="10"
          fontFamily="monospace"
          fontWeight="bold"
        >
          HOME (0,0)
        </text>
      </g>

      {/* Static G00 Rapid Travel Sequence Lines (#0 -> #1 -> #2 -> ...) */}
      {showTravelPath &&
        itemsSummary.map((pt, idx) => {
          const prevX = idx === 0 ? 0 : itemsSummary[idx - 1].xPx;
          const prevY = idx === 0 ? 0 : itemsSummary[idx - 1].yPx;
          return (
            <g key={`g00_${pt.id}`}>
              <line
                x1={prevX}
                y1={prevY}
                x2={pt.xPx}
                y2={pt.yPx}
                stroke="#10b981"
                strokeWidth="1.3"
                strokeDasharray="5,4"
                markerEnd="url(#toolpath-g00-arrow)"
                opacity="0.65"
              />
              <circle
                cx={pt.xPx}
                cy={pt.yPx}
                r="3.2"
                fill="#00d2ff"
                stroke="#0f172a"
                strokeWidth="1"
              />
            </g>
          );
        })}

      {/* Batched Traversed Simulation Kerf Burn Trails */}
      {completedG00PathD && (
        <path
          d={completedG00PathD}
          fill="none"
          stroke="#34d399"
          strokeWidth="1.5"
          strokeDasharray="4,3"
          strokeLinecap="round"
          opacity="0.8"
        />
      )}
      {completedCutPathD && (
        <g>
          <path
            d={completedCutPathD}
            fill="none"
            stroke="#ff2e4c"
            strokeWidth="2.6"
            strokeLinecap="round"
            opacity="0.28"
          />
          <path
            d={completedCutPathD}
            fill="none"
            stroke="#ff2e4c"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.95"
          />
        </g>
      )}
      {completedScorePathD && (
        <g>
          <path
            d={completedScorePathD}
            fill="none"
            stroke="#00d2ff"
            strokeWidth="2.6"
            strokeLinecap="round"
            opacity="0.28"
          />
          <path
            d={completedScorePathD}
            fill="none"
            stroke="#00d2ff"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.95"
          />
        </g>
      )}
      {completedEngravePathD && (
        <g>
          <path
            d={completedEngravePathD}
            fill="none"
            stroke="#fbbf24"
            strokeWidth="2.6"
            strokeLinecap="round"
            opacity="0.28"
          />
          <path
            d={completedEngravePathD}
            fill="none"
            stroke="#fbbf24"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.95"
          />
        </g>
      )}

      {/* Laser Piercing Points (M3 Ignition Entry Nodes) */}
      {analytics.piercingPoints.map((pt, pIdx) => {
        const isPierced = clampedProgress >= pt.cumProgress;
        const pColor =
          pt.mode === 'CUT' ? '#ff2e4c' : pt.mode === 'SCORE' ? '#00d2ff' : '#fbbf24';
        return (
          <g
            key={pt.id}
            transform={`translate(${pt.xPx}, ${pt.yPx})`}
            opacity={isPierced ? 0.95 : 0.42}
          >
            <circle
              r={isPierced ? 4.2 : 3.0}
              fill="rgba(15, 23, 42, 0.9)"
              stroke={pColor}
              strokeWidth={isPierced ? 1.5 : 1.0}
            />
            <circle r={isPierced ? 1.8 : 1.1} fill={isPierced ? '#ffffff' : pColor} />
            {isPierced && pIdx < 24 && (
              <line
                x1="-5.5"
                y1="0"
                x2="5.5"
                y2="0"
                stroke={pColor}
                strokeWidth="0.75"
                opacity="0.7"
              />
            )}
          </g>
        );
      })}

      {/* Active Segment Partial Progress */}
      {activeSeg && (activeSeg.mode !== 'G00' || showTravelPath) && (
        <g>
          {activeSeg.mode !== 'G00' && (
            <line
              x1={activeSeg.x1}
              y1={activeSeg.y1}
              x2={headX}
              y2={headY}
              stroke={activeStrokeColor}
              strokeWidth={4.2}
              strokeLinecap="round"
              opacity={0.55}
            />
          )}
          <line
            x1={activeSeg.x1}
            y1={activeSeg.y1}
            x2={headX}
            y2={headY}
            stroke={activeSeg.mode !== 'G00' ? '#ffffff' : activeStrokeColor}
            strokeWidth={activeSeg.mode === 'G00' ? 1.5 : 2.1}
            strokeDasharray={activeSeg.mode === 'G00' ? '4,3' : undefined}
            strokeLinecap="round"
            opacity={activeSeg.mode === 'G00' ? 0.8 : 0.95}
          />
        </g>
      )}

      {/* CNC Gantry X-Bridge & Y-Guide Rails */}
      <g opacity="0.72">
        {/* Horizontal X-Gantry Bridge Bar across the sheet */}
        <line
          x1={-sheetWidthPx / 2 - 24}
          y1={headY}
          x2={sheetWidthPx / 2 + 24}
          y2={headY}
          stroke="#475569"
          strokeWidth="2.5"
        />
        <line
          x1={-sheetWidthPx / 2 - 24}
          y1={headY}
          x2={sheetWidthPx / 2 + 24}
          y2={headY}
          stroke="#38bdf8"
          strokeWidth="0.9"
          strokeDasharray="8,6"
        />
        {/* Vertical Laser Alignment Guide */}
        <line
          x1={headX}
          y1={-sheetHeightPx / 2 - 18}
          x2={headX}
          y2={sheetHeightPx / 2 + 18}
          stroke="#38bdf8"
          strokeWidth="0.75"
          strokeDasharray="4,6"
          opacity="0.65"
        />
      </g>

      {/* Dynamic Spark Ejection Plume */}
      {isBeamFiring &&
        sparks.map((sp, i) => (
          <g key={`spark_${i}`}>
            <line
              x1={headX}
              y1={headY}
              x2={sp.x}
              y2={sp.y}
              stroke={activeStyle.glow}
              strokeWidth="1.1"
              opacity={sp.opacity * 0.75}
            />
            <circle
              cx={sp.x}
              cy={sp.y}
              r={sp.r}
              fill="#ffffff"
              stroke={activeStyle.glow}
              strokeWidth="0.8"
              opacity={sp.opacity}
            />
          </g>
        ))}

      {/* Animated CNC Laser Nozzle Head & Flickering Plasma Beam Spot */}
      <g transform={`translate(${headX}, ${headY})`}>
        {/* Outer Plasma Corona with Realistic Beam Flicker */}
        {isBeamFiring && (
          <>
            <circle
              r={18 * beamFlicker}
              fill={
                activeMode === 'CUT'
                  ? 'url(#laser-plasma-cut-glow)'
                  : activeMode === 'SCORE'
                  ? 'url(#laser-plasma-score-glow)'
                  : 'url(#laser-plasma-engrave-glow)'
              }
              opacity={Math.min(1, 0.72 * beamFlicker)}
            />
            <circle
              r={9.5 * beamFlicker}
              fill="none"
              stroke={activeStyle.glow}
              strokeWidth="1.4"
              opacity={Math.min(1, 0.85 * beamFlicker)}
            />
          </>
        )}

        {/* Metallic CNC Laser Carriage & Coaxial Air-Assist Nozzle Housing */}
        <rect
          x="-9"
          y="-9"
          width="18"
          height="18"
          rx="3"
          fill="rgba(15, 23, 42, 0.88)"
          stroke={isBeamFiring ? activeStyle.glow : '#38bdf8'}
          strokeWidth="1.4"
        />
        <circle
          r="5.5"
          fill="#090d16"
          stroke={isBeamFiring ? activeStyle.glow : '#10b981'}
          strokeWidth="1.3"
        />

        {/* High-Intensity Flickering Laser Focal Point */}
        <circle
          r={isBeamFiring ? Math.max(2.2, 3.8 * beamFlicker) : 2.2}
          fill={isBeamFiring ? activeStyle.core : '#10b981'}
        />

        {/* Crosshair Target Tick Marks on Nozzle */}
        <line x1="-13" y1="0" x2="-7" y2="0" stroke="#94a3b8" strokeWidth="1.1" />
        <line x1="7" y1="0" x2="13" y2="0" stroke="#94a3b8" strokeWidth="1.1" />
        <line x1="0" y1="-13" x2="0" y2="-7" stroke="#94a3b8" strokeWidth="1.1" />
        <line x1="0" y1="7" x2="0" y2="13" stroke="#94a3b8" strokeWidth="1.1" />

        {/* Live Floating Nozzle Telemetry Callout */}
        <g transform="translate(14, -24)">
          <rect
            x="0"
            y="0"
            width="162"
            height="22"
            rx="5"
            fill="rgba(9, 14, 26, 0.92)"
            stroke={activeStyle.glow}
            strokeWidth="1"
          />
          <circle
            cx="9"
            cy="11"
            r="3"
            fill={activeStyle.glow}
            opacity={isBeamFiring ? Math.min(1, beamFlicker) : 0.85}
          />
          <text
            x="17"
            y="14"
            fill="#f8fafc"
            fontSize="9.5"
            fontFamily="monospace"
            fontWeight="bold"
          >
            {`${activeStyle.label} | P:${activeStyle.powerPct}% | #${activeSeg?.partOrderIndex ?? 1}`}
          </text>
          <text
            x="4"
            y="32"
            fill="#94a3b8"
            fontSize="8.5"
            fontFamily="monospace"
            fontWeight="bold"
          >
            {`X:${headXMm}mm Y:${headYMm}mm`}
          </text>
        </g>
      </g>
    </svg>
  );
});

export interface ToolpathVisualizerHudProps {
  enabled: boolean;
  layerFilter: ToolpathLayerFilter;
  onChangeLayerFilter: (filter: ToolpathLayerFilter) => void;
  showTravelPath: boolean;
  onToggleTravelPath: () => void;
  showPartSequenceNumbers: boolean;
  onTogglePartSequenceNumbers: () => void;
  itemsSummary: ToolpathItemSummary[];
  onClose: () => void;
  onExportSequence?: (format: 'csv' | 'json') => void;
  isSimPlaying?: boolean;
  onToggleSimPlaying?: () => void;
  simProgress?: number;
  onChangeSimProgress?: (progress: number) => void;
  simSpeed?: number;
  onChangeSimSpeed?: (speed: number) => void;
  onResetSim?: () => void;
}

export const ToolpathVisualizerHud: React.FC<ToolpathVisualizerHudProps> = ({
  enabled,
  layerFilter,
  onChangeLayerFilter,
  showTravelPath,
  onToggleTravelPath,
  showPartSequenceNumbers,
  onTogglePartSequenceNumbers,
  itemsSummary,
  onClose,
  onExportSequence,
  isSimPlaying = true,
  onToggleSimPlaying,
  simProgress = 0,
  onChangeSimProgress,
  simSpeed = 1,
  onChangeSimSpeed,
  onResetSim,
}) => {
  const [showAnalyticsPanel, setShowAnalyticsPanel] = React.useState<boolean>(true);
  const [showPerPartBreakdown, setShowPerPartBreakdown] = React.useState<boolean>(false);

  const segments = React.useMemo(
    () => compileToolpathSimulationSegments(itemsSummary, layerFilter),
    [itemsSummary, layerFilter]
  );

  const analytics = React.useMemo(
    () => computeToolpathAnalytics(itemsSummary, segments, simProgress, 2.2),
    [itemsSummary, segments, simProgress]
  );

  if (!enabled) return null;

  const totalCutEntities = itemsSummary.reduce((acc, it) => acc + it.cutCount, 0);
  const totalScoreEntities = itemsSummary.reduce((acc, it) => acc + it.scoreCount, 0);
  const totalEngraveEntities = itemsSummary.reduce((acc, it) => acc + it.engraveCount, 0);
  const totalCutLengthMm = Math.round(itemsSummary.reduce((acc, it) => acc + it.cutLengthMm, 0));
  const totalEstimatedSec = Math.max(
    1,
    Math.round(itemsSummary.reduce((acc, it) => acc + it.estimatedSeconds, 0))
  );
  const currentElapsedSec = Math.round(totalEstimatedSec * Math.max(0, Math.min(1, simProgress)));

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    return mins > 0 ? `${mins}m ${remSec}s` : `${remSec}s`;
  };

  const handleExportToolpathSequence = (
    e: React.MouseEvent<HTMLButtonElement>,
    format: 'csv' | 'json'
  ) => {
    e.preventDefault();
    e.stopPropagation();

    if (onExportSequence) {
      onExportSequence(format);
      return;
    }

    const timestamp = new Date().toISOString();
    const enrichedSequence = itemsSummary.map((item, idx) => {
      const prevX = idx === 0 ? 0 : itemsSummary[idx - 1].xPx;
      const prevY = idx === 0 ? 0 : itemsSummary[idx - 1].yPx;
      const rapidTravelPx = Number(Math.hypot(item.xPx - prevX, item.yPx - prevY).toFixed(2));
      const piercingPointsCount = Math.max(
        1,
        item.cutCount + item.scoreCount + item.engraveCount
      );
      return {
        sequenceNumber: idx + 1,
        orderIndex: item.orderIndex,
        id: item.id,
        name: item.name,
        widthMm: item.widthMm,
        heightMm: item.heightMm,
        xPx: Number(item.xPx.toFixed(2)),
        yPx: Number(item.yPx.toFixed(2)),
        rapidTravelDistancePx: rapidTravelPx,
        piercingPointsCount,
        cutCount: item.cutCount,
        scoreCount: item.scoreCount,
        engraveCount: item.engraveCount,
        cutLengthMm: Number(item.cutLengthMm.toFixed(2)),
        estimatedSeconds: Number(item.estimatedSeconds.toFixed(2)),
        layerFilter,
      };
    });

    let fileContent = '';
    let mimeType = '';
    const fileExt = format;

    if (format === 'json') {
      const payload = {
        machineLogVersion: '1.1',
        exportedAt: timestamp,
        activeLayerFilter: layerFilter,
        showRapidTravelG00: showTravelPath,
        totals: {
          partsCount: itemsSummary.length,
          totalPiercingPoints: analytics.totalPiercingPoints,
          cutPiercingPoints: analytics.cutPiercingPoints,
          scorePiercingPoints: analytics.scorePiercingPoints,
          engravePiercingPoints: analytics.engravePiercingPoints,
          totalPiercingDwellSeconds: analytics.totalPiercingDwellSec,
          averageEffectivePowerPercent: analytics.averageEffectivePowerPct,
          beamDutyCyclePercent: analytics.beamDutyCyclePct,
          totalThermalEnergyKilojoules: analytics.totalEnergyKilojoules,
          cutEntities: totalCutEntities,
          scoreEntities: totalScoreEntities,
          engraveEntities: totalEngraveEntities,
          totalCutLengthMm,
          totalEstimatedSeconds: totalEstimatedSec,
        },
        laserPowerDistribution: analytics.powerBands,
        toolpathSequence: enrichedSequence,
      };
      fileContent = JSON.stringify(payload, null, 2);
      mimeType = 'application/json;charset=utf-8';
    } else {
      const escapeCsv = (val: string | number) => {
        const str = String(val ?? '');
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };
      const headers = [
        'Sequence_No',
        'Part_ID',
        'Part_Name',
        'Width_mm',
        'Height_mm',
        'Position_X_px',
        'Position_Y_px',
        'G00_Rapid_Travel_px',
        'Piercing_Points',
        'CUT_Entities',
        'SCORE_Entities',
        'ENGRAVE_Entities',
        'Cut_Length_mm',
        'Estimated_Time_sec',
        'Layer_Filter',
      ];
      const rows = enrichedSequence.map((row) =>
        [
          row.sequenceNumber,
          row.id,
          row.name,
          row.widthMm,
          row.heightMm,
          row.xPx,
          row.yPx,
          row.rapidTravelDistancePx,
          row.piercingPointsCount,
          row.cutCount,
          row.scoreCount,
          row.engraveCount,
          row.cutLengthMm,
          row.estimatedSeconds,
          row.layerFilter,
        ]
          .map(escapeCsv)
          .join(',')
      );
      fileContent = `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
      mimeType = 'text/csv;charset=utf-8';
    }

    const blob = new Blob([fileContent], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AxisLab_Toolpath_Log_${Date.now()}.${fileExt}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      dir="rtl"
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute top-10 left-1/2 -translate-x-1/2 z-40 flex flex-col gap-2 px-3.5 py-2.5 rounded-xl bg-[#0b111e]/95 border border-rose-500/60 shadow-[0_12px_35px_rgba(0,0,0,0.75)] backdrop-blur-md text-xs select-none max-w-[96vw]"
    >
      {/* Top Row: Layer Filters, Sequence & G00 Toggles, Export, Telemetry */}
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Mode Title Badge */}
        <div className="flex items-center gap-1.5 text-rose-400 font-extrabold">
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
          <i className="fa-solid fa-wand-magic-sparkles text-[11px]" />
          <span>محاكاة رأس الليزر (CNC Toolpath Sim)</span>
        </div>

        <span className="w-px h-4 bg-slate-700/90" />

        {/* Color-Coded Layer Filter Pills */}
        <div className="flex items-center gap-1 bg-[#131c2e] p-0.5 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => onChangeLayerFilter('ALL')}
            className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1 ${
              layerFilter === 'ALL'
                ? 'bg-slate-700 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>الكل</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeLayerFilter('CUT')}
            title="إظهار خطوط القص الكامل فقط (Red - ACI 1)"
            className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              layerFilter === 'CUT'
                ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#ff2e4c] shadow-[0_0_6px_#ff2e4c]" />
            <span>القص (CUT: {totalCutEntities})</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeLayerFilter('SCORE')}
            title="إظهار خطوط الترقيم والتحديد فقط (Cyan/Blue - ACI 5)"
            className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              layerFilter === 'SCORE'
                ? 'bg-sky-500/25 text-sky-300 border border-sky-400/50'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#00d2ff] shadow-[0_0_6px_#00d2ff]" />
            <span>الترقيم (SCORE: {totalScoreEntities})</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeLayerFilter('ENGRAVE')}
            title="إظهار خطوط النقش والحفر السطحي فقط (Amber - ACI 7)"
            className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              layerFilter === 'ENGRAVE'
                ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#fbbf24] shadow-[0_0_6px_#fbbf24]" />
            <span>الحفر (ENGRAVE: {totalEngraveEntities})</span>
          </button>
        </div>

        <span className="w-px h-4 bg-slate-700/90" />

        {/* Sequence Numbering, G00 Rapid Travel & Analytics Panel Toggles */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onTogglePartSequenceNumbers}
            title="إظهار/إخفاء أرقام ترتيب قص القطع (#1, #2...)"
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
              showPartSequenceNumbers
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                : 'bg-[#131c2e] border-slate-800 text-slate-400'
            }`}
          >
            <i className="fa-solid fa-arrow-down-1-9 text-[10px]" />
            <span>ترقيم التسلسل</span>
          </button>

          <button
            type="button"
            onClick={onToggleTravelPath}
            title="إظهار/إخفاء مسار تنقل رأس الليزر السريع بين القطع (G00 Rapid Travel)"
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
              showTravelPath
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                : 'bg-[#131c2e] border-slate-800 text-slate-400'
            }`}
          >
            <i className="fa-solid fa-route text-[10px]" />
            <span>مسار الليزر G00</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAnalyticsPanel((prev) => !prev)}
            title="إظهار/إخفاء لوحة تحليلات توزيع طاقة الليزر وإجمالي نقاط الاختراق (Toolpath Analytics Panel)"
            className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition-colors cursor-pointer flex items-center gap-1.5 ${
              showAnalyticsPanel
                ? 'bg-fuchsia-500/20 border-fuchsia-400/60 text-fuchsia-200 shadow-[0_0_10px_rgba(217,70,239,0.25)]'
                : 'bg-[#131c2e] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <i className="fa-solid fa-chart-pie text-[10px]" />
            <span>تحليلات الطاقة والاختراق</span>
            <span className="px-1.5 py-0.2 rounded bg-fuchsia-500/30 text-fuchsia-200 font-mono text-[9px]">
              {analytics.totalPiercingPoints} ثقب
            </span>
          </button>
        </div>

        <span className="w-px h-4 bg-slate-700/90" />

        {/* Export Toolpath Sequence for External Machine Logging (CSV / JSON) */}
        <div className="flex items-center gap-1 bg-[#131c2e] p-0.5 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={(e) => handleExportToolpathSequence(e, 'csv')}
            title="تصدير تسلسل مسار الليزر والوقت التقديري بصيغة CSV لسجلات الماكينة الخارجية (Export Toolpath CSV)"
            className="px-2 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold font-mono transition-colors cursor-pointer flex items-center gap-1"
          >
            <i className="fa-solid fa-file-csv text-[10px]" />
            <span>تصدير CSV</span>
          </button>

          <button
            type="button"
            onClick={(e) => handleExportToolpathSequence(e, 'json')}
            title="تصدير تسلسل مسار الليزر بصيغة JSON لأنظمة مراقبة الماكينات الخارجية (Export Toolpath JSON)"
            className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[10px] font-extrabold font-mono transition-colors cursor-pointer flex items-center gap-1"
          >
            <i className="fa-solid fa-file-code text-[10px]" />
            <span>JSON</span>
          </button>
        </div>

        <span className="w-px h-4 bg-slate-700/90" />

        {/* Manufacturing Telemetry Summary */}
        <div className="flex items-center gap-2 font-mono text-[10px] text-slate-300" dir="ltr">
          <span title="إجمالي طول مسار القص بالمليمتر">
            <strong className="text-rose-400">{totalCutLengthMm}</strong> mm
          </span>
          <span className="text-slate-600">·</span>
          <span title="الوقت المنقضي / الوقت الكلي للتصنيع بالليزر">
            <i className="fa-regular fa-clock text-amber-400 mr-1" />
            <strong className="text-amber-300">
              {formatDuration(currentElapsedSec)} / {formatDuration(totalEstimatedSec)}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="إغلاق وضع معاينة مسار الليزر"
          className="w-6 h-6 rounded-lg bg-slate-800 hover:bg-rose-500/30 text-slate-300 hover:text-rose-300 flex items-center justify-center transition-colors cursor-pointer mr-auto"
        >
          <i className="fa-solid fa-xmark text-[11px]" />
        </button>
      </div>

      {/* Bottom Row: Animated Laser Head Simulation Playback & Timeline Scrubber */}
      <div className="flex items-center gap-2.5 pt-1.5 border-t border-slate-800/90">
        {/* Play / Pause Button */}
        <button
          type="button"
          onClick={onToggleSimPlaying}
          title={isSimPlaying ? 'إيقاف مؤقت لحركة رأس الليزر' : 'تشغيل محاكاة رأس الليزر والشعاع'}
          className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition-colors cursor-pointer flex items-center gap-1.5 ${
            isSimPlaying
              ? 'bg-rose-500/25 border-rose-500/60 text-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
              : 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
          }`}
        >
          <i className={`fa-solid ${isSimPlaying ? 'fa-pause' : 'fa-play'} text-[10px]`} />
          <span>{isSimPlaying ? 'إيقاف مؤقت' : 'تشغيل المحاكاة'}</span>
        </button>

        {/* Restart from HOME (0,0) */}
        <button
          type="button"
          onClick={onResetSim}
          title="إعادة رأس الليزر إلى نقطة الصفر HOME (0,0)"
          className="px-2 py-1 rounded-lg bg-[#131c2e] hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1"
        >
          <i className="fa-solid fa-rotate-left text-[10px]" />
          <span>إعادة (0,0)</span>
        </button>

        {/* Simulation Timeline Progress Scrubber */}
        <div className="flex-1 flex items-center gap-2 min-w-[180px]" dir="ltr">
          <input
            type="range"
            min={0}
            max={1000}
            step={1}
            value={Math.round(simProgress * 1000)}
            onChange={(e) => onChangeSimProgress?.(Number(e.target.value) / 1000)}
            className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-rose-500"
            title="شريط التمرير الزمني لمحاكاة مسار رأس الليزر"
          />
          <span className="font-mono text-[10px] font-extrabold text-sky-300 w-10 text-right">
            {`${Math.round(simProgress * 100)}%`}
          </span>
        </div>

        {/* Speed Multiplier Selector */}
        <div className="flex items-center gap-1 bg-[#131c2e] p-0.5 rounded-lg border border-slate-800" dir="ltr">
          {[0.5, 1, 2, 4].map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => onChangeSimSpeed?.(spd)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                Math.abs(simSpeed - spd) < 0.05
                  ? 'bg-rose-500 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {`${spd}x`}
            </button>
          ))}
        </div>
      </div>

      {/* Detailed Toolpath Analytics Panel: Laser Power Distribution & Total Piercing Points */}
      {showAnalyticsPanel && (
        <div className="pt-2 mt-0.5 border-t border-slate-800/90 flex flex-col gap-2">
          {/* Top 3 KPI Analytics Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {/* Card 1: Total Piercing Points & Breakdown */}
            <div className="bg-[#11192a] border border-rose-500/30 rounded-lg px-2.5 py-2 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold text-slate-300 flex items-center gap-1.5">
                  <i className="fa-solid fa-crosshairs text-rose-400 text-[11px]" />
                  <span>إجمالي نقاط الاختراق (Total Piercing Points)</span>
                </span>
                <span
                  className="font-mono text-xs font-extrabold text-rose-300 bg-rose-500/15 border border-rose-500/40 px-1.5 py-0.5 rounded"
                  dir="ltr"
                  title="نقاط الاختراق المنفذة حالياً / إجمالي نقاط اختراق الليزر (M3 Piercing Ignitions)"
                >
                  {analytics.completedPiercingPoints} / {analytics.totalPiercingPoints}
                </span>
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono pt-0.5" dir="ltr">
                <span className="text-rose-400 font-bold" title="High-Power Full Cut Piercings">
                  CUT: {analytics.cutPiercingPoints}
                </span>
                <span className="text-sky-400 font-bold" title="Vector Score Surface Piercings">
                  SCORE: {analytics.scorePiercingPoints}
                </span>
                <span className="text-amber-400 font-bold" title="Raster Engrave Entry Ignitions">
                  ENG: {analytics.engravePiercingPoints}
                </span>
                <span className="text-slate-400" title="إجمالي زمن تثبيت الشعاع عند الثقب (Piercing Dwell Delay)">
                  Dwell: {analytics.totalPiercingDwellSec}s
                </span>
              </div>
            </div>

            {/* Card 2: Laser Power Distribution & Duty Cycle Metrics */}
            <div className="bg-[#11192a] border border-amber-500/30 rounded-lg px-2.5 py-2 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold text-slate-300 flex items-center gap-1.5">
                  <i className="fa-solid fa-bolt text-amber-400 text-[11px]" />
                  <span>توزيع طاقة الليزر (Laser Power & Duty)</span>
                </span>
                <span
                  className="font-mono text-xs font-extrabold text-amber-300 bg-amber-500/15 border border-amber-500/40 px-1.5 py-0.5 rounded"
                  dir="ltr"
                  title="متوسط طاقة الشعاع الفعالة مرجحاً بالزمن"
                >
                  Avg {analytics.averageEffectivePowerPct}%
                </span>
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono pt-0.5" dir="ltr">
                <span className="text-amber-300 font-bold" title="متوسط طاقة الليزر أثناء التشغيل الفعلي">
                  Firing: {analytics.activeFiringPowerPct}%
                </span>
                <span className="text-emerald-300 font-bold" title="نسبة زمن إطلاق الليزر الفعال من إجمالي الدورة">
                  Duty: {analytics.beamDutyCyclePct}%
                </span>
                <span className="text-fuchsia-300 font-bold" title="إجمالي الحمل الحراري التقديري لأنبوب ليزر 80W">
                  {analytics.totalEnergyKilojoules} kJ
                </span>
              </div>
            </div>

            {/* Card 3: Toolpath Motion Efficiency & Per-Part Toggle */}
            <div className="bg-[#11192a] border border-sky-500/30 rounded-lg px-2.5 py-2 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold text-slate-300 flex items-center gap-1.5">
                  <i className="fa-solid fa-gauge-high text-sky-400 text-[11px]" />
                  <span>كفاءة المسار والتنقل (Motion Efficiency)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowPerPartBreakdown((prev) => !prev)}
                  className="px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-200 text-[9px] font-bold transition-colors cursor-pointer"
                >
                  {showPerPartBreakdown ? 'إخفاء جدول القطع' : `تفاصيل القطع (${itemsSummary.length})`}
                </button>
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono pt-0.5" dir="ltr">
                <span className="text-rose-300 font-bold" title="مسافة التشغيل الفعال بالليزر (G01)">
                  G01: {analytics.activeCutAndMarkDistanceMm}mm
                </span>
                <span className="text-emerald-300 font-bold" title="مسافة التنقل السريع بدون ليزر (G00)">
                  G00: {analytics.rapidTravelG00DistanceMm}mm
                </span>
                <span className="text-slate-300">
                  Parts: {itemsSummary.length}
                </span>
              </div>
            </div>
          </div>

          {/* Stacked Multi-Band Laser Power Distribution Bar */}
          <div className="bg-[#11192a] border border-slate-800 rounded-lg px-2.5 py-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-extrabold text-slate-300 flex items-center gap-1.5">
                <i className="fa-solid fa-sliders text-fuchsia-400 text-[10px]" />
                <span>منحنى توزيع طاقة الليزر حسب العملية (Laser Power Spectrum Distribution)</span>
              </span>
              <span className="font-mono text-[10px] text-slate-400" dir="ltr">
                CUT 96% · ENGRAVE 58% · SCORE 38% · G00 0%
              </span>
            </div>

            {/* Stacked Horizontal Spectrum Bar */}
            <div
              className="w-full h-2.5 rounded-md bg-slate-900 overflow-hidden flex border border-slate-800"
              dir="ltr"
            >
              {(['CUT', 'ENGRAVE', 'SCORE', 'G00'] as LaserSimOperationMode[]).map((m) => {
                const band = analytics.powerBands[m];
                if (band.timeSharePct <= 0) return null;
                return (
                  <div
                    key={m}
                    style={{
                      width: `${Math.max(2, band.timeSharePct)}%`,
                      backgroundColor: band.colorHex,
                    }}
                    title={`${band.labelEn} | Power: ${band.nominalPowerPct}% | Time Share: ${band.timeSharePct}% | Energy: ${band.energyKilojoules} kJ`}
                    className="h-full transition-all duration-200 first:rounded-l last:rounded-r"
                  />
                );
              })}
            </div>

            {/* 4 Power Band Breakdown Pills */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
              {(['CUT', 'ENGRAVE', 'SCORE', 'G00'] as LaserSimOperationMode[]).map((m) => {
                const band = analytics.powerBands[m];
                return (
                  <div
                    key={m}
                    className="bg-[#0b111e] border border-slate-800/90 rounded px-2 py-1 flex items-center justify-between gap-1.5"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: band.colorHex,
                          boxShadow: `0 0 6px ${band.colorHex}`,
                        }}
                      />
                      <span className="text-[10px] font-bold text-slate-200 truncate">
                        {band.labelAr}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[9.5px] shrink-0" dir="ltr">
                      <span className="text-slate-300 font-extrabold">
                        P:{band.nominalPowerPct}%
                      </span>
                      <span className="text-slate-500">|</span>
                      <span className="text-sky-300 font-bold">{band.timeSharePct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Expandable Per-Part Piercing & Power Breakdown Table */}
          {showPerPartBreakdown && (
            <div className="bg-[#11192a] border border-slate-800 rounded-lg px-2.5 py-1.5 max-h-32 overflow-y-auto">
              <div className="grid grid-cols-6 gap-2 text-[9.5px] font-extrabold text-slate-400 pb-1 border-b border-slate-800">
                <span>#التسلسل</span>
                <span className="col-span-2">اسم القطعة</span>
                <span className="text-center">نقاط الاختراق (Piercings)</span>
                <span className="text-center">متوسط الطاقة</span>
                <span className="text-left" dir="ltr">
                  المسار / الزمن
                </span>
              </div>
              <div className="divide-y divide-slate-800/60">
                {analytics.perPartAnalytics.map((pt) => (
                  <div
                    key={pt.id}
                    className="grid grid-cols-6 gap-2 items-center py-1 text-[10px] font-mono text-slate-200"
                  >
                    <span className="text-sky-400 font-bold" dir="ltr">
                      #{pt.orderIndex}
                    </span>
                    <span className="col-span-2 font-sans font-bold text-slate-200 truncate">
                      {pt.name}
                    </span>
                    <span className="text-center" dir="ltr">
                      <strong className="text-rose-300">{pt.totalPiercings}</strong>{' '}
                      <span className="text-[9px] text-slate-400">
                        (C:{pt.cutPiercings} S:{pt.scorePiercings} E:{pt.engravePiercings})
                      </span>
                    </span>
                    <span className="text-center text-amber-300 font-bold" dir="ltr">
                      {pt.avgPowerPct}% Pwr
                    </span>
                    <span className="text-left text-slate-300" dir="ltr">
                      {pt.cutLengthMm}mm · {pt.estimatedSeconds}s
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

