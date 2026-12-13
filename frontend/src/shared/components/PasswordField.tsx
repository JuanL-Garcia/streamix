/** Permite mostrar u ocultar la contraseña sin alterar el valor del formulario. */
import { useState } from 'react'
import FormField from './FormField'
import type { FormFieldProps } from './FormField'

type PasswordFieldProps = Omit<FormFieldProps, 'type' | 'icon' | 'trailingAction'> & {
  showLabel: string
  hideLabelText: string
}

export default function PasswordField({
  name,
  showLabel,
  hideLabelText,
  disabled,
  ...fieldProps
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)

  return (
    <FormField
      {...fieldProps}
      name={name}
      disabled={disabled}
      type={visible ? 'text' : 'password'}
      icon={
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="5" y="10" width="14" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 01 8 0v3M12 14v3" />
        </svg>
      }

      trailingAction={
        <button
          type="button"
          disabled={disabled}
          aria-label={visible ? hideLabelText : showLabel}
          aria-pressed={visible}
          className="ui-interactive grid size-11 shrink-0 place-items-center rounded-lg text-streamix-muted hover:text-streamix-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-streamix-accent disabled:cursor-not-allowed"
          onClick={() => setVisible((current) => !current)}
        >
          <svg
            className="size-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {visible ? (
              <>
                <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
              </>
            ) : (
              <>
                <path d="m3 3 18 18" />
                <path d="M10 5a12 12 0 0 1 12 7 17 17 0 0 1-3 4" />
                <path d="M6 6a18 18 0 0 0-4 6s4 7 10 7a12 12 0 0 0 5-1" />
                <path d="M10 10a3 3 0 0 0 4 4" />
              </>
            )}
          </svg>
        </button>
      }
    />
  )
}
