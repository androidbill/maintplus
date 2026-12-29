import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { PhotoPicker, PriorityBadge, StatusBadge } from '../components/ui'
import { logEvent } from '../lib/audit'
import { useSession } from '../lib/auth'
import { useBuildings } from '../lib/buildings'
import { addComment, changeIssue, statusSummary, useConfig, useIssue, useIssues, useTeam, type IssueChanges } from '../lib/data'
import { openCount } from '../lib/workload'
import { errorMessage, formatDate, isOverdue, place } from '../lib/util'
import { isClosed, PRIORITIES, STATUSES, type Issue, type Photo, type Priority, type Status } from '../types'

/** Size of the stored picture, worked out from its base64 text. */
const kilobytes = (dataUrl: string) => {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  return Math.max(1, Math.round((base64.length * 3) / 4 - (base64.match(/=+$/)?.[0].length ?? 0)) >> 10)
}

function Gallery({ photos }: { photos: Photo[] }) {
  const [open, setOpen] = useState('')
  return (
    <>
      <div className="thumbs">
        {photos.map((p) => (
          <figure key={p.id}>
            <button type="button" className="thumb photo" onClick={() => setOpen(p.data)}>
              <img src={p.data} alt="Issue photo" />
            </button>
            <figcaption>{kilobytes(p.data)} KB</figcaption>
          </figure>
        ))}
      </div>
      {open && (
        <div className="viewer" onClick={() => setOpen('')}>
          <img src={open} alt="Issue photo, full size. Tap to close." />
        </div>
      )}
    </>
  )
}

/** Runs a change to an issue, with a busy flag and an error message. */
function useSave() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(action: () => Promise<unknown>) {
    if (!navigator.onLine) {
      setError('Changing an issue needs a connection.')
      return false
    }
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, save }
}

const fields = (issue: Issue) => ({
  status: issue.status,
  assignedTo: issue.assignedTo ?? '',
  priority: issue.priority,
  dueDate: issue.dueDate ?? '',
  vendor: issue.vendor,
  parts: issue.parts,
  cost: issue.cost == null ? '' : String(issue.cost),
})

