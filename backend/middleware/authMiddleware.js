const {verify}=require('../config/auth');
function authenticateToken(req,res,next){
  try{
    const match=/^Bearer ([\w.-]+)$/.exec(req.headers.authorization||'');
    if(!match)throw Error('Missing token');
    req.user=verify(match[1]);
  }catch{
    return res.status(401).json({success:false,message:'Please sign in again.'});
  }
  return next();
}
module.exports=require('./accountGuard').protect(authenticateToken);
