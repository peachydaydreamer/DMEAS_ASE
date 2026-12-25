import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, MapPin, Search, Crosshair } from 'lucide-react'
import { activeAssignment } from './api'

const endpoint = import.meta.env.VITE_PHOTON_URL || 'https://photon.komoot.io/api/'
const colors = {
  critical: '#b91c1c',
  high: '#c04d12',
  medium: '#2563eb',
  low: '#64748b',
  shelter: '#008575',
  hospital: '#16449b',
  team: '#5438aa',
}
const tiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const cache = new Map()
const here = (p) => [p.lat, p.lng]
function marker(color) {
  return L.divIcon({
    className: '',
    iconAnchor: [14, 34],
    iconSize: [28, 34],
    popupAnchor: [0, -30],
    html:
      '<svg width="28" height="34" viewBox="0 0 28 34"><path fill="' +
      color +
      '" stroke="white" stroke-width="2" d="M14 33C10 28 1 21 1 14a13 13 0 1 1 26 0c0 7-9 14-13 19Z"/><circle cx="14" cy="14" r="5" fill="white"/></svg>',
  })
}
function mount(node, onError) {
  const map = L.map(node, { scrollWheelZoom: false, minZoom: 2, worldCopyJump: true }).setView(
    [7.8, 80.72],
    7,
  )
  L.tileLayer(tiles, {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
  })
    .once('tileerror', onError)
    .addTo(map)
  const observer = new ResizeObserver(() => map.invalidateSize())
  observer.observe(node)
  map.once('unload', () => observer.disconnect())
  return map
}

