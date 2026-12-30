// Where a dropped card goes: Backlog.md's own rules (reorderTask in its core/backlog.ts), as edits of the backlog command.
import { calculateBlockOrdinals, calculateNewOrdinal, resolveOrdinalConflicts } from '../vendor/backlog/src/core/reorder'
import type { Edit } from './cli'
import { BoardError } from './cli'
import type { Card } from './protocol'

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The edits that put `taskId` at its place in `orderedTaskIds`, the moved card first: if that is refused, nothing changed. */
export function reorderEdits(cards: Card[], taskId: string, status: string, orderedTaskIds: string[]): Edit[] {
  const byId = new Map(cards.map((card) => [card.id, card]))
  const moved = byId.get(taskId)
  if (!moved) throw new BoardError('not-found', `Task ${taskId} is no longer on the board.`)
  // A card that left the board since the drop has no place in the order.
  const column = [...new Set(orderedTaskIds)].map((id) => byId.get(id)).filter((card) => card !== undefined)
  const index = column.indexOf(moved)
  if (index < 0) throw new BoardError('failed', `The new order does not name ${taskId}.`)
  const { ordinal, requiresRebalance } = calculateNewOrdinal({ previous: column[index - 1] as never, next: column[index + 1] as never })
  const placed = column.map((card) => (card === moved ? { ...card, ordinal } : card))
  const resolved = new Map(resolveOrdinalConflicts(placed, { forceSequential: requiresRebalance }).map((card) => [card.id, card.ordinal]))
  const edits = placed
    .map((card) => ({ id: card.id, ordinal: resolved.get(card.id) ?? card.ordinal }))
    .filter((edit) => edit.id === taskId || edit.ordinal !== byId.get(edit.id)?.ordinal)
  const own = edits.find((edit) => edit.id === taskId) as Edit
  return [{ ...own, ...(same(moved.status, status) ? {} : { status }) }, ...edits.filter((edit) => edit !== own)]
}

/** The edits that put several cards at the end of a column, in the given order. */
export function moveEdits(cards: Card[], taskIds: string[], status: string): Edit[] {
  const last = cards.filter((card) => same(card.status, status) && !taskIds.includes(card.id) && card.ordinal !== undefined)
  const previous = last.reduce<Card | null>((top, card) => (!top || (card.ordinal as number) > (top.ordinal as number) ? card : top), null)
  const { ordinals } = calculateBlockOrdinals({ previous: previous as never, count: taskIds.length })
  return taskIds.map((id, index) => ({ id, status, ordinal: ordinals[index] }))
}
