// Offline tests. Run from backend with Node 24+ and the original Step 59 controller.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createShelterController } = require("../controllers/shelterController");

// Use the supplied schema, adapting only MySQL-specific DDL for the private fixture.
const ddl = readFileSync(join(__dirname, "../database/shelters.sql"), "utf8")
    .replace("INT NOT NULL AUTO_INCREMENT PRIMARY KEY", "INTEGER PRIMARY KEY AUTOINCREMENT")
    .replace(" ON UPDATE CURRENT_TIMESTAMP", "")
    .replace(" ENGINE=InnoDB DEFAULT CHARSET=utf8mb4", "");

const c1 = { user_id: 1, role: "civilian" };
const c2 = { user_id: 4, role: "civilian" };
const officer = { user_id: 2, role: "authority" };
const other = { user_id: 5, role: "authority" };
const admin = { user_id: 3, role: "admin" };
const example = {
    shelter_name: "TEST Hall A", address: "Fictional site A, Negombo",
    latitude: 7.2058, longitude: 79.8737, capacity: 50, occupied: 12, is_open: true,
    evacuation_info: "Classroom simulation only. No action required."
};

function fixture(t) {
    const sql = new DatabaseSync(":memory:");
    t.after(() => sql.close());
    sql.exec(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE roles (role_id INTEGER PRIMARY KEY, role_name TEXT UNIQUE);
        INSERT INTO roles VALUES (1,'civilian'),(2,'authority'),(3,'admin');
        CREATE TABLE users (user_id INTEGER PRIMARY KEY, role_id INTEGER, is_active INTEGER);
        INSERT INTO users VALUES (1,1,1),(2,2,1),(3,3,1),(4,1,1),(5,2,1),(6,2,0),(7,1,0);
        CREATE TABLE civilian_locations (user_id INTEGER PRIMARY KEY, latitude TEXT, longitude TEXT,
            location_source TEXT, notifications_enabled INTEGER);
        INSERT INTO civilian_locations VALUES
            (1,'7.20080000','79.87370000','manual',0),(4,'6.92710000','79.86120000','gps',1);
    `);
    sql.exec(ddl);
    const db = {
        async execute(query, values = []) {
            try {
                const s = sql.prepare(query);
                if (/^\s*SELECT/i.test(query)) {
                    const rows = s.all(...values);
                    // The usual mysql2 configuration returns DECIMAL as strings.
                    for (const row of rows) {
                        if (row.latitude != null) row.latitude = String(row.latitude);
                        if (row.longitude != null) row.longitude = String(row.longitude);
                    }
                    return [rows];
                }
                const result = s.run(...values);
                return [{ affectedRows: result.changes, insertId: result.lastInsertRowid }];
            } catch (e) {
                if (e.message.includes("UNIQUE constraint failed")) e.code = "ER_DUP_ENTRY";
                throw e;
            }
        }
    };
    const handlers = createShelterController(db);
    async function run(action, user, {body, id="1", query={}} = {}) {
        const headers = {};
        const res = {
            set(name,value) { headers[name]=value; return this; },
            status(code) { this.code=code; return this; },
            json(data) { return {code:this.code, ...data}; }
        };
        const answer = await handlers[action]({user,body,query,params:{shelter_id:id}},res);
        assert.equal(headers["Cache-Control"],"no-store");
        assert.equal(answer.success,answer.code>=200 && answer.code<300);
        return answer;
    }
    async function add(changes = {}) {
        const result = await run("create",officer,{body:{...example,...changes}});
        assert.equal(result.code,201,JSON.stringify(result));
        return result.shelter_id;
    }
    async function nearby(query={}, user=c1) { return run("nearby",user,{query}); }
    return {sql, db, run, add, nearby};
}

for (const action of ["create","list","detail","update","nearby"]) {
    test(action + " requires login", async t => {
        assert.equal((await fixture(t).run(action,null)).code,401);
    });
}
for (const [label,action,account] of [
    ["Admin cannot register a shelter","create",admin],
    ["Admin cannot change occupancy","update",admin],
    ["Civilian cannot register a shelter","create",c1],
    ["Civilian cannot edit","update",c1],
    ["Authority cannot perform civilian location search","nearby",officer],
    ["Inactive authority rejected","create",{user_id:6,role:"authority"}],
    ["Inactive civilian rejected","list",{user_id:7,role:"civilian"}],
    ["Changed role rejected","create",{user_id:3,role:"authority"}]
]) {
    test(label, async t => {
        const {run,sql}=fixture(t);
        assert.equal((await run(action,account,{body:example})).code,403);
        assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM shelters").get().n,0);
    });
}

for (const [label,changes] of [
    ["Missing name",{shelter_name:"  "}],["Invalid address",{address:22}],
    ["Missing information",{evacuation_info:""}],["Excess information",{evacuation_info:"a".repeat(1001)}],
    ["Out of range latitude",{latitude:91}],["Out of range longitude",{longitude:-181}],
    ["Coordinates as strings",{longitude:"79.8"}],["Null coordinate",{latitude:null}],
    ["Zero capacity",{capacity:0}],["Fractional capacity",{capacity:1.25}],
    ["Negative occupancy",{occupied:-1}],["Over capacity",{occupied:51}],
    ["String open flag",{is_open:"false"}],["Forged officer ID",{created_by:3}],
    ["Client supplied remaining count",{available_spaces:999}]
]) {
    test(label + " returns 400", async t => {
        const {run,sql}=fixture(t);
        assert.equal((await run("create",officer,{body:{...example,...changes}})).code,400);
        assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM shelters").get().n,0);
    });
}

test("Register a shelter, calculate availability and preserve audit IDs", async t => {
    const {add,run,sql}=fixture(t);
    assert.equal(await add(),1);
    const item=(await run("detail",admin)).shelter;
    assert.equal(item.revision,1);
    assert.equal(item.available_spaces,38);
    assert.equal(item.availability,"open");
    assert.equal(item.is_open,true);
    assert.equal(item.evacuation_info,example.evacuation_info);
    assert.equal(item.latitude,7.2058);
    const row=sql.prepare("SELECT * FROM shelters").get();
    assert.equal(row.created_by,2);
    assert.equal(row.updated_by,2);
    sql.exec(ddl);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM shelters").get().n,1);
});
test("New records default to closed and unoccupied", async t => {
    const {run}=fixture(t);
    const body={...example};
    delete body.is_open;
    delete body.occupied;
    assert.equal((await run("create",officer,{body})).code,201);
    const data=(await run("detail",officer)).shelter;
    assert.equal(data.occupied,0);
    assert.equal(data.availability,"closed");
    assert.equal(data.available_spaces,0);
    assert.equal((await run("detail",c1)).code,404);
});
test("Duplicate name and address return 409 without a second row", async t => {
    const {add,run}=fixture(t);
    await add();
    assert.equal((await run("create",officer,{body:example})).code,409);
    assert.equal((await run("list",officer)).shelters.length,1);
});
test("Database prevents invalid occupancy even if validation is bypassed", async t => {
    const {add,sql}=fixture(t);
    await add();
    assert.throws(()=>sql.exec("UPDATE shelters SET occupied=51"),/CHECK constraint/);
    assert.throws(()=>sql.exec("UPDATE shelters SET capacity=11"),/CHECK constraint/);
    assert.throws(()=>sql.exec("UPDATE shelters SET longitude=181"),/CHECK constraint/);
});
test("Invalid IDs and absent shelters are distinct", async t => {
    const {run}=fixture(t);
    for (const action of ["detail","update"]) {
        for(const id of ["0","abc","1.5","-2","2147483648"])
            assert.equal((await run(action,officer,{id})).code,400);
        assert.equal((await run(action,officer,{id:"987",body:{revision:1,occupied:1}})).code,404);
    }
});
test("Only staff can inspect full or closed shelters", async t => {
    const {add,run,nearby}=fixture(t);
    await add({occupied:50});
    await add({shelter_name:"TEST B",is_open:false});
    for(const user of [admin,officer])
        assert.deepEqual((await run("list",user)).shelters.map(s=>s.availability).sort(),["closed","full"]);
    assert.deepEqual((await run("list",c1)).shelters,[]);
    assert.equal((await run("detail",c1)).code,404);
    assert.equal((await nearby()).nearest_shelter_id,null);
});
test("Nearby uses saved manual location even when notifications are disabled", async t => {
    const {add,nearby}=fixture(t);
    await add();
    const response=await nearby({people:"4",radius_km:"5"});
    assert.equal(response.code,200);
    assert.equal(response.nearest_shelter_id,1);
    assert.equal(response.shelters[0].distance_km,0.556);
    assert.equal(response.shelters[0].available_spaces,38);
    for (const key of ["user_id","revision","created_by","updated_by","occupied"])
        assert.ok(!(key in response.shelters[0]));
});
test("Different saved GPS and manual locations return different nearest shelters", async t => {
    const {add,nearby}=fixture(t);
    await add();
    await add({shelter_name:"TEST B",latitude:6.9271,longitude:79.8612});
    assert.equal((await nearby()).nearest_shelter_id,1);
    const result=await nearby({},c2);
    assert.equal(result.nearest_shelter_id,2);
    assert.equal(result.shelters[0].distance_km,0);
});
test("An exact group fit qualifies, but a larger group gets the next suitable shelter", async t => {
    const {add,nearby}=fixture(t);
    await add({occupied:46});
    await add({shelter_name:"TEST B",latitude:7.2208});
    assert.equal((await nearby({people:"4"})).nearest_shelter_id,1);
    assert.equal((await nearby({people:"5"})).nearest_shelter_id,2);
    const none=await nearby({people:"39"});
    assert.equal(none.code,200);
    assert.equal(none.nearest_shelter_id,null);
    assert.deepEqual(none.shelters,[]);
});
test("Filter distances before rounding, break ties by ID", async t => {
    const {add,nearby}=fixture(t);
    await add({latitude:7.205801});
    await add({shelter_name:"TEST B",latitude:7.2058});
    await add({shelter_name:"TEST C",latitude:7.2058});
    const found=await nearby({radius_km:"0.556"});
    assert.deepEqual(found.shelters.map(s=>s.shelter_id),[2,3]);
    assert.deepEqual((await nearby()).shelters.map(s=>s.shelter_id),[2,3,1]);
});
test("Missing or invalid saved location cannot silently become 0,0", async t => {
    const {sql,nearby}=fixture(t);
    sql.exec("UPDATE civilian_locations SET latitude=NULL WHERE user_id=1");
    assert.equal((await nearby()).code,409);
    sql.exec("DELETE FROM civilian_locations WHERE user_id=1");
    assert.equal((await nearby()).code,409);
});
test("Location search rejects invalid ranges, repeated values and user overrides", async t => {
    const {nearby}=fixture(t);
    for(const query of [{people:"0"},{people:"2.5"},{radius_km:"-3"},{radius_km:"0"},
        {radius_km:"abc"},{people:["1","2"]},{radius_km:["5"]},{user_id:"4"},{latitude:"1"}])
        assert.equal((await nearby(query)).code,400);
});
test("Updates use the stored occupancy and require a valid revision", async t => {
    const {run,add}=fixture(t);
    await add();
    for(const body of [{capacity:1},{revision:1},{revision:1,capacity:11},{revision:1,latitude:9},
        {revision:1,updated_by:3},{revision:1,occupied:51},{revision:1,is_open:0}])
        assert.equal((await run("update",officer,{body})).code,400);
    assert.equal((await run("detail",admin)).shelter.revision,1);
});
test("Full, closed and reopened states update search results and editor audit", async t => {
    const {run,add,nearby,sql}=fixture(t);
    await add();
    for (const [revision,changes,expected] of [
        [1,{occupied:50},"full"],[2,{occupied:12,is_open:false},"closed"],
        [3,{is_open:true,evacuation_info:"Updated simulation"},"open"]
    ]) {
        const result=await run("update",other,{body:{revision,...changes}});
        assert.equal(result.revision,revision+1);
        assert.equal((await run("detail",admin)).shelter.availability,expected);
        assert.equal((await nearby()).nearest_shelter_id,expected==="open"?1:null);
    }
    const row=sql.prepare("SELECT * FROM shelters").get();
    assert.equal(row.created_by,2);
    assert.equal(row.updated_by,5);
    assert.equal(row.evacuation_info,"Updated simulation");
});
test("Two competing edits with the same revision cannot both succeed", async t => {
    const {run,add}=fixture(t);
    await add();
    const results=await Promise.all([officer,other].map((user,i)=>
        run("update",user,{body:{revision:1,occupied:20+i}})));
    assert.deepEqual(results.map(r=>r.code).sort(),[200,409]);
    assert.equal((await run("detail",admin)).shelter.revision,2);
    assert.equal((await run("update",officer,{body:{revision:1,is_open:false}})).code,409);
});
test("Unexpected database errors do not expose SQL to the response", async t => {
    const {db,run}=fixture(t);
    t.mock.method(console,"error",()=>{});
    db.execute=async()=>{throw new Error("private SQL text");};
    const result=await run("list",officer);
    assert.equal(result.code,500);
    assert.ok(!JSON.stringify(result).includes("private SQL text"));
});
