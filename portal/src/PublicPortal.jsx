import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Bell,
  BookOpen,
  CheckCircle2,
  Home,
  House,
  LogIn,
  Map as MapIcon,
  MapPin,
  Phone,
  RadioTower,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { db, when } from './api'
import { IncidentMap } from './Geo'
import { Badge, Empty } from './ui'

const EMPTY_FEED = {
  reports: [],
  alerts: [],
  shelters: [],
  assignments: [],
  teams: [],
  events: [],
  place: null,
}

const HOTLINES = [
  { name: 'Police Emergency', number: '119', desc: 'Crime, road blocks & urgent rescue', tone: 'bg-sky-50 border-sky-200 text-sky-950' },
  { name: 'Suwa Seriya Ambulance', number: '1990', desc: 'Free 24/7 medical ambulance', tone: 'bg-rose-50 border-rose-200 text-rose-950' },
  { name: 'Fire & Rescue', number: '110', desc: 'Fire, trapped persons & hazmat', tone: 'bg-amber-50 border-amber-200 text-amber-950' },
  { name: 'Disaster Mgmt Centre', number: '117', desc: 'DMC 24/7 national disaster desk', tone: 'bg-teal-50 border-teal-200 text-teal-950' },
]

const SAFETY_GUIDES = [
  {
    id: 'flood',
    title: 'Floods',
    emoji: '🌊',
    summary: 'Heavy monsoon rain and river surges (Kelani, Kalu, Nilwala, Mahaweli) can flood low-lying areas rapidly.',
    helpline: 'DMC 117 · Police 119',
    before: [
      'Identify the nearest high-ground shelter and plan two safe exit routes away from rivers and culverts.',
      'Store drinking water, dry rations, torches, power banks, and waterproofed NIC/medical documents in a grab bag.',
      'Keep drains clear around your home and move electronics, chemicals, and valuables to upper shelves.',
    ],
    during: [
      'Move immediately to higher ground if water begins rising or an evacuation alert is issued.',
      'Switch off the main electrical breaker and close LP gas cylinders before leaving home.',
      'Monitor DMEAS Live Alerts and official DMC/Meteorology Department updates.',
    ],
    after: [
      'Return only after authorities confirm water levels and damaged roads/bridges are safe.',
      'Boil or chlorinate all drinking water and disinfect flooded floors to prevent leptospirosis and waterborne illness.',
      'Have a qualified electrician inspect wet wiring before switching mains power back on.',
    ],
    dos: [
      'Move elderly family members, children, and pets early.',
      'Wear rubber boots and keep wounds covered near floodwater.',
    ],
    donts: [
      'Never walk or drive through moving floodwater — 30 cm can sweep a vehicle.',
      'Never touch wet electrical poles, fallen wires, or submerged sockets.',
    ],
  },
  {
    id: 'landslide',
    title: 'Landslides',
    emoji: '⛰️',
    summary: 'Prolonged rainfall in hilly districts (Ratnapura, Kegalle, Kalutara, Kandy, Badulla, Nuwara Eliya, Matale) saturates slopes.',
    helpline: 'NBRO / DMC 117 · Police 119',
    before: [
      'Watch NBRO landslide warning colors (Yellow: Be Alert, Amber: Be Ready, Red: Evacuate Immediately).',
      'Inspect retaining walls, hillside drains, and backyard soil for fresh cracks or leaning trees during monsoon rains.',
      'Agree on a safe family meeting point on flat ground well away from steep cuts and waterways.',
    ],
    during: [
      'Evacuate immediately if you hear rumbling sounds, see sudden muddy springs, or notice doors/windows jamming.',
      'Move perpendicular (sideways) out of the slide path — never run straight downhill.',
      'Alert neighbors quickly, especially older residents sleeping on lower floors.',
    ],
    after: [
      'Stay clear of the slide zone — secondary mudslides often follow hours later.',
      'Report broken power lines, blocked roads, or trapped persons through DMEAS or 117/119.',
      'Wait for NBRO/Local Government clearance before re-entering hillside structures.',
    ],
    dos: [
      'Evacuate before nightfall whenever a Red or Amber alert is active.',
      'Keep shoes, torch, and phone ready beside your bed during heavy rain.',
    ],
    donts: [
      'Never shelter directly beneath a steep cut slope or overflowing hill stream.',
      'Never return to retrieve belongings while rain continues.',
    ],
  },
  {
    id: 'fire',
    title: 'Fire',
    emoji: '🔥',
    summary: 'Smoke spreads faster than flames in homes, shops, and apartments — early exit saves lives.',
    helpline: 'Fire & Rescue 110 · Ambulance 1990',
    before: [
      'Check LP gas hoses, regulators, and electrical extension cords regularly for leaks or overheating.',
      'Keep two exit paths clear of clutter and know where the nearest extinguisher or water supply is.',
      'Store matches, lighters, and kerosene safely out of reach of children.',
    ],
    during: [
      'Alert everyone immediately, get out fast, and close doors behind you to slow smoke spread.',
      'Crawl low beneath smoke where air is cooler and cleaner; cover nose and mouth with a damp cloth.',
      'Test closed doors with the back of your hand before opening; if hot, use an alternate window or exit.',
    ],
    after: [
      'Call 110 (Fire & Rescue) and 1990 (Ambulance) from a safe distance outside the building.',
      'Seek immediate medical care for smoke inhalation or burns — cool minor burns under clean running water for 20 minutes.',
      'Wait for Fire & Rescue clearance before re-entering the structure.',
    ],
    dos: [
      'Stop, Drop, and Roll if clothing catches fire.',
      'Keep access lanes clear for arriving fire trucks.',
    ],
    donts: [
      'Never use elevators during a building fire.',
      'Never pour water onto an electrical or cooking-oil fire (smother pan fires with a lid or damp fire blanket).',
    ],
  },
  {
    id: 'tsunami',
    title: 'Tsunami',
    emoji: '🌊',
    summary: 'Undersea earthquakes in the Indian Ocean can send multiple dangerous waves to coastal belts.',
    helpline: 'DMC 117 · Police 119',
    before: [
      'Know whether your home, school, or workplace lies within a coastal evacuation zone.',
      'Locate the nearest inland high ground or sturdy multi-storey evacuation building (3rd floor or above).',
      'Enable DMEAS alerts and pay attention to official coastal warning towers.',
    ],
    during: [
      'If you feel strong coastal shaking, hear a loud ocean roar, or see the sea suddenly recede, move inland immediately.',
      'Evacuate on foot if roads are jammed — head straight inland and uphill.',
      'Stay on high ground; the first wave is often not the largest.',
    ],
    after: [
      'Remain inland until the Disaster Management Centre announces an official all-clear.',
      'Avoid coastal rivers, harbours, and damaged seawalls due to strong dangerous currents.',
      'Check for injuries and stay away from fallen power lines and debris.',
    ],
    dos: [
      'Follow natural warning signs immediately — do not wait for a siren.',
      'Help children, elderly, and tourists reach high ground.',
    ],
    donts: [
      'Never go to the beach to watch receding water or incoming waves.',
      'Never return home after the first wave passes.',
    ],
  },
  {
    id: 'storm',
    title: 'Cyclones & Storms',
    emoji: '🌪️',
    summary: 'High winds, storm surges, and lightning cause falling trees, roof damage, and power outages.',
    helpline: 'DMC 117 · Fire 110',
    before: [
      'Trim weak tree branches near roofs and power lines, and secure loose sheets, water tanks, or outdoor furniture.',
      'Charge mobile phones, power banks, and emergency lamps ahead of forecasted storms.',
      'Store enough drinking water and non-perishable food for at least 72 hours.',
    ],
    during: [
      'Stay indoors in a sturdy interior room away from glass windows and skylights.',
      'Unplug sensitive appliances during lightning and avoid using wired electronics or plumbing.',
      'If caught outside, stay away from tall isolated trees, metal fences, and coastal piers.',
    ],
    after: [
      'Watch out for downed power cables — treat every hanging wire as live and stay at least 10 m away.',
      'Drive carefully around fallen trees, flooded dips, and weakened bridges.',
      'Report blocked roads and hazardous poles to Local Government via DMEAS.',
    ],
    dos: [
      'Keep emergency contacts written on paper in case battery runs out.',
      'Stay inside even if winds briefly calm (the eye of a cyclone).',
    ],
    donts: [
      'Never venture out to sea for fishing during rough-sea advisories.',
      'Never shelter beneath billboards, tin roofs, or large dead trees.',
    ],
  },
  {
    id: 'earthquake',
    title: 'Earthquakes',
    emoji: '🏚️',
    summary: 'Sudden ground tremors require instant protective action against falling objects and glass.',
    helpline: 'DMC 117 · Ambulance 1990',
    before: [
      'Anchor tall shelves, TVs, and gas cylinders securely, and keep heavy objects off high beds/cupboards.',
      'Identify safe cover spots in every room (under sturdy tables, away from windows and mirrors).',
    ],
    during: [
      'Indoors: Drop onto hands and knees, Cover your head and neck under sturdy furniture, and Hold On until shaking stops.',
      'Outdoors: Move into a clear open space away from buildings, walls, glass facades, and power lines.',
      'In a vehicle: Pull over safely away from flyovers, trees, and cables, and stay inside until shaking stops.',
    ],
    after: [
      'Exit calmly via stairs if the building shows cracks or damage; prepare for aftershocks.',
      'Check for gas smells (open windows and leave immediately if detected) and inspect water/power lines.',
      'If near the coast after a strong tremor, move inland immediately for tsunami safety.',
    ],
    dos: [
      'Protect your head and neck first.',
      'Use text messages or DMEAS instead of voice calls to keep mobile networks clear.',
    ],
    donts: [
      'Never run outside while heavy shaking is still underway (falling masonry causes most injuries).',
      'Never light matches or flip switches if you smell LP gas.',
    ],
  },
  {
    id: 'medical',
    title: 'Road & Medical',
    emoji: '🚑',
    summary: 'Fast, calm first-aid and clear scene safety prevent secondary collisions and save critical minutes.',
    helpline: 'Suwa Seriya 1990 · Police 119',
    before: [
      'Keep a stocked first-aid kit, reflective warning triangle, and torch in every vehicle and home.',
      'Save emergency contacts (ICE) and known allergies or chronic medications on your phone lock screen.',
    ],
    during: [
      'Ensure the scene is safe first (turn on hazard lights, switch off ignition, move uninjured people off the roadway).',
      'Call 1990 immediately with exact landmark/GPS location, number of injured, and consciousness/breathing status.',
      'Apply firm clean pressure to heavy bleeding; do not move suspected neck/spine injury victims unless in immediate fire/flood danger.',
    ],
    after: [
      'Keep crowds back so arriving Police and Ambulance crews have unobstructed access.',
      'Submit a DMEAS incident report if hazardous debris, fuel spills, or road blockages remain.',
    ],
    dos: [
      'Place an unconscious but breathing person gently into the recovery position (if no spinal trauma is suspected).',
      'Stay on the line with 1990 dispatchers until they hang up.',
    ],
    donts: [
      'Never give food, water, or medicine to an unconscious or severely injured person.',
      'Never remove a motorbike helmet from an injured rider unless trained or airway is blocked.',
    ],
  },
]

