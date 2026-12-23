/**
 * AxisLab_DesktopTraceEngine.ts
 * Pure, DOM-free, 100% offline industrial Raster-to-Vector engine matching
 * desktop CAD/CAM reference controls (LightBurn Trace, CorelDRAW PowerTRACE,
 * Adobe Illustrator Image Trace, Inkscape Potrace).
 */

export type ThresholdMode = 'otsu' | 'manual' | 'adaptive_bradley';
export type TracePresetId = 'logo_precision' | 'sketch_centerline' | 'mobile_cut_engrave';

export interface DesktopTraceOptions {
  targetWidthMm: number;
  targetHeightMm: number;
  thresholdMode: ThresholdMode;
  threshold: number; // 0..255
  cutoff: number; // 0..255 (pixels >= cutoff clamped to pure white 255)
  ignoreWhite: boolean; // default true
  invert: boolean;
  denoiseMedian: boolean; // 3x3 edge-preserving median filter for mobile photos
  cornerAlphaMax: number; // 0.0..1.33 (default 0.85; lower = sharper corners)
  pathFittingPct: number; // 0..100% (100% = tightest fit to pixel edge)
  optTolerance: number; // 0.0..2.0 (curve optimization / Bézier merge tolerance)
  turdSizePx2: number; // 1..100 px² (default 8; discard micro-speckles)
  centerlineMode: boolean; // Zhang-Suen skeletonization single-line cut
  autoCutEngraveSplit: boolean; // Outermost = CUT (red), inner details = ENGRAVE (blue)
  offsetContourMm: number; // Optional outward offset on CUT contour (mm)
}

export interface DesktopTracePreset {
  id: TracePresetId;
  label: string;
  subtitle: string;
  options: Partial<DesktopTraceOptions>;
}

export interface DesktopTracePathItem {
  layer: 'CUT' | 'ENGRAVE';
  closed: boolean;
  areaPx: number;
  d: string;
  nodeCount: number;
  pointsMm: [number, number][];
}

export interface DesktopTraceMetrics {
  widthPx: number;
  heightPx: number;
  computedThreshold: number;
  nodesBefore: number;
  nodesAfter: number;
  nodeReductionPercent: number;
  pathsCount: number;
  cutPathsCount: number;
  engravePathsCount: number;
  discardedSpeckles: number;
  sharpCornersPreserved: number;
  processingTimeMs: number;
}

export interface DesktopTraceResult {
  svgDocument: string;
  compoundCutD: string;
  compoundEngraveD: string;
  compoundAllD: string;
  paths: DesktopTracePathItem[];
  widthMm: number;
  heightMm: number;
  metrics: DesktopTraceMetrics;
  optionsUsed: DesktopTraceOptions;
}

export const DEFAULT_DESKTOP_TRACE_OPTIONS: DesktopTraceOptions = {
  targetWidthMm: 120,
  targetHeightMm: 120,
  thresholdMode: 'otsu',
  threshold: 128,
  cutoff: 245,
  ignoreWhite: true,
  invert: false,
  denoiseMedian: false,
  cornerAlphaMax: 0.85,
  pathFittingPct: 80,
  optTolerance: 0.3,
  turdSizePx2: 8,
  centerlineMode: false,
  autoCutEngraveSplit: false,
  offsetContourMm: 0,
};

export const DESKTOP_TRACE_PRESETS: DesktopTracePreset[] = [
  {
    id: 'logo_precision',
    label: 'شعار / قص دقيق',
    subtitle: 'Otsu · حفظ الزوايا 0.85 · تجاهل الأبيض',
    options: {
      thresholdMode: 'otsu',
      cutoff: 245,
      ignoreWhite: true,
      denoiseMedian: false,
      cornerAlphaMax: 0.85,
      pathFittingPct: 82,
      optTolerance: 0.25,
      turdSizePx2: 8,
      centerlineMode: false,
      autoCutEngraveSplit: false,
      offsetContourMm: 0,
    },
  },
  {
    id: 'sketch_centerline',
    label: 'سكتش / خط مفرد',
    subtitle: 'Zhang-Suen · مسار قص وسط واحد',
    options: {
      thresholdMode: 'adaptive_bradley',
      cutoff: 240,
      ignoreWhite: true,
      denoiseMedian: true,
      cornerAlphaMax: 0.9,
      pathFittingPct: 72,
      optTolerance: 0.45,
      turdSizePx2: 10,
      centerlineMode: true,
      autoCutEngraveSplit: false,
      offsetContourMm: 0,
    },
  },
  {
    id: 'mobile_cut_engrave',
    label: 'صورة موبايل / قص + حفر',
    subtitle: 'Adaptive Bradley · قص خارجي + حفر داخلي',
    options: {
      thresholdMode: 'adaptive_bradley',
      cutoff: 232,
      ignoreWhite: true,
      denoiseMedian: true,
      cornerAlphaMax: 0.9,
      pathFittingPct: 75,
      optTolerance: 0.4,
      turdSizePx2: 14,
      centerlineMode: false,
      autoCutEngraveSplit: true,
      offsetContourMm: 1.5,
    },
  },
];

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}

