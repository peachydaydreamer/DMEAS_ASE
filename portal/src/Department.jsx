import { Activity, AlertTriangle, ChevronRight, Truck, Users } from 'lucide-react'
import { DEPARTMENT_META, activeAssignment, when } from './api'
import { IncidentMap } from './Geo'
import { Badge, Empty } from './ui'

export function DepartmentHome({ data, go, open }) {
  const dept = data.me.department
  const meta = DEPARTMENT_META[dept] || {
    emoji: '🏢',
    short: 'Department Portal',
    accent: 'bg-ink text-white',
    desc: 'Department emergency dispatch and team management.',
  }

  if (!dept) {
    return (
      <section className="panel pad stack">
        <h2>No department assigned</h2>
        <p className="quiet">
          Your account has the Department Officer role, but a System Administrator still needs to
          assign you to one of the 5 official departments under Users.
        </p>
      </section>
    )
  }

  const myTeams = data.teams.filter((t) => t.department === dept)
  const myTeamIds = new Set(myTeams.map((t) => t.id))
  const myActiveAssignments = data.assignments.filter(
    (a) => myTeamIds.has(a.team) && activeAssignment(a),
  )
  const busyTeamIds = new Set(myActiveAssignments.map((a) => a.team))
  const availableTeams = myTeams.filter(
    (t) => t.enabled && (t.availability || 'available') === 'available' && !busyTeamIds.has(t.id),
  )

  const openIncidents = data.reports.filter((i) => !['resolved', 'rejected'].includes(i.stage))
  const awaitingDispatch = openIncidents.filter(
    (i) => !myActiveAssignments.some((a) => a.incident === i.id),
  )

  const stats = [
    ['Forwarded incidents', openIncidents.length, Activity, 'bg-sky-50 text-sky-800'],
    ['Awaiting team dispatch', awaitingDispatch.length, AlertTriangle, 'bg-amber-50 text-amber-800'],
    ['My teams deployed', myActiveAssignments.length, Truck, 'bg-rose-50 text-rose-700'],
    ['My teams available', availableTeams.length, Users, 'bg-teal-50 text-teal-800'],
  ]

  return (
    <div className="stack gap-5">
      <section className={'panel pad flex flex-wrap items-center justify-between gap-4 ' + meta.accent}>
        <div className="stack gap-1">
          <span className="tag text-white/80">Official Department Portal</span>
          <h2 className="text-2xl font-bold text-white">
            {meta.emoji} {dept}
          </h2>
          <p className="text-sm text-white/85">{meta.desc}</p>
        </div>
        <div className="line">
          <button
            type="button"
            className="rounded-lg bg-white text-ink font-semibold px-4 py-2.5"
            onClick={() => go('teams')}
          >
            Manage {meta.short} teams ({myTeams.length})
          </button>
        </div>
      </section>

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

      {awaitingDispatch.length > 0 && (
        <section className="panel overflow-hidden border-2 border-amber-500">
          <div className="p-4 bg-amber-50 border-b border-amber-200 line justify-between">
            <h2 className="text-amber-950">
              ⚠️ Forwarded incidents awaiting {dept} team dispatch ({awaitingDispatch.length})
            </h2>
          </div>
          <div className="divide-y divide-edge">
            {awaitingDispatch.map((i) => (
              <button
                key={i.id}
                onClick={() => open(i.id)}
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
                </div>
                <Badge value={i.severity} />
                <span className="action text-xs px-3 py-1.5">Assign team →</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <section className="panel p-4 stack">
          <div className="line justify-between">
            <h2>{dept} operations map</h2>
            <button className="link" onClick={() => go('map')}>
              Open map ↗
            </button>
          </div>
          <IncidentMap data={data} />
        </section>

        <section className="panel overflow-hidden">
          <div className="line justify-between p-4 border-b border-edge">
            <h2>My response teams</h2>
            <button className="link" onClick={() => go('teams')}>
              Add / manage
            </button>
          </div>
          {myTeams.length ? (
            <div className="divide-y divide-edge">
              {myTeams.map((t) => {
                const active = myActiveAssignments.find((a) => a.team === t.id)
                return (
                  <div key={t.id} className="p-4 line justify-between">
                    <div className="min-w-0">
                      <h3 className="truncate">{t.name}</h3>
                      <small>{t.department}</small>
                    </div>
                    <div className="line">
                      <Badge value={active ? active.status : t.availability || 'available'} />
                      {active && (
                        <button className="link" onClick={() => open(active.incident)}>
                          <ChevronRight size={17} />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <Empty>No teams registered for {dept} yet.</Empty>
          )}
        </section>
      </div>
    </div>
  )
}