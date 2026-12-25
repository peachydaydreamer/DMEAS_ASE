import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, Paperclip } from 'lucide-react'
import { Picker } from './Geo'
import { Badge, Empty, Select, Timeline } from './ui'
import {
  RECOMMENDED_TEAMS,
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
  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (p) => pick((old) => old || { lat: p.coords.latitude, lng: p.coords.longitude, source: 'gps', label: 'Current location' }),
      () => {},
      { timeout: 10000 },
    )
  }, [])
  function save(e) {
    e.preventDefault()
    const { file, ...details } = values(e.currentTarget)
    run(
      () => submitReport(data.me.id, { ...details, title: `${readable(details.category)} in ${details.district}`, ...point }, file),
      'Report sent for review',
      () => go('reports'),
    )
  }
  return (
    <form onSubmit={save} className="grid xl:grid-cols-2 gap-5 items-start">
      <section className="stack panel pad">
        <h2>Incident details</h2>
        
        <div className="pair">
          <Select name="category" title="Category" items={categories} />
          <Select name="severity" title="Severity" items={levels} />
        </div>
        <label>
          What happened?
          <textarea name="description" required minLength={5} maxLength={2500} rows={5} />
        </label>
        <label>
          <span className="line">
            <Paperclip size={16} />
            Photo or video (optional)
          </span>
          <input
            type="file"
            name="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
          />
        </label>
        <small>
          JPEG, PNG, WebP, MP4 or WebM up to 8 MB. Visible to you and reviewing authorities.
        </small>
      </section>
      <section className="panel pad stack">
        <label>
          District
          <input
            name="district"
            required
            minLength={2}
            maxLength={80}
            placeholder="District where the incident occurred"
          />
        </label>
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
          After verification, nearby users can see the title, location and public timeline.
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
      (!dept || i.department === dept) &&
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
      {data.me.role !== 'civilian' && (
        <div className="p-4 pt-0">
          <label>
            Department queue
            <select value={dept} onChange={(e) => queue(e.target.value)}>
              <option value="">All departments</option>
              {[
                'Disaster management',
                'Medical',
                'Fire and rescue',
                'Police',
                'Local government',
              ].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <p className="quiet mt-2">
            Reports go to a queue by category. The shared authority desk can coordinate across
            departments.
          </p>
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
export function Incident({ data, id, go, run, busy }) {
  const i = data.reports.find((r) => r.id === id)
  if (!i) return <Empty>Report unavailable.</Empty>
  const can = data.me.role === 'authority'
  const isResponder = data.me.role === 'responder'
  const incidentAssignments = data.assignments.filter((x) => x.incident === id)
  const activeList = incidentAssignments.filter(activeAssignment)
  const finishedList = incidentAssignments.filter((x) => !activeAssignment(x))
  const myActive = isResponder ? activeList.find((x) => x.team === data.me.team) : null
  const recommended = RECOMMENDED_TEAMS[i.category] || []
  const teams = data.teams.filter(
    (t) =>
      t.enabled &&
      (t.availability || 'available') === 'available' &&
      !data.assignments.some((x) => x.team === t.id && activeAssignment(x)),
  )
  teams.sort(
    (x, y) =>
      Number(recommended.includes(y.department) || y.department === i.department) -
      Number(recommended.includes(x.department) || x.department === i.department),
  )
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
  const canChat = (can || isResponder) && (next || messages.length > 0)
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
            <p className="quiet">
              {i.district} · Routed to {i.department}
            </p>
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
          {can && i.stage === 'pending' && (
            <form onSubmit={send('review')} className="stack panel pad">
              <h2>Review report</h2>
              <Select title="Decision" name="stage" items={['verified', 'rejected']} />
              <label>
                Internal reason
                <textarea name="message" maxLength={500} required />
              </label>
              <p className="quiet">
                Verifying issues an in-app alert for one hour to opted-in civilians within{' '}
                {{ critical: 20, high: 10, medium: 5, low: 2 }[i.severity]} km.
              </p>
              <button className="action" disabled={busy}>
                Save decision
              </button>
            </form>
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

          {can && next && (
            <>
              <section className="stack panel pad">
                <h2>Team response ({activeList.length} active)</h2>
                {activeList.map((a) => {
                  const team = data.teams.find((t) => t.id === a.team)
                  return (
                    <div key={a.id} className="stack gap-3 rounded-xl border border-edge p-3">
                      <div className="line justify-between">
                        <div>
                          <b>{team?.name || 'Response team'}</b>
                          {team?.department && <p className="quiet">{team.department}</p>}
                        </div>
                        <Badge value={a.status} />
                      </div>
                      <AssignmentControls
                        assignment={a}
                        incidentId={id}
                        canCancel
                        run={run}
                        busy={busy}
                      />
                    </div>
                    )
                })}

                {teams.length ? (
                  <form className="stack pt-2 border-t border-edge" onSubmit={send('assign')}>
                    <label>
                      {activeList.length ? 'Assign an additional team' : 'Available teams'}
                      <select name="team" required defaultValue="">
                        <option disabled value="">
                          Select team
                        </option>
                        {teams.map((t) => {
                          const match =
                            recommended.includes(t.department) || t.department === i.department
                          return (
                            <option key={t.id} value={t.id}>
                              {t.name} · {t.department}
                              {match ? ' (recommended)' : ''}
                            </option>
                          )
                        })}
                      </select>
                    </label>
                    <button disabled={busy} className="action justify-self-start">
                      Dispatch team
                    </button>
                  </form>
                ) : (
                  <button className="link text-left" onClick={() => go('teams')}>
                    No available team ready for dispatch. Manage teams →
                  </button>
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

          {(can || isResponder || data.me.role === 'admin') && finishedList.length > 0 && (
            <section className="panel pad stack">
              <h2>Completed & previous team responses</h2>
              {finishedList.map((a) => {
                const team = data.teams.find((t) => t.id === a.team)
                return (
                  <div key={a.id} className="rounded-xl bg-paper p-3 stack gap-1 break-words">
                    <div className="line justify-between">
                      <b>{team?.name || 'Response team'}</b>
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
              <h2>Authority & responder chat</h2>
              {!messages.length && <p className="quiet">No coordination messages yet.</p>}
              {messages.map((m) => (
                <div key={m.id} className="rounded-xl bg-paper p-3 break-words">
                  <div className="line">
                    <b>{m.name}</b>
                    {m.role && <Badge value={m.role} />}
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
