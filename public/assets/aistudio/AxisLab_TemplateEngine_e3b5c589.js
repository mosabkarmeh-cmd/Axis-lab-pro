/**
 * AXIS LAB PRO - Parametric Template Engine
 * محرك القوالب الهندسية (أقواس، ستاندات، قواعد)
 * يعتمد على التوليد الرياضي الدقيق (Parametric SVG Generation) لمنع التشوه عند تغيير المقاسات.
 */

/**
 * توليد مسار (Path) لأي شكل هندسي بناءً على الأبعاد
 */
class ShapeGenerator {
    
    // 1. مستطيل / مربع (مع زوايا دائرية اختيارية)
    static rect(width, height, radius = 0) {
        if (radius === 0) {
            return `M 0 0 L ${width} 0 L ${width} ${height} L 0 ${height} Z`;
        }
        // رسم مستطيل بحواف دائرية (Rounded Rectangle)
        return `
            M ${radius} 0 
            L ${width - radius} 0 A ${radius} ${radius} 0 0 1 ${width} ${radius}
            L ${width} ${height - radius} A ${radius} ${radius} 0 0 1 ${width - radius} ${height}
            L ${radius} ${height} A ${radius} ${radius} 0 0 1 0 ${height - radius}
            L 0 ${radius} A ${radius} ${radius} 0 0 1 ${radius} 0 Z
        `.trim();
    }

    // 2. قبة نصف دائرية (Arch Dome)
    static archDome(width, height) {
        const r = width / 2; // نصف القطر
        const straightHeight = height - r; // ارتفاع الجزء المستقيم
        
        return `
            M 0 ${height} 
            L 0 ${r} 
            A ${r} ${r} 0 0 1 ${width} ${r} 
            L ${width} ${height} 
            Z
        `.trim();
    }

    // 3. قبة جامع (Islamic Mosque Arch)
    static archMosque(width, height) {
        const midX = width / 2;
        const curveStartY = height * 0.4; // بداية الانحناء من الأسفل
        
        // استخدام منحنيات بيزيه (Bezier Curves) لرسم قبة إسلامية متناظرة
        return `
            M 0 ${height}
            L 0 ${curveStartY}
            C 0 ${curveStartY * 0.5}, ${midX * 0.5} ${height * 0.1}, ${midX} 0
            C ${width - (midX * 0.5)} ${height * 0.1}, ${width} ${curveStartY * 0.5}, ${width} ${curveStartY}
            L ${width} ${height}
            Z
        `.trim();
    }

    // 4. قبة مدببة أوجي (Ogee Arch)
    static archOgee(width, height) {
        const midX = width / 2;
        const h1 = height * 0.6; // ارتفاع الجزء السفلي المستقيم تقريباً
        const cp1 = { x: 0, y: height * 0.2 };
        const cp2 = { x: midX * 0.8, y: height * 0.3 };
        
        return `
            M 0 ${height}
            L 0 ${h1}
            C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${midX} 0
            C ${width - cp2.x} ${cp2.y}, ${width - cp1.x} ${cp1.y}, ${width} ${h1}
            L ${width} ${height}
            Z
        `.trim();
    }
}

/**
 * إضافة فتحات التعليق (Mounting Holes)
 * @param {number} width 
 * @param {number} height 
 * @param {string} holeType ('none', 'one', 'two', 'four')
 * @param {number} diameter قطر الفتحة
 * @param {number} margin البعد عن الحافة
 */
function generateHoles(width, height, holeType, diameter = 3, margin = 5) {
    const r = diameter / 2;
    let holes = '';
    const addCircle = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#FF0000" stroke-width="0.1"/>`;

    switch (holeType) {
        case 'one': // فتحة واحدة بالأعلى منتصف
            holes += addCircle(width / 2, margin + r);
            break;
        case 'two': // فتحتين (أعلى اليمين واليسار)
            holes += addCircle(margin + r, margin + r);
            holes += addCircle(width - margin - r, margin + r);
            break;
        case 'four': // 4 فتحات في الزوايا
            holes += addCircle(margin + r, margin + r);
            holes += addCircle(width - margin - r, margin + r);
            holes += addCircle(margin + r, height - margin - r);
            holes += addCircle(width - margin - r, height - margin - r);
            break;
    }
    return holes;
}

/**
 * دالة التوليد الشاملة للقالب
 * @param {Object} options خيارات القالب
 */
function buildTemplate(options) {
    const {
        shapeType = 'rect',
        width = 200,
        height = 120,
        radius = 0,
        holeType = 'none',
        holeDiameter = 3,
        holeMargin = 5,
        hasBaseSlot = false,
        materialThickness = 3,
        slotWidth = 40
    } = options;

    // 1. توليد المسار الأساسي للشكل (Outer Cut)
    let shapePath = '';
    if (shapeType === 'rect') shapePath = ShapeGenerator.rect(width, height, radius);
    else if (shapeType === 'archDome') shapePath = ShapeGenerator.archDome(width, height);
    else if (shapeType === 'archMosque') shapePath = ShapeGenerator.archMosque(width, height);
    else if (shapeType === 'archOgee') shapePath = ShapeGenerator.archOgee(width, height);

    let finalSVG = `<path d="${shapePath}" fill="none" stroke="#000000" stroke-width="0.1"/>`;

    // 2. إضافة فتحات التعليق (إن وجدت)
    if (holeType !== 'none') {
        finalSVG += '\n' + generateHoles(width, height, holeType, holeDiameter, holeMargin);
    }

    // 3. إضافة فتحة تعشيق القاعدة السفلية (إن وجدت)
    if (hasBaseSlot) {
        const slotX = (width - slotWidth) / 2;
        const slotY = height - materialThickness - 2; // قريبة من الحافة السفلية
        finalSVG += `\n<rect x="${slotX}" y="${slotY}" width="${slotWidth}" height="${materialThickness}" fill="none" stroke="#FF0000" stroke-width="0.1"/>`;
    }

    // تغليف بـ SVG Tag
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -10 ${width} ${height + 20}" width="${width}mm" height="${height}mm">
        ${finalSVG}
    </svg>`;
}

module.exports = {
    ShapeGenerator,
    buildTemplate
};