// Step 64. Use an explicit field list so password hashes cannot enter a response.
const userFields = "u.user_id, u.full_name, u.email, r.role_name AS role, u.is_active";
const userTables = "FROM users u JOIN roles r ON r.role_id = u.role_id";
const manageable = ["civilian", "authority"];

class AdminError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
function check(valid, status, message) {
    if (!valid) throw new AdminError(status, message);
}
function numberParam(value, field, max = 2147483647) {
    check(typeof value === "string" && /^[1-9][0-9]{0,9}$/.test(value) && Number(value) <= max,
        400, "Invalid " + field + ".");
    return Number(value);
}
function queryOptions(req, allowed) {
    const q = req.query || {};
    check(Object.keys(q).every(key => [...allowed,"page","limit"].includes(key)),
        400, "Unknown filter.");
    const page = numberParam(q.page ?? "1","page",1000000);
    const limit = numberParam(q.limit ?? "20","limit",100);
    // Only validated integers are used for these SQL keywords and values.
    return { q, page, limit, range: "LIMIT " + limit + " OFFSET " + ((page-1)*limit) };
}
function formatUser(row) {
    return { ...row, is_active: Number(row.is_active) === 1 };
}
function validateChange(req, field) {
    const b = req.body;
    check(b && typeof b === "object" && !Array.isArray(b) &&
        Object.keys(b).every(k => k === field || k === "reason"), 400,
        "Only " + field + " and reason are accepted.");
    check(typeof b.reason === "string" && b.reason.trim() && b.reason.trim().length <= 255,
        400, "Provide a reason of 1 to 255 characters.");
    if (field === "is_active") check(typeof b.is_active === "boolean",400,"Use true or false for is_active.");
    else check(manageable.includes(b.role),400,"Select civilian or authority.");
    return { value:b[field], reason:b.reason.trim() };
}

