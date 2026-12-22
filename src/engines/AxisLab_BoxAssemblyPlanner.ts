import * as THREE from 'three';
import type { UniversalPanelRecord } from './AxisLab_Universal3DBuilder';
import type { SideWallPegLockPlan } from './AxisLab_PegLockEngine';
import type { BoxHingePlan } from './AxisLab_BoxHingeEngine';

export type AssemblyGlueMode = 'glue_required' | 'dry_fit' | 'optional_lid' | 'clamp_cure';

export interface AssemblyGlueEdge {
  start: [number, number, number];
  end: [number, number, number];
  labelAr: string;
}

export interface AssemblyInsertionArrow {
  from: [number, number, number];
  to: [number, number, number];
}

export interface AssemblyStepCamera {
  /** Normalized direction vector scaled by maxDim * distMul */
  dir: [number, number, number];
  distMul: number;
  targetYRatio: number;
}

export interface BoxAssemblyStep {
  id: string;
  stepNumber: number;
  titleAr: string;
  shortTitleAr: string;
  actionAr: string;
  tabDetailAr: string;
  glueNoteAr: string;
  proTipAr: string;
  glueMode: AssemblyGlueMode;
  /** Panel IDs introduced and animated into position in this step */
  activePanelIds: string[];
  /** Panel IDs already installed before this step */
  installedPanelIds: string[];
  /** Extra staged travel multiplier for active panels before sliding into tabs */
  stageDistanceMul: number;
  /** Custom staging mode: 'workbench_spread' spreads all panels on step 1 */
  stageLayout?: 'workbench_spread' | 'insert_active' | 'assembled_final';
  /** Exact 3D world-space glue bead segments along mating finger joints */
  glueEdges: AssemblyGlueEdge[];
  /** 3D directional insertion arrows showing how active panels engage tabs */
  insertionArrows: AssemblyInsertionArrow[];
  /** Optimal camera angle to inspect this step's tabs & glue edges */
  camera: AssemblyStepCamera;
}

export interface BoxAssemblyPlan {
  toolKey: string;
  toolName: string;
  summaryAr: string;
  fitAdviceAr: string;
  recommendedAdhesiveAr: string;
  estimatedMinutes: number;
  steps: BoxAssemblyStep[];
}

export interface AssemblyPlannerBounds {
  outerW: number;
  outerD: number;
  outerH: number;
  thickness: number;
  tabsW?: number;
  tabsD?: number;
  tabsH?: number;
  fitCategory?: 'interference' | 'press' | 'snug' | 'loose' | 'clearance';
  predictedGapMm?: number;
  pegLockPlan?: SideWallPegLockPlan;
  hingePlan?: BoxHingePlan;
}

function getFitAdvice(bounds: AssemblyPlannerBounds): {
  fitAdviceAr: string;
  recommendedAdhesiveAr: string;
} {
  const gap = bounds.predictedGapMm ?? 0;
  const cat = bounds.fitCategory || 'snug';
  const t = bounds.thickness || 3;

  const recommendedAdhesiveAr =
    t <= 2.5
      ? 'غراء خشب PVA سريع الجفاف (نقاط رفيعة بعود أسنان)'
      : 'غراء خشب PVA أبيض/أصفر (أو كلوروفورم/أكريليك خاص للبلاستيك)';

  if (cat === 'interference' || gap < -0.06) {
    return {
      fitAdviceAr: `التثبيت مشدود جداً (${gap.toFixed(2)} مم): استخدم مطرقة مطاطية خفيفة واختبر التعشيق جافاً قبل وضع الغراء لتجنب تشقق الأصابع.`,
      recommendedAdhesiveAr,
    };
  }
  if (cat === 'press' || gap < 0.02) {
    return {
      fitAdviceAr: `تثبيت بالضغط المحكم (${gap >= 0 ? '+' : ''}${gap.toFixed(2)} مم): خيط غراء رفيع جداً يكفي لأن الأصابع تتماسك ميكانيكياً بقوة.`,
      recommendedAdhesiveAr,
    };
  }
  if (cat === 'loose' || cat === 'clearance' || gap > 0.14) {
    return {
      fitAdviceAr: `خلوص مريح (+${gap.toFixed(2)} مم): ضع طبقة غراء متجانسة داخل شقوق الأصابع وثبّت الزوايا بمشابك أو شريط لاصق حتى الجفاف.`,
      recommendedAdhesiveAr,
    };
  }
  return {
    fitAdviceAr: `تثبيت متوازن مثالي (${gap >= 0 ? '+' : ''}${gap.toFixed(2)} مم): تنزلق الأصابع بسلاسة وتُغلق بغراء خفيف مع مسح الزائد بقطعة قماش رطبة.`,
    recommendedAdhesiveAr,
  };
}

/**
 * Generates an exact, step-by-step interactive assembly plan with 3D glue edge coordinates,
 * insertion arrows, and optimal camera framing tailored to the active box panels.
 */
