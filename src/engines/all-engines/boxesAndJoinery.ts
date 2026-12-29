/**
 * Axis Lab Pro — Industrial Math, Parametric Boxes, Unfolder, Joinery & Stands
 */
import { buildFingerJointBoxDetails } from '../AxisLab_ExtendedBoxes';
import { buildSideWallPegLockPlan, type SideWallPegLockPlan } from '../AxisLab_PegLockEngine';
import { buildBoxHingePlan, buildHingedLidOutline, type BoxHingePlan } from '../AxisLab_BoxHingeEngine';
import { convertPathsToDXF, type EngineOutput } from './dxfEngine';

export class IndustrialMathCore {
  static generateTrueInvoluteGear(moduleVal: number, teeth: number, pressureAngle = 20, centerHole = 8): EngineOutput {
    const m = Math.max(1, Number(moduleVal) || 3);
    const z = Math.max(6, Math.round(Number(teeth) || 24));
    const paRad = (Number(pressureAngle) || 20) * (Math.PI / 180);
    const holeR = (Number(centerHole) || 8) / 2;

    const pitchRadius = (m * z) / 2;
    const baseRadius = pitchRadius * Math.cos(paRad);
    const addendum = m;
    const dedendum = m * 1.25;
    const outerRadius = pitchRadius + addendum;
    const rootRadius = Math.max(holeR + 2, pitchRadius - dedendum);

    const anglePerTooth = (Math.PI * 2) / z;
    const halfToothAngle = Math.PI / (2 * z) + (Math.tan(paRad) - paRad);
    const maxT = outerRadius > baseRadius ? Math.sqrt(Math.pow(outerRadius / baseRadius, 2) - 1) : 0.4;
    const steps = 8;

    const gearPoints: [number, number][] = [];

    for (let i = 0; i < z; i++) {
      const centerAngle = i * anglePerTooth;

      // Left flank (climb)
      for (let j = 0; j <= steps; j++) {
        const t = (j / steps) * maxT;
        const r = Math.max(rootRadius, baseRadius * Math.sqrt(1 + t * t));
        const invAlpha = t - Math.atan(t);
        const theta = centerAngle - halfToothAngle + invAlpha;
        gearPoints.push([r * Math.cos(theta), r * Math.sin(theta)]);
      }

      // Right flank (descent)
      for (let j = steps; j >= 0; j--) {
        const t = (j / steps) * maxT;
        const r = Math.max(rootRadius, baseRadius * Math.sqrt(1 + t * t));
        const invAlpha = t - Math.atan(t);
        const theta = centerAngle + halfToothAngle - invAlpha;
        gearPoints.push([r * Math.cos(theta), r * Math.sin(theta)]);
      }
    }

    const dPath = gearPoints.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';
    const holePoints: [number, number][] = [];
    for (let a = 0; a < 36; a++) {
      const rad = (a * 10 * Math.PI) / 180;
      holePoints.push([holeR * Math.cos(rad), holeR * Math.sin(rad)]);
    }

    const size = Math.ceil((outerRadius + 10) * 2);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-outerRadius - 10} ${-outerRadius - 10} ${size} ${size}" width="${size}mm" height="${size}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${dPath}" stroke="#ef4444" data-layer="CUT" />
        <circle cx="0" cy="0" r="${holeR}" stroke="#ef4444" data-layer="CUT" />
        <circle cx="0" cy="0" r="${pitchRadius.toFixed(2)}" stroke="#3b82f6" stroke-dasharray="3,2" data-layer="SCORE" />
        <line x1="-5" y1="0" x2="5" y2="0" stroke="#22c55e" data-layer="GUIDE" />
        <line x1="0" y1="-5" x2="0" y2="5" stroke="#22c55e" data-layer="GUIDE" />
      </g>
    </svg>`;

    const pitchCirclePoints: [number, number][] = [];
    for (let a = 0; a < 36; a++) {
      const rad = (a * 10 * Math.PI) / 180;
      pitchCirclePoints.push([pitchRadius * Math.cos(rad), pitchRadius * Math.sin(rad)]);
    }

    return {
      svg,
      dxf: convertPathsToDXF([
        { layer: 'CUT', points: gearPoints, closed: true },
        { layer: 'CUT', points: holePoints, closed: true },
        { layer: 'SCORE', points: pitchCirclePoints, closed: true },
        { layer: 'GUIDE', points: [[-5, 0], [5, 0]], closed: false },
        { layer: 'GUIDE', points: [[0, -5], [0, 5]], closed: false },
      ]),
      widthMm: Math.round(outerRadius * 2),
      heightMm: Math.round(outerRadius * 2),
      partsCount: 1,
      cutPathLengthMm: Math.round(2 * Math.PI * outerRadius * 1.45),
    };
  }
}

// 1.5 Maker.js Boolean Guard Clauses (حماية عمليات الدمج والطرح من النماذج الفارغة أو التالفة)
export class MakerBooleanGuards {
  static isValidModel(model: any): boolean {
    if (!model || typeof model !== 'object') return false;
    const hasPaths =
      Boolean(model.paths) &&
      typeof model.paths === 'object' &&
      Object.keys(model.paths).some((k) => Boolean(model.paths[k]));
    if (hasPaths) return true;
    const hasSubModels =
      Boolean(model.models) &&
      typeof model.models === 'object' &&
      Object.keys(model.models).some((k) => MakerBooleanGuards.isValidModel(model.models[k]));
    return hasSubModels;
  }

  static safeCombineUnion(makerjs: any, modelA: any, modelB: any): any {
    const validA = MakerBooleanGuards.isValidModel(modelA);
    const validB = MakerBooleanGuards.isValidModel(modelB);
    if (!validA && !validB) return { paths: {}, models: {} };
    if (!validA) return modelB;
    if (!validB) return modelA;
    try {
      if (makerjs?.model?.combineUnion) {
        return makerjs.model.combineUnion(modelA, modelB) || { models: { a: modelA, b: modelB } };
      }
    } catch {
      // Fallback to non-destructive composite model on collinear/degenerate intersections
    }
    return { models: { a: modelA, b: modelB } };
  }

  static safeCombineSubtraction(makerjs: any, baseModel: any, cutModel: any): any {
    const validBase = MakerBooleanGuards.isValidModel(baseModel);
    const validCut = MakerBooleanGuards.isValidModel(cutModel);
    if (!validBase) return { paths: {}, models: {} };
    if (!validCut) return baseModel;
    try {
      if (makerjs?.model?.combineSubtraction) {
        return makerjs.model.combineSubtraction(baseModel, cutModel) || baseModel;
      }
    } catch {
      // Preserve baseModel if subtraction fails
    }
    return baseModel;
  }

  static safeCombineIntersection(makerjs: any, modelA: any, modelB: any): any {
    const validA = MakerBooleanGuards.isValidModel(modelA);
    const validB = MakerBooleanGuards.isValidModel(modelB);
    if (!validA || !validB) return validA ? modelA : validB ? modelB : { paths: {}, models: {} };
    try {
      if (makerjs?.model?.combineIntersection) {
        return makerjs.model.combineIntersection(modelA, modelB) || modelA;
      }
    } catch {
      // Fallback to modelA
    }
    return modelA;
  }

  static installGlobalGuards(makerjs: any): void {
    if (!makerjs || !makerjs.model || makerjs.model.__axisGuardsInstalled) return;
    const origUnion = makerjs.model.combineUnion?.bind(makerjs.model);
    const origSub = makerjs.model.combineSubtraction?.bind(makerjs.model);
    const origInter = makerjs.model.combineIntersection?.bind(makerjs.model);
    const origCombine = makerjs.model.combine?.bind(makerjs.model);

    if (origUnion) {
      makerjs.model.combineUnion = (a: any, b: any) => {
        if (!MakerBooleanGuards.isValidModel(a)) return MakerBooleanGuards.isValidModel(b) ? b : { paths: {}, models: {} };
        if (!MakerBooleanGuards.isValidModel(b)) return a;
        try {
          return origUnion(a, b) || { models: { a, b } };
        } catch {
          return { models: { a, b } };
        }
      };
    }

    if (origSub) {
      makerjs.model.combineSubtraction = (a: any, b: any) => {
        if (!MakerBooleanGuards.isValidModel(a)) return { paths: {}, models: {} };
        if (!MakerBooleanGuards.isValidModel(b)) return a;
        try {
          return origSub(a, b) || a;
        } catch {
          return a;
        }
      };
    }

    if (origInter) {
      makerjs.model.combineIntersection = (a: any, b: any) => {
        if (!MakerBooleanGuards.isValidModel(a) || !MakerBooleanGuards.isValidModel(b)) {
          return MakerBooleanGuards.isValidModel(a) ? a : MakerBooleanGuards.isValidModel(b) ? b : { paths: {}, models: {} };
        }
        try {
          return origInter(a, b) || a;
        } catch {
          return a;
        }
      };
    }

    if (origCombine) {
      makerjs.model.combine = (
        a: any,
        b: any,
        includeAInsideB?: boolean,
        includeAOutsideB?: boolean,
        includeBInsideA?: boolean,
        includeBOutsideA?: boolean,
        options?: any
      ) => {
        if (!MakerBooleanGuards.isValidModel(a)) return MakerBooleanGuards.isValidModel(b) ? b : { paths: {}, models: {} };
        if (!MakerBooleanGuards.isValidModel(b)) return a;
        try {
          return origCombine(a, b, includeAInsideB, includeAOutsideB, includeBInsideA, includeBOutsideA, options);
        } catch {
          return a;
        }
      };
    }

    makerjs.model.__axisGuardsInstalled = true;
  }
}

// 2. AxisLab_BoxMakerEngine (Clean Vector Edition - Continuous Path Finger-Joint Box)
export type EdgeJointMode = boolean | 'male' | 'female' | 'flat';
export type CombFingerMode = 'auto' | 'manual' | 'fine' | 'wide';
export type BoxDimensionMode = 'outer' | 'inner';
export type BoxFitTolerance = 'press' | 'snug' | 'easy' | 'custom';
export type CombEdgeProfile = 'male_odd' | 'female_even' | 'flat_outer';
export type BoxPanelRole = 'BOTTOM' | 'TOP' | 'FRONT' | 'BACK' | 'LEFT' | 'RIGHT';

export interface BoxJoineryToleranceMetrics {
  baseKerfMm: number;
  kerfCompensationPercent: number;
  fitTolerance: BoxFitTolerance;
  jointClearanceMm: number;
  totalTargetClearanceMm: number;
  fingerDepthAllowanceMm: number;
  jointDepthMm: number;
  effectiveKerfOffsetMm: number;
  predictedPhysicalGapMm: number;
  fitCategory: 'interference' | 'press' | 'snug' | 'loose';
}

export interface BoxGenerationOptions {
  fingerMode?: CombFingerMode | string;
  dimensionMode?: BoxDimensionMode | string;
  fitTolerance?: BoxFitTolerance | string;
  jointClearance?: number;
  kerfCompensationPercent?: number;
  fingerDepthAllowance?: number;
  autoCombJoints?: boolean;
  frontWindowStyle?: string;
  windowMargin?: number;
  sideHandles?: string;
  handlePlacement?: string;
  handleWidth?: number;
  handleHeight?: number;
  handleCornerRadius?: number;
  handleTopOffset?: number;
  handlePocketDepth?: number;
  handleFingerCount?: number;
  ventilationPattern?: string;
  internalDividerCount?: number;
  partitionGridCols?: number;
  partitionGridRows?: number;
  partitionJoineryMode?: string;
  partitionHeightPercent?: number;
  partitionFingerCount?: number;
  partitionSlotClearance?: number;
  partitionFingerScoop?: boolean | string;
  sideWallPegLocks?: string;
  pegLockStyle?: string;
  pegProtrusionMm?: number;
  pegClearance?: number;
  pegSpareCount?: number;
  hingeType?: string;
  livingHingePattern?: string;
  hingeBendRadiusMm?: number;
  hingeKerfPitchMm?: number;
  hingeBridgeMm?: number;
  pinHingeStyle?: string;
  pinHingeCount?: number;
  pinDiameterMm?: number;
  pinClearanceMm?: number;
  lidThumbNotch?: string | boolean;
  engraveDecoration?: string;
}

export interface BuiltBoxPanel {
  label: BoxPanelRole;
  w: number;
  h: number;
  ox: number;
  oy: number;
  tabsX: number;
  tabsY: number;
  pts: [number, number][];
}

function createConnectTheDotsModel(closed: boolean, points: [number, number][]): any {
  const mjs = (globalThis as any).makerjs;
  if (mjs?.models?.ConnectTheDots) {
    return new mjs.models.ConnectTheDots(closed, points);
  }
  const paths: Record<string, any> = {};
  const count = closed ? points.length : Math.max(0, points.length - 1);
  for (let i = 0; i < count; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    if (Math.abs(p1[0] - p2[0]) < 0.001 && Math.abs(p1[1] - p2[1]) < 0.001) continue;
    paths[`line_${i}`] = {
      type: 'line',
      origin: [p1[0], p1[1]],
      end: [p2[0], p2[1]],
      layer: 'CUT',
    };
  }
  return { paths, layer: 'CUT', units: 'mm' };
}

export class BoxMakerEngine {
  static parseCombFingerMode(raw?: string): CombFingerMode {
    const s = String(raw || '').toLowerCase();
    if (s.includes('manual') || s.includes('مخصص')) return 'manual';
    if (s.includes('fine') || s.includes('دقيق') || s.includes('متقارب')) return 'fine';
    if (s.includes('wide') || s.includes('عريض') || s.includes('سريع')) return 'wide';
    return 'auto';
  }

  static parseDimensionMode(raw?: string): BoxDimensionMode {
    const s = String(raw || '').toLowerCase();
    if (s.includes('inner') || s.includes('داخل')) return 'inner';
    return 'outer';
  }

  static parseFitTolerance(raw?: string): BoxFitTolerance {
    const s = String(raw || '').toLowerCase();
    if (s.includes('custom') || s.includes('مخصص') || s.includes('تخصيص')) return 'custom';
    if (s.includes('easy') || s.includes('سهل') || s.includes('loose')) return 'easy';
    if (s.includes('snug') || s.includes('غراء') || s.includes('قياسي')) return 'snug';
    return 'press';
  }

  /**
   * Resolves exact finger-joint clearance, kerf compensation scale, and tab depth allowance
   * into a signed per-edge kerf/clearance shoulder offset and predicted post-cut physical gap.
   */
  static resolveJoineryTolerance(
    kerf: number,
    thickness: number,
    options: BoxGenerationOptions = {}
  ): BoxJoineryToleranceMetrics {
    const baseKerfMm = Number(Math.max(0, Math.min(1.0, Number(kerf ?? 0.15))).toFixed(3));
    const fitTolerance = this.parseFitTolerance(options.fitTolerance);
    const kerfCompensationPercent = Math.round(
      Math.max(0, Math.min(150, Number(options.kerfCompensationPercent ?? 100)))
    );
    const jointClearanceMm = Number(
      Math.max(-0.25, Math.min(0.5, Number(options.jointClearance ?? 0))).toFixed(3)
    );
    const fingerDepthAllowanceMm = Number(
      Math.max(-0.25, Math.min(0.35, Number(options.fingerDepthAllowance ?? 0))).toFixed(3)
    );

    const presetBaseClearance =
      fitTolerance === 'easy' ? 0.18 : fitTolerance === 'snug' ? 0.08 : 0;
    const totalTargetClearanceMm = Number(
      ((fitTolerance === 'custom' ? 0 : presetBaseClearance) + jointClearanceMm).toFixed(3)
    );

    const compScale = kerfCompensationPercent / 100;
    // Signed shoulder offset: positive widens protruding tabs & narrows slots; negative widens clearance gap
    const effectiveKerfOffsetMm = Number(
      (baseKerfMm * compScale - totalTargetClearanceMm * 0.5).toFixed(4)
    );
    const predictedPhysicalGapMm = Number(
      (2 * baseKerfMm - 2 * effectiveKerfOffsetMm).toFixed(3)
    );
    const jointDepthMm = Number(
      Math.max(0.5, Math.min(thickness * 1.45, thickness + fingerDepthAllowanceMm)).toFixed(3)
    );

    const fitCategory: BoxJoineryToleranceMetrics['fitCategory'] =
      predictedPhysicalGapMm <= -0.02
        ? 'interference'
        : predictedPhysicalGapMm <= 0.04
        ? 'press'
        : predictedPhysicalGapMm <= 0.14
        ? 'snug'
        : 'loose';

    return {
      baseKerfMm,
      kerfCompensationPercent,
      fitTolerance,
      jointClearanceMm,
      totalTargetClearanceMm,
      fingerDepthAllowanceMm,
      jointDepthMm,
      effectiveKerfOffsetMm,
      predictedPhysicalGapMm,
      fitCategory,
    };
  }

  /**
   * Computes an odd, structurally safe comb finger count (>= 3) for a given inner edge span
   * and material thickness, automatically balancing finger strength and visual symmetry.
   */
  static computeAutoCombFingerCount(
    innerLengthMm: number,
    thicknessMm: number,
    mode: CombFingerMode = 'auto',
    manualTabWidth = 15
  ): number {
    const safeLen = Math.max(10, innerLengthMm);
    const minFingerW = Math.max(3.6, thicknessMm * 1.45);
    let targetPitch: number;

    if (mode === 'manual') {
      targetPitch = Math.max(minFingerW, Math.min(safeLen / 3, Number(manualTabWidth) || 15));
    } else if (mode === 'fine') {
      targetPitch = Math.max(minFingerW, Math.min(18, thicknessMm * 2.15));
    } else if (mode === 'wide') {
      targetPitch = Math.max(Math.max(10, thicknessMm * 4.5), Math.min(38, safeLen / 3.4));
    } else {
      // Auto optimal comb-finger pitch: scales gracefully with material thickness & edge length
      const thicknessGuided = Math.max(6.5, thicknessMm * 3.35);
      const spanGuided = safeLen / 5.5;
      targetPitch = Math.max(minFingerW, Math.min(28, Math.max(thicknessGuided, Math.min(thicknessMm * 5.2, spanGuided))));
    }

    let count = Math.max(3, Math.round(safeLen / Math.max(1, targetPitch)));
    if (count % 2 === 0) {
      count = safeLen / (count + 1) >= minFingerW ? count + 1 : Math.max(3, count - 1);
    }
    while (count > 3 && safeLen / count < minFingerW) {
      count -= 2;
    }
    return count;
  }

  /**
   * Traces one directed comb-finger edge in clockwise panel space (from start -> end).
   * Outer edge sits along line offset=0; inward recess sits at offset=+t along inward normal.
   * Kerf compensation symmetrically widens every protruding finger by +k/2 per shoulder
   * and narrows every recessed slot by -k/2 per shoulder — including 3-way corner transitions.
   */
  static traceCombSide(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    fingerCount: number,
    profile: CombEdgeProfile,
    kerf: number,
    startCornerInset: number,
    endCornerInset: number,
    startCornerOut: boolean,
    endCornerOut: boolean,
    includeCornerSpans = true,
    extendedFingerConfig?: { indices: Set<number>; extraDepthMm: number }
  ): [number, number][] {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const totalLen = Math.hypot(dx, dy);
    if (totalLen < 1e-4) return [];

    const ux = dx / totalLen;
    const uy = dy / totalLen;
    // Clockwise polygon in SVG Y-down space: inward normal points to the RIGHT of travel (-uy, ux)
    const inX = -uy;
    const inY = ux;

    const ptAt = (s: number, depthIn: number): [number, number] => [
      x1 + ux * s + inX * depthIn,
      y1 + uy * s + inY * depthIn,
    ];

    const pts: [number, number][] = [];
    const pushPt = (p: [number, number]) => {
      if (pts.length > 0) {
        const prev = pts[pts.length - 1];
        if (Math.abs(prev[0] - p[0]) < 1e-4 && Math.abs(prev[1] - p[1]) < 1e-4) return;
      }
      pts.push(p);
    };

    const sStart = startCornerInset;
    const sEnd = totalLen - endCornerInset;
    const innerLen = sEnd - sStart;

    if (profile === 'flat_outer' || innerLen <= 1e-3) {
      pushPt(ptAt(includeCornerSpans ? 0 : sStart, 0));
      pushPt(ptAt(includeCornerSpans ? totalLen : sEnd, 0));
      return pts;
    }

    const n = Math.max(3, fingerCount % 2 === 0 ? fingerCount + 1 : fingerCount);
    const step = innerLen / n;
    const maxSafeHk = Math.min(step * 0.24, Math.abs(thickness) * 0.45);
    const hk = Math.max(-maxSafeHk, Math.min(maxSafeHk, kerf * 0.5));
    const isSegOut = (idx: number) => (profile === 'male_odd' ? idx % 2 === 1 : idx % 2 === 0);
    const getSegDepth = (idx: number) => {
      if (!isSegOut(idx)) return thickness;
      if (
        extendedFingerConfig &&
        extendedFingerConfig.extraDepthMm > 0.05 &&
        extendedFingerConfig.indices.has(idx)
      ) {
        return -extendedFingerConfig.extraDepthMm;
      }
      return 0;
    };

    const startDepth = startCornerOut ? 0 : thickness;
    if (includeCornerSpans && startCornerInset > 1e-4) {
      pushPt(ptAt(0, startDepth));
    }

    for (let i = 0; i < n; i++) {
      const segOut = isSegOut(i);
      const segDepth = getSegDepth(i);

      if (i === 0) {
        if (includeCornerSpans && startCornerInset > 1e-4) {
          if (Math.abs(startDepth - segDepth) > 1e-4) {
            const shoulderS = sStart + (startCornerOut ? hk : -hk);
            pushPt(ptAt(shoulderS, startDepth));
            pushPt(ptAt(shoulderS, segDepth));
          } else {
            pushPt(ptAt(sStart, segDepth));
          }
        } else {
          pushPt(ptAt(sStart, segDepth));
        }
      } else {
        const prevOut = isSegOut(i - 1);
        const prevDepth = getSegDepth(i - 1);
        if (Math.abs(prevDepth - segDepth) > 1e-4) {
          // Stepping OUT (slot -> tab) shifts earlier by -hk; stepping IN (tab -> slot) shifts later by +hk
          const shoulderS = sStart + i * step + (segOut ? -hk : hk);
          pushPt(ptAt(shoulderS, prevDepth));
          pushPt(ptAt(shoulderS, segDepth));
        }
      }
    }

    const lastOut = isSegOut(n - 1);
    const lastDepth = getSegDepth(n - 1);
    const endDepth = endCornerOut ? 0 : thickness;
    if (includeCornerSpans && endCornerInset > 1e-4) {
      if (Math.abs(lastDepth - endDepth) > 1e-4) {
        const shoulderS = sEnd + (lastOut ? hk : -hk);
        pushPt(ptAt(shoulderS, lastDepth));
        pushPt(ptAt(shoulderS, endDepth));
      } else {
        pushPt(ptAt(sEnd, endDepth));
      }
      pushPt(ptAt(totalLen, endDepth));
    } else {
      pushPt(ptAt(sEnd, lastDepth));
    }

    return pts;
  }

  /**
   * Builds a single mathematically airtight comb-finger panel in SVG Y-down coordinates
   * with exact 3-way 3D corner ownership so all 6 faces interlock with zero collision and zero corner gaps.
   */
  static buildCombPanel(
    role: 'bottom_top' | 'front_back' | 'left_right',
    outerW: number,
    outerH: number,
    t: number,
    tabsX: number,
    tabsY: number,
    kerf = 0.15,
    ox = 0,
    oy = 0,
    isTopFlat = false,
    jointDepthOverride?: number,
    verticalExtConfig?: {
      rightIndices: Set<number>;
      leftIndices: Set<number>;
      extraDepthMm: number;
    }
  ): { models: { outline: any }; model: any; points: [number, number][] } {
    const allPoints: [number, number][] = [];
    const jd = jointDepthOverride !== undefined ? Math.max(0.5, jointDepthOverride) : t;
    const appendSide = (sidePts: [number, number][]) => {
      for (const p of sidePts) {
        if (allPoints.length > 0) {
          const prev = allPoints[allPoints.length - 1];
          if (Math.abs(prev[0] - p[0]) < 1e-3 && Math.abs(prev[1] - p[1]) < 1e-3) continue;
        }
        allPoints.push([Number(p[0].toFixed(3)), Number(p[1].toFixed(3))]);
      }
    };

    if (role === 'bottom_top') {
      // Yields all 4 corner cubes: use max(t, jd) so positive fingerDepthAllowance never crosses adjacent slot bottoms at corners
      const btInset = Math.max(t, jd);
      appendSide(this.traceCombSide(ox, oy, ox + outerW, oy, jd, tabsX, 'male_odd', kerf, btInset, btInset, false, false, false));
      appendSide(this.traceCombSide(ox + outerW, oy, ox + outerW, oy + outerH, jd, tabsY, 'male_odd', kerf, btInset, btInset, false, false, false));
      appendSide(this.traceCombSide(ox + outerW, oy + outerH, ox, oy + outerH, jd, tabsX, 'male_odd', kerf, btInset, btInset, false, false, false));
      appendSide(this.traceCombSide(ox, oy + outerH, ox, oy, jd, tabsY, 'male_odd', kerf, btInset, btInset, false, false, false));
    } else if (role === 'front_back') {
      // Owns all 4 corner cubes: top/bottom have female_even (flush corners), left/right have male_odd with outward corner tabs
      const topProfile: CombEdgeProfile = isTopFlat ? 'flat_outer' : 'female_even';
      appendSide(this.traceCombSide(ox, oy, ox + outerW, oy, jd, tabsX, topProfile, kerf, t, t, true, true, true));
      appendSide(this.traceCombSide(ox + outerW, oy, ox + outerW, oy + outerH, jd, tabsY, 'male_odd', kerf, t, t, true, true, true));
      appendSide(this.traceCombSide(ox + outerW, oy + outerH, ox, oy + outerH, jd, tabsX, 'female_even', kerf, t, t, true, true, true));
      appendSide(this.traceCombSide(ox, oy + outerH, ox, oy, jd, tabsY, 'male_odd', kerf, t, t, true, true, true));
    } else {
      // LEFT / RIGHT: yields X corner cubes to FRONT/BACK (tucked at x=t and x=W-t), owns female_even comb teeth on all 4 inner spans
      const topProfile: CombEdgeProfile = isTopFlat ? 'flat_outer' : 'female_even';
      const rightExt =
        verticalExtConfig && verticalExtConfig.extraDepthMm > 0.05
          ? { indices: verticalExtConfig.rightIndices, extraDepthMm: verticalExtConfig.extraDepthMm }
          : undefined;
      const leftExt =
        verticalExtConfig && verticalExtConfig.extraDepthMm > 0.05
          ? { indices: verticalExtConfig.leftIndices, extraDepthMm: verticalExtConfig.extraDepthMm }
          : undefined;
      appendSide(this.traceCombSide(ox, oy, ox + outerW, oy, jd, tabsX, topProfile, kerf, t, t, false, false, false));
      appendSide(this.traceCombSide(ox + outerW, oy, ox + outerW, oy + outerH, jd, tabsY, 'female_even', kerf, t, t, false, false, true, rightExt));
      appendSide(this.traceCombSide(ox + outerW, oy + outerH, ox, oy + outerH, jd, tabsX, 'female_even', kerf, t, t, false, false, false));
      appendSide(this.traceCombSide(ox, oy + outerH, ox, oy, jd, tabsY, 'female_even', kerf, t, t, false, false, true, leftExt));
    }

    const finalPts = this.cleanPolygonPoints(allPoints);
    const outline = createConnectTheDotsModel(true, finalPts);
    return {
      models: { outline },
      model: outline,
      points: finalPts,
    };
  }

  /**
   * Cleans a closed polygon polyline: deduplicates adjacent points, strips closing duplicate,
   * and removes redundant collinear mid-vertices for crisp laser-ready polylines.
   */
  static cleanPolygonPoints(rawPoints: [number, number][]): [number, number][] {
    const cleaned: [number, number][] = [];
    for (let i = 0; i < rawPoints.length; i++) {
      const p: [number, number] = [Number(rawPoints[i][0].toFixed(3)), Number(rawPoints[i][1].toFixed(3))];
      if (cleaned.length > 0) {
        const prev = cleaned[cleaned.length - 1];
        if (Math.abs(prev[0] - p[0]) < 1e-3 && Math.abs(prev[1] - p[1]) < 1e-3) continue;
      }
      cleaned.push(p);
    }
    if (cleaned.length > 2) {
      const first = cleaned[0];
      const last = cleaned[cleaned.length - 1];
      if (Math.abs(first[0] - last[0]) < 1e-3 && Math.abs(first[1] - last[1]) < 1e-3) {
        cleaned.pop();
      }
    }

    const simplified: [number, number][] = [];
    const m = cleaned.length;
    for (let i = 0; i < m; i++) {
      const prev = cleaned[(i - 1 + m) % m];
      const curr = cleaned[i];
      const next = cleaned[(i + 1) % m];
      const cross = (curr[0] - prev[0]) * (next[1] - curr[1]) - (curr[1] - prev[1]) * (next[0] - curr[0]);
      const dot = (curr[0] - prev[0]) * (next[0] - curr[0]) + (curr[1] - prev[1]) * (next[1] - curr[1]);
      if (Math.abs(cross) < 1e-4 && dot > 0) continue;
      simplified.push(curr);
    }

    return simplified.length >= 4 ? simplified : cleaned;
  }

  /**
   * Mirrors a closed polygon horizontally inside [ox, ox + width] while preserving clockwise winding.
   */
  static mirrorPolygonX(points: [number, number][], ox: number, width: number): [number, number][] {
    const mirrored = points.map(([x, y]): [number, number] => [
      Number((ox + width - (x - ox)).toFixed(3)),
      Number(y.toFixed(3)),
    ]);
    return mirrored.reverse();
  }

  /**
   * Builds an arbitrary 4-edge rectangular comb-finger panel with independent per-edge profiles,
   * corner ownership, and finger counts (ideal for asymmetric/open-top/stepped box corners).
   */
  static buildCustomCombPanel(
    outerW: number,
    outerH: number,
    t: number,
    edges: {
      top: { profile: CombEdgeProfile; fingers: number; startOut: boolean; endOut: boolean; includeCorners?: boolean };
      right: { profile: CombEdgeProfile; fingers: number; startOut: boolean; endOut: boolean; includeCorners?: boolean };
      bottom: { profile: CombEdgeProfile; fingers: number; startOut: boolean; endOut: boolean; includeCorners?: boolean };
      left: { profile: CombEdgeProfile; fingers: number; startOut: boolean; endOut: boolean; includeCorners?: boolean };
    },
    kerf = 0.15,
    ox = 0,
    oy = 0
  ): [number, number][] {
    const raw: [number, number][] = [
      ...this.traceCombSide(ox, oy, ox + outerW, oy, t, edges.top.fingers, edges.top.profile, kerf, t, t, edges.top.startOut, edges.top.endOut, edges.top.includeCorners ?? true),
      ...this.traceCombSide(ox + outerW, oy, ox + outerW, oy + outerH, t, edges.right.fingers, edges.right.profile, kerf, t, t, edges.right.startOut, edges.right.endOut, edges.right.includeCorners ?? true),
      ...this.traceCombSide(ox + outerW, oy + outerH, ox, oy + outerH, t, edges.bottom.fingers, edges.bottom.profile, kerf, t, t, edges.bottom.startOut, edges.bottom.endOut, edges.bottom.includeCorners ?? true),
      ...this.traceCombSide(ox, oy + outerH, ox, oy, t, edges.left.fingers, edges.left.profile, kerf, t, t, edges.left.startOut, edges.left.endOut, edges.left.includeCorners ?? true),
    ];
    return this.cleanPolygonPoints(raw);
  }

  /**
   * Backward-compatible legacy helper: generates a single tabbed edge array.
   */
  static getEdgePoints(
    length: number,
    thickness: number,
    tabCount: number,
    isMale: boolean,
    kerf = 0.1
  ): [number, number][] {
    const n = Math.max(3, tabCount % 2 === 0 ? tabCount + 1 : tabCount);
    const step = length / n;
    const hk = Math.max(0, Math.min(kerf * 0.5, step * 0.22));
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const isOut = isMale ? i % 2 === 1 : i % 2 === 0;
      const depth = isOut ? thickness : 0;
      const sStart = i === 0 ? 0 : i * step + (isOut ? -hk : hk);
      const sEnd = i === n - 1 ? length : (i + 1) * step + (isOut ? hk : -hk);
      if (i === 0) {
        pts.push([0, depth]);
      } else {
        const prevDepth = !isOut ? thickness : 0;
        pts.push([sStart, prevDepth]);
        pts.push([sStart, depth]);
      }
      pts.push([sEnd, depth]);
    }
    return pts;
  }

  /**
   * Backward-compatible panel builder delegating to exact comb-finger corner geometry.
   */
  static buildPanel(
    w: number,
    h: number,
    t: number,
    tabsX: number,
    tabsY: number,
    edgesMale: [EdgeJointMode, EdgeJointMode, EdgeJointMode, EdgeJointMode] | boolean[],
    kerf = 0.15,
    ox = 0,
    oy = 0
  ): { models: { outline: any }; model: any; points: [number, number][] } {
    const isTopFlat = edgesMale[0] === 'flat';
    const e0 = edgesMale[0] === true || edgesMale[0] === 'male';
    const e1 = edgesMale[1] === true || edgesMale[1] === 'male';
    const e2 = edgesMale[2] === true || edgesMale[2] === 'male';
    const e3 = edgesMale[3] === true || edgesMale[3] === 'male';
    const role: 'bottom_top' | 'front_back' | 'left_right' =
      e0 && e1 && e2 && e3 ? 'bottom_top' : e1 || e3 ? 'front_back' : 'left_right';
    return this.buildCombPanel(role, w, h, t, tabsX, tabsY, kerf, ox, oy, isTopFlat);
  }

  /**
   * Generates all 5 or 6 interlocking comb-finger box panels in local or laid-out coordinates.
   */
  static buildBoxPanels(
    width: number,
    depth: number,
    height: number,
    thickness: number,
    tabWidth: number,
    kerf: number,
    isClosed: boolean,
    options: BoxGenerationOptions = {}
  ): {
    panels: BuiltBoxPanel[];
    outerW: number;
    outerD: number;
    outerH: number;
    thickness: number;
    effectiveKerf: number;
    joineryTolerance: BoxJoineryToleranceMetrics;
    tabsW: number;
    tabsD: number;
    tabsH: number;
    gap: number;
    pegLockPlan: SideWallPegLockPlan;
    hingePlan: BoxHingePlan;
  } {
    const dimMode = this.parseDimensionMode(options.dimensionMode);
    const fingerMode = this.parseCombFingerMode(options.fingerMode);

    const rawW = Math.max(20, Number(width) || 150);
    const rawD = Math.max(20, Number(depth) || 100);
    const rawH = Math.max(20, Number(height) || 80);
    const rawT = Math.max(1, Number(thickness) || 3);

    const outerW = dimMode === 'inner' ? rawW + rawT * 2 : rawW;
    const outerD = dimMode === 'inner' ? rawD + rawT * 2 : rawD;
    const outerH = dimMode === 'inner' ? rawH + (isClosed ? rawT * 2 : rawT) : rawH;
    const minDim = Math.min(outerW, outerD, outerH);
    const t = Math.max(1, Math.min(minDim * 0.2, rawT));

    const joineryTolerance = this.resolveJoineryTolerance(kerf, t, options);
    const effectiveKerf = joineryTolerance.effectiveKerfOffsetMm;
    const jointDepth = joineryTolerance.jointDepthMm;

    const hingePlan = buildBoxHingePlan(
      outerW,
      outerD,
      outerH,
      t,
      effectiveKerf,
      isClosed,
      options
    );
    const wallH = hingePlan.enabled ? hingePlan.wallHeightMm : outerH;
    const topWallsFlat = !isClosed || hingePlan.enabled;

    const innerW = Math.max(10, outerW - 2 * t);
    const innerD = Math.max(10, outerD - 2 * t);
    const innerH = Math.max(10, wallH - 2 * t);

    const tabsW = this.computeAutoCombFingerCount(innerW, t, fingerMode, tabWidth);
    const tabsD = this.computeAutoCombFingerCount(innerD, t, fingerMode, tabWidth);
    const tabsH = this.computeAutoCombFingerCount(innerH, t, fingerMode, tabWidth);

    const pegLockPlan = buildSideWallPegLockPlan(
      outerW,
      outerD,
      wallH,
      t,
      tabsH,
      effectiveKerf,
      options
    );
    const pegExtConfig = pegLockPlan.enabled
      ? {
          rightIndices: new Set(pegLockPlan.lockedTabIndices),
          leftIndices: new Set(pegLockPlan.lockedLeftEdgeIndices),
          extraDepthMm: pegLockPlan.extraExtensionMm,
        }
      : undefined;

    const gap = Math.max(8, t * 2 + 6);
    const panels: BuiltBoxPanel[] = [];

    // Column 1: BOTTOM & optional TOP (W x D)
    panels.push({
      label: 'BOTTOM',
      w: outerW,
      h: outerD,
      ox: gap,
      oy: gap,
      tabsX: tabsW,
      tabsY: tabsD,
      pts: this.buildCombPanel('bottom_top', outerW, outerD, t, tabsW, tabsD, effectiveKerf, gap, gap, false, jointDepth).points,
    });

    if (isClosed) {
      const topPts = hingePlan.enabled
        ? buildHingedLidOutline(outerW, outerD, t, hingePlan.lidThumbNotchEnabled, gap, outerD + gap * 2)
        : this.buildCombPanel('bottom_top', outerW, outerD, t, tabsW, tabsD, effectiveKerf, gap, outerD + gap * 2, false, jointDepth).points;
      panels.push({
        label: 'TOP',
        w: outerW,
        h: outerD,
        ox: gap,
        oy: outerD + gap * 2,
        tabsX: hingePlan.enabled ? 0 : tabsW,
        tabsY: hingePlan.enabled ? 0 : tabsD,
        pts: topPts,
      });
    }

    // Column 2: FRONT & BACK (W x wallH)
    const col2X = outerW + gap * 2;
    panels.push({
      label: 'FRONT',
      w: outerW,
      h: wallH,
      ox: col2X,
      oy: gap,
      tabsX: tabsW,
      tabsY: tabsH,
      pts: this.buildCombPanel('front_back', outerW, wallH, t, tabsW, tabsH, effectiveKerf, col2X, gap, topWallsFlat, jointDepth).points,
    });

    panels.push({
      label: 'BACK',
      w: outerW,
      h: wallH,
      ox: col2X,
      oy: wallH + gap * 2,
      tabsX: tabsW,
      tabsY: tabsH,
      pts: this.buildCombPanel('front_back', outerW, wallH, t, tabsW, tabsH, effectiveKerf, col2X, wallH + gap * 2, topWallsFlat, jointDepth).points,
    });

    // Column 3: LEFT & RIGHT (D x wallH) — offset right by extraExtensionMm when peg locks extend vertical tenons
    const col3X = outerW * 2 + gap * 3 + (pegLockPlan.enabled ? pegLockPlan.extraExtensionMm : 0);
    panels.push({
      label: 'LEFT',
      w: outerD,
      h: wallH,
      ox: col3X,
      oy: gap,
      tabsX: tabsD,
      tabsY: tabsH,
      pts: this.buildCombPanel('left_right', outerD, wallH, t, tabsD, tabsH, effectiveKerf, col3X, gap, topWallsFlat, jointDepth, pegExtConfig).points,
    });

    panels.push({
      label: 'RIGHT',
      w: outerD,
      h: wallH,
      ox: col3X,
      oy: wallH + gap * 2,
      tabsX: tabsD,
      tabsY: tabsH,
      pts: this.buildCombPanel('left_right', outerD, wallH, t, tabsD, tabsH, effectiveKerf, col3X, wallH + gap * 2, topWallsFlat, jointDepth, pegExtConfig).points,
    });

    return {
      panels,
      outerW,
      outerD,
      outerH,
      thickness: t,
      effectiveKerf,
      joineryTolerance,
      tabsW,
      tabsD,
      tabsH,
      gap,
      pegLockPlan,
      hingePlan,
    };
  }

  static generateClosedBox(
    width: number,
    depth: number,
    height: number,
    thickness = 3,
    tabWidth = 15,
    kerf = 0.15
  ): { models: Record<string, any>; svg: string } {
    const built = this.buildBoxPanels(width, depth, height, thickness, tabWidth, kerf, true, { fingerMode: 'auto' });
    const models: Record<string, any> = {};
    for (const p of built.panels) {
      models[p.label.toLowerCase()] = {
        models: { outline: createConnectTheDotsModel(true, p.pts) },
        model: createConnectTheDotsModel(true, p.pts),
        points: p.pts,
      };
    }
    return {
      models,
      svg: this.generateBox(width, depth, height, thickness, tabWidth, kerf, true).svg,
    };
  }

  static generateOpenBox(
    width: number,
    depth: number,
    height: number,
    thickness: number,
    tabWidth: number,
    kerf = 0.15
  ): string {
    return this.generateBox(width, depth, height, thickness, tabWidth, kerf, false).svg;
  }

  static generateBox(
    width: number,
    depth: number,
    height: number,
    thickness: number,
    tabWidth: number,
    kerf: number,
    isClosed: boolean,
    options: BoxGenerationOptions = {}
  ): EngineOutput {
    const built = this.buildBoxPanels(width, depth, height, thickness, tabWidth, kerf, isClosed, options);
    const { panels: panelsData, outerW: w, outerD: d, outerH: h, gap, pegLockPlan, hingePlan } = built;

    const wallH = hingePlan.enabled ? hingePlan.wallHeightMm : h;
    const skipStandaloneTop = hingePlan.enabled && hingePlan.type === 'living_hinge' && Boolean(hingePlan.livingHingeWrapPart);
    const pegExtraW = pegLockPlan.enabled ? pegLockPlan.extraExtensionMm * 2 : 0;
    const totalW = w * 2 + d + gap * 4 + pegExtraW;
    const col1H = isClosed && !skipStandaloneTop ? d * 2 : d;
    const totalH = Math.max(col1H, wallH * 2) + gap * 3;

    let svgPaths = '';
    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [];
    let exactCutLengthMm = 0;
    let emittedPanels = 0;

    panelsData.forEach((p) => {
      if (skipStandaloneTop && p.label === 'TOP') return;
      emittedPanels++;
      const pathStr =
        p.pts
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(3)} ${pt[1].toFixed(3)}`)
          .join(' ') + ' Z';
      for (let i = 0; i < p.pts.length; i++) {
        const a = p.pts[i];
        const b = p.pts[(i + 1) % p.pts.length];
        exactCutLengthMm += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      const fontSize = Math.max(4.5, Math.min(12, Math.min(p.w, p.h) * 0.11));
      const subLabel =
        p.label === 'TOP' && hingePlan.enabled
          ? `${Math.round(p.w)}×${Math.round(p.h)}mm • HINGED LID`
          : `${Math.round(p.w)}×${Math.round(p.h)}mm • ${p.tabsX}×${p.tabsY}T`;
      svgPaths += `<path class="cut" d="${pathStr}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" data-panel-role="${p.label}" />\n`;
      const safeLabelAttr = String(p.label).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const safeSubLabel = String(subLabel).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      svgPaths += `<text class="score" x="${(p.ox + p.w / 2).toFixed(1)}" y="${(p.oy + p.h / 2).toFixed(1)}" fill="#3b82f6" font-size="${fontSize.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE" data-text-label="${safeLabelAttr}">${safeLabelAttr}</text>\n`;
      svgPaths += `<text class="score" x="${(p.ox + p.w / 2).toFixed(1)}" y="${(p.oy + p.h / 2 + fontSize * 1.15).toFixed(1)}" fill="#3b82f6" font-size="${(fontSize * 0.58).toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${safeSubLabel}</text>\n`;
      dxfPaths.push({ layer: 'CUT', points: p.pts, closed: true });
    });

    const details = buildFingerJointBoxDetails(
      panelsData,
      w,
      d,
      wallH,
      built.thickness,
      built.effectiveKerf,
      gap,
      isClosed && !skipStandaloneTop,
      { ...options, __pegLockPlan: pegLockPlan, __hingePlan: hingePlan, __maxRowWidthMm: totalW }
    );
    svgPaths += details.svgDetails;
    for (const dp of details.dxfDetails) {
      dxfPaths.push(dp);
    }
    exactCutLengthMm += details.extraCutLengthMm;
    const finalW = Math.max(totalW, details.extraWidthMm || 0);
    const finalH = totalH + details.extraHeightMm;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${finalW} ${finalH}" width="${finalW}mm" height="${finalH}mm">
      ${svgPaths}
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(finalW),
      heightMm: Math.round(finalH),
      partsCount: emittedPanels + details.extraPartsCount,
      cutPathLengthMm: Math.round(exactCutLengthMm),
    };
  }
}

