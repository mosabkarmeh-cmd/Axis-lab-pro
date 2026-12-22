/**
 * AXIS LAB PRO - Layered 3D Engine (Multi-Layer Depth)
 * محرك اللوحات والقطع ثلاثية الأبعاد (الطبقات المتراكبة)
 * يولد طبقات متتابعة (Layers) تُقص كلاً على حدة وتُلصق لإنتاج عمق حقيقي (3D Depth).
 */

const makerjs = require('makerjs');

class Layered3DEngine {

    /**
     * 1. توليد طبقات الماندالا (Layered Mandala / Rosette)
     * يولد لوحة زخرفية تتكون من عدة طبقات فوق بعضها، تتناقص تفاصيلها لتعطي عمقاً نحو المنتصف
     * @param {number} layersCount عدد الطبقات (مثلاً 4 إلى 8 طبقات)
     * @param {number} baseRadius نصف قطر اللوحة الأساسية (الطبقة الخلفية)
     * @param {number} petalsCount عدد البتلات في الزخرفة
     * @param {number} holeRadius نصف قطر الثقب المركزي (إن وجد)
     */
    static generateLayeredMandala(layersCount, baseRadius, petalsCount = 12, holeRadius = 0) {
        const finalAssembly = { models: {} };
        const radiusStep = baseRadius / layersCount; // مقدار تدرج الحجم بين كل طبقة والتي فوقها
        const angleStep = 360 / petalsCount;

        for (let i = 0; i < layersCount; i++) {
            // الطبقة الأولى (الخلفية الصلبة) i = 0
            // الطبقات التالية تتناقص في القطر وتزداد فيها التفريغات
            const currentRadius = baseRadius - (i * (radiusStep * 0.5)); // الطبقات لا تصغر كثيراً من الخارج

            const layerModels = {};
            
            // رسم الإطار الخارجي المتعرج (البتلات)
            const outerPath = [];
            for (let p = 0; p < petalsCount; p++) {
                const angle = p * angleStep;
                const nextAngle = (p + 1) * angleStep;
                const midAngle = angle + (angleStep / 2);
                
                // حساب نقاط البتلة باستخدام الدوال المثلثية
                const x1 = currentRadius * Math.cos(angle * Math.PI / 180);
                const y1 = currentRadius * Math.sin(angle * Math.PI / 180);
                
                // النقطة البارزة في البتلة
                const tipRadius = currentRadius * 1.1; 
                const xTip = tipRadius * Math.cos(midAngle * Math.PI / 180);
                const yTip = tipRadius * Math.sin(midAngle * Math.PI / 180);
                
                if (p === 0) outerPath.push([x1, y1]);
                outerPath.push([xTip, yTip]);
                
                const x2 = currentRadius * Math.cos(nextAngle * Math.PI / 180);
                const y2 = currentRadius * Math.sin(nextAngle * Math.PI / 180);
                outerPath.push([x2, y2]);
            }
            
            layerModels.outline = new makerjs.models.ConnectTheDots(true, outerPath);

            // إضافة التفريغات الداخلية (Cutouts) التي تعطي تأثير الـ 3D
            // الطبقة الخلفية (i=0) لا تحوي تفريغات، الطبقات العليا تحوي تفريغات متزايدة
            if (i > 0) {
                 const cutouts = {};
                 for (let p = 0; p < petalsCount; p++) {
                    const angle = p * angleStep;
                    // رسم دائرة مفرغة
                    const cx = (currentRadius * 0.6) * Math.cos(angle * Math.PI / 180);
                    const cy = (currentRadius * 0.6) * Math.sin(angle * Math.PI / 180);
                    
                    // حجم التفريغ يتغير مع رقم الطبقة
                    const cutoutSize = (i * baseRadius * 0.05); 
                    const cutout = new makerjs.models.Circle(cutoutSize);
                    cutout.origin = [cx, cy];
                    cutouts[`cut_${p}`] = cutout;
                 }
                 // طرح التفريغات من الإطار الخارجي
                 makerjs.model.combineSubtraction({ models: cutouts }, layerModels.outline);
            }

            if (holeRadius > 0) {
                const centerHole = new makerjs.paths.Circle([0, 0], holeRadius);
                layerModels.hole = { paths: { p: centerHole } };
                makerjs.model.combineSubtraction(layerModels.hole, layerModels.outline);
            }

            // إزاحة الطبقة ليتم ترتيبها بجانب الطبقات الأخرى في ملف القص (لتوفير المساحة)
            makerjs.model.move(layerModels.outline, [(i % 3) * (baseRadius * 2.2), -Math.floor(i / 3) * (baseRadius * 2.2)]);
            
            // تعيين اسم الطبقة برمجياً ليسهل التعرف عليها
            layerModels.outline.layer = `LAYER_${i+1}_CUT`;
            
            finalAssembly.models[`Layer_${i+1}`] = layerModels.outline;
        }

        return makerjs.exporter.toSVG(finalAssembly, { stroke: '#FF0000', strokeWidth: 0.1 });
    }

