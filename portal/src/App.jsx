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
  BookOpen,
  Activity,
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
  safety: ['Safety guide', BookOpen],
}
function navigation(role) {
  if (role === 'responder')
    return ['home', 'assignments', 'messages', 'preparedness', 'map', 'shelters', 'profile']
  if (role === 'department')
    return ['home', 'reports', 'teams', 'analytics', 'messages', 'preparedness', 'map', 'shelters', 'profile']
  const items = ['home', 'reports', 'messages', 'preparedness', 'map', 'alerts', 'shelters']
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
      'bg-sky-50 text-sky-800',
    ],
    [
      'Pending review',
      data.reports.filter((i) => i.stage === 'pending').length,
      Activity,
      'bg-amber-50 text-amber-800',
    ],
    ['Active alerts', data.alerts.filter((a) => a.active).length, Bell, 'bg-rose-50 text-rose-700'],
    [
      'Open shelters',
      data.shelters.filter((s) => s.kind === 'Shelter' && s.open && s.capacity > s.occupied).length,
      House,
      'bg-teal-50 text-teal-800',
    ],
  ]
  return (
    <div className="stack gap-5">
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
      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <section className="panel p-4 stack">
          <div className="line justify-between">
            <h2>Area overview</h2>
            <button className="link" onClick={() => go('map')}>
              Open map ↗
            </button>
          </div>
          <IncidentMap data={data} />
        </section>
        <section className="panel overflow-hidden">
          <div className="line justify-between p-4">
            <h2>Recent reports</h2>
            <button className="link" onClick={() => go('reports')}>
              View all
            </button>
          </div>
          <ReportList items={data.reports.slice(0, 3)} open={open} />
        </section>
      </div>
      {civil && (
        <section className="panel pad line justify-between">
          <div className="stack gap-1">
            <h2>{data.place?.label || 'Set your alert location'}</h2>
            <p className="quiet">
              {data.place?.alerts
                ? 'Nearby alerts enabled'
                : 'Choose where to receive nearby alerts and find shelters.'}
            </p>
            </div>
          <button className="soft" onClick={() => go('location')}>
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
    safety: SafetyGuidelines,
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
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[235px_minmax(0,1fr)]">
      <aside className="bg-ink text-white p-4 lg:p-5 lg:pb-20 lg:sticky top-0 lg:h-dvh flex flex-col lg:overflow-y-auto">
        <div className="line justify-between">
          <Brand />
          <button aria-label="Sign out" className="lg:hidden p-2" onClick={signOut}>
            <LogOut size={18} />
          </button>
        </div>
        <div className="tag text-teal-200 mt-10 mb-4 hidden lg:block">{roleLabel}</div>
        <label className="lg:hidden pt-3">
          <span className="sr-only">Navigate</span>
          <select
            aria-label="Navigate"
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
              <option key={k} value={k}>
                {pages[k][0]}
                {k === 'alerts' && role === 'civilian' && unread > 0 ? ' (' + unread + ')' : ''}
              </option>
            ))}
          </select>
        </label>
        <nav className="hidden lg:grid gap-1">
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
                  'flex items-center gap-3 px-3 py-3 rounded-lg whitespace-nowrap text-left font-medium ' +
                  (active ? 'bg-teal-300/15 text-teal-200' : 'hover:bg-white/10 text-slate-200')
                }
              >
                <Icon size={18} />
                {title}
                {k === 'alerts' && role === 'civilian' && unread > 0 && (
                  <span className="bg-rose-600 text-white rounded-full px-2 ml-auto">{unread}</span>
                )}
              </button>
            )
          })}
        </nav>
        <div className="hidden lg:grid mt-auto pt-8 gap-4">
          <p className="text-xs text-slate-300">
            In danger? Call 119, 1990 or 110.
          </p>
          <div className="border-t border-white/20 pt-4 line flex-nowrap">
            <button
              type="button"
              onClick={() => go('profile')}
              className="mr-auto min-w-0 text-left hover:opacity-85"
              title="Open my profile"
            >
              <h3 className="truncate">{data.me.name}</h3>
              <span className="text-xs text-teal-200">{readable(role)}</span>
            </button>
            <button aria-label="Sign out" onClick={signOut} title="Sign out">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
      <main className="p-4 sm:p-7 xl:p-10 pb-24 w-full min-w-0 max-w-[1560px] mx-auto">
        <header className="line justify-between mb-6 gap-4">
          <div>
            <div className="tag text-sea mb-2">{readable(role)} · Sri Lanka</div>
            <h1>{pages[current][0]}</h1>
            </div>
          <div className="line">
            <span
              className={
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border ' +
                (!online
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : realtimeLive
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-edge bg-white text-slate-600')
              }
              title={
                !online
                  ? 'No internet connection — showing cached data'
                  : realtimeLive
                    ? 'Real-time push notifications connected'
                    : 'Connected with automatic 15-second sync'
              }
            >
              {online ? <Wifi size={14} /> : <WifiOff size={14} />}
              {!online ? 'Offline' : realtimeLive ? 'Live' : 'Synced'}
            </span>
            <button
              className="soft"
              title="Refresh"
              aria-label="Refresh"
              onClick={() => {
                fail('')
                refresh()
              }}
            >
              <RefreshCw size={18} />
            </button>
            {canReport && current !== 'report' && (
              <button className="action" onClick={() => go('report')}>
                <Plus size={17} />
                Report incident
              </button>
            )}
          </div>
        </header>
        {!online && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 p-4 mb-4 text-sm text-amber-950"
          >
            <b>You are offline.</b> Showing your last synced workspace snapshot. New submissions
            will resume automatically when your connection returns — in a life-threatening
            emergency, call <b>119</b>, <b>1990</b>, <b>110</b>, or <b>117</b>.
          </div>
        )}
        {(error || notice) && (
          <button
            className={
              'sticky top-3 z-20 shadow-lg flex gap-2 rounded-xl mb-4 p-4 text-white text-left ' +
              (error ? 'bg-rose-800' : 'bg-sea')
            }
            role="status"
            onClick={() => {
              tell('')
              fail('')
            }}
          >
            {error ? <CircleAlert className="shrink-0" size={20} /> : <CheckCircle size={20} />}
            {error || notice} ×
          </button>
          )}
        {role === 'civilian' && unread > 0 && current !== 'alerts' && (
          <button
            className="panel pad mb-4 w-full text-left font-semibold text-amber-900"
            onClick={() => go('alerts')}
          >
            You have {unread} unread active alert(s). View alerts →
          </button>
        )}
        {['authority', 'admin'].includes(role) && (
          <SosList data={data} open={open} refresh={refresh} />
        )}
        <Suspense fallback={<p className="quiet">Loading view…</p>}>
          <Screen
            key={current === 'incident' ? id : current}
            {...{ data, go, open, run, busy, id, refresh, large: true }}
          />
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
  if (session === undefined) return <main className="p-8">Loading DMEAS…</main>
  if (session && recovering) return <ResetPassword onDone={() => setRecovering(false)} />
  if (session) return <Shell key={session.user.id} userId={session.user.id} />
  if (authMode) return <Auth initialMode={authMode} onBack={() => setAuthMode('')} />
  return <PublicPortal onAuth={(mode) => setAuthMode(mode)} />
}