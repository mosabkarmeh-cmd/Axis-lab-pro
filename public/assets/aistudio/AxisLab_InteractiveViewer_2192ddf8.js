/**
 * AXIS LAB PRO - Interactive Canvas Viewer Engine (Frontend Viewer)
 * شاشة العرض التفاعلية: تتيح التكبير، التصغير، التحريك، النسخ، والتدوير للعناصر.
 * مبني على مكتبة Fabric.js (المعيار الصناعي للرسم التفاعلي للـ SVG).
 */

// في بيئة Electron/HTML سيتم استدعاء المكتبة كالتالي:
// const fabric = require('fabric').fabric; أو من خلال <script> في الواجهة

class InteractiveViewer {
    /**
     * تهيئة مساحة العمل التفاعلية (Canvas)
     * @param {string} canvasId - معرّف عنصر الـ HTML <canvas>
     */
    constructor(canvasId) {
        // تهيئة الكانفاس مع تفعيل التحديد المتعدد والاحتفاظ بترتيب الطبقات
        this.canvas = new fabric.Canvas(canvasId, {
            selection: true,
            preserveObjectStacking: true,
            backgroundColor: '#1e293b' // لون خلفية النمط المظلم
        });

        // تفعيل الخصائص المتقدمة
        this.setupPanAndZoom();
        this.setupKeyboardShortcuts();
        this.setupCustomControls();
    }

    /**
     * 1. إعدادات التكبير والتصغير (Zoom In/Out) والتحريك (Pan)
     */
    setupPanAndZoom() {
        const canvas = this.canvas;

        // زوم باستخدام عجلة الماوس (Mouse Wheel)
        canvas.on('mouse:wheel', function(opt) {
            var delta = opt.e.deltaY;
            var zoom = canvas.getZoom();
            zoom *= 0.999 ** delta;
            
            // وضع حدود للزوم (لا تكبير لانهائي ولا تصغير لانهائي)
            if (zoom > 20) zoom = 20;
            if (zoom < 0.05) zoom = 0.05;
            
            // الزوم باتجاه مؤشر الماوس (Zoom to pointer)
            canvas.zoomToPoint({ x: opt.e.offsetX, y: opt.e.offsetY }, zoom);
            opt.e.preventDefault();
            opt.e.stopPropagation();
        });

        // تحريك مساحة العمل (Pan) عند الضغط على مفتاح Alt
        canvas.on('mouse:down', function(opt) {
            var evt = opt.e;
            if (evt.altKey === true || evt.button === 1) {
                this.isDragging = true;
                this.selection = false; // إيقاف التحديد أثناء التحريك
                this.lastPosX = evt.clientX;
                this.lastPosY = evt.clientY;
            }
        });

        canvas.on('mouse:move', function(opt) {
            if (this.isDragging) {
                var e = opt.e;
                var vpt = this.viewportTransform;
                vpt[4] += e.clientX - this.lastPosX;
                vpt[5] += e.clientY - this.lastPosY;
                this.requestRenderAll();
                this.lastPosX = e.clientX;
                this.lastPosY = e.clientY;
            }
        });

        canvas.on('mouse:up', function(opt) {
            this.isDragging = false;
            this.selection = true;
        });
    }

    /**
     * 2. إعداد اختصارات لوحة المفاتيح (النسخ، اللصق، الحذف)
     */
    setupKeyboardShortcuts() {
        window.addEventListener('keydown', (e) => {
            // حذف العناصر المحددة (Delete / Backspace)
            if (e.key === 'Delete' || e.key === 'Backspace') {
                this.deleteSelected();
            }
            // التكرار / النسخ (Ctrl + D)
            if (e.ctrlKey && e.key === 'd') {
                this.duplicateSelected();
                e.preventDefault();
            }
        });
    }

    /**
     * 3. استيراد التصميم من محركات Maker.js (SVG) إلى الشاشة التفاعلية
     * @param {string} svgString - كود الـ SVG المولد من المحركات الهندسية
     */
    loadSVGToCanvas(svgString) {
        fabric.loadSVGFromString(svgString, (objects, options) => {
            // تجميع مسارات الـ SVG كقطعة واحدة قابلة للتحريك
            const loadedObject = fabric.util.groupSVGElements(objects, options);
            
            // ضبط موقع القطعة في منتصف الشاشة
            loadedObject.set({
                left: this.canvas.width / 2,
                top: this.canvas.height / 2,
                originX: 'center',
                originY: 'center'
            });

            this.canvas.add(loadedObject);
            this.canvas.setActiveObject(loadedObject);
            this.canvas.renderAll();
        });
    }

    /**
     * 4. عمليات التعديل: تكرار / نسخ (Duplicate)
     * مفيد جداً إذا أراد المستخدم قص 10 ميداليات من نفس التصميم
     */
    duplicateSelected() {
        const activeObject = this.canvas.getActiveObject();
        if (!activeObject) return;

        activeObject.clone((cloned) => {
            this.canvas.discardActiveObject();
            
            // إزاحة النسخة الجديدة قليلاً لكي تظهر للمستخدم
            cloned.set({
                left: cloned.left + 20,
                top: cloned.top + 20,
                evented: true,
            });

            if (cloned.type === 'activeSelection') {
                cloned.canvas = this.canvas;
                cloned.forEachObject((obj) => {
                    this.canvas.add(obj);
                });
                cloned.setCoords();
            } else {
                this.canvas.add(cloned);
            }
            
            this.canvas.setActiveObject(cloned);
            this.canvas.requestRenderAll();
        });
    }

    /**
     * 5. عمليات التعديل: حذف العنصر المحدد
     */
    deleteSelected() {
        const activeObjects = this.canvas.getActiveObjects();
        if (activeObjects.length) {
            this.canvas.discardActiveObject();
            activeObjects.forEach((object) => {
                this.canvas.remove(object);
            });
        }
    }

    /**
     * 6. تدوير العنصر المحدد بـ 90 درجة (مفيد للتعشيش اليدوي)
     */
    rotateSelected90() {
        const activeObject = this.canvas.getActiveObject();
        if (activeObject) {
            let currentAngle = activeObject.angle || 0;
            activeObject.rotate(currentAngle + 90);
            this.canvas.requestRenderAll();
        }
    }

    /**
     * 7. تخصيص شكل أزرار التحكم (المربعات التي تظهر حول العنصر لتغيير حجمه وتدويره)
     */
    setupCustomControls() {
        fabric.Object.prototype.set({
            transparentCorners: false,
            cornerColor: '#3b82f6', // لون أزرق جذاب للمؤشرات
            cornerStrokeColor: '#ffffff',
            borderColor: '#3b82f6',
            cornerSize: 10,
            padding: 5,
            cornerStyle: 'circle'
        });
    }

    /**
     * 8. تصدير الشاشة الحالية إلى SVG (بعد التعديل اليدوي من قبل المستخدم)
     */
    exportCanvasToSVG() {
        return this.canvas.toSVG();
    }
}

module.exports = { InteractiveViewer };