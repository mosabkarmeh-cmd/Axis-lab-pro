/**
 * AXIS LAB PRO - Maker.js Box Engine (100x Edition)
 * محرك الصناديق المعشقة (Finger-Joint Box Layout)
 * يعتمد على Maker.js لحساب التداخل الميكرومتري بين الأسنان وتوليد ملف كاد مسطح 2D 
 */

const makerjs = require('makerjs');

class FingerJointPanel {
    /**
     * توليد وجه واحد من الصندوق مع تحديد حواف التعشيق (بارز/غائر)
     */
    constructor(width, height, thickness, tabsCount, edgesMode = [1, -1, 1, -1]) {
        // edgesMode: [Top, Right, Bottom, Left] => 1: Male (Protruding), -1: Female (Indented), 0: Flat
        
        const models = {};
        
        // مساعدة لإنشاء حافة معشقة باستخدام Dogbone/Finger joints في Maker.js
        const createEdge = (len, isMale) => {
            const tabW = len / tabsCount;
            let path = `M 0 0`;
            let current = 0;
            let protruding = isMale === 1;

            if (isMale === 0) return new makerjs.models.ConnectTheDots(false, [[0,0], [len,0]]);

            let pts = [[0,0]];
            for (let i = 0; i < tabsCount; i++) {
                const next = current + tabW;
                const offset = protruding ? thickness : 0;
                pts.push([current, offset]);
                pts.push([next, offset]);
                pts.push([next, 0]);
                current = next;
                protruding = !protruding;
            }
            return new makerjs.models.ConnectTheDots(false, pts);
        };

        // Top Edge
        models.top = createEdge(width, edgesMode[0]);
        
        // Right Edge (تدوير 90 درجة)
        models.right = createEdge(height, edgesMode[1]);
        makerjs.model.rotate(models.right, -90, [0,0]);
        makerjs.model.move(models.right, [width, 0]);

        // Bottom Edge (تدوير 180 درجة)
        models.bottom = createEdge(width, edgesMode[2]);
        makerjs.model.rotate(models.bottom, 180, [0,0]);
        makerjs.model.move(models.bottom, [width, -height]);

        // Left Edge (تدوير 270 درجة)
        models.left = createEdge(height, edgesMode[3]);
        makerjs.model.rotate(models.left, 90, [0,0]);
        makerjs.model.move(models.left, [0, -height]);

        this.models = models;
    }
}

function generateOpenBoxLayout(width, depth, height, thickness, tabsCount = 5) {
    const layout = { models: {} };
    const gap = thickness + 5; // مسافة بين القطع على اللوح للقص

    // 1. القاعدة (Bottom Panel)
    const base = new FingerJointPanel(width, depth, thickness, tabsCount, [1, 1, 1, 1]);
    makerjs.model.move(base, [height + gap, -(height + gap)]);
    layout.models.base = base;

    // 2. الجدار الأمامي (Front Panel)
    const front = new FingerJointPanel(width, height, thickness, tabsCount, [0, 1, -1, 1]); // الأعلى مستوي بدون تعشيق
    makerjs.model.move(front, [height + gap, 0]);
    layout.models.front = front;

    // 3. الجدار الخلفي (Back Panel)
    const back = new FingerJointPanel(width, height, thickness, tabsCount, [-1, 1, 0, 1]);
    makerjs.model.move(back, [height + gap, -(height + depth + gap * 2)]);
    layout.models.back = back;

    // 4. الجدار الأيسر (Left Panel)
    const left = new FingerJointPanel(height, depth, thickness, tabsCount, [0, -1, 0, -1]);
    makerjs.model.rotate(left, 90, [0,0]); // تدوير لترتيب القطع
    makerjs.model.move(left, [height, -(height + gap)]);
    layout.models.left = left;

    // 5. الجدار الأيمن (Right Panel)
    const right = new FingerJointPanel(height, depth, thickness, tabsCount, [0, -1, 0, -1]);
    makerjs.model.rotate(right, 90, [0,0]);
    makerjs.model.move(right, [height + width + depth + gap*2, -(height + gap)]);
    layout.models.right = right;

    // تحديد الطبقة لبرنامج الليزر
    layout.layer = "CUT";

    return {
        svg: makerjs.exporter.toSVG(layout, { stroke: 'black', strokeWidth: 0.1 }),
        dxf: makerjs.exporter.toDXF(layout)
    };
}

module.exports = { generateOpenBoxLayout };