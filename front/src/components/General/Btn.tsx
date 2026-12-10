import { forwardRef } from 'react'
import type { BtnProps } from '@/types/components'

export const Btn = forwardRef<HTMLButtonElement, BtnProps>(
  (
    {
      children,
      variant = 'primary',
      size = 'md',
      loading = false,
      fullWidth = false,
      leftIcon,
      rightIcon,
      disabled,
      className = '',
      type = 'button',
      ...restProps
    },
    ref
  ) => {
    const isDisabled = Boolean(disabled || loading)
    const classNames = [
      'tk-btn',
      `tk-btn--${variant}`,
      `tk-btn--${size}`,
      fullWidth ? 'tk-btn--full' : '',
      loading ? 'tk-btn--loading' : '',
      className
    ]
      .filter(Boolean)
      .join(' ')

    return (
      <button
        ref={ref}
        type={type}
        className={classNames}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        {...restProps}
      >
        {loading ? (
          <span className="tk-btn__spinner" aria-hidden="true" />
        ) : (
          leftIcon && (
            <span className="tk-btn__icon" aria-hidden="true">
              {leftIcon}
            </span>
          )
        )}
        <span className="tk-btn__label">{children}</span>
        {!loading && rightIcon && (
          <span className="tk-btn__icon" aria-hidden="true">
            {rightIcon}
          </span>
        )}
      </button>
    )
  }
)

Btn.displayName = 'Btn'
