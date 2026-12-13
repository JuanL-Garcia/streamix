/** Relaciona etiqueta, campo y mensajes de ayuda o error para mantener su accesibilidad. */
import { useId } from 'react'
import type { ComponentPropsWithRef, ReactNode } from 'react'

export type FormFieldProps = Omit<
  ComponentPropsWithRef<'input'>,
  'children' | 'className' | 'size' | 'type'
> & {
  label: string
  type?: 'text' | 'email' | 'password' | 'tel' | 'url' | 'search'
  error?: string
  hint?: string
  icon?: ReactNode
  trailingAction?: ReactNode
  hideLabel?: boolean
}

export default function FormField({
  id,
  name,
  label,
  type = 'text',
  error,
  hint,
  icon,
  trailingAction,
  hideLabel = false,
  disabled,
  'aria-describedby': externalDescription,
  'aria-invalid': externalInvalid,
  ...inputProps
}: FormFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const hintId = `${inputId}-hint`
  const errorId = `${inputId}-error`

  const describedBy =
    [externalDescription, hint ? hintId : undefined, error ? errorId : undefined]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <div className="min-w-0">
      <label
        htmlFor={inputId}
        className={hideLabel ? 'sr-only' : 'mb-2 block text-sm font-medium text-streamix-muted'}
      >
        {label}
      </label>
      <div
        className={[
          'ui-interactive flex min-h-14 min-w-0 items-center gap-3',
          'rounded-xl border bg-streamix-background px-4',
          'focus-within:ring-2 focus-within:ring-streamix-accent/30',
          error ? 'border-rose-400' : 'border-streamix-border focus-within:border-streamix-accent',
          disabled ? 'opacity-60' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {icon && (
          <span aria-hidden="true" className="shrink-0 text-streamix-muted [&>svg]:size-5">
            {icon}
          </span>
        )}

        <input
          {...inputProps}
          id={inputId}
          name={name}
          type={type}
          disabled={disabled}
          aria-invalid={error ? true : externalInvalid}
          aria-describedby={describedBy}
          className="min-w-0 flex-1 border-0 bg-transparent py-4 text-base text-streamix-text outline-none placeholder:text-streamix-muted disabled:cursor-not-allowed"
        />
        {trailingAction}
      </div>

      {hint && (
        <p id={hintId} className="mt-2 text-xs leading-relaxed text-streamix-muted">
          {hint}
        </p>
      )}

      {error && (
        <p id={errorId} className="mt-2 text-sm leading-relaxed text-rose-300">
          {error}
        </p>
      )}
    </div>
  )
}
