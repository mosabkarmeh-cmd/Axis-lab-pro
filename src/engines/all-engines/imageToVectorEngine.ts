/**
 * Axis Lab Pro — Image-to-Vector Contour Tracing Engine
 */
import { convertPathsToDXF, getRegisteredPotraceEngine, type DXFPath, type EngineOutput } from './dxfEngine';

interface TracedContourLoop {
  points: [number, number][];
  areaMm2: number;
  absAreaMm2: number;
  perimeterMm: number;
}


export class ImageToVectorEngine {
  private static perpDistance(
    pt: [number, number],
    lineStart: [number, number],
    lineEnd: [number, number]
  ): number {
    const dx = lineEnd[0] - lineStart[0];
    const dy = lineEnd[1] - lineStart[1];
    const magSq = dx * dx + dy * dy;
    if (magSq < 1e-10) {
      return Math.hypot(pt[0] - lineStart[0], pt[1] - lineStart[1]);
    }
    const u = ((pt[0] - lineStart[0]) * dx + (pt[1] - lineStart[1]) * dy) / magSq;
    const clampedU = Math.max(0, Math.min(1, u));
    const projX = lineStart[0] + clampedU * dx;
    const projY = lineStart[1] + clampedU * dy;
    return Math.hypot(pt[0] - projX, pt[1] - projY);
  }

