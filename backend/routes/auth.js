const router = require("express").Router();
const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
const { createSession, requireAuth } = require("../middleware/auth");

const User = require("../models/User");

function profile({ _id, name, email }) {
  return { id: String(_id), name, email };
}
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function credentials(req, res, next) {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof password !== "string" || password.length < 8 ||
      password.length > 128 || !password.trim()) {
    return res.status(400).json({ error: "請提供有效的電子郵件及 8 至 128 字的密碼" });
  }
  req.email = email.trim().toLowerCase();
  next();
}

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

router.post("/register", credentials, async (req, res) => {
  const { name, password } = req.body;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 50) {
    return res.status(400).json({ error: "姓名須為 1 至 50 字" });
  }
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 64, options);
  try {
    const passwordHash = ["scrypt", salt.toString("hex"), hash.toString("hex")].join(":");
    const account = await User.create({ email: req.email, name: name.trim(), passwordHash });
    res.status(201).json({ user: profile(account) });
  } catch (err) {
    if (err.code !== 11000) throw err;
    res.status(409).json({ error: "此電子郵件已註冊" });
  }
});

router.post("/login", credentials, async (req, res) => {
  const account = await User.findOne({ email: req.email });
  const match = /^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(account?.passwordHash);
  const salt = match ? Buffer.from(match[1], "hex") : randomBytes(16);
  const hash = await derive(req.body.password, salt, 64, options);
  if (!match || !timingSafeEqual(hash, Buffer.from(match[2], "hex"))) {
    return res.status(401).json({ error: "電子郵件或密碼錯誤" });
  }
  res.json(createSession(profile(account)));
});

router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));
router.post("/logout", requireAuth, (req, res) => {
  req.logout();
  res.sendStatus(204);
});

module.exports = router;
