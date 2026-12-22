export type BoxHingeType = 'none' | 'living_hinge' | 'pin_hinge';
export type LivingHingePattern = 'straight_stagger' | 'wave_serpentine' | 'diamond_mesh' | 'double_relief';
export type PinHingeStyle = 'knuckle_barrel' | 'integrated_ear' | 'hidden_barrel';

export interface BoxHingeOptions {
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
}

export interface HingeMortiseSlot {
  wall: 'BACK' | 'TOP' | 'LEFT' | 'RIGHT';
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HingeCutPath {
  layer: 'CUT' | 'SCORE';
  points: [number, number][];
  closed: boolean;
}

export interface HingeCutPart {
  id: string;
  code: string;
  w: number;
  h: number;
  outerPts: [number, number][];
  innerCuts: HingeCutPath[];
  labelX: number;
  labelY: number;
}

export interface HingeKnuckle3DRecord {
  id: string;
  code: string;
  labelAr: string;
  kind: 'base_leaf' | 'lid_leaf' | 'pivot_pin' | 'retainer_clip' | 'living_spine_slat' | 'living_flange';
  /** World-space position [x, y, z] */
  worldPos: [number, number, number];
  /** World-space Euler rotation [rx, ry, rz] */
  worldRot: [number, number, number];
  /** Exploded-view & assembly insertion travel direction */
  explodeDir: [number, number, number];
  /** Optional insertion arrow for Assembly Guide */
  arrowFrom?: [number, number, number];
  arrowTo?: [number, number, number];
  /** Extruded 2D shape points (closed loop) */
  shapePts: [number, number][];
  /** Optional circular hole inside shape [cx, cy, r] */
  holeCircle?: [number, number, number];
  /** Extrude depth (thickness or pin length) */
  extrudeDepthMm: number;
  /** True if this part rotates with the lid when opening */
  attachesToLid: boolean;
  widthMm: number;
  heightMm: number;
}

export interface BoxHingePlan {
  enabled: boolean;
  type: BoxHingeType;
  livingPattern: LivingHingePattern;
  pinStyle: PinHingeStyle;
  /** When enabled on a closed box, vertical walls use wallH = outerH - t with flat top rims so the lid swings freely */
  wallHeightMm: number;
  lidThumbNotchEnabled: boolean;
  /** Living hinge engineering metrics */
  bendRadiusMm: number;
  bendArcLengthMm: number;
  kerfPitchMm: number;
  bridgeWidthMm: number;
  kerfRowCount: number;
  linkColumns: number;
  anglePerRowDeg: number;
  flexSafetyRating: 'optimal' | 'flexible' | 'high_stress';
  /** Pin hinge engineering metrics */
  hingeCount: number;
  pinDiameterMm: number;
  pinHoleDiameterMm: number;
  pinClearanceMm: number;
  knuckleOuterRadiusMm: number;
  knuckleCenterXs: number[];
  /** World-space hinge pivot axis [pivotY, pivotZ] */
  pivotAxisYZ: [number, number];
  /** Precision mortise slots punched into BACK, TOP, LEFT, RIGHT panels */
  wallMortises: HingeMortiseSlot[];
  /** Optional single-piece continuous living hinge wrap lid (replaces flat TOP cut on 2D sheet) */
  livingHingeWrapPart: HingeCutPart | null;
  /** Laser-cut pin-hinge leaves, pivot pins, and retainer clips nested on the 2D sheet */
  cutParts: HingeCutPart[];
  /** 3D hardware / living-hinge spine records for 3D Preview & Assembly Guide */
  parts3D: HingeKnuckle3DRecord[];
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

export function parseBoxHingeType(raw?: string): BoxHingeType {
  const s = String(raw || '').toLowerCase();
  if (!s || s.includes('none') || s.includes('بدون')) return 'none';
  if (s.includes('living') || s.includes('حية') || s.includes('مرنة')) return 'living_hinge';
  if (s.includes('pin') || s.includes('knuckle') || s.includes('مسمار') || s.includes('محور')) return 'pin_hinge';
  return 'none';
}

export function parseLivingHingePattern(raw?: string): LivingHingePattern {
  const s = String(raw || '').toLowerCase();
  if (s.includes('wave') || s.includes('serpentine') || s.includes('موج')) return 'wave_serpentine';
  if (s.includes('diamond') || s.includes('معين')) return 'diamond_mesh';
  if (s.includes('double') || s.includes('مزدوج')) return 'double_relief';
  return 'straight_stagger';
}

export function parsePinHingeStyle(raw?: string): PinHingeStyle {
  const s = String(raw || '').toLowerCase();
  if (s.includes('ear') || s.includes('أذن') || s.includes('جانبي')) return 'integrated_ear';
  if (s.includes('hidden') || s.includes('مخفي') || s.includes('داخل')) return 'hidden_barrel';
  return 'knuckle_barrel';
}

export function parseLidThumbNotch(raw?: string | boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  const s = String(raw ?? 'enabled').toLowerCase();
  if (s.includes('none') || s.includes('بدون') || s === 'false') return false;
  return true;
}

/**
 * Generates a flat hinged lid polygon (outerW x outerD) in local coordinates [0..outerW] x [0..outerD],
 * with subtle front corner chamfers and an optional ergonomic front thumb-lift cutout.
 * Note: y = 0 is BACK (hinge edge), y = outerD is FRONT (lift edge) in BOTTOM/TOP panel space.
 */
export function buildHingedLidOutline(
  outerW: number,
  outerD: number,
  t: number,
  includeThumbNotch: boolean,
  ox = 0,
  oy = 0
): [number, number][] {
  const ch = Math.min(2.0, Math.max(0.6, t * 0.45));
  const pts: [number, number][] = [];

  // Rear edge (y = oy) straight for crisp hinge alignment
  pts.push([round3(ox), round3(oy)]);
  pts.push([round3(ox + outerW), round3(oy)]);
  // Right edge down to front-right corner chamfer
  pts.push([round3(ox + outerW), round3(oy + outerD - ch)]);
  pts.push([round3(ox + outerW - ch), round3(oy + outerD)]);

  // Front edge (y = oy + outerD) right-to-left with optional centered semi-elliptical thumb-lift notch
  if (includeThumbNotch && outerW >= 44 && outerD >= 36) {
    const notchHalfW = Math.min(15, Math.max(8, outerW * 0.11));
    const notchDepth = Math.min(7.5, Math.max(4.0, outerD * 0.08));
    const cx = ox + outerW * 0.5;
    const yFront = oy + outerD;
    pts.push([round3(cx + notchHalfW), round3(yFront)]);
    const segs = 12;
    for (let i = 1; i < segs; i++) {
      const a = (i / segs) * Math.PI;
      const nx = cx + Math.cos(a) * notchHalfW;
      const ny = yFront - Math.sin(a) * notchDepth;
      pts.push([round3(nx), round3(ny)]);
    }
    pts.push([round3(cx - notchHalfW), round3(yFront)]);
  }

  // Front-left chamfer back up to rear-left corner
  pts.push([round3(ox + ch), round3(oy + outerD)]);
  pts.push([round3(ox), round3(oy + outerD - ch)]);
  return pts;
}

function buildCircleLoop(cx: number, cy: number, r: number, segs = 22): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([round3(cx + Math.cos(a) * r), round3(cy + Math.sin(a) * r)]);
  }
  return pts;
}

