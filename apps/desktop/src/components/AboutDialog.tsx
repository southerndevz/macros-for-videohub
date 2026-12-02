import React, { useEffect } from 'react';
import { brand } from '../brand.js';
import { CloseIcon } from './Icons.js';

/** About card, opened from the logo on brands that define "about" in brand.json. */
export const AboutDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const about = brand.about;
  if (!open || !about) return null;
  const { version, commit, date } = brand.build;

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="about" role="dialog" aria-modal="true" aria-label={`About ${brand.appName}`}>
        <button type="button" className="about__close" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>

        <div className="about__hero">
          {brand.logo.url && <img className="about__logo" src={brand.logo.url} alt="" draggable={false} />}
          <h2 className="about__name">{brand.appName}</h2>
          <p className="about__version">
            Version {version}
            <span>
              {commit ? `Build ${commit} · ` : ''}
              {date}
            </span>
          </p>
        </div>

        <div className="about__body">
          {about.description && <p className="about__text">{about.description}</p>}

          <dl className="about__facts">
            {about.creator && (
              <>
                <dt>Created by</dt>
                <dd>
                  {about.creator}
                  {about.company && <small>{about.company}</small>}
                </dd>
              </>
            )}
            {about.license && (
              <>
                <dt>License</dt>
                <dd>
                  {about.license.url ? (
                    <a href={about.license.url} target="_blank" rel="noopener noreferrer">
                      {about.license.name}
                    </a>
                  ) : (
                    about.license.name
                  )}
                  {about.license.summary && <small>{about.license.summary}</small>}
                </dd>
              </>
            )}
          </dl>

          {about.links && about.links.length > 0 && (
            <div className="about__links">
              {about.links
                .filter((l) => l.url)
                .map((l) => (
                  <a key={l.label} href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.label}
                  </a>
                ))}
            </div>
          )}
        </div>

        <div className="about__foot">
          {about.copyright && <p>{about.copyright}</p>}
          {about.disclaimer && <p>{about.disclaimer}</p>}
        </div>
      </div>
    </div>
  );
};
