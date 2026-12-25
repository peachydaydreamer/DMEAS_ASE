let records=[];
const tone=v=>({critical:'red',high:'gold',medium:'blue',low:'green'}[v]||'blue');
const reportBtn=()=>btn('Report incident','report','primary','Plus');
const getReports=async()=>records=(await api('disasters/'+(civilian()?'mine':'all'))).reports;
const table=(labels,rows)=>`<div class="table"><table><thead><tr>${labels.map(s=>'<th>'+s+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
function reportTable(rows){
  return rows.length?table(['Incident','Location','Severity','Status','Reported',''],rows.map(r=>`<tr>
    <td><button class="item" data-do="detail:${r.report_id}">${stamp(categoryIcon(r.category_id),tone(r.severity))}<span><b>${esc(r.title)}</b><small>#${r.report_id} · ${esc(r.category_name)}</small></span></button></td>
    <td>${esc(r.location)}</td><td>${badge(r.severity)}</td><td>${badge(r.status)}</td><td>${fmt(r.created_at)}</td>
    <td>${square('detail:'+r.report_id,'ChevronRight','Open incident '+r.report_id)}</td></tr>`).join('')):empty('No matching incidents.');
}
let query='',statusFilter='';
async function incidents(){
  const all=await getReports();
  return {html:heading(civilian()?'My reports':'Incidents',civilian()?'Track incidents you have reported.':'Review reports and follow the response from submission to closure.',isAdmin()?'':reportBtn())+
    `<section class="card"><div class="tools"><div class="search">${icon('Search')}<input id="filter" aria-label="Search incidents" placeholder="Search reports or locations" value="${esc(query)}"></div>
    <select aria-label="Status" id="statusFilter">${option('','All statuses')}${['pending','verified','rejected','resolved'].map(s=>option(s,human(s),s===statusFilter)).join('')}</select></div>
    <div id="rows"></div></section>`,mount:()=>{
      function filter(){
        query=$('#filter').value;statusFilter=$('#statusFilter').value;
        $('#rows').innerHTML=reportTable(all.filter(r=>(!statusFilter||r.status===statusFilter)&&
          [r.title,r.location,r.category_name,r.report_id,r.severity].join(' ').toLowerCase().includes(query.toLowerCase())));
      }
      $('#filter').oninput=filter;$('#statusFilter').onchange=filter;filter();
    }};
}
function coords(row={}){
  return `<div class="coord"><div class="two">
  ${field('Latitude','latitude',row.latitude,'number','required step="any" min="-90" max="90" placeholder="Latitude"')}
  ${field('Longitude','longitude',row.longitude,'number','required step="any" min="-180" max="180" placeholder="Longitude"')}</div>
  <input type="hidden" name="source" value="${esc(row.location_source||'manual')}">
  <div class="buttons">${btn('Use GPS','gps','link','LocateFixed')}</div></div>`;
}
function fillPoint(a,b,source){
  const form=$('.coord').closest('form');
  form.elements.latitude.value=a.toFixed(6);form.elements.longitude.value=b.toFixed(6);
  form.elements.source.value=source;
}
actions.gps=async()=>{
  if(!navigator.geolocation)throw Error('GPS unavailable. Enter coordinates manually.');
  const origin=$('.coord');
  await new Promise((ok,fail)=>navigator.geolocation.getCurrentPosition(p=>{
    if(origin===$('.coord'))fillPoint(p.coords.latitude,p.coords.longitude,'gps');ok();
  },()=>fail(Error('Location unavailable. Enter coordinates manually.')),{timeout:10000}));
};
document.addEventListener('input',e=>{
  if(['latitude','longitude'].includes(e.target.name))e.target.form.elements.source.value='manual';
});
actions.report=async()=>{
  const {categories}=await api('disasters/categories');
  dialog('Report incident',`<form data-form="report"><div class="info">Sending a report does not call emergency services. If life is in danger, call 119.</div>
   ${field('Incident title','title','','text','required maxlength="150" placeholder="e.g. Flooding near the footbridge"')}
   <div class="two">${select('Category','category_id',[['','Select'],...categories.map(c=>[c.category_id,c.category_name])])}
   ${select('Severity','severity',[['','Select'],'low','medium','high','critical'])}</div>
   ${area('What happened?','description','',2500)}${field('Location','location','','text','required maxlength="220" placeholder="Town or landmark"')}${coords()}
   <label>Supporting photo or video (optional)<input type="file" name="media" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"><small>JPEG, PNG, WebP, MP4 or WebM · Maximum 8 MB</small></label>
   ${submit('Submit report','Send')}</form>`);
};
forms.report=async(data,f,fd)=>{
  if(data.media.size>8*1024*1024)throw Error('Choose a file of up to 8 MB.');
  if(!data.media.size)fd.delete('media');
  const r=await api('disasters/report','POST',fd);
  statusFilter=query='';await actions.go('incidents');toast('Report #'+r.report_id+' is awaiting review.');
};
const steps={start:['under_investigation','area_evacuated','under_control'],under_investigation:['area_evacuated','under_control'],area_evacuated:['under_control'],under_control:['resolved']};
function timelinePane(t){
  return '<div class="timeline">'+t.timeline.map(e=>`<div><i></i><b>${esc(human(e.stage))}</b><small>${fmt(e.at)}</small>${e.public_message?'<p>'+esc(e.public_message)+'</p>':''}</div>`).join('')+'</div>';
}
async function showDetail(id,section='timeline'){
  id=Number(id);
  const [t,all]=await Promise.all([api('status/'+id),getReports()]);
  const r=all.find(r=>r.report_id===id), head=t.report;
  const officer=isOfficer(), verified=head.report_status==='verified';
  let pane=timelinePane(t);
  const tabs=[['timeline','Timeline']];
  if(officer&&head.report_status==='pending')tabs.push(['review','Review']);
  if(officer&&verified)tabs.push(['response','Response'],['publish','Update'],['alert','Alert']);
  if(officer)tabs.push(['messages','Team chat']);
  if(officer||civilian())tabs.push(['help','Assistance']);
  if(!tabs.some(([k])=>k===section))section='timeline';
  if(section==='review')pane=`<form data-form="review">
   <div class="info">Verification automatically sends a one-hour alert to opted-in civilians within ${{low:2,medium:5,high:10,critical:20}[r.severity]} km.</div>
   ${select('Decision','decision',[['','Select a decision'],['verified','Verify and issue alert'],['rejected','Reject report']])}
   ${area('Internal review notes','remarks','',2000)}${submit('Save decision','ShieldCheck')}</form>`;
  if(section==='publish'){
    const previous=t.timeline.filter(e=>steps[e.stage]).at(-1)?.stage||'start';
    pane=`<form data-form="publish">${select('Next stage','stage',steps[previous])}
      ${previous==='under_control'?'<div class="info">Complete or cancel the team assignment and end the active alert before closing.</div>':''}
      ${area('Public update','public_message')}${submit('Publish update','Send')}</form>`;
  }
  if(section==='response')pane=await responsePane(id);
  if(section==='alert')pane=await alertPane(id);
  if(section==='messages')pane=`<div class="info">Internal discussion for officers and response teams.</div><div id="thread"></div>`+
    (['resolved','rejected'].includes(head.report_status)?'<p>This conversation is archived.</p>':
     `<form data-form="message">${area('Message','body','',1000)}${submit('Send message','Send')}</form>`);
  if(section==='help')pane=`<div class="info">Ask for help or give an update. Officers reply here. If life is in danger, call 119.</div><div id="thread"></div><form data-form="message">${area('Message','body','',1000)}${submit('Send message','Send')}</form>`;
  currentIncident=id;openSection=section;
  dialog('Incident #'+id,`<div class="badges">${badge(head.severity)}${badge(head.current_stage)}</div>
    <h2 class="title">${esc(head.title)}</h2>
    ${r?`<div class="sub">${esc(r.category_name)} · ${esc(r.location)} · ${Number(r.latitude).toFixed(4)}, ${Number(r.longitude).toFixed(4)}</div>
    <p class="desc">${esc(r.description)}</p>${r.media_url&&!isAdmin()?btn('View attachment','media:'+id,'link','FileImage')+'<div id="media"></div>':''}`:''}
    <button id="newdata" data-do="tab:${section}" hidden>New activity · Refresh details</button>
    <div class="tabs">${tabs.map(([k,l])=>btn(l,'tab:'+k,section===k?'chosen':'')).join('')}</div>${pane}`,true);
  if(section==='messages'||section==='help')await updateMessages(id);
}
actions.detail=id=>showDetail(id);
actions.tab=section=>showDetail(currentIncident,section);
actions.media=async id=>{
  const file=await api('disasters/'+id+'/media','GET',null,true);
  if(!$('#media'))return;
  if(mediaUrl)URL.revokeObjectURL(mediaUrl);
  mediaUrl=URL.createObjectURL(file);
  $('#media').innerHTML=file.type.startsWith('video/')?`<video src="${mediaUrl}" controls></video>`:`<img src="${mediaUrl}" alt="Submitted evidence">`;
};
async function updateMessages(id){
  const {messages}=await api('disasters/'+id+'/'+(openSection==='help'?'help':'messages'));
  if(!$('#thread')||currentIncident!==id)return;
  $('#thread').innerHTML=messages.map(m=>`<div class="bubble ${m.sender_id===user.user_id?'mine':''}"><b>${esc(m.full_name)}</b> <small>${fmt(m.created_at)}</small><p>${esc(m.body)}</p></div>`).join('')||empty('No messages yet.');
  $('#thread').scrollTop=$('#thread').scrollHeight;
}
forms.message=async(data,f)=>{
  await api('disasters/'+currentIncident+'/'+(openSection==='help'?'help':'messages'),'POST',data);f.reset();await updateMessages(currentIncident);
};
async function afterUpdate(msg,section){
  const id=currentIncident;
  if(id&&modal.open)await showDetail(id,section);
  else closeDialog();
  await render(true);toast(msg);
}
forms.review=async data=>{
  const r=await api('disasters/'+currentIncident+'/review','PATCH',data);
  await afterUpdate(r.delivery?'Verified. '+r.delivery.notifications_created+' nearby account(s) notified.':'Report rejected.',r.delivery?'response':'timeline');
};
forms.publish=async data=>{
  await api('status/'+currentIncident,'PATCH',data);await afterUpdate('Timeline updated.','timeline');
};
