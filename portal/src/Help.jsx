import { useCallback, useEffect, useState } from 'react'
import { db } from './api'

// order: English, Sinhala, Tamil
const L={
 'Emergency':['හදිසි අවස්ථාව','அவசரநிலை'],
 'Help':['උදව්','உதவி'],
 'Close':['වසන්න','மூடு'],
 'Emergency report':['හදිසි වාර්තාව','அவசர அறிக்கை'],
 'Life in danger? Call now:':['ජීවිතයට අනතුරක්ද? දැන් අමතන්න:','உயிருக்கு ஆபத்தா? இப்போதே அழையுங்கள்:'],
 'Police':['පොලිසිය','காவல்துறை'],'Ambulance':['ගිලන් රථ','ஆம்புலன்ஸ்'],'Fire':['ගින්න','தீ'],'Disaster':['ආපදා','பேரிடர்'],
 'Flood':['ගංවතුර','வெள்ளம்'],'Medical':['වෛද්‍ය','மருத்துவம்'],'Landslide':['නායයෑම','மண்சரிவு'],'Accident':['අනතුර','விபத்து'],'Other':['වෙනත්','வேறு'],
 '1. What is happening?':['1. සිදුවන්නේ කුමක්ද?','1. என்ன நடக்கிறது?'],
 '2. Where are you?':['2. ඔබ සිටින්නේ කොහේද?','2. நீங்கள் எங்கே இருக்கிறீர்கள்?'],
 'Town or landmark':['නගරය හෝ ස්ථානය','நகரம் அல்லது அடையாள இடம்'],
 '3. Your phone number':['3. ඔබේ දුරකථන අංකය','3. உங்கள் தொலைபேசி எண்'],
 'SEND REPORT':['වාර්තාව යවන්න','அறிக்கையை அனுப்பு'],
 'sent':['වාර්තාව ලැබුණා. ආරක්ෂිත තැනක රැඳී සිටින්න. නිලධාරියෙක් ඔබට අමතනු ඇත.','அறிக்கை கிடைத்தது. பாதுகாப்பான இடத்தில் இருங்கள். அதிகாரி உங்களை அழைப்பார்.'],
 'safe':['වාර්තාවක් යැවීමෙන් හදිසි සේවා ඇමතෙන්නේ නැත. ජීවිතයට අනතුරක් නම් 119 අමතන්න.','அறிக்கை அனுப்புவது அவசர சேவைகளை அழைக்காது. உயிருக்கு ஆபத்து என்றால் 119 ஐ அழையுங்கள்.'],
 'h1':['හදිසියකදී: හදිසි අවස්ථාව බොත්තම ඔබන්න.','அவசரத்தில்: அவசரநிலை பொத்தானை அழுத்தவும்.'],
 'h2':['සිදුවීම තෝරා, දුරකථන අංකය ලියා, යවන්න.','நிகழ்வைத் தேர்ந்து, தொலைபேசி எண்ணை எழுதி, அனுப்பவும்.'],
 'h3':['ගිණුමක් සමඟ ඔබට වාර්තා බලා නිලධාරීන්ට පණිවිඩ යැවිය හැක.','கணக்கு இருந்தால் அறிக்கைகளைப் பார்த்து அதிகாரிகளுக்குச் செய்தி அனுப்பலாம்.']
};
const EN={safe:'Sending a report does not call emergency services. If life is in danger, call 119.',sent:'Report received. Stay somewhere safe. An officer will call you.',h1:'In an emergency, press the red Emergency button.',h2:'Choose what is happening, type your phone number, then send.',h3:'With an account you can see your reports and message officers under Assistance.'};
const types = [['Flood','🌊'],['Fire','🔥'],['Medical','🚑'],['Landslide','⛰️'],['Accident','🚗'],['Other','❗']]
const tile = 'min-h-14 rounded-lg border-2 border-ink font-bold flex items-center justify-center '

