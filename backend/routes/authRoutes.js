const router=require('../config/web').Router();
const {register,login}=require('../controllers/authController');
const auth=require('../middleware/authMiddleware');
const allow=require('../middleware/roleMiddleware');
router.post('/register',register);
router.post('/login',login);
const reset=require('../controllers/resetController');
router.post('/forgot',reset.request);
router.post('/reset',reset.confirm);
router.get('/profile',auth,(req,res)=>res.json({success:true,user:req.user}));
for (const role of ['civilian','authority','admin']){
  router.get('/'+role,auth,allow(role),(req,res)=>res.json({success:true,message:role+' access granted.'}));
}
router.get('/sync',auth,require('../controllers/common').action(async(req,res)=>{
  const civil=req.user.role==='civilian';
  const [[row]]=await require('../config/db').execute(
    'SELECT COUNT(*) AS total, SUM(CASE WHEN n.read_at IS NULL THEN 1 ELSE 0 END) AS unread FROM emergency_alerts a '+
    (civil?'JOIN notifications n ON a.alert_id=n.alert_id AND n.user_id=? ':'LEFT JOIN notifications n ON n.alert_id=a.alert_id AND 1=0 ')+
    'WHERE a.cancelled_at IS NULL AND a.expires_at>CURRENT_TIMESTAMP',civil?[req.user.user_id]:[]);
  res.json({success:true,revision:require('../config/revision').value+'-'+row.total,unread:civil?Number(row.unread||0):0});
}));
module.exports=router;
