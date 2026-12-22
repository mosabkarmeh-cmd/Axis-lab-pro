export type SideWallPegLockMode = 'none' | 'single' | 'dual' | 'all';
export type PegLockStyle = 'wedge' | 't_head' | 'flex_snap';

export interface SideWallPegLockOptions {
  sideWallPegLocks?: string;
  pegLockStyle?: string;
  pegProtrusionMm?: number;
  pegClearance?: number;
  pegSpareCount?: number;
}

export interface PegTenonMortiseSlot {
  wall: 'LEFT' | 'RIGHT';
  corner: 'front' | 'back';
  tabIndex: number;
  /** Local panel X (can be < 0 on front-edge tenon or > outerD - preload on back-edge tenon) */
  x: number;
  /** Local panel Y (SVG Y-down from top edge) */
  y: number;
  w: number;
  h: number;
  centerV: number;
}

export interface PegCutPart {
  id: string;
  code: string;
  isSpare: boolean;
  w: number;
  h: number;
  shoulderX: number;
  pts: [number, number][];
}

export interface PegLock3DPlacement {
  id: string;
  code: string;
  labelAr: string;
  wall: 'LEFT' | 'RIGHT';
  corner: 'front' | 'back';
  tabIndex: number;
  /** World-space position of peg origin (sx=0 at outer side-wall face, sy=0 at slot center, sz=0..t) */
  worldPos: [number, number, number];
  /** Euler rotation [rx, ry, rz] */
  worldRot: [number, number, number];
  /** Exploded-view & assembly insertion travel direction (points outward along extraction axis) */
  explodeDir: [number, number, number];
  /** World-space insertion arrow from -> to for the Assembly Guide */
  arrowFrom: [number, number, number];
  arrowTo: [number, number, number];
  /** 2D outline centered at (shoulderX, totalH/2) ready for THREE.Shape */
  shapePts: [number, number][];
  pegLengthMm: number;
  pegHeightMm: number;
}

export interface SideWallPegLockPlan {
  enabled: boolean;
  mode: SideWallPegLockMode;
  style: PegLockStyle;
  /** Even vertical finger indices locked on the right edge (top-down) */
  lockedTabIndices: number[];
  /** Matching vertical finger indices locked on the left edge (bottom-up, same Y heights) */
  lockedLeftEdgeIndices: number[];
  /** Extra outward tenon protrusion past the mating FRONT/BACK outer face (mm) */
  extraExtensionMm: number;
  /** Remaining shear bridge at the tip of the extended tenon outside the mortise slot (mm) */
  tipBridgeMm: number;
  /** Mortise slot width across thickness (mm) */
  slotWidthMm: number;
  /** Mortise slot vertical height inside the finger (mm) */
  slotHeightMm: number;
  /** Clearance offset applied to mortise slot width (mm) */
  pegClearanceMm: number;
  /** Peg overall length (mm) */
  pegLengthMm: number;
  /** Peg head height (mm) */
  pegHeadHeightMm: number;
  /** Number of locks per vertical corner seam */
  pegsPerCorner: number;
  /** Total active pegs installed on the 4 vertical corners */
  totalRequiredPegs: number;
  /** Spare pegs cut on the laser sheet */
  spareCount: number;
  /** Total laser-cut pegs (required + spares) */
  totalCutPegs: number;
  /** Mortise slots punched into LEFT & RIGHT protruding tenons */
  wallMortises: PegTenonMortiseSlot[];
  /** Laser-cut peg parts laid out on the 2D sheet */
  cutParts: PegCutPart[];
  /** Exact 3D world-space placements for all active pegs */
  placements3D: PegLock3DPlacement[];
}

export function parseSideWallPegLockMode(raw?: string): SideWallPegLockMode {
  const s = String(raw || '').toLowerCase();
  if (!s || s.includes('none') || s.includes('بدون')) return 'none';
  if (s.includes('all') || s.includes('كل إصبع') || s.includes('كامل')) return 'all';
  if (s.includes('dual') || s.includes('مزدوج') || s.includes('2')) return 'dual';
  if (s.includes('single') || s.includes('مركزي') || s.includes('1')) return 'single';
  return 'none';
}

