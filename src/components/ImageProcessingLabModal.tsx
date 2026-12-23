import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Upload,
  Cpu,
  ChevronDown,
  ChevronUp,
  Download,
  Zap,
  RefreshCw,
  Scissors,
  Layers,
  Eye,
  Sliders,
} from 'lucide-react';
import {
  AxisLab_ImageProcessingEngine,
  DEFAULT_IMAGE_PROCESSING_OPTIONS,
  ImageProcessingMode,
  ImageProcessingOptions,
  ImageProcessingProgress,
  ImageProcessingResult,
} from '../engines/AxisLab_ImageProcessingEngine';
import {
  DEFAULT_DESKTOP_TRACE_OPTIONS,
  DESKTOP_TRACE_PRESETS,
  DesktopTraceOptions,
  DesktopTraceResult,
  TracePresetId,
  runDesktopTraceFromRgba,
} from '../engines/AxisLab_DesktopTraceEngine';
import type { DesktopTraceWorkerResponse } from '../engines/AxisLab_DesktopTraceWorker';

interface ImageProcessingLabModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCommitToWorkspace: (payload: {
    name: string;
    svgDocument: string;
    compoundPathData: string;
    widthMm: number;
    heightMm: number;
    mode: ImageProcessingMode;
  }) => void;
}

type LabTab = 'desktop_trace' | 'halftone';
type PreviewOverlayMode = 'vector' | 'overlay';

