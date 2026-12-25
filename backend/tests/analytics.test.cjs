// Node 24+. Use the same renamed SQL files as the local coursework project.
// No local server, real credentials, user data or XAMPP connection is needed.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {DatabaseSync} = require("node:sqlite");
const {join} = require("node:path");
const {readFileSync} = require("node:fs");
const {createAnalyticsController} = require("../controllers/analyticsController");

function ddl(file) {
    return readFileSync(join(__dirname,"../database",file),"utf8")
        .replaceAll("INT NOT NULL AUTO_INCREMENT PRIMARY KEY","INTEGER PRIMARY KEY AUTOINCREMENT")
        .replaceAll(" ENGINE=InnoDB DEFAULT CHARSET=utf8mb4","")
        .replace(" ON UPDATE CURRENT_TIMESTAMP","")
        .replace(/ON DUPLICATE KEY UPDATE [^;]+;/g,"ON CONFLICT DO NOTHING;")
        .replace("CREATE OR REPLACE VIEW dmeas_dispatch_queue","CREATE VIEW dmeas_dispatch_queue");
}
const admin={user_id:3, role:"admin"};
const authority={user_id:2,role:"authority"};
const civilian={user_id:1,role:"civilian"};
const endpoints=["summary","trends","locations","responseTimes","resources","exportCsv"];

