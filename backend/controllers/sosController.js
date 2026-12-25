// Public emergency report: no login. Saved as 'pending' so an officer verifies it first.
const db=require('../config/db');
const {check,action}=require('./common');
const {randomUUID}=require('node:crypto');
const hits=new Map();
const GUEST='sos-guest@dmeas.invalid';
async function guestId(){
  const find=()=>db.execute('SELECT user_id FROM users WHERE email=?',[GUEST]);
  let [[u]]=await find();
  if(!u){
    // Inactive account with no usable password, so nobody can sign in with it
    await db.execute('INSERT INTO users(full_name,email,password_hash,role_id,is_active) VALUES(?,?,?,1,0)',
      ['Emergency (not signed in)',GUEST,randomUUID()]).catch(e=>{if(e.code!=='ER_DUP_ENTRY')throw e});
    [[u]]=await find();
  }
  return u.user_id;
}
module.exports=action(async(req,res)=>{
  check(req.method==='POST','Use POST.',405);
  const b=req.body;
  const category=Number(b.category_id);
  check([1,2,3,4,5,10].includes(category),'Choose what is happening.');
  const phone=String(b.phone||'').replace(/[\s-]/g,'');
  check(/^\+?\d{9,15}$/.test(phone),'Enter a phone number we can call.');
  const place=String(b.place||'').trim().slice(0,200);
  const gps=Number.isFinite(b.latitude)&&Number.isFinite(b.longitude)&&Math.abs(b.latitude)<=90&&Math.abs(b.longitude)<=180;
  check(gps||place,'Type where you are.');
  const now=Date.now();
  const recent=(hits.get(phone)||[]).filter(t=>now-t<600000);
  check(recent.length<5,'Too many reports. Please call 119.',429);
  hits.set(phone,[...recent,now]);
  const [row]=await db.execute(
    'INSERT INTO disaster_reports(user_id,category_id,title,description,severity,location,latitude,longitude) VALUES(?,?,?,?,?,?,?,?)',
    [await guestId(),category,gps?'SOS emergency':'SOS - CALL TO CONFIRM LOCATION',
     'Quick SOS report. Call back: '+phone,'critical',place||'GPS position',
     gps?b.latitude:7.8731,gps?b.longitude:80.7718]); // no GPS: centre of Sri Lanka, flagged in title
  require('../config/sms')(phone,'DMEAS: report #'+row.insertId+' received. Move somewhere safe. An officer will call you.');
  res.status(201).json({success:true,report_id:Number(row.insertId)});
});
