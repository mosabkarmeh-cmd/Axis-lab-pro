/**
 * ============================================================================
 * AxisLab_ImageProcessingEngine.ts
 * Industrial Computer Vision & CAM Raster-to-Vector / Halftone Engine
 * ============================================================================
 * Designed for CNC Laser Controllers (Ruida DSP, Trocen, GRBL, LightBurn-grade)
 *
 * ARCHITECTURAL HIGHLIGHTS:
 * 1. Asynchronous Inline Blob Web Worker:
 *    - Offloads 100% of pixel convolution, histogram analysis, contour tracing,
 *      RDP simplification, and halftoning from the UI Main Thread.
 *    - Emits real-time progress events (0% -> 100%) and resolves a typed Promise.
 *
 * 2. Advanced Auto-Trace Pipeline (Raster -> Closed Bézier Vector Paths):
 *    - Pre-processing: ITU-R BT.601 Luminance + Separable 1D Gaussian Blur
 *      to eliminate high-frequency speckle noise before binarization.
 *    - Dynamic Binarization: Otsu's Method (Maximizing Inter-Class Variance
 *      \sigma_B^2(t) = \omega_0(t)\omega_1(t)[\mu_0(t) - \mu_1(t)]^2) with
 *      manual override support.
 *    - Sub-Pixel Contour Extraction: Iso-contour Marching Squares with linear
 *      boundary interpolation, producing mathematically closed loops ('Z').
 *    - Industrial Path Simplification: Ramer-Douglas-Peucker (RDP) decimation
 *      in physical millimeter space to prevent Ruida buffer overflow and
 *      stepper motor stuttering, followed by tensioned Cubic Bézier fitting.
 *
 * 3. Industrial Halftone & Error Diffusion Engine (Anti-Burn & Moiré-Free):
 *    - AM Halftoning: Rotated grid sampling using physical Lines Per Inch (LPI)
 *      and Screen Angle (default 22.5° or 45° to suppress Moiré interference).
 *    - Error Diffusion Dithering:
 *        * Atkinson Dithering (propagates 6/8 = 75% quantization error to 6
 *          neighbors, preserving crisp edge contrast and preventing wood charring).
 *        * Floyd-Steinberg Dithering (propagates 16/16 error across 4 neighbors
 *          for smooth photographic gradients).
 *    - Dot Gain / Laser Kerf Compensation: Physically reduces radius of each
 *      engraving dot by half the laser beam spot size (beamSpotMm / 2) and culls
 *      sub-threshold micro-dots that would otherwise merge and burn material.
 *    - Ruida-Optimized Compound SVG Path Output: Encodes all halftone/dither
 *      dots into a single unified compound <path d="M...A...Z" /> to prevent
 *      DOM/SVG element explosion.
 * ============================================================================
 */

export type ImageProcessingMode = 'AUTO_TRACE' | 'AM_HALFTONE' | 'ATKINSON_DITHER' | 'FLOYD_STEINBERG_DITHER';

export interface ImageProcessingOptions {
  /** Processing pipeline mode */
  mode: ImageProcessingMode;
  /** Physical target width in millimeters on the laser bed */
  targetWidthMm: number;
  /** Physical target height in millimeters on the laser bed */
  targetHeightMm: number;

  // --- Pre-processing & Auto-Trace Parameters ---
  /** Use Otsu's automatic bimodal threshold calculation */
  useOtsuAutoThreshold: boolean;
  /** Manual luminance threshold (0 - 255) used when useOtsuAutoThreshold is false */
  manualThreshold: number;
  /** Invert foreground/background polarity */
  invert: boolean;
  /** Gaussian blur sigma (0 = disabled, 0.8 - 2.5 = speckle noise removal) */
  gaussianSigma: number;
  /** Ramer-Douglas-Peucker physical tolerance in millimeters (e.g. 0.08mm - 0.50mm) */
  rdpToleranceMm: number;
  /** Fit smooth Cubic Bézier curves to simplified polygon vertices */
  enableBezierSmoothing: boolean;
  /** Minimum closed contour perimeter in pixels to discard dust/speckles (Turdsize) */
  minContourPerimeterPx: number;

  // --- Halftone & Error Diffusion Parameters ---
  /** Lines Per Inch (LPI) frequency for AM Halftone / Dither grid resolution (e.g., 35 - 120 LPI) */
  lpi: number;
  /** Halftone screen angle in degrees (22.5° or 45° prevents Moiré against X/Y gantry axes) */
  screenAngleDeg: number;
  /** Laser beam spot diameter / kerf in mm (e.g. 0.08mm - 0.20mm) for Dot Gain compensation */
  dotGainBeamSpotMm: number;
  /** Minimum physical dot diameter in mm capable of firing the laser tube reliably */
  minDotDiameterMm: number;
  /** Maximum dot cell coverage ratio (0.50 - 0.95) to prevent adjacent dots from merging into a burn trench */
  maxDotCoverageRatio: number;
}

export interface ImageProcessingProgress {
  percent: number;
  stage: string;
}

export interface ImageProcessingMetrics {
  computedOtsuThreshold: number;
  rawNodeCount: number;
  simplifiedNodeCount: number;
  nodeReductionPercent: number;
  contourOrDotCount: number;
  processingTimeMs: number;
  estimatedLaserTimeSec: number;
  effectivePitchMm: number;
}

