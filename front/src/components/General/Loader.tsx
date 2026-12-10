import type { LoaderProps } from '@/types/components'

export const Loader = ({
  size = 'md',
  fullScreen = false,
  label = 'Cargando',
  className = ''
}: LoaderProps) => {
  const containerClass = [
    'tk-loader',
    `tk-loader--${size}`,
    fullScreen ? 'tk-loader--fullscreen' : '',
    className
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={containerClass} role="status" aria-live="polite" aria-label={label}>
      <span className="tk-loader__ring" aria-hidden="true" />
      <span className={fullScreen ? 'tk-loader__text' : 'sr-only'}>{label}</span>
    </div>
  )
}
