import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  Flame,
  HeartPulse,
  Landmark,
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
  Sparkles,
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
  { label: 'Police', number: '119', accent: 'text-sky-700 bg-sky-50 border-sky-200/80' },
  { label: 'Fire & Rescue', number: '110', accent: 'text-rose-700 bg-rose-50 border-rose-200/80' },
  { label: 'Suwa Seriya', number: '1990', accent: 'text-emerald-700 bg-emerald-50 border-emerald-200/80' },
  { label: 'DMC Hotline', number: '117', accent: 'text-amber-800 bg-amber-50 border-amber-200/80' },
]

const DEPT_PORTALS = [
  {
    name: 'Police Department',
    code: '119',
    tel: '119',
    role: 'Road accidents, crowd safety & perimeter control',
    Icon: Shield,
    badge: 'bg-sky-100/80 text-sky-800',
  },
  {
    name: 'Fire & Rescue Service',
    code: '110',
    tel: '110',
    role: 'Fires, urban search & rescue, hazmat containment',
    Icon: Flame,
    badge: 'bg-rose-100/80 text-rose-800',
  },
  {
    name: 'Hospital & Ambulance',
    code: '1990',
    tel: '1990',
    role: 'Medical dispatch, trauma readiness & triage',
    Icon: HeartPulse,
    badge: 'bg-emerald-100/80 text-emerald-800',
  },
  {
    name: 'Local Government',
    code: 'Civic',
    tel: null,
    role: 'Infrastructure clearance, roads & relief shelters',
    Icon: Landmark,
    badge: 'bg-amber-100/80 text-amber-900',
  },
  {
    name: 'Disaster Mgmt Centre',
    code: '117',
    tel: '117',
    role: 'Floods, landslides, cyclones & islandwide alerts',
    Icon: Building2,
    badge: 'bg-teal-100/80 text-teal-900',
  },
]

const WORKFLOW_STEPS = [
  ['01', 'Report or SOS', 'GPS + media submitted'],
  ['02', 'Authority Verifies', 'Auto-alerts nearby civilians'],
  ['03', 'Dept Dispatches', '5 specialized portals assign units'],
  ['04', 'Live Resolution', 'Responder GPS & public updates'],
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
      { threshold: 0.08 },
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
      <section className="rounded-[28px] bg-gradient-to-br from-[#063b37] via-[#094e48] to-[#0d675f] text-white p-6 sm:p-8 shadow-xl border border-teal-300/15 stack gap-4">
        <div className="inline-flex items-center gap-2 self-start rounded-full bg-white/10 backdrop-blur-md border border-white/15 px-3.5 py-1.5 text-xs font-semibold text-teal-100">
          <BookOpen size={14} />
          Sri Lanka Public Safety &amp; Preparedness Hub
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
          Disaster Safety Guidelines
        </h1>
        <p className="text-teal-50/85 max-w-2xl leading-relaxed">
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
                    ? 'bg-[#fffdf8] text-[#063b37] border-white shadow-lg scale-[1.03]'
                    : 'bg-white/10 text-teal-50 border-white/15 hover:bg-white/20 hover:text-white')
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
        className="rounded-[28px] border border-[#063b37]/10 bg-white shadow-xs p-5 sm:p-7 stack gap-5 dmeas-pop"
      >
        <div className="line justify-between">
          <div>
            <div className="line">
              <span className="text-2xl">{guide.emoji}</span>
              <h2 className="text-xl sm:text-2xl font-bold text-[#072826]">
                {guide.title} Safety Guide
              </h2>
            </div>
            <p className="quiet mt-1">{guide.summary}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3.5 py-1.5 text-xs font-bold text-rose-900">
            <Phone size={14} />
            {guide.helpline}
          </span>
        </div>

        <div
          className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-[#f4f1e8] border border-[#063b37]/10 self-start"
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
                  ? 'bg-[#063b37] text-white shadow-sm'
                  : 'text-slate-700 hover:text-[#063b37] hover:bg-white/80')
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
              className="flex items-start gap-3 rounded-2xl border border-[#063b37]/10 bg-[#faf8f3] p-4 transition-colors hover:bg-teal-50/40"
            >
              <span className="grid place-items-center size-7 rounded-full bg-[#063b37] text-white text-xs font-bold shrink-0 mt-0.5">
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

      <section className="rounded-[28px] border border-[#063b37]/10 bg-white shadow-xs p-5 sm:p-7 stack gap-4">
        <div className="line justify-between">
          <div>
            <h2 className="text-[#072826]">72-Hour Family Emergency Go-Bag Checklist</h2>
            <p className="quiet">Tick items as you pack — progress saves in your browser.</p>
          </div>
          <span className="rounded-full bg-teal-50 border border-teal-200 px-3 py-1 font-mono text-xs font-bold text-[#063b37]">
            {checked.length}/{GO_BAG_ITEMS.length} · {bagPct}%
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
                    : 'border-[#063b37]/10 bg-[#faf8f3] hover:border-teal-300 hover:bg-white')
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
          <div className="rounded-2xl bg-[#f6f4ee] border border-[#063b37]/10 p-4 line justify-between">
            <span className="text-sm text-slate-700">
              Sign in to unlock interactive readiness quizzes, badges, and personalized nearby
              alerts.
            </span>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#063b37] hover:bg-[#094e48] text-white px-4 h-10 text-xs font-bold"
              onClick={onSignIn}
            >
              Create free account <ArrowRight size={14} />
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

