// Two launch profiles share the same SQL files and controllers.
const {data,mysql}=require('./settings');
const fs=require('node:fs');
const path=require('node:path');
const schema=['base','shelters','dispatch','disaster_status','admin','positions']
  .map(name=>fs.readFileSync(path.join(__dirname,'../database',name+'.sql'),'utf8')).join('\n');

function portable(){
  const {DatabaseSync}=require('node:sqlite');
  const sql=new DatabaseSync(path.join(data,'dmeas.sqlite'));
  sql.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;');
  sql.function('TIMESTAMPDIFF',(unit,a,b)=>Math.trunc((Date.parse(b+'Z')-Date.parse(a+'Z'))/1000));
  const ddl=schema.replaceAll('INT NOT NULL AUTO_INCREMENT PRIMARY KEY','INTEGER PRIMARY KEY AUTOINCREMENT')
     .replaceAll(' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4','')
     .replaceAll(' ON UPDATE CURRENT_TIMESTAMP','')
     .replace(/ON DUPLICATE KEY UPDATE [^;]+;/g,'ON CONFLICT DO NOTHING;')
     .replace('CREATE OR REPLACE VIEW dmeas_dispatch_queue','CREATE VIEW IF NOT EXISTS dmeas_dispatch_queue')
     .replace(/,\s*INDEX idx_activity_target_time[\s\S]*?\n\)/,'\n)');
  sql.exec(ddl);
  async function execute(query,params=[]){
    const text=query.replace(/\s+FOR UPDATE\s*$/i,'')
       .replace('TIMESTAMPADD(MINUTE, ?, CURRENT_TIMESTAMP)',"datetime('now', '+' || ? || ' minutes')")
       .replaceAll('TIMESTAMPDIFF(SECOND,',"TIMESTAMPDIFF('SECOND',");
    try {
      const stmt=sql.prepare(text);
      if (/^\s*SELECT/i.test(text)) return [stmt.all(...params)];
      const result=stmt.run(...params);
      return [{affectedRows:result.changes,insertId:result.lastInsertRowid}];
    } catch(e) {
      if(e.message.includes('UNIQUE constraint')) e.code='ER_DUP_ENTRY';
      throw e;
    }
  }
  // Serialise access to one SQLite connection, including complete transactions.
  let queue=Promise.resolve();
  async function getConnection(){
    const previous=queue;
    let release;
    queue=new Promise(done=>{release=done});
    await previous;
    return {execute, release, destroy:release,
      beginTransaction(){sql.exec('BEGIN IMMEDIATE')},
      commit(){sql.exec('COMMIT')}, rollback(){sql.exec('ROLLBACK')},
      async query(q,[rows]){
        for(const row of rows) await execute(q.replace('VALUES ?','VALUES (?,?)'),row);
      }};
  }
  return {getConnection, async init(){}, async end(){await queue;sql.close()},
    async execute(...args){const c=await getConnection();try{return await c.execute(...args)}finally{c.release()}}};
}

function xampp(){
  const driver=require('mysql2/promise');
  const config={host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),
    user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||'',charset:'utf8mb4',
    timezone:'Z',dateStrings:true,decimalNumbers:true};
  // Reuse the existing coursework database by default.
  const database=process.env.DB_NAME||'dmeas_db';
  const pool=driver.createPool({...config,database,connectionLimit:8});
  pool.on('connection',c=>c.query("SET time_zone = '+00:00'"));
  pool.init=async()=>{
    const setup=await driver.createConnection({...config,database,multipleStatements:true});
    try{
      await setup.query(schema);
    }finally{await setup.end()}
  };
  return pool;
}
module.exports=mysql?xampp():portable();
