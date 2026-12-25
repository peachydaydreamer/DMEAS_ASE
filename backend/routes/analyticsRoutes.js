// Mount once at /api/analytics. All six endpoints are read-only.
const router = require("../config/web").Router();
const db = require("../config/db");
const authenticateToken = require("../middleware/authMiddleware");
const { createAnalyticsController } = require("../controllers/analyticsController");

const analytics = createAnalyticsController(db);
router.use(authenticateToken);
// The controller also checks the user's current database role and active flag.
router.get("/summary", analytics.summary);
router.get("/trends", analytics.trends);
router.get("/locations", analytics.locations);
router.get("/response-times", analytics.responseTimes);
router.get("/resources", analytics.resources);
router.get("/export", analytics.exportCsv);
module.exports = router;
