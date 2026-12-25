async function responsePane(id){
  const [queue,teamList]=await Promise.all([api('dispatch/queue'),api('dispatch/teams')]);
  const r=queue.reports.find(x=>x.report_id===id);
  if(!r)return empty('This report has left the queue.');
  const teams=teamList.teams.filter(t=>t.department_code===r.department_code&&t.availability==='available');
  const route=`<div class="info">Routed to <b>${esc(r.department_name)}</b></div>`;
  if(!r.dispatch_id)return route+(teams.length?`<form data-form="assign">
   ${select('Available team','team_id',teams.map(t=>[t.team_id,t.team_name]))}
   ${field('Assignment notes (optional)','notes','','text','maxlength="500"')}${submit('Dispatch team','Ambulance')}</form>`:
    '<p>No team is free in this department.</p>'+btn('Manage teams','go:dispatch','primary','Users'));
  const next={dispatched:'en_route',en_route:'on_scene',on_scene:'completed'}[r.dispatch_status];
  return route+`<div class="row spaced"><b>${esc(r.team_name)}</b>${badge(r.dispatch_status)}</div>`+
    (next?`<div class="buttons">${btn('Mark '+human(next).toLowerCase(),'advance:'+r.dispatch_id+':'+next,'primary','Check')}${btn('Cancel assignment','cancelTeam:'+r.dispatch_id,'danger')}${btn('Update team position','position:'+r.dispatch_id,'','LocateFixed')}</div>`:
     '<p>Assignment completed. Publish the next stage in Update.</p>');
}
forms.assign=async data=>{
  const b={report_id:currentIncident,team_id:Number(data.team_id)};
  if(data.notes.trim())b.notes=data.notes.trim();
  await api('dispatch/assignments','POST',b);await afterUpdate('Team dispatched.','response');
};
actions.advance=async(id,status)=>{
  await api('dispatch/assignments/'+id+'/status','PATCH',{status});
  await afterUpdate('Assignment updated.','response');
};
actions.cancelTeam=id=>dialog('Cancel assignment',`<form data-form="cancelTeam" data-id="${id}">${area('Reason','cancellation_reason')}${submit('Confirm cancellation')}</form>`);
forms.cancelTeam=async(d,f)=>{
  await api('dispatch/assignments/'+f.dataset.id+'/status','PATCH',d);
  await afterUpdate('Assignment cancelled.','response');
};
async function dispatch(){
  const [queue,teams,history]=await Promise.all([api('dispatch/queue'),api('dispatch/teams'),api('dispatch/assignments')]);
  return heading('Dispatch','Reports are routed by category. Only verified incidents can receive a team.',isOfficer()?btn('Add team','addTeam','primary','Plus'):'')+
    panel('Response queue',queue.reports.length?table(['Incident','Department','Team','Progress',''],queue.reports.map(r=>
      `<tr><td><b>#${r.report_id} · ${esc(r.title)}</b></td><td>${esc(r.department_code)}</td><td>${esc(r.team_name||'Unassigned')}</td><td>${badge(r.dispatch_status||r.report_status)}</td>
       <td>${btn(r.can_dispatch&&isOfficer()?'Assign':'View','manage:'+r.report_id,'link','ChevronRight')}</td></tr>`).join('')):empty())+
    panel('Response teams',table(['Team','Department','Availability',''],teams.teams.map(t=>`<tr><td>${esc(t.team_name)}</td><td>${esc(t.department_code)}</td>
      <td>${badge(t.availability)}</td><td>${isOfficer()&&t.availability!=='busy'?btn(t.is_active?'Disable':'Activate','team:'+t.team_id+':'+Number(!t.is_active),'link'):''}</td></tr>`).join('')))+
    panel('Assignment history',history.assignments.length?table(['Report','Team','Dispatched','Status','Notes'],history.assignments.map(a=>`<tr><td>#${a.report_id}</td><td>${esc(a.team_name)}</td><td>${fmt(a.dispatched_at)}</td><td>${badge(a.status)}</td><td>${esc(a.cancellation_reason||a.notes||'—')}</td></tr>`).join('')):empty());
}
actions.manage=id=>showDetail(id,'response');
actions.team=async(id,v)=>{
  await api('dispatch/teams/'+id,'PATCH',{is_active:v==='1'});await render();toast('Team availability updated.');
};
actions.addTeam=async()=>{
  const {departments}=await api('dispatch/departments');
  dialog('Add response team',`<form data-form="newTeam">${field('Team name','team_name','','text','required maxlength="100"')}
   ${select('Department','department_code',departments.map(d=>[d.department_code,d.department_name]))}${submit('Save team')}</form>`);
};
forms.newTeam=async data=>{await api('dispatch/teams','POST',data);await afterUpdate('Team created.')};
function alertCard(a){
  const active=!a.status||a.status==='active';
  return `<article class="card entry"><div class="row spread">${badge(active?a.severity:a.status)}<small>${fmt(a.issued_at)}</small></div>
   <h2>${esc(a.title)}</h2><div class="sub">${esc(a.location)}${a.radius_km?' · '+Number(a.radius_km)+' km radius':''}</div>
   ${active?`<p>${esc(a.message)}</p><div class="info">${esc(a.safety_instructions)}</div><small>Expires ${fmt(a.expires_at)}</small>`:''}
   <div class="buttons">${a.report_id?btn('Timeline','detail:'+a.report_id,'link','Clock3'):''}
   ${civilian()&&active&&a.notification_id&&!a.read_at?btn('Mark read','read:'+a.notification_id,'','CheckCheck'):''}
   ${civilian()&&a.read_at?'<small>Read '+fmt(a.read_at)+'</small>':''}
   ${isOfficer()&&active?btn('End alert','cancelAlert:'+a.alert_id,'danger','CircleX'):''}</div></article>`;
}
async function alerts(){
  const active=(await api('alerts/active')).alerts;
  let items=active;
  if(civilian()){
    const {notifications}=await api('notifications/me');
    items=notifications.map(n=>({...active.find(a=>a.alert_id===n.alert_id),...n}));
  }
  return heading(civilian()?'My alerts':'Active alerts',civilian()?'Alerts for your saved location at the time of verification.':'Broadcast alerts. Open a verified incident to issue a follow-up.',
    civilian()?btn('My location','go:location','','MapPin'):isOfficer()?btn('Open incidents','go:incidents','','FileText'):'')+
    (items.length?'<div class="cards">'+items.map(alertCard).join('')+'</div>':empty('No alerts to display.'));
}
async function alertPane(id){
  const current=(await api('alerts/active')).alerts.find(a=>a.report_id===id);
  if(current)return alertCard(current);
  return `<form data-form="broadcast"><div class="info">Issue a follow-up to opted-in accounts in range.</div>
    ${field('Alert title','title','Emergency update','text','required maxlength="150"')}${area('Message','message')}
    ${area('Safety instructions','safety_instructions','Follow instructions from officers.')}
    <div class="two">${field('Radius (km)','radius_km',5,'number','required min="0.01" max="9999.99" step="0.01"')}
    ${field('Duration (minutes)','duration_minutes',60,'number','required min="1" max="1440"')}</div>${submit('Issue alert','Siren')}</form>`;
}
forms.broadcast=async d=>{
  const result=await api('alerts','POST',{...d,report_id:currentIncident,radius_km:+d.radius_km,duration_minutes:+d.duration_minutes});
  await afterUpdate(result.notifications_created+' account(s) notified.','alert');
};
actions.cancelAlert=id=>dialog('End alert',`<form data-form="cancelAlert" data-id="${id}">${area('Reason for ending alert','cancellation_reason')}${submit('End alert')}</form>`);
forms.cancelAlert=async(d,f)=>{
  await api('alerts/'+f.dataset.id+'/cancel','PATCH',d);await afterUpdate('Alert ended.','alert');
};
actions.read=async id=>{await api('notifications/'+id+'/read','PATCH',{});await render();toast('Marked as read.')};

