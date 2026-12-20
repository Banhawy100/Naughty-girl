import React, { useEffect, useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAWidgets: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
  };

  return (
    <>
      {/* Subtle Offline Mode Indicator (shown only when disconnected) */}
      {!isOnline && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1.5 rounded-lg border-2 border-[#111827] bg-[#f59e0b] px-3 py-1 text-xs font-black text-[#111827] shadow-[0_3px_0_rgba(0,0,0,0.45)] whitespace-nowrap"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Offline Mode — Local Save Active</span>
        </div>
      )}

      {/* Discreet In-App Install Prompt (hidden in standalone mode or after dismiss) */}
      {!isInstalled && !dismissed && (deferredPrompt || isIOS) && (
        <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1 rounded-xl border-2 border-[#111827] bg-[#f7f1de]/95 pl-2.5 pr-1 py-1 text-[#111827] shadow-[0_3px_0_rgba(0,0,0,0.45)]">
          <button
            onClick={deferredPrompt ? handleInstall : () => setShowIOSGuide(true)}
            className="flex items-center gap-1.5 text-xs font-black cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-[#0e7490] shrink-0" />
            <span>Install App</span>
          </button>
          <button
            onClick={() => setDismissed(true)}
            aria-label="Dismiss install prompt"
            className="flex h-6 w-6 items-center justify-center rounded-lg hover:bg-black/10 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* iOS Safari Guided Install Instructions */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xs rounded-2xl border-[3px] border-[#111827] bg-[#f7f1de] p-5 text-[#111827] shadow-[6px_8px_0_rgba(0,0,0,0.5)]">
            <h3 className="text-lg font-black">Install on iPhone / iPad</h3>
            <p className="mt-2 text-sm font-bold text-[#44403c] leading-relaxed">
              1. Tap the <strong>Share</strong> button in Safari.
              <br />
              2. Choose <strong>Add to Home Screen</strong>.
            </p>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-xl border-2 border-[#111827] bg-[#facc15] py-2 text-sm font-black shadow-[0_3px_0_#111827] cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
