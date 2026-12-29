import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db } from './firebase'
import type { Profile } from '../types'

// Usernames are turned into addresses on this made-up domain for Firebase Auth.
const LOGIN_DOMAIN = 'staff.maintplus.app'

export const toEmail = (username: string) => {
  const name = username.trim().toLowerCase()
  return name.includes('@') ? name : `${name}@${LOGIN_DOMAIN}`
}

export const login = (username: string, password: string) =>
  signInWithEmailAndPassword(auth, toEmail(username), password)

export const logout = () => signOut(auth)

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
            void logout()
            return
          }
          setSession({ loading: false, profile: { uid: user.uid, ...data } as Profile, notice: '' })
        },
        () => {
          setSession({ loading: false, profile: null, notice: 'Could not load your account.' })
          void logout()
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
