import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OfflineIndicator } from './components/PWAControls.tsx';
import { markSessionCleanShutdown } from './engines/AxisLab_BackupRecovery.ts';
import { APP_MANIFEST } from './config/appManifest.ts';
import '@fortawesome/fontawesome-free/css/all.min.css';
import './index.css';

declare global {
  interface Window {
    __axislabHasUnsavedChanges?: boolean;
    runAxisQA?: () => Promise<import('./qa/AxisLab_QA_Runner.ts').QaReport>;
  }
}

if (typeof window !== 'undefined') {
  window.__axislabHasUnsavedChanges = false;
  window.runAxisQA = async () => {
    const mod = await import('./qa/AxisLab_QA_Runner.ts');
    const report = await mod.runAxisQA();
    console.table(report.results);
    return report;
  };

  // Register Service Worker only in production for full offline capability;
  // in dev, unregister any stale dev SW so outdated Vite hashes never cause a WSOD.
  try {
    if (import.meta.env.PROD) {
      registerSW({
        immediate: true,
        onRegisteredSW() {
          // Offline precache ready
        },
        onRegisterError(err) {
          console.warn('[Axis Lab Pro] SW registration skipped:', err);
        },
      });
    } else if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) reg.unregister();
      }).catch(() => {});
    }
  } catch {
    // Safe fallback if SW API unavailable
  }

  // Warn only when the user actually has unsaved local workspace changes
  window.addEventListener('beforeunload', (e) => {
    markSessionCleanShutdown();
    if (window.__axislabHasUnsavedChanges) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  window.addEventListener('pagehide', () => {
    markSessionCleanShutdown();
  });

  window.addEventListener('error', (e) => {
    console.error('[Axis Lab Pro] Runtime error:', e.message || e.error);
  });

  window.addEventListener('unhandledrejection', (e) => {
    console.error('[Axis Lab Pro] Unhandled promise rejection:', e.reason);
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener(
    'submit',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );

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
}

const rootEl = document.getElementById('root')!;
rootEl.setAttribute('data-app-version', APP_MANIFEST.version);

createRoot(rootEl).render(
  <ErrorBoundary>
    <App />
    <OfflineIndicator />
  </ErrorBoundary>
);
