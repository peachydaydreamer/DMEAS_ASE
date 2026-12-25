// Assistance chat between a report's owner and officers (team chat stays private)
const db=require('../config/db');
const {check,id,label,action}=require('./common');
module.exports=action(async(req,res)=>{
  const rid=id(req.params.report_id),officer=req.user.role==='authority';
  const [[r]]=await db.execute('SELECT user_id FROM disaster_reports WHERE report_id=?',[rid]);
  check(r&&(officer||r.user_id===req.user.user_id),'Report not found.',404);
  if(req.method==='POST'){
    await db.execute('INSERT INTO help_messages(report_id,sender_id,body) VALUES(?,?,?)',[rid,req.user.user_id,label(req.body.body,'a message',1000)]);
    return res.status(201).json({success:true});
  }
  const [messages]=await db.execute('SELECT m.body,m.created_at,m.sender_id,u.full_name FROM help_messages m JOIN users u ON u.user_id=m.sender_id WHERE m.report_id=? ORDER BY m.message_id',[rid]);
  res.json({success:true,messages});
});
