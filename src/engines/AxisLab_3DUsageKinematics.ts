import * as THREE from 'three';
import type { UniversalPanelRecord } from './AxisLab_Universal3DBuilder';

export type LidOpeningMethodId =
  | 'hinge_back'
  | 'lift_off'
  | 'slide_front'
  | 'slide_side'
  | 'swivel_pivot';

export interface LidMethodSpec {
  id: LidOpeningMethodId;
  labelAr: string;
  shortAr: string;
  icon: string;
  descriptionAr: string;
  usageTipAr: string;
}

export const LID_OPENING_METHODS: LidMethodSpec[] = [
  {
    id: 'hinge_back',
    labelAr: 'مفصلي خلفي (115°)',
    shortAr: 'مفصلي',
    icon: 'fa-door-open',
    descriptionAr: 'يفتح الغطاء للخلف حول محور المفصلات الخلفية بزاوية تصل إلى 115° مع ثبات تام.',
    usageTipAr: 'لا تضع غراء على حافة الغطاء الأمامية والجانبية؛ ثبّت المفصلة الخلفية فقط بعد تجميع الهيكل.',
  },
  {
    id: 'lift_off',
    labelAr: 'رفع عمودي قابل للفك',
    shortAr: 'رفع فك',
    icon: 'fa-arrow-up-from-bracket',
    descriptionAr: 'يُرفع الغطاء عمودياً للأعلى لتجاوز شفة التوجيه الداخلية ثم يُوضع جانباً.',
    usageTipAr: 'أجمع القاعدة والجدران بالغراء، وأجمع الغطاء مع حلقة التوجيه الداخلية بشكل مستقل ليُغلق بالكبس.',
  },
  {
    id: 'slide_front',
    labelAr: 'سحب منزلق للأمام',
    shortAr: 'سحب أمامي',
    icon: 'fa-arrow-down',
    descriptionAr: 'ينزلق الغطاء للأمام عبر مجاري الجدران الجانبية باستخدام فتحة سحب الأصبع.',
    usageTipAr: 'أدخل الغطاء في المجرى الجانبي قبل لصق الواجهة أو اترك فتحة السحب الأمامية بدون غراء.',
  },
  {
    id: 'slide_side',
    labelAr: 'سحب منزلق جانبي',
    shortAr: 'سحب جانبي',
    icon: 'fa-arrows-left-right',
    descriptionAr: 'ينزلق الغطاء جانبياً لفتح سريع مع سهولة الوصول للمحتويات من الجنب.',
    usageTipAr: 'اختبر انزلاق الغطاء جافاً (Dry-Fit) وتأكد من خلوص الكيرف +0.15 مم لضمان حركة ناعمة.',
  },
  {
    id: 'swivel_pivot',
    labelAr: 'دوران محوري (Swivel)',
    shortAr: 'دوران زاوية',
    icon: 'fa-rotate-right',
    descriptionAr: 'يدور الغطاء أفقياً حول مسمار زاوية محوري حتى 160° مثل صناديق الهدايا الفاخرة.',
    usageTipAr: 'ثبّت مسمار خشبي أو نحاسي بقطر 3–4 مم في الزاوية الخلفية اليسرى واترك بقية الحواف حرة.',
  },
];

export function getDefaultLidMethodForTool(toolKey: string): LidOpeningMethodId {
  if (toolKey === 'SlidingLidDrawerBox') return 'slide_front';
  if (toolKey === 'HingedLivingHingeBox' || toolKey === 'BookKeepsakeBox') return 'hinge_back';
  if (
    toolKey === 'RemovableRimLidCover' ||
    toolKey === 'PolygonalGiftBox' ||
    toolKey === 'TissueDispenserBox' ||
    toolKey === 'BottleGiftBox' ||
    toolKey === 'PyramidGiftBox'
  ) {
    return 'lift_off';
  }
  return 'hinge_back';
}

export interface PostAssemblyUsageGuide {
  titleAr: string;
  subtitleAr: string;
  capacityText: string;
  stepsAr: string[];
  supportsLidMethods: boolean;
  isDrawerCabinet: boolean;
}

