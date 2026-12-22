/**
 * AXIS LAB PRO - Advanced App (Toppers & Offset)
 * ملف التشغيل المتقدم للتغريسات والأوفسيت
 * يحاكي طريقة عمل موقع Spazio بالكامل.
 */

const fs = require('fs');
const { getAvailableFonts } = require('./AxisLab_FontManager_Dynamic');
const { createTopperFile } = require('./AxisLab_OffsetEngine');

console.log("🚀 تشغيل محرك AXIS LAB المتقدم (الأوفسيت والتغريسات)...");

// جلب مكتبتك الضخمة من الخطوط
const fonts = getAvailableFonts('./Fonts');
if (fonts.length === 0) {
    console.log("❌ لا توجد خطوط في المجلد.");
    process.exit();
}

// اختيار أول خط موجود كمسودة للتجربة، يمكنك تغييره كما تشاء
const selectedFont = fonts[0];
console.log(`✒️ الخط المستخدم: ${selectedFont}`);

// ==========================================
// إعدادات العميل (مثل الواجهة في الموقع تماماً)
// ==========================================
const settings = {
    text: "مبروك التخرج",    // العبارة أو الاسم
    fontFileName: selectedFont, 
    fontSize: 100,         // التكبير
    offsetMm: 8,           // الأوفسيت (المسافة حول الاسم لدمج الكلمة كقطعة واحدة)
    addStick: true,        // هل يريد تغريسة (عود)؟ (true = نعم)
    stickLength: 120       // طول العود بالمليمتر
};

console.log("⚙️ جاري الحسابات الهندسية (Boolean Union) لدمج الأوفسيت مع العود...");

try {
    // تشغيل المحرك
    const result = createTopperFile(
        settings.text, 
        settings.fontFileName, 
        settings.fontSize, 
        settings.offsetMm, 
        settings.addStick, 
        settings.stickLength
    );

    // الحفظ بالصيغتين
    fs.writeFileSync('AxisLab_Final_Topper.svg', result.svg, 'utf8');
    fs.writeFileSync('AxisLab_Final_Topper.dxf', result.dxf, 'utf8');

    console.log("✅ تمت العملية بنجاح وبدقة علمية عالية (بدون خطوط متقاطعة)!");
    console.log("📂 تم توليد الملفات الجاهزة للقص:");
    console.log("  1️⃣ AxisLab_Final_Topper.svg (بطبقتين: CUT للقص و ENGRAVE للرش)");
    console.log("  2️⃣ AxisLab_Final_Topper.dxf (مطلوب جداً في السوق للمكائن الأخرى)");

} catch (error) {
    console.error("❌ حدث خطأ في عملية التوليد:", error.message);
}