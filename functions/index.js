import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { onCall, HttpsError } from 'firebase-functions/v2/https'

initializeApp()
const auth = getAuth()
const db = getFirestore()

// Must match LOGIN_DOMAIN in src/lib/auth.tsx.
const LOGIN_DOMAIN = 'staff.maintplus.app'
const options = { region: 'us-central1', maxInstances: 5 }

const text = (value, label, max = 80) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new HttpsError('invalid-argument', `${label} is required (max ${max} characters).`)
  }
  return value.trim()
}
const password = (value) => {
  if (typeof value !== 'string' || value.length < 8) {
    throw new HttpsError('invalid-argument', 'Password must be at least 8 characters.')
  }
  return value
}
const role = (value) => (value === 'admin' ? 'admin' : 'staff')

function loginEmail(username) {
  const name = text(username, 'Username').toLowerCase()
  if (name.includes('@')) return { username: name, email: name }
  if (!/^[a-z0-9._-]{3,30}$/.test(name)) {
    throw new HttpsError(
      'invalid-argument',
      'Username must be 3-30 letters, numbers, dots, dashes or underscores.',
    )
  }
  return { username: name, email: `${name}@${LOGIN_DOMAIN}` }
}

async function requireAdmin(request) {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.')
  const me = (await db.doc(`users/${uid}`).get()).data()
  if (!me?.active || me.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Admins only.')
  }
  return uid
}

async function makeUser({ username, name, pass, userRole, mustChangePassword }) {
  const login = loginEmail(username)
  let record
  try {
    record = await auth.createUser({ email: login.email, password: pass, displayName: name })
  } catch (error) {
    if (error.code === 'auth/email-already-exists') {
      throw new HttpsError('already-exists', 'That username is already taken.')
    }
    throw new HttpsError('invalid-argument', error.message)
  }
  await db.doc(`users/${record.uid}`).set({
    name,
    username: login.username,
    role: userRole,
    active: true,
    mustChangePassword,
    createdAt: FieldValue.serverTimestamp(),
  })
  return { uid: record.uid }
}

// One-time creation of the first admin, protected by the SETUP_CODE in functions/.env.
export const setupFirstAdmin = onCall(options, async (request) => {
  const expected = process.env.SETUP_CODE
  if (!expected || request.data?.code !== expected) {
    throw new HttpsError('permission-denied', 'Wrong setup code.')
  }
  const admins = await db.collection('users').where('role', '==', 'admin').limit(1).get()
  if (!admins.empty) {
    throw new HttpsError('failed-precondition', 'Setup already done. Sign in instead.')
  }
  return makeUser({
    username: request.data.username,
    name: text(request.data.name, 'Name'),
    pass: password(request.data.password),
    userRole: 'admin',
    mustChangePassword: false,
  })
})

export const createStaff = onCall(options, async (request) => {
  await requireAdmin(request)
  return makeUser({
    username: request.data.username,
    name: text(request.data.name, 'Name'),
    pass: password(request.data.password),
    userRole: role(request.data.role),
    mustChangePassword: true,
  })
})

export const updateStaff = onCall(options, async (request) => {
  const me = await requireAdmin(request)
  const uid = text(request.data.uid, 'User', 128)
  const changes = {}
  if (request.data.name !== undefined) changes.name = text(request.data.name, 'Name')
  if (request.data.role !== undefined) changes.role = role(request.data.role)
  if (request.data.active !== undefined) changes.active = request.data.active === true
  // Stops the last admin locking everyone out.
  if (uid === me && (changes.role === 'staff' || changes.active === false)) {
    throw new HttpsError('failed-precondition', "You can't remove your own admin access.")
  }
  if (request.data.password !== undefined) {
    await auth.updateUser(uid, { password: password(request.data.password) })
    changes.mustChangePassword = uid !== me
    await auth.revokeRefreshTokens(uid)
  }
  if (changes.active !== undefined) {
    await auth.updateUser(uid, { disabled: !changes.active })
    if (!changes.active) await auth.revokeRefreshTokens(uid)
  }
  if (changes.name) await auth.updateUser(uid, { displayName: changes.name })
  await db.doc(`users/${uid}`).update(changes)
  return { ok: true }
})

export const passwordChanged = onCall(options, async (request) => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.')
  await db.doc(`users/${uid}`).update({ mustChangePassword: false })
  return { ok: true }
})