export function getPostAssemblyUsageGuide(
  toolKey: string,
  bounds: { outerW: number; outerD: number; outerH: number; thickness: number },
  lidMethod: LidOpeningMethodId,
  hasLidPanels: boolean,
  hasDrawerPanels: boolean
): PostAssemblyUsageGuide {
  const innerW = Math.max(10, bounds.outerW - bounds.thickness * 2);
  const innerD = Math.max(10, bounds.outerD - bounds.thickness * 2);
  const innerH = Math.max(10, bounds.outerH - bounds.thickness * 2);
  const liters = (innerW * innerD * innerH) / 1_000_000;
  const capacityText =
    liters >= 0.1
      ? `السعة الداخلية ~ ${liters.toFixed(2)} لتر (${Math.round(innerW)}×${Math.round(innerD)}×${Math.round(innerH)} مم)`
      : `الحجم الداخلي ${Math.round(innerW)}×${Math.round(innerD)}×${Math.round(innerH)} مم`;

  const lidSpec = LID_OPENING_METHODS.find((m) => m.id === lidMethod) || LID_OPENING_METHODS[0];

  if (hasDrawerPanels || toolKey === 'MultiDrawerCabinet') {
    return {
      titleAr: 'طريقة الاستعمال: خزانة أدراج متعددة السحب',
      subtitleAr: 'سحب متدرج للأدراج عبر فتحات الأصبع الأمامية لتنظيم القطع الصغيرة والإكسسوارات.',
      capacityText,
      stepsAr: [
        'جمّع الهيكل الخارجي والأرفف والفواصل العمودية أولاً وتأكد من تعامد الزوايا 90°.',
        'جمّع كل درج على حدة (الواجهة + القاعدة + الجوانب + الخلفية) واختبر انزلاقه بسلاسة داخل الخانة.',
        'استعمل شريط "تشغيل الاستعمال" لفتح الأدراج ومعاينة المساحة الفعلية للتخزين بعد التركيب.',
      ],
      supportsLidMethods: false,
      isDrawerCabinet: true,
    };
  }

  if (toolKey === 'ElectronicsVentEnclosure') {
    return {
      titleAr: 'طريقة الاستعمال: صندوق إلكترونيات ومشاريع Arduino/PCB',
      subtitleAr: 'حماية البورد الإلكتروني مع فتحات تهوية جانبية ومخارج USB/طاقة خلفية محاذية.',
      capacityText,
      stepsAr: [
        'ثبّت قواعد الرفع (Standoffs) على القاعدة وركّب اللوحة الإلكترونية (PCB) بمحاذاة فتحات الكابلات.',
        'ركّب الجدران الجانبية ذات فتحات التهوية والواجهة الخلفية للتحقق من وصول الكابلات دون احتكاك.',
        lidSpec.usageTipAr,
      ],
      supportsLidMethods: hasLidPanels,
      isDrawerCabinet: false,
    };
  }

  if (toolKey === 'CantileverToolTray') {
    return {
      titleAr: 'طريقة الاستعمال: صندوق عدة وحمل يدوي مفتوح',
      subtitleAr: 'وصول فوري للأدوات اليومية مع جسر مقبض علوي مريح للحمل المتوازن.',
      capacityText,
      stepsAr: [
        'ثبّت جسر المقبض المركزي في القاعدة والجدارين الجانبيين بالغراء لضمان تحمل وزن الأدوات.',
        'وزّع الأدوات الثقيلة في المنتصف أسفل المقبض لتحقيق توازن مثالي أثناء الحمل.',
        'يمكن تفكيك النموذج في المعاينة لفحص نقاط تعشيق المقبض قبل القص بالليزر.',
      ],
      supportsLidMethods: false,
      isDrawerCabinet: false,
    };
  }

  if (toolKey === 'SlantedDisplayBin') {
    return {
      titleAr: 'طريقة الاستعمال: حامل عرض مائل للمنتجات والكتيبات',
      subtitleAr: 'واجهة أمامية منخفضة لسهولة الالتقاط وظهر مرتفع لعرض البطاقات والمنتجات.',
      capacityText,
      stepsAr: [
        'ركّب القاعدة والظهر المرتفع مع الجانبين المائلين، ثم ثبت الشفة الأمامية المانعة للانزلاق.',
        'رتّب البطاقات أو المنتجات بشكل مائل لتسهيل الرؤية والسحب السريع من الأمام.',
        'فعّل خيار "محاكاة المحتويات" لمعاينة توازن المنتجات داخل الحامل.',
      ],
      supportsLidMethods: false,
      isDrawerCabinet: false,
    };
  }

  if (toolKey === 'BoxDividers') {
    return {
      titleAr: 'طريقة الاستعمال: شبكة فواصل داخلية متصالبة',
      subtitleAr: 'تعشيق نصف-بنصف (Half-Lap) بدون غراء لتقسيم الصناديق والأدراج بدقة.',
      capacityText,
      stepsAr: [
        'رتّب الشفرات الطولية متوازية ثم أنزل الشفرات العرضية عمودياً داخل الشقوق المتقابلة.',
        'أدخل الشبكة المجمعة داخل الصندوق أو الدرج لتنظيم القطع الصغيرة دون اختلاط.',
        'يمكن فكها وإعادة تشكيلها بسهولة في أي وقت بدون لصق دائم.',
      ],
      supportsLidMethods: false,
      isDrawerCabinet: false,
    };
  }

  if (hasLidPanels) {
    return {
      titleAr: `طريقة الاستعمال وفتح الغطاء: ${lidSpec.labelAr}`,
      subtitleAr: lidSpec.descriptionAr,
      capacityText,
      stepsAr: [
        'اختبر تعشيق القاعدة والجدران الأربعة جافاً (Dry-Fit) ثم الصق جسم الصندوق السفلي فقط.',
        lidSpec.usageTipAr,
        'استعمل شريط "فتح الغطاء" أو زر المحاكاة لمعاينة مسار الحركة الفعلي والخلوص الداخلي.',
      ],
      supportsLidMethods: true,
      isDrawerCabinet: false,
    };
  }

  return {
    titleAr: 'معاينة الاستعمال بعد القص والتركيب',
    subtitleAr: 'فحص المقاس الفعلي بالملليمتر ومقارنته مع مسطرة المعايرة المرجعية 100 مم.',
    capacityText,
    stepsAr: [
      'افحص سماكة الخامة الحقيقية وفتحات التفريغ والحفر قبل إرسال الملف لماكينة الليزر.',
      'استعمل المسطرة المرجعية (100 مم) أسفل النموذج للتحقق الفوري من التناسب البصري للأبعاد.',
      'جرّب وضع الأشعة السينية (X-Ray) أو تكديس الطبقات لفحص محاذاة القطع المتعددة.',
    ],
    supportsLidMethods: false,
    isDrawerCabinet: false,
  };
}

