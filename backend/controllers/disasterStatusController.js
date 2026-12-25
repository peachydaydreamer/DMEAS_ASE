// Step 63. Review status, team progress and public incident milestones have
// different meanings. Keep the existing verification and dispatch APIs intact.
const transitions = {
    start: ["under_investigation", "area_evacuated", "under_control"],
    under_investigation: ["area_evacuated", "under_control"],
    area_evacuated: ["under_control"],
    under_control: ["resolved"],
    resolved: []
};
const dispatchEvents = [
    ["dispatched_at", "response_dispatched"],
    ["en_route_at", "team_en_route"],
    ["on_scene_at", "team_on_scene"],
    ["completed_at", "team_completed"],
    ["cancelled_at", "dispatch_cancelled"]
];

class StatusError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
function requireValue(value, code, message) {
    if (!value) throw new StatusError(code, message);
}
function readId(raw) {
    requireValue(typeof raw === "string" && /^[1-9][0-9]{0,9}$/.test(raw)
        && Number(raw) <= 2147483647, 400, "Invalid report ID.");
    return Number(raw);
}

// The displayed stage reflects team progress until an officer records a
// later incident milestone. Completing a team assignment does not close the report.
function summary(row) {
    const { report_id, title, severity, report_status, dispatch_status, latest_stage } = row;
    const teamStage = {
        dispatched: "response_dispatched", en_route: "team_en_route",
        on_scene: "team_on_scene", completed: "team_completed"
    };
    let current_stage;
    if (report_status === "pending") current_stage = "reported";
    else if (["rejected", "resolved"].includes(report_status)) current_stage = report_status;
    else if (["area_evacuated", "under_control", "resolved"].includes(latest_stage))
        current_stage = latest_stage;
    else current_stage = teamStage[dispatch_status] || latest_stage || report_status;
    return { report_id, title, severity, report_status, current_stage, dispatch_status };
}

async function visibleReports(db, user, id) {
    const conditions = [];
    const params = [];
    if (id !== undefined) { conditions.push("r.report_id = ?"); params.push(id); }
    if (user.role === "civilian") {
        // Access is based on the signed-in reporter or a notification already
        // delivered to this account. No caller-provided user ID is accepted.
        conditions.push(`(r.user_id = ? OR EXISTS (
            SELECT 1 FROM emergency_alerts a
            JOIN notifications n ON n.alert_id = a.alert_id
            WHERE a.report_id = r.report_id AND n.user_id = ?
        ))`);
        params.push(user.user_id, user.user_id);
    }
    const [rows] = await db.execute(
        `SELECT r.report_id, r.title, r.severity, r.status AS report_status,
                r.created_at, r.verified_at, d.status AS dispatch_status,
                (SELECT h.stage FROM disaster_status_history h
                 WHERE h.report_id = r.report_id ORDER BY h.status_id DESC LIMIT 1) AS latest_stage
         FROM disaster_reports r
         LEFT JOIN incident_dispatches d ON d.report_id = r.report_id AND d.report_slot = 1
         ${conditions.length ? "WHERE " + conditions.join(" AND ") : ""}
         ORDER BY r.report_id DESC`, params);
    return rows;
}

async function list(db, req) {
    const rows = await visibleReports(db, req.user);
    return { reports: rows.map(summary) };
}