async function locationPage(){
  const {location:r}=await api('locations/me');
  return heading('My location','Choose where to receive emergency alerts and search for shelters.')+
    `<section class="card entry narrow"><form data-form="location">${field('Location name','location_name',r?.location_name,'text','required maxlength="150"')}
    ${coords(r||{})}<label class="tick"><input name="enabled" type="checkbox" ${r?.notifications_enabled?'checked':''}>Receive nearby alerts in the application</label>
    <p class="note">GPS reads your position once when you choose it. Saving replaces your previous location. You can remove it at any time.</p>
    <div class="buttons">${submit('Save location','Save')}${r?btn('Remove','forget','danger','Trash2'):''}</div></form></section>`;
}
forms.location=async d=>{
  await api('locations/me','PUT',{location_name:d.location_name,latitude:+d.latitude,longitude:+d.longitude,
    location_source:d.source,notifications_enabled:!!d.enabled});await render();toast('Location and preferences saved.');
};
actions.forget=async()=>{
  if(!confirm('Remove the saved location and stop new nearby alerts?'))return;
  await api('locations/me','DELETE');await render();toast('Location removed.');
};
function siteCard(s){
  return `<article class="card entry"><div class="row spread">${stamp('House','green')}${badge(s.availability)}</div>
    <h2>${esc(s.shelter_name)}</h2><p>${esc(s.address)} ${s.distance_km!=null?' · '+s.distance_km+' km away':''}</p>
    <div class="spread row"><b>${s.available_spaces} spaces free</b><small>${s.capacity} capacity</small></div>
    <progress value="${s.occupied??s.capacity-s.available_spaces}" max="${s.capacity}"></progress>
    <div class="buttons">${btn('View details','site:'+s.shelter_id,'link','ArrowUpRight')}${isOfficer()?btn('Edit','editSite:'+s.shelter_id,'','Pencil'):''}</div></article>`;
}
const siteCards=list=>list.length?'<div class="cards">'+list.map(siteCard).join('')+'</div>':empty('No matching open shelters.');
async function shelters(){
  const sites=await api('shelters');
  return heading('Shelters','Shelters and available capacity.',isOfficer()?btn('Add shelter','editSite','primary','Plus'):'')+
    (civilian()?`<form data-form="nearby" class="tools card">
    ${field('Group size','people',1,'number','min="1" required')}${field('Radius (km)','radius',25,'number','min="0.01" step="0.01" required')}
    ${submit('Find nearby','Search')}${btn('Show all','refresh','link')}</form><p class="note">Distances are straight lines from My location. They do not represent safe evacuation routes.</p>`:'')+
    '<div id="sites">'+siteCards(sites.shelters)+'</div>';
}
forms.nearby=async d=>{
  const r=await api('shelters/nearby?people='+Number(d.people)+'&radius_km='+Number(d.radius));
  $('#sites').innerHTML=siteCards(r.shelters);
};
actions.site=async id=>{
  const s=(await api('shelters/'+id)).shelter;
  dialog(s.shelter_name,`<div class="stack">${badge(s.availability)}<b>${esc(s.address)}</b>
    <div>${s.available_spaces} free of ${s.capacity} · ${s.latitude}, ${s.longitude}</div>
    <h3>Evacuation information</h3><p>${esc(s.evacuation_info)}</p>
    <div class="info">Details not yet verified: confirm with officers before travelling. The external route preview sends the selected destination to Google Maps. Never use this demonstration for real evacuation.</div>
    <a class="external" href="https://www.google.com/maps/dir/?api=1&amp;destination=${s.latitude},${s.longitude}" target="_blank" rel="noopener noreferrer">Preview route in Google Maps ${icon('ExternalLink',16)}</a></div>`);
};
actions.editSite=async id=>{
  const s=id?(await api('shelters/'+id)).shelter:{};
  dialog(id?'Edit shelter':'Add shelter',`<form data-form="site" data-id="${id||''}" data-rev="${s.revision||''}">
   ${field('Shelter name','shelter_name',s.shelter_name,'text','required maxlength="100"')}${field('Address','address',s.address,'text','required maxlength="255"')}
   ${coords(s)}<div class="two">${field('Capacity','capacity',s.capacity,'number','min="1" required')}${field('Occupied','occupied',s.occupied??0,'number','min="0" required')}</div>
   ${area('Evacuation information','evacuation_info',s.evacuation_info,1000)}
   <label class="tick"><input name="is_open" type="checkbox" ${s.is_open?'checked':''}>Open to civilians</label>${submit('Save shelter','Save')}</form>`);
};
forms.site=async(d,f)=>{
  const id=f.dataset.id;
  delete d.source;
  for(const k of ['latitude','longitude','occupied','capacity'])d[k]=Number(d[k]);
  d.is_open=!!d.is_open;
  if(id)d.revision=Number(f.dataset.rev);
  await api('shelters'+(id?'/'+id:''),id?'PATCH':'POST',d);await afterUpdate('Shelter saved.');
};
actions.position=id=>dialog('Update team position',`<form data-form="position" data-id="${id}">
  <div class="info">Enter your current location. Staff can see the most recent position while the team is deployed. GPS reads this device once.</div>
  ${coords()}${submit('Save team position','MapPin')}</form>`);
forms.position=async(d,f)=>{
  await api('dispatch/assignments/'+f.dataset.id+'/location','PUT',{latitude:+d.latitude,longitude:+d.longitude});
  await afterUpdate('Team position saved. Open Incident map to see the marker.','response');
};