  private static simplifyOpenRDP(
    pts: [number, number][],
    eps: number
  ): [number, number][] {
    if (pts.length <= 2 || eps <= 0) return pts;
    let maxDist = 0;
    let maxIdx = 0;
    const first = pts[0];
    const last = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = this.perpDistance(pts[i], first, last);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > eps) {
      const left = this.simplifyOpenRDP(pts.slice(0, maxIdx + 1), eps);
      const right = this.simplifyOpenRDP(pts.slice(maxIdx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [first, last];
  }

  private static simplifyClosedContour(
    pts: [number, number][],
    eps: number
  ): [number, number][] {
    if (pts.length <= 4 || eps <= 0) return pts;
    let farthestIdx = 1;
    let maxDistSq = -1;
    const p0 = pts[0];
    for (let i = 1; i < pts.length; i++) {
      const dSq = (pts[i][0] - p0[0]) ** 2 + (pts[i][1] - p0[1]) ** 2;
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        farthestIdx = i;
      }
    }
    const half1 = pts.slice(0, farthestIdx + 1);
    const half2 = pts.slice(farthestIdx).concat([pts[0]]);
    const s1 = this.simplifyOpenRDP(half1, eps);
    const s2 = this.simplifyOpenRDP(half2, eps);
    const merged = s1.slice(0, -1).concat(s2.slice(0, -1));
    return merged.length >= 3 ? merged : pts.slice(0, 3);
  }

  private static smoothClosedChaikin(
    pts: [number, number][],
    passes: number,
    cornerThresholdDeg = 85
  ): [number, number][] {
    if (passes <= 0 || pts.length < 3) return pts;
    let current = pts;
    const iterations = Math.min(3, Math.round(passes));
    const ratio = passes < 1 ? 0.15 : 0.24;
    const cosCornerLimit = Math.cos(((180 - cornerThresholdDeg) * Math.PI) / 180);

    for (let it = 0; it < iterations; it++) {
      if (current.length > 900) break;
      const next: [number, number][] = [];
      const n = current.length;
      for (let i = 0; i < n; i++) {
        const pPrev = current[(i - 1 + n) % n];
        const p0 = current[i];
        const p1 = current[(i + 1) % n];
        const pNext = current[(i + 2) % n];

        const v1x = p0[0] - pPrev[0];
        const v1y = p0[1] - pPrev[1];
        const v2x = p1[0] - p0[0];
        const v2y = p1[1] - p0[1];
        const v3x = pNext[0] - p1[0];
        const v3y = pNext[1] - p1[1];

        const l1 = Math.hypot(v1x, v1y);
        const l2 = Math.hypot(v2x, v2y);
        const l3 = Math.hypot(v3x, v3y);

        const isP0Corner =
          l1 > 1e-4 && l2 > 1e-4 && (v1x * v2x + v1y * v2y) / (l1 * l2) < cosCornerLimit;
        const isP1Corner =
          l2 > 1e-4 && l3 > 1e-4 && (v2x * v3x + v2y * v3y) / (l2 * l3) < cosCornerLimit;

        if (isP0Corner) {
          next.push([p0[0], p0[1]]);
        } else {
          next.push([
            p0[0] * (1 - ratio) + p1[0] * ratio,
            p0[1] * (1 - ratio) + p1[1] * ratio,
          ]);
        }

        if (!isP1Corner) {
          next.push([
            p0[0] * ratio + p1[0] * (1 - ratio),
            p0[1] * ratio + p1[1] * (1 - ratio),
          ]);
        }
      }
      current = next;
    }
    return current;
  }

  private static isPointInPolygon(pt: [number, number], poly: [number, number][]): boolean {
    let inside = false;
    const x = pt[0];
    const y = pt[1];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      const intersect =
        yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  private static classifyLoopsTopology(
    loops: TracedContourLoop[]
  ): { outerLoops: TracedContourLoop[]; innerLoops: TracedContourLoop[] } {
    if (loops.length <= 1) {
      return { outerLoops: loops, innerLoops: [] };
    }
    const outerLoops: TracedContourLoop[] = [];
    const innerLoops: TracedContourLoop[] = [];

    for (let i = 0; i < loops.length; i++) {
      const candidate = loops[i];
      const testPt = candidate.points[0];
      let containmentCount = 0;
      for (let j = 0; j < loops.length; j++) {
        if (i === j) continue;
        if (loops[j].absAreaMm2 <= candidate.absAreaMm2 * 1.02) continue;
        if (this.isPointInPolygon(testPt, loops[j].points)) {
          containmentCount++;
        }
      }
      if (containmentCount === 0) {
        outerLoops.push(candidate);
      } else {
        innerLoops.push(candidate);
      }
    }
    return {
      outerLoops: outerLoops.length > 0 ? outerLoops : [loops[0]],
      innerLoops: outerLoops.length > 0 ? innerLoops : loops.slice(1),
    };
  }

  private static traceMarchingSquares(
    field: number[],
    gridW: number,
    gridH: number,
    isoLevel: number,
    widthMm: number,
    heightMm: number,
    smoothing: number,
    cornerSharpness = 85
  ): TracedContourLoop[] {
    const padW = gridW + 2;
    const padH = gridH + 2;
    const samplePadded = (px: number, py: number): number => {
      if (px <= 0 || py <= 0 || px > gridW || py > gridH) return 0;
      return field[(py - 1) * gridW + (px - 1)];
    };

    const interp = (vA: number, vB: number): number => {
      const denom = vB - vA;
      if (Math.abs(denom) < 1e-6) return 0.5;
      return Math.max(0.02, Math.min(0.98, (isoLevel - vA) / denom));
    };

    interface DirectedEdgeSeg {
      startKey: string;
      endKey: string;
      startPt: [number, number];
      endPt: [number, number];
      used: boolean;
    }

    const segments: DirectedEdgeSeg[] = [];
    const outgoingMap = new Map<string, DirectedEdgeSeg[]>();

    const addSeg = (
      startKey: string,
      startPt: [number, number],
      endKey: string,
      endPt: [number, number]
    ) => {
      const seg: DirectedEdgeSeg = { startKey, endKey, startPt, endPt, used: false };
      segments.push(seg);
      const list = outgoingMap.get(startKey);
      if (list) list.push(seg);
      else outgoingMap.set(startKey, [seg]);
    };

    for (let py = 0; py < padH - 1; py++) {
      for (let px = 0; px < padW - 1; px++) {
        const v0 = samplePadded(px, py);
        const v1 = samplePadded(px + 1, py);
        const v2 = samplePadded(px + 1, py + 1);
        const v3 = samplePadded(px, py + 1);

        const mask =
          (v0 >= isoLevel ? 1 : 0) |
          (v1 >= isoLevel ? 2 : 0) |
          (v2 >= isoLevel ? 4 : 0) |
          (v3 >= isoLevel ? 8 : 0);

        if (mask === 0 || mask === 15) continue;

        const kTop = `H:${px}:${py}`;
        const kRight = `V:${px + 1}:${py}`;
        const kBottom = `H:${px}:${py + 1}`;
        const kLeft = `V:${px}:${py}`;

        const pTop = (): [number, number] => [px + interp(v0, v1), py];
        const pRight = (): [number, number] => [px + 1, py + interp(v1, v2)];
        const pBottom = (): [number, number] => [px + interp(v3, v2), py + 1];
        const pLeft = (): [number, number] => [px, py + interp(v0, v3)];

        switch (mask) {
          case 1:
            addSeg(kLeft, pLeft(), kTop, pTop());
            break;
          case 2:
            addSeg(kTop, pTop(), kRight, pRight());
            break;
          case 3:
            addSeg(kLeft, pLeft(), kRight, pRight());
            break;
          case 4:
            addSeg(kRight, pRight(), kBottom, pBottom());
            break;
          case 5: {
            const center = 0.25 * (v0 + v1 + v2 + v3);
            if (center >= isoLevel) {
              addSeg(kLeft, pLeft(), kBottom, pBottom());
              addSeg(kRight, pRight(), kTop, pTop());
            } else {
              addSeg(kLeft, pLeft(), kTop, pTop());
              addSeg(kRight, pRight(), kBottom, pBottom());
            }
            break;
          }
          case 6:
            addSeg(kTop, pTop(), kBottom, pBottom());
            break;
          case 7:
            addSeg(kLeft, pLeft(), kBottom, pBottom());
            break;
          case 8:
            addSeg(kBottom, pBottom(), kLeft, pLeft());
            break;
          case 9:
            addSeg(kBottom, pBottom(), kTop, pTop());
            break;
          case 10: {
            const center = 0.25 * (v0 + v1 + v2 + v3);
            if (center >= isoLevel) {
              addSeg(kTop, pTop(), kLeft, pLeft());
              addSeg(kBottom, pBottom(), kRight, pRight());
            } else {
              addSeg(kTop, pTop(), kRight, pRight());
              addSeg(kBottom, pBottom(), kLeft, pLeft());
            }
            break;
          }
          case 11:
            addSeg(kBottom, pBottom(), kRight, pRight());
            break;
          case 12:
            addSeg(kRight, pRight(), kLeft, pLeft());
            break;
          case 13:
            addSeg(kRight, pRight(), kTop, pTop());
            break;
          case 14:
            addSeg(kTop, pTop(), kLeft, pLeft());
            break;
        }
      }
    }

    const cellSizeMm = Math.max(widthMm / gridW, heightMm / gridH);
    const rdpEpsMm = Math.max(0.12, cellSizeMm * (0.28 + smoothing * 0.16));
    const minPerimeterMm = Math.max(1.8, cellSizeMm * 2.4);
    const minAreaMm2 = Math.max(0.25, cellSizeMm * cellSizeMm * 0.75);

    const toMm = (pt: [number, number]): [number, number] => {
      const xMm = ((pt[0] - 1) / gridW - 0.5) * widthMm;
      const yMm = ((pt[1] - 1) / gridH - 0.5) * heightMm;
      return [Number(xMm.toFixed(2)), Number(yMm.toFixed(2))];
    };

    const loops: TracedContourLoop[] = [];

    for (const seg of segments) {
      if (seg.used) continue;
      seg.used = true;
      const rawGridPts: [number, number][] = [seg.startPt, seg.endPt];
      let currKey = seg.endKey;
      const originKey = seg.startKey;

      let safety = 0;
      while (currKey !== originKey && safety < 20000) {
        safety++;
        const candidates = outgoingMap.get(currKey);
        if (!candidates) break;
        const nextSeg = candidates.find((c) => !c.used);
        if (!nextSeg) break;
        nextSeg.used = true;
        rawGridPts.push(nextSeg.endPt);
        currKey = nextSeg.endKey;
      }

      if (rawGridPts.length < 4) continue;
      let mmPts = rawGridPts.map(toMm);
      if (
        mmPts.length > 2 &&
        Math.hypot(
          mmPts[0][0] - mmPts[mmPts.length - 1][0],
          mmPts[0][1] - mmPts[mmPts.length - 1][1]
        ) < 0.05
      ) {
        mmPts.pop();
      }
      if (mmPts.length < 3) continue;

      let signedArea2 = 0;
      let perim = 0;
      for (let i = 0; i < mmPts.length; i++) {
        const pA = mmPts[i];
        const pB = mmPts[(i + 1) % mmPts.length];
        signedArea2 += pA[0] * pB[1] - pB[0] * pA[1];
        perim += Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
      }
      const areaMm2 = signedArea2 * 0.5;
      const absAreaMm2 = Math.abs(areaMm2);

      if (perim < minPerimeterMm || absAreaMm2 < minAreaMm2) continue;

      mmPts = this.simplifyClosedContour(mmPts, rdpEpsMm);
      if (smoothing > 0) {
        mmPts = this.smoothClosedChaikin(mmPts, smoothing, cornerSharpness);
      }
      const roundedPts: [number, number][] = mmPts.map((p) => [
        Number(p[0].toFixed(2)),
        Number(p[1].toFixed(2)),
      ]);
      loops.push({
        points: roundedPts,
        areaMm2,
        absAreaMm2,
        perimeterMm: perim,
      });
    }

    loops.sort((a, b) => b.absAreaMm2 - a.absAreaMm2);
    return loops;
  }

  static analyzeImageVisionProfile(
    luma: number[],
    alpha: number[] | undefined,
    gridW: number,
    gridH: number
  ): {
    visionProfile: 'transparent-cutout' | 'dark-bg-logo' | 'line-art-sketch' | 'shaded-photo' | 'high-contrast-logo';
    visionProfileLabel: string;
    isDarkBackground: boolean;
    borderMeanLuma: number;
    centerMeanLuma: number;
    otsuThreshold: number;
    recommendedMode: string;
  } {
    const n = gridW * gridH;
    let borderSum = 0;
    let borderCount = 0;
    let centerSum = 0;
    let centerCount = 0;
    let transparentCount = 0;
    let highGradCount = 0;
    let midToneCount = 0;

    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const idx = y * gridW + x;
        const a = alpha ? alpha[idx] : 255;
        const lum = luma[idx] ?? 255;
        if (a < 60) {
          transparentCount++;
          continue;
        }
        if (lum > 65 && lum < 190) midToneCount++;

        const isBorder = x <= 1 || x >= gridW - 2 || y <= 1 || y >= gridH - 2;
        if (isBorder) {
          borderSum += lum;
          borderCount++;
        } else if (
          x >= gridW * 0.2 &&
          x <= gridW * 0.8 &&
          y >= gridH * 0.2 &&
          y <= gridH * 0.8
        ) {
          centerSum += lum;
          centerCount++;
        }

        if (x > 0 && x < gridW - 1 && y > 0 && y < gridH - 1) {
          const gx = Math.abs(luma[idx + 1] - luma[idx - 1]);
          const gy = Math.abs(luma[idx + gridW] - luma[idx - gridW]);
          if (gx + gy > 65) highGradCount++;
        }
      }
    }

    const borderMeanLuma = borderCount > 0 ? Math.round(borderSum / borderCount) : 240;
    const centerMeanLuma = centerCount > 0 ? Math.round(centerSum / centerCount) : 128;
    const transparentRatio = transparentCount / Math.max(1, n);
    const midToneRatio = midToneCount / Math.max(1, n - transparentCount);
    const edgeRatio = highGradCount / Math.max(1, n);
    const isDarkBackground =
      transparentRatio < 0.25 &&
      borderMeanLuma < 105 &&
      centerMeanLuma > borderMeanLuma + 12;

    const otsuThreshold = this.computeOtsuThreshold(luma, alpha);

    if (transparentRatio >= 0.22) {
      return {
        visionProfile: 'transparent-cutout',
        visionProfileLabel: 'صورة مفرغة بشفافية (PNG Alpha Cutout)',
        isDarkBackground: false,
        borderMeanLuma,
        centerMeanLuma,
        otsuThreshold,
        recommendedMode: 'Black & White (Potrace)',
      };
    }
    if (isDarkBackground) {
      return {
        visionProfile: 'dark-bg-logo',
        visionProfileLabel: 'شعار فاتح على خلفية داكنة (عكس قطبية تلقائي)',
        isDarkBackground: true,
        borderMeanLuma,
        centerMeanLuma,
        otsuThreshold,
        recommendedMode: 'Black & White (Potrace)',
      };
    }
    if (edgeRatio > 0.14 && midToneRatio < 0.28) {
      return {
        visionProfile: 'line-art-sketch',
        visionProfileLabel: 'رسم خطي / مخطط عالي الحواف (Line Art)',
        isDarkBackground: false,
        borderMeanLuma,
        centerMeanLuma,
        otsuThreshold,
        recommendedMode: 'Black & White (Potrace)',
      };
    }
    if (midToneRatio > 0.42) {
      return {
        visionProfile: 'shaded-photo',
        visionProfileLabel: 'صورة ضوئية متدرجة الظلال (Adaptive Photo)',
        isDarkBackground: false,
        borderMeanLuma,
        centerMeanLuma,
        otsuThreshold,
        recommendedMode: 'Multi-Layer 3D Colors',
      };
    }
    return {
      visionProfile: 'high-contrast-logo',
      visionProfileLabel: 'شعار هندسي عالي التباين (High-Contrast Vector)',
      isDarkBackground: false,
      borderMeanLuma,
      centerMeanLuma,
      otsuThreshold,
      recommendedMode: 'Black & White (Potrace)',
    };
  }

