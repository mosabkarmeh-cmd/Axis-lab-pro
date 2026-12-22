import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Upload,
  Cpu,
  Sliders,
  Sparkles,
  CheckCircle2,
  Download,
  Layers,
  Grid,
  Activity,
  Zap,
  RefreshCw,
} from 'lucide-react';
import {
  AxisLab_ImageProcessingEngine,
  DEFAULT_IMAGE_PROCESSING_OPTIONS,
  ImageProcessingMode,
  ImageProcessingOptions,
  ImageProcessingProgress,
  ImageProcessingResult,
} from '../engines/AxisLab_ImageProcessingEngine';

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

export const ImageProcessingLabModal: React.FC<ImageProcessingLabModalProps> = ({
  isOpen,
  onClose,
  onCommitToWorkspace,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [imageData, setImageData] = useState<ImageData | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [options, setOptions] = useState<ImageProcessingOptions>({
    ...DEFAULT_IMAGE_PROCESSING_OPTIONS,
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ImageProcessingProgress>({
    percent: 0,
    stage: 'جاهز للمعالجة',
  });
  const [result, setResult] = useState<ImageProcessingResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Generate a default industrial sample image on first open so user can test immediately
  useEffect(() => {
    if (!isOpen || imageData) return;
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 360, 360);

    // Radial gradient + mechanical gear silhouette for testing both Auto-Trace and Halftone
    const grad = ctx.createRadialGradient(180, 180, 20, 180, 180, 155);
    grad.addColorStop(0, '#111827');
    grad.addColorStop(0.55, '#374151');
    grad.addColorStop(0.85, '#9ca3af');
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(180, 180, 145, 0, Math.PI * 2);
    ctx.fill();

    // Crisp mechanical gear teeth around perimeter
    ctx.fillStyle = '#09090b';
    const teeth = 12;
    for (let i = 0; i < teeth; i++) {
      const angle = (i * Math.PI * 2) / teeth;
      ctx.save();
      ctx.translate(180, 180);
      ctx.rotate(angle);
      ctx.fillRect(-14, -158, 28, 34);
      ctx.restore();
    }

    // Center bore hole
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(180, 180, 42, 0, Math.PI * 2);
    ctx.fill();

    const data = ctx.getImageData(0, 0, 360, 360);
    setImageData(data);
    setPreviewDataUrl(canvas.toDataURL('image/png'));
  }, [isOpen, imageData]);

  const runWorkerPipeline = useCallback(
    async (targetImgData: ImageData, currentOpts: ImageProcessingOptions) => {
      setIsProcessing(true);
      setErrorMessage(null);
      setProgress({ percent: 2, stage: 'بدء تشغيل Web Worker...' });

      try {
        const res = await AxisLab_ImageProcessingEngine.processImageDataAsync(
          targetImgData,
          currentOpts,
          (prog) => setProgress(prog)
        );
        setResult(res);
      } catch (err: any) {
        setErrorMessage(err?.message || 'حدث خطأ أثناء معالجة الصورة');
      } finally {
        setIsProcessing(false);
      }
    },
    []
  );

  // Trigger processing when imageData or options change (debounced)
  useEffect(() => {
    if (!isOpen || !imageData) return;
    const timer = window.setTimeout(() => {
      runWorkerPipeline(imageData, options);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isOpen, imageData, options, runWorkerPipeline]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceFile(file);
    try {
      const extracted = await AxisLab_ImageProcessingEngine.extractImageDataFromSource(file, 720);
      const aspect = extracted.naturalHeight / Math.max(1, extracted.naturalWidth);
      setImageData(extracted.imageData);
      setPreviewDataUrl(extracted.previewDataUrl);
      setOptions((prev) => ({
        ...prev,
        targetHeightMm: Math.max(10, Math.round(prev.targetWidthMm * aspect)),
      }));
    } catch (err: any) {
      setErrorMessage(err?.message || 'تعذر قراءة ملف الصورة');
    }
  };

  const handleDownloadSvg = () => {
    if (!result) return;
    const blob = new Blob([result.svgDocument], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AxisLab_${result.mode}_${Date.now()}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      dir="rtl"
    >
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-zinc-900/90 border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                محرك الرؤية الحاسوبية والليزر الصناعي (AxisLab_ImageProcessingEngine)
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  Web Worker Async
                </span>
              </h2>
              <p className="text-[11px] text-zinc-400">
                Otsu Dynamic Thresholding • Marching Squares + Bézier • Ramer-Douglas-Peucker • AM Halftone & Atkinson Dithering
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-zinc-800">
          {/* Right Column: Engineering Controls (5 cols) */}
          <div className="lg:col-span-5 p-4 space-y-4 bg-zinc-900/40 overflow-y-auto">
            {/* Upload & Physical Dimensions */}
            <div className="p-3.5 rounded-lg bg-zinc-900 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                  مصدر الصورة والأبعاد الفيزيائية (mm)
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs transition-colors"
                >
                  اختيار صورة (PNG / JPG)
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/bmp"
                  className="hidden"
                  onChange={handleFileUpload}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">العرض على اللوح (mm)</label>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={options.targetWidthMm}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        targetWidthMm: Math.max(10, Number(e.target.value) || 100),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">الارتفاع على اللوح (mm)</label>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={options.targetHeightMm}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        targetHeightMm: Math.max(10, Number(e.target.value) || 100),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100"
                  />
                </div>
              </div>
            </div>

            {/* Engine Mode Selector */}
            <div className="p-3.5 rounded-lg bg-zinc-900 border border-zinc-800 space-y-2.5">
              <label className="block text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-400" />
                نمط المعالجة الصناعية (CAM Mode)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  {
                    id: 'AUTO_TRACE' as ImageProcessingMode,
                    label: 'تتبع شعاعي (Auto-Trace)',
                    sub: 'Otsu + Bézier + RDP',
                  },
                  {
                    id: 'AM_HALFTONE' as ImageProcessingMode,
                    label: 'هافتون ترددي (AM Halftone)',
                    sub: 'LPI + Screen Angle',
                  },
                  {
                    id: 'ATKINSON_DITHER' as ImageProcessingMode,
                    label: 'تنقيط أتكينسون (Atkinson)',
                    sub: 'مضاد لاحتراق الخشب',
                  },
                  {
                    id: 'FLOYD_STEINBERG_DITHER' as ImageProcessingMode,
                    label: 'فلويد-شتاينبرغ (Floyd)',
                    sub: 'تدرج فوتوغرافي ناعم',
                  },
                ].map((item) => {
                  const active = options.mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setOptions((prev) => ({ ...prev, mode: item.id }))}
                      className={`p-2.5 rounded-lg border text-right transition-all ${
                        active
                          ? 'bg-sky-500/15 border-sky-500 text-sky-300 shadow-sm'
                          : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <div className="text-xs font-bold">{item.label}</div>
                      <div className="text-[10px] opacity-75 font-mono mt-0.5">{item.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pre-processing & Otsu Binarization */}
            <div className="p-3.5 rounded-lg bg-zinc-900 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  المعالجة المسبقة وخوارزمية Otsu
                </span>
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.invert}
                    onChange={(e) => setOptions((prev) => ({ ...prev, invert: e.target.checked }))}
                    className="rounded border-zinc-700 bg-zinc-950 text-amber-500"
                  />
                  عكس الأقطاب (Invert)
                </label>
              </div>

              <div className="flex items-center justify-between bg-zinc-950/80 px-3 py-2 rounded border border-zinc-800">
                <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.useOtsuAutoThreshold}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, useOtsuAutoThreshold: e.target.checked }))
                    }
                    className="rounded border-zinc-700 bg-zinc-950 text-emerald-500"
                  />
                  عتبة أوتسو الذكية (Otsu&apos;s Method)
                </label>
                <span className="text-xs font-mono text-emerald-400">
                  T = {result?.metrics.computedOtsuThreshold ?? 128}
                </span>
              </div>

              {!options.useOtsuAutoThreshold && (
                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>عتبة التباين اليدوية (Threshold)</span>
                    <span className="font-mono text-amber-400">{options.manualThreshold}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={250}
                    value={options.manualThreshold}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, manualThreshold: Number(e.target.value) }))
                    }
                    className="w-full accent-amber-500"
                  />
                </div>
              )}

              <div>
                <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                  <span>تنعيم التشويش (Gaussian Blur σ)</span>
                  <span className="font-mono text-sky-400">{options.gaussianSigma.toFixed(1)} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3.0}
                  step={0.1}
                  value={options.gaussianSigma}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, gaussianSigma: Number(e.target.value) }))
                  }
                  className="w-full accent-sky-500"
                />
              </div>
            </div>

            {/* Mode-Specific Parameters */}
            {options.mode === 'AUTO_TRACE' ? (
              <div className="p-3.5 rounded-lg bg-zinc-900 border border-zinc-800 space-y-3">
                <div className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-amber-400" />
                  التبسيط الصناعي للمسارات (Ramer-Douglas-Peucker)
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>تسامح تبسيط العقد (RDP Tolerance)</span>
                    <span className="font-mono text-amber-400">{options.rdpToleranceMm.toFixed(2)} mm</span>
                  </div>
                  <input
                    type="range"
                    min={0.02}
                    max={0.8}
                    step={0.02}
                    value={options.rdpToleranceMm}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, rdpToleranceMm: Number(e.target.value) }))
                    }
                    className="w-full accent-amber-500"
                  />
                  <p className="text-[10px] text-zinc-500 mt-1">
                    يمنع اهتزاز رأس الليزر (Stepper Stuttering) ويقلص حجم ملف DXF لماكينات Ruida.
                  </p>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.enableBezierSmoothing}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, enableBezierSmoothing: e.target.checked }))
                      }
                      className="rounded border-zinc-700 bg-zinc-950 text-amber-500"
                    />
                    تحويل الحواف إلى منحنيات بيزيه (Cubic Bézier Fitting)
                  </label>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-lg bg-zinc-900 border border-zinc-800 space-y-3">
                <div className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Grid className="w-3.5 h-3.5 text-amber-400" />
                  إعدادات الشبكة وتعويض اتساع النقطة (Dot Gain & LPI)
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>كثافة الخطوط بالبوصة (LPI - Lines Per Inch)</span>
                    <span className="font-mono text-amber-400">{options.lpi} LPI</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={110}
                    step={5}
                    value={options.lpi}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, lpi: Number(e.target.value) }))
                    }
                    className="w-full accent-amber-500"
                  />
                </div>

                {options.mode === 'AM_HALFTONE' && (
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>زاوية الشبكة لمنع المواريه (Screen Angle)</span>
                      <span className="font-mono text-sky-400">{options.screenAngleDeg}°</span>
                    </div>
                    <div className="flex gap-2">
                      {[15, 22.5, 45, 0].map((ang) => (
                        <button
                          key={ang}
                          type="button"
                          onClick={() => setOptions((prev) => ({ ...prev, screenAngleDeg: ang }))}
                          className={`flex-1 py-1 rounded text-xs font-mono border ${
                            options.screenAngleDeg === ang
                              ? 'bg-sky-500/20 border-sky-500 text-sky-300 font-bold'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                          }`}
                        >
                          {ang}°
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>تعويض الكيرف واتساع شعاع الليزر (Dot Gain / Kerf)</span>
                    <span className="font-mono text-emerald-400">
                      {options.dotGainBeamSpotMm.toFixed(2)} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.35}
                    step={0.01}
                    value={options.dotGainBeamSpotMm}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        dotGainBeamSpotMm: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-emerald-500"
                  />
                  <p className="text-[10px] text-zinc-500 mt-1">
                    يقلص قطر كل نقطة برمجياً بمقدار قطر بؤرة الشعاع لمنع تداخل النقاط واحتراق الخشب.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Left Column: Live Split Preview & Ruida Metrics (7 cols) */}
          <div className="lg:col-span-7 p-4 flex flex-col justify-between bg-zinc-950 space-y-4">
            {/* Progress Bar Banner */}
            <div className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-zinc-200 font-medium">
                  {isProcessing ? (
                    <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  {progress.stage}
                </span>
                <span className="font-mono text-amber-400 font-bold">{progress.percent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-amber-400 to-emerald-500 transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
                />
              </div>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                {errorMessage}
              </div>
            )}

            {/* Split Visual Viewport */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 min-h-[300px]">
              {/* Source Raster Card */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 flex flex-col overflow-hidden">
                <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-800 text-[11px] text-zinc-400 flex justify-between">
                  <span>الصورة النقطية الأصلية (Raster Input)</span>
                  <span className="font-mono">
                    {imageData ? `${imageData.width}×${imageData.height}px` : ''}
                  </span>
                </div>
                <div className="flex-1 flex items-center justify-center p-3 bg-zinc-950/60">
                  {previewDataUrl ? (
                    <img
                      src={previewDataUrl}
                      alt="Raster Source"
                      className="max-h-64 max-w-full object-contain rounded border border-zinc-800"
                    />
                  ) : (
                    <span className="text-xs text-zinc-500">لا توجد صورة</span>
                  )}
                </div>
              </div>

              {/* Vector / Halftone SVG Output Card */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 flex flex-col overflow-hidden">
                <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-800 text-[11px] text-zinc-400 flex justify-between">
                  <span>المخرج الشعاعي الموحد (Compound SVG Path)</span>
                  <span className="font-mono text-emerald-400">
                    {result ? `${result.widthMm}×${result.heightMm} mm` : ''}
                  </span>
                </div>
                <div className="flex-1 flex items-center justify-center p-3 bg-white">
                  {result && result.compoundPathData ? (
                    <svg
                      viewBox={`0 0 ${result.widthMm} ${result.heightMm}`}
                      className="max-h-64 max-w-full w-full h-full object-contain"
                    >
                      <path
                        d={result.compoundPathData}
                        fill={result.mode === 'AUTO_TRACE' ? 'none' : '#18181b'}
                        stroke={result.mode === 'AUTO_TRACE' ? '#dc2626' : 'none'}
                        strokeWidth={
                          result.mode === 'AUTO_TRACE'
                            ? Math.max(0.25, result.widthMm * 0.004)
                            : 0
                        }
                        fillRule="evenodd"
                      />
                    </svg>
                  ) : (
                    <span className="text-xs text-zinc-500">لا توجد مسارات مستخرجة</span>
                  )}
                </div>
              </div>
            </div>

            {/* Diagnostic & Ruida Controller Telemetry */}
            {result && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800">
                  <div className="text-[10px] text-zinc-400">العقد قبل/بعد RDP</div>
                  <div className="text-xs font-mono font-bold text-zinc-100 mt-0.5">
                    {result.metrics.rawNodeCount.toLocaleString()} →{' '}
                    <span className="text-emerald-400">
                      {result.metrics.simplifiedNodeCount.toLocaleString()}
                    </span>
                  </div>
                  <div className="text-[10px] text-emerald-400 font-mono">
                    تقليص {result.metrics.nodeReductionPercent}% من الذاكرة
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800">
                  <div className="text-[10px] text-zinc-400">
                    {result.mode === 'AUTO_TRACE' ? 'الحواف المغلقة (Contours)' : 'عدد نقاط الليزر (Dots)'}
                  </div>
                  <div className="text-sm font-mono font-bold text-amber-400 mt-0.5">
                    {result.metrics.contourOrDotCount.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-zinc-500 font-mono">مسار مركب واحد (1 Path)</div>
                </div>

                <div className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800">
                  <div className="text-[10px] text-zinc-400">عتبة أوتسو (Otsu Threshold)</div>
                  <div className="text-sm font-mono font-bold text-sky-400 mt-0.5">
                    {result.metrics.computedOtsuThreshold} / 255
                  </div>
                  <div className="text-[10px] text-zinc-500 font-mono">
                    زمن الـ Worker: {result.metrics.processingTimeMs} ms
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800">
                  <div className="text-[10px] text-zinc-400">زمن التنفيذ التقديري (Ruida)</div>
                  <div className="text-sm font-mono font-bold text-zinc-100 mt-0.5 flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5 text-emerald-400" />
                    ~{result.metrics.estimatedLaserTimeSec} ثانية
                  </div>
                  <div className="text-[10px] text-zinc-500 font-mono">
                    {result.metrics.effectivePitchMm > 0
                      ? `Pitch: ${result.metrics.effectivePitchMm} mm`
                      : 'Closed Bézier Loops'}
                  </div>
                </div>
              </div>
            )}

            {/* Footer Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={handleDownloadSvg}
                disabled={!result || !result.compoundPathData}
                className="px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4 text-sky-400" />
                تنزيل ملف SVG المركب
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-400"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={!result || !result.compoundPathData || isProcessing}
                  onClick={() => {
                    if (!result) return;
                    onCommitToWorkspace({
                      name: sourceFile
                        ? sourceFile.name.replace(/\.[^/.]+$/, '')
                        : `CAM_${result.mode}`,
                      svgDocument: result.svgDocument,
                      compoundPathData: result.compoundPathData,
                      widthMm: result.widthMm,
                      heightMm: result.heightMm,
                      mode: result.mode,
                    });
                    onClose();
                  }}
                  className="px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 font-bold text-xs flex items-center gap-2 shadow-lg transition-colors"
                >
                  <Zap className="w-4 h-4" />
                  إدراج المسار الشعاعي على اللوح (Fabric/Canvas)
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
