// Managing logins from the app itself, without paid server functions.
// The security rules decide who may do it: a login is useless without its users/ document.
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth'
import { doc, getDoc, runTransaction, serverTimestamp, writeBatch, type DocumentData } from 'firebase/firestore'
import { auditedChange, record, type Actor } from './audit'
import { db, spareAuth, spareDb } from './firebase'
import { LOGIN_DOMAIN, toEmail } from './auth'
import type { Profile } from '../types'

export const MIN_PASSWORD = 6 // Firebase's own minimum.

interface NewLogin { name: string; username: string; password: string }

const clean = (username: string) => username.trim().toLowerCase()

function account({ name, username }: NewLogin, role: string, mustChangePassword: boolean, personId: string) {
  return {
    name: name.trim(),
    username: clean(username),
    role: role === 'admin' ? 'admin' : 'staff',
    active: true,
    removed: false,
    replaced: false,
    mustChangePassword,
    personId,
    createdAt: serverTimestamp(),
  }
}

function checkUsername(username: string) {
  const login = username.trim()
  if (!login.includes('@') && !/^[a-z0-9._-]{3,30}$/i.test(login)) {
    throw new Error('Use an email address, or a username of 3-30 letters, numbers, dots, dashes or underscores.')
  }
}

const taken = (error: unknown) => (error as { code?: string }).code === 'auth/email-already-in-use'

/**
 * Creates the Firebase sign-in behind a username. A username that was used before
 * gets a numbered address, recorded in logins/ so sign-in can find it.
 */
async function createSignIn(username: string, password: string): Promise<{ user: User; alias: boolean }> {
  const name = clean(username)
  const email = toEmail(name)
  for (let n = 1; n <= 20; n++) {
    try {
      const address = n === 1 ? email : `${name}.${n}@${LOGIN_DOMAIN}`
      const { user } = await createUserWithEmailAndPassword(spareAuth, address, password)
      // Also needed if an old record points this username elsewhere.
      const alias = n > 1 || (await getDoc(doc(db, 'logins', name))).exists()
      return { user, alias }
    } catch (error) {
      if (!taken(error)) throw error
      if (name.includes('@')) break
    }
  }
  throw new Error('That email or username already has a login. Pick another, or restore the removed account.')
}

export async function createStaff(form: NewLogin & { role: string }, actor: Actor, existing: Profile[]) {
  if (!form.name.trim()) throw new Error('Name is required.')
  checkUsername(form.username)
  const name = clean(form.username)
  if (existing.some((p) => p.username === name && !p.removed && !p.replaced)) {
    throw new Error('That username or email is already taken.')
  }
  const { user, alias } = await createSignIn(name, form.password)
  try {
    const batch = writeBatch(db)
    record(batch, doc(db, 'users', user.uid), null, account(form, form.role, true, user.uid), actor,
      'account_created', `Created ${form.role} login "${name}" for ${form.name.trim()}`)
    if (alias) {
      const ref = doc(db, 'logins', name)
      const before = (await getDoc(ref)).data() ?? null
      record(batch, ref, before, { email: user.email }, actor, 'login_changed', `Pointed "${name}" at a new sign-in`)
    }
    await batch.commit()
  } catch (error) {
    // Don't leave a half-made sign-in behind.
    await user.delete()
    throw error
  } finally {
    await signOut(spareAuth)
  }
}

/**
 * Sets a new password and/or username for someone else. The app can't edit another
 * person's sign-in, so it makes a new one and moves the account across.
 */
export async function replaceLogin(person: Profile, username: string, password: string, actor: Actor, existing: Profile[]) {
  checkUsername(username)
  const name = clean(username)
  if (existing.some((p) => p.uid !== person.uid && p.username === name && !p.removed && !p.replaced)) {
    throw new Error('That username is already taken.')
  }
  if (name.includes('@')) throw new Error('Email logins reset their password by email.')
  const { user, alias } = await createSignIn(name, password)
  try {
    await runTransaction(db, async (tx) => {
      const oldRef = doc(db, 'users', person.uid)
      const loginRef = doc(db, 'logins', name)
      const before = (await tx.get(oldRef)).data() as DocumentData
      const login = alias ? ((await tx.get(loginRef)).data() ?? null) : null
      const what = name === person.username ? 'Set a new password' : `Changed username to "${name}" and set a password`
      record(tx, doc(db, 'users', user.uid), null,
        { ...before, username: name, personId: person.personId, active: before.active, mustChangePassword: true },
        actor, 'password_set', `${what} for ${person.name}`)
      record(tx, oldRef, before, { ...before, active: false, replaced: true }, actor,
        'login_retired', `Retired the old sign-in of ${person.name}`)
      if (alias) record(tx, loginRef, login, { email: user.email }, actor, 'login_changed', `Pointed "${name}" at a new sign-in`)
    })
  } catch (error) {
    await user.delete()
    throw error
  } finally {
    await signOut(spareAuth)
  }
}

export const changeAccount = (person: Profile, changes: DocumentData, actor: Actor, action: string, summary: string) =>
  auditedChange(doc(db, 'users', person.uid), changes, actor, action, summary)

export async function setupFirstAdmin(form: NewLogin & { code: string }) {
  if (!form.name.trim()) throw new Error('Name is required.')
  checkUsername(form.username)
  const email = toEmail(form.username)
  // A retry after a wrong code finds the sign-in already there.
  const { user } = await createUserWithEmailAndPassword(spareAuth, email, form.password).catch((error) => {
    if (!taken(error)) throw error
    return signInWithEmailAndPassword(spareAuth, email, form.password)
  })
  try {
    const batch = writeBatch(spareDb)
    batch.set(doc(spareDb, 'setup', 'owner'), { uid: user.uid, code: form.code.trim() })
    record(batch, doc(spareDb, 'users', user.uid), null, account(form, 'admin', false, user.uid),
      { uid: user.uid, name: form.name.trim() }, 'account_created', 'Created the first admin account', spareDb)
    await batch.commit()
  } catch (error) {
    if ((error as { code?: string }).code === 'permission-denied') {
      throw new Error('Wrong setup code, or setup was already done.')
    }
    throw error
  } finally {
    await signOut(spareAuth)
  }
}
