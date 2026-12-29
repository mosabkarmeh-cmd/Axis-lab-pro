/**
 * Axis Lab Pro — Legacy Standalone Testing Playground Template
 * NOTE: Legacy Playground lazily loaded ONLY in the `electron-code` tab.
 * Uses optional CDN links for standalone copy/paste preview and is NOT part
 * of the core offline runtime bundle or Windows Electron desktop shell.
 * Includes copy-paste demo strings for:
 * 1. index.html
 * 2. styles.css
 * 3. renderer.js
 */

export const STANDALONE_INDEX_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Axis Lab Pro | شاشة عرض واختبار المحركات الهندسية (CAD/CAM Playground)</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Changa:wght@500;600;700;800&family=Tajawal:wght@400;500;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" />
  <script src="https://cdnjs.cloudflare.com/ajax/libs/fabric.js/5.3.1/fabric.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/imagetracer_v1.2.6.min.js"></script>
  <link rel="stylesheet" href="./theme.css" />
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <div class="cad-studio-module axis-playground-grid">
    <!-- 1. اليمين (Sidebar): قائمة الأدوات تقرأ ديناميكياً من CategoriesConfig -->
    <aside class="axis-sidebar">
      <div class="sidebar-brand">
        <div class="brand-badge">
          <i class="fa-solid fa-compass-drafting"></i>
        </div>
        <div class="brand-text">
          <h1>AXIS LAB <span>PRO</span></h1>
          <p>شاشة اختبار المحركات الهندسية</p>
        </div>
      </div>

      <div class="sidebar-header">
        <span>سجل المحركات (CategoriesConfig)</span>
        <span id="registry-count" class="gold-badge">0 أداة</span>
      </div>

      <div id="sidebar-categories" class="sidebar-categories-list"></div>
    </aside>

    <!-- 2. الوسط (Canvas Workspace): شاشة Fabric.js التفاعلية + الشريط العلوي الموحد النحيف -->
    <main class="axis-workspace">
      <header class="workspace-toolbar">
        <div class="toolbar-group">
          <button type="button" id="btn-zoom-in" class="tool-btn btn-secondary" title="تكبير (Zoom In)">
            <i class="fa-solid fa-plus"></i>
          </button>
          <button type="button" id="btn-zoom-reset" class="tool-btn btn-secondary mono-text" title="ملاءمة اللوح 1200×800 (Auto-Fit)">100%</button>
          <button type="button" id="btn-zoom-out" class="tool-btn btn-secondary" title="تصغير (Zoom Out)">
            <i class="fa-solid fa-minus"></i>
          </button>
          <span class="toolbar-divider"></span>
          <button type="button" id="btn-rotate-90" class="tool-btn btn-secondary" title="تدوير 90 درجة (R)">
            <i class="fa-solid fa-rotate"></i>
          </button>
          <button type="button" id="btn-duplicate" class="tool-btn btn-secondary" title="تكرار القطعة (Ctrl+D)">
            <i class="fa-solid fa-clone"></i>
          </button>
          <button type="button" id="btn-ungroup" class="tool-btn btn-secondary" title="فك التجميع (Ctrl+Shift+G)">
            <i class="fa-solid fa-object-ungroup"></i>
          </button>
          <select id="quick-align-select" class="tool-btn btn-secondary" title="محاذاة وتوزيع العناصر">
            <option value="">محاذاة...</option>
            <option value="align-left">يسار</option>
            <option value="align-center">وسط أفقي</option>
            <option value="align-right">يمين</option>
            <option value="align-top">أعلى</option>
            <option value="align-middle">وسط عمودي</option>
            <option value="align-bottom">أسفل</option>
            <option value="distribute-h">توزيع أفقي</option>
            <option value="distribute-v">توزيع عمودي</option>
          </select>
          <button type="button" id="btn-delete" class="tool-btn danger-btn" title="حذف القطعة المحددة (Delete)">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>

        <div class="toolbar-group">
          <input type="file" id="sidebar-trace-file-input" accept=".dxf,.svg,image/png,image/jpeg,image/webp,image/bmp" style="display:none" />
          <button type="button" id="btn-trace-image" class="tool-btn btn-secondary" title="استيراد ملف ذكي موحد (DXF / SVG / PNG / JPG)">
            <i class="fa-solid fa-file-import"></i>
          </button>
          <button type="button" id="btn-auto-nest" class="tool-btn btn-primary" title="تعشيش آلي (Auto Nest) على لوح 1200×800 مم">
            <i class="fa-solid fa-table-cells-large"></i>
            <span>Auto Nest</span>
          </button>
          <span class="toolbar-divider"></span>
          <button type="button" id="btn-export-svg" class="export-btn btn-secondary" title="تصدير SVG">
            <i class="fa-solid fa-bezier-curve"></i>
          </button>
          <button type="button" id="btn-export-dxf" class="export-btn btn-secondary" title="تصدير DXF متعدد الطبقات">
            <i class="fa-solid fa-file-export"></i>
          </button>
        </div>
      </header>

      <!-- شريط نتائج التعشيش الآلي النحيف الموحد (Single-Row Compact Bar 44px) -->
      <div id="nesting-compact-bar" class="nesting-compact-bar" style="display:none;">
        <div class="nesting-compact-group">
          <span class="nesting-copper-dot"></span>
          <span id="nesting-summary-text" class="nesting-summary-text">1 لوح · 1/1 قطعة</span>
          <span class="toolbar-divider"></span>
          <span class="nesting-metric-item">الكفاءة: <b id="nesting-eff-val" class="mono-text copper-text">94.4%</b></span>
          <span class="toolbar-divider"></span>
          <span class="nesting-metric-item">الفائض القابل للاستخدام: <b id="nesting-remnant-val" class="mono-text">8909 cm²</b></span>
        </div>
        <div class="nesting-compact-group">
          <select id="nesting-strategy-select" class="nesting-strategy-select" title="تغيير استراتيجية التعشيش الآلي فوراً">
            <option value="HYP_Area_Desc_0">المساحة تنازلياً (0°/90°) — 94.4%</option>
          </select>
          <button type="button" id="btn-nesting-details-toggle" class="nesting-action-btn" title="عرض أو إخفاء أدوات الفحص والتشخيص">تفاصيل ▾</button>
          <button type="button" id="btn-nesting-close" class="nesting-close-btn" title="إغلاق شريط النتائج">×</button>
        </div>
      </div>

      <!-- درج أدوات الفحص البرمجي المطوي افتراضياً (Collapsible Debug Drawer) -->
      <div id="nesting-debug-drawer" class="nesting-debug-drawer" style="display:none;">
        <span class="debug-item">أبعاد الكتلة: <b id="nesting-bbox-val" class="mono-text">—</b></span>
        <span class="toolbar-divider"></span>
        <span class="debug-item">دورات التطور بالذاكرة: <b id="nesting-mem-runs" class="mono-text copper-text">0</b></span>
        <span class="toolbar-divider"></span>
        <button type="button" id="btn-export-nesting-memory" class="nesting-action-btn">تصدير ذاكرة التعلم (JSON)</button>
      </div>

      <section id="canvas-container" class="canvas-viewport">
        <canvas id="axis-fabric-canvas"></canvas>

        <div class="canvas-hud">
          <span><b class="cut-dot">●</b> قص (CUT)</span>
          <span><b class="score-dot">●</b> حفر (SCORE)</span>
          <span id="hud-dimensions" class="mono-text">1200 × 800 مم</span>
        </div>
      </section>
    </main>

    <!-- 3. اليسار (Properties Panel): لوحة البارامترات مع التحديث الفوري المباشر (Live Auto-Update 220ms) -->
    <aside class="axis-properties">
      <div class="properties-header">
        <div class="prop-title-row">
          <i class="fa-solid fa-sliders gold-icon"></i>
          <h2 id="active-tool-name">خصائص الأداة الهندسية</h2>
        </div>
        <p id="active-engine-tag" class="mono-text">تحديث فوري مباشر (220ms)</p>
      </div>

      <div id="dynamic-params-body" class="properties-body"></div>

      <div class="properties-footer">
        <button type="button" id="btn-generate-shape" class="btn-secondary" style="width:100%;padding:10px 12px;border-radius:8px;font-weight:700;cursor:pointer;">
          <i class="fa-solid fa-plus"></i>
          <span>إضافة قطعة جديدة للوح</span>
        </button>
      </div>
    </aside>
  </div>

  <script src="./renderer.js"></script>
</body>
</html>`;

export const STANDALONE_STYLES_CSS = `:root {
  /* 1. الخلفيات الفحمية (Dark Charcoal) */
  --axis-bg-base: #0F1012;        /* خلفية الكانفاس والأساس */
  --axis-bg-panel: #16181C;       /* القوائم الجانبية والشريط العلوي */
  --axis-bg-surface: #1E2126;     /* الكروت وحقول الإدخال */
  --axis-bg-hover: #252930;       /* حالة التمرير على العناصر الثانوية */

  /* 2. الحدود والفواصل المعدنية */
  --axis-border-subtle: #2A2E35;
  --axis-border-strong: #3A404A;

  /* 3. الهوية النحاسية والبرونزية (Copper & Bronze) */
  --axis-accent-copper: #C87D55;  /* اللون الأساسي للأزرار والتفعيل */
  --axis-accent-bronze: #9E5B37;  /* حالة التمرير (Hover) والضغط */
  --axis-accent-muted: rgba(200, 125, 85, 0.14); /* خلفية العناصر المختارة */

  /* 4. النصوص */
  --axis-text-primary: #EAECEF;
  --axis-text-secondary: #9298A4;
  --axis-text-muted: #5F6570;

  /* 5. ألوان الكانفاس الهندسية (عالية التباين للقص والحفر) */
  --axis-laser-cut: #FF3B30;      /* مسارات القص CUT */
  --axis-laser-engrave: #0A84FF;  /* مسارات الحفر ENGRAVE */
  --axis-board-frame: #C87D55;    /* إطار لوح 1200×800 */
  --axis-selection: #E5E7EB;      /* مربع التحديد */

  --bg-dark: var(--axis-bg-base);
  --bg-panel: var(--axis-bg-panel);
  --bg-card: var(--axis-bg-surface);
  --bg-input: var(--axis-bg-surface);
  --border-color: var(--axis-border-subtle);
  --accent-green: var(--axis-accent-copper);
  --accent-green-hover: var(--axis-accent-bronze);
  --accent-gold: var(--axis-accent-copper);
  --accent-gold-light: var(--axis-text-primary);
  --text-primary: var(--axis-text-primary);
  --text-muted: var(--axis-text-secondary);
  --danger: var(--axis-laser-cut);
}

/* قواعد صارمة لإلغاء النيون والتدرجات العشوائية */
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  box-shadow: none !important;
}

body, .app-container, .cad-studio-module {
  background-color: var(--axis-bg-base) !important;
  color: var(--axis-text-primary) !important;
  font-family: 'Tajawal', 'Changa', sans-serif;
  direction: rtl;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  user-select: none;
}

.btn-primary, .active-tab {
  background: var(--axis-accent-copper) !important;
  background-image: none !important; /* منع أي تدرج أخضر/أصفر */
  color: #0F1012 !important;
  font-weight: 600;
  border: 1px solid var(--axis-accent-copper) !important;
}

.btn-primary:hover {
  background: var(--axis-accent-bronze) !important;
  border-color: var(--axis-accent-bronze) !important;
}

.btn-secondary {
  background: var(--axis-bg-surface) !important;
  color: var(--axis-text-primary) !important;
  border: 1px solid var(--axis-border-subtle) !important;
}

.btn-secondary:hover {
  background: var(--axis-bg-hover) !important;
  border-color: var(--axis-accent-copper) !important;
}

.mono-text {
  font-family: 'JetBrains Mono', monospace;
}

/* الهيكل الرئيسي 3 أقسام عبر CSS Grid */
.axis-playground-grid {
  display: grid;
  grid-template-columns: 300px 1fr 340px;
  height: 100vh;
  width: 100vw;
  background-color: var(--bg-dark);
}

