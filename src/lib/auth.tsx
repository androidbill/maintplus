import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { doc, getDoc, onSnapshot } from 'firebase/firestore'
import { logEvent } from './audit'
import { auth, db } from './firebase'
import type { Profile } from '../types'

// Usernames are turned into addresses on this made-up domain for Firebase Auth.
export const LOGIN_DOMAIN = 'staff.maintplus.app'

export const toEmail = (username: string) => {
  const name = username.trim().toLowerCase()
  return name.includes('@') ? name : `${name}@${LOGIN_DOMAIN}`
}

const toProfile = (uid: string, data: object) =>
  ({ uid, personId: uid, removed: false, replaced: false, ...data }) as Profile

export async function login(username: string, password: string) {
  const name = username.trim().toLowerCase()
  // Set when an admin has given this username a new sign-in.
  const alias = name.includes('/') ? undefined : (await getDoc(doc(db, 'logins', name)).catch(() => null))?.data()
  const { user } = await signInWithEmailAndPassword(auth, alias?.email ?? toEmail(name), password)
  const data = (await getDoc(doc(db, 'users', user.uid))).data()
  if (data?.active) void logEvent({ uid: user.uid, name: data.name }, 'signed_in', `Signed in as "${name}"`)
}

export async function logout(who?: Profile) {
  // Give the log entry a moment, but never trap someone who is offline.
  if (who) {
    await Promise.race([
      logEvent(who, 'signed_out', 'Signed out'),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ])
  }
  await signOut(auth)
}

interface Session { loading: boolean; profile: Profile | null; notice: string }

const Context = createContext<Session>({ loading: true, profile: null, notice: '' })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ loading: true, profile: null, notice: '' })

  useEffect(() => {
    let stopProfile = () => {}
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopProfile()
      if (!user) {
        setSession((s) => ({ loading: false, profile: null, notice: s.notice }))
        return
      }
      setSession({ loading: true, profile: null, notice: '' })
      stopProfile = onSnapshot(
        doc(db, 'users', user.uid),
        { includeMetadataChanges: true },
        (snap) => {
          const data = snap.data()
          // An empty cache answer isn't proof the account is missing.
          if (!data && snap.metadata.fromCache) return
          if (!data?.active) {
            setSession({ loading: false, profile: null, notice: 'This account is not active.' })
            void signOut(auth)
            return
          }
          setSession({ loading: false, profile: toProfile(user.uid, data), notice: '' })
        },
        () => {
          setSession({ loading: false, profile: null, notice: 'Could not load your account.' })
          void signOut(auth)
        },
      )
    })
    return () => {
      stopProfile()
      stopAuth()
    }
  }, [])

  return <Context.Provider value={session}>{children}</Context.Provider>
}

export const useSession = () => useContext(Context)