// ============================================================================
// 1. PREPROCESSING: BT.601 GRAYSCALE + CUTOFF + 3x3 MEDIAN DENOISE
// ============================================================================

export function rgbaToGrayscaleWithCutoff(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  cutoff: number,
  denoiseMedian: boolean
): Uint8Array {
  const n = width * height;
  const raw = new Uint8Array(n);
  const safeCut = clamp(cutoff, 0, 255);

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const r = rgba[o] ?? 255;
    const g = rgba[o + 1] ?? 255;
    const b = rgba[o + 2] ?? 255;
    const a = (rgba[o + 3] ?? 255) / 255;
    // Alpha-composite onto pure white so transparent backgrounds never turn black
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) * a + 255 * (1 - a);
    raw[i] = lum >= safeCut ? 255 : Math.max(0, Math.min(255, Math.round(lum)));
  }

  if (!denoiseMedian || width < 3 || height < 3) return raw;

  const out = new Uint8Array(n);
  out.set(raw);
  const win = new Uint8Array(9);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const rOff = (y + dy) * width + x;
        win[k++] = raw[rOff - 1];
        win[k++] = raw[rOff];
        win[k++] = raw[rOff + 1];
      }
      win.sort();
      const m = win[4];
      out[row + x] = m >= safeCut ? 255 : m;
    }
  }
  return out;
}

// ============================================================================
// 2. BINARIZATION: OTSU & ADAPTIVE BRADLEY (INTEGRAL IMAGE O(1))
// ============================================================================

export function computeOtsuThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length || 1;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestT = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      bestT = t;
    }
  }
  return bestT;
}

export function binarizeGrayscale(
  gray: Uint8Array,
  width: number,
  height: number,
  options: Pick<DesktopTraceOptions, 'thresholdMode' | 'threshold' | 'cutoff' | 'invert'>
): { mask: Uint8Array; computedThreshold: number } {
  const n = width * height;
  const mask = new Uint8Array(n);
  const invert = Boolean(options.invert);
  let computedThreshold = Math.round(clamp(options.threshold, 0, 255));

  if (options.thresholdMode === 'otsu') {
    computedThreshold = computeOtsuThreshold(gray);
    for (let i = 0; i < n; i++) {
      const dark = gray[i] <= computedThreshold;
      mask[i] = invert ? (dark ? 0 : 1) : dark ? 1 : 0;
    }
  } else if (options.thresholdMode === 'adaptive_bradley') {
    // Bradley-Roth adaptive threshold using summed-area table (Integral Image)
    const integral = new Float64Array((width + 1) * (height + 1));
    const iw = width + 1;
    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      const gOff = y * width;
      const iRow = (y + 1) * iw;
      const iPrev = y * iw;
      for (let x = 0; x < width; x++) {
        rowSum += gray[gOff + x];
        integral[iRow + x + 1] = integral[iPrev + x + 1] + rowSum;
      }
    }
    const radius = Math.max(6, Math.round(Math.min(width, height) / 16));
    // Sensitivity tuned mildly by cutoff/threshold (default ~15% below local mean)
    const bias = clamp(0.08 + ((255 - clamp(options.threshold, 0, 255)) / 255) * 0.14, 0.06, 0.28);
    computedThreshold = computeOtsuThreshold(gray);
    const safeCut = clamp(options.cutoff, 0, 255);

    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height - 1, y + radius);
      const gRow = y * width;
      for (let x = 0; x < width; x++) {
        const gVal = gray[gRow + x];
        let dark = false;
        if (gVal < safeCut) {
          const x0 = Math.max(0, x - radius);
          const x1 = Math.min(width - 1, x + radius);
          const count = (x1 - x0 + 1) * (y1 - y0 + 1);
          const sum =
            integral[(y1 + 1) * iw + (x1 + 1)] -
            integral[y0 * iw + (x1 + 1)] -
            integral[(y1 + 1) * iw + x0] +
            integral[y0 * iw + x0];
          dark = gVal * count <= sum * (1 - bias);
        }
        mask[gRow + x] = invert ? (dark ? 0 : 1) : dark ? 1 : 0;
      }
    }
  } else {
    for (let i = 0; i < n; i++) {
      const dark = gray[i] <= computedThreshold;
      mask[i] = invert ? (dark ? 0 : 1) : dark ? 1 : 0;
    }
  }

  return { mask, computedThreshold };
}

