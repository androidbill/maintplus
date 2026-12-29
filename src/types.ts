import type { Timestamp } from 'firebase/firestore'

export const STATUSES = {
  open: 'New',
  in_progress: 'In progress',
  ordered_parts: 'Parts ordered',
  waiting_repairman: 'Waiting on repairman',
  waiting_approval: 'Waiting on approval',
  scheduled: 'Scheduled',
  on_hold: 'On hold',
  done: 'Fixed',
  wont_fix: "Won't fix",
  duplicate: 'Duplicate',
} as const
export type Status = keyof typeof STATUSES

export const PRIORITIES = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' } as const
export type Priority = keyof typeof PRIORITIES

export const isClosed = (status: Status) => status === 'done' || status === 'wont_fix' || status === 'duplicate'

/** A JPEG data URL; `entry` is 'report' or the history entry it belongs to. */
export interface Photo { id: string; data: string; entry: string }

export interface Issue {
  id: string
  title: string
  buildingId: string
  buildingName: string
  description: string
  category: string
  location: string
  room: string
  locationDetail: string
  priority: Priority
  status: Status
  thumb: string
  photoCount: number
  reportedBy: string
  reportedByName: string
  assignedTo: string | null
  assignedToName: string | null
  dueDate: string | null
  createdAt: Timestamp | null
  updatedAt: Timestamp | null
  completedAt: Timestamp | null
  vendor: string
  parts: string
  cost: number | null
  /** Deleted issues are hidden, never erased, so the history stays complete. */
  deleted: boolean
}

export interface Activity {
  id: string
  type: 'created' | 'comment' | 'change'
  text: string
  by: string
  byName: string
  at: Timestamp | null
}

export interface Profile {
  uid: string
  name: string
  username: string
  role: 'admin' | 'staff'
  active: boolean
  removed: boolean
  /** An older sign-in that a new password or username has superseded. */
  replaced: boolean
  personId: string
  mustChangePassword: boolean
}

export interface AppConfig { locations: string[]; categories: string[]; defaultAssignee: string }

/** Who issues can be assigned to. Readable by everyone signed in. */
export interface Member { id: string; name: string }

declare global {
  /** Set at build time; see vite.config.ts. */
  const __APP_VERSION__: string
}
