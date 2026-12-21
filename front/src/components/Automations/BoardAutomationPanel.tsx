import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiAlertTriangle,
  FiClock,
  FiEdit2,
  FiPause,
  FiPlay,
  FiPlus,
  FiTrash2,
  FiZap
} from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { Loader } from '@/components/General/Loader'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  createAutomationRule,
  deleteAutomationRule,
  fetchBoardAutomations,
  runAutomationRule,
  runScheduledAutomations,
  updateAutomationRule
} from '@/store/slices/automationSlice'
import type { BadgeTone } from '@/types/components'
import type {
  AutomationAction,
  AutomationActionDraft,
  AutomationActionOption,
  AutomationActionType,
  AutomationButtonColorKey,
  AutomationCondition,
  AutomationConditionDraft,
  AutomationConditionOption,
  AutomationConditionType,
  AutomationRuleItem,
  AutomationRunStatus,
  AutomationSortBy,
  AutomationSortByOption,
  AutomationSortDirection,
  AutomationTriggerConfig,
  AutomationTriggerOption,
  AutomationTriggerType,
  BoardAutomationPanelProps
} from '@/types/inboxPlannerAutomation'
import type { PlanTier } from '@/types/ui'

const triggerOptions: AutomationTriggerOption[] = [
  { value: 'card_added_to_list', labelKey: 'automation.trigger.card_added_to_list' },
  { value: 'card_moved_to_list', labelKey: 'automation.trigger.card_moved_to_list' },
  { value: 'card_marked_done', labelKey: 'automation.trigger.card_marked_done' },
  { value: 'card_label_added', labelKey: 'automation.trigger.card_label_added' },
  { value: 'card_due_soon', labelKey: 'automation.trigger.card_due_soon' },
  { value: 'schedule_daily_sort', labelKey: 'automation.trigger.schedule_daily_sort' },
  {
    value: 'schedule_weekly_monday_sort',
    labelKey: 'automation.trigger.schedule_weekly_monday_sort'
  },
  { value: 'card_button', labelKey: 'automation.trigger.card_button' },
  { value: 'board_button', labelKey: 'automation.trigger.board_button' }
]

const conditionOptions: AutomationConditionOption[] = [
  { value: 'listIdEquals', labelKey: 'automation.condition.listIdEquals' },
  { value: 'hasLabelId', labelKey: 'automation.condition.hasLabelId' },
  { value: 'titleContains', labelKey: 'automation.condition.titleContains' },
  { value: 'isDoneEquals', labelKey: 'automation.condition.isDoneEquals' },
  { value: 'hasDueDate', labelKey: 'automation.condition.hasDueDate' }
]

const actionOptions: AutomationActionOption[] = [
  { value: 'move_card_to_list', labelKey: 'automation.action.move_card_to_list' },
  { value: 'add_label', labelKey: 'automation.action.add_label' },
  { value: 'assign_member', labelKey: 'automation.action.assign_member' },
  { value: 'set_due_in_days', labelKey: 'automation.action.set_due_in_days' },
  { value: 'mark_done', labelKey: 'automation.action.mark_done' },
  { value: 'sort_list', labelKey: 'automation.action.sort_list' },
  { value: 'add_checklist', labelKey: 'automation.action.add_checklist' },
  { value: 'notify_members', labelKey: 'automation.action.notify_members' }
]

const sortByOptions: AutomationSortByOption[] = [
  { value: 'created_at', labelKey: 'automation.sort.created_at' },
  { value: 'title', labelKey: 'automation.sort.title' },
  { value: 'due_date', labelKey: 'automation.sort.due_date' },
  { value: 'votes', labelKey: 'automation.sort.votes' }
]

const buttonColorOptions: AutomationButtonColorKey[] = ['indigo', 'emerald', 'amber', 'rose', 'sky']

const runStatusToneMap: Record<AutomationRunStatus, BadgeTone> = {
  success: 'success',
  skipped: 'neutral',
  failed: 'danger',
  quota_blocked: 'warning'
}

const createDraftId = (prefix: string): string =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

const buildEmptyConditionDraft = (
  defaultListId: string,
  defaultLabelId: string
): AutomationConditionDraft => ({
  id: createDraftId('cond'),
  type: 'listIdEquals',
  listId: defaultListId,
  labelId: defaultLabelId,
  text: '',
  boolValue: true
})

const buildEmptyActionDraft = (
  defaultListId: string,
  defaultLabelId: string,
  defaultMemberId: string
): AutomationActionDraft => ({
  id: createDraftId('act'),
  type: 'move_card_to_list',
  listId: defaultListId,
  labelId: defaultLabelId,
  userId: defaultMemberId,
  days: 3,
  boolValue: true,
  sortBy: 'due_date',
  sortDirection: 'asc',
  checklistTitle: '',
  checklistItemsText: '',
  notifyMessage: ''
})

const mapConditionToDraft = (
  condition: AutomationCondition,
  defaultListId: string,
  defaultLabelId: string
): AutomationConditionDraft => {
  const base = buildEmptyConditionDraft(defaultListId, defaultLabelId)
  if (condition.type === 'listIdEquals') {
    return { ...base, type: condition.type, listId: condition.listId }
  }
  if (condition.type === 'hasLabelId') {
    return { ...base, type: condition.type, labelId: condition.labelId }
  }
  if (condition.type === 'titleContains') {
    return { ...base, type: condition.type, text: condition.text }
  }
  return { ...base, type: condition.type, boolValue: condition.value }
}