export interface ImageProcessingResult {
  mode: ImageProcessingMode;
  widthMm: number;
  heightMm: number;
  /** Unified compound SVG path string ('M ... C ... Z' or 'M ... A ... Z') */
  compoundPathData: string;
  /** Individual closed path strings if separate sub-paths are needed */
  subPaths: string[];
  /** Complete standalone SVG document string ready for CAD/Laser import */
  svgDocument: string;
  /** Engineering & diagnostic metrics */
  metrics: ImageProcessingMetrics;
}

export const DEFAULT_IMAGE_PROCESSING_OPTIONS: ImageProcessingOptions = {
  mode: 'AUTO_TRACE',
  targetWidthMm: 120,
  targetHeightMm: 120,
  useOtsuAutoThreshold: true,
  manualThreshold: 128,
  invert: false,
  gaussianSigma: 1.1,
  rdpToleranceMm: 0.12,
  enableBezierSmoothing: true,
  minContourPerimeterPx: 12,
  lpi: 65,
  screenAngleDeg: 22.5,
  dotGainBeamSpotMm: 0.10,
  minDotDiameterMm: 0.08,
  maxDotCoverageRatio: 0.88,
};

/**
 * Self-contained Web Worker source code string.
 * Runs in an isolated thread via Blob URL so zero UI frames are dropped.
 */
