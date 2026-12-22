/**
 * AXIS LAB PRO - Dynamic Font & Text Engine
 * محرك الخطوط والنصوص العربية الديناميكي
 */

const opentype = require('opentype.js');
const ArabicReshaper = require('arabic-persian-reshaper').ArabicReshaper;
const fs = require('fs');
const path = require('path');

/**
 * جلب قائمة بجميع الخطوط المتوفرة في المجلد (أكثر من 700 خط)
 * @param {string} fontsDir مسار مجلد الخطوط
 * @returns {Array} قائمة بأسماء ملفات الخطوط
 */
function getAvailableFonts(fontsDir = './Fonts') {
    if (!fs.existsSync(fontsDir)) {
        return [];
    }
    const files = fs.readdirSync(fontsDir);
    // جلب ملفات ttf و otf فقط
    return files.filter(file => file.toLowerCase().endsWith('.ttf') || file.toLowerCase().endsWith('.otf'));
}

/**
 * دالة لتحويل النص العربي إلى مسار ليزر باستخدام أي خط متوفر
 * @param {string} text النص المطلوب
 * @param {string} fontFileName اسم ملف الخط (مثلاً: 'MCS-Diwani.ttf')
 * @param {number} fontSize حجم الخط
 * @param {string} fontsDir مسار مجلد الخطوط
 */
function generateLaserTextPath(text, fontFileName, fontSize = 72, fontsDir = './Fonts') {
    try {
        const fontPath = path.join(fontsDir, fontFileName);
        
        if (!fs.existsSync(fontPath)) {
            throw new Error(`ملف الخط غير موجود: ${fontPath}`);
        }

        // 1. إعادة تشكيل الحروف العربية
        const reshaper = new ArabicReshaper({ language: 'ar', useEnDashForZwnj: false });
        const reshapedText = reshaper.convertArabic(text);

        // 2. تحميل الخط المخصص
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
    getAvailableFonts
};