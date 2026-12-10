import type { EmptyStateProps } from '@/types/components'

export const EmptyState = ({
  icon,
  title,
  description,
  action,
  className = ''
}: EmptyStateProps) => {
  return (
    <div className={['tk-empty-state', className].filter(Boolean).join(' ')}>
      {icon && (
        <div className="tk-empty-state__icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <h3 className="tk-empty-state__title">{title}</h3>
      <p className="tk-empty-state__description">{description}</p>
      {action && <div className="tk-empty-state__action">{action}</div>}
    </div>
  )
}
