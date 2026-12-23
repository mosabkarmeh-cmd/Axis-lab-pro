import React, { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="تثبيت Axis Lab Pro كتطبيق سطح مكتب يعمل دون إنترنت"
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#D98A54]/15 hover:bg-[#D98A54]/25 border border-[#D98A54]/50 text-[#F3A87A] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <i className="fa-solid fa-download text-[10px]" aria-hidden="true" />
        <span>تثبيت التطبيق</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="خطوات تثبيت التطبيق على iPhone / iPad"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#141B26] hover:bg-[#1B2433] border border-[#2B374B] text-[#E2E8F0] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <i className="fa-solid fa-mobile-screen-button text-[10px] text-[#D98A54]" aria-hidden="true" />
          <span>تثبيت</span>
        </button>

        {showIOSGuide && (
          <div
            dir="rtl"
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-label="إرشادات التثبيت على iOS"
          >
            <div className="w-full max-w-sm rounded-xl bg-[#0E131B] border border-[#212C3D] p-5 space-y-3 text-right shadow-2xl">
              <h3 className="text-sm font-bold text-[#F1F5F9]">تثبيت Axis Lab Pro على iPhone / iPad</h3>
              <p className="text-xs text-[#9BA8BC] leading-relaxed">
                1. اضغط على زر <strong className="text-[#F1F5F9]">المشاركة (Share)</strong> في شريط Safari.
                <br />
                2. مرّر للأسفل واختر <strong className="text-[#F1F5F9]">إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-lg bg-[#D98A54] hover:bg-[#E39A67] text-[#070A0F] py-2 text-xs font-bold cursor-pointer transition-colors"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[95] flex items-center gap-2 rounded-lg bg-[#1A150E]/95 border border-[#D98A54]/60 px-3 py-1.5 text-[11px] font-medium text-[#F3A87A] shadow-xl backdrop-blur-sm"
    >
      <span className="h-2 w-2 rounded-full bg-[#D98A54] animate-pulse shrink-0" aria-hidden="true" />
      <span>وضع عدم الاتصال — يعمل التطبيق بالنسخة والبيانات المحلية</span>
    </div>
  );
};
