/**
 * AXIS LAB PRO - Parametric Grid & Pattern Engine
 * محرك الشبكات الزخرفية (العربية والهندسية) لتعشيق المساحات
 */

class GridPatterns {
    /**
     * توليد شبكة أرابيسك هندسية متداخلة (Arabesque Grid)
     */
    static arabesquePanel(width, height, cellSize = 30) {
        let path = '';
        const cols = Math.ceil(width / cellSize);
        const rows = Math.ceil(height / cellSize);
        
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const cx = c * cellSize + (cellSize/2);
                const cy = r * cellSize + (cellSize/2);
                const s = cellSize * 0.4;
                
                // شكل النجمة المتقاطعة (Cross Star)
                path += `M ${cx-s} ${cy-s} L ${cx} ${cy-s*0.4} L ${cx+s} ${cy-s} L ${cx+s*0.4} ${cy} L ${cx+s} ${cy+s} L ${cx} ${cy+s*0.4} L ${cx-s} ${cy+s} L ${cx-s*0.4} ${cy} Z `;
                
                // دائرة محيطية زخرفية
                path += `M ${cx} ${cy-s*1.2} A ${s*1.2} ${s*1.2} 0 1 1 ${cx} ${cy+s*1.2} A ${s*1.2} ${s*1.2} 0 1 1 ${cx} ${cy-s*1.2} `;
            }
        }
        
        // إطار خارجي
        path += `M 0 0 L ${width} 0 L ${width} ${height} L 0 ${height} Z`;
        
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 ${width+10} ${height+10}" width="${width}mm" height="${height}mm">
            <path d="${path}" fill="none" stroke="#000000" stroke-width="0.1" fill-rule="evenodd"/>
        </svg>`;
    }
}
module.exports = { GridPatterns };