import { useEffect, useState } from 'react'
import { collection, limit, onSnapshot, orderBy, query, Timestamp, where } from 'firebase/firestore'
import { logEvent } from '../lib/audit'
import { useSession } from '../lib/auth'
import { db } from '../lib/firebase'
import { errorMessage, formatDate, saveCsv } from '../lib/util'

interface Entry {
  id: string
  action: string
  summary: string
  path: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  byName: string
  at: Timestamp | null
}

const PAGE = 200
const HIDDEN = new Set(['auditId', 'thumb'])

const show = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return '—'
  if (value instanceof Timestamp) return formatDate(value)
  return Array.isArray(value) ? value.join(', ') : String(value)
}

/** The fields that differ, taken from the verified before and after snapshots. */
const changes = (e: Entry) =>
  [...new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})])]
    .filter((key) => !HIDDEN.has(key))
    .map((key) => [key, show(e.before?.[key]), show(e.after?.[key])])
    .filter(([, from, to]) => from !== to)

const label = (action: string) => action.replace(/_/g, ' ')

export function Audit() {
  const me = useSession().profile!
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [count, setCount] = useState(PAGE)
  const [entries, setEntries] = useState<Entry[]>([])
  const [error, setError] = useState('')
  const [person, setPerson] = useState('')
  const [action, setAction] = useState('')
  const [search, setSearch] = useState('')
  const [views, setViews] = useState(false)

  useEffect(() => {
    void logEvent(me, 'audit_viewed', 'Opened the audit log')
  }, [])

  useEffect(() => {
    const range = []
    if (from) range.push(where('at', '>=', Timestamp.fromDate(new Date(`${from}T00:00:00`))))
    if (to) range.push(where('at', '<=', Timestamp.fromDate(new Date(`${to}T23:59:59.999`))))
    return onSnapshot(
      query(collection(db, 'audit'), ...range, orderBy('at', 'desc'), limit(count)),
      (snap) => {
        setError('')
        setEntries(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as Entry))
      },
      (e) => setError(errorMessage(e)),
    )
  }, [from, to, count])

  const unique = (values: string[]) => [...new Set(values)].sort()
  const shown = entries.filter(
    (e) =>
      (!person || e.byName === person) &&
      (!action || e.action === action) &&
      (views || action || !e.action.endsWith('_viewed')) &&
      (!search || `${e.summary} ${e.byName} ${JSON.stringify(changes(e))}`.toLowerCase().includes(search.toLowerCase())),
  )

  function exportCsv() {
    saveCsv(
      [
        ['When', 'Who', 'Action', 'What', 'Record', 'Changes'],
        ...shown.map((e) => [formatDate(e.at), e.byName, label(e.action), e.summary, e.path,
          changes(e).map(([key, a, b]) => `${key}: ${a} -> ${b}`).join('; ')]),
      ],
      'audit',
    )
    void logEvent(me, 'exported', `Exported ${shown.length} audit entries to CSV`)
  }

  return (
    <>
      <h2>Audit log</h2>
      <p className="muted">Every change, sign-in, failed sign-in, view and export. Entries can't be edited or deleted in the app.</p>
      <div className="filters no-print">
        <input type="search" aria-label="Search" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <select aria-label="Person" value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Anyone</option>
          {unique(entries.map((e) => e.byName)).map((n) => <option key={n}>{n}</option>)}
        </select>
        <select aria-label="Action" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Any action</option>
          {unique(entries.map((e) => e.action)).map((a) => <option key={a} value={a}>{label(a)}</option>)}
        </select>
      </div>
      <label className="check no-print"><input type="checkbox" checked={views} onChange={(e) => setViews(e.target.checked)} /> Show who viewed what</label>
      <button className="secondary no-print" disabled={!shown.length} onClick={exportCsv}>Export CSV</button>
      {error && <p className="error">{error}</p>}
      <ul className="plain">
        {shown.map((e) => (
          <li key={e.id} className="card audit">
            <small className="muted">{formatDate(e.at)} · {e.byName} · {label(e.action)}</small>
            <div className="pre">{e.summary}</div>
            {e.after && (
              <details>
                <summary>Details</summary>
                <table>
                  <thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
                  <tbody>
                    {changes(e).map(([key, a, b]) => <tr key={key}><td>{key}</td><td>{a}</td><td>{b}</td></tr>)}
                  </tbody>
                </table>
              </details>
            )}
          </li>
        ))}
      </ul>
      {entries.length === count && <button className="secondary" onClick={() => setCount(count + PAGE)}>Load older entries</button>}
    </>
  )
}
