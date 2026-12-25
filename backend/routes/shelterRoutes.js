// Mount once at /api/shelters in server.js.
const router = require("../config/web").Router();
const db = require("../config/db");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { createShelterController } = require("../controllers/shelterController");

const shelters = createShelterController(db);
const authority = authorizeRoles("authority");

router.get("/", authenticateToken, shelters.list);
router.post("/", authenticateToken, authority, shelters.create);
// Put /nearby before the parameter so Express does not treat it as an ID.
router.get("/nearby", authenticateToken, authorizeRoles("civilian"), shelters.nearby);
router.get("/:shelter_id", authenticateToken, shelters.detail);
router.patch("/:shelter_id", authenticateToken, authority, shelters.update);

module.exports = router;
