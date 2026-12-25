'use strict';
// Small, same-origin client. Each tab holds one session in memory.
const $=s=>document.querySelector(s);
const app=$('#app'),modal=$('#modal');
let user=null, token='', view='overview', renderId=0, activeMap=null, mediaUrl, toastTimer;
let snapshot='', currentIncident=null, openSection='timeline', lastChange=null;
const isOfficer=()=>user?.role==='authority', isAdmin=()=>user?.role==='admin', civilian=()=>user?.role==='civilian';
const verb={civilian:'Civilian',authority:'Authority',admin:'System admin'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const human=s=>String(s||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
function date(s){return new Date(s.includes('T')?s:s.replace(' ','T')+'Z')}
const fmt=s=>s?date(s).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
const icon=(name,size=19)=>'<svg class="icon" aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+(icons[name]||icons.CircleDot)+'</svg>';
const btn=(label,cmd,style='',ico='')=>`<button type="button" class="${style}" data-do="${cmd}" title="${esc(label)}">${ico?icon(ico,17):''}${esc(label)}</button>`;
const square=(cmd,ico,title)=>`<button type="button" class="square" data-do="${cmd}" title="${esc(title)}" aria-label="${esc(title)}">${icon(ico)}</button>`;
const badge=v=>`<span class="badge ${esc(v)}">${esc(human(v))}</span>`;
const stamp=(name,style='blue')=>`<span class="stamp ${style}">${icon(name,20)}</span>`;
const field=(label,name,value='',type='text',extra='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const area=(label,name,value='',limit=500)=>`<label>${label}<textarea required rows="3" maxlength="${limit}" name="${name}">${esc(value)}</textarea></label>`;
const option=(v,l,selected=false)=>`<option value="${esc(v)}" ${selected?'selected':''}>${esc(l)}</option>`;
const select=(label,name,values,selected)=>`<label>${label}<select required name="${name}">${values.map(a=>{const [v,t]=Array.isArray(a)?a:[a,human(a)];return option(v,t,v===selected)}).join('')}</select></label>`;
const submit=(s,ico='Check')=>`<button type="submit" class="primary">${icon(ico,17)}${s}</button>`;
const empty=(s='No items yet.')=>`<div class="empty">${icon('Inbox',28)}${esc(s)}</div>`;
const panel=(title,body,link='',cls='')=>`<section class="card ${cls}"><div class="cardhead"><h2>${title}</h2>${link}</div>${body}</section>`;
const metric=(title,n,i,c,sub='')=>`<section class="card metric"><div class="row">${stamp(i,c)}<span>${title}</span></div><strong>${esc(n)}</strong><small>${esc(sub)}</small></section>`;
const brand=`<div class="brand"><img src="mark.svg" width="39" height="39" alt="">DMEAS</div>`;
const actions={}, forms={};
function toast(msg,bad=false){
  let box=$('#toast'); if(modal.open)modal.append(box);else document.body.append(box);
  box.textContent=msg;box.className=bad?'bad show':'show';
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.className='',4300);
}
function closeDialog(){
  if(modal.contains($('#toast')))document.body.append($('#toast'));
  modal.close();modal.innerHTML='';currentIncident=null;
  if(mediaUrl){URL.revokeObjectURL(mediaUrl);mediaUrl=null}
}
modal.addEventListener('cancel',e=>{e.preventDefault();closeDialog()});
function dialog(title,html,wide=false){
  if(modal.contains($('#toast')))document.body.append($('#toast'));
  modal.className=wide?'wide':'';
  modal.innerHTML=`<div class="dialogtop"><h2>${esc(title)}</h2>${square('close','X','Close')}</div><div class="dialogbody">${html}</div>`;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
async function api(path,method='GET',body,blob=false){
  const headers={};
  if(token)headers.Authorization='Bearer '+token;
  if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
  let response;
  try{response=await fetch('/api/'+path,{headers,method,body})}
  catch{throw Error('Connection lost. Check the server terminal and try again.')}
  if(response.ok&&blob)return response.blob();
  const out=await response.json();
  if(!response.ok){
    if(user&&(response.status===401||out.message==='Account unavailable.'))logout();
    throw Error(out.message||'Request failed.');
  }
  if(method!=='GET' && user)lastChange=null;
  return out;
}
function loginPage(register=false){
  app.innerHTML=`<main class="login"><section class="signin">
  ${brand}
  <div class="signinmain">
  <div class="eyebrow">SRI LANKA &nbsp;/&nbsp; DISASTER ALERT SERVICE</div>
  <h1>${register?'Create an account':'Welcome back'}</h1>
  <p>${register?'Register as a civilian to report incidents and receive local alerts.':'Sign in to your disaster management workspace.'}</p>
  <form data-form="${register?'register':'login'}">
  ${register?field('Full name','full_name','','text','required maxlength="100" autocomplete="name"'):''}
  ${register?field('Mobile number (for SMS alerts)','phone_number','','tel','required maxlength="15" autocomplete="tel"'):''}
  ${field('Email address','email','','email','placeholder="you@example.com" required autocomplete="username"')}
  <label>Password<span class="pass"><input type="password" name="password" required autocomplete="${register?'new-password':'current-password'}" placeholder="${register?'At least 8 characters':'Enter your password'}" ${register?'minlength="8"':''} maxlength="128">${square('reveal','Eye','Show or hide password')}</span></label>
  <button class="primary loginbtn">${register?'Create civilian account':'Sign in'}${icon('ArrowRight')}</button>
  </form>
  ${register?'':btn('Forgot password?','forgot','link')}
  <div class="prompt">${register?'Have an account?':'New to DMEAS?'} ${btn(register?'Sign in':'Create account',register?'signin':'register','link')}</div>
  </div>
  <small class="disclaimer">${icon('Info',15)} If life is in danger, call 119 (police), 1990 (ambulance) or 110 (fire).</small>
  </section><section class="hero">
  <div class="herocontent"><div class="hero-tag"><i></i> DMEAS &nbsp; / &nbsp; NATIONAL NETWORK</div>
  <h2>Disaster Management<br>& Emergency Alert System</h2><p>Report incidents, coordinate teams and follow local updates.</p></div>
  <img class="island" src="network.svg" alt="Illustration of Sri Lanka's response network">
  </section></main>`;
}
function logout(){
  renderId++;closeDialog();user=null;
  query=statusFilter=period=filterUsers='';records=[];userPage=logPage=1;
  $('#toast').className='';token='';lastChange=null;snapshot='';view='overview';
  clearMap();loginPage();
}
forms.login=async data=>{
  const r=await api('auth/login','POST',data);
  user=r.user;token=r.token;view='overview';lastChange=null;startShell();await render();
};
forms.register=async data=>{
  await api('auth/register','POST',data);loginPage();$('input[name=email]').value=data.email;
  toast('Account created. You can now sign in.');
};
actions.reveal=()=>{const node=$('input[name=password]');node.type=node.type==='password'?'text':'password'};
actions.register=()=>loginPage(true);actions.signin=()=>loginPage();
actions.logout=logout;actions.close=closeDialog;
const pages={
  overview:['Overview','LayoutDashboard'],incidents:['Incidents','ClipboardList'],map:['Incident map','Map'],
  alerts:['Alerts','Bell'],dispatch:['Dispatch','RadioTower'],shelters:['Shelters','House'],
  analytics:['Analytics','ChartNoAxesColumn'],users:['Users','Users'],logs:['Activity log','Logs'],location:['My location','MapPin']
};
function startShell(){
  const menu=['overview','incidents','map','alerts',...(!civilian()?['dispatch']:[]),'shelters',...(!civilian()?['analytics']:['location']),...(isAdmin()?['users','logs']:[])];
  app.innerHTML=`<div class="layout">
   <aside>${brand}<div class="asidecap">WORKSPACE</div><nav>${menu.map(p=>btn(p==='incidents'&&civilian()?'My reports':pages[p][0],'go:'+p,'',pages[p][1])).join('')}</nav>
    <div class="sidebottom"><div class="training">${icon('Info',17)}<div><b>In danger?</b><small>Call 119, 1990 or 110.</small></div></div>
    ${btn('Sign out','logout','plain','LogOut')}</div></aside>
   <button class="shade" data-do="menu" aria-label="Close menu"></button>
   <div class="workspace"><header><div class="row">${square('menu','Menu','Menu')}<span class="crumb">${esc(verb[user.role])} workspace</span><span class="mobilebrand">DMEAS</span></div>
   <div class="row"><span id="sync"><i></i> Connected</span>${square('refresh','RefreshCw','Refresh')}<div class="bell">${square('go:alerts','Bell','Open alerts')}<em id="unread"></em></div>
   <div class="profile"><div class="avatar">${esc(user.full_name.split(/\s+/).slice(0,2).map(s=>s.charAt(0)).join('').toUpperCase())}</div>
    <div><b>${esc(user.full_name)}</b><small>${verb[user.role]}</small></div></div></div></header>
   <main id="main"></main></div></div>`;
}
function heading(title,sub,action=''){return `<div class="heading"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>${action}</div>`}
actions.go=async p=>{
  closeDialog();$('.layout').classList.remove('expanded');view=p;window.scrollTo(0,0);await render();
};
actions.menu=()=>$('.layout').classList.toggle('expanded');
actions.refresh=()=>render();
async function render(silent=false){
  const id=++renderId;
  const main=$('#main');
  if(!main)return;
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.do==='go:'+view));
  if(!silent)clearMap();if(!silent)main.innerHTML='<div class="empty">Loading workspace…</div>';
  const views={overview,incidents,map:mapPage,alerts,dispatch,shelters,analytics,users,logs,location:locationPage};
  try{
    const out=await views[view]();
    if(renderId!==id)return;
    clearMap();
    main.innerHTML=out.html||out;
    if(out.mount)out.mount();
    document.title=pages[view][0]+' · DMEAS';
    if(!silent)await sync();
  }catch(e){
    if(id===renderId)main.innerHTML=`<div class="card empty">${esc(e.message)}${btn('Try again','refresh')}</div>`;
    console.error(e,e.stack);
  }
}
async function sync(){
  if(!user)return;
  const account=token;
  try{
    const change=await api('auth/sync');
    if(account!==token)return;
    $('#unread').textContent=change.unread||'';
    $('#sync').innerHTML='<i></i> Connected';
    if(lastChange!==null && change.revision!==lastChange){
      if(modal.open&&currentIncident){
        const n=$('#newdata');if(n)n.hidden=false;
        if(openSection==='messages')await updateMessages(currentIncident);
      }else if(view==='map'){
        const refresh=$('#mapChange');if(refresh)refresh.hidden=false;
      }else if(!modal.open&&!['location','map','analytics','users','logs'].includes(view)&&!$('#main form')&&!$('#filter:focus')){
        await render(true);
      }
      if(civilian()&&change.unread>snapshot)toast('New emergency alert. Check Alerts.');
    }
    lastChange=change.revision;snapshot=change.unread;
  }catch(e){
    if($('#sync'))$('#sync').innerHTML='Disconnected';
  }
}
setInterval(()=>{if(!document.hidden)sync()},5000);
window.addEventListener('focus',()=>sync());
document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-do]');
  if(!button||button.disabled)return;
  const [name,...args]=button.dataset.do.split(':');
  button.disabled=true;
  try{await actions[name](...args)}
  catch(err){toast(err.message,true)}
  finally{button.disabled=false}
});
document.addEventListener('submit',async e=>{
  e.preventDefault();
  const f=e.target,fd=new FormData(f);
  const submitter=e.submitter||f.querySelector('button[type=submit]');
  if(f.dataset.busy)return;
  f.dataset.busy='1';if(submitter)submitter.disabled=true;
  try{await forms[f.dataset.form](Object.fromEntries(fd),f,fd)}
  catch(err){toast(err.message,true)}
  finally{delete f.dataset.busy;if(submitter)submitter.disabled=false}
});
window.addEventListener('DOMContentLoaded',()=>loginPage());
