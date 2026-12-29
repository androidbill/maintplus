// Tells people about work assigned to them while the app is open. (Alerts to a closed
// app would need a paid server.)
import { useEffect, useRef, useState } from 'react'
import { isClosed, type Issue } from '../types'

export function useMyTasks(issues: Issue[], loading: boolean, personId: string) {
  const mine = issues.filter((i) => i.assignedTo === personId && !i.deleted && !isClosed(i.status))
  const seen = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Issue | null>(null)
  const ids = mine.map((i) => i.id).join()

  useEffect(() => {
    if (loading) return
    const added = seen.current ? mine.filter((i) => !seen.current!.has(i.id)) : []
    seen.current = new Set(mine.map((i) => i.id))
    if (added.length) {
      setFresh(added[0])
      if (window.Notification?.permission === 'granted') {
        void navigator.serviceWorker?.ready.then((r) =>
          r.showNotification('New maintenance task', { body: added[0].title, icon: './icon-192.png' }),
        ).catch(() => {})
      }
    }
    // Count on the home-screen icon, where the phone supports it.
    void (mine.length ? navigator.setAppBadge?.(mine.length) : navigator.clearAppBadge?.())?.catch(() => {})
  }, [ids, loading])

  return { count: mine.length, fresh, dismiss: () => setFresh(null) }
}
