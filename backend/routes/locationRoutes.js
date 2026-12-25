const db=require('../config/db');
const {check,label,point,action}=require('../controllers/common');
const router=require('../config/web').Router();
router.use(require('../middleware/authMiddleware'),require('../middleware/roleMiddleware')('civilian'));

router.get('/me',action(async(req,res)=>{
  const [[row]]=await db.execute(
    'SELECT location_name,latitude,longitude,location_source,notifications_enabled FROM civilian_locations WHERE user_id=?',[req.user.user_id]);
  if(row)row.notifications_enabled=Boolean(row.notifications_enabled);
  res.json({success:true,location:row||null});
}));
router.put('/me',action(async(req,res)=>{
  const b=req.body;
  const name=label(b.location_name,'a place');
  const coords=point(b);
  const source=b.location_source||'manual';
  check(['manual','gps'].includes(source)&&typeof b.notifications_enabled==='boolean','Select location source and notification preference.');
  const conn=await db.getConnection();
  try{
    await conn.beginTransaction();
    await conn.execute('SELECT user_id FROM users WHERE user_id=? FOR UPDATE',[req.user.user_id]);
    await conn.execute('DELETE FROM civilian_locations WHERE user_id=?',[req.user.user_id]);
    await conn.execute('INSERT INTO civilian_locations(user_id,location_name,latitude,longitude,location_source,notifications_enabled) VALUES (?,?,?,?,?,?)',
       [req.user.user_id,name,...coords,source,+b.notifications_enabled]);
    await conn.commit();
  }catch(e){await conn.rollback();throw e}finally{conn.release()}
  res.json({success:true});
}));
router.delete('/me',action(async(req,res)=>{
  await db.execute('DELETE FROM civilian_locations WHERE user_id=?',[req.user.user_id]);
  res.json({success:true});
}));
module.exports=router;
