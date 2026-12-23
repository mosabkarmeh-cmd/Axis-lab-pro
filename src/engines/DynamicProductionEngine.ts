import {
  MakerBooleanGuards,
  convertToOutlines,
  registerOpentypeFont,
  loadOpentypeFont,
  ConvertToOutlinesOptions,
} from './AxisLab_AllEngines';

export interface MakerPath {
  type: string;
  origin?: [number, number];
  end?: [number, number];
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  layer?: string;
  [key: string]: any;
}

export interface MakerModel {
  units?: string;
  layer?: string;
  origin?: [number, number];
  paths?: Record<string, MakerPath>;
  models?: Record<string, MakerModel>;
  [key: string]: any;
}

export const makerjs = {
  unitType: {
    Millimeter: 'mm',
    Centimeter: 'cm',
    Inch: 'in',
  },
  exporter: {
    colors: {
      black: 0,
      red: 1,
      yellow: 2,
      green: 3,
      cyan: 4,
      blue: 5,
      magenta: 6,
      white: 7,
    },
  },
};

export const makerjsFallback = makerjs;

export class DynamicProductionEngine {
  static hasKeys(obj: Record<string, any> | null | undefined): boolean {
    return Boolean(obj && typeof obj === 'object' && Object.keys(obj).length > 0);
  }

  static isValidModel(model: MakerModel | null | undefined): boolean {
    if (!model || typeof model !== 'object' || Object.keys(model).length === 0) {
      return false;
    }
    const hasPaths = Boolean(model.paths && Object.keys(model.paths).length > 0);
    const hasModels = Boolean(model.models && Object.keys(model.models).length > 0);
    if (!hasPaths && !hasModels) {
      return false;
    }
    return MakerBooleanGuards.isValidModel(model);
  }

  static safeCombineUnion(
    makerjsInstance: any,
    modelA: MakerModel | null | undefined,
    modelB: MakerModel | null | undefined
  ): MakerModel {
    const hasKeysA = Boolean(modelA && typeof modelA === 'object' && Object.keys(modelA).length > 0);
    const hasKeysB = Boolean(modelB && typeof modelB === 'object' && Object.keys(modelB).length > 0);
    const validA = hasKeysA && DynamicProductionEngine.isValidModel(modelA);
    const validB = hasKeysB && DynamicProductionEngine.isValidModel(modelB);

    if (validA && validB && modelA && Object.keys(modelA).length > 0 && modelB && Object.keys(modelB).length > 0) {
      return MakerBooleanGuards.safeCombineUnion(makerjsInstance, modelA, modelB);
    }
    if (validA && modelA) return modelA;
    if (validB && modelB) return modelB;
    return { units: makerjs.unitType.Millimeter, paths: {}, models: {} };
  }

  static safeCombineSubtraction(
    makerjsInstance: any,
    baseModel: MakerModel | null | undefined,
    cutModel: MakerModel | null | undefined
  ): MakerModel {
    const hasKeysBase = Boolean(baseModel && typeof baseModel === 'object' && Object.keys(baseModel).length > 0);
    const hasKeysCut = Boolean(cutModel && typeof cutModel === 'object' && Object.keys(cutModel).length > 0);
    const validBase = hasKeysBase && DynamicProductionEngine.isValidModel(baseModel);
    const validCut = hasKeysCut && DynamicProductionEngine.isValidModel(cutModel);

    if (!validBase || !baseModel) {
      return { units: makerjs.unitType.Millimeter, paths: {}, models: {} };
    }
    if (validCut && baseModel && Object.keys(baseModel).length > 0 && cutModel && Object.keys(cutModel).length > 0) {
      return MakerBooleanGuards.safeCombineSubtraction(makerjsInstance, baseModel, cutModel);
    }
    return baseModel;
  }

