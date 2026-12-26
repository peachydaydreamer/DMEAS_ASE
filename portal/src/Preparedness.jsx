import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Flame,
  Gamepad2,
  Lock,
  Sparkles,
  Trophy,
  RotateCcw,
} from 'lucide-react'
import { db } from './api'
import { Badge, Empty } from './ui'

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

const CHECKLIST_ITEMS = [
  { key: 'water', group: '72-Hour Emergency Go-Bag', label: 'Drinking water (3L/person/day) & dry rations' },
  { key: 'first_aid', group: '72-Hour Emergency Go-Bag', label: 'First-aid kit, bandages & antiseptic' },
  { key: 'flashlight', group: '72-Hour Emergency Go-Bag', label: 'Torch / flashlight with spare batteries' },
  { key: 'powerbank', group: '72-Hour Emergency Go-Bag', label: 'Charged power bank & phone cable' },
  { key: 'documents', group: '72-Hour Emergency Go-Bag', label: 'Waterproof copies of NIC, passports & deeds' },
  { key: 'medicine', group: '72-Hour Emergency Go-Bag', label: '7-day supply of essential family medicines' },
  { key: 'numbers', group: 'Family Safety Plan', label: 'Emergency numbers saved (119, 1990, 110, 117)' },
  { key: 'meeting_point', group: 'Family Safety Plan', label: 'Agreed family safe meeting point outside home' },
  { key: 'shutoff', group: 'Family Safety Plan', label: 'Everyone knows main electricity & gas shutoff' },
  { key: 'evacuation', group: 'Family Safety Plan', label: 'Reviewed nearest shelter & high-ground route' },
  { key: 'alert_loc', group: 'Family Safety Plan', label: 'Enabled DMEAS nearby alert location' },
  { key: 'ec_contact', group: 'Family Safety Plan', label: 'Added Emergency Contact (ICE) in DMEAS Profile' },
]

