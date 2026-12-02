import React, { useState } from 'react';
import { brand } from '../brand.js';
import { signIn } from '../server-api.js';
import { AppBar } from '../components/AppBar.js';
import { Button } from '../components/Button.js';

/** Shown by the Docker server until the admin password is entered. */
export const SignInScreen: React.FC = () => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      await signIn(password);
      location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <AppBar title={brand.appName} />
      <div className="signin">
        <form
          className="dialog"
          aria-label="Sign in"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <h2 className="dialog__title">Sign In</h2>
          <div className="dialog__body">
            <label className="field">
              <span className="field__label">Password:</span>
              <input
                className="field__input"
                type="password"
                autoFocus
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
              />
            </label>
            {error && (
              <p className="dialog__error" role="alert">
                {error}
              </p>
            )}
          </div>
          <div className="dialog__actions">
            <Button type="submit" disabled={!password || busy}>
              {busy ? 'Signing In…' : 'Sign In'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
