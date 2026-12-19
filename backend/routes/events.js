const router = require("express").Router();
const events = require("../controllers/events");

router.get("/groups/:groupId/events", events.list);
router.post("/groups/:groupId/events", events.create);
router.patch("/events/:id", events.update);
router.delete("/events/:id", events.remove);

module.exports = router;
