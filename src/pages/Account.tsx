import { useEffect, useState, type FormEvent } from 'react'
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth'
import { collection, doc } from 'firebase/firestore'
import { logout, useSession } from '../lib/auth'
import { auth, db } from '../lib/firebase'
import { MIN_PASSWORD } from '../lib/accounts'
import { auditedChange } from '../lib/audit'
import { useBuildings, type Building } from '../lib/buildings'
import { useConfig, useTeam } from '../lib/data'
import { changePassword } from '../lib/password'
import { errorMessage } from '../lib/util'

export function PasswordForm() {
  const me = useSession().profile!
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [message, setMessage] = useState({ text: '', error: false })
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage({ text: '', error: false })
    try {
      const user = auth.currentUser!
      await changePassword(current, next, {
        verify: (password) => reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, password)),
        update: (password) => updatePassword(user, password),
      })
      await auditedChange(doc(db, 'users', user.uid), { mustChangePassword: false }, me, 'password_changed', 'Changed own password')
      setCurrent('')
      setNext('')
      setMessage({ text: 'Password changed.', error: false })
    } catch (e) {
      setMessage({ text: errorMessage(e), error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>Change password</h3>
      <label>Current password<input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
      <label>New password ({MIN_PASSWORD}+ characters)<input type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required value={next} onChange={(e) => setNext(e.target.value)} /></label>
      {message.text && <p className={message.error ? 'error' : 'notice'}>{message.text}</p>}
      <button disabled={busy}>Change password</button>
    </form>
  )
}

function BuildingRow({ building }: { building: Building }) {
  const me = useSession().profile!
  const [name, setName] = useState(building.name)
  const [message, setMessage] = useState('')
  useEffect(() => setName(building.name), [building.name])

  const save = (changes: Partial<Building>, action: string, summary: string) => {
    setMessage('')
    auditedChange(doc(db, 'buildings', building.id), changes, me, action, summary).catch((e) => setMessage(errorMessage(e)))
  }

  return (
    <li className={building.active ? '' : 'inactive'}>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          save({ name: name.trim() }, 'building_renamed', `Renamed building "${building.name}" to "${name.trim()}"`)
        }}
      >
        <input aria-label="Building name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        {name.trim() !== building.name && <button>Rename</button>}
        <button
          type="button"
          className="secondary"
          onClick={() =>
            (!building.active || confirm(`Remove ${building.name}? Its issues are kept.`)) &&
            save(
              { active: !building.active },
              building.active ? 'building_removed' : 'building_restored',
              `${building.active ? 'Removed' : 'Restored'} building "${building.name}"`,
            )
          }
        >
          {building.active ? 'Remove' : 'Restore'}
        </button>
      </form>
      {message && <p className="error">{message}</p>}
    </li>
  )
}

function Buildings() {
  const me = useSession().profile!
  const { buildings } = useBuildings()
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')

  async function add(event: FormEvent) {
    event.preventDefault()
    const next = name.trim()
    if (buildings.some((b) => b.name.toLowerCase() === next.toLowerCase())) return setMessage('That building already exists.')
    setMessage('')
    try {
      await auditedChange(doc(collection(db, 'buildings')), { name: next, active: true }, me, 'building_created', `Added building "${next}"`)
      setName('')
    } catch (e) {
      setMessage(errorMessage(e))
    }
  }

  return (
    <section className="card">
      <h3>Buildings</h3>
      <ul className="plain">{buildings.map((b) => <BuildingRow key={b.id} building={b} />)}</ul>
      <form className="row" onSubmit={add}>
        <input aria-label="New building name" placeholder="New building name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <button>Add building</button>
      </form>
      {message && <p className="error">{message}</p>}
    </section>
  )
}

function Lists() {
  const me = useSession().profile!
  const config = useConfig()
  const team = useTeam()
  const [form, setForm] = useState({ locations: '', categories: '', defaultAssignee: '' })
  const [message, setMessage] = useState('')
  useEffect(() => {
    setForm({ locations: config.locations.join('\n'), categories: config.categories.join('\n'), defaultAssignee: config.defaultAssignee })
  }, [config])

  const lines = (value: string) => [...new Set(value.split('\n').map((l) => l.trim()).filter(Boolean))]

  async function submit(event: FormEvent) {
    event.preventDefault()
    const next = { locations: lines(form.locations), categories: lines(form.categories), defaultAssignee: form.defaultAssignee }
    if (!next.locations.length || !next.categories.length) return setMessage('Keep at least one location and category.')
    setMessage('Saving…')
    try {
      await auditedChange(doc(db, 'config', 'app'), next, me, 'settings_changed', 'Changed locations, categories or the default assignee')
      setMessage('Saved.')
    } catch (e) {
      setMessage(errorMessage(e))
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>Reporting defaults</h3>
      <label>
        Assign new issues to
        <select value={form.defaultAssignee} onChange={(e) => setForm({ ...form, defaultAssignee: e.target.value })}>
          <option value="">Reporter chooses</option>
          {team.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      <label>Locations (one per line)<textarea rows={8} value={form.locations} onChange={(e) => setForm({ ...form, locations: e.target.value })} /></label>
      <label>Categories (one per line)<textarea rows={8} value={form.categories} onChange={(e) => setForm({ ...form, categories: e.target.value })} /></label>
      {message && <p className="muted">{message}</p>}
      <button>Save defaults</button>
    </form>
  )
}

export function Account({ unsent }: { unsent: number }) {
  const me = useSession().profile!
  return (
    <>
      <section className="card">
        <h2>{me.name}</h2>
        <p className="muted">{me.username} · {me.role === 'admin' ? 'Admin' : 'Staff'}</p>
        <button
          className="secondary"
          onClick={() => (!unsent || confirm('You have unsent reports. They will upload the next time you sign in on this device. Sign out?')) && logout(me)}
        >
          Sign out
        </button>
      </section>
      {window.Notification && Notification.permission === 'default' && (
        <section className="card">
          <h3>Task alerts</h3>
          <p className="muted">Get a notification when work is assigned to you while Maint+ is open.</p>
          <button onClick={(e) => { const button = e.currentTarget; void Notification.requestPermission().then(() => button.closest('section')?.remove()) }}>Turn on alerts</button>
        </section>
      )}
      <PasswordForm />
      {me.role === 'admin' && <><Buildings /><Lists /></>}
    </>
  )
}