export function Picker({ point, onChange, initialLabel = '', title = 'Choose a location' }) {
  const container = useRef(null),
    map = useRef(null),
    pin = useRef(null)
  const seq = useRef(0),
    lastSearch = useRef(0)
  const [query, setQuery] = useState(''),
    [results, setResults] = useState([])
  const [info, setInfo] = useState(''),
    [offline, setOffline] = useState(false)
  const [busy, setBusy] = useState(false)
  const latest = useRef(onChange)
  useEffect(() => {
    latest.current = onChange
  }, [onChange])
  useEffect(() => {
    const m = (map.current = mount(container.current, () => setOffline(true)))
    function choose(location) {
      seq.current++
      const { lat, lng } = location.wrap()
      if (Math.abs(lat) > 90) return
      latest.current({ lat, lng, source: 'map', label: 'Pinned location' })
      setResults([])
      setInfo('Pin moved. Give this point a name below.')
      setBusy(false)
    }
    m.on('click', (e) => choose(e.latlng))
    pin.current = L.marker([0, 0], {
      draggable: true,
      icon: marker('#006d66'),
      title: 'Move the location pin',
    }).on('dragend', (e) => choose(e.target.getLatLng()))
    return () => {
      seq.current = 0
      m.remove()
    }
  }, [])
  const { lat, lng, source } = point || {}
  useEffect(() => {
    if (lat == null || lng == null) {
      pin.current.remove()
      return
    }
    const m = map.current
    pin.current.setLatLng([lat, lng]).addTo(m)
    if (source === 'map') m.panTo([lat, lng])
    else m.setView([lat, lng], source === 'gps' ? 17 : 15)
  }, [lat, lng, source])
  function gps() {
    if (!navigator.geolocation) {
      setInfo('GPS unavailable. Search or tap the map.')
      return
    }
    const key = ++seq.current
    setBusy(true)
    setInfo('Locating your device…')
    setResults([])
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (key !== seq.current) return
        setBusy(false)
        const { latitude: lat, longitude: lng, accuracy } = p.coords
        onChange({ lat, lng, source: 'gps', label: 'Current location' })
        setInfo('Estimated accuracy ±' + Math.round(accuracy) + ' m. Move the pin if needed.')
      },
      () => {
        if (key === seq.current) {
          setBusy(false)
          setInfo('GPS unavailable. Search or tap the map.')
        }
      },
      { timeout: 15000, enableHighAccuracy: true, maximumAge: 0 },
    )
  }
  async function search() {
    const q = query.trim()
    if (q.length < 3) {
      setInfo('Enter at least three characters.')
      return
    }
    const key = ++seq.current
    setBusy(true)
    setInfo('Searching…')
    setResults([])
    try {
      let list = cache.get(q.toLowerCase())
      if (!list) {
        if (Date.now() - lastSearch.current < 1200) {
          setInfo('Wait a moment before searching again.')
          return
        }
        lastSearch.current = Date.now()
        const url = new URL(endpoint)
        url.search = new URLSearchParams({ q, bbox: '79.4,5.8,82.1,10.0', limit: '8', lang: 'en' })
        const response = await fetch(url, {
          signal: AbortSignal.timeout(10000),
          credentials: 'omit',
        })
        if (!response.ok) throw Error()
        const { features } = await response.json()
        list = features
          .filter(
            (f) =>
              f.geometry?.type === 'Point' &&
              (!f.properties.countrycode || f.properties.countrycode.toUpperCase() === 'LK'),
          )
          .map((f) => {
            const [lng, lat] = f.geometry.coordinates,
              p = f.properties
            const label = [
              ...new Set(
                [p.name, p.housenumber, p.street, p.district, p.city, p.county, p.state].filter(
                  Boolean,
                ),
              ),
            ]
              .join(', ')
              .slice(0, 180)
            return { lat, lng, label: label || q, source: 'search' }
          })
        if (cache.size > 40) cache.clear()
        cache.set(q.toLowerCase(), list)
      }
      if (key === seq.current) {
        setResults(list)
        setInfo(
          list.length
            ? 'Choose a result to place your pin.'
            : 'No results. Search a nearby town or tap the map.',
        )
      }
    } catch {
      if (key === seq.current) setInfo('Search unavailable. Use GPS or tap the map.')
    } finally {
      if (key === seq.current) setBusy(false)
    }
  }
  return (
    <fieldset className="min-w-0 grid gap-3">
      <legend className="mb-2 font-semibold">{title}</legend>
      <div className="flex gap-2">
        <input
          aria-label="Search for a place in Sri Lanka"
          type="search"
          placeholder="Town, address or landmark"
          maxLength={120}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setResults([])
            setInfo('')
            seq.current++
            setBusy(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (!busy) search()
            }
          }}
        />
        <button type="button" disabled={busy} onClick={search} className="soft">
          <Search size={16} />
          Search
        </button>
      </div>
      <small>Search sends the place name to Photon. Map areas load from OpenStreetMap.</small>
      <div className="line">
        <button type="button" className="link line" onClick={gps} disabled={busy}>
          <LocateFixed size={16} />
          Use my location
        </button>
        <button
          type="button"
          className="soft ml-auto text-xs"
          onClick={() => map.current.fire('click', { latlng: map.current.getCenter() })}
        >
          <Crosshair size={16} />
          Pin centre
        </button>
      </div>
      <div role="status" className="quiet">
        {info || 'Tap the map or move the pin to adjust the point.'}
      </div>
      {results.length > 0 && (
        <div className="grid divide-y divide-edge border rounded-xl border-edge overflow-y-auto max-h-44">
          {results.map((p, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                onChange(p)
                setResults([])
                setQuery(p.label)
                setInfo('Check the pin and adjust if needed.')
              }}
              className="text-left p-3 flex gap-2 hover:bg-teal-50"
            >
              <MapPin size={17} className="shrink-0 text-sea" />
              {p.label}
            </button>
          ))}
        </div>
      )}
      <div
        ref={container}
        aria-label="Select a point on the map"
        className="relative z-0 rounded-xl h-72 border border-edge"
      />
      {offline && (
        <p className="text-amber-800">
          Some streets could not load. Check your internet connection.
        </p>
      )}
      {point && (
        <label>
          Location name
          <input
            required
            maxLength={180}
            value={point.label ?? initialLabel}
            onChange={(e) => onChange({ ...point, label: e.target.value })}
          />
        </label>
      )}
      {point && (
        <details className="quiet">
          <summary>View coordinates</summary>
          {lat.toFixed(6)}, {lng.toFixed(6)}
        </details>
      )}
    </fieldset>
  )
}

