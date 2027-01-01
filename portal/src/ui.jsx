import { RadioTower, Inbox } from 'lucide-react'
import { readable, when } from './api'

export function Brand() {
  return (
    <div className="flex items-center gap-3 font-bold tracking-tight text-2xl">
      <span className="grid size-10 place-items-center rounded-xl bg-teal-300 text-ink">
        <RadioTower size={25} />
      </span>
      DMEAS
    </div>
  )
}
export function Empty({ children }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 text-center px-6 py-10 text-slate-500">
      <Inbox size={28} />
      {children}
    </div>
  )
}
export function Badge({ value }) {
  const tone = ['critical', 'rejected', 'cancelled', 'suspended', 'off_duty'].includes(value)
    ? 'bg-rose-100 text-rose-900'
    : ['high', 'pending', 'received', 'standby'].includes(value)
      ? 'bg-amber-100 text-amber-900'
      : ['accepted', 'en_route', 'on_scene', 'in_progress', 'responder', 'department'].includes(value)
        ? 'bg-sky-100 text-sky-900'
        : ['verified', 'active', 'open', 'completed', 'under_control', 'available'].includes(value)
          ? 'bg-teal-100 text-teal-900'
          : 'bg-slate-100 text-slate-700'
  return (
    <span className={'inline-block px-2.5 py-1 text-xs font-semibold rounded-md ' + tone}>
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
          <span className="absolute -left-[6px] top-1 size-2.5 rounded-full bg-sea" />
          <div className="line">
            <b>{readable(e.stage)}</b>
            <small>{when(e.created)}</small>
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
