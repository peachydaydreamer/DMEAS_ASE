// Haversine distance in kilometres. Keep full precision for the radius check.
function distanceKm(lat1, lon1, lat2, lon2) {
    const rad = Math.PI / 180;
    const a = Math.sin((lat2 - lat1) * rad / 2) ** 2
        + Math.cos(lat1 * rad) * Math.cos(lat2 * rad)
        * Math.sin((lon2 - lon1) * rad / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

function validPoint(lat, lon) {
    return Number.isFinite(lat) && Math.abs(lat) <= 90
        && Number.isFinite(lon) && Math.abs(lon) <= 180;
}

async function createAlert(db, req, res) {
    const fail = (code, message) => res.status(code).json({ success: false, message });
    const id = req.user?.user_id;
    if (!Number.isInteger(id) || id < 1) return fail(401, "Please log in again.");
    if (req.user.role !== "authority") return fail(403, "Authority access required.");

    const b = req.body ?? {};
    const { report_id, radius_km, duration_minutes } = b;
    if (!Number.isInteger(report_id) || report_id < 1 || report_id > 2147483647)
        return fail(400, "Invalid report_id.");
    if (!Number.isFinite(radius_km) || radius_km < 0.01 || radius_km > 9999.99
        || Number(radius_km.toFixed(2)) !== radius_km)
        return fail(400, "Use 0.01 to 9999.99 km, up to two decimal places.");
    if (!Number.isInteger(duration_minutes) || duration_minutes < 1 || duration_minutes > 1440)
        return fail(400, "Use a whole number of minutes from 1 to 1440.");

    const fields = [b.title, b.message, b.safety_instructions];
    if (fields.some(s => typeof s !== "string" || !s.trim() || Buffer.byteLength(s) > 65535)
        || b.title.length > 150)
        return fail(400, "Provide a title (max 150 characters), message and safety instructions.");

    let conn;
    let pending = false;
    try {
        conn = await db.getConnection();
        await conn.beginTransaction();
        pending = true;

        const [staff] = await conn.execute(
            `SELECT user_id FROM users WHERE user_id = ? AND is_active = 1
             AND role_id = (SELECT role_id FROM roles WHERE role_name = 'authority')
             FOR UPDATE`, [id]);
        if (!staff.length) return fail(403, "Active authority account required.");

        // Lock this report so two requests cannot issue the same active alert.
        const [[report]] = await conn.execute(
            `SELECT status, severity, location, latitude, longitude
             FROM disaster_reports WHERE report_id = ? FOR UPDATE`, [report_id]);
        if (!report) return fail(404, "Report not found.");
        if (report.status !== "verified") return fail(409, "Report must be verified.");

        let { latitude, longitude } = report;
        if (latitude == null && longitude == null) {
            if (!validPoint(b.latitude, b.longitude))
                return fail(400, "This report needs numeric latitude and longitude.");
            latitude = b.latitude.toFixed(8);
            longitude = b.longitude.toFixed(8);
        } else if (b.latitude !== undefined || b.longitude !== undefined) {
            return fail(400, "Remove the coordinates. This report already has a location.");
        }
        if (latitude == null || longitude == null || !validPoint(+latitude, +longitude))
            return fail(409, "Check the report coordinates.");

        const [active] = await conn.execute(
            `SELECT alert_id FROM emergency_alerts WHERE report_id = ?
             AND cancelled_at IS NULL AND expires_at > CURRENT_TIMESTAMP
             LIMIT 1 FOR UPDATE`, [report_id]);
        if (active.length) return fail(409, "This report already has an active alert.");

        const delivery = await deliver(conn, report_id, id, report, fields, latitude, longitude, radius_km, duration_minutes);
        await conn.commit();
        pending = false;
        return res.status(201).json({
            success: true, ...delivery
        });
    } catch (error) {
        console.error("Create alert failed:", error.code || error.name);
        return fail(500, "Could not save alert. Check the database before retrying.");
    } finally {
        if (pending) {
            try { await conn.rollback(); }
            catch { conn.destroy(); conn = null; }
        }
        conn?.release();
    }
}

// Both an initial verification and an officer follow-up share these writes.
// The caller holds a lock on the report and owns the transaction.
async function deliver(conn, report_id, id, report, fields, latitude, longitude, radius_km, duration_minutes) {
        const [alert] = await conn.execute(
            `INSERT INTO emergency_alerts
             (report_id, issued_by, title, message, safety_instructions, severity,
              location, latitude, longitude, radius_km, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TIMESTAMPADD(MINUTE, ?, CURRENT_TIMESTAMP))`,
            [report_id, id, ...fields.map(s => s.trim()), report.severity,
             report.location, latitude, longitude, radius_km, duration_minutes]);

        const [people] = await conn.execute(
            `SELECT l.user_id, l.latitude, l.longitude FROM civilian_locations l
             JOIN users u ON u.user_id = l.user_id
             JOIN roles r ON r.role_id = u.role_id
             WHERE r.role_name = 'civilian' AND u.is_active = 1
             AND l.notifications_enabled = 1`);

        const rows = people.filter(p =>
            distanceKm(+latitude, +longitude, +p.latitude, +p.longitude) <= radius_km
        ).map(p => [p.user_id, alert.insertId]);

        if (rows.length) {
            await conn.query("INSERT INTO notifications (user_id, alert_id) VALUES ?", [rows]);
        }
        // Simulated SMS. A failure here must never stop the alert itself.
        for (const [userId] of rows) {
            try {
                const [[u]] = await conn.execute('SELECT phone_number FROM users WHERE user_id = ?', [userId]);
                require('../config/sms')(u?.phone_number, `DMEAS ALERT: ${report.severity} at ${report.location}. Open DMEAS for safety instructions.`);
            } catch { /* SMS is best effort */ }
        }

        return {alert_id:alert.insertId, notifications_created:rows.length};
}

async function alertOnVerification(conn, reportId, officer) {
    const [[row]]=await conn.execute(
      'SELECT location,latitude,longitude,severity FROM disaster_reports WHERE report_id=?',[reportId]);
    const radius={low:2, medium:5, high:10, critical:20}[row.severity];
    const fields=[row.severity.toUpperCase()+' severity incident',
      'An officer verified an incident near '+row.location+'.',
      'Follow instructions from officers. Open the incident timeline for updates.'];
    const result=await deliver(conn,reportId,officer,row,fields,row.latitude,row.longitude,radius,60);
    return {...result,radius_km:radius};
}
module.exports={createAlert,distanceKm,alertOnVerification};
