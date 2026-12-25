// Mount at /api after express.json() and BEFORE app.use("/api/auth", authRoutes).
const router = require("../config/web").Router();
const db = require("../config/db");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { createAccountGuard } = require("../middleware/accountGuard");
const { createAdminController } = require("../controllers/adminController");

const admin = createAdminController(db);
router.post("/auth/login", createAccountGuard(db).checkLogin);
router.use("/admin", authenticateToken, authorizeRoles("admin"));
router.get("/admin/summary", admin.summary);
router.get("/admin/users", admin.users);
router.get("/admin/users/:user_id", admin.detail);
router.patch("/admin/users/:user_id/status", admin.setStatus);
router.patch("/admin/users/:user_id/role", admin.setRole);
router.get("/admin/activity-logs", admin.logs);

module.exports = router;