const mapActionToDraft = (
  action: AutomationAction,
  defaultListId: string,
  defaultLabelId: string,
  defaultMemberId: string
): AutomationActionDraft => {
  const base = buildEmptyActionDraft(defaultListId, defaultLabelId, defaultMemberId)
  switch (action.type) {
    case 'move_card_to_list':
      return { ...base, type: action.type, listId: action.listId }
    case 'add_label':
      return { ...base, type: action.type, labelId: action.labelId }
    case 'assign_member':
      return { ...base, type: action.type, userId: action.userId }
    case 'set_due_in_days':
      return { ...base, type: action.type, days: action.days }
    case 'mark_done':
      return { ...base, type: action.type, boolValue: action.value ?? true }
    case 'sort_list':
      return {
        ...base,
        type: action.type,
        listId: action.listId ?? defaultListId,
        sortBy: action.sortBy,
        sortDirection: action.direction ?? 'asc'
      }
    case 'add_checklist':
      return {
        ...base,
        type: action.type,
        checklistTitle: action.title,
        checklistItemsText: (action.items ?? []).join('\n')
      }
    case 'notify_members':
      return { ...base, type: action.type, notifyMessage: action.message }
  }
}

const computeQuotaStep = (used: number, limit: number | null, isUnlimited: boolean): number => {
  if (isUnlimited || limit === null || limit <= 0) {
    return 0
  }
  const percent = Math.min(100, Math.max(0, (used / limit) * 100))
  return Math.round(percent / 5) * 5
}

const resolveNextUpgradePlan = (tier: PlanTier): PlanTier | null => {
  if (tier === 'free') {
    return 'standard'
  }
  if (tier === 'standard') {
    return 'premium'
  }
  return null
}

