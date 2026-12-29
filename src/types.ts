import type { Timestamp } from 'firebase/firestore'

export const STATUSES = {
  open: 'Open',
  in_progress: 'In progress',
  on_hold: 'On hold',
  done: 'Done',
  wont_fix: "Won't fix",
} as const
export type Status = keyof typeof STATUSES

export const PRIORITIES = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' } as const
export type Priority = keyof typeof PRIORITIES

export const isClosed = (status: Status) => status === 'done' || status === 'wont_fix'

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

export interface AppConfig { locations: string[]; categories: string[] }

declare global {
  /** Set at build time; see vite.config.ts. */
  const __APP_VERSION__: string
}
