import type { Timestamp } from 'firebase/firestore'
import { isClosed, PRIORITIES, STATUSES, type Issue } from '../types'

export const formatDate = (value: Timestamp | null) =>
  value ? value.toDate().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''

export const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD, local

export const isOverdue = (issue: Issue) =>
  Boolean(issue.dueDate) && !isClosed(issue.status) && issue.dueDate! < today()

/** "Office · Room 204 · by the window" */
export const place = (i: Issue) =>
  [i.location === 'Room' && /^\d/.test(i.room ?? '') ? '' : i.location, i.room && (/^\d/.test(i.room) ? `Room ${i.room}` : i.room), i.locationDetail].filter(Boolean).join(' · ')

export const errorMessage = (error: unknown) => {
  const code = (error as { code?: string }).code ?? ''
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(code)) {
    return 'Wrong username or password.'
  }
  if (code === 'auth/internal-error') return "The sign-in service didn't respond. Wait a minute and try again."
  if (code === 'auth/user-disabled') return 'This account is not active.'
  if (code === 'auth/too-many-requests') return 'Too many attempts. Wait a few minutes and try again.'
  if (code === 'auth/network-request-failed') return 'No connection. Try again when you are online.'
  return (error as Error).message
}

async function toJpeg(source: Blob, max: number, quality: number): Promise<Blob> {
  const image = await createImageBitmap(source, { imageOrientation: 'from-image' })
  const scale = Math.min(1, max / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not read that photo.'))), 'image/jpeg', quality),
  )
}

/** Shrinks a camera photo to fit comfortably in the database (about 300 KB at most). */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  let size = 1280
  let photo = await toJpeg(file, size, 0.7)
  while (photo.size > 300_000 && size > 400) {
    size = Math.round(size * 0.8)
    photo = await toJpeg(file, size, 0.65)
  }
  return photo
}

export const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

/** Tiny preview shown in the issue list. */
export const thumbnail = async (photo: Blob) => toDataUrl(await toJpeg(photo, 160, 0.6))

export function downloadCsv(issues: Issue[]) {
  const header = ['Reported', 'Title', 'Description', 'Category', 'Building', 'Location', 'Room', 'Where exactly', 'Priority', 'Status', 'Reported by', 'Assigned to', 'Due', 'Completed', 'Photos', 'Vendor', 'Parts', 'Cost']
  const rows = issues.map((i) => [
    formatDate(i.createdAt), i.title, i.description, i.category, i.buildingName ?? '', i.location, i.room ?? '', i.locationDetail,
    PRIORITIES[i.priority], STATUSES[i.status], i.reportedByName, i.assignedToName ?? '',
    i.dueDate ?? '', formatDate(i.completedAt), String(i.photoCount), i.vendor ?? '', i.parts ?? '', i.cost == null ? '' : String(i.cost),
  ])
  saveCsv([header, ...rows], 'maintenance')
}

export function saveCsv(rows: string[][], name: string) {
  const cell = (value: string) => {
    // Stop spreadsheet apps treating typed text as a formula.
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
    return `"${safe.replace(/"/g, '""')}"`
  }
  const csv = rows.map((row) => row.map(cell).join(',')).join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv' }))
  link.download = `${name}-${today()}.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}
