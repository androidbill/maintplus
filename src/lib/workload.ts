import { isClosed, type Issue } from '../types'
import { isOverdue } from './util'

const DAY = 86_400_000
export const WAITING = ['ordered_parts', 'waiting_repairman', 'waiting_approval', 'on_hold']

export const isOpen = (i: Issue) => !i.deleted && !isClosed(i.status)

/** Open, and nothing has happened to it for a week. */
export const isStale = (i: Issue) => isOpen(i) && Date.now() - (i.updatedAt?.toMillis() ?? Date.now()) > 7 * DAY

/** Open, with a due date today or in the next three days. */
export const isDueSoon = (i: Issue) => {
  if (!isOpen(i) || !i.dueDate || isOverdue(i)) return false
  return i.dueDate <= new Date(Date.now() + 3 * DAY).toLocaleDateString('en-CA')
}

export const ageInDays = (i: Issue) => Math.floor((Date.now() - (i.createdAt?.toMillis() ?? Date.now())) / DAY)

export const openCount = (issues: Issue[], personId: string) =>
  issues.filter((i) => isOpen(i) && i.assignedTo === personId).length

export function workload(issues: Issue[], personId: string | null) {
  const theirs = issues.filter((i) => !i.deleted && i.assignedTo === personId)
  const open = theirs.filter(isOpen)
  return {
    open: open.length,
    urgent: open.filter((i) => i.priority === 'urgent' || i.priority === 'high').length,
    overdue: open.filter(isOverdue).length,
    waiting: open.filter((i) => WAITING.includes(i.status)).length,
    stale: open.filter(isStale).length,
    fixed: theirs.filter((i) => i.status === 'done' && Date.now() - (i.completedAt?.toMillis() ?? 0) < 30 * DAY).length,
  }
}
