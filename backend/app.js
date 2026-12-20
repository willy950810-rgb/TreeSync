const express = require("express");
const path = require("node:path");
const Group = require("./models/Group");
const { requireAuth } = require("./middleware/auth");
const { isMember } = require("./middleware/membership");
const app = express();

app.use(express.json());
app.use("/api/auth", require("./routes/auth"));
app.use("/api", require("./routes/events"));

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "TreeSync API is running", uptimeSeconds: Math.floor(process.uptime()) });
});

function fail(res, status, error) {
  // Keep message for older group clients.
  return res.status(status).json({ error, message: error });
}

app.post("/api/groups", requireAuth, async (req, res) => {
  const { groupCode, members = [] } = req.body ?? {};
  if (typeof groupCode !== "string" || !groupCode.trim()) {
    return fail(res, 400, "請提供有效的群組代碼");
  }
  if (!Array.isArray(members) || members.some(member =>
    typeof member?.name !== "string" || !member.name.trim() ||
    (member.color !== undefined && (typeof member.color !== "string" || !/^#[0-9a-f]{6}$/i.test(member.color)))
  )) return fail(res, 400, "請檢查成員姓名與顏色");

  try {
    // Legacy clients send display names. Never grant membership from that list.
    const group = await Group.create({
      groupCode: groupCode.trim().toUpperCase(),
      ownerID: req.user.id,
      members: [{ userID: req.user.id, name: req.user.name }]
    });
    res.status(201).json({ message: "群組建立成功", group });
  } catch (err) {
    if (err.code === 11000) return fail(res, 409, "此群組代碼已經存在");
    throw err;
  }
});

app.get("/api/groups/:groupCode", requireAuth, async (req, res) => {
  const groupCode = req.params.groupCode.trim().toUpperCase();
  if (!groupCode) return fail(res, 400, "請提供有效的群組代碼");
  const group = await Group.findOne({ groupCode });
  if (!group) return fail(res, 404, "找不到此群組");
  if (!isMember(group, req.user)) return fail(res, 403, "請先加入群組");
  res.json({ group });
});

app.post("/api/groups/:groupCode/join", requireAuth, async (req, res) => {
  const groupCode = req.params.groupCode.trim().toUpperCase();
  const member = { userID: req.user.id, name: req.user.name };
  // Atomic membership check prevents duplicate entries on concurrent joins.
  const updated = await Group.findOneAndUpdate(
    { groupCode, "members.userID": { $ne: req.user.id } },
    { $push: { members: member } },
    { returnDocument: "after", runValidators: true }
  );
  const group = updated || await Group.findOne({ groupCode });
  if (!group) return fail(res, 404, "找不到此群組");
  if (!isMember(group, req.user)) return fail(res, 403, "無法加入群組");
  res.json({ group });
});

app.use("/api", (req, res) => fail(res, 404, "找不到此 API"));
app.use("/api", (err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === "entity.parse.failed") return fail(res, 400, "JSON 格式錯誤");
  if (err.status === 413) return fail(res, 413, "請求內容過大");
  if (err.status === 415) return fail(res, 415, "不支援此資料編碼");
  if (err.status === 400 || err.name === "ValidationError" || err.name === "CastError") {
    return fail(res, 400, "請檢查輸入資料");
  }
  return fail(res, 500, "伺服器暫時無法處理請求");
});

app.use(express.static(path.join(__dirname, "..", "frontend")));
module.exports = app;
