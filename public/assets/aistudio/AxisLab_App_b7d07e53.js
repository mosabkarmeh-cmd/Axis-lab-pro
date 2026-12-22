/**
 * AXIS LAB PRO - Main App (Entry Point)
 * الملف الرئيسي لتشغيل وتجربة المولد
 * 
 * هذا الملف يربط بين "محرك الخطوط" و "محرك الهندسة والقص".
 */

const fs = require('fs');
const { generateLaserTextPath } = require('./AxisLab_FontManager');
const { generateSlottedBase, createFinalLaserFile } = require('./AxisLab_GeometryEngine');

console.log("🚀 تشغيل محرك AXIS LAB للقص بالليزر...");

// 1. إعدادات المشروع المطلوبة من الواجهة
const options = {
    standWidth: 200,      // عرض الستاند 20 سم
    standHeight: 100,     // ارتفاع الستاند 10 سم
    thickness: 2.8,       // سماكة الأكريليك الفعالة
    slotLength: 150,      // طول فتحة التثبيت
    text: "أكسيس لاب",     // النص المطلوب قصه أو نقشه
    fontKey: "changa",    // نوع الخط المختار (تأكد من وجود Changa-Regular.ttf في مجلد fonts)
    fontSize: 50          // حجم الخط
};

// 2. توليد القاعدة الهندسية
console.log("📐 جاري حساب أبعاد القاعدة والفتحات...");
const baseSVG = generateSlottedBase(
    options.standWidth, 
    options.standHeight, 
    options.thickness, 
    options.slotLength
);

// 3. توليد مسار الاسم العربي
console.log(`🔤 جاري تفكيك الخط العربي (${options.fontKey}) وتحويله لمسارات (Paths)...`);
const textPath = generateLaserTextPath(options.text, options.fontKey, options.fontSize);

if (textPath) {
    // 4. تجميع الملف النهائي
    // نضع النص داخل <g> لعمل إزاحة (Translate) ليكون في منتصف القاعدة تقريباً
    const textLayer = `<g transform="translate(30, 45)">${textPath}</g>`;
    const finalContent = baseSVG + textLayer;
    
    const finalSVG = createFinalLaserFile(options.standWidth, options.standHeight, finalContent);

    // 5. حفظ الملف النهائي
    const outputFileName = 'Axis_Lab_Final_Stand.svg';
    fs.writeFileSync(outputFileName, finalSVG, 'utf8');
    
    console.log(`✅ تمت العملية بنجاح!`);
    console.log(`📂 الملف جاهز للفتح في LightBurn أو RDWorks: ${outputFileName}`);
} else {
    console.log(`❌ فشلت عملية توليد مسار الخط. الرجاء التأكد من مجلد الخطوط.`);
}