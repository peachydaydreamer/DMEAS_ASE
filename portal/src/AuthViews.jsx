import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  CircleAlert,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  RadioTower,
  Shield,
  ShieldCheck,
  Siren,
  Truck,
  User,
  UserCheck,
} from 'lucide-react'
import { db } from './api'

const ROLES_PREVIEW = [
  {
    id: 'civilian',
    label: 'Civilian',
    badge: 'Open Registration',
    Icon: User,
    headline: 'Report hazards fast & receive nearby alerts',
    points: [
      'Pin exact GPS location and attach photos or videos',
      'Receive real-time nearby alerts & open shelter distances',
      'Track reports, message officers & earn readiness badges',
    ],
  },
  {
    id: 'authority',
    label: 'Authority',
    badge: 'Verified Officer',
    Icon: Shield,
    headline: 'Verify incidents & broadcast public warnings',
    points: [
      'Confirm incoming SOS phone calls and dispatch emergencies',
      'Trigger automatic geo-targeted alerts to nearby civilians',
      'Monitor islandwide analytics, shelters & interagency comms',
    ],
  },
  {
    id: 'department',
    label: '5 Dept Portals',
    badge: 'Police · Fire · Medical · Local · DMC',
    Icon: Building2,
    headline: 'Specialized multi-agency incident dispatch',
    points: [
      'Dedicated portals for all 5 Sri Lankan response agencies',
      'Assign one or more field response teams per verified case',
      'Collaborate in the pinned Inter-Agency Command Room',
    ],
  },
  {
    id: 'responder',
    label: 'Responder',
    badge: 'Field Unit',
    Icon: Truck,
    headline: 'Live GPS tracking & 6-stage field updates',
    points: [
      'Accept team dispatches & inspect incident evidence on site',
      'Stream live unit GPS coordinates onto the command map',
      'Update status from En Route through Response Completed',
    ],
  },
  {
    id: 'admin',
    label: 'Admin',
    badge: 'System Control',
    Icon: UserCheck,
    headline: 'Role-based security & tamper-evident logs',
    points: [
      'Assign officer, department & responder accounts securely',
      'Control access status with mandatory audit reasons',
      'Review and export append-only authentication & activity logs',
    ],
  },
]

const AUTH_HOTLINES = [
  ['Police', '119'],
  ['Fire', '110'],
  ['Suwa Seriya', '1990'],
  ['DMC', '117'],
]

function passwordStats(value) {
  const hasLen = value.length >= 8
  const hasLetter = /[A-Za-z]/.test(value)
  const hasNumber = /[0-9]/.test(value)
  const hasBonus =
    value.length >= 12 ||
    /[^A-Za-z0-9]/.test(value) ||
    (/[a-z]/.test(value) && /[A-Z]/.test(value))
  const score = [hasLen, hasLetter, hasNumber, hasBonus && hasLen].filter(Boolean).length
  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong']
  const colors = ['', 'bg-rose-500', 'bg-amber-500', 'bg-teal-500', 'bg-emerald-600']
  const textColors = ['', 'text-rose-700', 'text-amber-700', 'text-teal-700', 'text-emerald-700']
  return {
    hasLen,
    hasLetter,
    hasNumber,
    hasBonus,
    score,
    valid: hasLen && hasLetter && hasNumber,
    label: labels[score],
    barColor: colors[score],
    textColor: textColors[score],
  }
}

