import React, { useEffect, useState } from 'react';
import { changePassword } from '../server-api.js';
import { Dialog } from './Dialog.js';
import { Button } from './Button.js';

/** Change the admin password. `required` hides Cancel (first sign-in with the default password). */
export const PasswordDialog: React.FC<{ open: boolean; required?: boolean; onClose: () => void }> = ({
  open,
  required,
  onClose,
}) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCurrent('');
    setNext('');
    setRepeat('');
    setError('');
  }, [open]);

  const submit = async () => {
    if (next !== repeat) return setError("The new passwords don't match");
    setBusy(true);
    try {
      await changePassword(current, next);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, value: string, set: (v: string) => void, auto: string, focus = false) => (
    <label className="field">
      <span className="field__label field__label--wide">{label}</span>
      <input
        className="field__input"
        type="password"
        autoFocus={focus}
        autoComplete={auto}
        value={value}
        onChange={(e) => {
          set(e.target.value);
          setError('');
        }}
      />
    </label>
  );

  return (
    <Dialog
      open={open}
      title={required ? 'Choose a New Password' : 'Change Password'}
      onClose={required ? () => {} : onClose}
      onSubmit={() => void submit()}
      actions={
        <>
          {!required && <Button onClick={onClose}>Cancel</Button>}
          <Button type="submit" disabled={busy || !current || !next || !repeat}>
            Save
          </Button>
        </>
      }
    >
      {required && (
        <p className="dialog__note">
          This server still uses the default password. Choose your own; it will be needed on every device.
        </p>
      )}
      {field('Current password:', current, setCurrent, 'current-password', true)}
      {field('New password:', next, setNext, 'new-password')}
      {field('Repeat new password:', repeat, setRepeat, 'new-password')}
      {error && (
        <p className="dialog__error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
};