  static exportDynamicDXF(modelsObj: MakerModel | null | undefined, makerjsInstance?: any): string {
    if (modelsObj && Object.keys(modelsObj).length > 0) {
      if (!DynamicProductionEngine.isValidModel(modelsObj)) {
        return '';
      }

      const mjs = makerjsInstance || (globalThis as any).makerjs || makerjs;
      const millimeterUnit = mjs?.unitType?.Millimeter || makerjs.unitType.Millimeter;
      const colors = mjs?.exporter?.colors || makerjs.exporter.colors;

      MakerBooleanGuards.installGlobalGuards(mjs);

      modelsObj.units = makerjs.unitType.Millimeter;

      const clonedModel: MakerModel =
        typeof mjs?.model?.clone === 'function'
          ? mjs.model.clone(modelsObj)
          : JSON.parse(JSON.stringify(modelsObj));

      const enforceMillimeterAndLayers = (node: MakerModel, fallbackLayer = 'CUT') => {
        if (node && Object.keys(node).length > 0) {
          node.units = millimeterUnit;
          const currentLayer = (node.layer || fallbackLayer).toUpperCase();
          node.layer = currentLayer;

          if (node.paths && Object.keys(node.paths).length > 0) {
            Object.values(node.paths).forEach((p) => {
              if (p && Object.keys(p).length > 0) {
                p.layer = (p.layer || currentLayer).toUpperCase();
              }
            });
          }

          if (node.models && Object.keys(node.models).length > 0) {
            Object.values(node.models).forEach((child) => {
              if (child && Object.keys(child).length > 0 && DynamicProductionEngine.isValidModel(child)) {
                enforceMillimeterAndLayers(child, currentLayer);
              }
            });
          }
        }
      };

      clonedModel.units = millimeterUnit;
      enforceMillimeterAndLayers(clonedModel, clonedModel.layer || 'CUT');

      if (typeof mjs?.model?.zero === 'function') {
        try {
          mjs.model.zero(clonedModel);
        } catch {
          // Guard against degenerate zeroing
        }
      }

      const dxfOptions = {
        units: makerjs.unitType.Millimeter,
        usePOLYLINE: true,
        accuracy: 0.01,
        layerOptions: {
          CUT: { color: makerjs.exporter.colors.red },
          cut: { color: makerjs.exporter.colors.red },
          SCORE: { color: makerjs.exporter.colors.blue },
          score: { color: makerjs.exporter.colors.blue },
          ENGRAVE: { color: makerjs.exporter.colors.black },
          engrave: { color: makerjs.exporter.colors.black },
          GUIDE: { color: colors.green },
          guide: { color: colors.green },
        },
      };

      if (typeof mjs?.exporter?.toDXF === 'function') {
        return mjs.exporter.toDXF(clonedModel, dxfOptions);
      }

      return DynamicProductionEngine.serializeModelToAC1009DXF(clonedModel, colors);
    }

    return '';
  }

  static exportDynamicSVG(modelsObj: MakerModel | null | undefined, makerjsInstance?: any): string {
    if (!modelsObj || typeof modelsObj !== 'object' || Object.keys(modelsObj).length === 0) {
      return '<svg xmlns="http://www.w3.org/2000/svg" fill-rule="evenodd"></svg>';
    }
    if (!DynamicProductionEngine.isValidModel(modelsObj)) {
      return '<svg xmlns="http://www.w3.org/2000/svg" fill-rule="evenodd"></svg>';
    }

    const mjs = makerjsInstance || (globalThis as any).makerjs || makerjs;
    const millimeterUnit = mjs?.unitType?.Millimeter || makerjs.unitType.Millimeter;
    MakerBooleanGuards.installGlobalGuards(mjs);

    modelsObj.units = millimeterUnit;

    const clonedModel: MakerModel =
      typeof mjs?.model?.clone === 'function'
        ? mjs.model.clone(modelsObj)
        : JSON.parse(JSON.stringify(modelsObj));

    clonedModel.units = millimeterUnit;

    if (typeof mjs?.exporter?.toSVG === 'function') {
      const rawSvg: string = mjs.exporter.toSVG(clonedModel, {
        units: millimeterUnit,
        useSvgPathOnly: true,
        fillRule: 'evenodd',
        scalingStroke: false,
        svgAttrs: {
          xmlns: 'http://www.w3.org/2000/svg',
          'fill-rule': 'evenodd',
          'clip-rule': 'evenodd',
        },
        layerOptions: {
          CUT: { stroke: '#ff0000', fill: 'none', strokeWidth: '0.2mm' },
          SCORE: { stroke: '#0000ff', fill: 'none', strokeWidth: '0.2mm' },
          ENGRAVE: { stroke: '#000000', fill: '#000000', strokeWidth: '0.1mm' },
        },
      });
      const outlinedSvg = convertToOutlines(rawSvg, { preserveTextFill: false });
      return outlinedSvg.replace(
        /<path\b(?![^>]*\bfill-rule=)/gi,
        '<path fill-rule="evenodd" clip-rule="evenodd"'
      );
    }

    return '<svg xmlns="http://www.w3.org/2000/svg" fill-rule="evenodd"></svg>';
  }

