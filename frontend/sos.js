(()=>{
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
let lang=0;
const t=k=>lang?L[k][lang-1]:(EN[k]||k);
const open=document.createElement('button');
open.className='sos-open';
const help=document.createElement('button');help.className='help-open';
const box=document.createElement('dialog');box.className='sos';
const guide=document.createElement('dialog');guide.className='sos';
const types=[[1,'🌊','Flood'],[2,'🔥','Fire'],[3,'🚑','Medical'],[4,'⛰️','Landslide'],[5,'🚗','Accident'],[10,'❗','Other']];
const picker=()=>'<p class="langs">'+['English','සිංහල','தமிழ்'].map((n,i)=>`<button data-lang="${i}" aria-pressed="${i===lang}">${n}</button>`).join(' ')+'</p>';
let type=0,pos=null;
function draw(){
  open.textContent='🆘 '+t('Emergency');help.textContent='❓ '+t('Help');
  box.innerHTML=`<button class="sos-close">✕ ${t('Close')}</button>${picker()}<h2>${t('Emergency report')}</h2>
<p><b>${t('Life in danger? Call now:')}</b></p>
<div class="sos-grid">${[['Police',119],['Ambulance',1990],['Fire',110],['Disaster',117]].map(([n,p])=>`<a href="tel:${p}">📞 ${t(n)} ${p}</a>`).join('')}</div>
<p><b>${t('1. What is happening?')}</b></p>
<div class="sos-grid">${types.map(([id,i,n])=>`<button data-type="${id}" aria-pressed="${id===type}">${i} ${t(n)}</button>`).join('')}</div>
<p><b>${t('2. Where are you?')}</b> <span class="sos-gps">${pos?'✅':'…'}</span></p>
<input class="sos-place" placeholder="${t('Town or landmark')}" aria-label="${t('Town or landmark')}">
<p><b>${t('3. Your phone number')}</b></p>
<input class="sos-phone" type="tel" autocomplete="tel" placeholder="07X XXX XXXX" aria-label="${t('3. Your phone number')}">
<button class="sos-send">${t('SEND REPORT')}</button><p class="sos-msg" role="alert"></p>
<p><b>${t('safe')}</b></p>`;
  guide.innerHTML=`<button class="sos-close">✕ ${t('Close')}</button>${picker()}<h2>${t('Help')}</h2><ol>${['h1','h2','h3'].map(k=>'<li>'+t(k)+'</li>').join('')}</ol>`;
}
draw();
document.body.append(open,help,box,guide);
const $s=q=>box.querySelector(q);

open.onclick=()=>{
  pos=null;draw();box.showModal();
  const out=$s('.sos-gps');
  const none=()=>{$s('.sos-gps').textContent='✍️'};
  if(!navigator.geolocation)return none();
  navigator.geolocation.getCurrentPosition(p=>{pos=p.coords;$s('.sos-gps').textContent='✅'},none,{enableHighAccuracy:true,timeout:8000});
};
box.onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.className==='sos-close')return b.closest('dialog').close();
  if(b.dataset.lang){
    const keep=[$s('.sos-place').value,$s('.sos-phone').value];
    lang=+b.dataset.lang;draw();
    [$s('.sos-place').value,$s('.sos-phone').value]=keep;return;
  }
  if(b.dataset.type){
    type=+b.dataset.type;
    box.querySelectorAll('[data-type]').forEach(x=>x.setAttribute('aria-pressed',x===b));
    return;
  }
  const msg=$s('.sos-msg');
  b.disabled=true;msg.textContent='Sending…';
  try{
    const r=await fetch('/api/sos',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({category_id:type,phone:$s('.sos-phone').value,place:$s('.sos-place').value,
        latitude:pos?.latitude,longitude:pos?.longitude})});
    const d=await r.json();
    if(!r.ok)throw Error(d.message);
    msg.textContent='✅ #'+d.report_id+' '+t('sent');
  }catch(err){
    b.disabled=false;
    msg.textContent=(err instanceof TypeError?'No connection. Please call 119.':err.message);
  }
};
guide.onclick=box.onclick;
help.onclick=()=>{draw();guide.showModal()};
})();
