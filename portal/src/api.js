import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
const valid = /^https:\/\/[a-z0-9.-]+\/?$/i.test(url || '') && key?.startsWith('sb_publishable_')
export const db = valid ? createClient(url, key) : null
const bucket = db?.storage.from('dmeas-evidence')
const fileTypes = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'video/webm': 'webm',
  'video/mp4': 'mp4',
}

export async function workspace() {
  const { data, error } = await db.rpc('dmeas_workspace')
  if (error) throw error
  for (const k of [
    'reports',
    'events',
    'shelters',
    'assignments',
    'teams',
    'alerts',
    'messages',
    'people',
    'logs',
  ])
    data[k] ??= []
  return data
}

export async function change(op, payload) {
  const { error } = await db.rpc('dmeas_change', { op, payload })
  if (error) throw error
}

export async function submitReport(person, fields, file) {
  const id = crypto.randomUUID()
  let evidence = null
  // Shrink large photos so they upload on slow connections
  if (file?.size > 300000 && file.type.startsWith('image/')) {
    const img = await createImageBitmap(file)
    try {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height))
      const c = Object.assign(document.createElement('canvas'), {
        width: Math.round(img.width * k),
        height: Math.round(img.height * k),
      })
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      const blob = await new Promise((done) => c.toBlob(done, 'image/jpeg', 0.7))
      if (blob && blob.size < file.size) file = blob
    } finally {
      img.close?.()
    }
  }
  if (file?.size) {
    const ext = fileTypes[file.type]
    if (!ext || file.size > 8388608)
      throw Error('Select a JPEG, PNG, WebP, MP4 or WebM up to 8 MB.')
    evidence = person + '/' + id + '.' + ext
    const { error } = await bucket.upload(evidence, file, { upsert: false, contentType: file.type })
    if (error) throw error
  }
  try {
    await change('report', { ...fields, id, evidence })
  } catch (err) {
    // Storage only permits removal of the uploader's unattached files.
    if (evidence) await bucket.remove([evidence]).catch(() => {})
    throw err
  }
}

export async function attachment(file) {
  const { data, error } = await bucket.createSignedUrl(file, 120)
  if (error) throw error
  return data.signedUrl
}

export const RESPONSE_STEPS = [
  'received',
  'accepted',
  'en_route',
  'on_scene',
  'in_progress',
  'completed',
]

export const NEXT_STEP = {
  received: 'accepted',
  accepted: 'en_route',
  en_route: 'on_scene',
  on_scene: 'in_progress',
  in_progress: 'completed',
}

export const TEAM_TYPES = [
  'Fire and Rescue',
  'Disaster Response Team',
  'Medical and Ambulance Team',
  'Police / Traffic Rescue',
  'Search and Rescue Team',
  'Local Government Response Team',
]

export const AVAILABILITY_OPTIONS = ['available',
   'standby', 'off_duty']
export const RECOMMENDED_TEAMS = {
  Fire: ['Fire and Rescue'],
  Flood: ['Disaster Response Team'],
  Medical: ['Medical and Ambulance Team'],
  'Road accident': ['Police / Traffic Rescue', 'Medical and Ambulance Team', 'Search and Rescue Team'],
  Landslide: ['Search and Rescue Team'],
  Earthquake: ['Disaster Response Team'],
  Infrastructure: ['Local Government Response Team'],
  Storm: ['Disaster Response Team'],
  Tsunami: ['Disaster Response Team', 'Search and Rescue Team'],
  Other: ['Disaster Response Team'],
}

const LABELS = {
  received: 'Assignment received',
  accepted: 'Assignment accepted',
  en_route: 'En route',
  on_scene: 'Arrived on scene',
  in_progress: 'Response in progress',
  completed: 'Response completed',
  responder: 'Emergency responder',
  off_duty: 'Off duty',
}

export const activeAssignment = (a) => !['completed', 'cancelled'].includes(a.status)
export const readable = (name) =>
  LABELS[name] || (name || '').replaceAll('_', ' ').replace(/^./, (x) => x.toUpperCase())
export const when = (date) =>
  new Date(date).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
export const values = (f) => Object.fromEntries(new FormData(f))
export function distance(a, b) {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}
