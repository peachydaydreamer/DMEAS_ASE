import { useCallback, useEffect, useState } from 'react'
import { DEPARTMENTS, PRIMARY_DEPARTMENT, attachment, db, uploadSosEvidence, when } from './api'

// order: English, Sinhala, Tamil
const L = {
  Emergency: ['හදිසි අවස්ථාව', 'அவசரநிலை'],
  Help: ['උදව්', 'உதவி'],
  Close: ['වසන්න', 'மூடு'],
  'Emergency report': ['හදිසි වාර්තාව', 'அவசர அறிக்கை'],
  'Life in danger? Call now:': [
    'ජීවිතයට අනතුරක්ද? දැන් අමතන්න:',
    'உயிருக்கு ஆபத்தா? இப்போதே அழையுங்கள்:',
  ],
  Police: ['පොලිසිය', 'காவல்துறை'],
  Ambulance: ['ගිලන් රථ', 'ஆம்புலன்ஸ்'],
  Fire: ['ගින්න', 'தீ'],
  Disaster: ['ආපදා', 'பேரிடர்'],
  Flood: ['ගංවතුර', 'வெள்ளம்'],
  Medical: ['වෛද්‍ය', 'மருத்துவம்'],
  Landslide: ['නායයෑම', 'மண்சரிவு'],
  Accident: ['අනතුර', 'விபத்து'],
  Other: ['වෙනත්', 'வேறு'],
  '1. What is happening?': ['1. සිදුවන්නේ කුමක්ද?', '1. என்ன நடக்கிறது?'],
  '2. Where are you?': ['2. ඔබ සිටින්නේ කොහේද?', '2. நீங்கள் எங்கே இருக்கிறீர்கள்?'],
  'Town or landmark': ['නගරය හෝ ස්ථානය', 'நகரம் அல்லது அடையாள இடம்'],
  '3. Your phone number': ['3. ඔබේ දුරකථන අංකය', '3. உங்கள் தொலைபேசி எண்'],
  '4. Photo or video (optional)': [
    '4. ඡායාරූපයක් හෝ වීඩියෝවක් (විකල්ප)',
    '4. புகைப்படம் அல்லது வீடியோ (விருப்பம்)',
  ],
  'SEND REPORT': ['වාර්තාව යවන්න', 'அறிக்கையை அனுப்பு'],
  pick_type: [
    'කරුණාකර ඉහත සිදුවන්නේ කුමක්ද යන්න තෝරන්න.',
    'மேலே என்ன நடக்கிறது என்பதை முதலில் தேர்ந்தெடுக்கவும்.',
  ],
  bad_phone: [
    'කරුණාකර වලංගු දුරකථන අංකයක් ඇතුළත් කරන්න (උදා: 07X XXX XXXX).',
    'சரியான தொலைபேசி எண்ணை உள்ளிடவும் (எ.கா: 07X XXX XXXX).',
  ],
  need_place: [
    'කරුණාකර ඔබ සිටින නගරය හෝ ස්ථානය ඇතුළත් කරන්න.',
    'தயவுசெய்து உங்கள் நகரம் அல்லது அடையாள இடத்தை உள்ளிடவும்.',
  ],
  sent: [
    'ඔබගේ පැමිණිල්ල ලැබුණා. එය තහවුරු කිරීම සඳහා ඔබ ඇතුළත් කළ අංකයට ඉක්මනින් ඇමතුමක් ලබා දෙන අතර තහවුරු කළ විගස මුදාගැනීමේ කණ්ඩායම එවනු ලැබේ.',
    'உங்கள் புகார் பெறப்பட்டது. அதை உறுதிப்படுத்த நீங்கள் உள்ளிட்ட எண்ணுக்கு விரைவில் அழைப்பு விடுக்கப்படும், உறுதிப்படுத்தப்பட்டவுடன் மீட்புக் குழு அனுப்பப்படும்.',
  ],
  hint: [
    'වාර්තාව යැවූ පසු නිලධාරියෙක් ඔබට අමතා තහවුරු කර මුදාගැනීමේ කණ්ඩායම එවනු ඇත. ක්ෂණික ජීවිත අවදානමක් නම් 119 අමතන්න.',
    'அறிக்கை அனுப்பிய பிறகு அதிகாரி உங்களை அழைத்து உறுதிசெய்து மீட்புக் குழுவை அனுப்புவார். உடனடி உயிருக்கு ஆபத்து என்றால் 119 ஐ அழைக்கவும்.',
  ],
  h1: ['හදිසියකදී: හදිසි අවස්ථාව බොත්තම ඔබන්න.', 'அவசரநிலையில், சிவப்பு அவசர பொத்தானை (Emergency button) அழுத்தவும்.'],
  h2: ['සිදුවීම තෝරා, දුරකථන අංකය ලියා, යවන්න.', 'என்ன நடக்கிறது என்பதைத் தெரிவு செய்து, உங்கள் இடம் மற்றும் தொலைபேசி இலக்கத்தை உள்ளிட்டு அனுப்பவும்.'],
  h3: [
    'ගිණුමක් සමඟ ඔබට වාර්තා බලා නිලධාරීන්ට පණිවිඩ යැවිය හැක.',
    'ஒரு கணக்கு (Account) இருந்தால், உங்கள் முறைப்பாடுகளைப் பின்தொடரவும் அதிகாரிகளுக்குச் செய்தி அனுப்பவும் முடியும்.',
  ],
  }