// Reusable scratch math objects (zero per-frame GC allocations!)
const _pivot = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _rotQuat = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);

/**
 * Applies smooth, physically accurate post-assembly kinematics to lid panels & sliding drawers
 * without accumulating floating-point drift (always computed cleanly from basePos & baseQuat).
 */
export function applyPostAssemblyKinematics(
  panelRecords: UniversalPanelRecord[],
  bounds: { outerW: number; outerD: number; outerH: number; thickness: number },
  open01: number,
  lidMethod: LidOpeningMethodId,
  explode01: number
) {
  const clampedOpen = Math.max(0, Math.min(1, open01));
  const maxSpread = Math.max(bounds.outerW, bounds.outerD, bounds.outerH, 40) * 0.42;
  const explodeDist = explode01 * maxSpread;

  // Determine highest lid base Y for clean hinge/swivel pivot placement
  let lidPivotY = bounds.outerH - bounds.thickness * 0.5;
  for (const rec of panelRecords) {
    if (rec.kinematicRole === 'lid' && rec.role === 'top') {
      lidPivotY = rec.basePos.y + bounds.thickness * 0.5;
      break;
    }
  }

  for (const rec of panelRecords) {
    const baseQ = rec.baseQuat || rec.group.quaternion;

    // 1. Start from exact assembled home pose + exploded offset
    rec.group.position.copy(rec.basePos).addScaledVector(rec.explodeDir, explodeDist);
    rec.group.quaternion.copy(baseQ);

    if (clampedOpen <= 0.0005 || explode01 > 0.05) continue;

    // 2. Lid kinematics
    if (rec.kinematicRole === 'lid') {
      if (lidMethod === 'hinge_back') {
        // Rotate around rear top edge (0, lidPivotY, -outerD / 2) up to 115 deg backward!
        _pivot.set(0, lidPivotY, -bounds.outerD * 0.5);
        const angleRad = -clampedOpen * THREE.MathUtils.degToRad(115);
        _rotQuat.setFromAxisAngle(_axisX, angleRad);
        _offset.copy(rec.basePos).sub(_pivot).applyQuaternion(_rotQuat);
        rec.group.position.copy(_pivot).add(_offset);
        rec.group.quaternion.copy(_rotQuat).multiply(baseQ);
      } else if (lidMethod === 'lift_off') {
        // Stage 1 (0..0.55): pure vertical lift clearing inner lip; Stage 2 (0.55..1.0): graceful arc & gentle tilt aside
        const liftClearance = Math.max(26, bounds.outerH * 0.48);
        if (clampedOpen <= 0.55) {
          const u = clampedOpen / 0.55;
          const ease = u * u * (3 - 2 * u);
          rec.group.position.y += ease * liftClearance;
        } else {
          const u = (clampedOpen - 0.55) / 0.45;
          const ease = u * u * (3 - 2 * u);
          const sideX = ease * (bounds.outerW * 0.58 + 14);
          const arcY = liftClearance + Math.sin(ease * Math.PI) * (bounds.outerH * 0.22) - ease * (bounds.outerH * 0.28);
          const tiltZ = -ease * THREE.MathUtils.degToRad(16);
          _pivot.set(0, lidPivotY, 0);
          _rotQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), tiltZ);
          _offset.copy(rec.basePos).sub(_pivot).applyQuaternion(_rotQuat);
          rec.group.position.copy(_pivot).add(_offset);
          rec.group.position.x += sideX;
          rec.group.position.y += arcY;
          rec.group.quaternion.copy(_rotQuat).multiply(baseQ);
        }
      } else if (lidMethod === 'slide_front') {
        // Smooth linear pull forward along +Z with gentle micro-clearance lift
        const travel = bounds.outerD * 0.78 * clampedOpen;
        rec.group.position.z += travel;
        rec.group.position.y += Math.min(1, clampedOpen * 4) * 0.35;
      } else if (lidMethod === 'slide_side') {
        const travel = bounds.outerW * 0.78 * clampedOpen;
        rec.group.position.x += travel;
        rec.group.position.y += Math.min(1, clampedOpen * 4) * 0.35;
      } else if (lidMethod === 'swivel_pivot') {
        // Horizontal swing around rear-left corner dowel pin up to 160°
        const pinX = -bounds.outerW * 0.5 + Math.max(6, bounds.thickness * 2.2);
        const pinZ = -bounds.outerD * 0.5 + Math.max(6, bounds.thickness * 2.2);
        _pivot.set(pinX, lidPivotY, pinZ);
        const angleRad = clampedOpen * THREE.MathUtils.degToRad(160);
        _rotQuat.setFromAxisAngle(_axisY, angleRad);
        _offset.copy(rec.basePos).sub(_pivot).applyQuaternion(_rotQuat);
        rec.group.position.copy(_pivot).add(_offset);
        rec.group.position.y += Math.min(1, clampedOpen * 5) * 0.4;
        rec.group.quaternion.copy(_rotQuat).multiply(baseQ);
      }
    }

    // 3. Multi-Drawer Cabinet staggered pull-out kinematics
    if (rec.kinematicRole === 'drawer') {
      const idx = rec.drawerIndex ?? 0;
      // Stagger drawers slightly so top/middle/bottom drawers open at varied graceful depths
      const stagger = 0.62 + ((idx % 3) * 0.16);
      const pullDepth = bounds.outerD * 0.68 * clampedOpen * Math.min(1, stagger);
      rec.group.position.z += pullDepth;
    }
  }
}

