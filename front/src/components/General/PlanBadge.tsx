import { FiArrowUpRight } from 'react-icons/fi'
import { Badge } from '@/components/General/Badge'
import { useTranslate } from '@/store/hooks'
import type { BadgeTone, PlanBadgeProps } from '@/types/components'
import type { PlanTier } from '@/types/ui'

const planToneMap: Record<PlanTier, BadgeTone> = {
  free: 'neutral',
  standard: 'info',
  premium: 'brand',
  enterprise: 'violet'
}

export const PlanBadge = ({
  tier,
  showUpgradeHint = false,
  onUpgradeClick,
  className = ''
}: PlanBadgeProps) => {
  const { t } = useTranslate()
  const planName = t(`plan.${tier}`)
  const canUpgrade = showUpgradeHint && tier !== 'enterprise'

  return (
    <div className={['tk-plan-badge', className].filter(Boolean).join(' ')}>
      <Badge tone={planToneMap[tier]} size="sm">
        {planName}
      </Badge>

      {canUpgrade && (
        <button
          type="button"
          className="tk-plan-badge__upgrade"
          onClick={onUpgradeClick}
          aria-label={t('plan.upgradeAria', { plan: planName })}
        >
          <span>{t('plan.upgradeHint')}</span>
          <FiArrowUpRight aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
