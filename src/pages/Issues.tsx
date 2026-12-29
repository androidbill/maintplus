import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { PriorityBadge, StatusBadge } from '../components/ui'
import { useSession } from '../lib/auth'
import { logEvent } from '../lib/audit'
import { ALL, useBuildings } from '../lib/buildings'
import { useConfig, useIssues, useTeam } from '../lib/data'
import { ageInDays, isDueSoon, isStale } from '../lib/workload'
import { discard, flush, type Draft } from '../lib/outbox'
import { downloadCsv, formatDate, isOverdue, place } from '../lib/util'
import { isClosed, PRIORITIES, STATUSES, type Issue } from '../types'

const rank = { urgent: 0, high: 1, normal: 2, low: 3 }

const views: Record<string, { label: string; test: (i: Issue, uid: string) => boolean }> = {
  active: { label: 'To do', test: (i) => !isClosed(i.status) },
  critical: { label: 'Urgent (critical)', test: (i) => !isClosed(i.status) && i.priority === 'urgent' },
  urgent: { label: 'Urgent + high', test: (i) => !isClosed(i.status) && rank[i.priority] < 2 },
  waiting: { label: 'Waiting', test: (i) => ['ordered_parts', 'waiting_repairman', 'waiting_approval', 'on_hold'].includes(i.status) },
  unassigned: { label: 'Unassigned', test: (i) => !isClosed(i.status) && !i.assignedTo },
  overdue: { label: 'Overdue', test: isOverdue },
  stale: { label: 'No update 7+ days', test: isStale },
  notStarted: { label: 'Not started', test: (i) => i.status === 'open' },
  dueSoon: { label: 'Due in 3 days', test: isDueSoon },
  assigned: { label: 'Assigned to me', test: (i, uid) => !isClosed(i.status) && i.assignedTo === uid },
  mine: { label: 'My reports', test: (i, uid) => i.reportedBy === uid },
  closed: { label: 'Closed', test: (i) => isClosed(i.status) },
  all: { label: 'Everything', test: () => true },
  deleted: { label: 'Deleted', test: (i) => i.deleted },
}

/** Deleted issues only appear in their own view. */
const inView = (view: string, i: Issue, uid: string) =>
  views[view].test(i, uid) && (view === 'deleted') === i.deleted

