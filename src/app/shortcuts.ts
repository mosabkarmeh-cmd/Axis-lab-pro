export type ShortcutActionId =
  | 'importDxf'
  | 'runNesting'
  | 'openMaterialLibrary'
  | 'openHalftoneLab'
  | 'runQuickPack'
  | 'generateShape'
  | 'focusSelected'
  | 'fitSheet'
  | 'centerSelectedOnSheet'
  | 'duplicateSelected'
  | 'rotateSelected90'
  | 'rotateSelected45'
  | 'mirrorHorizontal'
  | 'mirrorVertical'
  | 'lockSelected'
  | 'cycleGridStyle'
  | 'toggleSmartSnap'
  | 'toggleRulers'
  | 'toggleGeometryCognition'
  | 'toggleToolpath'
  | 'exportSvg'
  | 'exportDxf';

export interface ShortcutBinding {
  code: string;
  keyLabel: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export interface ShortcutDefinition {
  id: ShortcutActionId;
  titleAr: string;
  titleEn: string;
  category: 'الملفات والتعشيش' | 'الخامات والتوليد' | 'التحكم بالكانفاس' | 'الشبكة والعرض الهندسي';
  description: string;
  icon: string;
}

export const SHORTCUTS_STORAGE_KEY = 'axislab_custom_shortcuts_v1';

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  {
    id: 'importDxf',
    titleAr: 'استيراد ملفات DXF / SVG / صور',
    titleEn: 'Smart Import',
    category: 'الملفات والتعشيش',
    description: 'فتح نافذة الاستيراد الذكي لملفات DXF وSVG والصور',
    icon: 'fa-file-import',
  },
  {
    id: 'runNesting',
    titleAr: 'تشغيل التعشيش الآلي',
    titleEn: 'Run Auto Nest',
    category: 'الملفات والتعشيش',
    description: 'ترتيب جميع القطع تلقائياً بأعلى كفاءة على اللوح القياسي',
    icon: 'fa-table-cells-large',
  },
  {
    id: 'runQuickPack',
    titleAr: 'الرص الشريطي السريع',
    titleEn: 'Quick Pack (1D)',
    category: 'الملفات والتعشيش',
    description: 'رص القطع في صف أفقي واحد لتغذية الألواح الطولية',
    icon: 'fa-grip-lines',
  },
  {
    id: 'exportSvg',
    titleAr: 'تصدير ملف SVG',
    titleEn: 'Export SVG',
    category: 'الملفات والتعشيش',
    description: 'تحميل التصميم الحالي بصيغة SVG جاهزة للقص',
    icon: 'fa-bezier-curve',
  },
  {
    id: 'exportDxf',
    titleAr: 'تصدير ملف DXF',
    titleEn: 'Export DXF',
    category: 'الملفات والتعشيش',
    description: 'تحميل التصميم الحالي بصيغة DXF متعدد الطبقات',
    icon: 'fa-file-export',
  },
  {
    id: 'generateShape',
    titleAr: 'إضافة / توليد قطعة جديدة',
    titleEn: 'Add / Generate Piece',
    category: 'الخامات والتوليد',
    description: 'تنفيذ المحرك الهندسي وإضافة قطعة جديدة إلى اللوح',
    icon: 'fa-bolt',
  },
  {
    id: 'openMaterialLibrary',
    titleAr: 'فتح مكتبة الخامات',
    titleEn: 'Open Material Library',
    category: 'الخامات والتوليد',
    description: 'الانتقال المباشر إلى مكتبة الخامات وإعدادات الليزر والـ Kerf',
    icon: 'fa-layer-group',
  },
  {
    id: 'openHalftoneLab',
    titleAr: 'فتح مختبر التتبع والهافتون',
    titleEn: 'Trace & Halftone Lab',
    category: 'الخامات والتوليد',
    description: 'فتح مختبر معالجة الصور وتحويلها إلى مسارات قص وحفر ليزر',
    icon: 'fa-microchip',
  },
  {
    id: 'toggleToolpath',
    titleAr: 'معاينة مسار الليزر والـ Analytics',
    titleEn: 'Toggle Laser Toolpath',
    category: 'الخامات والتوليد',
    description: 'إظهار/إخفاء محاكاة رأس الليزر وتحليلات الطاقة ونقاط الاختراق',
    icon: 'fa-wand-magic-sparkles',
  },
  {
    id: 'rotateSelected90',
    titleAr: 'تدوير العنصر 90°',
    titleEn: 'Rotate 90°',
    category: 'التحكم بالكانفاس',
    description: 'تدوير العناصر المحددة بزاوية 90 درجة فورية',
    icon: 'fa-rotate',
  },
  {
    id: 'rotateSelected45',
    titleAr: 'تدوير العنصر 45°',
    titleEn: 'Rotate 45°',
    category: 'التحكم بالكانفاس',
    description: 'تدوير العناصر المحددة بزاوية 45 درجة للأشكال المائلة',
    icon: 'fa-compass-drafting',
  },
  {
    id: 'centerSelectedOnSheet',
    titleAr: 'توسيط العنصر في مركز اللوح (0,0)',
    titleEn: 'Center on Sheet',
    category: 'التحكم بالكانفاس',
    description: 'نقل القطعة المحددة فوراً إلى نقطة الأصل (0,0) وسط اللوح',
    icon: 'fa-crosshairs',
  },
  {
    id: 'duplicateSelected',
    titleAr: 'تكرار العنصر المحدد',
    titleEn: 'Duplicate Selected',
    category: 'التحكم بالكانفاس',
    description: 'استنساخ القطعة المحددة مع إزاحة تلقائية ذكية تمنع التراكب',
    icon: 'fa-clone',
  },
  {
    id: 'mirrorHorizontal',
    titleAr: 'انعكاس أفقي (Mirror X)',
    titleEn: 'Mirror Horizontal',
    category: 'التحكم بالكانفاس',
    description: 'قلب العنصر المحدد أفقياً حول محوره',
    icon: 'fa-arrows-left-right',
  },
  {
    id: 'mirrorVertical',
    titleAr: 'انعكاس عمودي (Mirror Y)',
    titleEn: 'Mirror Vertical',
    category: 'التحكم بالكانفاس',
    description: 'قلب العنصر المحدد عمودياً حول محوره',
    icon: 'fa-arrows-up-down',
  },
  {
    id: 'lockSelected',
    titleAr: 'قفل / فك قفل العنصر المحدد',
    titleEn: 'Lock / Unlock Selected',
    category: 'التحكم بالكانفاس',
    description: 'تثبيت وقفل القطعة المحددة لمنع تحريكها بالخطأ أو فك قفلها',
    icon: 'fa-lock',
  },
  {
    id: 'fitSheet',
    titleAr: 'احتواء اللوح بالكامل في الشاشة',
    titleEn: 'Fit Sheet to Screen',
    category: 'الشبكة والعرض الهندسي',
    description: 'ضبط الزوم والتمركز التلقائي لإظهار لوح 1200×800 مم بالكامل',
    icon: 'fa-expand',
  },
  {
    id: 'focusSelected',
    titleAr: 'تركيز الكاميرا على القطعة المحددة',
    titleEn: 'Focus Selected Piece',
    category: 'الشبكة والعرض الهندسي',
    description: 'تقريب الكاميرا وتوسيطها على العنصر المحدد',
    icon: 'fa-location-crosshairs',
  },
  {
    id: 'cycleGridStyle',
    titleAr: 'تبديل نمط الشبكة الهندسية الخلفية',
    titleEn: 'Cycle CAD Grid Style',
    category: 'الشبكة والعرض الهندسي',
    description: 'التنقل بين أنماط الشبكة (خطوط CAD / نقاط دقيقة / تقاطعات / إخفاء)',
    icon: 'fa-border-all',
  },
  {
    id: 'toggleSmartSnap',
    titleAr: 'تبديل الجذب المغناطيسي الذكي',
    titleEn: 'Toggle Smart Snap',
    category: 'الشبكة والعرض الهندسي',
    description: 'تفعيل أو إيقاف الانطباق المغناطيسي على الشبكة وحواف القطع',
    icon: 'fa-magnet',
  },
  {
    id: 'toggleRulers',
    titleAr: 'إظهار / إخفاء المساطر الهندسية',
    titleEn: 'Toggle Millimeter Rulers',
    category: 'الشبكة والعرض الهندسي',
    description: 'إظهار أو إخفاء المساطر العلوية والجانبية المعايَرة بالمليمتر',
    icon: 'fa-ruler-combined',
  },
  {
    id: 'toggleGeometryCognition',
    titleAr: 'الإدراك الرياضي للبوكسات ودراسة التقاطعات',
    titleEn: 'Mathematical Box Topology & Intersection Study',
    category: 'الشبكة والعرض الهندسي',
    description: 'تحليل طوبولوجيا أوجه البوكسات، المعادلات الهندسية، وفحص التقاطعات وفصلها رياضياً',
    icon: 'fa-cubes-stacked',
  },
];

