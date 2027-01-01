import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  House,
  LocateFixed,
  MapPin,
  Radio,
  ShieldAlert,
  ChevronRight,
} from 'lucide-react'
import {
  AVAILABILITY_OPTIONS,
  NEXT_STEP,
  RESPONSE_STEPS,
  activeAssignment,
  change,
  readable,
  values,
  when,
} from './api'
import { IncidentMap, Picker } from './Geo'
import { Badge, Empty } from './ui'

const ACTION_LABEL = {
  accepted: 'Accept assignment',
  en_route: 'Mark en route',
  on_scene: 'Mark arrived on scene',
  in_progress: 'Start response in progress',
  completed: 'Submit completion & finish',
}

export function ProgressSteps({ status }) {
  const idx = RESPONSE_STEPS.indexOf(status)
  return (
    <ol className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
      {RESPONSE_STEPS.map((step, i) => {
        const done = idx >= i
        const current = idx === i
        return (
          <li
            key={step}
            className={
              'rounded-lg border px-2.5 py-2 font-medium ' +
              (current
                ? 'border-sea bg-teal-50 text-ink font-semibold'
                : done
                  ? 'border-teal-200 bg-teal-50/50 text-teal-900'
                  : 'border-edge bg-slate-50 text-slate-500')
            }
          >
            {i + 1}. {readable(step)}
          </li>
        )
      })}
    </ol>
  )
}

