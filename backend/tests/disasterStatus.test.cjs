// Node 24+. Isolated tests for the timeline and its Step 62 integration.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createStatusController } = require("../controllers/disasterStatusController");
const { createDispatchController } = require("../controllers/dispatchController");

function schema(name) {
    return readFileSync(join(__dirname,"../database",name),"utf8")
        .replaceAll("INT NOT NULL AUTO_INCREMENT PRIMARY KEY","INTEGER PRIMARY KEY AUTOINCREMENT")
        .replaceAll(" ENGINE=InnoDB DEFAULT CHARSET=utf8mb4","")
        .replace(/ON DUPLICATE KEY UPDATE [^;]+;/g,"ON CONFLICT DO NOTHING;")
        .replace("CREATE OR REPLACE VIEW dmeas_dispatch_queue","CREATE VIEW dmeas_dispatch_queue");
}
const officer={user_id:2,role:"authority"};
const admin={user_id:3,role:"admin"};
const reporter={user_id:1,role:"civilian"};
const recipient={user_id:4,role:"civilian"};
const stranger={user_id:5,role:"civilian"};

function fixture(t) {
    const sql = new DatabaseSync(":memory:");
    sql.exec(`
        PRAGMA foreign_keys=ON;
        CREATE TABLE roles(role_id INTEGER PRIMARY KEY,role_name TEXT UNIQUE);
        INSERT INTO roles VALUES (1,'civilian'),(2,'authority'),(3,'admin');
        CREATE TABLE users(user_id INTEGER PRIMARY KEY,role_id INTEGER,is_active INTEGER);
        INSERT INTO users VALUES (1,1,1),(2,2,1),(3,3,1),(4,1,1),(5,1,1),(6,2,0);
        CREATE TABLE disaster_categories(category_id INTEGER PRIMARY KEY,category_name TEXT);
        INSERT INTO disaster_categories VALUES (8,'Flood');
        CREATE TABLE disaster_reports(report_id INTEGER PRIMARY KEY,user_id INT,category_id INTEGER DEFAULT 8,
            title TEXT DEFAULT 'Fictional exercise',severity TEXT DEFAULT 'high',location TEXT DEFAULT 'Demo',
            status TEXT, created_at TEXT DEFAULT '2025-01-01 00:00:00', verified_at TEXT);
        INSERT INTO disaster_reports(report_id,user_id,status,verified_at) VALUES
            (10,1,'verified','2025-01-01 01:00:00'), (11,1,'pending',NULL),
            (12,1,'rejected',NULL), (13,4,'verified','2025-01-01 02:00:00'),
            (14,1,'in_progress','2025-01-01 01:00:00'), (15,1,'resolved','2025-01-01 01:00:00');
        CREATE TABLE disaster_verification_history(report_id INT, decision TEXT, reviewed_at TEXT, remarks TEXT);
        INSERT INTO disaster_verification_history VALUES
            (10,'verified','2025-01-01 01:00:00','Private review'),
            (12,'rejected','2025-01-01 02:00:00','Private reason');
        CREATE TABLE emergency_alerts(alert_id INTEGER PRIMARY KEY,report_id INT,expires_at TEXT,cancelled_at TEXT);
        INSERT INTO emergency_alerts VALUES (30,10,'2025-01-01 03:00:00',NULL);
        CREATE TABLE notifications(notification_id INTEGER PRIMARY KEY,user_id INT,alert_id INT);
        INSERT INTO notifications VALUES (51,4,30);
    `);
    sql.exec(schema("dispatch.sql"));
    sql.exec(schema("disaster_status.sql"));
    sql.exec(`INSERT INTO response_teams(team_id,department_code,team_name,is_active) VALUES
        (1,'DMC','DMC Demo 1',1),(2,'FIRE','Fire Demo 1',1);`);
    let open=0;
    const execute=async (query,values=[])=>{
        const stmt=sql.prepare(query.replace(/\s+FOR UPDATE\s*$/i,""));
        if (/^\s*SELECT/i.test(query)) return [stmt.all(...values)];
        const result=stmt.run(...values);
        return [{affectedRows:result.changes, insertId:result.lastInsertRowid}];
    };
    const pool={execute,async getConnection(){
        open++;
        return {
            execute,async beginTransaction(){sql.exec("BEGIN");},
            async commit(){sql.exec("COMMIT");},async rollback(){sql.exec("ROLLBACK");},
            release(){open--;},destroy(){open--;}
        };
    }};
    t.after(()=>{
        assert.equal(sql.isTransaction,false);
        assert.equal(open,0);
        sql.close();
    });
    const api=createStatusController(pool);
    const dispatch=createDispatchController(pool);
    async function call(fn,{user=officer,id="10",body,query={}}={}) {
        const headers={};
        const res={set(k,v){headers[k]=v;return this;},status(c){this.code=c;return this;},
            json(data){return {code:this.code,...data};}};
        const result=await fn({user,body,query,params:{report_id:id,dispatch_id:id}},res);
        assert.equal(headers["Cache-Control"],"no-store");
        assert.equal(result.success,result.code===200 || result.code===201);
        return result;
    }
    const send=(stage,options={})=>call(api.publish,{
        body:{stage,public_message:"  Fictional exercise update.  "},...options});
    const detail=(user=reporter,id="10")=>call(api.timeline,{user,id});
    const assign=()=>call(dispatch.assign,{body:{report_id:10,team_id:1,notes:"Private dispatch"}});
    const move=(status,extra={})=>call(dispatch.changeStatus,{id:"1",body:{status,...extra}});
    return {sql,call,api,dispatch,send,detail,assign,move};
}
for (const name of ["list","timeline","publish"]) {
    test(name+" requires login",async t=>{
        const {call,api}=fixture(t);
        assert.equal((await call(api[name],{user:null})).code,401);
    });
}
for(const [label,user] of [
    ["Civilian",reporter],["Administrator",admin],["Inactive officer",{user_id:6,role:"authority"}],
    ["Officer with an old role",{user_id:3,role:"authority"}]
]) {
    test(label+" cannot publish",async t=>{
        const {send}=fixture(t);
        assert.equal((await send("under_control",{user})).code,403);
    });
}
test("Civilians see only owned and previously notified reports",async t=>{
    const {call,api}=fixture(t);
    const ids=async user=>(await call(api.list,{user})).reports.map(r=>r.report_id);
    assert.deepEqual(await ids(reporter),[15,14,12,11,10]);
    assert.deepEqual(await ids(recipient),[13,10]);
    assert.deepEqual(await ids(stranger),[]);
    assert.equal((await ids(admin)).length,6);
    assert.equal((await ids(officer)).length,6);
});
test("Missing and unrelated reports both return 404",async t=>{
    const {detail}=fixture(t);
    assert.equal((await detail(stranger)).code,404);
    assert.deepEqual(await detail(stranger),await detail(stranger,"999"));
});
test("A query cannot choose another person's ID",async t=>{
    const {api,call}=fixture(t);
    assert.equal((await call(api.list,{user:stranger,query:{user_id:"1"}})).code,400);
});
test("Report IDs must be valid integers",async t=>{
    const {detail,send}=fixture(t);
    for (const id of ["0","-2","4x","1.5","2147483648"]) {
        assert.equal((await detail(reporter,id)).code,400);
        assert.equal((await send("under_control",{id})).code,400);
    }
});
test("Initial and rejected reports show their real events without staff remarks",async t=>{
    const {detail}=fixture(t);
    assert.deepEqual((await detail(reporter,"11")).timeline.map(r=>r.stage),["reported"]);
    const rejected=await detail(reporter,"12");
    assert.deepEqual(rejected.timeline.map(r=>r.stage),["reported","rejected"]);
    assert.ok(!JSON.stringify(rejected).includes("Private"));
    assert.equal((await detail(reporter,"15")).report.current_stage,"resolved");
});
test("A saved verification timestamp is used once when history is missing",async t=>{
    const {detail}=fixture(t);
    for(const response of [await detail(),await detail(recipient,"13")])
        assert.deepEqual(response.timeline.map(r=>r.stage),["reported","verified"]);
});
test("Pending, rejected or resolved reports reject new updates",async t=>{
    const {send}=fixture(t);
    for(const id of ["11","12","15"]) assert.equal((await send("under_control",{id})).code,409);
    assert.equal((await send("under_control",{id:"999"})).code,404);
});
test("Only verified in-progress reports accept updates",async t=>{
    const {send,sql}=fixture(t);
    sql.exec("UPDATE disaster_reports SET verified_at=NULL WHERE report_id=14");
    assert.equal((await send("under_control",{id:"14"})).code,409);
    sql.exec("UPDATE disaster_reports SET verified_at=CURRENT_TIMESTAMP WHERE report_id=14");
    assert.equal((await send("under_control",{id:"14"})).code,200);
});
test("Unknown and internal stages are blocked",async t=>{
    const {send}=fixture(t);
    for (const s of ["start","verified","dispatched","team_completed","constructor","__proto__",null,1])
        assert.equal((await send(s)).code,400);
});
test("Missing, blank and excessively long messages and forged fields are rejected",async t=>{
    const {call,api}=fixture(t);
    for (const value of [undefined,"   ",false,"A".repeat(501)])
        assert.equal((await call(api.publish,{body:{stage:"under_control",public_message:value}})).code,400);
    assert.equal((await call(api.publish,{body:{stage:"under_control",public_message:"Test",updated_by:1}})).code,400);
});
test("Public timeline shows the trimmed update but hides reviewer, author and dispatch details",async t=>{
    const {send,detail,sql,assign}=fixture(t);
    await send("under_investigation");
    await assign();
    const record=await detail(recipient);
    assert.equal(record.report.current_stage,"response_dispatched");
    assert.ok(record.timeline.some(r=>r.public_message==="Fictional exercise update."));
    assert.ok(!/Private|updated_by|user_id|team_id|remarks/.test(JSON.stringify(record)));
    assert.equal(sql.prepare("SELECT updated_by FROM disaster_status_history").get().updated_by,2);
});
test("Evacuation and investigation are optional. Control is required before resolution",async t=>{
    const {send,detail}=fixture(t);
    assert.equal((await send("resolved")).code,409);
    assert.equal((await send("under_control")).report_status,"verified");
    assert.equal((await send("resolved")).report_status,"resolved");
    assert.equal((await detail()).report.current_stage,"resolved");
});
test("Full incident progression prevents duplicate, backward and post-closure edits",async t=>{
    const {send,detail}=fixture(t);
    for(const stage of ["under_investigation","area_evacuated","under_control","resolved"]) {
        assert.equal((await send(stage)).code,200);
        assert.equal((await detail()).report.current_stage,stage);
        assert.equal((await send(stage)).code,409);
        assert.equal((await send("under_investigation")).code,409);
    }
    const entries=(await detail()).timeline;
    assert.deepEqual(entries.map(e=>e.stage),["reported","verified","under_investigation","area_evacuated","under_control","resolved"]);
    assert.ok(entries.every((e,i)=>i===0 || e.at>=entries[i-1].at));
});
test("An active alert blocks closure until cancelled, preserving the alert record",async t=>{
    const {sql,send}=fixture(t);
    sql.exec("INSERT INTO emergency_alerts VALUES (31,10,datetime('now','+1 hour'),NULL)");
    await send("under_control");
    assert.equal((await send("resolved")).code,409);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM disaster_status_history").get().n,1);
    sql.exec("UPDATE emergency_alerts SET cancelled_at=CURRENT_TIMESTAMP WHERE alert_id=31");
    assert.equal((await send("resolved")).code,200);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM emergency_alerts").get().n,2);
});
test("Step 62 milestones appear automatically and completion alone never resolves a report",async t=>{
    const {assign,move,detail,send,call,dispatch}=fixture(t);
    assert.equal((await assign()).code,201);
    for(const [s,label] of [["en_route","team_en_route"],["on_scene","team_on_scene"],["completed","team_completed"]]) {
        assert.equal((await move(s)).code,200);
        assert.equal((await detail()).report.current_stage,label);
    }
    const before=await detail();
    assert.equal(before.report.report_status,"verified");
    assert.deepEqual(before.timeline.map(e=>e.stage),["reported","verified","response_dispatched","team_en_route","team_on_scene","team_completed"]);
    await send("under_control");
    await send("resolved");
    assert.equal((await detail()).report.current_stage,"resolved");
    assert.ok(!(await call(dispatch.queue)).reports.some(r=>r.report_id===10));
    assert.equal((await assign()).code,409);
});
test("Live dispatch blocks resolution. Cancellation frees the incident and keeps history",async t=>{
    const {assign,move,detail,send}=fixture(t);
    await assign();
    await send("under_control");
    assert.equal((await send("resolved")).code,409);
    await move("cancelled",{cancellation_reason:"Private reason"});
    assert.equal((await send("resolved")).code,200);
    const result=await detail();
    assert.ok(result.timeline.some(r=>r.stage==="dispatch_cancelled"));
    assert.ok(!JSON.stringify(result).includes("Private"));
});
test("Closure failure rolls back the history entry as well as the report change",async t=>{
    const {send,sql}=fixture(t);
    await send("under_control");
    t.mock.method(console,"error",()=>{});
    sql.exec(`CREATE TRIGGER fail_close BEFORE UPDATE OF status ON disaster_reports
        BEGIN SELECT RAISE(ABORT,'private SQL details'); END;`);
    const result=await send("resolved");
    assert.equal(result.code,500);
    assert.ok(!JSON.stringify(result).includes("private"));
    assert.equal(sql.prepare("SELECT status FROM disaster_reports WHERE report_id=10").get().status,"verified");
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM disaster_status_history").get().n,1);
});
