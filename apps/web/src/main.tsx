import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { AppProviders } from './app/providers.tsx';
import { router } from './app/router.tsx';
import { watchInstallPrompt } from './pwa/install.ts';
// Self-hosted variable fonts: Inter for text, Unbounded for display.
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/unbounded/wght.css';
import './styles/theme.css';

// The browser's offer to install the site can come at any moment, so listen from the start.
watchInstallPrompt();

// The rest of the app-like behaviour (the service worker, the offline and new-version
// notices) is fetched once the page has loaded, so it costs the first paint nothing.
function startPwa(): void {
  void import('./pwa/start.ts').then(({ startPwa: start }) => {
    start({ open: (link) => void router.navigate(link) });
  });
}
if (document.readyState === 'complete') startPwa();
else window.addEventListener('load', startPwa, { once: true });

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Missing #root element in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