// ============================================================================
// 3. CONNECTED-COMPONENT DESPECKLE (TURDSIZE) + BOUNDARY CRACK EXTRACTION
// ============================================================================

function removeSpecklesFromMask(
  mask: Uint8Array,
  width: number,
  height: number,
  minAreaPx2: number
): { cleaned: Uint8Array; discardedCount: number } {
  const cleaned = new Uint8Array(mask);
  const thr = Math.max(1, Math.round(minAreaPx2));
  if (thr <= 1) return { cleaned, discardedCount: 0 };

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let discardedCount = 0;

  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] !== 1 || visited[i]) continue;
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = i;
    visited[i] = 1;

    while (qHead < qTail) {
      const cur = queue[qHead++];
      const cx = cur % width;
      const cy = (cur - cx) / width;
      if (cx > 0 && cleaned[cur - 1] === 1 && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        queue[qTail++] = cur - 1;
      }
      if (cx + 1 < width && cleaned[cur + 1] === 1 && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        queue[qTail++] = cur + 1;
      }
      if (cy > 0 && cleaned[cur - width] === 1 && !visited[cur - width]) {
        visited[cur - width] = 1;
        queue[qTail++] = cur - width;
      }
      if (cy + 1 < height && cleaned[cur + width] === 1 && !visited[cur + width]) {
        visited[cur + width] = 1;
        queue[qTail++] = cur + width;
      }
    }

    if (qTail < thr) {
      for (let k = 0; k < qTail; k++) cleaned[queue[k]] = 0;
      discardedCount++;
    }
  }
  return { cleaned, discardedCount };
}

interface RawLoop {
  points: [number, number][];
  signedAreaPx: number;
}

function polygonSignedArea(pts: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    a += p1[0] * p2[1] - p2[0] * p1[1];
  }
  return a * 0.5;
}

function extractClosedBoundaryLoops(
  mask: Uint8Array,
  width: number,
  height: number,
  turdSizePx2: number,
  ignoreWhite: boolean
): { loops: RawLoop[]; discardedSpeckles: number } {
  const { cleaned, discardedCount } = removeSpecklesFromMask(mask, width, height, turdSizePx2);
  let discardedSpeckles = discardedCount;

  const isOn = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && cleaned[y * width + x] === 1;

  // Directed crack edges around foreground pixels (foreground kept on the RIGHT side in Y-down screen space)
  // Encoding vertex key = y * (width + 1) + x
  const stride = width + 1;
  const edgeMap = new Map<number, number[]>();
  const addEdge = (x0: number, y0: number, x1: number, y1: number) => {
    const from = y0 * stride + x0;
    const to = y1 * stride + x1;
    let list = edgeMap.get(from);
    if (!list) {
      list = [];
      edgeMap.set(from, list);
    }
    list.push(to);
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isOn(x, y)) continue;
      if (!isOn(x, y - 1)) addEdge(x, y, x + 1, y); // top edge -> right
      if (!isOn(x + 1, y)) addEdge(x + 1, y, x + 1, y + 1); // right edge -> down
      if (!isOn(x, y + 1)) addEdge(x + 1, y + 1, x, y + 1); // bottom edge -> left
      if (!isOn(x - 1, y)) addEdge(x, y + 1, x, y); // left edge -> up
    }
  }

  const loops: RawLoop[] = [];
  const fullArea = width * height;

  for (const [startKey, outList] of edgeMap.entries()) {
    while (outList.length > 0) {
      const pts: [number, number][] = [];
      let curKey = startKey;
      let prevDx = 1;
      let prevDy = 0;
      let safety = 0;
      const maxSteps = fullArea * 4 + 16;

      while (safety++ < maxSteps) {
        const cx = curKey % stride;
        const cy = (curKey - cx) / stride;
        pts.push([cx, cy]);

        const outs = edgeMap.get(curKey);
        if (!outs || outs.length === 0) break;

        // Pick best outgoing turn (prefer keeping foreground tight — prevents figure-8 merging)
        let pickIdx = 0;
        if (outs.length > 1) {
          let bestScore = -999;
          for (let j = 0; j < outs.length; j++) {
            const nk = outs[j];
            const nx = nk % stride;
            const ny = (nk - nx) / stride;
            const dx = nx - cx;
            const dy = ny - cy;
            // Right turn preference (CW inside foreground)
            const cross = prevDx * dy - prevDy * dx;
            const dot = prevDx * dx + prevDy * dy;
            const score = cross > 0 ? 3 : dot > 0 ? 2 : 1;
            if (score > bestScore) {
              bestScore = score;
              pickIdx = j;
            }
          }
        }
        const nextKey = outs.splice(pickIdx, 1)[0];
        const nx = nextKey % stride;
        const ny = (nextKey - nx) / stride;
        prevDx = nx - cx;
        prevDy = ny - cy;
        curKey = nextKey;
        if (curKey === startKey) break;
      }

      if (pts.length < 4) continue;
      // Remove strictly collinear pixel-edge points
      const compressed: [number, number][] = [];
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[(i - 1 + pts.length) % pts.length];
        const curr = pts[i];
        const next = pts[(i + 1) % pts.length];
        const cross =
          (curr[0] - prev[0]) * (next[1] - curr[1]) -
          (curr[1] - prev[1]) * (next[0] - curr[0]);
        if (Math.abs(cross) > 1e-6) compressed.push(curr);
      }
      if (compressed.length < 3) continue;

      const area = polygonSignedArea(compressed);
      const absArea = Math.abs(area);
      if (absArea < Math.max(1, turdSizePx2)) {
        discardedSpeckles++;
        continue;
      }
      // Ignore full-image white background border frame if enabled
      if (ignoreWhite && absArea >= fullArea * 0.96) {
        continue;
      }
      loops.push({ points: compressed, signedAreaPx: area });
    }
  }

  return { loops, discardedSpeckles };
}

