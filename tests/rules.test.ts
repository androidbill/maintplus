import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'

let env: RulesTestEnvironment
const db = (uid: string) => env.authenticatedContext(uid).firestore()

beforeAll(async () => {
  // Swap in the hash of a test code so the real one isn't needed here.
  const hash = createHash('sha256').update('test-code').digest('hex')
  const rules = readFileSync('firestore.rules', 'utf8').replace(/'[0-9a-f]{64}'/, `'${hash}'`)
  env = await initializeTestEnvironment({ projectId: 'demo-maintplus', firestore: { rules } })
  await env.clearFirestore()
})
afterAll(async () => env.cleanup())

const account = (name: string, role = 'staff', active = true) => ({
  name, username: name, role, active, mustChangePassword: true, createdAt: serverTimestamp(),
})
const claim = (uid: string, code: string) => {
  const store = db(uid)
  const batch = writeBatch(store)
  batch.set(doc(store, 'setup', 'owner'), { uid, code })
  batch.set(doc(store, 'users', uid), account(uid, 'admin'))
  return batch.commit()
}

describe('accounts', () => {
  it('needs the setup code for the first admin, once', async () => {
    await assertFails(claim('mallory', 'guess'))
    await assertFails(setDoc(doc(db('mallory'), 'users', 'mallory'), account('mallory', 'admin')))
    await assertSucceeds(claim('boss', 'test-code'))
    await assertFails(claim('mallory', 'test-code'))
  })
  it('lets only admins create and change logins', async () => {
    for (const uid of ['sam', 'kim']) await assertSucceeds(setDoc(doc(db('boss'), 'users', uid), account(uid)))
    await assertSucceeds(setDoc(doc(db('boss'), 'users', 'gone'), account('gone', 'staff', false)))
    await assertFails(setDoc(doc(db('sam'), 'users', 'friend'), account('friend')))
    await assertFails(setDoc(doc(db('stranger'), 'users', 'stranger'), account('stranger')))
    await assertFails(updateDoc(doc(db('sam'), 'users', 'sam'), { role: 'admin' }))
    await assertFails(updateDoc(doc(db('gone'), 'users', 'gone'), { active: true }))
    await assertFails(getDoc(doc(db('sam'), 'users', 'kim')))
    await assertFails(updateDoc(doc(db('boss'), 'users', 'boss'), { active: false }))
    await assertSucceeds(updateDoc(doc(db('sam'), 'users', 'sam'), { mustChangePassword: false }))
    await assertSucceeds(updateDoc(doc(db('boss'), 'users', 'kim'), { name: 'kim' }))
  })
})

const report = (uid: string, extra = {}) => ({
  title: 'Leak', description: 'Leaking tap', category: 'Plumbing', location: 'Restroom', room: '204', locationDetail: '',
  priority: 'normal', status: 'open', thumb: '', photoCount: 1, reportedBy: uid, reportedByName: uid, assignedTo: null,
  assignedToName: null, dueDate: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  completedAt: null, ...extra,
})
const entry = (uid: string, type: string) => ({ type, text: 'x', by: uid, byName: uid, at: serverTimestamp() })
const photo = (uid: string, data = 'data:image/jpeg;base64,' + 'A'.repeat(400_000)) => ({ data, entry: 'report', by: uid })

describe('reporting', () => {
  it('lets staff create an issue with history and photos', async () => {
    const store = db('sam')
    const batch = writeBatch(store)
    batch.set(doc(store, 'issues', 'one'), report('sam'))
    batch.set(doc(collection(store, 'issues', 'one', 'activity')), entry('sam', 'created'))
    for (let i = 0; i < 6; i++) batch.set(doc(store, 'issues', 'one', 'photos', `report-${i}`), photo('sam'))
    await assertSucceeds(batch.commit())
  })
  it('rejects oversized, fake or orphaned photos', async () => {
    const at = (id: string, issue = 'one') => doc(db('sam'), 'issues', issue, 'photos', id)
    await assertFails(setDoc(at('big'), photo('sam', 'data:image/jpeg;base64,' + 'A'.repeat(600_000))))
    await assertFails(setDoc(at('html'), photo('sam', 'data:text/html;base64,AAAA')))
    await assertFails(setDoc(at('other'), photo('kim')))
    await assertFails(setDoc(at('x', 'nowhere'), photo('sam')))
    await assertFails(setDoc(at('report-0'), photo('sam')))
  })
  it('blocks faked reporters, pre-closed issues, deactivated users and strangers', async () => {
    await assertFails(setDoc(doc(db('sam'), 'issues', 'a'), report('kim')))
    await assertFails(setDoc(doc(db('sam'), 'issues', 'b'), report('sam', { status: 'done' })))
    await assertFails(setDoc(doc(db('gone'), 'issues', 'c'), report('gone')))
    await assertFails(getDoc(doc(db('gone'), 'issues', 'one')))
    await assertFails(getDoc(doc(db('stranger'), 'issues', 'one')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'issues', 'one')))
  })
})

describe('managing', () => {
  it('only lets admins assign, and assignees change status', async () => {
    await assertFails(updateDoc(doc(db('kim'), 'issues', 'one'), { status: 'done' }))
    await assertSucceeds(updateDoc(doc(db('boss'), 'issues', 'one'), { assignedTo: 'kim', assignedToName: 'kim' }))
    await assertSucceeds(updateDoc(doc(db('kim'), 'issues', 'one'), { status: 'done', completedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(db('kim'), 'issues', 'one'), { priority: 'urgent' }))
    await assertFails(updateDoc(doc(db('boss'), 'issues', 'one'), { reportedBy: 'kim' }))
  })
  it('keeps history append-only and settings admin-only', async () => {
    const path = ['issues', 'one', 'activity', 'e1'] as const
    await assertSucceeds(setDoc(doc(db('sam'), ...path), entry('sam', 'comment')))
    await assertFails(updateDoc(doc(db('boss'), ...path), { text: 'edited' }))
    await assertFails(setDoc(doc(db('sam'), 'issues', 'one', 'activity', 'e2'), entry('sam', 'change')))
    await assertFails(setDoc(doc(db('sam'), 'config', 'app'), { buildingName: 'x' }))
    await assertSucceeds(setDoc(doc(db('boss'), 'config', 'app'), { buildingName: 'x' }))
  })
})