function createAdminController(pool) {
    // Verify the live admin account even when a handler is invoked independently.
    // Each write holds row locks and commits its audit entry and change together.
    function handle(action, write = false) {
        return async (req, res) => {
            res.set("Cache-Control","no-store");
            let conn;
            let pending = false;
            try {
                const {user_id:actor,role} = req.user || {};
                check(Number.isInteger(actor) && actor > 0,401,"Please log in.");
                check(role === "admin",403,"Admin access required.");
                if (write) {
                    conn = await pool.getConnection();
                    await conn.beginTransaction();
                    pending = true;
                }
                const db = conn || pool;
                const [[account]] = await db.execute(
                    `SELECT user_id FROM users WHERE user_id = ? AND is_active = 1
                     AND role_id = (SELECT role_id FROM roles WHERE role_name = 'admin')
                     ${write ? "FOR UPDATE" : ""}`, [actor]);
                check(account,403,"Active admin account required.");

                const data = await action(db,req,actor);
                if (write) {
                    await conn.commit();
                    pending = false;
                }
                return res.status(200).json({success:true,...data});
            } catch (error) {
                if (pending) {
                    try { await conn.rollback(); }
                    catch { conn.destroy(); conn = null; }
                }
                if (error instanceof AdminError)
                    return res.status(error.status).json({success:false,message:error.message});
                if (["ER_LOCK_DEADLOCK","ER_LOCK_WAIT_TIMEOUT"].includes(error.code))
                    return res.status(409).json({success:false,message:"Account busy. Refresh before retrying."});
                console.error("Admin request failed:",error.code || error.name);
                return res.status(500).json({success:false,message:"Could not complete the admin request."});
            } finally {
                conn?.release();
            }
        };
    }

    async function summary(db) {
        const [rows] = await db.execute(
            `SELECT r.role_name AS role, COUNT(u.user_id) AS total,
                    SUM(CASE WHEN u.is_active = 1 THEN 1 ELSE 0 END) AS active
             FROM roles r LEFT JOIN users u ON u.role_id = r.role_id
             GROUP BY r.role_id, r.role_name ORDER BY r.role_name`);
        const by_role = rows.map(r=>({role:r.role, total:Number(r.total), active:Number(r.active),
            inactive:Number(r.total)-Number(r.active)}));
        const total = by_role.reduce((n,r)=>n+r.total,0);
        const active = by_role.reduce((n,r)=>n+r.active,0);
        return {total,active,inactive:total-active,by_role};
    }

    async function users(db,req) {
        const {q,page,limit,range} = queryOptions(req,["search","role","active"]);
        const where=[], args=[];
        if (q.search !== undefined) {
            check(typeof q.search === "string" && q.search.trim() && q.search.length <= 150,
                400,"Use 1 to 150 characters for search.");
            where.push("(INSTR(LOWER(u.full_name),LOWER(?)) > 0 OR INSTR(LOWER(u.email),LOWER(?)) > 0)");
            args.push(q.search.trim(),q.search.trim());
        }
        if (q.role !== undefined) {
            check(["civilian","authority","admin"].includes(q.role),400,"Unknown role.");
            where.push("r.role_name = ?");
            args.push(q.role);
        }
        if (q.active !== undefined) {
            check(["0","1"].includes(q.active),400,"Use active=0 or active=1.");
            where.push("u.is_active = ?");
            args.push(Number(q.active));
        }
        const filter = where.length ? " WHERE "+where.join(" AND ") : "";
        const [[count]] = await db.execute("SELECT COUNT(*) AS total "+userTables+filter,args);
        const [rows] = await db.execute(
            `SELECT ${userFields} ${userTables}${filter} ORDER BY u.user_id ASC ${range}`,args);
        return {page,limit,total:Number(count.total),users:rows.map(formatUser)};
    }

    async function detail(db,req) {
        const id=numberParam(req.params.user_id,"user ID");
        const [[row]]=await db.execute(
            `SELECT ${userFields} ${userTables} WHERE u.user_id = ?`,[id]);
        check(row,404,"User not found.");
        return {user:formatUser(row)};
    }

    async function change(db,req,actor,field) {
        const id=numberParam(req.params.user_id,"user ID");
        const {value,reason}=validateChange(req,field);
        check(id !== actor,403,"You cannot change your own account here.");
        const [[target]]=await db.execute(
            `SELECT u.is_active, r.role_name AS role ${userTables} WHERE u.user_id = ? FOR UPDATE`,[id]);
        check(target,404,"User not found.");
        check(manageable.includes(target.role),403,"Admin accounts are protected.");

        let before, after, action;
        if (field === "is_active") {
            const active=Number(target.is_active) === 1;
            check(active !== value,409,"Account already has that status.");
            before=active ? "active" : "inactive";
            after=value ? "active" : "inactive";
            action=value ? "account_activated" : "account_deactivated";
            await db.execute("UPDATE users SET is_active = ? WHERE user_id = ?",[Number(value),id]);
        } else {
            check(Number(target.is_active) === 1,409,"Reactivate this account before changing its role.");
            check(target.role !== value,409,"Account already has that role.");
            const [[next]]=await db.execute("SELECT role_id FROM roles WHERE role_name = ?",[value]);
            check(next,409,"The requested role is missing in the database.");
            before=target.role;
            after=value;
            action="role_changed";
            await db.execute("UPDATE users SET role_id = ? WHERE user_id = ?",[next.role_id,id]);
        }

        // JWT iat uses whole seconds. A token issued during the change second
        // is rejected as well. Sign in again after the second has passed.
        const cutoff=Math.floor(Date.now()/1000);
        const [log]=await db.execute(
            `INSERT INTO admin_activity_logs
             (actor_id, action_name, target_user_id, old_value, new_value, reason, revoked_through)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,[actor,action,id,before,after,reason,cutoff]);
        return {user_id:id, action:action, old_value:before, new_value:after, log_id:log.insertId};
    }

    async function logs(db,req) {
        const {q,page,limit,range}=queryOptions(req,["action","actor_id","target_user_id"]);
        const where=[], args=[];
        for (const field of ["actor_id","target_user_id"]) {
            if (q[field] !== undefined) {
                where.push(field+" = ?");
                args.push(numberParam(q[field],field));
            }
        }
        if (q.action !== undefined) {
            check(typeof q.action === "string" && /^[a-z_]{1,50}$/.test(q.action),400,"Invalid action.");
            where.push("action_name = ?");
            args.push(q.action);
        }
        const filter = where.length ? " WHERE "+where.join(" AND ") : "";
        const [[count]]=await db.execute("SELECT COUNT(*) AS total FROM admin_activity_logs"+filter,args);
        const [rows]=await db.execute(
            `SELECT log_id, actor_id, action_name, target_user_id, resource_id,
                    old_value, new_value, reason, created_at
             FROM admin_activity_logs${filter} ORDER BY log_id DESC ${range}`,args);
        return {page,limit,total:Number(count.total),logs:rows};
    }
    return {
        summary:handle(summary),users:handle(users),detail:handle(detail),logs:handle(logs),
        setStatus:handle((db,req,actor)=>change(db,req,actor,"is_active"),true),
        setRole:handle((db,req,actor)=>change(db,req,actor,"role"),true)
    };
}

module.exports = {createAdminController};