// ============================================================================
// 4. ZHANG-SUEN SKELETONIZATION (CENTERLINE / SKETCH MODE)
// ============================================================================

function zhangSuenThinning(src: Uint8Array, width: number, height: number): Uint8Array {
  const img = new Uint8Array(src);
  const toClear: number[] = [];

  const get = (x: number, y: number): number =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : img[y * width + x];

  for (let iter = 0; iter < 120; iter++) {
    let changed = false;

    for (let step = 0; step < 2; step++) {
      toClear.length = 0;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          if (img[y * width + x] === 0) continue;
          const p2 = get(x, y - 1);
          const p3 = get(x + 1, y - 1);
          const p4 = get(x + 1, y);
          const p5 = get(x + 1, y + 1);
          const p6 = get(x, y + 1);
          const p7 = get(x - 1, y + 1);
          const p8 = get(x - 1, y);
          const p9 = get(x - 1, y - 1);

          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;

          let A = 0;
          if (p2 === 0 && p3 === 1) A++;
          if (p3 === 0 && p4 === 1) A++;
          if (p4 === 0 && p5 === 1) A++;
          if (p5 === 0 && p6 === 1) A++;
          if (p6 === 0 && p7 === 1) A++;
          if (p7 === 0 && p8 === 1) A++;
          if (p8 === 0 && p9 === 1) A++;
          if (p9 === 0 && p2 === 1) A++;
          if (A !== 1) continue;

          if (step === 0) {
            if (p2 * p4 * p6 !== 0) continue;
            if (p4 * p6 * p8 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0) continue;
            if (p2 * p6 * p8 !== 0) continue;
          }
          toClear.push(y * width + x);
        }
      }
      if (toClear.length > 0) {
        changed = true;
        for (let k = 0; k < toClear.length; k++) img[toClear[k]] = 0;
      }
    }
    if (!changed) break;
  }

  return img;
}