  static convertToOutlines(svgString: string, options?: ConvertToOutlinesOptions): string {
    return convertToOutlines(svgString, options);
  }

  private static serializeModelToAC1009DXF(
    model: MakerModel,
    colors: { red: number; blue: number; black: number; green: number }
  ): string {
    const layerColorMap: Record<string, number> = {
      CUT: colors.red,
      SCORE: colors.blue,
      ENGRAVE: colors.black,
      GUIDE: colors.green,
    };

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    const expandBounds = (x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    };

    const sanitizeLayer = (raw?: string): string => {
      const cleaned = String(raw || 'CUT')
        .toUpperCase()
        .replace(/[^\x20-\x7E]/g, '')
        .replace(/[^A-Z0-9_-]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 31);
      return cleaned || 'CUT';
    };
    const usedLayers = new Set<string>(Object.keys(layerColorMap));
    const entityLines: string[] = [];

    const emitModelEntities = (node: MakerModel, offset: [number, number] = [0, 0], inheritedLayer = 'CUT') => {
      if (!node || typeof node !== 'object' || Object.keys(node).length === 0) return;
      const ox = offset[0] + (node.origin?.[0] || 0);
      const oy = offset[1] + (node.origin?.[1] || 0);
      const activeLayer = sanitizeLayer(node.layer || inheritedLayer);
      usedLayers.add(activeLayer);
      const aciColor = layerColorMap[activeLayer] ?? colors.red;

      if (node.paths && Object.keys(node.paths).length > 0) {
        Object.values(node.paths).forEach((p) => {
          if (!p) return;
          const pLayer = sanitizeLayer(p.layer || activeLayer);
          usedLayers.add(pLayer);
          const pColor = layerColorMap[pLayer] ?? aciColor;
          if (p.type === 'line' && p.origin && p.end) {
            const x1 = ox + p.origin[0];
            const y1 = oy + p.origin[1];
            const x2 = ox + p.end[0];
            const y2 = oy + p.end[1];
            if (Math.hypot(x2 - x1, y2 - y1) < 1e-4) return;
            expandBounds(x1, y1);
            expandBounds(x2, y2);
            entityLines.push(
              '0', 'LINE',
              '8', pLayer,
              '62', String(pColor),
              '10', x1.toFixed(4),
              '20', y1.toFixed(4),
              '30', '0.0',
              '11', x2.toFixed(4),
              '21', y2.toFixed(4),
              '31', '0.0'
            );
          } else if (p.type === 'circle' && p.origin && typeof p.radius === 'number' && p.radius > 0) {
            const cx = ox + p.origin[0];
            const cy = oy + p.origin[1];
            expandBounds(cx - p.radius, cy - p.radius);
            expandBounds(cx + p.radius, cy + p.radius);
            entityLines.push(
              '0', 'CIRCLE',
              '8', pLayer,
              '62', String(pColor),
              '10', cx.toFixed(4),
              '20', cy.toFixed(4),
              '30', '0.0',
              '40', p.radius.toFixed(4)
            );
          } else if (
            p.type === 'arc' &&
            p.origin &&
            typeof p.radius === 'number' &&
            p.radius > 0 &&
            typeof p.startAngle === 'number' &&
            typeof p.endAngle === 'number'
          ) {
            const cx = ox + p.origin[0];
            const cy = oy + p.origin[1];
            expandBounds(cx - p.radius, cy - p.radius);
            expandBounds(cx + p.radius, cy + p.radius);
            entityLines.push(
              '0', 'ARC',
              '8', pLayer,
              '62', String(pColor),
              '10', cx.toFixed(4),
              '20', cy.toFixed(4),
              '30', '0.0',
              '40', p.radius.toFixed(4),
              '50', p.startAngle.toFixed(4),
              '51', p.endAngle.toFixed(4)
            );
          }
        });
      }

      if (node.models && Object.keys(node.models).length > 0) {
        Object.values(node.models).forEach((sub) => {
          if (sub && Object.keys(sub).length > 0) {
            emitModelEntities(sub, [ox, oy], activeLayer);
          }
        });
      }
    };

    emitModelEntities(model, [0, 0], model.layer || 'CUT');

    if (!Number.isFinite(minX)) {
      minX = -100;
      minY = -100;
      maxX = 100;
      maxY = 100;
    }

    const headerAndTables: string[] = [
      '0', 'SECTION',
      '2', 'HEADER',
      '9', '$ACADVER', '1', 'AC1009',
      '9', '$EXTMIN', '10', minX.toFixed(4), '20', minY.toFixed(4), '30', '0.0',
      '9', '$EXTMAX', '10', maxX.toFixed(4), '20', maxY.toFixed(4), '30', '0.0',
      '9', '$LIMMIN', '10', minX.toFixed(4), '20', minY.toFixed(4),
      '9', '$LIMMAX', '10', maxX.toFixed(4), '20', maxY.toFixed(4),
      '0', 'ENDSEC',
      '0', 'SECTION',
      '2', 'TABLES',
      '0', 'TABLE',
      '2', 'LTYPE',
      '70', '1',
      '0', 'LTYPE',
      '2', 'CONTINUOUS',
      '70', '0',
      '3', 'Solid line',
      '72', '65',
      '73', '0',
      '40', '0.0',
      '0', 'ENDTAB',
      '0', 'TABLE',
      '2', 'LAYER',
      '70', String(usedLayers.size + (usedLayers.has('0') ? 0 : 1)),
    ];

    if (!usedLayers.has('0')) {
      headerAndTables.push('0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS');
    }

    usedLayers.forEach((layerName) => {
      const aciColor = layerColorMap[layerName] ?? colors.red;
      headerAndTables.push(
        '0', 'LAYER',
        '2', layerName,
        '70', '0',
        '62', String(aciColor),
        '6', 'CONTINUOUS'
      );
    });

    headerAndTables.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

    return [...headerAndTables, ...entityLines, '0', 'ENDSEC', '0', 'EOF'].join('\n');
  }
}