export function Welcome({ children, onBack, activeRoleHint = 'civilian' }) {
  const [selectedRole, setSelectedRole] = useState(activeRoleHint)
  const roleInfo = ROLES_PREVIEW.find((r) => r.id === selectedRole) || ROLES_PREVIEW[0]
  const RoleIcon = roleInfo.Icon

  const openEmergencyModal = () => {
    window.dispatchEvent(new CustomEvent('dmeas:open-sos'))
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.02fr_1fr] bg-[#f6f4ee] text-[#072826]">
      {/* Left Interactive Deep Forest Emerald Showcase */}
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-[#052e2b] via-[#063b37] to-[#0b564f] text-white p-6 sm:p-10 lg:p-12 xl:p-16 pb-16 lg:pb-24 flex flex-col justify-between gap-10">
        {/* Atmospheric Emerald Aurora & Topographic Contour Mesh */}
        <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_15%_15%,rgba(45,212,191,0.22),transparent_55%),radial-gradient(ellipse_at_90%_85%,rgba(251,191,36,0.12),transparent_48%)]" />
          <svg
            className="absolute inset-0 w-full h-full opacity-[0.14]"
            viewBox="0 0 800 800"
            preserveAspectRatio="xMidYMid slice"
            fill="none"
          >
            <circle cx="620" cy="180" r="140" stroke="#5eead4" strokeDasharray="5 7" />
            <circle cx="620" cy="180" r="240" stroke="#2dd4bf" strokeOpacity="0.6" />
            <circle cx="620" cy="180" r="350" stroke="#99f6e4" strokeOpacity="0.35" />
            <path
              d="M-60 620 C 160 520, 340 690, 560 590 C 690 530, 770 570, 860 520"
              stroke="#5eead4"
              strokeWidth="1.5"
            />
            <path
              d="M-60 690 C 180 600, 370 760, 590 660 C 710 605, 790 640, 860 600"
              stroke="#2dd4bf"
              strokeWidth="1.2"
              strokeOpacity="0.6"
            />
          </svg>
        </div>

        {/* Top Brand + Live Network Pill */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            disabled={!onBack}
            className="flex items-center gap-2.5 text-left disabled:opacity-100 disabled:cursor-default hover:opacity-90"
          >
            <span className="grid size-10 place-items-center rounded-full bg-teal-400/18 border border-teal-300/30 text-teal-200 shadow-sm shrink-0">
              <RadioTower size={18} />
            </span>
            <span className="leading-tight">
              <span className="flex items-center gap-1.5 font-extrabold text-base tracking-tight text-white">
                DMEAS
                <span className="rounded-md bg-teal-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-200">
                  LK
                </span>
              </span>
              <span className="block text-[11px] text-teal-200/80 font-medium">
                Sri Lanka Alert Network
              </span>
            </span>
          </button>

          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-semibold text-teal-100">
            <span className="relative flex size-2">
              <span className="dmeas-live-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex rounded-full size-2 bg-emerald-400" />
            </span>
            25 Districts Connected
          </span>
        </div>

        {/* Center Editorial Headline + Interactive 5-Role Explorer */}
        <div className="stack gap-6 max-w-xl">
          <div className="stack gap-3">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-teal-200/90">
              Coordinated National Platform
            </span>
            <h2 className="text-3xl sm:text-4xl xl:text-[2.75rem] leading-[1.08] tracking-[-0.03em] font-extrabold text-white">
              Disaster Management &amp;{' '}
              <span className="text-teal-300">Emergency Alerts</span>
            </h2>
            <p className="text-sm sm:text-base text-teal-50/80 leading-relaxed">
              One unified secure login automatically routes you to your dedicated Civilian,
              Authority, Department, Emergency Responder, or Admin dashboard.
            </p>
          </div>

          {/* Interactive Role Switcher */}
          <div className="hidden sm:grid gap-3 rounded-3xl bg-black/20 backdrop-blur-md border border-white/12 p-4 sm:p-5">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Explore DMEAS roles">
              {ROLES_PREVIEW.map((r) => {
                const active = r.id === roleInfo.id
                return (
                  <button
                    key={r.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedRole(r.id)}
                    className={
                      'rounded-full px-3 h-8 text-xs font-bold transition-all duration-200 ' +
                      (active
                        ? 'bg-[#fffdf8] text-[#063b37] shadow-sm scale-[1.03]'
                        : 'bg-white/8 text-teal-100 hover:bg-white/16 hover:text-white')
                    }
                  >
                    {r.label}
                  </button>
                )
              })}
            </div>

            <div key={roleInfo.id} className="dmeas-pop stack gap-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm text-white">
                  <span className="grid size-7 place-items-center rounded-lg bg-teal-400/20 text-teal-200">
                    <RoleIcon size={15} />
                  </span>
                  {roleInfo.headline}
                </div>
                <span className="rounded-full bg-teal-400/15 border border-teal-300/25 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-200">
                  {roleInfo.badge}
                </span>
              </div>
              <ul className="space-y-1.5 text-xs text-teal-50/85">
                {roleInfo.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2">
                    <CheckCircle2 size={14} className="text-emerald-300 shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Emergency Strip + Credits */}
        <div className="stack gap-3 border-t border-white/12 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-teal-200/80 mr-1">
              24/7 Hotlines:
            </span>
            {AUTH_HOTLINES.map(([name, num]) => (
              <a
                key={num}
                href={'tel:' + num}
                className="inline-flex items-center gap-1 rounded-full bg-white/8 hover:bg-white/16 border border-white/12 px-2.5 py-1 text-[11px] font-semibold text-white transition-transform hover:-translate-y-0.5"
              >
                <Phone size={11} className="text-teal-300" />
                {name} <span className="font-mono font-bold text-teal-200">{num}</span>
              </a>
            ))}
          </div>
          <p className="text-[11px] text-teal-200/65">
            Developed by Haleema Mariyam, Romina Fernando &amp; Tishan Maleesha
          </p>
        </div>
      </section>

      {/* Right Warm Ivory Interactive Auth Surface */}
      <section className="relative flex flex-col justify-center items-center p-5 sm:p-8 md:p-12 pb-24 lg:pb-20">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_80%_10%,rgba(13,148,136,0.09),transparent_55%),radial-gradient(ellipse_at_15%_90%,rgba(217,119,6,0.07),transparent_50%)]"
          aria-hidden="true"
        />

        <div className="relative z-10 w-full max-w-md stack gap-4">
          {/* Top Return & Quick SOS Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/90 hover:bg-white border border-[#063b37]/12 px-3.5 h-9 text-xs font-bold text-[#063b37] shadow-xs hover:-translate-x-0.5"
              >
                <ArrowLeft size={14} />
                Back to Public Portal
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={openEmergencyModal}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 px-3.5 h-9 text-xs font-bold transition-colors"
            >
              <Siren size={14} />
              Emergency SOS
            </button>
          </div>

          {/* Elevated Warm White Form Card */}
          <div className="dmeas-pop rounded-[28px] bg-white border border-[#063b37]/10 shadow-[0_24px_60px_rgba(6,59,55,0.09)] p-6 sm:p-8 stack gap-5">
            {children}
          </div>
        </div>
      </section>
    </main>
  )
}

