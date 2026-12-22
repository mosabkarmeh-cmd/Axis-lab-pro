import React, { useState, useRef } from 'react';
import { CategoriesConfig } from '../engines/AxisLab_CategoryRegistry_Final_3D';
import { executeAxisLabEngine, EngineOutput } from '../engines/AxisLab_AllEngines';
import {
  parseExternalDxfContent,
  buildSvgAndDxfFromPolylines,
  formatUnsupportedDxfEntityLabel,
} from '../engines/AxisLab_DxfImporter';
import { MaterialPreset } from './MaterialLibraryPanel';

export interface DxfPreFlightFileReport {
  itemId: string;
  fileName: string;
  unsupportedEntities: Record<string, number>;
  unsupportedTotalCount: number;
  unsupportedSummaryLabels: string[];
  supportedPolylinesCount: number;
}

export interface DxfPreFlightAlertState {
  sourceLabel: string;
  folderName?: string;
  totalDxfFiles: number;
  flaggedFiles: DxfPreFlightFileReport[];
  allCanvasItems: BatchCanvasItemInput[];
  cleanCanvasItems: BatchCanvasItemInput[];
  allQueueItems: BatchQueueItem[];
  cleanQueueItems: BatchQueueItem[];
}

export interface BatchQueueItem {
  id: string;
  sourceType: 'file' | 'canvas' | 'csv-row' | 'dxf-folder';
  label: string;
  fileName?: string;
  toolKey: string;
  customParams: Record<string, any>;
  status: 'pending' | 'processing' | 'completed' | 'error';
  result?: EngineOutput;
  errorMsg?: string;
  preFlightWarnings?: string[];
}

export interface BatchCanvasItemInput {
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
  widthMm: number;
  heightMm: number;
  materialPresetId?: string;
  materialPresetName?: string;
}

interface BatchProcessorPanelProps {
  materialPresets: MaterialPreset[];
  activePresetId: string | null;
  onSelectPresetId: (id: string) => void;
  canvasItems: BatchCanvasItemInput[];
  selectedItemIds: string[];
  currentToolKey: string;
  currentParamValues: Record<string, any>;
  fastPackHeuristic?: boolean;
  onToggleFastPackHeuristic?: (enabled: boolean) => void;
  onCommitBatchToCanvas: (
    generatedItems: BatchCanvasItemInput[],
    replaceSelected: boolean,
    autoNestAfter: boolean,
    fastNesting?: boolean,
    prioritizeCompactness?: boolean
  ) => void;
}

