import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { BoxMakerEngine } from './AxisLab_AllEngines';

export type UniversalRole =
  | 'bottom'
  | 'top'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'divider'
  | 'handle_pocket'
  | 'part';

export type KinematicRole = 'static' | 'lid' | 'drawer';

export interface UniversalPanelRecord {
  id: string;
  label: string;
  labelAr: string;
  role: UniversalRole;
  kinematicRole?: KinematicRole;
  drawerIndex?: number;
  group: THREE.Group;
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  basePos: THREE.Vector3;
  baseQuat?: THREE.Quaternion;
  explodeDir: THREE.Vector3;
  widthMm: number;
  heightMm: number;
  tabsX: number;
  tabsY: number;
  baseColorHex: number;
}

export interface Universal3DBuildContext {
  assemblyGroup: THREE.Group;
  panelRecords: UniversalPanelRecord[];
  disposableGeos: THREE.BufferGeometry[];
  disposableMats: THREE.Material[];
  isSoftwareGl: boolean;
  makeMaterials: (role: UniversalRole) => [THREE.Material, THREE.Material];
  getRoleColor: (role: UniversalRole) => number;
}

import {
  ASSEMBLED_BOX_TOOL_KEYS,
  isSpecializedAssembledBoxTool,
  type WorkspaceSheetItem3D,
} from './AxisLab_BoxToolConstants';
export {
  ASSEMBLED_BOX_TOOL_KEYS,
  isSpecializedAssembledBoxTool,
  type WorkspaceSheetItem3D,
};

function addRoundedRectHole2D(
  shape: THREE.Shape,
  cx: number,
  cy: number,
  w: number,
  h: number,
  radius: number
) {
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.max(0.15, Math.min(radius, hw * 0.9, hh * 0.9));
  const hole = new THREE.Path();
  hole.moveTo(cx - hw + r, cy - hh);
  hole.lineTo(cx + hw - r, cy - hh);
  hole.quadraticCurveTo(cx + hw, cy - hh, cx + hw, cy - hh + r);
  hole.lineTo(cx + hw, cy + hh - r);
  hole.quadraticCurveTo(cx + hw, cy + hh, cx + hw - r, cy + hh);
  hole.lineTo(cx - hw + r, cy + hh);
  hole.quadraticCurveTo(cx - hw, cy + hh, cx - hw, cy + hh - r);
  hole.lineTo(cx - hw, cy - hh + r);
  hole.quadraticCurveTo(cx - hw, cy - hh, cx - hw + r, cy - hh);
  shape.holes.push(hole);
}

function registerExtrudedPart(
  ctx: Universal3DBuildContext,
  opts: {
    id: string;
    label: string;
    labelAr: string;
    role: UniversalRole;
    kinematicRole?: KinematicRole;
    drawerIndex?: number;
    shape: THREE.Shape;
    depth: number;
    basePos: THREE.Vector3;
    rotEuler: THREE.Euler;
    explodeDir: THREE.Vector3;
    widthMm: number;
    heightMm: number;
    tabsX?: number;
    tabsY?: number;
    edgeColorHex?: number;
  }
) {
  const bevelAmt = Math.min(0.14, Math.max(0.06, opts.depth * 0.045));
  const geo = new THREE.ExtrudeGeometry(opts.shape, {
    depth: Math.max(0.5, opts.depth - bevelAmt * 2),
    bevelEnabled: true,
    bevelThickness: bevelAmt,
    bevelSize: bevelAmt,
    bevelOffset: -bevelAmt,
    bevelSegments: 1,
    curveSegments: 12,
  });
  geo.translate(0, 0, bevelAmt);
  geo.computeVertexNormals();
  ctx.disposableGeos.push(geo);

  const mats = ctx.makeMaterials(opts.role);
  const mesh = new THREE.Mesh(geo, mats);
  mesh.castShadow = !ctx.isSoftwareGl;
  mesh.receiveShadow = !ctx.isSoftwareGl;
  mesh.userData.panelId = opts.id;
  mesh.layers.enable(1);

  const edgesGeo = new THREE.EdgesGeometry(geo, 26);
  ctx.disposableGeos.push(edgesGeo);
  const edgesMat = new THREE.LineBasicMaterial({
    color: opts.edgeColorHex ?? 0x161b26,
    transparent: true,
    opacity: 0.5,
  });
  ctx.disposableMats.push(edgesMat);
  const edges = new THREE.LineSegments(edgesGeo, edgesMat);

  const group = new THREE.Group();
  group.position.copy(opts.basePos);
  group.rotation.copy(opts.rotEuler);
  group.add(mesh);
  group.add(edges);
  ctx.assemblyGroup.add(group);

  const resolvedKinRole: KinematicRole =
    opts.kinematicRole ?? (opts.role === 'top' ? 'lid' : 'static');

  ctx.panelRecords.push({
    id: opts.id,
    label: opts.label,
    labelAr: opts.labelAr,
    role: opts.role,
    kinematicRole: resolvedKinRole,
    drawerIndex: opts.drawerIndex,
    group,
    mesh,
    edges,
    basePos: opts.basePos.clone(),
    baseQuat: group.quaternion.clone(),
    explodeDir: opts.explodeDir.clone(),
    widthMm: Math.round(opts.widthMm),
    heightMm: Math.round(opts.heightMm),
    tabsX: opts.tabsX ?? 1,
    tabsY: opts.tabsY ?? 1,
    baseColorHex: ctx.getRoleColor(opts.role),
  });
}

function makeCenteredRectShape(w: number, h: number, cornerRadius = 0): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.max(0, Math.min(cornerRadius, hw * 0.9, hh * 0.9));
  if (r < 0.15) {
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    s.lineTo(hw, hh);
    s.lineTo(-hw, hh);
    s.closePath();
    return s;
  }
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function makeBottomAnchoredRectShape(w: number, h: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.closePath();
  return s;
}

function makeRegularPolygonShape(sides: number, radius: number, angleOffset = 0): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + angleOffset;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function addRegularPolygonHole(shape: THREE.Shape, sides: number, radius: number, angleOffset = 0) {
  if (radius < 4) return;
  const hole = new THREE.Path();
  for (let i = sides - 1; i >= 0; i--) {
    const a = (i / sides) * Math.PI * 2 + angleOffset;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === sides - 1) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  hole.closePath();
  shape.holes.push(hole);
}

/** Builds a polygonal side wall with integrated bottom interlocking comb tabs */
function makeTabbedPolygonalWallShape(width: number, height: number, thickness: number, tabCount = 3): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width / 2;
  const n = Math.max(1, tabCount);
  const segW = width / (n * 2 + 1);
  // Bottom edge with protruding laser tabs (y = 0 at base top, tabs drop down to y = -thickness)
  s.moveTo(-hw, 0);
  for (let i = 0; i < n; i++) {
    const x0 = -hw + (i * 2 + 1) * segW;
    const x1 = x0 + segW;
    s.lineTo(x0, 0);
    s.lineTo(x0, -thickness);
    s.lineTo(x1, -thickness);
    s.lineTo(x1, 0);
  }
  s.lineTo(hw, 0);
  s.lineTo(hw, height);
  s.lineTo(-hw, height);
  s.closePath();
  return s;
}

function panelPtsToVerticalShape(pts: [number, number][], ox: number, oy: number, w: number, h: number): THREE.Shape {
  const s = new THREE.Shape();
  pts.forEach(([px, py], idx) => {
    const sx = px - ox - w / 2;
    const sy = h - (py - oy);
    if (idx === 0) s.moveTo(sx, sy);
    else s.lineTo(sx, sy);
  });
  s.closePath();
  return s;
}

function panelPtsToInvertedVerticalShape(pts: [number, number][], ox: number, oy: number, w: number): THREE.Shape {
  const s = new THREE.Shape();
  pts.forEach(([px, py], idx) => {
    const sx = px - ox - w / 2;
    const sy = py - oy;
    if (idx === 0) s.moveTo(sx, sy);
    else s.lineTo(sx, sy);
  });
  s.closePath();
  return s;
}

function panelPtsToHorizontalShape(pts: [number, number][], ox: number, oy: number, w: number, h: number): THREE.Shape {
  const s = new THREE.Shape();
  pts.forEach(([px, py], idx) => {
    const sx = px - ox - w / 2;
    const sy = h / 2 - (py - oy);
    if (idx === 0) s.moveTo(sx, sy);
    else s.lineTo(sx, sy);
  });
  s.closePath();
  return s;
}

/**
 * Builds specialized real-time 3D assemblies for every non-standard Box & Enclosure generator
 * (Removable Lid, Sliding Lid, Electronics Enclosure, Tool Tote, Polygonal Box, Clamshell,
 * Multi-Drawer Cabinet, Slanted Display Bin, Interlocking Box Dividers).
 */
