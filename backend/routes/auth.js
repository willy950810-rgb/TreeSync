const router = require("express").Router();
const { randomBytes, randomUUID, scrypt, timingSafeEqual } = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
const { createSession, requireAuth } = require("../middleware/auth");

// 開發用暫存，待 Users Model 完成後改接 MongoDB。
const accounts = new Map();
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
  if (accounts.has(req.email)) {
    return res.status(409).json({ error: "此電子郵件已註冊" });
  }
  const user = { id: randomUUID(), name: name.trim(), email: req.email };
  accounts.set(req.email, { user, salt, hash });
  res.status(201).json({ user });
});

router.post("/login", credentials, async (req, res) => {
  const account = accounts.get(req.email);
  const hash = await derive(req.body.password, account?.salt ?? randomBytes(16), 64, options);
  if (!account || !timingSafeEqual(hash, account.hash)) {
    return res.status(401).json({ error: "電子郵件或密碼錯誤" });
  }
  res.json(createSession(account.user));
});

router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));
router.post("/logout", requireAuth, (req, res) => {
  req.logout();
  res.sendStatus(204);
});

module.exports = router;
