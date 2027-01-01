import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, MapPin, Search, Crosshair, Maximize2, Layers } from 'lucide-react'
import { activeAssignment, readable, when } from './api'

const endpoint = import.meta.env.VITE_PHOTON_URL || 'https://photon.komoot.io/api/'
const colors = {
  critical: '#b91c1c',
  high: '#c04d12',
  medium: '#2563eb',
  low: '#64748b',
  shelter: '#008575',
  hospital: '#16449b',
  team: '#5438aa',
  route: '#7c3aed',
  me: '#1471e8',
}
const streetTiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const satelliteTiles =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const cache = new Map()
const here = (p) => [p.lat, p.lng]

function markerIcon(color, glyph = 'dot') {
  let inner = '<circle cx="14" cy="14" r="5" fill="white"/>'
  if (glyph === 'hospital') {
    inner =
      '<path fill="white" d="M12.2 8.5h3.6v3.7h3.7v3.6h-3.7v3.7h-3.6v-3.7H8.5v-3.6h3.7z"/>'
  } else if (glyph === 'shelter') {
    inner =
      '<path fill="white" d="M14 8.2 8.2 13h1.8v5.5h8V13h1.8L14 8.2zm-1.4 8.5v-3h2.8v3h-2.8z"/>'
  } else if (glyph === 'team') {
    inner =
      '<path fill="white" d="M14 7.8 15.8 11.5 19.9 12.1 16.9 14.9 17.6 19 14 17 10.4 19 11.1 14.9 8.1 12.1 12.2 11.5z"/>'
  }
  return L.divIcon({
    className: '',
    iconAnchor: [14, 34],
    iconSize: [28, 34],
    popupAnchor: [0, -30],
    html:
      '<svg width="28" height="34" viewBox="0 0 28 34"><path fill="' +
      color +
      '" stroke="white" stroke-width="2" d="M14 33C10 28 1 21 1 14a13 13 0 1 1 26 0c0 7-9 14-13 19Z"/>' +
      inner +
      '</svg>',
  })
}

function buildPopup({ badge, badgeColor, title, lines = [], links = [] }) {
  const wrap = document.createElement('div')
  wrap.style.cssText = 'font-size:12.5px;line-height:1.4;color:#102e39;'
  if (badge) {
    const tag = document.createElement('span')
    tag.textContent = badge
    tag.style.cssText = `display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;text-transform:uppercase;color:#fff;background:${badgeColor || '#102e39'};margin-bottom:4px;`
    wrap.appendChild(tag)
  }
  const heading = document.createElement('div')
  heading.textContent = title
  heading.style.cssText = 'font-weight:700;font-size:13.5px;margin-bottom:3px;'
  wrap.appendChild(heading)
  for (const text of lines) {
    if (!text) continue
    const p = document.createElement('div')
    p.textContent = text
    p.style.cssText = 'color:#475569;margin-bottom:2px;'
    wrap.appendChild(p)
  }
  if (links.length) {
    const row = document.createElement('div')
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;margin-top:6px;'
    for (const { label, href } of links) {
      const a = document.createElement('a')
      a.href = href
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.textContent = label
      a.style.cssText = 'color:#006d66;font-weight:600;text-decoration:underline;'
      row.appendChild(a)
    }
    wrap.appendChild(row)
  }
  return wrap
}

