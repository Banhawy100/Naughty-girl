import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {PWAWidgets} from './PWAWidgets.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <PWAWidgets />
  </>
);

// Register Service Worker in production builds only (safe for Vite dev & Vercel deploys)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        // Warm cache with currently loaded same-origin Vite hashed bundles & assets
        const warmCache = (worker: ServiceWorker | null) => {
          if (!worker) return;
          const urls = new Set<string>();
          urls.add(window.location.href);
          document.querySelectorAll('script[src], link[href]').forEach((el) => {
            const raw = el.getAttribute('src') || el.getAttribute('href');
            if (raw) urls.add(raw);
          });
          if (typeof performance !== 'undefined' && performance.getEntriesByType) {
            performance.getEntriesByType('resource').forEach((entry) => {
              if (entry.name) urls.add(entry.name);
            });
          }
          worker.postMessage({ type: 'CACHE_URLS', urls: Array.from(urls) });
        };

        if (registration.active) {
          warmCache(registration.active);
        } else {
          const pending = registration.installing || registration.waiting;
          pending?.addEventListener('statechange', () => {
            if (pending.state === 'activated') {
              warmCache(pending);
            }
          });
        }

        // Check for updated Vercel deployments automatically
        registration.update().catch(() => {});
      })
      .catch(() => {
        // Ignore registration errors in restricted preview iframes
      });
  });
}
