import { useCallback } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch, RootState } from '@/types/store'
import type { TranslationParams } from '@/types/ui'
import { translate } from '@/utils/i18n'

export const useAppDispatch = useDispatch.withTypes<AppDispatch>()

export const useAppSelector = useSelector.withTypes<RootState>()

export const useTranslate = () => {
  const language = useAppSelector(state => state.ui.language)

  const t = useCallback(
    (key: string, params?: TranslationParams) => translate(language, key, params),
    [language]
  )

  return { language, t }
}