const EN = {
  pick_type: 'Please select what is happening in Step 1 before sending.',
  bad_phone: 'Please enter a valid phone number (e.g. 07X XXX XXXX).',
  need_place: 'Please enter your town or landmark (or allow GPS location).',
  sent: 'Your complaint is received. A call will be given to the entered number soon to confirm it, and we will be sending the rescue team shortly after it is confirmed.',
  hint: 'After you send this report, an authority officer will call your number to confirm and dispatch a rescue team. For immediate danger, call 119.',
  h1: 'In an emergency, press the red Emergency button.',
  h2: 'Choose what is happening, enter your location and phone number, then send.',
  h3: 'With an account you can track your reports and message authorities.',
}

const types = [
  ['Flood', '🌊'],
  ['Fire', '🔥'],
  ['Medical', '🚑'],
  ['Landslide', '⛰️'],
  ['Accident', '🚗'],
  ['Other', '❗'],
]

const tile = 'min-h-14 rounded-lg border-2 border-ink font-bold flex items-center justify-center '

export default function Help() {
  const [view, show] = useState('')
  const [lang, setLang] = useState(0)
  const [type, pick] = useState('')
  const [pos, setPos] = useState(null)
  const [gpsState, setGps] = useState('')
  const [msg, say] = useState('')
  const [sentInfo, setSentInfo] = useState(null)
  const [busy, wait] = useState(false)
  
  const t = (k) => (lang ? L[k]?.[lang - 1] || EN[k] || k : EN[k] || k)
  
  useEffect(() => {
    const sub = db?.auth.onAuthStateChange((e) => e === 'PASSWORD_RECOVERY' && show('password'))
    return () => sub?.data.subscription.unsubscribe()
  }, [])
  
  useEffect(() => {
    if (!view) return
    const onKey = (e) => {
      if (e.key === 'Escape') show('')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view])

  function emergency() {
    show('sos')
    say('')
    setSentInfo(null)
    pick('')
    setPos(null)
    setGps('searching')
    if (!navigator.geolocation) return setGps('none')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos(p.coords)
        setGps('found')
      },
      () => setGps('none'),
      { timeout: 8000, enableHighAccuracy: true },
    )
  }

  async function send(e) {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    const phone = String(f.get('phone') || '').replace(/[\s-]/g, '')
    const place = String(f.get('place') || '').trim()
    const file = f.get('file')
    setSentInfo(null)
    if (!type) return say(t('pick_type'))
    if (!/^\+?[0-9]{9,15}$/.test(phone)) return say(t('bad_phone'))
    if (!pos && !place) return say(t('need_place'))
    if (!db) return say('Not connected. Please call 119.')
    wait(true)
    say('')
    try {
      const evidence = file && file.size > 0 ? await uploadSosEvidence(file) : null
      const { data, error } = await db.rpc('dmeas_sos', {
        category: type,
        phone,
        place: place || null,
        lat: pos?.latitude ?? null,
        lng: pos?.longitude ?? null,
        evidence,
      })
      if (error) throw error
      setSentInfo({ id: data, phone, hasMedia: Boolean(evidence) })
      pick('')
      form.reset()
    } catch (err) {
      say((err?.message || 'Could not send report.') + ' (119)')
    } finally {
      wait(false)
    }
  }

  async function password(e) {
    e.preventDefault()
    if (!db) return say('Not connected.')
    const { error } = await db.auth.updateUser({
      password: new FormData(e.currentTarget).get('password'),
    })
    say(error ? error.message : '✅ Password changed')
  }

  return (
    <>
      <div className="fixed inset-x-3 bottom-3 z-[2000] flex items-center justify-between gap-2 pointer-events-none">
        <button
          onClick={() => {
            say('')
            setSentInfo(null)
            show('help')
          }}
          className="pointer-events-auto rounded-full bg-ink text-white text-base sm:text-lg font-semibold px-4 sm:px-5 py-3 border-2 border-white shadow-lg whitespace-nowrap"
        >
          ❓ {t('Help')}
        </button>
        <button
          onClick={emergency}
          className="pointer-events-auto rounded-full bg-rose-700 text-white text-base sm:text-xl font-bold px-4 sm:px-6 py-3 sm:py-4 shadow-lg whitespace-nowrap"
        >
          🆘 {t('Emergency')}
        </button>
      </div>
      {view && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dmeas-help-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) show('')
          }}
          className="fixed inset-0 z-[3000] bg-black/60 grid place-items-center p-3"
        >
          <div className="bg-white text-ink rounded-xl p-5 w-full max-w-md max-h-[92dvh] overflow-auto stack gap-3 text-lg">
            <div className="line justify-between">
              <div className="line" role="group" aria-label="Language">
                {['English', 'සිංහල', 'தமிழ்'].map((n, i) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={i === lang}
                    onClick={() => setLang(i)}
                    className={
                      'px-2 rounded ' + (i === lang ? 'font-bold underline bg-slate-100' : '')
                    }
                  >
                    {n}
                  </button>
                ))}
              </div>
              <button type="button" className="px-2" onClick={() => show('')}>
                ✕ {t('Close')}
              </button>
            </div>
            {view === 'help' && (
              <>
                <h2 id="dmeas-help-title">{t('Help')}</h2>
                <ol className="list-decimal pl-6 space-y-2">
                  {['h1', 'h2', 'h3'].map((k) => (
                    <li key={k}>{t(k)}</li>
                  ))}
                </ol>
              </>
            )}
            {view === 'password' && (
              <form onSubmit={password} className="stack">
                <h2 id="dmeas-help-title">New password</h2>
                <label>
                                    New password
                  <input type="password" name="password" minLength={8} required />
                </label>
                <button className="action">Change password</button>
                <p role="alert">{msg}</p>
              </form>
            )}
            {view === 'sos' &&
              (sentInfo ? (
                <div className="stack gap-4">
                  <h2 id="dmeas-help-title">{t('Emergency report')}</h2>
                  <div
                    role="status"
                    className="rounded-xl border-2 border-teal-600 bg-teal-50 p-4 text-teal-950 stack gap-2 text-base"
                  >
                    <p className="font-bold text-lg">✅ Complaint #{sentInfo.id} received</p>
                    <p>{t('sent')}</p>
                    <p className="text-sm font-semibold">Callback number: {sentInfo.phone}</p>
                  </div>
                  <b>{t('Life in danger? Call now:')}</b>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      ['Police', 119],
                      ['Ambulance', 1990],
                      ['Fire', 110],
                      ['Disaster', 117],
                    ].map(([n, p]) => (
                      <a key={p} href={'tel:' + p} className={tile + 'px-2 text-center'}>
                        📞 {t(n)} {p}
                      </a>
                    ))}
                  </div>
                  <div className="line">
                    <button type="button" className="action" onClick={() => show('')}>
                      {t('Close')}
                    </button>
                    <button type="button" className="soft" onClick={() => setSentInfo(null)}>
                      Send another report
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={send} className="stack gap-3">
                  <h2 id="dmeas-help-title">{t('Emergency report')}</h2>
                  <b>{t('Life in danger? Call now:')}</b>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      ['Police', 119],
                      ['Ambulance', 1990],
                      ['Fire', 110],
                      ['Disaster', 117],
                    ].map(([n, p]) => (
                      <a key={p} href={'tel:' + p} className={tile + 'px-2 text-center'}>
                        📞 {t(n)} {p}
                      </a>
                    ))}
                  </div>
                  <b>{t('1. What is happening?')}</b>
                  <div className="grid grid-cols-2 gap-2">
                    {types.map(([n, i]) => (
                      <button
                        type="button"
                        key={n}
                        aria-pressed={type === n}
                        onClick={() => {
                          pick(n)
                          say('')
                        }}
                        className={tile + 'px-2 ' + (type === n ? 'bg-ink text-white' : '')}
                      >
                        {type === n ? '✓ ' : ''}
                        {i} {t(n)}
                      </button>
                    ))}
                  </div>
                  <label>
                    {t('2. Where are you?')}{' '}
                    {gpsState === 'found' ? '✅' : gpsState === 'searching' ? '…' : '✍️'}
                    <input
                      name="place"
                      required={!pos}
                      maxLength={200}
                      placeholder={t('Town or landmark')}
                    />
                  </label>
                  <label>
                    {t('3. Your phone number')}
                    <input
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      placeholder="07X XXX XXXX"
                    />
                  </label>
                  <label>
                    {t('4. Photo or video (optional)')}
                    <input
                      type="file"
                      name="file"
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                    />
                  </label>
                  <small className="text-xs text-slate-600">
                    JPEG, PNG, WebP, MP4 or WebM up to 8 MB.
                  </small>
                  <button
                    disabled={busy}
                    className="bg-rose-700 text-white rounded-lg min-h-16 text-2xl font-bold"
                  >
                    {busy ? 'Sending…' : t('SEND REPORT')}
                  </button>
                  {msg && (
                    <p role="alert" className="font-bold text-rose-800 text-base">
                      {msg}
                    </p>
                  )}
                  <p className="text-sm text-slate-600">{t('hint')}</p>
                </form>
              ))}
          </div>
        </div>
      )}
    </>
  )
}

