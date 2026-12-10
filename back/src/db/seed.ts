import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import type mysql from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { runMigrations } from '@/db/migrate'
import { closePool, createPool } from '@/db/pool'
import type { AppConfig } from '@/types/config'
import type {
  ResolvedSeedPassword,
  SeedAdminResult,
  SeedSummary,
  TemplateSeedItem
} from '@/types/db'
import { loadStaticCatalogBundle } from '@/utils/jsonLoader'

const defaultBcryptRounds = 10
const systemTemplatesWorkspaceSlug = 'system-templates'
const labelColorPalette = ['blue', 'emerald', 'amber', 'rose', 'violet', 'teal']

const resolveAdminPassword = (config: AppConfig): ResolvedSeedPassword => {
  if (config.seedAdmin.password) {
    return { password: config.seedAdmin.password, wasGenerated: false }
  }

  if (config.appEnv === 'prod') {
    throw new Error('SEED_ADMIN_PASSWORD es obligatorio al ejecutar seed en entorno prod')
  }

  return {
    password: crypto.randomBytes(12).toString('base64url'),
    wasGenerated: true
  }
}

const seedAdminUser = async (pool: mysql.Pool, config: AppConfig): Promise<SeedAdminResult> => {
  const [existingRows] = await pool.execute<mysql.RowDataPacket[]>(
    'SELECT id FROM users WHERE email = ? LIMIT 1',
    [config.seedAdmin.email]
  )

  if (existingRows.length > 0) {
    return { adminId: String(existingRows[0]['id']), created: false }
  }

  const { password, wasGenerated } = resolveAdminPassword(config)
  const passwordHash = await bcrypt.hash(password, defaultBcryptRounds)
  const adminId = crypto.randomUUID()

  await pool.execute(
    `INSERT INTO users (
      id, email, username, password_hash, full_name, role, is_active, onboarding_completed
    ) VALUES (?, ?, ?, ?, ?, 'admin', 1, 1)`,
    [adminId, config.seedAdmin.email, 'admin', passwordHash, 'Administrador Todo Kanban']
  )

  if (wasGenerated && config.appEnv === 'dev') {
    console.info(
      `[seed] Usuario administrador inicial creado (${config.seedAdmin.email}) con clave temporal generada en entorno dev.`
    )
  }

  return { adminId, created: true }
}

const ensureTemplatesWorkspace = async (pool: mysql.Pool, adminId: string): Promise<string> => {
  const [existingRows] = await pool.execute<mysql.RowDataPacket[]>(
    'SELECT id FROM workspaces WHERE slug = ? LIMIT 1',
    [systemTemplatesWorkspaceSlug]
  )

  if (existingRows.length > 0) {
    return String(existingRows[0]['id'])
  }

  const workspaceId = crypto.randomUUID()
  await pool.execute(
    `INSERT INTO workspaces (
      id, name, slug, description, visibility, who_can_create_boards, plan_tier, owner_id
    ) VALUES (?, ?, ?, ?, 'public', 'admins_only', 'enterprise', ?)`,
    [
      workspaceId,
      'Galería Oficial de Plantillas',
      systemTemplatesWorkspaceSlug,
      'Colección oficial de tableros plantilla listos para usar.',
      adminId
    ]
  )

  await pool.execute(
    `INSERT IGNORE INTO workspace_members (workspace_id, user_id, role)
     VALUES (?, ?, 'owner')`,
    [workspaceId, adminId]
  )

  return workspaceId
}

