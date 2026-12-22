/**
 * AXIS LAB PRO - Geometry & Laser Engine
 * محرك الهندسة والقص
 * 
 * يتولى هذا الملف الحسابات الهندسية ورسم القواعد وحواف التعشيق (Finger Joints)
 */

/**
 * توليد قاعدة أكريليك مع فتحة تثبيت في المنتصف
 * @param {number} width العرض بالمليمتر
 * @param {number} height الارتفاع/العمق بالمليمتر
 * @param {number} thickness سماكة اللوح (لتحديد عرض الفتحة)
 * @param {number} slotLength طول الفتحة
 */
function generateSlottedBase(width, height, thickness, slotLength) {
    const slotX = (width - slotLength) / 2;
    const slotY = (height - thickness) / 2;
    
    return `
        <!-- الإطار الخارجي (أسود = قص كامل) -->
        <rect x="0" y="0" width="${width}" height="${height}" rx="5" ry="5" fill="none" stroke="#000000" stroke-width="0.1" />
        <!-- الفتحة الداخلية (أحمر = قص كامل من الداخل) -->
        <rect x="${slotX}" y="${slotY}" width="${slotLength}" height="${thickness}" fill="none" stroke="#FF0000" stroke-width="0.1" />
    `;
}

/**
 * توليد حافة معشقة (صناديق الأصابع - Finger Joints)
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
 * تجميع ملف الـ SVG النهائي ليكون متوافقاً مع LightBurn
 */
function createFinalLaserFile(width, height, innerContent) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm">
        ${innerContent}
    </svg>`;
}

module.exports = {
    generateSlottedBase,
    generateFingerJointEdge,
    createFinalLaserFile
};