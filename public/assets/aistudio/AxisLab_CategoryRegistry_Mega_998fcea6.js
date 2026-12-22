/**
 * AXIS LAB PRO - Master Category Registry & API (1000x Edition)
 * السجل المركزي لتصنيفات البرنامج
 * يربط الواجهة البسيطة بالمحركات الرياضية المعقدة لتسهيل الاستخدام
 */

const CategoriesConfig = {
    // 1. قسم الأسماء والتغريسات
    NamesAndToppers: {
        title: "الأسماء والتغريسات",
        icon: "fa-font",
        tools: {
            ClassicTopper: {
                name: "تغريسة اسم كلاسيكية",
                engine: "AxisLab_OffsetEngine",
                params: ["text", "font", "fontSize", "offset", "addStick", "stickLength"]
            },
            HoopTopper: {
                name: "اسم داخل طوق (Hoop)",
                engine: "AxisLab_HoopEngine",
                params: ["text", "font", "fontSize", "hoopDiameter", "hoopThickness", "offset"]
            }
        }
    },

    // 2. قسم الصناديق والعلب
    BoxesAndEnclosures: {
        title: "الصناديق والعلب",
        icon: "fa-box",
        tools: {
            FingerJointBox: {
                name: "صندوق تعشيق قياسي (مغلق/مفتوح)",
                engine: "AxisLab_BoxMakerEngine",
                params: ["width", "depth", "height", "thickness", "kerf", "bumpSize", "isClosed"]
            },
            SlidingLidBox: {
                name: "صندوق بغطاء سحّاب",
                engine: "AxisLab_VectorBoxEngine",
                params: ["width", "depth", "height", "thickness", "kerf"]
            },
            BoxDividers: {
                name: "فواصل وتقسيمات داخلية",
                engine: "AxisLab_VectorBoxEngine",
                params: ["width", "depth", "height", "thickness", "rows", "cols"]
            }
        }
    },

    // 3. قسم الأقواس والستاندات
    StandsAndArches: {
        title: "الأقواس والستاندات",
        icon: "fa-archway",
        tools: {
            ParametricArch: {
                name: "قوس / ستاند هندسي",
                engine: "AxisLab_TemplateEngine_Full",
                params: [
                    "archType",
                    "width", "height", 
                    "holeType", "holeDiameter", "holeMargin",
                    "addDoubleBorder", "doubleBorderGap"
                ]
            },
            SmartBase: {
                name: "قاعدة ستاند ذكية",
                engine: "AxisLab_SmartStandEngine",
                params: ["standWidth", "baseDepth", "thickness", "tabsCount", "tabWidth"]
            }
        }
    },

    // 4. قسم الزخارف والهندسة المعقدة
    PatternsAndMath: {
        title: "الزخارف والهندسة المعقدة",
        icon: "fa-draw-polygon",
        tools: {
            LivingHinge: {
                name: "مفصلة خشبية مرنة",
                engine: "AxisLab_LivingHingeEngine",
                params: ["width", "height", "gap", "cutLength", "bridgeLength"]
            },
            IslamicMashrabiya: {
                name: "قاطع مشربية إسلامي",
                engine: "AxisLab_IslamicPatterns",
                params: ["width", "height", "starSize", "gap"]
            },
            LayeredMandala: {
                name: "ماندالا ثلاثية الأبعاد",
                engine: "AxisLab_GenerativeMandala",
                params: ["layersCount", "baseRadius", "petalsCount"]
            },
            JigsawPuzzle: {
                name: "قطعة بازل متداخلة",
                engine: "AxisLab_TemplateEngine_Full",
                params: ["width", "height", "tabSize", "top", "right", "bottom", "left"]
            }
        }
    },

    // ==========================================
    // 5. الإضافات الجبارة (Mega Math Engines)
    // ==========================================

    // أ. قسم الفوانيس ووحدات الإضاءة
    LanternsAndLamps: {
        title: "الفوانيس ووحدات الإضاءة",
        icon: "fa-lightbulb",
        tools: {
            ParametricLantern: {
                name: "فانوس هرمي (3D to 2D)",
                engine: "AxisLab_MegaMathEngines",
                params: ["bottomWidth", "topWidth", "height", "thickness"]
            }
        }
    },

    // ب. قسم المنظمات (المكاتب والمكياج)
    OrganizersAndTrays: {
        title: "منظمات المكاتب والمكياج",
        icon: "fa-layer-group",
        tools: {
            SteppedOrganizer: {
                name: "جدار منظم متدرج",
                engine: "AxisLab_MegaMathEngines",
                params: ["depth", "baseHeight", "stepWidth", "stepHeightCount", "thickness"]
            }
        }
    },

    // ج. قسم التقويم الدائم والساعات
    CalendarsAndClocks: {
        title: "التقويم الدائم والساعات",
        icon: "fa-clock",
        tools: {
            PerpetualCalendarDial: {
                name: "قرص تقويم مسنن",
                engine: "AxisLab_MegaMathEngines",
                params: ["radius", "teethCount", "holeRadius"]
            }
        }
    },

    // د. قسم ستاندات الحلويات (متعددة الطوابق)
    MultiTierStands: {
        title: "ستاندات الكيك والحلويات",
        icon: "fa-birthday-cake",
        tools: {
            CakeStandBase: {
                name: "قاعدة ستاند متصالبة (X-Base)",
                engine: "AxisLab_MegaMathEngines",
                params: ["width", "height", "thickness"]
            }
        }
    },

    // هـ. قسم فن الهافتون (Vector Halftone)
    HalftoneArt: {
        title: "فن الهافتون الفيكتوري",
        icon: "fa-border-all",
        tools: {
            WaveHalftone: {
                name: "لوحة هافتون هندسية",
                engine: "AxisLab_MegaMathEngines",
                params: ["width", "height", "resolution", "maxRadius"]
            }
        }
    }
};

module.exports = { CategoriesConfig };