function check(valid,message,status=400){
  if(!valid)throw Object.assign(new Error(message),{status});
}
function label(input,name,limit=150){
  check(typeof input==='string' && input.trim() && input.trim().length<=limit,
        'Enter '+name+' (1–'+limit+' characters).');
  return input.trim();
}
function id(value){
  check(/^[1-9]\d{0,9}$/.test(String(value))&&Number(value)<=2147483647,'Invalid ID.');
  return Number(value);
}
function point({latitude:a,longitude:b}){
  const valid=(v,limit)=>['number','string'].includes(typeof v)&&String(v).trim()&&Number.isFinite(+v)&&Math.abs(+v)<=limit;
  check(valid(a,90)&&valid(b,180),'Provide valid latitude and longitude.');
  return [+Number(a).toFixed(8),+Number(b).toFixed(8)];
}
function action(fn){
  return async(req,res,next)=>{
    try{await fn(req,res)}
    catch(e){
      if(e.status)return res.status(e.status).json({success:false,message:e.message});
      if(e.code==='ER_DUP_ENTRY')return res.status(409).json({success:false,message:'This record already exists.'});
      return next(e);
    }
  };
}
module.exports={check,label,id,point,action};
