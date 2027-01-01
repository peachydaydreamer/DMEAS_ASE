import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MessageSquare, Send, ShieldAlert, Truck, User } from 'lucide-react'
import { db, when } from './api'
import { Badge, Empty } from './ui'

export function Messages({ data }) {
  const role = data.me.role
  const isStaff = role === 'authority' || role === 'admin' || role === 'department'
  const canSend = role !== 'admin'

  const [inbox, setInbox] = useState(null)
  const [selected, setSelected] = useState('')
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [live, setLive] = useState(false)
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
      .subscribe((status) => setLive(status === 'SUBSCRIBED'))
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      if (channel && db) void db.removeChannel(channel)
    }
  }, [load, data.me.id])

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
    } else if (role === 'responder') {
      const team = inbox.teams?.[0]
      if (team) {
        const key = 'team:' + team.id
        byKey.set(key, {
          key,
          kind: 'team',
          target: team.id,
          title: team.name + ' · Authority Channel',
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

    for (const m of inbox.messages || []) {
      let thread = byKey.get(m.thread_key)
      if (!thread) {
        thread = {
          key: m.thread_key,
          kind: m.kind,
          target: m.kind === 'helpdesk' ? m.civilian_id : m.team_id,
          title: m.kind === 'helpdesk' ? m.sender_name : 'Response team',
          subtitle: m.kind === 'helpdesk' ? 'Civilian help desk' : 'Team channel',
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
    db.rpc('dmeas_dm_read', { p_thread_key: activeKey, p_last_id: activeLastId }).then(({ error: err }) => {
      if (!err) {
        setInbox((prev) =>
          prev
            ? { ...prev, reads: { ...(prev.reads || {}), [activeKey]: activeLastId } }
            : prev,
        )
      }
    })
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

      <div className={isStaff ? 'grid lg:grid-cols-[310px_minmax(0,1fr)] gap-4 items-start' : 'stack'}>
        {isStaff && (
          <section className="panel overflow-hidden">
            <div className="p-3 border-b border-edge stack gap-2 bg-slate-50">
              <input
                type="search"
                placeholder="Search teams or civilians"
                aria-label="Search conversations"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="line">
                {[
                  ['all', 'All'],
                  ['team', 'Teams'],
                  ['helpdesk', 'Help desk'],
                ].map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilter(k)}
                    className={
                      'px-2.5 py-1.5 rounded-lg text-xs font-semibold ' +
                      (filter === k ? 'bg-sea text-white' : 'bg-white border border-edge text-ink')
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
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
                    <span className="p-2 rounded-lg bg-slate-100 text-ink shrink-0 mt-0.5">
                      {t.kind === 'team' ? <Truck size={16} /> : <User size={16} />}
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
                    <MessageSquare size={18} className="text-sea shrink-0" />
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
                    {role === 'civilian'
                      ? 'No messages yet. Send a message to reach the DMEAS Authority help desk.'
                      : role === 'responder'
                        ? 'No team messages yet. Start coordinating with DMEAS Authorities below.'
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
                    placeholder="Type a message…"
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