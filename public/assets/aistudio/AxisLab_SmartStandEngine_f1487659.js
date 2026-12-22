/**
 * AXIS LAB PRO - Smart Stand & Joint Engine (100x Edition)
 * محرك قواعد الستاندات الذكي
 * 
 * الميزات:
 * 1. حساب رياضي لتوزيع التعشيقات (1 إلى N) بالتساوي.
 * 2. نظام حماية (Auto-Shrink): يقلص عرض التعشيقة تلقائياً إذا كانت ستتداخل (مستلهم من Spazio ومطور 10x).
 * 3. دمج هندسي (Boolean) لتركيب الأسنان بأسفل الأقواس، وفتح التجاويف في القاعدة.
 */

const makerjs = require('makerjs');
const { ShapeGenerator } = require('./AxisLab_TemplateEngine_Full');

class SmartStandEngine {
    
    /**
     * حساب التوزيع الرياضي للتعشيقات لضمان عدم التداخل
     * @param {number} totalWidth عرض الستاند
     * @param {number} tabsCount عدد التعشيقات (1, 2, 3...)
     * @param {number} requestedTabWidth العرض المطلوب للتعشيقة الواحدة
     * @returns {Object} التوزيع الفعلي الآمن للتعشيقات
     */
    static calculateTabsDistribution(totalWidth, tabsCount, requestedTabWidth) {
        // حماية من التداخل: الحد الأقصى المسموح لعرض التعشيقات هو 80% من عرض الستاند
        const maxAllowedTotalTabsWidth = totalWidth * 0.8; 
        
        let actualTabWidth = requestedTabWidth;
        if ((requestedTabWidth * tabsCount) > maxAllowedTotalTabsWidth) {
            // تقليص العرض تلقائياً كي لا تتداخل (Auto-Shrink Logic)
            actualTabWidth = maxAllowedTotalTabsWidth / tabsCount;
        }

        // حساب المسافات الفارغة (Gaps) بين التعشيقات
        const remainingSpace = totalWidth - (actualTabWidth * tabsCount);
        const gapWidth = remainingSpace / (tabsCount + 1); // عدد الفراغات دائماً أكبر من عدد التعشيقات بـ 1

        let tabsPositions = [];
        let currentX = gapWidth;

        for (let i = 0; i < tabsCount; i++) {
            tabsPositions.push({ x: currentX, width: actualTabWidth });
            currentX += actualTabWidth + gapWidth;
        }

        return { actualTabWidth, gapWidth, tabsPositions };
    }

    /**
     * توليد الستاند الكامل (الشكل العلوي مع الأسنان البارزة + القاعدة السفلية مع التجاويف)
     */
    static generateCompleteStand(shapeType, standWidth, standHeight, baseDepth, materialThickness, tabsCount, tabWidth) {
        
        // 1. توليد الشكل العلوي (مثلاً قبة جامع) كمسار SVG نقي
        const shapesMap = {
            'archMosque': () => ShapeGenerator.archMosque(standWidth, standHeight),
            'archOgee': () => ShapeGenerator.archOgee(standWidth, standHeight),
            'archDome': () => ShapeGenerator.archDome(standWidth, standHeight),
            'rect': () => ShapeGenerator.rect(standWidth, standHeight, 0)
        };
        
        const rawSvgPath = shapesMap[shapeType] ? shapesMap[shapeType]() : shapesMap['rect']();
        let topShapeModel = makerjs.importer.fromSVGPathData(rawSvgPath);
        makerjs.model.mirror(topShapeModel, false, true); // تعديل الاتجاه لمحور الكاد

        // 2. حساب التوزيع الآمن للتعشيقات
        const distribution = this.calculateTabsDistribution(standWidth, tabsCount, tabWidth);

        // 3. بناء خط الأسنان البارزة (Male Tabs) لأسفل الستاند
        const maleTabsModel = { paths: {} };
        let pathIndex = 0;
        
        distribution.tabsPositions.forEach(tab => {
            // رسم سن بارز للأسفل (عكس اتجاه الـ Y في الكاد)
            const tX = tab.x;
            const tW = tab.width;
            const tH = materialThickness; // بروز السن بمقدار سماكة اللوح

            // النقاط الأربع للسن البارز
            maleTabsModel.paths[`line${pathIndex++}`] = new makerjs.paths.Line([tX, 0], [tX, -tH]);
            maleTabsModel.paths[`line${pathIndex++}`] = new makerjs.paths.Line([tX, -tH], [tX + tW, -tH]);
            maleTabsModel.paths[`line${pathIndex++}`] = new makerjs.paths.Line([tX + tW, -tH], [tX + tW, 0]);
        });

        // الدمج المنطقي: إضافة الأسنان إلى الشكل العلوي
        makerjs.model.combineUnion(topShapeModel, maleTabsModel);

        // 4. بناء القاعدة السفلية (Base Plate)
        // عرض القاعدة يكون أعرض من الستاند قليلاً (نأخذ قيمة baseWidth أو standWidth + 20)
        const baseWidth = standWidth + 40; 
        let basePlateModel = new makerjs.models.RoundRectangle(baseWidth, baseDepth, 5); // قاعدة بزوايا دائرية 5ملم

        // 5. حفر التجاويف (Female Slots) في القاعدة
        // نضع التجاويف في المنتصف تماماً
        const startXOffset = (baseWidth - standWidth) / 2;
        const startYOffset = (baseDepth - materialThickness) / 2;

        const femaleSlotsModel = { models: {} };
        distribution.tabsPositions.forEach((tab, index) => {
            const slot = new makerjs.models.Rectangle(tab.width, materialThickness);
            slot.origin = [startXOffset + tab.x, startYOffset];
            femaleSlotsModel.models[`slot${index}`] = slot;
        });

        // الدمج المنطقي: تفريغ التجاويف من القاعدة (Boolean Difference)
        makerjs.model.combineSubtraction(femaleSlotsModel, basePlateModel);

        // ترتيب القطعتين لغرض القص (إبعاد القاعدة عن الستاند)
        makerjs.model.move(basePlateModel, [-(baseWidth - standWidth)/2, -(baseDepth + materialThickness + 10)]);

        // تحديد الطبقات
        topShapeModel.layer = "CUT";
        basePlateModel.layer = "CUT";

        const finalAssembly = {
            models: {
                topShape: topShapeModel,
                basePlate: basePlateModel
            }
        };

        return {
            svg: makerjs.exporter.toSVG(finalAssembly, { stroke: 'black', strokeWidth: 0.1 }),
            dxf: makerjs.exporter.toDXF(finalAssembly)
        };
    }
}

module.exports = { SmartStandEngine };