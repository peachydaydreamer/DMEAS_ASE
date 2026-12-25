const db=require('../config/db');
const {hash,matches,issue}=require('../config/auth');
const {check,label,action}=require('./common');
function credentials(b){
  const email=label(b.email,'an email',190).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid email address.');
  check(typeof b.password==='string'&&b.password.length<=128&&b.password,'Enter a password of up to 128 characters.');
  return [email,b.password];
}
exports.register=action(async(req,res)=>{
  const b=req.body;
  const [email,password]=credentials(b);
  const fullName=label(b.full_name,'a name',100);
  check(password.length>=8 && password.trim().length>=8,'Use at least 8 characters.');
  check(!b.role||b.role==='civilian','Only civilian accounts can self-register.',403);
  const phone=b.phone_number?label(b.phone_number,'a phone number',25):null;
  check(!phone||/^\+?[\d ()-]{7,24}$/.test(phone),'Check the phone number.');
  const [result]=await db.execute('INSERT INTO users(full_name,email,password_hash,phone_number,role_id) VALUES (?,?,?,?,1)',
      [fullName,email,await hash(password),phone]);
  res.status(201).json({success:true,user_id:result.insertId,message:'Account created. Sign in to continue.'});
});
const attempts=new Map();
exports.login=action(async(req,res)=>{
  const [email,password]=credentials(req.body);
  const now=Date.now();
  for(const [k,v] of attempts)if(v.until<=now)attempts.delete(k);
  const entry=attempts.get(email)||{count:0,until:now+60000};
  check(entry.count<10,'Try again in one minute.',429);
  entry.count++; attempts.set(email,entry);
  const [[row]]=await db.execute(
    'SELECT user_id,full_name,email,password_hash,r.role_name AS role FROM users u JOIN roles r ON u.role_id=r.role_id WHERE u.email=? AND u.is_active=1',[email]);
  check(row&&await matches(password,row.password_hash),'Invalid email or password.',401);
  attempts.delete(email);
  const {password_hash,...user}=row;
  res.json({success:true,user,token:issue(user)});
});
