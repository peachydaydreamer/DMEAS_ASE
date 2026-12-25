const db=require('../config/db');
const {data}=require('../config/settings');
const {check,id,point,label,action}=require('./common');
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

const mediaTypes={jpg:'image/jpeg',png:'image/png',webp:'image/webp',mp4:'video/mp4',webm:'video/webm'};
async function saveEvidence(file){
  if(!file||(!file.name&&!file.size))return null;
  check(file.size>0&&file.size<=8*1024**2,'Choose one file up to 8 MB.',413);
  const b=Buffer.from(await file.arrayBuffer());
  const magic=b.subarray(0,12).toString('hex');
  let ext;
  if(magic.startsWith('ffd8ff'))ext='jpg';
  if(magic.startsWith('89504e470d0a1a0a'))ext='png';
  if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')ext='webp';
  if(b.toString('ascii',4,8)==='ftyp')ext='mp4';
  if(magic.startsWith('1a45dfa3'))ext='webm';
  check(ext&&mediaTypes[ext]===file.type,'Upload a JPEG, PNG, WebP, MP4 or WebM with a matching content type.',415);
  const key=randomUUID()+'.'+ext;
  await fs.writeFile(path.join(data,'uploads',key),b,{flag:'wx'});
  return key;
}
exports.create=action(async(req,res)=>{
  const b=req.body;
  const category=id(b.category_id);
  const title=label(b.title,'a title'),description=label(b.description,'a description',2500);
  const location=label(b.location,'a place',220);
  check(['low','medium','high','critical'].includes(b.severity),'Choose a valid severity.');
  const [lat,lon]=point(b);
  const [[cat]]=await db.execute('SELECT category_id FROM disaster_categories WHERE category_id=?',[category]);
  check(cat,'Unknown disaster category.');
  const key=await saveEvidence(req.evidence);
  try{
    const [row]=await db.execute(
      'INSERT INTO disaster_reports(user_id,category_id,title,description,severity,location,latitude,longitude,media_url) VALUES(?,?,?,?,?,?,?,?,?)',
      [req.user.user_id,category,title,description,b.severity,location,lat,lon,key]);
    res.status(201).json({success:true,report_id:row.insertId,status:'pending'});
  }catch(e){
    if(key)await fs.unlink(path.join(data,'uploads',key)).catch(()=>{});
    throw e;
  }
});
exports.list=action(async(req,res)=>{
  const own=req.user.role==='civilian'||req.path.endsWith('/mine');
  const [reports]=await db.execute(
    'SELECT r.report_id,r.category_id,c.category_name,r.title,r.description,r.severity,r.location,r.latitude,r.longitude,r.status,r.created_at,r.verified_at,r.media_url '+
    'FROM disaster_reports r JOIN disaster_categories c ON c.category_id=r.category_id '+
    (own?'WHERE r.user_id=? ':'')+'ORDER BY r.created_at DESC,r.report_id DESC',own?[req.user.user_id]:[]);
  for(const r of reports)r.media_url=r.media_url?'/api/disasters/'+r.report_id+'/media':null;
  res.json({success:true,reports});
});
exports.evidence=action(async(req,res)=>{
  const [[r]]=await db.execute('SELECT user_id,media_url FROM disaster_reports WHERE report_id=?',[id(req.params.report_id)]);
  check(r?.media_url&&(req.user.role==='authority'||req.user.user_id===r.user_id),'Evidence unavailable.',404);
  check(/^[a-f0-9-]{36}\.(jpg|png|webp|mp4|webm)$/.test(r.media_url),'Invalid attachment.',404);
  const bytes=await fs.readFile(path.join(data,'uploads',r.media_url));
  res.set('Content-Type',mediaTypes[r.media_url.split('.')[1]]);
  res.end(bytes);
});
exports.categories=action(async(req,res)=>{
  const [categories]=await db.execute('SELECT * FROM disaster_categories ORDER BY category_name');
  res.json({success:true,categories});
});
exports.messages=action(async(req,res)=>{
  const rid=id(req.params.report_id);
  const [[report]]=await db.execute('SELECT status FROM disaster_reports WHERE report_id=?',[rid]);
  check(report,'Report not found.',404);
  if(req.method==='POST'){
    check(!['resolved','rejected'].includes(report.status),'This conversation is archived.',409);
    const text=label(req.body.body,'a message',1000);
    const [result]=await db.execute(
      "INSERT INTO incident_messages(report_id,sender_id,body) SELECT report_id,?,? FROM disaster_reports WHERE report_id=? AND status NOT IN ('resolved','rejected')",
      [req.user.user_id,text,rid]);
    check(result.affectedRows,'This conversation is archived.',409);
    return res.status(201).json({success:true,message_id:result.insertId});
  }
  const [messages]=await db.execute(
    'SELECT m.message_id,m.body,m.created_at,u.full_name,m.sender_id FROM incident_messages m JOIN users u ON u.user_id=m.sender_id WHERE m.report_id=? ORDER BY m.message_id',[rid]);
  res.json({success:true,messages});
});
