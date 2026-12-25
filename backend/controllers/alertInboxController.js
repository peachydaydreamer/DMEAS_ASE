// Step 60. All times come from the database, just as in the Step 59 INSERT.
// MySQL computes status whenever a request arrives. No scheduler is required.
const active = "a.cancelled_at IS NULL AND a.expires_at > CURRENT_TIMESTAMP";
const status = `CASE
    WHEN a.cancelled_at IS NOT NULL THEN 'cancelled'
    WHEN a.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
    ELSE 'active' END`;

function parseId(value) {
    if (typeof value !== "string" || !/^[1-9][0-9]{0,9}$/.test(value)) return null;
    const id = Number(value);
    return id <= 2147483647 ? id : null;
}

function fail(res, code, message) {
    return res.status(code).json({ success: false, message });
}

function createInboxController(db) {
    // Confirm the current account because JWTs can outlive a role change.
    // The supplied user_id always comes from authenticateToken, never the body.
    function protect(roles, action) {
        return async (req, res) => {
            res.set("Cache-Control", "no-store");
            const { user_id: userId, role } = req.user || {};
            if (!Number.isInteger(userId) || userId < 1)
                return fail(res, 401, "Please log in again.");
            if (!roles.includes(role))
                return fail(res, 403, "This account cannot perform that action.");

            try {
                const [[account]] = await db.execute(
                    `SELECT r.role_name FROM users u
                     JOIN roles r ON r.role_id = u.role_id
                     WHERE u.user_id = ? AND u.is_active = 1`, [userId]);
                if (!account || account.role_name !== role)
                    return fail(res, 403, "Your account or role has changed. Please log in again.");

                return await action(req, res, userId, role);
            } catch (error) {
                console.error("Alert inbox error:", error.code || error.name);
                return fail(res, 500, "Unable to complete the alert request.");
            }
        };
    }

    // Civilians see alerts delivered to them. Staff see all current alerts.
    async function activeAlerts(req, res, userId, role) {
        const personal = role === "civilian";
        const own = personal
            ? "AND EXISTS (SELECT 1 FROM notifications n WHERE n.alert_id = a.alert_id AND n.user_id = ?)"
            : "";
        const [alerts] = await db.execute(
            `SELECT a.alert_id, a.report_id, a.title, a.message, a.safety_instructions,
                    a.severity, a.location, a.latitude, a.longitude, a.radius_km,
                    a.issued_at, a.expires_at
             FROM emergency_alerts a
             WHERE ${active} ${own}
             ORDER BY a.issued_at DESC, a.alert_id DESC`, personal ? [userId] : []);
        return res.status(200).json({ success: true, alerts });
    }

    // Retain history, but do not display superseded directions as current advice.
    async function myNotifications(req, res, userId) {
        const [notifications] = await db.execute(
            `SELECT n.notification_id, n.alert_id, n.created_at, n.read_at,
                    a.title, a.location, a.severity, a.issued_at, a.expires_at,
                    a.cancelled_at, ${status} AS status,
                    CASE WHEN ${active} THEN a.message ELSE NULL END AS message,
                    CASE WHEN ${active} THEN a.safety_instructions ELSE NULL END AS safety_instructions
             FROM notifications n
             JOIN emergency_alerts a ON a.alert_id = n.alert_id
             WHERE n.user_id = ?
             ORDER BY n.created_at DESC, n.notification_id DESC`, [userId]);
        return res.status(200).json({ success: true, notifications });
    }

    async function unreadCount(req, res, userId) {
        const [[row]] = await db.execute(
            `SELECT COUNT(*) AS unread_count
             FROM notifications n
             JOIN emergency_alerts a ON a.alert_id = n.alert_id
             WHERE n.user_id = ? AND n.read_at IS NULL AND ${active}`, [userId]);
        return res.status(200).json({ success: true, unread_count: Number(row.unread_count) });
    }

    async function markRead(req, res, userId) {
        const id = parseId(req.params.notification_id);
        if (!id) return fail(res, 400, "Invalid notification ID.");

        // The ownership condition belongs on both statements. A second click
        // preserves the first read time even when no row needs an update.
        await db.execute(
            `UPDATE notifications SET read_at = CURRENT_TIMESTAMP
             WHERE notification_id = ? AND user_id = ? AND read_at IS NULL`, [id, userId]);
        const [[row]] = await db.execute(
            `SELECT notification_id, read_at FROM notifications
             WHERE notification_id = ? AND user_id = ?`, [id, userId]);

        if (!row) return fail(res, 404, "Notification not found.");
        return res.status(200).json({ success: true, notification: row });
    }

    async function cancelAlert(req, res, userId) {
        const id = parseId(req.params.alert_id);
        if (!id) return fail(res, 400, "Invalid alert ID.");
        const input = req.body?.cancellation_reason;
        const reason = typeof input === "string" ? input.trim() : "";
        if (!reason || reason.length > 500)
            return fail(res, 400, "Provide a cancellation reason of 1 to 500 characters.");

        // An atomic conditional UPDATE prevents a second request from replacing
        // the original cancellation reason, author or time.
        const [result] = await db.execute(
            `UPDATE emergency_alerts
             SET cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ?, cancellation_reason = ?
             WHERE alert_id = ? AND cancelled_at IS NULL AND expires_at > CURRENT_TIMESTAMP
               AND EXISTS (SELECT 1 FROM users u JOIN roles r ON r.role_id = u.role_id
                           WHERE u.user_id = ? AND u.is_active = 1 AND r.role_name = 'authority')`,
            [userId, reason, id, userId]);
        if (result.affectedRows === 0) {
            const [[row]] = await db.execute(
                `SELECT ${status} AS status FROM emergency_alerts a WHERE a.alert_id = ?`, [id]);
            if (!row) return fail(res, 404, "Alert not found.");
            if (row.status === "active") return fail(res, 403, "Active authority account required.");
            return fail(res, 409, "This alert is already " + row.status + ".");
        }
        return res.status(200).json({ success: true, alert_id: id, status: "cancelled" });
    }

    return {
        activeAlerts: protect(["civilian", "authority", "admin"], activeAlerts),
        myNotifications: protect(["civilian"], myNotifications),
        unreadCount: protect(["civilian"], unreadCount),
        markRead: protect(["civilian"], markRead),
        cancelAlert: protect(["authority"], cancelAlert)
    };
}

module.exports = { createInboxController };
