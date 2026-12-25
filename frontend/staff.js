let period='',filterUsers='',logPage=1;
function barList(rows){
  const max=Math.max(1,...rows.map(x=>x[1]));
  return rows.length?'<div class="bars">'+rows.map(([name,n])=>`<div class="bar"><div class="row spread"><span>${esc(name)}</span><b>${n}</b></div><progress max="${max}" value="${n}"></progress></div>`).join('')+'</div>':empty();
}
async function analytics(){
  const filters=new URLSearchParams(period);
  const [summary,trend,loc,rt,resources]=await Promise.all(['summary','trends','locations','response-times','resources'].map(
    name=>api('analytics/'+name+(name==='resources'?'':period))));
  const teams=resources.teams;
  const minutes=n=>n==null?'—':n+' min';
  return heading('Analytics','Report dates use UTC. Resource availability always reflects the current situation.',
    btn('Export CSV','export','primary','Download'))+
    `<form class="tools card" data-form="period">${field('From','from',filters.get('from'),'date')}${field('To','to',filters.get('to'),'date')}${submit('Apply','Filter')}${btn('Clear','clearDates','link')}</form>
    <div class="metrics">${metric('Reports',summary.total_reports,'FileText','blue',summary.confirmed_reports+' confirmed')}
    ${metric('Avg. arrival',minutes(rt.avg_report_to_arrival_minutes),'Timer','gold',rt.arrivals+' recorded arrivals')}
    ${metric('Teams active',teams.active,'Ambulance','green',teams.busy+' deployed')}
    ${metric('Shelter spaces',resources.shelters.available_spaces,'House','blue',resources.shelters.open+' open venues')}</div>
    <div class="cards">${panel('Reports by category',barList(summary.by_category.map(c=>[c.category,c.reports])))}
      ${panel('Severity',barList(Object.entries(summary.by_severity)))}
      ${panel('Monthly reports',barList(trend.months.map(r=>[r.month,r.reports])))}</div>`+
    panel('Affected areas',loc.locations.length?table(['Area','Reported','Confirmed','Critical confirmed'],loc.locations.map(a=>
     `<tr><td>${esc(a.location)}</td><td>${a.reports}</td><td>${a.confirmed}</td><td>${a.critical_confirmed}</td></tr>`).join('')):empty())+
    panel('Team utilisation and response times',table(['Department','Available','Deployed','Utilisation','Avg. dispatch wait','Avg. travel'],
    teams.by_department.map(t=>{
      const r=rt.by_department.find(x=>x.department_code===t.department_code);
      return `<tr><td>${esc(t.department)}</td><td>${t.available}</td><td>${t.busy}</td>
        <td>${t.utilisation_percent==null?'—':t.utilisation_percent+'%'}</td><td>${minutes(r?.avg_report_to_dispatch_minutes)}</td><td>${minutes(r?.avg_dispatch_to_arrival_minutes)}</td></tr>`;
    }).join('')));
}
forms.period=async d=>{
  if(d.from&&d.to&&d.from>d.to)throw Error('The start date must come first.');
  period='?'+new URLSearchParams(Object.entries(d).filter(([k,v])=>v));await render();
};
actions.clearDates=async()=>{period='';await render()};
actions.export=async()=>{
  const file=await api('analytics/export'+period,'GET',null,true);
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download='DMEAS_Report.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
function pager(r,cmd){
  return '<div class="buttons pager">'+(r.page>1?btn('Previous',cmd+':'+(r.page-1),'','ChevronLeft'):'')+
    '<small>Page '+r.page+' · '+r.total+' records</small>'+(r.total>r.limit*r.page?btn('Next',cmd+':'+(r.page+1),'','ChevronRight'):'')+'</div>';
}
let userPage=1;
async function users(){
  const r=await api('admin/users?page='+userPage+(filterUsers?'&search='+encodeURIComponent(filterUsers):''));
  return heading('User management','Manage civilian and authority accounts. Changes invalidate existing sessions.')+
    `<section class="card"><form class="tools" data-form="searchUser"><input name="search" placeholder="Name or email" aria-label="Search accounts" value="${esc(filterUsers)}">${submit('Search','Search')}${btn('Clear','clearUser','link')}</form>
    ${r.users.length?table(['ID','Account','Role','Status',''],r.users.map(u=>`<tr><td>#${u.user_id}</td><td><b>${esc(u.full_name)}</b><small>${esc(u.email)}</small></td>
     <td>${esc(verb[u.role])}</td><td>${badge(u.is_active?'active':'inactive')}</td>
     <td>${u.role==='admin'?'Protected':btn('Manage','account:'+u.user_id,'link','Pencil')}</td></tr>`).join('')):empty()}${pager(r,'userPage')}</section>`;
}
forms.searchUser=async d=>{filterUsers=d.search.trim();userPage=1;await render()};
actions.clearUser=()=>forms.searchUser({search:''});
actions.userPage=async p=>{userPage=+p;await render()};
actions.account=async id=>{
  const u=(await api('admin/users/'+id)).user;
  const list=u.is_active?[['disable','Disable account'],[u.role==='authority'?'civilian':'authority','Change role to '+(u.role==='authority'?'civilian':'authority')]]:[['enable','Reactivate account']];
  dialog('Manage '+u.full_name,`<form data-form="changeUser" data-id="${id}"><div class="info">${esc(u.email)} · ${esc(verb[u.role])}</div>
   ${select('Action','change',[['','Choose an action'],...list])}${area('Reason for audit log','reason','',255)}
   ${submit('Confirm change')}</form>`);
};
forms.changeUser=async(d,f)=>{
  const role=['civilian','authority'].includes(d.change);
  await api('admin/users/'+f.dataset.id+(role?'/role':'/status'),'PATCH',{
    reason:d.reason,...(role?{role:d.change}:{is_active:d.change==='enable'})});
  await afterUpdate('Account changed. Wait two seconds before signing in again.');
};
async function logs(){
  const r=await api('admin/activity-logs?page='+logPage);
  return heading('Activity log','Account changes and successful operational actions.')+
    '<section class="card">'+(r.logs.length?table(['Time','Actor','Action','Target','Change','Reason'],r.logs.map(l=>`<tr><td>${fmt(l.created_at)}</td><td>#${l.actor_id}</td>
      <td>${esc(human(l.action_name))}</td><td>${l.target_user_id?'User #'+l.target_user_id:l.resource_id?'#'+l.resource_id:'—'}</td>
      <td>${l.old_value?esc(l.old_value+' → '+l.new_value):'—'}</td><td>${esc(l.reason||'—')}</td></tr>`).join('')):empty())+pager(r,'logPage')+'</section>';
}
actions.logPage=async p=>{logPage=Number(p);await render()};
