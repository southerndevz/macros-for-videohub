import React, { useEffect, useState } from 'react';
import { brand } from '../brand.js';
import { AboutDialog } from './AboutDialog.js';

// The desktop app has a native Help > About menu instead of the logo shortcut.
const inDesktopApp = typeof navigator !== 'undefined' && navigator.userAgent.includes(' Electron/');

/** Top band: light-weight title on the left, the brand's logo on the right. */
export const AppBar: React.FC<{ title: string }> = ({ title }) => {
  const [aboutOpen, setAboutOpen] = useState(false);

  useEffect(() => {
    const open = () => setAboutOpen(true);
    window.addEventListener('mfv:about', open);
    return () => window.removeEventListener('mfv:about', open);
  }, []);

  const logo = brand.logo.url ? (
    <img
      className="appbar__logo"
      src={brand.logo.url}
      alt={brand.logo.alt}
      draggable={false}
      style={brand.logo.blend ? { mixBlendMode: brand.logo.blend as 'lighten' } : undefined}
    />
  ) : (
    <span className="appbar__wordmark">{brand.appName}</span>
  );

  return (
    <header className="appbar">
      <h1 className="appbar__title">{title}</h1>
      {brand.about && !inDesktopApp ? (
        // Unannounced on purpose: the logo quietly opens the About card.
        <button type="button" className="appbar__logobtn" aria-label={`About ${brand.appName}`} onClick={() => setAboutOpen(true)}>
          {logo}
        </button>
      ) : (
        logo
      )}
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </header>
  );
};