const WORKER_SOURCE_CODE = `
"use strict";

/**
 * 1. ITU-R BT.601 Luminance Extraction
 * Converts RGBA buffer into a single-channel Float32 grayscale array [0..255].
 * Transparent pixels (alpha < 128) are mapped to white (255).
 */
function extractLuminance(rgba, width, height, invert) {
  const total = width * height;
  const lum = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const a = rgba[idx + 3];
    if (a < 32) {
      lum[i] = invert ? 0 : 255;
      continue;
    }
    // Perceived luminance formula: Y = 0.299 R + 0.587 G + 0.114 B
    let y = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
    if (a < 255) {
      const alphaNorm = a / 255;
      y = y * alphaNorm + 255 * (1 - alphaNorm);
    }
    lum[i] = invert ? (255 - y) : y;
  }
  return lum;
}

/**
 * 2. Separable 1D Gaussian Blur Filter
 * Suppresses high-frequency speckle noise before Otsu binarization.
 * Complexity reduced from O(N * K^2) to O(2 * N * K).
 */
function applyGaussianBlur(src, width, height, sigma) {
  if (!sigma || sigma <= 0.15) return src;
  const radius = Math.max(1, Math.min(7, Math.ceil(sigma * 2.5)));
  const kernelSize = radius * 2 + 1;
  const kernel = new Float32Array(kernelSize);
  let sum = 0;
  const twoSigmaSq = 2 * sigma * sigma;

  for (let k = -radius; k <= radius; k++) {
    const val = Math.exp(-(k * k) / twoSigmaSq);
    kernel[k + radius] = val;
    sum += val;
  }
  for (let k = 0; k < kernelSize; k++) kernel[k] /= sum;

  const temp = new Float32Array(width * height);
  const dst = new Float32Array(width * height);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const sx = Math.min(width - 1, Math.max(0, x + k));
        acc += src[rowOffset + sx] * kernel[k + radius];
      }
      temp[rowOffset + x] = acc;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const sy = Math.min(height - 1, Math.max(0, y + k));
        acc += temp[sy * width + x] * kernel[k + radius];
      }
      dst[rowOffset + x] = acc;
    }
  }

  return dst;
}

/**
 * 3. Otsu's Dynamic Thresholding Method (1979)
 * Exhaustively searches for the threshold t in [0..255] that maximizes
 * inter-class variance: sigma_B^2(t) = w0(t) * w1(t) * [u0(t) - u1(t)]^2
 */
function computeOtsuThreshold(lum) {
  const hist = new Int32Array(256);
  const total = lum.length;
  for (let i = 0; i < total; i++) {
    const bin = Math.min(255, Math.max(0, Math.round(lum[i])));
    hist[bin]++;
  }

  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVariance = -1;
  let optimalThreshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const meanB = sumB / wB;
    const meanF = (sumAll - sumB) / wF;
    const diff = meanB - meanF;
    const betweenVariance = wB * wF * diff * diff;

    if (betweenVariance > maxVariance) {
      maxVariance = betweenVariance;
      optimalThreshold = t;
    }
  }

  return optimalThreshold;
}

/**
 * 4. Sub-Pixel Marching Squares Iso-Contour Extraction
 * Extracts mathematically closed boundary contours from the scalar luminance
 * field at iso-value = threshold. Uses linear interpolation along cell edges
 * for sub-pixel accuracy, eliminating staircase/aliasing artifacts.
 */
function traceContoursMarchingSquares(lum, width, height, threshold, minPerimeterPx, reportProgress) {
  // Pad scalar field by 1px border of white (255) to guarantee all edge contours close cleanly
  const pw = width + 2;
  const ph = height + 2;
  const field = new Float32Array(pw * ph);
  field.fill(255);

  for (let y = 0; y < height; y++) {
    const srcRow = y * width;
    const dstRow = (y + 1) * pw + 1;
    for (let x = 0; x < width; x++) {
      field[dstRow + x] = lum[srcRow + x];
    }
  }

  const cellsW = pw - 1;
  const cellsH = ph - 1;

  // Each cell has up to 2 segments (in saddle cases 5 and 10).
  // Store adjacency in a spatial edge map keyed by quantized vertex coordinate.
  const QUANT = 1000;
  function keyPt(x, y) {
    return Math.round(x * QUANT) + "," + Math.round(y * QUANT);
  }

  // Linear sub-pixel edge interpolation
  function interp(v1, v2) {
    const dv = v2 - v1;
    if (Math.abs(dv) < 1e-5) return 0.5;
    const t = (threshold - v1) / dv;
    return Math.min(0.999, Math.max(0.001, t));
  }

  const segments = [];
  const outgoingMap = new Map();

  function addDirectedSegment(x1, y1, x2, y2) {
    const segIdx = segments.length;
    const k1 = keyPt(x1, y1);
    const k2 = keyPt(x2, y2);
    if (k1 === k2) return;
    segments.push({ x1, y1, x2, y2, k1, k2, visited: false });
    let list = outgoingMap.get(k1);
    if (!list) {
      list = [];
      outgoingMap.set(k1, list);
    }
    list.push(segIdx);
  }

  for (let cy = 0; cy < cellsH; cy++) {
    if (cy % 40 === 0 && reportProgress) {
      reportProgress(25 + Math.round((cy / cellsH) * 35), "استخراج الحواف الشعاعية (Marching Squares)...");
    }
    const rowTop = cy * pw;
    const rowBot = (cy + 1) * pw;

    for (let cx = 0; cx < cellsW; cx++) {
      // Corner values: TL(v0), TR(v1), BR(v2), BL(v3)
      // Inside = darker than threshold (val <= threshold)
      const v0 = field[rowTop + cx];
      const v1 = field[rowTop + cx + 1];
      const v2 = field[rowBot + cx + 1];
      const v3 = field[rowBot + cx];

      let mask = 0;
      if (v0 <= threshold) mask |= 8;
      if (v1 <= threshold) mask |= 4;
      if (v2 <= threshold) mask |= 2;
      if (v3 <= threshold) mask |= 1;

      if (mask === 0 || mask === 15) continue;

      // Edge points in original image pixel coordinates (compensating for 1px padding)
      const ox = cx - 0.5;
      const oy = cy - 0.5;

      // Top edge (0), Right edge (1), Bottom edge (2), Left edge (3)
      const topX = ox + interp(v0, v1), topY = oy;
      const rightX = ox + 1, rightY = oy + interp(v1, v2);
      const botX = ox + interp(v3, v2), botY = oy + 1;
      const leftX = ox, leftY = oy + interp(v0, v3);

      // Oriented clockwise around dark foreground regions so outer and inner contours close consistently
      switch (mask) {
        case 1:  addDirectedSegment(leftX, leftY, botX, botY); break;
        case 2:  addDirectedSegment(botX, botY, rightX, rightY); break;
        case 3:  addDirectedSegment(leftX, leftY, rightX, rightY); break;
        case 4:  addDirectedSegment(rightX, rightY, topX, topY); break;
        case 5: {
          const centerVal = 0.25 * (v0 + v1 + v2 + v3);
          if (centerVal <= threshold) {
            addDirectedSegment(leftX, leftY, topX, topY);
            addDirectedSegment(rightX, rightY, botX, botY);
          } else {
            addDirectedSegment(leftX, leftY, botX, botY);
            addDirectedSegment(rightX, rightY, topX, topY);
          }
          break;
        }
        case 6:  addDirectedSegment(botX, botY, topX, topY); break;
        case 7:  addDirectedSegment(leftX, leftY, topX, topY); break;
        case 8:  addDirectedSegment(topX, topY, leftX, leftY); break;
        case 9:  addDirectedSegment(topX, topY, botX, botY); break;
        case 10: {
          const centerVal = 0.25 * (v0 + v1 + v2 + v3);
          if (centerVal <= threshold) {
            addDirectedSegment(topX, topY, rightX, rightY);
            addDirectedSegment(botX, botY, leftX, leftY);
          } else {
            addDirectedSegment(topX, topY, leftX, leftY);
            addDirectedSegment(botX, botY, rightX, rightY);
          }
          break;
        }
        case 11: addDirectedSegment(topX, topY, rightX, rightY); break;
        case 12: addDirectedSegment(rightX, rightY, leftX, leftY); break;
        case 13: addDirectedSegment(rightX, rightY, botX, botY); break;
        case 14: addDirectedSegment(botX, botY, leftX, leftY); break;
      }
    }
  }

  // Stitch directed segments into closed loops
  const contours = [];
  for (let i = 0; i < segments.length; i++) {
    const startSeg = segments[i];
    if (startSeg.visited) continue;

    startSeg.visited = true;
    const pts = [{ x: startSeg.x1, y: startSeg.y1 }, { x: startSeg.x2, y: startSeg.y2 }];
    let currKey = startSeg.k2;
    const startKey = startSeg.k1;
    let perimeter = Math.hypot(startSeg.x2 - startSeg.x1, startSeg.y2 - startSeg.y1);

    while (currKey !== startKey) {
      const candidates = outgoingMap.get(currKey);
      if (!candidates || candidates.length === 0) break;
      let nextSeg = null;
      for (let c = 0; c < candidates.length; c++) {
        const cand = segments[candidates[c]];
        if (!cand.visited) {
          nextSeg = cand;
          break;
        }
      }
      if (!nextSeg) break;
      nextSeg.visited = true;
      pts.push({ x: nextSeg.x2, y: nextSeg.y2 });
      perimeter += Math.hypot(nextSeg.x2 - nextSeg.x1, nextSeg.y2 - nextSeg.y1);
      currKey = nextSeg.k2;
    }

    if (pts.length >= 4 && perimeter >= minPerimeterPx) {
      // Remove duplicate closing vertex since Z command closes the path
      if (currKey === startKey && pts.length > 3) {
        pts.pop();
      }
      contours.push(pts);
    }
  }

  return contours;
}

/**
 * 5. Ramer-Douglas-Peucker (RDP) Industrial Path Simplification
 * Recursively decimates collinear/redundant vertices within epsilon tolerance (mm).
 * Crucial for Ruida / DSP controllers to avoid small-segment planner starvation.
 */
function perpendicularDistance(pt, lineStart, lineEnd) {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const magSq = dx * dx + dy * dy;
  if (magSq < 1e-10) {
    return Math.hypot(pt.x - lineStart.x, pt.y - lineStart.y);
  }
  const u = ((pt.x - lineStart.x) * dx + (pt.y - lineStart.y) * dy) / magSq;
  const clampedU = Math.max(0, Math.min(1, u));
  const projX = lineStart.x + clampedU * dx;
  const projY = lineStart.y + clampedU * dy;
  return Math.hypot(pt.x - projX, pt.y - projY);
}

function rdpSimplifyOpen(points, epsilon) {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let splitIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSimplifyOpen(points.slice(0, splitIdx + 1), epsilon);
    const right = rdpSimplifyOpen(points.slice(splitIdx), epsilon);
    return left.slice(0, left.length - 1).concat(right);
  }
  return [first, last];
}

function rdpSimplifyClosedContour(contour, epsilon) {
  const n = contour.length;
  if (n <= 4 || epsilon <= 0) return contour;

  // Find two maximally separated vertices to split closed loop into two open chains
  let anchorA = 0;
  let anchorB = Math.floor(n / 2);
  let maxDistSq = -1;

  const step = Math.max(1, Math.floor(n / 24));
  for (let i = 0; i < n; i += step) {
    for (let j = i + 1; j < n; j += step) {
      const dx = contour[i].x - contour[j].x;
      const dy = contour[i].y - contour[j].y;
      const dSq = dx * dx + dy * dy;
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        anchorA = i;
        anchorB = j;
      }
    }
  }

  if (anchorA > anchorB) {
    const tmp = anchorA;
    anchorA = anchorB;
    anchorB = tmp;
  }

  const chain1 = contour.slice(anchorA, anchorB + 1);
  const chain2 = contour.slice(anchorB).concat(contour.slice(0, anchorA + 1));

  const simp1 = rdpSimplifyOpen(chain1, epsilon);
  const simp2 = rdpSimplifyOpen(chain2, epsilon);

  const merged = simp1.slice(0, simp1.length - 1).concat(simp2.slice(0, simp2.length - 1));
  return merged.length >= 3 ? merged : contour.slice(0, 3);
}

/**
 * 6. Closed Cubic Bézier Curve Fitting (Catmull-Rom to Cubic Bézier with Corner Preservation)
 * Converts simplified polygon vertices into smooth C1-continuous Cubic Bézier segments,
 * while keeping sharp geometric corners (> 52 deg deflection) as crisp lines.
 */
function buildClosedContourPathString(pts, enableBezier) {
  const n = pts.length;
  if (n < 3) return "";

  const fmt = (v) => Number(v.toFixed(3));

  if (!enableBezier || n <= 3) {
    let d = "M " + fmt(pts[0].x) + " " + fmt(pts[0].y);
    for (let i = 1; i < n; i++) {
      d += " L " + fmt(pts[i].x) + " " + fmt(pts[i].y);
    }
    return d + " Z";
  }

  let d = "M " + fmt(pts[0].x) + " " + fmt(pts[0].y);
  const tension = 0.22;
  const cornerCosThreshold = Math.cos((55 * Math.PI) / 180);

  // Precompute sharp corner flags
  const isSharpCorner = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const pPrev = pts[(i - 1 + n) % n];
    const pCurr = pts[i];
    const pNext = pts[(i + 1) % n];
    const v1x = pCurr.x - pPrev.x, v1y = pCurr.y - pPrev.y;
    const v2x = pNext.x - pCurr.x, v2y = pNext.y - pCurr.y;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 > 1e-5 && l2 > 1e-5) {
      const cosAngle = (v1x * v2x + v1y * v2y) / (l1 * l2);
      if (cosAngle < cornerCosThreshold) {
        isSharpCorner[i] = 1;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    if (isSharpCorner[i] && isSharpCorner[(i + 1) % n]) {
      d += " L " + fmt(p2.x) + " " + fmt(p2.y);
      continue;
    }

    const t1 = isSharpCorner[i] ? 0.0 : tension;
    const t2 = isSharpCorner[(i + 1) % n] ? 0.0 : tension;

    const cp1x = p1.x + (p2.x - p0.x) * t1;
    const cp1y = p1.y + (p2.y - p0.y) * t1;
    const cp2x = p2.x - (p3.x - p1.x) * t2;
    const cp2y = p2.y - (p3.y - p1.y) * t2;

    d += " C " + fmt(cp1x) + " " + fmt(cp1y) + ", " + fmt(cp2x) + " " + fmt(cp2y) + ", " + fmt(p2.x) + " " + fmt(p2.y);
  }

  return d + " Z";
}

/**
 * Helper: Encodes a circle of center (cx, cy) and radius r as a closed SVG path sub-command.
 * Grouping all dots into a single compound <path> avoids creating 20,000+ DOM nodes.
 */
function circleToSubPath(cx, cy, r) {
  const xL = (cx - r).toFixed(3);
  const xR = (cx + r).toFixed(3);
  const yC = cy.toFixed(3);
  const rStr = r.toFixed(3);
  return "M " + xL + " " + yC +
         " A " + rStr + " " + rStr + " 0 1 0 " + xR + " " + yC +
         " A " + rStr + " " + rStr + " 0 1 0 " + xL + " " + yC + " Z";
}

/**
 * 7. AM Halftoning Engine (Frequency LPI + Rotated Screen Angle + Dot Gain Compensation)
 */
function generateAMHalftone(lum, imgW, imgH, options, reportProgress) {
  const widthMm = options.targetWidthMm;
  const heightMm = options.targetHeightMm;
  const pitchMm = Math.max(0.18, 25.4 / Math.max(10, options.lpi));
  const angleRad = ((options.screenAngleDeg || 22.5) * Math.PI) / 180;
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);

  const halfKerfMm = Math.max(0, (options.dotGainBeamSpotMm || 0) * 0.5);
  const minRadiusMm = Math.max(0.02, (options.minDotDiameterMm || 0.08) * 0.5);
  const maxCellRadiusMm = pitchMm * 0.5 * Math.min(0.96, Math.max(0.4, options.maxDotCoverageRatio || 0.88));

  const centerX = widthMm * 0.5;
  const centerY = heightMm * 0.5;
  const diagHalf = Math.hypot(widthMm, heightMm) * 0.55;
  const steps = Math.ceil((diagHalf * 2) / pitchMm);

  const subPaths = [];
  let rawSamples = 0;

  for (let iy = -steps; iy <= steps; iy++) {
    if ((iy + steps) % 25 === 0 && reportProgress) {
      const pct = 20 + Math.round(((iy + steps) / (2 * steps)) * 70);
      reportProgress(pct, "توليد شبكة الهافتون الترددية (AM Halftone LPI=" + options.lpi + ")...");
    }
    const v = iy * pitchMm;
    for (let ix = -steps; ix <= steps; ix++) {
      const u = ix * pitchMm;
      // Rotate screen grid point back into physical sheet coordinates (mm)
      const xMm = centerX + u * cosA - v * sinA;
      const yMm = centerY + u * sinA + v * cosA;

      if (xMm < 0 || xMm >= widthMm || yMm < 0 || yMm >= heightMm) continue;
      rawSamples++;

      // Bilinear sample from luminance image
      const px = (xMm / widthMm) * (imgW - 1);
      const py = (yMm / heightMm) * (imgH - 1);
      const x0 = Math.floor(px), y0 = Math.floor(py);
      const x1 = Math.min(imgW - 1, x0 + 1), y1 = Math.min(imgH - 1, y0 + 1);
      const fx = px - x0, fy = py - y0;

      const v00 = lum[y0 * imgW + x0];
      const v10 = lum[y0 * imgW + x1];
      const v01 = lum[y1 * imgW + x0];
      const v11 = lum[y1 * imgW + x1];
      const gray = (1 - fx) * (1 - fy) * v00 + fx * (1 - fy) * v10 + (1 - fx) * fy * v01 + fx * fy * v11;

      // Darkness in [0..1]
      const darkness = Math.max(0, Math.min(1, (255 - gray) / 255));
      if (darkness <= 0.03) continue;

      // Area-proportional radius with physical Dot Gain / Kerf subtraction
      const idealRadiusMm = maxCellRadiusMm * Math.sqrt(darkness);
      const compensatedRadiusMm = idealRadiusMm - halfKerfMm;

      if (compensatedRadiusMm >= minRadiusMm) {
        subPaths.push(circleToSubPath(xMm, yMm, compensatedRadiusMm));
      }
    }
  }

  return {
    subPaths,
    rawSamples,
    effectivePitchMm: pitchMm
  };
}

/**
 * 8. Error Diffusion Dithering Engine (Atkinson & Floyd-Steinberg + Kerf Compensation)
 * Resamples the image onto the physical LPI grid, diffuses quantization error,
 * and emits Kerf-compensated laser dots.
 */
function generateErrorDiffusionDither(lum, imgW, imgH, options, isAtkinson, reportProgress) {
  const widthMm = options.targetWidthMm;
  const heightMm = options.targetHeightMm;
  const pitchMm = Math.max(0.18, 25.4 / Math.max(10, options.lpi));

  const gridW = Math.max(8, Math.min(600, Math.round(widthMm / pitchMm)));
  const gridH = Math.max(8, Math.min(600, Math.round(heightMm / pitchMm)));
  const cellW = widthMm / gridW;
  const cellH = heightMm / gridH;

  // Resample luminance buffer to physical LPI grid
  const buf = new Float32Array(gridW * gridH);
  for (let gy = 0; gy < gridH; gy++) {
    const sy = Math.min(imgH - 1, Math.floor(((gy + 0.5) / gridH) * imgH));
    for (let gx = 0; gx < gridW; gx++) {
      const sx = Math.min(imgW - 1, Math.floor(((gx + 0.5) / gridW) * imgW));
      buf[gy * gridW + gx] = lum[sy * imgW + sx];
    }
  }

  const threshold = options.useOtsuAutoThreshold ? computeOtsuThreshold(buf) : options.manualThreshold;
  const halfKerfMm = Math.max(0, (options.dotGainBeamSpotMm || 0) * 0.5);
  const minRadiusMm = Math.max(0.02, (options.minDotDiameterMm || 0.08) * 0.5);
  const baseDotRadiusMm = Math.max(
    minRadiusMm,
    Math.min(cellW, cellH) * 0.46 * (options.maxDotCoverageRatio || 0.88) - halfKerfMm
  );

  const subPaths = [];

  for (let y = 0; y < gridH; y++) {
    if (y % 25 === 0 && reportProgress) {
      const pct = 25 + Math.round((y / gridH) * 65);
      reportProgress(
        pct,
        isAtkinson
          ? "تطبيق خوارزمية Atkinson Dithering لمنع احتراق الخشب..."
          : "تطبيق خوارزمية Floyd-Steinberg Dithering..."
      );
    }

    for (let x = 0; x < gridW; x++) {
      const idx = y * gridW + x;
      const oldVal = buf[idx];
      const newVal = oldVal <= threshold ? 0 : 255;
      buf[idx] = newVal;
      const err = oldVal - newVal;

      if (newVal === 0) {
        const cx = (x + 0.5) * cellW;
        const cy = (y + 0.5) * cellH;
        subPaths.push(circleToSubPath(cx, cy, baseDotRadiusMm));
      }

      if (isAtkinson) {
        // Bill Atkinson's error diffusion (propagates 6/8 of error across 6 neighbors)
        const e8 = err / 8.0;
        if (x + 1 < gridW) buf[idx + 1] += e8;
        if (x + 2 < gridW) buf[idx + 2] += e8;
        if (y + 1 < gridH) {
          const nextRow = (y + 1) * gridW;
          if (x - 1 >= 0) buf[nextRow + x - 1] += e8;
          buf[nextRow + x] += e8;
          if (x + 1 < gridW) buf[nextRow + x + 1] += e8;
        }
        if (y + 2 < gridH) {
          buf[(y + 2) * gridW + x] += e8;
        }
      } else {
        // Floyd-Steinberg error diffusion (7/16, 3/16, 5/16, 1/16)
        if (x + 1 < gridW) buf[idx + 1] += (err * 7) / 16;
        if (y + 1 < gridH) {
          const nextRow = (y + 1) * gridW;
          if (x - 1 >= 0) buf[nextRow + x - 1] += (err * 3) / 16;
          buf[nextRow + x] += (err * 5) / 16;
          if (x + 1 < gridW) buf[nextRow + x + 1] += (err * 1) / 16;
        }
      }
    }
  }

  return {
    subPaths,
    rawSamples: gridW * gridH,
    effectivePitchMm: pitchMm,
    computedThreshold: threshold
  };
}

self.onmessage = function(e) {
  const startTime = performance.now();
  const { rgbaBuffer, width, height, options } = e.data;

  function reportProgress(percent, stage) {
    self.postMessage({ type: "PROGRESS", percent, stage });
  }

  try {
    reportProgress(5, "تحويل الإضاءة (Luminance Extraction)...");
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const rawLum = extractLuminance(rgba, width, height, Boolean(options.invert));

    reportProgress(12, "تطبيق فلتر Gaussian Blur لإزالة التشويش (Speckle Filtering)...");
    const smoothedLum = applyGaussianBlur(rawLum, width, height, Number(options.gaussianSigma || 0));

    reportProgress(20, "حساب عتبة التباين الأوتوماتيكية (Otsu's Method)...");
    const otsuThreshold = computeOtsuThreshold(smoothedLum);
    const activeThreshold = options.useOtsuAutoThreshold
      ? otsuThreshold
      : Math.min(255, Math.max(0, Number(options.manualThreshold ?? 128)));

    const widthMm = Math.max(1, Number(options.targetWidthMm || 100));
    const heightMm = Math.max(1, Number(options.targetHeightMm || 100));
    const scaleX = widthMm / width;
    const scaleY = heightMm / height;

    let subPaths = [];
    let rawNodeCount = 0;
    let simplifiedNodeCount = 0;
    let effectivePitchMm = 0;

    if (options.mode === "AUTO_TRACE") {
      const contoursPx = traceContoursMarchingSquares(
        smoothedLum,
        width,
        height,
        activeThreshold,
        Math.max(4, Number(options.minContourPerimeterPx || 10)),
        reportProgress
      );

      reportProgress(68, "تبسيط العقد الهندسية (Ramer-Douglas-Peucker)...");
      const epsilonMm = Math.max(0.01, Number(options.rdpToleranceMm || 0.12));

      for (let i = 0; i < contoursPx.length; i++) {
        const rawContour = contoursPx[i];
        rawNodeCount += rawContour.length;

        // Convert contour to physical millimeter space before RDP decimation
        const contourMm = new Array(rawContour.length);
        for (let j = 0; j < rawContour.length; j++) {
          contourMm[j] = {
            x: rawContour[j].x * scaleX,
            y: rawContour[j].y * scaleY
          };
        }

        const simplifiedMm = rdpSimplifyClosedContour(contourMm, epsilonMm);
        simplifiedNodeCount += simplifiedMm.length;

        const pathStr = buildClosedContourPathString(simplifiedMm, Boolean(options.enableBezierSmoothing));
        if (pathStr) subPaths.push(pathStr);
      }
    } else if (options.mode === "AM_HALFTONE") {
      const ht = generateAMHalftone(smoothedLum, width, height, options, reportProgress);
      subPaths = ht.subPaths;
      rawNodeCount = ht.rawSamples;
      simplifiedNodeCount = subPaths.length * 2;
      effectivePitchMm = ht.effectivePitchMm;
    } else {
      const isAtkinson = options.mode === "ATKINSON_DITHER";
      const dt = generateErrorDiffusionDither(smoothedLum, width, height, options, isAtkinson, reportProgress);
      subPaths = dt.subPaths;
      rawNodeCount = dt.rawSamples;
      simplifiedNodeCount = subPaths.length * 2;
      effectivePitchMm = dt.effectivePitchMm;
    }

    reportProgress(94, "بناء المسار الشعاعي المركب (Compound SVG Path)...");
    const compoundPathData = subPaths.join(" ");
    const strokeOrFill = options.mode === "AUTO_TRACE"
      ? 'fill="none" stroke="#ef4444" stroke-width="0.18"'
      : 'fill="#18181b" stroke="none"';

    const svgDocument =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + widthMm.toFixed(3) + ' ' + heightMm.toFixed(3) + '" ' +
      'width="' + widthMm.toFixed(3) + 'mm" height="' + heightMm.toFixed(3) + 'mm">' +
      (compoundPathData ? '<path d="' + compoundPathData + '" ' + strokeOrFill + ' fill-rule="evenodd" />' : '') +
      '</svg>';

    const processingTimeMs = Math.round(performance.now() - startTime);
    const nodeReductionPercent = rawNodeCount > 0
      ? Math.max(0, Math.round(((rawNodeCount - simplifiedNodeCount) / rawNodeCount) * 100))
      : 0;

    // Estimate Ruida laser execution time based on node & contour count
    const estimatedLaserTimeSec = options.mode === "AUTO_TRACE"
      ? Math.max(1, Math.round((simplifiedNodeCount * 0.035) + (subPaths.length * 0.25)))
      : Math.max(1, Math.round(subPaths.length * 0.0045));

    reportProgress(100, "اكتملت المعالجة بنجاح");

    self.postMessage({
      type: "COMPLETE",
      result: {
        mode: options.mode,
        widthMm,
        heightMm,
        compoundPathData,
        subPaths,
        svgDocument,
        metrics: {
          computedOtsuThreshold: otsuThreshold,
          rawNodeCount,
          simplifiedNodeCount,
          nodeReductionPercent,
          contourOrDotCount: subPaths.length,
          processingTimeMs,
          estimatedLaserTimeSec,
          effectivePitchMm: Number(effectivePitchMm.toFixed(3))
        }
      }
    });
  } catch (err) {
    self.postMessage({
      type: "ERROR",
      message: err && err.message ? err.message : "خطأ غير متوقع داخل Web Worker لمعالجة الصور"
    });
  }
};
`;

