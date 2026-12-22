/**
 * AXIS LAB PRO - Electron IPC Backend Add-on (10x Edition)
 * إضافة المحرك لتطبيق إلكترون - تعمل في الـ Main Process
 * 
 * تم التطوير والتحسين لضمان الأداء العالي (10x):
 * - معالجة الأخطاء (Error Boundaries) لمنع انهيار التطبيق.
 * - دمج ميزة الحفظ المباشر (Native Save Dialog) لاختيار مسار حفظ الـ SVG أو DXF.
 */

const { dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { createTopperFile } = require('./AxisLab_OffsetEngine');
const { getAvailableFonts } = require('./AxisLab_FontManager_Dynamic');

// الدالة الأساسية التي ستقوم باستدعائها داخل ملف main.js الخاص ببرنامجك
function setupLaserAddon(ipcMain) {
    console.log("🛠️ جاري تهيئة إضافة Axis Lab Pro للقص بالليزر (Electron Add-on)...");

    const fontsDir = path.join(__dirname, 'Fonts');

    // 1. مسار جلب الخطوط
    ipcMain.handle('laser-get-fonts', async () => {
        try {
            const fonts = getAvailableFonts(fontsDir);
            return { success: true, fonts };
        } catch (error) {
            console.error("❌ خطأ في جلب الخطوط:", error);
            return { success: false, error: error.message };
        }
    });

    // 2. مسار التوليد المباشر (Live Preview)
    ipcMain.handle('laser-generate-preview', async (event, data) => {
        try {
            const { text, fontFileName, fontSize, offsetMm, addStick, stickLength } = data;
            
            // حماية من المدخلات الفارغة
            if (!text || text.trim() === '') {
                return { success: true, svg: '<svg></svg>', dxf: '' };
            }
            
            const result = createTopperFile(
                text, 
                fontFileName, 
                Number(fontSize), 
                Number(offsetMm), 
                addStick, 
                Number(stickLength)
            );

            return { success: true, svg: result.svg, dxf: result.dxf };
        } catch (error) {
            console.error("❌ خطأ في المحرك الهندسي:", error.message);
            return { success: false, error: error.message };
        }
    });

    // 3. مسار حفظ الملف في الويندوز (Native Save Dialog)
    ipcMain.handle('laser-save-file', async (event, { svgData, dxfData, defaultName }) => {
        try {
            const { filePath } = await dialog.showSaveDialog({
                title: 'حفظ تصميم الليزر',
                defaultPath: defaultName || 'AxisLab_Design',
                filters: [
                    { name: 'LightBurn / SVG', extensions: ['svg'] },
                    { name: 'AutoCAD / Router DXF', extensions: ['dxf'] }
                ]
            });

            if (filePath) {
                const ext = path.extname(filePath).toLowerCase();
                const dataToWrite = ext === '.dxf' ? dxfData : svgData;
                
                fs.writeFileSync(filePath, dataToWrite, 'utf8');
                return { success: true, path: filePath };
            }
            
            return { success: false, canceled: true };
        } catch (error) {
            console.error("❌ خطأ في حفظ الملف:", error);
            return { success: false, error: error.message };
        }
    });
}

module.exports = { setupLaserAddon };