const db = require("../config/db");
const fs = require("fs");
const path = require ("path")

// Submit a new disaster report
const createDisasterReport = async (req, res) => {

    const cleanupUpload = () => {
        if (req.file) {
            fs.unlink(req.file.path, (err) => {
                if (err && err.code !== "ENOENT") {
                    console.error("File cleanup error:", err);
                }
            });
        }
    };

    try {
        const {
            category_id,
            title,
            description,
            severity,
            location,
            latitude,
            longitude
        } = req.body;

        const media_url = req.file
            ? req.file.filename
            : null;

        const user_id = req.user.user_id;

        // Validate required fields
        if (
            !category_id ||
            !title ||
            !description ||
            !severity ||
            !location
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide all required fields."
            });
        }

        // Validate severity level
        const validSeverities = [
            "low",
            "medium",
            "high",
            "critical"
        ];

        if (!validSeverities.includes(severity)) {
            return res.status(400).json({
                success: false,
                message: "Invalid severity level."
            });
        }

        // Check whether the category exists
        const [categories] = await db.query(
            "SELECT category_id FROM disaster_categories WHERE category_id = ?",
            [category_id]
        );

        if (categories.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid disaster category."
            });
        }

        const hasLatitude =
            latitude !== undefined &&
            latitude !== null &&
            String(latitude).trim() !== "";

        const hasLongitude =
            longitude !== undefined &&
            longitude !== null &&
            String(longitude).trim() !== "";

        if (hasLatitude !== hasLongitude) {
            cleanupUpload();

            return res.status(400).json({
                success: false,
                message: "Both latitude and longitude must be provided."
            });
        }

        if (hasLatitude && hasLongitude) {
            const lat = Number(latitude);
            const lng = Number(longitude);

            if (
                !Number.isFinite(lat) ||
                !Number.isFinite(lng) ||
                lat < -90 ||
                lat > 90 ||
                lng < -180 ||
                lng > 180
            ) {
                cleanupUpload();

                return res.status(400).json({
                    success: false,
                    message: "Invalid GPS coordinates."
                });
            }
        }

        const validatedLatitude = hasLatitude
            ? Number(latitude)
            : null;

        const validatedLongitude = hasLongitude
            ? Number(longitude)
            : null;

        // Insert disaster report into database
        const [result] = await db.query(
            `INSERT INTO disaster_reports
            (user_id, category_id, title, description,
            severity, location, latitude, longitude,
            media_url, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                user_id,
                category_id,
                title,
                description,
                severity,
                location,
                validatedLatitude,
                validatedLongitude,
                media_url ?? null,
                "pending"
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Disaster report submitted successfully.",
            report_id: result.insertId,
            status: "pending"
        });

    } catch (error) {
        console.error("Disaster reporting error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
};

// Retrieve all disaster categories
const getDisasterCategories = async (req, res) => {
    try {
        const [categories] = await db.query(
            "SELECT * FROM disaster_categories ORDER BY category_name ASC"
        );

        return res.status(200).json({
            success: true,
            categories
        });

    } catch (error) {
        console.error("Category retrieval error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
};

// Retrieve reports submitted by the logged-in civilian
const getMyReports = async (req, res) => {
    try {
        const user_id = req.user.user_id;

        const [reports] = await db.query(
            `SELECT dr.*, dc.category_name
             FROM disaster_reports dr
             JOIN disaster_categories dc
             ON dr.category_id = dc.category_id
             WHERE dr.user_id = ?
             ORDER BY dr.created_at DESC`,
            [user_id]
        );

        return res.status(200).json({
            success: true,
            total: reports.length,
            reports
        });

    } catch (error) {
        console.error("Report retrieval error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
};

// Retrieve all reports for authorities and admins
const getAllReports = async (req, res) => {
    try {
        const [reports] = await db.query(
            `SELECT dr.*, dc.category_name,
                    u.full_name AS reported_by
             FROM disaster_reports dr
             JOIN disaster_categories dc
             ON dr.category_id = dc.category_id
             JOIN users u
             ON dr.user_id = u.user_id
             ORDER BY dr.created_at DESC`
        );

        return res.status(200).json({
            success: true,
            total: reports.length,
            reports
        });

    } catch (error) {
        console.error("Report retrieval error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
};

// Retrieve disaster media securely
const getDisasterMedia = async (req, res) => {
    try {
        const { report_id } = req.params;

        const [reports] = await db.query(
            `SELECT user_id, media_url
             FROM disaster_reports
             WHERE report_id = ?`,
            [report_id]
        );

        if (reports.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Disaster report not found."
            });
        }

        const report = reports[0];
        const role = req.user.role;

        // Check access permissions
        const isOwner =
            role === "civilian" &&
            Number(report.user_id) ===
            Number(req.user.user_id);

        const isAuthorised =
            isOwner ||
            role === "authority" ||
            role === "admin";

        if (!isAuthorised) {
            return res.status(403).json({
                success: false,
                message: "Access denied."
            });
        }

        if (!report.media_url) {
            return res.status(404).json({
                success: false,
                message: "No media attached to this report."
            });
        }

        const filename = report.media_url;

        // Validate generated filename
        if (!/^[a-f0-9-]{36}\.(jpg|png|webp|mp4|mov|webm)$/i.test(filename)) {
            return res.status(400).json({
                success: false,
                message: "Invalid media reference."
            });
        }

        const filePath = path.join(
            __dirname,
            "../uploads/disasters",
            filename
        );

        if (!fs.existsSync(filePath)) {
            return res.status(404).json({
                success: false,
                message: "Media file not found."
            });
        }

        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "private, no-store");

        return res.sendFile(filePath);

    } catch (error) {
        console.error("Media retrieval error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
};

module.exports = {
    createDisasterReport,
    getDisasterCategories,
    getMyReports,
    getAllReports,
    getDisasterMedia
};