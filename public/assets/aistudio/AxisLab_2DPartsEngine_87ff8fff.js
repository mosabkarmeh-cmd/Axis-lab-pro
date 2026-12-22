/**
 * AXIS LAB PRO - 2D Parts & Joinery Engine (1mm to 10mm Thickness Support)
 * محرك تصميم القطع ثنائية الأبعاد وتوليد المفاصل والتعشيقات
 * يدعم سماكات الخشب والأكريليك بدقة متناهية (من 1 مم إلى 10 مم) مع تعويض الليزر (Kerf).
 */

const makerjs = require('makerjs');

class Joinery2DEngine {
    
    /**
     * 1. مفصل التعشيق المتصالب (Cross-Halving Joint)
     * يستخدم لتقاطع قطعتين ثنائيتي الأبعاد (مثل فواصل الصناديق أو قواعد الستاندات)
     * @param {number} partWidth عرض القطعة الأساسية
     * @param {number} partHeight ارتفاع القطعة الأساسية
     * @param {number} thickness سماكة المادة (1 إلى 10 مم)
     * @param {number} kerf تعويض الليزر (يقلل عرض الشق ليمسك بقوة)
     * @param {boolean} slotFromBottom هل الشق من الأسفل أم من الأعلى؟
     */
    static createCrossSlottedPart(partWidth, partHeight, thickness, kerf = 0.15, slotFromBottom = true) {
        // حماية السماكة (1 إلى 10 مم)
        thickness = Math.max(1, Math.min(thickness, 10));
        
        const slotWidth = thickness - kerf; // تضييق الشق بمقدار الكيرف لتعشيق قوي
        const slotHeight = partHeight / 2;
        const startX = (partWidth - slotWidth) / 2;

        let path = '';
        if (slotFromBottom) {
            path = `M 0 0 L ${startX} 0 L ${startX} ${slotHeight} L ${startX + slotWidth} ${slotHeight} L ${startX + slotWidth} 0 L ${partWidth} 0 L ${partWidth} ${partHeight} L 0 ${partHeight} Z`;
        } else {
            path = `M 0 0 L ${partWidth} 0 L ${partWidth} ${partHeight} L ${startX + slotWidth} ${partHeight} L ${startX + slotWidth} ${slotHeight} L ${startX} ${slotHeight} L ${startX} ${partHeight} L 0 ${partHeight} Z`;
        }

        const model = makerjs.importer.fromSVGPathData(path);
        model.layer = 'CUT';
        return model;
    }

    /**
     * 2. مفصل حرف T للبراغي (T-Slot Nut & Bolt Joint)
     * من أهم المفاصل الصناعية لربط قطع الأكريليك والخشب (السماكات 3 إلى 10 مم) باستخدام براغي (M3, M4...)
     * @param {number} thickness سماكة اللوح (1 إلى 10 مم)
     * @param {number} boltDiameter قطر البرغي (مثلاً 3 مم لـ M3)
     * @param {number} nutWidth عرض الصامولة (مثلاً 5.5 مم لـ M3)
     * @param {number} nutThickness سماكة الصامولة (مثلاً 2.4 مم)
     * @param {number} kerf تعويض الليزر
     */
    static createTSlotJoint(thickness, boltDiameter = 3, nutWidth = 5.5, nutThickness = 2.4, kerf = 0.15) {
        thickness = Math.max(1, Math.min(thickness, 10));

        const models = {};
        
        // تعويض الكيرف لضمان حشر الصامولة بقوة وعدم اهتزاز البرغي
        const adjustedBoltHole = boltDiameter - kerf;
        const adjustedNutWidth = nutWidth - kerf;
        const adjustedNutThickness = nutThickness - kerf;

        // رسم المجرى العمودي للبرغي
        const boltChannel = new makerjs.models.Rectangle(adjustedBoltHole, thickness * 2);
        boltChannel.origin = [-adjustedBoltHole / 2, 0];

        // رسم الفتحة الأفقية للصامولة
        const nutSlot = new makerjs.models.Rectangle(adjustedNutWidth, adjustedNutThickness);
        // نضع الصامولة في منتصف سماكة اللوح الثاني تقريباً
        nutSlot.origin = [-adjustedNutWidth / 2, thickness * 0.8];

        models.boltChannel = boltChannel;
        models.nutSlot = nutSlot;

        // دمج المجرى مع فتحة الصامولة
        makerjs.model.combineUnion(models.boltChannel, models.nutSlot);
        
        return models.boltChannel; // يرجع التجويف الذي سيتم طرحه (Difference) من القطعة الأساسية
    }

    /**
     * 3. النقر واللسان (Mortise and Tenon / Tab & Slot)
     * توليد الأسنان البارزة (Tenon) والفتحات الغائرة (Mortise)
     * @param {number} length طول الحافة التي سيتم توزيع الأسنان عليها
     * @param {number} thickness سماكة المادة (1 إلى 10 مم)
     * @param {number} tabCount عدد الأسنان
     * @param {number} kerf تعويض الليزر
     */
    static createTabAndSlot(length, thickness, tabCount, kerf = 0.15) {
        thickness = Math.max(1, Math.min(thickness, 10));
        
        const models = { tenonEdge: null, mortiseHoles: { models: {} } };
        
        if (tabCount % 2 === 0) tabCount += 1; // لضمان التناظر
        const tabWidth = length / tabCount;
        
        let path = '';
        let currentX = 0;
        let isTab = true;
        let slotIndex = 0;

        for (let i = 0; i < tabCount; i++) {
            const nextX = currentX + tabWidth;
            
            // تطبيق الكيرف: السن البارز يزيد، والتجويف الغائر يقل
            let sX = currentX + (isTab ? -kerf/2 : kerf/2);
            let eX = nextX + (isTab ? kerf/2 : -kerf/2);
            
            if (i === 0) sX = currentX;
            if (i === tabCount - 1) eX = nextX;

            const y = isTab ? thickness : 0;
            
            // رسم مسار الحافة البارزة (اللسان)
            path += ` L ${sX} 0 L ${sX} ${y} L ${eX} ${y} L ${eX} 0`;
            
            // إذا كان سناً بارزاً، نولد له فتحة مطابقة (Mortise) لزرعها في القطعة الأخرى
            if (isTab) {
                // الفتحة تكون أضيق بقيمة الكيرف
                const mortise = new makerjs.models.Rectangle(tabWidth - kerf, thickness - kerf);
                mortise.origin = [currentX + kerf/2, 0];
                models.mortiseHoles.models[`slot_${slotIndex++}`] = mortise;
            }
            
            currentX = nextX;
            isTab = !isTab;
        }

        models.tenonEdge = makerjs.importer.fromSVGPathData(`M 0 0 ${path}`);
        return models;
    }
}

module.exports = { Joinery2DEngine };