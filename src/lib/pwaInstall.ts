import { useState, useEffect } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let capturedPrompt: BeforeInstallPromptEvent | null = null;
let initialized = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia = window.matchMedia?.('(display-mode: standalone)')?.matches;
  const iosStandalone = (window.navigator as any)?.standalone === true;
  const androidRef = document.referrer?.startsWith('android-app://');
  return Boolean(standaloneMedia || iosStandalone || androidRef);
}

export function detectMobilePlatform() {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isAndroid: false, isInAppBrowser: false };
  }
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser = /FBAN|FBAV|Instagram|WhatsApp|Line|Snapchat|wv\)/i.test(ua);
  return { isIOS, isAndroid, isInAppBrowser };
}

export function initPwaInstallCapture() {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturedPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    capturedPrompt = null;
    notifyListeners();
  });
}

export async function triggerNativePwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!capturedPrompt) return 'unavailable';
  try {
    await capturedPrompt.prompt();
    const choice = await capturedPrompt.userChoice;
    if (choice?.outcome === 'accepted') {
      capturedPrompt = null;
      notifyListeners();
      return 'accepted';
    }
    return 'dismissed';
  } catch (err) {
    console.warn('PWA install trigger error:', err);
    return 'unavailable';
  }
}

export function usePwaInstall() {
  const [, setTick] = useState(0);
  const [isInstalled, setIsInstalled] = useState(() => isStandalonePwa());

  useEffect(() => {
    initPwaInstallCapture();
    const update = () => {
      setIsInstalled(isStandalonePwa());
      setTick((t) => t + 1);
    };
    listeners.add(update);

    const media = window.matchMedia?.('(display-mode: standalone)');
    const onMediaChange = () => update();
    media?.addEventListener?.('change', onMediaChange);

    return () => {
      listeners.delete(update);
      media?.removeEventListener?.('change', onMediaChange);
    };
  }, []);

  const platform = detectMobilePlatform();

  return {
    canNativePrompt: Boolean(capturedPrompt),
    isInstalled,
    isIOS: platform.isIOS,
    isAndroid: platform.isAndroid,
    isInAppBrowser: platform.isInAppBrowser,
    promptInstall: triggerNativePwaInstall
  };
}

/**
 * Mobile-friendly share helper using native OS Web Share API with WhatsApp/Clipboard fallback.
 */
export async function shareContentMobile(payload: {
  title: string;
  text: string;
  url?: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        ...(payload.url ? { url: payload.url } : {})
      });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'failed';
    }
  }

  // Fallback: copy to clipboard cleanly
  const combined = payload.url ? `${payload.text}\n${payload.url}` : payload.text;
  try {
    await navigator.clipboard.writeText(combined);
    return 'copied';
  } catch {
    return 'failed';
  }
}
