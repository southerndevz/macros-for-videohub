import React, { useEffect, useRef } from 'react';
import { SearchIcon, CloseIcon } from './Icons.js';

/** Outlined square checkbox; turns orange with an overshooting tick when on. */
export const Checkbox: React.FC<{
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <label className="check">
    {label}
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <svg className="check__box" viewBox="0 0 22 22" fill="none" stroke="currentColor" aria-hidden="true">
      <rect x="2" y="2" width="18" height="18" rx="4" strokeWidth="2.2" />
      <path className="check__tick" d="M6 11l4 4.5L21 1.5" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </label>
);

/** Search icon that grows into the orange pill field, and shrinks back when closed. */
export const SearchField: React.FC<{
  open: boolean;
  value: string;
  onChange: (value: string) => void;
  onOpen: () => void;
  onClose: () => void;
  label: string;
}> = ({ open, value, onChange, onOpen, onClose, label }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) ref.current?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div className={`search${open ? ' search--open' : ''}`}>
      <button
        type="button"
        className="search__icon"
        aria-label={label}
        aria-expanded={open}
        tabIndex={open ? -1 : 0}
        onClick={open ? () => ref.current?.focus() : onOpen}
      >
        <SearchIcon />
      </button>
      <input
        ref={ref}
        type="text"
        inputMode="search"
        aria-label={label}
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (open && !value) onClose();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      />
      <button
        type="button"
        className="search__clear"
        aria-label="Clear search"
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
    </div>
  );
};
