// Run in backend with node --test tests/alertInbox.test.cjs (Node 24+).
// Tests use a private database per case. No XAMPP, network, JWTs or .env files.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { createInboxController } = require("../controllers/alertInboxController");

const one = { user_id: 1, role: "civilian" };
const two = { user_id: 4, role: "civilian" };
const empty = { user_id: 5, role: "civilian" };
const officer = { user_id: 2, role: "authority" };
const admin = { user_id: 3, role: "admin" };
const colleague = { user_id: 6, role: "authority" };
const reason = { cancellation_reason: "  Fictional exercise completed.  " };

function fixture(t) {
    const sql = new DatabaseSync(":memory:");
    t.after(() => sql.close());
    sql.exec(`
        CREATE TABLE roles (role_id INTEGER PRIMARY KEY, role_name TEXT UNIQUE);
        INSERT INTO roles VALUES (1,'civilian'),(2,'authority'),(3,'admin');
        CREATE TABLE users (user_id INTEGER PRIMARY KEY, role_id INT, is_active INT);
        INSERT INTO users VALUES (1,1,1),(2,2,1),(3,3,1),(4,1,1),(5,1,1),(6,2,1),(7,2,0),(8,1,0);
        CREATE TABLE emergency_alerts (
            alert_id INTEGER PRIMARY KEY, report_id INT, issued_by INT DEFAULT 2,
            title TEXT, message TEXT DEFAULT 'Fictional exercise', safety_instructions TEXT DEFAULT 'Simulation only',
            severity TEXT DEFAULT 'high', location TEXT DEFAULT 'Test location',
            latitude REAL DEFAULT 7.2008, longitude REAL DEFAULT 79.8737, radius_km REAL DEFAULT 5,
            issued_at TEXT DEFAULT CURRENT_TIMESTAMP, expires_at TEXT NOT NULL,
            cancelled_at TEXT, cancelled_by INT, cancellation_reason TEXT
        );
        INSERT INTO emergency_alerts (alert_id,report_id,title,expires_at) VALUES
            (11,101,'Shared',datetime('now','+1 hour')),
            (12,102,'First user only',datetime('now','+1 hour')),
            (13,103,'Expired',datetime('now','-1 hour')),
            (14,104,'Cancelled',datetime('now','+1 hour')),
            (15,105,'Other user only',datetime('now','+1 hour')),
            (16,106,'No recipients',datetime('now','+1 hour'));
        UPDATE emergency_alerts SET cancelled_at=CURRENT_TIMESTAMP, cancelled_by=2,
            cancellation_reason='Previous exercise' WHERE alert_id=14;
        CREATE TABLE notifications (notification_id INTEGER PRIMARY KEY, user_id INT, alert_id INT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP, read_at TEXT, UNIQUE(user_id, alert_id));
        INSERT INTO notifications(notification_id,user_id,alert_id) VALUES
            (31,1,11),(32,1,12),(33,1,13),(34,1,14),(41,4,11),(45,4,15);
        UPDATE notifications SET read_at='2026-01-02 08:00:00' WHERE notification_id=32;
    `);
    // The controller uses standard SQL. Translate only the mysql2 result shape.
    const db = {
        async execute(query, params = []) {
            const s = sql.prepare(query);
            if (/^\s*SELECT/i.test(query)) return [s.all(...params)];
            return [{ affectedRows: s.run(...params).changes }];
        }
    };
    const api = createInboxController(db);
    async function request(handler, user, id, body) {
        const params = { alert_id: id, notification_id: id };
        const headers = {};
        const res = {
            set(key, value) { headers[key] = value; return this; },
            status(code) { this.code = code; return this; },
            json(data) { return { code: this.code, ...data }; }
        };
        const result = await api[handler]({ user, params, body }, res);
        assert.equal(headers["Cache-Control"], "no-store");
        assert.equal(result.success, result.code === 200);
        return result;
    }
    const count = async user => (await request("unreadCount", user)).unread_count;
    const list = async user => (await request("myNotifications", user)).notifications;
    const active = async user => (await request("activeAlerts", user)).alerts.map(a => a.alert_id);
    return { sql, db, request, count, list, active };
}

for (const action of ["activeAlerts","myNotifications","unreadCount","markRead","cancelAlert"]) {
    test(action + " rejects an anonymous request", async t => {
        const { request } = fixture(t);
        assert.equal((await request(action, undefined, "11", reason)).code, 401);
    });
}
for (const [name, action, user] of [
    ["Admin cannot cancel", "cancelAlert", admin],
    ["Civilian cannot cancel", "cancelAlert", one],
    ["Authority has no civilian inbox", "myNotifications", officer],
    ["Admin has no civilian unread count", "unreadCount", admin],
    ["Authority cannot mark civilian mail", "markRead", officer],
    ["Inactive civilian blocked", "myNotifications", {user_id:8,role:"civilian"}],
    ["Inactive authority blocked", "cancelAlert", {user_id:7,role:"authority"}],
    ["Stale authority role blocked", "cancelAlert", {user_id:3,role:"authority"}],
    ["Unknown role blocked", "activeAlerts", {user_id:3,role:"unknown"}],
    ["Deleted user blocked", "activeAlerts", {user_id:999,role:"civilian"}]
]) {
    test(name, async t => {
        const { request, sql } = fixture(t);
        assert.equal((await request(action, user, "11", reason)).code, 403);
        assert.equal(sql.prepare("SELECT cancelled_at FROM emergency_alerts WHERE alert_id=11").get().cancelled_at,null);
    });
}

