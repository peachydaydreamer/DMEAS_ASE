const {alertOnVerification}=require("./alertController");
const db = require("../config/db");

// PATCH /api/disasters/:report_id/review
// Run authenticateToken and authorizeRoles("authority") before this handler.
async function reviewDisasterReport(req, res) {
    const reportIdText = req.params.report_id;
    const reviewerId = req.user?.user_id;
    const { decision, remarks } = req.body ?? {};

    if (!Number.isInteger(reviewerId) || reviewerId <= 0) {
        return res.status(401).json({ success: false, message: "Please log in again." });
    }

    if (req.user.role !== "authority") {
        return res.status(403).json({ success: false, message: "Authority access required." });
    }

    // The database uses a signed INT for report_id.
    if (!/^[1-9]\d{0,9}$/.test(reportIdText) || Number(reportIdText) > 2147483647) {
        return res.status(400).json({ success: false, message: "Invalid report ID." });
    }

    if (!["verified", "rejected"].includes(decision)) {
        return res.status(400).json({
            success: false,
            message: "Decision must be verified or rejected."
        });
    }

    const reason = typeof remarks === "string" ? remarks.trim() : "";
    if (!reason || Buffer.byteLength(reason, "utf8") > 65535) {
        return res.status(400).json({
            success: false,
            message: "Provide review remarks of up to 65,535 bytes."
        });
    }

    const reportId = Number(reportIdText);
    let connection;
    let transactionOpen = false;

    try {
        // Use one pooled connection so both writes belong to the same transaction.
        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionOpen = true;

        // A role or account status may have changed since the JWT was issued.
        const [activeReviewers] = await connection.execute(
            `SELECT user_id FROM users
             WHERE user_id = ? AND is_active = 1
               AND role_id = (SELECT role_id FROM roles WHERE role_name = 'authority')
             FOR UPDATE`,
            [reviewerId]
        );

        if (activeReviewers.length === 0) {
            await connection.rollback();
            transactionOpen = false;
            return res.status(403).json({
                success: false,
                message: "An active authority account is required."
            });
        }

        // Only the first request can change a pending report.
        // Rejections record their reviewer and time in the history table only.
        const [update] = await connection.execute(
            `UPDATE disaster_reports
             SET status = ?, verification_remarks = ?, verified_by = ?,
                 verified_at = CASE WHEN ? = 'verified' THEN CURRENT_TIMESTAMP ELSE NULL END
             WHERE report_id = ? AND status = 'pending'`,
            [decision, reason, decision === "verified" ? reviewerId : null, decision, reportId]
        );

        if (update.affectedRows === 0) {
            const [reports] = await connection.execute(
                "SELECT report_id FROM disaster_reports WHERE report_id = ?",
                [reportId]
            );
            await connection.rollback();
            transactionOpen = false;

            if (reports.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Disaster report not found."
                });
            }

            return res.status(409).json({
                success: false,
                message: "Only pending reports can be reviewed."
            });
        }

        // reviewed_at is populated by the database for both decisions.
        await connection.execute(
            `INSERT INTO disaster_verification_history
                (report_id, reviewed_by, decision, remarks)
             VALUES (?, ?, ?, ?)`,
            [reportId, reviewerId, decision, reason]
        );

        const delivery=decision==="verified"
            ? await alertOnVerification(connection,reportId,reviewerId) : null;
        await connection.commit();
        transactionOpen = false;

        return res.status(200).json({
            success: true,
            message: `Disaster report ${decision} successfully.`,
            report_id: reportId,
            delivery, status: decision
        });
    } catch (error) {
        if (transactionOpen) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                // Never put a connection with an uncertain transaction back in the pool.
                connection.destroy();
                connection = null;
                console.error("Review rollback failed:", rollbackError.code);
            }
        }

        console.error("Disaster review failed:", error.code || error.name);
        return res.status(500).json({
            success: false,
            message: "Unable to save the review. Check the report status before retrying."
        });
    } finally {
        connection?.release();
    }
}

module.exports = { reviewDisasterReport };