function extractCenterlineChains(
  mask: Uint8Array,
  width: number,
  height: number,
  turdSizePx2: number
): { chains: [number, number][][]; discardedSpeckles: number } {
  const { cleaned, discardedCount } = removeSpecklesFromMask(mask, width, height, turdSizePx2);
  const skel = zhangSuenThinning(cleaned, width, height);
  const minLen = Math.max(3, Math.round(Math.sqrt(Math.max(1, turdSizePx2))));

  const dirs: [number, number][] = [
    [1, 0], [0, 1], [-1, 0], [0, -1],
    [1, 1], [-1, 1], [-1, -1], [1, -1],
  ];

  const keyOf = (x: number, y: number) => y * width + x;
  const edgeId = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const visitedEdges = new Set<string>();

  const neighborsOf = (x: number, y: number): [number, number][] => {
    const out: [number, number][] = [];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height && skel[ny * width + nx] === 1) {
        out.push([nx, ny]);
      }
    }
    return out;
  };

  const traceFrom = (sx: number, sy: number, nx: number, ny: number): [number, number][] => {
    const chain: [number, number][] = [[sx + 0.5, sy + 0.5]];
    let px = sx;
    let py = sy;
    let cx = nx;
    let cy = ny;
    visitedEdges.add(edgeId(keyOf(px, py), keyOf(cx, cy)));

    for (let step = 0; step < width * height; step++) {
      chain.push([cx + 0.5, cy + 0.5]);
      const nbs = neighborsOf(cx, cy);
      if (nbs.length !== 2) break; // stop at endpoint or junction
      const next = nbs.find(([ax, ay]) => !(ax === px && ay === py));
      if (!next) break;
      const eid = edgeId(keyOf(cx, cy), keyOf(next[0], next[1]));
      if (visitedEdges.has(eid)) break;
      visitedEdges.add(eid);
      px = cx;
      py = cy;
      cx = next[0];
      cy = next[1];
    }
    return chain;
  };

  const chains: [number, number][][] = [];
  let discarded = discardedCount;

  // Pass 1: endpoints & junctions
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (skel[y * width + x] !== 1) continue;
      const nbs = neighborsOf(x, y);
      if (nbs.length === 2) continue;
      for (const [nx, ny] of nbs) {
        if (visitedEdges.has(edgeId(keyOf(x, y), keyOf(nx, ny)))) continue;
        const c = traceFrom(x, y, nx, ny);
        if (c.length < minLen) discarded++;
        else chains.push(c);
      }
    }
  }

  // Pass 2: closed skeleton loops (all nodes degree 2)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (skel[y * width + x] !== 1) continue;
      const nbs = neighborsOf(x, y);
      if (nbs.length !== 2) continue;
      const [nx, ny] = nbs[0];
      if (visitedEdges.has(edgeId(keyOf(x, y), keyOf(nx, ny)))) continue;
      const c = traceFrom(x, y, nx, ny);
      if (c.length < minLen) discarded++;
      else chains.push(c);
    }
  }

  return { chains, discardedSpeckles: discarded };
}

// ============================================================================
// 5. RDP PATH FITTING + ALPHAMAX CORNER PRESERVATION + CUBIC BÉZIER FIT
// ============================================================================

function perpDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function rdpOpen(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length <= 2 || eps <= 0) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [lo, hi] = stack.pop()!;
    let maxD = -1;
    let idx = -1;
    for (let i = lo + 1; i < hi; i++) {
      const d = perpDist(pts[i], pts[lo], pts[hi]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > eps && idx > lo) {
      keep[idx] = 1;
      stack.push([lo, idx], [idx, hi]);
    }
  }
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

