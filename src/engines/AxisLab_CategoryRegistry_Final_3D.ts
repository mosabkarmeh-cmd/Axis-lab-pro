/**
 * AXIS LAB PRO - Master Category Registry & API (Final 3D & 10,000x Edition)
 * السجل المركزي الشامل لبنية القوائم والبارامترات الديناميكية لكافة المحركات
 */

export interface ToolParam {
  id: string;
  label: string;
  type: 'range' | 'select' | 'text' | 'file' | 'number';
  min?: number;
  max?: number;
  step?: number;
  val?: any;
  options?: string[];
}

export interface ToolDefinition {
  name: string;
  engine: string;
  params: ToolParam[];
}

export interface CategoryDefinition {
  title: string;
  icon: string;
  tools: Record<string, ToolDefinition>;
}

export const ARABIC_CALLIGRAPHY_FONTS: string[] = [
  // 1. خطوط الرقعة والديواني والنستعليق (Ruqaa, Diwani & Nastaliq — 11 نمطاً)
  "خط رقعة عريض — ArefRuqaa-Bold.ttf",
  "خط رقعة كلاسيكي ناعم — ArefRuqaa-Regular.ttf",
  "خط رقعة مائل فني — ArefRuqaa-Italic.ttf",
  "خط رقعة حبر وتخطيط — ArefRuqaaInk-Bold.ttf",
  "خط رقعة حبر رفيع — ArefRuqaaInk-Regular.ttf",
  "خط ديواني كتيبة ملكي — Katibeh-Regular.ttf",
  "خط ديواني كتيبة مائل — Katibeh-Italic.ttf",
  "خط نستعليق كلزار فارسي — Gulzar-Regular.ttf",
  "خط نستعليق نوتو عريض — NotoNastaliqUrdu-Bold.ttf",
  "خط نستعليق نوتو كلاسيكي — NotoNastaliqUrdu-Regular.ttf",
  "خط رقعة ديواني مدمج — ArefRuqaa-DiwaniStyle.ttf",
  // 2. الخطوط الكوفية والهندسية والمصحفية (Kufic & Geometric Calligraphy — 14 نمطاً)
  "خط كوفي هندسي عريض — ReemKufi-Bold.ttf",
  "خط كوفي هندسي متوسط — ReemKufi-Medium.ttf",
  "خط كوفي هندسي ناعم — ReemKufi-Regular.ttf",
  "خط كوفي زخرفي فني عريض — ReemKufiFun-Bold.ttf",
  "خط كوفي زخرفي ناعم — ReemKufiFun-Medium.ttf",
  "خط كوفي محفور بالحبر — ReemKufiInk-Regular.ttf",
  "خط كوفي كلاسيكي عريض — NotoKufiArabic-Bold.ttf",
  "خط كوفي ثقيل جداً للقص — NotoKufiArabic-Black.ttf",
  "خط كوفي هندسي رفيع — NotoKufiArabic-Light.ttf",
  "خط كوفام كوفي حديث عريض — Kufam-Bold.ttf",
  "خط كوفام كوفي ثقيل — Kufam-Black.ttf",
  "خط كوفام كوفي متوسط — Kufam-SemiBold.ttf",
  "خط كوفام كوفي مائل — Kufam-Italic.ttf",
  "خط قاهري كوفي مصحفي — Qahiri-Regular.ttf",
  // 3. خطوط الرسم اليدوي والتخطيط الحر (Hand-drawn, Brush & Freehand — 13 نمطاً)
  "خط رسم يدوي مرح عريض — Marhey-Bold.ttf",
  "خط رسم يدوي مرح ناعم — Marhey-Medium.ttf",
  "خط رسم يدوي ليمونادة عريض — Lemonada-Bold.ttf",
  "خط رسم يدوي ليمونادة متوسط — Lemonada-Medium.ttf",
  "خط رسم يدوي ليمونادة رفيع — Lemonada-Light.ttf",
  "خط تخطيط يدوي حر فايبز — Vibes-Regular.ttf",
  "خط كتابة يدوية بلاي بن عريض — PlaypenSansArabic-Bold.ttf",
  "خط كتابة يدوية بلاي بن متوسط — PlaypenSansArabic-Medium.ttf",
  "خط كتابة يدوية بلاي بن ناعم — PlaypenSansArabic-Regular.ttf",
  "خط بالو يدوي دائري ثقيل — BalooBhaijaan2-ExtraBold.ttf",
  "خط بالو يدوي دائري متوسط — BalooBhaijaan2-Medium.ttf",
  "خط هاندجيت رقمي مضلع عريض — Handjet-Bold.ttf",
  "خط هاندجيت رقمي مضلع ثقيل — Handjet-ExtraBold.ttf",
  // 4. الخطوط الزخرفية والإعلانية والملكية (Decorative, Display & Royal — 12 نمطاً)
  "خط زخرفي رقاص ديواني — Rakkas-Regular.ttf",
  "خط زخرفي لاليزار عريض — Lalezar-Regular.ttf",
  "خط فاطمي المسيري عريض — ElMessiri-Bold.ttf",
  "خط فاطمي المسيري ناعم — ElMessiri-Regular.ttf",
  "خط فاطمي المسيري مائل — ElMessiri-Italic.ttf",
  "خط زخرفي بلاكا ثلاثي — Blaka-Regular.ttf",
  "خط زخرفي بلاكا مفرغ — BlakaHollow-Regular.ttf",
  "خط زخرفي بلاكا حبر — BlakaInk-Regular.ttf",
  "خط إسكندرية الملكي الثقيل — Alexandria-Black.ttf",
  "خط إسكندرية العريض — Alexandria-Bold.ttf",
  "خط إسكندرية الناعم — Alexandria-Light.ttf",
  "خط زين الزخرفي الثقيل — Zain-ExtraBold.ttf",
  // 5. خطوط النسخ والثلث والمخطوطات التراثية (Naskh, Thuluth & Heritage — 14 نمطاً)
  "خط نسخ أميري ملكي عريض — Amiri-Bold.ttf",
  "خط نسخ أميري كلاسيكي — Amiri-Regular.ttf",
  "خط نسخ أميري مائل — Amiri-BoldItalic.ttf",
  "خط مصحف أميري قرآني — AmiriQuran-Regular.ttf",
  "خط ثلث شهرزاد عريض — ScheherazadeNew-Bold.ttf",
  "خط ثلث شهرزاد كلاسيكي — ScheherazadeNew-Regular.ttf",
  "خط فارسي ميرزا عريض — Mirza-Bold.ttf",
  "خط فارسي ميرزا ناعم — Mirza-Regular.ttf",
  "خط تراثي لطيف عريض — Lateef-Bold.ttf",
  "خط تراثي لطيف رفيع — Lateef-Light.ttf",
  "خط مخطوط القلمي التراثي — Alkalami-Regular.ttf",
  "خط مغاربي هرمتان عريض — Harmattan-Bold.ttf",
  "خط نسخ نوتو الرسمي عريض — NotoNaskhArabic-Bold.ttf",
  "خط مركزي تراثي عريض — MarkaziText-Bold.ttf",
  // 6. الخطوط العصرية والهندسية للقص بالليزر (Modern Laser Cut & Stencil — 14 نمطاً)
  "خط القاهرة العريض — Cairo-Bold.ttf",
  "خط القاهرة الثقيل للقص — Cairo-Black.ttf",
  "خط القاهرة الناعم — Cairo-Light.ttf",
  "خط القاهرة بلاي الهندسي — CairoPlay-Bold.ttf",
  "خط تشانغا الهندسي الثقيل — Changa-ExtraBold.ttf",
  "خط تشانغا الهندسي العريض — Changa-Bold.ttf",
  "خط تجول العصري الثقيل — Tajawal-Black.ttf",
  "خط تجول العصري العريض — Tajawal-Bold.ttf",
  "خط المراعي الهندسي الثقيل — Almarai-ExtraBold.ttf",
  "خط ريدكس الهندسي العريض — ReadexPro-Bold.ttf",
  "خط روبيك العريض للقص — Rubik-Black.ttf",
  "خط روبيك المائل — Rubik-BoldItalic.ttf",
  "خط مدى الصناعي الثقيل — Mada-Black.ttf",
  "خط آي بي إم العربي العريض — IBMPlexSansArabic-Bold.ttf",
  "خط وزيرستان الهندسي الثقيل — Vazirmatn-Black.ttf",
  "خط وزيرستان العريض — Vazirmatn-Bold.ttf",
  "خط زين العصري العريض — Zain-Bold.ttf",
  // 7. خطوط عربية حديثة وفنية وزخرفية إضافية (Additional Modern & Artistic Arabic Fonts — 20 نمطاً)
  "خط نوتو سانس عربي عريض — NotoSansArabic-Bold.ttf",
  "خط نوتو سانس عربي ثقيل للقص — NotoSansArabic-Black.ttf",
  "خط بيروتي عربي عصري عريض — Beiruti-Bold.ttf",
  "خط بيروتي عربي ثقيل — Beiruti-Black.ttf",
  "خط فسطاط هندسي عريض — Fustat-Bold.ttf",
  "خط فسطاط هندسي ثقيل — Fustat-ExtraBold.ttf",
  "خط جمهورية إعلاني ضخم — Jomhuria-Regular.ttf",
  "خط روودو خطاطي عربي عريض — Ruwudu-Bold.ttf",
  "خط روودو خطاطي عربي ناعم — Ruwudu-Regular.ttf",
  "خط أو آي منتفخ ثلاثي للقص — Oi-Regular.ttf",
  "خط روبيك فقاعات زخرفي (EN) — RubikBubbles-Regular.ttf",
  "خط روبيك ظل مرسوم (EN) — RubikDoodleShadow-Regular.ttf",
  "خط روبيك صخور قمرية (EN) — RubikMoonrocks-Regular.ttf",
  "خط روبيك غليتش رقمي (EN) — RubikGlitch-Regular.ttf",
  "خط روبيك فينيل مفرغ (EN) — RubikVinyl-Regular.ttf",
  "خط روبيك طلاء فني (EN) — RubikWetPaint-Regular.ttf",
  "خط روبيك جواهر (EN) — RubikGemstones-Regular.ttf",
  "خط روبيك خطوط محفورة (EN) — RubikLines-Regular.ttf",
  "خط روبيك عتيق متآكل (EN) — RubikDistressed-Regular.ttf",
  "خط روبيك محروق بالليزر (EN) — RubikBurned-Regular.ttf",
  // 8. خطوط الزفاف والتغريسات والمخطوطات الإنجليزية الفاخرة (Luxury Wedding Script & Calligraphy — 12 نمطاً)
  "خط زفاف فاخر غريت فايبز — GreatVibes-Regular.ttf",
  "خط تغريسات متصل أليكس برش — AlexBrush-Regular.ttf",
  "خط مخطوطة ملكية ألورا — Allura-Regular.ttf",
  "خط سكريبت كلاسيكي دانسينغ عريض — DancingScript-Bold.ttf",
  "خط سكريبت عريض باسيفيكو — Pacifico-Regular.ttf",
  "خط خطاطة فرنسية باريسيان — Parisienne-Regular.ttf",
  "خط توقيع رفيع ساكرامنتو — Sacramento-Regular.ttf",
  "خط برش متصل ساتيسفاي — Satisfy-Regular.ttf",
  "خط تغريسات عريض كاوشان سكريبت — KaushanScript-Regular.ttf",
  "خط سكريبت احتفالي لوبستر — Lobster-Regular.ttf",
  "خط خطاطي عريض كوكي — Cookie-Regular.ttf",
  "خط توقيع فني يلو تيل — Yellowtail-Regular.ttf",
  // 9. خطوط المونوغرام والأرقام الملكية والسيريف الفاخر (Luxury Serif, Monogram & Numbers — 10 أنماط)
  "خط ملكي كلاسيكي بلاي فير عريض — PlayfairDisplay-Bold.ttf",
  "خط ملكي مائل بلاي فير — PlayfairDisplay-Italic.ttf",
  "خط روماني منحوت سينزل عريض — Cinzel-Bold.ttf",
  "خط مونوغرام مزخرف سينزل ديكوريتيف — CinzelDecorative-Bold.ttf",
  "خط مجلات فاخر بودوني عريض — BodoniModa-Bold.ttf",
  "خط أرقام كلاسيكي أبريل فات فيس — AbrilFatface-Regular.ttf",
  "خط سيريف فاخر كورمورانت عريض — CormorantGaramond-Bold.ttf",
  "خط سلاب هندسي عريض ألفا سلاب — AlfaSlabOne-Regular.ttf",
  "خط يافطات أنيقة ييسيفا ون — YesevaOne-Regular.ttf",
  "خط حفر قوطي تراثي أونشال أنتيكوا — UncialAntiqua-Regular.ttf",
  // 10. خطوط الستنسل والليزر واللافتات العريضة (Laser Stencil, Signage & Bold Display — 8 أنماط)
  "خط ستنسل عسكري للقص بلاك أوبس — BlackOpsOne-Regular.ttf",
  "خط ستنسل هندسي أليرتا عريض — AllertaStencil-Regular.ttf",
  "خط لافتات وأرقام ضخم بيباس نوي — BebasNeue-Regular.ttf",
  "خط ليزر صناعي ثقيل أنتون — Anton-Regular.ttf",
  "خط تقني مستقبلي أوربيترون عريض — Orbitron-Bold.ttf",
  "خط هندسي جريء أوزوالد عريض — Oswald-Bold.ttf",
  "خط دائري مرح فريدوكا عريض — Fredoka-Bold.ttf",
  "خط ريترو بارز بانجرز — Bangers-Regular.ttf"
];

export const STICK_END_OPTIONS: string[] = [
  "نهاية مدببة للغرس (Pointed Spike)",
  "نهاية مستقيمة (Straight Flat)",
  "عادي بحافة دائرية (Standard Rounded)"
];

export const FONT_AUTO_SCALER_MODES: string[] = [
  "حماية تلقائية من الخروج (Auto-Clamp to Max)",
  "تكبير تلقائي لأقصى حجم مسموح (Auto-Maximize to Fit)"
];

export const ISLAMIC_PATTERN_OPTIONS: string[] = [
  "الأنماط الأربعة معاً (Patterns A + B + C + D) — FourPatternsShowcase",
  "فسيفساء بينروز والـ Girih العشرية المتشابكة (Penrose-Girih Tessellation) — IslamicTessellation",
  "زخرفة العقد الإسلامية المتشابكة (Islamic Knotwork) — KnotworkTiling",
  "زخرفة انفجار النجوم المركزية (Star-Burst Tessellation) — StarBurstTiling",
  "الخاتم الزهري المتداخل (Floral Khatam) — FloralKhatam",
  "نمط A: وردة الـ 12 مع خاتم سليمان المربع (Pattern A) — PatternA",
  "نمط B: وردة الـ 12 مع الأركان المتدرجة (Pattern B) — PatternB",
  "نمط C: شمسة الـ 16 المملوكية المتشابكة (Pattern C) — PatternC",
  "نمط D: شمسة الـ 12 السلطانية مع نجوم الأركان (Pattern D) — PatternD",
  "مشربية النجمة الثمانية والصليب المتشابكة — EightPointStar",
  "الزخرفة السداسية المعقدة المتصلة (GirihTile) — GirihTile",
  "خلية نحل سداسية متصلة (Honeycomb Jali) — HexagonalHoneycomb",
  "شبكة سداسيات ومثلثات متبادلة (Kagome Jali) — SixPointGeometricStar",
  "وردة إسلامية اثنا عشرية متشابكة — TwelvePointRosette",
  "تقاطع أندلسي موريسكي متصل — MoorishCross",
  "نجمة عشرية مملوكية متشابكة — TenPointMamlukStar",
  "مشربية جالي متشابكة — InterlacedJaliLattice",
  "شمسة سمرقندية 16 رأس متشابكة — SixteenPointShamsa",
  "نفس الرحمن — فسيفساء قصر الحمراء المتشابكة (Breath of the Compassionate) — BreathOfCompassionate"
];

