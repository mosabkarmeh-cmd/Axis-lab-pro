import { BoxMakerEngine, convertPathsToDXF, type EngineOutput } from './AxisLab_AllEngines';
import { buildPartitionGridPlan } from './AxisLab_PartitionGridEngine';
import { type SideWallPegLockPlan } from './AxisLab_PegLockEngine';
import { type BoxHingePlan } from './AxisLab_BoxHingeEngine';

interface VecPath {
  layer: 'CUT' | 'SCORE' | 'ENGRAVE';
  points: [number, number][];
  closed?: boolean;
}

function ptsToSvgD(pts: [number, number][], closed = true): string {
  if (!pts.length) return '';
  return (
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(3)} ${p[1].toFixed(3)}`).join(' ') +
    (closed ? ' Z' : '')
  );
}

function rectPts(x: number, y: number, w: number, h: number): [number, number][] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

function circlePts(cx: number, cy: number, r: number, segs = 32): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function calcCutLen(paths: VecPath[]): number {
  let len = 0;
  for (const p of paths) {
    if (p.layer !== 'CUT') continue;
    const count = p.closed === false ? p.points.length - 1 : p.points.length;
    for (let i = 0; i < count; i++) {
      const a = p.points[i];
      const b = p.points[(i + 1) % p.points.length];
      len += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
  }
  return Math.round(len);
}

export class ExtendedBoxEngines {
  /**
   * 1. Living-Hinge Clamshell Box with Curved Kerf-Bend Spine & Snap Clasp Latch
   */
  static generateHingedLivingHingeBox(params: Record<string, any>): EngineOutput {
    const W = Math.max(60, Number(params.width) || 160);
    const D = Math.max(55, Number(params.depth) || 105);
    const H = Math.max(30, Number(params.height) || 55);
    const t = Math.max(1.5, Math.min(6, Number(params.thickness) || 3));
    const rawKerf = Math.max(0, Math.min(0.5, Number(params.kerf ?? 0.15)));
    const joinTol = BoxMakerEngine.resolveJoineryTolerance(rawKerf, t, params);
    const kerf = joinTol.effectiveKerfOffsetMm;
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const hingePitch = Math.max(1.8, Math.min(4.5, Number(params.hingePitch) || 2.5));
    const addLatch = !String(params.latchStyle || '').toLowerCase().includes('none') && !String(params.latchStyle || '').includes('بدون');
    const gap = Math.max(10, t * 3.2);

    const bendR = Math.max(t * 3.5, Math.min(H * 0.44, D * 0.36, Number(params.bendRadius) || H * 0.36));
    const arcLen = Number(((Math.PI / 2) * bendR).toFixed(3));
    const flatBottomD = Math.max(16, D - bendR);
    const flatRearH = Math.max(10, H - 2 * bendR);
    const flapH = addLatch ? Math.min(H * 0.55, Math.max(16, t * 5)) : 0;

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
    const tabsFlatD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, flatBottomD - t), t, fingerMode);
    const tabsFrontH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, H - 2 * t), t, fingerMode);

    const dxfPaths: VecPath[] = [];
    let svgBody = '';
    const addCutPoly = (pts: [number, number][], closed = true) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed });
      svgBody += `<path d="${ptsToSvgD(pts, closed)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.0" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // 1. Wrap-Around Continuous Flexible Living-Hinge Shell (Bottom + Lower Bend + Rear + Upper Bend + Lid + Front Clasp Flap)
    // Oriented vertically along Y: [0..flatBottomD]=Base, [..+arcLen]=Bend1, [..+flatRearH]=Rear, [..+arcLen]=Bend2, [..+flatBottomD]=Lid, [..+flapH]=Front Clasp
    const y0 = t;
    const yBend1Start = y0 + flatBottomD;
    const yRearStart = yBend1Start + arcLen;
    const yBend2Start = yRearStart + flatRearH;
    const yLidStart = yBend2Start + arcLen;
    const yLidEnd = yLidStart + flatBottomD;
    const yFlapEnd = yLidEnd + flapH;

    const shellOx = t;
    const shellRaw: [number, number][] = [
      // Front-Bottom edge (mates Front Wall bottom with male_odd comb fingers)
      ...BoxMakerEngine.traceCombSide(shellOx, y0, shellOx + W, y0, t, tabsW, 'male_odd', kerf, t, t, false, false, false),
      // Right edge of Base (mates Right Side Wall bottom with male_odd comb fingers along [y0+t .. yBend1Start])
      ...BoxMakerEngine.traceCombSide(shellOx + W, y0, shellOx + W, yBend1Start, t, tabsFlatD, 'male_odd', kerf, t, 0, false, false, false),
      // Outer continuous right edge through Bend1 -> Rear -> Bend2 -> Lid
      [shellOx + W, yBend1Start],
      [shellOx + W, yLidEnd],
    ];
    if (addLatch) {
      const flapInset = Math.min(18, W * 0.14);
      shellRaw.push(
        [shellOx + W - flapInset, yFlapEnd],
        [shellOx + flapInset, yFlapEnd],
        [shellOx, yLidEnd]
      );
    } else {
      shellRaw.push([shellOx, yLidEnd]);
    }
    shellRaw.push(
      [shellOx, yBend1Start],
      // Left edge of Base (mates Left Side Wall bottom with male_odd comb fingers along [yBend1Start .. y0+t])
      ...BoxMakerEngine.traceCombSide(shellOx, yBend1Start, shellOx, y0, t, tabsFlatD, 'male_odd', kerf, 0, t, false, false, false)
    );
    addCutPoly(BoxMakerEngine.cleanPolygonPoints(shellRaw), true);

    // Living-Hinge staggered kerf relief lines inside Bend 1 and Bend 2
    const addLivingHingeBand = (bandY0: number, bandLen: number) => {
      const marginX = Math.max(4, t * 1.4);
      const innerSpanW = W - 2 * marginX;
      const rows = Math.max(4, Math.floor(bandLen / hingePitch));
      const actualPitch = bandLen / rows;
      const bridge = Math.max(2.4, Math.min(4.5, innerSpanW * 0.04));
      const segCount = Math.max(2, Math.round(innerSpanW / 26));

      for (let r = 1; r < rows; r++) {
        const y = bandY0 + r * actualPitch;
        if (r % 2 === 1) {
          const segLen = (innerSpanW - (segCount - 1) * bridge) / segCount;
          for (let s = 0; s < segCount; s++) {
            const x1 = shellOx + marginX + s * (segLen + bridge);
            const x2 = x1 + segLen;
            addCutPoly([[x1, y], [x2, y]], false);
          }
        } else {
          const halfBridge = bridge * 0.5;
          const unit = innerSpanW / segCount;
          addCutPoly([[shellOx + marginX, y], [shellOx + marginX + unit * 0.5 - halfBridge, y]], false);
          for (let s = 0; s < segCount - 1; s++) {
            const x1 = shellOx + marginX + (s + 0.5) * unit + halfBridge;
            const x2 = shellOx + marginX + (s + 1.5) * unit - halfBridge;
            addCutPoly([[x1, y], [x2, y]], false);
          }
          addCutPoly([[shellOx + marginX + innerSpanW - unit * 0.5 + halfBridge, y], [shellOx + W - marginX, y]], false);
        }
      }
    };
    addLivingHingeBand(yBend1Start, arcLen);
    addLivingHingeBand(yBend2Start, arcLen);

    // Latch clasp slot in the fold-over front flap
    const latchW = Math.max(12, Math.min(26, W * 0.18));
    const slotW = Math.max(0.8, t - kerf);
    if (addLatch) {
      const claspSlotW = Math.max(6, latchW - kerf);
      const claspSlotH = Math.max(1.2, t + 0.25);
      addCutPoly(rectPts(shellOx + (W - claspSlotW) * 0.5, yLidEnd + flapH * 0.45 - claspSlotH * 0.5, claspSlotW, claspSlotH), true);
    }
    addLabel(shellOx + W * 0.5, y0 + flatBottomD * 0.5, `BASE + LIVING-HINGE SHELL (${W}mm)`);
    addLabel(shellOx + W * 0.5, yLidStart + flatBottomD * 0.5, `INTEGRATED LID COVER`);

    // 2. Left & Right Rounded-Back Side Walls (D x H) with comb fingers along Front (tabsFrontH) & flat Bottom (tabsFlatD)
    const sideOx = shellOx + W + gap;
    const buildSideLocal = (): [number, number][] => {
      const pts: [number, number][] = [];
      // Rear vertical back -> Upper-rear quarter arc -> Top straight edge -> Front comb edge -> Bottom comb edge -> Lower-rear quarter arc
      const arcSegs = 12;
      // Upper-rear arc: from (0, bendR) up-right to (bendR, 0)
      for (let i = 0; i <= arcSegs; i++) {
        const a = Math.PI + (i / arcSegs) * (Math.PI / 2);
        pts.push([bendR + bendR * Math.cos(a), bendR + bendR * Math.sin(a)]);
      }
      // Top flat rim edge to (D - t, 0) (yields Front top corner to Front Wall)
      pts.push([D - t, 0]);
      // Front vertical comb edge (mates Front Wall male_odd with female_even)
      pts.push(...BoxMakerEngine.traceCombSide(D, 0, D, H, t, tabsFrontH, 'female_even', kerf, t, t, false, false, true));
      // Bottom flat comb edge (from D - t to bendR, mating Base male_odd with female_even)
      pts.push(...BoxMakerEngine.traceCombSide(D, H, bendR, H, t, tabsFlatD, 'female_even', kerf, t, 0, false, false, false));
      // Lower-rear arc: from (bendR, H) up-left to (0, H - bendR)
      for (let i = 1; i <= arcSegs; i++) {
        const a = Math.PI / 2 + (i / arcSegs) * (Math.PI / 2);
        pts.push([bendR + bendR * Math.cos(a), H - bendR + bendR * Math.sin(a)]);
      }
      return BoxMakerEngine.cleanPolygonPoints(pts);
    };
    const sideLocal = buildSideLocal();
    const s1Oy = t;
    addCutPoly(sideLocal.map(([x, y]) => [sideOx + x, s1Oy + y]), true);
    addLabel(sideOx + D * 0.5, s1Oy + H * 0.5, `LEFT SIDE (${D}x${H})`);

    const s2Oy = s1Oy + H + gap;
    addCutPoly(
      BoxMakerEngine.mirrorPolygonX(
        sideLocal.map(([x, y]) => [sideOx + x, s2Oy + y]),
        sideOx,
        D
      ),
      true
    );
    addLabel(sideOx + D * 0.5, s2Oy + H * 0.5, `RIGHT SIDE (${D}x${H})`);

    // 3. Front Wall (W x H) with comb fingers on Bottom (tabsW) & Left/Right (tabsFrontH) + Centered Latch Catch Slot
    const frontOy = s2Oy + H + gap;
    const frontPts = BoxMakerEngine.buildCombPanel('front_back', W, H, t, tabsW, tabsFrontH, kerf, sideOx, frontOy, true).points;
    addCutPoly(frontPts, true);
    if (addLatch) {
      const catchSlotW = Math.max(6, latchW - kerf);
      addCutPoly(rectPts(sideOx + (W - catchSlotW) * 0.5, frontOy + flapH * 0.45 - slotW * 0.5, catchSlotW, slotW), true);
      // Separate snap-in Front Latch Catch Tab piece
      const tabOy = frontOy + H + gap;
      const tabTotalH = t * 2.8;
      const tabPts = BoxMakerEngine.cleanPolygonPoints([
        [sideOx, tabOy],
        [sideOx + latchW + kerf, tabOy],
        [sideOx + latchW + kerf, tabOy + tabTotalH],
        [sideOx + latchW + kerf + 2, tabOy + tabTotalH],
        [sideOx + latchW + kerf + 2, tabOy + tabTotalH + t],
        [sideOx - 2, tabOy + tabTotalH + t],
        [sideOx - 2, tabOy + tabTotalH],
        [sideOx, tabOy + tabTotalH],
      ]);
      addCutPoly(tabPts, true);
      addLabel(sideOx + latchW * 0.5, tabOy + tabTotalH * 0.5, `LATCH`);
    }
    addLabel(sideOx + W * 0.5, frontOy + H * 0.58, `FRONT WALL (${W}x${H})`);

    const totalW = sideOx + Math.max(D, W) + t * 2;
    const totalH = Math.max(yFlapEnd, frontOy + H + (addLatch ? gap + t * 4 : 0)) + t * 2;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: addLatch ? 5 : 4,
      cutPathLengthMm: calcCutLen(dxfPaths),
    };
  }

  /**
   * 2. Multi-Drawer Parts & Desk Cabinet with Interlocking Shelving & Pull-Out Drawers
   */
  static generateMultiDrawerCabinet(params: Record<string, any>): EngineOutput {
    const W = Math.max(90, Number(params.width) || 220);
    const D = Math.max(70, Number(params.depth) || 130);
    const H = Math.max(70, Number(params.height) || 160);
    const cols = Math.max(1, Math.min(4, Math.round(Number(params.drawerCols) || 2)));
    const rows = Math.max(2, Math.min(5, Math.round(Number(params.drawerRows) || 3)));
    const t = Math.max(2, Math.min(8, Number(params.thickness) || 3));
    const rawKerf = Math.max(0, Math.min(0.5, Number(params.kerf ?? 0.15)));
    const joinTol = BoxMakerEngine.resolveJoineryTolerance(rawKerf, t, params);
    const kerf = joinTol.effectiveKerfOffsetMm;
    const clearance = Math.max(0.3, Math.min(2.0, Number(params.drawerClearance ?? 0.8)));
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const scopeRaw = String(params.scope || 'full').toLowerCase();
    const includeFrame = !scopeRaw.includes('drawers only') && !scopeRaw.includes('الأدراج فقط');
    const includeDrawers = !scopeRaw.includes('frame only') && !scopeRaw.includes('الهيكل فقط');
    const gap = Math.max(10, t * 3);
    const slotW = Math.max(0.8, t - kerf);

    const innerW = W - 2 * t;
    const innerH = H - 2 * t;
    const innerD = D - t; // Open front! Back wall takes thickness t
    const cellW = (innerW - (cols - 1) * t) / cols;
    const cellH = (innerH - (rows - 1) * t) / rows;

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
    const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, H - 2 * t), t, fingerMode);

    const dxfPaths: VecPath[] = [];
    let svgBody = '';
    let partsCount = 0;

    const addCutPoly = (pts: [number, number][], isPart = true) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${ptsToSvgD(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
      if (isPart) partsCount++;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    let cursorY = t;
    let maxRightX = t;

    if (includeFrame) {
      // Cabinet shell: Open Front (Front edge is flat), comb fingers on Top, Bottom, Back, Left, Right!
      // Top & Bottom Plates (W x D): Top=Back (male_odd), Right=Right (male_odd), Bottom=Front (flat_outer), Left=Left (male_odd)
      const buildCabinetTopBottom = (ox: number, oy: number): [number, number][] =>
        BoxMakerEngine.buildCustomCombPanel(
          W,
          D,
          t,
          {
            top: { profile: 'male_odd', fingers: tabsW, startOut: false, endOut: false, includeCorners: false },
            right: { profile: 'male_odd', fingers: tabsD, startOut: false, endOut: true, includeCorners: true },
            bottom: { profile: 'flat_outer', fingers: tabsW, startOut: true, endOut: true, includeCorners: true },
            left: { profile: 'male_odd', fingers: tabsD, startOut: true, endOut: false, includeCorners: true },
          },
          kerf,
          ox,
          oy
        );

      const shelfTabW = Math.max(12, Math.min(28, innerD * 0.24));
      const shelfSlotL = Math.max(6, shelfTabW - kerf);
      const shelfSlotCenterD = t + innerD * 0.5;
      const colTabD = Math.max(12, Math.min(28, innerD * 0.24));
      const colSlotL = Math.max(6, colTabD - kerf);

      // 1. Top & Bottom Shell Panels
      for (let tb = 0; tb < 2; tb++) {
        const ox = t + tb * (W + gap);
        addCutPoly(buildCabinetTopBottom(ox, cursorY));
        // Vertical divider lock slots on Top & Bottom
        for (let c = 1; c < cols; c++) {
          const sx = ox + t + c * cellW + (c - 0.5) * t;
          addCutPoly(rectPts(sx - slotW * 0.5, cursorY + shelfSlotCenterD - colSlotL * 0.5, slotW, colSlotL), false);
        }
        addLabel(ox + W * 0.5, cursorY + D * 0.5, tb === 0 ? `CABINET TOP (${W}x${D})` : `CABINET BOTTOM (${W}x${D})`);
        maxRightX = Math.max(maxRightX, ox + W);
      }
      cursorY += D + gap;

      // 2. Left & Right Shell Walls (D x H): Left=Back (female_even mating Back Wall), Right=Front (flat_outer), Top/Bottom=female_even mating Top/Bottom!
      const buildCabinetSideWall = (ox: number, oy: number): [number, number][] =>
        BoxMakerEngine.buildCustomCombPanel(
          D,
          H,
          t,
          {
            top: { profile: 'female_even', fingers: tabsD, startOut: false, endOut: true, includeCorners: false },
            right: { profile: 'flat_outer', fingers: tabsH, startOut: true, endOut: true, includeCorners: true },
            bottom: { profile: 'female_even', fingers: tabsD, startOut: true, endOut: false, includeCorners: false },
            left: { profile: 'female_even', fingers: tabsH, startOut: false, endOut: false, includeCorners: true },
          },
          kerf,
          ox,
          oy
        );

      const leftOx = t;
      const rightOx = leftOx + D + gap;
      for (let s = 0; s < 2; s++) {
        const sx = s === 0 ? leftOx : rightOx;
        const pts = buildCabinetSideWall(sx, cursorY);
        addCutPoly(s === 0 ? pts : BoxMakerEngine.mirrorPolygonX(pts, sx, D));
        // Horizontal shelf lock slots
        for (let r = 1; r < rows; r++) {
          const sy = cursorY + t + r * cellH + (r - 0.5) * t;
          const slotX = s === 0 ? sx + shelfSlotCenterD : sx + (D - shelfSlotCenterD);
          addCutPoly(rectPts(slotX - shelfSlotL * 0.5, sy - slotW * 0.5, shelfSlotL, slotW), false);
        }
        addLabel(sx + D * 0.5, cursorY + H * 0.5, s === 0 ? `CABINET LEFT (${D}x${H})` : `CABINET RIGHT (${D}x${H})`);
      }

      // 3. Back Wall (W x H, full comb fingers on all 4 edges + shelf & column divider slots)
      const backOx = rightOx + D + gap;
      addCutPoly(BoxMakerEngine.buildCombPanel('front_back', W, H, t, tabsW, tabsH, kerf, backOx, cursorY, false).points);
      const backTabSpanW = Math.max(12, Math.min(30, cellW * 0.42));
      const backSlotW = Math.max(6, backTabSpanW - kerf);
      for (let r = 1; r < rows; r++) {
        const sy = cursorY + t + r * cellH + (r - 0.5) * t;
        for (let c = 0; c < cols; c++) {
          const cx = backOx + t + c * (cellW + t) + cellW * 0.5;
          addCutPoly(rectPts(cx - backSlotW * 0.5, sy - slotW * 0.5, backSlotW, slotW), false);
        }
      }
      addLabel(backOx + W * 0.5, cursorY + H * 0.5, `CABINET BACK (${W}x${H})`);
      maxRightX = Math.max(maxRightX, backOx + W);
      cursorY += H + gap;

      // 4. Horizontal Shelf Dividers (rows - 1) with Left/Right/Back interlocking tabs + front cross-slots for vertical columns
      const shelfHalfSlot = innerD * 0.5;
      for (let r = 1; r < rows; r++) {
        const ox = t + (r - 1) * (W + gap);
        const tabD = shelfTabW + kerf;
        const yMid = cursorY + innerD * 0.5;
        const raw: [number, number][] = [[ox + t, cursorY + t]];
        // Back edge tabs (top edge of shelf)
        for (let c = 0; c < cols; c++) {
          const cx = ox + t + c * (cellW + t) + cellW * 0.5;
          const tw = backTabSpanW + kerf;
          raw.push([cx - tw * 0.5, cursorY + t], [cx - tw * 0.5, cursorY], [cx + tw * 0.5, cursorY], [cx + tw * 0.5, cursorY + t]);
        }
        raw.push(
          [ox + W - t, cursorY + t],
          [ox + W - t, yMid - tabD * 0.5],
          [ox + W, yMid - tabD * 0.5],
          [ox + W, yMid + tabD * 0.5],
          [ox + W - t, yMid + tabD * 0.5],
          [ox + W - t, cursorY + D]
        );
        // Front cross-slots for vertical column dividers
        for (let c = cols - 1; c >= 1; c--) {
          const cx = ox + t + c * cellW + (c - 0.5) * t;
          raw.push(
            [cx + slotW * 0.5, cursorY + D],
            [cx + slotW * 0.5, cursorY + D - shelfHalfSlot],
            [cx - slotW * 0.5, cursorY + D - shelfHalfSlot],
            [cx - slotW * 0.5, cursorY + D]
          );
        }
        raw.push(
          [ox + t, cursorY + D],
          [ox + t, yMid + tabD * 0.5],
          [ox, yMid + tabD * 0.5],
          [ox, yMid - tabD * 0.5],
          [ox + t, yMid - tabD * 0.5]
        );
        addCutPoly(BoxMakerEngine.cleanPolygonPoints(raw));
        addLabel(ox + W * 0.5, cursorY + D * 0.55, `SHELF ${r}`);
        maxRightX = Math.max(maxRightX, ox + W);
      }
      if (rows > 1) cursorY += D + gap;

      // 5. Vertical Column Dividers (cols - 1) with Top/Bottom interlocking tabs + rear cross-slots for horizontal shelves
      for (let c = 1; c < cols; c++) {
        const ox = t + (c - 1) * (D + gap);
        const tabD = colTabD + kerf;
        const xMid = ox + shelfSlotCenterD;
        const raw: [number, number][] = [
          [ox + t, cursorY + t],
          [xMid - tabD * 0.5, cursorY + t],
          [xMid - tabD * 0.5, cursorY],
          [xMid + tabD * 0.5, cursorY],
          [xMid + tabD * 0.5, cursorY + t],
          [ox + D, cursorY + t],
          [ox + D, cursorY + H - t],
          [xMid + tabD * 0.5, cursorY + H - t],
          [xMid + tabD * 0.5, cursorY + H],
          [xMid - tabD * 0.5, cursorY + H],
          [xMid - tabD * 0.5, cursorY + H - t],
          [ox + t, cursorY + H - t],
        ];
        // Rear cross-slots mating horizontal shelves
        for (let r = rows - 1; r >= 1; r--) {
          const sy = cursorY + t + r * cellH + (r - 0.5) * t;
          raw.push(
            [ox + t, sy + slotW * 0.5],
            [ox + t + shelfHalfSlot, sy + slotW * 0.5],
            [ox + t + shelfHalfSlot, sy - slotW * 0.5],
            [ox + t, sy - slotW * 0.5]
          );
        }
        addCutPoly(BoxMakerEngine.cleanPolygonPoints(raw));
        addLabel(ox + D * 0.65, cursorY + H * 0.5, `COL DIV ${c}`);
        maxRightX = Math.max(maxRightX, ox + D);
      }
      if (cols > 1) cursorY += H + gap;
    }

    // 6. Pull-Out Open-Top Comb-Finger Drawers (cols x rows drawers!)
    if (includeDrawers) {
      const dW = Math.max(28, Number((cellW - 2 * clearance).toFixed(2)));
      const dD = Math.max(30, Number((innerD - clearance).toFixed(2)));
      const dH = Math.max(20, Number((cellH - 2 * clearance).toFixed(2)));
      const dTabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, dW - 2 * t), t, fingerMode);
      const dTabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, dD - 2 * t), t, fingerMode);
      const dTabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, dH - 2 * t), t, fingerMode);

      const drawerCount = cols * rows;
      const pullR = Math.min(10, dH * 0.34, dW * 0.16);
      for (let idx = 0; idx < drawerCount; idx++) {
        const rowY = cursorY;
        let xCur = t;
        // Drawer Base (dW x dD)
        addCutPoly(BoxMakerEngine.buildCombPanel('bottom_top', dW, dD, t, dTabsW, dTabsD, kerf, xCur, rowY, false).points);
        addLabel(xCur + dW * 0.5, rowY + dD * 0.5, `DRW ${idx + 1} BASE`);
        xCur += dW + gap;

        // Drawer Front with semi-circular ergonomic top finger scoop
        const canScoop = dH - pullR > t + 4 && dW - 2 * t > pullR * 2 + 8;
        const frontRaw: [number, number][] = [];
        if (canScoop) {
          const midX = xCur + dW * 0.5;
          frontRaw.push([xCur, rowY], [midX - pullR, rowY]);
          for (let i = 0; i <= 12; i++) {
            const a = Math.PI - (i / 12) * Math.PI;
            frontRaw.push([midX + pullR * Math.cos(a), rowY + pullR * Math.sin(a)]);
          }
          frontRaw.push([xCur + dW, rowY]);
        } else {
          frontRaw.push([xCur, rowY], [xCur + dW, rowY]);
        }
        frontRaw.push(
          ...BoxMakerEngine.traceCombSide(xCur + dW, rowY, xCur + dW, rowY + dH, t, dTabsH, 'male_odd', kerf, t, t, true, true, true),
          ...BoxMakerEngine.traceCombSide(xCur + dW, rowY + dH, xCur, rowY + dH, t, dTabsW, 'female_even', kerf, t, t, true, true, true),
          ...BoxMakerEngine.traceCombSide(xCur, rowY + dH, xCur, rowY, t, dTabsH, 'male_odd', kerf, t, t, true, true, true)
        );
        addCutPoly(BoxMakerEngine.cleanPolygonPoints(frontRaw));
        addLabel(xCur + dW * 0.5, rowY + dH * 0.62, `DRW ${idx + 1} FRT`);
        xCur += dW + gap;

        // Drawer Back (dW x dH, open flat top)
        addCutPoly(BoxMakerEngine.buildCombPanel('front_back', dW, dH, t, dTabsW, dTabsH, kerf, xCur, rowY, true).points);
        addLabel(xCur + dW * 0.5, rowY + dH * 0.5, `DRW ${idx + 1} BCK`);
        xCur += dW + gap;

        // Drawer Left & Right (dD x dH, open flat top)
        for (let s = 0; s < 2; s++) {
          addCutPoly(BoxMakerEngine.buildCombPanel('left_right', dD, dH, t, dTabsD, dTabsH, kerf, xCur, rowY, true).points);
          addLabel(xCur + dD * 0.5, rowY + dH * 0.5, `DRW ${idx + 1} ${s === 0 ? 'L' : 'R'}`);
          xCur += dD + gap;
        }
        maxRightX = Math.max(maxRightX, xCur);
        cursorY += Math.max(dD, dH) + gap;
      }
    }

    const totalW = maxRightX + t * 2;
    const totalH = cursorY + t;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount,
      cutPathLengthMm: calcCutLen(dxfPaths),
    };
  }

  /**
   * 3. Polygonal (Hexagonal / Octagonal / N-Sided) Gift Box with Comb-Fingered Base & Interlocking Lid
   */
  static generatePolygonalGiftBox(params: Record<string, any>): EngineOutput {
    const N = Math.max(5, Math.min(12, Math.round(Number(params.sides) || 6)));
    const outerR = Math.max(35, Number(params.outerRadius) || 75);
    const H = Math.max(25, Number(params.height) || 65);
    const t = Math.max(1.5, Math.min(8, Number(params.thickness) || 3));
    const rawKerf = Math.max(0, Math.min(0.5, Number(params.kerf ?? 0.15)));
    const joinTol = BoxMakerEngine.resolveJoineryTolerance(rawKerf, t, params);
    const kerf = joinTol.effectiveKerfOffsetMm;
    const lidOverhang = Math.max(0, Math.min(12, Number(params.lidOverhang ?? 4)));
    const lidClearance = Math.max(0.15, Math.min(1.2, Number(params.lidClearance ?? 0.35)));
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const gap = Math.max(10, t * 3);
    const slotW = Math.max(0.8, t - kerf);

    const sideLen = 2 * outerR * Math.sin(Math.PI / N);
    const apothem = outerR * Math.cos(Math.PI / N);
    const cornerInset = Math.max(t * 1.15, t / Math.tan(Math.PI / N) + 0.5);
    const innerEdgeSpan = Math.max(10, sideLen - 2 * cornerInset);
    const tabsSide = BoxMakerEngine.computeAutoCombFingerCount(innerEdgeSpan, t, fingerMode);

    const dxfPaths: VecPath[] = [];
    let svgBody = '';
    let partsCount = 0;

    const addCutPoly = (pts: [number, number][], isPart = true) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${ptsToSvgD(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
      if (isPart) partsCount++;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.0" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    const ngonVerts = (cx: number, cy: number, r: number): [number, number][] => {
      const verts: [number, number][] = [];
      for (let i = 0; i < N; i++) {
        const a = -Math.PI / 2 + (i / N) * Math.PI * 2;
        verts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
      return verts;
    };

    // 1. N-Gon Base Plate with automatic comb finger joints on ALL N edges!
    const baseCx = outerR + t + 4;
    const baseCy = outerR + t + 4;
    const baseVerts = ngonVerts(baseCx, baseCy, outerR);
    const baseRaw: [number, number][] = [];
    for (let i = 0; i < N; i++) {
      const a = baseVerts[i];
      const b = baseVerts[(i + 1) % N];
      baseRaw.push(
        ...BoxMakerEngine.traceCombSide(a[0], a[1], b[0], b[1], t, tabsSide, 'male_odd', kerf, cornerInset, cornerInset, false, false, false)
      );
    }
    addCutPoly(BoxMakerEngine.cleanPolygonPoints(baseRaw));
    addLabel(baseCx, baseCy, `${N}-GON BASE (R${outerR}mm)`);

    // 2. Removable N-Gon Outer Top Lid Cap (outerR + lidOverhang) with N kerf-compensated centering collar slots
    const lidR = outerR + lidOverhang;
    const lidCx = baseCx + outerR + lidR + gap + 6;
    const lidCy = Math.max(baseCy, lidR + t + 4);
    addCutPoly(ngonVerts(lidCx, lidCy, lidR));

    // Inner Locating Ring dimensions (drops snugly inside the N-gon opening)
    const innerApothem = Math.max(14, apothem - t - lidClearance);
    const innerRingOuterR = innerApothem / Math.cos(Math.PI / N);
    const ringBand = Math.max(8, Math.min(18, innerApothem * 0.38));
    const innerRingHoleR = Math.max(6, innerRingOuterR - ringBand / Math.cos(Math.PI / N));
    const ringVerts = ngonVerts(lidCx, lidCy, innerRingOuterR);
    const lockTabLen = Math.max(6, Math.min(18, sideLen * 0.24));

    // Cut N radial/tangential alignment slots in Top Lid Cap (for visual alignment & pin/tab locking)
    for (let i = 0; i < N; i++) {
      const a = ringVerts[i];
      const b = ringVerts[(i + 1) % N];
      const mx = (a[0] + b[0]) * 0.5;
      const my = (a[1] + b[1]) * 0.5;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      const inX = -uy;
      const inY = ux;
      const halfL = Math.max(3, (lockTabLen - kerf) * 0.5);
      const offsetIn = ringBand * 0.5;
      const cx = mx + inX * offsetIn;
      const cy = my + inY * offsetIn;
      const hw = slotW * 0.5;
      addCutPoly(
        [
          [cx - ux * halfL - inX * hw, cy - uy * halfL - inY * hw],
          [cx + ux * halfL - inX * hw, cy + uy * halfL - inY * hw],
          [cx + ux * halfL + inX * hw, cy + uy * halfL + inY * hw],
          [cx - ux * halfL + inX * hw, cy - uy * halfL + inY * hw],
        ],
        false
      );
    }
    addLabel(lidCx, lidCy, `${N}-GON LID CAP`);

    // 3. N-Gon Inner Locating Collar Ring (glues/pins cleanly to underside of Lid Cap to lock inside N-gon opening!)
    const ringCx = lidCx + lidR + innerRingOuterR + gap + 6;
    const ringCy = lidCy;
    addCutPoly(ngonVerts(ringCx, ringCy, innerRingOuterR));
    if (innerRingHoleR > 6) {
      addCutPoly(ngonVerts(ringCx, ringCy, innerRingHoleR), false);
    }
    addLabel(ringCx, ringCy, `INNER LIP RING`);

    // 4. N Interlocking Side Wall Panels (sideLen x H) with exact complementary female_even bottom comb fingers mating the N-gon Base!
    const row2Y = Math.max(baseCy + outerR, lidCy + lidR) + gap + 6;
    const wallWidth = Number(sideLen.toFixed(3));
    const perRow = Math.min(N, Math.max(3, Math.ceil(N / 2)));
    let maxWallRightX = ringCx + innerRingOuterR;
    let maxWallBottomY = row2Y;

    for (let i = 0; i < N; i++) {
      const colIdx = i % perRow;
      const rowIdx = Math.floor(i / perRow);
      const wx = t + colIdx * (wallWidth + gap);
      const wy = row2Y + rowIdx * (H + gap);

      // Flat top rim, clean miter-ready vertical side seams, and exact female_even bottom comb fingers mating the N-gon Base!
      const rawWall: [number, number][] = [
        [wx, wy],
        [wx + wallWidth, wy],
        [wx + wallWidth, wy + H],
        ...BoxMakerEngine.traceCombSide(wx + wallWidth, wy + H, wx, wy + H, t, tabsSide, 'female_even', kerf, cornerInset, cornerInset, true, true, true),
        [wx, wy + H],
      ];
      addCutPoly(BoxMakerEngine.cleanPolygonPoints(rawWall));
      addLabel(wx + wallWidth * 0.5, wy + H * 0.5, `SIDE ${i + 1}/${N}`);
      maxWallRightX = Math.max(maxWallRightX, wx + wallWidth);
      maxWallBottomY = Math.max(maxWallBottomY, wy + H);
    }

    const totalW = maxWallRightX + t * 2 + 6;
    const totalH = maxWallBottomY + t * 2 + 6;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount,
      cutPathLengthMm: calcCutLen(dxfPaths),
    };
  }

  /**
   * 4. Slanted-Front Countertop Display Bin with Interlocking Comb Corners, Scoop Cutout & Slanted Dividers
   */
  static generateSlantedDisplayBin(params: Record<string, any>): EngineOutput {
    const W = Math.max(60, Number(params.width) || 200);
    const D = Math.max(60, Number(params.depth) || 140);
    const backH = Math.max(55, Number(params.backHeight) || 125);
    const frontH = Math.max(22, Math.min(backH - 18, Number(params.frontHeight) || 48));
    const headerH = Math.max(0, Math.min(80, Number(params.headerHeight ?? 28)));
    const compartments = Math.max(1, Math.min(5, Math.round(Number(params.compartments) || 3)));
    const t = Math.max(2, Math.min(8, Number(params.thickness) || 3));
    const rawKerf = Math.max(0, Math.min(0.5, Number(params.kerf ?? 0.15)));
    const joinTol = BoxMakerEngine.resolveJoineryTolerance(rawKerf, t, params);
    const kerf = joinTol.effectiveKerfOffsetMm;
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const addScoop = !String(params.frontScoop || '').toLowerCase().includes('flat') && !String(params.frontScoop || '').includes('مستقيم');
    const gap = Math.max(10, t * 3.2);
    const slotW = Math.max(0.8, t - kerf);

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
    const tabsBackH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, backH - 2 * t), t, fingerMode);
    const tabsFrontH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, frontH - 2 * t), t, fingerMode);

    const dxfPaths: VecPath[] = [];
    let svgBody = '';
    let partsCount = 0;

    const addCutPoly = (pts: [number, number][], isPart = true) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${ptsToSvgD(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
      if (isPart) partsCount++;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.0" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    const innerW = W - 2 * t;
    const divBackTabH = Math.max(12, Math.min(34, (backH - 2 * t) * 0.42));
    const divFrontTabH = Math.max(8, Math.min(20, (frontH - 2 * t) * 0.45));
    const divBaseTabW = Math.max(14, Math.min(36, (D - 2 * t) * 0.32));

    // 1. Base Plate (W x D, full comb fingers on all 4 edges + divider bottom lock slots)
    const baseOx = t;
    const baseOy = t;
    addCutPoly(BoxMakerEngine.buildCombPanel('bottom_top', W, D, t, tabsW, tabsD, kerf, baseOx, baseOy, false).points);
    if (compartments > 1) {
      const sw = Math.max(6, divBaseTabW - kerf);
      for (let c = 1; c < compartments; c++) {
        const cx = baseOx + t + (c * innerW) / compartments;
        addCutPoly(rectPts(cx - slotW * 0.5, baseOy + (D - sw) * 0.5, slotW, sw), false);
      }
    }
    addLabel(baseOx + W * 0.5, baseOy + D * 0.5, `DISPLAY BASE (${W}x${D})`);

    // 2. Back Wall (W x (backH + headerH)) with optional rounded retail Header Sign above backH!
    const backOx = baseOx + W + gap;
    const backOy = t;
    const backBodyY = backOy + headerH;
    const backRaw: [number, number][] = [];
    if (headerH >= 8) {
      const rCorner = Math.min(12, headerH * 0.45, W * 0.08);
      backRaw.push([backOx, backBodyY], [backOx, backOy + rCorner]);
      for (let i = 0; i <= 6; i++) {
        const a = Math.PI + (i / 6) * (Math.PI / 2);
        backRaw.push([backOx + rCorner + rCorner * Math.cos(a), backOy + rCorner + rCorner * Math.sin(a)]);
      }
      for (let i = 0; i <= 6; i++) {
        const a = -Math.PI / 2 + (i / 6) * (Math.PI / 2);
        backRaw.push([backOx + W - rCorner + rCorner * Math.cos(a), backOy + rCorner + rCorner * Math.sin(a)]);
      }
      backRaw.push([backOx + W, backBodyY]);
    } else {
      backRaw.push([backOx, backBodyY], [backOx + W, backBodyY]);
    }
    backRaw.push(
      ...BoxMakerEngine.traceCombSide(backOx + W, backBodyY, backOx + W, backBodyY + backH, t, tabsBackH, 'male_odd', kerf, t, t, true, true, true),
      ...BoxMakerEngine.traceCombSide(backOx + W, backBodyY + backH, backOx, backBodyY + backH, t, tabsW, 'female_even', kerf, t, t, true, true, true),
      ...BoxMakerEngine.traceCombSide(backOx, backBodyY + backH, backOx, backBodyY, t, tabsBackH, 'male_odd', kerf, t, t, true, true, true)
    );
    addCutPoly(BoxMakerEngine.cleanPolygonPoints(backRaw));
    if (compartments > 1) {
      const sh = Math.max(6, divBackTabH - kerf);
      const slotCy = backBodyY + backH * 0.52;
      for (let c = 1; c < compartments; c++) {
        const cx = backOx + t + (c * innerW) / compartments;
        addCutPoly(rectPts(cx - slotW * 0.5, slotCy - sh * 0.5, slotW, sh), false);
      }
    }
    if (headerH >= 8) {
      addLabel(backOx + W * 0.5, backOy + headerH * 0.5, `LOGO / SIGN HEADER`);
    }
    addLabel(backOx + W * 0.5, backBodyY + backH * 0.55, `BACK WALL (${W}x${backH})`);

    // 3. Front Low Lip Wall (W x frontH) with optional ergonomic U-scoop cutout & divider front slots
    const row2Y = Math.max(baseOy + D, backBodyY + backH) + gap;
    const frontOx = t;
    const frontRaw: [number, number][] = [[frontOx, row2Y]];
    if (addScoop && compartments === 1 && frontH >= 32) {
      const scoopW = Math.min(W * 0.42, W - 2 * t - 20);
      const scoopD = Math.min(14, frontH * 0.32);
      const sL = frontOx + (W - scoopW) * 0.5;
      const sR = sL + scoopW;
      frontRaw.push([sL, row2Y], [sL + 6, row2Y + scoopD], [sR - 6, row2Y + scoopD], [sR, row2Y]);
    }
    frontRaw.push(
      [frontOx + W, row2Y],
      ...BoxMakerEngine.traceCombSide(frontOx + W, row2Y, frontOx + W, row2Y + frontH, t, tabsFrontH, 'male_odd', kerf, t, t, true, true, true),
      ...BoxMakerEngine.traceCombSide(frontOx + W, row2Y + frontH, frontOx, row2Y + frontH, t, tabsW, 'female_even', kerf, t, t, true, true, true),
      ...BoxMakerEngine.traceCombSide(frontOx, row2Y + frontH, frontOx, row2Y, t, tabsFrontH, 'male_odd', kerf, t, t, true, true, true)
    );
    addCutPoly(BoxMakerEngine.cleanPolygonPoints(frontRaw));
    if (compartments > 1) {
      const sh = Math.max(4, divFrontTabH - kerf);
      const slotCy = row2Y + frontH * 0.5;
      for (let c = 1; c < compartments; c++) {
        const cx = frontOx + t + (c * innerW) / compartments;
        addCutPoly(rectPts(cx - slotW * 0.5, slotCy - sh * 0.5, slotW, sh), false);
      }
    }
    addLabel(frontOx + W * 0.5, row2Y + frontH * 0.58, `FRONT LIP (${W}x${frontH})`);

    // 4. Left & Right Slanted Side Walls (D x backH) with exact comb fingers on Front (tabsFrontH), Bottom (tabsD), and Back (tabsBackH)
    const buildSlantedSideLocal = (): [number, number][] => {
      const slopeStartU = Math.min(D * 0.25, t + 14);
      const raw: [number, number][] = [
        [t, 0],
        [slopeStartU, 0],
        [D - t, backH - frontH],
        ...BoxMakerEngine.traceCombSide(D, backH - frontH, D, backH, t, tabsFrontH, 'female_even', kerf, t, t, false, false, true),
        ...BoxMakerEngine.traceCombSide(D, backH, 0, backH, t, tabsD, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(0, backH, 0, 0, t, tabsBackH, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };
    const sideLocal = buildSlantedSideLocal();
    const s1Ox = frontOx + W + gap;
    const s2Ox = s1Ox + D + gap;
    addCutPoly(sideLocal.map(([x, y]) => [s1Ox + x, row2Y + y]));
    addLabel(s1Ox + D * 0.44, row2Y + backH * 0.68, `LEFT SLANT (${D}x${backH})`);
    addCutPoly(
      BoxMakerEngine.mirrorPolygonX(
        sideLocal.map(([x, y]) => [s2Ox + x, row2Y + y]),
        s2Ox,
        D
      )
    );
    addLabel(s2Ox + D * 0.56, row2Y + backH * 0.68, `RIGHT SLANT (${D}x${backH})`);

    // 5. Internal Slanted Longitudinal Dividers (compartments - 1) locking into Back, Base, and Front walls!
    let row3Y = row2Y + Math.max(frontH, backH) + gap;
    let maxRightX = Math.max(backOx + W, s2Ox + D);
    if (compartments > 1) {
      const slopeStartU = Math.min(D * 0.25, t + 14);
      const fTabH = divFrontTabH + kerf;
      const bTabH = divBackTabH + kerf;
      const baseTabW = divBaseTabW + kerf;
      const fCy = backH - frontH * 0.5;
      const bCy = backH * 0.52;

      for (let c = 0; c < compartments - 1; c++) {
        const dx = t + c * (D + gap);
        const divPts = BoxMakerEngine.cleanPolygonPoints([
          [dx + t, row3Y],
          [dx + slopeStartU, row3Y],
          [dx + D - t, row3Y + backH - frontH],
          [dx + D - t, row3Y + fCy - fTabH * 0.5],
          [dx + D, row3Y + fCy - fTabH * 0.5],
          [dx + D, row3Y + fCy + fTabH * 0.5],
          [dx + D - t, row3Y + fCy + fTabH * 0.5],
          [dx + D - t, row3Y + backH - t],
          [dx + (D + baseTabW) * 0.5, row3Y + backH - t],
          [dx + (D + baseTabW) * 0.5, row3Y + backH],
          [dx + (D - baseTabW) * 0.5, row3Y + backH],
          [dx + (D - baseTabW) * 0.5, row3Y + backH - t],
          [dx + t, row3Y + backH - t],
          [dx + t, row3Y + bCy + bTabH * 0.5],
          [dx, row3Y + bCy + bTabH * 0.5],
          [dx, row3Y + bCy - bTabH * 0.5],
          [dx + t, row3Y + bCy - bTabH * 0.5],
        ]);
        addCutPoly(divPts);
        addLabel(dx + D * 0.45, row3Y + backH * 0.68, `SLANT DIV ${c + 1}`);
        maxRightX = Math.max(maxRightX, dx + D);
      }
      row3Y += backH + gap;
    }

    const totalW = maxRightX + t * 2;
    const totalH = row3Y + t;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount,
      cutPathLengthMm: calcCutLen(dxfPaths),
    };
  }

  /**
   * 5. Snap-Fit Relay & Microcontroller Enclosure (PCB Standoffs, Cable Glands, Mounting Flanges & Louvers)
   */
  static generateSnapFitRelayEnclosure(params: Record<string, any>): EngineOutput {
    const W = Math.max(65, Number(params.width) || 150);
    const D = Math.max(55, Number(params.depth) || 105);
    const H = Math.max(32, Number(params.height) || 56);
    const t = Math.max(1.5, Math.min(8, Number(params.thickness) || 3));
    const rawKerf = Math.max(0, Math.min(0.6, Number(params.kerf ?? 0.15)));
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const joinOpts = {
      fingerMode,
      fitTolerance: params.fitTolerance,
      jointClearance: params.jointClearance,
      kerfCompensationPercent: params.kerfCompensationPercent,
      fingerDepthAllowance: params.fingerDepthAllowance,
    };
    const built = BoxMakerEngine.buildBoxPanels(W, D, H, t, 14, rawKerf, true, joinOpts);
    const { panels, effectiveKerf, joineryTolerance, gap } = built;

    const glandCount = Math.max(0, Math.min(6, Math.round(Number(params.glandCount ?? 3))));
    const glandDia = Math.max(6, Math.min(20, Number(params.glandDiameter) || 12));
    const ventSlots = Math.max(0, Math.min(12, Math.round(Number(params.ventSlotsCount ?? 5))));
    const pcbX = Math.max(20, Math.min(W - 18, Number(params.pcbHoleSpacingX) || Math.round(W * 0.65)));
    const pcbY = Math.max(20, Math.min(D - 18, Number(params.pcbHoleSpacingY) || Math.round(D * 0.62)));
    const addFlanges =
      !String(params.mountingFlanges || '').toLowerCase().includes('none') &&
      !String(params.mountingFlanges || '').includes('بدون');

    const dxfPaths: VecPath[] = [];
    let svgBody = '';
    const addCut = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${ptsToSvgD(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string, size = 3.8) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="${size.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    const panelByName = new Map(panels.map((p) => [p.label.toUpperCase(), p]));
    let maxRight = 0;
    let maxBottom = 0;

    for (const p of panels) {
      addCut(p.pts);
      maxRight = Math.max(maxRight, p.ox + p.w);
      maxBottom = Math.max(maxBottom, p.oy + p.h);
      const cx = p.ox + p.w * 0.5;
      const cy = p.oy + p.h * 0.5;
      const key = p.label.toUpperCase();

      if (key === 'BOTTOM') {
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            addCut(circlePts(cx + (sx * pcbX) * 0.5, cy + (sy * pcbY) * 0.5, 1.65, 20));
          }
        }
        addLabel(cx, cy, `RELAY BASE (${W}x${D}) | GAP ${joineryTolerance.predictedPhysicalGapMm.toFixed(2)}mm`);
      } else if (key === 'TOP') {
        if (ventSlots > 0) {
          const spanY = Math.max(12, D * 0.54);
          const slotLen = Math.max(18, W * 0.62);
          const stepY = ventSlots > 1 ? spanY / (ventSlots - 1) : 0;
          const slotH = Math.max(2.2, Math.min(3.8, ventSlots > 1 ? stepY * 0.44 : 3.2));
          for (let i = 0; i < ventSlots; i++) {
            const sy = cy - (ventSlots > 1 ? spanY * 0.5 : 0) + i * stepY - slotH * 0.5;
            addCut(rectPts(cx - slotLen * 0.5, sy, slotLen, slotH));
          }
        }
        // Status LED indicator holes along front edge
        for (let l = 0; l < 3; l++) {
          addCut(circlePts(cx - 10 + l * 10, p.oy + Math.max(t + 6, D * 0.14), 1.6, 16));
        }
        addLabel(cx, p.oy + D - Math.max(t + 6, 9), `VENT LID (${ventSlots} LOUVERS)`);
      } else if (key === 'FRONT') {
        if (glandCount > 0) {
          const usableSpan = W - Math.max(22, t * 6);
          const spacing = glandCount > 1 ? usableSpan / (glandCount - 1) : 0;
          const r = Math.min(glandDia * 0.5, (H - t * 4) * 0.36);
          for (let g = 0; g < glandCount; g++) {
            const gx = glandCount > 1 ? p.ox + (W - usableSpan) * 0.5 + g * spacing : cx;
            addCut(circlePts(gx, cy, r, 24));
          }
        }
        addLabel(cx, p.oy + H - Math.max(t + 4, 7), `FRONT GLANDS (${glandCount}x Ø${glandDia})`);
      } else if (key === 'BACK') {
        // USB + DC Barrel Jack cutouts
        const usbW = Math.min(18, W * 0.18);
        const usbH = Math.min(11, H * 0.34);
        addCut(rectPts(p.ox + W * 0.25 - usbW * 0.5, cy - usbH * 0.5, usbW, usbH));
        addCut(circlePts(p.ox + W * 0.72, cy, Math.min(5.8, (H - t * 4) * 0.3), 20));
        addLabel(cx, p.oy + H - Math.max(t + 4, 7), `REAR I/O PANEL`);
      } else {
        // Snap-release / cable tie pass-through slots on sides
        const slotW = Math.min(16, D * 0.22);
        addCut(rectPts(cx - slotW * 0.5, cy - 2.2, slotW, 4.4));
        addLabel(cx, p.oy + H - Math.max(t + 4, 7), key);
      }
    }

    let partsCount = panels.length;
    if (addFlanges) {
      const topP = panelByName.get('TOP');
      const flangeW = Math.max(18, t * 5.5);
      const flangeH = D;
      const flangeBaseY = maxBottom + gap;
      const tabLen = Math.max(10, flangeH * 0.24);
      const slotW = Math.max(0.8, t - effectiveKerf);
      for (let f = 0; f < 2; f++) {
        const fx = gap + f * (flangeW + gap + 6);
        addCut(rectPts(fx, flangeBaseY, flangeW, flangeH));
        // Elongated M4 wall/DIN mounting slots
        const mW = 4.6;
        const mH = 12;
        addCut(rectPts(fx + flangeW * 0.5 - mW * 0.5, flangeBaseY + flangeH * 0.22 - mH * 0.5, mW, mH));
        addCut(rectPts(fx + flangeW * 0.5 - mW * 0.5, flangeBaseY + flangeH * 0.78 - mH * 0.5, mW, mH));
        addLabel(fx + flangeW * 0.5, flangeBaseY + flangeH * 0.5, `EAR ${f + 1}`, 3.0);
        // Matching bonding slot etched near inner edge
        if (topP) {
          addCut(rectPts(fx + flangeW * 0.2, flangeBaseY + (flangeH - tabLen) * 0.5, slotW, tabLen));
        }
        maxRight = Math.max(maxRight, fx + flangeW);
        maxBottom = Math.max(maxBottom, flangeBaseY + flangeH);
        partsCount++;
      }
    }

    const totalW = maxRight + gap;
    const totalH = maxBottom + gap;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount,
      cutPathLengthMm: calcCutLen(dxfPaths),
    };
  }

  /**
   * 6. Dual-Tier Jewelry Vault Box with Lift-Out Compartment Tray & Interlocking Cross Dividers
   */
  static generateTwoPartJewelryVaultBox(params: Record<string, any>): EngineOutput {
    const W = Math.max(90, Number(params.width) || 190);
    const D = Math.max(70, Number(params.depth) || 135);
    const H = Math.max(48, Number(params.height) || 88);
    const t = Math.max(1.5, Math.min(8, Number(params.thickness) || 3));
    const rawKerf = Math.max(0, Math.min(0.6, Number(params.kerf ?? 0.15)));
    const trayClearance = Math.max(0.2, Math.min(2.5, Number(params.trayClearance) || 0.8));
    const trayRatio = Math.max(0.28, Math.min(0.55, Number(params.trayHeightRatio) || 0.38));
    const trayCols = Math.max(1, Math.min(5, Math.round(Number(params.trayCols) || 3)));
    const trayRows = Math.max(1, Math.min(4, Math.round(Number(params.trayRows) || 2)));
    const windowStyle = String(params.lidWindowStyle || 'rounded');
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const joinOpts = {
      fingerMode,
      fitTolerance: params.fitTolerance,
      jointClearance: params.jointClearance,
      kerfCompensationPercent: params.kerfCompensationPercent,
      fingerDepthAllowance: params.fingerDepthAllowance,
    };

    const outer = BoxMakerEngine.buildBoxPanels(W, D, H, t, 14, rawKerf, true, joinOpts);
    const { effectiveKerf, joineryTolerance, gap } = outer;

    const innerW = Math.max(40, W - 2 * t);
    const innerD = Math.max(36, D - 2 * t);
    const innerH = Math.max(30, H - 2 * t);
    const trayW = Math.max(32, innerW - 2 * trayClearance);
    const trayD = Math.max(28, innerD - 2 * trayClearance);
    const trayH = Math.max(18, Math.round(innerH * trayRatio));
    const tray = BoxMakerEngine.buildBoxPanels(trayW, trayD, trayH, t, 12, rawKerf, false, joinOpts);

    const dxfPaths: VecPath[] = [];
    let svgBody = '';
    const addCut = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${ptsToSvgD(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string, size = 3.6) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="${size.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    let maxRight = 0;
    let maxBottom = 0;

    // 1. Outer Vault Box (6 panels)
    for (const p of outer.panels) {
      addCut(p.pts);
      maxRight = Math.max(maxRight, p.ox + p.w);
      maxBottom = Math.max(maxBottom, p.oy + p.h);
      const cx = p.ox + p.w * 0.5;
      const cy = p.oy + p.h * 0.5;
      const key = p.label.toUpperCase();
      if (key === 'TOP') {
        const lowerWin = windowStyle.toLowerCase();
        if (!lowerWin.includes('بدون') && !lowerWin.includes('solid')) {
          const winW = Math.max(28, W * 0.56);
          const winH = Math.max(22, D * 0.48);
          if (lowerWin.includes('oval') || lowerWin.includes('بيضاوي')) {
            const pts: [number, number][] = [];
            for (let i = 0; i < 36; i++) {
              const a = (i / 36) * Math.PI * 2;
              pts.push([cx + Math.cos(a) * winW * 0.5, cy + Math.sin(a) * winH * 0.5]);
            }
            addCut(pts);
          } else {
            addCut(rectPts(cx - winW * 0.5, cy - winH * 0.5, winW, winH));
          }
        }
        addLabel(cx, p.oy + D - Math.max(t + 6, 9), `VAULT LID (${W}x${D})`);
      } else {
        addLabel(cx, cy, `OUTER ${key}`);
      }
    }

    // 2. Lift-Out Inner Tray (5 panels) shifted below outer box
    const trayOffsetY = maxBottom + gap + 6;
    for (const p of tray.panels) {
      const shifted = p.pts.map(([x, y]): [number, number] => [x, y + trayOffsetY]);
      addCut(shifted);
      maxRight = Math.max(maxRight, p.ox + p.w);
      maxBottom = Math.max(maxBottom, p.oy + p.h + trayOffsetY);
      const cx = p.ox + p.w * 0.5;
      const cy = p.oy + p.h * 0.5 + trayOffsetY;
      const key = p.label.toUpperCase();
      if (key === 'LEFT' || key === 'RIGHT') {
        // Finger-lift slot for removing upper tray effortlessly
        const liftW = Math.min(24, trayD * 0.34);
        addCut(rectPts(cx - liftW * 0.5, p.oy + trayOffsetY + Math.max(t + 3, trayH * 0.28), liftW, Math.max(5.5, trayH * 0.24)));
      }
      addLabel(cx, cy, `TRAY ${key}`, 3.1);
    }

    // 3. Tray Support Cleats (2x resting strips glued inside outer walls) + Cross Dividers
    const row3Y = maxBottom + gap + 4;
    let curX = gap;
    let rowMaxH = 0;
    const cleatH = Math.max(8, Math.min(18, innerH * 0.22));
    for (let c = 0; c < 2; c++) {
      addCut(rectPts(curX, row3Y, innerD - 1, cleatH));
      addLabel(curX + (innerD - 1) * 0.5, row3Y + cleatH * 0.5, `CLEAT ${c + 1}`, 2.8);
      curX += innerD + gap;
      rowMaxH = Math.max(rowMaxH, cleatH);
    }

    const divH = Math.max(10, trayH - t - 1);
    const slotW = Math.max(0.8, t - effectiveKerf);
    const divSpanX = Math.max(16, trayW - 2 * t);
    const divSpanY = Math.max(16, trayD - 2 * t);
    let partsCount = outer.panels.length + tray.panels.length + 2;

    const divRowY = row3Y + rowMaxH + gap;
    let divX = gap;
    let divMaxH = 0;
    if (trayRows > 1) {
      for (let r = 0; r < trayRows - 1; r++) {
        if (divX + divSpanX > Math.max(maxRight, 420) && divX > gap) {
          divX = gap;
        }
        const pts: [number, number][] = [
          [divX, divRowY],
        ];
        if (trayCols > 1) {
          for (let c = 1; c < trayCols; c++) {
            const sx = divX + (c * divSpanX) / trayCols;
            pts.push([sx - slotW * 0.5, divRowY], [sx - slotW * 0.5, divRowY + divH * 0.5], [sx + slotW * 0.5, divRowY + divH * 0.5], [sx + slotW * 0.5, divRowY]);
          }
        }
        pts.push([divX + divSpanX, divRowY], [divX + divSpanX, divRowY + divH], [divX, divRowY + divH]);
        addCut(BoxMakerEngine.cleanPolygonPoints(pts));
        addLabel(divX + divSpanX * 0.5, divRowY + divH * 0.72, `DIV-X ${r + 1}`, 2.8);
        divX += divSpanX + gap;
        divMaxH = Math.max(divMaxH, divH);
        partsCount++;
      }
    }
    const div2Y = divRowY + (divMaxH > 0 ? divMaxH + gap : 0);
    let div2X = gap;
    if (trayCols > 1) {
      for (let c = 0; c < trayCols - 1; c++) {
        const pts: [number, number][] = [[div2X, div2Y], [div2X + divSpanY, div2Y], [div2X + divSpanY, div2Y + divH]];
        if (trayRows > 1) {
          for (let r = trayRows - 1; r >= 1; r--) {
            const sx = div2X + (r * divSpanY) / trayRows;
            pts.push([sx + slotW * 0.5, div2Y + divH], [sx + slotW * 0.5, div2Y + divH * 0.5], [sx - slotW * 0.5, div2Y + divH * 0.5], [sx - slotW * 0.5, div2Y + divH]);
          }
        }
        pts.push([div2X, div2Y + divH]);
        addCut(BoxMakerEngine.cleanPolygonPoints(pts));
        addLabel(div2X + divSpanY * 0.5, div2Y + divH * 0.28, `DIV-Y ${c + 1}`, 2.8);
        div2X += divSpanY + gap;
        partsCount++;
      }
    }

    maxRight = Math.max(maxRight, curX, divX, div2X);
    maxBottom = Math.max(maxBottom, trayCols > 1 ? div2Y + divH : divRowY + divMaxH);
    addLabel(gap + 80, maxBottom + gap * 0.5, `FIT GAP ${joineryTolerance.predictedPhysicalGapMm.toFixed(2)}mm | ${joineryTolerance.fitCategory.toUpperCase()}`, 3.2);

    const totalW = maxRight + gap;
    const totalH = maxBottom + gap * 1.4;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount,
      cutPathLengthMm: calcCutLen(dxfPaths),
    };
  }

  /**
   * 7. Angled Desktop Instrument & Control Console (Sloped Top Face, Display Bezel, Dials & Toggle Switches)
   */
  static generateAngledInstrumentConsole(params: Record<string, any>): EngineOutput {
    const W = Math.max(85, Number(params.width) || 185);
    const D = Math.max(75, Number(params.depth) || 135);
    const backH = Math.max(55, Number(params.backHeight) || 95);
    const frontH = Math.max(24, Math.min(backH - 18, Number(params.frontHeight) || 44));
    const t = Math.max(1.5, Math.min(8, Number(params.thickness) || 3));
    const rawKerf = Math.max(0, Math.min(0.6, Number(params.kerf ?? 0.15)));
    const joinTol = BoxMakerEngine.resolveJoineryTolerance(rawKerf, t, params);
    const kerf = joinTol.effectiveKerfOffsetMm;
    const jd = joinTol.jointDepthMm;
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const dialCount = Math.max(0, Math.min(8, Math.round(Number(params.dialCount ?? 3))));
    const switchCount = Math.max(0, Math.min(8, Math.round(Number(params.switchCount ?? 3))));
    const hasDisplay =
      !String(params.displayCutout || '').toLowerCase().includes('none') &&
      !String(params.displayCutout || '').includes('بدون');
    const gap = Math.max(10, t * 3.5);

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(12, W - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(12, D - 2 * t), t, fingerMode);
    const tabsBackH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(12, backH - t), t, fingerMode);
    const tabsFrontH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(12, frontH - t), t, fingerMode);
    const slopeLen = Number(Math.hypot(D, backH - frontH).toFixed(3));
    const slopeCornerInset = Math.max(t * 2, t * (slopeLen / Math.max(1, D)) + t * 0.8);
    const tabsSlope = BoxMakerEngine.computeAutoCombFingerCount(Math.max(16, slopeLen - 2 * slopeCornerInset), t, fingerMode);

    const dxfPaths: VecPath[] = [];
    let svgBody = '';
    const addCut = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${ptsToSvgD(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string, size = 3.8) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="${size.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // Row 1: Bottom Base + Sloped Control Face Panel
    const baseOx = gap;
    const baseOy = gap;
    addCut(BoxMakerEngine.buildCombPanel('bottom_top', W, D, t, tabsW, tabsD, kerf, baseOx, baseOy, false, jd).points);
    addLabel(baseOx + W * 0.5, baseOy + D * 0.5, `CONSOLE BASE (${W}x${D}) | GAP ${joinTol.predictedPhysicalGapMm.toFixed(2)}mm`);

    const faceOx = baseOx + W + gap;
    const faceOy = gap;
    addCut(BoxMakerEngine.buildCombPanel('bottom_top', W, slopeLen, t, tabsW, tabsSlope, kerf, faceOx, faceOy, false, jd).points);
    if (hasDisplay) {
      const dispW = Math.min(W * 0.56, 92);
      const dispH = Math.min(slopeLen * 0.34, 46);
      addCut(rectPts(faceOx + (W - dispW) * 0.5, faceOy + slopeLen * 0.28 - dispH * 0.5, dispW, dispH));
    }
    if (dialCount > 0) {
      const span = Math.max(24, W - 36);
      const step = dialCount > 1 ? span / (dialCount - 1) : 0;
      const yDials = faceOy + slopeLen * (hasDisplay ? 0.62 : 0.40);
      for (let i = 0; i < dialCount; i++) {
        const dx = dialCount > 1 ? faceOx + (W - span) * 0.5 + i * step : faceOx + W * 0.5;
        addCut(circlePts(dx, yDials, 3.6, 20));
      }
    }
    if (switchCount > 0) {
      const span = Math.max(24, W - 44);
      const step = switchCount > 1 ? span / (switchCount - 1) : 0;
      const ySw = faceOy + slopeLen * 0.81;
      for (let i = 0; i < switchCount; i++) {
        const sx = switchCount > 1 ? faceOx + (W - span) * 0.5 + i * step : faceOx + W * 0.5;
        addCut(circlePts(sx, ySw, 3.2, 18));
      }
    }
    addLabel(faceOx + W * 0.5, faceOy + slopeLen - Math.max(t + 6, 9), `CONTROL FACE (${W}x${slopeLen.toFixed(0)})`);

    // Row 2: Rear Wall + Front Wall
    const row2Y = Math.max(baseOy + D, faceOy + slopeLen) + gap;
    const backOx = gap;
    addCut(BoxMakerEngine.buildCombPanel('front_back', W, backH, t, tabsW, tabsBackH, kerf, backOx, row2Y, true, jd).points);
    // Power & data rear cutouts
    addCut(rectPts(backOx + W * 0.24 - 11, row2Y + backH * 0.52 - 7, 22, 14));
    addCut(circlePts(backOx + W * 0.72, row2Y + backH * 0.52, 6, 20));
    addLabel(backOx + W * 0.5, row2Y + backH * 0.26, `REAR WALL (${W}x${backH})`);

    const frontOx = backOx + W + gap;
    addCut(BoxMakerEngine.buildCombPanel('front_back', W, frontH, t, tabsW, tabsFrontH, kerf, frontOx, row2Y, true, jd).points);
    addLabel(frontOx + W * 0.5, row2Y + frontH * 0.5, `FRONT WALL (${W}x${frontH})`);

    // Row 3: Left & Right Trapezoidal Side Walls with mitered sloped top edge
    const row3Y = row2Y + Math.max(backH, frontH) + gap;
    const buildTrapezoidSideLocal = (): [number, number][] => {
      const topSlopePts = BoxMakerEngine.traceCombSide(
        0,
        0,
        D,
        backH - frontH,
        t,
        tabsSlope,
        'female_even',
        kerf,
        slopeCornerInset,
        slopeCornerInset,
        true,
        true,
        false
      );
      const raw: [number, number][] = [
        ...topSlopePts,
        ...BoxMakerEngine.traceCombSide(D, backH - frontH, D, backH, t, tabsFrontH, 'female_even', kerf, t, t, false, false, true),
        ...BoxMakerEngine.traceCombSide(D, backH, 0, backH, t, tabsD, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(0, backH, 0, 0, t, tabsBackH, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };
    const sideLocal = buildTrapezoidSideLocal();
    const s1Ox = gap;
    addCut(sideLocal.map(([x, y]) => [s1Ox + x, row3Y + y]));
    addLabel(s1Ox + D * 0.5, row3Y + backH * 0.68, `LEFT SIDE`);

    const s2Ox = s1Ox + D + gap;
    addCut(BoxMakerEngine.mirrorPolygonX(sideLocal.map(([x, y]) => [s2Ox + x, row3Y + y]), s2Ox, D));
    addLabel(s2Ox + D * 0.5, row3Y + backH * 0.68, `RIGHT SIDE`);

    const totalW = Math.max(faceOx + W, frontOx + W, s2Ox + D) + gap;
    const totalH = row3Y + backH + gap;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 6,
      cutPathLengthMm: calcCutLen(dxfPaths),
    };
  }

  /**
   * 8. Cable Management & Charging Dock Box (Side Pass-Through Slots, Slotted Lid & Phone-Stand Ridge)
   */
  static generateCableOrganizerDockBox(params: Record<string, any>): EngineOutput {
    const W = Math.max(120, Number(params.width) || 260);
    const D = Math.max(75, Number(params.depth) || 125);
    const H = Math.max(60, Number(params.height) || 105);
    const t = Math.max(1.5, Math.min(8, Number(params.thickness) || 3));
    const rawKerf = Math.max(0, Math.min(0.6, Number(params.kerf ?? 0.15)));
    const slotCount = Math.max(2, Math.min(8, Math.round(Number(params.cableSlotCount ?? 4))));
    const slotWidth = Math.max(6, Math.min(20, Number(params.cableSlotWidth) || 11));
    const lidClearance = Math.max(0.15, Math.min(2.0, Number(params.lidClearance) || 0.45));
    const addStand =
      !String(params.phoneStand || '').toLowerCase().includes('none') &&
      !String(params.phoneStand || '').includes('بدون');
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const joinOpts = {
      fingerMode,
      fitTolerance: params.fitTolerance,
      jointClearance: params.jointClearance,
      kerfCompensationPercent: params.kerfCompensationPercent,
      fingerDepthAllowance: params.fingerDepthAllowance,
    };

    const built = BoxMakerEngine.buildBoxPanels(W, D, H, t, 16, rawKerf, false, joinOpts);
    const { panels, effectiveKerf, joineryTolerance, gap } = built;

    const dxfPaths: VecPath[] = [];
    let svgBody = '';
    const addCut = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${ptsToSvgD(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string, size = 3.8) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="${size.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    let maxRight = 0;
    let maxBottom = 0;

    for (const p of panels) {
      addCut(p.pts);
      maxRight = Math.max(maxRight, p.ox + p.w);
      maxBottom = Math.max(maxBottom, p.oy + p.h);
      const cx = p.ox + p.w * 0.5;
      const cy = p.oy + p.h * 0.5;
      const key = p.label.toUpperCase();

      if (key === 'BOTTOM') {
        // Heat-dissipation vent slots in base for power strips/adapters
        const ventLen = Math.min(80, W * 0.36);
        for (let r = -1; r <= 1; r++) {
          addCut(rectPts(cx - ventLen * 0.5, cy + r * 14 - 2.2, ventLen, 4.4));
        }
        addLabel(cx, p.oy + D - Math.max(t + 6, 9), `DOCK BASE (${W}x${D}) | GAP ${joineryTolerance.predictedPhysicalGapMm.toFixed(2)}mm`);
      } else if (key === 'LEFT' || key === 'RIGHT') {
        // Side cable pass-through cutouts
        const uW = Math.min(slotWidth * 2.2, D * 0.32);
        const uH = Math.min(H * 0.42, 34);
        addCut(rectPts(cx - uW * 0.5, p.oy + Math.max(t + 6, H * 0.22), uW, uH));
        addLabel(cx, p.oy + H - Math.max(t + 4, 8), `SIDE ENTRY`);
      } else if (key === 'FRONT') {
        // Front power-cord exit slot
        const cW = Math.min(28, W * 0.14);
        addCut(rectPts(cx - cW * 0.5, p.oy + H - Math.max(t + 16, 22), cW, 12));
        addLabel(cx, p.oy + H * 0.35, `FRONT WALL`);
      } else {
        addLabel(cx, cy, `BACK WALL`);
      }
    }

    // Drop-in Slotted Top Lid (with charging cord exit slots + optional phone-stand ridge)
    const lidW = Math.max(60, W - 2 * t - 2 * lidClearance);
    const lidD = Math.max(40, D - 2 * t - 2 * lidClearance);
    const lidOx = gap;
    const lidOy = maxBottom + gap;
    addCut(rectPts(lidOx, lidOy, lidW, lidD));
    const slotSpan = Math.max(24, lidW - 36);
    const stepX = slotCount > 1 ? slotSpan / (slotCount - 1) : 0;
    const lidSlotH = Math.min(24, lidD * 0.24);
    for (let i = 0; i < slotCount; i++) {
      const sx = slotCount > 1 ? lidOx + (lidW - slotSpan) * 0.5 + i * stepX : lidOx + lidW * 0.5;
      addCut(rectPts(sx - slotWidth * 0.5, lidOy + lidD * 0.30 - lidSlotH * 0.5, slotWidth, lidSlotH));
    }
    const standSlotW = Math.max(0.8, t - effectiveKerf);
    let partsCount = panels.length + 1;
    if (addStand) {
      // Interlocking slot near rear of lid to hold phone-stand backrest bar
      const ridgeLen = Math.min(130, lidW * 0.62);
      addCut(rectPts(lidOx + (lidW - ridgeLen) * 0.5, lidOy + lidD * 0.72 - standSlotW * 0.5, ridgeLen, standSlotW));
      const barOx = lidOx + lidW + gap;
      const barH = Math.max(28, Math.min(54, H * 0.45));
      addCut(rectPts(barOx, lidOy, ridgeLen, barH));
      addLabel(barOx + ridgeLen * 0.5, lidOy + barH * 0.5, `PHONE STAND BAR`, 3.0);
      maxRight = Math.max(maxRight, barOx + ridgeLen);
      partsCount++;
    }
    addLabel(lidOx + lidW * 0.5, lidOy + lidD * 0.86, `DROP-IN LID (${lidW.toFixed(0)}x${lidD.toFixed(0)})`);
    maxRight = Math.max(maxRight, lidOx + lidW);
    maxBottom = Math.max(maxBottom, lidOy + lidD);

    const totalW = maxRight + gap;
    const totalH = maxBottom + gap;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount,
      cutPathLengthMm: calcCutLen(dxfPaths),
    };
  }
}

export interface FingerJointHandleSlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ResolvedHandlePanelSpec {
  enabled: boolean;
  style: 'none' | 'finger_jointed' | 'pill' | 'slot';
  cutoutX: number;
  cutoutY: number;
  cutoutW: number;
  cutoutH: number;
  cornerRadius: number;
  bezelFlange: number;
  pocketInnerW: number;
  pocketInnerH: number;
  pocketOuterW: number;
  pocketOuterH: number;
  pocketDepth: number;
  pocketTotalDepth: number;
  tabsW: number;
  tabsH: number;
  tabsDepth: number;
  mortiseSlots: FingerJointHandleSlotRect[];
}

export interface BuiltHandlePocketPart {
  code: 'H-BACK' | 'H-TOP' | 'H-BOT' | 'H-L' | 'H-R';
  w: number;
  h: number;
  pts: [number, number][];
}

export function resolveHandleTargetWalls(placementRaw?: string): Array<'LEFT' | 'RIGHT' | 'FRONT' | 'BACK'> {
  const s = String(placementRaw || '').toLowerCase();
  if (s.includes('all') || s.includes('الأربع') || s.includes('4')) {
    return ['LEFT', 'RIGHT', 'FRONT', 'BACK'];
  }
  if (s.includes('front') || s.includes('الأمام')) {
    return ['FRONT', 'BACK'];
  }
  return ['LEFT', 'RIGHT'];
}

export function resolveFingerJointHandleSpec(
  panelW: number,
  panelH: number,
  t: number,
  effectiveKerf: number,
  options: Record<string, any>
): ResolvedHandlePanelSpec {
  const handleRaw = String(options.sideHandles || '').toLowerCase();
  const empty: ResolvedHandlePanelSpec = {
    enabled: false,
    style: 'none',
    cutoutX: 0,
    cutoutY: 0,
    cutoutW: 0,
    cutoutH: 0,
    cornerRadius: 0,
    bezelFlange: 0,
    pocketInnerW: 0,
    pocketInnerH: 0,
    pocketOuterW: 0,
    pocketOuterH: 0,
    pocketDepth: 0,
    pocketTotalDepth: 0,
    tabsW: 3,
    tabsH: 3,
    tabsDepth: 3,
    mortiseSlots: [],
  };
  if (!handleRaw || handleRaw.includes('none') || handleRaw.includes('بدون')) {
    return empty;
  }

  const style: ResolvedHandlePanelSpec['style'] =
    handleRaw.includes('finger') || handleRaw.includes('أصابع') || handleRaw.includes('تعشيق')
      ? 'finger_jointed'
      : handleRaw.includes('pill') || handleRaw.includes('بيضاو')
      ? 'pill'
      : 'slot';

  const isFinger = style === 'finger_jointed';
  const bezelFlange = isFinger ? Math.max(2.5, Number((t * 0.9).toFixed(2))) : 0;
  const wallSafePad = isFinger ? t + bezelFlange + t + 4 : t + 5;
  const maxSafeW = panelW - 2 * wallSafePad;
  const maxSafeH = panelH - 2 * wallSafePad;
  if (maxSafeW < 20 || maxSafeH < 10) return empty;

  const reqW = Number(options.handleWidth ?? 64);
  const reqH = Number(options.handleHeight ?? 22);
  const reqR = Number(options.handleCornerRadius ?? 6);
  const reqTopOffset = Number(options.handleTopOffset ?? 16);
  const reqPocketDepth = Number(options.handlePocketDepth ?? 18);
  const reqFingerCount = Math.round(Number(options.handleFingerCount ?? 3));

  const cutoutW = Number(Math.max(20, Math.min(maxSafeW, Number.isFinite(reqW) ? reqW : 64)).toFixed(3));
  const cutoutH = Number(Math.max(10, Math.min(maxSafeH, Number.isFinite(reqH) ? reqH : 22)).toFixed(3));
  const cornerRadius =
    style === 'pill'
      ? Number((cutoutH * 0.49).toFixed(3))
      : Number(
          Math.max(0, Math.min(Number.isFinite(reqR) ? reqR : 6, cutoutW * 0.45, cutoutH * 0.48)).toFixed(3)
        );

  const minTopY = wallSafePad;
  const maxTopY = Math.max(minTopY, panelH - wallSafePad - cutoutH);
  const cutoutY = Number(
    Math.max(minTopY, Math.min(maxTopY, Number.isFinite(reqTopOffset) ? reqTopOffset : 16)).toFixed(3)
  );
  const cutoutX = Number(((panelW - cutoutW) * 0.5).toFixed(3));

  const pocketInnerW = Number((cutoutW + 2 * bezelFlange).toFixed(3));
  const pocketInnerH = Number((cutoutH + 2 * bezelFlange).toFixed(3));
  const pocketOuterW = Number((pocketInnerW + 2 * t).toFixed(3));
  const pocketOuterH = Number((pocketInnerH + 2 * t).toFixed(3));
  const pocketDepth = Number(
    Math.max(8, Math.min(45, Number.isFinite(reqPocketDepth) ? reqPocketDepth : 18)).toFixed(3)
  );
  const pocketTotalDepth = Number((pocketDepth + t).toFixed(3));

  const maxSafeTabsW = Math.max(3, Math.floor(pocketInnerW / Math.max(4.5, t * 1.45)));
  const clampedReqTabsW = Math.max(3, Math.min(9, reqFingerCount % 2 === 0 ? reqFingerCount + 1 : reqFingerCount));
  let tabsW = Math.min(clampedReqTabsW, maxSafeTabsW);
  if (tabsW % 2 === 0) tabsW = Math.max(3, tabsW - 1);

  const maxSafeTabsH = Math.max(3, Math.floor(pocketInnerH / Math.max(4.2, t * 1.35)));
  let tabsH = Math.min(5, Math.max(3, maxSafeTabsH >= 5 && pocketInnerH >= 32 ? 5 : 3));
  if (tabsH % 2 === 0) tabsH = Math.max(3, tabsH - 1);

  const tabsDepth = BoxMakerEngine.computeAutoCombFingerCount(Math.max(8, pocketDepth - t), t, 'auto');

  const mortiseSlots: FingerJointHandleSlotRect[] = [];
  if (isFinger) {
    const cx = panelW * 0.5;
    const cy = cutoutY + cutoutH * 0.5;
    const stepW = pocketInnerW / tabsW;
    const stepH = pocketInnerH / tabsH;
    const maxSafeHk = Math.min(stepW * 0.24, stepH * 0.24, t * 0.42);
    const hk = Math.max(-maxSafeHk, Math.min(maxSafeHk, effectiveKerf * 0.5));
    const slotThick = Number(Math.max(0.8, t - 2 * hk).toFixed(3));

    const innerLeft = cx - pocketInnerW * 0.5;
    const innerTop = cy - pocketInnerH * 0.5;

    // Top & Bottom horizontal mortise slots matching H-TOP / H-BOT male_odd tabs
    const topSlotY = innerTop - t + (t - slotThick) * 0.5;
    const botSlotY = innerTop + pocketInnerH + (t - slotThick) * 0.5;
    for (let i = 1; i < tabsW; i += 2) {
      const slotLen = Math.max(1.5, stepW - 2 * hk);
      const sx = innerLeft + (i + 0.5) * stepW - slotLen * 0.5;
      mortiseSlots.push({ x: sx, y: topSlotY, w: slotLen, h: slotThick });
      mortiseSlots.push({ x: sx, y: botSlotY, w: slotLen, h: slotThick });
    }

    // Left & Right vertical mortise slots matching H-L / H-R male_odd tabs
    const leftSlotX = innerLeft - t + (t - slotThick) * 0.5;
    const rightSlotX = innerLeft + pocketInnerW + (t - slotThick) * 0.5;
    for (let j = 1; j < tabsH; j += 2) {
      const slotLen = Math.max(1.5, stepH - 2 * hk);
      const sy = innerTop + (j + 0.5) * stepH - slotLen * 0.5;
      mortiseSlots.push({ x: leftSlotX, y: sy, w: slotThick, h: slotLen });
      mortiseSlots.push({ x: rightSlotX, y: sy, w: slotThick, h: slotLen });
    }
  }

  return {
    enabled: true,
    style,
    cutoutX,
    cutoutY,
    cutoutW,
    cutoutH,
    cornerRadius,
    bezelFlange,
    pocketInnerW,
    pocketInnerH,
    pocketOuterW,
    pocketOuterH,
    pocketDepth,
    pocketTotalDepth,
    tabsW,
    tabsH,
    tabsDepth,
    mortiseSlots,
  };
}

/**
 * Generates the 5 local-origin interlocking laser-cut panels (H-BACK, H-TOP, H-BOT, H-L, H-R)
 * that assemble into a recessed finger-jointed handle pocket plugged into a box wall's mortise slots.
 */
export function buildFingerJointHandlePocketParts(
  spec: ResolvedHandlePanelSpec,
  t: number,
  effectiveKerf: number
): BuiltHandlePocketPart[] {
  if (!spec.enabled || spec.style !== 'finger_jointed') return [];
  const { pocketOuterW: pw, pocketOuterH: ph, pocketTotalDepth: pd, tabsW, tabsH, tabsDepth } = spec;

  // 1. Interior Backing Plate (H-BACK): male_odd on all 4 edges (locks into H-TOP, H-BOT, H-L, H-R rear edges)
  const backPts = BoxMakerEngine.buildCombPanel(
    'bottom_top',
    pw,
    ph,
    t,
    tabsW,
    tabsH,
    effectiveKerf,
    0,
    0,
    false
  ).points;

  // 2. Horizontal Liner Strip (H-TOP & H-BOT): front edge (y=0) has male_odd wall-plug fingers,
  // left/right edges have male_odd corner fingers, rear edge (y=pd) has female_even mating H-BACK.
  const horizRaw: [number, number][] = [
    ...BoxMakerEngine.traceCombSide(0, 0, pw, 0, t, tabsW, 'male_odd', effectiveKerf, t, t, false, false, false),
    ...BoxMakerEngine.traceCombSide(pw, 0, pw, pd, t, tabsDepth, 'male_odd', effectiveKerf, t, t, false, false, false),
    ...BoxMakerEngine.traceCombSide(pw, pd, 0, pd, t, tabsW, 'female_even', effectiveKerf, t, t, false, false, false),
    ...BoxMakerEngine.traceCombSide(0, pd, 0, 0, t, tabsDepth, 'male_odd', effectiveKerf, t, t, false, false, false),
  ];
  const horizPts = BoxMakerEngine.cleanPolygonPoints(horizRaw);

  // 3. Vertical Liner Strip (H-L & H-R): front edge (y=0) has male_odd wall-plug fingers,
  // left/right edges have female_even mating H-TOP/H-BOT, rear edge (y=pd) has female_even mating H-BACK.
  const vertRaw: [number, number][] = [
    ...BoxMakerEngine.traceCombSide(0, 0, ph, 0, t, tabsH, 'male_odd', effectiveKerf, t, t, false, false, false),
    ...BoxMakerEngine.traceCombSide(ph, 0, ph, pd, t, tabsDepth, 'female_even', effectiveKerf, t, t, false, false, true),
    ...BoxMakerEngine.traceCombSide(ph, pd, 0, pd, t, tabsH, 'female_even', effectiveKerf, t, t, false, false, false),
    ...BoxMakerEngine.traceCombSide(0, pd, 0, 0, t, tabsDepth, 'female_even', effectiveKerf, t, t, false, false, true),
  ];
  const vertPts = BoxMakerEngine.cleanPolygonPoints(vertRaw);

  return [
    { code: 'H-BACK', w: pw, h: ph, pts: backPts },
    { code: 'H-TOP', w: pw, h: pd, pts: horizPts },
    { code: 'H-BOT', w: pw, h: pd, pts: horizPts.map(([x, y]) => [x, y]) },
    { code: 'H-L', w: ph, h: pd, pts: vertPts },
    { code: 'H-R', w: ph, h: pd, pts: vertPts.map(([x, y]) => [x, y]) },
  ];
}

/**
 * Helper for adding rich parametric Box Details (display windows, parametric finger-jointed cutout handles,
 * ventilation louvers, cable grommets, decorative SCORE frames, and interlocking internal dividers)
 * onto any standard FingerJointBox panels.
 */
export function buildFingerJointBoxDetails(
  panels: Array<{ label: string; w: number; h: number; ox: number; oy: number }>,
  outerW: number,
  outerD: number,
  outerH: number,
  t: number,
  kerf: number,
  gap: number,
  isClosed: boolean,
  options: Record<string, any>
): {
  svgDetails: string;
  dxfDetails: VecPath[];
  extraPartsCount: number;
  extraHeightMm: number;
  extraWidthMm: number;
  extraCutLengthMm: number;
} {
  const dxfDetails: VecPath[] = [];
  let svgDetails = '';
  let extraPartsCount = 0;
  let extraHeightMm = 0;
  let extraWidthMm = 0;

  const addCut = (pts: [number, number][]) => {
    dxfDetails.push({ layer: 'CUT', points: pts, closed: true });
    svgDetails += `<path class="cut" d="${ptsToSvgD(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
  };
  const addScore = (pts: [number, number][], closed = true) => {
    dxfDetails.push({ layer: 'SCORE', points: pts, closed });
    svgDetails += `<path class="score" d="${ptsToSvgD(pts, closed)}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="SCORE" />\n`;
  };

  const roundedRectPts = (x: number, y: number, w: number, h: number, rIn: number): [number, number][] => {
    const r = Math.max(0, Math.min(rIn, w * 0.45, h * 0.45));
    if (r < 0.35) return rectPts(x, y, w, h);
    const pts: [number, number][] = [];
    const corners: Array<[number, number, number, number]> = [
      [x + w - r, y + r, -Math.PI / 2, 0],
      [x + w - r, y + h - r, 0, Math.PI / 2],
      [x + r, y + h - r, Math.PI / 2, Math.PI],
      [x + r, y + r, Math.PI, Math.PI * 1.5],
    ];
    for (const [cx, cy, a0, a1] of corners) {
      for (let i = 0; i <= 6; i++) {
        const a = a0 + (i / 6) * (a1 - a0);
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
    }
    return BoxMakerEngine.cleanPolygonPoints(pts);
  };

  const byLabel = new Map(panels.map((p) => [p.label, p]));
  const frontP = byLabel.get('FRONT');
  const backP = byLabel.get('BACK');
  const topP = byLabel.get('TOP');
  const bottomP = byLabel.get('BOTTOM');
  const leftP = byLabel.get('LEFT');
  const rightP = byLabel.get('RIGHT');

  // 1. Front / Top Display Window Cutout
  const winRaw = String(options.frontWindowStyle || '').toLowerCase();
  const winMargin = Math.max(t + 6, Math.min(45, Number(options.windowMargin) || 16));
  const targetWinPanel = (winRaw.includes('top') || winRaw.includes('علو')) && topP ? topP : frontP;
  if (targetWinPanel && winRaw && !winRaw.includes('none') && !winRaw.includes('بدون')) {
    const ww = targetWinPanel.w - 2 * winMargin;
    const wh = targetWinPanel.h - 2 * winMargin;
    if (ww >= 14 && wh >= 14) {
      const wx = targetWinPanel.ox + winMargin;
      const wy = targetWinPanel.oy + winMargin;
      const wcx = targetWinPanel.ox + targetWinPanel.w * 0.5;
      const wcy = targetWinPanel.oy + targetWinPanel.h * 0.5;
      if (winRaw.includes('circle') || winRaw.includes('دائر') || winRaw.includes('porthole')) {
        const r = Math.min(ww, wh) * 0.5;
        addCut(circlePts(wcx, wcy, r, 36));
      } else if (winRaw.includes('arch') || winRaw.includes('مقوس')) {
        const archR = Math.min(ww * 0.5, wh * 0.55);
        const pts: [number, number][] = [];
        for (let i = 0; i <= 14; i++) {
          const a = Math.PI + (i / 14) * Math.PI;
          pts.push([wcx + archR * Math.cos(a), wy + archR + archR * Math.sin(a)]);
        }
        pts.push([wcx + archR, wy + wh], [wcx - archR, wy + wh]);
        addCut(BoxMakerEngine.cleanPolygonPoints(pts));
      } else {
        addCut(roundedRectPts(wx, wy, ww, wh, Math.min(8, Math.min(ww, wh) * 0.2)));
      }
    }
  }

  // Track next clean Y row below the standard box panels so extra parts never collide
  let nextExtraRowY = Math.max(...panels.map((p) => p.oy + p.h)) + gap;

  // 2. Parametric Cutout Handles & Finger-Jointed Recessed Handle Pockets
  const targetWallRoles = resolveHandleTargetWalls(options.handlePlacement);
  const handlePocketJobs: Array<{
    wallLabel: string;
    spec: ResolvedHandlePanelSpec;
    parts: BuiltHandlePocketPart[];
  }> = [];

  for (const role of targetWallRoles) {
    const sp = byLabel.get(role);
    if (!sp) continue;
    const spec = resolveFingerJointHandleSpec(sp.w, sp.h, t, kerf, options);
    if (!spec.enabled) continue;

    // Main ergonomic cutout opening on the wall panel
    addCut(
      roundedRectPts(
        sp.ox + spec.cutoutX,
        sp.oy + spec.cutoutY,
        spec.cutoutW,
        spec.cutoutH,
        spec.cornerRadius
      )
    );

    // For Finger-Jointed Cutout Handles: cut perimeter mortise slots + schedule matching 5-part recessed pocket
    if (spec.style === 'finger_jointed') {
      for (const slot of spec.mortiseSlots) {
        addCut(rectPts(sp.ox + slot.x, sp.oy + slot.y, slot.w, slot.h));
      }
      const pocketParts = buildFingerJointHandlePocketParts(spec, t, kerf);
      if (pocketParts.length > 0) {
        handlePocketJobs.push({ wallLabel: role, spec, parts: pocketParts });
      }
    }
  }

  // Layout Finger-Jointed Handle Pocket parts in neat labeled rows below box panels
  if (handlePocketJobs.length > 0) {
    const partGap = Math.max(6, gap * 0.65);
    for (const job of handlePocketJobs) {
      let cursorX = gap;
      let rowMaxH = 0;
      for (const part of job.parts) {
        const shiftedPts: [number, number][] = part.pts.map(([px, py]) => [
          cursorX + px,
          nextExtraRowY + py,
        ]);
        addCut(shiftedPts);
        const fontSize = Math.max(3.2, Math.min(5.5, Math.min(part.w, part.h) * 0.22));
        svgDetails += `<text class="score" x="${(cursorX + part.w * 0.5).toFixed(1)}" y="${(nextExtraRowY + part.h * 0.5).toFixed(1)}" fill="#3b82f6" font-size="${fontSize.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${job.wallLabel[0]}·${part.code}</text>\n`;
        cursorX += part.w + partGap;
        rowMaxH = Math.max(rowMaxH, part.h);
        extraPartsCount++;
      }
      extraWidthMm = Math.max(extraWidthMm, cursorX + gap);
      nextExtraRowY += rowMaxH + partGap;
      extraHeightMm += rowMaxH + partGap;
    }
  }

  // 3. Ventilation Louvers & Cable Grommets
  const ventRaw = String(options.ventilationPattern || '').toLowerCase();
  if (ventRaw && !ventRaw.includes('none') && !ventRaw.includes('بدون')) {
    if (ventRaw.includes('louver') || ventRaw.includes('جانبي')) {
      for (const sp of [leftP, rightP]) {
        if (!sp) continue;
        const slotCount = Math.max(3, Math.min(7, Math.floor((sp.h - 2 * t - 16) / 7)));
        const slotL = Math.max(12, (sp.w - 2 * t) * 0.52);
        const slotH = 2.6;
        const spanY = (slotCount - 1) * 6.2;
        const startY = sp.oy + sp.h * 0.58 - spanY * 0.5;
        for (let i = 0; i < slotCount; i++) {
          addCut(roundedRectPts(sp.ox + (sp.w - slotL) * 0.5, startY + i * 6.2 - slotH * 0.5, slotL, slotH, 1.2));
        }
      }
    } else if (ventRaw.includes('radial') || ventRaw.includes('شبكة')) {
      if (backP) {
        const cx = backP.ox + backP.w * 0.5;
        const cy = backP.oy + backP.h * 0.5;
        const maxR = Math.min(backP.w, backP.h) * 0.28;
        if (maxR >= 10) {
          addCut(circlePts(cx, cy, 3.2, 20));
          const rings = maxR >= 22 ? [maxR * 0.5, maxR] : [maxR * 0.72];
          rings.forEach((rr, ri) => {
            const count = ri === 0 ? 6 : 12;
            for (let k = 0; k < count; k++) {
              const a = (k / count) * Math.PI * 2;
              addCut(circlePts(cx + rr * Math.cos(a), cy + rr * Math.sin(a), 2.5, 18));
            }
          });
        }
      }
    } else if (ventRaw.includes('cable') || ventRaw.includes('كابل')) {
      if (backP) {
        const r = Math.min(9, Math.max(5, Math.min(backP.w, backP.h) * 0.12));
        addCut(circlePts(backP.ox + backP.w * 0.5, backP.oy + backP.h - t - r - 5, r, 28));
      }
    }
  }

  // 4. Decorative SCORE Border Frame / Corner Filigree on TOP and FRONT
  const decoRaw = String(options.engraveDecoration || '').toLowerCase();
  if (decoRaw && !decoRaw.includes('none') && !decoRaw.includes('بدون')) {
    const decoTargets = [topP, frontP].filter(Boolean) as Array<{ label: string; w: number; h: number; ox: number; oy: number }>;
    for (const dp of decoTargets) {
      const m1 = t + 4;
      const m2 = t + 7.5;
      if (dp.w > m2 * 2 + 16 && dp.h > m2 * 2 + 16) {
        if (decoRaw.includes('corner') || decoRaw.includes('زوايا')) {
          const leg = Math.min(18, Math.min(dp.w, dp.h) * 0.2);
          const x0 = dp.ox + m1;
          const y0 = dp.oy + m1;
          const x1 = dp.ox + dp.w - m1;
          const y1 = dp.oy + dp.h - m1;
          addScore([[x0, y0 + leg], [x0, y0], [x0 + leg, y0]], false);
          addScore([[x1 - leg, y0], [x1, y0], [x1, y0 + leg]], false);
          addScore([[x1, y1 - leg], [x1, y1], [x1 - leg, y1]], false);
          addScore([[x0 + leg, y1], [x0, y1], [x0, y1 - leg]], false);
        } else {
          addScore(roundedRectPts(dp.ox + m1, dp.oy + m1, dp.w - m1 * 2, dp.h - m1 * 2, 3), true);
          addScore(roundedRectPts(dp.ox + m2, dp.oy + m2, dp.w - m2 * 2, dp.h - m2 * 2, 2), true);
        }
      }
    }
  }

  // 5. Automatic Inner Partition Grid & Slot Dividers with Interlocking Finger Joints (Cols × Rows)
  const partitionPlan = buildPartitionGridPlan(outerW, outerD, outerH, t, kerf, isClosed, options);
  if (partitionPlan.config.enabled && partitionPlan.blades.length > 0) {
    const panelLookup: Record<'FRONT' | 'BACK' | 'LEFT' | 'RIGHT' | 'BOTTOM', { ox: number; oy: number } | undefined> = {
      FRONT: frontP,
      BACK: backP,
      LEFT: leftP,
      RIGHT: rightP,
      BOTTOM: bottomP,
    };

    // Punch precision kerf-compensated wall & base mortise slots directly into the box panels
    for (const m of partitionPlan.wallMortises) {
      const targetPanel = panelLookup[m.wall];
      if (!targetPanel) continue;
      addCut(rectPts(targetPanel.ox + m.x, targetPanel.oy + m.y, m.w, m.h));
    }

    // Nest Depth-Spanning (DIV-X) and Width-Spanning (DIV-Y) blades into clean horizontal rows below box panels
    const xBlades = partitionPlan.blades.filter((b) => b.axis === 'x_divider');
    const yBlades = partitionPlan.blades.filter((b) => b.axis === 'y_divider');
    let curRowY = nextExtraRowY;

    const layoutBladeRow = (rowBlades: typeof partitionPlan.blades) => {
      if (rowBlades.length === 0) return;
      let curX = gap;
      let rowMaxH = 0;
      for (const blade of rowBlades) {
        const shiftedPts = blade.pts.map(([px, py]): [number, number] => [curX + px, curRowY + py]);
        addCut(shiftedPts);
        svgDetails += `<text class="score" x="${(curX + blade.spanW * 0.5).toFixed(1)}" y="${(curRowY + blade.bodyH * 0.5).toFixed(1)}" fill="#3b82f6" font-size="4.0" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${blade.code}</text>\n`;
        extraPartsCount++;
        curX += blade.spanW + gap;
        rowMaxH = Math.max(rowMaxH, blade.totalH);
      }
      extraWidthMm = Math.max(extraWidthMm, curX + gap);
      curRowY += rowMaxH + gap;
      extraHeightMm += rowMaxH + gap;
    };

    layoutBladeRow(xBlades);
    layoutBladeRow(yBlades);
    nextExtraRowY = curRowY;
  }

  // 6. Interlocking Side-Wall Peg Locks: Mortise Slots in Extended LEFT/RIGHT Tenons + Nested Locking Pegs
  const pegPlan = options.__pegLockPlan as SideWallPegLockPlan | undefined;
  if (pegPlan && pegPlan.enabled && pegPlan.wallMortises.length > 0) {
    const sideLookup: Record<'LEFT' | 'RIGHT', { ox: number; oy: number } | undefined> = {
      LEFT: leftP,
      RIGHT: rightP,
    };

    // Punch precision kerf-compensated rectangular mortise slots into each extended vertical tenon
    for (const slot of pegPlan.wallMortises) {
      const targetPanel = sideLookup[slot.wall];
      if (!targetPanel) continue;
      addCut(rectPts(targetPanel.ox + slot.x, targetPanel.oy + slot.y, slot.w, slot.h));
    }

    // Nest all required locking pegs + spare pegs in clean wrapped rows below the box/divider layout
    if (pegPlan.cutParts.length > 0) {
      const pegGap = Math.max(4.5, Math.min(7, gap * 0.55));
      const maxRowW = Math.max(220, Number(options.__maxRowWidthMm) || outerW * 2 + outerD + gap * 4);
      let curX = gap;
      let curRowY = nextExtraRowY;
      let rowMaxH = 0;

      for (const peg of pegPlan.cutParts) {
        if (curX > gap && curX + peg.w + gap > maxRowW) {
          extraWidthMm = Math.max(extraWidthMm, curX + gap);
          curRowY += rowMaxH + pegGap;
          extraHeightMm += rowMaxH + pegGap;
          curX = gap;
          rowMaxH = 0;
        }
        const shiftedPts = peg.pts.map(([px, py]): [number, number] => [curX + px, curRowY + py]);
        addCut(shiftedPts);
        // Subtle SCORE shoulder tick & compact peg code label
        const labelX = curX + Math.max(peg.shoulderX * 0.5, 2.2);
        const labelY = curRowY + peg.h * 0.5;
        const labelSize = Math.max(2.2, Math.min(3.4, peg.h * 0.24));
        svgDetails += `<text class="score" x="${labelX.toFixed(2)}" y="${labelY.toFixed(2)}" fill="#3b82f6" font-size="${labelSize.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${peg.code}</text>\n`;
        extraPartsCount++;
        curX += peg.w + pegGap;
        rowMaxH = Math.max(rowMaxH, peg.h);
      }

      if (rowMaxH > 0) {
        extraWidthMm = Math.max(extraWidthMm, curX + gap);
        curRowY += rowMaxH + gap;
        extraHeightMm += rowMaxH + gap;
        nextExtraRowY = curRowY;
      }
    }
  }

  // 7. Parametric Living Hinge & Pin Hinge Hardware (Mortise Slots + Wrap Lid + Knuckles/Pins/Clips)
  const hingePlan = options.__hingePlan as BoxHingePlan | undefined;
  if (hingePlan && hingePlan.enabled) {
    const hingePanelLookup: Record<'BACK' | 'TOP' | 'LEFT' | 'RIGHT', { ox: number; oy: number } | undefined> = {
      BACK: backP,
      TOP: topP,
      LEFT: leftP,
      RIGHT: rightP,
    };

    // Punch precision mortise slots for hinge leaves or living-hinge rear alignment flange
    for (const slot of hingePlan.wallMortises) {
      const targetPanel = hingePanelLookup[slot.wall];
      if (!targetPanel) continue;
      if (hingePlan.type === 'living_hinge' && slot.wall === 'TOP') continue;
      addCut(rectPts(targetPanel.ox + slot.x, targetPanel.oy + slot.y, slot.w, slot.h));
    }

    const addOpenCut = (pts: [number, number][]) => {
      dxfDetails.push({ layer: 'CUT', points: pts, closed: false });
      svgDetails += `<path class="cut" d="${ptsToSvgD(pts, false)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
    };

    // 7A. Single-Piece Continuous Living-Hinge Wrap Lid + Kerf-Cut Flexible Spine + Rear Mounting Flange
    if (hingePlan.livingHingeWrapPart) {
      const wrap = hingePlan.livingHingeWrapPart;
      const wx = gap;
      const wy = nextExtraRowY;
      const shiftedOuter = wrap.outerPts.map(([px, py]): [number, number] => [wx + px, wy + py]);
      addCut(shiftedOuter);

      for (const ic of wrap.innerCuts) {
        const shiftedPts = ic.points.map(([px, py]): [number, number] => [wx + px, wy + py]);
        if (ic.layer === 'SCORE') {
          addScore(shiftedPts, ic.closed);
        } else if (ic.closed) {
          addCut(shiftedPts);
        } else {
          addOpenCut(shiftedPts);
        }
      }

      const fontSize = Math.max(4.5, Math.min(10, Math.min(wrap.w, outerD) * 0.095));
      svgDetails += `<text class="score" x="${(wx + wrap.labelX).toFixed(1)}" y="${(wy + wrap.labelY).toFixed(1)}" fill="#3b82f6" font-size="${fontSize.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${wrap.code}</text>\n`;
      svgDetails += `<text class="score" x="${(wx + wrap.labelX).toFixed(1)}" y="${(wy + wrap.labelY + fontSize * 1.15).toFixed(1)}" fill="#3b82f6" font-size="${(fontSize * 0.6).toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">R=${hingePlan.bendRadiusMm}mm • ${hingePlan.kerfRowCount} KERF ROWS • ARC ${hingePlan.bendArcLengthMm}mm</text>\n`;

      extraPartsCount++;
      extraWidthMm = Math.max(extraWidthMm, wx + wrap.w + gap);
      nextExtraRowY = wy + wrap.h + gap;
      extraHeightMm += wrap.h + gap;
    }

    // 7B. Nested Pin Hinge Knuckle Leaves, Pivot Pins & Retainer Clips
    if (hingePlan.cutParts.length > 0) {
      const hGap = Math.max(4.5, Math.min(7, gap * 0.55));
      const maxRowW = Math.max(220, Number(options.__maxRowWidthMm) || outerW * 2 + outerD + gap * 4);
      let curX = gap;
      let curRowY = nextExtraRowY;
      let rowMaxH = 0;

      for (const part of hingePlan.cutParts) {
        if (curX > gap && curX + part.w + gap > maxRowW) {
          extraWidthMm = Math.max(extraWidthMm, curX + gap);
          curRowY += rowMaxH + hGap;
          extraHeightMm += rowMaxH + hGap;
          curX = gap;
          rowMaxH = 0;
        }
        const shiftedOuter = part.outerPts.map(([px, py]): [number, number] => [curX + px, curRowY + py]);
        addCut(shiftedOuter);
        for (const ic of part.innerCuts) {
          const shiftedPts = ic.points.map(([px, py]): [number, number] => [curX + px, curRowY + py]);
          if (ic.layer === 'SCORE') addScore(shiftedPts, ic.closed);
          else if (ic.closed) addCut(shiftedPts);
          else addOpenCut(shiftedPts);
        }
        const labelSize = Math.max(2.0, Math.min(3.2, Math.min(part.w, part.h) * 0.24));
        svgDetails += `<text class="score" x="${(curX + part.labelX).toFixed(2)}" y="${(curRowY + part.labelY).toFixed(2)}" fill="#3b82f6" font-size="${labelSize.toFixed(1)}" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${part.code}</text>\n`;
        extraPartsCount++;
        curX += part.w + hGap;
        rowMaxH = Math.max(rowMaxH, part.h);
      }

      if (rowMaxH > 0) {
        extraWidthMm = Math.max(extraWidthMm, curX + gap);
        curRowY += rowMaxH + gap;
        extraHeightMm += rowMaxH + gap;
        nextExtraRowY = curRowY;
      }
    }
  }

  return {
    svgDetails,
    dxfDetails,
    extraPartsCount,
    extraHeightMm,
    extraWidthMm,
    extraCutLengthMm: calcCutLen(dxfDetails),
  };
}
