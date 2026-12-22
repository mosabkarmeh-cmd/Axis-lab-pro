/**
 * AXIS LAB PRO - 10x Live Server 
 * السيرفر المحلي التفاعلي - يربط الواجهة بالمحركات الهندسية بسرعة فائقة
 */

const express = require('express');
const path = require('path');
const { createTopperFile } = require('./AxisLab_OffsetEngine');
const { getAvailableFonts } = require('./AxisLab_FontManager_Dynamic');

const app = express();
app.use(express.json());
// إتاحة قراءة الملفات في المجلد الحالي لخدمة الواجهة الرسومية
app.use(express.static(__dirname));

// 1. مسار لجلب قائمة الخطوط المتوفرة ديناميكياً للواجهة
app.get('/api/fonts', (req, res) => {
    try {
        const fonts = getAvailableFonts('./Fonts');
        res.json({ success: true, fonts });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 2. مسار التوليد الحي (Live Generator API)
app.post('/api/generate', (req, res) => {
    try {
        const { text, fontFileName, fontSize, offsetMm, addStick, stickLength } = req.body;
        
        // حماية من الأخطاء: إذا كان النص فارغاً، نعيد مساراً فارغاً فوراً
        if (!text || text.trim() === '') {
            return res.json({ success: true, svg: '<svg></svg>', dxf: '' });
        }

        // تشغيل المحرك الهندسي الجبار لعمل الدمج والأوفسيت
        const result = createTopperFile(
            text, 
            fontFileName, 
            Number(fontSize), 
            Number(offsetMm), 
            addStick, 
            Number(stickLength)
        );

        res.json({ success: true, svg: result.svg, dxf: result.dxf });
    } catch (error) {
        console.error("❌ خطأ في محرك التوليد:", error.message);
        res.status(500).json({ success: false, message: error.message });
    }
});

// تشغيل السيرفر
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`\n🚀 ==========================================`);
    console.log(`🚀 AXIS LAB PRO SERVER IS RUNNING (10x Edition)`);
    console.log(`🚀 افتح الرابط التالي في متصفحك لترى السحر:`);
    console.log(`👉 http://localhost:${PORT}/AxisLab_Pro_UI.html`);
    console.log(`==========================================\n`);
});