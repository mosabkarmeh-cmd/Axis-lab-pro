/**
 * AXIS LAB PRO - Geometric Unfolding & Labeled Nesting Engine
 * محرك التفريد الهندسي وإضافة الملصقات (Labels) والتعشيش الآلي
 * يقوم بتفكيك المجسمات 3D إلى قطع 2D، وتسمية كل قطعة بالإنجليزية لتفادي مشاكل الفيكتور.
 */

const makerjs = require('makerjs');

class PartUnfolder {
 
/**
 * 1. تفريد صندوق التعشيق (أو أي مجسم) إلى قطعه المسطحة مع التسمية التوضيحية (English Only)
 * @param {number} width عرض المجسم
 * @param {number} depth عمق المجسم
 * @param {number} height ارتفاع المجسم
 * @param {Object} font كائن الخط (Opentype) لكتابة الأسماء على القطع
 */
 static unfoldBoxToParts(width, depth, height, font) {
 const parts = [];
 
// استخدام اللغة الإنجليزية حصراً لتفادي مشاكل تقطع الأحرف العربية في الفيكتور (SVG/DXF)
 
// القاعدة والغطاء (Top / Bottom)
 parts.push(this.createLabeledPart('BOTTOM', width, depth, font, 'bottom'));
 parts.push(this.createLabeledPart('TOP', width, depth, font, 'top'));
 
// الجوانب الأمامية والخلفية (Front / Back)
 parts.push(this.createLabeledPart('FRONT', width, height, font, 'front'));
 parts.push(this.createLabeledPart('BACK', width, height, font, 'back'));
 
// الجوانب اليمين واليسار (Right / Left)
 parts.push(this.createLabeledPart('RIGHT', depth, height, font, 'right'));
 parts.push(this.createLabeledPart('LEFT', depth, height, font, 'left'));

 return parts;
 }

 /**
 * 2. توليد القطعة مع دمج النص التوضيحي (Label) في طبقة المارك (SCORE)
 */
 static createLabeledPart(labelText, w, h, font, id) {
 const partAssembly = { models: {} };

 // 1. مسار القص (الحد الخارجي للقطعة) - طبقة CUT (لون أحمر)
 const cutModel = new makerjs.models.Rectangle(w, h);
 cutModel.layer = 'CUT';
 partAssembly.models.outline = cutModel;

 // 2. مسار التسمية (النقش/المارك) - طبقة SCORE (لون أزرق)
 if (font) {
 // حساب حجم الخط ليكون متناسباً مع حجم القطعة (لا يتجاوز 15% من أصغر بعد)
 const fontSize = Math.min(w, h) * 0.15; 
const textModel = new makerjs.models.Text(font, labelText, fontSize);
 
// توسيط النص ووضعه في منتصف القطعة تماماً
 makerjs.model.center(textModel);
 makerjs.model.move(textModel, [w / 2, h / 2]);
 
textModel.layer = 'SCORE'; // طبقة مارك زرقاء
 partAssembly.models.label = textModel;
 }

 return { id, w, h, model: partAssembly };
 }

 /**
 * 3. دمج القطع المفرّدة والمسماة في خوارزمية التعشيش (Nesting)
 */
 static nestLabeledParts(partsArray, boardWidth, boardHeight, margin = 2) {
 let freeRects = [{ x: margin, y: margin, w: boardWidth - (margin*2), h: boardHeight - (margin*2) }];
 let finalBoard = { models: {} };
 
finalBoard.models.board = new makerjs.models.Rectangle(boardWidth, boardHeight);
 finalBoard.models.board.layer = 'GUIDE'; 

partsArray.sort((a, b) => (b.w * b.h) - (a.w * a.h));

 partsArray.forEach((part, index) => {
 let placed = false;
 
for (let i = 0; i < freeRects.length; i++) {
 let free = freeRects[i];
 
let fitsNormal = (part.w <= free.w && part.h <= free.h);
 let fitsRotated = (part.h <= free.w && part.w <= free.h);

 if (fitsNormal || fitsRotated) {
 let isRotated = !fitsNormal && fitsRotated;
 let w = isRotated ? part.h : part.w;
 let h = isRotated ? part.w : part.h;

 if (isRotated) {
 makerjs.model.rotate(part.model, 90, [0, 0]);
 makerjs.model.move(part.model, [w, 0]); 
}

 makerjs.model.move(part.model, [free.x, free.y]);
 finalBoard.models[`part_${part.id}_${index}`] = part.model;

 const splitRight = { x: free.x + w + margin, y: free.y, w: free.w - w - margin, h: h };
 const splitBottom = { x: free.x, y: free.y + h + margin, w: free.w, h: free.h - h - margin };
 
freeRects.splice(i, 1);
 if (splitRight.w > 0 && splitRight.h > 0) freeRects.push(splitRight);
 if (splitBottom.w > 0 && splitBottom.h > 0) freeRects.push(splitBottom);
 
placed = true;
 break;
 }
 }
 if (!placed) {
 console.warn(`تنبيه: القطعة ${part.id} أبعادها (${part.w}x${part.h}) لم تتسع في اللوح المتبقي!`);
 }
 });

 return makerjs.exporter.toSVG(finalBoard, { 
// CUT: أحمر, SCORE: أزرق, GUIDE: أخضر
 });
 }
}

module.exports = { PartUnfolder };