export const DEFAULT_SHORTCUT_BINDINGS: Record<ShortcutActionId, ShortcutBinding> = {
  importDxf: { code: 'KeyI', keyLabel: 'I', alt: true },
  runNesting: { code: 'KeyN', keyLabel: 'N', alt: true },
  openMaterialLibrary: { code: 'KeyM', keyLabel: 'M', alt: true },
  openHalftoneLab: { code: 'KeyH', keyLabel: 'H', alt: true },
  runQuickPack: { code: 'KeyP', keyLabel: 'P', alt: true },
  generateShape: { code: 'KeyG', keyLabel: 'G', alt: true },
  focusSelected: { code: 'KeyZ', keyLabel: 'Z' },
  fitSheet: { code: 'KeyF', keyLabel: 'F' },
  centerSelectedOnSheet: { code: 'KeyC', keyLabel: 'C' },
  duplicateSelected: { code: 'KeyD', keyLabel: 'D', ctrl: true },
  rotateSelected90: { code: 'KeyR', keyLabel: 'R' },
  rotateSelected45: { code: 'KeyE', keyLabel: 'E' },
  mirrorHorizontal: { code: 'KeyM', keyLabel: 'M' },
  mirrorVertical: { code: 'KeyV', keyLabel: 'V' },
  lockSelected: { code: 'KeyL', keyLabel: 'L' },
  cycleGridStyle: { code: 'KeyG', keyLabel: 'G' },
  toggleSmartSnap: { code: 'KeyS', keyLabel: 'S' },
  toggleRulers: { code: 'KeyU', keyLabel: 'U' },
  toggleGeometryCognition: { code: 'KeyI', keyLabel: 'I' },
  toggleToolpath: { code: 'KeyT', keyLabel: 'T', alt: true },
  exportSvg: { code: 'KeyS', keyLabel: 'S', alt: true },
  exportDxf: { code: 'KeyD', keyLabel: 'D', alt: true },
};

