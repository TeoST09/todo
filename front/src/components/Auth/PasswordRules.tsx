import { FiCheck, FiCircle } from 'react-icons/fi'
import { useTranslate } from '@/store/hooks'
import type { PasswordRulesProps } from '@/types/components'
import { evaluatePasswordStrength } from '@/utils/mixins'

export const PasswordRules = ({ password }: PasswordRulesProps) => {
  const { t } = useTranslate()
  const evaluation = evaluatePasswordStrength(password)

  return (
    <div className="tk-password-rules" aria-live="polite">
      <div className="tk-password-rules__header">
        <span className="tk-password-rules__title">{t('auth.passwordRules.title')}</span>
        <span className="tk-password-rules__meter" aria-hidden="true">
          {evaluation.checks.map((check, index) => (
            <span
              key={check.key}
              className={[
                'tk-password-rules__segment',
                index < evaluation.score ? 'tk-password-rules__segment--filled' : '',
                evaluation.valid ? 'tk-password-rules__segment--valid' : ''
              ]
                .filter(Boolean)
                .join(' ')}
            />
          ))}
        </span>
      </div>

      <ul className="tk-password-rules__list">
        {evaluation.checks.map(item => (
          <li
            key={item.key}
            className={['tk-password-rules__item', item.met ? 'tk-password-rules__item--met' : '']
              .filter(Boolean)
              .join(' ')}
          >
            {item.met ? (
              <FiCheck className="tk-password-rules__icon" aria-hidden="true" />
            ) : (
              <FiCircle className="tk-password-rules__icon" aria-hidden="true" />
            )}
            <span>{t(`auth.passwordRules.${item.key}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
