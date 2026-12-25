// Password recovery with a 6-digit code sent by (simulated) SMS
const db=require('../config/db');
const {hash}=require('../config/auth');
const {check,label,action}=require('./common');
const {randomInt}=require('node:crypto');
const codes=new Map();
exports.request=action(async(req,res)=>{
  const email=label(req.body.email,'an email',190).toLowerCase();
  const [[u]]=await db.execute('SELECT phone_number FROM users WHERE email=? AND is_active=1',[email]);
  const old=codes.get(email);
  if(u&&!(old&&Date.now()-old.at<60000)){
    const code=String(randomInt(100000,1000000));
    codes.set(email,{code,at:Date.now(),tries:0});
    require('../config/sms')(u.phone_number||email,'DMEAS password code: '+code+' (valid 10 minutes)');
  }
  res.json({success:true}); // same answer either way, so accounts cannot be guessed
});
exports.confirm=action(async(req,res)=>{
  const b=req.body,email=String(b.email||'').trim().toLowerCase(),c=codes.get(email);
  check(c&&Date.now()-c.at<600000&&++c.tries<=5&&c.code===String(b.code),'Wrong or expired code.');
  check(typeof b.password==='string'&&b.password.trim().length>=8&&b.password.length<=128,'Use at least 8 characters.');
  await db.execute('UPDATE users SET password_hash=? WHERE email=?',[await hash(b.password),email]);
  codes.delete(email);
  res.json({success:true});
});
