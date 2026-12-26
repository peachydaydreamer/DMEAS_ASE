import { useCallback, useEffect, useState } from 'react'
import { Award, Check, KeyRound, MapPin, Save, ShieldCheck, User } from 'lucide-react'
import { db, readable, when } from './api'
import { Badge } from './ui'

const AVATAR_COLORS = [
  '#006d66',
  '#1f487e',
  '#0f766e',
  '#7c3aed',
  '#b45309',
  '#be123c',
]

function getLevel(xp) {
  if (xp >= 1000) return { level: 6, title: 'Resilience Champion', min: 1000, next: null }
  if (xp >= 700) return { level: 5, title: 'Crisis Coordinator', min: 700, next: 1000 }
  if (xp >= 450) return { level: 4, title: 'First Aid Ready', min: 450, next: 700 }
  if (xp >= 250) return { level: 3, title: 'Safety Guardian', min: 250, next: 450 }
  if (xp >= 100) return { level: 2, title: 'Prepared Citizen', min: 100, next: 250 }
  return { level: 1, title: 'Community Watch', min: 0, next: 100 }
}

function initials(name) {
  return (name || 'M')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('')
}

export function Profile({ data, go, refresh }) {
  const [info, setInfo] = useState(null)
  const [color, setColor] = useState('#006d66')
  const [showLb, setShowLb] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [pwMsg, setPwMsg] = useState('')
  const [pwBusy, setPwBusy] = useState(false)

  const load = useCallback(async () => {
    if (!db) return
    const { data: res, error: err } = await db.rpc('dmeas_profile_get')
    if (err) {
      setError(err.message)
      return
    }
    setInfo(res)
    setColor(res.profile.avatar_color || '#006d66')
    setShowLb(res.profile.show_on_leaderboard ?? true)
    setError('')
  }, [])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  async function saveProfile(e) {
    e.preventDefault()
    if (!db) return
    const f = new FormData(e.currentTarget)
    setSaving(true)
    setNotice('')
    setError('')
    const { data: res, error: err } = await db.rpc('dmeas_profile_update', {
      payload: {
        name: String(f.get('name') || '').trim(),
        phone: String(f.get('phone') || '').trim(),
        district: String(f.get('district') || '').trim(),
        address: String(f.get('address') || '').trim(),
        emergency_contact_name: String(f.get('emergency_contact_name') || '').trim(),
        emergency_contact_phone: String(f.get('emergency_contact_phone') || '').trim(),
        avatar_color: color,
        show_on_leaderboard: showLb,
      },
    })
    setSaving(false)
    if (err) {
      setError(err.message)
      return
    }
    setInfo(res)
    await refresh?.()
    setNotice('Profile saved! Keep your details up to date for faster emergency response.')
  }

  async function changePassword(e) {
    e.preventDefault()
    if (!db) return
    const form = e.currentTarget
    const f = new FormData(form)
    const p1 = String(f.get('password') || '')
    const p2 = String(f.get('confirm') || '')
    if (p1 !== p2) {
      setPwMsg('Passwords do not match.')
      return
    }
    setPwBusy(true)
    setPwMsg('')
    const { error: err } = await db.auth.updateUser({ password: p1 })
    setPwBusy(false)
    if (err) {
      setPwMsg(err.message)
      return
    }
    form.reset()
    setPwMsg('✅ Password updated successfully.')
  }

  if (!info && !error) {
    return (
      <section className="panel pad">
        <p className="quiet">Loading your profile…</p>
      </section>
    )
  }

  if (!info) {
    return (
      <section className="panel pad stack">
        <p role="alert" className="text-rose-800">
          {error}
        </p>
      </section>
    )
  }

  const { profile, stats, gamify } = info
  const lvl = getLevel(gamify.xp || 0)
  const profileComplete =
    Boolean(profile.phone) && Boolean(profile.district) && Boolean(profile.emergency_contact_phone)

  return (
    <div className="stack gap-5">
      <section className="panel pad flex flex-wrap items-center gap-5">
        <div
          className="size-16 rounded-2xl grid place-items-center text-white text-2xl font-bold shrink-0 shadow-xs"
          style={{ backgroundColor: color }}
        >
          {initials(profile.name)}
        </div>
        <div className="mr-auto min-w-0 stack gap-1">
          <div className="line">
            <h2>{profile.name}</h2>
            <Badge value={profile.role} />
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-amber-100 text-amber-900">
              <Award size={14} />
              Level {lvl.level} · {lvl.title} ({gamify.xp} XP)
            </span>
          </div>
          <p className="quiet break-all">{profile.email}</p>
          <small>
            Member since {when(profile.created)}
            {profile.team_name ? ` · Team: ${profile.team_name} (${profile.team_department})` : ''}
          </small>
        </div>
        <button className="action" onClick={() => go('preparedness')}>
          <Award size={17} />
          Open Readiness Hub
        </button>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="panel p-4 stack gap-1">
          <small>Readiness XP</small>
          <strong className="text-2xl">{gamify.xp}</strong>
          <small>Level {lvl.level}</small>
        </div>
        <div className="panel p-4 stack gap-1">
          <small>Kit Checklist</small>
          <strong className="text-2xl">{Math.round(((gamify.checklist?.length || 0) / 12) * 100)}%</strong>
          <small>{gamify.checklist?.length || 0} of 12 items</small>
        </div>
        <div className="panel p-4 stack gap-1">
          <small>Daily Streak</small>
          <strong className="text-2xl">🔥 {gamify.streak || 0}</strong>
          <small>{gamify.checked_in_today ? 'Checked in today' : 'Check in on Readiness Hub'}</small>
        </div>
        <div className="panel p-4 stack gap-1">
          <small>
            {profile.role === 'responder'
              ? 'Completed missions'
              : profile.role === 'authority'
                ? 'Incidents reviewed'
                : 'Verified reports'}
          </small>
          <strong className="text-2xl">
            {profile.role === 'responder'
              ? stats.missions_completed
              : profile.role === 'authority'
                ? stats.reviews_done
                : stats.verified_reports}
          </strong>
          <small>
            {profile.role === 'civilian'
              ? `${stats.reports_submitted} total submitted`
              : readable(profile.role)}
          </small>
        </div>
      </div>

      {notice && (
        <p role="status" className="panel pad bg-teal-50 border-teal-300 text-teal-950 font-medium">
          ✅ {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="panel pad bg-rose-50 border-rose-300 text-rose-900 font-medium">
          {error}
        </p>
      )}

      <div className="grid xl:grid-cols-[1.4fr_1fr] gap-5 items-start">
        <form key={profile.name + profile.phone} onSubmit={saveProfile} className="panel pad stack">
          <div className="line justify-between">
            <div className="line">
              <User size={18} className="text-sea" />
              <h2>Edit profile details</h2>
            </div>
            {profileComplete ? (
              <span className="text-xs font-semibold text-teal-800 bg-teal-100 px-2.5 py-1 rounded-md">
                +50 XP Profile Complete
              </span>
            ) : (
              <span className="text-xs font-semibold text-amber-900 bg-amber-100 px-2.5 py-1 rounded-md">
                Complete phone, district & emergency contact for +50 XP
              </span>
            )}
          </div>

          <div className="pair">
            <label>
              Full name
              <input name="name" required minLength={2} maxLength={100} defaultValue={profile.name} />
            </label>
            <label>
              Mobile number
              <input
                name="phone"
                type="tel"
                maxLength={15}
                placeholder="07X XXX XXXX"
                defaultValue={profile.phone}
              />
            </label>
          </div>

          <div className="pair">
            <label>
              District
              <input
                name="district"
                maxLength={80}
                placeholder="e.g. Colombo"
                defaultValue={profile.district}
              />
            </label>
            <label>
              Home address / landmark
              <input
                name="address"
                maxLength={200}
                placeholder="Nearest road or landmark"
                defaultValue={profile.address}
              />
            </label>
          </div>

          <div className="border-t border-edge pt-4 stack gap-3">
            <h3>Emergency contact (ICE)</h3>
            <div className="pair">
              <label>
                Contact name
                <input
                  name="emergency_contact_name"
                  maxLength={100}
                  placeholder="Family member or neighbour"
                  defaultValue={profile.emergency_contact_name}
                />
              </label>
              <label>
                Contact phone
                <input
                  name="emergency_contact_phone"
                  type="tel"
                  maxLength={15}
                  placeholder="07X XXX XXXX"
                  defaultValue={profile.emergency_contact_phone}
                />
              </label>
            </div>
          </div>

          <div className="border-t border-edge pt-4 stack gap-3">
            <h3>Avatar color</h3>
            <div className="line">
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={'Choose color ' + c}
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                  className="size-10 rounded-full grid place-items-center text-white border-2"
                  style={{
                    backgroundColor: c,
                    borderColor: color === c ? '#102e39' : 'transparent',
                  }}
                >
                  {color === c && <Check size={18} />}
                </button>
              ))}
            </div>

            <label className="tick">
              <input
                type="checkbox"
                checked={showLb}
                onChange={(e) => setShowLb(e.target.checked)}
              />
              Show my name & score on the Preparedness Leaderboard
            </label>
          </div>

          <button className="action justify-self-start" disabled={saving}>
            <Save size={16} />
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </form>

        <div className="stack gap-5">
          {data.me.role === 'civilian' && (
            <section className="panel pad stack">
              <div className="line">
                <MapPin size={18} className="text-sea" />
                <h2>Saved alert location</h2>
              </div>
              <p className="quiet">
                {data.place
                  ? `${data.place.label} (${data.place.alerts ? 'Nearby alerts ON · +60 XP earned' : 'Alerts paused'})`
                  : 'No alert location saved yet. Save one to earn +60 XP and receive nearby warnings.'}
              </p>
              <button className="soft justify-self-start" onClick={() => go('location')}>
                Manage alert location →
              </button>
            </section>
          )}

          <form onSubmit={changePassword} className="panel pad stack">
            <div className="line">
              <KeyRound size={18} className="text-sea" />
              <h2>Change password</h2>
            </div>
            <label>
              New password
              <input
                type="password"
                name="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="At least 8 characters"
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
              />
            </label>
            {pwMsg && (
              <p role="status" className="text-sm font-medium text-sea">
                {pwMsg}
              </p>
            )}
            <button className="soft justify-self-start" disabled={pwBusy}>
              {pwBusy ? 'Updating…' : 'Update password'}
            </button>
          </form>

          <section className="panel pad line text-xs text-slate-600">
            <ShieldCheck size={18} className="text-sea shrink-0" />
            <span>
              Your role ({readable(profile.role)}) and team access are managed securely by the
              System Administrator.
            </span>
          </section>
        </div>
      </div>
    </div>
  )
}