/**
 * AXIS LAB PRO - BoxMaker Test
 * اختبار توليد الصناديق الاحترافية مع الكيرف
 */
const fs = require('fs');
const { BoxMakerEngine } = require('./AxisLab_BoxMakerEngine');

console.log("📦 تشغيل محرك الصناديق المتطور (Ultimate BoxMaker)...");

try {
    // صندوق مغلق بـ 6 أوجه، سماكة الخشب 3 ملم، مع كيرف ليزر 0.15 ملم
    const boxSvg = BoxMakerEngine.generateClosedBox(150, 100, 80, 3, 15, 0.15);
    
    fs.writeFileSync('AxisLab_ClosedBox_Kerf.svg', boxSvg, 'utf8');
    
    console.log("✅ تم توليد الصندوق المغلق بنجاح!");
    console.log("📂 الملف: AxisLab_ClosedBox_Kerf.svg (مُطبق عليه الكيرف ومرتب للقص المباشر)");
} catch (error) {
    console.error("❌ خطأ:", error);
}