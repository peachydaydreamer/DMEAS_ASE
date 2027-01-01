import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  Flame,
  HeartPulse,
  LogIn,
  Map as MapIcon,
  MapPin,
  Phone,
  RadioTower,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Siren,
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

const AGENCIES = [
  {
    name: 'Sri Lanka Police',
    number: '119',
    desc: 'Traffic control, perimeter security, missing persons, and rapid emergency response.',
    Icon: Shield,
    card: 'bg-[#f1f5ff] border-[#dbe6ff]',
    iconColor: 'text-blue-600',
    linkColor: 'text-blue-700',
  },
  {
    name: 'Fire & Rescue',
    number: '110',
    desc: 'Urban search & rescue, structural fires, trapped casualties, and hazmat containment.',
    Icon: Flame,
    card: 'bg-[#fff2f3] border-[#ffdce0]',
    iconColor: 'text-rose-600',
    linkColor: 'text-rose-700',
  },
  {
    name: 'Medical & 1990',
    number: '1990',
    desc: 'Free nationwide Suwa Seriya ambulance dispatch and hospital trauma readiness.',
    Icon: HeartPulse,
    card: 'bg-[#eefcf5] border-[#ccf2df]',
    iconColor: 'text-emerald-600',
    linkColor: 'text-emerald-700',
  },
  {
    name: 'Local Govt & DMC',
    number: '117',
    desc: 'Evacuation shelters, disaster relief coordination, road clearance, and district warnings.',
    Icon: Building2,
    card: 'bg-[#fff7ec] border-[#fde4c4]',
    iconColor: 'text-amber-600',
    linkColor: 'text-amber-700',
  },
]

