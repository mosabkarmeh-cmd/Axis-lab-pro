/**
 * AXIS LAB PRO - Font & Text Engine
 * محرك الخطوط والنصوص العربية
 * 
 * يتولى هذا الملف معالجة النصوص العربية، ربط الحروف، وتحويلها إلى مسارات ليزر.
 */

const opentype = require('opentype.js');
const ArabicReshaper = require('arabic-persian-reshaper').ArabicReshaper;
const fs = require('fs');
const path = require('path');

// مكتبة الخطوط العربية المعتمدة (يجب أن تضع ملفات الخطوط في مجلد 'fonts')
// تم استلهام هذه القائمة من الخطوط الاحترافية المطلوبة في السوق
const ARABIC_FONTS = {
    'amiri': 'Amiri-Regular.ttf',
    'amiri-bold': 'Amiri-Bold.ttf',
    'cairo': 'Cairo-Regular.ttf',
    'tajawal': 'Tajawal-Regular.ttf',
    'changa': 'Changa-Regular.ttf',
    'reemkufi': 'ReemKufi.ttf',
    'ruqaa': 'ArefRuqaa-Regular.ttf',
    'messiri': 'ElMessiri-Regular.ttf',
    'lalezar': 'Lalezar-Regular.ttf',
    'jameel': 'JameelNoori.ttf' // خط الرقعة/الديواني المشهور
};

/**
 * دالة لتحويل النص العربي إلى مسار ليزر
 * @param {string} text النص المطلوب
 * @param {string} fontKey مفتاح الخط (مثال: 'amiri')
 * @param {number} fontSize حجم الخط
 * @param {string} fontsDir مسار مجلد الخطوط
 */
function generateLaserTextPath(text, fontKey = 'amiri', fontSize = 72, fontsDir = './fonts') {
    try {
        const fontFileName = ARABIC_FONTS[fontKey];
        if (!fontFileName) throw new Error("الخط غير موجود في المكتبة.");

        const fontPath = path.join(fontsDir, fontFileName);
        if (!fs.existsSync(fontPath)) {
            throw new Error(`ملف الخط غير موجود: ${fontPath}. يرجى تحميله وضعه في مجلد fonts.`);
        }

        // 1. إعادة تشكيل الحروف العربية (Arabic Reshaping)
        const reshaper = new ArabicReshaper({ language: 'ar', useEnDashForZwnj: false });
        const reshapedText = reshaper.convertArabic(text);

        // 2. تحميل الخط
        const font = opentype.loadSync(fontPath);

        // 3. تحويل النص إلى مسارات
        const pathObj = font.getPath(reshapedText, 0, 0, fontSize);
        
        // 4. استخراج كود SVG
        return `<path d="${pathObj.toPathData(2)}" fill="none" stroke="#FF0000" stroke-width="0.1" />`;
    } catch (error) {
        console.error("❌ خطأ في محرك النصوص:", error.message);
        return "";
    }
}

module.exports = {
    generateLaserTextPath,
    ARABIC_FONTS
};