function SosMedia({ file }) {
  const [url, setUrl] = useState('')
  const [err, setErr] = useState('')
  async function show() {
    try {
      setUrl(await attachment(file))
      setErr('')
    } catch (e) {
      setErr(e.message)
    }
  }
  return (
    <div className="stack gap-2">
      <button type="button" className="soft justify-self-start" onClick={show}>
        📎 {url ? 'Refresh' : 'View'} SOS photo / video
      </button>
      {err && <small className="text-rose-800">{err}</small>}
      {url &&
        (/\.(mp4|webm)$/i.test(file) ? (
          <video controls src={url} className="max-h-72 rounded-lg" />
        ) : (
          <img alt="Emergency SOS evidence" src={url} className="max-h-72 object-contain rounded-lg" />
        ))}
    </div>
  )
}

const SOS_TO_CATEGORY = {
  Accident: 'Road accident',
}

export function SosList({ data, open, refresh }) {
  const [rows, setRows] = useState([])
  const [confirming, setConfirming] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  
  const isAuthority = data?.me?.role === 'authority'
  
  const load = useCallback(async (done = null) => {
    if (!db) return
    const { data: res, error: err } = await db.rpc('dmeas_sos_list', { done })
    if (err) {
      setError(err.message)
      return
    }
    if (res) setRows(res)
    setError('')
  }, [])

  useEffect(() => {
    const first = setTimeout(load, 0)
    const timer = setInterval(() => {
      if (!document.hidden) load()
    }, 10000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [load])

  async function confirmAndForward(e, sos) {
    e.preventDefault()
    if (!db) return
    const f = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    const { data: incidentId, error: err } = await db.rpc('dmeas_sos_confirm', {
      p_sos_id: sos.id,
      p_district: String(f.get('district') || '').trim(),
      p_place: String(f.get('place') || '').trim(),
      p_notes: String(f.get('notes') || '').trim(),
      p_department: String(f.get('department') || '').trim() || null,
    })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }  
    setConfirming(null)
    await load()
    await refresh?.()
    if (incidentId && open) open(incidentId)
  }

  if (!rows.length) return null
  
  return (
    <section className="panel pad stack mb-4 border-2 border-rose-700 bg-rose-50/40">
      <div className="line justify-between">
        <h2 className="text-rose-900">
          🆘 Incoming Emergency SOS Alerts ({rows.length}) — Call to confirm & forward to department
        </h2>
      </div>
      {error && (
        <p role="alert" className="text-sm font-semibold text-rose-800">
          {error}
        </p>
      )}
      {rows.map((r) => {
        const hasGps = r.lat != null && r.lng != null
        const lat = hasGps ? r.lat : 7.8731
        const lng = hasGps ? r.lng : 80.7718
        const mappedCat = SOS_TO_CATEGORY[r.category] || r.category
        const defaultDept = PRIMARY_DEPARTMENT[mappedCat] || 'Disaster Management Centre'
        const isOpen = confirming === r.id

        return (
          <div key={r.id} className="rounded-xl bg-white border border-rose-200 p-4 stack gap-3">
            <div className="line justify-between">
              <div className="stack gap-1">
                <div className="line">
                  <b className="text-rose-800">SOS #{r.id} · AWAITING CALL CONFIRMATION</b>
                  <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded bg-rose-100 text-rose-900">
                    {r.category}
                  </span>
                  {r.created && <small>{when(r.created)}</small>}
                </div>
                <p>
                  <b>Caller:</b>{' '}
                  <a className="link font-bold" href={'tel:' + r.phone}>
                    📞 {r.phone}
                  </a>{' '}
                  · {r.place || (hasGps ? 'GPS location provided' : 'No landmark entered')}{' '}
                  {!hasGps && <b className="text-amber-900">· Call to confirm exact location</b>}{' '}
                  <a
                    className="link"
                    target="_blank"
                    rel="noreferrer"
                    href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=${hasGps ? 17 : 7}/${lat}/${lng}`}
                  >
                    {hasGps ? 'View GPS pin ↗' : 'Placeholder pin ↗'}
                  </a>
                </p>
              </div>
              {isAuthority && (
                <div className="line">
                  <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={() => setConfirming(isOpen ? null : r.id)}
                  >
                    {isOpen ? 'Close' : 'Confirm call & forward'}
                  </button>
                  <button
                    type="button"
                    className="soft"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`Dismiss SOS #${r.id} as false alarm or duplicate?`)) {
                        load(r.id)
                      }
                    }}
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
            {isAuthority && r.evidence && <SosMedia file={r.evidence} />}
            
            {isAuthority && isOpen && (
              <form
                onSubmit={(e) => confirmAndForward(e, r)}
                className="stack gap-3 pt-3 border-t border-edge"
              >
                <div className="pair">
                  <label>
                    District (confirmed on call)
                    <input
                      name="district"
                      required
                      minLength={2}
                      maxLength={80}
                      placeholder="e.g. Colombo"
                    />
                    </label>
                  <label>
                    Confirmed location / landmark
                    <input
                      name="place"
                      required
                      maxLength={180}
                      defaultValue={r.place || (hasGps ? 'GPS location' : '')}
                    />
                  </label>
                </div>
                <label>
                  Call confirmation notes
                  <textarea
                    name="notes"
                    required
                    minLength={5}
                    maxLength={500}
                    defaultValue={`Confirmed by phone call with ${r.phone}. Caller reported ${mappedCat.toLowerCase()} emergency.`}
                  />
                </label>
                <label>
                  Forward to Department Portal (to assign rescue team)
                  <select name="department" required defaultValue={defaultDept}>
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                        {d === defaultDept ? ' (recommended)' : ''}
                      </option>
                    ))}
                  </select>
                </label>     
                <div className="line">
                  <button className="action" disabled={busy}>
                    {busy ? 'Confirming…' : 'Confirm & forward to department'}
                  </button>
                  <button
                    type="button"
                    className="soft"
                    disabled={busy}
                    onClick={() => setConfirming(null)}
                  >
                    Cancel
                  </button>
                   </div>
              </form>
            )}
          </div>
        )
      })}
    </section>
  )
}

export function Assist({ report }) {
  const [list, set] = useState([])
  const [error, fail] = useState('')
  const load = useCallback(
    async (message = null) => {
      if (!db) return false
      const { data, error } = await db.rpc('dmeas_help', { report, message })
      if (data) set(data)
      fail(error && message ? error.message : '')
      return !error
    },
    [report],
  )
  useEffect(() => {
    const first = setTimeout(load, 0)
    const timer = setInterval(load, 15000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
    }, [load])
  async function send(e) {
    e.preventDefault()
    const form = e.currentTarget
    const body = String(new FormData(form).get('body') || '').trim()
    if (!body) return fail('Enter a message first.')
    if (await load(body)) form.reset()
  }
  return (
    <section className="panel pad stack mt-5">
      <h2>Assistance messages</h2>
      <p className="quiet">If life is in danger, call 119.</p>
      {list.map((m) => (
        <p key={m.id}>
          <b>{m.name}:</b> {m.body}
        </p>
      ))}
      <form onSubmit={send} className="stack">
        <label>
          Message
          <textarea name="body" required maxLength={1000} />
        </label>
        <button className="action">Send message</button>
      </form>
      <p role="alert">{error}</p>
    </section>
  )
}
