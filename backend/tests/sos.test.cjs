const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
process.env.DMEAS_TEST=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dmeas-sos-'));
const {start,db}=require('../server');
test('SOS works without login and validates input',async()=>{
  const server=await start(0);
  const send=body=>fetch('http://127.0.0.1:'+server.address().port+'/api/sos',
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  try{
    assert.equal((await send({category_id:2,phone:'0771234567',latitude:7.2,longitude:79.8})).status,201);
    assert.equal((await send({category_id:1,phone:'0771234567',place:'Negombo bridge'})).status,201);
    assert.equal((await send({category_id:1,phone:'12',place:'x'})).status,400);
    assert.equal((await send({category_id:1,phone:'0771234567'})).status,400);
  }finally{server.close()}
});

test('password reset and assistance chat access',async()=>{
  const server=await start(0);
  const call=async(url,body,token)=>{const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+url,
    {method:body?'POST':'GET',headers:{'Content-Type':'application/json',...token&&{Authorization:'Bearer '+token}},body:body&&JSON.stringify(body)});
    return {status:r.status,...await r.json()}};
  try{
    const email='a@b.lk';
    await call('auth/register',{full_name:'A',email,password:'oldpass123',phone_number:'0771234567'});
    await call('auth/forgot',{email});
    const code=fs.readFileSync(path.join(process.env.DMEAS_TEST,'sms-outbox.log'),'utf8').match(/code: (\d{6})/)[1];
    assert.equal((await call('auth/reset',{email,code,password:'newpass123'})).status,200);
    const {token}=await call('auth/login',{email,password:'newpass123'});
    assert.ok(token);
    assert.equal((await call('disasters/1/help',null,token)).status,404); // someone else's report
  }finally{server.close()}
});
