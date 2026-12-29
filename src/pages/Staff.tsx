import { useState, type FormEvent } from 'react'
import { sendPasswordResetEmail } from 'firebase/auth'
import { changeAccount, createStaff, MIN_PASSWORD, replaceLogin } from '../lib/accounts'
import { logEvent } from '../lib/audit'
import { useSession } from '../lib/auth'
import { auth } from '../lib/firebase'
import { useStaff } from '../lib/staff'
import { errorMessage } from '../lib/util'
import type { Profile } from '../types'

const empty = { name: '', username: '', password: '', role: 'staff' }

function Person({ person, staff }: { person: Profile; staff: Profile[] }) {
  const me = useSession().profile!
  const self = person.uid === me.uid
  const byEmail = person.username.includes('@')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ name: '', role: 'staff', username: '', password: '' })
  const [message, setMessage] = useState({ text: '', error: false })
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<unknown>, done = '') {
    setBusy(true)
    setMessage({ text: 'Saving…', error: false })
    try {
      await action()
      setMessage({ text: done, error: false })
      setEditing(false)
    } catch (e) {
      setMessage({ text: errorMessage(e), error: true })
    } finally {
      setBusy(false)
    }
  }

  const toggle = () => {
    setForm({ name: person.name, role: person.role, username: person.username, password: '' })
    setMessage({ text: '', error: false })
    setEditing(!editing)
  }

  function save(event: FormEvent) {
    event.preventDefault()
    const name = form.name.trim()
    const newLogin = !self && !byEmail && (form.password !== '' || form.username.trim().toLowerCase() !== person.username)
    if (newLogin && form.password.length < MIN_PASSWORD) {
      return setMessage({ text: `A new username or password needs a password of ${MIN_PASSWORD}+ characters.`, error: true })
    }
    void run(async () => {
      const edits = [
        name !== person.name && `name "${person.name}" → "${name}"`,
        form.role !== person.role && `role ${person.role} → ${form.role}`,
      ].filter(Boolean)
      if (edits.length) {
        await changeAccount(person, { name, role: form.role }, me, 'account_edited', `Edited ${person.username}: ${edits.join(', ')}`)
      }
      if (newLogin) {
        await replaceLogin({ ...person, name, role: form.role as Profile['role'] }, form.username, form.password, me, staff)
      }
    }, newLogin ? 'Saved. They choose their own password at next sign-in.' : 'Saved.')
  }

  const setStatus = (changes: { active: boolean; removed: boolean }, action: string, verb: string) =>
    run(() => changeAccount(person, changes, me, action, `${verb} ${person.name} (${person.username})`))

  return (
    <li className={`card ${person.active ? '' : 'inactive'}`}>
      <strong>{person.name}</strong>
      <div className="muted">
        {person.username} · {person.role === 'admin' ? 'Admin' : 'Staff'}
        {person.removed ? ' · Removed' : !person.active && ' · Deactivated'}
      </div>
      <div className="row">
        {person.removed ? (
          <button
            className="secondary"
            disabled={busy || staff.some((p) => p.uid !== person.uid && !p.removed && !p.replaced && p.username === person.username)}
            onClick={() => setStatus({ active: true, removed: false }, 'account_restored', 'Restored')}
          >
            Restore
          </button>
        ) : (
          <>
            <button className="secondary" onClick={toggle}>{editing ? 'Cancel' : 'Edit'}</button>
            {byEmail && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => run(async () => {
                  await sendPasswordResetEmail(auth, person.username)
                  await logEvent(me, 'reset_email', `Emailed a password reset link to ${person.username}`)
                }, 'Reset link emailed.')}
              >
                Email reset link
              </button>
            )}
            {!self && (
              <>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    (!person.active || confirm(`Deactivate ${person.name}? They will be signed out.`)) &&
                    setStatus({ active: !person.active, removed: false }, person.active ? 'account_deactivated' : 'account_reactivated', person.active ? 'Deactivated' : 'Reactivated')
                  }
                >
                  {person.active ? 'Deactivate' : 'Reactivate'}
                </button>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    confirm(`Remove ${person.name}? They lose all access. Their past reports and history are kept.`) &&
                    setStatus({ active: false, removed: true }, 'account_removed', 'Removed')
                  }
                >
                  Remove
                </button>
              </>
            )}
          </>
        )}
      </div>
      {editing && (
        <form onSubmit={save} autoComplete="off">
          <label>Full name<input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          {!self && (
            <label>
              Role
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="staff">Staff</option>
                <option value="admin">Admin</option>
              </select>
            </label>
          )}
          {!self && !byEmail && (
            <>
              <label>Username<input required autoCapitalize="none" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>
              <label>New password (leave blank to keep)<input autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
            </>
          )}
          {self && <p className="muted">Change your own password under Account.</p>}
          <button disabled={busy}>Save changes</button>
        </form>
      )}
      {message.text && <p className={message.error ? 'error' : 'muted'}>{message.text}</p>}
    </li>
  )
}

export function Staff() {
  const me = useSession().profile!
  const staff = useStaff(true)
  const [form, setForm] = useState(empty)
  const [message, setMessage] = useState({ text: '', error: false })
  const [busy, setBusy] = useState(false)
  const [showRemoved, setShowRemoved] = useState(false)
  const current = staff.filter((p) => !p.replaced && (showRemoved || !p.removed))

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
      await createStaff(form, me, staff)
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
        <label>Email or username<input {...field('username')} autoCapitalize="none" placeholder="e.g. jsmith" /></label>
        <label>Temporary password<input {...field('password')} minLength={MIN_PASSWORD} autoComplete="off" /></label>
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
      {staff.some((p) => p.removed && !p.replaced) && (
        <button className="link" onClick={() => setShowRemoved(!showRemoved)}>{showRemoved ? 'Hide' : 'Show'} removed accounts</button>
      )}
      <ul className="plain">
        {current.map((p) => <Person key={p.uid} person={p} staff={staff} />)}
      </ul>
    </>
  )
}