const GO_BAG_ITEMS = [
  'Drinking water (3 litres per person per day for 3 days)',
  'Dry / ready-to-eat food & baby/elderly essentials',
  'Waterproof pouch with NIC, birth certificates & medical cards',
  'First-aid kit, bandages, antiseptic & 7-day prescription medicines',
  'Torch / headlamp, spare batteries & charged power bank',
  'Whistle (to signal rescuers), pocket knife & rain poncho',
  'Cash in small notes & written emergency phone numbers',
  'Clean change of clothes, soap, sanitizer & face masks',
]

export function SafetyGuidelines({ onSignIn }) {
  const [selectedId, setSelectedId] = useState(SAFETY_GUIDES[0].id)
  const [phase, setPhase] = useState('during')
  const [checked, setChecked] = useState(() => {
    try {
      return JSON.parse(window.localStorage.getItem('dmeas-gobag') || '[]')
    } catch {
      return []
    }
  })

  const guide = SAFETY_GUIDES.find((g) => g.id === selectedId) || SAFETY_GUIDES[0]
  const bagPct = Math.round((checked.length / GO_BAG_ITEMS.length) * 100)

  function toggleItem(item) {
    setChecked((prev) => {
      const next = prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
      try {
        window.localStorage.setItem('dmeas-gobag', JSON.stringify(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }

  return (
    <div className="stack gap-6">
      <section className="rounded-3xl bg-gradient-to-br from-ink via-[#15404f] to-sea text-white p-6 sm:p-8 shadow-lg stack gap-4">
        <div className="inline-flex items-center gap-2 self-start rounded-full bg-white/15 backdrop-blur-md border border-white/25 px-3.5 py-1.5 text-xs font-semibold">
          <BookOpen size={14} />
          Sri Lanka Public Safety &amp; Preparedness Hub
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight">
          Disaster Safety Guidelines
        </h1>
        <p className="text-slate-100 max-w-2xl leading-relaxed">
          Practical, step-by-step guidance for before, during, and after emergencies across Sri
          Lanka — accessible anytime without logging in.
        </p>

        {/* Glassmorphic hazard selector pills */}
        <div
          className="flex flex-wrap gap-2 pt-2"
          role="tablist"
          aria-label="Choose a disaster type"
        >
          {SAFETY_GUIDES.map((g) => {
            const active = g.id === guide.id
            return (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedId(g.id)
                  setPhase('during')
                }}
                className={
                  'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold border backdrop-blur-md transition-all min-h-11 ' +
                  (active
                    ? 'bg-white text-ink border-white shadow-md scale-[1.02]'
                    : 'bg-white/12 text-white border-white/25 hover:bg-white/20')
                }
              >
                <span>{g.emoji}</span>
                {g.title}
              </button>
            )
          })}
        </div>
      </section>

      {/* Selected hazard interactive guide card */}
      <section className="rounded-3xl border border-white/80 bg-white/85 backdrop-blur-xl shadow-sm p-5 sm:p-7 stack gap-5">
        <div className="line justify-between">
          <div>
            <div className="line">
              <span className="text-2xl">{guide.emoji}</span>
              <h2 className="text-xl sm:text-2xl font-bold">{guide.title} Safety Guide</h2>
            </div>
            <p className="quiet mt-1">{guide.summary}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3.5 py-1.5 text-xs font-bold text-rose-900">
            <Phone size={14} />
            {guide.helpline}
          </span>
        </div>

        {/* Glass phase segmented control */}
        <div
          className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-slate-100/90 border border-edge self-start"
          role="tablist"
          aria-label="Emergency phase"
        >
          {[
            ['before', '1. Before'],
            ['during', '2. During'],
            ['after', '3. After'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={phase === k}
              onClick={() => setPhase(k)}
              className={
                'px-4 py-2 rounded-xl text-sm font-semibold transition-all min-h-10 ' +
                (phase === k
                  ? 'bg-ink text-white shadow-sm'
                  : 'text-slate-600 hover:text-ink hover:bg-white/70')
              }
            >
              {label}
            </button>
          ))}
        </div>

        <ol className="grid gap-3">
          {guide[phase].map((step, i) => (
            <li
              key={step}
              className="flex items-start gap-3 rounded-2xl border border-edge bg-paper/70 p-4"
            >
              <span className="grid place-items-center size-7 rounded-full bg-sea text-white text-xs font-bold shrink-0 mt-0.5">
                {i + 1}
              </span>
              <span className="leading-relaxed">{step}</span>
            </li>
          ))}
        </ol>

        <div className="grid md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 stack gap-2">
            <div className="line text-emerald-900 font-bold text-sm">
              <CheckCircle2 size={17} />
              Always Do
            </div>
            <ul className="space-y-1.5 text-sm text-emerald-950 list-disc pl-5">
              {guide.dos.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 stack gap-2">
            <div className="line text-rose-900 font-bold text-sm">
              <XCircle size={17} />
              Never Do
            </div>
            <ul className="space-y-1.5 text-sm text-rose-950 list-disc pl-5">
              {guide.donts.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Interactive 72-Hour Family Emergency Go-Bag Checklist */}
      <section className="rounded-3xl border border-white/80 bg-white/85 backdrop-blur-xl shadow-sm p-5 sm:p-7 stack gap-4">
        <div className="line justify-between">
          <div>
            <h2>72-Hour Family Emergency Go-Bag Checklist</h2>
            <p className="quiet">Tick items as you pack — your checklist saves in this browser.</p>
          </div>
          <span className="rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-xs font-bold text-sea">
            {checked.length} / {GO_BAG_ITEMS.length} packed ({bagPct}%)
          </span>
        </div>
        <progress className="w-full accent-sea" value={checked.length} max={GO_BAG_ITEMS.length} />
        <div className="grid sm:grid-cols-2 gap-2.5">
          {GO_BAG_ITEMS.map((item) => {
            const done = checked.includes(item)
            return (
              <label
                key={item}
                className={
                  'tick rounded-xl border p-3 cursor-pointer transition-colors ' +
                  (done ? 'border-teal-300 bg-teal-50/60' : 'border-edge bg-white hover:bg-slate-50')
                }
              >
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => toggleItem(item)}
                />
                <span className={done ? 'line-through text-slate-500 text-sm' : 'text-sm'}>
                  {item}
                </span>
              </label>
            )
          })}
        </div>
        {onSignIn && (
          <div className="rounded-2xl bg-slate-50 border border-edge p-4 line justify-between">
            <span className="text-sm text-slate-700">
              Want interactive disaster quizzes, readiness badges, and personalized nearby alerts?
            </span>
            <button type="button" className="action text-xs" onClick={onSignIn}>
              Sign in / Register <ArrowRight size={15} />
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

export function PublicPortal({ onAuth }) {
  const [tab, setTab] = useState('home')
  const [feed, setFeed] = useState(EMPTY_FEED)
  const [loading, setLoading] = useState(true)
  const [feedError, setFeedError] = useState('')
  const [alertQuery, setAlertQuery] = useState('')

  const loadFeed = useCallback(async () => {
    if (!db) {
      setLoading(false)
      return
    }
    try {
      const { data, error } = await db.rpc('dmeas_public_feed')
      if (error) throw error
      if (data) {
        setFeed({
          ...EMPTY_FEED,
          ...data,
          reports: data.reports || [],
          alerts: data.alerts || [],
          shelters: data.shelters || [],
        })
      }
      setFeedError('')
    } catch {
      setFeedError('Live public feed unavailable right now. Emergency hotlines and safety guides still work offline.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(loadFeed, 0)
    const timer = setInterval(() => {
      if (!document.hidden && navigator.onLine) loadFeed()
    }, 30000)
    return () => {
      clearTimeout(t)
      clearInterval(timer)
    }
  }, [loadFeed])

  const freeSpaces = useMemo(
    () =>
      feed.shelters.reduce(
        (sum, s) => sum + Math.max(0, (Number(s.capacity) || 0) - (Number(s.occupied) || 0)),
        0,
      ),
    [feed.shelters],
  )

  const filteredAlerts = useMemo(() => {
    const q = alertQuery.trim().toLowerCase()
    if (!q) return feed.alerts
    return feed.alerts.filter((a) =>
      [a.title, a.body, a.district, a.label, a.department, a.severity]
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
  }, [feed.alerts, alertQuery])

  const navItems = [
    ['home', 'Home', Home, 0],
    ['alerts', 'Alerts', Bell, feed.alerts.length],
    ['map', 'Disaster Map', MapIcon, feed.reports.length],
    ['safety', 'Safety Guide', ShieldCheck, 0],
  ]

  return (
    <div className="min-h-dvh bg-[radial-gradient(circle_at_top_left,#d7f3ef_0%,#f3f6f7_45%,#e9f1f7_100%)] pb-28">
      {/* Floating Frosted-Glass Navigation Pill Bar */}
      <header className="sticky top-3 z-40 px-3 sm:px-6 pt-3">
        <div className="mx-auto max-w-6xl rounded-3xl sm:rounded-full bg-white/75 backdrop-blur-xl border border-white/85 shadow-[0_8px_30px_rgba(16,46,57,0.12)] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setTab('home')
              window.scrollTo(0, 0)
            }}
            className="flex items-center gap-2.5 font-bold tracking-tight text-lg text-ink px-1 min-h-10"
          >
            <span className="grid size-9 place-items-center rounded-full bg-ink text-teal-300 shadow-xs">
              <RadioTower size={19} />
            </span>
            <span>DMEAS</span>
          </button>

          {/* Glass pill tab switcher */}
          <nav
            aria-label="Public navigation"
            className="flex items-center gap-1 rounded-full bg-slate-900/5 backdrop-blur-md p-1 border border-slate-900/10 overflow-x-auto max-w-full"
          >
            {navItems.map(([key, label, Icon, badge]) => {
              const active = tab === key
              return (
                <button
                  key={key}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    setTab(key)
                    window.scrollTo(0, 0)
                  }}
                  className={
                    'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition-all min-h-10 ' +
                    (active
                      ? 'bg-ink text-white shadow-md'
                      : 'text-ink/80 hover:bg-white/80 hover:text-ink')
                  }
                >
                  <Icon size={15} />
                  {label}
                  {badge > 0 && (
                    <span
                      className={
                        'rounded-full px-1.5 py-0.5 text-[11px] font-bold ' +
                        (key === 'alerts'
                          ? 'bg-rose-600 text-white'
                          : active
                            ? 'bg-white/20 text-white'
                            : 'bg-teal-100 text-teal-900')
                      }
                    >
                      {badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadFeed}
              title="Refresh live feed"
              aria-label="Refresh live feed"
              className="rounded-full p-2.5 bg-white/80 border border-edge text-ink hover:bg-white min-h-10 min-w-10 grid place-items-center"
            >
              <RefreshCw size={16} />
            </button>
            <button
              type="button"
              onClick={() => onAuth('signin')}
              className="inline-flex items-center gap-2 rounded-full bg-sea px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-900 shadow-sm min-h-10"
            >
              <LogIn size={15} />
              Sign in
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 stack gap-6">
        {feedError && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50/90 backdrop-blur-md p-3.5 text-sm text-amber-950">
            {feedError}
          </div>
        )}

        {/* TAB 1: PUBLIC HOME */}
        {tab === 'home' && (
          <>
            <section className="rounded-3xl bg-gradient-to-br from-[#0c2630] via-[#123c4a] to-[#006d66] text-white p-6 sm:p-10 shadow-xl relative overflow-hidden">
              <div className="grid lg:grid-cols-[1.25fr_1fr] gap-8 items-center">
                <div className="stack gap-4">
                  <span className="inline-flex items-center gap-2 self-start rounded-full bg-white/15 backdrop-blur-md border border-white/25 px-3.5 py-1 text-xs font-semibold text-teal-100">
                    <Activity size={14} />
                    Sri Lanka Public Disaster Portal · Live Situation Feed
                  </span>
                  <h1 className="text-3xl sm:text-5xl font-bold leading-tight tracking-tight">
                    Stay informed, stay safe during emergencies.
                  </h1>
                  <p className="text-slate-100/95 text-base leading-relaxed max-w-xl">
                    Browse live verified disaster zones, open shelters &amp; hospitals, evacuation
                    corridors, and step-by-step Sri Lanka safety guides — no account required. Sign
                    in to report incidents or enable personalized nearby alerts.
                  </p>
                  <div className="line pt-1">
                    <button
                      type="button"
                      onClick={() => setTab('map')}
                      className="inline-flex items-center gap-2 rounded-full bg-white text-ink px-5 py-3 font-semibold hover:bg-teal-50 shadow-md"
                    >
                      <MapIcon size={17} />
                      Open Live Disaster Map
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('safety')}
                      className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur-md border border-white/30 text-white px-5 py-3 font-semibold hover:bg-white/25"
                    >
                      <ShieldCheck size={17} />
                      Safety Guidelines
                    </button>
                    <button
                      type="button"
                      onClick={() => onAuth('register')}
                      className="inline-flex items-center gap-2 rounded-full bg-teal-400/25 border border-teal-200/40 text-teal-50 px-5 py-3 font-semibold hover:bg-teal-400/35"
                    >
                      Create free account <ArrowRight size={16} />
                    </button>
                  </div>
                </div>

                {/* Glassmorphic Live Metric Cards */}
                <div className="grid grid-cols-2 gap-3">
                  {[
                    ['Active Alerts', feed.alerts.length, 'Live danger zones', Bell],
                    ['Verified Disasters', feed.reports.length, 'Confirmed ongoing', ShieldAlert],
                    ['Open Facilities', feed.shelters.length, 'Shelters & hospitals', House],
                    ['Free Spaces', freeSpaces, 'Available right now', MapPin],
                  ].map(([label, val, sub, Icon]) => (
                    <div
                      key={label}
                      className="rounded-2xl bg-white/12 backdrop-blur-xl border border-white/20 p-4 stack gap-1"
                    >
                      <div className="line justify-between text-teal-200">
                        <span className="text-xs font-semibold uppercase tracking-wide">
                          {label}
                        </span>
                        <Icon size={16} />
                      </div>
                      <b className="text-3xl font-bold">{loading ? '…' : val}</b>
                      <small className="text-slate-200/80">{sub}</small>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Sri Lanka Emergency Hotlines */}
            <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {HOTLINES.map((h) => (
                <a
                  key={h.number}
                  href={'tel:' + h.number}
                  className={
                    'rounded-2xl border p-4 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3 ' +
                    h.tone
                  }
                >
                  <div>
                    <div className="font-bold text-sm">{h.name}</div>
                    <div className="text-xs opacity-80">{h.desc}</div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-base font-extrabold shadow-xs">
                    <Phone size={14} />
                    {h.number}
                  </span>
                </a>
              ))}
            </section>

            {/* Live Map + Latest Public Alerts Split */}
            <div className="grid xl:grid-cols-[1.45fr_1fr] gap-5 items-start">
              <section className="rounded-3xl border border-white/85 bg-white/85 backdrop-blur-xl shadow-sm p-5 stack gap-3">
                <div className="line justify-between">
                  <div>
                    <h2>Live Sri Lanka Disaster Map</h2>
                    <p className="quiet">Verified affected zones, shelters, hospitals &amp; evacuation routes.</p>
                  </div>
                  <button type="button" className="link" onClick={() => setTab('map')}>
                    Full map →
                  </button>
                </div>
                <IncidentMap data={feed} />
              </section>

              <section className="rounded-3xl border border-white/85 bg-white/85 backdrop-blur-xl shadow-sm p-5 stack gap-3">
                <div className="line justify-between">
                  <h2>Active Public Alerts</h2>
                  <button type="button" className="link" onClick={() => setTab('alerts')}>
                    All alerts →
                  </button>
                </div>
                {!feed.alerts.length ? (
                  <Empty>
                    No active public disaster alerts right now. Stay prepared by checking the Safety
                    Guide.
                  </Empty>
                ) : (
                  <div className="stack gap-3">
                    {feed.alerts.slice(0, 4).map((a) => (
                      <article
                        key={a.id}
                        className="rounded-2xl border border-edge bg-paper/70 p-4 stack gap-1.5"
                      >
                        <div className="line">
                          <Badge value={a.severity} />
                          <small>{when(a.created)}</small>
                        </div>
                        <h3>{a.title}</h3>
                        <p className="text-sm text-slate-700">{a.body}</p>
                        <small>
                          {a.label} · {a.radius} km affected zone
                        </small>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        )}

        {/* TAB 2: PUBLIC ALERTS */}
        {tab === 'alerts' && (
          <div className="stack gap-4">
            <section className="rounded-3xl border border-white/85 bg-white/85 backdrop-blur-xl shadow-sm p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold">Live Disaster Alerts</h1>
                <p className="quiet mt-1">
                  Active public warnings across Sri Lanka. Create an account to save your location
                  for automatic nearby alerts.
                </p>
              </div>
              <button type="button" className="action" onClick={() => onAuth('register')}>
                Enable personal nearby alerts <ArrowRight size={16} />
              </button>
            </section>

            <input
              type="search"
              placeholder="Filter alerts by district, hazard or town…"
              aria-label="Filter public alerts"
              value={alertQuery}
              onChange={(e) => setAlertQuery(e.target.value)}
              className="rounded-2xl bg-white/90"
            />

            {!filteredAlerts.length ? (
              <div className="rounded-3xl border border-white/85 bg-white/85 backdrop-blur-xl p-6">
                <Empty>No active alerts match your search right now.</Empty>
              </div>
            ) : (
              <div className="stack gap-4">
                {filteredAlerts.map((a) => (
                  <article
                    key={a.id}
                    className="rounded-3xl border border-rose-200 bg-white/90 backdrop-blur-xl p-5 shadow-xs stack gap-2"
                  >
                    <div className="line">
                      <Badge value="active" />
                      <Badge value={a.severity} />
                      <small>{when(a.created)}</small>
                    </div>
                    <h2 className="text-xl">{a.title}</h2>
                    <p>{a.body}</p>
                    <p className="quiet">
                      {a.department} · {a.label} ({a.district}) · {a.radius} km affected zone ·
                      Expires {when(a.expires)}
                    </p>
                    <div className="line pt-1">
                      <button
                        type="button"
                        className="action text-xs py-2"
                        onClick={() => setTab('map')}
                      >
                        <MapPin size={15} />
                        View danger zone &amp; shelters on map →
                      </button>
                      <button
                        type="button"
                        className="soft text-xs py-2"
                        onClick={() => setTab('safety')}
                      >
                        <ShieldCheck size={15} />
                        Open safety guide →
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PUBLIC DISASTER MAP & OPEN SHELTERS */}
        {tab === 'map' && (
          <div className="stack gap-5">
            <section className="rounded-3xl border border-white/85 bg-white/85 backdrop-blur-xl shadow-sm p-5 sm:p-6 stack gap-3">
              <div className="line justify-between">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold">Live Disaster &amp; Shelter Map</h1>
                  <p className="quiet">
                    Toggle affected zones, evacuation corridors, shelters, and hospitals below.
                  </p>
                </div>
                <button type="button" className="action text-xs" onClick={() => onAuth('signin')}>
                  Sign in to report an incident <ArrowRight size={15} />
                </button>
              </div>
              <IncidentMap data={feed} large />
            </section>

            <section className="rounded-3xl border border-white/85 bg-white/85 backdrop-blur-xl shadow-sm p-5 sm:p-6 stack gap-4">
              <h2>Open Emergency Shelters &amp; Hospitals ({feed.shelters.length})</h2>
              {!feed.shelters.length ? (
                <Empty>No open facilities are currently listed.</Empty>
              ) : (
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {feed.shelters.map((s) => (
                    <article key={s.id} className="rounded-2xl border border-edge bg-white p-4 stack gap-2">
                      <div className="line justify-between">
                        <h3>
                          {s.name} · {s.kind}
                        </h3>
                        <Badge value="open" />
                      </div>
                      <p className="quiet">{s.label}</p>
                      <b className="text-sm">
                        {s.capacity - s.occupied} spaces free of {s.capacity}
                      </b>
                      <progress className="w-full accent-sea" value={s.occupied} max={s.capacity} />
                      <a
                        className="link line text-sm"
                        target="_blank"
                        rel="noreferrer"
                        href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=16/${s.lat}/${s.lng}`}
                      >
                        <MapPin size={15} />
                        Open location on map ↗
                      </a>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 4: PUBLIC SAFETY GUIDELINES */}
        {tab === 'safety' && <SafetyGuidelines onSignIn={() => onAuth('register')} />}
      </main>
    </div>
  )
}