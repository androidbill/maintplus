// Keeps everyone on the latest release: compare the running build with the published one.
export const VERSION = __APP_VERSION__

const TRIED = 'maintplus-update-tried'

/** Throws away the cached app and reloads. Unsent reports are stored separately and stay. */
export async function reloadFresh() {
  if (navigator.onLine) {
    const registrations = (await navigator.serviceWorker?.getRegistrations?.().catch(() => [])) ?? []
    // Other apps share this github.io origin, so only touch our own.
    const mine = registrations.filter((r) => location.href.startsWith(r.scope))
    for (const registration of mine) await registration.unregister()
    for (const key of (await window.caches?.keys()) ?? []) {
      if (mine.some((r) => key.endsWith(r.scope))) await caches.delete(key)
    }
  }
  location.reload()
}

export async function updateIfBehind() {
  if (import.meta.env.DEV || !navigator.onLine) return
  try {
    const response = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!response.ok) return
    const { version } = (await response.json()) as { version: string }
    // Only try once per release, so a slow CDN can't cause a reload loop.
    if (version === VERSION || sessionStorage.getItem(TRIED) === version) return
    sessionStorage.setItem(TRIED, version)
    await reloadFresh()
  } catch {
    /* Try again next time. */
  }
}