function PasswordInput({
  name,
  label,
  value,
  onChange,
  required = true,
  minLength = 1,
  autoComplete,
  placeholder,
}) {
  const [visible, setVisible] = useState(false)
  return (
    <label className="text-xs font-bold text-[#072826]">
      <span>{label}</span>
      <div className="relative">
        <Lock
          size={15}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          type={visible ? 'text' : 'password'}
          name={name}
          value={value}
          onChange={onChange}
          required={required}
          minLength={minLength}
          autoComplete={autoComplete}
          placeholder={placeholder}
          className="pl-10 pr-11 rounded-xl border-[#063b37]/18 bg-[#faf8f3] focus:bg-white focus:border-[#0d9488] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-2 top-1/2 -translate-y-1/2 grid size-8 place-items-center rounded-lg text-slate-500 hover:text-[#063b37] hover:bg-slate-100"
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </label>
  )
}

function PasswordStrengthMeter({ value }) {
  const stats = useMemo(() => passwordStats(value), [value])
  if (!value) return null

  return (
    <div className="rounded-2xl bg-[#faf8f3] border border-[#063b37]/10 p-3.5 stack gap-2.5 dmeas-pop">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-600">Password strength</span>
        <span className={`font-bold ${stats.textColor}`}>{stats.label}</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={
              'h-1.5 rounded-full transition-all duration-300 ' +
              (stats.score >= step ? stats.barColor : 'bg-slate-200')
            }
          />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
        {[
          [stats.hasLen, '8+ characters'],
          [stats.hasLetter, 'Letters (A–Z)'],
          [stats.hasNumber, 'Numbers (0–9)'],
          [stats.hasBonus, 'Mixed case / symbol'],
        ].map(([ok, text]) => (
          <span
            key={text}
            className={
              'inline-flex items-center gap-1.5 font-medium ' +
              (ok ? 'text-emerald-700' : 'text-slate-500')
            }
          >
            <CheckCircle2 size={12} className={ok ? 'text-emerald-600' : 'text-slate-300'} />
            {text}
          </span>
        ))}
      </div>
    </div>
  )
}

