const bcrypt = require("bcryptjs");
const db = require("../config/db");

const register = async (req, res) => {
    try {
        const { full_name, email, password, phone_number } = req.body;

        // Validate required fields
        if (
            typeof full_name !== "string" ||
            !full_name.trim() ||
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Please fill in all required fields"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        // Validate email
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Invalid email address"
            });
        }

        // Validate password
        if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
            return res.status(400).json({
                success: false,
                message: "Password must contain at least 8 characters and no more than 72 bytes"
            });
        }

        // Check whether email already exists
        const [existingUser] = await db.query(
            "SELECT user_id FROM users WHERE email = ?",
            [normalizedEmail]
        );

        if (existingUser.length > 0) {
            return res.status(409).json({
                success: false,
                message: "Email already registered"
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 12);

        // Get civilian role
        const [roles] = await db.query(
            "SELECT role_id FROM roles WHERE role_name = ?",
            ["civilian"]
        );

        if (roles.length === 0) {
            return res.status(500).json({
                success: false,
                message: "User role not configured"
            });
        }

        // Insert new user
        const [result] = await db.query(
            `INSERT INTO users
            (full_name, email, password_hash, phone_number, role_id)
            VALUES (?, ?, ?, ?, ?)`,
            [
                full_name.trim(),
                normalizedEmail,
                hashedPassword,
                phone_number || null,
                roles[0].role_id
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Registration successful",
            user_id: result.insertId
        });

    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "Email already registered"
            });
        }

        console.error("Registration error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

module.exports = { register };