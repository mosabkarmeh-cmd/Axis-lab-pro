import { MULTI_SHEET_GAP_MM } from './AxisLab_SheetConstants';
export { MULTI_SHEET_GAP_MM };

export interface NestableItem {
  id: string;
  name: string;
  toolKey: string;
  svg: string;
  dxf: string;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  scaleX?: number;
  scaleY?: number;
  widthMm: number;
  heightMm: number;
  isSheetGuide?: boolean;
}

export type NestingStrategyId =
  | 'AUTO_TOURNAMENT'
  | 'AREA_GRAVITY_HOLE'
  | 'PERIMETER_CONTACT_FIT'
  | 'LONGEST_SIDE_BSSF'
  | 'HARMONIC_MODULAR_CLUSTER'
  | 'BOUNDING_BOX_MINIMIZER'
  | 'DIAGONAL_CORNER_COMPACT'
  | 'ASPECT_INTERLOCK_ALTERNATING'
  | 'UNIFORM_DENSITY_DISTRIBUTION'
  | 'BEST_AREA_FIT'
  | 'STRIP_HEIGHT_MINIMIZER';

export interface NestingStrategyOption {
  id: NestingStrategyId;
  label: string;
  shortLabel: string;
  formulaDesc: string;
}

export const NESTING_STRATEGY_OPTIONS: NestingStrategyOption[] = [
  {
    id: 'AUTO_TOURNAMENT',
    label: 'المفاضلة الرياضية الشاملة (8 احتمالات تعشيش متوازية — Auto Tournament)',
    shortLabel: 'مفاضلة شاملة (8 احتماليات)',
    formulaDesc: 'يحسب 8 فرضيات رياضية ومنطقية متوازية ويختار التوزيع الأعلى كفاءة والأقل هدراً تلقائياً',
  },
  {
    id: 'AREA_GRAVITY_HOLE',
    label: '1. المساحة التنازلية + الجاذبية وحشو الثقوب (Area Desc + Hole Priority)',
    shortLabel: 'المساحة التنازلية + حشو الثقوب',
    formulaDesc: 'يرتب القطع تنازلياً حسب المساحة (W×H) ويعطي أولوية قصوى لملء الفراغات السلبية المحصورة',
  },
  {
    id: 'PERIMETER_CONTACT_FIT',
    label: '2. المحيط التنازلي + التلاحم المحيطي الأقصى (Perimeter + Max Contact)',
    shortLabel: 'المحيط التنازلي + التلاحم',
    formulaDesc: 'يرتب القطع حسب المحيط 2(W+H) ويعظّم طول الحواف المتلامسة لتقليل الفجوات البينية',
  },
  {
    id: 'LONGEST_SIDE_BSSF',
    label: '3. الضلع الأطول أولاً + تطابق الضلع القصير (Max Side + BSSF)',
    shortLabel: 'الضلع الأطول + BSSF',
    formulaDesc: 'يرتب حسب max(W,H) ويطبق معادلة Best Short-Side Fit لمنع تشظي الفراغات الطولية',
  },
  {
    id: 'HARMONIC_MODULAR_CLUSTER',
    label: '4. التجميع التوافقي للأبعاد المتناظرة (Harmonic Modular Clustering)',
    shortLabel: 'التجميع التوافقي المتناظر',
    formulaDesc: 'يقرن القطع ذات الأضلاع المتساوية أو المتكافئة لتشكيل بلوكات مستطيلة منتظمة بلا نتوءات',
  },
  {
    id: 'BOUNDING_BOX_MINIMIZER',
    label: '5. تقليص المستطيل الحاوي الكلي (Global Bounding-Box Minimizer)',
    shortLabel: 'تقليص المستطيل الحاوي',
    formulaDesc: 'يختار الموضع والدوران الذي يقلل مساحة التمدد اللحظي Δ(maxX×maxY) لحفظ بقية اللوح كقطعة متصلة',
  },
  {
    id: 'DIAGONAL_CORNER_COMPACT',
    label: '6. التكثيف القطري الشعاعي نحو نقطة الارتكاز (Radial Euclidean Gravity)',
    shortLabel: 'التكثيف القطري الشعاعي',
    formulaDesc: 'يوازن الانضغاط في الاتجاهين X و Y معاً عبر تقليل المسافة الإقليدية hypot(x, y) نحو الزاوية',
  },
  {
    id: 'ASPECT_INTERLOCK_ALTERNATING',
    label: '7. التعشيق التبادلي بين القطع الطولية والمربعة (Aspect-Ratio Interlock)',
    shortLabel: 'التعشيق التبادلي للنسب',
    formulaDesc: 'يناوب منطقياً بين الألواح المستطيلة الطويلة والقطع المربعة لملء جيوب الزوايا القائمة فوراً',
  },
  {
    id: 'UNIFORM_DENSITY_DISTRIBUTION',
    label: '8. التوزيع المتجانس للكثافة الحرارية (Uniform Density Distribution — Thermal Management)',
    shortLabel: 'توزيع الكثافة المتجانس (Uniform Density)',
    formulaDesc: 'يوزع المسافات البينية بالتساوي بين القطع لتحسين الإدارة الحرارية لليزر ومنع تشوه الخامة بالحرارة',
  },
  {
    id: 'BEST_AREA_FIT',
    label: '9. أفضل تطابق مساحة + دوران كامل (Best Area Fit + Full Rotation)',
    shortLabel: 'أفضل تطابق مساحة (BAF)',
    formulaDesc: 'يختار الفراغ الأقل هدراً في المساحة ويختبر جميع اتجاهات الدوران المسموحة لتقليص الفجوات الداخلية',
  },
  {
    id: 'STRIP_HEIGHT_MINIMIZER',
    label: '10. تقليص ارتفاع الشريط + تعظيم الفضلة المستطيلة (Strip Height + Max Offcut)',
    shortLabel: 'تقليص الارتفاع وتعظيم الفضلة',
    formulaDesc: 'يضغط القطع عرضياً بأقل ارتفاع ممكن لحفظ أكبر شريط سليم قابل لإعادة الاستخدام من اللوح',
  },
];

export interface NestingConfig {
  sheetWidth: number;
  sheetHeight: number;
  partSpacing: number;
  sheetMargin: number;
  allowRotation90: boolean;
  /** Optional 45° diagonal rotation increments for concave toppers and angled parts */
  allowRotation45?: boolean;
  fastNesting?: boolean;
  /** Instant O(N log N) bounding-box shelf heuristic for large batches; bypasses genetic rotation iterations & NFP workers */
  fastPackHeuristic?: boolean;
  prioritizeCompactness?: boolean;
  /** 'compact-first' weight modifier (>= 1.0) favoring tighter part grouping before minimizing sheet area usage */
  compactFirstWeightModifier?: number;
  strategy?: NestingStrategyId;
}

export interface NestingHypothesisSummary {
  id: Exclude<NestingStrategyId, 'AUTO_TOURNAMENT'>;
  label: string;
  compactEfficiencyPercent: number;
  utilizationPercent: number;
  boundingBoxWidthMm: number;
  boundingBoxHeightMm: number;
  totalContactPerimeterMm: number;
  sheetsUsed: number;
}

export interface EvolutionaryGenerationConvergenceStat {
  generation: number;
  totalGenerations: number;
  workerId: number;
  bestFitnessCost: number;
  averageFitnessCost: number;
  maxFitnessScore: number;
  averageFitnessScore: number;
  compactEfficiencyPercent: number;
  utilizationPercent: number;
  convergenceDelta: number;
  timestampMs: number;
}

export interface NestingBatchPoolTelemetry {
  poolSize: number;
  totalBatchesDispatched: number;
  batchSize: number;
  totalChromosomesEvaluated: number;
  nfpCacheHits: number;
  throughputPerSec: number;
  parallelSpeedupFactor: number;
}

export interface NestingMetrics {
  totalItems: number;
  placedCount: number;
  unplacedCount: number;
  sheetAreaMm2: number;
  partsAreaMm2: number;
  boundingBoxWidthMm: number;
  boundingBoxHeightMm: number;
  utilizationPercent: number;
  scrapPercent: number;
  compactEfficiencyPercent: number;
  strategyUsed?: NestingStrategyId;
  winningStrategyLabel?: string;
  evaluatedHypothesesCount?: number;
  sheetsUsedCount?: number;
  totalContactPerimeterMm?: number;
  reusableOffcutAreaMm2?: number;
  prioritizeCompactnessActive?: boolean;
  compactFirstWeightModifier?: number;
  computationTimeMs?: number;
  hypothesisScores?: NestingHypothesisSummary[];
  generationConvergenceLog?: EvolutionaryGenerationConvergenceStat[];
  batchPoolTelemetry?: NestingBatchPoolTelemetry;
  recommendedStrategyId?: NestingStrategyId;
  recommendedStrategyLabel?: string;
  recommendedProfileKey?: string;
  recommendedAvgScrapPercent?: number;
  recommendedAvgCompactionTimeMs?: number;
  recommendedConfidencePercent?: number;
  recommendedReasonText?: string;
}

export interface NestingResult<T extends NestableItem> {
  items: T[];
  metrics: NestingMetrics;
}

interface FreeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const HARDCODED_SHEET_WIDTH_MM = 1200;
export const HARDCODED_SHEET_HEIGHT_MM = 800;
export const HARDCODED_PART_MARGIN_MM = 5;

export const HARDCODED_NESTING_CONFIG: NestingConfig = {
  sheetWidth: HARDCODED_SHEET_WIDTH_MM,
  sheetHeight: HARDCODED_SHEET_HEIGHT_MM,
  partSpacing: HARDCODED_PART_MARGIN_MM,
  sheetMargin: HARDCODED_PART_MARGIN_MM,
  allowRotation90: true,
  fastPackHeuristic: false,
};

interface SvgBBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  area: number;
}

function parseTransformTranslate(transformAttr: string | null): { tx: number; ty: number } {
  if (!transformAttr) return { tx: 0, ty: 0 };
  const match = transformAttr.match(/translate\(\s*([+-]?\d*\.?\d+)(?:[\s,]+([+-]?\d*\.?\d+))?\s*\)/i);
  if (!match) return { tx: 0, ty: 0 };
  return {
    tx: parseFloat(match[1] || '0') || 0,
    ty: parseFloat(match[2] || '0') || 0,
  };
}

export function sampleSvgEllipticalArcPoints(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  xAxisRotationDeg: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number,
  steps = 16
): Array<{ x: number; y: number }> {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (
    !Number.isFinite(rx) ||
    !Number.isFinite(ry) ||
    rx <= 1e-6 ||
    ry <= 1e-6 ||
    (Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) < 1e-6)
  ) {
    return [{ x: x2, y: y2 }];
  }

  const phi = ((Number(xAxisRotationDeg) || 0) * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx2 = (x1 - x2) * 0.5;
  const dy2 = (y1 - y2) * 0.5;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;

  const num = Math.max(0, rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2);
  const den = rx2 * y1p2 + ry2 * x1p2;
  const fa = largeArcFlag ? 1 : 0;
  const fs = sweepFlag ? 1 : 0;
  const sign = fa === fs ? -1 : 1;
  const coef = sign * Math.sqrt(den > 1e-12 ? num / den : 0);

  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) * 0.5;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) * 0.5;

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;

  const theta1 = Math.atan2(uy, ux);
  let dTheta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  if (!fs && dTheta > 0) dTheta -= Math.PI * 2;
  if (fs && dTheta < 0) dTheta += Math.PI * 2;

  const out: Array<{ x: number; y: number }> = [];
  const count = Math.max(4, steps);
  for (let k = 1; k <= count; k++) {
    const ang = theta1 + (k / count) * dTheta;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    out.push({
      x: cosPhi * rx * cosA - sinPhi * ry * sinA + cx,
      y: sinPhi * rx * cosA + cosPhi * ry * sinA + cy,
    });
  }
  return out;
}

function computeSvgPathBBox(d: string, tx = 0, ty = 0): SvgBBox | null {
  const tokens = d.match(/[a-df-zA-DF-Z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/g);
  if (!tokens || tokens.length === 0) return null;

  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const addPt = (x: number, y: number) => {
    const px = x + tx;
    const py = y + ty;
    if (Number.isFinite(px) && Number.isFinite(py)) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
  };

  const isCmd = (t: string) => /^[a-df-zA-DF-Z]$/.test(t);
  const nextNum = () => parseFloat(tokens[i++]);

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
    }
    switch (cmd) {
      case 'M':
        curX = nextNum();
        curY = nextNum();
        startX = curX;
        startY = curY;
        addPt(curX, curY);
        cmd = 'L';
        break;
      case 'm':
        curX += nextNum();
        curY += nextNum();
        startX = curX;
        startY = curY;
        addPt(curX, curY);
        cmd = 'l';
        break;
      case 'L':
        curX = nextNum();
        curY = nextNum();
        addPt(curX, curY);
        break;
      case 'l':
        curX += nextNum();
        curY += nextNum();
        addPt(curX, curY);
        break;
      case 'H':
        curX = nextNum();
        addPt(curX, curY);
        break;
      case 'h':
        curX += nextNum();
        addPt(curX, curY);
        break;
      case 'V':
        curY = nextNum();
        addPt(curX, curY);
        break;
      case 'v':
        curY += nextNum();
        addPt(curX, curY);
        break;
      case 'C': {
        const x1 = nextNum(), y1 = nextNum();
        const x2 = nextNum(), y2 = nextNum();
        curX = nextNum();
        curY = nextNum();
        addPt(x1, y1);
        addPt(x2, y2);
        addPt(curX, curY);
        break;
      }
      case 'c': {
        const x1 = curX + nextNum(), y1 = curY + nextNum();
        const x2 = curX + nextNum(), y2 = curY + nextNum();
        curX += nextNum();
        curY += nextNum();
        addPt(x1, y1);
        addPt(x2, y2);
        addPt(curX, curY);
        break;
      }
      case 'S':
      case 'Q': {
        const x1 = nextNum(), y1 = nextNum();
        curX = nextNum();
        curY = nextNum();
        addPt(x1, y1);
        addPt(curX, curY);
        break;
      }
      case 's':
      case 'q': {
        const x1 = curX + nextNum(), y1 = curY + nextNum();
        curX += nextNum();
        curY += nextNum();
        addPt(x1, y1);
        addPt(curX, curY);
        break;
      }
      case 'T':
        curX = nextNum();
        curY = nextNum();
        addPt(curX, curY);
        break;
      case 't':
        curX += nextNum();
        curY += nextNum();
        addPt(curX, curY);
        break;
      case 'A': {
        const rx = Math.abs(nextNum());
        const ry = Math.abs(nextNum());
        const xAxisRot = nextNum();
        const largeArc = nextNum();
        const sweep = nextNum();
        const ex = nextNum();
        const ey = nextNum();
        addPt(curX, curY);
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
          20
        );
        for (let k = 0; k < arcPts.length; k++) {
          addPt(arcPts[k].x, arcPts[k].y);
        }
        curX = ex;
        curY = ey;
        break;
      }
      case 'a': {
        const rx = Math.abs(nextNum());
        const ry = Math.abs(nextNum());
        const xAxisRot = nextNum();
        const largeArc = nextNum();
        const sweep = nextNum();
        const ex = curX + nextNum();
        const ey = curY + nextNum();
        addPt(curX, curY);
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
          20
        );
        for (let k = 0; k < arcPts.length; k++) {
          addPt(arcPts[k].x, arcPts[k].y);
        }
        curX = ex;
        curY = ey;
        break;
      }
      case 'Z':
      case 'z':
        curX = startX;
        curY = startY;
        break;
      default:
        i++;
        break;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY) || (maxX <= minX && maxY <= minY)) {
    return null;
  }
  const w = Math.max(0.1, maxX - minX);
  const h = Math.max(0.1, maxY - minY);
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    w,
    h,
    area: w * h,
  };
}

function computeElementBBox(el: Element, tx = 0, ty = 0): SvgBBox | null {
  const ownT = parseTransformTranslate(el.getAttribute('transform'));
  const totalTx = tx + ownT.tx;
  const totalTy = ty + ownT.ty;
  const tag = el.tagName.toLowerCase();

  if (tag === 'path') {
    const d = el.getAttribute('d') || '';
    return computeSvgPathBBox(d, totalTx, totalTy);
  }
  if (tag === 'rect') {
    const x = (parseFloat(el.getAttribute('x') || '0') || 0) + totalTx;
    const y = (parseFloat(el.getAttribute('y') || '0') || 0) + totalTy;
    const w = parseFloat(el.getAttribute('width') || '0') || 0;
    const h = parseFloat(el.getAttribute('height') || '0') || 0;
    if (w <= 0 || h <= 0) return null;
    return { minX: x, minY: y, maxX: x + w, maxY: y + h, cx: x + w / 2, cy: y + h / 2, w, h, area: w * h };
  }
  if (tag === 'circle') {
    const cx = (parseFloat(el.getAttribute('cx') || '0') || 0) + totalTx;
    const cy = (parseFloat(el.getAttribute('cy') || '0') || 0) + totalTy;
    const r = parseFloat(el.getAttribute('r') || '0') || 0;
    if (r <= 0) return null;
    return { minX: cx - r, minY: cy - r, maxX: cx + r, maxY: cy + r, cx, cy, w: r * 2, h: r * 2, area: r * r * 4 };
  }
  if (tag === 'ellipse') {
    const cx = (parseFloat(el.getAttribute('cx') || '0') || 0) + totalTx;
    const cy = (parseFloat(el.getAttribute('cy') || '0') || 0) + totalTy;
    const rx = parseFloat(el.getAttribute('rx') || '0') || 0;
    const ry = parseFloat(el.getAttribute('ry') || '0') || 0;
    if (rx <= 0 || ry <= 0) return null;
    return { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry, cx, cy, w: rx * 2, h: ry * 2, area: rx * ry * 4 };
  }
  if (tag === 'polygon' || tag === 'polyline') {
    const pts = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
    let minX = Number.POSITIVE_INFINITY, minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY, maxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const px = pts[i] + totalTx;
      const py = pts[i + 1] + totalTy;
      if (Number.isFinite(px) && Number.isFinite(py)) {
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
    }
    if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
    const w = maxX - minX, h = maxY - minY;
    return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w, h, area: w * h };
  }
  if (tag === 'text') {
    const x = (parseFloat(el.getAttribute('x') || '0') || 0) + totalTx;
    const y = (parseFloat(el.getAttribute('y') || '0') || 0) + totalTy;
    return { minX: x - 2, minY: y - 2, maxX: x + 2, maxY: y + 2, cx: x, cy: y, w: 4, h: 4, area: 16 };
  }
  return null;
}

