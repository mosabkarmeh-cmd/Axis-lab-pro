import React, { useState, useMemo, useRef, useEffect } from 'react';
import { ToolParam } from '../engines/AxisLab_CategoryRegistry_Final_3D';
import {
  TopperAndHoopEngine,
  FontAutoScaler,
  ImageToVectorEngine,
  BoxMakerEngine,
  registerPotraceEngine,
} from '../engines/AxisLab_AllEngines';
import { buildSideWallPegLockPlan } from '../engines/AxisLab_PegLockEngine';
import { buildBoxHingePlan } from '../engines/AxisLab_BoxHingeEngine';
import {
  IslamicPatternsEngine,
  PatternLibrary,
  resolvePatternType,
  modelToEngineOutput,
  normalizePatternDensity,
  computeLatticeGridCounts,
} from '../engines/AxisLab_IslamicPatternsEngine';
import { MaterialPreset } from './MaterialLibraryPanel';
import { parseExternalDxfContent } from '../engines/AxisLab_DxfImporter';

interface DynamicParamsFormProps {
  toolName: string;
  engineName: string;
  paramsSchema: ToolParam[];
  values: Record<string, any>;
  onChange: (id: string, value: any) => void;
  onGenerate: () => void;
  onResetDefaults: () => void;
  autoGenerate: boolean;
  onToggleAutoGenerate: (val: boolean) => void;
  materialPresets: MaterialPreset[];
  activePreset: MaterialPreset | null;
  onSelectPreset: (preset: MaterialPreset) => void;
  onOpenMaterialLibrary: () => void;
  onTraceImageToCanvas?: (file: File, tracedSvg?: string, customThreshold?: number) => void;
  onOpenBox3DPreview?: () => void;
  onOpenBoxAssemblyGuide?: () => void;
}

type FontCategoryFilterId =
  | 'all'
  | 'ruqaa'
  | 'kufi'
  | 'hand'
  | 'decorative'
  | 'naskh'
  | 'modern'
  | 'script'
  | 'serif'
  | 'stencil';

const FONT_CATEGORY_FILTERS: { id: FontCategoryFilterId; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'ruqaa', label: 'رقعة وديواني' },
  { id: 'kufi', label: 'كوفي' },
  { id: 'hand', label: 'رسم يدوي' },
  { id: 'decorative', label: 'زخرفي' },
  { id: 'naskh', label: 'نسخ وثلث' },
  { id: 'modern', label: 'عصري لليزر' },
  { id: 'script', label: 'زفاف وسكريبت' },
  { id: 'serif', label: 'ملكي وأرقام' },
  { id: 'stencil', label: 'ستنسل ولافتات' },
];

