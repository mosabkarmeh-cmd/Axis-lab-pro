/**
 * AXIS LAB PRO - CAM & Post-Processing Engine (Autodesk / LightBurn Standard)
 * محرك التصنيع بمساعدة الحاسوب (CAM) وتحسين مسارات الليزر
 * يضيف خوارزميات الذكاء الصناعي لتحسين سرعة وجودة القص
 */

const makerjs = require('makerjs');

class CAMEngine {
    
    /**
     * 1. خوارزمية (Inside-Out Sorting) - القص من الداخل للخارج
     * تمنع سقوط القطعة قبل قص التفريغات الداخلية (كما في LightBurn و Autodesk)
     */
    static sortInsideOut(modelsObject) {
        // تحويل النماذج إلى مصفوفة مع حساب صناديق الإحاطة (Bounding Boxes)
        let items = Object.keys(modelsObject).map(key => {
            const extents = makerjs.measure.modelExtents(modelsObject[key]);
            return {
                key: key,
                model: modelsObject[key],
                extents: extents,
                // حساب مساحة صندوق الإحاطة لمعرفة القطع الصغيرة (الداخلية)
                area: (extents.high[0] - extents.low[0]) * (extents.high[1] - extents.low[1])
            };
        });

        // فرز النماذج بناءً على المساحة (الأصغر أولاً) 
        // في الليزر، القطع الصغيرة تكون ثقوباً وتفريغات داخلية، يجب قصها قبل الإطار الخارجي الكبير
        items.sort((a, b) => a.area - b.area);

        // إعادة بناء الكائن بالترتيب الميكانيكي الصحيح للقص
        const sortedModels = {};
        items.forEach(item => {
            sortedModels[item.key] = item.model;
        });

        return sortedModels;
    }

    /**
     * 2. خوارزمية (Toolpath Optimization / TSP) - تحسين مسار الرأس
     * تستخدم خوارزمية (Nearest Neighbor) لتقليل وقت انتقال رأس الليزر وتوفير الوقت
     */
    static optimizeToolpath(modelsObject) {
        let items = Object.keys(modelsObject).map(key => {
            const extents = makerjs.measure.modelExtents(modelsObject[key]);
            const center = [
                (extents.high[0] + extents.low[0]) / 2,
                (extents.high[1] + extents.low[1]) / 2
            ];
            return { key, model: modelsObject[key], center, visited: false };
        });

        const optimizedModels = {};
        if (items.length === 0) return optimizedModels;

        // نبدأ من أقرب نقطة للصفر (نقطة انطلاق الليزر الافتراضية Home: X0, Y0)
        let currentPoint = [0, 0];
        
        for (let i = 0; i < items.length; i++) {
            let nearestIndex = -1;
            let minDistance = Infinity;

            for (let j = 0; j < items.length; j++) {
                if (!items[j].visited) {
                    // حساب المسافة بين رأس الليزر الحالي ومركز القطعة التالية
                    let dx = items[j].center[0] - currentPoint[0];
                    let dy = items[j].center[1] - currentPoint[1];
                    let dist = dx * dx + dy * dy;

                    if (dist < minDistance) {
                        minDistance = dist;
                        nearestIndex = j;
                    }
                }
            }

            items[nearestIndex].visited = true;
            currentPoint = items[nearestIndex].center;
            optimizedModels[items[nearestIndex].key] = items[nearestIndex].model;
        }

        return optimizedModels;
    }

    /**
     * 3. خوارزمية (Lead-In / Lead-Out) - نقاط الدخول والخروج
     * تمنع احتراق الخشب أو الأكريليك عند نقطة بداية القص (Piercing Mark)
     */
    static applyLeadInOut(model, leadLength = 3, angleDegrees = 45) {
        // استخراج نقطة البداية للمسار (Start Node)
        const startPoint = makerjs.measure.modelExtents(model).low; 
        
        const angleRad = angleDegrees * (Math.PI / 180);
        // حساب إحداثيات نقطة إشعال الليزر خارج التصميم
        const leadInPoint = [
            startPoint[0] - leadLength * Math.cos(angleRad),
            startPoint[1] - leadLength * Math.sin(angleRad)
        ];

        // إضافة خط الدخول (Lead-in Line)
        model.paths = model.paths || {};
        model.paths.leadIn = new makerjs.paths.Line(leadInPoint, startPoint);
        
        // تعيين خصائص القص للـ Lead-in
        model.paths.leadIn.layer = 'LEAD_IN';
        return model;
    }

    /**
     * 4. خوارزمية (Corner Overcut) - تجاوز الزوايا الحادة
     * لضمان سقوط القطعة عند قص الأكريليك أو الخشب السميك دون ترك حواف عالقة
     */
    static applyCornerOvercut(rectWidth, rectHeight, overcutLength = 1) {
        const models = {};
        
        // بدلاً من مستطيل مغلق، نرسم 4 خطوط تتجاوز زواياها بمقدار overcutLength
        // مشابهة لعملية Dog-bone أو Corner Overcut في برامج الـ CAM
        models.top = { paths: { line: new makerjs.paths.Line([-overcutLength, rectHeight], [rectWidth + overcutLength, rectHeight]) } };
        models.bottom = { paths: { line: new makerjs.paths.Line([-overcutLength, 0], [rectWidth + overcutLength, 0]) } };
        models.left = { paths: { line: new makerjs.paths.Line([0, -overcutLength], [0, rectHeight + overcutLength]) } };
        models.right = { paths: { line: new makerjs.paths.Line([rectWidth, -overcutLength], [rectWidth, rectHeight + overcutLength]) } };

        return { models };
    }
}

module.exports = { CAMEngine };