export const CategoriesConfig: Record<string, CategoryDefinition> = {
  IslamicPatternsAndJali: {
    title: "الزخارف الإسلامية والمشربيات",
    icon: "fa-mosque",
    tools: {
      IslamicPatterns: {
        name: "لوحة الزخارف الإسلامية الشاملة (Patterns A / B / C / D & Jali)",
        engine: "AxisLab_IslamicPatternsEngine",
        params: [
          {
            id: "patternType",
            label: "نوع الزخرفة الإسلامية (الأنماط A/B/C/D والخاتم الزهري)",
            type: "select",
            options: ISLAMIC_PATTERN_OPTIONS,
            val: ISLAMIC_PATTERN_OPTIONS[1]
          },
          {
            id: "frameShape",
            label: "شكل الإطار الخارجي للوحة",
            type: "select",
            options: [
              "وجه فانوس مع ألسنة تجميع (Lantern Panel with Tabs)",
              "مستطيل كلاسيكي (Rectangle)",
              "قوس محراب مسجدي (Mihrab Arch)",
              "دائري (Circle)"
            ],
            val: "وجه فانوس مع ألسنة تجميع (Lantern Panel with Tabs)"
          },
          { id: "width", label: "عرض اللوح (مم)", type: "range", min: 80, max: 800, step: 10, val: 220 },
          { id: "height", label: "ارتفاع اللوح (مم)", type: "range", min: 80, max: 800, step: 10, val: 220 },
          { id: "size", label: "مقاس الوحدة / الخاتم الزهري (Unit Size مم)", type: "range", min: 24, max: 140, step: 2, val: 64 },
          { id: "patternDensity", label: "كثافة تكرار الشبكة (Pattern Density — الصفوف والأعمدة)", type: "range", min: 0.5, max: 2.5, step: 0.05, val: 1.0 },
          { id: "spacing", label: "سماكة الجسور بين الوحدات (Web Thickness مم)", type: "range", min: 0, max: 18, step: 0.2, val: 0 },
          { id: "unitWebThickness", label: "سماكة خط الوحدة الداخلية (Unit Web Thickness مم)", type: "range", min: 0, max: 16, step: 0.2, val: 0 },
          { id: "margin", label: "هامش الإطار الخشبي الآمن (Margin مم)", type: "range", min: 5, max: 40, step: 1, val: 12 },
          { id: "padding", label: "حاجز أمان ألسنة التجميع (Finger-Joint Safety Buffer مم)", type: "range", min: 0, max: 30, step: 0.5, val: 6 }
        ]
      },
      IslamicRosetteMedallion: {
        name: "سرة / ميدالية شمسة إسلامية (Rosette Medallion)",
        engine: "AxisLab_IslamicPatternsEngine",
        params: [
          { id: "diameter", label: "القطر الخارجي للميدالية (مم)", type: "range", min: 60, max: 500, step: 5, val: 220 },
          { id: "points", label: "عدد رؤوس الوردة الإسلامية", type: "range", min: 6, max: 24, step: 2, val: 12 },
          {
            id: "frameShape",
            label: "شكل الإطار الخارجي",
            type: "select",
            options: [
              "دائري (Circle)",
              "مثمن إسلامي (Octagon)",
              "مربع (Square)"
            ],
            val: "دائري (Circle)"
          },
          { id: "spacing", label: "سماكة الشبكة الخشبية (Web Thickness مم)", type: "range", min: 0, max: 14, step: 0.2, val: 0 },
          { id: "margin", label: "عرض الإطار الخارجي (مم)", type: "range", min: 5, max: 35, step: 1, val: 12 },
          { id: "addHole", label: "إضافة ثقب تعليق علوي", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      IslamicArchMihrab: {
        name: "محراب مشربية إسلامي مفرغ (Mihrab Arch)",
        engine: "AxisLab_IslamicPatternsEngine",
        params: [
          {
            id: "patternType",
            label: "نوع الشبكة الزخرفية الداخلية",
            type: "select",
            options: ISLAMIC_PATTERN_OPTIONS,
            val: ISLAMIC_PATTERN_OPTIONS[1]
          },
          { id: "width", label: "عرض المحراب (مم)", type: "range", min: 100, max: 600, step: 10, val: 240 },
          { id: "height", label: "ارتفاع المحراب (مم)", type: "range", min: 140, max: 800, step: 10, val: 360 },
          { id: "size", label: "مقاس الوحدة / النجمة (Unit Size مم)", type: "range", min: 24, max: 120, step: 2, val: 56 },
          { id: "patternDensity", label: "كثافة تكرار الشبكة (Pattern Density — الصفوف والأعمدة)", type: "range", min: 0.5, max: 2.5, step: 0.05, val: 1.0 },
          { id: "spacing", label: "سماكة الجسور بين الوحدات (Web Thickness مم)", type: "range", min: 0, max: 18, step: 0.2, val: 0 },
          { id: "unitWebThickness", label: "سماكة خط الوحدة الداخلية (Unit Web Thickness مم)", type: "range", min: 0, max: 16, step: 0.2, val: 0 },
          { id: "margin", label: "سماكة إطار المحراب (Margin مم)", type: "range", min: 8, max: 35, step: 1, val: 14 }
        ]
      },
      MuqarnasStarTile: {
        name: "بلاطة مقرنصات ونجمة ثمانية (Muqarnas Star Tile)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "tileSize", label: "مقاس البلاطة المربعة (مم)", type: "range", min: 80, max: 420, step: 5, val: 180 },
          { id: "starPoints", label: "عدد رؤوس النجمة الهندسية", type: "range", min: 6, max: 16, step: 1, val: 8 },
          { id: "rings", label: "عدد حلقات النجوم المتداخلة", type: "range", min: 1, max: 4, step: 1, val: 2 },
          { id: "frameWidth", label: "عرض الإطار الخارجي (مم)", type: "range", min: 6, max: 35, step: 1, val: 14 },
          { id: "mountingHoles", label: "ثقوب تثبيت بالزوايا", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      KhatamHexLatticePanel: {
        name: "لوحة خاتم سداسية مشبّكة (Khatam Hex Lattice)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "outerRadius", label: "نصف قطر اللوحة السداسية (مم)", type: "range", min: 60, max: 300, step: 5, val: 120 },
          { id: "cellRadius", label: "حجم نجمة الخاتم الداخلية (مم)", type: "range", min: 16, max: 55, step: 2, val: 28 },
          { id: "borderWidth", label: "عرض الإطار الخارجي (مم)", type: "range", min: 6, max: 30, step: 1, val: 12 },
          { id: "scoreInlay", label: "إضافة نقش تعليم سداسي حول النجوم", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      }
    }
  },

  NamesAndToppers: {
    title: "الأسماء والتغريسات",
    icon: "fa-font",
    tools: {
      ClassicTopper: {
        name: "تغريسة اسم كلاسيكية",
        engine: "AxisLab_OffsetEngine",
        params: [
          { id: "text", label: "الاسم أو العبارة", type: "text", val: "مبروك التخرج" },
          { id: "font", label: "نوع ونمط الخط (131 نمط: رقعة / كوفي / زخرفي / زفاف / ستنسل)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[0] },
          { id: "fontSize", label: "مقاس الخط (مم)", type: "range", min: 15, max: 160, step: 1, val: 42 },
          { id: "wordSpacing", label: "تباعد الكلمات لمنع التداخل (مم)", type: "range", min: 0, max: 25, step: 0.5, val: 4 },
          { id: "autoScaleFont", label: "موازن مقاس الخط الذكي (Font Auto-Scaler)", type: "select", options: FONT_AUTO_SCALER_MODES, val: FONT_AUTO_SCALER_MODES[0] },
          { id: "shapeType", label: "شكل إطار التغريسة", type: "select", options: ["بيضاوي (Oval)", "دائري (Circle)", "مستطيل ناعم (Rounded Rect)", "سداسي (Hexagon)", "أوفسيت حر حول الاسم (Text Contour)"], val: "بيضاوي (Oval)" },
          { id: "shapeWidth", label: "عرض الشكل (مم)", type: "range", min: 60, max: 380, step: 5, val: 180 },
          { id: "shapeHeight", label: "ارتفاع الشكل (مم)", type: "range", min: 40, max: 320, step: 5, val: 95 },
          { id: "offset", label: "سماكة الأوفسيت / الإطار (مم)", type: "range", min: 2, max: 25, step: 0.5, val: 7 },
          { id: "addStick", label: "إضافة عمود تغريسة مدمج", type: "select", options: ["نعم", "لا"], val: "نعم" },
          { id: "stickEndType", label: "شكل نهاية العمود (عادي / مستقيم / مدبب)", type: "select", options: STICK_END_OPTIONS, val: STICK_END_OPTIONS[0] },
          { id: "stickLength", label: "طول العمود بالأرقام (مم)", type: "number", min: 15, max: 300, step: 1, val: 95 },
          { id: "stickWidth", label: "عرض العمود بالأرقام (مم)", type: "number", min: 2, max: 40, step: 0.5, val: 7 },
          { id: "textMode", label: "نمط اتصال الأحرف والحفر", type: "select", options: ["حفر ليزر متصل (Welded Engrave)", "مسار قص متصل (Welded Cut)", "إطار مفرغ متصل (Hollow Bridge)"], val: "مسار قص متصل (Welded Cut)" }
        ]
      },
      HoopTopper: {
        name: "اسم داخل طوق (Hoop)",
        engine: "AxisLab_HoopEngine",
        params: [
          { id: "text", label: "الاسم داخل الطوق", type: "text", val: "أكسيس لاب" },
          { id: "font", label: "نوع ونمط الخط (131 نمط: رقعة / كوفي / زخرفي / زفاف / ستنسل)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[3] },
          { id: "fontSize", label: "مقاس الخط (مم)", type: "range", min: 20, max: 160, step: 1, val: 48 },
          { id: "wordSpacing", label: "تباعد الكلمات لمنع التداخل (مم)", type: "range", min: 0, max: 25, step: 0.5, val: 4 },
          { id: "autoScaleFont", label: "موازن مقاس الخط الذكي (Font Auto-Scaler)", type: "select", options: FONT_AUTO_SCALER_MODES, val: FONT_AUTO_SCALER_MODES[0] },
          { id: "hoopDiameter", label: "قطر الطوق الخارجي (مم)", type: "range", min: 100, max: 400, step: 5, val: 220 },
          { id: "hoopThickness", label: "سماكة إطار الطوق (مم)", type: "range", min: 5, max: 30, step: 1, val: 12 },
          { id: "offset", label: "أوفسيت النص المدمج (مم)", type: "range", min: 1, max: 12, step: 0.5, val: 4 },
          { id: "addStick", label: "إضافة عمود تغريسة سفلي", type: "select", options: ["نعم", "لا"], val: "نعم" },
          { id: "stickEndType", label: "شكل نهاية العمود (عادي / مستقيم / مدبب)", type: "select", options: STICK_END_OPTIONS, val: STICK_END_OPTIONS[0] },
          { id: "stickLength", label: "طول العمود بالأرقام (مم)", type: "number", min: 15, max: 300, step: 1, val: 85 },
          { id: "stickWidth", label: "عرض العمود بالأرقام (مم)", type: "number", min: 2, max: 40, step: 0.5, val: 7 }
        ]
      },
      DynamicNameTag: {
        name: "تعليقة / تغريسة اسم ديناميكية (Dynamic Tag)",
        engine: "AxisLab_DynamicProductionEngine",
        params: [
          { id: "text", label: "النص العربي أو الإنجليزي", type: "text", val: "رمضان كريم" },
          { id: "font", label: "نوع ونمط الخط (131 نمط: رقعة / كوفي / زخرفي / زفاف / ستنسل)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[11] },
          { id: "fontSize", label: "حجم الخط (مم)", type: "range", min: 15, max: 150, step: 1, val: 38 },
          { id: "wordSpacing", label: "تباعد الكلمات لمنع التداخل (مم)", type: "range", min: 0, max: 25, step: 0.5, val: 4 },
          { id: "autoScaleFont", label: "موازن مقاس الخط الذكي (Font Auto-Scaler)", type: "select", options: FONT_AUTO_SCALER_MODES, val: FONT_AUTO_SCALER_MODES[0] },
          { id: "shapeType", label: "شكل الإطار الخارجي", type: "select", options: ["circle", "oval", "rectangle", "roundRect", "أوفسيت حر حول الاسم (Text Contour)", "none"], val: "circle" },
          { id: "width", label: "عرض الإطار (مم)", type: "range", min: 40, max: 350, step: 5, val: 150 },
          { id: "height", label: "ارتفاع الإطار (مم)", type: "range", min: 40, max: 350, step: 5, val: 150 },
          { id: "offset", label: "سماكة الأوفسيت حول الاسم (مم)", type: "range", min: 2, max: 25, step: 0.5, val: 7 },
          { id: "holeRadius", label: "نصف قطر ثقب التعليقة (مم)", type: "range", min: 0, max: 15, step: 0.5, val: 3.5 },
          { id: "textLayer", label: "طبقة النص (Layer)", type: "select", options: ["ENGRAVE", "SCORE", "CUT"], val: "ENGRAVE" },
          { id: "shapeLayer", label: "طبقة الإطار (Layer)", type: "select", options: ["CUT", "SCORE"], val: "CUT" },
          { id: "addStick", label: "دمج عمود تغريسة سفلي", type: "select", options: ["نعم", "لا"], val: "نعم" },
          { id: "stickEndType", label: "شكل نهاية العمود (عادي / مستقيم / مدبب)", type: "select", options: STICK_END_OPTIONS, val: STICK_END_OPTIONS[0] },
          { id: "stickLength", label: "طول العمود بالأرقام (مم)", type: "number", min: 15, max: 300, step: 1, val: 75 },
          { id: "stickWidth", label: "عرض العمود بالأرقام (مم)", type: "number", min: 2, max: 40, step: 0.5, val: 6 }
        ]
      },
      DoubleLineCakeTopper: {
        name: "تغريسة كيك سطرين مزدوجة بزخرفة تاج (Dual-Line Cake Topper)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "line1", label: "السطر العلوي (المناسبة)", type: "text", val: "عيد ميلاد سعيد" },
          { id: "line2", label: "السطر السفلي (الاسم الرئيسي)", type: "text", val: "سارة" },
          { id: "font", label: "نوع ونمط الخط (131 خط عربي وإنجليزي)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[0] },
          { id: "fontSize1", label: "حجم خط السطر العلوي (مم)", type: "range", min: 14, max: 80, step: 1, val: 30 },
          { id: "fontSize2", label: "حجم خط الاسم الرئيسي (مم)", type: "range", min: 18, max: 110, step: 1, val: 44 },
          { id: "lineGap", label: "المسافة بين السطرين (مم)", type: "range", min: 2, max: 35, step: 1, val: 12 },
          { id: "offset", label: "سماكة الأوفسيت الخارجي (مم)", type: "range", min: 3, max: 20, step: 0.5, val: 8 },
          { id: "wordSpacing", label: "تباعد الكلمات (مم)", type: "range", min: 0.5, max: 16, step: 0.5, val: 3.5 },
          {
            id: "crownAccent",
            label: "زخرفة القمة العلوية",
            type: "select",
            options: [
              "تاج ملكي (Royal Crown)",
              "قلبين متعانقين (Twin Hearts)",
              "هلال ونجمة (Crescent & Star)",
              "نجوم ثلاثية (Triple Stars)",
              "بدون زخرفة (None)"
            ],
            val: "تاج ملكي (Royal Crown)"
          },
          {
            id: "stickCount",
            label: "نظام أعمدة الغرس",
            type: "select",
            options: ["عمود واحد مركزي (Single Stick)", "عمودين للتوازن للكيك الكبير (Dual Sticks)"],
            val: "عمودين للتوازن للكيك الكبير (Dual Sticks)"
          },
          { id: "stickEndType", label: "شكل نهاية العمود", type: "select", options: STICK_END_OPTIONS, val: STICK_END_OPTIONS[2] },
          { id: "stickLength", label: "طول العمود (مم)", type: "number", min: 25, max: 220, step: 1, val: 90 },
          { id: "stickWidth", label: "عرض العمود (مم)", type: "number", min: 3, max: 20, step: 0.5, val: 6.5 }
        ]
      },
      CrownBadgeTopper: {
        name: "تغريسة تاج ملكي / درع / قلب / فراشة بالاسم (Crown & Crest Topper)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "text", label: "الاسم الرئيسي", type: "text", val: "الأميرة ليان" },
          { id: "subText", label: "التاريخ أو العبارة الفرعية (اختياري)", type: "text", val: "2026" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[3] },
          { id: "fontSize", label: "حجم الخط (مم)", type: "range", min: 14, max: 85, step: 1, val: 34 },
          {
            id: "crestShape",
            label: "شكل التغريسة الأساسي",
            type: "select",
            options: [
              "تاج ملكي (Royal Crown)",
              "درع شعار فاخر (Royal Shield)",
              "قلب رومانسي (Romantic Heart)",
              "فراشة مزخرفة (Butterfly Crest)"
            ],
            val: "تاج ملكي (Royal Crown)"
          },
          { id: "width", label: "العرض الكلي (مم)", type: "range", min: 85, max: 280, step: 5, val: 165 },
          { id: "height", label: "الارتفاع الكلي (مم)", type: "range", min: 70, max: 240, step: 5, val: 135 },
          { id: "crownPoints", label: "عدد رؤوس التاج (3-7)", type: "range", min: 3, max: 7, step: 1, val: 5 },
          { id: "addStick", label: "إضافة عمود تغريسة", type: "select", options: ["نعم", "لا"], val: "نعم" },
          { id: "stickEndType", label: "شكل نهاية العمود", type: "select", options: STICK_END_OPTIONS, val: STICK_END_OPTIONS[2] },
          { id: "stickLength", label: "طول العمود (مم)", type: "number", min: 20, max: 220, step: 1, val: 85 },
          { id: "stickWidth", label: "عرض العمود (مم)", type: "number", min: 3, max: 20, step: 0.5, val: 6.5 }
        ]
      },
      WreathFloralTopper: {
        name: "تغريسة إكليل أوراق وزهور بالاسم (Botanical Wreath Topper)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "text", label: "الاسم داخل الإكليل", type: "text", val: "أحمد & سارة" },
          { id: "subText", label: "تاريخ المناسبة أو عبارة سفلية", type: "text", val: "1447" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[1] },
          { id: "fontSize", label: "حجم الخط (مم)", type: "range", min: 14, max: 90, step: 1, val: 36 },
          { id: "wreathDiameter", label: "قطر الإكليل الخارجي (مم)", type: "range", min: 100, max: 320, step: 5, val: 185 },
          { id: "ringThickness", label: "سماكة حلقة الإكليل (مم)", type: "range", min: 4, max: 20, step: 0.5, val: 9 },
          {
            id: "leafStyle",
            label: "نمط الأوراق والزخارف المحيطة",
            type: "select",
            options: [
              "أوراق زيتون (Olive Leaves)",
              "بتلات زهور ناعمة (Floral Petals)",
              "نجوم احتفالية (Stars Wreath)",
              "قلوب صغيرة (Hearts Wreath)"
            ],
            val: "أوراق زيتون (Olive Leaves)"
          },
          { id: "leafPairs", label: "عدد أزواج الأوراق (6-16)", type: "range", min: 6, max: 16, step: 1, val: 10 },
          { id: "addStick", label: "إضافة عمود تغريسة مدمج", type: "select", options: ["نعم", "لا"], val: "نعم" },
          { id: "stickEndType", label: "شكل نهاية العمود", type: "select", options: STICK_END_OPTIONS, val: STICK_END_OPTIONS[2] },
          { id: "stickLength", label: "طول العمود (مم)", type: "number", min: 20, max: 220, step: 1, val: 85 },
          { id: "stickWidth", label: "عرض العمود (مم)", type: "number", min: 3, max: 20, step: 0.5, val: 6.5 }
        ]
      },
      NumberAgeTopper: {
        name: "تغريسة رقم عمر / سنة تخرج مع شريط اسم (Age & Year Milestone Topper)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "numberText", label: "الرقم أو السنة (مثلاً 2026 / 25 / 1)", type: "text", val: "2026" },
          { id: "nameText", label: "الاسم أو عبارة الاحتفال", type: "text", val: "مبروك التخرج" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[0] },
          { id: "numberHeight", label: "ارتفاع الرقم الرئيسي (مم)", type: "range", min: 36, max: 130, step: 2, val: 68 },
          { id: "nameFontSize", label: "حجم خط الاسم (مم)", type: "range", min: 14, max: 65, step: 1, val: 28 },
          {
            id: "accentStyle",
            label: "أيقونة المناسبة العلوية",
            type: "select",
            options: [
              "تاج مائل (Tilted Crown)",
              "قبعة تخرج (Graduation Cap)",
              "بالونات عيد ميلاد (Balloons)",
              "نجوم احتفالية (Stars)",
              "بدون أيقونة (None)"
            ],
            val: "قبعة تخرج (Graduation Cap)"
          },
          { id: "offset", label: "سماكة الأوفسيت المحيط (مم)", type: "range", min: 3, max: 18, step: 0.5, val: 7 },
          { id: "addStick", label: "إضافة عمود تغريسة", type: "select", options: ["نعم", "لا"], val: "نعم" },
          { id: "stickEndType", label: "شكل نهاية العمود", type: "select", options: STICK_END_OPTIONS, val: STICK_END_OPTIONS[2] },
          { id: "stickLength", label: "طول العمود (مم)", type: "number", min: 25, max: 220, step: 1, val: 90 },
          { id: "stickWidth", label: "عرض العمود (مم)", type: "number", min: 3, max: 20, step: 0.5, val: 7 }
        ]
      },
      CupcakePickSet: {
        name: "طقم تغريسات كب كيك ميني جماعي (Batch Cupcake Pick Set)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "text", label: "النص القصير أو الحرف داخل التغريسة", type: "text", val: "عيد سعيد" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[0] },
          {
            id: "pickShape",
            label: "شكل رأس تغريسة الكب كيك",
            type: "select",
            options: [
              "قلب (Heart)",
              "نجمة (Star)",
              "تاج ملكي (Crown)",
              "هلال (Crescent)",
              "سحابة (Cloud)",
              "وردة مموجة (Scallop)",
              "سداسي (Hexagon)",
              "دائرة (Circle)"
            ],
            val: "قلب (Heart)"
          },
          { id: "pickSize", label: "مقاس رأس التغريسة (مم)", type: "range", min: 28, max: 85, step: 2, val: 46 },
          { id: "columns", label: "عدد الأعمدة في اللوح (1-6)", type: "range", min: 1, max: 6, step: 1, val: 4 },
          { id: "rows", label: "عدد الصفوف في اللوح (1-4)", type: "range", min: 1, max: 4, step: 1, val: 2 },
          { id: "spacing", label: "المسافة البينية بين القطع (مم)", type: "range", min: 3, max: 20, step: 1, val: 6 },
          { id: "textLayer", label: "طبقة النص (حفر / تعليم / قص)", type: "select", options: ["ENGRAVE", "SCORE", "CUT"], val: "ENGRAVE" },
          { id: "stickEndType", label: "شكل نهاية العمود", type: "select", options: STICK_END_OPTIONS, val: STICK_END_OPTIONS[2] },
          { id: "stickLength", label: "طول العمود (مم)", type: "number", min: 25, max: 120, step: 1, val: 48 },
          { id: "stickWidth", label: "عرض العمود (مم)", type: "number", min: 2.5, max: 12, step: 0.5, val: 4.5 }
        ]
      },
      CrescentMoonTopper: {
        name: "تغريسة هلال ونجمة مع اسم (Crescent Moon Topper)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "text", label: "النص العربي أو الإنجليزي", type: "text", val: "رمضان كريم" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[0] },
          { id: "diameter", label: "قطر الهلال (مم)", type: "range", min: 80, max: 260, step: 5, val: 150 },
          { id: "fontSize", label: "حجم الخط (مم)", type: "range", min: 12, max: 36, step: 1, val: 20 },
          { id: "stickLength", label: "طول العمود (مم)", type: "range", min: 30, max: 130, step: 5, val: 70 },
          { id: "stickWidth", label: "عرض العمود (مم)", type: "range", min: 4, max: 14, step: 0.5, val: 7 }
        ]
      },
      HeartBalloonsTopper: {
        name: "تغريسة قلب وبالونات احتفالية (Heart & Balloons)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "text", label: "النص المنقوش داخل القلب", type: "text", val: "ألف مبروك" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[3] },
          { id: "width", label: "عرض القلب (مم)", type: "range", min: 90, max: 260, step: 5, val: 150 },
          { id: "fontSize", label: "حجم الخط (مم)", type: "range", min: 12, max: 34, step: 1, val: 18 },
          { id: "stickLength", label: "طول العمود (مم)", type: "range", min: 30, max: 130, step: 5, val: 70 },
          { id: "stickWidth", label: "عرض العمود (مم)", type: "range", min: 4, max: 14, step: 0.5, val: 7 }
        ]
      },
      GraduationCapTopper: {
        name: "تغريسة قبعة تخرج وعام (Graduation Cap Topper)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "yearText", label: "سنة التخرج", type: "text", val: "2026" },
          { id: "nameText", label: "عبارة التخرج / الاسم", type: "text", val: "مبروك التخرج" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[11] },
          { id: "width", label: "عرض القبعة (مم)", type: "range", min: 100, max: 280, step: 5, val: 170 },
          { id: "stickLength", label: "طول العمود (مم)", type: "range", min: 30, max: 130, step: 5, val: 70 },
          { id: "stickWidth", label: "عرض العمود (مم)", type: "range", min: 5, max: 14, step: 0.5, val: 8 }
        ]
      }
    }
  },

  BoxesAndEnclosures: {
    title: "الصناديق والعلب والتفريد",
    icon: "fa-box",
    tools: {
      FingerJointBox: {
        name: "صندوق تعشيق أصابع تلقائي (Auto Comb Finger-Joint Box)",
        engine: "AxisLab_BoxMakerEngine",
        params: [
          { id: "width", label: "العرض X (مم)", type: "range", min: 40, max: 400, step: 5, val: 150 },
          { id: "depth", label: "العمق Y (مم)", type: "range", min: 40, max: 400, step: 5, val: 100 },
          { id: "height", label: "الارتفاع Z (مم)", type: "range", min: 30, max: 300, step: 5, val: 80 },
          { id: "thickness", label: "سماكة المادة (1-10 مم)", type: "range", min: 1, max: 10, step: 0.1, val: 3 },
          {
            id: "fingerMode",
            label: "نظام حساب أصابع التعشيق (Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)",
              "عرض سن مخصص (Manual Tab Width)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          },
          { id: "tabWidth", label: "عرض السن المخصص (عند النمط اليدوي - مم)", type: "range", min: 6, max: 40, step: 1, val: 15 },
          { id: "kerf", label: "عرض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.6, step: 0.01, val: 0.15 },
          {
            id: "fitTolerance",
            label: "درجة إحكام تعشيق الزوايا (Joint Fit)",
            type: "select",
            options: [
              "تثبيت محكم بالضغط (Press Fit)",
              "تثبيت قياسي بالغراء (Snug Fit)",
              "خلوص تجميع سهل (Easy Fit)",
              "تخصيص دقيق للخلوص والكيرف (Custom Tolerance)"
            ],
            val: "تثبيت محكم بالضغط (Press Fit)"
          },
          { id: "jointClearance", label: "خلوص أصابع التعشيق الإضافي (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض شعاع الليزر (Kerf Compensation %)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          { id: "fingerDepthAllowance", label: "تفاوت عمق ألسنة التعشيق (Tab Depth Tolerance مم)", type: "range", min: -0.25, max: 0.35, step: 0.02, val: 0 },
          {
            id: "dimensionMode",
            label: "مرجع الأبعاد (Dimension Reference)",
            type: "select",
            options: [
              "أبعاد خارجية (Outer Dimensions)",
              "أبعاد داخلية (Inner Dimensions)"
            ],
            val: "أبعاد خارجية (Outer Dimensions)"
          },
          { id: "isClosed", label: "نوع الصندوق", type: "select", options: ["مغلق (6 أوجه)", "مفتوح (5 أوجه)"], val: "مغلق (6 أوجه)" },
          {
            id: "frontWindowStyle",
            label: "تفصيل نافذة عرض (Display Window)",
            type: "select",
            options: [
              "بدون نافذة (None)",
              "نافذة مستطيلة بزوايا ناعمة (Front Rounded Window)",
              "نافذة مقوسة على الواجهة (Front Arch Window)",
              "نافذة دائرية على الواجهة (Front Circular Porthole)",
              "نافذة عرض علوية في الغطاء (Top Lid Window)"
            ],
            val: "بدون نافذة (None)"
          },
          { id: "windowMargin", label: "عرض إطار النافذة (Window Frame Margin مم)", type: "range", min: 10, max: 40, step: 1, val: 16 },
          {
            id: "sideHandles",
            label: "تفصيل مقابض حمل جانبية (Side Carry Handles)",
            type: "select",
            options: [
              "بدون مقابض (None)",
              "مقابض تعشيق بأصابع مدمجة (Finger-Jointed Cutout Handles)",
              "مقابض يد بيضاوية مريحة (Ergonomic Pill Grips)",
              "مقابض حمل مستطيلة ناعمة (Rounded Slot Handles)"
            ],
            val: "بدون مقابض (None)"
          },
          {
            id: "handlePlacement",
            label: "موضع المقابض (Handle Walls)",
            type: "select",
            options: [
              "الجوانب (Left & Right)",
              "الأمام والخلف (Front & Back)",
              "الجهات الأربع (All 4 Walls)"
            ],
            val: "الجوانب (Left & Right)"
          },
          { id: "handleWidth", label: "عرض فتحة المقبض (Handle Width مم)", type: "range", min: 28, max: 140, step: 2, val: 64 },
          { id: "handleHeight", label: "ارتفاع فتحة المقبض (Handle Height مم)", type: "range", min: 14, max: 48, step: 1, val: 22 },
          { id: "handleCornerRadius", label: "نصف قطر زوايا المقبض (Handle Radius مم)", type: "range", min: 0, max: 20, step: 1, val: 6 },
          { id: "handleTopOffset", label: "بُعد المقبض عن الحافة العلوية (Top Offset مم)", type: "range", min: 10, max: 60, step: 1, val: 16 },
          { id: "handlePocketDepth", label: "عمق جيب المقبض المتعشق (Handle Pocket Depth مم)", type: "range", min: 8, max: 45, step: 1, val: 18 },
          { id: "handleFingerCount", label: "عدد أصابع تعشيق المقبض (Handle Finger Tabs)", type: "range", min: 3, max: 9, step: 2, val: 3 },
          {
            id: "ventilationPattern",
            label: "تفصيل فتحات التهوية والكابلات (Vents & Cable Grommet)",
            type: "select",
            options: [
              "بدون فتحات تهوية (None)",
              "فتحات تهوية جانبية أفقية (Side Louver Vents)",
              "شبكة تهوية دائرية خلفية (Rear Radial Vent Grid)",
              "فتحة كابل دائرية خلفية (Rear Cable Grommet)"
            ],
            val: "بدون فتحات تهوية (None)"
          },
          { id: "partitionGridCols", label: "شبكة التقسيمات الداخلية — عدد الأعمدة X (Grid Columns)", type: "range", min: 1, max: 6, step: 1, val: 1 },
          { id: "partitionGridRows", label: "شبكة التقسيمات الداخلية — عدد الصفوف Y (Grid Rows)", type: "range", min: 1, max: 6, step: 1, val: 1 },
          {
            id: "partitionJoineryMode",
            label: "نمط تعشيق الفواصل الداخلية (Partition Joinery)",
            type: "select",
            options: [
              "تعشيق أصابع كامل بالجدران والقاعدة (Interlocking Finger Joints)",
              "تعشيق أصابع بالجدران فقط (Wall Tabs + Flat Base)",
              "شبكة متعشقة قابلة للفك بدون ثقوب جدارية (Removable Drop-In Grid)"
            ],
            val: "تعشيق أصابع كامل بالجدران والقاعدة (Interlocking Finger Joints)"
          },
          { id: "partitionHeightPercent", label: "ارتفاع الفواصل الداخلية (% من العمق الداخلي)", type: "range", min: 35, max: 100, step: 5, val: 100 },
          { id: "partitionFingerCount", label: "عدد أصابع تعشيق طرف كل فاصل (Divider End Tabs)", type: "range", min: 1, max: 5, step: 1, val: 2 },
          { id: "partitionSlotClearance", label: "خلوص شقوق تقاطع الفواصل (Slot Clearance مم)", type: "range", min: -0.15, max: 0.35, step: 0.02, val: 0.04 },
          {
            id: "partitionFingerScoop",
            label: "فتحة أصبع علوية في الخانات (Top Finger Scoop)",
            type: "select",
            options: [
              "بدون فتحة (None)",
              "مفعّل — فتحة نصف دائرية لسهولة الالتقاط (Enabled)"
            ],
            val: "بدون فتحة (None)"
          },
          {
            id: "sideWallPegLocks",
            label: "أقفال وتدية جانبية بدون أدوات (Side-Wall Peg Locks)",
            type: "select",
            options: [
              "بدون أقفال وتدية (None)",
              "قفل وتدي مركزي — 1 لكل زاوية (1 Peg/Corner)",
              "أقفال وتدية مزدوجة — 2 لكل زاوية (2 Pegs/Corner)",
              "قفل وتدي لكل إصبع جانبي (All Vertical Tabs)"
            ],
            val: "بدون أقفال وتدية (None)"
          },
          {
            id: "pegLockStyle",
            label: "شكل وتد القفل الميكانيكي (Locking Peg Profile)",
            type: "select",
            options: [
              "وتد إسفيني مخروطي (Tapered Wedge Key)",
              "وتد T مزدوج الكتف (T-Head Captive Pin)",
              "وتد قفل مشقوق مرن (Flex Snap-Retention Peg)"
            ],
            val: "وتد إسفيني مخروطي (Tapered Wedge Key)"
          },
          { id: "pegProtrusionMm", label: "بروز اللسان الممتد للقفل (Tenon Protrusion مم)", type: "range", min: 4, max: 14, step: 0.5, val: 6.5 },
          { id: "pegClearance", label: "خلوص فتحة وتد القفل (Peg Slot Clearance مم)", type: "range", min: -0.15, max: 0.30, step: 0.02, val: 0.04 },
          { id: "pegSpareCount", label: "عدد الأوتاد الاحتياطية على اللوح (Spare Pegs)", type: "range", min: 0, max: 4, step: 1, val: 2 },
          {
            id: "hingeType",
            label: "نوع مفصلة الغطاء البارامترية (Lid Hinge Generator)",
            type: "select",
            options: [
              "بدون مفصلة (Standard Lid)",
              "مفصلة حية مرنة بالليزر (Parametric Living Hinge)",
              "مفصلة محور ومسمار متعشقة (Parametric Pin Hinge)"
            ],
            val: "بدون مفصلة (Standard Lid)"
          },
          {
            id: "livingHingePattern",
            label: "نمط شقوق المفصلة الحية (Living Hinge Pattern)",
            type: "select",
            options: [
              "شقوق متدرجة كلاسيكية (Staggered Lattice)",
              "موجة مرنة ناعمة (Serpentine S-Wave)",
              "شبكة معينية عالية المرونة (Diamond Kerf Mesh)",
              "شقوق مزدوجة منخفضة الإجهاد (Double Relief)"
            ],
            val: "شقوق متدرجة كلاسيكية (Staggered Lattice)"
          },
          { id: "hingeBendRadiusMm", label: "نصف قطر انحناء المفصلة الحية (Bend Radius مم)", type: "range", min: 6, max: 24, step: 0.5, val: 10 },
          { id: "hingeKerfPitchMm", label: "تباعد صفوف شقوق الانحناء (Kerf Pitch مم)", type: "range", min: 1.5, max: 4.0, step: 0.1, val: 2.2 },
          { id: "hingeBridgeMm", label: "عرض جسور اللي المرنة (Torsion Bridge مم)", type: "range", min: 2.0, max: 7.0, step: 0.2, val: 3.0 },
          {
            id: "pinHingeStyle",
            label: "تصميم مفصلة المسمار (Pin Hinge Style)",
            type: "select",
            options: [
              "مفصلة برميلية متعشقة خلفية (Multi-Knuckle Barrel)",
              "مفصلة أذن جانبية مدمجة (Integrated Side Ears)",
              "مفصلة مخفية داخلية (Internal Recessed Hinge)"
            ],
            val: "مفصلة برميلية متعشقة خلفية (Multi-Knuckle Barrel)"
          },
          { id: "pinHingeCount", label: "عدد مفصلات المسمار الخلفية (Pin Hinge Count)", type: "range", min: 2, max: 4, step: 1, val: 2 },
          { id: "pinDiameterMm", label: "قطر مسمار المحور (Pivot Pin Ø مم)", type: "range", min: 2.0, max: 7.0, step: 0.2, val: 3.0 },
          { id: "pinClearanceMm", label: "خلوص دوران محور المفصلة (Pin Clearance مم)", type: "range", min: 0.0, max: 0.4, step: 0.02, val: 0.14 },
          {
            id: "lidThumbNotch",
            label: "فتحة رفع الغطاء بالإصبع (Front Thumb Lift Notch)",
            type: "select",
            options: [
              "مفعّل — فتحة رفع مريحة (Enabled)",
              "بدون فتحة (None)"
            ],
            val: "مفعّل — فتحة رفع مريحة (Enabled)"
          },
          {
            id: "engraveDecoration",
            label: "تفصيل إطار حفر زخرفي (Score Frame Decoration)",
            type: "select",
            options: [
              "بدون إطار حفر (None)",
              "إطار مزدوج كلاسيكي (Classic Double Border)",
              "زوايا هندسية مزخرفة (Corner Accent Filigree)"
            ],
            val: "بدون إطار حفر (None)"
          }
        ]
      },
      PartitionGridBox: {
        name: "صندوق شبكي بتقسيمات وفواصل متعشقة تلقائياً (Auto Partition Grid Box)",
        engine: "AxisLab_VectorBoxEngine",
        params: [
          { id: "width", label: "عرض الصندوق X (مم)", type: "range", min: 80, max: 450, step: 5, val: 220 },
          { id: "depth", label: "عمق الصندوق Y (مم)", type: "range", min: 70, max: 400, step: 5, val: 160 },
          { id: "height", label: "ارتفاع الصندوق Z (مم)", type: "range", min: 30, max: 220, step: 5, val: 75 },
          { id: "thickness", label: "سماكة المادة (1-10 مم)", type: "range", min: 1.5, max: 10, step: 0.1, val: 3 },
          { id: "partitionGridCols", label: "عدد خانات الأعمدة X (Grid Columns)", type: "range", min: 1, max: 6, step: 1, val: 3 },
          { id: "partitionGridRows", label: "عدد خانات الصفوف Y (Grid Rows)", type: "range", min: 1, max: 6, step: 1, val: 2 },
          {
            id: "partitionJoineryMode",
            label: "نمط تعشيق شبكة الفواصل (Partition Finger Joinery)",
            type: "select",
            options: [
              "تعشيق أصابع كامل بالجدران والقاعدة (Interlocking Finger Joints)",
              "تعشيق أصابع بالجدران فقط (Wall Tabs + Flat Base)",
              "شبكة متعشقة قابلة للفك بدون ثقوب جدارية (Removable Drop-In Grid)"
            ],
            val: "تعشيق أصابع كامل بالجدران والقاعدة (Interlocking Finger Joints)"
          },
          { id: "partitionHeightPercent", label: "نسبة ارتفاع الفواصل (%)", type: "range", min: 35, max: 100, step: 5, val: 100 },
          { id: "partitionFingerCount", label: "عدد أصابع تعشيق كل فاصل بالجدار (End Tabs)", type: "range", min: 1, max: 5, step: 1, val: 2 },
          { id: "partitionSlotClearance", label: "خلوص شقوق التقاطع (Cross-Slot Clearance مم)", type: "range", min: -0.15, max: 0.35, step: 0.02, val: 0.04 },
          {
            id: "sideWallPegLocks",
            label: "أقفال وتدية جانبية بدون أدوات (Side-Wall Peg Locks)",
            type: "select",
            options: [
              "بدون أقفال وتدية (None)",
              "قفل وتدي مركزي — 1 لكل زاوية (1 Peg/Corner)",
              "أقفال وتدية مزدوجة — 2 لكل زاوية (2 Pegs/Corner)",
              "قفل وتدي لكل إصبع جانبي (All Vertical Tabs)"
            ],
            val: "بدون أقفال وتدية (None)"
          },
          {
            id: "pegLockStyle",
            label: "شكل وتد القفل الميكانيكي (Locking Peg Profile)",
            type: "select",
            options: [
              "وتد إسفيني مخروطي (Tapered Wedge Key)",
              "وتد T مزدوج الكتف (T-Head Captive Pin)",
              "وتد قفل مشقوق مرن (Flex Snap-Retention Peg)"
            ],
            val: "وتد إسفيني مخروطي (Tapered Wedge Key)"
          },
          { id: "pegProtrusionMm", label: "بروز اللسان الممتد للقفل (Tenon Protrusion مم)", type: "range", min: 4, max: 14, step: 0.5, val: 6.5 },
          { id: "pegClearance", label: "خلوص فتحة وتد القفل (Peg Slot Clearance مم)", type: "range", min: -0.15, max: 0.30, step: 0.02, val: 0.04 },
          { id: "pegSpareCount", label: "عدد الأوتاد الاحتياطية على اللوح (Spare Pegs)", type: "range", min: 0, max: 4, step: 1, val: 2 },
          {
            id: "hingeType",
            label: "نوع مفصلة الغطاء البارامترية (Lid Hinge Generator)",
            type: "select",
            options: [
              "بدون مفصلة (Standard Lid)",
              "مفصلة حية مرنة بالليزر (Parametric Living Hinge)",
              "مفصلة محور ومسمار متعشقة (Parametric Pin Hinge)"
            ],
            val: "بدون مفصلة (Standard Lid)"
          },
          {
            id: "livingHingePattern",
            label: "نمط شقوق المفصلة الحية (Living Hinge Pattern)",
            type: "select",
            options: [
              "شقوق متدرجة كلاسيكية (Staggered Lattice)",
              "موجة مرنة ناعمة (Serpentine S-Wave)",
              "شبكة معينية عالية المرونة (Diamond Kerf Mesh)",
              "شقوق مزدوجة منخفضة الإجهاد (Double Relief)"
            ],
            val: "شقوق متدرجة كلاسيكية (Staggered Lattice)"
          },
          { id: "hingeBendRadiusMm", label: "نصف قطر انحناء المفصلة الحية (Bend Radius مم)", type: "range", min: 6, max: 24, step: 0.5, val: 10 },
          { id: "hingeKerfPitchMm", label: "تباعد صفوف شقوق الانحناء (Kerf Pitch مم)", type: "range", min: 1.5, max: 4.0, step: 0.1, val: 2.2 },
          { id: "hingeBridgeMm", label: "عرض جسور اللي المرنة (Torsion Bridge مم)", type: "range", min: 2.0, max: 7.0, step: 0.2, val: 3.0 },
          {
            id: "pinHingeStyle",
            label: "تصميم مفصلة المسمار (Pin Hinge Style)",
            type: "select",
            options: [
              "مفصلة برميلية متعشقة خلفية (Multi-Knuckle Barrel)",
              "مفصلة أذن جانبية مدمجة (Integrated Side Ears)",
              "مفصلة مخفية داخلية (Internal Recessed Hinge)"
            ],
            val: "مفصلة برميلية متعشقة خلفية (Multi-Knuckle Barrel)"
          },
          { id: "pinHingeCount", label: "عدد مفصلات المسمار الخلفية (Pin Hinge Count)", type: "range", min: 2, max: 4, step: 1, val: 2 },
          { id: "pinDiameterMm", label: "قطر مسمار المحور (Pivot Pin Ø مم)", type: "range", min: 2.0, max: 7.0, step: 0.2, val: 3.0 },
          { id: "pinClearanceMm", label: "خلوص دوران محور المفصلة (Pin Clearance مم)", type: "range", min: 0.0, max: 0.4, step: 0.02, val: 0.14 },
          {
            id: "lidThumbNotch",
            label: "فتحة رفع الغطاء بالإصبع (Front Thumb Lift Notch)",
            type: "select",
            options: [
              "مفعّل — فتحة رفع مريحة (Enabled)",
              "بدون فتحة (None)"
            ],
            val: "مفعّل — فتحة رفع مريحة (Enabled)"
          },
          {
            id: "partitionFingerScoop",
            label: "فتحة أصبع علوية في الخانات (Finger Scoop)",
            type: "select",
            options: [
              "بدون فتحة (None)",
              "مفعّل — فتحة نصف دائرية لسهولة الالتقاط (Enabled)"
            ],
            val: "مفعّل — فتحة نصف دائرية لسهولة الالتقاط (Enabled)"
          },
          {
            id: "isClosed",
            label: "حالة الغطاء العلوي",
            type: "select",
            options: ["مفتوح (5 أوجه)", "مغلق (6 أوجه)"],
            val: "مفتوح (5 أوجه)"
          },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.6, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع الصندوق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      UnfoldedLabeledBox: {
        name: "تفريد هندسي مع تعشيق أصابع تلقائي وتعشيش",
        engine: "AxisLab_PartUnfolder_EN",
        params: [
          { id: "width", label: "عرض الصندوق (مم)", type: "range", min: 40, max: 300, step: 5, val: 120 },
          { id: "depth", label: "عمق الصندوق (مم)", type: "range", min: 40, max: 300, step: 5, val: 90 },
          { id: "height", label: "ارتفاع الصندوق (مم)", type: "range", min: 30, max: 250, step: 5, val: 70 },
          { id: "thickness", label: "سماكة المادة (1-10 مم)", type: "range", min: 1, max: 10, step: 0.1, val: 3 },
          { id: "kerf", label: "عرض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.6, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (Kerf Compensation %)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          { id: "fingerDepthAllowance", label: "تفاوت عمق الألسنة (Tab Depth Tolerance مم)", type: "range", min: -0.25, max: 0.35, step: 0.02, val: 0 },
          {
            id: "joineryType",
            label: "نوع مفاصل الزوايا (Corner Joinery)",
            type: "select",
            options: [
              "أصابع تعشيق تلقائية (Auto Comb Fingers)",
              "حواف مستقيمة بدون تعشيق (Butt Joint)"
            ],
            val: "أصابع تعشيق تلقائية (Auto Comb Fingers)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع التعشيق (Comb Finger Density)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          },
          { id: "boardWidth", label: "عرض لوح القص (مم)", type: "range", min: 200, max: 1220, step: 10, val: 500 },
          { id: "boardHeight", label: "ارتفاع لوح القص (مم)", type: "range", min: 200, max: 1220, step: 10, val: 350 },
          { id: "margin", label: "هامش الأمان بين القطع (مم)", type: "range", min: 1, max: 15, step: 1, val: 4 }
        ]
      },
      BoxDividers: {
        name: "فواصل وتقسيمات متصالبة مع ألسنة تعشيق",
        engine: "AxisLab_VectorBoxEngine",
        params: [
          { id: "width", label: "العرض الداخلي (مم)", type: "range", min: 50, max: 400, step: 5, val: 180 },
          { id: "depth", label: "العمق الداخلي (مم)", type: "range", min: 50, max: 400, step: 5, val: 140 },
          { id: "height", label: "ارتفاع الفاصل (مم)", type: "range", min: 20, max: 200, step: 5, val: 60 },
          { id: "thickness", label: "سماكة المادة (1-10 مم)", type: "range", min: 1, max: 10, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          {
            id: "endTabMode",
            label: "ألسنة تعشيق أطراف الفواصل (End Tabs)",
            type: "select",
            options: [
              "ألسنة تعشيق تلقائية للجدران (Interlocking End Tabs)",
              "حواف مسطحة بدون ألسنة (Flush Inside Box)"
            ],
            val: "ألسنة تعشيق تلقائية للجدران (Interlocking End Tabs)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع التعشيق (Comb Finger Density)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          },
          { id: "rows", label: "عدد الصفوف", type: "range", min: 2, max: 8, step: 1, val: 3 },
          { id: "cols", label: "عدد الأعمدة", type: "range", min: 2, max: 8, step: 1, val: 3 }
        ]
      },
      ElectronicsVentEnclosure: {
        name: "علبة إلكترونيات صناعية مع تعشيق أصابع وتهوية (IEC/DIN PCB Enclosure)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "width", label: "عرض العلبة X (مم)", type: "range", min: 60, max: 350, step: 5, val: 140 },
          { id: "depth", label: "عمق العلبة Y (مم)", type: "range", min: 50, max: 300, step: 5, val: 100 },
          { id: "height", label: "ارتفاع العلبة Z (مم)", type: "range", min: 30, max: 180, step: 5, val: 55 },
          { id: "thickness", label: "سماكة اللوح (مم)", type: "range", min: 1.5, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.4, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          { id: "fingerDepthAllowance", label: "تفاوت عمق الألسنة (Tab Depth Allowance مم)", type: "range", min: -0.25, max: 0.35, step: 0.02, val: 0 },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Auto Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          },
          { id: "ventSlotsCount", label: "عدد فتحات التهوية الجانبية (Cooling Louvers)", type: "range", min: 2, max: 14, step: 1, val: 6 },
          { id: "pcbHoleSpacingX", label: "تباعد ثقوب تثبيت البورد X (PCB Standoffs مم)", type: "range", min: 20, max: 280, step: 2, val: 88 },
          { id: "pcbHoleSpacingY", label: "تباعد ثقوب تثبيت البورد Y (PCB Standoffs مم)", type: "range", min: 20, max: 220, step: 2, val: 58 },
          { id: "fanDiameter", label: "قطر مروحة التبريد العلوية (0 = بدون مروحة / 30 / 40 / 60 مم)", type: "select", options: ["40", "30", "60", "0"], val: "40" }
        ]
      },
      SlidingLidDrawerBox: {
        name: "صندوق هندسي بغطاء منزلق وتعشيق أصابع تلقائي (Sliding-Lid Rail Box)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "width", label: "عرض الصندوق X (مم)", type: "range", min: 60, max: 350, step: 5, val: 150 },
          { id: "depth", label: "طول المجرى المنزلق Y (مم)", type: "range", min: 60, max: 350, step: 5, val: 110 },
          { id: "height", label: "ارتفاع الصندوق Z (مم)", type: "range", min: 35, max: 220, step: 5, val: 70 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض الكيرف Kerf (مم)", type: "range", min: 0, max: 0.4, step: 0.01, val: 0.15 },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Auto Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          },
          { id: "railClearance", label: "خلوص انزلاق الغطاء (Sliding Clearance مم)", type: "range", min: 0.1, max: 1.2, step: 0.05, val: 0.35 }
        ]
      },
      CantileverToolTray: {
        name: "صندوق عدة صناعي بمقبض علوي وتعشيق أصابع كامل (Industrial Tool Tote)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "width", label: "طول صندوق العدة (مم)", type: "range", min: 100, max: 450, step: 10, val: 220 },
          { id: "depth", label: "عرض القاعدة (مم)", type: "range", min: 70, max: 300, step: 5, val: 130 },
          { id: "height", label: "ارتفاع الجوانب (مم)", type: "range", min: 40, max: 180, step: 5, val: 75 },
          { id: "handleHeight", label: "ارتفاع قوس المقبض المركزي (مم)", type: "range", min: 70, max: 260, step: 5, val: 135 },
          { id: "thickness", label: "سماكة الخشب / الأكريليك (مم)", type: "range", min: 2, max: 10, step: 0.5, val: 4 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Auto Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          },
          { id: "compartments", label: "عدد الأقسام الداخلية", type: "range", min: 1, max: 6, step: 1, val: 3 }
        ]
      },
      RemovableRimLidCover: {
        name: "مولّد أغطية بارامترية قابلة للإزالة بحواف تعشيق متداخلة (Parametric Lid & Interlocking Rim Cover)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "width", label: "عرض الصندوق X (مم)", type: "range", min: 50, max: 400, step: 5, val: 150 },
          { id: "depth", label: "عمق الصندوق Y (مم)", type: "range", min: 50, max: 400, step: 5, val: 110 },
          { id: "boxHeight", label: "ارتفاع جسم الصندوق Z (مم)", type: "range", min: 30, max: 250, step: 5, val: 70 },
          { id: "lipHeight", label: "ارتفاع شفة الإغلاق المتداخلة (Interlocking Rim Lip مم)", type: "range", min: 12, max: 60, step: 1, val: 22 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 10, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          { id: "lidClearance", label: "خلوص فك وتركيب الغطاء (Slip Clearance مم)", type: "range", min: 0.1, max: 1.5, step: 0.05, val: 0.35 },
          {
            id: "lidStyle",
            label: "نظام شفة الغطاء القابل للإزالة (Lid & Rim Lip Style)",
            type: "select",
            options: [
              "غطاء تلسكوبي خارجي متداخل (Telescoping Over-Rim Lid)",
              "غطاء داخلي بشفة تثبيت متداخلة (Drop-In Inner-Lip Lid)",
              "غطاء مزدوج الشفة مانع للغبار (Double-Lip Labyrinth Cover)"
            ],
            val: "غطاء تلسكوبي خارجي متداخل (Telescoping Over-Rim Lid)"
          },
          {
            id: "includeBoxBody",
            label: "نطاق التوليد (Generation Scope)",
            type: "select",
            options: [
              "صندوق مفتوح + الغطاء المتداخل الكامل (Full Box + Removable Lid)",
              "الغطاء وحواف التعشيق فقط (Lid & Rim Only)"
            ],
            val: "صندوق مفتوح + الغطاء المتداخل الكامل (Full Box + Removable Lid)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Auto Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          },
          {
            id: "handleStyle",
            label: "تصميم قبضة فتح الغطاء (Lift Handle Style)",
            type: "select",
            options: [
              "ثلم أصابع جانبي في الحافة (Side Finger Notches)",
              "فتحة إصبع علوية دائرية (Center Finger Hole)",
              "مقبض سحب علوي (Slot Pull Handle)",
              "غطاء أملس بدون فتحات (Clean Solid Lid)"
            ],
            val: "ثلم أصابع جانبي في الحافة (Side Finger Notches)"
          }
        ]
      },
      HingedLivingHingeBox: {
        name: "صندوق بمفصلة حية مرنة وقفل أمامي (Living-Hinge Clamshell Box)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "width", label: "عرض الصندوق X (مم)", type: "range", min: 60, max: 350, step: 5, val: 160 },
          { id: "depth", label: "عمق الصندوق Y (مم)", type: "range", min: 55, max: 260, step: 5, val: 105 },
          { id: "height", label: "ارتفاع الصندوق Z (مم)", type: "range", min: 30, max: 140, step: 5, val: 55 },
          { id: "bendRadius", label: "نصف قطر انحناء المفصلة الخلفية (Bend Radius مم)", type: "range", min: 10, max: 55, step: 1, val: 20 },
          { id: "hingePitch", label: "تباعد شقوق المفصلة الحية (Living-Hinge Kerf Pitch مم)", type: "range", min: 1.8, max: 4.2, step: 0.1, val: 2.5 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 6, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          {
            id: "latchStyle",
            label: "قفل الإغلاق الأمامي (Front Clasp Latch)",
            type: "select",
            options: [
              "لسان قفل أمامي متعشق (Interlocking Snap Clasp)",
              "بدون قفل أمامي (None)"
            ],
            val: "لسان قفل أمامي متعشق (Interlocking Snap Clasp)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Auto Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      MultiDrawerCabinet: {
        name: "خزانة أدراج متعددة الطوابق والأعمدة (Multi-Drawer Parts Cabinet)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "width", label: "عرض الخزانة الكلي X (مم)", type: "range", min: 100, max: 450, step: 10, val: 160 },
          { id: "depth", label: "عمق الخزانة Y (مم)", type: "range", min: 75, max: 300, step: 5, val: 80 },
          { id: "height", label: "ارتفاع الخزانة Z (مم)", type: "range", min: 80, max: 380, step: 10, val: 90 },
          { id: "drawerCols", label: "عدد أعمدة الأدراج (Columns)", type: "range", min: 1, max: 4, step: 1, val: 2 },
          { id: "drawerRows", label: "عدد طوابق الأدراج (Rows)", type: "range", min: 2, max: 5, step: 1, val: 2 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 8, step: 0.5, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          { id: "drawerClearance", label: "خلوص انزلاق الدرج (Drawer Slip Clearance مم)", type: "range", min: 0.3, max: 2.0, step: 0.1, val: 0.8 },
          {
            id: "scope",
            label: "الأجزاء المراد توليدها (Generation Scope)",
            type: "select",
            options: [
              "خزانة + الأدراج كاملة (Full Cabinet + All Drawers)",
              "الهيكل والرفوف فقط (Cabinet Frame Only)",
              "الأدراج فقط (Drawers Only)"
            ],
            val: "خزانة + الأدراج كاملة (Full Cabinet + All Drawers)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Auto Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      PolygonalGiftBox: {
        name: "صندوق مضلع سداسي / ثماني بغطاء متداخل (Hexagonal / N-Sided Gift Box)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "sides", label: "عدد الأضلاع (5 خماسي / 6 سداسي / 8 ثماني ...)", type: "range", min: 5, max: 12, step: 1, val: 6 },
          { id: "outerRadius", label: "نصف القطر الخارجي للقاعدة (مم)", type: "range", min: 35, max: 180, step: 5, val: 75 },
          { id: "height", label: "ارتفاع جدران الصندوق (مم)", type: "range", min: 25, max: 200, step: 5, val: 65 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          { id: "lidOverhang", label: "بروز حافة الغطاء العلوي (Lid Overhang مم)", type: "range", min: 0, max: 12, step: 0.5, val: 4 },
          { id: "lidClearance", label: "خلوص طوق الغطاء الداخلي (Lid Fit Clearance مم)", type: "range", min: 0.15, max: 1.2, step: 0.05, val: 0.35 },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق القاعدة (Auto Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      SlantedDisplayBin: {
        name: "صندوق عرض ومنظم مائل الواجهة بلسان لوغو وفواصل (Slanted Countertop Display Bin)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "width", label: "عرض الصندوق X (مم)", type: "range", min: 60, max: 420, step: 5, val: 200 },
          { id: "depth", label: "عمق الصندوق Y (مم)", type: "range", min: 60, max: 320, step: 5, val: 140 },
          { id: "backHeight", label: "ارتفاع الظهر الخلفي (مم)", type: "range", min: 55, max: 260, step: 5, val: 125 },
          { id: "frontHeight", label: "ارتفاع الحافة الأمامية المنخفضة (مم)", type: "range", min: 22, max: 140, step: 2, val: 48 },
          { id: "headerHeight", label: "ارتفاع لوحة الإعلان / الشعار العلوية (0 = بدون لوحة - مم)", type: "range", min: 0, max: 80, step: 2, val: 28 },
          { id: "compartments", label: "عدد الأقسام الداخلية (Slanted Dividers)", type: "range", min: 1, max: 5, step: 1, val: 3 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 8, step: 0.5, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          {
            id: "frontScoop",
            label: "شكل الحافة الأمامية (Front Lip Profile)",
            type: "select",
            options: [
              "ثلم سحب أمامي سهل (U-Scoop Cutout)",
              "حافة أمامية مستقيمة (Flat Lip)"
            ],
            val: "ثلم سحب أمامي سهل (U-Scoop Cutout)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Auto Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      TissueDispenserBox: {
        name: "علبة مناديل بفتحة علوية وقاعدة تعبئة (Parametric Tissue Dispenser Box)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "width", label: "العرض X (مم)", type: "range", min: 120, max: 320, step: 5, val: 240 },
          { id: "depth", label: "العمق Y (مم)", type: "range", min: 80, max: 200, step: 5, val: 130 },
          { id: "height", label: "الارتفاع Z (مم)", type: "range", min: 60, max: 160, step: 5, val: 95 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          {
            id: "slotStyle",
            label: "شكل فتحة سحب المناديل العلوية",
            type: "select",
            options: [
              "بيضاوي كلاسيكي (Oval Slot)",
              "سحابة مموجة (Wave Cloud)",
              "مستطيل بزوايا ناعمة (Rounded Rect)",
              "قطرة أنيقة (Teardrop Slot)"
            ],
            val: "بيضاوي كلاسيكي (Oval Slot)"
          },
          { id: "slotWidth", label: "عرض فتحة السحب (مم)", type: "range", min: 45, max: 220, step: 5, val: 130 },
          { id: "slotDepth", label: "عمق فتحة السحب (مم)", type: "range", min: 18, max: 75, step: 2, val: 36 },
          {
            id: "refillStyle",
            label: "نظام إعادة تعبئة المناديل",
            type: "select",
            options: [
              "قاعدة منزلقة سفلية (Sliding Bottom Refill)",
              "غطاء علوي قابل للرفع (Lift-Off Top Lid)"
            ],
            val: "قاعدة منزلقة سفلية (Sliding Bottom Refill)"
          },
          {
            id: "sideDecoration",
            label: "زخرفة الجدران الجانبية",
            type: "select",
            options: [
              "بدون زخرفة (Clean Walls)",
              "موجات محفورة (Scored Waves)",
              "قوس معماري محفور (Arch Score)",
              "نجوم مفرغة (Cutout Stars)"
            ],
            val: "موجات محفورة (Scored Waves)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع التعشيق (Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      BottleGiftBox: {
        name: "صندوق هدايا وزجاجات عطر بنافذة عرض وحلقة عنق (Bottle & Perfume Gift Box)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "width", label: "العرض X (مم)", type: "range", min: 65, max: 200, step: 5, val: 105 },
          { id: "depth", label: "العمق Y (مم)", type: "range", min: 65, max: 200, step: 5, val: 105 },
          { id: "height", label: "الارتفاع Z (مم)", type: "range", min: 150, max: 400, step: 5, val: 310 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          {
            id: "windowShape",
            label: "شكل نافذة العرض الأمامية",
            type: "select",
            options: [
              "قوس معماري (Arch Display Window)",
              "مستطيل بزوايا ناعمة (Rounded Window)",
              "معين ماسة (Diamond Window)",
              "قلب (Heart Window)",
              "بدون نافذة (Solid Front)"
            ],
            val: "قوس معماري (Arch Display Window)"
          },
          { id: "neckCollarDiameter", label: "قطر حلقة تثبيت عنق الزجاجة الداخلية (مم)", type: "range", min: 22, max: 90, step: 1, val: 38 },
          {
            id: "topHandleMode",
            label: "نمط الغطاء العلوي",
            type: "select",
            options: [
              "مقبض حمل مدمج علوي (Integrated Carry Handle)",
              "غطاء أملس مغلق (Flat Closed Top)"
            ],
            val: "مقبض حمل مدمج علوي (Integrated Carry Handle)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع التعشيق (Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      DeskPenCaddyBox: {
        name: "منظم مكتب وأقلام متدرج متعدد الطوابق والخانات (Tiered Desk Pen Caddy)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "width", label: "العرض X (مم)", type: "range", min: 100, max: 360, step: 5, val: 210 },
          { id: "depth", label: "العمق Y (مم)", type: "range", min: 75, max: 240, step: 5, val: 120 },
          { id: "backHeight", label: "ارتفاع الصف الخلفي (مم)", type: "range", min: 70, max: 220, step: 5, val: 115 },
          { id: "frontHeight", label: "ارتفاع الصف الأمامي (مم)", type: "range", min: 30, max: 120, step: 2, val: 52 },
          { id: "tiers", label: "عدد الطوابق المتدرجة (2-3)", type: "range", min: 2, max: 3, step: 1, val: 3 },
          { id: "cols", label: "عدد الخانات الأفقية (2-5)", type: "range", min: 2, max: 5, step: 1, val: 3 },
          {
            id: "frontStyle",
            label: "شكل الحافة الأمامية",
            type: "select",
            options: [
              "ثلم أصبع ناعم (U-Scoop)",
              "موجة انسيابية (Wave Lip)",
              "حافة مستقيمة (Straight)"
            ],
            val: "ثلم أصبع ناعم (U-Scoop)"
          },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 }
        ]
      },
      BookKeepsakeBox: {
        name: "صندوق على شكل كتاب فاخر بمفصلة مرنة حية (Hollow Book Keepsake Box)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "width", label: "عرض الكتاب X (مم)", type: "range", min: 95, max: 260, step: 5, val: 155 },
          { id: "depth", label: "طول الكتاب Y (مم)", type: "range", min: 130, max: 340, step: 5, val: 215 },
          { id: "height", label: "سماكة الكتاب الكلية Z (مم)", type: "range", min: 28, max: 90, step: 2, val: 46 },
          { id: "coverOverhang", label: "بروز حافة الغلاف الخارجي (مم)", type: "range", min: 2, max: 12, step: 0.5, val: 5 },
          { id: "spineBendPitch", label: "تباعد شقوق المفصلة المرنة للكعب (مم)", type: "range", min: 1.8, max: 4.0, step: 0.1, val: 2.4 },
          { id: "spineRibCount", label: "عدد خطوط أضلاع الكعب الكلاسيكية", type: "range", min: 0, max: 6, step: 1, val: 4 },
          {
            id: "coverFrameStyle",
            label: "نمط زخرفة غلاف الكتاب الأمامي",
            type: "select",
            options: [
              "إطار كلاسيكي مزدوج (Classic Book Border)",
              "إطار مزدوج مع زخرفة معين (Ornate Emblem)",
              "إطار بسيط مفرد (Simple Frame)",
              "غلاف أملس للنقش الحر (Clean Cover)"
            ],
            val: "إطار مزدوج مع زخرفة معين (Ornate Emblem)"
          },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 6, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 }
        ]
      },
      PyramidGiftBox: {
        name: "صندوق هرمي / جوهرة مضلع مائل الأوجه (Faceted Pyramid Jewel Box)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "sides", label: "عدد الأوجه (4 مربع / 6 سداسي / 8 ثماني)", type: "range", min: 4, max: 8, step: 1, val: 6 },
          { id: "baseRadius", label: "نصف قطر القاعدة السفلية (مم)", type: "range", min: 35, max: 160, step: 5, val: 72 },
          { id: "topRadius", label: "نصف قطر القمة العلوية (مم)", type: "range", min: 12, max: 110, step: 2, val: 34 },
          { id: "height", label: "الارتفاع العمودي Z (مم)", type: "range", min: 40, max: 200, step: 5, val: 95 },
          {
            id: "windowCutout",
            label: "تفريغ زخرفي على أوجه الهرم",
            type: "select",
            options: [
              "قوس معماري (Arch)",
              "قلب (Heart)",
              "نجمة (Star)",
              "بدون تفريغ (Solid)"
            ],
            val: "قوس معماري (Arch)"
          },
          { id: "topFinialHole", label: "ثقب شريط / مقبض في الغطاء العلوي", type: "select", options: ["نعم", "لا"], val: "نعم" },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 6, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 }
        ]
      },
      SnapFitRelayEnclosure: {
        name: "علبة ريليه وميكروكنترولر بأذني تثبيت ومنافذ كابلات (Relay & Sensor Enclosure)",
        engine: "AxisLab_ExtendedBoxes",
        params: [
          { id: "width", label: "عرض العلبة X (مم)", type: "range", min: 65, max: 360, step: 5, val: 150 },
          { id: "depth", label: "عمق العلبة Y (مم)", type: "range", min: 55, max: 300, step: 5, val: 105 },
          { id: "height", label: "ارتفاع العلبة Z (مم)", type: "range", min: 32, max: 180, step: 2, val: 56 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.6, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          { id: "fingerDepthAllowance", label: "تفاوت عمق الألسنة (Tab Depth Allowance مم)", type: "range", min: -0.25, max: 0.35, step: 0.02, val: 0 },
          { id: "glandCount", label: "عدد فتحات منافذ الكابلات (Cable Glands)", type: "range", min: 0, max: 6, step: 1, val: 3 },
          { id: "glandDiameter", label: "قطر فتحة الكابل (مم)", type: "range", min: 6, max: 20, step: 1, val: 12 },
          { id: "ventSlotsCount", label: "عدد فتحات التهوية العلوية (Louvers)", type: "range", min: 0, max: 12, step: 1, val: 5 },
          { id: "pcbHoleSpacingX", label: "تباعد ثقوب تثبيت البورد X (مم)", type: "range", min: 20, max: 280, step: 2, val: 98 },
          { id: "pcbHoleSpacingY", label: "تباعد ثقوب تثبيت البورد Y (مم)", type: "range", min: 20, max: 220, step: 2, val: 66 },
          {
            id: "mountingFlanges",
            label: "أذنا تثبيت على الجدار أو DIN",
            type: "select",
            options: [
              "مفعّل — أذنا تثبيت بشقوق M4 (Enabled)",
              "بدون أذني تثبيت (None)"
            ],
            val: "مفعّل — أذنا تثبيت بشقوق M4 (Enabled)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      TwoPartJewelryVaultBox: {
        name: "صندوق مجوهرات بطابقين وصينية داخلية قابلة للرفع (Dual-Tier Jewelry Vault)",
        engine: "AxisLab_ExtendedBoxes",
        params: [
          { id: "width", label: "عرض الصندوق X (مم)", type: "range", min: 90, max: 380, step: 5, val: 190 },
          { id: "depth", label: "عمق الصندوق Y (مم)", type: "range", min: 70, max: 280, step: 5, val: 135 },
          { id: "height", label: "ارتفاع الصندوق Z (مم)", type: "range", min: 48, max: 200, step: 2, val: 88 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.6, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          { id: "fingerDepthAllowance", label: "تفاوت عمق الألسنة (Tab Depth Allowance مم)", type: "range", min: -0.25, max: 0.35, step: 0.02, val: 0 },
          { id: "trayClearance", label: "خلوص رفع الصينية الداخلية (مم)", type: "range", min: 0.2, max: 2.5, step: 0.1, val: 0.8 },
          { id: "trayHeightRatio", label: "نسبة ارتفاع الصينية الداخلية", type: "range", min: 0.28, max: 0.55, step: 0.02, val: 0.38 },
          { id: "trayCols", label: "أعمدة تقسيم الصينية (Columns)", type: "range", min: 1, max: 5, step: 1, val: 3 },
          { id: "trayRows", label: "صفوف تقسيم الصينية (Rows)", type: "range", min: 1, max: 4, step: 1, val: 2 },
          {
            id: "lidWindowStyle",
            label: "نافذة عرض الغطاء العلوي",
            type: "select",
            options: [
              "مستطيلة (Rounded Rect)",
              "بيضاوية (Oval Window)",
              "بدون نافذة (Solid Lid)"
            ],
            val: "مستطيلة (Rounded Rect)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      AngledInstrumentConsole: {
        name: "كونسول أجهزة مائل الواجهة مع فتحات شاشة ومقابض (Sloped Instrument Console)",
        engine: "AxisLab_ExtendedBoxes",
        params: [
          { id: "width", label: "عرض الكونسول X (مم)", type: "range", min: 85, max: 400, step: 5, val: 185 },
          { id: "depth", label: "عمق الكونسول Y (مم)", type: "range", min: 75, max: 280, step: 5, val: 135 },
          { id: "backHeight", label: "ارتفاع الظهر الخلفي (مم)", type: "range", min: 55, max: 200, step: 5, val: 95 },
          { id: "frontHeight", label: "ارتفاع الواجهة الأمامية (مم)", type: "range", min: 24, max: 110, step: 2, val: 44 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.6, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          { id: "fingerDepthAllowance", label: "تفاوت عمق الألسنة (Tab Depth Allowance مم)", type: "range", min: -0.25, max: 0.35, step: 0.02, val: 0 },
          { id: "dialCount", label: "عدد ثقوب المقابض الدوارة (Ø7.2mm)", type: "range", min: 0, max: 8, step: 1, val: 3 },
          { id: "switchCount", label: "عدد ثقوب المفاتيح (Ø6.4mm)", type: "range", min: 0, max: 8, step: 1, val: 3 },
          {
            id: "displayCutout",
            label: "فتحة الشاشة العلوية",
            type: "select",
            options: [
              "مفعّل — نافذة شاشة LCD/OLED (Enabled)",
              "بدون شاشة (None)"
            ],
            val: "مفعّل — نافذة شاشة LCD/OLED (Enabled)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      CableOrganizerDockBox: {
        name: "صندوق تنظيم الشواحن والكابلات مع غطاء مثقّب وحامل هاتف (Cable Dock Box)",
        engine: "AxisLab_ExtendedBoxes",
        params: [
          { id: "width", label: "عرض الصندوق X (مم)", type: "range", min: 120, max: 450, step: 5, val: 260 },
          { id: "depth", label: "عمق الصندوق Y (مم)", type: "range", min: 75, max: 240, step: 5, val: 125 },
          { id: "height", label: "ارتفاع الصندوق Z (مم)", type: "range", min: 60, max: 180, step: 5, val: 105 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 8, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.6, step: 0.01, val: 0.15 },
          { id: "jointClearance", label: "خلوص أصابع التعشيق (Joint Clearance مم)", type: "range", min: -0.25, max: 0.5, step: 0.01, val: 0 },
          { id: "kerfCompensationPercent", label: "نسبة تعويض الكيرف (%)", type: "range", min: 0, max: 150, step: 5, val: 100 },
          { id: "fingerDepthAllowance", label: "تفاوت عمق الألسنة (Tab Depth Allowance مم)", type: "range", min: -0.25, max: 0.35, step: 0.02, val: 0 },
          { id: "cableSlotCount", label: "عدد شقوق خروج الكابلات بالغطاء", type: "range", min: 2, max: 8, step: 1, val: 4 },
          { id: "cableSlotWidth", label: "عرض شق الكابل (مم)", type: "range", min: 6, max: 20, step: 1, val: 11 },
          { id: "lidClearance", label: "خلوص الغطاء الداخلي (مم)", type: "range", min: 0.15, max: 2.0, step: 0.05, val: 0.45 },
          {
            id: "phoneStand",
            label: "شريط مسند الهاتف المدمج بالغطاء",
            type: "select",
            options: [
              "مفعّل — مسند هاتف متعشق بالغطاء (Enabled)",
              "بدون مسند (None)"
            ],
            val: "مفعّل — مسند هاتف متعشق بالغطاء (Enabled)"
          },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      HexagonalJewelryBox: {
        name: "علبة مجوهرات سداسية بغطاء منقوش (Hex Jewelry Box)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "sideLength", label: "طول ضلع السداسي (مم)", type: "range", min: 28, max: 110, step: 2, val: 52 },
          { id: "height", label: "ارتفاع العلبة (مم)", type: "range", min: 25, max: 130, step: 2, val: 48 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 6, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 }
        ]
      },
      MagneticCardDeckBox: {
        name: "علبة كروت وبطاقات ألعاب (Card Deck Box)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "cardWidth", label: "عرض البطاقة الداخلي (مم)", type: "range", min: 55, max: 120, step: 1, val: 68 },
          { id: "cardHeight", label: "ارتفاع البطاقة الداخلي (مم)", type: "range", min: 70, max: 160, step: 1, val: 96 },
          { id: "depth", label: "عمق العلبة / سماكة الرزمة (مم)", type: "range", min: 18, max: 85, step: 1, val: 34 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1.5, max: 6, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 }
        ]
      },
      TeaBagOrganizerBox: {
        name: "منظم أكياس شاي وقهوة مقسّم (Tea Bag Organizer)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "width", label: "عرض المنظم (مم)", type: "range", min: 120, max: 380, step: 5, val: 210 },
          { id: "depth", label: "عمق المنظم (مم)", type: "range", min: 80, max: 260, step: 5, val: 140 },
          { id: "height", label: "ارتفاع الجدران (مم)", type: "range", min: 50, max: 140, step: 5, val: 75 },
          { id: "columns", label: "عدد الأعمدة (خانات العرض)", type: "range", min: 2, max: 5, step: 1, val: 3 },
          { id: "rows", label: "عدد الصفوف (خانات العمق)", type: "range", min: 1, max: 3, step: 1, val: 2 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 6, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 }
        ]
      }
    }
  },

  ShapesAndCraft: {
    title: "الأشكال والقوالب القابلة للتخصيص",
    icon: "fa-shapes",
    tools: {
      ParametricBasicShapes: {
        name: "مكتبة 18 شكل هندسي وزخرفي قابل للتخصيص (Parametric Shapes Studio)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          {
            id: "shapeKind",
            label: "اختر الشكل الهندسي أو الزخرفي (18 شكل)",
            type: "select",
            options: [
              "نجمة متعددة الرؤوس (Star)",
              "قلب (Heart)",
              "هلال (Crescent)",
              "سحابة (Cloud)",
              "وردة مموجة الحواف (Scallop)",
              "درع شعار (Shield)",
              "معين ماسة (Diamond)",
              "مضلع منتظم N-أضلاع (Polygon)",
              "قطرة (Teardrop)",
              "تذكرة بزوايا مقعرة (Ticket Badge)",
              "شريط لافتة (Ribbon Banner)",
              "فراشة (Butterfly)",
              "ورقة شجر (Leaf)",
              "مفتاح كلاسيكي (Key Silhouette)",
              "تاج ملكي (Crown)",
              "سهم اتجاه (Arrow)",
              "قوس معماري (Arch)",
              "فقاعة محادثة (Speech Bubble)"
            ],
            val: "نجمة متعددة الرؤوس (Star)"
          },
          { id: "width", label: "العرض X (مم)", type: "range", min: 25, max: 350, step: 5, val: 120 },
          { id: "height", label: "الارتفاع Y (مم)", type: "range", min: 25, max: 350, step: 5, val: 120 },
          { id: "pointsOrLobes", label: "عدد الرؤوس / الأضلاع / الفصوص (3-24)", type: "range", min: 3, max: 24, step: 1, val: 6 },
          { id: "innerRatio", label: "نسبة العمق الداخلي للنجمة / الهلال / الوردة", type: "range", min: 0.2, max: 0.85, step: 0.02, val: 0.46 },
          { id: "cornerRadius", label: "نصف قطر الزوايا / الثلمات (مم)", type: "range", min: 0, max: 40, step: 1, val: 10 },
          { id: "innerFrameOffset", label: "تفريغ إطار داخلي مفرغ (0 = مصمت، مم)", type: "range", min: 0, max: 45, step: 1, val: 0 },
          { id: "scoreInnerBorder", label: "إضافة خط تعليم داخلي زخرفي (Score)", type: "select", options: ["نعم", "لا"], val: "نعم" },
          {
            id: "holeCount",
            label: "ثقوب التعليق أو التثبيت",
            type: "select",
            options: [
              "ثقب تعليق علوي (1 Top Hole)",
              "ثقبين علويين للتعليق (2 Top Holes)",
              "4 ثقوب تثبيت بالزوايا (4 Corner Holes)",
              "بدون ثقوب (None)"
            ],
            val: "ثقب تعليق علوي (1 Top Hole)"
          },
          { id: "holeDiameter", label: "قطر الثقب (مم)", type: "range", min: 1.5, max: 16, step: 0.5, val: 4 },
          { id: "gridCols", label: "تكرار أفقي باللوح (أعمدة)", type: "range", min: 1, max: 6, step: 1, val: 1 },
          { id: "gridRows", label: "تكرار عمودي باللوح (صفوف)", type: "range", min: 1, max: 6, step: 1, val: 1 }
        ]
      },
      DecorativeFrameBorder: {
        name: "مولّد الإطارات والبراويز الفاخرة مع قاعدة (Decorative Frames & Mirrors)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          {
            id: "frameStyle",
            label: "شكل البرواز / الإطار",
            type: "select",
            options: [
              "قوس أندلسي (Arch Frame)",
              "مستطيل بزوايا ناعمة (Classic Rect)",
              "بيضاوي فاخر (Oval Frame)",
              "باروك بزوايا مقعرة (Baroque Frame)",
              "مثمن هندسي (Octagon Frame)",
              "قلب (Heart Frame)"
            ],
            val: "قوس أندلسي (Arch Frame)"
          },
          { id: "outerWidth", label: "العرض الخارجي (مم)", type: "range", min: 80, max: 420, step: 5, val: 180 },
          { id: "outerHeight", label: "الارتفاع الخارجي (مم)", type: "range", min: 80, max: 480, step: 5, val: 230 },
          { id: "borderWidth", label: "عرض حافة الإطار (مم)", type: "range", min: 8, max: 70, step: 1, val: 24 },
          {
            id: "cornerAccent",
            label: "زخرفة الإطار والزوايا",
            type: "select",
            options: [
              "إطار حفر مزدوج (Double Score Trim)",
              "نجمات مفرغة بالزوايا (Corner Stars)",
              "ثقوب دائرية بالزوايا (Corner Circles)",
              "أملس بدون زخرفة (Clean)"
            ],
            val: "إطار حفر مزدوج (Double Score Trim)"
          },
          { id: "accentCount", label: "عدد النجمات / الثقوب المفرغة حول الإطار (4-24)", type: "range", min: 4, max: 24, step: 1, val: 4 },
          { id: "hangingHoles", label: "عدد ثقوب التعليق الجداري (0-2)", type: "range", min: 0, max: 2, step: 1, val: 1 },
          { id: "addBackStandSlot", label: "توليد قاعدة طاولة لحمل البرواز", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      CoasterSetGenerator: {
        name: "مولّد طقم قواعد الأكواب المزخرفة مع الحامل (Laser Coaster Set & Holder)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          {
            id: "coasterShape",
            label: "شكل قاعدة الكوب",
            type: "select",
            options: [
              "دائري (Circle)",
              "سداسي (Hexagon)",
              "مثمن (Octagon)",
              "مربع ناعم (Squircle)",
              "وردة مموجة (Scallop)"
            ],
            val: "دائري (Circle)"
          },
          { id: "diameter", label: "القطر / المقاس (مم)", type: "range", min: 70, max: 135, step: 2, val: 96 },
          {
            id: "patternMode",
            label: "نمط الزخرفة الداخلية",
            type: "select",
            options: [
              "أشعة شمسية (Sunburst)",
              "خلية نحل مفرغة (Honeycomb)",
              "دوائر متحدة المركز (Concentric Rings)",
              "موجات انسيابية (Waves)",
              "شبكي هندسي (Lattice Grid)",
              "أملس للنص المخصص (Blank)"
            ],
            val: "أشعة شمسية (Sunburst)"
          },
          { id: "patternDensity", label: "كثافة وتكرار الزخرفة (4-16)", type: "range", min: 4, max: 16, step: 1, val: 10 },
          { id: "rimWidth", label: "سماكة الحافة الخارجية (مم)", type: "range", min: 4, max: 20, step: 1, val: 8 },
          { id: "count", label: "عدد قواعد الأكواب بالطقم (1-6)", type: "range", min: 1, max: 6, step: 1, val: 4 },
          { id: "includeHolder", label: "إضافة حامل تجميع القواعد", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      KeychainBadgeBuilder: {
        name: "مولّد ميداليات المفاتيح والشارات بالاسم (Keychain & Bag Tag Builder)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "text", label: "الاسم أو الكلمة", type: "text", val: "أحمد" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[0] },
          { id: "fontSize", label: "حجم الخط (مم)", type: "range", min: 9, max: 42, step: 1, val: 18 },
          {
            id: "badgeShape",
            label: "شكل الميدالية",
            type: "select",
            options: [
              "كبسولة ناعمة (Pill Tag)",
              "بطاقة حقيبة مائلة (Luggage Tag)",
              "قلب (Heart)",
              "نجمة (Star)",
              "درع (Shield)",
              "سداسي (Hexagon)",
              "قوس (Arch)"
            ],
            val: "كبسولة ناعمة (Pill Tag)"
          },
          { id: "width", label: "العرض (مم)", type: "range", min: 32, max: 140, step: 2, val: 68 },
          { id: "height", label: "الارتفاع (مم)", type: "range", min: 20, max: 110, step: 2, val: 34 },
          { id: "ringHoleDiameter", label: "قطر ثقب حلقة المفاتيح (مم)", type: "range", min: 2.5, max: 10, step: 0.5, val: 4.5 },
          {
            id: "ringTabPosition",
            label: "موضع ثقب الحلقة",
            type: "select",
            options: ["يسار (Left Side)", "يمين (Right Side)", "أعلى الوسط (Top Center)"],
            val: "يسار (Left Side)"
          },
          { id: "borderScore", label: "خط إطار داخلي محفور", type: "select", options: ["نعم", "لا"], val: "نعم" },
          { id: "copies", label: "عدد النسخ باللوح (1-8)", type: "range", min: 1, max: 8, step: 1, val: 4 }
        ]
      },
      BookmarkTemplate: {
        name: "مولّد فواصل الكتب المزخرفة بالاسم (Laser Bookmark Studio)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          { id: "text", label: "عبارة أو اسم على فاصل الكتاب", type: "text", val: "اقرأ لترتقي" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[3] },
          { id: "fontSize", label: "حجم الخط (مم)", type: "range", min: 9, max: 32, step: 1, val: 16 },
          { id: "width", label: "عرض الفاصل (مم)", type: "range", min: 30, max: 80, step: 2, val: 48 },
          { id: "height", label: "طول الفاصل (مم)", type: "range", min: 100, max: 240, step: 5, val: 165 },
          {
            id: "topProfile",
            label: "شكل قمة الفاصل العلوية",
            type: "select",
            options: [
              "قوس إسلامي (Islamic Arch)",
              "تاج مزخرف (Crown Top)",
              "مثلث مدبب (Pointed Top)",
              "زوايا مقصوصة (Chamfer Top)",
              "دائري ناعم (Rounded Top)"
            ],
            val: "قوس إسلامي (Islamic Arch)"
          },
          {
            id: "cutoutMotif",
            label: "زخرفة التفريغ العلوية",
            type: "select",
            options: [
              "نجمة وهلال (Crescent & Star)",
              "قلب مفرغ (Heart)",
              "أوراق نباتية (Leaf)",
              "معيني هندسي (Diamond)",
              "بدون تفريغ (None)"
            ],
            val: "نجمة وهلال (Crescent & Star)"
          },
          { id: "tasselHoleDiameter", label: "قطر ثقب الخيط / الشرابة (مم)", type: "range", min: 2.5, max: 10, step: 0.5, val: 5 },
          { id: "copies", label: "عدد الفواصل باللوح (1-6)", type: "range", min: 1, max: 6, step: 1, val: 3 }
        ]
      },
      WallClockDial: {
        name: "مولّد مينا الساعات الجدارية البارامتري (Parametric Wall Clock Dial)",
        engine: "AxisLab_ExpandedCatalogEngine",
        params: [
          {
            id: "outerShape",
            label: "شكل الإطار الخارجي للساعة",
            type: "select",
            options: [
              "دائري كلاسيكي (Classic Circle)",
              "مثمن عصري (Octagon)",
              "سداسي هندسي (Hexagon)",
              "وردة مموجة (Scallop)",
              "تروس ميكانيكية (Gear Rim)"
            ],
            val: "دائري كلاسيكي (Classic Circle)"
          },
          { id: "diameter", label: "قطر الساعة الخارجي (مم)", type: "range", min: 120, max: 480, step: 10, val: 260 },
          { id: "centerShaftHole", label: "قطر ثقب ماكينة الساعة المركزية (مم)", type: "range", min: 6, max: 18, step: 0.5, val: 8.5 },
          {
            id: "markerStyle",
            label: "نمط علامات الساعات (12 ساعة)",
            type: "select",
            options: [
              "شرطات هندسية (Geometric Ticks)",
              "أرقام إنجليزية 1-12 (Modern Numerals)",
              "أرقام رومانية I-XII (Roman Numerals)",
              "دوائر ونقاط مفرغة (Cutout Dots)",
              "نجوم ومعينات (Stars & Diamonds)"
            ],
            val: "أرقام إنجليزية 1-12 (Modern Numerals)"
          },
          {
            id: "innerRingStyle",
            label: "نمط قلب المينا الداخلي",
            type: "select",
            options: [
              "مفرغ بالأشعة (Openwork Spokes)",
              "مصمت بنقش حلقات (Solid Rings)",
              "أملس بالكامل (Minimal Clean)"
            ],
            val: "مفرغ بالأشعة (Openwork Spokes)"
          },
          { id: "spokesCount", label: "عدد أذرع التفريغ الشعاعي (4-12)", type: "range", min: 4, max: 12, step: 1, val: 6 }
        ]
      },
      PuzzleTangramSet: {
        name: "مجموعة بازل تانغرام 7 قطع مع إطار (Tangram Puzzle)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "size", label: "مقاس المربع الداخلي (مم)", type: "range", min: 80, max: 300, step: 5, val: 140 },
          { id: "frameBorder", label: "عرض إطار الصينية (مم)", type: "range", min: 6, max: 25, step: 1, val: 12 },
          { id: "pieceGap", label: "خلوص الفصل بين القطع (مم)", type: "range", min: 0.5, max: 6, step: 0.5, val: 2.5 },
          { id: "includeTray", label: "تضمين إطار الحفظ الخارجي", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      JewelryEarringOrganizer: {
        name: "حامل أقراط وإكسسوارات مقوّس (Earring Stand)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "title", label: "عنوان منقوش أعلى الحامل", type: "text", val: "ACCESSORIES" },
          { id: "width", label: "عرض الحامل (مم)", type: "range", min: 80, max: 260, step: 5, val: 140 },
          { id: "height", label: "ارتفاع الحامل (مم)", type: "range", min: 100, max: 300, step: 5, val: 180 },
          { id: "rows", label: "عدد صفوف ثقوب الأقراط", type: "range", min: 2, max: 6, step: 1, val: 4 },
          { id: "cols", label: "عدد أعمدة ثقوب الأقراط", type: "range", min: 2, max: 6, step: 1, val: 4 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 6, step: 0.1, val: 3 }
        ]
      },
      DoorSignHangerPlaque: {
        name: "لوحة باب ومقبض معلقة (Door Hanger Plaque)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "title", label: "العنوان الرئيسي", type: "text", val: "ممنوع الإزعاج" },
          { id: "subtitle", label: "العنوان الفرعي", type: "text", val: "DO NOT DISTURB" },
          { id: "font", label: "نوع ونمط الخط (131 خط)", type: "select", options: ARABIC_CALLIGRAPHY_FONTS, val: ARABIC_CALLIGRAPHY_FONTS[0] },
          { id: "width", label: "عرض اللوحة (مم)", type: "range", min: 70, max: 140, step: 5, val: 95 },
          { id: "height", label: "ارتفاع اللوحة (مم)", type: "range", min: 160, max: 320, step: 5, val: 235 },
          { id: "knobRadius", label: "نصف قطر فتحة المقبض (مم)", type: "range", min: 18, max: 40, step: 1, val: 28 }
        ]
      }
    }
  },

  JoineryAndIndustrial: {
    title: "المفاصل والتروس الصناعية",
    icon: "fa-cogs",
    tools: {
      InvoluteGear: {
        name: "ترس ميكانيكي حقيقي (Involute Gear)",
        engine: "AxisLab_IndustrialMathCore",
        params: [
          { id: "module", label: "موديول السن (Module)", type: "range", min: 1, max: 10, step: 0.5, val: 3 },
          { id: "teeth", label: "عدد الأسنان (Teeth)", type: "range", min: 8, max: 64, step: 1, val: 24 },
          { id: "pressureAngle", label: "زاوية الضغط (درجة)", type: "range", min: 14.5, max: 25, step: 0.5, val: 20 },
          { id: "centerHole", label: "قطر ثقب المحور (مم)", type: "range", min: 2, max: 30, step: 0.5, val: 8 }
        ]
      },
      PlanetaryGearSystem: {
        name: "منظومة تروس كوكبية متكاملة (ISO 53 Sun + Planet + Ring Gear Set)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "module", label: "موديول التعشيق القياسي (ISO Module m)", type: "range", min: 1.5, max: 6, step: 0.25, val: 2.5 },
          { id: "sunTeeth", label: "أسنان الترس الشمسي المركزي (Z_sun)", type: "range", min: 12, max: 36, step: 2, val: 18 },
          { id: "planetTeeth", label: "أسنان الترس الكوكبي (Z_planet)", type: "range", min: 10, max: 28, step: 1, val: 12 },
          { id: "planetsCount", label: "عدد التروس الكوكبية المتماثلة", type: "range", min: 2, max: 6, step: 1, val: 3 },
          { id: "pressureAngle", label: "زاوية الضغط القياسية (Pressure Angle α°)", type: "range", min: 14.5, max: 25, step: 0.5, val: 20 },
          { id: "shaftBore", label: "قطر محور الدوران (Shaft Bore مم)", type: "range", min: 3, max: 20, step: 0.5, val: 6 },
          { id: "backlashMm", label: "خلوص التعشيق الميكانيكي (Backlash مم)", type: "range", min: 0, max: 0.5, step: 0.02, val: 0.12 }
        ]
      },
      RackAndPinionPair: {
        name: "جريدة مسننة وترس قيادة خطي (ISO 53 Linear Rack & Pinion)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "module", label: "الموديول الهندسي (Module m)", type: "range", min: 1.5, max: 8, step: 0.25, val: 3 },
          { id: "pinionTeeth", label: "عدد أسنان ترس القيادة (Pinion Z)", type: "range", min: 10, max: 40, step: 1, val: 16 },
          { id: "rackTeethCount", label: "عدد أسنان الجريدة الخطية (Rack Teeth)", type: "range", min: 6, max: 32, step: 1, val: 14 },
          { id: "rackHeight", label: "ارتفاع جسم الجريدة المسننة (مم)", type: "range", min: 12, max: 60, step: 1, val: 24 },
          { id: "pressureAngle", label: "زاوية الضغط (α°)", type: "range", min: 14.5, max: 25, step: 0.5, val: 20 },
          { id: "boreDiameter", label: "قطر محور ترس القيادة (مم)", type: "range", min: 3, max: 25, step: 0.5, val: 8 },
          { id: "mountHoles", label: "ثقوب تثبيت الجريدة المسننة", type: "range", min: 2, max: 6, step: 1, val: 3 }
        ]
      },
      GenevaDriveMechanism: {
        name: "آلية جنيف للحركة المتقطعة الدقيقة (Geneva Indexing Wheel & Crank)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "slotsCount", label: "عدد محطات التوقف (Indexing Stations N)", type: "range", min: 4, max: 10, step: 1, val: 6 },
          { id: "centerDistance", label: "المسافة المركزية بين المحورين (Center Distance مم)", type: "range", min: 45, max: 160, step: 5, val: 75 },
          { id: "pinRadius", label: "نصف قطر مسمار الدفع (Drive Pin Radius مم)", type: "range", min: 2, max: 10, step: 0.5, val: 4 },
          { id: "shaftBore", label: "قطر ثقب المحور المركزي (مم)", type: "range", min: 4, max: 24, step: 0.5, val: 8 },
          { id: "slotClearance", label: "خلوص مجرى المسمار (Slot Tolerance مم)", type: "range", min: 0.1, max: 0.8, step: 0.05, val: 0.25 }
        ]
      },
      NemaStepperBracket: {
        name: "حاضن وفلانشة محرك خطوي قياسي (NEMA 17 / 23 / 34 Stepper Mount)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          {
            id: "nemaStandard",
            label: "معيار المحرك القياسي (NEMA Standard Frame)",
            type: "select",
            options: [
              "NEMA 17 (42.3mm / Bolt Spacing 31.0mm / Pilot Ø22mm)",
              "NEMA 23 (57.2mm / Bolt Spacing 47.14mm / Pilot Ø38.1mm)",
              "NEMA 34 (86.0mm / Bolt Spacing 69.6mm / Pilot Ø73.0mm)"
            ],
            val: "NEMA 17 (42.3mm / Bolt Spacing 31.0mm / Pilot Ø22mm)"
          },
          { id: "plateMargin", label: "هامش التدعيم حول المحرك (مم)", type: "range", min: 6, max: 35, step: 1, val: 12 },
          { id: "slotTravelMm", label: "شوط الضبط وشد السير (Adjustment Slot Travel مم)", type: "range", min: 0, max: 16, step: 1, val: 6 },
          { id: "thickness", label: "سماكة اللوح للتعشيق (مم)", type: "range", min: 2, max: 10, step: 0.5, val: 4 },
          { id: "addSideGussets", label: "إضافة أكتاف تدعيم مثلثية بزاوية 90°", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      IsoPipeFlange: {
        name: "فلانشة أنابيب وميكانيكا قياسية (DIN / ISO 7005 Bolt-Circle Flange)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "outerDiameter", label: "القطر الخارجي للفلانشة OD (مم)", type: "range", min: 50, max: 350, step: 5, val: 140 },
          { id: "innerBore", label: "قطر التجويف المركزي ID (مم)", type: "range", min: 10, max: 220, step: 2, val: 54 },
          { id: "boltCircleDiameter", label: "قطر دائرة البراغي PCD (مم)", type: "range", min: 30, max: 300, step: 2, val: 105 },
          { id: "boltCount", label: "عدد ثقوب البراغي المحيطية", type: "range", min: 3, max: 16, step: 1, val: 6 },
          { id: "boltHoleDiameter", label: "قطر ثقب البرغي (مم)", type: "range", min: 3, max: 24, step: 0.5, val: 10 },
          { id: "keywayWidth", label: "عرض خابور القفل المركزي (0 = بدون خابور مم)", type: "range", min: 0, max: 16, step: 1, val: 6 }
        ]
      },
      TSlotJoint: {
        name: "مفصل حرف T للبراغي (T-Slot & Cross)",
        engine: "AxisLab_2DPartsEngine",
        params: [
          { id: "partWidth", label: "عرض القطعة (مم)", type: "range", min: 50, max: 300, step: 5, val: 120 },
          { id: "partHeight", label: "ارتفاع القطعة (مم)", type: "range", min: 40, max: 250, step: 5, val: 80 },
          { id: "thickness", label: "سماكة اللوح (1-10 مم)", type: "range", min: 1, max: 10, step: 0.1, val: 3 },
          { id: "boltDiameter", label: "قطر البرغي M (مم)", type: "range", min: 2, max: 8, step: 0.5, val: 3 },
          { id: "nutWidth", label: "عرض الصامولة (مم)", type: "range", min: 4, max: 14, step: 0.1, val: 5.5 },
          { id: "kerf", label: "تعويض الكيرف (مم)", type: "range", min: 0, max: 0.4, step: 0.01, val: 0.15 }
        ]
      },
      TimingBeltPulley: {
        name: "بكرة سير توقيت مسننة GT2 (Timing Pulley)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "teeth", label: "عدد أسنان البكرة", type: "range", min: 12, max: 80, step: 1, val: 24 },
          { id: "pitchMm", label: "خطوة السن Pitch (مم)", type: "range", min: 2, max: 8, step: 0.5, val: 3 },
          { id: "boreDiameter", label: "قطر ثقب المحور (مم)", type: "range", min: 3, max: 25, step: 0.5, val: 8 },
          { id: "lightenHoles", label: "عدد ثقوب التخفيف الشعاعية", type: "range", min: 0, max: 8, step: 1, val: 6 },
          { id: "dShaft", label: "شطف عمود D-Shaft مضاد للانزلاق", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      AdjustableAngleGusset: {
        name: "زاوية تثبيت صناعية ومثلث تقوية (L-Bracket & Gusset)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "legWidth", label: "طول الذراع الأفقية (مم)", type: "range", min: 50, max: 220, step: 5, val: 110 },
          { id: "legHeight", label: "طول الذراع العمودية (مم)", type: "range", min: 50, max: 220, step: 5, val: 110 },
          { id: "armWidth", label: "عرض الذراع (مم)", type: "range", min: 18, max: 60, step: 2, val: 28 },
          { id: "boltDiameter", label: "قطر فتحة البرغي (مم)", type: "range", min: 3, max: 12, step: 0.5, val: 5 },
          { id: "includeGusset", label: "إضافة مثلث التقوية الجانبي", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      BoxFingerJointGauge: {
        name: "مسطرة قياس الكيرف والتعشيق (Kerf Fit Gauge)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "nominalThickness", label: "السماكة الاسمية للوح (مم)", type: "range", min: 1.5, max: 10, step: 0.5, val: 3 },
          { id: "stepMm", label: "مقدار التدرج بين الشقوق (مم)", type: "range", min: 0.05, max: 0.25, step: 0.05, val: 0.1 },
          { id: "slotsCount", label: "عدد شقوق الاختبار", type: "range", min: 5, max: 9, step: 2, val: 7 },
          { id: "slotDepth", label: "عمق الشق (مم)", type: "range", min: 12, max: 35, step: 1, val: 18 }
        ]
      }
    }
  },

  StandsAndArches: {
    title: "الأقواس والستاندات الذكية",
    icon: "fa-archway",
    tools: {
      ParametricArch: {
        name: "قوس / ستاند معماري (11 شكل)",
        engine: "AxisLab_TemplateEngine_Full",
        params: [
          { id: "shapeType", label: "طراز القوس الهندسي", type: "select", options: ["archMosque", "archDome", "archOgee", "archOnion", "archTrefoil", "archStepped", "archNotched", "archBulb", "archSpire", "rect", "circle"], val: "archMosque" },
          { id: "width", label: "عرض القوس (مم)", type: "range", min: 60, max: 500, step: 5, val: 180 },
          { id: "height", label: "ارتفاع القوس (مم)", type: "range", min: 80, max: 600, step: 5, val: 240 },
          { id: "holeType", label: "فتحات التعليق", type: "select", options: ["none", "one", "two", "four"], val: "one" },
          { id: "holeDiameter", label: "قطر الثقب (مم)", type: "range", min: 2, max: 12, step: 0.5, val: 4 },
          { id: "hasBaseSlot", label: "إضافة فتحة قاعدة سفلية", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      SmartStand: {
        name: "ستاند كامل مع قاعدة ذكية (Auto-Shrink)",
        engine: "AxisLab_SmartStandEngine",
        params: [
          { id: "shapeType", label: "شكل اللوحة العلوية", type: "select", options: ["archMosque", "archDome", "archOgee", "rect"], val: "archMosque" },
          { id: "standWidth", label: "عرض الستاند (مم)", type: "range", min: 60, max: 400, step: 5, val: 160 },
          { id: "standHeight", label: "ارتفاع الستاند (مم)", type: "range", min: 80, max: 500, step: 5, val: 210 },
          { id: "baseDepth", label: "عمق القاعدة السفلية (مم)", type: "range", min: 30, max: 150, step: 5, val: 65 },
          { id: "thickness", label: "سماكة المادة (1-10 مم)", type: "range", min: 1, max: 10, step: 0.1, val: 3 },
          { id: "tabsCount", label: "عدد ألسنة التعشيق", type: "range", min: 1, max: 6, step: 1, val: 2 },
          { id: "tabWidth", label: "عرض لسان التعشيق (مم)", type: "range", min: 10, max: 80, step: 2, val: 30 }
        ]
      },
      LaptopErgonomicStand: {
        name: "ستاند لابتوب هندسي مفرغ للتهوية (Ergonomic Press-Fit Laptop Riser)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "width", label: "عرض اللابتوب / المسافة بين القائمين (مم)", type: "range", min: 140, max: 360, step: 10, val: 230 },
          { id: "depth", label: "عمق القائم الجانبي (مم)", type: "range", min: 140, max: 320, step: 10, val: 220 },
          { id: "rearHeight", label: "الارتفاع الخلفي للستاند (مم)", type: "range", min: 70, max: 220, step: 5, val: 125 },
          { id: "frontLipHeight", label: "ارتفاع حافة الإمساك الأمامية (مم)", type: "range", min: 14, max: 45, step: 1, val: 22 },
          { id: "thickness", label: "سماكة الخشب / الأكريليك (مم)", type: "range", min: 3, max: 12, step: 0.5, val: 5 },
          { id: "kerf", label: "تعويض الكيرف Kerf (مم)", type: "range", min: 0, max: 0.4, step: 0.01, val: 0.15 }
        ]
      },
      HeadphoneArchStand: {
        name: "حامل سماعات رأس مقوّس (Headphone Stand)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "height", label: "ارتفاع الحامل (مم)", type: "range", min: 180, max: 340, step: 5, val: 250 },
          { id: "baseWidth", label: "عرض القاعدة المتقاطعة (مم)", type: "range", min: 90, max: 200, step: 5, val: 135 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 3, max: 12, step: 0.5, val: 5 },
          { id: "kerf", label: "تعويض الكيرف Kerf (مم)", type: "range", min: 0, max: 0.4, step: 0.01, val: 0.15 }
        ]
      },
      BookCookbookEasel: {
        name: "حامل مصحف وكتب متعشق (Book / Quran Easel)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "width", label: "عرض اللوح (مم)", type: "range", min: 110, max: 300, step: 5, val: 175 },
          { id: "height", label: "ارتفاع اللوح (مم)", type: "range", min: 140, max: 360, step: 5, val: 230 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 3, max: 12, step: 0.5, val: 5 },
          { id: "kerf", label: "تعويض الكيرف Kerf (مم)", type: "range", min: 0, max: 0.4, step: 0.01, val: 0.15 }
        ]
      }
    }
  },

  Layered3DAndPatterns: {
    title: "الطبقات ثلاثية الأبعاد والزخارف",
    icon: "fa-layer-group",
    tools: {
      Layered3DMandala: {
        name: "ماندالا طبوغرافية متعددة الطبقات (3D)",
        engine: "AxisLab_Layered3DEngine",
        params: [
          { id: "layersCount", label: "عدد الطبقات المتراكبة", type: "range", min: 2, max: 10, step: 1, val: 5 },
          { id: "baseRadius", label: "نصف القطر الأساسي (مم)", type: "range", min: 50, max: 250, step: 5, val: 110 },
          { id: "petalsCount", label: "عدد البتلات الزخرفية", type: "range", min: 6, max: 24, step: 2, val: 12 },
          { id: "holeRadius", label: "نصف قطر الثقب المركزي (مم)", type: "range", min: 0, max: 40, step: 1, val: 10 },
          { id: "addPins", label: "إضافة ثقوب توجيه (Alignment Pins)", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      IslamicPatternsLayered: {
        name: "الزخارف الإسلامية (Islamic Patterns)",
        engine: "AxisLab_IslamicPatternsEngine",
        params: [
          {
            id: "patternType",
            label: "نوع الزخرفة الإسلامية (Pattern Type)",
            type: "select",
            options: ISLAMIC_PATTERN_OPTIONS,
            val: ISLAMIC_PATTERN_OPTIONS[0]
          },
          { id: "width", label: "عرض اللوح (مم)", type: "range", min: 80, max: 800, step: 10, val: 240 },
          { id: "height", label: "ارتفاع اللوح (مم)", type: "range", min: 80, max: 800, step: 10, val: 290 },
          { id: "size", label: "حجم وحدة الزخرفة (مم)", type: "range", min: 20, max: 120, step: 2, val: 44 },
          { id: "patternDensity", label: "كثافة تكرار الشبكة (Pattern Density — الصفوف والأعمدة)", type: "range", min: 0.5, max: 2.5, step: 0.05, val: 1.0 },
          { id: "spacing", label: "المسافة الفاصلة (مم)", type: "range", min: 0, max: 30, step: 0.5, val: 0 },
          { id: "margin", label: "هامش الإطار الآمن (مم)", type: "range", min: 5, max: 40, step: 1, val: 12 }
        ]
      },
      IslamicMashrabiya: {
        name: "قاطع مشربية إسلامي (Girih)",
        engine: "AxisLab_IslamicPatternsEngine",
        params: [
          {
            id: "patternType",
            label: "نوع الزخرفة الإسلامية (Pattern Type)",
            type: "select",
            options: ISLAMIC_PATTERN_OPTIONS,
            val: ISLAMIC_PATTERN_OPTIONS[0]
          },
          { id: "width", label: "عرض اللوح (مم)", type: "range", min: 100, max: 800, step: 10, val: 240 },
          { id: "height", label: "ارتفاع اللوح (مم)", type: "range", min: 100, max: 800, step: 10, val: 290 },
          { id: "starSize", label: "حجم الوحدة الزخرفية (مم)", type: "range", min: 20, max: 100, step: 2, val: 48 },
          { id: "patternDensity", label: "كثافة تكرار الشبكة (Pattern Density — الصفوف والأعمدة)", type: "range", min: 0.5, max: 2.5, step: 0.05, val: 1.0 },
          { id: "gap", label: "سماكة الجسور بين الوحدات (Web Thickness مم)", type: "range", min: 0, max: 18, step: 0.2, val: 0 },
          { id: "unitWebThickness", label: "سماكة خط الوحدة الداخلية (Unit Web Thickness مم)", type: "range", min: 0, max: 16, step: 0.2, val: 0 },
          { id: "margin", label: "هامش الإطار الآمن (مم)", type: "range", min: 5, max: 40, step: 1, val: 12 }
        ]
      },
      LivingHinge: {
        name: "مفصلة خشبية مرنة (Living Hinge)",
        engine: "AxisLab_LivingHingeEngine",
        params: [
          { id: "coverWidth", label: "عرض الغلاف الواحد (مم)", type: "range", min: 40, max: 300, step: 5, val: 110 },
          { id: "coverHeight", label: "ارتفاع الغلاف (مم)", type: "range", min: 50, max: 400, step: 5, val: 160 },
          { id: "hingeWidth", label: "عرض منطقة الانحناء (مم)", type: "range", min: 15, max: 80, step: 1, val: 30 },
          { id: "gap", label: "المسافة بين خطوط القص (مم)", type: "range", min: 1, max: 5, step: 0.5, val: 2 },
          { id: "cutLength", label: "طول خط القص (مم)", type: "range", min: 8, max: 40, step: 1, val: 16 },
          { id: "bridgeLength", label: "طول جسر الأمان (مم)", type: "range", min: 1.5, max: 8, step: 0.5, val: 3 }
        ]
      },
      VoronoiCellularPanel: {
        name: "لوحة خلايا ميكانيكية وميتا-ماتيريال (Honeycomb / Auxetic / IsoGrid)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          {
            id: "cellTopology",
            label: "طوبولوجيا الخلية الهندسية (Metamaterial Topology)",
            type: "select",
            options: [
              "Hexagonal Structural Honeycomb (خلية سداسية إنشائية)",
              "Auxetic Re-Entrant Bowtie (ميتا-ماتيريال معامل بواسون سالب)",
              "Aerospace Triangular IsoGrid (شبكة جمالون مثلثية فضائية)"
            ],
            val: "Hexagonal Structural Honeycomb (خلية سداسية إنشائية)"
          },
          { id: "width", label: "عرض اللوح الإنشائي (مم)", type: "range", min: 80, max: 600, step: 10, val: 240 },
          { id: "height", label: "ارتفاع اللوح الإنشائي (مم)", type: "range", min: 80, max: 600, step: 10, val: 180 },
          { id: "cellSize", label: "مقاس الخلية الهندسية (Cell Pitch مم)", type: "range", min: 14, max: 80, step: 2, val: 28 },
          { id: "strutWidth", label: "سماكة الجسر الحامل بين الخلايا (Strut Rib مم)", type: "range", min: 2, max: 14, step: 0.5, val: 4 },
          { id: "frameMargin", label: "عرض الإطار المحيطي المقوى (مم)", type: "range", min: 6, max: 35, step: 1, val: 12 }
        ]
      },
      ParametricWaffleGrid: {
        name: "هيكل وافل ثلاثي الأبعاد متقاطع (3D Interlocking Waffle Structural Grid)",
        engine: "AxisLab_SpecializedEngineeringEngines",
        params: [
          { id: "spanX", label: "طول ضلع شبكة الوافل X (مم)", type: "range", min: 80, max: 450, step: 10, val: 200 },
          { id: "spanY", label: "عرض ضلع شبكة الوافل Y (مم)", type: "range", min: 80, max: 450, step: 10, val: 160 },
          { id: "baseHeight", label: "الارتفاع الأساسي للضلع Z (مم)", type: "range", min: 30, max: 140, step: 5, val: 50 },
          { id: "waveAmplitude", label: "موجة الانحناء الطبوغرافي العلوي (مم)", type: "range", min: 0, max: 45, step: 1, val: 14 },
          { id: "ribsXCount", label: "عدد الأعصاب الطولية (X-Ribs)", type: "range", min: 2, max: 8, step: 1, val: 4 },
          { id: "ribsYCount", label: "عدد الأعصاب العرضية (Y-Ribs)", type: "range", min: 2, max: 8, step: 1, val: 4 },
          { id: "thickness", label: "سماكة اللوح للتعشيق المتصالب (مم)", type: "range", min: 1.5, max: 10, step: 0.1, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.4, step: 0.01, val: 0.15 }
        ]
      },
      ParametricTopographyLayers: {
        name: "طبقات تضاريس جبلية ثلاثية الأبعاد (Topography Stack)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "layersCount", label: "عدد الطبقات المتراكبة", type: "range", min: 3, max: 8, step: 1, val: 5 },
          { id: "outerRadius", label: "نصف قطر الطبقة الكبرى (مم)", type: "range", min: 40, max: 150, step: 5, val: 75 },
          { id: "lobes", label: "عدد التموجات التضاريسية", type: "range", min: 2, max: 9, step: 1, val: 5 },
          { id: "wobble", label: "حدة التعرج العضوي", type: "range", min: 0.04, max: 0.28, step: 0.02, val: 0.16 },
          { id: "alignmentHoles", label: "ثقوب محاذاة التجميع", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      OpticalGuillocheRosette: {
        name: "قرص غيوشيه وموجات بصرية (Guilloche Rosette)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "outerRadius", label: "نصف قطر القرص (مم)", type: "range", min: 50, max: 240, step: 5, val: 100 },
          { id: "petals", label: "عدد دورات الموجة", type: "range", min: 5, max: 24, step: 1, val: 12 },
          { id: "waveLayers", label: "عدد طبقات الحفر الموجي", type: "range", min: 3, max: 10, step: 1, val: 6 },
          { id: "centerCutout", label: "تفريغ دائرة مركزية", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      }
    }
  },

  MegaMathEngines: {
    title: "الإضافات الهندسية الكبرى (Mega Math)",
    icon: "fa-lightbulb",
    tools: {
      ParametricLantern: {
        name: "فانوس هرمي مضلع (3D to 2D)",
        engine: "AxisLab_MegaMathEngines_Full",
        params: [
          { id: "sides", label: "عدد الأضلاع", type: "range", min: 3, max: 12, step: 1, val: 6 },
          { id: "bottomRadius", label: "نصف قطر القاعدة (مم)", type: "range", min: 40, max: 250, step: 5, val: 90 },
          { id: "topRadius", label: "نصف قطر الفتحة العلوية (مم)", type: "range", min: 20, max: 180, step: 5, val: 45 },
          { id: "height", label: "الارتفاع (مم)", type: "range", min: 60, max: 400, step: 5, val: 180 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1, max: 10, step: 0.5, val: 3 },
          { id: "addHandle", label: "إضافة مقبض تعليق", type: "select", options: ["نعم", "لا"], val: "نعم" }
        ]
      },
      SteppedOrganizer: {
        name: "منظم مكاتب ومكياج متدرج بتعشيق أصابع كامل",
        engine: "AxisLab_MegaMathEngines_Full",
        params: [
          { id: "width", label: "عرض المنظم (مم)", type: "range", min: 60, max: 400, step: 5, val: 180 },
          { id: "depth", label: "عمق المنظم (مم)", type: "range", min: 60, max: 400, step: 5, val: 150 },
          { id: "baseHeight", label: "ارتفاع الدرجة الواحدة (مم)", type: "range", min: 20, max: 120, step: 5, val: 45 },
          { id: "stepWidth", label: "عمق الدرجة الواحدة (مم)", type: "range", min: 20, max: 100, step: 5, val: 40 },
          { id: "stepCount", label: "عدد الدرجات (الطوابق)", type: "range", min: 2, max: 6, step: 1, val: 3 },
          { id: "thickness", label: "سماكة الخشب (مم)", type: "range", min: 1.5, max: 10, step: 0.5, val: 3 },
          { id: "kerf", label: "تعويض شعاع الليزر Kerf (مم)", type: "range", min: 0, max: 0.5, step: 0.01, val: 0.15 },
          {
            id: "fingerMode",
            label: "نمط أصابع تعشيق الزوايا (Auto Comb Fingers)",
            type: "select",
            options: [
              "تلقائي ذكي (Auto Comb Fingers)",
              "أصابع دقيقة متقاربة (Fine Comb)",
              "أصابع عريضة سريعة (Wide Comb)"
            ],
            val: "تلقائي ذكي (Auto Comb Fingers)"
          }
        ]
      },
      PerpetualCalendarDial: {
        name: "قرص تقويم وساعة قطبية مسننة",
        engine: "AxisLab_MegaMathEngines_Full",
        params: [
          { id: "outerRadius", label: "نصف القطر الخارجي (مم)", type: "range", min: 50, max: 250, step: 5, val: 120 },
          { id: "ringWidth", label: "عرض الحلقة (مم)", type: "range", min: 15, max: 80, step: 2, val: 35 },
          { id: "teethCount", label: "عدد المسننات", type: "range", min: 7, max: 60, step: 1, val: 31 },
          { id: "labelsArray", label: "نصوص القرص (مفصولة بفاصلة)", type: "text", val: "1,2,3,4,5,6,7,8,9,10,11,12" }
        ]
      },
      CakeStandBase: {
        name: "ستاند كيك وحلويات متعدد الطوابق",
        engine: "AxisLab_MegaMathEngines_Full",
        params: [
          { id: "tiersCount", label: "عدد الطوابق", type: "range", min: 1, max: 6, step: 1, val: 3 },
          { id: "bottomRadius", label: "نصف قطر الطابق السفلي (مم)", type: "range", min: 80, max: 300, step: 5, val: 140 },
          { id: "topRadius", label: "نصف قطر الطابق العلوي (مم)", type: "range", min: 40, max: 180, step: 5, val: 70 },
          { id: "totalHeight", label: "الارتفاع الكلي (مم)", type: "range", min: 100, max: 500, step: 10, val: 260 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 1, max: 10, step: 0.5, val: 3 }
        ]
      },
      WaveHalftone: {
        name: "لوحة هافتون وحفر ليزري متقدم (Pro Vector Halftone & FM Engraver)",
        engine: "AxisLab_MegaMathEngines_Full",
        params: [
          { id: "imageFile", label: "صورة مرجعية للحفر (PNG/JPG/WEBP)", type: "file" },
          { id: "width", label: "عرض اللوحة (مم)", type: "range", min: 60, max: 600, step: 10, val: 220 },
          { id: "height", label: "ارتفاع اللوحة (مم)", type: "range", min: 60, max: 600, step: 10, val: 160 },
          {
            id: "style",
            label: "نمط التشكيل الهندسي للحفر (Halftone & Engrave Topology)",
            type: "select",
            options: [
              "dots (نقاط هافتون دائرية قياسية)",
              "hexagons (خلايا سداسية متراصة Honeycomb)",
              "diamonds (معينات مطبعية بزاوية 45°)",
              "waveModulation (موجات حفر متصلة FM/AM Sine)",
              "spiralEngrave (حلزون حفر متصل Single-Line Spiral)",
              "crossHatch (تظليل هندسي متقاطع 4 طبقات)",
              "lines (خطوط مسح ليزري متغيرة الكثافة)"
            ],
            val: "dots (نقاط هافتون دائرية قياسية)"
          },
          {
            id: "gridTopology",
            label: "توزيع الشبكة الهندسية (Screen Lattice)",
            type: "select",
            options: [
              "Hexagonal Staggered (سداسي متداخل احترافي 60°)",
              "Rotated Screen 45° (شبكة مطبعية مائلة)",
              "Orthogonal Grid (شبكة متعامدة قياسية)"
            ],
            val: "Hexagonal Staggered (سداسي متداخل احترافي 60°)"
          },
          { id: "resolution", label: "خطوة الشبكة / المسافة بين المسارات (Pitch مم)", type: "range", min: 1.5, max: 18, step: 0.5, val: 4.5 },
          { id: "maxScale", label: "الحجم الأقصى للعنصر / سعة الموجة (مم)", type: "range", min: 0.6, max: 8, step: 0.1, val: 2.1 },
          { id: "gamma", label: "منحنى التدرج الضوئي للحفر (Gamma Curve)", type: "range", min: 0.4, max: 2.5, step: 0.05, val: 1.15 },
          { id: "contrastBoost", label: "تعزيز حدة التفاصيل والحواف (Unsharp Detail %)", type: "range", min: -30, max: 100, step: 5, val: 25 },
          { id: "invertTone", label: "عكس التدرج الضوئي (حفر سالب / أكريليك أسود)", type: "select", options: ["لا", "نعم"], val: "لا" },
          {
            id: "cutSilhouette",
            label: "شكل إطار القص الخارجي (Outer Cut Contour)",
            type: "select",
            options: [
              "إطار مستطيل (Rectangle Frame)",
              "قص على حدود الصورة الشفافة (Auto Alpha Contour)",
              "ميدالية دائرية (Circular Medallion)",
              "بدون إطار قص (Engrave Only)"
            ],
            val: "إطار مستطيل (Rectangle Frame)"
          }
        ]
      },
      SundialCompassPlate: {
        name: "ساعة شمسية وبوصلة فلكية (Sundial & Gnomon)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "radius", label: "نصف قطر القرص الفلكي (مم)", type: "range", min: 60, max: 220, step: 5, val: 100 },
          { id: "latitude", label: "خط العرض الجغرافي (درجة°)", type: "range", min: 10, max: 70, step: 1, val: 25 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 8, step: 0.5, val: 3 },
          { id: "kerf", label: "تعويض الكيرف Kerf (مم)", type: "range", min: 0, max: 0.4, step: 0.01, val: 0.15 }
        ]
      },
      GeodesicLampShade: {
        name: "أباجورة ومصباح هندسي بأضلاع متشابكة (Ribbed Lamp Shade)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "height", label: "ارتفاع الأباجورة (مم)", type: "range", min: 120, max: 360, step: 10, val: 210 },
          { id: "radius", label: "أقصى نصف قطر (مم)", type: "range", min: 55, max: 180, step: 5, val: 105 },
          { id: "ribsCount", label: "عدد الأضلاع الجانبية", type: "range", min: 6, max: 16, step: 1, val: 10 },
          { id: "socketDiameter", label: "قطر فتحة حامل اللمبة (مم)", type: "range", min: 24, max: 60, step: 2, val: 40 },
          { id: "thickness", label: "سماكة المادة (مم)", type: "range", min: 2, max: 6, step: 0.5, val: 3 },
          { id: "kerf", label: "تعويض الكيرف Kerf (مم)", type: "range", min: 0, max: 0.4, step: 0.01, val: 0.15 }
        ]
      }
    }
  },

  ImageToVector: {
    title: "تتبع الصور والـ CAM (Tracing & DXF)",
    icon: "fa-vector-square",
    tools: {
      ExternalDxfTool: {
        name: "استيراد ملف DXF خارجي (CAD to SVG/Nest)",
        engine: "AxisLab_ExternalDxfEngine",
        params: [
          { id: "dxfFile", label: "اختر ملف كاد خارجي (.DXF)", type: "file" },
          { id: "width", label: "العرض القياسي (مم - 0 للأبعاد الأصلية)", type: "range", min: 0, max: 800, step: 5, val: 0 },
          { id: "layerMode", label: "تصنيف طبقات الليزر", type: "select", options: ["تلقائي حسب طبقات الملف (AUTO)", "قص كامل (CUT)", "ترقيم كامل (SCORE)", "حفر كامل (ENGRAVE)"], val: "تلقائي حسب طبقات الملف (AUTO)" },
          { id: "addFrame", label: "إطار قص خارجي إضافي", type: "select", options: ["لا", "نعم"], val: "لا" }
        ]
      },
      ImageTracerTool: {
        name: "تحويل الصور إلى فيكتور وحفر احترافي (Pro Vector & Laser Engraving Tracer)",
        engine: "AxisLab_ImageToVectorEngine",
        params: [
          { id: "imageFile", label: "اختر صورة للتتبع أو الحفر (PNG/JPG/WEBP/SVG)", type: "file" },
          {
            id: "traceMode",
            label: "طور التتبع والحفر الليزري",
            type: "select",
            options: [
              "Black & White (Potrace)",
              "Outline Cut Only",
              "Stencil Laser Cut (Bridges)",
              "Multi-Layer 3D Colors",
              "Edges / Line Art (Sobel)",
              "Engrave Cross-Hatch (تظليل حفر)",
              "Halftone Laser Dots (هافتون نقاط ودوائر حفر)",
              "FM Wave Scanlines (حفر موجي متصل عالي السرعة)",
              "Dithered Stipple Engrave (تنقيط ليزري فلويد-شتاينبرغ)"
            ],
            val: "Black & White (Potrace)"
          },
          { id: "threshold", label: "حساسية عزل الخلفية (Threshold)", type: "range", min: 20, max: 240, step: 2, val: 128 },
          { id: "contrast", label: "تعزيز التباين والوضوح (Contrast)", type: "range", min: -50, max: 100, step: 5, val: 15 },
          { id: "engravePitchMm", label: "كثافة/خطوة الحفر والهافتون (Engrave Pitch مم)", type: "range", min: 1.2, max: 10, step: 0.2, val: 2.8 },
          { id: "colorCount", label: "عدد الطبقات اللونية", type: "range", min: 2, max: 8, step: 1, val: 4 },
          { id: "width", label: "عرض التصميم (مم)", type: "range", min: 40, max: 500, step: 5, val: 180 },
          { id: "smoothing", label: "تنعيم المنحنيات (Smoothing)", type: "range", min: 0, max: 3, step: 0.5, val: 1 },
          { id: "cornerSharpness", label: "حساسية الزوايا الحادة (Corner Threshold °)", type: "range", min: 45, max: 135, step: 5, val: 85 },
          { id: "turdSize", label: "تصفية الشوائب النقطية (Speckle Filter)", type: "range", min: 0, max: 25, step: 1, val: 2 },
          { id: "morphologyOffset", label: "تسميك/ترقيق المسارات (Morphology px)", type: "range", min: -2, max: 2, step: 1, val: 0 },
          { id: "curveMode", label: "نمط مسارات الـ SVG", type: "select", options: ["منحنيات بيزيه ذكية مع حفظ الزوايا (Smart Potrace Bezier)", "منحنيات بيزيه ناعمة (Cubic Bezier)", "مضلعات دقيقة (Polylines)"], val: "منحنيات بيزيه ذكية مع حفظ الزوايا (Smart Potrace Bezier)" },
          { id: "invert", label: "عكس المناطق (Invert)", type: "select", options: ["لا", "نعم"], val: "لا" },
          { id: "addFrame", label: "إطار قص خارجي (Cut Frame)", type: "select", options: ["لا", "نعم"], val: "لا" }
        ]
      },
      QrCodeStencilFrame: {
        name: "إطار وقالب ستنسل لرموز المسح (QR Stencil Frame)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "size", label: "مقاس الإطار المربع (مم)", type: "range", min: 80, max: 260, step: 5, val: 140 },
          { id: "margin", label: "هامش الحافة (مم)", type: "range", min: 10, max: 35, step: 1, val: 16 },
          { id: "gridDensity", label: "كثافة شبكة الستنسل", type: "range", min: 5, max: 11, step: 2, val: 7 },
          { id: "label", label: "نص أسفل الإطار", type: "text", val: "SCAN ME" }
        ]
      },
      VectorRegistrationJig: {
        name: "زاوية ضبط ومحاذاة الليزر بمسطرة (Alignment Jig)",
        engine: "AxisLab_NewSectorShapesEngine",
        params: [
          { id: "width", label: "طول المحور X (مم)", type: "range", min: 100, max: 400, step: 10, val: 220 },
          { id: "height", label: "طول المحور Y (مم)", type: "range", min: 100, max: 360, step: 10, val: 180 },
          { id: "armWidth", label: "عرض ذراع المسطرة (مم)", type: "range", min: 20, max: 60, step: 2, val: 34 },
          { id: "tickStepMm", label: "خطوة تدريج المسطرة (مم)", type: "range", min: 5, max: 20, step: 5, val: 10 },
          { id: "clampBoltMm", label: "قطر ثقوب التثبيت (مم)", type: "range", min: 3, max: 10, step: 0.5, val: 5 }
        ]
      }
    }
  }
};
