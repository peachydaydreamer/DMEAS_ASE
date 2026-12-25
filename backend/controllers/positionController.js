const db=require('../config/db');
const {action,id,point,check}=require('./common');

exports.list=action(async(req,res)=>{
  const [positions]=await db.execute(
    'SELECT p.dispatch_id,p.latitude,p.longitude,p.recorded_at,d.report_id,t.team_name,d.status '+
    'FROM team_positions p JOIN incident_dispatches d ON p.dispatch_id=d.dispatch_id '+
    'JOIN response_teams t ON d.team_id=t.team_id WHERE d.busy_slot=1');
  res.json({success:true,positions});
});
exports.set=action(async(req,res)=>{
  const dispatch=id(req.params.dispatch_id);
  const coords=point(req.body);
  const conn=await db.getConnection();
  try{
    await conn.beginTransaction();
    const [[team]]=await conn.execute('SELECT busy_slot FROM incident_dispatches WHERE dispatch_id=? FOR UPDATE',[dispatch]);
    check(team,'Unknown assignment.',404);
    check(team.busy_slot===1,'This assignment has ended.',409);
    await conn.execute('DELETE FROM team_positions WHERE dispatch_id=?',[dispatch]);
    await conn.execute('INSERT INTO team_positions(dispatch_id,latitude,longitude,updated_by) VALUES(?,?,?,?)',
      [dispatch,...coords,req.user.user_id]);
    await conn.commit();
  }catch(err){await conn.rollback();throw err}
  finally{conn.release()}
  res.json({success:true,dispatch_id:dispatch});
});
