// Express is used in the XAMPP profile. The portable launcher implements the
// limited route/middleware interface used here with built-in Node HTTP.
if(require('./settings').mysql) module.exports=require('express');
else module.exports={ Router: portableRouter };

function portableRouter() {
  const rules=[];
  const router={rules};
  for(const method of ['use','get','post','patch','put','delete']){
    router[method]=(pattern,...handlers)=>{
      if(typeof pattern==='function'){handlers.unshift(pattern);pattern='/'}
      rules.push({method:method.toUpperCase(),pattern,handlers});
    };
  }
  return router;
}
module.exports.portableDispatcher = function(mounts){
  const layers=mounts.flatMap(([base,router])=>router.rules.map(rule=>{
    const route=base+(rule.pattern==='/'?'':rule.pattern);
    const keys=[];
    const re=new RegExp('^'+route.replace(/:(\w+)/g,(_,k)=>{keys.push(k);return '([^/]+)'})+
        (rule.method==='USE'?'(?=/|$)':'/?$'));
    return {...rule,re,keys};
  }));
  return async(req,res,next)=>{
    const steps=[];
    for(const {method,re,keys,handlers} of layers){
      if(method!=='USE' && method!==req.method)continue;
      const match=req.path.match(re);
      if(!match)continue;
      const params=Object.fromEntries(keys.map((k,i)=>[k,match[i+1]]));
      for(const fn of handlers)steps.push({fn,params});
    }
    let index=0;
    function run(err){
      if(err) return next(err);
      const step=steps[index++];
      if(!step)return next();
      req.params=step.params;
      return step.fn(req,res,run);
    }
    return run();
  };
};
