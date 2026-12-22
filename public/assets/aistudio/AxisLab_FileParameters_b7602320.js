/**
 * AXIS LAB PRO - User Profile & File Parameters Module
 * وحدة بارامترات ملفات المستخدم والتفضيلات
 * تقوم بتخزين وتحديث الإعدادات الافتراضية للمستخدم (مثل سمك المادة المفضل، مقاس اللوح، واللغة).
 */

class UserProfile {
    constructor() {
        // الإعدادات الافتراضية
        this.preferences = {
            language: "ar", // عربي
            defaultMaterialThickness: 3.0, // 3 مم الافتراضي للأكريليك/الخشب
            laserKerf: 0.15, // تعويض الليزر الافتراضي
            maxBoardWidth: 1220, // عرض اللوح (نصف لوح) بالمليمتر
            maxBoardHeight: 2440, // ارتفاع اللوح بالمليمتر
            defaultFont: "Changa-Bold.ttf" // الخط الافتراضي
        };
    }

    /**
     * تحديث تفضيلات المستخدم
     * @param {Object} newPreferences
     */
    updatePreferences(newPreferences) {
        this.preferences = { ...this.preferences, ...newPreferences };
        return this.preferences;
    }

    /**
     * الحصول على التفضيلات الحالية
     */
    getPreferences() {
        return this.preferences;
    }
}

/**
 * فئة لإدارة بارامترات الملفات المصدرة (تنسيق الملف، نظام الألوان للطبقات)
 */
class FileExportParams {
    constructor() {
        this.exportSettings = {
            defaultFormat: "svg", // svg أو dxf
            scale: 1.0, // مقياس الرسم (1.0 = 100%)
            layers: {
                cut: { name: "CUT", color: "#000000", strokeWidth: 0.1 },
                engrave: { name: "ENGRAVE", color: "#FF0000", strokeWidth: 0.1 },
                score: { name: "SCORE", color: "#0000FF", strokeWidth: 0.1 }
            }
        };
    }

    /**
     * تحديث إعدادات التصدير
     */
    updateExportSettings(settings) {
         this.exportSettings = { ...this.exportSettings, ...settings };
         return this.exportSettings;
    }
    
     /**
     * تطبيق طبقات الألوان على عناصر Maker.js
     * @param {Object} model نموذج Maker.js
     * @param {string} layerType نوع الطبقة ('cut', 'engrave', 'score')
     */
    applyLayer(model, layerType) {
        if(this.exportSettings.layers[layerType]) {
             model.layer = this.exportSettings.layers[layerType].name;
        } else {
             model.layer = this.exportSettings.layers.cut.name; // افتراضي
        }
        return model;
    }
    
     /**
     * الحصول على خيارات التصدير لمكتبة Maker.js
     */
    getMakerjsExportOptions() {
        const layerOpts = {};
        for (const [key, value] of Object.entries(this.exportSettings.layers)) {
             layerOpts[value.name] = { stroke: value.color, strokeWidth: value.strokeWidth };
        }
        return { layerOptions: layerOpts };
    }
}

module.exports = { UserProfile, FileExportParams };