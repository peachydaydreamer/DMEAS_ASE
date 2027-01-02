import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import {
  LayoutDashboard,
  Map as MapIcon,
  MapPin,
  Bell,
  House,
  FileText,
  Users,
  LogOut,
  History,
  ChartColumn,
  RefreshCw,
  Plus,
  Truck,
  Activity,
  BookOpen,
  CheckCircle,
  CircleAlert,
  ClipboardCheck,
  MessageSquare,
  Award,
  UserCircle,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { cachedWorkspace, clearWorkspaceCache, db, readable, workspace } from './api'
import { Brand } from './ui'
import { Welcome, Auth, ResetPassword } from './AuthViews'
import { Reports, ReportList, Incident, NewReport } from './Incidents'
import { Location, Shelters, Teams, Alerts, People, Audit } from './Operations'
import { ResponderHome, ResponderAssignments } from './Responder'
import { DepartmentHome } from './Department'
import { Messages } from './Messages'
import { Profile } from './Profile'
import { IncidentMap } from './Geo'
import { SosList, Assist } from './Help'
import { PublicPortal, SafetyGuidelines } from './PublicPortal'
const Analytics = lazy(() => import('./Analytics'))
const Preparedness = lazy(() =>
  import('./Preparedness').then((m) => ({ default: m.Preparedness })),
)

const pages = {
  home: ['Overview', LayoutDashboard],
  assignments: ['My assignments', ClipboardCheck],
  messages: ['Messages', MessageSquare],
  preparedness: ['Readiness Hub', Award],
  safety: ['Safety guide', BookOpen],
  profile: ['My profile', UserCircle],
  reports: ['Reports', FileText],
  map: ['Incident map', MapIcon],
  alerts: ['Alerts', Bell],
  location: ['My location', MapPin],
  shelters: ['Shelters & hospitals', House],
  teams: ['Dispatch', Truck],
  analytics: ['Analytics', ChartColumn],
  people: ['Users', Users],
  logs: ['Activity log', History],
  report: ['Report incident', Plus],
  incident: ['Incident details', FileText],
}
function navigation(role) {
  if (role === 'responder')
    return ['home', 'assignments', 'messages', 'preparedness', 'safety', 'map', 'shelters', 'profile']
  if (role === 'department')
    return ['home', 'reports', 'teams', 'analytics', 'messages', 'preparedness', 'safety', 'map', 'shelters', 'profile']
  const items = ['home', 'reports', 'messages', 'preparedness', 'safety', 'map', 'alerts', 'shelters']
  if (role === 'civilian') items.push('location')
  else items.push('teams', 'analytics')
  if (role === 'admin') items.push('people', 'logs')
  items.push('profile')
  return items
}

function Dashboard({ data, go, open }) {
  const civil = data.me.role === 'civilian'
  const stats = [
    [
      civil ? 'My reports' : 'Open incidents',
      civil
        ? data.reports.length
        : data.reports.filter((i) => !['resolved', 'rejected'].includes(i.stage)).length,
      FileText,
      'bg-sky-50 text-sky-800 border-sky-200/70',
      'reports',
    ],
    [
      'Pending review',
      data.reports.filter((i) => i.stage === 'pending').length,
      Activity,
      'bg-amber-50 text-amber-800 border-amber-200/70',
      'reports',
    ],
    [
      'Active alerts',
      data.alerts.filter((a) => a.active).length,
      Bell,
      'bg-rose-50 text-rose-700 border-rose-200/70',
      'alerts',
    ],
    [
      'Open shelters',
      data.shelters.filter((s) => s.kind === 'Shelter' && s.open && s.capacity > s.occupied).length,
      House,
      'bg-emerald-50 text-emerald-800 border-emerald-200/70',
      'shelters',
    ],
  ]
  return (
    <div className="stack gap-5">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
        {stats.map(([label, count, Icon, tone, dest]) => (
          <button
            type="button"
            onClick={() => go(dest)}
            className="panel dmeas-bento p-4 sm:p-5 flex flex-col gap-2.5 text-left"
            key={label}
          >
            <div className="line justify-between w-full">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {label}
              </span>
              <span className={'p-2 rounded-xl border hidden sm:inline-flex ' + tone}>
                <Icon size={17} />
              </span>
            </div>
            <div className="font-mono text-3xl font-extrabold tracking-tight text-ink">{count}</div>
          </button>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <section className="panel dmeas-bento p-5 stack">
          <div className="line justify-between">
            <div>
              <span className="tag text-[#0d7a71]">Live Map</span>
              <h2>Area overview</h2>
            </div>
            <button className="link text-xs" onClick={() => go('map')}>
              Open full map ↗
            </button>
          </div>
          <IncidentMap data={data} />
        </section>
        <section className="panel overflow-hidden flex flex-col">
          <div className="line justify-between p-5 border-b border-edge bg-[#faf8f3]">
            <div>
              <span className="tag text-[#0d7a71]">Activity</span>
              <h2>Recent reports</h2>
            </div>
            <button className="link text-xs" onClick={() => go('reports')}>
              View all →
            </button>
          </div>
          <ReportList items={data.reports.slice(0, 3)} open={open} />
        </section>
      </div>
      {civil && (
        <section
          className={
            data.place?.alerts
              ? 'panel pad line justify-between border-emerald-200 bg-emerald-50/50'
              : 'rounded-3xl bg-gradient-to-r from-[#063b37] via-[#084944] to-[#0c5d56] text-white p-6 shadow-md line justify-between'
          }
        >
          <div className="stack gap-1">
            <h2 className={data.place?.alerts ? 'text-emerald-950' : 'text-white'}>
              {data.place?.label || 'Set your alert location'}
            </h2>
            <p className={data.place?.alerts ? 'text-sm text-emerald-900/80' : 'text-sm text-teal-100/85'}>
              {data.place?.alerts
                ? 'Nearby real-time disaster alerts and shelter distances are enabled.'
                : 'Choose where to receive automatic nearby alerts and calculate shelter distances.'}
            </p>
          </div>
          <button
            className={
              data.place?.alerts
                ? 'soft'
                : 'inline-flex items-center gap-2 rounded-full bg-[#fffdf8] hover:bg-teal-50 text-[#063b37] px-5 h-11 text-sm font-extrabold shadow-sm'
            }
            onClick={() => go('location')}
          >
            <MapPin size={17} />
            My location
          </button>
        </section>
      )}
    </div>
  )
}
function Shell({ userId }) {
  const [data, setData] = useState(() => cachedWorkspace(userId)),
    [page, setPage] = useState('home'),
    [id, select] = useState(null)
  const [error, fail] = useState(''),
    [notice, tell] = useState(''),
    [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [realtimeLive, setRealtimeLive] = useState(false)
  const generation = useRef(0),
    saving = useRef(false)
  const refresh = useCallback(async () => {
    const current = ++generation.current
    try {
      const result = await workspace()
      if (current === generation.current) {
        setData(result)
        fail((old) => (old.startsWith('Connection lost.') ? '' : old))
      }
    } catch (e) {
      if (current !== generation.current) return
      if (e.message?.includes('suspended') || e.code === 'PGRST301') {
        clearWorkspaceCache()
        setData(null)
      }
      fail(
        e.message?.includes('suspended')
          ? e.message
          : 'Connection lost. Check your setup or refresh. ' + (e.message || ''),
      )
    }
  }, [])
  useEffect(() => {
    const onOnline = () => {
      setOnline(true)
      if (!saving.current) refresh()
    }
    const onOffline = () => {
      setOnline(false)
      setRealtimeLive(false)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [refresh])
  useEffect(() => {
    const tick = () => {
      if (!document.hidden && !saving.current && navigator.onLine) refresh()
    }
    const t = setTimeout(tick, 0),
      timer = setInterval(tick, 15000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearTimeout(t)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      generation.current = 0
    }
  }, [refresh])
  // Role-scoped real-time push notifications (WebSocket + automatic 15s polling fallback)
  const userRole = data?.me.role
  useEffect(() => {
    if (!userRole) return
    function notifyRealTime(title, body) {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext
        if (Ctx) {
          const ctx = new Ctx()
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = 'sine'
          osc.frequency.setValueAtTime(880, ctx.currentTime)
          osc.frequency.setValueAtTime(660, ctx.currentTime + 0.16)
          gain.gain.setValueAtTime(0.12, ctx.currentTime)
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45)
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start()
          osc.stop(ctx.currentTime + 0.45)
        }
      } catch {
        // Browser may block autoplay sound before user interaction
      }
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body })
      }
    }

    const ch = db.channel('dmeas-live-' + userRole + '-' + userId)
    if (userRole === 'civilian') {
      ch.on(
        'postgres_changes',
        { event: 'INSERT', schema: 'dmeas', table: 'inbox', filter: 'person=eq.' + userId },
        () => {
          if (!saving.current) refresh()
          notifyRealTime(
            '🚨 DMEAS Nearby Disaster Alert',
            'A disaster was just reported in your area. Open Alerts to see the affected zone and safety guidance.',
          )
          tell('🚨 Nearby disaster alert! Open Alerts to view the affected area and safety guidance.')
        },
      )
    } else if (userRole === 'authority' || userRole === 'admin') {
      ch.on(
        'postgres_changes',
        { event: 'INSERT', schema: 'dmeas', table: 'sos' },
        () => {
          if (!saving.current) refresh()
          notifyRealTime(
            '🆘 New Emergency SOS Received',
            'A civilian submitted an emergency SOS report. Call back immediately to confirm and forward.',
          )
          tell('🆘 New emergency SOS received! Call the reporter immediately to confirm.')
        },
      ).on(
        'postgres_changes',
        { event: 'INSERT', schema: 'dmeas', table: 'incidents' },
        () => {
          if (!saving.current) refresh()
          tell('📋 A new disaster report was submitted and added to the queue.')
        },
      )
    } else if (userRole === 'department') {
      ch.on(
        'postgres_changes',
        { event: '*', schema: 'dmeas', table: 'incidents' },
        () => {
          if (!saving.current) refresh()
          notifyRealTime(
            '🚨 Department Dispatch Alert',
            'An incident has been routed or updated for your department portal.',
          )
          tell('🚨 An incident was routed or updated for your department.')
        },
      )
    } else if (userRole === 'responder') {
      ch.on(
        'postgres_changes',
        { event: '*', schema: 'dmeas', table: 'assignments' },
        () => {
          if (!saving.current) refresh()
          notifyRealTime(
            '🚒 Emergency Team Assignment',
            'Your response team has a new or updated incident assignment.',
          )
          tell('🚒 Your response team has a new or updated assignment.')
        },
      )
    }

    ch.subscribe((status) => setRealtimeLive(status === 'SUBSCRIBED'))
    return () => {
      void db.removeChannel(ch)
    }
  }, [userRole, userId, refresh])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => tell(''), 4500)
    return () => clearTimeout(t)
  }, [notice])
  function go(p) {
    setPage(p)
    fail('')
    tell('')
    window.scrollTo(0, 0)
  }
  function open(key) {
    select(key)
    go('incident')
  }
  async function run(fn, success, done) {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    fail('')
    tell('')
    try {
      await fn()
      await refresh()
      done?.()
      tell(success)
    } catch (e) {
      fail(
        e.code === '23505'
          ? 'That record already exists or the team is busy. Refresh and try again.'
          : e.message || 'Could not save. Please try again.',
      )
    } finally {
      setBusy(false)
      saving.current = false
    }
  }
  useEffect(() => {
    if (!data?.me?.id) return
    if (window.sessionStorage.getItem('dmeas-login-logged') === data.me.id) return
    window.sessionStorage.setItem('dmeas-login-logged', data.me.id)
    void db.rpc('dmeas_log_auth', { p_event: 'login' }).then(
      () => {},
      () => {},
    )
  }, [data?.me?.id])
  const signOut = async () => {
    try {
      await db.rpc('dmeas_log_auth', { p_event: 'logout' })
    } catch {
      // Ignore if audit RPC is not installed yet
    }
    window.sessionStorage.removeItem('dmeas-login-logged')
    clearWorkspaceCache()
    return db.auth.signOut({ scope: 'local' })
  }
  if (!data)
    return (
      <Welcome>
        <p role="status">{error || 'Opening your workspace…'}</p>
        {error && (
          <button
            className="soft"
            onClick={() => {
              fail('')
              refresh()
            }}
          >
            Retry
          </button>
        )}
        <button className="link" onClick={signOut}>
          Sign out
        </button>
      </Welcome>
    )
  const role = data.me.role,
    nav = navigation(role)
  const canReport = ['civilian', 'authority', 'department'].includes(role)
  const current =
    nav.includes(page) || page === 'incident' || (page === 'report' && canReport) ? page : 'home'
  const Screen = {
    home:
      role === 'responder'
        ? ResponderHome
        : role === 'department'
          ? DepartmentHome
          : Dashboard,
    assignments: ResponderAssignments,
    messages: Messages,
    preparedness: Preparedness,
    safety: SafetyGuidelines,
    profile: Profile,
    reports: Reports,
    map: IncidentMap,
    report: NewReport,
    incident: Incident,
    location: Location,
    alerts: Alerts,
    shelters: Shelters,
    people: People,
    analytics: Analytics,
    logs: Audit,
    teams: Teams,
  }[current]
  const unread = data.alerts.filter((a) => a.active && !a.seen).length
  const roleLabel =
    role === 'admin'
      ? 'System admin'
      : role === 'responder'
        ? 'Emergency responder'
        : role === 'department'
          ? data.me.department || 'Department portal'
          : role
  const initials = (data.me.name || 'DM')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')
  return (
    <div className="min-h-dvh bg-[#f6f4ee] lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      {/* Deep Forest Emerald Navigation Sidebar */}
      <aside className="relative isolate bg-gradient-to-b from-[#052e2b] via-[#063b37] to-[#084641] text-white border-b lg:border-b-0 lg:border-r border-teal-300/15 p-4 lg:p-5 lg:pb-24 lg:sticky top-0 lg:h-dvh flex flex-col lg:overflow-y-auto">
        <div
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_0%_0%,rgba(45,212,191,0.16),transparent_55%)]"
          aria-hidden="true"
        />
        <div className="line justify-between">
          <Brand />
          <button
            aria-label="Sign out"
            className="lg:hidden grid size-9 place-items-center rounded-full bg-white/10 hover:bg-rose-500/80 text-white"
            onClick={signOut}
          >
            <LogOut size={17} />
          </button>
        </div>

        <div className="hidden lg:inline-flex items-center gap-2 self-start rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-teal-200 mt-6 mb-4">
          <span className="size-1.5 rounded-full bg-emerald-400" />
          {roleLabel}
        </div>

        <label className="lg:hidden pt-3">
          <span className="sr-only">Navigate</span>
          <select
            aria-label="Navigate"
            className="bg-white/12 text-white border-white/20 rounded-xl"
            value={
              ['report', 'incident'].includes(current)
                ? role === 'responder'
                  ? 'assignments'
                  : 'reports'
                : current
            }
            onChange={(e) => go(e.target.value)}
          >
            {nav.map((k) => (
              <option key={k} value={k} className="text-[#072826]">
                {pages[k][0]}
                {k === 'alerts' && role === 'civilian' && unread > 0 ? ' (' + unread + ')' : ''}
              </option>
            ))}
          </select>
        </label>

        <nav className="hidden lg:grid gap-1.5">
          {nav.map((k) => {
            const [title, Icon] = pages[k]
            const active =
              k === current ||
              (k === 'reports' && ['report', 'incident'].includes(current)) ||
              (k === 'assignments' && current === 'incident')
            return (
              <button
                key={k}
                onClick={() => go(k)}
                className={
                  'flex items-center gap-3 px-3.5 py-2.5 rounded-2xl whitespace-nowrap text-left text-sm transition-all duration-200 ' +
                  (active
                    ? 'bg-[#fffdf8] text-[#063b37] font-bold shadow-md'
                    : 'text-teal-100/80 hover:bg-white/10 hover:text-white font-medium')
                }
              >
                <Icon size={17} className={active ? 'text-[#0d7a71]' : 'text-teal-300/80'} />
                {title}
                {k === 'alerts' && role === 'civilian' && unread > 0 && (
                  <span className="bg-rose-600 text-white font-mono text-[11px] font-bold rounded-full px-2 py-0.5 ml-auto">
                    {unread}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="hidden lg:grid mt-auto pt-6 gap-3">
          <p className="text-[11px] text-teal-200/75 px-1">
            24/7 Hotlines: <span className="font-mono text-white">119 · 110 · 1990 · 117</span>
          </p>
          <div className="rounded-2xl bg-white/8 border border-white/12 p-3 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => go('profile')}
              className="flex items-center gap-2.5 mr-auto min-w-0 text-left hover:opacity-90"
              title="Open my profile"
            >
              <span className="grid size-9 place-items-center rounded-full bg-teal-400/20 border border-teal-300/30 font-mono text-xs font-bold text-teal-100 shrink-0">
                {initials}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-white truncate">{data.me.name}</span>
                <span className="block text-[11px] text-teal-200/80 truncate">
                  {readable(role)}
                </span>
              </span>
            </button>
            <button
              aria-label="Sign out"
              onClick={signOut}
              title="Sign out"
              className="grid size-8 place-items-center rounded-xl text-teal-200 hover:bg-rose-500/80 hover:text-white shrink-0"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Warm Ivory Main Workspace */}
      <main className="p-4 sm:p-7 xl:p-9 pb-24 w-full min-w-0 max-w-[1560px] mx-auto">
        <header className="dmeas-glass-pill rounded-3xl px-5 py-4 mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="tag text-[#0d7a71] mb-1">{roleLabel} · Sri Lanka</div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#072826]">
              {pages[current][0]}
            </h1>
          </div>
          <div className="line">
            <span
              className={
                'inline-flex items-center gap-2 rounded-full px-3.5 h-9 text-xs font-bold border ' +
                (!online
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : realtimeLive
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-[#063b37]/12 bg-white text-slate-600')
              }
              title={
                !online
                  ? 'No internet connection — showing cached data'
                  : realtimeLive
                    ? 'Real-time push notifications connected'
                    : 'Connected with automatic 15-second sync'
              }
            >
              {online && realtimeLive ? (
                <span className="relative flex size-2">
                  <span className="dmeas-live-ring absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                  <span className="relative inline-flex rounded-full size-2 bg-emerald-600" />
                </span>
              ) : online ? (
                <Wifi size={14} />
              ) : (
                <WifiOff size={14} />
              )}
              {!online ? 'Offline' : realtimeLive ? 'Live' : 'Synced'}
            </span>
            <button
              className="soft min-h-9 h-9 px-3.5"
              title="Refresh"
              aria-label="Refresh"
              onClick={() => {
                fail('')
                refresh()
              }}
            >
              <RefreshCw size={16} />
            </button>
            {canReport && current !== 'report' && (
              <button className="action min-h-9 h-10 px-4" onClick={() => go('report')}>
                <Plus size={16} />
                Report incident
              </button>
            )}
          </div>
        </header>

        {!online && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-300 bg-amber-50 p-4 mb-4 text-sm text-amber-950"
          >
            <b>You are offline.</b> Showing your last synced workspace snapshot. New submissions
            will resume automatically when your connection returns — in a life-threatening
            emergency, call <b>119</b>, <b>1990</b>, <b>110</b>, or <b>117</b>.
          </div>
        )}
        {(error || notice) && (
          <button
            className={
              'dmeas-pop sticky top-3 z-20 shadow-lg flex items-center gap-2.5 rounded-2xl mb-4 px-5 py-3.5 text-white text-left text-sm font-semibold ' +
              (error ? 'bg-rose-700' : 'bg-[#063b37]')
            }
            role="status"
            onClick={() => {
              tell('')
              fail('')
            }}
          >
            {error ? <CircleAlert className="shrink-0" size={19} /> : <CheckCircle size={19} />}
            {error || notice} ×
          </button>
        )}
        {role === 'civilian' && unread > 0 && current !== 'alerts' && (
          <button
            className="dmeas-pop rounded-2xl border border-amber-300 bg-amber-50/90 hover:bg-amber-100/80 px-5 py-4 mb-4 w-full text-left font-bold text-amber-950 flex items-center justify-between gap-2"
            onClick={() => go('alerts')}
          >
            <span>🚨 You have {unread} unread active alert(s).</span>
            <span className="text-xs underline">View alerts →</span>
          </button>
        )}
        {['authority', 'admin'].includes(role) && (
          <SosList data={data} open={open} refresh={refresh} />
        )}
        <Suspense fallback={<p className="quiet py-8">Loading view…</p>}>
          <div key={current === 'incident' ? 'inc-' + id : current} className="dmeas-pop">
            <Screen
              {...{ data, go, open, run, busy, id, refresh, large: true }}
            />
          </div>
        </Suspense>
        {current === 'incident' && ['civilian', 'authority'].includes(role) && (
          <Assist key={id} report={id} />
        )}
        <p className="mt-5 text-xs text-slate-500 lg:hidden">
          Reporting here does not call emergency services. In danger? Call 119.
        </p>
        <footer className="mt-10 pt-5 pb-24 border-t border-edge flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            © {new Date().getFullYear()} DMEAS · Disaster Management &amp; Emergency Alerts System
          </span>
          <span>
            Developed by{' '}
            <strong className="font-semibold text-ink">
              Haleema Mariyam, Romina Fernando &amp; Tishan Maleesha
            </strong>
          </span>
        </footer>
      </main>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [authMode, setAuthMode] = useState('')
  const [recovering, setRecovering] = useState(() =>
    typeof window !== 'undefined' && window.location.hash.includes('type=recovery'),
  )
  useEffect(() => {
    if (!db) return
    const { data } = db.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') {
        setRecovering(true)
      } else if (event === 'SIGNED_IN') {
        setAuthMode('')
      } else if (event === 'SIGNED_OUT') {
        setRecovering(false)
      }
    })
    return () => data.subscription.unsubscribe()
  }, [])
  if (!db)
    return (
      <Welcome>
        <h1>Connect Supabase</h1>
        <p className="quiet">
          Follow README.md to add your project URL and publishable key in .env.local, then restart
          Vite.
        </p>
      </Welcome>
    )
  if (session === undefined)
    return (
      <main className="min-h-dvh bg-[#f6f4ee] grid place-items-center p-8 text-[#063b37] font-semibold">
        Loading DMEAS…
      </main>
    )
  if (session && recovering) return <ResetPassword onDone={() => setRecovering(false)} />
  if (session) return <Shell key={session.user.id} userId={session.user.id} />
  if (authMode) return <Auth initialMode={authMode} onBack={() => setAuthMode('')} />
  return <PublicPortal onAuth={(mode) => setAuthMode(mode)} />
}