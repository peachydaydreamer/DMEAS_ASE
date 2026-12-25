// Mount this router at /api/dispatch in backend/server.js.
const router = require("../config/web").Router();
const db = require("../config/db");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { createDispatchController } = require("../controllers/dispatchController");

const dispatch = createDispatchController(db);
const authority = authorizeRoles("authority");
router.use(authenticateToken);

// Read access for active authorities and admins is checked by the controller.
router.get("/departments", dispatch.departments);
router.get("/queue", dispatch.queue);
router.get("/teams", dispatch.teams);
router.post("/teams", authority, dispatch.createTeam);
router.patch("/teams/:team_id", authority, dispatch.setTeamActive);
router.get("/assignments", dispatch.assignments);
router.post("/assignments", authority, dispatch.assign);
router.patch("/assignments/:dispatch_id/status", authority, dispatch.changeStatus);

const positions = require('../controllers/positionController');
router.get('/positions', authorizeRoles('authority','admin'), positions.list);
router.put('/assignments/:dispatch_id/location', authority, positions.set);
module.exports = router;
