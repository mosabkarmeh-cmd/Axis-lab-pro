const fs = require('fs');
const { generateLaserTextPath, getAvailableFonts } = require('./AxisLab_FontManager_Dynamic');
const { generateSlottedBase, createFinalLaserFile } = require('./AxisLab_GeometryEngine');

console.log("🚀 تشغيل محرك AXIS LAB للقص بالليزر...");

// جلب جميع الخطوط المتوفرة في مجلد Fonts (أكثر من 700 خط)
const availableFonts = getAvailableFonts('./Fonts');
console.log(`📂 تم العثور على ${availableFonts.length} خط في المجلد.`);

if (availableFonts.length === 0) {
    console.log("❌ المجلد فارغ، يرجى التأكد من رفع الخطوط إلى مجلد Fonts");
    process.exit();
}

// اختيار الخط الأول للتجربة، أو يمكنك تحديد اسم الخط بدقة من قائمة خطوطك
const selectedFont = availableFonts[0]; 
console.log(`✒️ الخط المختار للقص: ${selectedFont}`);

// 1. إعدادات المشروع المطلوبة من الواجهة
const options = {
    standWidth: 200,      // عرض الستاند 20 سم
    standHeight: 100,     // ارتفاع الستاند 10 سم
    thickness: 2.8,       // سماكة الأكريليك الفعالة
    slotLength: 150,      // طول فتحة التثبيت
    text: "أكسيس لاب",     // النص المطلوب قصه أو نقشه
    fontFileName: selectedFont, // قراءة اسم ملف الخط ديناميكياً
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
console.log(`🔤 جاري تفكيك الخط العربي (${options.fontFileName}) وتحويله لمسارات (Paths)...`);
const textPath = generateLaserTextPath(options.text, options.fontFileName, options.fontSize);

if (textPath) {
    // 4. تجميع الملف النهائي
    const textLayer = `<g transform="translate(30, 45)">${textPath}</g>`;
    const finalContent = baseSVG + textLayer;
    
    const finalSVG = createFinalLaserFile(options.standWidth, options.standHeight, finalContent);

    // 5. حفظ الملف النهائي
    const outputFileName = 'Axis_Lab_Final_Stand_Dynamic.svg';
    fs.writeFileSync(outputFileName, finalSVG, 'utf8');
    
    console.log(`✅ تمت العملية بنجاح!`);
    console.log(`📂 الملف جاهز للفتح في LightBurn أو RDWorks: ${outputFileName}`);
} else {
    console.log(`❌ فشلت عملية توليد مسار الخط. الرجاء التأكد من الخط.`);
}