export function buildSpecializedBoxAssembly3D(
  toolKey: string,
  paramValues: Record<string, any>,
  ctx: Universal3DBuildContext
): { outerW: number; outerD: number; outerH: number; thickness: number; summaryText: string } | null {
  const W = Math.max(35, Math.min(420, Number(paramValues.width ?? paramValues.boxWidth ?? 150) || 150));
  const D = Math.max(35, Math.min(420, Number(paramValues.depth ?? paramValues.boxDepth ?? 100) || 100));
  const H = Math.max(20, Math.min(320, Number(paramValues.height ?? paramValues.boxHeight ?? 80) || 80));
  const t = Math.max(1.2, Math.min(10, Number(paramValues.thickness ?? 3) || 3));
  const kerf = Math.max(0, Math.min(0.6, Number(paramValues.kerf ?? 0.15) || 0.15));
  const fingerMode = String(paramValues.fingerMode ?? 'auto');

  if (toolKey === 'RemovableRimLidCover') {
    const rimH = Math.max(12, Math.min(90, Number(paramValues.rimHeight ?? 24) || 24));
    const clearance = Math.max(0, Math.min(3, Number(paramValues.lidClearance ?? 0.4) || 0.4));
    const lidW = W + 2 * (t + clearance);
    const lidD = D + 2 * (t + clearance);
    const built = BoxMakerEngine.buildBoxPanels(lidW, lidD, rimH, t, 14, kerf, false, { fingerMode });
    const baseRimH = Math.min(35, Math.max(16, rimH * 0.9));

    // Ghosted/lower box rim base to illustrate interlocking drop-fit clearance
    const baseWallShape = makeCenteredRectShape(W, D);
    addRoundedRectHole2D(baseWallShape, 0, 0, Math.max(10, W - 2 * t), Math.max(10, D - 2 * t), 0.2);
    registerExtrudedPart(ctx, {
      id: 'BOX_BASE_RIM',
      label: 'BOX BASE',
      labelAr: 'حافة جسم الصندوق (Reference Base)',
      role: 'bottom',
      shape: baseWallShape,
      depth: baseRimH,
      basePos: new THREE.Vector3(0, 0, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, -0.8, 0),
      widthMm: W,
      heightMm: D,
    });

    // Lid assembled upside-down cleanly over the box rim (inverted vertical shapes keep outward normals & exact bounds)
    const lidBaseY = Math.max(2, baseRimH - rimH + t + 3);
    for (const p of built.panels) {
      const key = p.label.toUpperCase();
      if (key === 'BOTTOM') {
        const capShape = panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h);
        registerExtrudedPart(ctx, {
          id: 'LID_CAP',
          label: 'LID TOP CAP',
          labelAr: 'سقف الغطاء العلوي (LID CAP)',
          role: 'top',
          kinematicRole: 'lid',
          shape: capShape,
          depth: t,
          basePos: new THREE.Vector3(0, lidBaseY + rimH - t, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: new THREE.Vector3(0, 1.5, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'FRONT' || key === 'BACK') {
        const s = panelPtsToInvertedVerticalShape(p.pts, p.ox, p.oy, p.w);
        const isFront = key === 'FRONT';
        registerExtrudedPart(ctx, {
          id: `LID_${key}`,
          label: `LID ${key} RIM`,
          labelAr: isFront ? 'حافة الغطاء الأمامية' : 'حافة الغطاء الخلفية',
          role: isFront ? 'front' : 'back',
          kinematicRole: 'lid',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(0, lidBaseY, isFront ? lidD / 2 - t : -lidD / 2),
          rotEuler: new THREE.Euler(0, 0, 0),
          explodeDir: new THREE.Vector3(0, 0.65, isFront ? 0.95 : -0.95),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'LEFT' || key === 'RIGHT') {
        const s = panelPtsToInvertedVerticalShape(p.pts, p.ox, p.oy, p.w);
        const isLeft = key === 'LEFT';
        registerExtrudedPart(ctx, {
          id: `LID_${key}`,
          label: `LID ${key} RIM`,
          labelAr: isLeft ? 'حافة الغطاء اليسرى' : 'حافة الغطاء اليمنى',
          role: isLeft ? 'left' : 'right',
          kinematicRole: 'lid',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(isLeft ? -lidW / 2 : lidW / 2 - t, lidBaseY, 0),
          rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
          explodeDir: new THREE.Vector3(isLeft ? -0.95 : 0.95, 0.65, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      }
    }

    // Inner interlocking alignment lip collar
    const lipW = Math.max(16, W - 2 * t - clearance * 2);
    const lipD = Math.max(16, D - 2 * t - clearance * 2);
    const lipShape = makeCenteredRectShape(lipW, lipD);
    if (lipW > 24 && lipD > 24) {
      addRoundedRectHole2D(lipShape, 0, 0, lipW - Math.max(10, t * 4), lipD - Math.max(10, t * 4), 3);
    }
    registerExtrudedPart(ctx, {
      id: 'INNER_RIM_LIP',
      label: 'INNER RIM LIP',
      labelAr: 'إطار التوجيه الداخلي (Interlocking Lip)',
      role: 'divider',
      kinematicRole: 'lid',
      shape: lipShape,
      depth: t,
      basePos: new THREE.Vector3(0, lidBaseY + rimH - 2 * t, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, 1.05, 0),
      widthMm: lipW,
      heightMm: lipD,
    });

    return {
      outerW: lidW,
      outerD: lidD,
      outerH: lidBaseY + rimH,
      thickness: t,
      summaryText: `غطاء بارامتري بحواف تعشيق (${Math.round(lidW)}×${Math.round(lidD)}×${Math.round(rimH)} مم)`,
    };
  }

  if (toolKey === 'PolygonalGiftBox') {
    const sides = Math.max(5, Math.min(12, Math.round(Number(paramValues.sides ?? 6) || 6)));
    const outerDiam = Math.max(50, Math.min(340, Number(paramValues.diameter ?? 130) || 130));
    const R = outerDiam / 2;
    const halfStep = Math.PI / sides;
    const apothem = R * Math.cos(halfStep);
    const outerEdgeLen = 2 * R * Math.sin(halfStep);
    // Slightly inset wall length so adjacent beveled walls meet cleanly at polygon corners without protruding
    const wallWidth = Math.max(10, 2 * (apothem - t * 0.5) * Math.tan(halfStep));
    const tabCount = Math.max(1, Math.min(4, Math.floor(wallWidth / 24)));

    // Base polygon (exact vertex angle a_i = i * 2PI / sides; after rotateX(-PI/2) -> world (cos a, 0, -sin a))
    const baseShape = makeRegularPolygonShape(sides, R, 0);
    registerExtrudedPart(ctx, {
      id: 'POLY_BASE',
      label: 'BASE',
      labelAr: `القاعدة المضلعة (${sides} أضلاع)`,
      role: 'bottom',
      shape: baseShape,
      depth: t,
      basePos: new THREE.Vector3(0, 0, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, -0.75, 0),
      widthMm: outerDiam,
      heightMm: outerDiam,
      tabsX: sides,
      tabsY: tabCount,
    });

    // N side walls precisely aligned flush with each polygon edge normal (nx = cos(aMid), nz = -sin(aMid))
    const wallH = Math.max(16, H - t);
    const wallShape = makeTabbedPolygonalWallShape(wallWidth, wallH, t, tabCount);
    const innerDist = Math.max(6, apothem - t);
    for (let i = 0; i < sides; i++) {
      const aMid = ((i + 0.5) / sides) * Math.PI * 2;
      const nx = Math.cos(aMid);
      const nz = -Math.sin(aMid);
      const rotY = Math.atan2(nx, nz);
      registerExtrudedPart(ctx, {
        id: `POLY_WALL_${i + 1}`,
        label: `SIDE ${i + 1}`,
        labelAr: `الجدار المضلع #${i + 1}`,
        role: i % 2 === 0 ? 'front' : 'left',
        shape: wallShape,
        depth: t,
        basePos: new THREE.Vector3(nx * innerDist, t, nz * innerDist),
        rotEuler: new THREE.Euler(0, rotY, 0),
        explodeDir: new THREE.Vector3(nx * 1.05, 0.08, nz * 1.05),
        widthMm: outerEdgeLen,
        heightMm: wallH,
        tabsX: tabCount,
        tabsY: 1,
      });
    }

    // Hollow inner alignment ring glued to underside of lid so it lifts/pivots cleanly with the lid!
    const ringOuterR = Math.max(14, (apothem - t - 0.35) / Math.cos(halfStep));
    const ringInnerR = Math.max(6, ringOuterR - Math.max(7, t * 2.8));
    const ringShape = makeRegularPolygonShape(sides, ringOuterR, 0);
    if (ringInnerR >= 6 && ringOuterR - ringInnerR >= 3) {
      addRegularPolygonHole(ringShape, sides, ringInnerR, 0);
    }
    registerExtrudedPart(ctx, {
      id: 'POLY_LID_RING',
      label: 'LID LOCK RING',
      labelAr: 'حلقة تثبيت الغطاء الداخلية',
      role: 'divider',
      kinematicRole: 'lid',
      shape: ringShape,
      depth: t,
      basePos: new THREE.Vector3(0, H - t, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, 0.95, 0),
      widthMm: ringOuterR * 2,
      heightMm: ringOuterR * 2,
      tabsX: sides,
      tabsY: 1,
    });

    // Matching Polygonal Lid Cap sitting flush directly atop the prism walls (y = H .. H + t)
    const lidR = R + t * 0.45;
    const lidShape = makeRegularPolygonShape(sides, lidR, 0);
    registerExtrudedPart(ctx, {
      id: 'POLY_LID',
      label: 'LID CAP',
      labelAr: `الغطاء العلوي (${sides} أضلاع)`,
      role: 'top',
      kinematicRole: 'lid',
      shape: lidShape,
      depth: t,
      basePos: new THREE.Vector3(0, H, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, 1.45, 0),
      widthMm: lidR * 2,
      heightMm: lidR * 2,
      tabsX: sides,
      tabsY: 1,
    });

    return {
      outerW: lidR * 2,
      outerD: lidR * 2,
      outerH: H + t,
      thickness: t,
      summaryText: `صندوق مضلع ${sides} أضلاع (${Math.round(outerDiam)}×${Math.round(H)} مم)`,
    };
  }

  if (toolKey === 'BoxDividers') {
    const rows = Math.max(2, Math.min(6, Math.round(Number(paramValues.rows ?? 3) || 3)));
    const cols = Math.max(2, Math.min(6, Math.round(Number(paramValues.cols ?? 3) || 3)));
    const xCount = cols - 1;
    const yCount = rows - 1;

    for (let i = 1; i <= xCount; i++) {
      const xPos = -W / 2 + (W / cols) * i - t / 2;
      const shape = makeBottomAnchoredRectShape(D, H);
      registerExtrudedPart(ctx, {
        id: `DIV_X_${i}`,
        label: `X-BLADE #${i}`,
        labelAr: `فاصل طولي #${i}`,
        role: 'left',
        shape,
        depth: t,
        basePos: new THREE.Vector3(xPos, 0, 0),
        rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
        explodeDir: new THREE.Vector3(0, 0.9 + i * 0.12, 0),
        widthMm: D,
        heightMm: H,
      });
    }

    for (let j = 1; j <= yCount; j++) {
      const zPos = -D / 2 + (D / rows) * j - t / 2;
      const shape = makeBottomAnchoredRectShape(W, H);
      registerExtrudedPart(ctx, {
        id: `DIV_Y_${j}`,
        label: `Y-BLADE #${j}`,
        labelAr: `فاصل عرضي #${j}`,
        role: 'front',
        shape,
        depth: t,
        basePos: new THREE.Vector3(0, 0, zPos),
        rotEuler: new THREE.Euler(0, 0, 0),
        explodeDir: new THREE.Vector3(0, -0.35 - j * 0.1, 0),
        widthMm: W,
        heightMm: H,
      });
    }

    return {
      outerW: W,
      outerD: D,
      outerH: H,
      thickness: t,
      summaryText: `شبكة فواصل متصالبة ${cols}×${rows} (${Math.round(W)}×${Math.round(D)}×${Math.round(H)} مم)`,
    };
  }

  if (toolKey === 'MultiDrawerCabinet') {
    const cols = Math.max(1, Math.min(4, Math.round(Number(paramValues.drawerCols ?? 2) || 2)));
    const rows = Math.max(2, Math.min(5, Math.round(Number(paramValues.drawerRows ?? 3) || 3)));
    const built = BoxMakerEngine.buildBoxPanels(W, D, H, t, 14, kerf, true, { fingerMode });

    // Outer cabinet shell (open front)
    for (const p of built.panels) {
      const key = p.label.toUpperCase();
      if (key === 'FRONT') continue;
      if (key === 'BOTTOM' || key === 'TOP') {
        const s = panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h);
        registerExtrudedPart(ctx, {
          id: `CAB_${key}`,
          label: `CABINET ${key}`,
          labelAr: key === 'TOP' ? 'سقف الخزانة' : 'قاعدة الخزانة',
          role: key === 'TOP' ? 'top' : 'bottom',
          kinematicRole: 'static',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(0, key === 'TOP' ? H - t : 0, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: new THREE.Vector3(0, key === 'TOP' ? 1.1 : -0.7, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'BACK') {
        const s = panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h);
        registerExtrudedPart(ctx, {
          id: 'CAB_BACK',
          label: 'CABINET BACK',
          labelAr: 'خلفية الخزانة',
          role: 'back',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(0, 0, -D / 2),
          rotEuler: new THREE.Euler(0, 0, 0),
          explodeDir: new THREE.Vector3(0, 0, -1),
          widthMm: p.w,
          heightMm: p.h,
        });
      } else if (key === 'LEFT' || key === 'RIGHT') {
        const s = panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h);
        registerExtrudedPart(ctx, {
          id: `CAB_${key}`,
          label: `CABINET ${key}`,
          labelAr: key === 'LEFT' ? 'الجانب الأيسر' : 'الجانب الأيمن',
          role: key === 'LEFT' ? 'left' : 'right',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(key === 'LEFT' ? -W / 2 : W / 2 - t, 0, 0),
          rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
          explodeDir: new THREE.Vector3(key === 'LEFT' ? -0.9 : 0.9, 0, 0),
          widthMm: p.w,
          heightMm: p.h,
        });
      }
    }

    // Internal shelves + vertical dividers + pull-out drawer fronts
    const innerW = W - 2 * t;
    const innerH = H - 2 * t;
    const cellW = innerW / cols;
    const cellH = innerH / rows;
    for (let r = 1; r < rows; r++) {
      const shelfS = makeCenteredRectShape(innerW, D - t);
      registerExtrudedPart(ctx, {
        id: `SHELF_${r}`,
        label: `SHELF #${r}`,
        labelAr: `رف داخلي #${r}`,
        role: 'divider',
        shape: shelfS,
        depth: t,
        basePos: new THREE.Vector3(0, t + r * cellH - t / 2, 0),
        rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
        explodeDir: new THREE.Vector3(0, 0, 0.4),
        widthMm: innerW,
        heightMm: D - t,
      });
    }
    for (let c = 1; c < cols; c++) {
      const divS = makeBottomAnchoredRectShape(D - t, innerH);
      registerExtrudedPart(ctx, {
        id: `COL_DIV_${c}`,
        label: `COL DIV #${c}`,
        labelAr: `فاصل عمودي #${c}`,
        role: 'divider',
        shape: divS,
        depth: t,
        basePos: new THREE.Vector3(-innerW / 2 + c * cellW - t / 2, t, 0),
        rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
        explodeDir: new THREE.Vector3(0, 0.35, 0),
        widthMm: D - t,
        heightMm: innerH,
      });
    }

    // Pull-out drawers (complete 5-sided 3D laser-cut drawer box: front + tray bottom + left/right sides + back!)
    let drawerCounter = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const dIdx = drawerCounter++;
        const dW = Math.max(14, cellW - 2.4);
        const dH = Math.max(12, cellH - 2.4);
        const dDepth = Math.max(20, D - t * 2.6);
        const dSideH = Math.max(8, dH * 0.78);
        const dCx = -innerW / 2 + (c + 0.5) * cellW;
        const dBaseY = t + r * cellH + 1.2;
        const slideVec = new THREE.Vector3(0, 0, 1.25 + r * 0.18);
        const frontShape = makeBottomAnchoredRectShape(dW, dH);
        const pullW = Math.min(dW * 0.44, 24);
        const pullH = Math.min(dH * 0.28, 7);
        if (pullW >= 8 && pullH >= 3) {
          addRoundedRectHole2D(frontShape, 0, dH * 0.65, pullW, pullH, pullH * 0.45);
        }
        registerExtrudedPart(ctx, {
          id: `DRAWER_${r + 1}_${c + 1}`,
          label: `DRAWER R${r + 1}C${c + 1}`,
          labelAr: `واجهة درج صف ${r + 1} عمود ${c + 1}`,
          role: 'handle_pocket',
          kinematicRole: 'drawer',
          drawerIndex: dIdx,
          shape: frontShape,
          depth: t,
          basePos: new THREE.Vector3(dCx, dBaseY, D / 2 - t),
          rotEuler: new THREE.Euler(0, 0, 0),
          explodeDir: slideVec,
          widthMm: dW,
          heightMm: dH,
        });
        const trayW = Math.max(10, dW - 1.4);
        const trayCenterZ = D / 2 - t - dDepth / 2;
        registerExtrudedPart(ctx, {
          id: `DRAWER_TRAY_${r + 1}_${c + 1}`,
          label: `TRAY R${r + 1}C${c + 1}`,
          labelAr: `قاعدة درج صف ${r + 1} عمود ${c + 1}`,
          role: 'bottom',
          kinematicRole: 'drawer',
          drawerIndex: dIdx,
          shape: makeCenteredRectShape(trayW, dDepth),
          depth: t,
          basePos: new THREE.Vector3(dCx, dBaseY, trayCenterZ),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: slideVec,
          widthMm: trayW,
          heightMm: dDepth,
        });
        const sideS = makeBottomAnchoredRectShape(dDepth, dSideH);
        registerExtrudedPart(ctx, {
          id: `DRAWER_L_${r + 1}_${c + 1}`,
          label: `DRAWER L R${r + 1}C${c + 1}`,
          labelAr: `جانب درج أيسر R${r + 1}C${c + 1}`,
          role: 'left',
          kinematicRole: 'drawer',
          drawerIndex: dIdx,
          shape: sideS,
          depth: t,
          basePos: new THREE.Vector3(dCx - trayW / 2, dBaseY, trayCenterZ),
          rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
          explodeDir: slideVec,
          widthMm: dDepth,
          heightMm: dSideH,
        });
        registerExtrudedPart(ctx, {
          id: `DRAWER_R_${r + 1}_${c + 1}`,
          label: `DRAWER R R${r + 1}C${c + 1}`,
          labelAr: `جانب درج أيمن R${r + 1}C${c + 1}`,
          role: 'right',
          kinematicRole: 'drawer',
          drawerIndex: dIdx,
          shape: sideS,
          depth: t,
          basePos: new THREE.Vector3(dCx + trayW / 2 - t, dBaseY, trayCenterZ),
          rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
          explodeDir: slideVec,
          widthMm: dDepth,
          heightMm: dSideH,
        });
        registerExtrudedPart(ctx, {
          id: `DRAWER_B_${r + 1}_${c + 1}`,
          label: `DRAWER BACK R${r + 1}C${c + 1}`,
          labelAr: `خلفية درج R${r + 1}C${c + 1}`,
          role: 'back',
          kinematicRole: 'drawer',
          drawerIndex: dIdx,
          shape: makeBottomAnchoredRectShape(Math.max(8, trayW - 2 * t), dSideH),
          depth: t,
          basePos: new THREE.Vector3(dCx, dBaseY, D / 2 - t - dDepth),
          rotEuler: new THREE.Euler(0, 0, 0),
          explodeDir: slideVec,
          widthMm: trayW - 2 * t,
          heightMm: dSideH,
        });
      }
    }

    return {
      outerW: W,
      outerD: D,
      outerH: H,
      thickness: t,
      summaryText: `خزانة أدراج ${cols}×${rows} (${Math.round(W)}×${Math.round(D)}×${Math.round(H)} مم)`,
    };
  }

  if (toolKey === 'SlantedDisplayBin') {
    const frontH = Math.max(15, Math.min(H * 0.8, Number(paramValues.frontHeight ?? H * 0.42) || H * 0.42));
    // Base + Tall Back + Low Front + 2 Slanted Trapezoid Sides (clean non-overlapping inset widths)
    const innerSpanW = Math.max(12, W - 2 * t);
    registerExtrudedPart(ctx, {
      id: 'BIN_BASE',
      label: 'BASE',
      labelAr: 'القاعدة',
      role: 'bottom',
      shape: makeCenteredRectShape(innerSpanW, Math.max(12, D - 2 * t)),
      depth: t,
      basePos: new THREE.Vector3(0, 0, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, -0.7, 0),
      widthMm: innerSpanW,
      heightMm: D - 2 * t,
    });
    registerExtrudedPart(ctx, {
      id: 'BIN_BACK',
      label: 'BACK WALL',
      labelAr: 'الظهر المرتفع',
      role: 'back',
      shape: makeBottomAnchoredRectShape(innerSpanW, H),
      depth: t,
      basePos: new THREE.Vector3(0, 0, -D / 2),
      rotEuler: new THREE.Euler(0, 0, 0),
      explodeDir: new THREE.Vector3(0, 0, -1),
      widthMm: innerSpanW,
      heightMm: H,
    });
    registerExtrudedPart(ctx, {
      id: 'BIN_FRONT',
      label: 'FRONT LIP',
      labelAr: 'الواجهة الأمامية المنخفضة',
      role: 'front',
      shape: makeBottomAnchoredRectShape(innerSpanW, frontH),
      depth: t,
      basePos: new THREE.Vector3(0, 0, D / 2 - t),
      rotEuler: new THREE.Euler(0, 0, 0),
      explodeDir: new THREE.Vector3(0, 0, 1),
      widthMm: innerSpanW,
      heightMm: frontH,
    });

    const sideShape = new THREE.Shape();
    // In LEFT/RIGHT local frame (rot Y = +PI/2): +X maps to -Z (back), -X maps to +Z (front)
    sideShape.moveTo(-D / 2, 0);
    sideShape.lineTo(D / 2, 0);
    sideShape.lineTo(D / 2, H);
    sideShape.lineTo(-D / 2, frontH);
    sideShape.closePath();

    registerExtrudedPart(ctx, {
      id: 'BIN_LEFT',
      label: 'LEFT SLANTED',
      labelAr: 'الجانب الأيسر المائل',
      role: 'left',
      shape: sideShape,
      depth: t,
      basePos: new THREE.Vector3(-W / 2, 0, 0),
      rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
      explodeDir: new THREE.Vector3(-1, 0, 0),
      widthMm: D,
      heightMm: H,
    });
    registerExtrudedPart(ctx, {
      id: 'BIN_RIGHT',
      label: 'RIGHT SLANTED',
      labelAr: 'الجانب الأيمن المائل',
      role: 'right',
      shape: sideShape,
      depth: t,
      basePos: new THREE.Vector3(W / 2 - t, 0, 0),
      rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
      explodeDir: new THREE.Vector3(1, 0, 0),
      widthMm: D,
      heightMm: H,
    });

    return {
      outerW: W,
      outerD: D,
      outerH: H,
      thickness: t,
      summaryText: `صندوق عرض مائل الواجهة (${Math.round(W)}×${Math.round(D)}×${Math.round(H)} مم)`,
    };
  }

  if (toolKey === 'SlidingLidDrawerBox' || toolKey === 'ElectronicsVentEnclosure' || toolKey === 'CantileverToolTray' || toolKey === 'HingedLivingHingeBox') {
    const isSliding = toolKey === 'SlidingLidDrawerBox';
    const isTote = toolKey === 'CantileverToolTray';
    const isElec = toolKey === 'ElectronicsVentEnclosure';
    const isClosed = !isTote;
    const built = BoxMakerEngine.buildBoxPanels(W, D, H, t, 14, kerf, isClosed, { fingerMode });

    for (const p of built.panels) {
      const key = p.label.toUpperCase();
      if (key === 'BOTTOM') {
        registerExtrudedPart(ctx, {
          id: 'BOTTOM',
          label: 'BOTTOM',
          labelAr: 'القاعدة',
          role: 'bottom',
          shape: panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h),
          depth: t,
          basePos: new THREE.Vector3(0, 0, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: new THREE.Vector3(0, -0.75, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'TOP') {
        const topShape = panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (isSliding && p.w > 30 && p.h > 30) {
          addRoundedRectHole2D(topShape, 0, -p.h * 0.34, Math.min(28, p.w * 0.25), 8, 4);
        }
        registerExtrudedPart(ctx, {
          id: 'TOP',
          label: isSliding ? 'SLIDING LID' : 'TOP',
          labelAr: isSliding ? 'الغطاء المنزلق (Sliding Lid)' : 'الغطاء العلوي',
          role: 'top',
          shape: topShape,
          depth: t,
          basePos: new THREE.Vector3(0, H - t, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: isSliding ? new THREE.Vector3(0, 0.25, 1.55) : new THREE.Vector3(0, 1.35, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'FRONT' || key === 'BACK') {
        const s = panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (isElec && key === 'BACK' && p.w > 30 && p.h > 24) {
          addRoundedRectHole2D(s, -p.w * 0.2, p.h * 0.45, 14, 10, 2);
          addRoundedRectHole2D(s, p.w * 0.2, p.h * 0.45, 12, 12, 6);
        }
        registerExtrudedPart(ctx, {
          id: key,
          label: key,
          labelAr: key === 'FRONT' ? 'الواجهة الأمامية' : 'الواجهة الخلفية',
          role: key === 'FRONT' ? 'front' : 'back',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(0, 0, key === 'FRONT' ? D / 2 - t : -D / 2),
          rotEuler: new THREE.Euler(0, 0, 0),
          explodeDir: new THREE.Vector3(0, 0, key === 'FRONT' ? 1 : -1),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'LEFT' || key === 'RIGHT') {
        const s = panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (isElec && p.w > 40 && p.h > 30) {
          for (let v = -1; v <= 1; v++) {
            addRoundedRectHole2D(s, 0, p.h * 0.52 + v * 6.5, Math.min(p.w * 0.55, 58), 2.8, 1.3);
          }
        }
        registerExtrudedPart(ctx, {
          id: key,
          label: key,
          labelAr: key === 'LEFT' ? 'الجانب الأيسر' : 'الجانب الأيمن',
          role: key === 'LEFT' ? 'left' : 'right',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(key === 'LEFT' ? -W / 2 : W / 2 - t, 0, 0),
          rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
          explodeDir: new THREE.Vector3(key === 'LEFT' ? -1 : 1, 0, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      }
    }

    if (isTote) {
      // Raised central handle bridge wall with ergonomic grip cutout
      const handleWallH = H * 1.65;
      const bridgeShape = makeBottomAnchoredRectShape(W - 2 * t, handleWallH);
      addRoundedRectHole2D(bridgeShape, 0, handleWallH * 0.82, Math.min(84, (W - 2 * t) * 0.52), 20, 10);
      registerExtrudedPart(ctx, {
        id: 'TOTE_HANDLE_WALL',
        label: 'HANDLE BRIDGE',
        labelAr: 'جسر المقبض العلوي',
        role: 'handle_pocket',
        shape: bridgeShape,
        depth: t,
        basePos: new THREE.Vector3(0, t, -t / 2),
        rotEuler: new THREE.Euler(0, 0, 0),
        explodeDir: new THREE.Vector3(0, 1.25, 0),
        widthMm: W - 2 * t,
        heightMm: handleWallH,
      });
    }

    return {
      outerW: W,
      outerD: D,
      outerH: isTote ? H * 1.65 : H,
      thickness: t,
      summaryText: `${Math.round(W)}×${Math.round(D)}×${Math.round(H)} مم (سماكة ${t} مم)`,
    };
  }

  if (toolKey === 'TissueDispenserBox') {
    const tW = Math.max(100, Number(paramValues.width) || 240);
    const tD = Math.max(70, Number(paramValues.depth) || 130);
    const tH = Math.max(55, Number(paramValues.height) || 95);
    const slotW = Math.max(40, Math.min(tW - 36, Number(paramValues.slotWidth) || Math.round(tW * 0.54)));
    const slotD = Math.max(16, Math.min(tD - 34, Number(paramValues.slotDepth) || 36));
    const refillStyle = String(paramValues.refillStyle || '');
    const built = BoxMakerEngine.buildBoxPanels(tW, tD, tH, t, 15, kerf, true, { fingerMode });

    for (const p of built.panels) {
      const key = p.label.toUpperCase();
      if (key === 'BOTTOM') {
        const s = panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (refillStyle.includes('منزلقة')) {
          const hPath = new THREE.Path();
          hPath.absarc(0, -p.h * 0.34, 9, 0, Math.PI * 2, true);
          s.holes.push(hPath);
        }
        registerExtrudedPart(ctx, {
          id: 'BOTTOM',
          label: 'BOTTOM',
          labelAr: 'قاعدة التعبئة السفلية',
          role: 'bottom',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(0, 0, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: new THREE.Vector3(0, -0.85, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'TOP') {
        const topShape = panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h);
        const ovalHole = new THREE.Path();
        ovalHole.absellipse(0, 0, slotW * 0.5, slotD * 0.5, 0, Math.PI * 2, true, 0);
        topShape.holes.push(ovalHole);
        registerExtrudedPart(ctx, {
          id: 'TOP',
          label: 'TISSUE TOP',
          labelAr: 'غطاء فتحة سحب المناديل',
          role: 'top',
          kinematicRole: 'lid',
          shape: topShape,
          depth: t,
          basePos: new THREE.Vector3(0, tH - t, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: new THREE.Vector3(0, 1.35, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'FRONT' || key === 'BACK') {
        registerExtrudedPart(ctx, {
          id: key,
          label: key,
          labelAr: key === 'FRONT' ? 'الواجهة الأمامية' : 'الواجهة الخلفية',
          role: key === 'FRONT' ? 'front' : 'back',
          shape: panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h),
          depth: t,
          basePos: new THREE.Vector3(0, 0, key === 'FRONT' ? tD / 2 - t : -tD / 2),
          rotEuler: new THREE.Euler(0, 0, 0),
          explodeDir: new THREE.Vector3(0, 0, key === 'FRONT' ? 1 : -1),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'LEFT' || key === 'RIGHT') {
        registerExtrudedPart(ctx, {
          id: key,
          label: key,
          labelAr: key === 'LEFT' ? 'الجانب الأيسر' : 'الجانب الأيمن',
          role: key === 'LEFT' ? 'left' : 'right',
          shape: panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h),
          depth: t,
          basePos: new THREE.Vector3(key === 'LEFT' ? -tW / 2 : tW / 2 - t, 0, 0),
          rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
          explodeDir: new THREE.Vector3(key === 'LEFT' ? -1 : 1, 0, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      }
    }

    return {
      outerW: tW,
      outerD: tD,
      outerH: tH,
      thickness: t,
      summaryText: `علبة مناديل بارامترية (${Math.round(tW)}×${Math.round(tD)}×${Math.round(tH)} مم)`,
    };
  }

  if (toolKey === 'BottleGiftBox') {
    const bW = Math.max(65, Number(paramValues.width) || 105);
    const bD = Math.max(65, Number(paramValues.depth) || 105);
    const bH = Math.max(150, Number(paramValues.height) || 310);
    const neckDiam = Math.max(22, Math.min(Math.min(bW, bD) - 22, Number(paramValues.neckCollarDiameter) || 38));
    const windowShape = String(paramValues.windowShape || 'قوس معماري');
    const topStyle = String(paramValues.topHandleMode || 'مقبض');
    const built = BoxMakerEngine.buildBoxPanels(bW, bD, bH, t, 18, kerf, true, { fingerMode });

    for (const p of built.panels) {
      const key = p.label.toUpperCase();
      if (key === 'BOTTOM') {
        registerExtrudedPart(ctx, {
          id: 'BOTTOM',
          label: 'BOTTOM',
          labelAr: 'القاعدة السفلية',
          role: 'bottom',
          shape: panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h),
          depth: t,
          basePos: new THREE.Vector3(0, 0, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: new THREE.Vector3(0, -0.75, 0),
          widthMm: p.w,
          heightMm: p.h,
        });
      } else if (key === 'TOP') {
        const s = panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (topStyle.includes('مقبض')) {
          addRoundedRectHole2D(s, 0, 0, Math.min(p.w * 0.58, 72), Math.min(20, p.h * 0.24), 9);
        }
        registerExtrudedPart(ctx, {
          id: 'TOP',
          label: 'TOP LID',
          labelAr: 'الغطاء العلوي بالمقبض',
          role: 'top',
          kinematicRole: 'lid',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(0, bH - t, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: new THREE.Vector3(0, 1.35, 0),
          widthMm: p.w,
          heightMm: p.h,
        });
      } else if (key === 'FRONT' || key === 'BACK') {
        const s = panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (key === 'FRONT' && !windowShape.includes('بدون')) {
          const winW = Math.max(28, p.w - Math.max(26, t * 8));
          const winH = Math.max(55, p.h * 0.58);
          addRoundedRectHole2D(s, 0, p.h * 0.5, winW, winH, windowShape.includes('قوس') ? winW * 0.48 : 10);
        }
        registerExtrudedPart(ctx, {
          id: key,
          label: key,
          labelAr: key === 'FRONT' ? 'واجهة نافذة العرض' : 'الواجهة الخلفية',
          role: key === 'FRONT' ? 'front' : 'back',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(0, 0, key === 'FRONT' ? bD / 2 - t : -bD / 2),
          rotEuler: new THREE.Euler(0, 0, 0),
          explodeDir: new THREE.Vector3(0, 0, key === 'FRONT' ? 1 : -1),
          widthMm: p.w,
          heightMm: p.h,
        });
      } else if (key === 'LEFT' || key === 'RIGHT') {
        registerExtrudedPart(ctx, {
          id: key,
          label: key,
          labelAr: key === 'LEFT' ? 'الجانب الأيسر' : 'الجانب الأيمن',
          role: key === 'LEFT' ? 'left' : 'right',
          shape: panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h),
          depth: t,
          basePos: new THREE.Vector3(key === 'LEFT' ? -bW / 2 : bW / 2 - t, 0, 0),
          rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
          explodeDir: new THREE.Vector3(key === 'LEFT' ? -1 : 1, 0, 0),
          widthMm: p.w,
          heightMm: p.h,
        });
      }
    }

    // Internal bottle-neck stabilizer collar plate at 72% height
    const collarShape = makeCenteredRectShape(Math.max(16, bW - 2 * t), Math.max(16, bD - 2 * t));
    const neckHole = new THREE.Path();
    neckHole.absarc(0, 0, neckDiam * 0.5, 0, Math.PI * 2, true);
    collarShape.holes.push(neckHole);
    registerExtrudedPart(ctx, {
      id: 'BOTTLE_NECK_COLLAR',
      label: 'NECK COLLAR',
      labelAr: `حلقة تثبيت عنق الزجاجة Ø${Math.round(neckDiam)}`,
      role: 'divider',
      shape: collarShape,
      depth: t,
      basePos: new THREE.Vector3(0, bH * 0.72, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, 0.7, 0.6),
      widthMm: bW - 2 * t,
      heightMm: bD - 2 * t,
    });

    return {
      outerW: bW,
      outerD: bD,
      outerH: bH,
      thickness: t,
      summaryText: `صندوق هدايا وزجاجات بنافذة عرض (${Math.round(bW)}×${Math.round(bD)}×${Math.round(bH)} مم)`,
    };
  }

  if (toolKey === 'DeskPenCaddyBox') {
    const cW = Math.max(100, Number(paramValues.width) || 210);
    const cD = Math.max(75, Number(paramValues.depth) || 120);
    const backH = Math.max(70, Number(paramValues.backHeight) || 115);
    const frontH = Math.max(30, Math.min(backH - 20, Number(paramValues.frontHeight) || 52));
    const tiers = Math.max(2, Math.min(3, Math.round(Number(paramValues.tiers) || 3)));
    const cols = Math.max(2, Math.min(5, Math.round(Number(paramValues.cols) || 3)));
    const innerW = Math.max(16, cW - 2 * t);
    const innerD = Math.max(16, cD - 2 * t);
    const stepD = innerD / tiers;
    const tierHeights: number[] = [];
    for (let i = 0; i < tiers; i++) {
      const frac = tiers === 1 ? 1 : i / (tiers - 1);
      tierHeights.push(backH - frac * (backH - frontH));
    }

    registerExtrudedPart(ctx, {
      id: 'CADDY_BASE',
      label: 'BASE',
      labelAr: 'قاعدة منظم الأقلام',
      role: 'bottom',
      shape: makeCenteredRectShape(cW, cD),
      depth: t,
      basePos: new THREE.Vector3(0, 0, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, -0.75, 0),
      widthMm: cW,
      heightMm: cD,
    });
    registerExtrudedPart(ctx, {
      id: 'CADDY_BACK',
      label: 'BACK WALL',
      labelAr: 'الجدار الخلفي',
      role: 'back',
      shape: makeBottomAnchoredRectShape(innerW, backH),
      depth: t,
      basePos: new THREE.Vector3(0, t, -cD / 2),
      rotEuler: new THREE.Euler(0, 0, 0),
      explodeDir: new THREE.Vector3(0, 0, -1),
      widthMm: innerW,
      heightMm: backH,
    });
    registerExtrudedPart(ctx, {
      id: 'CADDY_FRONT',
      label: 'FRONT WALL',
      labelAr: 'الجدار الأمامي',
      role: 'front',
      shape: makeBottomAnchoredRectShape(innerW, frontH),
      depth: t,
      basePos: new THREE.Vector3(0, t, cD / 2 - t),
      rotEuler: new THREE.Euler(0, 0, 0),
      explodeDir: new THREE.Vector3(0, 0, 1),
      widthMm: innerW,
      heightMm: frontH,
    });

    // Stepped side shape (in rotY = +PI/2 frame: +X -> -Z back, -X -> +Z front)
    const steppedSide = new THREE.Shape();
    steppedSide.moveTo(-cD / 2, 0);
    steppedSide.lineTo(cD / 2, 0);
    for (let i = 0; i < tiers; i++) {
      const zBack = cD / 2 - (i === 0 ? 0 : t + i * stepD);
      const zFront = cD / 2 - (i === tiers - 1 ? cD : t + (i + 1) * stepD);
      steppedSide.lineTo(zBack, tierHeights[i]);
      steppedSide.lineTo(zFront, tierHeights[i]);
    }
    steppedSide.closePath();

    registerExtrudedPart(ctx, {
      id: 'CADDY_LEFT',
      label: 'LEFT STEPPED',
      labelAr: 'الجانب الأيسر المتدرج',
      role: 'left',
      shape: steppedSide,
      depth: t,
      basePos: new THREE.Vector3(-cW / 2, t, 0),
      rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
      explodeDir: new THREE.Vector3(-1, 0, 0),
      widthMm: cD,
      heightMm: backH,
    });
    registerExtrudedPart(ctx, {
      id: 'CADDY_RIGHT',
      label: 'RIGHT STEPPED',
      labelAr: 'الجانب الأيمن المتدرج',
      role: 'right',
      shape: steppedSide,
      depth: t,
      basePos: new THREE.Vector3(cW / 2 - t, t, 0),
      rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
      explodeDir: new THREE.Vector3(1, 0, 0),
      widthMm: cD,
      heightMm: backH,
    });

    for (let i = 1; i < tiers; i++) {
      const zPos = -cD / 2 + t + i * stepD - t * 0.5;
      registerExtrudedPart(ctx, {
        id: `CADDY_TIER_${i}`,
        label: `TIER ${i}`,
        labelAr: `فاصل الطابق #${i}`,
        role: 'divider',
        shape: makeBottomAnchoredRectShape(innerW, tierHeights[i]),
        depth: t,
        basePos: new THREE.Vector3(0, t, zPos),
        rotEuler: new THREE.Euler(0, 0, 0),
        explodeDir: new THREE.Vector3(0, 0.7 + i * 0.15, 0),
        widthMm: innerW,
        heightMm: tierHeights[i],
      });
    }

    for (let c = 1; c < cols; c++) {
      const xPos = -cW / 2 + t + (c / cols) * innerW - t * 0.5;
      registerExtrudedPart(ctx, {
        id: `CADDY_COL_${c}`,
        label: `COL DIV ${c}`,
        labelAr: `فاصل خانة #${c}`,
        role: 'divider',
        shape: steppedSide,
        depth: t,
        basePos: new THREE.Vector3(xPos, t, 0),
        rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
        explodeDir: new THREE.Vector3(0, 1.0 + c * 0.12, 0),
        widthMm: cD,
        heightMm: backH,
      });
    }

    return {
      outerW: cW,
      outerD: cD,
      outerH: backH + t,
      thickness: t,
      summaryText: `منظم مكتب متدرج ${tiers} طوابق × ${cols} خانات (${Math.round(cW)}×${Math.round(cD)}×${Math.round(backH)} مم)`,
    };
  }

  if (toolKey === 'BookKeepsakeBox') {
    const bkW = Math.max(95, Number(paramValues.width) || 155);
    const bkD = Math.max(130, Number(paramValues.depth) || 215);
    const bkH = Math.max(28, Number(paramValues.height) || 46);
    const ov = Math.max(2, Number(paramValues.coverOverhang) || 5);
    const coverW = bkW + ov;
    const coverD = bkD + ov * 2;
    const innerH = Math.max(16, bkH - 2 * t);

    // Back (Bottom) Book Cover
    registerExtrudedPart(ctx, {
      id: 'BOOK_BACK_COVER',
      label: 'BACK COVER',
      labelAr: 'غلاف الكتاب السفلي',
      role: 'bottom',
      shape: makeCenteredRectShape(coverW, coverD),
      depth: t,
      basePos: new THREE.Vector3(ov * 0.5, 0, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, -0.75, 0),
      widthMm: coverW,
      heightMm: coverD,
    });

    // Front (Top) Book Cover (opens as hinged lid!)
    registerExtrudedPart(ctx, {
      id: 'BOOK_FRONT_COVER',
      label: 'FRONT COVER',
      labelAr: 'غلاف الكتاب العلوي (غطاء مفصلي)',
      role: 'top',
      kinematicRole: 'lid',
      shape: makeCenteredRectShape(coverW, coverD),
      depth: t,
      basePos: new THREE.Vector3(ov * 0.5, bkH - t, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, 1.35, 0),
      widthMm: coverW,
      heightMm: coverD,
    });

    // 3-sided inner page-block cavity walls
    registerExtrudedPart(ctx, {
      id: 'BOOK_FORE_EDGE',
      label: 'PAGE FORE-EDGE',
      labelAr: 'حافة الصفحات الأمامية',
      role: 'right',
      shape: makeBottomAnchoredRectShape(bkD, innerH),
      depth: t,
      basePos: new THREE.Vector3(bkW / 2 - t, t, 0),
      rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
      explodeDir: new THREE.Vector3(1, 0, 0),
      widthMm: bkD,
      heightMm: innerH,
    });
    registerExtrudedPart(ctx, {
      id: 'BOOK_TOP_PAGE_EDGE',
      label: 'TOP PAGE EDGE',
      labelAr: 'حافة الصفحات العلوية',
      role: 'back',
      shape: makeBottomAnchoredRectShape(bkW - t, innerH),
      depth: t,
      basePos: new THREE.Vector3(-t * 0.5, t, -bkD / 2),
      rotEuler: new THREE.Euler(0, 0, 0),
      explodeDir: new THREE.Vector3(0, 0, -1),
      widthMm: bkW - t,
      heightMm: innerH,
    });
    registerExtrudedPart(ctx, {
      id: 'BOOK_BOT_PAGE_EDGE',
      label: 'BOTTOM PAGE EDGE',
      labelAr: 'حافة الصفحات السفلية',
      role: 'front',
      shape: makeBottomAnchoredRectShape(bkW - t, innerH),
      depth: t,
      basePos: new THREE.Vector3(-t * 0.5, t, bkD / 2 - t),
      rotEuler: new THREE.Euler(0, 0, 0),
      explodeDir: new THREE.Vector3(0, 0, 1),
      widthMm: bkW - t,
      heightMm: innerH,
    });

    // Curved living-hinge book spine on the left (-X)
    const spineSegs = 7;
    const spineR = (bkH - t) * 0.5;
    const spineCy = bkH * 0.5;
    const spineCx = -bkW / 2;
    const slatArc = (Math.PI * spineR) / spineSegs;
    for (let s = 0; s < spineSegs; s++) {
      const a = Math.PI * 0.5 + ((s + 0.5) / spineSegs) * Math.PI;
      const sx = spineCx + spineR * Math.cos(a);
      const sy = spineCy + spineR * Math.sin(a);
      registerExtrudedPart(ctx, {
        id: `BOOK_SPINE_${s + 1}`,
        label: `SPINE SLAT ${s + 1}`,
        labelAr: `شريحة كعب المفصلة المرنة #${s + 1}`,
        role: 'left',
        shape: makeCenteredRectShape(coverD, Math.max(2.2, slatArc * 0.88)),
        depth: t,
        basePos: new THREE.Vector3(sx, sy, 0),
        rotEuler: new THREE.Euler(0, Math.PI / 2, a - Math.PI, 'YXZ'),
        explodeDir: new THREE.Vector3(-1.1, 0, 0),
        widthMm: coverD,
        heightMm: slatArc,
      });
    }

    return {
      outerW: coverW + spineR,
      outerD: coverD,
      outerH: bkH,
      thickness: t,
      summaryText: `صندوق كتاب بمفصلة مرنة (${Math.round(bkW)}×${Math.round(bkD)}×${Math.round(bkH)} مم)`,
    };
  }

  if (toolKey === 'PyramidGiftBox') {
    const sides = Math.max(4, Math.min(8, Math.round(Number(paramValues.sides) || 6)));
    const baseR = Math.max(35, Number(paramValues.baseRadius) || 72);
    const topR = Math.max(12, Math.min(baseR - 8, Number(paramValues.topRadius) || 34));
    const pH = Math.max(40, Number(paramValues.height) || 95);
    const halfStep = Math.PI / sides;
    const apothemBase = baseR * Math.cos(halfStep);
    const apothemTop = topR * Math.cos(halfStep);
    const baseSide = Math.max(12, 2 * (apothemBase - t * 0.45) * Math.tan(halfStep));
    const topSide = Math.max(8, 2 * (apothemTop - t * 0.45) * Math.tan(halfStep));
    const slantH = Math.hypot(pH, apothemBase - apothemTop);
    const tiltAngle = Math.atan2(apothemBase - apothemTop, pH);
    const windowCutout = String(paramValues.windowCutout || 'قوس');

    // Base Polygon
    registerExtrudedPart(ctx, {
      id: 'PYRAMID_BASE',
      label: 'BASE',
      labelAr: `قاعدة الهرم (${sides} أوجه)`,
      role: 'bottom',
      shape: makeRegularPolygonShape(sides, baseR, 0),
      depth: t,
      basePos: new THREE.Vector3(0, 0, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, -0.8, 0),
      widthMm: baseR * 2,
      heightMm: baseR * 2,
    });

    // Trapezoidal Faceted Side Shape
    const trapShape = new THREE.Shape();
    trapShape.moveTo(-baseSide * 0.5, 0);
    trapShape.lineTo(baseSide * 0.5, 0);
    trapShape.lineTo(topSide * 0.5, slantH);
    trapShape.lineTo(-topSide * 0.5, slantH);
    trapShape.closePath();

    const cutSize = Math.min(topSide * 0.62, slantH * 0.34);
    if (cutSize >= 10 && !windowCutout.includes('بدون')) {
      addRoundedRectHole2D(trapShape, 0, slantH * 0.44, cutSize * 0.85, cutSize * 1.1, cutSize * 0.4);
    }

    const baseDist = Math.max(8, apothemBase - t);
    for (let i = 0; i < sides; i++) {
      const aMid = ((i + 0.5) / sides) * Math.PI * 2;
      const nx = Math.cos(aMid);
      const nz = -Math.sin(aMid);
      const rotY = Math.atan2(nx, nz);
      registerExtrudedPart(ctx, {
        id: `PYRAMID_FACE_${i + 1}`,
        label: `FACE ${i + 1}`,
        labelAr: `الوجه الهرمي #${i + 1}`,
        role: i % 2 === 0 ? 'front' : 'left',
        shape: trapShape,
        depth: t,
        basePos: new THREE.Vector3(nx * baseDist, t, nz * baseDist),
        rotEuler: new THREE.Euler(-tiltAngle, rotY, 0, 'YXZ'),
        explodeDir: new THREE.Vector3(nx * 1.1, 0.25, nz * 1.1),
        widthMm: baseSide,
        heightMm: slantH,
      });
    }

    // Top Polygonal Cap Lid
    const capShape = makeRegularPolygonShape(sides, topR + 4, 0);
    if (paramValues.topFinialHole === 'نعم' || paramValues.topFinialHole === true || paramValues.topFinialHole === undefined) {
      const fh = new THREE.Path();
      fh.absarc(0, 0, 3.2, 0, Math.PI * 2, true);
      capShape.holes.push(fh);
    }
    registerExtrudedPart(ctx, {
      id: 'PYRAMID_TOP_CAP',
      label: 'TOP CAP',
      labelAr: 'الغطاء الهرمي العلوي',
      role: 'top',
      kinematicRole: 'lid',
      shape: capShape,
      depth: t,
      basePos: new THREE.Vector3(0, pH + t, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, 1.45, 0),
      widthMm: (topR + 4) * 2,
      heightMm: (topR + 4) * 2,
    });

    return {
      outerW: baseR * 2,
      outerD: baseR * 2,
      outerH: pH + 2 * t,
      thickness: t,
      summaryText: `صندوق هرمي مضلع ${sides} أوجه (قاعدة Ø${Math.round(baseR * 2)} × ارتفاع ${Math.round(pH)} مم)`,
    };
  }

  if (toolKey === 'SnapFitRelayEnclosure' || toolKey === 'TwoPartJewelryVaultBox' || toolKey === 'CableOrganizerDockBox') {
    const isRelay = toolKey === 'SnapFitRelayEnclosure';
    const isVault = toolKey === 'TwoPartJewelryVaultBox';
    const isCable = toolKey === 'CableOrganizerDockBox';
    const joinOpts = {
      fingerMode,
      fitTolerance: paramValues.fitTolerance,
      jointClearance: paramValues.jointClearance,
      kerfCompensationPercent: paramValues.kerfCompensationPercent,
      fingerDepthAllowance: paramValues.fingerDepthAllowance,
    };
    const built = BoxMakerEngine.buildBoxPanels(W, D, H, t, 14, kerf, !isCable, joinOpts);

    for (const p of built.panels) {
      const key = p.label.toUpperCase();
      if (key === 'BOTTOM') {
        const bottomShape = panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (isCable && p.w > 50 && p.h > 40) {
          for (let v = -1; v <= 1; v++) {
            addRoundedRectHole2D(bottomShape, 0, v * 12, Math.min(p.w * 0.5, 90), 3.4, 1.7);
          }
        }
        registerExtrudedPart(ctx, {
          id: 'BOTTOM',
          label: 'BOTTOM',
          labelAr: 'القاعدة',
          role: 'bottom',
          shape: bottomShape,
          depth: t,
          basePos: new THREE.Vector3(0, 0, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: new THREE.Vector3(0, -0.75, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'TOP') {
        const topShape = panelPtsToHorizontalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (isRelay && p.w > 40 && p.h > 35) {
          for (let v = -2; v <= 2; v++) {
            addRoundedRectHole2D(topShape, 0, v * 7.5, Math.min(p.w * 0.48, 72), 2.8, 1.4);
          }
        } else if (isVault && String(paramValues.lidWindowStyle || 'rounded') !== 'solid' && String(paramValues.lidWindowStyle || '') !== 'بدون') {
          const isOval = String(paramValues.lidWindowStyle || '').toLowerCase().includes('oval');
          const ww = Math.max(20, p.w - 38);
          const wh = Math.max(18, p.h - 36);
          addRoundedRectHole2D(topShape, 0, 0, ww, wh, isOval ? Math.min(ww, wh) * 0.48 : 8);
        }
        registerExtrudedPart(ctx, {
          id: 'TOP',
          label: 'TOP',
          labelAr: 'الغطاء العلوي',
          role: 'top',
          kinematicRole: 'lid',
          shape: topShape,
          depth: t,
          basePos: new THREE.Vector3(0, H - t, 0),
          rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
          explodeDir: new THREE.Vector3(0, 1.35, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'FRONT' || key === 'BACK') {
        const s = panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (isRelay && key === 'FRONT' && p.w > 40 && p.h > 24) {
          const gCount = Math.max(0, Math.min(6, Math.round(Number(paramValues.glandCount ?? 3))));
          const gDia = Math.max(6, Math.min(20, Number(paramValues.glandDiameter) || 12));
          for (let i = 0; i < gCount; i++) {
            const gx = gCount === 1 ? 0 : -p.w * 0.28 + (i / (gCount - 1)) * p.w * 0.56;
            const ch = new THREE.Path();
            ch.absarc(gx, p.h * 0.48, Math.min(gDia / 2, p.h * 0.28), 0, Math.PI * 2, true);
            s.holes.push(ch);
          }
        } else if (isRelay && key === 'BACK' && p.w > 40 && p.h > 24) {
          addRoundedRectHole2D(s, -p.w * 0.18, p.h * 0.48, 16, 10, 2);
          addRoundedRectHole2D(s, p.w * 0.18, p.h * 0.48, 12, 12, 6);
        } else if (isCable && key === 'FRONT' && p.w > 60 && p.h > 30) {
          addRoundedRectHole2D(s, 0, p.h * 0.72, Math.min(26, p.w * 0.2), 14, 5);
        }
        registerExtrudedPart(ctx, {
          id: key,
          label: key,
          labelAr: key === 'FRONT' ? 'الواجهة الأمامية' : 'الواجهة الخلفية',
          role: key === 'FRONT' ? 'front' : 'back',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(0, 0, key === 'FRONT' ? D / 2 - t : -D / 2),
          rotEuler: new THREE.Euler(0, 0, 0),
          explodeDir: new THREE.Vector3(0, 0, key === 'FRONT' ? 1 : -1),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      } else if (key === 'LEFT' || key === 'RIGHT') {
        const s = panelPtsToVerticalShape(p.pts, p.ox, p.oy, p.w, p.h);
        if (isCable && p.w > 40 && p.h > 30) {
          addRoundedRectHole2D(s, 0, p.h * 0.36, Math.min(36, p.w * 0.36), Math.min(22, p.h * 0.28), 6);
        }
        registerExtrudedPart(ctx, {
          id: key,
          label: key,
          labelAr: key === 'LEFT' ? 'الجانب الأيسر' : 'الجانب الأيمن',
          role: key === 'LEFT' ? 'left' : 'right',
          shape: s,
          depth: t,
          basePos: new THREE.Vector3(key === 'LEFT' ? -W / 2 : W / 2 - t, 0, 0),
          rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
          explodeDir: new THREE.Vector3(key === 'LEFT' ? -1 : 1, 0, 0),
          widthMm: p.w,
          heightMm: p.h,
          tabsX: p.tabsX,
          tabsY: p.tabsY,
        });
      }
    }

    if (isVault) {
      const trayClear = Math.max(0.2, Math.min(2.5, Number(paramValues.trayClearance) || 0.8));
      const trayRatio = Math.max(0.28, Math.min(0.55, Number(paramValues.trayHeightRatio) || 0.38));
      const trayW = Math.max(40, W - 2 * t - 2 * trayClear);
      const trayD = Math.max(30, D - 2 * t - 2 * trayClear);
      const trayH = Math.max(18, H * trayRatio);
      const trayY = H - t - trayH;
      const trayShape = makeCenteredRectShape(trayW, trayD, 3);
      registerExtrudedPart(ctx, {
        id: 'INNER_TRAY',
        label: 'INNER TRAY',
        labelAr: 'الصينية الداخلية',
        role: 'divider',
        shape: trayShape,
        depth: t,
        basePos: new THREE.Vector3(0, trayY, 0),
        rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
        explodeDir: new THREE.Vector3(0, 0.72, 0),
        widthMm: trayW,
        heightMm: trayD,
      });
    } else if (isCable) {
      const lidClear = Math.max(0.15, Math.min(2.0, Number(paramValues.lidClearance) || 0.45));
      const lidW = Math.max(40, W - 2 * t - 2 * lidClear);
      const lidD = Math.max(30, D - 2 * t - 2 * lidClear);
      const lidShape = makeCenteredRectShape(lidW, lidD, 4);
      const slotCount = Math.max(2, Math.min(8, Math.round(Number(paramValues.cableSlotCount ?? 4))));
      const slotW = Math.max(6, Math.min(20, Number(paramValues.cableSlotWidth) || 11));
      const slotSpan = Math.min(lidW * 0.74, slotCount * (slotW + 18));
      for (let i = 0; i < slotCount; i++) {
        const sx = slotCount === 1 ? 0 : -slotSpan / 2 + (i / (slotCount - 1)) * slotSpan;
        addRoundedRectHole2D(lidShape, sx, -lidD * 0.22, slotW, Math.min(26, lidD * 0.34), Math.min(slotW / 2, 5));
      }
      registerExtrudedPart(ctx, {
        id: 'SLOTTED_LID',
        label: 'SLOTTED LID',
        labelAr: 'غطاء الكوابل المثقب',
        role: 'top',
        kinematicRole: 'lid',
        shape: lidShape,
        depth: t,
        basePos: new THREE.Vector3(0, H - t, 0),
        rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
        explodeDir: new THREE.Vector3(0, 1.35, 0),
        widthMm: lidW,
        heightMm: lidD,
      });
    }

    const labelAr = isRelay
      ? 'علبة ريليه وإلكترونيات بتشبيك'
      : isVault
      ? 'صندوق مجوهرات بطبقتين وصينية'
      : 'منظم كوابل ومأخذ مكتبي';

    return {
      outerW: W,
      outerD: D,
      outerH: H,
      thickness: t,
      summaryText: `${labelAr} (${Math.round(W)} × ${Math.round(D)} × ${Math.round(H)} مم)`,
    };
  }

  if (toolKey === 'AngledInstrumentConsole') {
    const backH = Math.max(55, Number(paramValues.backHeight) || 95);
    const frontH = Math.max(24, Math.min(backH - 18, Number(paramValues.frontHeight) || 44));
    const slopeLen = Math.hypot(D - 2 * t, backH - frontH);
    const slopeAngle = Math.atan2(backH - frontH, Math.max(1, D - 2 * t));
    const hasDisplay =
      !String(paramValues.displayCutout || '').toLowerCase().includes('none') &&
      !String(paramValues.displayCutout || '').includes('بدون');

    registerExtrudedPart(ctx, {
      id: 'CONSOLE_BASE',
      label: 'BASE',
      labelAr: 'القاعدة',
      role: 'bottom',
      shape: makeCenteredRectShape(W, D),
      depth: t,
      basePos: new THREE.Vector3(0, 0, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
      explodeDir: new THREE.Vector3(0, -0.75, 0),
      widthMm: W,
      heightMm: D,
    });

    registerExtrudedPart(ctx, {
      id: 'CONSOLE_BACK',
      label: 'BACK WALL',
      labelAr: 'الجدار الخلفي',
      role: 'back',
      shape: makeBottomAnchoredRectShape(W, backH),
      depth: t,
      basePos: new THREE.Vector3(0, 0, -D / 2),
      rotEuler: new THREE.Euler(0, 0, 0),
      explodeDir: new THREE.Vector3(0, 0, -1),
      widthMm: W,
      heightMm: backH,
    });

    registerExtrudedPart(ctx, {
      id: 'CONSOLE_FRONT',
      label: 'FRONT WALL',
      labelAr: 'الجدار الأمامي',
      role: 'front',
      shape: makeBottomAnchoredRectShape(W, frontH),
      depth: t,
      basePos: new THREE.Vector3(0, 0, D / 2 - t),
      rotEuler: new THREE.Euler(0, 0, 0),
      explodeDir: new THREE.Vector3(0, 0, 1),
      widthMm: W,
      heightMm: frontH,
    });

    for (const side of ['LEFT', 'RIGHT'] as const) {
      const trap = new THREE.Shape();
      trap.moveTo(-D / 2, 0);
      trap.lineTo(D / 2, 0);
      trap.lineTo(D / 2, backH);
      trap.lineTo(-D / 2, frontH);
      trap.closePath();
      registerExtrudedPart(ctx, {
        id: `CONSOLE_${side}`,
        label: `${side} WALL`,
        labelAr: side === 'LEFT' ? 'الجانب الأيسر' : 'الجانب الأيمن',
        role: side === 'LEFT' ? 'left' : 'right',
        shape: trap,
        depth: t,
        basePos: new THREE.Vector3(side === 'LEFT' ? -W / 2 : W / 2 - t, 0, 0),
        rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
        explodeDir: new THREE.Vector3(side === 'LEFT' ? -1 : 1, 0, 0),
        widthMm: D,
        heightMm: backH,
      });
    }

    const faceShape = makeCenteredRectShape(W, slopeLen, 2);
    if (hasDisplay && W > 60 && slopeLen > 45) {
      addRoundedRectHole2D(faceShape, 0, slopeLen * 0.16, Math.min(W * 0.56, 98), Math.min(slopeLen * 0.34, 42), 3);
    }
    const dialCount = Math.max(0, Math.min(8, Math.round(Number(paramValues.dialCount ?? 3))));
    for (let i = 0; i < dialCount; i++) {
      const dx = dialCount === 1 ? 0 : -W * 0.28 + (i / (dialCount - 1)) * W * 0.56;
      const dh = new THREE.Path();
      dh.absarc(dx, -slopeLen * 0.18, 5, 0, Math.PI * 2, true);
      faceShape.holes.push(dh);
    }
    registerExtrudedPart(ctx, {
      id: 'CONSOLE_FACE',
      label: 'CONTROL FACE',
      labelAr: 'واجهة التحكم المائلة',
      role: 'top',
      kinematicRole: 'lid',
      shape: faceShape,
      depth: t,
      basePos: new THREE.Vector3(0, (backH + frontH) * 0.5, 0),
      rotEuler: new THREE.Euler(-Math.PI / 2 + slopeAngle, 0, 0),
      explodeDir: new THREE.Vector3(0, 1.25, 0.55),
      widthMm: W,
      heightMm: slopeLen,
    });

    return {
      outerW: W,
      outerD: D,
      outerH: backH,
      thickness: t,
      summaryText: `كونسول أجهزة مائل (${Math.round(W)} × ${Math.round(D)} × ${Math.round(frontH)}/${Math.round(backH)} مم)`,
    };
  }

  return null;
}

// ---------- Universal SVG / CAD / Imported File to 3D Extruded Mesh Engine ----------

interface ParsedSvgPolygon {
  pts: THREE.Vector2[];
  areaAbs: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
}

function signedArea2D(pts: THREE.Vector2[]): number {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    a += p1.x * p2.y - p2.x * p1.y;
  }
  return a * 0.5;
}

function pointInPolygon2D(px: number, py: number, poly: THREE.Vector2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function classifySvgPathLayer(userData: any): 'CUT' | 'SCORE' | 'ENGRAVE' {
  const node = userData?.node as Element | undefined;
  const style = userData?.style || {};
  const dataLayer = String(node?.getAttribute?.('data-layer') || '').toUpperCase();
  if (dataLayer === 'SCORE' || dataLayer === 'GUIDE') return 'SCORE';
  if (dataLayer === 'ENGRAVE') return 'ENGRAVE';
  if (dataLayer === 'CUT') return 'CUT';

  const cls = String(node?.getAttribute?.('class') || '').toLowerCase();
  if (cls.includes('score')) return 'SCORE';
  if (cls.includes('engrave')) return 'ENGRAVE';

  const stroke = String(style.stroke || node?.getAttribute?.('stroke') || '').toLowerCase();
  const fill = String(style.fill || node?.getAttribute?.('fill') || '').toLowerCase();
  if (
    stroke.includes('3b82f6') ||
    stroke.includes('0ea5e9') ||
    stroke.includes('10b981') ||
    stroke.includes('0000ff') ||
    stroke.includes('blue')
  ) {
    return 'SCORE';
  }
  if (
    stroke.includes('f59e0b') ||
    stroke.includes('eab308') ||
    stroke.includes('000000') ||
    (fill && fill !== 'none' && fill !== 'transparent' && !stroke)
  ) {
    return 'ENGRAVE';
  }
  return 'CUT';
}

function parseViewBoxDims(svg: string, fallbackW: number, fallbackH: number): { vbX: number; vbY: number; vbW: number; vbH: number } {
  const vbMatch = svg.match(/viewBox\s*=\s*["']\s*([-\d.eE+]+)[\s,]+([-\d.eE+]+)[\s,]+([-\d.eE+]+)[\s,]+([-\d.eE+]+)\s*["']/i);
  if (vbMatch) {
    const vbX = parseFloat(vbMatch[1]);
    const vbY = parseFloat(vbMatch[2]);
    const vbW = parseFloat(vbMatch[3]);
    const vbH = parseFloat(vbMatch[4]);
    if (Number.isFinite(vbW) && Number.isFinite(vbH) && vbW > 0.1 && vbH > 0.1) {
      return { vbX, vbY, vbW, vbH };
    }
  }
  return { vbX: 0, vbY: 0, vbW: Math.max(10, fallbackW), vbH: Math.max(10, fallbackH) };
}

/**
 * Converts ANY SVG vector document (generated tool output, imported DXF/CAD/SVG, traced PNG/JPEG,
 * or archived file) into real 3D extruded laser-cut solids with punched holes & engraved surface markings.
 */
export function buildUniversalSvgExtruded3D(
  items: WorkspaceSheetItem3D[],
  ctx: Universal3DBuildContext,
  options: {
    overrideThicknessMm?: number;
    stackLayers?: boolean;
    sheetMode?: boolean;
  } = {}
): {
  outerW: number;
  outerD: number;
  outerH: number;
  partsCount: number;
  holesCount: number;
  engraveSegmentsCount: number;
} {
  const loader = new SVGLoader();
  let totalParts = 0;
  let totalHoles = 0;
  let totalEngraveSegs = 0;

  let globalMinX = Infinity;
  let globalMaxX = -Infinity;
  let globalMinZ = Infinity;
  let globalMaxZ = -Infinity;
  let maxY = 4;

  const isSheet = Boolean(options.sheetMode && items.length > 1);

  // Pre-compute overall sheet center so multi-item workspace sheets center cleanly at (0, 0, 0)
  let sheetCenterX = 0;
  let sheetCenterY = 0;
  if (isSheet) {
    let minIx = Infinity;
    let maxIx = -Infinity;
    let minIy = Infinity;
    let maxIy = -Infinity;
    for (const it of items) {
      const w = Math.max(10, it.widthMm * Math.abs(it.scaleX || 1));
      const h = Math.max(10, it.heightMm * Math.abs(it.scaleY || 1));
      minIx = Math.min(minIx, it.x - w * 0.5);
      maxIx = Math.max(maxIx, it.x + w * 0.5);
      minIy = Math.min(minIy, it.y - h * 0.5);
      maxIy = Math.max(maxIy, it.y + h * 0.5);
    }
    if (Number.isFinite(minIx)) {
      sheetCenterX = (minIx + maxIx) * 0.5;
      sheetCenterY = (minIy + maxIy) * 0.5;
    }
  }

  items.forEach((item, itemIdx) => {
    if (!item.svg || !item.svg.trim()) return;
    const t = Math.max(
      0.8,
      Math.min(18, Number(options.overrideThicknessMm ?? item.thicknessMm ?? 3) || 3)
    );
    const targetW = Math.max(10, item.widthMm * Math.abs(item.scaleX || 1));
    const targetH = Math.max(10, item.heightMm * Math.abs(item.scaleY || 1));
    const vb = parseViewBoxDims(item.svg, targetW, targetH);

    let parsed: ReturnType<SVGLoader['parse']>;
    try {
      parsed = loader.parse(item.svg);
    } catch {
      return;
    }

    const closedCutPolys: ParsedSvgPolygon[] = [];
    const openCutSegments: number[] = [];
    const scoreSegments: number[] = [];
    const engraveSegments: number[] = [];

    const scaleX = targetW / vb.vbW;
    const scaleY = targetH / vb.vbH;
    const avgScale = (scaleX + scaleY) * 0.5;

    let rawMinX = Infinity;
    let rawMaxX = -Infinity;
    let rawMinY = Infinity;
    let rawMaxY = -Infinity;

    const MAX_POLYS_PER_ITEM = isSheet ? 95 : 220;
    const MAX_LINE_SEGS = 12000;

    for (const shapePath of parsed.paths) {
      const layer = classifySvgPathLayer(shapePath.userData);
      for (const subPath of shapePath.subPaths) {
        const divisions = subPath.curves.length > 40 ? 4 : subPath.curves.length > 14 ? 6 : 10;
        const rawPts = subPath.getPoints(divisions);
        if (!rawPts || rawPts.length < 2) continue;

        const mapped: THREE.Vector2[] = [];
        for (const p of rawPts) {
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
          const mx = (p.x - vb.vbX) * scaleX;
          const my = (p.y - vb.vbY) * scaleY;
          if (mapped.length > 0) {
            const prev = mapped[mapped.length - 1];
            if (Math.hypot(mx - prev.x, my - prev.y) < 0.04) continue;
          }
          mapped.push(new THREE.Vector2(mx, my));
          if (mx < rawMinX) rawMinX = mx;
          if (mx > rawMaxX) rawMaxX = mx;
          if (my < rawMinY) rawMinY = my;
          if (my > rawMaxY) rawMaxY = my;
        }
        if (mapped.length < 2) continue;

        const first = mapped[0];
        const last = mapped[mapped.length - 1];
        const closeTol = Math.max(0.45, avgScale * 0.75);
        const isClosed =
          mapped.length >= 3 &&
          (subPath.autoClose || Math.hypot(first.x - last.x, first.y - last.y) <= closeTol);

        if (layer === 'CUT' && isClosed && closedCutPolys.length < MAX_POLYS_PER_ITEM) {
          if (Math.hypot(first.x - last.x, first.y - last.y) < 0.05) {
            mapped.pop();
          }
          if (mapped.length >= 3) {
            const area = Math.abs(signedArea2D(mapped));
            if (area >= 0.35) {
              let minX = Infinity;
              let maxX = -Infinity;
              let minY = Infinity;
              let maxY2 = -Infinity;
              for (const pt of mapped) {
                if (pt.x < minX) minX = pt.x;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.y > maxY2) maxY2 = pt.y;
              }
              closedCutPolys.push({
                pts: mapped,
                areaAbs: area,
                minX,
                maxX,
                minY,
                maxY: maxY2,
                cx: (minX + maxX) * 0.5,
                cy: (minY + maxY2) * 0.5,
              });
            }
          }
        } else {
          // Record open CUT kerf slits, SCORE paths, or ENGRAVE paths as crisp 3D surface line segments
          const bucket =
            layer === 'SCORE'
              ? scoreSegments
              : layer === 'ENGRAVE'
              ? engraveSegments
              : openCutSegments;
          if (bucket.length < MAX_LINE_SEGS * 6) {
            const segCount = isClosed ? mapped.length : mapped.length - 1;
            for (let i = 0; i < segCount; i++) {
              const a = mapped[i];
              const b = mapped[(i + 1) % mapped.length];
              bucket.push(a.x, a.y, 0, b.x, b.y, 0);
            }
          }
        }
      }
    }

    // Fallback: if an imported SVG/image only had ENGRAVE/SCORE strokes with zero closed CUT outer boundary,
    // synthesize a clean backing plaque rectangle so the engraved artwork sits visibly on a real 3D board!
    if (closedCutPolys.length === 0 && Number.isFinite(rawMinX) && rawMaxX > rawMinX + 1) {
      const pad = 4;
      const bMinX = rawMinX - pad;
      const bMaxX = rawMaxX + pad;
      const bMinY = rawMinY - pad;
      const bMaxY = rawMaxY + pad;
      closedCutPolys.push({
        pts: [
          new THREE.Vector2(bMinX, bMinY),
          new THREE.Vector2(bMaxX, bMinY),
          new THREE.Vector2(bMaxX, bMaxY),
          new THREE.Vector2(bMinX, bMaxY),
        ],
        areaAbs: (bMaxX - bMinX) * (bMaxY - bMinY),
        minX: bMinX,
        maxX: bMaxX,
        minY: bMinY,
        maxY: bMaxY,
        cx: (bMinX + bMaxX) * 0.5,
        cy: (bMinY + bMaxY) * 0.5,
      });
    }

    if (closedCutPolys.length === 0) return;

    const itemCenterX = Number.isFinite(rawMinX) ? (rawMinX + rawMaxX) * 0.5 : targetW * 0.5;
    const itemCenterY = Number.isFinite(rawMinY) ? (rawMinY + rawMaxY) * 0.5 : targetH * 0.5;
    const worldOffsetX = isSheet ? item.x - sheetCenterX : 0;
    const worldOffsetZ = isSheet ? item.y - sheetCenterY : 0;
    const worldRotY = isSheet ? -(item.rotation * Math.PI) / 180 : 0;

    // Sort descending by area so outer shapes always precede their interior holes
    closedCutPolys.sort((a, b) => b.areaAbs - a.areaAbs);

    const n = closedCutPolys.length;
    const parentIdx = new Int32Array(n).fill(-1);
    const depth = new Int32Array(n).fill(0);

    for (let i = 0; i < n; i++) {
      const child = closedCutPolys[i];
      const testPt = child.pts[0];
      // Find smallest enclosing polygon j < i
      for (let j = i - 1; j >= 0; j--) {
        const cand = closedCutPolys[j];
        if (cand.areaAbs <= child.areaAbs * 1.005) continue;
        if (
          child.minX < cand.minX - 0.1 ||
          child.maxX > cand.maxX + 0.1 ||
          child.minY < cand.minY - 0.1 ||
          child.maxY > cand.maxY + 0.1
        ) {
          continue;
        }
        if (pointInPolygon2D(testPt.x, testPt.y, cand.pts)) {
          parentIdx[i] = j;
          depth[i] = depth[j] + 1;
          break;
        }
      }
    }

    // Group solid outer polygons (even depth) with their immediate child holes (odd depth)
    const holesBySolid = new Map<number, ParsedSvgPolygon[]>();
    const solidIndices: number[] = [];
    for (let i = 0; i < n; i++) {
      if (depth[i] % 2 === 0) {
        solidIndices.push(i);
      } else if (parentIdx[i] >= 0) {
        const arr = holesBySolid.get(parentIdx[i]) || [];
        arr.push(closedCutPolys[i]);
        holesBySolid.set(parentIdx[i], arr);
      }
    }

    const useVerticalStack = Boolean(options.stackLayers && !isSheet && solidIndices.length > 1);
    const rolesCycle: UniversalRole[] = ['front', 'left', 'bottom', 'top', 'right', 'divider'];

    const itemRoot = new THREE.Group();
    itemRoot.position.set(worldOffsetX, 0, worldOffsetZ);
    itemRoot.rotation.y = worldRotY;
    ctx.assemblyGroup.add(itemRoot);

    solidIndices.forEach((sIdx, partRank) => {
      const poly = closedCutPolys[sIdx];
      const holes = holesBySolid.get(sIdx) || [];
      totalHoles += holes.length;

      // Local coordinates centered on part centroid so radial explode & vertical stacking stay centered cleanly
      const shape = new THREE.Shape();
      poly.pts.forEach((p, k) => {
        const lx = p.x - poly.cx;
        const ly = poly.cy - p.y; // flip SVG Y-down -> Three.js Y-up before rotating -PI/2 around X
        if (k === 0) shape.moveTo(lx, ly);
        else shape.lineTo(lx, ly);
      });
      shape.closePath();

      for (const hPoly of holes) {
        const hole = new THREE.Path();
        hPoly.pts.forEach((p, k) => {
          const lx = p.x - poly.cx;
          const ly = poly.cy - p.y;
          if (k === 0) hole.moveTo(lx, ly);
          else hole.lineTo(lx, ly);
        });
        hole.closePath();
        shape.holes.push(hole);
      }

      const partW = poly.maxX - poly.minX;
      const partH = poly.maxY - poly.minY;
      const relX = useVerticalStack ? 0 : poly.cx - itemCenterX;
      const relZ = useVerticalStack ? 0 : poly.cy - itemCenterY;
      const stackY = useVerticalStack ? partRank * t : 0;

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: t,
        bevelEnabled: false,
        curveSegments: 8,
      });
      geo.computeVertexNormals();
      ctx.disposableGeos.push(geo);

      const role = rolesCycle[(itemIdx + partRank) % rolesCycle.length];
      const mats = ctx.makeMaterials(role);
      const partId = isSheet ? `${item.id}_P${partRank + 1}` : `PART_${partRank + 1}`;

      const mesh = new THREE.Mesh(geo, mats);
      mesh.castShadow = !ctx.isSoftwareGl;
      mesh.receiveShadow = !ctx.isSoftwareGl;
      mesh.userData.panelId = partId;
      mesh.layers.enable(1);

      const edgesGeo = new THREE.EdgesGeometry(geo, 28);
      ctx.disposableGeos.push(edgesGeo);
      const edgesMat = new THREE.LineBasicMaterial({
        color: 0x161b26,
        transparent: true,
        opacity: 0.48,
      });
      ctx.disposableMats.push(edgesMat);
      const edges = new THREE.LineSegments(edgesGeo, edgesMat);

      const partGrp = new THREE.Group();
      partGrp.rotation.set(-Math.PI / 2, 0, 0);
      partGrp.position.set(relX, stackY, relZ);
      partGrp.add(mesh);
      partGrp.add(edges);
      itemRoot.add(partGrp);

      // Compute explode vector: vertical lift in stack mode, radial expansion in flat sheet mode
      let explodeDir: THREE.Vector3;
      if (useVerticalStack) {
        explodeDir = new THREE.Vector3(0, partRank * 0.45 + 0.15, 0);
      } else {
        const radial = new THREE.Vector3(relX, 0, relZ);
        if (radial.lengthSq() > 1) {
          radial.normalize().multiplyScalar(0.85);
          radial.y = (partRank % 3) * 0.12;
          explodeDir = radial;
        } else {
          explodeDir = new THREE.Vector3(0, 0.25 + partRank * 0.12, 0);
        }
      }

      ctx.panelRecords.push({
        id: partId,
        label: isSheet ? `${item.name.slice(0, 14)} #${partRank + 1}` : `PART #${partRank + 1}`,
        labelAr: isSheet
          ? `${item.name} (جزء ${partRank + 1})`
          : useVerticalStack
          ? `طبقة #${partRank + 1}`
          : `القطعة #${partRank + 1}`,
        role,
        group: partGrp,
        mesh,
        edges,
        basePos: new THREE.Vector3(relX, stackY, relZ),
        explodeDir,
        widthMm: Math.round(partW),
        heightMm: Math.round(partH),
        tabsX: holes.length,
        tabsY: 1,
        baseColorHex: ctx.getRoleColor(role),
      });

      const wx0 = worldOffsetX + relX - partW * 0.5;
      const wx1 = worldOffsetX + relX + partW * 0.5;
      const wz0 = worldOffsetZ + relZ - partH * 0.5;
      const wz1 = worldOffsetZ + relZ + partH * 0.5;
      globalMinX = Math.min(globalMinX, wx0);
      globalMaxX = Math.max(globalMaxX, wx1);
      globalMinZ = Math.min(globalMinZ, wz0);
      globalMaxZ = Math.max(globalMaxZ, wz1);
      maxY = Math.max(maxY, stackY + t);
      totalParts++;
    });

    // Attach crisp laser-etched SCORE, ENGRAVE, and open CUT kerf markings on top surface
    const addSurfaceLineLayer = (rawSegs: number[], colorHex: number, liftY: number, opacity: number) => {
      if (rawSegs.length === 0) return;
      totalEngraveSegs += rawSegs.length / 6;
      const positions = new Float32Array(rawSegs.length);
      for (let i = 0; i < rawSegs.length; i += 3) {
        const sx = rawSegs[i] - itemCenterX;
        const sy = rawSegs[i + 1] - itemCenterY;
        positions[i] = sx;
        positions[i + 1] = liftY;
        positions[i + 2] = sy;
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      ctx.disposableGeos.push(lineGeo);

      const lineMat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
      });
      ctx.disposableMats.push(lineMat);

      const lines = new THREE.LineSegments(lineGeo, lineMat);
      itemRoot.add(lines);
    };

    const topSurfaceY = (useVerticalStack ? Math.max(1, solidIndices.length) * t : t) + 0.08;
    addSurfaceLineLayer(openCutSegments, 0x1a0d07, topSurfaceY + 0.02, 0.92);
    addSurfaceLineLayer(scoreSegments, 0x38bdf8, topSurfaceY + 0.04, 0.88);
    addSurfaceLineLayer(engraveSegments, 0x3b1f0d, topSurfaceY + 0.06, 0.92);
  });

  const outerW = Number.isFinite(globalMinX) ? Math.max(20, globalMaxX - globalMinX) : 120;
  const outerD = Number.isFinite(globalMinZ) ? Math.max(20, globalMaxZ - globalMinZ) : 100;
  return {
    outerW,
    outerD,
    outerH: Math.max(4, maxY),
    partsCount: totalParts,
    holesCount: totalHoles,
    engraveSegmentsCount: Math.round(totalEngraveSegs),
  };
}
