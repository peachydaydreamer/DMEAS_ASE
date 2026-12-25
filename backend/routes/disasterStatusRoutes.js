// Mount once at /api/status after express.json().
const router = require("../config/web").Router();
const db = require("../config/db");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { createStatusController } = require("../controllers/disasterStatusController");

const status = createStatusController(db);
router.use(authenticateToken);
router.get("/", status.list);
router.get("/:report_id", status.timeline);
router.patch("/:report_id", authorizeRoles("authority"), status.publish);

module.exports = router;
