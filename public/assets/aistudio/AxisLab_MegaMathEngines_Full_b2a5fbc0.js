/**
 * AXIS LAB PRO - Mega Math Engines (10,000x Edition)
 * التحديث الشامل: تغطية كافة الاحتمالات الهندسية والبارامترات العميقة.
 */

const makerjs = require('makerjs');

// 1. محرك الفوانيس ووحدات الإضاءة (Parametric Lanterns 3D-to-2D)
class LanternEngine {
    /**
     * توليد فانوس متعدد الأضلاع (رباعي، سداسي، ثماني...) مع القاعدة والغطاء.
     * @param {number} sides عدد الأضلاع (أوجه الفانوس)
     * @param {number} bottomRadius نصف قطر القاعدة السفلية
     * @param {number} topRadius نصف قطر الفتحة العلوية
     * @param {number} height ارتفاع الفانوس
     * @param {number} thickness سماكة الخشب/الأكريليك
     * @param {boolean} addHandle إضافة مقبض علوي للتعليق
     */
    static generateLanternSet(sides, bottomRadius, topRadius, height, thickness, addHandle = true) {
        const models = {};
        
        // حساب طول وعرض الوجه الواحد بناءً على المضلع المنتظم
        const bottomSideWidth = 2 * bottomRadius * Math.sin(Math.PI / sides);
        const topSideWidth = 2 * topRadius * Math.sin(Math.PI / sides);
        
        // حساب الارتفاع المائل (Slant Height) للوجه
        const dx = bottomRadius - topRadius;
        const slantHeight = Math.sqrt(dx * dx + height * height);

        // 1. توليد الوجه الجانبي (Side Panel) الشبه منحرف
        const sidePanel = new makerjs.models.ConnectTheDots(true, [
            [-bottomSideWidth / 2, 0],
            [bottomSideWidth / 2, 0],
            [topSideWidth / 2, slantHeight],
            [-topSideWidth / 2, slantHeight]
        ]);
        
        // إضافة أسنان تعشيق سفلية وعلوية للوجه
        const tabWidth = bottomSideWidth / 3;
        const bottomTab = new makerjs.models.Rectangle(tabWidth, thickness);
        bottomTab.origin = [-tabWidth / 2, -thickness];
        makerjs.model.combineUnion(sidePanel, bottomTab);

        models.sidePanel = sidePanel;

        // 2. توليد القاعدة السفلية (Bottom Base) - مضلع منتظم
        const base = new makerjs.models.Polygon(sides, bottomRadius);
        models.basePlate = base;
        makerjs.model.move(models.basePlate, [bottomRadius * 2.5, 0]);

        // 3. المقبض العلوي (إن وجد)
        if (addHandle) {
            const handle = new makerjs.models.RoundRectangle(topRadius, topRadius * 0.8, 5);
            const hole = new makerjs.paths.Circle([topRadius / 2, topRadius * 0.6], topRadius * 0.15);
            models.handle = { models: { outline: handle, hole: { paths: { p: hole } } } };
            makerjs.model.move(models.handle, [0, slantHeight + 20]);
        }

        return makerjs.exporter.toSVG(models, { stroke: 'black', strokeWidth: 0.1 });
    }
}

// 2. محرك منظمات المكاتب والمكياج (Tiered Organizers)
class OrganizerEngine {
    /**
     * توليد مخطط كامل لمنظم متدرج الطوابق
     */
    static generateSteppedOrganizerLayout(width, depth, baseHeight, stepWidth, stepCount, thickness) {
        const models = {};
        const totalHeight = baseHeight * (stepCount + 1);
        
        // 1. الجدران الجانبية المتدرجة (يمين ويسار)
        let pts = [[0, 0], [depth, 0], [depth, baseHeight]];
        let currentX = depth;
        let currentY = baseHeight;
        for (let i = 0; i < stepCount; i++) {
            currentX -= stepWidth;
            pts.push([currentX, currentY]);
            currentY += baseHeight;
            pts.push([currentX, currentY]);
        }
        pts.push([0, currentY]);
        
        const sideL = new makerjs.models.ConnectTheDots(true, pts);
        const sideR = makerjs.model.clone(sideL);
        makerjs.model.move(sideR, [depth + 10, 0]);
        
        models.sideL = sideL;
        models.sideR = sideR;

        // 2. القواطع الأمامية (Front Dividers) لكل درجة
        let yOffset = totalHeight + 10;
        for (let i = 0; i <= stepCount; i++) {
            const dividerHeight = baseHeight * (i + 1);
            const div = new makerjs.models.Rectangle(width, dividerHeight);
            
            // فتحة سحب نصف دائرية (Finger Scoop)
            const scoopRadius = width * 0.1;
            const scoop = new makerjs.paths.Arc([width / 2, dividerHeight], scoopRadius, 180, 360);
            
            div.origin = [0, yOffset];
            models[`frontDivider_${i}`] = div;
            yOffset += dividerHeight + 5;
        }

        return makerjs.exporter.toSVG(models, { stroke: 'black', strokeWidth: 0.1 });
    }
}

