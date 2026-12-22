/**
 * AXIS LAB PRO - Advanced Mathematical Shapes Engine (100x Edition)
 * محرك الأشكال الرياضية المعقدة
 * يعتمد على المعادلات البارامترية النقية لتوليد الزخارف، التروس، وخلايا النحل.
 */

class AdvancedMathShapes {
    
    /**
     * 1. معادلة السبيروجراف (الماندالا الهندسية - Hypotrochoid)
     * تستخدم بكثرة في قواعد الأكواب (Coasters) والنقش الزخرفي المعقد.
     * @param {number} R - نصف قطر الدائرة الكبيرة الثابتة
     * @param {number} r - نصف قطر الدائرة الصغيرة المتحركة
     * @param {number} d - مسافة نقطة الرسم عن المركز
     * @param {number} revolutions - عدد الدورات لاكتمال وإغلاق الشكل
     */
    static spirograph(R = 100, r = 2, d = 80, revolutions = 10) {
        let path = '';
        const steps = 1000 * revolutions; // دقة الرسم
        
        for (let i = 0; i <= steps; i++) {
            const t = (i / 1000) * Math.PI;
            // المعادلة الرياضية للـ Hypotrochoid
            const x = (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t);
            const y = (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t);
            
            // إضافة مركز وهمي للتوسيط (Offset to center)
            const cx = x + R;
            const cy = y + R;
            
            path += (i === 0) ? `M ${cx} ${cy}` : ` L ${cx} ${cy}`;
        }
        return path + ' Z';
    }

    /**
     * 2. معادلة الترس الميكانيكي (Simplified Involute Gear)
     * تستخدم لتوليد تروس خشبية حقيقية تتداخل مع بعضها للألعاب الحركية
     * @param {number} teethCount - عدد الأسنان
     * @param {number} pitchRadius - نصف قطر دائرة الخطوة
     * @param {number} addendum - ارتفاع السن للخارج
     * @param {number} dedendum - عمق السن للداخل
     */
    static gear(teethCount = 20, pitchRadius = 50, addendum = 5, dedendum = 6) {
        const outerRadius = pitchRadius + addendum;
        const innerRadius = pitchRadius - dedendum;
        const anglePerTooth = (Math.PI * 2) / teethCount;
        let path = '';

        for (let i = 0; i < teethCount; i++) {
            const angle = i * anglePerTooth;
            const nextAngle = (i + 1) * anglePerTooth;
            const midAngle1 = angle + (anglePerTooth * 0.25);
            const midAngle2 = angle + (anglePerTooth * 0.75);

            // نقطة قاع السن
            const p1x = innerRadius * Math.cos(angle);
            const p1y = innerRadius * Math.sin(angle);
            
            // نقطة قمة السن (بداية)
            const p2x = outerRadius * Math.cos(midAngle1);
            const p2y = outerRadius * Math.sin(midAngle1);

            // نقطة قمة السن (نهاية)
            const p3x = outerRadius * Math.cos(midAngle2);
            const p3y = outerRadius * Math.sin(midAngle2);

            // نقطة قاع السن التالي
            const p4x = innerRadius * Math.cos(nextAngle);
            const p4y = innerRadius * Math.sin(nextAngle);

            if (i === 0) path += `M ${p1x} ${p1y}`;
            else path += ` L ${p1x} ${p1y}`;

            path += ` L ${p2x} ${p2y} L ${p3x} ${p3y} L ${p4x} ${p4y}`;
        }
        return path + ' Z';
    }

    /**
     * 3. شبكة خلايا النحل (Honeycomb / Hexagonal Lattice)
     * تستخدم لحشو وتفريغ الأشكال الكبيرة لتخفيف وزنها أو إعطاء شكل جمالي
     * @param {number} width - عرض المساحة الإجمالي
     * @param {number} height - ارتفاع المساحة الإجمالي
     * @param {number} hexRadius - نصف قطر الخلية السداسية
     * @param {number} spacing - سماكة الخط الفاصل بين الخلايا
     */
    static honeycombLattice(width, height, hexRadius = 10, spacing = 2) {
        const hexHeight = Math.sqrt(3) * hexRadius;
        const hexWidth = 2 * hexRadius;
        const xOffset = (hexWidth * 3/4) + spacing;
        const yOffset = hexHeight + spacing;
        
        let svgGroup = '<g stroke="#FF0000" stroke-width="0.1" fill="none">\n';

        let row = 0;
        for (let y = 0; y < height + hexHeight; y += yOffset / 2) {
            const startX = (row % 2 === 0) ? 0 : xOffset / 2;
            for (let x = startX; x < width + hexWidth; x += xOffset) {
                // رسم مسدس واحد (Hexagon)
                let hexPath = '';
                for (let i = 0; i < 6; i++) {
                    const angle_deg = 60 * i;
                    const angle_rad = Math.PI / 180 * angle_deg;
                    const hx = x + hexRadius * Math.cos(angle_rad);
                    const hy = y + hexRadius * Math.sin(angle_rad);
                    hexPath += (i === 0 ? `M ${hx} ${hy}` : ` L ${hx} ${hy}`);
                }
                svgGroup += `<path d="${hexPath} Z" />\n`;
            }
            row++;
        }
        svgGroup += '</g>';
        return svgGroup;
    }
}

module.exports = { AdvancedMathShapes };