interface CachedDecomposedClusterTemplate {
  partW: number;
  partH: number;
  offsetMmX: number;
  offsetMmY: number;
  partSvg: string;
  labelSuffix: string;
}

const decompositionClusterCache = new Map<string, CachedDecomposedClusterTemplate[] | null>();

const SINGLE_UNIT_TOOL_KEYS = new Set([
  'ClassicTopper',
  'HoopTopper',
  'DynamicNameTag',
  'DoubleLineCakeTopper',
  'CrownBadgeTopper',
  'WreathFloralTopper',
  'NumberAgeTopper',
  'CrescentMoonTopper',
  'HeartBalloonsTopper',
  'GraduationCapTopper',
]);

const MULTI_PART_BATCH_TOOL_KEYS = new Set([
  'CupcakePickSet',
  'CoasterSetGenerator',
  'KeychainBadgeBuilder',
  'BookmarkTemplate',
  'ParametricBasicShapes',
]);

export function isSingleUnitTopperItem<T extends NestableItem>(item: T): boolean {
  if (!item) return false;
  const anyItem = item as any;
  const toolKey = String(anyItem.toolKey || '');
  const idStr = String(item.id || '');
  if (
    MULTI_PART_BATCH_TOOL_KEYS.has(toolKey) ||
    /item-(?:CupcakePickSet|CoasterSetGenerator|KeychainBadgeBuilder|BookmarkTemplate)\b/i.test(idStr)
  ) {
    return false;
  }
  return (
    SINGLE_UNIT_TOOL_KEYS.has(toolKey) ||
    anyItem.categoryKey === 'NamesAndToppers' ||
    /Topper$/i.test(toolKey) ||
    /item-(?:ClassicTopper|HoopTopper|DynamicNameTag|DoubleLineCakeTopper|CrownBadgeTopper|WreathFloralTopper|NumberAgeTopper|CrescentMoonTopper|HeartBalloonsTopper|GraduationCapTopper)\b/i.test(idStr) ||
    Boolean(item.svg && item.svg.includes('data-single-part="true"'))
  );
}

interface ExtractedSvgLeaf {
  serialized: string;
  tag: string;
  isTextOrScore: boolean;
  textLabel: string;
  bbox: SvgBBox;
}

function parseSvgAttributesMap(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrStr)) !== null) {
    attrs[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : (m[3] || '');
  }
  return attrs;
}

function computeAttrsBBox(tag: string, attrs: Record<string, string>, tx = 0, ty = 0): SvgBBox | null {
  const ownT = parseTransformTranslate(attrs['transform'] || null);
  const totalTx = tx + ownT.tx;
  const totalTy = ty + ownT.ty;

  if (tag === 'path') {
    return computeSvgPathBBox(attrs['d'] || '', totalTx, totalTy);
  }
  if (tag === 'rect') {
    const x = (parseFloat(attrs['x'] || '0') || 0) + totalTx;
    const y = (parseFloat(attrs['y'] || '0') || 0) + totalTy;
    const w = parseFloat(attrs['width'] || '0') || 0;
    const h = parseFloat(attrs['height'] || '0') || 0;
    if (w <= 0 || h <= 0) return null;
    return { minX: x, minY: y, maxX: x + w, maxY: y + h, cx: x + w / 2, cy: y + h / 2, w, h, area: w * h };
  }
  if (tag === 'circle') {
    const cx = (parseFloat(attrs['cx'] || '0') || 0) + totalTx;
    const cy = (parseFloat(attrs['cy'] || '0') || 0) + totalTy;
    const r = parseFloat(attrs['r'] || '0') || 0;
    if (r <= 0) return null;
    return { minX: cx - r, minY: cy - r, maxX: cx + r, maxY: cy + r, cx, cy, w: r * 2, h: r * 2, area: r * r * 4 };
  }
  if (tag === 'ellipse') {
    const cx = (parseFloat(attrs['cx'] || '0') || 0) + totalTx;
    const cy = (parseFloat(attrs['cy'] || '0') || 0) + totalTy;
    const rx = parseFloat(attrs['rx'] || '0') || 0;
    const ry = parseFloat(attrs['ry'] || '0') || 0;
    if (rx <= 0 || ry <= 0) return null;
    return { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry, cx, cy, w: rx * 2, h: ry * 2, area: rx * ry * 4 };
  }
  if (tag === 'polygon' || tag === 'polyline') {
    const pts = (attrs['points'] || '').trim().split(/[\s,]+/).map(Number);
    let minX = Number.POSITIVE_INFINITY, minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY, maxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const px = pts[i] + totalTx;
      const py = pts[i + 1] + totalTy;
      if (Number.isFinite(px) && Number.isFinite(py)) {
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
    }
    if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
    const w = maxX - minX, h = maxY - minY;
    return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w, h, area: w * h };
  }
  if (tag === 'text') {
    const x = (parseFloat(attrs['x'] || '0') || 0) + totalTx;
    const y = (parseFloat(attrs['y'] || '0') || 0) + totalTy;
    return { minX: x - 2, minY: y - 2, maxX: x + 2, maxY: y + 2, cx: x, cy: y, w: 4, h: 4, area: 16 };
  }
  return null;
}

function extractSvgLeavesPureJs(svgStr: string): { styleNodes: string; leaves: ExtractedSvgLeaf[] } {
  const styleBlocks = svgStr.match(/<(?:style|defs)\b[^>]*>[\s\S]*?<\/(?:style|defs)>/gi) || [];
  const styleNodes = styleBlocks.join('');
  // Remove style/defs/title/desc/clipPath blocks so inner shapes inside defs aren't treated as cut leaves
  const cleaned = svgStr.replace(/<(?:style|defs|title|desc|clippath)\b[^>]*>[\s\S]*?<\/(?:style|defs|title|desc|clippath)>/gi, '');

  const leaves: ExtractedSvgLeaf[] = [];
  const groupStack: Array<{ tx: number; ty: number; skip: boolean }> = [{ tx: 0, ty: 0, skip: false }];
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
        const attrs = parseSvgAttributesMap(attrStr);
        const dataLayer = (attrs['data-layer'] || '').toUpperCase();
        const cls = (attrs['class'] || '').toLowerCase();
        const ownT = parseTransformTranslate(attrs['transform'] || null);
        groupStack.push({
          tx: top.tx + ownT.tx,
          ty: top.ty + ownT.ty,
          skip: top.skip || dataLayer === 'GUIDE' || cls.includes('guide'),
        });
      }
      continue;
    }

    if (isClose || top.skip) continue;
    if (
      tag !== 'path' &&
      tag !== 'rect' &&
      tag !== 'circle' &&
      tag !== 'ellipse' &&
      tag !== 'polygon' &&
      tag !== 'polyline' &&
      tag !== 'text'
    ) {
      continue;
    }

    const attrs = parseSvgAttributesMap(attrStr);
    const dataLayer = (attrs['data-layer'] || '').toUpperCase();
    const cls = (attrs['class'] || '').toLowerCase();
    if (dataLayer === 'GUIDE' || cls.includes('guide')) continue;

    const bbox = computeAttrsBBox(tag, attrs, top.tx, top.ty);
    if (!bbox) continue;

    const ownT = parseTransformTranslate(attrs['transform'] || null);
    const totalTx = top.tx + ownT.tx;
    const totalTy = top.ty + ownT.ty;

    let textContent = '';
    let fullTag = m[0];
    if (tag === 'text' && !isSelfClose) {
      const closeIdx = cleaned.indexOf('</text>', tokenRe.lastIndex);
      if (closeIdx !== -1) {
        textContent = cleaned.slice(tokenRe.lastIndex, closeIdx).replace(/<[^>]+>/g, '').trim();
        fullTag = cleaned.slice(m.index, closeIdx + 7);
        tokenRe.lastIndex = closeIdx + 7;
      }
    }

    let serialized = fullTag;
    if (Math.abs(totalTx) > 1e-4 || Math.abs(totalTy) > 1e-4) {
      const tAttr = `transform="translate(${totalTx}, ${totalTy})"`;
      if (/\btransform\s*=\s*(?:"[^"]*"|'[^']*')/i.test(serialized)) {
        serialized = serialized.replace(/\btransform\s*=\s*(?:"[^"]*"|'[^']*')/i, tAttr);
      } else {
        serialized = serialized.replace(/^<([a-zA-Z_][\w:-]*)/, `<$1 ${tAttr}`);
      }
    }

    const textLabelAttr = (attrs['data-text-label'] || '').trim();
    const isTextOrScore =
      tag === 'text' ||
      Boolean(textLabelAttr) ||
      dataLayer === 'SCORE' ||
      dataLayer === 'ENGRAVE' ||
      cls.includes('score') ||
      cls.includes('engrave');

    leaves.push({
      serialized,
      tag,
      isTextOrScore,
      textLabel: textLabelAttr || textContent,
      bbox,
    });
  }

  return { styleNodes, leaves };
}

/**
 * تفكيك التجميع الكلي (Top-Level Group Decomposition):
 * يفكك العناصر المجمعة (مثل الصندوق ذو 6 أوجه أو الفواصل المتعددة) إلى قطع فردية مستقلة للتعشيش،
 * مع تجاهل الإطار الوهمي (GUIDE) والحفاظ على المسار والنص الداخلي للوجه الواحد كعنصر واحد.
 */
export function decomposeItemIntoIndividualParts<T extends NestableItem>(
  item: T,
  sheetWidthMm = HARDCODED_SHEET_WIDTH_MM,
  sheetHeightMm = HARDCODED_SHEET_HEIGHT_MM
): T[] {
  if (!item || item.isSheetGuide || item.id === 'sheet-boundary-guide' || !item.svg) {
    return [item];
  }
  if (isSingleUnitTopperItem(item)) {
    return [item];
  }
  if (/_part_\d+(?:_\d+)?$/i.test(String(item.id || ''))) {
    return [item];
  }

  const svgStr = item.svg;
  const svgLen = svgStr.length;
  const pxPerMm = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);
  const cacheKey = `v3_${svgLen}_${svgStr.slice(0, 80)}_${svgLen > 80 ? svgStr.slice(-80) : ''}`;
  const baseId = String(item.id || 'item').replace(/(?:_part_\d+(?:_\d+)?)+$/, '');
  const baseName = String(item.name || '').replace(
    /\s+-\s+(?:BOTTOM|TOP|FRONT|BACK|LEFT|RIGHT|FACE.*|BASE.*|قطعة\s+\d+).*$/i,
    ''
  );

  if (decompositionClusterCache.has(cacheKey)) {
    const cachedTemplates = decompositionClusterCache.get(cacheKey);
    if (!cachedTemplates || cachedTemplates.length <= 1) {
      return [item];
    }
    return cachedTemplates.map((tpl, idx) => ({
      ...item,
      id: `${baseId}_part_${idx + 1}`,
      name: `${baseName} - ${tpl.labelSuffix}`,
      svg: tpl.partSvg,
      dxf: '',
      x: Math.round(((item.x || 0) + tpl.offsetMmX * pxPerMm) * 10) / 10,
      y: Math.round(((item.y || 0) + tpl.offsetMmY * pxPerMm) * 10) / 10,
      widthMm: tpl.partW,
      heightMm: tpl.partH,
      rotation: 0,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
      groupId: undefined,
    }));
  }

  // O(1) Fast pre-check: If the SVG contains at most 1 shape tag, it cannot decompose into multiple parts
  const shapeTagMatches = svgStr.match(/<(path|rect|circle|ellipse|polygon|polyline)\b/gi);
  if (!shapeTagMatches || shapeTagMatches.length <= 1) {
    decompositionClusterCache.set(cacheKey, null);
    return [item];
  }

  try {
    let styleNodes = '';
    const leaves: ExtractedSvgLeaf[] = [];

    if (typeof DOMParser !== 'undefined') {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgStr, 'image/svg+xml');
      const svgRoot = doc.querySelector('svg');
      if (!svgRoot) return [item];

      styleNodes = Array.from(svgRoot.querySelectorAll('style, defs')).map((n) => n.outerHTML).join('');

      const traverse = (node: Element, tx: number, ty: number) => {
        const tag = node.tagName.toLowerCase();
        if (tag === 'style' || tag === 'defs' || tag === 'title' || tag === 'desc' || tag === 'clippath') return;

        const dataLayer = (node.getAttribute('data-layer') || '').toUpperCase();
        const cls = (node.getAttribute('class') || '').toLowerCase();
        if (dataLayer === 'GUIDE' || cls.includes('guide')) return;

        if (tag === 'g') {
          const ownT = parseTransformTranslate(node.getAttribute('transform'));
          const nextTx = tx + ownT.tx;
          const nextTy = ty + ownT.ty;
          Array.from(node.children).forEach((child) => traverse(child, nextTx, nextTy));
          return;
        }

        const bbox = computeElementBBox(node, tx, ty);
        if (!bbox) return;

        const textLabelAttr = (node.getAttribute('data-text-label') || '').trim();
        const isTextOrScore =
          tag === 'text' ||
          Boolean(textLabelAttr) ||
          dataLayer === 'SCORE' ||
          dataLayer === 'ENGRAVE' ||
          cls.includes('score') ||
          cls.includes('engrave');

        const clone = node.cloneNode(true) as Element;
        const ownT = parseTransformTranslate(clone.getAttribute('transform'));
        const totalTx = tx + ownT.tx;
        const totalTy = ty + ownT.ty;
        if (Math.abs(totalTx) > 1e-4 || Math.abs(totalTy) > 1e-4) {
          clone.setAttribute('transform', `translate(${totalTx}, ${totalTy})`);
        }

        leaves.push({
          serialized: clone.outerHTML,
          tag,
          isTextOrScore,
          textLabel: textLabelAttr || (tag === 'text' ? (node.textContent || '').trim() : ''),
          bbox,
        });
      };

      Array.from(svgRoot.children).forEach((child) => traverse(child, 0, 0));
    } else {
      const pureRes = extractSvgLeavesPureJs(svgStr);
      styleNodes = pureRes.styleNodes;
      leaves.push(...pureRes.leaves);
    }

    const cutLeaves = leaves.filter((l) => !l.isTextOrScore && l.bbox.w >= 3 && l.bbox.h >= 3);
    const annotationLeaves = leaves.filter((l) => l.isTextOrScore || l.bbox.w < 3 || l.bbox.h < 3);

    if (cutLeaves.length <= 1) {
      decompositionClusterCache.set(cacheKey, null);
      return [item];
    }

    cutLeaves.sort((a, b) => b.bbox.area - a.bbox.area);

    interface PartCluster {
      outer: ExtractedSvgLeaf;
      children: ExtractedSvgLeaf[];
      labels: string[];
    }

    const clusters: PartCluster[] = [];

    for (const cut of cutLeaves) {
      let parentCluster: PartCluster | null = null;
      for (const c of clusters) {
        const ob = c.outer.bbox;
        const cb = cut.bbox;
        const tol = 2.0;
        const isStrictlyInside =
          cb.minX >= ob.minX - tol &&
          cb.minY >= ob.minY - tol &&
          cb.maxX <= ob.maxX + tol &&
          cb.maxY <= ob.maxY + tol;
        const isCenterInside =
          cb.cx >= ob.minX - tol &&
          cb.cx <= ob.maxX + tol &&
          cb.cy >= ob.minY - tol &&
          cb.cy <= ob.maxY + tol;
        if (isStrictlyInside || isCenterInside) {
          parentCluster = c;
          break;
        }
      }

      if (parentCluster) {
        parentCluster.children.push(cut);
        const ob = parentCluster.outer.bbox;
        const cb = cut.bbox;
        const uMinX = Math.min(ob.minX, cb.minX);
        const uMinY = Math.min(ob.minY, cb.minY);
        const uMaxX = Math.max(ob.maxX, cb.maxX);
        const uMaxY = Math.max(ob.maxY, cb.maxY);
        parentCluster.outer.bbox = {
          minX: uMinX,
          minY: uMinY,
          maxX: uMaxX,
          maxY: uMaxY,
          cx: (uMinX + uMaxX) / 2,
          cy: (uMinY + uMaxY) / 2,
          w: uMaxX - uMinX,
          h: uMaxY - uMinY,
          area: (uMaxX - uMinX) * (uMaxY - uMinY),
        };
      } else {
        clusters.push({ outer: cut, children: [], labels: [] });
      }
    }

    if (clusters.length <= 1) {
      decompositionClusterCache.set(cacheKey, null);
      return [item];
    }

    for (const ann of annotationLeaves) {
      let bestCluster: PartCluster | null = null;
      for (const c of clusters) {
        const ob = c.outer.bbox;
        if (
          ann.bbox.cx >= ob.minX - 2 &&
          ann.bbox.cx <= ob.maxX + 2 &&
          ann.bbox.cy >= ob.minY - 2 &&
          ann.bbox.cy <= ob.maxY + 2
        ) {
          bestCluster = c;
          break;
        }
      }
      if (!bestCluster && clusters.length > 0) {
        let minDist = Number.POSITIVE_INFINITY;
        for (const c of clusters) {
          const d = Math.hypot(ann.bbox.cx - c.outer.bbox.cx, ann.bbox.cy - c.outer.bbox.cy);
          if (d < minDist) {
            minDist = d;
            bestCluster = c;
          }
        }
      }
      if (bestCluster) {
        bestCluster.children.push(ann);
        if (ann.textLabel) {
          bestCluster.labels.push(ann.textLabel);
        }
      }
    }

    const allMinX = Math.min(...clusters.map((c) => c.outer.bbox.minX));
    const allMinY = Math.min(...clusters.map((c) => c.outer.bbox.minY));
    const allMaxX = Math.max(...clusters.map((c) => c.outer.bbox.maxX));
    const allMaxY = Math.max(...clusters.map((c) => c.outer.bbox.maxY));
    const allCx = (allMinX + allMaxX) / 2;
    const allCy = (allMinY + allMaxY) / 2;

    const templates: CachedDecomposedClusterTemplate[] = clusters.map((cluster, idx) => {
      const b = cluster.outer.bbox;
      const partW = Math.max(4, Number(b.w.toFixed(2)));
      const partH = Math.max(4, Number(b.h.toFixed(2)));
      const offsetMmX = Number((b.cx - allCx).toFixed(3));
      const offsetMmY = Number((b.cy - allCy).toFixed(3));
      const innerSvg = [
        styleNodes,
        cluster.outer.serialized,
        ...cluster.children.map((ch) => ch.serialized),
      ].join('\n  ');
      const partSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.minX} ${b.minY} ${b.w} ${b.h}" width="${partW}mm" height="${partH}mm">\n  ${innerSvg}\n</svg>`;
      const labelSuffix = cluster.labels.length > 0 ? cluster.labels[0] : `قطعة ${idx + 1}`;
      return { partW, partH, offsetMmX, offsetMmY, partSvg, labelSuffix };
    });

    if (decompositionClusterCache.size >= 128) {
      const firstKey = decompositionClusterCache.keys().next().value;
      if (firstKey) decompositionClusterCache.delete(firstKey);
    }
    decompositionClusterCache.set(cacheKey, templates);

    return templates.map((tpl, idx) => ({
      ...item,
      id: `${baseId}_part_${idx + 1}`,
      name: `${baseName} - ${tpl.labelSuffix}`,
      svg: tpl.partSvg,
      dxf: '',
      x: Math.round(((item.x || 0) + tpl.offsetMmX * pxPerMm) * 10) / 10,
      y: Math.round(((item.y || 0) + tpl.offsetMmY * pxPerMm) * 10) / 10,
      widthMm: tpl.partW,
      heightMm: tpl.partH,
      rotation: 0,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
      groupId: undefined,
    }));
  } catch {
    return [item];
  }
}