export default function Help() {
  const [view, show] = useState(''), [lang, setLang] = useState(0), [type, pick] = useState(''),
    [pos, setPos] = useState(null), [msg, say] = useState(''), [busy, wait] = useState(false)
  const t = (k) => (lang ? L[k][lang - 1] : EN[k] || k)
  useEffect(() => {
    const sub = db?.auth.onAuthStateChange((e) => e === 'PASSWORD_RECOVERY' && show('password'))
    return () => sub?.data.subscription.unsubscribe()
  }, [])
  function emergency() {
    show('sos'); say(''); setPos(null)
    navigator.geolocation?.getCurrentPosition((p) => setPos(p.coords), () => {}, { timeout: 8000 })
  }
  async function send(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    if (!type) return say(t('1. What is happening?'))
    wait(true)
    const { data, error } = await db.rpc('dmeas_sos', { category: type, phone: f.get('phone'),
      place: f.get('place'), lat: pos?.latitude ?? null, lng: pos?.longitude ?? null })
    wait(false)
    say(error ? error.message + ' (119)' : '✅ #' + data + ' ' + t('sent'))
  }
  async function password(e) {
    e.preventDefault()
    const { error } = await db.auth.updateUser({ password: new FormData(e.currentTarget).get('password') })
    say(error ? error.message : '✅ Password changed')
  }
  return (
    <>
      <button onClick={emergency} className="fixed right-4 bottom-4 z-[2000] rounded-full bg-rose-700 text-white text-xl font-bold px-6 py-4 shadow-lg">🆘 {t('Emergency')}</button>
      <button onClick={() => show('help')} className="fixed left-4 bottom-4 z-[2000] rounded-full bg-ink text-white text-lg px-5 py-3 border-2 border-white">❓ {t('Help')}</button>
      {view && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[3000] bg-black/60 grid place-items-center p-3">
          <div className="bg-white text-ink rounded-xl p-5 w-full max-w-md max-h-full overflow-auto stack gap-3 text-lg">
            <div className="line justify-between">
              <div className="line">{['English','සිංහල','தமிழ்'].map((n, i) => (
                <button key={n} type="button" aria-pressed={i === lang} onClick={() => setLang(i)} className={i === lang ? 'font-bold underline' : ''}>{n}</button>))}</div>
              <button onClick={() => show('')}>✕ {t('Close')}</button>
            </div>
            {view === 'help' && <ol className="list-decimal pl-6">{['h1','h2','h3'].map((k) => <li key={k}>{t(k)}</li>)}</ol>}
            {view === 'password' && (
              <form onSubmit={password} className="stack"><label>New password<input type="password" name="password" minLength={8} required /></label>
                <button className="action">Change password</button><p role="alert">{msg}</p></form>)}
            {view === 'sos' && (
              <form onSubmit={send} className="stack gap-3">
                <h2>{t('Emergency report')}</h2>
                <b>{t('Life in danger? Call now:')}</b>
                <div className="grid grid-cols-2 gap-2">{[['Police',119],['Ambulance',1990],['Fire',110],['Disaster',117]].map(([n, p]) => <a key={p} href={'tel:' + p} className={tile}>📞 {t(n)} {p}</a>)}</div>
                <b>{t('1. What is happening?')}</b>
                <div className="grid grid-cols-2 gap-2">{types.map(([n, i]) => <button type="button" key={n} aria-pressed={type === n} onClick={() => pick(n)} className={tile + (type === n ? 'bg-ink text-white' : '')}>{i} {t(n)}</button>)}</div>
                <label>{t('2. Where are you?')} {pos ? '✅' : ''}<input name="place" required={!pos} placeholder={t('Town or landmark')} /></label>
                <label>{t('3. Your phone number')}<input name="phone" type="tel" required placeholder="07X XXX XXXX" /></label>
                <button disabled={busy} className="bg-rose-700 text-white rounded-lg min-h-16 text-2xl font-bold">{t('SEND REPORT')}</button>
                <p role="alert" className="font-bold">{msg}</p>
                <p className="text-base">{t('safe')}</p>
              </form>)}
          </div>
        </div>)}
    </>
  )
}

export function SosList() {
  const [rows, set] = useState([])
  const load = useCallback(async (done = null) => {
    const { data } = await db.rpc('dmeas_sos_list', { done })
    if (data) set(data)
  }, [])
  useEffect(() => {
    const first = setTimeout(load, 0), timer = setInterval(load, 15000)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [load])
  if (!rows.length) return null
  return (
    <section className="panel pad stack mb-4 border-2 border-rose-700"><h2>🆘 SOS reports: call back</h2>
      {rows.map((r) => <div key={r.id} className="line justify-between"><span><b>{r.category}</b> · <a className="link" href={'tel:' + r.phone}>{r.phone}</a> · {r.place} {r.lat && <a className="link" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=17/${r.lat}/${r.lng}`}>Map</a>}</span><button className="soft" onClick={() => load(r.id)}>Handled</button></div>)}
    </section>)
}

export function Assist({ report }) {
  const [list, set] = useState([]), [error, fail] = useState('')
  const load = useCallback(async (message = null) => {
    const { data, error } = await db.rpc('dmeas_help', { report, message })
    if (data) set(data)
    fail(error && message ? error.message : '')
    return !error
  }, [report])
  useEffect(() => {
    const first = setTimeout(load, 0), timer = setInterval(load, 15000)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [load])
  async function send(e) {
    e.preventDefault()
    const form = e.currentTarget
    if (await load(new FormData(form).get('body'))) form.reset()
  }
  return (
    <section className="panel pad stack mt-5"><h2>Assistance messages</h2><p className="quiet">If life is in danger, call 119.</p>
      {list.map((m) => <p key={m.id}><b>{m.name}:</b> {m.body}</p>)}
      <form onSubmit={send} className="stack"><label>Message<textarea name="body" required maxLength={1000} /></label><button className="action">Send message</button></form>
      <p role="alert">{error}</p></section>)
}
