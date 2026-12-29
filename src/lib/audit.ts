// Every change is written together with an entry in an append-only log. The security
// rules refuse a change whose entry doesn't match the real before and after values.
import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type Transaction,
  type WriteBatch,
} from 'firebase/firestore'
import { db } from './firebase'

export interface Actor { uid: string; name: string }

/** Adds a change and its log entry to a batch or transaction. Returns the entry's id. */
export function record(
  writer: WriteBatch | Transaction,
  ref: DocumentReference,
  before: DocumentData | null,
  after: DocumentData,
  actor: Actor,
  action: string,
  summary: string,
  database: Firestore = db,
) {
  const entry = doc(collection(database, 'audit'))
  const data = { ...after, auditId: entry.id }
  const set = writer.set.bind(writer) as (ref: DocumentReference, data: DocumentData) => void
  set(ref, data)
  set(entry, {
    action,
    summary,
    path: ref.path,
    before,
    after: data,
    by: actor.uid,
    byName: actor.name,
    at: serverTimestamp(),
  })
  return entry.id
}

/** Changes an existing (or new) document. Needs a connection, so "before" is accurate. */
export function auditedChange(
  ref: DocumentReference,
  changes: DocumentData,
  actor: Actor,
  action: string,
  summary: string,
  also?: (tx: Transaction, auditId: string) => void,
) {
  return runTransaction(db, async (tx) => {
    const before = (await tx.get(ref)).data() ?? null
    const id = record(tx, ref, before, { ...before, ...changes }, actor, action, summary)
    also?.(tx, id)
  })
}

type EventName =
  | 'signed_in' | 'signed_out' | 'exported' | 'printed' | 'reset_email' | 'issue_viewed' | 'audit_viewed'
  | 'sign_in_failed' | 'reset_requested'

/** Used for the few events that happen before sign-in. */
export const ANONYMOUS: Actor = { uid: '', name: 'Not signed in' }

/** Things that happen without changing a record: sign-ins, exports and so on. */
export function logEvent(actor: Actor, action: EventName, summary: string) {
  return setDoc(doc(collection(db, 'audit')), {
    action,
    summary,
    path: '',
    before: null,
    after: null,
    by: actor.uid,
    byName: actor.name,
    at: serverTimestamp(),
  }).catch((error) => console.error('Audit entry failed', error))
}
