import { useEffect, useState, type FormEvent } from 'react'
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth'
import { doc, setDoc, updateDoc } from 'firebase/firestore'
import { logout, useSession } from '../lib/auth'
import { auth, db } from '../lib/firebase'
import { useConfig } from '../lib/data'
import { errorMessage } from '../lib/util'

export function PasswordForm() {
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
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, current))
      await updatePassword(user, next)
      // Not awaited: the password is already changed.
      void updateDoc(doc(db, 'users', user.uid), { mustChangePassword: false })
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
      <label>New password (8+ characters)<input type="password" autoComplete="new-password" minLength={8} required value={next} onChange={(e) => setNext(e.target.value)} /></label>
      {message.text && <p className={message.error ? 'error' : 'notice'}>{message.text}</p>}
      <button disabled={busy}>Change password</button>
    </form>
  )
}

function BuildingSettings() {
  const config = useConfig()
  const [form, setForm] = useState({ buildingName: '', locations: '', categories: '' })
  const [message, setMessage] = useState('')
  useEffect(() => {
    setForm({
      buildingName: config.buildingName,
      locations: config.locations.join('\n'),
      categories: config.categories.join('\n'),
    })
  }, [config])

  const lines = (value: string) => [...new Set(value.split('\n').map((l) => l.trim()).filter(Boolean))]

  async function submit(event: FormEvent) {
    event.preventDefault()
    const next = { buildingName: form.buildingName.trim(), locations: lines(form.locations), categories: lines(form.categories) }
    if (!next.locations.length || !next.categories.length) return setMessage('Keep at least one location and category.')
    setMessage('Saving…')
    try {
      await setDoc(doc(db, 'config', 'app'), next)
      setMessage('Saved.')
    } catch (e) {
      setMessage(errorMessage(e))
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>Building settings</h3>
      <label>Building name<input required maxLength={60} value={form.buildingName} onChange={(e) => setForm({ ...form, buildingName: e.target.value })} /></label>
      <label>Locations (one per line)<textarea rows={8} value={form.locations} onChange={(e) => setForm({ ...form, locations: e.target.value })} /></label>
      <label>Categories (one per line)<textarea rows={8} value={form.categories} onChange={(e) => setForm({ ...form, categories: e.target.value })} /></label>
      {message && <p className="muted">{message}</p>}
      <button>Save settings</button>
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
          onClick={() => (!unsent || confirm('You have unsent reports. They will upload the next time you sign in on this device. Sign out?')) && logout()}
        >
          Sign out
        </button>
      </section>
      <PasswordForm />
      {me.role === 'admin' && <BuildingSettings />}
    </>
  )
}