/**
 * Generates laser-cuttable living hinge kerf-bend cut segments inside a rectangular bend band:
 * x in [x0, x0 + bandW], y in [y0, y0 + bandH], bending around X-axis (cuts run horizontally along X).
 */
export function buildLivingHingeKerfPaths(
  x0: number,
  y0: number,
  bandW: number,
  bandH: number,
  pattern: LivingHingePattern,
  pitchMm: number,
  bridgeMm: number
): { paths: HingeCutPath[]; rowCount: number; linkColumns: number } {
  const paths: HingeCutPath[] = [];
  const safePitch = Math.max(1.4, Math.min(4.5, pitchMm));
  const safeBridge = Math.max(1.8, Math.min(8.0, bridgeMm));
  const edgeMargin = Math.max(2.0, Math.min(5.0, safeBridge * 0.72));
  const usableW = Math.max(12, bandW - edgeMargin * 2);

  let rowCount = Math.max(4, Math.floor(bandH / safePitch));
  if (rowCount % 2 === 0) rowCount += 1;
  const actualPitch = bandH / (rowCount + 1);

  const linkColumns = Math.max(2, Math.min(8, Math.round(usableW / Math.max(18, safeBridge * 7.5))));

  if (pattern === 'wave_serpentine') {
    const segLen = usableW / linkColumns;
    const amp = Math.min(actualPitch * 0.34, 1.15);
    for (let r = 1; r <= rowCount; r++) {
      const yBase = y0 + r * actualPitch;
      const isEven = r % 2 === 0;
      const colCount = isEven ? linkColumns : linkColumns + 1;
      for (let c = 0; c < colCount; c++) {
        const rawX1 = isEven
          ? x0 + edgeMargin + c * segLen + safeBridge * 0.5
          : c === 0
          ? x0
          : x0 + edgeMargin + (c - 0.5) * segLen + safeBridge * 0.5;
        const rawX2 = isEven
          ? x0 + edgeMargin + (c + 1) * segLen - safeBridge * 0.5
          : c === colCount - 1
          ? x0 + bandW
          : x0 + edgeMargin + (c + 0.5) * segLen - safeBridge * 0.5;
        const x1 = Math.max(x0, rawX1);
        const x2 = Math.min(x0 + bandW, rawX2);
        if (x2 - x1 < 3.0) continue;

        const steps = Math.max(6, Math.round((x2 - x1) / 3.2));
        const wavePts: [number, number][] = [];
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const px = x1 + u * (x2 - x1);
          const py = yBase + Math.sin(u * Math.PI * 2) * amp;
          wavePts.push([round3(px), round3(py)]);
        }
        paths.push({ layer: 'CUT', points: wavePts, closed: false });
      }
    }
    return { paths, rowCount, linkColumns };
  }

  if (pattern === 'diamond_mesh') {
    const segLen = usableW / linkColumns;
    const halfDiamondH = Math.min(actualPitch * 0.32, 0.85);
    for (let r = 1; r <= rowCount; r++) {
      const yBase = y0 + r * actualPitch;
      const isEven = r % 2 === 0;
      const colCount = isEven ? linkColumns : linkColumns + 1;
      for (let c = 0; c < colCount; c++) {
        const x1 = isEven
          ? x0 + edgeMargin + c * segLen + safeBridge * 0.55
          : c === 0
          ? x0 + 0.6
          : x0 + edgeMargin + (c - 0.5) * segLen + safeBridge * 0.55;
        const x2 = isEven
          ? x0 + edgeMargin + (c + 1) * segLen - safeBridge * 0.55
          : c === colCount - 1
          ? x0 + bandW - 0.6
          : x0 + edgeMargin + (c + 0.5) * segLen - safeBridge * 0.55;
        if (x2 - x1 < 3.5) continue;
        const xm = (x1 + x2) * 0.5;
        paths.push({
          layer: 'CUT',
          closed: true,
          points: [
            [round3(x1), round3(yBase)],
            [round3(xm), round3(yBase - halfDiamondH)],
            [round3(x2), round3(yBase)],
            [round3(xm), round3(yBase + halfDiamondH)],
          ],
        });
      }
    }
    return { paths, rowCount, linkColumns };
  }

  if (pattern === 'double_relief') {
    const segLen = usableW / linkColumns;
    const twinDy = Math.min(actualPitch * 0.22, 0.42);
    for (let r = 1; r <= rowCount; r++) {
      const yBase = y0 + r * actualPitch;
      const isEven = r % 2 === 0;
      const colCount = isEven ? linkColumns : linkColumns + 1;
      for (let c = 0; c < colCount; c++) {
        const rawX1 = isEven
          ? x0 + edgeMargin + c * segLen + safeBridge * 0.5
          : c === 0
          ? x0
          : x0 + edgeMargin + (c - 0.5) * segLen + safeBridge * 0.5;
        const rawX2 = isEven
          ? x0 + edgeMargin + (c + 1) * segLen - safeBridge * 0.5
          : c === colCount - 1
          ? x0 + bandW
          : x0 + edgeMargin + (c + 0.5) * segLen - safeBridge * 0.5;
        const x1 = Math.max(x0, rawX1);
        const x2 = Math.min(x0 + bandW, rawX2);
        if (x2 - x1 < 3.0) continue;

        // Twin relief kerf slot (tiny closed stadium slit lowers fiber tearing on 4-6mm plywood)
        paths.push({
          layer: 'CUT',
          closed: true,
          points: [
            [round3(x1), round3(yBase - twinDy)],
            [round3(x2), round3(yBase - twinDy)],
            [round3(x2), round3(yBase + twinDy)],
            [round3(x1), round3(yBase + twinDy)],
          ],
        });
      }
    }
    return { paths, rowCount, linkColumns };
  }

  // Default: Classic Staggered Kerf-Bend Lattice
  const segLen = usableW / linkColumns;
  for (let r = 1; r <= rowCount; r++) {
    const yPos = y0 + r * actualPitch;
    const isEven = r % 2 === 0;
    const colCount = isEven ? linkColumns : linkColumns + 1;
    for (let c = 0; c < colCount; c++) {
      const rawX1 = isEven
        ? x0 + edgeMargin + c * segLen + safeBridge * 0.5
        : c === 0
        ? x0
        : x0 + edgeMargin + (c - 0.5) * segLen + safeBridge * 0.5;
      const rawX2 = isEven
        ? x0 + edgeMargin + (c + 1) * segLen - safeBridge * 0.5
        : c === colCount - 1
        ? x0 + bandW
        : x0 + edgeMargin + (c + 0.5) * segLen - safeBridge * 0.5;
      const x1 = Math.max(x0, rawX1);
      const x2 = Math.min(x0 + bandW, rawX2);
      if (x2 - x1 < 2.6) continue;
      paths.push({
        layer: 'CUT',
        closed: false,
        points: [
          [round3(x1), round3(yPos)],
          [round3(x2), round3(yPos)],
        ],
      });
    }
  }
  return { paths, rowCount, linkColumns };
}

