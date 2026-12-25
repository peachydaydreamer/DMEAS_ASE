// Offline practice tests. No .env, mysql connection, server or real users are involved.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { createAlert, distanceKm } = require("../controllers/alertController");

const authority = { user_id: 2, role: "authority" };
const example = {
    report_id: 1, title: "TEST ONLY - Negombo exercise",
    message: "Fictional coursework alert.", safety_instructions: "Simulation only. No action required.",
    radius_km: 5, duration_minutes: 60
};

function fixture(t) {
    const database = new DatabaseSync(":memory:");
    database.exec(`
        CREATE TABLE roles (role_id INTEGER PRIMARY KEY, role_name TEXT UNIQUE);
        INSERT INTO roles VALUES (1,'civilian'), (2,'authority'), (3,'admin');
        CREATE TABLE users (user_id INTEGER PRIMARY KEY, role_id INT, is_active INT);
        INSERT INTO users VALUES (1,1,1),(2,2,1),(3,3,1),(4,1,1),(5,1,1),
                                 (6,1,0),(7,2,0),(8,1,1),(9,1,1);
        CREATE TABLE civilian_locations (user_id INTEGER PRIMARY KEY,
            latitude TEXT NOT NULL, longitude TEXT NOT NULL, notifications_enabled INT);
        INSERT INTO civilian_locations VALUES
            (1,'7.2008','79.8737',1), (4,'6.9271','79.8612',1),
            (5,'7.2008','79.8737',0), (6,'7.2008','79.8737',1),
            (2,'7.2008','79.8737',1), (3,'7.2008','79.8737',1),
            (8,'7.2050','79.8700',1);
        CREATE TABLE disaster_reports (report_id INTEGER PRIMARY KEY,
            status TEXT, severity TEXT, location TEXT, latitude TEXT, longitude TEXT);
        INSERT INTO disaster_reports VALUES
            (1,'verified','high','Negombo','7.2008','79.8737'),
            (2,'pending','high','Negombo','7.2008','79.8737'),
            (3,'rejected','high','Negombo','7.2008','79.8737'),
            (4,'verified','low','Manual',NULL,NULL),
            (5,'verified','low','Partial','7.2008',NULL),
            (6,'verified','low','Far away','0','0');
        CREATE TABLE emergency_alerts (alert_id INTEGER PRIMARY KEY, report_id INT,
            issued_by INT, title TEXT, message TEXT, safety_instructions TEXT,
            severity TEXT, location TEXT, latitude TEXT, longitude TEXT,
            radius_km REAL, issued_at TEXT DEFAULT CURRENT_TIMESTAMP,
            expires_at TEXT NOT NULL, cancelled_at TEXT);
        CREATE TABLE notifications (notification_id INTEGER PRIMARY KEY,
            user_id INT, alert_id INT, read_at TEXT, UNIQUE(user_id, alert_id));
    `);
    let connections = 0;
    const db = {
        async getConnection() {
            connections++;
            return {
                async beginTransaction() { database.exec("BEGIN"); },
                async commit() { database.exec("COMMIT"); },
                async rollback() { database.exec("ROLLBACK"); },
                release() { connections--; },
                destroy() { connections--; },
                // Adapt the MySQL time expression and omit row locks for in-memory tests.
                async execute(sql, args = []) {
                    const local = sql.replace(/FOR UPDATE/g, "")
                        .replace("TIMESTAMPADD(MINUTE, ?, CURRENT_TIMESTAMP)",
                                 "datetime('now', '+' || CAST(? AS INTEGER) || ' minutes')");
                    const statement = database.prepare(local);
                    if (/^\s*SELECT/.test(local)) return [statement.all(...args)];
                    return [{ insertId: statement.run(...args).lastInsertRowid }];
                },
                async query(sql, [rows]) {
                    const insert = database.prepare(sql.replace("VALUES ?", "VALUES (?, ?)"));
                    for (const row of rows) insert.run(...row);
                    return [{affectedRows: rows.length}];
                }
            };
        }
    };
    t.after(() => {
        assert.equal(connections, 0, "Connection was not released");
        assert.equal(database.isTransaction, false, "Transaction was not closed");
        database.close();
    });
    const run = async (changes = {}, user = authority) => {
        let status;
        const res = {
            status(code) { status = code; return this; },
            json(data) { return { status, ...data }; }
        };
        return createAlert(db, { user, body: { ...example, ...changes } }, res);
    };
    const count = table => database.prepare("SELECT COUNT(*) AS n FROM " + table).get().n;
    return { database, run, count };
}

test("Same position has zero distance", () => {
    assert.equal(distanceKm(7.2008,79.8737,7.2008,79.8737), 0);
});
test("One degree of longitude at the equator is about 111.195 km", () => {
    assert.ok(Math.abs(distanceKm(0,0,0,1) - 111.195) < 0.001);
});
test("Use the short path across the international date line", () => {
    assert.ok(Math.abs(distanceKm(0,179.9,0,-179.9) - 22.239) < 0.001);
});

