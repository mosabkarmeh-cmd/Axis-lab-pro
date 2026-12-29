/**
 * Axis Lab Pro — Unified Engine Execution Dispatcher & LRU Cache
 */
import { IslamicPatternsEngine } from '../AxisLab_IslamicPatternsEngine';
import { buildSvgAndDxfFromPolylines, type ParsedDxfPolyline } from '../AxisLab_DxfImporter';
import { ExtendedBoxEngines } from '../AxisLab_ExtendedBoxes';
import { ExpandedCatalogEngines } from '../AxisLab_ExpandedCatalogEngine';
import { NewSectorShapesEngine } from '../AxisLab_NewSectorShapesEngine';
import { defaultPluginRegistry } from '../AxisLab_PluginRegistry';
import { convertPathsToDXF, type EngineOutput } from './dxfEngine';
import {
  IndustrialMathCore,
  BoxMakerEngine,
  PartUnfolderEngine,
  Joinery2DEngine,
  ArchAndStandEngine,
  Layered3DEngine,
} from './boxesAndJoinery';
import {
  FontAutoScaler,
  TopperAndHoopEngine,
  MegaMathDispatch,
  convertToOutlines,
  applySvgGradientWithLaserStroke,
  applyDogboneFilletsToSvg,
} from './fontsAndToppers';
import { SpecializedEngineeringEngines } from './specializedEngines';
import { ImageToVectorEngine } from './imageToVectorEngine';

const engineExecutionCache = new Map<string, EngineOutput>();

function buildEngineCacheKey(toolKey: string, engineName: string, params: Record<string, any>): string {
  if (!params || typeof params !== 'object') return `${toolKey}::${engineName}`;
  const keys = Object.keys(params).sort();
  let keyAcc = `${toolKey}::${engineName}|`;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = params[k];
    if (v === undefined || typeof v === 'function') continue;
    if (v && typeof v === 'object') {
      const fName = v.name || '';
      const fUpd = v.updatedAt || '';
      const fLen = typeof v.content === 'string' ? v.content.length : typeof v.dataUrl === 'string' ? v.dataUrl.length : '';
      const fHead = typeof v.content === 'string' ? v.content.slice(0, 48) : typeof v.dataUrl === 'string' ? v.dataUrl.slice(0, 48) : '';
      keyAcc += `${k}:${fName}_${fUpd}_${fLen}_${fHead};`;
    } else if (typeof v === 'string' && v.length > 160) {
      keyAcc += `${k}:len${v.length}_${v.slice(0, 48)}_${v.slice(-48)};`;
    } else {
      keyAcc += `${k}:${String(v)};`;
    }
  }
  return keyAcc;
}

