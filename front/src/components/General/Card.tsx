import type { CardProps } from '@/types/components'

export const Card = ({
  children,
  padding = 'md',
  elevated = false,
  interactive = false,
  className = '',
  ariaLabel
}: CardProps) => {
  const classNames = [
    'tk-card',
    `tk-card--pad-${padding}`,
    elevated ? 'tk-card--elevated' : '',
    interactive ? 'tk-card--interactive' : '',
    className
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <section className={classNames} aria-label={ariaLabel}>
      {children}
    </section>
  )
}