/**
 * Main Controller Class for `AxisLab_ImageProcessingEngine`.
 * Manages Web Worker lifecycle, ImageData extraction, and optional canvas adapter bridge.
 */
export class AxisLab_ImageProcessingEngine {
  /**
   * Executes the image processing pipeline inside a non-blocking Web Worker.
   *
   * @param imageData Raw RGBA ImageData extracted from canvas or image
   * @param partialOptions Processing configuration overrides
   * @param onProgress Optional callback invoked with (percent, stageLabel)
   */
  public static processImageDataAsync(
    imageData: ImageData,
    partialOptions: Partial<ImageProcessingOptions> = {},
    onProgress?: (progress: ImageProcessingProgress) => void
  ): Promise<ImageProcessingResult> {
    const options: ImageProcessingOptions = {
      ...DEFAULT_IMAGE_PROCESSING_OPTIONS,
      ...partialOptions,
    };

    return new Promise<ImageProcessingResult>((resolve, reject) => {
      const blob = new Blob([WORKER_SOURCE_CODE], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      const worker = new Worker(workerUrl);

      const cleanup = () => {
        worker.terminate();
        URL.revokeObjectURL(workerUrl);
      };

      worker.onmessage = (event: MessageEvent) => {
        const data = event.data;
        if (!data) return;

        if (data.type === 'PROGRESS') {
          onProgress?.({ percent: data.percent, stage: data.stage });
        } else if (data.type === 'COMPLETE') {
          cleanup();
          resolve(data.result as ImageProcessingResult);
        } else if (data.type === 'ERROR') {
          cleanup();
          reject(new Error(data.message || 'Image processing worker failed'));
        }
      };

      worker.onerror = (err) => {
        cleanup();
        reject(new Error(err.message || 'Web Worker runtime error'));
      };

      // Clone buffer so we can transfer ownership with zero-copy Transferable
      const bufferCopy = new Uint8ClampedArray(imageData.data).buffer;
      worker.postMessage(
        {
          rgbaBuffer: bufferCopy,
          width: imageData.width,
          height: imageData.height,
          options,
        },
        [bufferCopy]
      );
    });
  }

  /**
   * Loads an HTMLImageElement, File, Blob, or DataURL into a downsampled/bounded
   * offscreen canvas and extracts its RGBA ImageData.
   */
  public static async extractImageDataFromSource(
    source: HTMLImageElement | File | Blob | string,
    maxWorkingResolutionPx = 900
  ): Promise<{ imageData: ImageData; naturalWidth: number; naturalHeight: number; previewDataUrl: string }> {
    let imgElement: HTMLImageElement;
    let revokeUrl: string | null = null;

    if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
      imgElement = source;
    } else {
      const srcUrl =
        typeof source === 'string'
          ? source
          : URL.createObjectURL(source as Blob);
      if (typeof source !== 'string') revokeUrl = srcUrl;

      imgElement = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('تعذر تحميل ملف الصورة للمعالجة'));
        img.src = srcUrl;
      });
    }

    try {
      const natW = Math.max(1, imgElement.naturalWidth || imgElement.width || 500);
      const natH = Math.max(1, imgElement.naturalHeight || imgElement.height || 500);
      const scale = Math.min(1, maxWorkingResolutionPx / Math.max(natW, natH));
      const workW = Math.max(16, Math.round(natW * scale));
      const workH = Math.max(16, Math.round(natH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = workW;
      canvas.height = workH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('تعذر تهيئة سياق الرسم الثنائي الأبعاد (2D Context)');
      }

      // Fill white background first so transparent PNG regions don't turn into black blocks
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, workW, workH);
      ctx.drawImage(imgElement, 0, 0, workW, workH);

      const imageData = ctx.getImageData(0, 0, workW, workH);
      const previewDataUrl = canvas.toDataURL('image/png');

      return {
        imageData,
        naturalWidth: natW,
        naturalHeight: natH,
        previewDataUrl,
      };
    } finally {
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
    }
  }

  /**
   * computes Otsu's optimal threshold synchronously on an ImageData buffer
   * for instant UI histogram feedback.
   */
  public static computeQuickOtsuThreshold(imageData: ImageData, invert = false): number {
    const rgba = imageData.data;
    const total = imageData.width * imageData.height;
    const hist = new Int32Array(256);

    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const a = rgba[idx + 3];
      let y = a < 32 ? 255 : Math.round(0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]);
      if (invert) y = 255 - y;
      hist[Math.min(255, Math.max(0, y))]++;
    }

    let sumAll = 0;
    for (let t = 0; t < 256; t++) sumAll += t * hist[t];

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
      const diff = sumB / wB - (sumAll - sumB) / wF;
      const variance = wB * wF * diff * diff;
      if (variance > maxVar) {
        maxVar = variance;
        bestT = t;
      }
    }
    return bestT;
  }

  /**
   * ==========================================================================
   * Optional Fabric-Compatible Canvas Adapter (`processFabricImageToVector`)
   * ==========================================================================
   * Accepts a React/SVG image source or optional Fabric-compatible image object,
   * runs the Web Worker pipeline, and returns vector path data carrying
   * the mathematical `originalPathData` for clean CAD/DXF export.
   */
  public static async processFabricImageToVector(
    fabricNamespace: any,
    fabricCanvas: any,
    fabricImageOrElement: any,
    options: Partial<ImageProcessingOptions> = {},
    onProgress?: (progress: ImageProcessingProgress) => void
  ): Promise<{ fabricObject: any; result: ImageProcessingResult }> {
    const underlyingElement: HTMLImageElement | string =
      typeof fabricImageOrElement?.getElement === 'function'
        ? fabricImageOrElement.getElement()
        : fabricImageOrElement;

    const { imageData } = await this.extractImageDataFromSource(underlyingElement);
    const result = await this.processImageDataAsync(imageData, options, onProgress);

    let fabricObject: any = null;
    if (fabricNamespace && fabricNamespace.Path && result.compoundPathData) {
      const isVectorCut = result.mode === 'AUTO_TRACE';
      fabricObject = new fabricNamespace.Path(result.compoundPathData, {
        left: fabricImageOrElement?.left ?? 20,
        top: fabricImageOrElement?.top ?? 20,
        fill: isVectorCut ? 'transparent' : '#18181b',
        stroke: isVectorCut ? '#ef4444' : 'transparent',
        strokeWidth: isVectorCut ? 0.25 : 0,
        objectCaching: true,
        // Attach original mathematical path data for strict CAD/DXF export preservation
        originalPathData: result.compoundPathData,
        originalSvgDocument: result.svgDocument,
        cadLayer: isVectorCut ? 'CUT' : 'ENGRAVE',
        isHelper: false,
        isBoard: false,
        isGrid: false,
      });

      if (fabricCanvas && typeof fabricCanvas.add === 'function') {
        fabricCanvas.add(fabricObject);
        if (typeof fabricCanvas.requestRenderAll === 'function') {
          fabricCanvas.requestRenderAll();
        }
      }
    }

    return { fabricObject, result };
  }
}