async function timeline(db, req) {
    const id = readId(req.params.report_id);
    const [report] = await visibleReports(db, req.user, id);
    requireValue(report, 404, "Report not found.");

    // Select only public fields. Do not expose officer IDs, internal notes,
    // cancellation reasons, verification remarks or civilian contact details.
    const [reviews] = await db.execute(
        `SELECT decision, reviewed_at FROM disaster_verification_history
         WHERE report_id = ? ORDER BY reviewed_at`, [id]);
    const [dispatches] = await db.execute(
        `SELECT dispatched_at, en_route_at, on_scene_at, completed_at, cancelled_at
         FROM incident_dispatches WHERE report_id = ? ORDER BY dispatch_id`, [id]);
    const [updates] = await db.execute(
        `SELECT stage, public_message, recorded_at FROM disaster_status_history
         WHERE report_id = ? ORDER BY status_id`, [id]);

    const events = [];
    function add(stage, at, public_message = null) {
        if (at != null) events.push({ stage, at, public_message });
    }
    add("reported", report.created_at);
    for (const r of reviews) add(r.decision, r.reviewed_at);
    if (report.verified_at && !reviews.some(r => r.decision === "verified"))
        add("verified", report.verified_at);
    for (const row of dispatches)
        for (const [column, stage] of dispatchEvents) add(stage, row[column]);
    for (const row of updates) add(row.stage, row.recorded_at, row.public_message);

    // JavaScript's stable sort preserves source order for events within the same second.
    events.sort((a,b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    return { report: summary(report), timeline: events };
}

async function publish(db, req) {
    const id = readId(req.params.report_id);
    const b = req.body;
    requireValue(b && typeof b === "object" && !Array.isArray(b)
        && Object.keys(b).every(k => ["stage", "public_message"].includes(k)),
        400, "Send only stage and public_message.");
    const stage = b.stage;
    requireValue(typeof stage === "string" && stage !== "start" && Object.hasOwn(transitions,stage),
        400, "Use under_investigation, area_evacuated, under_control or resolved.");
    const message = typeof b.public_message === "string" ? b.public_message.trim() : "";
    requireValue(message && message.length <= 500, 400, "Provide a public message of 1 to 500 characters.");

    // Lock the same report row used by alert creation and dispatch assignment.
    const [[report]] = await db.execute(
        "SELECT status, verified_at FROM disaster_reports WHERE report_id = ? FOR UPDATE", [id]);
    requireValue(report, 404, "Report not found.");
    requireValue(report.status === "verified" || (report.status === "in_progress" && report.verified_at),
        409, "A verified, unresolved report is required.");

    const [[previous]] = await db.execute(
        `SELECT stage FROM disaster_status_history WHERE report_id = ?
         ORDER BY status_id DESC LIMIT 1 FOR UPDATE`, [id]);
    const last = previous?.stage || "start";
    requireValue(transitions[last]?.includes(stage), 409,
        "Current stage: " + last + ". Allowed next: " + (transitions[last]?.join(", ") || "none") + ".");

    if (stage === "resolved") {
        const [busy] = await db.execute(
            "SELECT dispatch_id FROM incident_dispatches WHERE report_id = ? AND busy_slot = 1 FOR UPDATE", [id]);
        requireValue(!busy.length, 409, "Complete or cancel the active team dispatch before resolution.");
        const [active] = await db.execute(
            `SELECT alert_id FROM emergency_alerts WHERE report_id = ?
             AND cancelled_at IS NULL AND expires_at > CURRENT_TIMESTAMP FOR UPDATE`, [id]);
        requireValue(!active.length, 409, "An alert is active. Wait for expiry or cancel it before resolution.");
    }

    const [result] = await db.execute(
        `INSERT INTO disaster_status_history (report_id, stage, public_message, updated_by)
         VALUES (?, ?, ?, ?)`, [id, stage, message, req.user.user_id]);
    if (stage === "resolved") {
        const [closed] = await db.execute(
            `UPDATE disaster_reports SET status = 'resolved'
             WHERE report_id = ? AND status IN ('verified','in_progress')`, [id]);
        requireValue(closed.affectedRows === 1, 409, "Report changed. Refresh the timeline.");
    }
    return { report_id: id, status_id: result.insertId, stage, public_message: message,
        report_status: stage === "resolved" ? "resolved" : report.status };
}

function createStatusController(pool) {
    // Keep each timeline read consistent and publish the history record and
    // final report status together in one MySQL transaction.
    function handler(action) {
        return async (req, res) => {
            res.set("Cache-Control", "no-store");
            const write = action === publish;
            let conn;
            let pending = false;
            try {
                const { user_id: id, role } = req.user || {};
                requireValue(Number.isInteger(id) && id > 0, 401, "Please sign in.");
                requireValue(write ? role === "authority" : ["authority","civilian","admin"].includes(role),
                    403, "Access denied.");
                requireValue(!Object.keys(req.query || {}).length, 400, "This endpoint takes no query parameters.");
                conn = await pool.getConnection();
                await conn.beginTransaction();
                pending = true;
                const [[account]] = await conn.execute(
                    `SELECT user_id FROM users WHERE user_id = ? AND is_active = 1
                     AND role_id = (SELECT role_id FROM roles WHERE role_name = ?)
                     ${write ? "FOR UPDATE" : ""}`, [id, role]);
                requireValue(account, 403, "Account inactive or role changed.");
                const data = await action(conn,req);
                await conn.commit();
                pending = false;
                return res.status(200).json({ success:true, ...data });
            } catch (error) {
                if (pending) {
                    try { await conn.rollback(); }
                    catch { conn.destroy(); conn = null; }
                }
                if (error instanceof StatusError)
                    return res.status(error.code).json({ success:false,message:error.message });
                if (["ER_DUP_ENTRY","ER_LOCK_DEADLOCK","ER_LOCK_WAIT_TIMEOUT"].includes(error.code))
                    return res.status(409).json({ success:false,message:"Refresh the report before retrying." });
                console.error("Disaster status request failed:", error.code || error.name);
                return res.status(500).json({ success:false,message:"Unable to process the status request." });
            } finally {
                conn?.release();
            }
        };
    }
    return { list:handler(list), timeline:handler(timeline), publish:handler(publish) };
}

module.exports = { createStatusController };
