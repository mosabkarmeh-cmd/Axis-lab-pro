/**
 * AXIS LAB PRO - Ultimate BoxMaker Engine (100x Edition)
 * محرك الصناديق الاحترافي (مستلهم من BoxMaker ومطور لمعايير الصناعة)
 * 
 * الميزات المضافة من التعلم:
 * 1. تعويض الكيرف (Kerf Compensation): لضمان تماسك الصندوق بدون غراء.
 * 2. تناظر الأسنان (Symmetrical Tabs): يبدأ وينتهي بنفس نوع السن (بارز أو غائر).
 * 3. الصناديق المغلقة (Closed Boxes): 6 أوجه متداخلة.
 */

class BoxMakerEngine {
    
    /**
     * رسم حافة معشقة بدقة متناهية مع تعويض الكيرف (Kerf)
     * @param {number} length طول الحافة
     * @param {number} thickness سماكة المادة
     * @param {number} tabCount عدد الأسنان (يفضل أن يكون فردياً للتناظر)
     * @param {boolean} startMale هل تبدأ الحافة بسن بارز؟
     * @param {number} kerf سماكة شعاع الليزر (مثلاً 0.15 ملم)
     */
    static buildEdge(length, thickness, tabCount, startMale, kerf = 0.1) {
        // لضمان التناظر، يفضل أن يكون العدد فردياً
        if (tabCount % 2 === 0) tabCount += 1; 
        
        const tabW = length / tabCount;
        const k = kerf / 2; // التعويض يكون بنصف سماكة الشعاع من كل جهة
        
        let path = '';
        let currentX = 0;
        let isMale = startMale;

        for (let i = 0; i < tabCount; i++) {
            const nextX = currentX + tabW;
            
            // تطبيق الكيرف: السن البارز (Male) يزداد عرضه ليكون ضيقاً عند التركيب
            // والتجويف (Female) يقل عرضه ليمسك السن بقوة
            let startAdjusted = currentX + (isMale ? -k : k);
            let endAdjusted = nextX + (isMale ? k : -k);
            
            // منع الكيرف من تشويه أطراف اللوح الخارجية
            if (i === 0) startAdjusted = currentX;
            if (i === tabCount - 1) endAdjusted = nextX;

            const y = isMale ? thickness : 0;
            
            path += ` L ${startAdjusted} 0 L ${startAdjusted} ${y} L ${endAdjusted} ${y} L ${endAdjusted} 0`;
            
            currentX = nextX;
            isMale = !isMale; // التبديل بين البارز والغائر
        }
        return path;
    }

    /**
     * رسم وجه كامل للصندوق (مستطيل بـ 4 حواف معشقة)
     */
    static buildPanel(w, h, t, tabsX, tabsY, edgesMale, kerf) {
        // edgesMale: [Top, Right, Bottom, Left] -> true للبارز، false للغائر
        const top = this.buildEdge(w, t, tabsX, edgesMale[0], kerf);
        const right = this.buildEdge(h, t, tabsY, edgesMale[1], kerf);
        const bottom = this.buildEdge(w, t, tabsX, edgesMale[2], kerf);
        const left = this.buildEdge(h, t, tabsY, edgesMale[3], kerf);

        // تدوير الحواف وتجميعها في مسار واحد مغلق
        return `
            <g>
                <path d="
                    M 0 0 
                    ${top}
                    <!-- تدوير الحافة اليمنى -->
                    <g transform="translate(${w}, 0) rotate(90)">${right}</g>
                    <!-- تدوير الحافة السفلية -->
                    <g transform="translate(${w}, ${h}) rotate(180)">${bottom}</g>
                    <!-- تدوير الحافة اليسرى -->
                    <g transform="translate(0, ${h}) rotate(270)">${left}</g>
                " fill="none" stroke="#000000" stroke-width="0.1"/>
            </g>
        `;
    }

    /**
     * توليد صندوق مغلق بالكامل (6 أوجه) جاهز للقص
     */
    static generateClosedBox(width, depth, height, thickness = 3, tabWidth = 15, kerf = 0.15) {
        const tabsW = Math.max(3, Math.floor(width / tabWidth));
        const tabsD = Math.max(3, Math.floor(depth / tabWidth));
        const tabsH = Math.max(3, Math.floor(height / tabWidth));

        // إعدادات البارز والغائر للأوجه الستة لضمان التعشيق 100%
        // true = يبدأ السن بارزاً، false = يبدأ غائراً
        const panels = {
            bottom: { w: width, h: depth, edges: [true, true, true, true] },
            top:    { w: width, h: depth, edges: [true, true, true, true] },
            front:  { w: width, h: height, edges: [false, true, false, true] },
            back:   { w: width, h: height, edges: [false, true, false, true] },
            left:   { w: depth, h: height, edges: [false, false, false, false] },
            right:  { w: depth, h: height, edges: [false, false, false, false] }
        };

        const gap = thickness + 5;
        let svgContent = '';

        // ترتيب القطع على اللوح (Nesting)
        // القاعدة والغطاء
        svgContent += `<g transform="translate(${gap}, ${gap})">${this.buildPanel(width, depth, thickness, tabsW, tabsD, panels.bottom.edges, kerf)}</g>`;
        svgContent += `<g transform="translate(${gap}, ${depth + gap*2})">${this.buildPanel(width, depth, thickness, tabsW, tabsD, panels.top.edges, kerf)}</g>`;
        
        // الأمام والخلف
        svgContent += `<g transform="translate(${width + gap*2}, ${gap})">${this.buildPanel(width, height, thickness, tabsW, tabsH, panels.front.edges, kerf)}</g>`;
        svgContent += `<g transform="translate(${width + gap*2}, ${height + gap*2})">${this.buildPanel(width, height, thickness, tabsW, tabsH, panels.back.edges, kerf)}</g>`;
        
        // اليمين واليسار
        svgContent += `<g transform="translate(${width*2 + gap*3}, ${gap})">${this.buildPanel(depth, height, thickness, tabsD, tabsH, panels.left.edges, kerf)}</g>`;
        svgContent += `<g transform="translate(${width*2 + gap*3}, ${height + gap*2})">${this.buildPanel(depth, height, thickness, tabsD, tabsH, panels.right.edges, kerf)}</g>`;

        const totalWidth = (width * 2) + depth + (gap * 4);
        const totalHeight = Math.max(depth * 2, height * 2) + (gap * 3);

        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" width="${totalWidth}mm" height="${totalHeight}mm">
            ${svgContent}
        </svg>`;
    }
}

module.exports = { BoxMakerEngine };