  private static applyAdaptiveLocalAndBilateralFilter(
    field: number[],
    gridW: number,
    gridH: number,
    adaptiveBlend = 0.28
  ): number[] {
    const n = gridW * gridH;
    // 1. Integral Image (Summed-Area Table) for lighting/shadow normalization
    const integral = new Float64Array((gridW + 1) * (gridH + 1));
    const stride = gridW + 1;
    for (let y = 1; y <= gridH; y++) {
      let rowSum = 0;
      for (let x = 1; x <= gridW; x++) {
        rowSum += field[(y - 1) * gridW + (x - 1)];
        integral[y * stride + x] = integral[(y - 1) * stride + x] + rowSum;
      }
    }

    const winRadius = Math.max(6, Math.round(Math.min(gridW, gridH) / 9));
    const localNorm = new Array<number>(n);
    for (let y = 0; y < gridH; y++) {
      const y0 = Math.max(0, y - winRadius);
      const y1 = Math.min(gridH, y + winRadius + 1);
      for (let x = 0; x < gridW; x++) {
        const x0 = Math.max(0, x - winRadius);
        const x1 = Math.min(gridW, x + winRadius + 1);
        const count = (x1 - x0) * (y1 - y0);
        const sum =
          integral[y1 * stride + x1] -
          integral[y0 * stride + x1] -
          integral[y1 * stride + x0] +
          integral[y0 * stride + x0];
        const localMean = sum / Math.max(1, count);
        const orig = field[y * gridW + x];
        // Boost foreground pixels that stand out above their local neighborhood mean
        const localBoost = Math.max(0, Math.min(255, 128 + (orig - localMean) * 1.45));
        localNorm[y * gridW + x] = Math.round(
          orig * (1 - adaptiveBlend) + localBoost * adaptiveBlend
        );
      }
    }

    // 2. Edge-Preserving 3x3 Bilateral Filter to remove JPEG noise while keeping sharp edges
    const denoised = localNorm.slice();
    const sigmaRangeSq2 = 2 * 32 * 32;
    for (let y = 1; y < gridH - 1; y++) {
      for (let x = 1; x < gridW - 1; x++) {
        const centerIdx = y * gridW + x;
        const centerVal = localNorm[centerIdx];
        let wSum = 0;
        let valSum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nVal = localNorm[(y + dy) * gridW + (x + dx)];
            const diff = nVal - centerVal;
            const spatialW = dx === 0 && dy === 0 ? 1.0 : dx === 0 || dy === 0 ? 0.65 : 0.45;
            const rangeW = Math.exp(-(diff * diff) / sigmaRangeSq2);
            const w = spatialW * rangeW;
            wSum += w;
            valSum += nVal * w;
          }
        }
        denoised[centerIdx] = Math.round(valSum / Math.max(1e-6, wSum));
      }
    }
    return denoised;
  }

  private static buildEffectiveField(
    luma: number[],
    alpha: number[] | undefined,
    invert: boolean,
    preferAlphaSilhouette: boolean,
    gridW = 0,
    gridH = 0
  ): { field: number[]; minVal: number; maxVal: number } {
    const n = luma.length;
    const field = new Array<number>(n);

    let hasAlphaVariation = false;
    let minAlpha = 255;
    let maxAlpha = 0;
    if (Array.isArray(alpha) && alpha.length === n) {
      for (let i = 0; i < n; i++) {
        const a = alpha[i];
        if (a < minAlpha) minAlpha = a;
        if (a > maxAlpha) maxAlpha = a;
      }
      hasAlphaVariation = maxAlpha - minAlpha > 45 && minAlpha < 180;
    }

    let minOpaqueLuma = 255;
    let maxOpaqueLuma = 0;
    for (let i = 0; i < n; i++) {
      const a = alpha ? alpha[i] : 255;
      if (a > 40) {
        const l = luma[i];
        if (l < minOpaqueLuma) minOpaqueLuma = l;
        if (l > maxOpaqueLuma) maxOpaqueLuma = l;
      }
    }
    const opaqueLumaSpan = maxOpaqueLuma - minOpaqueLuma;
    const useAlphaPrimary =
      hasAlphaVariation && (preferAlphaSilhouette || opaqueLumaSpan < 25);

    const autoPolar =
      gridW > 4 && gridH > 4
        ? this.analyzeImageVisionProfile(luma, alpha, gridW, gridH).isDarkBackground
        : false;
    const effectiveInvert = autoPolar ? !invert : invert;

    let minVal = 255;
    let maxVal = 0;

    for (let i = 0; i < n; i++) {
      const a = alpha ? alpha[i] : 255;
      let val: number;
      if (useAlphaPrimary) {
        val = a;
      } else {
        const darkness = 255 - luma[i];
        val = hasAlphaVariation ? Math.round(darkness * (a / 255)) : darkness;
      }
      if (effectiveInvert) {
        val = 255 - val;
      }
      field[i] = val;
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
    }

    return { field, minVal, maxVal };
  }

  static computeOtsuThreshold(luma: number[], alpha?: number[]): number {
    const hist = new Array<number>(256).fill(0);
    let total = 0;
    for (let i = 0; i < luma.length; i++) {
      if (alpha && alpha[i] < 32) continue;
      const v = Math.max(0, Math.min(255, Math.round(luma[i])));
      hist[v]++;
      total++;
    }
    if (total < 16) return 128;

    let sumAll = 0;
    for (let t = 0; t < 256; t++) sumAll += t * hist[t];

    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let threshold = 128;

    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sumAll - sumB) / wF;
      const betweenVar = wB * wF * (mB - mF) * (mB - mF);
      if (betweenVar > maxVar) {
        maxVar = betweenVar;
        threshold = t;
      }
    }
    return Math.max(24, Math.min(232, Math.round(threshold)));
  }

  static sampleImageFileToTracerPayload(
    file: File,
    maxGrid = 220
  ): Promise<Record<string, any>> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) {
          reject(new Error('Empty image data URL'));
          return;
        }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onerror = () => reject(new Error('Failed to decode image'));
        img.onload = () => {
          const naturalW = img.naturalWidth || img.width || 200;
          const naturalH = img.naturalHeight || img.height || 200;
          const aspectRatio = naturalW / Math.max(1, naturalH);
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
            resolve({
              name: file.name,
              dataUrl,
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

          const visionAnalysis = this.analyzeImageVisionProfile(luma, alpha, gridW, gridH);

          let previewUrl = dataUrl;
          try {
            previewUrl = canvas.toDataURL('image/png');
          } catch {
            // Keep original dataUrl
          }

          resolve({
            name: file.name,
            dataUrl: previewUrl,
            naturalW,
            naturalH,
            aspectRatio,
            gridW,
            gridH,
            luma,
            alpha,
            otsuThreshold: visionAnalysis.otsuThreshold,
            visionProfile: visionAnalysis.visionProfile,
            visionProfileLabel: visionAnalysis.visionProfileLabel,
            isDarkBackground: visionAnalysis.isDarkBackground,
            recommendedMode: visionAnalysis.recommendedMode,
            updatedAt: Date.now(),
          });
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  private static applyContrastAndMorphology(
    baseField: number[],
    gridW: number,
    gridH: number,
    contrast: number,
    morphologyOffset: number
  ): { field: number[]; minVal: number; maxVal: number } {
    const n = gridW * gridH;
    let current = baseField.slice();

    if (Math.abs(contrast) > 0.5) {
      const c = Math.max(-90, Math.min(140, contrast * 1.35));
      const factor = (259 * (c + 255)) / (255 * (259 - c));
      for (let i = 0; i < n; i++) {
        current[i] = Math.max(0, Math.min(255, Math.round(factor * (current[i] - 128) + 128)));
      }
    }

    const steps = Math.min(2, Math.abs(Math.round(morphologyOffset)));
    if (steps > 0) {
      const isDilate = morphologyOffset > 0;
      for (let s = 0; s < steps; s++) {
        const next = current.slice();
        for (let y = 1; y < gridH - 1; y++) {
          for (let x = 1; x < gridW - 1; x++) {
            const idx = y * gridW + x;
            let best = current[idx];
            const n1 = current[idx - 1];
            const n2 = current[idx + 1];
            const n3 = current[idx - gridW];
            const n4 = current[idx + gridW];
            if (isDilate) {
              best = Math.max(best, n1, n2, n3, n4);
            } else {
              best = Math.min(best, n1, n2, n3, n4);
            }
            next[idx] = best;
          }
        }
        current = next;
      }
    }

    let minVal = 255;
    let maxVal = 0;
    for (let i = 0; i < n; i++) {
      if (current[i] < minVal) minVal = current[i];
      if (current[i] > maxVal) maxVal = current[i];
    }
    return { field: current, minVal, maxVal };
  }

  private static applyStencilBridges(
    field: number[],
    gridW: number,
    gridH: number
  ): number[] {
    const bridged = field.slice();
    const bridgeHalfWidthPx = Math.max(1, Math.round(Math.min(gridW, gridH) * 0.014));
    const numVerticalBridges = 2;
    for (let b = 1; b <= numVerticalBridges; b++) {
      const bx = Math.round((gridW * b) / (numVerticalBridges + 1));
      for (let y = 0; y < gridH; y++) {
        for (let dx = -bridgeHalfWidthPx; dx <= bridgeHalfWidthPx; dx++) {
          const x = bx + dx;
          if (x >= 0 && x < gridW) {
            bridged[y * gridW + x] = 0;
          }
        }
      }
    }
    return bridged;
  }

  private static computeSobelEdgeField(
    field: number[],
    gridW: number,
    gridH: number
  ): { field: number[]; minVal: number; maxVal: number } {
    const out = new Array<number>(gridW * gridH).fill(0);
    let minVal = 255;
    let maxVal = 0;
    const sample = (x: number, y: number): number => {
      const cx = Math.max(0, Math.min(gridW - 1, x));
      const cy = Math.max(0, Math.min(gridH - 1, y));
      return field[cy * gridW + cx];
    };
    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const gx =
          -sample(x - 1, y - 1) +
          sample(x + 1, y - 1) -
          2 * sample(x - 1, y) +
          2 * sample(x + 1, y) -
          sample(x - 1, y + 1) +
          sample(x + 1, y + 1);
        const gy =
          -sample(x - 1, y - 1) -
          2 * sample(x, y - 1) -
          sample(x + 1, y - 1) +
          sample(x - 1, y + 1) +
          2 * sample(x, y + 1) +
          sample(x + 1, y + 1);
        const mag = Math.min(255, Math.round(Math.hypot(gx, gy) * 0.45));
        out[y * gridW + x] = mag;
        if (mag < minVal) minVal = mag;
        if (mag > maxVal) maxVal = mag;
      }
    }
    return { field: out, minVal, maxVal };
  }

  private static loopsToCompoundPathD(
    loops: TracedContourLoop[],
    useBezier = true,
    tension = 0.2,
    preserveSharpCorners = true,
    cornerThresholdDeg = 85
  ): string {
    let d = '';
    const cosCornerLimit = Math.cos(((180 - cornerThresholdDeg) * Math.PI) / 180);

    const isSharpVertex = (
      prev: [number, number],
      curr: [number, number],
      next: [number, number]
    ): boolean => {
      const v1x = curr[0] - prev[0];
      const v1y = curr[1] - prev[1];
      const v2x = next[0] - curr[0];
      const v2y = next[1] - curr[1];
      const len1 = Math.hypot(v1x, v1y);
      const len2 = Math.hypot(v2x, v2y);
      if (len1 < 1e-4 || len2 < 1e-4) return false;
      const cosTheta = (v1x * v2x + v1y * v2y) / (len1 * len2);
      return cosTheta < cosCornerLimit;
    };

    for (const loop of loops) {
      const pts = loop.points;
      const n = pts.length;
      if (n < 3) continue;
      if (!useBezier || n < 4) {
        d += `M ${pts[0][0]} ${pts[0][1]}`;
        for (let i = 1; i < n; i++) {
          d += ` L ${pts[i][0]} ${pts[i][1]}`;
        }
        d += ' Z ';
        continue;
      }
      d += `M ${pts[0][0]} ${pts[0][1]}`;
      for (let i = 0; i < n; i++) {
        const p0 = pts[(i - 1 + n) % n];
        const p1 = pts[i];
        const p2 = pts[(i + 1) % n];
        const p3 = pts[(i + 2) % n];

        if (
          preserveSharpCorners &&
          (isSharpVertex(p0, p1, p2) || isSharpVertex(p1, p2, p3))
        ) {
          d += ` L ${p2[0]} ${p2[1]}`;
        } else {
          const cp1x = Number((p1[0] + (p2[0] - p0[0]) * tension).toFixed(2));
          const cp1y = Number((p1[1] + (p2[1] - p0[1]) * tension).toFixed(2));
          const cp2x = Number((p2[0] - (p3[0] - p1[0]) * tension).toFixed(2));
          const cp2y = Number((p2[1] - (p3[1] - p1[1]) * tension).toFixed(2));
          d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2[0]} ${p2[1]}`;
        }
      }
      d += ' Z ';
    }
    return d.trim();
  }

  static traceAlphaSilhouetteLoops(
    alphaField: number[],
    gridW: number,
    gridH: number,
    widthMm: number,
    heightMm: number
  ): [number, number][][] {
    const rawLoops = this.traceMarchingSquares(alphaField, gridW, gridH, 96, widthMm, heightMm, 1.2, 85);
    const { outerLoops } = this.classifyLoopsTopology(rawLoops);
    // Shift from centered [-w/2..w/2] to [0..w] for WaveHalftone coordinate frame
    return outerLoops.map((loop) =>
      loop.points.map((pt) => [
        Number((pt[0] + widthMm * 0.5).toFixed(2)),
        Number((pt[1] + heightMm * 0.5).toFixed(2)),
      ])
    );
  }

  private static applyUnsharpDetailBoost(
    field: number[],
    gridW: number,
    gridH: number,
    amount = 0.65
  ): number[] {
    if (amount <= 0.01) return field;
    const out = new Array<number>(gridW * gridH);
    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const idx = y * gridW + x;
        const c = field[idx];
        const l = field[y * gridW + Math.max(0, x - 1)];
        const r = field[y * gridW + Math.min(gridW - 1, x + 1)];
        const u = field[Math.max(0, y - 1) * gridW + x];
        const d = field[Math.min(gridH - 1, y + 1) * gridW + x];
        const mean = 0.2 * (c + l + r + u + d);
        out[idx] = Math.max(0, Math.min(255, Math.round(c + amount * (c - mean))));
      }
    }
    return out;
  }

  static generateTrace(params: Record<string, any>): EngineOutput {
    const mode = String(params.traceMode || 'Black & White (Potrace)');
    const rawThreshold = Math.max(20, Math.min(240, Number(params.threshold) || 128));
    const contrast = Number.isFinite(Number(params.contrast)) ? Number(params.contrast) : 15;
    const engravePitchMm = Math.max(1.2, Math.min(12, Number(params.engravePitchMm) || 2.8));
    const morphologyOffset = Number.isFinite(Number(params.morphologyOffset))
      ? Number(params.morphologyOffset)
      : 0;
    const cornerSharpness = Math.max(
      45,
      Math.min(135, Number(params.cornerSharpness) || 85)
    );
    const colorCount = Math.max(2, Math.min(8, Number(params.colorCount) || 4));
    const targetWidthMm = Math.max(30, Math.min(600, Number(params.width) || 180));
    const smoothing = Math.max(0, Math.min(3, Number(params.smoothing ?? 1)));
    const turdSize = Math.max(0, Math.min(50, Number(params.turdSize ?? 2)));
    const curveModeStr = String(params.curveMode || 'Smart Potrace Bezier');
    const useBezier = !curveModeStr.includes('Polylines');
    const preserveSharpCorners = curveModeStr.includes('Smart Potrace') || curveModeStr.includes('ذكية');
    const invert =
      params.invert === true || params.invert === 'نعم' || params.invert === 'true';
    const addFrame =
      params.addFrame === undefined
        ? false
        : params.addFrame !== false && params.addFrame !== 'لا' && params.addFrame !== 'false';

    const isAdvancedEngraveMode =
      mode.startsWith('Engrave Cross-Hatch') ||
      mode.startsWith('Halftone Laser Dots') ||
      mode.startsWith('FM Wave Scanlines') ||
      mode.startsWith('Dithered Stipple Engrave');

    const imgFile = params.imageFile;
    const hasPixelGrid =
      imgFile &&
      Array.isArray(imgFile.luma) &&
      Number(imgFile.gridW) > 4 &&
      Number(imgFile.gridH) > 4;

    if (hasPixelGrid) {
      const gridW = Number(imgFile.gridW);
      const gridH = Number(imgFile.gridH);
      const aspect = Math.max(0.2, Math.min(5, Number(imgFile.aspectRatio) || gridW / gridH));
      const widthMm = targetWidthMm;
      const heightMm = Math.max(20, Math.round((widthMm / aspect) * 10) / 10);
      const halfW = Number((widthMm / 2).toFixed(2));
      const halfH = Number((heightMm / 2).toFixed(2));

      const preferSilhouette =
        mode === 'Outline Cut Only' || mode === 'Stencil Laser Cut (Bridges)';
      const rawBase = this.buildEffectiveField(
        imgFile.luma as number[],
        imgFile.alpha as number[] | undefined,
        invert,
        preferSilhouette,
        gridW,
        gridH
      );
      const denoisedField = this.applyAdaptiveLocalAndBilateralFilter(
        rawBase.field,
        gridW,
        gridH,
        mode === 'Multi-Layer 3D Colors' || isAdvancedEngraveMode ? 0.2 : 0.26
      );
      const unsharpedField = isAdvancedEngraveMode
        ? this.applyUnsharpDetailBoost(denoisedField, gridW, gridH, 0.72)
        : denoisedField;
      const enhancedBase = this.applyContrastAndMorphology(
        unsharpedField,
        gridW,
        gridH,
        contrast,
        morphologyOffset
      );
      const activeFieldObj =
        mode === 'Edges / Line Art (Sobel)'
          ? this.computeSobelEdgeField(enhancedBase.field, gridW, gridH)
          : mode === 'Stencil Laser Cut (Bridges)'
          ? {
              ...enhancedBase,
              field: this.applyStencilBridges(enhancedBase.field, gridW, gridH),
            }
          : enhancedBase;

      const { field, minVal, maxVal } = activeFieldObj;

      const cellAreaMm2 = (widthMm / gridW) * (heightMm / gridH);
      const minSpeckleAreaMm2 = turdSize * cellAreaMm2 * 0.65;
      const filterLoopsBySpeckle = (rawLoops: TracedContourLoop[]): TracedContourLoop[] => {
        if (turdSize <= 0 || rawLoops.length <= 1) return rawLoops;
        const filtered = rawLoops.filter((l, idx) => idx === 0 || l.absAreaMm2 >= minSpeckleAreaMm2);
        return filtered.length > 0 ? filtered : rawLoops.slice(0, 1);
      };

      const dxfPaths: DXFPath[] = [];
      let svgElements = '';
      let totalLengthMm = 0;
      let totalContoursCount = 0;

      if (addFrame) {
        const framePad = 4;
        const fw = Number((widthMm + framePad * 2).toFixed(2));
        const fh = Number((heightMm + framePad * 2).toFixed(2));
        const fx = Number((-fw / 2).toFixed(2));
        const fy = Number((-fh / 2).toFixed(2));
        svgElements += `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" rx="4" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
        dxfPaths.push({
          layer: 'CUT',
          points: [
            [fx, fy],
            [fx + fw, fy],
            [fx + fw, fy + fh],
            [fx, fy + fh],
          ],
          closed: true,
        });
        totalLengthMm += (fw + fh) * 2;
        totalContoursCount += 1;
      }

      const resolveIsoFromThreshold = (userThreshold: number): number => {
        const desiredIso = 255 - userThreshold;
        if (maxVal - minVal < 8) return 128;
        if (desiredIso <= minVal + 2 || desiredIso >= maxVal - 2) {
          const norm = (240 - userThreshold) / 220;
          return minVal + Math.max(0.08, Math.min(0.92, norm)) * (maxVal - minVal);
        }
        return desiredIso;
      };

      // Sub-pixel bilinear darkness sampler in centered mm coordinates [-halfW..halfW, -halfH..halfH]
      const sampleNormalizedDarknessMm = (xMm: number, yMm: number): number => {
        const u = xMm / widthMm + 0.5;
        const v = yMm / heightMm + 0.5;
        if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
        const fx = Math.max(0, Math.min(gridW - 1.001, u * (gridW - 1)));
        const fy = Math.max(0, Math.min(gridH - 1.001, v * (gridH - 1)));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const x1 = Math.min(gridW - 1, x0 + 1);
        const y1 = Math.min(gridH - 1, y0 + 1);
        const tx = fx - x0;
        const ty = fy - y0;

        const val =
          (1 - tx) * (1 - ty) * field[y0 * gridW + x0] +
          tx * (1 - ty) * field[y0 * gridW + x1] +
          (1 - tx) * ty * field[y1 * gridW + x0] +
          tx * ty * field[y1 * gridW + x1];
        const span = Math.max(12, maxVal - minVal);
        return Math.max(0, Math.min(1, (val - minVal) / span));
      };

      if (mode === 'Multi-Layer 3D Colors') {
        const span = Math.max(20, maxVal - minVal);
        const layerPalette: Array<{ stroke: string; layer: 'CUT' | 'SCORE' | 'ENGRAVE' }> = [
          { stroke: '#ef4444', layer: 'CUT' },
          { stroke: '#22c55e', layer: 'SCORE' },
          { stroke: '#3b82f6', layer: 'ENGRAVE' },
          { stroke: '#f59e0b', layer: 'SCORE' },
          { stroke: '#a855f7', layer: 'ENGRAVE' },
          { stroke: '#06b6d4', layer: 'ENGRAVE' },
          { stroke: '#ec4899', layer: 'SCORE' },
          { stroke: '#84cc16', layer: 'ENGRAVE' },
        ];
        const bias = (128 - rawThreshold) * 0.25;

        for (let c = 0; c < colorCount; c++) {
          const frac = (c + 1) / (colorCount + 1);
          const iso = Math.max(
            minVal + 2,
            Math.min(maxVal - 2, minVal + frac * span + bias)
          );
          const loops = filterLoopsBySpeckle(
            this.traceMarchingSquares(
              field,
              gridW,
              gridH,
              iso,
              widthMm,
              heightMm,
              smoothing,
              cornerSharpness
            )
          );
          if (loops.length === 0) continue;

          const style = layerPalette[c % layerPalette.length];
          const compoundD = this.loopsToCompoundPathD(
            loops,
            useBezier,
            0.2,
            preserveSharpCorners,
            cornerSharpness
          );
          if (compoundD) {
            svgElements += `<path d="${compoundD}" fill="${style.stroke}" fill-opacity="0.06" fill-rule="evenodd" stroke="${style.stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${style.layer}" />\n`;
          }
          for (const loop of loops) {
            dxfPaths.push({
              layer: style.layer,
              points: loop.points,
              closed: true,
            });
            totalLengthMm += loop.perimeterMm;
            totalContoursCount += 1;
          }
        }
      } else if (
        mode === 'Outline Cut Only' ||
        mode === 'Stencil Laser Cut (Bridges)'
      ) {
        const iso = resolveIsoFromThreshold(rawThreshold);
        const potraceThreshold = Math.max(1, Math.min(254, Math.round(255 - iso)));
        const potraceLuma = field.map((v) => Math.max(0, Math.min(255, Math.round(255 - v))));
        const potraceEngine = getRegisteredPotraceEngine();
        const potraceRes =
          mode === 'Outline Cut Only' && useBezier && potraceEngine
            ? potraceEngine.traceLuminanceGrid(potraceLuma, gridW, gridH, {
                threshold: potraceThreshold,
                turdSize,
                alphaMax: Math.max(0.4, Math.min(1.34, (cornerSharpness / 85) * 1.0)),
                optCurve: true,
                optTolerance: Math.max(0.08, Math.min(0.6, 0.15 + smoothing * 0.12)),
                blackOnWhite: true,
                widthMm,
                heightMm,
              })
            : null;

        if (potraceRes && potraceRes.outerPaths.length > 0) {
          svgElements += `<path d="${potraceRes.compoundOuterD}" fill="#ef4444" fill-opacity="0.05" fill-rule="evenodd" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" data-engine="potrace" />\n`;
          for (const p of potraceRes.outerPaths) {
            dxfPaths.push({
              layer: 'CUT',
              points: p.polylinePointsMm,
              closed: true,
            });
            totalLengthMm += p.perimeterMm;
            totalContoursCount += 1;
          }
        } else {
          const allLoops = filterLoopsBySpeckle(
            this.traceMarchingSquares(
              field,
              gridW,
              gridH,
              iso,
              widthMm,
              heightMm,
              smoothing,
              cornerSharpness
            )
          );
          const { outerLoops } = this.classifyLoopsTopology(allLoops);
          const finalLoops =
            mode === 'Stencil Laser Cut (Bridges)'
              ? allLoops
              : outerLoops;
          const compoundD = this.loopsToCompoundPathD(
            finalLoops,
            useBezier,
            0.2,
            preserveSharpCorners,
            cornerSharpness
          );
          if (compoundD) {
            svgElements += `<path d="${compoundD}" fill="#ef4444" fill-opacity="0.05" fill-rule="evenodd" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
          }
          for (const loop of finalLoops) {
            dxfPaths.push({
              layer: 'CUT',
              points: loop.points,
              closed: true,
            });
            totalLengthMm += loop.perimeterMm;
            totalContoursCount += 1;
          }
        }
      } else {
        const iso = resolveIsoFromThreshold(rawThreshold);
        const potraceThreshold = Math.max(1, Math.min(254, Math.round(255 - iso)));
        const potraceLuma = field.map((v) => Math.max(0, Math.min(255, Math.round(255 - v))));
        const potraceEngine = getRegisteredPotraceEngine();
        const potraceRes =
          (mode === 'Black & White (Potrace)' || isAdvancedEngraveMode) && useBezier && potraceEngine
            ? potraceEngine.traceLuminanceGrid(potraceLuma, gridW, gridH, {
                threshold: potraceThreshold,
                turdSize,
                alphaMax: Math.max(0.4, Math.min(1.34, (cornerSharpness / 85) * 1.0)),
                optCurve: true,
                optTolerance: Math.max(0.08, Math.min(0.6, 0.15 + smoothing * 0.12)),
                blackOnWhite: true,
                widthMm,
                heightMm,
              })
            : null;

        if (potraceRes && potraceRes.allPaths.length > 0) {
          if (potraceRes.compoundOuterD) {
            svgElements += `<path d="${potraceRes.compoundOuterD}" fill="#3b82f6" fill-opacity="0.06" fill-rule="evenodd" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" data-engine="potrace" />\n`;
          }
          for (const outerP of potraceRes.outerPaths) {
            dxfPaths.push({
              layer: 'CUT',
              points: outerP.polylinePointsMm,
              closed: true,
            });
            totalLengthMm += outerP.perimeterMm;
            totalContoursCount += 1;
          }
          if (potraceRes.compoundInnerD) {
            const innerLayer = isAdvancedEngraveMode ? 'SCORE' : 'ENGRAVE';
            const innerColor = isAdvancedEngraveMode ? '#22c55e' : '#3b82f6';
            svgElements += `<path d="${potraceRes.compoundInnerD}" fill="none" stroke="${innerColor}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${innerLayer}" data-engine="potrace" />\n`;
            for (const innerP of potraceRes.innerPaths) {
              dxfPaths.push({
                layer: innerLayer,
                points: innerP.polylinePointsMm,
                closed: true,
              });
              totalLengthMm += innerP.perimeterMm;
              totalContoursCount += 1;
            }
          }
        } else {
          const loops = filterLoopsBySpeckle(
            this.traceMarchingSquares(
              field,
              gridW,
              gridH,
              iso,
              widthMm,
              heightMm,
              smoothing,
              cornerSharpness
            )
          );
          if (loops.length > 0) {
            const { outerLoops, innerLoops } = this.classifyLoopsTopology(loops);
            const outerD = this.loopsToCompoundPathD(
              outerLoops,
              useBezier,
              0.2,
              preserveSharpCorners,
              cornerSharpness
            );
            if (outerD) {
              svgElements += `<path d="${outerD}" fill="#3b82f6" fill-opacity="0.06" fill-rule="evenodd" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
            }
            for (const outerLoop of outerLoops) {
              dxfPaths.push({
                layer: 'CUT',
                points: outerLoop.points,
                closed: true,
              });
              totalLengthMm += outerLoop.perimeterMm;
              totalContoursCount += 1;
            }

            if (innerLoops.length > 0) {
              const innerD = this.loopsToCompoundPathD(
                innerLoops,
                useBezier,
                0.2,
                preserveSharpCorners,
                cornerSharpness
              );
              const innerLayer = isAdvancedEngraveMode ? 'SCORE' : 'ENGRAVE';
              const innerColor = isAdvancedEngraveMode ? '#22c55e' : '#3b82f6';
              if (innerD) {
                svgElements += `<path d="${innerD}" fill="none" stroke="${innerColor}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${innerLayer}" />\n`;
              }
              for (const loop of innerLoops) {
                dxfPaths.push({
                  layer: innerLayer,
                  points: loop.points,
                  closed: true,
                });
                totalLengthMm += loop.perimeterMm;
                totalContoursCount += 1;
              }
            }
          }
        }

        // Advanced Laser Engraving & Halftone Fill Generators
        const normIso = Math.max(0.12, Math.min(0.88, (iso - minVal) / Math.max(12, maxVal - minVal)));

        if (mode.startsWith('Engrave Cross-Hatch')) {
          // 4-Tier Multi-Angle Guilloche Tonal Cross-Hatching (45°, 135°, 0°, 90°) with Boustrophedon traversal
          let hatchD = '';
          const basePitch = Math.max(1.2, engravePitchMm);
          const hatchTiers: Array<{ angleDeg: number; minDarkness: number; pitchScale: number }> = [
            { angleDeg: 45, minDarkness: Math.max(0.14, normIso * 0.45), pitchScale: 1.15 },
            { angleDeg: 135, minDarkness: Math.max(0.32, normIso * 0.78), pitchScale: 1.05 },
            { angleDeg: 0, minDarkness: Math.max(0.52, normIso * 1.05), pitchScale: 0.92 },
            { angleDeg: 90, minDarkness: Math.max(0.74, normIso * 1.32), pitchScale: 0.92 },
          ];
          const diagR = Math.hypot(halfW, halfH);

          for (const tier of hatchTiers) {
            const pitch = basePitch * tier.pitchScale;
            const rad = (tier.angleDeg * Math.PI) / 180;
            const cosA = Math.cos(rad);
            const sinA = Math.sin(rad);
            const nx = -sinA;
            const ny = cosA;
            const sampleStep = Math.max(0.55, pitch * 0.35);

            let lineIdx = 0;
            for (let offset = -diagR; offset <= diagR; offset += pitch) {
              const isRev = lineIdx % 2 === 1;
              lineIdx++;
              const ox = nx * offset;
              const oy = ny * offset;

              let inRun = false;
              let runStart: [number, number] = [0, 0];
              let runEnd: [number, number] = [0, 0];

              const numSteps = Math.ceil((diagR * 2) / sampleStep);
              for (let s = 0; s <= numSteps; s++) {
                const idx = isRev ? numSteps - s : s;
                const tPos = -diagR + idx * sampleStep;
                const px = ox + cosA * tPos;
                const py = oy + sinA * tPos;

                const inBox =
                  px >= -halfW + 1 &&
                  px <= halfW - 1 &&
                  py >= -halfH + 1 &&
                  py <= halfH - 1;
                const dark = inBox ? sampleNormalizedDarknessMm(px, py) : 0;
                const isDark = inBox && dark >= tier.minDarkness;

                if (isDark && !inRun) {
                  inRun = true;
                  runStart = [Number(px.toFixed(2)), Number(py.toFixed(2))];
                  runEnd = runStart;
                } else if (isDark && inRun) {
                  runEnd = [Number(px.toFixed(2)), Number(py.toFixed(2))];
                } else if (!isDark && inRun) {
                  inRun = false;
                  const segL = Math.hypot(runEnd[0] - runStart[0], runEnd[1] - runStart[1]);
                  if (segL >= Math.max(0.85, pitch * 0.4)) {
                    hatchD += `M ${runStart[0]} ${runStart[1]} L ${runEnd[0]} ${runEnd[1]} `;
                    dxfPaths.push({
                      layer: 'ENGRAVE',
                      points: [runStart, runEnd],
                      closed: false,
                    });
                    totalLengthMm += segL;
                    totalContoursCount += 1;
                  }
                }
              }
              if (inRun) {
                const segL = Math.hypot(runEnd[0] - runStart[0], runEnd[1] - runStart[1]);
                if (segL >= Math.max(0.85, pitch * 0.4)) {
                  hatchD += `M ${runStart[0]} ${runStart[1]} L ${runEnd[0]} ${runEnd[1]} `;
                  dxfPaths.push({
                    layer: 'ENGRAVE',
                    points: [runStart, runEnd],
                    closed: false,
                  });
                  totalLengthMm += segL;
                  totalContoursCount += 1;
                }
              }
            }
          }
          if (hatchD) {
            svgElements += `<path d="${hatchD.trim()}" fill="none" stroke="#f59e0b" stroke-width="0.28" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          }
        } else if (mode.startsWith('Halftone Laser Dots')) {
          // Hexagonal Area-Proportional AM Halftone Dots clipped inside the silhouette
          const pitchX = Math.max(1.5, engravePitchMm);
          const pitchY = pitchX * 0.8660254;
          const maxDotR = pitchX * 0.47;
          const minTone = Math.max(0.08, normIso * 0.35);
          let halftoneCirclesSvg = '';
          let rowIdx = 0;

          for (let y = -halfH + pitchY; y <= halfH - pitchY; y += pitchY) {
            const isOdd = rowIdx % 2 === 1;
            const xShift = isOdd ? pitchX * 0.5 : 0;
            const rowCenters: number[] = [];
            for (let x = -halfW + pitchX + xShift; x <= halfW - pitchX; x += pitchX) {
              rowCenters.push(x);
            }
            if (isOdd) rowCenters.reverse();
            rowIdx++;

            for (const x of rowCenters) {
              const dark = sampleNormalizedDarknessMm(x, y);
              if (dark < minTone) continue;
              const effDark = Math.min(1, (dark - minTone) / Math.max(0.15, 1 - minTone));
              const r = Number((Math.sqrt(effDark) * maxDotR).toFixed(2));
              if (r < 0.22) continue;

              const cx = Number(x.toFixed(2));
              const cy = Number(y.toFixed(2));
              halftoneCirclesSvg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#3b82f6" stroke-width="0.32" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
              const pts: [number, number][] = [];
              const segs = r > 1.8 ? 14 : 10;
              for (let k = 0; k < segs; k++) {
                const a = (k / segs) * Math.PI * 2;
                pts.push([
                  Number((cx + r * Math.cos(a)).toFixed(2)),
                  Number((cy + r * Math.sin(a)).toFixed(2)),
                ]);
              }
              dxfPaths.push({ layer: 'ENGRAVE', points: pts, closed: true });
              totalLengthMm += 2 * Math.PI * r;
              totalContoursCount += 1;
            }
          }
          svgElements += halftoneCirclesSvg;
        } else if (mode.startsWith('FM Wave Scanlines')) {
          // Continuous Boustrophedon FM/AM Sinusoidal Wave Engraving Scanlines
          const pitchY = Math.max(1.4, engravePitchMm);
          const maxAmp = pitchY * 0.46;
          const stepX = Math.max(0.45, Math.min(1.0, pitchY * 0.24));
          const minTone = Math.max(0.06, normIso * 0.3);
          let wavePathD = '';
          let rowIdx = 0;

          for (let y0 = -halfH + pitchY; y0 <= halfH - pitchY; y0 += pitchY) {
            const isRev = rowIdx % 2 === 1;
            rowIdx++;
            let phase = 0;
            let currentSeg: [number, number][] = [];
            const numSteps = Math.max(12, Math.floor((widthMm - pitchY * 2) / stepX));

            for (let s = 0; s <= numSteps; s++) {
              const idx = isRev ? numSteps - s : s;
              const x = -halfW + pitchY + (idx / numSteps) * (widthMm - pitchY * 2);
              const dark = sampleNormalizedDarknessMm(x, y0);

              if (dark < minTone) {
                if (currentSeg.length >= 2) {
                  dxfPaths.push({ layer: 'ENGRAVE', points: currentSeg, closed: false });
                  let d = `M ${currentSeg[0][0]} ${currentSeg[0][1]}`;
                  for (let k = 1; k < currentSeg.length; k++) {
                    d += ` L ${currentSeg[k][0]} ${currentSeg[k][1]}`;
                  }
                  wavePathD += `${d} `;
                  totalContoursCount += 1;
                }
                currentSeg = [];
                continue;
              }

              const eff = Math.min(1, (dark - minTone) / Math.max(0.15, 1 - minTone));
              const omega = (1.15 + eff * 2.8) * ((Math.PI * 2) / Math.max(2.0, pitchY * 1.1));
              phase += omega * stepX * (isRev ? -1 : 1);
              const amp = Math.pow(eff, 0.85) * maxAmp;
              const pt: [number, number] = [
                Number(x.toFixed(2)),
                Number((y0 + amp * Math.sin(phase)).toFixed(2)),
              ];
              if (currentSeg.length > 0) {
                const prev = currentSeg[currentSeg.length - 1];
                totalLengthMm += Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
              }
              currentSeg.push(pt);
            }

            if (currentSeg.length >= 2) {
              dxfPaths.push({ layer: 'ENGRAVE', points: currentSeg, closed: false });
              let d = `M ${currentSeg[0][0]} ${currentSeg[0][1]}`;
              for (let k = 1; k < currentSeg.length; k++) {
                d += ` L ${currentSeg[k][0]} ${currentSeg[k][1]}`;
              }
              wavePathD += `${d} `;
              totalContoursCount += 1;
            }
          }
          if (wavePathD) {
            svgElements += `<path d="${wavePathD.trim()}" fill="none" stroke="#3b82f6" stroke-width="0.32" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          }
        } else if (mode.startsWith('Dithered Stipple Engrave')) {
          // 2D Serpentine Floyd-Steinberg Error-Diffusion Stipple & Micro-Dash Laser Engraving
          const pitchMm = Math.max(1.1, engravePitchMm * 0.68);
          const cols = Math.max(24, Math.min(220, Math.round(widthMm / pitchMm)));
          const rows = Math.max(24, Math.min(220, Math.round(heightMm / pitchMm)));
          const cellW = widthMm / cols;
          const cellH = heightMm / rows;
          const buf = new Float32Array(cols * rows);

          for (let r = 0; r < rows; r++) {
            const yMm = -halfH + (r + 0.5) * cellH;
            for (let c = 0; c < cols; c++) {
              const xMm = -halfW + (c + 0.5) * cellW;
              buf[r * cols + c] = sampleNormalizedDarknessMm(xMm, yMm);
            }
          }

          const ditherThresh = Math.max(0.22, Math.min(0.78, normIso));
          let stipplePathD = '';

          for (let r = 0; r < rows; r++) {
            const isSerpentineRev = r % 2 === 1;
            const yMm = Number((-halfH + (r + 0.5) * cellH).toFixed(2));
            let inDash = false;
            let dashStartX = 0;
            let dashLastX = 0;

            for (let step = 0; step < cols; step++) {
              const c = isSerpentineRev ? cols - 1 - step : step;
              const idx = r * cols + c;
              const oldVal = buf[idx];
              const newVal = oldVal >= ditherThresh ? 1 : 0;
              const err = (oldVal - newVal) * 0.92;
              buf[idx] = newVal;

              const dir = isSerpentineRev ? -1 : 1;
              if (c + dir >= 0 && c + dir < cols) {
                buf[r * cols + (c + dir)] += err * (7 / 16);
              }
              if (r + 1 < rows) {
                if (c - dir >= 0 && c - dir < cols) {
                  buf[(r + 1) * cols + (c - dir)] += err * (3 / 16);
                }
                buf[(r + 1) * cols + c] += err * (5 / 16);
                if (c + dir >= 0 && c + dir < cols) {
                  buf[(r + 1) * cols + (c + dir)] += err * (1 / 16);
                }
              }

              const xMm = Number((-halfW + (c + 0.5) * cellW).toFixed(2));
              if (newVal === 1) {
                if (!inDash) {
                  inDash = true;
                  dashStartX = xMm;
                  dashLastX = xMm;
                } else {
                  dashLastX = xMm;
                }
              }

              if ((newVal === 0 || step === cols - 1) && inDash) {
                inDash = false;
                const halfPulse = Number((cellW * 0.36).toFixed(2));
                const xA =
                  dashStartX === dashLastX
                    ? Number((dashStartX - halfPulse).toFixed(2))
                    : dashStartX;
                const xB =
                  dashStartX === dashLastX
                    ? Number((dashLastX + halfPulse).toFixed(2))
                    : dashLastX;
                stipplePathD += `M ${xA} ${yMm} L ${xB} ${yMm} `;
                dxfPaths.push({
                  layer: 'ENGRAVE',
                  points: [
                    [xA, yMm],
                    [xB, yMm],
                  ],
                  closed: false,
                });
                totalLengthMm += Math.abs(xB - xA);
                totalContoursCount += 1;
              }
            }
          }

          if (stipplePathD) {
            svgElements += `<path d="${stipplePathD.trim()}" fill="none" stroke="#f59e0b" stroke-width="0.32" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          }
        }
      }

      const padView = addFrame ? 10 : 4;
      const vbX = Number((-halfW - padView).toFixed(2));
      const vbY = Number((-halfH - padView).toFixed(2));
      const vbW = Number((widthMm + padView * 2).toFixed(2));
      const vbH = Number((heightMm + padView * 2).toFixed(2));

      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${vbW}mm" height="${vbH}mm">\n${svgElements}</svg>`,
        dxf: convertPathsToDXF(dxfPaths),
        widthMm: addFrame ? widthMm + 8 : widthMm,
        heightMm: addFrame ? heightMm + 8 : heightMm,
        partsCount: Math.max(1, totalContoursCount),
        cutPathLengthMm: Math.max(10, Math.round(totalLengthMm)),
      };
    }

    // Default interactive parametric sample emblem when no image file has been uploaded yet
    const sampleSize = targetWidthMm;
    const half = sampleSize / 2;
    const scaleRatio = sampleSize / 180;
    const dxfPaths: DXFPath[] = [];
    let svgBody = '';
    let pathLen = 0;

    if (addFrame) {
      const r = Number((half - 4).toFixed(2));
      svgBody += `<rect x="${-r}" y="${-r}" width="${r * 2}" height="${r * 2}" rx="${(10 * scaleRatio).toFixed(1)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
      dxfPaths.push({
        layer: 'CUT',
        points: [
          [-r, -r],
          [r, -r],
          [r, r],
          [-r, r],
        ],
        closed: true,
      });
      pathLen += r * 8;
    }

    const starPointsCount = Math.max(6, Math.min(16, Math.round(rawThreshold / 16)));
    const rings = mode === 'Multi-Layer 3D Colors' ? colorCount : mode === 'Outline Cut Only' ? 1 : 2;
    const layerColors: Array<{ stroke: string; layer: 'CUT' | 'SCORE' | 'ENGRAVE' }> = [
      { stroke: '#ef4444', layer: 'CUT' },
      { stroke: '#3b82f6', layer: 'ENGRAVE' },
      { stroke: '#22c55e', layer: 'SCORE' },
      { stroke: '#f59e0b', layer: 'SCORE' },
    ];

    for (let ringIdx = 0; ringIdx < rings; ringIdx++) {
      const outerR = (half * 0.72) * (1 - ringIdx * (0.65 / Math.max(1, rings)));
      const innerR = outerR * (invert ? 0.82 : 0.56);
      const pts: [number, number][] = [];
      const totalVerts = starPointsCount * 2;
      for (let i = 0; i < totalVerts; i++) {
        const angle = (i / totalVerts) * Math.PI * 2 - Math.PI / 2;
        const rad = i % 2 === 0 ? outerR : innerR;
        pts.push([
          Number((rad * Math.cos(angle)).toFixed(2)),
          Number((rad * Math.sin(angle)).toFixed(2)),
        ]);
      }
      const smoothed = smoothing > 0 ? this.smoothClosedChaikin(pts, smoothing) : pts;
      const style = layerColors[ringIdx % layerColors.length];
      const d = this.loopsToCompoundPathD([
        { points: smoothed, areaMm2: 100, absAreaMm2: 100, perimeterMm: 100 },
      ]);
      svgBody += `<path d="${d}" fill="none" stroke="${style.stroke}" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="${style.layer}" />\n`;
      dxfPaths.push({
        layer: style.layer,
        points: smoothed,
        closed: true,
      });
      pathLen += outerR * Math.PI * 2;
    }

    // Preview of selected advanced engraving mode on the sample emblem
    if (isAdvancedEngraveMode) {
      const previewR = half * 0.42;
      const pitch = Math.max(2.0, engravePitchMm);
      let engravePreviewD = '';
      for (let y = -previewR; y <= previewR; y += pitch) {
        const chord = Math.sqrt(Math.max(0, previewR * previewR - y * y));
        if (chord < 2) continue;
        if (mode.startsWith('FM Wave Scanlines')) {
          const steps = Math.max(10, Math.floor((chord * 2) / 1.2));
          for (let s = 0; s <= steps; s++) {
            const x = -chord + (s / steps) * (chord * 2);
            const wy = y + Math.sin(x * 0.45) * (pitch * 0.35);
            engravePreviewD += `${s === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${wy.toFixed(2)} `;
          }
        } else {
          engravePreviewD += `M ${(-chord).toFixed(2)} ${y.toFixed(2)} L ${chord.toFixed(2)} ${y.toFixed(2)} `;
        }
      }
      if (engravePreviewD) {
        svgBody += `<path d="${engravePreviewD.trim()}" fill="none" stroke="#f59e0b" stroke-width="0.3" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
      }
    }

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-half} ${-half} ${sampleSize} ${sampleSize}" width="${sampleSize}mm" height="${sampleSize}mm">\n${svgBody}</svg>`,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: sampleSize,
      heightMm: sampleSize,
      partsCount: dxfPaths.length,
      cutPathLengthMm: Math.round(pathLen),
    };
  }
}

