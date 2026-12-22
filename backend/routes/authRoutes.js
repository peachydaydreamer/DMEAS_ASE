const express = require("express");
const { register, login } = require("../controllers/authController");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const router = express.Router();

router.post("/register", register);
router.post("/login", login);

router.get("/profile", authenticateToken, (req, res) => {
    res.status(200).json({
        success: true,
        message: "Protected route accessed successfully",
        user: req.user
    });
});

router.get(
    "/civilian",
    authenticateToken,
    authorizeRoles("civilian"),
    (req, res) => {
        res.status(200).json({
            success: true,
            message: "Civilian access granted."
        });
    }
);

router.get(
    "/authority",
    authenticateToken,
    authorizeRoles("authority"),
    (req, res) => {
        res.status(200).json({
            success: true,
            message: "Authority access granted."
        });
    }
);

router.get(
    "/admin",
    authenticateToken,
    authorizeRoles("admin"),
    (req, res) => {
        res.status(200).json({
            success: true,
            message: "Admin access granted."
        });
    }
);

module.exports = router;