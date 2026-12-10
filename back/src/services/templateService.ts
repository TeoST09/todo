import crypto from 'node:crypto'
import { getPool } from '@/db/pool'
import { getBoardDetail } from '@/services/boardService'
import { evaluateFeatureAccess, evaluateQuotaAccess } from '@/services/planService'
import type { AuthUser } from '@/types/auth'
import type {
  BoardCardRow,
  BoardChecklistItemRow,
  BoardChecklistRow,
  BoardGroupedCountRow,
  BoardLabelRow,
  BoardListRow,
  CardLabelLinkRow,
  ConvertBoardToTemplateInput,
  TemplateBoardRow,
  TemplateGalleryResponse,
  TemplateListQuery,
  TemplatePreviewCard,
  TemplatePreviewChecklist,
  TemplatePreviewList,
  TemplatePreviewResponse,
  TemplateServiceDependencies,
  TemplateSummaryItem,
  UseTemplateInput,
  UseTemplateResult
} from '@/types/board'
import type { BoardVisibility, TemplateCategory, TemplateSeedItem } from '@/types/db'
import type { QueryExecutor, SqlParamValue, WorkspaceCountResultRow } from '@/types/workspace'
import { assertBoardWriteAccess, assertWorkspaceAccess } from '@/utils/accessControl'
import { recordActivityLog } from '@/utils/activityLogger'
import { AppError } from '@/utils/appError'
import { loadStaticCatalogBundle } from '@/utils/jsonLoader'
import { generateOpaqueToken } from '@/utils/security'

export const templateCategories: TemplateCategory[] = [
  'project_management',
  'marketing',
  'sales',
  'software_development',
  'education',
  'personal'
]

const systemTemplatePrefix = 'system:'
const defaultLabelColorCycle: string[] = [
  'blue',
  'emerald',
  'amber',
  'violet',
  'rose',
  'teal',
  'orange',
  'pink'
]

const findSystemTemplate = (templateId: string): TemplateSeedItem | null => {
  const catalog = loadStaticCatalogBundle()
  const slug = templateId.startsWith(systemTemplatePrefix)
    ? templateId.slice(systemTemplatePrefix.length)
    : templateId

  return catalog.templates.find(item => item.slug === slug) ?? null
}

const mapSystemTemplateToSummary = (item: TemplateSeedItem): TemplateSummaryItem => {
  const cardsCount = item.lists.reduce((sum, list) => sum + list.cards.length, 0)
  return {
    id: `${systemTemplatePrefix}${item.slug}`,
    source: 'system',
    slug: item.slug,
    workspaceId: null,
    category: item.category,
    visibility: 'public',
    title: item.title,
    description: item.description,
    backgroundType: item.backgroundType,
    backgroundValue: item.backgroundValue,
    listsCount: item.lists.length,
    cardsCount
  }
}

const escapeSqlLikePattern = (value: string): string =>
  value.replace(/[\\%_]/g, char => `\\${char}`)

const matchesTemplateFilters = (item: TemplateSummaryItem, query: TemplateListQuery): boolean => {
  if (query.category && item.category !== query.category) {
    return false
  }
  if (query.search && query.search.trim().length > 0) {
    const needle = query.search.trim().toLowerCase()
    const inTitle = item.title.toLowerCase().includes(needle)
    const inDescription = (item.description ?? '').toLowerCase().includes(needle)
    if (!inTitle && !inDescription) {
      return false
    }
  }
  return true
}

