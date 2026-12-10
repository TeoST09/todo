import type { BadgeProps } from '@/types/components'

export const Badge = ({ children, tone = 'neutral', size = 'md', className = '' }: BadgeProps) => {
  const classNames = ['tk-badge', `tk-badge--${tone}`, `tk-badge--${size}`, className]
    .filter(Boolean)
    .join(' ')

  return <span className={classNames}>{children}</span>
}
