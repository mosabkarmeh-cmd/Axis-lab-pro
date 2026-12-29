/**
 * ============================================================================
 * AxisLab_CadControls.ts
 * Isolated AutoCAD-Style Selection & Navigation Sandbox for Axis Lab Pro
 * ============================================================================
 * STRICT ADDITIVE-ONLY MODULE:
 * - Zero dependency on Fabric.js (works directly on Axis Lab Pro's React/SVG DOM
 *   canvas AND provides a duck-typed adapter for Fabric.js v5/v6 if ever passed).
 * - Zero mutation of existing nesting, persistence, pricing, tracing, or DXF engines.
 * - Instant kill-switch via `ENABLE_CAD_CONTROLS = false` in `src/App.tsx`.
 * - Full StrictMode-safe listener cleanup via `dispose()`.
 * ============================================================================
 */

export interface AxisCadPoint {
  x: number;
  y: number;
}

export interface AxisCadRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface AxisCadItemLike {
  id: string;
  x: number;
  y: number;
  widthMm: number;
  heightMm: number;
  rotation?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  locked?: boolean;
  selectable?: boolean;
  evented?: boolean;
  excludeFromExport?: boolean;
  isSheetGuide?: boolean;
  isHelper?: boolean;
  isBoard?: boolean;
  isGrid?: boolean;
  groupId?: string;
}

export interface AxisCadViewportTransform {
  zoom: number;
  panX: number;
  panY: number;
  pxPerMm: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
}

export interface AxisCadControlsOptions {
  /** Guard flag: when true (boot hydration, active tool, etc.), controls stay dormant */
  isDisabled?: () => boolean;
  /** Returns true when Space hand-pan or another pan mode is active */
  isPanModeActive?: () => boolean;
  /** Returns true when Box-Zoom / draw / measure tool is active */
  isActiveToolBlocking?: () => boolean;
  /** Returns current canvas items snapshot */
  getItems: () => AxisCadItemLike[];
  /** Returns current viewport transform (`zoom`, `pan`, `pxPerMm`, sheet size) */
  getViewportTransform: () => AxisCadViewportTransform;
  /** Returns currently selected item IDs */
  getSelectedIds?: () => string[];
  /** Called on Window/Crossing selection, empty-click deselect (`null`), or Esc clear */
  onSelectionChange?: (ids: string[] | null) => void;
  /** Called on Zoom Extents (double middle-click) or optional wheel zoom */
  onViewportChange?: (next: { zoom: number; panX: number; panY: number }) => void;
  /** Existing delete handler (preserves Undo/Redo, pricing & autosave) */
  onDeleteSelected?: () => void;
  /** Existing select-all handler */
  onSelectAll?: () => void;
  /** Existing arrow-nudge handler receiving exact mm delta (already scaled by 1mm / 10mm) */
  onNudgeSelectedMm?: (dxMm: number, dyMm: number) => void;
  /** Feature conflict guards (disable duplicates when App.tsx already handles them) */
  enableWindowCrossingSelection?: boolean;
  enableEmptyClickDeselect?: boolean;
  enableMiddleDoubleClickZoomExtents?: boolean;
  enableWheelZoom?: boolean;
  enableMiddleMousePan?: boolean;
  enableSpacePan?: boolean;
  enableEscape?: boolean;
  enableDelete?: boolean;
  enableArrows?: boolean;
  enableSelectAll?: boolean;
  /** CSS selector matching interactive canvas items/handles that should NOT start marquee */
  interactiveItemSelector?: string;
}

export interface AxisCadControlsHandle {
  dispose: () => void;
  zoomExtents: () => void;
  cancelActiveInteraction: () => boolean;
  isInteracting: () => boolean;
}

/** AutoCAD visual specification constants */
const WINDOW_FILL = 'rgba(59, 130, 246, 0.14)';
const WINDOW_STROKE = '#3B82F6';
const CROSSING_FILL = 'rgba(34, 197, 94, 0.14)';
const CROSSING_STROKE = '#22C55E';
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 20;
const CLICK_DRAG_THRESHOLD_PX = 4;
const DOUBLE_MIDDLE_CLICK_MS = 350;

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = (el as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if ((el as HTMLElement).isContentEditable) return true;
  return false;
}

function isProtectedNonPart(item: AxisCadItemLike): boolean {
  if (!item) return true;
  if (item.locked === true) return true;
  if (item.selectable === false || item.evented === false) return true;
  if (item.excludeFromExport === true) return true;
  if (item.isSheetGuide || item.isHelper || item.isBoard || item.isGrid) return true;
  if (item.id === 'sheet-boundary-guide') return true;
  if (typeof item.id === 'string' && item.id.startsWith('sheet-frame-')) return true;
  return false;
}

