import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { ref, uploadBytes } from 'firebase/storage'

let env: RulesTestEnvironment
const db = (uid: string) => env.authenticatedContext(uid).firestore()

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-maintplus',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  })
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const store = context.firestore()
    for (const [uid, role, active] of [['boss', 'admin', true], ['sam', 'staff', true], ['kim', 'staff', true], ['gone', 'staff', false]] as const) {
      await setDoc(doc(store, 'users', uid), { name: uid, role, active })
    }
  })
})
afterAll(async () => env.cleanup())

const report = (uid: string, extra = {}) => ({
  title: 'Leak', description: 'Leaking tap', category: 'Plumbing', location: 'Restroom', room: '204', locationDetail: '',
  priority: 'normal', status: 'open', photos: [], reportedBy: uid, reportedByName: uid, assignedTo: null,
  assignedToName: null, dueDate: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  completedAt: null, ...extra,
})
const entry = (uid: string, type: string) => ({ type, text: 'x', photos: [], by: uid, byName: uid, at: serverTimestamp() })

describe('reporting', () => {
  it('lets staff create an issue with its history entry', async () => {
    const store = db('sam')
    const batch = writeBatch(store)
    batch.set(doc(store, 'issues', 'one'), report('sam'))
    batch.set(doc(collection(store, 'issues', 'one', 'activity')), entry('sam', 'created'))
    await assertSucceeds(batch.commit())
  })
  it('blocks faked reporters, pre-closed issues and deactivated users', async () => {
    await assertFails(setDoc(doc(db('sam'), 'issues', 'a'), report('kim')))
    await assertFails(setDoc(doc(db('sam'), 'issues', 'b'), report('sam', { status: 'done' })))
    await assertFails(setDoc(doc(db('gone'), 'issues', 'c'), report('gone')))
    await assertFails(getDoc(doc(db('gone'), 'issues', 'one')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'issues', 'one')))
  })
})

describe('managing', () => {
  it('only lets admins assign, and assignees change status', async () => {
    await assertFails(updateDoc(doc(db('kim'), 'issues', 'one'), { status: 'done' }))
    await assertFails(updateDoc(doc(db('sam'), 'issues', 'one'), { status: 'done' }))
    await assertSucceeds(updateDoc(doc(db('boss'), 'issues', 'one'), { assignedTo: 'kim', assignedToName: 'kim' }))
    await assertSucceeds(updateDoc(doc(db('kim'), 'issues', 'one'), { status: 'done', completedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(db('kim'), 'issues', 'one'), { priority: 'urgent' }))
    await assertFails(updateDoc(doc(db('boss'), 'issues', 'one'), { reportedBy: 'kim' }))
  })
  it('keeps history append-only and honest', async () => {
    const path = ['issues', 'one', 'activity', 'e1'] as const
    await assertSucceeds(setDoc(doc(db('sam'), ...path), entry('sam', 'comment')))
    await assertFails(updateDoc(doc(db('boss'), ...path), { text: 'edited' }))
    await assertFails(setDoc(doc(db('sam'), 'issues', 'one', 'activity', 'e2'), entry('sam', 'change')))
  })
  it('protects accounts and settings', async () => {
    await assertFails(updateDoc(doc(db('sam'), 'users', 'sam'), { role: 'admin' }))
    await assertFails(getDoc(doc(db('sam'), 'users', 'kim')))
    await assertFails(setDoc(doc(db('sam'), 'config', 'app'), { buildingName: 'x' }))
    await assertSucceeds(setDoc(doc(db('boss'), 'config', 'app'), { buildingName: 'x' }))
  })
})

describe('photos', () => {
  const image = new Uint8Array([255, 216, 255])
  const put = (uid: string, path: string, contentType = 'image/jpeg') =>
    uploadBytes(ref(env.authenticatedContext(uid).storage(), path), image, { contentType })
  it('accepts images in your own folder only', async () => {
    await assertSucceeds(put('sam', 'issues/one/sam/a.jpg'))
    await assertFails(put('sam', 'issues/one/kim/a.jpg'))
    await assertFails(put('sam', 'issues/one/sam/a.html', 'text/html'))
    await assertFails(put('gone', 'issues/one/gone/a.jpg'))
  })
})
