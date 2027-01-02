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
  ShieldCheck,
  RefreshCw,
  Plus,
  Truck,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  KeyRound,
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

function Welcome({ children }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_1.05fr] bg-white">
      <section className="bg-ink text-white relative isolate overflow-hidden p-7 sm:p-12 lg:p-16 flex flex-col justify-between gap-12">
        <Brand />
        <div
          className="hidden lg:block absolute w-[125%] aspect-square -top-1/4 left-[15%] -z-10"
          aria-hidden="true"
        >
          <svg className="size-full" viewBox="0 0 500 500" fill="none">
            <defs>
              <radialGradient id="glow">
                <stop stopColor="#008f81" stopOpacity=".55" />
                <stop offset="1" stopColor="#003f45" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="250" cy="250" r="250" fill="url(#glow)" />
            {[42, 84, 126, 168, 210, 252].map((r) => (
              <circle
                key={r}
                cx="250"
                cy="250"
                r={r}
                stroke="#5fe5c6"
                opacity=".24"
                strokeDasharray={r === 126 ? '3 3' : undefined}
              />
            ))}
            <path
             d="M0 250H500 M250 0V500 M70 70L430 430 M70 430L430 70"
              stroke="#5fe5c6"
              opacity=".12"
            />
            {[
              [250, 250],
              [315, 196],
              [126, 274],
              [134, 129],
              [335, 344],
            ].map(([cx, cy]) => (
              <g key={cx}>
                <circle cx={cx} cy={cy} r="10" fill="#5fe5c6" opacity=".16" />
                <circle cx={cx} cy={cy} r="4" fill="#5fe5c6" />
              </g>
            ))}
          </svg>
        </div>
        <div className="max-w-lg">
          <div className="tag text-teal-200 mb-4">Sri Lanka / Community reporting</div>
          <p className="text-3xl sm:text-4xl xl:text-5xl leading-[1.12] tracking-tight font-bold">
            Disaster Management
            <br />& Emergency Alerts
          </p>
          <p className="text-lg text-slate-200 mt-5 hidden sm:block">
            Report an incident, follow the response and find nearby shelters.
          </p>
        </div>
        <p className="text-sm text-slate-300 hidden lg:block">
          If life is in danger, call 119, 1990 or 110.
        </p>
      </section>
      <section className="grid place-items-center p-6 md:p-12">
        <div className="w-full max-w-sm stack gap-6">{children}</div>
      </section>
    </main>
  )
}
function Auth({ initialMode = 'signin', onBack }) {
  const [mode, setMode] = useState(initialMode),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState(''),
    [isError, setIsError] = useState(false)

  const register = mode === 'register'
  const forgot = mode === 'forgot'

  async function send(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget),
      email = String(f.get('email') || '').trim(),
      password = String(f.get('password') || '')

    if (forgot) {
      if (!email) {
        setIsError(true)
        setMessage('Enter the email address linked to your DMEAS account.')
        return
      }
      setPending(true)
      setMessage('')
      setIsError(false)
      try {
        const { error } = await db.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        })
        if (error) throw error
        setMessage(
          'Password reset link sent! Check your email inbox (and Spam/Junk folder), then open the link to set a new password.',
        )
      } catch (err) {
        setIsError(true)
        setMessage(err.message)
      } finally {
        setPending(false)
      }
      return
    }

    if (register && (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password))) {
      setIsError(true)
      setMessage('Use at least 8 characters with both letters and numbers.')
      return
    }
    setPending(true)
    setMessage('')
    setIsError(false)
    try {
      const { data, error } = register
        ? await db.auth.signUp({
            email,
            password,
            options: {
              data: { full_name: f.get('name').trim(), phone: f.get('phone').trim() },
              emailRedirectTo: location.origin,
            },
          })
        : await db.auth.signInWithPassword({ email, password })
      if (error) throw error
      if (!data.session) {
        setMode('signin')
        setMessage('Check your email for the confirmation link, then sign in.')
      }
    } catch (err) {
      setIsError(true)
      setMessage(err.message)
    } finally {
      setPending(false)
    }
  }

  return (
    <Welcome>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="link line justify-self-start text-sm -mb-2"
        >
          <ArrowLeft size={16} />
          Back to public portal
        </button>
      )}
      <div>
        <h1>
          {forgot ? 'Reset your password' : register ? 'Create an account' : 'Sign in'}
        </h1>
        <p className="quiet mt-2">
          {forgot
            ? 'Enter your account email and we will send you a secure password recovery link.'
            : register
              ? 'New members join as civilians.'
              : 'Use your DMEAS email and password.'}
        </p>
      </div>
      <form onSubmit={send} className="stack gap-5" key={mode}>
        {register && (
          <label>
            Full name
            <input name="name" required maxLength={100} autoComplete="name" />
          </label>
        )}
        {register && (
          <label>
            Mobile number (for SMS alerts)
            <input name="phone" type="tel" required pattern="[+0-9 ]{9,15}" autoComplete="tel" />
          </label>
        )}
        <label>
          Email address
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
          />
        </label>
        {!forgot && (
          <label>
            Password
            <input
              type="password"
              name="password"
              required
              minLength={register ? 8 : 1}
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder={
                register ? 'At least 8 characters (letters + numbers)' : 'Enter your password'
              }
            />
          </label>
        )}
        {message && (
          <p
            role="status"
            className={
              'rounded-xl p-3 text-sm border ' +
              (isError
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-teal-50 border-teal-200 text-teal-950')
            }
          >
            {message}
          </p>
        )}
        <button disabled={pending} className="action py-3">
          {pending
            ? 'Please wait…'
            : forgot
              ? 'Send reset link'
              : register
                ? 'Create account'
                : 'Sign in'}{' '}
          <ArrowRight size={18} />
        </button>
      </form>
      {mode === 'signin' && (
        <button
          type="button"
          className="link justify-self-start"
          onClick={() => {
            setMode('forgot')
            setMessage('')
            setIsError(false)
          }}
        >
          Forgot password?
        </button>
      )}
      <button
        type="button"
        className="link justify-self-start"
        onClick={() => {
          setMode(mode === 'signin' ? 'register' : 'signin')
          setMessage('')
          setIsError(false)
        }}
      >
        {mode === 'signin' ? 'New to DMEAS? Create an account' : 'Back to sign in'}
      </button>
      <div className="line flex-nowrap border-t border-edge pt-5 text-slate-500 text-xs">
        <ShieldCheck size={19} className="shrink-0" />
        Reporting here does not call emergency services.
      </div>
    </Welcome>
  )
}

