/**
 * AXIS LAB PRO - True Offset & Boolean Union Engine
 * محرك الأوفسيت والتغريسات الدقيق هندسياً
 * 
 * المرجع العلمي: يعتمد هذا المحرك على مكتبة Maker.js (من مايكروسوفت) المخصصة للـ CNC والقص بالليزر.
 * يقوم بعمليات الدمج المنطقي (Boolean Operations) والإزاحة (Path Offsetting) بدقة ميكرومترية.
 */

const makerjs = require('makerjs');
const { generateLaserTextPath } = require('./AxisLab_FontManager_Dynamic');

function createTopperFile(text, fontFileName, fontSize, offsetMm, addStick, stickLength) {
    // 1. توليد مسار الخط الأساسي
    const fullSvgString = generateLaserTextPath(text, fontFileName, fontSize);
    
    // استخراج بيانات المسار (d attribute) من كود الـ SVG
    const match = fullSvgString.match(/d="([^"]+)"/);
    if (!match) throw new Error("فشل استخراج مسار الخط هندسياً");
    const pathData = match[1];

    // 2. استيراد المسار إلى بيئة Maker.js الهندسية
    let textModel = makerjs.importer.fromSVGPathData(pathData);
    
    // تعديل الانعكاس (خطوط Opentype غالباً ما تكون مقلوبة رأسياً بالنسبة لبرامج الكاد)
    makerjs.model.mirror(textModel, false, true); 
    
    // 3. عمل الأوفسيت الحقيقي (الكنتور الخارجي) 
    // المعامل 0 يعني أن الحواف والزوايا ستكون دائرية (Round Joints) لتناسب سير شعاع الليزر بسلاسة
    let cutModel = makerjs.model.outline(textModel, offsetMm, 0);

    // 4. دمج العود (التغريسة) مع الأوفسيت إذا تم طلبه
    if (addStick) {
        // قياس أبعاد الكلمة بعد الأوفسيت لتحديد المنتصف
        const extents = makerjs.measure.modelExtents(cutModel);
        const midX = (extents.high[0] + extents.low[0]) / 2;
        const bottomY = extents.low[1]; // أدنى نقطة أسفل الكلمة

        const stickWidth = 8; // عرض العود 8 مم كمعيار للتحمل
        const stick = new makerjs.models.Rectangle(stickWidth, stickLength);
        
        // وضع العود في المنتصف وجعله يتداخل قليلاً مع الكلمة (بمقدار 2 ملم) لضمان الدمج
        stick.origin = [midX - (stickWidth / 2), bottomY - stickLength + 2]; 

        // السحر الهندسي: دمج الكنتور مع العود لتكوين مسار قص واحد متصل (Boolean Union)
        makerjs.model.combineUnion(cutModel, stick);
    }

    // 5. تخصيص الطبقات (Layers) ليتعرف عليها برنامج LightBurn فوراً
    cutModel.layer = "CUT";        // طبقة القص
    textModel.layer = "ENGRAVE";   // طبقة النقش أو الرش

    // تجميع الشكلين في مشروع واحد
    const finalAssembly = {
        models: {
            cutLine: cutModel,
            engraveLine: textModel
        }
    };

    // إعطاء ألوان حقيقية للطبقات
    const exportOptions = {
        layerOptions: {
            CUT: { stroke: 'black', strokeWidth: 0.1 },
            ENGRAVE: { stroke: 'red', strokeWidth: 0.1 }
        }
    };

    // 6. التصدير النهائي للصيغتين
    return {
        svg: makerjs.exporter.toSVG(finalAssembly, exportOptions),
        dxf: makerjs.exporter.toDXF(finalAssembly) // تصدير DXF متوافق 100% مع ماكينات CNC
    };
}

module.exports = { createTopperFile };