// New reports are saved on the device first, then uploaded. This keeps them safe
// when the signal drops in a basement or stairwell.
import { useEffect, useState } from 'react'
import { collection, doc, getDocFromServer, serverTimestamp, writeBatch } from 'firebase/firestore'
import { createStore, del, entries, set } from 'idb-keyval'
import { auth, db } from './firebase'
import { record } from './audit'
import { addPhotos } from './data'
import { thumbnail } from './util'
import type { Priority } from '../types'

export interface Draft {
  id: string
  uid: string
  byName: string
  personId: string
  buildingId: string
  buildingName: string
  title: string
  description: string
  category: string
  location: string
  room: string
  locationDetail: string
  priority: Priority
  assignedTo: string
  assignedToName: string
  photos: Blob[]
  savedAt: number
  error?: string
}

const store = createStore('maintplus-outbox', 'drafts')
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())

const mine = async () => {
  const all = await entries<string, Draft>(store)
  return all
    .map(([, draft]) => draft)
    .filter((draft) => draft.uid === auth.currentUser?.uid)
    .sort((a, b) => a.savedAt - b.savedAt)
}

export const newIssueId = () => doc(collection(db, 'issues')).id

export async function queueReport(draft: Draft) {
  await set(draft.id, draft, store)
  changed()
  void flush()
}

export async function discard(id: string) {
  await del(id, store)
  changed()
}

async function send(draft: Draft) {
  const target = doc(db, 'issues', draft.id)
  // A previous attempt may have succeeded without us hearing back.
  if ((await getDocFromServer(target)).exists()) return
  const batch = writeBatch(db)
  await addPhotos(batch, draft.id, draft.uid, 'report', draft.photos)
  const issue = {
    title: draft.title,
    description: draft.description,
    buildingId: draft.buildingId,
    buildingName: draft.buildingName,
    category: draft.category,
    location: draft.location,
    room: draft.room,
    locationDetail: draft.locationDetail,
    priority: draft.priority,
    status: 'open',
    thumb: draft.photos[0] ? await thumbnail(draft.photos[0]) : '',
    photoCount: draft.photos.length,
    reportedBy: draft.personId,
    reportedByName: draft.byName,
    assignedTo: draft.assignedTo,
    assignedToName: draft.assignedToName,
    vendor: '',
    parts: '',
    cost: null,
    deleted: false,
    dueDate: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: null,
  }
  const auditId = record(batch, target, null, issue, { uid: draft.uid, name: draft.byName },
    'issue_reported', `Reported "${draft.title}" at ${draft.buildingName}, assigned to ${draft.assignedToName}`)
  batch.set(doc(collection(db, 'issues', draft.id, 'activity')), {
    type: 'created',
    text: `Reported the issue and assigned it to ${draft.assignedToName}`,
    by: draft.uid,
    byName: draft.byName,
    at: serverTimestamp(),
    auditId,
  })
  await batch.commit()
}

let running: Promise<void> | null = null
let again = false

export function flush(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      for (const draft of await mine()) {
        if (!navigator.onLine) return
        try {
          await send(draft)
          await del(draft.id, store)
        } catch (error) {
          await set(draft.id, { ...draft, error: (error as Error).message }, store)
        }
        changed()
      }
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

export function useOutbox() {
  const [drafts, setDrafts] = useState<Draft[]>([])
  useEffect(() => {
    const refresh = () => void mine().then(setDrafts)
    const retry = () => void flush()
    listeners.add(refresh)
    window.addEventListener('online', retry)
    const timer = window.setInterval(retry, 60_000)
    refresh()
    retry()
    return () => {
      listeners.delete(refresh)
      window.removeEventListener('online', retry)
      window.clearInterval(timer)
    }
  }, [])
  return drafts
}