function sanitizeEngineParams(params: Record<string, any>): Record<string, any> {
  if (!params || typeof params !== 'object') return {};
  const cleaned: Record<string, any> = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'number' && !Number.isFinite(v)) {
      cleaned[k] = undefined;
    } else if (v === null && /^(width|depth|height|thickness|kerf|tabWidth|diameter|radius|size|outer|inner)/i.test(k)) {
      cleaned[k] = undefined;
    } else if (typeof v === 'number' && v < 0 && /^(width|depth|height|thickness|kerf|tabWidth|diameter|radius|size)/i.test(k)) {
      cleaned[k] = 0;
    } else {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

export function executeAxisLabEngine(toolKey: string, engineName: string, params: Record<string, any>): EngineOutput {
  const safeParams = sanitizeEngineParams(params);
  let fontPendingLoad = false;
  if (safeParams?.font && typeof document !== 'undefined' && 'fonts' in document) {
    try {
      const fSpec = TopperAndHoopEngine.resolveFontSpec(String(safeParams.font));
      const sampleText = String(safeParams.text || safeParams.title || safeParams.name || safeParams.label || 'أكسيس لاب');
      fontPendingLoad = !document.fonts.check(`${fSpec.style} ${fSpec.weight} 36px ${fSpec.familyCss}`, sampleText);
    } catch {
      fontPendingLoad = false;
    }
  }

  const cacheKey = buildEngineCacheKey(toolKey, engineName, safeParams);
  if (!fontPendingLoad) {
    const cached = engineExecutionCache.get(cacheKey);
    if (cached) {
      // Refresh LRU order
      engineExecutionCache.delete(cacheKey);
      engineExecutionCache.set(cacheKey, cached);
      return cached;
    }
  }

  const rawOutput = executeAxisLabEngineInternal(toolKey, engineName, safeParams);
  const outlinedSvg = convertToOutlines(rawOutput.svg, { preserveTextFill: true });
  const dogboneEnabled =
    params?.dogboneEnabled === true ||
    params?.dogboneEnabled === 'نعم' ||
    params?.dogboneEnabled === 'true' ||
    params?.dogboneFillets === true;
  const processedSvg = dogboneEnabled
    ? applyDogboneFilletsToSvg(outlinedSvg, {
        enabled: true,
        radiusMm:
          Number(params?.dogboneRadius) ||
          (Number(params?.kerf) > 0 ? Math.max(0.5, Number(params.kerf) * 2) : 0.8),
        angleToleranceDeg: Number(params?.dogboneAngleTolerance) || 12,
      })
    : outlinedSvg;
  const finalResult: EngineOutput = {
    ...rawOutput,
    svg: applySvgGradientWithLaserStroke(processedSvg, params),
  };

  if (!fontPendingLoad) {
    if (engineExecutionCache.size >= 256) {
      const oldestKey = engineExecutionCache.keys().next().value;
      if (oldestKey) engineExecutionCache.delete(oldestKey);
    }
    engineExecutionCache.set(cacheKey, finalResult);
  }
  return finalResult;
}

function executeAxisLabEngineInternal(toolKey: string, _engineName: string, params: Record<string, any>): EngineOutput {
  switch (toolKey) {
    case 'ClassicTopper':
      return TopperAndHoopEngine.generateClassicTopper(params);
    case 'HoopTopper':
      return TopperAndHoopEngine.generateHoopTopper(params);
    case 'DynamicNameTag': {
      const text = String(params.text || 'رمضان كريم');
      const fontSpec = TopperAndHoopEngine.resolveFontSpec(params.font);
      const requestedFontSize = Number(params.fontSize) || 38;
      const shapeType = String(params.shapeType || 'circle');
      const isTextContour =
        shapeType.includes('أوفسيت حر') || shapeType === 'contour' || shapeType === 'none';
      const w = Number(params.width) || 150;
      const h = shapeType === 'circle' ? w : Number(params.height) || 150;
      const offsetMm = Math.max(2, Number(params.offset) || 7);
      const holeR = Number(params.holeRadius) ?? 3.5;
      const textLayer = String(params.textLayer || 'ENGRAVE');
      const shapeLayer = String(params.shapeLayer || 'CUT');
      const addStick = params.addStick === 'نعم' || params.addStick === true;
      const stickL = Number(params.stickLength) || 75;
      const stickW = Math.min(w * 0.4, Number(params.stickWidth) || 6);

      const shapeColor = shapeLayer === 'SCORE' ? '#3b82f6' : '#ef4444';
      const textColor = textLayer === 'CUT' ? '#ef4444' : textLayer === 'SCORE' ? '#3b82f6' : '#f59e0b';

      const stickEndType = String(params.stickEndType || 'نهاية مدببة للغرس (Pointed Spike)');
      const halfStick = stickW / 2;
      const stickBottomY = h / 2 + stickL - 1;
      const stickBottomSeg = TopperAndHoopEngine.buildStickBottomPath(halfStick, stickBottomY, stickL, stickEndType);

      const tagShapeKind: 'circle' | 'oval' | 'roundRect' | 'rectangle' | 'contour' =
        shapeType === 'circle'
          ? 'circle'
          : shapeType === 'oval'
          ? 'oval'
          : shapeType === 'roundRect'
          ? 'roundRect'
          : isTextContour
          ? 'contour'
          : 'rectangle';

      const wordSpacingMm = Math.max(0.5, Number(params.wordSpacing ?? 3.5));
      const autoScaled = FontAutoScaler.calculateMaxFontSize({
        text,
        fontOption: params.font,
        requestedFontSizeMm: requestedFontSize,
        shapeType: tagShapeKind,
        widthMm: w,
        heightMm: h,
        offsetMm: isTextContour ? offsetMm : 5,
        holeRadiusMm: isTextContour ? 0 : holeR,
        autoScaleMode: params.autoScaleFont,
        wordSpacingMm,
      });

      const traced = TopperAndHoopEngine.traceArabicTextToVector(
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

      const tagContour = isTextContour
        ? TopperAndHoopEngine.generateTextContourOffset({
            rawText: text,
            fontOption: params.font,
            effectiveFontSizeMm: effectiveFontSize,
            wordSpacingMm,
            offsetMm,
            centerYOffsetMm: autoScaled.centerYOffsetMm,
            addStick,
            stickWidthMm: stickW,
            stickLengthMm: stickL,
            stickEndType,
            topHoleRadiusMm: holeR,
          })
        : null;

      let outlineSvg = '';
      if (isTextContour && tagContour) {
        outlineSvg = `<path d="${tagContour.outerSvgPathD}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" data-layer="${shapeLayer}" />`;
      } else if (addStick) {
        if (shapeType === 'circle' || shapeType === 'oval') {
          const rx = w / 2;
          const ry = h / 2;
          const intersectY = ry * Math.sqrt(Math.max(0, 1 - (halfStick * halfStick) / (rx * rx)));
          const unifiedD = `M ${-halfStick.toFixed(2)} ${intersectY.toFixed(2)} A ${rx} ${ry} 0 1 1 ${halfStick.toFixed(2)} ${intersectY.toFixed(2)} ${stickBottomSeg} Z`;
          outlineSvg = `<path d="${unifiedD}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="${shapeLayer}" />`;
        } else {
          const unifiedD = `M ${-halfStick} ${h / 2} L ${-w / 2} ${h / 2} L ${-w / 2} ${-h / 2} L ${w / 2} ${-h / 2} L ${w / 2} ${h / 2} L ${halfStick} ${h / 2} ${stickBottomSeg} Z`;
          outlineSvg = `<path d="${unifiedD}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" stroke-linejoin="round" data-layer="${shapeLayer}" />`;
        }
      } else {
        if (shapeType === 'circle') {
          outlineSvg = `<circle cx="0" cy="0" r="${w / 2}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="${shapeLayer}" />`;
        } else if (shapeType === 'oval') {
          outlineSvg = `<ellipse cx="0" cy="0" rx="${w / 2}" ry="${h / 2}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="${shapeLayer}" />`;
        } else if (shapeType === 'roundRect') {
          const rx = Math.min(w, h) * 0.12;
          outlineSvg = `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="${shapeLayer}" />`;
        } else {
          outlineSvg = `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="none" stroke="${shapeColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="${shapeLayer}" />`;
        }
      }

      const holeY = isTextContour && tagContour ? tagContour.topHoleCenterYMm : -h / 2 + holeR + 4;
      const holeSvg =
        holeR > 0
          ? `<circle cx="0" cy="${holeY.toFixed(2)}" r="${holeR}" fill="none" stroke="#ef4444" stroke-width="0.5px" vector-effect="non-scaling-stroke" data-layer="CUT" />`
          : '';

      const clipId = `tag-inner-clip-${Math.round(w)}-${Math.round(h)}`;
      const clipRx = Math.max(10, w / 2 - 3);
      const clipRy = Math.max(10, h / 2 - 3);
      let clipShapeEl = `<rect x="${(-clipRx).toFixed(1)}" y="${(-clipRy).toFixed(1)}" width="${(clipRx * 2).toFixed(1)}" height="${(clipRy * 2).toFixed(1)}" />`;
      if (shapeType === 'circle' || shapeType === 'oval') {
        clipShapeEl = `<ellipse cx="0" cy="0" rx="${clipRx.toFixed(1)}" ry="${clipRy.toFixed(1)}" />`;
      } else if (isTextContour && tagContour) {
        const cwClip = Math.max(w, tagContour.maxXMm - tagContour.minXMm + offsetMm * 2);
        const chClip = Math.max(h, tagContour.maxYMm - tagContour.minYMm + offsetMm * 2);
        clipShapeEl = `<rect x="${(-cwClip / 2).toFixed(1)}" y="${(-chClip / 2).toFixed(1)}" width="${cwClip.toFixed(1)}" height="${chClip.toFixed(1)}" />`;
      }

      const arabicWordsSvg = TopperAndHoopEngine.buildNonOverlappingArabicSvgText(
        text,
        fontSpec,
        effectiveFontSize,
        autoScaled.centerYOffsetMm,
        textColor,
        textLayer,
        wordSpacingMm
      );

      const vectorArabicSvg = `
        <g clip-path="url(#${clipId})">
          ${
            traced.svgPathD
              ? `<path d="${traced.svgPathD}" fill="#121212" stroke="${textColor}" stroke-width="0.5px" vector-effect="non-scaling-stroke" fill-rule="evenodd" data-layer="${textLayer}" />`
              : arabicWordsSvg
          }
        </g>
      `;

      const minXBound = isTextContour && tagContour ? Math.min(-w / 2, tagContour.minXMm) : -w / 2;
      const maxXBound = isTextContour && tagContour ? Math.max(w / 2, tagContour.maxXMm) : w / 2;
      const minYBound = isTextContour && tagContour ? Math.min(-h / 2, tagContour.minYMm) : -h / 2;
      const maxYBound = isTextContour && tagContour ? Math.max(h / 2 + (addStick ? stickL - 1 : 0), tagContour.maxYMm) : h / 2 + (addStick ? stickL - 1 : 0);

      const actualW = Math.round(Math.max(w, maxXBound - minXBound));
      const actualH = Math.round(Math.max(h + (addStick ? stickL - 1 : 0), maxYBound - minYBound));
      const vbX = minXBound;
      const vbY = minYBound;
      const vbW = Math.max(1, maxXBound - minXBound);
      const vbH = Math.max(1, maxYBound - minYBound);

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX.toFixed(2)} ${vbY.toFixed(2)} ${vbW.toFixed(2)} ${vbH.toFixed(2)}" width="${actualW}mm" height="${actualH}mm">
        <defs>
          <style>path, rect, circle, ellipse, polygon, polyline, line { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: none; } text { vector-effect: non-scaling-stroke; stroke-width: 0.5px; fill: #121212; paint-order: stroke fill; }</style>
          <clipPath id="${clipId}">
            ${clipShapeEl}
          </clipPath>
        </defs>
        ${outlineSvg}
        ${holeSvg}
        ${vectorArabicSvg}
      </svg>`;

      const holePts: [number, number][] = [];
      if (holeR > 0) {
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          holePts.push([holeR * Math.cos(a), holeY + holeR * Math.sin(a)]);
        }
      }

      const outerTagPts: [number, number][] = [];
      if (isTextContour && tagContour) {
        outerTagPts.push(...tagContour.outerDxfPoints);
      } else if (shapeType === 'circle' || shapeType === 'oval') {
        const rx = w / 2;
        const ry = h / 2;
        const steps = 48;
        if (addStick) {
          const ratio = Math.min(0.95, halfStick / rx);
          const startAngle = Math.PI / 2 - Math.asin(ratio);
          const endAngle = -Math.PI * 1.5 + Math.asin(ratio);
          for (let i = 0; i <= steps; i++) {
            const a = startAngle - (i / steps) * (startAngle - endAngle);
            outerTagPts.push([rx * Math.cos(a), ry * Math.sin(a)]);
          }
          outerTagPts.push(...TopperAndHoopEngine.buildStickBottomDxfPoints(halfStick, stickBottomY, stickL, stickEndType));
        } else {
          for (let i = 0; i < steps; i++) {
            const a = (i / steps) * Math.PI * 2;
            outerTagPts.push([rx * Math.cos(a), ry * Math.sin(a)]);
          }
        }
      } else if (addStick) {
        outerTagPts.push(
          [-halfStick, h / 2],
          [-w / 2, h / 2],
          [-w / 2, -h / 2],
          [w / 2, -h / 2],
          [w / 2, h / 2],
          [halfStick, h / 2],
          ...TopperAndHoopEngine.buildStickBottomDxfPoints(halfStick, stickBottomY, stickL, stickEndType)
        );
      } else {
        outerTagPts.push([-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]);
      }

      const tagDxfPaths: { layer: string; points: [number, number][]; closed?: boolean }[] = [
        {
          layer: shapeLayer,
          points: outerTagPts,
          closed: true,
        },
      ];

      for (const poly of traced.dxfPolylines) {
        tagDxfPaths.push({
          layer: textLayer,
          points: poly,
          closed: true,
        });
      }

      if (holePts.length > 0) {
        tagDxfPaths.push({ layer: 'CUT', points: holePts, closed: true });
      }

      return {
        svg,
        dxf: convertPathsToDXF(tagDxfPaths),
        widthMm: actualW,
        heightMm: actualH,
        partsCount: 1,
        cutPathLengthMm: Math.round((actualW + actualH) * 2 + (addStick ? stickL * 2 : 0) + traced.dxfPolylines.length * 16),
      };
    }
    case 'FingerJointBox':
      return BoxMakerEngine.generateBox(
        params.width,
        params.depth,
        params.height,
        params.thickness,
        params.tabWidth,
        params.kerf,
        params.isClosed !== 'مفتوح (5 أوجه)',
        {
          fingerMode: params.fingerMode,
          dimensionMode: params.dimensionMode,
          fitTolerance: params.fitTolerance,
          jointClearance: params.jointClearance,
          kerfCompensationPercent: params.kerfCompensationPercent,
          fingerDepthAllowance: params.fingerDepthAllowance,
          frontWindowStyle: params.frontWindowStyle,
          windowMargin: params.windowMargin,
          sideHandles: params.sideHandles,
          handlePlacement: params.handlePlacement,
          handleWidth: params.handleWidth,
          handleHeight: params.handleHeight,
          handleCornerRadius: params.handleCornerRadius,
          handleTopOffset: params.handleTopOffset,
          handlePocketDepth: params.handlePocketDepth,
          handleFingerCount: params.handleFingerCount,
          ventilationPattern: params.ventilationPattern,
          internalDividerCount: params.internalDividerCount,
          partitionGridCols: params.partitionGridCols,
          partitionGridRows: params.partitionGridRows,
          partitionJoineryMode: params.partitionJoineryMode,
          partitionHeightPercent: params.partitionHeightPercent,
          partitionFingerCount: params.partitionFingerCount,
          partitionSlotClearance: params.partitionSlotClearance,
          partitionFingerScoop: params.partitionFingerScoop,
          sideWallPegLocks: params.sideWallPegLocks,
          pegLockStyle: params.pegLockStyle,
          pegProtrusionMm: params.pegProtrusionMm,
          pegClearance: params.pegClearance,
          pegSpareCount: params.pegSpareCount,
          hingeType: params.hingeType,
          livingHingePattern: params.livingHingePattern,
          hingeBendRadiusMm: params.hingeBendRadiusMm,
          hingeKerfPitchMm: params.hingeKerfPitchMm,
          hingeBridgeMm: params.hingeBridgeMm,
          pinHingeStyle: params.pinHingeStyle,
          pinHingeCount: params.pinHingeCount,
          pinDiameterMm: params.pinDiameterMm,
          pinClearanceMm: params.pinClearanceMm,
          lidThumbNotch: params.lidThumbNotch,
          engraveDecoration: params.engraveDecoration,
        }
      );
    case 'PartitionGridBox':
      return BoxMakerEngine.generateBox(
        params.width ?? 220,
        params.depth ?? 160,
        params.height ?? 75,
        params.thickness ?? 3,
        params.tabWidth ?? 15,
        params.kerf ?? 0.15,
        params.isClosed !== 'مفتوح (5 أوجه)',
        {
          fingerMode: params.fingerMode,
          dimensionMode: params.dimensionMode,
          fitTolerance: params.fitTolerance,
          jointClearance: params.jointClearance,
          kerfCompensationPercent: params.kerfCompensationPercent,
          fingerDepthAllowance: params.fingerDepthAllowance,
          partitionGridCols: params.partitionGridCols ?? 3,
          partitionGridRows: params.partitionGridRows ?? 2,
          partitionJoineryMode: params.partitionJoineryMode,
          partitionHeightPercent: params.partitionHeightPercent ?? 100,
          partitionFingerCount: params.partitionFingerCount ?? 2,
          partitionSlotClearance: params.partitionSlotClearance ?? 0.04,
          partitionFingerScoop: params.partitionFingerScoop,
          sideWallPegLocks: params.sideWallPegLocks,
          pegLockStyle: params.pegLockStyle,
          pegProtrusionMm: params.pegProtrusionMm,
          pegClearance: params.pegClearance,
          pegSpareCount: params.pegSpareCount,
          hingeType: params.hingeType,
          livingHingePattern: params.livingHingePattern,
          hingeBendRadiusMm: params.hingeBendRadiusMm,
          hingeKerfPitchMm: params.hingeKerfPitchMm,
          hingeBridgeMm: params.hingeBridgeMm,
          pinHingeStyle: params.pinHingeStyle,
          pinHingeCount: params.pinHingeCount,
          pinDiameterMm: params.pinDiameterMm,
          pinClearanceMm: params.pinClearanceMm,
          lidThumbNotch: params.lidThumbNotch,
          sideHandles: params.sideHandles,
          handlePlacement: params.handlePlacement,
          engraveDecoration: params.engraveDecoration,
        }
      );
    case 'UnfoldedLabeledBox':
      return PartUnfolderEngine.unfoldAndNest(
        params.width,
        params.depth,
        params.height,
        params.boardWidth,
        params.boardHeight,
        params.margin,
        params.thickness ?? 3,
        params.kerf ?? 0.15,
        params.fingerMode ?? 'auto',
        params.joineryType !== 'حواف مستقيمة بدون تعشيق (Butt Joint)',
        {
          fitTolerance: params.fitTolerance,
          jointClearance: params.jointClearance,
          kerfCompensationPercent: params.kerfCompensationPercent,
          fingerDepthAllowance: params.fingerDepthAllowance,
        }
      );
    case 'BoxDividers': {
      const w = Math.max(30, Number(params.width) || 180);
      const d = Math.max(30, Number(params.depth) || 140);
      const h = Math.max(15, Number(params.height) || 60);
      const t = Math.max(1, Number(params.thickness) || 3);
      const kerf = Math.max(0, Number(params.kerf ?? 0.15));
      const fingerMode = BoxMakerEngine.parseCombFingerMode(params.fingerMode);
      const endModeStr = String(params.endTabMode || '').toLowerCase();
      const useEndTabs = !endModeStr.includes('flush') && !endModeStr.includes('بدون');
      const endInset = useEndTabs ? t : 0;
      const tabsH = BoxMakerEngine.computeAutoCombFingerCount(Math.max(10, h), t, fingerMode);
      const slotW = Math.max(0.8, t - kerf);
      const halfSlot = slotW * 0.5;
      const rows = Math.max(2, Math.round(Number(params.rows) || 3));
      const cols = Math.max(2, Math.round(Number(params.cols) || 3));
      const slotH = h * 0.5;
      let yOff = 0;
      let svgInner = '';
      const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [];

      // Horizontal dividers (width = w, top-down interlocking cross-slots + automatic comb end tabs)
      const innerSpanW = Math.max(12, w - 2 * endInset);
      const cellW = innerSpanW / cols;
      for (let r = 1; r < rows; r++) {
        const rawPts: [number, number][] = [[endInset, 0]];
        for (let c = 1; c < cols; c++) {
          const x = endInset + c * cellW;
          const xL = Math.max(endInset + 0.5, x - halfSlot);
          const xR = Math.min(w - endInset - 0.5, x + halfSlot);
          rawPts.push([xL, 0], [xL, slotH], [xR, slotH], [xR, 0]);
        }
        rawPts.push([w - endInset, 0]);
        if (useEndTabs) {
          rawPts.push(...BoxMakerEngine.traceCombSide(w, 0, w, h, t, tabsH, 'male_odd', kerf, 0, 0, false, false, false));
          rawPts.push([endInset, h]);
          rawPts.push(...BoxMakerEngine.traceCombSide(0, h, 0, 0, t, tabsH, 'male_odd', kerf, 0, 0, false, false, false));
        } else {
          rawPts.push([w, h], [0, h]);
        }
        const pts = BoxMakerEngine.cleanPolygonPoints(rawPts);
        const p = pts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(3)} ${pt[1].toFixed(3)}`).join(' ') + ' Z';
        svgInner += `<g transform="translate(0, ${yOff})"><path d="${p}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/></g>\n`;
        dxfPaths.push({
          layer: 'CUT',
          points: pts.map(([px, py]) => [px, py + yOff]),
          closed: true,
        });
        yOff += h + 10;
      }

      // Vertical dividers (width = d, bottom-up interlocking cross-slots + automatic comb end tabs)
      const innerSpanD = Math.max(12, d - 2 * endInset);
      const cellD = innerSpanD / rows;
      for (let c = 1; c < cols; c++) {
        const rawPts: [number, number][] = [
          [endInset, 0],
          [d - endInset, 0],
        ];
        if (useEndTabs) {
          rawPts.push(...BoxMakerEngine.traceCombSide(d, 0, d, h, t, tabsH, 'male_odd', kerf, 0, 0, false, false, false));
        } else {
          rawPts.push([d, h]);
        }
        for (let r = rows - 1; r >= 1; r--) {
          const x = endInset + r * cellD;
          const xR = Math.min(d - endInset - 0.5, x + halfSlot);
          const xL = Math.max(endInset + 0.5, x - halfSlot);
          rawPts.push([xR, h], [xR, h - slotH], [xL, h - slotH], [xL, h]);
        }
        rawPts.push([endInset, h]);
        if (useEndTabs) {
          rawPts.push(...BoxMakerEngine.traceCombSide(0, h, 0, 0, t, tabsH, 'male_odd', kerf, 0, 0, false, false, false));
        }
        const pts = BoxMakerEngine.cleanPolygonPoints(rawPts);
        const p = pts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0].toFixed(3)} ${pt[1].toFixed(3)}`).join(' ') + ' Z';
        svgInner += `<g transform="translate(0, ${yOff})"><path d="${p}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT"/></g>\n`;
        dxfPaths.push({
          layer: 'CUT',
          points: pts.map(([px, py]) => [px, py + yOff]),
          closed: true,
        });
        yOff += h + 10;
      }
      const maxW = Math.max(w, d);
      let cutLen = 0;
      for (const path of dxfPaths) {
        for (let i = 0; i < path.points.length; i++) {
          const a = path.points[i];
          const b = path.points[(i + 1) % path.points.length];
          cutLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
        }
      }
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${maxW + 20} ${yOff + 10}" width="${maxW}mm" height="${yOff}mm">${svgInner}</svg>`,
        dxf: convertPathsToDXF(dxfPaths),
        widthMm: maxW,
        heightMm: yOff,
        partsCount: rows + cols - 2,
        cutPathLengthMm: Math.round(cutLen),
      };
    }
    case 'InvoluteGear':
      return IndustrialMathCore.generateTrueInvoluteGear(params.module, params.teeth, params.pressureAngle, params.centerHole);
    case 'ElectronicsVentEnclosure':
      return SpecializedEngineeringEngines.generateElectronicsVentEnclosure(params);
    case 'SlidingLidDrawerBox':
      return SpecializedEngineeringEngines.generateSlidingLidDrawerBox(params);
    case 'CantileverToolTray':
      return SpecializedEngineeringEngines.generateCantileverToolTray(params);
    case 'RemovableRimLidCover':
      return SpecializedEngineeringEngines.generateRemovableRimLidCover(params);
    case 'HingedLivingHingeBox':
      return ExtendedBoxEngines.generateHingedLivingHingeBox(params);
    case 'MultiDrawerCabinet':
      return ExtendedBoxEngines.generateMultiDrawerCabinet(params);
    case 'PolygonalGiftBox':
      return ExtendedBoxEngines.generatePolygonalGiftBox(params);
    case 'SlantedDisplayBin':
      return ExtendedBoxEngines.generateSlantedDisplayBin(params);
    case 'TissueDispenserBox':
      return ExpandedCatalogEngines.generateTissueDispenserBox(params);
    case 'BottleGiftBox':
      return ExpandedCatalogEngines.generateBottleGiftBox(params);
    case 'DeskPenCaddyBox':
      return ExpandedCatalogEngines.generateDeskPenCaddyBox(params);
    case 'BookKeepsakeBox':
      return ExpandedCatalogEngines.generateBookKeepsakeBox(params);
    case 'PyramidGiftBox':
      return ExpandedCatalogEngines.generatePyramidGiftBox(params);
    case 'SnapFitRelayEnclosure':
      return ExtendedBoxEngines.generateSnapFitRelayEnclosure(params);
    case 'TwoPartJewelryVaultBox':
      return ExtendedBoxEngines.generateTwoPartJewelryVaultBox(params);
    case 'AngledInstrumentConsole':
      return ExtendedBoxEngines.generateAngledInstrumentConsole(params);
    case 'CableOrganizerDockBox':
      return ExtendedBoxEngines.generateCableOrganizerDockBox(params);
    case 'DoubleLineCakeTopper':
      return ExpandedCatalogEngines.generateDoubleLineCakeTopper(params);
    case 'CrownBadgeTopper':
      return ExpandedCatalogEngines.generateCrownBadgeTopper(params);
    case 'WreathFloralTopper':
      return ExpandedCatalogEngines.generateWreathFloralTopper(params);
    case 'NumberAgeTopper':
      return ExpandedCatalogEngines.generateNumberAgeTopper(params);
    case 'CupcakePickSet':
      return ExpandedCatalogEngines.generateCupcakePickSet(params);
    case 'ParametricBasicShapes':
      return ExpandedCatalogEngines.generateParametricBasicShapes(params);
    case 'DecorativeFrameBorder':
      return ExpandedCatalogEngines.generateDecorativeFrameBorder(params);
    case 'CoasterSetGenerator':
      return ExpandedCatalogEngines.generateCoasterSetGenerator(params);
    case 'KeychainBadgeBuilder':
      return ExpandedCatalogEngines.generateKeychainBadgeBuilder(params);
    case 'BookmarkTemplate':
      return ExpandedCatalogEngines.generateBookmarkTemplate(params);
    case 'WallClockDial':
      return ExpandedCatalogEngines.generateWallClockDial(params);
    case 'PlanetaryGearSystem':
      return SpecializedEngineeringEngines.generatePlanetaryGearSystem(params);
    case 'RackAndPinionPair':
      return SpecializedEngineeringEngines.generateRackAndPinionPair(params);
    case 'GenevaDriveMechanism':
      return SpecializedEngineeringEngines.generateGenevaDriveMechanism(params);
    case 'NemaStepperBracket':
      return SpecializedEngineeringEngines.generateNemaStepperBracket(params);
    case 'IsoPipeFlange':
      return SpecializedEngineeringEngines.generateIsoPipeFlange(params);
    case 'LaptopErgonomicStand':
      return SpecializedEngineeringEngines.generateLaptopErgonomicStand(params);
    case 'VoronoiCellularPanel':
      return SpecializedEngineeringEngines.generateVoronoiCellularPanel(params);
    case 'ParametricWaffleGrid':
      return SpecializedEngineeringEngines.generateParametricWaffleGrid(params);
    case 'TSlotJoint':
      return Joinery2DEngine.generateTSlotPart(
        params.partWidth,
        params.partHeight,
        params.thickness,
        params.boltDiameter,
        params.nutWidth,
        params.kerf
      );
    case 'ParametricArch':
      return ArchAndStandEngine.generateTemplateArch(params);
    case 'SmartStand':
      return ArchAndStandEngine.generateSmartStand(params);
    case 'Layered3DMandala':
      return Layered3DEngine.generateMandala3D(params);
    case 'IslamicPatterns':
    case 'IslamicPatternsLayered':
    case 'IslamicMashrabiya':
      return IslamicPatternsEngine.generatePanelOutput(params);
    case 'IslamicArchMihrab':
      return IslamicPatternsEngine.generatePanelOutput({
        ...params,
        frameShape: 'قوس محراب مسجدي (Mihrab Arch)',
      });
    case 'IslamicRosetteMedallion':
      return IslamicPatternsEngine.generateRosetteMedallionOutput(params);
    case 'LivingHinge': {
      const cw = Math.max(15, Number(params.coverWidth) || 110);
      const ch = Math.max(20, Number(params.coverHeight) || 160);
      const hw = Math.max(6, Number(params.hingeWidth) || 30);
      const gap = Math.max(1, Number(params.gap) || 2);
      const cutL = Math.max(3, Number(params.cutLength) || 16);
      const bridgeL = Math.max(1, Number(params.bridgeLength) || 3);
      const totalW = cw * 2 + hw;
      let hingePath = '';
      const dxfPaths: Array<{ layer: 'CUT' | 'SCORE' | 'ENGRAVE'; points: [number, number][]; closed?: boolean }> = [
        {
          layer: 'CUT',
          points: [
            [0, 0],
            [totalW, 0],
            [totalW, ch],
            [0, ch],
          ],
          closed: true,
        },
      ];
      let col = 0;
      for (let x = gap; x < hw; x += gap) {
        let y = col % 2 === 0 ? 0 : (cutL + bridgeL) / 2;
        while (y < ch) {
          const endY = Math.min(y + cutL, ch);
          if (endY > y) {
            const xPos = Number((cw + x).toFixed(2));
            const yStart = Number(y.toFixed(2));
            const yEnd = Number(endY.toFixed(2));
            hingePath += `M ${xPos} ${yStart} L ${xPos} ${yEnd} `;
            dxfPaths.push({
              layer: 'CUT',
              points: [
                [xPos, yStart],
                [xPos, yEnd],
              ],
              closed: false,
            });
          }
          y += cutL + bridgeL;
        }
        col++;
      }
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${totalW + 20} ${ch + 20}" width="${totalW}mm" height="${ch}mm">
          <rect x="0" y="0" width="${totalW}" height="${ch}" rx="4" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />
          <path d="${hingePath}" fill="none" stroke="#ef4444" stroke-width="0.35" vector-effect="non-scaling-stroke" data-layer="CUT" />
        </svg>`,
        dxf: convertPathsToDXF(dxfPaths),
        widthMm: totalW,
        heightMm: ch,
        partsCount: 1,
        cutPathLengthMm: Math.round((totalW + ch) * 2 + col * ch),
      };
    }
    case 'ParametricLantern':
      return MegaMathDispatch.generateLantern(params);
    case 'SteppedOrganizer':
      return MegaMathDispatch.generateSteppedOrganizer(params);
    case 'PerpetualCalendarDial':
      return MegaMathDispatch.generateCalendarDial(params);
    case 'CakeStandBase':
      return MegaMathDispatch.generateCakeStand(params);
    case 'WaveHalftone':
      return MegaMathDispatch.generateWaveHalftone(params);
    case 'ExternalDxfTool': {
      const dxfFile = params.dxfFile;
      const polylines: ParsedDxfPolyline[] = Array.isArray(dxfFile?.polylines)
        ? dxfFile.polylines
        : Array.isArray(params.dxfPolylines)
        ? params.dxfPolylines
        : [];
      const targetWidthMm = Number(params.width) > 0 ? Number(params.width) : undefined;
      const rawLayerMode = String(params.layerMode || 'AUTO');
      const overrideLayer: 'AUTO' | 'CUT' | 'SCORE' | 'ENGRAVE' = rawLayerMode.includes('CUT')
        ? 'CUT'
        : rawLayerMode.includes('SCORE')
        ? 'SCORE'
        : rawLayerMode.includes('ENGRAVE')
        ? 'ENGRAVE'
        : 'AUTO';
      const addOuterFrame =
        params.addFrame === true || params.addFrame === 'نعم' || params.addFrame === 'true';

      if (polylines.length > 0) {
        const res = buildSvgAndDxfFromPolylines(polylines, {
          targetWidthMm,
          overrideLayer,
          addOuterFrame,
        });
        return {
          svg: res.svg,
          dxf: res.dxf,
          widthMm: res.widthMm,
          heightMm: res.heightMm,
          partsCount: res.partsCount,
          cutPathLengthMm: res.cutPathLengthMm,
        };
      }

      // Sample CAD Flange Preview when no DXF file has been uploaded yet
      const samplePolys: ParsedDxfPolyline[] = [];
      const outerR = (targetWidthMm || 120) * 0.5;
      const boreR = outerR * 0.35;
      const boltCircleR = outerR * 0.68;
      const holeR = outerR * 0.08;
      const mkCircle = (cx: number, cy: number, r: number): [number, number][] => {
        const pts: [number, number][] = [];
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
        return pts;
      };
      samplePolys.push({ layer: 'CUT', points: mkCircle(0, 0, outerR), closed: true });
      samplePolys.push({ layer: 'CUT', points: mkCircle(0, 0, boreR), closed: true });
      samplePolys.push({ layer: 'SCORE', points: mkCircle(0, 0, boltCircleR), closed: true });
      for (let b = 0; b < 6; b++) {
        const ang = (b / 6) * Math.PI * 2;
        samplePolys.push({
          layer: 'CUT',
          points: mkCircle(boltCircleR * Math.cos(ang), boltCircleR * Math.sin(ang), holeR),
          closed: true,
        });
      }
      const fallback = buildSvgAndDxfFromPolylines(samplePolys, {
        targetWidthMm,
        overrideLayer,
        addOuterFrame,
      });
      return {
        svg: fallback.svg,
        dxf: fallback.dxf,
        widthMm: fallback.widthMm,
        heightMm: fallback.heightMm,
        partsCount: fallback.partsCount,
        cutPathLengthMm: fallback.cutPathLengthMm,
      };
    }
    case 'ImageTracerTool':
      return ImageToVectorEngine.generateTrace(params);
    case 'MuqarnasStarTile':
      return NewSectorShapesEngine.generateMuqarnasStarTile(params);
    case 'KhatamHexLatticePanel':
      return NewSectorShapesEngine.generateKhatamHexLatticePanel(params);
    case 'CrescentMoonTopper': {
      const f = TopperAndHoopEngine.resolveFontSpec(params.font);
      return NewSectorShapesEngine.generateCrescentMoonTopper({ ...params, __fontSpec: f });
    }
    case 'HeartBalloonsTopper': {
      const f = TopperAndHoopEngine.resolveFontSpec(params.font);
      return NewSectorShapesEngine.generateHeartBalloonsTopper({ ...params, __fontSpec: f });
    }
    case 'GraduationCapTopper': {
      const f = TopperAndHoopEngine.resolveFontSpec(params.font);
      return NewSectorShapesEngine.generateGraduationCapTopper({ ...params, __fontSpec: f });
    }
    case 'HexagonalJewelryBox':
      return NewSectorShapesEngine.generateHexagonalJewelryBox(params);
    case 'MagneticCardDeckBox':
      return NewSectorShapesEngine.generateMagneticCardDeckBox(params);
    case 'TeaBagOrganizerBox':
      return NewSectorShapesEngine.generateTeaBagOrganizerBox(params);
    case 'PuzzleTangramSet':
      return NewSectorShapesEngine.generatePuzzleTangramSet(params);
    case 'JewelryEarringOrganizer':
      return NewSectorShapesEngine.generateJewelryEarringOrganizer(params);
    case 'DoorSignHangerPlaque': {
      const f = TopperAndHoopEngine.resolveFontSpec(params.font);
      return NewSectorShapesEngine.generateDoorSignHangerPlaque({ ...params, __fontSpec: f });
    }
    case 'TimingBeltPulley':
      return NewSectorShapesEngine.generateTimingBeltPulley(params);
    case 'AdjustableAngleGusset':
      return NewSectorShapesEngine.generateAdjustableAngleGusset(params);
    case 'BoxFingerJointGauge':
      return NewSectorShapesEngine.generateBoxFingerJointGauge(params);
    case 'HeadphoneArchStand':
      return NewSectorShapesEngine.generateHeadphoneArchStand(params);
    case 'BookCookbookEasel':
      return NewSectorShapesEngine.generateBookCookbookEasel(params);
    case 'ParametricTopographyLayers':
      return NewSectorShapesEngine.generateParametricTopographyLayers(params);
    case 'OpticalGuillocheRosette':
      return NewSectorShapesEngine.generateOpticalGuillocheRosette(params);
    case 'SundialCompassPlate':
      return NewSectorShapesEngine.generateSundialCompassPlate(params);
    case 'GeodesicLampShade':
      return NewSectorShapesEngine.generateGeodesicLampShade(params);
    case 'QrCodeStencilFrame':
      return NewSectorShapesEngine.generateQrCodeStencilFrame(params);
    case 'VectorRegistrationJig':
      return NewSectorShapesEngine.generateVectorRegistrationJig(params);
    default: {
      const plugin = defaultPluginRegistry.getTool(toolKey);
      if (plugin) return plugin.run(params);
      return IndustrialMathCore.generateTrueInvoluteGear(3, 24, 20, 8);
    }
  }
}

