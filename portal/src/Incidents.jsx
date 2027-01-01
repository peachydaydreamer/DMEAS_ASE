import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, Paperclip, X } from 'lucide-react'
import { Picker } from './Geo'
import { Badge, Empty, Select, Timeline } from './ui'
import {
  DEPARTMENTS,
  DISTRICTS,
  PRIMARY_DEPARTMENT,
  attachment,
  change,
  submitReport,
  readable,
  when,
  values,
  activeAssignment,
} from './api'
import { AssignmentControls } from './Responder'

const categories = [
  'Flood',
  'Fire',
  'Medical',
  'Landslide',
  'Road accident',
  'Storm',
  'Infrastructure',
  'Tsunami',
  'Earthquake',
  'Other',
]
const levels = ['low', 'medium', 'high', 'critical']
const transitions = {
  verified: ['under_investigation', 'area_evacuated', 'under_control'],
  under_investigation: ['area_evacuated', 'under_control'],
  area_evacuated: ['under_control'],
  under_control: ['resolved'],
}

export function NewReport({ data, run, go, busy }) {
  const [point, pick] = useState(null)
  const [gpsAccuracy, setGpsAccuracy] = useState(null)
  const [mediaFile, setMediaFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const fileInputRef = useRef(null)

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        setGpsAccuracy(Math.round(p.coords.accuracy))
        pick(
          (old) =>
            old || {
              lat: p.coords.latitude,
              lng: p.coords.longitude,
              source: 'gps',
              label: 'Current location',
            },
        )
      },
      () => {},
      { timeout: 10000, enableHighAccuracy: true },
    )
  }, [])

  useEffect(() => {
    if (!mediaFile) return
    const url = URL.createObjectURL(mediaFile)
    const id = setTimeout(() => setPreviewUrl(url), 0)
    return () => {
      clearTimeout(id)
      URL.revokeObjectURL(url)
    }
  }, [mediaFile])

  function clearFile() {
    setMediaFile(null)
    setPreviewUrl('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function save(e) {
    e.preventDefault()
    const { file: _ignored, ...details } = values(e.currentTarget)
    void _ignored
    run(
      () =>
        submitReport(
          data.me.id,
          { ...details, title: `${readable(details.category)} in ${details.district}`, ...point },
          mediaFile,
        ),
      'Report sent for review',
      () => go('reports'),
    )
  }

  return (
    <form onSubmit={save} className="grid xl:grid-cols-2 gap-5 items-start">
      <section className="stack panel pad">
        <h2>Incident details</h2>
        
        <div className="pair">
          <Select name="category" title="Disaster type" items={categories} />
          <Select name="severity" title="Severity level" items={levels} />
        </div>
        <label>
          Short description of what happened
          <textarea
            name="description"
            required
            minLength={5}
            maxLength={2500}
            rows={5}
            placeholder="Describe the hazard, affected roads/buildings, number of people in danger, or immediate needs…"
          />
        </label>
        <label>
          <span className="line">
            <Paperclip size={16} />
            Photo or video evidence (optional)
          </span>
          <input
            ref={fileInputRef}
            type="file"
            name="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            onChange={(e) => {
              const f = e.target.files?.[0] || null
              setMediaFile(f)
              if (!f) setPreviewUrl('')
            }}
          />
        </label>
        {mediaFile && previewUrl && (
          <div className="rounded-xl border border-edge bg-slate-50 p-3 stack gap-2">
            <div className="line justify-between text-xs">
              <span className="truncate font-semibold">
                {mediaFile.name} ({(mediaFile.size / 1048576).toFixed(2)} MB)
              </span>
              <button
                type="button"
                onClick={clearFile}
                className="soft text-xs py-1 px-2 min-h-8"
              >
                <X size={14} />
                Remove
              </button>
            </div>
            {mediaFile.type.startsWith('video/') ? (
              <video
              src={previewUrl}
                controls
                className="rounded-lg max-h-56 w-full bg-black"
              />
            ) : (
              <img
                src={previewUrl}
                alt="Selected incident evidence preview"
                className="rounded-lg max-h-56 object-contain bg-white border border-edge"
              />
            )}
          </div>
        )}
        <small>
          JPEG, PNG, WebP, MP4 or WebM up to 8 MB. Large photos are automatically compressed for
          faster mobile uploads.
        </small>
      </section>
      <section className="panel pad stack">
        <label>
          District (Sri Lanka)
          <select name="district" required defaultValue="">
            <option value="" disabled>
              Select district…
            </option>
            {DISTRICTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        {gpsAccuracy != null && point?.source === 'gps' && (
          <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            GPS location locked automatically (±{gpsAccuracy} m accuracy). Drag the pin to adjust
            if needed.
          </p>
        )}
        <Picker title="Where did it happen?" point={point} onChange={pick} />
        {data.place && (
          <button
            type="button"
            className="link text-left"
            onClick={() =>
              pick({
                lat: data.place.lat,
                lng: data.place.lng,
                label: data.place.label,
                source: 'map',
              })
            }
          >
            Use saved location · {data.place.label}
          </button>
        )}
        <p className="quiet">
          After submission, nearby users receive real-time alerts and reviewing officers can see
          your description, GPS pin, and evidence.
        </p>
        <div className="line">
          <button disabled={!point || busy} className="action">
            Submit report
          </button>
          <button className="soft" type="button" onClick={() => go('reports')}>
            Cancel
          </button>
        </div>
      </section>
    </form>
  )
}
export function ReportList({ items, open }) {
  return items.length ? (
    <div className="divide-y divide-edge">
      {items.map((i) => (
        <button
          onClick={() => open(i.id)}
          key={i.id}
          className="flex flex-wrap gap-3 w-full p-4 items-center text-left hover:bg-slate-50"
        >
          <div className="min-w-40 flex-1 break-words">
            <small>
              #{i.number} · {i.category} · {when(i.created)}
            </small>
            <h3 className="my-1">{i.title}</h3>
            <p className="quiet">
              {i.label} · {i.district}
            </p>
            <small>Queue · {i.department}</small>
          </div>
          <Badge value={i.severity} />
          <Badge value={i.stage} />
          <ChevronRight size={17} />
        </button>
      ))}
    </div>
  ) : (
    <Empty>No reports to show.</Empty>
  )
}

