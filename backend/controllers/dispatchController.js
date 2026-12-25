// Step 62. The database view routes reports. Only an authority assigns a team.
const states = {
    dispatched: ["en_route", "cancelled"],
    en_route: ["on_scene", "cancelled"],
    on_scene: ["completed", "cancelled"],
    completed: [],
    cancelled: []
};
const timeColumn = {
    en_route: "en_route_at", on_scene: "on_scene_at",
    completed: "completed_at", cancelled: "cancelled_at"
};

class RequestError extends Error {
    constructor(code, message) {
        super(message);
        this.status = code;
    }
}
function check(ok, status, message) {
    if (!ok) throw new RequestError(status, message);
}
function jsonBody(req, allowed) {
    const b = req.body;
    check(b && typeof b === "object" && !Array.isArray(b)
        && Object.keys(b).every(k => allowed.includes(k)), 400, "Check the JSON field names.");
    return b;
}
function positiveId(value) {
    check(Number.isInteger(value) && value > 0 && value <= 2147483647, 400, "Use a positive integer ID.");
    return value;
}
function urlId(value) {
    check(typeof value === "string" && /^[1-9][0-9]{0,9}$/.test(value), 400, "Invalid URL ID.");
    return positiveId(Number(value));
}
function requiredText(value, field, max) {
    check(typeof value === "string" && value.trim() && value.trim().length <= max,
        400, field + " must be 1 to " + max + " characters.");
    return value.trim();
}
function departmentCode(value) {
    const code = requiredText(value, "department_code", 12).toUpperCase();
    check(/^[A-Z_]+$/.test(code), 400, "Invalid department code.");
    return code;
}
async function existingDepartment(db, input) {
    const code = departmentCode(input);
    const [[row]] = await db.execute(
        "SELECT department_code FROM dispatch_departments WHERE department_code = ?", [code]);
    check(row, 400, "Unknown department. Use GET /api/dispatch/departments.");
    return code;
}
async function filterCode(db, req) {
    const query = req.query || {};
    check(Object.keys(query).every(k => k === "department"), 400, "Filter using ?department=DMC.");
    return query.department === undefined ? null : existingDepartment(db, query.department);
}