/**
 * Computes the 4 rotated corner points of a canvas item in viewport screen pixels.
 */
function getItemScreenCorners(
  item: AxisCadItemLike,
  vpW: number,
  vpH: number,
  tf: AxisCadViewportTransform
): AxisCadPoint[] {
  const safePxPerMm = Number.isFinite(tf.pxPerMm) && tf.pxPerMm > 0 ? tf.pxPerMm : 0.6;
  const sc = Number.isFinite(item.scale) ? (item.scale as number) : 1;
  const sx = Math.abs(Number.isFinite(item.scaleX) ? (item.scaleX as number) : sc) || 1;
  const sy = Math.abs(Number.isFinite(item.scaleY) ? (item.scaleY as number) : sc) || 1;
  const halfW = Math.max(1, (Number(item.widthMm) || 0) * safePxPerMm * sx) * 0.5;
  const halfH = Math.max(1, (Number(item.heightMm) || 0) * safePxPerMm * sy) * 0.5;
  const rad = ((Number(item.rotation) || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = vpW * 0.5 + tf.panX + (Number(item.x) || 0) * tf.zoom;
  const cy = vpH * 0.5 + tf.panY + (Number(item.y) || 0) * tf.zoom;

  const locals: AxisCadPoint[] = [
    { x: -halfW, y: -halfH },
    { x: halfW, y: -halfH },
    { x: halfW, y: halfH },
    { x: -halfW, y: halfH },
  ];
  return locals.map((p) => ({
    x: cx + (p.x * cos - p.y * sin) * tf.zoom,
    y: cy + (p.x * sin + p.y * cos) * tf.zoom,
  }));
}

function pointInRect(p: AxisCadPoint, r: AxisCadRect): boolean {
  return p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY;
}

function pointInConvQuad(p: AxisCadPoint, quad: AxisCadPoint[]): boolean {
  let sign = 0;
  for (let i = 0; i < quad.length; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % quad.length];
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(cross) < 1e-6) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

function segmentsIntersect(a: AxisCadPoint, b: AxisCadPoint, c: AxisCadPoint, d: AxisCadPoint): boolean {
  const cross = (p: AxisCadPoint, q: AxisCadPoint, r: AxisCadPoint) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  const onSeg = (p: AxisCadPoint, q: AxisCadPoint, r: AxisCadPoint) =>
    r.x >= Math.min(p.x, q.x) - 1e-6 &&
    r.x <= Math.max(p.x, q.x) + 1e-6 &&
    r.y >= Math.min(p.y, q.y) - 1e-6 &&
    r.y <= Math.max(p.y, q.y) + 1e-6;
  if (Math.abs(d1) < 1e-6 && onSeg(a, b, c)) return true;
  if (Math.abs(d2) < 1e-6 && onSeg(a, b, d)) return true;
  if (Math.abs(d3) < 1e-6 && onSeg(c, d, a)) return true;
  if (Math.abs(d4) < 1e-6 && onSeg(c, d, b)) return true;
  return false;
}

function isQuadContainedInRect(quad: AxisCadPoint[], rect: AxisCadRect): boolean {
  for (let i = 0; i < quad.length; i++) {
    if (!pointInRect(quad[i], rect)) return false;
  }
  return true;
}

function doesQuadIntersectRect(quad: AxisCadPoint[], rect: AxisCadRect): boolean {
  // 1. Fast AABB rejection
  let qMinX = Infinity;
  let qMinY = Infinity;
  let qMaxX = -Infinity;
  let qMaxY = -Infinity;
  for (let i = 0; i < quad.length; i++) {
    const p = quad[i];
    if (p.x < qMinX) qMinX = p.x;
    if (p.y < qMinY) qMinY = p.y;
    if (p.x > qMaxX) qMaxX = p.x;
    if (p.y > qMaxY) qMaxY = p.y;
  }
  if (qMaxX < rect.minX || qMinX > rect.maxX || qMaxY < rect.minY || qMinY > rect.maxY) {
    return false;
  }
  // 2. Any item corner inside rect
  for (let i = 0; i < quad.length; i++) {
    if (pointInRect(quad[i], rect)) return true;
  }
  // 3. Any rect corner inside rotated item quad
  const rCorners: AxisCadPoint[] = [
    { x: rect.minX, y: rect.minY },
    { x: rect.maxX, y: rect.minY },
    { x: rect.maxX, y: rect.maxY },
    { x: rect.minX, y: rect.maxY },
  ];
  for (let i = 0; i < 4; i++) {
    if (pointInConvQuad(rCorners[i], quad)) return true;
  }
  // 4. Any edge pair crossing
  for (let i = 0; i < quad.length; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % quad.length];
    for (let j = 0; j < 4; j++) {
      const c = rCorners[j];
      const d = rCorners[(j + 1) % 4];
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

/**
 * Pure Fabric.js v5/v6 duck-typed compatibility adapter.
 * Not used by default (Axis Lab Pro renders on React/SVG DOM), preserved so
 * callers with a Fabric.js canvas instance can attach the identical Window/Crossing
 * behavior cleanly without installing Fabric as a hard dependency.
 */
function attachFabricCadControls(
  fabricCanvas: any,
  options: AxisCadControlsOptions
): AxisCadControlsHandle {
  const defaultSelColor = fabricCanvas.selectionColor ?? 'rgba(100, 100, 255, 0.3)';
  const defaultBorderColor = fabricCanvas.selectionBorderColor ?? 'rgba(255, 255, 255, 0.3)';
  const defaultDash = Array.isArray(fabricCanvas.selectionDashArray)
    ? fabricCanvas.selectionDashArray.slice()
    : [];
  const defaultFullyContained = Boolean(fabricCanvas.selectionFullyContained);

  let startPt: AxisCadPoint | null = null;
  let isMarquee = false;
  let isMiddlePanning = false;
  let lastPanClient: AxisCadPoint | null = null;
  let prevSelection = true;
  let spaceHeld = false;
  let lastMidDownMs = 0;

  const restoreDefaults = () => {
    fabricCanvas.selectionColor = defaultSelColor;
    fabricCanvas.selectionBorderColor = defaultBorderColor;
    fabricCanvas.selectionDashArray = defaultDash.slice();
    fabricCanvas.selectionFullyContained = defaultFullyContained;
  };

  const zoomExtents = () => {
    const objs = typeof fabricCanvas.getObjects === 'function' ? fabricCanvas.getObjects() : [];
    const real = objs.filter((o: any) => o && !isProtectedNonPart(o));
    const tf = options.getViewportTransform();
    const w = typeof fabricCanvas.getWidth === 'function' ? fabricCanvas.getWidth() : 1200;
    const h = typeof fabricCanvas.getHeight === 'function' ? fabricCanvas.getHeight() : 800;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    if (real.length > 0) {
      for (const o of real) {
        const br = typeof o.getBoundingRect === 'function' ? o.getBoundingRect(true) : null;
        if (!br || !Number.isFinite(br.left) || !Number.isFinite(br.top)) continue;
        minX = Math.min(minX, br.left);
        minY = Math.min(minY, br.top);
        maxX = Math.max(maxX, br.left + br.width);
        maxY = Math.max(maxY, br.top + br.height);
      }
    }
    if (!Number.isFinite(minX)) {
      const sw = (tf.sheetWidthMm || 1200) * (tf.pxPerMm || 0.6);
      const sh = (tf.sheetHeightMm || 800) * (tf.pxPerMm || 0.6);
      minX = -sw * 0.5; maxX = sw * 0.5; minY = -sh * 0.5; maxY = sh * 0.5;
    }
    const bw = Math.max(10, maxX - minX);
    const bh = Math.max(10, maxY - minY);
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((w * 0.84) / bw, (h * 0.84) / bh)));
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    if (typeof fabricCanvas.setViewportTransform === 'function') {
      fabricCanvas.setViewportTransform([z, 0, 0, z, w * 0.5 - cx * z, h * 0.5 - cy * z]);
    }
    fabricCanvas.requestRenderAll?.();
  };

  const onMouseDown = (opt: any) => {
    if (options.isDisabled?.() || options.isActiveToolBlocking?.()) return;
    const ev: MouseEvent | undefined = opt?.e;
    if (!ev) return;

    if (options.enableMiddleMousePan && ev.button === 1) {
      const now = performance.now();
      if (options.enableMiddleDoubleClickZoomExtents && now - lastMidDownMs < DOUBLE_MIDDLE_CLICK_MS) {
        ev.preventDefault();
        lastMidDownMs = 0;
        zoomExtents();
        return;
      }
      lastMidDownMs = now;
      ev.preventDefault();
      isMiddlePanning = true;
      prevSelection = Boolean(fabricCanvas.selection);
      fabricCanvas.selection = false;
      lastPanClient = { x: ev.clientX, y: ev.clientY };
      if (fabricCanvas.upperCanvasEl) fabricCanvas.upperCanvasEl.style.cursor = 'grabbing';
      return;
    }

    if (options.enableSpacePan && spaceHeld && ev.button === 0) {
      ev.preventDefault();
      isMiddlePanning = true;
      prevSelection = Boolean(fabricCanvas.selection);
      fabricCanvas.selection = false;
      lastPanClient = { x: ev.clientX, y: ev.clientY };
      if (fabricCanvas.upperCanvasEl) fabricCanvas.upperCanvasEl.style.cursor = 'grabbing';
      return;
    }

    if (ev.button === 0 && !opt.target) {
      const p = opt.pointer || (typeof fabricCanvas.getPointer === 'function' ? fabricCanvas.getPointer(ev) : null);
      if (p) {
        startPt = { x: p.x, y: p.y };
        isMarquee = true;
      }
    }
  };

  const onMouseMove = (opt: any) => {
    const ev: MouseEvent | undefined = opt?.e;
    if (!ev) return;
    if (isMiddlePanning && lastPanClient) {
      const dx = ev.clientX - lastPanClient.x;
      const dy = ev.clientY - lastPanClient.y;
      lastPanClient = { x: ev.clientX, y: ev.clientY };
      if (typeof fabricCanvas.relativePan === 'function') {
        fabricCanvas.relativePan({ x: dx, y: dy });
      }
      fabricCanvas.requestRenderAll?.();
      return;
    }
    if (isMarquee && startPt && options.enableWindowCrossingSelection !== false) {
      const p = opt.pointer || (typeof fabricCanvas.getPointer === 'function' ? fabricCanvas.getPointer(ev) : null);
      if (!p) return;
      const isWindow = p.x >= startPt.x;
      fabricCanvas.selectionColor = isWindow ? WINDOW_FILL : CROSSING_FILL;
      fabricCanvas.selectionBorderColor = isWindow ? WINDOW_STROKE : CROSSING_STROKE;
      fabricCanvas.selectionDashArray = isWindow ? [] : [6, 4];
      fabricCanvas.selectionFullyContained = isWindow;
    }
  };

  const onMouseUp = (opt: any) => {
    if (isMiddlePanning) {
      isMiddlePanning = false;
      lastPanClient = null;
      fabricCanvas.selection = prevSelection;
      if (fabricCanvas.upperCanvasEl) fabricCanvas.upperCanvasEl.style.cursor = '';
    }
    if (isMarquee) {
      const ev: MouseEvent | undefined = opt?.e;
      const p = opt?.pointer || (ev && typeof fabricCanvas.getPointer === 'function' ? fabricCanvas.getPointer(ev) : null);
      if (startPt && p && Math.hypot(p.x - startPt.x, p.y - startPt.y) < CLICK_DRAG_THRESHOLD_PX) {
        if (options.enableEmptyClickDeselect !== false) {
          fabricCanvas.discardActiveObject?.();
          options.onSelectionChange?.(null);
          fabricCanvas.requestRenderAll?.();
        }
      }
      isMarquee = false;
      startPt = null;
      restoreDefaults();
    }
  };

  const onMouseWheel = (opt: any) => {
    if (!options.enableWheelZoom || options.isDisabled?.()) return;
    const ev: WheelEvent | undefined = opt?.e;
    if (!ev) return;
    ev.preventDefault();
    ev.stopPropagation();
    const curZ = typeof fabricCanvas.getZoom === 'function' ? fabricCanvas.getZoom() : 1;
    const nextZ = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, curZ * Math.exp(-ev.deltaY * 0.0022)));
    if (typeof fabricCanvas.zoomToPoint === 'function') {
      fabricCanvas.zoomToPoint({ x: ev.offsetX, y: ev.offsetY }, nextZ);
    }
    fabricCanvas.requestRenderAll?.();
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (options.isDisabled?.() || isEditableElement(document.activeElement)) return;
    if (options.enableSpacePan && ev.code === 'Space' && !ev.repeat) {
      spaceHeld = true;
    } else if (options.enableEscape !== false && ev.key === 'Escape') {
      if (isMarquee || isMiddlePanning) {
        isMarquee = false;
        isMiddlePanning = false;
        startPt = null;
        restoreDefaults();
        fabricCanvas.requestRenderAll?.();
        return;
      }
      fabricCanvas.discardActiveObject?.();
      options.onSelectionChange?.(null);
      fabricCanvas.requestRenderAll?.();
    }
  };
  const onKeyUp = (ev: KeyboardEvent) => {
    if (ev.code === 'Space') spaceHeld = false;
  };
  const onBlur = () => {
    spaceHeld = false;
    isMiddlePanning = false;
  };

  fabricCanvas.on?.('mouse:down', onMouseDown);
  fabricCanvas.on?.('mouse:move', onMouseMove);
  fabricCanvas.on?.('mouse:up', onMouseUp);
  if (options.enableWheelZoom) fabricCanvas.on?.('mouse:wheel', onMouseWheel);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return {
    zoomExtents,
    isInteracting: () => isMarquee || isMiddlePanning,
    cancelActiveInteraction: () => {
      if (!isMarquee && !isMiddlePanning) return false;
      isMarquee = false;
      isMiddlePanning = false;
      startPt = null;
      restoreDefaults();
      fabricCanvas.requestRenderAll?.();
      return true;
    },
    dispose: () => {
      fabricCanvas.off?.('mouse:down', onMouseDown);
      fabricCanvas.off?.('mouse:move', onMouseMove);
      fabricCanvas.off?.('mouse:up', onMouseUp);
      if (options.enableWheelZoom) fabricCanvas.off?.('mouse:wheel', onMouseWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      restoreDefaults();
    },
  };
}

/**
 * Initializes AutoCAD-style Window/Crossing selection, empty-click deselect,
 * middle-mouse double-click Zoom Extents, and optional navigation/shortcuts
 * on Axis Lab Pro's viewport element (or a Fabric.js v5/v6 canvas if supplied).
 */
export function initAxisCadControls(
  target: HTMLElement | any,
  options: AxisCadControlsOptions
): AxisCadControlsHandle {
  if (!target) {
    return {
      dispose: () => {},
      zoomExtents: () => {},
      cancelActiveInteraction: () => false,
      isInteracting: () => false,
    };
  }

  // If a Fabric.js v5/v6 canvas instance is ever passed, delegate to the Fabric adapter
  if (typeof target.on === 'function' && typeof target.getObjects === 'function') {
    return attachFabricCadControls(target, options);
  }

  const viewportEl = target as HTMLElement;
  const enableMarquee = options.enableWindowCrossingSelection !== false;
  const enableDeselect = options.enableEmptyClickDeselect !== false;
  const enableMidDblZoomExtents = options.enableMiddleDoubleClickZoomExtents !== false;
  const enableEscape = options.enableEscape !== false;
  const interactiveSelector =
    options.interactiveItemSelector || '.cad-item-layer, button, [role="button"], input, textarea, select, [data-cad-handle="true"]';

  // Pure DOM marquee overlay (zero React re-renders during drag -> 60fps on 300+ parts)
  const overlayEl = document.createElement('div');
  overlayEl.setAttribute('data-exclude-from-export', 'true');
  overlayEl.setAttribute('data-axis-cad-marquee', 'true');
  overlayEl.style.position = 'absolute';
  overlayEl.style.pointerEvents = 'none';
  overlayEl.style.display = 'none';
  overlayEl.style.zIndex = '60';
  overlayEl.style.boxSizing = 'border-box';
  viewportEl.appendChild(overlayEl);

  const badgeEl = document.createElement('div');
  badgeEl.style.position = 'absolute';
  badgeEl.style.top = '-20px';
  badgeEl.style.left = '0';
  badgeEl.style.fontSize = '10px';
  badgeEl.style.fontFamily = 'monospace';
  badgeEl.style.fontWeight = '700';
  badgeEl.style.padding = '1px 5px';
  badgeEl.style.borderRadius = '2px';
  badgeEl.style.whiteSpace = 'nowrap';
  badgeEl.style.color = '#F8FAFC';
  badgeEl.style.letterSpacing = '0.03em';
  overlayEl.appendChild(badgeEl);

  let isSelecting = false;
  let startLocal: AxisCadPoint | null = null;
  let currLocal: AxisCadPoint | null = null;
  let shiftAtStart = false;
  let lastMidDownMs = 0;
  let spaceHeld = false;
  let panClientLast: AxisCadPoint | null = null;
  let isCustomPanning = false;
  let prevCursor = '';
  let arrowDebounceTimer: number | null = null;

  const isBlocked = (): boolean =>
    Boolean(
      options.isDisabled?.() ||
        options.isActiveToolBlocking?.() ||
        options.isPanModeActive?.()
    );

  const hideOverlay = () => {
    overlayEl.style.display = 'none';
  };

  const updateOverlay = (s: AxisCadPoint, c: AxisCadPoint) => {
    const left = Math.min(s.x, c.x);
    const top = Math.min(s.y, c.y);
    const width = Math.abs(c.x - s.x);
    const height = Math.abs(c.y - s.y);
    const isWindow = c.x >= s.x;

    overlayEl.style.display = width >= 2 || height >= 2 ? 'block' : 'none';
    overlayEl.style.left = `${left}px`;
    overlayEl.style.top = `${top}px`;
    overlayEl.style.width = `${width}px`;
    overlayEl.style.height = `${height}px`;
    overlayEl.style.backgroundColor = isWindow ? WINDOW_FILL : CROSSING_FILL;
    overlayEl.style.border = isWindow
      ? `1.5px solid ${WINDOW_STROKE}`
      : `1.5px dashed ${CROSSING_STROKE}`;
    badgeEl.style.backgroundColor = isWindow ? WINDOW_STROKE : CROSSING_STROKE;
    badgeEl.textContent = isWindow ? 'WINDOW (احتواء كامل)' : 'CROSSING (تقاطع)';
  };

  const cancelActiveInteraction = (): boolean => {
    let didCancel = false;
    if (isSelecting) {
      isSelecting = false;
      startLocal = null;
      currLocal = null;
      hideOverlay();
      didCancel = true;
    }
    if (isCustomPanning) {
      isCustomPanning = false;
      panClientLast = null;
      viewportEl.style.cursor = prevCursor;
      didCancel = true;
    }
    return didCancel;
  };

  const zoomExtents = () => {
    if (!options.onViewportChange) return;
    const tf = options.getViewportTransform();
    const vpRect = viewportEl.getBoundingClientRect();
    const vpW = Math.max(200, vpRect.width || 1200);
    const vpH = Math.max(160, vpRect.height || 800);
    const safePxPerMm = Number.isFinite(tf.pxPerMm) && tf.pxPerMm > 0 ? tf.pxPerMm : 0.6;
    const sheetHalfW = Math.max(60, ((Number(tf.sheetWidthMm) || 1200) * safePxPerMm) * 0.5);
    const sheetHalfH = Math.max(40, ((Number(tf.sheetHeightMm) || 800) * safePxPerMm) * 0.5);

    // Include sheet bounds + all real placed items
    let minX = -sheetHalfW;
    let minY = -sheetHalfH;
    let maxX = sheetHalfW;
    let maxY = sheetHalfH;

    const items = options.getItems();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || it.isSheetGuide || it.isHelper || it.isBoard || it.isGrid) continue;
      const sc = Number.isFinite(it.scale) ? (it.scale as number) : 1;
      const sx = Math.abs(Number.isFinite(it.scaleX) ? (it.scaleX as number) : sc) || 1;
      const sy = Math.abs(Number.isFinite(it.scaleY) ? (it.scaleY as number) : sc) || 1;
      const hw = Math.max(1, (Number(it.widthMm) || 0) * safePxPerMm * sx) * 0.5;
      const hh = Math.max(1, (Number(it.heightMm) || 0) * safePxPerMm * sy) * 0.5;
      const rad = ((Number(it.rotation) || 0) * Math.PI) / 180;
      const extX = Math.abs(hw * Math.cos(rad)) + Math.abs(hh * Math.sin(rad));
      const extY = Math.abs(hw * Math.sin(rad)) + Math.abs(hh * Math.cos(rad));
      const ix = Number(it.x) || 0;
      const iy = Number(it.y) || 0;
      if (ix - extX < minX) minX = ix - extX;
      if (iy - extY < minY) minY = iy - extY;
      if (ix + extX > maxX) maxX = ix + extX;
      if (iy + extY > maxY) maxY = iy + extY;
    }

    const spanW = Math.max(40, maxX - minX);
    const spanH = Math.max(40, maxY - minY);
    if (!Number.isFinite(spanW) || !Number.isFinite(spanH)) return;

    // Fit centered with ~8% padding on each side (84% usable viewport)
    const rawZoom = Math.min((vpW * 0.84) / spanW, (vpH * 0.84) / spanH);
    const nextZoom = Number(Math.max(0.15, Math.min(12, rawZoom)).toFixed(3));
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const nextPanX = Math.round(-cx * nextZoom);
    const nextPanY = Math.round(-cy * nextZoom);

    if (Number.isFinite(nextZoom) && Number.isFinite(nextPanX) && Number.isFinite(nextPanY)) {
      options.onViewportChange({ zoom: nextZoom, panX: nextPanX, panY: nextPanY });
    }
  };

  const commitMarqueeSelection = (s: AxisCadPoint, c: AxisCadPoint, additive: boolean) => {
    const isWindow = c.x >= s.x;
    const rect: AxisCadRect = {
      minX: Math.min(s.x, c.x),
      minY: Math.min(s.y, c.y),
      maxX: Math.max(s.x, c.x),
      maxY: Math.max(s.y, c.y),
    };
    const vpRect = viewportEl.getBoundingClientRect();
    const vpW = vpRect.width || 1200;
    const vpH = vpRect.height || 800;
    const tf = options.getViewportTransform();
    const items = options.getItems();

    const matchedIds: string[] = [];
    const matchedGroups = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (isProtectedNonPart(it)) continue;
      const quad = getItemScreenCorners(it, vpW, vpH, tf);
      const hit = isWindow ? isQuadContainedInRect(quad, rect) : doesQuadIntersectRect(quad, rect);
      if (hit) {
        matchedIds.push(it.id);
        if (it.groupId) matchedGroups.add(it.groupId);
      }
    }

    // Expand group members cleanly for any matched grouped part
    if (matchedGroups.size > 0) {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!isProtectedNonPart(it) && it.groupId && matchedGroups.has(it.groupId)) {
          if (!matchedIds.includes(it.id)) matchedIds.push(it.id);
        }
      }
    }

    if (additive) {
      const existing = options.getSelectedIds?.() || [];
      const merged = Array.from(new Set([...existing, ...matchedIds]));
      options.onSelectionChange?.(merged.length > 0 ? merged : null);
    } else {
      options.onSelectionChange?.(matchedIds.length > 0 ? matchedIds : null);
    }
  };

  const onMouseDownCapture = (e: MouseEvent) => {
    if (options.isDisabled?.()) return;

    // Middle-mouse double-click -> Zoom Extents (does not break existing middle-drag pan)
    if (e.button === 1 && enableMidDblZoomExtents) {
      const now = performance.now();
      if (now - lastMidDownMs < DOUBLE_MIDDLE_CLICK_MS) {
        lastMidDownMs = 0;
        e.preventDefault();
        e.stopPropagation();
        zoomExtents();
        return;
      }
      lastMidDownMs = now;
    }

    // Optional standalone middle-mouse or Space pan (off by default when App.tsx already handles it)
    if (
      (options.enableMiddleMousePan && e.button === 1) ||
      (options.enableSpacePan && spaceHeld && e.button === 0)
    ) {
      e.preventDefault();
      e.stopPropagation();
      isCustomPanning = true;
      prevCursor = viewportEl.style.cursor;
      viewportEl.style.cursor = 'grabbing';
      panClientLast = { x: e.clientX, y: e.clientY };
      return;
    }

    // Left-click / drag on EMPTY canvas space -> AutoCAD Window/Crossing Selection & Deselect
    if (!enableMarquee && !enableDeselect) return;
    if (e.button !== 0 || e.altKey || spaceHeld || isBlocked()) return;

    const targetEl = e.target as HTMLElement | null;
    if (targetEl && targetEl.closest(interactiveSelector)) return;

    // Intercept ONLY empty-space left click so App.tsx doesn't hijack it into panning
    e.stopPropagation();

    const vpRect = viewportEl.getBoundingClientRect();
    const x = e.clientX - vpRect.left;
    const y = e.clientY - vpRect.top;
    isSelecting = true;
    startLocal = { x, y };
    currLocal = { x, y };
    shiftAtStart = e.shiftKey;
  };

  const onWindowMouseMove = (e: MouseEvent) => {
    if (isCustomPanning && panClientLast && options.onViewportChange) {
      const dx = e.clientX - panClientLast.x;
      const dy = e.clientY - panClientLast.y;
      panClientLast = { x: e.clientX, y: e.clientY };
      const tf = options.getViewportTransform();
      options.onViewportChange({
        zoom: tf.zoom,
        panX: Math.round(tf.panX + dx),
        panY: Math.round(tf.panY + dy),
      });
      return;
    }
    if (!isSelecting || !startLocal || !enableMarquee) return;
    const vpRect = viewportEl.getBoundingClientRect();
    currLocal = {
      x: Math.max(0, Math.min(vpRect.width, e.clientX - vpRect.left)),
      y: Math.max(0, Math.min(vpRect.height, e.clientY - vpRect.top)),
    };
    const dist = Math.hypot(currLocal.x - startLocal.x, currLocal.y - startLocal.y);
    if (dist >= CLICK_DRAG_THRESHOLD_PX) {
      updateOverlay(startLocal, currLocal);
    } else {
      hideOverlay();
    }
  };

  const onWindowMouseUp = () => {
    if (isCustomPanning) {
      isCustomPanning = false;
      panClientLast = null;
      viewportEl.style.cursor = prevCursor;
    }
    if (!isSelecting || !startLocal) return;
    const s = startLocal;
    const c = currLocal || s;
    const wasShift = shiftAtStart;
    isSelecting = false;
    startLocal = null;
    currLocal = null;
    hideOverlay();

    const movedDist = Math.hypot(c.x - s.x, c.y - s.y);
    if (movedDist < CLICK_DRAG_THRESHOLD_PX) {
      if (enableDeselect) {
        options.onSelectionChange?.(null);
      }
      return;
    }
    if (enableMarquee) {
      commitMarqueeSelection(s, c, wasShift);
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (!options.enableWheelZoom || !options.onViewportChange || options.isDisabled?.()) return;
    e.preventDefault();
    e.stopPropagation();
    const vpRect = viewportEl.getBoundingClientRect();
    const focalX = e.clientX - vpRect.left - vpRect.width * 0.5;
    const focalY = e.clientY - vpRect.top - vpRect.height * 0.5;
    const tf = options.getViewportTransform();
    const factor = Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * 0.0022);
    const nextZoom = Number(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, tf.zoom * factor)).toFixed(3));
    const ratio = nextZoom / Math.max(0.05, tf.zoom);
    options.onViewportChange({
      zoom: nextZoom,
      panX: Math.round(focalX - (focalX - tf.panX) * ratio),
      panY: Math.round(focalY - (focalY - tf.panY) * ratio),
    });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (options.isDisabled?.() || isEditableElement(document.activeElement)) return;

    if (options.enableSpacePan && e.code === 'Space' && !e.repeat) {
      spaceHeld = true;
      return;
    }

    if (enableEscape && (e.code === 'Escape' || e.key === 'Escape')) {
      if (cancelActiveInteraction()) {
        e.stopPropagation();
        return;
      }
      if (options.onSelectionChange) {
        const curSel = options.getSelectedIds?.() || [];
        if (curSel.length > 0) {
          options.onSelectionChange(null);
        }
      }
      return;
    }

    if (options.enableDelete && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      options.onDeleteSelected?.();
      return;
    }

    if (options.enableSelectAll && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      options.onSelectAll?.();
      return;
    }

    if (
      options.enableArrows &&
      options.onNudgeSelectedMm &&
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
    ) {
      e.preventDefault();
      const stepMm = e.shiftKey ? 10 : 1;
      const dxMm = e.key === 'ArrowLeft' ? -stepMm : e.key === 'ArrowRight' ? stepMm : 0;
      const dyMm = e.key === 'ArrowUp' ? -stepMm : e.key === 'ArrowDown' ? stepMm : 0;
      if (arrowDebounceTimer !== null) window.clearTimeout(arrowDebounceTimer);
      arrowDebounceTimer = window.setTimeout(() => {
        arrowDebounceTimer = null;
      }, 60);
      options.onNudgeSelectedMm(dxMm, dyMm);
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space') spaceHeld = false;
  };

  const onBlur = () => {
    spaceHeld = false;
    cancelActiveInteraction();
  };

  viewportEl.addEventListener('mousedown', onMouseDownCapture, true);
  if (options.enableWheelZoom) {
    viewportEl.addEventListener('wheel', onWheel, { passive: false });
  }
  window.addEventListener('mousemove', onWindowMouseMove, { passive: true });
  window.addEventListener('mouseup', onWindowMouseUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return {
    zoomExtents,
    cancelActiveInteraction,
    isInteracting: () => isSelecting || isCustomPanning,
    dispose: () => {
      if (arrowDebounceTimer !== null) {
        window.clearTimeout(arrowDebounceTimer);
        arrowDebounceTimer = null;
      }
      viewportEl.removeEventListener('mousedown', onMouseDownCapture, true);
      if (options.enableWheelZoom) {
        viewportEl.removeEventListener('wheel', onWheel);
      }
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      cancelActiveInteraction();
      if (overlayEl.parentNode === viewportEl) {
        viewportEl.removeChild(overlayEl);
      }
    },
  };
}
