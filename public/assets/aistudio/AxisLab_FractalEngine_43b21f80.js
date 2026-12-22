/**
 * AXIS LAB PRO - Fractal Geometry Engine
 * محرك الفركتلات (الأشكال الكسيرية التكرارية) للقص بالليزر
 * مثالي لتوليد تعليقات شتوية (Snowflakes) وقواعد أكواب فاخرة.
 */

class FractalEngine {
    /**
     * حساب نقاط منحنى كوش (Koch Curve) رياضياً
     */
    static getKochPoints(p1, p2, depth) {
        if (depth === 0) return [p2];
        
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        
        const pA = { x: p1.x + dx / 3, y: p1.y + dy / 3 };
        const pC = { x: p1.x + 2 * dx / 3, y: p1.y + 2 * dy / 3 };
        
        // حساب زاوية الرأس البارز (60 درجة)
        const angle = Math.atan2(dy, dx) - Math.PI / 3;
        const length = Math.sqrt(dx * dx + dy * dy) / 3;
        
        const pB = { 
            x: pA.x + length * Math.cos(angle), 
            y: pA.y + length * Math.sin(angle) 
        };
        
        // الاستدعاء الذاتي (Recursion) لكل قطعة
        return [
            ...this.getKochPoints(p1, pA, depth - 1),
            ...this.getKochPoints(pA, pB, depth - 1),
            ...this.getKochPoints(pB, pC, depth - 1),
            ...this.getKochPoints(pC, p2, depth - 1)
        ];
    }

    /**
     * توليد ندفة ثلج كوش (Koch Snowflake)
     * @param {number} cx مركز X
     * @param {number} cy مركز Y
     * @param {number} size الحجم (نصف القطر)
     * @param {number} depth مستوى التعقيد (1 إلى 5)
     */
    static generateKochSnowflake(cx = 100, cy = 100, size = 80, depth = 3) {
        // حساب رؤوس المثلث متساوي الأضلاع
        const p1 = { x: cx, y: cy - size };
        const p2 = { x: cx + size * Math.cos(Math.PI / 6), y: cy + size * Math.sin(Math.PI / 6) };
        const p3 = { x: cx - size * Math.cos(Math.PI / 6), y: cy + size * Math.sin(Math.PI / 6) };

        // توليد المنحنيات للأضلاع الثلاثة
        const points = [
            p1,
            ...this.getKochPoints(p1, p2, depth),
            ...this.getKochPoints(p2, p3, depth),
            ...this.getKochPoints(p3, p1, depth)
        ];

        // تحويل النقاط إلى مسار SVG
        let path = '';
        points.forEach((p, index) => {
            if (index === 0) path += `M ${p.x} ${p.y}`;
            else path += ` L ${p.x} ${p.y}`;
        });
        
        return path + ' Z';
    }

    /**
     * تغليف الفركتل بملف SVG جاهز للقص
     */
    static createFractalSVG(cx, cy, size, depth) {
        const pathData = this.generateKochSnowflake(cx, cy, size, depth);
        const width = cx * 2;
        const height = cy * 2;
        
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm">
            <path d="${pathData}" fill="none" stroke="#000000" stroke-width="0.1"/>
        </svg>`;
    }
}

module.exports = { FractalEngine };