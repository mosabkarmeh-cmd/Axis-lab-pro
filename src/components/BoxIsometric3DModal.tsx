import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { BoxMakerEngine, BuiltBoxPanel } from '../engines/AxisLab_AllEngines';
import {
  resolveFingerJointHandleSpec,
  resolveHandleTargetWalls,
  buildFingerJointHandlePocketParts,
} from '../engines/AxisLab_ExtendedBoxes';
import {
  buildPartitionGridPlan,
  type PartitionWallMortise,
} from '../engines/AxisLab_PartitionGridEngine';
import { type PegTenonMortiseSlot } from '../engines/AxisLab_PegLockEngine';
import { type HingeMortiseSlot } from '../engines/AxisLab_BoxHingeEngine';
import {
  buildSpecializedBoxAssembly3D,
  buildUniversalSvgExtruded3D,
  isSpecializedAssembledBoxTool,
  type KinematicRole,
  type UniversalRole,
  type WorkspaceSheetItem3D,
} from '../engines/AxisLab_Universal3DBuilder';
import {
  LID_OPENING_METHODS,
  type LidOpeningMethodId,
  applyPostAssemblyKinematics,
  buildUsagePropsAndMotionGuides,
  getDefaultLidMethodForTool,
  getPostAssemblyUsageGuide,
} from '../engines/AxisLab_3DUsageKinematics';

export interface BoxIsometric3DModalProps {
  open: boolean;
  onClose: () => void;
  toolName: string;
  toolKey?: string;
  categoryKey?: string;
  paramValues: Record<string, any>;
  onParamChange: (id: string, value: any) => void;
  activeItem?: WorkspaceSheetItem3D | null;
  allSheetItems?: WorkspaceSheetItem3D[];
  previewOverrideItem?: WorkspaceSheetItem3D | null;
  onOpenAssemblyGuide?: () => void;
}

type MaterialFinishId =
  | 'birch'
  | 'oak'
  | 'walnut'
  | 'mdf'
  | 'acrylic'
  | 'acrylic_smoke'
  | 'metal'
  | 'cad_color';
type StudioLightingId = 'studio' | 'daylight' | 'blueprint';
type CameraPresetId = 'iso' | 'iso_back' | 'corner' | 'top' | 'front' | 'side';
type DockTabId = 'view' | 'usage' | 'params' | 'panels';

interface PanelMeshRecord {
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

const PANEL_LABELS_AR: Record<string, string> = {
  BOTTOM: 'القاعدة (BOTTOM)',
  TOP: 'الغطاء العلوي (TOP)',
  FRONT: 'الواجهة الأمامية (FRONT)',
  BACK: 'الواجهة الخلفية (BACK)',
  LEFT: 'الجانب الأيسر (LEFT)',
  RIGHT: 'الجانب الأيمن (RIGHT)',
};

const CAD_ROLE_COLORS: Record<PanelMeshRecord['role'], number> = {
  bottom: 0x34d399,
  top: 0x10b981,
  front: 0x38bdf8,
  back: 0x0ea5e9,
  left: 0xe09162,
  right: 0xc87d55,
  divider: 0xfbbf24,
  handle_pocket: 0xf59e0b,
  part: 0x38bdf8,
};

const FINISH_OPTIONS: { id: MaterialFinishId; label: string; swatch: string }[] = [
  { id: 'birch', label: 'بتولا', swatch: '#e2c59c' },
  { id: 'oak', label: 'بلوط ذهبي', swatch: '#c9975b' },
  { id: 'walnut', label: 'جوز فاخر', swatch: '#744b32' },
  { id: 'mdf', label: 'MDF', swatch: '#b59069' },
  { id: 'acrylic', label: 'أكريليك شفاف', swatch: '#38bdf8' },
  { id: 'acrylic_smoke', label: 'أكريليك دخاني', swatch: '#334155' },
  { id: 'metal', label: 'ألمنيوم', swatch: '#cbd5e1' },
  { id: 'cad_color', label: 'تحليل CAD', swatch: '#34d399' },
];

const LIGHTING_OPTIONS: { id: StudioLightingId; label: string; icon: string }[] = [
  { id: 'studio', label: 'استوديو', icon: 'fa-moon' },
  { id: 'daylight', label: 'نهاري', icon: 'fa-sun' },
  { id: 'blueprint', label: 'مخطط CAD', icon: 'fa-drafting-compass' },
];

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface WoodPbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function createProceduralWoodTextureSet(
  baseHex: string,
  grainHex: string,
  variationHex: string,
  poreHex: string,
  maxAnisotropy: number,
  isSpeckledMdf = false
): WoodPbrTextureSet {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (ctx && bCtx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    if (isSpeckledMdf) {
      // Fine realistic industrial MDF fiberboard micro-speckle
      let seed = 4219;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 6500; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 0.6 + rand() * 1.6;
        const dark = rand() > 0.5;
        ctx.fillStyle = dark ? grainHex : variationHex;
        ctx.globalAlpha = 0.08 + rand() * 0.14;
        ctx.fillRect(x, y, r, r);
        bCtx.fillStyle = dark ? '#6e6e6e' : '#949494';
        bCtx.globalAlpha = 0.18;
        bCtx.fillRect(x, y, r, r);
      }
      ctx.globalAlpha = 1;
      bCtx.globalAlpha = 1;
    } else {
      // Rich layered organic grain bands + cathedral ring undulations
      for (let y = 0; y < size; y += 1) {
        const w1 = Math.sin(y * 0.036);
        const w2 = Math.sin(y * 0.115 + 1.2) * 0.45;
        const w3 = Math.cos(y * 0.017) * 0.35;
        const val = w1 * 0.55 + w2 + w3;
        ctx.fillStyle = val > 0.12 ? grainHex : variationHex;
        ctx.globalAlpha = 0.055 + Math.abs(val) * 0.095;
        ctx.fillRect(0, y, size, 1);

        const lum = Math.max(90, Math.min(175, Math.round(128 + val * 22)));
        bCtx.fillStyle = `rgb(${lum},${lum},${lum})`;
        bCtx.globalAlpha = 0.35;
        bCtx.fillRect(0, y, size, 1);
      }

      // Fine curved wood fibers & subtle pores
      for (let i = 0; i < 120; i++) {
        const yBase = (i / 120) * size;
        const amp = 1.6 + (i % 5) * 0.7;
        const freq = 1 + (i % 3);
        ctx.strokeStyle = i % 4 === 0 ? poreHex : grainHex;
        ctx.globalAlpha = i % 4 === 0 ? 0.14 : 0.11;
        ctx.lineWidth = i % 5 === 0 ? 1.4 : 0.8;
        bCtx.strokeStyle = i % 2 === 0 ? '#686868' : '#989898';
        bCtx.globalAlpha = 0.24;
        bCtx.lineWidth = 1;

        ctx.beginPath();
        bCtx.beginPath();
        for (let x = 0; x <= size; x += 16) {
          const dy = Math.sin((x / size) * Math.PI * 2 * freq + i * 0.55) * amp;
          if (x === 0) {
            ctx.moveTo(x, yBase + dy);
            bCtx.moveTo(x, yBase + dy);
          } else {
            ctx.lineTo(x, yBase + dy);
            bCtx.lineTo(x, yBase + dy);
          }
        }
        ctx.stroke();
        bCtx.stroke();
      }
      ctx.globalAlpha = 1;
      bCtx.globalAlpha = 1;
    }
  }

  const aniso = Math.min(12, maxAnisotropy || 1);
  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.011, 0.011);
  map.anisotropy = aniso;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(0.011, 0.011);
  bumpMap.anisotropy = aniso;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

function createLaserCharredPlywoodEdgeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich laser-cut dark toasted veneer layers across thickness
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#2a180d');
    grad.addColorStop(0.2, '#4a2d1a');
    grad.addColorStop(0.35, '#331d10');
    grad.addColorStop(0.5, '#543520');
    grad.addColorStop(0.65, '#311c0f');
    grad.addColorStop(0.8, '#4a2d1a');
    grad.addColorStop(1, '#26140b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical laser kerf striations
    ctx.globalAlpha = 0.18;
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? '#1a0d06' : '#6c472d';
      ctx.fillRect(0, y, w, 1);
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.22, 0.06);
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  tex.needsUpdate = true;
  return tex;
}

function createBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c8d2de';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const v = 188 + Math.round(Math.sin(y * 1.7) * 10 + Math.cos(y * 0.43) * 8);
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
      ctx.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.014, 0.014);
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  tex.needsUpdate = true;
  return tex;
}

function createStudioGridFloorTexture(
  mode: StudioLightingId,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const minorColor =
      mode === 'daylight'
        ? 'rgba(148, 163, 184, 0.22)'
        : mode === 'blueprint'
        ? 'rgba(56, 189, 248, 0.18)'
        : 'rgba(100, 116, 139, 0.16)';
    const majorColor =
      mode === 'daylight'
        ? 'rgba(148, 163, 184, 0.42)'
        : mode === 'blueprint'
        ? 'rgba(56, 189, 248, 0.42)'
        : 'rgba(148, 163, 184, 0.30)';
    const axisXColor = mode === 'blueprint' ? 'rgba(56, 189, 248, 0.72)' : 'rgba(224, 145, 98, 0.55)';
    const axisZColor = 'rgba(56, 189, 248, 0.55)';

    const cells = 40;
    const step = size / cells;
    for (let i = 0; i <= cells; i++) {
      const pos = Math.round(i * step) + 0.5;
      const isCenter = i === cells / 2;
      const isMajor = i % 5 === 0;
      ctx.strokeStyle = isCenter ? axisZColor : isMajor ? majorColor : minorColor;
      ctx.lineWidth = isCenter ? 1.8 : isMajor ? 1.2 : 0.75;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();

      ctx.strokeStyle = isCenter ? axisXColor : isMajor ? majorColor : minorColor;
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }

    // Smooth radial fade-out mask so the engineering grid dissolves cleanly into the studio horizon
    ctx.globalCompositeOperation = 'destination-in';
    const maskGrad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.1,
      size * 0.5,
      size * 0.5,
      size * 0.49
    );
    maskGrad.addColorStop(0, 'rgba(255,255,255,1)');
    maskGrad.addColorStop(0.55, 'rgba(255,255,255,0.68)');
    maskGrad.addColorStop(0.84, 'rgba(255,255,255,0.18)');
    maskGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = maskGrad;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(12, maxAnisotropy || 1);
  tex.needsUpdate = true;
  return tex;
}

function createDimensionBadgeSprite(
  label: string,
  accentHex: string,
  disposableMats: THREE.Material[],
  disposableTexs: THREE.Texture[]
): THREE.Sprite {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const r = 12;
    ctx.fillStyle = 'rgba(11, 16, 26, 0.92)';
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(6, 8, w - 12, h - 16, r);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 26px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  disposableTexs.push(tex);

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  disposableMats.push(mat);
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 25;
  return sprite;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    grad.addColorStop(0.42, 'rgba(0, 0, 0, 0.34)');
    grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.11)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function parseClosedFlag(values: Record<string, any>): boolean {
  const raw = values.isClosed;
  if (typeof raw === 'boolean') return raw;
  const s = String(raw ?? 'مغلق');
  if (s.includes('مفتوح') || s.toLowerCase().includes('open') || s.includes('5')) return false;
  return true;
}

function addRoundedRectHole(shape: THREE.Shape, cx: number, cy: number, w: number, h: number, r: number) {
  const hw = Math.max(0.4, w / 2);
  const hh = Math.max(0.4, h / 2);
  const rad = Math.max(0.08, Math.min(r, hw * 0.9, hh * 0.9));
  const hole = new THREE.Path();
  hole.moveTo(cx - hw + rad, cy - hh);
  hole.lineTo(cx + hw - rad, cy - hh);
  hole.absarc(cx + hw - rad, cy - hh + rad, rad, -Math.PI / 2, 0, false);
  hole.lineTo(cx + hw, cy + hh - rad);
  hole.absarc(cx + hw - rad, cy + hh - rad, rad, 0, Math.PI / 2, false);
  hole.lineTo(cx - hw + rad, cy + hh);
  hole.absarc(cx - hw + rad, cy + hh - rad, rad, Math.PI / 2, Math.PI, false);
  hole.lineTo(cx - hw, cy - hh + rad);
  hole.absarc(cx - hw + rad, cy - hh + rad, rad, Math.PI, Math.PI * 1.5, false);
  shape.holes.push(hole);
}