export function AssignmentControls({ assignment, incidentId, canCancel = false, run, busy }) {
  const [point, pick] = useState(null)
  const [tracking, setTracking] = useState(false)
  const [gpsStatus, setGpsStatus] = useState('')
  const lastSentRef = useRef(0)
  const next = NEXT_STEP[assignment.status]
  const isActive = activeAssignment(assignment)

  useEffect(() => {
    if (!tracking || !isActive || !navigator.geolocation) return
    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now()
        if (now - lastSentRef.current < 20000) return
        lastSentRef.current = now
        try {
          await change('position', {
            id: incidentId,
            assignment: assignment.id,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          })
          setGpsStatus(
            `Live GPS shared (±${Math.round(pos.coords.accuracy)} m) at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`,
          )
        } catch (err) {
          setGpsStatus(err.message || 'Could not update GPS position')
        }
      },
      () => {
        setGpsStatus('GPS permission denied or signal unavailable.')
        setTracking(false)
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 },
    )
    return () => navigator.geolocation.clearWatch(watchId)
  }, [tracking, isActive, incidentId, assignment.id])

  if (!isActive) return null

  function shareCurrentGps() {
    if (!navigator.geolocation) {
      setGpsStatus('GPS is not supported on this device.')
      return
    }
    setGpsStatus('Getting live GPS coordinates…')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng, accuracy } = pos.coords
        run(
          () => change('position', { id: incidentId, assignment: assignment.id, lat, lng }),
          `Live GPS position shared (±${Math.round(accuracy)} m)`,
          () => setGpsStatus(`Last shared ±${Math.round(accuracy)} m`),
        )
      },
      () => setGpsStatus('GPS unavailable. Allow location permission or pin manually below.'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }

  return (
    <div className="stack gap-3">
      <ProgressSteps status={assignment.status} />

      {next === 'completed' ? (
        <form
          className="stack gap-3 rounded-xl bg-paper p-3"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            const { message } = values(form)
            run(
              () =>
                change('progress', {
                  id: incidentId,
                  assignment: assignment.id,
                  stage: 'completed',
                  message,
                }),
              'Response marked completed',
              () => {
                setTracking(false)
                form.reset()
              },
            )
          }}
        >
          <label>
            Completion notes
            <textarea
              name="message"
              required
              maxLength={1000}
              placeholder="Summarize actions taken, people assisted, hazards cleared, or follow-up needed…"
            />
          </label>
          <div className="line">
            <button className="action" disabled={busy}>
              {ACTION_LABEL.completed}
            </button>
            {canCancel && (
              <button
                type="button"
                className="soft"
                disabled={busy}
                onClick={() =>
                  run(
                    () =>
                      change('progress', {
                        id: incidentId,
                        assignment: assignment.id,
                        stage: 'cancelled',
                      }),
                    'Dispatch cancelled',
                  )
                }
              >
                Cancel dispatch
              </button>
            )}
          </div>
        </form>
      ) : (
        <div className="line">
          {next && (
            <button
              type="button"
              className="action"
              disabled={busy}
              onClick={() =>
                run(
                  () =>
                    change('progress', {
                      id: incidentId,
                      assignment: assignment.id,
                      stage: next,
                    }),
                  readable(next),
                )
              }
            >
              {ACTION_LABEL[next] || readable(next)}
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              className="soft"
              disabled={busy}
              onClick={() =>
                run(
                  () =>
                    change('progress', {
                      id: incidentId,
                      assignment: assignment.id,
                      stage: 'cancelled',
                    }),
                  'Dispatch cancelled',
                )
              }
            >
              Cancel dispatch
            </button>
          )}
        </div>
      )}

      <div className="rounded-xl border border-edge bg-slate-50 p-3 stack gap-2">
        <div className="line">
          <button
            type="button"
            className={tracking ? 'action bg-rose-700 hover:bg-rose-800' : 'soft'}
            disabled={busy}
            onClick={() => {
              if (!tracking) {
                if (!navigator.geolocation) {
                  setGpsStatus('GPS is not supported on this device.')
                  return
                }
                lastSentRef.current = 0
                setGpsStatus('Starting live GPS tracking…')
              } else {
                setGpsStatus('Live GPS tracking stopped.')
              }
              setTracking((t) => !t)
            }}
          >
            <Radio size={15} />
            {tracking ? 'Stop live GPS tracking' : 'Start live GPS tracking'}
          </button>
          <button type="button" className="soft" disabled={busy} onClick={shareCurrentGps}>
            <LocateFixed size={15} />
            Share GPS now
          </button>
        </div>
        {(gpsStatus || assignment.updated) && (
          <small>
            {gpsStatus ||
              (assignment.lat != null
                ? `Last unit GPS recorded ${when(assignment.updated)}`
                : 'Share live GPS so Authorities can track your unit on the map.')}
          </small>
        )}
      </div>

      <details>
        <summary className="link">Update team position manually on map</summary>
        <form
          className="mt-3 stack"
          onSubmit={(e) => {
            e.preventDefault()
            run(
              () =>
                change('position', {
                  id: incidentId,
                  assignment: assignment.id,
                  ...point,
                }),
              'Team position updated',
              () => pick(null),
            )
          }}
        >
          <Picker point={point} onChange={pick} title="Current team position" />
          <button className="action justify-self-start" disabled={!point || busy}>
            Save team position
          </button>
        </form>
      </details>
    </div>
  )
}

function AvailabilityCard({ team, hasActive, run, busy }) {
  return (
    <section className="panel pad stack gap-3">
      <div className="line justify-between">
        <div>
          <small>Assigned response team</small>
          <h2>{team.name}</h2>
          <p className="quiet">{team.department}</p>
        </div>
        <Badge value={team.availability || 'available'} />
      </div>
      <div className="line">
        {AVAILABILITY_OPTIONS.map((status) => {
          const current = (team.availability || 'available') === status
          const blocked = status === 'off_duty' && hasActive
          return (
            <button
              key={status}
              type="button"
              disabled={busy || current || blocked}
              className={current ? 'action' : 'soft'}
              onClick={() =>
                run(
                  () => change('team_availability', { availability: status }),
                  'Team availability set to ' + readable(status),
                )
              }
            >
              {readable(status)}
            </button>
          )
        })}
      </div>
      {hasActive && (
        <small>Complete your active assignment before switching the team to Off duty.</small>
      )}
    </section>
  )
}

