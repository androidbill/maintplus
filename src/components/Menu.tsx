import { useState } from 'react'
import { reloadFresh, VERSION } from '../lib/update'

export function Menu() {
  const [open, setOpen] = useState(false)
  const [about, setAbout] = useState(false)
  const [note, setNote] = useState('')
  const url = location.href.split('#')[0]

  async function share() {
    setOpen(false)
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Maint+', text: 'Maint+ building maintenance', url })
      } else {
        await navigator.clipboard.writeText(url)
        setNote('Link copied.')
        setTimeout(() => setNote(''), 3000)
      }
    } catch {
      /* The share sheet was closed. */
    }
  }

  return (
    <div className="menu no-print">
      <button type="button" className="hamburger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>☰</button>
      {open && (
        <>
          <div className="scrim" onClick={() => setOpen(false)} />
          <div className="dropdown">
            <button type="button" onClick={() => void reloadFresh()}>🔄 Refresh</button>
            <button type="button" onClick={share}>📤 Share</button>
            <button type="button" onClick={() => { setOpen(false); setAbout(true) }}>ℹ️ About</button>
          </div>
        </>
      )}
      {note && <div className="toast">{note}</div>}
      {about && (
        <div className="modal" onClick={() => setAbout(false)}>
          <div className="card" role="dialog" aria-label="About Maint+" onClick={(e) => e.stopPropagation()}>
            <img src="./icon.svg" alt="" width="88" height="88" />
            <h2>Maint+</h2>
            <p className="muted">Version {VERSION}</p>
            <p>Created by Bill Parsons</p>
            <button type="button" onClick={() => setAbout(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
