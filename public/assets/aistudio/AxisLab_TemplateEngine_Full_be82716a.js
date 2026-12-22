/**
 * AXIS LAB PRO - 10x Parametric Template Engine
 * محرك القوالب الهندسية الشامل (كافة الأشكال والأقواس)
 * يعتمد على التوليد الرياضي الدقيق (Parametric SVG Generation) باستخدام منحنيات بيزيه وأقواس SVG
 */

class ShapeGenerator {
    
    // 1. مستطيل / مربع (مع زوايا دائرية اختيارية)
    static rect(w, h, r = 0) {
        if (r === 0) return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;
        return `
            M ${r} 0 L ${w - r} 0 A ${r} ${r} 0 0 1 ${w} ${r}
            L ${w} ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h}
            L ${r} ${h} A ${r} ${r} 0 0 1 0 ${h - r}
            L 0 ${r} A ${r} ${r} 0 0 1 ${r} 0 Z
        `.trim();
    }

    // 2. دائرة / بيضوي (Circle/Ellipse)
    static circle(w, h) {
        const rx = w / 2;
        const ry = h / 2;
        return `M 0 ${ry} A ${rx} ${ry} 0 1 1 ${w} ${ry} A ${rx} ${ry} 0 1 1 0 ${ry} Z`;
    }

    // 3. قبة نصف دائرية (Arch Dome)
    static archDome(w, h) {
        const r = w / 2; 
        return `M 0 ${h} L 0 ${r} A ${r} ${r} 0 0 1 ${w} ${r} L ${w} ${h} Z`;
    }

    // 4. قبة جامع (Islamic Mosque Arch)
    static archMosque(w, h) {
        const midX = w / 2;
        const curveStartY = h * 0.4;
        return `M 0 ${h} L 0 ${curveStartY} C 0 ${curveStartY * 0.5}, ${midX * 0.5} ${h * 0.1}, ${midX} 0 C ${w - (midX * 0.5)} ${h * 0.1}, ${w} ${curveStartY * 0.5}, ${w} ${curveStartY} L ${w} ${h} Z`;
    }

    // 5. مدبّب أوجي (Ogee Arch)
    static archOgee(w, h) {
        const midX = w / 2;
        const h1 = h * 0.6; 
        const cp1 = { x: 0, y: h * 0.2 };
        const cp2 = { x: midX * 0.8, y: h * 0.3 };
        return `M 0 ${h} L 0 ${h1} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${midX} 0 C ${w - cp2.x} ${cp2.y}, ${w - cp1.x} ${cp1.y}, ${w} ${h1} L ${w} ${h} Z`;
    }

    // 6. بصلي طويل (Onion Arch)
    static archOnion(w, h) {
        return `M 0 ${h} L 0 ${h * 0.4} C ${-w * 0.1} ${h * 0.2}, ${w * 0.2} ${h * 0.05}, ${w * 0.5} 0 C ${w * 0.8} ${h * 0.05}, ${w * 1.1} ${h * 0.2}, ${w} ${h * 0.4} L ${w} ${h} Z`;
    }

    // 7. ثلاثي الفصوص (Trefoil Arch)
    static archTrefoil(w, h) {
        const r1 = w * 0.2;
        const r2 = w * 0.25;
        return `M 0 ${h} L 0 ${h * 0.5} A ${r1} ${r1} 0 0 1 ${w * 0.25} ${h * 0.3} A ${r2} ${r2} 0 0 1 ${w * 0.75} ${h * 0.3} A ${r1} ${r1} 0 0 1 ${w} ${h * 0.5} L ${w} ${h} Z`;
    }

    // 8. بأكتاف مدرّجة (Stepped Arch)
    static archStepped(w, h) {
        const s1y = h * 0.6, s1x = w * 0.1;
        const s2y = h * 0.3, s2x = w * 0.25;
        return `M 0 ${h} L 0 ${s1y} L ${s1x} ${s1y} L ${s1x} ${s2y} L ${s2x} ${s2y} L ${s2x} 0 L ${w - s2x} 0 L ${w - s2x} ${s2y} L ${w - s1x} ${s2y} L ${w - s1x} ${s1y} L ${w} ${s1y} L ${w} ${h} Z`;
    }