export const ImageProcessingLabModal: React.FC<ImageProcessingLabModalProps> = ({
  isOpen,
  onClose,
  onCommitToWorkspace,
}) => {
  const [activeTab, setActiveTab] = useState<LabTab>('desktop_trace');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [imageData, setImageData] = useState<ImageData | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Desktop Trace state
  const [traceOptions, setTraceOptions] = useState<DesktopTraceOptions>({
    ...DEFAULT_DESKTOP_TRACE_OPTIONS,
  });
  const [activePresetId, setActivePresetId] = useState<TracePresetId | null>('logo_precision');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [previewOverlay, setPreviewOverlay] = useState<PreviewOverlayMode>('overlay');
  const [isTracing, setIsTracing] = useState(false);
  const [traceResult, setTraceResult] = useState<DesktopTraceResult | null>(null);

  // Legacy Halftone / Dither state (preserved intact)
  const [halftoneOptions, setHalftoneOptions] = useState<ImageProcessingOptions>({
    ...DEFAULT_IMAGE_PROCESSING_OPTIONS,
    mode: 'AM_HALFTONE',
  });
  const [isHalftoneProcessing, setIsHalftoneProcessing] = useState(false);
  const [halftoneProgress, setHalftoneProgress] = useState<ImageProcessingProgress>({
    percent: 0,
    stage: 'جاهز للمعالجة',
  });
  const [halftoneResult, setHalftoneResult] = useState<ImageProcessingResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const commitLockRef = useRef(false);

  // Reset commit lock and cancel in-flight worker result when modal closes
  useEffect(() => {
    if (!isOpen) {
      requestIdRef.current++;
      commitLockRef.current = false;
      setIsTracing(false);
    }
  }, [isOpen]);

  // Cleanup dedicated Web Worker on unmount
  useEffect(() => {
    return () => {
      requestIdRef.current++;
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  // Generate crisp default industrial emblem on first open for immediate testing
  useEffect(() => {
    if (!isOpen || imageData) return;
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 360, 360);

    // Sharp outer frame + inner geometric emblem (great for verifying 90° corners + Cut/Engrave split)
    ctx.fillStyle = '#111215';
    ctx.fillRect(46, 46, 268, 268);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(68, 68, 224, 224);

    // Inner emblem gear-cross silhouette
    ctx.fillStyle = '#111215';
    ctx.beginPath();
    ctx.arc(180, 180, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(160, 86, 40, 188);
    ctx.fillRect(86, 160, 188, 40);

    // Inner bore
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(180, 180, 30, 0, Math.PI * 2);
    ctx.fill();

    // Small dust speckles to demonstrate Noise / turdsize cleanup
    ctx.fillStyle = '#18181b';
    ctx.fillRect(22, 24, 2, 2);
    ctx.fillRect(334, 38, 2, 2);
    ctx.fillRect(28, 330, 2, 2);

    setImageData(ctx.getImageData(0, 0, 360, 360));
    setPreviewDataUrl(canvas.toDataURL('image/png'));
  }, [isOpen, imageData]);

  // Execute Desktop Trace off the main thread via real Web Worker
  const runDesktopTrace = useCallback(
    (img: ImageData, opts: DesktopTraceOptions) => {
      const reqId = ++requestIdRef.current;
      setIsTracing(true);
      setErrorMessage(null);

      try {
        if (!workerRef.current && typeof Worker !== 'undefined') {
          workerRef.current = new Worker(
            new URL('../engines/AxisLab_DesktopTraceWorker.ts', import.meta.url),
            { type: 'module' }
          );
        }
        const worker = workerRef.current;
        if (worker) {
          worker.onmessage = (ev: MessageEvent<DesktopTraceWorkerResponse>) => {
            const msg = ev.data;
            if (!msg || msg.requestId !== requestIdRef.current) return;
            setIsTracing(false);
            if (msg.ok && msg.result) {
              setTraceResult(msg.result);
            } else {
              setErrorMessage(msg.error || 'تعذر تتبع الصورة');
            }
          };
          worker.onerror = () => {
            if (reqId !== requestIdRef.current) return;
            // Safe synchronous fallback if worker script is blocked
            try {
              const fallbackRes = runDesktopTraceFromRgba(img.data, img.width, img.height, opts);
              setTraceResult(fallbackRes);
            } catch (err: any) {
              setErrorMessage(err?.message || 'حدث خطأ أثناء التتبع');
            } finally {
              setIsTracing(false);
            }
          };

          const copy = new Uint8ClampedArray(img.data);
          worker.postMessage(
            {
              requestId: reqId,
              width: img.width,
              height: img.height,
              buffer: copy.buffer,
              options: opts,
            },
            [copy.buffer]
          );
          return;
        }
      } catch {
        // Fallback below
      }

      try {
        const res = runDesktopTraceFromRgba(img.data, img.width, img.height, opts);
        if (reqId === requestIdRef.current) setTraceResult(res);
      } catch (err: any) {
        if (reqId === requestIdRef.current) setErrorMessage(err?.message || 'حدث خطأ أثناء التتبع');
      } finally {
        if (reqId === requestIdRef.current) setIsTracing(false);
      }
    },
    []
  );

  // Debounced live update (200ms) for Desktop Trace
  useEffect(() => {
    if (!isOpen || activeTab !== 'desktop_trace' || !imageData) return;
    const timer = window.setTimeout(() => {
      runDesktopTrace(imageData, traceOptions);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [isOpen, activeTab, imageData, traceOptions, runDesktopTrace]);

  // Debounced live update for legacy Halftone / Dither modes
  useEffect(() => {
    if (!isOpen || activeTab !== 'halftone' || !imageData) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsHalftoneProcessing(true);
      setErrorMessage(null);
      setHalftoneProgress({ percent: 4, stage: 'بدء المعالجة...' });
      try {
        const res = await AxisLab_ImageProcessingEngine.processImageDataAsync(
          imageData,
          halftoneOptions,
          (p) => {
            if (!cancelled) setHalftoneProgress(p);
          }
        );
        if (!cancelled) setHalftoneResult(res);
      } catch (err: any) {
        if (!cancelled) setErrorMessage(err?.message || 'حدث خطأ أثناء معالجة الصورة');
      } finally {
        if (!cancelled) setIsHalftoneProcessing(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, activeTab, imageData, halftoneOptions]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) {
      inputEl.value = '';
      return;
    }
    setSourceFile(file);
    try {
      const extracted = await AxisLab_ImageProcessingEngine.extractImageDataFromSource(file, 720);
      const aspect = extracted.naturalHeight / Math.max(1, extracted.naturalWidth);
      setImageData(extracted.imageData);
      setPreviewDataUrl(extracted.previewDataUrl);
      setTraceOptions((prev) => ({
        ...prev,
        targetHeightMm: Math.max(10, Math.round(prev.targetWidthMm * aspect)),
      }));
      setHalftoneOptions((prev) => ({
        ...prev,
        targetHeightMm: Math.max(10, Math.round(prev.targetWidthMm * aspect)),
      }));
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر قراءة ملف الصورة');
    } finally {
      inputEl.value = '';
    }
  };

  const applyPreset = (presetId: TracePresetId) => {
    const preset = DESKTOP_TRACE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(presetId);
    setTraceOptions((prev) => ({ ...prev, ...preset.options }));
  };

  const updateTraceOpt = <K extends keyof DesktopTraceOptions>(
    key: K,
    value: DesktopTraceOptions[K]
  ) => {
    setActivePresetId(null);
    setTraceOptions((prev) => ({ ...prev, [key]: value }));
  };

  const handleDownloadSvg = () => {
    const svg = activeTab === 'desktop_trace' ? traceResult?.svgDocument : halftoneResult?.svgDocument;
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AxisLab_Trace_${Date.now()}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCommit = () => {
    if (commitLockRef.current) return;
    if (activeTab === 'desktop_trace') {
      if (!traceResult || !traceResult.compoundAllD) return;
      commitLockRef.current = true;
      onCommitToWorkspace({
        name: sourceFile ? sourceFile.name.replace(/\.[^/.]+$/, '') : 'DesktopTrace',
        svgDocument: traceResult.svgDocument,
        compoundPathData: traceResult.compoundAllD,
        widthMm: traceResult.widthMm,
        heightMm: traceResult.heightMm,
        mode: 'AUTO_TRACE',
      });
      onClose();
      return;
    }
    if (!halftoneResult || !halftoneResult.compoundPathData) return;
    commitLockRef.current = true;
    onCommitToWorkspace({
      name: sourceFile ? sourceFile.name.replace(/\.[^/.]+$/, '') : `CAM_${halftoneResult.mode}`,
      svgDocument: halftoneResult.svgDocument,
      compoundPathData: halftoneResult.compoundPathData,
      widthMm: halftoneResult.widthMm,
      heightMm: halftoneResult.heightMm,
      mode: halftoneResult.mode,
    });
    onClose();
  };

  if (!isOpen) return null;

  const busy = activeTab === 'desktop_trace' ? isTracing : isHalftoneProcessing;
  const canCommit =
    activeTab === 'desktop_trace'
      ? Boolean(traceResult?.compoundAllD) && !isTracing
      : Boolean(halftoneResult?.compoundPathData) && !isHalftoneProcessing;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
      dir="rtl"
    >
      <div className="bg-[#0F1012] border border-[#2A2E35] rounded-xl w-full max-w-6xl max-h-[93vh] flex flex-col shadow-2xl overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#16181C] border-b border-[#2A2E35]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#C87D55]/15 border border-[#C87D55]/40 flex items-center justify-center text-[#C87D55] shrink-0">
              <Cpu className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-zinc-100 truncate">
                استوديو تتبع الصور وتحويل الفيكتور — AXIS LAB
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                100% أوفلاين · Web Worker · حفظ الزوايا (alphamax) · تنظيف الشوائب · فصل CUT / ENGRAVE
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center rounded-lg bg-[#0F1012] border border-[#2A2E35] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setActiveTab('desktop_trace')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  activeTab === 'desktop_trace'
                    ? 'bg-[#C87D55] text-[#0F1012]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                تتبع سطح المكتب
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('halftone')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  activeTab === 'halftone'
                    ? 'bg-[#C87D55] text-[#0F1012]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                هافتون / تنقيط
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-[#1E2126] transition-colors cursor-pointer"
              title="إغلاق"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[#2A2E35]">
          {/* Controls Column (5 cols) */}
          <div className="lg:col-span-5 p-4 space-y-3.5 bg-[#16181C]/70 overflow-y-auto">
            {/* Upload & Dimensions */}
            <div className="p-3 rounded-lg bg-[#1E2126] border border-[#2A2E35] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5 truncate">
                  <Upload className="w-3.5 h-3.5 text-[#C87D55] shrink-0" />
                  {sourceFile ? sourceFile.name : 'الصورة المصدر والأبعاد (مم)'}
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-md bg-[#C87D55] hover:bg-[#9E5B37] text-[#0F1012] font-bold text-xs transition-colors shrink-0 cursor-pointer"
                >
                  اختيار صورة
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/bmp"
                  className="hidden"
                  onChange={handleFileUpload}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">العرض على اللوح (mm)</label>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={activeTab === 'desktop_trace' ? traceOptions.targetWidthMm : halftoneOptions.targetWidthMm}
                    onChange={(e) => {
                      const v = Math.max(10, Number(e.target.value) || 100);
                      if (activeTab === 'desktop_trace') updateTraceOpt('targetWidthMm', v);
                      else setHalftoneOptions((p) => ({ ...p, targetWidthMm: v }));
                    }}
                    className="w-full px-2.5 py-1 rounded bg-[#0F1012] border border-[#2A2E35] text-xs font-mono text-zinc-100 focus:border-[#C87D55] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">الارتفاع على اللوح (mm)</label>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={activeTab === 'desktop_trace' ? traceOptions.targetHeightMm : halftoneOptions.targetHeightMm}
                    onChange={(e) => {
                      const v = Math.max(10, Number(e.target.value) || 100);
                      if (activeTab === 'desktop_trace') updateTraceOpt('targetHeightMm', v);
                      else setHalftoneOptions((p) => ({ ...p, targetHeightMm: v }));
                    }}
                    className="w-full px-2.5 py-1 rounded bg-[#0F1012] border border-[#2A2E35] text-xs font-mono text-zinc-100 focus:border-[#C87D55] outline-none"
                  />
                </div>
              </div>
            </div>

            {activeTab === 'desktop_trace' ? (
              <>
                {/* 3 One-Click Presets */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-zinc-400">قوالب سريعة (بضغطة واحدة)</div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {DESKTOP_TRACE_PRESETS.map((preset) => {
                      const active = activePresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPreset(preset.id)}
                          className={`text-right px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#C87D55]/15 border-[#C87D55] text-zinc-100'
                              : 'bg-[#1E2126] border-[#2A2E35] text-zinc-300 hover:border-[#C87D55]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold">{preset.label}</span>
                            {active && <span className="w-2 h-2 rounded-full bg-[#C87D55]" />}
                          </div>
                          <div className="text-[10px] text-zinc-400 mt-0.5">{preset.subtitle}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Core Visible Sliders ONLY (Debounce 200ms) */}
                <div className="p-3 rounded-lg bg-[#1E2126] border border-[#2A2E35] space-y-3.5">
                  {/* Threshold */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-zinc-200">
                        العتبة (Threshold)
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateTraceOpt(
                              'thresholdMode',
                              traceOptions.thresholdMode === 'otsu' ? 'manual' : 'otsu'
                            )
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${
                            traceOptions.thresholdMode === 'otsu'
                              ? 'bg-[#C87D55]/20 border-[#C87D55] text-[#C87D55]'
                              : 'bg-[#0F1012] border-[#2A2E35] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          تلقائي Otsu
                        </button>
                        <span className="text-[11px] font-mono text-[#C87D55] w-8 text-left">
                          {traceOptions.thresholdMode === 'otsu'
                            ? traceResult?.metrics.computedThreshold ?? '—'
                            : traceOptions.threshold}
                        </span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={254}
                      value={traceOptions.threshold}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setActivePresetId(null);
                        setTraceOptions((p) => ({
                          ...p,
                          threshold: v,
                          thresholdMode: p.thresholdMode === 'adaptive_bradley' ? 'adaptive_bradley' : 'manual',
                        }));
                      }}
                      className="w-full accent-[#C87D55] cursor-pointer"
                    />
                  </div>

                  {/* Corner Threshold / alphamax */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-200">حفظ الزوايا (Corners / alphamax)</span>
                      <span className="font-mono text-[#C87D55]">
                        {traceOptions.cornerAlphaMax.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.33}
                      step={0.01}
                      value={traceOptions.cornerAlphaMax}
                      onChange={(e) => updateTraceOpt('cornerAlphaMax', Number(e.target.value))}
                      className="w-full accent-[#C87D55] cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] text-zinc-500">
                      <span>0.00 زوايا حادة</span>
                      <span>0.85 قياسي (90°)</span>
                      <span>1.33 منحني</span>
                    </div>
                  </div>

                  {/* Curve Optimization / opttolerance */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-200">النعومة (Optimize / opttolerance)</span>
                      <span className="font-mono text-[#C87D55]">
                        {traceOptions.optTolerance.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={traceOptions.optTolerance}
                      onChange={(e) => updateTraceOpt('optTolerance', Number(e.target.value))}
                      className="w-full accent-[#C87D55] cursor-pointer"
                    />
                  </div>

                  {/* Noise / Despeckle / turdsize */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-200">تنظيف الشوائب (Noise / turdsize)</span>
                      <span className="font-mono text-[#C87D55]">
                        {traceOptions.turdSizePx2} px²
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={100}
                      step={1}
                      value={traceOptions.turdSizePx2}
                      onChange={(e) => updateTraceOpt('turdSizePx2', Number(e.target.value))}
                      className="w-full accent-[#C87D55] cursor-pointer"
                    />
                  </div>
                </div>

                {/* Collapsible Advanced Section (Collapsed by default) */}
                <div className="rounded-lg bg-[#1E2126] border border-[#2A2E35] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen((v) => !v)}
                    className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-zinc-300 hover:text-zinc-100 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-[#C87D55]" />
                      إعدادات متقدمة (Cutoff · Adaptive · Centerline · Offset)
                    </span>
                    {advancedOpen ? (
                      <ChevronUp className="w-4 h-4 text-zinc-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-zinc-400" />
                    )}
                  </button>

                  {advancedOpen && (
                    <div className="px-3 pb-3 pt-1.5 border-t border-[#2A2E35] space-y-3 text-xs">
                      {/* Cutoff */}
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">قص الظلال الفاتحة (Cutoff)</span>
                          <span className="font-mono text-[#C87D55]">{traceOptions.cutoff}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={255}
                          value={traceOptions.cutoff}
                          onChange={(e) => updateTraceOpt('cutoff', Number(e.target.value))}
                          className="w-full accent-[#C87D55] cursor-pointer"
                        />
                      </div>

                      {/* Path Fitting % */}
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">دقة الالتصاق (Path Fitting)</span>
                          <span className="font-mono text-[#C87D55]">{traceOptions.pathFittingPct}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={traceOptions.pathFittingPct}
                          onChange={(e) => updateTraceOpt('pathFittingPct', Number(e.target.value))}
                          className="w-full accent-[#C87D55] cursor-pointer"
                        />
                      </div>

                      {/* Toggles Grid */}
                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={traceOptions.thresholdMode === 'adaptive_bradley'}
                            onChange={(e) =>
                              updateTraceOpt(
                                'thresholdMode',
                                e.target.checked ? 'adaptive_bradley' : 'otsu'
                              )
                            }
                            className="accent-[#C87D55]"
                          />
                          عتبة Adaptive Bradley
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={traceOptions.ignoreWhite}
                            onChange={(e) => updateTraceOpt('ignoreWhite', e.target.checked)}
                            className="accent-[#C87D55]"
                          />
                          تجاهل الخلفية البيضاء
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={traceOptions.denoiseMedian}
                            onChange={(e) => updateTraceOpt('denoiseMedian', e.target.checked)}
                            className="accent-[#C87D55]"
                          />
                          تنظيف كاميرا (Median)
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={traceOptions.invert}
                            onChange={(e) => updateTraceOpt('invert', e.target.checked)}
                            className="accent-[#C87D55]"
                          />
                          عكس الأبيض/الأسود
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer col-span-2">
                          <input
                            type="checkbox"
                            checked={traceOptions.centerlineMode}
                            onChange={(e) => updateTraceOpt('centerlineMode', e.target.checked)}
                            className="accent-[#C87D55]"
                          />
                          سكتش / خط وسط مفرد (Centerline · Zhang-Suen)
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer col-span-2">
                          <input
                            type="checkbox"
                            checked={traceOptions.autoCutEngraveSplit}
                            disabled={traceOptions.centerlineMode}
                            onChange={(e) => updateTraceOpt('autoCutEngraveSplit', e.target.checked)}
                            className="accent-[#C87D55]"
                          />
                          فصل تلقائي: محيط CUT (أحمر) + تفاصيل ENGRAVE (أزرق)
                        </label>
                      </div>

                      {traceOptions.autoCutEngraveSplit && !traceOptions.centerlineMode && (
                        <div className="space-y-1 pt-1 border-t border-[#2A2E35]">
                          <div className="flex justify-between">
                            <span className="text-zinc-300">هامش القص الخارجي (Offset Contour)</span>
                            <span className="font-mono text-[#C87D55]">
                              {traceOptions.offsetContourMm.toFixed(1)} mm
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={10}
                            step={0.5}
                            value={traceOptions.offsetContourMm}
                            onChange={(e) => updateTraceOpt('offsetContourMm', Number(e.target.value))}
                            className="w-full accent-[#C87D55] cursor-pointer"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Preserved Legacy Halftone / Dither Controls */
              <div className="p-3 rounded-lg bg-[#1E2126] border border-[#2A2E35] space-y-3 text-xs">
                <div className="font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#C87D55]" />
                  وضع الهافتون والتنقيط لليزر
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      ['AM_HALFTONE', 'AM Halftone (نقاط شبكية مائلة)'],
                      ['ATKINSON_DITHER', 'Atkinson Dither (تدرج واضح للخشب)'],
                      ['FLOYD_STEINBERG_DITHER', 'Floyd-Steinberg (صور فوتوغرافية)'],
                    ] as [ImageProcessingMode, string][]
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setHalftoneOptions((p) => ({ ...p, mode: m }))}
                      className={`text-right px-3 py-2 rounded border transition-colors cursor-pointer ${
                        halftoneOptions.mode === m
                          ? 'bg-[#C87D55]/15 border-[#C87D55] text-zinc-100'
                          : 'bg-[#0F1012] border-[#2A2E35] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-zinc-300">الكثافة (LPI)</span>
                    <span className="font-mono text-[#C87D55]">{halftoneOptions.lpi} LPI</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={110}
                    value={halftoneOptions.lpi}
                    onChange={(e) => setHalftoneOptions((p) => ({ ...p, lpi: Number(e.target.value) }))}
                    className="w-full accent-[#C87D55] cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-zinc-300">قطر شعاع الليزر (Kerf Spot)</span>
                    <span className="font-mono text-[#C87D55]">{halftoneOptions.dotGainBeamSpotMm.toFixed(2)} mm</span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.4}
                    step={0.01}
                    value={halftoneOptions.dotGainBeamSpotMm}
                    onChange={(e) => setHalftoneOptions((p) => ({ ...p, dotGainBeamSpotMm: Number(e.target.value) }))}
                    className="w-full accent-[#C87D55] cursor-pointer"
                  />
                </div>
                <div className="text-[11px] text-zinc-400">
                  {halftoneProgress.stage} ({halftoneProgress.percent}%)
                </div>
              </div>
            )}
          </div>

          {/* Preview & Telemetry Column (7 cols) */}
          <div className="lg:col-span-7 p-4 flex flex-col gap-3 bg-[#0F1012]">
            {/* Preview Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                <Scissors className="w-3.5 h-3.5 text-[#C87D55]" />
                <span>المعاينة الفيكتورية</span>
                {busy && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#C87D55]">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    جاري التتبع...
                  </span>
                )}
              </div>
              {activeTab === 'desktop_trace' && (
                <div className="flex items-center rounded-md bg-[#16181C] border border-[#2A2E35] p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setPreviewOverlay('vector')}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      previewOverlay === 'vector' ? 'bg-[#C87D55] text-[#0F1012] font-bold' : 'text-zinc-400'
                    }`}
                  >
                    فيكتور فقط
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewOverlay('overlay')}
                    className={`px-2 py-0.5 rounded cursor-pointer flex items-center gap-1 ${
                      previewOverlay === 'overlay' ? 'bg-[#C87D55] text-[#0F1012] font-bold' : 'text-zinc-400'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    صورة + فيكتور
                  </button>
                </div>
              )}
            </div>

            {errorMessage && (
              <div className="px-3 py-2 rounded-lg bg-[#9E5B37]/20 border border-[#C87D55] text-xs text-zinc-100">
                {errorMessage}
              </div>
            )}

            {/* Preview Canvas */}
            <div className="flex-1 min-h-[300px] rounded-xl bg-[#16181C] border border-[#2A2E35] flex items-center justify-center p-4 overflow-hidden relative">
              {activeTab === 'desktop_trace' && traceResult ? (
                <div className="relative w-full h-full max-h-[430px] flex items-center justify-center">
                  <svg
                    viewBox={`0 0 ${traceResult.widthMm} ${traceResult.heightMm}`}
                    className="w-full h-full max-h-[420px] rounded border border-[#2A2E35] bg-white"
                    preserveAspectRatio="xMidYMid meet"
                  >
                    {previewOverlay === 'overlay' && previewDataUrl && (
                      <image
                        href={previewDataUrl}
                        x="0"
                        y="0"
                        width={traceResult.widthMm}
                        height={traceResult.heightMm}
                        opacity={0.32}
                        preserveAspectRatio="none"
                      />
                    )}
                    {traceResult.compoundEngraveD && (
                      <path
                        d={traceResult.compoundEngraveD}
                        fill="none"
                        stroke="#3b82f6"
                        strokeWidth={Math.max(0.3, traceResult.widthMm * 0.0045)}
                        fillRule="evenodd"
                      />
                    )}
                    {traceResult.compoundCutD && (
                      <path
                        d={traceResult.compoundCutD}
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth={Math.max(0.35, traceResult.widthMm * 0.005)}
                        fillRule="evenodd"
                      />
                    )}
                  </svg>
                </div>
              ) : activeTab === 'halftone' && halftoneResult?.compoundPathData ? (
                <svg
                  viewBox={`0 0 ${halftoneResult.widthMm} ${halftoneResult.heightMm}`}
                  className="w-full h-full max-h-[420px] rounded border border-[#2A2E35] bg-white"
                  preserveAspectRatio="xMidYMid meet"
                >
                  <path d={halftoneResult.compoundPathData} fill="#111215" fillRule="evenodd" />
                </svg>
              ) : (
                <span className="text-xs text-zinc-500">اختر صورة لبدء التتبع الاحترافي</span>
              )}
            </div>

            {/* Live Nodes Count Telemetry Strip */}
            {activeTab === 'desktop_trace' && traceResult && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded-lg bg-[#16181C] border border-[#2A2E35]">
                  <div className="text-[10px] text-zinc-400">Nodes Count (قبل ← بعد)</div>
                  <div className="text-xs font-mono font-bold text-zinc-100 mt-0.5">
                    {traceResult.metrics.nodesBefore.toLocaleString()} →{' '}
                    <span className="text-[#C87D55]">
                      {traceResult.metrics.nodesAfter.toLocaleString()}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-zinc-400">
                    تقليص {traceResult.metrics.nodeReductionPercent}%
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-[#16181C] border border-[#2A2E35]">
                  <div className="text-[10px] text-zinc-400">المسارات (CUT / ENGRAVE)</div>
                  <div className="text-xs font-mono font-bold mt-0.5 flex items-center gap-2">
                    <span className="text-red-400">CUT {traceResult.metrics.cutPathsCount}</span>
                    <span className="text-blue-400">ENG {traceResult.metrics.engravePathsCount}</span>
                  </div>
                  <div className="text-[10px] font-mono text-zinc-400">
                    زوايا حادة محفوظة: {traceResult.metrics.sharpCornersPreserved}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-[#16181C] border border-[#2A2E35]">
                  <div className="text-[10px] text-zinc-400">الشوائب المحذوفة</div>
                  <div className="text-sm font-mono font-bold text-[#C87D55] mt-0.5">
                    {traceResult.metrics.discardedSpeckles}
                  </div>
                  <div className="text-[10px] font-mono text-zinc-400">
                    حد {traceOptions.turdSizePx2} px²
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-[#16181C] border border-[#2A2E35]">
                  <div className="text-[10px] text-zinc-400">المقاس والزمن</div>
                  <div className="text-xs font-mono font-bold text-zinc-100 mt-0.5">
                    {traceResult.widthMm}×{traceResult.heightMm} مم
                  </div>
                  <div className="text-[10px] font-mono text-zinc-400">
                    {traceResult.metrics.processingTimeMs} ms · Worker
                  </div>
                </div>
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2A2E35]">
              <button
                type="button"
                onClick={handleDownloadSvg}
                disabled={!canCommit}
                className="px-3 py-2 rounded-lg bg-[#1E2126] hover:bg-[#2A2E35] disabled:opacity-40 border border-[#2A2E35] text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#C87D55]" />
                تنزيل SVG
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-[#16181C] hover:bg-[#1E2126] border border-[#2A2E35] text-xs text-zinc-400 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={!canCommit}
                  onClick={handleCommit}
                  className="px-5 py-2 rounded-lg bg-[#C87D55] hover:bg-[#9E5B37] disabled:opacity-40 text-[#0F1012] font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  إدراج للكانفاس جاهز للقص
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
