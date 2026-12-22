/**
 * AXIS LAB PRO - Islamic Patterns Engine
 * محرك الزخارف الإسلامية والمشربيات (Parametric Islamic Geometry)
 */

class IslamicPatterns {
    
    /**
     * توليد نجمة ثمانية إسلامية كلاسيكية مع الخطوط المتداخلة (Girih)
     * @param {number} cx مركز X
     * @param {number} cy مركز Y
     * @param {number} size حجم النجمة
     */
    static generate8PointStar(cx, cy, size) {
        const r1 = size / 2;
        const r2 = size / 4; // عمق التداخل
        
        let path = '';
        for (let i = 0; i < 8; i++) {
            const angle1 = (i * 45) * (Math.PI / 180);
            const angle2 = (i * 45 + 22.5) * (Math.PI / 180);
            
            const px1 = cx + r1 * Math.cos(angle1);
            const py1 = cy + r1 * Math.sin(angle1);
            
            const px2 = cx + r2 * Math.cos(angle2);
            const py2 = cy + r2 * Math.sin(angle2);
            
            if (i === 0) {
                path += `M ${px1} ${py1} L ${px2} ${py2}`;
            } else {
                path += ` L ${px1} ${py1} L ${px2} ${py2}`;
            }
        }
        return path + ' Z';
    }

    /**
     * توليد لوح زخرفي كامل (Mashrabiya Panel)
     * @param {number} panelWidth عرض اللوح
     * @param {number} panelHeight ارتفاع اللوح
     * @param {number} starSize حجم النجمة الواحدة
     * @param {number} gap المسافة الفاصلة بين النجمات
     */
    static generateMashrabiyaPanel(panelWidth, panelHeight, starSize = 40, gap = 5) {
        const step = starSize + gap;
        let svgPaths = '';

        // الإطار الخارجي للوح (Outer Cut)
        svgPaths += `<rect x="0" y="0" width="${panelWidth}" height="${panelHeight}" fill="none" stroke="#000000" stroke-width="0.1"/>\n`;

        // توليد مصفوفة الزخارف الإسلامية الداخلية (Inner Engrave/Cut)
        svgPaths += `<g stroke="#FF0000" stroke-width="0.1" fill="none">\n`;
        
        for (let y = step / 2; y <= panelHeight - (step / 2); y += step) {
            for (let x = step / 2; x <= panelWidth - (step / 2); x += step) {
                // رسم النجمة
                svgPaths += `  <path d="${this.generate8PointStar(x, y, starSize)}" />\n`;
                
                // رسم الشكل الماسي الرابط بين النجمات (Connector) لتكتمل المشربية
                if (x + step < panelWidth && y + step < panelHeight) {
                    const cx = x + step / 2;
                    const cy = y + step / 2;
                    const ds = gap * 1.5;
                    svgPaths += `  <path d="M ${cx} ${cy - ds} L ${cx + ds} ${cy} L ${cx} ${cy + ds} L ${cx - ds} ${cy} Z" />\n`;
                }
            }
        }
        svgPaths += `</g>`;

        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 ${panelWidth + 10} ${panelHeight + 10}" width="${panelWidth}mm" height="${panelHeight}mm">
            ${svgPaths}
        </svg>`;
    }
}

module.exports = { IslamicPatterns };