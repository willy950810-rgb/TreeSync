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

router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.name === "ValidationError") return res.status(400).json({ error: "行程資料無效" });
  res.status(500).json({ error: "行程資料庫操作失敗" });
});

module.exports = router;
