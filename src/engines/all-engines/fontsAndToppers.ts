/**
 * Axis Lab Pro — Arabic Typography Auto-Scaler, Toppers, Hoops, Outlines & Dogbone Fillets
 */
import type opentype from 'opentype.js';
import { convertPathsToDXF, type EngineOutput } from './dxfEngine';
import { BoxMakerEngine } from './boxesAndJoinery';
import { ImageToVectorEngine } from './imageToVectorEngine';

export interface ResolvedArabicFontSpec {
  familyCss: string;
  familyName: string;
  weight: string;
  style: 'normal' | 'italic';
  googleFamilyParam: string;
  category: 'ruqaa' | 'kufi' | 'hand' | 'decorative' | 'naskh' | 'modern' | 'script' | 'serif' | 'stencil';
  supportsArabic?: boolean;
}

export interface FontAutoScalerInput {
  text: string;
  fontOption: string;
  requestedFontSizeMm: number;
  shapeType: string;
  widthMm: number;
  heightMm: number;
  offsetMm?: number;
  holeRadiusMm?: number;
  hoopThicknessMm?: number;
  wordSpacingMm?: number;
  autoScaleMode?: string;
}

export interface FontAutoScalerResult {
  maxAllowableFontSizeMm: number;
  effectiveFontSizeMm: number;
  requestedFontSizeMm: number;
  isClamped: boolean;
  isMaximized: boolean;
  scaleRatio: number;
  safeWidthMm: number;
  safeHeightMm: number;
  centerYOffsetMm: number;
  effectiveGlyphCount: number;
  estimatedTextWidthMm: number;
  estimatedTextHeightMm: number;
  limitingAxis: 'width' | 'height' | 'ellipse-chord';
  utilizationPercent: number;
}

export interface TracedArabicVectorResult {
  svgPathD: string;
  dxfPolylines: [number, number][][];
  fittedFontSizeMm: number;
  maxAllowableFontSizeMm: number;
  inkWidthMm: number;
  inkHeightMm: number;
}

const arabicVectorCache = new Map<string, TracedArabicVectorResult>();
const fontMetricRatioCache = new Map<string, { kw: number; kh: number }>();

/**
 * FontAutoScaler Utility — موازن مقاس الخط الذكي
 * يحسب الحد الأقصى المسموح لمقاس الخط هندسياً بناءً على أبعاد الشكل، انحناء الحواف، ثقوب التعليق، وطول النص ونوع الخط
 */
export class FontAutoScaler {
  static normalizeShapeKind(
    rawShape: string
  ): 'oval' | 'circle' | 'roundRect' | 'hexagon' | 'contour' | 'hoop' | 'rectangle' | 'none' {
    const s = String(rawShape || 'oval').toLowerCase();
    if (s.includes('hoop') || s.includes('طوق')) return 'hoop';
    if (s.includes('دائري') || s === 'circle') return 'circle';
    if (s.includes('بيضاوي') || s === 'oval') return 'oval';
    if (s.includes('سداسي') || s.includes('hexagon')) return 'hexagon';
    if (s.includes('مستطيل ناعم') || s === 'roundrect') return 'roundRect';
    if (s.includes('أوفسيت حر') || s.includes('contour')) return 'contour';
    if (s === 'none') return 'none';
    return 'rectangle';
  }

  /**
   * حساب عدد المحارف البصري الفعلي (مع استبعاد التشكيل والحركات الصفرية وحساب المد والاتصال العربي)
   */
  static computeEffectiveGlyphLength(rawText: string): number {
    const clean = String(rawText || '')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .trim();
    if (!clean) return 1;
    let count = 0;
    for (const ch of clean) {
      if (ch === ' ') count += 0.42;
      else if (ch === 'ـ') count += 0.65;
      else if ('إأآا1!|lI'.includes(ch)) count += 0.58;
      else if ('سشصضطظكقفقكلمنهويىعغحجخ'.includes(ch)) count += 0.92;
      else count += 0.85;
    }
    return Math.max(1, Number(count.toFixed(2)));
  }

  /**
   * قياس معاملات العرض والارتفاع لكل وحدة حجم خط (kw, kh) عبر الـ Canvas أو المعاملات الهندسية للخط
   */
  static measureUnitFontRatios(
    text: string,
    fontOption: string,
    wordSpacingMm: number = 4
  ): { kw: number; kh: number } {
    const cleanText = String(text || '').trim() || 'أكسيس لاب';
    const spec = TopperAndHoopEngine.resolveFontSpec(fontOption);
    const isPureLtr = !/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(cleanText);
    const glyphLen = this.computeEffectiveGlyphLength(cleanText);
    const words = cleanText.split(/\s+/).filter(Boolean);
    const wordGapCount = Math.max(0, words.length - 1);
    const extraGapRatio = wordGapCount * Math.max(0.18, wordSpacingMm / 36);
    const cacheKey = `${cleanText}|${spec.familyName}|${spec.weight}|${spec.style}|${wordSpacingMm.toFixed(1)}`;
    let isFontLoaded = false;
    if (typeof document !== 'undefined') {
      ensureGoogleFontStylesheet(spec.googleFamilyParam);
      if ('fonts' in document) {
        try {
          isFontLoaded = document.fonts.check(`${spec.style} ${spec.weight} 36px ${spec.familyCss}`, cleanText);
        } catch {
          isFontLoaded = false;
        }
      }
    }
    if (isFontLoaded) {
      const cached = fontMetricRatioCache.get(cacheKey);
      if (cached) return cached;
    }

    const categoryWidthFactor: Record<ResolvedArabicFontSpec['category'], number> = {
      ruqaa: 0.56,
      kufi: 0.64,
      hand: 0.6,
      decorative: 0.63,
      naskh: 0.57,
      modern: 0.61,
      script: 0.54,
      serif: 0.62,
      stencil: 0.66,
    };
    const categoryHeightFactor: Record<ResolvedArabicFontSpec['category'], number> = {
      ruqaa: 1.1,
      kufi: 0.96,
      hand: 1.06,
      decorative: 1.04,
      naskh: 1.14,
      modern: 0.98,
      script: 1.16,
      serif: 1.02,
      stencil: 0.96,
    };

    let kw = Math.max(0.85, glyphLen * categoryWidthFactor[spec.category] + extraGapRatio);
    let kh = categoryHeightFactor[spec.category];

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const refPx = 100;
        ctx.direction = isPureLtr ? 'ltr' : 'rtl';
        ctx.font = `${spec.style} ${spec.weight} ${refPx}px ${spec.familyCss}`;
        let totalWordsInkPx = 0;
        let maxWordHeightPx = refPx * kh;
        for (const w of words.length > 0 ? words : [cleanText]) {
          const m = ctx.measureText(w);
          const wSpan =
            m.actualBoundingBoxLeft !== undefined && m.actualBoundingBoxRight !== undefined
              ? Math.max(m.width, Math.abs(m.actualBoundingBoxLeft) + Math.abs(m.actualBoundingBoxRight))
              : m.width;
          totalWordsInkPx += wSpan;
          if (m.actualBoundingBoxAscent !== undefined && m.actualBoundingBoxDescent !== undefined) {
            maxWordHeightPx = Math.max(
              maxWordHeightPx,
              Math.abs(m.actualBoundingBoxAscent) + Math.abs(m.actualBoundingBoxDescent)
            );
          }
        }
        const totalSpanPx = totalWordsInkPx + wordGapCount * Math.max(refPx * 0.22, (wordSpacingMm / 38) * refPx);

        if (totalSpanPx > 8) {
          kw = Math.max(0.75, (totalSpanPx / refPx) * 1.08);
        }
        if (maxWordHeightPx > 8) {
          kh = Math.max(0.75, Math.min(1.48, (maxWordHeightPx / refPx) * 1.08));
        }
      }
    }

    const res = { kw: Number(kw.toFixed(3)), kh: Number(kh.toFixed(3)) };
    if (isFontLoaded) {
      if (fontMetricRatioCache.size > 120) {
        const first = fontMetricRatioCache.keys().next().value;
        if (first) fontMetricRatioCache.delete(first);
      }
      fontMetricRatioCache.set(cacheKey, res);
    }
    return res;
  }

  /**
   * الدالة الرئيسية لحساب أقصى مقاس خط مسموح به بناءً على أبعاد الشكل وطول النص
   */
  static calculateMaxFontSize(input: FontAutoScalerInput): FontAutoScalerResult {
    const cleanText = String(input.text || '').trim() || 'أكسيس لاب';
    const shapeKind = this.normalizeShapeKind(input.shapeType);
    const requested = Math.max(8, Number(input.requestedFontSizeMm) || 38);
    const rawW = Math.max(30, Number(input.widthMm) || 150);
    const rawH = shapeKind === 'circle' || shapeKind === 'hoop' ? rawW : Math.max(25, Number(input.heightMm) || 100);
    const offsetMm = Math.max(0, Number(input.offsetMm) || 0);
    const hoopThicknessMm = Math.max(0, Number(input.hoopThicknessMm) || 0);
    const holeRadiusMm = Math.max(0, Number(input.holeRadiusMm) || 0);

    const topHoleClearance = holeRadiusMm > 0 && shapeKind !== 'none' ? holeRadiusMm * 2 + 6 : 0;
    const wallInset =
      shapeKind === 'hoop'
        ? hoopThicknessMm + 3
        : Math.max(4, offsetMm * 0.9 + 2.5);

    const bounds = TopperAndHoopEngine.computeSafeShapeTextBounds(
      shapeKind,
      rawW,
      rawH,
      wallInset,
      topHoleClearance
    );

    const wordSpacingMm = Math.max(0, Number(input.wordSpacingMm ?? 4));
    const { kw, kh } = this.measureUnitFontRatios(cleanText, input.fontOption, wordSpacingMm);
    const glyphCount = this.computeEffectiveGlyphLength(cleanText);

    // 1. Linear horizontal and vertical wall constraints
    const maxByWidth = bounds.maxW / kw;
    const maxByHeight = bounds.maxH / kh;

    // 2. Curved chord constraint for Circle, Oval, Hoop, and Hexagon so corners of text never clip curved walls
    const innerSemiA = Math.max(10, (rawW - wallInset * 2) / 2);
    const innerSemiB = Math.max(8, (rawH - wallInset * 2 - topHoleClearance) / 2);
    let maxByCurvedChord = Infinity;
    if (shapeKind === 'circle' || shapeKind === 'oval' || shapeKind === 'hoop') {
      const safetyEta = 0.88;
      const denom = Math.sqrt(
        Math.pow(kw / (2 * innerSemiA), 2) + Math.pow(kh / (2 * innerSemiB), 2)
      );
      if (denom > 0.0001) {
        maxByCurvedChord = safetyEta / denom;
      }
    } else if (shapeKind === 'hexagon') {
      const safetyEta = 0.91;
      const denom = Math.sqrt(
        Math.pow(kw / (2 * innerSemiA), 2) + Math.pow(kh / (2 * innerSemiB), 2)
      );
      if (denom > 0.0001) {
        maxByCurvedChord = safetyEta / denom;
      }
    }

    const rawMax = Math.min(maxByWidth, maxByHeight, maxByCurvedChord);
    const maxAllowableFontSizeMm = Math.max(8, Number(rawMax.toFixed(1)));

    let limitingAxis: 'width' | 'height' | 'ellipse-chord' = 'width';
    if (maxByCurvedChord <= maxByWidth && maxByCurvedChord <= maxByHeight) {
      limitingAxis = 'ellipse-chord';
    } else if (maxByHeight < maxByWidth) {
      limitingAxis = 'height';
    }

    const modeStr = String(input.autoScaleMode || '').toLowerCase();
    const isMaximized = modeStr.includes('maximize') || modeStr.includes('تكبير');
    const effectiveFontSizeMm = isMaximized
      ? maxAllowableFontSizeMm
      : Number(Math.min(requested, maxAllowableFontSizeMm).toFixed(1));
    const isClamped = !isMaximized && requested > maxAllowableFontSizeMm + 0.1;

    const estimatedTextWidthMm = Number(Math.min(bounds.maxW, effectiveFontSizeMm * kw).toFixed(1));
    const estimatedTextHeightMm = Number(Math.min(bounds.maxH, effectiveFontSizeMm * kh).toFixed(1));
    const utilizationPercent = Math.min(
      100,
      Math.max(10, Math.round((effectiveFontSizeMm / maxAllowableFontSizeMm) * 100))
    );

    return {
      maxAllowableFontSizeMm,
      effectiveFontSizeMm,
      requestedFontSizeMm: requested,
      isClamped,
      isMaximized,
      scaleRatio: Number((effectiveFontSizeMm / requested).toFixed(3)),
      safeWidthMm: Number(bounds.maxW.toFixed(1)),
      safeHeightMm: Number(bounds.maxH.toFixed(1)),
      centerYOffsetMm: Number(bounds.centerYOffsetMm.toFixed(1)),
      effectiveGlyphCount: glyphCount,
      estimatedTextWidthMm,
      estimatedTextHeightMm,
      limitingAxis,
      utilizationPercent,
    };
  }

  /**
   * مساعد مباشر لحساب موازن الخط من بارامترات الأداة الحالية في واجهة المستخدم
   */
  static fromToolParams(params: Record<string, any>): FontAutoScalerResult {
    const isHoop = 'hoopDiameter' in params;
    const isClassicTopper = 'shapeWidth' in params;
    const widthMm = isHoop
      ? Number(params.hoopDiameter) || 220
      : isClassicTopper
      ? Number(params.shapeWidth) || 180
      : Number(params.width) || 150;
    const heightMm = isHoop
      ? Number(params.hoopDiameter) || 220
      : isClassicTopper
      ? Number(params.shapeHeight) || 95
      : Number(params.height) || 150;

    return this.calculateMaxFontSize({
      text: String(params.text || 'مبروك التخرج'),
      fontOption: String(params.font || 'ArefRuqaa-Bold.ttf'),
      requestedFontSizeMm: Number(params.fontSize) || 40,
      shapeType: isHoop ? 'hoop' : String(params.shapeType || 'oval'),
      widthMm,
      heightMm,
      offsetMm: Number(params.offset) || 0,
      holeRadiusMm: Number(params.holeRadius) || 0,
      hoopThicknessMm: Number(params.hoopThickness) || 0,
      wordSpacingMm: Number(params.wordSpacing ?? 4),
      autoScaleMode: String(params.autoScaleFont || ''),
    });
  }
}