export function ResponderHome({ data, go, open, run, busy }) {
  const myTeam = data.teams.find((t) => t.id === data.me.team)
  const myAssignments = data.assignments.filter((a) => a.team === data.me.team)
  const active = myAssignments.filter(activeAssignment)
  const history = myAssignments.filter((a) => !activeAssignment(a))

  if (!myTeam) {
    return (
      <section className="panel pad stack">
        <h2>No response team linked</h2>
        <p className="quiet">
          Your account has the Emergency Responder role, but a System Administrator still needs to
          assign you to a verified response team under Users.
        </p>
      </section>
    )
  }

  const stats = [
    ['Active assignments', active.length, ShieldAlert, 'bg-amber-50 text-amber-800'],
    ['Total assigned', myAssignments.length, ClipboardList, 'bg-sky-50 text-sky-800'],
    [
      'Completed',
      history.filter((a) => a.status === 'completed').length,
      CheckCircle2,
      'bg-teal-50 text-teal-800',
    ],
    [
      'Open shelters',
      data.shelters.filter((s) => s.kind === 'Shelter' && s.open && s.capacity > s.occupied).length,
      House,
      'bg-slate-100 text-slate-700',
    ],
  ]

    return (
        <div className="stack gap-5">
      <AvailabilityCard team={myTeam} hasActive={active.length > 0} run={run} busy={busy} />

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {stats.map(([label, count, Icon, tone]) => (
          <div className="panel p-4 sm:p-5 flex flex-col gap-2" key={label}>
            <div className="line justify-between">
              <span className="font-medium text-slate-600">{label}</span>
              <span className={'p-2 rounded-lg hidden sm:inline ' + tone}>
                <Icon size={18} />
              </span>
            </div>
            <div className="text-3xl font-bold tracking-tight">{count}</div>
          </div>
        ))}
      </div>

      {active.map((a) => {
        const incident = data.reports.find((r) => r.id === a.incident)
        if (!incident) return null
        return (
          <section key={a.id} className="panel pad stack border-2 border-sea">
            <div className="line justify-between">
              <div className="line">
                <Activity size={18} className="text-sea" />
                <h2>
                  Active assignment · #{incident.number} {incident.title}
                </h2>
              </div>
              <div className="line">
                <Badge value={incident.severity} />
                <Badge value={a.status} />
              </div>
            </div>
            <p className="quiet">
              {incident.category} · {incident.label} · {incident.district} · Assigned{' '}
              {when(a.created)}
            </p>
            <AssignmentControls assignment={a} incidentId={incident.id} run={run} busy={busy} />
            <div className="line">
              <button className="soft" onClick={() => open(incident.id)}>
                Open incident, evidence & authority chat →
              </button>
              <a
                className="link line"
                target="_blank"
                rel="noreferrer"
                href={`https://www.openstreetmap.org/?mlat=${incident.lat}&mlon=${incident.lng}#map=16/${incident.lat}/${incident.lng}`}
              >
                <MapPin size={16} />
                View on map ↗
              </a>
            </div>
          </section>
        )
      })}

      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <section className="panel p-4 stack">
          <div className="line justify-between">
            <h2>Assigned area map</h2>
            <button className="link" onClick={() => go('map')}>
              Open map ↗
            </button>
          </div>
          <IncidentMap data={data} />
        </section>

         <section className="panel overflow-hidden">
          <div className="line justify-between p-4">
            <h2>Previous assignments</h2>
            <button className="link" onClick={() => go('assignments')}>
              View all
            </button>
          </div>
          {history.length ? (
            <div className="divide-y divide-edge">
              {history.slice(0, 4).map((a) => {
                const incident = data.reports.find((r) => r.id === a.incident)
                return (
                  <button
                    key={a.id}
                    onClick={() => incident && open(incident.id)}
                    className="flex flex-wrap gap-3 w-full p-4 items-center text-left hover:bg-slate-50"
                  >
                    <div className="min-w-40 flex-1 break-words">
                      <small>{when(a.completed_at || a.updated || a.created)}</small>
                      <h3 className="my-1">{incident ? incident.title : 'Incident'}</h3>
                      {a.completion_notes && <p className="quiet">{a.completion_notes}</p>}
                    </div>
                    <Badge value={a.status} />
                    <ChevronRight size={17} />
                  </button>
                )
              })}
              </div>
          ) : (
            <Empty>No completed assignments yet.</Empty>
          )}
        </section>
      </div>
    </div>
  )
}