// 3. AxisLab_PartUnfolder_EN (Automatic Comb-Finger Unfolding + Guillotine Bin Packing Nesting)
export class PartUnfolderEngine {
  static unfoldAndNest(
    width: number,
    depth: number,
    height: number,
    boardWidth: number,
    boardHeight: number,
    margin: number,
    thickness = 3,
    kerf = 0.15,
    fingerMode: CombFingerMode | string = 'auto',
    enableCombJoints = true,
    toleranceOptions: Pick<BoxGenerationOptions, 'fitTolerance' | 'jointClearance' | 'kerfCompensationPercent' | 'fingerDepthAllowance'> = {}
  ): EngineOutput {
    const w = Math.max(25, Number(width) || 120);
    const d = Math.max(25, Number(depth) || 90);
    const h = Math.max(25, Number(height) || 70);
    const t = Math.max(1, Math.min(Math.min(w, d, h) * 0.2, Number(thickness) || 3));
    const k = Math.max(0, Math.min(0.6, Number(kerf) || 0.15));
    const bw = Math.max(w + d + 20, Number(boardWidth) || 500);
    const bh = Math.max(d + h + 20, Number(boardHeight) || 350);
    const m = Math.max(2, Math.min(25, Number(margin) || 4));

    const built = BoxMakerEngine.buildBoxPanels(w, d, h, t, 14, k, true, {
      fingerMode,
      ...toleranceOptions,
    });
    // Normalize each comb-jointed panel to local origin (0, 0) for bin packing
    const rawParts = built.panels
      .map((p) => {
        const localPts: [number, number][] = enableCombJoints
          ? p.pts.map(([x, y]) => [Number((x - p.ox).toFixed(3)), Number((y - p.oy).toFixed(3))])
          : [
              [0, 0],
              [p.w, 0],
              [p.w, p.h],
              [0, p.h],
            ];
        return {
          id: p.label,
          w: p.w,
          h: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
          localPts,
        };
      })
      .sort((a, b) => b.w * b.h - a.w * a.h);

    const freeRects = [{ x: m, y: m, w: Math.max(10, bw - m * 2), h: Math.max(10, bh - m * 2) }];
    let svgContent = `<rect x="0" y="0" width="${bw}" height="${bh}" fill="none" stroke="#22c55e" stroke-width="0.35" vector-effect="non-scaling-stroke" stroke-dasharray="5,3" data-layer="GUIDE" />\n`;
    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
      {
        layer: 'GUIDE',
        points: [
          [0, 0],
          [bw, 0],
          [bw, bh],
          [0, bh],
        ],
        closed: true,
      },
    ];

