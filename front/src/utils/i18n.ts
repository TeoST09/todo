import enDictionary from '@/resources/json/i18n-en.json'
import esDictionary from '@/resources/json/i18n-es.json'
import type { LanguageCode, TranslationDictionary, TranslationParams } from '@/types/ui'

const dictionaries: Record<LanguageCode, TranslationDictionary> = {
  es: esDictionary as TranslationDictionary,
  en: enDictionary as TranslationDictionary
}

export const supportedLanguages: LanguageCode[] = ['es', 'en']

export const normalizeLanguage = (rawValue?: string | null): LanguageCode => {
  const normalized = (rawValue ?? '').trim().toLowerCase()
  if (normalized.startsWith('en')) {
    return 'en'
  }
  return 'es'
}

export const translate = (
  language: LanguageCode,
  key: string,
  params?: TranslationParams
): string => {
  const activeDictionary = dictionaries[language] ?? dictionaries.es
  const template = activeDictionary[key] ?? dictionaries.es[key] ?? key

  if (!params) {
    return template
  }

  return Object.entries(params).reduce((result, [paramKey, paramValue]) => {
    return result.replaceAll(`{${paramKey}}`, String(paramValue))
  }, template)
}
