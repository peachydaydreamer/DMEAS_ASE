import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Megaphone,
  MessageSquare,
  Plus,
  Radio,
  Send,
  ShieldAlert,
  Truck,
  User,
  X,
} from 'lucide-react'
import { DEPARTMENTS, db, values, when } from './api'
import { Badge, Empty } from './ui'

const AUDIENCES = ['All Agencies & Teams', ...DEPARTMENTS]

export function Messages({ data, open }) {
  const role = data.me.role
  const isStaff = role === 'authority' || role === 'admin' || role === 'department'
  const isOperational = role !== 'civilian'
  const canSend = role !== 'admin'
  const canAnnounce = role === 'authority' || role === 'department'

  const [inbox, setInbox] = useState(null)
  const [selected, setSelected] = useState('')
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [live, setLive] = useState(false)
  const [composing, setComposing] = useState(false)
  const [announcing, setAnnouncing] = useState(false)
  const bottomRef = useRef(null)

  const load = useCallback(async () => {
    if (!db) return
    const { data: res, error: err } = await db.rpc('dmeas_dm_list')
    if (err) {
      setError(err.message)
      return
    }
    setInbox(res)
    setError('')
  }, [])

  useEffect(() => {
    const first = setTimeout(load, 0)
    const timer = setInterval(() => {
      if (!document.hidden) load()
    }, 15000)
    const channel = db
      ?.channel('dm-live-' + data.me.id)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'dmeas', table: 'direct_messages' },
        () => load(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'dmeas', table: 'announcements' },
        () => load(),
      )
      .subscribe((status) => setLive(status === 'SUBSCRIBED'))
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      if (channel && db) void db.removeChannel(channel)
    }
  }, [load, data.me.id])

  const activeIncidents = useMemo(
    () => (data.reports || []).filter((r) => !['resolved', 'rejected'].includes(r.stage)),
    [data.reports],
  )

  const announcements = useMemo(() => inbox?.announcements || [], [inbox])

  const threads = useMemo(() => {
    if (!inbox) return []
    const byKey = new Map()
    const reads = inbox.reads || {}

    if (role === 'civilian') {
      const key = 'helpdesk:' + data.me.id
      byKey.set(key, {
        key,
        kind: 'helpdesk',
        target: data.me.id,
        title: 'Authority Help Desk',
        subtitle: 'Direct support with DMEAS Authorities',
        messages: [],
      })
    } else {
      byKey.set('coordination:all', {
        key: 'coordination:all',
        kind: 'coordination',
        target: null,
        title: 'Inter-Agency Command Room',
        subtitle: 'Authorities · 5 Departments · Emergency Teams',
        pinned: true,
        messages: [],
      })

      if (role === 'responder') {
        const team = inbox.teams?.[0]
        if (team) {
          const key = 'team:' + team.id
          byKey.set(key, {
            key,
            kind: 'team',
            target: team.id,
            title: team.name + ' · Dispatch Channel',
            subtitle: team.department,
            availability: team.availability,
            messages: [],
          })
        }
      } else {
        for (const t of inbox.teams || []) {
          const key = 'team:' + t.id
          byKey.set(key, {
            key,
            kind: 'team',
            target: t.id,
            title: t.name,
            subtitle: t.department,
            availability: t.availability,
            messages: [],
          })
        }
        for (const c of inbox.civilians || []) {
          const key = 'helpdesk:' + c.id
          byKey.set(key, {
            key,
            kind: 'helpdesk',
            target: c.id,
            title: c.name,
            subtitle: 'Civilian help desk',
            messages: [],
          })
        }
      }
    }

    for (const m of inbox.messages || []) {
      let thread = byKey.get(m.thread_key)
      if (!thread) {
        thread = {
          key: m.thread_key,
          kind: m.kind,
          target: m.kind === 'helpdesk' ? m.civilian_id : m.team_id,
          title:
            m.kind === 'coordination'
              ? 'Inter-Agency Command Room'
              : m.kind === 'helpdesk'
                ? m.sender_name
                : 'Response team',
          subtitle:
            m.kind === 'coordination'
              ? 'Authorities · 5 Departments · Emergency Teams'
              : m.kind === 'helpdesk'
                ? 'Civilian help desk'
                : 'Team channel',
          messages: [],
        }
        byKey.set(m.thread_key, thread)
      }
      thread.messages.push(m)
    }

    const list = [...byKey.values()].map((t) => {
      const last = t.messages[t.messages.length - 1] || null
      const lastRead = Number(reads[t.key] || 0)
      const unread = t.messages.filter((m) => !m.mine && m.id > lastRead).length
      return { ...t, last, unread }
    })

    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      if (b.unread !== a.unread) return b.unread - a.unread
      const ta = a.last ? Date.parse(a.last.created) : 0
      const tb = b.last ? Date.parse(b.last.created) : 0
      if (tb !== ta) return tb - ta
      return a.title.localeCompare(b.title)
    })

    return list
  }, [inbox, role, data.me.id])

  const activeThread = useMemo(() => {
    if (!threads.length) return null
    return threads.find((t) => t.key === selected) || threads[0]
  }, [threads, selected])

  const activeKey = activeThread?.key || ''
  const activeLastId = activeThread?.last?.id || 0
  const activeUnread = activeThread?.unread || 0

  useEffect(() => {
    if (!activeKey || !activeLastId || !activeUnread || !db) return
    db.rpc('dmeas_dm_read', { p_thread_key: activeKey, p_last_id: activeLastId }).then(
      ({ error: err }) => {
        if (!err) {
          setInbox((prev) =>
            prev
              ? { ...prev, reads: { ...(prev.reads || {}), [activeKey]: activeLastId } }
              : prev,
          )
        }
      },
    )
  }, [activeKey, activeLastId, activeUnread])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [activeKey, activeLastId])

  async function handleSend(e) {
    e.preventDefault()
    if (!activeThread || !canSend || !db) return
    const clean = text.trim()
    if (!clean) return
    setSending(true)
    setError('')
    const { error: err } = await db.rpc('dmeas_dm_send', {
      p_kind: activeThread.kind,
      p_target: activeThread.target,
      p_body: clean,
    })
    setSending(false)
    if (err) {
      setError(err.message)
      return
    }
    setText('')
    await load()
  }

  async function handleAnnounce(e) {
    e.preventDefault()
    if (!canAnnounce || !db) return
    const form = e.currentTarget
    const f = values(form)
    setAnnouncing(true)
    setError('')
    const { error: err } = await db.rpc('dmeas_announce', {
      p_title: f.title,
      p_body: f.body,
      p_priority: f.priority,
      p_audience: f.audience,
      p_incident: f.incident || null,
    })
    setAnnouncing(false)
    if (err) {
      setError(err.message)
      return
    }
    form.reset()
    setComposing(false)
    await load()
  }

  async function archiveAnnouncement(id) {
    if (!db) return
    const { error: err } = await db.rpc('dmeas_announce_close', { p_id: id })
    if (err) {
      setError(err.message)
      return
    }
    await load()
  }

  const visibleThreads = useMemo(() => {
    const q = search.trim().toLowerCase()
    return threads.filter((t) => {
      if (filter !== 'all' && t.kind !== filter) return false
      if (!q) return true
      return (t.title + ' ' + t.subtitle).toLowerCase().includes(q)
    })
  }, [threads, filter, search])

  if (!inbox && !error) {
    return (
      <section className="panel pad">
        <p className="quiet">Loading messages…</p>
      </section>
    )
  }

  if (role === 'responder' && !data.me.team) {
    return (
      <section className="panel pad stack">
        <h2>No response team linked</h2>
        <p className="quiet">
          Ask the System Administrator to assign your account to a verified response team under
          Users before using team messaging.
        </p>
      </section>
    )
  }

  return (
    <div className="stack gap-4">
      {error && (
        <p role="alert" className="panel pad text-rose-800 border-rose-300 bg-rose-50">
          {error}
        </p>
      )}

      {role === 'civilian' && (
        <div className="panel pad line text-sm text-slate-700">
          <ShieldAlert size={18} className="text-rose-700 shrink-0" />
          <span>
            Use this help desk to message DMEAS Authorities directly. If life is in immediate danger,
            call <b>119</b>, <b>1990</b> or <b>110</b>.
          </span>
        </div>
      )}

      {isOperational && (
        <section className="panel pad stack gap-3">
          <div className="line justify-between">
            <div className="line">
              <Megaphone size={18} className="text-rose-700 shrink-0" />
              <h2>Internal Emergency Announcements &amp; Briefings</h2>
              {announcements.length > 0 && (
                <span className="rounded-full bg-rose-100 text-rose-900 px-2.5 py-0.5 text-xs font-bold">
                  {announcements.length} active
                </span>
              )}
            </div>
            {canAnnounce && (
              <button
                type="button"
                className={composing ? 'soft text-xs' : 'action text-xs'}
                onClick={() => setComposing((c) => !c)}
              >
                {composing ? <X size={15} /> : <Plus size={15} />}
                {composing ? 'Close form' : 'Broadcast announcement'}
              </button>
            )}
          </div>

          {composing && canAnnounce && (
            <form
              onSubmit={handleAnnounce}
              className="rounded-xl border border-edge bg-slate-50 p-4 stack gap-3"
            >
              <div className="pair">
                <label>
                  Priority
                  <select name="priority" defaultValue="urgent" required>
                    <option value="critical">Critical (Immediate action)</option>
                    <option value="urgent">Urgent (Operational directive)</option>
                    <option value="normal">Normal (Situation briefing)</option>
                  </select>
                </label>
                <label>
                  Target departments &amp; teams
                  <select name="audience" defaultValue="All Agencies & Teams" required>
                    {AUDIENCES.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Headline
                <input
                  name="title"
                  required
                  minLength={3}
                  maxLength={140}
                  placeholder="e.g. Kelani River flood surge — pre-position rescue boats"
                />
              </label>
              <label>
                Directive / shared briefing
                <textarea
                  name="body"
                  required
                  minLength={3}
                  maxLength={1500}
                  rows={3}
                  placeholder="Share situation updates, staging points, road closures, or inter-department coordination notes…"
                />
              </label>
              {activeIncidents.length > 0 && (
                <label>
                  Link to active incident (optional notification sharing)
                  <select name="incident" defaultValue="">
                    <option value="">No linked incident</option>
                    {activeIncidents.map((i) => (
                      <option key={i.id} value={i.id}>
                        #{i.number} · {i.title} ({i.district})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="line">
                <button className="action" disabled={announcing}>
                  <Megaphone size={15} />
                  {announcing ? 'Publishing…' : 'Publish announcement'}
                </button>
                <button type="button" className="soft" onClick={() => setComposing(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {!announcements.length ? (
            <p className="quiet">
              No active internal announcements. Authorities and Department Officers can broadcast
              directives or share incident briefings here for instant inter-agency coordination.
            </p>
          ) : (
            <div className="stack gap-2.5">
              {announcements.map((a) => (
                <article
                  key={a.id}
                  className={
                    'rounded-xl border p-3.5 stack gap-1.5 ' +
                    (a.priority === 'critical'
                      ? 'border-rose-300 bg-rose-50/70'
                      : a.priority === 'urgent'
                        ? 'border-amber-300 bg-amber-50/60'
                        : 'border-edge bg-paper')
                  }
                >
                  <div className="line justify-between">
                    <div className="line">
                      <Badge
                        value={
                          a.priority === 'critical'
                            ? 'critical'
                            : a.priority === 'urgent'
                              ? 'high'
                              : 'verified'
                        }
                      />
                      <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded bg-white border border-edge text-ink">
                        To: {a.audience}
                      </span>
                      <small>{when(a.created)}</small>
                    </div>
                    {(role === 'authority' || role === 'admin' || a.mine) && (
                      <button
                        type="button"
                        className="soft text-xs py-1 px-2 min-h-8"
                        onClick={() => archiveAnnouncement(a.id)}
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                  <h3>{a.title}</h3>
                  <p className="whitespace-pre-wrap text-sm">{a.body}</p>
                  <div className="line justify-between text-xs text-slate-600">
                    <span>
                      From <b>{a.author_name}</b>
                      {a.author_department ? ` · ${a.author_department}` : ''}
                    </span>
                    {a.incident && open && (
                      <button type="button" className="link" onClick={() => open(a.incident)}>
                        Open linked incident #{a.incident_number || ''} →
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <div
        className={
          isOperational ? 'grid lg:grid-cols-[310px_minmax(0,1fr)] gap-4 items-start' : 'stack'
        }
      >
        {isOperational && (
          <section className="panel overflow-hidden">
            <div className="p-3 border-b border-edge stack gap-2 bg-slate-50">
              <input
                type="search"
                placeholder="Search channels, teams or civilians"
                aria-label="Search conversations"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {isStaff && (
                <div className="line">
                  {[
                    ['all', 'All'],
                    ['coordination', 'Command'],
                    ['team', 'Teams'],
                    ...(role !== 'department' ? [['helpdesk', 'Help desk']] : []),
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setFilter(k)}
                      className={
                        'px-2.5 py-1.5 rounded-lg text-xs font-semibold min-h-9 ' +
                        (filter === k
                          ? 'bg-sea text-white'
                          : 'bg-white border border-edge text-ink')
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="divide-y divide-edge max-h-[62vh] overflow-y-auto">
              {!visibleThreads.length && <Empty>No matching conversations.</Empty>}
              {visibleThreads.map((t) => {
                const isSelected = activeThread?.key === t.key
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setSelected(t.key)}
                    className={
                      'w-full text-left p-3.5 flex items-start gap-3 transition-colors ' +
                      (isSelected ? 'bg-teal-50' : 'hover:bg-slate-50')
                    }
                  >
                    <span
                      className={
                        'p-2 rounded-lg shrink-0 mt-0.5 ' +
                        (t.kind === 'coordination'
                          ? 'bg-teal-100 text-sea'
                          : 'bg-slate-100 text-ink')
                      }
                    >
                      {t.kind === 'coordination' ? (
                        <Radio size={16} />
                      ) : t.kind === 'team' ? (
                        <Truck size={16} />
                      ) : (
                        <User size={16} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="line justify-between flex-nowrap">
                        <b className="truncate">{t.title}</b>
                        {t.unread > 0 && (
                          <span className="bg-rose-600 text-white text-xs font-bold rounded-full px-2 py-0.5 shrink-0">
                            {t.unread}
                          </span>
                        )}
                      </div>
                      <small className="block truncate">{t.subtitle}</small>
                      {t.last && (
                        <p className="text-xs text-slate-600 truncate mt-1">{t.last.body}</p>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        )}

        <section className="panel overflow-hidden flex flex-col min-h-[60vh] max-h-[72vh]">
          {activeThread ? (
            <>
              <header className="p-4 border-b border-edge bg-slate-50 line justify-between">
                <div className="min-w-0">
                  <div className="line">
                    {activeThread.kind === 'coordination' ? (
                      <Radio size={18} className="text-sea shrink-0" />
                    ) : (
                      <MessageSquare size={18} className="text-sea shrink-0" />
                    )}
                    <h2 className="truncate">{activeThread.title}</h2>
                  </div>
                  <p className="quiet">{activeThread.subtitle}</p>
                </div>
                <div className="line">
                  <span
                    className={
                      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ' +
                      (live ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-700')
                    }
                    title={
                      live
                        ? 'Real-time push channel connected'
                        : 'Automatic 15-second sync fallback active'
                    }
                  >
                    <span
                      className={
                        'rounded-full size-2 ' + (live ? 'bg-emerald-600' : 'bg-slate-500')
                      }
                    />
                    {live ? 'Live' : 'Auto-sync'}
                  </span>
                  {activeThread.availability && <Badge value={activeThread.availability} />}
                </div>
              </header>

              <div className="flex-1 overflow-y-auto p-4 stack gap-3">
                {!activeThread.messages.length ? (
                  <Empty>
                    {activeThread.kind === 'coordination'
                      ? 'No inter-agency coordination messages yet. Coordinate across Authorities, all 5 Departments, and Response Teams below.'
                      : role === 'civilian'
                        ? 'No messages yet. Send a message to reach the DMEAS Authority help desk.'
                        : role === 'responder'
                          ? 'No team messages yet. Start coordinating with your Department & Authorities below.'
                          : 'No messages in this channel yet. Send the first message below.'}
                  </Empty>
                ) : (
                  activeThread.messages.map((m) => (
                    <div
                      key={m.id}
                      className={
                        'max-w-[85%] rounded-2xl p-3.5 break-words ' +
                        (m.mine
                          ? 'justify-self-end bg-sea text-white'
                          : 'justify-self-start bg-paper text-ink border border-edge')
                      }
                    >
                      <div className="line mb-1">
                        <b className="text-xs">{m.mine ? 'You' : m.sender_name}</b>
                        {!m.mine && <Badge value={m.sender_role} />}
                        {!m.mine && m.sender_department && (
                          <span className="text-xs font-semibold text-sea">
                            {m.sender_department}
                          </span>
                        )}
                        <span className={'text-xs ' + (m.mine ? 'text-teal-100' : 'text-slate-500')}>
                          {when(m.created)}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap">{m.body}</p>
                    </div>
                  ))
                )}
                <div ref={bottomRef} />
              </div>

              {canSend ? (
                <form
                  onSubmit={handleSend}
                  className="p-3 sm:p-4 border-t border-edge bg-white flex flex-col sm:flex-row gap-2"
                >
                  <input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    maxLength={1000}
                    placeholder={
                      activeThread.kind === 'coordination'
                        ? 'Share an inter-department coordination update…'
                        : 'Type a message…'
                    }
                    aria-label="Message"
                    required
                  />
                  <button className="action shrink-0" disabled={sending || !text.trim()}>
                    <Send size={16} />
                    {sending ? 'Sending…' : 'Send'}
                  </button>
                </form>
              ) : (
                <p className="p-3 border-t border-edge bg-slate-50 quiet text-center">
                  System administrators have read-only oversight of messages.
                </p>
              )}
            </>
          ) : (
            <Empty>Select a conversation to view messages.</Empty>
          )}
        </section>
      </div>
    </div>
  )
}