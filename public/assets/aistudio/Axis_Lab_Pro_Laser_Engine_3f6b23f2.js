/**
 * AXIS LAB PRO - Laser Vector Engine
 * المحرك الخاص بتوليد ملفات القص (SVG) مباشرة
 * 
 * لتشغيل المحرك لأول مرة، افتح موجه الأوامر (Terminal) في مجلد المشروع واكتب:
 * npm install opentype.js arabic-persian-reshaper
 */

const opentype = require('opentype.js');
const ArabicReshaper = require('arabic-persian-reshaper').ArabicReshaper;
const fs = require('fs');

/**
 * 1. تحويل الاسم العربي إلى مسار قص ليزر (Vector Path)
 */
function generateLaserTextPath(text, fontPath, fontSize = 72) {
    try {
        const reshaper = new ArabicReshaper({ language: 'ar', useEnDashForZwnj: false });
        const reshapedText = reshaper.convertArabic(text);
        const font = opentype.loadSync(fontPath);
        const path = font.getPath(reshapedText, 0, 0, fontSize);
        return `<path d="${path.toPathData(2)}" fill="none" stroke="#FF0000" stroke-width="0.1" />`;
    } catch (error) {
        console.error("خطأ في قراءة الخط، تأكد من مسار ملف الخط (.ttf)", error);
        return "";
    }
}

/**
 * 2. توليد حافة معشقة (صناديق الأصابع - Finger Joints)
 */
function generateFingerJointEdge(startX, startY, length, thickness, tabsCount, isMale) {
    const tabWidth = length / tabsCount;
    let pathString = `M ${startX} ${startY}`;
    let currentX = startX;
    let isCurrentlyProtruding = isMale;

    for (let i = 0; i < tabsCount; i++) {
        const nextX = currentX + tabWidth;
        const yOffset = isCurrentlyProtruding ? thickness : 0;
        
        pathString += ` L ${currentX} ${startY + yOffset}`;
        pathString += ` L ${nextX} ${startY + yOffset}`;
        pathString += ` L ${nextX} ${startY}`;
        
        currentX = nextX;
        isCurrentlyProtruding = !isCurrentlyProtruding;
    }
    return pathString;
}

/**
 * 3. توليد قاعدة أكريليك مع فتحة تثبيت في المنتصف
 */
function generateSlottedBase(width, height, thickness, slotLength) {
    const slotX = (width - slotLength) / 2;
    const slotY = (height - thickness) / 2;
    
    return `
        <!-- الإطار الخارجي -->
        <rect x="0" y="0" width="${width}" height="${height}" rx="5" ry="5" fill="none" stroke="#000000" stroke-width="0.1" />
        <!-- الفتحة الداخلية -->
        <rect x="${slotX}" y="${slotY}" width="${slotLength}" height="${thickness}" fill="none" stroke="#FF0000" stroke-width="0.1" />
    `;
}

/**
 * 4. تجميع ملف الـ SVG النهائي
 */
function createFinalLaserFile(width, height, innerContent) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm">
        ${innerContent}
    </svg>`;
}

// تصدير الدوال لاستخدامها في تطبيق Electron الخاص بك
module.exports = {
    generateLaserTextPath,
    generateFingerJointEdge,
    generateSlottedBase,
    createFinalLaserFile
};

/**
 * =========================================
 * دالة اختبارية (للتجربة المباشرة فوراً)
 * =========================================
 */
// أزل التعليق عن السطور أدناه وجرب تشغيل الملف عبر (node Axis_Lab_Pro_Laser_Engine.js)
/*
const standWidth = 200;
const standHeight = 100;
const materialThickness = 2.8;
const nameSlotLength = 150;

const baseSVG = generateSlottedBase(standWidth, standHeight, materialThickness, nameSlotLength);
const finalFile = createFinalLaserFile(standWidth, standHeight, baseSVG);

fs.writeFileSync('test_stand.svg', finalFile, 'utf8');
console.log('تم توليد ملف test_stand.svg بنجاح!');
*/