test("Admin and authority see every active alert, including alerts with no recipients", async t => {
    const { active } = fixture(t);
    for (const user of [admin, officer]) assert.deepEqual(await active(user), [16,15,12,11]);
});
test("Each civilian sees only delivered active alerts, including read alerts", async t => {
    const { active } = fixture(t);
    assert.deepEqual(await active(one), [12,11]);
    assert.deepEqual(await active(two), [15,11]);
});
test("Empty inbox returns empty lists and zero", async t => {
    const { list, count, active } = fixture(t);
    assert.deepEqual(await list(empty), []);
    assert.deepEqual(await active(empty), []);
    assert.equal(await count(empty), 0);
});
test("Inbox rows belong to the current user, independently of body fields", async t => {
    const { request } = fixture(t);
    const response = await request("myNotifications", one, undefined, {user_id:4});
    assert.deepEqual(response.notifications.map(row => row.notification_id), [34,33,32,31]);
    assert.ok(response.notifications.every(row => !("user_id" in row) && !("cancellation_reason" in row)));
});
test("History keeps titles and hides stale content", async t => {
    const { list } = fixture(t);
    const [cancelled,expired,active] = await list(one);
    assert.deepEqual([cancelled.status,expired.status,active.status],["cancelled","expired","active"]);
    for (const old of [cancelled,expired]) {
        assert.ok(old.title);
        assert.equal(old.message,null);
        assert.equal(old.safety_instructions,null);
    }
    assert.equal(active.message,"Fictional exercise");
    assert.equal(active.safety_instructions,"Simulation only");
});
test("Badge counts only unread active alerts belonging to the current user", async t => {
    const { count } = fixture(t);
    assert.equal(await count(one),1);
    assert.equal(await count(two),2);
});
test("Marking a shared alert as read affects only the reader's notification", async t => {
    const { request, count, active } = fixture(t);
    const result = await request("markRead",one,"31");
    assert.equal(result.code,200);
    assert.ok(result.notification.read_at);
    assert.equal(await count(one),0);
    assert.equal(await count(two),2);
    assert.deepEqual(await active(one),[12,11]);
});
test("Repeat read preserves the original timestamp", async t => {
    const { request } = fixture(t);
    for (let i=0;i<2;i++) {
        const result = await request("markRead",one,"32");
        assert.equal(result.code,200);
        assert.equal(result.notification.read_at,"2026-01-02 08:00:00");
    }
});
test("Other user's ID and missing ID return the same 404 without a change", async t => {
    const { request, count } = fixture(t);
    const foreign = await request("markRead",two,"31",{user_id:1});
    assert.equal(foreign.code,404);
    assert.deepEqual(foreign,await request("markRead",two,"9999"));
    assert.equal(await count(one),1);
});
test("Malformed IDs return 400", async t => {
    const { request } = fixture(t);
    for (const id of ["-1","0","12.5","12x","2147483648","",undefined]) {
        assert.equal((await request("markRead",one,id)).code,400);
        assert.equal((await request("cancelAlert",officer,id,reason)).code,400);
    }
});
test("Cancellation requires a meaningful reason within the limit", async t => {
    const { request } = fixture(t);
    for (const value of [undefined,null,"  ",23,"x".repeat(501)]) {
        assert.equal((await request("cancelAlert",officer,"11",{cancellation_reason:value})).code,400);
    }
});
test("Unknown alert returns 404", async t => {
    assert.equal((await fixture(t).request("cancelAlert",officer,"9999",reason)).code,404);
});
test("An active authority can cancel another officer's test alert, with an audit record", async t => {
    const { sql,request,active,list,count } = fixture(t);
    const result = await request("cancelAlert",colleague,"11",{...reason,cancelled_by:3});
    assert.equal(result.code,200);
    assert.equal(result.status,"cancelled");
    const saved = sql.prepare("SELECT * FROM emergency_alerts WHERE alert_id=11").get();
    assert.equal(saved.cancelled_by,6);
    assert.ok(saved.cancelled_at);
    assert.equal(saved.cancellation_reason,"Fictional exercise completed.");
    assert.deepEqual(await active(one),[12]);
    assert.deepEqual(await active(officer),[16,15,12]);
    assert.equal(await count(one),0);
    assert.equal(await count(two),1);
    assert.equal((await list(two)).find(r => r.alert_id===11).status,"cancelled");
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM notifications").get().n,6);
});
test("A repeated cancellation cannot replace the first reason or officer", async t => {
    const { sql,request } = fixture(t);
    assert.equal((await request("cancelAlert",officer,"11",reason)).code,200);
    assert.equal((await request("cancelAlert",colleague,"11",{cancellation_reason:"Replacement"})).code,409);
    const row = sql.prepare("SELECT * FROM emergency_alerts WHERE alert_id=11").get();
    assert.equal(row.cancelled_by,2);
    assert.equal(row.cancellation_reason,"Fictional exercise completed.");
});
test("An expired alert cannot be cancelled", async t => {
    assert.equal((await fixture(t).request("cancelAlert",officer,"13",reason)).code,409);
});
test("An alert stops counting at its expiry time without changing stored notifications", async t => {
    const { sql,count,list,active } = fixture(t);
    assert.equal(await count(one),1);
    sql.exec("UPDATE emergency_alerts SET expires_at=CURRENT_TIMESTAMP WHERE alert_id=11");
    assert.equal(await count(one),0);
    assert.deepEqual(await active(one),[12]);
    const row = (await list(one)).find(r => r.alert_id===11);
    assert.equal(row.status,"expired");
    assert.equal(row.read_at,null);
});
test("Cancellation takes priority if the expiry time also passes", async t => {
    const { sql,list } = fixture(t);
    sql.exec("UPDATE emergency_alerts SET expires_at=CURRENT_TIMESTAMP WHERE alert_id=14");
    assert.equal((await list(one)).find(r => r.alert_id===14).status,"cancelled");
});
test("Unexpected database errors return 500 without leaking SQL", async t => {
    const { db,request } = fixture(t);
    t.mock.method(console, "error", () => {});
    db.execute = async () => { throw new Error("private SQL text"); };
    const result = await request("myNotifications",one);
    assert.equal(result.code,500);
    assert.ok(!JSON.stringify(result).includes("private SQL text"));
});