    /**
     * 2. محرك التراكب الطبوغرافي (Topographic / Contour Slicing)
     * يأخذ شكلاً معقداً (مثلاً خريطة أو مجسم) ويقوم بتشريحه إلى طبقات كونتور متوازية
     * @param {Object} baseModel النموذج الأساسي (مثال: خريطة العالم أو شكل حيوان)
     * @param {number} layersCount عدد الطبقات المطلوبة
     * @param {number} insetStep مقدار تقلص كل طبقة عن الطبقة التي تحتها (مم)
     */
    static generateTopographicLayers(baseModel, layersCount, insetStep) {
        const assembly = { models: {} };
        
        // الطبقة 1 هي الشكل الأساسي كما هو (الخلفية)
        let currentModel = makerjs.model.clone(baseModel);
        currentModel.layer = 'LAYER_1_CUT';
        assembly.models.layer1 = currentModel;

        for (let i = 1; i < layersCount; i++) {
            // عمل أوفسيت داخلي (Inset) للشكل لإنتاج الطبقة التي تليه
            // نستخدم true للبارامتر الأخير ليقوم بالتبسيط وعكس اتجاه الأوفسيت للداخل
            let insetModel = makerjs.model.outline(currentModel, insetStep, 0, true);
            
            if (!insetModel || Object.keys(insetModel).length === 0) {
                // إذا تقلص الشكل حتى اختفى، نوقف التوليد
                console.warn(`توقف التوليد عند الطبقة ${i} لأن الشكل أصبح صغيراً جداً.`);
                break;
            }

            insetModel.layer = `LAYER_${i+1}_CUT`;
            
            // ترتيب الطبقات المقطوعة بجانب بعضها للقص
            const moveDist = (i * 20) + 150; // افتراض إزاحة (تحتاج لحساب دقيق لصندوق الإحاطة لاحقاً)
            makerjs.model.move(insetModel, [moveDist, 0]);
            
            assembly.models[`layer${i+1}`] = insetModel;
            currentModel = insetModel; // الطبقة القادمة تتقلص بناءً على هذه الطبقة
        }

        return assembly; // يرجع الكائنات الجاهزة للتصدير SVG/DXF
    }

    /**
     * 3. توليد ثقوب التوجيه (Alignment Pins/Dowels)
     * عند لصق الطبقات، قد تنزلق فوق بعضها. نضيف ثقبين صغيرين (مثلاً 3 مم) في كل الطبقات
     * لإدخال "عود خشبي" (Dowel) أثناء الغراء لضمان تطابق الطبقات 100%.
     */
    static addAlignmentPins(modelsAssembly, pinRadius = 1.5, pin1Pos = [-50, 0], pin2Pos = [50, 0]) {
        // نمر على كل طبقة ونضيف لها ثقبي التوجيه في نفس الإحداثيات بالنسبة لمركزها
        Object.keys(modelsAssembly.models).forEach(layerKey => {
            const layer = modelsAssembly.models[layerKey];
            
            const pin1 = new makerjs.paths.Circle(pin1Pos, pinRadius);
            const pin2 = new makerjs.paths.Circle(pin2Pos, pinRadius);
            
            layer.models = layer.models || {};
            layer.models.pin1 = { paths: { p: pin1 } };
            layer.models.pin2 = { paths: { p: pin2 } };
            
            layer.models.pin1.layer = layer.layer; // نأخذ نفس لون القص الخاص بالطبقة
            layer.models.pin2.layer = layer.layer;
        });

        return modelsAssembly;
    }
}

module.exports = { Layered3DEngine };