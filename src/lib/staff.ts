import { useEffect, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from './firebase'
import type { Profile } from '../types'

/** All accounts, sorted by name. Only admins may read them. */
export function useStaff(enabled: boolean) {
  const [staff, setStaff] = useState<Profile[]>([])
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(collection(db, 'users'), (snap) =>
      setStaff(
        snap.docs
          .map((d) => ({ uid: d.id, personId: d.id, removed: false, replaced: false, ...d.data() }) as Profile)
          .sort((a, b) => a.name.localeCompare(b.name)),
      ),
    )
  }, [enabled])
  return staff
}