const fetchAuthorizedDbTemplateRow = async (
  templateId: string,
  user: AuthUser | null,
  executor: QueryExecutor
): Promise<TemplateBoardRow> => {
  const userId = user?.id ?? ''
  const [rows] = await executor.execute<TemplateBoardRow[]>(
    `SELECT
       b.id,
       b.workspace_id,
       b.title,
       b.description,
       b.background_type,
       b.background_value,
       b.template_category,
       b.template_visibility,
       b.created_by,
       (wm.user_id IS NOT NULL) AS is_workspace_member
     FROM boards b
     LEFT JOIN workspace_members wm
       ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
     WHERE b.id = ?
       AND b.is_template = 1
       AND b.is_closed = 0
     LIMIT 1`,
    [userId, templateId]
  )

  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'TEMPLATE_NOT_FOUND',
      message: 'La plantilla solicitada no existe.'
    })
  }

  const visibility: BoardVisibility = row.template_visibility ?? 'public'
  if (visibility === 'public') {
    return row
  }

  if (!user) {
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Debes iniciar sesión para acceder a esta plantilla.'
    })
  }

  if (user.role === 'admin') {
    return row
  }

  if (visibility === 'workspace' && row.is_workspace_member === 1) {
    return row
  }

  if (visibility === 'private' && row.is_workspace_member === 1 && row.created_by === user.id) {
    return row
  }

  throw new AppError({
    statusCode: 403,
    code: 'TEMPLATE_ACCESS_DENIED',
    message: 'No tienes permiso para acceder a esta plantilla.'
  })
}

