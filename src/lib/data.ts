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
  type WriteBatch,
} from 'firebase/firestore'
import { auditedChange, record } from './audit'
import { db } from './firebase'
import { toDataUrl } from './util'
import { isClosed, STATUSES, type Activity, type AppConfig, type Issue, type Member, type Photo, type Profile, type Status } from '../types'

export const DEFAULT_CONFIG: AppConfig = {
  locations: ['Room', 'Lobby', 'Hallway', 'Stairwell', 'Elevator', 'Restroom', 'Office', 'Kitchen / Break room', 'Parking', 'Exterior', 'Roof', 'Basement', 'Other'],
  defaultAssignee: '',
  categories: ['Flooring', 'Plumbing / Bathroom', 'Electrical', 'Lighting', 'Doors / Locks', 'Walls / Ceiling', 'Windows', 'Heating / Cooling', 'Cleaning', 'Safety hazard', 'Pest', 'Other'],
}

export function useConfig() {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  useEffect(
    () =>
      onSnapshot(doc(db, 'config', 'app'), (snap) => {
        if (!snap.exists()) return
        const saved = { ...DEFAULT_CONFIG, ...(snap.data() as Partial<AppConfig>) }
        // "Room" is always offered first, including on lists saved without it.
        setConfig({ ...saved, locations: ['Room', ...saved.locations.filter((l) => l.toLowerCase() !== 'room')] })
      }),
    [],
  )
  return config
}

const toIssue = (id: string, data: object) =>
  ({ id, vendor: '', parts: '', cost: null, deleted: false, ...data }) as Issue

export function useTeam() {
  const [team, setTeam] = useState<{ members: Member[]; loaded: boolean }>({ members: [], loaded: false })
  useEffect(
    () =>
      onSnapshot(doc(db, 'config', 'team'), (snap) =>
        setTeam({ members: (snap.data()?.members ?? []) as Member[], loaded: true }),
      ),
    [],
  )
  return team
}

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
  const [photos, setPhotos] = useState<Photo[]>([])
  useEffect(() => {
    const stopPhotos = onSnapshot(collection(db, 'issues', id, 'photos'), (snap) =>
      setPhotos(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Photo)),
    )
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
      stopPhotos()
    }
  }, [id])
  return { issue, activity, photos }
}

/** Adds photos to a write batch, one document each to stay under the size limit. */
export async function addPhotos(batch: WriteBatch, issueId: string, uid: string, entry: string, blobs: Blob[]) {
  for (const [index, blob] of blobs.entries()) {
    const data = await toDataUrl(blob)
    batch.set(doc(db, 'issues', issueId, 'photos', `${entry}-${index}`), { data, entry, by: uid })
  }
}

export type IssueChanges = Partial<
  Pick<Issue, 'title' | 'description' | 'status' | 'priority' | 'category' | 'location' | 'room' | 'locationDetail' |
    'assignedTo' | 'assignedToName' | 'dueDate' | 'vendor' | 'parts' | 'cost' | 'deleted'>
>

/** Updates an issue and records what changed, in its history and in the audit log. */
export async function changeIssue(
  issue: Issue,
  me: Profile,
  changes: IssueChanges,
  summary: string,
  { note = '', photos = [] as Blob[], action = 'issue_changed' } = {},
) {
  const update: Record<string, unknown> = { ...changes, updatedAt: serverTimestamp() }
  if (changes.status) {
    update.completedAt = isClosed(changes.status) ? serverTimestamp() : null
  }
  const entry = doc(collection(db, 'issues', issue.id, 'activity'))
  const encoded = await Promise.all(photos.map(toDataUrl))
  await auditedChange(doc(db, 'issues', issue.id), update, me, action, `${issue.title}: ${summary}`.slice(0, 500), (tx, auditId) => {
    encoded.forEach((data, index) =>
      tx.set(doc(db, 'issues', issue.id, 'photos', `${entry.id}-${index}`), { data, entry: entry.id, by: me.uid }),
    )
    tx.set(entry, {
      type: 'change',
      text: [summary, note].filter(Boolean).join('\n').slice(0, 4000),
      by: me.uid,
      byName: me.name,
      at: serverTimestamp(),
      auditId,
    })
  })
}

export const statusSummary = (from: Status, to: Status) => `Status: ${STATUSES[from]} → ${STATUSES[to]}`

export async function addComment(issue: Issue, me: Profile, text: string, blobs: Blob[]) {
  const entry = doc(collection(db, 'issues', issue.id, 'activity'))
  const batch = writeBatch(db)
  await addPhotos(batch, issue.id, me.uid, entry.id, blobs)
  record(batch, entry, null, { type: 'comment', text, by: me.uid, byName: me.name, at: serverTimestamp() }, me,
    'comment_added', `${issue.title}: added an update${blobs.length ? ` with ${blobs.length} photo(s)` : ''}`)
  await batch.commit()
}
