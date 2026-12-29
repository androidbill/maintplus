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

export interface Photo { path: string; url: string }

export interface Issue {
  id: string
  title: string
  description: string
  category: string
  location: string
  room: string
  locationDetail: string
  priority: Priority
  status: Status
  photos: Photo[]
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
  photos: Photo[]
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
  mustChangePassword: boolean
}

export interface AppConfig { buildingName: string; locations: string[]; categories: string[] }
