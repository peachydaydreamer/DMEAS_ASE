const crypto=require('node:crypto');
const derive=require('node:util').promisify(crypto.scrypt);
// Use a persistent secret for hosted sessions. Local coursework can run without .env.
const secret=process.env.DMEAS_JWT_SECRET;
if(process.env.NODE_ENV==='production' && (!secret || secret.length<32))
  throw Error('Set DMEAS_JWT_SECRET to at least 32 characters in the hosting environment.');
const key=secret ? crypto.createHash('sha256').update(secret).digest() : crypto.randomBytes(32);
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const sign=data=>crypto.createHmac('sha256',key).update(data).digest();
const header=encode({alg:'HS256',typ:'JWT'});
exports.issue=({user_id,role,full_name})=>{
  const iat=Math.floor(Date.now()/1000);
  const data=header+'.'+encode({user_id,role,full_name,iat,exp:iat+7200});
  return data+'.'+sign(data).toString('base64url');
};
exports.verify=token=>{
  const parts=token.split('.');
  if(parts.length!==3 || parts[0]!==header) throw Error('Invalid token');
  const expected=sign(header+'.'+parts[1]);
  const received=Buffer.from(parts[2],'base64url');
  if(received.length!==expected.length||!crypto.timingSafeEqual(received,expected))throw Error('Invalid token');
  const user=JSON.parse(Buffer.from(parts[1],'base64url'));
  if(!Number.isInteger(user.exp)||user.exp<=Date.now()/1000)throw Error('Expired');
  return user;
};
exports.hash=async password=>{
  const salt=crypto.randomBytes(16).toString('hex');
  const hash=await derive(password,salt,64,{N:32768,r:8,p:2,maxmem:64*1024*1024});
  return salt+':'+hash.toString('hex');
};
exports.matches=async(password,stored)=>{
  const [salt,digest]=stored.split(':');
  const actual=await derive(password,salt,64,{N:32768,r:8,p:2,maxmem:64*1024*1024});
  return crypto.timingSafeEqual(actual,Buffer.from(digest,'hex'));
};