function createDispatchController(pool) {
    // Recheck account status against the database even when a JWT has not expired.
    // Each write locks the rows it needs and uses one pooled connection.
    function handle(write, action) {
        return async (req, res) => {
            res.set("Cache-Control", "no-store");
            let conn;
            let pending = false;
            try {
                const { user_id: userId, role } = req.user || {};
                check(Number.isInteger(userId) && userId > 0, 401, "Please log in again.");
                check(role === "authority" || (!write && role === "admin"), 403, "Access denied.");
                if (write) {
                    conn = await pool.getConnection();
                    await conn.beginTransaction();
                    pending = true;
                }
                const db = conn || pool;
                const [[user]] = await db.execute(
                    `SELECT user_id FROM users WHERE user_id = ? AND is_active = 1
                     AND role_id = (SELECT role_id FROM roles WHERE role_name = ?)
                     ${write ? "FOR UPDATE" : ""}`, [userId, role]);
                check(user, 403, "Account inactive or role changed.");
                const { code = 200, ...data } = await action(db, req, userId);
                if (write) {
                    await conn.commit();
                    pending = false;
                }
                return res.status(code).json({ success: true, ...data });
            } catch (err) {
                if (pending) {
                    try { await conn.rollback(); }
                    catch { conn.destroy(); conn = null; }
                }
                if (err instanceof RequestError)
                    return res.status(err.status).json({ success: false, message: err.message });
                if (err.code === "ER_DUP_ENTRY")
                    return res.status(409).json({ success: false, message: "Duplicate team or assignment conflict. Refresh the list." });
                if (["ER_LOCK_DEADLOCK","ER_LOCK_WAIT_TIMEOUT"].includes(err.code))
                    return res.status(409).json({ success: false, message: "Another update is in progress. Refresh before retrying." });
                console.error("Dispatch request failed:", err.code || err.name);
                return res.status(500).json({ success: false, message: "Dispatch request failed. Check the current records." });
            } finally {
                conn?.release();
            }
        };
    }

    async function departments(db) {
        const [departments] = await db.execute(
            "SELECT department_code, department_name FROM dispatch_departments ORDER BY department_code");
        return { departments };
    }

    async function queue(db, req) {
        const code = await filterCode(db, req);
        const [rows] = await db.execute(
            `SELECT q.report_id, q.title, q.severity, q.location, q.report_status, q.category_name,
                    q.department_code, p.department_name, a.dispatch_id, a.status AS dispatch_status,
                    a.team_id, t.team_name
             FROM dmeas_dispatch_queue q
             JOIN dispatch_departments p ON p.department_code = q.department_code
             LEFT JOIN incident_dispatches a ON a.report_id = q.report_id AND a.report_slot = 1
             LEFT JOIN response_teams t ON t.team_id = a.team_id
             ${code ? "WHERE q.department_code = ?" : ""}
             ORDER BY CASE q.severity WHEN 'critical' THEN 1 WHEN 'high' THEN 2
                      WHEN 'medium' THEN 3 ELSE 4 END, q.report_id ASC`, code ? [code] : []);
        return { reports: rows.map(row => ({
            ...row, can_dispatch: row.report_status === "verified" && row.dispatch_id === null
        })) };
    }

    async function teams(db, req) {
        const code = await filterCode(db, req);
        const [rows] = await db.execute(
            `SELECT t.team_id, t.department_code, t.team_name, t.is_active, a.dispatch_id,
                    CASE WHEN a.dispatch_id IS NOT NULL THEN 'busy'
                         WHEN t.is_active = 0 THEN 'inactive' ELSE 'available' END AS availability
             FROM response_teams t
             LEFT JOIN incident_dispatches a ON a.team_id = t.team_id AND a.busy_slot = 1
             ${code ? "WHERE t.department_code = ?" : ""}
             ORDER BY t.department_code, t.team_id`, code ? [code] : []);
        return { teams: rows.map(row => ({ ...row, is_active: Number(row.is_active) === 1 })) };
    }

    async function createTeam(db, req, userId) {
        const b = jsonBody(req, ["department_code", "team_name"]);
        const name = requiredText(b.team_name, "team_name", 100);
        const code = await existingDepartment(db, b.department_code);
        const [result] = await db.execute(
            "INSERT INTO response_teams (department_code, team_name, created_by) VALUES (?, ?, ?)",
            [code, name, userId]);
        return { code: 201, team_id: result.insertId, department_code: code, team_name: name };
    }

    async function lockTeam(db, teamId) {
        const [[row]] = await db.execute(
            "SELECT team_id, department_code, is_active FROM response_teams WHERE team_id = ? FOR UPDATE",
            [teamId]);
        check(row, 404, "Response team not found.");
        return row;
    }
    async function requireFree(db, teamId) {
        const [busy] = await db.execute(
            "SELECT dispatch_id FROM incident_dispatches WHERE team_id = ? AND busy_slot = 1 FOR UPDATE",
            [teamId]);
        check(!busy.length, 409, "Team already busy. Complete or cancel the current dispatch first.");
    }

    async function setTeamActive(db, req) {
        const id = urlId(req.params.team_id);
        const { is_active } = jsonBody(req, ["is_active"]);
        check(typeof is_active === "boolean", 400, "Use a boolean for is_active.");
        await lockTeam(db, id);
        if (!is_active) await requireFree(db, id);
        await db.execute("UPDATE response_teams SET is_active = ? WHERE team_id = ?", [Number(is_active),id]);
        return { team_id: id, is_active };
    }

    async function assignments(db, req) {
        const q = req.query || {};
        check(Object.keys(q).every(k => k === "report_id"), 400, "Filter by report_id.");
        const id = q.report_id === undefined ? null : urlId(q.report_id);
        const [rows] = await db.execute(
            `SELECT a.dispatch_id, a.report_id, r.title, t.department_code, a.team_id, t.team_name,
                    a.status, a.notes, a.dispatched_by, a.updated_by, a.dispatched_at, a.en_route_at,
                    a.on_scene_at, a.completed_at, a.cancelled_at, a.cancellation_reason
             FROM incident_dispatches a JOIN response_teams t ON a.team_id = t.team_id
             JOIN disaster_reports r ON r.report_id = a.report_id
             ${id ? "WHERE a.report_id = ?" : ""} ORDER BY a.dispatch_id DESC`, id ? [id] : []);
        return { assignments: rows };
    }

    async function assign(db, req, userId) {
        const b = jsonBody(req, ["report_id", "team_id", "notes"]);
        const reportId = positiveId(b.report_id);
        const teamId = positiveId(b.team_id);
        const notes = b.notes === undefined ? null : requiredText(b.notes, "notes", 500);

        const [[report]] = await db.execute(
            "SELECT status FROM disaster_reports WHERE report_id = ? FOR UPDATE", [reportId]);
        check(report, 404, "Report not found.");
        check(report.status === "verified", 409, "Only verified reports can receive a new dispatch.");
        const [[route]] = await db.execute(
            "SELECT department_code FROM dmeas_dispatch_queue WHERE report_id = ?", [reportId]);
        check(route, 409, "Report is no longer in the dispatch queue.");
        const team = await lockTeam(db, teamId);
        check(team.department_code === route.department_code, 409, "Choose a team from " + route.department_code + ".");
        check(Number(team.is_active) === 1, 409, "This team is inactive.");
        const [previous] = await db.execute(
            "SELECT dispatch_id FROM incident_dispatches WHERE report_id = ? AND report_slot = 1 FOR UPDATE",
            [reportId]);
        check(!previous.length, 409, "This report already has a current or completed dispatch.");
        await requireFree(db, teamId);

        const [created] = await db.execute(
            `INSERT INTO incident_dispatches (report_id, team_id, notes, dispatched_by, updated_by)
             VALUES (?, ?, ?, ?, ?)`, [reportId, teamId, notes, userId, userId]);
        return { code: 201, dispatch_id: created.insertId, report_id: reportId,
            team_id: teamId, department_code: route.department_code, status: "dispatched" };
    }

    async function changeStatus(db, req, userId) {
        const id = urlId(req.params.dispatch_id);
        const b = jsonBody(req, ["status", "cancellation_reason"]);
        const target = b.status;
        check(typeof target === "string" && Object.hasOwn(timeColumn, target),
            400, "Use en_route, on_scene, completed or cancelled.");
        check(target === "cancelled" || b.cancellation_reason === undefined, 400,
            "Only a cancellation can include a cancellation reason.");
        const reason = target === "cancelled"
            ? requiredText(b.cancellation_reason, "cancellation_reason", 500) : null;
        const [[current]] = await db.execute(
            "SELECT status FROM incident_dispatches WHERE dispatch_id = ? FOR UPDATE", [id]);
        check(current, 404, "Dispatch not found.");
        check(states[current.status].includes(target), 409,
            "Cannot move from " + current.status + " to " + target + ".");

        // Column names come only from the fixed timeColumn map. Values are bound.
        const [result] = await db.execute(
            `UPDATE incident_dispatches SET status = ?, updated_by = ?,
                    ${timeColumn[target]} = CURRENT_TIMESTAMP, cancellation_reason = ?
             WHERE dispatch_id = ? AND status = ?`, [target, userId, reason, id, current.status]);
        check(result.affectedRows === 1, 409, "Dispatch changed. Refresh the current record.");
        return { dispatch_id: id, status: target };
    }

    return {
        departments: handle(false, departments), queue: handle(false, queue),
        teams: handle(false, teams), assignments: handle(false, assignments),
        createTeam: handle(true, createTeam), setTeamActive: handle(true, setTeamActive),
        assign: handle(true, assign), changeStatus: handle(true, changeStatus)
    };
}

module.exports = { createDispatchController };