const seedSingleTemplate = async (
  pool: mysql.Pool,
  workspaceId: string,
  adminId: string,
  template: TemplateSeedItem
): Promise<boolean> => {
  const [existingRows] = await pool.execute<mysql.RowDataPacket[]>(
    'SELECT id FROM boards WHERE workspace_id = ? AND title = ? AND is_template = 1 LIMIT 1',
    [workspaceId, template.title]
  )

  if (existingRows.length > 0) {
    return false
  }

  const boardId = crypto.randomUUID()
  await pool.execute(
    `INSERT INTO boards (
      id, workspace_id, title, description, visibility, background_type, background_value,
      is_template, template_category, template_visibility, created_by
    ) VALUES (?, ?, ?, ?, 'public', ?, ?, 1, ?, 'public', ?)`,
    [
      boardId,
      workspaceId,
      template.title,
      template.description,
      template.backgroundType,
      template.backgroundValue,
      template.category,
      adminId
    ]
  )

  const labelIdByName = new Map<string, string>()

  for (let listIndex = 0; listIndex < template.lists.length; listIndex += 1) {
    const listSeed = template.lists[listIndex]
    const listId = crypto.randomUUID()
    const listPosition = (listIndex + 1) * 1000

    await pool.execute(
      `INSERT INTO lists (id, board_id, title, position, color_key)
       VALUES (?, ?, ?, ?, ?)`,
      [listId, boardId, listSeed.title, listPosition, listSeed.colorKey]
    )

    for (let cardIndex = 0; cardIndex < listSeed.cards.length; cardIndex += 1) {
      const cardSeed = listSeed.cards[cardIndex]
      const cardId = crypto.randomUUID()
      const cardPosition = (cardIndex + 1) * 1000

      await pool.execute(
        `INSERT INTO cards (id, board_id, list_id, title, description, position, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [cardId, boardId, listId, cardSeed.title, cardSeed.description, cardPosition, adminId]
      )

      if (cardSeed.labels) {
        for (const labelName of cardSeed.labels) {
          let labelId = labelIdByName.get(labelName)
          if (!labelId) {
            labelId = crypto.randomUUID()
            const colorKey = labelColorPalette[labelIdByName.size % labelColorPalette.length]
            await pool.execute(
              'INSERT INTO labels (id, board_id, name, color_key) VALUES (?, ?, ?, ?)',
              [labelId, boardId, labelName, colorKey]
            )
            labelIdByName.set(labelName, labelId)
          }
          await pool.execute('INSERT IGNORE INTO card_labels (card_id, label_id) VALUES (?, ?)', [
            cardId,
            labelId
          ])
        }
      }

      if (cardSeed.checklist && cardSeed.checklist.length > 0) {
        const checklistId = crypto.randomUUID()
        await pool.execute(
          'INSERT INTO checklists (id, card_id, title, position) VALUES (?, ?, ?, ?)',
          [checklistId, cardId, 'Lista de verificación', 1000]
        )

        for (let itemIndex = 0; itemIndex < cardSeed.checklist.length; itemIndex += 1) {
          await pool.execute(
            `INSERT INTO checklist_items (id, checklist_id, title, position)
             VALUES (?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              checklistId,
              cardSeed.checklist[itemIndex],
              (itemIndex + 1) * 1000
            ]
          )
        }
      }
    }
  }

  return true
}

export const runSeed = async (customConfig?: AppConfig): Promise<SeedSummary> => {
  const config = customConfig ?? loadAppConfig()
  await runMigrations(config.database)
  const pool = createPool(config.database)
  const catalog = loadStaticCatalogBundle()

  const { adminId, created: adminUserCreated } = await seedAdminUser(pool, config)
  const workspaceId = await ensureTemplatesWorkspace(pool, adminId)

  let stickersInserted = 0
  for (const sticker of catalog.stickers) {
    const [result] = await pool.execute<mysql.ResultSetHeader>(
      `INSERT IGNORE INTO stickers (id, name, category, asset_url, is_animated, is_system)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [sticker.id, sticker.name, sticker.category, sticker.assetUrl, sticker.isAnimated ? 1 : 0]
    )
    stickersInserted += result.affectedRows
  }

  let changelogInserted = 0
  for (const entry of catalog.changelog) {
    const [result] = await pool.execute<mysql.ResultSetHeader>(
      `INSERT IGNORE INTO changelog_entries (
        id, version_tag, title_es, title_en, summary_es, summary_en, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        entry.versionTag,
        entry.titleEs,
        entry.titleEn,
        entry.summaryEs,
        entry.summaryEn,
        new Date(entry.publishedAt)
      ]
    )
    changelogInserted += result.affectedRows
  }

  let templatesInserted = 0
  for (const template of catalog.templates) {
    const wasInserted = await seedSingleTemplate(pool, workspaceId, adminId, template)
    if (wasInserted) {
      templatesInserted += 1
    }
  }

  return {
    adminUserCreated,
    stickersInserted,
    changelogInserted,
    templatesInserted
  }
}

if (require.main === module) {
  runSeed()
    .then(async summary => {
      console.info(
        `[seed] Completado. Admin nuevo: ${summary.adminUserCreated}, Stickers: ${summary.stickersInserted}, Changelog: ${summary.changelogInserted}, Plantillas: ${summary.templatesInserted}`
      )
      await closePool()
      process.exit(0)
    })
    .catch(async (err: unknown) => {
      const reason = err instanceof Error ? err.message : 'Error desconocido'
      console.error(`[seed] Error al sembrar datos iniciales: ${reason}`)
      await closePool()
      process.exit(1)
    })
}