/**
 * Builds a single-leaf rounded-eye knuckle polygon with a mounting tenon base:
 * Local space: knuckle pin center is at (0, 0), outer ring has radius R, mounting stem goes downward to y = -stemLen
 * with an interlocking tenon of width tabW protruding into BACK or TOP.
 */
function buildKnuckleLeafShape(
  outerR: number,
  stemLen: number,
  tabDepth: number,
  tabW: number
): [number, number][] {
  const pts: [number, number][] = [];
  const halfStemW = Math.max(outerR * 0.92, tabW * 0.5 + 1.2);
  const halfTabW = Math.min(halfStemW - 0.4, Math.max(2.4, tabW * 0.5));
  const segs = 14;

  // Rounded top arc around (0, 0) from angle 0 -> PI
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    pts.push([round3(Math.cos(a) * outerR), round3(Math.sin(a) * outerR)]);
  }
  // Left shoulder down to stem base
  pts.push([round3(-halfStemW), round3(-stemLen)]);
  pts.push([round3(-halfTabW), round3(-stemLen)]);
  // Interlocking tenon protruding into wall/lid mortise slot
  pts.push([round3(-halfTabW), round3(-stemLen - tabDepth)]);
  pts.push([round3(halfTabW), round3(-stemLen - tabDepth)]);
  pts.push([round3(halfTabW), round3(-stemLen)]);
  pts.push([round3(halfStemW), round3(-stemLen)]);
  return pts;
}