export function PublicPortal({ onAuth }) {
  const [tab, setTab] = useState('home')
  const [telemetryView, setTelemetryView] = useState('counts')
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

  const freePct = totalCapacity ? Math.min(100, Math.round((freeSpaces / totalCapacity) * 100)) : 0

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
    <div className="min-h-dvh bg-[#f6f4ee] text-[#072826]">
      {/* Single Unified Floating Frosted-Ivory Glass Pill Navigation Bar */}
      <header className="fixed top-3 sm:top-4 inset-x-0 z-40 px-3 sm:px-6 pointer-events-none">
        <div className="dmeas-glass-pill pointer-events-auto mx-auto max-w-5xl rounded-3xl lg:rounded-full px-3 sm:px-4 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5">
          {/* Brand Emblem */}
          <button
            type="button"
            onClick={() => switchTab('home')}
            className="flex items-center gap-2.5 text-left hover:opacity-90 active:scale-[0.98]"
          >
            <span className="grid size-9 place-items-center rounded-full bg-[#063b37] text-teal-200 shadow-sm shrink-0">
              <RadioTower size={16} />
            </span>
            <span className="leading-none">
              <span className="flex items-center gap-1.5 font-extrabold text-sm tracking-tight text-[#072826]">
                DMEAS
                <span className="rounded-md bg-teal-100/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#063b37]">
                  LK
                </span>
              </span>
              <span className="hidden sm:block text-[11px] text-slate-500 font-medium mt-0.5">
                Emergency Alert Portal
              </span>
            </span>
          </button>

          {/* Center Segmented Pill Track */}
          <nav
            aria-label="Public portal navigation"
            className="order-3 lg:order-2 w-full lg:w-auto rounded-full bg-[#063b37]/[0.055] p-1 flex items-center justify-center gap-1 overflow-x-auto"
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
                    'inline-flex items-center gap-1.5 rounded-full px-3.5 sm:px-4 h-8 text-xs sm:text-[13px] font-semibold whitespace-nowrap transition-all duration-200 ' +
                    (active
                      ? 'bg-[#063b37] text-white shadow-sm'
                      : 'text-slate-700 hover:text-[#063b37] hover:bg-white/70')
                  }
                >
                  {label}
                  {key === 'alerts' && feed.alerts.length > 0 && (
                    <span
                      className={
                        'rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none ' +
                        (active ? 'bg-rose-500 text-white' : 'bg-rose-600 text-white')
                      }
                    >
                      {feed.alerts.length}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          {/* Right Quick Actions */}
          <div className="order-2 lg:order-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={openEmergencyModal}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white px-3.5 h-9 text-xs font-bold shadow-[0_6px_18px_rgba(225,29,72,0.28)] hover:scale-[1.03] active:scale-[0.97] whitespace-nowrap"
            >
              <Siren size={14} />
              <span className="hidden sm:inline">Report SOS</span>
              <span className="sm:hidden">SOS</span>
            </button>
            <button
              type="button"
              onClick={() => onAuth('signin')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#063b37]/[0.08] hover:bg-[#063b37] text-[#063b37] hover:text-white px-3.5 h-9 text-xs font-bold whitespace-nowrap"
            >
              <LogIn size={13} />
              Sign In
            </button>
          </div>
        </div>
      </header>

      {/* TAB 1: WARM IVORY CENTERED HERO + ASYMMETRIC LIVE BENTO GRID */}
      {tab === 'home' && (
        <div key="home" className="dmeas-pop">
          {/* Daylight Atmospheric Emerald-Ivory Centered Hero */}
          <section className="relative overflow-hidden pt-32 sm:pt-36 lg:pt-32 pb-12 sm:pb-16 px-4 sm:px-8">
            {/* Soft Emerald-Mint & Warm Gold Daylight Mesh + Topographic Contours */}
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(13,148,136,0.14),transparent_60%),radial-gradient(ellipse_at_85%_30%,rgba(217,119,6,0.09),transparent_48%),radial-gradient(ellipse_at_15%_40%,rgba(6,78,73,0.08),transparent_52%)]" />
              <svg
                className="absolute inset-0 w-full h-full opacity-[0.07]"
                viewBox="0 0 1440 520"
                preserveAspectRatio="xMidYMid slice"
                fill="none"
              >
                <path
                  d="M-60 360 C 260 270, 520 440, 820 330 C 1080 235, 1280 310, 1500 240"
                  stroke="#064e49"
                  strokeWidth="1.5"
                />
                <path
                  d="M-60 420 C 280 330, 560 490, 860 385 C 1110 295, 1300 365, 1500 300"
                  stroke="#064e49"
                  strokeWidth="1.5"
                />
                <path
                  d="M-60 295 C 240 215, 490 375, 790 270 C 1050 180, 1260 250, 1500 185"
                  stroke="#0d9488"
                  strokeWidth="1.2"
                  strokeDasharray="6 6"
                />
              </svg>
            </div>

            <div className="relative z-10 mx-auto max-w-4xl text-center flex flex-col items-center gap-6">
              {/* Live Status Pill */}
              <div className="inline-flex flex-wrap items-center justify-center gap-2.5 rounded-full bg-white/85 backdrop-blur-md border border-[#063b37]/12 px-4 py-1.5 shadow-xs">
                <span className="relative flex size-2.5">
                  <span className="dmeas-live-ring absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                  <span className="relative inline-flex rounded-full size-2.5 bg-emerald-600" />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#063b37]">
                  Sri Lanka National Disaster Network · 25 Districts
                </span>
                <button
                  type="button"
                  onClick={loadFeed}
                  title="Refresh live feed"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800"
                >
                  <RefreshCw size={11} />
                  {loading ? 'Syncing…' : 'Live'}
                </button>
              </div>

              {/* Bold Editorial Centered Display Title */}
              <h1 className="text-4xl sm:text-5xl lg:text-[3.85rem] font-extrabold leading-[1.06] tracking-[-0.035em] text-[#072826]">
                Stay Ahead of{' '}
                <span className="bg-gradient-to-r from-[#064e49] via-[#0d9488] to-[#0f766e] bg-clip-text text-transparent">
                  Every Emergency
                </span>{' '}
                Across Sri Lanka.
              </h1>

              <p className="text-slate-600 text-base sm:text-lg leading-relaxed max-w-2xl">
                Verified real-time public warnings, interactive islandwide hazard and shelter
                mapping, coordinated 5-department dispatch, and step-by-step safety guides — open to
                every citizen with or without an account.
              </p>

              {/* Primary Action Row */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={openEmergencyModal}
                  className="inline-flex items-center gap-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white px-6 h-12 font-bold text-sm shadow-[0_12px_28px_rgba(225,29,72,0.30)] hover:scale-[1.03] active:scale-[0.98]"
                >
                  <Siren size={17} />
                  Report an Emergency (SOS)
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('map')}
                  className="inline-flex items-center gap-2 rounded-full bg-[#063b37] hover:bg-[#094f49] text-white px-6 h-12 font-bold text-sm shadow-[0_10px_24px_rgba(6,59,55,0.20)] hover:scale-[1.03] active:scale-[0.98]"
                >
                  <Compass size={17} />
                  Open Live Disaster Map
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('safety')}
                  className="inline-flex items-center gap-2 rounded-full bg-white hover:bg-[#fbf9f3] border border-[#063b37]/15 text-[#072826] px-5 h-12 font-semibold text-sm shadow-xs hover:scale-[1.02] active:scale-[0.98]"
                >
                  <BookOpen size={16} />
                  Safety Guides
                </button>
              </div>

              {/* Instant One-Tap Emergency Hotline Strip */}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-3">
                <span className="text-xs font-semibold text-slate-500 mr-1">
                  24/7 Direct Hotlines:
                </span>
                {HOTLINES.map((h) => (
                  <a
                    key={h.number}
                    href={'tel:' + h.number}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-sm ${h.accent}`}
                  >
                    <Phone size={12} />
                    <span>{h.label}</span>
                    <span className="font-mono">{h.number}</span>
                  </a>
                ))}
              </div>
            </div>
          </section>

          {/* Main Asymmetric Interactive Live Bento Grid */}
          <main className="mx-auto max-w-7xl px-4 sm:px-8 pb-16 stack gap-6">
            {feedError && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                {feedError}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* BENTO CARD 1 (7 cols): Live Embedded Interactive Sri Lanka Map */}
              <Reveal className="lg:col-span-7 flex">
                <section className="dmeas-bento w-full rounded-[28px] bg-white border border-[#063b37]/10 shadow-xs p-5 sm:p-6 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#0d7a71]">
                        Interactive Live Map
                      </span>
                      <h2 className="text-lg sm:text-xl font-extrabold text-[#072826]">
                        Active Hazard Zones &amp; Open Shelters
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchTab('map')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f1e8] hover:bg-[#063b37] text-[#063b37] hover:text-white px-4 h-9 text-xs font-bold"
                    >
                      Expand Full Map <ArrowRight size={14} />
                    </button>
                  </div>
                  <div className="flex-1 min-w-0">
                    <IncidentMap data={feed} />
                  </div>
                </section>
              </Reveal>

              {/* BENTO CARD 2 (5 cols): Deep Forest Emerald High-Contrast Live Telemetry Card */}
              <Reveal className="lg:col-span-5 flex">
                <section className="dmeas-bento w-full rounded-[28px] bg-gradient-to-br from-[#063b37] via-[#084944] to-[#0a5a53] text-white border border-teal-300/15 shadow-xl p-5 sm:p-6 flex flex-col justify-between gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-[0.15em] text-teal-200/90">
                        Live Situation Feed
                      </span>
                      <h2 className="text-lg sm:text-xl font-extrabold text-white">
                        Islandwide Telemetry
                      </h2>
                    </div>
                    <div className="inline-flex rounded-full bg-white/10 border border-white/15 p-0.5">
                      {[
                        ['counts', 'STATS'],
                        ['districts', 'DISTRICTS'],
                      ].map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setTelemetryView(k)}
                          className={
                            'rounded-full px-3 h-7 text-[10px] font-bold tracking-wider transition-all ' +
                            (telemetryView === k
                              ? 'bg-[#fffdf8] text-[#063b37] shadow-xs'
                              : 'text-teal-100 hover:text-white')
                          }
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {telemetryView === 'counts' ? (
                    <div key="counts" className="stack gap-4 dmeas-pop flex-1">
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => switchTab('alerts')}
                          className="text-left rounded-2xl bg-amber-400/14 border border-amber-300/25 p-4 hover:bg-amber-400/22 transition-all hover:-translate-y-0.5"
                        >
                          <div className="flex items-center justify-between text-amber-200">
                            <span className="font-mono text-3xl font-bold">
                              {loading ? '…' : feed.alerts.length}
                            </span>
                            <Bell size={16} />
                          </div>
                          <div className="text-xs font-semibold text-amber-50/90 mt-1">
                            Active Alerts
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => switchTab('map')}
                          className="text-left rounded-2xl bg-rose-400/16 border border-rose-300/25 p-4 hover:bg-rose-400/24 transition-all hover:-translate-y-0.5"
                        >
                          <div className="flex items-center justify-between text-rose-200">
                            <span className="font-mono text-3xl font-bold">
                              {loading ? '…' : criticalCount}
                            </span>
                            <ShieldAlert size={16} />
                          </div>
                          <div className="text-xs font-semibold text-rose-50/90 mt-1">
                            High / Critical
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => switchTab('map')}
                          className="text-left rounded-2xl bg-white/8 border border-white/15 p-4 hover:bg-white/14 transition-all hover:-translate-y-0.5"
                        >
                          <div className="font-mono text-3xl font-bold text-white">
                            {loading ? '…' : feed.reports.length}
                          </div>
                          <div className="text-xs font-semibold text-teal-100/85 mt-1">
                            Verified Incidents
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => switchTab('map')}
                          className="text-left rounded-2xl bg-teal-300/14 border border-teal-200/25 p-4 hover:bg-teal-300/22 transition-all hover:-translate-y-0.5"
                        >
                          <div className="font-mono text-3xl font-bold text-teal-200">
                            {loading ? '…' : feed.shelters.length}
                          </div>
                          <div className="text-xs font-semibold text-teal-50/90 mt-1">
                            Open Shelters
                          </div>
                        </button>
                      </div>

                      {/* Shelter Capacity Meter */}
                      <div className="rounded-2xl bg-black/20 border border-white/12 p-4 stack gap-2.5 mt-auto">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-teal-100">
                            Shelter &amp; Hospital Availability
                          </span>
                          <span className="font-mono font-bold text-emerald-300">
                            {freeSpaces} free / {totalCapacity}
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-white/12 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-300 to-teal-300 transition-all duration-500"
                            style={{ width: `${freePct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-teal-100/75">
                          <span>Live capacity synced every 30s</span>
                          <span className="font-mono">{freePct}% open</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div key="districts" className="stack gap-3 dmeas-pop flex-1">
                      <div className="rounded-2xl bg-black/20 border border-white/12 p-4 stack gap-2.5 flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-teal-100">
                            District Activity Breakdown
                          </span>
                          <button
                            type="button"
                            onClick={loadFeed}
                            className="inline-flex items-center gap-1 text-xs text-teal-200 hover:text-white"
                          >
                            <RefreshCw size={12} /> Sync
                          </button>
                        </div>
                        {!districtCounts.length ? (
                          <p className="text-sm text-teal-100/80 py-6 text-center">
                            No active verified incidents reported across Sri Lanka&apos;s 25
                            districts right now.
                          </p>
                        ) : (
                          districtCounts.map(([district, count]) => (
                            <div
                              key={district}
                              className="flex items-center justify-between rounded-xl bg-white/8 px-3.5 py-2.5 text-sm"
                            >
                              <span className="font-semibold text-white">{district}</span>
                              <span className="rounded-full bg-amber-300/20 border border-amber-300/30 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-200">
                                {count} active
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onAuth('signin')}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#fffdf8] hover:bg-teal-50 text-[#063b37] h-11 text-xs font-extrabold"
                      >
                        Sign in for Personal District Alerts <ArrowRight size={14} />
                      </button>
                    </div>
                  )}
                </section>
              </Reveal>

              {/* BENTO CARD 3 (5 cols): Latest Verified Public Alerts */}
              <Reveal className="lg:col-span-5 flex">
                <section className="dmeas-bento w-full rounded-[28px] bg-white border border-[#063b37]/10 shadow-xs p-5 sm:p-6 flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-extrabold uppercase tracking-[0.15em] text-rose-700">
                        Verified Broadcasts
                      </span>
                      <h2 className="text-lg sm:text-xl font-extrabold text-[#072826]">
                        Active Public Alerts
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchTab('alerts')}
                      className="link text-xs inline-flex items-center gap-1"
                    >
                      All alerts <ArrowRight size={13} />
                    </button>
                  </div>

                  {!feed.alerts.length ? (
                    <div className="rounded-2xl bg-emerald-50/75 border border-emerald-200/80 p-5 text-center stack gap-2 my-auto">
                      <ShieldCheck size={30} className="mx-auto text-emerald-700" />
                      <h3 className="text-sm font-bold text-emerald-950">
                        All 25 Districts Currently Clear
                      </h3>
                      <p className="text-xs text-emerald-900/80 leading-relaxed">
                        No active public emergency alerts right now. Verified warnings appear here
                        automatically the moment authorities publish them.
                      </p>
                    </div>
                  ) : (
                    <div className="stack gap-3">
                      {feed.alerts.slice(0, 3).map((a) => (
                        <article
                          key={a.id}
                          className="rounded-2xl border border-[#063b37]/10 border-l-4 border-l-rose-600 bg-[#faf8f3] p-4 stack gap-1.5"
                        >
                          <div className="line justify-between">
                            <Badge value={a.severity} />
                            <small className="font-mono">{when(a.created)}</small>
                          </div>
                          <h3 className="text-sm font-bold text-[#072826]">{a.title}</h3>
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            {a.body}
                          </p>
                          <small className="font-medium text-slate-500">
                            {a.district} · {a.department}
                          </small>
                        </article>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => switchTab('alerts')}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#f4f1e8] hover:bg-[#063b37] text-[#063b37] hover:text-white h-10 text-xs font-bold"
                  >
                    <Bell size={14} />
                    Open Public Alert Bulletin ({feed.alerts.length})
                  </button>
                </section>
              </Reveal>

              {/* BENTO CARD 4 (7 cols): All 5 Sri Lankan Department Portals + Live Workflow */}
              <Reveal className="lg:col-span-7 flex">
                <section className="dmeas-bento w-full rounded-[28px] bg-[#fbf9f3] border border-[#063b37]/10 shadow-xs p-5 sm:p-6 flex flex-col justify-between gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#0d7a71]">
                        5-Department Command Architecture
                      </span>
                      <h2 className="text-lg sm:text-xl font-extrabold text-[#072826]">
                        Dedicated Sri Lankan Response Portals
                      </h2>
                    </div>
                    <span className="rounded-full bg-white border border-[#063b37]/12 px-3 py-1 text-[11px] font-bold text-[#063b37]">
                      5 Active Portals
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {DEPT_PORTALS.map((d) => {
                      const Icon = d.Icon
                      const inner = (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <span className={`grid size-9 place-items-center rounded-xl ${d.badge}`}>
                              <Icon size={17} />
                            </span>
                            <span className="font-mono text-xs font-extrabold text-[#063b37] bg-[#f4f1e8] rounded-full px-2.5 py-0.5">
                              {d.code}
                            </span>
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-[#072826]">{d.name}</h3>
                            <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                              {d.role}
                            </p>
                          </div>
                        </>
                      )
                      return d.tel ? (
                        <a
                          key={d.name}
                          href={'tel:' + d.tel}
                          className="rounded-2xl bg-white border border-[#063b37]/10 p-4 flex flex-col gap-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0d9488]/40 hover:shadow-md"
                        >
                          {inner}
                        </a>
                      ) : (
                        <div
                          key={d.name}
                          className="rounded-2xl bg-white border border-[#063b37]/10 p-4 flex flex-col gap-3"
                        >
                          {inner}
                        </div>
                      )
                    })}

                    {/* 6th Tile: Direct Staff Portal Sign-In */}
                    <button
                      type="button"
                      onClick={() => onAuth('signin')}
                      className="text-left rounded-2xl bg-[#063b37] hover:bg-[#094e48] text-white p-4 flex flex-col justify-between gap-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-200">
                        <Sparkles size={13} />
                        Role-Based Access
                      </span>
                      <div>
                        <div className="text-sm font-extrabold">
                          Officer &amp; Responder Login
                        </div>
                        <div className="text-xs text-teal-100/80 mt-0.5 flex items-center gap-1">
                          Open command dashboard <ArrowRight size={13} />
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Compact 4-Step Coordination Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-[#063b37]/10">
                    {WORKFLOW_STEPS.map(([num, title, sub]) => (
                      <div key={num} className="rounded-xl bg-white/80 px-3 py-2">
                        <span className="font-mono text-[10px] font-extrabold text-[#0d7a71]">
                          STEP {num}
                        </span>
                        <div className="text-xs font-bold text-[#072826]">{title}</div>
                        <div className="text-[11px] text-slate-500">{sub}</div>
                      </div>
                    ))}
                  </div>
                </section>
              </Reveal>

              {/* BENTO CARD 5 (12 cols): Citizen Preparedness Split Banner */}
              <Reveal className="lg:col-span-12">
                <section className="rounded-[30px] bg-gradient-to-r from-[#063b37] via-[#094e48] to-[#0c5d56] text-white p-7 sm:p-10 shadow-xl border border-teal-300/15 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
                  <div className="stack gap-2.5 max-w-2xl">
                    <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-amber-300/18 border border-amber-200/30 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-amber-200">
                      <BookOpen size={13} />
                      Citizen Readiness &amp; Free Alerts
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                      Be Ready Before Disaster Strikes
                    </h2>
                    <p className="text-teal-50/85 leading-relaxed">
                      Pack your 72-hour Go-Bag using our open disaster guides, or create a free
                      DMEAS Civilian account to receive personalized nearby alerts, upload field
                      evidence, and earn preparedness badges.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => switchTab('safety')}
                      className="inline-flex items-center gap-2 rounded-full bg-[#fffdf8] hover:bg-teal-50 text-[#063b37] px-5 h-12 text-sm font-extrabold shadow-md hover:scale-[1.03] active:scale-[0.98]"
                    >
                      <BookOpen size={16} />
                      Safety Guidelines
                    </button>
                    <button
                      type="button"
                      onClick={() => onAuth('register')}
                      className="inline-flex items-center gap-2 rounded-full bg-white/12 hover:bg-white/22 border border-white/25 text-white px-5 h-12 text-sm font-bold hover:scale-[1.03] active:scale-[0.98]"
                    >
                      Create Free Account <ArrowRight size={15} />
                    </button>
                  </div>
                </section>
              </Reveal>
            </div>
          </main>
        </div>
      )}

      {/* TAB 2: PUBLIC LIVE ALERTS */}
      {tab === 'alerts' && (
        <main
          key="alerts"
          className="mx-auto max-w-5xl px-4 sm:px-6 pt-32 sm:pt-36 lg:pt-28 pb-16 stack gap-5 dmeas-pop"
        >
          <section className="rounded-[28px] bg-white border border-[#063b37]/10 p-6 sm:p-7 shadow-xs stack gap-4">
            <div className="line justify-between">
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-[0.15em] text-rose-700">
                  Official Public Broadcasts
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#072826]">
                  Live Verified Disaster Alerts
                </h1>
                <p className="quiet mt-1">
                  Real-time emergency warnings published by Sri Lankan authorities.
                </p>
              </div>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-[#f4f1e8] hover:bg-[#063b37] text-[#063b37] hover:text-white px-4 h-10 text-xs font-bold"
                onClick={loadFeed}
              >
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
            <input
              type="search"
              value={alertQuery}
              onChange={(e) => setAlertQuery(e.target.value)}
              placeholder="Filter alerts by district, disaster type, or severity…"
            />
          </section>

          {!filteredAlerts.length ? (
            <div className="rounded-[28px] bg-white border border-[#063b37]/10 p-8 shadow-xs">
              <Empty>
                {feed.alerts.length
                  ? 'No alerts match your search filter.'
                  : 'No active public disaster alerts right now. Stay prepared using the Safety Guide.'}
              </Empty>
            </div>
          ) : (
            <div className="stack gap-4">
              {filteredAlerts.map((a) => (
                <article
                  key={a.id}
                  className="dmeas-bento rounded-[24px] bg-white border border-[#063b37]/10 border-l-4 border-l-rose-600 p-6 shadow-xs stack gap-2.5 break-words"
                >
                  <div className="line justify-between">
                    <div className="line">
                      <Badge value="active" />
                      <Badge value={a.severity} />
                      <small className="font-semibold text-[#063b37]">{a.district}</small>
                    </div>
                    <small className="font-mono">{when(a.created)}</small>
                  </div>
                  <h2 className="text-lg font-bold text-[#072826]">{a.title}</h2>
                  <p className="text-slate-700 leading-relaxed">{a.body}</p>
                  <div className="line justify-between pt-2 border-t border-[#063b37]/10">
                    <small>
                      {a.department} · {a.label} · {a.radius} km radius · Expires {when(a.expires)}
                    </small>
                    <button
                      type="button"
                      className="link text-xs"
                      onClick={() => switchTab('map')}
                    >
                      View on Disaster Map →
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
          className="mx-auto max-w-6xl px-4 sm:px-6 pt-32 sm:pt-36 lg:pt-28 pb-16 stack gap-6 dmeas-pop"
        >
          <section className="rounded-[28px] bg-white border border-[#063b37]/10 p-6 shadow-xs stack gap-4">
            <div className="line justify-between">
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#0d7a71]">
                  Live Sri Lanka Map
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#072826] flex items-center gap-2">
                  <MapIcon size={24} className="text-[#063b37]" />
                  Public Disaster &amp; Shelter Map
                </h1>
                <p className="quiet mt-1">
                  Toggle layers below to inspect active affected zones, evacuation corridors, open
                  shelters, and hospitals.
                </p>
              </div>
              <div className="line">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f1e8] hover:bg-[#063b37] text-[#063b37] hover:text-white px-4 h-10 text-xs font-bold"
                  onClick={loadFeed}
                >
                  <RefreshCw size={14} /> Refresh
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#063b37] hover:bg-[#094e48] text-white px-4 h-10 text-xs font-bold"
                  onClick={() => onAuth('signin')}
                >
                  Sign in to report
                </button>
              </div>
            </div>
            <IncidentMap data={feed} large />
          </section>

          <section className="stack gap-4">
            <div className="line justify-between">
              <h2 className="text-xl font-extrabold text-[#072826]">
                Open Shelters &amp; Hospitals ({feed.shelters.length})
              </h2>
              <span className="rounded-full bg-teal-50 border border-teal-200 px-3 py-1 font-mono text-xs font-bold text-[#063b37]">
                {freeSpaces} spaces free
              </span>
            </div>
            {!feed.shelters.length ? (
              <div className="rounded-[24px] bg-white border border-[#063b37]/10 p-6">
                <Empty>No open emergency shelters or hospitals listed right now.</Empty>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {feed.shelters.map((s) => (
                  <article
                    key={s.id}
                    className="dmeas-bento rounded-[24px] bg-white border border-[#063b37]/10 p-5 shadow-xs stack gap-2.5"
                  >
                    <div className="line justify-between">
                      <h3 className="font-bold text-[#072826]">{s.name}</h3>
                      <Badge value="open" />
                    </div>
                    <p className="quiet text-xs">
                      {s.kind} · {s.label}
                    </p>
                    <b className="text-sm text-[#063b37]">
                      {Math.max(0, s.capacity - s.occupied)} spaces free of {s.capacity}
                    </b>
                    <progress className="w-full accent-sea" value={s.occupied} max={s.capacity} />
                    <a
                      className="link line text-xs pt-1"
                      target="_blank"
                      rel="noreferrer"
                      href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=16/${s.lat}/${s.lng}`}
                    >
                      <MapPin size={14} /> Open in OpenStreetMap ↗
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
          className="mx-auto max-w-5xl px-4 sm:px-6 pt-32 sm:pt-36 lg:pt-28 pb-16 dmeas-pop"
        >
          <SafetyGuidelines onSignIn={() => onAuth('register')} />
        </main>
      )}

            {/* Deep Forest Emerald Civic Footer */}
      <footer className="bg-[#052e2b] text-teal-50/90 border-t border-teal-300/15 pt-14 pb-24 sm:pb-20 px-4 sm:px-8">
        <div className="mx-auto max-w-7xl stack gap-10">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {/* Brand & Mission */}
            <div className="stack gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-full bg-teal-400/15 border border-teal-300/25 text-teal-200 shrink-0">
                  <RadioTower size={17} />
                </span>
                <div>
                  <div className="flex items-center gap-1.5 font-extrabold text-base tracking-tight text-white">
                    DMEAS
                    <span className="rounded-md bg-teal-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-200">
                      LK
                    </span>
                  </div>
                  <div className="text-[11px] text-teal-200/75">Sri Lanka Alert Network</div>
                </div>
              </div>
              <p className="text-xs text-teal-100/75 leading-relaxed">
                Disaster Management &amp; Emergency Alerts System — real-time verified warnings,
                islandwide hazard &amp; shelter mapping, and coordinated 5-department response
                across Sri Lanka.
              </p>
              <span className="inline-flex items-center gap-2 self-start rounded-full bg-white/8 border border-white/12 px-3 py-1 text-[11px] font-semibold text-teal-200">
                <span className="size-1.5 rounded-full bg-emerald-400" />
                25 Districts · 5 Department Portals
              </span>
            </div>

            {/* Quick Portal Links */}
            <div className="stack gap-3">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.15em] text-teal-200">
                Portal Navigation
              </h3>
              <ul className="space-y-2 text-xs text-teal-100/80">
                <li>
                  <button
                    type="button"
                    className="hover:text-white transition-colors"
                    onClick={() => switchTab('home')}
                  >
                    Home Overview
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="hover:text-white transition-colors"
                    onClick={() => switchTab('alerts')}
                  >
                    Live Public Alerts
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="hover:text-white transition-colors"
                    onClick={() => switchTab('map')}
                  >
                    Disaster &amp; Shelter Map
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="hover:text-white transition-colors"
                    onClick={() => switchTab('safety')}
                  >
                    Disaster Safety Guide &amp; Go-Bag
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="text-rose-300 hover:text-rose-200 font-semibold transition-colors"
                    onClick={openEmergencyModal}
                  >
                    Report an Emergency (SOS)
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="hover:text-white transition-colors"
                    onClick={() => onAuth('signin')}
                  >
                    Staff &amp; Civilian Login
                  </button>
                </li>
              </ul>
            </div>

            {/* 24/7 Emergency Hotlines */}
            <div className="stack gap-3">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.15em] text-teal-200">
                24/7 Sri Lanka Hotlines
              </h3>
              <div className="grid gap-2">
                {HOTLINES.map((h) => (
                  <a
                    key={h.number}
                    href={'tel:' + h.number}
                    className="flex items-center justify-between rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 px-3 py-2 text-xs transition-colors"
                  >
                    <span className="flex items-center gap-2 text-teal-50/90">
                      <Phone size={12} className="text-teal-300" />
                      {h.label}
                    </span>
                    <span className="font-mono font-bold text-white">{h.number}</span>
                  </a>
                ))}
              </div>
            </div>

            {/* Development Team */}
            <div className="stack gap-3">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.15em] text-teal-200">
                Developed By
              </h3>
              <div className="grid gap-2.5">
                {[
                  ['HM', 'Haleema Mariyam'],
                  ['RF', 'Romina Fernando'],
                  ['TM', 'Tishan Maleesha'],
                ].map(([initials, name]) => (
                  <div
                    key={name}
                    className="flex items-center gap-3 rounded-xl bg-white/6 border border-white/10 px-3 py-2.5"
                  >
                    <span className="grid size-8 place-items-center rounded-full bg-teal-400/20 border border-teal-300/30 font-mono text-[11px] font-bold text-teal-200 shrink-0">
                      {initials}
                    </span>
                    <div className="leading-tight">
                      <div className="text-xs font-bold text-white">{name}</div>
                      <div className="text-[11px] text-teal-200/70">DMEAS Developer</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="border-t border-white/10 pt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-teal-100/70">
            <div>
              © {new Date().getFullYear()} DMEAS Sri Lanka · Disaster Management &amp; Emergency
              Alerts System
            </div>
            <div>
              Built by{' '}
              <span className="font-semibold text-white">
                Haleema Mariyam, Romina Fernando &amp; Tishan Maleesha
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* Floating Scroll-to-Top Button */}
      {showTop && (
        <button
          type="button"
          aria-label="Scroll back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="dmeas-pop dmeas-glass-emerald fixed right-5 bottom-20 z-30 grid size-11 place-items-center rounded-full text-teal-100 hover:scale-110 active:scale-95"
        >
          <ArrowUp size={18} />
        </button>
      )}
    </div>
  )
}