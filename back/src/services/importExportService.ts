import crypto from 'node:crypto'
import { getPool } from '@/db/pool'
import { toIsoDateString } from '@/services/authService'
import {
  buildInPlaceholders,
  parseCustomFieldOptions,
  toNullableNumber
} from '@/services/listService'
import { evaluateFeatureAccess, evaluateQuotaAccess } from '@/services/planService'
import type { AuthUser } from '@/types/auth'
import type { BoardRecordSummary, DbBoardBackgroundType } from '@/types/board'
import type { BoardVisibility } from '@/types/db'
import type {
  BoardExportFormat,
  BoardExportResult,
  BoardJsonExportPayload,
  CardLabelJoinRow,
  CountResultRow,
  ExportCardRow,
  ExportChecklistItemRow,
  ExportChecklistRow,
  ExportLabelRow,
  ExportListRow,
  ExportedBoardCard,
  ExportedBoardChecklist,
  ExportedBoardCustomFieldDefinition,
  ExportedBoardCustomFieldValue,
  ExportedBoardLabel,
  ExportedBoardList,
  ImportBoardInput,
  ImportBoardResult,
  ImportCardLabelLink,
  ImportCardRowToInsert,
  ImportChecklistItemRowToInsert,
  ImportChecklistRowToInsert,
  ImportCustomFieldDefRowToInsert,
  ImportCustomFieldValueRowToInsert,
  ImportExportServiceDependencies,
  ImportLabelRowToInsert,
  ImportListRowToInsert,
  ParsedCsvCardRow,
  ViewCustomFieldDefRow,
  ViewCustomFieldValRow
} from '@/types/searchAndViews'
import type { SqlParamValue } from '@/types/workspace'
import { assertBoardAccess, assertWorkspaceAccess } from '@/utils/accessControl'
import { recordActivityLog } from '@/utils/activityLogger'
import { AppError } from '@/utils/appError'

const maxExportLabels = 200
const maxExportCustomFields = 100
const maxExportLists = 200
const maxExportCards = 1000
const maxExportChecklists = 2000
const maxExportChecklistItems = 10000
const maxImportLists = 50
const maxImportCards = 500
const maxImportLabels = 100
const maxImportCustomFields = 50
const maxImportChecklists = 500
const maxImportChecklistItems = 2000
const defaultPositionStep = 1000
const defaultBoardBackground = 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0284c7 100%)'

const csvFormulaTriggerRegex = /^[\t\r=+\-@]/
const defaultCsvLabelPalette = [
  'blue',
  'green',
  'yellow',
  'orange',
  'red',
  'purple',
  'turquoise',
  'pink'
]