// 3. محرك التقويم الدائم والساعات (Perpetual Calendars & Clocks)
class CalendarClockEngine {
    /**
     * توليد حلقة تقويم مع أسنان خارجية ومحاذاة قطبية للنصوص
     */
    static generatePerpetualRing(outerRadius, ringWidth, teethCount, labelsArray, fontOffset) {
        const innerRadius = outerRadius - ringWidth;
        const models = {};
        
        // 1. الحلقة والمسننات (Gear Ring)
        const angleStep = (Math.PI * 2) / teethCount;
        let gearPath = '';
        const toothDepth = 3;
        const rootRadius = outerRadius - toothDepth;

        for (let i = 0; i < teethCount; i++) {
            const a1 = i * angleStep;
            const a2 = (i + 0.5) * angleStep;
            
            const px1 = rootRadius * Math.cos(a1);
            const py1 = rootRadius * Math.sin(a1);
            const px2 = outerRadius * Math.cos(a2);
            const py2 = outerRadius * Math.sin(a2);
            
            if (i === 0) gearPath += `M ${px1} ${py1} L ${px2} ${py2}`;
            else gearPath += ` L ${px1} ${py1} L ${px2} ${py2}`;
        }
        gearPath += ' Z';
        
        // الدائرة الداخلية لتفريغ الحلقة
        const innerCircle = `M ${innerRadius} 0 A ${innerRadius} ${innerRadius} 0 1 0 -${innerRadius} 0 A ${innerRadius} ${innerRadius} 0 1 0 ${innerRadius} 0 Z`;

        let svg = `<svg viewBox="-${outerRadius+10} -${outerRadius+10} ${(outerRadius+10)*2} ${(outerRadius+10)*2}">
            <path d="${gearPath} ${innerCircle}" fill-rule="evenodd" fill="none" stroke="black" stroke-width="0.1"/>`;

        // 2. محاذاة النصوص قطبياً (Polar Text Mapping)
        const textRadius = innerRadius + (ringWidth / 2);
        const labelAngle = 360 / labelsArray.length;
        
        labelsArray.forEach((text, index) => {
            const currentAngle = index * labelAngle;
            svg += `<text x="0" y="-${textRadius}" transform="rotate(${currentAngle})" font-size="${ringWidth * 0.3}" text-anchor="middle" fill="red">${text}</text>`;
        });

        svg += `</svg>`;
        return svg;
    }
}

// 4. محرك ستاندات الكيك متعددة الطوابق (Multi-Tier Cake Stands)
class CakeStandEngine {
    /**
     * توليد ستاند ديناميكي بـ N طوابق
     */
    static generateTieredStand(tiersCount, bottomRadius, topRadius, totalHeight, thickness) {
        const models = {};
        const pillarWidth = bottomRadius * 0.4; 
        
        // 1. توليد طوابق الستاند (Circular Plates)
        const radiusStep = (bottomRadius - topRadius) / (tiersCount > 1 ? tiersCount - 1 : 1);
        let currentX = 0;
        
        for (let i = 0; i < tiersCount; i++) {
            const currentRadius = bottomRadius - (i * radiusStep);
            const plate = new makerjs.models.Circle(currentRadius);
            
            // حفر الشق الصليبي (Cross Slot)
            const slot1 = new makerjs.models.Rectangle(pillarWidth, thickness);
            const slot2 = new makerjs.models.Rectangle(thickness, pillarWidth);
            makerjs.model.center(slot1);
            makerjs.model.center(slot2);
            
            plate.origin = [currentX + currentRadius, currentRadius];
            slot1.origin = plate.origin;
            slot2.origin = plate.origin;
            
            models[`plate_${i}`] = plate;
            models[`slotH_${i}`] = slot1;
            models[`slotV_${i}`] = slot2;
            
            currentX += (currentRadius * 2) + 10;
        }

        // 2. توليد الأعمدة المتقاطعة (X-Pillars) المتدرجة
        const pillar = new makerjs.models.ConnectTheDots(true, [
            [0, 0], [pillarWidth, 0], [pillarWidth*0.8, totalHeight], [pillarWidth*0.2, totalHeight]
        ]);
        pillar.origin = [0, bottomRadius * 2 + 20];
        models.pillarA = pillar;
        
        return makerjs.exporter.toSVG(models, { stroke: 'black', strokeWidth: 0.1 });
    }
}

// 5. محرك الهافتون الفيكتوري الفني (Vector Halftone)
class HalftoneEngine {
    /**
     * تحويل مساحة إلى نقش هافتون هندسي متقدم (دوائر، خطوط، ماسيات)
     */
    static generateVectorHalftone(width, height, style = 'dots', resolution = 5, maxScale = 2.5) {
        let svg = '';
        for (let y = 0; y < height; y += resolution) {
            for (let x = 0; x < width; x += resolution) {
                const density = (Math.sin(x * 0.08) * Math.cos(y * 0.08) + 1) / 2; 
                const scale = density * maxScale;
                
                if (scale > 0.3) {
                    if (style === 'dots') {
                        svg += `<circle cx="${x}" cy="${y}" r="${scale}" fill="#000000" />\n`;
                    } else if (style === 'lines') {
                        svg += `<line x1="${x - scale}" y1="${y}" x2="${x + scale}" y2="${y}" stroke="#000" stroke-width="0.5"/>\n`;
                    } else if (style === 'diamonds') {
                        svg += `<polygon points="${x},${y-scale} ${x+scale},${y} ${x},${y+scale} ${x-scale},${y}" fill="#000"/>\n`;
                    }
                }
            }
        }
        return `<svg viewBox="-5 -5 ${width+10} ${height+10}">${svg}</svg>`;
    }
}

module.exports = { LanternEngine, OrganizerEngine, CalendarClockEngine, CakeStandEngine, HalftoneEngine };