import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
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
  isSpecializedAssembledBoxTool,
  type UniversalPanelRecord,
  type UniversalRole,
} from '../engines/AxisLab_Universal3DBuilder';
import {
  buildBoxAssemblyPlan,
  buildAssemblyStepVisualGuides,
  type AssemblyGlueMode,
  type BoxAssemblyPlan,
} from '../engines/AxisLab_BoxAssemblyPlanner';

export interface BoxAssemblyGuideModalProps {
  open: boolean;
  onClose: () => void;
  toolName: string;
  toolKey?: string;
  paramValues: Record<string, any>;
  onOpenFull3D?: () => void;
}

const PANEL_LABELS_AR: Record<string, string> = {
  BOTTOM: 'القاعدة (BOTTOM)',
  TOP: 'الغطاء العلوي (TOP)',
  FRONT: 'الواجهة الأمامية (FRONT)',
  BACK: 'الواجهة الخلفية (BACK)',
  LEFT: 'الجانب الأيسر (LEFT)',
  RIGHT: 'الجانب الأيمن (RIGHT)',
};

const ROLE_COLORS: Record<UniversalRole, number> = {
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

function parseClosedFlag(paramValues: Record<string, any>): boolean {
  const raw = paramValues.isClosed;
  if (typeof raw === 'boolean') return raw;
  const s = String(raw ?? 'مغلق (6 أوجه)');
  if (s.includes('مفتوح') || s.includes('5') || s.toLowerCase() === 'false') return false;
  return true;
}

function createBirchGrainTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e5c8a0';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 2) {
      const wave = Math.sin(y * 0.045) * 0.5 + Math.sin(y * 0.13) * 0.35;
      ctx.fillStyle = wave > 0.15 ? 'rgba(176,130,84,0.18)' : 'rgba(245,225,196,0.14)';
      ctx.fillRect(0, y, 512, 2);
    }
    ctx.strokeStyle = 'rgba(138,94,54,0.22)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 28; i++) {
      const y0 = (i / 28) * 512;
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 24) {
        const y = y0 + Math.sin(x * 0.015 + i * 0.7) * 5;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.012, 0.012);
  tex.anisotropy = Math.min(8, maxAniso || 1);
  return tex;
}

function createWorkbenchGridTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const step = 32;
    ctx.lineWidth = 1;
    for (let i = 0; i <= size; i += step) {
      const major = i % (step * 4) === 0;
      ctx.strokeStyle = major ? 'rgba(56,189,248,0.22)' : 'rgba(148,163,184,0.09)';
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'destination-in';
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso || 1);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
    grad.addColorStop(0, 'rgba(0,0,0,0.58)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addRoundedRectHole(
  shape: THREE.Shape,
  cx: number,
  cy: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.max(0.2, Math.min(r, w * 0.48, h * 0.48));
  const x = cx - w * 0.5;
  const y = cy - h * 0.5;
  const hole = new THREE.Path();
  hole.moveTo(x + rr, y);
  hole.lineTo(x + w - rr, y);
  hole.quadraticCurveTo(x + w, y, x + w, y + rr);
  hole.lineTo(x + w, y + h - rr);
  hole.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  hole.lineTo(x + rr, y + h);
  hole.quadraticCurveTo(x, y + h, x, y + h - rr);
  hole.lineTo(x, y + rr);
  hole.quadraticCurveTo(x, y, x + rr, y);
  hole.closePath();
  shape.holes.push(hole);
}

