// Offline tests. No real JWTs, credentials, XAMPP accounts or HTTP calls.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const {EventEmitter}=require("node:events");
const {createAdminController}=require("../controllers/adminController");
const {createAccountGuard}=require("../middleware/accountGuard");

// Remove only the MySQL-specific inline index declarations for SQLite.
const sqliteSchema=readFileSync(join(__dirname,"../database/admin.sql"),"utf8")
    .replace("INT NOT NULL AUTO_INCREMENT PRIMARY KEY","INTEGER PRIMARY KEY AUTOINCREMENT")
    .replace(/,\s*INDEX idx_activity_target_time[\s\S]*?\n\)/,"\n)")
    .replace(" ENGINE=InnoDB DEFAULT CHARSET=utf8mb4","");
const admin={user_id:3,role:"admin",iat:100};
const citizen={user_id:1,role:"civilian",iat:100};
const staff={user_id:2,role:"authority",iat:100};
const disable={is_active:false,reason:"  Local test only  "};
const enable={is_active:true,reason:"Restore local test account"};
const promote={role:"authority",reason:"Temporary role exercise"};
const revert={role:"civilian",reason:"Restore local test role"};

function response(){
    const res=new EventEmitter();
    res.headers={};
    res.set=function(k,v){this.headers[k]=v;return this;};
    res.status=function(code){this.statusCode=code;return this;};
    res.json=function(data){return {code:this.statusCode,...data};};
    return res;
}
function fixture(t) {
    const sql=new DatabaseSync(":memory:");
    sql.exec(`
        PRAGMA foreign_keys=ON;
        CREATE TABLE roles(role_id INTEGER PRIMARY KEY,role_name TEXT UNIQUE);
        INSERT INTO roles VALUES (8,'civilian'),(21,'authority'),(71,'admin');
        CREATE TABLE users(user_id INTEGER PRIMARY KEY,full_name TEXT,email TEXT,
            password_hash TEXT DEFAULT 'do-not-return',phone_number TEXT DEFAULT 'private phone',
            role_id INTEGER REFERENCES roles(role_id),is_active INTEGER);
        INSERT INTO users(user_id,full_name,email,role_id,is_active) VALUES
            (1,'Demo Civilian','one@example.com',8,1),
            (2,'Demo Authority','staff@example.com',21,1),
            (3,'Demo Admin','admin@example.com',71,1),
            (4,'Demo Civilian Two','two@example.com',8,1),
            (5,'Disabled Admin','disabled@example.com',71,0),
            (6,'Another Admin','another@example.com',71,1);
    `);
    sql.exec(sqliteSchema);
    let open=0;
    const execute=async(query,params=[])=>{
        const s=sql.prepare(query.replace(/\s+FOR UPDATE\s*$/i,""));
        if (/^\s*SELECT/i.test(query)) return [s.all(...params)];
        const result=s.run(...params);
        return [{affectedRows:result.changes,insertId:result.lastInsertRowid}];
    };
    const pool={execute,async getConnection(){
        open++;
        return {execute,async beginTransaction(){sql.exec("BEGIN");},async commit(){sql.exec("COMMIT");},
            async rollback(){sql.exec("ROLLBACK");},release(){open--;},destroy(){open--;}};
    }};
    t.after(()=>{
        assert.equal(sql.isTransaction,false);
        assert.equal(open,0);
        sql.close();
    });
    const api=createAdminController(pool);
    const guard=createAccountGuard(pool);
    async function call(action,{user=admin,id="1",query={},body}={}) {
        const res=response();
        const result=await api[action]({user,params:{user_id:id},query,body},res);
        assert.equal(res.headers["Cache-Control"],"no-store");
        assert.equal(result.success,result.code===200);
        return result;
    }
    async function access(user,options={}) {
        const res=response();
        const req={method:"GET",originalUrl:"/api/auth/profile",...options};
        const verify=(req,res,next)=>{req.user=user;return next();};
        return guard.protect(verify)(req,res,()=>({code:200,res}));
    }
    const login=email=>guard.checkLogin({body:{email}},response(),()=>({code:200}));
    const status=(body=disable,id="1")=>call("setStatus",{id,body});
    const role=(body=promote,id="1")=>call("setRole",{id,body});
    const logs=async(query={})=>(await call("logs",{query})).logs;
    return {sql,pool,guard,call,access,login,status,role,logs};
}

