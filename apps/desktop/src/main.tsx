import React from 'react';
import ReactDOM from 'react-dom/client';
import { applyBrandTheme, loadRuntimeImagePack } from './brand.js';
import { loadServerInfo } from './server-api.js';
import { shared } from './stores/shared.js';
import { SignInScreen } from './screens/SignInScreen.js';
import './styles/theme.css';

applyBrandTheme();

async function boot(root: HTMLElement): Promise<void> {
  // Look for an installed device image pack first, so the first paint uses it.
  const [info] = await Promise.all([loadServerInfo(), loadRuntimeImagePack()]);
  const render = (node: React.ReactNode) => ReactDOM.createRoot(root).render(<React.StrictMode>{node}</React.StrictMode>);

  if (info.auth && !info.signedIn) {
    render(<SignInScreen />);
    return;
  }
  // Shared storage must be loaded before the stores (imported with the app) start.
  if (info.shared) await shared.start();
  const { App } = await import('./App.js');
  render(<App />);
}

const rootEl = document.getElementById('root');
if (rootEl) void boot(rootEl);