function rdpClosed(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length <= 4 || eps <= 0) return pts.slice();
  let farIdx = 1;
  let farDist = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
    if (d > farDist) {
      farDist = d;
      farIdx = i;
    }
  }
  const a = rdpOpen(pts.slice(0, farIdx + 1), eps);
  const b = rdpOpen([...pts.slice(farIdx), pts[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/**
 * Rotation-invariant cornerness metric aligned with Potrace's alphamax range [0, 1.33]:
 * - Straight line (180°) -> 0.00 (always smooth)
 * - Right angle (90°)    -> 1.00 (sharp when alphamax < 1.0; default 0.85 preserves 90°)
 * - Acute angle (60°)    -> 1.71 (always sharp)
 */
export function computeVertexCornerAlpha(
  prev: [number, number],
  curr: [number, number],
  next: [number, number]
): number {
  const v1x = prev[0] - curr[0];
  const v1y = prev[1] - curr[1];
  const v2x = next[0] - curr[0];
  const v2y = next[1] - curr[1];
  const l1 = Math.hypot(v1x, v1y);
  const l2 = Math.hypot(v2x, v2y);
  if (l1 < 1e-6 || l2 < 1e-6) return 0;
  const cosPhi = clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1, 1);
  const phi = Math.acos(cosPhi); // interior angle [0, pi]
  return (1 - Math.sin(phi * 0.5)) / (1 - Math.SQRT1_2);
}

function buildOptimizedSvgPath(
  pts: [number, number][],
  closed: boolean,
  alphaMax: number,
  optTolerance: number
): { d: string; nodeCount: number; sharpCorners: number } {
  const n = pts.length;
  if (n < 2) return { d: '', nodeCount: 0, sharpCorners: 0 };

  const safeAlpha = clamp(alphaMax, 0, 1.334);
  const safeOpt = clamp(optTolerance, 0, 2);

  // If zero curve optimization or pure corner mode, emit exact sharp M/L vertices
  if (safeOpt <= 0.01 || safeAlpha <= 0.02 || n < (closed ? 4 : 3)) {
    let d = `M ${fmt(pts[0][0])} ${fmt(pts[0][1])}`;
    for (let i = 1; i < n; i++) d += ` L ${fmt(pts[i][0])} ${fmt(pts[i][1])}`;
    if (closed) d += ' Z';
    let sharp = 0;
    const start = closed ? 0 : 1;
    const end = closed ? n : n - 1;
    for (let i = start; i < end; i++) {
      if (computeVertexCornerAlpha(pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n]) >= safeAlpha) {
        sharp++;
      }
    }
    return { d, nodeCount: n, sharpCorners: sharp };
  }

  // Classify each vertex as SHARP corner vs SMOOTH curve point using alphamax
  const isCorner = new Uint8Array(n);
  let sharpCorners = 0;
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      isCorner[i] = 1;
      continue;
    }
    const alpha = computeVertexCornerAlpha(pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n]);
    if (alpha >= safeAlpha) {
      isCorner[i] = 1;
      sharpCorners++;
    }
  }

  // Smooth tension scales with optTolerance (capped gently so curves never overshoot)
  const tension = clamp(0.16 + safeOpt * 0.14, 0.15, 0.42);
  let d = `M ${fmt(pts[0][0])} ${fmt(pts[0][1])}`;
  let nodeCount = 1;

  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const c1Sharp = isCorner[i] === 1;
    const c2Sharp = isCorner[(i + 1) % n] === 1;

    if (c1Sharp && c2Sharp) {
      // Exact sharp straight segment (preserves 90° miter corners cleanly)
      d += ` L ${fmt(p2[0])} ${fmt(p2[1])}`;
    } else {
      const p0 = pts[(i - 1 + n) % n];
      const p3 = pts[(i + 2) % n];
      const cp1x = c1Sharp ? p1[0] + (p2[0] - p1[0]) * 0.25 : p1[0] + (p2[0] - p0[0]) * tension;
      const cp1y = c1Sharp ? p1[1] + (p2[1] - p1[1]) * 0.25 : p1[1] + (p2[1] - p0[1]) * tension;
      const cp2x = c2Sharp ? p2[0] - (p2[0] - p1[0]) * 0.25 : p2[0] - (p3[0] - p1[0]) * tension;
      const cp2y = c2Sharp ? p2[1] - (p2[1] - p1[1]) * 0.25 : p2[1] - (p3[1] - p1[1]) * tension;
      d += ` C ${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2[0])} ${fmt(p2[1])}`;
    }
    nodeCount++;
  }

  if (closed) d += ' Z';
  return { d, nodeCount, sharpCorners };
}

// ============================================================================
// 6. POLYGON OFFSET (OUTWARD CUT CONTOUR) & LAYER CLASSIFICATION
// ============================================================================

function offsetClosedPolygonOutward(pts: [number, number][], offsetMm: number): [number, number][] {
  if (pts.length < 3 || Math.abs(offsetMm) < 0.01) return pts.slice();
  const area = polygonSignedArea(pts);
  const ccw = area > 0 ? 1 : -1;
  const n = pts.length;
  const out: [number, number][] = [];

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const dx1 = curr[0] - prev[0];
    const dy1 = curr[1] - prev[1];
    const l1 = Math.hypot(dx1, dy1) || 1;
    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const l2 = Math.hypot(dx2, dy2) || 1;

    // Outward unit normals
    const n1x = (ccw * dy1) / l1;
    const n1y = (-ccw * dx1) / l1;
    const n2x = (ccw * dy2) / l2;
    const n2y = (-ccw * dx2) / l2;

    let bx = n1x + n2x;
    let by = n1y + n2y;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-4) {
      out.push([curr[0] + n1x * offsetMm, curr[1] + n1y * offsetMm]);
    } else {
      bx /= bl;
      by /= bl;
      const dot = Math.max(0.35, bx * n1x + by * n1y); // miter limit
      const dist = offsetMm / dot;
      out.push([curr[0] + bx * dist, curr[1] + by * dist]);
    }
  }
  return out;
}