for (const action of ["summary","users","detail","setStatus","setRole","logs"]) {
    test(action+" only admits signed-in admins",async t=>{
        const {call}=fixture(t);
        assert.equal((await call(action,{user:null})).code,401);
        for(const user of [citizen,staff,{user_id:5,role:"admin"},{user_id:2,role:"admin"}])
            assert.equal((await call(action,{user})).code,403);
    });
}
test("Admin summary contains per-role totals and active counts",async t=>{
    const {call,status}=fixture(t);
    const a=await call("summary");
    assert.deepEqual([a.total,a.active,a.inactive],[6,5,1]);
    await status();
    const b=await call("summary");
    assert.equal(b.inactive,2);
    assert.equal(b.by_role.find(r=>r.role==="civilian").active,1);
});
test("Search, role and status filters work together",async t=>{
    const {call,status}=fixture(t);
    await status();
    const result=await call("users",{query:{search:"CIVILIAN",role:"civilian",active:"1"}});
    assert.equal(result.total,1);
    assert.equal(result.users[0].user_id,4);
    assert.equal(result.users[0].is_active,true);
    assert.equal((await call("users",{query:{search:"ONE@EXAMPLE"}})).users[0].user_id,1);
    assert.equal((await call("users",{query:{search:"%"}})).total,0);
});
test("Pagination has a stable order and total",async t=>{
    const {call}=fixture(t);
    const result=await call("users",{query:{page:"2",limit:"2"}});
    assert.equal(result.total,6);
    assert.deepEqual(result.users.map(r=>r.user_id),[3,4]);
});
test("Lists and detail exclude password hashes and unrelated profile fields",async t=>{
    const {call}=fixture(t);
    for(const action of ["users","detail"]){
        const result=await call(action);
        assert.ok(!/password|do-not-return|private phone|phone_number/i.test(JSON.stringify(result)));
    }
    assert.equal((await call("detail",{id:"9999"})).code,404);
});
test("Invalid filters and excessive page sizes are rejected",async t=>{
    const {call}=fixture(t);
    for (const query of [{active:"yes"},{role:"owner"},{limit:"101"},{page:"0"},{search:["test"]},{sort:"x"}])
        assert.equal((await call("users",{query})).code,400);
    for (const query of [{target_user_id:"-2"},{actor_id:"x"},{limit:"0"},{action:["x"]}])
        assert.equal((await call("logs",{query})).code,400);
});
test("Self-modification and other admin changes are blocked",async t=>{
    const {status,role,logs}=fixture(t);
    for(const id of ["3","5","6"]){
        assert.equal((await status(disable,id)).code,403);
        assert.equal((await role(promote,id)).code,403);
    }
    assert.deepEqual(await logs(),[]);
});
test("Invalid and missing IDs have distinct responses",async t=>{
    const {status}=fixture(t);
    for(const id of ["0","1x","2.5","2147483648"])
        assert.equal((await status(disable,id)).code,400);
    assert.equal((await status(disable,"999")).code,404);
});
test("Changes need a valid reason and exact JSON types",async t=>{
    const {status,role}=fixture(t);
    for(const data of [null,{},[],{is_active:false},{...disable,reason:" "},{...disable,reason:"x".repeat(256)},
        {...disable,is_active:0},{...disable,is_active:"false"},{...disable,actor_id:1}])
        assert.equal((await status(data)).code,400);
    for(const data of [{...promote,role:"admin"},{...promote,role:21},{...promote,role_id:71}])
        assert.equal((await role(data)).code,400);
});
test("Deactivation logs the actor, target, change and reason in one transaction",async t=>{
    const {status,call,logs}=fixture(t);
    const answer=await status();
    assert.equal(answer.code,200);
    assert.equal((await call("detail")).user.is_active,false);
    const [row]=await logs();
    assert.equal(row.log_id,answer.log_id);
    assert.deepEqual([row.actor_id,row.target_user_id,row.action_name,row.old_value,row.new_value,row.reason],
        [3,1,"account_deactivated","active","inactive","Local test only"]);
    assert.ok(!("revoked_through" in row));
});
test("Repeated status and inactive role changes are refused",async t=>{
    const {status,role,logs}=fixture(t);
    await status();
    assert.equal((await status()).code,409);
    assert.equal((await role()).code,409);
    assert.equal((await logs()).length,1);
});
test("Role lookup uses role names rather than fixed database IDs",async t=>{
    const {role,call,logs}=fixture(t);
    assert.equal((await role()).code,200);
    assert.equal((await call("detail")).user.role,"authority");
    assert.equal((await role()).code,409);
    assert.equal((await role(revert)).code,200);
    assert.equal((await call("detail")).user.role,"civilian");
    assert.equal((await logs()).length,2);
});
test("Log filters and pagination return only the requested events",async t=>{
    const {status,role,call,logs}=fixture(t);
    await status();await status(enable);await role(promote,"4");
    const items=await logs({actor_id:"3",target_user_id:"1"});
    assert.deepEqual(items.map(r=>r.action_name),["account_activated","account_deactivated"]);
    const result=await call("logs",{query:{limit:"1",page:"2"}});
    assert.equal(result.total,3);
    assert.equal(result.logs[0].action_name,"account_activated");
    assert.equal((await logs({action:"role_changed"}))[0].target_user_id,4);
});
test("Database failure rolls back the status update",async t=>{
    const {sql,call,status,logs}=fixture(t);
    t.mock.method(console,"error",()=>{});
    sql.exec(`CREATE TRIGGER fail_audit BEFORE INSERT ON admin_activity_logs
        BEGIN SELECT RAISE(ABORT,'private database text'); END;`);
    const result=await status();
    assert.equal(result.code,500);
    assert.ok(!JSON.stringify(result).includes("private database text"));
    assert.equal((await call("detail")).user.is_active,true);
    assert.deepEqual(await logs(),[]);
});
test("A failed audit cannot leave a changed role in place",async t=>{
    const {sql,call,role}=fixture(t);
    t.mock.method(console,"error",()=>{});
    sql.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON admin_activity_logs BEGIN SELECT RAISE(ABORT,'test'); END;");
    assert.equal((await role()).code,500);
    assert.equal((await call("detail")).user.role,"civilian");
});
test("Guard preserves the original JWT verifier rejection",async t=>{
    const {guard}=fixture(t);
    let proceeded=false;
    const handler=guard.protect((req,res)=>res.status(401).json({message:"Original rejection"}));
    const result=await handler({},response(),()=>{proceeded=true;});
    assert.equal(result.code,401);
    assert.equal(proceeded,false);
});
test("Disabled account fails both login precheck and protected access",async t=>{
    const {access,status,login}=fixture(t);
    assert.equal((await login("one@example.com")).code,200);
    assert.equal((await access(citizen)).code,200);
    await status();
    assert.equal((await login("  ONE@example.com ")).code,401);
    assert.equal((await access(citizen)).code,403);
    assert.equal((await login("unknown@example.com")).code,200); // handed to original login
    assert.equal((await login(null)).code,400);
});
test("Reactivation allows fresh tokens only, including the same-second boundary",async t=>{
    const {sql,access,status,login}=fixture(t);
    await status();await status(enable);
    const {cutoff}=sql.prepare("SELECT MAX(revoked_through) AS cutoff FROM admin_activity_logs").get();
    assert.equal((await login("one@example.com")).code,200);
    for(const iat of [undefined,100,cutoff])
        assert.equal((await access({...citizen,iat})).code,401);
    assert.equal((await access({...citizen,iat:cutoff+1})).code,200);
    assert.equal((await access(staff)).code,200);
});
test("A role change and a change back both invalidate earlier tokens",async t=>{
    const {access,role}=fixture(t);
    await role();
    assert.equal((await access(citizen)).code,401);
    assert.equal((await access({...citizen,role:"authority"})).code,401);
    await role(revert);
    assert.equal((await access(citizen)).code,401);
});
test("Guard rejects inactive, unknown or stale accounts without forwarding",async t=>{
    const {access}=fixture(t);
    assert.equal((await access({user_id:5,role:"admin",iat:100})).code,403);
    assert.equal((await access({user_id:333,role:"admin",iat:100})).code,403);
    assert.equal((await access({user_id:1,role:"admin",iat:100})).code,401);
    assert.equal((await access({role:"civilian"})).code,401);
});
test("Selected operational writes create a minimal log only after success",async t=>{
    const {access,logs}=fixture(t);
    const data={method:"PATCH",originalUrl:"/api/status/16?ignored=private",body:{public_message:"sensitive"}};
    const {res}=await access(staff,data);
    assert.equal((await logs()).length,0);
    res.statusCode=200;res.emit("finish");res.emit("finish");
    const records=await logs();
    assert.equal(records.length,1);
    assert.equal(records[0].action_name,"incident_updated");
    assert.equal(records[0].resource_id,16);
    assert.equal(records[0].actor_id,2);
    assert.ok(!/private|sensitive|ignored/.test(JSON.stringify(records)));
});
test("Failed requests, reads and admin updates are not logged twice",async t=>{
    const {access,logs}=fixture(t);
    for(const [method,originalUrl,code] of [
        ["POST","/api/alerts",400],["GET","/api/admin/users",200],
        ["PATCH","/api/admin/users/1/status",200],["PUT","/api/locations/me",200]]){
        const {res}=await access(admin,{method,originalUrl});
        res.statusCode=code;res.emit("finish");
    }
    assert.deepEqual(await logs(),[]);
});
test("Guard refuses requests during database outages",async t=>{
    const {access,login,pool}=fixture(t);
    t.mock.method(console,"error",()=>{});
    pool.execute=async()=>{throw new Error("offline");};
    assert.equal((await access(admin)).code,503);
    assert.equal((await login("admin@example.com")).code,503);
});
