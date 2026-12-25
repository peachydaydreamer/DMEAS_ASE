const {root,port,mysql}=require('./config/settings');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const web=require('./config/web');
const db=require('./config/db');
const authRoutes=require('./routes/authRoutes');

// All routers are loaded before use. The admin login check precedes authentication.
const mounts=[
  ['/api',require('./routes/adminRoutes')],
  ['/api/auth',authRoutes],
  ['/api/disasters',require('./routes/disasterRoutes')],
  ['/api/locations',require('./routes/locationRoutes')],
  ['/api/alerts',require('./routes/alertRoutes')],
  ['/api',require('./routes/alertInboxRoutes')],
  ['/api/shelters',require('./routes/shelterRoutes')],
  ['/api/dispatch',require('./routes/dispatchRoutes')],
  ['/api/status',require('./routes/disasterStatusRoutes')],
  ['/api/analytics',require('./routes/analyticsRoutes')]
];

const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.svg':'image/svg+xml','.json':'application/json','.ttf':'font/ttf','.png':'image/png','.woff2':'font/woff2'};
function fail(res,status,message){res.status(status).json({success:false,message})}
function missing(req,res){fail(res,404,'No matching route for this method and path.')}
function error(err,req,res,next){
  console.error('Request error:',err.code||err.name);
  if(!res.headersSent)fail(res,500,'Server error. Check the terminal.');
}
async function parseBody(req,res){
  req.body={};
  if(!['POST','PUT','PATCH'].includes(req.method))return true;
  const type=req.headers['content-type']||'';
  const upload=type.startsWith('multipart/form-data') && req.path==='/api/disasters/report';
  const limit=upload?9*1024*1024:256*1024;
  if(+req.headers['content-length']>limit){fail(res,413,'Request too large.');return false}
  const chunks=[];
  let length=0;
  for await(const chunk of req){
    length+=chunk.length;
    if(length>limit){fail(res,413,'Request too large.');return false}
    chunks.push(chunk);
  }
  try{
    if(!length)return true;
    if(upload){
      const data=await new Response(Buffer.concat(chunks),{headers:{'content-type':type}}).formData();
      req.body=Object.create(null);
      for(const [name,val] of data){
        if(typeof val==='string')req.body[name]=val;
        else if(!req.evidence)req.evidence=val;
        else throw Error('Too many attachments');
      }
    } else {
      if(!type.startsWith('application/json')){fail(res,415,'Use JSON or a report form.');return false}
      req.body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(!req.body||typeof req.body!=='object'||Array.isArray(req.body))throw Error('Body');
    }
    return true;
  }catch{fail(res,400,'Check the JSON fields or upload form.');return false}
}

function headers(res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
}
function serveFile(req,res){
  const file=req.path==='/'?'/index.html':req.path;
  const mime=types[path.extname(file)];
  if(req.method!=='GET'||!mime||!/^\/(vendor\/)?[a-zA-Z0-9._-]+$/.test(file))return missing(req,res);
  fs.readFile(path.join(root,'frontend',file),(err,bytes)=>{
    if(err)return missing(req,res);
    res.set('Content-Type',mime);
    const tag='"'+require('node:crypto').createHash('sha1').update(bytes).digest('base64')+'"';
    res.set('ETag',tag);res.set('Cache-Control','no-cache');
    if(req.headers['if-none-match']===tag){res.statusCode=304;return res.end()}
    if(/\bgzip\b/.test(req.headers['accept-encoding']||'')){res.set('Content-Encoding','gzip');bytes=require('node:zlib').gzipSync(bytes)}
    res.end(bytes);
  });
}
async function common(req,res,next){
  headers(res);
  if(['POST','PUT','PATCH','DELETE'].includes(req.method)&&!req.path.startsWith('/api/auth/')){
    res.once('finish',()=>{if(res.statusCode<300)require('./config/revision').value++});
  }
  if(req.path==='/api/health')return res.json({success:true,engine:mysql?'MySQL':'SQLite',exercise:true});
  if(!req.path.startsWith('/api/'))return serveFile(req,res);
  if(await parseBody(req,res))return req.path==='/api/sos'?require('./controllers/sosController')(req,res):next();
}
function makeHandler(){
  if(mysql){
    const app=web();
    app.disable('x-powered-by');
    app.use(common);
    for(const [prefix,router] of mounts)app.use(prefix,router);
    app.use(missing);app.use(error);
    return app;
  }
  const dispatch=web.portableDispatcher(mounts);
  return async(req,res)=>{
    res.status=n=>{res.statusCode=n;return res};
    res.set=(k,v)=>{res.setHeader(k,v);return res};
    res.send=value=>res.end(value);
    res.json=value=>res.set('Content-Type','application/json; charset=utf-8').end(JSON.stringify(value));
    try{
      const url=new URL(req.url,'http://localhost');
      req.path=url.pathname;req.originalUrl=req.url;
      req.query=Object.fromEntries(url.searchParams);
      await common(req,res,()=>dispatch(req,res,err=>err?error(err,req,res):missing(req,res)));
    }catch(err){error(err,req,res)}
  };
}
async function start(listenPort=port){
  await db.init();
  const server=http.createServer(makeHandler());
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(listenPort,process.env.HOST||'127.0.0.1',resolve);
  });
  return server;
}
if(require.main===module){
  start().then(s=>console.log('DMEAS application ready at http://127.0.0.1:'+s.address().port+
    ' ('+(mysql?'Express / XAMPP':'Node / SQLite')+'). Keep this terminal open.'))
    .catch(e=>{console.error(e.code==='EADDRINUSE'?'Port busy. Stop the older server or set PORT to 5001.':e);process.exit(1)});
}
module.exports={start,db};