export function ResponderAssignments({ data, open, run, busy }) {
  const myTeam = data.teams.find((t) => t.id === data.me.team)
  const myAssignments = data.assignments.filter((a) => a.team === data.me.team)
  const active = myAssignments.filter(activeAssignment)
  const previous = myAssignments.filter((a) => !activeAssignment(a))

  if (!myTeam) {
    return (
      <section className="panel pad stack">
        <h2>No response team linked</h2>
        <p className="quiet">Ask the System Administrator to link your account to a team.</p>
      </section>
    )
  }

  return (
    <div className="stack gap-5">
      <AvailabilityCard team={myTeam} hasActive={active.length > 0} run={run} busy={busy} />

        <section className="stack">
        <h2>Active assignments ({active.length})</h2>
        {!active.length && (
          <div className="panel">
            <Empty>No active assignment right now. You are ready for dispatch.</Empty>
          </div>
        )}
        {active.map((a) => {
          const incident = data.reports.find((r) => r.id === a.incident)
          if (!incident) return null
          return (
            <article key={a.id} className="panel pad stack">
              <div className="line justify-between">
                <div>
                  <small>
                    #{incident.number} · {incident.category} · Assigned {when(a.created)}
                  </small>
                  <h3>{incident.title}</h3>
                </div>
                <div className="line">
                  <Badge value={incident.severity} />
                  <Badge value={a.status} />
                </div>
              </div>
              <p className="quiet">
                {incident.label} · {incident.district}
              </p>
              <p className="whitespace-pre-wrap">{incident.description}</p>
              <AssignmentControls assignment={a} incidentId={incident.id} run={run} busy={busy} />
              <div className="line">
                <button className="soft" onClick={() => open(incident.id)}>
                  View evidence, timeline & authority chat →
                </button>
              </div>
            </article>
          )
        })}
      </section>

      <section className="panel overflow-hidden">
        <div className="pad border-b border-edge">
          <h2>Previous assignments ({previous.length})</h2>
        </div>
        {previous.length ? (
          <div className="divide-y divide-edge">
            {previous.map((a) => {
              const incident = data.reports.find((r) => r.id === a.incident)
              return (
                <div key={a.id} className="p-4 stack gap-2">
                  <div className="line justify-between">
                    <div>
                        <small>
                        {incident ? `#${incident.number} · ${incident.category} · ` : ''}
                        Assigned {when(a.created)}
                        {a.completed_at ? ` · Finished ${when(a.completed_at)}` : ''}
                      </small>
                      <h3>{incident ? incident.title : 'Assigned incident'}</h3>
                      {incident && (
                        <p className="quiet">
                          {incident.label} · {incident.district}
                        </p>
                      )}
                    </div>
                    <Badge value={a.status} />
                  </div>
                  {a.completion_notes && (
                    <div className="rounded-xl bg-paper p-3 text-sm">
                      <b>Completion notes:</b> {a.completion_notes}
                    </div>
                  )}
                  {incident && (
                    <button
                      className="link justify-self-start"
                      onClick={() => open(incident.id)}
                    >
                      Open incident details →
                    </button>
                  )}
                  </div>
              )
            })}
          </div>
        ) : (
          <Empty>No previous assignments yet.</Empty>
        )}
      </section>
    </div>
  )
}
       