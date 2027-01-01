import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
const valid = /^https:\/\/[a-z0-9.-]+\/?$/i.test(url || '') && key?.startsWith('sb_publishable_')
function tabStorageKey() {
  let id = window.sessionStorage.getItem('dmeas-tab-id')
  if (!id) {
    id = crypto.randomUUID()
    window.sessionStorage.setItem('dmeas-tab-id', id)
  }
  return 'dmeas-auth-' + id
}

export const db = valid
  ? createClient(url, key, {
      auth: {
        storage: window.sessionStorage,
        storageKey: tabStorageKey(),
      },
    })
  : null
const bucket = db?.storage.from('dmeas-evidence')
const fileTypes = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'video/webm': 'webm',
  'video/mp4': 'mp4',
}

function isTransient(err) {
  if (!err) return false
  if (err.code && !String(err.code).startsWith('08')) return false
  if (err.status && err.status >= 400 && err.status < 500) return false
  return true
}

export async function withRetry(fn, retries = 2) {
  let attempt = 0
  while (true) {
    try {
      return await fn()
    } catch (err) {
      if (attempt >= retries || !isTransient(err) || !navigator.onLine) throw err
      await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)))
      attempt++
    }
  }
}

function workspaceCacheKey() {
  return 'dmeas-cache-' + (window.sessionStorage.getItem('dmeas-tab-id') || 'default')
}

export function cachedWorkspace(userId) {
  try {
    const raw = window.sessionStorage.getItem(workspaceCacheKey())
    const parsed = raw ? JSON.parse(raw) : null
    return parsed?.me?.id === userId ? parsed : null
  } catch {
    return null
  }
}

export function clearWorkspaceCache() {
  try {
    window.sessionStorage.removeItem(workspaceCacheKey())
  } catch {
    // Ignore storage access errors
  }
}

export async function workspace() {
  const data = await withRetry(async () => {
    const { data, error } = await db.rpc('dmeas_workspace')
    if (error) throw error
    return data
  })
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
    try {
    window.sessionStorage.setItem(workspaceCacheKey(), JSON.stringify(data))
  } catch {
    // Ignore storage quota errors
  }
  return data
}

export async function change(op, payload) {
  await withRetry(async () => {
    const { error } = await db.rpc('dmeas_change', { op, payload })
    if (error) throw error
  }, 1)
}

export const DISTRICTS = [
  'Ampara',
  'Anuradhapura',
  'Badulla',
  'Batticaloa',
  'Colombo',
  'Galle',
  'Gampaha',
  'Hambantota',
  'Jaffna',
  'Kalutara',
  'Kandy',
  'Kegalle',
  'Kilinochchi',
  'Kurunegala',
  'Mannar',
  'Matale',
  'Matara',
  'Monaragala',
  'Mullaitivu',
  'Nuwara Eliya',
  'Polonnaruwa',
  'Puttalam',
  'Ratnapura',
  'Trincomalee',
  'Vavuniya',
]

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
    await withRetry(async () => {
      const { error } = await db.rpc('dmeas_report', { payload: { ...fields, id, evidence } })
      if (error?.code === 'PGRST202') {
        await change('report', { ...fields, id, evidence })
        return
      }
      if (error) throw error
    }, 1)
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

export async function uploadSosEvidence(file) {
  if (!file?.size) return null
  if (file.size > 300000 && file.type.startsWith('image/')) {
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
  const ext = fileTypes[file.type]
  if (!ext || file.size > 8388608) {
    throw Error('Select a JPEG, PNG, WebP, MP4 or WebM up to 8 MB.')
  }
  const path = 'sos/' + crypto.randomUUID() + '.' + ext
  const { error } = await bucket.upload(path, file, { upsert: false, contentType: file.type })
  if (error) throw error
  return path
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

export const DEPARTMENTS = [
  'Police Department',
  'Hospital and Ambulance Service',
  'Fire and Rescue Service',
  'Local Government Authority',
  'Disaster Management Centre',
]

export const DEPARTMENT_META = {
  'Police Department': {
    emoji: '🚓',
    short: 'Police Portal',
    accent: 'bg-blue-950 text-white',
    desc: 'Traffic control, road accidents, public order & rescue coordination.',
  },
  'Hospital and Ambulance Service': {
    emoji: '🚑',
    short: 'Hospital & Ambulance Portal',
    accent: 'bg-rose-900 text-white',
    desc: 'Pre-hospital emergency medical teams, ambulances & hospital triage.',
  },
  'Fire and Rescue Service': {
    emoji: '🚒',
    short: 'Fire & Rescue Portal',
    accent: 'bg-orange-900 text-white',
    desc: 'Firefighting, hazardous materials & technical rescue operations.',
  },
  'Local Government Authority': {
    emoji: '🏛️',
    short: 'Local Govt Portal',
    accent: 'bg-slate-800 text-white',
    desc: 'Roads, drainage, fallen trees, municipal utilities & local relief.',
  },
  'Disaster Management Centre': {
    emoji: '🛰️',
    short: 'DMC Portal',
    accent: 'bg-teal-900 text-white',
    desc: 'Floods, landslides, storms, tsunamis, earthquakes & national relief.',
  },
}
  
export const PRIMARY_DEPARTMENT = {
  Fire: 'Fire and Rescue Service',
  Medical: 'Hospital and Ambulance Service',
  'Road accident': 'Police Department',
  Infrastructure: 'Local Government Authority',
  Flood: 'Disaster Management Centre',
  Landslide: 'Disaster Management Centre',
  Storm: 'Disaster Management Centre',
  Tsunami: 'Disaster Management Centre',
  Earthquake: 'Disaster Management Centre',
  Other: 'Disaster Management Centre',
}

export const TEAM_TYPES = DEPARTMENTS

export const AVAILABILITY_OPTIONS = ['available',
   'standby', 'off_duty']
export const RECOMMENDED_TEAMS = {
  Fire: ['Fire and Rescue Service'],
  Flood: ['Disaster Management Centre'],
  Medical: ['Hospital and Ambulance Service'],
  'Road accident': ['Police Department', 'Hospital and Ambulance Service', 'Fire and Rescue Service'],
  Landslide: ['Disaster Management Centre', 'Fire and Rescue Service'],
  Earthquake: ['Disaster Management Centre'],
  Infrastructure: ['Local Government Authority'],
  Storm: ['Disaster Management Centre'],
  Tsunami: ['Disaster Management Centre'],
  Other: ['Disaster Management Centre'],
}

const LABELS = {
  received: 'Assignment received',
  accepted: 'Assignment accepted',
  en_route: 'En route',
  on_scene: 'Arrived on scene',
  in_progress: 'Response in progress',
  completed: 'Response completed',
  department: 'Department officer',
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
