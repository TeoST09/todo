import type { CardDropTargetInput, CardDropTargetResult, PositionedItem } from '@/types/kanban'

export const computeOrderedPosition = (items: PositionedItem[], targetIndex: number): number => {
  if (items.length === 0) {
    return 1000
  }
  if (targetIndex <= 0) {
    const firstPos = items[0].position
    return firstPos > 1 ? Math.floor(firstPos / 2) : firstPos / 2
  }
  if (targetIndex >= items.length) {
    return items[items.length - 1].position + 1000
  }
  const prevPos = items[targetIndex - 1].position
  const nextPos = items[targetIndex].position
  const gap = nextPos - prevPos
  return gap > 1 ? Math.floor((prevPos + nextPos) / 2) : (prevPos + nextPos) / 2
}

export const resolveCardDropTarget = (input: CardDropTargetInput): CardDropTargetResult | null => {
  const { cardId, sourceListId, targetListId, overType, overCardId, sourceCards, targetCards } =
    input

  if (sourceListId === targetListId && overType === 'card' && overCardId === cardId) {
    return null
  }

  const currentIdx = sourceCards.findIndex(card => card.id === cardId)
  const cardsWithoutMoved = targetCards.filter(card => card.id !== cardId)
  let targetIndex = cardsWithoutMoved.length

  if (overType === 'card' && overCardId) {
    const originalOverIdx = targetCards.findIndex(card => card.id === overCardId)
    const overIdx = cardsWithoutMoved.findIndex(card => card.id === overCardId)
    if (overIdx !== -1) {
      targetIndex =
        sourceListId === targetListId &&
        currentIdx !== -1 &&
        originalOverIdx !== -1 &&
        currentIdx < originalOverIdx
          ? overIdx + 1
          : overIdx
    }
  }

  if (sourceListId === targetListId && currentIdx === targetIndex) {
    return null
  }

  return {
    targetIndex,
    position: computeOrderedPosition(cardsWithoutMoved, targetIndex)
  }
}
