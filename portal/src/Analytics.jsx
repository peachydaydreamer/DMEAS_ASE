import { useMemo, useState } from 'react'
import {
  Chart as ChartJS,
  BarElement,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  ArcElement,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js'
import { Bar, Doughnut, Line } from 'react-chartjs-2'
import { Download, Printer, Clock, ShieldAlert, Building2, TrendingUp } from 'lucide-react'
import { Badge, Empty } from './ui'
import { activeAssignment, readable } from './api'

ChartJS.register(
  BarElement,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  ArcElement,
  Filler,
  Tooltip,
  Legend,
)

const SEVERITY_WEIGHT = { critical: 4, high: 3, medium: 2, low: 1 }

function series(list, key, colors) {
  const counts = Object.create(null)
  for (const row of list) counts[row[key]] = (counts[row[key]] || 0) + 1
  return {
    labels: Object.keys(counts).map(readable),
    datasets: [
      { label: 'Reports', data: Object.values(counts), backgroundColor: colors, borderRadius: 6 },
    ],
  }
}

function trendSeries(list) {
  const counts = Object.create(null)
  for (const row of list) {
    const day = new Date(row.created).toLocaleDateString('sv-SE', { timeZone: 'Asia/Colombo' })
    counts[day] = (counts[day] || 0) + 1
  }
  const days = Object.keys(counts).sort()
  return {
    labels: days,
    datasets: [
      {
        label: 'Incidents reported',
        data: days.map((d) => counts[d]),
        borderColor: '#006d66',
        backgroundColor: 'rgba(0, 109, 102, 0.14)',
        fill: true,
        tension: 0.3,
        pointRadius: 4,
      },
    ],
  }
}

function avgMinutes(values) {
  if (!values.length) return null
  return Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(1))
}

function summarize(rows, data) {
  const ids = new Set(rows.map((r) => r.id))
  const verifiedAt = new Map()
  const arrivedAt = new Map()
  const resolvedAt = new Map()

  for (const e of data.events || []) {
    if (!ids.has(e.incident)) continue
    const ts = Date.parse(e.created)
    if (e.stage === 'verified' && !verifiedAt.has(e.incident)) verifiedAt.set(e.incident, ts)
    if (e.stage === 'on_scene' && !arrivedAt.has(e.incident)) arrivedAt.set(e.incident, ts)
    if (e.stage === 'resolved' && !resolvedAt.has(e.incident)) resolvedAt.set(e.incident, ts)
  }

  const verifyMins = []
  const arrivalMins = []
  const resolveMins = []
  const perIncident = new Map()

  for (const r of rows) {
    const start = Date.parse(r.created)
    const v = verifiedAt.has(r.id) ? Math.max(0, (verifiedAt.get(r.id) - start) / 60000) : null
    const a = arrivedAt.has(r.id) ? Math.max(0, (arrivedAt.get(r.id) - start) / 60000) : null
    const res = resolvedAt.has(r.id) ? Math.max(0, (resolvedAt.get(r.id) - start) / 60000) : null
    if (v !== null) verifyMins.push(v)
    if (a !== null) arrivalMins.push(a)
    if (res !== null) resolveMins.push(res)
    perIncident.set(r.id, {
      verify: v !== null ? v.toFixed(1) : '',
      arrival: a !== null ? a.toFixed(1) : '',
      resolve: res !== null ? res.toFixed(1) : '',
    })
  }

  // Team utilization
  const calls = (data.assignments || []).filter((a) => ids.has(a.incident))
  const teamUsage = (data.teams || [])
    .map((t) => {
      const all = calls.filter((a) => a.team === t.id)
      const active = (data.assignments || []).some((a) => a.team === t.id && activeAssignment(a))
      const completed = all.filter((a) => a.status === 'completed').length
      return { ...t, count: all.length, completed, active }
    })
    .sort((a, b) => b.count - a.count)

  // High-risk regions (scored by incident volume + severity weight)
  const regionMap = Object.create(null)
  for (const r of rows) {
    const key = r.district || 'Unknown'
    if (!regionMap[key]) {
      regionMap[key] = { district: key, total: 0, severe: 0, score: 0, cats: Object.create(null) }
    }
    const entry = regionMap[key]
    entry.total++
    if (r.severity === 'critical' || r.severity === 'high') entry.severe++
    entry.score += SEVERITY_WEIGHT[r.severity] || 1
    entry.cats[r.category] = (entry.cats[r.category] || 0) + 1
  }
  const highRisk = Object.values(regionMap)
    .map((g) => {
      const topHazard =
        Object.entries(g.cats).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Mixed'
      const level = g.score >= 8 || g.severe >= 2 ? 'high' : g.score >= 4 ? 'medium' : 'low'
      return { ...g, topHazard, level }
    })
    .sort((a, b) => b.score - a.score)

  // Shelter & Hospital capacity utilization
  const facilities = data.shelters || []
  const byKind = (kind) => {
    const subset = facilities.filter((f) => f.kind === kind)
    const open = subset.filter((f) => f.open).length
    const capacity = subset.reduce((s, f) => s + (Number(f.capacity) || 0), 0)
    const occupied = subset.reduce((s, f) => s + (Number(f.occupied) || 0), 0)
    const pct = capacity ? Math.round((occupied / capacity) * 100) : 0
    return { count: subset.length, open, capacity, occupied, free: capacity - occupied, pct }
  }

  return {
    verifyAvg: avgMinutes(verifyMins),
    verifyCount: verifyMins.length,
    arrivalAvg: avgMinutes(arrivalMins),
    arrivalCount: arrivalMins.length,
    resolveAvg: avgMinutes(resolveMins),
    resolveCount: resolveMins.length,
    perIncident,
    teamUsage,
    highRisk,
    sheltersSummary: byKind('Shelter'),
    hospitalsSummary: byKind('Hospital'),
    facilities,
  }
}