function pointInPolygon(pt: [number, number], poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect =
      yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// ============================================================================
// 7. MAIN ENTRY POINT (RUNNABLE IN WORKER, BROWSER, OR NODE QA)
// ============================================================================

export function runDesktopTraceFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  rawOptions: Partial<DesktopTraceOptions> = {}
): DesktopTraceResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const options: DesktopTraceOptions = {
    ...DEFAULT_DESKTOP_TRACE_OPTIONS,
    ...rawOptions,
    targetWidthMm: Math.max(10, Number(rawOptions.targetWidthMm) || DEFAULT_DESKTOP_TRACE_OPTIONS.targetWidthMm),
    targetHeightMm: Math.max(10, Number(rawOptions.targetHeightMm) || DEFAULT_DESKTOP_TRACE_OPTIONS.targetHeightMm),
    threshold: clamp(rawOptions.threshold ?? DEFAULT_DESKTOP_TRACE_OPTIONS.threshold, 0, 255),
    cutoff: clamp(rawOptions.cutoff ?? DEFAULT_DESKTOP_TRACE_OPTIONS.cutoff, 0, 255),
    cornerAlphaMax: clamp(rawOptions.cornerAlphaMax ?? DEFAULT_DESKTOP_TRACE_OPTIONS.cornerAlphaMax, 0, 1.334),
    pathFittingPct: clamp(rawOptions.pathFittingPct ?? DEFAULT_DESKTOP_TRACE_OPTIONS.pathFittingPct, 0, 100),
    optTolerance: clamp(rawOptions.optTolerance ?? DEFAULT_DESKTOP_TRACE_OPTIONS.optTolerance, 0, 2),
    turdSizePx2: clamp(rawOptions.turdSizePx2 ?? DEFAULT_DESKTOP_TRACE_OPTIONS.turdSizePx2, 1, 100),
    offsetContourMm: clamp(rawOptions.offsetContourMm ?? DEFAULT_DESKTOP_TRACE_OPTIONS.offsetContourMm, 0, 25),
  };

  const gray = rgbaToGrayscaleWithCutoff(rgba, width, height, options.cutoff, options.denoiseMedian);
  const { mask, computedThreshold } = binarizeGrayscale(gray, width, height, options);

  const sx = options.targetWidthMm / Math.max(1, width);
  const sy = options.targetHeightMm / Math.max(1, height);
  // Path fitting 100% -> 0.08px tight fit; 0% -> 1.85px loose fit; optTolerance contributes minor extra smoothing
  const rdpEpsPx = Math.max(0, 0.08 + ((100 - options.pathFittingPct) / 100) * 1.75 + options.optTolerance * 0.35);

  const paths: DesktopTracePathItem[] = [];
  let nodesBefore = 0;
  let nodesAfter = 0;
  let sharpCornersPreserved = 0;
  let discardedSpeckles = 0;

  if (options.centerlineMode) {
    const res = extractCenterlineChains(mask, width, height, options.turdSizePx2);
    discardedSpeckles = res.discardedSpeckles;
    for (const chain of res.chains) {
      nodesBefore += chain.length;
      const simplifiedPx = rdpOpen(chain, rdpEpsPx);
      const ptsMm: [number, number][] = simplifiedPx.map(([x, y]) => [x * sx, y * sy]);
      const built = buildOptimizedSvgPath(ptsMm, false, options.cornerAlphaMax, options.optTolerance);
      if (!built.d) continue;
      nodesAfter += built.nodeCount;
      sharpCornersPreserved += built.sharpCorners;
      paths.push({
        layer: 'CUT',
        closed: false,
        areaPx: chain.length,
        d: built.d,
        nodeCount: built.nodeCount,
        pointsMm: ptsMm,
      });
    }
  } else {
    const res = extractClosedBoundaryLoops(mask, width, height, options.turdSizePx2, options.ignoreWhite);
    discardedSpeckles = res.discardedSpeckles;

    // Simplify loops into mm coordinates first
    const simplified = res.loops
      .map((loop) => {
        nodesBefore += loop.points.length;
        const sPx = rdpClosed(loop.points, rdpEpsPx);
        const ptsMm: [number, number][] = sPx.map(([x, y]) => [x * sx, y * sy]);
        return {
          absAreaPx: Math.abs(loop.signedAreaPx),
          signedAreaPx: loop.signedAreaPx,
          ptsMm,
        };
      })
      .filter((l) => l.ptsMm.length >= 3)
      .sort((a, b) => b.absAreaPx - a.absAreaPx);

    // Optional Auto Cut + Engrave split: largest outermost contour(s) => CUT, all inner => ENGRAVE
    const outermostIdx = new Set<number>();
    if (options.autoCutEngraveSplit && simplified.length > 0) {
      // Top-level contours not contained in any larger contour
      for (let i = 0; i < simplified.length; i++) {
        const probe = simplified[i].ptsMm[0];
        let contained = false;
        for (let j = 0; j < i; j++) {
          if (pointInPolygon(probe, simplified[j].ptsMm)) {
            contained = true;
            break;
          }
        }
        if (!contained) outermostIdx.add(i);
      }
      // If multiple top-level islands exist, pick the largest as CUT (or all top-level outer silhouettes)
      if (outermostIdx.size === 0) outermostIdx.add(0);
    }

    for (let i = 0; i < simplified.length; i++) {
      const item = simplified[i];
      const isOuterCut = options.autoCutEngraveSplit ? outermostIdx.has(i) : true;
      const layer: 'CUT' | 'ENGRAVE' = isOuterCut ? 'CUT' : 'ENGRAVE';

      if (options.autoCutEngraveSplit && isOuterCut && options.offsetContourMm > 0.05) {
        // Emit original silhouette as ENGRAVE when user adds an outward CUT offset margin
        const origBuilt = buildOptimizedSvgPath(item.ptsMm, true, options.cornerAlphaMax, options.optTolerance);
        if (origBuilt.d) {
          nodesAfter += origBuilt.nodeCount;
          sharpCornersPreserved += origBuilt.sharpCorners;
          paths.push({
            layer: 'ENGRAVE',
            closed: true,
            areaPx: item.absAreaPx,
            d: origBuilt.d,
            nodeCount: origBuilt.nodeCount,
            pointsMm: item.ptsMm,
          });
        }
        const offsetPts = offsetClosedPolygonOutward(item.ptsMm, options.offsetContourMm);
        const offBuilt = buildOptimizedSvgPath(offsetPts, true, options.cornerAlphaMax, options.optTolerance);
        if (offBuilt.d) {
          nodesAfter += offBuilt.nodeCount;
          paths.push({
            layer: 'CUT',
            closed: true,
            areaPx: item.absAreaPx,
            d: offBuilt.d,
            nodeCount: offBuilt.nodeCount,
            pointsMm: offsetPts,
          });
        }
      } else {
        const built = buildOptimizedSvgPath(item.ptsMm, true, options.cornerAlphaMax, options.optTolerance);
        if (!built.d) continue;
        nodesAfter += built.nodeCount;
        sharpCornersPreserved += built.sharpCorners;
        paths.push({
          layer,
          closed: true,
          areaPx: item.absAreaPx,
          d: built.d,
          nodeCount: built.nodeCount,
          pointsMm: item.ptsMm,
        });
      }
    }
  }

  const cutPaths = paths.filter((p) => p.layer === 'CUT');
  const engravePaths = paths.filter((p) => p.layer === 'ENGRAVE');
  const compoundCutD = cutPaths.map((p) => p.d).join(' ');
  const compoundEngraveD = engravePaths.map((p) => p.d).join(' ');
  const compoundAllD = [compoundCutD, compoundEngraveD].filter(Boolean).join(' ');

  const svgLayers: string[] = [];
  if (compoundEngraveD) {
    svgLayers.push(
      `  <path d="${compoundEngraveD}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" fill-rule="evenodd" data-layer="ENGRAVE" />`
    );
  }
  if (compoundCutD) {
    svgLayers.push(
      `  <path d="${compoundCutD}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" fill-rule="evenodd" data-layer="CUT" />`
    );
  }

  const svgDocument = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt(options.targetWidthMm)} ${fmt(options.targetHeightMm)}" width="${fmt(options.targetWidthMm)}mm" height="${fmt(options.targetHeightMm)}mm">`,
    ...svgLayers,
    `</svg>`,
  ].join('\n');

  const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  const reduction =
    nodesBefore > 0 ? Math.max(0, Math.round(((nodesBefore - nodesAfter) / nodesBefore) * 100)) : 0;

  return {
    svgDocument,
    compoundCutD,
    compoundEngraveD,
    compoundAllD,
    paths,
    widthMm: options.targetWidthMm,
    heightMm: options.targetHeightMm,
    metrics: {
      widthPx: width,
      heightPx: height,
      computedThreshold,
      nodesBefore,
      nodesAfter,
      nodeReductionPercent: reduction,
      pathsCount: paths.length,
      cutPathsCount: cutPaths.length,
      engravePathsCount: engravePaths.length,
      discardedSpeckles,
      sharpCornersPreserved,
      processingTimeMs: Math.round(elapsed),
    },
    optionsUsed: options,
  };
}
