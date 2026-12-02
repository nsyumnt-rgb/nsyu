import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installStaleBuildRecovery } from './utils/staleBuild'
import { installVersionCheck } from './utils/versionCheck'

// After a deploy, an open tab reloads once instead of showing "Failed to fetch module".
installStaleBuildRecovery()
// While a tab stays open, offer a refresh when a newer version is deployed.
installVersionCheck()

// Register Service Worker for PWA
if ('serviceWorker' in navigator && !window.location.hostname.includes('localhost')) {
  window.addEventListener('load', () => {
    // updateViaCache 'none': always fetch sw.js fresh, so a new worker is found right away
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(
      (reg) => {
        console.log('PWA ServiceWorker active:', reg.scope);
      },
      (err) => {
        console.debug('ServiceWorker skipped:', err);
      }
    );
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
