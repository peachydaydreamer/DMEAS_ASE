import { RadioTower, Inbox } from 'lucide-react'
import { readable, when } from './api'

export function Brand() {
  return (
    <div className="flex items-center gap-2.5 text-left">
      <span className="grid size-9 place-items-center rounded-full bg-teal-400/18 border border-teal-300/30 text-teal-200 shadow-sm shrink-0">
        <RadioTower size={17} />
      </span>
      <span className="leading-tight">
        <span className="flex items-center gap-1.5 font-extrabold text-base tracking-tight text-white">
          DMEAS
          <span className="rounded-md bg-teal-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-200">
            LK
          </span>
        </span>
        <span className="block text-[11px] text-teal-200/75 font-medium">
          Sri Lanka Alert Network
        </span>
      </span>
    </div>
  )
}

export function Empty({ children }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 text-center px-6 py-10 text-slate-500">
      <span className="grid size-12 place-items-center rounded-2xl bg-[#f4f1e8] text-[#063b37]/70">
        <Inbox size={24} />
      </span>
      <span className="max-w-sm text-sm">{children}</span>
    </div>
  )
}

export function Badge({ value }) {
  const tone = ['critical', 'rejected', 'cancelled', 'suspended', 'off_duty'].includes(value)
    ? 'bg-rose-50 text-rose-800 border-rose-200'
    : ['high', 'pending', 'received', 'standby'].includes(value)
      ? 'bg-amber-50 text-amber-900 border-amber-200'
      : ['accepted', 'en_route', 'on_scene', 'in_progress', 'responder', 'department'].includes(value)
        ? 'bg-sky-50 text-sky-900 border-sky-200'
        : ['verified', 'active', 'open', 'completed', 'under_control', 'available'].includes(value)
          ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
          : 'bg-[#f4f1e8] text-[#072826] border-[#063b37]/12'
  return (
    <span
      className={
        'inline-flex items-center px-2.5 py-0.5 text-[11px] font-bold rounded-full border ' + tone
      }
    >
      {readable(value)}
    </span>
  )
}

export function Timeline({ data, id }) {
  const list = data.events.filter((e) => e.incident === id)
  return (
    <ol className="pl-2">
      {list.map((e) => (
        <li className="border-l-2 border-edge px-5 pb-4 relative last:pb-0" key={e.id}>
          <span className="absolute -left-[6px] top-1 size-2.5 rounded-full bg-[#0d9488] ring-4 ring-teal-50" />
          <div className="line">
            <b>{readable(e.stage)}</b>
            <small className="font-mono">{when(e.created)}</small>
          </div>
          <p className="quiet break-words">{e.message}</p>
        </li>
      ))}
    </ol>
  )
}

export function Select({ name, items, title, value }) {
  return (
    <label>
      {title}
      <select required name={name} defaultValue={value || ''}>
        <option disabled value="">
          Select…
        </option>
        {items.map((v) => (
          <option key={v} value={v}>
            {readable(v)}
          </option>
        ))}
      </select>
    </label>
  )
}