export function Reports({ data, open }) {
  const [q, setQ] = useState(''),
    [status, setStatus] = useState('')
  const [dept, queue] = useState('')
  const items = data.reports.filter(
    (i) =>
      (!status || i.stage === status) &&
      (!dept || (i.assigned_departments || []).includes(dept)) &&
      [i.title, i.category, i.label, i.district, i.number]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  return (
    <section className="panel overflow-hidden">
      <div className="pair p-4 bg-slate-50 border-b border-edge">
        <input
          type="search"
          placeholder="Search reports or places"
          aria-label="Search reports"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Filter by stage"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All stages</option>
          {[
            'pending',
            'verified',
            'rejected',
            'under_investigation',
            'area_evacuated',
            'under_control',
            'resolved',
          ].map((s) => (
            <option key={s} value={s}>
              {readable(s)}
            </option>
          ))}
        </select>
      </div>
      {['authority', 'admin'].includes(data.me.role) && (
        <div className="p-4 pt-0">
          <label>
            Forwarded department portal
            <select value={dept} onChange={(e) => queue(e.target.value)}>
              <option value="">All departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <ReportList items={items} open={open} />
    </section>
  )
}

function Media({ file }) {
  const [url, set] = useState(''),
    [error, fail] = useState('')
  async function show() {
    try {
      set(await attachment(file))
      fail('')
    } catch (e) {
      fail(e.message)
    }
  }
  return (
    <div className="stack">
      <button className="soft" onClick={show}>
        <Paperclip size={16} />
        {url ? 'Refresh' : 'View'} evidence
      </button>
      {error && <p role="alert">{error}</p>}
      {url &&
        (/\.(mp4|webm)$/i.test(file) ? (
          <video controls src={url} className="max-h-80" />
        ) : (
          <img alt="Submitted evidence" className="max-h-80 object-contain" src={url} />
        ))}
    </div>
  )
}
function ReviewForm({ incident, run, busy }) {
  const defaultDept = PRIMARY_DEPARTMENT[incident.category] || 'Disaster Management Centre'
  const [decision, setDecision] = useState('verified')
  const [selectedDepts, setSelectedDepts] = useState([defaultDept])

  function toggleDept(d) {
    setSelectedDepts((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    )
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const f = e.currentTarget
        const { message } = values(f)
        run(
          () =>
            change('review', {
              id: incident.id,
              stage: decision,
              message,
              departments: decision === 'verified' ? selectedDepts : [],
            }),
          decision === 'verified'
            ? 'Incident verified & forwarded to department(s)'
            : 'Incident rejected',
          () => f.reset(),
        )
      }}
      className="stack panel pad"
    >
      <h2>Review & forward report</h2>
      <label>
        Decision
        <select required value={decision} onChange={(e) => setDecision(e.target.value)}>
          <option value="verified">Verified — forward to department(s)</option>
          <option value="rejected">Rejected — false or duplicate report</option>
        </select>
      </label>

      {decision === 'verified' && (
        <fieldset className="stack gap-2">
          <legend className="font-medium text-sm">Forward to Department Portal(s)</legend>
          <small>
            Selected department portal(s) will receive this incident and dispatch their own response
            teams.
          </small>
          <div className="stack gap-1.5">
            {DEPARTMENTS.map((d) => (
              <label key={d} className="tick">
                <input
                  type="checkbox"
                  checked={selectedDepts.includes(d)}
                  onChange={() => toggleDept(d)}
                />
                <span>
                  {d}
                  {d === defaultDept ? ' (primary)' : ''}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label>
        Internal review reason
        <textarea name="message" maxLength={500} required />
      </label>
      <p className="quiet">
        Verifying confirms the incident, broadcasts a nearby alert within{' '}
        {{ critical: 20, high: 10, medium: 5, low: 2 }[incident.severity]} km, and sends it to the
        chosen department portal(s).
      </p>
      <button
        className="action"
        disabled={busy || (decision === 'verified' && selectedDepts.length === 0)}
      >
        Save decision
      </button>
    </form>
  )
}

export function Incident({ data, id, go, run, busy }) {
  const i = data.reports.find((r) => r.id === id)
  if (!i) return <Empty>Report unavailable.</Empty>

  const role = data.me.role
  const isAuthority = role === 'authority'
  const isDepartment = role === 'department'
  const isResponder = role === 'responder'
  const myDept = data.me.department

  const assignedDepts = Array.isArray(i.assigned_departments) ? i.assigned_departments : []
  const otherDepts = DEPARTMENTS.filter((d) => !assignedDepts.includes(d))

  const incidentAssignments = data.assignments.filter((x) => x.incident === id)
  const activeList = incidentAssignments.filter(activeAssignment)
  const finishedList = incidentAssignments.filter((x) => !activeAssignment(x))
  const myActive = isResponder ? activeList.find((x) => x.team === data.me.team) : null

  const myDeptAvailableTeams = isDepartment
    ? data.teams.filter(
        (t) =>
          t.enabled &&
          t.department === myDept &&
          (t.availability || 'available') === 'available' &&
          !data.assignments.some((x) => x.team === t.id && activeAssignment(x)),
      )
    : []

  const notices = data.alerts.filter((x) => x.incident === id && x.active)
  const messages = data.messages.filter((x) => x.incident === id)

  function send(op, params = {}, done) {
    return (e) => {
      e.preventDefault()
      const form = e.currentTarget
      run(
        () => change(op, { ...values(form), ...params, id }),
        'Saved',
        () => {
          form.reset()
          done?.()
        },
      )
    }
  }

  const next = transitions[i.stage]
  const canChat = (isAuthority || isDepartment || isResponder) && (next || messages.length > 0)

  return (
    <div className="stack">
      <button
        onClick={() => go(isResponder ? 'assignments' : 'reports')}
        className="line link justify-self-start"
      >
        <ArrowLeft size={16} />
        {isResponder ? 'My assignments' : 'All reports'}
      </button>
      <div className="grid xl:grid-cols-2 gap-5 items-start">
        <div className="stack">
          <section className="panel pad stack break-words">
            <div className="line">
              <small>
                #{i.number} · {i.category}
              </small>
              <Badge value={i.stage} />
              <Badge value={i.severity} />
            </div>
            <h2>{i.title}</h2>
            <p className="quiet">{i.district}</p>
            {assignedDepts.length > 0 && (
              <div className="line">
                <small className="font-semibold">Forwarded to:</small>
                {assignedDepts.map((d) => (
                  <span
                    key={d}
                    className="inline-block px-2.5 py-1 text-xs font-semibold rounded-md bg-sky-100 text-sky-900"
                  >
                    {d}
                  </span>
                ))}
              </div>
            )}
            <p className="whitespace-pre-wrap">{i.description}</p>
            <p className="quiet">
              {i.label} · {when(i.created)}
            </p>
            <a
              className="link"
              href={
                'https://www.openstreetmap.org/?mlat=' +
                i.lat +
                '&mlon=' +
                i.lng +
                '#map=16/' +
                i.lat +
                '/' +
                i.lng
              }
              target="_blank"
              rel="noreferrer"
            >
              View on OpenStreetMap ↗
            </a>
            {i.evidence && <Media file={i.evidence} />}
          </section>
          <section className="panel pad stack">
            <h2>Public timeline</h2>
            <Timeline data={data} id={id} />
          </section>
        </div>

        <div className="stack">
          {isAuthority && i.stage === 'pending' && (
            <ReviewForm incident={i} run={run} busy={busy} />
          )}

          {isResponder && myActive && next && (
            <section className="stack panel pad border-2 border-sea">
              <div className="line justify-between">
                <h2>Your team response</h2>
                <Badge value={myActive.status} />
              </div>
              <p className="quiet">
                {data.teams.find((t) => t.id === myActive.team)?.name} · Assigned{' '}
                {when(myActive.created)}
              </p>
              <AssignmentControls assignment={myActive} incidentId={id} run={run} busy={busy} />
            </section>
          )}

          {isDepartment && next && (
            <>
              <section className="stack panel pad border-2 border-sea">
                <h2>{myDept} — Team dispatch ({activeList.length} active)</h2>
                {activeList.map((a) => {
                  const team = data.teams.find((t) => t.id === a.team)
                  const isMyDeptTeam = team?.department === myDept
                  return (
                    <div key={a.id} className="stack gap-3 rounded-xl border border-edge p-3">
                      <div className="line justify-between">
                        <div>
                          <b>{team?.name || 'Response team'}</b>
                          {team?.department && <p className="quiet">{team.department}</p>}
                        </div>
                        <Badge value={a.status} />
                      </div>
                      {isMyDeptTeam ? (
                        <AssignmentControls
                          assignment={a}
                          incidentId={id}
                          canCancel
                          run={run}
                          busy={busy}
                        />
                      ) : (
                        <small>Co-assigned partner department team (managed by {team?.department}).</small>
                      )}
                    </div>
                  )
                })}

                {myDeptAvailableTeams.length ? (
                  <form className="stack pt-2 border-t border-edge" onSubmit={send('assign')}>
                    <label>
                      Assign a {myDept} team
                      <select name="team" required defaultValue="">
                        <option disabled value="">
                          Select available {myDept} team
                        </option>
                        {myDeptAvailableTeams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button disabled={busy} className="action justify-self-start">
                      Dispatch team
                    </button>
                  </form>
                ) : (
                  <button className="link text-left" onClick={() => go('teams')}>
                    No available {myDept} team right now. Add or manage teams →
                  </button>
                )}
              </section>

              {otherDepts.length > 0 && (
                <form className="panel pad stack" onSubmit={send('request_backup')}>
                  <h2>Request backup from another department</h2>
                  <p className="quiet">
                    Need multi-agency support? Request another department portal so they can assign
                    their own teams.
                  </p>
                  <label>
                    Department to request
                    <select name="department" required defaultValue="">
                      <option disabled value="">
                        Select department…
                      </option>
                      {otherDepts.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Reason / support needed
                    <input
                      name="message"
                      maxLength={300}
                      placeholder="e.g. Ambulance required for injured passengers"
                    />
                  </label>
                  <button className="soft justify-self-start" disabled={busy}>
                    Send backup request
                  </button>
                </form>
              )}
            </>
          )}

          {isAuthority && next && (
            <>
              <section className="stack panel pad">
                <h2>Forwarded departments & team status</h2>
                <p className="quiet">
                  Teams are registered and dispatched exclusively by their respective Department
                  Portal.
                </p>
                {activeList.length ? (
                  activeList.map((a) => {
                    const team = data.teams.find((t) => t.id === a.team)
                    return (
                      <div key={a.id} className="rounded-xl border border-edge p-3 line justify-between">
                        <div>
                          <b>{team?.name || 'Response team'}</b>
                          {team?.department && <p className="quiet">{team.department}</p>}
                        </div>
                        <Badge value={a.status} />
                      </div>
                    )
                  })
                ) : (
                  <p className="quiet">Awaiting team dispatch from forwarded department portal(s).</p>
                )}

                {otherDepts.length > 0 && (
                  <form
                    className="stack pt-3 border-t border-edge"
                    onSubmit={send('forward_department')}
                  >
                    <label>
                      Forward to an additional department
                      <select name="department" required defaultValue="">
                        <option disabled value="">
                          Select department portal…
                        </option>
                        {otherDepts.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Note for department (optional)
                      <input name="message" maxLength={300} placeholder="Additional guidance…" />
                    </label>
                    <button className="soft justify-self-start" disabled={busy}>
                      Forward incident
                    </button>
                  </form>
                )}
              </section>

              <section className="panel pad stack">
                <h2>Alerts in effect</h2>
                {!notices.length && <p className="quiet">No active alerts.</p>}
                {notices.map((n) => (
                  <div key={n.id} className="stack break-words">
                    <p>{n.body}</p>
                    <small>
                      {n.radius} km · {n.recipients} recipients · Ends {when(n.expires)}
                    </small>
                    <button
                      className="soft"
                      disabled={busy}
                      onClick={() =>
                        run(() => change('end_alert', { id, alert: n.id }), 'Alert ended')
                      }
                    >
                      End alert
                    </button>
                  </div>
                ))}
                <details>
                  <summary className="link">Issue a follow-up alert</summary>
                  <form className="stack mt-3" onSubmit={send('alert')}>
                    <label>
                      Alert message
                      <textarea name="message" required maxLength={500} />
                    </label>
                    <label>
                      Radius in km
                      <input
                        type="number"
                        min="1"
                        max="100"
                        required
                        defaultValue="5"
                        name="radius"
                      />
                    </label>
                    <button className="action" disabled={busy}>
                      Issue for one hour
                    </button>
                  </form>
                </details>
              </section>

              <form className="panel pad stack" onSubmit={send('stage')} key={i.stage}>
                <h2>Public update</h2>
                <Select name="stage" title="Next stage" items={next} />
                <label>
                  Public message
                  <textarea name="message" maxLength={500} required />
                </label>
                {i.stage === 'under_control' && (activeList.length > 0 || notices.length > 0) && (
                  <p className="quiet">
                    Complete all team assignments and end active alerts before resolving.
                  </p>
                )}
                <button disabled={busy} className="action">
                  Publish update
                </button>
              </form>
            </>
          )}

          {(isAuthority || isDepartment || isResponder || role === 'admin') &&
            finishedList.length > 0 && (
              <section className="panel pad stack">
                <h2>Completed & previous team responses</h2>
                {finishedList.map((a) => {
                  const team = data.teams.find((t) => t.id === a.team)
                  return (
                    <div key={a.id} className="rounded-xl bg-paper p-3 stack gap-1 break-words">
                      <div className="line justify-between">
                        <div>
                          <b>{team?.name || 'Response team'}</b>
                          {team?.department && <small className="block">{team.department}</small>}
                        </div>
                        <Badge value={a.status} />
                      </div>
                      <small>{when(a.completed_at || a.updated || a.created)}</small>
                      {a.completion_notes && <p className="quiet">{a.completion_notes}</p>}
                    </div>
                  )
                })}
              </section>
            )}

          {canChat && (
            <section className="panel pad stack">
              <h2>Inter-agency & responder chat</h2>
              {!messages.length && <p className="quiet">No coordination messages yet.</p>}
              {messages.map((m) => (
                <div key={m.id} className="rounded-xl bg-paper p-3 break-words">
                  <div className="line">
                    <b>{m.name}</b>
                    {m.role && <Badge value={m.role} />}
                    {m.department && <small>{m.department}</small>}
                    <small>{when(m.created)}</small>
                  </div>
                  <p className="mt-1">{m.body}</p>
                </div>
              ))}
              {next && (
                <form className="stack" onSubmit={send('message')}>
                  <label>
                    Coordination message
                    <textarea name="message" maxLength={1000} required />
                  </label>
                  <button className="action" disabled={busy}>
                    Send
                  </button>
                </form>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
