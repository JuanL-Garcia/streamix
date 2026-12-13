/** Unifica variantes visuales y atributos de los botones sin perder sus propiedades nativas. */
import type { ComponentPropsWithRef, ReactNode } from 'react'

type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: 'primary' | 'secondary'
  size?: 'sm' | 'md'
  fullWidth?: boolean
  loading?: boolean
  loadingLabel?: string
  endIcon?: ReactNode
}

export default function Button({
  children,
  type = 'button',
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  loadingLabel,
  endIcon,
  disabled,
  className = '',
  ...buttonProps
}: ButtonProps) {
  const isDisabled = disabled || loading

  return (
    <button
      {...buttonProps}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={[
        'ui-interactive inline-flex items-center',
        'justify-center gap-2 rounded-xl border font-semibold',
        size === 'sm'
          ? 'min-h-11 px-3 py-2 text-sm sm:min-h-9 sm:py-1.5'
          : 'min-h-14 px-5 py-3 text-base',
        'text-base font-semibold',
        'focus-visible:outline-2 focus-visible:outline-offset-4',
        'focus-visible:outline-streamix-accent',
        'disabled:cursor-not-allowed disabled:opacity-60',
        fullWidth ? 'w-full' : '',
        variant === 'primary'
          ? 'border-streamix-accent bg-streamix-primary text-white enabled:hover:bg-blue-600'
          : 'border-streamix-border bg-streamix-panel text-streamix-text enabled:hover:border-streamix-accent',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span>{loading ? (loadingLabel ?? children) : children}</span>

      {!loading && endIcon && (
        <span aria-hidden="true" className="shrink-0">
          {endIcon}
        </span>
      )}
    </button>
  )
}
