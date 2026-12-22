/**
 * AXIS LAB PRO - Dynamic Production Engine (Tags, Names & Boxes)
 * محرك الإنتاج الديناميكي للأسماء، التعليقات، والصناديق مع نظام الطبقات الشامل
 */

const makerjs = require('makerjs');
// يتطلب مكتبة opentype.js لتحويل خطوط TTF/OTF إلى مسارات هندسية
const opentype = require('opentype.js'); 

class DynamicProductionEngine {

    /**
     * 1. تحويل الأسماء والنصوص إلى فيكتور وتسكينها داخل أشكال هندسية
     * @param {string} text النص المطلوب
     * @param {Object} font كائن الخط (محمل عبر opentype.js)
     * @param {number} fontSize حجم الخط
     * @param {string} shapeType نوع الشكل (circle, rectangle, oval, none)
     * @param {number} width عرض الشكل الخارجي
     * @param {number} height ارتفاع الشكل الخارجي
     * @param {number} holeRadius نصف قطر ثقب التعليقة (0 لإلغاء الثقب)
     * @param {string} textLayer طبقة النص (ENGRAVE, SCORE, CUT)
     * @param {string} shapeLayer طبقة الإطار الخارجي (CUT, SCORE)
     */
    static generateNameTag(text, font, fontSize, shapeType, width, height, holeRadius, textLayer, shapeLayer) {
        const models = {};

        // 1. توليد الفيكتور من النص
        // استخدام Maker.js Text model الذي يقرأ من Opentype
        const textModel = new makerjs.models.Text(font, text, fontSize);
        makerjs.model.center(textModel); // توسيط النص هندسياً في نقطة الصفر
        textModel.layer = textLayer; // تعيين نوع العملية (حفر، مارك، أو قص)
        models.textContent = textModel;

        // 2. توليد الشكل الخارجي (الإطار) ديناميكياً
        let outlineModel;
        switch (shapeType) {
            case 'circle':
                // الدائرة تأخذ نصف القطر بناءً على العرض
                outlineModel = new makerjs.models.Circle(width / 2);
                break;
            case 'ellipse':
            case 'oval':
                outlineModel = new makerjs.models.Ellipse(width / 2, height / 2);
                break;
            case 'rectangle':
                outlineModel = new makerjs.models.Rectangle(width, height);
                makerjs.model.center(outlineModel);
                break;
            case 'roundRect':
                // مستطيل بزوايا ناعمة لحماية اليد
                outlineModel = new makerjs.models.RoundRectangle(width, height, Math.min(width, height) * 0.1);
                makerjs.model.center(outlineModel);
                break;
            case 'none':
                // في حال أراد المستخدم قص الاسم مباشرة (بدون إطار)
                // نقوم بتوليد "أوفسيت" (كنتور) حول النص ليكون هو الإطار
                outlineModel = makerjs.model.outline(textModel, 2, 0, false);
                break;
            default:
                outlineModel = new makerjs.models.Rectangle(width, height);
                makerjs.model.center(outlineModel);
        }

        if (outlineModel) {
            outlineModel.layer = shapeLayer; // عادة يكون CUT
            models.outline = outlineModel;
        }

        // 3. ثقب التعليقة (Keychain Hole)
        if (holeRadius > 0 && shapeType !== 'none') {
            // حساب أعلى نقطة في الشكل لتضع الثقب عندها
            const yPos = (height / 2) - holeRadius - 2; // مسافة أمان 2 مم من الحافة
            const hole = new makerjs.paths.Circle([0, yPos], holeRadius);
            models.hole = { paths: { p: hole } };
            models.hole.layer = 'CUT'; // الثقب دائماً يقص
        }

        return models;
    }

    /**
     * 2. تطبيق نظام الطبقات على الصناديق المنتجة
     * فصل الإطار الخارجي (قص) عن خطوط الطي أو النقوش الداخلية (مارك/حفر)
     * @param {Object} boxModel نموذج الصندوق الأساسي
     * @param {Object} innerDividersModel الفواصل الداخلية (إن وجدت)
     * @param {Object} logoTextModel اللوجو المحفور (إن وجد)
     */
    static assignBoxLayers(boxModel, innerDividersModel = null, logoTextModel = null) {
        const finalAssembly = { models: {} };

        // 1. الإطار الخارجي والأسنان (دائماً طبقة قص)
        boxModel.layer = 'CUT';
        finalAssembly.models.box = boxModel;

        // 2. الفواصل الداخلية أو الشقوق (تقص بالكامل)
        if (innerDividersModel) {
            innerDividersModel.layer = 'CUT';
            finalAssembly.models.dividers = innerDividersModel;
        }

        // 3. النقوش أو الشعارات على الصندوق (طبقة حفر أو مارك)
        if (logoTextModel) {
            // توسيط الشعار على أحد أوجه الصندوق
            makerjs.model.center(logoTextModel);
            logoTextModel.layer = 'ENGRAVE'; // أو 'SCORE' حسب الإعدادات
            finalAssembly.models.logo = logoTextModel;
        }

        // 4. خطوط الطي المرنة (Living Hinge) إن وجدت في الصندوق
        // يتم قصها ولكن يفضل فصلها في طبقة لضبط سرعة ليزر مختلفة لمنع الاحتراق
        // (افتراضياً نضعها في طبقة CUT بلون مختلف إذا دعم المحرك ذلك، أو SCORE عالي الطاقة)

        return finalAssembly;
    }

    /**
     * 3. التصدير النهائي مع ربط الطبقات بألوان برامج التشغيل (LightBurn)
     */
    static exportDynamicSVG(modelsObj) {
        // نستخدم الإعدادات من FileExportParams التي بنيناها سابقاً
        const layerOptions = {
            CUT: { stroke: '#FF0000', strokeWidth: 0.1, fill: 'none' },       // أحمر للقص
            SCORE: { stroke: '#0000FF', strokeWidth: 0.1, fill: 'none' },     // أزرق للمارك
            ENGRAVE: { stroke: '#000000', strokeWidth: 0, fill: '#000000' }   // أسود للحفر
        };

        return makerjs.exporter.toSVG(modelsObj, { layerOptions: layerOptions });
    }
}

module.exports = { DynamicProductionEngine };