import { useState } from 'react'
import { MapPin, Plus, Check, ShieldAlert, House, Download } from 'lucide-react'
import { Badge, Empty, Select, Timeline } from './ui'
import { Picker } from './Geo'
import { DEPARTMENTS, change, activeAssignment, distance, readable, values, when } from './api'

function NotificationOptIn() {
  const supported = typeof window !== 'undefined' && 'Notification' in window
  const [perm, setPerm] = useState(supported ? Notification.permission : 'unsupported')
  if (!supported || perm === 'granted') return null
  return (
    <div className="panel pad line justify-between bg-amber-50 border-amber-200">
      <p className="text-sm text-amber-950">
        {perm === 'denied'
          ? 'Browser notifications are blocked. Allow notifications in your browser settings to get instant popups for nearby disasters.'
          : 'Enable browser notifications to receive instant real-time popups when a disaster is reported nearby.'}
      </p>
      {perm === 'default' && (
        <button
          type="button"
          className="action shrink-0"
          onClick={async () => {
            const res = await Notification.requestPermission()
            setPerm(res)
          }}
        >
          Enable real-time notifications
        </button>
      )}
    </div>
  )
}

export function Location({ data, run, busy }) {
  const [point, pick] = useState(data.place)
  const [enabled, toggle] = useState(data.place?.alerts ?? false)
  function save(e) {
    e.preventDefault()
    run(
      () => change('save_location', { ...point, alerts: enabled }),
      'Location and alert settings saved',
    )
  }
  return (
    <div className="stack max-w-3xl">
      <NotificationOptIn />
      <form className="panel pad stack" onSubmit={save}>
        <Picker point={point} onChange={pick} title="Where would you like to receive alerts?" />
        <label className="tick">
          <input type="checkbox" checked={enabled} onChange={(e) => toggle(e.target.checked)} />
          Receive nearby alerts in the app
        </label>
        <p className="quiet">
          This saves one point for nearby alerts and shelter distances. Your device is only located
          when you press “Use my location”.
        </p>
        <div className="line">
          <button className="action" disabled={!point || busy}>
            Save location
          </button>
          {data.place && (
            <button
              type="button"
              className="soft"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Remove your saved place and stop nearby alerts?'))
                  run(
                    () => change('forget_location', {}),
                    'Location removed',
                    () => {
                      pick(null)
                      toggle(false)
                    },
                  )
              }}
            >
              Remove location
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

const SAFETY_ACTIONS = {
  flood: [
    'Move immediately to higher ground and avoid low-lying roads or bridges.',
    'Do not walk or drive through moving floodwater.',
    'Switch off mains electricity and take your emergency kit if evacuating.',
  ],
  fire: [
    'Evacuate upwind immediately and stay low beneath smoke.',
    'Do not use elevators or re-enter affected buildings.',
    'Keep surrounding roads clear for Fire & Rescue vehicles.',
  ],
  landslide: [
    'Move away from steep slopes, cracked earth, and riverbanks immediately.',
    'Watch for tilting trees, sudden muddy water, or rumbling sounds.',
    'Relocate to the nearest open shelter until cleared by authorities.',
  ],
  tsunami: [
    'Move inland and to high ground immediately — do not wait to see waves.',
    'Stay away from beaches, harbours, and river mouths until official all-clear.',
  ],
  earthquake: [
    'Drop, Cover, and Hold On during shaking; move to an open area afterward.',
    'Stay clear of cracked walls, glass, and downed power lines.',
  ],
  storm: [
    'Stay indoors away from windows and secure loose outdoor objects.',
    'Avoid coastal areas, tall trees, and downed electricity cables.',
  ],
  'road accident': [
    'Avoid the affected road section and use alternative routes.',
    'Keep emergency lanes clear for Police and Hospital & Ambulance units.',
  ],
  medical: [
    'Keep the surrounding area clear for ambulance access.',
    'Follow instructions from on-site emergency medical teams.',
  ],
  infrastructure: [
    'Stay clear of damaged bridges, roads, or fallen utility lines.',
    'Follow Local Government Authority diversions.',
  ],
  default: [
    'Avoid the affected danger zone and follow official updates.',
    'Prepare essential documents, water, and medicines in case evacuation is advised.',
    'If life is in immediate danger, call 119, 1990, 110, or 117.',
  ],
}

function safetySteps(alert) {
  const hay = (alert.category || alert.title || '').toLowerCase()
  const key = Object.keys(SAFETY_ACTIONS).find((k) => k !== 'default' && hay.includes(k))
  return SAFETY_ACTIONS[key || 'default']
}

export function Alerts({ data, run, busy, open, go }) {
  return (
    <div className="stack w-full">
      {data.me.role === 'civilian' && <NotificationOptIn />}
      {!data.alerts.length && (
        <div className="panel">
          <Empty>No alerts yet.</Empty>
        </div>
      )}
      {data.alerts.map((a) => {
        const verified = String(a.body || '').toUpperCase().startsWith('VERIFIED')
        const steps = safetySteps(a)
        return (
          <article
            key={a.id}
            className={
              'panel pad stack break-words ' +
              (a.active && verified ? 'border-2 border-rose-600' : '')
            }
          >
            <div className="line">
              <Badge value={a.active ? 'active' : 'ended'} />
              <Badge value={a.severity} />
              {verified && (
                <span className="inline-block px-2 py-0.5 text-xs font-bold uppercase rounded-md bg-rose-100 text-rose-900">
                  Verified official alert
                </span>
              )}
              <small>{when(a.created)}</small>
            </div>
            <h2>{a.title}</h2>
            <p>{a.body}</p>
            <p className="quiet">
              {a.department} · {a.label} · {a.radius} km affected zone ·{' '}
              {a.ended ? 'Ended' : 'Expires'} {when(a.ended || a.expires)}
            </p>
            {a.active && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 stack gap-2">
                <div className="line text-amber-950 font-semibold text-sm">
                  <ShieldAlert size={16} className="shrink-0 text-rose-700" />
                  Immediate safety &amp; evacuation actions
                </div>
                <ul className="list-disc pl-5 text-sm text-ink space-y-1">
                  {steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
                <div className="line pt-1">
                  {go && (
                    <>
                      <button
                        type="button"
                        className="action text-xs py-2"
                        onClick={() => go('shelters')}
                      >
                        <House size={15} />
                        Find nearest open shelter →
                      </button>
                      <button
                        type="button"
                        className="soft text-xs py-2"
                        onClick={() => go('map')}
                      >
                        <MapPin size={15} />
                        View danger zone on map →
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
            <small>
              Channels:{' '}
              {verified
                ? 'In-app warning · Push notification · SMS · Email queued'
                : 'In-app warning · Real-time push notification'}
            </small>
            <div className="line">
              {data.me.role === 'civilian' ? (
                !a.seen ? (
                  <button
                    className="soft"
                    disabled={busy}
                    onClick={() => run(() => change('read', { id: a.id }), 'Marked as read')}
                  >
                    <Check size={16} />
                    Mark as read
                  </button>
                ) : (
                  <small>Read</small>
                )
              ) : (
                <button className="link" onClick={() => open(a.incident)}>
                  View incident · {a.recipients} recipients
                </button>
              )}
            </div>
            <details>
              <summary className="link mb-3">Public timeline</summary>
              <Timeline data={data} id={a.incident} />
            </details>
          </article>
        )
      })}
    </div>
  )
}

export function Teams({ data, run, busy, open }) {
  const isDept = data.me.role === 'department'
  const myDept = data.me.department
  const visibleTeams = isDept
    ? data.teams.filter((t) => t.department === myDept)
    : data.teams

  return (
    <div className="stack">
      {isDept && myDept && (
        <form
          className="panel pad stack"
          onSubmit={(e) => {
            e.preventDefault()
            const f = e.currentTarget
            run(
              () => change('team', { ...values(f), department: myDept }),
              'Response team added to ' + myDept,
              () => f.reset(),
            )
          }}
        >
           <h2>Add {myDept} response team</h2>
          <label className="max-w-md">
            Team name
            <input
              name="name"
              minLength={2}
              maxLength={80}
              placeholder="e.g. Colombo Unit 1"
              required
            />
          </label>
          <p className="quiet">
            New teams are automatically registered under <b>{myDept}</b> and can only be dispatched
            from this department portal.
          </p>
          <button className="action justify-self-start" disabled={busy}>
            Add team
          </button>
        </form>
      )}
      <section className="panel divide-y divide-edge">
        <h2 className="pad">
          {isDept ? `${myDept} teams` : 'All department response teams (read-only)'}
        </h2>
        {!visibleTeams.length && <Empty>No teams registered.</Empty>}
        {visibleTeams.map((t) => {
          const a = data.assignments.find((x) => x.team === t.id && activeAssignment(x))
          return (
            <div key={t.id} className="line p-4">
              <div className="mr-auto">
                <h3>{t.name}</h3>
                <small>{t.department}</small>
              </div>
              <Badge value={a ? a.status : t.availability || 'available'} />
              {a && (
                <button className="link" onClick={() => open(a.incident)}>
                  View assignment
                </button>
              )}
            </div>
          )
        })}
      </section>
      <p className="quiet">
        {isDept
          ? `Assign available ${myDept} teams from any incident forwarded to your department.`
          : 'Response teams are registered and dispatched exclusively from their respective Department Portal.'}
      </p>
    </div>
  )
}

function ShelterForm({ current, run, busy, close }) {
  const [point, pick] = useState(
    current.id ? { lat: current.lat, lng: current.lng, label: current.label, source: 'map' } : null,
  )
  const [route, setRoute] = useState(current.route || [])
  const [waypoint, chooseWaypoint] = useState(null)
  function save(e) {
    e.preventDefault()
    const fields = values(e.currentTarget)
    if (Number(fields.occupied) > Number(fields.capacity))
      return e.currentTarget.elements.occupied.reportValidity()
    run(
      () =>
        change('shelter', {
          ...fields,
          ...point,
          id: current.id,
          revision: current.revision,
          route,
          open: !!fields.open,
        }),
      'Facility saved',
      close,
    )
  }
  const [capacity, setCapacity] = useState(current.capacity || '')
  return (
    <form className="panel pad stack max-w-3xl" onSubmit={save}>
      <h2>{current.id ? 'Edit facility' : 'Add facility'}</h2>
      <Select
        name="kind"
        title="Facility type"
        items={['Shelter', 'Hospital']}
        value={current.kind || 'Shelter'}
      />
      <label>
        Name
        <input name="name" required minLength={2} maxLength={100} defaultValue={current.name} />
      </label>
      <div className="pair">
        <label>
          Capacity
          <input
            type="number"
            name="capacity"
            required
            min="1"
            max="1000000"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
          />
        </label>
        <label>
          Occupied
          <input
            type="number"
            name="occupied"
            required
            min="0"
            max={capacity || 1000000}
            defaultValue={current.occupied ?? 0}
          />
        </label>
      </div>
      <label className="tick">
        <input name="open" type="checkbox" defaultChecked={current.open ?? true} />
        Open
      </label>
      <Picker title="Facility entrance" point={point} onChange={pick} />
      <div className="stack">
        <h3>Illustrative route (optional)</h3>
        <p className="quiet">
          Enter route waypoints in order, starting at the assembly point. The final stop is the
          entrance above. These points are visible on the map. Use fictional locations only.
        </p>
        <ol className="list-decimal pl-5">
          {route.map((p, index) => (
            <li key={index}>
              {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
            </li>
          ))}
        </ol>
        <div className="line">
          <button
            type="button"
            className="soft"
            disabled={route.length === 0}
            onClick={() => setRoute(route.slice(0, -1))}
          >
            Undo last point
          </button>
          <button
            type="button"
            className="soft"
            disabled={route.length >= 15}
            onClick={() => chooseWaypoint(waypoint === null ? {} : null)}
          >
            {waypoint === null ? 'Choose a waypoint' : 'Cancel waypoint'}
          </button>
        </div>
        {waypoint !== null && (
          <>
            <Picker
              title="Tap a route point"
              point={waypoint.lat == null ? null : waypoint}
              onChange={chooseWaypoint}
            />
            <button
              className="soft"
              type="button"
              disabled={waypoint.lat == null}
              onClick={() => {
                setRoute([...route, { lat: waypoint.lat, lng: waypoint.lng }])
                chooseWaypoint(null)
              }}
            >
              Add this point
            </button>
          </>
        )}
      </div>
      <div className="line">
        <button className="action" disabled={busy || !point || waypoint !== null}>
          Save facility
        </button>
        <button className="soft" onClick={close} type="button">
          Cancel
        </button>
      </div>
    </form>
  )
}
export function Shelters({ data, run, busy, go }) {
  const [kind, setKind] = useState('')
  const [editing, edit] = useState(null),
    [count, setCount] = useState(1)
  const can = data.me.role === 'authority'
  if (editing)
    return <ShelterForm current={editing} run={run} busy={busy} close={() => edit(null)} />
  const list = data.shelters
    .filter((s) => !kind || s.kind === kind)
    .map((s) => ({ ...s, km: data.place ? distance(s, data.place) : null }))
    .filter((s) => data.me.role !== 'civilian' || s.capacity - s.occupied >= count)
    .sort((a, b) => a.km - b.km)
  return (
    <div className="stack">
      {can && (
        <button className="action justify-self-start" onClick={() => edit({})}>
          <Plus size={16} />
          Add facility
        </button>
      )}
      <label className="max-w-sm">
        Show facilities
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">All facilities</option>
          <option value="Shelter">Shelters</option>
          <option value="Hospital">Hospitals</option>
        </select>
      </label>
      {data.me.role === 'civilian' && (
        <div className="panel pad stack">
          <label className="max-w-44">
            Spaces needed
            <input type="number" min={1} value={count} onChange={(e) => setCount(e.target.value)} />
          </label>
          {data.place ? (
            <p className="quiet">
              Straight-line distance from {data.place.label}. Check local guidance for safe routes.
            </p>
          ) : (
            <button className="link justify-self-start" onClick={() => go('location')}>
              Save your location to sort by distance →
            </button>
          )}
        </div>
      )}
      {!list.length && <Empty>No matching facilities.</Empty>}
      <div className="grid md:grid-cols-2 gap-4">
        {list.map((s) => (
          <section key={s.id} className="panel pad stack">
            <div className="line justify-between">
              <h2>
                {s.name} · {s.kind}
              </h2>
              <Badge value={s.open ? 'open' : 'closed'} />
            </div>
            <p className="quiet">
              {s.label} {s.km != null && ' · ' + s.km.toFixed(1) + ' km'}
            </p>
            <b>
              {s.capacity - s.occupied} spaces free of {s.capacity}
            </b>
            <progress className="w-full accent-sea" value={s.occupied} max={s.capacity} />
            <div className="line justify-between">
              <a
                className="link line"
                target="_blank"
                rel="noreferrer"
                href={
                  'https://www.openstreetmap.org/?mlat=' +
                  s.lat +
                  '&mlon=' +
                  s.lng +
                  '#map=16/' +
                  s.lat +
                  '/' +
                  s.lng
                }
              >
                <MapPin size={16} />
                View on map ↗
              </a>
              {s.open && s.route?.length > 0 && (
                <button className="link" onClick={() => go('map')}>
                  Routes on incident map
                </button>
              )}
              {can && (
                <button className="soft" onClick={() => edit(s)}>
                  Edit
                </button>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function AccountForm({ person, teams, busy, run }) {
  const [role, setRole] = useState(person.role)
  return (
    <form
      className="stack pt-4"
      onSubmit={(e) => {
        e.preventDefault()
        const f = e.currentTarget
        const d = values(f)
        run(
          () =>
            change('account', {
              id: person.id,
              role,
              department: role === 'department' ? d.department : null,
              team: role === 'responder' ? d.team : null,
              enabled: !!d.enabled,
              message: d.message,
            }),
          'Account updated',
          () => {
            f.closest('details')?.removeAttribute('open')
            f.reset()
          },
        )
      }}
    >
      <label>
        Role
        <select required name="role" value={role} onChange={(e) => setRole(e.target.value)}>
            {['civilian', 'authority', 'department', 'responder'].map((r) => (
            <option key={r} value={r}>
              {readable(r)}
            </option>
          ))}
        </select>
      </label>
      {role === 'department' && (
        <label>
          Assigned Department Portal
          <select required name="department" defaultValue={person.department || ''}>
            <option disabled value="">
              Select one of the 5 departments…
            </option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
      )}
      {role === 'responder' && (
        <label>
          Assigned response team
          <select required name="team" defaultValue={person.team || ''}>
            <option disabled value="">
              Select a verified response team…
            </option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.department}
              </option>
        ))}
          </select>
        </label>
        )}
      {role === 'responder' && !teams.length && (
        <p className="quiet text-amber-800">
          No response teams registered yet. A Department Officer must add a team under Dispatch
          first.
        </p>
      )}
      <label className="tick">
        <input type="checkbox" name="enabled" defaultChecked={person.enabled} />
        Allow access
      </label>
      <label>
        Reason for change
        <input name="message" required maxLength={250} />
      </label>
      <button
        className="action justify-self-start"
        disabled={busy || (role === 'responder' && !teams.length)}
      >
        Update access
      </button>
    </form>
  )
}

export function People({ data, busy, run }) {
  const [query, filter] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const counts = {
    civilian: data.people.filter((p) => p.role === 'civilian').length,
    authority: data.people.filter((p) => p.role === 'authority').length,
    department: data.people.filter((p) => p.role === 'department').length,
    responder: data.people.filter((p) => p.role === 'responder').length,
    admin: data.people.filter((p) => p.role === 'admin').length,
    suspended: data.people.filter((p) => !p.enabled).length,
  }

  const visible = data.people.filter((p) => {
    if (roleFilter && p.role !== roleFilter) return false
    if (statusFilter === 'active' && !p.enabled) return false
    if (statusFilter === 'suspended' && p.enabled) return false
    return (p.name + ' ' + p.email + ' ' + (p.department || ''))
      .toLowerCase()
      .includes(query.toLowerCase())
  })

  return (
    <div className="stack">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          ['Civilians', counts.civilian, 'civilian'],
          ['Authorities', counts.authority, 'authority'],
          ['Departments', counts.department, 'department'],
          ['Responders', counts.responder, 'responder'],
          ['Admins', counts.admin, 'admin'],
          ['Suspended', counts.suspended, 'suspended'],
        ].map(([label, n, key]) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              if (key === 'suspended') {
                setRoleFilter('')
                setStatusFilter((s) => (s === 'suspended' ? '' : 'suspended'))
              } else {
                setStatusFilter('')
                setRoleFilter((r) => (r === key ? '' : key))
              }
            }}
            className={
              'panel p-3.5 text-left stack gap-0.5 hover:bg-slate-50 ' +
              (roleFilter === key || (key === 'suspended' && statusFilter === 'suspended')
                ? 'border-sea bg-teal-50/40'
                : '')
            }
          >
            <small>{label}</small>
            <b className="text-xl">{n}</b>
          </button>
        ))}
      </div>

      <div className="panel pad grid sm:grid-cols-3 gap-3">
        <input
          type="search"
          aria-label="Search users"
          placeholder="Search by name, email or department"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
        >
          <option value="">All roles</option>
          {['civilian', 'authority', 'department', 'responder', 'admin'].map((r) => (
            <option key={r} value={r}>
              {readable(r)}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by account status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      {!visible.length && (
        <div className="panel">
          <Empty>No matching user accounts.</Empty>
        </div>
      )}

      {visible.map((p) => {
        const team = p.team ? data.teams.find((t) => t.id === p.team) : null
        return (
          <article
            key={p.id + p.role + p.enabled + (p.team || '') + (p.department || '')}
            className="panel pad stack"
          >
            <div className="line">
              <span className="mr-auto">
                <h3>{p.name}</h3>
                <span className="quiet break-all">{p.email}</span>
                {p.department && <p className="quiet">Department Portal: {p.department}</p>}
                {team && (
                  <p className="quiet">
                    Team: {team.name} · {team.department}
                  </p>
                )}
              </span>
              <Badge value={p.role} />
              <Badge value={p.enabled ? 'active' : 'suspended'} />
            </div>
            {p.role !== 'admin' && (
              <details>
                <summary className="link">Manage access</summary>
                <AccountForm person={p} teams={data.teams} busy={busy} run={run} />
              </details>
            )}
          </article>
        )
      })}
    </div>
  )
}

function csvSafe(v) {
  const s = String(v ?? '')
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

export function Audit({ data }) {
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('')

  const peopleById = new Map(data.people.map((p) => [p.id, p]))
  const actions = [...new Set(data.logs.map((l) => l.action).filter(Boolean))].sort()

  const rows = data.logs.filter((l) => {
    if (action && l.action !== action) return false
    if (!query.trim()) return true
    const actor = peopleById.get(l.actor)
    return [actor?.name, actor?.email, actor?.role, l.action, l.reason, l.target]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  })

  function exportCsv() {
    const header = ['id', 'created', 'actor_name', 'actor_role', 'action', 'reason', 'target']
    const lines = [
      header.join(','),
      ...rows.map((l) => {
        const actor = peopleById.get(l.actor)
        return [
          l.id,
          l.created,
          actor?.name || l.actor,
          actor?.role || '',
          l.action,
          l.reason || '',
          l.target || '',
        ]
          .map(csvSafe)
          .join(',')
      }),
    ]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
    )
    a.download = `DMEAS-audit-log-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="stack">
      <div className="panel pad flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Search activity logs"
          placeholder="Search actor, action, reason or record ID"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="flex-1 min-w-52"
        />
        <select
          aria-label="Filter by action"
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="w-auto min-w-44"
        >
          <option value="">All actions ({data.logs.length})</option>
          {actions.map((a) => (
            <option key={a} value={a}>
              {readable(a)}
            </option>
          ))}
        </select>
        <button type="button" className="action" onClick={exportCsv} disabled={!rows.length}>
          <Download size={16} />
          Export audit CSV
        </button>
      </div>

      <div className="panel divide-y divide-edge">
        {!rows.length && <Empty>No recorded actions match your filters.</Empty>}
        {rows.map((l) => {
          const actor = peopleById.get(l.actor)
          return (
            <div key={l.id} className="p-4 stack gap-1">
              <div className="line">
                <b>{actor?.name || 'System user'}</b>
                {actor?.role && <Badge value={actor.role} />}
                <Badge value={l.action} />
                <small>{when(l.created)}</small>
              </div>
              {l.reason && <p className="break-words quiet">{l.reason}</p>}
              <small className="break-all">Record {l.target}</small>
            </div>
          )
        })}
      </div>
    </div>
  )
}
