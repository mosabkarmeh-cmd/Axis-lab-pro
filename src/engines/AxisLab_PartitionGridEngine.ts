import { BoxMakerEngine } from './AxisLab_AllEngines';

export type PartitionJoineryMode =
  | 'finger_jointed_locked'
  | 'walls_only_locked'
  | 'drop_in_removable';

export interface PartitionGridConfig {
  enabled: boolean;
  cols: number; // compartments along X (1..6) => cols - 1 depth-spanning DIV-X blades
  rows: number; // compartments along Y/Depth (1..6) => rows - 1 width-spanning DIV-Y blades
  joineryMode: PartitionJoineryMode;
  heightPercent: number; // 35..100 (% of interior height)
  endTabCount: number; // 1..5 interlocking comb tabs on each vertical wall end
  slotClearanceMm: number; // -0.15..0.35 mm extra slot clearance
  fingerScoop: boolean; // semicircular top thumb scoop per compartment
}

export interface PartitionWallMortise {
  wall: 'FRONT' | 'BACK' | 'LEFT' | 'RIGHT' | 'BOTTOM';
  /** Local panel 2D coordinates (0..panel.w, 0..panel.h, Y-down matching BoxMakerEngine) */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PartitionBladePart {
  id: string;
  code: string;
  labelAr: string;
  axis: 'x_divider' | 'y_divider'; // x_divider divides X (spans Depth D); y_divider divides Depth (spans Width W)
  index: number;
  /** World center coordinate along its dividing axis (X for x_divider, Z for y_divider) */
  worldAxisCoord: number;
  /** Overall blade bounding width (including wall end tabs if locked) */
  spanW: number;
  /** Divider wall body height (excluding bottom base tabs) */
  bodyH: number;
  /** Total blade height including bottom base tabs (bodyH + t if base locked) */
  totalH: number;
  /** True if blade has protruding base tabs at y = bodyH .. bodyH + t */
  hasBaseTabs: boolean;
  /** Exact closed laser-cut polygon points in local [0..spanW, 0..totalH] (Y-down) */
  pts: [number, number][];
  /** Number of interlocking tabs/slots for UI reporting */
  tabCount: number;
}

export interface PartitionGridPlan {
  config: PartitionGridConfig;
  innerW: number;
  innerD: number;
  innerH: number;
  divH: number;
  cellW: number;
  cellD: number;
  totalCompartments: number;
  blades: PartitionBladePart[];
  wallMortises: PartitionWallMortise[];
}

export function parsePartitionJoineryMode(raw?: any): PartitionJoineryMode {
  const s = String(raw || '').toLowerCase();
  if (s.includes('drop') || s.includes('removable') || s.includes('قابل للفك') || s.includes('بدون ثقوب')) {
    return 'drop_in_removable';
  }
  if (s.includes('walls_only') || s.includes('الجدران فقط') || s.includes('flat base')) {
    return 'walls_only_locked';
  }
  return 'finger_jointed_locked';
}

export function resolvePartitionGridConfig(params: Record<string, any>): PartitionGridConfig {
  const rawCols = Number(params.partitionGridCols ?? params.cols);
  const rawRows = Number(params.partitionGridRows ?? params.rows);
  const legacyDivCount = Math.max(0, Math.min(5, Math.round(Number(params.internalDividerCount) || 0)));

  let cols = Number.isFinite(rawCols) && rawCols >= 1 ? Math.round(rawCols) : 1;
  let rows = Number.isFinite(rawRows) && rawRows >= 1 ? Math.round(rawRows) : 1;

  // Backward compatibility: if user adjusted legacy internalDividerCount while grid cols is 1
  if (cols === 1 && rows === 1 && legacyDivCount > 0) {
    cols = legacyDivCount + 1;
  }

  cols = Math.max(1, Math.min(6, cols));
  rows = Math.max(1, Math.min(6, rows));

  const enabled = cols > 1 || rows > 1;
  const joineryMode = parsePartitionJoineryMode(params.partitionJoineryMode);
  const rawH = Number(params.partitionHeightPercent);
  const heightPercent = Math.max(35, Math.min(100, Number.isFinite(rawH) && rawH > 0 ? Math.round(rawH) : 100));
  const rawTabs = Number(params.partitionFingerCount);
  const endTabCount = Math.max(1, Math.min(5, Number.isFinite(rawTabs) && rawTabs >= 1 ? Math.round(rawTabs) : 2));
  const rawClear = Number(params.partitionSlotClearance);
  const slotClearanceMm = Math.max(-0.15, Math.min(0.35, Number.isFinite(rawClear) ? rawClear : 0.04));

  const scoopRaw = params.partitionFingerScoop;
  const fingerScoop =
    typeof scoopRaw === 'boolean'
      ? scoopRaw
      : String(scoopRaw || '').includes('مفعّل') || String(scoopRaw || '').toLowerCase().includes('enable');

  return {
    enabled,
    cols,
    rows,
    joineryMode,
    heightPercent,
    endTabCount,
    slotClearanceMm,
    fingerScoop,
  };
}

/**
 * Computes evenly spaced vertical comb tabs along height `divH`, returning [yTop, yBot] intervals
 * in local blade Y-down coordinates (0 = divider top, divH = divider bottom).
 */
function computeVerticalEndTabBands(divH: number, t: number, requestedTabs: number): Array<[number, number]> {
  const maxSafeTabs = Math.max(1, Math.floor(divH / Math.max(10, t * 3.2)));
  const count = Math.max(1, Math.min(requestedTabs, maxSafeTabs));
  const margin = Math.max(3.5, Math.min(10, divH * 0.14));
  const usable = Math.max(6, divH - margin * 2);
  const seg = usable / (count * 2 - 1);
  const bands: Array<[number, number]> = [];
  for (let i = 0; i < count; i++) {
    const y0 = margin + i * 2 * seg;
    const y1 = Math.min(divH - 2, y0 + seg);
    if (y1 - y0 >= 3) {
      bands.push([y0, y1]);
    }
  }
  return bands;
}

/**
 * Computes safe base tab intervals [x0, x1] centered inside each cell along a blade span,
 * guaranteed never to collide with cross-halving slots at cell boundaries.
 */
function computeBaseTabIntervals(
  endInset: number,
  innerSpan: number,
  segments: number,
  t: number
): Array<[number, number]> {
  const cellSpan = innerSpan / segments;
  const intervals: Array<[number, number]> = [];
  for (let i = 0; i < segments; i++) {
    const cStart = endInset + i * cellSpan;
    const cCenter = cStart + cellSpan * 0.5;
    const tabLen = Math.max(6, Math.min(26, cellSpan * 0.42, cellSpan - Math.max(8, t * 2.8)));
    if (tabLen >= 5.5) {
      intervals.push([cCenter - tabLen * 0.5, cCenter + tabLen * 0.5]);
    }
  }
  return intervals;
}

/**
 * Traces top edge from leftX -> rightX with optional cross-halving slots and/or finger scoops.
 */
function traceTopEdge(
  pts: [number, number][],
  leftX: number,
  rightX: number,
  endInset: number,
  innerSpan: number,
  segments: number,
  divH: number,
  hasTopSlots: boolean,
  halfSlotW: number,
  slotDepth: number,
  fingerScoop: boolean
) {
  const cellSpan = innerSpan / segments;
  pts.push([leftX, 0]);

  for (let s = 0; s < segments; s++) {
    const segLeft = endInset + s * cellSpan;
    const segRight = endInset + (s + 1) * cellSpan;

    // Optional ergonomic finger-scoop arc inside each compartment cell
    if (fingerScoop && cellSpan >= 24 && divH >= 24) {
      const scoopR = Math.min(11, cellSpan * 0.22, divH * 0.22);
      const cx = (segLeft + segRight) * 0.5;
      const steps = 10;
      for (let k = 0; k <= steps; k++) {
        const ang = Math.PI - (k / steps) * Math.PI; // PI -> 0 (left to right, dipping downward +Y)
        pts.push([cx + Math.cos(ang) * scoopR, Math.sin(ang) * scoopR]);
      }
    }

    // Top-down cross-halving slot at boundary between cell s and s+1
    if (hasTopSlots && s < segments - 1) {
      const bx = segRight;
      const xL = Math.max(leftX + 1, bx - halfSlotW);
      const xR = Math.min(rightX - 1, bx + halfSlotW);
      pts.push([xL, 0], [xL, slotDepth], [xR, slotDepth], [xR, 0]);
    }
  }

  pts.push([rightX, 0]);
}

/**
 * Traces right vertical edge from y=0 down to y=bodyH with optional comb finger tabs protruding to spanW.
 */
function traceRightEdge(
  pts: [number, number][],
  bodyRightX: number,
  outerRightX: number,
  bodyH: number,
  tabBands: Array<[number, number]>,
  kerfHalf: number
) {
  for (const [y0, y1] of tabBands) {
    const ty0 = Math.max(1.2, y0 - kerfHalf);
    const ty1 = Math.min(bodyH - 1.2, y1 + kerfHalf);
    pts.push([bodyRightX, ty0], [outerRightX, ty0], [outerRightX, ty1], [bodyRightX, ty1]);
  }
  pts.push([bodyRightX, bodyH]);
}

/**
 * Traces left vertical edge from y=bodyH up to y=0 with optional comb finger tabs protruding to x=0.
 */
function traceLeftEdge(
  pts: [number, number][],
  bodyLeftX: number,
  outerLeftX: number,
  bodyH: number,
  tabBands: Array<[number, number]>,
  kerfHalf: number
) {
  for (let i = tabBands.length - 1; i >= 0; i--) {
    const [y0, y1] = tabBands[i];
    const ty0 = Math.max(1.2, y0 - kerfHalf);
    const ty1 = Math.min(bodyH - 1.2, y1 + kerfHalf);
    pts.push([bodyLeftX, ty1], [outerLeftX, ty1], [outerLeftX, ty0], [bodyLeftX, ty0]);
  }
}

/**
 * Traces bottom edge from rightX -> leftX with optional base locking tabs and/or bottom-up cross-halving slots.
 */
function traceBottomEdge(
  pts: [number, number][],
  leftX: number,
  rightX: number,
  endInset: number,
  innerSpan: number,
  segments: number,
  bodyH: number,
  t: number,
  hasBottomSlots: boolean,
  halfSlotW: number,
  slotDepth: number,
  baseTabs: Array<[number, number]>,
  kerfHalf: number
) {
  // Collect ordered features from rightX -> leftX
  type Feature =
    | { kind: 'slot'; xR: number; xL: number }
    | { kind: 'tab'; xR: number; xL: number };

  const features: Feature[] = [];
  const cellSpan = innerSpan / segments;

  if (hasBottomSlots) {
    for (let s = 1; s < segments; s++) {
      const bx = endInset + s * cellSpan;
      features.push({
        kind: 'slot',
        xR: Math.min(rightX - 1, bx + halfSlotW),
        xL: Math.max(leftX + 1, bx - halfSlotW),
      });
    }
  }

  for (const [tx0, tx1] of baseTabs) {
    features.push({
      kind: 'tab',
      xR: Math.min(rightX - 1.2, tx1 + kerfHalf),
      xL: Math.max(leftX + 1.2, tx0 - kerfHalf),
    });
  }

  // Sort descending by xR so polygon traces cleanly right-to-left without self-intersection
  features.sort((a, b) => b.xR - a.xR);

  for (const f of features) {
    if (f.kind === 'slot') {
      pts.push([f.xR, bodyH], [f.xR, bodyH - slotDepth], [f.xL, bodyH - slotDepth], [f.xL, bodyH]);
    } else {
      pts.push([f.xR, bodyH], [f.xR, bodyH + t], [f.xL, bodyH + t], [f.xL, bodyH]);
    }
  }

  pts.push([leftX, bodyH]);
}

/**
 * Single source of truth for generating automatic interlocking inner partition grids,
 * half-lap cross-slotted blades, and matching wall/base mortise slots for both 2D SVG/DXF and 3D WebGL.
 */
export function buildPartitionGridPlan(
  outerW: number,
  outerD: number,
  outerH: number,
  t: number,
  kerf: number,
  isClosed: boolean,
  params: Record<string, any>
): PartitionGridPlan {
  const config = resolvePartitionGridConfig(params);
  const innerW = Math.max(16, outerW - 2 * t);
  const innerD = Math.max(16, outerD - 2 * t);
  const innerH = Math.max(14, isClosed ? outerH - 2 * t : outerH - t);
  const divH = Math.max(12, Math.min(innerH, (innerH * config.heightPercent) / 100));
  const cellW = innerW / config.cols;
  const cellD = innerD / config.rows;

  const blades: PartitionBladePart[] = [];
  const wallMortises: PartitionWallMortise[] = [];

  if (!config.enabled) {
    return {
      config,
      innerW,
      innerD,
      innerH,
      divH,
      cellW,
      cellD,
      totalCompartments: 1,
      blades,
      wallMortises,
    };
  }

  const lockWalls = config.joineryMode !== 'drop_in_removable';
  const lockBase = config.joineryMode === 'finger_jointed_locked';
  const dropGap = lockWalls ? 0 : 0.35;
  const endInset = lockWalls ? t : 0;

  // Kerf-adjusted slot width for crisp sliding half-lap intersection & wall mortises
  const crossSlotW = Math.max(0.85, t - kerf + config.slotClearanceMm);
  const halfCrossSlot = crossSlotW * 0.5;
  const slotDepth = divH * 0.5 + 0.12;
  const mortiseSlotW = Math.max(0.85, t - kerf + config.slotClearanceMm * 0.5);
  const kerfHalf = kerf * 0.5;

  const wallTabBands = lockWalls ? computeVerticalEndTabBands(divH, t, config.endTabCount) : [];
  const xBladesCount = config.cols - 1; // divide X => span Depth D
  const yBladesCount = config.rows - 1; // divide Depth => span Width W

  // Offset from top of outer wall panel (ly=0) to top of divider blade (world Y = t + divH)
  const wallDividerTopY = outerH - t - divH;

  // --- 1. Depth-Spanning Blades (DIV-X1 .. DIV-Xn) dividing X into `cols` columns ---
  const xSpanInner = Math.max(12, innerD - dropGap * 2);
  const xSpanOuter = lockWalls ? outerD : xSpanInner;
  const xBaseTabs = lockBase ? computeBaseTabIntervals(endInset, xSpanInner, config.rows, t) : [];

  for (let i = 1; i <= xBladesCount; i++) {
    const localXOnWall = t + i * cellW;
    const worldX = -outerW * 0.5 + localXOnWall;

    const rawPts: [number, number][] = [];
    traceTopEdge(
      rawPts,
      endInset,
      xSpanOuter - endInset,
      endInset,
      xSpanInner,
      config.rows,
      divH,
      false, // X-dividers get bottom-up cross-slots so Y-dividers drop in cleanly from top!
      halfCrossSlot,
      slotDepth,
      config.fingerScoop
    );
    traceRightEdge(rawPts, xSpanOuter - endInset, xSpanOuter, divH, wallTabBands, kerfHalf);
    traceBottomEdge(
      rawPts,
      endInset,
      xSpanOuter - endInset,
      endInset,
      xSpanInner,
      config.rows,
      divH,
      t,
      yBladesCount > 0,
      halfCrossSlot,
      slotDepth,
      xBaseTabs,
      kerfHalf
    );
    traceLeftEdge(rawPts, endInset, 0, divH, wallTabBands, kerfHalf);

    const pts = BoxMakerEngine.cleanPolygonPoints(rawPts);
    blades.push({
      id: `DIV_X_${i}`,
      code: `DIV-X${i}`,
      labelAr: `فاصل طولي #${i} (عمق)`,
      axis: 'x_divider',
      index: i,
      worldAxisCoord: worldX,
      spanW: xSpanOuter,
      bodyH: divH,
      totalH: lockBase ? divH + t : divH,
      hasBaseTabs: lockBase && xBaseTabs.length > 0,
      pts,
      tabCount: wallTabBands.length * 2 + xBaseTabs.length + yBladesCount,
    });

    // Punch matching interlocking mortise slots in FRONT, BACK, and BOTTOM panels!
    if (lockWalls) {
      for (const [y0, y1] of wallTabBands) {
        const mH = Math.max(2.5, y1 - y0 - kerf * 0.4 + config.slotClearanceMm * 0.5);
        const mY = wallDividerTopY + (y0 + y1) * 0.5 - mH * 0.5;
        wallMortises.push({
          wall: 'FRONT',
          x: localXOnWall - mortiseSlotW * 0.5,
          y: mY,
          w: mortiseSlotW,
          h: mH,
        });
        wallMortises.push({
          wall: 'BACK',
          x: localXOnWall - mortiseSlotW * 0.5,
          y: mY,
          w: mortiseSlotW,
          h: mH,
        });
      }
    }
    if (lockBase) {
      for (const [tx0, tx1] of xBaseTabs) {
        const mLen = Math.max(4, tx1 - tx0 - kerf * 0.4 + config.slotClearanceMm * 0.5);
        const mCenter = (tx0 + tx1) * 0.5;
        wallMortises.push({
          wall: 'BOTTOM',
          x: localXOnWall - mortiseSlotW * 0.5,
          y: mCenter - mLen * 0.5,
          w: mortiseSlotW,
          h: mLen,
        });
      }
    }
  }

  // --- 2. Width-Spanning Blades (DIV-Y1 .. DIV-Ym) dividing Depth into `rows` rows ---
  const ySpanInner = Math.max(12, innerW - dropGap * 2);
  const ySpanOuter = lockWalls ? outerW : ySpanInner;
  const yBaseTabs = lockBase ? computeBaseTabIntervals(endInset, ySpanInner, config.cols, t) : [];

  for (let j = 1; j <= yBladesCount; j++) {
    const localYOnBottom = t + j * cellD; // 0 = BACK, outerD = FRONT
    const worldZ = -outerD * 0.5 + localYOnBottom;
    // On LEFT/RIGHT panels, lx=0 corresponds to FRONT (+outerD/2) and lx=outerD to BACK (-outerD/2)
    const localXOnSideWall = outerD - localYOnBottom;

    const rawPts: [number, number][] = [];
    traceTopEdge(
      rawPts,
      endInset,
      ySpanOuter - endInset,
      endInset,
      ySpanInner,
      config.cols,
      divH,
      xBladesCount > 0, // Y-dividers get top-down cross-slots!
      halfCrossSlot,
      slotDepth,
      config.fingerScoop
    );
    traceRightEdge(rawPts, ySpanOuter - endInset, ySpanOuter, divH, wallTabBands, kerfHalf);
    traceBottomEdge(
      rawPts,
      endInset,
      ySpanOuter - endInset,
      endInset,
      ySpanInner,
      config.cols,
      divH,
      t,
      false,
      halfCrossSlot,
      slotDepth,
      yBaseTabs,
      kerfHalf
    );
    traceLeftEdge(rawPts, endInset, 0, divH, wallTabBands, kerfHalf);

    const pts = BoxMakerEngine.cleanPolygonPoints(rawPts);
    blades.push({
      id: `DIV_Y_${j}`,
      code: `DIV-Y${j}`,
      labelAr: `فاصل عرضي #${j} (عرض)`,
      axis: 'y_divider',
      index: j,
      worldAxisCoord: worldZ,
      spanW: ySpanOuter,
      bodyH: divH,
      totalH: lockBase ? divH + t : divH,
      hasBaseTabs: lockBase && yBaseTabs.length > 0,
      pts,
      tabCount: wallTabBands.length * 2 + yBaseTabs.length + xBladesCount,
    });

    // Punch matching interlocking mortise slots in LEFT, RIGHT, and BOTTOM panels!
    if (lockWalls) {
      for (const [y0, y1] of wallTabBands) {
        const mH = Math.max(2.5, y1 - y0 - kerf * 0.4 + config.slotClearanceMm * 0.5);
        const mY = wallDividerTopY + (y0 + y1) * 0.5 - mH * 0.5;
        wallMortises.push({
          wall: 'LEFT',
          x: localXOnSideWall - mortiseSlotW * 0.5,
          y: mY,
          w: mortiseSlotW,
          h: mH,
        });
        wallMortises.push({
          wall: 'RIGHT',
          x: localXOnSideWall - mortiseSlotW * 0.5,
          y: mY,
          w: mortiseSlotW,
          h: mH,
        });
      }
    }
    if (lockBase) {
      for (const [tx0, tx1] of yBaseTabs) {
        const mLen = Math.max(4, tx1 - tx0 - kerf * 0.4 + config.slotClearanceMm * 0.5);
        const mCenter = (tx0 + tx1) * 0.5;
        wallMortises.push({
          wall: 'BOTTOM',
          x: mCenter - mLen * 0.5,
          y: localYOnBottom - mortiseSlotW * 0.5,
          w: mLen,
          h: mortiseSlotW,
        });
      }
    }
  }

  return {
    config,
    innerW,
    innerD,
    innerH,
    divH,
    cellW,
    cellD,
    totalCompartments: config.cols * config.rows,
    blades,
    wallMortises,
  };
}
