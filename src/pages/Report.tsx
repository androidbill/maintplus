import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { PhotoPicker } from '../components/ui'
import { useSession } from '../lib/auth'
import { ALL, useBuildings } from '../lib/buildings'
import { useConfig, useIssues, useTeam } from '../lib/data'
import { openCount } from '../lib/workload'
import { newIssueId, queueReport } from '../lib/outbox'
import { errorMessage } from '../lib/util'
import { PRIORITIES, type Priority } from '../types'

export function Report() {
  const me = useSession().profile!
  const config = useConfig()
  const navigate = useNavigate()
  const { buildings, selected } = useBuildings()
  const open = buildings.filter((b) => b.active)
  const [chosen, setChosen] = useState(selected === ALL ? '' : selected)
  const buildingId = open.some((b) => b.id === chosen) ? chosen : open.length === 1 ? open[0].id : ''
  const [photos, setPhotos] = useState<Blob[]>([])
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState('')
  const [room, setRoom] = useState('')
  const [locationDetail, setLocationDetail] = useState('')
  const [category, setCategory] = useState('')
  const [priority, setPriority] = useState<Priority>('normal')
  const [error, setError] = useState('')
  const team = useTeam()
  const [picked, setPicked] = useState('')
  const { issues } = useIssues()
  // You can always take it yourself, even before the team list has loaded.
  const people = team.members.some((m) => m.id === me.personId)
    ? team.members
    : [{ id: me.personId, name: me.name }, ...team.members]
  const assignee = people.find((m) => m.id === (picked || config.defaultAssignee))
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const text = description.trim()
    if (!text) return setError('Describe the problem.')
    if (!buildingId) return setError('Choose a building.')
    if (!assignee) return setError('Choose who should handle this.')
    setBusy(true)
    try {
      const firstLine = text.split('\n')[0]
      await queueReport({
        id: newIssueId(),
        uid: me.uid,
        byName: me.name,
        personId: me.personId,
        buildingId,
        buildingName: open.find((b) => b.id === buildingId)!.name,
        title: firstLine.length > 80 ? `${firstLine.slice(0, 79)}…` : firstLine,
        description: text,
        category,
        location,
        room: room.trim(),
        locationDetail: locationDetail.trim(),
        priority,
        assignedTo: assignee.id,
        assignedToName: assignee.name,
        photos,
        savedAt: Date.now(),
      })
      navigate('/', { state: { saved: true } })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Report a problem</h2>
      {!open.length && <p className="error">No buildings yet. An admin needs to add one under Account.</p>}
      <label>
        Building
        <select required value={buildingId} onChange={(e) => setChosen(e.target.value)}>
          <option value="" disabled>Choose…</option>
          {open.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <PhotoPicker photos={photos} onChange={setPhotos} />
      <label>
        What's wrong?
        <textarea rows={4} maxLength={4000} required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Cracked floor tile by the door, trip hazard" />
      </label>
      <label>
        Location
        <select required value={location} onChange={(e) => setLocation(e.target.value)}>
          <option value="" disabled>Choose…</option>
          {config.locations.map((l) => <option key={l}>{l}</option>)}
        </select>
      </label>
      <label>
        Room number or name (optional)
        <input maxLength={60} value={room} onChange={(e) => setRoom(e.target.value)} placeholder="e.g. 204 or Conference Room B" />
      </label>
      <label>
        Where exactly? (optional)
        <input maxLength={120} value={locationDetail} onChange={(e) => setLocationDetail(e.target.value)} placeholder="e.g. 2nd floor, left of the window" />
      </label>
      <label>
        Category
        <select required value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="" disabled>Choose…</option>
          {config.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>How urgent?</legend>
        <div className="segmented">
          {(Object.keys(PRIORITIES) as Priority[]).map((p) => (
            <button type="button" key={p} className={p === priority ? `selected priority-${p}` : ''} aria-pressed={p === priority} onClick={() => setPriority(p)}>
              {PRIORITIES[p]}
            </button>
          ))}
        </div>
        {priority === 'urgent' && <p className="error">If someone could get hurt right now, also call an admin directly.</p>}
      </fieldset>
      <label>
        Assign to
        <select required value={assignee?.id ?? ''} onChange={(e) => setPicked(e.target.value)}>
          <option value="" disabled>Choose who handles it…</option>
          {people.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === me.personId ? ' (me)' : ''} · {openCount(issues, m.id)} open</option>)}
        </select>
      </label>
      <div className="row">
        <button type="button" className="secondary" disabled={assignee?.id === me.personId} onClick={() => setPicked(me.personId)}>
          {assignee?.id === me.personId ? '✓ Assigned to me' : 'Assign to me'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      <button disabled={busy}>{busy ? 'Saving…' : 'Submit report'}</button>
    </form>
  )
}
