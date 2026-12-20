const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middleware/auth");
const { createGroup, getGroupByCode } = require("../controllers/groups");

router.use(requireAuth);
router.get("/:code", getGroupByCode);
router.post("/", createGroup);

module.exports = router;