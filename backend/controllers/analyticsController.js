// Step 65. These reports use existing MySQL tables and never modify them.
class AnalyticsError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
function check(ok, status, message) {
    if (!ok) throw new AnalyticsError(status, message);
}

function validDate(value) {
    if (typeof value !== "string" || !/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
    const day = new Date(value + "T00:00:00Z");
    return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

// Dates refer to the original report's creation time, in the database calendar.
// Bind full date strings to avoid converting database timestamps to another zone.
function reportPeriod(query) {
    check(Object.keys(query).every(k => k === "from" || k === "to"), 400, "Use only from and to.");
    const { from, to } = query;
    const conditions = [], params = [];
    if (from !== undefined) {
        check(validDate(from), 400, "Use a real YYYY-MM-DD date for from.");
        conditions.push("r.created_at >= ?");
        params.push(from + " 00:00:00");
    }
    if (to !== undefined) {
        check(validDate(to), 400, "Use a real YYYY-MM-DD date for to.");
        conditions.push("r.created_at <= ?");
        params.push(to + " 23:59:59.999999");
    }
    check(!from || !to || from <= to, 400, "from cannot be later than to.");
    return {
        where: conditions.length ? "WHERE " + conditions.join(" AND ") : "",
        params, period: { from: from || null, to: to || null }
    };
}

function ratio(n, d) {
    // Missing observations are different from a genuine zero.
    return d > 0 ? Number((n / d).toFixed(2)) : null;
}

// Keep report counts separate from one-to-many dispatch and notification records.
async function summary(db, filter) {
    const { where, params } = filter;
    const [rows] = await db.execute(
        `SELECT r.status, r.severity, COALESCE(NULLIF(TRIM(c.category_name), ''), 'Uncategorised') AS category,
                COUNT(*) AS n
         FROM disaster_reports r
         LEFT JOIN disaster_categories c ON c.category_id = r.category_id
         ${where}
         GROUP BY r.status, r.severity, COALESCE(NULLIF(TRIM(c.category_name), ''), 'Uncategorised')`, params);
    const by_status = { pending:0, verified:0, rejected:0, in_progress:0, resolved:0 };
    const by_severity = { low:0, medium:0, high:0, critical:0 };
    const categories = new Map();
    let total_reports = 0;
    for (const row of rows) {
        const n = Number(row.n);
        total_reports += n;
        if (Object.hasOwn(by_status, row.status)) by_status[row.status] += n;
        if (Object.hasOwn(by_severity, row.severity)) by_severity[row.severity] += n;
        categories.set(row.category, (categories.get(row.category) || 0) + n);
    }
    const by_category = Array.from(categories, ([category, reports]) => ({category, reports}))
        .sort((a,b) => b.reports - a.reports || a.category.localeCompare(b.category));
    return { total_reports, confirmed_reports: by_status.verified + by_status.in_progress + by_status.resolved,
        by_status, by_severity, by_category };
}

async function trends(db, {where, params}) {
    const [rows] = await db.execute(
        `SELECT SUBSTR(CAST(r.created_at AS CHAR), 1, 7) AS report_month,
                COUNT(*) AS reports,
                SUM(CASE WHEN r.status IN ('verified','in_progress','resolved') THEN 1 ELSE 0 END) AS confirmed,
                SUM(CASE WHEN r.status = 'resolved' THEN 1 ELSE 0 END) AS resolved
         FROM disaster_reports r ${where}
         GROUP BY SUBSTR(CAST(r.created_at AS CHAR), 1, 7)
         ORDER BY report_month ASC`, params);
    return { months: rows.map(r => ({month:r.report_month, reports:Number(r.reports),
        confirmed:Number(r.confirmed), resolved:Number(r.resolved)})) };
}

async function locations(db, {where, params}) {
    // Use the location label on the report. Never join the personal locations table.
    const [rows] = await db.execute(
        `SELECT COALESCE(NULLIF(TRIM(r.location), ''), 'Unspecified') AS area,
                COUNT(*) AS reports,
                SUM(CASE WHEN r.status IN ('verified','in_progress','resolved') THEN 1 ELSE 0 END) AS confirmed,
                SUM(CASE WHEN r.status IN ('verified','in_progress','resolved') AND r.severity = 'critical'
                         THEN 1 ELSE 0 END) AS critical_confirmed
         FROM disaster_reports r ${where}
         GROUP BY COALESCE(NULLIF(TRIM(r.location), ''), 'Unspecified')
         ORDER BY confirmed DESC, reports DESC, area ASC`, params);
    return { locations: rows.map(r => ({location:r.area, reports:Number(r.reports),
        confirmed:Number(r.confirmed), critical_confirmed:Number(r.critical_confirmed)})) };
}

async function responseTimes(db, {where, params}) {
    // A cancelled dispatch may have been replaced. Only the retained assignment
    // can contribute to the averages. Require a real arrival and valid chronology.
    const [rows] = await db.execute(
        `SELECT t.department_code,
                TIMESTAMPDIFF(SECOND, r.created_at, d.dispatched_at) AS wait_seconds,
                TIMESTAMPDIFF(SECOND, d.dispatched_at, d.on_scene_at) AS travel_seconds
         FROM incident_dispatches d
         JOIN disaster_reports r ON r.report_id = d.report_id
         JOIN response_teams t ON t.team_id = d.team_id
         ${where} ${where ? "AND" : "WHERE"} d.report_slot = 1
           AND d.status IN ('on_scene', 'completed')
           AND d.on_scene_at IS NOT NULL AND d.dispatched_at >= r.created_at
           AND d.on_scene_at >= d.dispatched_at`, params);

    const all = { count:0, wait:0, travel:0 };
    const departments = new Map();
    for (const row of rows) {
        if (!departments.has(row.department_code))
            departments.set(row.department_code, {count:0, wait:0, travel:0});
        for (const group of [all, departments.get(row.department_code)]) {
            group.count++;
            group.wait += Number(row.wait_seconds);
            group.travel += Number(row.travel_seconds);
        }
    }
    const metrics = g => ({
        arrivals: g.count,
        avg_report_to_dispatch_minutes: ratio(g.wait, g.count * 60),
        avg_dispatch_to_arrival_minutes: ratio(g.travel, g.count * 60),
        avg_report_to_arrival_minutes: ratio(g.wait + g.travel, g.count * 60)
    });
    return { ...metrics(all), by_department: Array.from(departments, ([department_code,g]) =>
        ({department_code, ...metrics(g)})).sort((a,b)=>a.department_code.localeCompare(b.department_code)) };
}

async function resources(db) {
    const [rows] = await db.execute(
        `SELECT p.department_code, p.department_name, COUNT(t.team_id) AS total_teams,
                SUM(CASE WHEN t.is_active = 1 THEN 1 ELSE 0 END) AS active_teams,
                SUM(CASE WHEN t.is_active = 1 AND d.dispatch_id IS NOT NULL THEN 1 ELSE 0 END) AS busy_teams
         FROM dispatch_departments p
         LEFT JOIN response_teams t ON p.department_code = t.department_code
         LEFT JOIN incident_dispatches d ON t.team_id = d.team_id AND d.busy_slot = 1
         GROUP BY p.department_code, p.department_name ORDER BY p.department_code`);
    const stats = (total,active,busy) => ({
        total, active, busy, available:active-busy, inactive:total-active,
        utilisation_percent:ratio(100*busy,active)
    });
    const by_department = rows.map(r => ({
        department_code:r.department_code, department:r.department_name,
        ...stats(Number(r.total_teams), Number(r.active_teams), Number(r.busy_teams))
    }));
    const sum = key => by_department.reduce((n, r) => n + r[key],0);
    const [[row]] = await db.execute(
        `SELECT COUNT(*) AS total_sites,
                COALESCE(SUM(CASE WHEN is_open = 1 THEN 1 ELSE 0 END),0) AS open_sites,
                COALESCE(SUM(CASE WHEN is_open = 1 THEN capacity ELSE 0 END),0) AS open_capacity,
                COALESCE(SUM(CASE WHEN is_open = 1 THEN occupied ELSE 0 END),0) AS open_occupied
         FROM shelters`);
    const capacity = Number(row.open_capacity), occupied = Number(row.open_occupied);
    return { scope:"current", teams:{...stats(sum("total"),sum("active"),sum("busy")), by_department},
        shelters:{ total:Number(row.total_sites), open:Number(row.open_sites),
            closed:Number(row.total_sites)-Number(row.open_sites), open_capacity:capacity,
            open_occupied:occupied, available_spaces:capacity-occupied,
            occupancy_percent:ratio(100*occupied,capacity) } };
}

// Quote every cell, escape quotes, and treat formula-like text as text in Excel.
function csvCell(value) {
    let text = String(value ?? "").replace(/[\r\n\t]/g," ");
    if (/^\s*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"','""') + '"';
}
async function exportCsv(db,{where,params}) {
    const [rows] = await db.execute(
        `SELECT SUBSTR(CAST(r.created_at AS CHAR),1,7) AS report_month,
                COALESCE(NULLIF(TRIM(c.category_name),''),'Uncategorised') AS category,
                r.severity, r.status, COUNT(*) AS n
         FROM disaster_reports r
         LEFT JOIN disaster_categories c ON c.category_id = r.category_id
         ${where}
         GROUP BY SUBSTR(CAST(r.created_at AS CHAR),1,7),
                  COALESCE(NULLIF(TRIM(c.category_name),''),'Uncategorised'), r.severity, r.status
         ORDER BY report_month, category, r.severity, r.status`,params);
    const data = [["Report month","Category","Severity","Current status","Reports"]];
    for (const r of rows) data.push([r.report_month,r.category,r.severity,r.status,r.n]);
    return "\uFEFF" + data.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

function createAnalyticsController(pool) {
    function handle(action) {
        return async (req,res) => {
            res.set("Cache-Control","no-store");
            let conn, pending = false;
            try {
                const {user_id:id, role} = req.user || {};
                check(Number.isInteger(id) && id > 0,401,"Please sign in.");
                check(role === "authority" || role === "admin",403,"Staff access required.");
                const query = req.query || {};
                if (action === resources)
                    check(Object.keys(query).length === 0,400,"Resources show current availability. Remove the date filters.");
                const filter = reportPeriod(query);
                conn = await pool.getConnection();
                await conn.beginTransaction();
                pending = true;
                const [[account]] = await conn.execute(
                    `SELECT user_id FROM users WHERE user_id = ? AND is_active = 1
                     AND role_id = (SELECT role_id FROM roles WHERE role_name = ?)`,[id,role]);
                check(account,403,"Account inactive or role changed.");
                const result = await action(conn, filter);
                await conn.commit();
                pending = false;
                if (action === exportCsv) {
                    res.set("Content-Type","text/csv; charset=utf-8");
                    res.set("Content-Disposition",'attachment; filename="DMEAS_Report.csv"');
                    return res.status(200).send(result);
                }
                const period = action === resources ? {} : {period:filter.period};
                return res.status(200).json({success:true, ...period, ...result});
            } catch (err) {
                if (pending) {
                    try { await conn.rollback(); }
                    catch { conn.destroy(); conn = null; }
                }
                if (err instanceof AnalyticsError)
                    return res.status(err.status).json({success:false,message:err.message});
                console.error("Analytics failed:",err.code || err.name);
                return res.status(500).json({success:false,message:"Unable to generate the report."});
            } finally {
                conn?.release();
            }
        };
    }
    return { summary:handle(summary), trends:handle(trends), locations:handle(locations),
        responseTimes:handle(responseTimes), resources:handle(resources), exportCsv:handle(exportCsv) };
}
module.exports = { createAnalyticsController };
