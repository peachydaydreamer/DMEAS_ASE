// Real HTTP requests against a fresh SQLite database on a random loopback port.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dmeas-system-'));
process.env.DMEAS_TEST=tmp;
const {start,db}=require('../server');
const tokens={};
let server,base;
async function call(user,method,endpoint,body,expected=200){
  const headers={};
  if(user)headers.authorization='Bearer '+(tokens[user]||user);
  if(body&&!(body instanceof FormData)){body=JSON.stringify(body);headers['Content-Type']='application/json'}
  const r=await fetch(base+endpoint,{method,headers,body});
  const result=r.headers.get('content-type')?.includes('application/json')?await r.json():Buffer.from(await r.arrayBuffer());
  assert.equal(r.status,expected,method+' '+endpoint+' '+(result.message||r.status));
  return result;
}
before(async()=>{
  const {hash}=require('../config/auth');
  server=await start(0);
  base='http://127.0.0.1:'+server.address().port+'/api/';
  const pw=await hash('Demo@2026');
  const seeds=[
    [1,'Test Civilian','test@example.com',1],
    [2,'Authority Officer','authority@example.com',2],
    [3,'Admin User','admin@example.com',3],
    [4,'Second Civilian','civilian2@example.com',1],
    [5,'Responder Officer','responder@example.com',2],
  ];
  for(const [id,name,email,roleId] of seeds){
    await db.execute('INSERT INTO users(user_id,full_name,email,password_hash,role_id,is_active) VALUES(?,?,?,?,?,1)',[id,name,email,pw,roleId]);
  }
  await db.execute("INSERT INTO shelters(shelter_name,address,latitude,longitude,capacity,occupied,is_open,evacuation_info,created_by,updated_by) VALUES('Negombo Hall','Negombo',7.2008,79.8737,100,10,1,'Test only',2,2)");
  await db.execute("INSERT INTO disaster_reports(report_id,user_id,category_id,title,description,severity,location,latitude,longitude,status) VALUES(1,1,1,'Initial exercise','Seeded test report','high','Negombo',7.201,79.87,'verified')");
  await db.execute("INSERT INTO emergency_alerts(alert_id,report_id,issued_by,title,message,safety_instructions,severity,location,latitude,longitude,radius_km,expires_at) VALUES(1,1,2,'Initial alert','Test alert','Stay safe','high','Negombo',7.201,79.87,5,datetime('now','+1 hour'))");
  await db.execute("INSERT INTO notifications(user_id,alert_id) VALUES(1,1)");
  await db.execute("INSERT INTO response_teams(team_id,department_code,team_name,is_active) VALUES(1,'DMC','DMC Test Team',1)");
  await db.execute("INSERT INTO incident_dispatches(report_id,team_id,status,dispatched_by,updated_by) VALUES(1,1,'dispatched',2,2)");
  for(const role of ['test','authority','admin','civilian2','responder']){
    tokens[role]=(await call(null,'POST','auth/login',{email:role+'@example.com',password:'Demo@2026'})).token;
  }
});
after(async()=>{
  if(server)await new Promise(resolve=>server.close(resolve));
  await db.end();
  fs.rmSync(tmp,{recursive:true,force:true});
});
const demo={category_id:1,title:'Bridge exercise',description:'Test water levels on the model bridge.',
  severity:'high',latitude:7.201,longitude:79.87,location:'Negombo'};
