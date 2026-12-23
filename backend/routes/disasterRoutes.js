const express = require("express");

const {
    createDisasterReport,
    getDisasterCategories,
    getMyReports,
    getAllReports,
    getDisasterMedia
} = require("../controllers/disasterController");

const {
    reviewDisasterReport
} = require("../controllers/verificationController");

const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const upload = require("../middleware/uploadMiddleware");
const validateMedia = require("../middleware/validateMediaMiddleware");

const router = express.Router();

// Submit disaster report
router.post(
    "/report",
    authenticateToken,
    authorizeRoles("civilian"),
    (req, res, next) => {
        upload.single("media")(req, res, (err) => {
            if (err) {
                return res.status(
                    err.code === "LIMIT_FILE_SIZE" ? 413 : 400
                ).json({
                    success: false,
                    message: err.message
                });
            }

            next();
        });
    },
    validateMedia,
    createDisasterReport
);

// Retrieve disaster categories
router.get(
    "/categories",
    authenticateToken,
    getDisasterCategories
);

// Retrieve civilian's own reports
router.get(
    "/my-reports",
    authenticateToken,
    authorizeRoles("civilian"),
    getMyReports
);

// Retrieve all disaster reports
router.get(
    "/all",
    authenticateToken,
    authorizeRoles("authority", "admin"),
    getAllReports
);

// Retrieve attached disaster media
router.get(
    "/media/:report_id",
    authenticateToken,
    authorizeRoles("civilian", "authority", "admin"),
    getDisasterMedia
);

// Verify or reject disaster reports
router.patch(
    "/:report_id/review",
    authenticateToken,
    authorizeRoles("authority"),
    reviewDisasterReport
);

module.exports = router;