function addCircleHole(shape: THREE.Shape, cx: number, cy: number, radius: number) {
  if (radius < 0.35) return;
  const hole = new THREE.Path();
  hole.absarc(cx, cy, radius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
}

function createPanelShapeFromBuilt(
  panel: BuiltBoxPanel,
  role: UniversalRole,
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
    thickness: number;
    partitionWallMortises?: PartitionWallMortise[];
    pegWallMortises?: PegTenonMortiseSlot[];
    hingeWallMortises?: HingeMortiseSlot[];
  }
): THREE.Shape {
  const shape = new THREE.Shape();
  const halfW = panel.w * 0.5;
  const halfH = panel.h * 0.5;

  panel.pts.forEach(([px, py], idx) => {
    const lx = px - panel.ox;
    const ly = py - panel.oy;
    const sx = lx - halfW;
    const sy = role === 'bottom' || role === 'top' ? halfH - ly : panel.h - ly;
    if (idx === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  });
  shape.closePath();

  if (role === 'front' && params.frontWindowStyle && !params.frontWindowStyle.includes('بدون')) {
    const margin = Math.max(10, Math.min(params.windowMargin || 16, Math.min(panel.w, panel.h) * 0.34));
    const winW = panel.w - margin * 2;
    const winH = panel.h - margin * 2;
    if (winW >= 18 && winH >= 14) {
      addRoundedRectHole(shape, 0, panel.h * 0.5, winW, winH, 6);
    }
  }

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

  if (params.partitionWallMortises && params.partitionWallMortises.length > 0) {
    const wallKey = role.toUpperCase();
    for (const m of params.partitionWallMortises) {
      if (m.wall !== wallKey) continue;
      const mCx = m.x + m.w * 0.5 - halfW;
      const mCy =
        role === 'bottom' || role === 'top'
          ? halfH - (m.y + m.h * 0.5)
          : panel.h - (m.y + m.h * 0.5);
      addRoundedRectHole(shape, mCx, mCy, m.w, m.h, 0.15);
    }
  }

  if ((role === 'left' || role === 'right') && params.pegWallMortises && params.pegWallMortises.length > 0) {
    const wallKey = role.toUpperCase();
    for (const slot of params.pegWallMortises) {
      if (slot.wall !== wallKey) continue;
      const sCx = slot.x + slot.w * 0.5 - halfW;
      const sCy = panel.h - (slot.y + slot.h * 0.5);
      addRoundedRectHole(shape, sCx, sCy, slot.w, slot.h, 0.12);
    }
  }

  if (params.hingeWallMortises && params.hingeWallMortises.length > 0) {
    const wallKey = role.toUpperCase();
    for (const slot of params.hingeWallMortises) {
      if (slot.wall !== wallKey) continue;
      const sCx = slot.x + slot.w * 0.5 - halfW;
      const sCy =
        role === 'bottom' || role === 'top'
          ? halfH - (slot.y + slot.h * 0.5)
          : panel.h - (slot.y + slot.h * 0.5);
      addRoundedRectHole(shape, sCx, sCy, slot.w, slot.h, 0.12);
    }
  }

  return shape;
}

const GLUE_MODE_META: Record<
  AssemblyGlueMode,
  { labelAr: string; icon: string; colorClass: string; surfaceClass: string }
> = {
  glue_required: {
    labelAr: 'تطبيق غراء على الحواف المحددة',
    icon: 'fa-droplet',
    colorClass: 'text-amber-300',
    surfaceClass: 'bg-amber-500/15 border-amber-400/50 text-amber-200',
  },
  dry_fit: {
    labelAr: 'تركيب جاف بدون غراء (Dry-Fit)',
    icon: 'fa-hand-sparkles',
    colorClass: 'text-emerald-300',
    surfaceClass: 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200',
  },
  optional_lid: {
    labelAr: 'بدون غراء — غطاء/درج متحرك',
    icon: 'fa-box-open',
    colorClass: 'text-emerald-300',
    surfaceClass: 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200',
  },
  clamp_cure: {
    labelAr: 'تثبيت وتجفيف نهائي 25 دقيقة',
    icon: 'fa-check-double',
    colorClass: 'text-sky-300',
    surfaceClass: 'bg-sky-500/15 border-sky-400/50 text-sky-200',
  },
};

export const BoxAssemblyGuideModal: React.FC<BoxAssemblyGuideModalProps> = ({
  open,
  onClose,
  toolName,
  toolKey = 'FingerJointBox',
  paramValues,
  onOpenFull3D,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [currentStepIdx, setCurrentStepIdx] = useState<number>(0);
  const [stepProgress, setStepProgress] = useState<number>(100);
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(false);
  const [showGlueBeads, setShowGlueBeads] = useState<boolean>(true);
  const [showArrows, setShowArrows] = useState<boolean>(true);
  const [showUpcomingGhost, setShowUpcomingGhost] = useState<boolean>(true);
  const [glueTopLid, setGlueTopLid] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [webglLost, setWebglLost] = useState<boolean>(false);
  const [assemblyPlan, setAssemblyPlan] = useState<BoxAssemblyPlan | null>(null);

  const effectiveToolKey = isSpecializedAssembledBoxTool(toolKey) ? toolKey : 'FingerJointBox';
  const isPrimaryFingerBox =
    effectiveToolKey === 'FingerJointBox' ||
    effectiveToolKey === 'PartitionGridBox' ||
    effectiveToolKey === 'UnfoldedLabeledBox';

  // Live parametric box spec
  const boxSpec = useMemo(() => {
    const width = Math.max(30, Math.min(450, Number(paramValues.width ?? paramValues.boxWidth ?? 150) || 150));
    const depth = Math.max(30, Math.min(450, Number(paramValues.depth ?? paramValues.boxDepth ?? 100) || 100));
    const height = Math.max(25, Math.min(350, Number(paramValues.height ?? paramValues.boxHeight ?? 80) || 80));
    const thickness = Math.max(1, Math.min(10, Number(paramValues.thickness ?? 3) || 3));
    const tabWidth = Math.max(5, Math.min(40, Number(paramValues.tabWidth ?? 15) || 15));
    const rawKerf = paramValues.kerf !== undefined && paramValues.kerf !== '' ? Number(paramValues.kerf) : 0.15;
    const kerf = Math.max(0, Math.min(0.6, Number.isFinite(rawKerf) ? rawKerf : 0.15));
    const rawClearance =
      paramValues.jointClearance !== undefined && paramValues.jointClearance !== ''
        ? Number(paramValues.jointClearance)
        : 0;
    const jointClearance = Math.max(-0.25, Math.min(0.5, Number.isFinite(rawClearance) ? rawClearance : 0));
    const rawKerfComp =
      paramValues.kerfCompensationPercent !== undefined && paramValues.kerfCompensationPercent !== ''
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
    const internalDividerCount = Math.max(
      0,
      Math.min(5, Math.round(Number(paramValues.internalDividerCount ?? 0) || 0))
    );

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

    return {
      width,
      depth,
      height,
      thickness,
      tabWidth,
      kerf,
      isClosed,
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
      internalDividerCount,
      partitionPlan,
      built,
    };
  }, [paramValues, effectiveToolKey]);

  // Reset to step 0 when modal opens or tool changes
  useEffect(() => {
    if (!open) return;
    setCurrentStepIdx(0);
    setStepProgress(100);
    setIsAutoPlaying(false);
    setWebglLost(false);
  }, [open, effectiveToolKey]);

  // Refs for persistent Three.js lifecycle
  const currentStepIdxRef = useRef(currentStepIdx);
  const stepProgressTargetRef = useRef(stepProgress);
  const stepProgressCurrentRef = useRef(stepProgress);
  const showGlueBeadsRef = useRef(showGlueBeads);
  const showArrowsRef = useRef(showArrows);
  const showUpcomingGhostRef = useRef(showUpcomingGhost);
  const glueTopLidRef = useRef(glueTopLid);
  const planRef = useRef<BoxAssemblyPlan | null>(null);
  const boxSpecRef = useRef(boxSpec);
  const paramValuesRef = useRef(paramValues);
  const effectiveToolKeyRef = useRef(effectiveToolKey);
  const isPrimaryFingerBoxRef = useRef(isPrimaryFingerBox);
  const toolNameRef = useRef(toolName);

  const requestRenderRef = useRef<(() => void) | null>(null);
  const syncStepSceneRef = useRef<((animateCamera: boolean) => void) | null>(null);
  const rebuildPlanRef = useRef<(() => void) | null>(null);
  const captureSnapshotRef = useRef<(() => void) | null>(null);

  currentStepIdxRef.current = currentStepIdx;
  stepProgressTargetRef.current = stepProgress;
  showGlueBeadsRef.current = showGlueBeads;
  showArrowsRef.current = showArrows;
  showUpcomingGhostRef.current = showUpcomingGhost;
  glueTopLidRef.current = glueTopLid;
  boxSpecRef.current = boxSpec;
  paramValuesRef.current = paramValues;
  effectiveToolKeyRef.current = effectiveToolKey;
  isPrimaryFingerBoxRef.current = isPrimaryFingerBox;
  toolNameRef.current = toolName;

  const activeStep = useMemo(() => {
    if (!assemblyPlan || assemblyPlan.steps.length === 0) return null;
    const safeIdx = Math.max(0, Math.min(assemblyPlan.steps.length - 1, currentStepIdx));
    return assemblyPlan.steps[safeIdx];
  }, [assemblyPlan, currentStepIdx]);

  // Navigate to step with smooth panel slide-in animation (0 -> 100%)
  const goToStep = useCallback((nextIdx: number) => {
    const plan = planRef.current;
    if (!plan || plan.steps.length === 0) return;
    const clamped = Math.max(0, Math.min(plan.steps.length - 1, nextIdx));
    setCurrentStepIdx(clamped);
    // Start active panel staged outward at 0% then glide smoothly into 100% locked position!
    stepProgressCurrentRef.current = 0;
    setStepProgress(100);
  }, []);

  const replayCurrentStep = useCallback(() => {
    stepProgressCurrentRef.current = 0;
    setStepProgress(0);
    window.requestAnimationFrame(() => {
      setStepProgress(100);
    });
  }, []);

  // Auto-play progression across all assembly steps
  useEffect(() => {
    if (!open || !isAutoPlaying || !assemblyPlan) return;
    const timer = window.setInterval(() => {
      setCurrentStepIdx((prev) => {
        if (prev >= assemblyPlan.steps.length - 1) {
          setIsAutoPlaying(false);
          return prev;
        }
        stepProgressCurrentRef.current = 0;
        setStepProgress(100);
        return prev + 1;
      });
    }, 3200);
    return () => window.clearInterval(timer);
  }, [open, isAutoPlaying, assemblyPlan]);

  // Keyboard shortcuts (Esc close, ArrowLeft/Right step nav, Space replay step, H collapse dock)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        // In RTL, Left arrow advances to next step
        e.preventDefault();
        setIsAutoPlaying(false);
        goToStep(currentStepIdxRef.current + 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsAutoPlaying(false);
        goToStep(currentStepIdxRef.current - 1);
      } else if (e.code === 'Space') {
        e.preventDefault();
        replayCurrentStep();
      } else if (k === 'h') {
        e.preventDefault();
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, goToStep, replayCurrentStep]);

  // Persistent Three.js WebGL Studio Lifecycle
  useEffect(() => {
    if (!open) return;
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    const aspect = width / height;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090D14');
    scene.fog = new THREE.Fog('#090D14', 850, 2600);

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

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => {
      setWebglLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(34, aspect, 1, 5000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.enablePan = true;
    controls.minDistance = 40;
    controls.maxDistance = 2400;

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e2532, 0.84);
    hemiLight.position.set(0, 460, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.65);
    keyLight.position.set(260, 420, 250);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = isSoftwareGl ? 512 : 2048;
    keyLight.shadow.mapSize.height = isSoftwareGl ? 512 : 2048;
    keyLight.shadow.bias = -0.00025;
    keyLight.shadow.normalBias = 0.08;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xcbd5e1, 0.45);
    fillLight.position.set(-220, 150, 220);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.85);
    rimLight.position.set(-260, 200, -240);
    scene.add(rimLight);

    // Workbench Floor Mat + Soft Contact Shadow
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const birchTex = createBirchGrainTexture(maxAniso);
    const gridTex = createWorkbenchGridTexture(maxAniso);
    const shadowTex = createContactShadowTexture();

    const floorGeo = new THREE.PlaneGeometry(3400, 3400);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x0b1019, roughness: 0.94, metalness: 0.04 });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.4;
    floorMesh.receiveShadow = !isSoftwareGl;
    scene.add(floorMesh);

    const gridGeo = new THREE.PlaneGeometry(1050, 1050);
    const gridMat = new THREE.MeshBasicMaterial({
      map: gridTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const gridMesh = new THREE.Mesh(gridGeo, gridMat);
    gridMesh.rotation.x = -Math.PI / 2;
    gridMesh.position.y = -0.18;
    scene.add(gridMesh);

    const contactGeo = new THREE.PlaneGeometry(1, 1);
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const contactMesh = new THREE.Mesh(contactGeo, contactMat);
    contactMesh.rotation.x = -Math.PI / 2;
    contactMesh.position.y = -0.05;
    scene.add(contactMesh);

    // Assembly + Step Visual Guide Scene Roots
    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);
    const glueGroup = new THREE.Group();
    scene.add(glueGroup);
    const arrowGroup = new THREE.Group();
    scene.add(arrowGroup);
    const clampBracketGroup = new THREE.Group();
    scene.add(clampBracketGroup);

    let panelRecords: UniversalPanelRecord[] = [];
    let disposableGeos: THREE.BufferGeometry[] = [];
    let disposableMats: THREE.Material[] = [];
    let stepDisposableGeos: THREE.BufferGeometry[] = [];
    let stepDisposableMats: THREE.Material[] = [];
    let boundsState = { outerW: 150, outerD: 100, outerH: 80, thickness: 3 };

    // Smooth camera transition targets (canceled on OrbitControls 'start')
    let camTransitionActive = false;
    const camGoalPos = new THREE.Vector3(240, 210, 260);
    const camGoalTarget = new THREE.Vector3(0, 40, 0);

    const disposeStepGuides = () => {
      while (glueGroup.children.length > 0) glueGroup.remove(glueGroup.children[0]);
      while (arrowGroup.children.length > 0) arrowGroup.remove(arrowGroup.children[0]);
      while (clampBracketGroup.children.length > 0) clampBracketGroup.remove(clampBracketGroup.children[0]);
      stepDisposableGeos.forEach((g) => g.dispose());
      stepDisposableMats.forEach((m) => m.dispose());
      stepDisposableGeos = [];
      stepDisposableMats = [];
    };

    const disposeAssembly = () => {
      disposeStepGuides();
      while (assemblyGroup.children.length > 0) assemblyGroup.remove(assemblyGroup.children[0]);
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableGeos = [];
      disposableMats = [];
      panelRecords = [];
    };

    const makeWoodMaterials = (role: UniversalRole): [THREE.Material, THREE.Material] => {
      const tint =
        role === 'front' || role === 'back'
          ? 0xffffff
          : role === 'left' || role === 'right'
          ? 0xf5ede2
          : 0xede2d4;
      const faceMat = new THREE.MeshStandardMaterial({
        map: birchTex,
        color: tint,
        roughness: 0.58,
        metalness: 0.03,
      });
      const edgeMat = new THREE.MeshStandardMaterial({
        color: 0x6b452c,
        roughness: 0.88,
        metalness: 0.04,
      });
      disposableMats.push(faceMat, edgeMat);
      return [faceMat, edgeMat];
    };

    const buildCornerSquareBrackets = (W: number, D: number, H: number) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x059669,
        emissiveIntensity: 0.45,
        roughness: 0.3,
        metalness: 0.2,
      });
      stepDisposableMats.push(mat);
      const arm = Math.min(22, Math.max(10, Math.min(W, D) * 0.16));
      const thick = 2.4;
      const hw = W * 0.5 + 2.5;
      const hd = D * 0.5 + 2.5;
      const yMid = H * 0.5;

      const corners: Array<[number, number]> = [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ];
      for (const [sx, sz] of corners) {
        const g1 = new THREE.BoxGeometry(arm, thick, thick);
        const g2 = new THREE.BoxGeometry(thick, thick, arm);
        stepDisposableGeos.push(g1, g2);
        const m1 = new THREE.Mesh(g1, mat);
        m1.position.set(sx * hw - sx * arm * 0.5, yMid, sz * hd);
        const m2 = new THREE.Mesh(g2, mat);
        m2.position.set(sx * hw, yMid, sz * hd - sz * arm * 0.5);
        clampBracketGroup.add(m1, m2);
      }
    };

    const applyStepPose = (progress01: number) => {
      const plan = planRef.current;
      if (!plan || plan.steps.length === 0) return;
      const idx = Math.max(0, Math.min(plan.steps.length - 1, currentStepIdxRef.current));
      const step = plan.steps[idx];
      const maxDim = Math.max(boundsState.outerW, boundsState.outerD, boundsState.outerH, 50);
      const activeSet = new Set(step.activePanelIds);
      const installedSet = new Set(step.installedPanelIds);
      const showGhost = showUpcomingGhostRef.current;

      // Ease-out cubic glide for active panel seating smoothly into interlocking tabs
      const eased = 1 - Math.pow(1 - Math.max(0, Math.min(1, progress01)), 3);

      for (const rec of panelRecords) {
        const baseQ = rec.baseQuat || rec.group.quaternion;
        const isInstalled = installedSet.has(rec.id) || step.stageLayout === 'assembled_final';
        const isActive = activeSet.has(rec.id);

        const mats = rec.mesh.material as THREE.Material[];
        const faceMat = mats[0] as THREE.MeshStandardMaterial;
        const edgeMat = mats[1] as THREE.MeshStandardMaterial;
        const lineMat = rec.edges.material as THREE.LineBasicMaterial;

        if (step.stageLayout === 'workbench_spread') {
          rec.group.visible = true;
          const spreadDist = maxDim * 0.34 * eased;
          rec.group.position.copy(rec.basePos).addScaledVector(rec.explodeDir, spreadDist);
          rec.group.quaternion.copy(baseQ);
          if (faceMat) {
            faceMat.transparent = false;
            faceMat.opacity = 1;
            faceMat.depthWrite = true;
            faceMat.emissive.setHex(0x000000);
            faceMat.emissiveIntensity = 0;
          }
          if (edgeMat) {
            edgeMat.transparent = false;
            edgeMat.opacity = 1;
            edgeMat.depthWrite = true;
          }
          if (lineMat) {
            lineMat.color.setHex(0x1b110a);
            lineMat.opacity = 0.55;
          }
          continue;
        }

        if (isActive) {
          rec.group.visible = true;
          const travel = maxDim * (step.stageDistanceMul || 0.44) * (1 - eased);
          rec.group.position.copy(rec.basePos).addScaledVector(rec.explodeDir, travel);
          rec.group.quaternion.copy(baseQ);
          if (faceMat) {
            faceMat.transparent = false;
            faceMat.opacity = 1;
            faceMat.depthWrite = true;
            faceMat.emissive.setHex(0x0284c7);
            faceMat.emissiveIntensity = 0.24 * (1 - eased * 0.45);
          }
          if (edgeMat) {
            edgeMat.transparent = false;
            edgeMat.opacity = 1;
            edgeMat.depthWrite = true;
          }
          if (lineMat) {
            lineMat.color.setHex(0x38bdf8);
            lineMat.opacity = 0.96;
          }
        } else if (isInstalled) {
          rec.group.visible = true;
          rec.group.position.copy(rec.basePos);
          rec.group.quaternion.copy(baseQ);
          if (faceMat) {
            faceMat.transparent = false;
            faceMat.opacity = 1;
            faceMat.depthWrite = true;
            faceMat.emissive.setHex(0x000000);
            faceMat.emissiveIntensity = 0;
          }
          if (edgeMat) {
            edgeMat.transparent = false;
            edgeMat.opacity = 1;
            edgeMat.depthWrite = true;
          }
          if (lineMat) {
            lineMat.color.setHex(0x1b110a);
            lineMat.opacity = 0.45;
          }
        } else {
          // Upcoming panel: subtle translucent wireframe ghost or hidden
          rec.group.visible = showGhost;
          rec.group.position.copy(rec.basePos);
          rec.group.quaternion.copy(baseQ);
          if (faceMat) {
            faceMat.transparent = true;
            faceMat.opacity = 0.08;
            faceMat.depthWrite = false;
            faceMat.emissive.setHex(0x000000);
            faceMat.emissiveIntensity = 0;
          }
          if (edgeMat) {
            edgeMat.transparent = true;
            edgeMat.opacity = 0.1;
            edgeMat.depthWrite = false;
          }
          if (lineMat) {
            lineMat.color.setHex(0x64748b);
            lineMat.opacity = 0.28;
          }
        }
      }

      // Gently fade insertion arrows once panel seats fully, while keeping glue beads clearly inspectable
      arrowGroup.visible = showArrowsRef.current && progress01 < 0.96;
      glueGroup.visible = showGlueBeadsRef.current;
    };

    const syncStepScene = (animateCamera: boolean) => {
      disposeStepGuides();
      const plan = planRef.current;
      if (!plan || plan.steps.length === 0) return;
      const idx = Math.max(0, Math.min(plan.steps.length - 1, currentStepIdxRef.current));
      const step = plan.steps[idx];

      buildAssemblyStepVisualGuides({
        step,
        showGlueBeads: showGlueBeadsRef.current,
        showArrows: showArrowsRef.current,
        thickness: boundsState.thickness,
        glueGroup,
        arrowGroup,
        disposableGeos: stepDisposableGeos,
        disposableMats: stepDisposableMats,
      });

      if (step.stageLayout === 'assembled_final') {
        buildCornerSquareBrackets(boundsState.outerW, boundsState.outerD, boundsState.outerH);
      }

      applyStepPose(stepProgressCurrentRef.current / 100);

      if (animateCamera) {
        const maxDim = Math.max(boundsState.outerW, boundsState.outerD, boundsState.outerH, 60);
        const dir = new THREE.Vector3(...step.camera.dir).normalize();
        const dist = maxDim * step.camera.distMul;
        const ty = boundsState.outerH * step.camera.targetYRatio;
        camGoalTarget.set(0, ty, 0);
        camGoalPos.copy(camGoalTarget).addScaledVector(dir, dist);
        if (isSoftwareGl) {
          camera.position.copy(camGoalPos);
          controls.target.copy(camGoalTarget);
          controls.update();
          camTransitionActive = false;
        } else {
          camTransitionActive = true;
        }
      }
      requestRender();
    };

    const rebuildPlanAndGeometry = () => {
      disposeAssembly();
      const spec = boxSpecRef.current;
      let resolvedW = spec.built.outerW;
      let resolvedD = spec.built.outerD;
      let resolvedH = spec.built.outerH;
      let resolvedT = spec.built.thickness;
      let builtSpecialized = false;

      const sharedCtx = {
        assemblyGroup,
        panelRecords,
        disposableGeos,
        disposableMats,
        isSoftwareGl,
        makeMaterials: (role: UniversalRole) => makeWoodMaterials(role),
        getRoleColor: (role: UniversalRole) => ROLE_COLORS[role],
      };

      if (!isPrimaryFingerBoxRef.current) {
        const res = buildSpecializedBoxAssembly3D(
          effectiveToolKeyRef.current,
          paramValuesRef.current,
          sharedCtx
        );
        if (res) {
          resolvedW = res.outerW;
          resolvedD = res.outerD;
          resolvedH = res.outerH;
          resolvedT = res.thickness;
          builtSpecialized = true;
        }
      }

      if (!builtSpecialized) {
        const { panels, outerW, outerD, outerH, thickness: t } = spec.built;
        resolvedW = outerW;
        resolvedD = outerD;
        resolvedH = outerH;
        resolvedT = t;

        const bevelAmt = Math.min(0.14, Math.max(0.06, t * 0.045));
        const extrudeSettings: THREE.ExtrudeGeometryOptions = {
          depth: Math.max(0.5, t - bevelAmt * 2),
          bevelEnabled: true,
          bevelThickness: bevelAmt,
          bevelSize: bevelAmt,
          bevelOffset: -bevelAmt,
          bevelSegments: 1,
          curveSegments: 16,
        };

        const registerPanel = (
          id: string,
          label: string,
          role: UniversalRole,
          shape: THREE.Shape,
          basePos: THREE.Vector3,
          rotEuler: THREE.Euler,
          explodeDir: THREE.Vector3,
          widthMm: number,
          heightMm: number,
          tabsX: number,
          tabsY: number,
          customDepthMm?: number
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

          const [faceMat, edgeMat] = makeWoodMaterials(role);
          const mesh = new THREE.Mesh(geo, [faceMat, edgeMat]);
          mesh.castShadow = !isSoftwareGl;
          mesh.receiveShadow = !isSoftwareGl;

          const edgesGeo = new THREE.EdgesGeometry(geo, 22);
          disposableGeos.push(edgesGeo);
          const edgesMat = new THREE.LineBasicMaterial({
            color: 0x1b110a,
            transparent: true,
            opacity: 0.48,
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
            kinematicRole: role === 'top' ? 'lid' : 'static',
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
            baseColorHex: ROLE_COLORS[role],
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
          thickness: t,
          partitionWallMortises: spec.partitionPlan.wallMortises,
          pegWallMortises: spec.built.pegLockPlan.wallMortises,
          hingeWallMortises: spec.built.hingePlan.wallMortises,
        };
        const targetHandleWalls = resolveHandleTargetWalls(spec.handlePlacement);

        const attachPocket = (
          wallPanel: BuiltBoxPanel,
          wallKey: 'LEFT' | 'RIGHT' | 'FRONT' | 'BACK',
          wallPos: THREE.Vector3,
          wallRot: THREE.Euler,
          wallExplodeDir: THREE.Vector3,
          inwardSign: 1 | -1
        ) => {
          if (!targetHandleWalls.includes(wallKey)) return;
          const hSpec = resolveFingerJointHandleSpec(wallPanel.w, wallPanel.h, t, spec.built.effectiveKerf, detailParams);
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
          if (inwardSign === -1) pocketRoot.rotation.set(0, Math.PI, 0);
          wallFrame.add(pocketRoot);

          const vertBasisQuat = new THREE.Quaternion().setFromRotationMatrix(
            new THREE.Matrix4().makeBasis(
              new THREE.Vector3(0, 1, 0),
              new THREE.Vector3(0, 0, 1),
              new THREE.Vector3(1, 0, 0)
            )
          );
          const pocketMats = makeWoodMaterials('handle_pocket');
          const eMat = new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.5 });
          disposableMats.push(eMat);

          let primaryMesh: THREE.Mesh | null = null;
          let primaryEdges: THREE.LineSegments | null = null;
          for (const part of pocketParts) {
            const s = new THREE.Shape();
            part.pts.forEach(([px, py], i) => {
              const x = px - part.w * 0.5;
              const y = part.code === 'H-BACK' ? part.h * 0.5 - py : py;
              if (i === 0) s.moveTo(x, y);
              else s.lineTo(x, y);
            });
            s.closePath();
            const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 8 });
            g.computeVertexNormals();
            disposableGeos.push(g);
            const m = new THREE.Mesh(g, pocketMats);
            const eGeo = new THREE.EdgesGeometry(g, 28);
            disposableGeos.push(eGeo);
            const eLines = new THREE.LineSegments(eGeo, eMat);
            const pGrp = new THREE.Group();
            pGrp.add(m, eLines);
            if (part.code === 'H-BACK') {
              pGrp.position.set(0, 0, pd - t);
              primaryMesh = m;
              primaryEdges = eLines;
            } else if (part.code === 'H-TOP') {
              pGrp.rotation.set(Math.PI / 2, 0, 0);
              pGrp.position.set(0, ph * 0.5, 0);
            } else if (part.code === 'H-BOT') {
              pGrp.rotation.set(Math.PI / 2, 0, 0);
              pGrp.position.set(0, -ph * 0.5 + t, 0);
            } else if (part.code === 'H-L') {
              pGrp.quaternion.copy(vertBasisQuat);
              pGrp.position.set(-pw * 0.5, 0, 0);
            } else if (part.code === 'H-R') {
              pGrp.quaternion.copy(vertBasisQuat);
              pGrp.position.set(pw * 0.5 - t, 0, 0);
            }
            pocketRoot.add(pGrp);
          }

          assemblyGroup.add(wallFrame);
          if (primaryMesh && primaryEdges) {
            panelRecords.push({
              id: `HANDLE_POCKET_${wallKey}`,
              label: `${wallKey} HANDLE POCKET`,
              labelAr: `جيب مقبض (${wallKey})`,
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
              baseColorHex: ROLE_COLORS.handle_pocket,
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
              new THREE.Vector3(0, 0.75, 0),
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
              new THREE.Vector3(0, 1.2, 0),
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
            attachPocket(p, 'FRONT', pos, rot, exp, -1);
          } else if (key === 'BACK') {
            const shape = createPanelShapeFromBuilt(p, 'back', detailParams);
            const pos = new THREE.Vector3(0, 0, -outerD / 2);
            const rot = new THREE.Euler(0, 0, 0);
            const exp = new THREE.Vector3(0, 0, -1);
            registerPanel('BACK', 'BACK', 'back', shape, pos, rot, exp, p.w, p.h, p.tabsX, p.tabsY);
            attachPocket(p, 'BACK', pos, rot, exp, 1);
          } else if (key === 'LEFT') {
            const shape = createPanelShapeFromBuilt(p, 'left', detailParams);
            const pos = new THREE.Vector3(-outerW / 2, 0, 0);
            const rot = new THREE.Euler(0, Math.PI / 2, 0);
            const exp = new THREE.Vector3(-1, 0, 0);
            registerPanel('LEFT', 'LEFT', 'left', shape, pos, rot, exp, p.w, p.h, p.tabsX, p.tabsY);
            attachPocket(p, 'LEFT', pos, rot, exp, 1);
          } else if (key === 'RIGHT') {
            const shape = createPanelShapeFromBuilt(p, 'right', detailParams);
            const pos = new THREE.Vector3(outerW / 2 - t, 0, 0);
            const rot = new THREE.Euler(0, Math.PI / 2, 0);
            const exp = new THREE.Vector3(1, 0, 0);
            registerPanel('RIGHT', 'RIGHT', 'right', shape, pos, rot, exp, p.w, p.h, p.tabsX, p.tabsY);
            attachPocket(p, 'RIGHT', pos, rot, exp, -1);
          }
        }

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
                new THREE.Vector3(0, 0.92 + blade.index * 0.08, 0),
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
                new THREE.Vector3(0, 1.15 + blade.index * 0.08, 0),
                Math.round(blade.spanW),
                Math.round(blade.bodyH),
                blade.tabCount,
                1
              );
            }
          }
        }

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

            const hRole: UniversalRole =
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
              hPart.extrudeDepthMm
            );
            const lastRec = panelRecords[panelRecords.length - 1];
            if (lastRec && lastRec.id === hPart.id) {
              lastRec.labelAr = hPart.labelAr;
            }
          }
        }
      }

      boundsState = {
        outerW: resolvedW,
        outerD: resolvedD,
        outerH: resolvedH,
        thickness: resolvedT,
      };

      const maxDim = Math.max(resolvedW, resolvedD, resolvedH, 60);
      contactMesh.scale.set(Math.max(40, resolvedW * 1.48), Math.max(40, resolvedD * 1.48), 1);
      const gridScale = Math.max(1, maxDim / 260);
      gridMesh.scale.set(gridScale, gridScale, 1);

      if (!isSoftwareGl) {
        const sb = Math.max(90, maxDim * 1.15);
        keyLight.position.set(sb * 1.45, sb * 2.1, sb * 1.35);
        keyLight.shadow.camera.left = -sb;
        keyLight.shadow.camera.right = sb;
        keyLight.shadow.camera.top = sb;
        keyLight.shadow.camera.bottom = -sb;
        keyLight.shadow.camera.near = Math.max(10, sb * 0.25);
        keyLight.shadow.camera.far = sb * 6.5;
        keyLight.shadow.camera.updateProjectionMatrix();
      }

      const plan = buildBoxAssemblyPlan(
        effectiveToolKeyRef.current,
        toolNameRef.current,
        panelRecords,
        {
          outerW: resolvedW,
          outerD: resolvedD,
          outerH: resolvedH,
          thickness: resolvedT,
          tabsW: spec.built.tabsW,
          tabsD: spec.built.tabsD,
          tabsH: spec.built.tabsH,
          fitCategory: spec.built.joineryTolerance.fitCategory,
          predictedGapMm: spec.built.joineryTolerance.predictedPhysicalGapMm,
          pegLockPlan: spec.built.pegLockPlan,
          hingePlan: spec.built.hingePlan,
        },
        { glueTopLid: glueTopLidRef.current }
      );
      planRef.current = plan;
      setAssemblyPlan(plan);
      syncStepScene(true);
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

    function requestRender() {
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

        // 1. Smoothly damp active panel insertion progress (0 -> 100%)
        if (Math.abs(stepProgressCurrentRef.current - stepProgressTargetRef.current) > 0.15) {
          stepProgressCurrentRef.current = THREE.MathUtils.damp(
            stepProgressCurrentRef.current,
            stepProgressTargetRef.current,
            4.5,
            dt
          );
          applyStepPose(stepProgressCurrentRef.current / 100);
          needsFollowup = true;
        } else if (stepProgressCurrentRef.current !== stepProgressTargetRef.current) {
          stepProgressCurrentRef.current = stepProgressTargetRef.current;
          applyStepPose(stepProgressCurrentRef.current / 100);
        }

        // 2. Smooth step camera transition (canceled immediately on manual orbit/drag)
        if (camTransitionActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, camGoalPos.x, 7, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, camGoalPos.y, 7, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, camGoalPos.z, 7, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, camGoalTarget.x, 7, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, camGoalTarget.y, 7, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, camGoalTarget.z, 7, dt);
          if (camera.position.distanceTo(camGoalPos) < 0.5 && controls.target.distanceTo(camGoalTarget) < 0.5) {
            camera.position.copy(camGoalPos);
            controls.target.copy(camGoalTarget);
            camTransitionActive = false;
          } else {
            needsFollowup = true;
          }
        }

        const controlsChanged = controls.update();
        if (controlsChanged && !isSoftwareGl) needsFollowup = true;

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsFollowup) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const onControlStart = () => {
      camTransitionActive = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    requestRenderRef.current = requestRender;
    syncStepSceneRef.current = syncStepScene;
    rebuildPlanRef.current = rebuildPlanAndGeometry;
    captureSnapshotRef.current = () => {
      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `AxisLab_Assembly_Step_${currentStepIdxRef.current + 1}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    rebuildPlanAndGeometry();
    if (!isSoftwareGl) renderer.compile(scene, camera);
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposeAssembly();
      floorGeo.dispose();
      floorMat.dispose();
      gridGeo.dispose();
      gridMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      birchTex.dispose();
      gridTex.dispose();
      shadowTex.dispose();
      envRT.dispose();
      controls.dispose();
      renderer.dispose();
      requestRenderRef.current = null;
      syncStepSceneRef.current = null;
      rebuildPlanRef.current = null;
      captureSnapshotRef.current = null;
    };
  }, [open]);

  // Rebuild geometry & step plan if box parameters or lid glue mode change
  useEffect(() => {
    if (!open) return;
    rebuildPlanRef.current?.();
  }, [open, boxSpec, effectiveToolKey, glueTopLid]);

  // Update 3D step guides & camera when active step changes
  useEffect(() => {
    if (!open) return;
    syncStepSceneRef.current?.(true);
  }, [open, currentStepIdx]);

  // Update 3D visual overlays without moving camera when toggles change
  useEffect(() => {
    if (!open) return;
    syncStepSceneRef.current?.(false);
  }, [open, showGlueBeads, showArrows, showUpcomingGhost]);

  // Trigger render when step motion scrubber changes
  useEffect(() => {
    if (!open) return;
    requestRenderRef.current?.();
  }, [open, stepProgress]);

  if (!open) return null;

  const totalSteps = assemblyPlan?.steps.length ?? 0;
  const glueMeta = activeStep ? GLUE_MODE_META[activeStep.glueMode] : GLUE_MODE_META.dry_fit;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[130] bg-[#070A10] flex flex-col overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label="دليل التجميع التفاعلي خطوة بخطوة للصندوق البارامتري"
    >
      {/* Dedicated WebGL Mount Container (100% Unobstructed Central 3D Viewport, zero backdrop-filter over canvas) */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {webglLost && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#090D14]">
          <div className="bg-[#111723] border border-[#2D384D] rounded-xl px-6 py-4 text-center space-y-2 max-w-sm">
            <p className="text-sm font-bold text-[#F8FAFC]">تم إيقاف سياق الرسوميات مؤقتاً</p>
            <p className="text-xs text-[#94A3B8]">يمكنك متابعة قراءة خطوات التجميع أدناه أو إعادة فتح المعاينة.</p>
          </div>
        </div>
      )}

      {/* Minimal Top Bar — Unboxed Metadata + Primary Actions */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 z-20 flex items-start justify-between gap-3">
        <div className="pointer-events-auto bg-[#0F141E] border border-[#2D384D] rounded-xl px-4 py-2.5 flex items-center gap-3 max-w-[68vw]">
          <div className="w-8 h-8 rounded-lg bg-[#DA8B5C]/15 border border-[#DA8B5C]/40 flex items-center justify-center text-[#F3A87A] shrink-0">
            <i className="fa-solid fa-list-check text-sm"></i>
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#F8FAFC] truncate">
              دليل التجميع التفاعلي — {toolName}
            </div>
            <div className="text-[11px] text-[#94A3B8] flex items-center gap-2 mt-0.5 flex-wrap font-mono tabular-nums">
              <span className="text-[#F3A87A] font-semibold">
                {Math.round(boxSpec.built.outerW)}×{Math.round(boxSpec.built.outerD)}×{Math.round(boxSpec.built.outerH)} مم
              </span>
              <span aria-hidden="true">·</span>
              <span>سماكة {boxSpec.built.thickness} مم</span>
              <span aria-hidden="true">·</span>
              <span>~{assemblyPlan?.estimatedMinutes ?? 12} دقيقة</span>
              {activeStep && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-sky-300 font-semibold">
                    الخطوة {activeStep.stepNumber} من {totalSteps}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {onOpenFull3D && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFull3D();
              }}
              className="px-3 py-2 rounded-xl bg-[#131B2A] hover:bg-[#1B2840] border border-[#2D384D] hover:border-sky-400/60 text-sky-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <i className="fa-solid fa-cube text-sky-400 text-[11px]"></i>
              <span>استوديو 3D الكامل</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => captureSnapshotRef.current?.()}
            title="حفظ صورة PNG لهذه الخطوة"
            className="px-3 py-2 rounded-xl bg-[#131B2A] hover:bg-[#1B2840] border border-[#2D384D] hover:border-[#DA8B5C]/70 text-[#E2E8F0] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <i className="fa-solid fa-camera text-[#F3A87A] text-[11px]"></i>
            <span>حفظ لقطة</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            title="إغلاق دليل التجميع (Esc)"
            className="px-3 py-2 rounded-xl bg-[#131822] hover:bg-rose-950 border border-[#2D384D] hover:border-rose-400 text-[#F1F5F9] hover:text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <i className="fa-solid fa-xmark"></i>
            <span>إغلاق</span>
          </button>
        </div>
      </div>

      {/* Unified Collapsible Bottom Instruction Dock (Zero Mid-Viewport Occlusion) */}
      <div
        className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200"
        style={{
          bottom: '16px',
          width: 'min(980px, 95vw)',
          transform: dockCollapsed ? 'translateY(calc(100% - 28px))' : 'translateY(0)',
        }}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          title="إخفاء أو إظهار دليل الخطوات (H)"
          className="pointer-events-auto mb-1.5 px-3 py-0.5 rounded-t-lg rounded-b-md bg-[#111620] hover:bg-[#1B2333] border border-[#2D384D] text-[10px] font-bold text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <i className={`fa-solid ${dockCollapsed ? 'fa-chevron-up' : 'fa-chevron-down'} text-[#F3A87A]`}></i>
          <span>{dockCollapsed ? 'إظهار خطوات التجميع (H)' : 'إخفاء خطوات التجميع (H)'}</span>
        </button>

        <div className="pointer-events-auto w-full bg-[#0F141E] border border-[#2D384D] rounded-2xl overflow-hidden text-[#F1F5F9]">
          {/* Row 1: Step-by-Step Interactive Timeline + Playback Navigation */}
          <div className="px-3.5 py-2 bg-[#141A26] border-b border-[#263044] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              {(assemblyPlan?.steps ?? []).map((st, idx) => {
                const isCurrent = idx === currentStepIdx;
                const isCompleted = idx < currentStepIdx;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setIsAutoPlaying(false);
                      goToStep(idx);
                    }}
                    title={`${st.stepNumber}. ${st.titleAr}`}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                      isCurrent
                        ? 'bg-[#DA8B5C]/20 border-[#DA8B5C] text-[#F3A87A]'
                        : isCompleted
                        ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300 hover:border-emerald-400'
                        : 'bg-[#0C1119] border-[#263044] text-[#94A3B8] hover:text-white hover:border-[#3A4760]'
                    }`}
                  >
                    <span className="font-mono tabular-nums">
                      {isCompleted ? '✓' : String(st.stepNumber).padStart(2, '0')}
                    </span>
                    <span className="hidden md:inline">{st.shortTitleAr}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsAutoPlaying(false);
                  goToStep(currentStepIdx - 1);
                }}
                disabled={currentStepIdx <= 0}
                className="px-2.5 py-1 rounded-lg bg-[#0D121B] hover:bg-[#1B2436] border border-[#2B3548] text-[11px] font-bold text-[#E2E8F0] disabled:opacity-35 cursor-pointer transition-colors whitespace-nowrap"
              >
                <i className="fa-solid fa-chevron-right text-[9px] ml-1"></i>
                السابق
              </button>

              <button
                type="button"
                onClick={() => setIsAutoPlaying((prev) => !prev)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  isAutoPlaying
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-[#172133] hover:bg-[#1F2D45] border-sky-400/45 text-sky-200'
                }`}
              >
                <i className={`fa-solid ${isAutoPlaying ? 'fa-pause' : 'fa-play'} text-[9px]`}></i>
                <span>{isAutoPlaying ? 'إيقاف تلقائي' : 'تشغيل الخطوات'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsAutoPlaying(false);
                  goToStep(currentStepIdx + 1);
                }}
                disabled={currentStepIdx >= totalSteps - 1}
                className="px-2.5 py-1 rounded-lg bg-[#DA8B5C] hover:bg-[#E49A6E] text-[#0A0E14] text-[11px] font-extrabold disabled:opacity-35 cursor-pointer transition-colors whitespace-nowrap"
              >
                التالي
                <i className="fa-solid fa-chevron-left text-[9px] mr-1"></i>
              </button>
            </div>
          </div>

          {/* Row 2: Active Step Clear Instructions + Glue Guidance + Motion Scrubber */}
          {activeStep && (
            <div className="px-4 py-3 space-y-2.5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-1 flex-1 min-w-[280px]">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-sm font-extrabold text-[#F8FAFC] leading-snug">
                      {String(activeStep.stepNumber).padStart(2, '0')}. {activeStep.titleAr}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${glueMeta.surfaceClass}`}
                    >
                      <i className={`fa-solid ${glueMeta.icon} text-[9px]`}></i>
                      <span>{glueMeta.labelAr}</span>
                    </span>
                  </div>
                  <p className="text-xs text-[#CBD5E1] leading-relaxed">{activeStep.actionAr}</p>
                </div>

                {/* Lid Permanent Glue vs Dry-Fit Toggle (shown right on the Top Lid step!) */}
                {activeStep.id === 'mount_top' && (
                  <div className="flex items-center gap-1 bg-[#0B0F17] border border-[#263044] rounded-lg p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setGlueTopLid(false)}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                        !glueTopLid
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      غطاء قابل للفتح (بدون غراء)
                    </button>
                    <button
                      type="button"
                      onClick={() => setGlueTopLid(true)}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                        glueTopLid
                          ? 'bg-amber-500/20 text-amber-200'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      إغلاق دائم بالغراء
                    </button>
                  </div>
                )}
              </div>

              {/* 3-Column Practical Engineering Notes (Hairline separated, single elevation) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px] pt-1 border-t border-[#1F293B]">
                <div className="space-y-0.5">
                  <div className="text-[10px] font-bold text-sky-300">تعشيق الأصابع</div>
                  <div className="text-[#CBD5E1] leading-relaxed">{activeStep.tabDetailAr}</div>
                </div>
                <div className="space-y-0.5">
                  <div className={`text-[10px] font-bold ${glueMeta.colorClass}`}>توجيه الغراء والتثبيت</div>
                  <div className="text-[#CBD5E1] leading-relaxed">{activeStep.glueNoteAr}</div>
                </div>
                <div className="space-y-0.5">
                  <div className="text-[10px] font-bold text-[#F3A87A]">نصيحة الورشة</div>
                  <div className="text-[#CBD5E1] leading-relaxed">
                    {activeStep.stepNumber === 1 && assemblyPlan
                      ? assemblyPlan.fitAdviceAr
                      : activeStep.proTipAr}
                  </div>
                </div>
              </div>

              {/* Row 3: Interactive Panel Insertion Scrubber + 3D Visual Overlay Toggles */}
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#1F293B] flex-wrap">
                <div className="flex items-center gap-2.5 flex-1 min-w-[250px]">
                  <button
                    type="button"
                    onClick={replayCurrentStep}
                    title="إعادة تشغيل حركة دخول القطعة في هذه الخطوة (Space)"
                    className="px-2.5 py-1 rounded-lg bg-[#161E2E] hover:bg-[#1F2A40] border border-[#2D384D] text-[10px] font-bold text-[#F1F5F9] flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <i className="fa-solid fa-rotate-left text-[#F3A87A] text-[9px]"></i>
                    <span>إعادة الحركة</span>
                  </button>

                  <div className="flex-1 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#94A3B8] font-semibold">تقدم إدخال القطعة في التعشيق</span>
                      <span className="font-mono tabular-nums text-sky-300 font-bold">{stepProgress}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={stepProgress}
                      onChange={(e) => {
                        setIsAutoPlaying(false);
                        setStepProgress(Number(e.target.value));
                      }}
                      className="w-full h-1.5 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowGlueBeads((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      showGlueBeads
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#0C1119] border-[#263044] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-droplet text-[9px]"></i>
                    <span>مواضع الغراء</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowArrows((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      showArrows
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#0C1119] border-[#263044] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-arrow-down-long text-[9px]"></i>
                    <span>أسهم الإدخال</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowUpcomingGhost((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      showUpcomingGhost
                        ? 'bg-[#1C2639] border-[#475569] text-[#E2E8F0]'
                        : 'bg-[#0C1119] border-[#263044] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <i className="fa-regular fa-eye text-[9px]"></i>
                    <span>شبح القطع القادمة</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Subtle Bottom Helper Strip */}
          <div className="px-4 py-1.5 bg-[#0B0F17] border-t border-[#1F293B] flex items-center justify-between gap-2 text-[10px] text-[#7F8CA3] flex-wrap">
            <span>اسحب لتدوير المنظور • الأسهم ← / → للتنقل بين الخطوات • Space لإعادة حركة القطعة</span>
            <span className="truncate max-w-[360px] text-[#94A3B8]">
              {assemblyPlan?.recommendedAdhesiveAr}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