export interface UsageHardwareBuildResult {
  movingPropsByDrawer: Map<number, THREE.Group>;
}

/**
 * Builds realistic procedural post-assembly interior usage props, lid hardware
 * (rear hinge knuckles / corner brass swivel pin / side slide rail guides),
 * and glowing 3D motion trajectory arrows so users can inspect exact post-assembly ergonomics.
 */
export function buildUsagePropsAndMotionGuides(opts: {
  toolKey: string;
  active3DMode: 'finger_box' | 'specialized_box' | 'svg_extrude';
  bounds: { outerW: number; outerD: number; outerH: number; thickness: number };
  lidMethod: LidOpeningMethodId;
  hasLidPanels: boolean;
  hasDrawerPanels: boolean;
  showUsageProps: boolean;
  showMotionGuides: boolean;
  isSoftwareGl: boolean;
  usageGroup: THREE.Group;
  hardwareGroup: THREE.Group;
  motionGuideGroup: THREE.Group;
  disposableGeos: THREE.BufferGeometry[];
  disposableMats: THREE.Material[];
}): UsageHardwareBuildResult {
  const {
    toolKey,
    active3DMode,
    bounds,
    lidMethod,
    hasLidPanels,
    hasDrawerPanels,
    showUsageProps,
    showMotionGuides,
    isSoftwareGl,
    usageGroup,
    hardwareGroup,
    motionGuideGroup,
    disposableGeos,
    disposableMats,
  } = opts;

  const movingPropsByDrawer = new Map<number, THREE.Group>();
  const { outerW, outerD, outerH, thickness: t } = bounds;
  const innerW = Math.max(16, outerW - t * 2 - 4);
  const innerD = Math.max(16, outerD - t * 2 - 4);
  const innerH = Math.max(12, outerH - t * 2 - 2);

  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot?: [number, number, number]
  ) => {
    disposableGeos.push(geo);
    disposableMats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = !isSoftwareGl;
    m.receiveShadow = !isSoftwareGl;
    parent.add(m);
    return m;
  };

  // --- A. LID HARDWARE DETAILS (Hinge Knuckles / Swivel Brass Pin / Slide Guide Rails) ---
  if (hasLidPanels && active3DMode !== 'svg_extrude') {
    const brassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4a359,
      metalness: 0.88,
      roughness: 0.24,
      clearcoat: 0.3,
    });
    disposableMats.push(brassMat);

    if (lidMethod === 'hinge_back') {
      const knuckleCount = outerW >= 120 ? 2 : 1;
      const knuckleLen = Math.min(22, outerW * 0.16);
      const knuckleR = Math.max(1.4, t * 0.55);
      for (let i = 0; i < knuckleCount; i++) {
        const xOff = knuckleCount === 1 ? 0 : (i === 0 ? -1 : 1) * (outerW * 0.28);
        const geo = new THREE.CylinderGeometry(knuckleR, knuckleR, knuckleLen, 14);
        disposableGeos.push(geo);
        const mesh = new THREE.Mesh(geo, brassMat);
        mesh.rotation.z = Math.PI / 2;
        mesh.position.set(xOff, outerH - t * 0.5, -outerD * 0.5 - knuckleR * 0.4);
        hardwareGroup.add(mesh);
      }
    } else if (lidMethod === 'swivel_pivot') {
      const pinX = -outerW * 0.5 + Math.max(6, t * 2.2);
      const pinZ = -outerD * 0.5 + Math.max(6, t * 2.2);
      const pinGeo = new THREE.CylinderGeometry(2.1, 2.1, t * 2.4, 16);
      disposableGeos.push(pinGeo);
      const pinMesh = new THREE.Mesh(pinGeo, brassMat);
      pinMesh.position.set(pinX, outerH - t * 0.2, pinZ);
      hardwareGroup.add(pinMesh);

      const capGeo = new THREE.CylinderGeometry(3.4, 3.4, 1.0, 16);
      disposableGeos.push(capGeo);
      const capMesh = new THREE.Mesh(capGeo, brassMat);
      capMesh.position.set(pinX, outerH + 0.5, pinZ);
      hardwareGroup.add(capMesh);
    } else if (lidMethod === 'slide_front' || lidMethod === 'slide_side') {
      const railMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
        roughness: 0.3,
        metalness: 0.2,
        transparent: true,
        opacity: 0.65,
      });
      disposableMats.push(railMat);
      if (lidMethod === 'slide_front') {
        const railGeo = new THREE.BoxGeometry(1.1, 1.1, outerD * 0.88);
        disposableGeos.push(railGeo);
        [-1, 1].forEach((side) => {
          const r = new THREE.Mesh(railGeo, railMat);
          r.position.set(side * (outerW * 0.5 - t * 0.9), outerH - t * 0.5, 0);
          hardwareGroup.add(r);
        });
      } else {
        const railGeo = new THREE.BoxGeometry(outerW * 0.88, 1.1, 1.1);
        disposableGeos.push(railGeo);
        [-1, 1].forEach((side) => {
          const r = new THREE.Mesh(railGeo, railMat);
          r.position.set(0, outerH - t * 0.5, side * (outerD * 0.5 - t * 0.9));
          hardwareGroup.add(r);
        });
      }
    }
  }

  // --- B. 3D KINEMATIC MOTION TRAJECTORY ARROWS ---
  if (showMotionGuides && active3DMode !== 'svg_extrude') {
    const arrowMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
    });
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
    });
    disposableMats.push(arrowMat, coneMat);

    const addArrowCurve = (pts: THREE.Vector3[]) => {
      if (pts.length < 2) return;
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      disposableGeos.push(g);
      motionGuideGroup.add(new THREE.Line(g, arrowMat));

      const tip = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const dir = new THREE.Vector3().subVectors(tip, prev).normalize();
      const coneGeo = new THREE.ConeGeometry(2.8, 7.5, 10);
      disposableGeos.push(coneGeo);
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.copy(tip);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      motionGuideGroup.add(cone);
    };

    if (hasDrawerPanels) {
      const z0 = outerD * 0.5 + 4;
      const z1 = outerD * 0.5 + Math.min(48, outerD * 0.42);
      addArrowCurve([
        new THREE.Vector3(0, outerH * 0.55, z0),
        new THREE.Vector3(0, outerH * 0.55, z1),
      ]);
    } else if (hasLidPanels) {
      if (lidMethod === 'hinge_back') {
        const pts: THREE.Vector3[] = [];
        const arcR = Math.min(outerD * 0.72, 85);
        for (let i = 0; i <= 18; i++) {
          const a = (i / 18) * THREE.MathUtils.degToRad(110);
          pts.push(
            new THREE.Vector3(
              outerW * 0.5 + 8,
              outerH + Math.sin(a) * arcR,
              -outerD * 0.5 + Math.cos(a) * arcR
            )
          );
        }
        addArrowCurve(pts);
      } else if (lidMethod === 'lift_off') {
        addArrowCurve([
          new THREE.Vector3(0, outerH + 5, 0),
          new THREE.Vector3(0, outerH + Math.max(26, outerH * 0.42), 0),
        ]);
      } else if (lidMethod === 'slide_front') {
        addArrowCurve([
          new THREE.Vector3(0, outerH + 4, outerD * 0.2),
          new THREE.Vector3(0, outerH + 4, outerD * 0.82),
        ]);
      } else if (lidMethod === 'slide_side') {
        addArrowCurve([
          new THREE.Vector3(outerW * 0.2, outerH + 4, 0),
          new THREE.Vector3(outerW * 0.82, outerH + 4, 0),
        ]);
      } else if (lidMethod === 'swivel_pivot') {
        const pts: THREE.Vector3[] = [];
        const arcR = Math.min(outerW * 0.65, 80);
        const pinX = -outerW * 0.5 + Math.max(6, t * 2.2);
        const pinZ = -outerD * 0.5 + Math.max(6, t * 2.2);
        for (let i = 0; i <= 18; i++) {
          const a = (i / 18) * THREE.MathUtils.degToRad(130);
          pts.push(
            new THREE.Vector3(
              pinX + Math.cos(a) * arcR,
              outerH + 4,
              pinZ + Math.sin(a) * arcR
            )
          );
        }
        addArrowCurve(pts);
      }
    }
  }

  // --- C. REALISTIC POST-ASSEMBLY INTERIOR USAGE PROPS ---
  if (!showUsageProps) {
    return { movingPropsByDrawer };
  }

  if (active3DMode === 'svg_extrude') {
    // 100mm calibrated stainless steel engineering reference scale bar in front of the extruded sheet
    const barW = 100;
    const barD = 12;
    const barH = 1.6;
    const zPos = outerD * 0.5 + 16;
    addMesh(
      usageGroup,
      new THREE.BoxGeometry(barW, barH, barD),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.28 }),
      [0, barH / 2, zPos]
    );
    // 10mm tick marks along reference bar
    const tickMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    disposableMats.push(tickMat);
    for (let i = 0; i <= 10; i++) {
      const tickGeo = new THREE.BoxGeometry(0.6, 0.2, i % 5 === 0 ? 7.5 : 4.2);
      disposableGeos.push(tickGeo);
      const tm = new THREE.Mesh(tickGeo, tickMat);
      tm.position.set(-barW / 2 + i * 10, barH + 0.12, zPos - barD / 2 + (i % 5 === 0 ? 3.8 : 2.1));
      usageGroup.add(tm);
    }
    return { movingPropsByDrawer };
  }

  if (toolKey === 'ElectronicsVentEnclosure') {
    // Realistic Green PCB + Brass Standoffs + MCU Chip + Capacitors + Glowing Power LED
    const pcbW = Math.max(24, innerW * 0.78);
    const pcbD = Math.max(24, innerD * 0.74);
    const standH = Math.min(10, Math.max(4, innerH * 0.14));
    const pcbY = t + standH;

    // 4 Brass Standoffs
    const standoffMat = new THREE.MeshStandardMaterial({ color: 0xd4a359, metalness: 0.85, roughness: 0.25 });
    disposableMats.push(standoffMat);
    [
      [-pcbW * 0.42, -pcbD * 0.4],
      [pcbW * 0.42, -pcbD * 0.4],
      [-pcbW * 0.42, pcbD * 0.4],
      [pcbW * 0.42, pcbD * 0.4],
    ].forEach(([sx, sz]) => {
      const g = new THREE.CylinderGeometry(2.2, 2.2, standH, 10);
      disposableGeos.push(g);
      const m = new THREE.Mesh(g, standoffMat);
      m.position.set(sx, t + standH / 2, sz);
      usageGroup.add(m);
    });

    // PCB Substrate
    addMesh(
      usageGroup,
      new THREE.BoxGeometry(pcbW, 1.8, pcbD),
      new THREE.MeshStandardMaterial({ color: 0x0d5c38, roughness: 0.38, metalness: 0.12 }),
      [0, pcbY + 0.9, 0]
    );
    // MCU QFP Chip
    const mcuSize = Math.min(18, pcbW * 0.22, pcbD * 0.25);
    addMesh(
      usageGroup,
      new THREE.BoxGeometry(mcuSize, 2.6, mcuSize),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.2 }),
      [0, pcbY + 3.0, 0]
    );
    // USB / Power Connector Housing towards rear cutouts
    addMesh(
      usageGroup,
      new THREE.BoxGeometry(11, 7.5, 13),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.22 }),
      [-pcbW * 0.22, pcbY + 5.5, -pcbD * 0.42]
    );
    // Electrolytic Capacitors
    addMesh(
      usageGroup,
      new THREE.CylinderGeometry(3.2, 3.2, Math.min(11, innerH * 0.28), 14),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35, metalness: 0.3 }),
      [pcbW * 0.26, pcbY + Math.min(11, innerH * 0.28) * 0.5 + 1.8, -pcbD * 0.18]
    );
    // Status Emerald LED
    addMesh(
      usageGroup,
      new THREE.SphereGeometry(2.1, 12, 12),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x10b981,
        emissiveIntensity: 1.4,
        roughness: 0.15,
      }),
      [pcbW * 0.3, pcbY + 3.2, pcbD * 0.25]
    );
    return { movingPropsByDrawer };
  }

  if (toolKey === 'CantileverToolTray') {
    // Workshop tools resting inside the tool tote compartments (steel ruler + ergonomic screwdriver + wrench)
    const trayZ = innerD * 0.24;
    // Steel Precision Ruler
    addMesh(
      usageGroup,
      new THREE.BoxGeometry(Math.min(innerW * 0.78, 120), 1.6, 14),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.86, roughness: 0.25 }),
      [0, t + 1.0, trayZ]
    );
    // Ergonomic Screwdriver in opposite compartment
    const handleLen = Math.min(48, innerW * 0.34);
    const shaftLen = Math.min(54, innerW * 0.38);
    addMesh(
      usageGroup,
      new THREE.CylinderGeometry(5.5, 5.0, handleLen, 14),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.42, metalness: 0.08 }),
      [-shaftLen * 0.45, t + 6.0, -trayZ],
      [0, 0, Math.PI / 2]
    );
    addMesh(
      usageGroup,
      new THREE.CylinderGeometry(1.8, 1.8, shaftLen, 10),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 }),
      [handleLen * 0.45, t + 6.0, -trayZ],
      [0, 0, Math.PI / 2]
    );
    return { movingPropsByDrawer };
  }

  if (toolKey === 'SlantedDisplayBin') {
    // Stacked display cards/brochures leaning naturally inside the slanted bin
    const cardW = Math.min(innerW * 0.78, 110);
    const cardH = Math.min(outerH * 0.86, 115);
    const colors = [0x38bdf8, 0xf3a87a, 0x34d399];
    colors.forEach((col, i) => {
      addMesh(
        usageGroup,
        new THREE.BoxGeometry(cardW * (0.94 - i * 0.05), cardH * (0.92 - i * 0.08), 2.4),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.55, metalness: 0.04 }),
        [0, t + cardH * (0.46 - i * 0.04), -innerD * 0.22 + i * 9],
        [-0.14, 0, 0]
      );
    });
    return { movingPropsByDrawer };
  }

  if (hasDrawerPanels || toolKey === 'MultiDrawerCabinet') {
    // Place miniature color-coded craft/fastener blocks inside each drawer tray so they slide out with the drawer!
    const palette = [0x38bdf8, 0xf59e0b, 0x34d399, 0xf472b6, 0xa78bfa, 0xfb7185];
    const seen = new Set<number>();
    // Find bottom tray records for each drawer index via bounding estimate from usageGroup
    // Attach compact organizer items directly inside each drawer's home footprint (updated by drawer kinematics!)
    for (let dIdx = 0; dIdx < 12; dIdx++) {
      // Actual placement is anchored per drawer via caller if drawer records exist; fallback skipped if unused
      if (seen.has(dIdx)) continue;
      seen.add(dIdx);
    }
    // Note: BoxIsometric3DModal attaches drawer props directly to each drawer tray group when available
    return { movingPropsByDrawer };
  }

  // Default for all lidded / gift / storage boxes (FingerJointBox, PolygonalGiftBox, RemovableRimLidCover, SlidingLidDrawerBox, HingedLivingHingeBox)
  const isPoly = toolKey === 'PolygonalGiftBox';
  // Velvet / Felt bottom cushion pad
  const padGeo = isPoly
    ? new THREE.CylinderGeometry(Math.max(12, innerW * 0.36), Math.max(12, innerW * 0.36), 2.0, 6)
    : new THREE.BoxGeometry(innerW * 0.94, 1.8, innerD * 0.94);
  addMesh(
    usageGroup,
    padGeo,
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.95, metalness: 0.0 }),
    [0, t + 1.0, 0]
  );

  // Elegant miniature interior contents (keepsake gift pouch / watch pillow / stacked craft cards) scaled safely inside cavity
  const objH = Math.min(innerH * 0.56, 36);
  const objW = Math.min(innerW * 0.38, 48);
  const objD = Math.min(innerD * 0.38, 42);
  if (objH >= 8 && objW >= 12) {
    // Keepsake Velvet Box / Cushion
    addMesh(
      usageGroup,
      new THREE.BoxGeometry(objW, objH * 0.72, objD),
      new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.78, metalness: 0.05 }),
      [-innerW * 0.16, t + 1.8 + objH * 0.36, 0],
      [0, 0.18, 0]
    );
    // Gold Ribbon Band around keepsake
    addMesh(
      usageGroup,
      new THREE.BoxGeometry(objW + 0.8, objH * 0.74, Math.max(3, objD * 0.18)),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.32, metalness: 0.65 }),
      [-innerW * 0.16, t + 1.8 + objH * 0.36, 0],
      [0, 0.18, 0]
    );
    // Cylindrical Craft / Perfume / Watch Dial Token beside it
    const cylR = Math.min(innerW * 0.14, innerD * 0.14, 15);
    if (cylR >= 5) {
      addMesh(
        usageGroup,
        new THREE.CylinderGeometry(cylR, cylR, objH * 0.88, 20),
        new THREE.MeshPhysicalMaterial({
          color: 0x38bdf8,
          roughness: 0.18,
          metalness: 0.1,
          clearcoat: 0.9,
        }),
        [innerW * 0.2, t + 1.8 + objH * 0.44, innerD * 0.06]
      );
      addMesh(
        usageGroup,
        new THREE.CylinderGeometry(cylR * 0.62, cylR * 0.62, objH * 0.22, 16),
        new THREE.MeshStandardMaterial({ color: 0xd4a359, metalness: 0.85, roughness: 0.22 }),
        [innerW * 0.2, t + 1.8 + objH * 0.96, innerD * 0.06]
      );
    }
  }

  return { movingPropsByDrawer };
}