export const sanitizeCsvCell = (rawValue: string | number | boolean | null | undefined): string => {
  if (rawValue === null || rawValue === undefined) {
    return ''
  }

  const text = String(rawValue)
  const neutralized = csvFormulaTriggerRegex.test(text) ? `'${text}` : text

  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`
  }

  return neutralized
}

const sanitizeDownloadSlug = (title: string): string => {
  const slug = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

  return slug.length > 0 ? slug : 'tablero'
}

export const parseCsvRecords = (csvContent: string): string[][] => {
  const cleaned = csvContent.startsWith('\uFEFF') ? csvContent.slice(1) : csvContent
  const records: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]
    const nextCh = cleaned[i + 1]

    if (inQuotes) {
      if (ch === '"' && nextCh === '"') {
        currentField += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentField += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
      continue
    }

    if (ch === ',') {
      currentRow.push(currentField)
      currentField = ''
      continue
    }

    if (ch === '\r' && nextCh === '\n') {
      currentRow.push(currentField)
      records.push(currentRow)
      currentRow = []
      currentField = ''
      i += 1
      continue
    }

    if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField)
      records.push(currentRow)
      currentRow = []
      currentField = ''
      continue
    }

    currentField += ch
  }

  if (inQuotes) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_CSV_FORMAT',
      message: 'El archivo CSV contiene comillas sin cerrar.'
    })
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField)
    records.push(currentRow)
  }

  return records.filter(row => row.some(cell => cell.trim().length > 0))
}

const parseOptionalBoolean = (rawValue: string | undefined): boolean => {
  if (!rawValue) {
    return false
  }
  const normalized = rawValue.trim().toLowerCase()
  return normalized === 'true' || normalized === '1' || normalized === 'si' || normalized === 'yes'
}

const parseOptionalIsoDate = (rawValue: string | null | undefined): Date | null => {
  if (!rawValue || rawValue.trim().length === 0) {
    return null
  }
  const parsed = new Date(rawValue.trim())
  if (Number.isNaN(parsed.getTime())) {
    return null
  }
  return parsed
}

const parseCsvCards = (csvContent: string): ParsedCsvCardRow[] => {
  const records = parseCsvRecords(csvContent)
  if (records.length < 2) {
    throw new AppError({
      statusCode: 400,
      code: 'EMPTY_CSV_IMPORT',
      message: 'El contenido CSV debe incluir una fila de encabezados y al menos una tarjeta.'
    })
  }

  const headers = records[0].map(cell => cell.trim().toLowerCase())
  const findColumnIndex = (candidates: string[]): number =>
    headers.findIndex(header => candidates.includes(header))

  const listIndex = findColumnIndex(['listtitle', 'list_title', 'list', 'lista'])
  const titleIndex = findColumnIndex([
    'cardtitle',
    'card_title',
    'title',
    'card',
    'titulo',
    'tarjeta'
  ])
  const descIndex = findColumnIndex(['description', 'descripcion'])
  const dueIndex = findColumnIndex(['duedate', 'due_date', 'fecha_limite'])
  const startIndex = findColumnIndex(['startdate', 'start_date', 'fecha_inicio'])
  const doneIndex = findColumnIndex(['isdone', 'is_done', 'completed', 'completada'])
  const labelsIndex = findColumnIndex(['labels', 'etiquetas'])
  const archivedIndex = findColumnIndex(['isarchived', 'is_archived', 'archivada'])

  if (titleIndex < 0) {
    throw new AppError({
      statusCode: 400,
      code: 'CSV_MISSING_TITLE_COLUMN',
      message: 'El archivo CSV debe incluir una columna "cardTitle" o "title".'
    })
  }

  const parsedRows: ParsedCsvCardRow[] = []
  for (let rowIdx = 1; rowIdx < records.length; rowIdx += 1) {
    const row = records[rowIdx]
    const rawCardTitle = (row[titleIndex] ?? '').trim()
    if (rawCardTitle.length === 0) {
      continue
    }

    const rawListTitle = listIndex >= 0 ? (row[listIndex] ?? '').trim() : ''
    const rawDescription = descIndex >= 0 ? (row[descIndex] ?? '').trim() : ''
    const rawDue = dueIndex >= 0 ? (row[dueIndex] ?? '').trim() : ''
    const rawStart = startIndex >= 0 ? (row[startIndex] ?? '').trim() : ''
    const rawLabels = labelsIndex >= 0 ? (row[labelsIndex] ?? '').trim() : ''

    const labelNames =
      rawLabels.length > 0
        ? rawLabels
            .split(/[|;]/)
            .map(name => name.trim())
            .filter(name => name.length > 0)
            .slice(0, 20)
        : []

    parsedRows.push({
      listTitle: (rawListTitle.length > 0 ? rawListTitle : 'Importadas').slice(0, 180),
      cardTitle: rawCardTitle.slice(0, 255),
      description: rawDescription.length > 0 ? rawDescription : null,
      dueDate: rawDue.length > 0 ? rawDue : null,
      startDate: rawStart.length > 0 ? rawStart : null,
      isDone: doneIndex >= 0 ? parseOptionalBoolean(row[doneIndex]) : false,
      labelNames,
      isArchived: archivedIndex >= 0 ? parseOptionalBoolean(row[archivedIndex]) : false
    })
  }

  if (parsedRows.length === 0) {
    throw new AppError({
      statusCode: 400,
      code: 'EMPTY_CSV_IMPORT',
      message: 'No se encontraron tarjetas válidas para importar en el archivo CSV.'
    })
  }

  return parsedRows
}

const buildJsonPayloadFromCsv = (
  csvContent: string,
  overrideTitle?: string,
  overrideVisibility?: BoardVisibility
): BoardJsonExportPayload => {
  const parsedCards = parseCsvCards(csvContent)
  if (parsedCards.length > maxImportCards) {
    throw new AppError({
      statusCode: 400,
      code: 'IMPORT_LIMIT_EXCEEDED',
      message: `La importación admite como máximo ${maxImportCards} tarjetas por tablero.`
    })
  }

  const labelSet = new Map<string, ExportedBoardLabel>()
  const listsByName = new Map<string, ExportedBoardList>()

  for (const row of parsedCards) {
    for (const labelName of row.labelNames) {
      const key = labelName.toLowerCase()
      if (!labelSet.has(key) && labelSet.size < maxImportLabels) {
        const colorKey = defaultCsvLabelPalette[labelSet.size % defaultCsvLabelPalette.length]
        labelSet.set(key, { name: labelName.slice(0, 80), colorKey })
      }
    }

    let listEntry = listsByName.get(row.listTitle)
    if (!listEntry) {
      listEntry = {
        title: row.listTitle,
        position: (listsByName.size + 1) * defaultPositionStep,
        colorKey: 'default',
        wipLimit: null,
        isArchived: false,
        cards: []
      }
      listsByName.set(row.listTitle, listEntry)
    }

    listEntry.cards.push({
      title: row.cardTitle,
      description: row.description,
      position: (listEntry.cards.length + 1) * defaultPositionStep,
      isDone: row.isDone,
      startDate: row.startDate,
      dueDate: row.dueDate,
      locationName: null,
      locationLat: null,
      locationLng: null,
      isArchived: row.isArchived,
      labelNames: row.labelNames,
      checklists: [],
      customFields: []
    })
  }

  const lists = Array.from(listsByName.values())
  if (lists.length > maxImportLists) {
    throw new AppError({
      statusCode: 400,
      code: 'IMPORT_LIMIT_EXCEEDED',
      message: `La importación admite como máximo ${maxImportLists} listas por tablero.`
    })
  }

  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    board: {
      title: (overrideTitle ?? 'Tablero importado').trim().slice(0, 180),
      description: null,
      visibility: overrideVisibility ?? 'workspace',
      backgroundType: 'gradient',
      backgroundValue: defaultBoardBackground
    },
    labels: Array.from(labelSet.values()),
    customFieldDefinitions: [],
    lists
  }
}

const renderBoardCsv = (payload: BoardJsonExportPayload): string => {
  const headerColumns = [
    'listTitle',
    'cardTitle',
    'description',
    'dueDate',
    'startDate',
    'isDone',
    'labels',
    'isArchived'
  ]
  const lines: string[] = [headerColumns.join(',')]

  for (const list of payload.lists) {
    for (const card of list.cards) {
      const cells = [
        sanitizeCsvCell(list.title),
        sanitizeCsvCell(card.title),
        sanitizeCsvCell(card.description),
        sanitizeCsvCell(card.dueDate),
        sanitizeCsvCell(card.startDate),
        sanitizeCsvCell(card.isDone ? 'true' : 'false'),
        sanitizeCsvCell(card.labelNames.join('|')),
        sanitizeCsvCell(card.isArchived ? 'true' : 'false')
      ]
      lines.push(cells.join(','))
    }
  }

  return lines.join('\r\n')
}

export const exportBoardData = async (
  boardId: string,
  format: BoardExportFormat,
  user: AuthUser,
  deps?: ImportExportServiceDependencies
): Promise<BoardExportResult> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardAccess(boardId, user, undefined, pool)

  const [labelRows] = await pool.execute<ExportLabelRow[]>(
    `SELECT id, name, color_key
     FROM labels
     WHERE board_id = ?
     ORDER BY created_at ASC
     LIMIT ${maxExportLabels}`,
    [boardId]
  )

  const [cfDefRows] = await pool.execute<ViewCustomFieldDefRow[]>(
    `SELECT id, board_id, name, field_type, options_json, show_on_front, position
     FROM custom_field_definitions
     WHERE board_id = ?
     ORDER BY position ASC
     LIMIT ${maxExportCustomFields}`,
    [boardId]
  )

  const [listRows] = await pool.execute<ExportListRow[]>(
    `SELECT id, title, position, color_key, wip_limit, is_archived
     FROM lists
     WHERE board_id = ?
     ORDER BY position ASC
     LIMIT ${maxExportLists}`,
    [boardId]
  )

  const [cardRows] = await pool.execute<ExportCardRow[]>(
    `SELECT id, list_id, title, description, position, is_done, start_date, due_date,
            location_name, location_lat, location_lng, is_archived
     FROM cards
     WHERE board_id = ?
     ORDER BY position ASC
     LIMIT ${maxExportCards}`,
    [boardId]
  )

  const cardIds = cardRows.map(row => row.id)
  const cardLabelsMap = new Map<string, string[]>()
  const checklistsByCardMap = new Map<string, ExportedBoardChecklist[]>()
  const cfValuesByCardMap = new Map<string, ExportedBoardCustomFieldValue[]>()

  if (cardIds.length > 0) {
    const cardPlaceholders = buildInPlaceholders(cardIds.length)

    const [cardLabelRows] = await pool.execute<CardLabelJoinRow[]>(
      `SELECT cl.card_id, lb.id AS label_id, lb.name, lb.color_key
       FROM card_labels cl
       INNER JOIN labels lb ON lb.id = cl.label_id
       WHERE cl.card_id IN (${cardPlaceholders})
       LIMIT ${maxExportCards * 10}`,
      cardIds
    )

    for (const row of cardLabelRows) {
      const list = cardLabelsMap.get(row.card_id) ?? []
      if (row.name.trim().length > 0) {
        list.push(row.name)
      }
      cardLabelsMap.set(row.card_id, list)
    }

    const [checklistRows] = await pool.execute<ExportChecklistRow[]>(
      `SELECT id, card_id, title, position
       FROM checklists
       WHERE card_id IN (${cardPlaceholders})
       ORDER BY position ASC
       LIMIT ${maxExportChecklists}`,
      cardIds
    )

    const checklistIds = checklistRows.map(row => row.id)
    const itemsByChecklistMap = new Map<string, ExportChecklistItemRow[]>()

    if (checklistIds.length > 0) {
      const [itemRows] = await pool.execute<ExportChecklistItemRow[]>(
        `SELECT id, checklist_id, title, is_completed, position, due_date
         FROM checklist_items
         WHERE checklist_id IN (${buildInPlaceholders(checklistIds.length)})
         ORDER BY position ASC
         LIMIT ${maxExportChecklistItems}`,
        checklistIds
      )

      for (const item of itemRows) {
        const list = itemsByChecklistMap.get(item.checklist_id) ?? []
        list.push(item)
        itemsByChecklistMap.set(item.checklist_id, list)
      }
    }

    for (const checklist of checklistRows) {
      const items = (itemsByChecklistMap.get(checklist.id) ?? []).map(item => ({
        title: item.title,
        isCompleted: item.is_completed === 1,
        position: Number(item.position),
        dueDate: item.due_date ? toIsoDateString(item.due_date) : null
      }))

      const cardChecklists = checklistsByCardMap.get(checklist.card_id) ?? []
      cardChecklists.push({
        title: checklist.title,
        position: Number(checklist.position),
        items
      })
      checklistsByCardMap.set(checklist.card_id, cardChecklists)
    }

    const [cfValRows] = await pool.execute<ViewCustomFieldValRow[]>(
      `SELECT cfv.card_id, cfv.field_id, cfd.name AS field_name, cfd.field_type,
              cfv.value_text, cfv.value_number, cfv.value_date, cfv.value_boolean
       FROM custom_field_values cfv
       INNER JOIN custom_field_definitions cfd ON cfd.id = cfv.field_id
       WHERE cfv.card_id IN (${cardPlaceholders})
       LIMIT ${maxExportChecklistItems}`,
      cardIds
    )

    for (const val of cfValRows) {
      const list = cfValuesByCardMap.get(val.card_id) ?? []
      list.push({
        fieldName: val.field_name,
        valueText: val.value_text,
        valueNumber: toNullableNumber(val.value_number),
        valueDate: val.value_date ? toIsoDateString(val.value_date) : null,
        valueBoolean: val.value_boolean === null ? null : val.value_boolean === 1
      })
      cfValuesByCardMap.set(val.card_id, list)
    }
  }

  const cardsByListMap = new Map<string, ExportedBoardCard[]>()
  for (const card of cardRows) {
    const listCards = cardsByListMap.get(card.list_id) ?? []
    listCards.push({
      title: card.title,
      description: card.description,
      position: Number(card.position),
      isDone: card.is_done === 1,
      startDate: card.start_date ? toIsoDateString(card.start_date) : null,
      dueDate: card.due_date ? toIsoDateString(card.due_date) : null,
      locationName: card.location_name,
      locationLat: toNullableNumber(card.location_lat),
      locationLng: toNullableNumber(card.location_lng),
      isArchived: card.is_archived === 1,
      labelNames: cardLabelsMap.get(card.id) ?? [],
      checklists: checklistsByCardMap.get(card.id) ?? [],
      customFields: cfValuesByCardMap.get(card.id) ?? []
    })
    cardsByListMap.set(card.list_id, listCards)
  }

  const exportedLists: ExportedBoardList[] = listRows.map(list => ({
    title: list.title,
    position: Number(list.position),
    colorKey: list.color_key,
    wipLimit: list.wip_limit,
    isArchived: list.is_archived === 1,
    cards: cardsByListMap.get(list.id) ?? []
  }))

  const exportedLabels: ExportedBoardLabel[] = labelRows.map(label => ({
    name: label.name,
    colorKey: label.color_key
  }))

  const exportedCustomFields: ExportedBoardCustomFieldDefinition[] = cfDefRows.map(def => ({
    name: def.name,
    fieldType: def.field_type,
    options: parseCustomFieldOptions(def.options_json),
    showOnFront: def.show_on_front === 1,
    position: Number(def.position)
  }))

  const jsonPayload: BoardJsonExportPayload = {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    board: {
      title: access.board.title,
      description: access.board.description,
      visibility: access.board.visibility,
      backgroundType: access.board.backgroundType,
      backgroundValue: access.board.backgroundValue
    },
    labels: exportedLabels,
    customFieldDefinitions: exportedCustomFields,
    lists: exportedLists
  }

  const slug = sanitizeDownloadSlug(access.board.title)
  if (format === 'csv') {
    return {
      format: 'csv',
      filename: `${slug}.csv`,
      contentType: 'text/csv; charset=utf-8',
      csv: renderBoardCsv(jsonPayload)
    }
  }

  return {
    format: 'json',
    filename: `${slug}.json`,
    contentType: 'application/json; charset=utf-8',
    json: jsonPayload
  }
}

export const importBoardToWorkspace = async (
  workspaceId: string,
  user: AuthUser,
  input: ImportBoardInput,
  deps?: ImportExportServiceDependencies
): Promise<ImportBoardResult> => {
  const pool = deps?.pool ?? getPool()
  const wsAccess = await assertWorkspaceAccess(workspaceId, user, undefined, pool)

  if (!wsAccess.canCreateBoards) {
    throw new AppError({
      statusCode: 403,
      code: 'BOARD_CREATION_FORBIDDEN',
      message: 'No tienes permisos para crear tableros en este espacio de trabajo.'
    })
  }

  const [countRows] = await pool.execute<CountResultRow[]>(
    'SELECT COUNT(*) AS total FROM boards WHERE workspace_id = ? AND is_closed = 0 LIMIT 1',
    [workspaceId]
  )
  const openBoardsCount = Number(countRows[0]?.total ?? 0)
  const boardsQuota = evaluateQuotaAccess(wsAccess.workspace.planTier, 'boards', openBoardsCount, 1)
  if (!boardsQuota.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: boardsQuota.reason,
      requiredPlan: boardsQuota.requiredPlan ?? 'standard'
    })
  }

  let normalizedPayload: BoardJsonExportPayload
  if (input.format === 'csv') {
    if (!input.csvContent || input.csvContent.trim().length === 0) {
      throw new AppError({
        statusCode: 400,
        code: 'EMPTY_CSV_IMPORT',
        message: 'Debes proporcionar el contenido CSV para importar el tablero.'
      })
    }
    normalizedPayload = buildJsonPayloadFromCsv(input.csvContent, input.title, input.visibility)
  } else {
    if (!input.data) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_JSON_IMPORT',
        message: 'Debes proporcionar los datos JSON del tablero a importar.'
      })
    }
    normalizedPayload = input.data
  }

  if (normalizedPayload.lists.length > maxImportLists) {
    throw new AppError({
      statusCode: 400,
      code: 'IMPORT_LIMIT_EXCEEDED',
      message: `La importación admite como máximo ${maxImportLists} listas por tablero.`
    })
  }

  const totalCardsCount = normalizedPayload.lists.reduce((sum, list) => sum + list.cards.length, 0)
  if (totalCardsCount > maxImportCards) {
    throw new AppError({
      statusCode: 400,
      code: 'IMPORT_LIMIT_EXCEEDED',
      message: `La importación admite como máximo ${maxImportCards} tarjetas por tablero.`
    })
  }

  const canImportCustomFields = evaluateFeatureAccess(
    wsAccess.workspace.planTier,
    'customFields'
  ).allowed

  const boardId = crypto.randomUUID()
  const boardTitle = (input.title ?? normalizedPayload.board.title).trim().slice(0, 180)
  const boardDescription = normalizedPayload.board.description
  const boardVisibility: BoardVisibility =
    input.visibility ?? normalizedPayload.board.visibility ?? 'workspace'
  const backgroundType: DbBoardBackgroundType = normalizedPayload.board.backgroundType ?? 'gradient'
  const backgroundValue = normalizedPayload.board.backgroundValue || defaultBoardBackground
  const publicShareToken =
    boardVisibility === 'public' ? crypto.randomBytes(16).toString('hex') : null

  const labelRowsToInsert: ImportLabelRowToInsert[] = []
  const labelIdByName = new Map<string, string>()

  for (const label of normalizedPayload.labels.slice(0, maxImportLabels)) {
    const cleanName = label.name.trim().slice(0, 80)
    const id = crypto.randomUUID()
    labelRowsToInsert.push({
      id,
      name: cleanName,
      colorKey: label.colorKey.trim().slice(0, 32) || 'blue'
    })
    if (cleanName.length > 0 && !labelIdByName.has(cleanName.toLowerCase())) {
      labelIdByName.set(cleanName.toLowerCase(), id)
    }
  }

  const cfDefRowsToInsert: ImportCustomFieldDefRowToInsert[] = []
  const cfDefIdByName = new Map<string, string>()

  if (canImportCustomFields) {
    for (const def of normalizedPayload.customFieldDefinitions.slice(0, maxImportCustomFields)) {
      const cleanName = def.name.trim().slice(0, 120)
      if (cleanName.length === 0 || cfDefIdByName.has(cleanName.toLowerCase())) {
        continue
      }
      const id = crypto.randomUUID()
      cfDefIdByName.set(cleanName.toLowerCase(), id)
      cfDefRowsToInsert.push({
        id,
        name: cleanName,
        fieldType: def.fieldType,
        optionsJson: def.options ? JSON.stringify(def.options) : null,
        showOnFront: def.showOnFront ? 1 : 0,
        position: def.position
      })
    }
  }

  const listRowsToInsert: ImportListRowToInsert[] = []
  const cardRowsToInsert: ImportCardRowToInsert[] = []
  const cardLabelLinks: ImportCardLabelLink[] = []
  const checklistRowsToInsert: ImportChecklistRowToInsert[] = []
  const checklistItemRowsToInsert: ImportChecklistItemRowToInsert[] = []
  const cfValueRowsToInsert: ImportCustomFieldValueRowToInsert[] = []

  normalizedPayload.lists.forEach((list, listIdx) => {
    const listId = crypto.randomUUID()
    listRowsToInsert.push({
      id: listId,
      title: list.title.trim().slice(0, 180) || `Lista ${listIdx + 1}`,
      position: list.position || (listIdx + 1) * defaultPositionStep,
      colorKey: list.colorKey.trim().slice(0, 32) || 'default',
      wipLimit: list.wipLimit,
      isArchived: list.isArchived ? 1 : 0
    })

    list.cards.forEach((card, cardIdx) => {
      const cardId = crypto.randomUUID()
      cardRowsToInsert.push({
        id: cardId,
        listId,
        title: card.title.trim().slice(0, 255) || `Tarjeta ${cardIdx + 1}`,
        description: card.description,
        position: card.position || (cardIdx + 1) * defaultPositionStep,
        isDone: card.isDone ? 1 : 0,
        startDate: parseOptionalIsoDate(card.startDate),
        dueDate: parseOptionalIsoDate(card.dueDate),
        locationName: card.locationName,
        locationLat: card.locationLat,
        locationLng: card.locationLng,
        isArchived: card.isArchived ? 1 : 0
      })

      const assignedLabels = new Set<string>()
      for (const labelName of card.labelNames) {
        const labelId = labelIdByName.get(labelName.trim().toLowerCase())
        if (labelId && !assignedLabels.has(labelId)) {
          assignedLabels.add(labelId)
          cardLabelLinks.push({ cardId, labelId })
        }
      }

      for (const checklist of card.checklists) {
        if (checklistRowsToInsert.length >= maxImportChecklists) {
          break
        }
        const checklistId = crypto.randomUUID()
        checklistRowsToInsert.push({
          id: checklistId,
          cardId,
          title: checklist.title.trim().slice(0, 180) || 'Checklist',
          position: checklist.position || defaultPositionStep
        })

        for (const item of checklist.items) {
          if (checklistItemRowsToInsert.length >= maxImportChecklistItems) {
            break
          }
          checklistItemRowsToInsert.push({
            id: crypto.randomUUID(),
            checklistId,
            title: item.title.trim().slice(0, 255) || 'Elemento',
            isCompleted: item.isCompleted ? 1 : 0,
            position: item.position || defaultPositionStep,
            dueDate: parseOptionalIsoDate(item.dueDate)
          })
        }
      }

      if (canImportCustomFields) {
        const assignedFields = new Set<string>()
        for (const cfVal of card.customFields) {
          const fieldId = cfDefIdByName.get(cfVal.fieldName.trim().toLowerCase())
          if (fieldId && !assignedFields.has(fieldId)) {
            assignedFields.add(fieldId)
            cfValueRowsToInsert.push({
              cardId,
              fieldId,
              valueText: cfVal.valueText,
              valueNumber: cfVal.valueNumber,
              valueDate: parseOptionalIsoDate(cfVal.valueDate),
              valueBoolean: cfVal.valueBoolean === null ? null : cfVal.valueBoolean ? 1 : 0
            })
          }
        }
      }
    })
  })

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    await connection.execute(
      `INSERT INTO boards (
         id, workspace_id, collection_id, title, description, visibility, public_share_token,
         background_type, background_value, is_closed, closed_at, is_template,
         template_category, template_visibility, allow_comments_scope, allow_members_scope,
         allow_invitations_scope, show_card_covers, voting_enabled, created_by,
         created_at, updated_at
       ) VALUES (
         ?, ?, NULL, ?, ?, ?, ?,
         ?, ?, 0, NULL, 0,
         NULL, NULL, 'members', 'all_members',
         'admins_only', 1, 0, ?,
         UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
       )`,
      [
        boardId,
        workspaceId,
        boardTitle,
        boardDescription,
        boardVisibility,
        publicShareToken,
        backgroundType,
        backgroundValue,
        user.id
      ]
    )

    await connection.execute(
      `INSERT INTO board_members (board_id, user_id, role, joined_at)
       VALUES (?, ?, 'admin', UTC_TIMESTAMP(3))`,
      [boardId, user.id]
    )

    if (labelRowsToInsert.length > 0) {
      const placeholders: string[] = []
      const params: SqlParamValue[] = []
      for (const label of labelRowsToInsert) {
        placeholders.push('(?, ?, ?, ?, UTC_TIMESTAMP(3))')
        params.push(label.id, boardId, label.name, label.colorKey)
      }
      await connection.execute(
        `INSERT INTO labels (id, board_id, name, color_key, created_at)
         VALUES ${placeholders.join(', ')}`,
        params
      )
    }

    if (cfDefRowsToInsert.length > 0) {
      const placeholders: string[] = []
      const params: SqlParamValue[] = []
      for (const def of cfDefRowsToInsert) {
        placeholders.push('(?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))')
        params.push(
          def.id,
          boardId,
          def.name,
          def.fieldType,
          def.optionsJson,
          def.showOnFront,
          def.position
        )
      }
      await connection.execute(
        `INSERT INTO custom_field_definitions (
           id, board_id, name, field_type, options_json, show_on_front, position, created_at
         ) VALUES ${placeholders.join(', ')}`,
        params
      )
    }

    if (listRowsToInsert.length > 0) {
      const placeholders: string[] = []
      const params: SqlParamValue[] = []
      for (const list of listRowsToInsert) {
        placeholders.push(
          `(?, ?, ?, ?, ?, ?, ?, ${list.isArchived === 1 ? 'UTC_TIMESTAMP(3)' : 'NULL'}, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`
        )
        params.push(
          list.id,
          boardId,
          list.title,
          list.position,
          list.colorKey,
          list.wipLimit,
          list.isArchived
        )
      }
      await connection.execute(
        `INSERT INTO lists (
           id, board_id, title, position, color_key, wip_limit, is_archived,
           archived_at, created_at, updated_at
         ) VALUES ${placeholders.join(', ')}`,
        params
      )
    }

    if (cardRowsToInsert.length > 0) {
      const placeholders: string[] = []
      const params: SqlParamValue[] = []
      for (const card of cardRowsToInsert) {
        placeholders.push(
          `(?, ?, ?, ?, ?, ?, 'standard', NULL, 0, ?, ${card.isDone === 1 ? 'UTC_TIMESTAMP(3)' : 'NULL'}, ?, ?, NULL, 'none', NULL, 'header', ?, ?, ?, ?, ${card.isArchived === 1 ? 'UTC_TIMESTAMP(3)' : 'NULL'}, 1, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`
        )
        params.push(
          card.id,
          boardId,
          card.listId,
          card.title,
          card.description,
          card.position,
          card.isDone,
          card.startDate,
          card.dueDate,
          card.locationName,
          card.locationLat,
          card.locationLng,
          card.isArchived,
          user.id
        )
      }
      await connection.execute(
        `INSERT INTO cards (
           id, board_id, list_id, title, description, position, card_type, link_url,
           is_separator, is_done, done_at, start_date, due_date, due_reminder_minutes,
           cover_type, cover_value, cover_size, location_name, location_lat, location_lng,
           is_archived, archived_at, version, created_by, created_at, updated_at
         ) VALUES ${placeholders.join(', ')}`,
        params
      )
    }

    if (cardLabelLinks.length > 0) {
      const placeholders: string[] = []
      const params: SqlParamValue[] = []
      for (const link of cardLabelLinks) {
        placeholders.push('(?, ?)')
        params.push(link.cardId, link.labelId)
      }
      await connection.execute(
        `INSERT IGNORE INTO card_labels (card_id, label_id) VALUES ${placeholders.join(', ')}`,
        params
      )
    }

    if (checklistRowsToInsert.length > 0) {
      const placeholders: string[] = []
      const params: SqlParamValue[] = []
      for (const ch of checklistRowsToInsert) {
        placeholders.push('(?, ?, ?, ?, UTC_TIMESTAMP(3))')
        params.push(ch.id, ch.cardId, ch.title, ch.position)
      }
      await connection.execute(
        `INSERT INTO checklists (id, card_id, title, position, created_at)
         VALUES ${placeholders.join(', ')}`,
        params
      )
    }

    if (checklistItemRowsToInsert.length > 0) {
      const placeholders: string[] = []
      const params: SqlParamValue[] = []
      for (const item of checklistItemRowsToInsert) {
        placeholders.push('(?, ?, ?, ?, ?, NULL, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
        params.push(
          item.id,
          item.checklistId,
          item.title,
          item.isCompleted,
          item.position,
          item.dueDate
        )
      }
      await connection.execute(
        `INSERT INTO checklist_items (
           id, checklist_id, title, is_completed, position, assignee_id, due_date, created_at, updated_at
         ) VALUES ${placeholders.join(', ')}`,
        params
      )
    }

    if (cfValueRowsToInsert.length > 0) {
      const placeholders: string[] = []
      const params: SqlParamValue[] = []
      for (const val of cfValueRowsToInsert) {
        placeholders.push('(?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))')
        params.push(
          val.cardId,
          val.fieldId,
          val.valueText,
          val.valueNumber,
          val.valueDate,
          val.valueBoolean
        )
      }
      await connection.execute(
        `INSERT INTO custom_field_values (
           card_id, field_id, value_text, value_number, value_date, value_boolean, updated_at
         ) VALUES ${placeholders.join(', ')}`,
        params
      )
    }

    await recordActivityLog(
      {
        workspaceId,
        boardId,
        actorId: user.id,
        actionType: 'board.imported',
        summary: `${user.fullName} importó el tablero "${boardTitle}" (${input.format.toUpperCase()}).`,
        metadata: {
          format: input.format,
          listsCreated: listRowsToInsert.length,
          cardsCreated: cardRowsToInsert.length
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

  const nowIso = new Date().toISOString()
  const createdBoard: BoardRecordSummary = {
    id: boardId,
    workspaceId,
    collectionId: null,
    title: boardTitle,
    description: boardDescription,
    visibility: boardVisibility,
    publicShareToken,
    backgroundType,
    backgroundValue,
    isClosed: false,
    closedAt: null,
    isTemplate: false,
    templateCategory: null,
    templateVisibility: null,
    settings: {
      allowCommentsScope: 'members',
      allowMembersScope: 'all_members',
      allowInvitationsScope: 'admins_only',
      showCardCovers: true,
      votingEnabled: false
    },
    createdBy: user.id,
    createdAt: nowIso,
    updatedAt: nowIso
  }

  return {
    board: createdBoard,
    listsCreated: listRowsToInsert.length,
    cardsCreated: cardRowsToInsert.length,
    labelsCreated: labelRowsToInsert.length,
    checklistsCreated: checklistRowsToInsert.length,
    checklistItemsCreated: checklistItemRowsToInsert.length
  }
}
