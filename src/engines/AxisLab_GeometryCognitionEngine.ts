/**
 * ============================================================================
 * AxisLab_GeometryCognitionEngine.ts
 * Mathematical Shape Cognition, 3D Box Topology Reconstruction &
 * Parametric Intersection Calculus Engine for Industrial Laser CAD/CAM
 * ============================================================================
 * Provides:
 * 1. Algebraic & Differential Geometric Invariants:
 *    - Signed Shoelace Area (A), Perimeter (P), Isoperimetric Quotient Q = 4πA/P²
 *    - Monotone Chain Convex Hull (A_hull), Solidity σ = A / A_hull
 *    - First & Second Area Moments (Centroid, I_xx, I_yy, I_xy), Principal Axis θ_p
 *    - Euler Characteristic (χ = 1 - g) & Topological Hole Genus Detection
 *    - Vertex Curvature Spectrum (90° Orthogonal, Acute, Reflex/Concave)
 * 2. Box Topology & Finger-Joint / Cross-Slot Recognition:
 *    - Square-wave castellated edge modulation detector (Male Tabs vs Female Slots)
 *    - Automatic extraction of material thickness (t), tab pitch (p), and slot depth
 *    - 3D Box Panel Mating Matrix (verifies Base/Front/Back/Left/Right/Lid/Divider closure)
 * 3. Parametric Intersection & Spatial Conflict Calculus:
 *    - Exact 2D Cross-Product Segment-Segment Intersection Solver
 *    - Classifies Proper Crossings, Collinear Common-Line Kerf, Self-Intersections,
 *      Topological Hole Containment, and Thermal Kerf Proximity Bridges
 *    - Separating Axis Theorem (SAT) Minimum Translation Vector (MTV) Auto-Resolver
 * ============================================================================
 */

import { Point2D } from './NestingWorker';
import {
  decomposeItemIntoIndividualParts,
  getCanvasPixelsPerMm,
  NestableItem,
} from './AxisLab_NestingEngine';
import { extractExactPolygonAndSignature } from './AxisLab_EvolutionaryNesting';

export type GeometricArchetypeId =
  | 'BOX_FINGER_JOINT_PANEL'
  | 'BOX_DIVIDER_CROSS_SLOT'
  | 'BOX_LIVING_HINGE_PANEL'
  | 'DUAL_STICK_TOPPER'
  | 'SINGLE_STICK_TOPPER'
  | 'CUPCAKE_MINI_PICK'
  | 'HOLLOW_FRAME_ORNAMENT'
  | 'ORTHOGONAL_RECTILINEAR'
  | 'REGULAR_CONVEX_POLYGON'
  | 'CIRCULAR_RING_HOOP'
  | 'STAR_SYMMETRIC_ROSETTE'
  | 'ORGANIC_CONCAVE_CONTOUR';

export type BoxEdgePolarity = 'MALE_TAB' | 'FEMALE_SLOT' | 'FLAT_SMOOTH' | 'CROSS_DIVIDER_SLOT';

export interface BoxEdgeSignature {
  direction: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';
  nominalLengthMm: number;
  polarity: BoxEdgePolarity;
  tabCount: number;
  slotCount: number;
  detectedThicknessMm: number;
  averageTabPitchMm: number;
  dutyCyclePercent: number;
}

export interface ShapeAlgebraicInvariants {
  itemId: string;
  itemName: string;
  archetype: GeometricArchetypeId;
  archetypeLabelAr: string;
  mathematicalFormulaSummary: string;
  vertexCount: number;
  areaMm2: number;
  perimeterMm: number;
  convexHullAreaMm2: number;
  /** Polsby-Popper Isoperimetric Quotient: Q = 4 * pi * A / P^2 in (0, 1] */
  isoperimetricQuotient: number;
  /** Solidity / Convexity Ratio: sigma = A / A_hull in (0, 1] */
  solidityRatio: number;
  /** Second Moments of Area & Principal Orientation */
  centroidWorldPx: Point2D;
  centroidMm: Point2D;
  principalAngleDeg: number;
  inertiaIxx: number;
  inertiaIyy: number;
  inertiaIxy: number;
  eccentricity: number;
  /** Curvature & Angle Distribution */
  orthogonalAngleCount: number;
  acuteAngleCount: number;
  reflexConcaveVertexCount: number;
  orthogonalRatioPercent: number;
  symmetryOrderEstimate: number;
  /** Topological Genus (Inner Holes / Cutouts) */
  innerHoleCount: number;
  eulerCharacteristic: number;
  /** Box Panel Specifics (if recognized as a box component) */
  isBoxComponent: boolean;
  boxRoleLabelAr: string;
  detectedMaterialThicknessMm: number;
  boxEdges: BoxEdgeSignature[];
  /** World-space polygon in canvas pixels & millimeters */
  worldPolygonPx: Point2D[];
  convexHullPx: Point2D[];
  worldPolygonMm: Point2D[];
}

export type IntersectionClassification =
  | 'PROPER_CROSSING'
  | 'SHARED_COLLINEAR_KERF'
  | 'SELF_INTERSECTION_LOOP'
  | 'CONTAINMENT_NESTED_IN_HOLE'
  | 'CONTAINMENT_OVERLAP_SOLID'
  | 'KERF_THERMAL_PROXIMITY';

export interface GeometricIntersectionEvent {
  id: string;
  classification: IntersectionClassification;
  classificationLabelAr: string;
  severity: 'CRITICAL' | 'WARNING' | 'OPTIMAL_SHARED';
  itemAId: string;
  itemAName: string;
  itemBId: string;
  itemBName: string;
  /** Exact intersection or closest-approach point in Canvas Pixels */
  pointPx: Point2D;
  /** Exact intersection or closest-approach point in Millimeters relative to sheet center */
  pointMm: Point2D;
  /** Crossing angle between vectors in degrees [0..90] */
  crossingAngleDeg: number;
  /** Overlapping polygon area in mm² (for solid overlaps) */
  overlapAreaMm2: number;
  /** Shared collinear edge length in mm (for common-line kerf cuts) */
  sharedCollinearLengthMm: number;
  /** Euclidean clearance distance in mm (0 if intersecting) */
  clearanceMm: number;
  /** Minimum Translation Vector (MTV) in mm to resolve collision */
  mtvVectorMm: Point2D;
  /** SVG path snippet in Canvas Pixels highlighting the intersecting segments */
  highlightSegmentPathDPx: string;
  /** Overlap region polygon in Canvas Pixels */
  overlapPolygonPx: Point2D[];
}

export interface BoxMatingPairDiagnostic {
  panelAId: string;
  panelAName: string;
  edgeADirection: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';
  panelBId: string;
  panelBName: string;
  edgeBDirection: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';
  spanLengthMm: number;
  lengthDeltaMm: number;
  thicknessMm: number;
  tabMatchScorePercent: number;
  isComplementaryPolarity: boolean;
  statusLabelAr: string;
  connectorLinePx: { from: Point2D; to: Point2D };
}

export interface BoxTopologyStudyReport {
  detectedBoxPanelsCount: number;
  detectedDividersCount: number;
  consensusThicknessMm: number;
  consensusFingerPitchMm: number;
  estimated3DBoxDimensionsMm: { widthMm: number; depthMm: number; heightMm: number } | null;
  estimatedVolumeCm3: number;
  closureCompletenessPercent: number;
  topologySummaryAr: string;
  matingPairs: BoxMatingPairDiagnostic[];
}

export interface SheetVoidPocket {
  id: string;
  hostItemId: string;
  hostItemName: string;
  labelAr: string;
  widthMm: number;
  heightMm: number;
  areaCm2: number;
  centerPx: Point2D;
  widthPx: number;
  heightPx: number;
  recommendedCandidateId: string | null;
  recommendedCandidateName: string | null;
  recommendedAngleDeg: number | null;
}

export interface ReusableOffcutRect {
  labelAr: string;
  widthMm: number;
  heightMm: number;
  areaCm2: number;
  xPx: number;
  yPx: number;
  widthPx: number;
  heightPx: number;
}

export interface InterlockOpportunity {
  id: string;
  itemAId: string;
  itemAName: string;
  itemBId: string;
  itemBName: string;
  suggestedRotationDeg: number;
  estimatedGainPercent: number;
  descriptionAr: string;
}

export interface ProductionCognitionSummary {
  totalCutLengthMm: number;
  estimatedTravelDistanceMm: number;
  laserDutyEfficiencyPercent: number;
  estimatedJobSeconds: number;
  sheetUtilizationPercent: number;
  totalConcaveWasteCm2: number;
  recommendedCutOrderIds: string[];
  recommendedCutOrderLabelsAr: string[];
  insideFirstReadyCount: number;
}

export interface WorkspaceGeometricCognitionReport {
  timestampMs: number;
  totalAnalyzedParts: number;
  shapes: ShapeAlgebraicInvariants[];
  intersections: GeometricIntersectionEvent[];
  boxTopology: BoxTopologyStudyReport;
  criticalCrossingsCount: number;
  selfIntersectionsCount: number;
  sharedCollinearKerfLengthMm: number;
  thermalProximityCount: number;
  totalOverlapAreaMm2: number;
  overallGeometricHealthPercent: number;
  voidPockets: SheetVoidPocket[];
  reusableOffcut: ReusableOffcutRect | null;
  interlockOpportunities: InterlockOpportunity[];
  productionForecast: ProductionCognitionSummary;
  smartInsightsAr: string[];
}

/**
 * Computes the 2D cross product (OA x OB) of vectors OA and OB.
 */
function cross2D(o: Point2D, a: Point2D, b: Point2D): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/**
 * Andrew's Monotone Chain Convex Hull algorithm in O(N log N).
 */
