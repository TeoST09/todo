import fs from 'node:fs'
import path from 'node:path'
import type { VersionInfo } from '@/types/api'
import type {
  BackgroundSeedCatalog,
  ChangelogSeedItem,
  StaticCatalogBundle,
  StickerSeedItem,
  TemplateSeedItem
} from '@/types/db'

const projectRootDir = path.resolve(__dirname, '../..')
const jsonCache = new Map<string, unknown>()

export const readProjectJson = <TData>(relativePath: string): TData => {
  const cached = jsonCache.get(relativePath)
  if (cached !== undefined) {
    return cached as TData
  }

  const absolutePath = path.resolve(projectRootDir, relativePath)
  const rawContent = fs.readFileSync(absolutePath, 'utf-8')
  const parsed = JSON.parse(rawContent) as TData
  jsonCache.set(relativePath, parsed)
  return parsed
}

export const getAppVersionString = (): string => {
  const versionInfo = readProjectJson<VersionInfo>('version.json')
  return `${versionInfo.major}.${versionInfo.minor}.${versionInfo.patch}`
}

export const loadStaticCatalogBundle = (): StaticCatalogBundle => ({
  templates: readProjectJson<TemplateSeedItem[]>('resources/json/templates.json'),
  stickers: readProjectJson<StickerSeedItem[]>('resources/json/stickers.json'),
  backgrounds: readProjectJson<BackgroundSeedCatalog>('resources/json/backgrounds.json'),
  changelog: readProjectJson<ChangelogSeedItem[]>('resources/json/changelog.json')
})
