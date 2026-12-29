import { useState, type FormEvent } from 'react'
import { useSession } from '../lib/auth'
import { call } from '../lib/firebase'
import { useStaff } from '../lib/staff'
import { errorMessage } from '../lib/util'
import type { Profile } from '../types'

const empty = { name: '', username: '', password: '', role: 'staff' }

function Person({ person, self }: { person: Profile; self: boolean }) {
  const [password, setPassword] = useState<string | null>(null)
  const [message, setMessage] = useState('')

  async function update(changes: Record<string, unknown>, done = '') {
    setMessage('Saving…')
    try {
      await call('updateStaff', { uid: person.uid, ...changes })
      setMessage(done)
      setPassword(null)
    } catch (e) {
      setMessage(errorMessage(e))
    }
  }

  return (
    <li className={`card ${person.active ? '' : 'inactive'}`}>
      <div className="row between">
        <div>
          <strong>{person.name}</strong>
          <div className="muted">
            {person.username} · {person.role === 'admin' ? 'Admin' : 'Staff'}
            {!person.active && ' · Deactivated'}
          </div>
        </div>
      </div>
      <div className="row">
        <button className="secondary" onClick={() => setPassword(password === null ? '' : null)}>Reset password</button>
        {!self && (
          <>
            <button className="secondary" onClick={() => update({ role: person.role === 'admin' ? 'staff' : 'admin' })}>
              Make {person.role === 'admin' ? 'staff' : 'admin'}
            </button>
            <button
              className="secondary"
              onClick={() => (!person.active || confirm(`Deactivate ${person.name}? They will be signed out.`)) && update({ active: !person.active })}
            >
              {person.active ? 'Deactivate' : 'Reactivate'}
            </button>
          </>
        )}
      </div>
      {password !== null && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); void update({ password }, 'Password changed.') }}>
          <input aria-label="New temporary password" placeholder="New temporary password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
          <button>Save</button>
        </form>
      )}
      {message && <p className="muted">{message}</p>}
    </li>
  )
}

export function Staff() {
  const me = useSession().profile!
  const staff = useStaff(true)
  const [form, setForm] = useState(empty)
  const [message, setMessage] = useState({ text: '', error: false })
  const [busy, setBusy] = useState(false)

  const field = (key: keyof typeof empty) => ({
    value: form[key],
    required: true,
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  })

  async function create(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage({ text: '', error: false })
    try {
      await call('createStaff', form)
      setMessage({ text: `Created ${form.username}. Give them the temporary password; they'll choose their own at first sign-in.`, error: false })
      setForm(empty)
    } catch (e) {
      setMessage({ text: errorMessage(e), error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <form className="card" onSubmit={create} autoComplete="off">
        <h2>Add a login</h2>
        <label>Full name<input {...field('name')} maxLength={80} /></label>
        <label>Username<input {...field('username')} autoCapitalize="none" placeholder="e.g. jsmith" /></label>
        <label>Temporary password<input {...field('password')} minLength={8} autoComplete="off" /></label>
        <label>
          Role
          <select {...field('role')}>
            <option value="staff">Staff — report issues</option>
            <option value="admin">Admin — manage everything</option>
          </select>
        </label>
        {message.text && <p className={message.error ? 'error' : 'notice'}>{message.text}</p>}
        <button disabled={busy}>{busy ? 'Creating…' : 'Create login'}</button>
      </form>
      <ul className="plain">
        {staff.map((p) => <Person key={p.uid} person={p} self={p.uid === me.uid} />)}
      </ul>
    </>
  )
}
