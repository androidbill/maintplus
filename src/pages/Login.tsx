import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { sendPasswordResetEmail } from 'firebase/auth'
import { MIN_PASSWORD, setupFirstAdmin } from '../lib/accounts'
import { ANONYMOUS, logEvent } from '../lib/audit'
import { useBuildings } from '../lib/buildings'
import { auth, configured } from '../lib/firebase'
import { login, useSession } from '../lib/auth'
import { errorMessage } from '../lib/util'

export function Login({ setup = false }: { setup?: boolean }) {
  const { notice } = useSession()
  const navigate = useNavigate()
  const { buildings, selected, select } = useBuildings()
  const open = buildings.filter((b) => b.active)
  const building = open.some((b) => b.id === selected) ? selected : ''
  const [form, setForm] = useState({ username: setup ? 'admin' : '', password: '', name: '', code: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const field = (key: keyof typeof form) => ({
    value: form[key],
    required: true,
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  })

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (setup) await setupFirstAdmin(form)
      await login(form.username, form.password)
      if (!building && open.length === 1) select(open[0].id)
      navigate('/')
    } catch (e) {
      // The username only, never the password.
      if (!setup) void logEvent(ANONYMOUS, 'sign_in_failed', `Failed sign-in for "${form.username.trim().slice(0, 80)}"`)
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  const [sent, setSent] = useState('')
  async function forgot() {
    const email = form.username.trim()
    setError('')
    if (!email.includes('@')) return setSent('Username logins: ask an admin for help.')
    try {
      await sendPasswordResetEmail(auth, email)
      void logEvent(ANONYMOUS, 'reset_requested', `Password reset requested for ${email.slice(0, 80)}`)
      setSent('If that address has a login, a reset link is on its way.')
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <main className="login">
      <img src="./icon.svg" alt="" width="72" height="72" />
      <h1>Maint+</h1>
      <p className="muted">{setup ? 'Create the first admin account' : 'Building maintenance log'}</p>
      {!configured && <p className="error">Firebase is not configured for this build.</p>}
      <form className="card" onSubmit={submit}>
        {!setup && open.length > 0 && (
          <label>
            Building
            <select required={open.length > 1} value={building || (open.length === 1 ? open[0].id : '')} onChange={(e) => select(e.target.value)}>
              <option value="" disabled>Choose your building…</option>
              {open.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
        {setup && (
          <>
            <label>Setup code<input {...field('code')} autoComplete="off" /></label>
            <label>Your name<input {...field('name')} autoComplete="name" /></label>
          </>
        )}
        <label>{setup ? 'Email or username' : 'Username or email'}<input {...field('username')} autoComplete="username" autoCapitalize="none" /></label>
        <label>
          Password
          <input type="password" {...field('password')} minLength={setup ? MIN_PASSWORD : undefined} autoComplete={setup ? 'new-password' : 'current-password'} />
        </label>
        {(error || notice) && <p className="error">{error || notice}</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : setup ? 'Create admin account' : 'Sign in'}</button>
      </form>
      <p className="muted">
        {setup
          ? <Link to="/">Back to sign in</Link>
          : sent || <button type="button" className="link" onClick={forgot}>Forgot your password?</button>}
      </p>
    </main>
  )
}
