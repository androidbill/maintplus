import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore, type DocumentData, type WriteBatch } from 'firebase/firestore'

let env: RulesTestEnvironment
const db = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore

beforeAll(async () => {
  // Swap in the hash of a test code so the real one isn't needed here.
  const hash = createHash('sha256').update('test-code').digest('hex')
  const rules = readFileSync('firestore.rules', 'utf8').replace(/'[0-9a-f]{64}'/, `'${hash}'`)
  env = await initializeTestEnvironment({ projectId: 'demo-maintplus', firestore: { rules } })
  await env.clearFirestore()
})
afterAll(async () => env.cleanup())

const read = async (path: string) => {
  let data: DocumentData | null = null
  await env.withSecurityRulesDisabled(async (c) => {
    data = (await getDoc(doc(c.firestore() as unknown as Firestore, path))).data() ?? null
  })
  return data as DocumentData | null
}

/** Adds a document write and its audit entry, as the app does. */
function add(batch: WriteBatch, store: Firestore, uid: string, path: string, before: DocumentData | null, after: DocumentData, name = uid) {
  const entry = doc(collection(store, 'audit'))
  const data = { ...after, auditId: entry.id }
  batch.set(doc(store, path), data)
  batch.set(entry, { action: 'test', summary: 'test', path, before, after: data, by: uid, byName: name, at: serverTimestamp() })
  return entry.id
}
async function change(uid: string, path: string, changes: DocumentData, fakeBefore?: DocumentData) {
  const store = db(uid)
  const before = await read(path)
  const batch = writeBatch(store)
  add(batch, store, uid, path, fakeBefore ?? before, { ...before, ...changes })
  return batch.commit()
}

const account = (name: string, role = 'staff', active = true) => ({
  name, username: name, role, active, removed: false, replaced: false, mustChangePassword: true, personId: name, createdAt: serverTimestamp(),
})
const claim = (uid: string, code: string) => {
  const store = db(uid)
  const batch = writeBatch(store)
  batch.set(doc(store, 'setup', 'owner'), { uid, code })
  add(batch, store, uid, `users/${uid}`, null, account(uid, 'admin'))
  return batch.commit()
}

describe('accounts', () => {
  it('needs the setup code for the first admin, once', async () => {
    await assertFails(claim('mallory', 'guess'))
    await assertSucceeds(claim('boss', 'test-code'))
    await assertFails(claim('mallory', 'test-code'))
  })
  it('lets only admins create and change logins, always logged', async () => {
    for (const uid of ['sam', 'kim']) await assertSucceeds(change('boss', `users/${uid}`, account(uid)))
    await assertSucceeds(change('boss', 'users/gone', account('gone', 'staff', false)))
    await assertFails(setDoc(doc(db('boss'), 'users', 'quiet'), account('quiet')))
    await assertFails(updateDoc(doc(db('boss'), 'users', 'sam'), { name: 'unlogged' }))
    await assertFails(change('sam', 'users/friend', account('friend')))
    await assertFails(change('sam', 'users/sam', { role: 'admin' }))
    await assertFails(change('gone', 'users/gone', { active: true }))
    await assertFails(getDoc(doc(db('sam'), 'users', 'kim')))
    await assertFails(change('boss', 'users/boss', { active: false }))
    await assertFails(deleteDoc(doc(db('boss'), 'users', 'sam')))
    await assertSucceeds(change('sam', 'users/sam', { mustChangePassword: false }))
    await assertSucceeds(change('boss', 'users/kim', { name: 'kim' }))
  })
  it('lets anyone read buildings and username pointers, only admins write them', async () => {
    await assertSucceeds(change('boss', 'buildings/hq', { name: 'HQ', active: true }))
    await assertFails(change('sam', 'buildings/x', { name: 'X', active: true }))
    await assertSucceeds(change('boss', 'logins/kim', { email: 'kim.2@example.com' }))
    await assertFails(change('sam', 'logins/boss', { email: 'evil@example.com' }))
    const anyone = env.unauthenticatedContext().firestore() as unknown as Firestore
    await assertSucceeds(getDoc(doc(anyone, 'buildings', 'hq')))
    await assertSucceeds(getDoc(doc(anyone, 'logins', 'kim')))
  })
})