export const listTemplates = async (
  user: AuthUser | null,
  query: TemplateListQuery,
  deps?: TemplateServiceDependencies
): Promise<TemplateGalleryResponse> => {
  const pool = deps?.pool ?? getPool()
  const catalog = loadStaticCatalogBundle()
  const limit = Math.min(Math.max(1, Math.trunc(query.limit ?? 50)), 100)
  const offset = Math.min(Math.max(0, Math.trunc(query.offset ?? 0)), 10000)

  const filteredSystemSummaries =
    offset === 0
      ? catalog.templates
          .map(mapSystemTemplateToSummary)
          .filter(item => matchesTemplateFilters(item, query))
      : []

  const userId = user?.id ?? ''
  const isGlobalAdmin = user?.role === 'admin' ? 1 : 0

  const whereClauses: string[] = [
    'b.is_template = 1',
    'b.is_closed = 0',
    `(
       b.template_visibility = 'public'
       OR ? = 1
       OR (b.template_visibility = 'workspace' AND wm.user_id IS NOT NULL)
       OR (b.template_visibility = 'private' AND wm.user_id IS NOT NULL AND b.created_by = ?)
     )`
  ]
  const queryParams: SqlParamValue[] = [userId, isGlobalAdmin, userId]

  if (query.category) {
    whereClauses.push('b.template_category = ?')
    queryParams.push(query.category)
  }

  const trimmedSearch = query.search?.trim()
  if (trimmedSearch && trimmedSearch.length > 0) {
    const likePattern = `%${escapeSqlLikePattern(trimmedSearch)}%`
    whereClauses.push('(b.title LIKE ? OR b.description LIKE ?)')
    queryParams.push(likePattern, likePattern)
  }

  const [dbRows] = await pool.execute<TemplateBoardRow[]>(
    `SELECT
       b.id,
       b.workspace_id,
       b.title,
       b.description,
       b.background_type,
       b.background_value,
       b.template_category,
       b.template_visibility,
       b.created_by,
       (wm.user_id IS NOT NULL) AS is_workspace_member
     FROM boards b
     LEFT JOIN workspace_members wm
       ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
     WHERE ${whereClauses.join(' AND ')}
     ORDER BY b.updated_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    queryParams
  )

  const dbSummaries: TemplateSummaryItem[] = []
  if (dbRows.length > 0) {
    const boardIds = dbRows.map(row => row.id)
    const placeholders = boardIds.map(() => '?').join(', ')

    const [listCounts] = await pool.execute<BoardGroupedCountRow[]>(
      `SELECT board_id, COUNT(*) AS total
       FROM lists
       WHERE board_id IN (${placeholders}) AND is_archived = 0
       GROUP BY board_id`,
      boardIds
    )

    const [cardCounts] = await pool.execute<BoardGroupedCountRow[]>(
      `SELECT board_id, COUNT(*) AS total
       FROM cards
       WHERE board_id IN (${placeholders}) AND is_archived = 0
       GROUP BY board_id`,
      boardIds
    )

    const listCountMap = new Map<string, number>()
    for (const entry of listCounts) {
      listCountMap.set(entry.board_id, Number(entry.total))
    }

    const cardCountMap = new Map<string, number>()
    for (const entry of cardCounts) {
      cardCountMap.set(entry.board_id, Number(entry.total))
    }

    for (const row of dbRows) {
      const category: TemplateCategory =
        row.template_category && templateCategories.includes(row.template_category)
          ? row.template_category
          : 'project_management'
      dbSummaries.push({
        id: row.id,
        source: 'board',
        slug: null,
        workspaceId: row.workspace_id,
        category,
        visibility: row.template_visibility ?? 'public',
        title: row.title,
        description: row.description,
        backgroundType: row.background_type,
        backgroundValue: row.background_value,
        listsCount: listCountMap.get(row.id) ?? 0,
        cardsCount: cardCountMap.get(row.id) ?? 0
      })
    }
  }

  const combined = [...filteredSystemSummaries, ...dbSummaries]

  return {
    templates: combined,
    categories: [...templateCategories]
  }
}

export const getTemplatePreview = async (
  templateId: string,
  user: AuthUser | null,
  deps?: TemplateServiceDependencies
): Promise<TemplatePreviewResponse> => {
  const systemTemplate = findSystemTemplate(templateId)
  if (systemTemplate) {
    const labelNameSet = new Set<string>()
    const lists: TemplatePreviewList[] = systemTemplate.lists.map((list, listIdx) => ({
      id: `${systemTemplate.slug}-list-${listIdx + 1}`,
      title: list.title,
      colorKey: list.colorKey,
      cards: list.cards.map((card, cardIdx) => {
        const cardLabels = card.labels ?? []
        for (const labelName of cardLabels) {
          labelNameSet.add(labelName)
        }
        const checklists: TemplatePreviewChecklist[] =
          card.checklist && card.checklist.length > 0
            ? [
                {
                  title: 'Lista de verificación',
                  items: card.checklist.map(itemTitle => ({
                    title: itemTitle,
                    isCompleted: false
                  }))
                }
              ]
            : []

        return {
          id: `${systemTemplate.slug}-card-${listIdx + 1}-${cardIdx + 1}`,
          title: card.title,
          description: card.description,
          labels: cardLabels,
          checklists
        }
      })
    }))

    const labels = Array.from(labelNameSet).map((name, idx) => ({
      name,
      colorKey: defaultLabelColorCycle[idx % defaultLabelColorCycle.length]
    }))

    return {
      id: `${systemTemplatePrefix}${systemTemplate.slug}`,
      source: 'system',
      slug: systemTemplate.slug,
      workspaceId: null,
      category: systemTemplate.category,
      visibility: 'public',
      title: systemTemplate.title,
      description: systemTemplate.description,
      backgroundType: systemTemplate.backgroundType,
      backgroundValue: systemTemplate.backgroundValue,
      labels,
      lists
    }
  }

  const pool = deps?.pool ?? getPool()
  const templateRow = await fetchAuthorizedDbTemplateRow(templateId, user, pool)

  // Nunca consulta ni expone comentarios, reacciones ni historial de actividad
  const [labelRows] = await pool.execute<BoardLabelRow[]>(
    'SELECT id, board_id, name, color_key, created_at FROM labels WHERE board_id = ? ORDER BY created_at ASC',
    [templateRow.id]
  )

  const [listRows] = await pool.execute<BoardListRow[]>(
    `SELECT id, board_id, title, position, color_key, wip_limit, archived_at
     FROM lists
     WHERE board_id = ? AND is_archived = 0
     ORDER BY position ASC`,
    [templateRow.id]
  )

  const [cardRows] = await pool.execute<BoardCardRow[]>(
    `SELECT
       id, board_id, list_id, title, description, position, card_type, link_url,
       is_separator, is_done, start_date, due_date, due_reminder_minutes,
       cover_type, cover_value, cover_size, location_name, location_lat, location_lng, archived_at
     FROM cards
     WHERE board_id = ? AND is_archived = 0
     ORDER BY position ASC`,
    [templateRow.id]
  )

  const labelNameById = new Map<string, string>()
  for (const label of labelRows) {
    labelNameById.set(label.id, label.name || label.color_key)
  }

  const labelNamesByCard = new Map<string, string[]>()
  const checklistsByCard = new Map<string, TemplatePreviewChecklist[]>()

  if (cardRows.length > 0) {
    const cardIds = cardRows.map(card => card.id)
    const cardPlaceholders = cardIds.map(() => '?').join(', ')

    const [cardLabelRows] = await pool.execute<CardLabelLinkRow[]>(
      `SELECT card_id, label_id FROM card_labels WHERE card_id IN (${cardPlaceholders})`,
      cardIds
    )
    for (const link of cardLabelRows) {
      const labelName = labelNameById.get(link.label_id)
      if (!labelName) {
        continue
      }
      const existing = labelNamesByCard.get(link.card_id) ?? []
      existing.push(labelName)
      labelNamesByCard.set(link.card_id, existing)
    }

    const [checklistRows] = await pool.execute<BoardChecklistRow[]>(
      `SELECT id, card_id, title, position
       FROM checklists
       WHERE card_id IN (${cardPlaceholders})
       ORDER BY position ASC`,
      cardIds
    )

    if (checklistRows.length > 0) {
      const checklistIds = checklistRows.map(chk => chk.id)
      const chkPlaceholders = checklistIds.map(() => '?').join(', ')
      const [itemRows] = await pool.execute<BoardChecklistItemRow[]>(
        `SELECT id, checklist_id, title, is_completed, position, assignee_id, due_date
         FROM checklist_items
         WHERE checklist_id IN (${chkPlaceholders})
         ORDER BY position ASC`,
        checklistIds
      )

      const itemsByChecklist = new Map<string, Array<{ title: string; isCompleted: boolean }>>()
      for (const item of itemRows) {
        const bucket = itemsByChecklist.get(item.checklist_id) ?? []
        bucket.push({
          title: item.title,
          isCompleted: item.is_completed === 1
        })
        itemsByChecklist.set(item.checklist_id, bucket)
      }

      for (const chk of checklistRows) {
        const bucket = checklistsByCard.get(chk.card_id) ?? []
        bucket.push({
          title: chk.title,
          items: itemsByChecklist.get(chk.id) ?? []
        })
        checklistsByCard.set(chk.card_id, bucket)
      }
    }
  }

  const cardsByList = new Map<string, TemplatePreviewCard[]>()
  for (const card of cardRows) {
    const bucket = cardsByList.get(card.list_id) ?? []
    bucket.push({
      id: card.id,
      title: card.title,
      description: card.description,
      labels: labelNamesByCard.get(card.id) ?? [],
      checklists: checklistsByCard.get(card.id) ?? []
    })
    cardsByList.set(card.list_id, bucket)
  }

  const category: TemplateCategory =
    templateRow.template_category && templateCategories.includes(templateRow.template_category)
      ? templateRow.template_category
      : 'project_management'

  return {
    id: templateRow.id,
    source: 'board',
    slug: null,
    workspaceId: templateRow.workspace_id,
    category,
    visibility: templateRow.template_visibility ?? 'public',
    title: templateRow.title,
    description: templateRow.description,
    backgroundType: templateRow.background_type,
    backgroundValue: templateRow.background_value,
    labels: labelRows.map(label => ({ name: label.name, colorKey: label.color_key })),
    lists: listRows.map(list => ({
      id: list.id,
      title: list.title,
      colorKey: list.color_key,
      cards: cardsByList.get(list.id) ?? []
    }))
  }
}

export const useTemplate = async (
  templateId: string,
  user: AuthUser,
  input: UseTemplateInput,
  deps?: TemplateServiceDependencies
): Promise<UseTemplateResult> => {
  const pool = deps?.pool ?? getPool()
  const wsAccess = await assertWorkspaceAccess(input.workspaceId, user, undefined, pool)

  if (!wsAccess.canCreateBoards) {
    throw new AppError({
      statusCode: 403,
      code: 'BOARD_CREATION_RESTRICTED',
      message: 'No tienes permisos para crear tableros en este espacio de trabajo.'
    })
  }

  const [openBoardsCountRows] = await pool.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM boards WHERE workspace_id = ? AND is_closed = 0',
    [input.workspaceId]
  )
  const openBoardsCount = Number(openBoardsCountRows[0]?.total ?? 0)
  const quota = evaluateQuotaAccess(wsAccess.workspace.planTier, 'boards', openBoardsCount, 1)
  if (!quota.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: quota.reason,
      requiredPlan: quota.requiredPlan ?? 'standard'
    })
  }

  const preview = await getTemplatePreview(templateId, user, deps)
  const newBoardId = crypto.randomUUID()
  const boardTitle = input.title?.trim() || preview.title
  const visibility: BoardVisibility = input.visibility ?? 'workspace'
  const publicShareToken = visibility === 'public' ? generateOpaqueToken(24) : null

  const createdCounts = {
    lists: 0,
    cards: 0,
    labels: 0,
    checklists: 0
  }

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    await connection.execute(
      `INSERT INTO boards (
         id,
         workspace_id,
         title,
         description,
         visibility,
         public_share_token,
         background_type,
         background_value,
         is_template,
         created_by,
         created_at,
         updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        newBoardId,
        input.workspaceId,
        boardTitle,
        preview.description,
        visibility,
        publicShareToken,
        preview.backgroundType,
        preview.backgroundValue,
        user.id
      ]
    )

    await connection.execute(
      `INSERT INTO board_members (board_id, user_id, role, joined_at)
       VALUES (?, ?, 'admin', UTC_TIMESTAMP(3))`,
      [newBoardId, user.id]
    )

    const labelIdByName = new Map<string, string>()
    if (preview.labels.length > 0) {
      const labelPlaceholders = preview.labels
        .map(() => '(?, ?, ?, ?, UTC_TIMESTAMP(3))')
        .join(', ')
      const labelValues: SqlParamValue[] = []
      for (const label of preview.labels) {
        const labelId = crypto.randomUUID()
        labelIdByName.set(label.name || label.colorKey, labelId)
        labelValues.push(labelId, newBoardId, label.name, label.colorKey)
      }
      await connection.execute(
        `INSERT INTO labels (id, board_id, name, color_key, created_at)
         VALUES ${labelPlaceholders}`,
        labelValues
      )
      createdCounts.labels = preview.labels.length
    }

    if (preview.lists.length > 0) {
      const listPlaceholders = preview.lists
        .map(() => '(?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
        .join(', ')
      const listValues: SqlParamValue[] = []
      const newListIds: string[] = []

      preview.lists.forEach((list, idx) => {
        const listId = crypto.randomUUID()
        newListIds.push(listId)
        listValues.push(listId, newBoardId, list.title, (idx + 1) * 1000, list.colorKey)
      })

      await connection.execute(
        `INSERT INTO lists (id, board_id, title, position, color_key, created_at, updated_at)
         VALUES ${listPlaceholders}`,
        listValues
      )
      createdCounts.lists = preview.lists.length

      const cardRowsToInsert: SqlParamValue[] = []
      const cardRowCountList: number[] = []
      const cardLabelPairs: Array<{ cardId: string; labelId: string }> = []
      const checklistsToInsert: Array<{
        id: string
        cardId: string
        title: string
        position: number
        items: Array<{ title: string; position: number }>
      }> = []

      preview.lists.forEach((list, listIdx) => {
        const targetListId = newListIds[listIdx]
        list.cards.forEach((card, cardIdx) => {
          const cardId = crypto.randomUUID()
          cardRowCountList.push(1)
          cardRowsToInsert.push(
            cardId,
            newBoardId,
            targetListId,
            card.title,
            card.description,
            (cardIdx + 1) * 1000,
            user.id
          )

          for (const labelName of card.labels) {
            const labelId = labelIdByName.get(labelName)
            if (labelId) {
              cardLabelPairs.push({ cardId, labelId })
            }
          }

          card.checklists.forEach((chk, chkIdx) => {
            checklistsToInsert.push({
              id: crypto.randomUUID(),
              cardId,
              title: chk.title,
              position: (chkIdx + 1) * 1000,
              items: chk.items.map((item, itemIdx) => ({
                title: item.title,
                position: (itemIdx + 1) * 1000
              }))
            })
          })
        })
      })

      if (cardRowCountList.length > 0) {
        const cardPlaceholders = cardRowCountList
          .map(() => '(?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
          .join(', ')
        await connection.execute(
          `INSERT INTO cards (
             id, board_id, list_id, title, description, position, created_by, created_at, updated_at
           ) VALUES ${cardPlaceholders}`,
          cardRowsToInsert
        )
        createdCounts.cards = cardRowCountList.length
      }

      if (cardLabelPairs.length > 0) {
        const clPlaceholders = cardLabelPairs.map(() => '(?, ?)').join(', ')
        const clValues: SqlParamValue[] = []
        for (const pair of cardLabelPairs) {
          clValues.push(pair.cardId, pair.labelId)
        }
        await connection.execute(
          `INSERT IGNORE INTO card_labels (card_id, label_id) VALUES ${clPlaceholders}`,
          clValues
        )
      }

      if (checklistsToInsert.length > 0) {
        const chkPlaceholders = checklistsToInsert
          .map(() => '(?, ?, ?, ?, UTC_TIMESTAMP(3))')
          .join(', ')
        const chkValues: SqlParamValue[] = []
        const itemValues: SqlParamValue[] = []
        let totalItems = 0

        for (const chk of checklistsToInsert) {
          chkValues.push(chk.id, chk.cardId, chk.title, chk.position)
          for (const item of chk.items) {
            totalItems += 1
            itemValues.push(crypto.randomUUID(), chk.id, item.title, item.position)
          }
        }

        await connection.execute(
          `INSERT INTO checklists (id, card_id, title, position, created_at)
           VALUES ${chkPlaceholders}`,
          chkValues
        )
        createdCounts.checklists = checklistsToInsert.length

        if (totalItems > 0) {
          const itemPlaceholders = Array.from({ length: totalItems })
            .map(() => '(?, ?, ?, 0, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
            .join(', ')
          await connection.execute(
            `INSERT INTO checklist_items
               (id, checklist_id, title, is_completed, position, created_at, updated_at)
             VALUES ${itemPlaceholders}`,
            itemValues
          )
        }
      }
    }

    await recordActivityLog(
      {
        workspaceId: input.workspaceId,
        boardId: newBoardId,
        actorId: user.id,
        actionType: 'board.created_from_template',
        summary: `${user.fullName} creó el tablero "${boardTitle}" desde la plantilla "${preview.title}".`,
        metadata: {
          sourceTemplateId: preview.id,
          createdCounts
        }
      },
      connection
    )

    await connection.commit()
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  const board = await getBoardDetail(newBoardId, user, deps)
  return {
    board,
    sourceTemplateId: preview.id,
    createdCounts
  }
}

export const convertBoardToTemplate = async (
  boardId: string,
  user: AuthUser,
  input: ConvertBoardToTemplateInput,
  deps?: TemplateServiceDependencies
): Promise<TemplateSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, { requireAdmin: true }, pool)

  if (input.visibility === 'private' || input.visibility === 'workspace') {
    const featureAccess = evaluateFeatureAccess(access.workspace.planTier, 'workspaceTemplates', {
      previousPlanTier: access.workspace.previousPlanTier
    })

    if (!featureAccess.allowed) {
      throw new AppError({
        statusCode: 403,
        code: 'PLAN_UPGRADE_REQUIRED',
        message: featureAccess.reason,
        requiredPlan: featureAccess.requiredPlan
      })
    }
  }

  await pool.execute(
    `UPDATE boards
     SET is_template = 1,
         template_category = ?,
         template_visibility = ?,
         updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [input.category, input.visibility, boardId]
  )

  await recordActivityLog(
    {
      workspaceId: access.board.workspaceId,
      boardId,
      actorId: user.id,
      actionType: 'board.converted_to_template',
      summary: `${user.fullName} convirtió el tablero "${access.board.title}" en plantilla (${input.visibility}).`,
      metadata: {
        category: input.category,
        visibility: input.visibility
      }
    },
    pool
  )

  const [listCountRows] = await pool.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM lists WHERE board_id = ? AND is_archived = 0',
    [boardId]
  )
  const [cardCountRows] = await pool.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM cards WHERE board_id = ? AND is_archived = 0',
    [boardId]
  )

  return {
    id: access.board.id,
    source: 'board',
    slug: null,
    workspaceId: access.board.workspaceId,
    category: input.category,
    visibility: input.visibility,
    title: access.board.title,
    description: access.board.description,
    backgroundType: access.board.backgroundType,
    backgroundValue: access.board.backgroundValue,
    listsCount: Number(listCountRows[0]?.total ?? 0),
    cardsCount: Number(cardCountRows[0]?.total ?? 0)
  }
}