function csvCell(value) {
  const s = String(value ?? '')
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

function downloadCsv(rows, perIncident) {
  const columns = [
    'number',
    'title',
    'category',
    'severity',
    'district',
    'stage',
    'department',
    'verification_min',
    'arrival_min',
    'resolution_min',
    'created',
  ]
  const lines = [
    columns.join(','),
    ...rows.map((r) => {
      const m = perIncident.get(r.id) || {}
      return [
        r.number,
        r.title,
        r.category,
        r.severity,
        r.district,
        r.stage,
        r.department,
        m.verify || '',
        m.arrival || '',
        m.resolve || '',
        r.created,
      ]
        .map(csvCell)
        .join(',')
    }),
  ]
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  a.download = `DMEAS-analytics-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export default function Analytics({ data }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [district, setDistrict] = useState('')
  const [category, setCategory] = useState('')

  const districts = useMemo(
    () => [...new Set((data.reports || []).map((r) => r.district).filter(Boolean))].sort(),
    [data.reports],
  )
  const categories = useMemo(
    () => [...new Set((data.reports || []).map((r) => r.category).filter(Boolean))].sort(),
    [data.reports],
  )

  const list = useMemo(
    () =>
      (data.reports || []).filter((i) => {
        const date = new Date(i.created).toLocaleDateString('sv-SE', { timeZone: 'Asia/Colombo' })
        return (
          (!from || date >= from) &&
          (!to || date <= to) &&
          (!district || i.district === district) &&
          (!category || i.category === category)
        )
      }),
    [data.reports, from, to, district, category],
  )

  const stats = useMemo(() => summarize(list, data), [list, data])
  const options = { responsive: true, maintainAspectRatio: false }
  const maxTeamCalls = Math.max(1, ...stats.teamUsage.map((t) => t.count))

  return (
    <div className="stack">
      <section className="panel pad flex flex-wrap items-end gap-3">
        <label>
          From (Sri Lanka)
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To
          <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label>
          District
          <select value={district} onChange={(e) => setDistrict(e.target.value)}>
            <option value="">All districts</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label>
          Hazard type
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All hazards</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="soft"
          onClick={() => {
            setFrom('')
            setTo('')
            setDistrict('')
            setCategory('')
          }}
        >
          Reset
        </button>
        <div className="line ml-auto">
          <button
            type="button"
            className="soft"
            onClick={() => window.print()}
            disabled={!list.length}
          >
            <Printer size={16} />
            Print / PDF
          </button>
          <button
            type="button"
            className="action"
            onClick={() => downloadCsv(list, stats.perIncident)}
            disabled={!list.length}
          >
            <Download size={16} />
            Export CSV
          </button>
        </div>
      </section>

      {!list.length ? (
        <div className="panel">
          <Empty>No reports match the selected filters.</Empty>
        </div>
      ) : (
        <>
          {/* Executive KPI Cards */}
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <section className="panel pad stack gap-1">
              <div className="line text-slate-500 text-xs font-semibold uppercase">
                <TrendingUp size={15} className="text-sea" />
                Total disasters
              </div>
              <p className="text-3xl font-bold">{list.length}</p>
              <small>
                {list.filter((i) => i.stage === 'resolved').length} resolved ·{' '}
                {list.filter((i) => i.severity === 'critical').length} critical
              </small>
            </section>
            <section className="panel pad stack gap-1">
              <div className="line text-slate-500 text-xs font-semibold uppercase">
                <Clock size={15} className="text-sky-700" />
                Avg verification time
              </div>
              <p className="text-3xl font-bold">
                {stats.verifyAvg === null ? '—' : `${stats.verifyAvg} min`}
              </p>
              <small>Based on {stats.verifyCount} verified report(s)</small>
            </section>
            <section className="panel pad stack gap-1">
              <div className="line text-slate-500 text-xs font-semibold uppercase">
                <Clock size={15} className="text-amber-700" />
                Avg on-scene arrival
              </div>
              <p className="text-3xl font-bold">
                {stats.arrivalAvg === null ? '—' : `${stats.arrivalAvg} min`}
              </p>
              <small>Based on {stats.arrivalCount} arrived response(s)</small>
            </section>
            <section className="panel pad stack gap-1">
              <div className="line text-slate-500 text-xs font-semibold uppercase">
                <Clock size={15} className="text-emerald-700" />
                Avg resolution time
              </div>
              <p className="text-3xl font-bold">
                {stats.resolveAvg === null ? '—' : `${stats.resolveAvg} min`}
              </p>
              <small>Based on {stats.resolveCount} resolved incident(s)</small>
            </section>
          </div>

          {/* Disaster Trends Over Time */}
          <section className="panel pad stack">
            <div>
              <h2>Disaster reporting trend over time</h2>
              <p className="quiet">Daily incident volume in Sri Lanka time for trend monitoring.</p>
            </div>
            <div className="h-64">
              <Line
                aria-label="Disaster trend over time"
                data={trendSeries(list)}
                options={{
                  ...options,
                  plugins: { legend: { display: false } },
                  scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
                }}
              />
            </div>
          </section>

          {/* Category & Stage Charts */}
          <div className="grid xl:grid-cols-2 gap-4">
            <section className="panel pad stack">
              <h2>Disasters by category</h2>
              <div className="h-72">
                <Bar
                  aria-label="Category totals"
                  data={series(list, 'category', '#00786b')}
                  options={{
                    ...options,
                    plugins: { legend: { display: false } },
                    scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
                  }}
                />
              </div>
            </section>
            <section className="panel pad stack">
              <h2>Incident status breakdown</h2>
              <div className="h-72">
                <Doughnut
                  aria-label="Stage totals"
                  options={{ ...options, plugins: { legend: { position: 'bottom' } } }}
                  data={series(list, 'stage', [
                    '#006d66',
                    '#1f487e',
                    '#f4a144',
                    '#ef6559',
                    '#7762aa',
                    '#60baa7',
                    '#97a8be',
                  ])}
                />
              </div>
            </section>
          </div>

          {/* Affected Regions Chart + High-Risk Area Identification Table */}
          <div className="grid xl:grid-cols-2 gap-4">
            <section className="panel pad stack">
              <h2>Affected regions (by district)</h2>
              <div
                className="relative"
                style={{ height: Math.max(220, new Set(list.map((r) => r.district)).size * 36) }}
              >
                <Bar
                  aria-label="District totals"
                  data={series(list, 'district', '#1f487e')}
                  options={{
                    ...options,
                    indexAxis: 'y',
                    plugins: { legend: { display: false } },
                    scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
                  }}
                />
              </div>
            </section>

            <section className="panel pad stack overflow-x-auto">
              <div className="line">
                <ShieldAlert size={18} className="text-rose-700" />
                <h2>High-risk areas for preparedness planning</h2>
              </div>
              <p className="quiet">
                Ranked by severity-weighted risk score (Critical ×4, High ×3, Medium ×2, Low ×1).
              </p>
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th>District</th>
                    <th>Reports</th>
                    <th>High/Critical</th>
                    <th>Top hazard</th>
                    <th>Risk level</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.highRisk.map((r) => (
                    <tr key={r.district}>
                      <td className="font-semibold">{r.district}</td>
                      <td>{r.total}</td>
                      <td>{r.severe}</td>
                      <td>{r.topHazard}</td>
                      <td>
                        <Badge value={r.level} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          {/* Resource Utilization: Shelters/Hospitals + Emergency Response Teams */}
          <div className="grid xl:grid-cols-2 gap-4">
            <section className="panel pad stack">
              <div className="line">
                <Building2 size={18} className="text-sea" />
                <h2>Shelter &amp; hospital resource utilization</h2>
              </div>
              {[
                { label: 'Emergency shelters', s: stats.sheltersSummary },
                { label: 'Hospitals', s: stats.hospitalsSummary },
              ].map(({ label, s }) => (
                <div key={label} className="rounded-xl border border-edge p-3.5 stack gap-1.5">
                  <div className="line justify-between">
                    <b>{label}</b>
                    <span className="text-xs font-semibold text-sea">
                      {s.pct}% occupied ({s.open}/{s.count} open)
                    </span>
                  </div>
                  <progress className="w-full accent-sea" value={s.occupied} max={Math.max(1, s.capacity)} />
                  <small>
                    {s.occupied} occupied · {s.free} free of {s.capacity} total capacity
                  </small>
                </div>
              ))}
              {!stats.facilities.length && <p className="quiet">No facilities registered yet.</p>}
            </section>

            <section className="panel pad stack">
              <h2>Emergency response team utilization</h2>
              <p className="quiet">
                Total dispatches in the filtered period and completed operations per response unit.
              </p>
              {!stats.teamUsage.length && <p className="quiet">No teams registered.</p>}
              {stats.teamUsage.map((t) => (
                <div key={t.id} className="stack gap-1">
                  <div className="line justify-between text-sm">
                    <span>
                      <b>{t.name}</b> <small>· {t.department}</small>
                    </span>
                    <span className="line">
                      {t.active && <Badge value="en_route" />}
                      <b>
                        {t.count} dispatch{t.count === 1 ? '' : 'es'} ({t.completed} done)
                      </b>
                    </span>
                  </div>
                  <progress className="w-full accent-sea" value={t.count} max={maxTeamCalls} />
                </div>
              ))}
            </section>
          </div>

          {/* Severity Distribution */}
          <section className="panel pad stack">
            <h2>Reports by severity level</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {['critical', 'high', 'medium', 'low'].map((k) => {
                const count = list.filter((r) => r.severity === k).length
                const pct = Math.round((count / list.length) * 100)
                return (
                  <div key={k} className="rounded-xl border border-edge p-3.5 stack gap-1">
                    <div className="line justify-between">
                      <Badge value={k} />
                      <span className="text-xs font-semibold text-slate-500">{pct}%</span>
                    </div>
                    <p className="text-2xl font-bold">{count}</p>
                  </div>
                )
              })}
            </div>
          </section>
        </>
      )}
    </div>
  )
}