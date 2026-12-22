/**
 * AXIS LAB PRO - Makorix-Style Engined (1000x Edition)
 * محرك لتوليد التصاميم الحرة المرنة (FlexBoxes) وأشكال مخصصة
 * مثل: الشجرة العائلية (TreeFamily)، لوح المطبخ (CookieBoard)، والصناديق المرنة (FlexBoxes).
 */

const makerjs = require('makerjs');
const { generateLaserTextPath } = require('./AxisLab_FontManager_Dynamic');

class MakorixStyleEngine {

    /**
     * 1. توليد "شجرة العائلة" (TreeFamily)
     * يولد شكل شجرة الكريسماس مع طبقات مخصصة لأسماء أفراد العائلة
     * @param {string[]} names - مصفوفة بأسماء أفراد العائلة (ترتيب من الأعلى للأسفل)
     * @param {string} familyName - اسم العائلة الرئيسي في القاعدة
     * @param {string} year - السنة
     * @param {number} baseWidth - العرض الأساسي للشجرة
     */
    static generateTreeFamily(names, familyName, year, baseWidth = 150) {
        const models = {};
        const layerHeight = 25; // ارتفاع كل طبقة اسم
        const totalLayers = names.length;
        const treeHeight = (totalLayers + 2) * layerHeight; // الارتفاع الكلي
        let currentY = treeHeight - layerHeight; // نبدأ من الأعلى
        let currentWidth = 40; // عرض الطبقة العلوية

        // 1. توليد طبقات الأسماء (شبه منحرف متدرج)
        names.forEach((name, index) => {
            const trap = new makerjs.models.ConnectTheDots(true, [
                [-currentWidth / 2 + 5, currentY], // أعلى يسار (مائل للداخل)
                [currentWidth / 2 - 5, currentY],  // أعلى يمين (مائل للداخل)
                [currentWidth / 2, currentY - layerHeight], // أسفل يمين
                [-currentWidth / 2, currentY - layerHeight] // أسفل يسار
            ]);
            
            // إضافة مسار النص (النقش) لكل طبقة
            // في التطبيق الفعلي، سيتم دمج مسار الخط (Text Path) هنا وتوسيطه داخل شبه المنحرف
            
            models[`layer_${index}`] = trap;
            
            currentY -= layerHeight;
            currentWidth += 25; // زيادة العرض للطبقة التالية
        });

        // 2. توليد القاعدة (اسم العائلة والسنة)
        const baseTrap = new makerjs.models.ConnectTheDots(true, [
            [-currentWidth / 2 + 5, currentY],
            [currentWidth / 2 - 5, currentY],
            [baseWidth / 2, currentY - (layerHeight * 1.5)],
            [-baseWidth / 2, currentY - (layerHeight * 1.5)]
        ]);
        models.familyBase = baseTrap;
        
        // جذع الشجرة
        const trunk = new makerjs.models.Rectangle(30, 20);
        trunk.origin = [-15, currentY - (layerHeight * 1.5) - 20];
        models.trunk = trunk;

        return {
            svg: makerjs.exporter.toSVG(models, { stroke: 'black', strokeWidth: 0.1 }),
            layerModels: models
        };
    }