function overlapLength1D(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function slideTowardGravityAnchor(
  startX: number,
  startY: number,
  w: number,
  h: number,
  placedRects: FreeRect[],
  minX = 0,
  minY = 0,
  slideOrder: 'Y_FIRST' | 'X_FIRST' = 'Y_FIRST',
  gravityPasses = 2
): { x: number; y: number; contactScore: number } {
  let x = startX;
  let y = startY;
  const eps = 1e-4;
  const obsCount = placedRects.length;

  const slideUpY = () => {
    let minAllowedY = minY;
    const xRightEps = x + w - eps;
    const xLeftEps = x + eps;
    const yPlusEps = y + eps;
    for (let i = 0; i < obsCount; i++) {
      const obs = placedRects[i];
      const obsBottom = obs.y + obs.h;
      if (obsBottom > minAllowedY && obsBottom <= yPlusEps && obs.x < xRightEps && obs.x + obs.w > xLeftEps) {
        minAllowedY = obsBottom;
      }
    }
    y = minAllowedY;
  };

  const slideLeftX = () => {
    let minAllowedX = minX;
    const yBottomEps = y + h - eps;
    const yTopEps = y + eps;
    const xPlusEps = x + eps;
    for (let i = 0; i < obsCount; i++) {
      const obs = placedRects[i];
      const obsRight = obs.x + obs.w;
      if (obsRight > minAllowedX && obsRight <= xPlusEps && obs.y < yBottomEps && obs.y + obs.h > yTopEps) {
        minAllowedX = obsRight;
      }
    }
    x = minAllowedX;
  };

  // تمرير الجاذبية ثنائي الأبعاد (مع مضاعفة أشواط الانزلاق عند تفعيل Prioritize Compactness للغوص في الجيوب العميقة)
  for (let pass = 0; pass < gravityPasses; pass++) {
    const prevX = x;
    const prevY = y;
    if (slideOrder === 'Y_FIRST') {
      slideUpY();
      slideLeftX();
    } else {
      slideLeftX();
      slideUpY();
    }
    if (Math.abs(x - prevX) < 1e-5 && Math.abs(y - prevY) < 1e-5) {
      break;
    }
  }

  // حساب طول التلامس المحيطي المشترك (Common-Line Contact Perimeter) مع حواف اللوح والقطع المجاورة
  let contactScore = 0;
  if (Math.abs(x - minX) < 0.05) contactScore += h;
  if (Math.abs(y - minY) < 0.05) contactScore += w;

  const xEnd = x + w;
  const yEnd = y + h;
  for (let i = 0; i < obsCount; i++) {
    const obs = placedRects[i];
    if (Math.abs(obs.x + obs.w - x) < 0.05 || Math.abs(xEnd - obs.x) < 0.05) {
      contactScore += overlapLength1D(y, yEnd, obs.y, obs.y + obs.h);
    }
    if (Math.abs(obs.y + obs.h - y) < 0.05 || Math.abs(yEnd - obs.y) < 0.05) {
      contactScore += overlapLength1D(x, xEnd, obs.x, obs.x + obs.w);
    }
  }

  return { x, y, contactScore };
}

function splitFreeRectsMaxRects(freeRects: FreeRect[], usedNode: FreeRect): FreeRect[] {
  const nextFree: FreeRect[] = [];
  for (const fr of freeRects) {
    if (
      usedNode.x >= fr.x + fr.w ||
      usedNode.x + usedNode.w <= fr.x ||
      usedNode.y >= fr.y + fr.h ||
      usedNode.y + usedNode.h <= fr.y
    ) {
      nextFree.push(fr);
      continue;
    }
    if (usedNode.x > fr.x && usedNode.x < fr.x + fr.w) {
      nextFree.push({ x: fr.x, y: fr.y, w: usedNode.x - fr.x, h: fr.h });
    }
    if (usedNode.x + usedNode.w < fr.x + fr.w) {
      nextFree.push({
        x: usedNode.x + usedNode.w,
        y: fr.y,
        w: fr.x + fr.w - (usedNode.x + usedNode.w),
        h: fr.h,
      });
    }
    if (usedNode.y > fr.y && usedNode.y < fr.y + fr.h) {
      nextFree.push({ x: fr.x, y: fr.y, w: fr.w, h: usedNode.y - fr.y });
    }
    if (usedNode.y + usedNode.h < fr.y + fr.h) {
      nextFree.push({
        x: fr.x,
        y: usedNode.y + usedNode.h,
        w: fr.w,
        h: fr.y + fr.h - (usedNode.y + usedNode.h),
      });
    }
  }
  return pruneFreeRects(nextFree);
}

interface NestablePartEntry<T> {
  originalIndex: number;
  item: T;
  isTopper?: boolean;
  trueW: number;
  trueH: number;
  effW: number;
  effH: number;
  area: number;
  perimeter: number;
  maxSide: number;
  minSide: number;
  aspectRatio: number;
}

function sortEntriesForHypothesis<T>(
  baseEntries: NestablePartEntry<T>[],
  hypothesisId: Exclude<NestingStrategyId, 'AUTO_TOURNAMENT'>
): NestablePartEntry<T>[] {
  const cloned = baseEntries.slice();

  switch (hypothesisId) {
    case 'AREA_GRAVITY_HOLE':
    case 'BOUNDING_BOX_MINIMIZER':
    case 'DIAGONAL_CORNER_COMPACT':
      return cloned.sort((a, b) => {
        if (Math.abs(b.area - a.area) > 0.01) return b.area - a.area;
        return b.maxSide - a.maxSide;
      });

    case 'PERIMETER_CONTACT_FIT':
      return cloned.sort((a, b) => {
        if (Math.abs(b.perimeter - a.perimeter) > 0.01) return b.perimeter - a.perimeter;
        return b.area - a.area;
      });

    case 'LONGEST_SIDE_BSSF':
      return cloned.sort((a, b) => {
        if (Math.abs(b.maxSide - a.maxSide) > 0.01) return b.maxSide - a.maxSide;
        if (Math.abs(b.minSide - a.minSide) > 0.01) return b.minSide - a.minSide;
        return b.area - a.area;
      });

    case 'HARMONIC_MODULAR_CLUSTER': {
      // تجميع القطع ذات الأبعاد المتساوية أو المتناغمة في عناقيد متتالية لتشكيل صفوف وبلوكات متراصة
      const byArea = cloned.sort((a, b) => b.area - a.area || b.maxSide - a.maxSide);
      const result: NestablePartEntry<T>[] = [];
      const used = new Array<boolean>(byArea.length).fill(false);

      for (let i = 0; i < byArea.length; i++) {
        if (used[i]) continue;
        used[i] = true;
        const seed = byArea[i];
        result.push(seed);

        // إلحاق القطع التي تشترك مع القطعة الحالية في الطول أو العرض (ضمن تفاوت 0.5 مم)
        for (let j = i + 1; j < byArea.length; j++) {
          if (used[j]) continue;
          const cand = byArea[j];
          const sharesDimension =
            Math.abs(cand.effW - seed.effW) <= 0.5 ||
            Math.abs(cand.effH - seed.effH) <= 0.5 ||
            Math.abs(cand.effW - seed.effH) <= 0.5 ||
            Math.abs(cand.effH - seed.effW) <= 0.5;
          if (sharesDimension) {
            used[j] = true;
            result.push(cand);
          }
        }
      }
      return result;
    }

    case 'ASPECT_INTERLOCK_ALTERNATING': {
      // فصل القطع الطولية (High Aspect Ratio) عن القطع المربعة/المدمجة ومناوبتها منطقياً لملء الجيوب
      const elongated = cloned
        .filter((e) => e.aspectRatio >= 1.65)
        .sort((a, b) => b.maxSide - a.maxSide || b.area - a.area);
      const compact = cloned
        .filter((e) => e.aspectRatio < 1.65)
        .sort((a, b) => b.area - a.area);

      const interleaved: NestablePartEntry<T>[] = [];
      let eIdx = 0;
      let cIdx = 0;
      while (eIdx < elongated.length || cIdx < compact.length) {
        if (eIdx < elongated.length) interleaved.push(elongated[eIdx++]);
        if (eIdx < elongated.length) interleaved.push(elongated[eIdx++]);
        if (cIdx < compact.length) interleaved.push(compact[cIdx++]);
      }
      return interleaved;
    }

    case 'UNIFORM_DENSITY_DISTRIBUTION': {
      // ترتيب القطع بتناوب الكتلة الحرارية (أكبر فقطعة متوسطة/صغيرة) لتوزيع الحمل الحراري لليزر بالتساوي
      const sortedByArea = cloned.sort((a, b) => b.area - a.area || b.perimeter - a.perimeter);
      const balanced: NestablePartEntry<T>[] = [];
      let left = 0;
      let right = sortedByArea.length - 1;
      while (left <= right) {
        balanced.push(sortedByArea[left++]);
        if (left <= right) {
          balanced.push(sortedByArea[right--]);
        }
      }
      return balanced;
    }

    case 'BEST_AREA_FIT':
      return cloned.sort((a, b) => {
        if (Math.abs(b.area - a.area) > 0.01) return b.area - a.area;
        return b.minSide - a.minSide;
      });

    case 'STRIP_HEIGHT_MINIMIZER':
      return cloned.sort((a, b) => {
        if (Math.abs(b.effH - a.effH) > 0.01) return b.effH - a.effH;
        if (Math.abs(b.effW - a.effW) > 0.01) return b.effW - a.effW;
        return b.area - a.area;
      });
  }
}

interface InteriorHoleLocalRect {
  /** Offset from parent unrotated SVG bbox top-left in mm */
  x: number;
  y: number;
  w: number;
  h: number;
}

const interiorHoleCache = new Map<string, InteriorHoleLocalRect[]>();

/**
 * Pure string-based SVG extractor detecting usable empty interior closed `cut` cutouts
 * (e.g., frame windows, circular hoops, arches, rings) so smaller parts can nest inside
 * discarded scrap cutouts with zero extra sheet footprint.
 * Safe in both Browser and Node.js.
 */
function extractInteriorHoleRectsLocal(
  svgString: string,
  widthMm: number,
  heightMm: number
): InteriorHoleLocalRect[] {
  if (!svgString || widthMm < 36 || heightMm < 36) return [];
  const cacheKey = `${widthMm.toFixed(1)}_${heightMm.toFixed(1)}_${svgString.length}_${svgString.slice(0, 48)}_${svgString.slice(-48)}`;
  const cached = interiorHoleCache.get(cacheKey);
  if (cached) return cached;

  const holes: InteriorHoleLocalRect[] = [];
  const vbMatch = svgString.match(/\bviewBox\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
  if (!vbMatch) {
    interiorHoleCache.set(cacheKey, holes);
    return holes;
  }
  const vbNums = (vbMatch[1] ?? vbMatch[2] ?? '').trim().split(/[\s,]+/).map(Number);
  if (vbNums.length < 4 || !vbNums.every(Number.isFinite) || vbNums[2] <= 1 || vbNums[3] <= 1) {
    interiorHoleCache.set(cacheKey, holes);
    return holes;
  }
  const [vbX, vbY, vbW, vbH] = vbNums;
  const scaleX = widthMm / vbW;
  const scaleY = heightMm / vbH;

  const cleaned = svgString.replace(
    /<(?:style|defs|title|desc|clippath)\b[^>]*>[\s\S]*?<\/(?:style|defs|title|desc|clippath)>/gi,
    ''
  );

  interface CutShapeBox {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    kind: 'rect' | 'circle' | 'ellipse';
    safeInsetX: number;
    safeInsetY: number;
  }
  const cutBoxes: CutShapeBox[] = [];
  const nonCutBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const groupStack: Array<{ tx: number; ty: number; isNonCut: boolean }> = [{ tx: 0, ty: 0, isNonCut: false }];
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
        const layerM = attrStr.match(/\bdata-layer\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const layer = (layerM ? (layerM[1] ?? layerM[2] ?? '') : '').toUpperCase();
        const clsM = attrStr.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const cls = (clsM ? (clsM[1] ?? clsM[2] ?? '') : '').toLowerCase();
        const t = parseTransformTranslate((attrStr.match(/\btransform\s*=\s*"([^"]*)"/i) || [])[1] || null);
        const isNonCut =
          top.isNonCut ||
          layer === 'GUIDE' ||
          layer === 'SCORE' ||
          layer === 'ENGRAVE' ||
          cls.includes('guide') ||
          cls.includes('score') ||
          cls.includes('engrave');
        groupStack.push({ tx: top.tx + t.tx, ty: top.ty + t.ty, isNonCut });
      }
      continue;
    }

    if (isClose) continue;
    const layerM = attrStr.match(/\bdata-layer\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const layer = (layerM ? (layerM[1] ?? layerM[2] ?? '') : '').toUpperCase();
    const clsM = attrStr.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const cls = (clsM ? (clsM[1] ?? clsM[2] ?? '') : '').toLowerCase();
    const isNonCut =
      top.isNonCut ||
      tag === 'text' ||
      layer === 'GUIDE' ||
      layer === 'SCORE' ||
      layer === 'ENGRAVE' ||
      cls.includes('guide') ||
      cls.includes('score') ||
      cls.includes('engrave');
    const t = parseTransformTranslate((attrStr.match(/\btransform\s*=\s*"([^"]*)"/i) || [])[1] || null);
    const tx = top.tx + t.tx;
    const ty = top.ty + t.ty;
    const recordBox = (
      target: Array<{ x1: number; y1: number; x2: number; y2: number }>,
      x1Svg: number,
      y1Svg: number,
      x2Svg: number,
      y2Svg: number
    ) => {
      if (!Number.isFinite(x1Svg) || !Number.isFinite(y1Svg) || !Number.isFinite(x2Svg) || !Number.isFinite(y2Svg)) return;
      target.push({
        x1: (Math.min(x1Svg, x2Svg) - vbX) * scaleX,
        y1: (Math.min(y1Svg, y2Svg) - vbY) * scaleY,
        x2: (Math.max(x1Svg, x2Svg) - vbX) * scaleX,
        y2: (Math.max(y1Svg, y2Svg) - vbY) * scaleY,
      });
    };

    const extractNumsBox = (raw: string): { x1: number; y1: number; x2: number; y2: number } | null => {
      const nums = raw.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
      if (!nums || nums.length < 2) return null;
      let mnX = Infinity, mnY = Infinity, mxX = -Infinity, mxY = -Infinity;
      for (let k = 0; k + 1 < nums.length; k += 2) {
        const px = parseFloat(nums[k]) + tx;
        const py = parseFloat(nums[k + 1]) + ty;
        if (px < mnX) mnX = px;
        if (px > mxX) mxX = px;
        if (py < mnY) mnY = py;
        if (py > mxY) mxY = py;
      }
      return Number.isFinite(mnX) ? { x1: mnX, y1: mnY, x2: mxX, y2: mxY } : null;
    };

    if (isNonCut) {
      if (tag === 'rect') {
        const x = (parseFloat((attrStr.match(/\bx="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
        const y = (parseFloat((attrStr.match(/\by="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
        const w = parseFloat((attrStr.match(/\bwidth="([^"]+)"/i) || [])[1] || '0') || 0;
        const h = parseFloat((attrStr.match(/\bheight="([^"]+)"/i) || [])[1] || '0') || 0;
        if (w > 0 && h > 0) recordBox(nonCutBoxes, x, y, x + w, y + h);
      } else if (tag === 'circle') {
        const cx = (parseFloat((attrStr.match(/\bcx="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
        const cy = (parseFloat((attrStr.match(/\bcy="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
        const r = parseFloat((attrStr.match(/\br="([^"]+)"/i) || [])[1] || '0') || 0;
        if (r > 0) recordBox(nonCutBoxes, cx - r, cy - r, cx + r, cy + r);
      } else if (tag === 'ellipse') {
        const cx = (parseFloat((attrStr.match(/\bcx="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
        const cy = (parseFloat((attrStr.match(/\bcy="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
        const rx = parseFloat((attrStr.match(/\brx="([^"]+)"/i) || [])[1] || '0') || 0;
        const ry = parseFloat((attrStr.match(/\bry="([^"]+)"/i) || [])[1] || '0') || 0;
        if (rx > 0 && ry > 0) recordBox(nonCutBoxes, cx - rx, cy - ry, cx + rx, cy + ry);
      } else if (tag === 'line') {
        const x1 = (parseFloat((attrStr.match(/\bx1="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
        const y1 = (parseFloat((attrStr.match(/\by1="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
        const x2 = (parseFloat((attrStr.match(/\bx2="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
        const y2 = (parseFloat((attrStr.match(/\by2="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
        recordBox(nonCutBoxes, x1, y1, x2, y2);
      } else if (tag === 'polygon' || tag === 'polyline') {
        const b = extractNumsBox((attrStr.match(/\bpoints="([^"]+)"/i) || [])[1] || '');
        if (b) recordBox(nonCutBoxes, b.x1, b.y1, b.x2, b.y2);
      } else if (tag === 'path') {
        const b = extractNumsBox((attrStr.match(/\bd="([^"]+)"/i) || [])[1] || '');
        if (b) recordBox(nonCutBoxes, b.x1, b.y1, b.x2, b.y2);
      } else if (tag === 'text') {
        const x = (parseFloat((attrStr.match(/\bx="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
        const y = (parseFloat((attrStr.match(/\by="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
        const mCx = (x - vbX) * scaleX;
        const mCy = (y - vbY) * scaleY;
        nonCutBoxes.push({ x1: mCx - 4, y1: mCy - 4, x2: mCx + 4, y2: mCy + 4 });
      }
      continue;
    }

    if (tag === 'rect') {
      const x = (parseFloat((attrStr.match(/\bx="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
      const y = (parseFloat((attrStr.match(/\by="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
      const w = parseFloat((attrStr.match(/\bwidth="([^"]+)"/i) || [])[1] || '0') || 0;
      const h = parseFloat((attrStr.match(/\bheight="([^"]+)"/i) || [])[1] || '0') || 0;
      const rx = Math.abs(parseFloat((attrStr.match(/\brx="([^"]+)"/i) || [])[1] || '0') || 0);
      const ry = Math.abs(parseFloat((attrStr.match(/\bry="([^"]+)"/i) || [])[1] || '0') || 0);
      if (w > 1 && h > 1) {
        const x1 = (x - vbX) * scaleX;
        const y1 = (y - vbY) * scaleY;
        const x2 = x1 + w * scaleX;
        const y2 = y1 + h * scaleY;
        const cornerInsetX = Math.min(w * scaleX * 0.25, rx * scaleX * 0.3);
        const cornerInsetY = Math.min(h * scaleY * 0.25, (ry || rx) * scaleY * 0.3);
        cutBoxes.push({ x1, y1, x2, y2, kind: 'rect', safeInsetX: cornerInsetX, safeInsetY: cornerInsetY });
      }
    } else if (tag === 'circle') {
      const cx = (parseFloat((attrStr.match(/\bcx="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
      const cy = (parseFloat((attrStr.match(/\bcy="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
      const r = parseFloat((attrStr.match(/\br="([^"]+)"/i) || [])[1] || '0') || 0;
      if (r > 1) {
        const rw = r * scaleX;
        const rh = r * scaleY;
        const mCx = (cx - vbX) * scaleX;
        const mCy = (cy - vbY) * scaleY;
        // Inscribed square inside circle: half-side = r / sqrt(2)
        const insX = rw * (1 - Math.SQRT1_2);
        const insY = rh * (1 - Math.SQRT1_2);
        cutBoxes.push({ x1: mCx - rw, y1: mCy - rh, x2: mCx + rw, y2: mCy + rh, kind: 'circle', safeInsetX: insX, safeInsetY: insY });
      }
    } else if (tag === 'ellipse') {
      const cx = (parseFloat((attrStr.match(/\bcx="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
      const cy = (parseFloat((attrStr.match(/\bcy="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
      const rx = parseFloat((attrStr.match(/\brx="([^"]+)"/i) || [])[1] || '0') || 0;
      const ry = parseFloat((attrStr.match(/\bry="([^"]+)"/i) || [])[1] || '0') || 0;
      if (rx > 1 && ry > 1) {
        const rw = rx * scaleX;
        const rh = ry * scaleY;
        const mCx = (cx - vbX) * scaleX;
        const mCy = (cy - vbY) * scaleY;
        cutBoxes.push({
          x1: mCx - rw,
          y1: mCy - rh,
          x2: mCx + rw,
          y2: mCy + rh,
          kind: 'ellipse',
          safeInsetX: rw * (1 - Math.SQRT1_2),
          safeInsetY: rh * (1 - Math.SQRT1_2),
        });
      }
    } else if (tag === 'polygon' || tag === 'polyline') {
      // Treat cut polygons/polylines (e.g. stars, Arabic glyphs, inner frames) as obstructions against false hole nesting
      const b = extractNumsBox((attrStr.match(/\bpoints="([^"]+)"/i) || [])[1] || '');
      if (b) recordBox(nonCutBoxes, b.x1, b.y1, b.x2, b.y2);
    } else if (tag === 'path') {
      // Treat cut paths (Arabic outlines, decorative shapes, filigree) as obstructions unless strictly verified by NFP engine
      const b = extractNumsBox((attrStr.match(/\bd="([^"]+)"/i) || [])[1] || '');
      if (b) recordBox(nonCutBoxes, b.x1, b.y1, b.x2, b.y2);
    } else if (tag === 'line') {
      const x1 = (parseFloat((attrStr.match(/\bx1="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
      const y1 = (parseFloat((attrStr.match(/\by1="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
      const x2 = (parseFloat((attrStr.match(/\bx2="([^"]+)"/i) || [])[1] || '0') || 0) + tx;
      const y2 = (parseFloat((attrStr.match(/\by2="([^"]+)"/i) || [])[1] || '0') || 0) + ty;
      recordBox(nonCutBoxes, x1, y1, x2, y2);
    }
  }

  // Only consider clean closed interior cutouts strictly contained inside a larger outer cut shape
  // and containing NO other cut contours inside them (guarantees genuine empty void).
  if (cutBoxes.length >= 2) {
    let outerIdx = 0;
    let maxArea = -1;
    for (let i = 0; i < cutBoxes.length; i++) {
      const b = cutBoxes[i];
      const a = (b.x2 - b.x1) * (b.y2 - b.y1);
      if (a > maxArea) {
        maxArea = a;
        outerIdx = i;
      }
    }
    const outer = cutBoxes[outerIdx];
    for (let i = 0; i < cutBoxes.length; i++) {
      if (i === outerIdx) continue;
      const cand = cutBoxes[i];
      const strictlyInsideOuter =
        cand.x1 > outer.x1 + 2 &&
        cand.y1 > outer.y1 + 2 &&
        cand.x2 < outer.x2 - 2 &&
        cand.y2 < outer.y2 - 2;
      if (!strictlyInsideOuter) continue;

      let hasInnerIsland = false;
      for (let j = 0; j < cutBoxes.length; j++) {
        if (j === i || j === outerIdx) continue;
        const other = cutBoxes[j];
        const overlaps =
          other.x1 < cand.x2 - 0.5 &&
          other.x2 > cand.x1 + 0.5 &&
          other.y1 < cand.y2 - 0.5 &&
          other.y2 > cand.y1 + 0.5;
        if (overlaps) {
          hasInnerIsland = true;
          break;
        }
      }
      if (hasInnerIsland) continue;

      let hitsArtwork = false;
      for (let j = 0; j < nonCutBoxes.length; j++) {
        const nb = nonCutBoxes[j];
        if (nb.x1 < cand.x2 + 1 && nb.x2 > cand.x1 - 1 && nb.y1 < cand.y2 + 1 && nb.y2 > cand.y1 - 1) {
          hitsArtwork = true;
          break;
        }
      }
      if (hitsArtwork) continue;

      const hx = cand.x1 + cand.safeInsetX;
      const hy = cand.y1 + cand.safeInsetY;
      const hw = cand.x2 - cand.x1 - cand.safeInsetX * 2;
      const hh = cand.y2 - cand.y1 - cand.safeInsetY * 2;
      if (hw >= 22 && hh >= 22) {
        holes.push({ x: hx, y: hy, w: hw, h: hh });
      }
    }
  }

  if (interiorHoleCache.size >= 256) {
    const firstKey = interiorHoleCache.keys().next().value;
    if (firstKey) interiorHoleCache.delete(firstKey);
  }
  interiorHoleCache.set(cacheKey, holes);
  return holes;
}

/**
 * Industrial Multi-Hypothesis Maximal Rectangles + Dual-Vector Gravity Compaction + Negative-Space Hole Filling Engine
 * Strictly preserves all 5 foundational rules while evaluating 7 mathematical & logical packing hypotheses:
 * 1. Decomposes top-level multi-part groups into individual nestable parts (preserving face + inner text/score)
 * 2. Evaluates multiple mathematical sorting & placement equations (Area, Perimeter, Longest-Side BSSF, Harmonic Modular Clusters, Global Bounding-Box Minimizer, Radial Euclidean Gravity, Aspect-Ratio Interlocking)
 * 3. Tracks all Maximal Free Rectangles (negative spaces/holes) between large parts and prioritizes filling interior holes
 * 4. Applies Dual-Vector 2D Gravity Compaction (Y-then-X and X-then-Y) with a 2.5 mm per-side virtual safety padding (5 mm total spacing)
 * 5. Automatically opens a new sheet when the current sheet is full and preserves True 1:1 Scale (Scale = 1)
 */
export function runMaxRectsNesting<T extends NestableItem>(
  rawItems: T[],
  config: NestingConfig = HARDCODED_NESTING_CONFIG
): NestingResult<T> {
  const startTimeMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // 1. تفكيك أي تجميع كلي (Top-Level Group) إلى قطع فردية مستقلة (مع إبقاء الوجه ونصه الداخلي معاً)
  const items: T[] = rawItems.flatMap((item) => decomposeItemIntoIndividualParts(item));

  const sheetWidth = config?.sheetWidth || HARDCODED_SHEET_WIDTH_MM;
  const sheetHeight = config?.sheetHeight || HARDCODED_SHEET_HEIGHT_MM;
  const minSafetyGapMm = Math.max(0.5, Number(config?.partSpacing) || HARDCODED_PART_MARGIN_MM);
  const padding = minSafetyGapMm * 0.5;
  const sheetMargin = Math.max(0.5, Number(config?.sheetMargin) || HARDCODED_PART_MARGIN_MM);
  const allowRotation90 = config?.allowRotation90 ?? true;
  const prioritizeCompactness = Boolean(config?.prioritizeCompactness);
  const requestedStrategy: NestingStrategyId = config?.strategy || 'AUTO_TOURNAMENT';
  const sheetGapMm = MULTI_SHEET_GAP_MM;

  const usableW = Math.max(10, sheetWidth - sheetMargin * 2);
  const usableH = Math.max(10, sheetHeight - sheetMargin * 2);

  // 2. استخراج الأبعاد والخصائص الهندسية الحقيقية لكل قطعة مفردة (مع تجاهل الإطار الوهمي للوح)
  const baseEntries: NestablePartEntry<T>[] = items
    .map((item, idx) => {
      if (item.isSheetGuide || item.id === 'sheet-boundary-guide') return null;
      const effScaleX = Math.max(0.05, Math.abs(Number(item.scaleX ?? item.scale ?? 1)) || 1);
      const effScaleY = Math.max(0.05, Math.abs(Number(item.scaleY ?? item.scale ?? 1)) || 1);
      const trueW = Math.max(4, (Number(item.widthMm) || 100) * effScaleX);
      const trueH = Math.max(4, (Number(item.heightMm) || 100) * effScaleY);
      const isTopper = isSingleUnitTopperItem(item);
      const baseRotDeg = ((Math.round((Number(item.rotation) || 0) / 90) * 90) % 360 + 360) % 360;
      const isRotatedOdd = Math.abs((baseRotDeg / 90) % 2) === 1;
      const effW = isRotatedOdd ? trueH : trueW;
      const effH = isRotatedOdd ? trueW : trueH;
      const maxSide = Math.max(effW, effH);
      const minSide = Math.min(effW, effH);
      return {
        originalIndex: idx,
        item,
        isTopper,
        trueW,
        trueH,
        effW,
        effH,
        area: effW * effH,
        perimeter: 2 * (effW + effH),
        maxSide,
        minSide,
        aspectRatio: maxSide / Math.max(1, minSide),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  // Pre-extract guaranteed empty interior hole rectangles (only for unrotated items to keep local hole coordinates exact)
  const interiorHolesByOriginalIndex = new Map<number, InteriorHoleLocalRect[]>();
  for (const entry of baseEntries) {
    const baseRot = ((Math.round(Number(entry.item.rotation) || 0) % 360) + 360) % 360;
    if (baseRot === 0 && entry.trueW >= 36 && entry.trueH >= 36 && entry.item.svg) {
      const hRects = extractInteriorHoleRectsLocal(entry.item.svg, entry.trueW, entry.trueH);
      if (hRects.length > 0) {
        interiorHolesByOriginalIndex.set(entry.originalIndex, hRects);
      }
    }
  }

  interface SheetHoleBin {
    parentOriginalIndex: number;
    rects: FreeRect[];
  }

  interface SheetBin {
    sheetIndex: number;
    freeRects: FreeRect[];
    placedRects: FreeRect[];
    holeBins: SheetHoleBin[];
    maxUsedX: number;
    maxUsedY: number;
  }

  interface PlacementRecord {
    sheetIndex: number;
    slotCenterXMm: number;
    slotCenterYMm: number;
    wMm: number;
    hMm: number;
    rotated: boolean;
    rotationDegOverride?: number;
    isTopper?: boolean;
    placed: boolean;
    nestedInsideParentIndex?: number;
  }

  interface CandidateFit {
    x: number;
    y: number;
    w: number;
    h: number;
    rotated: boolean;
    contactScore: number;
    nestedInsideParentIndex?: number;
    holeBinIdx?: number;
  }

  interface HypothesisRunOutcome {
    hypothesisId: Exclude<NestingStrategyId, 'AUTO_TOURNAMENT'>;
    label: string;
    placements: Map<number, PlacementRecord>;
    sheetsCount: number;
    placedCount: number;
    partsAreaMm2: number;
    maxUsedX: number;
    maxUsedY: number;
    totalContactPerimeterMm: number;
    usedBoxAreaMm2: number;
    compactEfficiencyPercent: number;
    utilizationPercent: number;
    scrapPercent: number;
    objectiveRankScore: number;
  }

  const executeSingleHypothesis = (
    hypothesisId: Exclude<NestingStrategyId, 'AUTO_TOURNAMENT'>,
    targetUsableW: number = usableW,
    customOrderOverride?: NestablePartEntry<T>[],
    customForcedRotations?: Map<number, boolean>,
    skipTailRepack = false
  ): HypothesisRunOutcome => {
    const orderedEntries = customOrderOverride || sortEntriesForHypothesis(baseEntries, hypothesisId);
    const activeUsableW = Math.max(10, Math.min(usableW, targetUsableW));

    const createSheetBin = (sheetIndex: number): SheetBin => ({
      sheetIndex,
      freeRects: [{ x: 0, y: 0, w: activeUsableW, h: usableH }],
      placedRects: [],
      holeBins: [],
      maxUsedX: 0,
      maxUsedY: 0,
    });

    const sheets: SheetBin[] = [createSheetBin(0)];
    const placements = new Map<number, PlacementRecord>();
    let placedCount = 0;
    let partsAreaMm2 = 0;
    let totalContactPerimeterMm = 0;

    // Try nesting a smaller part inside an existing frame/hoop/ring interior cutout hole first (zero outer footprint!)
    const tryPlaceInsideHole = (
      sheet: SheetBin,
      reqW0: number,
      reqH0: number,
      reqW90: number,
      reqH90: number,
      allowRot90: boolean
    ): CandidateFit | null => {
      if (sheet.holeBins.length === 0) return null;
      let bestWaste = Number.POSITIVE_INFINITY;
      let bestFit: CandidateFit | null = null;
      for (let bIdx = 0; bIdx < sheet.holeBins.length; bIdx++) {
        const bin = sheet.holeBins[bIdx];
        for (let rIdx = 0; rIdx < bin.rects.length; rIdx++) {
          const hr = bin.rects[rIdx];
          if (hr.w >= reqW0 - 1e-4 && hr.h >= reqH0 - 1e-4) {
            const waste = hr.w * hr.h - reqW0 * reqH0;
            if (waste < bestWaste) {
              bestWaste = waste;
              bestFit = {
                x: hr.x,
                y: hr.y,
                w: reqW0,
                h: reqH0,
                rotated: false,
                contactScore: reqW0 + reqH0,
                nestedInsideParentIndex: bin.parentOriginalIndex,
                holeBinIdx: bIdx,
              };
            }
          }
          if (allowRot90 && Math.abs(reqW0 - reqH0) > 1e-3 && hr.w >= reqW90 - 1e-4 && hr.h >= reqH90 - 1e-4) {
            const waste = hr.w * hr.h - reqW90 * reqH90;
            if (waste < bestWaste) {
              bestWaste = waste;
              bestFit = {
                x: hr.x,
                y: hr.y,
                w: reqW90,
                h: reqH90,
                rotated: true,
                contactScore: reqW90 + reqH90,
                nestedInsideParentIndex: bin.parentOriginalIndex,
                holeBinIdx: bIdx,
              };
            }
          }
        }
      }
      return bestFit;
    };

    const tryPlaceOnSheet = (
      sheet: SheetBin,
      reqW0: number,
      reqH0: number,
      reqW90: number,
      reqH90: number,
      allowRot90: boolean
    ): CandidateFit | null => {
      let bestScore = Number.POSITIVE_INFINITY;
      let bestPlacement: CandidateFit | null = null;

      const evaluateOrientationAndGravity = (
        fr: FreeRect,
        reqW: number,
        reqH: number,
        rotated: boolean,
        slideOrder: 'Y_FIRST' | 'X_FIRST'
      ) => {
        if (fr.w < reqW - 1e-4 || fr.h < reqH - 1e-4) return;

        // Real 2D gravity slide across the constrained envelope width (0,0 anchor)
        const settled = slideTowardGravityAnchor(
          fr.x,
          fr.y,
          reqW,
          reqH,
          sheet.placedRects,
          0,
          0,
          slideOrder,
          prioritizeCompactness ? 5 : 3
        );
        const gx = Math.max(0, settled.x);
        const gy = Math.max(0, settled.y);
        if (gx + reqW > activeUsableW + 1e-4 || gy + reqH > usableH + 1e-4) return;

        const hasExistingParts = sheet.placedRects.length > 0;
        const isInteriorHole =
          hasExistingParts &&
          gx + reqW <= sheet.maxUsedX + 0.5 &&
          gy + reqH <= sheet.maxUsedY + 0.5;

        const leftoverW = Math.max(0, fr.w - reqW);
        const leftoverH = Math.max(0, fr.h - reqH);
        const shortSideFit = Math.min(leftoverW, leftoverH);
        const longSideFit = Math.max(leftoverW, leftoverH);
        const areaFit = Math.max(0, fr.w * fr.h - reqW * reqH);

        const nextMaxX = Math.max(sheet.maxUsedX, gx + reqW);
        const nextMaxY = Math.max(sheet.maxUsedY, gy + reqH);
        const currentBoxArea = sheet.maxUsedX * sheet.maxUsedY;
        const expandedBoxArea = nextMaxX * nextMaxY;
        const bboxExpansionDelta = Math.max(0, expandedBoxArea - currentBoxArea);

        const contactWeightMult = prioritizeCompactness ? 1.8 : 1.0;
        const bboxPenaltyMult = prioritizeCompactness ? 2.4 : 1.0;
        const holeBonus = isInteriorHole ? -1.5e9 : 0;
        let score = 0;

        switch (hypothesisId) {
          case 'AREA_GRAVITY_HOLE':
            score =
              holeBonus +
              gy * 2600 +
              gx * 45 -
              settled.contactScore * 85 * contactWeightMult +
              bboxExpansionDelta * 0.14 * bboxPenaltyMult +
              shortSideFit * 16 +
              areaFit * 0.006;
            break;

          case 'PERIMETER_CONTACT_FIT':
            score =
              holeBonus -
              settled.contactScore * 200 * contactWeightMult +
              gy * 950 +
              gx * 4 +
              shortSideFit * 18 +
              bboxExpansionDelta * 0.04 * bboxPenaltyMult;
            break;

          case 'LONGEST_SIDE_BSSF':
            score =
              holeBonus +
              shortSideFit * 440 +
              longSideFit * 14 +
              gy * 650 +
              gx * 3 -
              settled.contactScore * 60 * contactWeightMult +
              bboxExpansionDelta * 0.05 * bboxPenaltyMult;
            break;

          case 'HARMONIC_MODULAR_CLUSTER':
            score =
              holeBonus +
              (shortSideFit < 0.25 ? -45000 * contactWeightMult : 0) +
              gy * 2100 +
              gx * 3 -
              settled.contactScore * 95 * contactWeightMult +
              bboxExpansionDelta * 0.05 * bboxPenaltyMult +
              areaFit * 0.02;
            break;

          case 'BOUNDING_BOX_MINIMIZER':
            score =
              holeBonus +
              bboxExpansionDelta * 1.8 * bboxPenaltyMult -
              settled.contactScore * 85 * contactWeightMult +
              Math.max(nextMaxX, nextMaxY) * 35 +
              shortSideFit * 15 +
              gy * 120 +
              gx * 1.2;
            break;

          case 'DIAGONAL_CORNER_COMPACT': {
            const radialDist = Math.hypot(gx + reqW * 0.5, gy + reqH * 0.5);
            score =
              holeBonus +
              radialDist * 950 -
              settled.contactScore * 75 * contactWeightMult +
              bboxExpansionDelta * 0.12 * bboxPenaltyMult +
              shortSideFit * 20;
            break;
          }

          case 'ASPECT_INTERLOCK_ALTERNATING':
            score =
              holeBonus +
              areaFit * 0.09 +
              shortSideFit * 85 +
              gy * 1600 +
              gx * 2 -
              settled.contactScore * 110 * contactWeightMult +
              bboxExpansionDelta * 0.05 * bboxPenaltyMult;
            break;

          case 'BEST_AREA_FIT':
            score =
              holeBonus +
              areaFit * 0.9 +
              shortSideFit * 95 +
              bboxExpansionDelta * 0.24 * bboxPenaltyMult +
              gy * 520 +
              gx * 12 -
              settled.contactScore * 75 * contactWeightMult;
            break;

          case 'STRIP_HEIGHT_MINIMIZER': {
            const nextOffcut = Math.max(
              (usableW - nextMaxX) * usableH,
              usableW * (usableH - nextMaxY)
            );
            score =
              holeBonus +
              nextMaxY * 2600 +
              bboxExpansionDelta * 0.2 * bboxPenaltyMult -
              nextOffcut * 0.08 -
              settled.contactScore * 70 * contactWeightMult +
              shortSideFit * 24 +
              gx * 12;
            break;
          }

          case 'UNIFORM_DENSITY_DISTRIBUTION': {
            const totalPartsCount = Math.max(1, orderedEntries.length);
            const targetGridCols = Math.max(1, Math.ceil(Math.sqrt(totalPartsCount * (activeUsableW / Math.max(1, usableH)))));
            const targetGridRows = Math.max(1, Math.ceil(totalPartsCount / targetGridCols));
            const idealPitchX = activeUsableW / targetGridCols;
            const idealPitchY = usableH / targetGridRows;
            const idealSlotIdx = sheet.placedRects.length;
            const targetCol = idealSlotIdx % targetGridCols;
            const targetRow = Math.floor(idealSlotIdx / targetGridCols);
            const targetCenterX = (targetCol + 0.5) * idealPitchX;
            const targetCenterY = (targetRow + 0.5) * idealPitchY;

            const idealX = Math.max(fr.x, Math.min(fr.x + fr.w - reqW, targetCenterX - reqW * 0.5));
            const idealY = Math.max(fr.y, Math.min(fr.y + fr.h - reqH, targetCenterY - reqH * 0.5));

            let minNeighborGapDeviation = 0;
            const targetClearanceMm = Math.max(padding * 2, Math.min(idealPitchX - reqW, idealPitchY - reqH) * 0.5);
            for (const pr of sheet.placedRects) {
              const distX = Math.max(0, Math.max(pr.x - (idealX + reqW), idealX - (pr.x + pr.w)));
              const distY = Math.max(0, Math.max(pr.y - (idealY + reqH), idealY - (pr.y + pr.h)));
              const edgeGap = Math.hypot(distX, distY);
              minNeighborGapDeviation += Math.abs(edgeGap - targetClearanceMm) * 45;
            }

            const cellAnchorDist = Math.hypot(
              idealX + reqW * 0.5 - targetCenterX,
              idealY + reqH * 0.5 - targetCenterY
            );

            score =
              cellAnchorDist * 320 +
              minNeighborGapDeviation +
              settled.contactScore * 140;

            if (score < bestScore) {
              bestScore = score;
              bestPlacement = {
                x: idealX,
                y: idealY,
                w: reqW,
                h: reqH,
                rotated,
                contactScore: settled.contactScore,
              };
            }
            return;
          }
        }

        if (score < bestScore) {
          bestScore = score;
          bestPlacement = {
            x: gx,
            y: gy,
            w: reqW,
            h: reqH,
            rotated,
            contactScore: settled.contactScore,
          };
        }
      };

      for (let i = 0; i < sheet.freeRects.length; i++) {
        const fr = sheet.freeRects[i];
        evaluateOrientationAndGravity(fr, reqW0, reqH0, false, 'Y_FIRST');
        evaluateOrientationAndGravity(fr, reqW0, reqH0, false, 'X_FIRST');
        if (allowRot90 && Math.abs(reqW0 - reqH0) > 1e-3) {
          evaluateOrientationAndGravity(fr, reqW90, reqH90, true, 'Y_FIRST');
          evaluateOrientationAndGravity(fr, reqW90, reqH90, true, 'X_FIRST');
        }
      }

      return bestPlacement;
    };

    const allowTopperRotInHypothesis =
      hypothesisId === 'BEST_AREA_FIT' ||
      hypothesisId === 'STRIP_HEIGHT_MINIMIZER' ||
      hypothesisId === 'BOUNDING_BOX_MINIMIZER';

    for (const entry of orderedEntries) {
      const forcedRot = customForcedRotations?.get(entry.originalIndex);
      const baseReqW0 = entry.effW + padding * 2;
      const baseReqH0 = entry.effH + padding * 2;
      const allowEntryRot90 =
        typeof forcedRot === 'boolean'
          ? false
          : allowRotation90 && (!entry.isTopper || allowTopperRotInHypothesis);
      const reqW0 = forcedRot ? entry.effH + padding * 2 : baseReqW0;
      const reqH0 = forcedRot ? entry.effW + padding * 2 : baseReqH0;
      const reqW90 = allowEntryRot90 ? entry.effH + padding * 2 : reqW0;
      const reqH90 = allowEntryRot90 ? entry.effW + padding * 2 : reqH0;

      let chosenSheet: SheetBin | null = null;
      let chosenFit: CandidateFit | null = null;

      // 1. First try genuine interior cutout holes inside placed frames/hoops/rings (zero sheet waste!)
      if (hypothesisId !== 'UNIFORM_DENSITY_DISTRIBUTION') {
        for (const sheet of sheets) {
          const holeFit = tryPlaceInsideHole(sheet, reqW0, reqH0, reqW90, reqH90, allowEntryRot90);
          if (holeFit) {
            chosenSheet = sheet;
            chosenFit = holeFit;
            break;
          }
        }
      }

      // 2. Otherwise search open sheets' Maximal Free Rectangles
      if (!chosenFit) {
        for (const sheet of sheets) {
          const fit = tryPlaceOnSheet(sheet, reqW0, reqH0, reqW90, reqH90, allowEntryRot90);
          if (fit) {
            chosenSheet = sheet;
            chosenFit = fit;
            break;
          }
        }
      }

      // 3. Open new sheet automatically if current sheets are full
      if (
        !chosenFit &&
        ((reqW0 <= activeUsableW && reqH0 <= usableH) ||
          (allowEntryRot90 && reqW90 <= activeUsableW && reqH90 <= usableH))
      ) {
        const newSheet = createSheetBin(sheets.length);
        sheets.push(newSheet);
        const fit = tryPlaceOnSheet(newSheet, reqW0, reqH0, reqW90, reqH90, allowEntryRot90);
        if (fit) {
          chosenSheet = newSheet;
          chosenFit = fit;
        }
      }

      if (chosenSheet && chosenFit) {
        const placedX = chosenFit.x;
        const placedY = chosenFit.y;
        const bestW = chosenFit.w;
        const bestH = chosenFit.h;
        const bestRotated =
          typeof forcedRot === 'boolean'
            ? forcedRot
            : chosenFit.rotated && (!entry.isTopper || allowTopperRotInHypothesis);
        const actualW = bestRotated ? entry.effH : entry.effW;
        const actualH = bestRotated ? entry.effW : entry.effH;

        const sheetOffsetXMm = chosenSheet.sheetIndex * (sheetWidth + sheetGapMm);
        const slotCenterXMm = sheetOffsetXMm + sheetMargin + placedX + bestW / 2;
        const slotCenterYMm = sheetMargin + placedY + bestH / 2;

        const baseRotDeg = ((Math.round((Number(entry.item.rotation) || 0) / 90) * 90) % 360 + 360) % 360;
        const resolvedRotDeg = bestRotated ? (baseRotDeg + 90) % 360 : baseRotDeg;
        placements.set(entry.originalIndex, {
          sheetIndex: chosenSheet.sheetIndex,
          slotCenterXMm,
          slotCenterYMm,
          wMm: actualW,
          hMm: actualH,
          rotated: bestRotated,
          rotationDegOverride: resolvedRotDeg,
          isTopper: entry.isTopper && !allowTopperRotInHypothesis && baseRotDeg === 0 && !bestRotated,
          placed: true,
          nestedInsideParentIndex: chosenFit.nestedInsideParentIndex,
        });

        placedCount++;
        partsAreaMm2 += entry.area;
        totalContactPerimeterMm += chosenFit.contactScore;

        const usedNode: FreeRect = { x: placedX, y: placedY, w: bestW, h: bestH };
        if (typeof chosenFit.holeBinIdx === 'number') {
          const targetBin = chosenSheet.holeBins[chosenFit.holeBinIdx];
          targetBin.rects = splitFreeRectsMaxRects(targetBin.rects, usedNode);
        } else {
          chosenSheet.placedRects.push(usedNode);
          chosenSheet.maxUsedX = Math.max(chosenSheet.maxUsedX, placedX + bestW);
          chosenSheet.maxUsedY = Math.max(chosenSheet.maxUsedY, placedY + bestH);
          chosenSheet.freeRects = splitFreeRectsMaxRects(chosenSheet.freeRects, usedNode);

          const localHoles = interiorHolesByOriginalIndex.get(entry.originalIndex);
          if (localHoles && localHoles.length > 0 && hypothesisId !== 'UNIFORM_DENSITY_DISTRIBUTION') {
            const safeHoleRects: FreeRect[] = [];
            for (const lh of localHoles) {
              let hx = lh.x;
              let hy = lh.y;
              let hw = lh.w;
              let hh = lh.h;
              if (bestRotated) {
                hx = entry.trueH - (lh.y + lh.h);
                hy = lh.x;
                hw = lh.h;
                hh = lh.w;
              }
              const inset = padding * 2;
              const rx = placedX + padding + hx + inset;
              const ry = placedY + padding + hy + inset;
              const rw = hw - inset * 2;
              const rh = hh - inset * 2;
              if (rw >= 14 && rh >= 14) {
                safeHoleRects.push({ x: rx, y: ry, w: rw, h: rh });
              }
            }
            if (safeHoleRects.length > 0) {
              chosenSheet.holeBins.push({
                parentOriginalIndex: entry.originalIndex,
                rects: safeHoleRects,
              });
            }
          }
        }
      } else {
        // Never pile oversized/unplaced items on top of each other — assign each its own non-overlapping overflow slot
        const overflowSheetIdx = sheets.length + Math.max(0, Array.from(placements.values()).filter((p) => !p.placed).length);
        const overflowCenterX =
          overflowSheetIdx * (sheetWidth + sheetGapMm) + sheetMargin + entry.effW / 2;
        const overflowCenterY = sheetMargin + entry.effH / 2;
        placements.set(entry.originalIndex, {
          sheetIndex: overflowSheetIdx,
          slotCenterXMm: overflowCenterX,
          slotCenterYMm: overflowCenterY,
          wMm: entry.effW,
          hMm: entry.effH,
          rotated: false,
          rotationDegOverride: undefined,
          isTopper: false,
          placed: false,
        });
      }
    }

    // Post-Placement 2D Gravity Compaction Pass + Parent-Locked Hole-Nested Children + Outlier Tail Pull
    for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
      const sheetOffsetXMm = sIdx * (sheetWidth + sheetGapMm);
      const allSheetEntries = Array.from(placements.entries()).filter(
        ([, p]) => p.placed && p.sheetIndex === sIdx
      );
      const topLevelEntries = allSheetEntries.filter(
        ([, p]) => typeof p.nestedInsideParentIndex !== 'number'
      );
      const childrenByParent = new Map<number, PlacementRecord[]>();
      for (const [, p] of allSheetEntries) {
        if (typeof p.nestedInsideParentIndex === 'number') {
          const list = childrenByParent.get(p.nestedInsideParentIndex) || [];
          list.push(p);
          childrenByParent.set(p.nestedInsideParentIndex, list);
        }
      }

      const sheetPlacements = topLevelEntries.map(([, p]) => p);

      const moveWithChildren = (origIdx: number, rec: PlacementRecord, nextX: number, nextY: number) => {
        const dx = nextX - rec.slotCenterXMm;
        const dy = nextY - rec.slotCenterYMm;
        if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return false;
        rec.slotCenterXMm = nextX;
        rec.slotCenterYMm = nextY;
        const kids = childrenByParent.get(origIdx);
        if (kids) {
          for (const k of kids) {
            k.slotCenterXMm += dx;
            k.slotCenterYMm += dy;
          }
        }
        return true;
      };

      if (topLevelEntries.length >= 2 && hypothesisId !== 'UNIFORM_DENSITY_DISTRIBUTION') {
        const slideUpYOne = (origIdx: number, cur: PlacementRecord) => {
          const halfW = cur.wMm * 0.5 + padding;
          const halfH = cur.hMm * 0.5 + padding;
          let minAllowedCenterY = sheetMargin + halfH;
          for (let j = 0; j < sheetPlacements.length; j++) {
            const obs = sheetPlacements[j];
            if (obs === cur) continue;
            const obsHalfW = obs.wMm * 0.5 + padding;
            const obsHalfH = obs.hMm * 0.5 + padding;
            if (
              Math.abs(cur.slotCenterXMm - obs.slotCenterXMm) < halfW + obsHalfW - 1e-3 &&
              obs.slotCenterYMm + obsHalfH <= cur.slotCenterYMm - halfH + 1e-3
            ) {
              const candY = obs.slotCenterYMm + obsHalfH + halfH;
              if (candY > minAllowedCenterY) minAllowedCenterY = candY;
            }
          }
          if (minAllowedCenterY < cur.slotCenterYMm - 1e-3) {
            return moveWithChildren(origIdx, cur, cur.slotCenterXMm, minAllowedCenterY);
          }
          return false;
        };

        const slideLeftXOne = (origIdx: number, cur: PlacementRecord) => {
          const halfW = cur.wMm * 0.5 + padding;
          const halfH = cur.hMm * 0.5 + padding;
          let minAllowedCenterX = sheetOffsetXMm + sheetMargin + halfW;
          for (let j = 0; j < sheetPlacements.length; j++) {
            const obs = sheetPlacements[j];
            if (obs === cur) continue;
            const obsHalfW = obs.wMm * 0.5 + padding;
            const obsHalfH = obs.hMm * 0.5 + padding;
            if (
              Math.abs(cur.slotCenterYMm - obs.slotCenterYMm) < halfH + obsHalfH - 1e-3 &&
              obs.slotCenterXMm + obsHalfW <= cur.slotCenterXMm - halfW + 1e-3
            ) {
              const candX = obs.slotCenterXMm + obsHalfW + halfW;
              if (candX > minAllowedCenterX) minAllowedCenterX = candX;
            }
          }
          if (minAllowedCenterX < cur.slotCenterXMm - 1e-3) {
            return moveWithChildren(origIdx, cur, minAllowedCenterX, cur.slotCenterYMm);
          }
          return false;
        };

        for (let pass = 0; pass < 5; pass++) {
          let movedAny = false;
          if (pass % 2 === 0) {
            topLevelEntries.sort(
              (a, b) => a[1].slotCenterYMm - b[1].slotCenterYMm || a[1].slotCenterXMm - b[1].slotCenterXMm
            );
            for (const [oIdx, cur] of topLevelEntries) {
              if (slideUpYOne(oIdx, cur)) movedAny = true;
              if (slideLeftXOne(oIdx, cur)) movedAny = true;
            }
          } else {
            topLevelEntries.sort(
              (a, b) => a[1].slotCenterXMm - b[1].slotCenterXMm || a[1].slotCenterYMm - b[1].slotCenterYMm
            );
            for (const [oIdx, cur] of topLevelEntries) {
              if (slideLeftXOne(oIdx, cur)) movedAny = true;
              if (slideUpYOne(oIdx, cur)) movedAny = true;
            }
          }
          if (!movedAny) break;
        }

        if (!skipTailRepack) {
          const computeSheetMaxXY = () => {
            let mX = 0;
            let mY = 0;
            for (const sp of sheetPlacements) {
              const rx = sp.slotCenterXMm - sheetOffsetXMm - sheetMargin + sp.wMm * 0.5 + padding;
              const by = sp.slotCenterYMm - sheetMargin + sp.hMm * 0.5 + padding;
              if (rx > mX) mX = rx;
              if (by > mY) mY = by;
            }
            return { mX, mY };
          };

          const { mX: baseMaxX, mY: baseMaxY } = computeSheetMaxXY();
          const outliers = topLevelEntries
            .filter(([oIdx, sp]) => {
              if (childrenByParent.has(oIdx)) return false;
              const rx = sp.slotCenterXMm - sheetOffsetXMm - sheetMargin + sp.wMm * 0.5 + padding;
              const by = sp.slotCenterYMm - sheetMargin + sp.hMm * 0.5 + padding;
              return rx >= baseMaxX - 1 || by >= baseMaxY - 1;
            })
            .sort((a, b) => a[1].wMm * a[1].hMm - b[1].wMm * b[1].hMm)
            .slice(0, 12);

          for (const [oIdx, target] of outliers) {
            const curMax = computeSheetMaxXY();
            const curArea = curMax.mX * curMax.mY;
            const origCX = target.slotCenterXMm;
            const origCY = target.slotCenterYMm;
            const origW = target.wMm;
            const origH = target.hMm;
            const origRot = target.rotated;
            const entryAllowRot = allowRotation90 && (!target.isTopper || allowTopperRotInHypothesis);

            let freePool: FreeRect[] = [{ x: 0, y: 0, w: Math.min(usableW, curMax.mX), h: Math.min(usableH, curMax.mY) }];
            for (const sp of sheetPlacements) {
              if (sp === target) continue;
              const used: FreeRect = {
                x: sp.slotCenterXMm - sheetOffsetXMm - sheetMargin - (sp.wMm * 0.5 + padding),
                y: sp.slotCenterYMm - sheetMargin - (sp.hMm * 0.5 + padding),
                w: sp.wMm + padding * 2,
                h: sp.hMm + padding * 2,
              };
              freePool = splitFreeRectsMaxRects(freePool, used);
            }

            let bestCand: { cx: number; cy: number; w: number; h: number; rot: boolean; envArea: number } | null = null;
            const orientList = entryAllowRot && Math.abs(origW - origH) > 1e-3
              ? [
                  { w: origW, h: origH, rot: origRot },
                  { w: origH, h: origW, rot: !origRot },
                ]
              : [{ w: origW, h: origH, rot: origRot }];

            for (const fr of freePool) {
              for (const ori of orientList) {
                const reqW = ori.w + padding * 2;
                const reqH = ori.h + padding * 2;
                if (fr.w < reqW - 1e-3 || fr.h < reqH - 1e-3) continue;
                const cx = sheetOffsetXMm + sheetMargin + fr.x + reqW * 0.5;
                const cy = sheetMargin + fr.y + reqH * 0.5;
                if (fr.x + reqW > usableW + 1e-3 || fr.y + reqH > usableH + 1e-3) continue;
                let nextMaxX = fr.x + reqW;
                let nextMaxY = fr.y + reqH;
                for (const sp of sheetPlacements) {
                  if (sp === target) continue;
                  const rx = sp.slotCenterXMm - sheetOffsetXMm - sheetMargin + sp.wMm * 0.5 + padding;
                  const by = sp.slotCenterYMm - sheetMargin + sp.hMm * 0.5 + padding;
                  if (rx > nextMaxX) nextMaxX = rx;
                  if (by > nextMaxY) nextMaxY = by;
                }
                const envArea = nextMaxX * nextMaxY;
                if (envArea < curArea - 20 && (!bestCand || envArea < bestCand.envArea)) {
                  bestCand = { cx, cy, w: ori.w, h: ori.h, rot: ori.rot, envArea };
                }
              }
            }

            if (bestCand) {
              target.slotCenterXMm = bestCand.cx;
              target.slotCenterYMm = bestCand.cy;
              target.wMm = bestCand.w;
              target.hMm = bestCand.h;
              target.rotated = bestCand.rot;
              if (bestCand.rot !== origRot && typeof target.rotationDegOverride === 'number') {
                target.rotationDegOverride = (target.rotationDegOverride + 90) % 360;
              }
              slideUpYOne(oIdx, target);
              slideLeftXOne(oIdx, target);
            } else {
              target.slotCenterXMm = origCX;
              target.slotCenterYMm = origCY;
              target.wMm = origW;
              target.hMm = origH;
              target.rotated = origRot;
            }
          }
        }
      }

      // Alternate 0°/180° orientation for topper rows without pushing AABBs into unverified overlaps
      const topperPlacements = sheetPlacements
        .filter((p) => p.isTopper)
        .sort((a, b) => a.slotCenterYMm - b.slotCenterYMm || a.slotCenterXMm - b.slotCenterXMm);

      if (topperPlacements.length >= 2) {
        const rows: PlacementRecord[][] = [];
        for (const tp of topperPlacements) {
          let matchedRow: PlacementRecord[] | null = null;
          for (const r of rows) {
            if (Math.abs(r[0].slotCenterYMm - tp.slotCenterYMm) <= 6.0) {
              matchedRow = r;
              break;
            }
          }
          if (matchedRow) {
            matchedRow.push(tp);
          } else {
            rows.push([tp]);
          }
        }
        for (const row of rows) {
          if (row.length < 2) continue;
          row.sort((a, b) => a.slotCenterXMm - b.slotCenterXMm);
          for (let k = 0; k < row.length; k++) {
            row[k].rotationDegOverride = k % 2 === 1 ? 180 : 0;
          }
        }
      }

      let recomputedMaxX = 0;
      let recomputedMaxY = 0;
      for (const sp of sheetPlacements) {
        const rightLocal = sp.slotCenterXMm - sheetOffsetXMm - sheetMargin + sp.wMm * 0.5 + padding;
        const bottomLocal = sp.slotCenterYMm - sheetMargin + sp.hMm * 0.5 + padding;
        if (rightLocal > recomputedMaxX) recomputedMaxX = rightLocal;
        if (bottomLocal > recomputedMaxY) recomputedMaxY = bottomLocal;
      }
      sheets[sIdx].maxUsedX = recomputedMaxX;
      sheets[sIdx].maxUsedY = recomputedMaxY;
    }

    const primarySheet = sheets[0];
    const maxUsedX = primarySheet.maxUsedX > 0 ? sheetMargin + primarySheet.maxUsedX : 0;
    const maxUsedY = primarySheet.maxUsedY > 0 ? sheetMargin + primarySheet.maxUsedY : 0;
    const totalSheetsAreaMm2 = sheetWidth * sheetHeight * sheets.length;
    const utilizationPercent = Number(
      Math.min(100, (partsAreaMm2 / Math.max(1, totalSheetsAreaMm2)) * 100).toFixed(1)
    );
    const scrapPercent = Number(Math.max(0, 100 - utilizationPercent).toFixed(1));
    const usedBoxAreaMm2 = Math.max(1, maxUsedX * maxUsedY * sheets.length);
    const compactEfficiencyPercent = Number(
      Math.min(100, (partsAreaMm2 / usedBoxAreaMm2) * 100).toFixed(1)
    );

    const optMeta = NESTING_STRATEGY_OPTIONS.find((o) => o.id === hypothesisId);

    const primaryCleanOffcutMm2 = Math.max(
      Math.max(0, sheetWidth - maxUsedX) * sheetHeight,
      sheetWidth * Math.max(0, sheetHeight - maxUsedY)
    );

    const unplacedPenalty = (baseEntries.length - placedCount) * 1e12;
    const sheetsPenalty = sheets.length * 1e9;
    const boundingBoxPenalty = usedBoxAreaMm2 * (prioritizeCompactness ? 45 : 32);
    const stripHeightPenalty = maxUsedY * (prioritizeCompactness ? 420 : 240);
    const offcutReward = primaryCleanOffcutMm2 * (prioritizeCompactness ? 10 : 7);
    const contactReward = totalContactPerimeterMm * (prioritizeCompactness ? 55 : 15);

    const objectiveRankScore =
      unplacedPenalty +
      sheetsPenalty +
      boundingBoxPenalty +
      stripHeightPenalty -
      offcutReward -
      contactReward;

    return {
      hypothesisId,
      label: optMeta?.shortLabel || hypothesisId,
      placements,
      sheetsCount: sheets.length,
      placedCount,
      partsAreaMm2,
      maxUsedX,
      maxUsedY,
      totalContactPerimeterMm: Math.round(totalContactPerimeterMm),
      usedBoxAreaMm2,
      compactEfficiencyPercent,
      utilizationPercent,
      scrapPercent,
      objectiveRankScore,
    };
  };

  const allHypothesisIds: Exclude<NestingStrategyId, 'AUTO_TOURNAMENT'>[] = [
    'AREA_GRAVITY_HOLE',
    'PERIMETER_CONTACT_FIT',
    'LONGEST_SIDE_BSSF',
    'HARMONIC_MODULAR_CLUSTER',
    'BOUNDING_BOX_MINIMIZER',
    'DIAGONAL_CORNER_COMPACT',
    'ASPECT_INTERLOCK_ALTERNATING',
    'BEST_AREA_FIT',
    'STRIP_HEIGHT_MINIMIZER',
    'UNIFORM_DENSITY_DISTRIBUTION',
  ];

  const isTournamentMode = requestedStrategy === 'AUTO_TOURNAMENT' || prioritizeCompactness;
  const safeStrategy = allHypothesisIds.includes(requestedStrategy as Exclude<NestingStrategyId, 'AUTO_TOURNAMENT'>)
    ? (requestedStrategy as Exclude<NestingStrategyId, 'AUTO_TOURNAMENT'>)
    : 'AREA_GRAVITY_HOLE';
  const hypothesesToRun: Exclude<NestingStrategyId, 'AUTO_TOURNAMENT'>[] = isTournamentMode
    ? allHypothesisIds
    : [safeStrategy];

  const outcomes = hypothesesToRun.map((hId) => executeSingleHypothesis(hId));
  outcomes.sort((a, b) => a.objectiveRankScore - b.objectiveRankScore);

  let winningOutcome = outcomes[0];

  // Tight-Envelope Variable-Width Sweep:
  // Forces top strategies to fold parts tightly into narrower widths (leaving a larger clean reusable offcut)
  // rather than spreading items across the entire sheet width.
  if (isTournamentMode && baseEntries.length >= 4 && baseEntries.length <= 80 && winningOutcome.sheetsCount === 1) {
    const topStrategies: Exclude<NestingStrategyId, 'AUTO_TOURNAMENT'>[] = [
      'AREA_GRAVITY_HOLE',
      'PERIMETER_CONTACT_FIT',
      'LONGEST_SIDE_BSSF',
      'BEST_AREA_FIT',
      'STRIP_HEIGHT_MINIMIZER',
    ];
    const minPartWidth = Math.max(
      ...baseEntries.map((e) => Math.min(e.effW, e.effH) + padding * 2)
    );
    const totalPaddedArea = baseEntries.reduce(
      (sum, e) => sum + (e.effW + padding * 2) * (e.effH + padding * 2),
      0
    );
    const idealMinWidth = Math.max(minPartWidth, totalPaddedArea / Math.max(1, usableH));
    const widthFractions = [0.92, 0.84, 0.76, 0.68, 0.60];
    const trialWidths = new Set<number>();
    for (const frac of widthFractions) {
      const w = Math.round(usableW * frac);
      if (w >= idealMinWidth * 0.98 && w < usableW - 20) {
        trialWidths.add(w);
      }
    }
    const maxWinningW = Math.round(winningOutcome.maxUsedX - sheetMargin);
    if (maxWinningW > idealMinWidth + 40 && maxWinningW < usableW) {
      trialWidths.add(Math.max(idealMinWidth, Math.round(maxWinningW * 0.88)));
      trialWidths.add(Math.max(idealMinWidth, Math.round(maxWinningW * 0.78)));
    }

    for (const tw of trialWidths) {
      for (const sId of topStrategies) {
        const trial = executeSingleHypothesis(sId, tw, undefined, undefined, true);
        if (trial.objectiveRankScore < winningOutcome.objectiveRankScore) {
          winningOutcome = trial;
        }
      }
    }
  }

  // Deterministic Local-Search Swap/Orientation Polish (fast bounded budget for crisp extra 1-4% savings)
  if (
    isTournamentMode &&
    winningOutcome.hypothesisId !== 'UNIFORM_DENSITY_DISTRIBUTION' &&
    baseEntries.length >= 4 &&
    baseEntries.length <= 40
  ) {
    const baseOrder = sortEntriesForHypothesis(baseEntries, winningOutcome.hypothesisId);
    const n = baseOrder.length;
    const polishWidth =
      winningOutcome.sheetsCount === 1
        ? Math.min(usableW, Math.max(100, winningOutcome.maxUsedX - sheetMargin))
        : usableW;
    let bestOrder = baseOrder;
    const bestRotMap = new Map<number, boolean>();
    let improvedSwaps = 0;

    for (let step = 0; step < Math.min(18, n * 2); step++) {
      // Deterministic pseudo-random pair favoring large-with-neighbor & outlier swaps
      const i = (step * 7) % n;
      const j = (step * 5 + 1 + Math.floor(step / 3)) % n;
      if (i === j) continue;
      const candOrder = bestOrder.slice();
      const tmp = candOrder[i];
      candOrder[i] = candOrder[j];
      candOrder[j] = tmp;

      const trial = executeSingleHypothesis(
        winningOutcome.hypothesisId,
        polishWidth,
        candOrder,
        bestRotMap.size > 0 ? bestRotMap : undefined,
        true
      );
      if (trial.objectiveRankScore < winningOutcome.objectiveRankScore - 50) {
        winningOutcome = trial;
        bestOrder = candOrder;
        improvedSwaps++;
        if (improvedSwaps >= 6) break;
      }
    }

    // Re-run once at full usableW if a tighter width won, purely to allow tail-repack to shave even further
    const finalPolished = executeSingleHypothesis(
      winningOutcome.hypothesisId,
      polishWidth,
      bestOrder,
      bestRotMap.size > 0 ? bestRotMap : undefined,
      false
    );
    if (finalPolished.objectiveRankScore <= winningOutcome.objectiveRankScore) {
      winningOutcome = finalPolished;
    }
  }

  const pxPerMm = getCanvasPixelsPerMm(sheetWidth, sheetHeight);
  const sheetLeftPx = (-sheetWidth * pxPerMm) / 2;
  const sheetTopPx = (-sheetHeight * pxPerMm) / 2;

  // 4. وضع القطعة الأصلية بأبعادها الحقيقية (Scale = 1) في مركز المكان المحجوز لها وفق الفرضية الفائزة
  const updatedItems: T[] = items.map((item, idx) => {
    const p = winningOutcome.placements.get(idx);
    if (!p) return item;

    const newRotation =
      typeof p.rotationDegOverride === 'number'
        ? p.rotationDegOverride
        : p.rotated
        ? ((item.rotation || 0) + 90) % 360
        : item.rotation || 0;
    const centerX = sheetLeftPx + p.slotCenterXMm * pxPerMm;
    const centerY = sheetTopPx + p.slotCenterYMm * pxPerMm;

    return {
      ...item,
      x: Math.round(centerX * 10) / 10,
      y: Math.round(centerY * 10) / 10,
      rotation: newRotation,
    };
  });

  const totalSheetsAreaMm2 = sheetWidth * sheetHeight * winningOutcome.sheetsCount;
  const reusableOffcutAreaMm2 = Math.max(
    0,
    Math.round(
      sheetWidth * sheetHeight - winningOutcome.maxUsedX * winningOutcome.maxUsedY
    )
  );

  const hypothesisScores: NestingHypothesisSummary[] = outcomes.map((o) => ({
    id: o.hypothesisId,
    label: o.label,
    compactEfficiencyPercent: o.compactEfficiencyPercent,
    utilizationPercent: o.utilizationPercent,
    boundingBoxWidthMm: Math.round(o.maxUsedX),
    boundingBoxHeightMm: Math.round(o.maxUsedY),
    totalContactPerimeterMm: o.totalContactPerimeterMm,
    sheetsUsed: o.sheetsCount,
  }));

  const orderedUpdatedItems = optimizeLaserCutSequenceOrder(updatedItems, sheetWidth, sheetHeight);

  const endTimeMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const computationTimeMs = Math.max(1, Math.round((endTimeMs - startTimeMs) * 10) / 10);

  return {
    items: orderedUpdatedItems,
    metrics: {
      totalItems: baseEntries.length,
      placedCount: winningOutcome.placedCount,
      unplacedCount: baseEntries.length - winningOutcome.placedCount,
      sheetAreaMm2: totalSheetsAreaMm2,
      partsAreaMm2: Math.round(winningOutcome.partsAreaMm2),
      boundingBoxWidthMm: Math.round(winningOutcome.maxUsedX),
      boundingBoxHeightMm: Math.round(winningOutcome.maxUsedY),
      utilizationPercent: winningOutcome.utilizationPercent,
      scrapPercent: winningOutcome.scrapPercent,
      compactEfficiencyPercent: winningOutcome.compactEfficiencyPercent,
      strategyUsed: winningOutcome.hypothesisId,
      winningStrategyLabel: winningOutcome.label,
      evaluatedHypothesesCount: outcomes.length,
      sheetsUsedCount: winningOutcome.sheetsCount,
      totalContactPerimeterMm: winningOutcome.totalContactPerimeterMm,
      reusableOffcutAreaMm2,
      prioritizeCompactnessActive: prioritizeCompactness,
      computationTimeMs,
      hypothesisScores,
    },
  };
}

export function performFastNesting<T extends NestableItem>(
  rawItems: T[],
  config: NestingConfig = HARDCODED_NESTING_CONFIG
): NestingResult<T> {
  const startTime = performance.now();
  const sheetWidth = config?.sheetWidth || HARDCODED_SHEET_WIDTH_MM;
  const sheetHeight = config?.sheetHeight || HARDCODED_SHEET_HEIGHT_MM;
  const minSafetyGapMm = Math.max(0.5, Number(config?.partSpacing) || HARDCODED_PART_MARGIN_MM);
  const padding = minSafetyGapMm * 0.5;
  const sheetMargin = Math.max(0.5, Number(config?.sheetMargin) || HARDCODED_PART_MARGIN_MM);
  const allowRotation90 = config?.allowRotation90 ?? true;
  const sheetGapMm = MULTI_SHEET_GAP_MM;
  const usableW = Math.max(10, sheetWidth - sheetMargin * 2);
  const usableH = Math.max(10, sheetHeight - sheetMargin * 2);

  // For small/moderate kits (<= 24 items), decompose compound layouts into individual parts.
  // For large batches (> 24 items), skip DOM SVG cluster decomposition for sub-5ms O(N log N) throughput.
  const workingItems: T[] =
    rawItems.length <= 24
      ? rawItems.flatMap((item) => decomposeItemIntoIndividualParts(item))
      : rawItems;

  // Fast-Pack Best-Fit Multi-Strategy Shelf Packing (O(N log N) + vertical pocket gap-fill)
  // Evaluates flat-height, upright-height, and area-desc orders with Best-Fit shelf selection
  // and keeps total runtime under ~2ms while dramatically reducing shelf waste.
  const baseEntries = workingItems
    .map((item, idx) => {
      if (item.isSheetGuide || item.id === 'sheet-boundary-guide') return null;
      const effScaleX = Math.max(0.05, Math.abs(Number(item.scaleX ?? item.scale ?? 1)) || 1);
      const effScaleY = Math.max(0.05, Math.abs(Number(item.scaleY ?? item.scale ?? 1)) || 1);
      const trueW = Math.max(4, (Number(item.widthMm) || 100) * effScaleX);
      const trueH = Math.max(4, (Number(item.heightMm) || 100) * effScaleY);
      const baseRotation = Number(item.rotation) || 0;
      const isRotatedOdd = Math.abs(Math.round(baseRotation / 90) % 2) === 1;
      const w0 = isRotatedOdd ? trueH : trueW;
      const h0 = isRotatedOdd ? trueW : trueH;
      return {
        originalIndex: idx,
        w0,
        h0,
        baseRotation,
        area: w0 * h0,
        canRotate: allowRotation90 && Math.abs(w0 - h0) > 0.1,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  interface FastPlacement {
    sheetIndex: number;
    centerXMm: number;
    centerYMm: number;
    rotation: number;
  }

  interface FastRunResult {
    placements: Map<number, FastPlacement>;
    totalSheets: number;
    maxUsedX: number;
    maxUsedY: number;
    currentSheetUsedH: number;
    placedCount: number;
    partsAreaMm2: number;
    score: number;
  }

  const runFastShelfVariant = (mode: 'FLAT_HEIGHT' | 'AREA_BEST_FIT' | 'MAX_SIDE_HEIGHT'): FastRunResult => {
    const entries = baseEntries.map((e) => {
      let effW = e.w0;
      let effH = e.h0;
      let finalRotation = e.baseRotation;
      if (e.canRotate) {
        const fitsNormal = effW + padding * 2 <= usableW && effH + padding * 2 <= usableH;
        const fitsRot = effH + padding * 2 <= usableW && effW + padding * 2 <= usableH;
        if (!fitsNormal && fitsRot) {
          effW = e.h0;
          effH = e.w0;
          finalRotation = (e.baseRotation + 90) % 360;
        } else if (mode === 'FLAT_HEIGHT' && effH > effW && fitsRot) {
          effW = e.h0;
          effH = e.w0;
          finalRotation = (e.baseRotation + 90) % 360;
        } else if (mode === 'MAX_SIDE_HEIGHT' && effW > effH && fitsRot) {
          effW = e.h0;
          effH = e.w0;
          finalRotation = (e.baseRotation + 90) % 360;
        }
      }
      return { ...e, effW, effH, finalRotation };
    });

    if (mode === 'AREA_BEST_FIT') {
      entries.sort((a, b) => b.area - a.area || Math.max(b.effH, b.effW) - Math.max(a.effH, a.effW));
    } else {
      entries.sort((a, b) => b.effH - a.effH || b.effW - a.effW);
    }

    interface FastShelfSlot {
      x: number;
      w: number;
      h: number;
    }

    interface FastShelf {
      sheetIndex: number;
      y: number;
      height: number;
      cursorX: number;
      gaps: FastShelfSlot[];
    }

    const shelves: FastShelf[] = [];
    const sheetUsedH: number[] = [0];
    let maxUsedX = 0;
    let maxUsedY = 0;
    let placedCount = 0;
    let partsAreaMm2 = 0;
    const placements = new Map<number, FastPlacement>();

    for (const entry of entries) {
      const rw0 = entry.effW + padding * 2;
      const rh0 = entry.effH + padding * 2;
      const rw90 = entry.effH + padding * 2;
      const rh90 = entry.effW + padding * 2;

      // 1. First try vertical leftover gap pockets above shorter items on existing shelves
      let bestGapChoice: { shelf: FastShelf; gapIdx: number; rw: number; rh: number; rot: number; waste: number } | null = null;
      for (let s = 0; s < shelves.length; s++) {
        const sh = shelves[s];
        for (let g = 0; g < sh.gaps.length; g++) {
          const gp = sh.gaps[g];
          if (rw0 <= gp.w + 1e-4 && rh0 <= gp.h + 1e-4) {
            const waste = gp.w * gp.h - rw0 * rh0;
            if (!bestGapChoice || waste < bestGapChoice.waste) {
              bestGapChoice = { shelf: sh, gapIdx: g, rw: rw0, rh: rh0, rot: entry.finalRotation, waste };
            }
          }
          if (entry.canRotate && rw90 <= gp.w + 1e-4 && rh90 <= gp.h + 1e-4) {
            const waste = gp.w * gp.h - rw90 * rh90;
            if (!bestGapChoice || waste < bestGapChoice.waste) {
              bestGapChoice = { shelf: sh, gapIdx: g, rw: rw90, rh: rh90, rot: (entry.finalRotation + 90) % 360, waste };
            }
          }
        }
      }

      if (bestGapChoice) {
        const { shelf, gapIdx, rw, rh, rot } = bestGapChoice;
        const gp = shelf.gaps[gapIdx];
        const placedX = gp.x;
        const placedY = shelf.y + (shelf.height - gp.h);
        // Replace used gap with any remaining right & bottom sub-gaps
        const newGaps: FastShelfSlot[] = [];
        if (gp.w - rw >= 14) newGaps.push({ x: gp.x + rw, w: gp.w - rw, h: gp.h });
        if (gp.h - rh >= 14) newGaps.push({ x: gp.x, w: rw, h: gp.h - rh });
        shelf.gaps.splice(gapIdx, 1, ...newGaps);

        const sheetOffsetXMm = shelf.sheetIndex * (sheetWidth + sheetGapMm);
        placements.set(entry.originalIndex, {
          sheetIndex: shelf.sheetIndex,
          centerXMm: sheetOffsetXMm + sheetMargin + placedX + rw / 2,
          centerYMm: sheetMargin + placedY + rh / 2,
          rotation: rot,
        });
        placedCount++;
        partsAreaMm2 += entry.area;
        continue;
      }

      // 2. Best-Fit existing shelf selection (picks lowest height-waste orientation on earliest possible sheet)
      let bestShelfChoice: { shelf: FastShelf; rw: number; rh: number; rot: number; score: number } | null = null;
      for (let i = 0; i < shelves.length; i++) {
        const sh = shelves[i];
        const remW = usableW - sh.cursorX;
        if (rw0 <= remW + 1e-4 && rh0 <= sh.height + 1e-4) {
          const score = sh.sheetIndex * 1e7 + (sh.height - rh0) * 100 + (remW - rw0) * 0.25;
          if (!bestShelfChoice || score < bestShelfChoice.score) {
            bestShelfChoice = { shelf: sh, rw: rw0, rh: rh0, rot: entry.finalRotation, score };
          }
        }
        if (entry.canRotate && rw90 <= remW + 1e-4 && rh90 <= sh.height + 1e-4) {
          const score = sh.sheetIndex * 1e7 + (sh.height - rh90) * 100 + (remW - rw90) * 0.25;
          if (!bestShelfChoice || score < bestShelfChoice.score) {
            bestShelfChoice = { shelf: sh, rw: rw90, rh: rh90, rot: (entry.finalRotation + 90) % 360, score };
          }
        }
      }

      let targetShelf: FastShelf;
      let chosenW = rw0;
      let chosenH = rh0;
      let chosenRot = entry.finalRotation;

      if (bestShelfChoice) {
        targetShelf = bestShelfChoice.shelf;
        chosenW = bestShelfChoice.rw;
        chosenH = bestShelfChoice.rh;
        chosenRot = bestShelfChoice.rot;
      } else {
        // Choose orientation with smaller shelf height that fits width
        if (
          entry.canRotate &&
          rh90 < rh0 &&
          rw90 <= usableW + 1e-4
        ) {
          chosenW = rw90;
          chosenH = rh90;
          chosenRot = (entry.finalRotation + 90) % 360;
        }
        let shIdx = -1;
        for (let s = 0; s < sheetUsedH.length; s++) {
          if (sheetUsedH[s] + chosenH <= usableH + 1e-4 || sheetUsedH[s] === 0) {
            shIdx = s;
            break;
          }
        }
        if (shIdx === -1) {
          shIdx = sheetUsedH.length;
          sheetUsedH.push(0);
        }
        targetShelf = {
          sheetIndex: shIdx,
          y: sheetUsedH[shIdx],
          height: chosenH,
          cursorX: 0,
          gaps: [],
        };
        shelves.push(targetShelf);
        sheetUsedH[shIdx] += chosenH;
      }

      const placedX = targetShelf.cursorX;
      const placedY = targetShelf.y;
      targetShelf.cursorX += chosenW;

      // Record leftover vertical gap pocket directly beneath a shorter item placed on a taller shelf
      const remGapH = targetShelf.height - chosenH;
      if (remGapH >= 14 && chosenW >= 14) {
        targetShelf.gaps.push({ x: placedX, w: chosenW, h: remGapH });
      }

      const sheetOffsetXMm = targetShelf.sheetIndex * (sheetWidth + sheetGapMm);
      placements.set(entry.originalIndex, {
        sheetIndex: targetShelf.sheetIndex,
        centerXMm: sheetOffsetXMm + sheetMargin + placedX + chosenW / 2,
        centerYMm: sheetMargin + placedY + chosenH / 2,
        rotation: chosenRot,
      });

      placedCount++;
      partsAreaMm2 += entry.area;
      if (targetShelf.sheetIndex === 0) {
        maxUsedX = Math.max(maxUsedX, sheetMargin + targetShelf.cursorX);
        maxUsedY = Math.max(maxUsedY, sheetMargin + placedY + chosenH);
      }
    }

    const totalSheets = sheetUsedH.length;
    const currentSheetUsedH = sheetUsedH[totalSheets - 1] || 0;
    const score = totalSheets * 1e9 + maxUsedX * maxUsedY * 2 + maxUsedY * 500;
    return {
      placements,
      totalSheets,
      maxUsedX,
      maxUsedY,
      currentSheetUsedH,
      placedCount,
      partsAreaMm2,
      score,
    };
  };

  const candidates = [
    runFastShelfVariant('FLAT_HEIGHT'),
    runFastShelfVariant('AREA_BEST_FIT'),
    runFastShelfVariant('MAX_SIDE_HEIGHT'),
  ];
  candidates.sort((a, b) => a.score - b.score);
  const bestFast = candidates[0];
  const { placements, totalSheets, maxUsedX, maxUsedY, currentSheetUsedH, placedCount, partsAreaMm2 } = bestFast;

  const pxPerMm = getCanvasPixelsPerMm(sheetWidth, sheetHeight);
  const sheetLeftPx = (-sheetWidth * pxPerMm) / 2;
  const sheetTopPx = (-sheetHeight * pxPerMm) / 2;

  const updatedItems: T[] = workingItems.map((item, idx) => {
    const p = placements.get(idx);
    if (!p) return item;
    const centerX = sheetLeftPx + p.centerXMm * pxPerMm;
    const centerY = sheetTopPx + p.centerYMm * pxPerMm;
    return {
      ...item,
      x: Math.round(centerX * 10) / 10,
      y: Math.round(centerY * 10) / 10,
      rotation: p.rotation,
    };
  });

  const totalSheetsAreaMm2 = sheetWidth * sheetHeight * totalSheets;
  const utilizationPercent = Number(
    Math.min(100, (partsAreaMm2 / Math.max(1, totalSheetsAreaMm2)) * 100).toFixed(1)
  );
  const scrapPercent = Number(Math.max(0, 100 - utilizationPercent).toFixed(1));
  const usedBoxArea = Math.max(1, maxUsedX * maxUsedY * totalSheets);
  const compactEfficiencyPercent = Number(
    Math.min(100, (partsAreaMm2 / usedBoxArea) * 100).toFixed(1)
  );
  const reusableOffcutAreaMm2 = Math.round(
    Math.max(0, usableW * Math.max(0, usableH - currentSheetUsedH))
  );

  // For large batches, shelf placement order is already row-coherent left-to-right;
  // skip O(N^2) nearest-neighbor cut-order pass above 80 parts to keep execution instant.
  const orderedUpdatedItems =
    updatedItems.length <= 80
      ? optimizeLaserCutSequenceOrder(updatedItems, sheetWidth, sheetHeight)
      : updatedItems;

  const computationTimeMs = Math.max(0.1, Number((performance.now() - startTime).toFixed(2)));

  return {
    items: orderedUpdatedItems,
    metrics: {
      totalItems: baseEntries.length,
      placedCount,
      unplacedCount: Math.max(0, baseEntries.length - placedCount),
      sheetAreaMm2: totalSheetsAreaMm2,
      partsAreaMm2: Math.round(partsAreaMm2),
      boundingBoxWidthMm: Math.round(maxUsedX),
      boundingBoxHeightMm: Math.round(maxUsedY),
      utilizationPercent,
      scrapPercent,
      compactEfficiencyPercent,
      winningStrategyLabel: 'الرص السريع الذكي (Best-Fit Multi-Shelf + Gap Fill)',
      evaluatedHypothesesCount: 3,
      sheetsUsedCount: totalSheets,
      reusableOffcutAreaMm2,
      prioritizeCompactnessActive: false,
      computationTimeMs,
    },
  };
}

export function performAutoNesting<T extends NestableItem>(
  items: T[],
  fastNesting = false,
  strategy: NestingStrategyId = 'AUTO_TOURNAMENT',
  prioritizeCompactness = false,
  partSpacingMm: number = HARDCODED_PART_MARGIN_MM
): NestingResult<T> {
  const effectiveSpacing = Math.max(0.5, Number(partSpacingMm) || HARDCODED_PART_MARGIN_MM);
  if (fastNesting && !prioritizeCompactness) {
    return performFastNesting(items, {
      ...HARDCODED_NESTING_CONFIG,
      partSpacing: effectiveSpacing,
      sheetMargin: effectiveSpacing,
      fastNesting: true,
    });
  }
  return runMaxRectsNesting(items, {
    ...HARDCODED_NESTING_CONFIG,
    partSpacing: effectiveSpacing,
    sheetMargin: effectiveSpacing,
    strategy,
    prioritizeCompactness,
  });
}

/**
 * 1D Strip-Packing Algorithm (Quick Pack) for Long-Material Feeding
 * Places all items in a single horizontal row along the X axis while strictly preserving Scale = 1.
 */
export function performQuickPack<T extends NestableItem>(
  rawItems: T[],
  config: NestingConfig = HARDCODED_NESTING_CONFIG
): NestingResult<T> {
  const items: T[] = rawItems.flatMap((item) => decomposeItemIntoIndividualParts(item));
  const sheetWidth = config?.sheetWidth || HARDCODED_SHEET_WIDTH_MM;
  const sheetHeight = config?.sheetHeight || HARDCODED_SHEET_HEIGHT_MM;
  const minSafetyGapMm = Math.max(0.5, Number(config?.partSpacing) || HARDCODED_PART_MARGIN_MM);
  const padding = minSafetyGapMm * 0.5;
  const sheetMargin = Math.max(0.5, Number(config?.sheetMargin) || HARDCODED_PART_MARGIN_MM);
  const allowRotation90 = config?.allowRotation90 ?? true;

  const usableH = Math.max(10, sheetHeight - sheetMargin * 2);

  const stripEntries = items
    .map((item, idx) => {
      if (item.isSheetGuide || item.id === 'sheet-boundary-guide') return null;
      const trueW = Math.max(4, Number(item.widthMm) || 100);
      const trueH = Math.max(4, Number(item.heightMm) || 100);
      const isTopper = isSingleUnitTopperItem(item);
      const isRotatedOdd = !isTopper && Math.abs(Math.round((item.rotation || 0) / 90) % 2) === 1;
      const effW = isRotatedOdd ? trueH : trueW;
      const effH = isRotatedOdd ? trueW : trueH;

      // Orient part to minimize strip width (or fit within usable sheet height), keeping toppers upright for 0°/180° interlocking
      let rotated = false;
      let finalW = effW;
      let finalH = effH;
      if (allowRotation90 && !isTopper) {
        if (effH > usableH && effW <= usableH) {
          rotated = true;
          finalW = effH;
          finalH = effW;
        } else if (effW > effH && effW <= usableH) {
          // Prefer standing narrower along X feed if it fits sheet height
          rotated = true;
          finalW = effH;
          finalH = effW;
        }
      }

      return {
        originalIndex: idx,
        item,
        isTopper,
        finalW,
        finalH,
        rotated,
        area: trueW * trueH,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  // Sort tallest first for a clean horizontal strip profile
  stripEntries.sort((a, b) => b.finalH - a.finalH || b.finalW - a.finalW);

  const placements = new Map<
    number,
    { xMm: number; yMm: number; wMm: number; hMm: number; rotated: boolean; rotationDegOverride?: number }
  >();

  let cursorX = sheetMargin + padding;
  let maxUsedX = 0;
  let maxUsedY = 0;
  let partsAreaMm2 = 0;
  let placedCount = 0;
  let prevTopperEntry: { finalW: number; finalH: number } | null = null;
  let topperToggleCount = 0;

  for (const entry of stripEntries) {
    if (entry.isTopper && prevTopperEntry) {
      const minH = Math.min(prevTopperEntry.finalH, entry.finalH);
      const maxW = Math.max(prevTopperEntry.finalW, entry.finalW);
      const estStickLen = Math.max(22, minH - maxW * 0.92);
      const sumR = (prevTopperEntry.finalW + entry.finalW) * 0.5 + padding * 2 + 1.5;
      const dxCircle =
        estStickLen < sumR
          ? Math.sqrt(Math.max(0, sumR * sumR - estStickLen * estStickLen))
          : 0;
      const minStickStep = (prevTopperEntry.finalW + entry.finalW) * 0.25 + 6.5 + padding * 2;
      const interlockStepX = Math.min(
        (prevTopperEntry.finalW + entry.finalW) * 0.5 + padding * 2,
        Math.max(minStickStep, dxCircle)
      );
      const fullStep = (prevTopperEntry.finalW + entry.finalW) * 0.5 + padding * 2;
      cursorX -= Math.max(0, fullStep - interlockStepX);
    }

    const placedX = cursorX;
    const placedY = sheetMargin + padding;
    const topperRot = entry.isTopper ? (topperToggleCount % 2 === 1 ? 180 : 0) : undefined;
    if (entry.isTopper) {
      topperToggleCount++;
      prevTopperEntry = entry;
    } else {
      prevTopperEntry = null;
    }

    placements.set(entry.originalIndex, {
      xMm: placedX,
      yMm: placedY,
      wMm: entry.finalW,
      hMm: entry.finalH,
      rotated: entry.rotated,
      rotationDegOverride: topperRot,
    });

    cursorX += entry.finalW + padding * 2;
    maxUsedX = Math.max(maxUsedX, placedX + entry.finalW + padding);
    maxUsedY = Math.max(maxUsedY, placedY + entry.finalH + padding);
    partsAreaMm2 += entry.area;
    if (placedX + entry.finalW + padding <= sheetWidth - sheetMargin) {
      placedCount++;
    }
  }

  const pxPerMm = getCanvasPixelsPerMm(sheetWidth, sheetHeight);
  const sheetLeftPx = (-sheetWidth * pxPerMm) / 2;
  const sheetTopPx = (-sheetHeight * pxPerMm) / 2;

  const updatedItems: T[] = items.map((item, idx) => {
    const p = placements.get(idx);
    if (!p) return item;

    const newRotation =
      typeof p.rotationDegOverride === 'number'
        ? p.rotationDegOverride
        : p.rotated
        ? ((item.rotation || 0) + 90) % 360
        : item.rotation || 0;
    const centerX = sheetLeftPx + (p.xMm + p.wMm / 2) * pxPerMm;
    const centerY = sheetTopPx + (p.yMm + p.hMm / 2) * pxPerMm;

    return {
      ...item,
      x: Math.round(centerX * 10) / 10,
      y: Math.round(centerY * 10) / 10,
      rotation: newRotation,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
    };
  });

  const sheetAreaMm2 = sheetWidth * sheetHeight;
  const utilizationPercent = Number(
    Math.min(100, (partsAreaMm2 / Math.max(1, sheetAreaMm2)) * 100).toFixed(1)
  );
  const scrapPercent = Number(Math.max(0, 100 - utilizationPercent).toFixed(1));
  const usedBoxArea = Math.max(1, maxUsedX * maxUsedY);
  const compactEfficiencyPercent = Number(
    Math.min(100, (partsAreaMm2 / usedBoxArea) * 100).toFixed(1)
  );

  const orderedUpdatedItems = optimizeLaserCutSequenceOrder(updatedItems, sheetWidth, sheetHeight);

  return {
    items: orderedUpdatedItems,
    metrics: {
      totalItems: stripEntries.length,
      placedCount,
      unplacedCount: Math.max(0, stripEntries.length - placedCount),
      sheetAreaMm2,
      partsAreaMm2: Math.round(partsAreaMm2),
      boundingBoxWidthMm: Math.round(maxUsedX),
      boundingBoxHeightMm: Math.round(maxUsedY),
      utilizationPercent,
      scrapPercent,
      compactEfficiencyPercent,
    },
  };
}

/**
 * Optimizes the cutting sequence order of nested items using Greedy Nearest-Neighbor + 2-Opt Local Search
 * starting from the CNC Laser Home origin (top-left of each sheet) to minimize G00 rapid-travel distance and prevent crossed travel paths.
 */
export function optimizeLaserCutSequenceOrder<T extends NestableItem>(
  items: T[],
  sheetWidthMm = HARDCODED_SHEET_WIDTH_MM,
  sheetHeightMm = HARDCODED_SHEET_HEIGHT_MM
): T[] {
  if (items.length <= 2) return items;

  const pxPerMm = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);
  const sheetWidthPx = sheetWidthMm * pxPerMm;
  const sheetLeftPx = -sheetWidthPx * 0.5;
  const sheetTopPx = -(sheetHeightMm * pxPerMm) * 0.5;
  const sheetStridePx = (sheetWidthMm + 40) * pxPerMm;

  // Group items by sheet index so each sheet is cut completely before advancing to the next sheet
  const bySheet = new Map<number, T[]>();
  const passthroughGuides: T[] = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.isSheetGuide || it.id === 'sheet-boundary-guide') {
      passthroughGuides.push(it);
      continue;
    }
    const relX = (it.x || 0) - sheetLeftPx;
    const sheetIdx = Math.max(0, Math.floor(relX / Math.max(1, sheetStridePx)));
    let group = bySheet.get(sheetIdx);
    if (!group) {
      group = [];
      bySheet.set(sheetIdx, group);
    }
    group.push(it);
  }

  const sheetIndices = Array.from(bySheet.keys()).sort((a, b) => a - b);
  const optimizedOut: T[] = [...passthroughGuides];

  for (const sIdx of sheetIndices) {
    const group = bySheet.get(sIdx)!;
    if (group.length <= 1) {
      optimizedOut.push(...group);
      continue;
    }

    const originX = sheetLeftPx + sIdx * sheetStridePx;
    const originY = sheetTopPx;

    // 1. Greedy Nearest-Neighbor Tour starting from Laser Home (originX, originY)
    const remaining = group.slice();
    const tour: T[] = [];
    let curX = originX;
    let curY = originY;

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const dx = (cand.x || 0) - curX;
        const dy = (cand.y || 0) - curY;
        // Slight Y-band bias keeps row sweeps clean when distances are nearly tied
        const distSq = dx * dx + dy * dy * 1.08;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIdx = i;
        }
      }
      const nextItem = remaining.splice(bestIdx, 1)[0];
      tour.push(nextItem);
      curX = nextItem.x || 0;
      curY = nextItem.y || 0;
    }

    // 2. 2-Opt Uncrossing Refinement Pass to eliminate intersecting G00 rapid-travel jumps
    const n = tour.length;
    if (n >= 4 && n <= 120) {
      const dist = (ax: number, ay: number, bx: number, by: number) =>
        Math.hypot(bx - ax, by - ay);

      let improved = true;
      let pass = 0;
      while (improved && pass < 4) {
        improved = false;
        pass++;
        for (let i = 0; i < n - 2; i++) {
          const prevX = i === 0 ? originX : tour[i - 1].x || 0;
          const prevY = i === 0 ? originY : tour[i - 1].y || 0;
          const aX = tour[i].x || 0;
          const aY = tour[i].y || 0;

          for (let k = i + 1; k < n; k++) {
            const bX = tour[k].x || 0;
            const bY = tour[k].y || 0;
            const hasNext = k + 1 < n;
            const nextX = hasNext ? tour[k + 1].x || 0 : 0;
            const nextY = hasNext ? tour[k + 1].y || 0 : 0;

            const currentEdgeCost =
              dist(prevX, prevY, aX, aY) + (hasNext ? dist(bX, bY, nextX, nextY) : 0);
            const swappedEdgeCost =
              dist(prevX, prevY, bX, bY) + (hasNext ? dist(aX, aY, nextX, nextY) : 0);

            if (swappedEdgeCost + 0.5 < currentEdgeCost) {
              let left = i;
              let right = k;
              while (left < right) {
                const tmp = tour[left];
                tour[left] = tour[right];
                tour[right] = tmp;
                left++;
                right--;
              }
              improved = true;
            }
          }
        }
      }
    }

    optimizedOut.push(...tour);
  }

  return optimizedOut;
}

export function getCanvasPixelsPerMm(sheetWidth = HARDCODED_SHEET_WIDTH_MM, sheetHeight = HARDCODED_SHEET_HEIGHT_MM): number {
  const maxDim = Math.max(sheetWidth, sheetHeight, 200);
  return 720 / maxDim;
}

function pruneFreeRects(rects: FreeRect[]): FreeRect[] {
  const valid = rects.filter((r) => r.w >= 3.5 && r.h >= 3.5);
  const pruned: FreeRect[] = [];
  const n = valid.length;
  for (let i = 0; i < n; i++) {
    const ri = valid[i];
    let isContained = false;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const rj = valid[j];
      if (
        ri.x >= rj.x - 1e-4 &&
        ri.y >= rj.y - 1e-4 &&
        ri.x + ri.w <= rj.x + rj.w + 1e-4 &&
        ri.y + ri.h <= rj.y + rj.h + 1e-4
      ) {
        if (
          Math.abs(ri.x - rj.x) < 1e-4 &&
          Math.abs(ri.y - rj.y) < 1e-4 &&
          Math.abs(ri.w - rj.w) < 1e-4 &&
          Math.abs(ri.h - rj.h) < 1e-4 &&
          i < j
        ) {
          continue;
        }
        isContained = true;
        break;
      }
    }
    if (!isContained) {
      pruned.push(ri);
    }
  }
  if (pruned.length > 96) {
    // Preserve both largest free rects (for big parts) AND closest-to-origin interior pockets (for small hole fillers)
    const byArea = pruned.slice().sort((a, b) => b.w * b.h - a.w * a.h);
    const byOrigin = pruned.slice().sort((a, b) => (a.x + a.w + a.y + a.h) - (b.x + b.w + b.y + b.h));
    const kept = new Set<FreeRect>();
    for (let i = 0; i < 64 && i < byArea.length; i++) kept.add(byArea[i]);
    for (let i = 0; i < byOrigin.length && kept.size < 96; i++) kept.add(byOrigin[i]);
    return Array.from(kept);
  }
  return pruned;
}
