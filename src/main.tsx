import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { registerSW } from 'virtual:pwa-register'
import { initPwaInstallCapture } from './lib/pwaInstall'

// Capture beforeinstallprompt immediately so mobile users can install from Login or anywhere in the app
initPwaInstallCapture();

// Register PWA Service Worker for true offline capability & seamless background updates
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    console.log('[PWA] New update available, applying immediately...');
    updateSW(true);
  },
  onOfflineReady() {
    console.log('[PWA] MartGPT PWA is ready for offline use.');
  },
  onRegisteredSW(_swUrl, r) {
    if (r) {
      r.update().catch(() => {});
      setInterval(() => r.update().catch(() => {}), 60 * 1000);
    }
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

