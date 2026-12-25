// Reuse the same Haversine calculation as Step 59. Distances are in km.
const { distanceKm } = require("./alertController");

const allRoles = ["civilian", "authority", "admin"];
const fields = ["shelter_name", "address", "latitude", "longitude", "capacity",
    "occupied", "is_open", "evacuation_info"];
const columns = "shelter_id, " + fields.join(", ") + ", revision, updated_at";
const hasRoom = "is_open = 1 AND occupied < capacity";
const officerSource = `FROM users u JOIN roles r ON r.role_id = u.role_id
    WHERE u.user_id = ? AND u.is_active = 1 AND r.role_name = 'authority'`;
const activeAuthority = "SELECT u.user_id " + officerSource;
const maxInt = 2147483647;

function fail(res, code, message) {
    return res.status(code).json({ success: false, message });
}

function positiveId(value) {
    return typeof value === "string" && /^[1-9][0-9]{0,9}$/.test(value)
        && Number(value) <= maxInt ? Number(value) : null;
}

function validPoint(lat, lon) {
    return Number.isFinite(lat) && Math.abs(lat) <= 90
        && Number.isFinite(lon) && Math.abs(lon) <= 180;
}

// mysql2 returns DECIMAL values as strings and TINYINT(1) as a number.
function fromRow(row) {
    return { ...row, latitude: Number(row.latitude), longitude: Number(row.longitude),
        is_open: Number(row.is_open) === 1 };
}

function present(row, role) {
    const data = fromRow(row);
    const spaces = data.capacity - data.occupied;
    data.available_spaces = data.is_open ? spaces : 0;
    data.availability = !data.is_open ? "closed" : spaces === 0 ? "full" : "open";
    if (role === "civilian") {
        delete data.revision;
        delete data.occupied;
    }
    return data;
}

// Only the fields above are editable. Validate the combined record, because
// lowering capacity can conflict with an existing occupancy even in a PATCH.
function validate(body, existing) {
    if (!body || typeof body !== "object" || Array.isArray(body))
        return { error: "Send a JSON object." };
    const keys = Object.keys(body);
    const allowed = existing ? [...fields, "revision"] : fields;
    if (keys.some(key => !allowed.includes(key)))
        return { error: "Unexpected field. Use only the documented shelter fields." };
    if (existing && !keys.some(key => fields.includes(key)))
        return { error: "Include at least one field to change." };
    if (keys.includes("latitude") !== keys.includes("longitude"))
        return { error: "Supply latitude and longitude together." };

    const data = { occupied: 0, is_open: false, ...existing, ...body };
    for (const [field, max] of [["shelter_name",100], ["address",255], ["evacuation_info",1000]]) {
        const value = data[field];
        if (typeof value !== "string" || !value.trim() || value.trim().length > max)
            return { error: field + " must contain 1 to " + max + " characters." };
        data[field] = value.trim();
    }
    if (!validPoint(data.latitude, data.longitude))
        return { error: "Use numeric latitude from -90 to 90 and longitude from -180 to 180." };
    if (!Number.isInteger(data.capacity) || data.capacity < 1 || data.capacity > maxInt)
        return { error: "Capacity must be a positive whole number." };
    if (!Number.isInteger(data.occupied) || data.occupied < 0 || data.occupied > data.capacity)
        return { error: "Occupied must be a whole number between 0 and capacity." };
    if (typeof data.is_open !== "boolean")
        return { error: "Use true or false for is_open." };
    // Match the order of the fixed SQL column list. Never build SQL from input keys.
    const values = fields.map(key => {
        if (key === "latitude" || key === "longitude") return data[key].toFixed(8);
        return key === "is_open" ? Number(data[key]) : data[key];
    });
    return { values };
}