function WorkOrder({ issue }: { issue: Issue }) {
  const me = useSession().profile!
  const { members } = useTeam()
  const { issues } = useIssues()
  const [form, setForm] = useState(() => fields(issue))
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<Blob[]>([])
  const [saved, setSaved] = useState(false)
  const { busy, error, save } = useSave()
  const current = JSON.stringify(fields(issue))
  // Pick up changes made elsewhere.
  useEffect(() => setForm(JSON.parse(current)), [current])

  const set = (key: keyof typeof form, value: string) => {
    setSaved(false)
    setForm((f) => ({ ...f, [key]: value }))
  }
  const dirty = JSON.stringify(form) !== current || note.trim() !== '' || photos.length > 0

  function apply(override: Partial<typeof form> = {}) {
    const next = { ...form, ...override }
    const changes: IssueChanges = {}
    const lines: string[] = []
    if (next.status !== issue.status) {
      changes.status = next.status
      lines.push(statusSummary(issue.status, next.status))
    }
    if (next.assignedTo !== (issue.assignedTo ?? '')) {
      const person = members.find((m) => m.id === next.assignedTo)
      if (person) {
        changes.assignedTo = person.id
        changes.assignedToName = person.name
        lines.push(`Assigned to ${person.name}`)
      }
    }
    if (next.priority !== issue.priority) {
      changes.priority = next.priority
      lines.push(`Priority: ${PRIORITIES[next.priority]}`)
    }
    if (next.dueDate !== (issue.dueDate ?? '')) {
      changes.dueDate = next.dueDate || null
      lines.push(next.dueDate ? `Due date: ${next.dueDate}` : 'Removed due date')
    }
    if (next.vendor.trim() !== issue.vendor) {
      changes.vendor = next.vendor.trim()
      lines.push(`Repairman / vendor: ${changes.vendor || 'cleared'}`)
    }
    if (next.parts.trim() !== issue.parts) {
      changes.parts = next.parts.trim()
      lines.push(`Parts: ${changes.parts || 'cleared'}`)
    }
    const cost = next.cost === '' ? null : Number(next.cost)
    if (cost !== issue.cost) {
      changes.cost = cost
      lines.push(cost == null ? 'Cleared cost' : `Cost: $${cost.toFixed(2)}`)
    }
    void save(async () => {
      await changeIssue(issue, me, changes, lines.join('; ') || 'Update', { note: note.trim(), photos })
      setNote('')
      setPhotos([])
      setSaved(true)
    })
  }

  const assignees = members.some((m) => m.id === issue.assignedTo) || !issue.assignedTo
    ? members
    : [{ id: issue.assignedTo, name: issue.assignedToName ?? 'Former user' }, ...members]

  return (
    <form className="card no-print" onSubmit={(e) => { e.preventDefault(); apply() }}>
      <h3>Work order</h3>
      {!isClosed(issue.status) && (
        <div className="quick">
          {issue.status === 'open' && <button type="button" className="secondary" disabled={busy} onClick={() => apply({ status: 'in_progress' })}>▶ Start work</button>}
          <button type="button" className="success" disabled={busy} onClick={() => apply({ status: 'done' })}>✓ Mark fixed</button>
        </div>
      )}
      <fieldset>
        <legend>Status</legend>
        <div className="chips">
          {(Object.keys(STATUSES) as Status[]).map((s) => (
            <button type="button" key={s} className={`chip ${form.status === s ? `selected status-${s}` : ''}`} aria-pressed={form.status === s} onClick={() => set('status', s)}>
              {STATUSES[s]}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid">
        <label>
          Assigned to
          <select required value={form.assignedTo} onChange={(e) => set('assignedTo', e.target.value)}>
            <option value="" disabled>Choose…</option>
            {assignees.map((m) => <option key={m.id} value={m.id}>{m.name} · {openCount(issues, m.id)} open</option>)}
          </select>
        </label>
        <label>
          Priority
          <select value={form.priority} onChange={(e) => set('priority', e.target.value as Priority)}>
            {Object.entries(PRIORITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Due / expected date<input type="date" value={form.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></label>
        <label>Cost ($)<input type="number" min="0" step="0.01" inputMode="decimal" value={form.cost} onChange={(e) => set('cost', e.target.value)} /></label>
      </div>
      <label>Repairman / vendor<input maxLength={120} value={form.vendor} onChange={(e) => set('vendor', e.target.value)} placeholder="Name and phone number" /></label>
      <label>Parts<input maxLength={200} value={form.parts} onChange={(e) => set('parts', e.target.value)} placeholder="What was ordered, order number" /></label>
      <label>Note (optional)<textarea rows={2} maxLength={3000} value={note} onChange={(e) => { setSaved(false); setNote(e.target.value) }} placeholder="What you did or what happens next" /></label>
      <PhotoPicker photos={photos} onChange={setPhotos} />
      {error && <p className="error">{error}</p>}
      {saved && !dirty && <p className="notice">✓ Saved.</p>}
      <button className="wide" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save update'}</button>
    </form>
  )
}

function EditReport({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  const me = useSession().profile!
  const config = useConfig()
  const [form, setForm] = useState({
    title: issue.title, description: issue.description, category: issue.category,
    location: issue.location, room: issue.room ?? '', locationDetail: issue.locationDetail,
  })
  const { busy, error, save } = useSave()
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }))
  // Keep the current value selectable even if it has been removed from the lists.
  const withCurrent = (list: string[], value: string) => (list.includes(value) ? list : [value, ...list])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const changes: IssueChanges = {}
    for (const key of Object.keys(form) as (keyof typeof form)[]) {
      if (form[key].trim() !== (issue[key] ?? '')) changes[key] = form[key].trim()
    }
    const names = Object.keys(changes).join(', ')
    if (!names) return onClose()
    if (await save(() => changeIssue(issue, me, changes, `Edited ${names}`, { action: 'issue_edited' }))) onClose()
  }

  return (
    <form className="card no-print" onSubmit={submit}>
      <h3>Edit report</h3>
      <label>Title<input required maxLength={120} value={form.title} onChange={(e) => set('title', e.target.value)} /></label>
      <label>Description<textarea required rows={4} maxLength={4000} value={form.description} onChange={(e) => set('description', e.target.value)} /></label>
      <label>Location<select value={form.location} onChange={(e) => set('location', e.target.value)}>{withCurrent(config.locations, form.location).map((l) => <option key={l}>{l}</option>)}</select></label>
      <label>Room number or name<input maxLength={60} value={form.room} onChange={(e) => set('room', e.target.value)} /></label>
      <label>Where exactly?<input maxLength={120} value={form.locationDetail} onChange={(e) => set('locationDetail', e.target.value)} /></label>
      <label>Category<select value={form.category} onChange={(e) => set('category', e.target.value)}>{withCurrent(config.categories, form.category).map((c) => <option key={c}>{c}</option>)}</select></label>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button disabled={busy}>Save</button>
        <button type="button" className="secondary" onClick={onClose}>Cancel</button>
      </div>
    </form>
  )
}

function CommentForm({ issue }: { issue: Issue }) {
  const me = useSession().profile!
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState<Blob[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!text.trim() && !photos.length) return
    setBusy(true)
    setError('')
    try {
      // Not awaited when offline: Firestore queues it and sends it later.
      const sending = addComment(issue, me, text.trim(), photos)
      sending.catch((e) => setError(errorMessage(e)))
      if (navigator.onLine) await sending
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
      <h3>Add a note</h3>
      <label>Note<textarea rows={2} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Extra information or a question" /></label>
      <PhotoPicker photos={photos} onChange={setPhotos} />
      {error && <p className="error">{error}</p>}
      <button className="wide" disabled={busy || (!text.trim() && !photos.length)}>{busy ? 'Sending…' : 'Post note'}</button>
    </form>
  )
}

export function IssueDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const me = useSession().profile!
  const { issue, activity, photos } = useIssue(id)
  const { buildings } = useBuildings()
  const [editing, setEditing] = useState(false)
  const { busy, error, save } = useSave()
  const title = issue?.title

  // One entry each time the issue is opened.
  useEffect(() => {
    if (title) void logEvent(me, 'issue_viewed', `Viewed "${title}"`)
  }, [id, Boolean(title)])

  if (issue === undefined) return <p className="muted empty">Loading…</p>
  if (issue === null || (issue.deleted && me.role !== 'admin' && issue.assignedTo !== me.personId)) {
    return <p className="muted empty">This issue isn't available.</p>
  }

  const works = me.role === 'admin' || issue.assignedTo === me.personId
  const reported = issue.reportedBy === me.personId
  const canEdit = !issue.deleted && (works || (reported && issue.status === 'open'))
  const remove = (deleted: boolean) =>
    save(() => changeIssue(issue, me, { deleted }, deleted ? 'Deleted the issue' : 'Restored the issue', { action: deleted ? 'issue_deleted' : 'issue_restored' }))

  return (
    <>
      <button className="link no-print" onClick={() => navigate(-1)}>← Back</button>
      {issue.deleted && (
        <div className="notice warn">
          This issue was deleted.
          <button className="secondary" disabled={busy} onClick={() => remove(false)}>Restore</button>
        </div>
      )}
      <section className={`card accent priority-edge-${issue.priority}`}>
        <div className="badges">
          <StatusBadge status={issue.status} />
          <PriorityBadge priority={issue.priority} />
          {isOverdue(issue) && <span className="badge priority-urgent">Overdue</span>}
        </div>
        <h2>{issue.title}</h2>
        <p className="pre">{issue.description}</p>
        <Gallery photos={photos.filter((p) => p.entry === 'report')} />
        <dl>
          <dt>Building</dt><dd>{buildings.find((b) => b.id === issue.buildingId)?.name ?? issue.buildingName}</dd>
          <dt>Location</dt><dd>{place(issue)}</dd>
          <dt>Category</dt><dd>{issue.category}</dd>
          <dt>Reported</dt><dd>{issue.reportedByName}, {formatDate(issue.createdAt)}</dd>
          <dt>Assigned to</dt><dd>{issue.assignedToName ?? 'Nobody yet'}</dd>
          {issue.dueDate && <><dt>Due</dt><dd>{issue.dueDate}</dd></>}
          {issue.vendor && <><dt>Vendor</dt><dd>{issue.vendor}</dd></>}
          {issue.parts && <><dt>Parts</dt><dd>{issue.parts}</dd></>}
          {issue.cost != null && <><dt>Cost</dt><dd>${issue.cost.toFixed(2)}</dd></>}
          {issue.completedAt && <><dt>Closed</dt><dd>{formatDate(issue.completedAt)}</dd></>}
        </dl>
        <div className="row no-print">
          {canEdit && <button className="secondary" onClick={() => setEditing(!editing)}>Edit report</button>}
          {canEdit && (
            <button className="danger" disabled={busy} onClick={() => confirm('Delete this issue? An admin can restore it.') && remove(true)}>
              Delete
            </button>
          )}
          {!issue.deleted && !works && reported && isClosed(issue.status) && (
            <button className="secondary" disabled={busy} onClick={() => save(() => changeIssue(issue, me, { status: 'open' }, 'Reopened: still not fixed', { action: 'issue_reopened' }))}>
              Still broken? Reopen
            </button>
          )}
        </div>
        {error && <p className="error">{error}</p>}
      </section>
      {editing && canEdit && <EditReport issue={issue} onClose={() => setEditing(false)} />}
      {works && !issue.deleted && <WorkOrder issue={issue} />}
      <section className="card">
        <h3>Timeline</h3>
        <ul className="history">
          {activity.map((a) => (
            <li key={a.id} className={a.type}>
              <small className="muted">{a.byName} · {formatDate(a.at)}</small>
              {a.text && <div className="pre">{a.text}</div>}
              <Gallery photos={photos.filter((p) => p.entry === a.id)} />
            </li>
          ))}
        </ul>
      </section>
      {!issue.deleted && <CommentForm issue={issue} />}
    </>
  )
}
