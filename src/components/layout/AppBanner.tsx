'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, Download, Mic, X } from 'lucide-react';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const DISMISS_KEY = 'shotlin-app-banner-dismissed';
const DAY = 86_400_000;

const toBytes = (base64: string) => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
};

async function subscribeToPush() {
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const response = await fetch('/api/push/key');
    if (!response.ok) return false;
    const { key } = (await response.json()) as { key: string };
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
  }
  const saved = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subscription.toJSON()),
  });
  return saved.ok;
}

// Offers to install the CRM as an app and to turn on phone notifications for messages and calls.
export function AppBanner() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [standalone, setStandalone] = useState(true);
  const [ios, setIos] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const [hidden, setHidden] = useState(true);
  const [mic, setMic] = useState<PermissionState | 'unknown'>('granted');

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setStandalone(isStandalone);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const supported = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
    setPermission(supported ? Notification.permission : 'unsupported');
    // The microphone is needed for WhatsApp calls and voice notes, so ask for it early.
    void navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((status) => {
        setMic(status.state);
        status.onchange = () => setMic(status.state);
      })
      .catch(() => setMic('unknown'));
    const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) ?? 0);
    setHidden(Date.now() - dismissedAt < 14 * DAY);
    // Already allowed earlier: make sure this device stays registered for alerts.
    if (supported && Notification.permission === 'granted') void subscribeToPush().catch(() => undefined);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setStandalone(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setHidden(true);
  }, []);

  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice.catch(() => undefined);
    setInstallEvent(null);
  };

  const enableAlerts = async () => {
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') await subscribeToPush().catch(() => undefined);
    else dismiss();
  };

  const allowMic = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setMic('granted');
    } catch {
      setMic('denied');
    }
  };

  if (mic === 'prompt' && !hidden) {
    return (
      <div className="app-banner" role="region" aria-label="Allow the microphone">
        <Mic size={20} aria-hidden="true" />
        <span>Allow the microphone for WhatsApp calls and voice notes.</span>
        <button type="button" onClick={() => void allowMic()}>Allow</button>
        <button type="button" className="app-banner-x" onClick={dismiss} aria-label="Not now"><X size={18} /></button>
      </div>
    );
  }
  if (mic === 'denied' && !hidden) {
    return (
      <div className="app-banner" role="region" aria-label="Microphone blocked">
        <Mic size={20} aria-hidden="true" />
        <span>The microphone is blocked. Click the lock icon next to the address bar, set Microphone to Allow, then reload.</span>
        <button type="button" className="app-banner-x" onClick={dismiss} aria-label="Close"><X size={18} /></button>
      </div>
    );
  }

  if (hidden) return null;

  if (!standalone && installEvent) {
    return (
      <div className="app-banner" role="region" aria-label="Install the app">
        <Download size={20} aria-hidden="true" />
        <span>Install Shotlin CRM as an app on this device.</span>
        <button type="button" onClick={() => void install()}>Install</button>
        <button type="button" className="app-banner-x" onClick={dismiss} aria-label="Not now"><X size={18} /></button>
      </div>
    );
  }
  if (!standalone && ios) {
    return (
      <div className="app-banner" role="region" aria-label="Install the app">
        <Download size={20} aria-hidden="true" />
        <span>To install: tap Share, then “Add to Home Screen”.</span>
        <button type="button" className="app-banner-x" onClick={dismiss} aria-label="Close"><X size={18} /></button>
      </div>
    );
  }
  if (permission === 'default' && (standalone || !installEvent)) {
    return (
      <div className="app-banner" role="region" aria-label="Turn on alerts">
        <Bell size={20} aria-hidden="true" />
        <span>Get alerts for new messages and incoming calls.</span>
        <button type="button" onClick={() => void enableAlerts()}>Turn on</button>
        <button type="button" className="app-banner-x" onClick={dismiss} aria-label="Not now"><X size={18} /></button>
      </div>
    );
  }
  return null;
}
