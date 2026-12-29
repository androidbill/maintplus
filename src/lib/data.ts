import { useEffect, useState } from 'react'
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { db, storage } from './firebase'
import { isClosed, STATUSES, type Activity, type AppConfig, type Issue, type Photo, type Profile, type Status } from '../types'

export const DEFAULT_CONFIG: AppConfig = {
  buildingName: 'My Building',
  locations: ['Lobby', 'Hallway', 'Stairwell', 'Elevator', 'Restroom', 'Office', 'Kitchen / Break room', 'Parking', 'Exterior', 'Roof', 'Basement', 'Other'],
  categories: ['Flooring', 'Plumbing / Bathroom', 'Electrical', 'Lighting', 'Doors / Locks', 'Walls / Ceiling', 'Windows', 'Heating / Cooling', 'Cleaning', 'Safety hazard', 'Pest', 'Other'],
}

export function useConfig() {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  useEffect(
    () =>
      onSnapshot(doc(db, 'config', 'app'), (snap) => {
        if (snap.exists()) setConfig({ ...DEFAULT_CONFIG, ...(snap.data() as Partial<AppConfig>) })
      }),
    [],
  )
  return config
}

const toIssue = (id: string, data: object) => ({ id, ...data }) as Issue

export function useIssues() {
  const [state, setState] = useState<{ issues: Issue[]; loading: boolean; error: string }>({
    issues: [],
    loading: true,
    error: '',
  })
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'issues'), orderBy('createdAt', 'desc'), limit(1000)),
        (snap) =>
          setState({
            issues: snap.docs.map((d) => toIssue(d.id, d.data({ serverTimestamps: 'estimate' }))),
            loading: false,
            error: '',
          }),
        (error) => setState({ issues: [], loading: false, error: error.message }),
      ),
    [],
  )
  return state
}

export function useIssue(id: string) {
  const [issue, setIssue] = useState<Issue | null | undefined>(undefined)
  const [activity, setActivity] = useState<Activity[]>([])
  useEffect(() => {
    const stopIssue = onSnapshot(
      doc(db, 'issues', id),
      (snap) => setIssue(snap.exists() ? toIssue(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
      () => setIssue(null),
    )
    const stopActivity = onSnapshot(
      query(collection(db, 'issues', id, 'activity'), orderBy('at', 'asc')),
      (snap) =>
        setActivity(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as Activity)),
    )
    return () => {
      stopIssue()
      stopActivity()
    }
  }, [id])
  return { issue, activity }
}

export async function uploadPhotos(issueId: string, uid: string, blobs: Blob[], prefix: string) {
  const photos: Photo[] = []
  for (const [index, blob] of blobs.entries()) {
    const path = `issues/${issueId}/${uid}/${prefix}-${index}.jpg`
    const target = ref(storage, path)
    await uploadBytes(target, blob, { contentType: blob.type || 'image/jpeg' })
    photos.push({ path, url: await getDownloadURL(target) })
  }
  return photos
}

export type IssueChanges = Partial<
  Pick<Issue, 'status' | 'priority' | 'category' | 'location' | 'assignedTo' | 'assignedToName' | 'dueDate'>
>

/** Updates an issue and records what changed in its history. */
export async function changeIssue(issue: Issue, me: Profile, changes: IssueChanges, summary: string) {
  const batch = writeBatch(db)
  const update: Record<string, unknown> = { ...changes, updatedAt: serverTimestamp() }
  if (changes.status) {
    update.completedAt = isClosed(changes.status) ? serverTimestamp() : null
  }
  batch.update(doc(db, 'issues', issue.id), update)
  batch.set(doc(collection(db, 'issues', issue.id, 'activity')), {
    type: 'change',
    text: summary,
    photos: [],
    by: me.uid,
    byName: me.name,
    at: serverTimestamp(),
  })
  await batch.commit()
}

export const statusSummary = (from: Status, to: Status) => `Status: ${STATUSES[from]} → ${STATUSES[to]}`

export async function addComment(issueId: string, me: Profile, text: string, blobs: Blob[]) {
  const entry = doc(collection(db, 'issues', issueId, 'activity'))
  const photos = await uploadPhotos(issueId, me.uid, blobs, entry.id)
  const batch = writeBatch(db)
  batch.set(entry, { type: 'comment', text, photos, by: me.uid, byName: me.name, at: serverTimestamp() })
  await batch.commit()
}
