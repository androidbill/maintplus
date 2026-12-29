import { useEffect, useState } from 'react'
import { doc } from 'firebase/firestore'
import { Link, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import { Icon } from './components/Icon'
import { Menu } from './components/Menu'
import { updateIfBehind, VERSION } from './lib/update'
import { logout, useSession } from './lib/auth'
import { auditedChange } from './lib/audit'
import { ALL, useBuildings } from './lib/buildings'
import { useIssues, useTeam } from './lib/data'
import { db } from './lib/firebase'
import { useStaff } from './lib/staff'
import { useMyTasks } from './lib/tasks'
import { useOutbox } from './lib/outbox'
import { Account, PasswordForm } from './pages/Account'
import { Audit } from './pages/Audit'
import { IssueDetail } from './pages/IssueDetail'
import { Insights } from './pages/Insights'
import { Issues } from './pages/Issues'
import { Login } from './pages/Login'
import { Report } from './pages/Report'
import { Staff } from './pages/Staff'
import { Workload } from './pages/Workload'

// Offline support. New releases are applied by updateIfBehind at sign-in.
registerSW({ immediate: true })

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

/** Keeps the list of assignable people in step with the accounts, whenever an admin is on. */
function useTeamSync() {
  const me = useSession().profile!
  const staff = useStaff(me.role === 'admin')
  const team = useTeam()
  const wanted = JSON.stringify(
    staff.filter((p) => p.active && !p.removed && !p.replaced).map((p) => ({ id: p.personId, name: p.name })),
  )
  const current = JSON.stringify(team.members.map((m) => ({ id: m.id, name: m.name })))

  useEffect(() => {
    if (!staff.length || !team.loaded || wanted === current || !navigator.onLine) return
    auditedChange(doc(db, 'config', 'team'), { members: JSON.parse(wanted) }, me, 'team_updated', 'Updated who issues can be assigned to')
      .catch((e) => console.error('Could not update the team list', e))
  }, [wanted, current, team.loaded])
}

function Shell() {
  const me = useSession().profile!
  const { buildings, selected, select } = useBuildings()
  const open = buildings.filter((b) => b.active)
  const drafts = useOutbox()
  const { issues, loading } = useIssues()
  const tasks = useMyTasks(issues, loading, me.personId)
  useTeamSync()
  const admin = me.role === 'admin'
  return (
    <>
      <header>
        <img src="./icon.svg" alt="" width="28" height="28" />
        <div className="title">
          <strong>Maint+</strong>
          <small>v{VERSION}</small>
        </div>
        {open.length > 0 && (
          <select aria-label="Building" value={open.some((b) => b.id === selected) ? selected : ALL} onChange={(e) => select(e.target.value)}>
            <option value={ALL}>All buildings</option>
            {open.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <Menu />
      </header>
      {tasks.fresh && (
        <div className="alert">
          <Link to={`/issue/${tasks.fresh.id}`} onClick={tasks.dismiss}>New task for you: <b>{tasks.fresh.title}</b></Link>
          <button aria-label="Dismiss" onClick={tasks.dismiss}>×</button>
        </div>
      )}
      <main>
        <Routes>
          <Route path="/" element={<Issues drafts={drafts} />} />
          <Route path="/report" element={<Report />} />
          <Route path="/workload" element={<Workload />} />
          <Route path="/issue/:id" element={<IssueDetail />} />
          <Route path="/account" element={<Account unsent={drafts.length} />} />
          {admin && <Route path="/staff" element={<Staff />} />}
          {admin && <Route path="/audit" element={<Audit />} />}
          {admin && <Route path="/insights" element={<Insights />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav>
        <NavLink to="/" end>
          <Icon name="list" />
          {tasks.count > 0 && <em aria-label={`${tasks.count} assigned to you`}>{tasks.count}</em>}
          <span>Issues</span>
        </NavLink>
        <NavLink to="/report" className="report"><i><Icon name="plus" size={26} /></i><span>Report</span></NavLink>
        {admin && <NavLink to="/staff"><Icon name="users" /><span>Staff</span></NavLink>}
        {admin && <NavLink to="/audit"><Icon name="shield" /><span>Audit</span></NavLink>}
        <NavLink to="/account"><Icon name="user" /><span>Account</span></NavLink>
      </nav>
    </>
  )
}

export function App() {
  const { loading, profile } = useSession()
  const online = useOnline()
  const uid = profile?.uid

  // On sign-in, and whenever the app is opened while signed in.
  useEffect(() => {
    if (uid) void updateIfBehind()
  }, [uid])

  return (
    <>
      {!online && <div className="banner">You're offline. Reports are saved and sent later.</div>}
      {(!profile || profile.mustChangePassword) && <><small className="version-corner">v{VERSION}</small><div className="menu-holder"><Menu /></div></>}
      {loading ? (
        <p className="muted empty">Loading…</p>
      ) : !profile ? (
        <Routes>
          <Route path="/setup" element={<Login key="setup" setup />} />
          <Route path="*" element={<Login />} />
        </Routes>
      ) : profile.mustChangePassword ? (
        <main>
          <p className="notice">Welcome, {profile.name}. Choose your own password to continue. The current password is the temporary one you were given.</p>
          <PasswordForm />
          <button className="link" onClick={() => logout(profile)}>Sign out</button>
        </main>
      ) : (
        <Shell />
      )}
    </>
  )
}