    let placedCount = 0;
    let overflowCursorX = m;
    let maxExtentY = bh;
    let totalCutLen = 0;

    const placePolygon = (
      part: (typeof rawParts)[number],
      px: number,
      py: number,
      rotated: boolean,
      isOverflow = false
    ) => {
      const pw = rotated ? part.h : part.w;
      const ph = rotated ? part.w : part.h;
      const worldPts: [number, number][] = part.localPts.map(([lx, ly]) =>
        rotated ? [Number((px + (part.h - ly)).toFixed(3)), Number((py + lx).toFixed(3))] : [Number((px + lx).toFixed(3)), Number((py + ly).toFixed(3))]
      );
      for (let idx = 0; idx < worldPts.length; idx++) {
        const a = worldPts[idx];
        const b = worldPts[(idx + 1) % worldPts.length];
        totalCutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      const pathD =
        worldPts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(3)} ${pt[1].toFixed(3)}`).join(' ') + ' Z';
      const fontSize = Math.max(4.5, Math.min(11, Math.min(pw, ph) * 0.13));
      const dashAttr = isOverflow ? ' stroke-dasharray="3,2"' : '';
      svgContent += `<g>
        <path d="${pathD}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke"${dashAttr} data-layer="CUT" />
        <text x="${(px + pw / 2).toFixed(1)}" y="${(py + ph / 2).toFixed(1)}" fill="#3b82f6" font-size="${fontSize.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE" data-text-label="${String(part.id).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}">${String(part.id).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')} (${Math.round(part.w)}×${Math.round(part.h)})</text>
      </g>\n`;
      dxfPaths.push({ layer: 'CUT', points: worldPts, closed: true });
    };

    rawParts.forEach((part) => {
      let wasPlaced = false;
      for (let i = 0; i < freeRects.length; i++) {
        const free = freeRects[i];
        const fitsNormal = part.w <= free.w && part.h <= free.h;
        const fitsRotated = part.h <= free.w && part.w <= free.h;

        if (fitsNormal || fitsRotated) {
          const rotated = !fitsNormal && fitsRotated;
          const pw = rotated ? part.h : part.w;
          const ph = rotated ? part.w : part.h;
          placePolygon(part, free.x, free.y, rotated, false);

          const splitRight = { x: free.x + pw + m, y: free.y, w: free.w - pw - m, h: ph };
          const splitBottom = { x: free.x, y: free.y + ph + m, w: free.w, h: free.h - ph - m };
          freeRects.splice(i, 1);
          if (splitRight.w > 0 && splitRight.h > 0) freeRects.push(splitRight);
          if (splitBottom.w > 0 && splitBottom.h > 0) freeRects.push(splitBottom);
          placedCount++;
          wasPlaced = true;
          break;
        }
      }

      if (!wasPlaced) {
        const py = bh + m * 2;
        const px = overflowCursorX;
        overflowCursorX += part.w + m;
        maxExtentY = Math.max(maxExtentY, py + part.h + m);
        placePolygon(part, px, py, false, true);
      }
    });

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 ${Math.max(bw, overflowCursorX) + 10} ${maxExtentY + 10}" width="${bw}mm" height="${maxExtentY}mm">${svgContent}</svg>`;
    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: bw,
      heightMm: maxExtentY,
      partsCount: placedCount,
      cutPathLengthMm: Math.round(totalCutLen),
    };
  }
}