function osmDirectionsUrl(lat, lng, origin) {
  if (origin?.lat != null && origin?.lng != null) {
    return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${origin.lat}%2C${origin.lng}%3B${lat}%2C${lng}`
  }
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`
}

function mount(node, onError) {
  const map = L.map(node, { scrollWheelZoom: false, minZoom: 2, worldCopyJump: true }).setView(
    [7.8, 80.72],
    7,
  )
  const street = L.tileLayer(streetTiles, {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
  })
    .once('tileerror', onError)
    .addTo(map)
  const satellite = L.tileLayer(satelliteTiles, {
    maxZoom: 19,
    attribution: 'Tiles © Esri World Imagery',
  })
  const observer = new ResizeObserver(() => map.invalidateSize())
  observer.observe(node)
  map.once('unload', () => observer.disconnect())
  return { map, street, satellite }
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
    const { map: m } = mount(container.current, () => setOffline(true))
    map.current = m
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
      icon: markerIcon('#006d66'),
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
  const container = useRef(null)
  const mapRef = useRef(null)
  const baseRef = useRef({ street: null, satellite: null })
  const overlayGroup = useRef(null)
  const pointsRef = useRef([])
  const fittedRef = useRef(false)

  const [offline, setOffline] = useState(false)
  const [satellite, setSatellite] = useState(false)
  const [layers, setLayers] = useState({
    zones: true,
    routes: true,
    shelters: true,
    hospitals: true,
    units: true,
  })

  const {
    activeIncidents,
    activeAlerts,
    openShelters,
    openHospitals,
    evacuationRoutes,
    activeUnits,
  } = useMemo(() => {
    const reports = data.reports || []
    const alerts = data.alerts || []
    const shelters = data.shelters || []
    const assignments = data.assignments || []
    return {
      activeIncidents: reports.filter((i) => !['resolved', 'rejected'].includes(i.stage)),
      activeAlerts: alerts.filter((a) => a.active),
      openShelters: shelters.filter((s) => s.open && s.kind === 'Shelter'),
      openHospitals: shelters.filter((s) => s.open && s.kind === 'Hospital'),
      evacuationRoutes: shelters.filter((s) => s.open && s.route?.length > 0),
      activeUnits: assignments
        .filter((a) => activeAssignment(a))
        .map((a) => {
          const incident = reports.find((r) => r.id === a.incident)
          const hasLiveGps = a.lat != null && a.lng != null
          const lat = hasLiveGps ? a.lat : incident?.lat
          const lng = hasLiveGps ? a.lng : incident?.lng
          return lat != null && lng != null ? { ...a, lat, lng, hasLiveGps, incident } : null
        })
        .filter(Boolean),
    }
  }, [data])

  useEffect(() => {
    const { map, street, satellite: sat } = mount(container.current, () => setOffline(true))
    mapRef.current = map
    baseRef.current = { street, satellite: sat }
    overlayGroup.current = L.layerGroup().addTo(map)
    fittedRef.current = false
    return () => {
      overlayGroup.current = null
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const m = mapRef.current
    const { street, satellite: sat } = baseRef.current
    if (!m || !street || !sat) return
    if (satellite) {
      if (m.hasLayer(street)) m.removeLayer(street)
      if (!m.hasLayer(sat)) sat.addTo(m)
    } else {
      if (m.hasLayer(sat)) m.removeLayer(sat)
      if (!m.hasLayer(street)) street.addTo(m)
    }
  }, [satellite])

  function fitAll() {
    const m = mapRef.current
    if (!m) return
    if (!pointsRef.current.length) {
      m.setView([7.8, 80.72], 7)
      return
    }
    m.fitBounds(pointsRef.current, { padding: [35, 35], maxZoom: 14 })
  }

  useEffect(() => {
    const m = mapRef.current
    const group = overlayGroup.current
    if (!m || !group) return

    group.clearLayers()
    const pts = []

    // 1. Affected zones (alert impact radius circles + active incident pins)
    if (layers.zones) {
      const alertedIncidents = new Set(activeAlerts.map((a) => a.incident))

      for (const a of activeAlerts) {
        const pos = here(a)
        pts.push(pos)
        const c = colors[a.severity] || colors.medium
        L.circle(pos, {
          radius: (a.radius || 5) * 1000,
          color: c,
          weight: 2,
          fillOpacity: 0.12,
        })
          .bindPopup(
            buildPopup({
              badge: `Affected zone · ${a.severity}`,
              badgeColor: c,
              title: a.title,
              lines: [
                `${a.radius} km danger zone · ${a.department}`,
                a.label,
                a.body,
                a.expires ? `Expires ${when(a.expires)}` : '',
              ],
            }),
          )
          .addTo(group)
      }

      for (const i of activeIncidents) {
        const pos = here(i)
        pts.push(pos)
        const c = colors[i.severity] || colors.medium
        if (!alertedIncidents.has(i.id)) {
          L.circle(pos, {
            radius: 600,
            color: c,
            weight: 1.5,
            fillOpacity: 0.09,
          }).addTo(group)
        }
        L.marker(pos, { icon: markerIcon(c), title: i.title })
          .bindPopup(
            buildPopup({
              badge: `${i.severity} · ${readable(i.stage)}`,
              badgeColor: c,
              title: i.title,
              lines: [`${i.category} · ${i.district}`, i.label, `Reported ${when(i.created)}`],
              links: [
                {
                  label: 'Directions on map ↗',
                  href: osmDirectionsUrl(i.lat, i.lng, data.place),
                },
              ],
            }),
          )
          .addTo(group)
      }
    }

    // 2. Evacuation routes (dashed corridors + assembly start dot)
    if (layers.routes) {
      for (const facility of evacuationRoutes) {
        const line = [...facility.route.map(here), here(facility)]
        pts.push(...line)
        L.polyline(line, { color: colors.route, dashArray: '8 6', weight: 4 })
          .bindPopup(
            buildPopup({
              badge: 'Evacuation route',
              badgeColor: colors.route,
              title: `Route to ${facility.name}`,
              lines: [
                `${facility.kind} · ${facility.capacity - facility.occupied} spaces free of ${facility.capacity}`,
                'Staff-drawn evacuation corridor. Follow official local guidance.',
              ],
              links: [
                {
                  label: 'Open directions ↗',
                  href: osmDirectionsUrl(facility.lat, facility.lng, data.place),
                },
              ],
            }),
          )
          .addTo(group)

        L.circleMarker(line[0], {
          color: 'white',
          fillColor: colors.route,
          radius: 6,
          weight: 2,
          fillOpacity: 1,
        })
          .bindPopup(
            buildPopup({
              badge: 'Assembly point',
              badgeColor: colors.route,
              title: `Evacuation start → ${facility.name}`,
              lines: [`Follow the highlighted corridor to ${facility.name} (${facility.kind}).`],
            }),
          )
          .addTo(group)
      }
    }

    // 3. Shelters
    if (layers.shelters) {
      for (const s of openShelters) {
        const pos = here(s)
        pts.push(pos)
        const free = s.capacity - s.occupied
        L.marker(pos, {
          icon: markerIcon(colors.shelter, 'shelter'),
          title: `Shelter · ${s.name}`,
        })
          .bindPopup(
            buildPopup({
              badge: 'Open shelter',
              badgeColor: colors.shelter,
              title: s.name,
              lines: [`${free} spaces free of ${s.capacity}`, s.label],
              links: [
                {
                  label: 'Get directions ↗',
                  href: osmDirectionsUrl(s.lat, s.lng, data.place),
                },
              ],
            }),
          )
          .addTo(group)
      }
    }

    // 4. Hospitals
    if (layers.hospitals) {
      for (const h of openHospitals) {
        const pos = here(h)
        pts.push(pos)
        const free = h.capacity - h.occupied
        L.marker(pos, {
          icon: markerIcon(colors.hospital, 'hospital'),
          title: `Hospital · ${h.name}`,
        })
          .bindPopup(
            buildPopup({
              badge: 'Hospital',
              badgeColor: colors.hospital,
              title: h.name,
              lines: [`${free} beds/spaces free of ${h.capacity}`, h.label],
              links: [
                {
                  label: 'Get directions ↗',
                  href: osmDirectionsUrl(h.lat, h.lng, data.place),
                },
              ],
            }),
          )
          .addTo(group)
      }
    }

    // 5. Emergency response units (live GPS tracking)
    if (layers.units) {
      for (const unit of activeUnits) {
        const team = data.teams.find((t) => t.id === unit.team)
        const pos = here(unit)
        pts.push(pos)
        L.marker(pos, {
          icon: markerIcon(colors.team, 'team'),
          title: `${team?.name || 'Response unit'} · ${readable(unit.status)}`,
        })
          .bindPopup(
            buildPopup({
              badge: `Response unit · ${readable(unit.status)}`,
              badgeColor: colors.team,
              title: team?.name || 'Emergency response unit',
              lines: [
                team?.department || '',
                unit.incident ? `Incident: ${unit.incident.title}` : '',
                unit.hasLiveGps
                  ? `Live GPS updated ${when(unit.updated)}`
                  : 'Shown at assigned incident (awaiting live unit GPS)',
              ],
            }),
          )
          .addTo(group)
      }
    }

    // Civilian saved location
    if (data.place) {
      const pos = here(data.place)
      pts.push(pos)
      L.circleMarker(pos, {
        color: 'white',
        fillColor: colors.me,
        radius: 9,
        weight: 3,
        fillOpacity: 1,
      })
        .bindPopup(
          buildPopup({
            badge: 'My location',
            badgeColor: colors.me,
            title: data.place.label || 'Saved alert location',
            lines: ['Used for nearby geo-targeted alerts and shelter distances.'],
          }),
        )
        .addTo(group)
    }

    pointsRef.current = pts
    if (!fittedRef.current && pts.length) {
      fittedRef.current = true
      m.fitBounds(pts, { padding: [35, 35], maxZoom: 14 })
    }
  }, [
    layers,
    data,
    activeIncidents,
    activeAlerts,
    openShelters,
    openHospitals,
    evacuationRoutes,
    activeUnits,
  ])

  const layerControls = [
    {
      key: 'zones',
      label: 'Affected zones',
      color: colors.critical,
      count: activeIncidents.length + activeAlerts.length,
    },
    {
      key: 'routes',
      label: 'Evacuation routes',
      color: colors.route,
      count: evacuationRoutes.length,
    },
    {
      key: 'shelters',
      label: 'Shelters',
      color: colors.shelter,
      count: openShelters.length,
    },
    {
      key: 'hospitals',
      label: 'Hospitals',
      color: colors.hospital,
      count: openHospitals.length,
    },
    {
      key: 'units',
      label: 'Response units',
      color: colors.team,
      count: activeUnits.length,
    },
  ]

  return (
    <div className="stack gap-3">
      <div className="line justify-between">
        <div className="line" role="group" aria-label="Map layers">
          {layerControls.map((item) => {
            const on = layers[item.key]
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={on}
                onClick={() => setLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                className={
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold min-h-9 ' +
                  (on
                    ? 'border-ink bg-ink text-white'
                    : 'border-edge bg-white text-slate-600 hover:bg-slate-50')
                }
              >
                <span
                  className="rounded-full size-2.5 shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
                <span
                  className={
                    'rounded-full px-1.5 py-0.5 text-[11px] ' +
                    (on ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600')
                  }
                >
                  {item.count}
                </span>
              </button>
            )
          })}
        </div>
        <div className="line">
          <button
            type="button"
            onClick={() => setSatellite((s) => !s)}
            className="soft text-xs py-1.5 px-2.5 min-h-9"
            title="Switch between street and satellite map"
          >
            <Layers size={14} />
            {satellite ? 'Street view' : 'Satellite'}
          </button>
          <button
            type="button"
            onClick={fitAll}
            className="soft text-xs py-1.5 px-2.5 min-h-9"
            title="Fit all visible markers"
          >
            <Maximize2 size={14} />
            Fit all
          </button>
        </div>
      </div>

      <div
        ref={container}
        aria-label="Interactive DMEAS disaster map"
        className={'relative z-0 rounded-xl border border-edge ' + (large ? 'h-[60vh]' : 'h-80')}
      />

      <div className="line text-xs text-slate-600">
        {[
          ['Critical', colors.critical],
          ['High', colors.high],
          ['Medium', colors.medium],
          ['Low', colors.low],
          ['Shelter', colors.shelter],
          ['Hospital', colors.hospital],
          ['Response unit', colors.team],
          ['Evacuation route', colors.route],
          ...(data.place ? [['My location', colors.me]] : []),
        ].map(([label, c]) => (
          <span className="line" key={label}>
            <span className="rounded-full size-2.5" style={{ backgroundColor: c }} />
            {label}
          </span>
        ))}
      </div>

      {evacuationRoutes.length > 0 && (
        <p className="quiet">
          Dashed purple corridors show staff-drawn evacuation routes from assembly points to open
          shelters and hospitals. Click any marker or route for details and directions.
        </p>
      )}
      {offline && <p className="quiet">Map tiles unavailable. Check your internet connection.</p>}
    </div>
  )
}