export const BoardAutomationPanel = ({
  boardId,
  lists,
  labels,
  members,
  canWrite,
  canManageBoard,
  workspacePlanTier,
  automationPreset,
  onBoardMutated,
  onRequestUpgrade
}: BoardAutomationPanelProps) => {
  const dispatch = useAppDispatch()
  const { language, t } = useTranslate()

  const automationBoardId = useAppSelector(state => state.automation.boardId)
  const rules = useAppSelector(state => state.automation.rules)
  const quota = useAppSelector(state => state.automation.quota)
  const recentRuns = useAppSelector(state => state.automation.recentRuns)
  const loading = useAppSelector(state => state.automation.loading)
  const submitting = useAppSelector(state => state.automation.submitting)
  const runningRuleId = useAppSelector(state => state.automation.runningRuleId)
  const error = useAppSelector(state => state.automation.error)

  const automationBoardIdRef = useRef(automationBoardId)
  automationBoardIdRef.current = automationBoardId
  const loadingRef = useRef(loading)
  loadingRef.current = loading
  const abortedInCleanupRef = useRef(false)
  const listsRef = useRef(lists)
  listsRef.current = lists

  const defaultListId = lists[0]?.id ?? ''
  const defaultLabelId = labels[0]?.id ?? ''
  const defaultMemberId = members[0]?.userId ?? ''

  const [builderOpen, setBuilderOpen] = useState(false)
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null)
  const [ruleName, setRuleName] = useState('')
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('card_added_to_list')
  const [triggerListId, setTriggerListId] = useState(defaultListId)
  const [triggerLabelId, setTriggerLabelId] = useState(defaultLabelId)
  const [triggerSortBy, setTriggerSortBy] = useState<AutomationSortBy>('due_date')
  const [triggerDirection, setTriggerDirection] = useState<AutomationSortDirection>('asc')
  const [triggerWithinHours, setTriggerWithinHours] = useState(24)
  const [triggerButtonLabel, setTriggerButtonLabel] = useState('')
  const [triggerButtonColor, setTriggerButtonColor] = useState<AutomationButtonColorKey>('indigo')
  const [conditions, setConditions] = useState<AutomationConditionDraft[]>([])
  const [actions, setActions] = useState<AutomationActionDraft[]>(() => [
    buildEmptyActionDraft(defaultListId, defaultLabelId, defaultMemberId)
  ])
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    const shouldSkipDuplicate =
      !abortedInCleanupRef.current &&
      (automationBoardIdRef.current === boardId || loadingRef.current)
    abortedInCleanupRef.current = false
    if (shouldSkipDuplicate) {
      return undefined
    }
    const request = dispatch(fetchBoardAutomations(boardId))
    return () => {
      abortedInCleanupRef.current = true
      request.abort()
    }
  }, [boardId, dispatch])

  useEffect(() => {
    if (!triggerListId && defaultListId) {
      setTriggerListId(defaultListId)
    }
    if (!triggerLabelId && defaultLabelId) {
      setTriggerLabelId(defaultLabelId)
    }
  }, [defaultLabelId, defaultListId, triggerLabelId, triggerListId])

  const resetBuilder = useCallback(() => {
    setEditingRuleId(null)
    setRuleName('')
    setTriggerType('card_added_to_list')
    setTriggerListId(defaultListId)
    setTriggerLabelId(defaultLabelId)
    setTriggerSortBy('due_date')
    setTriggerDirection('asc')
    setTriggerWithinHours(24)
    setTriggerButtonLabel('')
    setTriggerButtonColor('indigo')
    setConditions([])
    setActions([buildEmptyActionDraft(defaultListId, defaultLabelId, defaultMemberId)])
    setFormError(null)
  }, [defaultLabelId, defaultListId, defaultMemberId])

  useEffect(() => {
    if (!automationPreset || !canManageBoard) {
      return
    }

    const matchedList = listsRef.current.find(list =>
      automationPreset.startsWith(`${list.title}: `)
    )
    const resolvedListId = matchedList?.id ?? defaultListId
    const lowerPreset = automationPreset.toLowerCase()

    setEditingRuleId(null)
    setBuilderOpen(true)
    setFormError(null)
    setConditions([])
    setTriggerListId(resolvedListId)

    if (lowerPreset.includes('añada') || lowerPreset.includes('added')) {
      setTriggerType('card_added_to_list')
      setRuleName(automationPreset)
      setActions([buildEmptyActionDraft(resolvedListId, defaultLabelId, defaultMemberId)])
      return
    }

    if (lowerPreset.includes('días') || lowerPreset.includes('day')) {
      setTriggerType('schedule_daily_sort')
      setTriggerSortBy('due_date')
      setTriggerDirection('asc')
      setRuleName(automationPreset)
      setActions([
        {
          ...buildEmptyActionDraft(resolvedListId, defaultLabelId, defaultMemberId),
          type: 'sort_list',
          listId: resolvedListId,
          sortBy: 'due_date',
          sortDirection: 'asc'
        }
      ])
      return
    }

    if (lowerPreset.includes('lunes') || lowerPreset.includes('monday')) {
      setTriggerType('schedule_weekly_monday_sort')
      setTriggerSortBy('due_date')
      setTriggerDirection('asc')
      setRuleName(automationPreset)
      setActions([
        {
          ...buildEmptyActionDraft(resolvedListId, defaultLabelId, defaultMemberId),
          type: 'sort_list',
          listId: resolvedListId,
          sortBy: 'due_date',
          sortDirection: 'asc'
        }
      ])
      return
    }

    if (!matchedList) {
      setTriggerType('card_button')
      setTriggerButtonLabel(t('automation.builder.defaultCardBtnLabel'))
      setRuleName(automationPreset)
      setActions([
        {
          ...buildEmptyActionDraft(resolvedListId, defaultLabelId, defaultMemberId),
          type: 'mark_done',
          boolValue: true
        }
      ])
      return
    }

    setTriggerType('card_added_to_list')
    setRuleName(automationPreset)
    setActions([buildEmptyActionDraft(resolvedListId, defaultLabelId, defaultMemberId)])
  }, [automationPreset, canManageBoard, defaultLabelId, defaultListId, defaultMemberId, t])

  const ruleNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const rule of rules) {
      map.set(rule.id, rule.name)
    }
    return map
  }, [rules])

  const boardButtonRules = useMemo(
    () =>
      rules.filter(
        rule => rule.triggerType === 'board_button' && rule.isActive && !rule.isPausedByQuota
      ),
    [rules]
  )

  const hasScheduledRules = useMemo(
    () =>
      rules.some(
        rule =>
          (rule.triggerType === 'schedule_daily_sort' ||
            rule.triggerType === 'schedule_weekly_monday_sort') &&
          rule.isActive &&
          !rule.isPausedByQuota
      ),
    [rules]
  )

  const hasPausedByQuotaRules = useMemo(
    () => rules.some(rule => rule.isPausedByQuota) || quota?.remaining === 0,
    [quota?.remaining, rules]
  )

  const effectiveTier = quota?.planTier ?? workspacePlanTier
  const nextUpgradeTier = resolveNextUpgradePlan(effectiveTier)
  const quotaStep = computeQuotaStep(
    quota?.automationRunsThisMonth ?? 0,
    quota?.monthlyLimit ?? null,
    Boolean(quota?.isUnlimited)
  )

  const formatQuotaLimit = (limit: number | null, isUnlimited: boolean): string => {
    if (isUnlimited || limit === null) {
      return t('automation.quota.unlimited')
    }
    return limit.toLocaleString(language === 'en' ? 'en-US' : 'es-ES')
  }

  const refreshAfterExecution = useCallback(() => {
    void dispatch(fetchBoardAutomations(boardId))
    onBoardMutated()
  }, [boardId, dispatch, onBoardMutated])

  const handleOpenCreate = () => {
    resetBuilder()
    setBuilderOpen(true)
  }

  const handleEditRule = (rule: AutomationRuleItem) => {
    setEditingRuleId(rule.id)
    setRuleName(rule.name)
    setTriggerType(rule.triggerType)
    setTriggerListId(rule.triggerConfig.listId ?? defaultListId)
    setTriggerLabelId(rule.triggerConfig.labelId ?? defaultLabelId)
    setTriggerSortBy(rule.triggerConfig.sortBy ?? 'due_date')
    setTriggerDirection(rule.triggerConfig.direction ?? 'asc')
    setTriggerWithinHours(rule.triggerConfig.withinHours ?? 24)
    setTriggerButtonLabel(rule.triggerConfig.buttonLabel ?? '')
    setTriggerButtonColor(
      (rule.triggerConfig.buttonColor as AutomationButtonColorKey | undefined) ?? 'indigo'
    )
    setConditions(
      rule.conditions.map(condition =>
        mapConditionToDraft(condition, defaultListId, defaultLabelId)
      )
    )
    setActions(
      rule.actions.length > 0
        ? rule.actions.map(action =>
            mapActionToDraft(action, defaultListId, defaultLabelId, defaultMemberId)
          )
        : [buildEmptyActionDraft(defaultListId, defaultLabelId, defaultMemberId)]
    )
    setFormError(null)
    setBuilderOpen(true)
  }

  const buildTriggerConfig = (): AutomationTriggerConfig => {
    if (triggerType === 'card_added_to_list' || triggerType === 'card_moved_to_list') {
      return triggerListId ? { listId: triggerListId } : {}
    }
    if (triggerType === 'card_label_added') {
      return triggerLabelId ? { labelId: triggerLabelId } : {}
    }
    if (triggerType === 'card_due_soon') {
      return { withinHours: Math.max(1, Math.min(720, triggerWithinHours || 24)) }
    }
    if (triggerType === 'schedule_daily_sort' || triggerType === 'schedule_weekly_monday_sort') {
      const config: AutomationTriggerConfig = {
        sortBy: triggerSortBy,
        direction: triggerDirection
      }
      if (triggerListId) {
        config.listId = triggerListId
      }
      return config
    }
    if (triggerType === 'card_button' || triggerType === 'board_button') {
      const config: AutomationTriggerConfig = {
        buttonColor: triggerButtonColor
      }
      if (triggerButtonLabel.trim()) {
        config.buttonLabel = triggerButtonLabel.trim()
      }
      return config
    }
    return {}
  }

  const buildConditionsPayload = (): AutomationCondition[] | null => {
    const built: AutomationCondition[] = []
    for (const draft of conditions) {
      if (draft.type === 'listIdEquals') {
        if (!draft.listId) {
          setFormError(t('automation.validation.missingList'))
          return null
        }
        built.push({ type: 'listIdEquals', listId: draft.listId })
      } else if (draft.type === 'hasLabelId') {
        if (!draft.labelId) {
          setFormError(t('automation.validation.missingLabel'))
          return null
        }
        built.push({ type: 'hasLabelId', labelId: draft.labelId })
      } else if (draft.type === 'titleContains') {
        if (!draft.text.trim()) {
          setFormError(t('automation.validation.missingText'))
          return null
        }
        built.push({ type: 'titleContains', text: draft.text.trim() })
      } else if (draft.type === 'isDoneEquals') {
        built.push({ type: 'isDoneEquals', value: draft.boolValue })
      } else {
        built.push({ type: 'hasDueDate', value: draft.boolValue })
      }
    }
    return built
  }

  const buildActionsPayload = (): AutomationAction[] | null => {
    if (actions.length === 0) {
      setFormError(t('automation.validation.missingAction'))
      return null
    }
    const built: AutomationAction[] = []
    for (const draft of actions) {
      if (draft.type === 'move_card_to_list') {
        if (!draft.listId) {
          setFormError(t('automation.validation.missingList'))
          return null
        }
        built.push({ type: 'move_card_to_list', listId: draft.listId })
      } else if (draft.type === 'add_label') {
        if (!draft.labelId) {
          setFormError(t('automation.validation.missingLabel'))
          return null
        }
        built.push({ type: 'add_label', labelId: draft.labelId })
      } else if (draft.type === 'assign_member') {
        if (!draft.userId) {
          setFormError(t('automation.validation.missingMember'))
          return null
        }
        built.push({ type: 'assign_member', userId: draft.userId })
      } else if (draft.type === 'set_due_in_days') {
        built.push({
          type: 'set_due_in_days',
          days: Math.max(0, Math.min(3650, Math.round(draft.days || 0)))
        })
      } else if (draft.type === 'mark_done') {
        built.push({ type: 'mark_done', value: draft.boolValue })
      } else if (draft.type === 'sort_list') {
        built.push({
          type: 'sort_list',
          listId: draft.listId || undefined,
          sortBy: draft.sortBy,
          direction: draft.sortDirection
        })
      } else if (draft.type === 'add_checklist') {
        if (!draft.checklistTitle.trim()) {
          setFormError(t('automation.validation.missingChecklistTitle'))
          return null
        }
        const items = draft.checklistItemsText
          .split(/[\n,]/)
          .map(item => item.trim())
          .filter(Boolean)
        built.push({
          type: 'add_checklist',
          title: draft.checklistTitle.trim(),
          items: items.length > 0 ? items : undefined
        })
      } else {
        if (!draft.notifyMessage.trim()) {
          setFormError(t('automation.validation.missingNotifyMessage'))
          return null
        }
        built.push({ type: 'notify_members', message: draft.notifyMessage.trim() })
      }
    }
    return built
  }

  const handleSubmitRule = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)

    const trimmedName = ruleName.trim()
    if (!trimmedName) {
      setFormError(t('automation.validation.missingName'))
      return
    }
    if (
      (triggerType === 'card_added_to_list' || triggerType === 'card_moved_to_list') &&
      !triggerListId
    ) {
      setFormError(t('automation.validation.missingList'))
      return
    }
    if (triggerType === 'card_label_added' && !triggerLabelId) {
      setFormError(t('automation.validation.missingLabel'))
      return
    }

    const builtConditions = buildConditionsPayload()
    if (!builtConditions) {
      return
    }
    const builtActions = buildActionsPayload()
    if (!builtActions) {
      return
    }

    const triggerConfig = buildTriggerConfig()

    if (editingRuleId) {
      const result = await dispatch(
        updateAutomationRule({
          ruleId: editingRuleId,
          input: {
            name: trimmedName,
            triggerType,
            triggerConfig,
            conditions: builtConditions,
            actions: builtActions
          }
        })
      )
      if (updateAutomationRule.fulfilled.match(result)) {
        toast.success(t('automation.toast.updated'))
        setBuilderOpen(false)
        resetBuilder()
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    const result = await dispatch(
      createAutomationRule({
        boardId,
        input: {
          name: trimmedName,
          triggerType,
          triggerConfig,
          conditions: builtConditions,
          actions: builtActions,
          isActive: true
        }
      })
    )
    if (createAutomationRule.fulfilled.match(result)) {
      toast.success(t('automation.toast.created'))
      setBuilderOpen(false)
      resetBuilder()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleToggleRuleActive = async (rule: AutomationRuleItem) => {
    const result = await dispatch(
      updateAutomationRule({
        ruleId: rule.id,
        input: { isActive: !rule.isActive }
      })
    )
    if (updateAutomationRule.fulfilled.match(result)) {
      toast.success(rule.isActive ? t('automation.toast.paused') : t('automation.toast.activated'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleRunRule = async (ruleId: string) => {
    const result = await dispatch(runAutomationRule({ ruleId }))
    if (runAutomationRule.fulfilled.match(result)) {
      if (result.payload.status === 'success') {
        toast.success(t('automation.toast.ruleExecuted'))
      } else if (result.payload.status === 'quota_blocked') {
        toast.error(t('automation.toast.quotaBlocked'))
      } else {
        toast.info(result.payload.skippedReason ?? t('automation.toast.ruleSkipped'))
      }
      refreshAfterExecution()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleRunScheduled = async () => {
    const result = await dispatch(
      runScheduledAutomations({ boardId, input: { respectWeekday: false } })
    )
    if (runScheduledAutomations.fulfilled.match(result)) {
      if (result.payload.pausedByQuota) {
        toast.warning(t('automation.toast.quotaBlocked'))
      } else {
        toast.success(
          t('automation.toast.scheduledExecuted', { count: result.payload.executedCount })
        )
      }
      refreshAfterExecution()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleDeleteRule = async (ruleId: string) => {
    const result = await dispatch(deleteAutomationRule(ruleId))
    if (deleteAutomationRule.fulfilled.match(result)) {
      toast.success(t('automation.toast.deleted'))
      if (editingRuleId === ruleId) {
        setBuilderOpen(false)
        resetBuilder()
      }
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const updateConditionAt = (index: number, patch: Partial<AutomationConditionDraft>) => {
    setConditions(prev => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)))
  }

  const updateActionAt = (index: number, patch: Partial<AutomationActionDraft>) => {
    setActions(prev => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)))
  }

  return (
    <div className="tk-automation-panel">
      <div className="tk-automation-panel__header">
        <strong className="tk-list-menu__field-label">{t('kanban.menu.automationTitle')}</strong>
        <PlanBadge tier={effectiveTier} />
      </div>

      {automationPreset && (
        <Badge tone="brand" size="sm">
          {t('kanban.menu.automationPresetSelected', { preset: automationPreset })}
        </Badge>
      )}

      <p className="tk-dock-pane__hint">{t('kanban.menu.automationDescription')}</p>

      {quota && (
        <div className="tk-automation-quota">
          <div className="tk-automation-quota__row">
            <span>{t('automation.quota.monthlyUsage')}</span>
            <strong>
              {t('automation.quota.usageText', {
                used: quota.automationRunsThisMonth,
                limit: formatQuotaLimit(quota.monthlyLimit, quota.isUnlimited)
              })}
            </strong>
          </div>
          {!quota.isUnlimited && quota.monthlyLimit !== null && (
            <div
              className="tk-quota-bar"
              role="progressbar"
              aria-label={t('automation.quota.barAria')}
              aria-valuenow={quota.automationRunsThisMonth}
              aria-valuemin={0}
              aria-valuemax={quota.monthlyLimit}
            >
              <span className={`tk-quota-bar__fill tk-quota-bar__fill--${quotaStep}`} />
            </div>
          )}
        </div>
      )}

      {hasPausedByQuotaRules && (
        <div className="tk-automation-warning" role="status">
          <FiAlertTriangle aria-hidden="true" />
          <div className="tk-automation-warning__body">
            <span>{t('automation.quota.pausedBanner')}</span>
            {nextUpgradeTier && (
              <Btn
                variant="secondary"
                size="sm"
                onClick={() => onRequestUpgrade(t('kanban.menu.automationTitle'), nextUpgradeTier)}
              >
                {t('plan.upgradeHint')}
              </Btn>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="tk-automation-error" role="alert">
          {error}
        </div>
      )}

      <div className="tk-automation-toolbar">
        {canManageBoard && (
          <Btn
            variant="primary"
            size="sm"
            leftIcon={<FiPlus />}
            onClick={() => {
              if (builderOpen && !editingRuleId) {
                setBuilderOpen(false)
              } else {
                handleOpenCreate()
              }
            }}
          >
            {builderOpen && !editingRuleId
              ? t('common.cancel')
              : t('automation.builder.newRuleBtn')}
          </Btn>
        )}

        {canWrite && hasScheduledRules && (
          <Btn
            variant="secondary"
            size="sm"
            leftIcon={<FiClock />}
            loading={submitting}
            onClick={() => void handleRunScheduled()}
          >
            {t('automation.runScheduledBtn')}
          </Btn>
        )}
      </div>

      {boardButtonRules.length > 0 && canWrite && (
        <div className="tk-automation-section">
          <span className="tk-list-menu__field-label">{t('automation.boardButtonsTitle')}</span>
          <div className="tk-automation-quick-buttons">
            {boardButtonRules.map(rule => (
              <Btn
                key={rule.id}
                variant="secondary"
                size="sm"
                leftIcon={<FiZap />}
                loading={runningRuleId === rule.id}
                disabled={Boolean(runningRuleId)}
                className={`tk-auto-btn--${rule.triggerConfig.buttonColor ?? 'indigo'}`}
                onClick={() => void handleRunRule(rule.id)}
              >
                {rule.triggerConfig.buttonLabel?.trim() || rule.name}
              </Btn>
            ))}
          </div>
        </div>
      )}

      {builderOpen && canManageBoard && (
        <form className="tk-automation-builder" onSubmit={event => void handleSubmitRule(event)}>
          <strong className="tk-list-menu__field-label">
            {editingRuleId
              ? t('automation.builder.editTitle')
              : t('automation.builder.createTitle')}
          </strong>

          <Input
            id="automation-rule-name"
            label={t('automation.builder.nameLabel')}
            placeholder={t('automation.builder.namePlaceholder')}
            value={ruleName}
            maxLength={180}
            onChange={event => setRuleName(event.target.value)}
            required
          />

          <div className="tk-automation-field">
            <label className="tk-list-menu__field-label" htmlFor="automation-trigger-type">
              {t('automation.builder.triggerLabel')}
            </label>
            <select
              id="automation-trigger-type"
              className="tk-list-menu__select"
              value={triggerType}
              onChange={event => setTriggerType(event.target.value as AutomationTriggerType)}
            >
              {triggerOptions.map(option => (
                <option key={option.value} value={option.value}>
                  {t(option.labelKey)}
                </option>
              ))}
            </select>
          </div>

          {(triggerType === 'card_added_to_list' ||
            triggerType === 'card_moved_to_list' ||
            triggerType === 'schedule_daily_sort' ||
            triggerType === 'schedule_weekly_monday_sort') && (
            <div className="tk-automation-field">
              <label className="tk-list-menu__field-label" htmlFor="automation-trigger-list">
                {t('automation.builder.triggerListLabel')}
              </label>
              <select
                id="automation-trigger-list"
                className="tk-list-menu__select"
                value={triggerListId}
                onChange={event => setTriggerListId(event.target.value)}
              >
                {lists.map(list => (
                  <option key={list.id} value={list.id}>
                    {list.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {triggerType === 'card_label_added' && (
            <div className="tk-automation-field">
              <label className="tk-list-menu__field-label" htmlFor="automation-trigger-label">
                {t('automation.builder.triggerLabelSelect')}
              </label>
              <select
                id="automation-trigger-label"
                className="tk-list-menu__select"
                value={triggerLabelId}
                onChange={event => setTriggerLabelId(event.target.value)}
              >
                {labels.map(label => (
                  <option key={label.id} value={label.id}>
                    {label.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {triggerType === 'card_due_soon' && (
            <Input
              id="automation-trigger-hours"
              type="number"
              min={1}
              max={720}
              label={t('automation.builder.withinHoursLabel')}
              value={String(triggerWithinHours)}
              onChange={event => setTriggerWithinHours(Number(event.target.value) || 24)}
            />
          )}

          {(triggerType === 'schedule_daily_sort' ||
            triggerType === 'schedule_weekly_monday_sort') && (
            <div className="tk-automation-row">
              <div className="tk-automation-field">
                <label className="tk-list-menu__field-label" htmlFor="automation-trigger-sortby">
                  {t('automation.builder.sortByLabel')}
                </label>
                <select
                  id="automation-trigger-sortby"
                  className="tk-list-menu__select"
                  value={triggerSortBy}
                  onChange={event => setTriggerSortBy(event.target.value as AutomationSortBy)}
                >
                  {sortByOptions.map(option => (
                    <option key={option.value} value={option.value}>
                      {t(option.labelKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="tk-automation-field">
                <label className="tk-list-menu__field-label" htmlFor="automation-trigger-dir">
                  {t('automation.builder.directionLabel')}
                </label>
                <select
                  id="automation-trigger-dir"
                  className="tk-list-menu__select"
                  value={triggerDirection}
                  onChange={event =>
                    setTriggerDirection(event.target.value as AutomationSortDirection)
                  }
                >
                  <option value="asc">{t('automation.sort.asc')}</option>
                  <option value="desc">{t('automation.sort.desc')}</option>
                </select>
              </div>
            </div>
          )}

          {(triggerType === 'card_button' || triggerType === 'board_button') && (
            <div className="tk-automation-row">
              <Input
                id="automation-trigger-btn-label"
                label={t('automation.builder.buttonLabel')}
                placeholder={t('automation.builder.buttonPlaceholder')}
                maxLength={60}
                value={triggerButtonLabel}
                onChange={event => setTriggerButtonLabel(event.target.value)}
              />
              <div className="tk-automation-field">
                <label className="tk-list-menu__field-label" htmlFor="automation-trigger-btn-color">
                  {t('automation.builder.buttonColor')}
                </label>
                <select
                  id="automation-trigger-btn-color"
                  className="tk-list-menu__select"
                  value={triggerButtonColor}
                  onChange={event =>
                    setTriggerButtonColor(event.target.value as AutomationButtonColorKey)
                  }
                >
                  {buttonColorOptions.map(color => (
                    <option key={color} value={color}>
                      {t(`automation.color.${color}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="tk-automation-subsection">
            <div className="tk-automation-subsection__header">
              <span className="tk-list-menu__field-label">
                {t('automation.builder.conditionsTitle')}
              </span>
              <Btn
                variant="ghost"
                size="sm"
                leftIcon={<FiPlus />}
                onClick={() =>
                  setConditions(prev => [
                    ...prev,
                    buildEmptyConditionDraft(defaultListId, defaultLabelId)
                  ])
                }
              >
                {t('automation.builder.addCondition')}
              </Btn>
            </div>

            {conditions.map((condition, index) => (
              <div key={condition.id} className="tk-automation-draft-row">
                <select
                  className="tk-list-menu__select"
                  aria-label={t('automation.builder.conditionTypeAria')}
                  value={condition.type}
                  onChange={event =>
                    updateConditionAt(index, {
                      type: event.target.value as AutomationConditionType
                    })
                  }
                >
                  {conditionOptions.map(option => (
                    <option key={option.value} value={option.value}>
                      {t(option.labelKey)}
                    </option>
                  ))}
                </select>

                {condition.type === 'listIdEquals' && (
                  <select
                    className="tk-list-menu__select"
                    aria-label={t('automation.builder.conditionValueAria')}
                    value={condition.listId}
                    onChange={event => updateConditionAt(index, { listId: event.target.value })}
                  >
                    {lists.map(list => (
                      <option key={list.id} value={list.id}>
                        {list.title}
                      </option>
                    ))}
                  </select>
                )}

                {condition.type === 'hasLabelId' && (
                  <select
                    className="tk-list-menu__select"
                    aria-label={t('automation.builder.conditionValueAria')}
                    value={condition.labelId}
                    onChange={event => updateConditionAt(index, { labelId: event.target.value })}
                  >
                    {labels.map(label => (
                      <option key={label.id} value={label.id}>
                        {label.name}
                      </option>
                    ))}
                  </select>
                )}

                {condition.type === 'titleContains' && (
                  <input
                    type="text"
                    className="tk-dock-pane__input"
                    aria-label={t('automation.builder.conditionValueAria')}
                    placeholder={t('automation.builder.textPlaceholder')}
                    value={condition.text}
                    onChange={event => updateConditionAt(index, { text: event.target.value })}
                  />
                )}

                {(condition.type === 'isDoneEquals' || condition.type === 'hasDueDate') && (
                  <select
                    className="tk-list-menu__select"
                    aria-label={t('automation.builder.conditionValueAria')}
                    value={condition.boolValue ? 'true' : 'false'}
                    onChange={event =>
                      updateConditionAt(index, { boolValue: event.target.value === 'true' })
                    }
                  >
                    <option value="true">{t('common.yes')}</option>
                    <option value="false">{t('common.no')}</option>
                  </select>
                )}

                <button
                  type="button"
                  className="tk-list__icon-btn"
                  aria-label={t('automation.builder.removeConditionAria')}
                  onClick={() =>
                    setConditions(prev => prev.filter((_, itemIdx) => itemIdx !== index))
                  }
                >
                  <FiTrash2 aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <div className="tk-automation-subsection">
            <div className="tk-automation-subsection__header">
              <span className="tk-list-menu__field-label">
                {t('automation.builder.actionsTitle')}
              </span>
              <Btn
                variant="ghost"
                size="sm"
                leftIcon={<FiPlus />}
                onClick={() =>
                  setActions(prev => [
                    ...prev,
                    buildEmptyActionDraft(defaultListId, defaultLabelId, defaultMemberId)
                  ])
                }
              >
                {t('automation.builder.addAction')}
              </Btn>
            </div>

            {actions.map((action, index) => (
              <div key={action.id} className="tk-automation-draft-card">
                <div className="tk-automation-draft-row">
                  <select
                    className="tk-list-menu__select"
                    aria-label={t('automation.builder.actionTypeAria')}
                    value={action.type}
                    onChange={event =>
                      updateActionAt(index, {
                        type: event.target.value as AutomationActionType
                      })
                    }
                  >
                    {actionOptions.map(option => (
                      <option key={option.value} value={option.value}>
                        {t(option.labelKey)}
                      </option>
                    ))}
                  </select>

                  {actions.length > 1 && (
                    <button
                      type="button"
                      className="tk-list__icon-btn"
                      aria-label={t('automation.builder.removeActionAria')}
                      onClick={() =>
                        setActions(prev => prev.filter((_, itemIdx) => itemIdx !== index))
                      }
                    >
                      <FiTrash2 aria-hidden="true" />
                    </button>
                  )}
                </div>

                {(action.type === 'move_card_to_list' || action.type === 'sort_list') && (
                  <select
                    className="tk-list-menu__select"
                    aria-label={t('automation.builder.targetListAria')}
                    value={action.listId}
                    onChange={event => updateActionAt(index, { listId: event.target.value })}
                  >
                    {lists.map(list => (
                      <option key={list.id} value={list.id}>
                        {list.title}
                      </option>
                    ))}
                  </select>
                )}

                {action.type === 'sort_list' && (
                  <div className="tk-automation-row">
                    <select
                      className="tk-list-menu__select"
                      aria-label={t('automation.builder.sortByLabel')}
                      value={action.sortBy}
                      onChange={event =>
                        updateActionAt(index, { sortBy: event.target.value as AutomationSortBy })
                      }
                    >
                      {sortByOptions.map(option => (
                        <option key={option.value} value={option.value}>
                          {t(option.labelKey)}
                        </option>
                      ))}
                    </select>
                    <select
                      className="tk-list-menu__select"
                      aria-label={t('automation.builder.directionLabel')}
                      value={action.sortDirection}
                      onChange={event =>
                        updateActionAt(index, {
                          sortDirection: event.target.value as AutomationSortDirection
                        })
                      }
                    >
                      <option value="asc">{t('automation.sort.asc')}</option>
                      <option value="desc">{t('automation.sort.desc')}</option>
                    </select>
                  </div>
                )}

                {action.type === 'add_label' && (
                  <select
                    className="tk-list-menu__select"
                    aria-label={t('automation.builder.targetLabelAria')}
                    value={action.labelId}
                    onChange={event => updateActionAt(index, { labelId: event.target.value })}
                  >
                    {labels.map(label => (
                      <option key={label.id} value={label.id}>
                        {label.name}
                      </option>
                    ))}
                  </select>
                )}

                {action.type === 'assign_member' && (
                  <select
                    className="tk-list-menu__select"
                    aria-label={t('automation.builder.targetMemberAria')}
                    value={action.userId}
                    onChange={event => updateActionAt(index, { userId: event.target.value })}
                  >
                    {members.map(member => (
                      <option key={member.userId} value={member.userId}>
                        {member.fullName}
                      </option>
                    ))}
                  </select>
                )}

                {action.type === 'set_due_in_days' && (
                  <input
                    type="number"
                    min={0}
                    max={3650}
                    className="tk-dock-pane__input"
                    aria-label={t('automation.builder.daysAria')}
                    value={action.days}
                    onChange={event =>
                      updateActionAt(index, { days: Number(event.target.value) || 0 })
                    }
                  />
                )}

                {action.type === 'mark_done' && (
                  <select
                    className="tk-list-menu__select"
                    aria-label={t('automation.builder.doneValueAria')}
                    value={action.boolValue ? 'true' : 'false'}
                    onChange={event =>
                      updateActionAt(index, { boolValue: event.target.value === 'true' })
                    }
                  >
                    <option value="true">{t('automation.builder.markDoneTrue')}</option>
                    <option value="false">{t('automation.builder.markDoneFalse')}</option>
                  </select>
                )}

                {action.type === 'add_checklist' && (
                  <>
                    <input
                      type="text"
                      className="tk-dock-pane__input"
                      aria-label={t('automation.builder.checklistTitleAria')}
                      placeholder={t('automation.builder.checklistTitlePlaceholder')}
                      value={action.checklistTitle}
                      onChange={event =>
                        updateActionAt(index, { checklistTitle: event.target.value })
                      }
                    />
                    <textarea
                      className="tk-dock-pane__input tk-automation-textarea"
                      aria-label={t('automation.builder.checklistItemsAria')}
                      placeholder={t('automation.builder.checklistItemsPlaceholder')}
                      rows={2}
                      value={action.checklistItemsText}
                      onChange={event =>
                        updateActionAt(index, { checklistItemsText: event.target.value })
                      }
                    />
                  </>
                )}

                {action.type === 'notify_members' && (
                  <input
                    type="text"
                    className="tk-dock-pane__input"
                    aria-label={t('automation.builder.notifyMessageAria')}
                    placeholder={t('automation.builder.notifyMessagePlaceholder')}
                    value={action.notifyMessage}
                    onChange={event => updateActionAt(index, { notifyMessage: event.target.value })}
                  />
                )}
              </div>
            ))}
          </div>

          {formError && (
            <span className="tk-automation-error" role="alert">
              {formError}
            </span>
          )}

          <div className="tk-automation-builder__footer">
            <Btn variant="primary" size="sm" type="submit" loading={submitting}>
              {editingRuleId
                ? t('automation.builder.saveChangesBtn')
                : t('automation.builder.createSubmitBtn')}
            </Btn>
            <Btn
              variant="ghost"
              size="sm"
              onClick={() => {
                setBuilderOpen(false)
                resetBuilder()
              }}
            >
              {t('common.cancel')}
            </Btn>
          </div>
        </form>
      )}

      {loading && rules.length === 0 ? (
        <Loader label={t('common.loading')} />
      ) : rules.length === 0 ? (
        <span className="tk-board-drawer__meta-text">{t('automation.emptyRules')}</span>
      ) : (
        <ul className="tk-automation-rules">
          {rules.map(rule => (
            <li key={rule.id} className="tk-automation-rule-card">
              <div className="tk-automation-rule-card__top">
                <div className="tk-automation-rule-card__info">
                  <strong className="tk-automation-rule-card__name">{rule.name}</strong>
                  <span className="tk-automation-rule-card__meta">
                    {t(`automation.trigger.${rule.triggerType}`)} ·{' '}
                    {t('automation.rule.counts', {
                      conditions: rule.conditions.length,
                      actions: rule.actions.length
                    })}
                  </span>
                </div>
                <div className="tk-automation-rule-card__badges">
                  {rule.isPausedByQuota ? (
                    <Badge tone="warning" size="sm">
                      {t('automation.rule.pausedQuotaBadge')}
                    </Badge>
                  ) : (
                    <Badge tone={rule.isActive ? 'success' : 'neutral'} size="sm">
                      {rule.isActive
                        ? t('automation.rule.activeBadge')
                        : t('automation.rule.inactiveBadge')}
                    </Badge>
                  )}
                </div>
              </div>

              <div className="tk-automation-rule-card__actions">
                {canWrite && (
                  <Btn
                    variant="secondary"
                    size="sm"
                    leftIcon={<FiPlay />}
                    loading={runningRuleId === rule.id}
                    disabled={Boolean(runningRuleId) || !rule.isActive || rule.isPausedByQuota}
                    onClick={() => void handleRunRule(rule.id)}
                  >
                    {t('automation.rule.runBtn')}
                  </Btn>
                )}

                {canManageBoard && (
                  <>
                    <button
                      type="button"
                      className="tk-list__icon-btn"
                      aria-label={
                        rule.isActive
                          ? t('automation.rule.pauseAria', { name: rule.name })
                          : t('automation.rule.activateAria', { name: rule.name })
                      }
                      disabled={submitting}
                      onClick={() => void handleToggleRuleActive(rule)}
                    >
                      {rule.isActive ? (
                        <FiPause aria-hidden="true" />
                      ) : (
                        <FiPlay aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="tk-list__icon-btn"
                      aria-label={t('automation.rule.editAria', { name: rule.name })}
                      disabled={submitting}
                      onClick={() => handleEditRule(rule)}
                    >
                      <FiEdit2 aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="tk-list__icon-btn"
                      aria-label={t('automation.rule.deleteAria', { name: rule.name })}
                      disabled={submitting}
                      onClick={() => void handleDeleteRule(rule.id)}
                    >
                      <FiTrash2 aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="tk-automation-section">
        <span className="tk-list-menu__field-label">{t('automation.recentRunsTitle')}</span>
        {recentRuns.length === 0 ? (
          <span className="tk-board-drawer__meta-text">{t('automation.noRecentRuns')}</span>
        ) : (
          <ul className="tk-automation-runs">
            {recentRuns.map(run => (
              <li key={run.id} className="tk-automation-run-item">
                <div className="tk-automation-run-item__left">
                  <span className="tk-automation-run-item__rule">
                    {ruleNameById.get(run.ruleId) ?? t('automation.unknownRule')}
                  </span>
                  <span className="tk-automation-run-item__time">
                    {run.executedAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <Badge tone={runStatusToneMap[run.status]} size="sm">
                  {t(`automation.runStatus.${run.status}`)}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
