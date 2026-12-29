import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, inMemoryPersistence, initializeAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

const env = import.meta.env

export const configured = Boolean(env.VITE_FIREBASE_API_KEY)

const options = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'missing',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'missing',
  appId: env.VITE_FIREBASE_APP_ID,
}
const emulators = env.VITE_USE_EMULATORS === 'true'

const app = initializeApp(options)
export const auth = getAuth(app)
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

// A second, memory-only session. Creating a login signs you in as it, so doing that
// here leaves the admin signed in on the main session.
const spare = initializeApp(options, 'accounts')
export const spareAuth = initializeAuth(spare, { persistence: inMemoryPersistence })
export const spareDb = getFirestore(spare)

if (emulators) {
  const host = location.hostname
  for (const a of [auth, spareAuth]) connectAuthEmulator(a, `http://${host}:9099`, { disableWarnings: true })
  for (const d of [db, spareDb]) connectFirestoreEmulator(d, host, 8080)
}