const report = (uid: string, extra = {}) => ({
  title: 'Leak', description: 'Leaking tap', buildingId: 'hq', buildingName: 'HQ', category: 'Plumbing', location: 'Restroom', room: '204',
  locationDetail: '', priority: 'normal', status: 'open', thumb: '', photoCount: 1, reportedBy: uid, reportedByName: uid,
  assignedTo: 'kim', assignedToName: 'kim', dueDate: null, vendor: '', parts: '', cost: null, deleted: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  completedAt: null, ...extra,
})
const photo = (uid: string, data = 'data:image/jpeg;base64,' + 'A'.repeat(400_000)) => ({ data, entry: 'report', by: uid })
const line = (uid: string, type: string, auditId: string) => ({ type, text: 'x', by: uid, byName: uid, at: serverTimestamp(), auditId })

function submit(uid: string, id: string, extra = {}, photos = 0) {
  const store = db(uid)
  const batch = writeBatch(store)
  const auditId = add(batch, store, uid, `issues/${id}`, null, report(uid, extra))
  batch.set(doc(collection(store, 'issues', id, 'activity')), line(uid, 'created', auditId))
  for (let i = 0; i < photos; i++) batch.set(doc(store, 'issues', id, 'photos', `report-${i}`), photo(uid))
  return batch.commit()
}

describe('reporting', () => {
  it('lets staff create an issue with history and six photos', async () => {
    await assertSucceeds(submit('sam', 'one', {}, 6))
  })
  it('rejects unlogged, faked or outsider reports', async () => {
    await assertFails(setDoc(doc(db('sam'), 'issues', 'a'), report('sam')))
    await assertFails(submit('sam', 'b', { reportedBy: 'kim' }))
    await assertFails(submit('sam', 'c', { status: 'done' }))
    await assertFails(submit('sam', 'd', { buildingId: 'nowhere' }))
    await assertFails(submit('gone', 'e'))
    await assertFails(submit('sam', 'f', { assignedTo: null }))
    await assertFails(submit('sam', 'g', { assignedTo: 'nobody' }))
    await assertFails(getDoc(doc(db('stranger'), 'issues', 'one')))
  })
  it('rejects oversized, fake or orphaned photos', async () => {
    const at = (id: string, issue = 'one') => doc(db('sam'), 'issues', issue, 'photos', id)
    await assertFails(setDoc(at('big'), photo('sam', 'data:image/jpeg;base64,' + 'A'.repeat(600_000))))
    await assertFails(setDoc(at('html'), photo('sam', 'data:text/html;base64,AAAA')))
    await assertFails(setDoc(at('x', 'nowhere'), photo('sam')))
    await assertFails(setDoc(at('report-0'), photo('sam')))
  })
})

describe('working an issue', () => {
  it('lets the reporter correct or withdraw it only while new', async () => {
    await assertSucceeds(submit('sam', 'two'))
    await assertSucceeds(change('sam', 'issues/two', { title: 'Better title' }))
    await assertFails(change('sam', 'issues/two', { status: 'done' }))
    await assertFails(change('sam', 'issues/two', { assignedTo: 'sam' }))
    await assertSucceeds(change('sam', 'issues/two', { deleted: true }))
  })
  it('lets the assignee run the work order, and the reporter reopen', async () => {
    await assertSucceeds(submit('sam', 'three'))
    await assertSucceeds(change('kim', 'issues/three', { status: 'ordered_parts', parts: 'valve', cost: 12.5, vendor: 'Joe' }))
    await assertFails(change('sam', 'issues/three', { title: 'too late' }))
    await assertFails(change('sam', 'issues/three', { deleted: true }))
    await assertFails(change('kim', 'issues/three', { reportedBy: 'kim' }))
    await assertSucceeds(change('kim', 'issues/three', { status: 'done', completedAt: serverTimestamp() }))
    await assertSucceeds(change('sam', 'issues/three', { status: 'open', completedAt: null }))
    await assertSucceeds(change('kim', 'issues/three', { deleted: true }))
    await assertSucceeds(change('kim', 'issues/three', { deleted: false }))
    await assertSucceeds(change('kim', 'issues/three', { assignedTo: 'sam', assignedToName: 'sam' }))
    await assertFails(change('kim', 'issues/three', { status: 'done' }))
    await assertFails(deleteDoc(doc(db('boss'), 'issues', 'three')))
  })
})