export function Auth({ initialMode = 'signin', onBack }) {
  const [mode, setMode] = useState(initialMode)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const [passwordValue, setPasswordValue] = useState('')

  const register = mode === 'register'
  const forgot = mode === 'forgot'

  function switchMode(next) {
    setMode(next)
    setMessage('')
    setIsError(false)
    setPasswordValue('')
  }

  async function send(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const email = String(f.get('email') || '').trim()
    const password = String(f.get('password') || '')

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

    if (register && !passwordStats(password).valid) {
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
              data: {
                full_name: String(f.get('name') || '').trim(),
                phone: String(f.get('phone') || '').trim(),
              },
              emailRedirectTo: location.origin,
            },
          })
        : await db.auth.signInWithPassword({ email, password })
      if (error) throw error
      if (!data.session) {
        setMode('signin')
        setPasswordValue('')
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
    <Welcome onBack={onBack} activeRoleHint={register ? 'civilian' : 'authority'}>
      {/* Interactive Segmented Mode Switcher */}
      {!forgot ? (
        <div
          className="grid grid-cols-2 rounded-full bg-[#f4f1e8] border border-[#063b37]/10 p-1"
          role="tablist"
          aria-label="Account access mode"
        >
          {[
            ['signin', 'Sign In'],
            ['register', 'Create Account'],
          ].map(([k, label]) => {
            const active = mode === k
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchMode(k)}
                className={
                  'rounded-full h-10 text-xs sm:text-sm font-bold transition-all duration-200 ' +
                  (active
                    ? 'bg-[#063b37] text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#063b37]')
                }
              >
                {label}
              </button>
            )
          })}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => switchMode('signin')}
          className="inline-flex items-center gap-1.5 self-start text-xs font-bold text-[#063b37] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to Sign In
        </button>
      )}

      {/* Heading */}
      <div key={'head-' + mode} className="dmeas-pop stack gap-1">
        <h1 className="text-2xl sm:text-[1.7rem] font-extrabold tracking-tight text-[#072826]">
          {forgot
            ? 'Reset your password'
            : register
              ? 'Join DMEAS Sri Lanka'
              : 'Welcome back'}
        </h1>
        <p className="quiet text-xs sm:text-sm">
          {forgot
            ? 'Enter the email address on your account and we will send you a secure recovery link.'
            : register
              ? 'Create a free Civilian account for real-time nearby alerts, reporting & readiness badges.'
              : 'Sign in with your DMEAS email and password — officers & responders route automatically.'}
        </p>
      </div>

      {/* Interactive Form */}
      <form onSubmit={send} className="stack gap-4 dmeas-pop" key={mode}>
        {register && (
          <label className="text-xs font-bold text-[#072826]">
            <span>Full name</span>
            <div className="relative">
              <User
                size={15}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                name="name"
                required
                maxLength={100}
                autoComplete="name"
                placeholder="e.g. Nimal Perera"
                className="pl-10 rounded-xl border-[#063b37]/18 bg-[#faf8f3] focus:bg-white focus:border-[#0d9488] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </label>
        )}

        {register && (
          <label className="text-xs font-bold text-[#072826]">
            <span>Mobile number (for SMS alerts)</span>
            <div className="relative">
              <Phone
                size={15}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                name="phone"
                type="tel"
                required
                pattern="[+0-9 ]{9,15}"
                autoComplete="tel"
                placeholder="07X XXX XXXX"
                className="pl-10 rounded-xl border-[#063b37]/18 bg-[#faf8f3] focus:bg-white focus:border-[#0d9488] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </label>
        )}

        <label className="text-xs font-bold text-[#072826]">
          <span>Email address</span>
          <div className="relative">
            <Mail
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              className="pl-10 rounded-xl border-[#063b37]/18 bg-[#faf8f3] focus:bg-white focus:border-[#0d9488] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
        </label>

        {!forgot && (
          <div className="stack gap-2">
            <PasswordInput
              name="password"
              label="Password"
              value={passwordValue}
              onChange={(e) => setPasswordValue(e.target.value)}
              minLength={register ? 8 : 1}
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder={
                register ? 'At least 8 characters (letters + numbers)' : 'Enter your password'
              }
            />
            {mode === 'signin' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="text-xs font-semibold text-[#0d7a71] hover:text-[#063b37] hover:underline"
                >
                  Forgot your password?
                </button>
              </div>
            )}
            {register && <PasswordStrengthMeter value={passwordValue} />}
          </div>
        )}

        {message && (
          <div
            role="status"
            className={
              'dmeas-pop flex items-start gap-2.5 rounded-2xl p-3.5 text-xs sm:text-sm border ' +
              (isError
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-teal-50 border-teal-200 text-teal-950')
            }
          >
            {isError ? (
              <CircleAlert size={17} className="shrink-0 text-rose-600 mt-0.5" />
            ) : (
              <CheckCircle2 size={17} className="shrink-0 text-teal-700 mt-0.5" />
            )}
            <span>{message}</span>
          </div>
        )}

        <button
          disabled={pending}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#063b37] hover:bg-[#094f49] text-white h-12 px-6 text-sm font-extrabold shadow-[0_10px_24px_rgba(6,59,55,0.22)] hover:scale-[1.01] active:scale-[0.98]"
        >
          {pending ? (
            <>
              <Loader2 size={17} className="animate-spin" />
              Please wait…
            </>
          ) : (
            <>
              {forgot ? 'Send Recovery Link' : register ? 'Create Civilian Account' : 'Sign In'}
              <ArrowRight size={17} />
            </>
          )}
        </button>
      </form>

      {/* Safety Notice Footer inside Card */}
      <div className="flex items-start gap-2.5 border-t border-[#063b37]/10 pt-4 text-xs text-slate-500">
        <ShieldCheck size={17} className="shrink-0 text-[#0d7a71] mt-0.5" />
        <span>
          Reporting online does not dial emergency services. If life is in immediate danger, call{' '}
          <a href="tel:119" className="font-mono font-bold text-rose-700 hover:underline">
            119
          </a>{' '}
          or{' '}
          <a href="tel:1990" className="font-mono font-bold text-emerald-800 hover:underline">
            1990
          </a>
          .
        </span>
      </div>
    </Welcome>
  )
}