/**
 * Single source of truth for the Parametric Living Hinge & Pin Hinge Generator.
 * Shared by BoxMakerEngine (2D SVG/DXF), DynamicParamsForm (live metrology schematic),
 * BoxIsometric3DModal (3D curved living-hinge spine & knuckle barrels + lid pivot kinematics),
 * and BoxAssemblyGuideModal / BoxAssemblyPlanner.
 */
export function buildBoxHingePlan(
  outerW: number,
  outerD: number,
  outerH: number,
  thickness: number,
  effectiveKerf: number,
  isClosed: boolean,
  options: BoxHingeOptions = {}
): BoxHingePlan {
  const rawType = parseBoxHingeType(options.hingeType);
  const enabled = isClosed && rawType !== 'none';
  const type: BoxHingeType = enabled ? rawType : 'none';
  const livingPattern = parseLivingHingePattern(options.livingHingePattern);
  const pinStyle = parsePinHingeStyle(options.pinHingeStyle);
  const lidThumbNotchEnabled = parseLidThumbNotch(options.lidThumbNotch);
  const t = Math.max(1, Number(thickness) || 3);

  const bendRadiusMm = round3(
    Math.max(5.0, Math.min(28.0, Number(options.hingeBendRadiusMm ?? Math.max(9, t * 3.4)) || 10))
  );
  const kerfPitchMm = round3(
    Math.max(1.4, Math.min(4.2, Number(options.hingeKerfPitchMm ?? 2.2) || 2.2))
  );
  const bridgeWidthMm = round3(
    Math.max(2.0, Math.min(7.5, Number(options.hingeBridgeMm ?? Math.max(2.8, t * 0.95)) || 3.0))
  );
  const bendArcLengthMm = round3((Math.PI * 0.5) * (bendRadiusMm + t * 0.5));

  const hingeCount = Math.max(
    2,
    Math.min(4, Math.round(Number(options.pinHingeCount ?? (outerW >= 220 ? 3 : 2)) || 2))
  );
  const pinDiameterMm = round3(
    Math.max(2.0, Math.min(8.0, Number(options.pinDiameterMm ?? Math.max(3.0, t)) || 3.0))
  );
  const pinClearanceMm = round3(
    Math.max(-0.05, Math.min(0.45, Number(options.pinClearanceMm ?? 0.14) || 0.14))
  );
  const pinHoleDiameterMm = round3(Math.max(1.8, pinDiameterMm + pinClearanceMm));
  const knuckleOuterRadiusMm = round3(Math.max(pinHoleDiameterMm * 0.5 + Math.max(2.4, t * 0.85), t * 1.45));

  // When a hinged lid is active on a closed box, vertical walls drop by `t` to `outerH - t` with flat top rims,
  // and the hinged TOP lid sits flush on top from `outerH - t` to `outerH`.
  const wallHeightMm = enabled ? Math.max(18, round3(outerH - t)) : outerH;

  let estRows = Math.max(4, Math.floor(bendArcLengthMm / kerfPitchMm));
  if (estRows % 2 === 0) estRows += 1;
  const anglePerRowDeg = round3(90 / estRows);
  const stressRatio = (t * anglePerRowDeg) / Math.max(1.5, bridgeWidthMm * 14);
  const flexSafetyRating: BoxHingePlan['flexSafetyRating'] =
    anglePerRowDeg <= 10.5 && stressRatio <= 0.95
      ? 'optimal'
      : anglePerRowDeg <= 15.5
      ? 'flexible'
      : 'high_stress';

  if (!enabled) {
    return {
      enabled: false,
      type: 'none',
      livingPattern,
      pinStyle,
      wallHeightMm: outerH,
      lidThumbNotchEnabled,
      bendRadiusMm,
      bendArcLengthMm,
      kerfPitchMm,
      bridgeWidthMm,
      kerfRowCount: estRows,
      linkColumns: 3,
      anglePerRowDeg,
      flexSafetyRating,
      hingeCount,
      pinDiameterMm,
      pinHoleDiameterMm,
      pinClearanceMm,
      knuckleOuterRadiusMm,
      knuckleCenterXs: [],
      pivotAxisYZ: [outerH - t, -outerD * 0.5],
      wallMortises: [],
      livingHingeWrapPart: null,
      cutParts: [],
      parts3D: [],
    };
  }

  const wallMortises: HingeMortiseSlot[] = [];
  const cutParts: HingeCutPart[] = [];
  const parts3D: HingeKnuckle3DRecord[] = [];
  let livingHingeWrapPart: HingeCutPart | null = null;
  let kerfRowCount = estRows;
  let linkColumns = 3;
  const knuckleCenterXs: number[] = [];

  if (type === 'living_hinge') {
    // 1. Continuous One-Piece Living-Hinge Wrap Lid (Rear Mounting Flange + Kerf-Bend Spine + Flat Lid)
    const flangeH = round3(Math.max(12, Math.min(26, wallHeightMm * 0.32)));
    const totalWrapH = round3(flangeH + bendArcLengthMm + outerD);
    const wrapOuter = buildHingedLidOutline(outerW, totalWrapH, t, lidThumbNotchEnabled, 0, 0);

    // Cut living-hinge kerf lattice across the bend band [y = flangeH .. flangeH + bendArcLengthMm]
    const kerfResult = buildLivingHingeKerfPaths(
      0,
      flangeH,
      outerW,
      bendArcLengthMm,
      livingPattern,
      kerfPitchMm,
      bridgeWidthMm
    );
    kerfRowCount = kerfResult.rowCount;
    linkColumns = kerfResult.linkColumns;

    const innerCuts: HingeCutPath[] = [...kerfResult.paths];

    // Add 2-3 alignment registration dowel/tab holes on the rear flange & matching holes on BACK wall
    const regCount = outerW >= 180 ? 3 : 2;
    const regSlotW = round3(Math.max(8, Math.min(18, outerW * 0.11)));
    const regSlotH = round3(Math.max(1.2, t - effectiveKerf + 0.06));
    const regYOnFlange = round3(flangeH * 0.5);
    const regYOnBack = round3(Math.min(wallHeightMm - t - 4, Math.max(t + 4, flangeH * 0.52)));

    // SCORE alignment fold-boundary reference lines
    innerCuts.push({
      layer: 'SCORE',
      closed: false,
      points: [
        [2, flangeH],
        [outerW - 2, flangeH],
      ],
    });
    innerCuts.push({
      layer: 'SCORE',
      closed: false,
      points: [
        [2, round3(flangeH + bendArcLengthMm)],
        [outerW - 2, round3(flangeH + bendArcLengthMm)],
      ],
    });

    for (let i = 0; i < regCount; i++) {
      const frac = regCount === 2 ? (i === 0 ? 0.24 : 0.76) : (i + 1) / (regCount + 1);
      const rx = round3(outerW * frac - regSlotW * 0.5);
      // SCORE glue-registration rectangle on BACK wall & flange
      wallMortises.push({
        wall: 'BACK',
        x: rx,
        y: round3(regYOnBack - regSlotH * 0.5),
        w: regSlotW,
        h: regSlotH,
      });
      // Matching interlocking peg key slot on the rear flange so users can pin or glue-align the spine!
      innerCuts.push({
        layer: 'CUT',
        closed: true,
        points: [
          [rx, round3(regYOnFlange - regSlotH * 0.5)],
          [round3(rx + regSlotW), round3(regYOnFlange - regSlotH * 0.5)],
          [round3(rx + regSlotW), round3(regYOnFlange + regSlotH * 0.5)],
          [rx, round3(regYOnFlange + regSlotH * 0.5)],
        ],
      });
    }

    livingHingeWrapPart = {
      id: 'LIVING_HINGE_WRAP_LID',
      code: 'LIVING HINGE LID + SPINE',
      w: round3(outerW),
      h: totalWrapH,
      outerPts: wrapOuter,
      innerCuts,
      labelX: round3(outerW * 0.5),
      labelY: round3(flangeH + bendArcLengthMm + outerD * 0.5),
    };

    // 2. Build 3D Curved Living-Hinge Spine Slats + Rear Mounting Flange for photorealistic 3D inspection!
    const flangePts: [number, number][] = [
      [-outerW * 0.5, -flangeH * 0.5],
      [outerW * 0.5, -flangeH * 0.5],
      [outerW * 0.5, flangeH * 0.5],
      [-outerW * 0.5, flangeH * 0.5],
    ];
    parts3D.push({
      id: 'HINGE_LIVING_FLANGE',
      code: 'HINGE FLANGE',
      labelAr: 'شفة تثبيت المفصلة الحية الخلفية',
      kind: 'living_flange',
      worldPos: [0, round3(wallHeightMm - flangeH * 0.5 - 1.0), round3(-outerD * 0.5 - t)],
      worldRot: [0, 0, 0],
      explodeDir: [0, 0.25, -1.25],
      arrowFrom: [0, round3(wallHeightMm - flangeH * 0.5), round3(-outerD * 0.5 - 28)],
      arrowTo: [0, round3(wallHeightMm - flangeH * 0.5), round3(-outerD * 0.5 - t - 2)],
      shapePts: flangePts,
      extrudeDepthMm: t,
      attachesToLid: false,
      widthMm: round3(outerW),
      heightMm: flangeH,
    });

    // Multi-slat 90-degree curved kerf-bend spine bridging BACK outer face to TOP rear edge
    const spineSegs = Math.min(10, Math.max(5, Math.round(kerfRowCount * 0.6)));
    const visualR = Math.max(t * 1.1, Math.min(bendRadiusMm * 0.42, 7.5));
    const slatH = Math.max(1.2, ((Math.PI * 0.5 * visualR) / spineSegs) * 0.78);
    const slatPts: [number, number][] = [
      [-outerW * 0.5, -slatH * 0.5],
      [outerW * 0.5, -slatH * 0.5],
      [outerW * 0.5, slatH * 0.5],
      [-outerW * 0.5, slatH * 0.5],
    ];
    for (let s = 0; s < spineSegs; s++) {
      const frac = (s + 0.5) / spineSegs;
      const theta = frac * (Math.PI * 0.5); // 0 = vertical on back, PI/2 = horizontal on top
      const sy = wallHeightMm - t * 0.15 + Math.sin(theta) * (t * 1.05);
      const sz = -outerD * 0.5 - Math.cos(theta) * (t * 0.95);
      parts3D.push({
        id: `HINGE_SPINE_SLAT_${s}`,
        code: `SLAT-${s + 1}`,
        labelAr: `شريحة المفصلة الحية #${s + 1}`,
        kind: 'living_spine_slat',
        worldPos: [0, round3(sy), round3(sz)],
        worldRot: [round3(-theta), 0, 0],
        explodeDir: [0, round3(0.55 + frac * 0.45), round3(-0.95 + frac * 0.35)],
        shapePts: slatPts,
        extrudeDepthMm: Math.max(1.2, t * 0.85),
        attachesToLid: false,
        widthMm: round3(outerW),
        heightMm: round3(slatH),
      });
    }

    return {
      enabled: true,
      type,
      livingPattern,
      pinStyle,
      wallHeightMm,
      lidThumbNotchEnabled,
      bendRadiusMm,
      bendArcLengthMm,
      kerfPitchMm,
      bridgeWidthMm,
      kerfRowCount,
      linkColumns,
      anglePerRowDeg,
      flexSafetyRating,
      hingeCount,
      pinDiameterMm,
      pinHoleDiameterMm,
      pinClearanceMm,
      knuckleOuterRadiusMm,
      knuckleCenterXs,
      pivotAxisYZ: [round3(wallHeightMm), round3(-outerD * 0.5)],
      wallMortises,
      livingHingeWrapPart,
      cutParts,
      parts3D,
    };
  }

  // ============================================================================
  // PIN / KNUCKLE BARREL HINGE GENERATOR (knuckle_barrel / integrated_ear / hidden_barrel)
  // ============================================================================
  const effectiveHingeCount = pinStyle === 'integrated_ear' ? 2 : hingeCount;
  const edgeInset = Math.max(t * 2.5 + 10, Math.min(outerW * 0.22, 28));
  for (let i = 0; i < effectiveHingeCount; i++) {
    if (pinStyle === 'integrated_ear') {
      knuckleCenterXs.push(round3(i === 0 ? -outerW * 0.5 + t * 0.5 : outerW * 0.5 - t * 0.5));
    } else if (effectiveHingeCount === 2) {
      knuckleCenterXs.push(round3(i === 0 ? -outerW * 0.5 + edgeInset : outerW * 0.5 - edgeInset));
    } else {
      const span = Math.max(20, outerW - edgeInset * 2);
      knuckleCenterXs.push(round3(-span * 0.5 + (i / (effectiveHingeCount - 1)) * span));
    }
  }

  const slotWidth = round3(Math.max(1.0, t - effectiveKerf + 0.04));
  const leafTabW = round3(Math.max(5.5, Math.min(11, knuckleOuterRadiusMm * 1.45)));
  const leafStemLen = round3(Math.max(knuckleOuterRadiusMm * 0.92, t * 1.35));
  const pinR = round3(pinHoleDiameterMm * 0.5);

  const isInternal = pinStyle === 'hidden_barrel';
  const pivotY = round3(isInternal ? wallHeightMm - knuckleOuterRadiusMm * 0.72 : wallHeightMm + t * 0.5);
  const pivotZ = round3(
    isInternal
      ? -outerD * 0.5 + t + knuckleOuterRadiusMm * 0.92
      : -outerD * 0.5 - knuckleOuterRadiusMm * 0.65
  );

  const leafShapePts = buildKnuckleLeafShape(knuckleOuterRadiusMm, leafStemLen, t, leafTabW);

  // Normalize leaf points to [0..w] x [0..h] for 2D laser sheet nesting
  let minLx = Infinity, maxLx = -Infinity, minLy = Infinity, maxLy = -Infinity;
  for (const [px, py] of leafShapePts) {
    if (px < minLx) minLx = px;
    if (px > maxLx) maxLx = px;
    if (py < minLy) minLy = py;
    if (py > maxLy) maxLy = py;
  }
  const leafW = round3(maxLx - minLx);
  const leafH = round3(maxLy - minLy);
  const leaf2DOuter: [number, number][] = leafShapePts.map(([px, py]) => [
    round3(px - minLx),
    round3(maxLy - py),
  ]);
  const leafHole2DCx = round3(-minLx);
  const leafHole2DCy = round3(maxLy);
  const leafHole2DLoop = buildCircleLoop(leafHole2DCx, leafHole2DCy, pinR, 20);

  // Laser-cut flat keyed pivot pin profile (slides smoothly through all 3 leaves: 3*t + axial clearance + 2 end caps)
  const pinAxialSpan = round3(t * 3 + 0.4 + t * 1.4);
  const pinShaftH = round3(Math.max(1.8, pinDiameterMm * 0.96));
  const pinHeadH = round3(Math.max(pinShaftH + 3.2, knuckleOuterRadiusMm * 1.5));
  const pinHeadW = round3(Math.max(3.6, t * 1.25));
  const pinTotalW = round3(pinHeadW + pinAxialSpan);
  const pinCy = pinHeadH * 0.5;
  const pin2DOuter: [number, number][] = [
    [0, 0],
    [pinHeadW, 0],
    [pinHeadW, round3(pinCy - pinShaftH * 0.5)],
    [round3(pinTotalW - 1.2), round3(pinCy - pinShaftH * 0.5)],
    [pinTotalW, round3(pinCy - pinShaftH * 0.32)],
    [pinTotalW, round3(pinCy + pinShaftH * 0.32)],
    [round3(pinTotalW - 1.2), round3(pinCy + pinShaftH * 0.5)],
    [pinHeadW, round3(pinCy + pinShaftH * 0.5)],
    [pinHeadW, pinHeadH],
    [0, pinHeadH],
  ];
  const pin3DShape: [number, number][] = pin2DOuter.map(([px, py]) => [
    round3(px - pinTotalW * 0.5),
    round3(pinCy - py),
  ]);

  // Retainer washer / C-clip ring
  const clipOuterR = round3(knuckleOuterRadiusMm * 0.92);
  const clip2DOuter = buildCircleLoop(clipOuterR, clipOuterR, clipOuterR, 20);
  const clip2DInner = buildCircleLoop(clipOuterR, clipOuterR, round3(pinR * 0.94), 18);

  const leafAxialGap = 0.14;
  const sideLeafOffset = round3(t + leafAxialGap);
  const slotMarginFromRear = round3(Math.max(t + 3.2, knuckleOuterRadiusMm * 0.95));

  knuckleCenterXs.forEach((cx, idx) => {
    const hNum = idx + 1;
    const panelCenterU = round3(outerW * 0.5 + cx);

    // 1. Punch precision mortise slots in BACK and TOP panels (for knuckle_barrel & hidden_barrel)
    if (pinStyle !== 'integrated_ear') {
      // 2 base leaf slots in BACK (near top edge)
      const backSlotY = round3(Math.max(t + 2.5, Math.min(wallHeightMm - leafTabW - t - 2, slotMarginFromRear)));
      for (const sideSign of [-1, 1]) {
        const slotX = round3(panelCenterU + sideSign * sideLeafOffset - slotWidth * 0.5);
        wallMortises.push({
          wall: 'BACK',
          x: slotX,
          y: backSlotY,
          w: slotWidth,
          h: leafTabW,
        });
      }
      // 1 center lid leaf slot in TOP (near rear edge y = 0)
      wallMortises.push({
        wall: 'TOP',
        x: round3(panelCenterU - slotWidth * 0.5),
        y: round3(slotMarginFromRear),
        w: slotWidth,
        h: leafTabW,
      });
    } else {
      // Integrated ear style: punch lid pivot-arm slot in TOP near left/right rear corners
      const insetX = idx === 0 ? t + 2.5 : outerW - t - 2.5 - slotWidth;
      wallMortises.push({
        wall: 'TOP',
        x: round3(insetX),
        y: round3(slotMarginFromRear),
        w: slotWidth,
        h: leafTabW,
      });
      wallMortises.push({
        wall: idx === 0 ? 'LEFT' : 'RIGHT',
        x: round3(outerD - slotMarginFromRear - leafTabW),
        y: round3(t + 2.5),
        w: leafTabW,
        h: slotWidth,
      });
    }

    // 2. Add 2D laser-cut parts (2 Base Leaves + 1 Lid Leaf + 1 Pivot Pin + 2 Retainer Washers per hinge)
    cutParts.push(
      {
        id: `hinge_${hNum}_base_l`,
        code: `HB-${hNum}A`,
        w: leafW,
        h: leafH,
        outerPts: leaf2DOuter,
        innerCuts: [{ layer: 'CUT', points: leafHole2DLoop, closed: true }],
        labelX: round3(leafW * 0.5),
        labelY: round3(leafH * 0.72),
      },
      {
        id: `hinge_${hNum}_base_r`,
        code: `HB-${hNum}B`,
        w: leafW,
        h: leafH,
        outerPts: leaf2DOuter,
        innerCuts: [{ layer: 'CUT', points: leafHole2DLoop, closed: true }],
        labelX: round3(leafW * 0.5),
        labelY: round3(leafH * 0.72),
      },
      {
        id: `hinge_${hNum}_lid`,
        code: `HL-${hNum}`,
        w: leafW,
        h: leafH,
        outerPts: leaf2DOuter,
        innerCuts: [{ layer: 'CUT', points: leafHole2DLoop, closed: true }],
        labelX: round3(leafW * 0.5),
        labelY: round3(leafH * 0.72),
      },
      {
        id: `hinge_${hNum}_pin`,
        code: `HP-${hNum}`,
        w: pinTotalW,
        h: pinHeadH,
        outerPts: pin2DOuter,
        innerCuts: [],
        labelX: round3(pinTotalW * 0.5),
        labelY: round3(pinHeadH * 0.5),
      },
      {
        id: `hinge_${hNum}_clip`,
        code: `HC-${hNum}`,
        w: round3(clipOuterR * 2),
        h: round3(clipOuterR * 2),
        outerPts: clip2DOuter,
        innerCuts: [{ layer: 'CUT', points: clip2DInner, closed: true }],
        labelX: clipOuterR,
        labelY: clipOuterR,
      }
    );

    // 3. Add exact 3D knuckle leaves & pivot pin placements aligned on the rear hinge axis!
    // Base leaves stand in Y-Z plane (rotated +PI/2 around Y so local X->-Z, local Y->+Y, extrude Z->+X)
    const baseSignOffsets = pinStyle === 'integrated_ear' ? [idx === 0 ? 0 : 0] : [-sideLeafOffset, sideLeafOffset];
    baseSignOffsets.forEach((dx, bIdx) => {
      parts3D.push({
        id: `HINGE_PIN_BASE_${hNum}_${bIdx}`,
        code: `HB-${hNum}${bIdx === 0 ? 'A' : 'B'}`,
        labelAr: `مفصلة جسم خلفية #${hNum}`,
        kind: 'base_leaf',
        worldPos: [round3(cx + dx - t * 0.5), pivotY, pivotZ],
        worldRot: [0, Math.PI / 2, 0],
        explodeDir: [0, 0.35, -1.35],
        arrowFrom: [round3(cx + dx), pivotY, round3(pivotZ - 26)],
        arrowTo: [round3(cx + dx), pivotY, round3(pivotZ - knuckleOuterRadiusMm - 2)],
        shapePts: leafShapePts,
        holeCircle: [0, 0, pinR],
        extrudeDepthMm: t,
        attachesToLid: false,
        widthMm: leafW,
        heightMm: leafH,
      });
    });

    // Center lid knuckle leaf (rotated so its stem plugs forward into TOP lid!)
    const lidDx = pinStyle === 'integrated_ear' ? (idx === 0 ? t + leafAxialGap : -(t + leafAxialGap)) : 0;
    parts3D.push({
      id: `HINGE_PIN_LID_${hNum}`,
      code: `HL-${hNum}`,
      labelAr: `ذراع مفصلة الغطاء #${hNum}`,
      kind: 'lid_leaf',
      worldPos: [round3(cx + lidDx - t * 0.5), pivotY, pivotZ],
      worldRot: [Math.PI / 2, Math.PI / 2, 0],
      explodeDir: [0, 1.35, -0.55],
      arrowFrom: [round3(cx + lidDx), round3(pivotY + 28), pivotZ],
      arrowTo: [round3(cx + lidDx), round3(pivotY + knuckleOuterRadiusMm + 2), pivotZ],
      shapePts: leafShapePts,
      holeCircle: [0, 0, pinR],
      extrudeDepthMm: t,
      attachesToLid: true,
      widthMm: leafW,
      heightMm: leafH,
    });

    // Horizontal Pivot Pin passing along X right through the knuckle eye centers!
    parts3D.push({
      id: `HINGE_PIN_ROD_${hNum}`,
      code: `HP-${hNum}`,
      labelAr: `مسمار محور المفصلة #${hNum}`,
      kind: 'pivot_pin',
      worldPos: [round3(cx), pivotY, round3(pivotZ - pinShaftH * 0.35)],
      worldRot: [0, 0, 0],
      explodeDir: [cx <= 0 ? -1.45 : 1.45, 0.4, -0.9],
      arrowFrom: [round3(cx + (cx <= 0 ? -24 : 24)), pivotY, pivotZ],
      arrowTo: [round3(cx + (cx <= 0 ? -pinTotalW * 0.55 : pinTotalW * 0.55)), pivotY, pivotZ],
      shapePts: pin3DShape,
      extrudeDepthMm: round3(Math.max(1.6, Math.min(t, pinShaftH * 0.8))),
      attachesToLid: false,
      widthMm: pinTotalW,
      heightMm: pinHeadH,
    });
  });

  return {
    enabled: true,
    type,
    livingPattern,
    pinStyle,
    wallHeightMm,
    lidThumbNotchEnabled,
    bendRadiusMm,
    bendArcLengthMm,
    kerfPitchMm,
    bridgeWidthMm,
    kerfRowCount,
    linkColumns,
    anglePerRowDeg,
    flexSafetyRating,
    hingeCount: effectiveHingeCount,
    pinDiameterMm,
    pinHoleDiameterMm,
    pinClearanceMm,
    knuckleOuterRadiusMm,
    knuckleCenterXs,
    pivotAxisYZ: [pivotY, pivotZ],
    wallMortises,
    livingHingeWrapPart,
    cutParts,
    parts3D,
  };
}
