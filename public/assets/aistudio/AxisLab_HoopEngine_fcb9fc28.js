/**
 * AXIS LAB PRO - Hoop Name Topper Engine
 * محرك (الاسم داخل إطار دائري / طوق)
 * يقوم برسم إطار خارجي، وإدخال الاسم بداخله مع أوفسيت، ودمجهما رياضياً (Boolean Union).
 */

const makerjs = require('makerjs');
const { generateLaserTextPath } = require('./AxisLab_FontManager_Dynamic');

function createHoopTopper(text, fontFileName, fontSize, hoopDiameter, hoopThickness, textOffsetMm) {
    
    // 1. إنشاء الطوق (الإطار الدائري)
    const outerRadius = hoopDiameter / 2;
    const innerRadius = outerRadius - hoopThickness;
    
    // الدائرة الخارجية والداخلية
    const hoop = {
        models: {
            outer: new makerjs.models.EllipticArc(0, 0, outerRadius, outerRadius, 0, 360),
            inner: new makerjs.models.EllipticArc(0, 0, innerRadius, innerRadius, 0, 360)
        }
    };

    // 2. توليد מסار الخط الأساسي
    const fullSvgString = generateLaserTextPath(text, fontFileName, fontSize);
    const match = fullSvgString.match(/d="([^"]+)"/);
    if (!match) throw new Error("فشل استخراج مسار الخط هندسياً");
    
    let textModel = makerjs.importer.fromSVGPathData(match[1]);
    makerjs.model.mirror(textModel, false, true); 

    // 3. توسيط الكلمة داخل الطوق
    const extents = makerjs.measure.modelExtents(textModel);
    
    makerjs.model.center(textModel); // يضع الكلمة في الإحداثيات 0,0

    // 4. عمل الأوفسيت للكلمة
    let cutModel = makerjs.model.outline(textModel, textOffsetMm, 0);

    // 5. السحر: دمج الأوفسيت مع الطوق (Boolean Union)
    // ندمج الأوفسيت الخارجي للكلمة مع الإطار الداخلي للطوق لضمان الالتصاق
    makerjs.model.combineUnion(cutModel, hoop.models.inner);
    
    // 6. تخصيص الطبقات (Layers) لبرنامج LightBurn
    hoop.models.outer.layer = "CUT";
    cutModel.layer = "CUT";
    textModel.layer = "ENGRAVE"; // الكلمة الداخلية للرش أو النقش

    const finalAssembly = {
        models: {
            outerHoop: hoop.models.outer,
            weldedInner: cutModel,
            originalText: textModel
        }
    };

    return {
        svg: makerjs.exporter.toSVG(finalAssembly, { 
            layerOptions: {
                CUT: { stroke: 'black', strokeWidth: 0.1 },
                ENGRAVE: { stroke: 'red', strokeWidth: 0.1 }
            }
        }),
        dxf: makerjs.exporter.toDXF(finalAssembly)
    };
}

module.exports = { createHoopTopper };