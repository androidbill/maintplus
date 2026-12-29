// Creating logins from the app itself, without paid server functions.
// The security rules decide who may do it: a login is useless without its users/ document.
import {
  createUserWithEmailAndPassword,
  deleteUser,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth'
import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore'
import { db, spareAuth, spareDb } from './firebase'
import { toEmail } from './auth'

interface NewLogin { name: string; username: string; password: string }

function account({ name, username }: NewLogin, role: string, mustChangePassword: boolean) {
  return {
    name: name.trim(),
    username: username.trim().toLowerCase(),
    role: role === 'admin' ? 'admin' : 'staff',
    active: true,
    mustChangePassword,
    createdAt: serverTimestamp(),
  }
}

function check({ name, username }: NewLogin) {
  if (!name.trim()) throw new Error('Name is required.')
  const login = username.trim()
  if (!login.includes('@') && !/^[a-z0-9._-]{3,30}$/i.test(login)) {
    throw new Error('Use an email address, or a username of 3-30 letters, numbers, dots, dashes or underscores.')
  }
}

export async function createStaff(form: NewLogin & { role: string }) {
  check(form)
  let user: User
  try {
    user = (await createUserWithEmailAndPassword(spareAuth, toEmail(form.username), form.password)).user
  } catch (error) {
    if ((error as { code?: string }).code === 'auth/email-already-in-use') {
      throw new Error('That username or email is already taken.')
    }
    throw error
  }
  try {
    await setDoc(doc(db, 'users', user.uid), account(form, form.role, true))
  } catch (error) {
    // Don't leave a half-made login that blocks the name.
    await deleteUser(user)
    throw error
  } finally {
    await signOut(spareAuth)
  }
}

export async function setupFirstAdmin(form: NewLogin & { code: string }) {
  check(form)
  const email = toEmail(form.username)
  // A retry after a wrong code finds the login already there.
  const { user } = await createUserWithEmailAndPassword(spareAuth, email, form.password).catch((error) => {
    if (error.code !== 'auth/email-already-in-use') throw error
    return signInWithEmailAndPassword(spareAuth, email, form.password)
  })
  try {
    const batch = writeBatch(spareDb)
    batch.set(doc(spareDb, 'setup', 'owner'), { uid: user.uid, code: form.code.trim() })
    batch.set(doc(spareDb, 'users', user.uid), account(form, 'admin', false))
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