export function buildBoxAssemblyPlan(
  toolKey: string,
  toolName: string,
  panelRecords: UniversalPanelRecord[],
  bounds: AssemblyPlannerBounds,
  options: { glueTopLid: boolean }
): BoxAssemblyPlan {
  const { outerW: W, outerD: D, outerH: H, thickness: t } = bounds;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const tabsW = bounds.tabsW ?? Math.max(3, Math.round(W / 24));
  const tabsD = bounds.tabsD ?? Math.max(3, Math.round(D / 24));
  const tabsH = bounds.tabsH ?? Math.max(3, Math.round(H / 20));
  const { fitAdviceAr, recommendedAdhesiveAr } = getFitAdvice(bounds);

  const byId = new Map<string, UniversalPanelRecord>();
  for (const r of panelRecords) byId.set(r.id, r);

  const hasStandardFingerLayout =
    byId.has('BOTTOM') && (byId.has('BACK') || byId.has('FRONT')) && byId.has('LEFT') && byId.has('RIGHT');

  const steps: BoxAssemblyStep[] = [];
  const installed: string[] = [];

  const pushStep = (spec: Omit<BoxAssemblyStep, 'stepNumber' | 'installedPanelIds'>) => {
    steps.push({
      ...spec,
      stepNumber: steps.length + 1,
      installedPanelIds: [...installed],
    });
    for (const id of spec.activePanelIds) {
      if (!installed.includes(id)) installed.push(id);
    }
  };

  if (hasStandardFingerLayout) {
    const allIds = panelRecords.map((p) => p.id);
    const handlePocketIds = panelRecords
      .filter((p) => p.id.startsWith('HANDLE_POCKET_'))
      .map((p) => p.id);
    const xDividerIds = panelRecords
      .filter((p) => p.id.startsWith('DIV_X_') || p.id.startsWith('DIVIDER_'))
      .map((p) => p.id);
    const yDividerIds = panelRecords
      .filter((p) => p.id.startsWith('DIV_Y_'))
      .map((p) => p.id);
    const pegLockIds = panelRecords
      .filter((p) => p.id.startsWith('PEG_LOCK_'))
      .map((p) => p.id);
    const hingePartIds = panelRecords
      .filter((p) => p.id.startsWith('HINGE_'))
      .map((p) => p.id);
    const hasTop = byId.has('TOP');

    // STEP 1: Parts Inventory & Dry-Fit Check
    pushStep({
      id: 'dry_fit_sort',
      titleAr: 'الفرز والاختبار الجاف للأصابع (Dry-Fit)',
      shortTitleAr: 'الفرز والاختبار',
      actionAr: `رتّب جميع القطع الـ ${allIds.length} على طاولة العمل وتأكد من مطابقة اتجاه الأصابع قبل فتح عبوة الغراء.`,
      tabDetailAr: `إجمالي الألواح: ${allIds.length} قطعة • تعشيق ${tabsW}×${tabsD}×${tabsH} أصابع • سماكة ${t} مم.`,
      glueNoteAr: 'بدون غراء في هذه الخطوة — اختبر دخول لسان واحد مع الشق المقابل للتأكد من دقة الكيرف.',
      proTipAr: 'امسح حواف القص المحروقة بقطعة قماش جافة أو ورق صنفرة ناعم 320 قبل التجميع لالتصاق أقوى.',
      glueMode: 'dry_fit',
      activePanelIds: [],
      stageDistanceMul: 0.55,
      stageLayout: 'workbench_spread',
      glueEdges: [],
      insertionArrows: [],
      camera: { dir: [1.0, 0.95, 1.08], distMul: 2.55, targetYRatio: 0.45 },
    });

    // STEP 2 (Conditional): Finger-Jointed Handle Pockets
    if (handlePocketIds.length > 0) {
      pushStep({
        id: 'handle_pockets',
        titleAr: 'تجميع جيوب المقابض الداخلية أولاً',
        shortTitleAr: 'جيوب المقابض',
        actionAr:
          'جمّع شرائح جيب المقبض (الأعلى والأسفل والجانبين والخلفية) وثبّتها بالغراء داخل شقوق الجدار المخصص قبل بناء الصندوق.',
        tabDetailAr: `${handlePocketIds.length} جيب مقبض بأصابع متعاشقة يُركّب من الجهة الداخلية للجدار.`,
        glueNoteAr: 'ضع نقاط غراء دقيقة على أصابع الجيب فقط مع إبقاء فتحة يد المقبض نظيفة تماماً.',
        proTipAr: 'تركيب جيوب المقابض والجدار مسطّح أسهل وأدق بـ 3 مرات من تركيبها بعد إغلاق الصندوق.',
        glueMode: 'glue_required',
        activePanelIds: handlePocketIds,
        stageDistanceMul: 0.45,
        stageLayout: 'insert_active',
        glueEdges: [],
        insertionArrows: handlePocketIds.map((pid) => {
          const rec = byId.get(pid)!;
          const from = rec.basePos.clone().addScaledVector(rec.explodeDir, Math.max(W, D) * 0.28);
          return {
            from: [from.x, from.y + H * 0.5, from.z],
            to: [rec.basePos.x, rec.basePos.y + H * 0.5, rec.basePos.z],
          };
        }),
        camera: { dir: [1.15, 0.72, 0.85], distMul: 2.25, targetYRatio: 0.52 },
      });
    }

    // STEP 3: Base Panel Flat on Workbench
    pushStep({
      id: 'place_bottom',
      titleAr: 'وضع القاعدة (BOTTOM) كأساس التجميع',
      shortTitleAr: 'القاعدة',
      actionAr: 'ضع لوح القاعدة مسطّحاً على سطح مستوٍ مع توجيه الوجه النظيف للداخل (أو للأسفل حسب رغبتك).',
      tabDetailAr: `قاعدة بأبعاد ${Math.round(W)}×${Math.round(D)} مم تحوي ${tabsW} أصابع عرضية و${tabsD} أصابع عمقية.`,
      glueNoteAr: 'لا تضع غراء على القاعدة بعد — سنطبّق الغراء تدريجياً على كل حافة قبل إدخال جدارها مباشرة.',
      proTipAr: 'ضع قطعة ورق شمعي أو مفرش سيليكون تحت القاعدة لمنع التصاق أي قطرات غراء بسطح العمل.',
      glueMode: 'dry_fit',
      activePanelIds: ['BOTTOM'],
      stageDistanceMul: 0.32,
      stageLayout: 'insert_active',
      glueEdges: [],
      insertionArrows: [{ from: [0, H * 0.55, 0], to: [0, t + 4, 0] }],
      camera: { dir: [0.85, 1.05, 1.05], distMul: 2.2, targetYRatio: 0.25 },
    });

    // STEP 4: Back Wall onto Base (First 90° L-Corner)
    if (byId.has('BACK')) {
      pushStep({
        id: 'mount_back',
        titleAr: 'تعشيق الواجهة الخلفية (BACK) مع القاعدة',
        shortTitleAr: 'الخلفية',
        actionAr:
          'طبّق خط غراء رفيع داخل شقوق الحافة الخلفية للقاعدة، ثم أنزل الواجهة الخلفية عمودياً حتى تستقر تماماً بزاوية 90°.',
        tabDetailAr: `تعشيق ${tabsW} أصابع على طول الحافة الخلفية للقاعدة (${Math.round(W)} مم).`,
        glueNoteAr: 'حافة غراء واحدة (1): حافة التقاء القاعدة مع الواجهة الخلفية (المُضاءة باللون الذهبي).',
        proTipAr: 'تأكد من أن الأصابع مستوية تماماً مع السطح السفلي للقاعدة (Flush) قبل الانتقال للخطوة التالية.',
        glueMode: 'glue_required',
        activePanelIds: ['BACK'],
        stageDistanceMul: 0.42,
        stageLayout: 'insert_active',
        glueEdges: [
          {
            start: [-hw + t, t * 0.7, -hd + t * 0.5],
            end: [hw - t, t * 0.7, -hd + t * 0.5],
            labelAr: 'حافة القاعدة الخلفية',
          },
        ],
        insertionArrows: [
          { from: [-hw * 0.42, H * 0.52, -hd - 28], to: [-hw * 0.42, H * 0.52, -hd - 3] },
          { from: [hw * 0.42, H * 0.52, -hd - 28], to: [hw * 0.42, H * 0.52, -hd - 3] },
        ],
        camera: { dir: [-0.95, 0.82, -1.05], distMul: 2.25, targetYRatio: 0.45 },
      });
    }

    // STEP 5: Left Wall (Locks 2 Orthogonal Seams -> Self-Squaring Corner!)
    pushStep({
      id: 'mount_left',
      titleAr: 'تثبيت الجانب الأيسر (LEFT) — زاوية 90° ذاتية التربيع',
      shortTitleAr: 'الجانب الأيسر',
      actionAr:
        'ضع غراء على الحافة اليسرى للقاعدة والحافة اليسرى للخلفية معاً، ثم ادفع الجانب الأيسر للداخل ليتعشق على محورين في نفس اللحظة.',
      tabDetailAr: `تعشيق مزدوج: ${tabsD} أصابع مع القاعدة + ${tabsH} أصابع عمودية مع الواجهة الخلفية.`,
      glueNoteAr: 'حافتا غراء (2): الحافة السفلية اليسرى + الزاوية العمودية الخلفية اليسرى.',
      proTipAr: 'هذه الخطوة تُربّع الصندوق تلقائياً؛ اضغط برفق من الجانب والخلف معاً لضمان إغلاق الفجوة تماماً.',
      glueMode: 'glue_required',
      activePanelIds: ['LEFT'],
      stageDistanceMul: 0.46,
      stageLayout: 'insert_active',
      glueEdges: [
        {
          start: [-hw + t * 0.5, t * 0.7, -hd + t],
          end: [-hw + t * 0.5, t * 0.7, hd - t],
          labelAr: 'حافة القاعدة اليسرى',
        },
        {
          start: [-hw + t * 0.5, t, -hd + t * 0.5],
          end: [-hw + t * 0.5, H - t, -hd + t * 0.5],
          labelAr: 'الزاوية الخلفية اليسرى',
        },
      ],
      insertionArrows: [
        { from: [-hw - 30, H * 0.5, 0], to: [-hw - 3, H * 0.5, 0] },
      ],
      camera: { dir: [-1.12, 0.78, 0.88], distMul: 2.25, targetYRatio: 0.48 },
    });

    // STEP 6: Right Wall (Completes U-Shell)
    pushStep({
      id: 'mount_right',
      titleAr: 'تثبيت الجانب الأيمن (RIGHT) — تشكيل الهيكل المفتوح',
      shortTitleAr: 'الجانب الأيمن',
      actionAr:
        'ضع غراء على الحافة اليمنى للقاعدة والزاوية الخلفية اليمنى، ثم ادفع الجانب الأيمن حتى تتطابق جميع الأصابع بإحكام.',
      tabDetailAr: `تعشيق مزدوج: ${tabsD} أصابع مع القاعدة + ${tabsH} أصابع عمودية مع الواجهة الخلفية.`,
      glueNoteAr: 'حافتا غراء (2): الحافة السفلية اليمنى + الزاوية العمودية الخلفية اليمنى.',
      proTipAr: 'تأكد من بقاء الجانبين متوازيين قبل تركيب الفواصل الداخلية أو الواجهة الأمامية.',
      glueMode: 'glue_required',
      activePanelIds: ['RIGHT'],
      stageDistanceMul: 0.46,
      stageLayout: 'insert_active',
      glueEdges: [
        {
          start: [hw - t * 0.5, t * 0.7, -hd + t],
          end: [hw - t * 0.5, t * 0.7, hd - t],
          labelAr: 'حافة القاعدة اليمنى',
        },
        {
          start: [hw - t * 0.5, t, -hd + t * 0.5],
          end: [hw - t * 0.5, H - t, -hd + t * 0.5],
          labelAr: 'الزاوية الخلفية اليمنى',
        },
      ],
      insertionArrows: [
        { from: [hw + 30, H * 0.5, 0], to: [hw + 3, H * 0.5, 0] },
      ],
      camera: { dir: [1.12, 0.78, 0.88], distMul: 2.25, targetYRatio: 0.48 },
    });

    // STEP 7A (Conditional): Depth-Spanning Partition Blades (DIV-X) BEFORE Front Wall!
    if (xDividerIds.length > 0) {
      const hasGridCross = yDividerIds.length > 0;
      const colsCount = xDividerIds.length + 1;
      const rowsCount = yDividerIds.length + 1;
      pushStep({
        id: 'mount_dividers_x',
        titleAr: hasGridCross
          ? 'تركيب الفواصل الطولية (DIV-X) — أساس شبكة التقسيم'
          : 'تركيب الفواصل الداخلية قبل إغلاق الواجهة الأمامية',
        shortTitleAr: hasGridCross ? 'فواصل DIV-X' : 'الفواصل الداخلية',
        actionAr: hasGridCross
          ? `أنزل الفواصل الطولية (${xDividerIds.length}) بحيث تدخل أصابعها الخلفية في شقوق الجدار الخلفي وأصابعها السفلية في القاعدة، مع إبقاء شقوق التقاطع المتجهة للأسفل/الأعلى جاهزة لاستقبال الفواصل العرضية.`
          : `أنزل الفواصل الداخلية (${xDividerIds.length}) داخل شقوق الجدار الخلفي والقاعدة قبل لصق الواجهة الأمامية لضمان تعشيق دقيق.`,
        tabDetailAr: hasGridCross
          ? `شبكة ${colsCount}×${rowsCount} خانة (${colsCount * rowsCount} خانات) • المرحلة 1: تركيب ${xDividerIds.length} فواصل طولية أولاً.`
          : `${xDividerIds.length} فاصل داخلي متعشق يقسم الصندوق إلى ${colsCount} خانات متساوية.`,
        glueNoteAr:
          'ضع نقاط غراء خفيفة في شقوق الجدار الخلفي والقاعدة فقط (أو اتركها جافة إذا اخترت نمط الفك القابل للإزالة).',
        proTipAr:
          'خطوة حاسمة: تأكد من استقرار جميع ألسنة الفواصل الطولية داخل شقوق القاعدة قبل إسقاط الفواصل العرضية.',
        glueMode: 'dry_fit',
        activePanelIds: xDividerIds,
        stageDistanceMul: 0.52,
        stageLayout: 'insert_active',
        glueEdges: [],
        insertionArrows: xDividerIds.map((did) => {
          const rec = byId.get(did)!;
          return {
            from: [rec.basePos.x + t * 0.5, H + 28, 0],
            to: [rec.basePos.x + t * 0.5, H + 4, 0],
          };
        }),
        camera: { dir: [0.65, 1.15, 1.0], distMul: 2.25, targetYRatio: 0.52 },
      });
    }

    // STEP 7B (Conditional): Width-Spanning Interlocking Blades (DIV-Y) dropping vertically into half-lap cross-slots!
    if (yDividerIds.length > 0) {
      const hasGridCross = xDividerIds.length > 0;
      const colsCount = xDividerIds.length + 1;
      const rowsCount = yDividerIds.length + 1;
      pushStep({
        id: 'mount_dividers_y',
        titleAr: hasGridCross
          ? 'إسقاط الفواصل العرضية (DIV-Y) — تعشيق التقاطع النصفي (Egg-Crate)'
          : 'تركيب الفواصل العرضية (DIV-Y) داخل الجوانب',
        shortTitleAr: 'فواصل DIV-Y',
        actionAr: hasGridCross
          ? `أنزل الفواصل العرضية (${yDividerIds.length}) عمودياً من الأعلى لتتعشق شقوقها السفلية داخل الفواصل الطولية (DIV-X) وتدخل أطرافها في شقوق الجدارين الأيسر والأيمن في نفس اللحظة.`
          : `أدخل الفواصل العرضية (${yDividerIds.length}) داخل شقوق الجدارين الأيسر والأيمن والقاعدة قبل إغلاق الواجهة الأمامية.`,
        tabDetailAr: hasGridCross
          ? `تعشيق شبكي متقاطع ${colsCount}×${rowsCount} (${colsCount * rowsCount} خانة) — ${yDividerIds.length} فواصل عرضية مع شقوق تقاطع نصفية.`
          : `${yDividerIds.length} فاصل عرضي يقسم العمق إلى ${rowsCount} صفوف متساوية.`,
        glueNoteAr:
          'لا تحتاج شقوق التقاطع الوسطية إلى غراء بفضل التعشيق النصفي المحكم (Half-Lap Lock) الذي يثبت الشبكة كقطعة واحدة.',
        proTipAr:
          'اضغط برفق بالتساوي على طرفي الفاصل العرضي حتى يلامس القاعدة ويستوي السطح العلوي لجميع الفواصل على مستوى واحد.',
        glueMode: 'dry_fit',
        activePanelIds: yDividerIds,
        stageDistanceMul: 0.58,
        stageLayout: 'insert_active',
        glueEdges: [],
        insertionArrows: yDividerIds.map((did) => {
          const rec = byId.get(did)!;
          return {
            from: [0, H + 32, rec.basePos.z + t * 0.5],
            to: [0, H + 4, rec.basePos.z + t * 0.5],
          };
        }),
        camera: { dir: [0.95, 1.18, 0.85], distMul: 2.25, targetYRatio: 0.52 },
      });
    }

    // STEP 8: Front Wall (Closes 3-Edge Perimeter)
    if (byId.has('FRONT')) {
      pushStep({
        id: 'mount_front',
        titleAr: 'إغلاق الواجهة الأمامية (FRONT) على 3 حواف',
        shortTitleAr: 'الواجهة الأمامية',
        actionAr:
          'طبّق الغراء على الحواف الأمامية الثلاث (القاعدة + الأيسر + الأيمن)، ثم قم بمحاذاة الواجهة الأمامية من الأسفل أولاً واضغطها للداخل حتى تنغلق الزاويتان معاً.',
        tabDetailAr: `تعشيق ثلاثي: ${tabsW} أصابع سفلية + ${tabsH} أصابع يسارية + ${tabsH} أصابع يمينية.`,
        glueNoteAr: '3 حواف غراء: القاعدة الأمامية + العمود الأمامي الأيسر + العمود الأمامي الأيمن.',
        proTipAr: 'إن لم تنغلق الزاويتان بسلاسة، لا تضغط بعنف على المنتصف؛ اضغط بالتناوب عند الزاويتين السفلية ثم العلوية.',
        glueMode: 'glue_required',
        activePanelIds: ['FRONT'],
        stageDistanceMul: 0.46,
        stageLayout: 'insert_active',
        glueEdges: [
          {
            start: [-hw + t, t * 0.7, hd - t * 0.5],
            end: [hw - t, t * 0.7, hd - t * 0.5],
            labelAr: 'الحافة الأمامية للقاعدة',
          },
          {
            start: [-hw + t * 0.5, t, hd - t * 0.5],
            end: [-hw + t * 0.5, H - t, hd - t * 0.5],
            labelAr: 'الزاوية الأمامية اليسرى',
          },
          {
            start: [hw - t * 0.5, t, hd - t * 0.5],
            end: [hw - t * 0.5, H - t, hd - t * 0.5],
            labelAr: 'الزاوية الأمامية اليمنى',
          },
        ],
        insertionArrows: [
          { from: [-hw * 0.38, H * 0.5, hd + 30], to: [-hw * 0.38, H * 0.5, hd + 3] },
          { from: [hw * 0.38, H * 0.5, hd + 30], to: [hw * 0.38, H * 0.5, hd + 3] },
        ],
        camera: { dir: [0.82, 0.74, 1.18], distMul: 2.25, targetYRatio: 0.48 },
      });
    }

    // STEP 8B (Conditional): Toolless Interlocking Side-Wall Peg Locks!
    if (pegLockIds.length > 0) {
      const pegPlan = bounds.pegLockPlan;
      const pegStyleLabel =
        pegPlan?.style === 'flex_snap'
          ? 'أوتاد مشقوقة مرنة (Flex Snap)'
          : pegPlan?.style === 't_head'
          ? 'أوتاد T مزدوجة الكتف'
          : 'أوتاد إسفينية مخروطية (Wedge Key)';
      const pegArrows: AssemblyInsertionArrow[] = pegPlan?.placements3D?.length
        ? pegPlan.placements3D.map((p) => ({
            from: p.arrowFrom,
            to: p.arrowTo,
          }))
        : [];

      pushStep({
        id: 'mount_peg_locks',
        titleAr: 'تركيب الأقفال الوتدية الجانبية — تثبيت ميكانيكي بدون أدوات',
        shortTitleAr: 'الأقفال الوتدية',
        actionAr: `أدخل الـ ${pegLockIds.length} أوتاد قفل (${pegStyleLabel}) أفقياً من الخارج للداخل داخل فتحات الألسنة البارزة في الزوايا الأربع حتى يثبت الكتف بإحكام ضد الجدار الجانبي.`,
        tabDetailAr: `${pegLockIds.length} وتد قفل (${pegPlan?.pegsPerCorner ?? 1} لكل زاوية عمودية) • بروز اللسان +${(pegPlan?.extraExtensionMm ?? 6).toFixed(1)} مم • فتحة ${(pegPlan?.slotWidthMm ?? t).toFixed(2)}×${(pegPlan?.slotHeightMm ?? 5).toFixed(1)} مم.`,
        glueNoteAr: 'تثبيت ميكانيكي جاف 100% بدون غراء أو أدوات — يمكن سحب الأوتاد لاحقاً لفك الصندوق وتجميعه مجدداً.',
        proTipAr: 'ادفع كل وتد بإبهامك بالتوازي مع الواجهة الأمامية/الخلفية؛ الشكل المخروطي يشد الجدارين معاً تلقائياً عند الاستقرار.',
        glueMode: 'dry_fit',
        activePanelIds: pegLockIds,
        stageDistanceMul: 0.34,
        stageLayout: 'insert_active',
        glueEdges: [],
        insertionArrows: pegArrows,
        camera: { dir: [1.08, 0.72, 1.12], distMul: 2.25, targetYRatio: 0.48 },
      });
    }

    // STEP 9 (Conditional): Parametric Living Hinge or Pin Hinge & Hinged Top Lid Installation!
    const hingePlan = bounds.hingePlan;
    if (hingePlan?.enabled && hingePlan.type === 'living_hinge' && (hasTop || hingePartIds.length > 0)) {
      const livingActiveIds = [...(hasTop ? ['TOP'] : []), ...hingePartIds];
      const livingArrows: AssemblyInsertionArrow[] = [
        { from: [0, H + 34, 0], to: [0, H + 4, 0] },
        { from: [0, H - Math.min(20, hingePlan.bendRadiusMm), -hd - 30], to: [0, H - Math.min(20, hingePlan.bendRadiusMm), -hd - 3] },
      ];
      pushStep({
        id: 'mount_living_hinge_lid',
        titleAr: 'تركيب الغطاء ذي المفصلة الحية المرنة (Living Hinge Wrap Lid)',
        shortTitleAr: 'المفصلة الحية والغطاء',
        actionAr: `ثنِ شريط المفصلة الحية بلطف بزاوية 90° حول الحافة الخلفية العلوية، ثم ألصق شفة التثبيت الخلفية (Rear Flange) على الجدار الخلفي مع إبقاء منطقة الشقوق المرنة والغطاء جافّة تماماً.`,
        tabDetailAr: `مفصلة حية قطعة واحدة • نصف قطر R=${hingePlan.bendRadiusMm.toFixed(1)} مم • طول القوس ${hingePlan.bendArcLengthMm.toFixed(1)} مم • ${hingePlan.kerfRowCount} صف شقوق (${hingePlan.anglePerRowDeg.toFixed(1)}°/صف).`,
        glueNoteAr: 'طبّق الغراء على شفة التثبيت الخلفية (على الجدار BACK) فقط — يُمنع منعاً باتاً وصول الغراء إلى شقوق الانحناء الحية أو الحافة الأمامية للغطاء!',
        proTipAr: 'قبل التركيب، حرّك المفصلة الحية للأمام والخلف 5 مرات ببطء لتليين ألياف الخشب وتفادي الإجهاد المفاجئ.',
        glueMode: 'glue_required',
        activePanelIds: livingActiveIds,
        stageDistanceMul: 0.44,
        stageLayout: 'insert_active',
        glueEdges: [
          {
            start: [-hw + t * 2, Math.max(t * 2, H - t - hingePlan.bendRadiusMm - 8), -hd - 0.5],
            end: [hw - t * 2, Math.max(t * 2, H - t - hingePlan.bendRadiusMm - 8), -hd - 0.5],
            labelAr: 'منطقة لصق الشفة الخلفية للمفصلة الحية',
          },
        ],
        insertionArrows: livingArrows,
        camera: { dir: [-0.95, 0.92, -1.08], distMul: 2.35, targetYRatio: 0.65 },
      });
    } else if (hingePlan?.enabled && hingePlan.type === 'pin_hinge' && (hasTop || hingePartIds.length > 0)) {
      const pinStyleAr =
        hingePlan.pinStyle === 'integrated_ear'
          ? 'مفصلات أذن جانبية مدمجة'
          : hingePlan.pinStyle === 'hidden_barrel'
          ? 'مفصلات مخفية داخلية'
          : 'مفصلات برميلية خلفية متعشقة';
      const baseLeafIds = hingePlan.parts3D
        .filter((p) => p.kind === 'base_leaf')
        .map((p) => p.id)
        .filter((id) => byId.has(id));
      const lidAndPinIds = hingePlan.parts3D
        .filter((p) => p.kind !== 'base_leaf')
        .map((p) => p.id)
        .filter((id) => byId.has(id));

      if (baseLeafIds.length > 0) {
        const baseArrows: AssemblyInsertionArrow[] = hingePlan.parts3D
          .filter((p) => p.kind === 'base_leaf' && p.arrowFrom && p.arrowTo)
          .map((p) => ({ from: p.arrowFrom!, to: p.arrowTo! }));
        pushStep({
          id: 'mount_pin_hinge_base',
          titleAr: `تثبيت ألسنة المفصلات الثابتة (${pinStyleAr}) في الهيكل`,
          shortTitleAr: 'قواعد المفصلات',
          actionAr: `أدخل ألسنة المفصلات الثابتة (${baseLeafIds.length} قطعة) في الشقوق المخصصة أعلى الجدار الخلفي/الجانبي وثبّتها بقطرة غراء دقيقة مع إبقاء ثقوب المحور Ø${hingePlan.pinHoleDiameterMm.toFixed(2)} مم نظيفة تماماً.`,
          tabDetailAr: `${hingePlan.hingeCount} مفصلات محور • ثقب دوران Ø${hingePlan.pinHoleDiameterMm.toFixed(2)} مم • خلوص دوران +${hingePlan.pinClearanceMm.toFixed(2)} مم.`,
          glueNoteAr: 'نقطة غراء دقيقة داخل شقوق التثبيت في الجدار فقط — لا تضع أي غراء داخل ثقب المسمار الدائري!',
          proTipAr: 'أدخل المسمار مؤقتاً (جافاً) أثناء جفاف غراء الألسنة لضمان استقامة محور الدوران 100% بين جميع المفصلات.',
          glueMode: 'glue_required',
          activePanelIds: baseLeafIds,
          stageDistanceMul: 0.36,
          stageLayout: 'insert_active',
          glueEdges: [],
          insertionArrows: baseArrows,
          camera: { dir: [-0.95, 0.85, -1.15], distMul: 2.25, targetYRatio: 0.78 },
        });
      }

      const topAndPinsActive = [...(hasTop ? ['TOP'] : []), ...lidAndPinIds];
      const pinArrows: AssemblyInsertionArrow[] = [
        ...(hasTop ? [{ from: [0, H + 34, 0] as [number, number, number], to: [0, H + 4, 0] as [number, number, number] }] : []),
        ...hingePlan.parts3D
          .filter((p) => p.kind === 'pivot_pin' && p.arrowFrom && p.arrowTo)
          .map((p) => ({ from: p.arrowFrom!, to: p.arrowTo! })),
      ];
      pushStep({
        id: 'mount_top_pin_hinge',
        titleAr: 'تركيب الغطاء المتحرك (TOP) وإدخال مسامير المحور جافة',
        shortTitleAr: 'الغطاء ومسار المحور',
        actionAr: `ثبّت ألسنة مفصلات الغطاء في شقوق لوح الغطاء (TOP)، ثم ضع الغطاء فوق الجدران العلوية المسطّحة وأدخل مسامير المحور Ø${hingePlan.pinDiameterMm.toFixed(1)} مم عبر الحلقات المتعشقة بدون غراء.`,
        tabDetailAr: `غطاء مفصلي حر الحركة على ${hingePlan.hingeCount} محاور • مسمار Ø${hingePlan.pinDiameterMm.toFixed(1)} مم${hingePlan.lidThumbNotchEnabled ? ' • فتحة رفع أمامية بالإصبع' : ''}.`,
        glueNoteAr: 'لا تضع غراء على حواف الجدران العلوية أو على مسمار المحور! فقط ثبّت حلقات التثبيت الطرفية إن لزم الأمر.',
        proTipAr: 'اختبر فتح الغطاء حتى 110°–180° فوراً؛ إذا أحسست بخشونة، مرّر ورق صنفرة 400 بخفة على المسمار.',
        glueMode: 'optional_lid',
        activePanelIds: topAndPinsActive,
        stageDistanceMul: 0.44,
        stageLayout: 'insert_active',
        glueEdges: [],
        insertionArrows: pinArrows,
        camera: { dir: [0.95, 0.96, -1.05], distMul: 2.3, targetYRatio: 0.72 },
      });
    } else if (hasTop) {
      const topGlueEdges: AssemblyGlueEdge[] = options.glueTopLid
        ? [
            { start: [-hw + t, H - t * 0.5, hd - t * 0.5], end: [hw - t, H - t * 0.5, hd - t * 0.5], labelAr: 'أعلى الأمام' },
            { start: [-hw + t, H - t * 0.5, -hd + t * 0.5], end: [hw - t, H - t * 0.5, -hd + t * 0.5], labelAr: 'أعلى الخلف' },
            { start: [-hw + t * 0.5, H - t * 0.5, -hd + t], end: [-hw + t * 0.5, H - t * 0.5, hd - t], labelAr: 'أعلى اليسار' },
            { start: [hw - t * 0.5, H - t * 0.5, -hd + t], end: [hw - t * 0.5, H - t * 0.5, hd - t], labelAr: 'أعلى اليمين' },
          ]
        : [];

      pushStep({
        id: 'mount_top',
        titleAr: options.glueTopLid
          ? 'إغلاق الغطاء العلوي (TOP) بالغراء الدائم'
          : 'تركيب الغطاء العلوي (TOP) بدون غراء (قابل للفتح)',
        shortTitleAr: 'الغطاء العلوي',
        actionAr: options.glueTopLid
          ? 'طبّق غراء خفيف على محيط الحواف العلوية الأربع ثم أنزل الغطاء العلوي عمودياً واضغط الأركان الأربعة بالتساوي.'
          : 'لا تضع أي غراء على الحواف العلوية! أنزل الغطاء جافاً (Dry-Fit) أو ثبت مفصلات خلفية ليبقى الصندوق قابلاً للفتح والاستعمال.',
        tabDetailAr: `محيط علوي كامل: ${tabsW}×2 أصابع عرضية + ${tabsD}×2 أصابع عمقية.`,
        glueNoteAr: options.glueTopLid
          ? '4 حواف غراء علوية (إغلاق دائم للصندوق) — يمكنك التبديل إلى "غطاء بدون غراء" من الزر أدناه.'
          : 'بدون غراء (Dry-Fit): يحافظ على قابلية فتح الغطاء وإغلاقه بعد التركيب.',
        proTipAr: options.glueTopLid
          ? 'تحقق للمرة الأخيرة من عدم نسيان أي قطعة أو فواصل داخل الصندوق قبل لصق الغطاء!'
          : 'لإغلاق ناعم ومتكرر، اصقل حواف أصابع الغطاء قليلاً بورق صنفرة 400.',
        glueMode: options.glueTopLid ? 'glue_required' : 'optional_lid',
        activePanelIds: ['TOP'],
        stageDistanceMul: 0.48,
        stageLayout: 'insert_active',
        glueEdges: topGlueEdges,
        insertionArrows: [
          { from: [0, H + 34, 0], to: [0, H + 4, 0] },
        ],
        camera: { dir: [0.95, 1.05, 0.95], distMul: 2.3, targetYRatio: 0.62 },
      });
    }

    // FINAL STEP: Clamp, Wipe Squeeze-Out & Cure (or Toolless Lock Verification)
    pushStep({
      id: 'clamp_and_cure',
      titleAr:
        pegLockIds.length > 0
          ? 'فحص إحكام الأقفال الوتدية والتعشيق النهائي'
          : 'التثبيت بالمرابط ومسح الغراء والتجفيف النهائي',
      shortTitleAr: pegLockIds.length > 0 ? 'الفحص النهائي' : 'التثبيت والتجفيف',
      actionAr:
        pegLockIds.length > 0
          ? `تأكد من استقرار جميع الأوتاد الـ ${pegLockIds.length} في الزوايا الأربع بالكامل؛ الأوتاد الوتدية تؤمّن شدّاً ميكانيكياً فورياً بدون الحاجة لمرابط أو غراء على الجدران الجانبية.`
          : 'استخدم شريط لاصق ورقي (Masking Tape) أو مرابط زاوية خفيفة حول المحيط لمدة 25 دقيقة، وامسح أي غراء زائد فوراً بقطعة قماش رطبة.',
      tabDetailAr: `الهيكل مكتمل: ${Math.round(W)}×${Math.round(D)}×${Math.round(H)} مم — جميع الزوايا متعامدة 90°${pegLockIds.length > 0 ? ` ومقفلة بـ ${pegLockIds.length} أوتاد ميكانيكية` : ''}.`,
      glueNoteAr:
        pegLockIds.length > 0
          ? 'جاهز للاستخدام الفوري بفضل التثبيت الوتدي الميكانيكي (يمكن إضافة غراء على القاعدة فقط للأحمال الثقيلة).'
          : 'وقت التماسك الأولي 20–30 دقيقة، والقوة القصوى للغراء بعد 4–6 ساعات.',
      proTipAr:
        pegLockIds.length > 0
          ? 'احتفظ بالأوتاد الاحتياطية (SP) المقصوصة على اللوح كقطع غيار فورية عند تكرار الفك والتركيب.'
          : 'قس القطرين المتقابلين للصندوق (من الزاوية لزاوية) للتأكد من تطابقهما بالملليمتر قبل أن يجف الغراء.',
      glueMode: 'clamp_cure',
      activePanelIds: [],
      stageDistanceMul: 0,
      stageLayout: 'assembled_final',
      glueEdges: [],
      insertionArrows: [],
      camera: { dir: [1.02, 0.78, 1.08], distMul: 2.35, targetYRatio: 0.5 },
    });
  } else {
    // Specialized parametric boxes (RemovableRimLidCover, SlidingLidDrawerBox, PolygonalGiftBox, MultiDrawerCabinet, ElectronicsVentEnclosure, etc.)
    const baseIds = panelRecords.filter((p) => p.role === 'bottom').map((p) => p.id);
    const wallIds = panelRecords
      .filter((p) => (p.role === 'back' || p.role === 'left' || p.role === 'right' || p.role === 'front') && p.kinematicRole !== 'lid' && p.kinematicRole !== 'drawer')
      .map((p) => p.id);
    const dividerAndPartIds = panelRecords
      .filter((p) => (p.role === 'divider' || p.role === 'part' || p.role === 'handle_pocket') && p.kinematicRole !== 'lid' && p.kinematicRole !== 'drawer')
      .map((p) => p.id);
    const drawerIds = panelRecords.filter((p) => p.kinematicRole === 'drawer').map((p) => p.id);
    const lidIds = panelRecords.filter((p) => p.kinematicRole === 'lid').map((p) => p.id);

    // Step 1: Dry-Fit Spread
    pushStep({
      id: 'spec_dry_fit',
      titleAr: 'الفرز والاختبار الجاف لجميع قطع النموذج',
      shortTitleAr: 'الفرز والاختبار',
      actionAr: `تحقق من جميع القطع الـ ${panelRecords.length} المولدة وافصل قطع الهيكل السفلي عن قطع الغطاء أو الأدراج قبل التغرية.`,
      tabDetailAr: `الأبعاد الخارجية ${Math.round(W)}×${Math.round(D)}×${Math.round(H)} مم • سماكة الخامة ${t} مم.`,
      glueNoteAr: 'بدون غراء في هذه المرحلة — نفّذ اختبار جاف للتأكد من توافق الأصابع والشقوق.',
      proTipAr: 'الفرز المسبق يمنع لصق الغطاء أو الأدراج عن طريق الخطأ مع الهيكل الرئيسي.',
      glueMode: 'dry_fit',
      activePanelIds: [],
      stageDistanceMul: 0.52,
      stageLayout: 'workbench_spread',
      glueEdges: [],
      insertionArrows: [],
      camera: { dir: [1.0, 0.92, 1.08], distMul: 2.55, targetYRatio: 0.45 },
    });

    if (baseIds.length > 0) {
      pushStep({
        id: 'spec_base',
        titleAr: 'تجهيز القاعدة السفلية على سطح مستوٍ',
        shortTitleAr: 'القاعدة',
        actionAr: 'ضع القاعدة مستوية على سطح العمل لتكون المرجع الأساسي لتعامد جميع الجدران.',
        tabDetailAr: `${baseIds.length} قطعة قاعدة رئيسية.`,
        glueNoteAr: 'نظّف شقوق الأصابع على محيط القاعدة قبل وضع الغراء.',
        proTipAr: 'ثبّت القاعدة على سطح مستوٍ تماماً لضمان عدم التواء الهيكل.',
        glueMode: 'dry_fit',
        activePanelIds: baseIds,
        stageDistanceMul: 0.35,
        stageLayout: 'insert_active',
        glueEdges: [],
        insertionArrows: [{ from: [0, H * 0.55, 0], to: [0, t + 4, 0] }],
        camera: { dir: [0.9, 1.0, 1.0], distMul: 2.25, targetYRatio: 0.3 },
      });
    }

    if (wallIds.length > 0) {
      pushStep({
        id: 'spec_walls',
        titleAr: 'تجميع وتغرية جدران الهيكل الخارجي',
        shortTitleAr: 'جدران الهيكل',
        actionAr: 'طبّق غراء خفيف على شقوق القاعدة وزوايا الجدران، ثم عشّق الجدران بالتسلسل حول القاعدة حتى يتكون الهيكل المتماسك.',
        tabDetailAr: `${wallIds.length} جدار خارجي متعاشق بزاوية دقيقة.`,
        glueNoteAr: 'ضع غراء على حواف التقاء الجدران بالقاعدة وببعضها، واترك الحافة العلوية خالية من الغراء إن كان للصندوق غطاء متحرك.',
        proTipAr: 'اضغط الجدران للأسفل وللداخل معاً حتى تستقر جميع الأصابع بمحاذاة السطح الخارجي.',
        glueMode: 'glue_required',
        activePanelIds: wallIds,
        stageDistanceMul: 0.45,
        stageLayout: 'insert_active',
        glueEdges: [
          { start: [-hw + t, t * 0.7, -hd + t * 0.5], end: [hw - t, t * 0.7, -hd + t * 0.5], labelAr: 'القاعدة الخلفية' },
          { start: [-hw + t * 0.5, t * 0.7, -hd + t], end: [-hw + t * 0.5, t * 0.7, hd - t], labelAr: 'القاعدة اليسرى' },
          { start: [hw - t * 0.5, t * 0.7, -hd + t], end: [hw - t * 0.5, t * 0.7, hd - t], labelAr: 'القاعدة اليمنى' },
        ],
        insertionArrows: [
          { from: [-hw - 26, H * 0.48, 0], to: [-hw - 3, H * 0.48, 0] },
          { from: [hw + 26, H * 0.48, 0], to: [hw + 3, H * 0.48, 0] },
        ],
        camera: { dir: [1.05, 0.75, 1.05], distMul: 2.3, targetYRatio: 0.46 },
      });
    }

    if (dividerAndPartIds.length > 0) {
      pushStep({
        id: 'spec_internals',
        titleAr: 'تركيب الأرفف والفواصل والملحقات الداخلية',
        shortTitleAr: 'الأجزاء الداخلية',
        actionAr: 'ثبّت الفواصل أو الأرفف أو جسر المقبض داخل الهيكل وتأكد من استقامتها قبل الجفاف الكامل.',
        tabDetailAr: `${dividerAndPartIds.length} قطعة داخلية متشابكة.`,
        glueNoteAr: 'نقاط غراء خفيفة في الشقوق المخصصة للتثبيت الدائم (أو بدون غراء للفواصل القابلة للفك).',
        proTipAr: 'تأكد من عدم وجود غراء زائد في مجاري الأدراج أو مسارات الانزلاق.',
        glueMode: 'glue_required',
        activePanelIds: dividerAndPartIds,
        stageDistanceMul: 0.45,
        stageLayout: 'insert_active',
        glueEdges: [],
        insertionArrows: [{ from: [0, H + 26, 0], to: [0, H * 0.7, 0] }],
        camera: { dir: [0.85, 1.02, 0.98], distMul: 2.3, targetYRatio: 0.5 },
      });
    }

    if (drawerIds.length > 0) {
      pushStep({
        id: 'spec_drawers',
        titleAr: 'تجميع الأدراج وإدخالها في الخانات بدون غراء خارجي',
        shortTitleAr: 'الأدراج المنزلقة',
        actionAr: 'جمّع كل درج على حدة بالغراء (الواجهة + القاعدة + الجوانب + الخلفية)، وبعد جفافه أدخله في خانته بسلاسة.',
        tabDetailAr: `${drawerIds.length} لوح درج متكامل الحركة.`,
        glueNoteAr: 'غراء داخل مفاصل الدرج نفسه فقط — يمنع وضع أي غراء بين الدرج وهيكل الخزانة!',
        proTipAr: 'اختبر انزلاق كل درج للداخل والخارج 3 مرات؛ يمكنك مسح الحواف الجانبية بشمع خفيف لحركة حريرية.',
        glueMode: 'optional_lid',
        activePanelIds: drawerIds,
        stageDistanceMul: 0.52,
        stageLayout: 'insert_active',
        glueEdges: [],
        insertionArrows: [{ from: [0, H * 0.48, hd + 34], to: [0, H * 0.48, hd + 4] }],
        camera: { dir: [0.85, 0.65, 1.25], distMul: 2.35, targetYRatio: 0.48 },
      });
    }

    if (lidIds.length > 0) {
      pushStep({
        id: 'spec_lid',
        titleAr: 'تجميع وتركيب الغطاء العلوي / شفة التوجيه (بدون لصقه بالجسم)',
        shortTitleAr: 'الغطاء المتحرك',
        actionAr:
          'جمّع أجزاء الغطاء مع شفة التوجيه الداخلية بشكل مستقل تماماً، ثم ضعه أو أزلقه فوق الصندوق جافاً ليعمل بسلاسة.',
        tabDetailAr: `${lidIds.length} قطعة غطاء متحرك / قابل للفك.`,
        glueNoteAr: 'تحذير مهم: الصق أجزاء الغطاء ببعضها فقط ولا تضع غراء بين الغطاء وجسم الصندوق السفلي!',
        proTipAr: 'اختبر فتح وإغلاق الغطاء قبل أن يجف غراء حلقة التوجيه لتصحيح أي انحراف بالمليمتر.',
        glueMode: 'optional_lid',
        activePanelIds: lidIds,
        stageDistanceMul: 0.5,
        stageLayout: 'insert_active',
        glueEdges: [],
        insertionArrows: [{ from: [0, H + 34, 0], to: [0, H + 4, 0] }],
        camera: { dir: [0.95, 1.05, 0.95], distMul: 2.35, targetYRatio: 0.6 },
      });
    }

    pushStep({
      id: 'spec_final',
      titleAr: 'الفحص النهائي والتجفيف والاستعداد للاستعمال',
      shortTitleAr: 'الإتمام والتجفيف',
      actionAr:
        'ثبّت المفاصل الملتصقة بشريط لاصق ورقي لمدة 25 دقيقة وامسح أي بقايا غراء، ثم اختبر حركة الغطاء أو الأدراج بعد الجفاف.',
      tabDetailAr: `النموذج مكتمل وجاهز (${panelRecords.length} قطعة • ${Math.round(W)}×${Math.round(D)}×${Math.round(H)} مم).`,
      glueNoteAr: 'اتركه يجف 30 دقيقة للتداول الخفيف و4 ساعات للتحميل الكامل.',
      proTipAr: 'يمكنك الانتقال لمعاينة 3D الكاملة لتجربة طرق فتح الغطاء ومحتويات الاستعمال.',
      glueMode: 'clamp_cure',
      activePanelIds: [],
      stageDistanceMul: 0,
      stageLayout: 'assembled_final',
      glueEdges: [],
      insertionArrows: [],
      camera: { dir: [1.02, 0.78, 1.08], distMul: 2.35, targetYRatio: 0.5 },
    });
  }

  const estimatedMinutes = Math.max(8, Math.min(45, panelRecords.length * 2 + 4));

  return {
    toolKey,
    toolName,
    summaryAr: `${steps.length} خطوات عملية • ${panelRecords.length} قطعة • ${Math.round(W)}×${Math.round(D)}×${Math.round(H)} مم`,
    fitAdviceAr,
    recommendedAdhesiveAr,
    estimatedMinutes,
    steps,
  };
}