    /**
     * 2. توليد لوح التقطيع بأسماء العائلة (CookieBoard / Nana's Kitchen)
     * يولد شكل لوح التقطيع الخشبي مع دوائر متدلية بأسماء الأطفال
     * @param {string[]} childrenNames - أسماء الأطفال (للدوائر)
     * @param {string} mainText - النص الرئيسي (مثال: Nana's Kitchen)
     * @param {number} boardWidth - عرض لوح التقطيع
     */
    static generateCookieBoard(childrenNames, mainText, boardWidth = 120) {
        const boardHeight = boardWidth * 1.2;
        const models = {};

        // 1. لوح التقطيع (بزوايا دائرية)
        const board = new makerjs.models.RoundRectangle(boardWidth, boardHeight, 15);
        
        // 2. مقبض لوح التقطيع (في الأعلى)
        const handleWidth = boardWidth * 0.4;
        const handleHeight = boardWidth * 0.3;
        const handle = new makerjs.models.RoundRectangle(handleWidth, handleHeight, 10);
        handle.origin = [(boardWidth - handleWidth) / 2, boardHeight - 5];
        
        // دمج المقبض مع اللوح
        makerjs.model.combineUnion(board, handle);
        
        // ثقب التعليق في المقبض
        const hole = new makerjs.paths.Circle([(boardWidth / 2), boardHeight + handleHeight - 15], 5);
        models.hole = { paths: { p: hole } };
        models.board = board;

        // 3. توليد الدوائر (Cookies) بأسماء الأطفال
        const cookieRadius = 15;
        const cols = 3;
        let xOffset = 20 + cookieRadius;
        let yOffset = boardHeight - 40;

        childrenNames.forEach((name, index) => {
            const cx = xOffset + (index % cols) * (cookieRadius * 2.5);
            const cy = yOffset - Math.floor(index / cols) * (cookieRadius * 2.5);
            
            // الدائرة
            models[`cookie_${index}`] = new makerjs.models.Ellipse(cookieRadius, cookieRadius);
            models[`cookie_${index}`].origin = [cx, cy];
            
            // ثقبين صغيرين في كل "بسكوتة" للخياطة/التعليق
            models[`cookieHole1_${index}`] = { paths: { p: new makerjs.paths.Circle([cx - 5, cy], 1.5) } };
            models[`cookieHole2_${index}`] = { paths: { p: new makerjs.paths.Circle([cx + 5, cy], 1.5) } };
        });

        return {
            svg: makerjs.exporter.toSVG(models, { stroke: 'black', strokeWidth: 0.1 })
        };
    }

    /**
     * 3. توليد صندوق مرن لشخصيات الكرتون (FlexSantaBox / FlexCookieBox)
     * يأخذ أي مسار SVG خارجي (شكل سانتا، بسكوتة) ويولد منه صندوقاً باستخدام المفصلة المرنة (Living Hinge)
     * @param {Object} shapeModel - نموذج Maker.js للشكل الخارجي المطلوب
     * @param {number} boxDepth - عمق الصندوق
     * @param {number} thickness - سماكة الخشب
     */
    static generateFlexBoxFromShape(shapeModel, boxDepth, thickness) {
        // هذه الدالة تمثل الجوهر التقني لـ Makorix
        // 1. حساب محيط الشكل (Perimeter) لمعرفة طول شريط المفصلة المرنة
        const perimeterLength = makerjs.measure.modelPathLength(shapeModel);
        
        // 2. توليد شريط المفصلة المرنة (Living Hinge) بناءً على المحيط
        const { LivingHingeGenerator } = require('./AxisLab_LivingHingeEngine'); // استدعاء المحرك الذي بنيناه سابقاً
        
        // بناء الشريط المرن الذي سيلتف حول الشكل
        // يحتاج إلى إضافة أسنان تعشيق (Tabs) على طول حوافه العلوية والسفلية للارتباط بالغطاء والقاعدة
        // سنكتفي هنا بإنشاء الشريط المرن الأساسي كإثبات للعملية
        const hingeSVG = LivingHingeGenerator.generate(perimeterLength, boxDepth, 2, 10, 2);

        // 3. الغطاء والقاعدة (Top and Bottom)
        // يتم عمل أوفسيت داخلي (Inset) للشكل الأساسي ليكون حافة لتركيب الشريط المرن
        let innerLip = makerjs.model.outline(shapeModel, thickness, 0, true); // true = Inset
        
        // تجهيز القطع للتصدير
        return {
            shapeModel: shapeModel,
            innerLip: innerLip,
            hingeSVGPath: hingeSVG,
            perimeter: perimeterLength
        };
    }
}

module.exports = { MakorixStyleEngine };