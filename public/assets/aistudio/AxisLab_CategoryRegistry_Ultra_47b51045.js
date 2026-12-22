/**
 * AXIS LAB PRO - Master Category Registry & API (10,000x Edition)
 * السجل المركزي مزود بكافة البارامترات والاحتمالات للإضافات الرياضية
 */

const CategoriesConfig = {
    // [الأقسام السابقة: الأسماء، الصناديق، الأقواس، الهندسة المعقدة]
    // ...

    // ==========================================
    // 5. الإضافات الجبارة (Mega Math Engines - Ultra Params)
    // ==========================================

    LanternsAndLamps: {
        title: "الفوانيس ووحدات الإضاءة",
        icon: "fa-lightbulb",
        tools: {
            ParametricLantern: {
                name: "فانوس هرمي (3D to 2D)",
                engine: "AxisLab_MegaMathEngines_Full",
                params: [
                    {id:"sides", label:"عدد الأضلاع", type:"range", min:3, max:12, val:6},
                    {id:"bottomRadius", label:"نصف قطر القاعدة (مم)", type:"range", min:50, max:300, val:100},
                    {id:"topRadius", label:"نصف قطر الفتحة العلوية (مم)", type:"range", min:20, max:200, val:50},
                    {id:"height", label:"الارتفاع (مم)", type:"range", min:50, max:500, val:200},
                    {id:"thickness", label:"سماكة الخشب (مم)", type:"range", min:1, max:10, val:3},
                    {id:"addHandle", label:"إضافة مقبض تعليق", type:"select", options:["نعم", "لا"]}
                ]
            }
        }
    },

    OrganizersAndTrays: {
        title: "منظمات المكاتب والمكياج",
        icon: "fa-layer-group",
        tools: {
            SteppedOrganizer: {
                name: "جدار منظم متدرج",
                engine: "AxisLab_MegaMathEngines_Full",
                params: [
                    {id:"width", label:"عرض المنظم (مم)", type:"range", min:50, max:400, val:200},
                    {id:"depth", label:"عمق المنظم (مم)", type:"range", min:50, max:400, val:150},
                    {id:"baseHeight", label:"ارتفاع الدرجة الواحدة (مم)", type:"range", min:20, max:150, val:50},
                    {id:"stepWidth", label:"عمق الدرجة الواحدة (مم)", type:"range", min:20, max:150, val:50},
                    {id:"stepCount", label:"عدد الدرجات (طوابق)", type:"range", min:2, max:8, val:3},
                    {id:"thickness", label:"سماكة الخشب (مم)", type:"range", min:1, max:10, val:3}
                ]
            }
        }
    },

    CalendarsAndClocks: {
        title: "التقويم الدائم والساعات",
        icon: "fa-clock",
        tools: {
            PerpetualCalendarDial: {
                name: "قرص تقويم قطبي",
                engine: "AxisLab_MegaMathEngines_Full",
                params: [
                    {id:"outerRadius", label:"القطر الخارجي (مم)", type:"range", min:50, max:300, val:150},
                    {id:"ringWidth", label:"سماكة الحلقة (مم)", type:"range", min:10, max:100, val:40},
                    {id:"teethCount", label:"عدد المسننات (ترس)", type:"range", min:7, max:60, val:31},
                    {id:"labelsArray", label:"نصوص القرص (مفصولة بفاصلة)", type:"text"}
                ]
            }
        }
    },

    MultiTierStands: {
        title: "ستاندات الكيك والحلويات",
        icon: "fa-birthday-cake",
        tools: {
            CakeStandBase: {
                name: "ستاند متدرج (Multi-Tier)",
                engine: "AxisLab_MegaMathEngines_Full",
                params: [
                    {id:"tiersCount", label:"عدد الطوابق", type:"range", min:1, max:7, val:3},
                    {id:"bottomRadius", label:"نصف قطر القاعدة السفلية", type:"range", min:100, max:400, val:200},
                    {id:"topRadius", label:"نصف قطر القاعدة العلوية", type:"range", min:50, max:200, val:80},
                    {id:"totalHeight", label:"الارتفاع الكلي (مم)", type:"range", min:100, max:600, val:300},
                    {id:"thickness", label:"سماكة الخشب (مم)", type:"range", min:1, max:10, val:3}
                ]
            }
        }
    },

    HalftoneArt: {
        title: "فن الهافتون الفيكتوري",
        icon: "fa-border-all",
        tools: {
            WaveHalftone: {
                name: "لوحة هافتون فنية",
                engine: "AxisLab_MegaMathEngines_Full",
                params: [
                    {id:"width", label:"عرض اللوحة (مم)", type:"range", min:100, max:1000, val:300},
                    {id:"height", label:"ارتفاع اللوحة (مم)", type:"range", min:100, max:1000, val:200},
                    {id:"style", label:"نوع التشكيل", type:"select", options:["نقاط (Dots)", "خطوط (Lines)", "ألماس (Diamonds)"]},
                    {id:"resolution", label:"دقة التشكيل (Resolution)", type:"range", min:2, max:20, val:5},
                    {id:"maxScale", label:"الحد الأقصى للتكبير", type:"range", min:1, max:10, step:0.1, val:2.5}
                ]
            }
        }
    }
};

module.exports = { CategoriesConfig };