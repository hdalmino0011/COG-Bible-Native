import { useEffect, useState, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PWAEnvironment {
  isStandalone: boolean;
  isCapacitorNative: boolean;
  isInstalledApp: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isInAppBrowser: boolean;
  isNonSafariIOS: boolean;
  isInstallable: boolean;
  isOnline: boolean;
  installPrompt: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mqStandalone =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches);
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return mqStandalone || iosStandalone;
}

function detectDeviceFlags() {
  if (typeof navigator === 'undefined') {
    return {
      isIOS: false,
      isAndroid: false,
      isInAppBrowser: false,
      isNonSafariIOS: false
    };
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  // Detect iPhone, iPad, iPod, and iPadOS desktop-mode Safari
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1);

  const isAndroid = /Android/i.test(ua);

  // Detect social/messaging in-app webviews (Messenger, Facebook, Instagram, Viber, TikTok, Line)
  const isInAppBrowser =
    /FBAN|FBAV|FB_IAB|Instagram|Line\/|Viber|MicroMessenger|Musical_ly|BytedanceWebview|TikTok/i.test(
      ua
    );

  // On iOS, Chrome (CriOS), Firefox (FxiOS), Edge (EdgiOS), Opera (OPiOS), Brave, DuckDuckGo
  const isNonSafariIOS =
    isIOS &&
    !isInAppBrowser &&
    /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\//i.test(ua);

  return {
    isIOS,
    isAndroid,
    isInAppBrowser,
    isNonSafariIOS
  };
}

/**
 * Unified PWA & native runtime environment hook for iOS Safari, Android Chrome,
 * Desktop browsers, and Capacitor native shells.
 */
export function usePWAInstall(): PWAEnvironment {
  const isCapacitorNative = Capacitor.isNativePlatform();
  const initialFlags = detectDeviceFlags();

  const [isStandalone, setIsStandalone] = useState<boolean>(detectStandalone);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const updateStandalone = () => setIsStandalone(detectStandalone());

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;

    if (mq) {
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', updateStandalone);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(updateStandalone);
      }
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      if (mq) {
        if (typeof mq.removeEventListener === 'function') {
          mq.removeEventListener('change', updateStandalone);
        } else if (typeof mq.removeListener === 'function') {
          mq.removeListener(updateStandalone);
        }
      }
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const installPrompt = useCallback(async () => {
    if (!deferredPrompt) return 'unavailable' as const;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
        return 'accepted' as const;
      }
      return 'dismissed' as const;
    } catch {
      return 'unavailable' as const;
    }
  }, [deferredPrompt]);

  return {
    isStandalone,
    isCapacitorNative,
    isInstalledApp: isCapacitorNative || isStandalone,
    isIOS: initialFlags.isIOS,
    isAndroid: initialFlags.isAndroid,
    isInAppBrowser: initialFlags.isInAppBrowser,
    isNonSafariIOS: initialFlags.isNonSafariIOS,
    isInstallable: Boolean(deferredPrompt),
    isOnline,
    installPrompt
  };
}