function fixture(t) {
    const sql = new DatabaseSync(":memory:");
    sql.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE roles(role_id INTEGER PRIMARY KEY,role_name TEXT UNIQUE);
      INSERT INTO roles VALUES (1,'civilian'),(2,'authority'),(3,'admin');
      CREATE TABLE users(user_id INTEGER PRIMARY KEY,role_id INTEGER,is_active INTEGER,email TEXT);
      INSERT INTO users VALUES (1,1,1,'private@example.com'),(2,2,1,NULL),(3,3,1,NULL),(4,3,0,NULL);
      CREATE TABLE disaster_categories(category_id INTEGER PRIMARY KEY,category_name TEXT);
      INSERT INTO disaster_categories VALUES (1,'Flood'),(2,'Fire'),(3,'Medical');
      CREATE TABLE disaster_reports(report_id INTEGER PRIMARY KEY,category_id INTEGER,
          title TEXT DEFAULT 'Private label',severity TEXT,location TEXT,status TEXT,created_at TEXT);
      INSERT INTO disaster_reports(report_id,category_id,severity,location,status,created_at) VALUES
          (1,1,'high','Negombo','verified','2026-01-01 08:00:00'),
          (2,2,'critical',' Negombo ','resolved','2026-01-31 23:59:59.500'),
          (3,3,'medium','Colombo','pending','2026-02-01 00:00:00'),
          (4,NULL,'critical','  ','rejected','2026-02-02 11:00:00'),
          (5,1,'high','Colombo','in_progress','2026-02-03 10:00:00'),
          (6,1,'low','Colombo','verified','2026-02-03 11:00:00');
    `);
    sql.exec(ddl("dispatch.sql"));
    sql.exec(ddl("shelters.sql"));
    sql.exec(`
      INSERT INTO response_teams(team_id,department_code,team_name,is_active) VALUES
          (1,'DMC','DMC Demo 1',1),(2,'FIRE','Fire Demo 1',1),(3,'POLICE','Police Demo 1',1),
          (4,'MEDICAL','Medical Demo 1',1),(5,'LOCAL','Local Demo 1',1);  
      UPDATE response_teams SET is_active=0 WHERE department_code='LOCAL';
      INSERT INTO shelters(shelter_name,address,latitude,longitude,capacity,occupied,is_open,
          evacuation_info,created_by,updated_by) VALUES
          ('A','Fictional 1',7,79,100,20,1,'Demo',2,2),
          ('B','Fictional 2',7,79,20,20,1,'Demo',2,2),
          ('C','Fictional 3',7,79,80,70,0,'Demo',2,2);
      INSERT INTO incident_dispatches (report_id,team_id,status,dispatched_by,updated_by,
          dispatched_at,on_scene_at) VALUES
          (1,1,'cancelled',2,2,'2026-01-01 08:01:00','2026-01-01 08:02:00'),
          (1,1,'completed',2,2,'2026-01-01 08:10:00','2026-01-01 08:30:00'),
          (2,2,'completed',2,2,'2026-02-01 00:04:59.500','2026-02-01 00:09:59.500'),
          (5,1,'on_scene',2,2,'2026-02-03 10:00:00','2026-02-03 10:05:00'),
          (6,4,'en_route',2,2,'2026-02-03 11:03:00',NULL);
    `);
    // Adapt TIMESTAMPDIFF(SECOND,...) and mysql2's result shape for SQLite.
    sql.function("TIMESTAMPDIFF", (unit, start, end) => {
        assert.equal(unit,"SECOND");
        const epoch = input => Date.parse(input.replace(" ","T")+"Z");
        return Math.trunc((epoch(end)-epoch(start))/1000);
    });
    let connections=0;
    const pool={async getConnection(){
        connections++;
        return {
            async beginTransaction(){sql.exec("BEGIN");},
            async execute(query,args=[]){
                assert.match(query,/^\s*SELECT\b/i);
                const stmt=sql.prepare(query.replaceAll("TIMESTAMPDIFF(SECOND,","TIMESTAMPDIFF('SECOND',"));
                return [stmt.all(...args)];
            },
            async commit(){sql.exec("COMMIT");},
            async rollback(){sql.exec("ROLLBACK");},
            release(){connections--;},destroy(){connections--;}
        };
    }};
    t.after(()=>{
        assert.equal(sql.isTransaction,false);
        assert.equal(connections,0);
        sql.close();
    });
    const api=createAnalyticsController(pool);
    async function run(name,query={},user=authority) {
        const headers={};
        const res={
            set(key,value){headers[key]=value;return this;},
            status(code){this.code=code;return this;},
            json(data){return {code:this.code,...data};},
            send(body){return {code:this.code,body,headers};}
        };
        const result=await api[name]({query,user},res);
        assert.equal(headers["Cache-Control"],"no-store");
        return result;
    }
    return {sql,run};
}

for(const name of endpoints) {
    test(name+" requires a login and blocks civilians",async t=>{
        const {run}=fixture(t);
        assert.equal((await run(name,{},null)).code,401);
        assert.equal((await run(name,{},civilian)).code,403);
    });
    test(name+" permits current authority and admin accounts",async t=>{
        const {run}=fixture(t);
        for(const user of [authority,admin]) assert.equal((await run(name,{},user)).code,200);
    });
}
test("Inactive, missing and stale-role accounts cannot access data",async t=>{
    const {run}=fixture(t);
    for(const user_id of [4,99,1]) assert.equal((await run("summary",{},{user_id,role:"admin"})).code,403);
});
test("Reports are counted once despite cancellations and replacements",async t=>{
    const {run}=fixture(t);
    const a=await run("summary");
    assert.equal(a.total_reports,6);
    assert.equal(a.confirmed_reports,4);
    assert.deepEqual(a.by_status,{pending:1,verified:2,rejected:1,in_progress:1,resolved:1});
    assert.deepEqual(a.by_severity,{low:1,medium:1,high:2,critical:2});
    assert.deepEqual(a.by_category[0],{category:"Flood",reports:3});
    assert.ok(a.by_category.some(x=>x.category==="Uncategorised" && x.reports===1));
});
test("Date range includes both boundary days, including fractional seconds",async t=>{
    const {run}=fixture(t);
    assert.equal((await run("summary",{from:"2026-01-31",to:"2026-02-01"})).total_reports,2);
    assert.equal((await run("summary",{to:"2026-01-31"})).total_reports,2);
    assert.equal((await run("summary",{from:"2026-02-01"})).total_reports,4);
    assert.equal((await run("summary",{from:"2026-02-03",to:"2026-02-03"})).total_reports,2);
});
test("Impossible dates, query arrays, unknown filters and reversed periods return 400",async t=>{
    const {run}=fixture(t);
    for(const q of [{from:"2026-02-29"},{to:"2026-13-01"},{from:["2026-01-01"]},{to:""},
        {from:"01/01/2026"},{to:"2026-01-01",from:"2026-01-02"},{user_id:"1"}])
        assert.equal((await run("summary",q)).code,400);
    assert.equal((await run("summary",{from:"2024-02-29"})).code,200);
});
test("An empty range keeps zero counts and no invented categories",async t=>{
    const {run}=fixture(t);
    const report=await run("summary",{to:"2020-12-31"});
    assert.equal(report.total_reports,0);
    assert.equal(report.by_status.pending,0);
    assert.equal(report.by_severity.critical,0);
    assert.deepEqual(report.by_category,[]);
});
test("Monthly counts use report month and current status",async t=>{
    const {run}=fixture(t);
    assert.deepEqual((await run("trends")).months,[
        {month:"2026-01",reports:2,confirmed:2,resolved:1},
        {month:"2026-02",reports:4,confirmed:2,resolved:0}
    ]);
});
test("Location groups trim labels and separate confirmed critical cases",async t=>{
    const {run}=fixture(t);
    const locations=(await run("locations")).locations;
    assert.deepEqual(locations[0],{location:"Colombo",reports:3,confirmed:2,critical_confirmed:0});
    assert.deepEqual(locations[1],{location:"Negombo",reports:2,confirmed:2,critical_confirmed:1});
    assert.deepEqual(locations[2],{location:"Unspecified",reports:1,confirmed:0,critical_confirmed:0});
});
test("Response averages are weighted by arrival, ignoring cancelled and unfinished trips",async t=>{
    const {run}=fixture(t);
    const data=await run("responseTimes");
    assert.equal(data.arrivals,3);
    assert.equal(data.avg_report_to_dispatch_minutes,5);
    assert.equal(data.avg_dispatch_to_arrival_minutes,10);
    assert.equal(data.avg_report_to_arrival_minutes,15);
    assert.equal(data.by_department[0].avg_report_to_arrival_minutes,17.5);
    assert.equal(data.by_department[1].avg_report_to_arrival_minutes,10);
});
test("Cross-midnight response belongs to the original report date",async t=>{
    const {run}=fixture(t);
    const jan=await run("responseTimes",{to:"2026-01-31"});
    assert.equal(jan.arrivals,2);
    assert.equal(jan.avg_report_to_arrival_minutes,20);
});
test("No arrival data returns null while genuine zero minutes stays zero",async t=>{
    const {run,sql}=fixture(t);
    const none=await run("responseTimes",{to:"2020-01-01"});
    assert.equal(none.arrivals,0);
    assert.equal(none.avg_report_to_arrival_minutes,null);
    assert.deepEqual(none.by_department,[]);
    sql.exec("UPDATE incident_dispatches SET on_scene_at=dispatched_at WHERE report_id=5");
    const actual=await run("responseTimes",{from:"2026-02-03"});
    assert.equal(actual.avg_report_to_arrival_minutes,0);
});
test("Invalid time sequences are excluded",async t=>{
    const {sql,run}=fixture(t);
    sql.exec("UPDATE incident_dispatches SET on_scene_at='2026-01-01 07:00:00' WHERE report_id=1");
    sql.exec("UPDATE incident_dispatches SET dispatched_at='2025-12-25 12:00:00' WHERE report_id=2");
    assert.equal((await run("responseTimes")).arrivals,1);
});
test("Teams count only live assignments and exclude inactive units from utilisation",async t=>{
    const {run}=fixture(t);
    const {teams}=await run("resources");
    assert.deepEqual([teams.total,teams.active,teams.busy,teams.available,teams.inactive],[5,4,2,2,1]);
    assert.equal(teams.utilisation_percent,50);
    assert.equal(teams.by_department.find(d=>d.department_code==="LOCAL").utilisation_percent,null);
});
test("Only open shelter capacity and occupancy contribute to availability",async t=>{
    const {run}=fixture(t);
    assert.deepEqual((await run("resources")).shelters,{
        total:3,open:2,closed:1,open_capacity:120,open_occupied:40,available_spaces:80,occupancy_percent:33.33
    });
});
test("Resource snapshot rejects filters and handles zero open capacity",async t=>{
    const {run,sql}=fixture(t);
    assert.equal((await run("resources",{from:"2026-01-01"})).code,400);
    sql.exec("UPDATE shelters SET is_open=0");
    const {shelters}=await run("resources");
    assert.equal(shelters.occupancy_percent,null);
    assert.equal(shelters.available_spaces,0);
});
test("CSV export keeps aggregate numbers and omits personal and location details",async t=>{
    const {run}=fixture(t);
    const csv=await run("exportCsv",{to:"2026-01-31"});
    assert.match(csv.headers["Content-Type"],/^text\/csv/);
    assert.match(csv.headers["Content-Disposition"],/DMEAS_Report.csv/);
    assert.ok(csv.body.includes('"2026-01","Fire","critical","resolved","1"'));
    assert.ok(!/2026-02|Negombo|private@example|Private label/i.test(csv.body));
    assert.equal(csv.body.trim().split("\r\n").length,3);
});
test("Empty export keeps a header and guards formula-like category labels",async t=>{
    const {run,sql}=fixture(t);
    const empty=await run("exportCsv",{to:"2020-01-01"});
    assert.equal(empty.body.trim().split("\r\n").length,1);
    sql.prepare("UPDATE disaster_categories SET category_name = ? WHERE category_id = 1").run('=unsafe,"x"');
    assert.ok((await run("exportCsv")).body.includes(`"'=unsafe,""x"""`));
});
test("Database failure releases connection and hides SQL details",async t=>{
    const {run,sql}=fixture(t);
    t.mock.method(console,"error",()=>{});
    sql.exec("DROP TABLE shelters");
    const result=await run("resources");
    assert.equal(result.code,500);
    assert.ok(!/sqlite|no such table|SELECT/i.test(result.message));
});