describe('audit', () => {
  it('lets assignees change status, admins assign, all logged', async () => {
    await assertFails(change('sam', 'issues/one', { status: 'done' }))
    await assertSucceeds(change('boss', 'issues/one', { assignedTo: 'kim', assignedToName: 'kim' }))
    await assertSucceeds(change('kim', 'issues/one', { status: 'done', completedAt: serverTimestamp() }))
    await assertFails(change('sam', 'issues/one', { priority: 'urgent' }))
    await assertFails(change('boss', 'issues/one', { reportedBy: 'kim' }))
    await assertFails(updateDoc(doc(db('boss'), 'issues', 'one'), { status: 'open' }))
  })
  it('refuses an entry that lies about the previous value', async () => {
    const real = await read('issues/one')
    await assertFails(change('boss', 'issues/one', { priority: 'low' }, { ...real, priority: 'urgent' }))
  })
  it('cannot be edited, deleted, forged or read by staff', async () => {
    const id = (await read('issues/one'))!.auditId
    await assertFails(updateDoc(doc(db('boss'), 'audit', id), { summary: 'nothing happened' }))
    await assertFails(deleteDoc(doc(db('boss'), 'audit', id)))
    await assertFails(getDoc(doc(db('sam'), 'audit', id)))
    await assertSucceeds(getDoc(doc(db('boss'), 'audit', id)))
    const event = (by: string, byName: string, path = '') => ({ action: 'signed_in', summary: 's', path, before: null, after: null, by, byName, at: serverTimestamp() })
    await assertSucceeds(setDoc(doc(db('sam'), 'audit', 'ok'), event('sam', 'sam')))
    await assertFails(setDoc(doc(db('sam'), 'audit', 'other'), event('boss', 'boss')))
    await assertFails(setDoc(doc(db('sam'), 'audit', 'fake'), event('sam', 'sam', 'issues/one')))
  })
  it('records failed sign-ins from strangers, and nothing else from them', async () => {
    const anyone = env.unauthenticatedContext().firestore() as unknown as Firestore
    const entry = (extra = {}) => ({ action: 'sign_in_failed', summary: 'Failed sign-in for "x"', path: '', before: null, after: null, by: '', byName: 'Not signed in', at: serverTimestamp(), ...extra })
    await assertSucceeds(setDoc(doc(anyone, 'audit', 'anon1'), entry()))
    await assertFails(setDoc(doc(anyone, 'audit', 'anon2'), entry({ byName: 'boss' })))
    await assertFails(setDoc(doc(anyone, 'audit', 'anon3'), entry({ action: 'signed_in' })))
    await assertFails(setDoc(doc(anyone, 'audit', 'anon4'), entry({ summary: 'x'.repeat(500) })))
    await assertFails(getDoc(doc(anyone, 'audit', 'anon1')))
    await assertFails(setDoc(doc(db('sam'), 'issues', 'one', 'photos', 'sneaky'), { ...photo('sam'), entry: 'c1' }))
  })
  it('keeps issue history honest', async () => {
    const comment = () => {
      const store = db('sam')
      const batch = writeBatch(store)
      add(batch, store, 'sam', 'issues/one/activity/c1', null, { type: 'comment', text: 'hi', by: 'sam', byName: 'sam', at: serverTimestamp() })
      return batch.commit()
    }
    await assertSucceeds(comment())
    await assertFails(updateDoc(doc(db('boss'), 'issues', 'one', 'activity', 'c1'), { text: 'edited' }))
    const old = (await read('issues/one'))!.auditId
    await assertFails(setDoc(doc(db('sam'), 'issues', 'one', 'activity', 'f'), line('sam', 'change', old)))
  })
})