for (const [label, code, changes, account] of [
    ["No signed-in user", 401, {}, null],
    ["Civilian cannot issue", 403, {}, {user_id:1,role:"civilian"}],
    ["Admin cannot issue", 403, {}, {user_id:3,role:"admin"}],
    ["Inactive authority", 403, {}, {user_id:7,role:"authority"}],
    ["Account role changed after login", 403, {}, {user_id:3,role:"authority"}],
    ["Unknown report", 404, {report_id:12345}],
    ["Pending report", 409, {report_id:2}],
    ["Rejected report", 409, {report_id:3}],
    ["Zero report ID", 400, {report_id:0}],
    ["Blank title", 400, {title:"  "}],
    ["Long title", 400, {title:"A".repeat(151)}],
    ["Missing instructions", 400, {safety_instructions:undefined}],
    ["Oversized message", 400, {message:"x".repeat(65536)}],
    ["Zero radius", 400, {radius_km:0}],
    ["Too many decimals", 400, {radius_km:1.123}],
    ["String radius", 400, {radius_km:"5"}],
    ["Excessive radius", 400, {radius_km:10000}],
    ["Invalid duration", 400, {duration_minutes:0}],
    ["Duration above one day", 400, {duration_minutes:1441}],
    ["Cannot override report location", 400, {latitude:3,longitude:5}],
    ["Manual report needs coordinates", 400, {report_id:4}],
    ["Reject invalid latitude", 400, {report_id:4,latitude:91,longitude:79}],
    ["Reject invalid longitude", 400, {report_id:4,latitude:7,longitude:-181}],
    ["Reject a partial location in the database", 409, {report_id:5}]
]) {
    test(label, async t => {
        const {run, count} = fixture(t);
        const response = await run(changes, account);
        assert.equal(response.status, code);
        assert.equal(response.success, false);
        assert.equal(count("emergency_alerts"), 0);
        assert.equal(count("notifications"), 0);
    });
}

test("Only nearby, active, opted-in civilians receive unread notifications", async t => {
    const {database, run} = fixture(t);
    const response = await run({issued_by:3,severity:"low",location:"Override",user_id:3});
    assert.deepEqual(response, {status:201,success:true,alert_id:1,notifications_created:2});
    const row = database.prepare(`SELECT *, unixepoch(expires_at) - unixepoch(issued_at) AS seconds
                                  FROM emergency_alerts`).get();
    assert.equal(row.issued_by, 2);
    assert.equal(row.location, "Negombo");
    assert.equal(row.severity, "high");
    assert.equal(row.seconds, 3600);
    assert.deepEqual(database.prepare("SELECT * FROM notifications ORDER BY user_id").all()
        .map(n => [n.user_id,n.alert_id,n.read_at]), [[1,1,null],[8,1,null]]);
});
test("A valid alert may have no nearby recipients", async t => {
    const {run, count} = fixture(t);
    const result = await run({report_id:6});
    assert.equal(result.status, 201);
    assert.equal(result.notifications_created, 0);
    assert.equal(count("emergency_alerts"), 1);
    assert.equal(count("notifications"), 0);
});
test("Manual coordinates allowed when report has neither coordinate", async t => {
    const {run} = fixture(t);
    assert.equal((await run({report_id:4,latitude:7.2008,longitude:79.8737})).notifications_created,2);
});
test("A second active alert is blocked without extra rows", async t => {
    const {run,count} = fixture(t);
    assert.equal((await run()).status,201);
    assert.equal((await run()).status,409);
    assert.equal(count("emergency_alerts"),1);
    assert.equal(count("notifications"),2);
});
for (const field of ["expires_at","cancelled_at"]) {
    test("Reissue when previous " + field + " is in the past", async t => {
        const {database,run,count} = fixture(t);
        assert.equal((await run()).status,201);
        database.exec("UPDATE emergency_alerts SET " + field + " = datetime('now','-1 minute')");
        assert.equal((await run()).status,201);
        assert.equal(count("emergency_alerts"),2);
        assert.equal(count("notifications"),4);
    });
}
test("If a notification fails, roll back the entire alert", async t => {
    const {database,run,count} = fixture(t);
    database.exec(`CREATE TRIGGER fail_delivery BEFORE INSERT ON notifications
        WHEN (SELECT COUNT(*) FROM notifications) = 1
        BEGIN SELECT RAISE(ABORT, 'Simulated database error'); END;`);
    const log = t.mock.method(console, "error", () => {});
    assert.equal((await run()).status,500);
    assert.equal(log.mock.callCount(),1);
    assert.equal(count("emergency_alerts"),0);
    assert.equal(count("notifications"),0);
});