export function formatShortcutBadge(binding?: ShortcutBinding): string {
  if (!binding || !binding.code) return 'غير معين';
  const parts: string[] = [];
  if (binding.ctrl) parts.push('Ctrl');
  if (binding.alt) parts.push('Alt');
  if (binding.shift) parts.push('Shift');
  parts.push(binding.keyLabel || binding.code.replace(/^Key|^Digit/, ''));
  return parts.join(' + ');
}

export function loadSavedShortcutBindings(): Record<ShortcutActionId, ShortcutBinding> {
  try {
    const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SHORTCUT_BINDINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SHORTCUT_BINDINGS };
    const merged: Record<ShortcutActionId, ShortcutBinding> = { ...DEFAULT_SHORTCUT_BINDINGS };
    (Object.keys(DEFAULT_SHORTCUT_BINDINGS) as ShortcutActionId[]).forEach((k) => {
      if (parsed[k] && typeof parsed[k].code === 'string') {
        merged[k] = {
          code: parsed[k].code,
          keyLabel: String(parsed[k].keyLabel || parsed[k].code.replace(/^Key|^Digit/, '')),
          ctrl: Boolean(parsed[k].ctrl),
          shift: Boolean(parsed[k].shift),
          alt: Boolean(parsed[k].alt),
        };
      }
    });
    return merged;
  } catch {
    return { ...DEFAULT_SHORTCUT_BINDINGS };
  }
}

export function saveShortcutBindings(bindings: Record<ShortcutActionId, ShortcutBinding>): void {
  try {
    localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Ignore storage errors
  }
}
