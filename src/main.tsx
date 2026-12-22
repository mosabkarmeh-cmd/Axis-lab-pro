import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// 0. تجميد التحديث (BeforeUnload Trap) وإيقاف أي أخطاء صامتة تسبب إعادة تحميل الصفحة
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', function (e) {
    e.preventDefault();
    e.returnValue = ''; // يظهر رسالة تحذيرية تمنع الرفريش العشوائي
  });

  window.addEventListener(
    'error',
    function (e) {
      e.preventDefault();
      console.warn('[Axis Lab Pro Shield] Caught runtime error:', e.message || e.error);
      return true;
    },
    true
  );

  window.addEventListener(
    'unhandledrejection',
    function (e) {
      e.preventDefault();
      console.warn('[Axis Lab Pro Shield] Caught unhandled rejection:', e.reason);
    },
    true
  );
}

// Global Anti-Refresh & Form Submission Protection (Axis Lab Pro)
(function installGlobalAntiRefreshGuard() {
  if (typeof document === 'undefined') return;

  // 1. منع الإرسال العام لأي نموذج (Form Submit) نهائياً
  document.addEventListener(
    'submit',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );

  // 2. تحييد جميع الأزرار ديناميكياً وإجبارها على type="button"
  const enforceButtonTypes = (root: ParentNode = document) => {
    root.querySelectorAll('button:not([type])').forEach((btn) => {
      btn.setAttribute('type', 'button');
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => enforceButtonTypes(document));
  } else {
    enforceButtonTypes(document);
  }

  if (typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => enforceButtonTypes(document));
    const attachObserver = () => {
      if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
      }
    };
    if (document.body) attachObserver();
    else document.addEventListener('DOMContentLoaded', attachObserver);
  }

  // 3. منع تحديث الصفحة عند ضغط Enter داخل حقول الإدخال (input) مع السماح بالأسطر الجديدة في textarea
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter') {
        const target = e.target as HTMLElement | null;
        if (target && target.tagName === 'INPUT') {
          e.preventDefault();
        }
      }
    },
    true
  );
})();

createRoot(document.getElementById('root')!).render(<App />);
