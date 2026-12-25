// Mount once at /api. Keep the existing Step 59 POST /api/alerts route.
const router = require("../config/web").Router();
const db = require("../config/db");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { createInboxController } = require("../controllers/alertInboxController");

const inbox = createInboxController(db);
const civilian = authorizeRoles("civilian");
const authority = authorizeRoles("authority");

router.get("/alerts/active", authenticateToken, inbox.activeAlerts);
router.get("/notifications/me", authenticateToken, civilian, inbox.myNotifications);
router.get("/notifications/unread-count", authenticateToken, civilian, inbox.unreadCount);
router.patch("/notifications/:notification_id/read", authenticateToken, civilian, inbox.markRead);
router.patch("/alerts/:alert_id/cancel", authenticateToken, authority, inbox.cancelAlert);

module.exports = router;
