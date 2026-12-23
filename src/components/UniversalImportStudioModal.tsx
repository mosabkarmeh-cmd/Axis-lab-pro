import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CategoriesConfig } from '../engines/AxisLab_CategoryRegistry_Final_3D';
import { ParsedDxfPolyline } from '../engines/AxisLab_DxfImporter';
import {
  applyRasterEditsToAsset,
  applyVectorEditsToAsset,
  parseUniversalFile,
  splitAssetIntoNestableParts,
  SplitNestablePartResult,
  UniversalImportedAsset,
  UniversalRasterEditOptions,
  UniversalVectorEditOptions,
} from '../engines/AxisLab_UniversalImportEngine';
import {
  CUSTOM_SAVED_MENU_KEY,
  ProgramArchiveItem,
} from '../engines/AxisLab_ArchiveStore';
import { buildFileBatchFingerprint } from '../engines/AxisLab_SmartPlacement';

export interface StudioInsertPayload {
  name: string;
  svg: string;
  dxf: string;
  polylines: ParsedDxfPolyline[];
  widthMm: number;
  heightMm: number;
  format: string;
  sourceKind: 'vector' | 'raster';
  fileName: string;
  rasterPayload?: any;
  rasterOptions?: UniversalRasterEditOptions;
}

interface UniversalImportStudioModalProps {
  open: boolean;
  onClose: () => void;
  sheetWidthMm: number;
  sheetHeightMm: number;
  initialAsset?: UniversalImportedAsset | null;
  initialFiles?: File[] | null;
  editingCanvasItemId?: string | null;
  editingArchiveItemId?: string | null;
  onInsertItems: (
    items: StudioInsertPayload[],
    options: { autoNest?: boolean; replaceCanvasItemId?: string | null }
  ) => void;
  onSaveToArchive: (item: ProgramArchiveItem) => Promise<void> | void;
}

const TRACE_MODE_OPTIONS = [
  'Black & White (Potrace)',
  'Outline Cut Only',
  'Stencil Laser Cut (Bridges)',
  'Multi-Layer 3D Colors',
  'Edges / Line Art (Sobel)',
  'Engrave Cross-Hatch (تظليل حفر)',
  'Halftone Laser Dots (هافتون نقاط ودوائر حفر)',
  'FM Wave Scanlines (حفر موجي متصل عالي السرعة)',
  'Dithered Stipple Engrave (تنقيط ليزري فلويد-شتاينبرغ)',
];

