import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { call, configured } from '../lib/firebase'
import { login, useSession } from '../lib/auth'
import { errorMessage } from '../lib/util'

export function Login({ setup = false }: { setup?: boolean }) {
  const { notice } = useSession()
  const navigate = useNavigate()
  const [form, setForm] = useState({ username: '', password: '', name: '', code: '' })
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
      if (setup) await call('setupFirstAdmin', form)
      await login(form.username, form.password)
      navigate('/')
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <img src="./icon.svg" alt="" width="72" height="72" />
      <h1>Maint+</h1>
      <p className="muted">{setup ? 'Create the first admin account' : 'Building maintenance log'}</p>
      {!configured && <p className="error">Firebase is not configured for this build.</p>}
      <form className="card" onSubmit={submit}>
        {setup && (
          <>
            <label>Setup code<input {...field('code')} autoComplete="off" /></label>
            <label>Your name<input {...field('name')} autoComplete="name" /></label>
          </>
        )}
        <label>Username<input {...field('username')} autoComplete="username" autoCapitalize="none" /></label>
        <label>
          Password
          <input type="password" {...field('password')} minLength={setup ? 8 : undefined} autoComplete={setup ? 'new-password' : 'current-password'} />
        </label>
        {(error || notice) && <p className="error">{error || notice}</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : setup ? 'Create admin account' : 'Sign in'}</button>
      </form>
      <p className="muted">
        {setup ? <Link to="/">Back to sign in</Link> : 'Forgot your password? Ask an admin to reset it.'}
      </p>
    </main>
  )
}
