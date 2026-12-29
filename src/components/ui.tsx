import { useEffect, useState } from 'react'
import { errorMessage, shrinkPhoto } from '../lib/util'
import { PRIORITIES, STATUSES, type Priority, type Status } from '../types'

export const StatusBadge = ({ status }: { status: Status }) => (
  <span className={`badge status-${status}`}>{STATUSES[status]}</span>
)

export const PriorityBadge = ({ priority }: { priority: Priority }) => (
  <span className={`badge priority-${priority}`}>{PRIORITIES[priority]}</span>
)

function Preview({ blob, onRemove }: { blob: Blob; onRemove: () => void }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return (
    <div className="thumb">
      {url && <img src={url} alt="Attached" />}
      <button type="button" aria-label="Remove photo" onClick={onRemove}>×</button>
    </div>
  )
}

export function PhotoPicker({ photos, onChange, max = 6 }: { photos: Blob[]; onChange: (p: Blob[]) => void; max?: number }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function add(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []).slice(0, max - photos.length)
    input.value = ''
    setBusy(true)
    setError('')
    try {
      const shrunk: Blob[] = []
      for (const file of files) shrunk.push(await shrinkPhoto(file))
      onChange([...photos, ...shrunk])
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const full = photos.length >= max
  return (
    <div>
      <div className="thumbs">
        {photos.map((blob, index) => (
          <Preview key={index} blob={blob} onRemove={() => onChange(photos.filter((_, i) => i !== index))} />
        ))}
      </div>
      <div className="row">
        <label className={`button secondary ${full ? 'disabled' : ''}`}>
          📷 Take photo
          <input type="file" accept="image/*" capture="environment" hidden disabled={full} onChange={(e) => add(e.target)} />
        </label>
        <label className={`button secondary ${full ? 'disabled' : ''}`}>
          🖼 Choose photos
          <input type="file" accept="image/*" multiple hidden disabled={full} onChange={(e) => add(e.target)} />
        </label>
      </div>
      {busy && <p className="muted">Preparing photo…</p>}
      {error && <p className="error">{error}</p>}
    </div>
  )
}