export function Issues({ drafts }: { drafts: Draft[] }) {
  const me = useSession().profile!
  const admin = me.role === 'admin'
  const config = useConfig()
  const { members } = useTeam()
  const { issues: everything, loading, error } = useIssues()
  const { buildings, selected } = useBuildings()
  const oneBuilding = buildings.some((b) => b.id === selected)
  const issues = oneBuilding ? everything.filter((i) => !i.buildingId || i.buildingId === selected) : everything
  const buildingName = (i: Issue) => buildings.find((b) => b.id === i.buildingId)?.name ?? i.buildingName
  const showBuilding = !oneBuilding || selected === ALL
  const saved = (useLocation().state as { saved?: boolean } | null)?.saved
  // Filters live in the URL so Back returns to the same list.
  const [params, setParams] = useSearchParams()
  const get = (key: string) => params.get(key) ?? ''
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const fallback = issues.some((i) => inView('assigned', i, me.personId)) && !admin ? 'assigned' : 'active'
  const view = views[get('view')] && (admin || get('view') !== 'deleted') ? get('view') : fallback
  const search = get('q').toLowerCase()
  const shown = issues
    .filter((i) => inView(view, i, me.personId))
    .filter((i) => !get('status') || i.status === get('status'))
    .filter((i) => !get('assignee') || i.assignedTo === get('assignee'))
    .filter((i) => !(Number(get('older')) > 0) || ageInDays(i) > Number(get('older')))
    .filter((i) => !get('priority') || i.priority === get('priority'))
    .filter((i) => !get('location') || i.location === get('location'))
    .filter((i) => !get('category') || i.category === get('category'))
    .filter((i) =>
      !search ||
      [i.title, i.description, buildingName(i), i.room, i.locationDetail, i.location, i.category, i.reportedByName, i.assignedToName]
        .join(' ').toLowerCase().includes(search),
    )
  // The list arrives newest first.
  const sort = get('sort') || (view === 'closed' || view === 'all' ? 'newest' : 'priority')
  if (sort === 'priority') shown.sort((a, b) => rank[a.priority] - rank[b.priority])
  if (sort === 'oldest') shown.reverse()
  if (sort === 'due') shown.sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))

  const tiles = admin ? ['active', 'assigned', 'critical', 'notStarted', 'waiting', 'overdue'] : ['assigned', 'active', 'critical', 'mine']
  const filter = (key: string, label: string, options: [string, string][]) => (
    <select aria-label={label} value={get(key)} onChange={(e) => set(key, e.target.value)}>
      <option value="">{label}</option>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  )

  return (
    <>
      {saved && drafts.length === 0 && <p className="notice">✓ Report submitted. Thank you!</p>}
      {drafts.length > 0 && (
        <section className="card outbox">
          <strong>{drafts.length} report{drafts.length > 1 ? 's' : ''} waiting to upload</strong>
          <p className="muted">Saved on this device. They send automatically when you're online.</p>
          {drafts.map((d) => (
            <div key={d.id} className="row between">
              <span>{d.title}{d.error && <small className="error"> — {d.error}</small>}</span>
              <button className="link" onClick={() => confirm('Delete this unsent report?') && discard(d.id)}>Delete</button>
            </div>
          ))}
          <button className="secondary" onClick={() => flush()}>Try now</button>
        </section>
      )}

      <div className="tiles">
        {tiles.map((key) => (
          <button key={key} className={`tile ${view === key ? 'selected' : ''}`} onClick={() => set('view', key)}>
            <b>{issues.filter((i) => inView(key, i, me.personId)).length}</b>
            <span>{views[key].label}</span>
          </button>
        ))}
      </div>

      <div className="filters">
        <input type="search" aria-label="Search" placeholder="Search…" value={get('q')} onChange={(e) => set('q', e.target.value)} />
        <select aria-label="View" value={view} onChange={(e) => set('view', e.target.value)}>
          {Object.entries(views).filter(([key]) => admin || key !== 'deleted').map(([key, v]) => <option key={key} value={key}>{v.label}</option>)}
        </select>
        {filter('assignee', 'Anyone assigned', members.map((m) => [m.id, m.name]))}
        {filter('status', 'Any status', Object.entries(STATUSES))}
        {filter('priority', 'Any priority', Object.entries(PRIORITIES))}
        {filter('location', 'Any location', config.locations.map((l) => [l, l]))}
        {filter('category', 'Any category', config.categories.map((c) => [c, c]))}
        <select aria-label="Sort" value={sort} onChange={(e) => set('sort', e.target.value)}>
          <option value="priority">Sort: priority</option>
          <option value="newest">Sort: newest</option>
          <option value="oldest">Sort: oldest</option>
          <option value="due">Sort: due date</option>
        </select>
      </div>

      <div className="row no-print ages">
        <span>Older than</span>
        <input type="number" min="0" inputMode="numeric" aria-label="Older than how many days" placeholder="any" value={get('older')} onChange={(e) => set('older', e.target.value)} />
        <span>days</span>
        {[3, 7, 30].map((days) => (
          <button key={days} type="button" className={`chip ${get('older') === String(days) ? 'selected' : ''}`} onClick={() => set('older', get('older') === String(days) ? '' : String(days))}>
            {days}+
          </button>
        ))}
        {params.size > 0 && <button type="button" className="link" onClick={() => setParams({}, { replace: true })}>Clear filters</button>}
      </div>
      <p className="muted">{shown.length} issue{shown.length === 1 ? '' : 's'} shown</p>

      <div className="row no-print">
        <Link className="button secondary" to="/workload"><Icon name="users" size={18} /> Team workload</Link>
      </div>

      {admin && (
        <div className="row no-print">
          <Link className="button" to="/insights"><Icon name="chart" size={18} /> Insights</Link>
          <button className="secondary" onClick={() => { downloadCsv(shown); void logEvent(me, 'exported', `Exported ${shown.length} issues to CSV`) }} disabled={!shown.length}>Export CSV</button>
          <button className="secondary" onClick={() => { void logEvent(me, 'printed', `Printed ${shown.length} issues`); window.print() }} disabled={!shown.length}>Print</button>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && !shown.length && <p className="muted empty">No issues here.</p>}
      <ul className="issues">
        {shown.map((issue) => (
          <li key={issue.id}>
            <Link to={`/issue/${issue.id}`} className={`card issue accent priority-edge-${issue.priority}`}>
              {issue.thumb
                ? <img src={issue.thumb} alt="" loading="lazy" />
                : <div className="no-photo"><Icon name="wrench" size={28} /></div>}
              <div>
                <strong>{issue.title}</strong>
                <div className="muted">{showBuilding && buildingName(issue) ? `${buildingName(issue)} · ` : ''}{place(issue)}</div>
                <div className="badges">
                  <StatusBadge status={issue.status} />
                  <PriorityBadge priority={issue.priority} />
                  {isOverdue(issue) && <span className="badge priority-urgent">Overdue</span>}
                </div>
                <small className="muted">
                  {issue.reportedByName} · {formatDate(issue.createdAt)}
                  {!isClosed(issue.status) && ageInDays(issue) > 0 && ` · open ${ageInDays(issue)}d`}
                  {issue.assignedToName && ` · → ${issue.assignedToName}`}
                </small>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
