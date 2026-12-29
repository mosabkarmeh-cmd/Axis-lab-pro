/**
 * Axis Lab Pro — Specialized Engineering CAD Generators
 */
import { convertPathsToDXF, type DXFPath, type EngineOutput } from './dxfEngine';
import { BoxMakerEngine } from './boxesAndJoinery';

export class SpecializedEngineeringEngines {
  private static circlePoints(cx: number, cy: number, r: number, steps = 36): [number, number][] {
    const pts: [number, number][] = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      pts.push([Number((cx + r * Math.cos(a)).toFixed(3)), Number((cy + r * Math.sin(a)).toFixed(3))]);
    }
    return pts;
  }

  private static rectPoints(x: number, y: number, w: number, h: number): [number, number][] {
    return [
      [Number(x.toFixed(3)), Number(y.toFixed(3))],
      [Number((x + w).toFixed(3)), Number(y.toFixed(3))],
      [Number((x + w).toFixed(3)), Number((y + h).toFixed(3))],
      [Number(x.toFixed(3)), Number((y + h).toFixed(3))],
    ];
  }

  private static pointsToSvgPath(pts: [number, number][], closed = true): string {
    if (pts.length === 0) return '';
    let d = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(2)}`;
    }
    if (closed) d += ' Z';
    return d;
  }

  private static buildGearContourPoints(
    cx: number,
    cy: number,
    moduleMm: number,
    teethCount: number,
    pressureAngleDeg: number,
    isInternalRing = false,
    backlashMm = 0
  ): [number, number][] {
    const m = Math.max(0.8, moduleMm);
    const Z = Math.max(6, Math.round(teethCount));
    const alpha = (pressureAngleDeg * Math.PI) / 180;
    const pitchR = (m * Z) / 2;
    const baseR = pitchR * Math.cos(alpha);
    const addendum = isInternalRing ? 0.85 * m : 1.0 * m;
    const dedendum = isInternalRing ? 1.25 * m : 1.25 * m;
    const outerR = isInternalRing ? pitchR + dedendum : pitchR + addendum;
    const rootR = isInternalRing ? Math.max(2, pitchR - addendum) : Math.max(2, pitchR - dedendum);

    const invAlpha = Math.tan(alpha) - alpha;
    const backlashAngle = pitchR > 1 ? backlashMm / (2 * pitchR) : 0;
    const halfToothAngle = Math.PI / (2 * Z) + invAlpha - (isInternalRing ? -backlashAngle : backlashAngle);

    const sampleInv = (r: number): number => {
      if (r <= baseR) return 0;
      const phi = Math.acos(Math.min(1, baseR / r));
      return Math.tan(phi) - phi;
    };

    const pts: [number, number][] = [];
    const stepsFlank = 6;
    for (let i = 0; i < Z; i++) {
      const centerAngle = (i * 2 * Math.PI) / Z;
      const nextCenterAngle = ((i + 1) * 2 * Math.PI) / Z;

      // Left root transition
      const rootStartAngle = centerAngle - Math.PI / Z + 0.08 / Z;
      const leftBaseAngle = centerAngle - halfToothAngle;
      pts.push([
        cx + rootR * Math.cos(rootStartAngle),
        cy + rootR * Math.sin(rootStartAngle),
      ]);

      // Left involute flank (root -> tip)
      for (let s = 0; s <= stepsFlank; s++) {
        const r = rootR + (outerR - rootR) * (s / stepsFlank);
        const inv = sampleInv(r);
        const ang = leftBaseAngle + inv;
        pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
      }

      // Right involute flank (tip -> root)
      const rightBaseAngle = centerAngle + halfToothAngle;
      for (let s = stepsFlank; s >= 0; s--) {
        const r = rootR + (outerR - rootR) * (s / stepsFlank);
        const inv = sampleInv(r);
        const ang = rightBaseAngle - inv;
        pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
      }

      // Right root land
      const rootEndAngle = nextCenterAngle - Math.PI / Z - 0.08 / Z;
      pts.push([
        cx + rootR * Math.cos(rootEndAngle),
        cy + rootR * Math.sin(rootEndAngle),
      ]);
    }
    return pts;
  }

  private static buildFingerPanel(
    ox: number,
    oy: number,
    w: number,
    h: number,
    t: number,
    role: 'bottom_top' | 'front_back' | 'left_right',
    tabsX: number,
    tabsY: number,
    kerf = 0.15,
    isTopFlat = false,
    jointDepth?: number
  ): [number, number][] {
    return BoxMakerEngine.buildCombPanel(role, w, h, t, tabsX, tabsY, kerf, ox, oy, isTopFlat, jointDepth).points;
  }

  /**
   * 1. IEC / DIN Industrial Electronics Ventilated PCB Enclosure (Full Auto Comb Finger Joints)
   */
  static generateElectronicsVentEnclosure(params: Record<string, any>): EngineOutput {
    const W = Math.max(60, Number(params.width) || 140);
    const D = Math.max(50, Number(params.depth) || 100);
    const H = Math.max(30, Number(params.height) || 55);
    const t = Math.max(1.5, Number(params.thickness) || 3);
    const rawKerf = Math.max(0, Number(params.kerf ?? 0.15));
    const joinTol = BoxMakerEngine.resolveJoineryTolerance(rawKerf, t, params);
    const kerf = joinTol.effectiveKerfOffsetMm;
    const jd = joinTol.jointDepthMm;
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const ventSlots = Math.max(2, Math.min(16, Number(params.ventSlotsCount) || 6));
    const pcbX = Math.min(W - 14, Math.max(16, Number(params.pcbHoleSpacingX) || 88));
    const pcbY = Math.min(D - 14, Math.max(16, Number(params.pcbHoleSpacingY) || 58));
    const fanDia = Number(params.fanDiameter ?? 40);
    const gap = Math.max(12, t * 3.5);

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
    const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, H - 2 * t), t, fingerMode);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';

    const addCutPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addCircleCut = (cx: number, cy: number, r: number) => {
      dxfPaths.push({ layer: 'CUT', points: this.circlePoints(cx, cy, r, 32), closed: true });
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // Row 1: Bottom Base (with 4 PCB M3 standoffs) + Top Lid (with Cooling Fan Grille)
    const baseOx = t;
    const baseOy = t;
    addCutPoly(this.buildFingerPanel(baseOx, baseOy, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false, jd));
    const bCx = baseOx + W / 2;
    const bCy = baseOy + D / 2;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        addCircleCut(bCx + (sx * pcbX) / 2, bCy + (sy * pcbY) / 2, 1.6);
      }
    }
    addLabel(bCx, bCy, `PCB BASE (${W}x${D}mm | ${tabsW}x${tabsD}T)`);

    const topOx = baseOx + W + gap;
    const topOy = t;
    addCutPoly(this.buildFingerPanel(topOx, topOy, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false, jd));
    const tCx = topOx + W / 2;
    const tCy = topOy + D / 2;
    if (fanDia >= 25) {
      const fanR = fanDia * 0.46;
      const mountPitch = fanDia === 60 ? 50 : fanDia === 40 ? 32 : 24;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          addCircleCut(tCx + (sx * mountPitch) / 2, tCy + (sy * mountPitch) / 2, 1.65);
        }
      }
      const ventSlotW = 3.2;
      const countFanBars = Math.max(3, Math.floor((fanR * 1.6) / (ventSlotW + 2.4)));
      for (let i = 0; i < countFanBars; i++) {
        const offset = (i - (countFanBars - 1) / 2) * (ventSlotW + 2.4);
        const chordHalf = Math.sqrt(Math.max(4, fanR * fanR - offset * offset)) - 2;
        if (chordHalf > 3) {
          addCutPoly(this.rectPoints(tCx - chordHalf, tCy + offset - ventSlotW / 2, chordHalf * 2, ventSlotW));
        }
      }
    }
    addLabel(tCx, topOy + D - 7, `TOP LID (FAN ${fanDia}mm)`);

    // Row 2: Front I/O Panel & Rear Panel (exact 3-way corner ownership via front_back)
    const row2Y = baseOy + D + gap;
    const frontOx = t;
    addCutPoly(this.buildFingerPanel(frontOx, row2Y, W, H, t, 'front_back', tabsW, tabsH, kerf, false, jd));
    addCircleCut(frontOx + W * 0.22, row2Y + H * 0.55, 4.0);
    addCutPoly(this.rectPoints(frontOx + W * 0.42, row2Y + H * 0.45, 16, 11));
    addCircleCut(frontOx + W * 0.75, row2Y + H * 0.4, 2.5);
    addCircleCut(frontOx + W * 0.82, row2Y + H * 0.4, 2.5);
    addLabel(frontOx + W / 2, row2Y + H - 6, `FRONT I/O (${W}x${H})`);

    const backOx = frontOx + W + gap;
    addCutPoly(this.buildFingerPanel(backOx, row2Y, W, H, t, 'front_back', tabsW, tabsH, kerf, false, jd));
    addCutPoly(this.rectPoints(backOx + W * 0.25, row2Y + H * 0.35, 19.5, 13));
    addCircleCut(backOx + W * 0.72, row2Y + H * 0.5, 6.2);
    addLabel(backOx + W / 2, row2Y + H - 6, `REAR PANEL (${W}x${H})`);

    // Row 3: Left & Right Walls with Cooling Louver Slots (exact complementary left_right)
    const row3Y = row2Y + H + gap;
    for (let s = 0; s < 2; s++) {
      const sideOx = t + s * (D + gap);
      addCutPoly(this.buildFingerPanel(sideOx, row3Y, D, H, t, 'left_right', tabsD, tabsH, kerf, false, jd));
      const slotSpanY = H * 0.58;
      const slotStartY = row3Y + (H - slotSpanY) / 2;
      const slotStep = ventSlots > 1 ? slotSpanY / (ventSlots - 1) : 0;
      const slotLen = Math.max(14, D * 0.56);
      const slotH = Math.max(2.0, Math.min(3.5, slotStep * 0.42));
      for (let v = 0; v < ventSlots; v++) {
        const sy = slotStartY + v * slotStep - slotH / 2;
        addCutPoly(this.rectPoints(sideOx + (D - slotLen) / 2, sy, slotLen, slotH));
      }
      addLabel(sideOx + D / 2, row3Y + H - 5, s === 0 ? `LEFT VENT (${D}x${H})` : `RIGHT VENT (${D}x${H})`);
    }

    const totalW = Math.max(W * 2 + gap + t * 2, D * 2 + gap + t * 2);
    const totalH = row3Y + H + t * 2;
    let cutLen = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 6,
      cutPathLengthMm: Math.round(cutLen),
    };
  }

  /**
   * 2. Sliding-Lid Rail Box with Full Interlocking Comb Finger Corners, Stepped Front Seam & Tabbed Guide Rails
   */
  static generateSlidingLidDrawerBox(params: Record<string, any>): EngineOutput {
    const W = Math.max(60, Number(params.width) || 150);
    const D = Math.max(60, Number(params.depth) || 110);
    const t = Math.max(1.5, Number(params.thickness) || 3);
    const kerf = Math.max(0, Number(params.kerf ?? 0.15));
    const clearance = Math.max(0.1, Number(params.railClearance) || 0.35);
    const H = Math.max(Math.max(35, t * 5.5 + clearance + 6), Number(params.height) || 70);
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const gap = Math.max(10, t * 3);

    const stepY = 2 * t + clearance;
    const frontH = Math.max(t * 3 + 4, H - stepY);
    const actualStepY = H - frontH;

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
    const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, H - 2 * t), t, fingerMode);
    const tabsFrontH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, frontH - 2 * t), t, fingerMode);

    const slotW = Math.max(0.8, t - kerf);
    const innerD = Math.max(20, D - 2 * t);
    const railTabW = Math.max(8, Math.min(20, innerD * 0.18));
    const railTabCenters = [t + innerD * 0.28, t + innerD * 0.72];
    const lidRearTabW = Math.max(12, Math.min(28, (W - 2 * t) * 0.24));

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addCutPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // 1. Base Plate (W x D, comb fingers on all 4 edges)
    const baseOx = t;
    const baseOy = t;
    addCutPoly(this.buildFingerPanel(baseOx, baseOy, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false));
    addLabel(baseOx + W / 2, baseOy + D / 2, `BASE (${W}x${D}mm | ${tabsW}x${tabsD}T)`);

    // 2. Sliding Lid with rear locking tongue & front semi-circular thumb recess
    const lidW = Math.max(20, W - 2 * t - 2 * clearance);
    const lidD = Math.max(20, D - t);
    const lidOx = baseOx + W + gap;
    const lidOy = t;
    const thumbR = Math.min(12, lidW * 0.15);
    const rearTabHalf = (lidRearTabW + kerf) * 0.5;
    const lidPts: [number, number][] = [
      [lidOx, lidOy + t],
      [lidOx + lidW / 2 - rearTabHalf, lidOy + t],
      [lidOx + lidW / 2 - rearTabHalf, lidOy],
      [lidOx + lidW / 2 + rearTabHalf, lidOy],
      [lidOx + lidW / 2 + rearTabHalf, lidOy + t],
      [lidOx + lidW, lidOy + t],
      [lidOx + lidW, lidOy + t + lidD],
    ];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI;
      lidPts.push([
        lidOx + lidW / 2 + thumbR * Math.cos(a),
        lidOy + t + lidD - thumbR * Math.sin(a),
      ]);
    }
    lidPts.push([lidOx, lidOy + t + lidD]);
    addCutPoly(BoxMakerEngine.cleanPolygonPoints(lidPts));
    addLabel(lidOx + lidW / 2, lidOy + t + lidD / 2, `SLIDING LID (${lidW.toFixed(1)}x${lidD.toFixed(1)}mm)`);

    // 3. Left & Right Outer Walls (D x H): flat open top, Rear comb (tabsH), stepped Front lower comb (tabsFrontH), Bottom comb (tabsD) + 2 rail ledge slots
    const row2Y = Math.max(baseOy + D, lidOy + t + lidD) + gap;
    const buildLeftWallLocal = (): [number, number][] => {
      const raw: [number, number][] = [
        [t, 0],
        [D, 0],
        [D, actualStepY],
        [D - t, actualStepY],
        ...BoxMakerEngine.traceCombSide(D, actualStepY, D, H, t, tabsFrontH, 'female_even', kerf, t, t, false, false, true),
        ...BoxMakerEngine.traceCombSide(D, H, 0, H, t, tabsD, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(0, H, 0, 0, t, tabsH, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };
    const leftLocal = buildLeftWallLocal();
    const leftOx = t;
    addCutPoly(leftLocal.map(([x, y]) => [leftOx + x, row2Y + y]));
    const railSlotLen = Math.max(4, railTabW - kerf);
    for (const rc of railTabCenters) {
      addCutPoly(this.rectPoints(leftOx + rc - railSlotLen * 0.5, row2Y + actualStepY, railSlotLen, slotW));
    }
    addLabel(leftOx + D / 2, row2Y + H * 0.56, `LEFT WALL (${D}x${H})`);

    const rightOx = leftOx + D + gap;
    const rightPts = BoxMakerEngine.mirrorPolygonX(
      leftLocal.map(([x, y]) => [rightOx + x, row2Y + y]),
      rightOx,
      D
    );
    addCutPoly(rightPts);
    for (const rc of railTabCenters) {
      const mrc = D - rc;
      addCutPoly(this.rectPoints(rightOx + mrc - railSlotLen * 0.5, row2Y + actualStepY, railSlotLen, slotW));
    }
    addLabel(rightOx + D / 2, row2Y + H * 0.56, `RIGHT WALL (${D}x${H})`);

    // 4. Rear Wall (W x H, open flat top + rear lid-lock slot) & Front Lower Wall (W x frontH, open flat top)
    const row3Y = row2Y + H + gap;
    const rearOx = t;
    addCutPoly(this.buildFingerPanel(rearOx, row3Y, W, H, t, 'front_back', tabsW, tabsH, kerf, true));
    const rearSlotW = Math.max(6, lidRearTabW - kerf);
    const rearSlotH = Math.max(0.8, t + clearance - kerf * 0.5);
    addCutPoly(this.rectPoints(rearOx + (W - rearSlotW) * 0.5, row3Y + t, rearSlotW, rearSlotH));
    addLabel(rearOx + W / 2, row3Y + H * 0.56, `REAR WALL (${W}x${H})`);

    const frontOx = rearOx + W + gap;
    addCutPoly(this.buildFingerPanel(frontOx, row3Y, W, frontH, t, 'front_back', tabsW, tabsFrontH, kerf, true));
    addLabel(frontOx + W / 2, row3Y + frontH * 0.52, `FRONT LOWER WALL (${W}x${frontH.toFixed(1)})`);

    // 5. Two Interlocking Inner Lid-Support Rail Ledges (click into Left/Right wall slots flush with Front Lower Wall)
    const railLedgeW = Math.max(6, Math.min(12, W * 0.09, t * 3));
    const row4Y = row3Y + H + gap;
    const drawnRailTabW = railTabW + kerf;
    for (let r = 0; r < 2; r++) {
      const rx = t + r * (innerD + gap);
      const rPts: [number, number][] = [[rx, row4Y + t]];
      for (const rc of railTabCenters) {
        const localC = rc - t;
        const x0 = Math.max(1, localC - drawnRailTabW * 0.5);
        const x1 = Math.min(innerD - 1, localC + drawnRailTabW * 0.5);
        rPts.push([rx + x0, row4Y + t], [rx + x0, row4Y], [rx + x1, row4Y], [rx + x1, row4Y + t]);
      }
      rPts.push([rx + innerD, row4Y + t], [rx + innerD, row4Y + t + railLedgeW], [rx, row4Y + t + railLedgeW]);
      addCutPoly(BoxMakerEngine.cleanPolygonPoints(rPts));
      addLabel(rx + innerD / 2, row4Y + t + railLedgeW * 0.55, `LID RAIL ${r + 1}`);
    }

    const totalW = Math.max(W * 2 + gap * 2 + t * 2, D * 2 + gap * 2 + t * 2, innerD * 2 + gap * 2 + t * 2);
    const totalH = row4Y + t + railLedgeW + t * 2;
    let cutLen = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 8,
      cutPathLengthMm: Math.round(cutLen),
    };
  }

  /**
   * 3. Industrial Cantilever / Carry Handle Tool Tote with Full Interlocking Comb Finger Corners & Tabbed Dividers
   */
  static generateCantileverToolTray(params: Record<string, any>): EngineOutput {
    const W = Math.max(100, Number(params.width) || 220);
    const D = Math.max(70, Number(params.depth) || 130);
    const H = Math.max(40, Number(params.height) || 75);
    const handleH = Math.max(H + 35, Number(params.handleHeight) || 135);
    const t = Math.max(2, Number(params.thickness) || 4);
    const kerf = Math.max(0, Number(params.kerf ?? 0.15));
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const compartments = Math.max(1, Math.min(6, Number(params.compartments) || 3));
    const gap = Math.max(12, t * 3);

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
    const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, H - 2 * t), t, fingerMode);
    const slotW = Math.max(0.8, t - kerf);
    const archH = handleH - H;
    const spineSlotH = Math.min(archH + H * 0.25, handleH * 0.45);
    const innerW = Math.max(20, W - 2 * t);
    const divH = Math.max(20, H - t - 4);
    const divSideTabH = Math.max(10, Math.min(divH * 0.45, 24));
    const divTabCenterY = H - t - divH * 0.5;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addCutPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // 1. Base Plate (W x D, comb fingers on all 4 edges)
    addCutPoly(this.buildFingerPanel(t, t, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false));
    addLabel(t + W / 2, t + D / 2, `TOTE BASE (${W}x${D}mm | ${tabsW}x${tabsD}T)`);

    // 2. Front & Back Side Walls (W x H, flat open top, comb fingers on Bottom, Left, Right + divider lock slots)
    const side1Ox = t + W + gap;
    const side2Oy = t + H + gap;
    const sidePositions = [
      { ox: side1Ox, oy: t, label: `SIDE WALL 1 (${W}x${H})` },
      { ox: side1Ox, oy: side2Oy, label: `SIDE WALL 2 (${W}x${H})` },
    ];
    for (const sp of sidePositions) {
      addCutPoly(this.buildFingerPanel(sp.ox, sp.oy, W, H, t, 'front_back', tabsW, tabsH, kerf, true));
      if (compartments > 1) {
        const sh = Math.max(4, divSideTabH - kerf);
        for (let c = 1; c < compartments; c++) {
          const cx = sp.ox + t + (c * innerW) / compartments;
          addCutPoly(this.rectPoints(cx - slotW * 0.5, sp.oy + divTabCenterY - sh * 0.5, slotW, sh));
        }
      }
      addLabel(sp.ox + W / 2, sp.oy + H / 2, sp.label);
    }

    // 3. Two End Gables (D x handleH): Trapezoidal Arch + Carry Spine Slot + FULL Comb Finger Joints on Left, Right, and Bottom
    const row2Y = Math.max(t + D, side2Oy + H) + gap;
    const topShoulders = Math.max(t * 5, D * 0.36);
    const buildGableLocal = (): [number, number][] => {
      const raw: [number, number][] = [
        [t, archH],
        [(D - topShoulders) / 2, 0],
        [D / 2 - slotW / 2, 0],
        [D / 2 - slotW / 2, spineSlotH],
        [D / 2 + slotW / 2, spineSlotH],
        [D / 2 + slotW / 2, 0],
        [(D + topShoulders) / 2, 0],
        [D - t, archH],
        ...BoxMakerEngine.traceCombSide(D, archH, D, handleH, t, tabsH, 'female_even', kerf, t, t, false, false, true),
        ...BoxMakerEngine.traceCombSide(D, handleH, 0, handleH, t, tabsD, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(0, handleH, 0, archH, t, tabsH, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };
    const gableLocal = buildGableLocal();
    for (let e = 0; e < 2; e++) {
      const gx = t + e * (D + gap);
      addCutPoly(gableLocal.map(([x, y]) => [gx + x, row2Y + y]));
      addLabel(gx + D / 2, row2Y + handleH * 0.72, `END GABLE ${e + 1} (${D}x${handleH})`);
    }

    // 4. Central Carry Handle Spine with Gable Interlocking Shoulders, Grip Cutout & Divider Cross-Slots
    const spineOx = t + (D + gap) * 2;
    const spineH = Math.max(spineSlotH + 12, handleH - t);
    const crossSlotDepth = divH * 0.5;
    const spineRaw: [number, number][] = [
      [spineOx, row2Y],
      [spineOx + W, row2Y],
      [spineOx + W, row2Y + spineSlotH],
      [spineOx + W - t, row2Y + spineSlotH],
      [spineOx + W - t, row2Y + spineH],
    ];
    if (compartments > 1) {
      for (let c = compartments - 1; c >= 1; c--) {
        const cx = spineOx + t + (c * innerW) / compartments;
        spineRaw.push(
          [cx + slotW * 0.5, row2Y + spineH],
          [cx + slotW * 0.5, row2Y + spineH - crossSlotDepth],
          [cx - slotW * 0.5, row2Y + spineH - crossSlotDepth],
          [cx - slotW * 0.5, row2Y + spineH]
        );
      }
    }
    spineRaw.push(
      [spineOx + t, row2Y + spineH],
      [spineOx + t, row2Y + spineSlotH],
      [spineOx, row2Y + spineSlotH]
    );
    addCutPoly(BoxMakerEngine.cleanPolygonPoints(spineRaw));
    const gripW = Math.min(95, innerW * 0.44);
    const gripH = Math.min(26, Math.max(14, spineSlotH * 0.42));
    addCutPoly(this.rectPoints(spineOx + (W - gripW) / 2, row2Y + Math.min(14, spineSlotH * 0.22), gripW, gripH));
    addLabel(spineOx + W / 2, row2Y + spineH * 0.65, `CENTRAL CARRY SPINE (${W}x${spineH.toFixed(0)})`);

    // 5. Internal Cross Dividers (with top spine cross-slot AND left/right interlocking wall tabs)
    let row3Y = row2Y + handleH + gap;
    if (compartments > 1) {
      const drawnDivTabH = divSideTabH + kerf;
      const tabTop = Math.max(2, (divH - drawnDivTabH) * 0.5);
      const tabBot = Math.min(divH - 2, tabTop + drawnDivTabH);
      for (let c = 0; c < compartments - 1; c++) {
        const dx = t + c * (D + gap);
        const divPts = BoxMakerEngine.cleanPolygonPoints([
          [dx + t, row3Y],
          [dx + D / 2 - slotW / 2, row3Y],
          [dx + D / 2 - slotW / 2, row3Y + crossSlotDepth],
          [dx + D / 2 + slotW / 2, row3Y + crossSlotDepth],
          [dx + D / 2 + slotW / 2, row3Y],
          [dx + D - t, row3Y],
          [dx + D - t, row3Y + tabTop],
          [dx + D, row3Y + tabTop],
          [dx + D, row3Y + tabBot],
          [dx + D - t, row3Y + tabBot],
          [dx + D - t, row3Y + divH],
          [dx + t, row3Y + divH],
          [dx + t, row3Y + tabBot],
          [dx, row3Y + tabBot],
          [dx, row3Y + tabTop],
          [dx + t, row3Y + tabTop],
        ]);
        addCutPoly(divPts);
        addLabel(dx + D / 2, row3Y + divH * 0.78, `DIVIDER ${c + 1}`);
      }
      row3Y += divH + gap;
    }

    const totalW = Math.max(W * 2 + gap * 2 + t * 2, (D + gap) * 2 + W + gap + t * 2);
    const totalH = row3Y + t;
    let cutLen = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 6 + Math.max(0, compartments - 1),
      cutPathLengthMm: Math.round(cutLen),
    };
  }

  /**
   * 3B. Parametric Lid & Removable Cover Generator with Interlocking Rim Lips
   * Supports Telescoping Over-Rim, Drop-In Inner-Lip, and Double-Lip Labyrinth Covers,
   * with optional matching open-top comb-finger box body and ergonomic lift handles.
   */
  static generateRemovableRimLidCover(params: Record<string, any>): EngineOutput {
    const W = Math.max(50, Number(params.width) || 150);
    const D = Math.max(50, Number(params.depth) || 110);
    const boxH = Math.max(30, Number(params.boxHeight) || 70);
    const t = Math.max(1.5, Math.min(10, Number(params.thickness) || 3));
    const kerf = Math.max(0, Math.min(0.5, Number(params.kerf ?? 0.15)));
    const clearance = Math.max(0.1, Math.min(2.0, Number(params.lidClearance ?? 0.35)));
    const lipH = Math.max(Math.max(12, t * 3.5), Number(params.lipHeight) || 22);
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);

    const styleRaw = String(params.lidStyle || '').toLowerCase();
    const lidStyle: 'telescoping' | 'dropin' | 'double' =
      styleRaw.includes('double') || styleRaw.includes('مزدوج') || styleRaw.includes('labyrinth')
        ? 'double'
        : styleRaw.includes('drop') || styleRaw.includes('inner') || styleRaw.includes('داخلي')
        ? 'dropin'
        : 'telescoping';

    const includeBoxRaw = String(params.includeBoxBody ?? 'full').toLowerCase();
    const includeBox = !includeBoxRaw.includes('only') && !includeBoxRaw.includes('فقط');

    const handleRaw = String(params.handleStyle || 'notch').toLowerCase();
    const handleStyle: 'notch' | 'hole' | 'slot' | 'none' =
      handleRaw.includes('none') || handleRaw.includes('clean') || handleRaw.includes('أملس')
        ? 'none'
        : handleRaw.includes('hole') || handleRaw.includes('دائري')
        ? 'hole'
        : handleRaw.includes('slot') || handleRaw.includes('سحب')
        ? 'slot'
        : 'notch';

    const gap = Math.max(10, t * 3.2);
    const slotW = Math.max(0.8, t - kerf);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    let partsCount = 0;

    const addCutPoly = (pts: [number, number][], isPart = true) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
      if (isPart) partsCount++;
    };
    const addCircleCut = (cx: number, cy: number, r: number) => {
      dxfPaths.push({ layer: 'CUT', points: this.circlePoints(cx, cy, r, 32), closed: true });
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.0" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    const addCenterHandleCutout = (cx: number, cy: number, spanW: number, spanD: number) => {
      if (handleStyle === 'hole') {
        const r = Math.min(12, Math.max(6, Math.min(spanW, spanD) * 0.14));
        addCircleCut(cx, cy, r);
      } else if (handleStyle === 'slot') {
        const sw = Math.min(54, Math.max(20, spanW * 0.32));
        const sh = Math.min(16, Math.max(9, spanD * 0.14));
        const r = sh * 0.5;
        const straight = Math.max(2, sw - sh);
        const pts: [number, number][] = [];
        for (let i = 0; i <= 10; i++) {
          const a = -Math.PI / 2 + (i / 10) * Math.PI;
          pts.push([cx + straight * 0.5 + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
        for (let i = 0; i <= 10; i++) {
          const a = Math.PI / 2 + (i / 10) * Math.PI;
          pts.push([cx - straight * 0.5 + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
        addCutPoly(BoxMakerEngine.cleanPolygonPoints(pts), false);
      }
    };

    // Helper: Outer Comb-Finger Rim Skirt Wall (Top mates lid cover, Bottom is flat open rim lip with optional finger notch)
    const buildOuterRimWall = (
      role: 'front_back' | 'left_right',
      w: number,
      h: number,
      tabsX: number,
      tabsY: number,
      ox: number,
      oy: number,
      withBottomNotch: boolean
    ): [number, number][] => {
      const notchR = withBottomNotch ? Math.min(10, Math.max(4, h * 0.42), w * 0.13) : 0;
      const canNotch = withBottomNotch && h - notchR > t + 3 && w - 2 * t > notchR * 2 + 10;

      const buildBottomEdge = (xStart: number, xEnd: number): [number, number][] => {
        if (!canNotch) return [[xStart, oy + h], [xEnd, oy + h]];
        const midX = ox + w * 0.5;
        const pts: [number, number][] = [[xStart, oy + h], [midX + notchR, oy + h]];
        for (let i = 0; i <= 12; i++) {
          const a = (i / 12) * Math.PI;
          pts.push([midX + notchR * Math.cos(a), oy + h - notchR * Math.sin(a)]);
        }
        pts.push([xEnd, oy + h]);
        return pts;
      };

      if (role === 'front_back') {
        const raw: [number, number][] = [
          ...BoxMakerEngine.traceCombSide(ox, oy, ox + w, oy, t, tabsX, 'female_even', kerf, t, t, true, true, true),
          ...BoxMakerEngine.traceCombSide(ox + w, oy, ox + w, oy + h, t, tabsY, 'male_odd', kerf, t, t, true, true, true),
          ...buildBottomEdge(ox + w, ox),
          ...BoxMakerEngine.traceCombSide(ox, oy + h, ox, oy, t, tabsY, 'male_odd', kerf, t, t, true, true, true),
        ];
        return BoxMakerEngine.cleanPolygonPoints(raw);
      }
      const raw: [number, number][] = [
        ...BoxMakerEngine.traceCombSide(ox, oy, ox + w, oy, t, tabsX, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(ox + w, oy, ox + w, oy + h, t, tabsY, 'female_even', kerf, t, t, false, false, true),
        ...buildBottomEdge(ox + w - t, ox + t),
        ...BoxMakerEngine.traceCombSide(ox, oy + h, ox, oy, t, tabsY, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };

    // Helper: Inner Drop-In Rim Collar Walls (Top has male_odd tenons for Cap mortise slots; Left/Right vertical corners interlock via comb fingers; Bottom is flat)
    const buildInnerCollarWall = (
      role: 'front_back' | 'left_right',
      w: number,
      exposedLipH: number,
      tabsX: number,
      tabsY: number,
      ox: number,
      oy: number
    ): [number, number][] => {
      const totalH = t + exposedLipH;
      if (role === 'front_back') {
        const raw: [number, number][] = [
          ...BoxMakerEngine.traceCombSide(ox, oy, ox + w, oy, t, tabsX, 'male_odd', kerf, t, t, false, false, true),
          ...BoxMakerEngine.traceCombSide(ox + w, oy + t, ox + w, oy + totalH, t, tabsY, 'male_odd', kerf, t, t, true, true, true),
          [ox + w, oy + totalH],
          [ox, oy + totalH],
          ...BoxMakerEngine.traceCombSide(ox, oy + totalH, ox, oy + t, t, tabsY, 'male_odd', kerf, t, t, true, true, true),
        ];
        return BoxMakerEngine.cleanPolygonPoints(raw);
      }
      const raw: [number, number][] = [
        ...BoxMakerEngine.traceCombSide(ox, oy, ox + w, oy, t, tabsX, 'male_odd', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(ox + w, oy + t, ox + w, oy + totalH, t, tabsY, 'female_even', kerf, t, t, false, false, true),
        [ox + w - t, oy + totalH],
        [ox + t, oy + totalH],
        ...BoxMakerEngine.traceCombSide(ox, oy + totalH, ox, oy + t, t, tabsY, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };

    // Helper: Cuts matching kerf-compensated mortise slots into Top Cap Plate for the 4 Inner Collar Walls
    const addCollarMortiseSlotsOnCap = (
      capOx: number,
      capOy: number,
      capW: number,
      capD: number,
      innerRimW: number,
      innerRimD: number,
      tabsInnerW: number,
      tabsInnerD: number
    ) => {
      const cx0 = capOx + (capW - innerRimW) * 0.5;
      const cy0 = capOy + (capD - innerRimD) * 0.5;
      const spanW = Math.max(10, innerRimW - 2 * t);
      const spanD = Math.max(10, innerRimD - 2 * t);
      const stepW = spanW / tabsInnerW;
      const stepD = spanD / tabsInnerD;
      const hk = Math.max(0, Math.min(kerf * 0.5, stepW * 0.22, stepD * 0.22, t * 0.35));

      // Front & Back inner collar mortise slots (odd segments)
      for (let i = 1; i < tabsInnerW; i += 2) {
        const sx = cx0 + t + i * stepW + hk;
        const sw = Math.max(1.2, stepW - 2 * hk);
        addCutPoly(this.rectPoints(sx, cy0 + (t - slotW) * 0.5, sw, slotW), false);
        addCutPoly(this.rectPoints(sx, cy0 + innerRimD - t + (t - slotW) * 0.5, sw, slotW), false);
      }
      // Left & Right inner collar mortise slots (odd segments)
      for (let i = 1; i < tabsInnerD; i += 2) {
        const sy = cy0 + t + i * stepD + hk;
        const sh = Math.max(1.2, stepD - 2 * hk);
        addCutPoly(this.rectPoints(cx0 + (t - slotW) * 0.5, sy, slotW, sh), false);
        addCutPoly(this.rectPoints(cx0 + innerRimW - t + (t - slotW) * 0.5, sy, slotW, sh), false);
      }
    };

    let cursorY = t;
    let maxRightX = t;

    const lidW = Number((W + 2 * (t + clearance)).toFixed(3));
    const lidD = Number((D + 2 * (t + clearance)).toFixed(3));
    const innerRimW = Math.max(24, Number((W - 2 * t - 2 * clearance).toFixed(3)));
    const innerRimD = Math.max(24, Number((D - 2 * t - 2 * clearance).toFixed(3)));
    const tabsLidW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, lidW - 2 * t), t, fingerMode);
    const tabsLidD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, lidD - 2 * t), t, fingerMode);
    const tabsLipH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, lipH - 2 * t), t, fingerMode);
    const tabsInnerW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, innerRimW - 2 * t), t, fingerMode);
    const tabsInnerD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, innerRimD - 2 * t), t, fingerMode);

    if (lidStyle === 'telescoping' || lidStyle === 'double') {
      // 1. Top Cover Plate (lidW x lidD) with perimeter comb fingers (+ inner collar mortise slots in Double-Lip mode)
      const capOx = t;
      const capOy = cursorY;
      addCutPoly(this.buildFingerPanel(capOx, capOy, lidW, lidD, t, 'bottom_top', tabsLidW, tabsLidD, kerf, false));
      const innerLipH = Math.max(Math.max(10, t * 3), Math.min(lipH - t, Math.round(lipH * 0.65)));
      const tabsInnerLipH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, innerLipH - 2 * t), t, fingerMode);

      if (lidStyle === 'double') {
        addCollarMortiseSlotsOnCap(capOx, capOy, lidW, lidD, innerRimW, innerRimD, tabsInnerW, tabsInnerD);
      }
      addCenterHandleCutout(capOx + lidW * 0.5, capOy + lidD * 0.5, innerRimW, innerRimD);
      addLabel(
        capOx + lidW * 0.5,
        capOy + lidD * 0.5 + (handleStyle === 'hole' || handleStyle === 'slot' ? 18 : 0),
        lidStyle === 'double'
          ? `DOUBLE-LIP TOP COVER (${lidW.toFixed(1)}x${lidD.toFixed(1)})`
          : `TELESCOPING LID TOP (${lidW.toFixed(1)}x${lidD.toFixed(1)})`
      );
      maxRightX = Math.max(maxRightX, capOx + lidW);

      // 2. Four Outer Interlocking Rim Skirt Walls (beside Top Cover or on Row 2)
      const skirtOx = capOx + lidW + gap;
      let sY = capOy;
      for (let i = 0; i < 2; i++) {
        addCutPoly(buildOuterRimWall('front_back', lidW, lipH, tabsLidW, tabsLipH, skirtOx, sY, false));
        addLabel(skirtOx + lidW * 0.5, sY + lipH * 0.54, `OUTER RIM F/B ${i + 1} (${lidW.toFixed(1)}x${lipH})`);
        sY += lipH + gap;
      }
      for (let i = 0; i < 2; i++) {
        addCutPoly(buildOuterRimWall('left_right', lidD, lipH, tabsLidD, tabsLipH, skirtOx, sY, handleStyle === 'notch'));
        addLabel(skirtOx + lidD * 0.5, sY + lipH * 0.48, `OUTER RIM L/R ${i + 1} (${lidD.toFixed(1)}x${lipH})`);
        sY += lipH + gap;
      }
      maxRightX = Math.max(maxRightX, skirtOx + Math.max(lidW, lidD));
      cursorY = Math.max(capOy + lidD + gap, sY);

      // 3. In Double-Lip Labyrinth mode, add the 4 interlocking Inner Rim Lip Collar Walls
      if (lidStyle === 'double') {
        const innerCollarTotalH = t + innerLipH;
        const innerRowY = cursorY;
        const c1Ox = t;
        const c2Ox = c1Ox + innerRimW + gap;
        addCutPoly(buildInnerCollarWall('front_back', innerRimW, innerLipH, tabsInnerW, tabsInnerLipH, c1Ox, innerRowY));
        addLabel(c1Ox + innerRimW * 0.5, innerRowY + t + innerLipH * 0.5, `INNER LIP F/B 1 (${innerRimW.toFixed(1)}x${innerLipH})`);
        addCutPoly(buildInnerCollarWall('front_back', innerRimW, innerLipH, tabsInnerW, tabsInnerLipH, c2Ox, innerRowY));
        addLabel(c2Ox + innerRimW * 0.5, innerRowY + t + innerLipH * 0.5, `INNER LIP F/B 2 (${innerRimW.toFixed(1)}x${innerLipH})`);
        maxRightX = Math.max(maxRightX, c2Ox + innerRimW);

        const innerRow2Y = innerRowY + innerCollarTotalH + gap;
        const c3Ox = t;
        const c4Ox = c3Ox + innerRimD + gap;
        addCutPoly(buildInnerCollarWall('left_right', innerRimD, innerLipH, tabsInnerD, tabsInnerLipH, c3Ox, innerRow2Y));
        addLabel(c3Ox + innerRimD * 0.5, innerRow2Y + t + innerLipH * 0.5, `INNER LIP L/R 1 (${innerRimD.toFixed(1)}x${innerLipH})`);
        addCutPoly(buildInnerCollarWall('left_right', innerRimD, innerLipH, tabsInnerD, tabsInnerLipH, c4Ox, innerRow2Y));
        addLabel(c4Ox + innerRimD * 0.5, innerRow2Y + t + innerLipH * 0.5, `INNER LIP L/R 2 (${innerRimD.toFixed(1)}x${innerLipH})`);
        maxRightX = Math.max(maxRightX, c4Ox + innerRimD);
        cursorY = innerRow2Y + innerCollarTotalH + gap;
      }
    } else {
      // Drop-In Stepped Inner-Lip Lid: Flush Outer Cap Plate (W x D, optional side lift tabs) + 4 Interlocking Inner Rim Collar Walls
      const capOx = t + (handleStyle === 'notch' ? Math.min(8, t * 2.5) : 0);
      const capOy = cursorY;
      if (handleStyle === 'notch') {
        const earDepth = Math.min(8, t * 2.5);
        const earSpan = Math.min(28, D * 0.28);
        const yTop = capOy + (D - earSpan) * 0.5;
        const yBot = yTop + earSpan;
        const capPts = BoxMakerEngine.cleanPolygonPoints([
          [capOx, capOy],
          [capOx + W, capOy],
          [capOx + W, yTop],
          [capOx + W + earDepth, yTop],
          [capOx + W + earDepth, yBot],
          [capOx + W, yBot],
          [capOx + W, capOy + D],
          [capOx, capOy + D],
          [capOx, yBot],
          [capOx - earDepth, yBot],
          [capOx - earDepth, yTop],
          [capOx, yTop],
        ]);
        addCutPoly(capPts);
      } else {
        addCutPoly(this.rectPoints(capOx, capOy, W, D));
      }
      addCollarMortiseSlotsOnCap(capOx, capOy, W, D, innerRimW, innerRimD, tabsInnerW, tabsInnerD);
      addCenterHandleCutout(capOx + W * 0.5, capOy + D * 0.5, innerRimW, innerRimD);
      addLabel(
        capOx + W * 0.5,
        capOy + D * 0.5 + (handleStyle === 'hole' || handleStyle === 'slot' ? 18 : 0),
        `DROP-IN LID CAP (${W}x${D}mm)`
      );

      const collarOx = capOx + W + (handleStyle === 'notch' ? Math.min(8, t * 2.5) : 0) + gap;
      let cY = capOy;
      const collarTotalH = t + lipH;
      for (let i = 0; i < 2; i++) {
        addCutPoly(buildInnerCollarWall('front_back', innerRimW, lipH, tabsInnerW, tabsLipH, collarOx, cY));
        addLabel(collarOx + innerRimW * 0.5, cY + t + lipH * 0.5, `INNER RIM F/B ${i + 1} (${innerRimW.toFixed(1)}x${lipH})`);
        cY += collarTotalH + gap;
      }
      for (let i = 0; i < 2; i++) {
        addCutPoly(buildInnerCollarWall('left_right', innerRimD, lipH, tabsInnerD, tabsLipH, collarOx, cY));
        addLabel(collarOx + innerRimD * 0.5, cY + t + lipH * 0.5, `INNER RIM L/R ${i + 1} (${innerRimD.toFixed(1)}x${lipH})`);
        cY += collarTotalH + gap;
      }
      maxRightX = Math.max(maxRightX, collarOx + Math.max(innerRimW, innerRimD));
      cursorY = Math.max(capOy + D + gap, cY);
    }

    // 4. Optional Matching 5-Panel Open-Top Box Body (W x D x boxH) with full automatic comb finger joints
    if (includeBox) {
      const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, W - 2 * t), t, fingerMode);
      const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, D - 2 * t), t, fingerMode);
      const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, boxH - 2 * t), t, fingerMode);

      const boxRow1Y = cursorY + 4;
      const baseOx = t;
      addCutPoly(this.buildFingerPanel(baseOx, boxRow1Y, W, D, t, 'bottom_top', tabsW, tabsD, kerf, false));
      addLabel(baseOx + W * 0.5, boxRow1Y + D * 0.5, `BOX BASE (${W}x${D}mm | ${tabsW}x${tabsD}T)`);

      const fbOx = baseOx + W + gap;
      addCutPoly(this.buildFingerPanel(fbOx, boxRow1Y, W, boxH, t, 'front_back', tabsW, tabsH, kerf, true));
      addLabel(fbOx + W * 0.5, boxRow1Y + boxH * 0.5, `BOX FRONT (${W}x${boxH})`);

      const fb2Oy = boxRow1Y + boxH + gap;
      addCutPoly(this.buildFingerPanel(fbOx, fb2Oy, W, boxH, t, 'front_back', tabsW, tabsH, kerf, true));
      addLabel(fbOx + W * 0.5, fb2Oy + boxH * 0.5, `BOX BACK (${W}x${boxH})`);
      maxRightX = Math.max(maxRightX, fbOx + W);

      const boxRow2Y = Math.max(boxRow1Y + D, fb2Oy + boxH) + gap;
      const lr1Ox = t;
      const lr2Ox = lr1Ox + D + gap;
      addCutPoly(this.buildFingerPanel(lr1Ox, boxRow2Y, D, boxH, t, 'left_right', tabsD, tabsH, kerf, true));
      addLabel(lr1Ox + D * 0.5, boxRow2Y + boxH * 0.5, `BOX LEFT (${D}x${boxH})`);
      addCutPoly(this.buildFingerPanel(lr2Ox, boxRow2Y, D, boxH, t, 'left_right', tabsD, tabsH, kerf, true));
      addLabel(lr2Ox + D * 0.5, boxRow2Y + boxH * 0.5, `BOX RIGHT (${D}x${boxH})`);
      maxRightX = Math.max(maxRightX, lr2Ox + D);
      cursorY = boxRow2Y + boxH + gap;
    }

    const totalW = maxRightX + t * 2;
    const totalH = cursorY + t;
    let cutLen = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount,
      cutPathLengthMm: Math.round(cutLen),
    };
  }

  /**
   * 4. ISO 53 Planetary Gear System (Sun Gear + N Planet Gears + Internal Ring Gear + Carrier Plate)
   */
  static generatePlanetaryGearSystem(params: Record<string, any>): EngineOutput {
    const m = Math.max(1.2, Number(params.module) || 2.5);
    const Zs = Math.max(10, Math.round(Number(params.sunTeeth) || 18));
    const Zp = Math.max(8, Math.round(Number(params.planetTeeth) || 12));
    const Zr = Zs + 2 * Zp; // Exact kinematic planetary meshing constraint: Z_ring = Z_sun + 2 * Z_planet
    const planetsCount = Math.max(2, Math.min(6, Math.round(Number(params.planetsCount) || 3)));
    const alpha = Math.max(14.5, Math.min(25, Number(params.pressureAngle) || 20));
    const boreR = Math.max(1.5, (Number(params.shaftBore) || 6) / 2);
    const backlash = Math.max(0, Number(params.backlashMm) || 0.12);

    const sunPitchR = (m * Zs) / 2;
    const planetPitchR = (m * Zp) / 2;
    const ringPitchR = (m * Zr) / 2;
    const carrierOrbitR = sunPitchR + planetPitchR;
    const ringOuterR = ringPitchR + 4.2 * m;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][], layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: pts, closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      const dash = layer === 'SCORE' ? ' stroke-dasharray="2,2"' : '';
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="${stroke}" stroke-width="0.35"${dash} vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addCircle = (cx: number, cy: number, r: number, layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: this.circlePoints(cx, cy, r, 40), closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      const dash = layer === 'SCORE' ? ' stroke-dasharray="2,2"' : '';
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="${stroke}" stroke-width="0.35"${dash} vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // Layout parts neatly side by side so decomposeItemIntoIndividualParts separates Ring, Sun, and each Planet
    // Part 1: Internal Ring Gear with 4 outer housing bolt holes
    const ringCx = ringOuterR + 5;
    const ringCy = ringOuterR + 5;
    addCircle(ringCx, ringCy, ringOuterR, 'CUT');
    addPoly(this.buildGearContourPoints(ringCx, ringCy, m, Zr, alpha, true, backlash), 'CUT');
    addCircle(ringCx, ringCy, ringPitchR, 'SCORE');
    const boltCircleR = ringOuterR - 1.8 * m;
    for (let b = 0; b < 4; b++) {
      const ba = (b * Math.PI) / 2 + Math.PI / 4;
      addCircle(ringCx + boltCircleR * Math.cos(ba), ringCy + boltCircleR * Math.sin(ba), 2.1, 'CUT');
    }
    addLabel(ringCx, ringCy - ringPitchR - 2.2 * m, `RING Z=${Zr} (m=${m} | Ratio ${(1 + Zr / Zs).toFixed(2)}:1)`);

    // Part 2: Sun Gear placed to the right of the Ring Gear
    const sunOuterR = sunPitchR + m;
    const sunCx = ringCx + ringOuterR + sunOuterR + 14;
    const sunCy = sunOuterR + 8;
    addPoly(this.buildGearContourPoints(sunCx, sunCy, m, Zs, alpha, false, backlash), 'CUT');
    addCircle(sunCx, sunCy, boreR, 'CUT');
    addCircle(sunCx, sunCy, sunPitchR, 'SCORE');
    addLabel(sunCx, sunCy + boreR + 4, `SUN Z=${Zs}`);

    // Part 3..N: Planet Gears arranged in a row beside Sun Gear
    const planetOuterR = planetPitchR + m;
    let planetStartX = sunCx + sunOuterR + planetOuterR + 12;
    const planetY = planetOuterR + 8;
    for (let p = 0; p < planetsCount; p++) {
      const px = planetStartX + p * (planetOuterR * 2 + 10);
      addPoly(this.buildGearContourPoints(px, planetY, m, Zp, alpha, false, backlash), 'CUT');
      addCircle(px, planetY, boreR * 0.85, 'CUT');
      addCircle(px, planetY, planetPitchR, 'SCORE');
      addLabel(px, planetY + boreR + 3.5, `P${p + 1} Z=${Zp}`);
    }

    // Part 4: Planetary Y-Carrier Spider below Sun & Planets
    const carrierR = carrierOrbitR + boreR * 2.2 + 4;
    const carrierCx = sunCx + carrierR * 0.6;
    const carrierCy = Math.max(sunCy + sunOuterR, planetY + planetOuterR) + carrierR + 14;
    addCircle(carrierCx, carrierCy, carrierR, 'CUT');
    addCircle(carrierCx, carrierCy, boreR, 'CUT');
    addCircle(carrierCx, carrierCy, carrierOrbitR, 'SCORE');
    for (let p = 0; p < planetsCount; p++) {
      const pa = (p * 2 * Math.PI) / planetsCount;
      addCircle(
        carrierCx + carrierOrbitR * Math.cos(pa),
        carrierCy + carrierOrbitR * Math.sin(pa),
        boreR * 0.85,
        'CUT'
      );
    }
    addLabel(carrierCx, carrierCy + boreR + 5, `CARRIER (Orbit Ø${(carrierOrbitR * 2).toFixed(1)}mm)`);

    const totalW = Math.max(
      planetStartX + planetsCount * (planetOuterR * 2 + 10),
      carrierCx + carrierR + 10
    );
    const totalH = Math.max(ringCy + ringOuterR + 10, carrierCy + carrierR + 10);
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 ${totalW + 12} ${totalH + 12}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 2 + planetsCount + 1,
      cutPathLengthMm: Math.round(2 * Math.PI * (ringOuterR + ringPitchR * 1.4 + sunPitchR * 1.4 + planetsCount * planetPitchR * 1.4 + carrierR)),
    };
  }

  /**
   * 5. ISO 53 Linear Rack & Involute Pinion Pair
   */
  static generateRackAndPinionPair(params: Record<string, any>): EngineOutput {
    const m = Math.max(1.2, Number(params.module) || 3);
    const Zp = Math.max(10, Math.round(Number(params.pinionTeeth) || 16));
    const rackTeeth = Math.max(5, Math.round(Number(params.rackTeethCount) || 14));
    const rackBodyH = Math.max(10, Number(params.rackHeight) || 24);
    const alphaDeg = Math.max(14.5, Math.min(25, Number(params.pressureAngle) || 20));
    const alpha = (alphaDeg * Math.PI) / 180;
    const boreR = Math.max(1.5, (Number(params.boreDiameter) || 8) / 2);
    const mountHoles = Math.max(2, Math.min(8, Math.round(Number(params.mountHoles) || 3)));

    const pitch = Math.PI * m;
    const addendum = m;
    const dedendum = 1.25 * m;
    const toothDepth = addendum + dedendum;
    const slopeDX = toothDepth * Math.tan(alpha);
    const topLand = pitch * 0.5 - 2 * addendum * Math.tan(alpha);
    const bottomLand = Math.max(0.4, pitch - topLand - 2 * slopeDX);
    const rackTotalL = rackTeeth * pitch + pitch * 0.5;
    const rackTotalH = rackBodyH + toothDepth;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][], layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: pts, closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addCircle = (cx: number, cy: number, r: number, layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: this.circlePoints(cx, cy, r, 36), closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };

    // Part 1: Pinion Gear above the rack
    const pinionPitchR = (m * Zp) / 2;
    const pinionOuterR = pinionPitchR + m;
    const pinionCx = pinionOuterR + 6;
    const pinionCy = pinionOuterR + 6;
    addPoly(this.buildGearContourPoints(pinionCx, pinionCy, m, Zp, alphaDeg, false, 0.1), 'CUT');
    addCircle(pinionCx, pinionCy, boreR, 'CUT');
    addCircle(pinionCx, pinionCy, pinionPitchR, 'SCORE');
    svgBody += `<text x="${pinionCx.toFixed(1)}" y="${(pinionCy + boreR + 5).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">PINION Z=${Zp} (m=${m})</text>\n`;

    // Part 2: Linear Trapezoidal ISO 53 Rack below the pinion
    const rackOx = 6;
    const rackTopY = pinionCy + pinionOuterR + 12;
    const rackRootY = rackTopY + toothDepth;
    const rackBottomY = rackTopY + rackTotalH;

    const rackPts: [number, number][] = [[rackOx, rackRootY]];
    let curX = rackOx + pitch * 0.25;
    for (let i = 0; i < rackTeeth; i++) {
      rackPts.push([curX, rackRootY]);
      curX += slopeDX;
      rackPts.push([curX, rackTopY]);
      curX += topLand;
      rackPts.push([curX, rackTopY]);
      curX += slopeDX;
      rackPts.push([curX, rackRootY]);
      curX += bottomLand;
    }
    rackPts.push([rackOx + rackTotalL, rackRootY]);
    rackPts.push([rackOx + rackTotalL, rackBottomY]);
    rackPts.push([rackOx, rackBottomY]);
    addPoly(rackPts, 'CUT');

    // Rack mounting bolt holes along neutral axis
    const holeY = rackRootY + rackBodyH * 0.55;
    for (let h = 0; h < mountHoles; h++) {
      const hx = rackOx + ((h + 0.5) / mountHoles) * rackTotalL;
      addCircle(hx, holeY, 2.2, 'CUT');
    }
    svgBody += `<text x="${(rackOx + rackTotalL / 2).toFixed(1)}" y="${(rackBottomY - 4).toFixed(1)}" fill="#3b82f6" font-size="4" font-family="monospace" text-anchor="middle" data-layer="SCORE">ISO 53 RACK (L=${rackTotalL.toFixed(1)}mm | Pitch=${pitch.toFixed(2)}mm | α=${alphaDeg}°)</text>\n`;

    const totalW = Math.max(pinionCx + pinionOuterR + 10, rackOx + rackTotalL + 10);
    const totalH = rackBottomY + 10;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 ${totalW + 12} ${totalH + 12}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 2,
      cutPathLengthMm: Math.round(2 * Math.PI * pinionOuterR * 1.45 + rackTotalL * 2.6 + rackTotalH * 2),
    };
  }

  /**
   * 6. Geneva Intermittent Indexing Wheel & Drive Crank Rotor
   */
  static generateGenevaDriveMechanism(params: Record<string, any>): EngineOutput {
    const N = Math.max(4, Math.min(10, Math.round(Number(params.slotsCount) || 6)));
    const C = Math.max(45, Number(params.centerDistance) || 75);
    const pinR = Math.max(2, Number(params.pinRadius) || 4);
    const boreR = Math.max(2, (Number(params.shaftBore) || 8) / 2);
    const clearance = Math.max(0.1, Number(params.slotClearance) || 0.25);

    const halfBeta = Math.PI / N;
    const wheelR = C * Math.sin(halfBeta);
    const crankPinOrbitR = C * Math.cos(halfBeta);
    const maxSlotHalfW = Math.max(1.2, Math.min(wheelR * 0.42, wheelR * Math.sin(halfBeta) * 0.52));
    const slotHalfW = Math.min(pinR + clearance, maxSlotHalfW);
    const minSlotCenterRForNoOverlap = slotHalfW / Math.max(0.15, Math.sin(halfBeta)) + 1.2;
    const slotCenterMinR = Math.min(wheelR - slotHalfW - 2.5, Math.max(minSlotCenterRForNoOverlap, C - crankPinOrbitR));
    const maxSafeLockR = Math.max(8, C - slotCenterMinR - slotHalfW - 2);
    const lockRadius = Math.max(8, Math.min(C - wheelR * 0.72, maxSafeLockR));

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][], layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: pts, closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addCircle = (cx: number, cy: number, r: number, layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: this.circlePoints(cx, cy, r, 36), closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };

    // Part 1: Slotted Geneva Indexing Star Wheel
    const wCx = wheelR + 8;
    const wCy = wheelR + 8;
    const wheelPts: [number, number][] = [];
    const slotTipHalfAngle = Math.min(halfBeta * 0.72, Math.asin(Math.min(0.85, slotHalfW / wheelR)));
    const minRimR = Math.min(wheelR - 0.5, slotCenterMinR + slotHalfW + 0.8);
    // Exact radius along ray at angle `a` from wheel center clamped by the concave locking circle at `midAngle`
    const rimRadiusAt = (a: number, midAngle: number): number => {
      const b = C * Math.cos(a - midAngle);
      const disc = b * b - (C * C - lockRadius * lockRadius);
      if (disc > 0) {
        const rNear = b - Math.sqrt(disc);
        if (rNear > minRimR && rNear < wheelR) return rNear;
      }
      return wheelR;
    };

    for (let i = 0; i < N; i++) {
      const slotAngle = (i * 2 * Math.PI) / N;
      const prevSlotAngle = ((i - 1) * 2 * Math.PI) / N;
      const nextSlotAngle = ((i + 1) * 2 * Math.PI) / N;
      const prevMidAngle = (prevSlotAngle + slotAngle) * 0.5;
      const nextMidAngle = (slotAngle + nextSlotAngle) * 0.5;
      const ux = Math.cos(slotAngle);
      const uy = Math.sin(slotAngle);
      const nx = -uy;
      const ny = ux;

      // Left edge of radial slot from outer rim inward
      const leftLipAngle = slotAngle - slotTipHalfAngle;
      const leftLipR = rimRadiusAt(leftLipAngle, prevMidAngle);
      wheelPts.push([
        wCx + leftLipR * Math.cos(leftLipAngle),
        wCy + leftLipR * Math.sin(leftLipAngle),
      ]);
      wheelPts.push([
        wCx + slotCenterMinR * ux - slotHalfW * nx,
        wCy + slotCenterMinR * uy - slotHalfW * ny,
      ]);
      // Semi-circular slot bottom around (slotCenterMinR)
      for (let s = 1; s < 8; s++) {
        const phi = slotAngle - Math.PI / 2 - (s / 8) * Math.PI;
        wheelPts.push([
          wCx + slotCenterMinR * ux + slotHalfW * Math.cos(phi),
          wCy + slotCenterMinR * uy + slotHalfW * Math.sin(phi),
        ]);
      }
      // Right edge of radial slot back to outer rim
      wheelPts.push([
        wCx + slotCenterMinR * ux + slotHalfW * nx,
        wCy + slotCenterMinR * uy + slotHalfW * ny,
      ]);
      const rightLipAngle = slotAngle + slotTipHalfAngle;
      const rightLipR = rimRadiusAt(rightLipAngle, nextMidAngle);
      wheelPts.push([
        wCx + rightLipR * Math.cos(rightLipAngle),
        wCy + rightLipR * Math.sin(rightLipAngle),
      ]);

      // Concave locking scallop arc sampled strictly monotonically between slot i and slot i+1
      const scallopSteps = 12;
      for (let k = 1; k < scallopSteps; k++) {
        const t = k / scallopSteps;
        const a = slotAngle + slotTipHalfAngle + t * (2 * halfBeta - 2 * slotTipHalfAngle);
        const r = rimRadiusAt(a, nextMidAngle);
        wheelPts.push([wCx + r * Math.cos(a), wCy + r * Math.sin(a)]);
      }
    }

    addPoly(wheelPts, 'CUT');
    addCircle(wCx, wCy, boreR, 'CUT');
    svgBody += `<text x="${wCx.toFixed(1)}" y="${(wCy + boreR + 6).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">GENEVA WHEEL (${N}-Station | R=${wheelR.toFixed(1)}mm)</text>\n`;

    // Part 2: Drive Crank Disk with Pin Hole + Crescent Locking Disc
    const crankOuterR = crankPinOrbitR + pinR * 2.5 + 4;
    const cCx = wCx + wheelR + crankOuterR + 16;
    const cCy = wCy;
    addCircle(cCx, cCy, crankOuterR, 'CUT');
    addCircle(cCx, cCy, boreR, 'CUT');
    addCircle(cCx + crankPinOrbitR, cCy, pinR, 'CUT');
    addCircle(cCx, cCy, crankPinOrbitR, 'SCORE');
    svgBody += `<text x="${cCx.toFixed(1)}" y="${(cCy + boreR + 6).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">DRIVE CRANK (C=${C}mm)</text>\n`;

    const totalW = cCx + crankOuterR + 10;
    const totalH = Math.max(wheelR * 2, crankOuterR * 2) + 16;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 ${totalW + 12} ${totalH + 12}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 2,
      cutPathLengthMm: Math.round(2 * Math.PI * (wheelR * 1.65 + crankOuterR)),
    };
  }

  /**
   * 7. NEMA 17 / NEMA 23 / NEMA 34 Stepper Motor Mount Bracket & 90° Side Gussets
   */
  static generateNemaStepperBracket(params: Record<string, any>): EngineOutput {
    const stdStr = String(params.nemaStandard || 'NEMA 17');
    const isNema23 = stdStr.includes('23');
    const isNema34 = stdStr.includes('34');

    const frameSize = isNema34 ? 86.0 : isNema23 ? 57.2 : 42.3;
    const boltSpacing = isNema34 ? 69.6 : isNema23 ? 47.14 : 31.0;
    const pilotDia = isNema34 ? 73.0 : isNema23 ? 38.1 : 22.0;
    const boltDia = isNema34 ? 5.5 : isNema23 ? 5.0 : 3.2;

    const margin = Math.max(6, Number(params.plateMargin) || 12);
    const slotTravel = Math.max(0, Number(params.slotTravelMm) || 6);
    const t = Math.max(2, Number(params.thickness) || 4);
    const addGussets = params.addSideGussets !== 'لا';

    const plateW = frameSize + margin * 2 + slotTravel;
    const plateH = frameSize + margin * 2 + (addGussets ? t * 2 + 8 : 0);
    const cx = plateW / 2;
    const cy = plateH / 2;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][], layer: 'CUT' | 'SCORE' = 'CUT') => {
      dxfPaths.push({ layer, points: pts, closed: true });
      const stroke = layer === 'CUT' ? '#ef4444' : '#3b82f6';
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="${stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${layer}"/>\n`;
    };
    const addSlot = (scx: number, scy: number, travelX: number, radius: number) => {
      if (travelX <= 0.2) {
        const pts = this.circlePoints(scx, scy, radius, 28);
        addPoly(pts, 'CUT');
        return;
      }
      const halfL = travelX / 2;
      const pts: [number, number][] = [];
      for (let i = 0; i <= 12; i++) {
        const a = -Math.PI / 2 + (i / 12) * Math.PI;
        pts.push([scx + halfL + radius * Math.cos(a), scy + radius * Math.sin(a)]);
      }
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI / 2 + (i / 12) * Math.PI;
        pts.push([scx - halfL + radius * Math.cos(a), scy + radius * Math.sin(a)]);
      }
      addPoly(pts, 'CUT');
    };

    // Main Motor Faceplate
    addPoly(this.rectPoints(0, 0, plateW, plateH), 'CUT');
    // Motor outline score preview
    addPoly(this.rectPoints(cx - frameSize / 2, cy - frameSize / 2, frameSize, frameSize), 'SCORE');
    // Central Pilot Boss Slotted Cutout
    addSlot(cx, cy, slotTravel, pilotDia / 2 + 0.35);

    // 4 NEMA Mounting Bolt Slots
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        addSlot(cx + (sx * boltSpacing) / 2, cy + (sy * boltSpacing) / 2, slotTravel, boltDia / 2);
      }
    }

    // Mortise slots for 90° L-Bracket Base & Gussets
    const tabLen = plateH * 0.28;
    if (addGussets) {
      addPoly(this.rectPoints(margin * 0.45, cy - tabLen / 2, t, tabLen), 'CUT');
      addPoly(this.rectPoints(plateW - margin * 0.45 - t, cy - tabLen / 2, t, tabLen), 'CUT');
    }

    const nemaTitle = isNema34 ? 'NEMA 34' : isNema23 ? 'NEMA 23' : 'NEMA 17';
    svgBody += `<text x="${cx.toFixed(1)}" y="${(plateH - 4.5).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">${nemaTitle} MOUNT (${plateW.toFixed(1)}x${plateH.toFixed(1)}mm | PCD ${boltSpacing}mm)</text>\n`;

    let totalW = plateW;
    const totalH = plateH;

    // Add 2 Triangular 90-degree Reinforcement Gussets to the right
    if (addGussets) {
      const gussetW = frameSize * 0.85;
      const gussetH = plateH;
      for (let g = 0; g < 2; g++) {
        const gx = plateW + 12 + g * (gussetW + 10);
        const gPts: [number, number][] = [
          [gx, 0],
          [gx + gussetW * 0.3, 0],
          [gx + gussetW, gussetH - 12],
          [gx + gussetW, gussetH],
          [gx, gussetH],
          [gx, cy + tabLen / 2],
          [gx - t, cy + tabLen / 2],
          [gx - t, cy - tabLen / 2],
          [gx, cy - tabLen / 2],
        ];
        addPoly(gPts, 'CUT');
        svgBody += `<text x="${(gx + gussetW * 0.38).toFixed(1)}" y="${(gussetH - 6).toFixed(1)}" fill="#3b82f6" font-size="3.5" font-family="monospace" text-anchor="middle" data-layer="SCORE">GUSSET ${g + 1}</text>\n`;
      }
      totalW = plateW + 12 + (gussetW + 10) * 2;
    }

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: addGussets ? 3 : 1,
      cutPathLengthMm: Math.round((plateW + plateH) * 2 + Math.PI * pilotDia + (addGussets ? (plateH + frameSize) * 4 : 0)),
    };
  }

  /**
   * 8. DIN / ISO 7005 Standard Bolt-Circle Pipe & Shaft Coupling Flange
   */
  static generateIsoPipeFlange(params: Record<string, any>): EngineOutput {
    const od = Math.max(50, Number(params.outerDiameter) || 140);
    const id = Math.min(od - 20, Math.max(10, Number(params.innerBore) || 54));
    const pcd = Math.min(od - 12, Math.max(id + 12, Number(params.boltCircleDiameter) || 105));
    const bolts = Math.max(3, Math.min(20, Math.round(Number(params.boltCount) || 6)));
    const boltDia = Math.max(2.5, Number(params.boltHoleDiameter) || 10);
    const keywayW = Math.max(0, Number(params.keywayWidth) || 6);

    const R = od / 2;
    const rBore = id / 2;
    const rPcd = pcd / 2;
    const cx = R;
    const cy = R;

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';

    // Outer flange perimeter
    const outerPts = this.circlePoints(cx, cy, R, 64);
    dxfPaths.push({ layer: 'CUT', points: outerPts, closed: true });
    svgBody += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;

    // Inner bore with optional DIN 6885 Keyway slot
    if (keywayW > 0.5) {
      const keyDepth = Math.max(2, keywayW * 0.48);
      const halfAngle = Math.asin(Math.min(0.6, (keywayW / 2) / rBore));
      const borePts: [number, number][] = [];
      const steps = 48;
      // Start from right edge of top keyway (-PI/2 + halfAngle) clockwise around circle to (-PI/2 - halfAngle + 2*PI)
      const startA = -Math.PI / 2 + halfAngle;
      const endA = (3 * Math.PI) / 2 - halfAngle;
      for (let i = 0; i <= steps; i++) {
        const a = startA + (i / steps) * (endA - startA);
        borePts.push([cx + rBore * Math.cos(a), cy + rBore * Math.sin(a)]);
      }
      const keyTopY = cy - rBore * Math.cos(halfAngle) - keyDepth;
      borePts.push([cx - keywayW / 2, keyTopY]);
      borePts.push([cx + keywayW / 2, keyTopY]);
      dxfPaths.push({ layer: 'CUT', points: borePts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(borePts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    } else {
      dxfPaths.push({ layer: 'CUT', points: this.circlePoints(cx, cy, rBore, 48), closed: true });
      svgBody += `<circle cx="${cx}" cy="${cy}" r="${rBore}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    }

    // PCD Reference Score Circle & Center Crosshairs
    dxfPaths.push({ layer: 'SCORE', points: this.circlePoints(cx, cy, rPcd, 48), closed: true });
    svgBody += `<circle cx="${cx}" cy="${cy}" r="${rPcd}" fill="none" stroke="#3b82f6" stroke-width="0.35" stroke-dasharray="3,2" vector-effect="non-scaling-stroke" data-layer="SCORE"/>\n`;

    // Perimeter Bolt Holes
    for (let b = 0; b < bolts; b++) {
      const a = (b * 2 * Math.PI) / bolts - Math.PI / 2;
      const bx = cx + rPcd * Math.cos(a);
      const by = cy + rPcd * Math.sin(a);
      dxfPaths.push({ layer: 'CUT', points: this.circlePoints(bx, by, boltDia / 2, 28), closed: true });
      svgBody += `<circle cx="${bx.toFixed(2)}" cy="${by.toFixed(2)}" r="${(boltDia / 2).toFixed(2)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    }

    svgBody += `<text x="${cx}" y="${(cy + rBore + (rPcd - rBore) * 0.52).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">ISO 7005 FLANGE (OD ${od} | PCD ${pcd} | ${bolts}xØ${boltDia})</text>\n`;

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 ${od + 12} ${od + 12}" width="${od}mm" height="${od}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: od,
      heightMm: od,
      partsCount: 1,
      cutPathLengthMm: Math.round(Math.PI * (od + id + bolts * boltDia)),
    };
  }

  /**
   * 9. Ergonomic Press-Fit Ventilated Laptop Stand (2 Sloped A-Frame Legs + 2 Crossbars)
   */
  static generateLaptopErgonomicStand(params: Record<string, any>): EngineOutput {
    const W = Math.max(140, Number(params.width) || 230);
    const D = Math.max(140, Number(params.depth) || 220);
    const rearH = Math.max(70, Number(params.rearHeight) || 125);
    const lipH = Math.max(14, Number(params.frontLipHeight) || 22);
    const t = Math.max(3, Number(params.thickness) || 5);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const slotW = Math.max(1.5, t - kerf);
    const frontBaseH = Math.max(24, rearH * 0.28);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    const legSlot1X = D * 0.24;
    const legSlot2X = D * 0.78;
    const slopeAt = (x: number) => rearH - ((rearH - frontBaseH) * (D - x)) / D;

    // 2 Sloped Side A-Frame Legs with Top Crossbar Slots, Laptop Stopper Lip & Weight-Reduction Triangle Cutout
    for (let l = 0; l < 2; l++) {
      const ox = l * (D + 16);
      const oy = 0;
      const topYAt0 = oy + (rearH - frontBaseH);
      const ySlot1 = oy + rearH - slopeAt(legSlot1X);
      const ySlot2 = oy + rearH - slopeAt(legSlot2X);
      const slotDepth = Math.max(18, rearH * 0.22);

      const legPts: [number, number][] = [
        // Front stopper hook lip
        [ox, topYAt0 - lipH],
        [ox + 16, topYAt0 - lipH],
        [ox + 16, topYAt0],
        // Sloped laptop deck with Slot 1
        [ox + legSlot1X - slotW / 2, ySlot1],
        [ox + legSlot1X - slotW / 2, ySlot1 + slotDepth],
        [ox + legSlot1X + slotW / 2, ySlot1 + slotDepth],
        [ox + legSlot1X + slotW / 2, ySlot1],
        // Sloped deck to Slot 2
        [ox + legSlot2X - slotW / 2, ySlot2],
        [ox + legSlot2X - slotW / 2, ySlot2 + slotDepth * 1.2],
        [ox + legSlot2X + slotW / 2, ySlot2 + slotDepth * 1.2],
        [ox + legSlot2X + slotW / 2, ySlot2],
        // Rear peak and bottom base arch
        [ox + D, oy],
        [ox + D, oy + rearH],
        [ox + D - 35, oy + rearH],
        [ox + D - 45, oy + rearH - 14],
        [ox + 45, oy + rearH - 14],
        [ox + 35, oy + rearH],
        [ox, oy + rearH],
      ];
      addPoly(legPts);

      // Weight-reduction & cooling airflow triangular window inside leg
      const winPts: [number, number][] = [
        [ox + D * 0.34, oy + rearH - 28],
        [ox + D * 0.72, oy + rearH * 0.42],
        [ox + D * 0.72, oy + rearH - 28],
      ];
      addPoly(winPts);
      addLabel(ox + D * 0.55, oy + rearH - 20, `LAPTOP LEG ${l + 1} (${D}x${rearH}mm)`);
    }

    // 2 Interlocking Crossbeam Braces with Ventilation Cutouts & Cable Routing Notch
    const braceStartY = rearH + 18;
    const braceFullW = W + 28;
    const braceH = Math.max(36, rearH * 0.36);
    for (let b = 0; b < 2; b++) {
      const by = braceStartY + b * (braceH + 14);
      const slotDepth = braceH * 0.5;
      const leftSlotX = 14 + t / 2;
      const rightSlotX = braceFullW - 14 - t / 2;

      const bracePts: [number, number][] = [
        [0, by],
        [braceFullW, by],
        [braceFullW, by + braceH],
        [rightSlotX + slotW / 2, by + braceH],
        [rightSlotX + slotW / 2, by + braceH - slotDepth],
        [rightSlotX - slotW / 2, by + braceH - slotDepth],
        [rightSlotX - slotW / 2, by + braceH],
        [leftSlotX + slotW / 2, by + braceH],
        [leftSlotX + slotW / 2, by + braceH - slotDepth],
        [leftSlotX - slotW / 2, by + braceH - slotDepth],
        [leftSlotX - slotW / 2, by + braceH],
        [0, by + braceH],
      ];
      addPoly(bracePts);
      addLabel(braceFullW / 2, by + braceH * 0.35, b === 0 ? `FRONT CROSSBAR (${braceFullW}x${braceH.toFixed(0)}mm)` : `REAR CROSSBAR (${braceFullW}x${braceH.toFixed(0)}mm)`);
    }

    const totalW = Math.max(D * 2 + 16, braceFullW);
    const totalH = braceStartY + (braceH + 14) * 2;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 4,
      cutPathLengthMm: Math.round((D + rearH) * 6 + (braceFullW + braceH) * 4),
    };
  }

  /**
   * 10. Structural Honeycomb / Auxetic Re-Entrant Metamaterial / Aerospace IsoGrid Panel
   */
  static generateVoronoiCellularPanel(params: Record<string, any>): EngineOutput {
    const topo = String(params.cellTopology || 'Hexagonal');
    const W = Math.max(80, Number(params.width) || 240);
    const H = Math.max(80, Number(params.height) || 180);
    const cellSize = Math.max(14, Number(params.cellSize) || 28);
    const strut = Math.max(2, Number(params.strutWidth) || 4);
    const margin = Math.max(6, Number(params.frameMargin) || 12);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };

    // Outer Reinforced Frame + 4 Corner Mounting Holes
    addPoly(this.rectPoints(0, 0, W, H));
    const holeOff = margin * 0.5;
    for (const [hx, hy] of [
      [holeOff, holeOff],
      [W - holeOff, holeOff],
      [W - holeOff, H - holeOff],
      [holeOff, H - holeOff],
    ]) {
      const cPts = this.circlePoints(hx, hy, 2.2, 24);
      dxfPaths.push({ layer: 'CUT', points: cPts, closed: true });
      svgBody += `<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="2.2" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    }

    const innerX0 = margin;
    const innerY0 = margin;
    const innerX1 = W - margin;
    const innerY1 = H - margin;
    let cellsCount = 0;

    if (topo.includes('Auxetic')) {
      // Re-Entrant Auxetic Bowtie Lattice (Negative Poisson's Ratio Metamaterial)
      const pitchX = cellSize * 1.35;
      const pitchY = cellSize * 0.95;
      const cols = Math.max(2, Math.floor((innerX1 - innerX0) / pitchX));
      const rows = Math.max(2, Math.floor((innerY1 - innerY0) / pitchY));
      const actualW = cols * pitchX;
      const actualH = rows * pitchY;
      const startX = (W - actualW) / 2;
      const startY = (H - actualH) / 2;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = startX + (c + 0.5) * pitchX;
          const cy = startY + (r + 0.5) * pitchY;
          const hw = (pitchX - strut) * 0.46;
          const hh = (pitchY - strut) * 0.44;
          const waist = hw * 0.48;
          const bowPts: [number, number][] = [
            [cx - hw, cy - hh],
            [cx, cy - hh * 0.42],
            [cx + hw, cy - hh],
            [cx + waist, cy],
            [cx + hw, cy + hh],
            [cx, cy + hh * 0.42],
            [cx - hw, cy + hh],
            [cx - waist, cy],
          ];
          addPoly(bowPts);
          cellsCount++;
        }
      }
    } else if (topo.includes('IsoGrid')) {
      // Aerospace Triangular Truss IsoGrid
      const pitchX = cellSize;
      const pitchY = cellSize * 0.866;
      const cols = Math.max(2, Math.floor((innerX1 - innerX0) / pitchX));
      const rows = Math.max(2, Math.floor((innerY1 - innerY0) / pitchY));
      const startX = (W - cols * pitchX) / 2;
      const startY = (H - rows * pitchY) / 2;
      const inset = strut * 0.55;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x0 = startX + c * pitchX;
          const y0 = startY + r * pitchY;
          // Upward triangle cell
          const upTri: [number, number][] = [
            [x0 + inset * 1.4, y0 + pitchY - inset],
            [x0 + pitchX - inset * 1.4, y0 + pitchY - inset],
            [x0 + pitchX * 0.5, y0 + inset * 1.3],
          ];
          addPoly(upTri);
          cellsCount++;
          // Downward triangle cell if within bounds
          if (c < cols - 1) {
            const dnTri: [number, number][] = [
              [x0 + pitchX * 0.5 + inset * 1.2, y0 + inset],
              [x0 + pitchX * 1.5 - inset * 1.2, y0 + inset],
              [x0 + pitchX, y0 + pitchY - inset * 1.3],
            ];
            addPoly(dnTri);
            cellsCount++;
          }
        }
      }
    } else {
      // Standard Hexagonal Structural Honeycomb Core
      const R = cellSize * 0.5;
      const innerR = Math.max(3, R - strut * 0.55);
      const dx = R * 1.5;
      const dy = R * Math.sqrt(3);
      for (let col = 0; ; col++) {
        const cx = innerX0 + R + col * dx;
        if (cx + innerR > innerX1) break;
        const yShift = (col % 2) * (dy * 0.5);
        for (let row = 0; ; row++) {
          const cy = innerY0 + R + yShift + row * dy;
          if (cy + innerR > innerY1) break;
          if (cy - innerR < innerY0) continue;
          const hexPts: [number, number][] = [];
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3;
            hexPts.push([cx + innerR * Math.cos(a), cy + innerR * Math.sin(a)]);
          }
          addPoly(hexPts);
          cellsCount++;
        }
      }
    }

    svgBody += `<text x="${(W / 2).toFixed(1)}" y="${(H - margin * 0.35).toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" data-layer="SCORE">METAMATERIAL PANEL (${W}x${H}mm | ${cellsCount} Cells | Strut ${strut}mm)</text>\n`;

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${W + 16} ${H + 16}" width="${W}mm" height="${H}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: W,
      heightMm: H,
      partsCount: 1,
      cutPathLengthMm: Math.round((W + H) * 2 + cellsCount * cellSize * 2.8),
    };
  }

  /**
   * 11. 3D Interlocking Parametric Waffle Structural Grid (X-Ribs + Y-Ribs with Sinusoidal Canopy Profile)
   */
  static generateParametricWaffleGrid(params: Record<string, any>): EngineOutput {
    const spanX = Math.max(80, Number(params.spanX) || 200);
    const spanY = Math.max(80, Number(params.spanY) || 160);
    const baseH = Math.max(30, Number(params.baseHeight) || 50);
    const waveAmp = Math.max(0, Number(params.waveAmplitude) || 14);
    const nx = Math.max(2, Math.min(10, Math.round(Number(params.ribsXCount) || 4)));
    const ny = Math.max(2, Math.min(10, Math.round(Number(params.ribsYCount) || 4)));
    const t = Math.max(1.5, Number(params.thickness) || 3);
    const kerf = Math.max(0, Number(params.kerf) || 0.15);
    const slotW = Math.max(1.2, t - kerf);

    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    const addPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${this.pointsToSvgPath(pts, true)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/>\n`;
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="3.8" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // Parametric surface height field z(u, v) where u, v in [0, 1]
    const surfaceHeightAt = (u: number, v: number): number => {
      return baseH + waveAmp * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
    };

    const maxRibH = baseH + waveAmp;
    let curY = 0;

    // 1. Generate X-Ribs (length = spanX, top notches at Y-Rib intersections)
    for (let ix = 0; ix < nx; ix++) {
      const vNorm = (ix + 1) / (nx + 1);
      const pts: [number, number][] = [];
      const topYBase = curY + maxRibH;

      // Build top contour from x = 0 to spanX with top-down half-slots at each Y-Rib position
      let prevX = 0;
      const sampleTopSegment = (xStart: number, xEnd: number, steps = 8) => {
        for (let s = 0; s <= steps; s++) {
          const x = s === 0 ? xStart : s === steps ? xEnd : xStart + ((xEnd - xStart) * s) / steps;
          const h = surfaceHeightAt(x / spanX, vNorm);
          pts.push([x, topYBase - h]);
        }
      };

      for (let iy = 0; iy < ny; iy++) {
        const uNorm = (iy + 1) / (ny + 1);
        const slotCenterX = uNorm * spanX;
        const slotLeftX = slotCenterX - slotW / 2;
        const slotRightX = slotCenterX + slotW / 2;
        const hAtSlot = surfaceHeightAt(uNorm, vNorm);
        const slotMidY = topYBase - hAtSlot * 0.5;

        sampleTopSegment(prevX, slotLeftX, 5);
        pts.push([slotLeftX, slotMidY]);
        pts.push([slotRightX, slotMidY]);
        prevX = slotRightX;
      }
      sampleTopSegment(prevX, spanX, 5);

      pts.push([spanX, topYBase]);
      pts.push([0, topYBase]);
      addPoly(pts);
      addLabel(spanX / 2, topYBase - 6, `WAFFLE X-RIB X${ix + 1} (${spanX}mm | Slots: ${ny})`);
      curY += maxRibH + 10;
    }

    // 2. Generate Y-Ribs (length = spanY, bottom-up notches at X-Rib intersections)
    for (let iy = 0; iy < ny; iy++) {
      const uNorm = (iy + 1) / (ny + 1);
      const pts: [number, number][] = [];
      const topYBase = curY + maxRibH;

      // Smooth sinusoidal top wave along Y
      const stepsTop = 24;
      for (let s = 0; s <= stepsTop; s++) {
        const yPos = (spanY * s) / stepsTop;
        const h = surfaceHeightAt(uNorm, yPos / spanY);
        pts.push([yPos, topYBase - h]);
      }

      // Bottom edge from spanY back to 0 with bottom-up half-slots
      pts.push([spanY, topYBase]);
      for (let ix = nx - 1; ix >= 0; ix--) {
        const vNorm = (ix + 1) / (nx + 1);
        const slotCenterY = vNorm * spanY;
        const hAtSlot = surfaceHeightAt(uNorm, vNorm);
        const slotMidY = topYBase - hAtSlot * 0.5;

        pts.push([slotCenterY + slotW / 2, topYBase]);
        pts.push([slotCenterY + slotW / 2, slotMidY]);
        pts.push([slotCenterY - slotW / 2, slotMidY]);
        pts.push([slotCenterY - slotW / 2, topYBase]);
      }
      pts.push([0, topYBase]);
      addPoly(pts);
      addLabel(spanY / 2, topYBase - baseH * 0.72, `WAFFLE Y-RIB Y${iy + 1} (${spanY}mm | Slots: ${nx})`);
      curY += maxRibH + 10;
    }

    const totalW = Math.max(spanX, spanY) + 12;
    const totalH = curY;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${totalW + 16} ${totalH + 16}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: nx + ny,
      cutPathLengthMm: Math.round(nx * (spanX * 2.3 + maxRibH * 2) + ny * (spanY * 2.3 + maxRibH * 2)),
    };
  }
}