const QUIZZES = [
  {
    id: 'flood',
    title: 'Flood Safety Drill',
    emoji: '🌊',
    subtitle: 'Flash floods, electrical hazards & evacuation',
    questions: [
      {
        q: 'You encounter a flooded road where fast-moving water is knee-deep. What should you do?',
        options: [
          'Walk across slowly holding a stick',
          'Turn around and move to higher ground — never walk or drive through moving floodwater',
          'Drive through quickly in first gear',
        ],
        answer: 1,
        explain: 'Just 15 cm of fast-moving water can knock an adult off their feet, and 30 cm can sweep away a car.',
      },
      {
        q: 'Water starts entering the ground floor of your house. What is the safest first utility action if the panel is dry?',
        options: [
          'Turn off the main electricity breaker before water reaches outlets',
          'Unplug appliances while standing in the water',
          'Leave all lights on so rescuers can see',
        ],
        answer: 0,
        explain: 'Never touch electrical equipment while standing in water; cut the main breaker early while dry.',
      },
      {
        q: 'Which Sri Lanka hotline connects you to the Disaster Management Centre?',
        options: ['117', '1919', '118'],
        answer: 0,
        explain: '117 is the Disaster Management Centre (DMC) 24-hour emergency hotline.',
      },
      {
        q: 'After floodwaters recede, what should you assume about tap or well water?',
        options: [
          'It is safe once the water looks clear',
          'It may be contaminated — boil or use safe bottled water until authorities clear it',
          'Add salt and drink normally',
        ],
        answer: 1,
        explain: 'Floodwater often carries sewage and bacteria even when it looks clear.',
      },
    ],
  },
  {
    id: 'fire',
    title: 'Fire Response Drill',
    emoji: '🔥',
    subtitle: 'Smoke escape, kitchen fires & calling 110',
    questions: [
      {
        q: 'A room is filling with thick smoke during a building fire. How should you move toward the exit?',
        options: [
          'Run upright as fast as possible',
          'Stay low and crawl beneath the smoke where cleaner, cooler air is',
          'Hide inside a bathroom with the window open',
        ],
        answer: 1,
        explain: 'Toxic smoke and intense heat rise; cleaner, cooler air stays closest to the floor.',
      },
      {
        q: 'Cooking oil catches fire in a pan on your stove. What should you NEVER do?',
        options: [
          'Turn off the heat and slide a metal lid or damp cloth over the pan',
          'Pour water onto the burning oil',
          'Evacuate and call 110 if it spreads',
        ],
        answer: 1,
        explain: 'Water sinks beneath hot oil, instantly vaporizes into steam, and explodes burning oil outward.',
      },
      {
        q: 'Before opening a closed door during a fire, what should you check?',
        options: [
          'Feel the door and handle with the back of your hand for heat',
          'Kick the door open quickly',
          'Spray water under the door first',
        ],
        answer: 0,
        explain: 'If the door is hot, fire is right behind it — keep it closed and use an alternate exit.',
      },
      {
        q: 'If your clothes catch fire, what is the right immediate action?',
        options: [
          'Run outside to find water',
          'Stop, drop to the ground, and roll to smother the flames',
          'Wave your arms to put out the flames',
        ],
        answer: 1,
        explain: 'Running feeds oxygen to the flames; Stop, Drop, and Roll smothers them quickly.',
      },
    ],
  },
  {
    id: 'landslide',
    title: 'Landslide Warning Drill',
    emoji: '⛰️',
    subtitle: 'Hill-country warning signs & rapid evacuation',
    questions: [
      {
        q: 'Which is an early natural warning sign of an approaching landslide after heavy rain?',
        options: [
          'Sudden muddy water in streams, cracking ground, or tilting trees/poles',
          'A rainbow appearing over the hills',
          'Cooler night temperatures',
        ],
        answer: 0,
        explain: 'Fresh ground cracks, muddy stream surges, and leaning trees signal unstable slopes.',
      },
      {
        q: 'If NBRO issues a Level 3 (Red) landslide evacuation warning for your area, you should:',
        options: [
          'Wait until you hear rocks falling before leaving',
          'Evacuate immediately to a designated safe shelter or stable high ground',
          'Stay indoors on the ground floor',
        ],
        answer: 1,
        explain: 'Level 3 Red means imminent danger — evacuate immediately before roads are blocked.',
      },
      {
        q: 'You hear a loud rumbling sound from the hillside above you. Which way should you move?',
        options: [
          'Straight down the valley path',
          'Quickly sideways out of the debris path toward higher, stable ground',
          'Stand near a large tree for cover',
        ],
        answer: 1,
        explain: 'Move perpendicular (sideways) away from the slide path rather than down-slope.',
      },
      {
        q: 'Why should you stay away from a recent landslide site even after it stops moving?',
        options: [
          'Secondary slides and downed power lines remain extremely dangerous',
          'Only because the mud ruins shoes',
          'It is completely safe after 5 minutes',
        ],
        answer: 0,
        explain: 'Saturated slopes frequently trigger secondary slides hours after the first collapse.',
      },
    ],
  },
  {
    id: 'first_aid',
    title: 'Emergency First Aid',
    emoji: '🚑',
    subtitle: 'Suwa Seriya 1990, bleeding & recovery position',
    questions: [
      {
        q: 'Which free Sri Lanka number reaches the Suwa Seriya pre-hospital ambulance service?',
        options: ['1990', '119', '110'],
        answer: 0,
        explain: '1990 connects directly to Suwa Seriya emergency ambulance services nationwide.',
      },
      {
        q: 'Someone has heavy bleeding from an arm wound. What is the immediate priority?',
        options: [
          'Wash with soap for 10 minutes first',
          'Apply firm, direct pressure with a clean cloth or bandage and call 1990',
          'Remove any deeply embedded object immediately',
        ],
        answer: 1,
        explain: 'Firm direct pressure controls life-threatening bleeding; never pull out deeply embedded objects.',
      },
      {
        q: 'An injured person is unconscious but breathing normally (no suspected neck injury). What position is safest?',
        options: [
          'Flat on their back',
          'On their side in the recovery position to keep the airway clear',
          'Sitting upright against a wall',
        ],
        answer: 1,
        explain: 'The recovery position prevents the tongue or fluids from blocking the airway.',
      },
      {
        q: 'What is the best immediate first aid for a minor thermal burn?',
        options: [
          'Apply butter or toothpaste',
          'Cool under cool running water for 10–20 minutes and cover loosely with clean cling film/gauze',
          'Pop any blisters with a pin',
        ],
        answer: 1,
        explain: 'Cool running water stops tissue damage; butter/toothpaste traps heat and risks infection.',
      },
    ],
  },
]

