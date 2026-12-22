/**
 * AXIS LAB PRO - Parametric Living Hinge Engine
 * محرك المفصلات المرنة (Living Hinge) للقص بالليزر
 * 
 * يحول الألواح الصلبة (خشب، أكريليك) إلى أسطح قابلة للانحناء عن طريق
 * توليد شقوق رياضية متبادلة (Alternating Cuts) بناءً على بارامترات دقيقة.
 */

class LivingHingeGenerator {
    /**
     * توليد مسارات القص للمفصلة المرنة
     * @param {number} width - عرض منطقة الانحناء
     * @param {number} height - ارتفاع منطقة الانحناء
     * @param {number} gap - المسافة بين كل خط قص والآخر (مثلاً 2 ملم)
     * @param {number} cutLength - طول خط القص الواحد
     * @param {number} bridgeLength - طول الوصلة (الجسر) التي تمنع انكسار اللوح
     * @returns {string} - مسار SVG Paths
     */
    static generate(width, height, gap = 2, cutLength = 15, bridgeLength = 3) {
        let path = '';
        let col = 0;
        
        // المرور على العرض خطوة بخطوة
        for (let x = gap; x < width; x += gap) {
            // السطر الزوجي يبدأ من الصفر، الفردي يبدأ بإزاحة (نصف طول القص + الجسر)
            // هذا التبادل هو الذي يعطي اللوح مرونته
            let y = (col % 2 === 0) ? 0 : (cutLength + bridgeLength) / 2;
            
            while (y < height) {
                let endY = Math.min(y + cutLength, height);
                if (endY > y) {
                    path += `M ${x} ${y} L ${x} ${endY} `;
                }
                y += cutLength + bridgeLength; // القفز فوق الجسر للقصة التالية
            }
            col++;
        }
        
        return path.trim();
    }

    /**
     * توليد غلاف كتاب أو صندوق منحني متكامل
     */
    static generateFlexibleCover(coverWidth, coverHeight, hingeWidth, gap, cutLen, bridgeLen) {
        // حساب إجمالي العرض (غلاف أمامي + مفصلة + غلاف خلفي)
        const totalWidth = (coverWidth * 2) + hingeWidth;
        
        // الإطار الخارجي للكتاب
        let finalSVG = `<rect x="0" y="0" width="${totalWidth}" height="${coverHeight}" fill="none" stroke="#000000" stroke-width="0.1"/>`;
        
        // توليد المفصلة المرنة في المنتصف
        const hingePath = this.generate(hingeWidth, coverHeight, gap, cutLen, bridgeLen);
        
        // وضع المفصلة في المنتصف
        finalSVG += `\n<g transform="translate(${coverWidth}, 0)">
                        <path d="${hingePath}" fill="none" stroke="#000000" stroke-width="0.1"/>
                     </g>`;
                     
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 ${totalWidth + 10} ${coverHeight + 10}" width="${totalWidth}mm" height="${coverHeight}mm">
            ${finalSVG}
        </svg>`;
    }
}

module.exports = { LivingHingeGenerator };