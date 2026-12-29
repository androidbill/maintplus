import { useState } from 'react'
import { useBuildings } from '../lib/buildings'
import { useIssues } from '../lib/data'
import { isOverdue } from '../lib/util'
import { ageInDays } from '../lib/workload'
import { isClosed, STATUSES, type Issue } from '../types'

const DAY = 86_400_000

function Bars({ title, rows }: { title: string; rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map(([, n]) => n))
  return (
    <section className="card">
      <h3>{title}</h3>
      {!rows.length && <p className="muted">Nothing yet.</p>}
      {rows.map(([name, n]) => (
        <div key={name} className="bar">
          <span>{name}</span>
          <div><i style={{ width: `${(n / max) * 100}%` }} /></div>
          <b>{n}</b>
        </div>
      ))}
    </section>
  )
}

const tally = (issues: Issue[], key: (i: Issue) => string): [string, number][] => {
  const counts = new Map<string, number>()
  for (const i of issues) counts.set(key(i), (counts.get(key(i)) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
}

export function Insights() {
  const { issues, loading } = useIssues()
  const { buildings, selected } = useBuildings()
  const [days, setDays] = useState(90)
  const one = buildings.find((b) => b.id === selected)
  const since = days ? Date.now() - days * DAY : 0
  const scope = issues.filter(
    (i) => !i.deleted && (!one || i.buildingId === one.id) && (i.createdAt?.toMillis() ?? Date.now()) >= since,
  )
  const open = scope.filter((i) => !isClosed(i.status))
  const fixed = scope.filter((i) => i.status === 'done' && i.completedAt && i.createdAt)
  const average = fixed.length
    ? fixed.reduce((sum, i) => sum + (i.completedAt!.toMillis() - i.createdAt!.toMillis()), 0) / fixed.length / DAY
    : null
  const spent = scope.reduce((sum, i) => sum + (i.cost ?? 0), 0)
  const stats: [string, string][] = [
    ['Reported', String(scope.length)],
    ['Still open', String(open.length)],
    ['Overdue', String(open.filter(isOverdue).length)],
    ['Fixed', String(fixed.length)],
    ['Avg. days to fix', average == null ? '—' : average.toFixed(1)],
    ['Total cost', `$${spent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
  ]

  return (
    <>
      <h2>Insights{one ? ` · ${one.name}` : ''}</h2>
      <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
        <option value={30}>Reported in the last 30 days</option>
        <option value={90}>Reported in the last 90 days</option>
        <option value={365}>Reported in the last year</option>
        <option value={0}>All time</option>
      </select>
      {loading && <p className="muted">Loading…</p>}
      <div className="tiles stats">
        {stats.map(([label, value]) => <div key={label} className="tile"><b>{value}</b><span>{label}</span></div>)}
      </div>
      <Bars
        title="Age of open issues"
        rows={([['0–2 days', 0, 2], ['3–7 days', 3, 7], ['8–30 days', 8, 30], ['Over 30 days', 31, Infinity]] as const).map(
          ([label, low, high]) => [label, open.filter((i) => ageInDays(i) >= low && ageInDays(i) <= high).length],
        )}
      />
      <Bars title="Open work by status" rows={tally(open, (i) => STATUSES[i.status])} />
      <Bars title="Open work by person" rows={tally(open, (i) => i.assignedToName ?? 'Unassigned')} />
      <Bars title="By category" rows={tally(scope, (i) => i.category)} />
      <Bars title="By location" rows={tally(scope, (i) => i.location)} />
      {!one && <Bars title="By building" rows={tally(scope, (i) => buildings.find((b) => b.id === i.buildingId)?.name ?? i.buildingName ?? 'No building')} />}
    </>
  )
}