export class TopperAndHoopEngine {
  static resolveFontSpec(fontFile: string): ResolvedArabicFontSpec {
    const raw = String(fontFile || 'ArefRuqaa-Bold.ttf');
    const rawLower = raw.toLowerCase();
    const clean = rawLower.replace(/[\s_]+/g, '');
    const isItalic = clean.includes('italic') || clean.includes('diwanistyle') || raw.includes('مائل');
    const style: 'normal' | 'italic' = isItalic ? 'italic' : 'normal';
    const pickWeight = (defaultW = '700'): string => {
      if (clean.includes('black') || clean.includes('extrabol') || raw.includes('ثقيل')) return '900';
      if (clean.includes('semibold')) return '600';
      if (clean.includes('bold') || raw.includes('عريض')) return '700';
      if (clean.includes('medium') || raw.includes('متوسط')) return '500';
      if (clean.includes('light') || raw.includes('رفيع')) return '300';
      if (clean.includes('regular') || raw.includes('ناعم') || raw.includes('كلاسيكي')) return '400';
      return defaultW;
    };

    if (clean.includes('arefruqaaink')) {
      const w = pickWeight('700') === '300' || pickWeight('700') === '400' ? '400' : '700';
      return { familyCss: "'Aref Ruqaa Ink', serif", familyName: 'Aref Ruqaa Ink', weight: w, style, googleFamilyParam: 'Aref+Ruqaa+Ink:wght@400;700', category: 'ruqaa' };
    }
    if (clean.includes('notonastaliq')) {
      const w = pickWeight('700') === '400' ? '400' : '700';
      return { familyCss: "'Noto Nastaliq Urdu', serif", familyName: 'Noto Nastaliq Urdu', weight: w, style, googleFamilyParam: 'Noto+Nastaliq+Urdu:wght@400;700', category: 'ruqaa' };
    }
    if (clean.includes('ruqaa') || clean.includes('aref')) {
      const w = clean.includes('diwanistyle') || pickWeight('700') === '400' ? '400' : '700';
      return { familyCss: "'Aref Ruqaa', serif", familyName: 'Aref Ruqaa', weight: w, style, googleFamilyParam: 'Aref+Ruqaa:wght@400;700', category: 'ruqaa' };
    }
    if (clean.includes('reemkufifun')) {
      const w = pickWeight('700') === '500' || pickWeight('700') === '400' ? '500' : '700';
      return { familyCss: "'Reem Kufi Fun', sans-serif", familyName: 'Reem Kufi Fun', weight: w, style, googleFamilyParam: 'Reem+Kufi+Fun:wght@500;700', category: 'kufi' };
    }
    if (clean.includes('reemkufiink')) {
      return { familyCss: "'Reem Kufi Ink', sans-serif", familyName: 'Reem Kufi Ink', weight: '400', style: 'normal', googleFamilyParam: 'Reem+Kufi+Ink', category: 'kufi' };
    }
    if (clean.includes('notokufi')) {
      return { familyCss: "'Noto Kufi Arabic', sans-serif", familyName: 'Noto Kufi Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'Noto+Kufi+Arabic:wght@300;500;700;900', category: 'kufi' };
    }
    if (clean.includes('kufam')) {
      return { familyCss: "'Kufam', sans-serif", familyName: 'Kufam', weight: pickWeight('700'), style, googleFamilyParam: 'Kufam:ital,wght@0,500;0,600;0,700;0,900;1,700', category: 'kufi' };
    }
    if (clean.includes('reem')) {
      return { familyCss: "'Reem Kufi', sans-serif", familyName: 'Reem Kufi', weight: pickWeight('700'), style, googleFamilyParam: 'Reem+Kufi:wght@400;500;700', category: 'kufi' };
    }
    if (clean.includes('qahiri')) {
      return { familyCss: "'Qahiri', sans-serif", familyName: 'Qahiri', weight: '400', style: 'normal', googleFamilyParam: 'Qahiri', category: 'kufi' };
    }
    if (clean.includes('marhey')) {
      return { familyCss: "'Marhey', cursive", familyName: 'Marhey', weight: pickWeight('700'), style, googleFamilyParam: 'Marhey:wght@500;700', category: 'hand' };
    }
    if (clean.includes('lemonada')) {
      return { familyCss: "'Lemonada', cursive", familyName: 'Lemonada', weight: pickWeight('700'), style, googleFamilyParam: 'Lemonada:wght@300;500;700', category: 'hand' };
    }
    if (clean.includes('greatvibes')) {
      return { familyCss: "'Great Vibes', cursive", familyName: 'Great Vibes', weight: '400', style: 'normal', googleFamilyParam: 'Great+Vibes', category: 'script', supportsArabic: false };
    }
    if (clean.includes('vibes')) {
      return { familyCss: "'Vibes', cursive", familyName: 'Vibes', weight: '400', style: 'normal', googleFamilyParam: 'Vibes', category: 'hand', supportsArabic: true };
    }
    if (clean.includes('playpen')) {
      return { familyCss: "'Playpen Sans Arabic', cursive", familyName: 'Playpen Sans Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'Playpen+Sans+Arabic:wght@400;500;700', category: 'hand' };
    }
    if (clean.includes('baloo')) {
      const w = pickWeight('800') === '900' ? '800' : pickWeight('800');
      return { familyCss: "'Baloo Bhaijaan 2', cursive", familyName: 'Baloo Bhaijaan 2', weight: w, style, googleFamilyParam: 'Baloo+Bhaijaan+2:wght@500;600;800', category: 'hand' };
    }
    if (clean.includes('handjet')) {
      const w = pickWeight('700') === '900' ? '800' : '700';
      return { familyCss: "'Handjet', sans-serif", familyName: 'Handjet', weight: w, style, googleFamilyParam: 'Handjet:wght@500;700;800', category: 'hand' };
    }
    if (clean.includes('rakkas')) {
      return { familyCss: "'Rakkas', serif", familyName: 'Rakkas', weight: '400', style, googleFamilyParam: 'Rakkas', category: 'decorative' };
    }
    if (clean.includes('lalezar')) {
      return { familyCss: "'Lalezar', cursive", familyName: 'Lalezar', weight: '400', style, googleFamilyParam: 'Lalezar', category: 'decorative' };
    }
    if (clean.includes('katibeh')) {
      return { familyCss: "'Katibeh', serif", familyName: 'Katibeh', weight: '400', style, googleFamilyParam: 'Katibeh', category: 'ruqaa' };
    }
    if (clean.includes('messiri')) {
      return { familyCss: "'El Messiri', sans-serif", familyName: 'El Messiri', weight: pickWeight('700'), style, googleFamilyParam: 'El+Messiri:wght@400;500;700', category: 'decorative' };
    }
    if (clean.includes('alkalami')) {
      return { familyCss: "'Alkalami', serif", familyName: 'Alkalami', weight: '400', style: 'normal', googleFamilyParam: 'Alkalami', category: 'naskh' };
    }
    if (clean.includes('gulzar')) {
      return { familyCss: "'Gulzar', serif", familyName: 'Gulzar', weight: '400', style: 'normal', googleFamilyParam: 'Gulzar', category: 'ruqaa' };
    }
    if (clean.includes('mirza')) {
      return { familyCss: "'Mirza', serif", familyName: 'Mirza', weight: pickWeight('700'), style, googleFamilyParam: 'Mirza:wght@400;500;700', category: 'naskh' };
    }
    if (clean.includes('scheherazade')) {
      return { familyCss: "'Scheherazade New', serif", familyName: 'Scheherazade New', weight: pickWeight('700'), style, googleFamilyParam: 'Scheherazade+New:wght@400;500;700', category: 'naskh' };
    }
    if (clean.includes('lateef')) {
      return { familyCss: "'Lateef', serif", familyName: 'Lateef', weight: pickWeight('700'), style, googleFamilyParam: 'Lateef:wght@300;500;700', category: 'naskh' };
    }
    if (clean.includes('harmattan')) {
      return { familyCss: "'Harmattan', sans-serif", familyName: 'Harmattan', weight: pickWeight('700'), style, googleFamilyParam: 'Harmattan:wght@400;500;700', category: 'naskh' };
    }
    if (clean.includes('notonaskh')) {
      return { familyCss: "'Noto Naskh Arabic', serif", familyName: 'Noto Naskh Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'Noto+Naskh+Arabic:wght@400;500;700', category: 'naskh' };
    }
    if (clean.includes('markazi')) {
      return { familyCss: "'Markazi Text', serif", familyName: 'Markazi Text', weight: pickWeight('700'), style, googleFamilyParam: 'Markazi+Text:wght@500;700', category: 'naskh' };
    }
    if (clean.includes('blakaink')) {
      return { familyCss: "'Blaka Ink', cursive", familyName: 'Blaka Ink', weight: '400', style: 'normal', googleFamilyParam: 'Blaka+Ink', category: 'decorative' };
    }
    if (clean.includes('blakahollow')) {
      return { familyCss: "'Blaka Hollow', cursive", familyName: 'Blaka Hollow', weight: '400', style: 'normal', googleFamilyParam: 'Blaka+Hollow', category: 'decorative' };
    }
    if (clean.includes('blaka')) {
      return { familyCss: "'Blaka', cursive", familyName: 'Blaka', weight: '400', style: 'normal', googleFamilyParam: 'Blaka', category: 'decorative' };
    }
    if (clean.includes('alexandria')) {
      return { familyCss: "'Alexandria', sans-serif", familyName: 'Alexandria', weight: pickWeight('900'), style, googleFamilyParam: 'Alexandria:wght@300;500;700;900', category: 'decorative' };
    }
    if (clean.includes('amiriqu')) {
      return { familyCss: "'Amiri Quran', serif", familyName: 'Amiri Quran', weight: '400', style: 'normal', googleFamilyParam: 'Amiri+Quran', category: 'naskh' };
    }
    if (clean.includes('amiri')) {
      return { familyCss: "'Amiri', serif", familyName: 'Amiri', weight: pickWeight('700'), style, googleFamilyParam: 'Amiri:ital,wght@0,400;0,700;1,700', category: 'naskh' };
    }
    if (clean.includes('cairoplay')) {
      return { familyCss: "'Cairo Play', sans-serif", familyName: 'Cairo Play', weight: pickWeight('700'), style, googleFamilyParam: 'Cairo+Play:wght@500;700;900', category: 'modern' };
    }
    if (clean.includes('changa')) {
      const w = pickWeight('700') === '900' ? '800' : pickWeight('700');
      return { familyCss: "'Changa', sans-serif", familyName: 'Changa', weight: w, style, googleFamilyParam: 'Changa:wght@400;600;700;800', category: 'modern' };
    }
    if (clean.includes('tajawal')) {
      return { familyCss: "'Tajawal', sans-serif", familyName: 'Tajawal', weight: pickWeight('800'), style, googleFamilyParam: 'Tajawal:wght@400;500;700;800;900', category: 'modern' };
    }
    if (clean.includes('almarai')) {
      return { familyCss: "'Almarai', sans-serif", familyName: 'Almarai', weight: '800', style: 'normal', googleFamilyParam: 'Almarai:wght@400;700;800', category: 'modern' };
    }
    if (clean.includes('readex')) {
      return { familyCss: "'Readex Pro', sans-serif", familyName: 'Readex Pro', weight: pickWeight('700'), style, googleFamilyParam: 'Readex+Pro:wght@400;500;700', category: 'modern' };
    }
    // 50 Newly Added Fonts (Arabic Artistic/Modern + Luxury Wedding Script + Royal Serif/Monogram + Laser Stencil/Signage)
    if (clean.includes('notosansarabic')) {
      return { familyCss: "'Noto Sans Arabic', sans-serif", familyName: 'Noto Sans Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'Noto+Sans+Arabic:wght@400;700;900', category: 'modern' };
    }
    if (clean.includes('beiruti')) {
      return { familyCss: "'Beiruti', sans-serif", familyName: 'Beiruti', weight: pickWeight('700'), style, googleFamilyParam: 'Beiruti:wght@400;700;900', category: 'modern' };
    }
    if (clean.includes('fustat')) {
      const w = pickWeight('700') === '900' ? '800' : pickWeight('700');
      return { familyCss: "'Fustat', sans-serif", familyName: 'Fustat', weight: w, style, googleFamilyParam: 'Fustat:wght@400;700;800', category: 'modern' };
    }
    if (clean.includes('jomhuria')) {
      return { familyCss: "'Jomhuria', serif", familyName: 'Jomhuria', weight: '400', style: 'normal', googleFamilyParam: 'Jomhuria', category: 'decorative' };
    }
    if (clean.includes('ruwudu')) {
      const w = pickWeight('700') === '400' ? '400' : '700';
      return { familyCss: "'Ruwudu', serif", familyName: 'Ruwudu', weight: w, style: 'normal', googleFamilyParam: 'Ruwudu:wght@400;700', category: 'naskh' };
    }
    if (clean.includes('oi-regular') || /^oi(?:[-.\s]|$)/i.test(rawLower.trim()) || raw.includes('أو آي')) {
      return { familyCss: "'Oi', serif", familyName: 'Oi', weight: '400', style: 'normal', googleFamilyParam: 'Oi', category: 'decorative' };
    }
    if (clean.includes('rubikbubbles')) {
      return { familyCss: "'Rubik Bubbles', cursive", familyName: 'Rubik Bubbles', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Bubbles', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikdoodleshadow')) {
      return { familyCss: "'Rubik Doodle Shadow', cursive", familyName: 'Rubik Doodle Shadow', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Doodle+Shadow', category: 'hand', supportsArabic: false };
    }
    if (clean.includes('rubikmoonrocks')) {
      return { familyCss: "'Rubik Moonrocks', cursive", familyName: 'Rubik Moonrocks', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Moonrocks', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikglitch')) {
      return { familyCss: "'Rubik Glitch', cursive", familyName: 'Rubik Glitch', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Glitch', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikvinyl')) {
      return { familyCss: "'Rubik Vinyl', cursive", familyName: 'Rubik Vinyl', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Vinyl', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikwetpaint')) {
      return { familyCss: "'Rubik Wet Paint', cursive", familyName: 'Rubik Wet Paint', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Wet+Paint', category: 'hand', supportsArabic: false };
    }
    if (clean.includes('rubikgemstones')) {
      return { familyCss: "'Rubik Gemstones', cursive", familyName: 'Rubik Gemstones', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Gemstones', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubiklines')) {
      return { familyCss: "'Rubik Lines', cursive", familyName: 'Rubik Lines', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Lines', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('rubikdistressed')) {
      return { familyCss: "'Rubik Distressed', cursive", familyName: 'Rubik Distressed', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Distressed', category: 'hand', supportsArabic: false };
    }
    if (clean.includes('rubikburned')) {
      return { familyCss: "'Rubik Burned', cursive", familyName: 'Rubik Burned', weight: '400', style: 'normal', googleFamilyParam: 'Rubik+Burned', category: 'decorative', supportsArabic: false };
    }
    if (clean.includes('alexbrush')) {
      return { familyCss: "'Alex Brush', cursive", familyName: 'Alex Brush', weight: '400', style: 'normal', googleFamilyParam: 'Alex+Brush', category: 'script', supportsArabic: false };
    }
    if (clean.includes('allura')) {
      return { familyCss: "'Allura', cursive", familyName: 'Allura', weight: '400', style: 'normal', googleFamilyParam: 'Allura', category: 'script', supportsArabic: false };
    }
    if (clean.includes('dancingscript')) {
      return { familyCss: "'Dancing Script', cursive", familyName: 'Dancing Script', weight: '700', style: 'normal', googleFamilyParam: 'Dancing+Script:wght@700', category: 'script', supportsArabic: false };
    }
    if (clean.includes('pacifico')) {
      return { familyCss: "'Pacifico', cursive", familyName: 'Pacifico', weight: '400', style: 'normal', googleFamilyParam: 'Pacifico', category: 'script', supportsArabic: false };
    }
    if (clean.includes('parisienne')) {
      return { familyCss: "'Parisienne', cursive", familyName: 'Parisienne', weight: '400', style: 'normal', googleFamilyParam: 'Parisienne', category: 'script', supportsArabic: false };
    }
    if (clean.includes('sacramento')) {
      return { familyCss: "'Sacramento', cursive", familyName: 'Sacramento', weight: '400', style: 'normal', googleFamilyParam: 'Sacramento', category: 'script', supportsArabic: false };
    }
    if (clean.includes('satisfy')) {
      return { familyCss: "'Satisfy', cursive", familyName: 'Satisfy', weight: '400', style: 'normal', googleFamilyParam: 'Satisfy', category: 'script', supportsArabic: false };
    }
    if (clean.includes('kaushanscript')) {
      return { familyCss: "'Kaushan Script', cursive", familyName: 'Kaushan Script', weight: '400', style: 'normal', googleFamilyParam: 'Kaushan+Script', category: 'script', supportsArabic: false };
    }
    if (clean.includes('lobster')) {
      return { familyCss: "'Lobster', cursive", familyName: 'Lobster', weight: '400', style: 'normal', googleFamilyParam: 'Lobster', category: 'script', supportsArabic: false };
    }
    if (clean.includes('cookie')) {
      return { familyCss: "'Cookie', cursive", familyName: 'Cookie', weight: '400', style: 'normal', googleFamilyParam: 'Cookie', category: 'script', supportsArabic: false };
    }
    if (clean.includes('yellowtail')) {
      return { familyCss: "'Yellowtail', cursive", familyName: 'Yellowtail', weight: '400', style: 'normal', googleFamilyParam: 'Yellowtail', category: 'script', supportsArabic: false };
    }
    if (clean.includes('playfairdisplay')) {
      return { familyCss: "'Playfair Display', serif", familyName: 'Playfair Display', weight: '700', style, googleFamilyParam: 'Playfair+Display:ital,wght@0,700;1,700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('cinzeldecorative')) {
      return { familyCss: "'Cinzel Decorative', serif", familyName: 'Cinzel Decorative', weight: '700', style: 'normal', googleFamilyParam: 'Cinzel+Decorative:wght@700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('cinzel')) {
      return { familyCss: "'Cinzel', serif", familyName: 'Cinzel', weight: '700', style: 'normal', googleFamilyParam: 'Cinzel:wght@700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('bodonimoda')) {
      return { familyCss: "'Bodoni Moda', serif", familyName: 'Bodoni Moda', weight: '700', style: 'normal', googleFamilyParam: 'Bodoni+Moda:wght@700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('abrilfatface')) {
      return { familyCss: "'Abril Fatface', serif", familyName: 'Abril Fatface', weight: '400', style: 'normal', googleFamilyParam: 'Abril+Fatface', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('cormorantgaramond')) {
      return { familyCss: "'Cormorant Garamond', serif", familyName: 'Cormorant Garamond', weight: '700', style: 'normal', googleFamilyParam: 'Cormorant+Garamond:wght@700', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('alfaslabone')) {
      return { familyCss: "'Alfa Slab One', serif", familyName: 'Alfa Slab One', weight: '400', style: 'normal', googleFamilyParam: 'Alfa+Slab+One', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('yesevaone')) {
      return { familyCss: "'Yeseva One', serif", familyName: 'Yeseva One', weight: '400', style: 'normal', googleFamilyParam: 'Yeseva+One', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('uncialantiqua')) {
      return { familyCss: "'Uncial Antiqua', serif", familyName: 'Uncial Antiqua', weight: '400', style: 'normal', googleFamilyParam: 'Uncial+Antiqua', category: 'serif', supportsArabic: false };
    }
    if (clean.includes('blackopsone')) {
      return { familyCss: "'Black Ops One', sans-serif", familyName: 'Black Ops One', weight: '400', style: 'normal', googleFamilyParam: 'Black+Ops+One', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('allertastencil')) {
      return { familyCss: "'Allerta Stencil', sans-serif", familyName: 'Allerta Stencil', weight: '400', style: 'normal', googleFamilyParam: 'Allerta+Stencil', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('bebasneue')) {
      return { familyCss: "'Bebas Neue', sans-serif", familyName: 'Bebas Neue', weight: '400', style: 'normal', googleFamilyParam: 'Bebas+Neue', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('anton')) {
      return { familyCss: "'Anton', sans-serif", familyName: 'Anton', weight: '400', style: 'normal', googleFamilyParam: 'Anton', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('orbitron')) {
      return { familyCss: "'Orbitron', sans-serif", familyName: 'Orbitron', weight: '700', style: 'normal', googleFamilyParam: 'Orbitron:wght@700', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('oswald')) {
      return { familyCss: "'Oswald', sans-serif", familyName: 'Oswald', weight: '700', style: 'normal', googleFamilyParam: 'Oswald:wght@700', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('fredoka')) {
      return { familyCss: "'Fredoka', sans-serif", familyName: 'Fredoka', weight: '700', style: 'normal', googleFamilyParam: 'Fredoka:wght@700', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('bangers')) {
      return { familyCss: "'Bangers', cursive", familyName: 'Bangers', weight: '400', style: 'normal', googleFamilyParam: 'Bangers', category: 'stencil', supportsArabic: false };
    }
    if (clean.includes('rubik')) {
      return { familyCss: "'Rubik', sans-serif", familyName: 'Rubik', weight: pickWeight('900'), style, googleFamilyParam: 'Rubik:ital,wght@0,500;0,700;0,900;1,700', category: 'modern' };
    }
    if (clean.includes('mada')) {
      return { familyCss: "'Mada', sans-serif", familyName: 'Mada', weight: pickWeight('900'), style, googleFamilyParam: 'Mada:wght@500;700;900', category: 'modern' };
    }
    if (clean.includes('ibmplex')) {
      return { familyCss: "'IBM Plex Sans Arabic', sans-serif", familyName: 'IBM Plex Sans Arabic', weight: pickWeight('700'), style, googleFamilyParam: 'IBM+Plex+Sans+Arabic:wght@400;500;700', category: 'modern' };
    }
    if (clean.includes('vazirmatn') || raw.includes('وزيرستان')) {
      return { familyCss: "'Vazirmatn', sans-serif", familyName: 'Vazirmatn', weight: pickWeight('900'), style, googleFamilyParam: 'Vazirmatn:wght@500;700;900', category: 'modern' };
    }
    if (clean.includes('zain') || raw.includes('زين')) {
      const w = pickWeight('700') === '900' ? '800' : pickWeight('700');
      return { familyCss: "'Zain', sans-serif", familyName: 'Zain', weight: w, style, googleFamilyParam: 'Zain:wght@400;700;800', category: 'decorative' };
    }
    return { familyCss: "'Cairo', sans-serif", familyName: 'Cairo', weight: pickWeight('700'), style, googleFamilyParam: 'Cairo:wght@300;400;600;700;800;900', category: 'modern' };
  }

  static resolveFontFamily(fontFile: string): string {
    return this.resolveFontSpec(fontFile).familyCss;
  }

  /**
   * حساب مواضع الكلمات العربية من اليمين لليسار بدقة هندسية لمنع تداخل الكلمات أو ذيول الحروف (Swashes) نهائياً
   */
  static layoutArabicWordsNonOverlapping(
    rawText: string,
    spec: ResolvedArabicFontSpec,
    fontSizeMm: number,
    wordSpacingMm: number = 4
  ): { word: string; xMm: number; widthMm: number }[] {
    const clean = String(rawText || '').trim() || 'أكسيس لاب';
    const isPureLtr = !/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(clean);
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= 1) {
      return [{ word: clean, xMm: 0, widthMm: fontSizeMm * 1.8 }];
    }

    const minGapMm =
      fontSizeMm < 14
        ? Math.max(fontSizeMm * 0.14, Math.min(Number(wordSpacingMm ?? 2.2), fontSizeMm * 0.32))
        : Math.max(1.5, Number(wordSpacingMm ?? 4), fontSizeMm * 0.16);
    const wordBoxes: { word: string; leftExtMm: number; rightExtMm: number; spanMm: number }[] = [];

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const refPx = 100;
        ctx.direction = isPureLtr ? 'ltr' : 'rtl';
        ctx.textAlign = 'center';
        ctx.font = `${spec.style} ${spec.weight} ${refPx}px ${spec.familyCss}`;
        for (const w of words) {
          const m = ctx.measureText(w);
          const halfAdv = (m.width || refPx * w.length * 0.52) / 2;
          const leftPx =
            m.actualBoundingBoxLeft !== undefined ? Math.max(halfAdv, Math.abs(m.actualBoundingBoxLeft)) : halfAdv;
          const rightPx =
            m.actualBoundingBoxRight !== undefined ? Math.max(halfAdv, Math.abs(m.actualBoundingBoxRight)) : halfAdv;
          const leftExtMm = (leftPx / refPx) * fontSizeMm;
          const rightExtMm = (rightPx / refPx) * fontSizeMm;
          wordBoxes.push({
            word: w,
            leftExtMm,
            rightExtMm,
            spanMm: leftExtMm + rightExtMm,
          });
        }
      }
    }

    if (wordBoxes.length === 0) {
      for (const w of words) {
        const span = Math.max(fontSizeMm * 0.65, w.length * fontSizeMm * 0.55);
        wordBoxes.push({ word: w, leftExtMm: span / 2, rightExtMm: span / 2, spanMm: span });
      }
    }

    const totalRunWidthMm =
      wordBoxes.reduce((acc, b) => acc + b.spanMm, 0) + (wordBoxes.length - 1) * minGapMm;

    const positioned: { word: string; xMm: number; widthMm: number }[] = [];
    if (isPureLtr) {
      let cursorLeftEdgeMm = -totalRunWidthMm / 2;
      for (const box of wordBoxes) {
        const anchorXMm = cursorLeftEdgeMm + box.leftExtMm;
        positioned.push({
          word: box.word,
          xMm: Number(anchorXMm.toFixed(2)),
          widthMm: Number(box.spanMm.toFixed(2)),
        });
        cursorLeftEdgeMm += box.spanMm + minGapMm;
      }
      return positioned;
    }

    // Place Arabic/RTL words from Right (+totalRunWidthMm / 2) to Left (-totalRunWidthMm / 2)
    let cursorRightEdgeMm = totalRunWidthMm / 2;
    for (const box of wordBoxes) {
      const anchorXMm = cursorRightEdgeMm - box.rightExtMm;
      positioned.push({
        word: box.word,
        xMm: Number(anchorXMm.toFixed(2)),
        widthMm: Number(box.spanMm.toFixed(2)),
      });
      cursorRightEdgeMm -= box.spanMm + minGapMm;
    }

    return positioned;
  }

  /**
   * توليد عناصر SVG <text> للكلمات العربية المتصلة بدون أي تداخل بين الحروف أو الكلمات وبسماكة خط ثابتة (Hairline)
   */
  static buildNonOverlappingArabicSvgText(
    rawText: string,
    spec: ResolvedArabicFontSpec,
    effectiveFontSizeMm: number,
    centerYOffsetMm: number,
    textColor: string,
    layerName: string,
    wordSpacingMm: number = 4,
    shiftXMm: number = 0,
    shiftYMm: number = 0
  ): string {
    const wordLayouts = this.layoutArabicWordsNonOverlapping(
      rawText,
      spec,
      effectiveFontSizeMm,
      wordSpacingMm
    );
    const finalY = centerYOffsetMm + shiftYMm;
    const commonAttrs = `y="${finalY.toFixed(2)}" font-size="${effectiveFontSizeMm.toFixed(2)}" font-family="${spec.familyCss}" font-weight="${spec.weight}" font-style="${spec.style}" text-anchor="middle" dominant-baseline="central" direction="rtl" unicode-bidi="plaintext" fill="#121212" stroke="${textColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" style="paint-order: stroke fill; font-kerning: normal; font-variant-ligatures: common-ligatures contextual; font-feature-settings: 'liga' 1, 'calt' 1, 'curs' 1, 'rlig' 1, 'kern' 1, 'mkmk' 1;" data-layer="${layerName}"`;

    const escapeSvgXml = (str: string) =>
      String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    return wordLayouts
      .map((item) => `<text x="${(item.xMm + shiftXMm).toFixed(2)}" ${commonAttrs}>${escapeSvgXml(item.word)}</text>`)
      .join('\n        ');
  }

  /**
   * حساب المساحة الآمنة القصوى للنص داخل الشكل الهندسي لمنع خروج الخط خارج حدود الإطار نهائياً
   */
  static computeSafeShapeTextBounds(
    shapeKind: 'oval' | 'circle' | 'roundRect' | 'hexagon' | 'contour' | 'hoop' | 'rectangle' | 'none',
    w: number,
    h: number,
    insetMm: number,
    topHoleClearenceMm: number = 0
  ): { maxW: number; maxH: number; centerYOffsetMm: number } {
    const safeInset = Math.max(3, insetMm);
    const innerW = Math.max(18, w - safeInset * 2);
    const innerH = Math.max(14, h - safeInset * 2 - topHoleClearenceMm);
    const centerYOffsetMm = topHoleClearenceMm > 0 ? topHoleClearenceMm * 0.45 : 0;

    if (shapeKind === 'circle' || shapeKind === 'oval' || shapeKind === 'hoop') {
      // Inscribed rectangle inside ellipse so corners of text never touch or cross curved walls
      return {
        maxW: Math.max(16, innerW * 0.82),
        maxH: Math.max(12, innerH * 0.72),
        centerYOffsetMm,
      };
    }
    if (shapeKind === 'hexagon') {
      return {
        maxW: Math.max(16, innerW * 0.76),
        maxH: Math.max(12, innerH * 0.76),
        centerYOffsetMm,
      };
    }
    if (shapeKind === 'contour' || shapeKind === 'none') {
      return {
        maxW: Math.max(24, w - safeInset * 2),
        maxH: Math.max(16, h - safeInset * 2 - topHoleClearenceMm),
        centerYOffsetMm,
      };
    }
    // rectangle / roundRect
    return {
      maxW: Math.max(16, innerW * 0.88),
      maxH: Math.max(12, innerH * 0.82),
      centerYOffsetMm,
    };
  }

  /**
   * تحويل النص العربي المتصل إلى مسارات فيكتور حقيقية (SVG Path + DXF Polylines)
   * مع تحجيم تلقائي ذكي لضمان عدم خروج النص خارج حدود الشكل إطلاقاً وعدم اختفائه عند التصدير
   */
  static traceArabicTextToVector(
    rawText: string,
    fontOption: string,
    requestedFontSizeMm: number,
    maxWidthMm: number,
    maxHeightMm: number,
    centerYOffsetMm: number = 0,
    weldStrokeMm: number = 0,
    wordSpacingMm: number = 4
  ): TracedArabicVectorResult {
    const text = String(rawText || '').trim() || 'أكسيس لاب';
    const isPureLtrText = !/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
    const spec = this.resolveFontSpec(fontOption);
    const cacheKey = `v8|${text}|${spec.familyName}|${spec.weight}|${spec.style}|${requestedFontSizeMm.toFixed(1)}|${maxWidthMm.toFixed(1)}|${maxHeightMm.toFixed(1)}|${centerYOffsetMm.toFixed(1)}|${weldStrokeMm.toFixed(2)}|${wordSpacingMm.toFixed(1)}`;

    let isFontLoaded = false;
    if (typeof document !== 'undefined') {
      ensureGoogleFontStylesheet(spec.googleFamilyParam);
      if ('fonts' in document) {
        try {
          isFontLoaded = document.fonts.check(`${spec.style} ${spec.weight} 36px ${spec.familyCss}`, text);
        } catch {
          isFontLoaded = false;
        }
      }
    }

    if (isFontLoaded) {
      const cached = arabicVectorCache.get(cacheKey);
      if (cached) return cached;
    }

    if (typeof document === 'undefined') {
      const fallbackFit = Math.min(requestedFontSizeMm, maxHeightMm * 0.75);
      const fallback: TracedArabicVectorResult = {
        svgPathD: '',
        dxfPolylines: [],
        fittedFontSizeMm: fallbackFit,
        maxAllowableFontSizeMm: Number((maxHeightMm * 0.78).toFixed(1)),
        inkWidthMm: maxWidthMm * 0.7,
        inkHeightMm: maxHeightMm * 0.5,
      };
      return fallback;
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      const fallbackFit = Math.min(requestedFontSizeMm, maxHeightMm * 0.75);
      return {
        svgPathD: '',
        dxfPolylines: [],
        fittedFontSizeMm: fallbackFit,
        maxAllowableFontSizeMm: Number((maxHeightMm * 0.78).toFixed(1)),
        inkWidthMm: maxWidthMm * 0.7,
        inkHeightMm: maxHeightMm * 0.5,
      };
    }

    // High-resolution sub-pixel rendering (14 px/mm) for crisp straight stems & smooth curves
    const pxPerMm = 14.0;

    const renderWordsAtFontSize = (targetFontSizeMm: number) => {
      const bPxSize = Math.max(52, Math.round(targetFontSizeMm * pxPerMm));
      const fString = `${spec.style} ${spec.weight} ${bPxSize}px ${spec.familyCss}`;
      const wLayouts = this.layoutArabicWordsNonOverlapping(
        text,
        spec,
        targetFontSizeMm,
        wordSpacingMm
      );

      let spanMm = targetFontSizeMm * text.length * 0.65;
      if (wLayouts.length > 0) {
        let minWE = Infinity;
        let maxWE = -Infinity;
        for (const item of wLayouts) {
          minWE = Math.min(minWE, item.xMm - item.widthMm / 2);
          maxWE = Math.max(maxWE, item.xMm + item.widthMm / 2);
        }
        spanMm = Math.max(20, maxWE - minWE);
      }

      const estW = Math.max(220, Math.ceil(spanMm * pxPerMm + bPxSize * 2.0));
      const estH = Math.max(150, Math.ceil(bPxSize * 2.6));
      canvas.width = Math.min(3800, estW);
      canvas.height = Math.min(1250, estH);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.direction = isPureLtrText ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = fString;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineCap = 'round';

      const cX = canvas.width / 2;
      const cY = canvas.height / 2;

      for (const item of wLayouts) {
        const wordX = cX + item.xMm * pxPerMm;
        if (weldStrokeMm > 0) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1.2, weldStrokeMm * pxPerMm);
          ctx.strokeText(item.word, wordX, cY);
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillText(item.word, wordX, cY);
      }

      const imgObj = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const dArr = imgObj.data;
      const cW = canvas.width;
      const cH = canvas.height;

      let mnX = cW;
      let mnY = cH;
      let mxX = 0;
      let mxY = 0;
      let foundInk = false;

      for (let y = 0; y < cH; y++) {
        const rowOff = y * cW * 4;
        for (let x = 0; x < cW; x++) {
          if (dArr[rowOff + x * 4 + 3] > 80) {
            if (x < mnX) mnX = x;
            if (x > mxX) mxX = x;
            if (y < mnY) mnY = y;
            if (y > mxY) mxY = y;
            foundInk = true;
          }
        }
      }

      return { dArr, cW, cH, mnX, mnY, mxX, mxY, foundInk };
    };

    let pass = renderWordsAtFontSize(requestedFontSizeMm);

    if (!pass.foundInk) {
      return {
        svgPathD: '',
        dxfPolylines: [],
        fittedFontSizeMm: Math.min(requestedFontSizeMm, maxHeightMm * 0.7),
        maxAllowableFontSizeMm: Number((maxHeightMm * 0.75).toFixed(1)),
        inkWidthMm: maxWidthMm * 0.6,
        inkHeightMm: maxHeightMm * 0.4,
      };
    }

    const rawInkWidthPx = Math.max(4, pass.mxX - pass.mnX + 1);
    const rawInkHeightPx = Math.max(4, pass.mxY - pass.mnY + 1);
    const rawInkWidthMm = rawInkWidthPx / pxPerMm;
    const rawInkHeightMm = rawInkHeightPx / pxPerMm;

    const scaleW = maxWidthMm / rawInkWidthMm;
    const scaleH = maxHeightMm / rawInkHeightMm;
    const maxScaleFactor = Math.min(scaleW, scaleH);
    const minFontFloorMm = Math.min(requestedFontSizeMm, maxHeightMm < 18 ? 4.5 : 8);
    const maxAllowableFontSizeMm = Number(Math.max(minFontFloorMm, requestedFontSizeMm * maxScaleFactor).toFixed(1));
    const initialFitFactor = Math.min(1, maxScaleFactor);
    let fittedFontSizeMm = Number((requestedFontSizeMm * initialFitFactor).toFixed(2));

    // Re-render at exact fittedFontSizeMm if clamped so wordSpacingMm & glyph layout match generateTextContourOffset 1:1
    if (initialFitFactor < 0.995 && fittedFontSizeMm >= minFontFloorMm) {
      const secondPass = renderWordsAtFontSize(fittedFontSizeMm);
      if (secondPass.foundInk) {
        pass = secondPass;
        // Guard against minimum word-gap or hinting metric shift pushing ink past maxWidthMm/maxHeightMm
        const p2W = Math.max(4, pass.mxX - pass.mnX + 1) / pxPerMm;
        const p2H = Math.max(4, pass.mxY - pass.mnY + 1) / pxPerMm;
        const overFactor = Math.min(maxWidthMm / p2W, maxHeightMm / p2H);
        if (overFactor < 0.98) {
          const thirdSize = Number(Math.max(3.8, fittedFontSizeMm * overFactor * 0.96).toFixed(2));
          if (thirdSize < fittedFontSizeMm - 0.1) {
            const thirdPass = renderWordsAtFontSize(thirdSize);
            if (thirdPass.foundInk) {
              pass = thirdPass;
              fittedFontSizeMm = thirdSize;
            }
          }
        }
      }
    }

    const data = pass.dArr;
    const cw = pass.cW;
    const ch = pass.cH;
    const minX = pass.mnX;
    const minY = pass.mnY;
    const maxX = pass.mxX;
    const maxY = pass.mxY;

    const finalInkWidthMm = Math.max(4, maxX - minX + 1) / pxPerMm;
    const finalInkHeightMm = Math.max(4, maxY - minY + 1) / pxPerMm;
    const mmPerPixel = 1 / pxPerMm;

    const inkCenterX = (minX + maxX) / 2;
    const inkCenterY = (minY + maxY) / 2;

    const x0 = Math.max(0, minX - 3);
    const y0 = Math.max(0, minY - 3);
    const x1 = Math.min(cw - 1, maxX + 3);
    const y1 = Math.min(ch - 1, maxY + 3);
    const gw = x1 - x0 + 1;
    const gh = y1 - y0 + 1;

    const alphaField = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      const py = y0 + gy;
      const rowOff = py * cw * 4;
      for (let gx = 0; gx < gw; gx++) {
        const px = x0 + gx;
        alphaField[gy * gw + gx] = data[rowOff + px * 4 + 3];
      }
    }

    const iso = 127.5;
    const interp = (a: number, b: number): number => {
      const diff = b - a;
      if (Math.abs(diff) < 1e-4) return 0.5;
      return Math.max(0.02, Math.min(0.98, (iso - a) / diff));
    };

    interface SubPixelSeg {
      startKey: string;
      endKey: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
    const segments: SubPixelSeg[] = [];

    for (let gy = 0; gy < gh - 1; gy++) {
      for (let gx = 0; gx < gw - 1; gx++) {
        const vTL = alphaField[gy * gw + gx];
        const vTR = alphaField[gy * gw + (gx + 1)];
        const vBR = alphaField[(gy + 1) * gw + (gx + 1)];
        const vBL = alphaField[(gy + 1) * gw + gx];

        const tl = vTL >= iso ? 1 : 0;
        const tr = vTR >= iso ? 1 : 0;
        const br = vBR >= iso ? 1 : 0;
        const bl = vBL >= iso ? 1 : 0;
        const state = (tl << 3) | (tr << 2) | (br << 1) | bl;
        if (state === 0 || state === 15) continue;

        const topX = gx + interp(vTL, vTR);
        const topY = gy;
        const topKey = `H:${gx},${gy}`;

        const rightX = gx + 1;
        const rightY = gy + interp(vTR, vBR);
        const rightKey = `V:${gx + 1},${gy}`;

        const botX = gx + interp(vBL, vBR);
        const botY = gy + 1;
        const botKey = `H:${gx},${gy + 1}`;

        const leftX = gx;
        const leftY = gy + interp(vTL, vBL);
        const leftKey = `V:${gx},${gy}`;

        switch (state) {
          case 1:
            segments.push({ startKey: leftKey, endKey: botKey, x1: leftX, y1: leftY, x2: botX, y2: botY });
            break;
          case 2:
            segments.push({ startKey: botKey, endKey: rightKey, x1: botX, y1: botY, x2: rightX, y2: rightY });
            break;
          case 3:
            segments.push({ startKey: leftKey, endKey: rightKey, x1: leftX, y1: leftY, x2: rightX, y2: rightY });
            break;
          case 4:
            segments.push({ startKey: rightKey, endKey: topKey, x1: rightX, y1: rightY, x2: topX, y2: topY });
            break;
          case 5:
            segments.push({ startKey: leftKey, endKey: topKey, x1: leftX, y1: leftY, x2: topX, y2: topY });
            segments.push({ startKey: rightKey, endKey: botKey, x1: rightX, y1: rightY, x2: botX, y2: botY });
            break;
          case 6:
            segments.push({ startKey: botKey, endKey: topKey, x1: botX, y1: botY, x2: topX, y2: topY });
            break;
          case 7:
            segments.push({ startKey: leftKey, endKey: topKey, x1: leftX, y1: leftY, x2: topX, y2: topY });
            break;
          case 8:
            segments.push({ startKey: topKey, endKey: leftKey, x1: topX, y1: topY, x2: leftX, y2: leftY });
            break;
          case 9:
            segments.push({ startKey: topKey, endKey: botKey, x1: topX, y1: topY, x2: botX, y2: botY });
            break;
          case 10:
            segments.push({ startKey: topKey, endKey: rightKey, x1: topX, y1: topY, x2: rightX, y2: rightY });
            segments.push({ startKey: botKey, endKey: leftKey, x1: botX, y1: botY, x2: leftX, y2: leftY });
            break;
          case 11:
            segments.push({ startKey: topKey, endKey: rightKey, x1: topX, y1: topY, x2: rightX, y2: rightY });
            break;
          case 12:
            segments.push({ startKey: rightKey, endKey: leftKey, x1: rightX, y1: rightY, x2: leftX, y2: leftY });
            break;
          case 13:
            segments.push({ startKey: rightKey, endKey: botKey, x1: rightX, y1: rightY, x2: botX, y2: botY });
            break;
          case 14:
            segments.push({ startKey: botKey, endKey: leftKey, x1: botX, y1: botY, x2: leftX, y2: leftY });
            break;
        }
      }
    }

    const startMap = new Map<string, number[]>();
    segments.forEach((seg, idx) => {
      const list = startMap.get(seg.startKey);
      if (list) list.push(idx);
      else startMap.set(seg.startKey, [idx]);
    });

    const used = new Uint8Array(segments.length);
    const dxfPolylines: [number, number][][] = [];
    const svgSubPaths: string[] = [];

    const perpDistMm = (pt: [number, number], a: [number, number], b: [number, number]): number => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) return Math.hypot(pt[0] - a[0], pt[1] - a[1]);
      return Math.abs((pt[0] - a[0]) * dy - (pt[1] - a[1]) * dx) / len;
    };

    const rdpRangeIndices = (
      pts: [number, number][],
      startI: number,
      endI: number,
      eps: number,
      outIndices: number[]
    ) => {
      const n = pts.length;
      const count = (endI - startI + n) % n;
      if (count <= 1) return;
      const pA = pts[startI];
      const pB = pts[endI];
      let maxD = -1;
      let maxIdx = -1;
      for (let step = 1; step < count; step++) {
        const idx = (startI + step) % n;
        const d = perpDistMm(pts[idx], pA, pB);
        if (d > maxD) {
          maxD = d;
          maxIdx = idx;
        }
      }
      if (maxD > eps && maxIdx !== -1) {
        rdpRangeIndices(pts, startI, maxIdx, eps, outIndices);
        outIndices.push(maxIdx);
        rdpRangeIndices(pts, maxIdx, endI, eps, outIndices);
      }
    };

    for (let i = 0; i < segments.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const chain: [number, number][] = [
        [segments[i].x1, segments[i].y1],
        [segments[i].x2, segments[i].y2],
      ];

      let currKey = segments[i].endKey;
      const originKey = segments[i].startKey;

      let guard = 0;
      while (guard++ < 18000) {
        if (currKey === originKey) break;
        const candidates = startMap.get(currKey);
        if (!candidates || candidates.length === 0) break;
        let nextIdx = -1;
        for (const cIdx of candidates) {
          if (!used[cIdx]) {
            nextIdx = cIdx;
            break;
          }
        }
        if (nextIdx === -1) break;
        used[nextIdx] = 1;
        currKey = segments[nextIdx].endKey;
        chain.push([segments[nextIdx].x2, segments[nextIdx].y2]);
      }

      if (chain.length < 6) continue;
      if (currKey === originKey && chain.length > 3) {
        chain.pop();
      }

      const mmLoop: [number, number][] = chain.map(([gx, gy]) => {
        const px = x0 + gx;
        const py = y0 + gy;
        const mx = (px - inkCenterX) * mmPerPixel;
        const my = (py - inkCenterY) * mmPerPixel + centerYOffsetMm;
        return [mx, my];
      });

      const loopLen = mmLoop.length;
      const win = Math.min(5, Math.max(2, Math.floor(loopLen / 18)));
      const winLocal = 2;
      const cornerCos = new Float32Array(loopLen);
      const localCos = new Float32Array(loopLen);
      for (let k = 0; k < loopLen; k++) {
        const pPrev = mmLoop[(k - win + loopLen) % loopLen];
        const pCurr = mmLoop[k];
        const pNext = mmLoop[(k + win) % loopLen];
        const v1x = pCurr[0] - pPrev[0], v1y = pCurr[1] - pPrev[1];
        const v2x = pNext[0] - pCurr[0], v2y = pNext[1] - pCurr[1];
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        cornerCos[k] = l1 > 1e-4 && l2 > 1e-4 ? (v1x * v2x + v1y * v2y) / (l1 * l2) : 1;

        const pPrevL = mmLoop[(k - winLocal + loopLen) % loopLen];
        const pNextL = mmLoop[(k + winLocal) % loopLen];
        const lv1x = pCurr[0] - pPrevL[0], lv1y = pCurr[1] - pPrevL[1];
        const lv2x = pNextL[0] - pCurr[0], lv2y = pNextL[1] - pCurr[1];
        const ll1 = Math.hypot(lv1x, lv1y), ll2 = Math.hypot(lv2x, lv2y);
        localCos[k] = ll1 > 1e-4 && ll2 > 1e-4 ? (lv1x * lv2x + lv1y * lv2y) / (ll1 * ll2) : 1;
      }

      const isSharpCorner = new Uint8Array(loopLen);
      const sharpCornerIndices: number[] = [];
      for (let k = 0; k < loopLen; k++) {
        const cVal = cornerCos[k];
        // Detect sharp corners accurately even on narrow glyph stem caps
        if (cVal < 0.78 && localCos[k] < 0.90) {
          let isLocalMin = true;
          for (let d = -win; d <= win; d++) {
            if (d !== 0 && cornerCos[(k + d + loopLen) % loopLen] < cVal) {
              isLocalMin = false;
              break;
            }
          }
          if (isLocalMin) {
            isSharpCorner[k] = 1;
            sharpCornerIndices.push(k);
          }
        }
      }

      // Corner-pinned shrinkage-free Taubin smoothing (pins sharp corners with effW = 0 while smoothing curves)
      let smoothed = mmLoop;
      const taubinWeights = [0.48, -0.50, 0.48, -0.50, 0.46, -0.47];
      for (const w of taubinWeights) {
        const nextPts: [number, number][] = [];
        for (let k = 0; k < loopLen; k++) {
          const prev = smoothed[(k - 1 + loopLen) % loopLen];
          const curr = smoothed[k];
          const next = smoothed[(k + 1) % loopLen];
          const effW = isSharpCorner[k] ? 0 : w;
          const avgX = 0.5 * (prev[0] + next[0]);
          const avgY = 0.5 * (prev[1] + next[1]);
          nextPts.push([
            curr[0] + effW * (avgX - curr[0]),
            curr[1] + effW * (avgY - curr[1]),
          ]);
        }
        smoothed = nextPts;
      }

      // Fine closed-loop Ramer-Douglas-Peucker seeded at sharp corners (0.024mm preserves tight curves like inner hole of 9)
      const rdpEps = 0.024;
      let anchors = [...sharpCornerIndices];
      if (anchors.length < 2) {
        const idx0 = sharpCornerIndices[0] ?? 0;
        let oppIdx = (idx0 + Math.floor(loopLen / 2)) % loopLen;
        let maxDist = -1;
        for (let k = 0; k < loopLen; k++) {
          const d = Math.hypot(smoothed[k][0] - smoothed[idx0][0], smoothed[k][1] - smoothed[idx0][1]);
          if (d > maxDist) {
            maxDist = d;
            oppIdx = k;
          }
        }
        anchors = idx0 < oppIdx ? [idx0, oppIdx] : [oppIdx, idx0];
      }

      let keptIndices: number[] = [];
      for (let a = 0; a < anchors.length; a++) {
        const sIdx = anchors[a];
        const eIdx = anchors[(a + 1) % anchors.length];
        keptIndices.push(sIdx);
        rdpRangeIndices(smoothed, sIdx, eIdx, rdpEps, keptIndices);
      }

      // Consolidate only genuinely collinear straight spans (maxDev <= 0.018mm, cosTurn > 0.998)
      let changed = true;
      while (changed && keptIndices.length > 3) {
        changed = false;
        const mLen = keptIndices.length;
        for (let k = 0; k < mLen; k++) {
          const idxPrev = keptIndices[(k - 1 + mLen) % mLen];
          const idxCurr = keptIndices[k];
          const idxNext = keptIndices[(k + 1) % mLen];
          if (isSharpCorner[idxCurr]) continue;

          const pPrev = smoothed[idxPrev];
          const pCurr = smoothed[idxCurr];
          const pNext = smoothed[idxNext];
          const v1x = pCurr[0] - pPrev[0], v1y = pCurr[1] - pPrev[1];
          const v2x = pNext[0] - pCurr[0], v2y = pNext[1] - pCurr[1];
          const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
          const cosTurn = l1 > 1e-4 && l2 > 1e-4 ? (v1x * v2x + v1y * v2y) / (l1 * l2) : 1;

          if (cosTurn > 0.998) {
            const count = (idxNext - idxPrev + loopLen) % loopLen;
            let maxDev = 0;
            for (let step = 1; step < count; step++) {
              const testIdx = (idxPrev + step) % loopLen;
              const d = perpDistMm(smoothed[testIdx], pPrev, pNext);
              if (d > maxDev) maxDev = d;
            }
            if (maxDev <= 0.018) {
              keptIndices.splice(k, 1);
              changed = true;
              break;
            }
          }
        }
      }

      if (keptIndices.length < 3) continue;

      const K = keptIndices.length;
      const dxfLoopPts: [number, number][] = [];
      let svgPathCmds = `M ${smoothed[keptIndices[0]][0].toFixed(2)} ${smoothed[keptIndices[0]][1].toFixed(2)}`;

      for (let k = 0; k < K; k++) {
        const iA = keptIndices[k];
        const iB = keptIndices[(k + 1) % K];
        const pA = smoothed[iA];
        const pB = smoothed[iB];
        const chordL = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);

        const spanSteps = (iB - iA + loopLen) % loopLen;
        let maxSpanDev = 0;
        for (let s = 1; s < spanSteps; s++) {
          const d = perpDistMm(smoothed[(iA + s) % loopLen], pA, pB);
          if (d > maxSpanDev) maxSpanDev = d;
        }

        // Check both fine contour sharp-corner flags AND kept-polygon junction angle to eliminate stem-end spikes
        const pPrevKept = smoothed[keptIndices[(k - 1 + K) % K]];
        const pNextKept = smoothed[keptIndices[(k + 2) % K]];
        const inDx = pA[0] - pPrevKept[0], inDy = pA[1] - pPrevKept[1];
        const chDx = pB[0] - pA[0], chDy = pB[1] - pA[1];
        const outDx = pNextKept[0] - pB[0], outDy = pNextKept[1] - pB[1];
        const inLen = Math.hypot(inDx, inDy);
        const outLen = Math.hypot(outDx, outDy);
        const cosAtA = inLen > 1e-4 && chordL > 1e-4 ? (inDx * chDx + inDy * chDy) / (inLen * chordL) : 1;
        const cosAtB = chordL > 1e-4 && outLen > 1e-4 ? (chDx * outDx + chDy * outDy) / (chordL * outLen) : 1;

        const cornerAtA = isSharpCorner[iA] === 1 || cosAtA < 0.72;
        const cornerAtB = isSharpCorner[iB] === 1 || cosAtB < 0.72;
        const isStraightSpan =
          maxSpanDev <= 0.028 ||
          (cornerAtA && cornerAtB && maxSpanDev <= 0.048) ||
          chordL < 0.25;

        if (isStraightSpan) {
          // Exact straight line segment — eliminates Bezier overshoot loops on short flat stem ends
          dxfLoopPts.push([Number(pA[0].toFixed(3)), Number(pA[1].toFixed(3))]);
          svgPathCmds += ` L ${pB[0].toFixed(2)} ${pB[1].toFixed(2)}`;
        } else {
          // Smooth curve span: push dense smoothed points for DXF arc-bulge fitting
          dxfLoopPts.push([Number(pA[0].toFixed(3)), Number(pA[1].toFixed(3))]);
          for (let s = 1; s < spanSteps; s++) {
            const pt = smoothed[(iA + s) % loopLen];
            const prev = dxfLoopPts[dxfLoopPts.length - 1];
            if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= 0.11) {
              dxfLoopPts.push([Number(pt[0].toFixed(3)), Number(pt[1].toFixed(3))]);
            }
          }

          // Chord-clamped Catmull-Rom Cubic Bezier (strictly bounded <= 0.33 * chordL so tangents never spike)
          const p0 = cornerAtA ? pA : pPrevKept;
          const p3 = cornerAtB ? pB : pNextKept;
          const maxHandle = chordL * 0.33;
          const dirX = chordL > 1e-5 ? chDx / chordL : 0;
          const dirY = chordL > 1e-5 ? chDy / chordL : 0;

          let h1x = (pB[0] - p0[0]) * 0.18;
          let h1y = (pB[1] - p0[1]) * 0.18;
          const h1Len = Math.hypot(h1x, h1y);
          if (h1Len > maxHandle && h1Len > 1e-5) {
            const s1 = maxHandle / h1Len;
            h1x *= s1;
            h1y *= s1;
          }
          if (h1x * dirX + h1y * dirY < 0) {
            h1x = chDx * 0.22;
            h1y = chDy * 0.22;
          }

          let h2x = -(p3[0] - pA[0]) * 0.18;
          let h2y = -(p3[1] - pA[1]) * 0.18;
          const h2Len = Math.hypot(h2x, h2y);
          if (h2Len > maxHandle && h2Len > 1e-5) {
            const s2 = maxHandle / h2Len;
            h2x *= s2;
            h2y *= s2;
          }
          if (h2x * -dirX + h2y * -dirY < 0) {
            h2x = -chDx * 0.22;
            h2y = -chDy * 0.22;
          }

          const c1x = pA[0] + h1x;
          const c1y = pA[1] + h1y;
          const c2x = pB[0] + h2x;
          const c2y = pB[1] + h2y;
          svgPathCmds += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${pB[0].toFixed(2)} ${pB[1].toFixed(2)}`;
        }
      }

      svgPathCmds += ' Z';
      if (dxfLoopPts.length >= 3) {
        dxfPolylines.push(dxfLoopPts);
        svgSubPaths.push(svgPathCmds);
      }
    }

    const result: TracedArabicVectorResult = {
      svgPathD: svgSubPaths.join(' '),
      dxfPolylines,
      fittedFontSizeMm,
      maxAllowableFontSizeMm,
      inkWidthMm: Number(finalInkWidthMm.toFixed(2)),
      inkHeightMm: Number(finalInkHeightMm.toFixed(2)),
    };

    if (isFontLoaded && result.svgPathD.length > 0) {
      if (arabicVectorCache.size > 80) {
        const firstKey = arabicVectorCache.keys().next().value;
        if (firstKey) arabicVectorCache.delete(firstKey);
      }
      arabicVectorCache.set(cacheKey, result);
    }
    return result;
  }

  static buildStickBottomPath(
    halfStick: number,
    stickBottomY: number,
    stickLen: number,
    stickEndType: string
  ): string {
    const endMode = String(stickEndType || 'نهاية مدببة');
    if (endMode.includes('مستقيمة') || endMode.includes('Flat')) {
      return `L ${halfStick.toFixed(2)} ${stickBottomY.toFixed(2)} L ${(-halfStick).toFixed(2)} ${stickBottomY.toFixed(2)}`;
    }
    if (endMode.includes('مدببة') || endMode.includes('Spike') || endMode.includes('Pointed')) {
      const spikeH = Math.min(stickLen * 0.4, Math.max(halfStick * 2.4, 8));
      const shoulderY = stickBottomY - spikeH;
      return `L ${halfStick.toFixed(2)} ${shoulderY.toFixed(2)} L 0 ${stickBottomY.toFixed(2)} L ${(-halfStick).toFixed(2)} ${shoulderY.toFixed(2)}`;
    }
    // Standard Rounded Tip
    const tipR = halfStick;
    return `L ${halfStick.toFixed(2)} ${(stickBottomY - tipR).toFixed(2)} A ${tipR.toFixed(2)} ${tipR.toFixed(2)} 0 0 1 ${(-halfStick).toFixed(2)} ${(stickBottomY - tipR).toFixed(2)}`;
  }

  static buildStickBottomDxfPoints(
    halfStick: number,
    stickBottomY: number,
    stickLen: number,
    stickEndType: string
  ): [number, number][] {
    const endMode = String(stickEndType || 'نهاية مدببة');
    if (endMode.includes('مستقيمة') || endMode.includes('Flat')) {
      return [
        [-halfStick, stickBottomY],
        [halfStick, stickBottomY],
      ];
    }
    if (endMode.includes('مدببة') || endMode.includes('Spike') || endMode.includes('Pointed')) {
      const spikeH = Math.min(stickLen * 0.4, Math.max(halfStick * 2.4, 8));
      const shoulderY = stickBottomY - spikeH;
      return [
        [-halfStick, shoulderY],
        [0, stickBottomY],
        [halfStick, shoulderY],
      ];
    }
    return [
      [-halfStick, stickBottomY - halfStick],
      [0, stickBottomY],
      [halfStick, stickBottomY - halfStick],
    ];
  }

  static buildStickBottomClockwisePoints(
    halfStick: number,
    stickBottomY: number,
    stickLen: number,
    stickEndType: string
  ): [number, number][] {
    const endMode = String(stickEndType || 'نهاية مدببة');
    if (endMode.includes('مستقيمة') || endMode.includes('Flat')) {
      return [
        [Number(halfStick.toFixed(2)), Number(stickBottomY.toFixed(2))],
        [Number((-halfStick).toFixed(2)), Number(stickBottomY.toFixed(2))],
      ];
    }
    if (endMode.includes('مدببة') || endMode.includes('Spike') || endMode.includes('Pointed')) {
      const spikeH = Math.min(stickLen * 0.4, Math.max(halfStick * 2.4, 8));
      const shoulderY = stickBottomY - spikeH;
      return [
        [Number(halfStick.toFixed(2)), Number(shoulderY.toFixed(2))],
        [0, Number(stickBottomY.toFixed(2))],
        [Number((-halfStick).toFixed(2)), Number(shoulderY.toFixed(2))],
      ];
    }
    const tipR = halfStick;
    const cy = stickBottomY - tipR;
    const pts: [number, number][] = [];
    const arcSteps = 8;
    for (let i = 0; i <= arcSteps; i++) {
      const angle = (i / arcSteps) * Math.PI;
      pts.push([
        Number((tipR * Math.cos(angle)).toFixed(2)),
        Number((cy + tipR * Math.sin(angle)).toFixed(2)),
      ]);
    }
    return pts;
  }

  /**
   * توليد مسار الأوفسيت الحر المحيط بالاسم (Organic Text Contour Offset)
   * يعتمد على حقل المسافة الإقليدية الدقيق (2D Euclidean Distance Transform) ومركز الحبر الفعلي (inkCenterX, inkCenterY)
   * لضمان بقاء النص دائماً في المنتصف الهندسي الدقيق للأوفسيت من جميع الجهات
   */
  static generateTextContourOffset(opts: {
    rawText: string;
    fontOption: string;
    effectiveFontSizeMm: number;
    wordSpacingMm: number;
    offsetMm: number;
    centerYOffsetMm?: number;
    addStick?: boolean;
    stickWidthMm?: number;
    stickLengthMm?: number;
    stickEndType?: string;
    isHollowBridge?: boolean;
    topHoleRadiusMm?: number;
  }): {
    outerSvgPathD: string;
    innerHollowSvgPathD: string;
    outerDxfPoints: [number, number][];
    innerHollowDxfPolylines: [number, number][][];
    minXMm: number;
    maxXMm: number;
    minYMm: number;
    maxYMm: number;
    topHoleCenterYMm: number;
  } {
    const text = String(opts.rawText || '').trim() || 'أكسيس لاب';
    const spec = this.resolveFontSpec(opts.fontOption);
    const fontSizeMm = Math.max(10, Number(opts.effectiveFontSizeMm) || 38);
    const wordSpacingMm = Math.max(0.5, Number(opts.wordSpacingMm ?? 4));
    const offsetMm = Math.max(1.5, Number(opts.offsetMm) || 7);
    const centerYOffsetMm = Number(opts.centerYOffsetMm || 0);
    const addStick = Boolean(opts.addStick);
    const stickW = Math.max(2, Number(opts.stickWidthMm) || 7);
    const stickLen = Math.max(12, Number(opts.stickLengthMm) || 85);
    const stickEndType = String(opts.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
    const isHollowBridge = Boolean(opts.isHollowBridge);
    const topHoleR = Math.max(0, Number(opts.topHoleRadiusMm) || 0);
    const halfStick = stickW / 2;

    const wordLayouts = this.layoutArabicWordsNonOverlapping(text, spec, fontSizeMm, wordSpacingMm);
    let minWordEdge = -fontSizeMm * 1.2;
    let maxWordEdge = fontSizeMm * 1.2;
    if (wordLayouts.length > 0) {
      minWordEdge = Infinity;
      maxWordEdge = -Infinity;
      for (const item of wordLayouts) {
        minWordEdge = Math.min(minWordEdge, item.xMm - item.widthMm / 2);
        maxWordEdge = Math.max(maxWordEdge, item.xMm + item.widthMm / 2);
      }
    }
    const spanW = Math.max(28, maxWordEdge - minWordEdge);

    const buildFallback = () => {
      const rx = spanW / 2 + offsetMm;
      const ry = fontSizeMm * 0.65 + offsetMm;
      const pts: [number, number][] = [];
      const steps = 48;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        pts.push([Number((rx * Math.cos(a)).toFixed(2)), Number((centerYOffsetMm + ry * Math.sin(a)).toFixed(2))]);
      }
      const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ') + ' Z';
      return {
        outerSvgPathD: d,
        innerHollowSvgPathD: '',
        outerDxfPoints: pts,
        innerHollowDxfPolylines: [],
        minXMm: -rx,
        maxXMm: rx,
        minYMm: centerYOffsetMm - ry,
        maxYMm: centerYOffsetMm + ry + (addStick ? stickLen : 0),
        topHoleCenterYMm: centerYOffsetMm - ry + topHoleR + 3,
      };
    };

    if (typeof document === 'undefined') {
      return buildFallback();
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return buildFallback();
    }

    const pxPerMm = 6.0;
    const basePxSize = Math.max(32, Math.round(fontSizeMm * pxPerMm));
    const effectiveOffsetMm = isHollowBridge ? offsetMm + 2.2 : offsetMm;
    const offsetPx = Math.max(4, effectiveOffsetMm * pxPerMm);
    const padMm = effectiveOffsetMm * 2.6 + (topHoleR > 0 ? topHoleR * 2.6 + 10 : 14);

    const cw = Math.min(2800, Math.max(240, Math.ceil((spanW + padMm * 2) * pxPerMm)));
    const ch = Math.min(1400, Math.max(200, Math.ceil((fontSizeMm * 2.4 + padMm * 2) * pxPerMm)));
    canvas.width = cw;
    canvas.height = ch;

    const cx = cw / 2;
    const cy = ch / 2;
    const fontString = `${spec.style} ${spec.weight} ${basePxSize}px ${spec.familyCss}`;

    // Step 1: Render pure un-dilated text first to lock the exact same inkCenterX & inkCenterY as traceArabicTextToVector
    ctx.clearRect(0, 0, cw, ch);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = fontString;
    ctx.fillStyle = '#ffffff';

    for (const item of wordLayouts) {
      const wx = cx + item.xMm * pxPerMm;
      ctx.fillText(item.word, wx, cy);
    }

    const rawImg = ctx.getImageData(0, 0, cw, ch).data;
    let rawMinX = cw;
    let rawMinY = ch;
    let rawMaxX = 0;
    let rawMaxY = 0;
    let hasRawInk = false;

    for (let y = 0; y < ch; y++) {
      const rowOff = y * cw * 4;
      for (let x = 0; x < cw; x++) {
        if (rawImg[rowOff + x * 4 + 3] > 80) {
          if (x < rawMinX) rawMinX = x;
          if (x > rawMaxX) rawMaxX = x;
          if (y < rawMinY) rawMinY = y;
          if (y > rawMaxY) rawMaxY = y;
          hasRawInk = true;
        }
      }
    }

    if (!hasRawInk) {
      return buildFallback();
    }

    // Exact un-dilated text ink center — 100% identical to traceArabicTextToVector
    const inkCenterX = (rawMinX + rawMaxX) / 2;
    const inkCenterY = (rawMinY + rawMaxY) / 2;

    const padPx = Math.ceil(offsetPx + (topHoleR > 0 ? (topHoleR * 2.4 + 6) * pxPerMm : 8));
    const x0 = Math.max(0, rawMinX - padPx);
    const y0 = Math.max(0, rawMinY - padPx);
    const x1 = Math.min(cw - 1, rawMaxX + padPx);
    const y1 = Math.min(ch - 1, rawMaxY + padPx);
    const gw = x1 - x0 + 1;
    const gh = y1 - y0 + 1;

    // Step 2: Build seed foreground mask from un-dilated text + strictly internal dot/word connectors
    const seed = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      const py = y0 + gy;
      const rowOff = py * cw * 4;
      for (let gx = 0; gx < gw; gx++) {
        const px = x0 + gx;
        if (rawImg[rowOff + px * 4 + 3] > 80) {
          seed[gy * gw + gx] = 1;
        }
      }
    }

    // 2a. Connect detached Arabic dots vertically strictly between existing ink pixels in the same column
    const maxVerticalDotGapPx = Math.round((fontSizeMm * 0.55 + effectiveOffsetMm * 1.5) * pxPerMm);
    for (let gx = 1; gx < gw - 1; gx++) {
      let prevOneY = -1;
      for (let gy = 1; gy < gh - 1; gy++) {
        if (seed[gy * gw + gx] === 1) {
          if (prevOneY !== -1 && gy - prevOneY > 1 && gy - prevOneY <= maxVerticalDotGapPx) {
            for (let fillY = prevOneY + 1; fillY < gy; fillY++) {
              seed[fillY * gw + gx] = 1;
            }
          }
          prevOneY = gy;
        }
      }
    }

    // 2b. Connect adjacent words horizontally strictly between facing inner ink edges within the central band
    const maxHorizontalWordGapPx = Math.round((wordSpacingMm * 1.6 + fontSizeMm * 0.55 + effectiveOffsetMm * 1.8) * pxPerMm);
    const bandCenterGy = Math.round(inkCenterY - y0);
    const bandHalfHeightPx = Math.max(
      Math.round(offsetPx * 0.65),
      Math.round((rawMaxY - rawMinY) * 0.16)
    );
    const bandYStart = Math.max(1, bandCenterGy - bandHalfHeightPx);
    const bandYEnd = Math.min(gh - 2, bandCenterGy + bandHalfHeightPx);

    for (let gy = bandYStart; gy <= bandYEnd; gy++) {
      let prevOneX = -1;
      for (let gx = 1; gx < gw - 1; gx++) {
        if (seed[gy * gw + gx] === 1) {
          if (prevOneX !== -1 && gx - prevOneX > 1 && gx - prevOneX <= maxHorizontalWordGapPx) {
            for (let fillX = prevOneX + 1; fillX < gx; fillX++) {
              seed[gy * gw + fillX] = 1;
            }
          }
          prevOneX = gx;
        }
      }
    }

    // Step 3: Exact 2D Separable Euclidean Distance Transform (Felzenszwalb & Huttenlocher)
    const INF = 1e12;
    const dCol = new Float64Array(gw * gh);
    for (let gx = 0; gx < gw; gx++) {
      let dist = INF;
      for (let gy = 0; gy < gh; gy++) {
        if (seed[gy * gw + gx] === 1) dist = 0;
        else if (dist < INF) dist += 1;
        dCol[gy * gw + gx] = dist < INF ? dist * dist : INF;
      }
      dist = INF;
      for (let gy = gh - 1; gy >= 0; gy--) {
        if (seed[gy * gw + gx] === 1) dist = 0;
        else if (dist < INF) dist += 1;
        const dSq = dist < INF ? dist * dist : INF;
        if (dSq < dCol[gy * gw + gx]) {
          dCol[gy * gw + gx] = dSq;
        }
      }
    }

    const distField = new Float32Array(gw * gh);
    const vEnv = new Int32Array(gw + 1);
    const zEnv = new Float64Array(gw + 2);
    for (let gy = 0; gy < gh; gy++) {
      const rowOff = gy * gw;
      let k = 0;
      vEnv[0] = 0;
      zEnv[0] = -INF;
      zEnv[1] = INF;
      for (let q = 1; q < gw; q++) {
        const fq = dCol[rowOff + q];
        let s = (fq + q * q - (dCol[rowOff + vEnv[k]] + vEnv[k] * vEnv[k])) / (2 * q - 2 * vEnv[k]);
        while (s <= zEnv[k]) {
          k--;
          s = (fq + q * q - (dCol[rowOff + vEnv[k]] + vEnv[k] * vEnv[k])) / (2 * q - 2 * vEnv[k]);
        }
        k++;
        vEnv[k] = q;
        zEnv[k] = s;
        zEnv[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < gw; q++) {
        while (zEnv[k + 1] < q) k++;
        const dx = q - vEnv[k];
        const dSq = dx * dx + dCol[rowOff + vEnv[k]];
        distField[rowOff + q] = Math.sqrt(dSq);
      }
    }

    // Optional top hanging lug fusion at x = inkCenterX (so lug is also centered on the text!)
    let topHoleCenterYMm = (rawMinY - offsetPx - inkCenterY) / pxPerMm + centerYOffsetMm + topHoleR + 3;
    if (topHoleR > 0) {
      const centerGx = Math.max(0, Math.min(gw - 1, Math.round(inkCenterX - x0)));
      const bandHalfPx = Math.max(6, Math.round(topHoleR * pxPerMm));
      let topContourGy = Math.max(0, Math.round(rawMinY - offsetPx - y0));
      for (
        let gx = Math.max(0, centerGx - bandHalfPx);
        gx <= Math.min(gw - 1, centerGx + bandHalfPx);
        gx++
      ) {
        for (let gy = 0; gy < gh; gy++) {
          if (distField[gy * gw + gx] <= offsetPx) {
            if (gy < topContourGy) topContourGy = gy;
            break;
          }
        }
      }
      const lugOuterR = (topHoleR + Math.max(3.2, effectiveOffsetMm * 0.52)) * pxPerMm;
      const lugGy = Math.max(lugOuterR + 3, topContourGy - topHoleR * 0.35 * pxPerMm);
      topHoleCenterYMm = Number(((y0 + lugGy - inkCenterY) / pxPerMm + centerYOffsetMm).toFixed(2));

      for (let gy = 0; gy < gh; gy++) {
        const dy = gy - lugGy;
        const rowOff = gy * gw;
        for (let gx = 0; gx < gw; gx++) {
          const dx = gx - centerGx;
          const dLug = Math.hypot(dx, dy) - lugOuterR + offsetPx;
          if (dLug < distField[rowOff + gx]) {
            distField[rowOff + gx] = dLug;
          }
        }
      }
    }

    // Fill internal pinholes inside the iso = offsetPx contour via BFS exterior flood-fill from border (0,0)
    const exterior = new Uint8Array(gw * gh);
    const queue = new Int32Array(gw * gh);
    let qHead = 0;
    let qTail = 0;
    exterior[0] = 1;
    queue[qTail++] = 0;

    while (qHead < qTail) {
      const curr = queue[qHead++];
      const cxGrid = curr % gw;
      const cyGrid = (curr - cxGrid) / gw;

      if (cxGrid > 0) {
        const n = curr - 1;
        if (!exterior[n] && distField[n] > offsetPx) {
          exterior[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cxGrid < gw - 1) {
        const n = curr + 1;
        if (!exterior[n] && distField[n] > offsetPx) {
          exterior[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cyGrid > 0) {
        const n = curr - gw;
        if (!exterior[n] && distField[n] > offsetPx) {
          exterior[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cyGrid < gh - 1) {
        const n = curr + gw;
        if (!exterior[n] && distField[n] > offsetPx) {
          exterior[n] = 1;
          queue[qTail++] = n;
        }
      }
    }

    const solidDistField = new Float32Array(gw * gh);
    for (let i = 0; i < solidDistField.length; i++) {
      solidDistField[i] = !exterior[i] && distField[i] > offsetPx ? offsetPx * 0.45 : distField[i];
    }

    // Sub-pixel iso-contour extraction from a distance field at targetIsoPx, mapped relative to (inkCenterX, inkCenterY)
    const extractIsoLoopsFromDistanceField = (
      field: Float32Array,
      targetIsoPx: number
    ): [number, number][][] => {
      const interp = (dA: number, dB: number): number => {
        const diff = dB - dA;
        if (Math.abs(diff) < 1e-4) return 0.5;
        return Math.max(0.02, Math.min(0.98, (targetIsoPx - dA) / diff));
      };

      interface IsoSeg {
        startKey: string;
        endKey: string;
        x1: number;
        y1: number;
        x2: number;
        y2: number;
      }
      const segs: IsoSeg[] = [];

      for (let gy = 0; gy < gh - 1; gy++) {
        for (let gx = 0; gx < gw - 1; gx++) {
          const dTL = field[gy * gw + gx];
          const dTR = field[gy * gw + (gx + 1)];
          const dBR = field[(gy + 1) * gw + (gx + 1)];
          const dBL = field[(gy + 1) * gw + gx];

          const tl = dTL <= targetIsoPx ? 1 : 0;
          const tr = dTR <= targetIsoPx ? 1 : 0;
          const br = dBR <= targetIsoPx ? 1 : 0;
          const bl = dBL <= targetIsoPx ? 1 : 0;
          const state = (tl << 3) | (tr << 2) | (br << 1) | bl;
          if (state === 0 || state === 15) continue;

          const topX = gx + interp(dTL, dTR);
          const topY = gy;
          const topKey = `H:${gx},${gy}`;

          const rightX = gx + 1;
          const rightY = gy + interp(dTR, dBR);
          const rightKey = `V:${gx + 1},${gy}`;

          const botX = gx + interp(dBL, dBR);
          const botY = gy + 1;
          const botKey = `H:${gx},${gy + 1}`;

          const leftX = gx;
          const leftY = gy + interp(dTL, dBL);
          const leftKey = `V:${gx},${gy}`;

          switch (state) {
            case 1:
              segs.push({ startKey: leftKey, endKey: botKey, x1: leftX, y1: leftY, x2: botX, y2: botY });
              break;
            case 2:
              segs.push({ startKey: botKey, endKey: rightKey, x1: botX, y1: botY, x2: rightX, y2: rightY });
              break;
            case 3:
              segs.push({ startKey: leftKey, endKey: rightKey, x1: leftX, y1: leftY, x2: rightX, y2: rightY });
              break;
            case 4:
              segs.push({ startKey: rightKey, endKey: topKey, x1: rightX, y1: rightY, x2: topX, y2: topY });
              break;
            case 5:
              segs.push({ startKey: leftKey, endKey: topKey, x1: leftX, y1: leftY, x2: topX, y2: topY });
              segs.push({ startKey: rightKey, endKey: botKey, x1: rightX, y1: rightY, x2: botX, y2: botY });
              break;
            case 6:
              segs.push({ startKey: botKey, endKey: topKey, x1: botX, y1: botY, x2: topX, y2: topY });
              break;
            case 7:
              segs.push({ startKey: leftKey, endKey: topKey, x1: leftX, y1: leftY, x2: topX, y2: topY });
              break;
            case 8:
              segs.push({ startKey: topKey, endKey: leftKey, x1: topX, y1: topY, x2: leftX, y2: leftY });
              break;
            case 9:
              segs.push({ startKey: topKey, endKey: botKey, x1: topX, y1: topY, x2: botX, y2: botY });
              break;
            case 10:
              segs.push({ startKey: topKey, endKey: rightKey, x1: topX, y1: topY, x2: rightX, y2: rightY });
              segs.push({ startKey: botKey, endKey: leftKey, x1: botX, y1: botY, x2: leftX, y2: leftY });
              break;
            case 11:
              segs.push({ startKey: topKey, endKey: rightKey, x1: topX, y1: topY, x2: rightX, y2: rightY });
              break;
            case 12:
              segs.push({ startKey: rightKey, endKey: leftKey, x1: rightX, y1: rightY, x2: leftX, y2: leftY });
              break;
            case 13:
              segs.push({ startKey: rightKey, endKey: botKey, x1: rightX, y1: rightY, x2: botX, y2: botY });
              break;
            case 14:
              segs.push({ startKey: botKey, endKey: leftKey, x1: botX, y1: botY, x2: leftX, y2: leftY });
              break;
          }
        }
      }

      const startMap = new Map<string, number[]>();
      segs.forEach((seg, idx) => {
        const list = startMap.get(seg.startKey);
        if (list) list.push(idx);
        else startMap.set(seg.startKey, [idx]);
      });

      const used = new Uint8Array(segs.length);
      const loops: [number, number][][] = [];
      const taubinWeights = [0.46, -0.48, 0.46, -0.48, 0.42, -0.44];

      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue;
        used[i] = 1;
        const chain: [number, number][] = [
          [segs[i].x1, segs[i].y1],
          [segs[i].x2, segs[i].y2],
        ];
        let currKey = segs[i].endKey;
        const originKey = segs[i].startKey;

        let guard = 0;
        while (guard++ < 14000) {
          if (currKey === originKey) break;
          const candidates = startMap.get(currKey);
          if (!candidates || candidates.length === 0) break;
          let nextIdx = -1;
          for (const cIdx of candidates) {
            if (!used[cIdx]) {
              nextIdx = cIdx;
              break;
            }
          }
          if (nextIdx === -1) break;
          used[nextIdx] = 1;
          currKey = segs[nextIdx].endKey;
          chain.push([segs[nextIdx].x2, segs[nextIdx].y2]);
        }

        if (chain.length < 8) continue;
        if (currKey === originKey && chain.length > 3) {
          chain.pop();
        }

        // Convert to millimeters relative to the exact un-dilated text ink center (inkCenterX, inkCenterY)
        let smoothed: [number, number][] = chain.map(([gx, gy]) => [
          (x0 + gx - inkCenterX) / pxPerMm,
          (y0 + gy - inkCenterY) / pxPerMm + centerYOffsetMm,
        ]);

        // Shrinkage-free Taubin smoothing preserves the exact offsetMm radius
        for (const w of taubinWeights) {
          const nextPts: [number, number][] = [];
          const len = smoothed.length;
          for (let k = 0; k < len; k++) {
            const prev = smoothed[(k - 1 + len) % len];
            const curr = smoothed[k];
            const next = smoothed[(k + 1) % len];
            const avgX = 0.5 * (prev[0] + next[0]);
            const avgY = 0.5 * (prev[1] + next[1]);
            nextPts.push([
              curr[0] + w * (avgX - curr[0]),
              curr[1] + w * (avgY - curr[1]),
            ]);
          }
          smoothed = nextPts;
        }

        const simplified: [number, number][] = [];
        const minDistSq = 0.22 * 0.22;
        for (let k = 0; k < smoothed.length; k++) {
          const pt = smoothed[k];
          if (simplified.length === 0) {
            simplified.push([Number(pt[0].toFixed(3)), Number(pt[1].toFixed(3))]);
            continue;
          }
          const last = simplified[simplified.length - 1];
          const dx = pt[0] - last[0];
          const dy = pt[1] - last[1];
          if (dx * dx + dy * dy >= minDistSq) {
            simplified.push([Number(pt[0].toFixed(3)), Number(pt[1].toFixed(3))]);
          }
        }
        if (simplified.length >= 6) {
          loops.push(simplified);
        }
      }

      return loops;
    };

    const outerLoops = extractIsoLoopsFromDistanceField(solidDistField, offsetPx);
    if (outerLoops.length === 0) {
      return buildFallback();
    }

    outerLoops.sort((a, b) => b.length - a.length);
    let mainLoop = outerLoops[0];

    // Ensure clockwise orientation in SVG coordinates (+x right, +y down -> signedArea > 0)
    let area2 = 0;
    for (let i = 0; i < mainLoop.length; i++) {
      const p1 = mainLoop[i];
      const p2 = mainLoop[(i + 1) % mainLoop.length];
      area2 += p1[0] * p2[1] - p2[0] * p1[1];
    }
    if (area2 < 0) {
      mainLoop.reverse();
    }

    // Rotate mainLoop so index 0 is the topmost point near x = 0
    let topIdx = 0;
    let bestTopScore = Infinity;
    for (let i = 0; i < mainLoop.length; i++) {
      const score = mainLoop[i][1] + Math.abs(mainLoop[i][0]) * 0.15;
      if (score < bestTopScore) {
        bestTopScore = score;
        topIdx = i;
      }
    }
    if (topIdx > 0) {
      mainLoop = [...mainLoop.slice(topIdx), ...mainLoop.slice(0, topIdx)];
    }

    let cMinX = Infinity;
    let cMaxX = -Infinity;
    let cMinY = Infinity;
    let cMaxY = -Infinity;
    for (const [px, py] of mainLoop) {
      if (px < cMinX) cMinX = px;
      if (px > cMaxX) cMaxX = px;
      if (py < cMinY) cMinY = py;
      if (py > cMaxY) cMaxY = py;
    }

    // Seamlessly splice the geometric topper stick into the lowest boundary of the CW contour loop at x = ±safeHalfStick
    if (addStick) {
      const n = mainLoop.length;
      const maxContourHalfW = Math.max(1.2, Math.min(Math.abs(cMinX), Math.abs(cMaxX)) * 0.85);
      const safeHalfStick = Math.min(halfStick, maxContourHalfW);
      const stickCenterX = Math.max(cMinX + safeHalfStick * 1.15, Math.min(cMaxX - safeHalfStick * 1.15, (cMinX + cMaxX) * 0.5));
      const xR = stickCenterX + safeHalfStick;
      const xL = stickCenterX - safeHalfStick;

      const findLowestEdgeCross = (targetX: number): { idx: number; t: number; y: number } | null => {
        let best: { idx: number; t: number; y: number; rightToLeft: boolean } | null = null;
        for (let i = 0; i < n; i++) {
          const [x0, y0] = mainLoop[i];
          const [x1, y1] = mainLoop[(i + 1) % n];
          const dx = x1 - x0;
          if (Math.abs(dx) < 1e-6) continue;
          const tRaw = (targetX - x0) / dx;
          if (tRaw < -1e-5 || tRaw > 1 + 1e-5) continue;
          const t = Math.max(0, Math.min(1, tRaw));
          const y = y0 + t * (y1 - y0);
          const rightToLeft = dx < 0;
          if (
            !best ||
            y > best.y + 1e-4 ||
            (Math.abs(y - best.y) <= 1e-4 && rightToLeft && !best.rightToLeft)
          ) {
            best = { idx: i, t, y, rightToLeft };
          }
        }
        return best ? { idx: best.idx, t: best.t, y: best.y } : null;
      };

      const hitR = findLowestEdgeCross(xR);
      const hitL = findLowestEdgeCross(xL);
      if (hitR && hitL) {
        const ptR: [number, number] = [Number(xR.toFixed(2)), Number(hitR.y.toFixed(2))];
        const ptL: [number, number] = [Number(xL.toFixed(2)), Number(hitL.y.toFixed(2))];
        const anchorY = Math.max(hitR.y, hitL.y);
        const stickBottomY = Math.max(cMaxY, anchorY) + stickLen;
        const stickTipPts = this.buildStickBottomClockwisePoints(
          safeHalfStick,
          stickBottomY,
          stickLen,
          stickEndType
        ).map(([px, py]) => [Number((stickCenterX + px).toFixed(2)), py] as [number, number]);

        const spliced: [number, number][] = [ptL];
        const sameEdgeForward = hitL.idx === hitR.idx && hitR.t > hitL.t + 1e-5;
        if (!sameEdgeForward) {
          const startVert = (hitL.idx + 1) % n;
          const stopVert = (hitR.idx + 1) % n;
          let cur = startVert;
          let guard = 0;
          do {
            spliced.push(mainLoop[cur]);
            cur = (cur + 1) % n;
            guard++;
          } while (cur !== stopVert && guard <= n);
        }
        spliced.push(ptR, ...stickTipPts);

        const dedup: [number, number][] = [];
        for (const p of spliced) {
          const prev = dedup[dedup.length - 1];
          if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.01) {
            dedup.push(p);
          }
        }
        mainLoop = dedup;
        cMaxY = stickBottomY;
      }
    }

    const outerSvgPathD =
      mainLoop.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';

    // Optional Hollow Bridge inner contour cutout windows when "إطار مفرغ متصل (Hollow Bridge)" is chosen
    let innerHollowSvgPathD = '';
    const innerHollowDxfPolylines: [number, number][][] = [];
    if (isHollowBridge && offsetMm >= 3.5) {
      const innerIsoPx = Math.max(3, offsetMm * 0.55 * pxPerMm);
      const bridgeHalfPx = Math.max(4, Math.round(Math.max(2.2, offsetMm * 0.36) * pxPerMm));
      const innerField = new Float32Array(distField);
      const bridgeTopGy = Math.max(0, Math.round(inkCenterY - y0 - bridgeHalfPx));
      const bridgeBotGy = Math.min(gh - 1, Math.round(inkCenterY - y0 + bridgeHalfPx));
      for (let gy = bridgeTopGy; gy <= bridgeBotGy; gy++) {
        const rowOff = gy * gw;
        for (let gx = 0; gx < gw; gx++) {
          innerField[rowOff + gx] = innerIsoPx + 10;
        }
      }

      const innerLoops = extractIsoLoopsFromDistanceField(innerField, innerIsoPx);
      const innerSubPaths: string[] = [];
      for (const iloop of innerLoops) {
        if (iloop.length < 8) continue;
        innerHollowDxfPolylines.push(iloop);
        innerSubPaths.push(
          iloop.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z'
        );
      }
      innerHollowSvgPathD = innerSubPaths.join(' ');
    }

    return {
      outerSvgPathD,
      innerHollowSvgPathD,
      outerDxfPoints: mainLoop,
      innerHollowDxfPolylines,
      minXMm: Number(cMinX.toFixed(1)),
      maxXMm: Number(cMaxX.toFixed(1)),
      minYMm: Number(cMinY.toFixed(1)),
      maxYMm: Number(cMaxY.toFixed(1)),
      topHoleCenterYMm,
    };
  }

  static generateClassicTopper(params: Record<string, any>): EngineOutput {
    const text = String(params.text || 'مبروك التخرج');
    const fontSpec = this.resolveFontSpec(params.font);
    const requestedFontSize = Math.max(12, Number(params.fontSize) || 42);
    const shapeType = String(params.shapeType || 'بيضاوي (Oval)');
    const isCircle = shapeType.includes('دائري') || shapeType === 'circle';
    const isRoundRect = shapeType.includes('مستطيل') || shapeType === 'roundRect';
    const isHexagon = shapeType.includes('سداسي') || shapeType === 'hexagon';
    const isTextContour = shapeType.includes('أوفسيت حر') || shapeType === 'contour';

    const w = Math.max(50, Number(params.shapeWidth) || 180);
    const h = isCircle ? w : Math.max(35, Number(params.shapeHeight) || 95);
    const offset = Math.max(2, Number(params.offset) || 7);
    const addStick = params.addStick === 'نعم' || params.addStick === true;
    const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
    const stickLen = Math.max(15, Number(params.stickLength) || 95);
    const stickW = Math.max(2, Math.min(w * 0.45, Number(params.stickWidth) || 7));
    const textMode = String(params.textMode || 'مسار قص متصل (Welded Cut)');
    const isHollowBridge = textMode.includes('مفرغ');
    const isEngraveMode = textMode.includes('حفر');

    const rx = w / 2;
    const ry = h / 2;
    const halfStick = stickW / 2;
    const stickBottomY = ry + stickLen;
    const stickBottomSeg = this.buildStickBottomPath(halfStick, stickBottomY, stickLen, stickEndType);
    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [];

    // Compute strict inner shape safe bounds & FontAutoScaler max font size so text NEVER overflows outside the frame
    const shapeKind: 'oval' | 'circle' | 'roundRect' | 'hexagon' | 'contour' = isTextContour
      ? 'contour'
      : isCircle
      ? 'circle'
      : isRoundRect
      ? 'roundRect'
      : isHexagon
      ? 'hexagon'
      : 'oval';

    const wordSpacingMm = Math.max(0.5, Number(params.wordSpacing ?? 4));
    const autoScaled = FontAutoScaler.calculateMaxFontSize({
      text,
      fontOption: params.font,
      requestedFontSizeMm: requestedFontSize,
      shapeType: shapeKind,
      widthMm: w,
      heightMm: h,
      offsetMm: isHollowBridge ? offset + 3 : offset,
      autoScaleMode: params.autoScaleFont,
      wordSpacingMm,
    });

    const traced = this.traceArabicTextToVector(
      text,
      params.font,
      autoScaled.effectiveFontSizeMm,
      autoScaled.safeWidthMm,
      autoScaled.safeHeightMm,
      autoScaled.centerYOffsetMm,
      0,
      wordSpacingMm
    );

    const effectiveFontSize = traced.fittedFontSizeMm;

    let contourResult: ReturnType<typeof TopperAndHoopEngine.generateTextContourOffset> | null = null;
    if (isTextContour) {
      contourResult = this.generateTextContourOffset({
        rawText: text,
        fontOption: params.font,
        effectiveFontSizeMm: effectiveFontSize,
        wordSpacingMm,
        offsetMm: offset,
        centerYOffsetMm: autoScaled.centerYOffsetMm,
        addStick,
        stickWidthMm: stickW,
        stickLengthMm: stickLen,
        stickEndType,
        isHollowBridge,
      });
    }

    // Inner clip shape to guarantee zero visual protrusion even if fallback text renders
    const clipId = `topper-inner-clip-${Math.round(w)}-${Math.round(h)}-${Math.round(offset)}`;
    const clipRx = Math.max(10, rx - (isHollowBridge ? offset + 1.5 : 3.5));
    const clipRy = Math.max(8, ry - (isHollowBridge ? offset + 1.5 : 3.5));
    let clipShapeEl = `<ellipse cx="0" cy="0" rx="${clipRx.toFixed(1)}" ry="${clipRy.toFixed(1)}" />`;
    if (isRoundRect) {
      const cr = Math.max(2, Math.min(clipRx * 0.35, clipRy * 0.35, 16));
      clipShapeEl = `<rect x="${(-clipRx).toFixed(1)}" y="${(-clipRy).toFixed(1)}" width="${(clipRx * 2).toFixed(1)}" height="${(clipRy * 2).toFixed(1)}" rx="${cr.toFixed(1)}" />`;
    } else if (isHexagon) {
      const sx = clipRx * 0.65;
      clipShapeEl = `<polygon points="${(-sx).toFixed(1)},${(-clipRy).toFixed(1)} ${sx.toFixed(1)},${(-clipRy).toFixed(1)} ${clipRx.toFixed(1)},0 ${sx.toFixed(1)},${clipRy.toFixed(1)} ${(-sx).toFixed(1)},${clipRy.toFixed(1)} ${(-clipRx).toFixed(1)},0" />`;
    } else if (isTextContour && contourResult) {
      const cwClip = Math.max(w, contourResult.maxXMm - contourResult.minXMm + offset * 2);
      const chClip = Math.max(h, contourResult.maxYMm - contourResult.minYMm + offset * 2);
      clipShapeEl = `<rect x="${(-cwClip / 2).toFixed(1)}" y="${(-chClip / 2).toFixed(1)}" width="${cwClip.toFixed(1)}" height="${chClip.toFixed(1)}" />`;
    }

    let outerShapeSvg = '';
    let innerHollowSvg = '';

    if (isTextContour && contourResult) {
      outerShapeSvg = `<path d="${contourResult.outerSvgPathD}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" data-layer="CUT" />`;
      if (contourResult.innerHollowSvgPathD) {
        innerHollowSvg = `<path d="${contourResult.innerHollowSvgPathD}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      }
    } else if (isRoundRect) {
      const cornerR = Math.min(rx * 0.35, ry * 0.35, 18);
      if (addStick) {
        const d = [
          `M ${(-halfStick).toFixed(2)} ${ry.toFixed(2)}`,
          `L ${(-rx + cornerR).toFixed(2)} ${ry.toFixed(2)}`,
          `A ${cornerR} ${cornerR} 0 0 1 ${(-rx).toFixed(2)} ${(ry - cornerR).toFixed(2)}`,
          `L ${(-rx).toFixed(2)} ${(-ry + cornerR).toFixed(2)}`,
          `A ${cornerR} ${cornerR} 0 0 1 ${(-rx + cornerR).toFixed(2)} ${(-ry).toFixed(2)}`,
          `L ${(rx - cornerR).toFixed(2)} ${(-ry).toFixed(2)}`,
          `A ${cornerR} ${cornerR} 0 0 1 ${rx.toFixed(2)} ${(-ry + cornerR).toFixed(2)}`,
          `L ${rx.toFixed(2)} ${(ry - cornerR).toFixed(2)}`,
          `A ${cornerR} ${cornerR} 0 0 1 ${(rx - cornerR).toFixed(2)} ${ry.toFixed(2)}`,
          `L ${halfStick.toFixed(2)} ${ry.toFixed(2)}`,
          stickBottomSeg,
          `Z`,
        ].join(' ');
        outerShapeSvg = `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      } else {
        outerShapeSvg = `<rect x="${-rx}" y="${-ry}" width="${w}" height="${h}" rx="${cornerR}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`;
      }
      if (isHollowBridge && rx > offset + 6 && ry > offset + 6) {
        const irx = rx - offset;
        const iry = ry - offset;
        const icr = Math.max(2, cornerR - offset * 0.5);
        innerHollowSvg = `<rect x="${-irx}" y="${-iry}" width="${irx * 2}" height="${iry * 2}" rx="${icr}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`;
      }
    } else if (isHexagon) {
      const hexTopY = -ry;
      const hexMidY = 0;
      const hexBotY = ry;
      const shoulderX = rx * 0.65;
      if (addStick) {
        const d = [
          `M ${(-halfStick).toFixed(2)} ${hexBotY.toFixed(2)}`,
          `L ${(-shoulderX).toFixed(2)} ${hexBotY.toFixed(2)}`,
          `L ${(-rx).toFixed(2)} ${hexMidY.toFixed(2)}`,
          `L ${(-shoulderX).toFixed(2)} ${hexTopY.toFixed(2)}`,
          `L ${shoulderX.toFixed(2)} ${hexTopY.toFixed(2)}`,
          `L ${rx.toFixed(2)} ${hexMidY.toFixed(2)}`,
          `L ${shoulderX.toFixed(2)} ${hexBotY.toFixed(2)}`,
          `L ${halfStick.toFixed(2)} ${hexBotY.toFixed(2)}`,
          stickBottomSeg,
          `Z`,
        ].join(' ');
        outerShapeSvg = `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      } else {
        const d = `M ${-shoulderX} ${hexTopY} L ${shoulderX} ${hexTopY} L ${rx} 0 L ${shoulderX} ${hexBotY} L ${-shoulderX} ${hexBotY} L ${-rx} 0 Z`;
        outerShapeSvg = `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      }
    } else {
      if (addStick) {
        const ratio = Math.min(0.95, halfStick / rx);
        const intersectY = ry * Math.sqrt(Math.max(0, 1 - ratio * ratio));
        const d = [
          `M ${(-halfStick).toFixed(2)} ${intersectY.toFixed(2)}`,
          `A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 1 ${halfStick.toFixed(2)} ${intersectY.toFixed(2)}`,
          stickBottomSeg,
          `Z`,
        ].join(' ');
        outerShapeSvg = `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
      } else {
        outerShapeSvg = `<ellipse cx="0" cy="0" rx="${rx}" ry="${ry}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`;
      }

      if (isHollowBridge && rx > offset + 6 && ry > offset + 6) {
        const irx = rx - offset;
        const iry = ry - offset;
        const bridgeHalfH = Math.max(2.5, offset * 0.42);
        const bridgeContour =
          isEngraveMode
            ? this.generateTextContourOffset({
                rawText: text,
                fontOption: params.font,
                effectiveFontSizeMm: effectiveFontSize,
                wordSpacingMm,
                offsetMm: Math.max(2.5, Math.min(offset, 4.5)),
                centerYOffsetMm: autoScaled.centerYOffsetMm,
                addStick: false,
              })
            : null;
        const cleanVoids = this.buildCleanBridgeVoidCutouts(
          irx,
          iry,
          bridgeHalfH,
          bridgeContour && bridgeContour.outerDxfPoints.length >= 3 ? bridgeContour.outerDxfPoints : null
        );
        innerHollowSvg = cleanVoids.svgPaths.join('\n');
        (this as any)._lastHollowBridgePolylines = cleanVoids.dxfPolylines;
      }
    }

    const textColor = isEngraveMode ? '#3b82f6' : '#ef4444';
    const textLayerName = isEngraveMode ? 'ENGRAVE' : 'CUT';

    const arabicWordsSvg = this.buildNonOverlappingArabicSvgText(
      text,
      fontSpec,
      effectiveFontSize,
      autoScaled.centerYOffsetMm,
      textColor,
      textLayerName,
      wordSpacingMm
    );

    const vectorArabicSvg = `
      <g clip-path="url(#${clipId})">
        ${
          traced.svgPathD
            ? `<path d="${traced.svgPathD}" fill="#121212" stroke="${textColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" fill-rule="evenodd" data-layer="${textLayerName}" />`
            : arabicWordsSvg
        }
      </g>
    `;

    if (isTextContour && contourResult) {
      dxfPaths.push({ layer: 'CUT', points: contourResult.outerDxfPoints, closed: true });
      for (const innerPoly of contourResult.innerHollowDxfPolylines) {
        dxfPaths.push({ layer: 'CUT', points: innerPoly, closed: true });
      }
    } else {
      const steps = 56;
      const outerPts: [number, number][] = [];
      if (addStick) {
        const ratio = Math.min(0.95, halfStick / rx);
        const startAngle = Math.PI / 2 - Math.asin(ratio);
        const endAngle = -Math.PI * 1.5 + Math.asin(ratio);
        for (let i = 0; i <= steps; i++) {
          const a = startAngle - (i / steps) * (startAngle - endAngle);
          outerPts.push([rx * Math.cos(a), ry * Math.sin(a)]);
        }
        outerPts.push(...this.buildStickBottomDxfPoints(halfStick, stickBottomY, stickLen, stickEndType));
      } else {
        for (let i = 0; i < steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          outerPts.push([rx * Math.cos(a), ry * Math.sin(a)]);
        }
      }
      dxfPaths.push({ layer: 'CUT', points: outerPts, closed: true });
      const hollowBridgePolys = (this as any)._lastHollowBridgePolylines as [number, number][][] | undefined;
      if (hollowBridgePolys && hollowBridgePolys.length > 0) {
        for (const bp of hollowBridgePolys) {
          dxfPaths.push({ layer: 'CUT', points: bp, closed: true });
        }
        (this as any)._lastHollowBridgePolylines = undefined;
      }
    }

    // Add real traced Arabic calligraphy vector polylines into DXF export so Arabic text never disappears!
    if (traced.dxfPolylines.length > 0) {
      for (const poly of traced.dxfPolylines) {
        dxfPaths.push({ layer: textLayerName, points: poly, closed: true });
      }
    }

    const minXBound = isTextContour && contourResult ? Math.min(-rx, contourResult.minXMm) : -rx;
    const maxXBound = isTextContour && contourResult ? Math.max(rx, contourResult.maxXMm) : rx;
    const minYBound = isTextContour && contourResult ? Math.min(-ry, contourResult.minYMm) : -ry;
    const maxYBound = isTextContour && contourResult ? Math.max(addStick ? ry + stickLen : ry, contourResult.maxYMm) : addStick ? ry + stickLen : ry;

    const actualW = Math.max(w, maxXBound - minXBound);
    const actualH = Math.max(addStick ? h + stickLen : h, maxYBound - minYBound);
    const vbX = minXBound;
    const vbY = minYBound;
    const vbW = Math.max(1, maxXBound - minXBound);
    const vbH = Math.max(1, maxYBound - minYBound);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX.toFixed(2)} ${vbY.toFixed(2)} ${vbW.toFixed(2)} ${vbH.toFixed(2)}" width="${Math.round(actualW)}mm" height="${Math.round(actualH)}mm">
      <defs>
        <style>path, rect, circle, ellipse, polygon, polyline, line { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: none; } text { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: #121212; paint-order: stroke fill; }</style>
        <clipPath id="${clipId}">
          ${clipShapeEl}
        </clipPath>
      </defs>
      <g>
        ${outerShapeSvg}
        ${innerHollowSvg}
        ${vectorArabicSvg}
      </g>
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(actualW),
      heightMm: Math.round(actualH),
      partsCount: 1,
      cutPathLengthMm: Math.round((actualW + actualH) * 2.2 + traced.dxfPolylines.length * 18),
    };
  }

  static generateHoopTopper(params: Record<string, any>): EngineOutput {
    const text = String(params.text || 'أكسيس لاب');
    const fontSpec = this.resolveFontSpec(params.font);
    const d = Math.max(80, Number(params.hoopDiameter) || 220);
    const hoopT = Math.max(4, Number(params.hoopThickness) || 12);
    const requestedFontSize = Math.max(16, Number(params.fontSize) || 48);
    const addStick = params.addStick === 'نعم' || params.addStick === true;
    const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
    const stickLen = Math.max(15, Number(params.stickLength) || 85);
    const stickW = Math.max(2, Number(params.stickWidth) || 7);

    const outerR = d / 2;
    const innerR = Math.max(14, outerR - hoopT);
    const halfStick = stickW / 2;
    const stickBottomY = outerR + stickLen;
    const stickBottomSeg = this.buildStickBottomPath(halfStick, stickBottomY, stickLen, stickEndType);

    const wordSpacingMm = Math.max(0.5, Number(params.wordSpacing ?? 4.5));
    // Safe inner hoop bounds & FontAutoScaler so Arabic writing never overflows outside the hoop ring
    const autoScaled = FontAutoScaler.calculateMaxFontSize({
      text,
      fontOption: params.font,
      requestedFontSizeMm: requestedFontSize,
      shapeType: 'hoop',
      widthMm: d,
      heightMm: d,
      hoopThicknessMm: hoopT,
      autoScaleMode: params.autoScaleFont,
      wordSpacingMm,
    });

    const traced = this.traceArabicTextToVector(
      text,
      params.font,
      autoScaled.effectiveFontSizeMm,
      autoScaled.safeWidthMm,
      autoScaled.safeHeightMm,
      0,
      0,
      wordSpacingMm
    );

    const effectiveFontSize = traced.fittedFontSizeMm;
    const clipId = `hoop-inner-clip-${Math.round(d)}-${Math.round(hoopT)}`;

    let outerHoopPath = '';
    if (addStick) {
      const ratio = Math.min(0.95, halfStick / outerR);
      const intersectY = outerR * Math.sqrt(Math.max(0, 1 - ratio * ratio));
      outerHoopPath = `<path d="M ${(-halfStick).toFixed(2)} ${intersectY.toFixed(2)} A ${outerR} ${outerR} 0 1 1 ${halfStick.toFixed(2)} ${intersectY.toFixed(2)} ${stickBottomSeg} Z" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`;
    } else {
      outerHoopPath = `<circle cx="0" cy="0" r="${outerR}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`;
    }

    // Boolean union: inner hoop ring ∪ horizontal support bridge ∪ Arabic text offset silhouette
    // Produces clean, closed, non-crossing void cutout paths (upper & lower crescents) with ZERO lines slicing through the text!
    const bridgeHalfH = Math.max(3, hoopT * 0.35);
    const hoopNameOffset = Math.max(0, Number(params.offset ?? 4));
    const effectiveBridgeOffset = Math.max(2.5, hoopNameOffset);
    const hoopNameContour = this.generateTextContourOffset({
      rawText: text,
      fontOption: params.font,
      effectiveFontSizeMm: effectiveFontSize,
      wordSpacingMm,
      offsetMm: effectiveBridgeOffset,
      centerYOffsetMm: 0,
      addStick: false,
    });

    const cleanHoopVoids = this.buildCleanBridgeVoidCutouts(
      innerR,
      innerR,
      bridgeHalfH,
      hoopNameContour && hoopNameContour.outerDxfPoints.length >= 3
        ? hoopNameContour.outerDxfPoints
        : null
    );
    const innerHoopBridgePaths = cleanHoopVoids.svgPaths.join('\n      ');

    const arabicWordsSvg = this.buildNonOverlappingArabicSvgText(
      text,
      fontSpec,
      effectiveFontSize,
      0,
      '#3b82f6',
      'ENGRAVE',
      wordSpacingMm
    );

    const vectorArabicSvg = `
      <g clip-path="url(#${clipId})">
        ${
          traced.svgPathD
            ? `<path d="${traced.svgPathD}" fill="#121212" stroke="#3b82f6" stroke-width="0.5px" vector-effect="non-scaling-stroke" fill-rule="evenodd" data-layer="ENGRAVE" />`
            : arabicWordsSvg
        }
      </g>
    `;

    const totalH = addStick ? d + stickLen : d;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-outerR} ${-outerR} ${d} ${totalH}" width="${d}mm" height="${Math.round(totalH)}mm">
      <defs>
        <style>path, rect, circle, ellipse, polygon, polyline, line { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: none; } text { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: #121212; paint-order: stroke fill; }</style>
        <clipPath id="${clipId}">
          <circle cx="0" cy="0" r="${(innerR + hoopT * 0.25).toFixed(1)}" />
        </clipPath>
      </defs>
      <g fill="none">
        ${outerHoopPath}
        ${innerHoopBridgePaths}
        ${vectorArabicSvg}
      </g>
    </svg>`;

    const hoopOuterPts: [number, number][] = [];
    const steps = 48;
    if (addStick) {
      const ratio = Math.min(0.95, halfStick / outerR);
      const startAngle = Math.PI / 2 - Math.asin(ratio);
      const endAngle = -Math.PI * 1.5 + Math.asin(ratio);
      for (let i = 0; i <= steps; i++) {
        const a = startAngle - (i / steps) * (startAngle - endAngle);
        hoopOuterPts.push([outerR * Math.cos(a), outerR * Math.sin(a)]);
      }
      hoopOuterPts.push(...this.buildStickBottomDxfPoints(halfStick, stickBottomY, stickLen, stickEndType));
    } else {
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        hoopOuterPts.push([outerR * Math.cos(a), outerR * Math.sin(a)]);
      }
    }

    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
      {
        layer: 'CUT',
        points: hoopOuterPts,
        closed: true,
      },
    ];

    for (const voidPoly of cleanHoopVoids.dxfPolylines) {
      dxfPaths.push({
        layer: 'CUT',
        points: voidPoly,
        closed: true,
      });
    }

    for (const poly of traced.dxfPolylines) {
      dxfPaths.push({
        layer: 'ENGRAVE',
        points: poly,
        closed: true,
      });
    }

    const voidPathLen = cleanHoopVoids.dxfPolylines.reduce((sum, poly) => {
      let l = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        l += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      return sum + l;
    }, 0);

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: d,
      heightMm: Math.round(totalH),
      partsCount: 1,
      cutPathLengthMm: Math.round(2 * Math.PI * outerR + voidPathLen + (addStick ? stickLen * 2 : 0) + traced.dxfPolylines.length * 18),
    };
  }

  /**
   * Pure-math 2D boolean subtraction: Ellipse(innerRx, innerRy) \ (Bridge(|y| <= bridgeHalfH) ∪ textContour)
   * Works identically in Browser and Node.js with zero overlapping/crossing lines.
   */
  static buildCleanBridgeVoidCutouts(
    innerRx: number,
    innerRy: number,
    bridgeHalfH: number,
    textContour: [number, number][] | null
  ): { svgPaths: string[]; dxfPolylines: [number, number][][] } {
    const safeRx = Math.max(8, innerRx);
    const safeRy = Math.max(8, innerRy);
    const safeBH = Math.max(1.5, Math.min(safeRy * 0.45, bridgeHalfH));

    const analyticalFallback = () => {
      const bx = safeRx * Math.sqrt(Math.max(0, 1 - (safeBH * safeBH) / (safeRy * safeRy)));
      const segs = 32;
      const topPts: [number, number][] = [];
      const botPts: [number, number][] = [];
      const a0 = Math.asin(Math.min(0.99, safeBH / safeRy));
      for (let i = 0; i <= segs; i++) {
        const aTop = Math.PI + a0 + (Math.PI - 2 * a0) * (i / segs);
        topPts.push([Number((safeRx * Math.cos(aTop)).toFixed(2)), Number((safeRy * Math.sin(aTop)).toFixed(2))]);
        const aBot = a0 + (Math.PI - 2 * a0) * (i / segs);
        botPts.push([Number((safeRx * Math.cos(aBot)).toFixed(2)), Number((safeRy * Math.sin(aBot)).toFixed(2))]);
      }
      const svgPaths = [
        `<path d="M ${(-bx).toFixed(2)} ${(-safeBH).toFixed(2)} A ${safeRx.toFixed(2)} ${safeRy.toFixed(2)} 0 0 1 ${bx.toFixed(2)} ${(-safeBH).toFixed(2)} Z" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`,
        `<path d="M ${bx.toFixed(2)} ${safeBH.toFixed(2)} A ${safeRx.toFixed(2)} ${safeRy.toFixed(2)} 0 0 1 ${(-bx).toFixed(2)} ${safeBH.toFixed(2)} Z" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`,
      ];
      return { svgPaths, dxfPolylines: [topPts, botPts] };
    };

    if (!textContour || textContour.length < 3) {
      return analyticalFallback();
    }

    const halfSpanX = safeRx + 2.5;
    const halfSpanY = safeRy + 2.5;
    const maxR = Math.max(safeRx, safeRy);
    const gw = Math.min(340, Math.max(220, Math.round(maxR * 3.0)));
    const gh = Math.min(340, Math.max(180, Math.round(gw * (halfSpanY / halfSpanX))));
    const cellX = (halfSpanX * 2) / (gw - 1);
    const cellY = (halfSpanY * 2) / (gh - 1);
    const cellAvg = 0.5 * (cellX + cellY);

    // 1. Scanline even-odd rasterize textContour into Uint8Array
    const insideText = new Uint8Array(gw * gh);
    const nPts = textContour.length;
    const xsCross: number[] = [];
    for (let gy = 0; gy < gh; gy++) {
      const y = -halfSpanY + gy * cellY;
      xsCross.length = 0;
      for (let i = 0, j = nPts - 1; i < nPts; j = i++) {
        const x1 = textContour[j][0], y1 = textContour[j][1];
        const x2 = textContour[i][0], y2 = textContour[i][1];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
          xsCross.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
        }
      }
      if (xsCross.length < 2) continue;
      xsCross.sort((a, b) => a - b);
      const rowOff = gy * gw;
      for (let k = 0; k + 1 < xsCross.length; k += 2) {
        const gxStart = Math.max(0, Math.ceil((xsCross[k] + halfSpanX) / cellX));
        const gxEnd = Math.min(gw - 1, Math.floor((xsCross[k + 1] + halfSpanX) / cellX));
        for (let gx = gxStart; gx <= gxEnd; gx++) insideText[rowOff + gx] = 1;
      }
    }

    // 2. Fast exact separable Euclidean Distance Transform (Felzenszwalb) for crisp sub-pixel contours
    const INF = 1e12;
    const computeEDT = (mask: Uint8Array, targetVal: number): Float32Array => {
      const dCol = new Float64Array(gw * gh);
      for (let gx = 0; gx < gw; gx++) {
        let d = INF;
        for (let gy = 0; gy < gh; gy++) {
          d = mask[gy * gw + gx] === targetVal ? 0 : d < INF ? d + 1 : INF;
          dCol[gy * gw + gx] = d < INF ? d * d : INF;
        }
        d = INF;
        for (let gy = gh - 1; gy >= 0; gy--) {
          d = mask[gy * gw + gx] === targetVal ? 0 : d < INF ? d + 1 : INF;
          const ds = d < INF ? d * d : INF;
          if (ds < dCol[gy * gw + gx]) dCol[gy * gw + gx] = ds;
        }
      }
      const out = new Float32Array(gw * gh);
      const v = new Int32Array(gw + 1);
      const z = new Float64Array(gw + 2);
      for (let gy = 0; gy < gh; gy++) {
        const ro = gy * gw;
        let k = 0;
        v[0] = 0;
        z[0] = -INF;
        z[1] = INF;
        for (let q = 1; q < gw; q++) {
          const fq = dCol[ro + q];
          let s = (fq + q * q - (dCol[ro + v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
          while (s <= z[k]) {
            k--;
            s = (fq + q * q - (dCol[ro + v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
          }
          k++;
          v[k] = q;
          z[k] = s;
          z[k + 1] = INF;
        }
        k = 0;
        for (let q = 0; q < gw; q++) {
          while (z[k + 1] < q) k++;
          const dx = q - v[k];
          out[ro + q] = Math.sqrt(dx * dx + dCol[ro + v[k]]) * cellAvg;
        }
      }
      return out;
    };

    const dOut = computeEDT(insideText, 1);
    const dIn = computeEDT(insideText, 0);

    // 3. Signed void field: <= 0 strictly inside empty cutout void (inside ellipse, outside bridge, outside text contour)
    const minEllR = Math.min(safeRx, safeRy);
    const voidField = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      const y = -halfSpanY + gy * cellY;
      const dBridge = safeBH - Math.abs(y);
      const ny = y / safeRy;
      const ro = gy * gw;
      for (let gx = 0; gx < gw; gx++) {
        const x = -halfSpanX + gx * cellX;
        const dEllipse = (Math.hypot(x / safeRx, ny) - 1) * minEllR;
        const signedText = dOut[ro + gx] - dIn[ro + gx];
        const negText = -signedText;
        let val = dEllipse > dBridge ? dEllipse : dBridge;
        if (negText > val) val = negText;
        voidField[ro + gx] = val;
      }
    }

    // 4. Marching squares at iso = 0
    const interp = (a: number, b: number) => {
      const diff = b - a;
      if (Math.abs(diff) < 1e-6) return 0.5;
      return Math.max(0.02, Math.min(0.98, -a / diff));
    };
    const segs: { sk: string; ek: string; x1: number; y1: number; x2: number; y2: number }[] = [];
    for (let gy = 0; gy < gh - 1; gy++) {
      for (let gx = 0; gx < gw - 1; gx++) {
        const dTL = voidField[gy * gw + gx];
        const dTR = voidField[gy * gw + gx + 1];
        const dBR = voidField[(gy + 1) * gw + gx + 1];
        const dBL = voidField[(gy + 1) * gw + gx];
        const st = ((dTL <= 0 ? 1 : 0) << 3) | ((dTR <= 0 ? 1 : 0) << 2) | ((dBR <= 0 ? 1 : 0) << 1) | (dBL <= 0 ? 1 : 0);
        if (st === 0 || st === 15) continue;
        const tX = gx + interp(dTL, dTR), tY = gy, tK = `H:${gx},${gy}`;
        const rX = gx + 1, rY = gy + interp(dTR, dBR), rK = `V:${gx + 1},${gy}`;
        const bX = gx + interp(dBL, dBR), bY = gy + 1, bK = `H:${gx},${gy + 1}`;
        const lX = gx, lY = gy + interp(dTL, dBL), lK = `V:${gx},${gy}`;
        switch (st) {
          case 1: segs.push({ sk: lK, ek: bK, x1: lX, y1: lY, x2: bX, y2: bY }); break;
          case 2: segs.push({ sk: bK, ek: rK, x1: bX, y1: bY, x2: rX, y2: rY }); break;
          case 3: segs.push({ sk: lK, ek: rK, x1: lX, y1: lY, x2: rX, y2: rY }); break;
          case 4: segs.push({ sk: rK, ek: tK, x1: rX, y1: rY, x2: tX, y2: tY }); break;
          case 5:
            segs.push({ sk: lK, ek: tK, x1: lX, y1: lY, x2: tX, y2: tY });
            segs.push({ sk: rK, ek: bK, x1: rX, y1: rY, x2: bX, y2: bY });
            break;
          case 6: segs.push({ sk: bK, ek: tK, x1: bX, y1: bY, x2: tX, y2: tY }); break;
          case 7: segs.push({ sk: lK, ek: tK, x1: lX, y1: lY, x2: tX, y2: tY }); break;
          case 8: segs.push({ sk: tK, ek: lK, x1: tX, y1: tY, x2: lX, y2: lY }); break;
          case 9: segs.push({ sk: tK, ek: bK, x1: tX, y1: tY, x2: bX, y2: bY }); break;
          case 10:
            segs.push({ sk: tK, ek: rK, x1: tX, y1: tY, x2: rX, y2: rY });
            segs.push({ sk: bK, ek: lK, x1: bX, y1: bY, x2: lX, y2: lY });
            break;
          case 11: segs.push({ sk: tK, ek: rK, x1: tX, y1: tY, x2: rX, y2: rY }); break;
          case 12: segs.push({ sk: rK, ek: lK, x1: rX, y1: rY, x2: lX, y2: lY }); break;
          case 13: segs.push({ sk: rK, ek: bK, x1: rX, y1: rY, x2: bX, y2: bY }); break;
          case 14: segs.push({ sk: bK, ek: lK, x1: bX, y1: bY, x2: lX, y2: lY }); break;
        }
      }
    }

    const startMap = new Map<string, number[]>();
    for (let i = 0; i < segs.length; i++) {
      const list = startMap.get(segs[i].sk);
      if (list) list.push(i);
      else startMap.set(segs[i].sk, [i]);
    }

    const rdpClosed = (pts: [number, number][], eps: number): [number, number][] => {
      if (pts.length <= 6) return pts;
      const distLine = (p: [number, number], a: [number, number], b: [number, number]) => {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const l2 = dx * dx + dy * dy;
        if (l2 < 1e-8) return Math.hypot(p[0] - a[0], p[1] - a[1]);
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
        return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
      };
      const rdp = (arr: [number, number][]): [number, number][] => {
        if (arr.length <= 2) return arr;
        let maxD = 0, idx = 0;
        const first = arr[0], last = arr[arr.length - 1];
        for (let i = 1; i < arr.length - 1; i++) {
          const d = distLine(arr[i], first, last);
          if (d > maxD) { maxD = d; idx = i; }
        }
        if (maxD <= eps) return [first, last];
        const left = rdp(arr.slice(0, idx + 1));
        const right = rdp(arr.slice(idx));
        return [...left.slice(0, -1), ...right];
      };
      // Split at farthest pair so closed loop preserves sharp bridge corners
      let farA = 0, farB = Math.floor(pts.length / 2), bestD = -1;
      for (let i = 0; i < pts.length; i++) {
        const opp = (i + Math.floor(pts.length / 2)) % pts.length;
        const d = Math.hypot(pts[i][0] - pts[opp][0], pts[i][1] - pts[opp][1]);
        if (d > bestD) { bestD = d; farA = i; farB = opp; }
      }
      const rot = [...pts.slice(farA), ...pts.slice(0, farA)];
      const splitIdx = (farB - farA + pts.length) % pts.length;
      const s1 = rdp(rot.slice(0, splitIdx + 1));
      const s2 = rdp([...rot.slice(splitIdx), rot[0]]);
      return [...s1.slice(0, -1), ...s2.slice(0, -1)];
    };

    const used = new Uint8Array(segs.length);
    const svgPaths: string[] = [];
    const dxfPolylines: [number, number][][] = [];
    const taubinW = [0.32, -0.33, 0.28, -0.29];

    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const chain: [number, number][] = [
        [segs[i].x1, segs[i].y1],
        [segs[i].x2, segs[i].y2],
      ];
      let currKey = segs[i].ek;
      const originKey = segs[i].sk;
      let guard = 0;
      while (guard++ < 14000) {
        if (currKey === originKey) break;
        const cands = startMap.get(currKey);
        if (!cands) break;
        let nextIdx = -1;
        for (let c = 0; c < cands.length; c++) {
          if (!used[cands[c]]) { nextIdx = cands[c]; break; }
        }
        if (nextIdx === -1) break;
        used[nextIdx] = 1;
        currKey = segs[nextIdx].ek;
        chain.push([segs[nextIdx].x2, segs[nextIdx].y2]);
      }
      if (currKey !== originKey || chain.length < 10) continue;
      chain.pop();

      let pts: [number, number][] = chain.map(([gx, gy]) => [
        -halfSpanX + gx * cellX,
        -halfSpanY + gy * cellY,
      ]);

      // Gentle shrinkage-free Taubin smoothing (skips straight bridge edges cleanly)
      for (const w of taubinW) {
        const next: [number, number][] = new Array(pts.length);
        const len = pts.length;
        for (let k = 0; k < len; k++) {
          const p = pts[k];
          if (Math.abs(Math.abs(p[1]) - safeBH) < cellY * 0.65) {
            next[k] = [p[0], p[1] < 0 ? -safeBH : safeBH];
            continue;
          }
          const prev = pts[(k - 1 + len) % len];
          const nxPt = pts[(k + 1) % len];
          next[k] = [
            p[0] + w * (0.5 * (prev[0] + nxPt[0]) - p[0]),
            p[1] + w * (0.5 * (prev[1] + nxPt[1]) - p[1]),
          ];
        }
        pts = next;
      }

      // Drop tiny pinhole voids (< 25 mm²)
      let area2 = 0;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], b = pts[(k + 1) % pts.length];
        area2 += a[0] * b[1] - b[0] * a[1];
      }
      if (Math.abs(area2) * 0.5 < 25) continue;

      const cleanPts = rdpClosed(pts, 0.16).map(([x, y]): [number, number] => [
        Number(x.toFixed(2)),
        Number(y.toFixed(2)),
      ]);
      if (cleanPts.length < 6) continue;

      const dStr = cleanPts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ') + ' Z';
      svgPaths.push(
        `<path d="${dStr}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="CUT" />`
      );
      dxfPolylines.push(cleanPts);
    }

    if (svgPaths.length === 0) {
      return analyticalFallback();
    }
    return { svgPaths, dxfPolylines };
  }
}

// 8. AxisLab_MegaMathEngines_Full (Lanterns, Organizers, Calendars, Cake Stands, Halftone)
export class MegaMathDispatch {
  static generateLantern(params: Record<string, any>): EngineOutput {
    const sides = Math.max(3, Math.round(Number(params.sides) || 6));
    const bR = Number(params.bottomRadius) || 90;
    const tR = Number(params.topRadius) || 45;
    const h = Number(params.height) || 180;
    const t = Number(params.thickness) || 3;
    const addHandle = params.addHandle === 'نعم' || params.addHandle === true;

    const bottomSideW = 2 * bR * Math.sin(Math.PI / sides);
    const topSideW = 2 * tR * Math.sin(Math.PI / sides);
    const dx = bR - tR;
    const slantH = Math.sqrt(dx * dx + h * h);
    const tabW = bottomSideW / 3;

    // Trapezoid side panel vertices (counter-clockwise)
    const sidePts: [number, number][] = [
      [-bottomSideW / 2, 0],
      [-tabW / 2, 0],
      [-tabW / 2, -t],
      [tabW / 2, -t],
      [tabW / 2, 0],
      [bottomSideW / 2, 0],
      [topSideW / 2, -slantH],
      [-topSideW / 2, -slantH],
    ];
    const sidePath =
      sidePts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';

    // Regular Polygon Base with edge mating slots matching the side panel tabs
    const baseCx = bR * 2.1;
    const baseCy = -slantH / 2;
    const polyPts: [number, number][] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides;
      polyPts.push([baseCx + bR * Math.cos(a), baseCy + bR * Math.sin(a)]);
    }
    const polyPath = polyPts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ') + ' Z';

    const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [
      { layer: 'CUT', points: sidePts, closed: true },
      { layer: 'CUT', points: polyPts, closed: true },
    ];

    // Add mating base slots along each polygon edge (inset slightly from edge)
    let baseSlotsSvg = '';
    for (let i = 0; i < sides; i++) {
      const p1 = polyPts[i];
      const p2 = polyPts[(i + 1) % sides];
      const ex = p2[0] - p1[0];
      const ey = p2[1] - p1[1];
      const eLen = Math.hypot(ex, ey) || 1;
      const ux = ex / eLen;
      const uy = ey / eLen;
      // Inward normal toward base center
      let nx = -uy;
      let ny = ux;
      const midX = (p1[0] + p2[0]) * 0.5;
      const midY = (p1[1] + p2[1]) * 0.5;
      if ((baseCx - midX) * nx + (baseCy - midY) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const inset = Math.min(bR * 0.2, Math.max(4, t * 1.4));
      const sCx = midX + nx * inset;
      const sCy = midY + ny * inset;
      const hw = tabW * 0.5;
      const ht = t * 0.5;
      const slotPts: [number, number][] = [
        [sCx - ux * hw - nx * ht, sCy - uy * hw - ny * ht],
        [sCx + ux * hw - nx * ht, sCy + uy * hw - ny * ht],
        [sCx + ux * hw + nx * ht, sCy + uy * hw + ny * ht],
        [sCx - ux * hw + nx * ht, sCy - uy * hw + ny * ht],
      ];
      dxfPaths.push({ layer: 'CUT', points: slotPts, closed: true });
      baseSlotsSvg += `<path d="${slotPts.map((pt, k) => `${k === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`).join(' ')} Z" stroke="#ef4444" data-layer="CUT" />\n`;
    }

    let handleSvg = '';
    if (addHandle) {
      const hx = baseCx;
      const hy = baseCy - bR - 45;
      const hw = tR * 1.2;
      const hh = tR * 0.7;
      const holeR = tR * 0.22;
      handleSvg = `<g transform="translate(${hx}, ${hy})">
          <rect x="${-hw / 2}" y="0" width="${hw}" height="${hh}" rx="8" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />
          <circle cx="0" cy="${hh / 2}" r="${holeR}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />
        </g>`;
      dxfPaths.push({
        layer: 'CUT',
        points: [
          [hx - hw / 2, hy],
          [hx + hw / 2, hy],
          [hx + hw / 2, hy + hh],
          [hx - hw / 2, hy + hh],
        ],
        closed: true,
      });
      const holePts: [number, number][] = [];
      for (let k = 0; k < 32; k++) {
        const a = (k * 2 * Math.PI) / 32;
        holePts.push([hx + holeR * Math.cos(a), hy + hh / 2 + holeR * Math.sin(a)]);
      }
      dxfPaths.push({ layer: 'CUT', points: holePts, closed: true });
    }

    const totalW = Math.ceil(bottomSideW + bR * 3.5);
    const totalH = Math.ceil(slantH + 80);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-bottomSideW / 2 - 20} ${-slantH - 60} ${totalW} ${totalH}" width="${totalW}mm" height="${totalH}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${sidePath}" stroke="#ef4444" data-layer="CUT" />
        <text x="0" y="${-slantH / 2}" fill="#3b82f6" font-size="7" font-family="monospace" text-anchor="middle" data-layer="SCORE">FACE x${sides}</text>
        <path d="${polyPath}" stroke="#ef4444" data-layer="CUT" />
        ${baseSlotsSvg}
        <text x="${baseCx}" y="${baseCy}" fill="#3b82f6" font-size="7" font-family="monospace" text-anchor="middle" data-layer="SCORE">BASE (${sides} SIDES)</text>
        ${handleSvg}
      </g>
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: totalW,
      heightMm: totalH,
      partsCount: sides + (addHandle ? 2 : 1),
      cutPathLengthMm: Math.round((bottomSideW + slantH * 2) * sides + sides * tabW * 2),
    };
  }

  static generateSteppedOrganizer(params: Record<string, any>): EngineOutput {
    const w = Math.max(50, Number(params.width) || 180);
    const d = Math.max(50, Number(params.depth) || 150);
    const baseH = Math.max(20, Number(params.baseHeight) || 45);
    const stepCount = Math.max(2, Math.min(6, Math.round(Number(params.stepCount) || 3)));
    const t = Math.max(1.5, Math.min(10, Number(params.thickness) || 3));
    const kerf = Math.max(0, Math.min(0.5, Number(params.kerf ?? 0.15)));
    const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
    const slotW = Math.max(0.8, t - kerf);
    const gap = Math.max(12, t * 3.5);

    const totalBackH = baseH * (stepCount + 1);
    const maxStepW = (d - 2 * t) / (stepCount + 0.45);
    const effStepW = Math.max(Math.max(12, t * 3), Math.min(Number(params.stepWidth) || 40, maxStepW));
    const u0 = Math.max(t + 10, d - t - stepCount * effStepW);

    const tabsW = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, w - 2 * t), t, fingerMode);
    const tabsD = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, d - 2 * t), t, fingerMode);
    const tabsBackH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, totalBackH - 2 * t), t, fingerMode);
    const tabsFrontH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, baseH - 2 * t), t, fingerMode);

    const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [];
    let svgBody = '';

    const toSvgD = (pts: [number, number][]) =>
      pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(3)} ${p[1].toFixed(3)}`).join(' ') + ' Z';
    const addCutPoly = (pts: [number, number][]) => {
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgBody += `<path d="${toSvgD(pts)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
    };
    const addCutRect = (x: number, y: number, rw: number, rh: number) => {
      addCutPoly([
        [x, y],
        [x + rw, y],
        [x + rw, y + rh],
        [x, y + rh],
      ]);
    };
    const addLabel = (cx: number, cy: number, text: string) => {
      svgBody += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#3b82f6" font-size="4.2" font-family="monospace" text-anchor="middle" dominant-baseline="middle" data-layer="SCORE">${text}</text>\n`;
    };

    // Tier riser X-positions (from back to front) and divider heights
    const tierInfo: Array<{ x: number; topV: number; innerDivH: number; tabH: number; slotCenterV: number }> = [];
    const steppedTopPts: [number, number][] = [[t, 0]];
    for (let i = 0; i < stepCount; i++) {
      const tx = Number((u0 + i * effStepW).toFixed(3));
      const topV = (i + 1) * baseH;
      steppedTopPts.push([tx, i * baseH], [tx, topV]);
      const innerDivH = Math.max(10, totalBackH - topV - t);
      const tabH = Math.max(8, Math.min(innerDivH * 0.45, baseH * 0.55));
      tierInfo.push({
        x: tx,
        topV,
        innerDivH,
        tabH,
        slotCenterV: topV + innerDivH * 0.5,
      });
    }
    steppedTopPts.push([d - t, totalBackH - baseH]);

    // 1. Left & Right Stepped Side Walls (d x totalBackH) with full comb finger joints on Front, Bottom, and Back
    const buildSteppedSideLocal = (): [number, number][] => {
      const raw: [number, number][] = [
        ...steppedTopPts,
        ...BoxMakerEngine.traceCombSide(d, totalBackH - baseH, d, totalBackH, t, tabsFrontH, 'female_even', kerf, t, t, false, false, true),
        ...BoxMakerEngine.traceCombSide(d, totalBackH, 0, totalBackH, t, tabsD, 'female_even', kerf, t, t, false, false, false),
        ...BoxMakerEngine.traceCombSide(0, totalBackH, 0, 0, t, tabsBackH, 'female_even', kerf, t, t, false, false, true),
      ];
      return BoxMakerEngine.cleanPolygonPoints(raw);
    };

    const leftWallLocal = buildSteppedSideLocal();
    const leftOx = 0;
    const leftOy = 0;
    addCutPoly(leftWallLocal.map(([x, y]) => [x + leftOx, y + leftOy]));
    for (const ti of tierInfo) {
      const sh = Math.max(4, ti.tabH - kerf);
      addCutRect(leftOx + ti.x - slotW * 0.5, leftOy + ti.slotCenterV - sh * 0.5, slotW, sh);
    }
    addLabel(leftOx + d * 0.38, leftOy + totalBackH - baseH * 0.55, `LEFT STEPPED WALL (${d}x${totalBackH})`);

    const rightOx = d + gap;
    const rightOy = 0;
    const rightWallPts = BoxMakerEngine.mirrorPolygonX(
      leftWallLocal.map(([x, y]) => [x + rightOx, y + rightOy]),
      rightOx,
      d
    );
    addCutPoly(rightWallPts);
    for (const ti of tierInfo) {
      const sh = Math.max(4, ti.tabH - kerf);
      const mirroredX = rightOx + (d - ti.x);
      addCutRect(mirroredX - slotW * 0.5, rightOy + ti.slotCenterV - sh * 0.5, slotW, sh);
    }
    addLabel(rightOx + d * 0.62, rightOy + totalBackH - baseH * 0.55, `RIGHT STEPPED WALL (${d}x${totalBackH})`);

    // 2. Back Wall (w x totalBackH, flat open top, comb fingers on Bottom, Left, Right)
    const backOx = rightOx + d + gap;
    const backOy = 0;
    addCutPoly(BoxMakerEngine.buildCombPanel('front_back', w, totalBackH, t, tabsW, tabsBackH, kerf, backOx, backOy, true).points);
    addLabel(backOx + w * 0.5, backOy + totalBackH * 0.5, `BACK WALL (${w}x${totalBackH})`);

    // 3. Row 2: Bottom Base Plate (w x d, comb fingers on all 4 edges + divider bottom lock slots) & Front Lip Wall (w x baseH)
    const row2Y = totalBackH + gap;
    const baseOx = 0;
    const baseOy = row2Y;
    addCutPoly(BoxMakerEngine.buildCombPanel('bottom_top', w, d, t, tabsW, tabsD, kerf, baseOx, baseOy, false).points);
    const baseTabW = Math.max(12, Math.min((w - 2 * t) * 0.34, 34));
    for (const ti of tierInfo) {
      const sw = Math.max(6, baseTabW - kerf);
      addCutRect(baseOx + (w - sw) * 0.5, baseOy + ti.x - slotW * 0.5, sw, slotW);
    }
    addLabel(baseOx + w * 0.5, baseOy + d * 0.5, `BASE PLATE (${w}x${d})`);

    const frontOx = baseOx + w + gap;
    const frontOy = row2Y;
    addCutPoly(BoxMakerEngine.buildCombPanel('front_back', w, baseH, t, tabsW, tabsFrontH, kerf, frontOx, frontOy, true).points);
    addLabel(frontOx + w * 0.5, frontOy + baseH * 0.5, `FRONT LIP (${w}x${baseH})`);

    // 4. Stepped Interior Tier Dividers (with kerf-compensated Left/Right wall tabs & Bottom base lock tab)
    let divY = frontOy + baseH + gap;
    let divX = frontOx;
    let maxDivBottomY = row2Y + d;
    const innerW = Math.max(20, w - 2 * t);
    for (let i = 0; i < tierInfo.length; i++) {
      const ti = tierInfo[i];
      const divH = ti.innerDivH;
      const drawnTabH = ti.tabH + kerf;
      const tabTop = Math.max(2, (divH - drawnTabH) * 0.5);
      const tabBot = Math.min(divH - 2, tabTop + drawnTabH);
      const drawnBaseTabW = baseTabW + kerf;
      const bTabLeft = (w - drawnBaseTabW) * 0.5;
      const bTabRight = bTabLeft + drawnBaseTabW;

      const divPts = BoxMakerEngine.cleanPolygonPoints([
        [divX + t, divY],
        [divX + t + innerW, divY],
        [divX + t + innerW, divY + tabTop],
        [divX + w, divY + tabTop],
        [divX + w, divY + tabBot],
        [divX + t + innerW, divY + tabBot],
        [divX + t + innerW, divY + divH],
        [divX + bTabRight, divY + divH],
        [divX + bTabRight, divY + divH + t],
        [divX + bTabLeft, divY + divH + t],
        [divX + bTabLeft, divY + divH],
        [divX + t, divY + divH],
        [divX + t, divY + tabBot],
        [divX, divY + tabBot],
        [divX, divY + tabTop],
        [divX + t, divY + tabTop],
      ]);
      addCutPoly(divPts);
      addLabel(divX + w * 0.5, divY + divH * 0.5, `TIER DIVIDER ${i + 1} (${w}x${Math.round(divH + t)})`);
      divY += divH + t + gap;
      maxDivBottomY = Math.max(maxDivBottomY, divY);
    }

    const totalW = Math.max(backOx + w, frontOx + w) + 20;
    const totalH = maxDivBottomY + 12;

    let cutPathLengthMm = 0;
    for (const p of dxfPaths) {
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i];
        const b = p.points[(i + 1) % p.points.length];
        cutPathLengthMm += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${totalW + 20} ${totalH + 20}" width="${totalW}mm" height="${totalH}mm">${svgBody}</svg>`;
    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(totalH),
      partsCount: 5 + tierInfo.length,
      cutPathLengthMm: Math.round(cutPathLengthMm),
    };
  }

  static generateCalendarDial(params: Record<string, any>): EngineOutput {
    const outerR = Number(params.outerRadius) || 120;
    const ringW = Number(params.ringWidth) || 35;
    const teeth = Math.max(7, Number(params.teethCount) || 31);
    const labels = String(params.labelsArray || '1,2,3,4,5,6,7,8,9,10,11,12')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const innerR = Math.max(15, outerR - ringW);
    const rootR = outerR - 4;
    const angleStep = (Math.PI * 2) / teeth;

    const gearPts: [number, number][] = [];
    for (let i = 0; i < teeth; i++) {
      const a1 = i * angleStep;
      const a2 = (i + 0.5) * angleStep;
      gearPts.push([rootR * Math.cos(a1), rootR * Math.sin(a1)]);
      gearPts.push([outerR * Math.cos(a2), outerR * Math.sin(a2)]);
    }
    const gearPath = gearPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ') + ' Z';

    const textR = innerR + ringW / 2;
    const labelAngle = 360 / Math.max(1, labels.length);
    let textSvg = '';
    labels.forEach((lbl, idx) => {
      textSvg += `<text x="0" y="${-textR.toFixed(1)}" transform="rotate(${(idx * labelAngle).toFixed(1)})" font-size="${(ringW * 0.28).toFixed(1)}" font-family="monospace" text-anchor="middle" fill="#3b82f6" data-layer="SCORE">${lbl}</text>\n`;
    });

    const box = (outerR + 15) * 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-outerR - 15} ${-outerR - 15} ${box} ${box}" width="${box}mm" height="${box}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">
        <path d="${gearPath}" stroke="#ef4444" data-layer="CUT" />
        <circle cx="0" cy="0" r="${innerR}" stroke="#ef4444" data-layer="CUT" />
        ${textSvg}
      </g>
    </svg>`;

    const innerCirclePts: [number, number][] = [];
    for (let k = 0; k < 64; k++) {
      const a = (k * 2 * Math.PI) / 64;
      innerCirclePts.push([innerR * Math.cos(a), innerR * Math.sin(a)]);
    }

    return {
      svg,
      dxf: convertPathsToDXF([
        { layer: 'CUT', points: gearPts, closed: true },
        { layer: 'CUT', points: innerCirclePts, closed: true },
      ]),
      widthMm: box,
      heightMm: box,
      partsCount: 1,
      cutPathLengthMm: Math.round(2 * Math.PI * (outerR + innerR)),
    };
  }

  static generateCakeStand(params: Record<string, any>): EngineOutput {
    const tiers = Math.max(1, Math.min(6, Number(params.tiersCount) || 3));
    const bR = Number(params.bottomRadius) || 140;
    const tR = Number(params.topRadius) || 70;
    const totalH = Number(params.totalHeight) || 260;
    const t = Number(params.thickness) || 3;

    const rStep = tiers > 1 ? (bR - tR) / (tiers - 1) : 0;
    let curX = 0;
    let svgContent = '';
    const pillarW = bR * 0.45;
    const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [];

    for (let i = 0; i < tiers; i++) {
      const r = bR - i * rStep;
      const cx = curX + r;
      const cy = bR;
      const hw = pillarW / 2;
      const ht = Math.min(t / 2, hw - 0.5);
      const crossPts: [number, number][] = [
        [cx - ht, cy - hw],
        [cx + ht, cy - hw],
        [cx + ht, cy - ht],
        [cx + hw, cy - ht],
        [cx + hw, cy + ht],
        [cx + ht, cy + ht],
        [cx + ht, cy + hw],
        [cx - ht, cy + hw],
        [cx - ht, cy + ht],
        [cx - hw, cy + ht],
        [cx - hw, cy - ht],
        [cx - ht, cy - ht],
      ];
      const crossD =
        crossPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ') + ' Z';
      svgContent += `<circle cx="${cx}" cy="${cy}" r="${r}" stroke="#ef4444" data-layer="CUT" />\n`;
      svgContent += `<path d="${crossD}" stroke="#ef4444" data-layer="CUT" />\n`;

      const circlePts: [number, number][] = [];
      for (let k = 0; k < 64; k++) {
        const a = (k * 2 * Math.PI) / 64;
        circlePts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
      dxfPaths.push({ layer: 'CUT', points: circlePts, closed: true });
      dxfPaths.push({ layer: 'CUT', points: crossPts, closed: true });
      curX += r * 2 + 15;
    }

    const py = bR * 2 + 20;
    const halfH = totalH * 0.5;
    const p1Cx = pillarW * 0.5;
    const p2OffX = pillarW + 20;
    const p2Cx = p2OffX + pillarW * 0.5;
    // Pillar 1: central slot from top edge down to halfH
    const pillar1Pts: [number, number][] = [
      [0, py + totalH],
      [pillarW, py + totalH],
      [pillarW * 0.75, py],
      [p1Cx + t / 2, py],
      [p1Cx + t / 2, py + halfH],
      [p1Cx - t / 2, py + halfH],
      [p1Cx - t / 2, py],
      [pillarW * 0.25, py],
    ];
    // Pillar 2: central slot from bottom edge up to halfH
    const pillar2Pts: [number, number][] = [
      [p2OffX, py + totalH],
      [p2Cx - t / 2, py + totalH],
      [p2Cx - t / 2, py + halfH],
      [p2Cx + t / 2, py + halfH],
      [p2Cx + t / 2, py + totalH],
      [p2OffX + pillarW, py + totalH],
      [p2OffX + pillarW * 0.75, py],
      [p2OffX + pillarW * 0.25, py],
    ];
    const toPathD = (arr: [number, number][]) =>
      arr.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ') + ' Z';
    svgContent += `<path d="${toPathD(pillar1Pts)}" stroke="#ef4444" data-layer="CUT" />\n`;
    svgContent += `<path d="${toPathD(pillar2Pts)}" stroke="#ef4444" data-layer="CUT" />\n`;
    dxfPaths.push({ layer: 'CUT', points: pillar1Pts, closed: true });
    dxfPaths.push({ layer: 'CUT', points: pillar2Pts, closed: true });

    const totalW = Math.max(curX, pillarW * 2 + 40);
    const fullH = py + totalH + 15;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${totalW + 20} ${fullH + 20}" width="${Math.round(totalW)}mm" height="${Math.round(fullH)}mm">
      <g fill="none" stroke-width="0.35" vector-effect="non-scaling-stroke">${svgContent}</g>
    </svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: Math.round(totalW),
      heightMm: Math.round(fullH),
      partsCount: tiers + 2,
      cutPathLengthMm: Math.round(tiers * 2 * Math.PI * bR + totalH * 4),
    };
  }

  static generateWaveHalftone(params: Record<string, any>): EngineOutput {
    const w = Math.max(40, Number(params.width) || 220);
    const imgFile = params.imageFile;
    const hasImg =
      imgFile &&
      Array.isArray(imgFile.luma) &&
      Number(imgFile.gridW) > 2 &&
      Number(imgFile.gridH) > 2;
    const h = hasImg
      ? Math.max(40, Math.round(w / Math.max(0.25, Number(imgFile.aspectRatio) || 1.375)))
      : Math.max(40, Number(params.height) || 160);

    const rawStyle = String(params.style || 'dots');
    const styleKey = rawStyle.startsWith('hexagons')
      ? 'hexagons'
      : rawStyle.startsWith('diamonds')
      ? 'diamonds'
      : rawStyle.startsWith('waveModulation')
      ? 'waveModulation'
      : rawStyle.startsWith('spiralEngrave')
      ? 'spiralEngrave'
      : rawStyle.startsWith('crossHatch')
      ? 'crossHatch'
      : rawStyle.startsWith('lines')
      ? 'lines'
      : 'dots';

    const gridTopo = String(params.gridTopology || 'Hexagonal');
    const isHexGrid = gridTopo.includes('Hexagonal') || gridTopo.includes('سداسي');
    const isRotated45 = gridTopo.includes('45') || gridTopo.includes('مائلة');

    const res = Math.max(1.5, Number(params.resolution) || 4.5);
    const maxScale = Math.max(0.4, Number(params.maxScale) || 2.1);
    const gamma = Math.max(0.3, Math.min(3.0, Number(params.gamma) || 1.15));
    const contrastBoost = Number.isFinite(Number(params.contrastBoost))
      ? Number(params.contrastBoost)
      : 25;
    const invertTone =
      params.invertTone === true || params.invertTone === 'نعم' || params.invertTone === 'true';
    const cutMode = String(params.cutSilhouette || 'إطار مستطيل');

    // Preprocess image luminance field with Dynamic Histogram Normalization + Unsharp Edge Detail Boost
    let normDarknessGrid: Float32Array | null = null;
    let alphaGrid: Float32Array | null = null;
    let gW = 0;
    let gH = 0;

    if (hasImg) {
      gW = Number(imgFile.gridW);
      gH = Number(imgFile.gridH);
      const rawLuma = imgFile.luma as number[];
      const rawAlpha = Array.isArray(imgFile.alpha) ? (imgFile.alpha as number[]) : null;
      const n = gW * gH;
      const baseDark = new Float32Array(n);
      alphaGrid = new Float32Array(n);

      let minL = 255;
      let maxL = 0;
      for (let i = 0; i < n; i++) {
        const a = rawAlpha ? Number(rawAlpha[i] ?? 255) : 255;
        alphaGrid[i] = a;
        if (a >= 32) {
          const l = Number(rawLuma[i] ?? 255);
          if (l < minL) minL = l;
          if (l > maxL) maxL = l;
        }
      }
      const spanL = Math.max(18, maxL - minL);
      for (let i = 0; i < n; i++) {
        if (alphaGrid[i] < 32) {
          baseDark[i] = 0;
          continue;
        }
        const l = Number(rawLuma[i] ?? 255);
        const normL = Math.max(0, Math.min(1, (l - minL) / spanL));
        let d = invertTone ? normL : 1 - normL;
        baseDark[i] = d;
      }

      // Unsharp Masking (3x3 Laplacian detail boost) + Contrast S-curve + Gamma correction
      normDarknessGrid = new Float32Array(n);
      const sharpAmount = (contrastBoost / 100) * 0.85;
      const contrastFactor = 1 + (contrastBoost / 100) * 0.65;

      for (let y = 0; y < gH; y++) {
        for (let x = 0; x < gW; x++) {
          const idx = y * gW + x;
          if (alphaGrid[idx] < 32) {
            normDarknessGrid[idx] = 0;
            continue;
          }
          const c = baseDark[idx];
          const l = baseDark[y * gW + Math.max(0, x - 1)];
          const r = baseDark[y * gW + Math.min(gW - 1, x + 1)];
          const u = baseDark[Math.max(0, y - 1) * gW + x];
          const dn = baseDark[Math.min(gH - 1, y + 1) * gW + x];
          const blur = 0.2 * (c + l + r + u + dn);
          let boosted = c + sharpAmount * (c - blur);
          boosted = 0.5 + (boosted - 0.5) * contrastFactor;
          boosted = Math.max(0, Math.min(1, boosted));
          normDarknessGrid[idx] = Math.pow(boosted, 1 / gamma);
        }
      }
    }

    // Sub-pixel Bilinear Sampler in mm coordinates [0..w, 0..h]
    const sampleDensityAtMm = (xMm: number, yMm: number): number => {
      if (xMm < 0 || xMm > w || yMm < 0 || yMm > h) return 0;
      if (cutMode.includes('دائرية') || cutMode.includes('Circular')) {
        const rx = w * 0.48;
        const ry = h * 0.48;
        const dx = (xMm - w * 0.5) / rx;
        const dy = (yMm - h * 0.5) / ry;
        if (dx * dx + dy * dy > 0.96) return 0;
      }
      if (!hasImg || !normDarknessGrid || !alphaGrid) {
        // Rich mathematical interference wave field when no image is loaded
        const u = (xMm / w - 0.5) * 2;
        const v = (yMm / h - 0.5) * 2;
        const radial = Math.hypot(u, v);
        const wave =
          0.5 +
          0.32 * Math.cos(radial * 7.5 - Math.atan2(v, u) * 2) +
          0.18 * Math.sin(xMm * 0.08) * Math.cos(yMm * 0.08);
        const rawD = invertTone ? 1 - wave : wave;
        const contrastFactor = 1 + (contrastBoost / 100) * 0.65;
        const adj = Math.max(0, Math.min(1, 0.5 + (rawD - 0.5) * contrastFactor));
        return Math.pow(adj, 1 / gamma);
      }

      const fx = Math.max(0, Math.min(gW - 1.001, (xMm / w) * (gW - 1)));
      const fy = Math.max(0, Math.min(gH - 1.001, (yMm / h) * (gH - 1)));
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(gW - 1, x0 + 1);
      const y1 = Math.min(gH - 1, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;

      const a00 = alphaGrid[y0 * gW + x0];
      const a10 = alphaGrid[y0 * gW + x1];
      const a01 = alphaGrid[y1 * gW + x0];
      const a11 = alphaGrid[y1 * gW + x1];
      const aInterp =
        (1 - tx) * (1 - ty) * a00 +
        tx * (1 - ty) * a10 +
        (1 - tx) * ty * a01 +
        tx * ty * a11;
      if (aInterp < 48) return 0;

      const d00 = normDarknessGrid[y0 * gW + x0];
      const d10 = normDarknessGrid[y0 * gW + x1];
      const d01 = normDarknessGrid[y1 * gW + x0];
      const d11 = normDarknessGrid[y1 * gW + x1];
      return (
        (1 - tx) * (1 - ty) * d00 +
        tx * (1 - ty) * d10 +
        (1 - tx) * ty * d01 +
        tx * ty * d11
      );
    };

    const dxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [];
    let svgCut = '';
    let svgEngravePaths = '';
    let svgEngraveShapes = '';
    let count = 0;
    let totalEngraveLenMm = 0;

    // 1. Outer CUT Contour (Rectangle / Circular Medallion / Auto Alpha Silhouette / None)
    if (cutMode.includes('دائرية') || cutMode.includes('Circular')) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const rx = w * 0.49;
      const ry = h * 0.49;
      const pts: [number, number][] = [];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push([
          Number((cx + rx * Math.cos(a)).toFixed(2)),
          Number((cy + ry * Math.sin(a)).toFixed(2)),
        ]);
      }
      dxfPaths.push({ layer: 'CUT', points: pts, closed: true });
      svgCut += `<ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
      totalEngraveLenMm += Math.PI * (rx + ry);
    } else if (
      (cutMode.includes('Alpha') || cutMode.includes('الشفافة')) &&
      hasImg &&
      alphaGrid
    ) {
      // Trace alpha silhouette with ImageToVectorEngine
      const alphaField = Array.from(alphaGrid).map((v) => Math.round(v));
      const alphaLoops = ImageToVectorEngine.traceAlphaSilhouetteLoops(alphaField, gW, gH, w, h);
      if (alphaLoops.length > 0) {
        for (const loop of alphaLoops) {
          dxfPaths.push({ layer: 'CUT', points: loop, closed: true });
          let d = `M ${loop[0][0].toFixed(2)} ${loop[0][1].toFixed(2)}`;
          for (let i = 1; i < loop.length; i++) {
            d += ` L ${loop[i][0].toFixed(2)} ${loop[i][1].toFixed(2)}`;
          }
          d += ' Z';
          svgCut += `<path d="${d}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
        }
      } else {
        svgCut += `<rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
        dxfPaths.push({
          layer: 'CUT',
          points: [
            [0, 0],
            [w, 0],
            [w, h],
            [0, h],
          ],
          closed: true,
        });
      }
    } else if (!cutMode.includes('بدون') && !cutMode.includes('Engrave Only')) {
      svgCut += `<rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />\n`;
      dxfPaths.push({
        layer: 'CUT',
        points: [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ],
        closed: true,
      });
      totalEngraveLenMm += (w + h) * 2;
    }

    // 2. Execute Selected Halftone / Engraving Topology
    if (styleKey === 'waveModulation') {
      // Continuous FM/AM Sinusoidal Wave Engraving in Boustrophedon (zig-zag) order
      const margin = Math.max(2, res * 0.6);
      const stepX = Math.max(0.45, Math.min(1.2, res * 0.22));
      let rowIdx = 0;

      for (let y0 = margin; y0 <= h - margin; y0 += res) {
        const isReverse = rowIdx % 2 === 1;
        rowIdx++;
        let currentSegment: [number, number][] = [];
        let phase = 0;

        const numSteps = Math.max(10, Math.floor((w - margin * 2) / stepX));
        for (let s = 0; s <= numSteps; s++) {
          const idx = isReverse ? numSteps - s : s;
          const x = margin + (idx / numSteps) * (w - margin * 2);
          const density = sampleDensityAtMm(x, y0);

          if (density < 0.04) {
            if (currentSegment.length >= 2) {
              dxfPaths.push({ layer: 'ENGRAVE', points: currentSegment, closed: false });
              let d = `M ${currentSegment[0][0]} ${currentSegment[0][1]}`;
              for (let k = 1; k < currentSegment.length; k++) {
                d += ` L ${currentSegment[k][0]} ${currentSegment[k][1]}`;
              }
              svgEngravePaths += `${d} `;
              count++;
            }
            currentSegment = [];
            continue;
          }

          // Frequency and amplitude both scale with local tonal density (FM + AM hybrid)
          const freqMm = (1.1 + density * 2.8) * ((Math.PI * 2) / Math.max(2.2, res * 1.15));
          phase += freqMm * stepX * (isReverse ? -1 : 1);
          const amp = Math.pow(density, 0.85) * maxScale * 0.92;
          const yMod = y0 + amp * Math.sin(phase);
          const pt: [number, number] = [Number(x.toFixed(2)), Number(yMod.toFixed(2))];
          if (currentSegment.length > 0) {
            const prev = currentSegment[currentSegment.length - 1];
            totalEngraveLenMm += Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
          }
          currentSegment.push(pt);
        }

        if (currentSegment.length >= 2) {
          dxfPaths.push({ layer: 'ENGRAVE', points: currentSegment, closed: false });
          let d = `M ${currentSegment[0][0]} ${currentSegment[0][1]}`;
          for (let k = 1; k < currentSegment.length; k++) {
            d += ` L ${currentSegment[k][0]} ${currentSegment[k][1]}`;
          }
          svgEngravePaths += `${d} `;
          count++;
        }
      }
    } else if (styleKey === 'spiralEngrave') {
      // Continuous Archimedean Spiral Engraving with FM/AM Tonal Wave Modulation
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.min(w, h) * 0.47;
      const pitchR = Math.max(1.4, res * 0.85);
      const maxTurns = maxR / pitchR;
      const maxTheta = maxTurns * Math.PI * 2;

      let theta = Math.PI * 0.5;
      let carrierPhase = 0;
      let currentRun: [number, number][] = [];

      while (theta <= maxTheta) {
        const baseR = (theta / (Math.PI * 2)) * pitchR;
        const arcStepMm = Math.max(0.45, Math.min(1.1, res * 0.22));
        const dTheta = arcStepMm / Math.max(2.5, baseR);
        const xCenter = cx + baseR * Math.cos(theta);
        const yCenter = cy + baseR * Math.sin(theta);
        const density = sampleDensityAtMm(xCenter, yCenter);

        if (density >= 0.03) {
          carrierPhase += (1.2 + density * 2.4) * (arcStepMm / Math.max(1.5, res * 0.45));
          const radialOffset = Math.pow(density, 0.85) * Math.min(maxScale, pitchR * 0.46) * Math.sin(carrierPhase);
          const rMod = baseR + radialOffset;
          const px = Number((cx + rMod * Math.cos(theta)).toFixed(2));
          const py = Number((cy + rMod * Math.sin(theta)).toFixed(2));
          if (currentRun.length > 0) {
            const prev = currentRun[currentRun.length - 1];
            totalEngraveLenMm += Math.hypot(px - prev[0], py - prev[1]);
          }
          currentRun.push([px, py]);
        } else if (currentRun.length >= 2) {
          dxfPaths.push({ layer: 'ENGRAVE', points: currentRun, closed: false });
          let d = `M ${currentRun[0][0]} ${currentRun[0][1]}`;
          for (let k = 1; k < currentRun.length; k++) {
            d += ` L ${currentRun[k][0]} ${currentRun[k][1]}`;
          }
          svgEngravePaths += `${d} `;
          count++;
          currentRun = [];
        } else {
          currentRun = [];
        }
        theta += dTheta;
      }

      if (currentRun.length >= 2) {
        dxfPaths.push({ layer: 'ENGRAVE', points: currentRun, closed: false });
        let d = `M ${currentRun[0][0]} ${currentRun[0][1]}`;
        for (let k = 1; k < currentRun.length; k++) {
          d += ` L ${currentRun[k][0]} ${currentRun[k][1]}`;
        }
        svgEngravePaths += `${d} `;
        count++;
      }
    } else if (styleKey === 'crossHatch') {
      // 4-Tier Multi-Angle Guilloche Cross-Hatching (45°, 135°, 0°, 90°) with Boustrophedon sorting
      const margin = Math.max(2, res * 0.5);
      const pitch = Math.max(1.4, res * 0.72);
      const layers: Array<{ angleDeg: number; threshold: number }> = [
        { angleDeg: 45, threshold: 0.18 },
        { angleDeg: 135, threshold: 0.42 },
        { angleDeg: 0, threshold: 0.66 },
        { angleDeg: 90, threshold: 0.84 },
      ];

      const cx = w * 0.5;
      const cy = h * 0.5;
      const diagR = Math.hypot(w, h) * 0.52;

      for (const layerSpec of layers) {
        const rad = (layerSpec.angleDeg * Math.PI) / 180;
        const cosA = Math.cos(rad);
        const sinA = Math.sin(rad);
        const nx = -sinA;
        const ny = cosA;
        const sampleStep = Math.max(0.6, pitch * 0.35);

        let lineIdx = 0;
        for (let offset = -diagR; offset <= diagR; offset += pitch) {
          const isRev = lineIdx % 2 === 1;
          lineIdx++;
          const lineOriginX = cx + nx * offset;
          const lineOriginY = cy + ny * offset;

          let inRun = false;
          let runStartPt: [number, number] = [0, 0];
          let lastValidPt: [number, number] = [0, 0];

          const totalSteps = Math.ceil((diagR * 2) / sampleStep);
          for (let s = 0; s <= totalSteps; s++) {
            const idx = isRev ? totalSteps - s : s;
            const tPos = -diagR + idx * sampleStep;
            const px = lineOriginX + cosA * tPos;
            const py = lineOriginY + sinA * tPos;

            const insideBounds =
              px >= margin && px <= w - margin && py >= margin && py <= h - margin;
            const density = insideBounds ? sampleDensityAtMm(px, py) : 0;
            const active = insideBounds && density >= layerSpec.threshold;

            if (active && !inRun) {
              inRun = true;
              runStartPt = [Number(px.toFixed(2)), Number(py.toFixed(2))];
              lastValidPt = runStartPt;
            } else if (active && inRun) {
              lastValidPt = [Number(px.toFixed(2)), Number(py.toFixed(2))];
            } else if (!active && inRun) {
              inRun = false;
              const segLen = Math.hypot(
                lastValidPt[0] - runStartPt[0],
                lastValidPt[1] - runStartPt[1]
              );
              if (segLen >= Math.max(0.9, pitch * 0.45)) {
                svgEngravePaths += `M ${runStartPt[0]} ${runStartPt[1]} L ${lastValidPt[0]} ${lastValidPt[1]} `;
                dxfPaths.push({
                  layer: 'ENGRAVE',
                  points: [runStartPt, lastValidPt],
                  closed: false,
                });
                totalEngraveLenMm += segLen;
                count++;
              }
            }
          }
          if (inRun) {
            const segLen = Math.hypot(
              lastValidPt[0] - runStartPt[0],
              lastValidPt[1] - runStartPt[1]
            );
            if (segLen >= Math.max(0.9, pitch * 0.45)) {
              svgEngravePaths += `M ${runStartPt[0]} ${runStartPt[1]} L ${lastValidPt[0]} ${lastValidPt[1]} `;
              dxfPaths.push({
                layer: 'ENGRAVE',
                points: [runStartPt, lastValidPt],
                closed: false,
              });
              totalEngraveLenMm += segLen;
              count++;
            }
          }
        }
      }
    } else {
      // Discrete Cell Topologies: Dots, Hexagons, Diamonds, or Variable Scanline Dashes
      // Generate sample centers using Hexagonal Staggered (60°), Rotated 45° Screen, or Orthogonal Lattice
      const margin = Math.max(2, res * 0.55);
      const cellCenters: [number, number][] = [];

      if (isRotated45) {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const diagR = Math.hypot(w, h) * 0.52;
        const cos45 = Math.SQRT1_2;
        const sin45 = Math.SQRT1_2;
        let rowIdx = 0;
        for (let v = -diagR; v <= diagR; v += res) {
          const isRev = rowIdx % 2 === 1;
          rowIdx++;
          const rowPts: [number, number][] = [];
          for (let u = -diagR; u <= diagR; u += res) {
            const px = cx + u * cos45 - v * sin45;
            const py = cy + u * sin45 + v * cos45;
            if (px >= margin && px <= w - margin && py >= margin && py <= h - margin) {
              rowPts.push([px, py]);
            }
          }
          if (isRev) rowPts.reverse();
          cellCenters.push(...rowPts);
        }
      } else {
        const rowPitchY = isHexGrid ? res * 0.8660254 : res;
        let rowIdx = 0;
        for (let y = margin; y <= h - margin; y += rowPitchY) {
          const isOddRow = rowIdx % 2 === 1;
          const xOffset = isHexGrid && isOddRow ? res * 0.5 : 0;
          const rowPts: [number, number][] = [];
          for (let x = margin + xOffset; x <= w - margin; x += res) {
            rowPts.push([x, y]);
          }
          // Boustrophedon alternating row order for fast CNC laser traversal
          if (isOddRow) rowPts.reverse();
          cellCenters.push(...rowPts);
          rowIdx++;
        }
      }

      for (const [x, y] of cellCenters) {
        const density = sampleDensityAtMm(x, y);
        if (density <= 0.04) continue;
        // True Area-Proportional Halftone Scaling: radius proportional to sqrt(density)
        const areaPropScale = Math.sqrt(density) * maxScale;
        if (areaPropScale < 0.24) continue;

        count++;
        if (styleKey === 'dots') {
          const r = Number(areaPropScale.toFixed(2));
          svgEngraveShapes += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          const circlePts: [number, number][] = [];
          const segs = r > 2.2 ? 16 : 12;
          for (let k = 0; k < segs; k++) {
            const ang = (k / segs) * Math.PI * 2;
            circlePts.push([
              Number((x + r * Math.cos(ang)).toFixed(2)),
              Number((y + r * Math.sin(ang)).toFixed(2)),
            ]);
          }
          dxfPaths.push({ layer: 'ENGRAVE', points: circlePts, closed: true });
          totalEngraveLenMm += 2 * Math.PI * r;
        } else if (styleKey === 'hexagons') {
          const r = areaPropScale * 1.05;
          const hexPts: [number, number][] = [];
          let polyStr = '';
          for (let k = 0; k < 6; k++) {
            const ang = (k * Math.PI) / 3 + Math.PI / 6;
            const px = Number((x + r * Math.cos(ang)).toFixed(2));
            const py = Number((y + r * Math.sin(ang)).toFixed(2));
            hexPts.push([px, py]);
            polyStr += `${px},${py} `;
          }
          svgEngraveShapes += `<polygon points="${polyStr.trim()}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          dxfPaths.push({ layer: 'ENGRAVE', points: hexPts, closed: true });
          totalEngraveLenMm += 6 * r;
        } else if (styleKey === 'lines') {
          const halfL = density * maxScale * 1.15;
          const x1 = Number((x - halfL).toFixed(2));
          const x2 = Number((x + halfL).toFixed(2));
          const yFixed = Number(y.toFixed(2));
          svgEngravePaths += `M ${x1} ${yFixed} L ${x2} ${yFixed} `;
          dxfPaths.push({
            layer: 'ENGRAVE',
            points: [
              [x1, yFixed],
              [x2, yFixed],
            ],
            closed: false,
          });
          totalEngraveLenMm += halfL * 2;
        } else {
          // Diamonds
          const sc = areaPropScale * 1.12;
          const pts: [number, number][] = [
            [Number(x.toFixed(2)), Number((y - sc).toFixed(2))],
            [Number((x + sc).toFixed(2)), Number(y.toFixed(2))],
            [Number(x.toFixed(2)), Number((y + sc).toFixed(2))],
            [Number((x - sc).toFixed(2)), Number(y.toFixed(2))],
          ];
          svgEngraveShapes += `<polygon points="${pts.map((p) => `${p[0]},${p[1]}`).join(' ')}" fill="none" stroke="#3b82f6" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`;
          dxfPaths.push({
            layer: 'ENGRAVE',
            points: pts,
            closed: true,
          });
          totalEngraveLenMm += sc * 5.66;
        }
      }
    }

    const combinedEngravePathTag = svgEngravePaths
      ? `<path d="${svgEngravePaths.trim()}" fill="none" stroke="#3b82f6" stroke-width="0.32" vector-effect="non-scaling-stroke" data-layer="ENGRAVE" />\n`
      : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${w + 16} ${h + 16}" width="${w}mm" height="${h}mm">\n${svgCut}${combinedEngravePathTag}${svgEngraveShapes}</svg>`;

    return {
      svg,
      dxf: convertPathsToDXF(dxfPaths),
      widthMm: w,
      heightMm: h,
      partsCount: Math.max(1, count + (svgCut ? 1 : 0)),
      cutPathLengthMm: Math.max(10, Math.round(totalEngraveLenMm)),
    };
  }
}

export interface ConvertToOutlinesOptions {
  decimalPlaces?: number;
  defaultFontSize?: number;
  defaultFontFamily?: string;
  preserveTextFill?: boolean;
}

const opentypeFontAtlas = new Map<string, opentype.Font>();
const requestedGoogleFontParams = new Set<string>([
  'IBM+Plex+Sans+Arabic:wght@400;500;600;700',
  'Tajawal:wght@500;700',
  'JetBrains+Mono:wght@400;500;600',
]);

function ensureGoogleFontStylesheet(_googleFamilyParam?: string): void {
  // Offline-first build: external Google Fonts network requests are disabled.
  return;
}

let cachedOpentypeModule: typeof opentype | null = null;

async function ensureOpentypeModule(): Promise<typeof opentype> {
  if (cachedOpentypeModule) return cachedOpentypeModule;
  const mod = await import('opentype.js');
  cachedOpentypeModule = (mod as any).default ?? (mod as unknown as typeof opentype);
  return cachedOpentypeModule!;
}

export function registerOpentypeFont(fontFamily: string, fontOrBuffer: opentype.Font | ArrayBuffer): opentype.Font {
  const font =
    fontOrBuffer instanceof ArrayBuffer
      ? (() => {
          if (!cachedOpentypeModule) {
            throw new Error('opentype.js is not loaded yet; call loadOpentypeFont() or parseAndRegisterOpentypeFont() first.');
          }
          return cachedOpentypeModule.parse(fontOrBuffer);
        })()
      : fontOrBuffer;
  const key = String(fontFamily || 'default').trim().toLowerCase().replace(/['"]/g, '');
  opentypeFontAtlas.set(key, font);
  if (!opentypeFontAtlas.has('default')) {
    opentypeFontAtlas.set('default', font);
  }
  return font;
}

export async function parseAndRegisterOpentypeFont(
  fontFamily: string,
  fontOrBuffer: opentype.Font | ArrayBuffer
): Promise<opentype.Font> {
  if (fontOrBuffer instanceof ArrayBuffer) {
    const ot = await ensureOpentypeModule();
    return registerOpentypeFont(fontFamily, ot.parse(fontOrBuffer));
  }
  return registerOpentypeFont(fontFamily, fontOrBuffer);
}

export async function loadOpentypeFont(fontFamily: string, url: string): Promise<opentype.Font | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return await parseAndRegisterOpentypeFont(fontFamily, buf);
  } catch {
    return null;
  }
}

function buildFallbackGeometricTextPath(
  text: string,
  x: number,
  y: number,
  fontSize: number,
  textAnchor: string
): string {
  const clean = text.trim();
  if (!clean) return '';
  const charW = fontSize * 0.56;
  const charH = fontSize * 0.72;
  const gap = fontSize * 0.14;
  const totalW = clean.length * charW + Math.max(0, clean.length - 1) * gap;
  let startX = x;
  if (textAnchor === 'middle') startX = x - totalW / 2;
  else if (textAnchor === 'end') startX = x - totalW;
  const topY = y - charH * 0.78;
  const midY = y - charH * 0.39;
  const botY = y;

  const cmds: string[] = [];
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i].toUpperCase();
    if (ch === ' ') continue;
    const cx0 = startX + i * (charW + gap);
    const cx1 = cx0 + charW;
    const cxM = (cx0 + cx1) / 2;

    switch (ch) {
      case '0':
      case 'O':
      case 'D':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} Z`);
        break;
      case '1':
      case 'I':
      case '|':
        cmds.push(`M ${cxM.toFixed(2)} ${topY.toFixed(2)} L ${cxM.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '2':
      case 'Z':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '3':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} M ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case '4':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)} M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '5':
      case 'S':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '6':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case '7':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case '8':
      case 'B':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} Z M ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx1.toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case '9':
        cmds.push(`M ${cx1.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case 'A':
        cmds.push(`M ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cxM.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} M ${(cx0 + charW * 0.2).toFixed(2)} ${midY.toFixed(2)} L ${(cx1 - charW * 0.2).toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case 'C':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      case 'E':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} M ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${(cx1 - charW * 0.15).toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case 'F':
        cmds.push(`M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} M ${cx0.toFixed(2)} ${midY.toFixed(2)} L ${(cx1 - charW * 0.15).toFixed(2)} ${midY.toFixed(2)}`);
        break;
      case 'X':
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} M ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)}`);
        break;
      default:
        cmds.push(`M ${cx0.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${topY.toFixed(2)} L ${cx1.toFixed(2)} ${botY.toFixed(2)} L ${cx0.toFixed(2)} ${botY.toFixed(2)} Z`);
        break;
    }
  }
  return cmds.join(' ');
}

/**
 * Pre-converts all <text> elements in an SVG string into pure vector <path> outlines
 * using opentype.js (when a binary Font is loaded in opentypeFontAtlas) and the sub-pixel
 * Bezier/Line vector tracer (TopperAndHoopEngine.traceArabicTextToVector), ensuring 100%
 * identical visual fidelity between the UI canvas and exported SVG/DXF files.
 */
export function convertToOutlines(svgString: string, options?: ConvertToOutlinesOptions): string {
  if (!svgString || typeof svgString !== 'string') return '';

  // Fast O(1) short-circuit when SVG contains neither <text> tags nor hidden companion paths
  if (
    !svgString.includes('<text') &&
    !svgString.includes('<TEXT') &&
    !svgString.includes('stroke-opacity="0.01"')
  ) {
    let out = svgString;
    if (!/\bstroke-linejoin=/i.test(out)) {
      out = out.replace(/<svg\b/i, '<svg stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="2"');
    }
    if (!out.includes('fill-rule=')) {
      out = out.replace(/<svg\b/i, '<svg fill-rule="evenodd" clip-rule="evenodd"');
    }
    return out;
  }

  const decimalPlaces = options?.decimalPlaces ?? 3;
  const preserveFill = Boolean(options?.preserveTextFill);

  // 1. Promote any companion hidden vector paths (stroke-opacity="0.01") and strip redundant <text class="axislab-word-text">
  const hasCompanionTracedPath =
    /<path\b[^>]*d="M[^"]+"[^>]*stroke-opacity="0\.01"/i.test(svgString) ||
    /<path\b[^>]*stroke-opacity="0\.01"[^>]*d="M[^"]+"/i.test(svgString);

  let processed = svgString.replace(
    /stroke-opacity="0\.01"/g,
    `stroke-opacity="1" fill="${preserveFill ? '#121212' : 'none'}" fill-rule="evenodd" clip-rule="evenodd"`
  );

  if (hasCompanionTracedPath) {
    processed = processed.replace(/<text\b[^>]*class="axislab-word-text"[^>]*>[\s\S]*?<\/text>/gi, '');
  }

  const getAttr = (attrs: string, name: string): string => {
    const dq = attrs.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'));
    if (dq) return dq[1].trim();
    const sq = attrs.match(new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, 'i'));
    return sq ? sq[1].trim() : '';
  };

  const decodeEntities = (raw: string): string =>
    raw
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();

  // 2. Convert every remaining <text> element into a pure <path> outline
  processed = processed.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi, (_fullMatch, attrStr: string, innerHtml: string) => {
    const plainText = decodeEntities(innerHtml);
    if (!plainText) return '';

    const x = parseFloat(getAttr(attrStr, 'x')) || 0;
    const y = parseFloat(getAttr(attrStr, 'y')) || 0;
    const fontSize = Math.max(2, parseFloat(getAttr(attrStr, 'font-size')) || options?.defaultFontSize || 12);
    const fontFamilyRaw = getAttr(attrStr, 'font-family') || options?.defaultFontFamily || 'Cairo';
    const textAnchor = (getAttr(attrStr, 'text-anchor') || 'start').toLowerCase();
    const dominantBaseline = (getAttr(attrStr, 'dominant-baseline') || '').toLowerCase();
    const strokeAttr = getAttr(attrStr, 'stroke');
    const fillAttr = getAttr(attrStr, 'fill');
    const strokeWidthAttr = getAttr(attrStr, 'stroke-width') || '0.5px';
    const dataLayer = getAttr(attrStr, 'data-layer') || 'SCORE';
    const existingTransform = getAttr(attrStr, 'transform');

    const effectiveStroke =
      strokeAttr && strokeAttr !== 'none'
        ? strokeAttr
        : fillAttr && fillAttr !== 'none' && fillAttr !== '#121212'
        ? fillAttr
        : dataLayer.toUpperCase() === 'CUT'
        ? '#ef4444'
        : '#3b82f6';

    const effectiveFill = preserveFill && fillAttr === '#121212' ? '#121212' : 'none';

    const cleanFamilyKey = fontFamilyRaw.split(',')[0].trim().toLowerCase().replace(/['"]/g, '');
    const otFont = opentypeFontAtlas.get(cleanFamilyKey) || opentypeFontAtlas.get('default') || null;

    let pathD = '';
    let pathTransform = existingTransform;

    // A) Try opentype.js binary Font outline generation first
    if (otFont) {
      try {
        const advWidth = otFont.getAdvanceWidth(plainText, fontSize);
        let anchorX = x;
        if (textAnchor === 'middle') anchorX = x - advWidth / 2;
        else if (textAnchor === 'end') anchorX = x - advWidth;
        const anchorY =
          dominantBaseline === 'central' || dominantBaseline === 'middle'
            ? y + fontSize * 0.34
            : y;
        const otPath = otFont.getPath(plainText, anchorX, anchorY, fontSize);
        pathD = otPath.toPathData(decimalPlaces);
      } catch {
        pathD = '';
      }
    }

    const fontWeightAttr = getAttr(attrStr, 'font-weight');
    const fontStyleAttr = getAttr(attrStr, 'font-style');
    const isArabicText = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(plainText);

    const fontWeightToken =
      fontWeightAttr === '900' ? 'black'
        : fontWeightAttr === '700' || fontWeightAttr === '800' ? 'bold'
        : fontWeightAttr === '600' ? 'semibold'
        : fontWeightAttr === '500' ? 'medium'
        : fontWeightAttr === '300' ? 'light'
        : fontWeightAttr === '400' ? 'regular'
        : '';
    const fontHintForTracer = [
      fontFamilyRaw.split(',')[0].trim().replace(/['"]/g, ''),
      fontWeightToken,
      fontStyleAttr === 'italic' ? 'italic' : '',
    ].filter(Boolean).join(' ');

    // B) Use high-resolution sub-pixel Bezier/Line vector tracer (TopperAndHoopEngine.traceArabicTextToVector)
    if (!pathD) {
      const traced = TopperAndHoopEngine.traceArabicTextToVector(
        plainText,
        fontHintForTracer,
        fontSize,
        Math.max(fontSize * plainText.length * 1.6, 240),
        Math.max(fontSize * 3.0, 120),
        0,
        0,
        Math.max(1.2, fontSize * 0.22)
      );
      if (traced.svgPathD) {
        pathD = traced.svgPathD;
        let offsetX = x;
        if (textAnchor === 'start') offsetX = x + traced.inkWidthMm / 2;
        else if (textAnchor === 'end') offsetX = x - traced.inkWidthMm / 2;
        const offsetY =
          dominantBaseline === 'central' || dominantBaseline === 'middle'
            ? y
            : y - traced.inkHeightMm * 0.35;
        const translateStr =
          Math.abs(offsetX) > 1e-3 || Math.abs(offsetY) > 1e-3
            ? `translate(${offsetX.toFixed(2)}, ${offsetY.toFixed(2)})`
            : '';
        pathTransform = [existingTransform, translateStr].filter(Boolean).join(' ');
      }
    }

    // C) Preserve shaped RTL Arabic <text> instead of replacing Arabic glyphs with tofu rectangles when no outline tracer is available
    if (!pathD) {
      if (isArabicText) {
        return _fullMatch;
      }
      pathD = buildFallbackGeometricTextPath(plainText, x, y, fontSize, textAnchor);
    }

    if (!pathD) return '';

    const transformAttr = pathTransform ? ` transform="${pathTransform}"` : '';
    const safeTextLabel = plainText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    return `<path d="${pathD}"${transformAttr} fill="${effectiveFill}" stroke="${effectiveStroke}" stroke-width="${strokeWidthAttr}" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" stroke-miterlimit="2" fill-rule="evenodd" clip-rule="evenodd" data-layer="${dataLayer}" data-text-label="${safeTextLabel}" />`;
  });

  if (!/\bstroke-linejoin=/i.test(processed)) {
    processed = processed.replace(/<svg\b/i, '<svg stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="2"');
  }
  if (!/\bfill-rule=/i.test(processed)) {
    processed = processed.replace(/<svg\b/i, '<svg fill-rule="evenodd" clip-rule="evenodd"');
  }

  return processed;
}

