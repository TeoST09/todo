import versionInfo from '@/version.json'
import type { VersionProps } from '@/types/components'

export const Version = ({ className = '', prefix = 'v' }: VersionProps) => {
  const numericVersion = `${versionInfo.major}.${versionInfo.minor}.${versionInfo.patch}`
  const displayVersion = `${prefix}${numericVersion}`

  return (
    <span
      className={['tk-version', className].filter(Boolean).join(' ')}
      aria-label={`Versión ${numericVersion}`}
    >
      {displayVersion}
    </span>
  )
}