export function parsePegLockStyle(raw?: string): PegLockStyle {
  const s = String(raw || '').toLowerCase();
  if (s.includes('flex') || s.includes('snap') || s.includes('مشقوق') || s.includes('مرن')) return 'flex_snap';
  if (s.includes('t-head') || s.includes('t_head') || s.includes('مزدوج الكتف') || s.includes('وتد t')) return 't_head';
  return 'wedge';
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

/**
 * Generates a single watertight, laser-cuttable 2D locking peg polygon in [0..totalW] x [0..totalH],
 * symmetric about y = totalH / 2, with the stop shoulder positioned at x = shoulderX.
 */
export function buildSinglePegOutline(
  style: PegLockStyle,
  slotH: number,
  thickness: number,
  tipLen: number,
  headLen: number
): { pts: [number, number][]; totalW: number; totalH: number; shoulderX: number } {
  const t = Math.max(1, thickness);
  const sh = Math.max(2.0, slotH);
  const hLen = Math.max(3.8, headLen);
  const tLen = Math.max(3.8, tipLen);
  const totalW = round3(hLen + t + tLen);

  if (style === 't_head') {
    const headH = Math.max(sh * 1.92, sh + 4.2);
    const cy = headH * 0.5;
    const ch = Math.min(1.2, hLen * 0.24, headH * 0.14);
    const neckHalf = sh * 0.502;
    const detentX1 = hLen + t + Math.min(0.65, tLen * 0.14);
    const detentX2 = hLen + t + Math.min(1.65, tLen * 0.34);
    const detentHalf = neckHalf + Math.min(0.24, sh * 0.045);
    const leadX = totalW - Math.min(2.2, tLen * 0.38);
    const tipHalf = Math.max(0.75, sh * 0.28);

    const pts: [number, number][] = [
      [ch, 0],
      [hLen, 0],
      [hLen, cy - neckHalf],
      [hLen + t, cy - neckHalf],
      [detentX1, cy - detentHalf],
      [detentX2, cy - neckHalf * 0.96],
      [leadX, cy - neckHalf * 0.92],
      [totalW, cy - tipHalf],
      [totalW, cy + tipHalf],
      [leadX, cy + neckHalf * 0.92],
      [detentX2, cy + neckHalf * 0.96],
      [detentX1, cy + detentHalf],
      [hLen + t, cy + neckHalf],
      [hLen, cy + neckHalf],
      [hLen, headH],
      [ch, headH],
      [0, headH - ch],
      [0, ch],
    ];
    return {
      pts: pts.map(([x, y]) => [round3(x), round3(y)]),
      totalW,
      totalH: round3(headH),
      shoulderX: round3(hLen),
    };
  }

  if (style === 'flex_snap') {
    const headH = Math.max(sh * 1.78, sh + 3.6);
    const cy = headH * 0.5;
    const ch = Math.min(1.1, hLen * 0.24, headH * 0.14);
    const shaftHalf = sh * 0.482;
    const barbPeakX = hLen + t + Math.min(0.55, tLen * 0.12);
    const barbRampX = hLen + t + Math.min(2.6, tLen * 0.52);
    const barbHalf = sh * 0.5 + Math.min(0.68, sh * 0.13);
    const tipHalf = Math.max(0.85, sh * 0.34);
    // Central spring-compression slit opening cleanly at the nose tip (watertight single loop)
    const slitHalf = Math.max(0.38, Math.min(sh * 0.13, shaftHalf * 0.36));
    const slitRootX = hLen + Math.max(0.55, t * 0.25);

    const pts: [number, number][] = [
      [ch, 0],
      [hLen, 0],
      [hLen, cy - shaftHalf],
      [hLen + t + 0.12, cy - shaftHalf],
      [barbPeakX, cy - barbHalf],
      [barbRampX, cy - shaftHalf * 0.92],
      [totalW, cy - tipHalf],
      [totalW, cy - slitHalf],
      [slitRootX, cy - slitHalf],
      [slitRootX, cy + slitHalf],
      [totalW, cy + slitHalf],
      [totalW, cy + tipHalf],
      [barbRampX, cy + shaftHalf * 0.92],
      [barbPeakX, cy + barbHalf],
      [hLen + t + 0.12, cy + shaftHalf],
      [hLen, cy + shaftHalf],
      [hLen, headH],
      [ch, headH],
      [0, headH - ch],
      [0, ch],
    ];
    return {
      pts: pts.map(([x, y]) => [round3(x), round3(y)]),
      totalW,
      totalH: round3(headH),
      shoulderX: round3(hLen),
    };
  }

  // Default: Classic Tapered Wedge Key (self-locking ~5.5 deg friction taper)
  const headH = Math.max(sh * 1.65, sh + 3.2);
  const cy = headH * 0.5;
  const ch = Math.min(1.2, hLen * 0.25, headH * 0.15);
  const startHalf = sh * 0.535;
  const midHalf = sh * 0.482;
  const tipHalf = Math.max(0.75, sh * 0.33);

  const pts: [number, number][] = [
    [ch, 0],
    [hLen, 0],
    [hLen, cy - startHalf],
    [hLen + t, cy - midHalf],
    [totalW, cy - tipHalf],
    [totalW, cy + tipHalf],
    [hLen + t, cy + midHalf],
    [hLen, cy + startHalf],
    [hLen, headH],
    [ch, headH],
    [0, headH - ch],
    [0, ch],
  ];

  return {
    pts: pts.map(([x, y]) => [round3(x), round3(y)]),
    totalW,
    totalH: round3(headH),
    shoulderX: round3(hLen),
  };
}

/**
 * Single source of truth for the Parametric Side-Wall Peg Lock mechanical retention system.
 * Shared by 2D SVG/DXF generation, DynamicParamsForm metrology preview, 3D Isometric Preview,
 * and the interactive Step-by-Step Assembly Guide.
 */
export function buildSideWallPegLockPlan(
  outerW: number,
  outerD: number,
  outerH: number,
  thickness: number,
  tabsH: number,
  effectiveKerf: number,
  options: SideWallPegLockOptions = {}
): SideWallPegLockPlan {
  const mode = parseSideWallPegLockMode(options.sideWallPegLocks);
  const style = parsePegLockStyle(options.pegLockStyle);
  const t = Math.max(1, Number(thickness) || 3);
  const n = Math.max(3, tabsH % 2 === 0 ? tabsH + 1 : tabsH);
  const innerH = Math.max(10, outerH - 2 * t);
  const step = innerH / n;

  const pegClearanceMm = round3(
    Math.max(-0.15, Math.min(0.3, Number(options.pegClearance ?? 0.04) || 0))
  );
  const slotWidthMm = round3(Math.max(0.9, t - effectiveKerf + pegClearanceMm));
  const minTipBridge = Math.max(2.2, t * 0.85);
  const rawProtrusion =
    options.pegProtrusionMm !== undefined && Number.isFinite(Number(options.pegProtrusionMm))
      ? Number(options.pegProtrusionMm)
      : Math.max(6, t * 2.1);
  const clampedProtrusion = Math.max(3.0, Math.min(16.0, rawProtrusion));
  const extraExtensionMm = mode === 'none' ? 0 : round3(Math.max(clampedProtrusion, slotWidthMm + minTipBridge));
  const tipBridgeMm = mode === 'none' ? 0 : round3(Math.max(0.5, extraExtensionMm - slotWidthMm));

  const minCheek = Math.max(1.5, t * 0.52);
  const maxSafeSlotH = Math.max(2.0, step - minCheek * 2);
  const slotHeightMm = round3(
    Math.max(2.0, Math.min(maxSafeSlotH, Math.max(t * 1.45, step * 0.44)))
  );

  const spareCount = Math.max(
    0,
    Math.min(4, Math.round(Number(options.pegSpareCount ?? 2)))
  );

  if (mode === 'none') {
    return {
      enabled: false,
      mode,
      style,
      lockedTabIndices: [],
      lockedLeftEdgeIndices: [],
      extraExtensionMm: 0,
      tipBridgeMm: 0,
      slotWidthMm,
      slotHeightMm,
      pegClearanceMm,
      pegLengthMm: 0,
      pegHeadHeightMm: 0,
      pegsPerCorner: 0,
      totalRequiredPegs: 0,
      spareCount,
      totalCutPegs: 0,
      wallMortises: [],
      cutParts: [],
      placements3D: [],
    };
  }

  // Even vertical indices (0, 2, 4, ...) are outward male fingers on LEFT & RIGHT panels
  const evenIndices: number[] = [];
  for (let i = 0; i < n; i += 2) evenIndices.push(i);

  let lockedTabIndices: number[];
  if (mode === 'single') {
    lockedTabIndices = [evenIndices[Math.floor((evenIndices.length - 1) / 2)]];
  } else if (mode === 'dual') {
    lockedTabIndices =
      evenIndices.length >= 2
        ? [evenIndices[0], evenIndices[evenIndices.length - 1]]
        : [...evenIndices];
  } else {
    lockedTabIndices = [...evenIndices];
  }

  // Left vertical edge of LEFT/RIGHT travels bottom-up, so index j = n - 1 - i matches exact same Y!
  const lockedLeftEdgeIndices = lockedTabIndices.map((i) => n - 1 - i);

  const headLen = round3(Math.max(4.4, Math.min(9.5, t * 1.55)));
  const tipLen = round3(
    Math.min(Math.max(5.8, t * 2.15), Math.max(4.0, outerW * 0.24 - t))
  );
  const pegTemplate = buildSinglePegOutline(style, slotHeightMm, t, tipLen, headLen);
  const templateCy = pegTemplate.totalH * 0.5;
  const shapePts: [number, number][] = pegTemplate.pts.map(([px, py]) => [
    round3(px - pegTemplate.shoulderX),
    round3(templateCy - py),
  ]);

  const preloadMm = 0.05;
  const wallMortises: PegTenonMortiseSlot[] = [];
  const placements3D: PegLock3DPlacement[] = [];
  const cutParts: PegCutPart[] = [];

  let pegSeq = 1;
  const walls: Array<'LEFT' | 'RIGHT'> = ['LEFT', 'RIGHT'];
  const corners: Array<'front' | 'back'> = ['front', 'back'];

  for (const wall of walls) {
    for (const corner of corners) {
      for (const tabIdx of lockedTabIndices) {
        const centerV = round3(t + (tabIdx + 0.5) * step);
        const slotY = round3(centerV - slotHeightMm * 0.5);
        const slotX =
          corner === 'front'
            ? round3(-(slotWidthMm - preloadMm))
            : round3(outerD - preloadMm);

        wallMortises.push({
          wall,
          corner,
          tabIndex: tabIdx,
          x: slotX,
          y: slotY,
          w: slotWidthMm,
          h: slotHeightMm,
          centerV,
        });

        const worldY = round3(outerH - centerV);
        const isLeft = wall === 'LEFT';
        const isFront = corner === 'front';
        const worldX = round3(isLeft ? -outerW * 0.5 : outerW * 0.5);
        const worldZ = round3(
          isLeft
            ? isFront
              ? outerD * 0.5
              : -outerD * 0.5 - t
            : isFront
            ? outerD * 0.5 + t
            : -outerD * 0.5
        );
        const worldRot: [number, number, number] = isLeft ? [0, 0, 0] : [0, Math.PI, 0];
        const explodeDir: [number, number, number] = [
          isLeft ? -1.55 : 1.55,
          0,
          isFront ? 0.22 : -0.22,
        ];
        const arrowZ = round3(isFront ? outerD * 0.5 + t * 0.5 : -outerD * 0.5 - t * 0.5);
        const arrowFrom: [number, number, number] = [
          round3(worldX + (isLeft ? -26 : 26)),
          worldY,
          arrowZ,
        ];
        const arrowTo: [number, number, number] = [
          round3(worldX + (isLeft ? -5 : 5)),
          worldY,
          arrowZ,
        ];

        const code = `PEG-${pegSeq}`;
        const cornerAr = isFront ? 'الأمامي' : 'الخلفي';
        const wallAr = isLeft ? 'الأيسر' : 'الأيمن';

        placements3D.push({
          id: `PEG_LOCK_${wall}_${corner.toUpperCase()}_${tabIdx}`,
          code,
          labelAr: `وتد قفل ${wallAr} ${cornerAr} (${code})`,
          wall,
          corner,
          tabIndex: tabIdx,
          worldPos: [worldX, worldY, worldZ],
          worldRot,
          explodeDir,
          arrowFrom,
          arrowTo,
          shapePts,
          pegLengthMm: pegTemplate.totalW,
          pegHeightMm: pegTemplate.totalH,
        });

        cutParts.push({
          id: `peg_cut_${pegSeq}`,
          code,
          isSpare: false,
          w: pegTemplate.totalW,
          h: pegTemplate.totalH,
          shoulderX: pegTemplate.shoulderX,
          pts: pegTemplate.pts,
        });

        pegSeq++;
      }
    }
  }

  for (let s = 1; s <= spareCount; s++) {
    cutParts.push({
      id: `peg_spare_${s}`,
      code: `SP-${s}`,
      isSpare: true,
      w: pegTemplate.totalW,
      h: pegTemplate.totalH,
      shoulderX: pegTemplate.shoulderX,
      pts: pegTemplate.pts,
    });
  }

  return {
    enabled: true,
    mode,
    style,
    lockedTabIndices,
    lockedLeftEdgeIndices,
    extraExtensionMm,
    tipBridgeMm,
    slotWidthMm,
    slotHeightMm,
    pegClearanceMm,
    pegLengthMm: pegTemplate.totalW,
    pegHeadHeightMm: pegTemplate.totalH,
    pegsPerCorner: lockedTabIndices.length,
    totalRequiredPegs: placements3D.length,
    spareCount,
    totalCutPegs: cutParts.length,
    wallMortises,
    cutParts,
    placements3D,
  };
}