// 9. Master Dispatcher Function linking every Tool & Engine in CategoriesConfig
export function applySvgGradientWithLaserStroke(
  svgString: string,
  params?: Record<string, any>,
  uniqueSuffix?: string
): string {
  if (!svgString || !params) return svgString;
  const isEnabled =
    params.svgGradientEnabled === true ||
    params.svgGradientEnabled === 'نعم' ||
    params.svgGradientEnabled === 'true';
  if (!isEnabled) return svgString;

  const gradType = String(params.svgGradientType || 'linear') === 'radial' ? 'radial' : 'linear';
  const startColor = String(params.svgGradientStartColor || '#10b981');
  const endColor = String(params.svgGradientEndColor || '#f59e0b');
  const angleDeg = Number.isFinite(Number(params.svgGradientAngle))
    ? Number(params.svgGradientAngle)
    : 135;
  const fillOpacity = Number.isFinite(Number(params.svgGradientOpacity))
    ? Math.max(0.05, Math.min(1, Number(params.svgGradientOpacity)))
    : 0.35;

  const cleanColorHash = (c: string) => c.replace(/[^a-zA-Z0-9]/g, '');
  const gradId = `axis-laser-grad-${uniqueSuffix || `${cleanColorHash(startColor)}-${cleanColorHash(endColor)}-${Math.round(angleDeg)}`}`;

  const rad = (angleDeg * Math.PI) / 180;
  const x1 = `${Math.round(50 - Math.cos(rad) * 50)}%`;
  const y1 = `${Math.round(50 - Math.sin(rad) * 50)}%`;
  const x2 = `${Math.round(50 + Math.cos(rad) * 50)}%`;
  const y2 = `${Math.round(50 + Math.sin(rad) * 50)}%`;

  const gradDef =
    gradType === 'radial'
      ? `<defs id="${gradId}-defs"><radialGradient id="${gradId}" cx="50%" cy="50%" r="55%" fx="50%" fy="50%"><stop offset="0%" stop-color="${startColor}" stop-opacity="${fillOpacity}" /><stop offset="100%" stop-color="${endColor}" stop-opacity="${fillOpacity}" /></radialGradient></defs>`
      : `<defs id="${gradId}-defs"><linearGradient id="${gradId}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0%" stop-color="${startColor}" stop-opacity="${fillOpacity}" /><stop offset="100%" stop-color="${endColor}" stop-opacity="${fillOpacity}" /></linearGradient></defs>`;

  let updatedSvg = svgString.replace(/<defs id="axis-laser-grad-[^"]*-defs">[\s\S]*?<\/defs>/g, '');
  updatedSvg = updatedSvg.replace(/(<svg[^>]*>)/i, `$1\n  ${gradDef}`);

  updatedSvg = updatedSvg.replace(
    /<(path|rect|circle|ellipse|polygon)\b([^>]*?)(\/?>)/gi,
    (fullMatch, tagName, attrs, closeBracket) => {
      if (/data-layer\s*=\s*["']GUIDE["']/i.test(attrs) || /stroke-dasharray/i.test(attrs)) {
        return fullMatch;
      }
      let nextAttrs = attrs;
      if (/\bfill\s*=\s*["'][^"']*["']/i.test(nextAttrs)) {
        nextAttrs = nextAttrs.replace(/\bfill\s*=\s*["'][^"']*["']/i, `fill="url(#${gradId})"`);
      } else {
        nextAttrs += ` fill="url(#${gradId})"`;
      }
      if (/\bfill-opacity\s*=\s*["'][^"']*["']/i.test(nextAttrs)) {
        nextAttrs = nextAttrs.replace(
          /\bfill-opacity\s*=\s*["'][^"']*["']/i,
          `fill-opacity="${fillOpacity}"`
        );
      }
      // الحفاظ الصارم على مسار الـ Stroke للقص بالليزر
      if (!/\bstroke\s*=\s*["'][^"']*["']/i.test(nextAttrs) || /\bstroke\s*=\s*["']none["']/i.test(nextAttrs)) {
        nextAttrs = nextAttrs.replace(/\bstroke\s*=\s*["']none["']/i, '').trim();
        nextAttrs += ' stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke"';
      }
      return `<${tagName}${nextAttrs}${closeBracket}`;
    }
  );

  return updatedSvg;
}

export interface DogboneFilletOptions {
  enabled?: boolean;
  /** Dogbone circular relief radius in mm (default: 0.8mm or derived from kerf). */
  radiusMm?: number;
  /** Corner angle tolerance around 90° in degrees (default: 12°). */
  angleToleranceDeg?: number;
}

interface Pt2D {
  x: number;
  y: number;
}

function parseClosedLinearSubpath(subD: string): Pt2D[] | null {
  if (/[CcSsQqTtAa]/.test(subD)) return null;
  const tokens = subD.match(/[MmLlHhVvZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens || tokens.length < 4) return null;

  const pts: Pt2D[] = [];
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let explicitlyClosed = false;
  let i = 0;

  const readNum = (): number | null => {
    if (i >= tokens.length || /^[MmLlHhVvZz]$/.test(tokens[i])) return null;
    const v = parseFloat(tokens[i++]);
    return Number.isFinite(v) ? v : null;
  };

  while (i < tokens.length) {
    if (/^[MmLlHhVvZz]$/.test(tokens[i])) {
      cmd = tokens[i++];
    } else if (!cmd) {
      return null;
    }

    if (cmd === 'Z' || cmd === 'z') {
      explicitlyClosed = true;
      cx = sx;
      cy = sy;
      cmd = '';
      continue;
    }

    if (cmd === 'H' || cmd === 'h') {
      const x = readNum();
      if (x === null) return null;
      cx = cmd === 'h' ? cx + x : x;
      pts.push({ x: cx, y: cy });
      continue;
    }

    if (cmd === 'V' || cmd === 'v') {
      const y = readNum();
      if (y === null) return null;
      cy = cmd === 'v' ? cy + y : y;
      pts.push({ x: cx, y: cy });
      continue;
    }

    const x = readNum();
    const y = readNum();
    if (x === null || y === null) return null;

    if (cmd === 'M') {
      cx = x; cy = y; sx = x; sy = y;
      pts.push({ x: cx, y: cy });
      cmd = 'L';
    } else if (cmd === 'm') {
      cx += x; cy += y; sx = cx; sy = cy;
      pts.push({ x: cx, y: cy });
      cmd = 'l';
    } else if (cmd === 'L') {
      cx = x; cy = y;
      pts.push({ x: cx, y: cy });
    } else if (cmd === 'l') {
      cx += x; cy += y;
      pts.push({ x: cx, y: cy });
    } else {
      return null;
    }
  }

  // Remove consecutive duplicate vertices
  const cleaned: Pt2D[] = [];
  for (const p of pts) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-4) {
      cleaned.push(p);
    }
  }
  const implicitlyClosed =
    cleaned.length > 2 &&
    Math.hypot(cleaned[0].x - cleaned[cleaned.length - 1].x, cleaned[0].y - cleaned[cleaned.length - 1].y) <= 1e-3;
  if (implicitlyClosed) {
    cleaned.pop();
  }
  if ((!explicitlyClosed && !implicitlyClosed) || cleaned.length < 4) return null;
  return cleaned;
}

function signedAreaSvg(pts: Pt2D[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a * 0.5;
}

function pointInPoly(pt: Pt2D, poly: Pt2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isCutPathElement(attrs: string): boolean {
  if (/\bdata-text-label\s*=/i.test(attrs)) return false;
  const layerMatch = attrs.match(/\bdata-layer\s*=\s*["']([^"']*)["']/i);
  if (layerMatch) {
    const layer = layerMatch[1].trim().toUpperCase();
    return layer === 'CUT';
  }
  const classMatch = attrs.match(/\bclass\s*=\s*["']([^"']*)["']/i);
  if (classMatch) {
    const cls = classMatch[1].toLowerCase();
    if (/\b(score|engrave|text|guide|grid)\b/.test(cls)) return false;
    if (/\bcut\b/.test(cls)) return true;
  }
  const strokeMatch = attrs.match(/\bstroke\s*=\s*["']([^"']*)["']/i);
  if (strokeMatch) {
    const s = strokeMatch[1].trim().toLowerCase();
    return s === '#ef4444' || s === '#ff0000' || s === '#dc2626' || s === '#f87171' || s === 'red';
  }
  return false;
}

/**
 * Automatically adds circular dogbone fillet overcuts to interior (concave) right-angle
 * corners of closed CUT paths (including finger-joint notches on outer contours and all
 * four inside corners of nested rectangular mortise slots).
 */
export function applyDogboneFilletsToSvg(
  svgString: string,
  options?: DogboneFilletOptions
): string {
  if (!svgString || typeof svgString !== 'string' || !svgString.includes('<path')) {
    return svgString;
  }
  const radiusMm = Math.max(0.15, Math.min(6.0, Number(options?.radiusMm) || 0.8));
  const angleTolDeg = Math.max(1, Math.min(35, Number(options?.angleToleranceDeg) || 12));
  const SETBACK_RATIO = 0.55; // g = 0.55 * r -> circular pocket clears corner P by 0.468 * r

  interface PathRecord {
    start: number;
    end: number;
    fullMatch: string;
    dValue: string;
    dStartInMatch: number;
    dEndInMatch: number;
    transformKey: string;
    subpaths: { raw: string; pts: Pt2D[] | null }[];
  }

  interface LoopRef {
    pathIdx: number;
    subIdx: number;
    transformKey: string;
    pts: Pt2D[];
    absArea: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    depth: number;
  }

  const pathRecords: PathRecord[] = [];
  const allLoops: LoopRef[] = [];
  const pathRe = /<path\b([^>]*?)\/?>/gi;
  let m: RegExpExecArray | null;

  while ((m = pathRe.exec(svgString)) !== null) {
    const attrs = m[1];
    if (!isCutPathElement(attrs)) continue;

    const dMatch = /\bd\s*=\s*(["'])([\s\S]*?)\1/i.exec(m[0]);
    if (!dMatch) continue;
    const dValue = dMatch[2];
    const quoteIdx = dMatch.index + dMatch[0].indexOf(dMatch[1]) + 1;
    const dStartInMatch = quoteIdx;
    const dEndInMatch = quoteIdx + dValue.length;

    const tMatch = attrs.match(/\btransform\s*=\s*["']([^"']*)["']/i);
    const transformKey = tMatch ? tMatch[1].replace(/\s+/g, ' ').trim() : '';

    const rawSubs = dValue
      .split(/(?=[Mm])/)
      .map((s) => s.trim())
      .filter(Boolean);

    const pathIdx = pathRecords.length;
    const subpaths: { raw: string; pts: Pt2D[] | null }[] = [];

    for (let sIdx = 0; sIdx < rawSubs.length; sIdx++) {
      const raw = rawSubs[sIdx];
      const pts = parseClosedLinearSubpath(raw);
      subpaths.push({ raw, pts });
      if (pts) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        allLoops.push({
          pathIdx,
          subIdx: sIdx,
          transformKey,
          pts,
          absArea: Math.abs(signedAreaSvg(pts)),
          minX,
          maxX,
          minY,
          maxY,
          depth: 0,
        });
      }
    }

    pathRecords.push({
      start: m.index,
      end: m.index + m[0].length,
      fullMatch: m[0],
      dValue,
      dStartInMatch,
      dEndInMatch,
      transformKey,
      subpaths,
    });
  }

  if (allLoops.length === 0) return svgString;

  // Determine nesting depth among closed CUT loops sharing the same transform
  for (let i = 0; i < allLoops.length; i++) {
    const inner = allLoops[i];
    if (inner.absArea < 0.25) continue;
    let depth = 0;
    for (let j = 0; j < allLoops.length; j++) {
      if (i === j) continue;
      const outer = allLoops[j];
      if (outer.transformKey !== inner.transformKey) continue;
      if (outer.absArea <= inner.absArea * 1.01) continue;
      if (
        inner.minX < outer.minX - 1e-3 ||
        inner.maxX > outer.maxX + 1e-3 ||
        inner.minY < outer.minY - 1e-3 ||
        inner.maxY > outer.maxY + 1e-3
      ) {
        continue;
      }
      if (pointInPoly(inner.pts[0], outer.pts)) {
        depth++;
      }
    }
    inner.depth = depth;
  }

  const fmtC = (v: number) => (Math.abs(v) < 1e-9 ? '0.000' : v.toFixed(3));
  const modifiedDByPath = new Map<number, string>();

  const buildDogboneSubpath = (rawPts: Pt2D[], isHole: boolean): { d: string; added: number } => {
    const signed = signedAreaSvg(rawPts);
    if (Math.abs(signed) < 0.25) return { d: '', added: 0 };

    // Normalize so solid material is ALWAYS on the right side of every directed edge in SVG y-down:
    //   outer contour (even depth): CW (signedArea > 0)
    //   inner hole    (odd depth):  CCW (signedArea < 0)
    const shouldReverse = isHole ? signed > 0 : signed < 0;
    const pts = shouldReverse ? [...rawPts].reverse() : rawPts;
    const n = pts.length;

    const cmds: string[] = [];
    let added = 0;

    for (let i = 0; i < n; i++) {
      const pPrev = pts[(i - 1 + n) % n];
      const pCurr = pts[i];
      const pNext = pts[(i + 1) % n];

      const inDx = pCurr.x - pPrev.x;
      const inDy = pCurr.y - pPrev.y;
      const lenIn = Math.hypot(inDx, inDy);

      const outDx = pNext.x - pCurr.x;
      const outDy = pNext.y - pCurr.y;
      const lenOut = Math.hypot(outDx, outDy);

      let isInteriorRightAngle = false;
      let uInX = 0, uInY = 0, uOutX = 0, uOutY = 0;
      if (lenIn >= 0.5 && lenOut >= 0.5) {
        uInX = inDx / lenIn;
        uInY = inDy / lenIn;
        uOutX = outDx / lenOut;
        uOutY = outDy / lenOut;
        const cross = uInX * uOutY - uInY * uOutX;
        const dot = uInX * uOutX + uInY * uOutY;
        // With solid material on the right side, concave wood corners satisfy cross < 0
        if (cross < -0.5) {
          const turnAngleDeg = (Math.atan2(Math.abs(cross), dot) * 180) / Math.PI;
          if (Math.abs(turnAngleDeg - 90) <= angleTolDeg) {
            isInteriorRightAngle = true;
          }
        }
      }

      if (isInteriorRightAngle) {
        const maxG = Math.min(lenIn, lenOut) * 0.42;
        const g = Math.min(radiusMm * SETBACK_RATIO, maxG);
        if (g >= 0.12) {
          const R = g / SETBACK_RATIO;
          const ax = pCurr.x - uInX * g;
          const ay = pCurr.y - uInY * g;
          const bx = pCurr.x + uOutX * g;
          const by = pCurr.y + uOutY * g;
          cmds.push(`${cmds.length === 0 ? 'M' : 'L'} ${fmtC(ax)} ${fmtC(ay)}`);
          cmds.push(`A ${fmtC(R)} ${fmtC(R)} 0 1 0 ${fmtC(bx)} ${fmtC(by)}`);
          added++;
          continue;
        }
      }

      cmds.push(`${cmds.length === 0 ? 'M' : 'L'} ${fmtC(pCurr.x)} ${fmtC(pCurr.y)}`);
    }

    cmds.push('Z');
    return { d: cmds.join(' '), added };
  };

  // Group loop references per path
  const loopsByPath = new Map<number, Map<number, LoopRef>>();
  for (const lr of allLoops) {
    let subMap = loopsByPath.get(lr.pathIdx);
    if (!subMap) {
      subMap = new Map();
      loopsByPath.set(lr.pathIdx, subMap);
    }
    subMap.set(lr.subIdx, lr);
  }

  for (const [pathIdx, subMap] of loopsByPath.entries()) {
    const rec = pathRecords[pathIdx];
    let pathAdded = 0;
    const nextSubs = rec.subpaths.map((sp, sIdx) => {
      const lr = subMap.get(sIdx);
      if (!lr || !sp.pts) return sp.raw;
      const res = buildDogboneSubpath(sp.pts, lr.depth % 2 === 1);
      if (res.added > 0) {
        pathAdded += res.added;
        return res.d;
      }
      return sp.raw;
    });
    if (pathAdded > 0) {
      modifiedDByPath.set(pathIdx, nextSubs.join(' '));
    }
  }

  if (modifiedDByPath.size === 0) return svgString;

  // Rebuild SVG replacing only modified d="..." attributes from back to front
  let out = svgString;
  const indices = Array.from(modifiedDByPath.keys()).sort((a, b) => b - a);
  for (const idx of indices) {
    const rec = pathRecords[idx];
    const newD = modifiedDByPath.get(idx)!;
    const updatedTag =
      rec.fullMatch.slice(0, rec.dStartInMatch) +
      newD +
      rec.fullMatch.slice(rec.dEndInMatch);
    out = out.slice(0, rec.start) + updatedTag + out.slice(rec.end);
  }
  return out;
}

