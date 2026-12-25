const router = require("../config/web").Router();
const db = require("../config/db");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { createAlert } = require("../controllers/alertController");

router.post("/", authenticateToken, authorizeRoles("authority"),
    (req, res) => createAlert(db, req, res));

module.exports = router;
