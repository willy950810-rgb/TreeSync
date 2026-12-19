const { randomBytes } = require("node:crypto");

const sessions = new Map();
const lifetime = 60 * 60 * 1000;

function createSession(user) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + lifetime;
  sessions.set(token, { user, expiresAt });
  setTimeout(() => sessions.delete(token), lifetime).unref();
  return { token, expiresAt, user };
}

function requireAuth(req, res, next) {
  const token = /^Bearer ([a-f0-9]{64})$/i.exec(req.get("Authorization") || "")?.[1];
  const session = sessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    return res.status(401).json({ error: "請重新登入" });
  }
  req.user = session.user;
  req.logout = () => sessions.delete(token);
  next();
}

module.exports = { createSession, requireAuth };
