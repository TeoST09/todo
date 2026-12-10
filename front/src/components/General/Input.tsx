import { forwardRef, useState } from 'react'
import { FiEye, FiEyeOff } from 'react-icons/fi'
import type { InputProps } from '@/types/components'

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      id,
      label,
      helperText,
      error,
      leftIcon,
      showPasswordToggle = false,
      showPasswordLabel = 'Mostrar contraseña',
      hidePasswordLabel = 'Ocultar contraseña',
      type = 'text',
      className = '',
      required,
      ...restProps
    },
    ref
  ) => {
    const [passwordVisible, setPasswordVisible] = useState(false)

    const isPasswordField = type === 'password'
    const canTogglePassword = isPasswordField && showPasswordToggle
    const resolvedType = canTogglePassword && passwordVisible ? 'text' : type

    const errorId = error ? `${id}-error` : undefined
    const helperId = helperText ? `${id}-helper` : undefined
    const describedBy = [errorId, helperId].filter(Boolean).join(' ') || undefined

    const fieldClass = [
      'tk-field',
      error ? 'tk-field--error' : '',
      leftIcon ? 'tk-field--has-left-icon' : '',
      canTogglePassword ? 'tk-field--has-toggle' : '',
      className
    ]
      .filter(Boolean)
      .join(' ')

    return (
      <div className={fieldClass}>
        <label className="tk-field__label" htmlFor={id}>
          <span>{label}</span>
          {required && (
            <span className="tk-field__required" aria-hidden="true">
              *
            </span>
          )}
        </label>

        <div className="tk-field__control">
          {leftIcon && (
            <span className="tk-field__icon" aria-hidden="true">
              {leftIcon}
            </span>
          )}

          <input
            ref={ref}
            id={id}
            type={resolvedType}
            className="tk-field__input"
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            required={required}
            {...restProps}
          />

          {canTogglePassword && (
            <button
              type="button"
              className="tk-field__toggle"
              onClick={() => setPasswordVisible(prev => !prev)}
              aria-label={passwordVisible ? hidePasswordLabel : showPasswordLabel}
              aria-pressed={passwordVisible}
            >
              {passwordVisible ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
            </button>
          )}
        </div>

        {helperText && !error && (
          <p id={helperId} className="tk-field__helper">
            {helperText}
          </p>
        )}

        {error && (
          <p id={errorId} className="tk-field__error" role="alert">
            {error}
          </p>
        )}
      </div>
    )
  }
)

Input.displayName = 'Input'
