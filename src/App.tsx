import { useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { logout, useSession } from './lib/auth'
import { useConfig } from './lib/data'
import { useOutbox } from './lib/outbox'
import { Account, PasswordForm } from './pages/Account'
import { IssueDetail } from './pages/IssueDetail'
import { Issues } from './pages/Issues'
import { Login } from './pages/Login'
import { Report } from './pages/Report'
import { Staff } from './pages/Staff'

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}

function Shell() {
  const me = useSession().profile!
  const config = useConfig()
  const drafts = useOutbox()
  const admin = me.role === 'admin'
  return (
    <>
      <header>
        <img src="./icon.svg" alt="" width="28" height="28" />
        <strong>Maint+</strong>
        <span>{config.buildingName}</span>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Issues drafts={drafts} />} />
          <Route path="/report" element={<Report />} />
          <Route path="/issue/:id" element={<IssueDetail />} />
          <Route path="/account" element={<Account unsent={drafts.length} />} />
          {admin && <Route path="/staff" element={<Staff />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav>
        <NavLink to="/" end>📋<span>Issues</span></NavLink>
        <NavLink to="/report" className="report">➕<span>Report</span></NavLink>
        {admin && <NavLink to="/staff">👥<span>Staff</span></NavLink>}
        <NavLink to="/account">⚙️<span>Account</span></NavLink>
      </nav>
    </>
  )
}

export function App() {
  const { loading, profile } = useSession()
  const online = useOnline()
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  return (
    <>
      {!online && <div className="banner">You're offline. Reports are saved and sent later.</div>}
      {needRefresh && (
        <button className="banner" onClick={() => updateServiceWorker(true)}>A new version is ready. Tap to update.</button>
      )}
      {loading ? (
        <p className="muted empty">Loading…</p>
      ) : !profile ? (
        <Routes>
          <Route path="/setup" element={<Login setup />} />
          <Route path="*" element={<Login />} />
        </Routes>
      ) : profile.mustChangePassword ? (
        <main>
          <p className="notice">Welcome, {profile.name}. Choose your own password to continue. The current password is the temporary one you were given.</p>
          <PasswordForm />
          <button className="link" onClick={logout}>Sign out</button>
        </main>
      ) : (
        <Shell />
      )}
    </>
  )
}
