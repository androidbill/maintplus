import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../lib/auth'
import { useBuildings } from '../lib/buildings'
import { changeIssue, useIssues, useTeam } from '../lib/data'
import { errorMessage } from '../lib/util'
import { isOpen, workload } from '../lib/workload'
import type { Issue, Member } from '../types'

/** Admin tool: hand all of one person's open work to someone else, e.g. when they're away. */
function MoveAll({ issues, from, members }: { issues: Issue[]; from: Member; members: Member[] }) {
  const me = useSession().profile!
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function move(to: Member) {
    if (!navigator.onLine) return setMessage('Reassigning needs a connection.')
    if (!confirm(`Move ${issues.length} open issue(s) from ${from.name} to ${to.name}?`)) return
    setBusy(true)
    let moved = 0
    try {
      for (const issue of issues) {
        setMessage(`Moving ${moved + 1} of ${issues.length}…`)
        await changeIssue(issue, me, { assignedTo: to.id, assignedToName: to.name }, `Assigned to ${to.name}`)
        moved++
      }
      setMessage('')
    } catch (e) {
      setMessage(`Moved ${moved}. ${errorMessage(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <select
        aria-label={`Move ${from.name}'s open issues`}
        value=""
        disabled={busy}
        onChange={(e) => {
          const to = members.find((m) => m.id === e.target.value)
          if (to) void move(to)
        }}
      >
        <option value="">Move their open issues to…</option>
        {members.filter((m) => m.id !== from.id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      {message && <p className="muted">{message}</p>}
    </>
  )
}

export function Workload() {
  const me = useSession().profile!
  const admin = me.role === 'admin'
  const { members } = useTeam()
  const { issues: everything, loading } = useIssues()
  const { buildings, selected } = useBuildings()
  const one = buildings.find((b) => b.id === selected)
  const issues = one ? everything.filter((i) => !i.buildingId || i.buildingId === one.id) : everything

  // Include anyone who still has open work but is no longer on the team.
  const former = new Map<string, string>()
  for (const i of issues) {
    if (isOpen(i) && i.assignedTo && !members.some((m) => m.id === i.assignedTo)) {
      former.set(i.assignedTo, `${i.assignedToName ?? 'Unknown'} (inactive)`)
    }
  }
  const people = [...members, ...[...former].map(([id, name]) => ({ id, name }))]
    .map((person) => ({ person, stats: workload(issues, person.id) }))
    .sort((a, b) => b.stats.open - a.stats.open || a.person.name.localeCompare(b.person.name))
  const unassigned = issues.filter((i) => isOpen(i) && !i.assignedTo).length
  const total = issues.filter(isOpen).length

  return (
    <>
      <h2>Team workload{one ? ` · ${one.name}` : ''}</h2>
      <p className="muted">{total} open issue{total === 1 ? '' : 's'}{unassigned > 0 && ` · ${unassigned} unassigned`}. Tap a name to see their list.</p>
      {loading && <p className="muted">Loading…</p>}
      <ul className="plain">
        {people.map(({ person, stats }) => (
          <li key={person.id} className="card">
            <Link className="person" to={`/?view=active&assignee=${person.id}`}>
              <span className="avatar">{person.name.slice(0, 1).toUpperCase()}</span>
              <strong>{person.name}{person.id === me.personId && ' (me)'}</strong>
              <b>{stats.open}</b>
              <small>open</small>
            </Link>
            <div className="badges">
              {stats.urgent > 0 && <span className="badge priority-high">{stats.urgent} urgent/high</span>}
              {stats.overdue > 0 && <span className="badge priority-urgent">{stats.overdue} overdue</span>}
              {stats.waiting > 0 && <span className="badge status-on_hold">{stats.waiting} waiting</span>}
              {stats.stale > 0 && <span className="badge status-in_progress">{stats.stale} no update 7+ days</span>}
              <span className="badge status-done">{stats.fixed} fixed in 30 days</span>
            </div>
            {admin && stats.open > 0 && (
              <MoveAll issues={issues.filter((i) => isOpen(i) && i.assignedTo === person.id)} from={person} members={members} />
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
