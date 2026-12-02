import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'danger';
  compact?: boolean;
}

/** Silver push button used in dialogs. */
export const Button: React.FC<ButtonProps> = ({ variant = 'default', compact, className, ...props }) => (
  <button
    type="button"
    className={['btn', variant === 'danger' && 'btn--danger', compact && 'btn--compact', className]
      .filter(Boolean)
      .join(' ')}
    {...props}
  />
);
