export type SidebarMode = 'tools' | 'archive' | 'materials' | 'batch';

export interface CanvasItem {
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

export interface SmartSnapGuide {
  id: string;
  axis: 'x' | 'y';
  pos: number;
  kind: 'sheet-origin' | 'sheet-edge' | 'sheet-center' | 'item-center' | 'item-edge' | 'user-guide' | 'grid';
  label: string;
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