export function exportDynamicDXF(modelsObj: MakerModel | null | undefined, makerjsInstance?: any): string {
  if (modelsObj && Object.keys(modelsObj).length > 0) {
    modelsObj.units = makerjs.unitType.Millimeter;
    return DynamicProductionEngine.exportDynamicDXF(modelsObj, makerjsInstance);
  }
  return '';
}

export function exportDynamicSVG(modelsObj: MakerModel | null | undefined, makerjsInstance?: any): string {
  if (modelsObj && Object.keys(modelsObj).length > 0) {
    modelsObj.units = makerjs.unitType.Millimeter;
    return DynamicProductionEngine.exportDynamicSVG(modelsObj, makerjsInstance);
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" fill-rule="evenodd"></svg>';
}

export interface CenterLineGuideItem {
  id: string;
  axis: 'x' | 'y';
  pos: number;
  mm: number;
  isCenterLine?: boolean;
  label?: string;
}

export function ensureCenterLineGuides(
  canvasOrGuides: any,
  toleranceMm = 0.2
): any {
  if (Array.isArray(canvasOrGuides) || !canvasOrGuides) {
    const safeGuides: CenterLineGuideItem[] = Array.isArray(canvasOrGuides) ? canvasOrGuides : [];
    const hasVerticalCenterLine = safeGuides.some(
      (g) => g && g.axis === 'x' && (g.isCenterLine || Math.abs(g.mm) < toleranceMm)
    );
    const hasHorizontalCenterLine = safeGuides.some(
      (g) => g && g.axis === 'y' && (g.isCenterLine || Math.abs(g.mm) < toleranceMm)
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
        label: 'Center-Line V (0mm)',
      });
    }
    if (!hasHorizontalCenterLine) {
      nextGuides.push({
        id: 'center-line-horizontal-y',
        axis: 'y',
        pos: 0,
        mm: 0,
        isCenterLine: true,
        label: 'Center-Line H (0mm)',
      });
    }
    return nextGuides;
  }

  const canvas = canvasOrGuides;
  if (typeof canvas.getObjects !== 'function') {
    return { horizontal: null, vertical: null };
  }

  const width = typeof canvas.getWidth === 'function' ? canvas.getWidth() : canvas.width || 800;
  const height = typeof canvas.getHeight === 'function' ? canvas.getHeight() : canvas.height || 600;
  const centerX = width / 2;
  const centerY = height / 2;

  const objects: any[] = canvas.getObjects();
  let horizontalGuide = objects.find(
    (obj) => obj && (obj.id === 'center-line-horizontal' || obj.guideType === 'center-line-horizontal')
  );
  let verticalGuide = objects.find(
    (obj) => obj && (obj.id === 'center-line-vertical' || obj.guideType === 'center-line-vertical')
  );

  const fabricLib = (globalThis as any).fabric;

  if (!horizontalGuide && fabricLib?.Line) {
    horizontalGuide = new fabricLib.Line([0, centerY, width, centerY], {
      id: 'center-line-horizontal',
      guideType: 'center-line-horizontal',
      isCenterLineGuide: true,
      stroke: '#22d3ee',
      strokeWidth: 1,
      strokeDashArray: [6, 4],
      selectable: false,
      evented: false,
      excludeFromExport: true,
      hoverCursor: 'default',
      opacity: 0.75,
    });
    canvas.add(horizontalGuide);
    if (typeof horizontalGuide.sendToBack === 'function') horizontalGuide.sendToBack();
  } else if (horizontalGuide) {
    horizontalGuide.set({ x1: 0, y1: centerY, x2: width, y2: centerY });
    if (typeof horizontalGuide.setCoords === 'function') horizontalGuide.setCoords();
  }

  if (!verticalGuide && fabricLib?.Line) {
    verticalGuide = new fabricLib.Line([centerX, 0, centerX, height], {
      id: 'center-line-vertical',
      guideType: 'center-line-vertical',
      isCenterLineGuide: true,
      stroke: '#22d3ee',
      strokeWidth: 1,
      strokeDashArray: [6, 4],
      selectable: false,
      evented: false,
      excludeFromExport: true,
      hoverCursor: 'default',
      opacity: 0.75,
    });
    canvas.add(verticalGuide);
    if (typeof verticalGuide.sendToBack === 'function') verticalGuide.sendToBack();
  } else if (verticalGuide) {
    verticalGuide.set({ x1: centerX, y1: 0, x2: centerX, y2: height });
    if (typeof verticalGuide.setCoords === 'function') verticalGuide.setCoords();
  }

  if (typeof canvas.requestRenderAll === 'function') {
    canvas.requestRenderAll();
  } else if (typeof canvas.renderAll === 'function') {
    canvas.renderAll();
  }

  return { horizontal: horizontalGuide, vertical: verticalGuide };
}

export { convertToOutlines, registerOpentypeFont, loadOpentypeFont };
export type { ConvertToOutlinesOptions };