function addCircleHole(shape: THREE.Shape, cx: number, cy: number, radius: number) {
  if (radius < 0.35) return;
  const hole = new THREE.Path();
  hole.absarc(cx, cy, radius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
}

function addArchHole(shape: THREE.Shape, cx: number, cy: number, w: number, h: number) {
  const hw = Math.max(4, w / 2);
  const hh = Math.max(6, h / 2);
  const archR = Math.min(hw, hh * 0.8);
  const straightTopY = cy + hh - archR;
  const hole = new THREE.Path();
  hole.moveTo(cx - hw, cy - hh);
  hole.lineTo(cx + hw, cy - hh);
  hole.lineTo(cx + hw, straightTopY);
  hole.absarc(cx, straightTopY, hw, 0, Math.PI, false);
  hole.lineTo(cx - hw, cy - hh);
  shape.holes.push(hole);
}

function createPanelShapeFromBuilt(
  panel: BuiltBoxPanel,
  role: PanelMeshRecord['role'],
  params: {
    frontWindowStyle: string;
    windowMargin: number;
    sideHandles: string;
    handlePlacement: string;
    handleWidth: number;
    handleHeight: number;
    handleCornerRadius: number;
    handleTopOffset: number;
    handlePocketDepth: number;
    handleFingerCount: number;
    effectiveKerf: number;
    ventilationPattern: string;
    thickness: number;
    partitionWallMortises?: PartitionWallMortise[];
    pegWallMortises?: PegTenonMortiseSlot[];
    hingeWallMortises?: HingeMortiseSlot[];
  }
): THREE.Shape {
  const shape = new THREE.Shape();
  const halfW = panel.w / 2;
  const isHorizontal = role === 'bottom' || role === 'top';
  const halfH = panel.h / 2;

  panel.pts.forEach(([px, py], idx) => {
    const u = px - panel.ox;
    const v = py - panel.oy;
    const sx = u - halfW;
    // For horizontal panels center on Z (D/2 - v); for vertical panels map v=0 -> H (top), v=H -> 0 (bottom)
    const sy = isHorizontal ? halfH - v : panel.h - v;
    if (idx === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  });
  shape.closePath();

  const margin = Math.max(params.thickness + 6, params.windowMargin || 16);
  const winW = panel.w - margin * 2;
  const winH = panel.h - margin * 2;
  const winStyle = params.frontWindowStyle || '';

  // Optional decorative cutouts matching parametric FingerJointBox options
  if (role === 'front' && winW >= 18 && winH >= 14) {
    const cy = panel.h * 0.5;
    if (winStyle.includes('Rounded Window') || winStyle.includes('نافذة مستطيلة')) {
      addRoundedRectHole(shape, 0, cy, winW, winH, Math.min(8, winW * 0.15, winH * 0.15));
    } else if (winStyle.includes('Arch Window') || winStyle.includes('نافذة مقوسة')) {
      addArchHole(shape, 0, cy, winW, winH);
    } else if (winStyle.includes('Circular Porthole') || winStyle.includes('نافذة دائرية')) {
      addCircleHole(shape, 0, cy, Math.min(winW, winH) * 0.44);
    }
  } else if (role === 'top' && winW >= 18 && winH >= 18) {
    if (winStyle.includes('Top Lid Window') || winStyle.includes('في الغطاء')) {
      addRoundedRectHole(shape, 0, 0, winW, winH, Math.min(10, winW * 0.15, winH * 0.15));
    }
  }

  // Parametric carry handles & finger-jointed mortise slots on target vertical walls
  const upperRole = role.toUpperCase() as 'LEFT' | 'RIGHT' | 'FRONT' | 'BACK';
  const targetWalls = resolveHandleTargetWalls(params.handlePlacement);
  if (
    (role === 'left' || role === 'right' || role === 'front' || role === 'back') &&
    targetWalls.includes(upperRole)
  ) {
    const hSpec = resolveFingerJointHandleSpec(panel.w, panel.h, params.thickness, params.effectiveKerf, params);
    if (hSpec.enabled) {
      const hCx = hSpec.cutoutX + hSpec.cutoutW * 0.5 - halfW;
      const hCy = panel.h - (hSpec.cutoutY + hSpec.cutoutH * 0.5);
      addRoundedRectHole(shape, hCx, hCy, hSpec.cutoutW, hSpec.cutoutH, hSpec.cornerRadius);

      if (hSpec.style === 'finger_jointed') {
        for (const slot of hSpec.mortiseSlots) {
          const sCx = slot.x + slot.w * 0.5 - halfW;
          const sCy = panel.h - (slot.y + slot.h * 0.5);
          addRoundedRectHole(shape, sCx, sCy, slot.w, slot.h, 0.15);
        }
      }
    }
  }

  // Optional rear cable grommet / side louver vents
  const vents = params.ventilationPattern || '';
  if (role === 'back' && (vents.includes('Cable Grommet') || vents.includes('كابل'))) {
    const r = Math.max(5, Math.min(14, Math.min(panel.w, panel.h) * 0.14));
    addCircleHole(shape, 0, panel.h * 0.32, r);
  } else if ((role === 'left' || role === 'right') && (vents.includes('Louver Vents') || vents.includes('أفقية'))) {
    const slotW = Math.min(panel.w * 0.52, 65);
    const slotH = 3.2;
    if (slotW >= 18 && panel.h >= 45) {
      for (let i = -1; i <= 1; i++) {
        addRoundedRectHole(shape, 0, panel.h * 0.44 + i * 7.5, slotW, slotH, slotH * 0.48);
      }
    }
  }

  // Automatic Interlocking Partition Grid mortise slots punched into walls & base
  if (params.partitionWallMortises && params.partitionWallMortises.length > 0) {
    const wallKey = role.toUpperCase();
    for (const m of params.partitionWallMortises) {
      if (m.wall !== wallKey) continue;
      const mCx = m.x + m.w * 0.5 - halfW;
      const mCy = isHorizontal ? halfH - (m.y + m.h * 0.5) : panel.h - (m.y + m.h * 0.5);
      addRoundedRectHole(shape, mCx, mCy, m.w, m.h, 0.15);
    }
  }

  // Interlocking Side-Wall Peg Lock mortise slots punched into extended LEFT/RIGHT tenons
  if ((role === 'left' || role === 'right') && params.pegWallMortises && params.pegWallMortises.length > 0) {
    const wallKey = role.toUpperCase();
    for (const slot of params.pegWallMortises) {
      if (slot.wall !== wallKey) continue;
      const sCx = slot.x + slot.w * 0.5 - halfW;
      const sCy = panel.h - (slot.y + slot.h * 0.5);
      addRoundedRectHole(shape, sCx, sCy, slot.w, slot.h, 0.12);
    }
  }

  // Parametric Living Hinge / Pin Hinge mortise slots punched into BACK / TOP / LEFT / RIGHT
  if (params.hingeWallMortises && params.hingeWallMortises.length > 0) {
    const wallKey = role.toUpperCase();
    for (const slot of params.hingeWallMortises) {
      if (slot.wall !== wallKey) continue;
      const sCx = slot.x + slot.w * 0.5 - halfW;
      const sCy = isHorizontal ? halfH - (slot.y + slot.h * 0.5) : panel.h - (slot.y + slot.h * 0.5);
      addRoundedRectHole(shape, sCx, sCy, slot.w, slot.h, 0.12);
    }
  }

  return shape;
}

export const BoxIsometric3DModal: React.FC<BoxIsometric3DModalProps> = ({
  open,
  onClose,
  toolName,
  toolKey,
  paramValues,
  onParamChange,
  activeItem = null,
  allSheetItems = [],
  previewOverrideItem = null,
  onOpenAssemblyGuide,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [explodePercent, setExplodePercent] = useState<number>(0);
  const [isAnimatingAssembly, setIsAnimatingAssembly] = useState<boolean>(false);
  const [lidMethod, setLidMethod] = useState<LidOpeningMethodId>('hinge_back');
  const [lidOpenPercent, setLidOpenPercent] = useState<number>(0);
  const [isAnimatingUsage, setIsAnimatingUsage] = useState<boolean>(false);
  const [showUsageProps, setShowUsageProps] = useState<boolean>(true);
  const [showMotionGuides, setShowMotionGuides] = useState<boolean>(true);
  const [finishId, setFinishId] = useState<MaterialFinishId>('birch');
  const [lightingId, setLightingId] = useState<StudioLightingId>('studio');
  const [showJointEdges, setShowJointEdges] = useState<boolean>(true);
  const [showDimensions, setShowDimensions] = useState<boolean>(true);
  const [xRayMode, setXRayMode] = useState<boolean>(false);
  const [turntableMode, setTurntableMode] = useState<boolean>(false);
  const [isOrthographicIso, setIsOrthographicIso] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [dockTab, setDockTab] = useState<DockTabId>('view');
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [hoveredPanelId, setHoveredPanelId] = useState<string | null>(null);
  const [hiddenPanels, setHiddenPanels] = useState<Record<string, boolean>>({});
  const [cameraPresetVersion, setCameraPresetVersion] = useState<{ id: CameraPresetId; seq: number }>({
    id: 'iso',
    seq: 0,
  });

  // Universal 3D view controls (assembled box vs flat laser sheet, active item vs entire sheet, layer stack)
  const [previewScope, setPreviewScope] = useState<'active' | 'sheet'>('active');
  const [boxDisplayMode, setBoxDisplayMode] = useState<'assembled' | 'flat_sheet'>('assembled');
  const [stackLayersMode, setStackLayersMode] = useState<boolean>(false);
  const [extrudeThicknessMm, setExtrudeThicknessMm] = useState<number>(
    Math.max(1, Math.min(12, Number(paramValues.thickness ?? activeItem?.thicknessMm ?? 3) || 3))
  );
  const [sceneMeta, setSceneMeta] = useState<{
    outerW: number;
    outerD: number;
    outerH: number;
    thickness: number;
    hasLidPanels: boolean;
    hasDrawerPanels: boolean;
    partsCount: number;
    holesCount: number;
    engraveSegmentsCount: number;
    summaryText: string;
    partsList: Array<{
      id: string;
      label: string;
      labelAr: string;
      widthMm: number;
      heightMm: number;
      tabsX: number;
      tabsY: number;
    }>;
  }>({
    outerW: 150,
    outerD: 100,
    outerH: 80,
    thickness: 3,
    hasLidPanels: true,
    hasDrawerPanels: false,
    partsCount: 6,
    holesCount: 0,
    engraveSegmentsCount: 0,
    summaryText: '',
    partsList: [],
  });

  const effectiveTargetItem = previewOverrideItem || activeItem || (allSheetItems.length > 0 ? allSheetItems[0] : null);
  const effectiveToolKey = previewOverrideItem
    ? previewOverrideItem.toolKey || 'ImportedFile'
    : activeItem?.toolKey || toolKey || 'FingerJointBox';
  const effectiveDisplayTitle = previewOverrideItem
    ? previewOverrideItem.name
    : previewScope === 'sheet' && allSheetItems.length > 1
    ? `لوح العمل الكامل (${allSheetItems.length} ملفات/قطع)`
    : activeItem?.name || toolName;

  const isPrimaryFingerBox =
    !previewOverrideItem &&
    previewScope === 'active' &&
    (effectiveToolKey === 'FingerJointBox' ||
      effectiveToolKey === 'PartitionGridBox' ||
      effectiveToolKey === 'UnfoldedLabeledBox');
  const isAssembledBoxCapable =
    !previewOverrideItem &&
    previewScope === 'active' &&
    isSpecializedAssembledBoxTool(effectiveToolKey);
  const active3DMode: 'finger_box' | 'specialized_box' | 'svg_extrude' =
    isAssembledBoxCapable && boxDisplayMode === 'assembled'
      ? isPrimaryFingerBox
        ? 'finger_box'
        : 'specialized_box'
      : 'svg_extrude';

  const usageGuide = useMemo(
    () =>
      getPostAssemblyUsageGuide(
        effectiveToolKey,
        {
          outerW: sceneMeta.outerW,
          outerD: sceneMeta.outerD,
          outerH: sceneMeta.outerH,
          thickness: sceneMeta.thickness,
        },
        lidMethod,
        active3DMode !== 'svg_extrude' && sceneMeta.hasLidPanels,
        active3DMode !== 'svg_extrude' && sceneMeta.hasDrawerPanels
      ),
    [
      effectiveToolKey,
      sceneMeta.outerW,
      sceneMeta.outerD,
      sceneMeta.outerH,
      sceneMeta.thickness,
      sceneMeta.hasLidPanels,
      sceneMeta.hasDrawerPanels,
      lidMethod,
      active3DMode,
    ]
  );

  // Auto-configure smart defaults whenever modal opens or target item/tool switches
  useEffect(() => {
    if (!open) return;
    setSelectedPanelId(null);
    setHoveredPanelId(null);
    setHiddenPanels({});
    setLidMethod(getDefaultLidMethodForTool(effectiveToolKey));
    setLidOpenPercent(0);
    setIsAnimatingUsage(false);
    if (previewOverrideItem) {
      setPreviewScope('active');
    }
    const baseThick = Number(
      previewOverrideItem?.thicknessMm ?? paramValues.thickness ?? activeItem?.thicknessMm ?? 3
    );
    if (Number.isFinite(baseThick) && baseThick >= 0.8 && baseThick <= 15) {
      setExtrudeThicknessMm(Number(baseThick.toFixed(1)));
    }
    setStackLayersMode(effectiveToolKey === 'Layered3DMandala');
    if (!isSpecializedAssembledBoxTool(effectiveToolKey) && dockTab === 'params') {
      setDockTab('view');
    }
  }, [open, effectiveToolKey, previewOverrideItem?.id]);

  // Normalized live parametric box dimensions from active tool parameters
  const boxSpec = useMemo(() => {
    const width = Math.max(30, Math.min(450, Number(paramValues.width ?? paramValues.boxWidth ?? 150) || 150));
    const depth = Math.max(30, Math.min(450, Number(paramValues.depth ?? paramValues.boxDepth ?? 100) || 100));
    const height = Math.max(25, Math.min(350, Number(paramValues.height ?? paramValues.boxHeight ?? 80) || 80));
    const thickness = Math.max(1, Math.min(10, Number(paramValues.thickness ?? 3) || 3));
    const tabWidth = Math.max(5, Math.min(40, Number(paramValues.tabWidth ?? 15) || 15));
    const rawKerf =
      paramValues.kerf !== undefined && paramValues.kerf !== '' ? Number(paramValues.kerf) : 0.15;
    const kerf = Math.max(0, Math.min(0.6, Number.isFinite(rawKerf) ? rawKerf : 0.15));
    const rawClearance =
      paramValues.jointClearance !== undefined && paramValues.jointClearance !== ''
        ? Number(paramValues.jointClearance)
        : 0;
    const jointClearance = Math.max(
      -0.25,
      Math.min(0.5, Number.isFinite(rawClearance) ? rawClearance : 0)
    );
    const rawKerfComp =
      paramValues.kerfCompensationPercent !== undefined &&
      paramValues.kerfCompensationPercent !== ''
        ? Number(paramValues.kerfCompensationPercent)
        : 100;
    const kerfCompensationPercent = Math.round(
      Math.max(0, Math.min(150, Number.isFinite(rawKerfComp) ? rawKerfComp : 100))
    );
    const rawDepthAllowance =
      paramValues.fingerDepthAllowance !== undefined && paramValues.fingerDepthAllowance !== ''
        ? Number(paramValues.fingerDepthAllowance)
        : 0;
    const fingerDepthAllowance = Math.max(
      -0.25,
      Math.min(0.35, Number.isFinite(rawDepthAllowance) ? rawDepthAllowance : 0)
    );
    const isClosed = parseClosedFlag(paramValues);
    const fingerMode = String(paramValues.fingerMode ?? 'تلقائي ذكي (Auto Comb Fingers)');
    const fitTolerance = String(paramValues.fitTolerance ?? 'تثبيت محكم بالضغط (Press Fit)');
    const dimensionMode = String(paramValues.dimensionMode ?? 'أبعاد خارجية (Outer Dimensions)');
    const frontWindowStyle = String(paramValues.frontWindowStyle ?? 'بدون نافذة (None)');
    const windowMargin = Number(paramValues.windowMargin ?? 16) || 16;
    const sideHandles = String(paramValues.sideHandles ?? 'بدون مقابض (None)');
    const handlePlacement = String(paramValues.handlePlacement ?? 'الجوانب (Left & Right)');
    const handleWidth = Number(paramValues.handleWidth ?? 64) || 64;
    const handleHeight = Number(paramValues.handleHeight ?? 22) || 22;
    const handleCornerRadius =
      paramValues.handleCornerRadius !== undefined && paramValues.handleCornerRadius !== ''
        ? Number(paramValues.handleCornerRadius)
        : 6;
    const handleTopOffset = Number(paramValues.handleTopOffset ?? 16) || 16;
    const handlePocketDepth = Number(paramValues.handlePocketDepth ?? 18) || 18;
    const handleFingerCount = Math.round(Number(paramValues.handleFingerCount ?? 3) || 3);
    const ventilationPattern = String(paramValues.ventilationPattern ?? 'بدون فتحات تهوية (None)');
    const internalDividerCount = Math.max(0, Math.min(5, Math.round(Number(paramValues.internalDividerCount ?? 0) || 0)));

    const built = BoxMakerEngine.buildBoxPanels(width, depth, height, thickness, tabWidth, kerf, isClosed, {
      fingerMode,
      fitTolerance,
      dimensionMode,
      jointClearance,
      kerfCompensationPercent,
      fingerDepthAllowance,
      sideWallPegLocks: paramValues.sideWallPegLocks,
      pegLockStyle: paramValues.pegLockStyle,
      pegProtrusionMm: paramValues.pegProtrusionMm,
      pegClearance: paramValues.pegClearance,
      pegSpareCount: paramValues.pegSpareCount,
      hingeType: paramValues.hingeType,
      livingHingePattern: paramValues.livingHingePattern,
      hingeBendRadiusMm: paramValues.hingeBendRadiusMm,
      hingeKerfPitchMm: paramValues.hingeKerfPitchMm,
      hingeBridgeMm: paramValues.hingeBridgeMm,
      pinHingeStyle: paramValues.pinHingeStyle,
      pinHingeCount: paramValues.pinHingeCount,
      pinDiameterMm: paramValues.pinDiameterMm,
      pinClearanceMm: paramValues.pinClearanceMm,
      lidThumbNotch: paramValues.lidThumbNotch,
    });

    const effectivePartitionParams =
      effectiveToolKey === 'PartitionGridBox' &&
      paramValues.partitionGridCols === undefined &&
      paramValues.partitionGridRows === undefined
        ? { ...paramValues, partitionGridCols: 3, partitionGridRows: 2 }
        : paramValues;

    const partitionPlan = buildPartitionGridPlan(
      built.outerW,
      built.outerD,
      built.outerH,
      thickness,
      built.effectiveKerf,
      isClosed,
      effectivePartitionParams
    );

    const totalInterlockingTabs =
      (built.tabsW * 4 + built.tabsD * 4 + built.tabsH * 4) * (isClosed ? 1 : 0.75) +
      partitionPlan.blades.reduce((acc, b) => acc + b.tabCount, 0);

    return {
      width,
      depth,
      height,
      thickness,
      tabWidth,
      kerf,
      jointClearance,
      kerfCompensationPercent,
      fingerDepthAllowance,
      isClosed,
      fingerMode,
      fitTolerance,
      dimensionMode,
      frontWindowStyle,
      windowMargin,
      sideHandles,
      handlePlacement,
      handleWidth,
      handleHeight,
      handleCornerRadius,
      handleTopOffset,
      handlePocketDepth,
      handleFingerCount,
      ventilationPattern,
      internalDividerCount,
      partitionPlan,
      built,
      totalInterlockingTabs: Math.round(totalInterlockingTabs),
    };
  }, [paramValues, effectiveToolKey]);

  // Refs shared with persistent Three.js WebGL lifecycle
  const explodeTargetRef = useRef<number>(explodePercent);
  const explodeCurrentRef = useRef<number>(explodePercent);
  const animatingAssemblyRef = useRef<boolean>(isAnimatingAssembly);
  const assemblyPhaseRef = useRef<number>(0);
  const lidMethodRef = useRef<LidOpeningMethodId>(lidMethod);
  const lidOpenTargetRef = useRef<number>(lidOpenPercent);
  const lidOpenCurrentRef = useRef<number>(lidOpenPercent);
  const animatingUsageRef = useRef<boolean>(isAnimatingUsage);
  const usagePhaseRef = useRef<number>(0);
  const showUsagePropsRef = useRef<boolean>(showUsageProps);
  const showMotionGuidesRef = useRef<boolean>(showMotionGuides);
  const finishRef = useRef<MaterialFinishId>(finishId);
  const lightingRef = useRef<StudioLightingId>(lightingId);
  const showEdgesRef = useRef<boolean>(showJointEdges);
  const showDimensionsRef = useRef<boolean>(showDimensions);
  const xRayRef = useRef<boolean>(xRayMode);
  const turntableRef = useRef<boolean>(turntableMode);
  const hiddenPanelsRef = useRef<Record<string, boolean>>(hiddenPanels);
  const selectedPanelRef = useRef<string | null>(selectedPanelId);
  const hoveredPanelRef = useRef<string | null>(hoveredPanelId);
  const isOrthoRef = useRef<boolean>(isOrthographicIso);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const rebuildAssemblyRef = useRef<(() => void) | null>(null);
  const applyPresetRef = useRef<((preset: CameraPresetId) => void) | null>(null);
  const switchCameraRef = useRef<((ortho: boolean) => void) | null>(null);
  const applyLightingRef = useRef<((preset: StudioLightingId) => void) | null>(null);
  const captureSnapshotRef = useRef<(() => void) | null>(null);
  const boxSpecRef = useRef(boxSpec);
  const sceneBoundsRef = useRef<{ outerW: number; outerD: number; outerH: number; thickness: number }>({
    outerW: boxSpec.built.outerW,
    outerD: boxSpec.built.outerD,
    outerH: boxSpec.built.outerH,
    thickness: boxSpec.built.thickness,
  });
  const universalStateRef = useRef({
    active3DMode,
    effectiveToolKey,
    effectiveTargetItem,
    allSheetItems,
    previewScope,
    extrudeThicknessMm,
    stackLayersMode,
    paramValues,
  });

  explodeTargetRef.current = explodePercent;
  animatingAssemblyRef.current = isAnimatingAssembly;
  lidMethodRef.current = lidMethod;
  lidOpenTargetRef.current = lidOpenPercent;
  animatingUsageRef.current = isAnimatingUsage;
  showUsagePropsRef.current = showUsageProps;
  showMotionGuidesRef.current = showMotionGuides;
  finishRef.current = finishId;
  lightingRef.current = lightingId;
  showEdgesRef.current = showJointEdges;
  showDimensionsRef.current = showDimensions;
  xRayRef.current = xRayMode;
  turntableRef.current = turntableMode;
  hiddenPanelsRef.current = hiddenPanels;
  selectedPanelRef.current = selectedPanelId;
  hoveredPanelRef.current = hoveredPanelId;
  isOrthoRef.current = isOrthographicIso;
  boxSpecRef.current = boxSpec;
  universalStateRef.current = {
    active3DMode,
    effectiveToolKey,
    effectiveTargetItem,
    allSheetItems,
    previewScope,
    extrudeThicknessMm,
    stackLayersMode,
    paramValues,
  };

  // Keyboard shortcuts while modal is open (Esc closes, H dock, Space assemble, O open/close lid, X X-Ray, D dims, T turntable, R reset)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (k === 'h') {
        e.preventDefault();
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsAnimatingUsage(false);
        setLidOpenPercent(0);
        setIsAnimatingAssembly((prev) => !prev);
      } else if (k === 'o') {
        e.preventDefault();
        setIsAnimatingAssembly(false);
        setExplodePercent(0);
        setIsAnimatingUsage(false);
        setLidOpenPercent((prev) => (prev > 15 ? 0 : 100));
      } else if (k === 'x') {
        e.preventDefault();
        setXRayMode((prev) => !prev);
      } else if (k === 'd') {
        e.preventDefault();
        setShowDimensions((prev) => !prev);
      } else if (k === 't') {
        e.preventDefault();
        setTurntableMode((prev) => !prev);
      } else if (k === 'r') {
        e.preventDefault();
        setCameraPresetVersion((prev) => ({ id: 'iso', seq: prev.seq + 1 }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Persistent Three.js Scene & Renderer Lifecycle (mounted once per modal open)
  useEffect(() => {
    if (!open) return;
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    const aspect = width / height;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090C12');
    scene.fog = new THREE.Fog('#090C12', 900, 2600);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Mandatory Procedural Studio Environment Reflection (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    // Dual Cameras: True Isometric Orthographic (default) + Perspective toggle
    const initialMaxDim = Math.max(
      boxSpecRef.current.built.outerW,
      boxSpecRef.current.built.outerD,
      boxSpecRef.current.built.outerH,
      100
    );
    let frustumSize = initialMaxDim * 2.35;
    const orthoCamera = new THREE.OrthographicCamera(
      (-frustumSize * aspect) / 2,
      (frustumSize * aspect) / 2,
      frustumSize / 2,
      -frustumSize / 2,
      -2000,
      4000
    );
    const perspCamera = new THREE.PerspectiveCamera(34, aspect, 1, 5000);
    let activeCamera: THREE.OrthographicCamera | THREE.PerspectiveCamera = isOrthoRef.current
      ? orthoCamera
      : perspCamera;

    const isoDist = initialMaxDim * 2.6;
    const initialCenterY = boxSpecRef.current.built.outerH * 0.5;
    orthoCamera.position.set(isoDist, initialCenterY + isoDist * 0.82, isoDist);
    perspCamera.position.copy(orthoCamera.position);

    const controls = new OrbitControls(activeCamera, renderer.domElement);
    controls.target.set(0, initialCenterY, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.enablePan = true;
    controls.autoRotateSpeed = 1.45;
    controls.minZoom = 0.35;
    controls.maxZoom = 6.5;
    controls.minDistance = 35;
    controls.maxDistance = 2400;
    controls.update();

    // Balanced 3-Point Studio Lighting Rig + Optional Studio Softbox (RectAreaLight on GPU)
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e2532, 0.78);
    hemiLight.position.set(0, 460, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e4, 1.65);
    keyLight.position.set(280, 440, 260);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = isSoftwareGl ? 512 : 2048;
    keyLight.shadow.mapSize.height = isSoftwareGl ? 512 : 2048;
    keyLight.shadow.camera.near = 25;
    keyLight.shadow.camera.far = 1800;
    const shadowBound = 260;
    keyLight.shadow.camera.left = -shadowBound;
    keyLight.shadow.camera.right = shadowBound;
    keyLight.shadow.camera.top = shadowBound;
    keyLight.shadow.camera.bottom = -shadowBound;
    keyLight.shadow.bias = -0.00025;
    keyLight.shadow.normalBias = 0.08;
    keyLight.shadow.radius = 3.5;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xcbd5e1, 0.42);
    fillLight.position.set(-220, 140, 220);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.85);
    rimLight.position.set(-290, 210, -260);
    scene.add(rimLight);

    let softboxLight: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      softboxLight = new THREE.RectAreaLight(0xfff8ee, 1.6, 260, 160);
      softboxLight.position.set(0, 320, 190);
      softboxLight.lookAt(0, 40, 0);
      scene.add(softboxLight);
    }

    // Calibrated Studio Stage + Radial-Fading Engineering Grid + Soft Contact Shadow
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const floorGeo = new THREE.PlaneGeometry(3600, 3600);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b1019,
      roughness: 0.94,
      metalness: 0.04,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.4;
    floorMesh.receiveShadow = !isSoftwareGl;
    stageGroup.add(floorMesh);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const gridTexStudio = createStudioGridFloorTexture('studio', maxAniso);
    const gridTexDaylight = createStudioGridFloorTexture('daylight', maxAniso);
    const gridTexBlueprint = createStudioGridFloorTexture('blueprint', maxAniso);

    const studioGridGeo = new THREE.PlaneGeometry(1100, 1100);
    const studioGridMat = new THREE.MeshBasicMaterial({
      map: gridTexStudio,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const studioGridMesh = new THREE.Mesh(studioGridGeo, studioGridMat);
    studioGridMesh.rotation.x = -Math.PI / 2;
    studioGridMesh.position.y = -0.2;
    stageGroup.add(studioGridMesh);

    const contactShadowTex = createContactShadowTexture();
    const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadowMesh.rotation.x = -Math.PI / 2;
    contactShadowMesh.position.y = -0.06;
    stageGroup.add(contactShadowMesh);

    // High-Definition Procedural PBR Wood, Plywood Edge & Brushed Metal Texture Library
    const birchSet = createProceduralWoodTextureSet('#e5c8a0', '#bc925f', '#f0d8b6', '#9a6e3e', maxAniso);
    const oakSet = createProceduralWoodTextureSet('#cc9b60', '#966530', '#ddb079', '#6e451d', maxAniso);
    const walnutSet = createProceduralWoodTextureSet('#754d35', '#472a1a', '#8d6247', '#331b0e', maxAniso);
    const mdfSet = createProceduralWoodTextureSet('#b8946e', '#92704d', '#cba982', '#7a5a3a', maxAniso, true);
    const plywoodEdgeTex = createLaserCharredPlywoodEdgeTexture(maxAniso);
    const metalTex = createBrushedMetalTexture(maxAniso);

    // Reusable Assembly Root + 3D Dimension Callouts + Post-Assembly Usage Props / Hardware / Motion Guides
    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);
    const dimensionsGroup = new THREE.Group();
    scene.add(dimensionsGroup);
    const usagePropsGroup = new THREE.Group();
    scene.add(usagePropsGroup);
    const hardwareGroup = new THREE.Group();
    scene.add(hardwareGroup);
    const motionGuideGroup = new THREE.Group();
    scene.add(motionGuideGroup);
    let panelRecords: PanelMeshRecord[] = [];
    let disposableGeos: THREE.BufferGeometry[] = [];
    let disposableMats: THREE.Material[] = [];
    let disposableDimTexs: THREE.Texture[] = [];

    // Smooth camera preset transition state
    let camTransitionActive = false;
    const camGoalPos = new THREE.Vector3();
    const camGoalTarget = new THREE.Vector3();
    let camGoalZoom = 1;

    const disposeCurrentAssembly = () => {
      while (assemblyGroup.children.length > 0) {
        assemblyGroup.remove(assemblyGroup.children[0]);
      }
      while (dimensionsGroup.children.length > 0) {
        dimensionsGroup.remove(dimensionsGroup.children[0]);
      }
      while (usagePropsGroup.children.length > 0) {
        usagePropsGroup.remove(usagePropsGroup.children[0]);
      }
      while (hardwareGroup.children.length > 0) {
        hardwareGroup.remove(hardwareGroup.children[0]);
      }
      while (motionGuideGroup.children.length > 0) {
        motionGuideGroup.remove(motionGuideGroup.children[0]);
      }
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableDimTexs.forEach((tx) => tx.dispose());
      disposableGeos = [];
      disposableMats = [];
      disposableDimTexs = [];
      panelRecords = [];
    };

    const applyStudioLighting = (preset: StudioLightingId) => {
      if (preset === 'daylight') {
        scene.background = new THREE.Color('#1a2232');
        scene.fog = new THREE.Fog('#1a2232', 1000, 3200);
        floorMat.color.set('#1c2536');
        studioGridMat.map = gridTexDaylight;
        studioGridMat.opacity = 0.95;
        studioGridMat.needsUpdate = true;
        hemiLight.color.setHex(0xffffff);
        hemiLight.groundColor.setHex(0x334155);
        hemiLight.intensity = 1.05;
        keyLight.color.setHex(0xfffaf2);
        keyLight.intensity = 1.85;
        fillLight.color.setHex(0xe2e8f0);
        fillLight.intensity = 0.6;
        rimLight.color.setHex(0xbae6fd);
        rimLight.intensity = 0.65;
        renderer.toneMappingExposure = 1.18;
      } else if (preset === 'blueprint') {
        scene.background = new THREE.Color('#071324');
        scene.fog = new THREE.Fog('#071324', 900, 2900);
        floorMat.color.set('#08172c');
        studioGridMat.map = gridTexBlueprint;
        studioGridMat.opacity = 1.0;
        studioGridMat.needsUpdate = true;
        hemiLight.color.setHex(0x7dd3fc);
        hemiLight.groundColor.setHex(0x0c192c);
        hemiLight.intensity = 0.85;
        keyLight.color.setHex(0xe0f2fe);
        keyLight.intensity = 1.5;
        fillLight.color.setHex(0x38bdf8);
        fillLight.intensity = 0.52;
        rimLight.color.setHex(0x38bdf8);
        rimLight.intensity = 1.15;
        renderer.toneMappingExposure = 1.12;
      } else {
        scene.background = new THREE.Color('#090d14');
        scene.fog = new THREE.Fog('#090d14', 950, 3000);
        floorMat.color.set('#0b1019');
        studioGridMat.map = gridTexStudio;
        studioGridMat.opacity = 0.92;
        studioGridMat.needsUpdate = true;
        hemiLight.color.setHex(0xe0f2fe);
        hemiLight.groundColor.setHex(0x1e2532);
        hemiLight.intensity = 0.78;
        keyLight.color.setHex(0xfff4e4);
        keyLight.intensity = 1.65;
        fillLight.color.setHex(0xcbd5e1);
        fillLight.intensity = 0.42;
        rimLight.color.setHex(0x7dd3fc);
        rimLight.intensity = 0.85;
        renderer.toneMappingExposure = 1.14;
      }
    };

    const makePanelMaterials = (
      role: PanelMeshRecord['role'],
      finish: MaterialFinishId
    ): [THREE.Material, THREE.Material] => {
      const isXRay = xRayRef.current;

      if (isXRay) {
        const tint = CAD_ROLE_COLORS[role];
        const faceMat = new THREE.MeshPhysicalMaterial({
          color: tint,
          roughness: 0.2,
          metalness: 0.05,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        });
        const edgeMat = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          roughness: 0.3,
          metalness: 0.1,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        });
        disposableMats.push(faceMat, edgeMat);
        return [faceMat, edgeMat];
      }

      if (finish === 'cad_color') {
        const faceColor = CAD_ROLE_COLORS[role];
        const faceMat = new THREE.MeshStandardMaterial({
          color: faceColor,
          roughness: 0.44,
          metalness: 0.08,
        });
        const edgeMat = new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          roughness: 0.82,
          metalness: 0.16,
        });
        disposableMats.push(faceMat, edgeMat);
        return [faceMat, edgeMat];
      }

      if (finish === 'acrylic' || finish === 'acrylic_smoke') {
        const isSmoke = finish === 'acrylic_smoke';
        const tint = isSmoke
          ? role === 'divider'
            ? 0x475569
            : 0x1e293b
          : role === 'divider'
          ? 0xfbbf24
          : role === 'top' || role === 'bottom'
          ? 0x38bdf8
          : 0x60a5fa;
        const faceMat = new THREE.MeshPhysicalMaterial({
          color: tint,
          roughness: isSmoke ? 0.08 : 0.06,
          metalness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          ior: 1.49,
          transparent: true,
          opacity: isSmoke ? (isSoftwareGl ? 0.72 : 0.68) : isSoftwareGl ? 0.48 : 0.42,
          depthWrite: false,
        });
        const edgeMat = new THREE.MeshPhysicalMaterial({
          color: isSmoke ? 0x64748b : 0xbae6fd,
          roughness: 0.16,
          metalness: 0.1,
          clearcoat: 0.8,
          transparent: true,
          opacity: isSmoke ? 0.92 : 0.88,
        });
        disposableMats.push(faceMat, edgeMat);
        return [faceMat, edgeMat];
      }

      if (finish === 'metal') {
        const roleTint =
          role === 'top' || role === 'bottom'
            ? 0xe2e8f0
            : role === 'divider' || role === 'handle_pocket'
            ? 0xf5c891
            : 0xcbd5e1;
        const faceMat = new THREE.MeshPhysicalMaterial({
          map: metalTex,
          color: roleTint,
          roughness: 0.24,
          metalness: 0.9,
          clearcoat: 0.25,
          clearcoatRoughness: 0.2,
          anisotropy: 0.75,
        });
        const edgeMat = new THREE.MeshStandardMaterial({
          color: 0x64748b,
          roughness: 0.36,
          metalness: 0.92,
        });
        disposableMats.push(faceMat, edgeMat);
        return [faceMat, edgeMat];
      }

      // Wood & MDF laser-cut finishes: PBR face with grain bump map + authentic layered charred laser-cut plywood edge!
      const texSet =
        finish === 'birch'
          ? birchSet
          : finish === 'oak'
          ? oakSet
          : finish === 'walnut'
          ? walnutSet
          : mdfSet;
      const faceRoughness =
        finish === 'mdf' ? 0.84 : finish === 'walnut' ? 0.48 : finish === 'oak' ? 0.54 : 0.6;
      const slightRoleTint =
        role === 'front' || role === 'back'
          ? 0xffffff
          : role === 'left' || role === 'right'
          ? 0xf6efe6
          : 0xeee4d8;
      const faceMat = new THREE.MeshPhysicalMaterial({
        map: texSet.map,
        bumpMap: texSet.bumpMap,
        bumpScale: finish === 'mdf' ? 0.28 : 0.45,
        color: slightRoleTint,
        roughness: faceRoughness,
        metalness: 0.02,
        clearcoat: finish === 'walnut' || finish === 'oak' ? 0.18 : 0.06,
        clearcoatRoughness: 0.55,
      });
      const charredEdgeTint =
        finish === 'walnut' ? 0x6b4730 : finish === 'mdf' ? 0x855a3b : 0xb58663;
      const edgeMat = new THREE.MeshStandardMaterial({
        map: plywoodEdgeTex,
        color: charredEdgeTint,
        roughness: 0.88,
        metalness: 0.04,
      });
      disposableMats.push(faceMat, edgeMat);
      return [faceMat, edgeMat];
    };

    const updatePanelHighlightsAndVisibility = () => {
      const sel = selectedPanelRef.current;
      const hov = hoveredPanelRef.current;
      const hidden = hiddenPanelsRef.current;
      const edgesVisible = showEdgesRef.current;
      const isXRay = xRayRef.current;
      const isBlueprint = lightingRef.current === 'blueprint';

      for (const rec of panelRecords) {
        rec.group.visible = !hidden[rec.id];
        const isSel = sel === rec.id;
        const isHov = hov === rec.id;

        const shouldShowEdges = edgesVisible || isXRay || isBlueprint || isSel || isHov;
        rec.edges.visible = shouldShowEdges;
        rec.group.traverse((child) => {
          if (child instanceof THREE.LineSegments) {
            child.visible = shouldShowEdges;
          }
        });
        const edgeLineMat = rec.edges.material as THREE.LineBasicMaterial;
        if (isSel) {
          edgeLineMat.color.setHex(0x38bdf8);
          edgeLineMat.opacity = 1;
        } else if (isHov) {
          edgeLineMat.color.setHex(0xf3a87a);
          edgeLineMat.opacity = 0.96;
        } else if (isXRay || isBlueprint) {
          edgeLineMat.color.setHex(0x38bdf8);
          edgeLineMat.opacity = isXRay ? 0.88 : 0.72;
        } else {
          edgeLineMat.color.setHex(
            finishRef.current === 'cad_color'
              ? 0x0b1120
              : finishRef.current === 'metal'
              ? 0x334155
              : 0x1b110a
          );
          edgeLineMat.opacity =
            finishRef.current === 'acrylic' || finishRef.current === 'acrylic_smoke' ? 0.74 : 0.42;
        }

        const mats = rec.mesh.material as THREE.Material[];
        const faceMat = mats[0] as THREE.MeshStandardMaterial;
        if (faceMat && 'emissive' in faceMat) {
          if (isSel) {
            faceMat.emissive.setHex(0x0ea5e9);
            faceMat.emissiveIntensity = 0.24;
          } else if (isHov) {
            faceMat.emissive.setHex(0xd98a5c);
            faceMat.emissiveIntensity = 0.14;
          } else {
            faceMat.emissive.setHex(0x000000);
            faceMat.emissiveIntensity = 0;
          }
        }
      }
    };

    const applyKinematicPose = (explode01: number, open01: number) => {
      applyPostAssemblyKinematics(
        panelRecords,
        sceneBoundsRef.current,
        open01,
        lidMethodRef.current,
        explode01
      );
      const isAssembled = explode01 < 0.04;
      hardwareGroup.visible = isAssembled;
      motionGuideGroup.visible = isAssembled && showMotionGuidesRef.current;
      usagePropsGroup.visible = showUsagePropsRef.current;
    };

    const rebuildAssembly = () => {
      disposeCurrentAssembly();
      const spec = boxSpecRef.current;
      const uState = universalStateRef.current;
      const finish = finishRef.current;

      let resolvedOuterW = spec.built.outerW;
      let resolvedOuterD = spec.built.outerD;
      let resolvedOuterH = spec.built.outerH;
      let resolvedThickness = spec.built.thickness;
      let resolvedHoles = 0;
      let resolvedEngraveSegs = 0;
      let resolvedSummary = '';

      const sharedCtx = {
        assemblyGroup,
        panelRecords,
        disposableGeos,
        disposableMats,
        isSoftwareGl,
        makeMaterials: (role: UniversalRole) => makePanelMaterials(role, finish),
        getRoleColor: (role: UniversalRole) => CAD_ROLE_COLORS[role],
      };

      let builtHandled = false;

      if (uState.active3DMode === 'specialized_box') {
        const res = buildSpecializedBoxAssembly3D(
          uState.effectiveToolKey,
          uState.paramValues,
          sharedCtx
        );
        if (res) {
          resolvedOuterW = res.outerW;
          resolvedOuterD = res.outerD;
          resolvedOuterH = res.outerH;
          resolvedThickness = res.thickness;
          resolvedSummary = res.summaryText;
          builtHandled = true;
        }
      } else if (uState.active3DMode === 'svg_extrude') {
        const itemsToExtrude: WorkspaceSheetItem3D[] =
          uState.previewScope === 'sheet' && uState.allSheetItems.length > 0
            ? uState.allSheetItems
            : uState.effectiveTargetItem
            ? [uState.effectiveTargetItem]
            : [];
        if (itemsToExtrude.length > 0) {
          const res = buildUniversalSvgExtruded3D(itemsToExtrude, sharedCtx, {
            overrideThicknessMm: uState.extrudeThicknessMm,
            stackLayers: uState.stackLayersMode,
            sheetMode: uState.previewScope === 'sheet' && itemsToExtrude.length > 1,
          });
          resolvedOuterW = res.outerW;
          resolvedOuterD = res.outerD;
          resolvedOuterH = res.outerH;
          resolvedThickness = uState.extrudeThicknessMm;
          resolvedHoles = res.holesCount;
          resolvedEngraveSegs = res.engraveSegmentsCount;
          resolvedSummary =
            uState.previewScope === 'sheet' && itemsToExtrude.length > 1
              ? `معاينة اللوح الكامل (${itemsToExtrude.length} ملفات • ${res.partsCount} جزء مقصوص)`
              : `تجسيم ليزري 3D (${res.partsCount} جزء${res.holesCount > 0 ? ` • ${res.holesCount} فتحة تفريغ` : ''})`;
          builtHandled = true;
        }
      }

      if (!builtHandled) {
        const { panels, outerW, outerD, outerH, thickness: t } = spec.built;
        resolvedOuterW = outerW;
        resolvedOuterD = outerD;
        resolvedOuterH = outerH;

        const bevelAmt = Math.min(0.14, Math.max(0.06, t * 0.045));
        const extrudeSettings: THREE.ExtrudeGeometryOptions = {
          depth: Math.max(0.5, t - bevelAmt * 2),
          bevelEnabled: true,
          bevelThickness: bevelAmt,
          bevelSize: bevelAmt,
          bevelOffset: -bevelAmt,
          bevelSegments: 1,
          curveSegments: 18,
        };

      const registerPanel = (
        id: string,
        label: string,
        role: PanelMeshRecord['role'],
        shape: THREE.Shape,
        basePos: THREE.Vector3,
        rotEuler: THREE.Euler,
        explodeDir: THREE.Vector3,
        widthMm: number,
        heightMm: number,
        tabsX: number,
        tabsY: number,
        customDepthMm?: number,
        kinematicRoleOverride?: KinematicRole
      ) => {
        const useDepth = customDepthMm !== undefined && customDepthMm > 0 ? customDepthMm : t;
        const localBevel = Math.min(bevelAmt, Math.max(0.03, useDepth * 0.08));
        const localExtrude: THREE.ExtrudeGeometryOptions =
          customDepthMm !== undefined
            ? {
                depth: Math.max(0.4, useDepth - localBevel * 2),
                bevelEnabled: true,
                bevelThickness: localBevel,
                bevelSize: localBevel,
                bevelOffset: -localBevel,
                bevelSegments: 1,
                curveSegments: 16,
              }
            : extrudeSettings;
        const geo = new THREE.ExtrudeGeometry(shape, localExtrude);
        geo.translate(0, 0, customDepthMm !== undefined ? localBevel : bevelAmt);
        geo.computeVertexNormals();
        disposableGeos.push(geo);

        const [faceMat, edgeMat] = makePanelMaterials(role, finish);
        const mesh = new THREE.Mesh(geo, [faceMat, edgeMat]);
        mesh.castShadow = !isSoftwareGl && finish !== 'acrylic' && !xRayRef.current;
        mesh.receiveShadow = !isSoftwareGl && !xRayRef.current;
        mesh.layers.enable(1);
        mesh.userData = { panelId: id };

        const edgesGeo = new THREE.EdgesGeometry(geo, 22);
        disposableGeos.push(edgesGeo);
        const edgesMat = new THREE.LineBasicMaterial({
          color: 0x161b26,
          transparent: true,
          opacity: 0.5,
        });
        disposableMats.push(edgesMat);
        const edges = new THREE.LineSegments(edgesGeo, edgesMat);

        const group = new THREE.Group();
        group.rotation.copy(rotEuler);
        group.position.copy(basePos);
        group.add(mesh);
        group.add(edges);
        assemblyGroup.add(group);

        panelRecords.push({
          id,
          label,
          labelAr: PANEL_LABELS_AR[label] || label,
          role,
          kinematicRole: kinematicRoleOverride ?? (role === 'top' ? 'lid' : 'static'),
          group,
          mesh,
          edges,
          basePos: basePos.clone(),
          baseQuat: group.quaternion.clone(),
          explodeDir: explodeDir.clone(),
          widthMm,
          heightMm,
          tabsX,
          tabsY,
          baseColorHex: CAD_ROLE_COLORS[role],
        });
      };

      const detailParams = {
        frontWindowStyle: spec.frontWindowStyle,
        windowMargin: spec.windowMargin,
        sideHandles: spec.sideHandles,
        handlePlacement: spec.handlePlacement,
        handleWidth: spec.handleWidth,
        handleHeight: spec.handleHeight,
        handleCornerRadius: spec.handleCornerRadius,
        handleTopOffset: spec.handleTopOffset,
        handlePocketDepth: spec.handlePocketDepth,
        handleFingerCount: spec.handleFingerCount,
        effectiveKerf: spec.built.effectiveKerf,
        ventilationPattern: spec.ventilationPattern,
        thickness: t,
        partitionWallMortises: spec.partitionPlan.wallMortises,
        pegWallMortises: spec.built.pegLockPlan.wallMortises,
        hingeWallMortises: spec.built.hingePlan.wallMortises,
      };

      const targetHandleWalls = resolveHandleTargetWalls(spec.handlePlacement);

      const attachFingerJointedHandlePocket = (
        wallPanel: BuiltBoxPanel,
        wallKey: 'LEFT' | 'RIGHT' | 'FRONT' | 'BACK',
        wallPos: THREE.Vector3,
        wallRot: THREE.Euler,
        wallExplodeDir: THREE.Vector3,
        inwardSign: 1 | -1
      ) => {
        if (!targetHandleWalls.includes(wallKey)) return;
        const hSpec = resolveFingerJointHandleSpec(
          wallPanel.w,
          wallPanel.h,
          t,
          spec.built.effectiveKerf,
          detailParams
        );
        if (!hSpec.enabled || hSpec.style !== 'finger_jointed') return;
        const pocketParts = buildFingerJointHandlePocketParts(hSpec, t, spec.built.effectiveKerf);
        if (pocketParts.length === 0) return;

        const { pocketOuterW: pw, pocketOuterH: ph, pocketTotalDepth: pd } = hSpec;
        const syCenter = wallPanel.h - (hSpec.cutoutY + hSpec.cutoutH * 0.5);

        const wallFrame = new THREE.Group();
        wallFrame.position.copy(wallPos);
        wallFrame.rotation.copy(wallRot);

        const pocketRoot = new THREE.Group();
        pocketRoot.position.set(0, syCenter, inwardSign === 1 ? 0 : t);
        if (inwardSign === -1) {
          pocketRoot.rotation.set(0, Math.PI, 0);
        }
        wallFrame.add(pocketRoot);

        // Right-handed basis for left/right vertical pocket liner strips:
        // part +X (length ph) -> pocket +Y, part +Y (depth pd) -> pocket +Z, part +Z (thick t) -> pocket +X
        const vertBasisQuat = new THREE.Quaternion().setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(1, 0, 0)
          )
        );

        const pocketMats = makePanelMaterials('handle_pocket', finishRef.current);

        const edgesMat = new THREE.LineBasicMaterial({
          color: 0x1e293b,
          transparent: true,
          opacity: 0.55,
        });
        disposableMats.push(edgesMat);

        const makePartShape = (pts: [number, number][], w: number, h: number, centerY: boolean) => {
          const s = new THREE.Shape();
          pts.forEach(([px, py], i) => {
            const x = px - w * 0.5;
            const y = centerY ? h * 0.5 - py : py;
            if (i === 0) s.moveTo(x, y);
            else s.lineTo(x, y);
          });
          s.closePath();
          return s;
        };

        let primaryMesh: THREE.Mesh | null = null;
        let primaryEdges: THREE.LineSegments | null = null;

        for (const part of pocketParts) {
          const shape = makePartShape(part.pts, part.w, part.h, part.code === 'H-BACK');
          const geo = new THREE.ExtrudeGeometry(shape, {
            depth: t,
            bevelEnabled: false,
            curveSegments: 10,
          });
          geo.computeVertexNormals();
          disposableGeos.push(geo);

          const m = new THREE.Mesh(geo, pocketMats);
          m.userData.panelId = `HANDLE_POCKET_${wallKey}`;
          m.layers.enable(1);
          m.castShadow = !isSoftwareGl;
          m.receiveShadow = !isSoftwareGl;

          const eGeo = new THREE.EdgesGeometry(geo, 28);
          disposableGeos.push(eGeo);
          const eLines = new THREE.LineSegments(eGeo, edgesMat);

          const partGrp = new THREE.Group();
          partGrp.add(m);
          partGrp.add(eLines);

          if (part.code === 'H-BACK') {
            partGrp.position.set(0, 0, pd - t);
            primaryMesh = m;
            primaryEdges = eLines;
          } else if (part.code === 'H-TOP') {
            partGrp.rotation.set(Math.PI / 2, 0, 0);
            partGrp.position.set(0, ph * 0.5, 0);
          } else if (part.code === 'H-BOT') {
            partGrp.rotation.set(Math.PI / 2, 0, 0);
            partGrp.position.set(0, -ph * 0.5 + t, 0);
          } else if (part.code === 'H-L') {
            partGrp.quaternion.copy(vertBasisQuat);
            partGrp.position.set(-pw * 0.5, 0, 0);
          } else if (part.code === 'H-R') {
            partGrp.quaternion.copy(vertBasisQuat);
            partGrp.position.set(pw * 0.5 - t, 0, 0);
          }

          pocketRoot.add(partGrp);
        }

        assemblyGroup.add(wallFrame);

        if (primaryMesh && primaryEdges) {
          panelRecords.push({
            id: `HANDLE_POCKET_${wallKey}`,
            label: `${wallKey} HANDLE POCKET`,
            labelAr: `جيب مقبض بأصابع (${wallKey})`,
            role: 'handle_pocket',
            kinematicRole: 'static',
            group: wallFrame,
            mesh: primaryMesh,
            edges: primaryEdges,
            basePos: wallPos.clone(),
            baseQuat: wallFrame.quaternion.clone(),
            explodeDir: wallExplodeDir.clone().multiplyScalar(0.55),
            widthMm: Math.round(pw),
            heightMm: Math.round(ph),
            tabsX: hSpec.tabsW,
            tabsY: hSpec.tabsH,
            baseColorHex: CAD_ROLE_COLORS.handle_pocket,
          });
        }
      };

      for (const p of panels) {
        const key = p.label.toUpperCase();
        if (key === 'BOTTOM') {
          const shape = createPanelShapeFromBuilt(p, 'bottom', detailParams);
          registerPanel(
            'BOTTOM',
            'BOTTOM',
            'bottom',
            shape,
            new THREE.Vector3(0, 0, 0),
            new THREE.Euler(-Math.PI / 2, 0, 0),
            new THREE.Vector3(0, -0.75, 0),
            p.w,
            p.h,
            p.tabsX,
            p.tabsY
          );
        } else if (key === 'TOP') {
          const shape = createPanelShapeFromBuilt(p, 'top', detailParams);
          registerPanel(
            'TOP',
            'TOP',
            'top',
            shape,
            new THREE.Vector3(0, outerH - t, 0),
            new THREE.Euler(-Math.PI / 2, 0, 0),
            new THREE.Vector3(0, 1.35, 0),
            p.w,
            p.h,
            p.tabsX,
            p.tabsY
          );
        } else if (key === 'FRONT') {
          const shape = createPanelShapeFromBuilt(p, 'front', detailParams);
          const pos = new THREE.Vector3(0, 0, outerD / 2 - t);
          const rot = new THREE.Euler(0, 0, 0);
          const exp = new THREE.Vector3(0, 0, 1);
          registerPanel('FRONT', 'FRONT', 'front', shape, pos, rot, exp, p.w, p.h, p.tabsX, p.tabsY);
          attachFingerJointedHandlePocket(p, 'FRONT', pos, rot, exp, -1);
        } else if (key === 'BACK') {
          const shape = createPanelShapeFromBuilt(p, 'back', detailParams);
          const pos = new THREE.Vector3(0, 0, -outerD / 2);
          const rot = new THREE.Euler(0, 0, 0);
          const exp = new THREE.Vector3(0, 0, -1);
          registerPanel('BACK', 'BACK', 'back', shape, pos, rot, exp, p.w, p.h, p.tabsX, p.tabsY);
          attachFingerJointedHandlePocket(p, 'BACK', pos, rot, exp, 1);
        } else if (key === 'LEFT') {
          const shape = createPanelShapeFromBuilt(p, 'left', detailParams);
          const pos = new THREE.Vector3(-outerW / 2, 0, 0);
          const rot = new THREE.Euler(0, Math.PI / 2, 0);
          const exp = new THREE.Vector3(-1, 0, 0);
          registerPanel('LEFT', 'LEFT', 'left', shape, pos, rot, exp, p.w, p.h, p.tabsX, p.tabsY);
          attachFingerJointedHandlePocket(p, 'LEFT', pos, rot, exp, 1);
        } else if (key === 'RIGHT') {
          const shape = createPanelShapeFromBuilt(p, 'right', detailParams);
          const pos = new THREE.Vector3(outerW / 2 - t, 0, 0);
          const rot = new THREE.Euler(0, Math.PI / 2, 0);
          const exp = new THREE.Vector3(1, 0, 0);
          registerPanel('RIGHT', 'RIGHT', 'right', shape, pos, rot, exp, p.w, p.h, p.tabsX, p.tabsY);
          attachFingerJointedHandlePocket(p, 'RIGHT', pos, rot, exp, -1);
        }
      }

      // Automatic Interlocking Partition Grid & Cross-Halving Slotted Dividers (DIV-X & DIV-Y)
      if (spec.partitionPlan.blades.length > 0) {
        for (const blade of spec.partitionPlan.blades) {
          if (blade.pts.length < 3) continue;
          const divShape = new THREE.Shape();
          blade.pts.forEach(([px, py], idx) => {
            const sx = px - blade.spanW * 0.5;
            const sy = t + blade.bodyH - py;
            if (idx === 0) divShape.moveTo(sx, sy);
            else divShape.lineTo(sx, sy);
          });
          divShape.closePath();

          if (blade.axis === 'x_divider') {
            registerPanel(
              blade.id,
              blade.code,
              'divider',
              divShape,
              new THREE.Vector3(blade.worldAxisCoord - t * 0.5, 0, 0),
              new THREE.Euler(0, Math.PI / 2, 0),
              new THREE.Vector3(0, 0.72 + blade.index * 0.1, 0),
              Math.round(blade.spanW),
              Math.round(blade.bodyH),
              blade.tabCount,
              1
            );
          } else {
            registerPanel(
              blade.id,
              blade.code,
              'divider',
              divShape,
              new THREE.Vector3(0, 0, blade.worldAxisCoord - t * 0.5),
              new THREE.Euler(0, 0, 0),
              new THREE.Vector3(0, 1.05 + blade.index * 0.1, 0),
              Math.round(blade.spanW),
              Math.round(blade.bodyH),
              blade.tabCount,
              1
            );
          }
        }
      }

      // Interlocking Side-Wall Locking Pegs (Wedge / T-Head / Flex Snap) sliding through extended corner tenons
      if (spec.built.pegLockPlan.enabled && spec.built.pegLockPlan.placements3D.length > 0) {
        for (const peg of spec.built.pegLockPlan.placements3D) {
          if (peg.shapePts.length < 3) continue;
          const pegShape = new THREE.Shape();
          peg.shapePts.forEach(([sx, sy], idx) => {
            if (idx === 0) pegShape.moveTo(sx, sy);
            else pegShape.lineTo(sx, sy);
          });
          pegShape.closePath();

          registerPanel(
            peg.id,
            peg.code,
            'handle_pocket',
            pegShape,
            new THREE.Vector3(...peg.worldPos),
            new THREE.Euler(...peg.worldRot),
            new THREE.Vector3(...peg.explodeDir),
            Number(peg.pegLengthMm.toFixed(1)),
            Number(peg.pegHeightMm.toFixed(1)),
            1,
            1
          );
          const lastRec = panelRecords[panelRecords.length - 1];
          if (lastRec && lastRec.id === peg.id) {
            lastRec.labelAr = peg.labelAr;
          }
        }
      }

      // Parametric Living Hinge Spine / Rear Flange & Pin Hinge Knuckle Leaves / Pivot Pins
      if (spec.built.hingePlan.enabled && spec.built.hingePlan.parts3D.length > 0) {
        for (const hPart of spec.built.hingePlan.parts3D) {
          if (hPart.shapePts.length < 3) continue;
          const hShape = new THREE.Shape();
          hPart.shapePts.forEach(([sx, sy], idx) => {
            if (idx === 0) hShape.moveTo(sx, sy);
            else hShape.lineTo(sx, sy);
          });
          hShape.closePath();

          if (hPart.holeCircle) {
            addCircleHole(hShape, hPart.holeCircle[0], hPart.holeCircle[1], hPart.holeCircle[2]);
          }

          const hRole: PanelMeshRecord['role'] =
            hPart.kind === 'pivot_pin'
              ? 'divider'
              : hPart.kind === 'living_spine_slat' || hPart.kind === 'living_flange'
              ? 'top'
              : 'handle_pocket';

          registerPanel(
            hPart.id,
            hPart.code,
            hRole,
            hShape,
            new THREE.Vector3(...hPart.worldPos),
            new THREE.Euler(...hPart.worldRot),
            new THREE.Vector3(...hPart.explodeDir),
            Number(hPart.widthMm.toFixed(1)),
            Number(hPart.heightMm.toFixed(1)),
            1,
            1,
            hPart.extrudeDepthMm,
            hPart.attachesToLid ? 'lid' : 'static'
          );
          const lastRec = panelRecords[panelRecords.length - 1];
          if (lastRec && lastRec.id === hPart.id) {
            lastRec.labelAr = hPart.labelAr;
          }
        }
      }
      }

      sceneBoundsRef.current = {
        outerW: resolvedOuterW,
        outerD: resolvedOuterD,
        outerH: resolvedOuterH,
        thickness: resolvedThickness,
      };

      const hasLidPanels = panelRecords.some((r) => r.kinematicRole === 'lid');
      const hasDrawerPanels = panelRecords.some((r) => r.kinematicRole === 'drawer');

      // Build post-assembly interior usage props, lid hardware & glowing 3D motion trajectories
      buildUsagePropsAndMotionGuides({
        toolKey: uState.effectiveToolKey,
        active3DMode: uState.active3DMode,
        bounds: sceneBoundsRef.current,
        lidMethod: lidMethodRef.current,
        hasLidPanels,
        hasDrawerPanels,
        showUsageProps: showUsagePropsRef.current,
        showMotionGuides: showMotionGuidesRef.current,
        isSoftwareGl,
        usageGroup: usagePropsGroup,
        hardwareGroup,
        motionGuideGroup,
        disposableGeos,
        disposableMats,
      });

      // Avoid visual overlap between synthetic decorative back hinges and real parametric laser-cut hinges
      hardwareGroup.visible = !(
        uState.active3DMode === 'finger_box' &&
        spec.built.hingePlan.enabled &&
        lidMethodRef.current === 'hinge_back'
      );

      // Attach color-coded organizer items directly onto each MultiDrawerCabinet drawer tray so they slide out together
      if (hasDrawerPanels && showUsagePropsRef.current && uState.active3DMode !== 'svg_extrude') {
        const propColors = [0x38bdf8, 0xf59e0b, 0x34d399, 0xf472b6, 0xa78bfa];
        let trayCount = 0;
        for (const rec of panelRecords) {
          if (rec.kinematicRole === 'drawer' && rec.id.startsWith('DRAWER_TRAY_')) {
            const itemW = Math.max(8, Math.min(26, rec.widthMm * 0.42));
            const itemD = Math.max(8, Math.min(28, rec.heightMm * 0.34));
            const itemH = Math.max(5, Math.min(12, resolvedOuterH * 0.08));
            const geo = new THREE.BoxGeometry(itemW, itemD, itemH);
            const mat = new THREE.MeshStandardMaterial({
              color: propColors[trayCount % propColors.length],
              roughness: 0.45,
              metalness: 0.12,
            });
            disposableGeos.push(geo);
            disposableMats.push(mat);
            const itemMesh = new THREE.Mesh(geo, mat);
            // Tray group is rotated -PI/2 around X, so local +Z points UP (+Y in world)
            itemMesh.position.set(0, 0, resolvedThickness + itemH * 0.5 + 0.4);
            itemMesh.castShadow = !isSoftwareGl;
            itemMesh.receiveShadow = !isSoftwareGl;
            rec.group.add(itemMesh);
            trayCount++;
          }
        }
      }

      // Ground contact shadow + studio grid scale + tight dynamic shadow camera frustum (zero shadow acne!)
      const maxDim = Math.max(resolvedOuterW, resolvedOuterD, resolvedOuterH, 60);
      contactShadowMesh.scale.set(
        Math.max(40, resolvedOuterW * 1.48),
        Math.max(40, resolvedOuterD * 1.48),
        1
      );
      const gridScale = Math.max(1, maxDim / 260);
      studioGridMesh.scale.set(gridScale, gridScale, 1);

      if (!isSoftwareGl) {
        const sb = Math.max(90, maxDim * 1.15);
        keyLight.position.set(sb * 1.45, sb * 2.15, sb * 1.35);
        keyLight.shadow.camera.left = -sb;
        keyLight.shadow.camera.right = sb;
        keyLight.shadow.camera.top = sb;
        keyLight.shadow.camera.bottom = -sb;
        keyLight.shadow.camera.near = Math.max(10, sb * 0.25);
        keyLight.shadow.camera.far = sb * 6.5;
        keyLight.shadow.camera.updateProjectionMatrix();
        if (softboxLight) {
          softboxLight.position.set(0, sb * 1.55, sb * 0.95);
          softboxLight.lookAt(0, resolvedOuterH * 0.4, 0);
        }
      }

      // Build crisp 3D CAD Engineering Bounding Dimension Callouts (W × D × H)
      if (showDimensionsRef.current) {
        const hw = resolvedOuterW * 0.5;
        const hd = resolvedOuterD * 0.5;
        const off = Math.max(12, maxDim * 0.1);
        const tick = Math.max(3, maxDim * 0.025);
        const yFloor = 0.25;

        const addDimLine = (pts: number[], colorHex: number) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
          disposableGeos.push(g);
          const m = new THREE.LineBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.85,
          });
          disposableMats.push(m);
          dimensionsGroup.add(new THREE.LineSegments(g, m));
        };

        // Width (X) front callout
        const zW = hd + off;
        addDimLine(
          [
            -hw, yFloor, zW, hw, yFloor, zW,
            -hw, yFloor, hd + 2, -hw, yFloor, zW + tick,
            hw, yFloor, hd + 2, hw, yFloor, zW + tick,
          ],
          0xf3a87a
        );
        const sprW = createDimensionBadgeSprite(
          `W ${Math.round(resolvedOuterW)} mm`,
          '#F3A87A',
          disposableMats,
          disposableDimTexs
        );
        const badgeH = Math.max(9, maxDim * 0.09);
        sprW.scale.set(badgeH * 4, badgeH, 1);
        sprW.position.set(0, yFloor + badgeH * 0.35, zW + off * 0.45);
        dimensionsGroup.add(sprW);

        // Depth (Z) right callout
        const xD = hw + off;
        addDimLine(
          [
            xD, yFloor, -hd, xD, yFloor, hd,
            hw + 2, yFloor, -hd, xD + tick, yFloor, -hd,
            hw + 2, yFloor, hd, xD + tick, yFloor, hd,
          ],
          0x38bdf8
        );
        const sprD = createDimensionBadgeSprite(
          `D ${Math.round(resolvedOuterD)} mm`,
          '#38BDF8',
          disposableMats,
          disposableDimTexs
        );
        sprD.scale.set(badgeH * 4, badgeH, 1);
        sprD.position.set(xD + off * 0.55, yFloor + badgeH * 0.35, 0);
        dimensionsGroup.add(sprD);

        // Height (Y) vertical callout
        if (resolvedOuterH >= 3) {
          const xH = -hw - off;
          const zH = -hd;
          addDimLine(
            [
              xH, 0, zH, xH, resolvedOuterH, zH,
              -hw - 2, 0, zH, xH - tick, 0, zH,
              -hw - 2, resolvedOuterH, zH, xH - tick, resolvedOuterH, zH,
            ],
            0x34d399
          );
          const sprH = createDimensionBadgeSprite(
            `H ${Math.round(resolvedOuterH * 10) / 10} mm`,
            '#34D399',
            disposableMats,
            disposableDimTexs
          );
          sprH.scale.set(badgeH * 4, badgeH, 1);
          sprH.position.set(xH - off * 0.48, resolvedOuterH * 0.5, zH);
          dimensionsGroup.add(sprH);
        }
      }

      applyKinematicPose(explodeCurrentRef.current / 100, lidOpenCurrentRef.current / 100);
      updatePanelHighlightsAndVisibility();

      // Adapt orthographic frustum & perspective clip planes smoothly to any object scale (20mm..1200mm)
      frustumSize = maxDim * 2.18;
      const curW = Math.max(320, container.clientWidth);
      const curH = Math.max(240, container.clientHeight);
      const curAspect = curW / curH;
      orthoCamera.left = (-frustumSize * curAspect) / 2;
      orthoCamera.right = (frustumSize * curAspect) / 2;
      orthoCamera.top = frustumSize / 2;
      orthoCamera.bottom = -frustumSize / 2;
      orthoCamera.far = Math.max(4500, maxDim * 14);
      orthoCamera.updateProjectionMatrix();
      perspCamera.far = Math.max(4500, maxDim * 14);
      perspCamera.updateProjectionMatrix();

      // Update React HUD summary & interactive parts list
      setSceneMeta({
        outerW: Math.round(resolvedOuterW),
        outerD: Math.round(resolvedOuterD),
        outerH: Math.round(resolvedOuterH),
        thickness: resolvedThickness,
        hasLidPanels,
        hasDrawerPanels,
        partsCount: panelRecords.length,
        holesCount: resolvedHoles,
        engraveSegmentsCount: resolvedEngraveSegs,
        summaryText: resolvedSummary,
        partsList: panelRecords.slice(0, 48).map((r) => ({
          id: r.id,
          label: r.label,
          labelAr: r.labelAr,
          widthMm: r.widthMm,
          heightMm: r.heightMm,
          tabsX: r.tabsX,
          tabsY: r.tabsY,
        })),
      });
    };

    // On-demand render scheduler with Software WebGL fenceSync pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTickMs = performance.now();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTickMs) / 1000));
        lastTickMs = now;

        let needsFollowup = false;

        // 1. Optional continuous assemble/explode OR post-assembly lid/drawer open-close kinematics
        let poseChanged = false;
        if (animatingAssemblyRef.current) {
          assemblyPhaseRef.current += dt * 1.15;
          const wave = (Math.sin(assemblyPhaseRef.current - Math.PI / 2) + 1) * 0.5;
          const targetPct = Math.round(wave * 85);
          explodeCurrentRef.current = THREE.MathUtils.damp(explodeCurrentRef.current, targetPct, 9, dt);
          lidOpenCurrentRef.current = THREE.MathUtils.damp(lidOpenCurrentRef.current, 0, 12, dt);
          poseChanged = true;
          needsFollowup = true;
        } else if (Math.abs(explodeCurrentRef.current - explodeTargetRef.current) > 0.08) {
          explodeCurrentRef.current = THREE.MathUtils.damp(
            explodeCurrentRef.current,
            explodeTargetRef.current,
            10,
            dt
          );
          poseChanged = true;
          needsFollowup = true;
        } else if (explodeCurrentRef.current !== explodeTargetRef.current) {
          explodeCurrentRef.current = explodeTargetRef.current;
          poseChanged = true;
        }

        if (animatingUsageRef.current) {
          usagePhaseRef.current += dt * 1.35;
          // Smooth open -> brief dwell at open peak -> smooth close
          const rawWave = (Math.sin(usagePhaseRef.current - Math.PI / 2) + 1) * 0.62;
          const clampedOpenPct = Math.min(100, Math.max(0, rawWave * 100));
          lidOpenCurrentRef.current = THREE.MathUtils.damp(lidOpenCurrentRef.current, clampedOpenPct, 9, dt);
          explodeCurrentRef.current = THREE.MathUtils.damp(explodeCurrentRef.current, 0, 12, dt);
          poseChanged = true;
          needsFollowup = true;
        } else if (Math.abs(lidOpenCurrentRef.current - lidOpenTargetRef.current) > 0.08) {
          lidOpenCurrentRef.current = THREE.MathUtils.damp(
            lidOpenCurrentRef.current,
            lidOpenTargetRef.current,
            9,
            dt
          );
          poseChanged = true;
          needsFollowup = true;
        } else if (lidOpenCurrentRef.current !== lidOpenTargetRef.current) {
          lidOpenCurrentRef.current = lidOpenTargetRef.current;
          poseChanged = true;
        }

        if (poseChanged) {
          applyKinematicPose(explodeCurrentRef.current / 100, lidOpenCurrentRef.current / 100);
        }

        // 2. Smooth camera preset transitions (canceled automatically when user interacts)
        if (camTransitionActive) {
          activeCamera.position.x = THREE.MathUtils.damp(activeCamera.position.x, camGoalPos.x, 8, dt);
          activeCamera.position.y = THREE.MathUtils.damp(activeCamera.position.y, camGoalPos.y, 8, dt);
          activeCamera.position.z = THREE.MathUtils.damp(activeCamera.position.z, camGoalPos.z, 8, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, camGoalTarget.x, 8, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, camGoalTarget.y, 8, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, camGoalTarget.z, 8, dt);
          if (activeCamera instanceof THREE.OrthographicCamera) {
            activeCamera.zoom = THREE.MathUtils.damp(activeCamera.zoom, camGoalZoom, 8, dt);
            activeCamera.updateProjectionMatrix();
          }
          const posDist = activeCamera.position.distanceTo(camGoalPos);
          const tgtDist = controls.target.distanceTo(camGoalTarget);
          if (posDist < 0.4 && tgtDist < 0.4) {
            activeCamera.position.copy(camGoalPos);
            controls.target.copy(camGoalTarget);
            if (activeCamera instanceof THREE.OrthographicCamera) {
              activeCamera.zoom = camGoalZoom;
              activeCamera.updateProjectionMatrix();
            }
            camTransitionActive = false;
          } else {
            needsFollowup = true;
          }
        }

        controls.autoRotate = turntableRef.current && !isSoftwareGl && !camTransitionActive;
        const controlsChanged = controls.update();
        if ((controlsChanged || controls.autoRotate) && !isSoftwareGl) {
          needsFollowup = true;
        }

        renderer.render(scene, activeCamera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsFollowup) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const applyCameraPreset = (preset: CameraPresetId) => {
      const { outerW, outerD, outerH } = sceneBoundsRef.current;
      const maxDim = Math.max(outerW, outerD, outerH, 60);
      const dist = maxDim * 2.35;
      const cy = outerH * 0.48;
      camGoalTarget.set(0, cy, 0);
      camGoalZoom = 1.05;

      if (preset === 'iso') {
        camGoalPos.set(dist * 0.92, cy + dist * 0.72, dist * 1.05);
      } else if (preset === 'iso_back') {
        camGoalPos.set(-dist * 0.95, cy + dist * 0.72, -dist * 1.0);
      } else if (preset === 'corner') {
        camGoalTarget.set(outerW * 0.28, outerH * 0.62, outerD * 0.28);
        camGoalPos.set(
          outerW * 0.28 + dist * 0.56,
          outerH * 0.62 + dist * 0.44,
          outerD * 0.28 + dist * 0.56
        );
        camGoalZoom = 2.1;
      } else if (preset === 'top') {
        camGoalPos.set(0.01, cy + dist * 1.4, 0.01);
      } else if (preset === 'front') {
        camGoalPos.set(0, cy, dist * 1.32);
      } else if (preset === 'side') {
        camGoalPos.set(dist * 1.32, cy, 0);
      }

      if (isSoftwareGl) {
        activeCamera.position.copy(camGoalPos);
        controls.target.copy(camGoalTarget);
        if (activeCamera instanceof THREE.OrthographicCamera) {
          activeCamera.zoom = camGoalZoom;
          activeCamera.updateProjectionMatrix();
        }
        camTransitionActive = false;
      } else {
        camTransitionActive = true;
      }
      requestRender();
    };

    const switchCameraMode = (useOrtho: boolean) => {
      const prevCam = activeCamera;
      const nextCam = useOrtho ? orthoCamera : perspCamera;
      if (prevCam === nextCam) return;
      nextCam.position.copy(prevCam.position);
      if (nextCam instanceof THREE.OrthographicCamera) {
        nextCam.zoom = 1;
        nextCam.updateProjectionMatrix();
      } else {
        nextCam.aspect = Math.max(320, container.clientWidth) / Math.max(240, container.clientHeight);
        nextCam.updateProjectionMatrix();
      }
      activeCamera = nextCam;
      controls.object = nextCam;
      controls.update();
      requestRender();
    };

    requestRenderRef.current = requestRender;
    rebuildAssemblyRef.current = () => {
      rebuildAssembly();
      requestRender();
    };
    applyPresetRef.current = applyCameraPreset;
    switchCameraRef.current = switchCameraMode;
    applyLightingRef.current = (preset: StudioLightingId) => {
      applyStudioLighting(preset);
      updatePanelHighlightsAndVisibility();
      requestRender();
    };
    captureSnapshotRef.current = () => {
      renderer.render(scene, activeCamera);
      const dataUrl = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      const safeName = String(universalStateRef.current.effectiveToolKey || 'AxisLab_3D').replace(/[^a-zA-Z0-9_-]/g, '_');
      a.download = `AxisLab_3D_${safeName}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };

    // Cancel camera transitions immediately when user drags or zooms manually
    const onControlStart = () => {
      camTransitionActive = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    // Throttled Raycasting on layer 1 for interactive panel hover & click inspection
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverCheck = 0;

    const pickPanelAtEvent = (e: PointerEvent): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, activeCamera);
      const visibleMeshes = panelRecords.filter((r) => r.group.visible).map((r) => r.mesh);
      const hits = raycaster.intersectObjects(visibleMeshes, false);
      if (hits.length > 0) {
        return String(hits[0].object.userData?.panelId || '') || null;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved > 5) return;
      const picked = pickPanelAtEvent(e);
      setSelectedPanelId((prev) => (prev === picked ? null : picked));
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      const picked = pickPanelAtEvent(e);
      if (picked !== hoveredPanelRef.current) {
        hoveredPanelRef.current = picked;
        setHoveredPanelId(picked);
        renderer.domElement.style.cursor = picked ? 'pointer' : 'grab';
        updatePanelHighlightsAndVisibility();
        requestRender();
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      const a = w / h;
      orthoCamera.left = (-frustumSize * a) / 2;
      orthoCamera.right = (frustumSize * a) / 2;
      orthoCamera.top = frustumSize / 2;
      orthoCamera.bottom = -frustumSize / 2;
      orthoCamera.updateProjectionMatrix();
      perspCamera.aspect = a;
      perspCamera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    // Initial studio lighting, geometry build, camera framing & shader pre-warm (skipped on software WebGL)
    applyStudioLighting(lightingRef.current);
    rebuildAssembly();
    applyCameraPreset('iso');
    if (!isSoftwareGl) {
      renderer.compile(scene, activeCamera);
    }
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      disposeCurrentAssembly();
      floorGeo.dispose();
      floorMat.dispose();
      studioGridGeo.dispose();
      studioGridMat.dispose();
      gridTexStudio.dispose();
      gridTexDaylight.dispose();
      gridTexBlueprint.dispose();
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      contactShadowTex.dispose();
      birchSet.map.dispose();
      birchSet.bumpMap.dispose();
      oakSet.map.dispose();
      oakSet.bumpMap.dispose();
      walnutSet.map.dispose();
      walnutSet.bumpMap.dispose();
      mdfSet.map.dispose();
      mdfSet.bumpMap.dispose();
      plywoodEdgeTex.dispose();
      metalTex.dispose();
      envRT.dispose();
      controls.dispose();
      renderer.dispose();
      requestRenderRef.current = null;
      rebuildAssemblyRef.current = null;
      applyPresetRef.current = null;
      switchCameraRef.current = null;
      applyLightingRef.current = null;
      captureSnapshotRef.current = null;
    };
  }, [open]);

  // Real-time geometry rebuild whenever box parameters, active SVG/file, scope, stack mode, thickness, X-Ray, dimensions, finish, or usage guides change
  useEffect(() => {
    if (!open) return;
    rebuildAssemblyRef.current?.();
  }, [
    open,
    boxSpec,
    finishId,
    xRayMode,
    showDimensions,
    lidMethod,
    showUsageProps,
    showMotionGuides,
    active3DMode,
    effectiveToolKey,
    effectiveTargetItem?.svg,
    effectiveTargetItem?.id,
    allSheetItems,
    previewScope,
    stackLayersMode,
    extrudeThicknessMm,
  ]);

  useEffect(() => {
    if (!open) return;
    applyLightingRef.current?.(lightingId);
  }, [open, lightingId]);

  // Smoothly re-frame camera when switching preview scope or 3D mode
  useEffect(() => {
    if (!open) return;
    applyPresetRef.current?.('iso');
  }, [open, active3DMode, previewScope, effectiveTargetItem?.id]);

  // Update visual highlights, edge visibility, hidden panels, turntable, lid kinematics, or explode target
  useEffect(() => {
    if (!open) return;
    requestRenderRef.current?.();
  }, [open, explodePercent, isAnimatingAssembly, lidOpenPercent, isAnimatingUsage, turntableMode]);

  useEffect(() => {
    if (!open) return;
    rebuildAssemblyRef.current?.();
  }, [open, showJointEdges, hiddenPanels, selectedPanelId]);

  useEffect(() => {
    if (!open) return;
    switchCameraRef.current?.(isOrthographicIso);
  }, [open, isOrthographicIso]);

  useEffect(() => {
    if (!open || cameraPresetVersion.seq === 0) return;
    applyPresetRef.current?.(cameraPresetVersion.id);
  }, [open, cameraPresetVersion]);

  const triggerPreset = useCallback((id: CameraPresetId) => {
    setCameraPresetVersion((prev) => ({ id, seq: prev.seq + 1 }));
  }, []);

  const togglePanelHidden = useCallback((panelId: string) => {
    setHiddenPanels((prev) => ({ ...prev, [panelId]: !prev[panelId] }));
  }, []);

  const activePanelInfo = useMemo(() => {
    const targetId = selectedPanelId || hoveredPanelId;
    if (!targetId) return null;
    const foundPart = sceneMeta.partsList.find((p) => p.id === targetId);
    if (foundPart) {
      return {
        id: foundPart.id,
        title: foundPart.labelAr || foundPart.label,
        dims: `${foundPart.widthMm} × ${foundPart.heightMm} مم`,
        tabs:
          active3DMode === 'svg_extrude'
            ? foundPart.tabsX > 0
              ? `${foundPart.tabsX} فتحة تفريغ`
              : `سماكة ${extrudeThicknessMm} مم`
            : `${foundPart.tabsX} × ${foundPart.tabsY} تعشيق`,
      };
    }
    return null;
  }, [selectedPanelId, hoveredPanelId, sceneMeta.partsList, active3DMode, extrudeThicknessMm]);

  if (!open) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[120] bg-[#06080C] flex flex-col overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label="معاينة 3D أيزومترية لتعشيق أصابع الصندوق"
    >
      {/* Dedicated WebGL Mount Container (100% Unobstructed Central 3D Viewport, zero backdrop-filter over canvas) */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Minimal Top-Left / Top-Right Spec Header Bar */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 z-20 flex items-start justify-between gap-3">
        <div className="cad-elevated-overlay pointer-events-auto bg-[#0F141D] border border-[#343F52] rounded-xl px-3.5 py-2 flex items-center gap-3 max-w-[70vw]">
          <div className="w-8 h-8 rounded-lg bg-[#DA8B5C]/15 border border-[#DA8B5C]/45 flex items-center justify-center text-[#F3A87A] shrink-0">
            <i className="fa-solid fa-cube text-sm"></i>
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#F8FAFC] flex items-center gap-2 flex-wrap">
              <span className="truncate max-w-[320px]">{effectiveDisplayTitle}</span>
              <span className="px-1.5 py-0.5 rounded bg-[#182131] border border-sky-400/40 text-sky-300 font-mono text-[10px]">
                {active3DMode === 'svg_extrude'
                  ? '3D VECTOR EXTRUDE'
                  : isOrthographicIso
                  ? '3D ISO ASSEMBLY'
                  : '3D PERSPECTIVE'}
              </span>
            </div>
            <div className="text-[10px] font-mono text-[#A3AEBF] flex items-center gap-2 mt-0.5 flex-wrap">
              <span className="text-[#F3A87A] font-bold">
                {sceneMeta.outerW}×{sceneMeta.outerD}×{sceneMeta.outerH} مم
              </span>
              <span>•</span>
              <span>
                سماكة t={active3DMode === 'svg_extrude' ? extrudeThicknessMm : boxSpec.built.thickness} مم
              </span>
              {active3DMode === 'finger_box' ? (
                <>
                  <span>•</span>
                  <span className="text-sky-300">
                    أصابع: {boxSpec.built.tabsW}×{boxSpec.built.tabsD}×{boxSpec.built.tabsH}
                  </span>
                  <span>•</span>
                  <span>
                    Kerf {boxSpec.kerf.toFixed(2)} مم ({boxSpec.kerfCompensationPercent}%)
                  </span>
                  <span>•</span>
                  <span
                    className={
                      boxSpec.built.joineryTolerance.fitCategory === 'interference'
                        ? 'text-rose-300 font-bold'
                        : boxSpec.built.joineryTolerance.fitCategory === 'press'
                        ? 'text-amber-300 font-bold'
                        : boxSpec.built.joineryTolerance.fitCategory === 'snug'
                        ? 'text-emerald-300 font-bold'
                        : 'text-sky-300 font-bold'
                    }
                  >
                    Gap {boxSpec.built.joineryTolerance.predictedPhysicalGapMm >= 0 ? '+' : ''}
                    {boxSpec.built.joineryTolerance.predictedPhysicalGapMm.toFixed(2)} مم
                  </span>
                </>
              ) : (
                <>
                  <span>•</span>
                  <span className="text-sky-300">{sceneMeta.partsCount} قطعة 3D</span>
                  {sceneMeta.holesCount > 0 && (
                    <>
                      <span>•</span>
                      <span className="text-emerald-300">{sceneMeta.holesCount} تفريغ</span>
                    </>
                  )}
                  {sceneMeta.engraveSegmentsCount > 0 && (
                    <>
                      <span>•</span>
                      <span className="text-amber-300">حفر/تخطيط مفعّل</span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {activePanelInfo && (
            <div className="cad-elevated-overlay bg-[#0F141D] border border-sky-400/55 rounded-xl px-3 py-1.5 text-[11px] font-mono flex items-center gap-2.5 text-[#F8FAFC]">
              <span className="font-sans font-bold text-sky-300">{activePanelInfo.title}</span>
              <span className="text-[#475569]">|</span>
              <span>{activePanelInfo.dims}</span>
              <span className="text-[#475569]">|</span>
              <span className="text-[#F3A87A]">{activePanelInfo.tabs}</span>
            </div>
          )}

          {onOpenAssemblyGuide && isAssembledBoxCapable && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAssemblyGuide();
              }}
              data-cad-tooltip="فتح دليل التجميع التفاعلي خطوة بخطوة لتوضيح مواضع الغراء وترتيب تعشيق الأصابع"
              data-cad-tooltip-accent="copper"
              data-cad-tooltip-pos="bottom"
              aria-label="فتح دليل التجميع التفاعلي خطوة بخطوة"
              className="cad-elevated-overlay px-3 py-2 rounded-xl bg-[#1D1813] hover:bg-[#2F251D] border border-[#F5A46E]/75 hover:border-[#FDE4D0] text-[#FDE4D0] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <i className="fa-solid fa-list-check text-[#F5A46E]"></i>
              <span>دليل التجميع</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => captureSnapshotRef.current?.()}
            data-cad-tooltip="حفظ صورة PNG عالية الدقة للمشهد ثلاثي الأبعاد"
            data-cad-tooltip-accent="sky"
            data-cad-tooltip-pos="bottom"
            aria-label="حفظ صورة PNG عالية الدقة للمشهد ثلاثي الأبعاد"
            className="cad-elevated-overlay px-3 py-2 rounded-xl bg-[#131B2A] hover:bg-[#1E2E4A] border border-sky-400/70 hover:border-sky-200 text-[#E0F2FE] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <i className="fa-solid fa-camera text-sky-300"></i>
            <span>لقطة PNG</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            data-cad-tooltip="إغلاق معاينة 3D"
            data-cad-shortcut="Esc"
            data-cad-tooltip-accent="danger"
            data-cad-tooltip-pos="bottom"
            aria-label="إغلاق معاينة 3D (Esc)"
            className="cad-elevated-overlay px-3 py-2 rounded-xl bg-[#131822] hover:bg-rose-950 border border-[#475569] hover:border-rose-400 text-[#FFFFFF] hover:text-rose-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <i className="fa-solid fa-xmark"></i>
            <span>إغلاق</span>
          </button>
        </div>
      </div>

      {/* Unified Collapsible Bottom Control Dock (Zero Mid-Screen Occlusion) */}
      <div
        className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200"
        style={{
          bottom: '16px',
          width: 'min(960px, 95vw)',
          transform: dockCollapsed ? 'translateY(calc(100% - 28px))' : 'translateY(0)',
        }}
      >
        {/* Collapse / Expand Handle */}
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          data-cad-tooltip="إخفاء أو إظهار شريط التحكم"
          data-cad-shortcut="H"
          data-cad-tooltip-pos="top"
          aria-label="إخفاء أو إظهار شريط التحكم (H)"
          className="cad-elevated-overlay pointer-events-auto mb-1.5 px-3 py-0.5 rounded-t-lg rounded-b-md bg-[#05070B] hover:bg-[#1B2333] border border-[#64748B] text-[10px] font-bold text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer"
        >
          <i className={`fa-solid ${dockCollapsed ? 'fa-chevron-up' : 'fa-chevron-down'} text-[#F5A46E]`}></i>
          <span>{dockCollapsed ? 'إظهار أدوات التحكم (H)' : 'إخفاء أدوات التحكم (H)'}</span>
        </button>

        {/* Main Solid Surface Dock (no backdrop-filter over WebGL) */}
        <div className="cad-elevated-overlay pointer-events-auto w-full bg-[#10151F] border border-[#343F52] rounded-2xl overflow-hidden text-[#F1F5F9]">
          {/* Dock Header Tabs + Mode Switchers + Quick Camera Presets */}
          <div className="px-3 py-2 bg-[#141A26] border-b border-[#2B3548] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'view' as const, label: 'التفكيك والخامة والكاميرا', icon: 'fa-sliders', show: true },
                  {
                    id: 'usage' as const,
                    label:
                      active3DMode !== 'svg_extrude' && sceneMeta.hasDrawerPanels
                        ? 'الاستعمال والأدراج'
                        : active3DMode !== 'svg_extrude' && sceneMeta.hasLidPanels
                        ? 'الاستعمال وفتح الغطاء'
                        : 'الاستعمال بعد التركيب',
                    icon: 'fa-box-open',
                    show: true,
                  },
                  {
                    id: 'params' as const,
                    label: active3DMode === 'finger_box' ? 'أبعاد الصندوق الفورية' : 'السماكة والتجسيم',
                    icon: 'fa-ruler-combined',
                    show: true,
                  },
                  {
                    id: 'panels' as const,
                    label: `الأجزاء (${sceneMeta.partsCount})`,
                    icon: 'fa-layer-group',
                    show: true,
                  },
                ]
              )
                .filter((t) => t.show)
                .map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDockTab(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors border ${
                      dockTab === tab.id
                        ? 'bg-[#DA8B5C]/20 border-[#DA8B5C] text-[#F3A87A]'
                        : 'bg-[#0D1119] border-[#2B3548] text-[#A3AEBF] hover:text-white'
                    }`}
                  >
                    <i className={`fa-solid ${tab.icon} text-[10px]`}></i>
                    <span>{tab.label}</span>
                  </button>
                ))}

              {/* Instant 1-Click Lid / Drawer Open-Close Toggle Button */}
              {active3DMode !== 'svg_extrude' && (sceneMeta.hasLidPanels || sceneMeta.hasDrawerPanels) && (
                <button
                  type="button"
                  onClick={() => {
                    setIsAnimatingAssembly(false);
                    setExplodePercent(0);
                    setIsAnimatingUsage(false);
                    setLidOpenPercent((prev) => (prev > 15 ? 0 : 100));
                  }}
                  data-cad-tooltip="فتح أو إغلاق الغطاء/الأدراج مباشرة"
                  data-cad-shortcut="O"
                  data-cad-tooltip-accent="sky"
                  data-cad-tooltip-pos="top"
                  aria-label="فتح أو إغلاق الغطاء/الأدراج مباشرة (O)"
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
                    lidOpenPercent > 15 || isAnimatingUsage
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                      : 'bg-[#172234] border-sky-400/70 text-[#E0F2FE] hover:bg-[#1E2E46]'
                  }`}
                >
                  <i className={`fa-solid ${lidOpenPercent > 15 ? 'fa-box' : 'fa-box-open'} text-[9px]`}></i>
                  <span>
                    {sceneMeta.hasDrawerPanels
                      ? lidOpenPercent > 15
                        ? 'إغلاق الأدراج'
                        : 'فتح الأدراج'
                      : lidOpenPercent > 15
                      ? 'إغلاق الغطاء'
                      : 'فتح الغطاء'}
                  </span>
                </button>
              )}

              {/* Assembled Box vs Flat 3D Cut Sheet Toggle (for Box & Enclosure tools) */}
              {isAssembledBoxCapable && (
                <button
                  type="button"
                  onClick={() =>
                    setBoxDisplayMode((prev) => (prev === 'assembled' ? 'flat_sheet' : 'assembled'))
                  }
                  data-cad-tooltip="التبديل بين الصندوق المُجمَّع ثلاثي الأبعاد وتفريد قطع الليزر المسطّح"
                  data-cad-tooltip-pos="top"
                  aria-label="التبديل بين الصندوق المُجمَّع ثلاثي الأبعاد وتفريد قطع الليزر المسطّح"
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                    boxDisplayMode === 'flat_sheet'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                      : 'bg-[#0D1119] border-[#3B4B64] text-sky-200 hover:border-sky-300'
                  }`}
                >
                  {boxDisplayMode === 'assembled' ? 'عرض التفريد 3D' : 'عرض الصندوق مُجمّع'}
                </button>
              )}

              {/* Active Item vs Full Workspace Sheet Toggle */}
              {!previewOverrideItem && allSheetItems.length > 1 && (
                <button
                  type="button"
                  onClick={() => setPreviewScope((prev) => (prev === 'active' ? 'sheet' : 'active'))}
                  data-cad-tooltip="معاينة القطعة الحالية أو كامل لوح العمل بجميع ملفاته"
                  data-cad-tooltip-pos="top"
                  aria-label="معاينة القطعة الحالية أو كامل لوح العمل"
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                    previewScope === 'sheet'
                      ? 'bg-amber-500/20 border-amber-300 text-amber-100'
                      : 'bg-[#0D1119] border-[#3B4B64] text-[#F1F5F9] hover:border-amber-300'
                  }`}
                >
                  {previewScope === 'sheet' ? `كل اللوح (${allSheetItems.length})` : 'عرض كل اللوح'}
                </button>
              )}

              {/* Vertical Layer Stack Toggle for Multi-Part Extruded Designs (e.g. Mandalas) */}
              {active3DMode === 'svg_extrude' && previewScope === 'active' && sceneMeta.partsCount > 1 && (
                <button
                  type="button"
                  onClick={() => setStackLayersMode((prev) => !prev)}
                  data-cad-tooltip="تكديس الأجزاء كطبقات ثلاثية الأبعاد فوق بعضها (مثالي للماندالا والطبقات المتعددة)"
                  data-cad-tooltip-pos="top"
                  aria-label="تكديس الأجزاء كطبقات ثلاثية الأبعاد فوق بعضها"
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                    stackLayersMode
                      ? 'bg-violet-500/25 border-violet-300 text-violet-100'
                      : 'bg-[#0D1119] border-[#3B4B64] text-[#F1F5F9] hover:border-violet-300'
                  }`}
                >
                  تكديس الطبقات
                </button>
              )}
            </div>

            {/* Camera View Presets & Projection Toggle */}
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'iso', label: 'أيزومتري' },
                  { id: 'corner', label: 'الزاوية' },
                  { id: 'front', label: 'أمامي' },
                  { id: 'side', label: 'جانبي' },
                  { id: 'top', label: 'علوي' },
                  { id: 'iso_back', label: 'خلفي' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => triggerPreset(cam.id)}
                  className="px-2 py-1 rounded-md bg-[#0D1119] hover:bg-[#1B2436] border border-[#2B3548] hover:border-sky-400/60 text-[10px] font-bold text-[#CBD5E1] cursor-pointer transition-colors"
                >
                  {cam.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIsOrthographicIso((prev) => !prev)}
                data-cad-tooltip="التبديل بين الإسقاط الأيزومتري الهندسي (Orthographic) والمنظوري الواقعي (Perspective)"
                data-cad-tooltip-accent="sky"
                data-cad-tooltip-pos="top"
                aria-label="التبديل بين الإسقاط الأيزومتري والمنظوري"
                className={`px-2 py-1 rounded-md border text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                  isOrthographicIso
                    ? 'bg-sky-500/25 border-sky-300 text-[#FFFFFF]'
                    : 'bg-[#0D1119] border-[#3B4B64] text-[#CBD5E1]'
                }`}
              >
                {isOrthographicIso ? 'Ortho' : 'Persp'}
              </button>
            </div>
          </div>

          {/* TAB 1: Exploded View, Studio Lighting, Inspection Modes & PBR Material Finishes */}
          {dockTab === 'view' && (
            <div className="px-3.5 py-2.5 space-y-2.5">
              {/* Row 1: Exploded Assembly Slider + Pro CAD Inspection Tools */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 flex-1 min-w-[260px]">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAnimatingUsage(false);
                      setLidOpenPercent(0);
                      setIsAnimatingAssembly((prev) => !prev);
                    }}
                    data-cad-tooltip="تشغيل/إيقاف حركة التجميع والتفكيك التلقائي"
                    data-cad-shortcut="Space"
                    data-cad-tooltip-accent="sky"
                    data-cad-tooltip-pos="top"
                    aria-label="تشغيل أو إيقاف حركة التجميع والتفكيك التلقائي (Space)"
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                      isAnimatingAssembly
                        ? 'bg-sky-500/25 border-sky-300 text-[#FFFFFF]'
                        : 'bg-[#171E2C] hover:bg-[#232F46] border-[#475569] text-[#FFFFFF]'
                    }`}
                  >
                    <i className={`fa-solid ${isAnimatingAssembly ? 'fa-pause' : 'fa-play'} text-[10px]`}></i>
                    <span>{isAnimatingAssembly ? 'إيقاف التجميع' : 'محاكاة التعشيق'}</span>
                  </button>

                  <div className="flex-1 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#F1F5F9] font-bold">التفكيك الهندسي (Exploded View)</span>
                      <span className="font-mono text-[#F8B488] font-bold">{explodePercent}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={explodePercent}
                      onChange={(e) => {
                        setIsAnimatingAssembly(false);
                        setIsAnimatingUsage(false);
                        setLidOpenPercent(0);
                        setExplodePercent(Number(e.target.value));
                      }}
                      className="w-full h-1.5 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Pro CAD Viewport Inspection Switches */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowDimensions((prev) => !prev)}
                    data-cad-tooltip="إظهار أو إخفاء خطوط الأبعاد الهندسية ثلاثية الأبعاد"
                    data-cad-shortcut="D"
                    data-cad-tooltip-accent="copper"
                    data-cad-tooltip-pos="top"
                    aria-label="إظهار أو إخفاء خطوط الأبعاد الهندسية ثلاثية الأبعاد (D)"
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
                      showDimensions
                        ? 'bg-[#F5A46E]/25 border-[#F5A46E] text-[#FDE4D0]'
                        : 'bg-[#0D1119] border-[#3B4B64] text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-ruler-horizontal text-[9px]"></i>
                    <span>الأبعاد 3D</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setXRayMode((prev) => !prev)}
                    data-cad-tooltip="وضع الأشعة السينية الشفاف لفحص التعشيق والفواصل الداخلية"
                    data-cad-shortcut="X"
                    data-cad-tooltip-accent="sky"
                    data-cad-tooltip-pos="top"
                    aria-label="وضع الأشعة السينية الشفاف لفحص التعشيق والفواصل الداخلية (X)"
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
                      xRayMode
                        ? 'bg-sky-500/25 border-sky-300 text-[#FFFFFF]'
                        : 'bg-[#0D1119] border-[#3B4B64] text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-x-ray text-[9px]"></i>
                    <span>X-Ray</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTurntableMode((prev) => !prev)}
                    data-cad-tooltip="دوران استعراضي تلقائي 360° حول النموذج"
                    data-cad-shortcut="T"
                    data-cad-tooltip-pos="top"
                    aria-label="دوران استعراضي تلقائي 360 درجة حول النموذج (T)"
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
                      turntableMode
                        ? 'bg-violet-500/25 border-violet-300 text-violet-100'
                        : 'bg-[#0D1119] border-[#3B4B64] text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-rotate text-[9px]"></i>
                    <span>دوران 360°</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowJointEdges((prev) => !prev)}
                    data-cad-tooltip="إظهار أو إخفاء حواف القص والتعشيق"
                    data-cad-tooltip-pos="top"
                    aria-label="إظهار أو إخفاء حواف القص والتعشيق"
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                      showJointEdges
                        ? 'bg-emerald-500/20 border-emerald-300 text-emerald-100'
                        : 'bg-[#0D1119] border-[#3B4B64] text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    حواف CAD
                  </button>
                </div>
              </div>

              {/* Row 2: 8 PBR Material Finish Swatches + 3 Studio Lighting Environments */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2B3548] flex-wrap">
                <div className="flex items-center gap-1 flex-wrap">
                  {FINISH_OPTIONS.map((fin) => (
                    <button
                      key={fin.id}
                      type="button"
                      onClick={() => {
                        setXRayMode(false);
                        setFinishId(fin.id);
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                        !xRayMode && finishId === fin.id
                          ? 'bg-[#1C2536] border-[#F5A46E] text-[#FFFFFF]'
                          : 'bg-[#0D1119] border-[#3B4B64] text-[#CBD5E1] hover:text-white'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/40 inline-block"
                        style={{ backgroundColor: fin.swatch }}
                      />
                      <span>{fin.label}</span>
                    </button>
                  ))}
                </div>

                {/* Studio Lighting Environment Selector */}
                <div className="flex items-center gap-1 bg-[#05070B] border border-[#3B4B64] rounded-lg p-0.5">
                  {LIGHTING_OPTIONS.map((lit) => (
                    <button
                      key={lit.id}
                      type="button"
                      onClick={() => setLightingId(lit.id)}
                      data-cad-tooltip={`إضاءة الاستوديو: ${lit.label}`}
                      data-cad-tooltip-pos="top"
                      aria-label={`إضاءة الاستوديو: ${lit.label}`}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                        lightingId === lit.id
                          ? 'bg-[#22304A] text-[#FFFFFF] border border-sky-400/50'
                          : 'text-[#CBD5E1] hover:text-white border border-transparent'
                      }`}
                    >
                      <i className={`fa-solid ${lit.icon} text-[9px]`}></i>
                      <span>{lit.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 1.5: Post-Assembly Usage Simulation, Lid-Opening Mechanisms & Practical Guide */}
          {dockTab === 'usage' && (
            <div className="px-3.5 py-2.5 space-y-2.5">
              {/* Row 1: Interactive Open/Close Kinematics Slider + Usage Props & Motion Path Toggles */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                {active3DMode !== 'svg_extrude' && (sceneMeta.hasLidPanels || sceneMeta.hasDrawerPanels) ? (
                  <div className="flex items-center gap-2.5 flex-1 min-w-[270px]">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAnimatingAssembly(false);
                        setExplodePercent(0);
                        setIsAnimatingUsage((prev) => !prev);
                      }}
                      title="تشغيل/إيقاف محاكاة فتح وإغلاق الغطاء أو الأدراج تلقائياً"
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                        isAnimatingUsage
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-[#171E2C] hover:bg-[#212B3E] border-[#343F52] text-[#F1F5F9]'
                      }`}
                    >
                      <i className={`fa-solid ${isAnimatingUsage ? 'fa-pause' : 'fa-play'} text-[10px]`}></i>
                      <span>
                        {isAnimatingUsage
                          ? 'إيقاف الحركة'
                          : sceneMeta.hasDrawerPanels
                          ? 'محاكاة سحب الأدراج'
                          : 'محاكاة فتح الغطاء'}
                      </span>
                    </button>

                    <div className="flex-1 flex flex-col gap-0.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-[#CBD5E1] font-bold">
                          {sceneMeta.hasDrawerPanels ? 'نسبة سحب الأدراج (Drawer Pull)' : 'نسبة فتح الغطاء (Lid Open)'}
                        </span>
                        <span className="font-mono text-emerald-300 font-bold">{lidOpenPercent}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={lidOpenPercent}
                        onChange={(e) => {
                          setIsAnimatingAssembly(false);
                          setExplodePercent(0);
                          setIsAnimatingUsage(false);
                          setLidOpenPercent(Number(e.target.value));
                        }}
                        className="w-full h-1.5 cursor-pointer"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] font-bold text-[#CBD5E1] flex items-center gap-2">
                    <i className="fa-solid fa-circle-info text-sky-400"></i>
                    <span>{usageGuide.titleAr}</span>
                  </div>
                )}

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowUsageProps((prev) => !prev)}
                    title="إظهار أو إخفاء مجسمات ومحتويات الاستعمال الواقعي داخل الصندوق أو مسطرة المعايرة"
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                      showUsageProps
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-[#0D1119] border-[#2B3548] text-[#A3AEBF] hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-cubes-stacked text-[9px]"></i>
                    <span>محتويات الاستعمال</span>
                  </button>

                  {active3DMode !== 'svg_extrude' && (sceneMeta.hasLidPanels || sceneMeta.hasDrawerPanels) && (
                    <button
                      type="button"
                      onClick={() => setShowMotionGuides((prev) => !prev)}
                      title="إظهار أو إخفاء أسهم ومسار حركة الغطاء أو الأدراج ثلاثية الأبعاد"
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                        showMotionGuides
                          ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                          : 'bg-[#0D1119] border-[#2B3548] text-[#A3AEBF] hover:text-white'
                      }`}
                    >
                      <i className="fa-solid fa-route text-[9px]"></i>
                      <span>مسار الحركة 3D</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Row 2: 5 Selectable Lid-Opening Methods (for all lidded boxes) */}
              {usageGuide.supportsLidMethods && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#222B3B] flex-wrap">
                  <span className="text-[10px] font-bold text-[#CBD5E1] shrink-0">
                    طريقة فتح الغطاء:
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap flex-1">
                    {LID_OPENING_METHODS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setIsAnimatingAssembly(false);
                          setExplodePercent(0);
                          setLidMethod(m.id);
                          if (lidOpenPercent < 20 && !isAnimatingUsage) {
                            setLidOpenPercent(78);
                          }
                        }}
                        title={m.descriptionAr}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                          lidMethod === m.id
                            ? 'bg-[#DA8B5C]/20 border-[#DA8B5C] text-[#F3A87A]'
                            : 'bg-[#0D1119] border-[#2B3548] text-[#A3AEBF] hover:text-white hover:border-sky-400/50'
                        }`}
                      >
                        <i className={`fa-solid ${m.icon} text-[9px]`}></i>
                        <span>{m.shortAr}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Row 3: Context-Aware Post-Assembly Usage & Assembly Instructions */}
              <div className="bg-[#0B0F17] border border-[#273247] rounded-xl px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-extrabold text-[#F8FAFC] flex items-center gap-1.5">
                    <i className="fa-solid fa-screwdriver-wrench text-[#F3A87A] text-[10px]"></i>
                    <span>{usageGuide.titleAr}</span>
                  </span>
                  <span className="text-[10px] font-mono text-sky-300 font-bold">
                    {usageGuide.capacityText}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5">
                  {usageGuide.stepsAr.map((stepText, idx) => (
                    <div
                      key={idx}
                      className="bg-[#111826] border border-[#232E42] rounded-lg px-2.5 py-1.5 text-[10px] text-[#CBD5E1] leading-relaxed flex items-start gap-1.5"
                    >
                      <span className="w-4 h-4 rounded-md bg-[#DA8B5C]/20 border border-[#DA8B5C]/45 text-[#F3A87A] font-mono font-bold text-[9px] flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{stepText}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Real-Time Box Parameters OR Universal Extrusion Thickness & Stack Settings */}
          {dockTab === 'params' && active3DMode !== 'finger_box' && (
            <div className="px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[10px]">
              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-3 py-2">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">سماكة التجسيم 3D (Material Thickness)</span>
                  <span className="font-mono text-sky-300 font-bold">{extrudeThicknessMm.toFixed(1)} مم</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={0.5}
                  value={extrudeThicknessMm}
                  onChange={(e) => {
                    const nextT = Number(e.target.value);
                    setExtrudeThicknessMm(nextT);
                    if (paramValues.thickness !== undefined && !previewOverrideItem) {
                      onParamChange('thickness', nextT);
                    }
                  }}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-3 py-2 flex flex-col justify-between">
                <span className="text-[#CBD5E1] font-bold">طريقة الترتيب ثلاثي الأبعاد</span>
                <div className="flex items-center gap-1.5 mt-1">
                  <button
                    type="button"
                    onClick={() => setStackLayersMode(false)}
                    className={`flex-1 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                      !stackLayersMode
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#131A27] border-[#2B3548] text-[#94A3B8]'
                    }`}
                  >
                    مسطّح على اللوح
                  </button>
                  <button
                    type="button"
                    onClick={() => setStackLayersMode(true)}
                    disabled={previewScope === 'sheet'}
                    className={`flex-1 py-1 rounded text-[10px] font-bold border cursor-pointer disabled:opacity-40 ${
                      stackLayersMode
                        ? 'bg-violet-500/20 border-violet-400 text-violet-200'
                        : 'bg-[#131A27] border-[#2B3548] text-[#94A3B8]'
                    }`}
                  >
                    تكديس طبقي 3D
                  </button>
                </div>
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-3 py-2 flex flex-col justify-between">
                <span className="text-[#CBD5E1] font-bold">ملخص الهندسة ثلاثية الأبعاد</span>
                <div className="text-[10px] font-mono text-emerald-300 mt-1 truncate">
                  {sceneMeta.summaryText || `${sceneMeta.outerW}×${sceneMeta.outerD}×${sceneMeta.outerH} مم`}
                </div>
              </div>
            </div>
          )}

          {dockTab === 'params' && active3DMode === 'finger_box' && (
            <div className="px-3.5 py-2.5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 text-[10px]">
              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">العرض X</span>
                  <span className="font-mono text-[#F3A87A] font-bold">{boxSpec.width} مم</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={400}
                  step={5}
                  value={boxSpec.width}
                  onChange={(e) => onParamChange('width', Number(e.target.value))}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">العمق Y</span>
                  <span className="font-mono text-[#F3A87A] font-bold">{boxSpec.depth} مم</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={400}
                  step={5}
                  value={boxSpec.depth}
                  onChange={(e) => onParamChange('depth', Number(e.target.value))}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">الارتفاع Z</span>
                  <span className="font-mono text-[#F3A87A] font-bold">{boxSpec.height} مم</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={300}
                  step={5}
                  value={boxSpec.height}
                  onChange={(e) => onParamChange('height', Number(e.target.value))}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">السماكة t</span>
                  <span className="font-mono text-sky-300 font-bold">{boxSpec.thickness} مم</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={0.5}
                  value={boxSpec.thickness}
                  onChange={(e) => onParamChange('thickness', Number(e.target.value))}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">عرض السن</span>
                  <span className="font-mono text-emerald-300 font-bold">{boxSpec.tabWidth} مم</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={36}
                  step={1}
                  value={boxSpec.tabWidth}
                  onChange={(e) => {
                    onParamChange('fingerMode', 'عرض سن مخصص (Manual Tab Width)');
                    onParamChange('tabWidth', Number(e.target.value));
                  }}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5 flex flex-col justify-between">
                <span className="text-[#CBD5E1] font-bold">الغطاء العلوي</span>
                <button
                  type="button"
                  onClick={() =>
                    onParamChange('isClosed', boxSpec.isClosed ? 'مفتوح (5 أوجه)' : 'مغلق (6 أوجه)')
                  }
                  className={`mt-1 w-full py-1 rounded text-[10px] font-bold border cursor-pointer ${
                    boxSpec.isClosed
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-amber-500/20 border-amber-400 text-amber-200'
                  }`}
                >
                  {boxSpec.isClosed ? 'مغلق (6 أوجه)' : 'مفتوح (5 أوجه)'}
                </button>
              </div>

              {/* Row 2: Live Finger Joint Clearance & Kerf Compensation Controls */}
              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">الكيرف Kerf</span>
                  <span className="font-mono text-rose-300 font-bold">{boxSpec.kerf.toFixed(2)} مم</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.01}
                  value={boxSpec.kerf}
                  onChange={(e) => onParamChange('kerf', Number(e.target.value))}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">تعويض الكيرف</span>
                  <span className="font-mono text-amber-300 font-bold">{boxSpec.kerfCompensationPercent}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150}
                  step={5}
                  value={boxSpec.kerfCompensationPercent}
                  onChange={(e) => onParamChange('kerfCompensationPercent', Number(e.target.value))}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5 col-span-2">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">خلوص تعشيق الأصابع</span>
                  <span className="font-mono text-sky-300 font-bold">
                    {boxSpec.built.joineryTolerance.totalTargetClearanceMm >= 0 ? '+' : ''}
                    {boxSpec.built.joineryTolerance.totalTargetClearanceMm.toFixed(2)} مم
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.25}
                  max={0.5}
                  step={0.01}
                  value={boxSpec.built.joineryTolerance.totalTargetClearanceMm}
                  onChange={(e) => {
                    onParamChange('fitTolerance', 'تخصيص دقيق للخلوص والكيرف (Custom Tolerance)');
                    onParamChange('jointClearance', Number(e.target.value));
                  }}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-[#2B3548] rounded-lg px-2.5 py-1.5 col-span-2">
                <div className="flex justify-between mb-1">
                  <span className="text-[#CBD5E1] font-bold">تفاوت عمق السن</span>
                  <span className="font-mono text-emerald-300 font-bold">
                    {boxSpec.fingerDepthAllowance >= 0 ? '+' : ''}
                    {boxSpec.fingerDepthAllowance.toFixed(2)} مم ({boxSpec.built.joineryTolerance.jointDepthMm.toFixed(2)})
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.25}
                  max={0.35}
                  step={0.02}
                  value={boxSpec.fingerDepthAllowance}
                  onChange={(e) => onParamChange('fingerDepthAllowance', Number(e.target.value))}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-amber-500/35 rounded-lg px-2.5 py-1.5 col-span-2">
                <div className="flex justify-between mb-1">
                  <span className="text-amber-200 font-bold">
                    <i className="fa-solid fa-table-cells ml-1 text-amber-400"></i>
                    أعمدة شبكة التقسيم (X)
                  </span>
                  <span className="font-mono text-amber-300 font-bold">
                    {boxSpec.partitionPlan.config.cols} أعمدة ({boxSpec.partitionPlan.totalCompartments} خانة)
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={1}
                  value={boxSpec.partitionPlan.config.cols}
                  onChange={(e) => onParamChange('partitionGridCols', Number(e.target.value))}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>

              <div className="bg-[#0B0F17] border border-amber-500/35 rounded-lg px-2.5 py-1.5 col-span-2">
                <div className="flex justify-between mb-1">
                  <span className="text-amber-200 font-bold">
                    <i className="fa-solid fa-grip-lines ml-1 text-amber-400"></i>
                    صفوف شبكة التقسيم (Y)
                  </span>
                  <span className="font-mono text-amber-300 font-bold">
                    {boxSpec.partitionPlan.config.rows} صفوف ({boxSpec.partitionPlan.blades.length} فاصل)
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={1}
                  value={boxSpec.partitionPlan.config.rows}
                  onChange={(e) => onParamChange('partitionGridRows', Number(e.target.value))}
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* TAB 3: Individual Part / Panel Visibility & Inspection (Universal for Boxes + All Extruded Files) */}
          {dockTab === 'panels' && (
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap max-h-28 overflow-y-auto">
              <div className="flex items-center gap-1.5 flex-wrap">
                {sceneMeta.partsList.map((p) => {
                  const isHidden = Boolean(hiddenPanels[p.id]);
                  const isSel = selectedPanelId === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center rounded-lg border overflow-hidden text-[10px] ${
                        isSel
                          ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                          : isHidden
                          ? 'bg-[#0A0D14] border-[#232B3A] text-[#64748B]'
                          : 'bg-[#151C29] border-[#313D52] text-[#E2E8F0]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedPanelId((prev) => (prev === p.id ? null : p.id))}
                        className="px-2 py-1 font-mono font-bold cursor-pointer hover:text-sky-300"
                      >
                        {p.label} ({p.widthMm}×{p.heightMm})
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePanelHidden(p.id)}
                        title={isHidden ? 'إظهار الجزء' : 'إخفاء الجزء لمعاينة الداخل'}
                        className="px-1.5 py-1 border-r border-[#2B3548] hover:bg-[#222D40] cursor-pointer"
                      >
                        <i className={`fa-solid ${isHidden ? 'fa-eye-slash text-rose-400' : 'fa-eye text-emerald-400'}`}></i>
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 text-[10px] font-mono text-[#A3AEBF]">
                <span>إجمالي الأجزاء: <b className="text-sky-300">{sceneMeta.partsCount}</b></span>
                <button
                  type="button"
                  onClick={() => {
                    setHiddenPanels({});
                    setSelectedPanelId(null);
                  }}
                  className="px-2 py-1 rounded bg-[#18202F] hover:bg-[#243047] border border-[#343F52] text-[#F1F5F9] font-sans font-bold cursor-pointer"
                >
                  إظهار الكل
                </button>
              </div>
            </div>
          )}

          {/* Subtle Bottom Helper Strip */}
          <div className="px-3.5 py-1 bg-[#0B0F17] border-t border-[#232C3D] flex items-center justify-between text-[10px] text-[#7F8CA3]">
            <span>اسحب للدوران الحر • عجلة الفأرة للتكبير • اختصار O لفتح/إغلاق الغطاء • Space للتفكيك • X للأشعة السينية</span>
            <span className="font-mono truncate max-w-[320px]">{effectiveDisplayTitle}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
