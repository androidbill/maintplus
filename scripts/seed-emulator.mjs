// Fills the LOCAL emulators with throwaway test accounts. It cannot reach a real project.
import { createRequire } from 'node:module'

process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { getFirestore, FieldValue } = require('firebase-admin/firestore')

initializeApp({ projectId: 'demo-maintplus' })

for (const [username, name, role] of [['admin', 'Test Admin', 'admin'], ['sam', 'Sam Staff', 'staff']]) {
  const email = `${username}@staff.maintplus.app`
  const user = await getAuth()
    .createUser({ email, password: 'local-test-only', displayName: name })
    .catch(() => getAuth().getUserByEmail(email))
  await getFirestore().doc(`users/${user.uid}`).set({
    name, username, role, active: true, mustChangePassword: false, createdAt: FieldValue.serverTimestamp(),
  })
}
console.log('Seeded admin and sam (password: local-test-only)')