// 4. AxisLab_2DPartsEngine (T-Slot & Cross Halving Joints)
export class Joinery2DEngine {
  static generateTSlotPart(
    partWidth: number,
    partHeight: number,
    thickness: number,
    boltDiameter: number,
    nutWidth: number,
    kerf: number
  ): EngineOutput {
    const w = Number(partWidth) || 120;
    const h = Number(partHeight) || 80;
    const t = Math.max(1, Math.min(10, Number(thickness) || 3));
    const k = Number(kerf) || 0.15;
    const bd = Math.max(1.5, (Number(boltDiameter) || 3) - k);
    const nw = Math.max(3, (Number(nutWidth) || 5.5) - k);
    const nt = Math.max(1.5, 2.4 - k);

    const cx = w / 2;
    const boltDepth = t * 3.2;
    const nutY = t * 1.4;

    // Outer boundary with bottom T-Slot cutout
    const tSlotPath = `
      M 0 0
      L ${cx - bd / 2} 0
      L ${cx - bd / 2} ${nutY}
      L ${cx - nw / 2} ${nutY}
      L ${cx - nw / 2} ${nutY + nt}
      L ${cx - bd / 2} ${nutY + nt}
      L ${cx - bd / 2} ${boltDepth}
      L ${cx + bd / 2} ${boltDepth}
      L ${cx + bd / 2} ${nutY + nt}
      L ${cx + nw / 2} ${nutY + nt}
      L ${cx + nw / 2} ${nutY}
      L ${cx + bd / 2} ${nutY}
      L ${cx + bd / 2} 0
      L ${w} 0
      L ${w} ${h}
      L 0 ${h}
      Z
    `;

    // Mating plate with bolt hole and tenons
    const mateY = h + 15;
    const mateH = h * 0.65;
    const slotW = t - k;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${w + 20} ${mateY + mateH + 20}" width="${w + 20}mm" height="${mateY + mateH + 20}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${tSlotPath}" stroke="#ef4444" data-layer="CUT" />
        <text x="${cx}" y="${h * 0.65}" fill="#3b82f6" font-size="7" font-family="monospace" text-anchor="middle" data-layer="SCORE">T-SLOT PLATE (t=${t}mm, kerf=${k}mm)</text>
        
        <rect x="0" y="${mateY}" width="${w}" height="${mateH}" stroke="#ef4444" data-layer="CUT" />
        <circle cx="${cx}" cy="${mateY + mateH / 2}" r="${bd / 2}" stroke="#ef4444" data-layer="CUT" />
        <rect x="${w * 0.2 - slotW / 2}" y="${mateY + mateH / 2 - t}" width="${w * 0.15}" height="${slotW}" stroke="#ef4444" data-layer="CUT" />
        <rect x="${w * 0.65 - slotW / 2}" y="${mateY + mateH / 2 - t}" width="${w * 0.15}" height="${slotW}" stroke="#ef4444" data-layer="CUT" />
        <text x="${cx}" y="${mateY + mateH - 8}" fill="#3b82f6" font-size="6.5" font-family="monospace" text-anchor="middle" data-layer="SCORE">MATING MORTISE PLATE</text>
      </g>
    </svg>`;

    const tSlotPts: [number, number][] = [
      [0, 0],
      [cx - bd / 2, 0],
      [cx - bd / 2, nutY],
      [cx - nw / 2, nutY],
      [cx - nw / 2, nutY + nt],
      [cx - bd / 2, nutY + nt],
      [cx - bd / 2, boltDepth],
      [cx + bd / 2, boltDepth],
      [cx + bd / 2, nutY + nt],
      [cx + nw / 2, nutY + nt],
      [cx + nw / 2, nutY],
      [cx + bd / 2, nutY],
      [cx + bd / 2, 0],
      [w, 0],
      [w, h],
      [0, h],
    ];
    const boltHolePts: [number, number][] = Array.from({ length: 36 }, (_, idx) => {
      const a = (idx / 36) * Math.PI * 2;
      return [cx + (bd / 2) * Math.cos(a), mateY + mateH / 2 + (bd / 2) * Math.sin(a)] as [number, number];
    });
    const slot1X = w * 0.2 - slotW / 2;
    const slot2X = w * 0.65 - slotW / 2;
    const slotTopY = mateY + mateH / 2 - t;
    const slotLen = w * 0.15;

    return {
      svg,
      dxf: convertPathsToDXF([
        { layer: 'CUT', points: tSlotPts, closed: true },
        {
          layer: 'CUT',
          points: [
            [0, mateY],
            [w, mateY],
            [w, mateY + mateH],
            [0, mateY + mateH],
          ],
          closed: true,
        },
        { layer: 'CUT', points: boltHolePts, closed: true },
        {
          layer: 'CUT',
          points: [
            [slot1X, slotTopY],
            [slot1X + slotLen, slotTopY],
            [slot1X + slotLen, slotTopY + slotW],
            [slot1X, slotTopY + slotW],
          ],
          closed: true,
        },
        {
          layer: 'CUT',
          points: [
            [slot2X, slotTopY],
            [slot2X + slotLen, slotTopY],
            [slot2X + slotLen, slotTopY + slotW],
            [slot2X, slotTopY + slotW],
          ],
          closed: true,
        },
      ]),
      widthMm: w,
      heightMm: Math.round(mateY + mateH),
      partsCount: 2,
      cutPathLengthMm: Math.round((w + h) * 4 + Math.PI * bd + slotLen * 4),
    };
  }
}

// 5. AxisLab_TemplateEngine_Full & AxisLab_SmartStandEngine
export class ArchAndStandEngine {
  static getArchPath(shapeType: string, w: number, h: number): string {
    const midX = w / 2;
    switch (shapeType) {
      case 'archDome': {
        const r = w / 2;
        return `M 0 ${h} L 0 ${r} A ${r} ${r} 0 0 1 ${w} ${r} L ${w} ${h} Z`;
      }
      case 'archMosque': {
        const cY = h * 0.4;
        return `M 0 ${h} L 0 ${cY} C 0 ${cY * 0.5}, ${midX * 0.5} ${h * 0.1}, ${midX} 0 C ${w - midX * 0.5} ${h * 0.1}, ${w} ${cY * 0.5}, ${w} ${cY} L ${w} ${h} Z`;
      }
      case 'archOgee': {
        const h1 = h * 0.55;
        return `M 0 ${h} L 0 ${h1} C 0 ${h * 0.2}, ${midX * 0.8} ${h * 0.28}, ${midX} 0 C ${w - midX * 0.8} ${h * 0.28}, ${w} ${h * 0.2}, ${w} ${h1} L ${w} ${h} Z`;
      }
      case 'archOnion':
        return `M 0 ${h} L 0 ${h * 0.42} C ${-w * 0.08} ${h * 0.2}, ${w * 0.2} ${h * 0.05}, ${midX} 0 C ${w * 0.8} ${h * 0.05}, ${w * 1.08} ${h * 0.2}, ${w} ${h * 0.42} L ${w} ${h} Z`;
      case 'archTrefoil': {
        const r1 = w * 0.22;
        const r2 = w * 0.26;
        return `M 0 ${h} L 0 ${h * 0.48} A ${r1} ${r1} 0 0 1 ${w * 0.25} ${h * 0.28} A ${r2} ${r2} 0 0 1 ${w * 0.75} ${h * 0.28} A ${r1} ${r1} 0 0 1 ${w} ${h * 0.48} L ${w} ${h} Z`;
      }
      case 'archStepped': {
        const s1y = h * 0.55,
          s1x = w * 0.12;
        const s2y = h * 0.25,
          s2x = w * 0.26;
        return `M 0 ${h} L 0 ${s1y} L ${s1x} ${s1y} L ${s1x} ${s2y} L ${s2x} ${s2y} L ${s2x} 0 L ${w - s2x} 0 L ${w - s2x} ${s2y} L ${w - s1x} ${s2y} L ${w - s1x} ${s1y} L ${w} ${s1y} L ${w} ${h} Z`;
      }
      case 'archNotched':
        return `M 0 ${h} L 0 ${h * 0.3} L ${w * 0.18} ${h * 0.3} L ${midX} 0 L ${w * 0.82} ${h * 0.3} L ${w} ${h * 0.3} L ${w} ${h} Z`;
      case 'archBulb':
        return `M 0 ${h} L 0 ${h * 0.58} L ${w * 0.1} ${h * 0.58} C ${-w * 0.08} ${h * 0.2}, ${w * 0.3} 0, ${midX} 0 C ${w * 0.7} 0, ${w * 1.08} ${h * 0.2}, ${w * 0.9} ${h * 0.58} L ${w} ${h * 0.58} L ${w} ${h} Z`;
      case 'archSpire':
        return `M 0 ${h} L 0 ${h * 0.68} C ${w * 0.1} ${h * 0.48}, ${w * 0.44} ${h * 0.2}, ${midX} 0 C ${w * 0.56} ${h * 0.2}, ${w * 0.9} ${h * 0.48}, ${w} ${h * 0.68} L ${w} ${h} Z`;
      case 'circle': {
        const rx = w / 2,
          ry = h / 2;
        return `M 0 ${ry} A ${rx} ${ry} 0 1 1 ${w} ${ry} A ${rx} ${ry} 0 1 1 0 ${ry} Z`;
      }
      default:
        return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;
    }
  }

  static generateTemplateArch(params: Record<string, any>): EngineOutput {
    const w = Number(params.width) || 180;
    const h = Number(params.height) || 240;
    const holeType = params.holeType || 'one';
    const holeR = (Number(params.holeDiameter) || 4) / 2;
    const margin = 8;
    const hasBaseSlot = params.hasBaseSlot === 'نعم' || params.hasBaseSlot === true;

    const pathD = this.getArchPath(params.shapeType || 'archMosque', w, h);
    let extras = '';
    if (holeType === 'one') extras += `<circle cx="${w / 2}" cy="${margin + holeR + 12}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
    if (holeType === 'two' || holeType === 'four') {
      extras += `<circle cx="${margin + holeR + 10}" cy="${h * 0.35}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
      extras += `<circle cx="${w - margin - holeR - 10}" cy="${h * 0.35}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
    }
    if (holeType === 'four') {
      extras += `<circle cx="${margin + holeR + 10}" cy="${h - margin - holeR}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
      extras += `<circle cx="${w - margin - holeR - 10}" cy="${h - margin - holeR}" r="${holeR}" stroke="#ef4444" data-layer="CUT" />`;
    }
    if (hasBaseSlot) {
      const sw = w * 0.35;
      extras += `<rect x="${(w - sw) / 2}" y="${h - 10}" width="${sw}" height="3" stroke="#ef4444" data-layer="CUT" />`;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${pathD}" stroke="#ef4444" data-layer="CUT" />
        ${extras}
      </g>
    </svg>`;

    const dxfArchPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
      { layer: 'CUT', points: ArchAndStandEngine.sampleSimplePath(pathD), closed: true },
    ];
    const mkCirclePts = (cx: number, cy: number, r: number): [number, number][] =>
      Array.from({ length: 36 }, (_, idx) => {
        const a = (idx / 36) * Math.PI * 2;
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
      });
    if (holeType === 'one') {
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(w / 2, margin + holeR + 12, holeR), closed: true });
    }
    if (holeType === 'two' || holeType === 'four') {
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(margin + holeR + 10, h * 0.35, holeR), closed: true });
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(w - margin - holeR - 10, h * 0.35, holeR), closed: true });
    }
    if (holeType === 'four') {
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(margin + holeR + 10, h - margin - holeR, holeR), closed: true });
      dxfArchPaths.push({ layer: 'CUT', points: mkCirclePts(w - margin - holeR - 10, h - margin - holeR, holeR), closed: true });
    }
    if (hasBaseSlot) {
      const sw = w * 0.35;
      const sx = (w - sw) / 2;
      const sy = h - 10;
      dxfArchPaths.push({
        layer: 'CUT',
        points: [
          [sx, sy],
          [sx + sw, sy],
          [sx + sw, sy + 3],
          [sx, sy + 3],
        ],
        closed: true,
      });
    }
    return {
      svg,
      dxf: convertPathsToDXF(dxfArchPaths),
      widthMm: w,
      heightMm: h,
      partsCount: 1,
      cutPathLengthMm: Math.round((w + h) * 2.2),
    };
  }

  private static sampleSimplePath(dAttr: string): [number, number][] {
    const tokens = dAttr.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if (!tokens || tokens.length === 0) return [];
    const pts: [number, number][] = [];
    let i = 0;
    let cmd = '';
    let cx = 0;
    let cy = 0;
    let sx = 0;
    let sy = 0;
    const num = () => parseFloat(tokens[i++]);
    const push = (x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (pts.length > 0 && Math.hypot(x - pts[pts.length - 1][0], y - pts[pts.length - 1][1]) < 1e-4) return;
      pts.push([x, y]);
    };
    while (i < tokens.length) {
      if (/^[a-zA-Z]$/.test(tokens[i])) cmd = tokens[i++];
      if (cmd === 'M' || cmd === 'L') {
        const x = num();
        const y = num();
        if (cmd === 'M') {
          sx = x;
          sy = y;
        }
        cx = x;
        cy = y;
        push(x, y);
        if (cmd === 'M') cmd = 'L';
      } else if (cmd === 'C') {
        const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
        const steps = 20;
        for (let s = 1; s <= steps; s++) {
          const u = s / steps;
          const v = 1 - u;
          push(
            v * v * v * cx + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x,
            v * v * v * cy + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y
          );
        }
        cx = x;
        cy = y;
      } else if (cmd === 'A') {
        let rx = Math.abs(num()), ry = Math.abs(num());
        const rot = (num() * Math.PI) / 180;
        const largeArc = num() ? 1 : 0;
        const sweepFlag = num() ? 1 : 0;
        const x2 = num(), y2 = num();
        if (rx < 1e-6 || ry < 1e-6) {
          cx = x2;
          cy = y2;
          push(x2, y2);
        } else {
          const cosR = Math.cos(rot), sinR = Math.sin(rot);
          const dx2 = (cx - x2) / 2, dy2 = (cy - y2) / 2;
          const x1p = cosR * dx2 + sinR * dy2;
          const y1p = -sinR * dx2 + cosR * dy2;
          const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
          if (lambda > 1) {
            const sc = Math.sqrt(lambda);
            rx *= sc;
            ry *= sc;
          }
          const rx2 = rx * rx, ry2 = ry * ry;
          const x1p2 = x1p * x1p, y1p2 = y1p * y1p;
          const sign = largeArc === sweepFlag ? -1 : 1;
          const sq = Math.max(0, (rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2) / (rx2 * y1p2 + ry2 * x1p2));
          const coef = sign * Math.sqrt(sq);
          const cxp = coef * ((rx * y1p) / ry);
          const cyp = coef * (-(ry * x1p) / rx);
          const acx = cosR * cxp - sinR * cyp + (cx + x2) / 2;
          const acy = sinR * cxp + cosR * cyp + (cy + y2) / 2;
          const ux = (x1p - cxp) / rx, uy = (y1p - cyp) / ry;
          const vx = (-x1p - cxp) / rx, vy = (-y1p - cyp) / ry;
          const theta1 = Math.atan2(uy, ux);
          let dTheta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
          if (!sweepFlag && dTheta > 0) dTheta -= Math.PI * 2;
          if (sweepFlag && dTheta < 0) dTheta += Math.PI * 2;
          const steps = Math.max(12, Math.ceil((Math.abs(dTheta) * Math.max(rx, ry)) / 1.5));
          for (let s = 1; s <= steps; s++) {
            const th = theta1 + (dTheta * s) / steps;
            const px = rx * Math.cos(th), py = ry * Math.sin(th);
            push(cosR * px - sinR * py + acx, sinR * px + cosR * py + acy);
          }
          cx = x2;
          cy = y2;
        }
      } else if (cmd === 'Z' || cmd === 'z') {
        cx = sx;
        cy = sy;
      } else {
        i++;
      }
    }
    return pts;
  }

  static generateSmartStand(params: Record<string, any>): EngineOutput {
    const w = Number(params.standWidth) || 160;
    const h = Number(params.standHeight) || 210;
    const baseDepth = Number(params.baseDepth) || 65;
    const t = Math.max(1, Math.min(10, Number(params.thickness) || 3));
    const tabsCount = Math.max(1, Math.round(Number(params.tabsCount) || 2));
    const reqTabW = Number(params.tabWidth) || 30;
    const kerf = 0.15;

    // Auto-Shrink mathematical logic
    const maxAllowedTotal = w * 0.8;
    const actualTabW = reqTabW * tabsCount > maxAllowedTotal ? maxAllowedTotal / tabsCount : reqTabW;
    const gapW = (w - actualTabW * tabsCount) / (tabsCount + 1);

    const tabs: { x: number; w: number }[] = [];
    let curX = gapW;
    for (let i = 0; i < tabsCount; i++) {
      tabs.push({ x: curX, w: actualTabW });
      curX += actualTabW + gapW;
    }

    // Build bottom line with protruding male tabs
    let bottomTabsPath = `M 0 ${h}`;
    tabs.forEach((tab) => {
      bottomTabsPath += ` L ${tab.x.toFixed(2)} ${h} L ${tab.x.toFixed(2)} ${(h + t).toFixed(2)} L ${(tab.x + tab.w).toFixed(2)} ${(h + t).toFixed(2)} L ${(tab.x + tab.w).toFixed(2)} ${h}`;
    });
    bottomTabsPath += ` L ${w} ${h}`;

    const rawArch = this.getArchPath(params.shapeType || 'archMosque', w, h);
    // Replace bottom closure with tabbed edge
    const archWithoutBottom = rawArch.replace(new RegExp(`L ${w} ${h} Z$`), '');
    const fullTopPath = `${archWithoutBottom} L ${w} ${h} ${tabs
      .slice()
      .reverse()
      .map((tab) => `L ${(tab.x + tab.w).toFixed(2)} ${h} L ${(tab.x + tab.w).toFixed(2)} ${(h + t).toFixed(2)} L ${tab.x.toFixed(2)} ${(h + t).toFixed(2)} L ${tab.x.toFixed(2)} ${h}`)
      .join(' ')} L 0 ${h} Z`;

    const baseW = w + 30;
    const baseX = -15;
    const baseY = h + t + 16;
    const slotY = baseY + (baseDepth - (t - kerf)) / 2;

    let slotsSvg = '';
    tabs.forEach((tab) => {
      slotsSvg += `<rect x="${tab.x.toFixed(2)}" y="${slotY.toFixed(2)}" width="${(tab.w - kerf).toFixed(2)}" height="${(t - kerf).toFixed(2)}" stroke="#ef4444" data-layer="CUT" />\n`;
    });

    const totalH = baseY + baseDepth + 15;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -10 ${baseW + 20} ${totalH + 10}" width="${baseW + 20}mm" height="${totalH + 10}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${fullTopPath}" stroke="#ef4444" data-layer="CUT" />
        <rect x="${baseX}" y="${baseY}" width="${baseW}" height="${baseDepth}" rx="6" ry="6" stroke="#ef4444" data-layer="CUT" />
        ${slotsSvg}
        <text x="${w / 2}" y="${baseY + baseDepth - 6}" fill="#3b82f6" font-size="6" font-family="monospace" text-anchor="middle" data-layer="SCORE">SMART BASE (${tabsCount}x ${actualTabW.toFixed(1)}mm | Kerf -${kerf}mm)</text>
      </g>
    </svg>`;

    const rr = Math.min(6, baseW / 2, baseDepth / 2);
    const roundedBasePts: [number, number][] = [];
    const corners: [number, number, number][] = [
      [baseX + baseW - rr, baseY + rr, -Math.PI / 2],
      [baseX + baseW - rr, baseY + baseDepth - rr, 0],
      [baseX + rr, baseY + baseDepth - rr, Math.PI / 2],
      [baseX + rr, baseY + rr, Math.PI],
    ];
    for (const [ccx, ccy, startA] of corners) {
      for (let s = 0; s <= 6; s++) {
        const a = startA + (s / 6) * (Math.PI / 2);
        roundedBasePts.push([ccx + rr * Math.cos(a), ccy + rr * Math.sin(a)]);
      }
    }
    const standDxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
      { layer: 'CUT', points: ArchAndStandEngine.sampleSimplePath(fullTopPath), closed: true },
      { layer: 'CUT', points: roundedBasePts, closed: true },
    ];
    tabs.forEach((tab) => {
      const sw = tab.w - kerf;
      const sh = t - kerf;
      standDxfPaths.push({
        layer: 'CUT',
        points: [
          [tab.x, slotY],
          [tab.x + sw, slotY],
          [tab.x + sw, slotY + sh],
          [tab.x, slotY + sh],
        ],
        closed: true,
      });
    });

    return {
      svg,
      dxf: convertPathsToDXF(standDxfPaths),
      widthMm: baseW,
      heightMm: Math.round(totalH),
      partsCount: 2,
      cutPathLengthMm: Math.round((w + h) * 2 + (baseW + baseDepth) * 2),
    };
  }
}

// 6. AxisLab_Layered3DEngine (Multi-Layer 3D Mandala + Alignment Dowel Pins)
export class Layered3DEngine {
  static generateMandala3D(params: Record<string, any>): EngineOutput {
    const layersCount = Math.max(2, Math.min(10, Number(params.layersCount) || 5));
    const baseRadius = Number(params.baseRadius) || 110;
    const petalsCount = Math.max(6, Number(params.petalsCount) || 12);
    const holeRadius = Number(params.holeRadius) || 10;
    const addPins = params.addPins === 'نعم' || params.addPins === true;

    const layerColors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ec4899'];
    const angleStep = (Math.PI * 2) / petalsCount;

    let svgLayers = '';
    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [];

    for (let i = 0; i < layersCount; i++) {
      const currentR = baseRadius * (1 - i * (0.55 / layersCount));
      const innerR = currentR * 0.48;
      const pts: [number, number][] = [];

      for (let p = 0; p < petalsCount; p++) {
        const a1 = p * angleStep;
        const aMid = a1 + angleStep / 2;
        const tipR = currentR * (1.08 - i * 0.03);
        pts.push([innerR * Math.cos(a1), innerR * Math.sin(a1)]);
        pts.push([tipR * Math.cos(aMid), tipR * Math.sin(aMid)]);
      }

      const d = pts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';
      const color = layerColors[i % layerColors.length];

      svgLayers += `<g data-layer="LAYER_${i + 1}">
        <path d="${d}" fill="none" stroke="${color}" stroke-width="0.35" vector-effect="non-scaling-stroke" />
      </g>\n`;

      dxfPaths.push({ layer: `LAYER_${i + 1}`, points: pts, closed: true });
    }

    const mkMandalaCircle = (cx: number, cy: number, r: number): [number, number][] =>
      Array.from({ length: 36 }, (_, idx) => {
        const a = (idx / 36) * Math.PI * 2;
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
      });
    if (holeRadius > 0) {
      svgLayers += `<circle cx="0" cy="0" r="${holeRadius}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
      dxfPaths.push({ layer: 'CUT', points: mkMandalaCircle(0, 0, holeRadius), closed: true });
    }

    if (addPins) {
      const pinOffset = baseRadius * 0.35;
      svgLayers += `<circle cx="${-pinOffset.toFixed(1)}" cy="0" r="1.5" fill="none" stroke="#22c55e" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ALIGNMENT_PIN" />\n`;
      svgLayers += `<circle cx="${pinOffset.toFixed(1)}" cy="0" r="1.5" fill="none" stroke="#22c55e" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ALIGNMENT_PIN" />\n`;
      dxfPaths.push({ layer: 'ALIGNMENT_PIN', points: mkMandalaCircle(-pinOffset, 0, 1.5), closed: true });
      dxfPaths.push({ layer: 'ALIGNMENT_PIN', points: mkMandalaCircle(pinOffset, 0, 1.5), closed: true });
    }

    const boxSize = Math.ceil((baseRadius + 25) * 2);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-baseRadius - 25} ${-baseRadius - 25} ${boxSize} ${boxSize}" width="${boxSize}mm" height="${boxSize}mm">
      ${svgLayers}
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: boxSize,
      heightMm: boxSize,
      partsCount: layersCount,
      cutPathLengthMm: Math.round(layersCount * 2 * Math.PI * baseRadius * 1.3),
    };
  }
}

