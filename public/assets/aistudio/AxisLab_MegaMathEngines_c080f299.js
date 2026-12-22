/**
 * AXIS LAB PRO - Mega Math Engines (1000x Edition)
 * محركات الإضافات الخمس الجبارة: الفوانيس، المنظمات، التقويم الدائم، ستاندات الكيك، والهافتون.
 * تعتمد على أقصى درجات الحسابات المثلثية والهندسية للتصنيع الرقمي.
 */

const makerjs = require('makerjs');

// 1. محرك الفوانيس (Parametric Lanterns)
class LanternEngine {
    /**
     * حساب أوجه الفانوس الهرمية (Trapezoid) مع مفاصل التعشيق
     */
    static generatePanel(bottomWidth, topWidth, height, thickness) {
        const models = {};
        const dx = (bottomWidth - topWidth) / 2;
        
        // حساب طول الضلع المائل باستخدام فيثاغورس
        const slantLength = Math.sqrt(dx * dx + height * height);
        const angle = Math.atan2(height, dx) * (180 / Math.PI);

        // الوجه الشبه منحرف (Trapezoid)
        models.panel = new makerjs.models.ConnectTheDots(true, [
            [0, 0],
            [bottomWidth, 0],
            [bottomWidth - dx, height],
            [dx, height]
        ]);

        // يمكن هنا تفريغ الوجه بنقش إسلامي باستخدام IslamicPatterns
        // هذا مجرد إطار جاهز للقص
        return {
            svg: makerjs.exporter.toSVG(models, { stroke: 'black', strokeWidth: 0.1 }),
            slantLength: slantLength,
            angle: angle
        };
    }
}

// 2. محرك منظمات المكاتب (Tiered Organizers)
class OrganizerEngine {
    /**
     * توليد الجدار الجانبي المدرج (Stepped Side Panel)
     */
    static generateSteppedSide(depth, baseHeight, stepWidth, stepHeightCount, thickness) {
        let pts = [[0, 0], [depth, 0], [depth, baseHeight]];
        
        let currentX = depth;
        let currentY = baseHeight;

        for (let i = 0; i < stepHeightCount; i++) {
            currentX -= stepWidth;
            pts.push([currentX, currentY]);
            currentY += baseHeight; // الصعود للدرجة التالية
            pts.push([currentX, currentY]);
        }
        
        pts.push([0, currentY]); // إغلاق الشكل
        
        const model = new makerjs.models.ConnectTheDots(true, pts);
        return makerjs.exporter.toSVG(model, { stroke: 'black', strokeWidth: 0.1 });
    }
}

// 3. محرك التقويم الدائم والساعات (Perpetual Calendars & Clocks)
class CalendarClockEngine {
    /**
     * توليد أقراص متداخلة للتقويم مع تروس دائرية للتحريك
     */
    static generateDial(radius, teethCount, holeRadius) {
        const models = {};
        
        // الدائرة المركزية (الثقب للمحور)
        models.centerHole = new makerjs.paths.Circle([0, 0], holeRadius);
        
        // الترس الخارجي (Gear) للتحريك بالإصبع
        const gearDepth = 3;
        const outerRadius = radius + gearDepth;
        const innerRadius = radius - gearDepth;
        const angleStep = (Math.PI * 2) / teethCount;
        
        let gearPath = '';
        for (let i = 0; i < teethCount; i++) {
            const a1 = i * angleStep;
            const a2 = (i + 0.5) * angleStep;
            
            const px1 = innerRadius * Math.cos(a1);
            const py1 = innerRadius * Math.sin(a1);
            const px2 = outerRadius * Math.cos(a2);
            const py2 = outerRadius * Math.sin(a2);
            
            if (i === 0) gearPath += `M ${px1} ${py1} L ${px2} ${py2}`;
            else gearPath += ` L ${px1} ${py1} L ${px2} ${py2}`;
        }
        gearPath += ' Z';
        
        return `<svg viewBox="-${outerRadius+5} -${outerRadius+5} ${(outerRadius+5)*2} ${(outerRadius+5)*2}">
            <path d="${gearPath}" fill="none" stroke="black" stroke-width="0.1"/>
            <circle cx="0" cy="0" r="${holeRadius}" fill="none" stroke="black" stroke-width="0.1"/>
        </svg>`;
    }
}

// 4. محرك ستاندات الكيك متعددة الطوابق (Multi-Tier Cake Stands)
class CakeStandEngine {
    /**
     * توليد القاعدة المتصالبة X-Base بفتحات التعشيق
     */
    static generateCrossBase(width, height, thickness) {
        const slotWidth = thickness;
        const slotHeight = height / 2;
        
        // القطعة الأولى (الشق من الأسفل)
        const piece1 = `M 0 0 L ${(width-slotWidth)/2} 0 L ${(width-slotWidth)/2} ${slotHeight} L ${(width+slotWidth)/2} ${slotHeight} L ${(width+slotWidth)/2} 0 L ${width} 0 L ${width} ${height} L 0 ${height} Z`;
        
        // القطعة الثانية (الشق من الأعلى)
        const piece2 = `M 0 0 L ${width} 0 L ${width} ${height} L ${(width+slotWidth)/2} ${height} L ${(width+slotWidth)/2} ${slotHeight} L ${(width-slotWidth)/2} ${slotHeight} L ${(width-slotWidth)/2} ${height} L 0 ${height} Z`;

        return {
            piece1: `<path d="${piece1}" fill="none" stroke="black" stroke-width="0.1"/>`,
            piece2: `<path d="${piece2}" fill="none" stroke="black" stroke-width="0.1"/>`
        };
    }
}

// 5. محرك الهافتون الفيكتوري (Vector Halftone)
class HalftoneEngine {
    /**
     * توليد شبكة دوائر هافتون بناءً على دالة رياضية موجية (Sine Wave) لمحاكاة تدرج لوني
     */
    static generateWaveHalftone(width, height, resolution = 10, maxRadius = 4.5) {
        let svg = '';
        for (let y = 0; y < height; y += resolution) {
            for (let x = 0; x < width; x += resolution) {
                // محاكاة الكثافة اللونية باستخدام موجة جيبية
                const density = (Math.sin(x * 0.05) * Math.cos(y * 0.05) + 1) / 2; 
                const r = density * maxRadius;
                if (r > 0.5) { // تجاهل الدوائر الصغيرة جداً لتوفير وقت الليزر
                    svg += `<circle cx="${x}" cy="${y}" r="${r}" fill="#000000" />\n`;
                }
            }
        }
        return `<svg viewBox="0 0 ${width} ${height}">${svg}</svg>`;
    }
}

module.exports = { 
    LanternEngine, 
    OrganizerEngine, 
    CalendarClockEngine, 
    CakeStandEngine, 
    HalftoneEngine 
};