export const UniversalImportStudioModal: React.FC<UniversalImportStudioModalProps> = ({
  open,
  onClose,
  sheetWidthMm,
  sheetHeightMm,
  initialAsset,
  initialFiles,
  editingCanvasItemId,
  editingArchiveItemId,
  onInsertItems,
  onSaveToArchive,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [assets, setAssets] = useState<UniversalImportedAsset[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [basePolylinesMap, setBasePolylinesMap] = useState<Record<string, ParsedDxfPolyline[]>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [activeSideTab, setActiveSideTab] = useState<'edit' | 'archive'>('edit');

  // Archive save form state
  const [archiveMenuKey, setArchiveMenuKey] = useState<string>(CUSTOM_SAVED_MENU_KEY);
  const [pinToProgramMenu, setPinToProgramMenu] = useState<boolean>(true);
  const [archiveNotes, setArchiveNotes] = useState<string>('');
  const [archiveTagsInput, setArchiveTagsInput] = useState<string>('');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const isIngestingRef = useRef<boolean>(false);
  const lastProcessedBatchKeyRef = useRef<string>('');
  const lastAssetIdRef = useRef<string>('');
  const activeAsset = assets[activeIndex] || null;

  const menuCategoryOptions = useMemo(() => {
    const builtIn = Object.entries(CategoriesConfig).map(([key, cat]) => ({
      key,
      label: cat.title,
    }));
    return [
      { key: CUSTOM_SAVED_MENU_KEY, label: 'قائمة التصاميم المحفوظة (مكتبتي)' },
      ...builtIn,
    ];
  }, []);

  useEffect(() => {
    if (!open) {
      // Clear idempotency keys on close so re-opening later with a fresh file works cleanly
      lastProcessedBatchKeyRef.current = '';
      lastAssetIdRef.current = '';
      isIngestingRef.current = false;
      return;
    }
    setErrorMessage(null);
    setSaveFeedback(null);
    if (initialAsset) {
      if (lastAssetIdRef.current === initialAsset.id) return;
      lastAssetIdRef.current = initialAsset.id;
      setAssets([initialAsset]);
      setActiveIndex(0);
      setBasePolylinesMap({ [initialAsset.id]: initialAsset.polylines });
      setArchiveNotes('');
      setArchiveTagsInput(initialAsset.format);
      setActiveSideTab('edit');
    } else if (initialFiles && initialFiles.length > 0) {
      const batchKey = buildFileBatchFingerprint(initialFiles);
      if (batchKey && batchKey === lastProcessedBatchKeyRef.current) return;
      lastProcessedBatchKeyRef.current = batchKey;
      handleIngestFiles(initialFiles);
    }
  }, [open, initialAsset, initialFiles]);

  const handleIngestFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    if (isIngestingRef.current) return;
    isIngestingRef.current = true;
    setIsLoading(true);
    setErrorMessage(null);
    setSaveFeedback(null);
    const files = Array.from(fileList);
    const parsedBatch: UniversalImportedAsset[] = [];
    const newBaseMap: Record<string, ParsedDxfPolyline[]> = {};
    const errors: string[] = [];

    try {
      for (const file of files) {
        try {
          const asset = await parseUniversalFile(file, sheetWidthMm, sheetHeightMm);
          parsedBatch.push(asset);
          newBaseMap[asset.id] = asset.polylines;
        } catch (err: any) {
          errors.push(`${file.name}: ${err?.message || 'تعذر قراءة الملف'}`);
        }
      }

      if (parsedBatch.length > 0) {
        setAssets((prev) => {
          const existingFingerprints = new Set(
            prev.map((a) => `${a.fileName}|${Math.round(a.widthMm)}x${Math.round(a.heightMm)}|${a.format}`)
          );
          const uniqueBatch = parsedBatch.filter(
            (a) => !existingFingerprints.has(`${a.fileName}|${Math.round(a.widthMm)}x${Math.round(a.heightMm)}|${a.format}`)
          );
          if (uniqueBatch.length === 0) return prev;
          const next = [...prev, ...uniqueBatch];
          setActiveIndex(prev.length);
          return next;
        });
        setBasePolylinesMap((prev) => ({ ...prev, ...newBaseMap }));
        setArchiveTagsInput(parsedBatch[0].format);
      }
      if (errors.length > 0) {
        setErrorMessage(errors.join(' | '));
      }
    } finally {
      setIsLoading(false);
      isIngestingRef.current = false;
    }
  };

  const updateActiveVectorOptions = (patch: Partial<UniversalVectorEditOptions>) => {
    if (!activeAsset) return;
    const basePolys = basePolylinesMap[activeAsset.id] || activeAsset.polylines;
    const nextOpts: UniversalVectorEditOptions = {
      ...activeAsset.vectorOptions,
      ...patch,
    };
    const rebuilt = applyVectorEditsToAsset(
      basePolys,
      nextOpts,
      activeAsset.sourceKind,
      sheetWidthMm,
      sheetHeightMm,
      activeAsset.unsupportedSummaryLabels
    );
    const updated: UniversalImportedAsset = {
      ...activeAsset,
      polylines: rebuilt.polylines,
      svg: rebuilt.svg,
      dxf: rebuilt.dxf,
      widthMm: rebuilt.widthMm,
      heightMm: rebuilt.heightMm,
      understanding: rebuilt.understanding,
      vectorOptions: {
        ...nextOpts,
        targetWidthMm: Math.round(rebuilt.widthMm),
        targetHeightMm: Math.round(rebuilt.heightMm),
      },
    };
    setAssets((prev) => prev.map((a, i) => (i === activeIndex ? updated : a)));
  };

  const updateActiveRasterOptions = (patch: Partial<UniversalRasterEditOptions>) => {
    if (!activeAsset || !activeAsset.rasterPayload || !activeAsset.rasterOptions) return;
    const nextRasterOpts: UniversalRasterEditOptions = {
      ...activeAsset.rasterOptions,
      ...patch,
    };
    const traced = applyRasterEditsToAsset(
      activeAsset.rasterPayload,
      nextRasterOpts,
      sheetWidthMm,
      sheetHeightMm
    );
    const updated: UniversalImportedAsset = {
      ...activeAsset,
      polylines: traced.polylines,
      svg: traced.svg,
      dxf: traced.dxf,
      widthMm: traced.widthMm,
      heightMm: traced.heightMm,
      understanding: traced.understanding,
      rasterOptions: nextRasterOpts,
      vectorOptions: {
        ...activeAsset.vectorOptions,
        targetWidthMm: Math.round(traced.widthMm),
        targetHeightMm: Math.round(traced.heightMm),
      },
    };
    setBasePolylinesMap((prev) => ({ ...prev, [activeAsset.id]: traced.polylines }));
    setAssets((prev) => prev.map((a, i) => (i === activeIndex ? updated : a)));
  };

  const handleRenameActive = (nextName: string) => {
    if (!activeAsset) return;
    setAssets((prev) =>
      prev.map((a, i) => (i === activeIndex ? { ...a, displayName: nextName } : a))
    );
  };

  const handleFitToSheet = () => {
    if (!activeAsset) return;
    const maxW = Math.max(40, sheetWidthMm - 30);
    const maxH = Math.max(40, sheetHeightMm - 30);
    const scale = Math.min(maxW / Math.max(1, activeAsset.widthMm), maxH / Math.max(1, activeAsset.heightMm));
    const targetW = Math.max(10, Math.round(activeAsset.widthMm * scale));
    if (activeAsset.sourceKind === 'raster' && activeAsset.rasterPayload) {
      updateActiveRasterOptions({ widthMm: Math.min(500, targetW) });
    } else {
      updateActiveVectorOptions({ targetWidthMm: targetW, lockAspectRatio: true });
    }
  };

  const handleScalePercent = (pct: number) => {
    if (!activeAsset) return;
    const nextW = Math.max(10, Math.round((activeAsset.widthMm * pct) / 100));
    if (activeAsset.sourceKind === 'raster' && activeAsset.rasterPayload) {
      updateActiveRasterOptions({ widthMm: Math.max(30, Math.min(800, nextW)) });
    } else {
      updateActiveVectorOptions({ targetWidthMm: nextW, lockAspectRatio: true });
    }
  };

  const buildPayloadFromAsset = (asset: UniversalImportedAsset): StudioInsertPayload => ({
    name: asset.displayName || asset.fileName,
    svg: asset.svg,
    dxf: asset.dxf,
    polylines: asset.polylines,
    widthMm: asset.widthMm,
    heightMm: asset.heightMm,
    format: asset.format,
    sourceKind: asset.sourceKind,
    fileName: asset.fileName,
    rasterPayload: asset.rasterPayload,
    rasterOptions: asset.rasterOptions,
  });

  const handleInsertCurrent = (autoNest: boolean) => {
    if (!activeAsset) return;
    onInsertItems([buildPayloadFromAsset(activeAsset)], {
      autoNest,
      replaceCanvasItemId: editingCanvasItemId || null,
    });
    onClose();
  };

  const handleInsertAllAssets = (autoNest: boolean) => {
    if (assets.length === 0) return;
    onInsertItems(
      assets.map((a) => buildPayloadFromAsset(a)),
      { autoNest, replaceCanvasItemId: null }
    );
    onClose();
  };

  const handleSplitAndInsert = (autoNest: boolean) => {
    if (!activeAsset) return;
    const parts: SplitNestablePartResult[] = splitAssetIntoNestableParts(
      activeAsset.polylines,
      activeAsset.displayName || activeAsset.fileName,
      activeAsset.vectorOptions.overrideLayer || 'AUTO'
    );
    if (parts.length === 0) return;
    const payloads: StudioInsertPayload[] = parts.map((p) => ({
      name: p.name,
      svg: p.svg,
      dxf: p.dxf,
      polylines: p.polylines,
      widthMm: p.widthMm,
      heightMm: p.heightMm,
      format: activeAsset.format,
      sourceKind: activeAsset.sourceKind,
      fileName: activeAsset.fileName,
    }));
    onInsertItems(payloads, { autoNest, replaceCanvasItemId: null });
    onClose();
  };

  const handleSaveArchiveClick = async () => {
    if (!activeAsset) return;
    const tags = archiveTagsInput
      .split(/[,،]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const archiveRecord: ProgramArchiveItem = {
      id: editingArchiveItemId || `arch-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      name: (activeAsset.displayName || activeAsset.fileName).trim() || 'تصميم مستورد',
      originalFileName: activeAsset.fileName,
      format: activeAsset.format,
      sourceKind: activeAsset.sourceKind,
      menuCategoryKey: archiveMenuKey,
      pinnedToProgramMenu: pinToProgramMenu,
      svg: activeAsset.svg,
      dxf: activeAsset.dxf,
      polylines: activeAsset.polylines,
      widthMm: activeAsset.widthMm,
      heightMm: activeAsset.heightMm,
      partsCount: activeAsset.understanding.disconnectedPartsCount,
      cutCount: activeAsset.understanding.cutCount,
      scoreCount: activeAsset.understanding.scoreCount,
      engraveCount: activeAsset.understanding.engraveCount,
      archetypeLabelAr: activeAsset.understanding.archetypeLabelAr,
      notes: archiveNotes.trim(),
      tags: tags.length > 0 ? tags : [activeAsset.format],
      understanding: activeAsset.understanding,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await onSaveToArchive(archiveRecord);
    setSaveFeedback(
      pinToProgramMenu
        ? 'تم الحفظ في أرشيف البرنامج وتثبيته داخل القائمة المختارة بنجاح.'
        : 'تم الحفظ في أرشيف البرنامج بنجاح.'
    );
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-[#16181C] border border-[#2A2E35] rounded-xl shadow-2xl flex flex-col overflow-hidden text-[#EAECEF]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-[#2A2E35] bg-[#0F1012] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-[#EAECEF] truncate">
              {editingCanvasItemId
                ? 'تعديل وتحليل الملف الهندسي (CAD / Vector Editor)'
                : 'استوديو استيراد وفهم وتعديل الملفات (CAD · DXF · SVG · PNG · JPEG)'}
            </h2>
            <p className="text-[11px] text-[#9298A4] mt-0.5 truncate">
              قراءة وتحليل هندسي ذكي للمسارات والطبقات، تعديل الأبعاد وتفكيك الأجزاء، تعشيش فوري، وحفظ دائم في أرشيف وقوائم البرنامج
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".cad,.dxf,.dwg,.plt,.hpgl,.nc,.gcode,.gc,.tap,.svg,.png,.jpg,.jpeg,.webp,.bmp,.json,image/svg+xml,image/png,image/jpeg"
              onChange={(e) => {
                handleIngestFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-[#1E2126] hover:bg-[#252930] border border-[#2A2E35] text-xs font-bold text-[#EAECEF] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <i className="fa-solid fa-folder-open text-[#C87D55]"></i>
              <span>إضافة ملفات</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-lg bg-[#1E2126] hover:bg-[#252930] border border-[#2A2E35] text-[#9298A4] hover:text-white flex items-center justify-center cursor-pointer"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>

        {/* Multi-file strip if more than 1 file loaded */}
        {assets.length > 1 && (
          <div className="px-5 py-2 border-b border-[#2A2E35] bg-[#121418] flex items-center gap-1.5 overflow-x-auto shrink-0">
            {assets.map((asset, idx) => (
              <button
                key={asset.id}
                type="button"
                onClick={() => {
                  setActiveIndex(idx);
                  setSaveFeedback(null);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  idx === activeIndex
                    ? 'bg-[#C87D55] text-[#0F1012]'
                    : 'bg-[#1E2126] text-[#9298A4] hover:text-[#EAECEF]'
                }`}
              >
                <span className="font-mono text-[10px]">{asset.format}</span>
                <span className="max-w-[140px] truncate">{asset.displayName}</span>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setAssets((prev) => prev.filter((_, i) => i !== idx));
                    setActiveIndex((prevIdx) => Math.max(0, prevIdx > idx ? prevIdx - 1 : Math.min(prevIdx, assets.length - 2)));
                  }}
                  className="opacity-70 hover:opacity-100 mr-0.5"
                >
                  ×
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Error banner */}
        {errorMessage && (
          <div className="mx-5 mt-3 px-3.5 py-2.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation text-rose-400"></i>
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-rose-300 hover:text-white cursor-pointer"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        )}

        {/* Main Body */}
        {!activeAsset ? (
          <div className="flex-1 p-8 flex items-center justify-center">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                handleIngestFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`w-full max-w-2xl border-2 border-dashed rounded-xl p-10 text-center transition-colors cursor-pointer ${
                isDragOver
                  ? 'border-[#C87D55] bg-[#C87D55]/10'
                  : 'border-[#2A2E35] bg-[#0F1012] hover:border-[#C87D55]/60'
              }`}
            >
              <div className="w-14 h-14 mx-auto rounded-xl bg-[#1E2126] border border-[#2A2E35] flex items-center justify-center text-[#C87D55] text-2xl mb-4">
                <i className={`fa-solid ${isLoading ? 'fa-spinner fa-spin' : 'fa-file-import'}`}></i>
              </div>
              <h3 className="text-base font-extrabold text-[#EAECEF]">
                {isLoading
                  ? 'جاري قراءة وتحليل الملفات هندسياً...'
                  : 'اسحب وأفلت ملفات CAD أو DXF أو SVG أو الصور هنا'}
              </h3>
              <p className="text-xs text-[#9298A4] mt-2 leading-relaxed max-w-lg mx-auto">
                يدعم البرنامج التحليل الهندسي المباشر لملفات{' '}
                <span className="font-mono text-[#EAECEF]">.DXF · .CAD · .PLT · .NC · .SVG · .PNG · .JPEG</span>{' '}
                مع قراءة الطبقات (CUT / SCORE / ENGRAVE)، تفكيك الأجزاء للتعشيش، وتحويل الصور بالذكاء الهندسي.
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                <span className="px-4 py-2 rounded-lg bg-[#C87D55] text-[#0F1012] text-xs font-extrabold">
                  اختيار ملفات من الجهاز
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_360px] overflow-hidden min-h-0">
            {/* Preview & Geometric Understanding Pane */}
            <div className="flex flex-col overflow-y-auto p-4 gap-3.5 bg-[#0F1012] border-l border-[#2A2E35]">
              {/* Live Vector CAD Viewport */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  handleIngestFiles(e.dataTransfer.files);
                }}
                className={`relative min-h-[270px] flex-1 rounded-xl border bg-[#121418] overflow-hidden flex items-center justify-center p-5 ${
                  isDragOver ? 'border-[#C87D55]' : 'border-[#2A2E35]'
                }`}
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              >
                <div
                  className="w-full h-full max-h-[340px] flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-[320px] [&>svg]:w-auto [&>svg]:h-auto"
                  dangerouslySetInnerHTML={{ __html: activeAsset.svg }}
                />

                {/* Top-left crisp readout */}
                <div className="absolute top-2.5 left-3 flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#9298A4]">
                  <span className="text-[#EAECEF] font-bold">{activeAsset.format}</span>
                  <span>·</span>
                  <span className="text-[#C87D55] font-bold">
                    {activeAsset.widthMm} × {activeAsset.heightMm} mm
                  </span>
                  <span>·</span>
                  <span>{activeAsset.understanding.totalPaths} مسار</span>
                </div>

                {/* Bottom-right layer legend */}
                <div className="absolute bottom-2.5 right-3 flex items-center gap-3 text-[10px] font-mono tabular-nums text-[#9298A4]">
                  <span className="text-red-400">CUT {activeAsset.understanding.cutCount}</span>
                  <span className="text-blue-400">SCORE {activeAsset.understanding.scoreCount}</span>
                  <span className="text-amber-400">ENGRAVE {activeAsset.understanding.engraveCount}</span>
                </div>
              </div>

              {/* Geometric Understanding Report */}
              <div className="rounded-xl border border-[#2A2E35] bg-[#16181C] p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-extrabold text-[#EAECEF]">
                      الفهم والتحليل الهندسي: {activeAsset.understanding.archetypeLabelAr}
                    </div>
                    <p className="text-[11px] text-[#9298A4] mt-0.5">
                      {activeAsset.understanding.summaryAr}
                    </p>
                    {activeAsset.diagnosticNote && (
                      <p className="text-[10.5px] text-[#C87D55] mt-1">
                        {activeAsset.diagnosticNote}
                      </p>
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-bold shrink-0 ${
                      activeAsset.understanding.fitsStandardSheet
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {activeAsset.understanding.fitsStandardSheet ? 'ملائم للوح' : 'أكبر من اللوح'}
                  </span>
                </div>

                {/* Clean Tabular Metrics Grid */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-2.5 border-t border-[#2A2E35] text-right">
                  <div>
                    <div className="text-[10px] text-[#9298A4]">الأبعاد</div>
                    <div className="text-xs font-mono font-bold tabular-nums text-[#EAECEF]">
                      {Math.round(activeAsset.widthMm)}×{Math.round(activeAsset.heightMm)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#9298A4]">الأجزاء المستقلة</div>
                    <div className="text-xs font-mono font-bold tabular-nums text-[#C87D55]">
                      {activeAsset.understanding.disconnectedPartsCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#9298A4]">مغلقة / مفتوحة</div>
                    <div className="text-xs font-mono font-bold tabular-nums text-[#EAECEF]">
                      {activeAsset.understanding.closedPathsCount} / {activeAsset.understanding.openPathsCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#9298A4]">ثقوب داخلية</div>
                    <div className="text-xs font-mono font-bold tabular-nums text-[#EAECEF]">
                      {activeAsset.understanding.innerHolesCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#9298A4]">طول القص</div>
                    <div className="text-xs font-mono font-bold tabular-nums text-[#EAECEF]">
                      {activeAsset.understanding.cutPathLengthMm} mm
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#9298A4]">الزمن التقديري</div>
                    <div className="text-xs font-mono font-bold tabular-nums text-[#EAECEF]">
                      {activeAsset.understanding.estimatedCutTimeSec}s
                    </div>
                  </div>
                </div>

                {/* Warnings & Quick Auto-Fix Actions */}
                {(activeAsset.understanding.warnings.length > 0 ||
                  activeAsset.understanding.recommendations.length > 0) && (
                  <div className="pt-2.5 border-t border-[#2A2E35] space-y-2">
                    {activeAsset.understanding.warnings.map((w, i) => (
                      <div key={`w-${i}`} className="text-[11px] text-amber-300 flex items-start gap-1.5">
                        <i className="fa-solid fa-triangle-exclamation mt-0.5 text-amber-400 shrink-0"></i>
                        <span>{w}</span>
                      </div>
                    ))}
                    {activeAsset.understanding.recommendations.map((r, i) => (
                      <div key={`r-${i}`} className="text-[11px] text-[#9298A4] flex items-start gap-1.5">
                        <i className="fa-solid fa-lightbulb mt-0.5 text-[#C87D55] shrink-0"></i>
                        <span>{r}</span>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {!activeAsset.understanding.fitsStandardSheet && (
                        <button
                          type="button"
                          onClick={handleFitToSheet}
                          className="px-2.5 py-1 rounded-md bg-[#C87D55]/20 border border-[#C87D55] text-[10.5px] font-bold text-[#EAECEF] hover:bg-[#C87D55]/30 cursor-pointer"
                        >
                          ملاءمة للوح تلقائياً
                        </button>
                      )}
                      {activeAsset.understanding.openPathsCount > 0 && activeAsset.sourceKind === 'vector' && (
                        <button
                          type="button"
                          onClick={() => updateActiveVectorOptions({ closeOpenPathsToleranceMm: 2.0 })}
                          className="px-2.5 py-1 rounded-md bg-[#1E2126] border border-[#2A2E35] text-[10.5px] font-bold text-[#EAECEF] hover:border-[#C87D55] cursor-pointer"
                        >
                          إغلاق المسارات المفتوحة (≤ 2mm)
                        </button>
                      )}
                      {activeAsset.understanding.cutCount === 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            activeAsset.sourceKind === 'raster' && activeAsset.rasterPayload
                              ? updateActiveRasterOptions({ overrideLayer: 'CUT' })
                              : updateActiveVectorOptions({ overrideLayer: 'CUT' })
                          }
                          className="px-2.5 py-1 rounded-md bg-[#1E2126] border border-[#2A2E35] text-[10.5px] font-bold text-[#EAECEF] hover:border-[#C87D55] cursor-pointer"
                        >
                          تحويل المسارات لطبقة القص (CUT)
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Controls Panel: Edit vs Archive Save */}
            <div className="flex flex-col bg-[#16181C] overflow-hidden min-h-0">
              <div className="p-2.5 border-b border-[#2A2E35] bg-[#0F1012] grid grid-cols-2 gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveSideTab('edit')}
                  className={`py-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                    activeSideTab === 'edit'
                      ? 'bg-[#C87D55] text-[#0F1012]'
                      : 'bg-[#1E2126] text-[#9298A4] hover:text-[#EAECEF]'
                  }`}
                >
                  التعديل الهندسي
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSideTab('archive')}
                  className={`py-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                    activeSideTab === 'archive'
                      ? 'bg-[#C87D55] text-[#0F1012]'
                      : 'bg-[#1E2126] text-[#9298A4] hover:text-[#EAECEF]'
                  }`}
                >
                  الحفظ في الأرشيف والقوائم
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {/* Asset Name */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#9298A4] block">اسم التصميم</label>
                  <input
                    type="text"
                    value={activeAsset.displayName}
                    onChange={(e) => handleRenameActive(e.target.value)}
                    className="w-full bg-[#0F1012] border border-[#2A2E35] focus:border-[#C87D55] rounded-lg px-3 py-2 text-xs text-[#EAECEF] focus:outline-none"
                  />
                </div>

                {activeSideTab === 'edit' ? (
                  <>
                    {/* Raster-Specific Live Tracing Controls */}
                    {activeAsset.sourceKind === 'raster' && activeAsset.rasterOptions && (
                      <div className="space-y-3 pb-3 border-b border-[#2A2E35]">
                        <div className="text-xs font-extrabold text-[#C87D55]">
                          إعدادات تحويل الصورة إلى فيكتور (PNG / JPEG)
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-[#9298A4] block">طور التتبع والحفر</label>
                          <select
                            value={activeAsset.rasterOptions.traceMode}
                            onChange={(e) => updateActiveRasterOptions({ traceMode: e.target.value })}
                            className="w-full bg-[#0F1012] border border-[#2A2E35] rounded-lg px-2.5 py-1.5 text-xs text-[#EAECEF]"
                          >
                            {TRACE_MODE_OPTIONS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#9298A4]">عتبة العزل (Threshold)</span>
                            <span className="font-mono text-[#C87D55]">{activeAsset.rasterOptions.threshold}</span>
                          </div>
                          <input
                            type="range"
                            min={20}
                            max={240}
                            step={2}
                            value={activeAsset.rasterOptions.threshold}
                            onChange={(e) => updateActiveRasterOptions({ threshold: Number(e.target.value) })}
                            className="w-full accent-[#C87D55] cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#9298A4]">التباين (Contrast)</span>
                            <span className="font-mono text-[#C87D55]">{activeAsset.rasterOptions.contrast}</span>
                          </div>
                          <input
                            type="range"
                            min={-50}
                            max={100}
                            step={5}
                            value={activeAsset.rasterOptions.contrast}
                            onChange={(e) => updateActiveRasterOptions({ contrast: Number(e.target.value) })}
                            className="w-full accent-[#C87D55] cursor-pointer"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px]">
                              <span className="text-[#9298A4]">التنعيم</span>
                              <span className="font-mono">{activeAsset.rasterOptions.smoothing}</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={3}
                              step={0.5}
                              value={activeAsset.rasterOptions.smoothing}
                              onChange={(e) => updateActiveRasterOptions({ smoothing: Number(e.target.value) })}
                              className="w-full accent-[#C87D55] cursor-pointer"
                            />
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px]">
                              <span className="text-[#9298A4]">تصفية الشوائب</span>
                              <span className="font-mono">{activeAsset.rasterOptions.turdSize}</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={20}
                              step={1}
                              value={activeAsset.rasterOptions.turdSize}
                              onChange={(e) => updateActiveRasterOptions({ turdSize: Number(e.target.value) })}
                              className="w-full accent-[#C87D55] cursor-pointer"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-4 pt-1">
                          <label className="flex items-center gap-1.5 text-xs text-[#EAECEF] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={activeAsset.rasterOptions.invert}
                              onChange={(e) => updateActiveRasterOptions({ invert: e.target.checked })}
                              className="accent-[#C87D55]"
                            />
                            <span>عكس الألوان</span>
                          </label>
                          <label className="flex items-center gap-1.5 text-xs text-[#EAECEF] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={activeAsset.rasterOptions.addFrame}
                              onChange={(e) => updateActiveRasterOptions({ addFrame: e.target.checked })}
                              className="accent-[#C87D55]"
                            />
                            <span>إطار قص خارجي</span>
                          </label>
                        </div>
                      </div>
                    )}

                    {/* Dimensions & Scaling */}
                    <div className="space-y-2.5 pb-3 border-b border-[#2A2E35]">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-[#EAECEF]">الأبعاد والمقياس (مم)</span>
                        {activeAsset.sourceKind === 'vector' && (
                          <label className="flex items-center gap-1.5 text-[11px] text-[#9298A4] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={activeAsset.vectorOptions.lockAspectRatio !== false}
                              onChange={(e) =>
                                updateActiveVectorOptions({ lockAspectRatio: e.target.checked })
                              }
                              className="accent-[#C87D55]"
                            />
                            <span>قفل النسبة</span>
                          </label>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] text-[#9298A4] block mb-1">العرض (mm)</label>
                          <input
                            type="number"
                            min={10}
                            max={2000}
                            value={Math.round(activeAsset.widthMm)}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              if (!Number.isFinite(v) || v < 10) return;
                              if (activeAsset.sourceKind === 'raster' && activeAsset.rasterPayload) {
                                updateActiveRasterOptions({ widthMm: Math.min(800, v) });
                              } else {
                                updateActiveVectorOptions({ targetWidthMm: v });
                              }
                            }}
                            className="w-full bg-[#0F1012] border border-[#2A2E35] rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#EAECEF]"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-[#9298A4] block mb-1">الارتفاع (mm)</label>
                          <input
                            type="number"
                            min={10}
                            max={2000}
                            disabled={
                              activeAsset.sourceKind === 'raster' ||
                              activeAsset.vectorOptions.lockAspectRatio !== false
                            }
                            value={Math.round(activeAsset.heightMm)}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              if (!Number.isFinite(v) || v < 10) return;
                              updateActiveVectorOptions({ targetHeightMm: v, lockAspectRatio: false });
                            }}
                            className="w-full bg-[#0F1012] border border-[#2A2E35] disabled:opacity-50 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#EAECEF]"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[50, 150, 200].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => handleScalePercent(pct)}
                            className="py-1 rounded bg-[#1E2126] hover:bg-[#252930] border border-[#2A2E35] text-[10.5px] font-mono text-[#EAECEF] cursor-pointer"
                          >
                            {pct}%
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={handleFitToSheet}
                          className="py-1 rounded bg-[#C87D55]/20 hover:bg-[#C87D55]/30 border border-[#C87D55]/60 text-[10px] font-bold text-[#EAECEF] cursor-pointer"
                        >
                          ملاءمة اللوح
                        </button>
                      </div>
                    </div>

                    {/* Orientation & Mirroring (Vector) */}
                    {activeAsset.sourceKind === 'vector' && (
                      <div className="space-y-2 pb-3 border-b border-[#2A2E35]">
                        <div className="text-xs font-extrabold text-[#EAECEF]">التدوير والانعكاس</div>
                        <div className="grid grid-cols-4 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveVectorOptions({
                                rotationDeg: ((activeAsset.vectorOptions.rotationDeg || 0) - 90 + 360) % 360,
                              })
                            }
                            className="py-1.5 rounded bg-[#1E2126] hover:bg-[#252930] border border-[#2A2E35] text-[11px] font-bold cursor-pointer"
                          >
                            -90°
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveVectorOptions({
                                rotationDeg: ((activeAsset.vectorOptions.rotationDeg || 0) + 90) % 360,
                              })
                            }
                            className="py-1.5 rounded bg-[#1E2126] hover:bg-[#252930] border border-[#2A2E35] text-[11px] font-bold cursor-pointer"
                          >
                            +90°
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveVectorOptions({
                                flipX: !activeAsset.vectorOptions.flipX,
                              })
                            }
                            className={`py-1.5 rounded border text-[11px] font-bold cursor-pointer ${
                              activeAsset.vectorOptions.flipX
                                ? 'bg-[#C87D55]/20 border-[#C87D55] text-[#EAECEF]'
                                : 'bg-[#1E2126] border-[#2A2E35] text-[#9298A4]'
                            }`}
                          >
                            قلب أفقي
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveVectorOptions({
                                flipY: !activeAsset.vectorOptions.flipY,
                              })
                            }
                            className={`py-1.5 rounded border text-[11px] font-bold cursor-pointer ${
                              activeAsset.vectorOptions.flipY
                                ? 'bg-[#C87D55]/20 border-[#C87D55] text-[#EAECEF]'
                                : 'bg-[#1E2126] border-[#2A2E35] text-[#9298A4]'
                            }`}
                          >
                            قلب رأسي
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Layer Mapping & CAD Cleanup */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-extrabold text-[#EAECEF]">طبقات الليزر وتنظيف المسارات</div>
                      <select
                        value={
                          activeAsset.sourceKind === 'raster' && activeAsset.rasterOptions
                            ? activeAsset.rasterOptions.overrideLayer
                            : activeAsset.vectorOptions.overrideLayer || 'AUTO'
                        }
                        onChange={(e) => {
                          const v = e.target.value as 'AUTO' | 'CUT' | 'SCORE' | 'ENGRAVE';
                          if (activeAsset.sourceKind === 'raster' && activeAsset.rasterPayload) {
                            updateActiveRasterOptions({ overrideLayer: v });
                          } else {
                            updateActiveVectorOptions({ overrideLayer: v });
                          }
                        }}
                        className="w-full bg-[#0F1012] border border-[#2A2E35] rounded-lg px-2.5 py-1.5 text-xs text-[#EAECEF]"
                      >
                        <option value="AUTO">تلقائي حسب ألوان وطبقات الملف (AUTO)</option>
                        <option value="CUT">توحيد الكل على طبقة القص (CUT)</option>
                        <option value="SCORE">توحيد الكل على طبقة الترقيم (SCORE)</option>
                        <option value="ENGRAVE">توحيد الكل على طبقة الحفر (ENGRAVE)</option>
                      </select>

                      {activeAsset.sourceKind === 'vector' && (
                        <>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <label className="flex items-center gap-1.5 text-[11px] text-red-400 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeAsset.vectorOptions.includeCut !== false}
                                onChange={(e) =>
                                  updateActiveVectorOptions({ includeCut: e.target.checked })
                                }
                                className="accent-red-500"
                              />
                              <span>CUT</span>
                            </label>
                            <label className="flex items-center gap-1.5 text-[11px] text-blue-400 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeAsset.vectorOptions.includeScore !== false}
                                onChange={(e) =>
                                  updateActiveVectorOptions({ includeScore: e.target.checked })
                                }
                                className="accent-blue-500"
                              />
                              <span>SCORE</span>
                            </label>
                            <label className="flex items-center gap-1.5 text-[11px] text-amber-400 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeAsset.vectorOptions.includeEngrave !== false}
                                onChange={(e) =>
                                  updateActiveVectorOptions({ includeEngrave: e.target.checked })
                                }
                                className="accent-amber-500"
                              />
                              <span>ENGRAVE</span>
                            </label>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <label className="flex items-center gap-1.5 text-xs text-[#EAECEF] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(activeAsset.vectorOptions.addOuterFrame)}
                                onChange={(e) =>
                                  updateActiveVectorOptions({ addOuterFrame: e.target.checked })
                                }
                                className="accent-[#C87D55]"
                              />
                              <span>إضافة إطار قص خارجي</span>
                            </label>
                            <select
                              value={activeAsset.vectorOptions.closeOpenPathsToleranceMm || 0}
                              onChange={(e) =>
                                updateActiveVectorOptions({
                                  closeOpenPathsToleranceMm: Number(e.target.value),
                                })
                              }
                              title="سماحية إغلاق المسارات المفتوحة"
                              className="bg-[#0F1012] border border-[#2A2E35] rounded px-2 py-1 text-[10.5px] text-[#9298A4]"
                            >
                              <option value={0}>بدون إغلاق تلقائي</option>
                              <option value={0.5}>إغلاق ≤ 0.5mm</option>
                              <option value={2}>إغلاق ≤ 2mm</option>
                              <option value={5}>إغلاق ≤ 5mm</option>
                            </select>
                          </div>
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  /* Save to Program Archive / Program Menus Tab */
                  <div className="space-y-3.5">
                    <div className="text-xs text-[#9298A4] leading-relaxed">
                      احفظ هذا التصميم بعد تعديله بشكل دائم داخل{' '}
                      <span className="text-[#EAECEF] font-bold">أرشيف البرنامج</span> أو قم بتثبيته مباشرة داخل أي{' '}
                      <span className="text-[#C87D55] font-bold">قائمة أدوات</span> لتستخدمه لاحقاً بضغطة واحدة.
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#9298A4] block">
                        القائمة المستهدفة في البرنامج
                      </label>
                      <select
                        value={archiveMenuKey}
                        onChange={(e) => setArchiveMenuKey(e.target.value)}
                        className="w-full bg-[#0F1012] border border-[#2A2E35] rounded-lg px-2.5 py-2 text-xs text-[#EAECEF]"
                      >
                        {menuCategoryOptions.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#0F1012] border border-[#2A2E35] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pinToProgramMenu}
                        onChange={(e) => setPinToProgramMenu(e.target.checked)}
                        className="accent-[#C87D55] mt-0.5"
                      />
                      <div className="text-xs">
                        <div className="font-bold text-[#EAECEF]">تثبيت داخل قوائم البرنامج الجانبية</div>
                        <div className="text-[10.5px] text-[#9298A4] mt-0.5">
                          سيظهر التصميم مباشرة كأداة جاهزة داخل القسم المختار في قائمة الأدوات
                        </div>
                      </div>
                    </label>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#9298A4] block">
                        وسوم البحث (مفصولة بفاصلة)
                      </label>
                      <input
                        type="text"
                        value={archiveTagsInput}
                        onChange={(e) => setArchiveTagsInput(e.target.value)}
                        placeholder="مثال: صندوق، خشب 3مم، زخرفة، DXF"
                        className="w-full bg-[#0F1012] border border-[#2A2E35] rounded-lg px-3 py-1.5 text-xs text-[#EAECEF]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#9298A4] block">ملاحظات فنية</label>
                      <textarea
                        rows={3}
                        value={archiveNotes}
                        onChange={(e) => setArchiveNotes(e.target.value)}
                        placeholder="سماكة الخامة الموصى بها، إعدادات السرعة أو القدرة..."
                        className="w-full bg-[#0F1012] border border-[#2A2E35] rounded-lg px-3 py-2 text-xs text-[#EAECEF] resize-none"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleSaveArchiveClick}
                      className="w-full py-2.5 rounded-lg bg-[#C87D55] hover:bg-[#d68c64] text-[#0F1012] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <i className="fa-solid fa-bookmark"></i>
                      <span>حفظ في أرشيف وقوائم البرنامج</span>
                    </button>

                    {saveFeedback && (
                      <div className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-[11px] text-emerald-300 flex items-center gap-2">
                        <i className="fa-solid fa-circle-check"></i>
                        <span>{saveFeedback}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Modal Footer Action Bar */}
        {activeAsset && (
          <div className="px-5 py-3 border-t border-[#2A2E35] bg-[#0F1012] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveSideTab('archive');
                }}
                className="px-3 py-2 rounded-lg bg-[#1E2126] hover:bg-[#252930] border border-[#2A2E35] text-xs font-bold text-[#EAECEF] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <i className="fa-solid fa-box-archive text-[#C87D55]"></i>
                <span>حفظ في الأرشيف / القوائم</span>
              </button>
              {activeAsset.understanding.disconnectedPartsCount > 1 && (
                <button
                  type="button"
                  onClick={() => handleSplitAndInsert(true)}
                  className="px-3 py-2 rounded-lg bg-[#1E2126] hover:bg-[#252930] border border-[#C87D55]/60 text-xs font-bold text-[#EAECEF] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <i className="fa-solid fa-object-ungroup text-[#C87D55]"></i>
                  <span>
                    تفكيك وتعشيش ({activeAsset.understanding.disconnectedPartsCount} أجزاء)
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {assets.length > 1 && !editingCanvasItemId && (
                <button
                  type="button"
                  onClick={() => handleInsertAllAssets(true)}
                  className="px-3.5 py-2 rounded-lg bg-[#1E2126] hover:bg-[#252930] border border-[#2A2E35] text-xs font-bold text-[#EAECEF] cursor-pointer whitespace-nowrap"
                >
                  إدراج الكل وتعشيش ({assets.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => handleInsertCurrent(false)}
                className="px-4 py-2 rounded-lg bg-[#1E2126] hover:bg-[#252930] border border-[#2A2E35] text-xs font-bold text-[#EAECEF] cursor-pointer whitespace-nowrap"
              >
                {editingCanvasItemId ? 'تطبيق التعديلات على القطعة' : 'إدراج في اللوح'}
              </button>
              <button
                type="button"
                onClick={() => handleInsertCurrent(true)}
                className="px-4 py-2 rounded-lg bg-[#C87D55] hover:bg-[#d68c64] text-[#0F1012] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <i className="fa-solid fa-table-cells-large"></i>
                <span>{editingCanvasItemId ? 'تطبيق وتعشيش' : 'إدراج وتعشيش فوري'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