export const BatchProcessorPanel: React.FC<BatchProcessorPanelProps> = ({
  materialPresets,
  activePresetId,
  onSelectPresetId,
  canvasItems,
  selectedItemIds,
  currentToolKey,
  currentParamValues,
  fastPackHeuristic,
  onToggleFastPackHeuristic,
  onCommitBatchToCanvas,
}) => {
  const allToolsList = React.useMemo(() => {
    const seen = new Set<string>();
    const list: { catKey: string; toolKey: string; toolName: string; categoryTitle: string; engine: string }[] = [];
    Object.entries(CategoriesConfig).forEach(([catKey, cat]) => {
      Object.entries(cat.tools).forEach(([tKey, tool]) => {
        if (seen.has(tKey)) return;
        seen.add(tKey);
        list.push({
          catKey,
          toolKey: tKey,
          toolName: tool.name,
          categoryTitle: cat.title,
          engine: tool.engine,
        });
      });
    });
    return list;
  }, []);

  const [batchSourceMode, setBatchSourceMode] = useState<'files' | 'canvas'>('files');
  const [selectedEngineToolKey, setSelectedEngineToolKey] = useState<string>(currentToolKey || 'ClassicTopper');
  const [preserveCanvasItemTool, setPreserveCanvasItemTool] = useState<boolean>(false);
  const [autoNestAfterBatch, setAutoNestAfterBatch] = useState<boolean>(true);
  const [localFastNestingMode, setLocalFastNestingMode] = useState<boolean>(Boolean(fastPackHeuristic));
  const fastNestingMode =
    typeof fastPackHeuristic === 'boolean' ? fastPackHeuristic : localFastNestingMode;
  const setFastNestingMode = (checked: boolean) => {
    setLocalFastNestingMode(checked);
    onToggleFastPackHeuristic?.(checked);
  };
  const [prioritizeCompactness, setPrioritizeCompactness] = useState<boolean>(false);
  const [replaceExistingCanvas, setReplaceExistingCanvas] = useState<boolean>(false);

  // Common overrides for batch execution
  const [overrideScale, setOverrideScale] = useState<number>(1.0);
  const [overrideOffset, setOverrideOffset] = useState<number>(7);
  const [overrideFontSize, setOverrideFontSize] = useState<number>(42);

  const [queue, setQueue] = useState<BatchQueueItem[]>([]);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processedCount, setProcessedCount] = useState<number>(0);
  const [dxfFolderStatus, setDxfFolderStatus] = useState<{
    folderName: string;
    count: number;
  } | null>(null);
  const [enableDxfPreFlight, setEnableDxfPreFlight] = useState<boolean>(true);
  const [dxfPreFlightAlert, setDxfPreFlightAlert] = useState<DxfPreFlightAlertState | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dxfFolderInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPreset =
    materialPresets.find((p) => p.id === activePresetId) || materialPresets[0] || null;

  const findToolDefinition = (tKey: string) => {
    for (const cat of Object.values(CategoriesConfig)) {
      if (cat.tools[tKey]) return cat.tools[tKey];
    }
    return CategoriesConfig.NamesAndToppers.tools.ClassicTopper;
  };

  const buildDefaultParamsForTool = (tKey: string): Record<string, any> => {
    const def = findToolDefinition(tKey);
    const defaults: Record<string, any> = {};
    def.params.forEach((p) => {
      defaults[p.id] = p.val ?? (p.type === 'range' ? p.min ?? 50 : '');
    });
    if (selectedPreset) {
      defaults.thickness = selectedPreset.thickness;
      defaults.kerf = selectedPreset.kerf;
      defaults.laserPower = selectedPreset.power;
      defaults.laserSpeed = selectedPreset.speed;
      defaults.materialName = selectedPreset.name;
    }
    return defaults;
  };

  // Import an entire folder of DXF files and automatically add them to the canvas for bulk processing
  const handleDxfFolderUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const dxfFiles = Array.from(fileList).filter(
      (f) => f.name.toLowerCase().endsWith('.dxf') || f.type.includes('dxf')
    );

    if (dxfFiles.length === 0) {
      e.target.value = '';
      return;
    }

    setIsProcessing(true);
    setProcessedCount(0);

    const firstRelPath = (dxfFiles[0] as any).webkitRelativePath || '';
    const folderName = firstRelPath.includes('/')
      ? firstRelPath.split('/')[0]
      : 'DXF_Folder';

    const newQueueItems: BatchQueueItem[] = [];
    const cleanQueueItems: BatchQueueItem[] = [];
    const generatedCanvasItems: BatchCanvasItemInput[] = [];
    const cleanCanvasItems: BatchCanvasItemInput[] = [];
    const flaggedFiles: DxfPreFlightFileReport[] = [];
    const batchTimestamp = Date.now();

    for (let i = 0; i < dxfFiles.length; i++) {
      const file = dxfFiles[i];
      const cleanTitle = file.name.replace(/\.dxf$/i, '');
      const relName = (file as any).webkitRelativePath || file.name;

      try {
        const rawText = await file.text();
        const parsed = parseExternalDxfContent(rawText, file.name);
        const scaledWidthMm =
          overrideScale !== 1
            ? Math.max(4, Number((parsed.widthMm * overrideScale).toFixed(2)))
            : undefined;
        const effectiveGeometry = scaledWidthMm
          ? buildSvgAndDxfFromPolylines(parsed.polylines, { targetWidthMm: scaledWidthMm })
          : parsed;

        const unsupportedCount = parsed.unsupportedTotalCount || 0;
        const unsupportedEntities = parsed.unsupportedEntities || {};
        const unsupportedSummaryLabels = parsed.unsupportedSummaryLabels || [];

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
          unsupportedEntities,
          unsupportedTotalCount: unsupportedCount,
          updatedAt: batchTimestamp + i,
        };

        const itemParams: Record<string, any> = {
          dxfFile: dxfPayload,
          dxfPolylines: parsed.polylines,
          width: scaledWidthMm || 0,
          layerMode: 'تلقائي حسب طبقات الملف (AUTO)',
          addFrame: 'لا',
        };

        if (selectedPreset) {
          itemParams.thickness = selectedPreset.thickness;
          itemParams.kerf = selectedPreset.kerf;
          itemParams.laserPower = selectedPreset.power;
          itemParams.laserSpeed = selectedPreset.speed;
          itemParams.materialName = selectedPreset.name;
        }

        const engineResult: EngineOutput = {
          svg: effectiveGeometry.svg,
          dxf: effectiveGeometry.dxf,
          widthMm: Math.round(effectiveGeometry.widthMm),
          heightMm: Math.round(effectiveGeometry.heightMm),
          partsCount: effectiveGeometry.partsCount,
          cutPathLengthMm: effectiveGeometry.cutPathLengthMm,
        };

        const canvasItemId = `item-ExternalDxfTool-${batchTimestamp}-${i}`;
        const queueItem: BatchQueueItem = {
          id: `batch-dxf-folder-${batchTimestamp}-${i}`,
          sourceType: 'dxf-folder',
          label: `DXF: ${cleanTitle}`,
          fileName: relName,
          toolKey: 'ExternalDxfTool',
          customParams: itemParams,
          status: 'completed',
          result: engineResult,
          preFlightWarnings: unsupportedSummaryLabels,
        };

        const canvasItem: BatchCanvasItemInput = {
          id: canvasItemId,
          name: `DXF: ${cleanTitle}`,
          categoryKey: 'ImageToVector',
          toolKey: 'ExternalDxfTool',
          paramValues: itemParams,
          svg: effectiveGeometry.svg,
          dxf: effectiveGeometry.dxf,
          x: (i % 4) * 135 - 180,
          y: Math.floor(i / 4) * 115 - 60,
          rotation: 0,
          scale: 1,
          widthMm: Math.round(effectiveGeometry.widthMm),
          heightMm: Math.round(effectiveGeometry.heightMm),
          materialPresetId: selectedPreset?.id,
          materialPresetName: selectedPreset?.name,
        };

        newQueueItems.push(queueItem);
        generatedCanvasItems.push(canvasItem);

        if (unsupportedCount > 0) {
          flaggedFiles.push({
            itemId: canvasItemId,
            fileName: relName,
            unsupportedEntities,
            unsupportedTotalCount: unsupportedCount,
            unsupportedSummaryLabels,
            supportedPolylinesCount: parsed.polylines.length,
          });
        } else {
          cleanQueueItems.push(queueItem);
          cleanCanvasItems.push(canvasItem);
        }
      } catch (err: any) {
        newQueueItems.push({
          id: `batch-dxf-folder-err-${batchTimestamp}-${i}`,
          sourceType: 'dxf-folder',
          label: `DXF: ${cleanTitle}`,
          fileName: relName,
          toolKey: 'ExternalDxfTool',
          customParams: {},
          status: 'error',
          errorMsg: err?.message || 'تعذر قراءة ملف DXF',
        });
      }

      setProcessedCount(i + 1);
    }

    setIsProcessing(false);
    e.target.value = '';

    // Pre-Flight Validation Check: Alert user BEFORE adding to canvas if unsupported entities exist
    if (enableDxfPreFlight && flaggedFiles.length > 0) {
      setDxfPreFlightAlert({
        sourceLabel: `مجلد DXF (${folderName})`,
        folderName,
        totalDxfFiles: dxfFiles.length,
        flaggedFiles,
        allCanvasItems: generatedCanvasItems,
        cleanCanvasItems,
        allQueueItems: newQueueItems,
        cleanQueueItems,
      });
      return;
    }

    setQueue((prev) => (replaceExistingCanvas ? newQueueItems : [...prev, ...newQueueItems]));

    if (generatedCanvasItems.length > 0) {
      setDxfFolderStatus({
        folderName,
        count: generatedCanvasItems.length,
      });
      onCommitBatchToCanvas(
        generatedCanvasItems,
        replaceExistingCanvas,
        autoNestAfterBatch,
        fastNestingMode,
        prioritizeCompactness
      );
    }
  };

  // Upload multiple files (.txt, .csv, .json, .svg, .dxf, .png, .jpg)
  const handleFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newQueueItems: BatchQueueItem[] = [];
    const cleanQueueItems: BatchQueueItem[] = [];
    const autoAddedDxfCanvasItems: BatchCanvasItemInput[] = [];
    const cleanDxfCanvasItems: BatchCanvasItemInput[] = [];
    const flaggedDxfFiles: DxfPreFlightFileReport[] = [];
    let totalDxfCount = 0;

    const baseDefaults = buildDefaultParamsForTool(selectedEngineToolKey);
    const batchTimestamp = Date.now();

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const baseName = file.name.replace(/\.[^/.]+$/, '');

      if (ext === 'dxf') {
        totalDxfCount++;
        try {
          const rawText = await file.text();
          const parsed = parseExternalDxfContent(rawText, file.name);
          const scaledWidthMm =
            overrideScale !== 1
              ? Math.max(4, Number((parsed.widthMm * overrideScale).toFixed(2)))
              : undefined;
          const effectiveGeometry = scaledWidthMm
            ? buildSvgAndDxfFromPolylines(parsed.polylines, { targetWidthMm: scaledWidthMm })
            : parsed;

          const unsupportedCount = parsed.unsupportedTotalCount || 0;
          const unsupportedEntities = parsed.unsupportedEntities || {};
          const unsupportedSummaryLabels = parsed.unsupportedSummaryLabels || [];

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
            unsupportedEntities,
            unsupportedTotalCount: unsupportedCount,
            updatedAt: batchTimestamp + i,
          };

          const itemParams: Record<string, any> = {
            dxfFile: dxfPayload,
            dxfPolylines: parsed.polylines,
            width: scaledWidthMm || 0,
            layerMode: 'تلقائي حسب طبقات الملف (AUTO)',
            addFrame: 'لا',
          };

          const engineResult: EngineOutput = {
            svg: effectiveGeometry.svg,
            dxf: effectiveGeometry.dxf,
            widthMm: Math.round(effectiveGeometry.widthMm),
            heightMm: Math.round(effectiveGeometry.heightMm),
            partsCount: effectiveGeometry.partsCount,
            cutPathLengthMm: effectiveGeometry.cutPathLengthMm,
          };

          const canvasItemId = `item-ExternalDxfTool-${batchTimestamp}-${i}`;
          const queueItem: BatchQueueItem = {
            id: `batch-dxf-${batchTimestamp}-${i}`,
            sourceType: 'file',
            label: `DXF: ${baseName}`,
            fileName: file.name,
            toolKey: 'ExternalDxfTool',
            customParams: itemParams,
            status: 'completed',
            result: engineResult,
            preFlightWarnings: unsupportedSummaryLabels,
          };

          const canvasItem: BatchCanvasItemInput = {
            id: canvasItemId,
            name: `DXF: ${baseName}`,
            categoryKey: 'ImageToVector',
            toolKey: 'ExternalDxfTool',
            paramValues: itemParams,
            svg: effectiveGeometry.svg,
            dxf: effectiveGeometry.dxf,
            x: (i % 4) * 135 - 180,
            y: Math.floor(i / 4) * 115 - 60,
            rotation: 0,
            scale: 1,
            widthMm: Math.round(effectiveGeometry.widthMm),
            heightMm: Math.round(effectiveGeometry.heightMm),
            materialPresetId: selectedPreset?.id,
            materialPresetName: selectedPreset?.name,
          };

          newQueueItems.push(queueItem);
          autoAddedDxfCanvasItems.push(canvasItem);

          if (unsupportedCount > 0) {
            flaggedDxfFiles.push({
              itemId: canvasItemId,
              fileName: file.name,
              unsupportedEntities,
              unsupportedTotalCount: unsupportedCount,
              unsupportedSummaryLabels,
              supportedPolylinesCount: parsed.polylines.length,
            });
          } else {
            cleanQueueItems.push(queueItem);
            cleanDxfCanvasItems.push(canvasItem);
          }
        } catch {
          const fallbackItem: BatchQueueItem = {
            id: `batch-file-${batchTimestamp}-${i}`,
            sourceType: 'file',
            label: baseName,
            fileName: file.name,
            toolKey: selectedEngineToolKey,
            customParams: { ...baseDefaults, text: baseName },
            status: 'pending',
          };
          newQueueItems.push(fallbackItem);
          cleanQueueItems.push(fallbackItem);
        }
      } else if (ext === 'txt' || ext === 'csv') {
        const textContent = await file.text();
        const lines = textContent
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        lines.forEach((line, lineIdx) => {
          const cols = line.split(',').map((c) => c.trim());
          const labelText = cols[0] || `${baseName}_${lineIdx + 1}`;
          const customW = Number(cols[1]) || undefined;
          const customH = Number(cols[2]) || undefined;

          const rowItem: BatchQueueItem = {
            id: `batch-csv-${batchTimestamp}-${i}-${lineIdx}`,
            sourceType: 'csv-row',
            label: labelText,
            fileName: file.name,
            toolKey: selectedEngineToolKey,
            customParams: {
              ...baseDefaults,
              text: labelText,
              ...(customW ? { width: customW, shapeWidth: customW } : {}),
              ...(customH ? { height: customH, shapeHeight: customH } : {}),
            },
            status: 'pending',
          };
          newQueueItems.push(rowItem);
          cleanQueueItems.push(rowItem);
        });
      } else if (ext === 'json') {
        try {
          const jsonText = await file.text();
          const parsed = JSON.parse(jsonText);
          const entries = Array.isArray(parsed) ? parsed : [parsed];
          entries.forEach((entry, idx) => {
            const itemLabel = entry.text || entry.name || `${baseName} #${idx + 1}`;
            const jsonItem: BatchQueueItem = {
              id: `batch-json-${batchTimestamp}-${i}-${idx}`,
              sourceType: 'file',
              label: String(itemLabel),
              fileName: file.name,
              toolKey: entry.toolKey || selectedEngineToolKey,
              customParams: {
                ...baseDefaults,
                ...entry,
              },
              status: 'pending',
            };
            newQueueItems.push(jsonItem);
            cleanQueueItems.push(jsonItem);
          });
        } catch {
          const fallbackItem: BatchQueueItem = {
            id: `batch-file-${batchTimestamp}-${i}`,
            sourceType: 'file',
            label: baseName,
            fileName: file.name,
            toolKey: selectedEngineToolKey,
            customParams: { ...baseDefaults, text: baseName },
            status: 'pending',
          };
          newQueueItems.push(fallbackItem);
          cleanQueueItems.push(fallbackItem);
        }
      } else {
        const genericItem: BatchQueueItem = {
          id: `batch-file-${batchTimestamp}-${i}`,
          sourceType: 'file',
          label: baseName,
          fileName: file.name,
          toolKey: selectedEngineToolKey,
          customParams: {
            ...baseDefaults,
            text: baseName,
          },
          status: 'pending',
        };
        newQueueItems.push(genericItem);
        cleanQueueItems.push(genericItem);
      }
    }

    e.target.value = '';

    // Pre-Flight Validation Check: Alert user BEFORE adding to canvas if unsupported DXF entities exist
    if (enableDxfPreFlight && flaggedDxfFiles.length > 0) {
      setDxfPreFlightAlert({
        sourceLabel: 'استيراد ملفات DXF',
        totalDxfFiles: totalDxfCount,
        flaggedFiles: flaggedDxfFiles,
        allCanvasItems: autoAddedDxfCanvasItems,
        cleanCanvasItems: cleanDxfCanvasItems,
        allQueueItems: newQueueItems,
        cleanQueueItems,
      });
      return;
    }

    setQueue((prev) => [...prev, ...newQueueItems]);
    if (autoAddedDxfCanvasItems.length > 0) {
      onCommitBatchToCanvas(
        autoAddedDxfCanvasItems,
        replaceExistingCanvas,
        autoNestAfterBatch,
        fastNestingMode,
        prioritizeCompactness
      );
    }
  };

  const handleConfirmPreFlightImport = (mode: 'all' | 'clean-only') => {
    if (!dxfPreFlightAlert) return;
    const targetQueueItems =
      mode === 'all' ? dxfPreFlightAlert.allQueueItems : dxfPreFlightAlert.cleanQueueItems;
    const targetCanvasItems =
      mode === 'all' ? dxfPreFlightAlert.allCanvasItems : dxfPreFlightAlert.cleanCanvasItems;

    setQueue((prev) =>
      replaceExistingCanvas ? targetQueueItems : [...prev, ...targetQueueItems]
    );

    if (targetCanvasItems.length > 0) {
      if (dxfPreFlightAlert.folderName) {
        setDxfFolderStatus({
          folderName: dxfPreFlightAlert.folderName,
          count: targetCanvasItems.length,
        });
      }
      onCommitBatchToCanvas(
        targetCanvasItems,
        replaceExistingCanvas,
        autoNestAfterBatch,
        fastNestingMode,
        prioritizeCompactness
      );
    }

    setDxfPreFlightAlert(null);
  };

  const handleCancelPreFlightImport = () => {
    setDxfPreFlightAlert(null);
  };

  // Simulate a DXF Pre-Flight check with unsupported TEXT & HATCH entities for instant verification
  const handleRunSampleDxfPreFlightTest = () => {
    const sampleDxfWithTextAndHatch = [
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'LWPOLYLINE', '8', 'CUT', '70', '1',
      '10', '0', '20', '0',
      '10', '120', '20', '0',
      '10', '120', '20', '80',
      '10', '0', '20', '80',
      '0', 'CIRCLE', '8', 'CUT', '10', '60', '20', '40', '40', '18',
      '0', 'TEXT', '8', 'ENGRAVE', '10', '25', '20', '35', '40', '8', '1', 'AXIS LAB PRO',
      '0', 'MTEXT', '8', 'ENGRAVE', '10', '25', '20', '55', '1', 'SERIAL-001',
      '0', 'HATCH', '8', 'ENGRAVE', '2', 'ANSI31',
      '0', 'HATCH', '8', 'ENGRAVE', '2', 'SOLID',
      '0', 'DIMENSION', '8', '0',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n');

    const parsed = parseExternalDxfContent(
      sampleDxfWithTextAndHatch,
      'Bracket_With_Text_And_Hatch.dxf'
    );
    const ts = Date.now();
    const canvasItemId = `item-ExternalDxfTool-${ts}-sample`;
    const dxfPayload = {
      name: 'Bracket_With_Text_And_Hatch.dxf',
      isDxf: true,
      polylines: parsed.polylines,
      widthMm: parsed.widthMm,
      heightMm: parsed.heightMm,
      partsCount: parsed.partsCount,
      cutCount: parsed.cutCount,
      scoreCount: parsed.scoreCount,
      engraveCount: parsed.engraveCount,
      unsupportedEntities: parsed.unsupportedEntities || {},
      unsupportedTotalCount: parsed.unsupportedTotalCount || 0,
      updatedAt: ts,
    };

    const itemParams: Record<string, any> = {
      dxfFile: dxfPayload,
      dxfPolylines: parsed.polylines,
      width: 0,
      layerMode: 'تلقائي حسب طبقات الملف (AUTO)',
      addFrame: 'لا',
    };

    const sampleQueueItem: BatchQueueItem = {
      id: `batch-dxf-preflight-${ts}`,
      sourceType: 'file',
      label: 'DXF: Bracket_With_Text_And_Hatch',
      fileName: 'Bracket_With_Text_And_Hatch.dxf',
      toolKey: 'ExternalDxfTool',
      customParams: itemParams,
      status: 'completed',
      result: {
        svg: parsed.svg,
        dxf: parsed.dxf,
        widthMm: Math.round(parsed.widthMm),
        heightMm: Math.round(parsed.heightMm),
        partsCount: parsed.partsCount,
        cutPathLengthMm: parsed.cutPathLengthMm,
      },
      preFlightWarnings: parsed.unsupportedSummaryLabels || [],
    };

    const sampleCanvasItem: BatchCanvasItemInput = {
      id: canvasItemId,
      name: 'DXF: Bracket_With_Text_And_Hatch',
      categoryKey: 'ImageToVector',
      toolKey: 'ExternalDxfTool',
      paramValues: itemParams,
      svg: parsed.svg,
      dxf: parsed.dxf,
      x: 0,
      y: 0,
      rotation: 0,
      scale: 1,
      widthMm: Math.round(parsed.widthMm),
      heightMm: Math.round(parsed.heightMm),
      materialPresetId: selectedPreset?.id,
      materialPresetName: selectedPreset?.name,
    };

    setDxfPreFlightAlert({
      sourceLabel: 'اختبار فحص Pre-Flight لملف DXF',
      totalDxfFiles: 1,
      flaggedFiles: [
        {
          itemId: canvasItemId,
          fileName: 'Bracket_With_Text_And_Hatch.dxf',
          unsupportedEntities: parsed.unsupportedEntities || {},
          unsupportedTotalCount: parsed.unsupportedTotalCount || 0,
          unsupportedSummaryLabels: parsed.unsupportedSummaryLabels || [],
          supportedPolylinesCount: parsed.polylines.length,
        },
      ],
      allCanvasItems: [sampleCanvasItem],
      cleanCanvasItems: [],
      allQueueItems: [sampleQueueItem],
      cleanQueueItems: [],
    });
  };

  // Load selected canvas items into the Batch Queue
  const handleImportSelectedFromCanvas = () => {
    const targets =
      selectedItemIds.length > 0
        ? canvasItems.filter((item) => selectedItemIds.includes(item.id))
        : canvasItems;

    if (targets.length === 0) return;

    const imported: BatchQueueItem[] = targets.map((item, idx) => {
      const targetTool = preserveCanvasItemTool ? item.toolKey : selectedEngineToolKey;
      const baseDefaults = buildDefaultParamsForTool(targetTool);
      return {
        id: `batch-canvas-${Date.now()}-${idx}`,
        sourceType: 'canvas',
        label: item.name,
        toolKey: targetTool,
        customParams: {
          ...baseDefaults,
          ...currentParamValues,
          width: item.widthMm,
          shapeWidth: item.widthMm,
          height: item.heightMm,
          shapeHeight: item.heightMm,
        },
        status: 'pending',
      };
    });

    setQueue(imported);
  };

  // Load instant sample batch for rapid testing
  const handleLoadSampleBatch = () => {
    const sampleNames = [
      'مبروك التخرج',
      'عيدكم مبارك',
      'رمضان كريم',
      'أهلاً وسهلاً',
      'أكسيس لاب برو',
    ];
    const baseDefaults = buildDefaultParamsForTool(selectedEngineToolKey);
    const items: BatchQueueItem[] = sampleNames.map((name, idx) => ({
      id: `batch-sample-${Date.now()}-${idx}`,
      sourceType: 'csv-row',
      label: name,
      fileName: 'batch_names_sample.csv',
      toolKey: selectedEngineToolKey,
      customParams: {
        ...baseDefaults,
        text: name,
      },
      status: 'pending',
    }));
    setQueue(items);
  };

  // Sequential Batch Execution through Common Engine + Material Preset
  const handleRunSequentialBatch = async () => {
    let activeQueue = queue;
    if (activeQueue.length === 0 && batchSourceMode === 'canvas') {
      const targets =
        selectedItemIds.length > 0
          ? canvasItems.filter((item) => selectedItemIds.includes(item.id))
          : canvasItems;
      activeQueue = targets.map((item, idx) => {
        const targetTool = preserveCanvasItemTool ? item.toolKey : selectedEngineToolKey;
        const baseDefaults = buildDefaultParamsForTool(targetTool);
        return {
          id: `batch-canvas-${Date.now()}-${idx}`,
          sourceType: 'canvas',
          label: item.name,
          toolKey: targetTool,
          customParams: {
            ...baseDefaults,
            ...currentParamValues,
            width: item.widthMm,
            shapeWidth: item.widthMm,
          },
          status: 'pending' as const,
        };
      });
      setQueue(activeQueue);
    }

    if (activeQueue.length === 0) return;

    setIsProcessing(true);
    setProcessedCount(0);

    const updatedQueue: BatchQueueItem[] = activeQueue.map((q) => ({
      ...q,
      status: 'pending',
      result: undefined,
      errorMsg: undefined,
    }));
    setQueue([...updatedQueue]);

    const generatedCanvasItems: BatchCanvasItemInput[] = [];

    for (let i = 0; i < updatedQueue.length; i++) {
      updatedQueue[i] = { ...updatedQueue[i], status: 'processing' };
      setQueue([...updatedQueue]);

      // Small sequential step delay for visual status tracking (faster in Fast Nesting mode)
      await new Promise((resolve) => setTimeout(resolve, fastNestingMode ? 12 : 60));

      try {
        const item = updatedQueue[i];
        const isDxfItem =
          item.sourceType === 'dxf-folder' ||
          item.toolKey === 'ExternalDxfTool' ||
          Array.isArray(item.customParams?.dxfPolylines);
        const targetToolKey = isDxfItem
          ? 'ExternalDxfTool'
          : item.sourceType === 'canvas' && preserveCanvasItemTool
          ? item.toolKey
          : selectedEngineToolKey;
        const toolDef = findToolDefinition(targetToolKey);
        const baseDefaults = buildDefaultParamsForTool(targetToolKey);

        const mergedParams: Record<string, any> = {
          ...baseDefaults,
          ...item.customParams,
          offset: overrideOffset,
          fontSize: overrideFontSize,
        };

        if (isDxfItem && item.customParams?.dxfFile?.widthMm) {
          mergedParams.width =
            overrideScale !== 1
              ? Math.max(4, Number((item.customParams.dxfFile.widthMm * overrideScale).toFixed(2)))
              : 0;
        }

        if (selectedPreset) {
          mergedParams.thickness = selectedPreset.thickness;
          mergedParams.kerf = selectedPreset.kerf;
          mergedParams.laserPower = selectedPreset.power;
          mergedParams.laserSpeed = selectedPreset.speed;
          mergedParams.materialName = selectedPreset.name;
        }

        if (
          !isDxfItem &&
          item.label &&
          ('text' in baseDefaults || targetToolKey.includes('Topper') || targetToolKey.includes('Tag'))
        ) {
          mergedParams.text = item.label;
        }

        const engineOutput = executeAxisLabEngine(targetToolKey, toolDef.engine, mergedParams);

        updatedQueue[i] = {
          ...item,
          toolKey: targetToolKey,
          status: 'completed',
          result: engineOutput,
        };

        generatedCanvasItems.push({
          id: `batch-out-${Date.now()}-${i}`,
          name: isDxfItem ? item.label : `${toolDef.name} — ${item.label}`,
          categoryKey: isDxfItem ? 'ImageToVector' : undefined,
          toolKey: targetToolKey,
          paramValues: mergedParams,
          svg: engineOutput.svg,
          dxf: engineOutput.dxf,
          x: (i % 3) * 140 - 140,
          y: Math.floor(i / 3) * 120 - 60,
          rotation: 0,
          scale: isDxfItem ? 1 : overrideScale,
          widthMm: Math.round(engineOutput.widthMm * (isDxfItem ? 1 : overrideScale)),
          heightMm: Math.round(engineOutput.heightMm * (isDxfItem ? 1 : overrideScale)),
          materialPresetId: selectedPreset?.id,
          materialPresetName: selectedPreset?.name,
        });
      } catch (err: any) {
        updatedQueue[i] = {
          ...updatedQueue[i],
          status: 'error',
          errorMsg: err?.message || 'خطأ في المعالجة',
        };
      }

      setProcessedCount(i + 1);
      setQueue([...updatedQueue]);
    }

    setIsProcessing(false);

    if (generatedCanvasItems.length > 0) {
      onCommitBatchToCanvas(
        generatedCanvasItems,
        replaceExistingCanvas || batchSourceMode === 'canvas',
        autoNestAfterBatch,
        fastNestingMode,
        prioritizeCompactness
      );
    }
  };

  const handleRemoveQueueItem = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const completedItems = queue.filter((q) => q.status === 'completed');
  const progressPercent = queue.length > 0 ? Math.round((processedCount / queue.length) * 100) : 0;

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#0E131B] text-[#E2E8F0] select-none">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-[#212C3D] bg-[#0A0E15] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[12px] font-bold text-[#E2E8F0] truncate">
            معالج الدفعات المتسلسل
          </h2>
          <p className="text-[9.5px] text-[#64748B] font-mono truncate">
            BATCH PIPELINE · DXF / CSV
          </p>
        </div>
        <span className="text-[10.5px] font-mono tabular-nums text-[#D98A54] font-semibold shrink-0">
          {queue.length} عنصر
        </span>
      </div>

      {/* Scrollable Body — Hairline-Divided Sections */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#212C3D]">
        {/* Step 1: Input Source Toggle */}
        <div className="p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#E2E8F0]">
              1. مصدر عناصر الدفعة
            </span>
            <span className="text-[9.5px] font-mono text-[#64748B]">INPUT</span>
          </div>

          <div className="grid grid-cols-2 gap-1 bg-[#070A0F] p-0.5 rounded-md border border-[#212C3D]">
            <button
              type="button"
              onClick={() => setBatchSourceMode('files')}
              className={`py-1.5 px-2 rounded text-[10.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                batchSourceMode === 'files'
                  ? 'bg-[#D98A54] text-[#070A0F] font-bold'
                  : 'text-[#94A3B8] hover:text-[#E2E8F0]'
              }`}
            >
              <i className="fa-solid fa-file-arrow-up text-[10px]"></i>
              <span>ملفات متعددة</span>
            </button>
            <button
              type="button"
              onClick={() => setBatchSourceMode('canvas')}
              className={`py-1.5 px-2 rounded text-[10.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                batchSourceMode === 'canvas'
                  ? 'bg-[#D98A54] text-[#070A0F] font-bold'
                  : 'text-[#94A3B8] hover:text-[#E2E8F0]'
              }`}
            >
              <i className="fa-solid fa-object-group text-[10px]"></i>
              <span className="tabular-nums">الكانفاس ({selectedItemIds.length || canvasItems.length})</span>
            </button>
          </div>

          {batchSourceMode === 'files' ? (
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".txt,.csv,.json,.svg,.dxf,.png,.jpg,.jpeg"
                onChange={handleFilesUpload}
                className="hidden"
              />
              <input
                ref={dxfFolderInputRef}
                type="file"
                multiple
                accept=".dxf"
                {...({ webkitdirectory: '', directory: '' } as any)}
                onChange={handleDxfFolderUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 px-3 rounded-md border border-dashed border-[#2F3F57] hover:border-[#D98A54] bg-[#0A0E15] hover:bg-[#141B26] transition-colors flex flex-col items-center justify-center gap-1 cursor-pointer"
              >
                <i className="fa-solid fa-cloud-arrow-up text-sm text-[#D98A54]"></i>
                <span className="text-[11px] font-semibold text-[#E2E8F0]">
                  استيراد ملفات (CSV · TXT · JSON · SVG · DXF)
                </span>
                <span className="text-[10px] text-[#64748B]">
                  قوائم الأسماء والمقاسات أو التصاميم المتعددة
                </span>
              </button>

              {/* Dedicated Bulk DXF Folder Import Button */}
              <button
                type="button"
                onClick={() => dxfFolderInputRef.current?.click()}
                className="w-full py-2 px-2.5 rounded-md border border-[#38BDF8]/35 hover:border-[#38BDF8]/70 bg-[#0A0E15] hover:bg-[#141B26] transition-colors flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-right min-w-0">
                  <i className="fa-solid fa-folder-open text-[#38BDF8] text-xs shrink-0"></i>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#E2E8F0] truncate">
                      استيراد مجلد DXF بالكامل
                    </div>
                    <div className="text-[9.5px] text-[#64748B] truncate">
                      قراءة كافة ملفات .DXF وإدراجها تلقائياً
                    </div>
                  </div>
                </div>
                <span className="text-[9.5px] font-mono text-[#38BDF8] shrink-0">
                  DIR
                </span>
              </button>

              {/* Pre-Flight DXF Validation Settings */}
              <div className="p-2 rounded-md bg-[#0A0E15] border border-[#212C3D] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-[10.5px] font-semibold text-[#E2E8F0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableDxfPreFlight}
                      onChange={(e) => setEnableDxfPreFlight(e.target.checked)}
                      className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
                    />
                    <span>فحص DXF قبل الإدراج (Pre-Flight)</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleRunSampleDxfPreFlightTest}
                    title="محاكاة فحص ملف DXF يحتوي على نصوص TEXT وتهشير HATCH قبل الإدراج"
                    className="px-2 py-0.5 rounded bg-[#141B26] hover:bg-[#1B2433] border border-[#212C3D] text-[9.5px] font-semibold text-[#D98A54] cursor-pointer shrink-0 transition-colors"
                  >
                    اختبار
                  </button>
                </div>
                <p className="text-[9.5px] text-[#64748B] leading-relaxed">
                  ينبّه تلقائياً عند وجود عناصر غير مدعومة للقص مثل <span className="font-mono text-[#94A3B8]">TEXT/MTEXT</span> أو <span className="font-mono text-[#94A3B8]">HATCH</span>.
                </p>
              </div>

              {/* Pre-Flight DXF Validation Alert */}
              {dxfPreFlightAlert && (
                <div className="p-2.5 rounded-md bg-[#1C140C] border border-[#D98A54]/70 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[#D98A54] flex items-center gap-1.5">
                        <i className="fa-solid fa-triangle-exclamation text-[10px]"></i>
                        <span>تنبيه فحص DXF Pre-Flight ({dxfPreFlightAlert.flaggedFiles.length}/{dxfPreFlightAlert.totalDxfFiles})</span>
                      </div>
                      <p className="text-[10px] text-[#CBD5E1] leading-relaxed mt-0.5">
                        تم رصد عناصر غير مدعومة للقص المباشر في {dxfPreFlightAlert.sourceLabel}.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelPreFlightImport}
                      className="text-[#94A3B8] hover:text-[#E2E8F0] text-xs cursor-pointer shrink-0"
                      title="إلغاء الاستيراد"
                    >
                      <i className="fa-solid fa-xmark"></i>
                    </button>
                  </div>

                  {/* Per-File Breakdown */}
                  <div className="max-h-36 overflow-y-auto divide-y divide-[#212C3D] border border-[#212C3D] rounded bg-[#0A0E15]">
                    {dxfPreFlightAlert.flaggedFiles.map((rep) => (
                      <div key={rep.itemId} className="p-2 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[10.5px]">
                          <span className="font-semibold text-[#E2E8F0] truncate font-mono">
                            {rep.fileName}
                          </span>
                          <span className="text-[9.5px] font-mono tabular-nums text-emerald-400 shrink-0">
                            صالحة: {rep.supportedPolylinesCount}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[9.5px] font-mono text-rose-400">
                          {Object.entries(rep.unsupportedEntities).map(([entType, count]) => (
                            <span key={entType}>
                              {formatUnsupportedDxfEntityLabel(entType)} ×{count}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleConfirmPreFlightImport('all')}
                      className="w-full py-1.5 px-2 rounded bg-[#D98A54] hover:bg-[#E39A67] text-[#070A0F] font-bold text-[10.5px] cursor-pointer transition-colors"
                    >
                      تجاهل العناصر غير المدعومة وإدراج المسارات ({dxfPreFlightAlert.allCanvasItems.length})
                    </button>

                    {dxfPreFlightAlert.cleanCanvasItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleConfirmPreFlightImport('clean-only')}
                        className="w-full py-1.5 px-2 rounded bg-[#141B26] hover:bg-[#1B2433] border border-[#38BDF8]/50 text-[#38BDF8] font-semibold text-[10px] cursor-pointer transition-colors"
                      >
                        إدراج الملفات السليمة فقط ({dxfPreFlightAlert.cleanCanvasItems.length})
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleCancelPreFlightImport}
                      className="w-full py-1.5 px-2 rounded bg-[#141B26] hover:bg-rose-950/50 border border-[#212C3D] text-rose-400 font-semibold text-[10px] cursor-pointer transition-colors"
                    >
                      إلغاء الاستيراد
                    </button>
                  </div>
                </div>
              )}

              {dxfFolderStatus && (
                <div className="px-2.5 py-1.5 rounded-md bg-[#0A0E15] border border-emerald-500/40 flex items-center justify-between text-[10.5px] text-emerald-300">
                  <span className="truncate">
                    <i className="fa-solid fa-check text-emerald-400 ml-1.5"></i>
                    المجلد <b>{dxfFolderStatus.folderName}</b>: {dxfFolderStatus.count} ملف DXF
                  </span>
                  <button
                    type="button"
                    onClick={() => setDxfFolderStatus(null)}
                    className="text-[#94A3B8] hover:text-[#E2E8F0] text-[10px] mr-2 cursor-pointer"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={handleLoadSampleBatch}
                  className="flex-1 py-1.5 px-2 rounded-md bg-[#141B26] hover:bg-[#1B2433] border border-[#212C3D] hover:border-[#D98A54]/50 text-[10.5px] font-semibold text-[#E2E8F0] transition-colors cursor-pointer"
                >
                  <i className="fa-solid fa-wand-magic-sparkles text-[#D98A54] ml-1 text-[10px]"></i>
                  <span>دفعة أسماء تجريبية (5)</span>
                </button>
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueue([]);
                      setDxfFolderStatus(null);
                      setDxfPreFlightAlert(null);
                    }}
                    className="py-1.5 px-2.5 rounded-md bg-[#141B26] hover:bg-rose-950/50 border border-[#212C3D] text-[10.5px] font-semibold text-rose-400 transition-colors cursor-pointer"
                  >
                    مسح
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="p-2 rounded-md bg-[#0A0E15] border border-[#212C3D] text-[11px] text-[#94A3B8] flex items-center justify-between">
                <span>
                  المحدد: <b className="font-mono tabular-nums text-[#D98A54]">{selectedItemIds.length || canvasItems.length}</b> قطعة
                </span>
                <button
                  type="button"
                  onClick={handleImportSelectedFromCanvas}
                  className="px-2.5 py-1 rounded bg-[#141B26] hover:bg-[#1B2433] text-[#E2E8F0] border border-[#212C3D] hover:border-[#D98A54]/60 font-semibold text-[10px] cursor-pointer transition-colors"
                >
                  إدراج للطابور
                </button>
              </div>
              <label className="flex items-center justify-between text-[11px] text-[#94A3B8] cursor-pointer px-0.5">
                <span>الاحتفاظ بنوع أداة كل عنصر أصلي</span>
                <input
                  type="checkbox"
                  checked={preserveCanvasItemTool}
                  onChange={(e) => setPreserveCanvasItemTool(e.target.checked)}
                  className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
                />
              </label>
            </div>
          )}
        </div>

        {/* Step 2: Common Engine Function & Saved Material Preset */}
        <div className="p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#E2E8F0]">
              2. المحرك الموحد ومعايرة الخامة
            </span>
            <span className="text-[9.5px] font-mono text-[#64748B]">CAM</span>
          </div>

          <div>
            <label className="block text-[10.5px] text-[#94A3B8] mb-1">
              المحرك الهندسي المشترك
            </label>
            <select
              value={selectedEngineToolKey}
              onChange={(e) => setSelectedEngineToolKey(e.target.value)}
              disabled={batchSourceMode === 'canvas' && preserveCanvasItemTool}
              className="w-full px-2 py-1.5 bg-[#0A0E15] border border-[#212C3D] rounded-md text-xs text-[#E2E8F0] focus:outline-none focus:border-[#D98A54] disabled:opacity-50"
            >
              {allToolsList.map((t) => (
                <option key={t.toolKey} value={t.toolKey}>
                  {t.categoryTitle} — {t.toolName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10.5px] text-[#94A3B8] mb-1">
              قالب الخامة المحفوظ
            </label>
            <select
              value={selectedPreset?.id || ''}
              onChange={(e) => onSelectPresetId(e.target.value)}
              className="w-full px-2 py-1.5 bg-[#0A0E15] border border-[#212C3D] rounded-md text-xs text-[#D98A54] font-semibold focus:outline-none focus:border-[#D98A54]"
            >
              {materialPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name} ({preset.thickness}mm · Kerf {preset.kerf}mm)
                </option>
              ))}
            </select>
          </div>

          {selectedPreset && (
            <div className="grid grid-cols-4 divide-x divide-x-reverse divide-[#212C3D] text-center bg-[#0A0E15] py-1.5 rounded-md border border-[#212C3D] text-[10px] font-mono tabular-nums">
              <div className="px-1">
                <span className="text-[9px] text-[#64748B] font-sans block">السماكة</span>
                <b className="text-[#E2E8F0]">{selectedPreset.thickness}mm</b>
              </div>
              <div className="px-1">
                <span className="text-[9px] text-[#64748B] font-sans block">Kerf</span>
                <b className="text-[#38BDF8]">{selectedPreset.kerf}mm</b>
              </div>
              <div className="px-1">
                <span className="text-[9px] text-[#64748B] font-sans block">القوة</span>
                <b className="text-rose-400">{selectedPreset.power}%</b>
              </div>
              <div className="px-1">
                <span className="text-[9px] text-[#64748B] font-sans block">السرعة</span>
                <b className="text-[#D98A54]">{selectedPreset.speed}</b>
              </div>
            </div>
          )}

          {/* Common Parameter Overrides */}
          <div className="grid grid-cols-3 gap-2 pt-0.5">
            <div>
              <label className="block text-[9.5px] text-[#64748B] mb-0.5">حجم الخط (mm)</label>
              <input
                type="number"
                min={12}
                max={160}
                value={overrideFontSize}
                onChange={(e) => setOverrideFontSize(Math.max(12, Number(e.target.value) || 42))}
                className="w-full px-2 py-1 bg-[#0A0E15] border border-[#212C3D] focus:border-[#D98A54] rounded text-xs font-mono tabular-nums text-[#E2E8F0] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[9.5px] text-[#64748B] mb-0.5">الأوفسيت (mm)</label>
              <input
                type="number"
                min={1}
                max={25}
                step={0.5}
                value={overrideOffset}
                onChange={(e) => setOverrideOffset(Math.max(1, Number(e.target.value) || 7))}
                className="w-full px-2 py-1 bg-[#0A0E15] border border-[#212C3D] focus:border-[#D98A54] rounded text-xs font-mono tabular-nums text-[#E2E8F0] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[9.5px] text-[#64748B] mb-0.5">المقياس (×)</label>
              <input
                type="number"
                min={0.2}
                max={3}
                step={0.1}
                value={overrideScale}
                onChange={(e) => setOverrideScale(Math.max(0.2, Number(e.target.value) || 1))}
                className="w-full px-2 py-1 bg-[#0A0E15] border border-[#212C3D] focus:border-[#D98A54] rounded text-xs font-mono tabular-nums text-[#E2E8F0] focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-2 space-y-2 border-t border-[#212C3D]/70">
            <label className="flex items-center justify-between text-[11px] text-[#CBD5E1] cursor-pointer">
              <span>تعشيش تلقائي بعد انتهاء الدفعة</span>
              <input
                type="checkbox"
                checked={autoNestAfterBatch}
                onChange={(e) => setAutoNestAfterBatch(e.target.checked)}
                className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
              />
            </label>

            {/* Fast Nesting Mode Option */}
            <div
              className={`p-2 rounded-md border transition-colors ${
                fastNestingMode
                  ? 'bg-[#D98A54]/10 border-[#D98A54]/60'
                  : 'bg-[#0A0E15] border-[#212C3D]'
              }`}
            >
              <label className="flex items-start justify-between gap-2 cursor-pointer">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#E2E8F0]">
                    <i className="fa-solid fa-gauge-high text-[#D98A54] text-[10px]"></i>
                    <span>التعشيش السريع (Fast Nesting)</span>
                  </div>
                  <p className="text-[9.5px] text-[#64748B] leading-relaxed mt-0.5">
                    أولوية السرعة للتجارب السريعة قبل القص النهائي.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={fastNestingMode}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setFastNestingMode(checked);
                    if (checked) {
                      setPrioritizeCompactness(false);
                      if (!autoNestAfterBatch) {
                        setAutoNestAfterBatch(true);
                      }
                    }
                  }}
                  className="accent-[#D98A54] w-3.5 h-3.5 mt-0.5 cursor-pointer shrink-0"
                />
              </label>

              {fastNestingMode && canvasItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => onCommitBatchToCanvas([], false, true, true, false)}
                  className="mt-2 w-full py-1.5 px-2 rounded bg-[#141B26] hover:bg-[#1B2433] border border-[#D98A54]/50 text-[#D98A54] text-[10px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <i className="fa-solid fa-bolt-lightning text-[9px]"></i>
                  <span className="tabular-nums">تطبيق التعشيش السريع فوراً ({canvasItems.length})</span>
                </button>
              )}
            </div>

            {/* Prioritize Compactness Toggle */}
            <div
              className={`p-2 rounded-md border transition-colors ${
                prioritizeCompactness
                  ? 'bg-[#38BDF8]/10 border-[#38BDF8]/60'
                  : 'bg-[#0A0E15] border-[#212C3D]'
              }`}
            >
              <label className="flex items-start justify-between gap-2 cursor-pointer">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#E2E8F0]">
                    <i className="fa-solid fa-compress text-[#38BDF8] text-[10px]"></i>
                    <span>الأولوية للتكتل الكثيف (Compact)</span>
                  </div>
                  <p className="text-[9.5px] text-[#64748B] leading-relaxed mt-0.5">
                    تقليل الفراغات البينية وزيادة التماس لتوفير خامة اللوح.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prioritizeCompactness}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setPrioritizeCompactness(checked);
                    if (checked) {
                      setFastNestingMode(false);
                      if (!autoNestAfterBatch) {
                        setAutoNestAfterBatch(true);
                      }
                    }
                  }}
                  className="accent-[#38BDF8] w-3.5 h-3.5 mt-0.5 cursor-pointer shrink-0"
                />
              </label>

              {prioritizeCompactness && canvasItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => onCommitBatchToCanvas([], false, true, false, true)}
                  className="mt-2 w-full py-1.5 px-2 rounded bg-[#141B26] hover:bg-[#1B2433] border border-[#38BDF8]/50 text-[#38BDF8] text-[10px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <i className="fa-solid fa-cubes-stacked text-[9px]"></i>
                  <span className="tabular-nums">تطبيق التكتل الكثيف فوراً ({canvasItems.length})</span>
                </button>
              )}
            </div>

            <label className="flex items-center justify-between text-[11px] text-[#CBD5E1] cursor-pointer">
              <span>استبدال العناصر السابقة في اللوح</span>
              <input
                type="checkbox"
                checked={replaceExistingCanvas}
                onChange={(e) => setReplaceExistingCanvas(e.target.checked)}
                className="accent-[#D98A54] w-3.5 h-3.5 cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Step 3: Batch Queue List & Live Progress */}
        <div className="p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#E2E8F0] tabular-nums">
              3. طابور المعالجة ({completedItems.length}/{queue.length})
            </span>
            {isProcessing && (
              <span className="text-[10px] font-mono tabular-nums text-[#D98A54]">
                {progressPercent}%
              </span>
            )}
          </div>

          {queue.length > 0 && (
            <div className="w-full h-1 bg-[#0A0E15] rounded-full overflow-hidden">
              <div
                style={{ width: `${progressPercent}%` }}
                className="h-full bg-[#D98A54] transition-all duration-150"
              />
            </div>
          )}

          {queue.length === 0 ? (
            <div className="py-5 text-center text-[10.5px] text-[#64748B]">
              ارفع ملفات (CSV / TXT / JSON / DXF) أو أدرج عناصر الكانفاس للبدء
            </div>
          ) : (
            <div className="max-h-48 overflow-y-auto divide-y divide-[#212C3D] border border-[#212C3D] rounded-md bg-[#0A0E15]">
              {queue.map((item, idx) => (
                <div
                  key={item.id}
                  className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-mono tabular-nums text-[#64748B]">#{idx + 1}</span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[#E2E8F0] truncate">{item.label}</div>
                      {item.result && (
                        <div className="text-[9.5px] font-mono tabular-nums text-[#38BDF8]">
                          {item.result.widthMm}×{item.result.heightMm}mm · {item.result.cutPathLengthMm}mm
                        </div>
                      )}
                      {item.preFlightWarnings && item.preFlightWarnings.length > 0 && (
                        <div className="text-[9px] text-[#D98A54] truncate mt-0.5">
                          <i className="fa-solid fa-triangle-exclamation ml-1"></i>
                          تم تجاهل: {item.preFlightWarnings.join(' ، ')}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.status === 'pending' && (
                      <span className="text-[9.5px] text-[#64748B] font-mono">انتظار</span>
                    )}
                    {item.status === 'processing' && (
                      <span className="text-[9.5px] text-[#D98A54] font-semibold">يعالج...</span>
                    )}
                    {item.status === 'completed' && (
                      <span className="text-[9.5px] text-emerald-400 font-semibold">✓ جاهز</span>
                    )}
                    {item.status === 'error' && (
                      <span className="text-[9.5px] text-rose-400 font-semibold">خطأ</span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveQueueItem(item.id)}
                      className="text-[#64748B] hover:text-rose-400 text-[11px] cursor-pointer"
                      title="إزالة من الدفعة"
                    >
                      <i className="fa-solid fa-xmark"></i>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer Action Button */}
      <div className="p-2.5 border-t border-[#212C3D] bg-[#0A0E15]">
        <button
          type="button"
          disabled={isProcessing || (queue.length === 0 && batchSourceMode === 'files')}
          onClick={handleRunSequentialBatch}
          className="w-full py-2.5 px-3 rounded-md bg-[#D98A54] hover:bg-[#E39A67] disabled:opacity-40 disabled:pointer-events-none text-[#070A0F] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <i className="fa-solid fa-bolt text-[11px]"></i>
          <span className="tabular-nums">
            {isProcessing
              ? `جاري المعالجة (${processedCount}/${queue.length})...`
              : `تشغيل الدفعة (${queue.length || selectedItemIds.length || canvasItems.length} عنصر)`}
          </span>
        </button>
      </div>
    </div>
  );
};
