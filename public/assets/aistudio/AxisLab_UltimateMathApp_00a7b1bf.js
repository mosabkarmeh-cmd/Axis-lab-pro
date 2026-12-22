/**
 * AXIS LAB PRO - Ultimate Math Test App
 * الملف الشامل لاختبار أقصى درجات الرياضيات الهندسية
 */

const fs = require('fs');
const { IslamicPatterns } = require('./AxisLab_IslamicPatterns');
const { FractalEngine } = require('./AxisLab_FractalEngine');
const { AdvancedMathShapes } = require('./AxisLab_AdvancedMathShapes');

console.log("🚀 تشغيل محرك AXIS LAB الفائق للرياضيات الهندسية...");

try {
    // 1. لوح مشربية إسلامي (Mashrabiya Panel)
    console.log("🕌 جاري توليد قاطع مشربية إسلامي...");
    const mashrabiyaSvg = IslamicPatterns.generateMashrabiyaPanel(300, 400, 30, 10);
    fs.writeFileSync('AxisLab_Mashrabiya_Panel.svg', mashrabiyaSvg, 'utf8');

    // 2. ندفة كوش الكسيرية (Koch Snowflake Fractal) - مستوى التعقيد 4
    console.log("❄️ جاري توليد تعليقة شتوية بفركتلات كوش...");
    const snowflakeSvg = FractalEngine.createFractalSVG(100, 100, 80, 4);
    fs.writeFileSync('AxisLab_Koch_Snowflake.svg', snowflakeSvg, 'utf8');

    // 3. قاعدة أكواب سبيروجراف (Spirograph Coaster)
    console.log("🌀 جاري توليد قاعدة أكواب هندسية (Spirograph)...");
    const spiroPath = AdvancedMathShapes.spirograph(80, 3, 40, 20);
    const spiroSvg = `<svg viewBox="0 0 200 200" width="100mm" height="100mm"><path d="${spiroPath}" fill="none" stroke="#FF0000" stroke-width="0.2"/></svg>`;
    fs.writeFileSync('AxisLab_Spirograph_Coaster.svg', spiroSvg, 'utf8');

    // 4. ترس ميكانيكي خشبي (Mechanical Gear)
    console.log("⚙️ جاري توليد ترس ميكانيكي حقيقي...");
    const gearPath = AdvancedMathShapes.gear(16, 60, 8, 10);
    const gearSvg = `<svg viewBox="-80 -80 160 160" width="160mm" height="160mm"><path d="${gearPath}" fill="none" stroke="#000" stroke-width="0.2"/></svg>`;
    fs.writeFileSync('AxisLab_Mechanical_Gear.svg', gearSvg, 'utf8');

    console.log("✅ تمت جميع العمليات بنجاح! الأشكال الهندسية المعقدة جاهزة.");

} catch (error) {
    console.error("❌ حدث خطأ:", error);
}