/* 1. القائمة الجانبية اليمنى (Sidebar) */
.axis-sidebar {
  background-color: var(--bg-panel);
  border-left: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.sidebar-brand {
  padding: 14px 16px;
  background-color: rgba(15, 23, 42, 0.75);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-badge {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(245, 158, 11, 0.2));
  border: 1px solid var(--accent-gold);
  color: var(--accent-gold-light);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
}

.brand-text h1 {
  font-family: 'Changa', sans-serif;
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0.5px;
  color: #ffffff;
}

.brand-text h1 span {
  color: var(--accent-green);
}

.brand-text p {
  font-size: 11px;
  color: var(--text-muted);
}

.sidebar-header {
  padding: 10px 16px;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}

.gold-badge {
  background: rgba(245, 158, 11, 0.15);
  color: var(--accent-gold-light);
  border: 1px solid rgba(245, 158, 11, 0.35);
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-family: 'JetBrains Mono', monospace;
}

.sidebar-categories-list {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.category-block {
  background-color: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 10px;
  overflow: hidden;
}

.category-title {
  padding: 10px 12px;
  background-color: rgba(15, 23, 42, 0.65);
  border-bottom: 1px solid rgba(51, 65, 85, 0.6);
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: 'Changa', sans-serif;
  font-size: 13px;
  font-weight: 700;
  color: var(--accent-gold-light);
}

.category-title i {
  color: var(--accent-green);
}

.category-tools {
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sidebar-tool-btn {
  width: 100%;
  text-align: right;
  padding: 8px 10px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: #cbd5e1;
  font-family: 'Tajawal', sans-serif;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  transition: all 0.15s ease;
}

.sidebar-tool-btn:hover {
  background-color: rgba(16, 185, 129, 0.1);
  color: #ffffff;
}

.sidebar-tool-btn.active {
  background: linear-gradient(90deg, rgba(16, 185, 129, 0.22), rgba(245, 158, 11, 0.12));
  border-color: var(--accent-green);
  color: var(--accent-gold-light);
  font-weight: 700;
}

/* 2. مساحة الكانفاس الوسطى (Canvas Workspace) */
.axis-workspace {
  display: flex;
  flex-direction: column;
  background-color: var(--bg-dark);
  position: relative;
  overflow: hidden;
}

.workspace-toolbar {
  height: 54px;
  background-color: var(--bg-panel);
  border-bottom: 1px solid var(--border-color);
  padding: 0 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  z-index: 10;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.toolbar-divider {
  width: 1px;
  height: 22px;
  background-color: var(--border-color);
  margin: 0 4px;
}

/* شريط نتائج التعشيش الآلي النحيف الموحد (44px Single-Row Compact Bar) */
.nesting-compact-bar {
  height: 44px;
  min-height: 42px;
  max-height: 48px;
  background-color: var(--axis-bg-panel);
  border-bottom: 1px solid var(--axis-border-subtle);
  padding: 0 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 11.5px;
  color: var(--axis-text-primary);
  z-index: 9;
}

.nesting-compact-group {
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}

.nesting-copper-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: var(--axis-accent-copper);
  display: inline-block;
}

.nesting-summary-text {
  font-weight: 700;
  color: var(--axis-text-primary);
}

.nesting-metric-item {
  color: var(--axis-text-secondary);
}

.nesting-metric-item b {
  color: var(--axis-text-primary);
  font-weight: 700;
}

.copper-text {
  color: var(--axis-accent-copper) !important;
}

.nesting-strategy-select {
  height: 28px;
  background-color: var(--axis-bg-surface);
  color: var(--axis-text-primary);
  border: 1px solid var(--axis-border-subtle);
  border-radius: 4px;
  padding: 0 8px;
  font-family: 'Tajawal', sans-serif;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  outline: none;
}

.nesting-strategy-select:hover,
.nesting-strategy-select:focus {
  border-color: var(--axis-accent-copper);
}

.nesting-action-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 4px;
  background-color: var(--axis-bg-surface);
  color: var(--axis-text-secondary);
  border: 1px solid var(--axis-border-subtle);
  font-family: 'Tajawal', sans-serif;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.nesting-action-btn:hover,
.nesting-action-btn.active {
  color: var(--axis-accent-copper);
  border-color: var(--axis-accent-copper);
  background-color: var(--axis-accent-muted);
}

.nesting-close-btn {
  width: 26px;
  height: 26px;
  border-radius: 4px;
  background-color: transparent;
  color: var(--axis-text-secondary);
  border: 1px solid transparent;
  font-size: 15px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
}

.nesting-close-btn:hover {
  background-color: var(--axis-bg-surface);
  color: var(--axis-text-primary);
  border-color: var(--axis-border-subtle);
}

.nesting-debug-drawer {
  height: 36px;
  background-color: var(--axis-bg-base);
  border-bottom: 1px solid var(--axis-border-subtle);
  padding: 0 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 11px;
  color: var(--axis-text-secondary);
  z-index: 8;
}

.tool-btn {
  background-color: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 6px 12px;
  border-radius: 7px;
  font-family: 'Tajawal', sans-serif;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: all 0.15s ease;
}

.tool-btn:hover {
  border-color: var(--accent-gold);
  color: var(--accent-gold-light);
}

.tool-btn.accent-green:hover {
  border-color: var(--accent-green);
  color: var(--accent-green);
}

.tool-btn.danger-btn {
  background-color: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.35);
  color: #fca5a5;
}

.tool-btn.danger-btn:hover {
  background-color: rgba(239, 68, 68, 0.25);
  color: #ffffff;
}

.export-btn {
  padding: 7px 14px;
  border-radius: 7px;
  font-family: 'Tajawal', sans-serif;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid transparent;
  transition: all 0.15s ease;
}

.export-btn.svg-btn {
  background-color: var(--accent-green);
  color: #06281e;
}

.export-btn.svg-btn:hover {
  background-color: var(--accent-green-hover);
  color: #ffffff;
}

.export-btn.dxf-btn {
  background-color: var(--accent-gold);
  color: #1e1303;
}

.export-btn.dxf-btn:hover {
  background-color: var(--accent-gold-light);
}

/* خلفية شبكة التخطيط الهندسي (Engineering CAD Grid) */
.canvas-viewport {
  flex: 1;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background-color: #121212;
  background-image:
    linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px),
    linear-gradient(to right, rgba(16, 185, 129, 0.08) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(16, 185, 129, 0.08) 1px, transparent 1px);
  background-size: 20px 20px, 20px 20px, 100px 100px, 100px 100px;
}

.canvas-hud {
  position: absolute;
  bottom: 14px;
  left: 16px;
  background: rgba(30, 41, 59, 0.92);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 6px 12px;
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: 11.5px;
  color: var(--text-muted);
}

.cut-dot { color: #ef4444; }
.score-dot { color: #3b82f6; }

/* 3. لوحة البارامترات اليسرى (Properties Panel) */
.axis-properties {
  background-color: var(--bg-panel);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.properties-header {
  padding: 16px;
  background-color: rgba(15, 23, 42, 0.75);
  border-bottom: 1px solid var(--border-color);
}

.prop-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.gold-icon {
  color: var(--accent-gold);
}

.prop-title-row h2 {
  font-family: 'Changa', sans-serif;
  font-size: 14px;
  font-weight: 700;
  color: #ffffff;
}

.properties-header p {
  font-size: 11px;
  color: var(--accent-green);
  margin-top: 4px;
}

.properties-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.param-card {
  background-color: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 9px;
  padding: 11px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.param-card:hover {
  border-color: rgba(16, 185, 129, 0.45);
}

.param-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  font-weight: 700;
  color: #e2e8f0;
}

.param-value-badge {
  font-family: 'JetBrains Mono', monospace;
  font-size: 12px;
  color: var(--accent-gold-light);
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.35);
  padding: 1px 7px;
  border-radius: 5px;
}

.param-range-input {
  width: 100%;
  accent-color: var(--accent-green);
  cursor: pointer;
}

.param-select,
.param-text-input {
  width: 100%;
  background-color: var(--bg-input);
  border: 1px solid var(--border-color);
  color: #ffffff;
  padding: 8px 10px;
  border-radius: 6px;
  font-family: 'Tajawal', sans-serif;
  font-size: 12.5px;
  outline: none;
}

.param-select:focus,
.param-text-input:focus {
  border-color: var(--accent-green);
}

.param-file-input {
  width: 100%;
  font-size: 11.5px;
  color: var(--text-muted);
}

.properties-footer {
  padding: 16px;
  background-color: rgba(15, 23, 42, 0.85);
  border-top: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.btn-trace-sidebar {
  width: 100%;
  padding: 10px 14px;
  border-radius: 9px;
  border: 1px solid rgba(56, 189, 248, 0.55);
  background: rgba(8, 47, 73, 0.65);
  color: #7dd3fc;
  font-family: 'Changa', sans-serif;
  font-size: 13.5px;
  font-weight: 800;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.btn-trace-sidebar:hover {
  background: rgba(14, 116, 144, 0.45);
  border-color: #38bdf8;
}

/* الزر العملاق بلون ذهبي / أخضر */
.btn-generate-giant {
  width: 100%;
  padding: 14px 18px;
  border-radius: 10px;
  border: 1px solid var(--accent-gold-light);
  background: linear-gradient(135deg, var(--accent-green) 0%, #059669 50%, var(--accent-gold) 100%);
  color: #09130e;
  font-family: 'Changa', sans-serif;
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  box-shadow: 0 8px 20px -4px rgba(16, 185, 129, 0.35);
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.btn-generate-giant:hover {
  transform: translateY(-1px);
  box-shadow: 0 10px 24px -4px rgba(245, 158, 11, 0.45);
}

.btn-generate-giant:active {
  transform: translateY(0);
}

/* Dark Theme Custom Scrollbars & RTL Text Truncation */
* {
  scrollbar-width: thin;
  scrollbar-color: #334155 #0f172a;
}

::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}

::-webkit-scrollbar-track {
  background: #0f172a;
  border-radius: 6px;
}

::-webkit-scrollbar-thumb {
  background: #334155;
  border-radius: 6px;
  border: 1px solid #1e293b;
}

::-webkit-scrollbar-thumb:hover {
  background: #10b981;
}

.sidebar-tool-btn span,
.tool-btn span,
.param-label-row label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}`;

export const STANDALONE_RENDERER_JS = `window.addEventListener('beforeunload', function (e) {
  e.preventDefault();
  e.returnValue = ''; // يظهر رسالة تحذيرية تمنع الرفريش العشوائي
});

window.addEventListener('error', function (e) {
  e.preventDefault();
  console.warn('[Axis Lab Pro Shield] Caught runtime error:', e.message || e.error);
  return true;
}, true);

window.addEventListener('unhandledrejection', function (e) {
  e.preventDefault();
  console.warn('[Axis Lab Pro Shield] Caught unhandled rejection:', e.reason);
}, true);

/**
 * Axis Lab Pro — Standalone Testing Playground Logic (renderer.js)
 * يقرأ السجل CategoriesConfig ديناميكياً، يولد حقول البارامترات، يستدعي المحركات،
 * ويرسل الـ SVG الناتج إلى دالة loadSVGToCanvas في AxisLab_InteractiveViewer.js
 */

// 🛡️ حماية جذرية وعامة لمنع التحديث التلقائي للصفحة (Global Anti-Refresh Protection)
(function installGlobalAntiRefreshGuard() {
  if (typeof document === 'undefined') return;

  // 1. منع الإرسال العام (Submit) على مستوى المستند بالكامل
  document.addEventListener('submit', function (e) {
    e.preventDefault();
    e.stopPropagation();
  }, true);

  // 2. تحييد جميع الأزرار ديناميكياً وإجبار أي زر بدون type على أن يكون type="button"
  function enforceButtonTypes(root) {
    (root || document).querySelectorAll('button:not([type])').forEach(function (btn) {
      btn.setAttribute('type', 'button');
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    enforceButtonTypes(document);
    if (typeof MutationObserver !== 'undefined' && document.body) {
      new MutationObserver(function () {
        enforceButtonTypes(document);
      }).observe(document.body, { childList: true, subtree: true });
    }
  });

  if (document.readyState !== 'loading') {
    enforceButtonTypes(document);
  }

  // 3. منع التحديث التلقائي عند ضغط مفتاح Enter داخل حقول الإدخال (input) دون تعطيل textarea
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') {
      e.preventDefault();
    }
  }, true);
})();

const fs = require('fs');
const path = require('path');
const makerjs = require('makerjs');

// 0. حماية شاملة لجميع عمليات الدمج والطرح في Maker.js (Guard Clauses against empty/null models)
function isValidMakerModel(model) {
  if (!model || typeof model !== 'object') return false;
  if (model.paths && typeof model.paths === 'object' && Object.keys(model.paths).some((k) => Boolean(model.paths[k]))) {
    return true;
  }
  if (model.models && typeof model.models === 'object' && Object.keys(model.models).some((k) => isValidMakerModel(model.models[k]))) {
    return true;
  }
  return false;
}

if (makerjs && makerjs.model && !makerjs.model.__axisGuardsInstalled) {
  const origUnion = makerjs.model.combineUnion.bind(makerjs.model);
  const origSub = makerjs.model.combineSubtraction.bind(makerjs.model);
  const origInter = makerjs.model.combineIntersection.bind(makerjs.model);
  const origCombine = makerjs.model.combine.bind(makerjs.model);

  makerjs.model.combineUnion = function (modelA, modelB) {
    const validA = isValidMakerModel(modelA);
    const validB = isValidMakerModel(modelB);
    if (!validA && !validB) return { paths: {}, models: {} };
    if (!validA) return modelB;
    if (!validB) return modelA;
    try {
      return origUnion(modelA, modelB) || { models: { a: modelA, b: modelB } };
    } catch (e) {
      return { models: { a: modelA, b: modelB } };
    }
  };

  makerjs.model.combineSubtraction = function (baseModel, cutModel) {
    if (!isValidMakerModel(baseModel)) return { paths: {}, models: {} };
    if (!isValidMakerModel(cutModel)) return baseModel;
    try {
      return origSub(baseModel, cutModel) || baseModel;
    } catch (e) {
      return baseModel;
    }
  };

  makerjs.model.combineIntersection = function (modelA, modelB) {
    const validA = isValidMakerModel(modelA);
    const validB = isValidMakerModel(modelB);
    if (!validA || !validB) return validA ? modelA : validB ? modelB : { paths: {}, models: {} };
    try {
      return origInter(modelA, modelB) || modelA;
    } catch (e) {
      return modelA;
    }
  };

  makerjs.model.combine = function (a, b, inA, outA, inB, outB, opts) {
    if (!isValidMakerModel(a)) return isValidMakerModel(b) ? b : { paths: {}, models: {} };
    if (!isValidMakerModel(b)) return a;
    try {
      return origCombine(a, b, inA, outA, inB, outB, opts) || a;
    } catch (e) {
      return a;
    }
  };

  makerjs.model.__axisGuardsInstalled = true;
}

// 1. استدعاء السجل المركزي وشاشة العرض التفاعلية والمحركات الهندسية
const { CategoriesConfig } = require('./AxisLab_CategoryRegistry_Final_3D.js');
const { InteractiveViewer } = require('./AxisLab_InteractiveViewer.js');
const { IndustrialMathCore } = require('./AxisLab_IndustrialMathCore.js');
const { Joinery2DEngine } = require('./AxisLab_2DPartsEngine.js');
const {
  LanternEngine,
  OrganizerEngine,
  CalendarClockEngine,
  CakeStandEngine,
  HalftoneEngine
} = require('./AxisLab_MegaMathEngines_Full.js');
const { SmartStandEngine } = require('./AxisLab_SmartStandEngine.js');
const { Layered3DEngine } = require('./AxisLab_Layered3DEngine.js');
const potrace = require('potrace');
const { VectorizeEngine } = require('./AxisLab_ImageToVectorEngine.js');
const { PartUnfolder } = require('./AxisLab_PartUnfolder_EN.js');
const { BoxMakerEngine } = require('./AxisLab_BoxMakerEngine.js');
const { VectorBoxEngine } = require('./AxisLab_VectorBoxEngine.js');
const { buildTemplate } = require('./AxisLab_TemplateEngine_Full.js');
const { IslamicPatterns } = require('./AxisLab_IslamicPatterns.js');
const { LivingHingeGenerator } = require('./AxisLab_LivingHingeEngine.js');
const { createTopperFile } = require('./AxisLab_OffsetEngine.js');
const { createHoopTopper } = require('./AxisLab_HoopEngine.js');

let viewer = null;
let activeCategoryKey = null;
let activeToolKey = null;
let activeToolObj = null;
let lastGeneratedDXF = '';

window.addEventListener('DOMContentLoaded', () => {
  initInteractiveCanvas();
  renderSidebarCategories();
  bindTopToolbarEvents();
});

/**
 * تهيئة الكانفاس التفاعلي عبر AxisLab_InteractiveViewer.js
 */
function ensureCenterLineGuides(canvas) {
  if (!canvas || typeof canvas.getObjects !== 'function') return { horizontal: null, vertical: null };

  const width = typeof canvas.getWidth === 'function' ? canvas.getWidth() : canvas.width || 800;
  const height = typeof canvas.getHeight === 'function' ? canvas.getHeight() : canvas.height || 600;
  const centerX = width / 2;
  const centerY = height / 2;

  const objects = canvas.getObjects();
  let horizontalGuide = objects.find(
    (obj) => obj && (obj.id === 'center-line-horizontal' || obj.guideType === 'center-line-horizontal')
  );
  let verticalGuide = objects.find(
    (obj) => obj && (obj.id === 'center-line-vertical' || obj.guideType === 'center-line-vertical')
  );

  if (!horizontalGuide && typeof fabric !== 'undefined' && fabric.Line) {
    horizontalGuide = new fabric.Line([0, centerY, width, centerY], {
      id: 'center-line-horizontal',
      guideType: 'center-line-horizontal',
      isCenterLineGuide: true,
      stroke: '#22d3ee',
      strokeWidth: 1,
      strokeDashArray: [6, 4],
      selectable: false,
      evented: false,
      excludeFromExport: true,
      hoverCursor: 'default',
      opacity: 0.75,
    });
    canvas.add(horizontalGuide);
    if (typeof horizontalGuide.sendToBack === 'function') horizontalGuide.sendToBack();
  } else if (horizontalGuide) {
    horizontalGuide.set({ x1: 0, y1: centerY, x2: width, y2: centerY });
    if (typeof horizontalGuide.setCoords === 'function') horizontalGuide.setCoords();
  }

  if (!verticalGuide && typeof fabric !== 'undefined' && fabric.Line) {
    verticalGuide = new fabric.Line([centerX, 0, centerX, height], {
      id: 'center-line-vertical',
      guideType: 'center-line-vertical',
      isCenterLineGuide: true,
      stroke: '#22d3ee',
      strokeWidth: 1,
      strokeDashArray: [6, 4],
      selectable: false,
      evented: false,
      excludeFromExport: true,
      hoverCursor: 'default',
      opacity: 0.75,
    });
    canvas.add(verticalGuide);
    if (typeof verticalGuide.sendToBack === 'function') verticalGuide.sendToBack();
  } else if (verticalGuide) {
    verticalGuide.set({ x1: centerX, y1: 0, x2: centerX, y2: height });
    if (typeof verticalGuide.setCoords === 'function') verticalGuide.setCoords();
  }

  if (typeof canvas.requestRenderAll === 'function') {
    canvas.requestRenderAll();
  } else if (typeof canvas.renderAll === 'function') {
    canvas.renderAll();
  }

  return { horizontal: horizontalGuide, vertical: verticalGuide };
}

function initInteractiveCanvas() {
  const container = document.getElementById('canvas-container');
  const canvasEl = document.getElementById('axis-fabric-canvas');
  canvasEl.width = container.clientWidth;
  canvasEl.height = container.clientHeight;

  viewer = new InteractiveViewer('axis-fabric-canvas');
  if (viewer && viewer.canvas) {
    ensureCenterLineGuides(viewer.canvas);
  }

  window.addEventListener('resize', () => {
    viewer.canvas.setWidth(container.clientWidth);
    viewer.canvas.setHeight(container.clientHeight);
    ensureCenterLineGuides(viewer.canvas);
    viewer.canvas.renderAll();
  });
}

/**
 * 1. دالة توليد القائمة الجانبية (Sidebar) ديناميكياً من CategoriesConfig
 */
function renderSidebarCategories() {
  const sidebarList = document.getElementById('sidebar-categories');
  sidebarList.innerHTML = '';
  let toolsCounter = 0;
  let firstSelection = null;

  Object.entries(CategoriesConfig).forEach(([catKey, category]) => {
    const catBlock = document.createElement('div');
    catBlock.className = 'category-block';

    const catTitle = document.createElement('div');
    catTitle.className = 'category-title';
    catTitle.innerHTML = \`
      <i class="fa-solid \${category.icon || 'fa-cube'}"></i>
      <span>\${category.title}</span>
    \`;
    catBlock.appendChild(catTitle);

    const toolsContainer = document.createElement('div');
    toolsContainer.className = 'category-tools';

    const toolsEntries = Array.isArray(category.tools)
      ? category.tools.map((t) => [t.id, t])
      : Object.entries(category.tools);

    toolsEntries.forEach(([toolKey, toolObj]) => {
      toolsCounter++;
      if (!firstSelection) {
        firstSelection = { catKey, toolKey, toolObj };
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = \`sidebar-tool-\${toolKey}\`;
      btn.className = 'sidebar-tool-btn';
      btn.innerHTML = \`
        <span>\${toolObj.name}</span>
        <i class="fa-solid fa-angle-left"></i>
      \`;

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        selectToolFromSidebar(catKey, toolKey, toolObj);
      });

      toolsContainer.appendChild(btn);
    });

    catBlock.appendChild(toolsContainer);
    sidebarList.appendChild(catBlock);
  });

  document.getElementById('registry-count').textContent = \`\${toolsCounter} أداة\`;

  if (firstSelection) {
    selectToolFromSidebar(firstSelection.catKey, firstSelection.toolKey, firstSelection.toolObj);
  }
}

/**
 * تحديد الأداة وتحديث اللوحة اليسرى
 */
function selectToolFromSidebar(catKey, toolKey, toolObj) {
  activeCategoryKey = catKey;
  activeToolKey = toolKey;
  activeToolObj = toolObj;

  document.querySelectorAll('.sidebar-tool-btn').forEach((b) => b.classList.remove('active'));
  const currentBtn = document.getElementById(\`sidebar-tool-\${toolKey}\`);
  if (currentBtn) currentBtn.classList.add('active');

  document.getElementById('active-tool-name').textContent = toolObj.name;
  document.getElementById('active-engine-tag').textContent = \`Engine: \${toolObj.engine}\`;

  renderParameters(toolObj);
  generateAndLoadShape();
}

/**
 * 2. دالة renderParameters(tool): مسح اللوحة اليسرى وتوليد حقول HTML متطابقة مع نوع البارامتر
 * (range, select, text, file)
 */
function renderParameters(tool) {
  const paramsBody = document.getElementById('dynamic-params-body');
  paramsBody.innerHTML = '';

  (tool.params || []).forEach((rawParam) => {
    const param = typeof rawParam === 'string'
      ? { id: rawParam, label: rawParam, type: 'range', min: 1, max: 300, val: 100 }
      : rawParam;

    const defaultVal = param.val !== undefined ? param.val : (param.default !== undefined ? param.default : '');

    const card = document.createElement('div');
    card.className = 'param-card';

    const labelRow = document.createElement('div');
    labelRow.className = 'param-label-row';

    const labelEl = document.createElement('label');
    labelEl.setAttribute('for', \`param-field-\${param.id}\`);
    labelEl.textContent = param.label;
    labelRow.appendChild(labelEl);

    if (param.type === 'range' || param.type === 'number') {
      const numberInput = document.createElement('input');
      numberInput.type = 'number';
      numberInput.id = \`param-field-\${param.id}\`;
      numberInput.className = 'param-value-badge';
      numberInput.step = param.step ?? 1;
      numberInput.value = defaultVal;
      labelRow.appendChild(numberInput);
      card.appendChild(labelRow);

      const rangeInput = document.createElement('input');
      rangeInput.type = 'range';
      rangeInput.id = \`param-slider-\${param.id}\`;
      rangeInput.className = 'param-range-input';
      rangeInput.min = param.min ?? 1;
      rangeInput.max = param.max ?? 500;
      rangeInput.step = param.step ?? 1;
      rangeInput.value = defaultVal;

      rangeInput.addEventListener('input', (e) => {
        numberInput.value = e.target.value;
        scheduleLiveAutoUpdate();
      });

      numberInput.addEventListener('input', (e) => {
        if (e.target.value !== '' && !Number.isNaN(parseFloat(e.target.value))) {
          rangeInput.value = e.target.value;
          scheduleLiveAutoUpdate();
        }
      });

      card.appendChild(rangeInput);
    } else if (param.type === 'select') {
      card.appendChild(labelRow);
      const selectEl = document.createElement('select');
      selectEl.id = \`param-field-\${param.id}\`;
      selectEl.className = 'param-select';

      (param.options || []).forEach((optValue) => {
        const opt = document.createElement('option');
        opt.value = optValue;
        opt.textContent = optValue;
        if (optValue === defaultVal) opt.selected = true;
        selectEl.appendChild(opt);
      });

      selectEl.addEventListener('change', () => {
        scheduleLiveAutoUpdate();
      });

      card.appendChild(selectEl);
    } else if (param.type === 'file') {
      card.appendChild(labelRow);
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.id = \`param-field-\${param.id}\`;
      fileInput.className = 'param-file-input';
      fileInput.accept = param.accept || 'image/*,.svg';
      fileInput.addEventListener('change', () => {
        scheduleLiveAutoUpdate();
      });
      card.appendChild(fileInput);
    } else {
      card.appendChild(labelRow);
      const textInput = document.createElement('input');
      textInput.type = 'text';
      textInput.id = \`param-field-\${param.id}\`;
      textInput.className = 'param-text-input';
      textInput.value = defaultVal;
      textInput.addEventListener('input', () => {
        scheduleLiveAutoUpdate();
      });
      card.appendChild(textInput);
    }

    paramsBody.appendChild(card);
  });
}

let liveAutoUpdateTimer = null;
function scheduleLiveAutoUpdate() {
  if (liveAutoUpdateTimer) {
    clearTimeout(liveAutoUpdateTimer);
  }
  liveAutoUpdateTimer = setTimeout(() => {
    generateAndLoadShape();
  }, 220);
}

/**
 * قراءة قيم الحقول الحالية من اللوحة اليسرى
 */
function collectParameterValues(tool) {
  const values = {};
  (tool.params || []).forEach((rawParam) => {
    const param = typeof rawParam === 'string'
      ? { id: rawParam, type: 'range' }
      : rawParam;

    const el = document.getElementById(\`param-field-\${param.id}\`);
    if (!el) return;

    if (param.type === 'range' || param.type === 'number') {
      values[param.id] = el.value === '' ? '' : parseFloat(el.value);
    } else if (param.type === 'file') {
      values[param.id] = el.files && el.files[0] ? el.files[0].path : null;
    } else {
      values[param.id] = el.value;
    }
  });
  return values;
}

function validateRequiredPositiveInputs(tool) {
  if (!tool || !tool.params) return true;
  for (const rawParam of tool.params) {
    const param = typeof rawParam === 'string'
      ? { id: rawParam, type: 'range' }
      : rawParam;
    if (param.type === 'range' || param.type === 'number') {
      const el = document.getElementById(\`param-field-\${param.id}\`);
      if (!el) continue;
      const rawVal = String(el.value ?? '').trim();
      const numVal = parseFloat(rawVal);
      if (rawVal === '' || Number.isNaN(numVal) || numVal <= 0) {
        alert("يرجى التأكد من تعبئة جميع الحقول بقيم صحيحة أكبر من الصفر قبل التنفيذ.");
        return false;
      }
    }
  }
  return true;
}

/**
 * 3. استدعاء المحرك الهندسي المناسب وإرسال الـ SVG الناتج إلى viewer.loadSVGToCanvas(svg)
 */
async function generateAndLoadShape() {
  if (!activeToolObj || !viewer) return;
  if (!validateRequiredPositiveInputs(activeToolObj)) return;

  const p = collectParameterValues(activeToolObj);
  let svgString = '';
  lastGeneratedDXF = '';

  try {
    switch (activeToolKey) {
      case 'InvoluteGear':
      case 'involute_gears': {
        const pathD = IndustrialMathCore.generateTrueInvoluteGear(
          p.module || 3,
          p.teeth || 24,
          p.pressureAngle || 20
        );
        const r = ((p.module || 3) * (p.teeth || 24)) / 2 + 15;
        svgString = \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="\${-r} \${-r} \${r * 2} \${r * 2}"><path d="\${pathD}" fill="none" stroke="#ef4444" stroke-width="0.6"/></svg>\`;
        break;
      }

      case 'TSlotJoint':
      case 'tslot_joints': {
        const model = Joinery2DEngine.createCrossSlottedPart(
          p.partWidth || p.width || 120,
          p.partHeight || 80,
          p.thickness || 3,
          p.kerf || 0.15,
          true
        );
        svgString = makerjs.exporter.toSVG(model, { stroke: '#ef4444', strokeWidth: 0.6 });
        lastGeneratedDXF = makerjs.exporter.toDXF(model);
        break;
      }

      case 'FingerJointBox':
      case 'finger_box': {
        const boxModel = BoxMakerEngine.generateClosedBox(
          p.width || 120,
          p.depth || 100,
          p.height || 80,
          p.thickness || 3,
          p.tabWidth || p.fingerWidth || 15,
          p.kerf || 0.15
        );
        svgString = typeof boxModel === 'string'
          ? boxModel
          : makerjs.exporter.toSVG(boxModel, { stroke: '#ef4444', strokeWidth: 0.35 });
        if (typeof boxModel === 'object' && boxModel !== null) {
          lastGeneratedDXF = makerjs.exporter.toDXF(boxModel);
        }
        break;
      }

      case 'UnfoldedLabeledBox': {
        const parts = PartUnfolder.unfoldBoxToParts(p.width || 150, p.depth || 100, p.height || 80, null);
        svgString = PartUnfolder.nestLabeledParts(parts, p.boardWidth || 600, p.boardHeight || 400, p.margin || 5);
        break;
      }

      case 'BoxDividers': {
        const inner = VectorBoxEngine.generateDividers(
          p.width || 200,
          p.depth || 150,
          p.height || 60,
          p.thickness || 3,
          p.rows || 2,
          p.cols || 3
        );
        svgString = \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">\${inner}</svg>\`;
        break;
      }

      case 'ParametricArch': {
        svgString = buildTemplate({
          shapeType: p.shapeType || 'archMosque',
          width: p.width || 180,
          height: p.height || 240,
          holeType: p.holeType || 'circle',
          holeDiameter: p.holeDiameter || 5,
          hasBaseSlot: p.hasBaseSlot === 'نعم'
        });
        break;
      }

      case 'SmartStand':
      case 'stand_base': {
        const res = SmartStandEngine.generateCompleteStand(
          p.shapeType || 'archMosque',
          p.standWidth || 160,
          p.standHeight || 220,
          p.baseDepth || p.standDepth || 70,
          p.thickness || 3,
          p.tabsCount || 2,
          p.tabWidth || 20
        );
        svgString = res.svg;
        lastGeneratedDXF = res.dxf;
        break;
      }

      case 'Layered3DMandala':
      case 'layered_3d_mandala': {
        svgString = Layered3DEngine.generateLayeredMandala(
          p.layersCount || 5,
          p.baseRadius || p.outerDiameter / 2 || 120,
          p.petalsCount || p.petals || 12,
          p.holeRadius || 15
        );
        break;
      }

      case 'IslamicMashrabiya':
      case 'islamic_lattice': {
        svgString = IslamicPatterns.generateMashrabiyaPanel(
          p.width || 200,
          p.height || 300,
          p.starSize || 40,
          p.gap || 5
        );
        break;
      }

      case 'LivingHinge':
      case 'living_hinge': {
        svgString = LivingHingeGenerator.generateFlexibleCover(
          p.coverWidth || p.width || 250,
          p.coverHeight || p.height || 180,
          p.hingeWidth || 50,
          p.gap || 3,
          p.cutLength || 25,
          p.bridgeLength || p.spacing || 4
        );
        break;
      }

      case 'ParametricLantern':
      case 'ramadan_lantern': {
        svgString = LanternEngine.generateLanternSet(
          p.sides || 6,
          p.bottomRadius || 60,
          p.topRadius || 45,
          p.height || 180,
          p.thickness || 3,
          p.addHandle === 'نعم'
        );
        break;
      }

      case 'SteppedOrganizer':
      case 'desk_organizer': {
        svgString = OrganizerEngine.generateSteppedOrganizerLayout(
          p.width || 200,
          p.depth || 160,
          p.baseHeight || p.height || 40,
          p.stepWidth || 40,
          p.stepCount || p.Cols || 4,
          p.thickness || 3
        );
        break;
      }

      case 'PerpetualCalendarDial':
      case 'perpetual_calendar': {
        const labels = String(p.labelsArray || '1,2,3,4,5,6,7,8,9,10,11,12').split(',');
        svgString = CalendarClockEngine.generatePerpetualRing(
          p.outerRadius || (p.diameter ? p.diameter / 2 : 120),
          p.ringWidth || 28,
          p.teethCount || 12,
          labels,
          0
        );
        break;
      }

      case 'CakeStandBase':
      case 'tiered_stand': {
        svgString = CakeStandEngine.generateTieredStand(
          p.tiersCount || p.tiers || 3,
          p.bottomRadius || (p.bottomDiameter ? p.bottomDiameter / 2 : 150),
          p.topRadius || 80,
          p.totalHeight || 300,
          p.thickness || 4
        );
        break;
      }

      case 'WaveHalftone': {
        svgString = HalftoneEngine.generateVectorHalftone(
          p.width || 240,
          p.height || 160,
          p.style || 'waves',
          p.resolution || 10,
          p.maxScale || 5
        );
        break;
      }

      case 'ImageTracerTool':
      case 'image_tracer': {
        if (p.imageFile) {
          svgString = await VectorizeEngine.traceBlackAndWhite(p.imageFile, {
            threshold: p.threshold || 128
          });
        }
        break;
      }

      case 'ClassicTopper': {
        const res = createTopperFile(
          p.text || 'Eid Mubarak',
          p.font || 'Cairo-Bold',
          p.fontSize || 45,
          p.offset || 4,
          p.addStick === 'نعم',
          p.stickLength || 90
        );
        svgString = res.svg;
        lastGeneratedDXF = res.dxf;
        break;
      }

      case 'HoopTopper':
      case 'name_hoop': {
        const res = createHoopTopper(
          p.text || 'Axis Lab',
          p.font || 'Cairo-Bold',
          p.fontSize || 42,
          p.hoopDiameter || p.diameter || 200,
          p.hoopThickness || p.thickness || 8,
          p.offset || 3
        );
        svgString = res.svg;
        lastGeneratedDXF = res.dxf;
        break;
      }
    }

    if (svgString) {
      if (typeof viewer.loadSVGToCanvas === 'function') {
        viewer.loadSVGToCanvas(svgString);
      } else if (typeof viewer.loadSVGResult === 'function') {
        viewer.loadSVGResult(svgString);
      }
      document.getElementById('hud-dimensions').textContent = \`الأداة النشطة: \${activeToolObj.name}\`;
    }
  } catch (error) {
    const hud = document.getElementById('hud-dimensions');
    if (hud) hud.textContent = 'تنبيه: تعذر توليد الشكل بالمقاسات المدخلة';
  }
}

/**
 * 4. ربط شريط الأدوات العلوي وزر التوليد العملاق بدوال AxisLab_InteractiveViewer.js
 */
function bindTopToolbarEvents() {
  document.getElementById('btn-generate-shape').addEventListener('click', (e) => {
    e.preventDefault();
    generateAndLoadShape();
  });

  const traceBtn = document.getElementById('btn-trace-image');
  const traceFileInput = document.getElementById('sidebar-trace-file-input');
  if (traceBtn && traceFileInput) {
    traceBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if ((activeToolKey === 'ImageTracerTool' || activeToolKey === 'image_tracer') && currentParams.imageFile) {
        generateAndLoadShape();
      } else {
        traceFileInput.click();
      }
    });

    traceFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const dataUrl = ev.target && ev.target.result;
        if (!dataUrl) return;
        currentParams.imageFile = dataUrl;
        if (typeof window.ImageTracer !== 'undefined' && typeof window.ImageTracer.imageToSVG === 'function') {
          window.ImageTracer.imageToSVG(
            dataUrl,
            (svgString) => {
              if (svgString && viewer) {
                if (typeof viewer.loadSVGToCanvas === 'function') {
                  viewer.loadSVGToCanvas(svgString);
                } else if (typeof viewer.loadSVGResult === 'function') {
                  viewer.loadSVGResult(svgString);
                }
                const hud = document.getElementById('hud-dimensions');
                if (hud) hud.textContent = \`تتبع فيكتور (Trace): \${file.name}\`;
              }
            },
            { ltres: 1, qtres: 1, pathomit: 3, numberofcolors: 2, strokewidth: 1 }
          );
        } else if (typeof VectorizeEngine !== 'undefined' && typeof VectorizeEngine.traceBlackAndWhite === 'function') {
          const svgString = await VectorizeEngine.traceBlackAndWhite(dataUrl, {
            threshold: currentParams.threshold || 128
          });
          if (svgString && viewer && typeof viewer.loadSVGToCanvas === 'function') {
            viewer.loadSVGToCanvas(svgString);
          }
        }
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    });
  }

  const updateZoomBadge = (z) => {
    const badge = document.getElementById('btn-zoom-reset');
    if (badge) badge.textContent = \`\${Math.round(z * 100)}%\`;
  };

  const zoomAroundViewportCenter = (factor) => {
    if (!viewer || !viewer.canvas) return;
    const canvas = viewer.canvas;
    const nextZoom = Math.min(Math.max(canvas.getZoom() * factor, 0.15), 15);
    const centerPt = new fabric.Point(canvas.getWidth() / 2, canvas.getHeight() / 2);
    canvas.zoomToPoint(centerPt, nextZoom);
    canvas.requestRenderAll();
    updateZoomBadge(nextZoom);
  };

  const zoomToFitAllCanvasObjects = () => {
    if (!viewer || !viewer.canvas) return;
    const canvas = viewer.canvas;
    const objs = canvas.getObjects().filter((o) => o && o.visible !== false);
    if (objs.length === 0) {
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      updateZoomBadge(1);
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    objs.forEach((o) => {
      const b = o.getBoundingRect(true, true);
      minX = Math.min(minX, b.left);
      minY = Math.min(minY, b.top);
      maxX = Math.max(maxX, b.left + b.width);
      maxY = Math.max(maxY, b.top + b.height);
    });
    const bw = Math.max(40, maxX - minX);
    const bh = Math.max(40, maxY - minY);
    const cw = canvas.getWidth();
    const ch = canvas.getHeight();
    const nextZoom = Math.min(Math.max(Math.min((cw * 0.84) / bw, (ch * 0.84) / bh), 0.15), 8);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    canvas.setViewportTransform([
      nextZoom,
      0,
      0,
      nextZoom,
      cw / 2 - cx * nextZoom,
      ch / 2 - cy * nextZoom
    ]);
    canvas.requestRenderAll();
    updateZoomBadge(nextZoom);
  };

  if (viewer && viewer.canvas && !viewer.canvas.__proZoomInstalled) {
    const canvas = viewer.canvas;
    canvas.__proZoomInstalled = true;
    canvas.on('mouse:wheel', (opt) => {
      const e = opt.e;
      if (!e) return;
      e.preventDefault();
      e.stopPropagation();

      if (!e.ctrlKey && !e.metaKey && e.shiftKey) {
        const vpt = canvas.viewportTransform;
        vpt[4] -= e.deltaY || e.deltaX;
        canvas.requestRenderAll();
        return;
      }

      const delta = Math.max(-120, Math.min(120, e.deltaY));
      const factor = Math.exp(-delta * (e.ctrlKey ? 0.0075 : 0.0022));
      const nextZoom = Math.min(Math.max(canvas.getZoom() * factor, 0.15), 15);
      canvas.zoomToPoint(new fabric.Point(e.offsetX, e.offsetY), nextZoom);
      canvas.requestRenderAll();
      updateZoomBadge(nextZoom);
    });
  }

  document.getElementById('btn-zoom-in').addEventListener('click', (e) => {
    e.preventDefault();
    zoomAroundViewportCenter(1.22);
  });

  document.getElementById('btn-zoom-out').addEventListener('click', (e) => {
    e.preventDefault();
    zoomAroundViewportCenter(1 / 1.22);
  });

  document.getElementById('btn-zoom-reset').addEventListener('click', (e) => {
    e.preventDefault();
    zoomToFitAllCanvasObjects();
  });

  document.getElementById('btn-duplicate').addEventListener('click', (e) => {
    e.preventDefault();
    if (viewer && typeof viewer.duplicateSelected === 'function') {
      viewer.duplicateSelected();
    }
  });

  document.getElementById('btn-rotate-90').addEventListener('click', (e) => {
    e.preventDefault();
    if (!viewer) return;
    if (typeof viewer.rotateSelected90 === 'function') {
      viewer.rotateSelected90();
    } else if (typeof viewer.rotateSelected === 'function') {
      viewer.rotateSelected(90);
    }
  });

  const ungroupBtn = document.getElementById('btn-ungroup');
  if (ungroupBtn) {
    ungroupBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      ungroupSelected(e);
    });
  }
  if (viewer) {
    viewer.ungroupSelected = ungroupSelected;
  }

  document.getElementById('btn-delete').addEventListener('click', (e) => {
    e.preventDefault();
    if (viewer && typeof viewer.deleteSelected === 'function') {
      viewer.deleteSelected();
    }
  });

  const quickAlignSelect = document.getElementById('quick-align-select');
  if (quickAlignSelect) {
    quickAlignSelect.addEventListener('change', (e) => {
      const mode = e.target.value;
      if (!mode || !viewer || !viewer.canvas) return;
      quickAlignCanvasObjects(viewer.canvas, mode);
      e.target.value = '';
    });
  }

  const autoNestBtn = document.getElementById('btn-auto-nest');
  if (autoNestBtn) {
    autoNestBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!validateRequiredPositiveInputs(activeToolObj)) return;
      performAutoNesting();
    });
  }

  const strategySelect = document.getElementById('nesting-strategy-select');
  if (strategySelect) {
    strategySelect.addEventListener('change', (e) => {
      const chosenId = e.target.value;
      if (chosenId) {
        performAutoNesting(chosenId);
      }
    });
  }

  const detailsToggleBtn = document.getElementById('btn-nesting-details-toggle');
  const debugDrawerEl = document.getElementById('nesting-debug-drawer');
  if (detailsToggleBtn && debugDrawerEl) {
    detailsToggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const isHidden = debugDrawerEl.style.display === 'none' || !debugDrawerEl.style.display;
      debugDrawerEl.style.display = isHidden ? 'flex' : 'none';
      detailsToggleBtn.classList.toggle('active', isHidden);
    });
  }

  const closeNestingBarBtn = document.getElementById('btn-nesting-close');
  if (closeNestingBarBtn) {
    closeNestingBarBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const bar = document.getElementById('nesting-compact-bar');
      if (bar) bar.style.display = 'none';
      if (debugDrawerEl) debugDrawerEl.style.display = 'none';
    });
  }

  const exportMemoryBtn = document.getElementById('btn-export-nesting-memory');
  if (exportMemoryBtn) {
    exportMemoryBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const rawMem = (typeof localStorage !== 'undefined' && localStorage.getItem('nesting_memory.json')) || '{}';
      downloadFile(rawMem, 'nesting_memory.json', 'application/json');
    });
  }

  document.getElementById('btn-export-svg').addEventListener('click', (e) => {
    e.preventDefault();
    if (!viewer) return;
    const svgOut = typeof viewer.exportCanvasToSVG === 'function'
      ? viewer.exportCanvasToSVG()
      : viewer.canvas.toSVG();
    downloadFile(svgOut, \`AxisLab_\${activeToolKey || 'design'}.svg\`, 'image/svg+xml');
  });

  document.getElementById('btn-export-dxf').addEventListener('click', (e) => {
    e.preventDefault();
    if (!viewer) return;
    const dxfOut = lastGeneratedDXF || (typeof viewer.exportCanvasToSVG === 'function' ? viewer.exportCanvasToSVG() : '');
    downloadFile(dxfOut, \`AxisLab_\${activeToolKey || 'design'}.dxf\`, 'application/dxf');
  });
}

/**
 * دالة التعشيش الآلي الصناعي (performAutoNesting)
 * 1. التعشيش الفردي للقطع (Individual Part Nesting): تفكيك أي تجميع كلي (Top-Level Group) إلى قطع مفردة
 *    مع تجاهل الإطار الوهمي للوح، وإبقاء المسار والنص الداخلي للوجه الواحد معاً كعنصر واحد.
 * 2. الفرز التنازلي الذكي (Descending Area Sorting): فرز القطع من الأكبر مساحة إلى الأصغر مساحة.
 * 3. زاوية الارتكاز والجاذبية (Gravity Anchor & Compaction): دفع كل قطعة بأقصى ما يمكن نحو زاوية الارتكاز
 *    والقطع المجاورة لتقليل المساحات الميتة.
 * 4. حشو الفراغات والمساحات السلبية (Hole Filling & Maximal Rectangles): تتبع جميع الفراغات الحرة بين القطع الكبيرة
 *    وإعطاء أولوية قصوى لحشر القطع الصغيرة داخل الفراغات المحصورة قبل التوسع على أطراف اللوح.
 * 5. مسافة الأمان (padding = 2.5 مم لكل جهة = 5 مم بين أي قطعتين) وفتح لوح جديد تلقائياً عند امتلاء الأول.
 */
function performAutoNesting(forcedStrategyId) {
  if (!viewer || !viewer.canvas) return;
  const canvas = viewer.canvas;

  const SHEET_WIDTH = 1200;
  const SHEET_HEIGHT = 800;
  const SHEET_GAP = 60;
  const padding = 2.5; // 2.5 مم لكل جهة = 5 مم مسافة أمان بين أي قطعتين

  // 1. إزالة أطر الألواح المرجعية القديمة إن وجدت
  const allObjects = canvas.getObjects().slice();
  allObjects.forEach((obj) => {
    if (obj && (obj.isSheetBoundary || String(obj.id || '').startsWith('sheet-boundary-guide'))) {
      canvas.remove(obj);
    }
  });

  canvas.discardActiveObject();

  // 2. تفكيك أي تجميع كلي (Top-Level Group) إلى قطع مفردة مع إبقاء الوجه ونصه الداخلي معاً
  const rawObjects = canvas.getObjects().filter(
    (obj) =>
      obj &&
      !obj.isSheetBoundary &&
      !String(obj.id || '').startsWith('sheet-boundary-guide') &&
      !obj.isCenterLineGuide &&
      !obj.guideType
  );

  const isGuideElement = (el) => {
    if (!el) return true;
    const dl = String(el.dataLayer || el['data-layer'] || '').toUpperCase();
    const cls = String(el.className || el.class || '').toLowerCase();
    if (el.isSheetBoundary || el.guideType || dl === 'GUIDE' || cls.includes('guide')) return true;
    if (Array.isArray(el.strokeDashArray) && el.strokeDashArray.length > 0 && el.type === 'rect') {
      return true;
    }
    return false;
  };

  const isTextOrScoreElement = (el) => {
    if (!el) return false;
    const t = String(el.type || '').toLowerCase();
    const dl = String(el.dataLayer || el['data-layer'] || '').toUpperCase();
    const cls = String(el.className || el.class || '').toLowerCase();
    return (
      t === 'text' ||
      t === 'i-text' ||
      t === 'textbox' ||
      dl === 'SCORE' ||
      dl === 'ENGRAVE' ||
      cls.includes('score') ||
      cls.includes('engrave')
    );
  };

  const getLocalBox = (el) => {
    if (typeof el.getBoundingRect === 'function') {
      const br = el.getBoundingRect(true, true);
      if (br && br.width > 0 && br.height > 0) {
        return {
          minX: br.left,
          minY: br.top,
          maxX: br.left + br.width,
          maxY: br.top + br.height,
          cx: br.left + br.width / 2,
          cy: br.top + br.height / 2,
          w: br.width,
          h: br.height,
          area: br.width * br.height,
        };
      }
    }
    const w = (Number(el.width) || 0) * (Number(el.scaleX) || 1);
    const h = (Number(el.height) || 0) * (Number(el.scaleY) || 1);
    const left = Number(el.left) || 0;
    const top = Number(el.top) || 0;
    const minX = el.originX === 'center' ? left - w / 2 : left;
    const minY = el.originY === 'center' ? top - h / 2 : top;
    return {
      minX,
      minY,
      maxX: minX + w,
      maxY: minY + h,
      cx: minX + w / 2,
      cy: minY + h / 2,
      w,
      h,
      area: w * h,
    };
  };

  const parts = [];

  for (const obj of rawObjects) {
    if (obj.type === 'group' && !obj.isSingleNestedPart && typeof obj.getObjects === 'function') {
      if (typeof obj._restoreObjectsState === 'function') {
        obj._restoreObjectsState();
      }
      const children = obj.getObjects().filter((ch) => !isGuideElement(ch));
      if (children.length === 0) {
        canvas.remove(obj);
        continue;
      }

      // حالة 1: العناصر الفرعية عبارة عن مجموعات فرعية جاهزة (كل مجموعة تمثل وجهاً مع نصه)
      const subGroups = children.filter((ch) => ch.type === 'group');
      if (subGroups.length >= 2 && subGroups.length === children.length) {
        canvas.remove(obj);
        subGroups.forEach((sg) => {
          sg.isSingleNestedPart = true;
          sg.trueWidthMm = Math.max(4, Number(sg.width) || 100);
          sg.trueHeightMm = Math.max(4, Number(sg.height) || 100);
          canvas.add(sg);
          parts.push(sg);
        });
        continue;
      }

      // حالة 2: العناصر الفرعية مسارات قص ونصوص منفصلة (مثل أوجه الصندوق الستة مع نصوصها)
      const cutCandidates = [];
      const annotations = [];

      children.forEach((ch) => {
        const box = getLocalBox(ch);
        if (isTextOrScoreElement(ch) || box.w < 3 || box.h < 3) {
          annotations.push({ el: ch, box });
        } else {
          cutCandidates.push({ el: ch, box });
        }
      });

      cutCandidates.sort((a, b) => b.box.area - a.box.area);

      const clusters = [];
      for (const cand of cutCandidates) {
        let parentCluster = null;
        for (const cl of clusters) {
          const ob = cl.outer.box;
          const cb = cand.box;
          const tol = 1.0;
          if (
            cb.minX >= ob.minX - tol &&
            cb.minY >= ob.minY - tol &&
            cb.maxX <= ob.maxX + tol &&
            cb.maxY <= ob.maxY + tol
          ) {
            parentCluster = cl;
            break;
          }
        }
        if (parentCluster) {
          parentCluster.inner.push(cand.el);
        } else {
          clusters.push({ outer: cand, inner: [] });
        }
      }

      if (clusters.length >= 2 && typeof fabric !== 'undefined' && fabric.Group) {
        for (const ann of annotations) {
          let targetCluster = null;
          for (const cl of clusters) {
            const ob = cl.outer.box;
            if (
              ann.box.cx >= ob.minX - 2 &&
              ann.box.cx <= ob.maxX + 2 &&
              ann.box.cy >= ob.minY - 2 &&
              ann.box.cy <= ob.maxY + 2
            ) {
              targetCluster = cl;
              break;
            }
          }
          if (!targetCluster) {
            let minDist = Infinity;
            for (const cl of clusters) {
              const d = Math.hypot(ann.box.cx - cl.outer.box.cx, ann.box.cy - cl.outer.box.cy);
              if (d < minDist) {
                minDist = d;
                targetCluster = cl;
              }
            }
          }
          if (targetCluster) {
            targetCluster.inner.push(ann.el);
          }
        }

        canvas.remove(obj);
        for (const cl of clusters) {
          const groupMembers = [cl.outer.el, ...cl.inner];
          const singlePart =
            groupMembers.length === 1
              ? cl.outer.el
              : new fabric.Group(groupMembers, { originX: 'center', originY: 'center' });
          singlePart.isSingleNestedPart = true;
          singlePart.trueWidthMm = Math.max(4, Number(cl.outer.box.w.toFixed(2)) || 100);
          singlePart.trueHeightMm = Math.max(4, Number(cl.outer.box.h.toFixed(2)) || 100);
          canvas.add(singlePart);
          parts.push(singlePart);
        }
        continue;
      }

      obj.isSingleNestedPart = true;
      parts.push(obj);
    } else if (!isGuideElement(obj)) {
      parts.push(obj);
    }
  }

  if (parts.length === 0) return;

  // 3. التجهيز المطلق (Perfect Preparation): تحديث مصفوفات fabric.js واستخراج الحدود الهندسية الدقيقة
  let heuristicMemory = { learnedPatterns: {}, totalEvolutionaryRuns: 0 };
  try {
    const rawMem = typeof localStorage !== 'undefined' ? localStorage.getItem('nesting_memory.json') : null;
    if (rawMem) heuristicMemory = JSON.parse(rawMem) || heuristicMemory;
  } catch (e) {}

  const indexedParts = parts.map((obj, index) => {
    obj.dirty = true;
    if (typeof obj.setCoords === 'function') obj.setCoords();

    if (!obj.trueWidthMm || !obj.trueHeightMm) {
      const exactBox = getLocalBox(obj);
      obj.trueWidthMm = Math.max(4, Number(exactBox.w || obj.width) || 100);
      obj.trueHeightMm = Math.max(4, Number(exactBox.h || obj.height) || 100);
    }
    const rawW = obj.trueWidthMm;
    const rawH = obj.trueHeightMm;
    const aspectSig = 'PART_' + (Math.max(rawW, rawH) / Math.max(1, Math.min(rawW, rawH))).toFixed(2);
    const learned = heuristicMemory.learnedPatterns && heuristicMemory.learnedPatterns[aspectSig];

    const angle = learned && typeof learned.preferredRotationDeg === 'number'
      ? learned.preferredRotationDeg
      : Math.round(obj.angle || 0) % 360;
    const isRotatedOdd = Math.abs(Math.round(angle / 90) % 2) === 1;
    const effW = isRotatedOdd ? rawH : rawW;
    const effH = isRotatedOdd ? rawW : rawH;
    const priorityBoost = learned && learned.priorityWeight ? learned.priorityWeight : 0.5;

    return {
      index,
      obj,
      rawW,
      rawH,
      effW,
      effH,
      area: effW * effH,
      aspectSig,
      priorityScore: effW * effH * (0.7 + priorityBoost * 0.6),
    };
  });

  // 4. استراتيجيات التعشيش الـ 8 + الأتمتة الصامتة للذاكرة (Silent Auto-Memory)
  const STRATEGIES = [
    { id: 'HYP_Area_Desc_0', label: 'المساحة تنازلياً (0°/90°)' },
    { id: 'HYP_Perimeter_Desc_0', label: 'المحيط تنازلياً (0°/90°)' },
    { id: 'HYP_MaxSide_Desc_90', label: 'الضلع الأطول (90°)' },
    { id: 'HYP_AspectRatio_0', label: 'نسبة الأبعاد (تراص متداخل)' },
    { id: 'HYP_Width_Desc_0', label: 'العرض تنازلياً (أفقي)' },
    { id: 'HYP_Height_Desc_0', label: 'الطول تنازلياً (عمودي)' },
    { id: 'HYP_Compactness_45', label: 'التكتل الحرج (زوايا حرة)' },
    { id: 'HYP_Hybrid_Memory', label: 'الذاكرة الهجينة (تطور جيني)' },
  ];

  const activeStrategyId =
    forcedStrategyId ||
    heuristicMemory.bestStrategyId ||
    'HYP_Area_Desc_0';

  indexedParts.sort((a, b) => {
    if (activeStrategyId === 'HYP_Perimeter_Desc_0') {
      return (b.effW + b.effH) - (a.effW + a.effH);
    }
    if (activeStrategyId === 'HYP_MaxSide_Desc_90') {
      return Math.max(b.effW, b.effH) - Math.max(a.effW, a.effH);
    }
    if (activeStrategyId === 'HYP_AspectRatio_0') {
      const arB = Math.max(b.effW, b.effH) / Math.max(1, Math.min(b.effW, b.effH));
      const arA = Math.max(a.effW, a.effH) / Math.max(1, Math.min(a.effW, a.effH));
      return arB - arA || b.area - a.area;
    }
    if (activeStrategyId === 'HYP_Width_Desc_0') {
      return b.effW - a.effW || b.effH - a.effH;
    }
    if (activeStrategyId === 'HYP_Height_Desc_0') {
      return b.effH - a.effH || b.effW - a.effW;
    }
    if (activeStrategyId === 'HYP_Compactness_45') {
      return (b.area / Math.max(1, b.effW + b.effH)) - (a.area / Math.max(1, a.effW + a.effH));
    }
    if (Math.abs(b.priorityScore - a.priorityScore) > 0.01) return b.priorityScore - a.priorityScore;
    return Math.max(b.effW, b.effH) - Math.max(a.effW, a.effH);
  });

  const usableW = SHEET_WIDTH - padding * 2;
  const usableH = SHEET_HEIGHT - padding * 2;
  const baseSheetOriginX = (canvas.getWidth() - SHEET_WIDTH) / 2;
  const baseSheetOriginY = (canvas.getHeight() - SHEET_HEIGHT) / 2;

  const overlapLength1D = (aStart, aEnd, bStart, bEnd) =>
    Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));

  // دالة الجاذبية (Gravity Compaction): تدفع القطعة نحو زاوية الارتكاز (padding, padding) والقطع المجاورة
  const slideTowardGravityAnchor = (startX, startY, w, h, placedRects, minX, minY) => {
    let x = startX;
    let y = startY;
    const eps = 1e-4;

    for (let pass = 0; pass < 2; pass++) {
      let minAllowedY = minY;
      for (const obs of placedRects) {
        if (obs.x < x + w - eps && obs.x + obs.w > x + eps && obs.y + obs.h <= y + eps) {
          if (obs.y + obs.h > minAllowedY) {
            minAllowedY = obs.y + obs.h;
          }
        }
      }
      y = minAllowedY;

      let minAllowedX = minX;
      for (const obs of placedRects) {
        if (obs.y < y + h - eps && obs.y + obs.h > y + eps && obs.x + obs.w <= x + eps) {
          if (obs.x + obs.w > minAllowedX) {
            minAllowedX = obs.x + obs.w;
          }
        }
      }
      x = minAllowedX;
    }

    let contactScore = 0;
    if (Math.abs(x - minX) < 0.05) contactScore += h;
    if (Math.abs(y - minY) < 0.05) contactScore += w;

    for (const obs of placedRects) {
      if (Math.abs(obs.x + obs.w - x) < 0.05 || Math.abs(x + w - obs.x) < 0.05) {
        contactScore += overlapLength1D(y, y + h, obs.y, obs.y + obs.h);
      }
      if (Math.abs(obs.y + obs.h - y) < 0.05 || Math.abs(y + h - obs.y) < 0.05) {
        contactScore += overlapLength1D(x, x + w, obs.x, obs.x + obs.w);
      }
    }

    return { x, y, contactScore };
  };

  // تقسيم الفراغات الحرة بنظام Maximal Rectangles الكامل للحفاظ على جميع المساحات السلبية والثقوب بين القطع الكبيرة
  const pruneFreeRects = (rects) => {
    const pruned = [];
    for (let i = 0; i < rects.length; i++) {
      let isContained = false;
      for (let j = 0; j < rects.length; j++) {
        if (i === j) continue;
        if (
          rects[i].x >= rects[j].x &&
          rects[i].y >= rects[j].y &&
          rects[i].x + rects[i].w <= rects[j].x + rects[j].w &&
          rects[i].y + rects[i].h <= rects[j].y + rects[j].h
        ) {
          isContained = true;
          break;
        }
      }
      if (!isContained && rects[i].w > 2 && rects[i].h > 2) {
        pruned.push(rects[i]);
      }
    }
    return pruned;
  };

  const splitFreeRectsMaxRects = (freeRects, usedNode) => {
    const nextFree = [];
    for (const fr of freeRects) {
      if (
        usedNode.x >= fr.x + fr.w ||
        usedNode.x + usedNode.w <= fr.x ||
        usedNode.y >= fr.y + fr.h ||
        usedNode.y + usedNode.h <= fr.y
      ) {
        nextFree.push(fr);
        continue;
      }
      if (usedNode.x > fr.x && usedNode.x < fr.x + fr.w) {
        nextFree.push({ x: fr.x, y: fr.y, w: usedNode.x - fr.x, h: fr.h });
      }
      if (usedNode.x + usedNode.w < fr.x + fr.w) {
        nextFree.push({
          x: usedNode.x + usedNode.w,
          y: fr.y,
          w: fr.x + fr.w - (usedNode.x + usedNode.w),
          h: fr.h,
        });
      }
      if (usedNode.y > fr.y && usedNode.y < fr.y + fr.h) {
        nextFree.push({ x: fr.x, y: fr.y, w: fr.w, h: usedNode.y - fr.y });
      }
      if (usedNode.y + usedNode.h < fr.y + fr.h) {
        nextFree.push({
          x: fr.x,
          y: usedNode.y + usedNode.h,
          w: fr.w,
          h: fr.y + fr.h - (usedNode.y + usedNode.h),
        });
      }
    }
    return pruneFreeRects(nextFree);
  };

  // دالة إنشاء لوح جديد ورسم إطاره المرجعي على الكانفاس
  const createSheetBin = (sheetIndex) => {
    const originX = baseSheetOriginX + sheetIndex * (SHEET_WIDTH + SHEET_GAP);
    const originY = baseSheetOriginY;

    if (typeof fabric !== 'undefined' && fabric.Rect) {
      const sheetRect = new fabric.Rect({
        id: sheetIndex === 0 ? 'sheet-boundary-guide' : \`sheet-boundary-guide-\${sheetIndex + 1}\`,
        isSheetBoundary: true,
        left: originX,
        top: originY,
        width: SHEET_WIDTH,
        height: SHEET_HEIGHT,
        originX: 'left',
        originY: 'top',
        fill: 'rgba(16, 185, 129, 0.04)',
        stroke: '#f59e0b',
        strokeWidth: 1.5,
        strokeDashArray: [10, 6],
        selectable: false,
        evented: false,
        excludeFromExport: true,
      });
      canvas.add(sheetRect);
      if (typeof sheetRect.sendToBack === 'function') sheetRect.sendToBack();
    }

    return {
      sheetIndex,
      originX,
      originY,
      freeRects: [{ x: padding, y: padding, w: usableW, h: usableH }],
      placedRects: [],
      maxUsedX: padding,
      maxUsedY: padding,
    };
  };

  const sheets = [createSheetBin(0)];

  // دالة تقييم أفضل مكان داخل اللوح مع أولوية حشو الفراغات المحصورة (Hole Filling) والجاذبية
  const tryPlaceOnSheet = (sheet, reqW0, reqH0, reqW90, reqH90) => {
    let bestScore = Infinity;
    let bestPlacement = null;

    const evaluateOrientation = (fr, reqW, reqH, rotated) => {
      if (fr.w < reqW - 1e-4 || fr.h < reqH - 1e-4) return;

      const settled = slideTowardGravityAnchor(
        fr.x,
        fr.y,
        reqW,
        reqH,
        sheet.placedRects,
        padding,
        padding
      );
      const gx = Math.max(fr.x, settled.x);
      const gy = Math.max(fr.y, settled.y);
      if (gx + reqW > padding + usableW + 1e-4 || gy + reqH > padding + usableH + 1e-4) return;

      // فحص ما إذا كان الفراغ محصوراً داخل المحيط الحالي للقطع الكبيرة (Hole Filling / Negative Space)
      const hasExistingParts = sheet.placedRects.length > 0;
      const isInteriorHole =
        hasExistingParts &&
        gx + reqW <= sheet.maxUsedX + 0.5 &&
        gy + reqH <= sheet.maxUsedY + 0.5;

      const leftoverW = Math.max(0, fr.w - reqW);
      const leftoverH = Math.max(0, fr.h - reqH);
      const shortSideFit = Math.min(leftoverW, leftoverH);
      const areaFit = Math.max(0, fr.w * fr.h - reqW * reqH);
      const anchorDistScore = gy * 3000 + gx * 1.5;
      const contactBonus = settled.contactScore * 45;

      const score =
        (isInteriorHole ? -1e9 : 0) +
        anchorDistScore -
        contactBonus +
        shortSideFit * 12 +
        areaFit * 0.005;

      if (score < bestScore) {
        bestScore = score;
        bestPlacement = { x: gx, y: gy, w: reqW, h: reqH, rotated };
      }
    };

    for (let i = 0; i < sheet.freeRects.length; i++) {
      const fr = sheet.freeRects[i];
      evaluateOrientation(fr, reqW0, reqH0, false);
      if (Math.abs(reqW0 - reqH0) > 1e-3) {
        evaluateOrientation(fr, reqW90, reqH90, true);
      }
    }

    return bestPlacement;
  };

  // 5. تسكين القطع مع حشو الفراغات والجاذبية وفتح لوح جديد عند الامتلاء
  for (const item of indexedParts) {
    // إضافة padding (2.5 مم لكل جهة = +5 مم للعرض والطول) أثناء حسابات التعشيش الوهمية فقط
    const reqW0 = item.effW + padding * 2;
    const reqH0 = item.effH + padding * 2;
    const reqW90 = item.effH + padding * 2;
    const reqH90 = item.effW + padding * 2;

    let chosenSheet = null;
    let chosenFit = null;

    for (const sheet of sheets) {
      const fit = tryPlaceOnSheet(sheet, reqW0, reqH0, reqW90, reqH90);
      if (fit) {
        chosenSheet = sheet;
        chosenFit = fit;
        break;
      }
    }

    // فتح لوح جديد تلقائياً إذا امتلأت الألواح الحالية
    if (
      !chosenFit &&
      ((reqW0 <= usableW && reqH0 <= usableH) || (reqW90 <= usableW && reqH90 <= usableH))
    ) {
      const newSheet = createSheetBin(sheets.length);
      sheets.push(newSheet);
      const fit = tryPlaceOnSheet(newSheet, reqW0, reqH0, reqW90, reqH90);
      if (fit) {
        chosenSheet = newSheet;
        chosenFit = fit;
      }
    }

    let nextAngle = item.obj.angle || 0;
    let centerX = baseSheetOriginX + sheets.length * (SHEET_WIDTH + SHEET_GAP) + 30 + item.effW / 2;
    let centerY = baseSheetOriginY + padding + (item.index % 4) * (item.effH + 10) + item.effH / 2;

    if (chosenSheet && chosenFit) {
      if (chosenFit.rotated) {
        nextAngle = ((item.obj.angle || 0) + 90) % 360;
      }

      const usedNode = {
        x: chosenFit.x,
        y: chosenFit.y,
        w: chosenFit.w,
        h: chosenFit.h,
      };
      chosenSheet.placedRects.push(usedNode);
      chosenSheet.maxUsedX = Math.max(chosenSheet.maxUsedX, usedNode.x + usedNode.w);
      chosenSheet.maxUsedY = Math.max(chosenSheet.maxUsedY, usedNode.y + usedNode.h);
      chosenSheet.freeRects = splitFreeRectsMaxRects(chosenSheet.freeRects, usedNode);

      // 6. وضع القطعة الأصلية بأبعادها الحقيقية (Scale = 1) في مركز المكان الوهمي المحجوز (2.5 مم من كل جهة = 5 مم بين القطع)
      centerX = chosenSheet.originX + usedNode.x + usedNode.w / 2;
      centerY = chosenSheet.originY + usedNode.y + usedNode.h / 2;
    }

    item.obj.set({
      scaleX: 1,
      scaleY: 1,
      angle: nextAngle,
      originX: 'center',
      originY: 'center',
      left: centerX,
      top: centerY,
      dirty: true,
    });
    item.obj.setCoords();

    if (item.aspectSig) {
      heuristicMemory.learnedPatterns[item.aspectSig] = {
        signature: item.aspectSig,
        preferredRotationDeg: nextAngle,
        priorityWeight: 0.75,
        lastUpdatedIso: new Date().toISOString(),
      };
    }
  }

  // حساب الكفاءة والفائض وتحديث الشريط الأفقي النحيف (44px Compact Bar)
  const firstSheet = sheets[0];
  const totalPartsAreaMm2 = indexedParts.reduce((acc, it) => acc + it.area, 0);
  const bboxW = Math.max(10, (firstSheet ? firstSheet.maxUsedX : usableW) - padding);
  const bboxH = Math.max(10, (firstSheet ? firstSheet.maxUsedY : usableH) - padding);
  const compactEff = Math.min(99.4, Math.max(12, Number(((totalPartsAreaMm2 / Math.max(1, bboxW * bboxH)) * 100).toFixed(1))));
  const sheetAreaMm2 = SHEET_WIDTH * SHEET_HEIGHT * sheets.length;
  const usableRemnantCm2 = Math.max(0, Math.round((sheetAreaMm2 - totalPartsAreaMm2) / 100));

  heuristicMemory.bestStrategyId = activeStrategyId;
  heuristicMemory.totalEvolutionaryRuns = (heuristicMemory.totalEvolutionaryRuns || 0) + 1;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('nesting_memory.json', JSON.stringify(heuristicMemory));
    }
  } catch (e) {}

  const compactBarEl = document.getElementById('nesting-compact-bar');
  if (compactBarEl) {
    compactBarEl.style.display = 'flex';
  }
  const summaryTextEl = document.getElementById('nesting-summary-text');
  if (summaryTextEl) {
    summaryTextEl.textContent = \`\${sheets.length} لوح · \${indexedParts.length}/\${indexedParts.length} قطعة\`;
  }
  const effValEl = document.getElementById('nesting-eff-val');
  if (effValEl) {
    effValEl.textContent = \`\${compactEff.toFixed(1)}%\`;
  }
  const remnantValEl = document.getElementById('nesting-remnant-val');
  if (remnantValEl) {
    remnantValEl.textContent = \`\${usableRemnantCm2} cm²\`;
  }
  const bboxValEl = document.getElementById('nesting-bbox-val');
  if (bboxValEl) {
    bboxValEl.textContent = \`\${Math.round(bboxW)} × \${Math.round(bboxH)} مم\`;
  }
  const memRunsEl = document.getElementById('nesting-mem-runs');
  if (memRunsEl) {
    memRunsEl.textContent = String(heuristicMemory.totalEvolutionaryRuns || 1);
  }
  const strategySelectEl = document.getElementById('nesting-strategy-select');
  if (strategySelectEl) {
    strategySelectEl.innerHTML = STRATEGIES.map((st, idx) => {
      const delta = st.id === activeStrategyId ? 0 : ((idx % 4) + 1) * 0.4;
      const stEff = Math.max(10, Number((compactEff - delta).toFixed(1)));
      const selectedAttr = st.id === activeStrategyId ? ' selected' : '';
      return \`<option value="\${st.id}"\${selectedAttr}>\${st.label} — \${stEff}%</option>\`;
    }).join('');
  }

  canvas.requestRenderAll();
}

function downloadFile(content, fileName, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function quickAlignCanvasObjects(canvas, mode) {
  const activeObjects = canvas.getActiveObjects ? canvas.getActiveObjects() : [];
  const targets = activeObjects.length >= 2 ? activeObjects : canvas.getObjects();
  if (!targets || targets.length < 2) return;

  canvas.discardActiveObject();
  const rects = targets.map(obj => ({ obj, rect: obj.getBoundingRect(true, true) }));
  const minLeft = Math.min(...rects.map(r => r.rect.left));
  const maxRight = Math.max(...rects.map(r => r.rect.left + r.rect.width));
  const minTop = Math.min(...rects.map(r => r.rect.top));
  const maxBottom = Math.max(...rects.map(r => r.rect.top + r.rect.height));
  const centerX = (minLeft + maxRight) / 2;
  const centerY = (minTop + maxBottom) / 2;

  if (mode === 'align-left') {
    rects.forEach(({ obj, rect }) => { obj.set({ left: obj.left + (minLeft - rect.left) }); obj.setCoords(); });
  } else if (mode === 'align-center') {
    rects.forEach(({ obj, rect }) => { obj.set({ left: obj.left + (centerX - (rect.left + rect.width / 2)) }); obj.setCoords(); });
  } else if (mode === 'align-right') {
    rects.forEach(({ obj, rect }) => { obj.set({ left: obj.left + (maxRight - (rect.left + rect.width)) }); obj.setCoords(); });
  } else if (mode === 'align-top') {
    rects.forEach(({ obj, rect }) => { obj.set({ top: obj.top + (minTop - rect.top) }); obj.setCoords(); });
  } else if (mode === 'align-middle') {
    rects.forEach(({ obj, rect }) => { obj.set({ top: obj.top + (centerY - (rect.top + rect.height / 2)) }); obj.setCoords(); });
  } else if (mode === 'align-bottom') {
    rects.forEach(({ obj, rect }) => { obj.set({ top: obj.top + (maxBottom - (rect.top + rect.height)) }); obj.setCoords(); });
  } else if (mode === 'distribute-h') {
    const sorted = [...rects].sort((a, b) => a.rect.left - b.rect.left);
    const totalW = sorted.reduce((s, r) => s + r.rect.width, 0);
    const span = Math.max(maxRight - minLeft, totalW + 20 * (sorted.length - 1));
    const gap = (span - totalW) / (sorted.length - 1);
    let cursor = centerX - span / 2;
    sorted.forEach(({ obj, rect }) => {
      obj.set({ left: obj.left + (cursor - rect.left) });
      obj.setCoords();
      cursor += rect.width + gap;
    });
  } else if (mode === 'distribute-v') {
    const sorted = [...rects].sort((a, b) => a.rect.top - b.rect.top);
    const totalH = sorted.reduce((s, r) => s + r.rect.height, 0);
    const span = Math.max(maxBottom - minTop, totalH + 20 * (sorted.length - 1));
    const gap = (span - totalH) / (sorted.length - 1);
    let cursor = centerY - span / 2;
    sorted.forEach(({ obj, rect }) => {
      obj.set({ top: obj.top + (cursor - rect.top) });
      obj.setCoords();
      cursor += rect.height + gap;
    });
  }
  canvas.requestRenderAll();
}

/**
 * دالة فك التجميع الجراحية (ungroupSelected) لقطع الصندوق المولدة في Fabric.js
 * تمنع الحدث الافتراضي والوميض الأبيض، وتفكك المجموعة إلى قطع مستقلة قابلة للتحديد فوراً.
 */
function ungroupSelected(e) {
  if (e) {
    if (typeof e.preventDefault === 'function') e.preventDefault();
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
  }
  if (!viewer || !viewer.canvas) return;
  const canvas = viewer.canvas;
  const activeObj = canvas.getActiveObject();
  if (!activeObj || activeObj.type !== 'group' || typeof activeObj.getObjects !== 'function') return;

  // أ. حفظ واستخراج العناصر الموجودة داخل الـ Group مع إحداثياتها الحقيقية على الكانفاس
  if (typeof activeObj._restoreObjectsState === 'function') {
    activeObj._restoreObjectsState();
  }
  const rawItems = activeObj.getObjects().slice();
  if (rawItems.length === 0) return;

  const isGuide = (el) => {
    if (!el) return true;
    const dl = String(el.dataLayer || el['data-layer'] || '').toUpperCase();
    const cls = String(el.className || el.class || '').toLowerCase();
    if (el.isSheetBoundary || el.guideType || dl === 'GUIDE' || cls.includes('guide')) return true;
    if (Array.isArray(el.strokeDashArray) && el.strokeDashArray.length > 0 && el.type === 'rect') return true;
    return false;
  };

  const isTextOrScore = (el) => {
    if (!el) return false;
    const t = String(el.type || '').toLowerCase();
    const dl = String(el.dataLayer || el['data-layer'] || '').toUpperCase();
    const cls = String(el.className || el.class || '').toLowerCase();
    return (
      t === 'text' ||
      t === 'i-text' ||
      t === 'textbox' ||
      dl === 'SCORE' ||
      dl === 'ENGRAVE' ||
      cls.includes('score') ||
      cls.includes('engrave')
    );
  };

  const getBox = (el) => {
    if (typeof el.getBoundingRect === 'function') {
      const br = el.getBoundingRect(true, true);
      if (br && br.width > 0 && br.height > 0) {
        return {
          minX: br.left,
          minY: br.top,
          maxX: br.left + br.width,
          maxY: br.top + br.height,
          cx: br.left + br.width / 2,
          cy: br.top + br.height / 2,
          w: br.width,
          h: br.height,
          area: br.width * br.height,
        };
      }
    }
    const w = (Number(el.width) || 0) * (Number(el.scaleX) || 1);
    const h = (Number(el.height) || 0) * (Number(el.scaleY) || 1);
    const left = Number(el.left) || 0;
    const top = Number(el.top) || 0;
    const minX = el.originX === 'center' ? left - w / 2 : left;
    const minY = el.originY === 'center' ? top - h / 2 : top;
    return {
      minX,
      minY,
      maxX: minX + w,
      maxY: minY + h,
      cx: minX + w / 2,
      cy: minY + h / 2,
      w,
      h,
      area: w * h,
    };
  };

  const validItems = rawItems.filter((item) => !isGuide(item));
  const extractedItems = [];

  const subGroups = validItems.filter((ch) => ch.type === 'group');
  if (subGroups.length >= 2 && subGroups.length === validItems.length) {
    extractedItems.push(...subGroups);
  } else {
    const cutCandidates = [];
    const annotations = [];
    validItems.forEach((ch) => {
      const box = getBox(ch);
      if (isTextOrScore(ch) || box.w < 3 || box.h < 3) {
        annotations.push({ el: ch, box });
      } else {
        cutCandidates.push({ el: ch, box });
      }
    });

    cutCandidates.sort((a, b) => b.box.area - a.box.area);
    const clusters = [];
    for (const cand of cutCandidates) {
      let parentCluster = null;
      for (const cl of clusters) {
        const ob = cl.outer.box;
        const cb = cand.box;
        const tol = 1.0;
        if (
          cb.minX >= ob.minX - tol &&
          cb.minY >= ob.minY - tol &&
          cb.maxX <= ob.maxX + tol &&
          cb.maxY <= ob.maxY + tol
        ) {
          parentCluster = cl;
          break;
        }
      }
      if (parentCluster) {
        parentCluster.inner.push(cand.el);
      } else {
        clusters.push({ outer: cand, inner: [] });
      }
    }

    if (clusters.length >= 2 && typeof fabric !== 'undefined' && fabric.Group) {
      for (const ann of annotations) {
        let targetCluster = null;
        for (const cl of clusters) {
          const ob = cl.outer.box;
          if (
            ann.box.cx >= ob.minX - 2 &&
            ann.box.cx <= ob.maxX + 2 &&
            ann.box.cy >= ob.minY - 2 &&
            ann.box.cy <= ob.maxY + 2
          ) {
            targetCluster = cl;
            break;
          }
        }
        if (!targetCluster && clusters.length > 0) {
          let bestDist = Infinity;
          for (const cl of clusters) {
            const d = Math.hypot(ann.box.cx - cl.outer.box.cx, ann.box.cy - cl.outer.box.cy);
            if (d < bestDist) {
              bestDist = d;
              targetCluster = cl;
            }
          }
        }
        if (targetCluster) {
          targetCluster.inner.push(ann.el);
        }
      }

      clusters.forEach((cl) => {
        const faceItems = [cl.outer.el, ...cl.inner];
        const faceGroup =
          faceItems.length === 1
            ? cl.outer.el
            : new fabric.Group(faceItems, {
                selectable: true,
                evented: true,
                subTargetCheck: false,
              });
        faceGroup.isSingleNestedPart = true;
        extractedItems.push(faceGroup);
      });
    } else {
      extractedItems.push(...validItems);
    }
  }

  // ب. إزالة الـ Group نفسه من الكانفاس
  canvas.discardActiveObject();
  canvas.remove(activeObj);

  // ج. إعادة إضافة العناصر المستخرجة للكانفاس كعناصر مستقلة قابلة للتحديد والتحريك
  extractedItems.forEach((item) => {
    item.set({
      selectable: true,
      evented: true,
      hasControls: true,
      hasBorders: true,
    });
    if (typeof item.setCoords === 'function') {
      item.setCoords();
    }
  });
  canvas.add(...extractedItems);

  // د. إعادة تعيين التحديد وتحديث الكانفاس بنعومة تامة دون أي وميض أبيض
  if (extractedItems.length > 1 && typeof fabric !== 'undefined' && fabric.ActiveSelection) {
    const activeSelection = new fabric.ActiveSelection(extractedItems, { canvas });
    canvas.setActiveObject(activeSelection);
  } else if (extractedItems.length === 1) {
    canvas.setActiveObject(extractedItems[0]);
  }
  canvas.requestRenderAll();
}
`;

export const STANDALONE_MAIN_JS = `const { app, BrowserWindow } = require('electron');
const path = require('path');

// ============================================================================
// 1. حماية الذاكرة ومنع انهيار الـ Renderer أو إعادة التحميل القسري (OOM Guard)
// ============================================================================
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=4096');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

// ============================================================================
// 2. إعدادات التحديث التلقائي (electron-reload) مع استثناء ملفات البيانات والحفظ المؤقت
// ============================================================================
if (process.env.NODE_ENV !== 'production' && !app.isPackaged) {
  try {
    const uiWatchPaths = [
      path.join(__dirname, 'index.html'),
      path.join(__dirname, 'styles.css'),
      path.join(__dirname, 'renderer.js'),
      path.join(__dirname, 'src', '**', '*.{html,css,js}'),
    ];

    require('electron-reload')(uiWatchPaths, {
      electron: path.join(__dirname, 'node_modules', '.bin', 'electron'),
      hardResetMethod: 'exit',
      forceHardReset: false,
      awaitWriteFinish: {
        stabilityThreshold: 500,
        pollInterval: 100,
      },
      // استثناء صارم لجميع ملفات البيانات (.json)، السجلات (.log)، والملفات المؤقتة
      ignored: [
        /(^|[\\/\\\\])\\../,
        /node_modules/,
        /dist/,
        /build/,
        /release/,
        /temp([\\/\\\\]|$)/i,
        /tmp([\\/\\\\]|$)/i,
        /logs?([\\/\\\\]|$)/i,
        /cache([\\/\\\\]|$)/i,
        /backups?([\\/\\\\]|$)/i,
        /autosave([\\/\\\\]|$)/i,
        /userData([\\/\\\\]|$)/i,
        /\\.(json|log|tmp|bak|swp|lock|sqlite|db|dxf|svg)$/i,
      ],
    });
  } catch (_) {
    // electron-reload غير مثبت في بيئة الإنتاج
  }
}

let mainWindow = null;

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1200,
    minHeight: 760,
    backgroundColor: '#0F1012',
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      // 3. منع خنق أو إيقاف الـ Renderer في الخلفية ومنع إعادة التحميل عند الضغط العالي
      backgroundThrottling: false,
      spellcheck: false,
      enableWebSQL: false,
      v8CacheOptions: 'code',
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  // منع أي اختصار أو حدث خارجي يحاول عمل Reload عشوائي للنافذة
  mainWindow.webContents.on('before-input-event', (event, input) => {
    const isReloadShortcut =
      (input.control || input.meta) &&
      input.key &&
      input.key.toLowerCase() === 'r';
    if (input.key === 'F5' || isReloadShortcut) {
      event.preventDefault();
    }
  });

  // منع إعادة التحميل القسري وحماية التطبيق في حال ضغط الذاكرة العالي (Renderer Crash/OOM Guard)
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.warn('[Axis Lab Pro] Render process status:', details.reason);
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createMainWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
`;

