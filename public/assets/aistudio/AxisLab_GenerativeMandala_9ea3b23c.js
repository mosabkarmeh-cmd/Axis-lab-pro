/**
 * AXIS LAB PRO - Multi-Layer Mandala Engine
 * محرك الماندالا متعددة الطبقات (3D Layered Mandalas)
 * يولد طبقات متراكبة للقص بالليزر (لصنع لوحات جدارية ثلاثية الأبعاد)
 */
const makerjs = require('makerjs');

class MandalaEngine {
    /**
     * توليد ماندالا من عدة طبقات
     * @param {number} layersCount عدد الطبقات (مثلاً 6)
     * @param {number} baseRadius نصف القطر الكلي
     * @param {number} petalsCount عدد البتلات في كل طبقة
     */
    static generateMultiLayer(layersCount = 6, baseRadius = 150, petalsCount = 12) {
        let layersSVG = '';
        
        for (let i = 0; i < layersCount; i++) {
            const currentRadius = baseRadius - (i * (baseRadius / layersCount));
            const innerRadius = currentRadius * 0.4;
            let layerPath = '';
            
            // توليد البتلات (Petals) بالاستدارة (Polar Array)
            const angleStep = (Math.PI * 2) / petalsCount;
            for (let p = 0; p < petalsCount; p++) {
                const angle = p * angleStep;
                const nextAngle = (p + 1) * angleStep;
                const midAngle = angle + (angleStep / 2);
                
                const x1 = innerRadius * Math.cos(angle);
                const y1 = innerRadius * Math.sin(angle);
                
                const xTip = currentRadius * Math.cos(midAngle);
                const yTip = currentRadius * Math.sin(midAngle);
                
                const x2 = innerRadius * Math.cos(nextAngle);
                const y2 = innerRadius * Math.sin(nextAngle);
                
                if (p === 0) layerPath += `M ${x1} ${y1} `;
                else layerPath += ` L ${x1} ${y1} `;
                
                // منحنى بيزيه للبتلة (Bezier Curve Petal)
                const cpOffset = currentRadius * 0.3;
                layerPath += `Q ${x1 + cpOffset * Math.cos(angle)} ${y1 + cpOffset * Math.sin(angle)} ${xTip} ${yTip} `;
                layerPath += `Q ${x2 + cpOffset * Math.cos(nextAngle)} ${y2 + cpOffset * Math.sin(nextAngle)} ${x2} ${y2} `;
            }
            layerPath += ' Z';
            
            // إعطاء كل طبقة لون مختلف لتسهيل فرزها في برامج الليزر (LightBurn/RDWorks)
            const colors = ['#000000', '#FF0000', '#0000FF', '#008000', '#FF00FF', '#FFA500', '#00FFFF'];
            const color = colors[i % colors.length];
            
            // إضافة مسار الطبقة (Layer)
            layersSVG += `\n<g id="Layer_${i+1}">\n  <path d="${layerPath}" fill="none" stroke="${color}" stroke-width="0.3" />\n</g>`;
        }
        
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-${baseRadius+10} -${baseRadius+10} ${(baseRadius+10)*2} ${(baseRadius+10)*2}" width="${baseRadius*2}mm" height="${baseRadius*2}mm">
            ${layersSVG}
        </svg>`;
    }
}
module.exports = { MandalaEngine };