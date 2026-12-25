// Offline controller tests using an isolated SQLite fixture, Node 24 or newer.
// Adapt the MySQL schema syntax and result shape, keeping the actual routing view.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createDispatchController } = require("../controllers/dispatchController");
const ddl = readFileSync(join(__dirname, "../database/dispatch.sql"), "utf8")
    .replaceAll("INT NOT NULL AUTO_INCREMENT PRIMARY KEY","INTEGER PRIMARY KEY AUTOINCREMENT")
    .replaceAll(" ENGINE=InnoDB DEFAULT CHARSET=utf8mb4","")
    .replace(/ON DUPLICATE KEY UPDATE [^;]+;/g,"ON CONFLICT DO NOTHING;")
    .replace("CREATE OR REPLACE VIEW dmeas_dispatch_queue",
        "DROP VIEW IF EXISTS dmeas_dispatch_queue; CREATE VIEW dmeas_dispatch_queue");

const officer = {user_id:2,role:"authority"};
const colleague = {user_id:4,role:"authority"};
const admin = {user_id:3,role:"admin"};
const civilian = {user_id:1,role:"civilian"};

function fixture(t) {
    const sql = new DatabaseSync(":memory:");
    sql.exec(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE roles(role_id INTEGER PRIMARY KEY,role_name TEXT UNIQUE);
        INSERT INTO roles VALUES (1,'civilian'),(2,'authority'),(3,'admin');
        CREATE TABLE users(user_id INTEGER PRIMARY KEY,role_id INTEGER,is_active INTEGER);
        INSERT INTO users VALUES (1,1,1),(2,2,1),(3,3,1),(4,2,1),(5,2,0);
        CREATE TABLE disaster_categories(category_id INTEGER PRIMARY KEY,category_name TEXT);
        INSERT INTO disaster_categories VALUES
            (9,'Flood'), (22,'Forest FIRE'), (17,'Road Accident'), (7,'Medical emergency'),
            (11,'Infrastructure damage'), (20,'Other'), (33,'Industrial accident'), (44,'Storm');
        CREATE TABLE disaster_reports(report_id INTEGER PRIMARY KEY,category_id INTEGER,
            title TEXT, severity TEXT, location TEXT, status TEXT);
        INSERT INTO disaster_reports VALUES
            (10,9,'Exercise A','high','A','verified'), (11,22,'Exercise B','critical','B','verified'),
            (12,17,'Exercise C','medium','C','pending'), (13,7,'Exercise D','high','D','verified'),
            (14,11,'Exercise E','low','E','verified'), (15,20,'Exercise F','low','F','verified'),
            (16,33,'Exercise G','low','G','verified'), (17,9,'Exercise H','low','H','rejected'),
            (18,9,'Exercise I','low','I','resolved'), (19,44,'Exercise J','medium','J','verified');
    `);
    sql.exec(ddl);
    sql.exec(`
        INSERT INTO response_teams(department_code,team_name,is_active) VALUES
            ('DMC','DMC Demo 1',1),('FIRE','Fire Demo 1',1),('POLICE','Police Demo 1',1),
            ('MEDICAL','Medical Demo 1',1),('LOCAL','Local Demo 1',1);
    `);
    let open = 0;
    const execute = async (query,params=[]) => {
        const cleaned = query.replace(/\s+FOR UPDATE\s*$/i,"");
        const s = sql.prepare(cleaned);
        if (/^\s*SELECT/i.test(cleaned)) return [s.all(...params)];
        try {
            const r = s.run(...params);
            return [{affectedRows:r.changes, insertId:r.lastInsertRowid}];
        } catch (err) {
            if (/UNIQUE constraint failed/.test(err.message)) err.code="ER_DUP_ENTRY";
            throw err;
        }
    };
    const pool = {
        execute,
        async getConnection() {
            open++;
            return {
                execute,
                async beginTransaction() { sql.exec("BEGIN"); },
                async commit() { sql.exec("COMMIT"); },
                async rollback() { sql.exec("ROLLBACK"); },
                release() { open--; },
                destroy() { open--; }
            };
        }
    };
    t.after(() => {
        assert.equal(sql.isTransaction,false);
        assert.equal(open,0);
        sql.close();
    });
    const api = createDispatchController(pool);
    async function run(action,{user=officer, body, query={}, id="1"}={}) {
        const headers = {};
        const res = {
            set(k,v) {headers[k]=v; return this;},
            status(code) {this.code=code; return this;},
            json(data) {return {code:this.code,...data};}
        };
        const result = await api[action]({user,body,query,params:{team_id:id,dispatch_id:id}},res);
        assert.equal(headers["Cache-Control"],"no-store");
        assert.equal(result.success, result.code < 300);
        return result;
    }
    const teamId = code => sql.prepare("SELECT team_id FROM response_teams WHERE department_code=? ORDER BY team_id").get(code).team_id;
    const assign = (report_id=10,team_id=teamId("DMC")) => run("assign",{body:{report_id,team_id,notes:"  Simulation only  "}});
    const move = (status, extra={}, id="1") => run("changeStatus",{body:{status,...extra},id,user:colleague});
    const team = async code => (await run("teams",{query:{department:code}})).teams[0];
    return {sql,run,teamId,assign,move,team};
}

for (const action of ["departments","queue","teams","assignments","createTeam","setTeamActive","assign","changeStatus"]) {
    test(action + " requires authentication and blocks civilians", async t => {
        const {run}=fixture(t);
        assert.equal((await run(action,{user:null})).code,401);
        assert.equal((await run(action,{user:civilian})).code,403);
    });
}
for (const action of ["createTeam","setTeamActive","assign","changeStatus"]) {
    test("Admin cannot use " + action, async t => {
        assert.equal((await fixture(t).run(action,{user:admin})).code,403);
    });
}
test("Admin can monitor all four lists",async t=>{
    const {run}=fixture(t);
    for (const action of ["departments","queue","teams","assignments"])
        assert.equal((await run(action,{user:admin})).code,200);
});
test("Inactive account and stale authority role are denied",async t=>{
    const {run}=fixture(t);
    for(const user_id of [5,3,999])
        assert.equal((await run("assign",{user:{user_id,role:"authority"}})).code,403);
});
test("Reimport does not duplicate departments or teams or erase assignments",async t=>{
    const {sql,run,assign}=fixture(t);
    await assign();
    sql.exec(ddl);
    assert.equal((await run("departments")).departments.length,5);
    assert.equal((await run("teams")).teams.length,5);
    assert.equal((await run("assignments")).assignments.length,1);
});
for(const [report_id,code] of [[10,"DMC"],[11,"FIRE"],[12,"POLICE"],[13,"MEDICAL"],[14,"LOCAL"],[15,"DMC"],[16,"FIRE"]]) {
    test("Report " + report_id + " reaches " + code + " using the category name", async t=>{
        const records=(await fixture(t).run("queue")).reports;
        assert.equal(records.find(r=>r.report_id===report_id).department_code,code);
    });
}
test("A new pending report is automatically visible, then becomes eligible upon verification",async t=>{
    const {sql,run}=fixture(t);
    sql.exec("INSERT INTO disaster_reports VALUES (30,22,'New test','high','A','pending')");
    const row=async()=>(await run("queue",{query:{department:"fire"}})).reports.find(r=>r.report_id===30);
    assert.equal((await row()).can_dispatch,false);
    sql.exec("UPDATE disaster_reports SET status='verified' WHERE report_id=30");
    assert.equal((await row()).can_dispatch,true);
});
test("Critical appears first and rejected or closed reports are excluded",async t=>{
    const reports=(await fixture(t).run("queue")).reports;
    assert.equal(reports[0].report_id,11);
    assert.ok(!reports.some(r=>[17,18].includes(r.report_id)));
});
test("Query filters are validated",async t=>{
    const {run}=fixture(t);
    for(const action of ["queue","teams"]) {
        assert.equal((await run(action,{query:{department:"unknown"}})).code,400);
        assert.equal((await run(action,{query:{department:["FIRE"]}})).code,400);
        assert.equal((await run(action,{query:{user_id:"2"}})).code,400);
    }
    assert.equal((await run("assignments",{query:{report_id:"0"}})).code,400);
});
test("Authority can register a team and duplicate names are rejected",async t=>{
    const {run,sql}=fixture(t);
    const body={department_code:"fire",team_name:"  Demo B  "};
    const row=await run("createTeam",{body});
    assert.equal(row.code,201);
    assert.equal(row.team_name,"Demo B");
    assert.equal(row.department_code,"FIRE");
    assert.equal(sql.prepare("SELECT created_by FROM response_teams WHERE team_id=?").get(row.team_id).created_by,2);
    assert.equal((await run("createTeam",{body})).code,409);
});
test("Team name, department and activity flag are checked",async t=>{
    const {run}=fixture(t);
    for(const body of [{team_name:" ",department_code:"FIRE"},{team_name:"x",department_code:"invalid"},
        {team_name:"x".repeat(101),department_code:"DMC"},{created_by:5}])
        assert.equal((await run("createTeam",{body})).code,400);
    assert.equal((await run("setTeamActive",{body:{is_active:"false"}})).code,400);
    assert.equal((await run("setTeamActive",{id:"999",body:{is_active:false}})).code,404);
});
test("An inactive team is blocked and can be reactivated",async t=>{
    const {run,teamId,team,assign}=fixture(t);
    const id=String(teamId("DMC"));
    assert.equal((await run("setTeamActive",{id,body:{is_active:false}})).code,200);
    assert.equal((await team("DMC")).availability,"inactive");
    assert.equal((await assign()).code,409);
    await run("setTeamActive",{id,body:{is_active:true}});
    assert.equal((await assign()).code,201);
});
test("Missing reports or teams return 404",async t=>{
    const {assign}=fixture(t);
    assert.equal((await assign(999)).code,404);
    assert.equal((await assign(10,999)).code,404);
});
test("Reject malformed IDs, forged user fields and excessive notes",async t=>{
    const {run,teamId}=fixture(t);
    const valid={report_id:10,team_id:teamId("DMC")};
    for(const changes of [{report_id:"10"},{team_id:-1},{team_id:1.5},{report_id:2147483648},
        {dispatched_by:3},{notes:"x".repeat(501)}])
        assert.equal((await run("assign",{body:{...valid,...changes}})).code,400);
});
test("Pending, rejected and resolved reports cannot be dispatched",async t=>{
    const {assign}=fixture(t);
    for(const id of [12,17,18]) assert.equal((await assign(id)).code,409);
});
test("No cross-department dispatch",async t=>{
    const {assign,teamId,run}=fixture(t);
    assert.equal((await assign(10,teamId("FIRE"))).code,409);
    assert.equal((await run("assignments")).assignments.length,0);
});
test("Dispatch connects a verified report to the right team and hides the ready action",async t=>{
    const {assign,run,team}=fixture(t);
    const result=await assign();
    assert.equal(result.code,201);
    assert.equal(result.status,"dispatched");
    assert.equal((await team("DMC")).availability,"busy");
    const row=(await run("queue")).reports.find(r=>r.report_id===10);
    assert.equal(row.can_dispatch,false);
    assert.equal(row.dispatch_id,result.dispatch_id);
    const [record]=(await run("assignments",{query:{report_id:"10"}})).assignments;
    assert.equal(record.dispatched_by,2);
    assert.equal(record.notes,"Simulation only");
    assert.ok(record.dispatched_at);
});
test("Busy team cannot be reassigned or disabled",async t=>{
    const {assign,run,teamId}=fixture(t);
    await assign();
    assert.equal((await assign(19)).code,409);
    assert.equal((await run("setTeamActive",{id:String(teamId("DMC")),body:{is_active:false}})).code,409);
});
test("Second team cannot take an already assigned report",async t=>{
    const {assign,run}=fixture(t);
    const second=await run("createTeam",{body:{department_code:"DMC",team_name:"Demo Two"}});
    await assign();
    assert.equal((await assign(10,second.team_id)).code,409);
});
test("Database unique keys guard both reservation slots",async t=>{
    const {sql,assign,teamId}=fixture(t);
    await assign();
    const insert=sql.prepare("INSERT INTO incident_dispatches(report_id,team_id,dispatched_by,updated_by) VALUES (?,?,2,2)");
    assert.throws(()=>insert.run(19,teamId("DMC")),/UNIQUE/);
    assert.throws(()=>insert.run(10,teamId("FIRE")),/UNIQUE/);
});
test("Only valid state names, IDs and transition order are accepted",async t=>{
    const {assign,move}=fixture(t);
    await assign();
    for(const s of ["flying","constructor","__proto__",1]) assert.equal((await move(s)).code,400);
    assert.equal((await move("en_route",{},"0")).code,400);
    assert.equal((await move("en_route",{},"999")).code,404);
    assert.equal((await move("on_scene")).code,409);
    assert.equal((await move("completed")).code,409);
    assert.equal((await move("en_route",{cancellation_reason:"Wrong field"})).code,400);
});
test("Completion records timestamps, protects history and frees the team",async t=>{
    const {assign,move,run,team}=fixture(t);
    await assign();
    for(const s of ["en_route","on_scene","completed"]) assert.equal((await move(s)).code,200);
    const [row]=(await run("assignments")).assignments;
    assert.ok(row.en_route_at && row.on_scene_at && row.completed_at);
    assert.equal(row.updated_by,4);
    assert.equal(row.status,"completed");
    assert.equal((await move("cancelled",{cancellation_reason:"Retry"})).code,409);
    assert.equal((await team("DMC")).availability,"available");
    assert.equal((await assign()).code,409);
    assert.equal((await assign(19)).code,201);
    assert.equal((await run("assignments",{query:{report_id:"10"}})).assignments.length,1);
});
test("Cancellation requires a reason, preserves history and allows a replacement",async t=>{
    const {assign,move,team,run}=fixture(t);
    await assign();
    assert.equal((await move("cancelled")).code,400);
    assert.equal((await move("cancelled",{cancellation_reason:"   "})).code,400);
    await move("en_route");
    assert.equal((await move("cancelled",{cancellation_reason:"  Test reset  "})).code,200);
    assert.equal((await team("DMC")).availability,"available");
    assert.equal((await move("en_route")).code,409);
    assert.equal((await assign()).code,201);
    const rows=(await run("assignments",{query:{report_id:"10"}})).assignments;
    assert.equal(rows.length,2);
    assert.equal(rows[1].cancellation_reason,"Test reset");
    assert.ok(rows[1].cancelled_at);
    assert.equal(rows[0].status,"dispatched");
});
test("Database error rolls back the dispatch and releases the connection",async t=>{
    const {assign,sql,team}=fixture(t);
    t.mock.method(console,"error",()=>{});
    sql.exec(`CREATE TRIGGER simulate_error AFTER INSERT ON incident_dispatches
        BEGIN SELECT RAISE(FAIL, 'test failure'); END;`);
    const result=await assign();
    assert.equal(result.code,500);
    assert.ok(!JSON.stringify(result).includes("test failure"));
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM incident_dispatches").get().n,0);
    assert.equal((await team("DMC")).availability,"available");
});