/**
 * Builds glowing 3D amber glue-bead indicators and crisp emerald/sky insertion arrows
 * for the active assembly step.
 */
export function buildAssemblyStepVisualGuides(opts: {
  step: BoxAssemblyStep;
  showGlueBeads: boolean;
  showArrows: boolean;
  thickness: number;
  glueGroup: THREE.Group;
  arrowGroup: THREE.Group;
  disposableGeos: THREE.BufferGeometry[];
  disposableMats: THREE.Material[];
}) {
  const {
    step,
    showGlueBeads,
    showArrows,
    thickness,
    glueGroup,
    arrowGroup,
    disposableGeos,
    disposableMats,
  } = opts;

  const upAxis = new THREE.Vector3(0, 1, 0);

  if (showGlueBeads && step.glueEdges.length > 0) {
    const beadRadius = Math.max(1.05, Math.min(2.2, thickness * 0.44));
    const glueMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.1,
      transparent: true,
      opacity: 0.92,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    disposableMats.push(glueMat, haloMat);

    for (const edge of step.glueEdges) {
      const p1 = new THREE.Vector3(...edge.start);
      const p2 = new THREE.Vector3(...edge.end);
      const delta = p2.clone().sub(p1);
      const len = delta.length();
      if (len < 2) continue;
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      const quat = new THREE.Quaternion().setFromUnitVectors(upAxis, delta.clone().normalize());

      // Main glowing glue bead capsule
      const capGeo = new THREE.CapsuleGeometry(beadRadius, Math.max(0.5, len - beadRadius * 2), 6, 12);
      disposableGeos.push(capGeo);
      const capMesh = new THREE.Mesh(capGeo, glueMat);
      capMesh.position.copy(mid);
      capMesh.quaternion.copy(quat);
      capMesh.renderOrder = 10;
      glueGroup.add(capMesh);

      // Soft luminous outer sleeve so glue seams pop unmistakably even from far camera angles
      const haloGeo = new THREE.CylinderGeometry(beadRadius * 2.0, beadRadius * 2.0, len, 10, 1, true);
      disposableGeos.push(haloGeo);
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.position.copy(mid);
      haloMesh.quaternion.copy(quat);
      haloMesh.renderOrder = 9;
      glueGroup.add(haloMesh);
    }
  }

  if (showArrows && step.insertionArrows.length > 0) {
    const arrowColor = step.glueMode === 'glue_required' ? 0x38bdf8 : 0x34d399;
    const arrowMat = new THREE.MeshStandardMaterial({
      color: arrowColor,
      emissive: arrowColor,
      emissiveIntensity: 0.45,
      roughness: 0.28,
      metalness: 0.15,
    });
    disposableMats.push(arrowMat);

    for (const arr of step.insertionArrows) {
      const from = new THREE.Vector3(...arr.from);
      const to = new THREE.Vector3(...arr.to);
      const dir = to.clone().sub(from);
      const totalLen = dir.length();
      if (totalLen < 4) continue;
      const unitDir = dir.clone().normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(upAxis, unitDir);

      const headLen = Math.min(9.5, totalLen * 0.36);
      const shaftLen = Math.max(2, totalLen - headLen);
      const shaftR = Math.max(1.1, Math.min(2.0, thickness * 0.45));

      const shaftGeo = new THREE.CylinderGeometry(shaftR, shaftR, shaftLen, 12);
      const headGeo = new THREE.ConeGeometry(shaftR * 2.4, headLen, 14);
      disposableGeos.push(shaftGeo, headGeo);

      const shaftMesh = new THREE.Mesh(shaftGeo, arrowMat);
      shaftMesh.position.copy(from).addScaledVector(unitDir, shaftLen * 0.5);
      shaftMesh.quaternion.copy(quat);
      arrowGroup.add(shaftMesh);

      const headMesh = new THREE.Mesh(headGeo, arrowMat);
      headMesh.position.copy(from).addScaledVector(unitDir, shaftLen + headLen * 0.5);
      headMesh.quaternion.copy(quat);
      arrowGroup.add(headMesh);
    }
  }
}