export const DynamicParamsForm: React.FC<DynamicParamsFormProps> = React.memo(({
  toolName,
  engineName,
  paramsSchema,
  values,
  onChange,
  onGenerate,
  onResetDefaults,
  autoGenerate,
  onToggleAutoGenerate,
  materialPresets,
  activePreset,
  onSelectPreset,
  onOpenMaterialLibrary,
  onTraceImageToCanvas,
  onOpenBox3DPreview,
  onOpenBoxAssemblyGuide,
}) => {
  const [fontCategoryFilter, setFontCategoryFilter] = useState<FontCategoryFilterId>('all');
  const [fontSearchQuery, setFontSearchQuery] = useState<string>('');
  const [previewFontTick, setPreviewFontTick] = useState<number>(0);
  const [patternPreviewMode, setPatternPreviewMode] = useState<'unit' | 'panel'>('unit');
  const [patternPreviewCollapsed, setPatternPreviewCollapsed] = useState<boolean>(false);
  const [lockDimAspect, setLockDimAspect] = useState<boolean>(false);
  const [materialMenuOpen, setMaterialMenuOpen] = useState<boolean>(false);
  const [dimsMenuOpen, setDimsMenuOpen] = useState<boolean>(true);
  const [coreParamsMenuOpen, setCoreParamsMenuOpen] = useState<boolean>(true);
  const [advancedParamsMenuOpen, setAdvancedParamsMenuOpen] = useState<boolean>(false);
  const [activeParamGroupId, setActiveParamGroupId] = useState<'all' | 'core' | 'advanced'>('all');
  const [isTracingImage, setIsTracingImage] = useState<boolean>(false);
  const [autoTraceOnImport, setAutoTraceOnImport] = useState<boolean>(true);
  const [preTraceThreshold, setPreTraceThreshold] = useState<number>(
    Number(values.threshold ?? 128)
  );
  const [useAutoOtsuPreTrace, setUseAutoOtsuPreTrace] = useState<boolean>(false);
  const [joineryCalibratorOpen, setJoineryCalibratorOpen] = useState<boolean>(true);
  const [pegLockPanelOpen, setPegLockPanelOpen] = useState<boolean>(true);
  const [hingePanelOpen, setHingePanelOpen] = useState<boolean>(true);
  const quickTraceFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!values.font || typeof document === 'undefined' || !(document as any).fonts?.load) return;
    let cancelled = false;
    const spec = TopperAndHoopEngine.resolveFontSpec(String(values.font));
    const sample = String(
      values.text || values.line2 || values.nameText || values.numberText || 'مبروك التخرج Axis Lab 2026'
    );
    (document as any).fonts
      .load(`${spec.style} ${spec.weight} 36px ${spec.familyCss}`, `${sample} Axis Lab 2026`)
      .then(() => {
        if (!cancelled) setPreviewFontTick((t) => t + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [values.font, values.text, values.line2, values.nameText, values.numberText]);

  const isIslamicPatternSelected =
    engineName === 'AxisLab_IslamicPatternsEngine' || values.patternType !== undefined;

  const hasWidthParam = useMemo(() => paramsSchema.some((p) => p.id === 'width'), [paramsSchema]);
  const hasHeightParam = useMemo(() => paramsSchema.some((p) => p.id === 'height'), [paramsSchema]);
  const hasDepthParam = useMemo(() => paramsSchema.some((p) => p.id === 'depth'), [paramsSchema]);
  const hasDiameterParam = useMemo(() => paramsSchema.some((p) => p.id === 'diameter'), [paramsSchema]);
  const hasBoxJoineryTolerance = useMemo(
    () => paramsSchema.some((p) => p.id === 'jointClearance' || p.id === 'kerfCompensationPercent'),
    [paramsSchema]
  );
  const hasSideWallPegLockParams = useMemo(
    () => paramsSchema.some((p) => p.id === 'sideWallPegLocks'),
    [paramsSchema]
  );
  const hasBoxHingeParams = useMemo(
    () => paramsSchema.some((p) => p.id === 'hingeType'),
    [paramsSchema]
  );

  const joineryMetrics = useMemo(() => {
    if (!hasBoxJoineryTolerance) return null;
    const rawKerf =
      values.kerf !== undefined && values.kerf !== '' ? Number(values.kerf) : 0.15;
    const rawThickness =
      values.thickness !== undefined && values.thickness !== '' ? Number(values.thickness) : 3;
    return BoxMakerEngine.resolveJoineryTolerance(
      Number.isFinite(rawKerf) ? rawKerf : 0.15,
      Number.isFinite(rawThickness) ? rawThickness : 3,
      {
        fitTolerance: values.fitTolerance,
        jointClearance:
          values.jointClearance !== undefined && values.jointClearance !== ''
            ? Number(values.jointClearance)
            : 0,
        kerfCompensationPercent:
          values.kerfCompensationPercent !== undefined && values.kerfCompensationPercent !== ''
            ? Number(values.kerfCompensationPercent)
            : 100,
        fingerDepthAllowance:
          values.fingerDepthAllowance !== undefined && values.fingerDepthAllowance !== ''
            ? Number(values.fingerDepthAllowance)
            : 0,
      }
    );
  }, [
    hasBoxJoineryTolerance,
    values.kerf,
    values.thickness,
    values.fitTolerance,
    values.jointClearance,
    values.kerfCompensationPercent,
    values.fingerDepthAllowance,
  ]);

  const pegLockPlanPreview = useMemo(() => {
    if (!hasSideWallPegLockParams) return null;
    const w = Math.max(30, Number(values.width ?? 150) || 150);
    const d = Math.max(30, Number(values.depth ?? 100) || 100);
    const h = Math.max(25, Number(values.height ?? 80) || 80);
    const t = Math.max(1, Number(values.thickness ?? 3) || 3);
    const tabW = Math.max(5, Number(values.tabWidth ?? 15) || 15);
    const fingerMode = BoxMakerEngine.parseCombFingerMode(values.fingerMode);
    const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, h - 2 * t), t, fingerMode, tabW);
    const effKerf = joineryMetrics ? joineryMetrics.effectiveKerfOffsetMm : Number(values.kerf ?? 0.15) || 0.15;
    return buildSideWallPegLockPlan(w, d, h, t, tabsH, effKerf, {
      sideWallPegLocks: values.sideWallPegLocks,
      pegLockStyle: values.pegLockStyle,
      pegProtrusionMm: values.pegProtrusionMm,
      pegClearance: values.pegClearance,
      pegSpareCount: values.pegSpareCount,
    });
  }, [
    hasSideWallPegLockParams,
    values.width,
    values.depth,
    values.height,
    values.thickness,
    values.tabWidth,
    values.fingerMode,
    values.kerf,
    values.sideWallPegLocks,
    values.pegLockStyle,
    values.pegProtrusionMm,
    values.pegClearance,
    values.pegSpareCount,
    joineryMetrics,
  ]);

  const boxIsClosedPreview = useMemo(() => {
    const raw = values.isClosed;
    if (typeof raw === 'boolean') return raw;
    const s = String(raw ?? 'مغلق');
    if (s.includes('مفتوح') || s.toLowerCase().includes('open') || s.includes('5')) return false;
    return true;
  }, [values.isClosed]);

  const hingePlanPreview = useMemo(() => {
    if (!hasBoxHingeParams) return null;
    const w = Math.max(30, Number(values.width ?? 150) || 150);
    const d = Math.max(30, Number(values.depth ?? 100) || 100);
    const h = Math.max(25, Number(values.height ?? 80) || 80);
    const t = Math.max(1, Number(values.thickness ?? 3) || 3);
    const effKerf = joineryMetrics ? joineryMetrics.effectiveKerfOffsetMm : Number(values.kerf ?? 0.15) || 0.15;
    return buildBoxHingePlan(w, d, h, t, effKerf, boxIsClosedPreview, {
      hingeType: values.hingeType,
      livingHingePattern: values.livingHingePattern,
      hingeBendRadiusMm: values.hingeBendRadiusMm,
      hingeKerfPitchMm: values.hingeKerfPitchMm,
      hingeBridgeMm: values.hingeBridgeMm,
      pinHingeStyle: values.pinHingeStyle,
      pinHingeCount: values.pinHingeCount,
      pinDiameterMm: values.pinDiameterMm,
      pinClearanceMm: values.pinClearanceMm,
      lidThumbNotch: values.lidThumbNotch,
    });
  }, [
    hasBoxHingeParams,
    boxIsClosedPreview,
    values.width,
    values.depth,
    values.height,
    values.thickness,
    values.kerf,
    values.hingeType,
    values.livingHingePattern,
    values.hingeBendRadiusMm,
    values.hingeKerfPitchMm,
    values.hingeBridgeMm,
    values.pinHingeStyle,
    values.pinHingeCount,
    values.pinDiameterMm,
    values.pinClearanceMm,
    values.lidThumbNotch,
    joineryMetrics,
  ]);

  const handleDynamicDimChange = (dimKey: 'width' | 'height' | 'depth' | 'diameter', rawVal: number | string) => {
    if (rawVal === '') {
      onChange(dimKey, '');
      return;
    }
    const numVal = typeof rawVal === 'number' ? rawVal : parseFloat(rawVal);
    if (Number.isNaN(numVal)) {
      onChange(dimKey, '');
      return;
    }
    const rounded = Math.round(numVal * 10) / 10;

    if (lockDimAspect && hasWidthParam && hasHeightParam && (dimKey === 'width' || dimKey === 'height') && rounded > 0) {
      const curW = Math.max(1, Number(values.width) || 100);
      const curH = Math.max(1, Number(values.height) || 100);
      const ratio = dimKey === 'width' ? rounded / curW : rounded / curH;
      const otherKey = dimKey === 'width' ? 'height' : 'width';
      const otherCur = dimKey === 'width' ? curH : curW;
      const otherRounded = Math.round(otherCur * ratio * 10) / 10;
      onChange(dimKey, rounded);
      onChange(otherKey, otherRounded);
      return;
    }

    onChange(dimKey, rounded);
  };

  const handleApplyQuickSizePreset = (w: number, h: number) => {
    if (hasDiameterParam && !hasWidthParam) {
      handleDynamicDimChange('diameter', w);
      return;
    }
    if (hasWidthParam) onChange('width', w);
    if (hasHeightParam) onChange('height', h);
  };

  const handleScaleAllDimensions = (factor: number) => {
    (['width', 'height', 'depth', 'diameter'] as const).forEach((key) => {
      const schemaParam = paramsSchema.find((p) => p.id === key);
      if (!schemaParam) return;
      const cur = Number(values[key] ?? schemaParam.val ?? 100);
      const next = Math.round(cur * factor);
      onChange(key, next);
    });
  };

  const handleSwapWidthHeight = () => {
    if (!hasWidthParam || !hasHeightParam) return;
    const curW = values.width;
    const curH = values.height;
    onChange('width', curH);
    onChange('height', curW);
  };

  const patternTypeParam = useMemo(
    () => paramsSchema.find((p) => p.id === 'patternType' && Array.isArray(p.options)),
    [paramsSchema]
  );

  const patternPreviewData = useMemo(() => {
    if (!isIslamicPatternSelected) return null;
    try {
      const rawPatternType = String(values.patternType || 'FloralKhatam');
      const resolvedType = resolvePatternType(rawPatternType);
      const webThickness = Math.max(0, Number(values.spacing ?? values.gap ?? 0) || 0);
      const unitWebThickness =
        values.unitWebThickness !== undefined && values.unitWebThickness !== ''
          ? Math.max(0, Number(values.unitWebThickness) || 0)
          : webThickness;
      const unitSize = Math.max(24, Math.min(90, Number(values.size ?? values.starSize ?? 56)));
      const patternDensity = normalizePatternDensity(values.patternDensity ?? values.density ?? 1.0);
      const safetyPadding = Math.max(0, Number(values.padding ?? values.safetyBuffer ?? 6));
      const baseMargin = Math.max(4, Number(values.margin ?? 12));
      const panelW = Math.max(80, Number(values.width ?? values.diameter ?? 220));
      const panelH = Math.max(80, Number(values.height ?? values.diameter ?? 220));
      const frameShape = String(values.frameShape || 'Rectangle');

      const gridCounts = computeLatticeGridCounts(
        panelW,
        panelH,
        baseMargin + safetyPadding,
        unitSize,
        patternDensity
      );

      let previewModel;
      if (values.points !== undefined && values.patternType === undefined) {
        const pts = Math.max(6, Number(values.points) || 12);
        previewModel =
          patternPreviewMode === 'unit'
            ? IslamicPatternsEngine.drawComplexRosette(46, pts, undefined, webThickness)
            : IslamicPatternsEngine.applyJaliToPanel(
                { models: {} },
                IslamicPatternsEngine.drawComplexRosette(48, pts, undefined, webThickness),
                110,
                110,
                safetyPadding,
                baseMargin,
                webThickness,
                48,
                frameShape,
                undefined,
                patternDensity
              );
      } else if (patternPreviewMode === 'unit' && Math.abs(patternDensity - 1.0) < 0.03) {
        const builder = PatternLibrary[resolvedType] || PatternLibrary.FloralKhatam;
        previewModel = builder(unitSize, undefined, unitWebThickness);
      } else {
        previewModel = IslamicPatternsEngine.applyJaliToPanel(
          { models: {} },
          rawPatternType,
          120,
          120,
          safetyPadding,
          baseMargin * 0.65,
          webThickness,
          Math.min(52, unitSize * 0.85),
          frameShape,
          undefined,
          patternDensity
        );
      }

      const output = modelToEngineOutput(previewModel, 120, 120);
      return {
        svg: output.svg,
        partsCount: output.partsCount,
        cutPathLengthMm: output.cutPathLengthMm,
        resolvedType,
        rawPatternType,
        webThickness,
        unitWebThickness,
        safetyPadding,
        patternDensity,
        gridCounts,
        unitSize,
      };
    } catch {
      return null;
    }
  }, [
    isIslamicPatternSelected,
    patternPreviewMode,
    values.patternType,
    values.spacing,
    values.gap,
    values.unitWebThickness,
    values.size,
    values.starSize,
    values.patternDensity,
    values.density,
    values.padding,
    values.safetyBuffer,
    values.margin,
    values.width,
    values.height,
    values.diameter,
    values.frameShape,
    values.points,
  ]);

  const handleFileChange = (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const isDxf = id === 'dxfFile' || file.name.toLowerCase().endsWith('.dxf');
    if (isDxf) {
      file
        .text()
        .then((rawDxf) => {
          const parsed = parseExternalDxfContent(rawDxf, file.name);
          onChange(id, {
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
          });
        })
        .catch(() => {});
      return;
    }

    const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

    const processDataUrl = (dataUrl: string, svgText?: string) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const naturalW = img.naturalWidth || img.width || 200;
        const naturalH = img.naturalHeight || img.height || 200;
        const aspectRatio = naturalW / Math.max(1, naturalH);
        const maxGrid = 220;
        const gridW =
          aspectRatio >= 1
            ? maxGrid
            : Math.max(24, Math.min(maxGrid, Math.round(maxGrid * aspectRatio)));
        const gridH =
          aspectRatio >= 1
            ? Math.max(24, Math.min(maxGrid, Math.round(maxGrid / aspectRatio)))
            : maxGrid;

        const canvas = document.createElement('canvas');
        canvas.width = gridW;
        canvas.height = gridH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          onChange(id, {
            name: file.name,
            dataUrl,
            svgText,
            naturalW,
            naturalH,
            aspectRatio,
            updatedAt: Date.now(),
          });
          return;
        }

        ctx.clearRect(0, 0, gridW, gridH);
        ctx.drawImage(img, 0, 0, gridW, gridH);
        const rgba = ctx.getImageData(0, 0, gridW, gridH).data;
        const totalPixels = gridW * gridH;
        const luma = new Array<number>(totalPixels);
        const alpha = new Array<number>(totalPixels);

        for (let i = 0; i < totalPixels; i++) {
          const idx = i * 4;
          const r = rgba[idx];
          const g = rgba[idx + 1];
          const b = rgba[idx + 2];
          const a = rgba[idx + 3];
          alpha[i] = a;
          const aNorm = a / 255;
          const rBlended = r * aNorm + 255 * (1 - aNorm);
          const gBlended = g * aNorm + 255 * (1 - aNorm);
          const bBlended = b * aNorm + 255 * (1 - aNorm);
          luma[i] = Math.round(0.299 * rBlended + 0.587 * gBlended + 0.114 * bBlended);
        }

        const visionAnalysis = ImageToVectorEngine.analyzeImageVisionProfile(
          luma,
          alpha,
          gridW,
          gridH
        );
        const otsuThreshold = visionAnalysis.otsuThreshold;
        const appliedThreshold = useAutoOtsuPreTrace ? otsuThreshold : preTraceThreshold;

        let previewUrl = dataUrl;
        try {
          previewUrl = canvas.toDataURL('image/png');
        } catch {
          // keep original dataUrl if canvas export fails
        }

        if ('threshold' in values || engineName === 'AxisLab_ImageToVectorEngine') {
          onChange('threshold', appliedThreshold);
        }

        onChange(id, {
          name: file.name,
          dataUrl: previewUrl,
          svgText,
          gridW,
          gridH,
          naturalW,
          naturalH,
          aspectRatio,
          luma,
          alpha,
          otsuThreshold,
          appliedThreshold,
          visionProfile: visionAnalysis.visionProfile,
          visionProfileLabel: visionAnalysis.visionProfileLabel,
          isDarkBackground: visionAnalysis.isDarkBackground,
          recommendedMode: visionAnalysis.recommendedMode,
          updatedAt: Date.now(),
        });

        if (autoTraceOnImport && !isSvg) {
          if (engineName !== 'AxisLab_ImageToVectorEngine' && onTraceImageToCanvas) {
            onTraceImageToCanvas(file, undefined, appliedThreshold);
          } else {
            setTimeout(() => onGenerate(), 35);
          }
        }
      };
      img.onerror = () => {
        onChange(id, {
          name: file.name,
          dataUrl,
          svgText,
          updatedAt: Date.now(),
        });
      };
      img.src = dataUrl;
    };

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = (ev.target?.result as string) || '';
      if (isSvg) {
        file
          .text()
          .then((txt) => processDataUrl(dataUrl, txt))
          .catch(() => processDataUrl(dataUrl));
      } else {
        processDataUrl(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const ADVANCED_PARAM_IDS = useMemo(
    () =>
      new Set([
        'thickness',
        'kerf',
        'padding',
        'safetyBuffer',
        'margin',
        'spacing',
        'gap',
        'unitWebThickness',
        'tabWidth',
        'clearance',
        'holeDiameter',
        'cornerRadius',
      ]),
    []
  );

  const { coreParams, advancedParams } = useMemo(() => {
    const core: ToolParam[] = [];
    const adv: ToolParam[] = [];
    const shapeKind = values.shapeKind !== undefined ? String(values.shapeKind) : '';
    const cornerAccent = values.cornerAccent !== undefined ? String(values.cornerAccent) : '';
    const holeCountVal = values.holeCount !== undefined ? String(values.holeCount) : '';
    const shapeTypeVal = values.shapeType !== undefined ? String(values.shapeType) : '';

    const adaptParam = (p: ToolParam): ToolParam | null => {
      // ParametricBasicShapes contextual rules tied to actual shape geometry
      if (shapeKind) {
        const isStar = shapeKind.includes('نجمة') || shapeKind.includes('Star');
        const isCrescent = shapeKind.includes('هلال') || shapeKind.includes('Crescent');
        const isScallop = shapeKind.includes('وردة') || shapeKind.includes('Scallop');
        const isPoly = shapeKind.includes('مضلع') || shapeKind.includes('Polygon');
        const isCrown = shapeKind.includes('تاج') || shapeKind.includes('Crown');
        const isTicket = shapeKind.includes('تذكرة') || shapeKind.includes('Ticket');

        if (p.id === 'pointsOrLobes') {
          if (!isStar && !isScallop && !isPoly && !isCrown) return null;
          if (isStar) return { ...p, label: 'عدد رؤوس النجمة (3-24)' };
          if (isScallop) return { ...p, label: 'عدد بتلات الوردة (6-24)' };
          if (isPoly) return { ...p, label: 'عدد أضلاع المضلع (3-24)' };
          if (isCrown) return { ...p, label: 'عدد قمم التاج (3-7)' };
        }
        if (p.id === 'innerRatio') {
          if (!isStar && !isCrescent && !isScallop) return null;
          if (isStar) return { ...p, label: 'عمق زوايا النجمة الداخلية' };
          if (isCrescent) return { ...p, label: 'نسبة سُمك وتجويف الهلال' };
          if (isScallop) return { ...p, label: 'عمق تموّج بتلات الوردة' };
        }
        if (p.id === 'cornerRadius' && !isTicket) return null;
      }

      // DecorativeFrameBorder contextual rules
      if (cornerAccent && p.id === 'accentCount') {
        const isStars = cornerAccent.includes('نجمات') || cornerAccent.includes('Stars');
        const isCircles = cornerAccent.includes('ثقوب') || cornerAccent.includes('Circles');
        if (!isStars && !isCircles) return null;
        return {
          ...p,
          label: isStars ? 'عدد النجمات المفرغة حول الإطار (4-24)' : 'عدد الثقوب الدائرية حول الإطار (4-24)',
        };
      }

      // Hide hole diameter when holes are disabled
      if (p.id === 'holeDiameter' && holeCountVal && (holeCountVal.includes('بدون') || holeCountVal.includes('None'))) {
        return null;
      }

      // Hide height for pure circle tags where diameter/width drives both axes
      if (p.id === 'height' && shapeTypeVal === 'circle') return null;

      // Hide stick controls when stick is disabled
      if (
        (p.id === 'stickLength' || p.id === 'stickWidth' || p.id === 'stickEndType' || p.id === 'stickCount') &&
        (values.addStick === 'لا' || values.addStick === false)
      ) {
        return null;
      }

      return p;
    };

    const visibleSchema = paramsSchema.map(adaptParam).filter((p): p is ToolParam => p !== null);
    visibleSchema.forEach((p, idx) => {
      if (ADVANCED_PARAM_IDS.has(p.id) || (core.length >= 4 && idx >= 4)) {
        adv.push(p);
      } else {
        core.push(p);
      }
    });
    if (core.length === 0 && adv.length > 0) {
      return { coreParams: adv.slice(0, 4), advancedParams: adv.slice(4) };
    }
    return { coreParams: core, advancedParams: adv };
  }, [paramsSchema, ADVANCED_PARAM_IDS, values.shapeKind, values.cornerAccent, values.holeCount, values.shapeType, values.addStick]);

  const handleQuickTraceFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsTracingImage(true);
    try {
      const dataUrl: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve((ev.target?.result as string) || '');
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });

      const payload = await ImageToVectorEngine.sampleImageFileToTracerPayload(file, 220);
      const effectiveThreshold = useAutoOtsuPreTrace
        ? payload.otsuThreshold || 128
        : preTraceThreshold;

      let tracedSvg: string | undefined;
      if (Array.isArray(payload.luma) && payload.gridW > 4 && payload.gridH > 4) {
        const wMm = Math.max(40, Number(values.width) || 180);
        const hMm = Math.max(20, Math.round((wMm / (payload.aspectRatio || 1)) * 10) / 10);
        const { PotraceVectorEngine } = await import('../engines/AxisLab_PotraceEngine');
        registerPotraceEngine(PotraceVectorEngine);
        const potraceResult = PotraceVectorEngine.traceLuminanceGrid(
          payload.luma,
          payload.gridW,
          payload.gridH,
          {
            threshold: effectiveThreshold,
            turdSize: Number(values.turdSize ?? 2),
            alphaMax: 1.0,
            optCurve: true,
            optTolerance: 0.2,
            blackOnWhite: true,
            widthMm: wMm,
            heightMm: hMm,
          }
        );
        if (potraceResult.allPaths.length > 0) {
          const halfW = Number((wMm / 2).toFixed(2));
          const halfH = Number((hMm / 2).toFixed(2));
          const outerEl = potraceResult.compoundOuterD
            ? `<path d="${potraceResult.compoundOuterD}" fill="#3b82f6" fill-opacity="0.06" fill-rule="evenodd" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" data-engine="potrace" />`
            : '';
          const innerEl = potraceResult.compoundInnerD
            ? `<path d="${potraceResult.compoundInnerD}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" data-engine="potrace" />`
            : '';
          tracedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-halfW - 4} ${-halfH - 4} ${wMm + 8} ${hMm + 8}" width="${wMm + 8}mm" height="${hMm + 8}mm">${outerEl}${innerEl}</svg>`;
        }
      }

      if (!tracedSvg && dataUrl) {
        // @ts-ignore
        const imageTracerMod = await import('imagetracerjs');
        const ImageTracer = imageTracerMod?.default ?? imageTracerMod;
        if (ImageTracer && typeof ImageTracer.imageToSVG === 'function') {
          tracedSvg = await new Promise<string | undefined>((resolve) => {
            try {
              ImageTracer.imageToSVG(
                dataUrl,
                (svgStr: string) => resolve(svgStr),
                {
                  ltres: 1,
                  qtres: 1,
                  pathomit: Number(values.turdSize ?? 3),
                  numberofcolors: 2,
                  strokewidth: 1,
                }
              );
            } catch {
              resolve(undefined);
            }
          });
        }
      }

      onChange('threshold', effectiveThreshold);

      if (onTraceImageToCanvas && autoTraceOnImport) {
        onTraceImageToCanvas(file, tracedSvg, effectiveThreshold);
      } else {
        onChange('imageFile', {
          name: payload.fileName || file.name,
          dataUrl: payload.dataUrl,
          gridW: payload.gridW,
          gridH: payload.gridH,
          luma: payload.luma,
          alpha: payload.alpha,
          otsuThreshold: payload.otsuThreshold,
          appliedThreshold: effectiveThreshold,
          tracedSvg,
          updatedAt: Date.now(),
        });
        if (autoTraceOnImport) {
          setTimeout(() => onGenerate(), 30);
        }
      }
    } catch {
      // Ignore canceled or unreadable image
    } finally {
      setIsTracingImage(false);
      e.target.value = '';
    }
  };

  const handlePreTraceThresholdUpdate = (val: number) => {
    const clamped = Math.max(10, Math.min(245, Math.round(val)));
    setPreTraceThreshold(clamped);
    setUseAutoOtsuPreTrace(false);
    if ('threshold' in values || engineName === 'AxisLab_ImageToVectorEngine') {
      onChange('threshold', clamped);
    }
  };

  const handleTriggerTraceAction = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (engineName === 'AxisLab_ImageToVectorEngine' && values.imageFile?.luma) {
      const effectiveThreshold = useAutoOtsuPreTrace
        ? values.imageFile.otsuThreshold || preTraceThreshold
        : preTraceThreshold;
      onChange('threshold', effectiveThreshold);
      setTimeout(() => onGenerate(), 20);
    } else {
      quickTraceFileInputRef.current?.click();
    }
  };

  const allExpanded =
    materialMenuOpen && dimsMenuOpen && coreParamsMenuOpen && advancedParamsMenuOpen && !patternPreviewCollapsed;

  const handleToggleAllMenus = () => {
    const nextState = !allExpanded;
    setMaterialMenuOpen(nextState);
    setDimsMenuOpen(nextState);
    setCoreParamsMenuOpen(nextState);
    setAdvancedParamsMenuOpen(nextState);
    setPatternPreviewCollapsed(!nextState);
  };

  return (
    <aside className="bg-[#0E131B] border-r border-[#212C3D] flex flex-col h-full overflow-hidden select-none">
      <input
        ref={quickTraceFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/bmp"
        onChange={handleQuickTraceFileSelect}
        className="hidden"
      />
      {/* Precision Engineering Inspector Header */}
      <div className="px-3.5 py-2.5 border-b border-[#212C3D] bg-[#0A0E15] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded bg-[#141B26] border border-[#2C3A50] flex items-center justify-center text-[#D98A54] text-xs shrink-0">
            <i className="fa-solid fa-sliders"></i>
          </span>
          <div className="min-w-0">
            <h2
              dir="auto"
              title={toolName}
              className="text-[12.5px] font-semibold text-[#F1F5F9] truncate font-display leading-snug text-right"
            >
              {toolName}
            </h2>
            <div className="flex items-center gap-1.5 text-[10px] text-[#64748B] font-mono tabular-nums mt-0.5 whitespace-nowrap overflow-hidden">
              <span className="text-[#38BDF8] truncate min-w-0">
                {engineName.replace('AxisLab_', '').replace('Engine', '')}
              </span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="shrink-0">{paramsSchema.length} متغير</span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="text-[#9BA8BC] shrink-0 font-sans">مباشر</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onResetDefaults();
          }}
          className="w-7 h-7 rounded bg-[#141B26] hover:bg-[#1B2433] text-[#9BA8BC] hover:text-[#F1F5F9] border border-[#212C3D] hover:border-[#324158] text-[10px] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          title="إعادة ضبط القيم الافتراضية"
          aria-label="إعادة ضبط القيم الافتراضية"
        >
          <i className="fa-solid fa-rotate-left"></i>
        </button>
      </div>

      {/* Scrollable Hairline-Separated Engineering Accordions */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#212C3D]">
        {/* 1. Collapsible Material Preset Calibration Section */}
        <div className="bg-[#0E131B]">
          <button
            type="button"
            onClick={() => setMaterialMenuOpen((prev) => !prev)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#141B26] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <i className="fa-solid fa-layer-group text-[#D98A54] text-[11px] shrink-0"></i>
              <span className="text-[11.5px] font-semibold text-[#F1F5F9] truncate">الخامة ومعايرة الليزر</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {activePreset && (
                <span dir="ltr" className="text-[10px] font-mono tabular-nums text-[#38BDF8] truncate max-w-[130px]">
                  {activePreset.thickness}mm · K:{activePreset.kerf}
                </span>
              )}
              <i
                className={`fa-solid fa-chevron-down text-[9px] text-[#64748B] transition-transform duration-150 ${
                  materialMenuOpen ? 'rotate-180 text-[#D98A54]' : ''
                }`}
              ></i>
            </div>
          </button>

          {materialMenuOpen && (
            <div className="px-3.5 pb-3 pt-2 border-t border-[#212C3D]/70 space-y-2.5 bg-[#0A0E15]/60">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] text-[#9BA8BC]">ربط السماكة والكيرف بالخامة</span>
                <button
                  type="button"
                  onClick={onOpenMaterialLibrary}
                  className="text-[10.5px] text-[#38BDF8] hover:text-[#7DD3FC] font-medium cursor-pointer"
                >
                  إدارة المكتبة
                </button>
              </div>

              <select
                value={activePreset?.id || ''}
                onChange={(e) => {
                  const found = materialPresets.find((p) => p.id === e.target.value);
                  if (found) onSelectPreset(found);
                }}
                className="w-full bg-[#0A0E15] border border-[#212C3D] rounded px-2.5 py-1.5 text-[11.5px] text-[#F1F5F9] focus:outline-none focus:border-[#D98A54] cursor-pointer"
              >
                <option value="" disabled>
                  -- اختر خامة لتطبيق الكيرف والسماكة تلقائياً --
                </option>
                {materialPresets.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#0E131B] text-[#F1F5F9]">
                    {p.name} ({p.category} | Kerf: {p.kerf}mm | P:{p.power}% | S:{p.speed})
                  </option>
                ))}
              </select>

              {activePreset && (
                <div className="grid grid-cols-4 divide-x divide-x-reverse divide-[#212C3D] border border-[#212C3D] rounded bg-[#0E131B] text-center font-mono tabular-nums text-[10.5px]">
                  <div className="py-1.5 px-1">
                    <span className="text-[#64748B] block font-sans text-[9px] mb-0.5">السماكة</span>
                    <span className="text-[#F1F5F9] font-semibold">{activePreset.thickness}</span>
                    <span className="text-[#64748B] text-[8.5px] mr-0.5">mm</span>
                  </div>
                  <div className="py-1.5 px-1">
                    <span className="text-[#64748B] block font-sans text-[9px] mb-0.5">الكيرف</span>
                    <span className="text-[#D98A54] font-semibold">{activePreset.kerf}</span>
                    <span className="text-[#64748B] text-[8.5px] mr-0.5">mm</span>
                  </div>
                  <div className="py-1.5 px-1">
                    <span className="text-[#64748B] block font-sans text-[9px] mb-0.5">القوة</span>
                    <span className="text-rose-400 font-semibold">{activePreset.power}%</span>
                  </div>
                  <div className="py-1.5 px-1">
                    <span className="text-[#64748B] block font-sans text-[9px] mb-0.5">السرعة</span>
                    <span className="text-[#38BDF8] font-semibold">{activePreset.speed}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 1B. Collapsible Finger Joint Clearance & Kerf Compensation Calibrator (Box Generators) */}
        {hasBoxJoineryTolerance && joineryMetrics && (() => {
          const gap = joineryMetrics.predictedPhysicalGapMm;
          const hk = Number((joineryMetrics.effectiveKerfOffsetMm * 0.5).toFixed(4));
          const fitMeta =
            joineryMetrics.fitCategory === 'interference'
              ? {
                  label: 'تداخل ضاغط (Interference)',
                  badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
                  accentColor: '#fb7185',
                }
              : joineryMetrics.fitCategory === 'press'
              ? {
                  label: 'تثبيت محكم (Press Fit)',
                  badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
                  accentColor: '#fbbf24',
                }
              : joineryMetrics.fitCategory === 'snug'
              ? {
                  label: 'خلوص غراء (Snug Fit)',
                  badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
                  accentColor: '#34d399',
                }
              : {
                  label: 'تجميع انزلاقي (Easy Slip)',
                  badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
                  accentColor: '#38bdf8',
                };

          // Visual schematic offsets in SVG pixels (1mm -> 40px, clamped for crisp legibility)
          const pxPerMm = 36;
          const gapPx = Math.max(-10, Math.min(14, gap * pxPerMm));
          const kerfPx = Math.max(1.5, Math.min(9, joineryMetrics.baseKerfMm * 14));
          const slotLeft = 64;
          const slotWidth = 92;
          const slotRight = slotLeft + slotWidth;
          const tabLeft = slotLeft + gapPx * 0.5;
          const tabWidth = Math.max(46, slotWidth - gapPx);
          const tabRight = tabLeft + tabWidth;

          const applyJoineryPreset = (clearance: number, compPct = 100) => {
            onChange('fitTolerance', 'تخصيص دقيق للخلوص والكيرف (Custom Tolerance)');
            onChange('kerfCompensationPercent', compPct);
            onChange('jointClearance', clearance);
          };

          const hasFitToleranceParam = paramsSchema.some((p) => p.id === 'fitTolerance');

          return (
            <div className="bg-[#0E131B]">
              <button
                type="button"
                onClick={() => setJoineryCalibratorOpen((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#141B26] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <i className="fa-solid fa-ruler-combined text-[11px] shrink-0" style={{ color: fitMeta.accentColor }}></i>
                  <span className="text-[11.5px] font-semibold text-[#F1F5F9] truncate">
                    معايرة خلوص الأصابع والكيرف
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span dir="ltr" className="font-mono tabular-nums text-[10.5px] font-semibold" style={{ color: fitMeta.accentColor }}>
                    Δ {gap >= 0 ? `+${gap.toFixed(2)}` : gap.toFixed(2)}mm
                  </span>
                  <i
                    className={`fa-solid fa-chevron-down text-[9px] text-[#64748B] transition-transform duration-150 ${
                      joineryCalibratorOpen ? 'rotate-180 text-[#D98A54]' : ''
                    }`}
                  ></i>
                </div>
              </button>

              {joineryCalibratorOpen && (
                <div className="px-3.5 pb-3 pt-2 border-t border-[#212C3D]/70 bg-[#0A0E15]/60 space-y-2.5">
                  {/* Live Cross-Section Joint Clearance Metrology Schematic */}
                  <div className="rounded bg-[#070A0F] border border-[#212C3D] p-2">
                    <div className="flex items-center justify-between text-[10px] mb-1.5">
                      <span className="font-semibold" style={{ color: fitMeta.accentColor }}>
                        {fitMeta.label}
                      </span>
                      <span dir="ltr" className="font-mono tabular-nums text-[#9BA8BC]">
                        hk <strong className="text-[#38BDF8]">{hk >= 0 ? `+${hk}` : hk}</strong>
                        <span className="text-[#324158] mx-1">·</span>
                        D <strong className="text-[#D98A54]">{joineryMetrics.jointDepthMm.toFixed(2)}mm</strong>
                      </span>
                    </div>

                    <svg
                      viewBox="0 0 220 74"
                      className="w-full h-[74px] rounded bg-[#0A0E15] border border-[#212C3D]/80"
                    >
                      {/* Female Receiving Wall (bottom half) */}
                      <path
                        d={`M 12 36 L ${slotLeft} 36 L ${slotLeft} 64 L ${slotRight} 64 L ${slotRight} 36 L 208 36 L 208 70 L 12 70 Z`}
                        fill="#1e293b"
                        stroke="#64748b"
                        strokeWidth="1.2"
                      />
                      {/* Male Protruding Finger Tab (top half) */}
                      <path
                        d={`M 12 6 L 208 6 L 208 34 L ${tabRight} 34 L ${tabRight} 60 L ${tabLeft} 60 L ${tabLeft} 34 L 12 34 Z`}
                        fill="rgba(218, 139, 92, 0.28)"
                        stroke="#f3a87a"
                        strokeWidth="1.3"
                      />
                      {/* Laser Kerf Cut Indicators on Shoulders */}
                      <rect
                        x={slotLeft - kerfPx * 0.5}
                        y={36}
                        width={kerfPx}
                        height={28}
                        fill="rgba(244, 63, 94, 0.45)"
                      />
                      <rect
                        x={slotRight - kerfPx * 0.5}
                        y={36}
                        width={kerfPx}
                        height={28}
                        fill="rgba(244, 63, 94, 0.45)"
                      />
                      {/* Physical Gap or Interference Highlight */}
                      {gapPx > 0.4 ? (
                        <>
                          <rect
                            x={slotLeft}
                            y={36}
                            width={Math.max(1, tabLeft - slotLeft)}
                            height={24}
                            fill="rgba(56, 189, 248, 0.42)"
                          />
                          <rect
                            x={tabRight}
                            y={36}
                            width={Math.max(1, slotRight - tabRight)}
                            height={24}
                            fill="rgba(56, 189, 248, 0.42)"
                          />
                        </>
                      ) : gapPx < -0.4 ? (
                        <>
                          <rect
                            x={tabLeft}
                            y={36}
                            width={Math.max(1, slotLeft - tabLeft)}
                            height={24}
                            fill="rgba(251, 113, 133, 0.55)"
                          />
                          <rect
                            x={slotRight}
                            y={36}
                            width={Math.max(1, tabRight - slotRight)}
                            height={24}
                            fill="rgba(251, 113, 133, 0.55)"
                          />
                        </>
                      ) : null}

                      {/* Labels */}
                      <text x="110" y="23" textAnchor="middle" fill="#f8fafc" fontSize="8.5" fontFamily="monospace" fontWeight="700">
                        MALE TAB
                      </text>
                      <text x="36" y="56" textAnchor="middle" fill="#94a3b8" fontSize="7.5" fontFamily="monospace">
                        SLOT
                      </text>
                      <text x="184" y="56" textAnchor="middle" fill="#94a3b8" fontSize="7.5" fontFamily="monospace">
                        KERF {joineryMetrics.baseKerfMm.toFixed(2)}
                      </text>
                    </svg>
                  </div>

                  {/* Quick One-Click Fit Presets */}
                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { label: 'ضغط قوي', sub: '-0.04', val: -0.04 },
                      { label: 'صفري', sub: '0.00', val: 0 },
                      { label: 'غراء', sub: '+0.08', val: 0.08 },
                      { label: 'انزلاق', sub: '+0.20', val: 0.2 },
                    ].map((preset) => {
                      const isActive =
                        Math.abs(joineryMetrics.predictedPhysicalGapMm - preset.val) < 0.015 &&
                        joineryMetrics.kerfCompensationPercent === 100;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => applyJoineryPreset(preset.val, 100)}
                          className={`py-1 px-1 rounded-lg border text-center transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                              : 'bg-[#182130] border-slate-700/80 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <div className="text-[10px] font-bold leading-tight">{preset.label}</div>
                          <div className="text-[9px] font-mono opacity-80">{preset.sub}mm</div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Fine Micro-Calibration Sliders */}
                  <div className="space-y-2 pt-0.5">
                    {/* 1. Laser Kerf Width */}
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                        <span className="text-slate-300 font-semibold">عرض قطع الليزر (Kerf)</span>
                        <span className="font-mono text-rose-300 font-bold">
                          {joineryMetrics.baseKerfMm.toFixed(2)} mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.6}
                        step={0.01}
                        value={joineryMetrics.baseKerfMm}
                        onChange={(e) => onChange('kerf', Number(e.target.value))}
                        className="w-full h-1.5 accent-rose-400 cursor-pointer"
                      />
                    </div>

                    {/* 2. Kerf Compensation Scale % */}
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                        <span className="text-slate-300 font-semibold">نسبة تعويض الكيرف</span>
                        <span className="font-mono text-amber-300 font-bold">
                          {joineryMetrics.kerfCompensationPercent}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={150}
                        step={5}
                        value={joineryMetrics.kerfCompensationPercent}
                        onChange={(e) => onChange('kerfCompensationPercent', Number(e.target.value))}
                        className="w-full h-1.5 accent-amber-400 cursor-pointer"
                      />
                    </div>

                    {/* 3. Custom Finger Joint Clearance */}
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                        <span className="text-slate-300 font-semibold">خلوص تعشيق الأصابع (Clearance)</span>
                        <span className="font-mono text-sky-300 font-bold">
                          {joineryMetrics.totalTargetClearanceMm >= 0
                            ? `+${joineryMetrics.totalTargetClearanceMm.toFixed(2)}`
                            : joineryMetrics.totalTargetClearanceMm.toFixed(2)}{' '}
                          mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.25}
                        max={0.5}
                        step={0.01}
                        value={joineryMetrics.totalTargetClearanceMm}
                        onChange={(e) => {
                          if (hasFitToleranceParam) {
                            onChange('fitTolerance', 'تخصيص دقيق للخلوص والكيرف (Custom Tolerance)');
                          }
                          onChange('jointClearance', Number(e.target.value));
                        }}
                        className="w-full h-1.5 accent-sky-400 cursor-pointer"
                      />
                    </div>

                    {/* 4. Finger Depth Allowance */}
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                        <span className="text-slate-300 font-semibold">تفاوت عمق السن (Depth Allowance)</span>
                        <span className="font-mono text-emerald-300 font-bold">
                          {joineryMetrics.fingerDepthAllowanceMm >= 0
                            ? `+${joineryMetrics.fingerDepthAllowanceMm.toFixed(2)}`
                            : joineryMetrics.fingerDepthAllowanceMm.toFixed(2)}{' '}
                          mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.25}
                        max={0.35}
                        step={0.02}
                        value={joineryMetrics.fingerDepthAllowanceMm}
                        onChange={(e) => onChange('fingerDepthAllowance', Number(e.target.value))}
                        className="w-full h-1.5 accent-emerald-400 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* 1C. Collapsible Interlocking Side-Wall Peg Locks (Toolless Mechanical Retention) */}
        {hasSideWallPegLockParams && pegLockPlanPreview && (() => {
          const plan = pegLockPlanPreview;
          const modePresets = [
            { id: 'none', label: 'بدون', sub: '0', value: 'بدون أقفال وتدية (None)' },
            { id: 'single', label: '1/زاوية', sub: '4 أوتاد', value: 'قفل وتدي مركزي — 1 لكل زاوية (1 Peg/Corner)' },
            { id: 'dual', label: '2/زاوية', sub: '8 أوتاد', value: 'أقفال وتدية مزدوجة — 2 لكل زاوية (2 Pegs/Corner)' },
            { id: 'all', label: 'الكل', sub: 'كامل', value: 'قفل وتدي لكل إصبع جانبي (All Vertical Tabs)' },
          ];
          const stylePresets = [
            { id: 'wedge', label: 'إسفيني', value: 'وتد إسفيني مخروطي (Tapered Wedge Key)' },
            { id: 't_head', label: 'كتف T', value: 'وتد T مزدوج الكتف (T-Head Captive Pin)' },
            { id: 'flex_snap', label: 'مشقوق مرن', value: 'وتد قفل مشقوق مرن (Flex Snap-Retention Peg)' },
          ];

          return (
            <div className="bg-[#0E131B]">
              <button
                type="button"
                onClick={() => setPegLockPanelOpen((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#141B26] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <i
                    className="fa-solid fa-lock text-[11px] shrink-0"
                    style={{ color: plan.enabled ? '#38BDF8' : '#64748B' }}
                  ></i>
                  <span className="text-[11.5px] font-semibold text-[#F1F5F9] truncate">
                    أقفال الأوتاد الجانبية (بدون أدوات)
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    dir="ltr"
                    className={`font-mono tabular-nums text-[10.5px] font-semibold ${
                      plan.enabled ? 'text-[#38BDF8]' : 'text-[#64748B]'
                    }`}
                  >
                    {plan.enabled ? `${plan.totalRequiredPegs}+${plan.spareCount} PEGS` : 'OFF'}
                  </span>
                  <i
                    className={`fa-solid fa-chevron-down text-[9px] text-[#64748B] transition-transform duration-150 ${
                      pegLockPanelOpen ? 'rotate-180 text-[#D98A54]' : ''
                    }`}
                  ></i>
                </div>
              </button>

              {pegLockPanelOpen && (
                <div className="px-3.5 pb-3 pt-2 border-t border-[#212C3D]/70 bg-[#0A0E15]/60 space-y-2.5">
                  {/* Live Side-Wall Peg Lock Mechanical Retention Cross-Section Schematic */}
                  <div className="rounded bg-[#070A0F] border border-[#212C3D] p-2">
                    <div className="flex items-center justify-between text-[10px] mb-1.5">
                      <span className="font-semibold text-[#F1F5F9]">
                        {plan.enabled ? 'تثبيت ميكانيكي محكم بدون غراء' : 'الأقفال الوتدية غير مفعلة'}
                      </span>
                      <span dir="ltr" className="font-mono tabular-nums text-[#9BA8BC]">
                        {plan.enabled ? (
                          <>
                            SLOT <strong className="text-[#38BDF8]">{plan.slotWidthMm.toFixed(2)}×{plan.slotHeightMm.toFixed(1)}</strong>
                            <span className="text-[#324158] mx-1">·</span>
                            EXT <strong className="text-[#D98A54]">+{plan.extraExtensionMm.toFixed(1)}mm</strong>
                          </>
                        ) : (
                          'SELECT MODE'
                        )}
                      </span>
                    </div>

                    <svg
                      viewBox="0 0 220 72"
                      className="w-full h-[72px] rounded bg-[#0A0E15] border border-[#212C3D]/80"
                    >
                      {/* Mating Front/Back Wall Section */}
                      <rect x="78" y="6" width="22" height="60" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
                      {/* Extended Side-Wall Tenon Passing Through Wall */}
                      <rect
                        x="14"
                        y="22"
                        width={plan.enabled ? 148 : 86}
                        height="28"
                        fill="rgba(217, 138, 84, 0.28)"
                        stroke="#D98A54"
                        strokeWidth="1.25"
                      />
                      {/* Peg Mortise Slot inside Protruding Tenon */}
                      {plan.enabled && (
                        <rect
                          x="100"
                          y="27"
                          width="22"
                          height="18"
                          fill="#070A0F"
                          stroke="#38BDF8"
                          strokeWidth="1.15"
                        />
                      )}
                      {/* Inserted Locking Peg Wedge / T-Head / Flex Snap */}
                      {plan.enabled && (
                        plan.style === 'flex_snap' ? (
                          <path
                            d="M 102 10 L 120 10 L 120 18 L 116 18 L 116 54 L 119 57 L 114 63 L 112 63 L 112 30 L 110 30 L 110 63 L 108 63 L 103 57 L 106 54 L 106 18 L 102 18 Z"
                            fill="rgba(56, 189, 248, 0.34)"
                            stroke="#38BDF8"
                            strokeWidth="1.25"
                          />
                        ) : plan.style === 't_head' ? (
                          <path
                            d="M 99 9 L 123 9 L 123 17 L 117 17 L 117 57 L 113 64 L 109 64 L 105 57 L 105 17 L 99 17 Z"
                            fill="rgba(56, 189, 248, 0.34)"
                            stroke="#38BDF8"
                            strokeWidth="1.25"
                          />
                        ) : (
                          <path
                            d="M 101 9 L 121 9 L 121 17 L 118 17 L 115 63 L 107 63 L 104 17 L 101 17 Z"
                            fill="rgba(56, 189, 248, 0.34)"
                            stroke="#38BDF8"
                            strokeWidth="1.25"
                          />
                        )
                      )}
                      <text x="45" y="39" textAnchor="middle" fill="#F1F5F9" fontSize="7.5" fontFamily="monospace" fontWeight="700">
                        SIDE TENON
                      </text>
                      <text x="89" y="17" textAnchor="middle" fill="#94a3b8" fontSize="6.5" fontFamily="monospace">
                        WALL
                      </text>
                      <text x="184" y="38" textAnchor="middle" fill={plan.enabled ? '#38BDF8' : '#64748B'} fontSize="7.5" fontFamily="monospace" fontWeight="700">
                        {plan.enabled ? 'LOCK PEG' : 'FLUSH'}
                      </text>
                    </svg>
                  </div>

                  {/* Quick Mode Selector (0 / 1 / 2 / All per corner) */}
                  <div className="grid grid-cols-4 gap-1">
                    {modePresets.map((preset) => {
                      const isActive = plan.mode === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onChange('sideWallPegLocks', preset.value)}
                          className={`py-1 px-1 rounded border text-center transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#F1F5F9]'
                              : 'bg-[#141B26] border-[#212C3D] text-[#9BA8BC] hover:border-[#324158] hover:text-[#F1F5F9]'
                          }`}
                        >
                          <div className="text-[10px] font-semibold leading-tight">{preset.label}</div>
                          <div className="text-[9px] font-mono tabular-nums opacity-75">{preset.sub}</div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Peg Profile & Micro-Tuning Controls (Shown when Enabled) */}
                  {plan.enabled && (
                    <div className="space-y-2 pt-0.5">
                      <div className="grid grid-cols-3 gap-1">
                        {stylePresets.map((sp) => {
                          const isActive = plan.style === sp.id;
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              onClick={() => onChange('pegLockStyle', sp.value)}
                              className={`py-1 px-1.5 rounded border text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
                                isActive
                                  ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                                  : 'bg-[#141B26] border-[#212C3D] text-[#9BA8BC] hover:border-[#324158]'
                              }`}
                            >
                              {sp.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-3 divide-x divide-x-reverse divide-[#212C3D] border border-[#212C3D] rounded bg-[#0E131B] text-center font-mono tabular-nums text-[10px]">
                        <div className="py-1 px-1">
                          <span className="text-[#64748B] block font-sans text-[8.5px]">طول الوتد</span>
                          <span className="text-[#F1F5F9] font-semibold">{plan.pegLengthMm.toFixed(1)}mm</span>
                        </div>
                        <div className="py-1 px-1">
                          <span className="text-[#64748B] block font-sans text-[8.5px]">جسر الطرف</span>
                          <span className="text-[#D98A54] font-semibold">{plan.tipBridgeMm.toFixed(1)}mm</span>
                        </div>
                        <div className="py-1 px-1">
                          <span className="text-[#64748B] block font-sans text-[8.5px]">إجمالي القص</span>
                          <span className="text-[#38BDF8] font-semibold">{plan.totalCutPegs}</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-[#9BA8BC] font-medium">بروز اللسان (Tenon Protrusion)</span>
                          <span dir="ltr" className="font-mono tabular-nums text-[#D98A54] font-semibold">
                            {plan.extraExtensionMm.toFixed(1)} mm
                          </span>
                        </div>
                        <input
                          type="range"
                          min={4}
                          max={14}
                          step={0.5}
                          value={Number(values.pegProtrusionMm ?? 6.5)}
                          onChange={(e) => onChange('pegProtrusionMm', Number(e.target.value))}
                          className="w-full h-1.5 accent-[#D98A54] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-[#9BA8BC] font-medium">خلوص فتحة الوتد (Slot Clearance)</span>
                          <span dir="ltr" className="font-mono tabular-nums text-[#38BDF8] font-semibold">
                            {plan.pegClearanceMm >= 0 ? `+${plan.pegClearanceMm.toFixed(2)}` : plan.pegClearanceMm.toFixed(2)} mm
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-0.15}
                          max={0.3}
                          step={0.02}
                          value={Number(values.pegClearance ?? 0.04)}
                          onChange={(e) => onChange('pegClearance', Number(e.target.value))}
                          className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* 1D. Collapsible Parametric Living Hinge & Pin Hinge Generator */}
        {hasBoxHingeParams && hingePlanPreview && (() => {
          const plan = hingePlanPreview;
          const hingeModes = [
            { id: 'none', label: 'بدون مفصلة', sub: 'قياسي', value: 'بدون مفصلة (Standard Lid)' },
            { id: 'living_hinge', label: 'مفصلة حية', sub: 'Kerf Bend', value: 'مفصلة حية مرنة بالليزر (Parametric Living Hinge)' },
            { id: 'pin_hinge', label: 'مفصلة مسمار', sub: 'Knuckle Pin', value: 'مفصلة محور ومسمار متعشقة (Parametric Pin Hinge)' },
          ];
          const livingPatterns = [
            { id: 'straight_stagger', label: 'متدرج', value: 'شقوق متدرجة كلاسيكية (Staggered Lattice)' },
            { id: 'wave_serpentine', label: 'موجي', value: 'موجة مرنة ناعمة (Serpentine S-Wave)' },
            { id: 'diamond_mesh', label: 'معيني', value: 'شبكة معينية عالية المرونة (Diamond Kerf Mesh)' },
            { id: 'double_relief', label: 'مزدوج', value: 'شقوق مزدوجة منخفضة الإجهاد (Double Relief)' },
          ];
          const pinStyles = [
            { id: 'knuckle_barrel', label: 'برميلية خلفية', value: 'مفصلة برميلية متعشقة خلفية (Multi-Knuckle Barrel)' },
            { id: 'integrated_ear', label: 'أذن جانبية', value: 'مفصلة أذن جانبية مدمجة (Integrated Side Ears)' },
            { id: 'hidden_barrel', label: 'مخفية داخلية', value: 'مفصلة مخفية داخلية (Internal Recessed Hinge)' },
          ];

          const safetyMeta =
            plan.flexSafetyRating === 'high_stress'
              ? { label: 'إجهاد مرتفع — وسّع R', color: '#fb7185' }
              : plan.flexSafetyRating === 'flexible'
              ? { label: 'مرونة عالية ناعمة', color: '#38BDF8' }
              : { label: 'انحناء آمن مثالي', color: '#34d399' };

          const headerStatus = !boxIsClosedPreview
            ? 'OPEN BOX'
            : plan.type === 'living_hinge'
            ? `LIVING · ${plan.kerfRowCount} ROWS`
            : plan.type === 'pin_hinge'
            ? `PIN ×${plan.hingeCount} · Ø${plan.pinDiameterMm}`
            : 'OFF';

          return (
            <div className="bg-[#0E131B]">
              <button
                type="button"
                onClick={() => setHingePanelOpen((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#141B26] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <i
                    className="fa-solid fa-door-open text-[11px] shrink-0"
                    style={{
                      color:
                        plan.type === 'living_hinge'
                          ? '#D98A54'
                          : plan.type === 'pin_hinge'
                          ? '#38BDF8'
                          : '#64748B',
                    }}
                  ></i>
                  <span className="text-[11.5px] font-semibold text-[#F1F5F9] truncate">
                    مولّد المفصلات الحية ومفصلات المسمار
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    dir="ltr"
                    className={`font-mono tabular-nums text-[10.5px] font-semibold ${
                      plan.type === 'living_hinge'
                        ? 'text-[#D98A54]'
                        : plan.type === 'pin_hinge'
                        ? 'text-[#38BDF8]'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {headerStatus}
                  </span>
                  <i
                    className={`fa-solid fa-chevron-down text-[9px] text-[#64748B] transition-transform duration-150 ${
                      hingePanelOpen ? 'rotate-180 text-[#D98A54]' : ''
                    }`}
                  ></i>
                </div>
              </button>

              {hingePanelOpen && (
                <div className="px-3.5 pb-3 pt-2 border-t border-[#212C3D]/70 bg-[#0A0E15]/60 space-y-2.5">
                  {!boxIsClosedPreview && (
                    <div className="rounded bg-[#141B26] border border-[#D98A54]/40 px-2.5 py-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[#F1F5F9]">
                        المفصلات تتطلب صندوقاً مغلقاً بغطاء (6 أوجه).
                      </span>
                      <button
                        type="button"
                        onClick={() => onChange('isClosed', 'مغلق (6 أوجه)')}
                        className="px-2 py-1 rounded bg-[#D98A54]/20 border border-[#D98A54] text-[#F1F5F9] text-[10px] font-semibold shrink-0 cursor-pointer hover:bg-[#D98A54]/30"
                      >
                        تفعيل الغطاء
                      </button>
                    </div>
                  )}

                  {/* Live Engineering Hinge Cross-Section & Kerf-Pattern Schematic */}
                  <div className="rounded bg-[#070A0F] border border-[#212C3D] p-2">
                    <div className="flex items-center justify-between text-[10px] mb-1.5">
                      <span
                        className="font-semibold"
                        style={{
                          color:
                            plan.type === 'living_hinge'
                              ? safetyMeta.color
                              : plan.type === 'pin_hinge'
                              ? '#38BDF8'
                              : '#9BA8BC',
                        }}
                      >
                        {plan.type === 'living_hinge'
                          ? safetyMeta.label
                          : plan.type === 'pin_hinge'
                          ? 'مفصلة محور ومسمار جاهزة للقص بالليزر'
                          : 'غطاء قياسي بدون مفصلة'}
                      </span>
                      <span dir="ltr" className="font-mono tabular-nums text-[#9BA8BC]">
                        {plan.type === 'living_hinge' ? (
                          <>
                            ARC <strong className="text-[#D98A54]">{plan.bendArcLengthMm.toFixed(1)}mm</strong>
                            <span className="text-[#324158] mx-1">·</span>
                            <strong className="text-[#38BDF8]">{plan.anglePerRowDeg.toFixed(1)}°</strong>/ROW
                          </>
                        ) : plan.type === 'pin_hinge' ? (
                          <>
                            HOLE <strong className="text-[#38BDF8]">Ø{plan.pinHoleDiameterMm.toFixed(2)}</strong>
                            <span className="text-[#324158] mx-1">·</span>
                            R <strong className="text-[#D98A54]">{plan.knuckleOuterRadiusMm.toFixed(1)}mm</strong>
                          </>
                        ) : (
                          'SELECT HINGE'
                        )}
                      </span>
                    </div>

                    <svg
                      viewBox="0 0 220 76"
                      className="w-full h-[76px] rounded bg-[#0A0E15] border border-[#212C3D]/80"
                    >
                      {plan.type === 'living_hinge' ? (
                        <>
                          {/* Continuous Wrap Lid Plate + Living Hinge Kerf Bend Zone + Rear Flange */}
                          <rect x="10" y="10" width="46" height="56" fill="rgba(217, 138, 84, 0.22)" stroke="#D98A54" strokeWidth="1.2" />
                          <rect x="56" y="10" width="96" height="56" fill="rgba(56, 189, 248, 0.08)" stroke="#38BDF8" strokeWidth="1" strokeDasharray="3 2" />
                          <rect x="152" y="10" width="58" height="56" fill="rgba(217, 138, 84, 0.22)" stroke="#D98A54" strokeWidth="1.2" />

                          {/* Live Kerf Pattern Slits */}
                          {Array.from({ length: 9 }).map((_, colIdx) => {
                            const x = 62 + colIdx * 10.5;
                            const isOdd = colIdx % 2 === 1;
                            if (plan.livingPattern === 'wave_serpentine') {
                              const d = isOdd
                                ? `M ${x} 13 Q ${x + 3} 25 ${x} 37 Q ${x - 3} 50 ${x} 63`
                                : `M ${x} 18 Q ${x - 3} 32 ${x} 46 Q ${x + 3} 55 ${x} 60`;
                              return <path key={colIdx} d={d} fill="none" stroke="#F43F5E" strokeWidth="1.15" />;
                            }
                            if (plan.livingPattern === 'diamond_mesh') {
                              return (
                                <g key={colIdx} stroke="#F43F5E" strokeWidth="1.05" fill="none">
                                  <polygon points={`${x},${isOdd ? 15 : 22} ${x + 3},${isOdd ? 25 : 32} ${x},${isOdd ? 35 : 42} ${x - 3},${isOdd ? 25 : 32}`} />
                                  <polygon points={`${x},${isOdd ? 41 : 47} ${x + 3},${isOdd ? 51 : 56} ${x},${isOdd ? 61 : 64} ${x - 3},${isOdd ? 51 : 56}`} />
                                </g>
                              );
                            }
                            if (plan.livingPattern === 'double_relief') {
                              return (
                                <g key={colIdx} stroke="#F43F5E" strokeWidth="1.1">
                                  <line x1={x - 1.2} y1={isOdd ? 13 : 24} x2={x - 1.2} y2={isOdd ? 36 : 52} />
                                  <line x1={x + 1.2} y1={isOdd ? 42 : 12} x2={x + 1.2} y2={isOdd ? 63 : 20} />
                                </g>
                              );
                            }
                            // Default straight_stagger
                            return isOdd ? (
                              <g key={colIdx} stroke="#F43F5E" strokeWidth="1.15">
                                <line x1={x} y1={13} x2={x} y2={35} />
                                <line x1={x} y1={41} x2={x} y2={63} />
                              </g>
                            ) : (
                              <g key={colIdx} stroke="#F43F5E" strokeWidth="1.15">
                                <line x1={x} y1={10} x2={x} y2={20} />
                                <line x1={x} y1={26} x2={x} y2={50} />
                                <line x1={x} y1={56} x2={x} y2={66} />
                              </g>
                            );
                          })}
                          <text x="33" y="40" textAnchor="middle" fill="#F1F5F9" fontSize="7" fontFamily="monospace" fontWeight="700">FLANGE</text>
                          <text x="181" y="40" textAnchor="middle" fill="#F1F5F9" fontSize="7" fontFamily="monospace" fontWeight="700">WRAP LID</text>
                        </>
                      ) : plan.type === 'pin_hinge' ? (
                        <>
                          {/* Rear Wall Vertical Section (BACK) */}
                          <rect x="64" y="34" width="16" height="36" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
                          {/* Hinged Top Lid Horizontal Section (TOP) */}
                          <rect x="64" y="18" width="128" height="14" fill="rgba(217, 138, 84, 0.25)" stroke="#D98A54" strokeWidth="1.2" />
                          {/* Knuckle Barrel Outer Ring */}
                          <circle cx="56" cy="25" r="16" fill="rgba(56, 189, 248, 0.16)" stroke="#38BDF8" strokeWidth="1.35" />
                          {/* Rotational Clearance Ring */}
                          <circle cx="56" cy="25" r="9.5" fill="#070A0F" stroke="#F43F5E" strokeWidth="1" strokeDasharray="2 1.5" />
                          {/* Central Pivot Pin */}
                          <circle cx="56" cy="25" r="6.8" fill="rgba(217, 138, 84, 0.72)" stroke="#F1F5F9" strokeWidth="1.1" />
                          {/* Open Swing Arc Indicator */}
                          <path d="M 118 18 A 62 62 0 0 0 82 5" fill="none" stroke="#34d399" strokeWidth="1.1" strokeDasharray="3 2" />
                          <polygon points="82,5 88,3 86,9" fill="#34d399" />
                          <text x="134" y="28" textAnchor="middle" fill="#F1F5F9" fontSize="7.5" fontFamily="monospace" fontWeight="700">HINGED LID (TOP)</text>
                          <text x="134" y="52" textAnchor="middle" fill="#94a3b8" fontSize="7" fontFamily="monospace">
                            {plan.pinStyle === 'integrated_ear' ? 'SIDE EAR AXIS' : plan.pinStyle === 'hidden_barrel' ? 'RECESSED AXIS' : 'REAR BARREL PIN'}
                          </text>
                          <text x="24" y="27" textAnchor="middle" fill="#38BDF8" fontSize="7" fontFamily="monospace" fontWeight="700">
                            Ø{plan.pinDiameterMm.toFixed(1)}
                          </text>
                        </>
                      ) : (
                        <>
                          <rect x="20" y="34" width="180" height="30" fill="#1e293b" stroke="#475569" strokeWidth="1.1" />
                          <rect x="20" y="16" width="180" height="14" fill="rgba(148, 163, 184, 0.14)" stroke="#64748b" strokeWidth="1.1" strokeDasharray="4 2" />
                          <text x="110" y="26" textAnchor="middle" fill="#94a3b8" fontSize="7.5" fontFamily="monospace">STANDARD FINGER-JOINT LID</text>
                          <text x="110" y="52" textAnchor="middle" fill="#64748B" fontSize="7" fontFamily="monospace">CHOOSE LIVING HINGE OR PIN HINGE</text>
                        </>
                      )}
                    </svg>
                  </div>

                  {/* Quick 3-Mode Selector */}
                  <div className="grid grid-cols-3 gap-1">
                    {hingeModes.map((m) => {
                      const isActive = plan.type === m.id;
                      const activeCls =
                        m.id === 'living_hinge'
                          ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                          : m.id === 'pin_hinge'
                          ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#F1F5F9]'
                          : 'bg-[#1B2433] border-[#475569] text-[#F1F5F9]';
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            if (m.id !== 'none' && !boxIsClosedPreview) {
                              onChange('isClosed', 'مغلق (6 أوجه)');
                            }
                            onChange('hingeType', m.value);
                          }}
                          className={`py-1.5 px-1 rounded border text-center transition-colors cursor-pointer ${
                            isActive
                              ? activeCls
                              : 'bg-[#141B26] border-[#212C3D] text-[#9BA8BC] hover:border-[#324158] hover:text-[#F1F5F9]'
                          }`}
                        >
                          <div className="text-[10px] font-semibold leading-tight">{m.label}</div>
                          <div className="text-[8.5px] font-mono tabular-nums opacity-75">{m.sub}</div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Living Hinge Engineering Controls */}
                  {plan.type === 'living_hinge' && (
                    <div className="space-y-2 pt-0.5">
                      <div className="grid grid-cols-4 gap-1">
                        {livingPatterns.map((pat) => {
                          const isActive = plan.livingPattern === pat.id;
                          return (
                            <button
                              key={pat.id}
                              type="button"
                              onClick={() => onChange('livingHingePattern', pat.value)}
                              className={`py-1 px-1 rounded border text-[9.5px] font-semibold transition-colors cursor-pointer truncate ${
                                isActive
                                  ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                                  : 'bg-[#141B26] border-[#212C3D] text-[#9BA8BC] hover:border-[#324158]'
                              }`}
                            >
                              {pat.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-3 divide-x divide-x-reverse divide-[#212C3D] border border-[#212C3D] rounded bg-[#0E131B] text-center font-mono tabular-nums text-[10px]">
                        <div className="py-1 px-1">
                          <span className="text-[#64748B] block font-sans text-[8.5px]">طول القوس</span>
                          <span className="text-[#F1F5F9] font-semibold">{plan.bendArcLengthMm.toFixed(1)}mm</span>
                        </div>
                        <div className="py-1 px-1">
                          <span className="text-[#64748B] block font-sans text-[8.5px]">صفوف الشقوق</span>
                          <span className="text-[#D98A54] font-semibold">{plan.kerfRowCount}</span>
                        </div>
                        <div className="py-1 px-1">
                          <span className="text-[#64748B] block font-sans text-[8.5px]">زاوية/صف</span>
                          <span className="text-[#38BDF8] font-semibold">{plan.anglePerRowDeg.toFixed(1)}°</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-[#9BA8BC] font-medium">نصف قطر الانحناء (Bend Radius R)</span>
                          <span dir="ltr" className="font-mono tabular-nums text-[#D98A54] font-semibold">
                            {plan.bendRadiusMm.toFixed(1)} mm
                          </span>
                        </div>
                        <input
                          type="range"
                          min={6}
                          max={24}
                          step={0.5}
                          value={Number(values.hingeBendRadiusMm ?? 10)}
                          onChange={(e) => onChange('hingeBendRadiusMm', Number(e.target.value))}
                          className="w-full h-1.5 accent-[#D98A54] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-[#9BA8BC] font-medium">تباعد صفوف الشقوق (Kerf Pitch)</span>
                          <span dir="ltr" className="font-mono tabular-nums text-[#38BDF8] font-semibold">
                            {plan.kerfPitchMm.toFixed(1)} mm
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1.5}
                          max={4.0}
                          step={0.1}
                          value={Number(values.hingeKerfPitchMm ?? 2.2)}
                          onChange={(e) => onChange('hingeKerfPitchMm', Number(e.target.value))}
                          className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-[#9BA8BC] font-medium">عرض جسور اللي (Torsion Bridge)</span>
                          <span dir="ltr" className="font-mono tabular-nums text-[#34d399] font-semibold">
                            {plan.bridgeWidthMm.toFixed(1)} mm
                          </span>
                        </div>
                        <input
                          type="range"
                          min={2.0}
                          max={7.0}
                          step={0.2}
                          value={Number(values.hingeBridgeMm ?? 3.0)}
                          onChange={(e) => onChange('hingeBridgeMm', Number(e.target.value))}
                          className="w-full h-1.5 accent-[#34d399] cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  {/* Pin / Knuckle Hinge Engineering Controls */}
                  {plan.type === 'pin_hinge' && (
                    <div className="space-y-2 pt-0.5">
                      <div className="grid grid-cols-3 gap-1">
                        {pinStyles.map((st) => {
                          const isActive = plan.pinStyle === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => onChange('pinHingeStyle', st.value)}
                              className={`py-1 px-1 rounded border text-[9.5px] font-semibold transition-colors cursor-pointer truncate ${
                                isActive
                                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#F1F5F9]'
                                  : 'bg-[#141B26] border-[#212C3D] text-[#9BA8BC] hover:border-[#324158]'
                              }`}
                            >
                              {st.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-3 divide-x divide-x-reverse divide-[#212C3D] border border-[#212C3D] rounded bg-[#0E131B] text-center font-mono tabular-nums text-[10px]">
                        <div className="py-1 px-1">
                          <span className="text-[#64748B] block font-sans text-[8.5px]">المفصلات</span>
                          <span className="text-[#F1F5F9] font-semibold">×{plan.hingeCount}</span>
                        </div>
                        <div className="py-1 px-1">
                          <span className="text-[#64748B] block font-sans text-[8.5px]">ثقب المحور</span>
                          <span className="text-[#38BDF8] font-semibold">Ø{plan.pinHoleDiameterMm.toFixed(2)}</span>
                        </div>
                        <div className="py-1 px-1">
                          <span className="text-[#64748B] block font-sans text-[8.5px]">قطع القص</span>
                          <span className="text-[#D98A54] font-semibold">{plan.cutParts.length}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[#9BA8BC] font-medium">عدد المفصلات الخلفية</span>
                        <div className="flex items-center gap-1">
                          {[2, 3, 4].map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() => onChange('pinHingeCount', cnt)}
                              className={`w-7 py-0.5 rounded border font-mono text-[10px] font-semibold cursor-pointer transition-colors ${
                                plan.hingeCount === cnt
                                  ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#F1F5F9]'
                                  : 'bg-[#141B26] border-[#212C3D] text-[#9BA8BC] hover:border-[#324158]'
                              }`}
                            >
                              {cnt}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-[#9BA8BC] font-medium">قطر مسمار المحور (Pivot Pin Ø)</span>
                          <span dir="ltr" className="font-mono tabular-nums text-[#D98A54] font-semibold">
                            Ø{plan.pinDiameterMm.toFixed(1)} mm
                          </span>
                        </div>
                        <input
                          type="range"
                          min={2.0}
                          max={7.0}
                          step={0.2}
                          value={Number(values.pinDiameterMm ?? 3.0)}
                          onChange={(e) => onChange('pinDiameterMm', Number(e.target.value))}
                          className="w-full h-1.5 accent-[#D98A54] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-[#9BA8BC] font-medium">خلوص الدوران (Pin Clearance)</span>
                          <span dir="ltr" className="font-mono tabular-nums text-[#38BDF8] font-semibold">
                            +{plan.pinClearanceMm.toFixed(2)} mm
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.0}
                          max={0.4}
                          step={0.02}
                          value={Number(values.pinClearanceMm ?? 0.14)}
                          onChange={(e) => onChange('pinClearanceMm', Number(e.target.value))}
                          className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  {/* Front Thumb Lift Notch Toggle (when any hinge is active) */}
                  {plan.enabled && (
                    <div className="flex items-center justify-between pt-1 border-t border-[#212C3D]/70">
                      <span className="text-[10px] text-[#9BA8BC]">فتحة رفع الغطاء بالإصبع (Thumb Notch)</span>
                      <button
                        type="button"
                        onClick={() =>
                          onChange(
                            'lidThumbNotch',
                            plan.lidThumbNotchEnabled ? 'بدون فتحة (None)' : 'مفعّل — فتحة رفع مريحة (Enabled)'
                          )
                        }
                        className={`px-2 py-0.5 rounded border text-[9.5px] font-semibold cursor-pointer transition-colors ${
                          plan.lidThumbNotchEnabled
                            ? 'bg-emerald-500/15 border-emerald-400/70 text-emerald-300'
                            : 'bg-[#141B26] border-[#212C3D] text-[#64748B]'
                        }`}
                      >
                        {plan.lidThumbNotchEnabled ? 'مفعّل' : 'معطّل'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* 2. Collapsible Live Islamic Pattern Preview Accordion */}
        {isIslamicPatternSelected && patternPreviewData && (
          <div className="bg-[#0E131B]">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[#141B26] transition-colors">
              <button
                type="button"
                onClick={() => setPatternPreviewCollapsed((prev) => !prev)}
                className="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer"
              >
                <i className="fa-solid fa-star-of-life text-[#38BDF8] text-[10px] shrink-0"></i>
                <span className="text-[11.5px] font-semibold text-[#F1F5F9] truncate">
                  معاينة وكثافة الزخرفة
                </span>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <div className="flex items-center bg-[#0f1623] p-0.5 rounded-md border border-slate-800 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setPatternPreviewMode('unit')}
                    className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                      patternPreviewMode === 'unit'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    وحدة الشبكة
                  </button>
                  <button
                    type="button"
                    onClick={() => setPatternPreviewMode('panel')}
                    className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                      patternPreviewMode === 'panel'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    عينة اللوح
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPatternPreviewCollapsed((prev) => !prev)}
                  className="w-6 h-6 rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center text-[10px] border border-slate-700/70 cursor-pointer"
                  title={patternPreviewCollapsed ? 'إظهار المعاينة' : 'طي المعاينة'}
                >
                  <i className={`fa-solid ${patternPreviewCollapsed ? 'fa-chevron-down' : 'fa-chevron-up'}`}></i>
                </button>
              </div>
            </div>

          {!patternPreviewCollapsed && (
            <div className="px-3 pb-3 pt-1 border-t border-slate-800/70 space-y-2 bg-[#111722]/60">
              <div className="relative h-32 w-full rounded-lg bg-[#090d16] border border-slate-800 overflow-hidden flex items-center justify-center p-2">
                <div
                  className="w-full h-full flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:max-h-28"
                  dangerouslySetInnerHTML={{ __html: patternPreviewData.svg }}
                />

                <div
                  dir="ltr"
                  className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0f172a]/90 border border-slate-700/80 text-[9px] font-mono text-emerald-300"
                >
                  {patternPreviewData.resolvedType}
                </div>

                <div
                  dir="ltr"
                  className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0f172a]/90 border border-slate-700/80 text-[9px] font-mono text-emerald-300"
                >
                  Grid: {patternPreviewData.gridCounts.rows}×{patternPreviewData.gridCounts.cols} ({Math.round(patternPreviewData.patternDensity * 100)}%)
                </div>

                <div
                  dir="ltr"
                  className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0f172a]/90 border border-slate-700/80 text-[9px] font-mono text-amber-300"
                >
                  Web: {patternPreviewData.webThickness}mm · Pad: {patternPreviewData.safetyPadding}mm
                </div>
              </div>
            </div>
          )}
        </div>
      )}

        {/* 3. Engineering Parameters Section */}
        <div className="bg-[#0E131B]">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[#141B26] transition-colors">
            <button
              type="button"
              onClick={() => setCoreParamsMenuOpen((prev) => !prev)}
              className="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer"
            >
              <i className="fa-solid fa-compass-drafting text-[#D98A54] text-[11px]"></i>
              <span className="text-[11.5px] font-semibold text-[#F1F5F9] truncate">
                المتغيرات الهندسية والأبعاد
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCoreParamsMenuOpen((prev) => !prev)}
              className="w-6 h-6 rounded bg-[#0A0E15] hover:bg-[#1B2433] text-[#64748B] hover:text-[#F1F5F9] flex items-center justify-center text-[9px] border border-[#212C3D] cursor-pointer"
            >
              <i className={`fa-solid ${coreParamsMenuOpen ? 'fa-chevron-up' : 'fa-chevron-down'}`}></i>
            </button>
          </div>

          {coreParamsMenuOpen && (
            <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-[#212C3D]/70 bg-[#0A0E15]/40">

              {(activeParamGroupId === 'core'
                ? coreParams
                : activeParamGroupId === 'advanced'
                ? advancedParams
                : advancedParamsMenuOpen
                ? paramsSchema
                : coreParams
              )
                .filter((param) => {
                  // Hide standalone threshold slider when no image is being processed or when imageFile already embeds Otsu Threshold
                  if (param.id === 'threshold') {
                    return Boolean(values.imageFile?.dataUrl) && !paramsSchema.some((p) => p.id === 'imageFile');
                  }
                  return true;
                })
                .map((param) => {
                const currentVal = values[param.id] ?? param.val ?? '';
                const isLinkedToMaterial =
                  activePreset && (param.id === 'thickness' || param.id === 'kerf');

                return (
                  <div
                    key={param.id}
                    className={`flex flex-col gap-2 pb-2.5 border-b border-[#212C3D]/70 last:border-b-0 last:pb-0 transition-colors ${
                      isLinkedToMaterial ? 'bg-[#0E1724]/50 -mx-1.5 px-1.5 pt-1.5 rounded' : ''
                    }`}
                  >
              {/* Range Slider Input with Machined Stepper Controls & Wheel Scrubbing */}
              {param.type === 'range' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`param-${param.id}`}
                      className="text-[11.5px] font-medium text-[#CBD5E1] flex items-center gap-1.5 min-w-0"
                    >
                      <span className="truncate">{param.label}</span>
                      {isLinkedToMaterial && (
                        <span className="text-[9.5px] text-[#38BDF8] font-mono shrink-0">
                          · خامة
                        </span>
                      )}
                    </label>
                    <div className="flex items-center rounded border border-[#212C3D] bg-[#0A0E15] overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          const step = param.step ?? 1;
                          const next = Math.max(param.min ?? 0, Number((Number(currentVal) - step).toFixed(2)));
                          onChange(param.id, next);
                        }}
                        className="w-5 h-6 hover:bg-[#1B2433] text-[#9BA8BC] hover:text-[#F1F5F9] text-xs font-mono flex items-center justify-center cursor-pointer transition-colors"
                        title="إنقاص"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        step={param.step ?? 1}
                        value={currentVal === '' ? '' : currentVal}
                        onChange={(e) => {
                          const raw = e.target.value;
                          onChange(param.id, raw === '' ? '' : parseFloat(raw));
                        }}
                        onWheel={(e) => {
                          e.preventDefault();
                          const step = param.step ?? 1;
                          const delta = (e.deltaY < 0 ? 1 : -1) * step * (e.shiftKey ? 5 : 1);
                          const next = Math.max(
                            param.min ?? 0,
                            Math.min(param.max ?? 1000, Number((Number(currentVal) + delta).toFixed(2)))
                          );
                          onChange(param.id, next);
                        }}
                        className="w-14 h-6 border-x border-[#212C3D] bg-transparent px-1 text-[11px] font-mono tabular-nums text-[#D98A54] font-semibold text-center focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          const step = param.step ?? 1;
                          const next = Math.min(param.max ?? 1000, Number((Number(currentVal) + step).toFixed(2)));
                          onChange(param.id, next);
                        }}
                        className="w-5 h-6 hover:bg-[#1B2433] text-[#9BA8BC] hover:text-[#F1F5F9] text-xs font-mono flex items-center justify-center cursor-pointer transition-colors"
                        title="زيادة"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    id={`param-${param.id}`}
                    type="range"
                    min={param.min ?? 0}
                    max={param.max ?? 500}
                    step={param.step ?? 1}
                    value={Number(currentVal) || 0}
                    onChange={(e) => onChange(param.id, parseFloat(e.target.value))}
                    className="w-full cursor-pointer"
                  />
                  <div className="flex justify-between text-[9.5px] font-mono tabular-nums text-[#64748B]">
                    <span>{param.min ?? 0}</span>
                    <span>{param.max ?? 500}</span>
                  </div>

                  {param.id === 'patternDensity' &&
                    (() => {
                      const densityVal = normalizePatternDensity(Number(currentVal) || 1.0);
                      const unitMm = Math.max(20, Number(values.size ?? values.starSize ?? 56));
                      const gridInfo = computeLatticeGridCounts(
                        Number(values.width) || 220,
                        Number(values.height) || 220,
                        (Number(values.margin) || 12) + (Number(values.padding) || 0),
                        unitMm,
                        densityVal
                      );
                      return (
                        <div className="mt-1.5 p-2.5 rounded-lg bg-[#0d131d] border border-amber-500/30 text-[11px] space-y-2">
                          <div className="grid grid-cols-3 gap-1 text-center font-mono text-[10px]">
                            <div className="bg-[#161f2e] rounded py-1 px-1 border border-slate-800">
                              <span className="text-slate-400 block font-sans text-[9px]">الصفوف × الأعمدة</span>
                              <span className="text-emerald-400 font-bold">
                                {gridInfo.rows} × {gridInfo.cols}
                              </span>
                            </div>
                            <div className="bg-[#161f2e] rounded py-1 px-1 border border-slate-800">
                              <span className="text-slate-400 block font-sans text-[9px]">خطوة التكرار</span>
                              <span className="text-amber-400 font-bold">{gridInfo.stepMm}mm</span>
                            </div>
                            <div className="bg-[#161f2e] rounded py-1 px-1 border border-slate-800">
                              <span className="text-slate-400 block font-sans text-[9px]">مقاس الوحدة</span>
                              <span className="text-sky-400 font-bold">{unitMm}mm (ثابت)</span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-1">
                            {[
                              { val: 0.75, label: '0.75× متباعد' },
                              { val: 1.0, label: '1.0× قياسي' },
                              { val: 1.5, label: '1.5× كثيف' },
                              { val: 2.0, label: '2.0× مضاعف' },
                            ].map((preset) => (
                              <button
                                key={preset.val}
                                type="button"
                                onClick={() => onChange('patternDensity', preset.val)}
                                className={`flex-1 py-1 rounded text-[9px] font-bold border transition-colors cursor-pointer ${
                                  Math.abs(densityVal - preset.val) < 0.03
                                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                                    : 'bg-[#161f2e] text-slate-300 border-slate-700 hover:border-emerald-400'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                  {param.id === 'fontSize' &&
                    (() => {
                      const scaler = FontAutoScaler.fromToolParams(values);
                      const maxFitInt = Math.max(param.min ?? 12, Math.floor(scaler.maxAllowableFontSizeMm));
                      return (
                        <div
                          className={`mt-1.5 p-2.5 rounded-lg border text-[11px] space-y-1.5 ${
                            scaler.isClamped
                              ? 'bg-amber-950/30 border-amber-500/50'
                              : 'bg-[#0d131d] border-emerald-500/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="font-bold text-slate-200 flex items-center gap-1.5 whitespace-nowrap min-w-0">
                              <i className="fa-solid fa-wand-magic-sparkles text-amber-400 text-[10px] shrink-0"></i>
                              <span className="truncate">موازن الخط الذكي</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => onChange('fontSize', maxFitInt)}
                              className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-400/45 text-emerald-200 font-bold text-[10px] font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0"
                              title="ضبط مقاس الخط تلقائياً إلى أقصى حجم مسموح داخل الشكل"
                            >
                              أقصى {maxFitInt}mm
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1 text-center font-mono text-[10px]">
                            <div className="bg-[#161f2e] rounded py-1 px-1 border border-slate-800">
                              <span className="text-slate-400 block font-sans text-[9px]">الحد الأقصى</span>
                              <span className="text-emerald-400 font-bold">{scaler.maxAllowableFontSizeMm}mm</span>
                            </div>
                            <div className="bg-[#161f2e] rounded py-1 px-1 border border-slate-800">
                              <span className="text-slate-400 block font-sans text-[9px]">المقاس الفعلي</span>
                              <span className="text-amber-400 font-bold">{scaler.effectiveFontSizeMm}mm</span>
                            </div>
                            <div className="bg-[#161f2e] rounded py-1 px-1 border border-slate-800">
                              <span className="text-slate-400 block font-sans text-[9px]">حيز النص الآمن</span>
                              <span className="text-sky-400 font-bold">
                                {Math.round(scaler.safeWidthMm)}×{Math.round(scaler.safeHeightMm)}
                              </span>
                            </div>
                          </div>

                          <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                scaler.isClamped ? 'bg-amber-400' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${scaler.utilizationPercent}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between text-[10px]">
                            {scaler.isClamped ? (
                              <span className="text-amber-300 font-semibold">
                                تم تقليص الخط تلقائياً إلى {scaler.effectiveFontSizeMm}mm لمنع الخروج عن الشكل
                              </span>
                            ) : scaler.isMaximized ? (
                              <span className="text-emerald-300 font-semibold">
                                وضع التكبير التلقائي مفعل ({scaler.effectiveFontSizeMm}mm)
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                النص آمن داخل حدود الشكل ({scaler.utilizationPercent}% من الحيز المتاح)
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                </>
              )}

              {/* Direct Numeric Dimension Input (for Stick Length, Stick Width, etc.) */}
              {param.type === 'number' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`param-${param.id}`}
                      className="text-xs font-bold text-amber-300 flex items-center gap-1.5"
                    >
                      <i className="fa-solid fa-ruler-combined text-emerald-400 text-[11px]"></i>
                      <span>{param.label}</span>
                    </label>
                    <span className="text-[10px] font-mono text-slate-400">
                      ({param.min ?? 1} – {param.max ?? 500} مم)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        const step = param.step ?? 1;
                        const next = Math.max(param.min ?? 0, Number((Number(currentVal) - step).toFixed(2)));
                        onChange(param.id, next);
                      }}
                      className="w-8 h-8 rounded-lg bg-[#1e293b] hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                      title="إنقاص البعد"
                    >
                      -
                    </button>
                    <div className="relative flex-1">
                      <input
                        id={`param-${param.id}`}
                        type="number"
                        step={param.step ?? 1}
                        value={currentVal === '' ? '' : currentVal}
                        onChange={(e) => {
                          const raw = e.target.value;
                          onChange(param.id, raw === '' ? '' : parseFloat(raw));
                        }}
                        className="w-full bg-[#1e293b] border border-emerald-500/60 focus:border-amber-400 rounded-lg pl-10 pr-3 py-1.5 text-sm font-mono tabular-nums text-amber-300 font-extrabold text-center focus:outline-none"
                      />
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-emerald-400 pointer-events-none">
                        mm
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        const step = param.step ?? 1;
                        const next = Math.min(param.max ?? 1000, Number((Number(currentVal) + step).toFixed(2)));
                        onChange(param.id, next);
                      }}
                      className="w-8 h-8 rounded-lg bg-[#1e293b] hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                      title="زيادة البعد"
                    >
                      +
                    </button>
                  </div>
                </>
              )}

              {/* Dropdown Select Input */}
              {param.type === 'select' && (
                <>
                  <label
                    htmlFor={`param-${param.id}`}
                    className="text-xs font-bold text-slate-200"
                  >
                    {param.label}
                  </label>

                  {param.id === 'font' ? (
                    (() => {
                      const allFontOpts = param.options || [];
                      const q = fontSearchQuery.trim().toLowerCase();
                      const filteredFontOpts = allFontOpts.filter((opt) => {
                        const catOk =
                          fontCategoryFilter === 'all' ||
                          TopperAndHoopEngine.resolveFontSpec(opt).category === fontCategoryFilter;
                        if (!catOk) return false;
                        if (!q) return true;
                        return opt.toLowerCase().includes(q);
                      });
                      const activeList = filteredFontOpts.length > 0 ? filteredFontOpts : allFontOpts;
                      const activeSpec = TopperAndHoopEngine.resolveFontSpec(String(currentVal));
                      const supportsArabic = activeSpec.supportsArabic !== false;
                      const currentIdx = Math.max(0, activeList.indexOf(String(currentVal)));
                      const rawUserText = String(
                        values.text || values.line2 || values.nameText || values.numberText || 'مبروك التخرج'
                      );
                      const hasArabicChars = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(
                        rawUserText
                      );
                      const activeTextParamId =
                        values.text !== undefined
                          ? 'text'
                          : values.line2 !== undefined
                          ? 'line2'
                          : values.nameText !== undefined
                          ? 'nameText'
                          : values.numberText !== undefined
                          ? 'numberText'
                          : null;

                      return (
                        <div className="space-y-2">
                          {/* Quick Font Search Input */}
                          <div className="relative">
                            <i className="fa-solid fa-magnifying-glass absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-500 pointer-events-none"></i>
                            <input
                              type="text"
                              value={fontSearchQuery}
                              onChange={(e) => setFontSearchQuery(e.target.value)}
                              placeholder={`ابحث في ${allFontOpts.length} نمط خط (رقعة، كوفي، زفاف، ستنسل...)`}
                              className="w-full bg-[#131a26] border border-slate-700/80 rounded-lg pr-7 pl-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                            />
                          </div>

                          {/* Category Filter Buttons */}
                          <div className="flex flex-wrap gap-1">
                            {FONT_CATEGORY_FILTERS.map((cat) => {
                              const catCount =
                                cat.id === 'all'
                                  ? allFontOpts.length
                                  : allFontOpts.filter(
                                      (o) => TopperAndHoopEngine.resolveFontSpec(o).category === cat.id
                                    ).length;
                              return (
                                <button
                                  key={cat.id}
                                  type="button"
                                  onClick={() => {
                                    setFontCategoryFilter(cat.id);
                                    const matching =
                                      cat.id === 'all'
                                        ? allFontOpts
                                        : allFontOpts.filter(
                                            (o) => TopperAndHoopEngine.resolveFontSpec(o).category === cat.id
                                          );
                                    if (matching.length > 0 && !matching.includes(String(currentVal))) {
                                      onChange(param.id, matching[0]);
                                    }
                                  }}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer border ${
                                    fontCategoryFilter === cat.id
                                      ? 'bg-emerald-600/30 border-emerald-400 text-emerald-200'
                                      : 'bg-[#1e293b] border-slate-700 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {cat.label} ({catCount})
                                </button>
                              );
                            })}
                          </div>

                          {/* Font Select with Prev/Next Stepper */}
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const prevIdx = (currentIdx - 1 + activeList.length) % activeList.length;
                                onChange(param.id, activeList[prevIdx]);
                              }}
                              className="w-8 h-8 rounded-lg bg-[#1e293b] hover:bg-slate-700 border border-slate-700 text-amber-400 font-bold text-xs flex items-center justify-center cursor-pointer shrink-0"
                              title="الخط السابق"
                            >
                              <i className="fa-solid fa-chevron-right"></i>
                            </button>
                            <select
                              id={`param-${param.id}`}
                              dir="ltr"
                              value={activeList.includes(String(currentVal)) ? String(currentVal) : activeList[0]}
                              onChange={(e) => onChange(param.id, e.target.value)}
                              className="flex-1 min-w-0 bg-[#111824] border border-[#2C3A50] hover:border-[#D98A54]/60 rounded-lg pl-2.5 pr-7 py-2 text-[11.5px] font-medium text-[#F1F5F9] text-left truncate focus:outline-none focus:border-[#D98A54] transition-colors cursor-pointer"
                            >
                              {activeList.map((opt) => {
                                const optSpec = TopperAndHoopEngine.resolveFontSpec(opt);
                                const isEnOnly = optSpec.supportsArabic === false && !opt.includes('(EN)');
                                return (
                                  <option key={opt} value={opt} className="bg-[#121722] text-slate-100">
                                    {isEnOnly ? `${opt} [EN]` : opt}
                                  </option>
                                );
                              })}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                const nextIdx = (currentIdx + 1) % activeList.length;
                                onChange(param.id, activeList[nextIdx]);
                              }}
                              className="w-8 h-8 rounded-lg bg-[#1e293b] hover:bg-slate-700 border border-slate-700 text-amber-400 font-bold text-xs flex items-center justify-center cursor-pointer shrink-0"
                              title="الخط التالي"
                            >
                              <i className="fa-solid fa-chevron-left"></i>
                            </button>
                          </div>

                          {/* Live Font Preview Box */}
                          <div
                            data-font-tick={previewFontTick}
                            className="p-2.5 rounded-lg bg-[#0d131d] border border-slate-800/90 flex flex-col items-center justify-center gap-1.5"
                          >
                            <div
                              dir={!supportsArabic ? 'ltr' : 'rtl'}
                              style={{
                                fontFamily: activeSpec.familyCss,
                                fontWeight: activeSpec.weight as any,
                                fontStyle: activeSpec.style,
                              }}
                              className="text-xl text-amber-300 text-center leading-relaxed truncate max-w-full px-2"
                            >
                              {!supportsArabic && hasArabicChars ? 'Axis Lab 2026' : rawUserText}
                            </div>

                            {!supportsArabic && hasArabicChars && (
                              <div className="w-full rounded-md bg-amber-500/10 border border-amber-500/35 px-2 py-1.5 text-center space-y-1.5">
                                <div className="text-[10px] font-bold text-amber-300 leading-snug">
                                  هذا الخط يدعم الحروف الإنجليزية والأرقام فقط — لن يتغير شكل النص العربي بهذا الخط
                                </div>
                                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                  {activeTextParamId && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onChange(
                                          activeTextParamId,
                                          activeTextParamId === 'numberText' ? '2026' : 'Axis Lab 2026'
                                        )
                                      }
                                      className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[10px] font-bold text-amber-200 cursor-pointer"
                                    >
                                      تجربة بنص إنجليزي
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFontCategoryFilter('all');
                                      const arabicOpt =
                                        allFontOpts.find(
                                          (o) => TopperAndHoopEngine.resolveFontSpec(o).supportsArabic !== false
                                        ) || allFontOpts[0];
                                      if (arabicOpt) onChange(param.id, arabicOpt);
                                    }}
                                    className="px-2 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-[10px] font-bold text-emerald-200 cursor-pointer"
                                  >
                                    اختيار خط عربي
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="flex items-center gap-2 flex-wrap justify-center text-[10px] font-mono">
                              <span className="text-emerald-400/90">{activeSpec.familyName}</span>
                              <span className="text-slate-600">·</span>
                              <span className={supportsArabic ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                                {supportsArabic ? 'عربي + EN' : 'إنجليزي وأرقام فقط (EN)'}
                              </span>
                              <span className="text-slate-600">·</span>
                              <span className="text-slate-400">{currentIdx + 1}/{activeList.length}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <select
                      id={`param-${param.id}`}
                      value={String(currentVal)}
                      onChange={(e) => onChange(param.id, e.target.value)}
                      className="w-full bg-[#1e293b] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
                    >
                      {(param.options || []).map((opt) => (
                        <option key={opt} value={opt} className="bg-[#121722] text-slate-100">
                          {opt}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}

              {/* Text Input */}
              {param.type === 'text' && (
                <>
                  <label
                    htmlFor={`param-${param.id}`}
                    className="text-xs font-bold text-slate-200"
                  >
                    {param.label}
                  </label>
                  <input
                    id={`param-${param.id}`}
                    type="text"
                    value={String(currentVal)}
                    onChange={(e) => onChange(param.id, e.target.value)}
                    placeholder="أدخل القيمة هنا..."
                    className="w-full bg-[#1e293b] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </>
              )}

              {/* File Input */}
              {param.type === 'file' && (
                <>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor={`param-${param.id}`}
                      className="text-xs font-bold text-slate-200"
                    >
                      {param.label}
                    </label>
                    {currentVal?.name && (
                      <button
                        type="button"
                        onClick={() => onChange(param.id, null)}
                        className="text-[10px] font-bold text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded px-2 py-0.5 transition-colors"
                      >
                        حذف الصورة
                      </button>
                    )}
                  </div>
                  <label
                    htmlFor={`param-${param.id}`}
                    className="flex flex-col items-center justify-center w-full p-3 border border-dashed border-amber-500/40 hover:border-emerald-400 rounded-lg bg-[#1e293b]/50 cursor-pointer transition-colors gap-2"
                  >
                    {currentVal?.dataUrl && (
                      <div className="w-full flex items-center gap-2.5 bg-slate-950/70 border border-slate-700/70 rounded-md p-2">
                        <img
                          src={currentVal.dataUrl}
                          alt={currentVal.name || 'Preview'}
                          className="w-12 h-12 object-contain rounded bg-slate-900 border border-slate-700 shrink-0"
                        />
                        <div className="min-w-0 flex-1 text-right">
                          <div className="text-[11px] text-emerald-400 font-bold truncate">
                            {currentVal.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                            {currentVal.naturalW && currentVal.naturalH
                              ? `${currentVal.naturalW}×${currentVal.naturalH}px • دقة تتبع ${currentVal.gridW || 160}×${currentVal.gridH || 160}`
                              : 'تم تحليل مصفوفة البكسل بنجاح'}
                          </div>
                        </div>
                      </div>
                    )}
                    {currentVal?.isDxf && (
                      <div className="w-full flex items-center gap-2.5 bg-slate-950/70 border border-emerald-500/40 rounded-md p-2">
                        <div className="w-10 h-10 rounded bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 text-xs font-extrabold font-mono shrink-0">
                          DXF
                        </div>
                        <div className="min-w-0 flex-1 text-right">
                          <div className="text-[11px] text-emerald-400 font-bold truncate">
                            {currentVal.name}
                          </div>
                          <div className="text-[10px] text-slate-300 font-mono mt-0.5">
                            {`${currentVal.widthMm}×${currentVal.heightMm} مم • ${currentVal.partsCount || 1} مسار فيكتور`}
                          </div>
                        </div>
                      </div>
                    )}
                    <span className="text-xs text-amber-400 font-semibold truncate max-w-full">
                      {param.id === 'dxfFile'
                        ? currentVal?.name
                          ? 'اضغط لاختيار ملف DXF آخر'
                          : 'اختر ملف كاد خارجي (.DXF)'
                        : currentVal?.name
                        ? 'اضغط لاختيار صورة أخرى (PNG / JPG / WEBP / SVG)'
                        : 'اختر ملف صورة (PNG / JPG / WEBP / SVG)'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {param.id === 'dxfFile'
                        ? 'تحويل مباشر إلى SVG داخلي متوافق مع التعشيش الآلي (Auto-Nesting)'
                        : 'تحويل مباشر لملفات PNG و JPG إلى مسارات فيكتور SVG قابلة للقص عبر مكتبة Potrace'}
                    </span>
                    <input
                      id={`param-${param.id}`}
                      type="file"
                      accept={param.id === 'dxfFile' ? '.dxf' : 'image/png,image/jpeg,image/webp,image/*,.png,.jpg,.jpeg,.svg,.dxf'}
                      onChange={(e) => handleFileChange(param.id, e)}
                      className="hidden"
                    />
                  </label>

                  {/* Embedded Potrace Threshold Control inside Image Import Interface (Hidden when no image is being processed) */}
                  {param.id === 'imageFile' && Boolean(currentVal?.dataUrl) && (
                    <div className="mt-2 p-2.5 rounded-lg bg-[#111824] border border-[#243044] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#F1F5F9] flex items-center gap-1.5">
                          <i className="fa-solid fa-sliders text-[#D98A54] text-[10px]"></i>
                          <span>ضبط عتبة اللون (Potrace Threshold)</span>
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              const otsu = Number(currentVal?.otsuThreshold || 128);
                              setUseAutoOtsuPreTrace(true);
                              setPreTraceThreshold(otsu);
                              onChange('threshold', otsu);
                            }}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border cursor-pointer ${
                              useAutoOtsuPreTrace
                                ? 'bg-[#D98A54]/20 border-[#D98A54] text-[#F1F5F9]'
                                : 'bg-[#162030] border-[#243044] text-[#8B9BB2] hover:text-[#F1F5F9]'
                            }`}
                            title="ضبط عتبة العزل تلقائياً عبر خوارزمية Otsu"
                          >
                            Otsu ({currentVal?.otsuThreshold || 128})
                          </button>
                          <input
                            type="number"
                            min={10}
                            max={245}
                            value={Number(values.threshold ?? preTraceThreshold ?? 128)}
                            onChange={(e) =>
                              handlePreTraceThresholdUpdate(Number(e.target.value) || 128)
                            }
                            className="w-12 bg-[#0A0F17] border border-[#243044] rounded px-1 py-0.5 text-center font-mono text-[10px] text-[#D98A54] font-extrabold focus:outline-none focus:border-[#D98A54]"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[9px] font-mono text-[#8B9BB2]">20</span>
                        <input
                          type="range"
                          min={20}
                          max={240}
                          step={1}
                          value={Number(values.threshold ?? preTraceThreshold ?? 128)}
                          onChange={(e) =>
                            handlePreTraceThresholdUpdate(Number(e.target.value))
                          }
                          className="flex-1 accent-[#D98A54] h-1.5 cursor-pointer"
                        />
                        <span className="text-[9px] font-mono text-[#8B9BB2]">240</span>
                      </div>
                    </div>
                  )}

                  {param.id === 'imageFile' && Boolean(currentVal?.dataUrl) && engineName === 'AxisLab_ImageToVectorEngine' && (
                    <div className="mt-2 pt-2 border-t border-slate-800/80 space-y-2">
                      {currentVal?.visionProfileLabel && (
                        <div className="p-2 rounded-lg bg-cyan-950/35 border border-cyan-500/35 flex items-center justify-between gap-2">
                          <div className="flex flex-col text-right">
                            <span className="text-[10px] font-black text-cyan-300 flex items-center gap-1">
                              <i className="fa-solid fa-eye text-cyan-400"></i>
                              <span>تحليل الرؤية الحاسوبية (CV Vision):</span>
                            </span>
                            <span className="text-[10px] font-bold text-slate-200 mt-0.5">
                              {currentVal.visionProfileLabel}
                              {currentVal.isDarkBackground ? ' • عكس قطبية الخلفية تلقائياً' : ''}
                            </span>
                          </div>
                          {currentVal.recommendedMode && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                onChange('traceMode', currentVal.recommendedMode);
                                if (currentVal.otsuThreshold) {
                                  onChange('threshold', currentVal.otsuThreshold);
                                }
                              }}
                              className="px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-200 text-[10px] font-extrabold cursor-pointer shrink-0"
                            >
                              تطبيق الإعداد الأمثل
                            </button>
                          )}
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-cyan-300 flex items-center gap-1">
                          <i className="fa-solid fa-wand-magic-sparkles text-amber-400"></i>
                          <span>قوالب التتبع الفيكتوري السريعة:</span>
                        </span>
                        {currentVal?.otsuThreshold && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              onChange('threshold', currentVal.otsuThreshold);
                            }}
                            title="ضبط عتبة العزل تلقائياً عبر خوارزمية Otsu"
                            className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold font-mono cursor-pointer"
                          >
                            عتبة ذكية Otsu ({currentVal.otsuThreshold})
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            onChange('traceMode', 'Black & White (Potrace)');
                            onChange('smoothing', 1);
                            onChange('turdSize', 2);
                            onChange(
                              'curveMode',
                              'منحنيات بيزيه ذكية مع حفظ الزوايا (Smart Potrace Bezier)'
                            );
                          }}
                          className="py-1.5 px-2 rounded-lg bg-[#0f172a] hover:bg-emerald-500/20 border border-slate-800 hover:border-emerald-500/50 text-[10px] font-bold text-slate-200 cursor-pointer flex items-center justify-center gap-1"
                        >
                          <i className="fa-solid fa-bezier-curve text-emerald-400"></i>
                          <span>شعار قص وحفر</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            onChange('traceMode', 'Stencil Laser Cut (Bridges)');
                            onChange('smoothing', 1);
                            onChange('turdSize', 3);
                          }}
                          className="py-1.5 px-2 rounded-lg bg-[#0f172a] hover:bg-rose-500/20 border border-slate-800 hover:border-rose-500/50 text-[10px] font-bold text-rose-300 cursor-pointer flex items-center justify-center gap-1"
                        >
                          <i className="fa-solid fa-scissors text-rose-400"></i>
                          <span>استنسل مفرغ</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            onChange('traceMode', 'Multi-Layer 3D Colors');
                            onChange('colorCount', 4);
                            onChange('smoothing', 1.5);
                          }}
                          className="py-1.5 px-2 rounded-lg bg-[#0f172a] hover:bg-amber-500/20 border border-slate-800 hover:border-amber-500/50 text-[10px] font-bold text-amber-300 cursor-pointer flex items-center justify-center gap-1"
                        >
                          <i className="fa-solid fa-layer-group text-amber-400"></i>
                          <span>نحت 3D متعدد الطبقات</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            onChange('traceMode', 'Edges / Line Art (Sobel)');
                            onChange('smoothing', 0.5);
                            onChange('turdSize', 1);
                          }}
                          className="py-1.5 px-2 rounded-lg bg-[#0f172a] hover:bg-cyan-500/20 border border-slate-800 hover:border-cyan-500/50 text-[10px] font-bold text-cyan-300 cursor-pointer flex items-center justify-center gap-1"
                        >
                          <i className="fa-solid fa-pen-nib text-cyan-400"></i>
                          <span>رسم خطي بالحواف</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
                  </div>
                );
              })}

              {/* Collapsible Footer Button for Advanced Parameters */}
              {advancedParams.length > 0 && activeParamGroupId === 'all' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setAdvancedParamsMenuOpen((prev) => !prev);
                  }}
                  className="w-full py-2 px-3 rounded bg-[#141B26] hover:bg-[#1B2433] border border-[#212C3D] hover:border-[#324158] text-[11.5px] font-semibold text-[#CBD5E1] flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <i className="fa-solid fa-sliders text-[#D98A54] text-[10px]"></i>
                    <span>
                      {advancedParamsMenuOpen
                        ? 'طي الإعدادات الهندسية المتقدمة'
                        : `الإعدادات الهندسية المتقدمة (${advancedParams.length})`}
                    </span>
                  </span>
                  <i
                    className={`fa-solid fa-chevron-down text-[9px] text-[#64748B] transition-transform duration-150 ${
                      advancedParamsMenuOpen ? 'rotate-180 text-[#D98A54]' : ''
                    }`}
                  ></i>
                </button>
              )}

              {/* SVG Gradient Fill + Laser Cut Stroke Preservation Option (Moved inside Advanced Settings) */}
              {advancedParamsMenuOpen && (
              <div className="bg-[#141d2e] border border-emerald-500/30 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-md bg-[#D98A54] flex items-center justify-center text-[#0A0F17] text-[11px] shrink-0">
                      <i className="fa-solid fa-palette"></i>
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-100 truncate">
                        التدرج اللوني للـ SVG (Gradient)
                      </div>
                      <div className="text-[10px] text-emerald-400/90 font-semibold truncate">
                        مع الحفاظ التام على المسار كـ Stroke للقص بالليزر
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      const nextEnabled = !(
                        values.svgGradientEnabled === true ||
                        values.svgGradientEnabled === 'نعم' ||
                        values.svgGradientEnabled === 'true'
                      );
                      onChange('svgGradientEnabled', nextEnabled);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition-all cursor-pointer shrink-0 ${
                      values.svgGradientEnabled === true ||
                      values.svgGradientEnabled === 'نعم' ||
                      values.svgGradientEnabled === 'true'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.25)]'
                        : 'bg-[#0f172a] border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {values.svgGradientEnabled === true ||
                    values.svgGradientEnabled === 'نعم' ||
                    values.svgGradientEnabled === 'true'
                      ? 'مفعّل ✓'
                      : 'تفعيل'}
                  </button>
                </div>

                {(values.svgGradientEnabled === true ||
                  values.svgGradientEnabled === 'نعم' ||
                  values.svgGradientEnabled === 'true') && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-800/90">
                    {/* Live Preview Strip */}
                    <div
                      className="h-5 w-full rounded-md border-2 border-[#ef4444] shadow-inner flex items-center justify-between px-2 text-[9px] font-mono text-white font-bold"
                      style={{
                        background:
                          String(values.svgGradientType || 'linear') === 'radial'
                            ? `radial-gradient(circle, ${values.svgGradientStartColor || '#10b981'}, ${values.svgGradientEndColor || '#f59e0b'})`
                            : `linear-gradient(${Number(values.svgGradientAngle ?? 135)}deg, ${values.svgGradientStartColor || '#10b981'}, ${values.svgGradientEndColor || '#f59e0b'})`,
                      }}
                    >
                      <span className="bg-slate-950/75 px-1.5 py-0.5 rounded">
                        FILL: url(#axis-laser-grad)
                      </span>
                      <span className="bg-rose-950/85 border border-rose-500/60 text-rose-200 px-1.5 py-0.5 rounded">
                        STROKE: #ef4444 (CUT)
                      </span>
                    </div>

                    {/* Gradient Type & Quick Presets */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onChange('svgGradientType', 'linear');
                        }}
                        className={`py-1 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          String(values.svgGradientType || 'linear') === 'linear'
                            ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-300'
                            : 'bg-[#0f172a] border-slate-800 text-slate-400'
                        }`}
                      >
                        تدرج خطي (Linear)
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onChange('svgGradientType', 'radial');
                        }}
                        className={`py-1 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          String(values.svgGradientType || 'linear') === 'radial'
                            ? 'bg-amber-500/20 border-amber-400/70 text-amber-300'
                            : 'bg-[#0f172a] border-slate-800 text-slate-400'
                        }`}
                      >
                        تدرج شعاعي (Radial)
                      </button>
                    </div>

                    {/* Color Pickers */}
                    <div className="grid grid-cols-2 gap-2">
                      <label className="bg-[#0f172a] border border-slate-800 rounded-lg p-1.5 flex items-center justify-between cursor-pointer">
                        <span className="text-[10px] font-bold text-slate-300">لون البداية</span>
                        <input
                          type="color"
                          value={String(values.svgGradientStartColor || '#10b981')}
                          onChange={(e) => onChange('svgGradientStartColor', e.target.value)}
                          className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                        />
                      </label>
                      <label className="bg-[#0f172a] border border-slate-800 rounded-lg p-1.5 flex items-center justify-between cursor-pointer">
                        <span className="text-[10px] font-bold text-slate-300">لون النهاية</span>
                        <input
                          type="color"
                          value={String(values.svgGradientEndColor || '#f59e0b')}
                          onChange={(e) => onChange('svgGradientEndColor', e.target.value)}
                          className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                        />
                      </label>
                    </div>

                    {/* Angle & Opacity Sliders */}
                    <div className="grid grid-cols-2 gap-2">
                      {String(values.svgGradientType || 'linear') === 'linear' && (
                        <div className="bg-[#0f172a] border border-slate-800 rounded-lg p-1.5">
                          <div className="flex items-center justify-between text-[10px] text-slate-300 mb-1">
                            <span>زاوية التدرج</span>
                            <span className="font-mono text-amber-300">
                              {Number(values.svgGradientAngle ?? 135)}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            step={15}
                            value={Number(values.svgGradientAngle ?? 135)}
                            onChange={(e) => onChange('svgGradientAngle', Number(e.target.value))}
                            className="w-full accent-emerald-500 h-1.5 cursor-pointer"
                          />
                        </div>
                      )}
                      <div
                        className={`bg-[#0f172a] border border-slate-800 rounded-lg p-1.5 ${
                          String(values.svgGradientType || 'linear') === 'radial' ? 'col-span-2' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-300 mb-1">
                          <span>شفافية التعبئة</span>
                          <span className="font-mono text-emerald-300">
                            {Math.round(Number(values.svgGradientOpacity ?? 0.35) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={Number(values.svgGradientOpacity ?? 0.35)}
                          onChange={(e) => onChange('svgGradientOpacity', Number(e.target.value))}
                          className="w-full accent-amber-500 h-1.5 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
              )}

              {/* Dogbone Fillets (Overcuts) for Finger Joints */}
              <div className="bg-[#090d16] border border-slate-700/80 rounded-xl p-2.5 space-y-2 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 flex items-center justify-center text-[11px] shrink-0">
                      <i className="fa-solid fa-crop-simple"></i>
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-100 truncate">
                        زوايا التفريغ للوصلات (Dogbone Fillets)
                      </div>
                      <div className="text-[10px] text-sky-400/90 font-semibold truncate">
                        توليد تلقائي للتجويفات الدائرية بالزوايا الداخلية 90°
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      const nextEnabled = !(
                        values.dogboneEnabled === true ||
                        values.dogboneEnabled === 'نعم' ||
                        values.dogboneEnabled === 'true'
                      );
                      onChange('dogboneEnabled', nextEnabled);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition-all cursor-pointer shrink-0 ${
                      values.dogboneEnabled === true ||
                      values.dogboneEnabled === 'نعم' ||
                      values.dogboneEnabled === 'true'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300 shadow-[0_0_10px_rgba(56,189,248,0.25)]'
                        : 'bg-[#0f172a] border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {values.dogboneEnabled === true ||
                    values.dogboneEnabled === 'نعم' ||
                    values.dogboneEnabled === 'true'
                      ? 'مفعّل ✓'
                      : 'تفعيل'}
                  </button>
                </div>

                {(values.dogboneEnabled === true ||
                  values.dogboneEnabled === 'نعم' ||
                  values.dogboneEnabled === 'true') && (
                  <div className="pt-2 border-t border-slate-800/90">
                    <div className="flex items-center justify-between text-[10px] text-slate-300 mb-1">
                      <span>نصف قطر التجويف (Dogbone Radius)</span>
                      <span className="font-mono text-sky-300">
                        {Number(values.dogboneRadius ?? 0.8).toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={3.0}
                      step={0.1}
                      value={Number(values.dogboneRadius ?? 0.8)}
                      onChange={(e) => onChange('dogboneRadius', Number(e.target.value))}
                      className="w-full accent-sky-400 h-1.5 cursor-pointer"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sticky Engineering Action Bar */}
      <div className="p-3 border-t border-[#212C3D] bg-[#0A0E15] flex flex-col gap-2">
        {onOpenBox3DPreview && (
          <div className={`grid gap-1.5 ${onOpenBoxAssemblyGuide ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                onOpenBox3DPreview();
              }}
              title="فتح المعاينة ثلاثية الأبعاد 3D التفاعلية للتصميم وفحص الأبعاد والسماكة والتعشيق مباشرة"
              className="w-full py-2 px-2.5 rounded bg-[#111D2E] hover:bg-[#172840] border border-[#38BDF8]/45 hover:border-[#38BDF8] text-[#BAE6FD] text-[11px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <i className="fa-solid fa-cube text-[#38BDF8] text-[10px]"></i>
              <span>معاينة 3D</span>
            </button>
            {onOpenBoxAssemblyGuide && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenBoxAssemblyGuide();
                }}
                title="فتح دليل التجميع التفاعلي خطوة بخطوة لتوضيح ترتيب الأصابع ومواضع الغراء"
                className="w-full py-2 px-2.5 rounded bg-[#1A1614] hover:bg-[#261E19] border border-[#D98A54]/50 hover:border-[#D98A54] text-[#F3B58A] text-[11px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <i className="fa-solid fa-list-check text-[#D98A54] text-[10px]"></i>
                <span>دليل التجميع</span>
              </button>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onGenerate();
          }}
          title="تثبيت القطعة الحالية وإضافة قطعة جديدة مستقلة للوح 1200×800 مم"
          className="btn-primary w-full py-2 px-3 rounded text-[11.5px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <i className="fa-solid fa-plus text-[10px]"></i>
          <span>إضافة قطعة جديدة للوح</span>
        </button>
      </div>
    </aside>
  );
});