    // 9. رأس مسنّن (Notched Arch)
    static archNotched(w, h) {
        return `M 0 ${h} L 0 ${h * 0.3} L ${w * 0.15} ${h * 0.3} L ${w * 0.5} 0 L ${w * 0.85} ${h * 0.3} L ${w} ${h * 0.3} L ${w} ${h} Z`;
    }

    // 10. بصلي بأكتاف (Bulb Arch)
    static archBulb(w, h) {
        return `M 0 ${h} L 0 ${h * 0.6} L ${w * 0.1} ${h * 0.6} C ${-w * 0.1} ${h * 0.2}, ${w * 0.3} 0, ${w * 0.5} 0 C ${w * 0.7} 0, ${w * 1.1} ${h * 0.2}, ${w * 0.9} ${h * 0.6} L ${w} ${h * 0.6} L ${w} ${h} Z`;
    }

    // 11. بصلي رشيق طويل (Spire Arch)
    static archSpire(w, h) {
        return `M 0 ${h} L 0 ${h * 0.7} C ${w * 0.1} ${h * 0.5}, ${w * 0.45} ${h * 0.2}, ${w * 0.5} 0 C ${w * 0.55} ${h * 0.2}, ${w * 0.9} ${h * 0.5}, ${w} ${h * 0.7} L ${w} ${h} Z`;
    }
}

/**
 * إضافة فتحات التعليق (Mounting Holes)
 */
function generateHoles(w, h, holeType, diameter = 3, margin = 5) {
    const r = diameter / 2;
    let holes = '';
    const addCircle = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#FF0000" stroke-width="0.1"/>`;

    switch (holeType) {
        case 'one': holes += addCircle(w / 2, margin + r); break;
        case 'two': 
            holes += addCircle(margin + r, margin + r);
            holes += addCircle(w - margin - r, margin + r);
            break;
        case 'four': 
            holes += addCircle(margin + r, margin + r);
            holes += addCircle(w - margin - r, margin + r);
            holes += addCircle(margin + r, h - margin - r);
            holes += addCircle(w - margin - r, h - margin - r);
            break;
    }
    return holes;
}

/**
 * دالة التوليد الشاملة للقالب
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

    let shapePath = '';
    
    // توجيه رياضي ذكي لـ 11 شكل هندسي
    const shapesMap = {
        'rect': () => ShapeGenerator.rect(width, height, radius),
        'circle': () => ShapeGenerator.circle(width, height),
        'archDome': () => ShapeGenerator.archDome(width, height),
        'archMosque': () => ShapeGenerator.archMosque(width, height),
        'archOgee': () => ShapeGenerator.archOgee(width, height),
        'archOnion': () => ShapeGenerator.archOnion(width, height),
        'archTrefoil': () => ShapeGenerator.archTrefoil(width, height),
        'archStepped': () => ShapeGenerator.archStepped(width, height),
        'archNotched': () => ShapeGenerator.archNotched(width, height),
        'archBulb': () => ShapeGenerator.archBulb(width, height),
        'archSpire': () => ShapeGenerator.archSpire(width, height)
    };

    if (shapesMap[shapeType]) {
        shapePath = shapesMap[shapeType]();
    } else {
        shapePath = ShapeGenerator.rect(width, height, 0);
    }

    let finalSVG = `<path d="${shapePath}" fill="none" stroke="#000000" stroke-width="0.1"/>`;

    if (holeType !== 'none') {
        finalSVG += '\n' + generateHoles(width, height, holeType, holeDiameter, holeMargin);
    }

    if (hasBaseSlot) {
        const slotX = (width - slotWidth) / 2;
        const slotY = height - materialThickness - 2; 
        finalSVG += `\n<rect x="${slotX}" y="${slotY}" width="${slotWidth}" height="${materialThickness}" fill="none" stroke="#FF0000" stroke-width="0.1"/>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${width + 20} ${height + 20}" width="${width}mm" height="${height}mm">
        ${finalSVG}
    </svg>`;
}

module.exports = {
    ShapeGenerator,
    buildTemplate
};