function ResetPassword({ onDone }) {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)

  async function save(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const password = String(f.get('password') || '')
    const confirm = String(f.get('confirm') || '')
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setIsError(true)
      setMessage('Use at least 8 characters with both letters and numbers.')
      return
    }
    if (password !== confirm) {
      setIsError(true)
      setMessage('Passwords do not match. Please type the same password twice.')
      return
    }
    setPending(true)
    setMessage('')
    setIsError(false)
    try {
      const { error } = await db.auth.updateUser({ password })
      if (error) throw error
      void db.rpc('dmeas_log_auth', { p_event: 'password_change' }).then(
        () => {},
        () => {},
      )
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search)
      }
      setMessage('Password updated successfully! Opening your DMEAS workspace…')
      setTimeout(onDone, 900)
    } catch (err) {
      setIsError(true)
      setMessage(err.message)
    } finally {
      setPending(false)
    }
  }

  return (
    <Welcome>
      <div className="stack gap-2">
        <span className="inline-flex items-center gap-2 self-start rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-xs font-semibold text-sea">
          <KeyRound size={14} />
          Password recovery verified
        </span>
        <h1>Choose a new password</h1>
        <p className="quiet">
          Enter a new password for your DMEAS account (minimum 8 characters with letters and
          numbers).
        </p>
      </div>
      <form onSubmit={save} className="stack gap-4">
        <label>
          New password
          <input
            type="password"
            name="password"
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="At least 8 characters (letters + numbers)"
          />
        </label>
        <label>
          Confirm new password
          <input
            type="password"
            name="confirm"
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="Re-enter your new password"
          />
        </label>
        {message && (
          <p
            role="status"
            className={
              'rounded-xl p-3 text-sm border ' +
              (isError
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-teal-50 border-teal-200 text-teal-950')
            }
          >
            {message}
          </p>
        )}
        <button disabled={pending} className="action py-3">
          {pending ? 'Updating password…' : 'Save new password'} <ArrowRight size={18} />
        </button>
      </form>
      <button type="button" className="link justify-self-start" onClick={onDone}>
        Skip and continue to workspace
      </button>
    </Welcome>
  )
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
        <footer className="mt-10 pt-5 pb-6 border-t border-edge flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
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