function createShelterController(db) {
    function protect(roles, action) {
        return async (req, res) => {
            res.set("Cache-Control", "no-store");
            const { user_id: userId, role } = req.user || {};
            if (!Number.isInteger(userId) || userId < 1) return fail(res, 401, "Please log in.");
            if (!roles.includes(role)) return fail(res, 403, "Access denied.");
            try {
                const [[account]] = await db.execute(
                    `SELECT r.role_name FROM users u JOIN roles r ON r.role_id = u.role_id
                     WHERE u.user_id = ? AND u.is_active = 1`, [userId]);
                if (!account || account.role_name !== role)
                    return fail(res, 403, "Inactive account or changed role. Please log in again.");
                return await action(req, res, userId, role);
            } catch (error) {
                if (error.code === "ER_DUP_ENTRY")
                    return fail(res, 409, "A shelter with this name and address already exists.");
                console.error("Shelter request failed:", error.code || error.name);
                return fail(res, 500, "Unable to complete the shelter request.");
            }
        };
    }

    async function create(req, res, userId) {
        const { error, values } = validate(req.body);
        if (error) return fail(res, 400, error);
        // Check authority access again in the same statement as the write.
        const [result] = await db.execute(
            `INSERT INTO shelters (${fields.join(", ")}, created_by, updated_by)
             SELECT ?, ?, ?, ?, ?, ?, ?, ?, u.user_id, u.user_id ${officerSource}`,
            [...values, userId]);
        if (!result.affectedRows) return fail(res, 403, "Active authority account required.");
        return res.status(201).json({ success: true, shelter_id: result.insertId, revision: 1 });
    }

    async function list(req, res, userId, role) {
        const filter = role === "civilian" ? "WHERE " + hasRoom : "";
        const [rows] = await db.execute(
            `SELECT ${columns} FROM shelters ${filter} ORDER BY shelter_name, shelter_id`);
        return res.status(200).json({ success: true, shelters: rows.map(row => present(row, role)) });
    }

    async function detail(req, res, userId, role) {
        const id = positiveId(req.params.shelter_id);
        if (!id) return fail(res, 400, "Invalid shelter ID.");
        const filter = role === "civilian" ? " AND " + hasRoom : "";
        const [[row]] = await db.execute(
            `SELECT ${columns} FROM shelters WHERE shelter_id = ?${filter}`, [id]);
        if (!row) return fail(res, 404, "Shelter not found or unavailable.");
        return res.status(200).json({ success: true, shelter: present(row, role) });
    }

    async function update(req, res, userId) {
        const id = positiveId(req.params.shelter_id);
        if (!id) return fail(res, 400, "Invalid shelter ID.");
        const revision = req.body?.revision;
        if (!Number.isInteger(revision) || revision < 1 || revision > maxInt)
            return fail(res, 400, "Send the current numeric revision from the shelter details.");

        const [[row]] = await db.execute(`SELECT ${columns} FROM shelters WHERE shelter_id = ?`, [id]);
        if (!row) return fail(res, 404, "Shelter not found.");
        const conflict = "Shelter changed. Reload its details and review the current revision.";
        if (row.revision !== revision) return fail(res, 409, conflict);
        const { error, values } = validate(req.body, fromRow(row));
        if (error) return fail(res, 400, error);

        // The revision condition prevents two officers editing the same version
        // from silently overwriting each other's head counts.
        const [result] = await db.execute(
            `UPDATE shelters SET ${fields.map(key => key + " = ?").join(", ")},
                    updated_by = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
             WHERE shelter_id = ? AND revision = ? AND EXISTS (${activeAuthority})`,
            [...values, userId, id, revision, userId]);
        if (!result.affectedRows) {
            const [staff] = await db.execute(activeAuthority, [userId]);
            if (!staff.length) return fail(res, 403, "Active authority account required.");
            return fail(res, 409, conflict);
        }
        return res.status(200).json({ success: true, shelter_id: id, revision: revision + 1 });
    }

    async function nearby(req, res, userId) {
        const query = req.query || {};
        if (Object.keys(query).some(key => !["people", "radius_km"].includes(key)))
            return fail(res, 400, "Use only people and radius_km. Your location comes from your profile.");
        const people = query.people === undefined ? 1 : positiveId(query.people);
        if (!people) return fail(res, 400, "People must be a positive whole number.");
        let radius = Infinity;
        if (query.radius_km !== undefined) {
            const value = query.radius_km;
            if (typeof value !== "string" || !/^\d{1,5}(\.\d{1,3})?$/.test(value)
                || Number(value) <= 0 || Number(value) > 20050)
                return fail(res, 400, "Use a positive radius up to 20050 km with up to 3 decimals.");
            radius = Number(value);
        }

        const [[point]] = await db.execute(
            "SELECT latitude, longitude FROM civilian_locations WHERE user_id = ?", [userId]);
        if (!point || point.latitude == null || point.longitude == null
            || !String(point.latitude).trim() || !String(point.longitude).trim()
            || !validPoint(Number(point.latitude), Number(point.longitude)))
            return fail(res, 409, "Save a valid location using PUT /api/locations/me first.");

        const [rows] = await db.execute(
            `SELECT ${columns} FROM shelters WHERE is_open = 1 AND capacity - occupied >= ?`, [people]);
        // Filter and order using full precision. Round only the displayed distance.
        const shelters = rows.map(row => {
            const item = present(row, "civilian");
            item.distance_km = distanceKm(Number(point.latitude), Number(point.longitude),
                item.latitude, item.longitude);
            return item;
        }).filter(item => item.distance_km <= radius)
            .sort((a, b) => a.distance_km - b.distance_km || a.shelter_id - b.shelter_id)
            .map(item => ({ ...item, distance_km: Number(item.distance_km.toFixed(3)) }));

        return res.status(200).json({
            success: true, people, nearest_shelter_id: shelters[0]?.shelter_id ?? null,
            distance_type: "straight_line_km", shelters
        });
    }

    return {
        create: protect(["authority"], create),
        list: protect(allRoles, list),
        detail: protect(allRoles, detail),
        update: protect(["authority"], update),
        nearby: protect(["civilian"], nearby)
    };
}

module.exports = { createShelterController };