test('Login, registration, role isolation and invalid sessions',async()=>{
  await call(null,'GET','auth/profile',null,401);
  await call('invalid','GET','auth/profile',null,401);
  await call('test','GET','admin/users',null,403);
  await call('admin','POST','disasters/report',demo,403);
  await call(null,'POST','auth/login',{email:'admin@example.com',password:'wrong'},401);
  const b={email:'new@example.com',full_name:'Local Tester',password:'Example1234'};
  await call(null,'POST','auth/register',{...b,role:'admin'},403);
  await call(null,'POST','auth/register',b,201);
  await call(null,'POST','auth/register',b,409);
  const session=await call(null,'POST','auth/login',b);
  assert.equal((await call(session.token,'GET','auth/profile')).user.role,'civilian');
});
test('Location validation and shelter search',async()=>{
  const b={latitude:7.2008,longitude:79.8737,location_name:'Negombo',notifications_enabled:true};
  await call('test','PUT','locations/me',{...b,latitude:100},400);
  await call('test','PUT','locations/me',b);
  assert.equal((await call('test','GET','locations/me')).location.location_name,b.location_name);
  assert.ok((await call('test','GET','shelters/nearby?people=2&radius_km=5')).shelters.length);
});
test('Incomplete or invalid report, rejected report, duplicate review and denied message',async()=>{
  for(const bad of [{},{...demo,severity:'extreme'},{...demo,latitude:''}]){
    await call('test','POST','disasters/report',bad,400);
  }
  const {report_id:id}=await call('authority','POST','disasters/report',demo,201);
  const url='disasters/'+id+'/review', body={decision:'rejected',remarks:'Exercise duplicate'};
  await call('admin','PATCH',url,body,403);
  assert.equal((await call('responder','PATCH',url,body)).delivery,null);
  await call('responder','PATCH',url,body,409);
  await call('responder','POST','disasters/'+id+'/messages',{body:'No'},409);
});
test('Evidence upload validation, read access and ownership',async()=>{
  const form=new FormData();
  for(const [k,v] of Object.entries(demo))form.append(k,v);
  form.set('media',new Blob(['bad'],{type:'image/png'}),'bad.png');
  await call('test','POST','disasters/report',form,415);
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  form.set('media',new Blob([bytes],{type:'image/png'}),'pixel.png');
  const {report_id:id}=await call('test','POST','disasters/report',form,201);
  const url='disasters/'+id+'/media';
  assert.deepEqual(await call('authority','GET',url),bytes);
  assert.deepEqual(await call('test','GET',url),bytes);
  await call('civilian2','GET',url,null,404);
  await call('admin','GET',url,null,403);
});
test('Full incident lifecycle, auto-alert, dispatch, messaging and closure rules',async()=>{
  const {report_id:id}=await call('test','POST','disasters/report',demo,201);
  const url='disasters/'+id;
  const {delivery}=await call('authority','PATCH',url+'/review',{decision:'verified',remarks:'Exercise reviewed'});
  assert.equal(delivery.notifications_created,1);
  assert.equal((await call('civilian2','GET','alerts/active')).alerts.length,0);
  const inbox=await call('test','GET','notifications/me');
  assert.equal(inbox.notifications[0].alert_id,delivery.alert_id);
  await call('test','PATCH','notifications/'+inbox.notifications[0].notification_id+'/read',{});
  await call('test','GET',url+'/messages',null,403);
  await call('admin','GET',url+'/messages',null,403);
  await call('authority','POST',url+'/messages',{body:'Officer update'},201);
  assert.equal((await call('responder','GET',url+'/messages')).messages[0].body,'Officer update');
  const queue=(await call('authority','GET','dispatch/queue')).reports.find(r=>r.report_id===id);
  assert.equal(queue.department_code,'DMC');
  const team=await call('authority','POST','dispatch/teams',{department_code:'DMC',team_name:'West'},201);
  const d=await call('authority','POST','dispatch/assignments',{team_id:team.team_id,report_id:id},201);
  const publish=(stage,expected)=>call('authority','PATCH','status/'+id,{stage,public_message:'Test only'},expected);
  await publish('resolved',409);
  await publish('under_investigation');
  await publish('area_evacuated');
  await publish('area_evacuated',409);
  await publish('under_control');
  await publish('resolved',409);
  for(const status of ['en_route','on_scene','completed']){
    await call('responder','PATCH','dispatch/assignments/'+d.dispatch_id+'/status',{status});
  }
  await publish('resolved',409);
  await call('authority','PATCH','alerts/'+delivery.alert_id+'/cancel',{cancellation_reason:'Exercise complete'});
  await publish('resolved');
  assert.equal((await call('test','GET','status/'+id)).report.current_stage,'resolved');
});
test('Analytics, CSV export and account changes invalidate previous token',async()=>{
  for(const ep of ['summary','locations','resources','trends','response-times','export'])await call('admin','GET','analytics/'+ep);
  await call('test','GET','analytics/export',null,403);
  await call('admin','PATCH','admin/users/4/status',{is_active:false,reason:'Exercise'});
  await call('civilian2','GET','auth/profile',null,403);
  await call('admin','PATCH','admin/users/4/status',{is_active:true,reason:'Exercise complete'});
  await call('civilian2','GET','auth/profile',null,401);
  assert.ok((await call('admin','GET','admin/activity-logs')).logs.length);
});
test('Latest active team position is staff only and disappears when the assignment ends',async()=>{
  const d=(await call('authority','GET','dispatch/assignments?report_id=1')).assignments[0];
  const url='dispatch/assignments/'+d.dispatch_id;
  const position={latitude:7.222,longitude:79.84};
  await call('test','GET','dispatch/positions',null,403);
  await call('admin','PUT',url+'/location',position,403);
  await call('authority','PUT',url+'/location',{...position,longitude:230},400);
  await call('responder','PUT',url+'/location',position);
  const locations=async()=>(await call('admin','GET','dispatch/positions')).positions.filter(p=>p.report_id===1);
  assert.equal((await locations())[0].latitude,position.latitude);
  await call('authority','PATCH',url+'/status',{status:'cancelled',cancellation_reason:'Position test completed'});
  assert.equal((await locations()).length,0);
  await call('authority','PUT',url+'/location',position,409);
});
test('Verification does not notify an opted-out civilian or deliver twice',async()=>{
  const settings={latitude:7.201,longitude:79.87,location_name:'Exercise',notifications_enabled:false};
  await call('test','PUT','locations/me',settings);
  const {report_id}=await call('test','POST','disasters/report',demo,201);
  const url='disasters/'+report_id+'/review';
  const body={decision:'verified',remarks:'Opt-out check'};
  assert.equal((await call('responder','PATCH',url,body)).delivery.notifications_created,0);
  await call('authority','PATCH',url,body,409);
  const item=(await call('authority','GET','alerts/active')).alerts.filter(a=>a.report_id===report_id);
  assert.equal(item.length,1);
  assert.equal((await call('test','GET','auth/sync')).unread,1);
});