export function ResetPassword({ onDone }) {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')

  const matches = confirm.length > 0 && password === confirm

  async function save(e) {
    e.preventDefault()
    if (!passwordStats(password).valid) {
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
        <span className="inline-flex items-center gap-2 self-start rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-xs font-bold text-[#063b37]">
          <KeyRound size={14} />
          Password recovery verified
        </span>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#072826]">
          Choose a new password
        </h1>
        <p className="quiet text-xs sm:text-sm">
          Enter a new password for your DMEAS account (minimum 8 characters with letters and
          numbers).
        </p>
      </div>

      <form onSubmit={save} className="stack gap-4">
        <PasswordInput
          name="password"
          label="New password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          autoComplete="new-password"
          placeholder="At least 8 characters (letters + numbers)"
        />
        <PasswordStrengthMeter value={password} />

        <div className="stack gap-1.5">
          <PasswordInput
            name="confirm"
            label="Confirm new password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            minLength={8}
            autoComplete="new-password"
            placeholder="Re-enter your new password"
          />
          {confirm.length > 0 && (
            <span
              className={
                'inline-flex items-center gap-1.5 text-xs font-semibold ' +
                (matches ? 'text-emerald-700' : 'text-rose-700')
              }
            >
              {matches ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}
              {matches ? 'Passwords match' : 'Passwords do not match yet'}
            </span>
          )}
        </div>

        {message && (
          <div
            role="status"
            className={
              'dmeas-pop flex items-start gap-2.5 rounded-2xl p-3.5 text-xs sm:text-sm border ' +
              (isError
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-teal-50 border-teal-200 text-teal-950')
            }
          >
            {isError ? (
              <CircleAlert size={17} className="shrink-0 text-rose-600 mt-0.5" />
            ) : (
              <CheckCircle2 size={17} className="shrink-0 text-teal-700 mt-0.5" />
            )}
            <span>{message}</span>
          </div>
        )}

        <button
          disabled={pending}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#063b37] hover:bg-[#094f49] text-white h-12 px-6 text-sm font-extrabold shadow-[0_10px_24px_rgba(6,59,55,0.22)] hover:scale-[1.01] active:scale-[0.98]"
        >
          {pending ? (
            <>
              <Loader2 size={17} className="animate-spin" />
              Updating password…
            </>
          ) : (
            <>
              Save New Password
              <ArrowRight size={17} />
            </>
          )}
        </button>
      </form>

      <button
        type="button"
        className="text-xs font-bold text-[#0d7a71] hover:text-[#063b37] hover:underline justify-self-start"
        onClick={onDone}
      >
        Skip and continue to workspace
      </button>
    </Welcome>
  )
}