// Cross-check both steps with the original Step 59 controller and one shared fixture.
test("Step 59 to 60: issue, deliver, read, cancel, then issue again", async t => {
    const { createAlert } = require("../controllers/alertController");
    const { sql, request, list, active, count } = fixture(t);
    sql.exec(`
        CREATE TABLE disaster_reports (report_id INTEGER PRIMARY KEY, status TEXT, severity TEXT,
            location TEXT, latitude TEXT, longitude TEXT);
        INSERT INTO disaster_reports VALUES (201,'verified','high','Negombo','7.2008','79.8737');
        CREATE TABLE civilian_locations (user_id INTEGER PRIMARY KEY, latitude TEXT,
            longitude TEXT, notifications_enabled INTEGER);
        INSERT INTO civilian_locations VALUES
            (1,'7.2008','79.8737',1), (4,'6.9271','79.8612',1), (5,'7.2008','79.8737',0);
    `);
    // Adapt Step 59's MySQL row locks, time arithmetic and bulk insert for SQLite.
    const pool = {
        async getConnection() {
            return {
                async beginTransaction() { sql.exec("BEGIN"); },
                async commit() { sql.exec("COMMIT"); },
                async rollback() { sql.exec("ROLLBACK"); },
                release() {},
                async execute(query, args = []) {
                    const s = sql.prepare(query.replace(/FOR UPDATE/g, "")
                        .replace("TIMESTAMPADD(MINUTE, ?, CURRENT_TIMESTAMP)",
                                 "datetime('now', '+' || CAST(? AS INTEGER) || ' minutes')"));
                    if (/^\s*SELECT/i.test(query)) return [s.all(...args)];
                    return [{ insertId: s.run(...args).lastInsertRowid }];
                },
                async query(query, [rows]) {
                    const insert = sql.prepare(query.replace("VALUES ?", "VALUES (?, ?)"));
                    for (const row of rows) insert.run(...row);
                    return [{ affectedRows: rows.length }];
                }
            };
        }
    };
    const body = {
        report_id:201, title:"TEST ONLY", message:"Fictional alert",
        safety_instructions:"Simulation only.", radius_km:5, duration_minutes:60
    };
    const issue = () => createAlert(pool, {user:officer, body}, {
        status(code) {this.code=code; return this;},
        json(data) {return {code:this.code,...data};}
    });
    const before = await count(one);
    const original = await issue();
    assert.equal(original.code,201);
    assert.equal(original.notifications_created,1);
    assert.equal(await count(one),before+1);
    assert.equal((await issue()).code,409);
    const note = (await list(one)).find(n => n.alert_id===original.alert_id);
    assert.equal(note.status,"active");
    assert.ok(!(await active(two)).includes(original.alert_id));
    assert.deepEqual(await list(empty),[]);
    assert.equal((await request("markRead",one,String(note.notification_id))).code,200);
    assert.equal(await count(one),before);
    assert.equal((await request("cancelAlert",officer,String(original.alert_id),reason)).code,200);
    const replacement = await issue();
    assert.equal(replacement.code,201);
    assert.notEqual(original.alert_id,replacement.alert_id);
    assert.equal(await count(one),before+1);
    const history = await list(one);
    assert.equal(history.find(n => n.alert_id===original.alert_id).status,"cancelled");
    assert.equal(history.find(n => n.alert_id===replacement.alert_id).status,"active");
});
