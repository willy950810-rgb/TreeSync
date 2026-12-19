const router = require("express").Router();
const events = require("../controllers/events");
const { requireAuth } = require("../middleware/auth");

router.param("id", events.checkId);
router.get("/groups/:groupId/events", requireAuth, events.list);
router.post("/groups/:groupId/events", requireAuth, events.save);
router.post("/events", requireAuth, events.save);
router.get("/events/:id", requireAuth, events.get);
router.put("/events/:id", requireAuth, events.save);
router.patch("/events/:id", requireAuth, events.update);
router.delete("/events/:id", requireAuth, events.remove);

module.exports = router;
