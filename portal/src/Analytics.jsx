import { useState } from 'react'
import {
  Chart as ChartJS,
  BarElement,
  CategoryScale,
  LinearScale,
  ArcElement,
  Tooltip,
  Legend,
} from 'chart.js'
import { Bar, Doughnut } from 'react-chartjs-2'
import { Download } from 'lucide-react'
import { Empty } from './ui'
import { readable } from './api'

ChartJS.register(BarElement, CategoryScale, LinearScale, ArcElement, Tooltip, Legend)
function series(list, key, colors) {
  const counts = Object.create(null)
  for (const row of list) counts[row[key]] = (counts[row[key]] || 0) + 1
  return {
    labels: Object.keys(counts).map(readable),
    datasets: [
      { label: 'Reports', data: Object.values(counts), backgroundColor: colors, borderRadius: 5 },
    ],
  }
}
function summarize(rows, data) {
  const ids = new Set(rows.map((r) => r.id))
  const arrivals = new Map()
  for (const e of data.events)
    if (e.stage === 'on_scene' && ids.has(e.incident) && !arrivals.has(e.incident))
      arrivals.set(e.incident, Date.parse(e.created))
  const minutes = rows
    .filter((r) => arrivals.has(r.id))
    .map((r) => (arrivals.get(r.id) - Date.parse(r.created)) / 60000)
  const calls = data.assignments.filter((a) => ids.has(a.incident))
  const usage = data.teams
    .map((t) => ({
      ...t,
      count: calls.filter((a) => a.team === t.id).length,
    }))
    .sort((a, b) => b.count - a.count)
  return {
    n: minutes.length,
    avg: minutes.length ? (minutes.reduce((a, b) => a + b, 0) / minutes.length).toFixed(1) : null,
    usage,
  }
}

function download(rows) {
  const columns = ['number', 'category', 'severity', 'stage', 'created']
  const csv = [columns.join(','), ...rows.map((r) => columns.map((c) => r[c]).join(','))].join(
    '\r\n',
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = 'DMEAS-reports.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export default function Analytics({ data }) {
  const [from, setFrom] = useState(''),
    [to, setTo] = useState('')
  const list = data.reports.filter((i) => {
    const date = new Date(i.created).toLocaleDateString('sv-SE', { timeZone: 'Asia/Colombo' })
    return (!from || date >= from) && (!to || date <= to)
  })
  const { n, avg, usage } = summarize(list, data)
  const options = { responsive: true, maintainAspectRatio: false }
  return (
    <div className="stack">
      <section className="panel pad flex flex-wrap items-end gap-4">
        <label>
          From (Sri Lanka)
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To
          <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button
          className="soft"
          onClick={() => {
            setFrom('')
            setTo('')
          }}
        >
          Clear
        </button>
        <button className="action ml-auto" onClick={() => download(list)} disabled={!list.length}>
          <Download size={16} />
          Export CSV
        </button>
      </section>
      {!list.length ? (
        <Empty>No reports for these dates.</Empty>
      ) : (
        <>
          <p className="quiet">
            {list.length} reports · {list.filter((i) => i.stage === 'resolved').length} resolved ·{' '}
            {list.filter((i) => i.severity === 'critical').length} critical
          </p>
          <div className="grid xl:grid-cols-2 gap-4">
            <section className="panel pad stack">
              <h2>Reports by category</h2>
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
              <h2>Current stages</h2>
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
          <div className="grid xl:grid-cols-2 gap-4">
            <section className="panel pad stack">
              <h2>Reports by district</h2>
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
            <section className="panel pad stack">
              <h2>Average time to first arrival</h2>
              <p className="text-2xl font-bold">
                {avg === null ? 'No arrivals recorded' : avg + ' min'}
              </p>
              <p className="quiet">
                From submission to the first on-scene update. Includes {n} of {list.length} reports.
              </p>
              <h2>Assignments per team</h2>
              <p className="quiet">
                Includes cancelled dispatches for reports in the selected dates.
              </p>
              {!usage.length && <p>No teams registered.</p>}
              {usage.map((t) => (
                <div key={t.id} className="line justify-between">
                  <span>{t.name}</span>
                  <b>{t.count}</b>
                </div>
              ))}
            </section>
          </div>
          <section className="panel pad stack">
            <h2>Reports by severity</h2>
            {['critical', 'high', 'medium', 'low'].map((k) => (
              <p key={k} className="line justify-between">
                <span>{readable(k)}</span>
                <b>{list.filter((r) => r.severity === k).length}</b>
              </p>
            ))}
          </section>
        </>
      )}
    </div>
  )
}
