// This middleware runs AFTER the existing JWT verifier. It never decodes,
// signs, stores or prints the raw token. The existing verifier must set req.user.
const operations = [
    ["PUT", /^\/api\/dispatch\/assignments\/(\d+)\/location\/?$/i, "team_position_updated"],
    ["POST", /^\/api\/disasters\/(\d+)\/messages\/?$/i, "message_posted"],
    ["POST",  /^\/api\/disasters\/report\/?$/i, "report_created"],
    ["PATCH", /^\/api\/disasters\/(\d+)\/review\/?$/i, "report_reviewed"],
    ["POST",  /^\/api\/alerts\/?$/i, "alert_created"],
    ["PATCH", /^\/api\/alerts\/(\d+)\/cancel\/?$/i, "alert_cancelled"],
    ["POST",  /^\/api\/shelters\/?$/i, "shelter_created"],
    ["PATCH", /^\/api\/shelters\/(\d+)\/?$/i, "shelter_updated"],
    ["POST",  /^\/api\/dispatch\/teams\/?$/i, "team_created"],
    ["PATCH", /^\/api\/dispatch\/teams\/(\d+)\/?$/i, "team_updated"],
    ["POST",  /^\/api\/dispatch\/assignments\/?$/i, "dispatch_created"],
    ["PATCH", /^\/api\/dispatch\/assignments\/(\d+)\/status\/?$/i, "dispatch_updated"],
    ["PATCH", /^\/api\/status\/(\d+)\/?$/i, "incident_updated"]
];
const auditAttached = Symbol("auditAttached");

function logOperation(db, req, res, actor) {
    // A fixed allowlist ensures URLs, query strings, coordinates, headers and
    // request bodies never get copied into the log. Only success is recorded.
    const path = (req.originalUrl || "").split("?")[0];
    const rule = operations.find(([method,pattern]) => req.method === method && pattern.test(path));
    if (!rule || res[auditAttached]) return;
    res[auditAttached] = true;
    const id = rule[1].exec(path)[1];
    res.once("finish", async () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return;
        try {
            await db.execute(
                "INSERT INTO admin_activity_logs (actor_id, action_name, resource_id) VALUES (?, ?, ?)",
                [actor, rule[2], id === undefined ? null : Number(id)]);
        } catch (err) {
            // The original request has already completed. An optional operational
            // log failure must not cause a client to repeat the operation.
            console.error("Activity log failed:", err.code || err.name);
        }
    });
}

function createAccountGuard(db) {
    async function checkLogin(req, res, next) {
        const email = req.body?.email;
        if (typeof email !== "string" || !email.trim())
            return res.status(400).json({success:false,message:"Enter a valid email."});
        try {
            const [[account]] = await db.execute(
                "SELECT is_active FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1",
                [email.trim()]);
            if (account && Number(account.is_active) !== 1)
                return res.status(401).json({success:false,message:"Invalid email or password."});
        } catch (error) {
            console.error("Login status check failed:", error.code || error.name);
            return res.status(503).json({success:false,message:"Unable to check account status."});
        }
        // The existing login controller still checks the password and issues the JWT.
        return next();
    }

    function protect(verifyToken) {
        if (typeof verifyToken !== "function")
            throw new TypeError("Place the Step 64 export after your original authMiddleware export.");
        return function authenticateActiveAccount(req, res, next) {
            return verifyToken(req, res, async error => {
                if (error) return next(error);
                const { user_id:id, role, iat } = req.user || {};
                if (!Number.isInteger(id) || id <= 0)
                    return res.status(401).json({success:false,message:"Please log in again."});
                let account;
                try {
                    const [rows] = await db.execute(
                        `SELECT u.is_active, r.role_name,
                            COALESCE((SELECT MAX(l.revoked_through) FROM admin_activity_logs l
                                      WHERE l.target_user_id = u.user_id),0) AS cutoff
                         FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.user_id = ?`, [id]);
                    account = rows[0];
                } catch (err) {
                    console.error("Account check failed:", err.code || err.name);
                    return res.status(503).json({success:false,message:"Unable to check account status."});
                }
                if (!account || Number(account.is_active) !== 1)
                    return res.status(403).json({success:false,message:"Account unavailable."});
                const cutoff = Number(account.cutoff);
                if (account.role_name !== role || (cutoff > 0 && (!Number.isInteger(iat) || iat <= cutoff)))
                    return res.status(401).json({success:false,message:"Account changed. Please log in again."});
                logOperation(db, req, res, id);
                return next();
            });
        };
    }
    return {checkLogin,protect};
}

// Keep the wrapper easy to install without modifying the original JWT logic.
function protect(verifyToken) {
    return createAccountGuard(require("../config/db")).protect(verifyToken);
}
module.exports = { createAccountGuard, protect };
