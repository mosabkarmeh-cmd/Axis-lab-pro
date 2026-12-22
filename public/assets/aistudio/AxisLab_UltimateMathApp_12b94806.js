/**
 * AXIS LAB PRO - Math Expansion Test
 * اختبار محركات الماندالا والزخارف الجدارية
 */

const fs = require('fs');
const { MandalaEngine } = require('./AxisLab_GenerativeMandala');
const { GridPatterns } = require('./AxisLab_GridPatterns');
const { AdvancedMathShapes } = require('./AxisLab_AdvancedMathShapes');
const { FractalEngine } = require('./AxisLab_FractalEngine');

console.log("🚀 تشغيل حزمة الرياضيات الإضافية AXIS LAB (الماندالا والزخارف)...");

try {
    // 1. ماندالا 3D (6 طبقات)
    console.log("🌸 جاري توليد لوحة ماندالا ثلاثية الأبعاد (6 طبقات)...");
    const mandalaSvg = MandalaEngine.generateMultiLayer(6, 200, 16);
    fs.writeFileSync('AxisLab_3D_Mandala.svg', mandalaSvg, 'utf8');

    // 2. قاطع جداري أرابيسك (Arabesque Panel)
    console.log("⛩️ جاري توليد قاطع جداري بزخرفة الأرابيسك...");
    const arabesqueSvg = GridPatterns.arabesquePanel(400, 600, 50);
    fs.writeFileSync('AxisLab_Arabesque_Panel.svg', arabesqueSvg, 'utf8');

    // 3. ندفة كوش الكسيرية (Koch Snowflake Fractal) - مستوى التعقيد 4
    console.log("❄️ جاري توليد تعليقة شتوية بفركتلات كوش...");
    const snowflakeSvg = FractalEngine.createFractalSVG(100, 100, 80, 4);
    fs.writeFileSync('AxisLab_Koch_Snowflake.svg', snowflakeSvg, 'utf8');

    // 4. ترس ميكانيكي خشبي (Mechanical Gear)
    console.log("⚙️ جاري توليد ترس ميكانيكي حقيقي...");
    const gearPath = AdvancedMathShapes.gear(16, 60, 8, 10);
    const gearSvg = `<svg viewBox="-80 -80 160 160" width="160mm" height="160mm"><path d="${gearPath}" fill="none" stroke="#000" stroke-width="0.2"/></svg>`;
    fs.writeFileSync('AxisLab_Mechanical_Gear.svg', gearSvg, 'utf8');

    console.log("✅ تمت جميع العمليات بنجاح! الأشكال الإضافية جاهزة للقص.");
} catch (error) {
    console.error("❌ خطأ:", error);
}