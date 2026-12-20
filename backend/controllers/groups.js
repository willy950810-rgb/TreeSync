const Group = require("../models/Group");

const DEFAULT_MEMBERS = [
  { name: "小明", color: "#10a37f" },
  { name: "小華", color: "#2563eb" },
  { name: "阿哲", color: "#d97706" },
  { name: "怡君", color: "#db2777" }
];

function generateGroupCode() {
  return "GRP-" + Math.random().toString(36).substring(2, 6).toUpperCase();
}

function normalizeMembers(members, user) {
  if (Array.isArray(members) && members.length > 0) {
    return members
      .map((m) => ({
        name: String(m?.name || "").trim(),
        color: String(m?.color || "#10a37f").trim() || "#10a37f"
      }))
      .filter((m) => m.name);
  }

  const creatorName = String(user?.name || user?.email || "").trim();
  if (!creatorName) return DEFAULT_MEMBERS;

  const hasCreator = DEFAULT_MEMBERS.some((m) => m.name === creatorName);
  return hasCreator
    ? DEFAULT_MEMBERS
    : [{ name: creatorName, color: "#10a37f" }, ...DEFAULT_MEMBERS];
}

async function getGroupByCode(req, res) {
  try {
    const groupCode = String(req.params.code || "").trim().toUpperCase();
    if (!groupCode) {
      return res.status(400).json({ error: "缺少群組代碼" });
    }

    const group = await Group.findOne({ groupCode });
    if (!group) {
      return res.status(404).json({ error: "找不到該群組" });
    }

    return res.json({ group, groupCode: group.groupCode });
  } catch (err) {
    return res.status(500).json({ error: "查詢群組失敗" });
  }
}

async function createGroup(req, res) {
  try {
    const rawCode = String(req.body?.groupCode || req.body?.code || "").trim().toUpperCase();
    let groupCode = rawCode || generateGroupCode();

    if (rawCode) {
      const exists = await Group.findOne({ groupCode });
      if (exists) {
        return res.status(409).json({ error: "群組代碼已存在" });
      }
    } else {
      for (let i = 0; i < 5; i++) {
        const exists = await Group.findOne({ groupCode });
        if (!exists) break;
        groupCode = generateGroupCode();
      }
    }

    const members = normalizeMembers(req.body?.members, req.user);
    const group = await Group.create({ groupCode, members });

    return res.status(201).json({ group, groupCode: group.groupCode });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: "群組代碼已存在" });
    }
    return res.status(400).json({ error: err.message || "建立群組失敗" });
  }
}

module.exports = { createGroup, getGroupByCode };