export function IncidentMap({ data, large = false }) {
  const container = useRef(null),
    map = useRef(null),
    last = useRef('')
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const m = (map.current = mount(container.current, () => setOffline(true)))
    return () => {
      last.current = ''
      m.remove()
    }
  }, [])
  useEffect(() => {
    const m = map.current
    const points = [],
      items = []
    for (const i of data.reports.filter((i) => !['resolved', 'rejected'].includes(i.stage)))
      items.push([i, i.title, i.severity])
    for (const a of data.alerts.filter((a) => a.active))
      items.push([a, a.title, a.severity, a.radius])
    for (const s of data.shelters.filter((s) => s.open))
      items.push([
        s,
        s.kind + ' · ' + s.name + ' · ' + (s.capacity - s.occupied) + ' spaces',
        s.kind.toLowerCase(),
      ])
    for (const a of data.assignments.filter((a) => activeAssignment(a) && a.lat != null))
      items.push([a, data.teams.find((t) => t.id === a.team)?.name, 'team'])
    const signature = JSON.stringify([items, data.place])
    if (signature === last.current) return
    const first = !last.current
    last.current = signature
    m.eachLayer((l) => {
      if (!(l instanceof L.TileLayer)) m.removeLayer(l)
    })
    for (const [p, label, kind, radius] of items) {
      const pos = here(p)
      points.push(pos)
      if (radius)
        L.circle(pos, {
          radius: radius * 1000,
          color: colors[kind],
          weight: 1,
          fillOpacity: 0.07,
        }).addTo(m)
      const node = document.createElement('strong')
      node.textContent = label
      L.marker(pos, { icon: marker(colors[kind]), title: label })
        .bindPopup(node)
        .addTo(m)
    }
    for (const facility of data.shelters.filter((s) => s.open && s.route?.length)) {
      const line = [...facility.route.map(here), here(facility)]
      points.push(...line)
      const explanation = document.createElement('span')
      explanation.textContent = 'Illustrative route to ' + facility.name + '. Not for navigation.'
      L.polyline(line, { color: '#7c3aed', dashArray: '7 6', weight: 4 })
        .bindPopup(explanation)
        .addTo(m)
    }
    if (data.place) {
      const pos = here(data.place)
      points.push(pos)
      L.circleMarker(pos, { color: 'white', fillColor: '#1471e8', radius: 9, fillOpacity: 1 })
        .bindPopup('My saved location')
        .addTo(m)
    }
    if (points.length && (first || !points.some((p) => m.getBounds().contains(p))))
      m.fitBounds(points, { padding: [35, 35], maxZoom: 14 })
  }, [data])
  return (
    <div>
      <div ref={container} className={'relative z-0 rounded-xl ' + (large ? 'h-[57vh]' : 'h-72')} />
      <div className="line pt-3 text-xs text-slate-600">
        {Object.entries({ ...colors, ...(data.place ? { 'My location': '#1471e8' } : {}) }).map(
          ([k, c]) => (
            <span className="line capitalize" key={k}>
              <span className="rounded-full size-2" style={{ backgroundColor: c }} />
              {k}
            </span>
          ),
        )}
      </div>
      {data.shelters.some((s) => s.open && s.route?.length > 0) && (
        <p className="quiet mt-2">
          Dashed lines are routes drawn by staff. They are not verified for navigation.
        </p>
      )}
      {offline && <p className="quiet">Street map unavailable. Check your internet connection.</p>}
    </div>
  )
}