function QuizRunner({ quiz, onFinish, onCancel, saving }) {
  const [step, setStep] = useState(0)
  const [picked, setPicked] = useState(null)
  const [score, setScore] = useState(0)
  const [done, setDone] = useState(false)

  const item = quiz.questions[step]
  const total = quiz.questions.length

  function choose(idx) {
    if (picked !== null) return
    setPicked(idx)
    if (idx === item.answer) setScore((s) => s + 1)
  }

  async function next() {
    if (step + 1 < total) {
      setStep(step + 1)
      setPicked(null)
    } else {
      setDone(true)
      await onFinish(quiz.id, score, total)
    }
  }

  if (done) {
    const perfect = score === total
    const earned = score * 20 + (perfect ? 25 : 0)
    return (
      <section className="panel pad stack gap-4 border-2 border-sea">
        <div className="line justify-between">
          <h2>
            {quiz.emoji} {quiz.title} — Complete!
          </h2>
          <span className="px-3 py-1 rounded-full bg-teal-100 text-teal-900 font-bold text-sm">
            {score} / {total} Correct
          </span>
        </div>
        <div className="rounded-xl bg-teal-50 border border-teal-200 p-4 stack gap-1">
          <p className="font-bold text-lg text-teal-950">
            {perfect ? '🏆 Perfect Score!' : score >= 3 ? '👏 Great readiness!' : '👍 Good practice!'}
          </p>
          <p className="quiet">
            Best score saved to your profile — worth up to <b>+{earned} XP</b>
            {perfect ? ' (includes +25 XP perfect bonus!)' : '.'}
          </p>
        </div>
        <div className="line">
          <button className="action" onClick={onCancel} disabled={saving}>
            Back to all drills
          </button>
          <button
            className="soft"
            onClick={() => {
              setStep(0)
              setPicked(null)
              setScore(0)
              setDone(false)
            }}
          >
            <RotateCcw size={16} />
            Play again
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="panel pad stack gap-4 border-2 border-sea">
      <div className="line justify-between">
        <h2>
          {quiz.emoji} {quiz.title}
        </h2>
        <small>
          Question {step + 1} of {total} · Score: {score}
        </small>
      </div>
      <progress className="w-full accent-sea" value={step + (picked !== null ? 1 : 0)} max={total} />
      <p className="text-base font-semibold">{item.q}</p>
      <div className="stack gap-2">
        {item.options.map((opt, idx) => {
          const isCorrect = idx === item.answer
          const isSelected = idx === picked
          let style = 'border-edge bg-white hover:bg-slate-50 text-ink'
          if (picked !== null) {
            if (isCorrect) style = 'border-teal-600 bg-teal-50 text-teal-950 font-semibold'
            else if (isSelected) style = 'border-rose-500 bg-rose-50 text-rose-900'
            else style = 'border-edge bg-slate-50 text-slate-500'
          }
          return (
            <button
              key={idx}
              type="button"
              disabled={picked !== null}
              onClick={() => choose(idx)}
              className={'w-full text-left rounded-xl border-2 p-3.5 transition-colors ' + style}
            >
              {picked !== null && isCorrect ? '✅ ' : picked !== null && isSelected ? '❌ ' : ''}
              {opt}
            </button>
          )
        })}
      </div>
      {picked !== null && (
        <div className="rounded-xl bg-paper p-3.5 text-sm border border-edge">
          <b>Safety note:</b> {item.explain}
        </div>
      )}
      <div className="line justify-between">
        <button type="button" className="soft" onClick={onCancel}>
          Exit drill
        </button>
        {picked !== null && (
          <button type="button" className="action" onClick={next} disabled={saving}>
            {step + 1 < total ? 'Next question →' : 'Finish & save score'}
          </button>
        )}
      </div>
    </section>
  )
}

export function Preparedness({ go }) {
  const [info, setInfo] = useState(null)
  const [board, setBoard] = useState([])
  const [tab, setTab] = useState('quizzes')
  const [activeQuiz, setActiveQuiz] = useState(null)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!db) return
    const [profRes, lbRes] = await Promise.all([
      db.rpc('dmeas_profile_get'),
      db.rpc('dmeas_leaderboard'),
    ])
    if (profRes.error) {
      setError(profRes.error.message)
      return
    }
    setInfo(profRes.data)
    if (!lbRes.error && lbRes.data) setBoard(lbRes.data)
    setError('')
  }, [])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  async function checkin() {
    if (!db) return
    setSaving(true)
    const { data: res, error: err } = await db.rpc('dmeas_gamify_checkin')
    setSaving(false)
    if (err) return setError(err.message)
    setInfo(res)
    setToast('🔥 Daily safety check-in recorded! Streak: ' + res.gamify.streak + ' day(s).')
    const lbRes = await db.rpc('dmeas_leaderboard')
    if (!lbRes.error && lbRes.data) setBoard(lbRes.data)
  }

  async function toggleChecklist(key) {
    if (!db || !info) return
    const current = new Set(info.gamify.checklist || [])
    if (current.has(key)) current.delete(key)
    else current.add(key)
    const nextList = [...current]
    setSaving(true)
    const { data: res, error: err } = await db.rpc('dmeas_gamify_save_checklist', {
      p_items: nextList,
    })
    setSaving(false)
    if (err) return setError(err.message)
    setInfo(res)
    const lbRes = await db.rpc('dmeas_leaderboard')
    if (!lbRes.error && lbRes.data) setBoard(lbRes.data)
  }

  async function saveQuiz(topic, score, total) {
    if (!db) return
    setSaving(true)
    const { data: res, error: err } = await db.rpc('dmeas_gamify_save_quiz', {
      p_topic: topic,
      p_score: score,
      p_total: total,
    })
    setSaving(false)
    if (err) return setError(err.message)
    setInfo(res)
    setToast(`🎉 Quiz saved! Your total readiness is now ${res.gamify.xp} XP.`)
    const lbRes = await db.rpc('dmeas_leaderboard')
    if (!lbRes.error && lbRes.data) setBoard(lbRes.data)
  }

  const badges = useMemo(() => {
    if (!info) return []
    const { profile, stats, gamify } = info
    const q = gamify.quiz_scores || {}
    const cl = gamify.checklist?.length || 0
    const completedQuizzes = QUIZZES.filter((item) => (q[item.id]?.score || 0) >= 3).length
    return [
      {
        id: 'profile',
        emoji: '🪪',
        name: 'Profile Ready',
        desc: 'Add phone, district & emergency contact',
        xp: '+50 XP',
        unlocked:
          Boolean(profile.phone) &&
          Boolean(profile.district) &&
          Boolean(profile.emergency_contact_phone),
      },
      {
        id: 'location',
        emoji: '📍',
        name: 'Location Guard',
        desc: 'Enable nearby alerts in My location',
        xp: '+60 XP',
        unlocked: stats.has_alert_location,
      },
      {
        id: 'streak',
        emoji: '🔥',
        name: '3-Day Ready Streak',
        desc: 'Complete 3 daily safety check-ins in a row',
        xp: '+30 XP',
        unlocked: (gamify.streak || 0) >= 3,
      },
      {
        id: 'kit',
        emoji: '🎒',
        name: '72-Hour Kit Master',
        desc: 'Check off at least 10 of 12 safety kit items',
        xp: '+150 XP',
        unlocked: cl >= 10,
      },
      {
        id: 'flood',
        emoji: '🌊',
        name: 'Flood Ready',
        desc: 'Score 3+ on the Flood Safety Drill',
        xp: '+60 XP',
        unlocked: (q.flood?.score || 0) >= 3,
      },
      {
        id: 'fire',
        emoji: '🔥',
        name: 'Fire Safety Pro',
        desc: 'Score 3+ on the Fire Response Drill',
        xp: '+60 XP',
        unlocked: (q.fire?.score || 0) >= 3,
      },
      {
        id: 'landslide',
        emoji: '⛰️',
        name: 'Landslide Aware',
        desc: 'Score 3+ on the Landslide Warning Drill',
        xp: '+60 XP',
        unlocked: (q.landslide?.score || 0) >= 3,
      },
      {
        id: 'first_aid',
        emoji: '🚑',
        name: 'First Aid Hero',
        desc: 'Score 3+ on Emergency First Aid',
        xp: '+60 XP',
        unlocked: (q.first_aid?.score || 0) >= 3,
      },
      {
        id: 'champion',
        emoji: '🏆',
        name: 'Drill Champion',
        desc: 'Pass all 4 disaster readiness drills',
        xp: 'Mastery',
        unlocked: completedQuizzes === QUIZZES.length,
      },
      {
        id: 'action',
        emoji: '🛡️',
        name: 'Community Protector',
        desc: 'Submit a verified report, complete a mission, or review an incident',
        xp: '+50 XP',
        unlocked:
          stats.verified_reports > 0 || stats.missions_completed > 0 || stats.reviews_done > 0,
      },
    ]
  }, [info])

  if (!info && !error) {
    return (
      <section className="panel pad">
        <p className="quiet">Loading Readiness Hub…</p>
      </section>
    )
  }

  if (!info) {
    return (
      <section className="panel pad">
        <p role="alert" className="text-rose-800">
          {error}
        </p>
      </section>
    )
  }

  const { gamify } = info
  const xp = gamify.xp || 0
  const lvl = getLevel(xp)
  const pctToNext = lvl.next ? Math.min(100, Math.round(((xp - lvl.min) / (lvl.next - lvl.min)) * 100)) : 100
  const unlockedCount = badges.filter((b) => b.unlocked).length
  const readinessPct = Math.round((unlockedCount / badges.length) * 100)
  const checkedSet = new Set(gamify.checklist || [])

  return (
    <div className="stack gap-5">
      <section className="panel pad bg-ink text-white flex flex-wrap items-center gap-6">
        <div className="relative size-24 shrink-0 grid place-items-center">
          <svg className="size-24 -rotate-90" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" stroke="rgba(255,255,255,0.18)" strokeWidth="10" fill="none" />
            <circle
              cx="50"
              cy="50"
              r="42"
              stroke="#5fe5c6"
              strokeWidth="10"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={264}
              strokeDashoffset={264 - (264 * readinessPct) / 100}
            />
          </svg>
          <div className="absolute text-center">
            <div className="text-xl font-bold leading-none">{readinessPct}%</div>
            <span className="text-[10px] uppercase tracking-wider text-teal-200">Ready</span>
          </div>
        </div>

        <div className="flex-1 min-w-56 stack gap-2">
          <div className="line">
            <span className="px-2.5 py-1 rounded-md bg-teal-300/20 text-teal-200 text-xs font-bold">
              LEVEL {lvl.level}
            </span>
            <h2 className="text-white">{lvl.title}</h2>
            <span className="text-teal-200 font-bold">{xp} XP</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full bg-teal-300 transition-all" style={{ width: pctToNext + '%' }} />
          </div>
          <p className="text-xs text-slate-200">
            {lvl.next
              ? `${lvl.next - xp} XP to Level ${lvl.level + 1} · ${unlockedCount}/${badges.length} badges unlocked`
              : `Max level reached! · ${unlockedCount}/${badges.length} badges unlocked`}
          </p>
        </div>

        <div className="stack gap-2 items-start sm:items-end">
          <button
            type="button"
            disabled={saving || gamify.checked_in_today}
            onClick={checkin}
            className="rounded-lg bg-teal-300 text-ink font-bold px-4 py-2.5 inline-flex items-center gap-2 disabled:opacity-70"
          >
            <Flame size={18} />
            {gamify.checked_in_today
              ? `Checked in today · 🔥 ${gamify.streak}d`
              : `Daily Check-in (+10 XP)`}
          </button>
          <button
            type="button"
            className="text-xs text-teal-200 underline underline-offset-4"
            onClick={() => go('profile')}
          >
            Edit profile (+50 XP) →
          </button>
        </div>
      </section>

      {toast && (
        <p role="status" className="panel pad bg-teal-50 border-teal-300 text-teal-950 font-medium">
          {toast}
        </p>
      )}
      {error && (
        <p role="alert" className="panel pad bg-rose-50 border-rose-300 text-rose-900 font-medium">
          {error}
        </p>
      )}

      <div className="line">
        {[
          ['quizzes', 'Interactive Drills', Gamepad2],
          ['checklist', `Emergency Kit (${checkedSet.size}/12)`, ClipboardCheck],
          ['badges', `Badges (${unlockedCount}/${badges.length})`, Award],
          ['leaderboard', 'Leaderboard', Trophy],
        ].map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setTab(k)
              setActiveQuiz(null)
            }}
            className={tab === k ? 'action' : 'soft'}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'quizzes' &&
        (activeQuiz ? (
          <QuizRunner
            quiz={activeQuiz}
            saving={saving}
            onFinish={saveQuiz}
            onCancel={() => setActiveQuiz(null)}
          />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {QUIZZES.map((quiz) => {
              const best = gamify.quiz_scores?.[quiz.id]
              const passed = (best?.score || 0) >= 3
              return (
                <article key={quiz.id} className="panel pad stack justify-between">
                  <div className="stack gap-2">
                    <div className="line justify-between">
                      <h2>
                        {quiz.emoji} {quiz.title}
                      </h2>
                      {best ? (
                        <span
                          className={
                            'px-2.5 py-1 rounded-md text-xs font-bold ' +
                            (passed ? 'bg-teal-100 text-teal-900' : 'bg-amber-100 text-amber-900')
                          }
                        >
                          Best: {best.score}/{best.total}
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-700">
                          Up to +105 XP
                        </span>
                      )}
                    </div>
                    <p className="quiet">{quiz.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    className={passed ? 'soft justify-self-start' : 'action justify-self-start'}
                    onClick={() => setActiveQuiz(quiz)}
                  >
                    <Sparkles size={16} />
                    {best ? 'Replay drill' : 'Start drill'}
                  </button>
                </article>
              )
            })}
          </div>
        ))}

      {tab === 'checklist' && (
        <div className="stack gap-4">
          <div className="panel pad stack gap-2">
            <div className="line justify-between">
              <h2>Emergency Kit & Family Safety Readiness</h2>
              <b>
                {checkedSet.size} / {CHECKLIST_ITEMS.length} (+{checkedSet.size * 15} XP)
              </b>
            </div>
            <progress className="w-full accent-sea" value={checkedSet.size} max={CHECKLIST_ITEMS.length} />
            <p className="quiet">
              Tick each item you have prepared at home. Each completed item awards +15 XP.
            </p>
          </div>
          {['72-Hour Emergency Go-Bag', 'Family Safety Plan'].map((group) => (
            <section key={group} className="panel pad stack gap-3">
              <h3>{group}</h3>
              <div className="grid md:grid-cols-2 gap-2">
                {CHECKLIST_ITEMS.filter((i) => i.group === group).map((item) => {
                  const checked = checkedSet.has(item.key)
                  return (
                    <label
                      key={item.key}
                      className={
                        'flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ' +
                        (checked
                          ? 'border-teal-500 bg-teal-50 text-teal-950'
                          : 'border-edge bg-white hover:bg-slate-50')
                      }
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving}
                        onChange={() => toggleChecklist(item.key)}
                      />
                      <span className={checked ? 'line-through text-teal-900' : ''}>
                        {item.label}
                      </span>
                    </label>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === 'badges' && (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {badges.map((b) => (
            <article
              key={b.id}
              className={
                'panel pad stack gap-2 ' +
                (b.unlocked ? 'border-teal-400 bg-teal-50/40' : 'opacity-70 bg-slate-50')
              }
            >
              <div className="line justify-between">
                <span className="text-3xl">{b.emoji}</span>
                {b.unlocked ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-teal-800 bg-teal-100 px-2.5 py-1 rounded-md">
                    <CheckCircle2 size={14} />
                    Unlocked
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-200 px-2.5 py-1 rounded-md">
                    <Lock size={13} />
                    {b.xp}
                  </span>
                )}
              </div>
              <h3>{b.name}</h3>
              <p className="quiet">{b.desc}</p>
            </article>
          ))}
        </div>
      )}

      {tab === 'leaderboard' && (
        <section className="panel overflow-hidden">
          <div className="pad border-b border-edge line justify-between">
            <div>
              <h2>Community & Responder Readiness Leaderboard</h2>
              <p className="quiet">
                Top prepared DMEAS members by XP (manage your visibility in My profile).
              </p>
            </div>
            <button className="soft" onClick={() => go('profile')}>
              Privacy settings
            </button>
          </div>
          {!board.length ? (
            <Empty>No public leaderboard entries yet.</Empty>
          ) : (
            <div className="divide-y divide-edge">
              {board.map((row, idx) => {
                const rowLvl = getLevel(row.xp)
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`
                return (
                  <div
                    key={row.id}
                    className={
                      'p-4 flex flex-wrap items-center gap-3 ' + (row.is_me ? 'bg-teal-50' : '')
                    }
                  >
                    <span className="w-9 text-center font-bold text-lg">{medal}</span>
                    <span
                      className="size-10 rounded-xl grid place-items-center text-white font-bold shrink-0"
                      style={{ backgroundColor: row.avatar_color || '#006d66' }}
                    >
                      {initials(row.name)}
                    </span>
                    <div className="mr-auto min-w-0">
                      <div className="line">
                        <b>
                          {row.name}
                          {row.is_me ? ' (You)' : ''}
                        </b>
                        <Badge value={row.role} />
                      </div>
                      <small>
                        Level {rowLvl.level} · {rowLvl.title}
                        {row.team_name ? ` · ${row.team_name}` : ''} · {row.quizzes_done}/4 drills ·{' '}
                        {row.checklist_count}/12 kit
                      </small>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-lg text-sea">{row.xp} XP</div>
                      {row.streak > 0 && <small>🔥 {row.streak}d streak</small>}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}
    </div>
  )
}