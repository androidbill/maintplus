import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { PhotoPicker, PriorityBadge, StatusBadge } from '../components/ui'
import { useSession } from '../lib/auth'
import { addComment, changeIssue, statusSummary, useConfig, useIssue, type IssueChanges } from '../lib/data'
import { useStaff } from '../lib/staff'
import { errorMessage, formatDate, isOverdue } from '../lib/util'
import { PRIORITIES, STATUSES, type Issue, type Photo, type Priority, type Status } from '../types'

const Gallery = ({ photos }: { photos: Photo[] }) => (
  <div className="thumbs">
    {photos.map((p) => (
      <a key={p.path} className="thumb" href={p.url} target="_blank" rel="noreferrer">
        <img src={p.url} alt="Issue photo" />
      </a>
    ))}
  </div>
)

function Manage({ issue }: { issue: Issue }) {
  const me = useSession().profile!
  const admin = me.role === 'admin'
  const config = useConfig()
  const staff = useStaff(admin)
  const [error, setError] = useState('')

  const save = (changes: IssueChanges, summary: string) => {
    setError('')
    // Not awaited: Firestore applies it locally at once and syncs when online.
    changeIssue(issue, me, changes, summary).catch((e) => setError(errorMessage(e)))
  }
  const statuses = (Object.keys(STATUSES) as Status[]).filter((s) => admin || s !== 'wont_fix')
  // Keep the current value selectable even if it has been removed from Settings.
  const withCurrent = (list: string[], current: string) => (list.includes(current) ? list : [current, ...list])

  return (
    <section className="card no-print">
      <h3>Manage</h3>
      <label>
        Status
        <select value={issue.status} onChange={(e) => save({ status: e.target.value as Status }, statusSummary(issue.status, e.target.value as Status))}>
          {statuses.map((s) => <option key={s} value={s}>{STATUSES[s]}</option>)}
        </select>
      </label>
      {admin && (
        <>
          <label>
            Assigned to
            <select
              value={issue.assignedTo ?? ''}
              onChange={(e) => {
                const person = staff.find((s) => s.uid === e.target.value)
                save(
                  { assignedTo: person?.uid ?? null, assignedToName: person?.name ?? null },
                  person ? `Assigned to ${person.name}` : 'Removed assignment',
                )
              }}
            >
              <option value="">Nobody</option>
              {staff.filter((s) => s.active || s.uid === issue.assignedTo).map((s) => <option key={s.uid} value={s.uid}>{s.name}</option>)}
            </select>
          </label>
          <label>
            Priority
            <select value={issue.priority} onChange={(e) => save({ priority: e.target.value as Priority }, `Priority: ${PRIORITIES[e.target.value as Priority]}`)}>
              {Object.entries(PRIORITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Due date
            <input type="date" value={issue.dueDate ?? ''} onChange={(e) => save({ dueDate: e.target.value || null }, e.target.value ? `Due date: ${e.target.value}` : 'Removed due date')} />
          </label>
          <label>
            Location
            <select value={issue.location} onChange={(e) => save({ location: e.target.value }, `Location: ${e.target.value}`)}>
              {withCurrent(config.locations, issue.location).map((l) => <option key={l}>{l}</option>)}
            </select>
          </label>
          <label>
            Category
            <select value={issue.category} onChange={(e) => save({ category: e.target.value }, `Category: ${e.target.value}`)}>
              {withCurrent(config.categories, issue.category).map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  )
}

function CommentForm({ issueId }: { issueId: string }) {
  const me = useSession().profile!
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState<Blob[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!text.trim() && !photos.length) return
    if (photos.length && !navigator.onLine) return setError('Photos in updates need a connection. Try again when online.')
    setBusy(true)
    setError('')
    const sending = addComment(issueId, me, text.trim(), photos)
    sending.catch((e) => setError(errorMessage(e)))
    try {
      // Text-only notes queue offline, so don't hold the form for the server.
      if (photos.length) await sending
      setText('')
      setPhotos([])
    } catch {
      /* already shown above */
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card no-print" onSubmit={submit}>
      <label>
        Add an update
        <textarea rows={2} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Note, progress, or what was fixed" />
      </label>
      <PhotoPicker photos={photos} onChange={setPhotos} />
      {error && <p className="error">{error}</p>}
      <button disabled={busy || (!text.trim() && !photos.length)}>{busy ? 'Sending…' : 'Post update'}</button>
    </form>
  )
}

export function IssueDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const me = useSession().profile!
  const { issue, activity } = useIssue(id)

  if (issue === undefined) return <p className="muted">Loading…</p>
  if (issue === null) return <p className="muted">Issue not found.</p>
  const canManage = me.role === 'admin' || issue.assignedTo === me.uid

  return (
    <>
      <button className="link no-print" onClick={() => navigate(-1)}>← Back</button>
      <section className="card">
        <div className="badges">
          <StatusBadge status={issue.status} />
          <PriorityBadge priority={issue.priority} />
          {isOverdue(issue) && <span className="badge priority-urgent">Overdue</span>}
        </div>
        <h2>{issue.title}</h2>
        <p className="pre">{issue.description}</p>
        <Gallery photos={issue.photos} />
        <dl>
          <dt>Location</dt><dd>{issue.location}{issue.locationDetail && ` · ${issue.locationDetail}`}</dd>
          <dt>Category</dt><dd>{issue.category}</dd>
          <dt>Reported</dt><dd>{issue.reportedByName}, {formatDate(issue.createdAt)}</dd>
          <dt>Assigned to</dt><dd>{issue.assignedToName ?? 'Nobody yet'}</dd>
          {issue.dueDate && <><dt>Due</dt><dd>{issue.dueDate}</dd></>}
          {issue.completedAt && <><dt>Closed</dt><dd>{formatDate(issue.completedAt)}</dd></>}
        </dl>
      </section>
      {canManage && <Manage issue={issue} />}
      <section className="card">
        <h3>History</h3>
        <ul className="history">
          {activity.map((a) => (
            <li key={a.id} className={a.type}>
              <small className="muted">{a.byName} · {formatDate(a.at)}</small>
              {a.text && <div className="pre">{a.text}</div>}
              <Gallery photos={a.photos} />
            </li>
          ))}
        </ul>
      </section>
      <CommentForm issueId={issue.id} />
    </>
  )
}