export function computeConvexHull2D(points: Point2D[]): Point2D[] {
  if (points.length <= 3) return points.slice();
  const sorted = points
    .slice()
    .sort((a, b) => (Math.abs(a.x - b.x) > 1e-6 ? a.x - b.x : a.y - b.y));

  const lower: Point2D[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross2D(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point2D[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross2D(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/**
 * Computes signed area, perimeter, centroid, and second moments of area (I_xx, I_yy, I_xy)
 * using Green's theorem / Shoelace integration over the closed polygon boundary.
 */
export function computePolygonIntegralMoments(poly: Point2D[]): {
  area: number;
  signedArea: number;
  perimeter: number;
  centroid: Point2D;
  Ixx: number;
  Iyy: number;
  Ixy: number;
  principalAngleDeg: number;
  eccentricity: number;
} {
  const n = poly.length;
  if (n < 3) {
    return {
      area: 0,
      signedArea: 0,
      perimeter: 0,
      centroid: { x: 0, y: 0 },
      Ixx: 0,
      Iyy: 0,
      Ixy: 0,
      principalAngleDeg: 0,
      eccentricity: 0,
    };
  }

  let twiceSignedArea = 0;
  let perimeter = 0;
  let cxAcc = 0;
  let cyAcc = 0;

  for (let i = 0; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    const cross = p0.x * p1.y - p1.x * p0.y;
    twiceSignedArea += cross;
    cxAcc += (p0.x + p1.x) * cross;
    cyAcc += (p0.y + p1.y) * cross;
    perimeter += Math.hypot(p1.x - p0.x, p1.y - p0.y);
  }

  const signedArea = twiceSignedArea * 0.5;
  const area = Math.abs(signedArea);
  const centroid =
    Math.abs(twiceSignedArea) > 1e-6
      ? {
          x: cxAcc / (3 * twiceSignedArea),
          y: cyAcc / (3 * twiceSignedArea),
        }
      : {
          x: poly.reduce((s, p) => s + p.x, 0) / n,
          y: poly.reduce((s, p) => s + p.y, 0) / n,
        };

  // Shift to centroid to compute central second moments of area I_xx, I_yy, I_xy
  let ixxAcc = 0;
  let iyyAcc = 0;
  let ixyAcc = 0;
  for (let i = 0; i < n; i++) {
    const x0 = poly[i].x - centroid.x;
    const y0 = poly[i].y - centroid.y;
    const x1 = poly[(i + 1) % n].x - centroid.x;
    const y1 = poly[(i + 1) % n].y - centroid.y;
    const cross = x0 * y1 - x1 * y0;
    ixxAcc += (y0 * y0 + y0 * y1 + y1 * y1) * cross;
    iyyAcc += (x0 * x0 + x0 * x1 + x1 * x1) * cross;
    ixyAcc += (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * cross;
  }

  const sign = signedArea >= 0 ? 1 : -1;
  const Ixx = Math.abs((sign * ixxAcc) / 12);
  const Iyy = Math.abs((sign * iyyAcc) / 12);
  const Ixy = (sign * ixyAcc) / 24;

  const principalAngleRad = 0.5 * Math.atan2(2 * Ixy, Iyy - Ixx);
  const principalAngleDeg = Number(((principalAngleRad * 180) / Math.PI).toFixed(1));

  const avgI = 0.5 * (Ixx + Iyy);
  const diffI = Math.hypot(0.5 * (Iyy - Ixx), Ixy);
  const lambdaMax = Math.max(1e-6, avgI + diffI);
  const lambdaMin = Math.max(0, avgI - diffI);
  const eccentricity = Number(Math.sqrt(Math.max(0, 1 - lambdaMin / lambdaMax)).toFixed(3));

  return {
    area,
    signedArea,
    perimeter,
    centroid,
    Ixx,
    Iyy,
    Ixy,
    principalAngleDeg,
    eccentricity,
  };
}

/**
 * Counts inner closed subpaths / holes inside an SVG string to determine topological genus g
 * and Euler characteristic chi = 1 - g.
 */
function countInnerTopologicalHolesFromSvg(svg: string): number {
  if (!svg) return 0;
  const pathCount = (svg.match(/<(path|circle|ellipse|rect|polygon)\b/gi) || []).length;
  const zClosures = (svg.match(/[Zz]/g) || []).length;
  const rawContours = Math.max(pathCount, zClosures);
  return Math.max(0, rawContours - 1);
}

/**
 * Analyzes orthogonal boundary steps along North, South, East, and West sides of a polygon
 * to mathematically recognize Finger-Joint (Castellated) box edges and Cross-Lap Divider slots.
 */
function analyzeBoxEdgesAndCastellation(
  polyMm: Point2D[],
  bboxWidthMm: number,
  bboxHeightMm: number
): {
  edges: BoxEdgeSignature[];
  detectedThicknessMm: number;
  hasCrossDividerSlot: boolean;
  totalFingerTabs: number;
} {
  const n = polyMm.length;
  if (n < 4) {
    return {
      edges: [],
      detectedThicknessMm: 0,
      hasCrossDividerSlot: false,
      totalFingerTabs: 0,
    };
  }

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of polyMm) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const spanW = Math.max(1, maxX - minX || bboxWidthMm);
  const spanH = Math.max(1, maxY - minY || bboxHeightMm);

  // Collect orthogonal step lengths to identify material thickness t (typically 1.5mm .. 12mm)
  // and finger tab widths (typically 8mm .. 45mm)
  const thicknessCandidates: number[] = [];
  let hasDeepDividerSlot = false;

  const sideSegments: Record<
    'NORTH' | 'SOUTH' | 'EAST' | 'WEST',
    Array<{ len: number; offsetFromOuter: number; isParallel: boolean }>
  > = {
    NORTH: [],
    SOUTH: [],
    EAST: [],
    WEST: [],
  };

  const bandDepthMm = Math.min(14, Math.min(spanW, spanH) * 0.22);

  for (let i = 0; i < n; i++) {
    const a = polyMm[i];
    const b = polyMm[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.4) continue;

    const isHoriz = Math.abs(dy) <= Math.abs(dx) * 0.18;
    const isVert = Math.abs(dx) <= Math.abs(dy) * 0.18;
    const midX = 0.5 * (a.x + b.x);
    const midY = 0.5 * (a.y + b.y);

    // Check for deep narrow U-slot typical of box cross-dividers (depth between 25% and 65% of height/width)
    if (
      (isVert && segLen >= spanH * 0.25 && segLen <= spanH * 0.72 && midX > minX + spanW * 0.15 && midX < maxX - spanW * 0.15) ||
      (isHoriz && segLen >= spanW * 0.25 && segLen <= spanW * 0.72 && midY > minY + spanH * 0.15 && midY < maxY - spanH * 0.15)
    ) {
      hasDeepDividerSlot = true;
    }

    if ((isHoriz || isVert) && segLen >= 1.2 && segLen <= 10.5) {
      thicknessCandidates.push(Number(segLen.toFixed(2)));
    }

    // Assign segment to North, South, West, or East boundary band
    if (midY - minY <= bandDepthMm) {
      sideSegments.NORTH.push({
        len: segLen,
        offsetFromOuter: Math.abs(midY - minY),
        isParallel: isHoriz,
      });
    }
    if (maxY - midY <= bandDepthMm) {
      sideSegments.SOUTH.push({
        len: segLen,
        offsetFromOuter: Math.abs(maxY - midY),
        isParallel: isHoriz,
      });
    }
    if (midX - minX <= bandDepthMm) {
      sideSegments.WEST.push({
        len: segLen,
        offsetFromOuter: Math.abs(midX - minX),
        isParallel: isVert,
      });
    }
    if (maxX - midX <= bandDepthMm) {
      sideSegments.EAST.push({
        len: segLen,
        offsetFromOuter: Math.abs(maxX - midX),
        isParallel: isVert,
      });
    }
  }

  // Estimate modal material thickness from short orthogonal steps
  let detectedThicknessMm = 3.0;
  if (thicknessCandidates.length > 0) {
    const histogram = new Map<number, number>();
    for (const c of thicknessCandidates) {
      const bucket = Math.round(c * 2) / 2; // 0.5mm resolution
      histogram.set(bucket, (histogram.get(bucket) || 0) + 1);
    }
    let bestBucket = 3.0;
    let bestCount = 0;
    histogram.forEach((cnt, bucket) => {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestBucket = bucket;
      }
    });
    detectedThicknessMm = bestBucket;
  }

  const directions: Array<'NORTH' | 'SOUTH' | 'EAST' | 'WEST'> = ['NORTH', 'SOUTH', 'EAST', 'WEST'];
  const edges: BoxEdgeSignature[] = [];
  let totalFingerTabs = 0;

  for (const dir of directions) {
    const nominalLen = dir === 'NORTH' || dir === 'SOUTH' ? spanW : spanH;
    const segs = sideSegments[dir];
    const parallelSegs = segs.filter((s) => s.isParallel && s.len >= 3.0);

    const outerTabs = parallelSegs.filter((s) => s.offsetFromOuter <= 0.8);
    const innerSlots = parallelSegs.filter(
      (s) => s.offsetFromOuter > 0.8 && s.offsetFromOuter <= Math.max(12, detectedThicknessMm * 2.4)
    );

    if (outerTabs.length >= 2 && innerSlots.length >= 1) {
      const tabLenSum = outerTabs.reduce((s, x) => s + x.len, 0);
      const slotLenSum = innerSlots.reduce((s, x) => s + x.len, 0);
      const dutyCycle = Math.min(
        95,
        Math.max(10, Math.round((tabLenSum / Math.max(1, tabLenSum + slotLenSum)) * 100))
      );
      const totalCrenellations = outerTabs.length + innerSlots.length;
      const avgPitch = Number((nominalLen / Math.max(1, totalCrenellations)).toFixed(1));
      const polarity: BoxEdgePolarity =
        outerTabs.length >= innerSlots.length ? 'MALE_TAB' : 'FEMALE_SLOT';

      totalFingerTabs += outerTabs.length;
      edges.push({
        direction: dir,
        nominalLengthMm: Number(nominalLen.toFixed(1)),
        polarity,
        tabCount: outerTabs.length,
        slotCount: innerSlots.length,
        detectedThicknessMm,
        averageTabPitchMm: avgPitch,
        dutyCyclePercent: dutyCycle,
      });
    } else {
      edges.push({
        direction: dir,
        nominalLengthMm: Number(nominalLen.toFixed(1)),
        polarity: hasDeepDividerSlot && (dir === 'NORTH' || dir === 'SOUTH') ? 'CROSS_DIVIDER_SLOT' : 'FLAT_SMOOTH',
        tabCount: 0,
        slotCount: hasDeepDividerSlot && dir === 'NORTH' ? 1 : 0,
        detectedThicknessMm: 0,
        averageTabPitchMm: 0,
        dutyCyclePercent: 100,
      });
    }
  }

  return {
    edges,
    detectedThicknessMm,
    hasCrossDividerSlot: hasDeepDividerSlot,
    totalFingerTabs,
  };
}

const singleItemCognitionCache = new Map<string, ShapeAlgebraicInvariants>();
const MAX_SINGLE_ITEM_COGNITION_CACHE = 256;

function fastSvgSignature(svg: string | undefined): string {
  if (!svg) return '0:0';
  const len = svg.length;
  let h = 2166136261 >>> 0;
  const step = len > 2048 ? Math.max(1, (len / 256) | 0) : 1;
  for (let i = 0; i < len; i += step) {
    h ^= svg.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `${len}:${h.toString(36)}`;
}

/**
 * Classifies a part's polygon & SVG into a formal mathematical archetype with algebraic explanation.
 */
export function analyzeSingleItemGeometricCognition(
  item: NestableItem & { flipX?: boolean; flipY?: boolean },
  pxPerMm: number
): ShapeAlgebraicInvariants {
  const wMm = Math.max(4, Number(item.widthMm) || 100);
  const hMm = Math.max(4, Number(item.heightMm) || 100);
  const sx = (item.scaleX ?? item.scale ?? 1) * (item.flipX ? -1 : 1);
  const sy = (item.scaleY ?? item.scale ?? 1) * (item.flipY ? -1 : 1);
  const rotDeg = Number(item.rotation || 0);
  const cacheKey = `${item.id}|${item.name}|${item.toolKey}|${fastSvgSignature(item.svg)}|${wMm.toFixed(2)}|${hMm.toFixed(2)}|${item.x.toFixed(2)}|${item.y.toFixed(2)}|${rotDeg.toFixed(2)}|${sx.toFixed(3)}|${sy.toFixed(3)}|${pxPerMm.toFixed(4)}`;
  const cached = singleItemCognitionCache.get(cacheKey);
  if (cached) return cached;
  const rad = (rotDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const { polygon } = extractExactPolygonAndSignature(item.svg, wMm, hMm, 256);

  const worldPolygonMm: Point2D[] = [];
  const worldPolygonPx: Point2D[] = [];

  for (const pt of polygon) {
    const localX = pt.x * sx;
    const localY = pt.y * sy;
    const rx = localX * cosA - localY * sinA;
    const ry = localX * sinA + localY * cosA;
    const wxPx = item.x + rx * pxPerMm;
    const wyPx = item.y + ry * pxPerMm;
    worldPolygonPx.push({ x: wxPx, y: wyPx });
    worldPolygonMm.push({ x: wxPx / pxPerMm, y: wyPx / pxPerMm });
  }

  const momentsMm = computePolygonIntegralMoments(worldPolygonMm);
  const hullMm = computeConvexHull2D(worldPolygonMm);
  const hullMomentsMm = computePolygonIntegralMoments(hullMm);
  const convexHullPx = hullMm.map((p) => ({ x: p.x * pxPerMm, y: p.y * pxPerMm }));

  const areaMm2 = Math.max(1, Math.round(momentsMm.area));
  const perimeterMm = Math.max(1, Number(momentsMm.perimeter.toFixed(1)));
  const convexHullAreaMm2 = Math.max(areaMm2, Math.round(hullMomentsMm.area));

  const isoperimetricQuotient = Number(
    Math.min(1, (4 * Math.PI * momentsMm.area) / Math.max(1, momentsMm.perimeter * momentsMm.perimeter)).toFixed(3)
  );
  const solidityRatio = Number(
    Math.min(1, momentsMm.area / Math.max(1, hullMomentsMm.area)).toFixed(3)
  );

  // Turning angle & vertex curvature analysis
  const n = worldPolygonMm.length;
  const signedOrientation = momentsMm.signedArea >= 0 ? 1 : -1;
  let orthogonalAngleCount = 0;
  let acuteAngleCount = 0;
  let reflexConcaveVertexCount = 0;

  for (let i = 0; i < n; i++) {
    const prev = worldPolygonMm[(i - 1 + n) % n];
    const curr = worldPolygonMm[i];
    const next = worldPolygonMm[(i + 1) % n];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 0.25 || l2 < 0.25) continue;

    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
    const cross = (v1x * v2y - v1y * v2x) / (l1 * l2);
    const turnAngleDeg = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
    const interiorAngleDeg = 180 - turnAngleDeg;

    if (Math.abs(interiorAngleDeg - 90) <= 9.5) {
      orthogonalAngleCount++;
    } else if (interiorAngleDeg < 80) {
      acuteAngleCount++;
    }

    if (cross * signedOrientation < -0.08) {
      reflexConcaveVertexCount++;
    }
  }

  const orthogonalRatioPercent = Math.round((orthogonalAngleCount / Math.max(1, n)) * 100);
  const innerHoleCount = countInnerTopologicalHolesFromSvg(item.svg);
  const eulerCharacteristic = 1 - innerHoleCount;

  // Analyze box castellations (finger joints / slots)
  const localRotatedMm = polygon.map((pt) => ({
    x: pt.x * Math.abs(sx),
    y: pt.y * Math.abs(sy),
  }));
  const boxAnalysis = analyzeBoxEdgesAndCastellation(
    localRotatedMm,
    wMm * Math.abs(sx),
    hMm * Math.abs(sy)
  );

  const nameLower = (item.name || '').toLowerCase();
  const hasBoxKeyword =
    nameLower.includes('box') ||
    nameLower.includes('صندوق') ||
    nameLower.includes('بوكس') ||
    nameLower.includes('علبة') ||
    nameLower.includes('قاعدة') ||
    nameLower.includes('غطاء') ||
    nameLower.includes('واجهة') ||
    nameLower.includes('جانب') ||
    nameLower.includes('فاصل') ||
    nameLower.includes('تجميع') ||
    nameLower.includes('خلية');

  const castellatedEdgesCount = boxAnalysis.edges.filter(
    (e) => e.polarity === 'MALE_TAB' || e.polarity === 'FEMALE_SLOT'
  ).length;

  let archetype: GeometricArchetypeId = 'ORGANIC_CONCAVE_CONTOUR';
  let archetypeLabelAr = 'مضلع حر غير محدب (Non-Convex Freeform)';
  let isBoxComponent = false;
  let boxRoleLabelAr = 'عنصر هندسي عام';

  if (castellatedEdgesCount >= 1 || (hasBoxKeyword && orthogonalRatioPercent >= 65 && n >= 8)) {
    archetype = 'BOX_FINGER_JOINT_PANEL';
    archetypeLabelAr = 'لوح صندوق بتعشيق أصابع (Castellated Finger-Joint Panel)';
    isBoxComponent = true;
    if (nameLower.includes('قاعدة') || nameLower.includes('base') || castellatedEdgesCount === 4) {
      boxRoleLabelAr = 'قاعدة / غطاء صندوق متشابك (4 حواف تعشيق)';
    } else if (nameLower.includes('جانب') || nameLower.includes('side')) {
      boxRoleLabelAr = 'جدار جانبي لصندوق تعشيق';
    } else {
      boxRoleLabelAr = `لوح صندوق تعشيق (${castellatedEdgesCount} حواف مسننة • سماكة ${boxAnalysis.detectedThicknessMm} مم)`;
    }
  } else if (
    boxAnalysis.hasCrossDividerSlot ||
    nameLower.includes('فاصل') ||
    nameLower.includes('divider') ||
    nameLower.includes('خلية')
  ) {
    archetype = 'BOX_DIVIDER_CROSS_SLOT';
    archetypeLabelAr = 'فاصل صندوق متقاطع بشق تعشيق نصفي (Cross-Lap Slotted Divider)';
    isBoxComponent = true;
    boxRoleLabelAr = `فاصل تقسيم داخلي متقاطع (شق ${boxAnalysis.detectedThicknessMm} مم)`;
  } else if (nameLower.includes('مرن') || nameLower.includes('hinge') || innerHoleCount >= 18) {
    archetype = 'BOX_LIVING_HINGE_PANEL';
    archetypeLabelAr = 'لوح مفصل ليزر مرن (Living Hinge Lattice Panel)';
    isBoxComponent = true;
    boxRoleLabelAr = `مفصل انحناء مرن (${innerHoleCount} شق تمدد)`;
  } else if (
    (nameLower.includes('تغريسة') || nameLower.includes('topper') || nameLower.includes('pick') || nameLower.includes('كب كيك')) &&
    (areaMm2 < 4800 || Math.max(wMm * Math.abs(sx), hMm * Math.abs(sy)) <= 105)
  ) {
    archetype = 'CUPCAKE_MINI_PICK';
    archetypeLabelAr = 'تغريسة كب كيك ميني (مناسبة لملء الفراغات بزاوية 45°/90°)';
  } else if (
    nameLower.includes('عمودين') ||
    nameLower.includes('dual') ||
    ((nameLower.includes('تغريسة') || nameLower.includes('topper')) && solidityRatio < 0.72 && reflexConcaveVertexCount >= 4)
  ) {
    const looksDual =
      nameLower.includes('عمودين') ||
      nameLower.includes('dual') ||
      nameLower.includes('axis') ||
      (wMm * Math.abs(sx) >= 120 && reflexConcaveVertexCount >= 6);
    if (looksDual) {
      archetype = 'DUAL_STICK_TOPPER';
      archetypeLabelAr = 'تغريسة كيك بعمودين (تحتضن عموداً مفرداً عند 180°)';
    } else {
      archetype = 'SINGLE_STICK_TOPPER';
      archetypeLabelAr = 'تغريسة كيك بعمود مفرد (قابلة للتعشيق رأساً لعقب)';
    }
  } else if (
    (nameLower.includes('تغريسة') || nameLower.includes('topper') || nameLower.includes('تاج') || nameLower.includes('crown')) &&
    solidityRatio < 0.88
  ) {
    archetype = 'SINGLE_STICK_TOPPER';
    archetypeLabelAr = 'تغريسة كيك بعمود/ممر جانبي فارغ';
  } else if (isoperimetricQuotient >= 0.84 && solidityRatio >= 0.94) {
    archetype = innerHoleCount > 0 ? 'HOLLOW_FRAME_ORNAMENT' : 'CIRCULAR_RING_HOOP';
    archetypeLabelAr =
      innerHoleCount > 0
        ? 'حلقة/إطار مفرغ متحد المركز (قابل لحمل قطعة داخلية)'
        : 'قرص دائري / إهليلجي أملس (Elliptical / Circular Disk)';
  } else if (orthogonalRatioPercent >= 78 && n === 4 && solidityRatio >= 0.96) {
    archetype = 'ORTHOGONAL_RECTILINEAR';
    archetypeLabelAr = 'رباعي متعامد إقليدي (Orthogonal Euclidean Rectangle)';
    if (hasBoxKeyword) {
      isBoxComponent = true;
      boxRoleLabelAr = 'لوح صندوق مستوي';
    }
  } else if (solidityRatio >= 0.96 && reflexConcaveVertexCount === 0) {
    archetype = 'REGULAR_CONVEX_POLYGON';
    archetypeLabelAr = `مضلع محدب منتظم (${n} رؤوس • Convex Polygon)`;
  } else if (acuteAngleCount >= 6 && reflexConcaveVertexCount >= 6) {
    archetype = 'STAR_SYMMETRIC_ROSETTE';
    archetypeLabelAr = `نجمة هندسية متناظرة (${acuteAngleCount} رؤوس شعاعية)`;
  }

  const symmetryOrderEstimate =
    archetype === 'CIRCULAR_RING_HOOP'
      ? 360
      : archetype === 'STAR_SYMMETRIC_ROSETTE'
      ? Math.max(4, acuteAngleCount)
      : orthogonalRatioPercent >= 75
      ? Math.abs(wMm - hMm) < 2
        ? 4
        : 2
      : 1;

  const mathematicalFormulaSummary =
    `Q = 4πA/P² = ${isoperimetricQuotient} | σ = A/A_hull = ${solidityRatio} | ` +
    `χ = 1 - g = ${eulerCharacteristic} | θ_p = ${momentsMm.principalAngleDeg}°`;

  const result: ShapeAlgebraicInvariants = {
    itemId: item.id,
    itemName: item.name,
    archetype,
    archetypeLabelAr,
    mathematicalFormulaSummary,
    vertexCount: n,
    areaMm2,
    perimeterMm,
    convexHullAreaMm2,
    isoperimetricQuotient,
    solidityRatio,
    centroidWorldPx: {
      x: momentsMm.centroid.x * pxPerMm,
      y: momentsMm.centroid.y * pxPerMm,
    },
    centroidMm: {
      x: Number(momentsMm.centroid.x.toFixed(1)),
      y: Number(momentsMm.centroid.y.toFixed(1)),
    },
    principalAngleDeg: momentsMm.principalAngleDeg,
    inertiaIxx: Math.round(momentsMm.Ixx),
    inertiaIyy: Math.round(momentsMm.Iyy),
    inertiaIxy: Math.round(momentsMm.Ixy),
    eccentricity: momentsMm.eccentricity,
    orthogonalAngleCount,
    acuteAngleCount,
    reflexConcaveVertexCount,
    orthogonalRatioPercent,
    symmetryOrderEstimate,
    innerHoleCount,
    eulerCharacteristic,
    isBoxComponent,
    boxRoleLabelAr,
    detectedMaterialThicknessMm: boxAnalysis.detectedThicknessMm,
    boxEdges: boxAnalysis.edges,
    worldPolygonPx,
    convexHullPx,
    worldPolygonMm,
  };
  if (singleItemCognitionCache.size >= MAX_SINGLE_ITEM_COGNITION_CACHE) {
    const oldest = singleItemCognitionCache.keys().next().value;
    if (oldest !== undefined) singleItemCognitionCache.delete(oldest);
  }
  singleItemCognitionCache.set(cacheKey, result);
  return result;
}

/**
 * Exact parametric intersection between 2D line segments A1->A2 and B1->B2.
 * Solves A1 + t*(A2 - A1) = B1 + u*(B2 - B1).
 */
function intersectSegmentsParametric2D(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D
): {
  type: 'NONE' | 'PROPER_CROSSING' | 'COLLINEAR_OVERLAP';
  point: Point2D;
  angleDeg: number;
  overlapLength: number;
  collinearStart?: Point2D;
  collinearEnd?: Point2D;
} {
  const rX = a2.x - a1.x;
  const rY = a2.y - a1.y;
  const sX = b2.x - b1.x;
  const sY = b2.y - b1.y;
  const lenA = Math.hypot(rX, rY);
  const lenB = Math.hypot(sX, sY);
  if (lenA < 1e-5 || lenB < 1e-5) {
    return { type: 'NONE', point: a1, angleDeg: 0, overlapLength: 0 };
  }

  const rCrossS = rX * sY - rY * sX;
  const qpX = b1.x - a1.x;
  const qpY = b1.y - a1.y;
  const qpCrossR = qpX * rY - qpY * rX;
  const qpCrossS = qpX * sY - qpY * sX;

  const unitDot = (rX * sX + rY * sY) / (lenA * lenB);
  const crossingAngleDeg = Number(
    ((Math.acos(Math.min(1, Math.abs(unitDot))) * 180) / Math.PI).toFixed(1)
  );

  // Check for collinearity: |r x s| / (|r||s|) < sin(1.2 deg)
  if (Math.abs(rCrossS) / (lenA * lenB) < 0.02) {
    // Perpendicular distance between parallel lines
    const perpDist = Math.abs(qpCrossR) / lenA;
    if (perpDist <= 0.35) {
      // Project B1 and B2 onto segment A1->A2 parameter [0, lenA]
      const uX = rX / lenA;
      const uY = rY / lenA;
      const projB1 = (b1.x - a1.x) * uX + (b1.y - a1.y) * uY;
      const projB2 = (b2.x - a1.x) * uX + (b2.y - a1.y) * uY;
      const segMin = Math.max(0, Math.min(projB1, projB2));
      const segMax = Math.min(lenA, Math.max(projB1, projB2));
      const overlapLen = segMax - segMin;
      if (overlapLen > 1.5) {
        const midT = 0.5 * (segMin + segMax);
        const startPt = { x: a1.x + uX * segMin, y: a1.y + uY * segMin };
        const endPt = { x: a1.x + uX * segMax, y: a1.y + uY * segMax };
        return {
          type: 'COLLINEAR_OVERLAP',
          point: { x: a1.x + uX * midT, y: a1.y + uY * midT },
          angleDeg: 0,
          overlapLength: overlapLen,
          collinearStart: startPt,
          collinearEnd: endPt,
        };
      }
    }
    return { type: 'NONE', point: a1, angleDeg: 0, overlapLength: 0 };
  }

  const t = qpCrossS / rCrossS;
  const u = qpCrossR / rCrossS;
  const eps = 1e-4;
  if (t > eps && t < 1 - eps && u > eps && u < 1 - eps) {
    return {
      type: 'PROPER_CROSSING',
      point: {
        x: a1.x + t * rX,
        y: a1.y + t * rY,
      },
      angleDeg: crossingAngleDeg,
      overlapLength: 0,
    };
  }

  return { type: 'NONE', point: a1, angleDeg: 0, overlapLength: 0 };
}

/**
 * Ray-casting Jordan curve point-in-polygon predicate.
 */
function isPointInPolygon2D(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x,
      yi = poly[i].y;
    const xj = poly[j].x,
      yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Computes the Minimum Translation Vector (MTV) using the Separating Axis Theorem (SAT)
 * on the convex hulls of two polygons so intersecting parts can be mathematically separated.
 */
function computeSeparatingAxisMtvMm(
  polyAMm: Point2D[],
  polyBMm: Point2D[],
  centroidAMm: Point2D,
  centroidBMm: Point2D,
  desiredClearanceMm: number
): Point2D {
  const hullA = computeConvexHull2D(polyAMm);
  const hullB = computeConvexHull2D(polyBMm);
  const axes: Point2D[] = [];

  const pushEdges = (hull: Point2D[]) => {
    for (let i = 0; i < hull.length; i++) {
      const p1 = hull[i];
      const p2 = hull[(i + 1) % hull.length];
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-4) {
        axes.push({ x: -dy / len, y: dx / len });
      }
    }
  };
  pushEdges(hullA);
  pushEdges(hullB);

  let minOverlap = Infinity;
  let bestAxis: Point2D = { x: 1, y: 0 };

  for (const axis of axes) {
    let minA = Infinity,
      maxA = -Infinity;
    for (const p of hullA) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }
    let minB = Infinity,
      maxB = -Infinity;
    for (const p of hullB) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }

    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB) + desiredClearanceMm;
    if (overlap <= 0) {
      return { x: 0, y: 0 };
    }
    if (overlap < minOverlap) {
      minOverlap = overlap;
      bestAxis = axis;
    }
  }

  const dirX = centroidBMm.x - centroidAMm.x;
  const dirY = centroidBMm.y - centroidAMm.y;
  const sign = dirX * bestAxis.x + dirY * bestAxis.y >= 0 ? 1 : -1;
  const mag = Number(Math.min(250, Math.max(desiredClearanceMm, minOverlap)).toFixed(2));

  return {
    x: Number((bestAxis.x * sign * mag).toFixed(2)),
    y: Number((bestAxis.y * sign * mag).toFixed(2)),
  };
}

/**
 * Estimates overlap area between two intersecting polygons via grid Monte-Carlo / bounding-box lattice integration.
 */
function estimatePolygonOverlapAreaMm2(
  polyAMm: Point2D[],
  polyBMm: Point2D[],
  interMinX: number,
  interMinY: number,
  interMaxX: number,
  interMaxY: number
): { areaMm2: number; overlapContourMm: Point2D[] } {
  const w = interMaxX - interMinX;
  const h = interMaxY - interMinY;
  if (w <= 0.1 || h <= 0.1) return { areaMm2: 0, overlapContourMm: [] };

  const gridSteps = 14;
  const stepX = w / gridSteps;
  const stepY = h / gridSteps;
  const cellArea = stepX * stepY;
  let insideCells = 0;
  const overlapPoints: Point2D[] = [];

  for (let ix = 0; ix < gridSteps; ix++) {
    for (let iy = 0; iy < gridSteps; iy++) {
      const pt = {
        x: interMinX + (ix + 0.5) * stepX,
        y: interMinY + (iy + 0.5) * stepY,
      };
      if (isPointInPolygon2D(pt, polyAMm) && isPointInPolygon2D(pt, polyBMm)) {
        insideCells++;
        overlapPoints.push(pt);
      }
    }
  }

  for (const p of polyAMm) {
    if (
      p.x >= interMinX &&
      p.x <= interMaxX &&
      p.y >= interMinY &&
      p.y <= interMaxY &&
      isPointInPolygon2D(p, polyBMm)
    ) {
      overlapPoints.push(p);
    }
  }
  for (const p of polyBMm) {
    if (
      p.x >= interMinX &&
      p.x <= interMaxX &&
      p.y >= interMinY &&
      p.y <= interMaxY &&
      isPointInPolygon2D(p, polyAMm)
    ) {
      overlapPoints.push(p);
    }
  }

  const hull = overlapPoints.length >= 3 ? computeConvexHull2D(overlapPoints) : [];
  const hullArea = hull.length >= 3 ? computePolygonIntegralMoments(hull).area : 0;
  const estimatedArea = Math.max(Math.round(insideCells * cellArea), Math.round(hullArea));

  return {
    areaMm2: estimatedArea,
    overlapContourMm: hull,
  };
}

/**
 * Reconstructs 3D Box Topology and Mating Pairs across all detected box components on the canvas.
 */
function buildBoxTopologyStudyReport(shapes: ShapeAlgebraicInvariants[]): BoxTopologyStudyReport {
  const boxPanels = shapes.filter((s) => s.archetype === 'BOX_FINGER_JOINT_PANEL');
  const dividers = shapes.filter((s) => s.archetype === 'BOX_DIVIDER_CROSS_SLOT');
  const allBoxItems = shapes.filter((s) => s.isBoxComponent);

  if (allBoxItems.length === 0) {
    return {
      detectedBoxPanelsCount: 0,
      detectedDividersCount: 0,
      consensusThicknessMm: 3,
      consensusFingerPitchMm: 0,
      estimated3DBoxDimensionsMm: null,
      estimatedVolumeCm3: 0,
      closureCompletenessPercent: 0,
      topologySummaryAr: 'لا توجد حالياً ألواح صناديق تعشيق على اللوح — أضف صندوقاً لتحليل مصفوفة التطابق الثلاثي الأبعاد.',
      matingPairs: [],
    };
  }

  const thicknessValues = allBoxItems
    .map((s) => s.detectedMaterialThicknessMm)
    .filter((t) => t > 0.5);
  const consensusThicknessMm =
    thicknessValues.length > 0
      ? Number(
          (
            thicknessValues.reduce((acc, v) => acc + v, 0) / thicknessValues.length
          ).toFixed(1)
        )
      : 3.0;

  const pitchValues: number[] = [];
  for (const panel of allBoxItems) {
    for (const edge of panel.boxEdges) {
      if (edge.averageTabPitchMm > 1) {
        pitchValues.push(edge.averageTabPitchMm);
      }
    }
  }
  const consensusFingerPitchMm =
    pitchValues.length > 0
      ? Number((pitchValues.reduce((a, b) => a + b, 0) / pitchValues.length).toFixed(1))
      : 15.0;

  // Pair up edges across distinct box panels that share matching nominal span length (within 4mm tolerance)
  const matingPairs: BoxMatingPairDiagnostic[] = [];
  const usedEdgeKeys = new Set<string>();

  for (let i = 0; i < allBoxItems.length; i++) {
    const pA = allBoxItems[i];
    for (const eA of pA.boxEdges) {
      if (eA.polarity === 'FLAT_SMOOTH') continue;
      const keyA = `${pA.itemId}:${eA.direction}`;
      if (usedEdgeKeys.has(keyA)) continue;

      let bestCandidate: {
        panelB: ShapeAlgebraicInvariants;
        edgeB: BoxEdgeSignature;
        deltaLen: number;
        complementary: boolean;
      } | null = null;

      for (let j = i + 1; j < allBoxItems.length; j++) {
        const pB = allBoxItems[j];
        for (const eB of pB.boxEdges) {
          if (eB.polarity === 'FLAT_SMOOTH') continue;
          const keyB = `${pB.itemId}:${eB.direction}`;
          if (usedEdgeKeys.has(keyB)) continue;

          const deltaLen = Math.abs(eA.nominalLengthMm - eB.nominalLengthMm);
          if (deltaLen <= 5.5) {
            const complementary =
              (eA.polarity === 'MALE_TAB' && eB.polarity === 'FEMALE_SLOT') ||
              (eA.polarity === 'FEMALE_SLOT' && eB.polarity === 'MALE_TAB') ||
              Math.abs(eA.tabCount - eB.slotCount) <= 1;

            if (
              !bestCandidate ||
              (complementary && !bestCandidate.complementary) ||
              deltaLen < bestCandidate.deltaLen
            ) {
              bestCandidate = {
                panelB: pB,
                edgeB: eB,
                deltaLen,
                complementary,
              };
            }
          }
        }
      }

      if (bestCandidate && matingPairs.length < 18) {
        usedEdgeKeys.add(keyA);
        usedEdgeKeys.add(`${bestCandidate.panelB.itemId}:${bestCandidate.edgeB.direction}`);

        const score = Math.max(
          65,
          Math.min(
            100,
            Math.round(
              100 -
                bestCandidate.deltaLen * 6 +
                (bestCandidate.complementary ? 0 : -12)
            )
          )
        );

        matingPairs.push({
          panelAId: pA.itemId,
          panelAName: pA.itemName,
          edgeADirection: eA.direction,
          panelBId: bestCandidate.panelB.itemId,
          panelBName: bestCandidate.panelB.itemName,
          edgeBDirection: bestCandidate.edgeB.direction,
          spanLengthMm: eA.nominalLengthMm,
          lengthDeltaMm: Number(bestCandidate.deltaLen.toFixed(2)),
          thicknessMm: consensusThicknessMm,
          tabMatchScorePercent: score,
          isComplementaryPolarity: bestCandidate.complementary,
          statusLabelAr:
            bestCandidate.deltaLen <= 0.8
              ? `تطابق هندسي تام (${eA.nominalLengthMm} مم • ${eA.tabCount} لسان ⇄ ${bestCandidate.edgeB.slotCount} شق)`
              : `تطابق ضمن الخلوص (Δ=${bestCandidate.deltaLen.toFixed(1)} مم)`,
          connectorLinePx: {
            from: pA.centroidWorldPx,
            to: bestCandidate.panelB.centroidWorldPx,
          },
        });
      }
    }
  }

  // Estimate 3D bounding prism (W x D x H) from the distribution of box edge lengths
  const allNominalEdgeLengths = allBoxItems
    .flatMap((p) => p.boxEdges.map((e) => Math.round(e.nominalLengthMm)))
    .filter((len) => len > 10);

  let estimated3DBoxDimensionsMm: { widthMm: number; depthMm: number; heightMm: number } | null =
    null;
  let estimatedVolumeCm3 = 0;

  if (allNominalEdgeLengths.length >= 4) {
    const distinctClusters: number[] = [];
    const sortedLens = allNominalEdgeLengths.slice().sort((a, b) => b - a);
    for (const l of sortedLens) {
      if (!distinctClusters.some((c) => Math.abs(c - l) <= 6)) {
        distinctClusters.push(l);
      }
    }
    const widthMm = distinctClusters[0] || 150;
    const depthMm = distinctClusters[1] || widthMm;
    const heightMm = distinctClusters[2] || distinctClusters[1] || widthMm;
    estimated3DBoxDimensionsMm = { widthMm, depthMm, heightMm };
    estimatedVolumeCm3 = Math.round((widthMm * depthMm * heightMm) / 1000);
  }

  // Open box needs 5 panels, closed box needs 6 panels
  const closureCompletenessPercent = Math.min(
    100,
    Math.round((boxPanels.length / 5) * 100)
  );

  const topologySummaryAr = estimated3DBoxDimensionsMm
    ? `تم إدراك مجسم صندوق ثلاثي الأبعاد (${estimated3DBoxDimensionsMm.widthMm}×${estimated3DBoxDimensionsMm.depthMm}×${estimated3DBoxDimensionsMm.heightMm} مم • الحجم ${estimatedVolumeCm3} سم³) من ${boxPanels.length} أوجه تعشيق و ${dividers.length} فواصل متقاطعة بسماكة مادة ${consensusThicknessMm} مم.`
    : `تم رصد ${allBoxItems.length} مكونات صندوق تعشيق بسماكة مادة ${consensusThicknessMm} مم.`;

  return {
    detectedBoxPanelsCount: boxPanels.length,
    detectedDividersCount: dividers.length,
    consensusThicknessMm,
    consensusFingerPitchMm,
    estimated3DBoxDimensionsMm,
    estimatedVolumeCm3,
    closureCompletenessPercent,
    topologySummaryAr,
    matingPairs,
  };
}

const workspaceCognitionCache = new Map<string, WorkspaceGeometricCognitionReport>();
const MAX_WORKSPACE_COGNITION_CACHE = 24;

/**
 * Full Mathematical Geometry, Box Topology & Intersection Calculus Analysis
 * over all items currently on the workspace canvas.
 */
export function performWorkspaceGeometricCognition<
  T extends NestableItem & { flipX?: boolean; flipY?: boolean }
>(
  items: T[],
  sheetWidthMm = 1200,
  sheetHeightMm = 800,
  kerfSafeProximityMm = 1.5
): WorkspaceGeometricCognitionReport {
  const startTime = performance.now();
  const pxPerMm = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);

  let wsKey = `${sheetWidthMm}x${sheetHeightMm}|${kerfSafeProximityMm.toFixed(2)}|${items.length}`;
  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    wsKey += `|${it.id}:${(it.x || 0).toFixed(1)},${(it.y || 0).toFixed(1)},${(it.rotation || 0).toFixed(1)},${(it.scaleX ?? it.scale ?? 1).toFixed(2)},${(it.scaleY ?? it.scale ?? 1).toFixed(2)},${it.flipX ? 1 : 0}${it.flipY ? 1 : 0},${fastSvgSignature(it.svg)}`;
  }
  const cachedReport = workspaceCognitionCache.get(wsKey);
  if (cachedReport) return cachedReport;

  // Decompose compound single-SVG multi-panel kits into individual physical panels if needed
  const decomposed = items.flatMap((it) => decomposeItemIntoIndividualParts(it, sheetWidthMm, sheetHeightMm));
  const shapes = decomposed.map((item) => analyzeSingleItemGeometricCognition(item, pxPerMm));

  const intersections: GeometricIntersectionEvent[] = [];
  let criticalCrossingsCount = 0;
  let selfIntersectionsCount = 0;
  let sharedCollinearKerfLengthMm = 0;
  let thermalProximityCount = 0;
  let totalOverlapAreaMm2 = 0;

  // 1. Self-Intersection Study (Bowtie / Figure-8 loops within a single polygon)
  // Uses inline segment AABB broad-phase rejection to skip >95% of non-overlapping edge pairs.
  for (const shape of shapes) {
    const polyMm = shape.worldPolygonMm;
    const polyPx = shape.worldPolygonPx;
    const m = polyMm.length;
    if (m < 4) continue;

    for (let i = 0; i < m; i++) {
      const a1 = polyMm[i];
      const a2 = polyMm[(i + 1) % m];
      const aMinX = a1.x < a2.x ? a1.x : a2.x;
      const aMaxX = a1.x > a2.x ? a1.x : a2.x;
      const aMinY = a1.y < a2.y ? a1.y : a2.y;
      const aMaxY = a1.y > a2.y ? a1.y : a2.y;

      for (let j = i + 2; j < m; j++) {
        // Skip adjacent edges sharing a vertex
        if (i === 0 && j === m - 1) continue;
        const b1 = polyMm[j];
        const b2 = polyMm[(j + 1) % m];
        const bMinX = b1.x < b2.x ? b1.x : b2.x;
        if (bMinX > aMaxX) continue;
        const bMaxX = b1.x > b2.x ? b1.x : b2.x;
        if (bMaxX < aMinX) continue;
        const bMinY = b1.y < b2.y ? b1.y : b2.y;
        if (bMinY > aMaxY) continue;
        const bMaxY = b1.y > b2.y ? b1.y : b2.y;
        if (bMaxY < aMinY) continue;

        const hit = intersectSegmentsParametric2D(a1, a2, b1, b2);
        if (hit.type === 'PROPER_CROSSING') {
          selfIntersectionsCount++;
          const pPx = { x: hit.point.x * pxPerMm, y: hit.point.y * pxPerMm };
          const segPath = `M ${polyPx[i].x.toFixed(1)} ${polyPx[i].y.toFixed(1)} L ${polyPx[(i + 1) % m].x.toFixed(1)} ${polyPx[(i + 1) % m].y.toFixed(1)} M ${polyPx[j].x.toFixed(1)} ${polyPx[j].y.toFixed(1)} L ${polyPx[(j + 1) % m].x.toFixed(1)} ${polyPx[(j + 1) % m].y.toFixed(1)}`;
          intersections.push({
            id: `self_${shape.itemId}_${i}_${j}`,
            classification: 'SELF_INTERSECTION_LOOP',
            classificationLabelAr: 'تقاطع ذاتي داخلي في المسار (Self-Intersecting Bowtie)',
            severity: 'CRITICAL',
            itemAId: shape.itemId,
            itemAName: shape.itemName,
            itemBId: shape.itemId,
            itemBName: shape.itemName,
            pointPx: pPx,
            pointMm: {
              x: Number(hit.point.x.toFixed(1)),
              y: Number(hit.point.y.toFixed(1)),
            },
            crossingAngleDeg: hit.angleDeg,
            overlapAreaMm2: 0,
            sharedCollinearLengthMm: 0,
            clearanceMm: 0,
            mtvVectorMm: { x: 0, y: 0 },
            highlightSegmentPathDPx: segPath,
            overlapPolygonPx: [],
          });
        }
      }
    }
  }

  // Precompute AABB bounds in mm for fast broad-phase filtering
  const boundsMm = shapes.map((s) => {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (let pIdx = 0; pIdx < s.worldPolygonMm.length; pIdx++) {
      const p = s.worldPolygonMm[pIdx];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  });

  // 2. Pairwise Part-to-Part Intersection, Collinear Kerf Sharing & Containment Study
  const segTolMm = 0.8;
  for (let i = 0; i < shapes.length; i++) {
    const sA = shapes[i];
    const bA = boundsMm[i];

    for (let j = i + 1; j < shapes.length; j++) {
      const sB = shapes[j];
      const bB = boundsMm[j];

      const gapX = Math.max(0, bA.minX - bB.maxX, bB.minX - bA.maxX);
      const gapY = Math.max(0, bA.minY - bB.maxY, bB.minY - bA.maxY);
      const aabbClearanceMm = Math.hypot(gapX, gapY);

      if (aabbClearanceMm > Math.max(3.0, kerfSafeProximityMm * 2)) {
        continue;
      }

      const polyAMm = sA.worldPolygonMm;
      const polyBMm = sB.worldPolygonMm;
      const polyAPx = sA.worldPolygonPx;
      const polyBPx = sB.worldPolygonPx;

      const crossingPointsMm: Point2D[] = [];
      const crossingAngles: number[] = [];
      const highlightPathCmds: string[] = [];
      let pairCollinearLengthMm = 0;
      let collinearMidPointMm: Point2D | null = null;
      const collinearPathCmds: string[] = [];

      for (let eA = 0; eA < polyAMm.length; eA++) {
        const a1 = polyAMm[eA];
        const a2 = polyAMm[(eA + 1) % polyAMm.length];
        const aMinX = (a1.x < a2.x ? a1.x : a2.x) - segTolMm;
        const aMaxX = (a1.x > a2.x ? a1.x : a2.x) + segTolMm;
        const aMinY = (a1.y < a2.y ? a1.y : a2.y) - segTolMm;
        const aMaxY = (a1.y > a2.y ? a1.y : a2.y) + segTolMm;
        if (aMaxX < bB.minX || aMinX > bB.maxX || aMaxY < bB.minY || aMinY > bB.maxY) continue;

        for (let eB = 0; eB < polyBMm.length; eB++) {
          const b1 = polyBMm[eB];
          const b2 = polyBMm[(eB + 1) % polyBMm.length];
          const bMinX = b1.x < b2.x ? b1.x : b2.x;
          if (bMinX > aMaxX) continue;
          const bMaxX = b1.x > b2.x ? b1.x : b2.x;
          if (bMaxX < aMinX) continue;
          const bMinY = b1.y < b2.y ? b1.y : b2.y;
          if (bMinY > aMaxY) continue;
          const bMaxY = b1.y > b2.y ? b1.y : b2.y;
          if (bMaxY < aMinY) continue;

          const hit = intersectSegmentsParametric2D(a1, a2, b1, b2);
          if (hit.type === 'PROPER_CROSSING') {
            crossingPointsMm.push(hit.point);
            crossingAngles.push(hit.angleDeg);
            const pa1 = polyAPx[eA];
            const pa2 = polyAPx[(eA + 1) % polyAPx.length];
            const pb1 = polyBPx[eB];
            const pb2 = polyBPx[(eB + 1) % polyBPx.length];
            highlightPathCmds.push(
              `M ${pa1.x.toFixed(1)} ${pa1.y.toFixed(1)} L ${pa2.x.toFixed(1)} ${pa2.y.toFixed(1)} ` +
                `M ${pb1.x.toFixed(1)} ${pb1.y.toFixed(1)} L ${pb2.x.toFixed(1)} ${pb2.y.toFixed(1)}`
            );
          } else if (hit.type === 'COLLINEAR_OVERLAP') {
            pairCollinearLengthMm += hit.overlapLength;
            collinearMidPointMm = hit.point;
            if (hit.collinearStart && hit.collinearEnd) {
              collinearPathCmds.push(
                `M ${(hit.collinearStart.x * pxPerMm).toFixed(1)} ${(hit.collinearStart.y * pxPerMm).toFixed(1)} ` +
                  `L ${(hit.collinearEnd.x * pxPerMm).toFixed(1)} ${(hit.collinearEnd.y * pxPerMm).toFixed(1)}`
              );
            }
          }
        }
      }

      const interMinX = Math.max(bA.minX, bB.minX);
      const interMinY = Math.max(bA.minY, bB.minY);
      const interMaxX = Math.min(bA.maxX, bB.maxX);
      const interMaxY = Math.min(bA.maxY, bB.maxY);

      if (crossingPointsMm.length > 0) {
        criticalCrossingsCount += crossingPointsMm.length;
        const avgPtMm = {
          x: crossingPointsMm.reduce((s, p) => s + p.x, 0) / crossingPointsMm.length,
          y: crossingPointsMm.reduce((s, p) => s + p.y, 0) / crossingPointsMm.length,
        };
        const avgAngle =
          crossingAngles.reduce((s, a) => s + a, 0) / Math.max(1, crossingAngles.length);

        const overlapEst = estimatePolygonOverlapAreaMm2(
          polyAMm,
          polyBMm,
          interMinX,
          interMinY,
          interMaxX,
          interMaxY
        );
        totalOverlapAreaMm2 += overlapEst.areaMm2;

        const mtvMm = computeSeparatingAxisMtvMm(
          polyAMm,
          polyBMm,
          sA.centroidMm,
          sB.centroidMm,
          Math.max(2.5, kerfSafeProximityMm)
        );

        intersections.push({
          id: `cross_${sA.itemId}_${sB.itemId}`,
          classification: 'PROPER_CROSSING',
          classificationLabelAr: `تقاطع هندسي صريح (${crossingPointsMm.length} نقاط تقاطع • زاوية ${avgAngle.toFixed(1)}°)`,
          severity: 'CRITICAL',
          itemAId: sA.itemId,
          itemAName: sA.itemName,
          itemBId: sB.itemId,
          itemBName: sB.itemName,
          pointPx: { x: avgPtMm.x * pxPerMm, y: avgPtMm.y * pxPerMm },
          pointMm: {
            x: Number(avgPtMm.x.toFixed(1)),
            y: Number(avgPtMm.y.toFixed(1)),
          },
          crossingAngleDeg: Number(avgAngle.toFixed(1)),
          overlapAreaMm2: overlapEst.areaMm2,
          sharedCollinearLengthMm: 0,
          clearanceMm: 0,
          mtvVectorMm: mtvMm,
          highlightSegmentPathDPx: highlightPathCmds.slice(0, 12).join(' '),
          overlapPolygonPx: overlapEst.overlapContourMm.map((p) => ({
            x: p.x * pxPerMm,
            y: p.y * pxPerMm,
          })),
        });
        continue;
      }

      if (pairCollinearLengthMm > 2.0 && collinearMidPointMm) {
        sharedCollinearKerfLengthMm += pairCollinearLengthMm;
        intersections.push({
          id: `collinear_${sA.itemId}_${sB.itemId}`,
          classification: 'SHARED_COLLINEAR_KERF',
          classificationLabelAr: `تطابق خطي مشترك للقص الموحد (Common-Line Kerf = ${pairCollinearLengthMm.toFixed(1)} مم)`,
          severity: 'OPTIMAL_SHARED',
          itemAId: sA.itemId,
          itemAName: sA.itemName,
          itemBId: sB.itemId,
          itemBName: sB.itemName,
          pointPx: {
            x: collinearMidPointMm.x * pxPerMm,
            y: collinearMidPointMm.y * pxPerMm,
          },
          pointMm: {
            x: Number(collinearMidPointMm.x.toFixed(1)),
            y: Number(collinearMidPointMm.y.toFixed(1)),
          },
          crossingAngleDeg: 0,
          overlapAreaMm2: 0,
          sharedCollinearLengthMm: Number(pairCollinearLengthMm.toFixed(1)),
          clearanceMm: 0,
          mtvVectorMm: { x: 0, y: 0 },
          highlightSegmentPathDPx: collinearPathCmds.join(' '),
          overlapPolygonPx: [],
        });
        continue;
      }

      // Check topological containment (one polygon completely inside the other)
      const aInB = isPointInPolygon2D(polyAMm[0], polyBMm);
      const bInA = isPointInPolygon2D(polyBMm[0], polyAMm);
      if (aInB || bInA) {
        const innerShape = aInB ? sA : sB;
        const outerShape = aInB ? sB : sA;
        const isNestedInHole = outerShape.innerHoleCount > 0;
        const mtvMm = computeSeparatingAxisMtvMm(
          polyAMm,
          polyBMm,
          sA.centroidMm,
          sB.centroidMm,
          Math.max(3.0, kerfSafeProximityMm)
        );
        if (!isNestedInHole) {
          criticalCrossingsCount++;
          totalOverlapAreaMm2 += innerShape.areaMm2;
        }
        intersections.push({
          id: `contain_${sA.itemId}_${sB.itemId}`,
          classification: isNestedInHole
            ? 'CONTAINMENT_NESTED_IN_HOLE'
            : 'CONTAINMENT_OVERLAP_SOLID',
          classificationLabelAr: isNestedInHole
            ? `احتواء طوبولوجي ذكي داخل فجوة (${innerShape.itemName} داخل تجويف ${outerShape.itemName})`
            : `تداخل احتوائي كامل فوق جسم مصمت (${innerShape.itemName} داخل ${outerShape.itemName})`,
          severity: isNestedInHole ? 'OPTIMAL_SHARED' : 'CRITICAL',
          itemAId: sA.itemId,
          itemAName: sA.itemName,
          itemBId: sB.itemId,
          itemBName: sB.itemName,
          pointPx: innerShape.centroidWorldPx,
          pointMm: innerShape.centroidMm,
          crossingAngleDeg: 0,
          overlapAreaMm2: isNestedInHole ? 0 : innerShape.areaMm2,
          sharedCollinearLengthMm: 0,
          clearanceMm: 0,
          mtvVectorMm: isNestedInHole ? { x: 0, y: 0 } : mtvMm,
          highlightSegmentPathDPx: '',
          overlapPolygonPx: isNestedInHole ? [] : innerShape.worldPolygonPx,
        });
        continue;
      }

      // Check thermal kerf proximity (0 < minDistance < kerfSafeProximityMm)
      let minDistMm = Infinity;
      let closestPtA: Point2D = polyAMm[0];
      let closestPtB: Point2D = polyBMm[0];

      for (const pA of polyAMm) {
        for (let eB = 0; eB < polyBMm.length; eB++) {
          const b1 = polyBMm[eB];
          const b2 = polyBMm[(eB + 1) % polyBMm.length];
          const dx = b2.x - b1.x;
          const dy = b2.y - b1.y;
          const l2 = dx * dx + dy * dy;
          let t = l2 > 0 ? ((pA.x - b1.x) * dx + (pA.y - b1.y) * dy) / l2 : 0;
          t = Math.max(0, Math.min(1, t));
          const proj = { x: b1.x + t * dx, y: b1.y + t * dy };
          const d = Math.hypot(pA.x - proj.x, pA.y - proj.y);
          if (d < minDistMm) {
            minDistMm = d;
            closestPtA = pA;
            closestPtB = proj;
          }
        }
      }

      if (minDistMm > 0.05 && minDistMm < kerfSafeProximityMm) {
        thermalProximityCount++;
        const midMm = {
          x: 0.5 * (closestPtA.x + closestPtB.x),
          y: 0.5 * (closestPtA.y + closestPtB.y),
        };
        const bridgeVecX = closestPtB.x - closestPtA.x;
        const bridgeVecY = closestPtB.y - closestPtA.y;
        const bridgeLen = Math.hypot(bridgeVecX, bridgeVecY) || 1;
        const neededPush = kerfSafeProximityMm - minDistMm + 0.5;

        intersections.push({
          id: `thermal_${sA.itemId}_${sB.itemId}`,
          classification: 'KERF_THERMAL_PROXIMITY',
          classificationLabelAr: `تقارب حراري حرج (${minDistMm.toFixed(2)} مم < حد الأمان ${kerfSafeProximityMm} مم)`,
          severity: 'WARNING',
          itemAId: sA.itemId,
          itemAName: sA.itemName,
          itemBId: sB.itemId,
          itemBName: sB.itemName,
          pointPx: { x: midMm.x * pxPerMm, y: midMm.y * pxPerMm },
          pointMm: {
            x: Number(midMm.x.toFixed(1)),
            y: Number(midMm.y.toFixed(1)),
          },
          crossingAngleDeg: 0,
          overlapAreaMm2: 0,
          sharedCollinearLengthMm: 0,
          clearanceMm: Number(minDistMm.toFixed(2)),
          mtvVectorMm: {
            x: Number(((bridgeVecX / bridgeLen) * neededPush).toFixed(2)),
            y: Number(((bridgeVecY / bridgeLen) * neededPush).toFixed(2)),
          },
          highlightSegmentPathDPx:
            `M ${(closestPtA.x * pxPerMm).toFixed(1)} ${(closestPtA.y * pxPerMm).toFixed(1)} ` +
            `L ${(closestPtB.x * pxPerMm).toFixed(1)} ${(closestPtB.y * pxPerMm).toFixed(1)}`,
          overlapPolygonPx: [],
        });
      }
    }
  }

  const boxTopology = buildBoxTopologyStudyReport(shapes);

  // ---- Extended Negative-Space, Interlock, Offcut & Production Cognition ----
  const halfSheetWPx = (sheetWidthMm * pxPerMm) * 0.5;
  const halfSheetHPx = (sheetHeightMm * pxPerMm) * 0.5;

  const shapeBounds = shapes.map((s) => {
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity;
    for (const p of s.worldPolygonMm) {
      if (p.x < mnX) mnX = p.x;
      if (p.x > mxX) mxX = p.x;
      if (p.y < mnY) mnY = p.y;
      if (p.y > mxY) mxY = p.y;
    }
    const w = Number.isFinite(mnX) ? Math.max(1, mxX - mnX) : 0;
    const h = Number.isFinite(mnY) ? Math.max(1, mxY - mnY) : 0;
    return { shape: s, mnX, mxX, mnY, mxY, w, h };
  });

  // 1. Largest Reusable Rectangular Offcut outside occupied cluster
  let reusableOffcut: ReusableOffcutRect | null = null;
  if (shapeBounds.length > 0) {
    const clMinX = Math.max(-sheetWidthMm * 0.5, Math.min(...shapeBounds.map((b) => b.mnX)));
    const clMaxX = Math.min(sheetWidthMm * 0.5, Math.max(...shapeBounds.map((b) => b.mxX)));
    const clMinY = Math.max(-sheetHeightMm * 0.5, Math.min(...shapeBounds.map((b) => b.mnY)));
    const clMaxY = Math.min(sheetHeightMm * 0.5, Math.max(...shapeBounds.map((b) => b.mxY)));
    const gap = Math.max(2, kerfSafeProximityMm);

    const candidates: { labelAr: string; x1: number; y1: number; x2: number; y2: number }[] = [
      { labelAr: 'شريط يمين اللوح', x1: clMaxX + gap, y1: -sheetHeightMm * 0.5 + gap, x2: sheetWidthMm * 0.5 - gap, y2: sheetHeightMm * 0.5 - gap },
      { labelAr: 'شريط أسفل اللوح', x1: -sheetWidthMm * 0.5 + gap, y1: clMaxY + gap, x2: sheetWidthMm * 0.5 - gap, y2: sheetHeightMm * 0.5 - gap },
      { labelAr: 'شريط يسار اللوح', x1: -sheetWidthMm * 0.5 + gap, y1: -sheetHeightMm * 0.5 + gap, x2: clMinX - gap, y2: sheetHeightMm * 0.5 - gap },
      { labelAr: 'شريط أعلى اللوح', x1: -sheetWidthMm * 0.5 + gap, y1: -sheetHeightMm * 0.5 + gap, x2: sheetWidthMm * 0.5 - gap, y2: clMinY - gap },
    ];

    let bestArea = 0;
    for (const c of candidates) {
      const w = c.x2 - c.x1;
      const h = c.y2 - c.y1;
      if (w < 35 || h < 35) continue;
      const a = w * h;
      if (a > bestArea) {
        bestArea = a;
        reusableOffcut = {
          labelAr: c.labelAr,
          widthMm: Math.round(w),
          heightMm: Math.round(h),
          areaCm2: Math.round(a / 100),
          xPx: c.x1 * pxPerMm,
          yPx: c.y1 * pxPerMm,
          widthPx: w * pxPerMm,
          heightPx: h * pxPerMm,
        };
      }
    }
  }

  // 2. Concave Void Corridor Pockets & Candidate Small Pick Matching
  const smallPicks = shapeBounds.filter(
    (b) => b.shape.archetype === 'CUPCAKE_MINI_PICK' || b.shape.areaMm2 < 5200
  );
  const voidPockets: SheetVoidPocket[] = [];
  for (const host of shapeBounds) {
    if (voidPockets.length >= 6) break;
    const concaveWasteMm2 = host.shape.convexHullAreaMm2 - host.shape.areaMm2;
    const isTopperHost =
      host.shape.archetype === 'SINGLE_STICK_TOPPER' ||
      host.shape.archetype === 'DUAL_STICK_TOPPER' ||
      host.shape.solidityRatio < 0.78;
    if (!isTopperHost || concaveWasteMm2 < 1200) continue;

    const corridorW = Math.round(host.w * 0.34);
    const corridorH = Math.round(host.h * 0.42);
    if (corridorW < 18 || corridorH < 18) continue;

    const match = smallPicks.find(
      (pk) =>
        pk.shape.itemId !== host.shape.itemId &&
        Math.min(pk.w, pk.h) <= Math.max(corridorW, corridorH) * 1.15 &&
        pk.shape.areaMm2 <= corridorW * corridorH * 1.3
    );

    const cxPx = (host.mnX + host.w * 0.78) * pxPerMm;
    const cyPx = (host.mnY + host.h * 0.68) * pxPerMm;
    // Clamp inside sheet
    if (Math.abs(cxPx) > halfSheetWPx || Math.abs(cyPx) > halfSheetHPx) continue;

    voidPockets.push({
      id: `pocket_${host.shape.itemId}`,
      hostItemId: host.shape.itemId,
      hostItemName: host.shape.itemName,
      labelAr: `فراغ جانبي بجوار «${host.shape.itemName}»`,
      widthMm: corridorW,
      heightMm: corridorH,
      areaCm2: Math.round((corridorW * corridorH) / 100),
      centerPx: { x: cxPx, y: cyPx },
      widthPx: corridorW * pxPerMm,
      heightPx: corridorH * pxPerMm,
      recommendedCandidateId: match ? match.shape.itemId : null,
      recommendedCandidateName: match ? match.shape.itemName : null,
      recommendedAngleDeg: match ? (host.w > host.h ? 45 : 90) : null,
    });
  }

  // 3. Head-to-Toe (0° <-> 180°) Interlock Opportunities
  const interlockOpportunities: InterlockOpportunity[] = [];
  const topperShapes = shapeBounds.filter(
    (b) =>
      b.shape.archetype === 'SINGLE_STICK_TOPPER' ||
      b.shape.archetype === 'DUAL_STICK_TOPPER' ||
      (b.shape.solidityRatio < 0.76 && b.shape.areaMm2 >= 4800)
  );
  for (let i = 0; i < topperShapes.length && interlockOpportunities.length < 4; i++) {
    for (let j = i + 1; j < topperShapes.length && interlockOpportunities.length < 4; j++) {
      const a = topperShapes[i];
      const b = topperShapes[j];
      const isComplementaryStick =
        (a.shape.archetype === 'DUAL_STICK_TOPPER' && b.shape.archetype === 'SINGLE_STICK_TOPPER') ||
        (b.shape.archetype === 'DUAL_STICK_TOPPER' && a.shape.archetype === 'SINGLE_STICK_TOPPER');
      const isSimilarTopperPair =
        a.shape.archetype === b.shape.archetype && Math.abs(a.w - b.w) < 60;
      if (!isComplementaryStick && !isSimilarTopperPair) continue;

      const gain = isComplementaryStick ? 24 : 15;
      interlockOpportunities.push({
        id: `interlock_${a.shape.itemId}_${b.shape.itemId}`,
        itemAId: a.shape.itemId,
        itemAName: a.shape.itemName,
        itemBId: b.shape.itemId,
        itemBName: b.shape.itemName,
        suggestedRotationDeg: 180,
        estimatedGainPercent: gain,
        descriptionAr: isComplementaryStick
          ? `أدر «${b.shape.itemName}» بزاوية 180° ليدخل عمودها داخل فراغ «${a.shape.itemName}» وتوفّر ~${gain}% مساحة.`
          : `اعكس «${b.shape.itemName}» بزاوية 180° (رأساً لعقب) مع «${a.shape.itemName}» لتقليص العرض الكلي.`,
      });
    }
  }

  // 4. Cut-Order & Laser Job Production Forecast (Inside-First -> Small Picks -> Large Outer Contours)
  const totalPartsAreaMm2 = shapes.reduce((acc, s) => acc + s.areaMm2, 0);
  const totalConcaveWasteCm2 = Math.round(
    shapes.reduce((acc, s) => acc + Math.max(0, s.convexHullAreaMm2 - s.areaMm2), 0) / 100
  );
  const sheetAreaMm2 = Math.max(1, sheetWidthMm * sheetHeightMm);
  const sheetUtilizationPercent = Number(Math.min(100, (totalPartsAreaMm2 / sheetAreaMm2) * 100).toFixed(1));
  const totalCutLengthMm = Math.round(
    shapes.reduce(
      (acc, s) => acc + s.perimeterMm + s.innerHoleCount * Math.min(90, s.perimeterMm * 0.2),
      0
    ) - sharedCollinearKerfLengthMm
  );

  // Order: inner-hole parts first, then small picks, then medium, then largest outer contours
  const cutOrderPool = shapes.slice().sort((a, b) => {
    const score = (s: ShapeAlgebraicInvariants) =>
      (s.innerHoleCount > 0 ? -100000 : 0) + s.areaMm2;
    return score(a) - score(b);
  });

  // Nearest-neighbor rapid travel estimation
  let travelMm = 0;
  for (let i = 1; i < cutOrderPool.length; i++) {
    travelMm += Math.hypot(
      cutOrderPool[i].centroidMm.x - cutOrderPool[i - 1].centroidMm.x,
      cutOrderPool[i].centroidMm.y - cutOrderPool[i - 1].centroidMm.y
    );
  }
  const estimatedTravelDistanceMm = Math.round(travelMm);
  const laserDutyEfficiencyPercent = Math.round(
    (totalCutLengthMm / Math.max(1, totalCutLengthMm + estimatedTravelDistanceMm)) * 100
  );
  const cutSpeedMmPerSec = 18;
  const rapidSpeedMmPerSec = 280;
  const estimatedJobSeconds = Math.max(
    1,
    Math.round(totalCutLengthMm / cutSpeedMmPerSec + estimatedTravelDistanceMm / rapidSpeedMmPerSec)
  );
  const insideFirstReadyCount = shapes.filter((s) => s.innerHoleCount > 0).length;

  // 5. Data-Driven Actionable Arabic Insights
  const smartInsightsAr: string[] = [];
  if (criticalCrossingsCount > 0) {
    smartInsightsAr.push(`يوجد ${criticalCrossingsCount} تداخل/تقاطع حرج — استخدم الفصل الرياضي التلقائي قبل القص.`);
  } else {
    smartInsightsAr.push(`جميع المسارات خالية من التقاطعات الحرجة بنسبة سلامة عالية.`);
  }
  if (reusableOffcut) {
    smartInsightsAr.push(
      `أكبر فائض نظيف قابل لإعادة الاستخدام: ${reusableOffcut.widthMm}×${reusableOffcut.heightMm} مم (${reusableOffcut.areaCm2} cm²) في ${reusableOffcut.labelAr}.`
    );
  }
  if (interlockOpportunities.length > 0) {
    smartInsightsAr.push(
      `رُصدت ${interlockOpportunities.length} فرصة تعشيق رأساً لعقب (0°↔180°) لتقليل الهدر.`
    );
  }
  if (voidPockets.length > 0) {
    const matched = voidPockets.filter((p) => p.recommendedCandidateName).length;
    smartInsightsAr.push(
      matched > 0
        ? `رُصدت ${voidPockets.length} فراغات مقعرة بجوار الأعمدة، منها ${matched} يمكن تعبئتها بقطع صغيرة حالية.`
        : `رُصدت ${voidPockets.length} ممرات فارغة بجوار الأعمدة مناسبة لتغريسات ميني بزاوية 45°/90°.`
    );
  }
  if (boxTopology.detectedBoxPanelsCount >= 2) {
    smartInsightsAr.push(
      `تم التعرّف على ${boxTopology.detectedBoxPanelsCount} أوجه صندوق (سماكة ${boxTopology.consensusThicknessMm} مم، اكتمال ${boxTopology.closureCompletenessPercent}%).`
    );
  }
  if (sharedCollinearKerfLengthMm > 0) {
    smartInsightsAr.push(`قص مشترك فعّال بطول ${sharedCollinearKerfLengthMm} مم يوفر من زمن الليزر.`);
  }

  const penalty =
    criticalCrossingsCount * 22 +
    selfIntersectionsCount * 18 +
    thermalProximityCount * 6;
  const overallGeometricHealthPercent = Math.max(0, Math.min(100, 100 - penalty));

  const wsReport: WorkspaceGeometricCognitionReport = {
    timestampMs: Math.round(performance.now() - startTime),
    totalAnalyzedParts: shapes.length,
    shapes,
    intersections,
    boxTopology,
    criticalCrossingsCount,
    selfIntersectionsCount,
    sharedCollinearKerfLengthMm: Number(sharedCollinearKerfLengthMm.toFixed(1)),
    thermalProximityCount,
    totalOverlapAreaMm2,
    overallGeometricHealthPercent,
    voidPockets,
    reusableOffcut,
    interlockOpportunities,
    productionForecast: {
      totalCutLengthMm: Math.max(0, totalCutLengthMm),
      estimatedTravelDistanceMm,
      laserDutyEfficiencyPercent,
      estimatedJobSeconds,
      sheetUtilizationPercent,
      totalConcaveWasteCm2,
      recommendedCutOrderIds: cutOrderPool.map((s) => s.itemId),
      recommendedCutOrderLabelsAr: cutOrderPool.slice(0, 6).map((s) => s.itemName),
      insideFirstReadyCount,
    },
    smartInsightsAr,
  };
  if (workspaceCognitionCache.size >= MAX_WORKSPACE_COGNITION_CACHE) {
    const oldest = workspaceCognitionCache.keys().next().value;
    if (oldest !== undefined) workspaceCognitionCache.delete(oldest);
  }
  workspaceCognitionCache.set(wsKey, wsReport);
  return wsReport;
}

/**
 * Resolves all critical intersections and thermal proximity conflicts mathematically
 * by iteratively applying Separating Axis Minimum Translation Vectors (MTV) while clamping
 * parts inside the safe sheet boundary.
 */
export function resolveGeometricIntersectionsMathematically<
  T extends NestableItem & { flipX?: boolean; flipY?: boolean }
>(
  items: T[],
  sheetWidthMm = 1200,
  sheetHeightMm = 800,
  safeClearanceMm = 3.0
): {
  resolvedItems: T[];
  resolvedConflictsCount: number;
} {
  if (items.length <= 1) {
    return { resolvedItems: items, resolvedConflictsCount: 0 };
  }

  const pxPerMm = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);
  const halfSheetWPx = (sheetWidthMm * pxPerMm) * 0.5;
  const halfSheetHPx = (sheetHeightMm * pxPerMm) * 0.5;
  const marginPx = safeClearanceMm * pxPerMm;

  const itemIdSet = new Set(items.map((it) => it.id));
  const resolveParentId = (id: string): string => {
    if (itemIdSet.has(id)) return id;
    const stripped = id.replace(/(?:_part_\d+)+$/i, '');
    return itemIdSet.has(stripped) ? stripped : id;
  };

  let workingItems = items.map((it) => ({ ...it }));
  let totalResolved = 0;

  for (let iter = 0; iter < 14; iter++) {
    const report = performWorkspaceGeometricCognition(
      workingItems,
      sheetWidthMm,
      sheetHeightMm,
      safeClearanceMm
    );
    const actionableConflicts = report.intersections.filter(
      (ev) =>
        ev.classification === 'PROPER_CROSSING' ||
        ev.classification === 'CONTAINMENT_OVERLAP_SOLID' ||
        ev.classification === 'KERF_THERMAL_PROXIMITY'
    );

    if (actionableConflicts.length === 0) break;

    const deltaById = new Map<string, Point2D>();
    let appliedInPass = 0;
    const itemById = new Map(workingItems.map((it) => [it.id, it]));

    for (let cIdx = 0; cIdx < actionableConflicts.length; cIdx++) {
      const conflict = actionableConflicts[cIdx];
      const parentA = resolveParentId(conflict.itemAId);
      const parentB = resolveParentId(conflict.itemBId);
      if (parentA === parentB) continue;

      let vecX = conflict.mtvVectorMm.x;
      let vecY = conflict.mtvVectorMm.y;
      if (Math.abs(vecX) <= 0.05 && Math.abs(vecY) <= 0.05) {
        const itA = itemById.get(parentA);
        const itB = itemById.get(parentB);
        const dx = (itB?.x ?? 0) - (itA?.x ?? 0);
        const dy = (itB?.y ?? 0) - (itA?.y ?? 0);
        const dist = Math.hypot(dx, dy);
        const fallbackMag = Math.max(safeClearanceMm + 4, 8);
        if (dist > 0.5) {
          vecX = (dx / dist) * fallbackMag;
          vecY = (dy / dist) * fallbackMag;
        } else {
          const angle = ((iter * 1.17 + cIdx * 2.39996) % (Math.PI * 2));
          vecX = Math.cos(angle) * fallbackMag;
          vecY = Math.sin(angle) * fallbackMag;
        }
      }

      const pushXPx = vecX * pxPerMm * 0.65;
      const pushYPx = vecY * pxPerMm * 0.65;

      const curA = deltaById.get(parentA) || { x: 0, y: 0 };
      deltaById.set(parentA, { x: curA.x - pushXPx, y: curA.y - pushYPx });

      const curB = deltaById.get(parentB) || { x: 0, y: 0 };
      deltaById.set(parentB, { x: curB.x + pushXPx, y: curB.y + pushYPx });
      totalResolved++;
      appliedInPass++;
    }

    if (appliedInPass === 0) break;

    workingItems = workingItems.map((it) => {
      const d = deltaById.get(it.id);
      if (!d) return it;
      const isRot90 = Math.abs((it.rotation || 0) % 180) === 90;
      const sx = Math.abs(it.scaleX ?? it.scale ?? 1);
      const sy = Math.abs(it.scaleY ?? it.scale ?? 1);
      const effWPx = (isRot90 ? it.heightMm * sy : it.widthMm * sx) * pxPerMm;
      const effHPx = (isRot90 ? it.widthMm * sx : it.heightMm * sy) * pxPerMm;

      const minX = -halfSheetWPx + marginPx + effWPx * 0.5;
      const maxX = Math.max(minX, halfSheetWPx - marginPx - effWPx * 0.5);
      const minY = -halfSheetHPx + marginPx + effHPx * 0.5;
      const maxY = Math.max(minY, halfSheetHPx - marginPx - effHPx * 0.5);

      return {
        ...it,
        x: Math.round(Math.min(maxX, Math.max(minX, it.x + d.x)) * 10) / 10,
        y: Math.round(Math.min(maxY, Math.max(minY, it.y + d.y)) * 10) / 10,
      };
    });
  }

  return {
    resolvedItems: workingItems,
    resolvedConflictsCount: totalResolved,
  };
}
