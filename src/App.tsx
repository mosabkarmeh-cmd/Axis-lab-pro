import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { CategoriesConfig, ToolDefinition } from './engines/AxisLab_CategoryRegistry_Final_3D';
import {
  executeAxisLabEngine,
  EngineOutput,
  buildMultiLayerCanvasDXF,
  DxfExportItemInput,
  TopperAndHoopEngine,
  ImageToVectorEngine,
  applySvgGradientWithLaserStroke,
  convertToOutlines,
  parseDxfPolylines,
  extractDxfPolylinesFromSvg,
} from './engines/AxisLab_AllEngines';
import { parseExternalDxfContent } from './engines/AxisLab_DxfImporter';
import {
  IslamicPatternsEngine,
  PatternLibrary,
  resolvePatternType,
  modelToEngineOutput,
} from './engines/AxisLab_IslamicPatternsEngine';
import { DynamicParamsForm } from './components/DynamicParamsForm';
import {
  MaterialLibraryPanel,
  MaterialPreset,
  DEFAULT_MATERIAL_PRESETS,
  resolvePresetLayerConfig,
} from './components/MaterialLibraryPanel';
import {
  runMaxRectsNesting,
  performAutoNesting,
  performFastNesting,
  performQuickPack,
  decomposeItemIntoIndividualParts,
  getCanvasPixelsPerMm,
  HARDCODED_NESTING_CONFIG,
  NESTING_STRATEGY_OPTIONS,
  NestingStrategyId,
  NestingConfig,
  NestingMetrics,
  EvolutionaryGenerationConvergenceStat,
} from './engines/AxisLab_NestingEngine';
import {
  AxisLab_EvolutionaryNesting,
  analyzeManualNestingDelta,
  captureManualNestBaseline,
  computeSelectedItemsNfpDebugData,
  evaluateNfpPathHoverClearance,
  HeuristicMemoryManager,
  ManualAdjustmentSnapshot,
  NfpHoverClearanceMeasurement,
} from './engines/AxisLab_EvolutionaryNesting';
import { ErrorBoundary, ModalLoadingFallback } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAControls';
import { CrashRecoveryBanner } from './components/BackupAndRecoveryControls';
import { CadWorkshopTooltipLayer } from './components/CadWorkshopTooltipLayer';
import {
  CrashRecoverySnapshot,
  clearCrashRecoverySnapshot,
  detectCrashRecoverySnapshot,
  markSessionActive,
  saveCrashRecoverySnapshot,
} from './engines/AxisLab_BackupRecovery';
import { initAxisCadControls } from './engines/AxisLab_CadControls';
import { SpatialGridIndex } from './engines/AxisLab_SpatialIndex';

/** Instant kill-switch for the isolated AutoCAD-style CAD controls layer */
const ENABLE_CAD_CONTROLS = true;
import type { SavedProjectRecord, SheetTemplateRecord } from './engines/AxisLab_ProjectsStore';
import {
  MULTI_SHEET_GAP_MM,
  getSheetCenterXMm,
} from './engines/AxisLab_SheetConstants';
import {
  findFreePlacementPosition,
  buildFileBatchFingerprint,
  createImportIdempotencyGuard,
} from './engines/AxisLab_SmartPlacement';
import {
  clearWorkspaceSnapshot,
  createHydrationGuard,
  deserializeWorkspaceSnapshot,
  loadSnapshotFromLocalStorage,
  loadWorkspaceSnapshot,
  saveSnapshotToLocalStorage,
  saveWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
} from './engines/AxisLab_Persistence';
import { SelectionInfoPanel } from './components/SelectionInfoPanel';
import {
  PreflightCanvasOverlay,
  PreflightCheckDrawer,
  PreflightStatusTrigger,
} from './components/PreflightCheckPanel';
import {
  autoSeparateOverlappingItems,
  PreflightIssue,
  runLaserPreflightCheck,
} from './engines/AxisLab_PreflightEngine';
import type {
  ToolpathLayerFilter,
  ToolpathItemSummary,
} from './components/ToolpathVisualizerOverlay';
import type { StudioInsertPayload } from './components/UniversalImportStudioModal';
import {
  isSpecializedAssembledBoxTool,
  type WorkspaceSheetItem3D,
} from './engines/AxisLab_BoxToolConstants';
import {
  CUSTOM_SAVED_MENU_KEY,
  ProgramArchiveItem,
  bulkImportProgramArchiveItems,
  deleteProgramArchiveItem,
  loadProgramArchiveItems,
  saveProgramArchiveItem,
} from './engines/AxisLab_ArchiveStore';
import {
  UniversalImportedAsset,
  analyzeImportedGeometry,
  parseExternalSvgContent,
} from './engines/AxisLab_UniversalImportEngine';
import {
  performWorkspaceGeometricCognition,
  resolveGeometricIntersectionsMathematically,
  WorkspaceGeometricCognitionReport,
} from './engines/AxisLab_GeometryCognitionEngine';
import type { CommandPaletteItem } from './components/CommandPaletteModal';
import {
  optimizePolylinesForLaser,
  type LaserPathOptimizationStats,
} from './engines/AxisLab_LaserPathOptimizer';
import {
  planMultiSheetNesting,
  type MultiSheetNestingPlan,
} from './engines/AxisLab_MultiSheetEngine';

const BatchProcessorPanel = React.lazy(() =>
  import('./components/BatchProcessorPanel').then((m) => ({ default: m.BatchProcessorPanel }))
);
const ImageProcessingLabModal = React.lazy(() =>
  import('./components/ImageProcessingLabModal').then((m) => ({ default: m.ImageProcessingLabModal }))
);
const BoxIsometric3DModal = React.lazy(() =>
  import('./components/BoxIsometric3DModal').then((m) => ({ default: m.BoxIsometric3DModal }))
);
const BoxAssemblyGuideModal = React.lazy(() =>
  import('./components/BoxAssemblyGuideModal').then((m) => ({ default: m.BoxAssemblyGuideModal }))
);
const UniversalImportStudioModal = React.lazy(() =>
  import('./components/UniversalImportStudioModal').then((m) => ({ default: m.UniversalImportStudioModal }))
);
const ProgramArchivePanel = React.lazy(() =>
  import('./components/ProgramArchivePanel').then((m) => ({ default: m.ProgramArchivePanel }))
);
const ProductionQuoteModal = React.lazy(() =>
  import('./components/ProductionQuoteModal').then((m) => ({ default: m.ProductionQuoteModal }))
);
const ShortcutsModal = React.lazy(() =>
  import('./components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal }))
);
const ProjectsAndTemplatesModal = React.lazy(() =>
  import('./components/ProjectsAndTemplatesModal').then((m) => ({
    default: m.ProjectsAndTemplatesModal,
  }))
);
const FullBackupModal = React.lazy(() =>
  import('./components/FullBackupModal').then((m) => ({ default: m.FullBackupModal }))
);
const AutoNestProgressBar = React.lazy(() =>
  import('./components/AutoNestProgressBar').then((m) => ({ default: m.AutoNestProgressBar }))
);
const ToolpathVisualizerHud = React.lazy(() =>
  import('./components/ToolpathVisualizerOverlay').then((m) => ({
    default: m.ToolpathVisualizerHud,
  }))
);
const ToolpathLaserSimulationCanvasOverlay = React.lazy(() =>
  import('./components/ToolpathVisualizerOverlay').then((m) => ({
    default: m.ToolpathLaserSimulationCanvasOverlay,
  }))
);
const GeometryCognitionCanvasOverlay = React.lazy(() =>
  import('./components/GeometryCognitionOverlay').then((m) => ({
    default: m.GeometryCognitionCanvasOverlay,
  }))
);
const GeometryCognitionHudPanel = React.lazy(() =>
  import('./components/GeometryCognitionOverlay').then((m) => ({
    default: m.GeometryCognitionHudPanel,
  }))
);
const CommandPaletteModal = React.lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);

declare global {
  namespace JSX {
    interface IntrinsicElements {
      [elemName: string]: {
        children?: any;
        className?: string;
        style?: any;
        key?: any;
        ref?: any;
        onClick?: (e: any) => void;
        onDoubleClick?: (e: any) => void;
        onChange?: (e: any) => void;
        onInput?: (e: any) => void;
        onKeyDown?: (e: any) => void;
        onKeyUp?: (e: any) => void;
        onMouseDown?: (e: any) => void;
        onMouseMove?: (e: any) => void;
        onMouseUp?: (e: any) => void;
        onMouseEnter?: (e: any) => void;
        onMouseLeave?: (e: any) => void;
        onPointerDown?: (e: any) => void;
        onPointerMove?: (e: any) => void;
        onPointerUp?: (e: any) => void;
        onWheel?: (e: any) => void;
        onSubmit?: (e: any) => void;
        onFocus?: (e: any) => void;
        onBlur?: (e: any) => void;
        onDragOver?: (e: any) => void;
        onDragLeave?: (e: any) => void;
        onDrop?: (e: any) => void;
        [attr: string]: any;
      };
    }
  }
}

interface CanvasItem {
  id: string;
  name: string;
  categoryKey?: string;
  toolKey: string;
  paramValues?: Record<string, any>;
  svg: string;
  dxf: string;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  scaleX?: number;
  scaleY?: number;
  flipX?: boolean;
  flipY?: boolean;
  groupId?: string;
  locked?: boolean;
  widthMm: number;
  heightMm: number;
  materialPresetId?: string;
  materialPresetName?: string;
}

interface SmartSnapGuide {
  id: string;
  axis: 'x' | 'y';
  pos: number;
  kind: 'sheet-origin' | 'sheet-edge' | 'sheet-center' | 'item-center' | 'item-edge' | 'user-guide' | 'grid';
  label: string;
}

export type ShortcutActionId =
  | 'importDxf'
  | 'runNesting'
  | 'openMaterialLibrary'
  | 'openHalftoneLab'
  | 'runQuickPack'
  | 'generateShape'
  | 'focusSelected'
  | 'fitSheet'
  | 'centerSelectedOnSheet'
  | 'duplicateSelected'
  | 'rotateSelected90'
  | 'rotateSelected45'
  | 'mirrorHorizontal'
  | 'mirrorVertical'
  | 'lockSelected'
  | 'cycleGridStyle'
  | 'toggleSmartSnap'
  | 'toggleRulers'
  | 'toggleGeometryCognition'
  | 'toggleToolpath'
  | 'exportSvg'
  | 'exportDxf';

export interface ShortcutBinding {
  code: string;
  keyLabel: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export interface ShortcutDefinition {
  id: ShortcutActionId;
  titleAr: string;
  titleEn: string;
  category: 'الملفات والتعشيش' | 'الخامات والتوليد' | 'التحكم بالكانفاس' | 'الشبكة والعرض الهندسي';
  description: string;
  icon: string;
}

const SHORTCUTS_STORAGE_KEY = 'axislab_custom_shortcuts_v1';

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  {
    id: 'importDxf',
    titleAr: 'استيراد ملفات DXF / SVG / صور',
    titleEn: 'Smart Import',
    category: 'الملفات والتعشيش',
    description: 'فتح نافذة الاستيراد الذكي لملفات DXF وSVG والصور',
    icon: 'fa-file-import',
  },
  {
    id: 'runNesting',
    titleAr: 'تشغيل التعشيش الآلي',
    titleEn: 'Run Auto Nest',
    category: 'الملفات والتعشيش',
    description: 'ترتيب جميع القطع تلقائياً بأعلى كفاءة على اللوح القياسي',
    icon: 'fa-table-cells-large',
  },
  {
    id: 'runQuickPack',
    titleAr: 'الرص الشريطي السريع',
    titleEn: 'Quick Pack (1D)',
    category: 'الملفات والتعشيش',
    description: 'رص القطع في صف أفقي واحد لتغذية الألواح الطولية',
    icon: 'fa-grip-lines',
  },
  {
    id: 'exportSvg',
    titleAr: 'تصدير ملف SVG',
    titleEn: 'Export SVG',
    category: 'الملفات والتعشيش',
    description: 'تحميل التصميم الحالي بصيغة SVG جاهزة للقص',
    icon: 'fa-bezier-curve',
  },
  {
    id: 'exportDxf',
    titleAr: 'تصدير ملف DXF',
    titleEn: 'Export DXF',
    category: 'الملفات والتعشيش',
    description: 'تحميل التصميم الحالي بصيغة DXF متعدد الطبقات',
    icon: 'fa-file-export',
  },
  {
    id: 'generateShape',
    titleAr: 'إضافة / توليد قطعة جديدة',
    titleEn: 'Add / Generate Piece',
    category: 'الخامات والتوليد',
    description: 'تنفيذ المحرك الهندسي وإضافة قطعة جديدة إلى اللوح',
    icon: 'fa-bolt',
  },
  {
    id: 'openMaterialLibrary',
    titleAr: 'فتح مكتبة الخامات',
    titleEn: 'Open Material Library',
    category: 'الخامات والتوليد',
    description: 'الانتقال المباشر إلى مكتبة الخامات وإعدادات الليزر والـ Kerf',
    icon: 'fa-layer-group',
  },
  {
    id: 'openHalftoneLab',
    titleAr: 'فتح مختبر التتبع والهافتون',
    titleEn: 'Trace & Halftone Lab',
    category: 'الخامات والتوليد',
    description: 'فتح مختبر معالجة الصور وتحويلها إلى مسارات قص وحفر ليزر',
    icon: 'fa-microchip',
  },
  {
    id: 'toggleToolpath',
    titleAr: 'معاينة مسار الليزر والـ Analytics',
    titleEn: 'Toggle Laser Toolpath',
    category: 'الخامات والتوليد',
    description: 'إظهار/إخفاء محاكاة رأس الليزر وتحليلات الطاقة ونقاط الاختراق',
    icon: 'fa-wand-magic-sparkles',
  },
  {
    id: 'rotateSelected90',
    titleAr: 'تدوير العنصر 90°',
    titleEn: 'Rotate 90°',
    category: 'التحكم بالكانفاس',
    description: 'تدوير العناصر المحددة بزاوية 90 درجة فورية',
    icon: 'fa-rotate',
  },
  {
    id: 'rotateSelected45',
    titleAr: 'تدوير العنصر 45°',
    titleEn: 'Rotate 45°',
    category: 'التحكم بالكانفاس',
    description: 'تدوير العناصر المحددة بزاوية 45 درجة للأشكال المائلة',
    icon: 'fa-compass-drafting',
  },
  {
    id: 'centerSelectedOnSheet',
    titleAr: 'توسيط العنصر في مركز اللوح (0,0)',
    titleEn: 'Center on Sheet',
    category: 'التحكم بالكانفاس',
    description: 'نقل القطعة المحددة فوراً إلى نقطة الأصل (0,0) وسط اللوح',
    icon: 'fa-crosshairs',
  },
  {
    id: 'duplicateSelected',
    titleAr: 'تكرار العنصر المحدد',
    titleEn: 'Duplicate Selected',
    category: 'التحكم بالكانفاس',
    description: 'استنساخ القطعة المحددة مع إزاحة تلقائية ذكية تمنع التراكب',
    icon: 'fa-clone',
  },
  {
    id: 'mirrorHorizontal',
    titleAr: 'انعكاس أفقي (Mirror X)',
    titleEn: 'Mirror Horizontal',
    category: 'التحكم بالكانفاس',
    description: 'قلب العنصر المحدد أفقياً حول محوره',
    icon: 'fa-arrows-left-right',
  },
  {
    id: 'mirrorVertical',
    titleAr: 'انعكاس عمودي (Mirror Y)',
    titleEn: 'Mirror Vertical',
    category: 'التحكم بالكانفاس',
    description: 'قلب العنصر المحدد عمودياً حول محوره',
    icon: 'fa-arrows-up-down',
  },
  {
    id: 'lockSelected',
    titleAr: 'قفل / فك قفل العنصر المحدد',
    titleEn: 'Lock / Unlock Selected',
    category: 'التحكم بالكانفاس',
    description: 'تثبيت وقفل القطعة المحددة لمنع تحريكها بالخطأ أو فك قفلها',
    icon: 'fa-lock',
  },
  {
    id: 'fitSheet',
    titleAr: 'احتواء اللوح بالكامل في الشاشة',
    titleEn: 'Fit Sheet to Screen',
    category: 'الشبكة والعرض الهندسي',
    description: 'ضبط الزوم والتمركز التلقائي لإظهار لوح 1200×800 مم بالكامل',
    icon: 'fa-expand',
  },
  {
    id: 'focusSelected',
    titleAr: 'تركيز الكاميرا على القطعة المحددة',
    titleEn: 'Focus Selected Piece',
    category: 'الشبكة والعرض الهندسي',
    description: 'تقريب الكاميرا وتوسيطها على العنصر المحدد',
    icon: 'fa-location-crosshairs',
  },
  {
    id: 'cycleGridStyle',
    titleAr: 'تبديل نمط الشبكة الهندسية الخلفية',
    titleEn: 'Cycle CAD Grid Style',
    category: 'الشبكة والعرض الهندسي',
    description: 'التنقل بين أنماط الشبكة (خطوط CAD / نقاط دقيقة / تقاطعات / إخفاء)',
    icon: 'fa-border-all',
  },
  {
    id: 'toggleSmartSnap',
    titleAr: 'تبديل الجذب المغناطيسي الذكي',
    titleEn: 'Toggle Smart Snap',
    category: 'الشبكة والعرض الهندسي',
    description: 'تفعيل أو إيقاف الانطباق المغناطيسي على الشبكة وحواف القطع',
    icon: 'fa-magnet',
  },
  {
    id: 'toggleRulers',
    titleAr: 'إظهار / إخفاء المساطر الهندسية',
    titleEn: 'Toggle Millimeter Rulers',
    category: 'الشبكة والعرض الهندسي',
    description: 'إظهار أو إخفاء المساطر العلوية والجانبية المعايَرة بالمليمتر',
    icon: 'fa-ruler-combined',
  },
  {
    id: 'toggleGeometryCognition',
    titleAr: 'الإدراك الرياضي للبوكسات ودراسة التقاطعات',
    titleEn: 'Mathematical Box Topology & Intersection Study',
    category: 'الشبكة والعرض الهندسي',
    description: 'تحليل طوبولوجيا أوجه البوكسات، المعادلات الهندسية، وفحص التقاطعات وفصلها رياضياً',
    icon: 'fa-cubes-stacked',
  },
];

export const DEFAULT_SHORTCUT_BINDINGS: Record<ShortcutActionId, ShortcutBinding> = {
  importDxf: { code: 'KeyI', keyLabel: 'I', alt: true },
  runNesting: { code: 'KeyN', keyLabel: 'N', alt: true },
  openMaterialLibrary: { code: 'KeyM', keyLabel: 'M', alt: true },
  openHalftoneLab: { code: 'KeyH', keyLabel: 'H', alt: true },
  runQuickPack: { code: 'KeyP', keyLabel: 'P', alt: true },
  generateShape: { code: 'KeyG', keyLabel: 'G', alt: true },
  focusSelected: { code: 'KeyZ', keyLabel: 'Z' },
  fitSheet: { code: 'KeyF', keyLabel: 'F' },
  centerSelectedOnSheet: { code: 'KeyC', keyLabel: 'C' },
  duplicateSelected: { code: 'KeyD', keyLabel: 'D', ctrl: true },
  rotateSelected90: { code: 'KeyR', keyLabel: 'R' },
  rotateSelected45: { code: 'KeyE', keyLabel: 'E' },
  mirrorHorizontal: { code: 'KeyM', keyLabel: 'M' },
  mirrorVertical: { code: 'KeyV', keyLabel: 'V' },
  lockSelected: { code: 'KeyL', keyLabel: 'L' },
  cycleGridStyle: { code: 'KeyG', keyLabel: 'G' },
  toggleSmartSnap: { code: 'KeyS', keyLabel: 'S' },
  toggleRulers: { code: 'KeyU', keyLabel: 'U' },
  toggleGeometryCognition: { code: 'KeyI', keyLabel: 'I' },
  toggleToolpath: { code: 'KeyT', keyLabel: 'T', alt: true },
  exportSvg: { code: 'KeyS', keyLabel: 'S', alt: true },
  exportDxf: { code: 'KeyD', keyLabel: 'D', alt: true },
};

export function formatShortcutBadge(binding?: ShortcutBinding): string {
  if (!binding || !binding.code) return 'غير معين';
  const parts: string[] = [];
  if (binding.ctrl) parts.push('Ctrl');
  if (binding.alt) parts.push('Alt');
  if (binding.shift) parts.push('Shift');
  parts.push(binding.keyLabel || binding.code.replace(/^Key|^Digit/, ''));
  return parts.join(' + ');
}

function loadSavedShortcutBindings(): Record<ShortcutActionId, ShortcutBinding> {
  try {
    const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SHORTCUT_BINDINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SHORTCUT_BINDINGS };
    const merged: Record<ShortcutActionId, ShortcutBinding> = { ...DEFAULT_SHORTCUT_BINDINGS };
    (Object.keys(DEFAULT_SHORTCUT_BINDINGS) as ShortcutActionId[]).forEach((k) => {
      if (parsed[k] && typeof parsed[k].code === 'string') {
        merged[k] = {
          code: parsed[k].code,
          keyLabel: String(parsed[k].keyLabel || parsed[k].code.replace(/^Key|^Digit/, '')),
          ctrl: Boolean(parsed[k].ctrl),
          shift: Boolean(parsed[k].shift),
          alt: Boolean(parsed[k].alt),
        };
      }
    });
    return merged;
  } catch {
    return { ...DEFAULT_SHORTCUT_BINDINGS };
  }
}

function saveShortcutBindings(bindings: Record<ShortcutActionId, ShortcutBinding>): void {
  try {
    localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Ignore storage errors
  }
}

export interface CanvasGuideLine {
  id: string;
  axis: 'x' | 'y';
  pos: number;
  mm: number;
  isCenterLine?: boolean;
  label?: string;
}

export function ensureCenterLineGuides(
  existingGuides: CanvasGuideLine[] = [],
  toleranceMm = 0.2
): CanvasGuideLine[] {
  const safeGuides = Array.isArray(existingGuides) ? existingGuides : [];
  const hasVerticalCenterLine = safeGuides.some(
    (g) => g.axis === 'x' && (g.isCenterLine || Math.abs(g.mm) < toleranceMm)
  );
  const hasHorizontalCenterLine = safeGuides.some(
    (g) => g.axis === 'y' && (g.isCenterLine || Math.abs(g.mm) < toleranceMm)
  );

  if (hasVerticalCenterLine && hasHorizontalCenterLine) {
    return safeGuides;
  }

  const nextGuides = [...safeGuides];

  if (!hasVerticalCenterLine) {
    nextGuides.push({
      id: 'center-line-vertical-x',
      axis: 'x',
      pos: 0,
      mm: 0,
      isCenterLine: true,
      label: 'Center-Line V',
    });
  }

  if (!hasHorizontalCenterLine) {
    nextGuides.push({
      id: 'center-line-horizontal-y',
      axis: 'y',
      pos: 0,
      mm: 0,
      isCenterLine: true,
      label: 'Center-Line H',
    });
  }

  return nextGuides;
}

const MATERIAL_STORAGE_KEY = 'axis_lab_material_presets_v1';
const WORKSPACE_STORAGE_KEY = 'axis_lab_workspace_state_v2';

interface SavedWorkspaceState {
  selectedCategoryKey?: string;
  selectedToolKey?: string;
  paramValues?: Record<string, any>;
  canvasItems?: CanvasItem[];
  selectedItemId?: string | null;
  selectedItemIds?: string[];
  zoom?: number;
  pan?: { x: number; y: number };
  sheetsCount?: number;
  activeSheetIndex?: number;
  showSheetOverlay?: boolean;
  nestingMetrics?: NestingMetrics | null;
}

function resolveToolFromRegistry(
  toolKey: string,
  preferredCategoryKey?: string
): { categoryKey: string; toolKey: string; tool: ToolDefinition } {
  const catKeys = Object.keys(CategoriesConfig);
  if (preferredCategoryKey && CategoriesConfig[preferredCategoryKey]?.tools[toolKey]) {
    return {
      categoryKey: preferredCategoryKey,
      toolKey,
      tool: CategoriesConfig[preferredCategoryKey].tools[toolKey],
    };
  }
  for (const [catKey, cat] of Object.entries(CategoriesConfig)) {
    if (cat.tools[toolKey]) {
      return { categoryKey: catKey, toolKey, tool: cat.tools[toolKey] };
    }
  }
  const fallbackCat = catKeys[0];
  const fallbackToolKey = Object.keys(CategoriesConfig[fallbackCat].tools)[0];
  return {
    categoryKey: fallbackCat,
    toolKey: fallbackToolKey,
    tool: CategoriesConfig[fallbackCat].tools[fallbackToolKey],
  };
}

let __axisLabItemIdSeq = 0;

function createUniqueItemId(prefix = 'item'): string {
  __axisLabItemIdSeq += 1;
  const rand = Math.floor(Math.random() * 10000).toString(36);
  return `${prefix}-${Date.now()}-${__axisLabItemIdSeq}-${rand}`;
}

function cloneParamValues(
  params?: Record<string, any>
): Record<string, any> | undefined {
  if (!params || typeof params !== 'object') return undefined;
  try {
    if (typeof structuredClone === 'function') {
      return structuredClone(params);
    }
  } catch {
    // Fallback below if params contain non-cloneable fields
  }
  const cloned: Record<string, any> = {};
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) {
      cloned[k] = v.map((entry) =>
        entry && typeof entry === 'object' ? { ...entry } : entry
      );
    } else if (v && typeof v === 'object') {
      cloned[k] = { ...v };
    } else {
      cloned[k] = v;
    }
  }
  return cloned;
}

function formatDuplicateName(baseName: string, existingNames: Set<string>): string {
  const cleanBase = String(baseName || 'قطعة')
    .replace(/\s*\(نسخة(?:\s+\d+)?\)\s*$/u, '')
    .trim() || 'قطعة';
  const firstCandidate = `${cleanBase} (نسخة)`;
  if (!existingNames.has(firstCandidate)) {
    return firstCandidate;
  }
  let n = 2;
  while (existingNames.has(`${cleanBase} (نسخة ${n})`) && n < 9999) {
    n += 1;
  }
  return `${cleanBase} (نسخة ${n})`;
}

function computeSvgFingerprint(svg?: string): string {
  if (!svg) return '0';
  const len = svg.length;
  if (len <= 64) {
    let h = 2166136261;
    for (let i = 0; i < len; i++) {
      h ^= svg.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `${len}_${(h >>> 0).toString(36)}`;
  }
  let h = 2166136261 ^ len;
  const stride = Math.max(1, Math.floor(len / 32));
  for (let i = 0; i < len; i += stride) {
    h ^= svg.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= svg.charCodeAt(len - 1);
  h = Math.imul(h, 16777619);
  return `${len}_${(h >>> 0).toString(36)}`;
}

interface SpawnRectBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

function getItemAxisAlignedBoxPx(
  item: Pick<CanvasItem, 'widthMm' | 'heightMm' | 'rotation' | 'scale' | 'scaleX' | 'scaleY'>,
  xPos: number,
  yPos: number,
  scalePx: number
): SpawnRectBox {
  const sx = Math.max(0.05, Number(item.scaleX ?? item.scale ?? 1) || 1);
  const sy = Math.max(0.05, Number(item.scaleY ?? item.scale ?? 1) || 1);
  const baseW = Math.max(16, (Number(item.widthMm) || 40) * sx * scalePx);
  const baseH = Math.max(16, (Number(item.heightMm) || 40) * sy * scalePx);
  const rad = ((Number(item.rotation) || 0) * Math.PI) / 180;
  const cosA = Math.abs(Math.cos(rad));
  const sinA = Math.abs(Math.sin(rad));
  const w = Math.max(16, baseW * cosA + baseH * sinA);
  const h = Math.max(16, baseW * sinA + baseH * cosA);
  return {
    left: xPos - w / 2,
    right: xPos + w / 2,
    top: yPos - h / 2,
    bottom: yPos + h / 2,
    cx: xPos,
    cy: yPos,
    w,
    h,
  };
}

function rectsOverlapWithGap(a: SpawnRectBox, b: SpawnRectBox, gapPx: number): boolean {
  return (
    a.left < b.right + gapPx - 0.25 &&
    a.right > b.left - gapPx + 0.25 &&
    a.top < b.bottom + gapPx - 0.25 &&
    a.bottom > b.top - gapPx + 0.25
  );
}

function findNonOverlappingSpawnClusterOffset(
  existingItems: CanvasItem[],
  movingItems: Array<Pick<CanvasItem, 'x' | 'y' | 'widthMm' | 'heightMm' | 'rotation' | 'scale' | 'scaleX' | 'scaleY'>>,
  sheetWidthMm: number,
  sheetHeightMm: number,
  marginMm: number,
  gapMm: number,
  preferOrigin = false
): { dx: number; dy: number; placedInsideSheet: boolean; hasCollision: boolean } {
  const scalePx = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);
  const halfSheetW = (sheetWidthMm * scalePx) / 2;
  const halfSheetH = (sheetHeightMm * scalePx) / 2;
  const marginPx = Math.max(0, marginMm * scalePx);
  const gapPx = Math.max(2, gapMm * scalePx);
  const minX = -halfSheetW + marginPx;
  const maxX = halfSheetW - marginPx;
  const minY = -halfSheetH + marginPx;
  const maxY = halfSheetH - marginPx;

  const existingBoxes = existingItems.map((it) =>
    getItemAxisAlignedBoxPx(it, it.x, it.y, scalePx)
  );
  const movingBoxes = movingItems.map((it) =>
    getItemAxisAlignedBoxPx(it, it.x, it.y, scalePx)
  );

  if (movingBoxes.length === 0) {
    return { dx: 0, dy: 0, placedInsideSheet: true, hasCollision: false };
  }

  let clusterLeft = Infinity;
  let clusterRight = -Infinity;
  let clusterTop = Infinity;
  let clusterBottom = -Infinity;
  for (const b of movingBoxes) {
    if (b.left < clusterLeft) clusterLeft = b.left;
    if (b.right > clusterRight) clusterRight = b.right;
    if (b.top < clusterTop) clusterTop = b.top;
    if (b.bottom > clusterBottom) clusterBottom = b.bottom;
  }
  const clusterW = clusterRight - clusterLeft;
  const clusterH = clusterBottom - clusterTop;

  const fitsInSheet = (dx: number, dy: number): boolean =>
    clusterLeft + dx >= minX - 0.5 &&
    clusterRight + dx <= maxX + 0.5 &&
    clusterTop + dy >= minY - 0.5 &&
    clusterBottom + dy <= maxY + 0.5;

  const hitsExisting = (dx: number, dy: number): boolean => {
    for (let i = 0; i < movingBoxes.length; i++) {
      const m = movingBoxes[i];
      const moved: SpawnRectBox = {
        left: m.left + dx,
        right: m.right + dx,
        top: m.top + dy,
        bottom: m.bottom + dy,
        cx: m.cx + dx,
        cy: m.cy + dy,
        w: m.w,
        h: m.h,
      };
      for (let j = 0; j < existingBoxes.length; j++) {
        if (rectsOverlapWithGap(moved, existingBoxes[j], gapPx)) {
          return true;
        }
      }
    }
    return false;
  };

  if (existingBoxes.length === 0 && fitsInSheet(0, 0)) {
    return { dx: 0, dy: 0, placedInsideSheet: true, hasCollision: false };
  }

  if (!preferOrigin) {
    // Try immediate neighbors around the original cluster first (Right, Above, Left, Below, Diagonals)
    const stepX = clusterW + gapPx;
    const stepY = clusterH + gapPx;
    const directCandidates: Array<[number, number]> = [
      [stepX, 0],
      [0, -stepY],
      [-stepX, 0],
      [0, stepY],
      [stepX, -stepY],
      [-stepX, -stepY],
      [stepX, stepY],
      [-stepX, stepY],
      [stepX * 2, 0],
      [0, -stepY * 2],
    ];
    for (const [dx, dy] of directCandidates) {
      const rdx = Math.round(dx * 10) / 10;
      const rdy = Math.round(dy * 10) / 10;
      if (fitsInSheet(rdx, rdy) && !hitsExisting(rdx, rdy)) {
        return { dx: rdx, dy: rdy, placedInsideSheet: true, hasCollision: false };
      }
    }
  } else if (fitsInSheet(0, 0) && !hitsExisting(0, 0)) {
    return { dx: 0, dy: 0, placedInsideSheet: true, hasCollision: false };
  }

  // Full sheet grid scan (bottom-left -> top-right) with adaptive stride
  const strideX = Math.max(12, Math.min(Math.max(18, clusterW * 0.5), 48 * scalePx));
  const strideY = Math.max(12, Math.min(Math.max(18, clusterH * 0.5), 48 * scalePx));
  const startLeft = minX;
  const endLeft = maxX - clusterW;
  const startTop = maxY - clusterH;
  const endTop = minY;

  if (endLeft >= startLeft && startTop >= endTop) {
    let iterations = 0;
    const maxIterations = 2400;
    for (let top = startTop; top >= endTop - 0.5 && iterations < maxIterations; top -= strideY) {
      const clampedTop = Math.max(top, endTop);
      for (let left = startLeft; left <= endLeft + 0.5 && iterations < maxIterations; left += strideX) {
        const clampedLeft = Math.min(left, endLeft);
        iterations += 1;
        const dx = Math.round((clampedLeft - clusterLeft) * 10) / 10;
        const dy = Math.round((clampedTop - clusterTop) * 10) / 10;
        if (!hitsExisting(dx, dy)) {
          return { dx, dy, placedInsideSheet: true, hasCollision: false };
        }
      }
    }

    // Second pass: snap tightly to right/above edges of existing parts (bottom-aligned)
    for (let i = 0; i < existingBoxes.length; i++) {
      const ex = existingBoxes[i];
      const snapCandidates: Array<[number, number]> = [
        [ex.right + gapPx - clusterLeft, ex.bottom - clusterH - clusterTop],
        [ex.left - clusterLeft, ex.top - gapPx - clusterH - clusterTop],
        [ex.left - gapPx - clusterW - clusterLeft, ex.bottom - clusterH - clusterTop],
        [ex.left - clusterLeft, ex.bottom + gapPx - clusterTop],
      ];
      for (const [dx, dy] of snapCandidates) {
        const rdx = Math.round(dx * 10) / 10;
        const rdy = Math.round(dy * 10) / 10;
        if (fitsInSheet(rdx, rdy) && !hitsExisting(rdx, rdy)) {
          return { dx: rdx, dy: rdy, placedInsideSheet: true, hasCollision: false };
        }
      }
    }
  }

  // Fallback: place neatly offset inside sheet bounds if sheet is completely full
  const nudgeStep = Math.max(10, Math.min(28, gapPx * 1.5));
  const fallbackIdx = (existingItems.length % 8) + 1;
  let fdx = fallbackIdx * nudgeStep;
  let fdy = fallbackIdx * nudgeStep;
  if (!fitsInSheet(fdx, fdy)) {
    const clampedLeft = Math.max(minX, Math.min(maxX - clusterW, clusterLeft + (fallbackIdx % 4) * nudgeStep));
    const clampedTop = Math.max(minY, Math.min(maxY - clusterH, clusterTop + (fallbackIdx % 4) * nudgeStep));
    fdx = Math.round((clampedLeft - clusterLeft) * 10) / 10;
    fdy = Math.round((clampedTop - clusterTop) * 10) / 10;
  }
  return {
    dx: Math.round(fdx * 10) / 10,
    dy: Math.round(fdy * 10) / 10,
    placedInsideSheet: fitsInSheet(fdx, fdy),
    hasCollision: true,
  };
}

function findNonOverlappingSpawnPosition(
  existingItems: CanvasItem[],
  newItem: Pick<CanvasItem, 'widthMm' | 'heightMm' | 'rotation' | 'scale' | 'scaleX' | 'scaleY'>,
  sheetWidthMm: number,
  sheetHeightMm: number,
  marginMm: number,
  gapMm: number
): { x: number; y: number; placedInsideSheet: boolean; hasCollision: boolean } {
  const pxScale = getCanvasPixelsPerMm(sheetWidthMm, sheetHeightMm);
  const res = findFreePlacementPosition(existingItems, newItem, {
    sheetWidthMm,
    sheetHeightMm,
    pxPerMm: pxScale,
    marginMm: Math.max(10, Number(marginMm) || 10),
    gapMm: Math.max(10, Number(gapMm) || 10),
    sheetGapMm: MULTI_SHEET_GAP_MM,
  });
  return {
    x: res.x,
    y: res.y,
    placedInsideSheet: res.placedInsideSheet,
    hasCollision: res.hasCollision,
  };
}

function getRootOperationId(id: string): string {
  return String(id || '').replace(/(?:_part_\d+(?:_\d+)?)+$/, '');
}

function isDecomposedPartId(id: string): boolean {
  return /_part_\d+/.test(String(id || ''));
}

function stripDecomposedPartLabel(name: string): string {
  return String(name || '').replace(
    /\s+-\s+(?:BOTTOM|TOP|FRONT|BACK|LEFT|RIGHT|FACE.*|BASE.*|قطعة\s+\d+).*$/i,
    ''
  );
}

const MULTI_PART_BATCH_TOOL_KEYS = new Set([
  'CupcakePickSet',
  'CoasterSetGenerator',
  'KeychainBadgeBuilder',
  'BookmarkTemplate',
  'ParametricBasicShapes',
]);

function isSingleUnitTopperTool(toolKey?: string, categoryKey?: string, id?: string): boolean {
  const tk = String(toolKey || '');
  const idStr = String(id || '');
  if (
    MULTI_PART_BATCH_TOOL_KEYS.has(tk) ||
    /item-(?:CupcakePickSet|CoasterSetGenerator|KeychainBadgeBuilder|BookmarkTemplate|ParametricBasicShapes)\b/i.test(
      idStr
    )
  ) {
    return false;
  }
  return (
    categoryKey === 'NamesAndToppers' ||
    tk === 'ClassicTopper' ||
    tk === 'HoopTopper' ||
    tk === 'DynamicNameTag' ||
    tk === 'DoubleLineCakeTopper' ||
    tk === 'CrownBadgeTopper' ||
    tk === 'WreathFloralTopper' ||
    tk === 'NumberAgeTopper' ||
    tk === 'CrescentMoonTopper' ||
    tk === 'HeartBalloonsTopper' ||
    tk === 'GraduationCapTopper' ||
    /item-(?:ClassicTopper|HoopTopper|DynamicNameTag|DoubleLineCakeTopper|CrownBadgeTopper|WreathFloralTopper|NumberAgeTopper|CrescentMoonTopper|HeartBalloonsTopper|GraduationCapTopper)\b/i.test(
      idStr
    )
  );
}

function hydrateSavedCanvasItem(rawItem: CanvasItem): CanvasItem {
  const resolved = resolveToolFromRegistry(rawItem.toolKey, rawItem.categoryKey);
  const defaults: Record<string, any> = {};
  resolved.tool.params.forEach((p) => {
    defaults[p.id] = p.val ?? (p.type === 'range' ? p.min ?? 50 : '');
  });
  const effectiveParams =
    rawItem.paramValues && typeof rawItem.paramValues === 'object'
      ? { ...defaults, ...rawItem.paramValues }
      : defaults;

  const isTopperSingleUnit = isSingleUnitTopperTool(
    resolved.toolKey,
    resolved.categoryKey,
    rawItem.id
  );
  const isDecomposedPart = !isTopperSingleUnit && isDecomposedPartId(rawItem.id);
  const isCustomVectorTool =
    resolved.toolKey === 'ExternalDxfTool' ||
    resolved.toolKey === 'ImageTracerTool' ||
    resolved.toolKey === 'WaveHalftone' ||
    rawItem.id.startsWith('item-imported-') ||
    rawItem.id.startsWith('item-archive-') ||
    rawItem.id.startsWith('item-svg-') ||
    rawItem.id.startsWith('cam-img-');

  if (
    rawItem.svg &&
    rawItem.svg.trim().length > 0 &&
    (isDecomposedPart || isCustomVectorTool) &&
    Number(rawItem.widthMm) > 0 &&
    Number(rawItem.heightMm) > 0
  ) {
    return {
      ...rawItem,
      categoryKey: resolved.categoryKey,
      toolKey: resolved.toolKey,
      paramValues: effectiveParams,
      svg: rawItem.svg,
      dxf: rawItem.dxf || '',
      widthMm: Number(rawItem.widthMm),
      heightMm: Number(rawItem.heightMm),
      rotation: Number.isFinite(Number(rawItem.rotation)) ? Number(rawItem.rotation) : 0,
      scale: Number.isFinite(Number(rawItem.scale)) && Number(rawItem.scale) > 0 ? Number(rawItem.scale) : 1,
      scaleX:
        Number.isFinite(Number(rawItem.scaleX)) && Number(rawItem.scaleX) > 0
          ? Number(rawItem.scaleX)
          : Number.isFinite(Number(rawItem.scale)) && Number(rawItem.scale) > 0
          ? Number(rawItem.scale)
          : 1,
      scaleY:
        Number.isFinite(Number(rawItem.scaleY)) && Number(rawItem.scaleY) > 0
          ? Number(rawItem.scaleY)
          : Number.isFinite(Number(rawItem.scale)) && Number(rawItem.scale) > 0
          ? Number(rawItem.scale)
          : 1,
    };
  }

  try {
    const out = executeAxisLabEngine(resolved.toolKey, resolved.tool.engine, effectiveParams);
    if (isTopperSingleUnit && isDecomposedPartId(rawItem.id)) {
      const rootId = getRootOperationId(rawItem.id);
      return {
        ...rawItem,
        id: rootId,
        name: stripDecomposedPartLabel(rawItem.name || resolved.tool.name),
        categoryKey: resolved.categoryKey,
        toolKey: resolved.toolKey,
        paramValues: effectiveParams,
        svg: out.svg,
        dxf: out.dxf,
        widthMm: Number(rawItem.widthMm) > 0 ? Number(rawItem.widthMm) : out.widthMm,
        heightMm: Number(rawItem.heightMm) > 0 ? Number(rawItem.heightMm) : out.heightMm,
        rotation: Number.isFinite(Number(rawItem.rotation)) ? Number(rawItem.rotation) : 0,
        scale: Number.isFinite(Number(rawItem.scale)) && Number(rawItem.scale) > 0 ? Number(rawItem.scale) : 1,
        scaleX:
          Number.isFinite(Number(rawItem.scaleX)) && Number(rawItem.scaleX) > 0
            ? Number(rawItem.scaleX)
            : Number.isFinite(Number(rawItem.scale)) && Number(rawItem.scale) > 0
            ? Number(rawItem.scale)
            : 1,
        scaleY:
          Number.isFinite(Number(rawItem.scaleY)) && Number(rawItem.scaleY) > 0
            ? Number(rawItem.scaleY)
            : Number.isFinite(Number(rawItem.scale)) && Number(rawItem.scale) > 0
            ? Number(rawItem.scale)
            : 1,
      };
    }
    if (isDecomposedPart) {
      const partMatches = Array.from(String(rawItem.id).matchAll(/_part_(\d+)/g));
      const lastPartNum =
        partMatches.length > 0 ? parseInt(partMatches[partMatches.length - 1][1], 10) : 1;
      const rootId = getRootOperationId(rawItem.id);
      const tempParent: CanvasItem = {
        ...rawItem,
        id: rootId,
        name: stripDecomposedPartLabel(rawItem.name || resolved.tool.name),
        svg: out.svg,
        dxf: out.dxf,
        widthMm: out.widthMm,
        heightMm: out.heightMm,
      };
      const parts = decomposeItemIntoIndividualParts(tempParent);
      const matchedPart = parts[Math.max(0, Math.min(parts.length - 1, lastPartNum - 1))];
      if (matchedPart && parts.length > 1) {
        return {
          ...rawItem,
          categoryKey: resolved.categoryKey,
          toolKey: resolved.toolKey,
          paramValues: effectiveParams,
          svg: matchedPart.svg,
          dxf: '',
          widthMm: matchedPart.widthMm,
          heightMm: matchedPart.heightMm,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
        };
      }
    }
    return {
      ...rawItem,
      categoryKey: resolved.categoryKey,
      toolKey: resolved.toolKey,
      paramValues: effectiveParams,
      svg: out.svg,
      dxf: out.dxf,
      widthMm: out.widthMm,
      heightMm: out.heightMm,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
    };
  } catch {
    return {
      ...rawItem,
      categoryKey: resolved.categoryKey,
      toolKey: resolved.toolKey,
      paramValues: effectiveParams,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
    };
  }
}

function sanitizeAndDeduplicateCanvasItems(
  items: CanvasItem[],
  activeSelectedId?: string | null
): CanvasItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  if (items.length === 1) {
    const only = items[0];
    if (
      only &&
      isDecomposedPartId(only.id) &&
      isSingleUnitTopperTool(only.toolKey, only.categoryKey, only.id)
    ) {
      return [hydrateSavedCanvasItem(only)];
    }
    return items;
  }

  // 0. Drop exact duplicate IDs (keeping the first valid entry) before grouping by root ID
  const seenExactIds = new Set<string>();
  const uniqueItems: CanvasItem[] = [];
  for (const item of items) {
    if (!item || !item.id) continue;
    if (seenExactIds.has(item.id)) continue;
    seenExactIds.add(item.id);
    uniqueItems.push(item);
  }

  // 1. Group items by root operation ID and remove stale multi-level decomposition leftovers
  const byRoot = new Map<string, CanvasItem[]>();
  const rootOrder: string[] = [];

  for (const item of uniqueItems) {
    const rootId = getRootOperationId(item.id);
    if (!byRoot.has(rootId)) {
      byRoot.set(rootId, []);
      rootOrder.push(rootId);
    }
    byRoot.get(rootId)!.push(item);
  }

  const cleanedGroups: { rootId: string; items: CanvasItem[]; isKeepAlways: boolean }[] = [];

  for (const rootId of rootOrder) {
    const group = byRoot.get(rootId)!;
    const firstInGroup = group[0];
    if (
      firstInGroup &&
      isSingleUnitTopperTool(firstInGroup.toolKey, firstInGroup.categoryKey, rootId) &&
      (group.length > 1 || isDecomposedPartId(firstInGroup.id))
    ) {
      const hasExplicitCopies = group.some(
        (it) => !isDecomposedPartId(it.id) || /\(نسخة(?:\s+\d+)?\)/u.test(String(it.name || ''))
      );
      if (hasExplicitCopies) {
        cleanedGroups.push({
          rootId,
          items: group.map((it) => hydrateSavedCanvasItem(it)),
          isKeepAlways: true,
        });
        continue;
      }
      const healed = hydrateSavedCanvasItem({
        ...firstInGroup,
        id: rootId,
        name: stripDecomposedPartLabel(firstInGroup.name),
      });
      cleanedGroups.push({
        rootId,
        items: [healed],
        isKeepAlways: Boolean(healed.locked) || healed.name.includes('(نسخة'),
      });
      continue;
    }

    if (group.length === 1) {
      const single = group[0];
      const keepPartIdentity =
        isDecomposedPartId(single.id) &&
        !isSingleUnitTopperTool(single.toolKey, single.categoryKey, rootId);
      const normId =
        isDecomposedPartId(single.id) && !keepPartIdentity ? rootId : single.id;
      const normName =
        isDecomposedPartId(single.id) && !keepPartIdentity
          ? stripDecomposedPartLabel(single.name)
          : single.name;
      cleanedGroups.push({
        rootId,
        items: [{ ...single, id: normId, name: normName }],
        isKeepAlways:
          Boolean(single.locked) ||
          single.name.includes('(نسخة)') ||
          single.toolKey === 'ExternalDxfTool' ||
          single.toolKey === 'ImageTracerTool' ||
          single.id.startsWith('item-svg-'),
      });
      continue;
    }

    // Check if one of the decomposed parts in this group was overwritten with a full multi-part assembly
    const fullAssemblyInPart = group.find(
      (it) => isDecomposedPartId(it.id) && decomposeItemIntoIndividualParts(it).length > 1
    );
    if (fullAssemblyInPart) {
      const collapsed: CanvasItem = {
        ...fullAssemblyInPart,
        id: rootId,
        name: stripDecomposedPartLabel(fullAssemblyInPart.name),
      };
      cleanedGroups.push({
        rootId,
        items: [collapsed],
        isKeepAlways: Boolean(collapsed.locked) || collapsed.name.includes('(نسخة)'),
      });
      continue;
    }

    // If parts were re-decomposed multiple times (_part_1_part_1 vs _part_2), keep only the latest prefix
    let maxDepth = 0;
    let deepestPrefix = rootId;
    for (const it of group) {
      const matches = it.id.match(/_part_\d+(?:_\d+)?/g) || [];
      if (matches.length >= maxDepth) {
        maxDepth = matches.length;
        deepestPrefix = it.id.replace(/_part_\d+(?:_\d+)?$/, '');
      }
    }

    const latestParts = group
      .filter((it) => it.id.replace(/_part_\d+(?:_\d+)?$/, '') === deepestPrefix)
      .map((it, idx) => ({
        ...it,
        id: `${rootId}_part_${idx + 1}`,
      }));

    const finalGroupItems = latestParts.length > 0 ? latestParts : group;
    cleanedGroups.push({
      rootId,
      items: finalGroupItems,
      isKeepAlways: true,
    });
  }

  return ensureUniqueCanvasItemIds(cleanedGroups.flatMap((g) => g.items));
}

function ensureUniqueCanvasItemIds(items: CanvasItem[]): CanvasItem[] {
  if (!Array.isArray(items) || items.length === 0) return items;
  const seen = new Set<string>();
  let mutated = false;
  const result = items.map((item) => {
    if (!item) return item;
    const rawId = typeof item.id === 'string' ? item.id.trim() : '';
    if (rawId && !seen.has(rawId)) {
      seen.add(rawId);
      return item;
    }
    mutated = true;
    const partMatch = rawId.match(/(_part_\d+(?:_\d+)?)$/);
    const basePrefix =
      (rawId ? getRootOperationId(rawId) : '') || `item-${item.toolKey || 'copy'}`;
    let nextId = partMatch
      ? `${createUniqueItemId(basePrefix)}${partMatch[1]}`
      : createUniqueItemId(basePrefix);
    while (seen.has(nextId)) {
      nextId = partMatch
        ? `${createUniqueItemId(basePrefix)}${partMatch[1]}`
        : createUniqueItemId(basePrefix);
    }
    seen.add(nextId);
    return { ...item, id: nextId };
  });
  return mutated ? result : items;
}

function saveWorkspaceStateCompact(state: SavedWorkspaceState): void {
  const snapshot = serializeWorkspaceSnapshot(state as any);
  saveSnapshotToLocalStorage(snapshot);
  void saveWorkspaceSnapshot(snapshot);
}

let cachedInitialWorkspaceState: SavedWorkspaceState | null | undefined = undefined;

function loadSavedWorkspaceState(): SavedWorkspaceState | null {
  if (cachedInitialWorkspaceState !== undefined) {
    return cachedInitialWorkspaceState;
  }
  try {
    const snap = loadSnapshotFromLocalStorage();
    if (snap && typeof snap === 'object') {
      const parsed = deserializeWorkspaceSnapshot(snap) as SavedWorkspaceState | null;
      if (parsed && Array.isArray(parsed.canvasItems) && parsed.canvasItems.length > 0) {
        const hydrated = parsed.canvasItems.map(hydrateSavedCanvasItem);
        parsed.canvasItems = sanitizeAndDeduplicateCanvasItems(hydrated, parsed.selectedItemId);
      }
      // Never write back during read/boot hydration!
      cachedInitialWorkspaceState = parsed;
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  cachedInitialWorkspaceState = null;
  return null;
}

const CanvasSvgSurface = React.memo(
  function CanvasSvgSurface({
    svg,
    widthPx,
    heightPx,
    toolpathMode = false,
    layerFilter = 'ALL',
    strokePx = 0,
  }: {
    svg: string;
    widthPx: number;
    heightPx: number;
    toolpathMode?: boolean;
    layerFilter?: ToolpathLayerFilter;
    strokePx?: number;
  }) {
    const htmlObj = useMemo(() => ({ __html: svg }), [svg]);
    const effectiveStrokeCss = strokePx <= 0 ? '1px' : `${strokePx}px`;
    const effectiveActiveStrokeCss = strokePx <= 0 ? '1px' : `${strokePx}px`;
    const effectiveToolpathStrokeCss = strokePx <= 0 ? '1px' : `${strokePx}px`;
    return (
      <div
        data-layer-filter={toolpathMode ? layerFilter : undefined}
        style={
          {
            width: `${widthPx}px`,
            height: `${heightPx}px`,
            '--cad-workspace-stroke-width': effectiveStrokeCss,
            '--cad-workspace-stroke-active': effectiveActiveStrokeCss,
            '--cad-toolpath-stroke-width': effectiveToolpathStrokeCss,
          } as React.CSSProperties
        }
        className={`laser-hairline-svg cad-item-svg-box ${
          toolpathMode ? 'toolpath-viz-mode' : ''
        } flex items-center justify-center [&>svg]:w-full [&>svg]:h-full pointer-events-none`}
        dangerouslySetInnerHTML={htmlObj}
      />
    );
  },
  (prev, next) =>
    prev.svg === next.svg &&
    prev.widthPx === next.widthPx &&
    prev.heightPx === next.heightPx &&
    prev.toolpathMode === next.toolpathMode &&
    prev.layerFilter === next.layerFilter &&
    prev.strokePx === next.strokePx
);

export default function App() {
  const categoryKeys = Object.keys(CategoriesConfig);
  const initialSavedRef = useRef<SavedWorkspaceState | null>(loadSavedWorkspaceState());
  const hydrationGuardRef = useRef(createHydrationGuard(true));
  const isFirstToolEffectRunRef = useRef<boolean>(true);
  const engineRafRef = useRef<number | null>(null);

  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string>(() => {
    const savedCat = initialSavedRef.current?.selectedCategoryKey;
    return savedCat && CategoriesConfig[savedCat] ? savedCat : categoryKeys[0];
  });
  const [selectedToolKey, setSelectedToolKey] = useState<string>(() => {
    const savedCat = initialSavedRef.current?.selectedCategoryKey;
    const validCat = savedCat && CategoriesConfig[savedCat] ? savedCat : categoryKeys[0];
    const savedTool = initialSavedRef.current?.selectedToolKey;
    return savedTool && CategoriesConfig[validCat]?.tools[savedTool]
      ? savedTool
      : Object.keys(CategoriesConfig[validCat].tools)[0];
  });

  const currentTool: ToolDefinition =
    CategoriesConfig[selectedCategoryKey]?.tools[selectedToolKey] ||
    CategoriesConfig[categoryKeys[0]].tools[Object.keys(CategoriesConfig[categoryKeys[0]].tools)[0]];

  const [paramValues, setParamValues] = useState<Record<string, any>>(() => {
    const savedParams = initialSavedRef.current?.paramValues;
    if (savedParams && typeof savedParams === 'object' && Object.keys(savedParams).length > 0) {
      return savedParams;
    }
    const defaults: Record<string, any> = {};
    currentTool.params.forEach((p) => {
      defaults[p.id] = p.val ?? (p.type === 'range' ? p.min ?? 50 : '');
    });
    return defaults;
  });
  const [autoGenerate, setAutoGenerate] = useState<boolean>(true);

  // Right Sidebar Mode: 'tools' (Registry) | 'archive' (Program Archive) | 'materials' (Material Library) | 'batch' (Batch Processor)
  const [sidebarMode, setSidebarMode] = useState<'tools' | 'archive' | 'materials' | 'batch'>('tools');
  const [programArchiveItems, setProgramArchiveItems] = useState<ProgramArchiveItem[]>([]);
  const [fullBackupModalOpen, setFullBackupModalOpen] = useState<boolean>(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState<boolean>(false);
  const [recoverySnapshot, setRecoverySnapshot] = useState<CrashRecoverySnapshot | null>(null);
  const [importStudioOpen, setImportStudioOpen] = useState<boolean>(false);
  const [importStudioInitialAsset, setImportStudioInitialAsset] =
    useState<UniversalImportedAsset | null>(null);
  const [importStudioInitialFiles, setImportStudioInitialFiles] = useState<File[] | null>(null);
  const [importStudioEditingCanvasItemId, setImportStudioEditingCanvasItemId] =
    useState<string | null>(null);
  const [importStudioEditingArchiveItemId, setImportStudioEditingArchiveItemId] =
    useState<string | null>(null);

  // Configurable Auto-Nesting Configuration (Sheet = 1200×800 mm, Default Clearance Offset = 5.0 mm, persisted in localStorage)
  const [nestingConfig, setNestingConfig] = useState<NestingConfig>(() => {
    try {
      const raw = localStorage.getItem('axislab_nesting_config_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            ...HARDCODED_NESTING_CONFIG,
            partSpacing:
              Number.isFinite(Number(parsed.partSpacing)) && Number(parsed.partSpacing) >= 0.5
                ? Number(parsed.partSpacing)
                : HARDCODED_NESTING_CONFIG.partSpacing,
            sheetMargin:
              Number.isFinite(Number(parsed.sheetMargin)) && Number(parsed.sheetMargin) >= 0.5
                ? Number(parsed.sheetMargin)
                : HARDCODED_NESTING_CONFIG.sheetMargin,
            allowRotation90:
              typeof parsed.allowRotation90 === 'boolean'
                ? parsed.allowRotation90
                : HARDCODED_NESTING_CONFIG.allowRotation90,
            fastPackHeuristic: Boolean(parsed.fastPackHeuristic),
            fastNesting: Boolean(parsed.fastPackHeuristic),
          };
        }
      }
    } catch {
      // ignore storage read error
    }
    return HARDCODED_NESTING_CONFIG;
  });
  const [selectedNestingStrategy, setSelectedNestingStrategy] =
    useState<NestingStrategyId>('AUTO_TOURNAMENT');
  const [showSheetOverlay, setShowSheetOverlay] = useState<boolean>(() =>
    initialSavedRef.current?.showSheetOverlay !== undefined
      ? Boolean(initialSavedRef.current.showSheetOverlay)
      : true
  );
  const [nestingMetrics, setNestingMetrics] = useState<NestingMetrics | null>(() =>
    initialSavedRef.current?.nestingMetrics ?? null
  );
  const [isNestingInProgress, setIsNestingInProgress] = useState<boolean>(false);
  const [nestingProgress, setNestingProgress] = useState<number>(0);
  const [nestingStageLabel, setNestingStageLabel] = useState<string>('');
  const [activeCpuWorkers, setActiveCpuWorkers] = useState<number>(0);
  const [compactFirstWeight, setCompactFirstWeight] = useState<number>(() => {
    try {
      const learned = HeuristicMemoryManager.getManualLessonsSummary().learnedCompactFirstWeight;
      return typeof learned === 'number' ? learned : 2.4;
    } catch {
      return 2.4;
    }
  });
  const [manualNestBaseline, setManualNestBaseline] = useState<ManualAdjustmentSnapshot | null>(null);
  const [manualMemoryVersion, setManualMemoryVersion] = useState<number>(0);
  const [liveConvergenceLog, setLiveConvergenceLog] = useState<
    EvolutionaryGenerationConvergenceStat[]
  >([]);
  const [showNfpPaths, setShowNfpPaths] = useState<boolean>(false);
  const [showGeometryCognition, setShowGeometryCognition] = useState<boolean>(false);
  const [box3DPreviewOpen, setBox3DPreviewOpen] = useState<boolean>(false);
  const [boxAssemblyGuideOpen, setBoxAssemblyGuideOpen] = useState<boolean>(false);
  const [preview3DOverrideItem, setPreview3DOverrideItem] = useState<WorkspaceSheetItem3D | null>(null);
  const [highlightedGeometryEventId, setHighlightedGeometryEventId] = useState<string | null>(null);
  const [showPrincipalAxes, setShowPrincipalAxes] = useState<boolean>(true);
  const [showBoxMatingGraph, setShowBoxMatingGraph] = useState<boolean>(true);
  const [showConvexHulls, setShowConvexHulls] = useState<boolean>(false);
  const [showNestingGhostPreview, setShowNestingGhostPreview] = useState<boolean>(false);
  const [hoveredNfpMeasurement, setHoveredNfpMeasurement] =
    useState<NfpHoverClearanceMeasurement | null>(null);
  const nestingTimerRefs = useRef<number[]>([]);
  const nestingAbortControllerRef = useRef<AbortController | null>(null);

  // Material Library Presets State (Acrylic, Plywood, MDF)
  const [materialPresets, setMaterialPresets] = useState<MaterialPreset[]>(() => {
    try {
      const saved = localStorage.getItem(MATERIAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fallback to defaults
    }
    return DEFAULT_MATERIAL_PRESETS;
  });
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_MATERIAL_PRESETS[0].id);

  const activePreset = materialPresets.find((p) => p.id === activePresetId) || null;

  useEffect(() => {
    try {
      localStorage.setItem(MATERIAL_STORAGE_KEY, JSON.stringify(materialPresets));
    } catch {
      // Ignore storage errors
    }
  }, [materialPresets]);

  // Interactive Canvas State & 10-Step Undo/Redo History Stack
  const MAX_HISTORY_STEPS = 10;
  const [canvasItems, setCanvasItems] = useState<CanvasItem[]>(() => {
    const savedItems = initialSavedRef.current?.canvasItems;
    if (Array.isArray(savedItems) && savedItems.length > 0) {
      return savedItems;
    }
    return [];
  });
  const [historyPast, setHistoryPast] = useState<CanvasItem[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<CanvasItem[][]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(() => {
    const savedItems = initialSavedRef.current?.canvasItems;
    const savedId = initialSavedRef.current?.selectedItemId;
    if (Array.isArray(savedItems) && savedItems.length > 0) {
      return savedId && savedItems.some((i) => i.id === savedId) ? savedId : savedItems[0].id;
    }
    return null;
  });
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>(() => {
    const savedItems = initialSavedRef.current?.canvasItems;
    const savedIds = initialSavedRef.current?.selectedItemIds;
    if (Array.isArray(savedItems) && savedItems.length > 0) {
      const valid = Array.isArray(savedIds)
        ? savedIds.filter((id) => savedItems.some((i) => i.id === id))
        : [];
      return valid.length > 0 ? valid : [savedItems[0].id];
    }
    return [];
  });
  const [expandedCategoryKeys, setExpandedCategoryKeys] = useState<Record<string, boolean>>(() => ({
    [selectedCategoryKey]: true,
  }));
  const [transformMenuOpen, setTransformMenuOpen] = useState<boolean>(false);
  const transformMenuRef = useRef<HTMLDivElement | null>(null);
  const [viewHelpersMenuOpen, setViewHelpersMenuOpen] = useState<boolean>(false);
  const viewHelpersMenuRef = useRef<HTMLDivElement | null>(null);
  const [quickAlignOpen, setQuickAlignOpen] = useState<boolean>(false);
  const quickAlignMenuRef = useRef<HTMLDivElement | null>(null);
  const [dxfConfigOpen, setDxfConfigOpen] = useState<boolean>(false);
  const dxfConfigMenuRef = useRef<HTMLDivElement | null>(null);
  const [nestingSettingsMenuOpen, setNestingSettingsMenuOpen] = useState<boolean>(false);
  const nestingSettingsMenuRef = useRef<HTMLDivElement | null>(null);
  const liveParamDebounceRef = useRef<number | null>(null);
  const unifiedFileImportInputRef = useRef<HTMLInputElement | null>(null);
  const fileImportGuardRef = useRef(createImportIdempotencyGuard(800));
  const insertItemGuardRef = useRef(createImportIdempotencyGuard(800));
  const [dxfAppendLaserParams, setDxfAppendLaserParams] = useState<boolean>(false);
  const [dxfIncludeSheetGuide, setDxfIncludeSheetGuide] = useState<boolean>(false);
  const [dxfExportSelectedOnly, setDxfExportSelectedOnly] = useState<boolean>(false);
  const [dxfOptimizePaths, setDxfOptimizePaths] = useState<boolean>(true);
  const [dxfFitArcsR12, setDxfFitArcsR12] = useState<boolean>(true);
  const [dxfApplyKerfOffset, setDxfApplyKerfOffset] = useState<boolean>(false);
  const [lastDxfOptStats, setLastDxfOptStats] = useState<LaserPathOptimizationStats | null>(null);
  const [multiSheetPlan, setMultiSheetPlan] = useState<MultiSheetNestingPlan<CanvasItem> | null>(null);
  const [activeSheetIndex, setActiveSheetIndex] = useState<number>(() =>
    Number.isFinite(Number(initialSavedRef.current?.activeSheetIndex))
      ? Math.max(0, Math.floor(Number(initialSavedRef.current?.activeSheetIndex)))
      : 0
  );
  const [smartSnapEnabled, setSmartSnapEnabled] = useState<boolean>(true);
  const [snapToGridEnabled, setSnapToGridEnabled] = useState<boolean>(true);
  const [snapGridStepMm, setSnapGridStepMm] = useState<number>(10);
  const [snapToSheetEdgesEnabled, setSnapToSheetEdgesEnabled] = useState<boolean>(true);
  const [snapToItemCentersEnabled, setSnapToItemCentersEnabled] = useState<boolean>(true);
  const [snapToPocketsEnabled, setSnapToPocketsEnabled] = useState<boolean>(true);
  const [aspectRatioLocked, setAspectRatioLocked] = useState<boolean>(true);
  const [activeScaleAxis, setActiveScaleAxis] = useState<'x' | 'y'>('x');
  const [parametricResizeMode, setParametricResizeMode] = useState<boolean>(false);
  const [duplicateOffsetMm, setDuplicateOffsetMm] = useState<number>(10);
  const [isAltSnapOverridden, setIsAltSnapOverridden] = useState<boolean>(false);
  const [isDraggingCanvasItem, setIsDraggingCanvasItem] = useState<boolean>(false);
  const [isRotatingCanvasItem, setIsRotatingCanvasItem] = useState<boolean>(false);
  const [isResizingCanvasItem, setIsResizingCanvasItem] = useState<boolean>(false);
  const [activeSnapGuides, setActiveSnapGuides] = useState<SmartSnapGuide[]>([]);
  const [activePocketGuides, setActivePocketGuides] = useState<
    { id: string; x: number; y: number; w: number; h: number; active: boolean }[]
  >([]);
  const [liveDragClearance, setLiveDragClearance] = useState<{
    distMm: number;
    x: number;
    y: number;
    isSafe: boolean;
    isOverlap: boolean;
  } | null>(null);
  const [preflightOpen, setPreflightOpen] = useState<boolean>(false);
  const [preflightMinWallMm, setPreflightMinWallMm] = useState<number>(1.8);
  const [preflightRecheckTick, setPreflightRecheckTick] = useState<number>(0);
  const [focusedPreflightIssueId, setFocusedPreflightIssueId] = useState<string | null>(null);
  const [showPreflightMarkers, setShowPreflightMarkers] = useState<boolean>(true);
  const [pendingPreflightExport, setPendingPreflightExport] = useState<'svg' | 'dxf' | null>(null);
  const [quoteModalOpen, setQuoteModalOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);
  const [showRulers, setShowRulers] = useState<boolean>(true);
  const [showAxes, setShowAxes] = useState<boolean>(true);
  const [gridStyle, setGridStyle] = useState<'lines' | 'dots' | 'crosshairs' | 'none'>('lines');
  const [toolSearchQuery, setToolSearchQuery] = useState<string>('');
  const [userGuides, setUserGuides] = useState<CanvasGuideLine[]>(() =>
    ensureCenterLineGuides([])
  );
  const cursorTickXRef = useRef<SVGLineElement | null>(null);
  const cursorTickYRef = useRef<SVGLineElement | null>(null);
  const cursorChipRef = useRef<HTMLDivElement | null>(null);
  const cursorChipXRef = useRef<HTMLSpanElement | null>(null);
  const cursorChipYRef = useRef<HTMLSpanElement | null>(null);
  const statusCursorXRef = useRef<HTMLSpanElement | null>(null);
  const statusCursorYRef = useRef<HTMLSpanElement | null>(null);
  const cursorRafRef = useRef<number | null>(null);
  const pendingCursorClientRef = useRef<{ x: number; y: number } | null>(null);
  const panRafRef = useRef<number | null>(null);
  const pendingPanRef = useRef<{ x: number; y: number } | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const pendingWheelRef = useRef<{
    deltaX: number;
    deltaY: number;
    shiftKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    clientX: number;
    clientY: number;
  } | null>(null);
  const lastGeometryCognitionReportRef = useRef<WorkspaceGeometricCognitionReport | null>(null);
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 960,
    height: 640,
  });
  const draggingGuideRef = useRef<{ id: string; axis: 'x' | 'y' } | null>(null);
  const [zoom, setZoom] = useState<number>(() => {
    const z = Number(initialSavedRef.current?.zoom);
    return Number.isFinite(z) && z >= 0.2 && z <= 8 ? z : 1.0;
  });
  const [pan, setPan] = useState<{ x: number; y: number }>(() => {
    const p = initialSavedRef.current?.pan;
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      return { x: p.x, y: p.y };
    }
    return { x: 0, y: 0 };
  });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [isFastViewportMoving, setIsFastViewportMoving] = useState<boolean>(false);
  const viewportIdleTimerRef = useRef<number | null>(null);
  const markViewportFastMoving = () => {
    setIsFastViewportMoving((prev) => (prev ? prev : true));
    if (viewportIdleTimerRef.current !== null) {
      window.clearTimeout(viewportIdleTimerRef.current);
    }
    viewportIdleTimerRef.current = window.setTimeout(() => {
      viewportIdleTimerRef.current = null;
      setIsFastViewportMoving(false);
    }, 140);
  };
  useEffect(() => {
    return () => {
      if (viewportIdleTimerRef.current !== null) {
        window.clearTimeout(viewportIdleTimerRef.current);
        viewportIdleTimerRef.current = null;
      }
    };
  }, []);
  const [workspaceStrokePx, setWorkspaceStrokePx] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('axislab_workspace_stroke_px');
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 3) return parsed;
      }
    } catch {
      // Ignore storage access errors
    }
    return 0;
  });
  const [strokeMenuOpen, setStrokeMenuOpen] = useState<boolean>(false);
  const [toolpathModeEnabled, setToolpathModeEnabled] = useState<boolean>(false);
  const [toolpathLayerFilter, setToolpathLayerFilter] = useState<ToolpathLayerFilter>('ALL');
  const [showToolpathTravelG00, setShowToolpathTravelG00] = useState<boolean>(true);
  const [showToolpathSequenceNumbers, setShowToolpathSequenceNumbers] = useState<boolean>(true);
  const [isToolpathSimPlaying, setIsToolpathSimPlaying] = useState<boolean>(true);
  const [toolpathSimProgress, setToolpathSimProgress] = useState<number>(0);
  const [toolpathSimSpeed, setToolpathSimSpeed] = useState<number>(1);
  const [toolpathSimTick, setToolpathSimTick] = useState<number>(0);

  useEffect(() => {
    if (!toolpathModeEnabled || !isToolpathSimPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();

    const stepFrame = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      setToolpathSimTick((t) => (t + 1) % 100000);
      setToolpathSimProgress((prev) => {
        const cycleDurationSec = 11 / Math.max(0.25, toolpathSimSpeed);
        const next = prev + dtSec / cycleDurationSec;
        return next >= 1 ? 0 : next;
      });
      rafId = requestAnimationFrame(stepFrame);
    };

    rafId = requestAnimationFrame(stepFrame);
    return () => cancelAnimationFrame(rafId);
  }, [toolpathModeEnabled, isToolpathSimPlaying, toolpathSimSpeed]);
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const itemDomRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragRafRef = useRef<number | null>(null);
  const pendingPointerRef = useRef<{ clientX: number; clientY: number; shiftKey: boolean; altKey: boolean } | null>(null);
  const lastSnapSigRef = useRef<string>('');
  const lastPocketSigRef = useRef<string>('');
  const lastClearanceSigRef = useRef<string>('');
  const draggingItemRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origPositions: Record<string, { x: number; y: number }>;
    movingMeta: Array<{ id: string; rotation: number; sx: number; sy: number }>;
    finalPositions: Record<string, { x: number; y: number }>;
    origBounds: { left: number; right: number; top: number; bottom: number; centerX: number; centerY: number } | null;
    stationaryBoxes: Array<{ name: string; x: number; y: number; left: number; right: number; top: number; bottom: number }>;
    clusterBounds: { minX: number; maxX: number; minY: number; maxY: number } | null;
    snapshot: CanvasItem[];
  } | null>(null);
  const rotatingItemRef = useRef<{
    id: string;
    pivotX: number;
    pivotY: number;
    startMouseAngleDeg: number;
    origItems: Record<string, { x: number; y: number; rotation: number }>;
    movingMeta: Array<{ id: string; sx: number; sy: number }>;
    finalStates: Record<string, { x: number; y: number; rotation: number }>;
    snapshot: CanvasItem[];
  } | null>(null);
  const resizingItemRef = useRef<{
    id: string;
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origScaleX: number;
    origScaleY: number;
    origWidthMm: number;
    origHeightMm: number;
    rotationDeg: number;
    snapshot: CanvasItem[];
  } | null>(null);
  const [imageProcessingLabOpen, setImageProcessingLabOpen] = useState(false);

  const cloneItems = (items: CanvasItem[]): CanvasItem[] =>
    items.map((item) => ({
      ...item,
      paramValues: item.paramValues ? { ...item.paramValues } : undefined,
    }));

  const resolveToolForKey = (
    toolKey: string,
    preferredCategoryKey?: string
  ): { categoryKey: string; toolKey: string; tool: ToolDefinition } => {
    if (preferredCategoryKey && CategoriesConfig[preferredCategoryKey]?.tools[toolKey]) {
      return {
        categoryKey: preferredCategoryKey,
        toolKey,
        tool: CategoriesConfig[preferredCategoryKey].tools[toolKey],
      };
    }
    for (const [catKey, cat] of Object.entries(CategoriesConfig)) {
      if (cat.tools[toolKey]) {
        return { categoryKey: catKey, toolKey, tool: cat.tools[toolKey] };
      }
    }
    const fallbackCat = categoryKeys[0];
    const fallbackToolKey = Object.keys(CategoriesConfig[fallbackCat].tools)[0];
    return {
      categoryKey: fallbackCat,
      toolKey: fallbackToolKey,
      tool: CategoriesConfig[fallbackCat].tools[fallbackToolKey],
    };
  };

  const buildDefaultParamsForTool = (toolDef: ToolDefinition): Record<string, any> => {
    const defaults: Record<string, any> = {};
    toolDef.params.forEach((p) => {
      defaults[p.id] = p.val ?? (p.type === 'range' ? p.min ?? 50 : '');
    });
    if (activePreset) {
      if ('thickness' in defaults) defaults.thickness = activePreset.thickness;
      if ('kerf' in defaults) defaults.kerf = activePreset.kerf;
      defaults.laserPower = activePreset.power;
      defaults.laserSpeed = activePreset.speed;
      defaults.materialName = activePreset.name;
    }
    return defaults;
  };

  // Close toolbar dropdown menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (transformMenuRef.current && !transformMenuRef.current.contains(e.target as Node)) {
        setTransformMenuOpen(false);
      }
      if (viewHelpersMenuRef.current && !viewHelpersMenuRef.current.contains(e.target as Node)) {
        setViewHelpersMenuOpen(false);
      }
      if (quickAlignMenuRef.current && !quickAlignMenuRef.current.contains(e.target as Node)) {
        setQuickAlignOpen(false);
      }
      if (dxfConfigMenuRef.current && !dxfConfigMenuRef.current.contains(e.target as Node)) {
        setDxfConfigOpen(false);
      }
      if (
        nestingSettingsMenuRef.current &&
        !nestingSettingsMenuRef.current.contains(e.target as Node)
      ) {
        setNestingSettingsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Track Alt-key state globally to show instant visual feedback when Magnetic Smart Snapping is overridden
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || e.altKey) {
        setIsAltSnapOverridden(true);
        setActiveSnapGuides([]);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || !e.altKey) {
        setIsAltSnapOverridden(false);
      }
    };
    const handleWindowBlur = () => {
      setIsAltSnapOverridden(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, []);

  const canvasItemsRef = useRef<CanvasItem[]>(canvasItems);
  canvasItemsRef.current = canvasItems;
  const selectedItemIdRef = useRef<string | null>(selectedItemId);
  selectedItemIdRef.current = selectedItemId;
  const fontLoadReqIdRef = useRef<number>(0);
  const historyPastRef = useRef<CanvasItem[][]>(historyPast);
  historyPastRef.current = historyPast;
  const historyFutureRef = useRef<CanvasItem[][]>(historyFuture);
  historyFutureRef.current = historyFuture;

  const extractFontSampleText = (vals: Record<string, any>): string => {
    const parts = [vals.text, vals.line1, vals.line2, vals.nameText, vals.subText, vals.numberText, vals.title, vals.subtitle, vals.yearText, vals.label]
      .filter((v) => typeof v === 'string' && v.trim().length > 0)
      .map((v) => String(v).trim());
    return parts.length > 0 ? parts.join(' ') : 'مبروك التخرج Axis Lab 2026';
  };

  const commitCanvasItems = (updater: CanvasItem[] | ((prev: CanvasItem[]) => CanvasItem[])) => {
    const prev = canvasItemsRef.current;
    const rawNext = typeof updater === 'function' ? updater(prev) : updater;
    const next = ensureUniqueCanvasItemIds(rawNext);
    if (prev.length > 0 || next.length > 0) {
      const nextPast = [...historyPastRef.current.slice(-(MAX_HISTORY_STEPS - 1)), cloneItems(prev)];
      historyPastRef.current = nextPast;
      historyFutureRef.current = [];
      setHistoryPast(nextPast);
      setHistoryFuture([]);
    }
    canvasItemsRef.current = next;
    setCanvasItems(next);
    if (typeof window !== 'undefined') {
      window.__axislabHasUnsavedChanges = true;
    }
  };

  const handleUndo = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    const past = historyPastRef.current;
    if (past.length === 0) return;
    const previousState = ensureUniqueCanvasItemIds(cloneItems(past[past.length - 1]));
    const currentSnapshot = cloneItems(canvasItemsRef.current);
    const nextPast = past.slice(0, -1);
    const nextFuture = [currentSnapshot, ...historyFutureRef.current].slice(0, MAX_HISTORY_STEPS);

    historyPastRef.current = nextPast;
    historyFutureRef.current = nextFuture;
    canvasItemsRef.current = previousState;

    setHistoryPast(nextPast);
    setHistoryFuture(nextFuture);
    setCanvasItems(previousState);

    const nextActiveId = previousState.some((i) => i.id === selectedItemIdRef.current)
      ? selectedItemIdRef.current
      : previousState[0]?.id || null;
    selectedItemIdRef.current = nextActiveId;
    setSelectedItemId(nextActiveId);
    setSelectedItemIds((currIds) => {
      const valid = currIds.filter((id) => previousState.some((i) => i.id === id));
      return valid.length > 0 ? valid : nextActiveId ? [nextActiveId] : [];
    });
  };

  const handleRedo = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    const future = historyFutureRef.current;
    if (future.length === 0) return;
    const nextState = ensureUniqueCanvasItemIds(cloneItems(future[0]));
    const currentSnapshot = cloneItems(canvasItemsRef.current);
    const nextFuture = future.slice(1);
    const nextPast = [...historyPastRef.current.slice(-(MAX_HISTORY_STEPS - 1)), currentSnapshot];

    historyPastRef.current = nextPast;
    historyFutureRef.current = nextFuture;
    canvasItemsRef.current = nextState;

    setHistoryPast(nextPast);
    setHistoryFuture(nextFuture);
    setCanvasItems(nextState);

    const nextActiveId = nextState.some((i) => i.id === selectedItemIdRef.current)
      ? selectedItemIdRef.current
      : nextState[0]?.id || null;
    selectedItemIdRef.current = nextActiveId;
    setSelectedItemId(nextActiveId);
    setSelectedItemIds((currIds) => {
      const valid = currIds.filter((id) => nextState.some((i) => i.id === id));
      return valid.length > 0 ? valid : nextActiveId ? [nextActiveId] : [];
    });
  };

  const handleRefreshWorkspaceView = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(null, '', window.location.pathname || '/');
    }
    const refreshedItems = sanitizeAndDeduplicateCanvasItems(
      canvasItemsRef.current.map((item) => hydrateSavedCanvasItem(item)),
      selectedItemId
    );
    canvasItemsRef.current = refreshedItems;
    setCanvasItems(refreshedItems);
    saveWorkspaceStateCompact({
      selectedCategoryKey,
      selectedToolKey,
      paramValues,
      canvasItems: refreshedItems,
      selectedItemId,
      selectedItemIds,
      zoom,
      pan,
    });
  };

  const handleResetWorkspacePage = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (liveParamDebounceRef.current !== null) {
      window.clearTimeout(liveParamDebounceRef.current);
      liveParamDebounceRef.current = null;
    }
    if (engineRafRef.current !== null) {
      window.cancelAnimationFrame(engineRafRef.current);
      engineRafRef.current = null;
    }
    void clearWorkspaceSnapshot();
    cachedInitialWorkspaceState = null;
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(null, '', window.location.pathname || '/');
    }
    const defaultCat = categoryKeys[0];
    const defaultToolKey = Object.keys(CategoriesConfig[defaultCat].tools)[0];
    const defaultTool = CategoriesConfig[defaultCat].tools[defaultToolKey];
    const defaults = buildDefaultParamsForTool(defaultTool);

    setSelectedCategoryKey(defaultCat);
    setSelectedToolKey(defaultToolKey);
    setParamValues(defaults);
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
    setNestingMetrics(null);
    setMultiSheetPlan(null);
    setActiveSheetIndex(0);
    setManualNestBaseline(null);
    commitCanvasItems([]);
    setSelectedItemId(null);
    setSelectedItemIds([]);
    showWorkspaceToast('تم مسح اللوح وبدء مشروع جديد فارغ.', 'info');
  };

  // Clear any pending nesting progress timers on unmount
  useEffect(() => {
    return () => {
      nestingTimerRefs.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const [autoSaveToast, setAutoSaveToast] = useState<{
    message: string;
    timeStr: string;
    variant?: 'info' | 'error';
  } | null>(null);
  const autoSaveToastTimerRef = useRef<number | null>(null);

  const showWorkspaceToast = (message: string, variant: 'info' | 'error' = 'info') => {
    const timeStr = new Date().toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setAutoSaveToast({ message, timeStr, variant });
    if (autoSaveToastTimerRef.current !== null) {
      window.clearTimeout(autoSaveToastTimerRef.current);
    }
    autoSaveToastTimerRef.current = window.setTimeout(() => {
      setAutoSaveToast(null);
      autoSaveToastTimerRef.current = null;
    }, variant === 'error' ? 4200 : 3800);
  };

  // One-Click True-Dimension Auto-Nesting (1200×800 mm Sheet, 2 mm Margin, Scale = 1) with Visual Progress Bar
  const validatePositiveNumericParams = (vals: Record<string, any>): boolean => {
    const targetItem = canvasItems.find((i) => i.id === selectedItemId);
    const resolved = targetItem
      ? resolveToolForKey(targetItem.toolKey, targetItem.categoryKey)
      : resolveToolForKey(selectedToolKey, selectedCategoryKey);
    const paramsList = resolved?.tool?.params || currentTool.params || [];

    for (const p of paramsList) {
      if (p.type === 'number' || p.type === 'range') {
        const raw = vals[p.id];
        const num = Number(raw);
        const requiresPositive = (p.min ?? 1) > 0;
        if (
          raw === '' ||
          raw === null ||
          raw === undefined ||
          Number.isNaN(num) ||
          (requiresPositive && num <= 0)
        ) {
          showWorkspaceToast(
            'يرجى التأكد من تعبئة جميع الحقول بقيم صحيحة أكبر من الصفر قبل التنفيذ.',
            'error'
          );
          return false;
        }
      }
    }
    return true;
  };

  const handleStopAutoNesting = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (nestingAbortControllerRef.current) {
      nestingAbortControllerRef.current.abort();
      nestingAbortControllerRef.current = null;
    }
    nestingTimerRefs.current.forEach((id) => window.clearTimeout(id));
    nestingTimerRefs.current = [];
    setIsNestingInProgress(false);
    setNestingProgress(0);
    setNestingStageLabel('');
    setActiveCpuWorkers(0);
  };

  useEffect(() => {
    return () => {
      if (nestingAbortControllerRef.current) {
        nestingAbortControllerRef.current.abort();
        nestingAbortControllerRef.current = null;
      }
      nestingTimerRefs.current.forEach((id) => window.clearTimeout(id));
      nestingTimerRefs.current = [];
    };
  }, []);

  const handleRunAutoNesting = (
    e?: React.MouseEvent,
    overrideStrategy?: NestingStrategyId
  ) => {
    if (e) e.preventDefault();
    if (isNestingInProgress) {
      handleStopAutoNesting();
      return;
    }
    if (!validatePositiveNumericParams(paramValues)) return;
    if (canvasItems.length === 0) return;

    if (nestingAbortControllerRef.current) {
      nestingAbortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    nestingAbortControllerRef.current = abortController;
    const { signal } = abortController;

    const activeStrategy = overrideStrategy || selectedNestingStrategy;
    nestingTimerRefs.current.forEach((id) => window.clearTimeout(id));
    nestingTimerRefs.current = [];

    const snapshotItems = sanitizeAndDeduplicateCanvasItems(
      cloneItems(canvasItems),
      selectedItemId
    );

    if (Boolean(nestingConfig.fastPackHeuristic)) {
      const fastResult = performFastNesting(snapshotItems, {
        ...nestingConfig,
        fastPackHeuristic: true,
        fastNesting: true,
      });
      if (nestingAbortControllerRef.current === abortController) {
        nestingAbortControllerRef.current = null;
      }
      commitCanvasItems(fastResult.items);
      setNestingMetrics(fastResult.metrics);
      setManualNestBaseline(
        captureManualNestBaseline(fastResult.items, fastResult.metrics, nestingConfig, compactFirstWeight)
      );
      setLiveConvergenceLog([]);
      setShowSheetOverlay(true);
      setPan({ x: 0, y: 0 });
      showWorkspaceToast(
        `الرص السريع (Fast-Pack): تم ترتيب ${fastResult.metrics.placedCount} قطعة خلال ${fastResult.metrics.computationTimeMs ?? 0.5} مللي ثانية (كفاءة ${fastResult.metrics.compactEfficiencyPercent}%)`,
        'info'
      );
      return;
    }

    setIsNestingInProgress(true);
    setNestingProgress(10);
    setLiveConvergenceLog([]);
    setNestingStageLabel(
      `التجهيز الهندسي المطلق واستخراج المضلعات الدقيقة لـ ${snapshotItems.length} عنصر (Scale = 1)...`
    );

    AxisLab_EvolutionaryNesting.performEvolutionaryNestingAsync(
      snapshotItems,
      {
        ...nestingConfig,
        strategy: activeStrategy,
        compactFirstWeightModifier: compactFirstWeight,
      },
      (prog) => {
        if (signal.aborted) return;
        setNestingProgress(prog.percent);
        setNestingStageLabel(prog.statusLabel);
        if (typeof prog.activeWorkers === 'number') {
          setActiveCpuWorkers(prog.activeWorkers);
        }
        if (prog.generationConvergenceLog) {
          setLiveConvergenceLog(prog.generationConvergenceLog);
        }
      },
      undefined,
      signal
    )
      .then((result) => {
        if (signal.aborted) return;
        if (nestingAbortControllerRef.current === abortController) {
          nestingAbortControllerRef.current = null;
        }

        const finalItems = result.items;
        const finalMetrics = result.metrics;

        if (finalMetrics.strategyUsed) {
          setSelectedNestingStrategy(finalMetrics.strategyUsed as NestingStrategyId);
        }

        commitCanvasItems(finalItems);
        setNestingMetrics(finalMetrics);
        setManualNestBaseline(
          captureManualNestBaseline(finalItems, finalMetrics, nestingConfig, compactFirstWeight)
        );
        if (finalMetrics.generationConvergenceLog) {
          setLiveConvergenceLog(finalMetrics.generationConvergenceLog);
        }
        setShowSheetOverlay(true);
        setPan({ x: 0, y: 0 });
        setNestingProgress(100);
        setNestingStageLabel(
          `اكتمل التعشيش التطوري (${finalMetrics.winningStrategyLabel || 'Genetic NFP'}) بكفاءة تكتل ${finalMetrics.compactEfficiencyPercent}%!`
        );
        const doneTimer = window.setTimeout(() => {
          setIsNestingInProgress(false);
          setNestingProgress(0);
          setNestingStageLabel('');
          setActiveCpuWorkers(0);
        }, 220);
        nestingTimerRefs.current = [doneTimer];
      })
      .catch((err: any) => {
        if (nestingAbortControllerRef.current === abortController) {
          nestingAbortControllerRef.current = null;
        }
        if (signal.aborted || err?.name === 'AbortError') {
          setIsNestingInProgress(false);
          setNestingProgress(0);
          setNestingStageLabel('');
          setActiveCpuWorkers(0);
          return;
        }
        const fallback = performAutoNesting(
          snapshotItems,
          false,
          activeStrategy,
          false,
          nestingConfig.partSpacing
        );
        commitCanvasItems(fallback.items);
        setNestingMetrics(fallback.metrics);
        setManualNestBaseline(
          captureManualNestBaseline(fallback.items, fallback.metrics, nestingConfig, compactFirstWeight)
        );
        setShowSheetOverlay(true);
        setPan({ x: 0, y: 0 });
        setIsNestingInProgress(false);
        setNestingProgress(0);
        setNestingStageLabel('');
        setActiveCpuWorkers(0);
      });
  };

  // One-Click 1D Strip-Packing (Quick Pack) for Long-Material Feeding in a Single Horizontal Row
  const handleRunQuickPack = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (!validatePositiveNumericParams(paramValues)) return;
    if (canvasItems.length === 0 || isNestingInProgress) return;
    const snapshotItems = sanitizeAndDeduplicateCanvasItems(
      cloneItems(canvasItems),
      selectedItemId
    );
    const result = performQuickPack(snapshotItems, nestingConfig);
    commitCanvasItems(result.items);
    setNestingMetrics(result.metrics);
    setManualNestBaseline(
      captureManualNestBaseline(result.items, result.metrics, nestingConfig, compactFirstWeight)
    );
    setShowSheetOverlay(true);
    setPan({ x: 0, y: 0 });
  };

  const manualLessonsSummary = useMemo(() => {
    void manualMemoryVersion;
    return HeuristicMemoryManager.getManualLessonsSummary();
  }, [manualMemoryVersion]);

  const manualNestComparison = useMemo(() => {
    if (!manualNestBaseline || canvasItems.length === 0 || isNestingInProgress) return null;
    return analyzeManualNestingDelta(manualNestBaseline, canvasItems, nestingConfig);
  }, [manualNestBaseline, canvasItems, nestingConfig, isNestingInProgress]);

  const handleLearnFromManualEdit = (allowWithOverlap = false) => {
    if (!manualNestBaseline || !manualNestComparison || !manualNestComparison.hasChanges) return;
    if (manualNestComparison.hasOverlap && !allowWithOverlap) {
      showWorkspaceToast('يرجى حل التداخلات أو إرجاع القطع داخل حدود اللوح قبل حفظ التعديل.', 'error');
      return;
    }
    const { record } = HeuristicMemoryManager.learnFromManualAdjustment(
      manualNestComparison,
      manualNestBaseline,
      canvasItems,
      activePreset?.name
    );
    const nextCompactW =
      manualNestComparison.verdict === 'IMPROVED'
        ? manualNestComparison.suggestedCompactWeight
        : compactFirstWeight;
    if (manualNestComparison.verdict === 'IMPROVED' && nextCompactW !== compactFirstWeight) {
      setCompactFirstWeight(nextCompactW);
    }
    const updatedMetrics: NestingMetrics = {
      ...(nestingMetrics || {
        totalItems: canvasItems.length,
        placedCount: canvasItems.length,
        unplacedCount: 0,
        sheetAreaMm2: nestingConfig.sheetWidth * nestingConfig.sheetHeight,
        partsAreaMm2: manualNestBaseline.partsAreaMm2,
        scrapPercent: Number(Math.max(0, 100 - manualNestComparison.manualUtilizationPercent).toFixed(1)),
      }),
      boundingBoxWidthMm: manualNestComparison.manualBBoxWidthMm,
      boundingBoxHeightMm: manualNestComparison.manualBBoxHeightMm,
      compactEfficiencyPercent: manualNestComparison.manualCompactEfficiencyPercent,
      utilizationPercent: manualNestComparison.manualUtilizationPercent,
      scrapPercent: Number(Math.max(0, 100 - manualNestComparison.manualUtilizationPercent).toFixed(1)),
      reusableOffcutAreaMm2: manualNestComparison.manualOffcutCm2 * 100,
      compactFirstWeightModifier: nextCompactW,
      winningStrategyLabel: 'تعديل يدوي متعلَّم (User-Taught)',
    };
    setNestingMetrics(updatedMetrics);
    setManualNestBaseline(
      captureManualNestBaseline(canvasItems, updatedMetrics, nestingConfig, nextCompactW)
    );
    setManualMemoryVersion((v) => v + 1);
    showWorkspaceToast(
      `تم استيعاب تعديلك وحفظه في ذاكرة التعشيش (${record.rotatedPartsCount} تدوير · ${record.movedPartsCount} إزاحة${record.bboxImprovementPercent > 0 ? ` · توفير +${record.bboxImprovementPercent}%` : ''})`,
      'info'
    );
  };

  const handleRevertToAutoNest = () => {
    if (!manualNestBaseline) return;
    const byId = new Map(manualNestBaseline.parts.map((p) => [p.id, p]));
    commitCanvasItems((prev) =>
      prev.map((it) => {
        const bp = byId.get(it.id);
        if (!bp) return it;
        return {
          ...it,
          x: bp.x,
          y: bp.y,
          rotation: bp.rotation,
        };
      })
    );
    setNestingMetrics((prev) =>
      prev
        ? {
            ...prev,
            boundingBoxWidthMm: manualNestBaseline.bboxWidthMm,
            boundingBoxHeightMm: manualNestBaseline.bboxHeightMm,
            compactEfficiencyPercent: manualNestBaseline.compactEfficiencyPercent,
            utilizationPercent: manualNestBaseline.utilizationPercent,
            scrapPercent: manualNestBaseline.scrapPercent,
            reusableOffcutAreaMm2: manualNestBaseline.reusableOffcutAreaMm2,
          }
        : prev
    );
    showWorkspaceToast('تم التراجع إلى آخر توزيع تلقائي.', 'info');
  };

  const handleClearManualLessons = () => {
    HeuristicMemoryManager.clearManualLessons();
    setCompactFirstWeight(2.4);
    setManualMemoryVersion((v) => v + 1);
    showWorkspaceToast('تم مسح دروس التعديلات اليدوية وإعادة معامل التكتل الافتراضي.', 'info');
  };

  const handleCommitBatchToCanvas = (
    generatedItems: CanvasItem[],
    replaceSelected: boolean,
    autoNestAfter: boolean,
    fastNesting = false,
    prioritizeCompactness = false
  ) => {
    const normalizedGenerated = generatedItems.map((it) => ({
      ...it,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
    }));
    const placementAcc: CanvasItem[] = replaceSelected ? [] : [...canvasItems];
    const placedGenerated: CanvasItem[] = autoNestAfter
      ? normalizedGenerated
      : normalizedGenerated.map((it) => {
          const pos = findNonOverlappingSpawnPosition(
            placementAcc,
            it,
            nestingConfig.sheetWidth,
            nestingConfig.sheetHeight,
            nestingConfig.sheetMargin ?? 10,
            nestingConfig.partSpacing ?? 10
          );
          const placed = { ...it, x: pos.x, y: pos.y };
          placementAcc.push(placed);
          return placed;
        });
    const nextList = autoNestAfter
      ? replaceSelected
        ? normalizedGenerated
        : [...canvasItems, ...normalizedGenerated]
      : placementAcc;
    if (autoNestAfter && nextList.length > 0) {
      const nested =
        Boolean(nestingConfig.fastPackHeuristic) || (fastNesting && !prioritizeCompactness)
          ? performFastNesting(nextList, {
              ...nestingConfig,
              fastPackHeuristic: true,
              fastNesting: true,
            })
          : performAutoNesting(
              nextList,
              fastNesting,
              selectedNestingStrategy,
              prioritizeCompactness,
              nestingConfig.partSpacing
            );
      commitCanvasItems(nested.items);
      setNestingMetrics(nested.metrics);
      setManualNestBaseline(
        captureManualNestBaseline(nested.items, nested.metrics, nestingConfig, compactFirstWeight)
      );
      setShowSheetOverlay(true);
    } else {
      commitCanvasItems(nextList);
    }
    if (placedGenerated.length > 0) {
      setSelectedItemId(placedGenerated[0].id);
      setSelectedItemIds(placedGenerated.map((i) => i.id));
    }
    setPan({ x: 0, y: 0 });
  };

  // Navigation Tabs: 'workspace' | 'electron-code' (local-only desktop mode)
  const [activeTab, setActiveTab] = useState<'workspace' | 'electron-code'>('workspace');
  const [selectedCodeFile, setSelectedCodeFile] = useState<'index.html' | 'styles.css' | 'renderer.js'>('index.html');
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [codeBundle, setCodeBundle] = useState<{
    indexHtml: string;
    stylesCss: string;
    rendererJs: string;
  } | null>(null);

  // Track Canvas Viewport dimensions for pixel-accurate Top & Left Rulers
  useEffect(() => {
    const el = canvasViewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [activeTab, sidebarMode]);

  // Lazy-load standalone desktop source bundle only when the code tab is opened
  useEffect(() => {
    if (activeTab !== 'electron-code' || codeBundle) return;
    let cancelled = false;
    import('./engines/ElectronSourceBundle')
      .then((mod) => {
        if (!cancelled) {
          setCodeBundle({
            indexHtml: mod.STANDALONE_INDEX_HTML,
            stylesCss: mod.STANDALONE_STYLES_CSS,
            rendererJs: mod.STANDALONE_RENDERER_JS,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeTab, codeBundle]);

  const activeSheetsCountForPersist = Math.max(
    1,
    nestingMetrics?.sheetsUsedCount ||
      multiSheetPlan?.sheets?.length ||
      Math.max(1, activeSheetIndex + 1)
  );
  const latestWorkspaceStateRef = useRef<SavedWorkspaceState>({
    selectedCategoryKey,
    selectedToolKey,
    paramValues,
    canvasItems,
    selectedItemId,
    selectedItemIds,
    zoom,
    pan,
    sheetsCount: activeSheetsCountForPersist,
    activeSheetIndex,
    showSheetOverlay,
    nestingMetrics,
  });
  latestWorkspaceStateRef.current = {
    selectedCategoryKey,
    selectedToolKey,
    paramValues,
    canvasItems,
    selectedItemId,
    selectedItemIds,
    zoom,
    pan,
    sheetsCount: activeSheetsCountForPersist,
    activeSheetIndex,
    showSheetOverlay,
    nestingMetrics,
  };

  const triggerWorkspaceAutoSave = (manual = false) => {
    try {
      saveWorkspaceStateCompact(latestWorkspaceStateRef.current);
      clearCrashRecoverySnapshot();
      setRecoverySnapshot(null);
      if (typeof window !== 'undefined') {
        window.__axislabHasUnsavedChanges = false;
      }
      const timeStr = new Date().toLocaleTimeString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setAutoSaveToast({
        message: manual
          ? 'تم حفظ مساحة العمل محلياً بنجاح'
          : 'تم الحفظ التلقائي المحلي لمساحة العمل',
        timeStr,
      });
      if (autoSaveToastTimerRef.current !== null) {
        window.clearTimeout(autoSaveToastTimerRef.current);
      }
      autoSaveToastTimerRef.current = window.setTimeout(() => {
        setAutoSaveToast(null);
        autoSaveToastTimerRef.current = null;
      }, 3800);
    } catch {
      // Ignore storage errors
    }
  };

  // Periodic Auto-Save every 5 minutes (300,000 ms) with toast notification
  useEffect(() => {
    const AUTO_SAVE_INTERVAL_MS = 5 * 60 * 1000;
    const intervalId = window.setInterval(() => {
      triggerWorkspaceAutoSave(false);
    }, AUTO_SAVE_INTERVAL_MS);
    return () => {
      window.clearInterval(intervalId);
      if (autoSaveToastTimerRef.current !== null) {
        window.clearTimeout(autoSaveToastTimerRef.current);
      }
    };
  }, []);

  // Launch-readiness: detect unclean previous session and mark active session for crash recovery
  useEffect(() => {
    const detected = detectCrashRecoverySnapshot(
      latestWorkspaceStateRef.current.canvasItems?.length ?? 0
    );
    if (detected) {
      setRecoverySnapshot(detected);
    }
    markSessionActive();
  }, []);

  // Keep a lightweight debounced crash-recovery snapshot when canvas items change
  useEffect(() => {
    if (canvasItems.length === 0) return;
    const timerId = window.setTimeout(() => {
      const state = latestWorkspaceStateRef.current;
      const compactItems = (state.canvasItems || []).map((item) => {
        const maxSvgLen = isDecomposedPartId(item.id) ? 80000 : 18000;
        return {
          ...item,
          svg: item.svg && item.svg.length < maxSvgLen ? item.svg : '',
          dxf: '',
        };
      });
      saveCrashRecoverySnapshot(
        {
          ...state,
          canvasItems: compactItems,
          updatedAt: Date.now(),
        } as unknown as Record<string, unknown>,
        compactItems.length
      );
    }, 2200);
    return () => window.clearTimeout(timerId);
  }, [canvasItems]);

  // Prevent any accidental native form submission or broken route on browser page reload
  useEffect(() => {
    if (typeof window !== 'undefined' && window.history?.replaceState && window.location.protocol !== 'file:') {
      if (window.location.hash || (window.location.pathname && window.location.pathname !== '/')) {
        window.history.replaceState(null, '', '/');
      }
    }
    const handleGlobalSubmit = (e: Event) => {
      e.preventDefault();
    };
    const handlePopState = () => {
      if (typeof window !== 'undefined' && window.history?.replaceState && window.location.protocol !== 'file:') {
        window.history.replaceState(null, '', '/');
      }
      setActiveTab('workspace');
    };
    const handleBeforeUnload = () => {
      if (!hydrationGuardRef.current.canAutoSave()) return;
      saveWorkspaceStateCompact(latestWorkspaceStateRef.current);
    };
    window.addEventListener('submit', handleGlobalSubmit, true);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('submit', handleGlobalSubmit, true);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, []);

  // Strict Boot Hydration Guard: restore full lossless IndexedDB snapshot 1:1 before enabling auto-save or auto-update
  useEffect(() => {
    let cancelled = false;
    hydrationGuardRef.current.beginHydration();
    void loadWorkspaceSnapshot()
      .then((snap) => {
        if (cancelled) return;
        if (snap && Array.isArray(snap.canvasItems)) {
          const restoredItems = snap.canvasItems.map((it) =>
            hydrateSavedCanvasItem(it as unknown as CanvasItem)
          );
          const cleanItems = sanitizeAndDeduplicateCanvasItems(
            restoredItems,
            snap.selectedItemId
          );
          // Only overwrite if IDB has a lossless snapshot or current state hasn't been touched
          if (cleanItems.length > 0 || canvasItemsRef.current.length === 0) {
            canvasItemsRef.current = cleanItems;
            setCanvasItems(cleanItems);
            const validSel =
              snap.selectedItemId && cleanItems.some((i) => i.id === snap.selectedItemId)
                ? snap.selectedItemId
                : cleanItems[0]?.id ?? null;
            setSelectedItemId(validSel);
            setSelectedItemIds(
              Array.isArray(snap.selectedItemIds) && snap.selectedItemIds.length > 0
                ? snap.selectedItemIds.filter((id) => cleanItems.some((i) => i.id === id))
                : validSel
                ? [validSel]
                : []
            );
            if (snap.selectedCategoryKey && CategoriesConfig[snap.selectedCategoryKey]) {
              setSelectedCategoryKey(snap.selectedCategoryKey);
            }
            if (snap.selectedToolKey) {
              const res = resolveToolForKey(snap.selectedToolKey, snap.selectedCategoryKey);
              setSelectedToolKey(res.toolKey);
            }
            if (snap.paramValues && typeof snap.paramValues === 'object') {
              setParamValues(snap.paramValues);
            }
            if (Number.isFinite(snap.zoom) && snap.zoom > 0) setZoom(snap.zoom);
            if (snap.pan && Number.isFinite(snap.pan.x) && Number.isFinite(snap.pan.y)) {
              setPan({ x: snap.pan.x, y: snap.pan.y });
            }
            if (snap.nestingMetrics) {
              setNestingMetrics(snap.nestingMetrics as unknown as NestingMetrics);
            }
            setShowSheetOverlay(snap.showSheetOverlay !== false);
            setActiveSheetIndex(Math.max(0, snap.activeSheetIndex || 0));
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          hydrationGuardRef.current.finishHydration();
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist complete atomic workspace state (IndexedDB + compact localStorage mirror, 300ms debounce)
  useEffect(() => {
    if (!hydrationGuardRef.current.canAutoSave()) {
      return;
    }
    if (isDraggingCanvasItem || isRotatingCanvasItem || isResizingCanvasItem || isPanning) {
      return;
    }
    const timerId = window.setTimeout(() => {
      if (!hydrationGuardRef.current.canAutoSave()) return;
      saveWorkspaceStateCompact(latestWorkspaceStateRef.current);
    }, 300);
    return () => window.clearTimeout(timerId);
  }, [
    selectedCategoryKey,
    selectedToolKey,
    paramValues,
    canvasItems,
    selectedItemId,
    selectedItemIds,
    zoom,
    pan,
    activeSheetIndex,
    showSheetOverlay,
    nestingMetrics,
    isDraggingCanvasItem,
    isRotatingCanvasItem,
    isResizingCanvasItem,
    isPanning,
  ]);

  // Immediate flush right after Auto-Nest completes (no waiting for debounce)
  useEffect(() => {
    if (!hydrationGuardRef.current.canAutoSave() || !nestingMetrics) return;
    saveWorkspaceStateCompact(latestWorkspaceStateRef.current);
  }, [nestingMetrics]);

  // Sync inspector ONLY when restoring existing items; NEVER auto-generate default shapes on an empty canvas
  useEffect(() => {
    if (canvasItems.length > 0) {
      const active = canvasItems.find((i) => i.id === selectedItemId) || canvasItems[0];
      if (active) {
        const resolved = resolveToolForKey(active.toolKey, active.categoryKey);
        setSelectedCategoryKey(resolved.categoryKey);
        setSelectedToolKey(resolved.toolKey);
        const itemParams =
          active.paramValues && Object.keys(active.paramValues).length > 0
            ? { ...active.paramValues }
            : buildDefaultParamsForTool(resolved.tool);
        setParamValues(itemParams);
      }
      return;
    }
    // Empty workspace stays clean & empty until the user explicitly adds or imports a piece
    setParamValues(buildDefaultParamsForTool(currentTool));
  }, []);

  // Automatically sync Left Properties Panel & Right Sidebar tool highlight to the selected canvas item's own tool & parameters
  useEffect(() => {
    if (!selectedItemId) return;
    const item = canvasItems.find((i) => i.id === selectedItemId);
    if (!item) return;
    const resolved = resolveToolForKey(item.toolKey, item.categoryKey);
    if (selectedCategoryKey !== resolved.categoryKey) {
      setSelectedCategoryKey(resolved.categoryKey);
    }
    if (selectedToolKey !== resolved.toolKey) {
      setSelectedToolKey(resolved.toolKey);
    }
    setExpandedCategoryKeys((prev) =>
      prev[resolved.categoryKey] ? prev : { ...prev, [resolved.categoryKey]: true }
    );
    const itemParams =
      item.paramValues && Object.keys(item.paramValues).length > 0
        ? { ...item.paramValues }
        : buildDefaultParamsForTool(resolved.tool);
    setParamValues(itemParams);
  }, [selectedItemId]);

  // Apply Material Preset to current parametric engine inputs & assign preset to selected canvas items
  const handleApplyMaterialPreset = (preset: MaterialPreset) => {
    setActivePresetId(preset.id);
    const activeIds =
      selectedItemIds.length > 0
        ? selectedItemIds
        : selectedItemId
        ? [selectedItemId]
        : [];
    const primaryId = selectedItemId || canvasItems[0]?.id;
    const targetRootIds = new Set(
      [...activeIds, ...(primaryId ? [primaryId] : [])].map((id) => getRootOperationId(id))
    );

    let nextPrimaryRootId: string | null = null;

    commitCanvasItems((prev) => {
      const seenRoots = new Set<string>();
      const nextList: CanvasItem[] = [];

      for (const item of prev) {
        const rootId = getRootOperationId(item.id);
        const isTarget =
          activeIds.includes(item.id) || item.id === primaryId || targetRootIds.has(rootId);
        if (!isTarget) {
          nextList.push(item);
          continue;
        }
        if (seenRoots.has(rootId)) {
          continue;
        }
        seenRoots.add(rootId);

        const resolved = resolveToolForKey(item.toolKey, item.categoryKey);
        const baseParams =
          item.paramValues && Object.keys(item.paramValues).length > 0
            ? { ...item.paramValues }
            : item.id === primaryId || rootId === (primaryId ? getRootOperationId(primaryId) : '')
            ? { ...paramValues }
            : buildDefaultParamsForTool(resolved.tool);
        const nextItemParams: Record<string, any> = {
          ...baseParams,
          laserPower: preset.power,
          laserSpeed: preset.speed,
          materialName: preset.name,
        };
        if (resolved.tool.params.some((p) => p.id === 'thickness')) {
          nextItemParams.thickness = preset.thickness;
        }
        if (resolved.tool.params.some((p) => p.id === 'kerf')) {
          nextItemParams.kerf = preset.kerf;
        }
        const itemOutput = executeAxisLabEngine(
          resolved.toolKey,
          resolved.tool.engine,
          nextItemParams
        );
        if (item.id === primaryId || rootId === (primaryId ? getRootOperationId(primaryId) : '')) {
          setParamValues(nextItemParams);
          nextPrimaryRootId = rootId;
        }
        nextList.push({
          ...item,
          id: rootId,
          name: stripDecomposedPartLabel(item.name || resolved.tool.name),
          categoryKey: resolved.categoryKey,
          toolKey: resolved.toolKey,
          paramValues: nextItemParams,
          svg: itemOutput.svg,
          dxf: itemOutput.dxf,
          widthMm: itemOutput.widthMm,
          heightMm: itemOutput.heightMm,
          rotation: isDecomposedPartId(item.id) ? 0 : item.rotation,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
          materialPresetId: preset.id,
          materialPresetName: preset.name,
        });
      }
      return nextList;
    });

    if (nextPrimaryRootId) {
      setSelectedItemId(nextPrimaryRootId);
      setSelectedItemIds([nextPrimaryRootId]);
    }
  };

  // Update process layer names on a MaterialPreset directly from the DXF Multi-Layer Configurator
  const handleUpdatePresetLayerName = (
    presetId: string,
    field: 'cutLayerName' | 'engraveLayerName' | 'scoreLayerName' | 'guideLayerName',
    value: string
  ) => {
    setMaterialPresets((prev) =>
      prev.map((p) => (p.id === presetId ? { ...p, [field]: value } : p))
    );
  };

  const handleSaveMaterialPreset = (presetData: Omit<MaterialPreset, 'id'>, existingId?: string) => {
    if (existingId) {
      const updated: MaterialPreset = { ...presetData, id: existingId };
      setMaterialPresets((prev) => prev.map((p) => (p.id === existingId ? updated : p)));
      handleApplyMaterialPreset(updated);
    } else {
      const created: MaterialPreset = {
        ...presetData,
        id: `mat-${Date.now()}`,
      };
      setMaterialPresets((prev) => [created, ...prev]);
      handleApplyMaterialPreset(created);
    }
  };

  const handleDeleteMaterialPreset = (id: string) => {
    setMaterialPresets((prev) => {
      const remaining = prev.filter((p) => p.id !== id);
      if (activePresetId === id) {
        setActivePresetId(remaining[0]?.id || null);
      }
      return remaining;
    });
  };

  const handleResetMaterialPresets = () => {
    setMaterialPresets(DEFAULT_MATERIAL_PRESETS);
    handleApplyMaterialPreset(DEFAULT_MATERIAL_PRESETS[0]);
  };

  // Local-only mode: no external auth initialization required

  // Load persisted Program Archive items (IndexedDB + localStorage fallback) on startup
  useEffect(() => {
    loadProgramArchiveItems()
      .then((loaded) => setProgramArchiveItems(loaded))
      .catch(() => {});
  }, []);

  // Persist Nesting Settings (including Fast-Pack Heuristic toggle & clearance) across reloads
  useEffect(() => {
    try {
      localStorage.setItem(
        'axislab_nesting_config_v1',
        JSON.stringify({
          partSpacing: nestingConfig.partSpacing,
          sheetMargin: nestingConfig.sheetMargin,
          allowRotation90: nestingConfig.allowRotation90,
          fastPackHeuristic: Boolean(nestingConfig.fastPackHeuristic),
        })
      );
    } catch {
      // ignore storage write error
    }
  }, [
    nestingConfig.partSpacing,
    nestingConfig.sheetMargin,
    nestingConfig.allowRotation90,
    nestingConfig.fastPackHeuristic,
  ]);

  const handleSelectAllItems = () => {
    const unlockedIds = canvasItems.filter((i) => !i.locked).map((i) => i.id);
    setSelectedItemIds(unlockedIds);
    if (unlockedIds.length > 0 && (!selectedItemId || !unlockedIds.includes(selectedItemId))) {
      setSelectedItemId(unlockedIds[0]);
    }
  };

  // Keyboard Shortcut Management System State
  const [shortcutBindings, setShortcutBindings] = useState<Record<ShortcutActionId, ShortcutBinding>>(() =>
    loadSavedShortcutBindings()
  );
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState<boolean>(false);
  const [recordingShortcutId, setRecordingShortcutId] = useState<ShortcutActionId | null>(null);
  const [shortcutSearchQuery, setShortcutSearchQuery] = useState<string>('');
  const [shortcutConflictNotice, setShortcutConflictNotice] = useState<string | null>(null);

  const handleUpdateShortcutBinding = (actionId: ShortcutActionId, newBinding: ShortcutBinding) => {
    setShortcutBindings((prev) => {
      // Check if another action already uses the exact same key combination
      const conflictEntry = (Object.entries(prev) as [ShortcutActionId, ShortcutBinding][]).find(
        ([otherId, b]) =>
          otherId !== actionId &&
          b.code === newBinding.code &&
          Boolean(b.ctrl) === Boolean(newBinding.ctrl) &&
          Boolean(b.shift) === Boolean(newBinding.shift) &&
          Boolean(b.alt) === Boolean(newBinding.alt)
      );

      if (conflictEntry) {
        const conflictDef = SHORTCUT_DEFINITIONS.find((d) => d.id === conflictEntry[0]);
        setShortcutConflictNotice(
          `تم نقل الاختصار (${formatShortcutBadge(newBinding)}) من "${conflictDef?.titleAr || conflictEntry[0]}" إلى الإجراء المحدد.`
        );
      } else {
        setShortcutConflictNotice(null);
      }

      const next = { ...prev, [actionId]: newBinding };
      saveShortcutBindings(next);
      return next;
    });
    setRecordingShortcutId(null);
  };

  const handleResetSingleShortcut = (actionId: ShortcutActionId) => {
    setShortcutBindings((prev) => {
      const next = { ...prev, [actionId]: { ...DEFAULT_SHORTCUT_BINDINGS[actionId] } };
      saveShortcutBindings(next);
      return next;
    });
    setShortcutConflictNotice(null);
    if (recordingShortcutId === actionId) {
      setRecordingShortcutId(null);
    }
  };

  const handleResetAllShortcuts = () => {
    const defaults = { ...DEFAULT_SHORTCUT_BINDINGS };
    setShortcutBindings(defaults);
    saveShortcutBindings(defaults);
    setRecordingShortcutId(null);
    setShortcutConflictNotice('تمت استعادة جميع اختصارات لوحة المفاتيح إلى الإعدادات الافتراضية.');
  };

  const executeShortcutAction = (actionId: ShortcutActionId) => {
    switch (actionId) {
      case 'importDxf':
        setImportStudioInitialAsset(null);
        setImportStudioInitialFiles(null);
        setImportStudioEditingCanvasItemId(null);
        setImportStudioEditingArchiveItemId(null);
        setImportStudioOpen(true);
        break;
      case 'runNesting':
        handleRunAutoNesting();
        break;
      case 'openMaterialLibrary':
        setActiveTab('workspace');
        setSidebarMode((prev) => (prev === 'materials' ? 'tools' : 'materials'));
        break;
      case 'openHalftoneLab':
        setActiveTab('workspace');
        setImageProcessingLabOpen(true);
        break;
      case 'runQuickPack':
        handleRunQuickPack();
        break;
      case 'generateShape':
        handleExecuteGenerate();
        break;
      case 'focusSelected':
        handleFocusSelectedOnScreen();
        break;
      case 'fitSheet':
        handleZoomToFitSheet();
        break;
      case 'centerSelectedOnSheet': {
        const rawIds =
          selectedItemIds.length > 0
            ? selectedItemIds
            : selectedItemId
            ? [selectedItemId]
            : canvasItems[0]
            ? [canvasItems[0].id]
            : [];
        if (rawIds.length > 0) {
          commitCanvasItems((prev) => {
            const activeIds = expandWithGroupMembers(prev, rawIds);
            return prev.map((it) =>
              activeIds.includes(it.id) && !it.locked ? { ...it, x: 0, y: 0 } : it
            );
          });
        }
        break;
      }
      case 'duplicateSelected':
        handleDuplicateSelected();
        break;
      case 'rotateSelected90':
        handleRotateSelected90();
        break;
      case 'rotateSelected45': {
        const rawIds =
          selectedItemIds.length > 0
            ? selectedItemIds
            : selectedItemId
            ? [selectedItemId]
            : canvasItems[0]
            ? [canvasItems[0].id]
            : [];
        if (rawIds.length > 0) {
          commitCanvasItems((prev) => {
            const activeIds = expandWithGroupMembers(prev, rawIds);
            return prev.map((it) =>
              activeIds.includes(it.id) && !it.locked
                ? { ...it, rotation: ((it.rotation || 0) + 45) % 360 }
                : it
            );
          });
        }
        break;
      }
      case 'mirrorHorizontal':
        handleMirrorSelectedHorizontal();
        break;
      case 'mirrorVertical':
        handleMirrorSelectedVertical();
        break;
      case 'lockSelected': {
        const target = canvasItems.find((i) => i.id === selectedItemId) || canvasItems[0];
        if (target?.locked) {
          handleUnlockItem(target.id);
        } else {
          handleLockSelected();
        }
        break;
      }
      case 'cycleGridStyle':
        setGridStyle((prev) => {
          const order: ('lines' | 'dots' | 'crosshairs' | 'none')[] = [
            'lines',
            'dots',
            'crosshairs',
            'none',
          ];
          return order[(order.indexOf(prev) + 1) % order.length];
        });
        break;
      case 'toggleSmartSnap':
        setSmartSnapEnabled((prev) => !prev);
        break;
      case 'toggleRulers':
        setShowRulers((prev) => !prev);
        break;
      case 'toggleGeometryCognition':
        setShowGeometryCognition((prev) => !prev);
        break;
      case 'toggleToolpath':
        setToolpathModeEnabled((prev) => !prev);
        break;
      case 'exportSvg':
        handleDownloadLocal('svg');
        break;
      case 'exportDxf':
        handleDownloadLocal('dxf');
        break;
    }
  };

  // Keyboard shortcuts for InteractiveViewer & Customizable Hotkey System
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 1. Live Hotkey Recording Mode inside the Shortcut Manager Modal
      if (shortcutsModalOpen && recordingShortcutId) {
        e.preventDefault();
        e.stopPropagation();

        if (e.code === 'Escape' || e.key === 'Escape') {
          setRecordingShortcutId(null);
          return;
        }

        // Ignore standalone modifier key presses while waiting for the main key
        if (
          e.key === 'Control' ||
          e.key === 'Shift' ||
          e.key === 'Alt' ||
          e.key === 'Meta' ||
          e.code.startsWith('Control') ||
          e.code.startsWith('Shift') ||
          e.code.startsWith('Alt') ||
          e.code.startsWith('Meta')
        ) {
          return;
        }

        const rawCode = e.code || `Key${e.key.toUpperCase()}`;
        const cleanLabel = rawCode
          .replace(/^Key/, '')
          .replace(/^Digit/, '')
          .replace(/^Numpad/, 'Num');

        handleUpdateShortcutBinding(recordingShortcutId, {
          code: rawCode,
          keyLabel: cleanLabel,
          ctrl: e.ctrlKey || e.metaKey,
          shift: e.shiftKey,
          alt: e.altKey,
        });
        return;
      }

      const isMod = e.ctrlKey || e.metaKey;

      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      const isEditableTarget =
        tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || Boolean(targetEl?.isContentEditable);

      // Toggle Fuzzy Command Palette via Ctrl+K / Cmd+K from anywhere
      if (isMod && e.code === 'KeyK') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      // Toggle Shortcut Manager Modal via F1 or Shift + ? from anywhere
      if (
        e.code === 'F1' ||
        (!isMod && e.shiftKey && e.code === 'Slash' && !isEditableTarget)
      ) {
        e.preventDefault();
        setShortcutsModalOpen((prev) => !prev);
        setRecordingShortcutId(null);
        return;
      }

      if (isEditableTarget) return;

      if (shortcutsModalOpen && (e.code === 'Escape' || e.key === 'Escape')) {
        e.preventDefault();
        setShortcutsModalOpen(false);
        setRecordingShortcutId(null);
        return;
      }

      // 2. Match against User-Configured Custom Hotkeys (Import DXF, Run Nesting, Open Material Library, etc.)
      const matchedEntry = (Object.entries(shortcutBindings) as [ShortcutActionId, ShortcutBinding][]).find(
        ([, binding]) => {
          if (!binding || !binding.code) return false;
          const codeMatches =
            e.code === binding.code ||
            (binding.keyLabel && e.key.toUpperCase() === binding.keyLabel.toUpperCase());
          return (
            codeMatches &&
            Boolean(binding.ctrl) === isMod &&
            Boolean(binding.shift) === e.shiftKey &&
            Boolean(binding.alt) === e.altKey
          );
        }
      );

      if (matchedEntry) {
        const [matchedActionId] = matchedEntry;
        // Global actions work from any tab and switch to workspace
        if (
          activeTab === 'workspace' ||
          matchedActionId === 'openMaterialLibrary' ||
          matchedActionId === 'openHalftoneLab' ||
          matchedActionId === 'importDxf' ||
          matchedActionId === 'runNesting'
        ) {
          e.preventDefault();
          if (activeTab !== 'workspace') {
            setActiveTab('workspace');
          }
          executeShortcutAction(matchedActionId);
          return;
        }
      }

      if (activeTab !== 'workspace') return;

      const isKeyZ = e.code === 'KeyZ' || e.key.toLowerCase() === 'z';
      const isKeyY = e.code === 'KeyY' || e.key.toLowerCase() === 'y';
      const isKeyA = e.code === 'KeyA' || e.key.toLowerCase() === 'a';

      if (isMod && isKeyZ && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (isMod && (isKeyY || (isKeyZ && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
      } else if (!isMod && !e.altKey && !e.shiftKey && e.key === 'ئ') {
        e.preventDefault();
        handleFocusSelectedOnScreen();
      } else if (isMod && isKeyA) {
        e.preventDefault();
        handleSelectAllItems();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
      } else if (isMod && (e.code === 'KeyG' || e.key.toLowerCase() === 'g')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleUngroupSelected();
        } else {
          handleGroupSelected();
        }
      } else if (e.code === 'Equal' || e.code === 'NumpadAdd' || e.key === '+') {
        e.preventDefault();
        applyZoomAtScreenOffset(zoom * 1.22, 0, 0);
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.key === '-') {
        e.preventDefault();
        applyZoomAtScreenOffset(zoom / 1.22, 0, 0);
      } else if (e.altKey && !isMod && !e.shiftKey && e.code === 'KeyM') {
        e.preventDefault();
        handleRunMultiSheetSplit();
      } else if (e.altKey && !isMod && !e.shiftKey && e.code === 'KeyI') {
        e.preventDefault();
        handleApplyAllCognitionSuggestions();
      } else if (e.altKey && !isMod && !e.shiftKey && e.code === 'KeyO') {
        e.preventDefault();
        handleQuickOptimizePathsPreview();
      } else if ((e.code === 'Digit0' || e.code === 'Numpad0') && (isMod || !e.shiftKey)) {
        e.preventDefault();
        setZoom(1.0);
        setPan({ x: 0, y: 0 });
      } else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        e.preventDefault();
        const deltaDeg = e.code === 'BracketLeft' ? -15 : 15;
        const rawIds =
          selectedItemIds.length > 0
            ? selectedItemIds
            : selectedItemId
            ? [selectedItemId]
            : [];
        if (rawIds.length > 0) {
          commitCanvasItems((prev) => {
            const activeIds = expandWithGroupMembers(prev, rawIds);
            return prev.map((it) =>
              activeIds.includes(it.id) && !it.locked
                ? { ...it, rotation: ((it.rotation || 0) + deltaDeg + 360) % 360 }
                : it
            );
          });
        }
      } else if (e.code === 'Escape' || e.key === 'Escape') {
        setViewHelpersMenuOpen(false);
        setNestingSettingsMenuOpen(false);
        setZoomPresetsOpen(false);
        setQuickAlignOpen(false);
        setTransformMenuOpen(false);
        setDxfConfigOpen(false);
        setShowGeometryCognition(false);
      } else if (
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown'
      ) {
        e.preventDefault();
        const stepMm = e.shiftKey ? 10 : e.altKey ? 0.2 : 1;
        const scalePx = getCanvasPixelsPerMm(nestingConfig.sheetWidth, nestingConfig.sheetHeight);
        const stepPx = Number((stepMm * scalePx).toFixed(3));
        const dx = e.key === 'ArrowLeft' ? -stepPx : e.key === 'ArrowRight' ? stepPx : 0;
        const dy = e.key === 'ArrowUp' ? -stepPx : e.key === 'ArrowDown' ? stepPx : 0;
        const rawIds =
          selectedItemIds.length > 0
            ? selectedItemIds
            : selectedItemId
            ? [selectedItemId]
            : [];
        if (rawIds.length > 0) {
          commitCanvasItems((prev) => {
            const activeIds = expandWithGroupMembers(prev, rawIds);
            return prev.map((it) =>
              activeIds.includes(it.id) && !it.locked
                ? {
                    ...it,
                    x: Number((it.x + dx).toFixed(2)),
                    y: Number((it.y + dy).toFixed(2)),
                  }
                : it
            );
          });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeTab,
    selectedItemId,
    selectedItemIds,
    canvasItems,
    historyPast,
    historyFuture,
    viewportSize,
    zoom,
    pan,
    shortcutBindings,
    shortcutsModalOpen,
    recordingShortcutId,
    paramValues,
    isNestingInProgress,
    gridStyle,
    smartSnapEnabled,
    showRulers,
  ]);

  const lastSpawnedByAddButtonRef = useRef<string | null>(null);

  const handleSelectTool = (catKey: string, toolKey: string) => {
    const resolved = resolveToolForKey(toolKey, catKey);
    const defaults = buildDefaultParamsForTool(resolved.tool);

    setSelectedCategoryKey(resolved.categoryKey);
    setSelectedToolKey(resolved.toolKey);
    setExpandedCategoryKeys((prev) => ({ ...prev, [resolved.categoryKey]: true }));
    setParamValues(defaults);
    setActiveTab('workspace');

    const output: EngineOutput = executeAxisLabEngine(
      resolved.toolKey,
      resolved.tool.engine,
      defaults
    );
    const newItemId = createUniqueItemId(`item-${resolved.toolKey}`);
    const clonedDefaults = cloneParamValues(defaults) || { ...defaults };
    const defaultFingerprint = JSON.stringify(clonedDefaults);
    lastSpawnedByAddButtonRef.current = null;

    commitCanvasItems((prev) => {
      const pos = findNonOverlappingSpawnPosition(
        prev,
        {
          widthMm: output.widthMm,
          heightMm: output.heightMm,
          rotation: 0,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
        },
        nestingConfig.sheetWidth,
        nestingConfig.sheetHeight,
        nestingConfig.sheetMargin ?? 5,
        nestingConfig.partSpacing ?? 4
      );

      const existingSameToolCount = prev.filter((it) => it.toolKey === resolved.toolKey).length;
      const itemLabel =
        existingSameToolCount > 0
          ? `${resolved.tool.name} #${existingSameToolCount + 1}`
          : resolved.tool.name;

      const createdItem: CanvasItem = {
        id: newItemId,
        name: itemLabel,
        categoryKey: resolved.categoryKey,
        toolKey: resolved.toolKey,
        paramValues: clonedDefaults,
        svg: output.svg,
        dxf: output.dxf,
        x: pos.x,
        y: pos.y,
        rotation: 0,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        locked: false,
        widthMm: output.widthMm,
        heightMm: output.heightMm,
        materialPresetId: activePreset?.id,
        materialPresetName: activePreset?.name,
      };
      return [...prev, createdItem];
    });

    setNestingMetrics(null);
    setManualNestBaseline(null);
    selectedItemIdRef.current = newItemId;
    setSelectedItemId(newItemId);
    setSelectedItemIds([newItemId]);

    if (
      Boolean(defaults.font) &&
      typeof document !== 'undefined' &&
      (document as any).fonts
    ) {
      const fontParam = defaults.font ? String(defaults.font) : 'ArefRuqaa-Bold.ttf';
      const spec = TopperAndHoopEngine.resolveFontSpec(fontParam);
      const sampleText = extractFontSampleText(defaults);
      Promise.allSettled([
        (document as any).fonts.ready,
        (document as any).fonts.load?.(`normal ${spec.weight} 48px ${spec.familyCss}`, sampleText),
        spec.style === 'italic'
          ? (document as any).fonts.load?.(`italic ${spec.weight} 48px ${spec.familyCss}`, sampleText)
          : Promise.resolve(),
      ]).then(() => {
        const currentItem = canvasItemsRef.current.find((item) => item.id === newItemId);
        if (!currentItem) return;
        try {
          if (JSON.stringify(currentItem.paramValues || {}) !== defaultFingerprint) {
            return;
          }
        } catch {
          return;
        }
        const refreshed = executeAxisLabEngine(resolved.toolKey, resolved.tool.engine, defaults);
        const nextList = canvasItemsRef.current.map((item) =>
          item.id === newItemId
            ? {
                ...item,
                svg: refreshed.svg,
                dxf: refreshed.dxf,
                widthMm: refreshed.widthMm,
                heightMm: refreshed.heightMm,
              }
            : item
        );
        canvasItemsRef.current = nextList;
        setCanvasItems(nextList);
      });
    }
  };

  const dxfImportInputRef = useRef<HTMLInputElement | null>(null);
  const imageTraceInputRef = useRef<HTMLInputElement | null>(null);
  const [imageImportThreshold, setImageImportThreshold] = useState<number>(128);

  const handleUpdateImageImportThreshold = (nextVal: number) => {
    const clamped = Math.max(10, Math.min(245, Math.round(nextVal)));
    setImageImportThreshold(clamped);
    if (selectedToolKey === 'ImageTracerTool' || 'threshold' in paramValues) {
      handleParamChange('threshold', clamped);
    }
  };

  const handleTraceRasterImages = async (
    fileList: FileList | File[] | null,
    customThreshold?: number
  ) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => {
      const lower = f.name.toLowerCase();
      return (
        lower.endsWith('.png') ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.webp') ||
        lower.endsWith('.bmp') ||
        (f.type.startsWith('image/') && !lower.endsWith('.dxf'))
      );
    });
    if (files.length === 0) return;

    const tracedItems: CanvasItem[] = [];

    for (let idx = 0; idx < files.length; idx++) {
      const file = files[idx];
      try {
        const imagePayload = await ImageToVectorEngine.sampleImageFileToTracerPayload(file, 220);
        const resolvedThreshold =
          typeof customThreshold === 'number' && Number.isFinite(customThreshold)
            ? Math.max(10, Math.min(245, Math.round(customThreshold)))
            : imagePayload.otsuThreshold || imageImportThreshold || 128;
        const itemParams: Record<string, any> = {
          imageFile: imagePayload,
          traceMode: 'Black & White (Potrace)',
          threshold: resolvedThreshold,
          colorCount: 4,
          width: 180,
          smoothing: 1,
          turdSize: 2,
          curveMode: 'منحنيات بيزيه ذكية مع حفظ الزوايا (Smart Potrace Bezier)',
          invert: 'لا',
          addFrame: 'لا',
        };
        const tracedOut = ImageToVectorEngine.generateTrace(itemParams);
        const cleanTitle = file.name.replace(/\.(png|jpe?g|webp|bmp|svg)$/i, '');
        tracedItems.push({
          id: createUniqueItemId('item-ImageTracerTool'),
          name: `تتبع فيكتور: ${cleanTitle}`,
          categoryKey: 'ImageToVector',
          toolKey: 'ImageTracerTool',
          paramValues: itemParams,
          svg: tracedOut.svg,
          dxf: tracedOut.dxf,
          x: 0,
          y: 0,
          rotation: 0,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
          flipX: false,
          flipY: false,
          locked: false,
          widthMm: tracedOut.widthMm,
          heightMm: tracedOut.heightMm,
          materialPresetId: activePreset?.id,
          materialPresetName: activePreset?.name,
        });
      } catch {
        // Skip unreadable image file
      }
    }

    if (tracedItems.length === 0) return;

    commitCanvasItems((prev) => {
      const acc = [...prev];
      for (const newItem of tracedItems) {
        const pos = findNonOverlappingSpawnPosition(
          acc,
          newItem,
          nestingConfig.sheetWidth,
          nestingConfig.sheetHeight,
          nestingConfig.sheetMargin ?? 5,
          nestingConfig.partSpacing ?? 4
        );
        acc.push({ ...newItem, x: pos.x, y: pos.y });
      }
      return acc;
    });

    setNestingMetrics(null);
    setManualNestBaseline(null);
    const lastTraced = tracedItems[tracedItems.length - 1];
    setSelectedCategoryKey('ImageToVector');
    setSelectedToolKey('ImageTracerTool');
    setExpandedCategoryKeys((prev) => ({ ...prev, ImageToVector: true }));
    if (lastTraced.paramValues) {
      setParamValues(cloneParamValues(lastTraced.paramValues) || { ...lastTraced.paramValues });
    }
    setSelectedItemId(lastTraced.id);
    setSelectedItemIds(tracedItems.map((it) => it.id));
    setActiveTab('workspace');
  };

  const handleImportExternalDxfFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter(
      (f) => f.name.toLowerCase().endsWith('.dxf') || f.type.includes('dxf')
    );
    if (files.length === 0) return;

    const importedItems: CanvasItem[] = [];

    for (let idx = 0; idx < files.length; idx++) {
      const file = files[idx];
      try {
        const rawText = await file.text();
        const parsed = parseExternalDxfContent(rawText, file.name);
        const cleanTitle = file.name.replace(/\.dxf$/i, '');
        const dxfPayload = {
          name: file.name,
          isDxf: true,
          polylines: parsed.polylines,
          widthMm: parsed.widthMm,
          heightMm: parsed.heightMm,
          partsCount: parsed.partsCount,
          cutCount: parsed.cutCount,
          scoreCount: parsed.scoreCount,
          engraveCount: parsed.engraveCount,
          updatedAt: Date.now(),
        };
        const itemParams: Record<string, any> = {
          dxfFile: dxfPayload,
          dxfPolylines: parsed.polylines,
          width: 0,
          layerMode: 'تلقائي حسب طبقات الملف (AUTO)',
          addFrame: 'لا',
        };
        importedItems.push({
          id: createUniqueItemId('item-ExternalDxfTool'),
          name: `DXF: ${cleanTitle}`,
          categoryKey: 'ImageToVector',
          toolKey: 'ExternalDxfTool',
          paramValues: itemParams,
          svg: parsed.svg,
          dxf: parsed.dxf,
          x: 0,
          y: 0,
          rotation: 0,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
          flipX: false,
          flipY: false,
          locked: false,
          widthMm: parsed.widthMm,
          heightMm: parsed.heightMm,
          materialPresetId: activePreset?.id,
          materialPresetName: activePreset?.name,
        });
      } catch {
        // Skip unreadable file
      }
    }

    if (importedItems.length === 0) return;

    commitCanvasItems((prev) => {
      const acc = [...prev];
      for (const newItem of importedItems) {
        const pos = findNonOverlappingSpawnPosition(
          acc,
          newItem,
          nestingConfig.sheetWidth,
          nestingConfig.sheetHeight,
          nestingConfig.sheetMargin ?? 5,
          nestingConfig.partSpacing ?? 4
        );
        acc.push({ ...newItem, x: pos.x, y: pos.y });
      }
      return acc;
    });

    setNestingMetrics(null);
    setManualNestBaseline(null);
    const lastImported = importedItems[importedItems.length - 1];
    setSelectedCategoryKey('ImageToVector');
    setSelectedToolKey('ExternalDxfTool');
    setExpandedCategoryKeys((prev) => ({ ...prev, ImageToVector: true }));
    if (lastImported.paramValues) {
      setParamValues(cloneParamValues(lastImported.paramValues) || { ...lastImported.paramValues });
    }
    setSelectedItemId(lastImported.id);
    setSelectedItemIds(importedItems.map((it) => it.id));
    setActiveTab('workspace');
  };

  const handleOpenImportStudio = (files?: File[] | null) => {
    setImportStudioInitialAsset(null);
    setImportStudioEditingCanvasItemId(null);
    setImportStudioEditingArchiveItemId(null);
    setImportStudioInitialFiles(files && files.length > 0 ? files : null);
    setImportStudioOpen(true);
  };

  const handleUnifiedFileImport = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const allFiles = Array.from(fileList);
    const key = buildFileBatchFingerprint(allFiles);
    if (!fileImportGuardRef.current.tryAcquire(key)) return;
    try {
      // Cancel any queued Live Auto-Update timer so it never fires mid-import
      if (liveParamDebounceRef.current !== null) {
        window.clearTimeout(liveParamDebounceRef.current);
        liveParamDebounceRef.current = null;
      }
      if (engineRafRef.current !== null) {
        window.cancelAnimationFrame(engineRafRef.current);
        engineRafRef.current = null;
      }
      handleOpenImportStudio(allFiles);
    } finally {
      fileImportGuardRef.current.release();
    }
  };

  const handleStudioInsertItems = (
    payloads: StudioInsertPayload[],
    options: { autoNest?: boolean; replaceCanvasItemId?: string | null }
  ) => {
    if (!payloads || payloads.length === 0) return;
    const batchKey = `studio|${options.replaceCanvasItemId || 'new'}|${payloads
      .map((p) => `${p.name}|${Math.round(p.widthMm)}x${Math.round(p.heightMm)}|${p.fileName}`)
      .join(',')}`;
    if (!insertItemGuardRef.current.tryAcquire(batchKey)) return;
    try {
    const liveItems = canvasItemsRef.current;

    if (options.replaceCanvasItemId && payloads.length === 1) {
      const p = payloads[0];
      const nextList = liveItems.map((it) => {
        if (it.id !== options.replaceCanvasItemId) return it;
        return {
          ...it,
          name: p.name,
          svg: p.svg,
          dxf: p.dxf,
          widthMm: p.widthMm,
          heightMm: p.heightMm,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
          paramValues: {
            ...(cloneParamValues(it.paramValues) || {}),
            dxfPolylines: cloneParamValues({ p: p.polylines })?.p || p.polylines,
            width: Math.round(p.widthMm),
          },
        };
      });
      if (options.autoNest && nextList.length > 0) {
        const nested = nestingConfig.fastPackHeuristic
          ? performFastNesting(nextList, {
              ...nestingConfig,
              fastPackHeuristic: true,
              fastNesting: true,
            })
          : performAutoNesting(
              nextList,
              false,
              selectedNestingStrategy,
              false,
              nestingConfig.partSpacing
            );
        commitCanvasItems(nested.items);
        setNestingMetrics(nested.metrics);
        setShowSheetOverlay(true);
        setPan({ x: 0, y: 0 });
      } else {
        commitCanvasItems(nextList);
        setNestingMetrics(null);
        setManualNestBaseline(null);
      }
      showWorkspaceToast(`تم تحديث التصميم "${p.name}" بنجاح.`, 'info');
      return;
    }

    const placedAcc = [...liveItems];
    const createdItems: CanvasItem[] = payloads.map((p) => {
      const toolKey = p.sourceKind === 'raster' ? 'ImageTracerTool' : 'ExternalDxfTool';
      const clonedPolys = cloneParamValues({ p: p.polylines })?.p || p.polylines;
      const baseItem: CanvasItem = {
        id: createUniqueItemId('item-imported'),
        name: p.name,
        categoryKey: 'ImageToVector',
        toolKey,
        paramValues:
          p.sourceKind === 'raster' && p.rasterPayload
            ? {
                imageFile: p.rasterPayload,
                traceMode: p.rasterOptions?.traceMode || 'Black & White (Potrace)',
                threshold: p.rasterOptions?.threshold ?? 128,
                contrast: p.rasterOptions?.contrast ?? 15,
                width: Math.round(p.widthMm),
                smoothing: p.rasterOptions?.smoothing ?? 1,
                turdSize: p.rasterOptions?.turdSize ?? 2,
                invert: p.rasterOptions?.invert ? 'نعم' : 'لا',
                addFrame: p.rasterOptions?.addFrame ? 'نعم' : 'لا',
                dxfPolylines: clonedPolys,
              }
            : {
                dxfFile: {
                  name: p.fileName,
                  isDxf: true,
                  polylines: clonedPolys,
                  widthMm: p.widthMm,
                  heightMm: p.heightMm,
                  partsCount: Math.max(1, p.polylines.length),
                  updatedAt: Date.now(),
                },
                dxfPolylines: clonedPolys,
                width: 0,
                layerMode: 'تلقائي حسب طبقات الملف (AUTO)',
                addFrame: 'لا',
              },
        svg: p.svg,
        dxf: p.dxf,
        x: 0,
        y: 0,
        rotation: 0,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        locked: false,
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        materialPresetId: activePreset?.id,
        materialPresetName: activePreset?.name,
      };
      const pos = findNonOverlappingSpawnPosition(
        placedAcc,
        baseItem,
        nestingConfig.sheetWidth,
        nestingConfig.sheetHeight,
        nestingConfig.sheetMargin ?? 5,
        nestingConfig.partSpacing ?? 4
      );
      const placed = { ...baseItem, x: pos.x, y: pos.y };
      placedAcc.push(placed);
      return placed;
    });

    const combined = placedAcc;
    if (options.autoNest && combined.length > 0) {
      const nested = nestingConfig.fastPackHeuristic
        ? performFastNesting(combined, {
            ...nestingConfig,
            fastPackHeuristic: true,
            fastNesting: true,
          })
        : performAutoNesting(
            combined,
            false,
            selectedNestingStrategy,
            false,
            nestingConfig.partSpacing
          );
      commitCanvasItems(nested.items);
      setNestingMetrics(nested.metrics);
      setShowSheetOverlay(true);
      setPan({ x: 0, y: 0 });
      showWorkspaceToast(
        `تم إدراج ${createdItems.length} قطعة وتعشيش اللوح (كفاءة ${nested.metrics.compactEfficiencyPercent}%).`,
        'info'
      );
    } else {
      commitCanvasItems(combined);
      setNestingMetrics(null);
      setManualNestBaseline(null);
      showWorkspaceToast(`تم إدراج ${createdItems.length} قطعة إلى لوح العمل.`, 'info');
    }

      const last = createdItems[createdItems.length - 1];
      setSelectedItemId(last.id);
      setSelectedItemIds(createdItems.map((it) => it.id));
      setActiveTab('workspace');
      window.setTimeout(() => handleZoomToFitSheet(), 40);
    } finally {
      insertItemGuardRef.current.release();
    }
  };

  useEffect(() => {
    return () => {
      if (liveParamDebounceRef.current !== null) {
        window.clearTimeout(liveParamDebounceRef.current);
        liveParamDebounceRef.current = null;
      }
      if (engineRafRef.current !== null) {
        window.cancelAnimationFrame(engineRafRef.current);
        engineRafRef.current = null;
      }
    };
  }, []);

  const buildUniversalAssetFromCanvasItem = (item: CanvasItem): UniversalImportedAsset => {
    const existingPolys = Array.isArray(item.paramValues?.dxfPolylines)
      ? item.paramValues.dxfPolylines
      : parseExternalSvgContent(item.svg || '', `${item.name}.svg`).polylines;
    const effW = Math.max(4, Math.round(item.widthMm * (item.scaleX ?? item.scale ?? 1)));
    const effH = Math.max(4, Math.round(item.heightMm * (item.scaleY ?? item.scale ?? 1)));
    let cutLen = 0;
    for (const p of existingPolys) {
      for (let i = 0; i < p.points.length - 1; i++) {
        cutLen += Math.hypot(p.points[i + 1][0] - p.points[i][0], p.points[i + 1][1] - p.points[i][1]);
      }
    }
    const understanding = analyzeImportedGeometry(
      existingPolys,
      effW,
      effH,
      Math.max(10, cutLen),
      item.toolKey === 'ImageTracerTool' && item.paramValues?.imageFile?.luma ? 'raster' : 'vector',
      nestingConfig.sheetWidth,
      nestingConfig.sheetHeight
    );
    return {
      id: `edit-${item.id}`,
      fileName: `${item.name}.svg`,
      displayName: item.name,
      format: item.toolKey === 'ExternalDxfTool' ? 'DXF' : item.toolKey === 'ImageTracerTool' ? 'PNG' : 'SVG',
      sourceKind: item.toolKey === 'ImageTracerTool' && item.paramValues?.imageFile?.luma ? 'raster' : 'vector',
      polylines: existingPolys,
      svg: item.svg,
      dxf: item.dxf || '',
      widthMm: effW,
      heightMm: effH,
      understanding,
      rasterPayload: item.paramValues?.imageFile,
      rasterOptions:
        item.toolKey === 'ImageTracerTool' && item.paramValues?.imageFile?.luma
          ? {
              traceMode: item.paramValues?.traceMode || 'Black & White (Potrace)',
              threshold: Number(item.paramValues?.threshold) || 128,
              contrast: Number(item.paramValues?.contrast) || 15,
              widthMm: effW,
              smoothing: Number(item.paramValues?.smoothing) || 1,
              turdSize: Number(item.paramValues?.turdSize) || 2,
              engravePitchMm: Number(item.paramValues?.engravePitchMm) || 2.8,
              colorCount: Number(item.paramValues?.colorCount) || 4,
              invert: item.paramValues?.invert === 'نعم',
              addFrame: item.paramValues?.addFrame === 'نعم',
              overrideLayer: 'AUTO',
            }
          : undefined,
      vectorOptions: {
        targetWidthMm: effW,
        targetHeightMm: effH,
        lockAspectRatio: true,
        rotationDeg: 0,
        flipX: false,
        flipY: false,
        overrideLayer: 'AUTO',
        includeCut: true,
        includeScore: true,
        includeEngrave: true,
        addOuterFrame: false,
        closeOpenPathsToleranceMm: 0,
      },
    };
  };

  const handleOpenSelectedInImportStudio = () => {
    if (!activeCanvasItem) return;
    const asset = buildUniversalAssetFromCanvasItem(activeCanvasItem);
    setImportStudioInitialFiles(null);
    setImportStudioEditingArchiveItemId(null);
    setImportStudioEditingCanvasItemId(activeCanvasItem.id);
    setImportStudioInitialAsset(asset);
    setImportStudioOpen(true);
  };

  const handleSaveToArchive = async (record: ProgramArchiveItem) => {
    const updated = await saveProgramArchiveItem(record);
    setProgramArchiveItems(updated);
    showWorkspaceToast(
      record.pinnedToProgramMenu
        ? `تم حفظ "${record.name}" في أرشيف البرنامج وقائمة الأدوات.`
        : `تم حفظ "${record.name}" في أرشيف البرنامج.`,
      'info'
    );
  };

  const handleSaveSelectedCanvasItemToArchive = async () => {
    if (!activeCanvasItem) return;
    const asset = buildUniversalAssetFromCanvasItem(activeCanvasItem);
    const record: ProgramArchiveItem = {
      id: `arch-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      name: activeCanvasItem.name,
      originalFileName: asset.fileName,
      format:
        activeCanvasItem.toolKey === 'ExternalDxfTool'
          ? 'DXF'
          : activeCanvasItem.toolKey === 'ImageTracerTool'
          ? 'PNG'
          : 'WORKSPACE',
      sourceKind: asset.sourceKind,
      menuCategoryKey:
        activeCanvasItem.categoryKey && CategoriesConfig[activeCanvasItem.categoryKey]
          ? activeCanvasItem.categoryKey
          : CUSTOM_SAVED_MENU_KEY,
      pinnedToProgramMenu: true,
      svg: activeCanvasItem.svg,
      dxf: activeCanvasItem.dxf || '',
      polylines: asset.polylines,
      widthMm: asset.widthMm,
      heightMm: asset.heightMm,
      partsCount: asset.understanding.disconnectedPartsCount,
      cutCount: asset.understanding.cutCount,
      scoreCount: asset.understanding.scoreCount,
      engraveCount: asset.understanding.engraveCount,
      archetypeLabelAr: asset.understanding.archetypeLabelAr,
      tags: [asset.format],
      understanding: asset.understanding,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await handleSaveToArchive(record);
  };

  const handleInsertArchiveItem = (item: ProgramArchiveItem, autoNest = false) => {
    handleStudioInsertItems(
      [
        {
          name: item.name,
          svg: item.svg,
          dxf: item.dxf,
          polylines: item.polylines || [],
          widthMm: item.widthMm,
          heightMm: item.heightMm,
          format: item.format,
          sourceKind: item.sourceKind,
          fileName: item.originalFileName || `${item.name}.cad`,
        },
      ],
      { autoNest }
    );
  };

  const handleEditArchiveItemInStudio = (item: ProgramArchiveItem) => {
    const polys =
      item.polylines && item.polylines.length > 0
        ? item.polylines
        : parseExternalSvgContent(item.svg, item.originalFileName || `${item.name}.svg`).polylines;
    const understanding =
      item.understanding ||
      analyzeImportedGeometry(
        polys,
        item.widthMm,
        item.heightMm,
        Math.max(10, (item.widthMm + item.heightMm) * 2),
        item.sourceKind,
        nestingConfig.sheetWidth,
        nestingConfig.sheetHeight
      );
    const asset: UniversalImportedAsset = {
      id: `arch-edit-${item.id}`,
      fileName: item.originalFileName || `${item.name}.cad`,
      displayName: item.name,
      format: item.format === 'WORKSPACE' ? 'CAD' : item.format,
      sourceKind: 'vector',
      polylines: polys,
      svg: item.svg,
      dxf: item.dxf,
      widthMm: item.widthMm,
      heightMm: item.heightMm,
      understanding,
      vectorOptions: {
        targetWidthMm: Math.round(item.widthMm),
        targetHeightMm: Math.round(item.heightMm),
        lockAspectRatio: true,
        rotationDeg: 0,
        flipX: false,
        flipY: false,
        overrideLayer: 'AUTO',
        includeCut: true,
        includeScore: true,
        includeEngrave: true,
        addOuterFrame: false,
        closeOpenPathsToleranceMm: 0,
      },
    };
    setImportStudioInitialFiles(null);
    setImportStudioEditingCanvasItemId(null);
    setImportStudioEditingArchiveItemId(item.id);
    setImportStudioInitialAsset(asset);
    setImportStudioOpen(true);
  };

  const handleToggleArchivePinToMenu = async (item: ProgramArchiveItem) => {
    const updated = await saveProgramArchiveItem({
      ...item,
      pinnedToProgramMenu: !item.pinnedToProgramMenu,
    });
    setProgramArchiveItems(updated);
  };

  const handleChangeArchiveMenuCategory = async (
    item: ProgramArchiveItem,
    nextMenuCategoryKey: string
  ) => {
    const updated = await saveProgramArchiveItem({
      ...item,
      menuCategoryKey: nextMenuCategoryKey,
      pinnedToProgramMenu: true,
    });
    setProgramArchiveItems(updated);
  };

  const handleDeleteArchiveItem = async (id: string) => {
    const updated = await deleteProgramArchiveItem(id);
    setProgramArchiveItems(updated);
    showWorkspaceToast('تم حذف التصميم من الأرشيف.', 'info');
  };

  const handleImportArchiveBackup = async (incoming: ProgramArchiveItem[]) => {
    const updated = await bulkImportProgramArchiveItems(incoming);
    setProgramArchiveItems(updated);
    showWorkspaceToast(`تم استعادة ${incoming.length} تصميم إلى أرشيف البرنامج.`, 'info');
  };

  const handleParamChange = (id: string, value: any) => {
    lastSpawnedByAddButtonRef.current = null;
    setParamValues((prevParams) => {
      const nextValues = { ...prevParams, [id]: value };
      if (id === 'dxfFile' && value?.polylines) {
        nextValues.dxfPolylines = value.polylines;
      }

      if (id === 'imageFile' || id === 'dxfFile') {
        if (liveParamDebounceRef.current !== null) {
          window.clearTimeout(liveParamDebounceRef.current);
          liveParamDebounceRef.current = null;
        }
        if (engineRafRef.current !== null) {
          window.cancelAnimationFrame(engineRafRef.current);
          engineRafRef.current = null;
        }
        runEngineWithValues(nextValues, true, false);
        return nextValues;
      }

      const changedParam = currentTool.params.find((p) => p.id === id);
      if (changedParam && (changedParam.type === 'number' || changedParam.type === 'range')) {
        const numVal = Number(value);
        const requiresPositive = (changedParam.min ?? 1) > 0;
        if (value === '' || Number.isNaN(numVal) || (requiresPositive && numVal <= 0)) {
          return nextValues;
        }
      }

      if (liveParamDebounceRef.current !== null) {
        window.clearTimeout(liveParamDebounceRef.current);
        liveParamDebounceRef.current = null;
      }
      if (engineRafRef.current !== null) {
        window.cancelAnimationFrame(engineRafRef.current);
        engineRafRef.current = null;
      }

      liveParamDebounceRef.current = window.setTimeout(() => {
        liveParamDebounceRef.current = null;
        runEngineWithValues(nextValues, false, false);
      }, 220);

      if (
        (id === 'font' || id === 'text' || id === 'line1' || id === 'line2' || id === 'nameText' || id === 'subText' || id === 'title' || id === 'subtitle' || id === 'yearText' || id === 'label') &&
        nextValues.font &&
        typeof document !== 'undefined' &&
        (document as any).fonts?.load
      ) {
        const spec = TopperAndHoopEngine.resolveFontSpec(String(nextValues.font));
        const sampleText = extractFontSampleText(nextValues);
        const fontStr = `${spec.style} ${spec.weight} 48px ${spec.familyCss}`;
        const alreadyLoaded =
          typeof (document as any).fonts.check === 'function' &&
          (document as any).fonts.check(fontStr, sampleText);
        if (!alreadyLoaded) {
          const reqId = ++fontLoadReqIdRef.current;
          Promise.allSettled([
            (document as any).fonts.load(`normal ${spec.weight} 48px ${spec.familyCss}`, sampleText),
            spec.style === 'italic'
              ? (document as any).fonts.load(fontStr, sampleText)
              : Promise.resolve(),
            (document as any).fonts.ready,
          ])
            .then(() => {
              if (fontLoadReqIdRef.current !== reqId) return;
              runEngineWithValues(nextValues, false, false);
            })
            .catch(() => {});
        }
      }
      return nextValues;
    });
  };

  const handleExecuteGenerate = () => {
    if (!validatePositiveNumericParams(paramValues)) return;
    const resolved = resolveToolForKey(selectedToolKey, selectedCategoryKey);
    const clonedParams = cloneParamValues(paramValues) || { ...paramValues };
    const output = executeAxisLabEngine(resolved.toolKey, resolved.tool.engine, clonedParams);
    const newId = createUniqueItemId(`item-${resolved.toolKey}`);
    const liveItems = canvasItemsRef.current;
    const existingSameToolCount = liveItems.filter((it) => it.toolKey === resolved.toolKey).length;
    const customImageTitle =
      clonedParams.dxfFile?.name && resolved.toolKey === 'ExternalDxfTool'
        ? `DXF: ${String(clonedParams.dxfFile.name).replace(/\.dxf$/i, '')}`
        : clonedParams.imageFile?.name &&
          (resolved.toolKey === 'ImageTracerTool' || resolved.toolKey === 'WaveHalftone')
        ? `${resolved.tool.name} (${clonedParams.imageFile.name})`
        : existingSameToolCount > 0
        ? `${resolved.tool.name} #${existingSameToolCount + 1}`
        : resolved.tool.name;

    const pos = findNonOverlappingSpawnPosition(
      liveItems,
      {
        widthMm: output.widthMm,
        heightMm: output.heightMm,
        rotation: 0,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
      },
      nestingConfig.sheetWidth,
      nestingConfig.sheetHeight,
      nestingConfig.sheetMargin ?? 5,
      nestingConfig.partSpacing ?? 4
    );

    const newItem: CanvasItem = {
      id: newId,
      name: customImageTitle,
      categoryKey: resolved.categoryKey,
      toolKey: resolved.toolKey,
      paramValues: clonedParams,
      svg: output.svg,
      dxf: output.dxf,
      widthMm: output.widthMm,
      heightMm: output.heightMm,
      x: pos.x,
      y: pos.y,
      rotation: 0,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      locked: false,
      materialPresetId: activePreset?.id,
      materialPresetName: activePreset?.name,
    };

    lastSpawnedByAddButtonRef.current = null;
    commitCanvasItems((prev) => [...prev, newItem]);
    setNestingMetrics(null);
    setManualNestBaseline(null);
    selectedItemIdRef.current = newId;
    setSelectedItemId(newId);
    setSelectedItemIds([newId]);
    showWorkspaceToast(
      pos.hasCollision
        ? `تمت إضافة "${customImageTitle}" (اللوح ممتلئ تقريباً — يُنصح بتشغيل التعشيش التلقائي).`
        : `تمت إضافة "${customImageTitle}" إلى اللوح.`,
      'info'
    );

    if (
      Boolean(clonedParams.font) &&
      typeof document !== 'undefined' &&
      (document as any).fonts
    ) {
      const fontParam = String(clonedParams.font || 'ArefRuqaa-Bold.ttf');
      const spec = TopperAndHoopEngine.resolveFontSpec(fontParam);
      const sampleText = extractFontSampleText(clonedParams);
      let paramFingerprint = '';
      try {
        paramFingerprint = JSON.stringify(clonedParams);
      } catch {
        paramFingerprint = '';
      }
      Promise.allSettled([
        (document as any).fonts.ready,
        (document as any).fonts.load?.(`normal ${spec.weight} 48px ${spec.familyCss}`, sampleText),
        spec.style === 'italic'
          ? (document as any).fonts.load?.(`italic ${spec.weight} 48px ${spec.familyCss}`, sampleText)
          : Promise.resolve(),
      ]).then(() => {
        if (!paramFingerprint) return;
        const currentItem = canvasItemsRef.current.find((item) => item.id === newId);
        if (!currentItem) return;
        try {
          if (JSON.stringify(currentItem.paramValues || {}) !== paramFingerprint) {
            return;
          }
        } catch {
          return;
        }
        const refreshed = executeAxisLabEngine(resolved.toolKey, resolved.tool.engine, clonedParams);
        const nextList = canvasItemsRef.current.map((item) =>
          item.id === newId
            ? {
                ...item,
                svg: refreshed.svg,
                dxf: refreshed.dxf,
                widthMm: refreshed.widthMm,
                heightMm: refreshed.heightMm,
              }
            : item
        );
        canvasItemsRef.current = nextList;
        setCanvasItems(nextList);
      });
    }
  };

  const runEngineWithValues = (vals: Record<string, any>, pushHistory = true, allowCreate = true) => {
    if (hydrationGuardRef.current.isHydrating()) {
      // Strictly ignore any live auto-update / auto-generation during boot hydration
      return;
    }
    const liveItems = canvasItemsRef.current;
    const liveSelectedId = selectedItemIdRef.current;
    const targetItem =
      liveItems.find((i) => i.id === liveSelectedId) ||
      liveItems.find((i) => !i.locked) ||
      liveItems[0];
    if (!targetItem && !allowCreate) {
      // Live Auto-Update must NEVER spawn a ghost item on an empty/cleared canvas
      return;
    }
    const resolved = targetItem
      ? resolveToolForKey(targetItem.toolKey, targetItem.categoryKey)
      : resolveToolForKey(selectedToolKey, selectedCategoryKey);

    const output = executeAxisLabEngine(resolved.toolKey, resolved.tool.engine, vals);
    const activeId = targetItem ? targetItem.id : liveSelectedId || `item-${resolved.toolKey}`;
    const rootParentId = getRootOperationId(activeId);
    const activeIsDecomposed = isDecomposedPartId(activeId);
    const customImageTitle =
      vals.dxfFile?.name && resolved.toolKey === 'ExternalDxfTool'
        ? `DXF: ${String(vals.dxfFile.name).replace(/\.dxf$/i, '')}`
        : vals.imageFile?.name &&
          (resolved.toolKey === 'ImageTracerTool' || resolved.toolKey === 'WaveHalftone')
        ? `${resolved.tool.name} (${vals.imageFile.name})`
        : undefined;

    let updatedSelectionId: string | null = null;

    const updater = (prev: CanvasItem[]) => {
      // Collapse decomposed parts belonging ONLY to the active item's root operation ID.
      // Never delete sibling parts when editing a non-decomposed standalone item or duplicate.
      const matchingIndices: number[] = [];
      prev.forEach((it, index) => {
        if (it.locked) return;
        if (it.id === activeId) {
          matchingIndices.push(index);
          return;
        }
        if (
          activeIsDecomposed &&
          isDecomposedPartId(it.id) &&
          getRootOperationId(it.id) === rootParentId
        ) {
          matchingIndices.push(index);
        }
      });

      if (matchingIndices.length > 0) {
        const primaryIndex = matchingIndices[0];
        const primaryExisting = prev[primaryIndex];
        const wasDecomposed =
          matchingIndices.length > 1 || isDecomposedPartId(primaryExisting.id);
        const cleanId = wasDecomposed ? rootParentId : primaryExisting.id;
        const cleanBaseName = stripDecomposedPartLabel(
          primaryExisting.name || resolved.tool.name
        );

        const updatedItem: CanvasItem = {
          ...primaryExisting,
          id: cleanId,
          name: customImageTitle || cleanBaseName,
          categoryKey: resolved.categoryKey,
          toolKey: resolved.toolKey,
          paramValues: { ...vals },
          svg: output.svg,
          dxf: output.dxf,
          widthMm: output.widthMm,
          heightMm: output.heightMm,
          x: primaryExisting.x,
          y: primaryExisting.y,
          rotation: primaryExisting.rotation,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
          groupId: wasDecomposed ? undefined : primaryExisting.groupId,
          materialPresetId: primaryExisting.materialPresetId || activePreset?.id,
          materialPresetName: primaryExisting.materialPresetName || activePreset?.name,
        };

        updatedSelectionId = cleanId;
        const removeSet = new Set(matchingIndices);
        const nextList: CanvasItem[] = [];
        prev.forEach((it, index) => {
          if (index === primaryIndex) {
            nextList.push(updatedItem);
          } else if (!removeSet.has(index)) {
            nextList.push(it);
          }
        });
        return nextList;
      }

      if (!allowCreate) {
        // Strict separation: Live Auto-Update never appends a brand new item
        return prev;
      }

      const pos = findNonOverlappingSpawnPosition(
        prev,
        {
          widthMm: output.widthMm,
          heightMm: output.heightMm,
          rotation: 0,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
        },
        nestingConfig.sheetWidth,
        nestingConfig.sheetHeight,
        nestingConfig.sheetMargin ?? 10,
        nestingConfig.partSpacing ?? 10
      );

      const created: CanvasItem = {
        id: `item-${resolved.toolKey}-${Date.now()}`,
        name: customImageTitle || resolved.tool.name,
        categoryKey: resolved.categoryKey,
        toolKey: resolved.toolKey,
        paramValues: { ...vals },
        svg: output.svg,
        dxf: output.dxf,
        x: pos.x,
        y: pos.y,
        rotation: 0,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
        widthMm: output.widthMm,
        heightMm: output.heightMm,
        materialPresetId: activePreset?.id,
        materialPresetName: activePreset?.name,
      };
      updatedSelectionId = created.id;
      return [...prev, created];
    };

    if (pushHistory) {
      commitCanvasItems(updater);
    } else {
      const next = updater(canvasItemsRef.current);
      canvasItemsRef.current = next;
      setCanvasItems(next);
    }
    if (updatedSelectionId) {
      setSelectedItemId(updatedSelectionId);
      setSelectedItemIds([updatedSelectionId]);
    }
  };

  const handleResetDefaults = () => {
    const targetItem = canvasItems.find((i) => i.id === selectedItemId);
    const resolved = targetItem
      ? resolveToolForKey(targetItem.toolKey, targetItem.categoryKey)
      : resolveToolForKey(selectedToolKey, selectedCategoryKey);
    const defaults = buildDefaultParamsForTool(resolved.tool);
    setParamValues(defaults);
    runEngineWithValues(defaults);
  };

  // Helper: expand a list of item IDs to include all members of any shared groupId
  const expandWithGroupMembers = (items: CanvasItem[], seedIds: string[]): string[] => {
    const idSet = new Set(seedIds);
    const groupIds = new Set<string>();
    items.forEach((it) => {
      if (idSet.has(it.id) && it.groupId) {
        groupIds.add(it.groupId);
      }
    });
    if (groupIds.size > 0) {
      items.forEach((it) => {
        if (it.groupId && groupIds.has(it.groupId)) {
          idSet.add(it.id);
        }
      });
    }
    return Array.from(idSet);
  };

  const handleGroupSelected = () => {
    const liveItems = canvasItemsRef.current;
    const rawIds =
      selectedItemIds.length > 0
        ? selectedItemIds
        : selectedItemId
        ? [selectedItemId]
        : [];
    const targetIds = expandWithGroupMembers(liveItems, rawIds);
    if (targetIds.length < 2) return;
    const newGroupId = createUniqueItemId('grp');
    commitCanvasItems((prev) =>
      prev.map((item) =>
        targetIds.includes(item.id) ? { ...item, groupId: newGroupId } : item
      )
    );
    setSelectedItemIds(targetIds);
  };

  const handleUngroupSelected = (e?: React.MouseEvent | KeyboardEvent) => {
    if (e) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
    }
    const liveItems = canvasItemsRef.current;
    const rawIds =
      selectedItemIds.length > 0
        ? selectedItemIds
        : selectedItemId
        ? [selectedItemId]
        : liveItems[0]
        ? [liveItems[0].id]
        : [];
    const targetIds = expandWithGroupMembers(liveItems, rawIds);
    if (targetIds.length === 0) return;

    let didUngroup = false;
    const nextSelectionIds: string[] = [];

    commitCanvasItems((prev) => {
      const nextItems: typeof prev = [];
      for (const item of prev) {
        if (!targetIds.includes(item.id)) {
          nextItems.push(item);
          continue;
        }
        // أ. استخراج القطع المفردة من مجموعة الصندوق المولد (مع إبقاء الوجه ونصه الداخلي معاً)
        const decomposedParts = decomposeItemIntoIndividualParts(item);
        if (decomposedParts.length > 1) {
          didUngroup = true;
          __axisLabItemIdSeq += 1;
          const uniqueStamp = Date.now() * 1000 + (__axisLabItemIdSeq % 1000);
          const cleanBaseId = getRootOperationId(item.id);
          const extracted = decomposedParts.map((part, idx) => ({
            ...part,
            id: `${cleanBaseId}_part_${idx + 1}_${uniqueStamp}`,
            paramValues: cloneParamValues(part.paramValues ?? item.paramValues),
            groupId: undefined,
            locked: false,
            flipX: part.flipX ?? item.flipX ?? false,
            flipY: part.flipY ?? item.flipY ?? false,
          }));
          // ب. إزالة المجموعة الأم وإضافة القطع المستخرجة كعناصر مستقلة قابلة للتحديد
          nextItems.push(...extracted);
          extracted.forEach((ext) => nextSelectionIds.push(ext.id));
        } else if (item.groupId) {
          didUngroup = true;
          const ungroupedItem = { ...item, groupId: undefined };
          nextItems.push(ungroupedItem);
          nextSelectionIds.push(ungroupedItem.id);
        } else {
          nextItems.push(item);
          nextSelectionIds.push(item.id);
        }
      }
      return didUngroup ? nextItems : prev;
    });

    // د. إعادة تعيين التحديد للعناصر المفككة فوراً دون فقدان التحديد أو وميض الشاشة
    if (nextSelectionIds.length > 0) {
      selectedItemIdRef.current = nextSelectionIds[0];
      setSelectedItemIds(nextSelectionIds);
      setSelectedItemId(nextSelectionIds[0]);
    }
  };

  const handleLockSelected = () => {
    const liveItems = canvasItemsRef.current;
    const rawIds =
      selectedItemIds.length > 0
        ? selectedItemIds
        : selectedItemId
        ? [selectedItemId]
        : [];
    const targetIds = expandWithGroupMembers(liveItems, rawIds).filter((id) => {
      const found = liveItems.find((it) => it.id === id);
      return found && !found.locked;
    });
    if (targetIds.length === 0) return;

    const targetSet = new Set(targetIds);
    const next = liveItems.map((item) =>
      targetSet.has(item.id) ? { ...item, locked: true } : item
    );
    const nextUnlocked = next.find((item) => !item.locked);
    commitCanvasItems(next);
    setSelectedItemId(nextUnlocked ? nextUnlocked.id : null);
    setSelectedItemIds(nextUnlocked ? [nextUnlocked.id] : []);
  };

  const handleUnlockAll = () => {
    const liveItems = canvasItemsRef.current;
    const lockedIds = liveItems.filter((it) => it.locked).map((it) => it.id);
    if (lockedIds.length === 0) return;
    commitCanvasItems((prev) =>
      prev.map((item) => (item.locked ? { ...item, locked: false } : item))
    );
    setSelectedItemIds(lockedIds);
    setSelectedItemId(lockedIds[0]);
  };

  const handleUnlockItem = (itemId: string) => {
    const liveItems = canvasItemsRef.current;
    const targetIds = expandWithGroupMembers(liveItems, [itemId]);
    const targetSet = new Set(targetIds);
    commitCanvasItems((prev) =>
      prev.map((item) =>
        targetSet.has(item.id) ? { ...item, locked: false } : item
      )
    );
    setSelectedItemIds(targetIds);
    setSelectedItemId(itemId);
  };

  // InteractiveViewer Controls
  const handleDuplicateSelected = (customOffsetMm?: number) => {
    const liveItems = canvasItemsRef.current;
    if (liveItems.length === 0) return;

    const liveSelectedId = selectedItemIdRef.current;
    const rawIds =
      selectedItemIds.length > 0
        ? selectedItemIds.filter((id) => liveItems.some((it) => it.id === id))
        : liveSelectedId && liveItems.some((it) => it.id === liveSelectedId)
        ? [liveSelectedId]
        : [liveItems[0].id];

    const expandedIds = expandWithGroupMembers(liveItems, rawIds);
    const selectedEntries = liveItems.filter((i) => expandedIds.includes(i.id));
    const targets = selectedEntries.filter((i) => !i.locked);

    if (targets.length === 0) {
      if (selectedEntries.length > 0) {
        showWorkspaceToast('القطعة المحددة مقفلة — قم بفك القفل أولاً لتكرارها.', 'error');
      }
      return;
    }

    const gapMm = Math.max(
      1,
      Number(customOffsetMm ?? duplicateOffsetMm ?? nestingConfig.partSpacing) || 5
    );
    const placement = findNonOverlappingSpawnClusterOffset(
      liveItems,
      targets,
      nestingConfig.sheetWidth,
      nestingConfig.sheetHeight,
      nestingConfig.sheetMargin ?? 5,
      gapMm,
      false
    );

    const existingNames = new Set(liveItems.map((it) => String(it.name || '')));
    const groupMap = new Map<string, string>();
    targets.forEach((t) => {
      if (t.groupId && !groupMap.has(t.groupId)) {
        groupMap.set(t.groupId, createUniqueItemId('grp'));
      }
    });

    const clones: CanvasItem[] = targets.map((target) => {
      const copyName = formatDuplicateName(target.name, existingNames);
      existingNames.add(copyName);
      const cloneToolPrefix = `item-${target.toolKey || 'copy'}`;
      const partMatch = String(target.id || '').match(/(_part_\d+(?:_\d+)?)$/);
      const cloneId = partMatch
        ? `${createUniqueItemId(cloneToolPrefix)}${partMatch[1]}`
        : createUniqueItemId(cloneToolPrefix);
      return {
        ...target,
        id: cloneId,
        name: copyName,
        paramValues: cloneParamValues(target.paramValues),
        x: Math.round((target.x + placement.dx) * 10) / 10,
        y: Math.round((target.y + placement.dy) * 10) / 10,
        rotation: Number(target.rotation) || 0,
        scale: Number(target.scale) || 1,
        scaleX: Number(target.scaleX ?? target.scale) || 1,
        scaleY: Number(target.scaleY ?? target.scale) || 1,
        flipX: Boolean(target.flipX),
        flipY: Boolean(target.flipY),
        locked: false,
        groupId: target.groupId ? groupMap.get(target.groupId) : undefined,
      };
    });

    commitCanvasItems((prev) => [...prev, ...clones]);
    setNestingMetrics(null);
    setManualNestBaseline(null);
    const lastClone = clones[clones.length - 1];
    selectedItemIdRef.current = lastClone.id;
    setSelectedItemId(lastClone.id);
    setSelectedItemIds(clones.map((c) => c.id));
    if (placement.hasCollision) {
      showWorkspaceToast(
        `تم تكرار ${clones.length} قطعة (اللوح مزدحم — استخدم التعشيش التلقائي لإعادة الترتيب).`,
        'info'
      );
    } else {
      showWorkspaceToast(
        clones.length === 1
          ? `تم تكرار "${clones[0].name}".`
          : `تم تكرار ${clones.length} قطع دون تداخل.`,
        'info'
      );
    }
  };

  const handleRotateSelected90 = () => {
    const rawIds = selectedItemIds.length > 0 ? selectedItemIds : selectedItemId ? [selectedItemId] : [];
    if (rawIds.length === 0) return;
    commitCanvasItems((prev) => {
      const activeIds = expandWithGroupMembers(prev, rawIds);
      const targets = prev.filter((it) => activeIds.includes(it.id) && !it.locked);
      if (targets.length === 0) return prev;
      const unlockedTargetIds = new Set(targets.map((t) => t.id));

      if (targets.length === 1) {
        return prev.map((item) =>
          item.id === targets[0].id ? { ...item, rotation: (item.rotation + 90) % 360 } : item
        );
      }

      // Rotate multiple/grouped items together around their collective center pivot
      const groupCx = targets.reduce((sum, it) => sum + it.x, 0) / targets.length;
      const groupCy = targets.reduce((sum, it) => sum + it.y, 0) / targets.length;

      return prev.map((item) => {
        if (!unlockedTargetIds.has(item.id)) return item;
        const dx = item.x - groupCx;
        const dy = item.y - groupCy;
        return {
          ...item,
          x: Math.round(groupCx - dy),
          y: Math.round(groupCy + dx),
          rotation: (item.rotation + 90) % 360,
        };
      });
    });
  };

  const handleMirrorSelectedHorizontal = () => {
    const rawIds =
      selectedItemIds.length > 0
        ? selectedItemIds
        : selectedItemId
        ? [selectedItemId]
        : canvasItems[0]
        ? [canvasItems[0].id]
        : [];
    if (rawIds.length === 0) return;
    commitCanvasItems((prev) => {
      const activeIds = expandWithGroupMembers(prev, rawIds);
      const targets = prev.filter((it) => activeIds.includes(it.id) && !it.locked);
      if (targets.length === 0) return prev;
      const unlockedTargetIds = new Set(targets.map((t) => t.id));

      const groupCx = targets.reduce((sum, it) => sum + it.x, 0) / targets.length;

      return prev.map((item) => {
        if (!unlockedTargetIds.has(item.id)) return item;
        return {
          ...item,
          x: targets.length > 1 ? Math.round(2 * groupCx - item.x) : item.x,
          flipX: !item.flipX,
        };
      });
    });
  };

  const handleMirrorSelectedVertical = () => {
    const rawIds =
      selectedItemIds.length > 0
        ? selectedItemIds
        : selectedItemId
        ? [selectedItemId]
        : canvasItems[0]
        ? [canvasItems[0].id]
        : [];
    if (rawIds.length === 0) return;
    commitCanvasItems((prev) => {
      const activeIds = expandWithGroupMembers(prev, rawIds);
      const targets = prev.filter((it) => activeIds.includes(it.id) && !it.locked);
      if (targets.length === 0) return prev;
      const unlockedTargetIds = new Set(targets.map((t) => t.id));

      const groupCy = targets.reduce((sum, it) => sum + it.y, 0) / targets.length;

      return prev.map((item) => {
        if (!unlockedTargetIds.has(item.id)) return item;
        return {
          ...item,
          y: targets.length > 1 ? Math.round(2 * groupCy - item.y) : item.y,
          flipY: !item.flipY,
        };
      });
    });
  };

  const handleScaleSelected = (
    newScaleRaw: number,
    axisOverride?: 'uniform' | 'x' | 'y'
  ) => {
    if (!Number.isFinite(newScaleRaw)) return;
    const clampedScale = Math.round(Math.max(0.1, Math.min(5.0, newScaleRaw)) * 100) / 100;
    const mode: 'uniform' | 'x' | 'y' =
      axisOverride ?? (aspectRatioLocked ? 'uniform' : activeScaleAxis);

    const rawIds =
      selectedItemIds.length > 0
        ? selectedItemIds
        : selectedItemId
        ? [selectedItemId]
        : canvasItems[0]
        ? [canvasItems[0].id]
        : [];
    if (rawIds.length === 0) return;
    commitCanvasItems((prev) => {
      const activeIds = expandWithGroupMembers(prev, rawIds);
      const targets = prev.filter((it) => activeIds.includes(it.id) && !it.locked);
      if (targets.length === 0) return prev;
      const unlockedTargetIds = new Set(targets.map((t) => t.id));

      const groupCx = targets.reduce((sum, it) => sum + it.x, 0) / targets.length;
      const groupCy = targets.reduce((sum, it) => sum + it.y, 0) / targets.length;

      return prev.map((item) => {
        if (!unlockedTargetIds.has(item.id)) return item;
        const oldScaleX = item.scaleX ?? item.scale ?? 1;
        const oldScaleY = item.scaleY ?? item.scale ?? 1;

        if (mode === 'uniform') {
          const oldUniform = item.scale || 1;
          const ratio = oldUniform > 0 ? clampedScale / oldUniform : 1;
          return {
            ...item,
            x: targets.length > 1 ? Math.round(groupCx + (item.x - groupCx) * ratio) : item.x,
            y: targets.length > 1 ? Math.round(groupCy + (item.y - groupCy) * ratio) : item.y,
            scale: clampedScale,
            scaleX: clampedScale,
            scaleY: clampedScale,
          };
        }

        if (mode === 'x') {
          const ratioX = oldScaleX > 0 ? clampedScale / oldScaleX : 1;
          return {
            ...item,
            x: targets.length > 1 ? Math.round(groupCx + (item.x - groupCx) * ratioX) : item.x,
            scaleX: clampedScale,
            scaleY: oldScaleY,
          };
        }

        const ratioY = oldScaleY > 0 ? clampedScale / oldScaleY : 1;
        return {
          ...item,
          y: targets.length > 1 ? Math.round(groupCy + (item.y - groupCy) * ratioY) : item.y,
          scaleX: oldScaleX,
          scaleY: clampedScale,
        };
      });
    });
  };

  const handleResetScaleSelected = () => {
    const rawIds =
      selectedItemIds.length > 0
        ? selectedItemIds
        : selectedItemId
        ? [selectedItemId]
        : canvasItems[0]
        ? [canvasItems[0].id]
        : [];
    if (rawIds.length === 0) return;
    commitCanvasItems((prev) => {
      const activeIds = expandWithGroupMembers(prev, rawIds);
      return prev.map((item) =>
        activeIds.includes(item.id) && !item.locked
          ? { ...item, scale: 1, scaleX: 1, scaleY: 1 }
          : item
      );
    });
  };

  // Direct Millimeter Dimension Editor (supports Smart Parametric CAD Regeneration & Free/Locked Scale)
  const handleSetActiveDimensionMm = (axis: 'w' | 'h', targetMmRaw: number) => {
    if (!Number.isFinite(targetMmRaw) || targetMmRaw < 10) return;
    const targetMm = Math.max(15, Math.min(2000, Math.round(targetMmRaw * 10) / 10));
    const targetItem = canvasItems.find((i) => i.id === selectedItemId) || canvasItems[0];
    if (!targetItem || targetItem.locked) return;

    const isRot90 = Math.abs(targetItem.rotation % 180) === 90;
    const localAxis: 'x' | 'y' = isRot90 ? (axis === 'w' ? 'y' : 'x') : axis === 'w' ? 'x' : 'y';

    const resolved = resolveToolForKey(targetItem.toolKey, targetItem.categoryKey);
    const activeTool = resolved?.tool || currentTool;
    const itemParams =
      targetItem.paramValues && Object.keys(targetItem.paramValues).length > 0
        ? targetItem.paramValues
        : paramValues;

    const canRegenerateParametric =
      parametricResizeMode &&
      activeTool.params.some((p) => p.id === 'width' || p.id === 'height' || p.id === 'diameter');

    if (canRegenerateParametric) {
      const nextParams = { ...itemParams };
      const curW = Math.max(15, Number(nextParams.width ?? nextParams.diameter ?? targetItem.widthMm));
      const curH = Math.max(15, Number(nextParams.height ?? nextParams.diameter ?? targetItem.heightMm));

      if ('diameter' in nextParams && !('width' in nextParams)) {
        nextParams.diameter = Math.round(targetMm);
      } else if (localAxis === 'x') {
        nextParams.width = Math.round(targetMm);
        if (aspectRatioLocked && 'height' in nextParams) {
          nextParams.height = Math.max(15, Math.round(curH * (targetMm / curW)));
        }
      } else {
        nextParams.height = Math.round(targetMm);
        if (aspectRatioLocked && 'width' in nextParams) {
          nextParams.width = Math.max(15, Math.round(curW * (targetMm / curH)));
        }
      }

      setParamValues(nextParams);
      runEngineWithValues(nextParams, true);
      return;
    }

    const baseMm = localAxis === 'x' ? targetItem.widthMm : targetItem.heightMm;
    if (baseMm <= 0) return;
    const newAxisScale = Math.max(0.1, Math.min(8.0, Number((targetMm / baseMm).toFixed(3))));
    handleScaleSelected(newAxisScale, aspectRatioLocked ? 'uniform' : localAxis);
  };

  const handleSwapActiveDimensionsMm = () => {
    const targetItem = canvasItems.find((i) => i.id === selectedItemId) || canvasItems[0];
    if (!targetItem || targetItem.locked) return;
    const itemParams =
      targetItem.paramValues && Object.keys(targetItem.paramValues).length > 0
        ? targetItem.paramValues
        : paramValues;
    if (
      parametricResizeMode &&
      'width' in itemParams &&
      'height' in itemParams
    ) {
      const nextParams = {
        ...itemParams,
        width: itemParams.height,
        height: itemParams.width,
      };
      setParamValues(nextParams);
      runEngineWithValues(nextParams);
      return;
    }
    handleRotateSelected90();
  };

  const handleDeleteSelected = () => {
    const liveItems = canvasItemsRef.current;
    const rawIds = selectedItemIds.length > 0 ? selectedItemIds : selectedItemId ? [selectedItemId] : [];
    if (rawIds.length === 0) return;
    const activeIds = expandWithGroupMembers(liveItems, rawIds);
    const activeSet = new Set(activeIds);
    const filtered = liveItems.filter((item) => !activeSet.has(item.id) || item.locked);
    if (filtered.length === liveItems.length) return;
    const fallbackId = filtered.find((it) => !it.locked)?.id || null;
    commitCanvasItems(filtered);
    setNestingMetrics(null);
    setManualNestBaseline(null);
    selectedItemIdRef.current = fallbackId;
    setSelectedItemId(fallbackId);
    setSelectedItemIds(fallbackId ? [fallbackId] : []);
  };

  // Quick Align & Distribute Engine for Multiple Canvas Items
  type QuickAlignMode =
    | 'align-left'
    | 'align-center'
    | 'align-right'
    | 'align-top'
    | 'align-middle'
    | 'align-bottom'
    | 'align-origin'
    | 'distribute-h'
    | 'distribute-v'
    | 'distribute-grid';

  const getItemVisualBox = (item: CanvasItem) => {
    const scalePx = getCanvasPixelsPerMm(nestingConfig.sheetWidth, nestingConfig.sheetHeight);
    const sx = item.scaleX ?? item.scale ?? 1;
    const sy = item.scaleY ?? item.scale ?? 1;
    const baseW = Math.max(2, item.widthMm * scalePx) * sx;
    const baseH = Math.max(2, item.heightMm * scalePx) * sy;
    const rad = ((item.rotation || 0) * Math.PI) / 180;
    const cosA = Math.abs(Math.cos(rad));
    const sinA = Math.abs(Math.sin(rad));
    const w = Math.max(2, baseW * cosA + baseH * sinA);
    const h = Math.max(2, baseW * sinA + baseH * cosA);
    const halfW = w / 2;
    const halfH = h / 2;
    return {
      w,
      h,
      halfW,
      halfH,
      left: item.x - halfW,
      right: item.x + halfW,
      top: item.y - halfH,
      bottom: item.y + halfH,
    };
  };

  const handleQuickAlign = (mode: QuickAlignMode) => {
    if (canvasItems.length === 0) return;

    // If 2+ items are explicitly selected, align those; otherwise align all unlocked items on the canvas
    const targetIds = (
      selectedItemIds.length >= 2
        ? selectedItemIds
        : canvasItems.filter((i) => !i.locked).map((i) => i.id)
    ).filter((id) => !canvasItems.find((ci) => ci.id === id)?.locked);

    setSelectedItemIds(targetIds);
    setQuickAlignOpen(false);

    const scalePx = getCanvasPixelsPerMm(nestingConfig.sheetWidth, nestingConfig.sheetHeight);
    const sheetHalfW = Math.round((nestingConfig.sheetWidth * scalePx) / 2);
    const sheetHalfH = Math.round((nestingConfig.sheetHeight * scalePx) / 2);
    const marginPx = Math.round(nestingConfig.sheetMargin * scalePx);

    commitCanvasItems((prev) => {
      const targets = prev.filter((item) => targetIds.includes(item.id) && !item.locked);
      if (targets.length === 0) return prev;

      // Single item: align relative to its active Material Sheet bounds (bottom-left (0,0) aware)
      if (targets.length === 1) {
        const single = targets[0];
        const box = getItemVisualBox(single);
        const sheetGapPx = MULTI_SHEET_GAP_MM * scalePx;
        const sheetWidthPxLocal = nestingConfig.sheetWidth * scalePx;
        const sheetStridePx = sheetWidthPxLocal + sheetGapPx;
        const sheetIdx = Math.max(0, Math.floor((single.x + sheetHalfW + sheetGapPx * 0.5) / Math.max(1, sheetStridePx)));
        const sheetLeftPx = -sheetHalfW + sheetIdx * sheetStridePx;
        const sheetRightPx = sheetLeftPx + sheetWidthPxLocal;
        const sheetCenterXPx = sheetLeftPx + sheetHalfW;
        let nx = single.x;
        let ny = single.y;
        if (mode === 'align-origin') {
          nx = sheetLeftPx + marginPx + box.halfW;
          ny = sheetHalfH - marginPx - box.halfH;
        } else {
          if (mode === 'align-left') nx = sheetLeftPx + marginPx + box.halfW;
          else if (mode === 'align-center' || mode === 'distribute-h' || mode === 'distribute-grid') nx = sheetCenterXPx;
          else if (mode === 'align-right') nx = sheetRightPx - marginPx - box.halfW;
          if (mode === 'align-top') ny = -sheetHalfH + marginPx + box.halfH;
          else if (mode === 'align-middle' || mode === 'distribute-v' || mode === 'distribute-grid') ny = 0;
          else if (mode === 'align-bottom') ny = sheetHalfH - marginPx - box.halfH;
        }

        return prev.map((it) =>
          it.id === single.id ? { ...it, x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) } : it
        );
      }

      // Multiple items: compute group bounding box
      const boxes = new Map(targets.map((it) => [it.id, getItemVisualBox(it)]));
      const minLeft = Math.min(...targets.map((it) => boxes.get(it.id)!.left));
      const maxRight = Math.max(...targets.map((it) => boxes.get(it.id)!.right));
      const minTop = Math.min(...targets.map((it) => boxes.get(it.id)!.top));
      const maxBottom = Math.max(...targets.map((it) => boxes.get(it.id)!.bottom));
      const groupCenterX = (minLeft + maxRight) / 2;
      const groupCenterY = (minTop + maxBottom) / 2;

      const updatedPositions = new Map<string, { x: number; y: number }>();

      if (mode === 'align-origin') {
        const sheetGapPx = MULTI_SHEET_GAP_MM * scalePx;
        const sheetStridePx = nestingConfig.sheetWidth * scalePx + sheetGapPx;
        const sheetIdx = Math.max(0, Math.floor((groupCenterX + sheetHalfW + sheetGapPx * 0.5) / Math.max(1, sheetStridePx)));
        const originTargetX = -sheetHalfW + sheetIdx * sheetStridePx + marginPx;
        const originTargetY = sheetHalfH - marginPx;
        const dx = originTargetX - minLeft;
        const dy = originTargetY - maxBottom;
        targets.forEach((it) => {
          updatedPositions.set(it.id, { x: Number((it.x + dx).toFixed(2)), y: Number((it.y + dy).toFixed(2)) });
        });
      } else if (mode === 'align-left') {
        targets.forEach((it) => {
          const b = boxes.get(it.id)!;
          updatedPositions.set(it.id, { x: Number((minLeft + b.halfW).toFixed(2)), y: it.y });
        });
      } else if (mode === 'align-center') {
        targets.forEach((it) => {
          updatedPositions.set(it.id, { x: Number(groupCenterX.toFixed(2)), y: it.y });
        });
      } else if (mode === 'align-right') {
        targets.forEach((it) => {
          const b = boxes.get(it.id)!;
          updatedPositions.set(it.id, { x: Number((maxRight - b.halfW).toFixed(2)), y: it.y });
        });
      } else if (mode === 'align-top') {
        targets.forEach((it) => {
          const b = boxes.get(it.id)!;
          updatedPositions.set(it.id, { x: it.x, y: Number((minTop + b.halfH).toFixed(2)) });
        });
      } else if (mode === 'align-middle') {
        targets.forEach((it) => {
          updatedPositions.set(it.id, { x: it.x, y: Number(groupCenterY.toFixed(2)) });
        });
      } else if (mode === 'align-bottom') {
        targets.forEach((it) => {
          const b = boxes.get(it.id)!;
          updatedPositions.set(it.id, { x: it.x, y: Number((maxBottom - b.halfH).toFixed(2)) });
        });
      } else if (mode === 'distribute-h') {
        const sorted = [...targets].sort((a, b) => a.x - b.x || a.id.localeCompare(b.id));
        const totalWidths = sorted.reduce((acc, it) => acc + boxes.get(it.id)!.w, 0);
        const currentSpan = maxRight - minLeft;
        const minGap = Math.max(16, Math.round(nestingConfig.partSpacing * scalePx * 2));
        const effectiveSpan = Math.max(currentSpan, totalWidths + minGap * (sorted.length - 1));
        const gap = (effectiveSpan - totalWidths) / (sorted.length - 1);
        let cursorLeft = groupCenterX - effectiveSpan / 2;

        sorted.forEach((it) => {
          const b = boxes.get(it.id)!;
          const cx = cursorLeft + b.halfW;
          updatedPositions.set(it.id, { x: Number(cx.toFixed(2)), y: it.y });
          cursorLeft += b.w + gap;
        });
      } else if (mode === 'distribute-v') {
        const sorted = [...targets].sort((a, b) => b.y - a.y || a.id.localeCompare(b.id));
        const totalHeights = sorted.reduce((acc, it) => acc + boxes.get(it.id)!.h, 0);
        const currentSpan = maxBottom - minTop;
        const minGap = Math.max(16, Math.round(nestingConfig.partSpacing * scalePx * 2));
        const effectiveSpan = Math.max(currentSpan, totalHeights + minGap * (sorted.length - 1));
        const gap = (effectiveSpan - totalHeights) / (sorted.length - 1);
        let cursorBottom = groupCenterY + effectiveSpan / 2;

        sorted.forEach((it) => {
          const b = boxes.get(it.id)!;
          const cy = cursorBottom - b.halfH;
          updatedPositions.set(it.id, { x: it.x, y: Number(cy.toFixed(2)) });
          cursorBottom -= b.h + gap;
        });
      } else if (mode === 'distribute-grid') {
        const cols = Math.ceil(Math.sqrt(targets.length));
        const maxW = Math.max(...targets.map((it) => boxes.get(it.id)!.w));
        const maxH = Math.max(...targets.map((it) => boxes.get(it.id)!.h));
        const gap = Math.max(20, Math.round(nestingConfig.partSpacing * scalePx * 3));
        const cellW = maxW + gap;
        const cellH = maxH + gap;
        const sheetGapPx = MULTI_SHEET_GAP_MM * scalePx;
        const sheetStridePx = nestingConfig.sheetWidth * scalePx + sheetGapPx;
        const sheetIdx = Math.max(0, Math.floor((groupCenterX + sheetHalfW + sheetGapPx * 0.5) / Math.max(1, sheetStridePx)));
        const startX = -sheetHalfW + sheetIdx * sheetStridePx + marginPx + maxW / 2;
        const startY = sheetHalfH - marginPx - maxH / 2;

        targets.forEach((it, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          updatedPositions.set(it.id, {
            x: Number((startX + col * cellW).toFixed(2)),
            y: Number((startY - row * cellH).toFixed(2)),
          });
        });
      }

      return prev.map((it) => {
        const nextPos = updatedPositions.get(it.id);
        return nextPos ? { ...it, x: nextPos.x, y: nextPos.y } : it;
      });
    });
  };

  const convertSvgTextToPureOutlines = (rawSvg: string): string => {
    const outlined = convertToOutlines(rawSvg, { preserveTextFill: false });
    let processed = outlined
      .replace(/fill:\s*#121212\s*;?/gi, 'fill: none;')
      .replace(
        /stroke-opacity="0\.01"/g,
        'stroke-opacity="1" fill="none" fill-rule="evenodd" clip-rule="evenodd"'
      );

    if (!/fill-rule="evenodd"/i.test(processed)) {
      processed = processed.replace(/<svg\b/i, '<svg fill-rule="evenodd"');
    }
    return processed;
  };

  const buildCombinedSVG = (): string => {
    const sheetW = Number(nestingConfig.sheetWidth) || 600;
    const sheetH = Number(nestingConfig.sheetHeight) || 400;
    const scalePx = getCanvasPixelsPerMm(sheetW, sheetH);
    const matHeader = activePreset
      ? `<!-- AxisLab Material Preset: ${activePreset.name} (${activePreset.category}) | Thickness: ${activePreset.thickness}mm | Kerf: ${activePreset.kerf}mm | Laser Power: ${activePreset.power}% | Speed: ${activePreset.speed}mm/s | Sheet: ${sheetW}x${sheetH}mm -->\n`
      : '';
    if (canvasItems.length === 0) {
      return `${matHeader}<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheetW} ${sheetH}" width="${sheetW}mm" height="${sheetH}mm" fill-rule="evenodd"></svg>`;
    }
    if (
      canvasItems.length === 1 &&
      canvasItems[0].rotation === 0 &&
      Math.abs(canvasItems[0].x) < 0.01 &&
      Math.abs(canvasItems[0].y) < 0.01 &&
      Math.abs((canvasItems[0].scaleX ?? canvasItems[0].scale ?? 1) - 1) < 0.001 &&
      Math.abs((canvasItems[0].scaleY ?? canvasItems[0].scale ?? 1) - 1) < 0.001 &&
      !canvasItems[0].flipX &&
      !canvasItems[0].flipY
    ) {
      const singleSvg = applySvgGradientWithLaserStroke(
        convertSvgTextToPureOutlines(canvasItems[0].svg),
        canvasItems[0].paramValues,
        canvasItems[0].id
      );
      return `${matHeader}${singleSvg}`;
    }
    const groups = canvasItems
      .map((item) => {
        const cleanSvg = applySvgGradientWithLaserStroke(
          convertSvgTextToPureOutlines(item.svg),
          item.paramValues,
          item.id
        );
        const vbMatch = cleanSvg.match(/viewBox="\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)\s*"/i);
        const vbCx = vbMatch ? parseFloat(vbMatch[1]) + parseFloat(vbMatch[3]) / 2 : 0;
        const vbCy = vbMatch ? parseFloat(vbMatch[2]) + parseFloat(vbMatch[4]) / 2 : 0;

        const inner = cleanSvg
          .replace(/<svg[^>]*>/i, '')
          .replace(/<\/svg>/i, '');
        const xMm = Number((item.x / scalePx).toFixed(3));
        const yMm = Number((item.y / scalePx).toFixed(3));
        const itemScaleX = item.scaleX ?? item.scale ?? 1;
        const itemScaleY = item.scaleY ?? item.scale ?? 1;
        const sx = Number((itemScaleX * (item.flipX ? -1 : 1)).toFixed(4));
        const sy = Number((itemScaleY * (item.flipY ? -1 : 1)).toFixed(4));
        const centerShift =
          Math.abs(vbCx) > 0.001 || Math.abs(vbCy) > 0.001
            ? ` translate(${(-vbCx).toFixed(3)}, ${(-vbCy).toFixed(3)})`
            : '';
        return `<g id="${item.id}" fill-rule="evenodd" transform="translate(${xMm}, ${yMm}) rotate(${item.rotation}) scale(${sx}, ${sy})${centerShift}">${inner}</g>`;
      })
      .join('\n');
    const sheetPitch = sheetW + 60;
    let maxSvgX = sheetW / 2;
    let minSvgX = -sheetW / 2;
    for (const item of canvasItems) {
      const cx = (Number(item.x) || 0) / scalePx;
      if (cx > sheetW / 2 + 1) {
        const sIdx = Math.max(0, Math.round(cx / sheetPitch));
        maxSvgX = Math.max(maxSvgX, sIdx * sheetPitch + sheetW / 2);
      } else if (cx < -sheetW / 2 - 1) {
        const sIdx = Math.round(cx / sheetPitch);
        minSvgX = Math.min(minSvgX, sIdx * sheetPitch - sheetW / 2);
      }
    }
    const vbW = maxSvgX - minSvgX;
    return `${matHeader}<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minSvgX} ${-sheetH / 2} ${vbW} ${sheetH}" width="${vbW}mm" height="${sheetH}mm" fill-rule="evenodd">\n${groups}\n</svg>`;
  };

  const resolveItemMaterialPreset = (item?: CanvasItem | null): MaterialPreset | null => {
    if (item?.materialPresetId) {
      const matched = materialPresets.find((p) => p.id === item.materialPresetId);
      if (matched) return matched;
    }
    return activePreset || materialPresets[0] || null;
  };

  const buildCombinedMultiLayerDXF = (overrideItems?: CanvasItem[]) => {
    const scalePx = getCanvasPixelsPerMm(nestingConfig.sheetWidth, nestingConfig.sheetHeight);
    const targetItems = overrideItems
      ? overrideItems
      : dxfExportSelectedOnly && selectedItemIds.length > 0
      ? canvasItems.filter((i) => selectedItemIds.includes(i.id))
      : canvasItems;

    interface DxfRawPolyline {
      layer: string;
      points: [number, number][];
      closed: boolean;
    }

    interface AffineMatrix2D {
      a: number;
      b: number;
      c: number;
      d: number;
      tx: number;
      ty: number;
    }

    /**
     * Multiply two 2D affine transformation matrices: M = A * B
     * [ a  c  tx ]
     * [ b  d  ty ]
     * [ 0  0  1  ]
     */
    const multiplyAffineMatrices = (m1: AffineMatrix2D, m2: AffineMatrix2D): AffineMatrix2D => ({
      a: m1.a * m2.a + m1.c * m2.b,
      b: m1.b * m2.a + m1.d * m2.b,
      c: m1.a * m2.c + m1.c * m2.d,
      d: m1.b * m2.c + m1.d * m2.d,
      tx: m1.a * m2.tx + m1.c * m2.ty + m1.tx,
      ty: m1.b * m2.tx + m1.d * m2.ty + m1.ty,
    });

    const IDENTITY_AFFINE_MATRIX_2D: AffineMatrix2D = {
      a: 1,
      b: 0,
      c: 0,
      d: 1,
      tx: 0,
      ty: 0,
    };

    const SINGULAR_DETERMINANT_EPSILON = 1e-8;
    const CARDINAL_ANGLE_SNAP_EPSILON_DEG = 1e-3;

    /**
     * Normalize any rotation angle in degrees into [0, 360) and snap near-cardinal angles
     * (0°, 90°, 180°, 270°, 360°) to exact orthogonal values for 90-degree rotation consistency.
     */
    const normalizeCardinalRotationDeg = (rawDeg: number): number => {
      if (!Number.isFinite(rawDeg)) return 0;
      const wrapped = ((rawDeg % 360) + 360) % 360;
      if (Math.abs(wrapped) < CARDINAL_ANGLE_SNAP_EPSILON_DEG || Math.abs(wrapped - 360) < CARDINAL_ANGLE_SNAP_EPSILON_DEG) {
        return 0;
      }
      if (Math.abs(wrapped - 90) < CARDINAL_ANGLE_SNAP_EPSILON_DEG) return 90;
      if (Math.abs(wrapped - 180) < CARDINAL_ANGLE_SNAP_EPSILON_DEG) return 180;
      if (Math.abs(wrapped - 270) < CARDINAL_ANGLE_SNAP_EPSILON_DEG) return 270;
      return wrapped;
    };

    /**
     * Build a normalized 2D affine transformation matrix combining local pivot centering,
     * non-uniform scale, reflection/flip, and exact cardinal rotation.
     * Logs a diagnostic warning when non-finite parameters are passed and falls back to
     * the identity matrix if rotation or scale parameters yield a singular transformation.
     */
    const createItemAffineMatrix2D = (params: {
      pivotX: number;
      pivotY: number;
      scaleX: number;
      scaleY: number;
      flipX: boolean;
      flipY: boolean;
      rotationDeg: number;
      translateX?: number;
      translateY?: number;
    }): AffineMatrix2D => {
      const rawPivotX = Number(params.pivotX);
      const rawPivotY = Number(params.pivotY);
      const rawScaleX = Number(params.scaleX);
      const rawScaleY = Number(params.scaleY);
      const rawRotationDeg = Number(params.rotationDeg);
      const rawTranslateX = params.translateX !== undefined ? Number(params.translateX) : 0;
      const rawTranslateY = params.translateY !== undefined ? Number(params.translateY) : 0;

      const hasNonFiniteInput =
        !Number.isFinite(rawPivotX) ||
        !Number.isFinite(rawPivotY) ||
        !Number.isFinite(rawScaleX) ||
        !Number.isFinite(rawScaleY) ||
        !Number.isFinite(rawRotationDeg) ||
        !Number.isFinite(rawTranslateX) ||
        !Number.isFinite(rawTranslateY);

      if (hasNonFiniteInput) {
        console.warn(
          '[DXF AffineMatrix Diagnostic] Non-finite parameter(s) passed to createItemAffineMatrix2D; falling back to identity matrix:',
          params
        );
        return { ...IDENTITY_AFFINE_MATRIX_2D };
      }

      if (Math.abs(rawScaleX) <= SINGULAR_DETERMINANT_EPSILON || Math.abs(rawScaleY) <= SINGULAR_DETERMINANT_EPSILON) {
        console.warn(
          '[DXF AffineMatrix Diagnostic] Singular or zero scale parameter(s) detected in createItemAffineMatrix2D; falling back to identity matrix:',
          { scaleX: rawScaleX, scaleY: rawScaleY, rotationDeg: rawRotationDeg }
        );
        return { ...IDENTITY_AFFINE_MATRIX_2D };
      }

      const normDeg = normalizeCardinalRotationDeg(rawRotationDeg);
      let cosA: number;
      let sinA: number;
      if (normDeg === 0) {
        cosA = 1;
        sinA = 0;
      } else if (normDeg === 90) {
        cosA = 0;
        sinA = 1;
      } else if (normDeg === 180) {
        cosA = -1;
        sinA = 0;
      } else if (normDeg === 270) {
        cosA = 0;
        sinA = -1;
      } else {
        const rad = (normDeg * Math.PI) / 180;
        cosA = Number(Math.cos(rad).toFixed(8));
        sinA = Number(Math.sin(rad).toFixed(8));
      }

      const sx = Math.abs(rawScaleX) * (params.flipX ? -1 : 1);
      const sy = Math.abs(rawScaleY) * (params.flipY ? -1 : 1);

      const centerMatrix: AffineMatrix2D = {
        a: 1,
        b: 0,
        c: 0,
        d: 1,
        tx: -rawPivotX,
        ty: -rawPivotY,
      };

      const scaleFlipMatrix: AffineMatrix2D = {
        a: sx,
        b: 0,
        c: 0,
        d: sy,
        tx: 0,
        ty: 0,
      };

      const rotationMatrix: AffineMatrix2D = {
        a: cosA,
        b: sinA,
        c: -sinA,
        d: cosA,
        tx: 0,
        ty: 0,
      };

      const worldTranslationMatrix: AffineMatrix2D = {
        a: 1,
        b: 0,
        c: 0,
        d: 1,
        tx: rawTranslateX,
        ty: rawTranslateY,
      };

      // Composite 2D affine matrix: M = T_world * R(theta) * S(sx, sy) * T_pivot(-pivotX, -pivotY)
      const compositeMatrix = multiplyAffineMatrices(
        worldTranslationMatrix,
        multiplyAffineMatrices(rotationMatrix, multiplyAffineMatrices(scaleFlipMatrix, centerMatrix))
      );

      const determinant = compositeMatrix.a * compositeMatrix.d - compositeMatrix.b * compositeMatrix.c;
      const isMatrixValid =
        Number.isFinite(compositeMatrix.a) &&
        Number.isFinite(compositeMatrix.b) &&
        Number.isFinite(compositeMatrix.c) &&
        Number.isFinite(compositeMatrix.d) &&
        Number.isFinite(compositeMatrix.tx) &&
        Number.isFinite(compositeMatrix.ty) &&
        Number.isFinite(determinant) &&
        Math.abs(determinant) > SINGULAR_DETERMINANT_EPSILON;

      if (!isMatrixValid) {
        console.warn(
          '[DXF AffineMatrix Diagnostic] Singular or degenerate affine matrix produced (det =',
          determinant,
          '); falling back to identity matrix:',
          compositeMatrix
        );
        return { ...IDENTITY_AFFINE_MATRIX_2D };
      }

      return compositeMatrix;
    };

    const VERTEX_DISTANCE_EPSILON_MM = 1e-4;

    /**
     * Sanitize a vertex stream using a Euclidean distance epsilon check (default 1e-4 mm)
     * prior to affine transformation:
     * - Strips null, undefined, NaN, or non-finite coordinates
     * - Eliminates consecutive duplicate or near-duplicate vertices within distanceEpsilon
     * - Iteratively removes trailing closing duplicate vertices on closed loops within distanceEpsilon
     * - Verifies non-zero cumulative segment length to prevent degenerate DXF segments
     * - Snaps near-orthogonal edges, eliminates redundant collinear vertices, and reconstructs
     *   right-angle (90°) corner intersections so two perpendicular lines meet at a single point
     */
    const sanitizeVerticesWithDistanceEpsilon = (
      rawPoints: [number, number][],
      closed: boolean,
      distanceEpsilon: number = VERTEX_DISTANCE_EPSILON_MM
    ): [number, number][] => {
      if (!Array.isArray(rawPoints) || rawPoints.length === 0) return [];
      const eps = Number.isFinite(distanceEpsilon) && distanceEpsilon > 0 ? distanceEpsilon : VERTEX_DISTANCE_EPSILON_MM;
      const sanitized: [number, number][] = [];
      let cumulativeLength = 0;

      for (const pt of rawPoints) {
        if (!Array.isArray(pt) || pt.length < 2) continue;
        const px = Number(pt[0]);
        const py = Number(pt[1]);
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;

        if (sanitized.length > 0) {
          const prev = sanitized[sanitized.length - 1];
          const segmentDist = Math.hypot(px - prev[0], py - prev[1]);
          if (!Number.isFinite(segmentDist) || segmentDist <= eps) {
            continue;
          }
          cumulativeLength += segmentDist;
        }
        sanitized.push([px, py]);
      }

      while (closed && sanitized.length > 2) {
        const first = sanitized[0];
        const last = sanitized[sanitized.length - 1];
        const closingDist = Math.hypot(last[0] - first[0], last[1] - first[1]);
        if (!Number.isFinite(closingDist) || closingDist <= eps) {
          sanitized.pop();
        } else {
          break;
        }
      }

      if (sanitized.length < 2 || cumulativeLength <= eps) return [];

      // Step A: Snap near-horizontal and near-vertical straight segments (>= 1.0mm) to exact orthogonal alignment
      const ORTHO_TOL_MM = 1e-3;
      const MIN_STRAIGHT_SNAP_MM = 1.0;
      const orthoPts: [number, number][] = sanitized.map(([x, y]) => [x, y]);
      for (let i = 1; i < orthoPts.length; i++) {
        const prev = orthoPts[i - 1];
        const curr = orthoPts[i];
        const dx = Math.abs(curr[0] - prev[0]);
        const dy = Math.abs(curr[1] - prev[1]);
        if (dy <= ORTHO_TOL_MM && dx >= MIN_STRAIGHT_SNAP_MM) {
          curr[1] = prev[1];
        } else if (dx <= ORTHO_TOL_MM && dy >= MIN_STRAIGHT_SNAP_MM) {
          curr[0] = prev[0];
        }
      }
      if (closed && orthoPts.length >= 3) {
        const first = orthoPts[0];
        const last = orthoPts[orthoPts.length - 1];
        const dx = Math.abs(last[0] - first[0]);
        const dy = Math.abs(last[1] - first[1]);
        if (dy <= ORTHO_TOL_MM && dx >= MIN_STRAIGHT_SNAP_MM) {
          last[1] = first[1];
        } else if (dx <= ORTHO_TOL_MM && dy >= MIN_STRAIGHT_SNAP_MM) {
          last[0] = first[0];
        }
      }

      // Step B: Eliminate redundant collinear intermediate vertices along straight horizontal/vertical/diagonal lines
      const simplifyCollinear = (pts: [number, number][], isClosedPoly: boolean): [number, number][] => {
        if (pts.length < 3) return pts;
        const result: [number, number][] = [];
        const n = pts.length;
        for (let i = 0; i < n; i++) {
          if (!isClosedPoly && (i === 0 || i === n - 1)) {
            result.push(pts[i]);
            continue;
          }
          const prev = result.length > 0 ? result[result.length - 1] : pts[(i - 1 + n) % n];
          const curr = pts[i];
          const next = pts[(i + 1) % n];
          const v1x = curr[0] - prev[0];
          const v1y = curr[1] - prev[1];
          const v2x = next[0] - curr[0];
          const v2y = next[1] - curr[1];
          const len1 = Math.hypot(v1x, v1y);
          const len2 = Math.hypot(v2x, v2y);
          if (len1 <= eps || len2 <= eps) continue;
          const cross = Math.abs(v1x * v2y - v1y * v2x) / (len1 * len2);
          const dot = v1x * v2x + v1y * v2y;
          if (cross <= 1e-4 && dot > 0) {
            continue;
          }
          result.push(curr);
        }
        return result;
      };

      let simplified = simplifyCollinear(orthoPts, closed);

      // Step C: Reconstruct exact 90-degree corner intersections if a micro-bevel/chamfer connects two perpendicular edges
      if (simplified.length >= 4) {
        const CHAMFER_MAX_MM = 1.25;
        const MIN_ORTHO_EDGE_MM = 1.5;
        const isHoriz = (a: [number, number], b: [number, number]) =>
          Math.abs(a[1] - b[1]) <= 1e-2 && Math.abs(a[0] - b[0]) >= MIN_ORTHO_EDGE_MM;
        const isVert = (a: [number, number], b: [number, number]) =>
          Math.abs(a[0] - b[0]) <= 1e-2 && Math.abs(a[1] - b[1]) >= MIN_ORTHO_EDGE_MM;

        let changed = true;
        let pass = 0;
        while (changed && pass < 3 && simplified.length >= 4) {
          changed = false;
          pass++;
          const m = simplified.length;
          const rebuilt: [number, number][] = [];
          const consumed = new Set<number>();

          for (let i = 0; i < m; i++) {
            if (consumed.has(i)) continue;
            if (!closed && (i === 0 || i >= m - 2)) {
              rebuilt.push(simplified[i]);
              continue;
            }
            const idxA = (i - 1 + m) % m;
            const idxB = i;
            const idxC = (i + 1) % m;
            const idxD = (i + 2) % m;

            if (consumed.has(idxA) || consumed.has(idxC)) {
              rebuilt.push(simplified[i]);
              continue;
            }

            const A = rebuilt.length > 0 ? rebuilt[rebuilt.length - 1] : simplified[idxA];
            const B = simplified[idxB];
            const C = simplified[idxC];
            const D = simplified[idxD];
            const bevelLen = Math.hypot(C[0] - B[0], C[1] - B[1]);

            if (bevelLen > eps && bevelLen <= CHAMFER_MAX_MM) {
              if (isHoriz(A, B) && isVert(C, D)) {
                const cornerX = C[0];
                const cornerY = A[1];
                rebuilt.push([cornerX, cornerY]);
                consumed.add(idxB);
                consumed.add(idxC);
                changed = true;
                continue;
              } else if (isVert(A, B) && isHoriz(C, D)) {
                const cornerX = A[0];
                const cornerY = C[1];
                rebuilt.push([cornerX, cornerY]);
                consumed.add(idxB);
                consumed.add(idxC);
                changed = true;
                continue;
              }
            }
            rebuilt.push(B);
          }
          if (changed) {
            simplified = simplifyCollinear(rebuilt, closed);
          }
        }
      }

      if (simplified.length < 2) return [];
      return closed && simplified.length < 3 ? [] : simplified;
    };

    /**
     * Sanitize an array of polylines with the distance epsilon check prior to affine transformation.
     */
    const sanitizePolylinesWithDistanceEpsilon = (
      polylines: DxfRawPolyline[],
      distanceEpsilon: number = VERTEX_DISTANCE_EPSILON_MM
    ): DxfRawPolyline[] => {
      if (!Array.isArray(polylines) || polylines.length === 0) return [];
      const result: DxfRawPolyline[] = [];
      const seenSignatures = new Set<string>();

      for (const poly of polylines) {
        if (!poly || !Array.isArray(poly.points)) continue;
        const isClosed = Boolean(poly.closed);
        const cleanPts = sanitizeVerticesWithDistanceEpsilon(poly.points, isClosed, distanceEpsilon);
        if (cleanPts.length >= 2) {
          const layerName = poly.layer || 'CUT';
          const forwardCoords = cleanPts
            .map(([px, py]) => `${px.toFixed(2)},${py.toFixed(2)}`)
            .join(';');
          const reverseCoords = cleanPts
            .slice()
            .reverse()
            .map(([px, py]) => `${px.toFixed(2)},${py.toFixed(2)}`)
            .join(';');
          const sigF = `${layerName}|${isClosed ? 1 : 0}|${forwardCoords}`;
          const sigR = `${layerName}|${isClosed ? 1 : 0}|${reverseCoords}`;
          if (seenSignatures.has(sigF) || seenSignatures.has(sigR)) {
            continue;
          }
          seenSignatures.add(sigF);
          result.push({
            layer: layerName,
            points: cleanPts,
            closed: isClosed,
          });
        }
      }
      return result;
    };

    /**
     * Map local item polylines through a 2D affine transformation (pivot-centering, scale, flip, rotation)
     * after sanitizing vertices with a distance epsilon check prior to coordinate flattening.
     * Ensures 90-degree rotations normalize local coordinate points around (0, 0) without null geometries.
     */
    const normalizeItemPathsWithAffineMatrix = (
      rawPolylines: DxfRawPolyline[],
      options: {
        baseWidthMm: number;
        baseHeightMm: number;
        scaleX: number;
        scaleY: number;
        flipX: boolean;
        flipY: boolean;
        rotationDeg: number;
        distanceEpsilon?: number;
      }
    ): DxfRawPolyline[] => {
      const eps =
        Number.isFinite(options.distanceEpsilon) && (options.distanceEpsilon as number) > 0
          ? (options.distanceEpsilon as number)
          : VERTEX_DISTANCE_EPSILON_MM;

      const normRotationDeg = normalizeCardinalRotationDeg(options.rotationDeg);
      const isRotated90 = normRotationDeg === 90 || normRotationDeg === 270;
      const safeScaleX = Number.isFinite(options.scaleX) && options.scaleX > 0 ? options.scaleX : 1;
      const safeScaleY = Number.isFinite(options.scaleY) && options.scaleY > 0 ? options.scaleY : 1;
      const safeBaseW = Math.max(1, Number(options.baseWidthMm) || 100);
      const safeBaseH = Math.max(1, Number(options.baseHeightMm) || 100);

      // 1. Pre-sanitize raw vertices using the distance epsilon check (1e-4 mm) before computing bounds or applying the affine matrix
      const validInputPolylines = sanitizePolylinesWithDistanceEpsilon(rawPolylines, eps);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const poly of validInputPolylines) {
        for (const [px, py] of poly.points) {
          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
        }
      }

      // 2. Fallback to centered local bounding box if input geometry had no valid segments after epsilon sanitization
      if (validInputPolylines.length === 0 || !Number.isFinite(minX) || !Number.isFinite(minY)) {
        const halfW = safeBaseW / 2;
        const halfH = safeBaseH / 2;
        validInputPolylines.push({
          layer: 'CUT',
          closed: true,
          points: [
            [-halfW, -halfH],
            [halfW, -halfH],
            [halfW, halfH],
            [-halfW, halfH],
          ],
        });
        minX = -halfW;
        minY = -halfH;
        maxX = halfW;
        maxY = halfH;
      }

      // 3. Compute local geometric centroid from epsilon-sanitized vertices so uncentered DXF paths rotate around their true center
      const rawCenterX = (minX + maxX) / 2;
      const rawCenterY = (minY + maxY) / 2;
      const pivotX = Math.abs(rawCenterX) > 1e-4 ? rawCenterX : 0;
      const pivotY = Math.abs(rawCenterY) > 1e-4 ? rawCenterY : 0;

      const affineMatrix = createItemAffineMatrix2D({
        pivotX,
        pivotY,
        scaleX: safeScaleX,
        scaleY: safeScaleY,
        flipX: options.flipX,
        flipY: options.flipY,
        rotationDeg: normRotationDeg,
        translateX: 0,
        translateY: 0,
      });

      // 4. Apply the 2D affine matrix to pre-sanitized vertices and enforce post-transform epsilon validation
      const normalizedPolylines: DxfRawPolyline[] = [];
      let postMinX = Infinity;
      let postMinY = Infinity;
      let postMaxX = -Infinity;
      let postMaxY = -Infinity;

      for (const poly of validInputPolylines) {
        const mappedPts: [number, number][] = poly.points.map(([px, py]) => [
          Number((affineMatrix.a * px + affineMatrix.c * py + affineMatrix.tx).toFixed(4)),
          Number((affineMatrix.b * px + affineMatrix.d * py + affineMatrix.ty).toFixed(4)),
        ]);

        const postSanitizedPts = sanitizeVerticesWithDistanceEpsilon(mappedPts, poly.closed, eps);
        if (postSanitizedPts.length >= 2) {
          for (const [tx, ty] of postSanitizedPts) {
            if (tx < postMinX) postMinX = tx;
            if (ty < postMinY) postMinY = ty;
            if (tx > postMaxX) postMaxX = tx;
            if (ty > postMaxY) postMaxY = ty;
          }
          normalizedPolylines.push({
            layer: poly.layer || 'CUT',
            closed: Boolean(poly.closed),
            points: postSanitizedPts,
          });
        }
      }

      // 5. Guarantee non-null post-transform geometry even if all segments collapsed
      if (normalizedPolylines.length === 0 || !Number.isFinite(postMinX) || !Number.isFinite(postMinY)) {
        const orientedHalfW = (isRotated90 ? safeBaseH * safeScaleY : safeBaseW * safeScaleX) / 2;
        const orientedHalfH = (isRotated90 ? safeBaseW * safeScaleX : safeBaseH * safeScaleY) / 2;
        return [
          {
            layer: 'CUT',
            closed: true,
            points: [
              [Number((-orientedHalfW).toFixed(4)), Number((-orientedHalfH).toFixed(4))],
              [Number(orientedHalfW.toFixed(4)), Number((-orientedHalfH).toFixed(4))],
              [Number(orientedHalfW.toFixed(4)), Number(orientedHalfH.toFixed(4))],
              [Number((-orientedHalfW).toFixed(4)), Number(orientedHalfH.toFixed(4))],
            ],
          },
        ];
      }

      // 6. Re-center transformed local coordinate points around (0, 0) if any residual pivot shift remains
      const postCenterX = (postMinX + postMaxX) / 2;
      const postCenterY = (postMinY + postMaxY) / 2;
      if (Math.abs(postCenterX) > 1e-3 || Math.abs(postCenterY) > 1e-3) {
        return normalizedPolylines.map((poly) => ({
          layer: poly.layer,
          closed: poly.closed,
          points: poly.points.map(([tx, ty]) => [
            Number((tx - postCenterX).toFixed(4)),
            Number((ty - postCenterY).toFixed(4)),
          ]),
        }));
      }

      return normalizedPolylines;
    };

    // Flatten pre-transformed local polylines into a normalized AC1009 DXF ENTITIES stream
    const serializeNormalizedPolylinesToDxf = (polys: DxfRawPolyline[]): string => {
      const chunks: string[] = ['0', 'SECTION', '2', 'ENTITIES'];
      for (const poly of polys) {
        if (!poly.points || poly.points.length < 2) continue;
        const layerName = poly.layer || 'CUT';
        chunks.push(
          '0',
          'POLYLINE',
          '8',
          layerName,
          '66',
          '1',
          '70',
          poly.closed ? '1' : '0',
          '10',
          '0.0',
          '20',
          '0.0',
          '30',
          '0.0'
        );
        for (const [px, py] of poly.points) {
          if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
          chunks.push(
            '0',
            'VERTEX',
            '8',
            layerName,
            '10',
            px.toFixed(4),
            '20',
            (-py).toFixed(4),
            '30',
            '0.0'
          );
        }
        chunks.push('0', 'SEQEND', '8', layerName);
      }
      chunks.push('0', 'ENDSEC', '0', 'EOF');
      return chunks.join('\n') + '\n';
    };

    const dxfOptAggregate: LaserPathOptimizationStats = {
      verticesBefore: 0,
      verticesAfter: 0,
      arcsFitted: 0,
      duplicatesRemoved: 0,
      commonLineLengthSavedMm: 0,
      closedLoopsSnapped: 0,
      kerfAppliedCount: 0,
      reductionPercent: 0,
    };

    const exportInputs: DxfExportItemInput[] = targetItems.map((item) => {
      const preset = resolveItemMaterialPreset(item);
      const layers = resolvePresetLayerConfig(preset);
      const isDecomposedPart = typeof item.id === 'string' && item.id.includes('_part_');
      const hydrated =
        !isDecomposedPart && (!item.dxf || item.dxf.trim().length < 20)
          ? hydrateSavedCanvasItem(item)
          : item;

      const normalizedRotationDeg = normalizeCardinalRotationDeg(Number(item.rotation));
      const isRotated90 = normalizedRotationDeg === 90 || normalizedRotationDeg === 270;

      const itemScaleX =
        Number.isFinite(Number(item.scaleX)) && Number(item.scaleX) > 0
          ? Number(item.scaleX)
          : Number.isFinite(Number(item.scale)) && Number(item.scale) > 0
          ? Number(item.scale)
          : 1;
      const itemScaleY =
        Number.isFinite(Number(item.scaleY)) && Number(item.scaleY) > 0
          ? Number(item.scaleY)
          : Number.isFinite(Number(item.scale)) && Number(item.scale) > 0
          ? Number(item.scale)
          : 1;

      const baseWidthMm = Math.max(1, Number(hydrated.widthMm || item.widthMm) || 100);
      const baseHeightMm = Math.max(1, Number(hydrated.heightMm || item.heightMm) || 100);
      const orientedWidthMm = Number(
        (isRotated90 ? baseHeightMm * itemScaleY : baseWidthMm * itemScaleX).toFixed(2)
      );
      const orientedHeightMm = Number(
        (isRotated90 ? baseWidthMm * itemScaleX : baseHeightMm * itemScaleY).toFixed(2)
      );

      // Extract local polylines from DXF or outlined SVG and pre-sanitize with 1e-4 mm distance epsilon
      const outlinedSvg = convertSvgTextToPureOutlines(hydrated.svg || item.svg || '');
      const candidateDxf = isDecomposedPart ? '' : hydrated.dxf || item.dxf || '';

      let localPolylines = candidateDxf
        ? sanitizePolylinesWithDistanceEpsilon(parseDxfPolylines(candidateDxf), VERTEX_DISTANCE_EPSILON_MM)
        : [];
      if (outlinedSvg) {
        const svgPolys = sanitizePolylinesWithDistanceEpsilon(
          extractDxfPolylinesFromSvg(outlinedSvg),
          VERTEX_DISTANCE_EPSILON_MM
        );
        const hasDogboneInSvg =
          Boolean(item.paramValues?.dogboneEnabled || item.paramValues?.dogboneFillets) ||
          /(?:^|[\s,])A\s*-?\d+(?:\.\d+)?[\s,]+-?\d+(?:\.\d+)?/i.test(outlinedSvg);
        const svgHasMoreGeom = svgPolys.length > localPolylines.length;
        if (
          svgPolys.length > 0 &&
          (localPolylines.length === 0 ||
            hasDogboneInSvg ||
            svgHasMoreGeom ||
            (localPolylines.length === 1 && localPolylines[0].points.length <= 4 && svgPolys.length > 1))
        ) {
          localPolylines = svgPolys;
        } else {
          const hasNonCutInDxf = localPolylines.some((p) => p.layer && p.layer !== 'CUT');
          if (!hasNonCutInDxf) {
            const extraSvgLayers = svgPolys.filter((p) => p.layer && p.layer !== 'CUT');
            if (extraSvgLayers.length > 0) {
              localPolylines = [...localPolylines, ...extraSvgLayers];
            }
          }
        }
      }

      // Normalize local paths through the 2D affine matrix prior to coordinate flattening
      const transformedPolylines = normalizeItemPathsWithAffineMatrix(localPolylines, {
        baseWidthMm,
        baseHeightMm,
        scaleX: itemScaleX,
        scaleY: itemScaleY,
        flipX: Boolean(item.flipX),
        flipY: Boolean(item.flipY),
        rotationDeg: normalizedRotationDeg,
        distanceEpsilon: VERTEX_DISTANCE_EPSILON_MM,
      });

      let finalPolylinesForDxf: Array<{ layer: string; closed: boolean; points: [number, number][]; bulges?: number[] }> =
        transformedPolylines;
      if (dxfOptimizePaths || dxfFitArcsR12 || dxfApplyKerfOffset) {
        const kerfMm = dxfApplyKerfOffset ? Math.max(0, Number(preset?.kerf ?? 0.15)) : 0;
        const opt = optimizePolylinesForLaser(transformedPolylines, {
          simplifyToleranceMm: dxfOptimizePaths ? 0.035 : 0,
          enableArcFitting: dxfFitArcsR12,
          arcFitToleranceMm: 0.04,
          kerfCompensationMm: kerfMm,
          weldDuplicateSegments: dxfOptimizePaths,
        });
        finalPolylinesForDxf = opt.polylines;
        dxfOptAggregate.verticesBefore += opt.stats.verticesBefore;
        dxfOptAggregate.verticesAfter += opt.stats.verticesAfter;
        dxfOptAggregate.arcsFitted += opt.stats.arcsFitted;
        dxfOptAggregate.duplicatesRemoved += opt.stats.duplicatesRemoved;
        dxfOptAggregate.commonLineLengthSavedMm += opt.stats.commonLineLengthSavedMm;
        dxfOptAggregate.closedLoopsSnapped += opt.stats.closedLoopsSnapped;
        dxfOptAggregate.kerfAppliedCount += opt.stats.kerfAppliedCount;
      }

      return {
        id: item.id,
        name: item.name,
        dxf: '',
        svg: '',
        preParsedPolylines: finalPolylinesForDxf,
        xMm: Number(((Number(item.x) || 0) / Math.max(0.05, scalePx)).toFixed(2)),
        yMm: Number(((Number(item.y) || 0) / Math.max(0.05, scalePx)).toFixed(2)),
        // Local paths have already been mapped through the 2D affine matrix
        rotationDeg: 0,
        scale: 1,
        flipX: false,
        flipY: false,
        widthMm: orientedWidthMm,
        heightMm: orientedHeightMm,
        materialPresetId: preset?.id,
        materialPresetName: preset?.name || 'افتراضي',
        materialCategory: preset?.category,
        thickness: preset?.thickness,
        kerf: preset?.kerf,
        cutPower: layers.cutPower,
        cutSpeed: layers.cutSpeed,
        engravePower: layers.engravePower,
        engraveSpeed: layers.engraveSpeed,
        scorePower: layers.scorePower,
        scoreSpeed: layers.scoreSpeed,
        layerMap: {
          CUT: layers.cutLayerName,
          ENGRAVE: layers.engraveLayerName,
          SCORE: layers.scoreLayerName,
          GUIDE: layers.guideLayerName,
        },
      };
    });

    if (!overrideItems && dxfOptAggregate.verticesBefore > 0) {
      dxfOptAggregate.reductionPercent = Number(
        Math.max(
          0,
          ((dxfOptAggregate.verticesBefore - dxfOptAggregate.verticesAfter) /
            dxfOptAggregate.verticesBefore) *
            100
        ).toFixed(1)
      );
      setLastDxfOptStats(dxfOptAggregate);
    }

    return buildMultiLayerCanvasDXF(exportInputs, {
      sheetWidthMm: nestingConfig.sheetWidth,
      sheetHeightMm: nestingConfig.sheetHeight,
      includeSheetGuideBorder: dxfIncludeSheetGuide,
      appendLaserParamsToLayer: dxfAppendLaserParams,
    });
  };

  const handleDownloadLocal = (format: 'svg' | 'dxf', force = false) => {
    if (!force && canvasItems.length > 0 && memoizedPreflightReport.status === 'BLOCKED') {
      setPendingPreflightExport(format);
      setPreflightOpen(true);
      setShowPreflightMarkers(true);
      return;
    }
    setPendingPreflightExport(null);
    const content = format === 'svg' ? buildCombinedSVG() : buildCombinedMultiLayerDXF().dxf;
    const mime = format === 'svg' ? 'image/svg+xml;charset=utf-8' : 'application/dxf;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AxisLab_${selectedToolKey}_MultiLayer_${Date.now()}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportLightBurn = async () => {
    try {
      const dxfResult = buildCombinedMultiLayerDXF();
      const { convertDxfToLightBurnXml } = await import('./engines/AxisLab_LightBurnExporter');
      const lb = convertDxfToLightBurnXml(dxfResult.dxf, {
        sheetWidthMm: nestingConfig.sheetWidth,
        sheetHeightMm: nestingConfig.sheetHeight,
        includeSheetGuideBorder: dxfIncludeSheetGuide,
        layerSettings: {
          cutPowerPct: activePreset?.power ?? 75,
          cutSpeedMmS: activePreset?.speed ?? 15,
          cutKerfMm: activePreset?.kerf ?? 0.15,
          scorePowerPct: activePreset?.scorePower ?? 34,
          scoreSpeedMmS: activePreset?.scoreSpeed ?? 90,
          engravePowerPct: activePreset?.engravePower ?? 23,
          engraveSpeedMmS: activePreset?.engraveSpeed ?? 180,
        },
        projectNotes: `Axis Lab Pro — ${activePreset?.name || 'Default'} (${nestingConfig.sheetWidth}×${nestingConfig.sheetHeight}mm)`,
      });
      const blob = new Blob([lb.xml], { type: 'application/xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AxisLab_${selectedToolKey}_${Date.now()}.lbrn2`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showWorkspaceToast(
        `تم تصدير مشروع LightBurn (.lbrn2) بنجاح (${lb.shapeCount} مسار مع إعدادات السرعة والطاقة).`,
        'info'
      );
    } catch {
      showWorkspaceToast('تعذّر تصدير ملف LightBurn (.lbrn2).', 'error');
    }
  };

  // Local-only desktop mode: external cloud sync handlers removed

  const [boxZoomActive, setBoxZoomActive] = useState<boolean>(false);
  const [boxZoomRect, setBoxZoomRect] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const [zoomPresetsOpen, setZoomPresetsOpen] = useState<boolean>(false);
  const [isSpaceHandHeld, setIsSpaceHandHeld] = useState<boolean>(false);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (ev.code === 'Space' && !ev.repeat) {
        setIsSpaceHandHeld(true);
      } else if (ev.code === 'Escape' && boxZoomActive) {
        setBoxZoomActive(false);
        setBoxZoomRect(null);
      }
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.code === 'Space') {
        setIsSpaceHandHeld(false);
      }
    };
    const onBlur = () => {
      setIsSpaceHandHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [boxZoomActive]);

  // Smooth Focal-Point Zoom Helper (locks world coordinate under focal point)
  const applyZoomAtScreenOffset = (
    rawNextZoom: number,
    focalOffsetX = 0,
    focalOffsetY = 0
  ) => {
    const clampedZoom = Math.min(12, Math.max(0.15, Number(rawNextZoom.toFixed(3))));
    setZoom((prevZoom) => {
      const ratio = clampedZoom / Math.max(0.05, prevZoom);
      setPan((prevPan) => ({
        x: Math.round(focalOffsetX - (focalOffsetX - prevPan.x) * ratio),
        y: Math.round(focalOffsetY - (focalOffsetY - prevPan.y) * ratio),
      }));
      return clampedZoom;
    });
  };

  // Pro CAD Mouse Wheel: Cursor-Centered Exponential Zoom + Shift/Trackpad Pan (rAF-coalesced)
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const el = canvasViewportRef.current;
    if (!el) return;
    if (canvasItems.length > 150) {
      markViewportFastMoving();
    }

    const prev = pendingWheelRef.current;
    pendingWheelRef.current = {
      deltaX: (prev ? prev.deltaX : 0) + e.deltaX,
      deltaY: (prev ? prev.deltaY : 0) + e.deltaY,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      clientX: e.clientX,
      clientY: e.clientY,
    };

    if (wheelRafRef.current !== null) return;
    wheelRafRef.current = window.requestAnimationFrame(() => {
      wheelRafRef.current = null;
      const ev = pendingWheelRef.current;
      pendingWheelRef.current = null;
      const viewport = canvasViewportRef.current;
      if (!ev || !viewport) return;

      if (!ev.ctrlKey && !ev.metaKey && (ev.shiftKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY) * 1.15)) {
        const dx = ev.shiftKey && Math.abs(ev.deltaX) < 2 ? ev.deltaY : ev.deltaX;
        const dy = ev.shiftKey && Math.abs(ev.deltaX) < 2 ? 0 : ev.deltaY;
        setPan((prevPan) => ({
          x: Math.round(prevPan.x - dx),
          y: Math.round(prevPan.y - dy),
        }));
        return;
      }

      const rect = viewport.getBoundingClientRect();
      const cursorOffsetX = ev.clientX - rect.left - rect.width / 2;
      const cursorOffsetY = ev.clientY - rect.top - rect.height / 2;
      const sensitivity = ev.ctrlKey || ev.metaKey ? 0.0075 : 0.0022;
      const clampedDelta = Math.max(-160, Math.min(160, ev.deltaY));
      const zoomFactor = Math.exp(-clampedDelta * sensitivity);

      setZoom((prevZoom) => {
        const nextZoom = Math.min(12, Math.max(0.15, Number((prevZoom * zoomFactor).toFixed(3))));
        const ratio = nextZoom / Math.max(0.05, prevZoom);
        setPan((prevPan) => ({
          x: Math.round(cursorOffsetX - (cursorOffsetX - prevPan.x) * ratio),
          y: Math.round(cursorOffsetY - (cursorOffsetY - prevPan.y) * ratio),
        }));
        return nextZoom;
      });
    });
  };

  const clientToCanvasCoords = (clientX: number, clientY: number, snapStepMm = 0) => {
    const el = canvasViewportRef.current;
    const scalePx = getCanvasPixelsPerMm(nestingConfig.sheetWidth, nestingConfig.sheetHeight);
    if (!el) {
      return { xPx: 0, yPx: 0, xMm: 0, yMm: 0 };
    }
    const rect = el.getBoundingClientRect();
    const rawXPx = (clientX - rect.left - rect.width / 2 - pan.x) / zoom;
    const rawYPx = (clientY - rect.top - rect.height / 2 - pan.y) / zoom;
    const halfW = nestingConfig.sheetWidth / 2;
    const halfH = nestingConfig.sheetHeight / 2;
    // Snap strictly in bottom-left (0,0) machine coordinates so guides align on ANY sheet size!
    let fromLeftMm = rawXPx / scalePx + halfW;
    let fromBottomMm = halfH - rawYPx / scalePx;
    if (snapStepMm > 0) {
      fromLeftMm = Math.round(fromLeftMm / snapStepMm) * snapStepMm;
      fromBottomMm = Math.round(fromBottomMm / snapStepMm) * snapStepMm;
    } else {
      fromLeftMm = Number(fromLeftMm.toFixed(1));
      fromBottomMm = Number(fromBottomMm.toFixed(1));
    }
    const xMm = Number((fromLeftMm - halfW).toFixed(1));
    const yMm = Number((halfH - fromBottomMm).toFixed(1));
    return {
      xPx: Number((xMm * scalePx).toFixed(2)),
      yPx: Number((yMm * scalePx).toFixed(2)),
      xMm,
      yMm,
    };
  };

  const handleAddGuideFromRuler = (axis: 'x' | 'y', e: React.MouseEvent) => {
    e.stopPropagation();
    const snapStep = e.shiftKey ? 5 : e.altKey ? 0 : 1;
    const coords = clientToCanvasCoords(e.clientX, e.clientY, snapStep);
    const pos = axis === 'x' ? coords.xPx : coords.yPx;
    const mm = axis === 'x' ? coords.xMm : coords.yMm;
    const newGuide: CanvasGuideLine = {
      id: `guide_${axis}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      axis,
      pos,
      mm,
    };
    setUserGuides((prev) => [...prev, newGuide]);
    draggingGuideRef.current = { id: newGuide.id, axis };
  };

  const handleAddCenteredGuides = () => {
    setUserGuides((prev) => ensureCenterLineGuides(prev));
  };

  const handleRemoveUserGuide = (id: string) => {
    setUserGuides((prev) => prev.filter((g) => g.id !== id));
  };

  const handleClearUserGuides = () => {
    setUserGuides([]);
  };

  useEffect(() => {
    if (!isPanning) return;
    const onWindowMouseMove = (e: MouseEvent) => {
      pendingPanRef.current = {
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      };
      if (panRafRef.current !== null) return;
      panRafRef.current = window.requestAnimationFrame(() => {
        panRafRef.current = null;
        if (pendingPanRef.current) {
          setPan(pendingPanRef.current);
        }
      });
    };
    const onWindowMouseUp = () => {
      if (panRafRef.current !== null) {
        window.cancelAnimationFrame(panRafRef.current);
        panRafRef.current = null;
      }
      if (pendingPanRef.current) {
        setPan(pendingPanRef.current);
        pendingPanRef.current = null;
      }
      setIsPanning(false);
    };
    window.addEventListener('mousemove', onWindowMouseMove, { passive: true });
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('blur', onWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('blur', onWindowMouseUp);
      if (panRafRef.current !== null) {
        window.cancelAnimationFrame(panRafRef.current);
        panRafRef.current = null;
      }
    };
  }, [isPanning]);

  const handleCanvasMouseDownCapture = (e: React.MouseEvent) => {
    if (e.button === 1 || (isSpaceHandHeld && e.button === 0)) {
      e.preventDefault();
      e.stopPropagation();
      setIsPanning(true);
      panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    }
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
      return;
    }
    if (boxZoomActive && e.button === 0) {
      const el = canvasViewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      setBoxZoomRect({ startX: x, startY: y, currX: x, currY: y });
      return;
    }
    if (isSpaceHandHeld || e.altKey || e.target === e.currentTarget) {
      setIsPanning(true);
      panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (boxZoomRect) {
      const el = canvasViewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setBoxZoomRect((prev) =>
        prev
          ? {
              ...prev,
              currX: e.clientX - rect.left,
              currY: e.clientY - rect.top,
            }
          : null
      );
      return;
    }
    if (e.altKey !== isAltSnapOverridden) {
      setIsAltSnapOverridden(e.altKey);
    }
    if (
      showRulers &&
      !isDraggingCanvasItem &&
      !isRotatingCanvasItem &&
      !isResizingCanvasItem &&
      !isPanning
    ) {
      pendingCursorClientRef.current = { x: e.clientX, y: e.clientY };
      if (cursorRafRef.current === null) {
        cursorRafRef.current = window.requestAnimationFrame(() => {
          cursorRafRef.current = null;
          const pt = pendingCursorClientRef.current;
          const el = canvasViewportRef.current;
          if (!pt || !el) return;
          const rect = el.getBoundingClientRect();
          const scalePx = getCanvasPixelsPerMm(nestingConfig.sheetWidth, nestingConfig.sheetHeight);
          const rawXPx = (pt.x - rect.left - rect.width / 2 - pan.x) / zoom;
          const rawYPx = (pt.y - rect.top - rect.height / 2 - pan.y) / zoom;
          const xMm = rawXPx / scalePx + nestingConfig.sheetWidth / 2;
          const yMm = nestingConfig.sheetHeight / 2 - rawYPx / scalePx;
          const xFmt = `${xMm.toFixed(1)}`;
          const yFmt = `${yMm.toFixed(1)}`;
          if (statusCursorXRef.current) statusCursorXRef.current.textContent = xFmt;
          if (statusCursorYRef.current) statusCursorYRef.current.textContent = yFmt;
          if (cursorChipRef.current) cursorChipRef.current.style.opacity = '1';
          if (cursorChipXRef.current) cursorChipXRef.current.textContent = `X: ${xFmt} mm`;
          if (cursorChipYRef.current) cursorChipYRef.current.textContent = `Y: ${yFmt} mm`;
          const screenX = rect.width / 2 + pan.x + rawXPx * zoom - 26;
          const screenY = rect.height / 2 + pan.y + rawYPx * zoom - 26;
          if (cursorTickXRef.current) {
            cursorTickXRef.current.style.opacity = screenX >= 0 ? '1' : '0';
            cursorTickXRef.current.setAttribute('x1', String(screenX));
            cursorTickXRef.current.setAttribute('x2', String(screenX));
          }
          if (cursorTickYRef.current) {
            cursorTickYRef.current.style.opacity = screenY >= 0 ? '1' : '0';
            cursorTickYRef.current.setAttribute('y1', String(screenY));
            cursorTickYRef.current.setAttribute('y2', String(screenY));
          }
        });
      }
    }

    if (draggingGuideRef.current) {
      const { id, axis } = draggingGuideRef.current;
      const snapStep = e.shiftKey ? 5 : e.altKey ? 0 : 1;
      const snapped = clientToCanvasCoords(e.clientX, e.clientY, snapStep);
      setUserGuides((prev) =>
        prev.map((g) =>
          g.id === id
            ? {
                ...g,
                pos: axis === 'x' ? snapped.xPx : snapped.yPx,
                mm: axis === 'x' ? snapped.xMm : snapped.yMm,
              }
            : g
        )
      );
      return;
    }

    if (rotatingItemRef.current) {
      pendingPointerRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
      if (dragRafRef.current === null) {
        dragRafRef.current = window.requestAnimationFrame(() => {
          dragRafRef.current = null;
          const rotState = rotatingItemRef.current;
          const pt = pendingPointerRef.current;
          const el = canvasViewportRef.current;
          if (!rotState || !pt || !el) return;
          const { id: primaryId, pivotX, pivotY, startMouseAngleDeg, origItems, movingMeta, finalStates } = rotState;
          const rect = el.getBoundingClientRect();
          const mouseX = (pt.clientX - rect.left - rect.width / 2 - pan.x) / zoom;
          const mouseY = (pt.clientY - rect.top - rect.height / 2 - pan.y) / zoom;
          const currentMouseAngleDeg = (Math.atan2(mouseY - pivotY, mouseX - pivotX) * 180) / Math.PI;
          let deltaDeg = currentMouseAngleDeg - startMouseAngleDeg;

          const primaryOrig = origItems[primaryId];
          if (primaryOrig) {
            let targetPrimaryRot = (((primaryOrig.rotation + deltaDeg) % 360) + 360) % 360;
            if (pt.shiftKey) {
              targetPrimaryRot = (Math.round(targetPrimaryRot / 15) * 15) % 360;
            } else if (smartSnapEnabled && !pt.altKey) {
              const cardinalAngles = [0, 45, 90, 135, 180, 225, 270, 315, 360];
              for (const cAngle of cardinalAngles) {
                if (Math.abs(targetPrimaryRot - cAngle) <= 2.5) {
                  targetPrimaryRot = cAngle % 360;
                  break;
                }
              }
            }
            targetPrimaryRot = Math.round(targetPrimaryRot * 10) / 10;
            deltaDeg = targetPrimaryRot - primaryOrig.rotation;
          }

          const deltaRad = (deltaDeg * Math.PI) / 180;
          const cosA = Math.cos(deltaRad);
          const sinA = Math.sin(deltaRad);

          for (let i = 0; i < movingMeta.length; i++) {
            const m = movingMeta[i];
            const orig = origItems[m.id];
            if (!orig) continue;
            const dx = orig.x - pivotX;
            const dy = orig.y - pivotY;
            const nextX = Math.round(pivotX + dx * cosA - dy * sinA);
            const nextY = Math.round(pivotY + dx * sinA + dy * cosA);
            const nextRot = Math.round(((((orig.rotation + deltaDeg) % 360) + 360) % 360) * 10) / 10;
            finalStates[m.id] = { x: nextX, y: nextY, rotation: nextRot };
            const node = itemDomRefs.current.get(m.id);
            if (node) {
              node.style.transform = `translate3d(${nextX}px, ${nextY}px, 0) rotate(${nextRot}deg) scale(${m.sx}, ${m.sy})`;
              const degLabel = node.querySelector('[data-rot-deg-label]');
              if (degLabel) degLabel.textContent = `${nextRot}°`;
              const counterNodes = node.querySelectorAll('[data-rot-counter]');
              for (let c = 0; c < counterNodes.length; c++) {
                (counterNodes[c] as HTMLElement).style.transform = `rotate(${-nextRot}deg)`;
              }
              const nextRad = (nextRot * Math.PI) / 180;
              const absSin = Math.abs(Math.sin(nextRad));
              const absCos = Math.abs(Math.cos(nextRad));
              const degWrap = node.querySelector('[data-rot-deg-wrap]') as HTMLElement | null;
              if (degWrap) {
                degWrap.style.marginBottom = `${Math.round(6 + 10 * absSin)}px`;
              }
              const tpOffset = node.querySelector('[data-toolpath-offset]') as HTMLElement | null;
              if (tpOffset) {
                const tpW = Number(tpOffset.dataset.tpW) || 0;
                const tpH = Number(tpOffset.dataset.tpH) || 0;
                const tpFy = Number(tpOffset.dataset.tpFy) || 1;
                const tpBzf = Number(tpOffset.dataset.tpBzf) || 1;
                const tpSel = tpOffset.dataset.tpSel === '1';
                const aabbHalfY = (tpW * absSin + tpH * absCos) / 2;
                const handleDirY = -tpFy * Math.cos(nextRad);
                const placeBelow = tpSel && handleDirY <= 0;
                const gapPx = 10 * tpBzf;
                const offY = Math.round((placeBelow ? aabbHalfY + gapPx : -(aabbHalfY + gapPx)) * 10) / 10;
                tpOffset.style.transformOrigin = placeBelow ? 'top center' : 'bottom center';
                tpOffset.style.transform = `translateY(${offY}px) translate(-50%, ${placeBelow ? '0%' : '-100%'}) scale(${tpBzf})`;
              }
            }
          }
        });
      }
      return;
    }

    if (resizingItemRef.current) {
      const {
        id,
        handle,
        startX,
        startY,
        origX,
        origY,
        origScaleX,
        origScaleY,
        rotationDeg,
      } = resizingItemRef.current;

      const rawDx = (e.clientX - startX) / zoom;
      const rawDy = (e.clientY - startY) / zoom;
      const rad = ((-rotationDeg || 0) * Math.PI) / 180;
      const localDx = rawDx * Math.cos(rad) - rawDy * Math.sin(rad);
      const localDy = rawDx * Math.sin(rad) + rawDy * Math.cos(rad);

      const scalePx = getCanvasPixelsPerMm(nestingConfig.sheetWidth, nestingConfig.sheetHeight);
      const baseVisualW = Math.max(2, resizingItemRef.current.origWidthMm * scalePx);
      const baseVisualH = Math.max(2, resizingItemRef.current.origHeightMm * scalePx);
      const origVisualW = Math.max(2, baseVisualW * origScaleX);
      const origVisualH = Math.max(2, baseVisualH * origScaleY);

      const symmetric = e.altKey;
      const factor = symmetric ? 2 : 1;

      let nextVisualW = origVisualW;
      let nextVisualH = origVisualH;

      if (handle.includes('e')) nextVisualW = Math.max(6, origVisualW + localDx * factor);
      if (handle.includes('w')) nextVisualW = Math.max(6, origVisualW - localDx * factor);
      if (handle.includes('s')) nextVisualH = Math.max(6, origVisualH + localDy * factor);
      if (handle.includes('n')) nextVisualH = Math.max(6, origVisualH - localDy * factor);

      let nextScaleX = Number((nextVisualW / baseVisualW).toFixed(3));
      let nextScaleY = Number((nextVisualH / baseVisualH).toFixed(3));

      const lockRatio = e.shiftKey ? !aspectRatioLocked : aspectRatioLocked;
      if (lockRatio) {
        if (handle === 'n' || handle === 's') {
          const ratio = nextScaleY / Math.max(0.05, origScaleY);
          nextScaleX = Number((origScaleX * ratio).toFixed(3));
        } else if (handle === 'e' || handle === 'w') {
          const ratio = nextScaleX / Math.max(0.05, origScaleX);
          nextScaleY = Number((origScaleY * ratio).toFixed(3));
        } else {
          const ratio = Math.max(
            nextScaleX / Math.max(0.05, origScaleX),
            nextScaleY / Math.max(0.05, origScaleY)
          );
          nextScaleX = Number((origScaleX * ratio).toFixed(3));
          nextScaleY = Number((origScaleY * ratio).toFixed(3));
        }
      }

      nextScaleX = Math.max(0.15, Math.min(6.0, nextScaleX));
      nextScaleY = Math.max(0.15, Math.min(6.0, nextScaleY));

      let shiftLocalX = 0;
      let shiftLocalY = 0;
      if (!symmetric) {
        const dW = (nextScaleX - origScaleX) * baseVisualW;
        const dH = (nextScaleY - origScaleY) * baseVisualH;
        if (handle.includes('e')) shiftLocalX = dW / 2;
        if (handle.includes('w')) shiftLocalX = -dW / 2;
        if (handle.includes('s')) shiftLocalY = dH / 2;
        if (handle.includes('n')) shiftLocalY = -dH / 2;
      }

      const fwdRad = ((rotationDeg || 0) * Math.PI) / 180;
      const nextX = Math.round(origX + shiftLocalX * Math.cos(fwdRad) - shiftLocalY * Math.sin(fwdRad));
      const nextY = Math.round(origY + shiftLocalX * Math.sin(fwdRad) + shiftLocalY * Math.cos(fwdRad));

      const nextResizeList = canvasItemsRef.current.map((item) =>
        item.id === id
          ? {
              ...item,
              x: nextX,
              y: nextY,
              scale: Number(((nextScaleX + nextScaleY) / 2).toFixed(3)),
              scaleX: nextScaleX,
              scaleY: nextScaleY,
            }
          : item
      );
      canvasItemsRef.current = nextResizeList;
      setCanvasItems(nextResizeList);
      return;
    }

    if (isPanning) {
      setPan({
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      });
    } else if (draggingItemRef.current) {
      pendingPointerRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
      if (dragRafRef.current === null) {
        dragRafRef.current = window.requestAnimationFrame(() => {
          dragRafRef.current = null;
          const dragState = draggingItemRef.current;
          const pt = pendingPointerRef.current;
          if (!dragState || !pt) return;
          const {
            startX,
            startY,
            origPositions,
            movingMeta,
            finalPositions,
            origBounds,
            stationaryBoxes,
            clusterBounds,
          } = dragState;
          const rawDx = (pt.clientX - startX) / zoom;
          const rawDy = (pt.clientY - startY) / zoom;

          let finalDx = rawDx;
          let finalDy = rawDy;
          const guides: SmartSnapGuide[] = [];

          if (smartSnapEnabled && !pt.altKey && origBounds) {
            const scalePx = getCanvasPixelsPerMm(nestingConfig.sheetWidth, nestingConfig.sheetHeight);
            const sheetWidthPxLocal = nestingConfig.sheetWidth * scalePx;
            const sheetHeightPxLocal = nestingConfig.sheetHeight * scalePx;
            const sheetHalfW = sheetWidthPxLocal / 2;
            const sheetHalfH = sheetHeightPxLocal / 2;
            const sheetGapPx = MULTI_SHEET_GAP_MM * scalePx;
            const sheetStridePx = sheetWidthPxLocal + sheetGapPx;
            const marginPx = nestingConfig.sheetMargin * scalePx;
            const spacingPx = nestingConfig.partSpacing * scalePx;
            const snapThreshold = Math.max(7, Math.min(18, 11 / Math.sqrt(Math.max(0.25, zoom))));

            const {
              left: origLeft,
              right: origRight,
              top: origTop,
              bottom: origBottom,
              centerX: origCenterX,
              centerY: origCenterY,
            } = origBounds;
            const candLeft = origLeft + rawDx;
            const candRight = origRight + rawDx;
            const candCenterX = origCenterX + rawDx;
            const candTop = origTop + rawDy;
            const candBottom = origBottom + rawDy;
            const candCenterY = origCenterY + rawDy;

            // Detect active sheet so snapping works smoothly on Sheet 1, Sheet 2+, etc.
            const activeSheetIdx = Math.max(0, Math.floor((candCenterX + sheetHalfW + sheetGapPx * 0.5) / Math.max(1, sheetStridePx)));
            const sheetLeftPx = -sheetHalfW + activeSheetIdx * sheetStridePx;
            const sheetRightPx = sheetLeftPx + sheetWidthPxLocal;
            const sheetCenterXPx = sheetLeftPx + sheetHalfW;
            const sheetTopPx = -sheetHalfH;
            const sheetBottomPx = sheetHalfH;
            const sheetTag = activeSheetIdx > 0 ? ` [لوح ${activeSheetIdx + 1}]` : '';
            const toOriginXMm = (px: number) => Number(((px - sheetLeftPx) / scalePx).toFixed(1));
            const toOriginYMm = (px: number) => Number(((sheetBottomPx - px) / scalePx).toFixed(1));

            interface SnapCandidate {
              delta: number;
              guidePos: number;
              kind: SmartSnapGuide['kind'];
              label: string;
              priority: number;
              score: number;
            }

            let bestX: SnapCandidate | null = null;
            let bestY: SnapCandidate | null = null;
            const considerSnap = (
              current: SnapCandidate | null,
              delta: number,
              guidePos: number,
              kind: SmartSnapGuide['kind'],
              label: string,
              priority: number,
              thresholdScale = 1.0
            ): SnapCandidate | null => {
              const effThresh = snapThreshold * thresholdScale;
              const absD = Math.abs(delta);
              if (absD > effThresh) return current;
              // Weighted score favors Origin/Edges > User Guides > Items > Center > Grid smoothly
              const score = absD + (priority - 1) * Math.max(1.2, snapThreshold * 0.22);
              if (!current || score < current.score - 0.01) {
                return { delta, guidePos, kind, label, priority, score };
              }
              return current;
            };
            const tryX = (
              delta: number,
              guidePos: number,
              kind: SmartSnapGuide['kind'],
              label: string,
              priority = 3,
              thresholdScale = 1.0
            ) => {
              bestX = considerSnap(bestX, delta, guidePos, kind, label, priority, thresholdScale);
            };
            const tryY = (
              delta: number,
              guidePos: number,
              kind: SmartSnapGuide['kind'],
              label: string,
              priority = 3,
              thresholdScale = 1.0
            ) => {
              bestY = considerSnap(bestY, delta, guidePos, kind, label, priority, thresholdScale);
            };

            if (snapToSheetEdgesEnabled) {
              // Priority 1: Bottom-Left Origin (X=0, Y=0) & Safe Margin Start (margin, margin)
              tryX(sheetLeftPx - candLeft, sheetLeftPx, 'sheet-origin', `نقطة الأصل X: 0mm${sheetTag}`, 1, 1.25);
              tryX(sheetLeftPx + marginPx - candLeft, sheetLeftPx + marginPx, 'sheet-origin', `هامش الأصل X: ${nestingConfig.sheetMargin}mm${sheetTag}`, 1, 1.15);
              tryX(sheetRightPx - candRight, sheetRightPx, 'sheet-edge', `حافة اللوح اليمنى X: ${nestingConfig.sheetWidth}mm${sheetTag}`, 2, 1.05);
              tryX(sheetRightPx - marginPx - candRight, sheetRightPx - marginPx, 'sheet-edge', `هامش أيمن X: ${nestingConfig.sheetWidth - nestingConfig.sheetMargin}mm${sheetTag}`, 2, 1.0);
              tryX(sheetCenterXPx - candCenterX, sheetCenterXPx, 'sheet-center', `منتصف اللوح X: ${Number((nestingConfig.sheetWidth / 2).toFixed(1))}mm${sheetTag}`, 4, 1.0);

              tryY(sheetBottomPx - candBottom, sheetBottomPx, 'sheet-origin', `نقطة الأصل Y: 0mm${sheetTag}`, 1, 1.25);
              tryY(sheetBottomPx - marginPx - candBottom, sheetBottomPx - marginPx, 'sheet-origin', `هامش الأصل Y: ${nestingConfig.sheetMargin}mm${sheetTag}`, 1, 1.15);
              tryY(sheetTopPx - candTop, sheetTopPx, 'sheet-edge', `حافة اللوح العلوية Y: ${nestingConfig.sheetHeight}mm${sheetTag}`, 2, 1.05);
              tryY(sheetTopPx + marginPx - candTop, sheetTopPx + marginPx, 'sheet-edge', `هامش علوي Y: ${nestingConfig.sheetHeight - nestingConfig.sheetMargin}mm${sheetTag}`, 2, 1.0);
              tryY(0 - candCenterY, 0, 'sheet-center', `منتصف اللوح Y: ${Number((nestingConfig.sheetHeight / 2).toFixed(1))}mm${sheetTag}`, 4, 1.0);
            }

            if (snapToItemCentersEnabled) {
              for (let i = 0; i < stationaryBoxes.length; i++) {
                const ob = stationaryBoxes[i];
                tryX(ob.left - candLeft, ob.left, 'item-edge', `محاذاة يسرى X: ${toOriginXMm(ob.left)}mm`, 3);
                tryX(ob.right - candRight, ob.right, 'item-edge', `محاذاة يمنى X: ${toOriginXMm(ob.right)}mm`, 3);
                tryX(ob.right + spacingPx - candLeft, ob.right + spacingPx, 'item-edge', `تباعد قص (${nestingConfig.partSpacing}mm)`, 3);
                tryX(ob.left - spacingPx - candRight, ob.left - spacingPx, 'item-edge', `تباعد قص (${nestingConfig.partSpacing}mm)`, 3);
                tryX(ob.x - candCenterX, ob.x, 'item-center', `مركز قطعة (${ob.name})`, 3.4);

                tryY(ob.bottom - candBottom, ob.bottom, 'item-edge', `محاذاة سفلية Y: ${toOriginYMm(ob.bottom)}mm`, 3);
                tryY(ob.top - candTop, ob.top, 'item-edge', `محاذاة علوية Y: ${toOriginYMm(ob.top)}mm`, 3);
                tryY(ob.top - spacingPx - candBottom, ob.top - spacingPx, 'item-edge', `تباعد قص (${nestingConfig.partSpacing}mm)`, 3);
                tryY(ob.bottom + spacingPx - candTop, ob.bottom + spacingPx, 'item-edge', `تباعد قص (${nestingConfig.partSpacing}mm)`, 3);
                tryY(ob.y - candCenterY, ob.y, 'item-center', `مركز قطعة (${ob.name})`, 3.4);
              }
            }

            if (showAxes) {
              for (let i = 0; i < userGuides.length; i++) {
                const ug = userGuides[i];
                if (ug.axis === 'x') {
                  const gOriginXMm = Number((ug.mm + nestingConfig.sheetWidth / 2).toFixed(1));
                  tryX(ug.pos - candLeft, ug.pos, 'user-guide', `حافة لخط إرشاد X: ${gOriginXMm}mm`, 2, 1.05);
                  tryX(ug.pos - candRight, ug.pos, 'user-guide', `حافة لخط إرشاد X: ${gOriginXMm}mm`, 2, 1.05);
                  tryX(ug.pos - candCenterX, ug.pos, 'user-guide', `خط إرشاد عمودي X: ${gOriginXMm}mm`, 2.1, 1.05);
                } else {
                  const gOriginYMm = Number((nestingConfig.sheetHeight / 2 - ug.mm).toFixed(1));
                  tryY(ug.pos - candBottom, ug.pos, 'user-guide', `حافة لخط إرشاد Y: ${gOriginYMm}mm`, 2, 1.05);
                  tryY(ug.pos - candTop, ug.pos, 'user-guide', `حافة لخط إرشاد Y: ${gOriginYMm}mm`, 2, 1.05);
                  tryY(ug.pos - candCenterY, ug.pos, 'user-guide', `خط إرشاد أفقي Y: ${gOriginYMm}mm`, 2.1, 1.05);
                }
              }
            }

            if (snapToGridEnabled && snapGridStepMm > 0) {
              const gridStepPx = Math.max(1, snapGridStepMm * scalePx);
              // Snap strictly relative to Bottom-Left Origin (sheetLeftPx, sheetBottomPx) matching rendered SVG grid!
              const snapXFromOrigin = (px: number) => {
                const relMm = Math.round((px - sheetLeftPx) / gridStepPx) * snapGridStepMm;
                return { pos: sheetLeftPx + relMm * scalePx, mm: relMm };
              };
              const snapYFromOrigin = (px: number) => {
                const relMm = Math.round((sheetBottomPx - px) / gridStepPx) * snapGridStepMm;
                return { pos: sheetBottomPx - relMm * scalePx, mm: relMm };
              };

              const gLeft = snapXFromOrigin(candLeft);
              const gRight = snapXFromOrigin(candRight);
              const gCenterX = snapXFromOrigin(candCenterX);
              const gBottom = snapYFromOrigin(candBottom);
              const gTop = snapYFromOrigin(candTop);
              const gCenterY = snapYFromOrigin(candCenterY);

              // Prioritize bottom-left corner edges (left/bottom) over center/opposite edges
              tryX(gLeft.pos - candLeft, gLeft.pos, 'grid', `شبكة X: ${gLeft.mm}mm`, 5, 0.72);
              tryX(gRight.pos - candRight, gRight.pos, 'grid', `شبكة X: ${gRight.mm}mm`, 5.2, 0.65);
              tryX(gCenterX.pos - candCenterX, gCenterX.pos, 'grid', `مركز الشبكة X: ${gCenterX.mm}mm`, 5.3, 0.62);

              tryY(gBottom.pos - candBottom, gBottom.pos, 'grid', `شبكة Y: ${gBottom.mm}mm`, 5, 0.72);
              tryY(gTop.pos - candTop, gTop.pos, 'grid', `شبكة Y: ${gTop.mm}mm`, 5.2, 0.65);
              tryY(gCenterY.pos - candCenterY, gCenterY.pos, 'grid', `مركز الشبكة Y: ${gCenterY.mm}mm`, 5.3, 0.62);
            }

            if (bestX) {
              const bx = bestX as SnapCandidate;
              finalDx = rawDx + bx.delta;
              guides.push({ id: 'snap-x', axis: 'x', pos: bx.guidePos, kind: bx.kind, label: bx.label });
            }
            if (bestY) {
              const by = bestY as SnapCandidate;
              finalDy = rawDy + by.delta;
              guides.push({ id: 'snap-y', axis: 'y', pos: by.guidePos, kind: by.kind, label: by.label });
            }

            const movingW = origRight - origLeft;
            const movingH = origBottom - origTop;
            const curCx = origCenterX + finalDx;
            const curCy = origCenterY + finalDy;
            const nextPockets: { id: string; x: number; y: number; w: number; h: number; active: boolean }[] = [];

            if (snapToPocketsEnabled && stationaryBoxes.length > 0 && clusterBounds) {
              const clMinX = Math.max(sheetLeftPx + marginPx, clusterBounds.minX);
              const clMaxX = Math.min(sheetRightPx - marginPx, clusterBounds.maxX);
              const clMinY = Math.max(sheetTopPx + marginPx, clusterBounds.minY);
              const clMaxY = Math.min(sheetBottomPx - marginPx, clusterBounds.maxY);
              const searchRadX = movingW * 2.2 + 160;
              const searchRadY = movingH * 2.2 + 160;
              const seenPocket = new Set<string>();

              for (let i = 0; i < stationaryBoxes.length && nextPockets.length < 6; i++) {
                const ob = stationaryBoxes[i];
                if (
                  Math.abs(ob.x - curCx) > searchRadX + (ob.right - ob.left) * 0.5 ||
                  Math.abs(ob.y - curCy) > searchRadY + (ob.bottom - ob.top) * 0.5
                ) {
                  continue;
                }
                // Bottom-left aligned smart pockets: right/left aligned to ob.bottom, and stacked ABOVE ob.top
                const localCandidates = [
                  { x: ob.right + spacingPx + movingW * 0.5, y: ob.bottom - movingH * 0.5 },
                  { x: ob.left - spacingPx - movingW * 0.5, y: ob.bottom - movingH * 0.5 },
                  { x: ob.left + movingW * 0.5, y: ob.top - spacingPx - movingH * 0.5 },
                ];
                for (let c = 0; c < localCandidates.length && nextPockets.length < 6; c++) {
                  const rp = localCandidates[c];
                  const l = rp.x - movingW * 0.5;
                  const r = rp.x + movingW * 0.5;
                  const t = rp.y - movingH * 0.5;
                  const bt = rp.y + movingH * 0.5;
                  if (l < clMinX - 2 || r > clMaxX + 2 || t < clMinY - 2 || bt > clMaxY + 2) continue;
                  if (l < sheetLeftPx + marginPx || r > sheetRightPx - marginPx || t < sheetTopPx + marginPx || bt > sheetBottomPx - marginPx) continue;
                  let hitsOther = false;
                  for (let j = 0; j < stationaryBoxes.length; j++) {
                    const sb = stationaryBoxes[j];
                    if (!(r + spacingPx * 0.4 < sb.left || l - spacingPx * 0.4 > sb.right || bt + spacingPx * 0.4 < sb.top || t - spacingPx * 0.4 > sb.bottom)) {
                      hitsOther = true;
                      break;
                    }
                  }
                  if (hitsOther) continue;
                  const pk = `${Math.round(rp.x / 12)}_${Math.round(rp.y / 12)}`;
                  if (seenPocket.has(pk)) continue;
                  seenPocket.add(pk);
                  const dist = Math.hypot(rp.x - curCx, rp.y - curCy);
                  nextPockets.push({
                    id: `pkt_${pk}`,
                    x: rp.x,
                    y: rp.y,
                    w: movingW,
                    h: movingH,
                    active: dist <= snapThreshold * 2.0,
                  });
                }
              }

              let bestPocket: (typeof nextPockets)[number] | null = null;
              let bestPocketScore = Infinity;
              for (let i = 0; i < nextPockets.length; i++) {
                const pk = nextPockets[i];
                if (!pk.active) continue;
                const d = Math.hypot(pk.x - (origCenterX + rawDx), pk.y - (origCenterY + rawDy));
                const originBias = Math.hypot(pk.x - sheetLeftPx, sheetBottomPx - pk.y) * 0.015;
                if (d + originBias < bestPocketScore) {
                  bestPocketScore = d + originBias;
                  bestPocket = pk;
                }
              }
              if (bestPocket) {
                finalDx = bestPocket.x - origCenterX;
                finalDy = bestPocket.y - origCenterY;
                const pkXMm = toOriginXMm(bestPocket.x - bestPocket.w * 0.5);
                const pkYMm = toOriginYMm(bestPocket.y + bestPocket.h * 0.5);
                // Replace stale axis guides with aligned bottom-left pocket lock lines
                guides.length = 0;
                guides.push({
                  id: 'snap-pocket-x',
                  axis: 'x',
                  pos: bestPocket.x - bestPocket.w * 0.5,
                  kind: 'item-edge',
                  label: `جيب ذكي X: ${pkXMm}mm`,
                });
                guides.push({
                  id: 'snap-pocket-y',
                  axis: 'y',
                  pos: bestPocket.y + bestPocket.h * 0.5,
                  kind: 'item-edge',
                  label: `جيب ذكي Y: ${pkYMm}mm (${nestingConfig.partSpacing}mm ✓)`,
                });
              }
            }

            const pSig = nextPockets.map((p) => `${p.id}:${p.active ? 1 : 0}`).join('|');
            if (pSig !== lastPocketSigRef.current) {
              lastPocketSigRef.current = pSig;
              setActivePocketGuides(nextPockets);
            }

            if (stationaryBoxes.length > 0) {
              const finalL = origLeft + finalDx;
              const finalR = origRight + finalDx;
              const finalT = origTop + finalDy;
              const finalB = origBottom + finalDy;
              let bestGapPx = Infinity;
              let badgeX = (finalL + finalR) * 0.5;
              let badgeY = finalT - 18;
              for (let i = 0; i < stationaryBoxes.length; i++) {
                const ob = stationaryBoxes[i];
                const gx = Math.max(0, ob.left - finalR, finalL - ob.right);
                const gy = Math.max(0, ob.top - finalB, finalT - ob.bottom);
                const gap = gx === 0 && gy === 0 ? -1 : Math.hypot(gx, gy);
                if (gap < bestGapPx) {
                  bestGapPx = gap;
                  badgeX =
                    finalR < ob.left
                      ? (finalR + ob.left) * 0.5
                      : ob.right < finalL
                      ? (ob.right + finalL) * 0.5
                      : (Math.max(finalL, ob.left) + Math.min(finalR, ob.right)) * 0.5;
                  badgeY =
                    finalB < ob.top
                      ? (finalB + ob.top) * 0.5
                      : ob.bottom < finalT
                      ? (ob.bottom + finalT) * 0.5
                      : Math.min(finalT, ob.top) - 16;
                }
              }
              if (Number.isFinite(bestGapPx) && bestGapPx <= 80 * scalePx) {
                const distMm = bestGapPx < 0 ? 0 : Number((bestGapPx / scalePx).toFixed(1));
                const bx = Math.round(badgeX);
                const by = Math.round(badgeY);
                const isOv = bestGapPx < 0;
                const isSafe = distMm >= Math.max(1.0, nestingConfig.partSpacing - 0.3);
                const cSig = `${distMm}|${bx}|${by}|${isOv ? 1 : 0}`;
                if (cSig !== lastClearanceSigRef.current) {
                  lastClearanceSigRef.current = cSig;
                  setLiveDragClearance({ distMm, x: bx, y: by, isOverlap: isOv, isSafe });
                }
              } else if (lastClearanceSigRef.current !== '') {
                lastClearanceSigRef.current = '';
                setLiveDragClearance(null);
              }
            } else if (lastClearanceSigRef.current !== '') {
              lastClearanceSigRef.current = '';
              setLiveDragClearance(null);
            }
          } else {
            if (lastPocketSigRef.current !== '') {
              lastPocketSigRef.current = '';
              setActivePocketGuides([]);
            }
            if (lastClearanceSigRef.current !== '') {
              lastClearanceSigRef.current = '';
              setLiveDragClearance(null);
            }
          }

          const gSig = guides.map((g) => `${g.id}:${g.pos}:${g.kind}`).join('|');
          if (gSig !== lastSnapSigRef.current) {
            lastSnapSigRef.current = gSig;
            setActiveSnapGuides(guides);
          }

          // GPU-composited direct DOM transform update — sub-pixel precision preserves exact bottom-left snap alignment
          for (let i = 0; i < movingMeta.length; i++) {
            const m = movingMeta[i];
            const orig = origPositions[m.id];
            if (!orig) continue;
            const nx = Number((orig.x + finalDx).toFixed(2));
            const ny = Number((orig.y + finalDy).toFixed(2));
            finalPositions[m.id] = { x: nx, y: ny };
            const node = itemDomRefs.current.get(m.id);
            if (node) {
              node.style.transform = `translate3d(${nx}px, ${ny}px, 0) rotate(${m.rotation}deg) scale(${m.sx}, ${m.sy})`;
            }
          }
        });
      }
    }
  };

  const handleCanvasMouseUp = () => {
    if (boxZoomRect) {
      const el = canvasViewportRef.current;
      const { startX, startY, currX, currY } = boxZoomRect;
      setBoxZoomRect(null);
      setBoxZoomActive(false);
      if (el) {
        const rect = el.getBoundingClientRect();
        const w = Math.abs(currX - startX);
        const h = Math.abs(currY - startY);
        if (w > 18 && h > 18) {
          const midScreenX = (startX + currX) / 2 - rect.width / 2;
          const midScreenY = (startY + currY) / 2 - rect.height / 2;
          const worldCenterX = (midScreenX - pan.x) / zoom;
          const worldCenterY = (midScreenY - pan.y) / zoom;
          const worldW = w / zoom;
          const worldH = h / zoom;
          const availW = Math.max(260, rect.width - 90);
          const availH = Math.max(200, rect.height - 90);
          const targetZoom = Math.min(12, Math.max(0.2, Number(Math.min(availW / worldW, availH / worldH).toFixed(2))));
          setZoom(targetZoom);
          setPan({
            x: -Math.round(worldCenterX * targetZoom),
            y: -Math.round(worldCenterY * targetZoom),
          });
        }
      }
      return;
    }
    setIsPanning(false);
    setIsDraggingCanvasItem(false);
    setIsRotatingCanvasItem(false);
    setIsResizingCanvasItem(false);
    setActiveSnapGuides([]);
    draggingGuideRef.current = null;
    if (resizingItemRef.current) {
      const { id, origScaleX, origScaleY, origWidthMm, origHeightMm, snapshot } = resizingItemRef.current;
      const resizedItem = canvasItemsRef.current.find((item) => item.id === id);
      resizingItemRef.current = null;

      if (
        resizedItem &&
        (Math.abs((resizedItem.scaleX ?? 1) - origScaleX) > 0.002 ||
          Math.abs((resizedItem.scaleY ?? 1) - origScaleY) > 0.002)
      ) {
        setHistoryPast((past) => [...past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot]);
        setHistoryFuture([]);

        // If Smart Parametric CAD Resize mode is active, bake the new millimeter W × H into the parametric engine
        const resolved = resolveToolForKey(resizedItem.toolKey, resizedItem.categoryKey);
        const activeTool = resolved?.tool || currentTool;
        if (
          parametricResizeMode &&
          activeTool.params.some((p) => p.id === 'width' || p.id === 'height' || p.id === 'diameter')
        ) {
          const targetW = Math.max(20, Math.round(origWidthMm * (resizedItem.scaleX ?? 1)));
          const targetH = Math.max(20, Math.round(origHeightMm * (resizedItem.scaleY ?? 1)));
          const baseParams =
            resizedItem.paramValues && Object.keys(resizedItem.paramValues).length > 0
              ? resizedItem.paramValues
              : paramValues;
          const nextParams = { ...baseParams };
          if ('diameter' in nextParams && !('width' in nextParams)) {
            nextParams.diameter = Math.round((targetW + targetH) / 2);
          } else {
            if ('width' in nextParams) nextParams.width = targetW;
            if ('height' in nextParams) nextParams.height = targetH;
          }
          setParamValues(nextParams);
          const output = executeAxisLabEngine(resizedItem.toolKey, activeTool.engine, nextParams);
          const nextBakedList = canvasItemsRef.current.map((item) =>
            item.id === id
              ? {
                  ...item,
                  svg: output.svg,
                  dxf: output.dxf,
                  widthMm: output.widthMm,
                  heightMm: output.heightMm,
                  scale: 1,
                  scaleX: 1,
                  scaleY: 1,
                  paramValues: cloneParamValues(nextParams) || { ...nextParams },
                }
              : item
          );
          canvasItemsRef.current = nextBakedList;
          setCanvasItems(nextBakedList);
        }
      }
    }
    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
      const pt = pendingPointerRef.current;
      if (pt && draggingItemRef.current && Object.keys(draggingItemRef.current.finalPositions).length === 0) {
        const { startX, startY, origPositions, movingMeta, finalPositions } = draggingItemRef.current;
        const rawDx = (pt.clientX - startX) / zoom;
        const rawDy = (pt.clientY - startY) / zoom;
        if (Math.hypot(rawDx, rawDy) > 1.5) {
          for (let i = 0; i < movingMeta.length; i++) {
            const m = movingMeta[i];
            const orig = origPositions[m.id];
            if (!orig) continue;
            finalPositions[m.id] = { x: Math.round(orig.x + rawDx), y: Math.round(orig.y + rawDy) };
          }
        }
      }
    }
    pendingPointerRef.current = null;
    if (rotatingItemRef.current) {
      const { id, origItems, finalStates, snapshot } = rotatingItemRef.current;
      const committedStates = { ...finalStates };
      const finalPrimary = committedStates[id];
      const orig = origItems[id];
      if (
        finalPrimary &&
        orig &&
        (finalPrimary.rotation !== orig.rotation ||
          finalPrimary.x !== orig.x ||
          finalPrimary.y !== orig.y)
      ) {
        setHistoryPast((past) => [...past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot]);
        setHistoryFuture([]);
        const nextRotList = canvasItemsRef.current.map((item) => {
          const st = committedStates[item.id];
          return st ? { ...item, x: st.x, y: st.y, rotation: st.rotation } : item;
        });
        canvasItemsRef.current = nextRotList;
        setCanvasItems(nextRotList);
      }
      rotatingItemRef.current = null;
    }
    if (draggingItemRef.current) {
      const { id, origPositions, finalPositions, snapshot } = draggingItemRef.current;
      const committedPositions = { ...finalPositions };
      const movedPrimary = committedPositions[id];
      const orig = origPositions[id];
      if (movedPrimary && orig && (movedPrimary.x !== orig.x || movedPrimary.y !== orig.y)) {
        setHistoryPast((past) => [...past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot]);
        setHistoryFuture([]);
        const nextDragList = canvasItemsRef.current.map((item) => {
          const pos = committedPositions[item.id];
          return pos ? { ...item, x: pos.x, y: pos.y } : item;
        });
        canvasItemsRef.current = nextDragList;
        setCanvasItems(nextDragList);
      }
      draggingItemRef.current = null;
      lastSnapSigRef.current = '';
      lastPocketSigRef.current = '';
      lastClearanceSigRef.current = '';
      setActivePocketGuides([]);
      setLiveDragClearance(null);
    }
  };

  const getCodeFileContent = () => {
    if (!codeBundle) return '// جارٍ تحميل الحزمة...';
    switch (selectedCodeFile) {
      case 'index.html':
        return codeBundle.indexHtml;
      case 'styles.css':
        return codeBundle.stylesCss;
      case 'renderer.js':
        return codeBundle.rendererJs;
    }
  };

  const copyCodeToClipboard = (fileName: string, code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedFile(fileName);
    setTimeout(() => setCopiedFile(null), 2000);
  };

  const activeCanvasItem = canvasItems.find((i) => i.id === selectedItemId) || canvasItems[0];
  const activeItemPreset = resolveItemMaterialPreset(activeCanvasItem);
  const activeItemLayers = resolvePresetLayerConfig(activeItemPreset);
  const dxfPreviewSummary = dxfConfigOpen ? buildCombinedMultiLayerDXF().layerSummary : [];
  const pxPerMm = getCanvasPixelsPerMm(nestingConfig.sheetWidth, nestingConfig.sheetHeight);
  const sheetWidthPx = Math.round(nestingConfig.sheetWidth * pxPerMm);
  const sheetHeightPx = Math.round(nestingConfig.sheetHeight * pxPerMm);

  // Zoom to Fit Entire Laser Sheet Boundary in Viewport
  const handleZoomToFitSheet = () => {
    const availW = Math.max(320, viewportSize.width - 120);
    const availH = Math.max(240, viewportSize.height - 120);
    const fitZ = Math.min(availW / Math.max(100, sheetWidthPx), availH / Math.max(100, sheetHeightPx));
    const targetZoom = Number(Math.max(0.2, Math.min(3.5, fitZ)).toFixed(2));
    setZoom(targetZoom);
    setPan({ x: 0, y: 0 });
  };

  // Isolated AutoCAD-style Controls Layer (zero modification to existing handlers)
  const cadControlsStateRef = useRef({
    canvasItems,
    selectedItemIds,
    zoom,
    pan,
    pxPerMm,
    sheetWidth: nestingConfig.sheetWidth,
    sheetHeight: nestingConfig.sheetHeight,
    isSpaceHandHeld,
    isPanning,
    boxZoomActive,
    isDraggingCanvasItem,
    isRotatingCanvasItem,
    isResizingCanvasItem,
  });
  cadControlsStateRef.current = {
    canvasItems,
    selectedItemIds,
    zoom,
    pan,
    pxPerMm,
    sheetWidth: nestingConfig.sheetWidth,
    sheetHeight: nestingConfig.sheetHeight,
    isSpaceHandHeld,
    isPanning,
    boxZoomActive,
    isDraggingCanvasItem,
    isRotatingCanvasItem,
    isResizingCanvasItem,
  };

  useEffect(() => {
    if (!ENABLE_CAD_CONTROLS) return;
    const viewportEl = canvasViewportRef.current;
    if (!viewportEl) return;
    const handle = initAxisCadControls(viewportEl, {
      isDisabled: () => hydrationGuardRef.current.isHydrating(),
      isPanModeActive: () =>
        cadControlsStateRef.current.isSpaceHandHeld || cadControlsStateRef.current.isPanning,
      isActiveToolBlocking: () =>
        cadControlsStateRef.current.boxZoomActive ||
        cadControlsStateRef.current.isDraggingCanvasItem ||
        cadControlsStateRef.current.isRotatingCanvasItem ||
        cadControlsStateRef.current.isResizingCanvasItem,
      getItems: () => cadControlsStateRef.current.canvasItems,
      getSelectedIds: () => cadControlsStateRef.current.selectedItemIds,
      getViewportTransform: () => {
        const s = cadControlsStateRef.current;
        return {
          zoom: s.zoom,
          panX: s.pan.x,
          panY: s.pan.y,
          pxPerMm: s.pxPerMm,
          sheetWidthMm: s.sheetWidth,
          sheetHeightMm: s.sheetHeight,
        };
      },
      onSelectionChange: (ids) => {
        if (!ids || ids.length === 0) {
          setSelectedItemId(null);
          setSelectedItemIds([]);
        } else {
          setSelectedItemIds(ids);
          setSelectedItemId(ids[0]);
        }
      },
      onViewportChange: ({ zoom: nextZ, panX, panY }) => {
        setZoom(nextZ);
        setPan({ x: panX, y: panY });
      },
      // Conflict guards: disable handlers already wired in App.tsx to prevent duplicate firing
      enableWindowCrossingSelection: true,
      enableEmptyClickDeselect: true,
      enableMiddleDoubleClickZoomExtents: true,
      enableEscape: true,
      enableWheelZoom: false,
      enableMiddleMousePan: false,
      enableSpacePan: false,
      enableDelete: false,
      enableArrows: false,
      enableSelectAll: false,
    });
    return () => handle.dispose();
  }, [activeTab]);

  // Focus & Center the Selected Element (or All Elements) in the Middle of the Screen (Shortcut: Z)
  const handleFocusSelectedOnScreen = (forceAllItems = false) => {
    if (canvasItems.length === 0) {
      handleZoomToFitSheet();
      return;
    }

    const selectedTargets = forceAllItems
      ? canvasItems
      : canvasItems.filter((item) =>
          selectedItemIds.length > 0
            ? selectedItemIds.includes(item.id)
            : selectedItemId
            ? item.id === selectedItemId
            : true
        );
    const targets = selectedTargets.length > 0 ? selectedTargets : canvasItems;

    let minLeft = Infinity;
    let maxRight = -Infinity;
    let minTop = Infinity;
    let maxBottom = -Infinity;

    for (const item of targets) {
      const box = getItemVisualBox(item);
      minLeft = Math.min(minLeft, box.left);
      maxRight = Math.max(maxRight, box.right);
      minTop = Math.min(minTop, box.top);
      maxBottom = Math.max(maxBottom, box.bottom);
    }

    const cx = (minLeft + maxRight) / 2;
    const cy = (minTop + maxBottom) / 2;
    const boxW = Math.max(45, maxRight - minLeft);
    const boxH = Math.max(45, maxBottom - minTop);

    const availW = Math.max(320, viewportSize.width - 140);
    const availH = Math.max(240, viewportSize.height - 140);
    const rawFitZoom = Math.min(availW / boxW, availH / boxH);
    const targetZoom = Number(Math.max(0.35, Math.min(4.5, rawFitZoom * 0.88)).toFixed(2));

    setZoom(targetZoom);
    setPan({
      x: -Math.round(cx * targetZoom),
      y: -Math.round(cy * targetZoom),
    });
  };

  const isTargetOffScreenOrTiny = useMemo(() => {
    if (!activeCanvasItem) return false;
    const screenOffsetX = pan.x + activeCanvasItem.x * zoom;
    const screenOffsetY = pan.y + activeCanvasItem.y * zoom;
    const halfVw = Math.max(220, viewportSize.width * 0.42);
    const halfVh = Math.max(160, viewportSize.height * 0.42);
    return (
      zoom < 0.55 ||
      Math.abs(screenOffsetX) > halfVw ||
      Math.abs(screenOffsetY) > halfVh
    );
  }, [activeCanvasItem, pan.x, pan.y, zoom, viewportSize.width, viewportSize.height]);

  const multiSelectionInfo = useMemo(() => {
    const selectedList = canvasItems.filter(
      (item) => selectedItemIds.includes(item.id) && !item.locked
    );
    if (selectedList.length <= 1) return null;

    let minLeft = Infinity;
    let maxRight = -Infinity;
    let minTop = Infinity;
    let maxBottom = -Infinity;
    let sumW = 0;
    let sumH = 0;

    for (const item of selectedList) {
      const sx = item.scaleX ?? item.scale ?? 1;
      const sy = item.scaleY ?? item.scale ?? 1;
      const baseW = Math.max(2, item.widthMm * pxPerMm) * sx;
      const baseH = Math.max(2, item.heightMm * pxPerMm) * sy;
      const rad = ((item.rotation || 0) * Math.PI) / 180;
      const cosA = Math.abs(Math.cos(rad));
      const sinA = Math.abs(Math.sin(rad));
      const boxW = Math.max(2, baseW * cosA + baseH * sinA);
      const boxH = Math.max(2, baseW * sinA + baseH * cosA);

      minLeft = Math.min(minLeft, item.x - boxW / 2);
      maxRight = Math.max(maxRight, item.x + boxW / 2);
      minTop = Math.min(minTop, item.y - boxH / 2);
      maxBottom = Math.max(maxBottom, item.y + boxH / 2);

      const itemW = item.widthMm * sx;
      const itemH = item.heightMm * sy;
      sumW += itemW * cosA + itemH * sinA;
      sumH += itemW * sinA + itemH * cosA;
    }

    const safePxPerMm = Math.max(0.05, pxPerMm);
    const totalWidthMm = Math.round(((maxRight - minLeft) / safePxPerMm) * 10) / 10;
    const totalHeightMm = Math.round(((maxBottom - minTop) / safePxPerMm) * 10) / 10;

    return {
      partsCount: selectedList.length,
      totalWidthMm,
      totalHeightMm,
      sumWidthMm: Math.round(sumW * 10) / 10,
      sumHeightMm: Math.round(sumH * 10) / 10,
    };
  }, [canvasItems, selectedItemIds, pxPerMm]);

  const svgStatsCacheRef = useRef<
    Map<
      string,
      {
        svgRef: string;
        cutCount: number;
        scoreCount: number;
        engraveCount: number;
      }
    >
  >(new Map());

  // Stable selection & non-positional geometry revision so pure (x, y) drag updates never recalculate SVG paths
  const activeSelectionKey = useMemo(
    () => `${selectedItemId ?? ''}|${selectedItemIds.join(',')}`,
    [selectedItemId, selectedItemIds]
  );

  const activeItemGeometryRevision = useMemo(() => {
    if (canvasItems.length === 0) return 'empty';
    let rev = '';
    for (let i = 0; i < canvasItems.length; i++) {
      const it = canvasItems[i];
      rev += `${it.id}:${computeSvgFingerprint(it.svg)}:${it.widthMm}:${it.heightMm}:${it.scaleX ?? it.scale ?? 1}:${it.scaleY ?? it.scale ?? 1}:${it.flipX ? 1 : 0}:${it.flipY ? 1 : 0}:${it.materialPresetId ?? ''}|`;
    }
    return rev;
  }, [canvasItems, activePresetId]);

  const selectedItemIdSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);

  // Heavy-File Spatial Index & Viewport Culling (accelerates 150-1000+ part canvases to locked 60fps)
  const isHeavyCanvas = canvasItems.length > 60;
  const suspendHeavyHitTest =
    canvasItems.length > 150 && (isPanning || isFastViewportMoving);
  const canvasSpatialIndex = useMemo(() => {
    if (canvasItems.length <= 60) return null;
    const grid = new SpatialGridIndex(200);
    const entries = new Array(canvasItems.length);
    for (let i = 0; i < canvasItems.length; i++) {
      const ci = canvasItems[i];
      const b = getItemVisualBox(ci);
      entries[i] = { id: ci.id, minX: b.left, minY: b.top, maxX: b.right, maxY: b.bottom };
    }
    grid.rebuild(entries);
    return grid;
  }, [canvasItems, pxPerMm]);

  const visibleCanvasItems = useMemo(() => {
    if (canvasItems.length <= 80 || !canvasSpatialIndex) return canvasItems;
    const safeZoom = Math.max(0.08, zoom);
    const overscanWorld = 240 / safeZoom;
    const halfW = (viewportSize.width * 0.5) / safeZoom;
    const halfH = (viewportSize.height * 0.5) / safeZoom;
    const centerWorldX = -pan.x / safeZoom;
    const centerWorldY = -pan.y / safeZoom;
    const inViewIds = canvasSpatialIndex.queryRect(
      centerWorldX - halfW - overscanWorld,
      centerWorldY - halfH - overscanWorld,
      centerWorldX + halfW + overscanWorld,
      centerWorldY + halfH + overscanWorld
    );
    return canvasItems.filter(
      (ci) =>
        inViewIds.has(ci.id) ||
        ci.id === selectedItemId ||
        selectedItemIdSet.has(ci.id) ||
        ((isDraggingCanvasItem || isRotatingCanvasItem || isResizingCanvasItem) &&
          draggingItemRef.current?.id === ci.id)
    );
  }, [
    canvasItems,
    canvasSpatialIndex,
    viewportSize.width,
    viewportSize.height,
    pan.x,
    pan.y,
    zoom,
    selectedItemId,
    selectedItemIdSet,
    isDraggingCanvasItem,
    isRotatingCanvasItem,
    isResizingCanvasItem,
  ]);

  const memoizedCanvasSvgCache = useMemo(() => {
    const items = canvasItemsRef.current;
    const statsCache = svgStatsCacheRef.current;
    const surfaceById = new Map<string, React.ReactNode>();
    const isBoxFaceById = new Map<string, boolean>();
    const metricsById = new Map<
      string,
      {
        widthMm: number;
        heightMm: number;
        cutCount: number;
        scoreCount: number;
        engraveCount: number;
        cutLengthMm: number;
        estimatedSeconds: number;
      }
    >();

    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const svgStr = item.svg || '';
      let cached = statsCache.get(item.id);
      if (!cached || cached.svgRef !== svgStr) {
        const fastCutAttr = svgStr.match(/data-cut-count="(\d+)"/);
        const fastScoreAttr = svgStr.match(/data-score-count="(\d+)"/);

        if (fastCutAttr || fastScoreAttr) {
          cached = {
            svgRef: svgStr,
            cutCount: fastCutAttr ? Math.max(1, parseInt(fastCutAttr[1], 10)) : 1,
            scoreCount: fastScoreAttr ? parseInt(fastScoreAttr[1], 10) : 0,
            engraveCount: 0,
          };
        } else {
          const scoreMatches =
            (svgStr.match(/data-layer="SCORE"|stroke="#3b82f6"|stroke="#0ea5e9"|<text\b/gi) || [])
              .length;
          const engraveMatches =
            (svgStr.match(/data-layer="ENGRAVE"|stroke="#f59e0b"|stroke="#eab308"/gi) || []).length;
          const totalShapeMatches =
            (svgStr.match(/<(path|rect|circle|ellipse|polygon|polyline|line)\b/gi) || []).length;
          const cutCount = Math.max(
            1,
            totalShapeMatches - Math.floor(scoreMatches * 0.5) - engraveMatches
          );
          cached = {
            svgRef: svgStr,
            cutCount,
            scoreCount: scoreMatches,
            engraveCount: engraveMatches,
          };
        }
        statsCache.set(item.id, cached);
      }

      const sx = item.scaleX ?? item.scale ?? 1;
      const sy = item.scaleY ?? item.scale ?? 1;
      const effW = Math.round(item.widthMm * sx);
      const effH = Math.round(item.heightMm * sy);
      const cutLengthMm = Math.round(
        (effW + effH) * 2 * (1 + Math.min(3.5, cached.cutCount * 0.08))
      );
      const preset = resolveItemMaterialPreset(item);
      const cutSpeed = Math.max(5, preset?.speed || 18);
      const scoreSpeed = Math.max(20, preset?.scoreSpeed || 90);
      const estimatedSeconds = Math.max(
        1,
        Math.round(cutLengthMm / cutSpeed + (cached.scoreCount * 25) / scoreSpeed)
      );

      metricsById.set(item.id, {
        widthMm: effW,
        heightMm: effH,
        cutCount: cached.cutCount,
        scoreCount: cached.scoreCount,
        engraveCount: cached.engraveCount,
        cutLengthMm,
        estimatedSeconds,
      });

      const widthPx = Math.max(2, Math.round(item.widthMm * pxPerMm * 10) / 10);
      const heightPx = Math.max(2, Math.round(item.heightMm * pxPerMm * 10) / 10);
      isBoxFaceById.set(item.id, svgStr.includes('data-panel-role'));
      surfaceById.set(
        item.id,
        <CanvasSvgSurface
          svg={svgStr}
          widthPx={widthPx}
          heightPx={heightPx}
          toolpathMode={toolpathModeEnabled}
          layerFilter={toolpathLayerFilter}
          strokePx={workspaceStrokePx}
        />
      );
    }

    return { surfaceById, isBoxFaceById, metricsById };
  }, [
    canvasItems.length,
    activeItemGeometryRevision,
    pxPerMm,
    toolpathModeEnabled,
    toolpathLayerFilter,
    workspaceStrokePx,
    materialPresets,
    activePreset,
  ]);

  const toolpathItemsSummary = useMemo<ToolpathItemSummary[]>(() => {
    const items = canvasItemsRef.current;
    if (items.length === 0) return [];
    return items.map((item, idx) => {
      const m = memoizedCanvasSvgCache.metricsById.get(item.id);
      const wMm = m?.widthMm ?? Math.round(item.widthMm);
      const hMm = m?.heightMm ?? Math.round(item.heightMm);
      const effScaleX = Math.abs(item.scaleX ?? item.scale ?? 1);
      const effScaleY = Math.abs(item.scaleY ?? item.scale ?? 1);
      return {
        id: item.id,
        orderIndex: idx + 1,
        name: item.name,
        xPx: item.x,
        yPx: item.y,
        widthMm: wMm,
        heightMm: hMm,
        widthPx: Math.max(18, Math.round(item.widthMm * pxPerMm * effScaleX)),
        heightPx: Math.max(18, Math.round(item.heightMm * pxPerMm * effScaleY)),
        rotationDeg: item.rotation || 0,
        cutCount: m?.cutCount ?? 1,
        scoreCount: m?.scoreCount ?? 0,
        engraveCount: m?.engraveCount ?? 0,
        cutLengthMm: m?.cutLengthMm ?? Math.round((item.widthMm + item.heightMm) * 2),
        estimatedSeconds: m?.estimatedSeconds ?? 1,
      };
    });
  }, [
    canvasItems.length,
    memoizedCanvasSvgCache,
    isDraggingCanvasItem,
    pxPerMm,
  ]);

  const memoizedStrategyRecommendation = useMemo(() => {
    const items = canvasItemsRef.current;
    if (items.length === 0) return null;
    return HeuristicMemoryManager.recommendStrategyForProfile(items, activePreset?.name);
  }, [
    canvasItems.length,
    activeItemGeometryRevision,
    activePreset?.name,
  ]);

  const memoizedNfpDebugItems = useMemo(() => {
    if (
      !showNfpPaths ||
      canvasItems.length === 0 ||
      isDraggingCanvasItem ||
      isRotatingCanvasItem ||
      isResizingCanvasItem
    ) {
      return [];
    }
    const targetIds =
      selectedItemIds.length > 0
        ? selectedItemIds
        : selectedItemId
        ? [selectedItemId]
        : [];
    return computeSelectedItemsNfpDebugData(
      canvasItems,
      targetIds,
      nestingConfig.sheetWidth,
      nestingConfig.sheetHeight,
      nestingConfig.partSpacing
    );
  }, [
    showNfpPaths,
    isDraggingCanvasItem,
    isRotatingCanvasItem,
    isResizingCanvasItem,
    canvasItems,
    activeSelectionKey,
    activeItemGeometryRevision,
    selectedItemId,
    selectedItemIds,
    nestingConfig.sheetWidth,
    nestingConfig.sheetHeight,
    nestingConfig.partSpacing,
  ]);

  const memoizedPreflightReport = useMemo(() => {
    if (isDraggingCanvasItem) {
      return {
        status: 'READY' as const,
        score: 100,
        checkedItems: canvasItems.length,
        minWallMm: preflightMinWallMm,
        minClearanceMm: nestingConfig.partSpacing,
        errorsCount: 0,
        warningsCount: 0,
        counts: {
          overlaps: 0,
          selfIntersections: 0,
          thinWalls: 0,
          tightClearances: 0,
          outOfBounds: 0,
          tinyDetails: 0,
        },
        issues: [],
        durationMs: 0,
      };
    }
    return runLaserPreflightCheck(canvasItems, {
      sheetWidthMm: nestingConfig.sheetWidth,
      sheetHeightMm: nestingConfig.sheetHeight,
      sheetMarginMm: nestingConfig.sheetMargin,
      partSpacingMm: nestingConfig.partSpacing,
      minWallMm: preflightMinWallMm,
      sheetGapMm: MULTI_SHEET_GAP_MM,
      activeSheetCount: Math.max(
        1,
        nestingMetrics?.sheetsUsedCount ?? 1,
        multiSheetPlan?.totalSheets ?? 1
      ),
    });
  }, [
    isDraggingCanvasItem,
    canvasItems,
    nestingConfig.sheetWidth,
    nestingConfig.sheetHeight,
    nestingConfig.sheetMargin,
    nestingConfig.partSpacing,
    preflightMinWallMm,
    preflightRecheckTick,
    nestingMetrics?.sheetsUsedCount,
    multiSheetPlan?.totalSheets,
  ]);

  const handleFocusPreflightIssue = (issue: PreflightIssue) => {
    setFocusedPreflightIssueId(issue.id);
    setShowPreflightMarkers(true);
    if (issue.itemIds.length > 0) {
      setSelectedItemId(issue.itemIds[0]);
      setSelectedItemIds(issue.itemIds);
    }
    setPan({
      x: Math.round(-issue.pointPx.x * zoom),
      y: Math.round(-issue.pointPx.y * zoom),
    });
  };

  const handleAutoFixPreflight = () => {
    if (canvasItems.length === 0) return;
    const res = autoSeparateOverlappingItems(canvasItems, {
      sheetWidthMm: nestingConfig.sheetWidth,
      sheetHeightMm: nestingConfig.sheetHeight,
      sheetMarginMm: nestingConfig.sheetMargin,
      partSpacingMm: nestingConfig.partSpacing,
      minWallMm: preflightMinWallMm,
    });
    if (res.movedCount > 0) {
      if (res.sheets && res.sheets.length > 1) {
        const sheetAreaMm2 = Math.max(1, nestingConfig.sheetWidth * nestingConfig.sheetHeight);
        const itemSheetMap: Record<string, number> = {};
        const sheetsSummary = res.sheets.map((shItems, idx) => {
          let areaMm2 = 0;
          for (const it of shItems) {
            const sx = Math.abs(Number(it.scaleX ?? it.scale ?? 1));
            const sy = Math.abs(Number(it.scaleY ?? it.scale ?? 1));
            areaMm2 += Math.max(1, (Number(it.widthMm) || 50) * sx * (Number(it.heightMm) || 50) * sy);
            itemSheetMap[it.id] = idx;
          }
          const util = Number(Math.min(100, (areaMm2 / sheetAreaMm2) * 100).toFixed(1));
          return {
            sheetIndex: idx,
            labelAr: `لوح ${idx + 1}`,
            items: shItems,
            itemCount: shItems.length,
            utilizationPercent: util,
            wastePercent: Number(Math.max(0, 100 - util).toFixed(1)),
            areaUsedCm2: Math.round(areaMm2 / 100),
          };
        });
        const avgUtil = Number(
          (sheetsSummary.reduce((acc, s) => acc + s.utilizationPercent, 0) / sheetsSummary.length).toFixed(1)
        );
        setMultiSheetPlan({
          sheets: sheetsSummary,
          totalSheets: sheetsSummary.length,
          totalItems: canvasItems.length,
          itemSheetMap,
          avgUtilizationPercent: avgUtil,
          oversizedItemIds: [],
        });
        setActiveSheetIndex(0);
        commitCanvasItems(res.sheets[0]);
        showWorkspaceToast(
          `تم فك جميع التداخلات وتوزيع القطع على ${res.sheets.length} ألواح بدون تداخل أو خروج عن الحدود.`
        );
      } else {
        commitCanvasItems(res.items);
        showWorkspaceToast('تم فك التداخلات وضبط جميع القطع داخل حدود اللوح بنجاح.');
      }
      setPreflightRecheckTick((t) => t + 1);
    }
  };

  const handleDownloadTextFile = (filename: string, content: string, mime = 'text/html;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleInsertKerfCalibrationCard = async (thicknessMm: number) => {
    const { generateKerfCalibrationCard } = await import('./engines/AxisLab_ProductionQuoteEngine');
    const card = generateKerfCalibrationCard(thicknessMm);
    const liveItems = canvasItemsRef.current;
    const pos = findNonOverlappingSpawnPosition(
      liveItems,
      {
        widthMm: card.widthMm,
        heightMm: card.heightMm,
        rotation: 0,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
      },
      nestingConfig.sheetWidth,
      nestingConfig.sheetHeight,
      nestingConfig.sheetMargin ?? 5,
      nestingConfig.partSpacing ?? 4
    );
    const newItem: CanvasItem = {
      id: createUniqueItemId('kerf_gauge'),
      name: card.name,
      categoryKey: 'UtilitiesAndCalibration',
      toolKey: 'KerfCalibrationGauge',
      svg: card.svg,
      dxf: card.dxf,
      widthMm: card.widthMm,
      heightMm: card.heightMm,
      x: pos.x,
      y: pos.y,
      rotation: 0,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      locked: false,
      materialPresetId: activePresetId || undefined,
      materialPresetName: activePreset?.name,
    };
    commitCanvasItems((prev) => [...prev, newItem]);
    setNestingMetrics(null);
    setManualNestBaseline(null);
    setSelectedItemId(newItem.id);
    setSelectedItemIds([newItem.id]);
    showWorkspaceToast(`تمت إضافة ${card.name} إلى اللوح جاهزة للقص والاختبار.`);
  };

  const handleSaveProjectFile = () => {
    const payload = {
      app: 'AxisLabPro',
      version: 3,
      savedAt: new Date().toISOString(),
      sheetWidth: nestingConfig.sheetWidth,
      sheetHeight: nestingConfig.sheetHeight,
      nestingConfig,
      activePresetId,
      materialPresets,
      userGuides,
      zoom,
      pan,
      canvasItems,
    };
    const stamp = new Date().toISOString().slice(0, 10);
    handleDownloadTextFile(
      `AxisLab_Project_${stamp}.axislab.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    if (typeof window !== 'undefined') {
      window.__axislabHasUnsavedChanges = false;
    }
    showWorkspaceToast(`تم حفظ المشروع بالكامل محلياً (${canvasItems.length} قطعة).`);
  };

  const handleLoadProjectFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (!Array.isArray(parsed.canvasItems)) {
          showWorkspaceToast('ملف المشروع غير صالح أو لا يحتوي على قطع.', 'error');
          return;
        }
        if (Array.isArray(parsed.materialPresets) && parsed.materialPresets.length > 0) {
          setMaterialPresets(parsed.materialPresets);
        }
        commitCanvasItems(parsed.canvasItems);
        if (parsed.nestingConfig && typeof parsed.nestingConfig === 'object') {
          setNestingConfig((prev) => ({ ...prev, ...parsed.nestingConfig }));
        }
        if (Array.isArray(parsed.userGuides)) {
          setUserGuides(parsed.userGuides);
        }
        if (parsed.activePresetId) {
          setActivePresetId(parsed.activePresetId);
        }
        if (typeof parsed.zoom === 'number' && Number.isFinite(parsed.zoom)) setZoom(parsed.zoom);
        if (parsed.pan && typeof parsed.pan.x === 'number' && typeof parsed.pan.y === 'number') {
          setPan(parsed.pan);
        }
        if (typeof window !== 'undefined') {
          window.__axislabHasUnsavedChanges = false;
        }
        showWorkspaceToast(`تم فتح المشروع بنجاح (${parsed.canvasItems.length} قطعة).`);
      } catch {
        showWorkspaceToast('تعذّرت قراءة ملف المشروع (.axislab.json).', 'error');
      }
    };
    reader.readAsText(file);
  };

  const commandPaletteItems = useMemo<CommandPaletteItem[]>(() => {
    const actions: CommandPaletteItem[] = [
      {
        id: 'cmd_add_piece',
        label: 'إضافة قطعة جديدة من الأداة الحالية',
        group: 'action',
        icon: 'fa-plus',
        shortcut: formatShortcutBadge(shortcutBindings.generateShape).replace(/\s+/g, ''),
        keywords: 'add new generate create قطعة اضافة',
        onSelect: () => handleExecuteGenerate(),
      },
      {
        id: 'cmd_nest',
        label: 'تشغيل التعشيش التلقائي (Auto Nest)',
        group: 'action',
        icon: 'fa-table-cells-large',
        shortcut: formatShortcutBadge(shortcutBindings.runNesting).replace(/\s+/g, ''),
        keywords: 'nest pack arrange تعشيش ترتيب',
        onSelect: () => handleRunAutoNesting(),
      },
      {
        id: 'cmd_multisheet',
        label: 'تقسيم تلقائي على عدة ألواح',
        group: 'action',
        icon: 'fa-layer-group',
        shortcut: 'Alt+M',
        keywords: 'split multi sheet overflow تقسيم الواح',
        onSelect: () => handleRunMultiSheetSplit(),
      },
      {
        id: 'cmd_quote',
        label: 'حاسبة التسعير والتكلفة وعرض السعر',
        subtitle: 'حساب الخامة والزمن والربح ونسخ عرض سعر واتساب أو HTML',
        group: 'export',
        icon: 'fa-file-invoice-dollar',
        keywords: 'price quote cost invoice whatsapp تسعير تكلفة فاتورة واتساب',
        onSelect: () => setQuoteModalOpen(true),
      },
      {
        id: 'cmd_kerf_card',
        label: `إدراج بطاقة اختبار الكيرف (${activePreset?.thickness ?? 3}mm)`,
        subtitle: 'معايرة دقيقة لفتحات التعشيق بتدرج 0.05 مم',
        group: 'action',
        icon: 'fa-ruler-combined',
        keywords: 'kerf gauge calibration test comb معايرة كيرف اختبار',
        onSelect: () => handleInsertKerfCalibrationCard(activePreset?.thickness ?? 3),
      },
      {
        id: 'cmd_cognition',
        label: 'تبديل لوحة الإدراك الرياضي والتقاطعات',
        group: 'action',
        icon: 'fa-cubes-stacked',
        keywords: 'cognition geometry intersections ادراك تقاطعات',
        onSelect: () => setShowGeometryCognition((prev) => !prev),
      },
      {
        id: 'cmd_apply_suggestions',
        label: 'تطبيق اقتراحات الذكاء والتعشيق بنقرة واحدة',
        group: 'action',
        icon: 'fa-bolt',
        shortcut: 'Alt+I',
        keywords: 'apply smart interlock pocket اقتراحات تعشيق',
        onSelect: () => handleApplyAllCognitionSuggestions(),
      },
      {
        id: 'cmd_preflight',
        label: 'فحص الجاهزية قبل القص (Preflight Check)',
        group: 'action',
        icon: 'fa-shield-halved',
        keywords: 'preflight error check thin wall overlap فحص جاهزية اخطاء',
        onSelect: () => setPreflightOpen(true),
      },
      {
        id: 'cmd_3d',
        label: 'معاينة ثلاثية الأبعاد 3D تفاعلية',
        group: 'action',
        icon: 'fa-cube',
        keywords: '3d preview isometric معاينة مجسم',
        onSelect: () => {
          setPreview3DOverrideItem(null);
          setBox3DPreviewOpen(true);
        },
      },
      {
        id: 'cmd_fit',
        label: 'احتواء لوح الخامة بالكامل في الشاشة',
        group: 'action',
        icon: 'fa-expand',
        shortcut: formatShortcutBadge(shortcutBindings.fitSheet).replace(/\s+/g, ''),
        keywords: 'zoom fit sheet احتواء',
        onSelect: () => handleZoomToFitSheet(),
      },
      {
        id: 'cmd_export_svg',
        label: 'تصدير اللوح بصيغة SVG للقص',
        group: 'export',
        icon: 'fa-file-code',
        keywords: 'export svg download تصدير',
        onSelect: () => handleDownloadLocal('svg'),
      },
      {
        id: 'cmd_export_dxf',
        label: 'تصدير اللوح بصيغة DXF R12 محسّنة بالأقواس والقص المشترك',
        group: 'export',
        icon: 'fa-compass-drafting',
        keywords: 'export dxf r12 autocad lightburn تصدير',
        onSelect: () => handleDownloadLocal('dxf'),
      },
      {
        id: 'cmd_export_all_dxf',
        label: 'تصدير جميع الألواح DXF R12',
        group: 'export',
        icon: 'fa-file-zipper',
        keywords: 'export all sheets dxf تصدير كل الالواح',
        onSelect: () => handleExportAllSheetsDxf(),
      },
      {
        id: 'cmd_save_project',
        label: 'حفظ المشروع بالكامل (.axislab.json)',
        subtitle: 'يحفظ جميع القطع والمقاسات والخامة وخطوط الإرشاد',
        group: 'project',
        icon: 'fa-floppy-disk',
        keywords: 'save project backup file حفظ مشروع ملف',
        onSelect: () => handleSaveProjectFile(),
      },
      {
        id: 'cmd_load_project',
        label: 'فتح مشروع محفوظ (.axislab.json)',
        group: 'project',
        icon: 'fa-folder-open',
        keywords: 'open load project file فتح مشروع تحميل',
        onSelect: () => projectFileInputRef.current?.click(),
      },
      {
        id: 'cmd_shortcuts',
        label: 'فتح لوحة اختصارات التحكم وتخصيصها',
        group: 'action',
        icon: 'fa-keyboard',
        shortcut: 'F1',
        keywords: 'shortcuts hotkeys keyboard اختصارات',
        onSelect: () => {
          setShortcutsModalOpen(true);
          setRecordingShortcutId(null);
        },
      },
    ];

    Object.entries(CategoriesConfig).forEach(([catKey, cat]) => {
      Object.entries(cat.tools).forEach(([toolKey, toolObj]) => {
        actions.push({
          id: `tool_${catKey}_${toolKey}`,
          label: toolObj.name,
          subtitle: cat.title,
          group: 'tool',
          icon: cat.icon || 'fa-shapes',
          keywords: `${toolKey} ${cat.title} ${toolObj.name}`,
          onSelect: () => {
            setActiveTab('workspace');
            handleSelectTool(catKey, toolKey);
          },
        });
      });
    });

    return actions;
  }, [
    shortcutBindings,
    activePreset?.thickness,
    canvasItems,
    nestingConfig,
    multiSheetPlan,
    userGuides,
    activePresetId,
    materialPresets,
    zoom,
    pan,
  ]);

  const memoizedGeometryCognitionReport = useMemo(() => {
    if (!showGeometryCognition || canvasItems.length === 0) {
      lastGeometryCognitionReportRef.current = null;
      return null;
    }
    if (isDraggingCanvasItem || isRotatingCanvasItem || isResizingCanvasItem) {
      return lastGeometryCognitionReportRef.current;
    }
    const nextReport = performWorkspaceGeometricCognition(
      canvasItems,
      nestingConfig.sheetWidth,
      nestingConfig.sheetHeight,
      Math.max(1.2, (activePreset?.kerf ?? 0.2) * 5)
    );
    lastGeometryCognitionReportRef.current = nextReport;
    return nextReport;
  }, [
    showGeometryCognition,
    isDraggingCanvasItem,
    isRotatingCanvasItem,
    isResizingCanvasItem,
    canvasItems,
    activeItemGeometryRevision,
    nestingConfig.sheetWidth,
    nestingConfig.sheetHeight,
    activePreset?.kerf,
  ]);

  const handleAutoResolveGeometricIntersections = () => {
    if (canvasItems.length <= 1) return;
    const { resolvedItems, resolvedConflictsCount } = resolveGeometricIntersectionsMathematically(
      canvasItems,
      nestingConfig.sheetWidth,
      nestingConfig.sheetHeight,
      Math.max(2.5, nestingConfig.partSpacing)
    );
    if (resolvedConflictsCount > 0) {
      commitCanvasItems(resolvedItems);
    }
  };

  const resolveCanvasTargetItemId = (rawId: string): string => {
    if (canvasItems.some((it) => it.id === rawId)) return rawId;
    const parentId = rawId.replace(/(?:_part_\d+)+$/i, '');
    return canvasItems.some((it) => it.id === parentId) ? parentId : rawId;
  };

  const handleApplyInterlockOpportunity = (itemBId: string, rotationDeg: number) => {
    const resolvedId = resolveCanvasTargetItemId(itemBId);
    const next = canvasItems.map((it) =>
      it.id === resolvedId ? { ...it, rotation: ((Number(it.rotation) || 0) + rotationDeg) % 360 } : it
    );
    commitCanvasItems(next);
    showWorkspaceToast(`تم تدوير القطعة ${rotationDeg}° للتعشيق رأساً لعقب.`);
  };

  const handleApplyPocketPlacement = (
    candidateId: string,
    centerPx: { x: number; y: number },
    angleDeg: number
  ) => {
    const resolvedId = resolveCanvasTargetItemId(candidateId);
    const next = canvasItems.map((it) =>
      it.id === resolvedId ? { ...it, x: centerPx.x, y: centerPx.y, rotation: angleDeg } : it
    );
    commitCanvasItems(next);
    showWorkspaceToast(`تم إدراج القطعة داخل الجيب الفارغ بزاوية ${angleDeg}°.`);
  };

  const handleApplyCutOrder = (orderedIds: string[]) => {
    const rank = new Map<string, number>();
    orderedIds.forEach((rawId, idx) => {
      const id = resolveCanvasTargetItemId(rawId);
      if (!rank.has(id)) rank.set(id, idx);
    });
    const sorted = [...canvasItems].sort((a, b) => {
      const ra = rank.get(a.id) ?? 9999;
      const rb = rank.get(b.id) ?? 9999;
      return ra - rb;
    });
    commitCanvasItems(sorted);
    showWorkspaceToast('تم ترتيب القطع من الثقوب الداخلية للخارج لأقصر مسار قص.');
  };

  const handleApplyAllCognitionSuggestions = () => {
    if (canvasItems.length === 0) return;
    const report =
      memoizedGeometryCognitionReport ||
      performWorkspaceGeometricCognition(
        canvasItems,
        nestingConfig.sheetWidth,
        nestingConfig.sheetHeight,
        Math.max(1.2, (activePreset?.kerf ?? 0.2) * 5)
      );
    let next = cloneItems(canvasItems);
    const rotated = new Set<string>();
    const tucked = new Set<string>();

    for (const op of report.interlockOpportunities) {
      const targetId = resolveCanvasTargetItemId(op.itemBId);
      if (rotated.has(targetId)) continue;
      rotated.add(targetId);
      next = next.map((it) =>
        it.id === targetId
          ? { ...it, rotation: ((Number(it.rotation) || 0) + op.suggestedRotationDeg) % 360 }
          : it
      );
    }

    for (const pk of report.voidPockets) {
      if (!pk.recommendedCandidateId || pk.recommendedAngleDeg === null) continue;
      const targetId = resolveCanvasTargetItemId(pk.recommendedCandidateId);
      if (tucked.has(targetId)) continue;
      tucked.add(targetId);
      next = next.map((it) =>
        it.id === targetId
          ? { ...it, x: pk.centerPx.x, y: pk.centerPx.y, rotation: pk.recommendedAngleDeg! }
          : it
      );
    }

    const totalApplied = rotated.size + tucked.size;
    if (totalApplied === 0) {
      setShowGeometryCognition(true);
      showWorkspaceToast('اللوح متوازن حالياً ولا توجد فرص تعشيق أو جيوب إضافية متاحة.');
      return;
    }
    commitCanvasItems(next);
    setShowGeometryCognition(true);
    showWorkspaceToast(
      `تم تطبيق ${rotated.size} تعشيق رأساً لعقب و${tucked.size} إدراج داخل الجيوب الفارغة.`
    );
  };

  const handleRunMultiSheetSplit = () => {
    const sourceItems =
      multiSheetPlan && multiSheetPlan.sheets.length > 0
        ? multiSheetPlan.sheets.flatMap((s) => s.items)
        : canvasItems;
    if (sourceItems.length === 0) {
      showWorkspaceToast('لا توجد قطع على اللوح للتقسيم.', 'error');
      return;
    }
    const plan = planMultiSheetNesting(sourceItems, {
      sheetWidthMm: nestingConfig.sheetWidth,
      sheetHeightMm: nestingConfig.sheetHeight,
      marginMm: nestingConfig.sheetMargin,
      partSpacingMm: nestingConfig.partSpacing,
      strategyId: selectedNestingStrategy,
    });
    setMultiSheetPlan(plan);
    setActiveSheetIndex(0);
    if (plan.sheets.length > 0) {
      commitCanvasItems(plan.sheets[0].items);
    }
    if (plan.totalSheets > 1) {
      showWorkspaceToast(
        `تم تقسيم ${plan.totalItems} قطعة تلقائياً على ${plan.totalSheets} ألواح (متوسط استغلال ${plan.avgUtilizationPercent}%).`
      );
    } else {
      showWorkspaceToast(
        `جميع القطع (${plan.totalItems}) تتسع داخل لوح واحد باستغلال ${plan.avgUtilizationPercent}%.`
      );
    }
  };

  const handleSwitchMultiSheet = (targetIndex: number) => {
    if (!multiSheetPlan || !multiSheetPlan.sheets[targetIndex]) return;
    // Save live edits back into current sheet snapshot before switching
    const updatedSheets = multiSheetPlan.sheets.map((s, idx) =>
      idx === activeSheetIndex ? { ...s, items: cloneItems(canvasItems) } : s
    );
    setMultiSheetPlan({ ...multiSheetPlan, sheets: updatedSheets });
    setActiveSheetIndex(targetIndex);
    setSelectedItemId(null);
    setSelectedItemIds([]);
    commitCanvasItems(updatedSheets[targetIndex].items);
  };

  const handleExportAllSheetsDxf = () => {
    if (!multiSheetPlan || multiSheetPlan.sheets.length <= 1) {
      handleDownloadLocal('dxf');
      return;
    }
    const savedActive = activeSheetIndex;
    const mergedSheets = multiSheetPlan.sheets.map((s, idx) =>
      idx === savedActive ? { ...s, items: cloneItems(canvasItems) } : s
    );
    mergedSheets.forEach((sheet, idx) => {
      const built = buildCombinedMultiLayerDXF(sheet.items);
      const blob = new Blob([built.dxf], { type: 'application/dxf;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AxisLab_Sheet${idx + 1}_of_${mergedSheets.length}_${Date.now()}.dxf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000 + idx * 150);
    });
    showWorkspaceToast(`تم تصدير ${mergedSheets.length} ملفات DXF R12 (لوح لكل ملف).`);
  };

  const handleQuickOptimizePathsPreview = () => {
    if (canvasItems.length === 0) return;
    setDxfOptimizePaths(true);
    setDxfFitArcsR12(true);
    buildCombinedMultiLayerDXF();
    showWorkspaceToast('تم تفعيل تحسين المسارات: تبسيط RDP + أقواس R12 + إزالة التكرار.');
  };

  // Real-Time Nesting Ghosting Preview: Predicts final nested positions & sheet utilization while adding/editing parts
  const memoizedGhostNestingPreview = useMemo(() => {
    const items = canvasItemsRef.current;
    if (
      !showNestingGhostPreview ||
      items.length === 0 ||
      isNestingInProgress ||
      isDraggingCanvasItem ||
      isRotatingCanvasItem ||
      isResizingCanvasItem ||
      isPanning
    ) {
      return null;
    }
    try {
      const snapshot = cloneItems(items);
      const previewResult = performAutoNesting(
        snapshot,
        true,
        selectedNestingStrategy,
        false,
        nestingConfig.partSpacing
      );
      const liveById = new Map<string, CanvasItem>();
      for (const it of items) {
        liveById.set(it.id, it);
      }

      let minLeftPx = Infinity;
      let maxRightPx = -Infinity;
      let minTopPx = Infinity;
      let maxBottomPx = -Infinity;
      let displacedCount = 0;

      const ghostPlacements = previewResult.items.map((gItem, idx) => {
        const live = liveById.get(gItem.id);
        const sx = gItem.scaleX ?? gItem.scale ?? 1;
        const sy = gItem.scaleY ?? gItem.scale ?? 1;
        const isRot90 = Math.abs((gItem.rotation || 0) % 180) === 90;
        const wMm = (isRot90 ? gItem.heightMm * sy : gItem.widthMm * sx);
        const hMm = (isRot90 ? gItem.widthMm * sx : gItem.heightMm * sy);
        const wPx = Math.max(2, Math.round(wMm * pxPerMm * 10) / 10);
        const hPx = Math.max(2, Math.round(hMm * pxPerMm * 10) / 10);

        minLeftPx = Math.min(minLeftPx, gItem.x - wPx / 2);
        maxRightPx = Math.max(maxRightPx, gItem.x + wPx / 2);
        minTopPx = Math.min(minTopPx, gItem.y - hPx / 2);
        maxBottomPx = Math.max(maxBottomPx, gItem.y + hPx / 2);

        const isDisplaced =
          !live ||
          Math.hypot((live.x || 0) - gItem.x, (live.y || 0) - gItem.y) > 2.5 ||
          Math.abs(((live.rotation || 0) - (gItem.rotation || 0)) % 360) > 1;
        if (isDisplaced) {
          displacedCount += 1;
        }

        return {
          id: gItem.id,
          orderIndex: idx + 1,
          name: gItem.name,
          x: gItem.x,
          y: gItem.y,
          liveX: live?.x ?? gItem.x,
          liveY: live?.y ?? gItem.y,
          rotation: gItem.rotation || 0,
          scaleX: sx,
          scaleY: sy,
          flipX: Boolean(gItem.flipX),
          flipY: Boolean(gItem.flipY),
          widthPx: Math.max(2, Math.round(gItem.widthMm * pxPerMm * 10) / 10),
          heightPx: Math.max(2, Math.round(gItem.heightMm * pxPerMm * 10) / 10),
          effectiveWidthPx: wPx,
          effectiveHeightPx: hPx,
          effectiveWidthMm: Math.round(wMm * 10) / 10,
          effectiveHeightMm: Math.round(hMm * 10) / 10,
          isDisplaced,
        };
      });

      const hasValidEnvelope =
        Number.isFinite(minLeftPx) &&
        Number.isFinite(maxRightPx) &&
        Number.isFinite(minTopPx) &&
        Number.isFinite(maxBottomPx);

      const envelopeWidthPx = hasValidEnvelope ? Math.max(24, maxRightPx - minLeftPx) : 0;
      const envelopeHeightPx = hasValidEnvelope ? Math.max(24, maxBottomPx - minTopPx) : 0;
      const utilizationPercent = Number(
        Math.max(0, Math.min(100, 100 - (previewResult.metrics.scrapPercent ?? 0))).toFixed(1)
      );

      return {
        ghostPlacements,
        metrics: previewResult.metrics,
        utilizationPercent,
        displacedCount,
        envelope: hasValidEnvelope
          ? {
              centerX: (minLeftPx + maxRightPx) / 2,
              centerY: (minTopPx + maxBottomPx) / 2,
              widthPx: envelopeWidthPx,
              heightPx: envelopeHeightPx,
              widthMm: Math.round((envelopeWidthPx / Math.max(0.05, pxPerMm)) * 10) / 10,
              heightMm: Math.round((envelopeHeightPx / Math.max(0.05, pxPerMm)) * 10) / 10,
            }
          : null,
      };
    } catch {
      return null;
    }
  }, [
    showNestingGhostPreview,
    canvasItems.length,
    selectedItemId,
    activeSelectionKey,
    activeItemGeometryRevision,
    selectedNestingStrategy,
    isNestingInProgress,
    isDraggingCanvasItem,
    isRotatingCanvasItem,
    isResizingCanvasItem,
    isPanning,
    pxPerMm,
    nestingConfig.partSpacing,
  ]);

  const sendToPricingAndInventory = () => {
    const sheetWidthMm = nestingConfig.sheetWidth || 1200;
    const sheetHeightMm = nestingConfig.sheetHeight || 800;
    const singleSheetAreaMm2 = sheetWidthMm * sheetHeightMm;

    const totalPartsAreaMm2 =
      nestingMetrics?.partsAreaMm2 ??
      toolpathItemsSummary.reduce((acc, item) => acc + item.widthMm * item.heightMm, 0);

    const sheetsCount =
      canvasItems.length === 0
        ? 0
        : nestingMetrics?.sheetsUsedCount && nestingMetrics.sheetsUsedCount > 0
        ? nestingMetrics.sheetsUsedCount
        : Math.max(1, Math.ceil(totalPartsAreaMm2 / Math.max(1, singleSheetAreaMm2 * 0.85)));

    const totalCutLengthMm = Number(
      toolpathItemsSummary.reduce((acc, item) => acc + item.cutLengthMm, 0).toFixed(2)
    );

    const totalEngraveAreaMm2 = Number(
      toolpathItemsSummary
        .reduce((acc, item) => {
          if (item.engraveCount <= 0 && item.scoreCount <= 0) return acc;
          const partArea = item.widthMm * item.heightMm;
          const engraveRatio = Math.min(
            0.85,
            item.engraveCount * 0.12 + item.scoreCount * 0.04
          );
          return acc + partArea * engraveRatio;
        }, 0)
        .toFixed(2)
    );

    const totalAllocatedSheetAreaMm2 = Math.max(1, sheetsCount * singleSheetAreaMm2);
    const computedWastePercent =
      canvasItems.length === 0
        ? 0
        : Number(
            Math.max(
              0,
              Math.min(100, 100 - (totalPartsAreaMm2 / totalAllocatedSheetAreaMm2) * 100)
            ).toFixed(2)
          );

    const wastePercentage =
      nestingMetrics?.scrapPercent !== undefined
        ? Number(nestingMetrics.scrapPercent.toFixed(2))
        : computedWastePercent;

    const reusableOffcutAreaMm2 =
      nestingMetrics?.reusableOffcutAreaMm2 ??
      Math.max(0, Math.round(totalAllocatedSheetAreaMm2 - totalPartsAreaMm2));

    const estimatedLaserTimeSeconds = toolpathItemsSummary.reduce(
      (acc, item) => acc + item.estimatedSeconds,
      0
    );

    const payload = {
      sheetsCount,
      totalCutLengthMm,
      totalEngraveAreaMm2,
      wastePercentage,
      reusableOffcutAreaMm2,
      sheetDimensionsMm: {
        width: sheetWidthMm,
        height: sheetHeightMm,
      },
      partsCount: canvasItems.length,
      partsAreaMm2: Math.round(totalPartsAreaMm2),
      utilizationPercent: Number((100 - wastePercentage).toFixed(2)),
      estimatedLaserTimeSeconds,
      material: {
        id: activePreset?.id || 'default-material',
        name: activePreset?.name || 'MDF / Acrylic Standard',
        category: activePreset?.category || 'Wood',
        thicknessMm: activePreset?.thickness ?? 3,
        kerfMm: activePreset?.kerf ?? 0.15,
      },
      timestamp: new Date().toISOString(),
    };

    window.dispatchEvent(
      new CustomEvent('axis:nesting-complete', {
        detail: payload,
      })
    );

    const electronIpc = (window as any)?.electron?.ipcRenderer || (window as any)?.ipcRenderer;
    if (electronIpc && typeof electronIpc.send === 'function') {
      electronIpc.send('axis:nesting-complete', payload);
    }

    const now = new Date();
    const timeStr = now.toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setAutoSaveToast({
      timeStr,
      message: `تم إرسال البيانات إلى التسعير والمخزون (${sheetsCount} لوح | قص: ${totalCutLengthMm} مم | هدر: ${wastePercentage}%)`,
    });

    return payload;
  };

  const sidebarPatternPreview = useMemo(() => {
    if (currentTool.engine !== 'AxisLab_IslamicPatternsEngine') return null;
    try {
      const rawPatternType = String(paramValues.patternType || 'FloralKhatam');
      const resolvedType = resolvePatternType(rawPatternType);
      const webThickness = Math.max(0, Number(paramValues.spacing ?? paramValues.gap ?? 0) || 0);
      const unitWebThickness =
        paramValues.unitWebThickness !== undefined && paramValues.unitWebThickness !== ''
          ? Math.max(0, Number(paramValues.unitWebThickness) || 0)
          : webThickness;
      const unitSize = Math.max(24, Math.min(84, Number(paramValues.size ?? paramValues.starSize ?? 56)));
      const patternDensity = Math.max(0.35, Math.min(3.0, Number(paramValues.patternDensity ?? paramValues.density ?? 1.0) || 1.0));
      const safetyPadding = Math.max(0, Number(paramValues.padding ?? paramValues.safetyBuffer ?? 6));

      const model =
        paramValues.points !== undefined && paramValues.patternType === undefined
          ? IslamicPatternsEngine.drawComplexRosette(44, Math.max(6, Number(paramValues.points) || 12), undefined, webThickness)
          : Math.abs(patternDensity - 1.0) < 0.03
          ? (PatternLibrary[resolvedType] || PatternLibrary.FloralKhatam)(unitSize, undefined, unitWebThickness)
          : IslamicPatternsEngine.applyJaliToPanel(
              { models: {} },
              rawPatternType,
              110,
              110,
              safetyPadding,
              6,
              webThickness,
              Math.min(50, unitSize * 0.85),
              'Rectangle',
              undefined,
              patternDensity
            );

      const out = modelToEngineOutput(model, 110, 110);
      return {
        svg: out.svg,
        partsCount: out.partsCount,
        resolvedType,
        rawPatternType,
        webThickness,
        safetyPadding,
        patternDensity,
      };
    } catch {
      return null;
    }
  }, [
    currentTool.engine,
    paramValues.patternType,
    paramValues.spacing,
    paramValues.gap,
    paramValues.unitWebThickness,
    paramValues.size,
    paramValues.starSize,
    paramValues.patternDensity,
    paramValues.density,
    paramValues.padding,
    paramValues.safetyBuffer,
    paramValues.points,
  ]);

  return (
    <div className="cad-studio-module h-screen w-screen overflow-hidden flex flex-col bg-[#070A0F] text-[#F1F5F9]">
      {/* Precision Scientific & Engineering CAD Command Bar */}
      <header className="h-12 px-3.5 bg-[#0E131B] border-b border-[#212C3D] flex items-center justify-between gap-3 shrink-0 relative z-40 select-none">
        {/* Zone 1 (Right in RTL): Engineering Brand Mark + Precision Viewport Instrument Cluster */}
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="#workspace"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('workspace');
            }}
            className="flex items-center gap-2 text-[13px] font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0 font-display pl-1.5"
          >
            <span className="w-7 h-7 rounded bg-[#141B26] border border-[#324158] flex items-center justify-center text-[#D98A54] shrink-0">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.25" />
                <path d="M8 1V4M8 12V15M1 8H4M12 8H15" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
                <circle cx="8" cy="8" r="1.4" fill="#38BDF8" />
              </svg>
            </span>
            <span className="tracking-wide">
              AXIS LAB <span className="text-[#D98A54] font-mono text-[12px] font-semibold">PRO</span>
            </span>
          </a>

          <span className="w-px h-5 bg-[#212C3D]" aria-hidden="true" />

          {/* Local Auto-Save Icon Button */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              triggerWorkspaceAutoSave(true);
            }}
            title="حفظ محلي تلقائي كل 5 دقائق (اضغط للحفظ الفوري)"
            aria-label="حفظ محلي فوري"
            className="btn-secondary w-7 h-7 rounded flex items-center justify-center text-[11px] cursor-pointer"
          >
            <i className="fa-solid fa-floppy-disk text-[#D98A54]"></i>
          </button>

          {/* Multi-Project Switcher & Saved Sheet Templates */}
          <button
            type="button"
            onClick={() => setProjectsModalOpen(true)}
            title="المشاريع المحفوظة وقوالب الألواح القياسية"
            aria-label="المشاريع وقوالب الألواح"
            className="btn-secondary w-7 h-7 rounded flex items-center justify-center text-[11px] cursor-pointer"
          >
            <i className="fa-solid fa-folder-open text-[#D98A54]"></i>
          </button>

          {/* Full Local Backup / Restore Trigger */}
          <button
            type="button"
            onClick={() => setFullBackupModalOpen(true)}
            title="تصدير أو استيراد نسخة احتياطية شاملة لكل المشاريع والإعدادات"
            aria-label="النسخ الاحتياطي الشامل"
            className="btn-secondary w-7 h-7 rounded flex items-center justify-center text-[11px] cursor-pointer"
          >
            <i className="fa-solid fa-box-archive text-[#9BA8BC] hover:text-[#F1F5F9]"></i>
          </button>

          {/* Desktop / iOS PWA Install Button (auto-hides when installed) */}
          <PWAInstallButton />

          {/* Compact CAD Zoom, Fit, History & Vector Hairline Cluster */}
          <div className="flex items-center bg-[#0A0E15] rounded border border-[#212C3D] p-0.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => applyZoomAtScreenOffset(zoom * 1.22, 0, 0)}
              className="w-6 h-6 flex items-center justify-center text-[10px] text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030] rounded transition-colors cursor-pointer"
              title="تكبير (Zoom In)"
              aria-label="تكبير"
            >
              <i className="fa-solid fa-plus"></i>
            </button>
            <button
              type="button"
              onClick={() => setZoomPresetsOpen((prev) => !prev)}
              onDoubleClick={() => {
                setZoom(1.0);
                setPan({ x: 0, y: 0 });
              }}
              title="مستويات التكبير الذكية (نقرتان لإعادة 100%)"
              aria-label="مستوى التكبير"
              className="px-1.5 h-6 text-[10px] font-mono tabular-nums font-bold text-[#D98A54] hover:text-[#F1F5F9] transition-colors cursor-pointer flex items-center gap-0.5"
            >
              <span>{Math.round(zoom * 100)}%</span>
              <i className="fa-solid fa-caret-down text-[8px] text-[#8B9BB2]"></i>
            </button>
            <button
              type="button"
              onClick={() => applyZoomAtScreenOffset(zoom / 1.22, 0, 0)}
              className="w-6 h-6 flex items-center justify-center text-[10px] text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030] rounded transition-colors cursor-pointer"
              title="تصغير (Zoom Out)"
              aria-label="تصغير"
            >
              <i className="fa-solid fa-minus"></i>
            </button>
            <button
              type="button"
              onClick={handleZoomToFitSheet}
              title="ملاءمة اللوح 1200×800 داخل الشاشة (Auto-Fit)"
              aria-label="ملاءمة اللوح"
              className="w-6 h-6 flex items-center justify-center text-[10px] text-[#D98A54] hover:bg-[#162030] rounded transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-expand"></i>
            </button>

            {zoomPresetsOpen && (
              <div className="absolute top-full mt-1.5 right-0 w-56 rounded-xl bg-[#111824] border border-[#243044] shadow-2xl p-2.5 z-50 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-bold text-[#F1F5F9] border-b border-[#243044] pb-1.5">
                  <span>تحكم الزوم الاحترافي</span>
                  <span className="font-mono text-[#D98A54]">{Math.round(zoom * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={800}
                  step={5}
                  value={Math.min(800, Math.round(zoom * 100))}
                  onChange={(e) => applyZoomAtScreenOffset(Number(e.target.value) / 100, 0, 0)}
                  className="w-full accent-[#D98A54] h-1.5 cursor-pointer"
                />
                <div className="grid grid-cols-4 gap-1">
                  {[25, 50, 75, 100, 150, 200, 400, 800].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        applyZoomAtScreenOffset(pct / 100, 0, 0);
                        setZoomPresetsOpen(false);
                      }}
                      className={`py-1 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                        Math.round(zoom * 100) === pct
                          ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                          : 'bg-[#162030] border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1 pt-1 border-t border-[#243044]">
                  <button
                    type="button"
                    onClick={() => {
                      handleZoomToFitSheet();
                      setZoomPresetsOpen(false);
                    }}
                    className="btn-secondary py-1 px-1.5 rounded text-[10px] font-bold cursor-pointer"
                  >
                    احتواء اللوح
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleFocusSelectedOnScreen(true);
                      setZoomPresetsOpen(false);
                    }}
                    className="btn-secondary py-1 px-1.5 rounded text-[10px] font-bold cursor-pointer"
                  >
                    احتواء القطع
                  </button>
                </div>
              </div>
            )}

            <span className="w-px h-3.5 bg-[#243044] mx-0.5" />
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyPast.length === 0}
              title={`تراجع (Ctrl+Z) — ${historyPast.length}`}
              aria-label="تراجع"
              className="w-6 h-6 flex items-center justify-center text-[10px] text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030] disabled:opacity-35 disabled:pointer-events-none rounded transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-rotate-right"></i>
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyFuture.length === 0}
              title={`إعادة (Ctrl+Y) — ${historyFuture.length}`}
              aria-label="إعادة"
              className="w-6 h-6 flex items-center justify-center text-[10px] text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030] disabled:opacity-35 disabled:pointer-events-none rounded transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-rotate-left"></i>
            </button>

            <span className="w-px h-3.5 bg-[#243044] mx-0.5" />
            <div className="relative">
              <button
                type="button"
                onClick={() => setStrokeMenuOpen((prev) => !prev)}
                title={`سماكة الخط في مساحة العمل: ${workspaceStrokePx === 0 ? '0px (خط شعري ليزري)' : `${workspaceStrokePx}px`}`}
                aria-label="سماكة الخط في مساحة العمل"
                className="px-1.5 h-6 flex items-center gap-1 rounded text-[10px] font-mono font-bold text-[#38bdf8] hover:bg-[#162030] transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-pen-nib text-[9px]"></i>
                <span>{workspaceStrokePx}px</span>
              </button>
              {strokeMenuOpen && (
                <div className="absolute top-full mt-1.5 right-0 w-44 rounded-xl bg-[#111824] border border-[#243044] shadow-2xl p-2 z-50 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-bold text-[#F1F5F9] border-b border-[#243044] pb-1">
                    <span>سماكة الخط بالكانفس</span>
                    <span className="font-mono text-[#38bdf8]">{workspaceStrokePx}px</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {[0, 0.5, 1, 1.5, 2].map((px) => (
                      <button
                        key={px}
                        type="button"
                        onClick={() => {
                          setWorkspaceStrokePx(px);
                          try {
                            localStorage.setItem('axislab_workspace_stroke_px', String(px));
                          } catch {
                            // Ignore storage write errors
                          }
                          setStrokeMenuOpen(false);
                        }}
                        className={`py-1 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                          workspaceStrokePx === px
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                            : 'bg-[#162030] border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9]'
                        }`}
                      >
                        {px}
                      </button>
                    ))}
                  </div>
                  <div className="text-[9px] text-slate-400 text-center">
                    0px = خط شعري ليزري فائق الدقة (Hairline)
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 1-Click Universal 3D Preview Button (All Tools, Boxes & Workspace Files) */}
          <button
            type="button"
            onClick={() => {
              setPreview3DOverrideItem(null);
              setBox3DPreviewOpen(true);
            }}
            title="معاينة ثلاثية الأبعاد 3D تفاعلية للقطعة المحددة أو اللوح بالكامل"
            className={`h-7 px-2.5 rounded border flex items-center gap-1.5 text-[11px] font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              box3DPreviewOpen
                ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                : 'bg-[#111D2E] hover:bg-[#172840] border-[#38BDF8]/45 text-[#BAE6FD]'
            }`}
          >
            <i className="fa-solid fa-cube text-[#38BDF8] text-[10px]"></i>
            <span className="font-mono">3D</span>
          </button>

          {/* Icon-Only View, Snap, Rulers, Laser Toolpath & Shortcuts Menu */}
          <div ref={viewHelpersMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setViewHelpersMenuOpen((prev) => !prev)}
              title="إعدادات العرض والمساطر ومسار الليزر والاختصارات"
              aria-label="إعدادات العرض والمساعدة الهندسية"
              className={`w-7 h-7 rounded-md border flex items-center justify-center text-[11px] transition-colors cursor-pointer ${
                viewHelpersMenuOpen
                  ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#D98A54]'
                  : 'btn-secondary'
              }`}
            >
              <i className="fa-solid fa-compass text-[#D98A54]"></i>
            </button>

            {viewHelpersMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-64 bg-[#111824] border border-[#243044] rounded-xl shadow-2xl p-2 z-50 text-right select-none space-y-1.5">
                <div className="px-2 py-1 border-b border-[#243044] text-[10px] font-bold text-[#8B9BB2]">
                  أدوات العرض والمساعدة الهندسية
                </div>

                <button
                  type="button"
                  onClick={() => setToolpathModeEnabled((prev) => !prev)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#162030] hover:bg-[#1E2A3D] text-xs font-bold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                    <i className="fa-solid fa-wand-magic-sparkles text-[#D98A54] text-[11px]"></i>
                    <span>معاينة مسار الليزر (Toolpath)</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#0A0F17] text-[#D98A54]">
                    {toolpathModeEnabled ? 'مفعل' : 'متوقف'}
                  </span>
                </button>

                <div className="rounded-lg bg-[#162030] border border-[#243044] p-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setSmartSnapEnabled((prev) => !prev)}
                    className="w-full flex items-center justify-between text-xs font-bold cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                      <i className="fa-solid fa-magnet text-[#D98A54] text-[11px]"></i>
                      <span>الجذب المغناطيسي الذكي (Smart Snap)</span>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                        smartSnapEnabled
                          ? 'bg-[#D98A54]/20 text-[#D98A54] border border-[#D98A54]/50'
                          : 'bg-[#0A0F17] text-[#8B9BB2]'
                      }`}
                    >
                      {smartSnapEnabled ? 'مفعل' : 'متوقف'}
                    </span>
                  </button>

                  {smartSnapEnabled && (
                    <div className="pt-1.5 border-t border-[#243044] space-y-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSnapToGridEnabled((prev) => !prev)}
                        className="w-full px-2 py-1 rounded bg-[#111824] hover:bg-[#1E2A3D] flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                          <i className="fa-solid fa-table-cells text-[#D98A54] text-[10px]"></i>
                          <span>انطباق على الشبكة (Grid)</span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                            snapToGridEnabled ? 'text-[#D98A54] bg-[#0A0F17]' : 'text-[#5F6570] bg-[#0A0F17]'
                          }`}
                        >
                          {snapToGridEnabled ? `${snapGridStepMm}mm` : 'معطل'}
                        </span>
                      </button>

                      {snapToGridEnabled && (
                        <div className="flex items-center justify-between px-2 py-0.5 text-[10px] text-[#8B9BB2]">
                          <span>خطوة الشبكة:</span>
                          <div className="flex items-center gap-1">
                            {[1, 5, 10, 25].map((step) => (
                              <button
                                key={step}
                                type="button"
                                onClick={() => setSnapGridStepMm(step)}
                                className={`px-1.5 py-0.5 rounded font-mono text-[9px] cursor-pointer border ${
                                  snapGridStepMm === step
                                    ? 'bg-[#D98A54] text-[#0A0F17] border-[#D98A54] font-extrabold'
                                    : 'bg-[#0A0F17] text-[#8B9BB2] border-[#243044] hover:text-[#F1F5F9]'
                                }`}
                              >
                                {step}mm
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setSnapToSheetEdgesEnabled((prev) => !prev)}
                        className="w-full px-2 py-1 rounded bg-[#111824] hover:bg-[#1E2A3D] flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                          <i className="fa-regular fa-square text-[#D98A54] text-[10px]"></i>
                          <span>حواف ومنتصف اللوح (Sheet Edges)</span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                            snapToSheetEdgesEnabled ? 'text-[#D98A54] bg-[#0A0F17]' : 'text-[#5F6570] bg-[#0A0F17]'
                          }`}
                        >
                          {snapToSheetEdgesEnabled ? 'مفعل' : 'معطل'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSnapToItemCentersEnabled((prev) => !prev)}
                        className="w-full px-2 py-1 rounded bg-[#111824] hover:bg-[#1E2A3D] flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                          <i className="fa-solid fa-crosshairs text-[#D98A54] text-[10px]"></i>
                          <span>مراكز وحواف القطع (Item Centers)</span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                            snapToItemCentersEnabled ? 'text-[#D98A54] bg-[#0A0F17]' : 'text-[#5F6570] bg-[#0A0F17]'
                          }`}
                        >
                          {snapToItemCentersEnabled ? 'مفعل' : 'معطل'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSnapToPocketsEnabled((prev) => !prev)}
                        className="w-full px-2 py-1 rounded bg-[#111824] hover:bg-[#1E2A3D] flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                          <i className="fa-solid fa-vector-square text-sky-400 text-[10px]"></i>
                          <span>جيوب وفراغات ذكية (Pocket Guides)</span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                            snapToPocketsEnabled ? 'text-sky-300 bg-[#0A0F17]' : 'text-[#5F6570] bg-[#0A0F17]'
                          }`}
                        >
                          {snapToPocketsEnabled ? 'مفعل' : 'معطل'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="rounded-lg bg-[#162030] border border-[#243044] p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[#F1F5F9]">
                    <span className="flex items-center gap-1.5">
                      <i className="fa-solid fa-border-none text-[#D98A54] text-[11px]"></i>
                      <span>نمط الشبكة الهندسية الخلفية</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#0A0F17] text-[#D98A54]">
                      {gridStyle === 'lines'
                        ? 'خطوط CAD'
                        : gridStyle === 'dots'
                        ? 'نقاط دقيقة'
                        : gridStyle === 'crosshairs'
                        ? 'تقاطعات'
                        : 'مخفية'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 pt-0.5">
                    {(
                      [
                        { id: 'lines', label: 'خطوط' },
                        { id: 'dots', label: 'نقاط' },
                        { id: 'crosshairs', label: 'تقاطعات' },
                        { id: 'none', label: 'إخفاء' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setGridStyle(mode.id)}
                        className={`py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                          gridStyle === mode.id
                            ? 'bg-[#D98A54] text-[#0A0F17] border-[#D98A54]'
                            : 'bg-[#111824] text-[#8B9BB2] border-[#243044] hover:text-[#F1F5F9]'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowRulers((prev) => !prev)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#162030] hover:bg-[#1E2A3D] text-xs font-bold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                    <i className="fa-solid fa-ruler-combined text-[#D98A54] text-[11px]"></i>
                    <span>المساطر الهندسية (mm)</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#0A0F17] text-[#D98A54]">
                    {showRulers ? 'ظاهر' : 'مخفي'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAxes((prev) => {
                      const next = !prev;
                      if (next) {
                        setUserGuides((guides) => ensureCenterLineGuides(guides));
                      }
                      return next;
                    });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#162030] hover:bg-[#1E2A3D] text-xs font-bold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                    <i className="fa-solid fa-arrows-up-down-left-right text-[#D98A54] text-[11px]"></i>
                    <span>إظهار وإخفاء المحاور (X / Y)</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#0A0F17] text-[#D98A54]">
                    {showAxes ? 'ظاهر' : 'مخفي'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSheetOverlay((prev) => !prev)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#162030] hover:bg-[#1E2A3D] text-xs font-bold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                    <i className="fa-solid fa-border-all text-[#D98A54] text-[11px]"></i>
                    <span>إطار لوح الخامة (1200×800)</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#0A0F17] text-[#D98A54]">
                    {showSheetOverlay ? 'ظاهر' : 'مخفي'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setViewHelpersMenuOpen(false);
                    setShortcutsModalOpen(true);
                    setRecordingShortcutId(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#162030] hover:bg-[#1E2A3D] text-xs font-bold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 text-[#F1F5F9]">
                    <i className="fa-regular fa-keyboard text-[#D98A54] text-[11px]"></i>
                    <span>اختصارات لوحة المفاتيح</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#0A0F17] text-[#8B9BB2]">
                    F1
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Zone 2 (Center): Precision Contextual Geometry Transform Bar */}
        <div className="flex items-center gap-1.5 min-w-0">
          {Boolean(activeCanvasItem || selectedItemIds.length > 0) && (
            <div className="flex items-center bg-[#0A0E15] rounded border border-[#212C3D] p-0.5 gap-0.5 shrink-0">
              {/* Compact W × H mm Tabular Readout */}
              <div
                title="أبعاد القطعة المحددة بالمليمتر (تُعدّل فورياً من القائمة الجانبية)"
                className="flex items-center gap-1 px-2.5 h-6 border-l border-[#212C3D] select-none font-mono tabular-nums"
              >
                <span className="text-[#F1F5F9] text-[11px] font-semibold">
                  {activeCanvasItem
                    ? Math.round(
                        (Math.abs(activeCanvasItem.rotation % 180) === 90
                          ? activeCanvasItem.heightMm
                          : activeCanvasItem.widthMm) * 10
                      ) / 10
                    : 100}
                </span>
                <span className="text-[10px] text-[#64748B]">×</span>
                <span className="text-[#F1F5F9] text-[11px] font-semibold">
                  {activeCanvasItem
                    ? Math.round(
                        (Math.abs(activeCanvasItem.rotation % 180) === 90
                          ? activeCanvasItem.widthMm
                          : activeCanvasItem.heightMm) * 10
                      ) / 10
                    : 100}
                </span>
                <span className="text-[9px] text-[#64748B] mr-0.5">mm</span>
              </div>

              {/* Direct Icon-Driven Transform Controls (Flip X, Flip Y, Rotate 90°, Duplicate, Group/Ungroup) */}
              <button
                type="button"
                onClick={handleMirrorSelectedHorizontal}
                title="انعكاس أفقي (Flip Horizontal - M)"
                aria-label="انعكاس أفقي"
                className={`w-6 h-6 rounded flex items-center justify-center text-[10px] transition-colors cursor-pointer ${
                  activeCanvasItem?.flipX
                    ? 'bg-[#D98A54]/20 text-[#D98A54] border border-[#D98A54]/60'
                    : 'text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030]'
                }`}
              >
                <i className="fa-solid fa-right-left"></i>
              </button>

              <button
                type="button"
                onClick={handleMirrorSelectedVertical}
                title="انعكاس عمودي (Flip Vertical - V)"
                aria-label="انعكاس عمودي"
                className={`w-6 h-6 rounded flex items-center justify-center text-[10px] transition-colors cursor-pointer ${
                  activeCanvasItem?.flipY
                    ? 'bg-[#D98A54]/20 text-[#D98A54] border border-[#D98A54]/60'
                    : 'text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030]'
                }`}
              >
                <i className="fa-solid fa-up-down"></i>
              </button>

              <button
                type="button"
                onClick={handleRotateSelected90}
                title="تدوير 90 درجة (Rotate 90° - R)"
                aria-label="تدوير 90 درجة"
                className="w-6 h-6 rounded flex items-center justify-center text-[10px] text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030] transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-rotate"></i>
              </button>

              <button
                type="button"
                onClick={() => handleDuplicateSelected(duplicateOffsetMm)}
                title={`تكرار القطعة (${duplicateOffsetMm} مم) — Ctrl+D`}
                aria-label="تكرار القطعة"
                className="w-6 h-6 rounded flex items-center justify-center text-[10px] text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030] transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-clone"></i>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (activeCanvasItem?.groupId || selectedItemIds.length <= 1) {
                    handleUngroupSelected(e);
                  } else {
                    handleGroupSelected();
                  }
                }}
                title={
                  activeCanvasItem?.groupId || selectedItemIds.length <= 1
                    ? 'فك تجميع القطعة (Ungroup — Ctrl+Shift+G)'
                    : 'تجميع القطع المحددة (Group — Ctrl+G)'
                }
                aria-label="تجميع أو فك تجميع"
                className="w-6 h-6 rounded flex items-center justify-center text-[10px] text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030] transition-colors cursor-pointer"
              >
                <i
                  className={`fa-solid ${
                    activeCanvasItem?.groupId || selectedItemIds.length <= 1
                      ? 'fa-object-ungroup'
                      : 'fa-object-group'
                  }`}
                ></i>
              </button>

              {/* Icon-Only Quick Align Dropdown Trigger */}
              <div ref={quickAlignMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setQuickAlignOpen((open) => !open)}
                  title="محاذاة وتوزيع العناصر المحددة"
                  aria-label="محاذاة وتوزيع"
                  className={`w-6 h-6 rounded flex items-center justify-center text-[10px] transition-colors cursor-pointer ${
                    quickAlignOpen
                      ? 'bg-[#D98A54]/20 text-[#D98A54]'
                      : 'text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030]'
                  }`}
                >
                  <i className="fa-solid fa-objects-column"></i>
                </button>

                {quickAlignOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-64 bg-[#111824] border border-[#243044] rounded-xl shadow-2xl p-2 z-50 text-right select-none">
                    <div className="flex items-center justify-between px-2 py-1 border-b border-[#243044] mb-1.5">
                      <span className="text-[11px] font-extrabold text-[#F1F5F9]">محاذاة وتوزيع</span>
                      <button
                        type="button"
                        onClick={handleSelectAllItems}
                        className="text-[10px] font-bold text-[#D98A54] hover:underline cursor-pointer"
                      >
                        تحديد الكل
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1 mb-1.5">
                      <button
                        type="button"
                        onClick={() => handleQuickAlign('align-left')}
                        className="py-1.5 rounded bg-[#162030] hover:bg-[#1E2A3D] text-[11px] font-bold text-[#F1F5F9] cursor-pointer"
                      >
                        يسار
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAlign('align-center')}
                        className="py-1.5 rounded bg-[#162030] hover:bg-[#1E2A3D] text-[11px] font-bold text-[#D98A54] cursor-pointer"
                      >
                        وسط أفقي
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAlign('align-right')}
                        className="py-1.5 rounded bg-[#162030] hover:bg-[#1E2A3D] text-[11px] font-bold text-[#F1F5F9] cursor-pointer"
                      >
                        يمين
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAlign('align-top')}
                        className="py-1.5 rounded bg-[#162030] hover:bg-[#1E2A3D] text-[11px] font-bold text-[#F1F5F9] cursor-pointer"
                      >
                        أعلى
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAlign('align-middle')}
                        className="py-1.5 rounded bg-[#162030] hover:bg-[#1E2A3D] text-[11px] font-bold text-[#D98A54] cursor-pointer"
                      >
                        وسط عمودي
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAlign('align-bottom')}
                        className="py-1.5 rounded bg-[#162030] hover:bg-[#1E2A3D] text-[11px] font-bold text-[#F1F5F9] cursor-pointer"
                      >
                        أسفل
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1 border-t border-[#243044] pt-1.5">
                      <button
                        type="button"
                        onClick={() => handleQuickAlign('distribute-h')}
                        className="py-1.5 rounded bg-[#162030] hover:bg-[#1E2A3D] text-[10px] font-bold text-[#8B9BB2] hover:text-[#F1F5F9] cursor-pointer"
                      >
                        توزيع أفقي
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAlign('distribute-v')}
                        className="py-1.5 rounded bg-[#162030] hover:bg-[#1E2A3D] text-[10px] font-bold text-[#8B9BB2] hover:text-[#F1F5F9] cursor-pointer"
                      >
                        توزيع عمودي
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAlign('distribute-grid')}
                        title="ترتيب شبكي يبدأ من الزاوية السفلى اليسرى للوح"
                        className="py-1.5 rounded bg-[#162030] hover:bg-[#1E2A3D] text-[10px] font-bold text-[#D98A54] cursor-pointer"
                      >
                        شبكة
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleQuickAlign('align-origin')}
                      title="محاذاة العنصر أو التحديد مباشرةً مع زاوية الأصل السفلى اليسرى داخل هامش الأمان"
                      className="w-full mt-1.5 py-1.5 rounded bg-[#E59462]/15 hover:bg-[#E59462]/25 border border-[#E59462]/50 text-[10px] font-bold text-[#F3A87A] cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <i className="fa-solid fa-crosshairs text-[9px]"></i>
                      <span>محاذاة لزاوية الأصل (0,0)</span>
                    </button>
                  </div>
                )}
              </div>

              <span className="w-px h-3.5 bg-[#243044] mx-0.5" />

              {/* Edit Selected Geometry in Universal CAD Studio */}
              <button
                type="button"
                onClick={handleOpenSelectedInImportStudio}
                title="تعديل وتحليل القطعة المحددة في استوديو CAD / Vector وتفكيك أجزائها"
                aria-label="تعديل هندسي في الاستوديو"
                className="w-6 h-6 flex items-center justify-center text-[10px] text-[#F1F5F9] hover:text-[#D98A54] hover:bg-[#162030] rounded transition-colors cursor-pointer shrink-0"
              >
                <i className="fa-solid fa-pen-ruler"></i>
              </button>

              {/* Save Selected Item to Program Archive & Menus */}
              <button
                type="button"
                onClick={handleSaveSelectedCanvasItemToArchive}
                title="حفظ القطعة المحددة في أرشيف البرنامج وقائمة الأدوات"
                aria-label="حفظ في الأرشيف والقوائم"
                className="w-6 h-6 flex items-center justify-center text-[10px] text-[#D98A54] hover:bg-[#D98A54]/15 rounded transition-colors cursor-pointer shrink-0"
              >
                <i className="fa-solid fa-bookmark"></i>
              </button>

              {/* Contextual Delete Selected Icon Button */}
              <button
                type="button"
                onClick={handleDeleteSelected}
                title="حذف القطعة المحددة (Delete)"
                aria-label="حذف القطعة المحددة"
                className="w-6 h-6 flex items-center justify-center text-[10px] text-rose-400 hover:bg-rose-950/40 rounded transition-colors cursor-pointer shrink-0"
              >
                <i className="fa-solid fa-trash-can"></i>
              </button>
            </div>
          )}
        </div>

        {/* Zone 3 (Left in RTL): Streamlined Icon-Driven Primary Actions — Import, Copper Auto Nest, Export */}
        <div className="flex items-center gap-1.5 shrink-0">
          <input
            ref={unifiedFileImportInputRef}
            type="file"
            accept=".cad,.dxf,.dwg,.plt,.hpgl,.nc,.gcode,.gc,.tap,.svg,image/svg+xml,image/png,image/jpeg,image/webp,image/bmp,.png,.jpg,.jpeg,.webp"
            multiple
            onChange={(e) => {
              handleUnifiedFileImport(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          {/* Icon-Driven Universal CAD/DXF/SVG/Image Import Studio & Halftone Lab */}
          <div className="flex items-center rounded-md overflow-hidden border border-[#243044] bg-[#162030] h-7">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                handleOpenImportStudio(null);
              }}
              title={`استيراد وفهم وتعديل ملفات CAD / DXF / SVG / PNG / JPEG وحفظها بالأرشيف (${formatShortcutBadge(shortcutBindings.importDxf)})`}
              aria-label="استيراد ملفات CAD وDXF وSVG وصور"
              className="h-7 px-2 hover:bg-[#1E2A3D] text-[#F1F5F9] text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <i className="fa-solid fa-file-import text-[#D98A54]"></i>
              <span>استيراد</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setImageProcessingLabOpen(true);
              }}
              title="فتح نافذة التتبع والهافتون الصناعي (Trace & Halftone Lab)"
              aria-label="مختبر التتبع والهافتون"
              className="w-7 h-7 border-r border-[#243044] hover:bg-[#1E2A3D] text-[#8B9BB2] hover:text-[#F1F5F9] text-xs transition-colors cursor-pointer flex items-center justify-center"
            >
              <i className="fa-solid fa-microchip text-[#D98A54]"></i>
            </button>
          </div>

          {/* Primary Single-Click Copper Auto Nest Button (#D98A54) + Adjacent Settings Gear */}
          <div ref={nestingSettingsMenuRef} className="relative flex items-center h-7">
            <button
              type="button"
              onClick={(e) =>
                isNestingInProgress ? handleStopAutoNesting(e) : handleRunAutoNesting(e)
              }
              disabled={canvasItems.length === 0 && !isNestingInProgress}
              title={
                isNestingInProgress
                  ? 'إيقاف عملية التعشيش التطوري فوراً وإنهاء جميع Web Workers (AbortController)'
                  : nestingConfig.fastPackHeuristic
                  ? `وضع الرص السريع الفوري (Fast-Pack Heuristic): حساب فوري لمربعات الإحاطة للدفعات الكبيرة بدون دورات تدوير جينية (${formatShortcutBadge(shortcutBindings.runNesting)})`
                  : `تعشيش آلي (Auto Nest) على لوح قياسي 1200×800 مم (${formatShortcutBadge(shortcutBindings.runNesting)})`
              }
              aria-label="تعشيش آلي Auto Nest"
              className="btn-primary h-7 px-2.5 disabled:opacity-50 disabled:pointer-events-none text-[11px] font-extrabold rounded-r-md transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <i
                className={`fa-solid ${
                  isNestingInProgress
                    ? 'fa-stop'
                    : nestingConfig.fastPackHeuristic
                    ? 'fa-bolt'
                    : 'fa-table-cells-large'
                }`}
              ></i>
              <span className="font-mono tracking-tight">
                {isNestingInProgress
                  ? `${nestingProgress}%`
                  : nestingConfig.fastPackHeuristic
                  ? 'Fast Pack'
                  : 'Auto Nest'}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setNestingSettingsMenuOpen((prev) => !prev);
              }}
              title="إعدادات واستراتيجيات التعشيش الآلي (مفاضلة شاملة - 8 احتمالات)"
              aria-label="إعدادات التعشيش الآلي"
              className="btn-secondary w-7 h-7 text-[11px] font-bold rounded-l-md border-r-0 transition-colors cursor-pointer flex items-center justify-center"
            >
              <i
                className={`fa-solid fa-gear transition-transform duration-200 ${
                  nestingSettingsMenuOpen ? 'rotate-90 text-[#D98A54]' : 'text-[#F1F5F9]'
                }`}
              ></i>
            </button>

            {nestingSettingsMenuOpen && (
              <div className="absolute left-0 top-full mt-2 w-80 bg-[#111824] border border-[#243044] rounded-xl p-3 z-50 text-right select-none space-y-2.5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-[#243044] pb-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-[#F1F5F9]">
                      إعدادات محرك التعشيش (Auto-Nesting)
                    </h3>
                    <p className="text-[10px] text-[#8B9BB2]">
                      اختيار خوارزمية المفاضلة والتجميع على لوح 1200×800 مم
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNestingSettingsMenuOpen(false)}
                    className="text-[#8B9BB2] hover:text-white text-xs cursor-pointer"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <div
                  className={`rounded-lg border p-2.5 transition-colors ${
                    nestingConfig.fastPackHeuristic
                      ? 'bg-[#D98A54]/12 border-[#D98A54]/70'
                      : 'bg-[#162030] border-[#243044]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#F1F5F9]">
                        <i
                          className={`fa-solid fa-bolt ${
                            nestingConfig.fastPackHeuristic ? 'text-amber-400' : 'text-[#D98A54]'
                          }`}
                        ></i>
                        <span>وضع الرص السريع الفوري (Fast-Pack)</span>
                      </div>
                      <p className="text-[9.5px] leading-relaxed text-[#8B9BB2]">
                        حساب فوري لمربعات الإحاطة (Bounding-Box Heuristic) للدفعات الكبيرة بدون دورات التدوير الجينية
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(nestingConfig.fastPackHeuristic)}
                      aria-label="تفعيل وضع الرص السريع الفوري Fast-Pack Heuristic"
                      onClick={() => {
                        setNestingConfig((prev) => ({
                          ...prev,
                          fastPackHeuristic: !prev.fastPackHeuristic,
                          fastNesting: !prev.fastPackHeuristic,
                        }));
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-md border transition-colors cursor-pointer ${
                        nestingConfig.fastPackHeuristic
                          ? 'bg-[#D98A54] border-[#d68c64]'
                          : 'bg-[#121418] border-[#323842]'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-sm bg-[#F1F5F9] shadow transition-transform ${
                          nestingConfig.fastPackHeuristic ? '-translate-x-4' : '-translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {nestingConfig.fastPackHeuristic && (
                    <div className="mt-2 pt-2 border-t border-[#D98A54]/30 space-y-2">
                      <label className="flex items-center justify-between gap-2 text-[10px] text-[#F1F5F9] cursor-pointer">
                        <span>مواءمة سريعة 90° للصفوف (O(1) بدون بحث جيني)</span>
                        <input
                          type="checkbox"
                          checked={nestingConfig.allowRotation90 !== false}
                          onChange={(e) =>
                            setNestingConfig((prev) => ({
                              ...prev,
                              allowRotation90: e.target.checked,
                            }))
                          }
                          className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>

                      {canvasItems.length > 0 && (() => {
                        const preview = performFastNesting(canvasItems, {
                          ...nestingConfig,
                          fastPackHeuristic: true,
                          fastNesting: true,
                        });
                        return (
                          <div className="flex items-center justify-between gap-2 pt-1 text-[10px] font-mono tabular-nums text-[#8B9BB2]">
                            <span>
                              AABB: {preview.metrics.boundingBoxWidthMm}×{preview.metrics.boundingBoxHeightMm}mm ·{' '}
                              {preview.metrics.sheetsUsedCount ?? 1} لوح · {preview.metrics.computationTimeMs ?? 0.2}ms
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                handleRunAutoNesting(e);
                                setNestingSettingsMenuOpen(false);
                              }}
                              className="px-2 py-0.5 rounded bg-[#D98A54] text-[#0A0F17] font-sans font-extrabold text-[10px] hover:bg-[#d68c64] cursor-pointer shrink-0"
                            >
                              تطبيق فوري
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                <div
                  className={`space-y-1 transition-opacity ${
                    nestingConfig.fastPackHeuristic ? 'opacity-45 pointer-events-none' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold text-[#8B9BB2] block">
                      استراتيجية التعشيش (Tournament Strategy):
                    </label>
                    {nestingConfig.fastPackHeuristic && (
                      <span className="text-[9px] font-mono text-[#D98A54]">مُعطّل في Fast-Pack</span>
                    )}
                  </div>
                  <select
                    value={selectedNestingStrategy}
                    disabled={Boolean(nestingConfig.fastPackHeuristic)}
                    onChange={(e) => {
                      const nextStrat = e.target.value as NestingStrategyId;
                      setSelectedNestingStrategy(nextStrat);
                    }}
                    className="w-full bg-[#162030] text-[#F1F5F9] text-xs font-bold px-2.5 py-1.5 rounded-lg border border-[#243044] focus:outline-none focus:border-[#D98A54] cursor-pointer"
                  >
                    {NESTING_STRATEGY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="bg-[#162030] border border-[#243044] rounded-lg p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <label
                      htmlFor="nesting-clearance-offset-input"
                      className="text-[#8B9BB2] font-bold flex items-center gap-1"
                    >
                      <i className="fa-solid fa-arrows-left-right-to-line text-[#D98A54]"></i>
                      <span>هامش التداخل المسموح به (Clearance Offset):</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setNestingConfig((prev) => ({
                          ...prev,
                          partSpacing: 5,
                          sheetMargin: 5,
                        }));
                        setHoveredNfpMeasurement(null);
                      }}
                      title="استعادة قيمة خلوص الأمان الافتراضية (5.0 مم)"
                      className="text-[9px] font-mono text-[#8B9BB2] hover:text-[#D98A54] cursor-pointer"
                    >
                      افتراضي 5mm
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative flex items-center w-24 shrink-0">
                      <input
                        id="nesting-clearance-offset-input"
                        type="number"
                        min={0.5}
                        max={30}
                        step={0.5}
                        value={nestingConfig.partSpacing}
                        onChange={(e) => {
                          const raw = parseFloat(e.target.value);
                          if (!Number.isFinite(raw)) return;
                          const clamped = Math.min(30, Math.max(0.5, Number(raw.toFixed(2))));
                          setNestingConfig((prev) => ({
                            ...prev,
                            partSpacing: clamped,
                            sheetMargin: clamped,
                          }));
                          setHoveredNfpMeasurement(null);
                        }}
                        className="w-full bg-[#111824] text-[#F1F5F9] font-mono text-xs font-bold pl-7 pr-2 py-1 rounded border border-[#243044] focus:outline-none focus:border-[#D98A54]"
                      />
                      <span className="absolute left-2 text-[9px] font-mono text-[#8B9BB2] pointer-events-none">
                        mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={20}
                      step={0.5}
                      value={Math.min(20, nestingConfig.partSpacing)}
                      onChange={(e) => {
                        const clamped = Math.min(30, Math.max(0.5, Number(e.target.value)));
                        setNestingConfig((prev) => ({
                          ...prev,
                          partSpacing: clamped,
                          sheetMargin: clamped,
                        }));
                        setHoveredNfpMeasurement(null);
                      }}
                      className="w-full accent-[#D98A54] h-1.5 cursor-pointer"
                    />
                  </div>
                </div>

                <div
                  className={`bg-[#162030] border border-[#243044] rounded-lg p-2 space-y-1 transition-opacity ${
                    nestingConfig.fastPackHeuristic ? 'opacity-45 pointer-events-none' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#8B9BB2] font-bold">معامل التكتل (Compact-First):</span>
                    <span className="font-mono font-bold text-[#D98A54]">
                      {compactFirstWeight.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={5.0}
                    step={0.1}
                    disabled={Boolean(nestingConfig.fastPackHeuristic)}
                    value={compactFirstWeight}
                    onChange={(e) => setCompactFirstWeight(Number(e.target.value))}
                    className="w-full accent-[#D98A54] h-1.5 cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#243044]">
                  <button
                    type="button"
                    onClick={() => {
                      handleRunQuickPack();
                      setNestingSettingsMenuOpen(false);
                    }}
                    disabled={isNestingInProgress || canvasItems.length === 0}
                    className="btn-secondary py-1.5 px-2 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <i className="fa-solid fa-grip-lines text-[#D98A54]"></i>
                    <span>رص شريطي 1D</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNfpPaths((prev) => !prev);
                      setHoveredNfpMeasurement(null);
                    }}
                    disabled={canvasItems.length === 0}
                    title="تفعيل أو تعطيل إظهار مضلع عدم التداخل (No-Fit Polygon) للعناصر المحددة لفحص خلوص الأمان (5 مم)"
                    aria-pressed={showNfpPaths}
                    className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      showNfpPaths
                        ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                        : 'btn-secondary'
                    }`}
                  >
                    <i className="fa-solid fa-draw-polygon text-[#D98A54]"></i>
                    <span>{showNfpPaths ? 'إخفاء NFP' : 'مسارات NFP'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowNfpPaths((prev) => !prev);
                      setHoveredNfpMeasurement(null);
                    }}
                    disabled={canvasItems.length === 0}
                    title="فحص خلوص التداخلات ومضلع عدم التداخل (NFP Visualization) للعناصر المحددة"
                    aria-pressed={showNfpPaths}
                    className={`col-span-2 py-1.5 px-2.5 rounded-lg text-[10px] font-bold border flex items-center justify-between cursor-pointer disabled:opacity-40 transition-colors ${
                      showNfpPaths
                        ? 'bg-fuchsia-500/15 border-fuchsia-400/70 text-[#F1F5F9]'
                        : 'btn-secondary'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <i className="fa-solid fa-vector-square text-fuchsia-400"></i>
                      <span>
                        فحص خلوص NFP للعناصر المحددة (
                        {selectedItemIds.length > 0
                          ? `${selectedItemIds.length} محدد`
                          : selectedItemId
                          ? '1 محدد'
                          : `الكل ${canvasItems.length}`}
                        )
                      </span>
                    </span>
                    <span
                      className={`font-mono text-[9px] px-1.5 py-0.5 rounded ${
                        showNfpPaths
                          ? 'bg-fuchsia-500/25 text-fuchsia-300 border border-fuchsia-400/40'
                          : 'text-[#8B9BB2]'
                      }`}
                    >
                      {showNfpPaths ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  {showNfpPaths && memoizedNfpDebugItems.length > 0 && (() => {
                    const overlapCount = memoizedNfpDebugItems.filter((d) => d.hasOverlap).length;
                    const minGap = Math.min(
                      ...memoizedNfpDebugItems.map((d) => d.minClearanceMm)
                    );
                    return (
                      <div
                        className={`col-span-2 px-2.5 py-1.5 rounded-lg border text-[10px] flex items-center justify-between ${
                          overlapCount > 0
                            ? 'bg-rose-950/50 border-rose-500/50 text-rose-200'
                            : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                        }`}
                      >
                        <span className="font-bold flex items-center gap-1.5">
                          <i
                            className={`fa-solid ${
                              overlapCount > 0
                                ? 'fa-triangle-exclamation text-rose-400'
                                : 'fa-circle-check text-emerald-400'
                            }`}
                          ></i>
                          <span>
                            {overlapCount > 0
                              ? `تنبيه: ${overlapCount} تداخل في مجال الأمان (${nestingConfig.partSpacing.toFixed(1)} مم)`
                              : `خلوص الأمان محقق بالكامل (≥ ${nestingConfig.partSpacing.toFixed(1)} مم)`}
                          </span>
                        </span>
                        <span className="font-mono font-bold text-[10px]">
                          {Number.isFinite(minGap)
                            ? `${minGap.toFixed(1)}mm`
                            : `${nestingConfig.partSpacing.toFixed(1)}mm`}
                        </span>
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => setShowNestingGhostPreview((prev) => !prev)}
                    className={`col-span-2 py-1.5 px-2 rounded-lg text-[10px] font-bold border flex items-center justify-between cursor-pointer ${
                      showNestingGhostPreview
                        ? 'bg-[#D98A54]/15 border-[#D98A54] text-[#F1F5F9]'
                        : 'btn-secondary'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <i className="fa-solid fa-ghost text-[#D98A54]"></i>
                      <span>معاينة شبحية فورية للتعشيش (Ghost Preview)</span>
                    </span>
                    <span className="font-mono text-[9px] text-[#D98A54]">
                      {showNestingGhostPreview ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Laser Production Preflight Trigger Pill */}
          <PreflightStatusTrigger
            report={memoizedPreflightReport}
            isOpen={preflightOpen}
            onClick={() => {
              setPendingPreflightExport(null);
              setPreflightOpen((prev) => !prev);
            }}
          />

          {/* Unified Icon-Driven Export & Pricing Capsule (SVG / DXF + Layers / Pricing Bridge) */}
          <div ref={dxfConfigMenuRef} className="relative flex items-center rounded-md border border-[#243044] bg-[#162030] h-7">
            <button
              type="button"
              onClick={() => handleDownloadLocal('svg')}
              title={`تصدير ملف SVG قياسي (${formatShortcutBadge(shortcutBindings.exportSvg)})`}
              aria-label="تصدير SVG"
              className="w-7 h-full hover:bg-[#1E2A3D] text-[#F1F5F9] text-[11px] transition-colors cursor-pointer flex items-center justify-center rounded-r-md"
            >
              <i className="fa-solid fa-bezier-curve text-[#D98A54]"></i>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadLocal('dxf')}
              title={`تصدير ملف DXF متعدد الطبقات (${formatShortcutBadge(shortcutBindings.exportDxf)})`}
              aria-label="تصدير DXF"
              className="w-7 h-full border-r border-[#243044] hover:bg-[#1E2A3D] text-[#F1F5F9] text-[11px] transition-colors cursor-pointer flex items-center justify-center"
            >
              <i className="fa-solid fa-file-export text-[#D98A54]"></i>
            </button>

            <button
              type="button"
              onClick={() => setDxfConfigOpen((prev) => !prev)}
              title="إعدادات طبقات DXF وقوالب الليزر"
              aria-label="إعدادات طبقات DXF"
              className={`w-6 h-full border-r border-[#243044] hover:bg-[#1E2A3D] text-[10px] transition-colors cursor-pointer flex items-center justify-center ${
                dxfConfigOpen ? 'bg-[#D98A54]/20 text-[#D98A54]' : 'text-[#8B9BB2] hover:text-[#F1F5F9]'
              }`}
            >
              <i className="fa-solid fa-sliders text-[#D98A54]"></i>
            </button>

            <button
              type="button"
              onClick={sendToPricingAndInventory}
              disabled={canvasItems.length === 0}
              title="إرسال مخرجات التعشيش ومسارات القص والحفر إلى قسم التسعير والمخزون"
              aria-label="إرسال إلى التسعير والمخزون"
              className="w-7 h-full border-r border-[#243044] hover:bg-[#1E2A3D] disabled:opacity-40 disabled:pointer-events-none text-[#F1F5F9] text-[11px] transition-colors cursor-pointer flex items-center justify-center rounded-l-md"
            >
              <i className="fa-solid fa-boxes-stacked text-[#D98A54]"></i>
            </button>

            {dxfConfigOpen && (
              <div className="absolute left-0 top-full mt-2 w-96 bg-[#111824] border border-[#243044] rounded-xl shadow-2xl p-3.5 z-50 text-right select-none space-y-3">
                <div className="flex items-center justify-between border-b border-[#243044] pb-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-[#F1F5F9]">
                      محرك تصدير DXF متعدد الطبقات (Multi-Layer DXF)
                    </h3>
                    <p className="text-[10px] text-[#8B9BB2]">
                      تخصيص أسماء طبقات الليزر حسب الخامة المخصصة للعنصر
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDxfConfigOpen(false)}
                    className="text-[#8B9BB2] hover:text-white text-xs cursor-pointer"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#8B9BB2]">
                    قالب الخامة المخصص للعنصر المحدد ({selectedItemIds.length || 1} قطعة):
                  </label>
                  <select
                    value={activeItemPreset?.id || ''}
                    onChange={(e) => {
                      const found = materialPresets.find((p) => p.id === e.target.value);
                      if (found) handleApplyMaterialPreset(found);
                    }}
                    className="w-full px-2.5 py-1.5 bg-[#162030] border border-[#243044] rounded-lg text-xs text-[#F1F5F9] font-bold focus:outline-none focus:border-[#D98A54]"
                  >
                    {materialPresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name} ({preset.category} | {preset.thickness}mm | Power: {preset.power}%)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 text-[11px] text-[#F1F5F9]">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>إلحاق القوة والسرعة باسم الطبقة (CUT_P65_S18)</span>
                    <input
                      type="checkbox"
                      checked={dxfAppendLaserParams}
                      onChange={(e) => setDxfAppendLaserParams(e.target.checked)}
                      className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>تضمين إطار لوح الخامة كطبقة إرشاد (GUIDE)</span>
                    <input
                      type="checkbox"
                      checked={dxfIncludeSheetGuide}
                      onChange={(e) => setDxfIncludeSheetGuide(e.target.checked)}
                      className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>تصدير العناصر المحددة فقط ({selectedItemIds.length} محددة)</span>
                    <input
                      type="checkbox"
                      checked={dxfExportSelectedOnly}
                      onChange={(e) => setDxfExportSelectedOnly(e.target.checked)}
                      className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <div className="pt-1.5 border-t border-[#243044] space-y-1.5">
                    <div className="text-[10px] font-bold text-[#D98A54] flex items-center justify-between">
                      <span>تحسين DXF R12 للسرعة والقص</span>
                      <kbd className="text-[9px] font-mono px-1 rounded bg-[#0A0F17] text-[#8B9BB2]">Alt+O</kbd>
                    </div>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>تبسيط النقاط وإزالة الخطوط المكررة (RDP)</span>
                      <input
                        type="checkbox"
                        checked={dxfOptimizePaths}
                        onChange={(e) => setDxfOptimizePaths(e.target.checked)}
                        className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>تحويل المنحنيات لأقواس R12 (Bulge 42)</span>
                      <input
                        type="checkbox"
                        checked={dxfFitArcsR12}
                        onChange={(e) => setDxfFitArcsR12(e.target.checked)}
                        className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>تعويض عرض شعاع الليزر (Kerf Offset)</span>
                      <input
                        type="checkbox"
                        checked={dxfApplyKerfOffset}
                        onChange={(e) => setDxfApplyKerfOffset(e.target.checked)}
                        className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
                      />
                    </label>
                    {lastDxfOptStats && lastDxfOptStats.verticesBefore > 0 && (
                      <div className="px-2 py-1 rounded bg-[#0A0F17] border border-emerald-500/30 text-[10px] font-mono tabular-nums text-emerald-300 flex items-center justify-between gap-2">
                        <span>
                          {lastDxfOptStats.verticesBefore} → {lastDxfOptStats.verticesAfter} نقطة (−{lastDxfOptStats.reductionPercent}%)
                        </span>
                        <span>
                          {lastDxfOptStats.arcsFitted} قوس
                          {lastDxfOptStats.commonLineLengthSavedMm > 0
                            ? ` · −${(lastDxfOptStats.commonLineLengthSavedMm / 1000).toFixed(2)}م مشترك`
                            : ''}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    handleDownloadLocal('dxf');
                    setDxfConfigOpen(false);
                  }}
                  className="btn-primary w-full py-2 font-extrabold text-xs rounded-lg cursor-pointer"
                >
                  <i className="fa-solid fa-download ml-1"></i>
                  <span>تنزيل ملف DXF R12 محسّن</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleExportLightBurn();
                    setDxfConfigOpen(false);
                  }}
                  className="w-full py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-200 font-bold text-[11px] cursor-pointer transition-colors"
                >
                  <i className="fa-solid fa-fire-flame-curved ml-1"></i>
                  <span>تنزيل مشروع LightBurn (.lbrn2) بطاقات الطبقات</span>
                </button>
                {multiSheetPlan && multiSheetPlan.totalSheets > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      handleExportAllSheetsDxf();
                      setDxfConfigOpen(false);
                    }}
                    className="w-full py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/50 text-emerald-200 font-bold text-[11px] cursor-pointer transition-colors"
                  >
                    <i className="fa-solid fa-layer-group ml-1"></i>
                    <span>تنزيل جميع الألواح ({multiSheetPlan.totalSheets} ملفات)</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Small Non-Intrusive Auto-Save Toast Notification */}
      {autoSaveToast && (
        <div
          role={autoSaveToast.variant === 'error' ? 'alert' : 'status'}
          aria-live={autoSaveToast.variant === 'error' ? 'assertive' : 'polite'}
          className={`fixed bottom-5 left-5 z-50 flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#111824]/95 border text-[#F1F5F9] shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-2 duration-200 ${
            autoSaveToast.variant === 'error'
              ? 'border-red-500/70'
              : 'border-[#D98A54]/60'
          }`}
        >
          <span
            className={`w-6 h-6 rounded-lg border flex items-center justify-center text-xs shrink-0 ${
              autoSaveToast.variant === 'error'
                ? 'bg-red-500/20 border-red-500/50 text-red-400'
                : 'bg-[#D98A54]/20 border-[#D98A54]/50 text-[#D98A54]'
            }`}
          >
            <i className={autoSaveToast.variant === 'error' ? 'fa-solid fa-triangle-exclamation' : 'fa-solid fa-check'}></i>
          </span>
          <div className="text-right">
            <p className="text-xs font-extrabold text-[#F1F5F9] leading-tight">
              {autoSaveToast.message}
            </p>
            <p className="text-[10px] font-mono text-[#8B9BB2] leading-tight mt-0.5">
              {autoSaveToast.timeStr} •{' '}
              {autoSaveToast.variant === 'error' ? 'تنبيه التحقق من القيم' : 'حفظ صامت بالخلفية'}
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setAutoSaveToast(null);
            }}
            className="mr-1 text-[#8B9BB2] hover:text-white text-xs cursor-pointer"
            title="إغلاق التنبيه"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>
      )}

      {/* Main Content Area: 3-Column Precision Engineering Grid (Explorer | Viewport | Inspector) */}
      {activeTab === 'workspace' && (
        <div className="flex-1 grid grid-cols-[292px_1fr_340px] overflow-hidden">
          {/* 1. Right Sidebar (RTL): Engineering Explorer — Tools Registry, Program Archive, Material Library, Batch */}
          <aside className="bg-[#0E131B] border-l border-[#212C3D] flex flex-col h-full overflow-hidden select-none">
            <div className="border-b border-[#212C3D] bg-[#0A0E15] grid grid-cols-4">
              <button
                type="button"
                onClick={() => setSidebarMode('tools')}
                className={`py-2.5 px-1 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  sidebarMode === 'tools'
                    ? 'border-[#D98A54] text-[#F1F5F9] bg-[#0E131B]'
                    : 'border-transparent text-[#8E9CB2] hover:text-[#F1F5F9] hover:bg-[#111824]'
                }`}
              >
                <i className={`fa-solid fa-cubes text-[10px] ${sidebarMode === 'tools' ? 'text-[#D98A54]' : 'text-[#64748B]'}`}></i>
                <span>الأدوات</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarMode('archive')}
                className={`py-2.5 px-1 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  sidebarMode === 'archive'
                    ? 'border-[#D98A54] text-[#F1F5F9] bg-[#0E131B]'
                    : 'border-transparent text-[#8E9CB2] hover:text-[#F1F5F9] hover:bg-[#111824]'
                }`}
              >
                <i className={`fa-solid fa-box-archive text-[10px] ${sidebarMode === 'archive' ? 'text-[#D98A54]' : 'text-[#64748B]'}`}></i>
                <span>الأرشيف</span>
                {programArchiveItems.length > 0 && (
                  <span className="font-mono text-[9.5px] tabular-nums text-[#64748B]">
                    {programArchiveItems.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setSidebarMode('materials')}
                className={`py-2.5 px-1 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  sidebarMode === 'materials'
                    ? 'border-[#D98A54] text-[#F1F5F9] bg-[#0E131B]'
                    : 'border-transparent text-[#8E9CB2] hover:text-[#F1F5F9] hover:bg-[#111824]'
                }`}
              >
                <i className={`fa-solid fa-layer-group text-[10px] ${sidebarMode === 'materials' ? 'text-[#D98A54]' : 'text-[#64748B]'}`}></i>
                <span>الخامات</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarMode('batch')}
                className={`py-2.5 px-1 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  sidebarMode === 'batch'
                    ? 'border-[#D98A54] text-[#F1F5F9] bg-[#0E131B]'
                    : 'border-transparent text-[#8E9CB2] hover:text-[#F1F5F9] hover:bg-[#111824]'
                }`}
              >
                <i className={`fa-solid fa-gears text-[10px] ${sidebarMode === 'batch' ? 'text-[#D98A54]' : 'text-[#64748B]'}`}></i>
                <span>الدفعات</span>
              </button>
            </div>

            {sidebarMode === 'tools' && (
              <div className="flex-1 overflow-y-auto">
                {/* Instant Tool Search & Expand/Collapse Header */}
                <div className="flex items-center gap-1.5 sticky top-0 z-10 bg-[#0E131B] px-2.5 py-2 border-b border-[#212C3D]">
                  <div className="relative flex-1">
                    <i className="fa-solid fa-magnifying-glass absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[#64748B] pointer-events-none"></i>
                    <input
                      type="text"
                      value={toolSearchQuery}
                      onChange={(e) => setToolSearchQuery(e.target.value)}
                      placeholder="بحث في المولدات والأدوات الهندسية..."
                      className="w-full bg-[#0A0E15] border border-[#212C3D] focus:border-[#D98A54] rounded pr-7 pl-6 py-1.5 text-[11.5px] text-[#F1F5F9] placeholder-[#64748B] focus:outline-none transition-colors"
                    />
                    {toolSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setToolSearchQuery('')}
                        title="مسح البحث"
                        className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-[#9BA8BC] hover:text-[#F1F5F9] cursor-pointer"
                      >
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const allKeys = [...Object.keys(CategoriesConfig), CUSTOM_SAVED_MENU_KEY];
                      const allExpanded = allKeys.every((k) => expandedCategoryKeys[k]);
                      const nextState: Record<string, boolean> = {};
                      allKeys.forEach((k) => {
                        nextState[k] = !allExpanded;
                      });
                      setExpandedCategoryKeys(nextState);
                    }}
                    title="فتح أو طي جميع الأقسام بنقرة واحدة"
                    className="w-7 h-7 rounded bg-[#0A0E15] hover:bg-[#1B2433] border border-[#212C3D] text-[10px] text-[#9BA8BC] hover:text-[#D98A54] transition-colors cursor-pointer flex items-center justify-center shrink-0"
                  >
                    <i className="fa-solid fa-bars-staggered"></i>
                  </button>
                </div>

                {/* Dedicated Custom Saved Designs Menu Accordion (Pinned Imported Files) */}
                {(() => {
                  const normalizedQuery = toolSearchQuery.trim().toLowerCase();
                  const customPinned = programArchiveItems.filter(
                    (it) =>
                      it.pinnedToProgramMenu &&
                      (it.menuCategoryKey === CUSTOM_SAVED_MENU_KEY ||
                        !CategoriesConfig[it.menuCategoryKey]) &&
                      (!normalizedQuery ||
                        it.name.toLowerCase().includes(normalizedQuery) ||
                        it.format.toLowerCase().includes(normalizedQuery))
                  );
                  if (customPinned.length === 0) return null;
                  const isExpanded = normalizedQuery
                    ? true
                    : expandedCategoryKeys[CUSTOM_SAVED_MENU_KEY] !== false;
                  return (
                    <div className="rounded-xl border border-[#D98A54]/50 bg-[#162030] overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCategoryKeys((prev) => ({
                            ...prev,
                            [CUSTOM_SAVED_MENU_KEY]: prev[CUSTOM_SAVED_MENU_KEY] === false,
                          }))
                        }
                        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-[#111824] hover:bg-[#162030] text-xs font-bold text-[#F1F5F9] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <i className="fa-solid fa-bookmark text-[#D98A54] w-4 text-center shrink-0"></i>
                          <span className="truncate text-[#F1F5F9]">قائمة التصاميم المحفوظة</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-mono tabular-nums text-[#D98A54]">
                            {customPinned.length}
                          </span>
                          <i
                            className={`fa-solid fa-chevron-down text-[10px] text-[#8B9BB2] transition-transform duration-200 ${
                              isExpanded ? 'rotate-180 text-[#D98A54]' : ''
                            }`}
                          ></i>
                        </div>
                      </button>
                      {isExpanded && (
                        <div className="p-1.5 space-y-1 border-t border-[#243044]">
                          {customPinned.map((arch) => (
                            <div
                              key={arch.id}
                              className="w-full px-2 py-1.5 rounded-lg bg-[#111824] hover:bg-[#1E2A3D] border border-[#243044] flex items-center justify-between gap-2"
                            >
                              <button
                                type="button"
                                onClick={() => handleInsertArchiveItem(arch, false)}
                                title="إدراج التصميم المحفوظ في اللوح"
                                className="flex-1 min-w-0 text-right cursor-pointer"
                              >
                                <div className="text-xs font-bold text-[#F1F5F9] truncate">
                                  {arch.name}
                                </div>
                                <div className="text-[10px] font-mono tabular-nums text-[#8B9BB2]">
                                  {arch.format} · {Math.round(arch.widthMm)}×{Math.round(arch.heightMm)}mm
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditArchiveItemInStudio(arch)}
                                title="تعديل في الاستوديو"
                                className="w-6 h-6 rounded bg-[#0A0F17] hover:text-[#D98A54] text-[#8B9BB2] text-[10px] flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <i className="fa-solid fa-pen"></i>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Collapsible Category Dropdown Accordions */}
                {Object.entries(CategoriesConfig).map(([catKey, category]) => {
                  const normalizedQuery = toolSearchQuery.trim().toLowerCase();
                  const allToolsEntries = Object.entries(category.tools);
                  const toolsEntries = normalizedQuery
                    ? allToolsEntries.filter(
                        ([tKey, tObj]) =>
                          tObj.name.toLowerCase().includes(normalizedQuery) ||
                          tKey.toLowerCase().includes(normalizedQuery) ||
                          category.title.toLowerCase().includes(normalizedQuery)
                      )
                    : allToolsEntries;

                  const pinnedInCat = programArchiveItems.filter(
                    (it) =>
                      it.pinnedToProgramMenu &&
                      it.menuCategoryKey === catKey &&
                      (!normalizedQuery ||
                        it.name.toLowerCase().includes(normalizedQuery) ||
                        it.format.toLowerCase().includes(normalizedQuery))
                  );

                  if (normalizedQuery && toolsEntries.length === 0 && pinnedInCat.length === 0) {
                    return null;
                  }

                  const isCatExpanded = normalizedQuery ? true : Boolean(expandedCategoryKeys[catKey]);
                  const isCatActive = selectedCategoryKey === catKey;

                  return (
                    <div
                      key={catKey}
                      className={`border-b border-[#212C3D] transition-colors ${
                        isCatActive ? 'bg-[#111722]' : 'bg-[#0E131B]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCategoryKeys((prev) => ({
                            ...prev,
                            [catKey]: !prev[catKey],
                          }))
                        }
                        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-[#141B26] text-[11.5px] font-semibold font-display transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <i
                            className={`fa-solid ${category.icon} ${
                              isCatActive ? 'text-[#D98A54]' : 'text-[#64748B]'
                            } w-4 text-center text-[11px] shrink-0`}
                          ></i>
                          <span className={`truncate ${isCatActive ? 'text-[#F1F5F9]' : 'text-[#B4C0D2]'}`}>
                            {category.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] font-mono tabular-nums text-[#64748B]">
                            {toolsEntries.length + pinnedInCat.length}
                          </span>
                          <i
                            className={`fa-solid fa-chevron-down text-[9px] text-[#64748B] transition-transform duration-150 ${
                              isCatExpanded ? 'rotate-180 text-[#D98A54]' : ''
                            }`}
                          ></i>
                        </div>
                      </button>

                      {isCatExpanded && (
                        <div className="px-2 pb-2 pt-0.5 space-y-0.5 bg-[#0A0E15]/60">
                          {toolsEntries.map(([toolKey, tool]) => {
                            const isSelected = selectedCategoryKey === catKey && selectedToolKey === toolKey;
                            return (
                              <button
                                key={`${catKey}::${toolKey}`}
                                type="button"
                                title={tool.name}
                                onClick={() => handleSelectTool(catKey, toolKey)}
                                className={`group w-full text-right px-2.5 py-1.5 rounded-md text-[11px] transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#D98A54]/14 text-[#F1F5F9] border border-[#D98A54]/60 font-semibold'
                                    : 'text-[#9BA8BC] hover:bg-[#141B26] hover:text-[#F1F5F9] border border-transparent'
                                }`}
                              >
                                <span dir="auto" className="truncate min-w-0 flex-1 text-right">
                                  {tool.name}
                                </span>
                                <span
                                  className={`text-[9.5px] font-mono tabular-nums shrink-0 transition-opacity ${
                                    isSelected
                                      ? 'text-[#D98A54] opacity-100'
                                      : 'text-[#64748B] opacity-40 group-hover:opacity-100'
                                  }`}
                                >
                                  {tool.params.length}P
                                </span>
                              </button>
                            );
                          })}

                          {pinnedInCat.map((arch) => (
                            <div
                              key={`pinned-${arch.id}`}
                              className="w-full px-2.5 py-1.5 rounded bg-[#0E131B] hover:bg-[#141B26] border border-[#212C3D] flex items-center justify-between gap-2"
                            >
                              <button
                                type="button"
                                onClick={() => handleInsertArchiveItem(arch, false)}
                                title="تصميم محفوظ في هذه القائمة — انقر للإدراج في اللوح"
                                className="flex-1 min-w-0 text-right flex items-center gap-1.5 cursor-pointer"
                              >
                                <i className="fa-solid fa-bookmark text-[10px] text-[#D98A54] shrink-0"></i>
                                <span className="text-[11.5px] font-semibold text-[#F1F5F9] truncate">
                                  {arch.name}
                                </span>
                              </button>
                              <span className="text-[9.5px] font-mono tabular-nums text-[#64748B] shrink-0">
                                {arch.format}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {sidebarMode === 'archive' && (
              <Suspense
                fallback={
                  <div className="p-4 text-xs text-[#9BA8BC] text-center">جارٍ تحميل الأرشيف...</div>
                }
              >
                <ProgramArchivePanel
                  items={programArchiveItems}
                  hasSelectedCanvasItem={Boolean(activeCanvasItem)}
                  onOpenImportStudio={() => handleOpenImportStudio(null)}
                  onSaveSelectedCanvasItem={handleSaveSelectedCanvasItemToArchive}
                  onInsertArchiveItem={handleInsertArchiveItem}
                  onEditArchiveItem={handleEditArchiveItemInStudio}
                  onTogglePinToMenu={handleToggleArchivePinToMenu}
                  onChangeMenuCategory={handleChangeArchiveMenuCategory}
                  onDeleteArchiveItem={handleDeleteArchiveItem}
                  onImportArchiveBackup={handleImportArchiveBackup}
                  onPreviewArchiveItem3D={(archiveItem) => {
                    setPreview3DOverrideItem({
                      id: archiveItem.id,
                      name: archiveItem.name,
                      svg: archiveItem.svg,
                      x: 0,
                      y: 0,
                      widthMm: archiveItem.widthMm || 120,
                      heightMm: archiveItem.heightMm || 120,
                      rotation: 0,
                      scaleX: 1,
                      scaleY: 1,
                      thicknessMm: activePreset?.thickness || 3,
                      toolKey: archiveItem.format || 'ArchiveItem',
                    });
                    setBox3DPreviewOpen(true);
                  }}
                />
              </Suspense>
            )}

            {sidebarMode === 'materials' && (
              <MaterialLibraryPanel
                presets={materialPresets}
                activePresetId={activePresetId}
                onApplyPreset={handleApplyMaterialPreset}
                onSavePreset={handleSaveMaterialPreset}
                onDeletePreset={handleDeleteMaterialPreset}
                onResetPresets={handleResetMaterialPresets}
              />
            )}

            {sidebarMode === 'batch' && (
              <Suspense
                fallback={
                  <div className="p-4 text-xs text-[#9BA8BC] text-center">جارٍ تحميل المعالج الدفعي...</div>
                }
              >
                <BatchProcessorPanel
                  materialPresets={materialPresets}
                  activePresetId={activePresetId}
                  onSelectPresetId={(id) => {
                    const found = materialPresets.find((p) => p.id === id);
                    if (found) handleApplyMaterialPreset(found);
                  }}
                  canvasItems={canvasItems}
                  selectedItemIds={selectedItemIds}
                  currentToolKey={selectedToolKey}
                  currentParamValues={paramValues}
                  fastPackHeuristic={Boolean(nestingConfig.fastPackHeuristic)}
                  onToggleFastPackHeuristic={(enabled) =>
                    setNestingConfig((prev) => ({
                      ...prev,
                      fastPackHeuristic: enabled,
                      fastNesting: enabled,
                    }))
                  }
                  onCommitBatchToCanvas={handleCommitBatchToCanvas}
                />
              </Suspense>
            )}
          </aside>

          {/* 2. Center Area: Interactive Canvas Viewer (Vector CAD Viewport) */}
          <main className="flex flex-col bg-[#0A0F17] overflow-hidden relative">

            {/* Auto-Nesting Calculation Progress Bar & Expanded Debugging Metrics Overlay */}
            {(isNestingInProgress || Boolean(nestingMetrics)) && (
            <Suspense fallback={null}>
            <AutoNestProgressBar
              visible={isNestingInProgress}
              progress={nestingProgress}
              stageLabel={nestingStageLabel}
              itemsCount={canvasItems.length}
              sheetWidthMm={nestingConfig.sheetWidth}
              sheetHeightMm={nestingConfig.sheetHeight}
              marginMm={nestingConfig.partSpacing}
              metrics={nestingMetrics}
              selectedStrategy={selectedNestingStrategy}
              onSelectStrategy={(strategyId) => {
                setSelectedNestingStrategy(strategyId);
                if (canvasItems.length > 0 && !isNestingInProgress) {
                  const snapshotItems = cloneItems(canvasItems);
                  const result = performAutoNesting(snapshotItems, false, strategyId);
                  commitCanvasItems(result.items);
                  const mergedMetrics = {
                    ...result.metrics,
                    evaluatedHypothesesCount:
                      nestingMetrics?.evaluatedHypothesesCount ?? result.metrics.evaluatedHypothesesCount,
                    hypothesisScores:
                      nestingMetrics?.hypothesisScores && nestingMetrics.hypothesisScores.length > 1
                        ? nestingMetrics.hypothesisScores
                        : result.metrics.hypothesisScores,
                  };
                  setNestingMetrics(mergedMetrics);
                  setManualNestBaseline(
                    captureManualNestBaseline(result.items, mergedMetrics, nestingConfig, compactFirstWeight)
                  );
                  setShowSheetOverlay(true);
                  setPan({ x: 0, y: 0 });
                }
              }}
              showNfpPaths={showNfpPaths}
              onToggleNfpPaths={() => {
                setShowNfpPaths((prev) => !prev);
                setHoveredNfpMeasurement(null);
              }}
              nfpDebugItems={memoizedNfpDebugItems}
              strategyRecommendation={memoizedStrategyRecommendation}
              liveConvergenceLog={liveConvergenceLog}
              activeWorkers={activeCpuWorkers}
              compactFirstWeight={compactFirstWeight}
              onChangeCompactFirstWeight={(nextW) => setCompactFirstWeight(nextW)}
              onStopNesting={() => handleStopAutoNesting()}
              manualComparison={manualNestComparison}
              manualLessonsCount={manualLessonsSummary.totalLessons}
              learnedManualPartsCount={manualLessonsSummary.learnedPartsCount}
              recentManualLessons={manualLessonsSummary.recentLessons}
              onLearnFromManualEdit={handleLearnFromManualEdit}
              onRevertToAutoNest={handleRevertToAutoNest}
              onClearManualLessons={handleClearManualLessons}
              onRunMultiSheetSplit={handleRunMultiSheetSplit}
              multiSheetTotalSheets={Math.max(
                multiSheetPlan?.totalSheets ?? 0,
                nestingMetrics?.sheetsUsedCount ?? 0
              )}
              activeSheetIndex={activeSheetIndex}
              multiSheetSummaries={
                multiSheetPlan?.sheets.map((s) => ({
                  sheetIndex: s.sheetIndex,
                  labelAr: s.labelAr,
                  itemCount: s.itemCount,
                  utilizationPercent: s.utilizationPercent,
                })) ?? []
              }
              onSwitchMultiSheet={handleSwitchMultiSheet}
              onExportAllSheetsDxf={handleExportAllSheetsDxf}
              onExportMemoryJson={() => {
                const memory = HeuristicMemoryManager.loadMemory();
                const blob = new Blob([JSON.stringify(memory, null, 2)], {
                  type: 'application/json;charset=utf-8',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'nesting_memory.json';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
              }}
            />
            </Suspense>
            )}

            {/* Interactive Canvas Surface with Engineering Grid, Visual Rulers & Material Sheet Boundary */}
            <div
              ref={canvasViewportRef}
              onWheel={handleWheel}
              onMouseDownCapture={handleCanvasMouseDownCapture}
              onMouseDown={handleCanvasMouseDown}
              onAuxClick={(e) => {
                if (e.button === 1) e.preventDefault();
              }}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onDoubleClick={(e) => {
                if (e.target === e.currentTarget) {
                  handleZoomToFitSheet();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                  handleUnifiedFileImport(e.dataTransfer.files);
                }
              }}
              onMouseLeave={() => {
                if (!isPanning) {
                  handleCanvasMouseUp();
                }
                if (cursorChipRef.current) cursorChipRef.current.style.opacity = '0';
                if (cursorTickXRef.current) cursorTickXRef.current.style.opacity = '0';
                if (cursorTickYRef.current) cursorTickYRef.current.style.opacity = '0';
              }}
              style={{
                backgroundColor: '#07090D',
              }}
              className={`cad-viewport-glow flex-1 relative overflow-hidden flex items-center justify-center select-none ${
                boxZoomActive
                  ? 'cursor-crosshair'
                  : isSpaceHandHeld || isPanning
                  ? 'cursor-grabbing'
                  : 'cursor-grab active:cursor-grabbing'
              }`}
            >
              {/* Precision Millimeter-Calibrated CAD Engineering Background Grid (100% Locked to Rulers & Sheet Origin) */}
              {gridStyle !== 'none' &&
                (() => {
                  const centerScreenX = viewportSize.width / 2 + pan.x;
                  const centerScreenY = viewportSize.height / 2 + pan.y;
                  const effectivePxPerMm = Math.max(0.05, pxPerMm * zoom);
                  const majorStepMm =
                    effectivePxPerMm >= 3.2
                      ? 20
                      : effectivePxPerMm >= 1.5
                      ? 50
                      : effectivePxPerMm >= 0.7
                      ? 100
                      : 200;
                  const mediumStepMm = majorStepMm / 2;
                  const minorStepMm =
                    snapToGridEnabled && snapGridStepMm * effectivePxPerMm >= 4.5
                      ? snapGridStepMm
                      : majorStepMm / 10;

                  const minorPx = minorStepMm * effectivePxPerMm;
                  const mediumPx = mediumStepMm * effectivePxPerMm;
                  const majorPx = majorStepMm * effectivePxPerMm;
                  const showMinor = minorPx >= 4.5;
                  const showMedium = mediumPx >= 14;

                  const sheetScreenW = sheetWidthPx * zoom;
                  const sheetScreenH = sheetHeightPx * zoom;
                  const sheetScreenX = centerScreenX - sheetScreenW / 2;
                  const sheetScreenY = centerScreenY - sheetScreenH / 2;
                  const originScreenX = sheetScreenX;
                  const originScreenY = sheetScreenY + sheetScreenH;

                  return (
                    <svg
                      className="absolute inset-0 w-full h-full pointer-events-none z-0"
                      aria-hidden="true"
                    >
                      <defs>
                        {gridStyle === 'lines' && (
                          <>
                            {showMinor && (
                              <pattern
                                id="cad-grid-minor-lines"
                                x={originScreenX}
                                y={originScreenY}
                                width={minorPx}
                                height={minorPx}
                                patternUnits="userSpaceOnUse"
                              >
                                <path
                                  d={`M ${minorPx} 0 L 0 0 0 ${minorPx}`}
                                  fill="none"
                                  stroke="rgba(148, 163, 184, 0.075)"
                                  strokeWidth="1"
                                />
                              </pattern>
                            )}
                            {showMedium && (
                              <pattern
                                id="cad-grid-medium-lines"
                                x={originScreenX}
                                y={originScreenY}
                                width={mediumPx}
                                height={mediumPx}
                                patternUnits="userSpaceOnUse"
                              >
                                <path
                                  d={`M ${mediumPx} 0 L 0 0 0 ${mediumPx}`}
                                  fill="none"
                                  stroke="rgba(148, 163, 184, 0.135)"
                                  strokeWidth="1"
                                />
                              </pattern>
                            )}
                            <pattern
                              id="cad-grid-major-lines"
                              x={originScreenX}
                              y={originScreenY}
                              width={majorPx}
                              height={majorPx}
                              patternUnits="userSpaceOnUse"
                            >
                              <path
                                d={`M ${majorPx} 0 L 0 0 0 ${majorPx}`}
                                fill="none"
                                stroke="rgba(224, 145, 98, 0.24)"
                                strokeWidth="1.15"
                              />
                            </pattern>
                          </>
                        )}

                        {gridStyle === 'dots' && (
                          <>
                            {showMinor && (
                              <pattern
                                id="cad-grid-minor-dots"
                                x={originScreenX}
                                y={originScreenY}
                                width={minorPx}
                                height={minorPx}
                                patternUnits="userSpaceOnUse"
                              >
                                <circle
                                  cx="0"
                                  cy="0"
                                  r="0.95"
                                  fill="rgba(148, 163, 184, 0.24)"
                                />
                              </pattern>
                            )}
                            <pattern
                              id="cad-grid-major-dots"
                              x={originScreenX}
                              y={originScreenY}
                              width={majorPx}
                              height={majorPx}
                              patternUnits="userSpaceOnUse"
                            >
                              <circle
                                cx="0"
                                cy="0"
                                r="1.75"
                                fill="rgba(224, 145, 98, 0.6)"
                              />
                            </pattern>
                          </>
                        )}

                        {gridStyle === 'crosshairs' && (
                          <>
                            {showMinor && (
                              <pattern
                                id="cad-grid-minor-cross"
                                x={originScreenX}
                                y={originScreenY}
                                width={minorPx}
                                height={minorPx}
                                patternUnits="userSpaceOnUse"
                              >
                                <path
                                  d={`M ${minorPx} 0 L 0 0 0 ${minorPx}`}
                                  fill="none"
                                  stroke="rgba(148, 163, 184, 0.065)"
                                  strokeWidth="1"
                                />
                              </pattern>
                            )}
                            <pattern
                              id="cad-grid-major-cross"
                              x={originScreenX}
                              y={originScreenY}
                              width={majorPx}
                              height={majorPx}
                              patternUnits="userSpaceOnUse"
                            >
                              <path
                                d={`M ${majorPx} 0 L 0 0 0 ${majorPx}`}
                                fill="none"
                                stroke="rgba(224, 145, 98, 0.16)"
                                strokeWidth="1"
                              />
                              <path
                                d="M -4 0 L 4 0 M 0 -4 L 0 4"
                                stroke="rgba(224, 145, 98, 0.58)"
                                strokeWidth="1.25"
                              />
                            </pattern>
                          </>
                        )}
                      </defs>

                      {/* Distinct Elevated Workboard Fill Inside the 1200x800mm Material Sheet */}
                      {showSheetOverlay && (
                        <rect
                          x={sheetScreenX}
                          y={sheetScreenY}
                          width={sheetScreenW}
                          height={sheetScreenH}
                          fill="#141923"
                        />
                      )}

                      {/* Render Active Calibrated Pattern Layers */}
                      {gridStyle === 'lines' && (
                        <>
                          {showMinor && (
                            <rect width="100%" height="100%" fill="url(#cad-grid-minor-lines)" />
                          )}
                          {showMedium && (
                            <rect width="100%" height="100%" fill="url(#cad-grid-medium-lines)" />
                          )}
                          <rect width="100%" height="100%" fill="url(#cad-grid-major-lines)" />
                        </>
                      )}

                      {gridStyle === 'dots' && (
                        <>
                          {showMinor && (
                            <rect width="100%" height="100%" fill="url(#cad-grid-minor-dots)" />
                          )}
                          <rect width="100%" height="100%" fill="url(#cad-grid-major-dots)" />
                        </>
                      )}

                      {gridStyle === 'crosshairs' && (
                        <>
                          {showMinor && (
                            <rect width="100%" height="100%" fill="url(#cad-grid-minor-cross)" />
                          )}
                          <rect width="100%" height="100%" fill="url(#cad-grid-major-cross)" />
                        </>
                      )}

                      {/* Calibrated Origin Axes (X=0, Y=0 at Bottom-Left Corner of Sheet) */}
                      {showAxes && (
                        <g>
                          <line
                            x1={originScreenX}
                            y1={0}
                            x2={originScreenX}
                            y2={viewportSize.height}
                            stroke="rgba(224, 145, 98, 0.55)"
                            strokeWidth="1.35"
                            strokeDasharray="6 4"
                          />
                          <line
                            x1={0}
                            y1={originScreenY}
                            x2={viewportSize.width}
                            y2={originScreenY}
                            stroke="rgba(224, 145, 98, 0.55)"
                            strokeWidth="1.35"
                            strokeDasharray="6 4"
                          />
                          <circle
                            cx={originScreenX}
                            cy={originScreenY}
                            r="4.5"
                            fill="#0F1012"
                            stroke="#C87D55"
                            strokeWidth="1.8"
                          />
                          <circle
                            cx={originScreenX}
                            cy={originScreenY}
                            r="1.6"
                            fill="#C87D55"
                          />
                          <text
                            x={originScreenX + 8}
                            y={originScreenY + 14}
                            fill="#E59462"
                            fontSize="10"
                            fontFamily="monospace"
                            fontWeight="bold"
                          >
                            (0,0)
                          </text>
                        </g>
                      )}
                    </svg>
                  );
                })()}

              {/* Marquee Window / Box Zoom Visual Overlay */}
              {boxZoomActive && !boxZoomRect && (
                <div className="absolute top-9 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-md bg-[#111824]/95 border border-[#D98A54] text-[#F1F5F9] text-[11px] font-bold pointer-events-none flex items-center gap-1.5">
                  <i className="fa-solid fa-magnifying-glass-chart text-[#D98A54]"></i>
                  <span>اسحب مستطيلاً حول المنطقة المراد تكبيرها (Esc للإلغاء)</span>
                </div>
              )}
              {boxZoomRect && (
                <div
                  style={{
                    left: `${Math.min(boxZoomRect.startX, boxZoomRect.currX)}px`,
                    top: `${Math.min(boxZoomRect.startY, boxZoomRect.currY)}px`,
                    width: `${Math.abs(boxZoomRect.currX - boxZoomRect.startX)}px`,
                    height: `${Math.abs(boxZoomRect.currY - boxZoomRect.startY)}px`,
                  }}
                  className="absolute z-40 border-2 border-dashed border-[#D98A54] bg-[#D98A54]/15 pointer-events-none rounded-sm"
                />
              )}
              {/* Visual Ruler System (Top Horizontal & Left Vertical Millimeter Rulers with Click-to-Add Guides) */}
              {showRulers && (() => {
                const rulerThickness = 26;
                const centerScreenX = viewportSize.width / 2 + pan.x;
                const centerScreenY = viewportSize.height / 2 + pan.y;
                const effectivePxPerMm = pxPerMm * zoom;
                const majorStepMm =
                  effectivePxPerMm >= 3.2
                    ? 20
                    : effectivePxPerMm >= 1.5
                    ? 50
                    : effectivePxPerMm >= 0.7
                    ? 100
                    : 200;
                const mediumStepMm = majorStepMm / 2;
                const minorStepMm = majorStepMm / 10;

                const originScreenX = centerScreenX - (sheetWidthPx * zoom) / 2;
                const originScreenY = centerScreenY + (sheetHeightPx * zoom) / 2;
                const minMmX = Math.floor(((rulerThickness - originScreenX) / effectivePxPerMm) / minorStepMm) * minorStepMm;
                const maxMmX = Math.ceil(((viewportSize.width - originScreenX) / effectivePxPerMm) / minorStepMm) * minorStepMm;
                const minMmY = Math.floor(((originScreenY - viewportSize.height) / effectivePxPerMm) / minorStepMm) * minorStepMm;
                const maxMmY = Math.ceil(((originScreenY - rulerThickness) / effectivePxPerMm) / minorStepMm) * minorStepMm;

                const hTicks: { mm: number; screenX: number; isMajor: boolean; isMedium: boolean }[] = [];
                for (let mm = minMmX; mm <= maxMmX; mm += minorStepMm) {
                  const roundedMm = Math.round(mm * 10) / 10;
                  const screenX = originScreenX + roundedMm * effectivePxPerMm;
                  if (screenX < rulerThickness || screenX > viewportSize.width) continue;
                  const isMajor = Math.abs(roundedMm % majorStepMm) < 0.01;
                  const isMedium = !isMajor && Math.abs(roundedMm % mediumStepMm) < 0.01;
                  hTicks.push({ mm: roundedMm, screenX, isMajor, isMedium });
                }

                const vTicks: { mm: number; screenY: number; isMajor: boolean; isMedium: boolean }[] = [];
                for (let mm = minMmY; mm <= maxMmY; mm += minorStepMm) {
                  const roundedMm = Math.round(mm * 10) / 10;
                  const screenY = originScreenY - roundedMm * effectivePxPerMm;
                  if (screenY < rulerThickness || screenY > viewportSize.height) continue;
                  const isMajor = Math.abs(roundedMm % majorStepMm) < 0.01;
                  const isMedium = !isMajor && Math.abs(roundedMm % mediumStepMm) < 0.01;
                  vTicks.push({ mm: roundedMm, screenY, isMajor, isMedium });
                }

                return (
                  <>
                    {/* Top-Left Origin Corner Box (mm — Origin (0,0) = Bottom-Left Sheet Corner) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (e.shiftKey) {
                          handleClearUserGuides();
                        } else {
                          handleAddCenteredGuides();
                        }
                      }}
                      title="نقطة الأصل (0,0) في الزاوية السفلى اليسار للوح | انقر لإضافة محاور المركز | Shift+Click لمسح الإرشادات"
                      style={{ width: `${rulerThickness}px`, height: `${rulerThickness}px` }}
                      className="absolute top-0 left-0 z-40 bg-[#0E1218] border-b border-r border-[#333D4F] flex items-center justify-center text-[9px] font-mono font-extrabold text-[#E59462] hover:bg-[#19202B] hover:text-[#F8FAFC] cursor-pointer"
                    >
                      mm
                    </button>

                    {/* Top Horizontal Ruler (Click anywhere to add Vertical X Guide Line) */}
                    <div
                      onMouseDown={
                        (e) => {
                          if (e.button === 0) handleAddGuideFromRuler('x', e);
                        }
                      }
                      title="انقر في أي موضع على المسطرة العلوية لإضافة خط إرشاد عمودي (X Guide) — اضغط Shift للتقريب كل 5 مم"
                      style={{
                        left: `${rulerThickness}px`,
                        height: `${rulerThickness}px`,
                        width: `calc(100% - ${rulerThickness}px)`,
                      }}
                      className="absolute top-0 z-30 bg-[#0E1218]/96 border-b border-[#333D4F] cursor-col-resize overflow-hidden"
                    >
                      <svg className="w-full h-full block pointer-events-none">
                        {/* Sheet Width Span Highlight on Top Ruler */}
                        {showSheetOverlay && (
                          <rect
                            x={centerScreenX - (sheetWidthPx * zoom) / 2 - rulerThickness}
                            y={0}
                            width={sheetWidthPx * zoom}
                            height={rulerThickness}
                            fill="rgba(224, 145, 98, 0.12)"
                          />
                        )}
                        {hTicks.map((t, idx) => {
                          const x = t.screenX - rulerThickness;
                          const tickH = t.isMajor ? 11 : t.isMedium ? 7 : 4;
                          return (
                            <g key={idx}>
                              <line
                                x1={x}
                                y1={rulerThickness - tickH}
                                x2={x}
                                y2={rulerThickness}
                                stroke={
                                  t.mm === 0
                                    ? '#E59462'
                                    : t.isMajor
                                    ? '#CBD5E1'
                                    : t.isMedium
                                    ? '#7B879B'
                                    : '#3D4859'
                                }
                                strokeWidth={t.mm === 0 ? 1.6 : 1}
                              />
                              {t.isMajor && (
                                <text
                                  x={x + 3}
                                  y={10}
                                  fill={t.mm === 0 ? '#F3A87A' : '#F1F5F9'}
                                  fontSize="9"
                                  fontFamily="monospace"
                                  fontWeight={t.mm === 0 ? 'bold' : '600'}
                                >
                                  {t.mm}
                                </text>
                              )}
                            </g>
                          );
                        })}
                        {/* Active Vertical Guide Markers on Top Ruler */}
                        {showAxes &&
                          userGuides
                            .filter((g) => g.axis === 'x')
                            .map((g) => {
                              const gx = centerScreenX + g.pos * zoom - rulerThickness;
                              return (
                                <polygon
                                  key={g.id}
                                  points={`${gx - 4},${rulerThickness - 7} ${gx + 4},${rulerThickness - 7} ${gx},${rulerThickness}`}
                                  fill="#E59462"
                                />
                              );
                            })}
                        {/* Live Cursor X Hairline on Top Ruler (Direct DOM Ref — zero React re-renders) */}
                        <line
                          ref={cursorTickXRef}
                          x1={0}
                          y1={0}
                          x2={0}
                          y2={rulerThickness}
                          stroke="#F3A87A"
                          strokeWidth="1.6"
                          style={{ opacity: 0 }}
                        />
                      </svg>
                    </div>

                    {/* Left Vertical Ruler (Click anywhere to add Horizontal Y Guide Line) */}
                    <div
                      onMouseDown={
                        (e) => {
                          if (e.button === 0) handleAddGuideFromRuler('y', e);
                        }
                      }
                      title="انقر في أي موضع على المسطرة الجانبية لإضافة خط إرشاد أفقي (Y Guide) — اضغط Shift للتقريب كل 5 مم"
                      style={{
                        top: `${rulerThickness}px`,
                        width: `${rulerThickness}px`,
                        height: `calc(100% - ${rulerThickness}px)`,
                      }}
                      className="absolute left-0 z-30 bg-[#0E1218]/96 border-r border-[#333D4F] cursor-row-resize overflow-hidden"
                    >
                      <svg className="w-full h-full block pointer-events-none">
                        {/* Sheet Height Span Highlight on Left Ruler */}
                        {showSheetOverlay && (
                          <rect
                            x={0}
                            y={centerScreenY - (sheetHeightPx * zoom) / 2 - rulerThickness}
                            width={rulerThickness}
                            height={sheetHeightPx * zoom}
                            fill="rgba(224, 145, 98, 0.12)"
                          />
                        )}
                        {vTicks.map((t, idx) => {
                          const y = t.screenY - rulerThickness;
                          const tickW = t.isMajor ? 11 : t.isMedium ? 7 : 4;
                          return (
                            <g key={idx}>
                              <line
                                x1={rulerThickness - tickW}
                                y1={y}
                                x2={rulerThickness}
                                y2={y}
                                stroke={
                                  t.mm === 0
                                    ? '#E59462'
                                    : t.isMajor
                                    ? '#CBD5E1'
                                    : t.isMedium
                                    ? '#7B879B'
                                    : '#3D4859'
                                }
                                strokeWidth={t.mm === 0 ? 1.6 : 1}
                              />
                              {t.isMajor && (
                                <text
                                  x={9}
                                  y={y - 3}
                                  fill={t.mm === 0 ? '#F3A87A' : '#F1F5F9'}
                                  fontSize="9"
                                  fontFamily="monospace"
                                  fontWeight={t.mm === 0 ? 'bold' : '600'}
                                  transform={`rotate(-90, 9, ${y - 3})`}
                                >
                                  {t.mm}
                                </text>
                              )}
                            </g>
                          );
                        })}
                        {/* Active Horizontal Guide Markers on Left Ruler */}
                        {showAxes &&
                          userGuides
                            .filter((g) => g.axis === 'y')
                            .map((g) => {
                              const gy = centerScreenY + g.pos * zoom - rulerThickness;
                              return (
                                <polygon
                                  key={g.id}
                                  points={`${rulerThickness - 7},${gy - 4} ${rulerThickness - 7},${gy + 4} ${rulerThickness},${gy}`}
                                  fill="#E59462"
                                />
                              );
                            })}
                        {/* Live Cursor Y Hairline on Left Ruler */}
                        <line
                          ref={cursorTickYRef}
                          x1={0}
                          y1={0}
                          x2={rulerThickness}
                          y2={0}
                          stroke="#F3A87A"
                          strokeWidth="1.6"
                          style={{ opacity: 0 }}
                        />
                      </svg>
                    </div>

                    {/* Live Cursor Coordinates Capsule (Top-Right of Canvas — Direct DOM Ref) */}
                    <div
                      ref={cursorChipRef}
                      dir="ltr"
                      style={{ opacity: 0, transition: 'opacity 120ms ease-out' }}
                      className="cad-elevated-overlay absolute top-8 right-3 z-30 pointer-events-none bg-[#05070B] border-[1.5px] border-[#94A3B8] px-2.5 py-1 rounded-md text-[10.5px] font-mono tabular-nums text-[#FFFFFF] flex items-center gap-2"
                    >
                      <span ref={cursorChipXRef} className="text-[#F8B488] font-extrabold">
                        X: +0.0 mm
                      </span>
                      <span className="text-[#64748B]">|</span>
                      <span ref={cursorChipYRef} className="text-[#FFFFFF] font-extrabold">
                        Y: +0.0 mm
                      </span>
                      {smartSnapEnabled && isAltSnapOverridden && (
                        <span className="px-1.5 py-0.5 rounded bg-[#F5A46E] text-[#05070B] text-[9px] font-extrabold">
                          ALT: FREE
                        </span>
                      )}
                    </div>
                  </>
                );
              })()}

              {/* Magnetic Smart Snap Visual Lock Feedback Indicator */}
              {(isAltSnapOverridden || (isDraggingCanvasItem && smartSnapEnabled && activeSnapGuides.length > 0)) && (
                <div
                  style={{
                    top: showRulers ? '32px' : '10px',
                    left: showRulers ? '36px' : '12px',
                  }}
                  className="absolute z-30 pointer-events-none flex items-center gap-2"
                >
                  {isAltSnapOverridden ? (
                    <div className="cad-elevated-overlay cad-snap-badge-in px-2.5 py-1 rounded-md bg-[#05070B] border-[1.5px] border-[#F5A46E] text-[#FDE4D0] text-[10.5px] font-extrabold flex items-center gap-1.5">
                      <i className="fa-solid fa-unlock text-[9.5px] text-[#F5A46E]"></i>
                      <span>تحريك حر (Alt)</span>
                    </div>
                  ) : (
                    <div className="cad-elevated-overlay cad-snap-badge-in px-2.5 py-1 rounded-md bg-[#05070B] border-[1.5px] border-[#F5A46E] text-[#FFFFFF] text-[10.5px] font-mono font-extrabold flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#F5A46E] animate-ping" />
                      <i className="fa-solid fa-magnet text-[#F5A46E] text-[10px]"></i>
                      <span className="text-[#F8B488]">قفل مغناطيسي:</span>
                      <span>
                        {activeSnapGuides.map((g) => g.label).join(' · ')}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div
                style={
                  {
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                    transformOrigin: 'center center',
                    '--cad-inv-zoom': String(1 / Math.max(0.05, zoom)),
                  } as React.CSSProperties
                }
                className={`relative flex items-center justify-center ${
                  isPanning || isDraggingCanvasItem || isRotatingCanvasItem || isResizingCanvasItem
                    ? 'cad-stage-interacting'
                    : 'transition-transform duration-75'
                }`}
              >
                {/* Material Sheet Boundary Frames (Sheet 1..N, 1200x800mm + 100mm horizontal gap, excluded from DXF/LightBurn export) */}
                {showSheetOverlay && (() => {
                  const invStagePx = 1 / Math.max(0.05, zoom);
                  const marginPx = nestingConfig.sheetMargin * pxPerMm;
                  const visibleSheetCount = Math.max(
                    1,
                    nestingMetrics?.sheetsUsedCount ?? 1,
                    multiSheetPlan?.totalSheets ?? 1
                  );
                  return Array.from({ length: visibleSheetCount }, (_, sheetIdx) => {
                    const offsetPx =
                      getSheetCenterXMm(sheetIdx, nestingConfig.sheetWidth, MULTI_SHEET_GAP_MM) *
                      pxPerMm;
                    const isPrimarySheet = sheetIdx === 0;
                    return (
                      <div
                        key={`sheet-frame-${sheetIdx}`}
                        data-sheet-index={sheetIdx}
                        data-exclude-from-export="true"
                        style={{
                          width: `${sheetWidthPx}px`,
                          height: `${sheetHeightPx}px`,
                          transform: offsetPx !== 0 ? `translateX(${offsetPx}px)` : undefined,
                        }}
                        className="cad-sheet-surface absolute pointer-events-none flex flex-col justify-between p-2"
                      >
                        <svg
                          className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
                          aria-hidden="true"
                          data-exclude-from-export="true"
                        >
                          <rect
                            x={0}
                            y={0}
                            width="100%"
                            height="100%"
                            fill="none"
                            stroke={isPrimarySheet ? 'rgba(224, 145, 98, 0.85)' : '#C87D55'}
                            strokeWidth={isPrimarySheet ? invStagePx : 1.5 * invStagePx}
                            strokeDasharray={
                              isPrimarySheet ? undefined : `${8 * invStagePx} ${5 * invStagePx}`
                            }
                          />
                          {nestingConfig.sheetMargin > 0 && (
                            <rect
                              x={marginPx}
                              y={marginPx}
                              width={Math.max(0, sheetWidthPx - marginPx * 2)}
                              height={Math.max(0, sheetHeightPx - marginPx * 2)}
                              fill="none"
                              stroke="rgba(200, 125, 85, 0.45)"
                              strokeWidth={invStagePx}
                              strokeDasharray={`${5 * invStagePx} ${3.5 * invStagePx}`}
                            />
                          )}
                        </svg>
                        <div
                          style={{
                            transform: `scale(${invStagePx})`,
                            transformOrigin: 'bottom right',
                            bottom: `calc(100% + ${Math.round(8 * invStagePx)}px)`,
                            right: 0,
                          }}
                          className="cad-elevated-overlay absolute flex items-center justify-between text-[10px] font-mono text-[#F1F5F9] bg-[#0F141D]/96 px-2.5 py-0.5 rounded border border-[#3B465A] w-fit gap-2 z-10 whitespace-nowrap"
                        >
                          <span className="text-[#F3A87A] font-bold">
                            {visibleSheetCount > 1 ? `لوح ${sheetIdx + 1} · ` : 'لوح الخامة: '}
                            {nestingConfig.sheetWidth}×{nestingConfig.sheetHeight} مم
                          </span>
                          <span className="text-[#A3AEBF]">
                            هامش: {nestingConfig.sheetMargin} مم
                          </span>
                          {isPrimarySheet && !nestingMetrics && memoizedGhostNestingPreview && (
                            <span className="text-[#8B9BB2] font-bold flex items-center gap-1">
                              <i className="fa-solid fa-ghost text-[#D98A54] text-[9px]"></i>
                              <span>
                                معاينة: {memoizedGhostNestingPreview.metrics.compactEfficiencyPercent}%
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}

                {canvasItems.length === 0 && (
                  <div
                    dir="rtl"
                    className="absolute z-20 pointer-events-auto max-w-sm w-[90%] bg-[#0E131B]/95 border border-[#212C3D] rounded-xl p-5 text-center space-y-3"
                  >
                    <div className="space-y-1">
                      <h2 className="text-sm font-bold text-[#F1F5F9] font-display">
                        مساحة العمل جاهزة للتصميم
                      </h2>
                      <p className="text-xs text-[#9BA8BC] leading-relaxed">
                        ابدأ بإضافة قطعة من الأداة النشطة أو استورد ملفات DXF وSVG مباشرة إلى اللوح.
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleExecuteGenerate()}
                        className="btn-primary px-4 py-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        توليد قطعة جديدة
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenImportStudio(null)}
                        className="btn-secondary px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap"
                      >
                        استيراد ملف
                      </button>
                    </div>
                  </div>
                )}

                {/* User-Created Dynamic Ruler Guide Lines & Axes (Draggable & Deletable) */}
                {showAxes &&
                  userGuides.map((guide) => {
                  if (guide.axis === 'x') {
                    const fromLeftEdgeMm = Number((guide.mm + nestingConfig.sheetWidth / 2).toFixed(1));
                    return (
                      <div
                        key={guide.id}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          draggingGuideRef.current = { id: guide.id, axis: 'x' };
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          handleRemoveUserGuide(guide.id);
                        }}
                        title="اسحب لتحريك خط الإرشاد العمودي | نقر مزدوج أو × للحذف"
                        style={{
                          height: `${Math.max(sheetHeightPx + 360, 1400)}px`,
                          transform: `translateX(${guide.pos}px)`,
                        }}
                        className="absolute z-30 cursor-col-resize group flex flex-col items-center justify-start pt-4 px-1.5"
                      >
                        <div className="h-full border-l border-cyan-400/90 group-hover:border-l-2 group-hover:border-amber-300 shadow-[0_0_6px_rgba(34,211,238,0.75)] pointer-events-none" />
                        <div
                          dir="ltr"
                          className="absolute top-3 px-1.5 py-0.5 rounded bg-[#0f172a]/95 border border-cyan-400/80 text-cyan-200 text-[10px] font-mono font-bold flex items-center gap-1.5 shadow-md whitespace-nowrap"
                        >
                          <span>
                            X: {fromLeftEdgeMm}mm
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveUserGuide(guide.id);
                            }}
                            title="حذف خط الإرشاد"
                            className="text-rose-400 hover:text-rose-200 font-extrabold cursor-pointer leading-none"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    );
                  }

                  const fromBottomEdgeMm = Number((nestingConfig.sheetHeight / 2 - guide.mm).toFixed(1));
                  return (
                    <div
                      key={guide.id}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        draggingGuideRef.current = { id: guide.id, axis: 'y' };
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleRemoveUserGuide(guide.id);
                      }}
                      title="اسحب لتحريك خط الإرشاد الأفقي | نقر مزدوج أو × للحذف"
                      style={{
                        width: `${Math.max(sheetWidthPx + 360, 1800)}px`,
                        transform: `translateY(${guide.pos}px)`,
                      }}
                      className="absolute z-30 cursor-row-resize group flex items-center justify-start pl-4 py-1.5"
                    >
                      <div className="w-full border-t border-cyan-400/90 group-hover:border-t-2 group-hover:border-amber-300 shadow-[0_0_6px_rgba(34,211,238,0.75)] pointer-events-none" />
                      <div
                        dir="ltr"
                        className="absolute left-3 -translate-y-3.5 px-1.5 py-0.5 rounded bg-[#0f172a]/95 border border-cyan-400/80 text-cyan-200 text-[10px] font-mono font-bold flex items-center gap-1.5 shadow-md whitespace-nowrap"
                      >
                        <span>
                          Y: {fromBottomEdgeMm}mm
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveUserGuide(guide.id);
                          }}
                          title="حذف خط الإرشاد"
                          className="text-rose-400 hover:text-rose-200 font-extrabold cursor-pointer leading-none"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* Dynamic Magnetic Smart Snap Guide Lines (Grid, Sheet Edges, Center Lines, Item Centers & Edges, User Guides) */}
                {activeSnapGuides.map((guide) => {
                  const isOriginKind = guide.kind === 'sheet-origin';
                  const isCenterKind = guide.kind === 'item-center' || guide.kind === 'sheet-center';
                  const isUserGuideKind = guide.kind === 'user-guide';
                  const isGridKind = guide.kind === 'grid';
                  const lineColorClass = isOriginKind
                    ? 'border-[#E59462]'
                    : isCenterKind
                    ? 'border-[#D98A54]'
                    : guide.kind === 'sheet-edge'
                    ? 'border-amber-400'
                    : isUserGuideKind
                    ? 'border-fuchsia-400'
                    : isGridKind
                    ? 'border-[#8B9BB2]'
                    : 'border-cyan-400';
                  const badgeColorClass = isOriginKind
                    ? 'bg-[#F5A46E] text-[#05070B] border-[#FFFFFF]'
                    : isCenterKind
                    ? 'bg-[#E59462] text-[#05070B] border-[#FFFFFF]'
                    : guide.kind === 'sheet-edge'
                    ? 'bg-amber-400 text-[#05070B] border-[#FFFFFF]'
                    : isUserGuideKind
                    ? 'bg-fuchsia-300 text-[#05070B] border-[#FFFFFF]'
                    : isGridKind
                    ? 'bg-[#05070B] text-[#F8B488] border-[#F5A46E]'
                    : 'bg-sky-300 text-[#05070B] border-[#FFFFFF]';

                  const invGuidePx = 1 / Math.max(0.05, zoom);
                  if (guide.axis === 'x') {
                    return (
                      <div
                        key={guide.id}
                        style={{
                          height: `${sheetHeightPx + 120}px`,
                          transform: `translateX(${guide.pos}px)`,
                          borderLeftWidth: `${invGuidePx}px`,
                        }}
                        className={`absolute pointer-events-none border-dashed ${lineColorClass} z-40 flex flex-col items-center justify-start pt-2`}
                      >
                        <span
                          className={`cad-elevated-overlay cad-snap-badge-in px-2 py-0.5 rounded-md text-[10.5px] font-extrabold font-mono border-[1.5px] whitespace-nowrap flex items-center gap-1 ${badgeColorClass}`}
                        >
                          <i className="fa-solid fa-lock text-[8px]"></i>
                          <span>{guide.label}</span>
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={guide.id}
                      style={{
                        width: `${sheetWidthPx + 120}px`,
                        transform: `translateY(${guide.pos}px)`,
                        borderTopWidth: `${invGuidePx}px`,
                      }}
                      className={`absolute pointer-events-none border-dashed ${lineColorClass} z-40 flex items-center justify-start pl-2`}
                    >
                      <span
                        className={`cad-elevated-overlay cad-snap-badge-in px-2 py-0.5 rounded-md text-[10.5px] font-extrabold font-mono border-[1.5px] whitespace-nowrap -translate-y-3 flex items-center gap-1 ${badgeColorClass}`}
                      >
                        <i className="fa-solid fa-lock text-[8px]"></i>
                        <span>{guide.label}</span>
                      </span>
                    </div>
                  );
                })}

                {/* Intersection Lock Reticle when both X and Y Magnetic Snap Guides Lock Simultaneously */}
                {activeSnapGuides.some((g) => g.axis === 'x') &&
                  activeSnapGuides.some((g) => g.axis === 'y') && (() => {
                    const gx = activeSnapGuides.find((g) => g.axis === 'x')!;
                    const gy = activeSnapGuides.find((g) => g.axis === 'y')!;
                    return (
                      <div
                        style={{
                          transform: `translate(${gx.pos}px, ${gy.pos}px)`,
                        }}
                        className="absolute z-50 pointer-events-none flex items-center justify-center"
                      >
                        <div className="w-5 h-5 rounded-full border-2 border-[#D98A54] bg-[#D98A54]/25 flex items-center justify-center">
                          <div className="w-1.5 h-1.5 rounded-full bg-[#F1F5F9]" />
                        </div>
                      </div>
                    );
                  })()}

                {/* Animated CNC Laser Head Simulation, Plasma Beam Flicker & G00 Travel Path Overlay */}
                {toolpathModeEnabled && (
                <Suspense fallback={null}>
                <ToolpathLaserSimulationCanvasOverlay
                  enabled={toolpathModeEnabled}
                  isSimPlaying={isToolpathSimPlaying}
                  simProgress={toolpathSimProgress}
                  simTick={toolpathSimTick}
                  showTravelPath={showToolpathTravelG00}
                  layerFilter={toolpathLayerFilter}
                  itemsSummary={toolpathItemsSummary}
                  sheetWidthPx={sheetWidthPx}
                  sheetHeightPx={sheetHeightPx}
                  pxPerMm={pxPerMm}
                />
                </Suspense>
                )}

                {/* No-Fit Polygon (NFP) Visual Debugger & Overlap Path Highlighter for Selected Items */}
                {showNfpPaths && memoizedNfpDebugItems.length > 0 && (() => {
                  const activeNfpItems = memoizedNfpDebugItems;
                  const svgSpanW = Math.max(sheetWidthPx + 900, 2600);
                  const svgSpanH = Math.max(sheetHeightPx + 900, 2600);

                  return (
                    <svg
                      style={{
                        width: `${svgSpanW}px`,
                        height: `${svgSpanH}px`,
                      }}
                      viewBox={`${-svgSpanW / 2} ${-svgSpanH / 2} ${svgSpanW} ${svgSpanH}`}
                      className="absolute pointer-events-none z-30 overflow-visible"
                    >
                      {activeNfpItems.map((nfp) => {
                        const isHovered = hoveredNfpMeasurement?.nfpId === nfp.id;
                        const strokeColor = nfp.hasOverlap
                          ? '#f43f5e'
                          : isHovered
                          ? '#fbbf24'
                          : '#e879f9';
                        const fillColor = nfp.hasOverlap
                          ? 'rgba(244, 63, 94, 0.14)'
                          : isHovered
                          ? 'rgba(251, 191, 36, 0.14)'
                          : 'rgba(217, 70, 239, 0.08)';

                        const handleNfpHoverEvent = (e: React.MouseEvent<SVGElement>) => {
                          const svgEl = e.currentTarget.ownerSVGElement;
                          if (!svgEl) return;
                          const rect = svgEl.getBoundingClientRect();
                          if (rect.width <= 0 || rect.height <= 0) return;
                          const relX = (e.clientX - rect.left) / rect.width;
                          const relY = (e.clientY - rect.top) / rect.height;
                          const worldX = -svgSpanW / 2 + relX * svgSpanW;
                          const worldY = -svgSpanH / 2 + relY * svgSpanH;
                          setHoveredNfpMeasurement(
                            evaluateNfpPathHoverClearance(
                              nfp,
                              { x: worldX, y: worldY },
                              nestingConfig.sheetWidth,
                              nestingConfig.sheetHeight
                            )
                          );
                        };

                        return (
                          <g key={`nfp_debug_${nfp.id}`}>
                            {/* Outer Minkowski Inflated No-Fit Polygon (NFP) Forbidden Boundary Path */}
                            <path
                              d={nfp.nfpPathD}
                              fill={fillColor}
                              stroke={strokeColor}
                              strokeWidth={nfp.hasOverlap ? 2.4 : isHovered ? 2.3 : 1.7}
                              strokeDasharray="6,4"
                            />
                            {/* Transparent Wide Hover-Target Hit Stroke for NFP Path */}
                            <path
                              d={nfp.nfpPathD}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={14}
                              className="pointer-events-auto cursor-help"
                              onMouseEnter={handleNfpHoverEvent}
                              onMouseMove={handleNfpHoverEvent}
                              onMouseLeave={() => setHoveredNfpMeasurement(null)}
                            />
                            {/* Exact Extracted Part Geometric Contour Path */}
                            <path
                              d={nfp.innerPathD}
                              fill="none"
                              stroke="#22d3ee"
                              strokeWidth={1.2}
                              opacity={0.9}
                            />

                            {/* Offending NFP & Inner Part Path Sections Intersecting or Protruding Past Sheet Boundary (Distinct Red Highlight) */}
                            {nfp.sheetBoundaryOffendingNfpPathD && (
                              <>
                                <path
                                  d={nfp.sheetBoundaryOffendingNfpPathD}
                                  fill="none"
                                  stroke="rgba(239, 68, 68, 0.38)"
                                  strokeWidth={7.5}
                                  strokeLinecap="round"
                                />
                                <path
                                  d={nfp.sheetBoundaryOffendingNfpPathD}
                                  fill="none"
                                  stroke="#ff1e42"
                                  strokeWidth={3.2}
                                  strokeLinecap="round"
                                />
                              </>
                            )}
                            {nfp.sheetBoundaryOffendingInnerPathD && (
                              <>
                                <path
                                  d={nfp.sheetBoundaryOffendingInnerPathD}
                                  fill="none"
                                  stroke="rgba(220, 38, 38, 0.45)"
                                  strokeWidth={8.5}
                                  strokeLinecap="round"
                                />
                                <path
                                  d={nfp.sheetBoundaryOffendingInnerPathD}
                                  fill="none"
                                  stroke="#ef4444"
                                  strokeWidth={3.6}
                                  strokeLinecap="round"
                                />
                              </>
                            )}

                            {/* Sheet Boundary Intersection Point Markers (Distinct Red Target Rings) */}
                            {nfp.sheetBoundaryIntersectionPointsPx.map((pt, ptIdx) => (
                              <g key={`nfp_sheet_cross_${nfp.id}_${ptIdx}`}>
                                <circle
                                  cx={pt.x}
                                  cy={pt.y}
                                  r={6}
                                  fill="rgba(239, 68, 68, 0.28)"
                                  stroke="#ef4444"
                                  strokeWidth={1.6}
                                />
                                <circle
                                  cx={pt.x}
                                  cy={pt.y}
                                  r={2.6}
                                  fill="#ff1e42"
                                  stroke="#ffffff"
                                  strokeWidth={0.9}
                                />
                              </g>
                            ))}

                            {/* NFP Orbital Candidate Vertices */}
                            {nfp.nfpVerticesPx.map((v, vIdx) => {
                              const isOutVertex =
                                Math.abs(v.x) > sheetWidthPx * 0.5 ||
                                Math.abs(v.y) > sheetHeightPx * 0.5;
                              return (
                                <circle
                                  key={`nfp_v_${nfp.id}_${vIdx}`}
                                  cx={v.x}
                                  cy={v.y}
                                  r={isOutVertex ? 3.4 : nfp.hasOverlap ? 2.8 : 2.1}
                                  fill={isOutVertex ? '#ef4444' : nfp.hasOverlap ? '#fb7185' : '#f0abfc'}
                                  stroke={isOutVertex ? '#ffffff' : '#0f172a'}
                                  strokeWidth={isOutVertex ? 1.1 : 0.8}
                                />
                              );
                            })}
                            {/* NFP Diagnostic Tag at Part Center (also hoverable) */}
                            <g
                              transform={`translate(${nfp.centerX}, ${nfp.centerY})`}
                              className="pointer-events-auto cursor-help"
                              onMouseEnter={() =>
                                setHoveredNfpMeasurement(
                                  evaluateNfpPathHoverClearance(
                                    nfp,
                                    {
                                      x: nfp.nfpVerticesPx[0]?.x ?? nfp.centerX,
                                      y: nfp.nfpVerticesPx[0]?.y ?? nfp.centerY,
                                    },
                                    nestingConfig.sheetWidth,
                                    nestingConfig.sheetHeight
                                  )
                                )
                              }
                              onMouseLeave={() => setHoveredNfpMeasurement(null)}
                            >
                              <rect
                                x={-88}
                                y={-11}
                                width={176}
                                height={20}
                                rx={4}
                                fill={
                                  nfp.hasSheetBoundaryIntersection
                                    ? '#7f1d1d'
                                    : nfp.hasOverlap
                                    ? '#881337'
                                    : '#0f172a'
                                }
                                stroke={nfp.hasSheetBoundaryIntersection ? '#ef4444' : strokeColor}
                                strokeWidth={1.2}
                                opacity={0.95}
                              />
                              <text
                                x={0}
                                y={2.5}
                                textAnchor="middle"
                                fill={
                                  nfp.hasSheetBoundaryIntersection
                                    ? '#fca5a5'
                                    : nfp.hasOverlap
                                    ? '#fecdd3'
                                    : '#f5d0fe'
                                }
                                fontSize="9.5"
                                fontFamily="monospace"
                                fontWeight="bold"
                              >
                                {nfp.hasSheetBoundaryIntersection
                                  ? `SHEET BOUNDARY OUT (+${nfp.sheetBoundaryViolationMm}mm)`
                                  : nfp.hasOverlap
                                  ? `NFP OVERLAP (${nfp.minClearanceMm} / ${nfp.requiredPartSpacingMm}mm)`
                                  : `NFP SAFE (${nfp.minClearanceMm}mm vs ${nfp.requiredPartSpacingMm}mm)`}
                              </text>
                            </g>
                          </g>
                        );
                      })}

                      {/* Active Hovered NFP Gap Measurement Vector & Detailed SVG Tooltip */}
                      {hoveredNfpMeasurement && (() => {
                        const m = hoveredNfpMeasurement;
                        const p1 = m.closestInnerBoundaryPointPx;
                        const p2 = m.closestNfpOutlinePointPx;
                        const midX = (p1.x + p2.x) * 0.5;
                        const midY = (p1.y + p2.y) * 0.5;
                        const tooltipW = 246;
                        const tooltipH = 74;
                        const tx = midX - tooltipW / 2;
                        const ty = midY - tooltipH - 16;
                        const badgeStroke = m.hasOverlap ? '#f43f5e' : '#34d399';
                        const deltaSign = m.clearanceDeltaMm >= 0 ? `+${m.clearanceDeltaMm}` : `${m.clearanceDeltaMm}`;

                        return (
                          <g className="pointer-events-none">
                            {/* Dimension Caliper Line between Inner Part Boundary & NFP Outline */}
                            <line
                              x1={p1.x}
                              y1={p1.y}
                              x2={p2.x}
                              y2={p2.y}
                              stroke="#fbbf24"
                              strokeWidth={2}
                              strokeDasharray="3,2"
                            />
                            <circle cx={p1.x} cy={p1.y} r={3.2} fill="#22d3ee" stroke="#0f172a" strokeWidth={1} />
                            <circle cx={p2.x} cy={p2.y} r={3.2} fill="#fbbf24" stroke="#0f172a" strokeWidth={1} />

                            {/* SVG-Based Clearance & Gap Tooltip */}
                            <g transform={`translate(${tx}, ${ty})`}>
                              <rect
                                x={0}
                                y={0}
                                width={tooltipW}
                                height={tooltipH}
                                rx={6}
                                fill="#0b1120"
                                stroke={badgeStroke}
                                strokeWidth={1.4}
                                opacity={0.97}
                              />
                              <text
                                x={10}
                                y={16}
                                fill="#fbbf24"
                                fontSize="10"
                                fontFamily="monospace"
                                fontWeight="bold"
                              >
                                {`NFP CLEARANCE INSPECTOR: ${m.partName.slice(0, 18)}`}
                              </text>
                              <text
                                x={10}
                                y={32}
                                fill="#67e8f9"
                                fontSize="9.5"
                                fontFamily="monospace"
                              >
                                {`Part-to-NFP Gap: ${m.envelopeGapMm} mm (Req: ${m.requiredPartSpacingMm} mm)`}
                              </text>
                              <text
                                x={10}
                                y={48}
                                fill={m.hasOverlap ? '#fda4af' : '#6ee7b7'}
                                fontSize="9.5"
                                fontFamily="monospace"
                                fontWeight="bold"
                              >
                                {`Neighbor Clearance: ${m.neighborClearanceMm} mm (${deltaSign} mm)`}
                              </text>
                              <text
                                x={10}
                                y={64}
                                fill="#cbd5e1"
                                fontSize="9"
                                fontFamily="monospace"
                              >
                                {m.closestNeighborName
                                  ? `Closest Part: ${m.closestNeighborName.slice(0, 22)} [${m.hasOverlap ? 'OVERLAP' : 'SAFE'}]`
                                  : `Status: ${m.hasOverlap ? 'OVERLAP DETECTED' : 'SAFE CLEARANCE'}`}
                              </text>
                            </g>
                          </g>
                        );
                      })()}
                    </svg>
                  );
                })()}

                {/* Live Empty Pocket Guides & Magnetic Clearance Indicator (shown only while dragging) */}
                {isDraggingCanvasItem && (activePocketGuides.length > 0 || liveDragClearance) && (
                  <svg
                    style={{
                      width: `${Math.max(sheetWidthPx + 900, 2600)}px`,
                      height: `${Math.max(sheetHeightPx + 900, 2600)}px`,
                    }}
                    viewBox={`${-Math.max(sheetWidthPx + 900, 2600) / 2} ${-Math.max(sheetHeightPx + 900, 2600) / 2} ${Math.max(sheetWidthPx + 900, 2600)} ${Math.max(sheetHeightPx + 900, 2600)}`}
                    className="absolute pointer-events-none z-40 overflow-visible"
                  >
                    {activePocketGuides.map((pk) => {
                      const invZ = 1 / Math.max(0.15, zoom);
                      return (
                        <g key={pk.id}>
                          <rect
                            x={pk.x - pk.w * 0.5}
                            y={pk.y - pk.h * 0.5}
                            width={pk.w}
                            height={pk.h}
                            rx={6 * invZ}
                            fill={pk.active ? 'rgba(16, 185, 129, 0.16)' : 'rgba(56, 189, 248, 0.08)'}
                            stroke={pk.active ? '#34D399' : '#38BDF8'}
                            strokeWidth={(pk.active ? 2.2 : 1.2) * invZ}
                            strokeDasharray={`${5 * invZ} ${3 * invZ}`}
                          />
                        </g>
                      );
                    })}
                    {liveDragClearance && (() => {
                      const invZ = 1 / Math.max(0.15, zoom);
                      const col = liveDragClearance.isOverlap
                        ? '#FB7185'
                        : liveDragClearance.isSafe
                        ? '#34D399'
                        : '#FBBF24';
                      const txt = liveDragClearance.isOverlap
                        ? 'تداخل!'
                        : `${liveDragClearance.isSafe ? '✓' : '⚠'} ${liveDragClearance.distMm.toFixed(1)}mm`;
                      return (
                        <g transform={`translate(${liveDragClearance.x}, ${liveDragClearance.y}) scale(${invZ})`}>
                          <rect x={-36} y={-11} width={72} height={20} rx={5} fill="rgba(15,16,18,0.95)" stroke={col} strokeWidth={1.3} />
                          <text x={0} y={2.5} fill={col} fontSize="10.5" fontWeight="700" fontFamily="monospace" textAnchor="middle">
                            {txt}
                          </text>
                        </g>
                      );
                    })()}
                  </svg>
                )}

                {/* Laser Production Preflight Issue Markers */}
                <PreflightCanvasOverlay
                  report={memoizedPreflightReport}
                  visible={showPreflightMarkers && (preflightOpen || memoizedPreflightReport.errorsCount > 0)}
                  focusedIssueId={focusedPreflightIssueId}
                  zoom={zoom}
                  sheetWidthPx={sheetWidthPx}
                  sheetHeightPx={sheetHeightPx}
                />

                {/* Mathematical Geometry, Box Topology & Parametric Intersection World-Space SVG Overlay */}
                {showGeometryCognition && memoizedGeometryCognitionReport && (
                  <Suspense fallback={null}>
                  <GeometryCognitionCanvasOverlay
                    report={memoizedGeometryCognitionReport}
                    zoom={zoom}
                    sheetWidthPx={sheetWidthPx}
                    sheetHeightPx={sheetHeightPx}
                    selectedItemId={selectedItemId}
                    highlightedEventId={highlightedGeometryEventId}
                    showPrincipalAxes={showPrincipalAxes}
                    showBoxMatingGraph={showBoxMatingGraph}
                    showConvexHulls={showConvexHulls}
                  />
                  </Suspense>
                )}

                {visibleCanvasItems.map((item, itemIdx) => {
                  const isLocked = Boolean(item.locked);
                  const isPrimarySelected = !isLocked && item.id === selectedItemId;
                  const isMultiSelected = !isLocked && selectedItemIdSet.has(item.id);
                  const isSelected = isPrimarySelected || isMultiSelected;
                  const isGrouped = Boolean(item.groupId);
                  const itemScale = item.scale || 1;
                  const itemScaleX = item.scaleX ?? itemScale;
                  const itemScaleY = item.scaleY ?? itemScale;
                  const isRot90 = Math.abs(item.rotation % 180) === 90;
                  const effectiveWidthMm =
                    Math.round((isRot90 ? item.heightMm * itemScaleY : item.widthMm * itemScaleX) * 10) / 10;
                  const effectiveHeightMm =
                    Math.round((isRot90 ? item.widthMm * itemScaleX : item.heightMm * itemScaleY) * 10) / 10;
                  const inverseScaleX = (item.flipX ? -1 : 1) / itemScaleX;
                  const inverseScaleY = (item.flipY ? -1 : 1) / itemScaleY;
                  const renderScaleX = itemScaleX * (item.flipX ? -1 : 1);
                  const renderScaleY = itemScaleY * (item.flipY ? -1 : 1);

                  return (
                    <div
                      key={item.id}
                      ref={(node) => {
                        if (node) itemDomRefs.current.set(item.id, node);
                        else itemDomRefs.current.delete(item.id);
                      }}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || isLocked) return;
                        e.stopPropagation();
                        const itemGroupMembers = item.groupId
                          ? canvasItems
                              .filter((ci) => ci.groupId === item.groupId && !ci.locked)
                              .map((ci) => ci.id)
                          : [item.id];

                        let nextSelectedIds = selectedItemIds.filter(
                          (id) => !canvasItems.find((ci) => ci.id === id)?.locked
                        );
                        if (e.shiftKey || e.ctrlKey || e.metaKey) {
                          if (nextSelectedIds.includes(item.id)) {
                            const remaining = nextSelectedIds.filter((id) => !itemGroupMembers.includes(id));
                            nextSelectedIds = remaining.length > 0 ? remaining : itemGroupMembers;
                          } else {
                            nextSelectedIds = Array.from(new Set([...nextSelectedIds, ...itemGroupMembers]));
                          }
                          setSelectedItemIds(nextSelectedIds);
                          setSelectedItemId(item.id);
                        } else {
                          if (!nextSelectedIds.includes(item.id)) {
                            nextSelectedIds = itemGroupMembers;
                            setSelectedItemIds(itemGroupMembers);
                          } else {
                            nextSelectedIds = expandWithGroupMembers(canvasItems, nextSelectedIds).filter(
                              (id) => !canvasItems.find((ci) => ci.id === id)?.locked
                            );
                            setSelectedItemIds(nextSelectedIds);
                          }
                          setSelectedItemId(item.id);
                        }

                        const origPositions: Record<string, { x: number; y: number }> = {};
                        const movingIds = expandWithGroupMembers(
                          canvasItems,
                          nextSelectedIds.includes(item.id) ? nextSelectedIds : itemGroupMembers
                        ).filter((id) => !canvasItems.find((ci) => ci.id === id)?.locked);
                        const movingIdSet = new Set(movingIds);
                        const movingMeta: Array<{ id: string; rotation: number; sx: number; sy: number }> = [];
                        const stationaryBoxes: Array<{ name: string; x: number; y: number; left: number; right: number; top: number; bottom: number }> = [];
                        let origLeft = Infinity, origRight = -Infinity, origTop = Infinity, origBottom = -Infinity;
                        let clMinX = Infinity, clMaxX = -Infinity, clMinY = Infinity, clMaxY = -Infinity;

                        for (let ciIdx = 0; ciIdx < canvasItems.length; ciIdx++) {
                          const ci = canvasItems[ciIdx];
                          const b = getItemVisualBox(ci);
                          if (movingIdSet.has(ci.id) && !ci.locked) {
                            origPositions[ci.id] = { x: ci.x, y: ci.y };
                            const ciSc = ci.scale || 1;
                            movingMeta.push({
                              id: ci.id,
                              rotation: ci.rotation || 0,
                              sx: (ci.scaleX ?? ciSc) * (ci.flipX ? -1 : 1),
                              sy: (ci.scaleY ?? ciSc) * (ci.flipY ? -1 : 1),
                            });
                            if (b.left < origLeft) origLeft = b.left;
                            if (b.right > origRight) origRight = b.right;
                            if (b.top < origTop) origTop = b.top;
                            if (b.bottom > origBottom) origBottom = b.bottom;
                          } else {
                            stationaryBoxes.push({ name: ci.name, x: ci.x, y: ci.y, left: b.left, right: b.right, top: b.top, bottom: b.bottom });
                            if (b.left < clMinX) clMinX = b.left;
                            if (b.right > clMaxX) clMaxX = b.right;
                            if (b.top < clMinY) clMinY = b.top;
                            if (b.bottom > clMaxY) clMaxY = b.bottom;
                          }
                        }

                        lastSnapSigRef.current = '';
                        lastPocketSigRef.current = '';
                        lastClearanceSigRef.current = '';
                        draggingItemRef.current = {
                          id: item.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origPositions,
                          movingMeta,
                          finalPositions: {},
                          origBounds:
                            origLeft < Infinity
                              ? {
                                  left: origLeft,
                                  right: origRight,
                                  top: origTop,
                                  bottom: origBottom,
                                  centerX: (origLeft + origRight) * 0.5,
                                  centerY: (origTop + origBottom) * 0.5,
                                }
                              : null,
                          stationaryBoxes,
                          clusterBounds:
                            clMinX < Infinity ? { minX: clMinX, maxX: clMaxX, minY: clMinY, maxY: clMaxY } : null,
                          snapshot: cloneItems(canvasItems),
                        };
                        setIsDraggingCanvasItem(true);
                        if (e.altKey) {
                          setIsAltSnapOverridden(true);
                        }
                      }}
                      style={
                        {
                          transform: `translate3d(${item.x}px, ${item.y}px, 0) rotate(${item.rotation}deg) scale(${renderScaleX}, ${renderScaleY})`,
                          transformOrigin: 'center center',
                          willChange: isSelected ? 'transform' : undefined,
                          contain: isHeavyCanvas && !isSelected ? 'layout style' : undefined,
                          '--cad-inv-zoom': String(
                            1 / Math.max(0.05, zoom * Math.max(Math.abs(itemScaleX), Math.abs(itemScaleY)))
                          ),
                        } as React.CSSProperties
                      }
                      className={`cad-item-layer group/caditem absolute p-0 transition-colors ${
                        memoizedCanvasSvgCache.isBoxFaceById.get(item.id) ? 'cad-box-face-item ' : ''
                      }${
                        suspendHeavyHitTest && !isSelected ? 'pointer-events-none ' : ''
                      }${
                        isLocked
                          ? 'pointer-events-none bg-transparent opacity-85 z-0 select-none'
                          : isPrimarySelected
                          ? 'cad-active-face-overlay cursor-move bg-sky-400/[0.04] z-20'
                          : isMultiSelected && isGrouped
                          ? 'cad-active-face-overlay cursor-move bg-fuchsia-500/[0.04] z-[15]'
                          : isMultiSelected
                          ? 'cad-active-face-overlay cursor-move bg-amber-400/[0.04] z-[15]'
                          : 'cursor-move hover:bg-sky-400/[0.025] bg-transparent z-10'
                      }`}
                    >
                      {/* Crisp 1px Screen-Space Selection / Hover / Locked Hairline Frame */}
                      {(() => {
                        const invFramePx =
                          1 / Math.max(0.05, zoom * Math.max(Math.abs(itemScaleX), Math.abs(itemScaleY)));
                        const frameStroke = isLocked
                          ? 'rgba(251, 113, 133, 0.7)'
                          : isPrimarySelected
                          ? 'rgba(56, 189, 248, 0.92)'
                          : isMultiSelected && isGrouped
                          ? 'rgba(232, 121, 249, 0.9)'
                          : isMultiSelected
                          ? 'rgba(251, 191, 36, 0.9)'
                          : 'rgba(56, 189, 248, 0.65)';
                        const isDashed = !isPrimarySelected;
                        const dashPattern = isDashed
                          ? `${5 * invFramePx} ${3.5 * invFramePx}`
                          : undefined;
                        return (
                          <svg
                            className={`pointer-events-none absolute inset-0 w-full h-full overflow-visible ${
                              isLocked || isSelected
                                ? 'opacity-100'
                                : 'opacity-0 group-hover/caditem:opacity-100 transition-opacity duration-100'
                            }`}
                            aria-hidden="true"
                          >
                            <rect
                              x={0}
                              y={0}
                              width="100%"
                              height="100%"
                              fill="none"
                              stroke={frameStroke}
                              strokeWidth={invFramePx}
                              strokeDasharray={dashPattern}
                            />
                          </svg>
                        );
                      })()}

                      {/* Crisp 1px Screen-Space Center Pivot Crosshair */}
                      {isSelected && !isLocked && (() => {
                        const invTickPx =
                          1 / Math.max(0.05, zoom * Math.max(Math.abs(itemScaleX), Math.abs(itemScaleY)));
                        const arm = 6 * invTickPx;
                        return (
                          <div className="pointer-events-none absolute inset-0">
                            <span
                              style={{ width: `${arm * 2}px`, height: `${invTickPx}px` }}
                              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-sky-300/75"
                            />
                            <span
                              style={{ height: `${arm * 2}px`, width: `${invTickPx}px` }}
                              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-sky-300/75"
                            />
                          </div>
                        );
                      })()}

                      {isLocked && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUnlockItem(item.id);
                          }}
                          title="عنصر مقفل لحمايته من التعديل - انقر لفك القفل (Unlock)"
                          style={{
                            transform: `scale(${inverseScaleX}, ${inverseScaleY}) rotate(${-item.rotation}deg)`,
                            transformOrigin: 'top left',
                          }}
                          className="cad-elevated-overlay pointer-events-auto absolute -top-2.5 left-2 px-1.5 py-0.5 rounded bg-rose-500/95 hover:bg-emerald-500 text-slate-950 text-[9px] font-mono font-extrabold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-lock text-[8px]"></i>
                          <span>LOCKED</span>
                        </button>
                      )}
                      {isGrouped && isSelected && (
                        <span
                          style={{
                            transform: `scale(${inverseScaleX}, ${inverseScaleY})`,
                            transformOrigin: 'top right',
                          }}
                          className="cad-elevated-overlay absolute -top-2.5 right-2 px-1.5 py-0.2 rounded bg-fuchsia-500 text-slate-950 text-[9px] font-mono font-extrabold pointer-events-none"
                        >
                          مجموعة (GROUP)
                        </span>
                      )}
                      {isSelected && !isLocked && (() => {
                        const isThisItemRotating = isRotatingCanvasItem && selectedItemId === item.id;
                        const isToolpathBadgeShown = toolpathModeEnabled && showToolpathSequenceNumbers;
                        const handleZoomFactor = Math.max(0.75, Math.min(1.4, 1 / Math.max(0.05, zoom)));
                        const handleScaleX = inverseScaleX * handleZoomFactor;
                        const handleScaleY = inverseScaleY * handleZoomFactor;
                        const stemHeightPx = isToolpathBadgeShown ? 22 : 14;
                        return (
                        <div
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            const el = canvasViewportRef.current;
                            if (!el) return;
                            const rect = el.getBoundingClientRect();

                            const activeIds = expandWithGroupMembers(
                              canvasItems,
                              selectedItemIds.includes(item.id) ? selectedItemIds : [item.id]
                            ).filter((id) => !canvasItems.find((ci) => ci.id === id)?.locked);

                            const targetItems = canvasItems.filter((ci) => activeIds.includes(ci.id));
                            if (targetItems.length === 0) return;

                            const pivotX =
                              targetItems.length === 1
                                ? item.x
                                : targetItems.reduce((sum, ci) => sum + ci.x, 0) / targetItems.length;
                            const pivotY =
                              targetItems.length === 1
                                ? item.y
                                : targetItems.reduce((sum, ci) => sum + ci.y, 0) / targetItems.length;

                            const mouseX = (e.clientX - rect.left - rect.width / 2 - pan.x) / zoom;
                            const mouseY = (e.clientY - rect.top - rect.height / 2 - pan.y) / zoom;
                            const startMouseAngleDeg =
                              (Math.atan2(mouseY - pivotY, mouseX - pivotX) * 180) / Math.PI;

                            const origItems: Record<string, { x: number; y: number; rotation: number }> = {};
                            targetItems.forEach((ci) => {
                              origItems[ci.id] = {
                                x: ci.x,
                                y: ci.y,
                                rotation: ci.rotation || 0,
                              };
                            });

                            const movingMeta = targetItems.map((ci) => {
                              const ciSc = ci.scale || 1;
                              return {
                                id: ci.id,
                                sx: (ci.scaleX ?? ciSc) * (ci.flipX ? -1 : 1),
                                sy: (ci.scaleY ?? ciSc) * (ci.flipY ? -1 : 1),
                              };
                            });
                            rotatingItemRef.current = {
                              id: item.id,
                              pivotX,
                              pivotY,
                              startMouseAngleDeg,
                              origItems,
                              movingMeta,
                              finalStates: {},
                              snapshot: cloneItems(canvasItems),
                            };
                            setSelectedItemId(item.id);
                            setIsRotatingCanvasItem(true);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            commitCanvasItems((prev) =>
                              prev.map((ci) => (ci.id === item.id ? { ...ci, rotation: 0 } : ci))
                            );
                          }}
                          title="اسحب لتدوير العنصر بحرية (Shift للتقريب كل 15° | نقر مزدوج لإعادة الضبط إلى 0°)"
                          style={{
                            transform: `translate(-50%, -100%) scale(${handleScaleX}, ${handleScaleY})`,
                            transformOrigin: 'bottom center',
                          }}
                          className={`pointer-events-auto absolute top-0 left-1/2 flex flex-col items-center select-none group/rot ${
                            isThisItemRotating ? 'z-[60]' : 'z-[45]'
                          }`}
                        >
                          <div
                            data-rot-counter="true"
                            data-rot-deg-wrap="true"
                            style={{
                              transform: `rotate(${-item.rotation}deg)`,
                              transformOrigin: 'center center',
                              marginBottom: `${Math.round(6 + 10 * Math.abs(Math.sin(((item.rotation || 0) * Math.PI) / 180)))}px`,
                            }}
                            className="flex items-center justify-center pointer-events-none"
                          >
                            <div
                              dir="ltr"
                              data-rot-deg-label="true"
                              className={`cad-elevated-overlay px-1.5 py-0.5 rounded text-[10px] font-mono font-extrabold tabular-nums border whitespace-nowrap transition-colors ${
                                isThisItemRotating
                                  ? 'bg-amber-400 text-slate-950 border-white shadow-[0_2px_10px_rgba(251,191,36,0.55)]'
                                  : 'bg-[#070B14]/98 text-sky-200 border-sky-400/85 opacity-95 group-hover/rot:opacity-100 group-hover/rot:border-amber-300 group-hover/rot:text-amber-200'
                              }`}
                            >
                              {Math.round((item.rotation || 0) * 10) / 10}°
                            </div>
                          </div>
                          <div
                            className={`cad-elevated-overlay w-6 h-6 rounded-full flex items-center justify-center border-2 transition-transform cursor-grab active:cursor-grabbing ${
                              isThisItemRotating
                                ? 'bg-amber-400 text-slate-950 border-white scale-110'
                                : 'bg-[#0C1322] hover:bg-sky-400 text-sky-300 hover:text-slate-950 border-sky-400 hover:border-amber-300 hover:scale-110'
                            }`}
                          >
                            <i className="fa-solid fa-arrows-rotate text-[11px]" />
                          </div>
                          <div
                            style={{ height: `${stemHeightPx}px` }}
                            className="w-px border-l border-dashed border-sky-400/85 pointer-events-none"
                          />
                        </div>
                        );
                      })()}
                      {/* Toolpath Sequence Number & Layer Telemetry Badge (#1, #2, CUT / SCORE) */}
                      {toolpathModeEnabled && showToolpathSequenceNumbers && (() => {
                        const rad = ((item.rotation || 0) * Math.PI) / 180;
                        const wUnscaled = Math.max(2, item.widthMm * pxPerMm) * Math.abs(itemScaleX);
                        const hUnscaled = Math.max(2, item.heightMm * pxPerMm) * Math.abs(itemScaleY);
                        const aabbHalfY = (wUnscaled * Math.abs(Math.sin(rad)) + hUnscaled * Math.abs(Math.cos(rad))) / 2;
                        const fySign = item.flipY ? -1 : 1;
                        const avoidRotateHandle = isSelected && !isLocked;
                        const handleDirY = -fySign * Math.cos(rad);
                        const placeBelow = avoidRotateHandle && handleDirY <= 0;
                        const badgeZoomFactor = Math.max(0.75, Math.min(1.35, 1 / Math.max(0.05, zoom)));
                        const gapPx = 10 * badgeZoomFactor;
                        const offsetY = Math.round((placeBelow ? aabbHalfY + gapPx : -(aabbHalfY + gapPx)) * 10) / 10;
                        return (
                        <div
                          dir="ltr"
                          style={{
                            transform: `scale(${inverseScaleX}, ${inverseScaleY})`,
                            transformOrigin: '0 0',
                          }}
                          className={`pointer-events-none absolute top-1/2 left-1/2 w-0 h-0 ${
                            isSelected ? 'z-[35]' : 'z-30'
                          }`}
                        >
                          <div
                            data-rot-counter="true"
                            style={{
                              transform: `rotate(${-item.rotation}deg)`,
                              transformOrigin: '0 0',
                            }}
                          >
                            <div
                              data-toolpath-offset="true"
                              data-tp-w={Math.round(wUnscaled * 10) / 10}
                              data-tp-h={Math.round(hUnscaled * 10) / 10}
                              data-tp-fy={fySign}
                              data-tp-bzf={Math.round(badgeZoomFactor * 1000) / 1000}
                              data-tp-sel={avoidRotateHandle ? '1' : '0'}
                              style={{
                                transform: `translateY(${offsetY}px) translate(-50%, ${placeBelow ? '0%' : '-100%'}) scale(${badgeZoomFactor})`,
                                transformOrigin: placeBelow ? 'top center' : 'bottom center',
                              }}
                              className="w-max flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#091224]/95 border border-sky-400/80 shadow-[0_0_12px_rgba(0,210,255,0.4)] font-mono text-[10px] whitespace-nowrap"
                            >
                              <span className="px-1 py-0.2 rounded bg-sky-500 text-slate-950 font-extrabold">
                                #{itemIdx + 1}
                              </span>
                              <span className="text-[#ff2e4c] font-bold" title="مسارات القص (CUT)">
                                C:{toolpathItemsSummary[itemIdx]?.cutCount ?? 1}
                              </span>
                              {(toolpathItemsSummary[itemIdx]?.scoreCount ?? 0) > 0 && (
                                <span className="text-[#00d2ff] font-bold" title="عناصر الترقيم والتحديد (SCORE)">
                                  S:{toolpathItemsSummary[itemIdx]?.scoreCount}
                                </span>
                              )}
                              {(toolpathItemsSummary[itemIdx]?.engraveCount ?? 0) > 0 && (
                                <span className="text-amber-300 font-bold" title="عناصر الحفر (ENGRAVE)">
                                  E:{toolpathItemsSummary[itemIdx]?.engraveCount}
                                </span>
                              )}
                              <span className="text-slate-400">
                                {toolpathItemsSummary[itemIdx]?.estimatedSeconds ?? 1}s
                              </span>
                            </div>
                          </div>
                        </div>
                        );
                      })()}
                      {memoizedCanvasSvgCache.surfaceById.get(item.id) ?? (
                        <CanvasSvgSurface
                          svg={item.svg}
                          widthPx={Math.max(2, Math.round(item.widthMm * pxPerMm * 10) / 10)}
                          heightPx={Math.max(2, Math.round(item.heightMm * pxPerMm * 10) / 10)}
                          toolpathMode={toolpathModeEnabled}
                          layerFilter={toolpathLayerFilter}
                          strokePx={workspaceStrokePx}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Laser Toolpath Visualization HUD & Layer Legend Overlay */}
              {toolpathModeEnabled && (
              <Suspense fallback={null}>
              <ToolpathVisualizerHud
                enabled={toolpathModeEnabled}
                layerFilter={toolpathLayerFilter}
                onChangeLayerFilter={setToolpathLayerFilter}
                showTravelPath={showToolpathTravelG00}
                onToggleTravelPath={() => setShowToolpathTravelG00((prev) => !prev)}
                showPartSequenceNumbers={showToolpathSequenceNumbers}
                onTogglePartSequenceNumbers={() => setShowToolpathSequenceNumbers((prev) => !prev)}
                itemsSummary={toolpathItemsSummary}
                onClose={() => setToolpathModeEnabled(false)}
                isSimPlaying={isToolpathSimPlaying}
                onToggleSimPlaying={() => setIsToolpathSimPlaying((prev) => !prev)}
                simProgress={toolpathSimProgress}
                onChangeSimProgress={(p) => {
                  setIsToolpathSimPlaying(false);
                  setToolpathSimProgress(p);
                }}
                simSpeed={toolpathSimSpeed}
                onChangeSimSpeed={setToolpathSimSpeed}
                onResetSim={() => {
                  setToolpathSimProgress(0);
                  setIsToolpathSimPlaying(true);
                }}
              />
              </Suspense>
              )}

              {/* Multi-Item Selection Info Panel at the Bottom of the Canvas */}
              {multiSelectionInfo && (
                <SelectionInfoPanel
                  partsCount={multiSelectionInfo.partsCount}
                  totalWidthMm={multiSelectionInfo.totalWidthMm}
                  totalHeightMm={multiSelectionInfo.totalHeightMm}
                  sumWidthMm={multiSelectionInfo.sumWidthMm}
                  sumHeightMm={multiSelectionInfo.sumHeightMm}
                  onClearSelection={() => {
                    const fallbackId = selectedItemId || canvasItems[0]?.id || null;
                    setSelectedItemIds(fallbackId ? [fallbackId] : []);
                  }}
                />
              )}

              {/* Floating Quick-Return Button when Element is Off-Screen or Zoomed Out (hidden visually while keeping Z shortcut operation active) */}
              {isTargetOffScreenOrTiny && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    handleFocusSelectedOnScreen();
                  }}
                  title="اضغط هنا أو اضغط حرف Z من الكيبورد لإرجاع العنصر إلى وسط الشاشة"
                  className="hidden"
                >
                  <i className="fa-solid fa-location-crosshairs text-sm" />
                  <span className="hidden">إرجاع العنصر لوسط الشاشة (اضغط Z)</span>
                </button>
              )}

              {/* Streamlined Bottom-Center Precision CAD Quick Action Dock */}
              {!toolpathModeEnabled && (
                <div
                  onMouseDown={(e) => e.stopPropagation()}
                  className="cad-elevated-overlay cad-dock-bar absolute bottom-2.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-1.5 py-1 rounded-xl border border-[#475569] max-w-[calc(100%-24px)] overflow-x-auto no-scrollbar select-none"
                >
                  {/* 1-Click Add Current Tool Piece */}
                  <button
                    type="button"
                    onClick={handleExecuteGenerate}
                    data-cad-tooltip={`إضافة قطعة جديدة من الأداة الحالية (${currentTool.name}) إلى اللوح`}
                    data-cad-shortcut={formatShortcutBadge(shortcutBindings.generateShape)}
                    data-cad-tooltip-accent="copper"
                    data-cad-tooltip-pos="top"
                    aria-label={`إضافة قطعة جديدة من الأداة الحالية (${currentTool.name}) إلى اللوح (${formatShortcutBadge(shortcutBindings.generateShape)})`}
                    className="px-2 py-1 rounded-lg bg-[#E59462] hover:bg-[#F5A46E] text-[#05070B] text-[10.5px] font-extrabold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i className="fa-solid fa-plus text-[9.5px]"></i>
                    <span>إضافة</span>
                    <kbd className="hidden 2xl:inline-block px-1 rounded bg-black/20 text-[8.5px] font-mono">
                      {formatShortcutBadge(shortcutBindings.generateShape).replace(/\s+/g, '')}
                    </kbd>
                  </button>

                  {/* 1-Click Auto-Nest / Fast-Pack */}
                  <button
                    type="button"
                    onClick={(e) =>
                      isNestingInProgress ? handleStopAutoNesting(e) : handleRunAutoNesting(e)
                    }
                    disabled={canvasItems.length === 0 && !isNestingInProgress}
                    data-cad-tooltip={
                      nestingConfig.fastPackHeuristic
                        ? 'رص سريع فوري لمربعات الإحاطة للدفعات الكبيرة بدون دورات تدوير جينية'
                        : 'ترتيب وتعشيش جميع القطع تلقائياً بأعلى كفاءة على اللوح'
                    }
                    data-cad-shortcut={formatShortcutBadge(shortcutBindings.runNesting)}
                    data-cad-tooltip-accent="copper"
                    data-cad-tooltip-pos="top"
                    aria-label={
                      nestingConfig.fastPackHeuristic
                        ? `رص سريع فوري لمربعات الإحاطة للدفعات الكبيرة (${formatShortcutBadge(shortcutBindings.runNesting)})`
                        : `ترتيب وتعشيش جميع القطع تلقائياً بأعلى كفاءة (${formatShortcutBadge(shortcutBindings.runNesting)})`
                    }
                    className="px-2 py-1 rounded-lg bg-[#162030] hover:bg-[#223047] disabled:opacity-45 disabled:pointer-events-none text-[#FFFFFF] border border-[#3B4B64] text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i
                      className={`fa-solid ${
                        isNestingInProgress
                          ? 'fa-stop text-rose-400'
                          : nestingConfig.fastPackHeuristic
                          ? 'fa-bolt text-amber-300'
                          : 'fa-table-cells-large text-[#F5A46E]'
                      } text-[9.5px]`}
                    ></i>
                    <span>
                      {isNestingInProgress
                        ? `إيقاف (${nestingProgress}%)`
                        : nestingConfig.fastPackHeuristic
                        ? 'رص سريع'
                        : 'تعشيش'}
                    </span>
                    {!isNestingInProgress && (
                      <kbd className="hidden 2xl:inline-block px-1 rounded bg-[#05070B] text-[#F5A46E] text-[8.5px] font-mono border border-[#F5A46E]/35">
                        {formatShortcutBadge(shortcutBindings.runNesting).replace(/\s+/g, '')}
                      </kbd>
                    )}
                  </button>

                  <span className="w-px h-4 bg-[#3B4B64] mx-0.5 shrink-0" />

                  {/* 1-Click Fit Sheet to Screen */}
                  <button
                    type="button"
                    onClick={handleZoomToFitSheet}
                    data-cad-tooltip="توسيط وملاءمة لوح الخامة بالكامل داخل الشاشة"
                    data-cad-shortcut={formatShortcutBadge(shortcutBindings.fitSheet)}
                    data-cad-tooltip-pos="top"
                    aria-label={`توسيط وملاءمة لوح الخامة بالكامل داخل الشاشة (${formatShortcutBadge(shortcutBindings.fitSheet)})`}
                    className="px-1.5 py-1 rounded-lg bg-[#162030] hover:bg-[#223047] text-[#FFFFFF] border border-[#2F3F57] text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i className="fa-solid fa-expand text-[#F5A46E] text-[9.5px]"></i>
                    <span>احتواء</span>
                  </button>

                  {/* 1-Click Background Grid Mode Switcher */}
                  <button
                    type="button"
                    onClick={() => executeShortcutAction('cycleGridStyle')}
                    data-cad-tooltip="تغيير نمط الشبكة الهندسية الخلفية"
                    data-cad-shortcut={formatShortcutBadge(shortcutBindings.cycleGridStyle)}
                    data-cad-tooltip-pos="top"
                    aria-label={`تغيير نمط الشبكة الهندسية الخلفية (${formatShortcutBadge(shortcutBindings.cycleGridStyle)})`}
                    className={`px-1.5 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 border cursor-pointer whitespace-nowrap shrink-0 ${
                      gridStyle !== 'none'
                        ? 'bg-[#162030] hover:bg-[#223047] text-[#FFFFFF] border-[#F5A46E]/60'
                        : 'bg-[#0A0F17] text-[#CBD5E1] border-[#3B4B64]'
                    }`}
                  >
                    <i className="fa-solid fa-border-all text-[#F5A46E] text-[9.5px]"></i>
                    <span>
                      {gridStyle === 'lines'
                        ? 'خطوط'
                        : gridStyle === 'dots'
                        ? 'نقاط'
                        : gridStyle === 'crosshairs'
                        ? 'تقاطعات'
                        : 'بلا شبكة'}
                    </span>
                  </button>

                  {/* 1-Click Magnetic Snap Toggle */}
                  <button
                    type="button"
                    onClick={() => setSmartSnapEnabled((prev) => !prev)}
                    data-cad-tooltip="تفعيل أو إيقاف الجذب المغناطيسي الذكي للشبكة وحواف القطع"
                    data-cad-shortcut={formatShortcutBadge(shortcutBindings.toggleSmartSnap)}
                    data-cad-tooltip-accent="copper"
                    data-cad-tooltip-pos="top"
                    aria-label={`تفعيل أو إيقاف الجذب المغناطيسي الذكي للشبكة وحواف القطع (${formatShortcutBadge(shortcutBindings.toggleSmartSnap)})`}
                    className={`px-1.5 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 border cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                      smartSnapEnabled
                        ? 'bg-[#F5A46E]/20 text-[#FDE4D0] border-[#F5A46E]'
                        : 'bg-[#0A0F17] text-[#CBD5E1] border-[#3B4B64]'
                    }`}
                  >
                    <i className="fa-solid fa-magnet text-[9.5px]"></i>
                    <span className="font-sans">{smartSnapEnabled ? `${snapGridStepMm}mm` : 'متوقف'}</span>
                  </button>

                  {/* Contextual Quick Actions for Selected Piece */}
                  {activeCanvasItem && !activeCanvasItem.locked && (
                    <>
                      <span className="w-px h-4 bg-[#3B4B64] mx-0.5 shrink-0" />
                      <button
                        type="button"
                        onClick={handleRotateSelected90}
                        data-cad-tooltip="تدوير القطعة المحددة 90 درجة"
                        data-cad-shortcut={formatShortcutBadge(shortcutBindings.rotateSelected90)}
                        data-cad-tooltip-pos="top"
                        aria-label={`تدوير القطعة المحددة 90 درجة (${formatShortcutBadge(shortcutBindings.rotateSelected90)})`}
                        className="px-1.5 py-1 rounded-lg bg-[#162030] hover:bg-[#223047] text-[#FFFFFF] border border-[#2F3F57] text-[10.5px] font-mono tabular-nums font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <i className="fa-solid fa-rotate text-[#F5A46E] text-[9.5px]"></i>
                        <span>90°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => executeShortcutAction('rotateSelected45')}
                        data-cad-tooltip="تدوير القطعة المحددة 45 درجة (أو [ / ] للتدوير 15°)"
                        data-cad-shortcut={formatShortcutBadge(shortcutBindings.rotateSelected45)}
                        data-cad-tooltip-pos="top"
                        aria-label={`تدوير القطعة المحددة 45 درجة (${formatShortcutBadge(shortcutBindings.rotateSelected45)})`}
                        className="px-1.5 py-1 rounded-lg bg-[#162030] hover:bg-[#223047] text-[#FFFFFF] border border-[#2F3F57] text-[10.5px] font-mono tabular-nums font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <i className="fa-solid fa-compass-drafting text-[#F5A46E] text-[9.5px]"></i>
                        <span>45°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateSelected(duplicateOffsetMm)}
                        data-cad-tooltip="تكرار القطعة المحددة فوراً"
                        data-cad-shortcut={formatShortcutBadge(shortcutBindings.duplicateSelected)}
                        data-cad-tooltip-pos="top"
                        aria-label={`تكرار القطعة المحددة فوراً (${formatShortcutBadge(shortcutBindings.duplicateSelected)})`}
                        className="px-1.5 py-1 rounded-lg bg-[#162030] hover:bg-[#223047] text-[#FFFFFF] border border-[#2F3F57] text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <i className="fa-solid fa-clone text-[#F5A46E] text-[9.5px]"></i>
                        <span>نسخ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => executeShortcutAction('centerSelectedOnSheet')}
                        data-cad-tooltip="توسيط القطعة المحددة في منتصف اللوح"
                        data-cad-shortcut={formatShortcutBadge(shortcutBindings.centerSelectedOnSheet)}
                        data-cad-tooltip-pos="top"
                        aria-label={`توسيط القطعة المحددة في منتصف اللوح (${formatShortcutBadge(shortcutBindings.centerSelectedOnSheet)})`}
                        className="px-1.5 py-1 rounded-lg bg-[#162030] hover:bg-[#223047] text-[#FFFFFF] border border-[#2F3F57] text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <i className="fa-solid fa-crosshairs text-[#F5A46E] text-[9.5px]"></i>
                        <span>توسيط</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteSelected}
                        data-cad-tooltip="حذف القطعة المحددة"
                        data-cad-shortcut="Del"
                        data-cad-tooltip-accent="danger"
                        data-cad-tooltip-pos="top"
                        aria-label="حذف القطعة المحددة (Delete / Backspace)"
                        className="px-1.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-200 border border-rose-500/70 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <i className="fa-solid fa-trash-can text-[9.5px]"></i>
                      </button>
                    </>
                  )}

                  <span className="w-px h-4 bg-[#3B4B64] mx-0.5 shrink-0" />

                  {/* 1-Click Universal 3D Preview for Active Design / Box / Imported File */}
                  <button
                    type="button"
                    onClick={() => {
                      setPreview3DOverrideItem(null);
                      setBox3DPreviewOpen(true);
                    }}
                    data-cad-tooltip="فتح معاينة ثلاثية الأبعاد 3D تفاعلية للقطعة الحالية أو اللوح بالكامل"
                    data-cad-tooltip-accent="sky"
                    data-cad-tooltip-pos="top"
                    aria-label="فتح معاينة ثلاثية الأبعاد 3D تفاعلية للقطعة الحالية أو اللوح بالكامل"
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 border cursor-pointer whitespace-nowrap shrink-0 ${
                      box3DPreviewOpen
                        ? 'bg-[#F5A46E]/25 text-[#FDE4D0] border-[#F5A46E]'
                        : 'bg-[#132033] hover:bg-[#1D314E] text-[#E0F2FE] border-sky-400/70'
                    }`}
                  >
                    <i className="fa-solid fa-cube text-sky-300 text-[9.5px]"></i>
                    <span>3D</span>
                  </button>

                  {isSpecializedAssembledBoxTool(activeCanvasItem?.toolKey || selectedToolKey) && (
                    <button
                      type="button"
                      onClick={() => setBoxAssemblyGuideOpen(true)}
                      data-cad-tooltip="فتح دليل التجميع التفاعلي خطوة بخطوة لتوضيح ترتيب الأصابع ومواضع الغراء"
                      data-cad-tooltip-accent="copper"
                      data-cad-tooltip-pos="top"
                      aria-label="فتح دليل التجميع التفاعلي خطوة بخطوة"
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 border cursor-pointer whitespace-nowrap shrink-0 ${
                        boxAssemblyGuideOpen
                          ? 'bg-[#F5A46E]/25 text-[#FDE4D0] border-[#F5A46E]'
                          : 'bg-[#1E1915] hover:bg-[#2F251D] text-[#FDE4D0] border-[#F5A46E]/70'
                      }`}
                    >
                      <i className="fa-solid fa-list-check text-[#F5A46E] text-[9.5px]"></i>
                      <span>التجميع</span>
                    </button>
                  )}

                  {/* 1-Click Mathematical Box Topology & Intersection Inspector Toggle */}
                  <button
                    type="button"
                    onClick={() => setShowGeometryCognition((prev) => !prev)}
                    data-cad-tooltip="الإدراك الرياضي للبوكسات ودراسة التقاطعات الهندسية"
                    data-cad-shortcut={formatShortcutBadge(shortcutBindings.toggleGeometryCognition)}
                    data-cad-tooltip-accent="sky"
                    data-cad-tooltip-pos="top"
                    aria-label={`الإدراك الرياضي للبوكسات ودراسة التقاطعات الهندسية (${formatShortcutBadge(shortcutBindings.toggleGeometryCognition)})`}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 border cursor-pointer whitespace-nowrap shrink-0 ${
                      showGeometryCognition
                        ? 'bg-sky-500/25 text-[#FFFFFF] border-sky-300'
                        : 'bg-[#162030] hover:bg-[#223047] text-[#FFFFFF] border-[#3B4B64]'
                    }`}
                  >
                    <i className="fa-solid fa-cubes-stacked text-sky-300 text-[9.5px]"></i>
                    <span>الإدراك</span>
                  </button>

                  {/* 1-Click Production Quote & Kerf Card Modal */}
                  <button
                    type="button"
                    onClick={() => setQuoteModalOpen(true)}
                    data-cad-tooltip="حاسبة التسعير والتكلفة ونسخ عرض السعر للواتساب + بطاقة اختبار الكيرف"
                    data-cad-tooltip-pos="top"
                    aria-label="حاسبة التسعير والتكلفة وبطاقة اختبار الكيرف"
                    className="px-2 py-1 rounded-lg bg-[#162030] hover:bg-[#223047] text-emerald-100 border border-emerald-400/65 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i className="fa-solid fa-file-invoice-dollar text-emerald-300 text-[9.5px]"></i>
                    <span>تسعير</span>
                  </button>

                  {/* 1-Click Instant Fuzzy Command Palette (Ctrl+K) */}
                  <button
                    type="button"
                    onClick={() => setCommandPaletteOpen(true)}
                    data-cad-tooltip="لوحة الأوامر السريعة والبحث الفوري في جميع الأدوات"
                    data-cad-shortcut="Ctrl+K"
                    data-cad-tooltip-accent="copper"
                    data-cad-tooltip-pos="top"
                    aria-label="لوحة الأوامر السريعة والبحث الفوري في جميع الأدوات (Ctrl+K)"
                    className="px-1.5 py-1 rounded-lg bg-[#162030] hover:bg-[#223047] text-[#F8B488] border border-[#F5A46E]/65 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i className="fa-solid fa-magnifying-glass text-[9.5px]"></i>
                    <kbd className="text-[9px] font-mono text-[#FFFFFF]">⌘K</kbd>
                  </button>
                </div>
              )}

              {/* Multi-Sheet Switcher Bar (shown when split into multiple sheets) */}
              {multiSheetPlan && multiSheetPlan.totalSheets > 1 && (
                <div className="cad-glass-panel absolute top-2.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1 rounded-xl border border-[#475569] max-w-[calc(100%-24px)] overflow-x-auto no-scrollbar font-mono tabular-nums">
                  <span className="text-[10px] font-bold text-emerald-200 px-1.5 flex items-center gap-1 whitespace-nowrap">
                    <i className="fa-solid fa-layer-group"></i>
                    <span>{multiSheetPlan.totalSheets} ألواح</span>
                  </span>
                  {multiSheetPlan.sheets.map((sh) => (
                    <button
                      key={`sheet_tab_${sh.sheetIndex}`}
                      type="button"
                      onClick={() => handleSwitchMultiSheet(sh.sheetIndex)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                        sh.sheetIndex === activeSheetIndex
                          ? 'bg-[#F5A46E]/25 border-[#F5A46E] text-[#FFFFFF]'
                          : 'bg-[#0A0F17] border-[#3B4B64] text-[#CBD5E1] hover:text-[#FFFFFF]'
                      }`}
                    >
                      {sh.labelAr} ({sh.itemCount}) · {sh.utilizationPercent}%
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleExportAllSheetsDxf}
                    data-cad-tooltip="تنزيل جميع الألواح كملفات DXF R12 منفصلة"
                    data-cad-tooltip-pos="bottom"
                    aria-label="تنزيل جميع الألواح كملفات DXF R12 منفصلة"
                    className="px-2 py-0.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/70 text-emerald-100 text-[10px] font-bold cursor-pointer whitespace-nowrap"
                  >
                    تصدير الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const all = multiSheetPlan.sheets.flatMap((s, idx) =>
                        idx === activeSheetIndex ? canvasItems : s.items
                      );
                      setMultiSheetPlan(null);
                      setActiveSheetIndex(0);
                      commitCanvasItems(all);
                    }}
                    data-cad-tooltip="دمج جميع الألواح في لوح واحد"
                    data-cad-tooltip-accent="danger"
                    data-cad-tooltip-pos="bottom"
                    aria-label="دمج جميع الألواح في لوح واحد"
                    className="px-1.5 py-0.5 rounded-lg bg-[#0A0F17] border border-[#3B4B64] text-[#CBD5E1] hover:text-rose-200 hover:border-rose-400 text-[10px] cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              )}

              {/* Mathematical Geometry, 3D Box Topology & Intersection Study HUD Panel */}
              {showGeometryCognition && (
              <Suspense fallback={null}>
              <GeometryCognitionHudPanel
                visible={showGeometryCognition}
                report={memoizedGeometryCognitionReport}
                selectedItemId={selectedItemId}
                onSelectItemId={(id) => {
                  const directMatch = canvasItems.some((it) => it.id === id);
                  const resolvedId = directMatch
                    ? id
                    : (() => {
                        const parentId = id.replace(/(?:_part_\d+)+$/i, '');
                        return canvasItems.some((it) => it.id === parentId) ? parentId : id;
                      })();
                  setSelectedItemId(resolvedId);
                  setSelectedItemIds([resolvedId]);
                }}
                highlightedEventId={highlightedGeometryEventId}
                onHoverEventId={(id) => setHighlightedGeometryEventId(id)}
                showPrincipalAxes={showPrincipalAxes}
                onTogglePrincipalAxes={() => setShowPrincipalAxes((prev) => !prev)}
                showBoxMatingGraph={showBoxMatingGraph}
                onToggleBoxMatingGraph={() => setShowBoxMatingGraph((prev) => !prev)}
                showConvexHulls={showConvexHulls}
                onToggleConvexHulls={() => setShowConvexHulls((prev) => !prev)}
                onAutoResolveIntersections={handleAutoResolveGeometricIntersections}
                onApplyAllCognitionSuggestions={handleApplyAllCognitionSuggestions}
                onApplyInterlockOpportunity={handleApplyInterlockOpportunity}
                onApplyPocketPlacement={handleApplyPocketPlacement}
                onApplyCutOrder={handleApplyCutOrder}
                onRunMultiSheetSplit={handleRunMultiSheetSplit}
                onClose={() => setShowGeometryCognition(false)}
              />
              </Suspense>
              )}

            </div>

            {/* Dedicated Precision Engineering CAD Metrology & Coordinate Status Bar */}
            <div className="h-7 px-3 bg-[#0E131B] border-t border-[#212C3D] flex items-center justify-between gap-4 text-[10.5px] font-mono tabular-nums text-[#9BA8BC] shrink-0 select-none">
              <div className="flex items-center gap-2.5 min-w-0 overflow-hidden">
                <span dir="ltr" className="text-[#F1F5F9] whitespace-nowrap">
                  <span className="text-[#64748B]">X</span>{' '}
                  <span ref={statusCursorXRef} className="text-[#D98A54] font-semibold">
                    0.0
                  </span>
                  <span className="text-[#64748B] mx-1.5">Y</span>
                  <span ref={statusCursorYRef} className="text-[#38BDF8] font-semibold">
                    0.0
                  </span>
                  <span className="text-[#64748B] ml-1">mm</span>
                </span>

                <span aria-hidden="true" className="w-px h-3.5 bg-[#212C3D] shrink-0" />

                {activeCanvasItem ? (
                  <span className="flex items-center gap-1.5 truncate">
                    <span className="font-sans text-[#9BA8BC] truncate max-w-[140px]">
                      {activeCanvasItem.name}
                    </span>
                    <span aria-hidden="true" className="text-[#475569]">·</span>
                    <span dir="ltr" className="text-[#F1F5F9] font-semibold whitespace-nowrap">
                      {Math.round(activeCanvasItem.widthMm * (activeCanvasItem.scaleX ?? activeCanvasItem.scale ?? 1))}×
                      {Math.round(activeCanvasItem.heightMm * (activeCanvasItem.scaleY ?? activeCanvasItem.scale ?? 1))}{' '}
                      <span className="text-[#64748B] font-normal">mm</span>
                    </span>
                    <span aria-hidden="true" className="text-[#475569]">·</span>
                    <span dir="ltr" className="text-[#9BA8BC] whitespace-nowrap">
                      θ {Math.round((activeCanvasItem.rotation || 0) * 10) / 10}°
                    </span>
                    {activeCanvasItem.flipX && (
                      <span className="text-[#D98A54] font-semibold">X-Flip</span>
                    )}
                    {activeCanvasItem.flipY && (
                      <span className="text-[#D98A54] font-semibold">Y-Flip</span>
                    )}
                  </span>
                ) : (
                  <span className="font-sans text-[#64748B]">لم يتم تحديد قطعة</span>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="whitespace-nowrap">
                  <span className="font-sans text-[#64748B]">اللوح </span>
                  <span dir="ltr" className="text-[#CBD5E1]">
                    {nestingConfig.sheetWidth}×{nestingConfig.sheetHeight}mm
                  </span>
                </span>
                <span aria-hidden="true" className="text-[#324158]">·</span>
                <span className="whitespace-nowrap">
                  <span className="font-sans text-[#64748B]">القطع </span>
                  <span className="text-[#F1F5F9] font-semibold">{canvasItems.length}</span>
                </span>
                {activeItemPreset && (
                  <>
                    <span aria-hidden="true" className="text-[#324158]">·</span>
                    <span className="text-[#38BDF8] truncate max-w-[170px] font-sans">
                      {activeItemPreset.name}{' '}
                      <span dir="ltr" className="font-mono text-[#9BA8BC]">
                        ({activeItemPreset.thickness}mm / K:{activeItemPreset.kerf})
                      </span>
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="w-px h-3.5 bg-[#212C3D]" />
                <span dir="ltr" className="text-[#9BA8BC] whitespace-nowrap">
                  Stroke {workspaceStrokePx}px
                </span>
                <span aria-hidden="true" className="text-[#324158]">·</span>
                <span dir="ltr" className="text-[#D98A54] font-semibold whitespace-nowrap">
                  {Math.round(zoom * 100)}%
                </span>
              </div>
            </div>
          </main>

          {/* 3. Left Sidebar (RTL): Dynamic Parameters Panel linked to Material Presets */}
          <DynamicParamsForm
            toolName={currentTool.name}
            engineName={currentTool.engine}
            paramsSchema={currentTool.params}
            values={paramValues}
            onChange={handleParamChange}
            onGenerate={handleExecuteGenerate}
            onResetDefaults={handleResetDefaults}
            autoGenerate={autoGenerate}
            onToggleAutoGenerate={setAutoGenerate}
            materialPresets={materialPresets}
            activePreset={activePreset}
            onSelectPreset={handleApplyMaterialPreset}
            onOpenMaterialLibrary={() => setSidebarMode('materials')}
            onTraceImageToCanvas={(file, _tracedSvg, threshold) =>
              handleTraceRasterImages([file], threshold)
            }
            onOpenBox3DPreview={() => {
              setPreview3DOverrideItem(null);
              setBox3DPreviewOpen(true);
            }}
            onOpenBoxAssemblyGuide={
              isSpecializedAssembledBoxTool(selectedToolKey)
                ? () => setBoxAssemblyGuideOpen(true)
                : undefined
            }
          />
        </div>
      )}

      {/* Tab 2: Complete Standalone Testing Playground Code (index.html, styles.css, renderer.js) */}
      {activeTab === 'electron-code' && (
        <div className="flex-1 flex flex-col overflow-hidden bg-[#121212] p-6">
          <div className="max-w-6xl w-full mx-auto flex-1 flex flex-col bg-[#1e293b] border border-slate-700 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-700 flex items-center justify-between gap-4">
              <div>
                <h1 className="text-base font-bold text-white font-display">
                  أكواد شاشة العرض والاختبار المستقلة (Standalone Testing Playground)
                </h1>
                <p className="text-xs text-slate-300 mt-0.5">
                  جاهزة للنسخ واللصق المباشر كـ Module / Tab داخل برنامج Axis Lab Pro بالهوية الخضراء والذهبية
                </p>
              </div>

              <div className="flex items-center gap-1.5 bg-[#0f172a] p-1 rounded-lg border border-slate-700">
                {(['index.html', 'styles.css', 'renderer.js'] as const).map((file) => (
                  <button
                    key={file}
                    type="button"
                    onClick={() => setSelectedCodeFile(file)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                      selectedCodeFile === file
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'text-slate-300 hover:text-amber-300'
                    }`}
                  >
                    {file}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => copyCodeToClipboard(selectedCodeFile, getCodeFileContent())}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-xs font-extrabold text-slate-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedFile === selectedCodeFile ? 'تم نسخ الكود بنجاح' : `نسخ ملف ${selectedCodeFile}`}
              </button>
            </div>

            <div className="flex-1 overflow-auto p-5 bg-[#0f172a] font-mono text-xs leading-relaxed text-slate-200" dir="ltr">
              <pre className="whitespace-pre-wrap break-words">{getCodeFileContent()}</pre>
            </div>
          </div>
        </div>
      )}

      {/* Local-only mode: Google Drive sync tab and dialogs removed */}

      {/* Keyboard Shortcut Management System Modal (Lazy-loaded chunk) */}
      {shortcutsModalOpen && (
        <Suspense fallback={<ModalLoadingFallback label="جارٍ تحميل إدارة الاختصارات..." />}>
          <ShortcutsModal
            open={shortcutsModalOpen}
            shortcutDefinitions={SHORTCUT_DEFINITIONS}
            shortcutBindings={shortcutBindings}
            defaultBindings={DEFAULT_SHORTCUT_BINDINGS}
            shortcutSearchQuery={shortcutSearchQuery}
            setShortcutSearchQuery={setShortcutSearchQuery}
            recordingShortcutId={recordingShortcutId}
            setRecordingShortcutId={(id) => setRecordingShortcutId(id as ShortcutActionId | null)}
            shortcutConflictNotice={shortcutConflictNotice}
            setShortcutConflictNotice={setShortcutConflictNotice}
            formatShortcutBadge={(binding) => formatShortcutBadge(binding as ShortcutBinding)}
            onResetAll={handleResetAllShortcuts}
            onResetSingle={(id) => handleResetSingleShortcut(id as ShortcutActionId)}
            onExecuteAction={(id) => {
              setShortcutsModalOpen(false);
              setRecordingShortcutId(null);
              executeShortcutAction(id as ShortcutActionId);
            }}
            onClose={() => {
              setShortcutsModalOpen(false);
              setRecordingShortcutId(null);
            }}
          />
        </Suspense>
      )}

      {importStudioOpen && (
        <ErrorBoundary fallbackTitle="تعذّر فتح استوديو الاستيراد">
          <Suspense fallback={<ModalLoadingFallback label="جارٍ تحميل استوديو الاستيراد..." />}>
            <UniversalImportStudioModal
              open={importStudioOpen}
              onClose={() => {
                setImportStudioOpen(false);
                setImportStudioInitialFiles(null);
              }}
              sheetWidthMm={nestingConfig.sheetWidth}
              sheetHeightMm={nestingConfig.sheetHeight}
              initialAsset={importStudioInitialAsset}
              initialFiles={importStudioInitialFiles}
              editingCanvasItemId={importStudioEditingCanvasItemId}
              editingArchiveItemId={importStudioEditingArchiveItemId}
              onInsertItems={handleStudioInsertItems}
              onSaveToArchive={handleSaveToArchive}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {imageProcessingLabOpen && (
        <ErrorBoundary fallbackTitle="تعذّر فتح مختبر معالجة الصور">
          <Suspense fallback={<ModalLoadingFallback label="جارٍ تحميل مختبر الصور..." />}>
            <ImageProcessingLabModal
              isOpen={imageProcessingLabOpen}
              onClose={() => setImageProcessingLabOpen(false)}
              onCommitToWorkspace={({ name, svgDocument, widthMm, heightMm, mode }) => {
                const commitKey = `trace|${name}|${Math.round(widthMm)}x${Math.round(heightMm)}|${mode}`;
                if (!insertItemGuardRef.current.tryAcquire(commitKey)) return;
                try {
                  const id = createUniqueItemId('cam-img');
                  const liveItems = canvasItemsRef.current;
                  const pos = findNonOverlappingSpawnPosition(
                    liveItems,
                    {
                      widthMm,
                      heightMm,
                      rotation: 0,
                      scale: 1,
                      scaleX: 1,
                      scaleY: 1,
                    },
                    nestingConfig.sheetWidth,
                    nestingConfig.sheetHeight,
                    nestingConfig.sheetMargin ?? 10,
                    nestingConfig.partSpacing ?? 10
                  );
                  const newItem: CanvasItem = {
                    id,
                    name: `${name} (${mode})`,
                    categoryKey: 'ImageToVector',
                    toolKey: 'ImageTracerTool',
                    svg: svgDocument,
                    dxf: '',
                    x: pos.x,
                    y: pos.y,
                    rotation: 0,
                    scale: 1,
                    scaleX: 1,
                    scaleY: 1,
                    flipX: false,
                    flipY: false,
                    locked: false,
                    widthMm,
                    heightMm,
                    materialPresetId: activePreset?.id,
                    materialPresetName: activePreset?.name,
                  };
                  commitCanvasItems((prev) => [...prev, newItem]);
                  setNestingMetrics(null);
                  setManualNestBaseline(null);
                  setSelectedItemId(id);
                  setSelectedItemIds([id]);
                  showWorkspaceToast(`تمت إضافة "${newItem.name}" إلى لوح العمل.`);
                } finally {
                  insertItemGuardRef.current.release();
                }
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {box3DPreviewOpen && (
        <ErrorBoundary fallbackTitle="تعذّر تشغيل العارض ثلاثي الأبعاد">
          <Suspense fallback={<ModalLoadingFallback label="جارٍ تحميل العارض ثلاثي الأبعاد..." />}>
            <BoxIsometric3DModal
              open={box3DPreviewOpen}
              onClose={() => {
                setBox3DPreviewOpen(false);
                setPreview3DOverrideItem(null);
              }}
              toolName={currentTool.name}
              toolKey={selectedToolKey}
              categoryKey={selectedCategoryKey}
              paramValues={paramValues}
              onParamChange={handleParamChange}
              activeItem={
                activeCanvasItem
                  ? {
                      id: activeCanvasItem.id,
                      name: activeCanvasItem.name,
                      svg: activeCanvasItem.svg,
                      x: activeCanvasItem.x,
                      y: activeCanvasItem.y,
                      widthMm: activeCanvasItem.widthMm,
                      heightMm: activeCanvasItem.heightMm,
                      rotation: activeCanvasItem.rotation,
                      scaleX: activeCanvasItem.scaleX ?? activeCanvasItem.scale ?? 1,
                      scaleY: activeCanvasItem.scaleY ?? activeCanvasItem.scale ?? 1,
                      thicknessMm:
                        resolveItemMaterialPreset(activeCanvasItem)?.thickness ??
                        activePreset?.thickness ??
                        Number(paramValues.thickness || 3),
                      toolKey: activeCanvasItem.toolKey,
                    }
                  : null
              }
              allSheetItems={canvasItems.map((it) => ({
                id: it.id,
                name: it.name,
                svg: it.svg,
                x: it.x,
                y: it.y,
                widthMm: it.widthMm,
                heightMm: it.heightMm,
                rotation: it.rotation,
                scaleX: it.scaleX ?? it.scale ?? 1,
                scaleY: it.scaleY ?? it.scale ?? 1,
                thicknessMm:
                  resolveItemMaterialPreset(it)?.thickness ??
                  activePreset?.thickness ??
                  Number(paramValues.thickness || 3),
                toolKey: it.toolKey,
              }))}
              previewOverrideItem={preview3DOverrideItem}
              onOpenAssemblyGuide={() => setBoxAssemblyGuideOpen(true)}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {boxAssemblyGuideOpen && (
        <ErrorBoundary fallbackTitle="تعذّر فتح دليل التجميع">
          <Suspense fallback={<ModalLoadingFallback label="جارٍ تحميل دليل التجميع..." />}>
            <BoxAssemblyGuideModal
              open={boxAssemblyGuideOpen}
              onClose={() => setBoxAssemblyGuideOpen(false)}
              toolName={activeCanvasItem?.name || currentTool.name}
              toolKey={activeCanvasItem?.toolKey || selectedToolKey}
              paramValues={paramValues}
              onOpenFull3D={() => {
                setPreview3DOverrideItem(null);
                setBox3DPreviewOpen(true);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      <PreflightCheckDrawer
        report={memoizedPreflightReport}
        isOpen={preflightOpen}
        onToggleOpen={() => {
          setPendingPreflightExport(null);
          setPreflightOpen((prev) => !prev);
        }}
        minWallMm={preflightMinWallMm}
        onMinWallChange={(val) => setPreflightMinWallMm(val)}
        focusedIssueId={focusedPreflightIssueId}
        onFocusIssue={handleFocusPreflightIssue}
        onAutoFix={handleAutoFixPreflight}
        onRecheck={() => setPreflightRecheckTick((t) => t + 1)}
        showMarkers={showPreflightMarkers}
        onToggleShowMarkers={() => setShowPreflightMarkers((prev) => !prev)}
        pendingExportLabel={
          pendingPreflightExport ? pendingPreflightExport.toUpperCase() : null
        }
        onProceedExport={
          pendingPreflightExport
            ? () => handleDownloadLocal(pendingPreflightExport, true)
            : undefined
        }
        onCancelPendingExport={() => setPendingPreflightExport(null)}
      />

      <input
        ref={projectFileInputRef}
        type="file"
        accept=".json,.axislab.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadProjectFile(f);
          e.target.value = '';
        }}
      />

      {quoteModalOpen && (
        <ErrorBoundary fallbackTitle="تعذّر فتح حاسبة التسعير">
          <Suspense fallback={<ModalLoadingFallback label="جارٍ تحميل حاسبة التسعير..." />}>
            <ProductionQuoteModal
              visible={quoteModalOpen}
              items={toolpathItemsSummary}
              sheetWidthMm={nestingConfig.sheetWidth}
              sheetHeightMm={nestingConfig.sheetHeight}
              sheetsCount={Math.max(
                1,
                nestingMetrics?.sheetsUsedCount ?? 1,
                multiSheetPlan?.totalSheets ?? 1
              )}
              materialName={activePreset?.name || 'خامة مخصصة'}
              materialThicknessMm={activePreset?.thickness ?? 3}
              cutSpeedMmPerSec={activePreset?.speed ?? 18}
              scoreSpeedMmPerSec={activePreset?.scoreSpeed ?? 90}
              sharedCommonLineSavedMm={
                (lastDxfOptStats?.commonLineLengthSavedMm ?? 0) +
                (memoizedGeometryCognitionReport?.sharedCollinearKerfLengthMm ?? 0)
              }
              onInsertKerfCard={handleInsertKerfCalibrationCard}
              onDownloadHtml={(filename, content) => handleDownloadTextFile(filename, content)}
              onNotify={(msg) => showWorkspaceToast(msg, 'info')}
              onClose={() => setQuoteModalOpen(false)}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            visible={commandPaletteOpen}
            items={commandPaletteItems}
            onClose={() => setCommandPaletteOpen(false)}
          />
        </Suspense>
      )}

      {fullBackupModalOpen && (
        <Suspense fallback={<ModalLoadingFallback label="جارٍ تحميل النسخ الاحتياطي..." />}>
          <FullBackupModal
            open={fullBackupModalOpen}
            onClose={() => setFullBackupModalOpen(false)}
            onNotify={(msg, variant) =>
              showWorkspaceToast(msg, variant === 'error' ? 'error' : 'info')
            }
            onAfterRestore={({ reloadWorkspace, refreshArchive }) => {
              if (refreshArchive) {
                loadProgramArchiveItems()
                  .then((loaded) => setProgramArchiveItems(loaded))
                  .catch(() => {});
              }
              if (reloadWorkspace) {
                clearCrashRecoverySnapshot();
                window.location.reload();
              }
            }}
          />
        </Suspense>
      )}

      {projectsModalOpen && (
        <Suspense fallback={<ModalLoadingFallback label="جارٍ تحميل المشاريع وقوالب الألواح..." />}>
          <ProjectsAndTemplatesModal
            open={projectsModalOpen}
            onClose={() => setProjectsModalOpen(false)}
            currentSheetConfig={{
              sheetWidth: nestingConfig.sheetWidth,
              sheetHeight: nestingConfig.sheetHeight,
              sheetMargin: nestingConfig.sheetMargin,
              partSpacing: nestingConfig.partSpacing,
            }}
            getCurrentWorkspacePayload={() =>
              latestWorkspaceStateRef.current as unknown as Record<string, unknown>
            }
            onLoadProject={(proj: SavedProjectRecord) => {
              try {
                localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(proj.workspacePayload));
                clearCrashRecoverySnapshot();
                window.location.reload();
              } catch {
                showWorkspaceToast('تعذّر فتح المشروع المختار.', 'error');
              }
            }}
            onCreateBlankProject={() => {
              try {
                const blank = {
                  ...latestWorkspaceStateRef.current,
                  canvasItems: [],
                  selectedItemId: null,
                  updatedAt: Date.now(),
                };
                localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(blank));
                clearCrashRecoverySnapshot();
                window.location.reload();
              } catch {
                showWorkspaceToast('تعذّر إنشاء لوح جديد.', 'error');
              }
            }}
            onApplySheetTemplate={(tpl: SheetTemplateRecord) => {
              setNestingConfig((prev) => {
                const next = {
                  ...prev,
                  sheetWidth: tpl.sheetWidth,
                  sheetHeight: tpl.sheetHeight,
                  sheetMargin: tpl.sheetMargin,
                  partSpacing: tpl.partSpacing,
                };
                try {
                  localStorage.setItem('axislab_nesting_config_v1', JSON.stringify(next));
                } catch {
                  // Ignore storage errors
                }
                return next;
              });
            }}
            onNotify={(msg, variant) => showWorkspaceToast(msg, variant || 'info')}
          />
        </Suspense>
      )}

      <CrashRecoveryBanner
        snapshot={recoverySnapshot}
        onRestore={(snap) => {
          try {
            localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(snap.payload));
            clearCrashRecoverySnapshot();
            setRecoverySnapshot(null);
            window.location.reload();
          } catch {
            showWorkspaceToast('تعذّرت استعادة الجلسة السابقة.', 'error');
          }
        }}
        onDismiss={() => {
          clearCrashRecoverySnapshot();
          setRecoverySnapshot(null);
        }}
      />

      <CadWorkshopTooltipLayer />
    </div>
  );
}