const SAFETY_GUIDES = [
  {
    id: 'flood',
    title: 'Floods',
    emoji: '🌊',
    summary:
      'Heavy monsoon rain and river surges (Kelani, Kalu, Nilwala, Mahaweli) can flood low-lying areas rapidly.',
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
      'Boil or chlorinate all drinking water and disinfect flooded floors to prevent waterborne illness.',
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
    summary:
      'Prolonged rainfall in hilly districts (Ratnapura, Kegalle, Kalutara, Kandy, Badulla, Nuwara Eliya, Matale) saturates slopes.',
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

function Reveal({ children, className = '' }) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      const id = setTimeout(() => setVisible(true), 0)
      return () => clearTimeout(id)
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true)
          io.disconnect()
        }
      },
      { threshold: 0.1 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={`dmeas-reveal ${visible ? 'dmeas-reveal-visible' : ''} ${className}`}
    >
      {children}
    </div>
  )
}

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
    <div className="stack gap-6 dmeas-pop">
      <section className="rounded-3xl bg-gradient-to-br from-[#0b1623] via-[#12263a] to-[#0d3b46] text-white p-6 sm:p-8 shadow-xl border border-white/10 stack gap-4">
        <div className="inline-flex items-center gap-2 self-start rounded-full bg-white/10 backdrop-blur-md border border-white/15 px-3.5 py-1.5 text-xs font-semibold text-teal-200">
          <BookOpen size={14} />
          Sri Lanka Public Safety &amp; Preparedness Hub
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
          Disaster Safety Guidelines
        </h1>
        <p className="text-slate-300 max-w-2xl leading-relaxed">
          Clear, step-by-step action plans for before, during, and after emergencies across Sri
          Lanka — always open with or without an account.
        </p>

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
                  'inline-flex items-center gap-2 rounded-full px-4 h-10 text-sm font-semibold border backdrop-blur-md transition-all duration-200 ' +
                  (active
                    ? 'bg-white text-slate-950 border-white shadow-lg scale-[1.03]'
                    : 'bg-white/8 text-slate-200 border-white/15 hover:bg-white/16 hover:text-white')
                }
              >
                <span>{g.emoji}</span>
                {g.title}
              </button>
            )
          })}
        </div>
      </section>

      <section
        key={guide.id}
        className="rounded-3xl border border-slate-200/80 bg-white shadow-sm p-5 sm:p-7 stack gap-5 dmeas-pop"
      >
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

        <div
          className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-slate-100 border border-slate-200/80 self-start"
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
                'px-4 h-10 rounded-xl text-sm font-semibold transition-all duration-200 ' +
                (phase === k
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 hover:bg-white/80')
              }
            >
              {label}
            </button>
          ))}
        </div>

        <ol key={phase} className="grid gap-3 dmeas-pop">
          {guide[phase].map((step, i) => (
            <li
              key={step}
              className="flex items-start gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4 transition-colors hover:bg-teal-50/40"
            >
              <span className="grid place-items-center size-7 rounded-full bg-sea text-white text-xs font-bold shrink-0 mt-0.5">
                {i + 1}
              </span>
              <span className="leading-relaxed text-slate-800">{step}</span>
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

      <section className="rounded-3xl border border-slate-200/80 bg-white shadow-sm p-5 sm:p-7 stack gap-4">
        <div className="line justify-between">
          <div>
            <h2>72-Hour Family Emergency Go-Bag Checklist</h2>
            <p className="quiet">Tick items as you pack — progress saves in your browser.</p>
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
                  'tick rounded-xl border p-3 cursor-pointer transition-all duration-200 ' +
                  (done
                    ? 'border-teal-300 bg-teal-50/60'
                    : 'border-slate-200 bg-white hover:border-teal-200 hover:bg-slate-50')
                }
              >
                <input type="checkbox" checked={done} onChange={() => toggleItem(item)} />
                <span className={done ? 'line-through text-slate-500 text-sm' : 'text-sm'}>
                  {item}
                </span>
              </label>
            )
          })}
        </div>
        {onSignIn && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 line justify-between">
            <span className="text-sm text-slate-700">
              Sign in to unlock interactive readiness quizzes, badges, and personalized nearby
              alerts.
            </span>
            <button type="button" className="action text-xs" onClick={onSignIn}>
              Create free account <ArrowRight size={15} />
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

export function PublicPortal({ onAuth }) {
  const [tab, setTab] = useState('home')
  const [panelTab, setPanelTab] = useState('overview')
  const [feed, setFeed] = useState(EMPTY_FEED)
  const [loading, setLoading] = useState(true)
  const [feedError, setFeedError] = useState('')
  const [alertQuery, setAlertQuery] = useState('')
  const [showTop, setShowTop] = useState(false)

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
      setFeedError(
        'Live public feed is temporarily offline. Emergency hotlines and safety guidelines remain available.',
      )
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

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 360)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const openEmergencyModal = () => {
    window.dispatchEvent(new CustomEvent('dmeas:open-sos'))
  }

  const switchTab = (next) => {
    setTab(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const criticalCount = useMemo(
    () => feed.reports.filter((r) => r.severity === 'critical' || r.severity === 'high').length,
    [feed.reports],
  )

  const freeSpaces = useMemo(
    () =>
      feed.shelters.reduce(
        (sum, s) => sum + Math.max(0, (Number(s.capacity) || 0) - (Number(s.occupied) || 0)),
        0,
      ),
    [feed.shelters],
  )

  const totalCapacity = useMemo(
    () => feed.shelters.reduce((sum, s) => sum + (Number(s.capacity) || 0), 0),
    [feed.shelters],
  )

  const districtCounts = useMemo(() => {
    const counts = Object.create(null)
    for (const r of feed.reports) {
      const key = r.district || 'Sri Lanka'
      counts[key] = (counts[key] || 0) + 1
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
  }, [feed.reports])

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
    ['home', 'Home'],
    ['alerts', 'Alerts'],
    ['map', 'Disaster Map'],
    ['safety', 'Safety Guide'],
  ]

  return (
    <div className="min-h-dvh bg-[#f5f7fb] text-slate-900">
      {/* 3-Island Floating Dark Frosted-Glass Navigation Bar */}
      <header className="fixed top-3 sm:top-4 inset-x-0 z-40 px-3 sm:px-6 pointer-events-none">
        <div className="mx-auto max-w-7xl flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5">
          {/* Left Island: Brand */}
          <button
            type="button"
            onClick={() => switchTab('home')}
            className="dmeas-glass-dark pointer-events-auto rounded-2xl px-3.5 py-2 flex items-center gap-2.5 text-left text-white hover:scale-[1.02] active:scale-[0.98]"
          >
            <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-teal-400 to-sky-500 text-slate-950 shadow-sm shrink-0">
              <RadioTower size={17} />
            </span>
            <span className="leading-tight">
              <span className="block font-extrabold text-sm tracking-tight">DMEAS</span>
              <span className="hidden sm:block text-[11px] text-slate-300 font-medium">
                Sri Lanka Alert Network
              </span>
            </span>
          </button>

          {/* Center Island: Glass Pill Navigation */}
          <nav
            aria-label="Public portal navigation"
            className="dmeas-glass-dark pointer-events-auto order-3 lg:order-2 w-full lg:w-auto rounded-full p-1.5 flex items-center justify-center gap-1 overflow-x-auto"
          >
            {navItems.map(([key, label]) => {
              const active = tab === key
              return (
                <button
                  key={key}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => switchTab(key)}
                  className={
                    'inline-flex items-center gap-1.5 rounded-full px-4 h-9 text-xs sm:text-[13px] font-semibold whitespace-nowrap transition-all duration-200 ' +
                    (active
                      ? 'bg-white/18 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]'
                      : 'text-slate-300 hover:text-white hover:bg-white/8')
                  }
                >
                  {label}
                  {key === 'alerts' && feed.alerts.length > 0 && (
                    <span className="rounded-full bg-rose-500 text-white px-1.5 py-0.5 text-[10px] font-bold leading-none">
                      {feed.alerts.length}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          {/* Right Island: Quick Emergency Report + Sign In + Alerts Bell */}
          <div className="dmeas-glass-dark pointer-events-auto order-2 lg:order-3 rounded-full p-1.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={openEmergencyModal}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white px-3.5 h-9 text-xs font-bold shadow-[0_0_18px_rgba(244,63,94,0.35)] hover:scale-[1.03] active:scale-[0.97] whitespace-nowrap"
            >
              <AlertTriangle size={14} />
              <span className="hidden sm:inline">Report Disaster</span>
              <span className="sm:hidden">SOS</span>
            </button>
            <button
              type="button"
              onClick={() => onAuth('signin')}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white px-3.5 h-9 text-xs font-semibold whitespace-nowrap"
            >
              <LogIn size={13} />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchTab('alerts')}
              aria-label="View active disaster alerts"
              title="Active disaster alerts"
              className="relative grid place-items-center size-9 rounded-full text-slate-200 hover:bg-white/12 hover:text-white"
            >
              <Bell size={15} />
              {feed.alerts.length > 0 && (
                <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-rose-500" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* TAB 1: FULL-BLEED CINEMATIC HOME */}
      {tab === 'home' && (
        <div key="home" className="dmeas-pop">
          {/* Full-Bleed Dark Atmospheric Hero */}
          <section className="relative overflow-hidden bg-[#09121e] text-white pt-32 sm:pt-36 lg:pt-28 pb-16 sm:pb-20 px-4 sm:px-8 min-h-[85vh] flex flex-col justify-center">
            {/* Layered Atmospheric Twilight Background + Sri Lanka Highland Silhouette */}
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_25%,rgba(14,116,144,0.28),transparent_55%),radial-gradient(ellipse_at_85%_20%,rgba(56,189,248,0.14),transparent_45%),radial-gradient(ellipse_at_50%_100%,rgba(15,23,42,0.95),transparent_65%)]" />
              <svg
                className="absolute inset-0 w-full h-full opacity-25"
                viewBox="0 0 1440 720"
                preserveAspectRatio="xMidYMax slice"
                fill="none"
              >
                <circle cx="880" cy="240" r="140" stroke="#38bdf8" strokeOpacity="0.22" />
                <circle cx="880" cy="240" r="240" stroke="#2dd4bf" strokeOpacity="0.14" strokeDasharray="4 6" />
                <circle cx="880" cy="240" r="350" stroke="#38bdf8" strokeOpacity="0.08" />
                <path
                  d="M0 590 L190 500 L350 545 L560 440 L760 515 L980 410 L1180 485 L1440 390 L1440 720 L0 720 Z"
                  fill="url(#ridgeA)"
                />
                <path
                  d="M0 640 L240 560 L470 610 L710 520 L950 590 L1220 510 L1440 565 L1440 720 L0 720 Z"
                  fill="url(#ridgeB)"
                />
                <defs>
                  <linearGradient id="ridgeA" x1="720" y1="390" x2="720" y2="720" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#1e3a5f" stopOpacity="0.55" />
                    <stop offset="1" stopColor="#09121e" />
                  </linearGradient>
                  <linearGradient id="ridgeB" x1="720" y1="510" x2="720" y2="720" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#0f2538" stopOpacity="0.85" />
                    <stop offset="1" stopColor="#09121e" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            <div className="relative z-10 mx-auto max-w-7xl w-full grid lg:grid-cols-[1.1fr_1fr] gap-10 xl:gap-14 items-center">
              {/* Left Hero Copy */}
              <div className="stack gap-6">
                <div className="inline-flex items-center gap-2.5 self-start rounded-full bg-white/7 backdrop-blur-md border border-white/12 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-200">
                  <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
                  Sri Lanka National Emergency Network · 25 Districts
                </div>

                <h1 className="text-4xl sm:text-5xl xl:text-[3.7rem] font-extrabold leading-[1.03] tracking-[-0.03em] text-white">
                  PROTECTING LIVES
                  <span className="block text-sky-300 mt-1">WHEN EVERY MINUTE</span>
                  <span className="block mt-1">MATTERS.</span>
                </h1>

                <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-xl">
                  Real-time verified disaster alerts, interactive Sri Lanka hazard mapping, open
                  shelter tracking, and direct multi-agency coordination across all 5 emergency
                  departments.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={openEmergencyModal}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white px-6 h-12 font-bold text-sm shadow-[0_10px_28px_rgba(244,63,94,0.38)] hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <Siren size={17} />
                    Report an Emergency
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('map')}
                    className="inline-flex items-center gap-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/18 text-white px-6 h-12 font-semibold text-sm backdrop-blur-md hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <Compass size={17} />
                    Explore Live Map
                  </button>
                </div>

                {/* Compact Live Telemetry Footer Row */}
                <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/10 max-w-md">
                  <div>
                    <div className="font-mono text-2xl font-bold text-white">
                      {loading ? '…' : feed.alerts.length}
                    </div>
                    <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                      Live Alerts
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-2xl font-bold text-teal-300">5</div>
                    <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                      Dept Portals
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-2xl font-bold text-sky-300">24/7</div>
                    <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                      Islandwide
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Live Situation Glass Telemetry Panel */}
              <div className="rounded-3xl bg-[#111c2d]/80 backdrop-blur-2xl border border-white/12 p-5 sm:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.45)] stack gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold tracking-wider uppercase text-white">
                      Live Situation
                    </h2>
                    <p className="text-[11px] text-slate-400 uppercase tracking-widest font-medium">
                      Real-time verified feed
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-full bg-white/6 border border-white/10 p-0.5">
                      {[
                        ['overview', 'OVERVIEW'],
                        ['telemetry', 'TELEMETRY'],
                      ].map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setPanelTab(k)}
                          className={
                            'rounded-full px-3 h-7 text-[10px] font-bold tracking-wider transition-all ' +
                            (panelTab === k
                              ? 'bg-white/18 text-white'
                              : 'text-slate-400 hover:text-white')
                          }
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={loadFeed}
                      title="Refresh live feed"
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-3 h-7 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <span className="size-1.5 rounded-full bg-emerald-400" />
                      Live Feed
                    </button>
                  </div>
                </div>

                {panelTab === 'overview' ? (
                  <div key="overview" className="stack gap-3.5 dmeas-pop">
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => switchTab('alerts')}
                        className="text-left rounded-2xl bg-amber-500/12 border border-amber-400/25 p-4 hover:bg-amber-500/18 transition-all hover:-translate-y-0.5"
                      >
                        <div className="flex items-center justify-between text-amber-300">
                          <span className="font-mono text-3xl font-bold">
                            {loading ? '…' : feed.alerts.length}
                          </span>
                          <AlertTriangle size={16} />
                        </div>
                        <div className="text-xs font-medium text-amber-100/90 mt-1">
                          Active Alerts
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => switchTab('map')}
                        className="text-left rounded-2xl bg-rose-500/12 border border-rose-400/25 p-4 hover:bg-rose-500/18 transition-all hover:-translate-y-0.5"
                      >
                        <div className="flex items-center justify-between text-rose-300">
                          <span className="font-mono text-3xl font-bold">
                            {loading ? '…' : criticalCount}
                          </span>
                          <ShieldAlert size={16} />
                        </div>
                        <div className="text-xs font-medium text-rose-100/90 mt-1">
                          Critical / High
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => switchTab('map')}
                        className="text-left rounded-2xl bg-white/6 border border-white/12 p-4 hover:bg-white/10 transition-all hover:-translate-y-0.5"
                      >
                        <div className="font-mono text-3xl font-bold text-white">
                          {loading ? '…' : feed.reports.length}
                        </div>
                        <div className="text-xs font-medium text-slate-300 mt-1">
                          Verified Incidents
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => switchTab('map')}
                        className="text-left rounded-2xl bg-teal-500/12 border border-teal-400/25 p-4 hover:bg-teal-500/18 transition-all hover:-translate-y-0.5"
                      >
                        <div className="font-mono text-3xl font-bold text-teal-300">
                          {loading ? '…' : feed.shelters.length}
                        </div>
                        <div className="text-xs font-medium text-teal-100/90 mt-1">
                          Open Shelters &amp; Hospitals
                        </div>
                      </button>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      {/* Animated Live Radar Card */}
                      <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 flex flex-col justify-between min-h-36">
                        <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                          Live Radar &amp; Signal
                        </div>
                        <svg viewBox="0 0 220 90" className="w-full h-24 overflow-visible">
                          <circle cx="110" cy="48" r="24" stroke="#2dd4bf" strokeOpacity="0.22" fill="none" />
                          <circle cx="110" cy="48" r="38" stroke="#38bdf8" strokeOpacity="0.14" fill="none" />
                          <circle
                            cx="110"
                            cy="48"
                            r="16"
                            stroke="#2dd4bf"
                            strokeWidth="1.5"
                            fill="none"
                            className="dmeas-radar-ring"
                          />
                          <path
                            d="M10 66 Q 58 46, 110 48 T 210 34"
                            stroke="url(#waveGrad)"
                            strokeWidth="2.5"
                            fill="none"
                            strokeLinecap="round"
                          />
                          <circle cx="110" cy="48" r="4.5" fill="#5eead4" />
                          <defs>
                            <linearGradient id="waveGrad" x1="10" y1="66" x2="210" y2="34" gradientUnits="userSpaceOnUse">
                              <stop stopColor="#38bdf8" />
                              <stop offset="1" stopColor="#2dd4bf" />
                            </linearGradient>
                          </defs>
                        </svg>
                      </div>

                      {/* Agency Network Readiness */}
                      <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 stack gap-2.5">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest">
                          <span className="text-slate-400">Agency Network</span>
                          <span className="text-emerald-400">24/7 Online</span>
                        </div>
                        {[
                          ['DMC & Local (117)', 98, 'bg-amber-400'],
                          ['Police (119)', 96, 'bg-sky-400'],
                          ['Fire & Rescue (110)', 94, 'bg-rose-400'],
                          ['Medical EMS (1990)', 97, 'bg-emerald-400'],
                        ].map(([name, pct, bar]) => (
                          <div key={name} className="space-y-1">
                            <div className="flex justify-between text-[11px] text-slate-300 font-medium">
                              <span>{name}</span>
                              <span className="font-mono text-white">{pct}%</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div key="telemetry" className="stack gap-3.5 dmeas-pop">
                    <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 stack gap-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                          Shelter &amp; Hospital Availability
                        </span>
                        <span className="font-mono text-xs text-teal-300">
                          {freeSpaces} free / {totalCapacity} total
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-teal-400 to-sky-400"
                          style={{
                            width: totalCapacity
                              ? `${Math.min(100, Math.round((freeSpaces / totalCapacity) * 100))}%`
                              : '0%',
                          }}
                        />
                      </div>
                      <p className="text-xs text-slate-400">
                        {feed.shelters.length} open emergency facility(ies) reporting capacity live.
                      </p>
                    </div>

                    <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 stack gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                          Active Districts Monitored
                        </span>
                        <button
                          type="button"
                          onClick={loadFeed}
                          className="inline-flex items-center gap-1 text-xs text-sky-300 hover:underline"
                        >
                          <RefreshCw size={12} /> Refresh
                        </button>
                      </div>
                      {!districtCounts.length ? (
                        <p className="text-xs text-slate-400">
                          No active verified incidents across Sri Lanka&apos;s 25 districts right now.
                        </p>
                      ) : (
                        districtCounts.map(([d, count]) => (
                          <div key={d} className="flex items-center justify-between text-xs text-slate-200">
                            <span>{d}</span>
                            <span className="font-mono font-bold text-amber-300">
                              {count} active
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Crisp High-Contrast Light Editorial Content Below Hero */}
          <div className="mx-auto max-w-7xl px-4 sm:px-8 py-14 stack gap-14">
            {feedError && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                {feedError}
              </div>
            )}

            {/* Section 1: Coordinated National Response (Pastel Interactive Agency Cards) */}
            <Reveal className="stack gap-6">
              <div className="stack gap-2 max-w-2xl">
                <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-sea">
                  Multi-Agency Command
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                  One Coordinated National Response
                </h2>
                <p className="text-slate-600 leading-relaxed">
                  Every verified disaster report is routed directly to the responsible Sri Lankan
                  department portal and field teams. Tap any agency card to dial its emergency
                  hotline directly.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {AGENCIES.map((a) => {
                  const Icon = a.Icon
                  return (
                    <a
                      key={a.number}
                      href={'tel:' + a.number}
                      className={`dmeas-card-hover rounded-3xl border p-6 flex flex-col justify-between gap-5 ${a.card}`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`grid size-11 place-items-center rounded-2xl bg-white shadow-xs ${a.iconColor}`}
                        >
                          <Icon size={20} />
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 font-mono text-xs font-bold text-slate-900 shadow-xs">
                          <Phone size={12} className="text-emerald-600" />
                          {a.number}
                        </span>
                      </div>
                      <div className="stack gap-1.5">
                        <h3 className="text-base font-bold text-slate-900">{a.name}</h3>
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                          {a.desc}
                        </p>
                      </div>
                      <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${a.linkColor}`}>
                        <Phone size={13} />
                        Tap to call {a.number}
                      </span>
                    </a>
                  )
                })}
              </div>
            </Reveal>

            {/* Section 2: Live Map & Active Public Alerts Split */}
            <Reveal className="grid xl:grid-cols-[1.45fr_1fr] gap-6 items-start">
              <section className="rounded-3xl border border-slate-200/80 bg-white shadow-sm p-5 sm:p-6 stack gap-3">
                <div className="line justify-between">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">
                      Live Sri Lanka Disaster Map
                    </h2>
                    <p className="quiet">
                      Verified danger zones, evacuation corridors, open shelters &amp; hospitals.
                    </p>
                  </div>
                  <button type="button" className="link text-sm" onClick={() => switchTab('map')}>
                    Full interactive map →
                  </button>
                </div>
                <IncidentMap data={feed} />
              </section>

              <section className="rounded-3xl border border-slate-200/80 bg-white shadow-sm p-5 sm:p-6 stack gap-3">
                <div className="line justify-between">
                  <h2 className="text-xl font-bold text-slate-900">Active Public Alerts</h2>
                  <button
                    type="button"
                    className="link text-sm"
                    onClick={() => switchTab('alerts')}
                  >
                    View all →
                  </button>
                </div>
                {!feed.alerts.length ? (
                  <Empty>
                    No active public disaster alerts right now. Review our Safety Guide to stay
                    prepared.
                  </Empty>
                ) : (
                  <div className="stack gap-3">
                    {feed.alerts.slice(0, 4).map((a) => (
                      <article
                        key={a.id}
                        className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 stack gap-1.5 transition-all hover:border-rose-200 hover:bg-white hover:shadow-sm"
                      >
                        <div className="line">
                          <Badge value={a.severity} />
                          <small>{when(a.created)}</small>
                        </div>
                        <h3 className="text-slate-900">{a.title}</h3>
                        <p className="text-xs sm:text-sm text-slate-600">{a.body}</p>
                        <small>
                          {a.label} · {a.radius} km danger zone
                        </small>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </Reveal>

            {/* Section 3: High-Contrast Dark Navy Preparedness Banner */}
            <Reveal>
              <section className="rounded-3xl bg-gradient-to-br from-[#0c1627] via-[#132640] to-[#173652] text-white p-7 sm:p-10 shadow-2xl grid lg:grid-cols-[1.15fr_1fr] gap-8 items-center">
                <div className="stack gap-4">
                  <span className="inline-flex items-center gap-2 self-start rounded-full bg-white/10 border border-white/15 px-3.5 py-1 text-xs font-semibold text-teal-200">
                    <BookOpen size={14} />
                    Citizen Preparedness
                  </span>
                  <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
                    Stay Prepared Before Disaster Strikes
                  </h2>
                  <p className="text-slate-300 leading-relaxed max-w-lg">
                    Register for free district-specific push, SMS, and email alerts, follow official
                    Sri Lanka evacuation guides, and keep emergency numbers within reach.
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => switchTab('safety')}
                      className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-950 px-5 h-11 text-sm font-bold hover:bg-teal-50 hover:scale-[1.02] active:scale-[0.98]"
                    >
                      <ShieldCheck size={16} />
                      Open Safety Guidelines
                    </button>
                    <button
                      type="button"
                      onClick={() => onAuth('register')}
                      className="inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/18 border border-white/20 text-white px-5 h-11 text-sm font-semibold"
                    >
                      Register for Nearby Alerts <ArrowRight size={15} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[
                    ['National Disaster Mgmt (DMC)', '117'],
                    ['Police Emergency', '119'],
                    ['Fire & Rescue Services', '110'],
                    ['Suwa Seriya Ambulance', '1990'],
                  ].map(([title, num]) => (
                    <a
                      key={num}
                      href={'tel:' + num}
                      className="rounded-2xl bg-white/8 hover:bg-white/14 border border-white/12 p-4 stack gap-1.5 transition-all hover:-translate-y-1"
                    >
                      <span className="text-xs text-slate-300 font-medium">{title}</span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-xl font-bold text-white">
                        <Phone size={15} className="text-teal-300" />
                        {num}
                      </span>
                    </a>
                  ))}
                </div>
              </section>
            </Reveal>
          </div>
        </div>
      )}

      {/* TAB 2: PUBLIC ALERTS */}
      {tab === 'alerts' && (
        <main
          key="alerts"
          className="mx-auto max-w-6xl px-4 sm:px-6 pt-32 sm:pt-36 lg:pt-28 pb-16 stack gap-5 dmeas-pop"
        >
          <section className="rounded-3xl bg-gradient-to-br from-[#0b1623] via-[#13283d] to-[#17394d] text-white p-6 sm:p-8 shadow-lg flex flex-wrap items-center justify-between gap-4">
            <div className="stack gap-1.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold">Live Public Disaster Alerts</h1>
              <p className="text-slate-300 text-sm max-w-xl">
                Verified active warnings across Sri Lanka. Create a free account to receive
                automatic geo-targeted alerts for your saved home location.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onAuth('register')}
              className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-950 px-5 h-11 text-sm font-bold hover:bg-teal-50"
            >
              Enable personal nearby alerts <ArrowRight size={16} />
            </button>
          </section>

          <input
            type="search"
            placeholder="Filter alerts by district, hazard or town…"
            aria-label="Filter public alerts"
            value={alertQuery}
            onChange={(e) => setAlertQuery(e.target.value)}
            className="rounded-2xl bg-white shadow-xs"
          />

          {!filteredAlerts.length ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8">
              <Empty>No active public alerts match your search right now.</Empty>
            </div>
          ) : (
            <div className="stack gap-4">
              {filteredAlerts.map((a) => (
                <article
                  key={a.id}
                  className="dmeas-card-hover rounded-3xl border border-rose-200/80 bg-white p-5 sm:p-6 shadow-xs stack gap-2.5"
                >
                  <div className="line">
                    <Badge value="active" />
                    <Badge value={a.severity} />
                    <small>{when(a.created)}</small>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">{a.title}</h2>
                  <p className="text-slate-700">{a.body}</p>
                  <p className="quiet">
                    {a.department} · {a.label} ({a.district}) · {a.radius} km affected zone ·
                    Expires {when(a.expires)}
                  </p>
                  <div className="line pt-1">
                    <button
                      type="button"
                      className="action text-xs"
                      onClick={() => switchTab('map')}
                    >
                      <MapPin size={15} />
                      View danger zone &amp; shelters →
                    </button>
                    <button
                      type="button"
                      className="soft text-xs"
                      onClick={() => switchTab('safety')}
                    >
                      <ShieldCheck size={15} />
                      Safety guidelines →
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </main>
      )}

      {/* TAB 3: PUBLIC DISASTER MAP & OPEN SHELTERS */}
      {tab === 'map' && (
        <main
          key="map"
          className="mx-auto max-w-7xl px-4 sm:px-6 pt-32 sm:pt-36 lg:pt-28 pb-16 stack gap-6 dmeas-pop"
        >
          <section className="rounded-3xl border border-slate-200/80 bg-white shadow-sm p-5 sm:p-6 stack gap-4">
            <div className="line justify-between">
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                  Live Disaster &amp; Shelter Map
                </h1>
                <p className="quiet">
                  Toggle affected zones, evacuation routes, shelters, hospitals, and satellite
                  imagery.
                </p>
              </div>
              <button type="button" className="action text-xs" onClick={() => onAuth('signin')}>
                <MapIcon size={15} />
                Sign in to report an incident
              </button>
            </div>
            <IncidentMap data={feed} large />
          </section>

          <section className="rounded-3xl border border-slate-200/80 bg-white shadow-sm p-5 sm:p-6 stack gap-4">
            <h2 className="text-xl font-bold text-slate-900">
              Open Emergency Shelters &amp; Hospitals ({feed.shelters.length})
            </h2>
            {!feed.shelters.length ? (
              <Empty>No open facilities are currently listed.</Empty>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {feed.shelters.map((s) => (
                  <article
                    key={s.id}
                    className="dmeas-card-hover rounded-2xl border border-slate-200 bg-slate-50/50 p-4 stack gap-2"
                  >
                    <div className="line justify-between">
                      <h3 className="text-slate-900">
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
        </main>
      )}

      {/* TAB 4: PUBLIC SAFETY GUIDELINES */}
      {tab === 'safety' && (
        <main
          key="safety"
          className="mx-auto max-w-6xl px-4 sm:px-6 pt-32 sm:pt-36 lg:pt-28 pb-16"
        >
          <SafetyGuidelines onSignIn={() => onAuth('register')} />
        </main>
      )}

      {/* Floating Scroll-to-Top Button (sits cleanly above the Emergency button) */}
      {showTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll back to top"
          className="dmeas-pop fixed right-4 bottom-24 z-30 grid size-11 place-items-center rounded-full bg-white text-slate-800 border border-slate-200 shadow-lg hover:scale-110 active:scale-95"
        >
          <ArrowUp size={18} />
        </button>
      )}
    </div>
  )
}