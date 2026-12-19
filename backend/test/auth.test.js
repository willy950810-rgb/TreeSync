const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
let server, base;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", require("../routes/auth"));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port + "/api/auth/";
});
after(() => server.close());

async function request(path, status, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const result = await fetch(base + path, {
    method: path === "me" ? "GET" : "POST", headers, body: JSON.stringify(body)
  });
  assert.equal(result.status, status);
  if (status !== 204) return result.json();
}

const email = "demo@example.com";
const password = "demo-password";
const account = { name: "小明", email, password };

test("400 invalid registration", async () => {
  for (const input of [{ name: " " }, { email: "test" }, { password: "123" }]) {
    await request("register", 400, { ...account, ...input });
  }
});

test("201 register, 409 duplicate, 401 wrong password", async () => {
  const { user } = await request("register", 201, account);
  assert.ok(user.id);
  assert.deepEqual(user, { id: user.id, name: account.name, email });
  await request("register", 409, { ...account, email: email.toUpperCase() });
  await request("login", 401, { email, password: "wrong-password" });
});

test("401 missing or invalid token", async () => {
  await request("me", 401);
  await request("me", 401, undefined, "0".repeat(64));
});

test("200 login and profile, 204 logout, 401 revoked token", async () => {
  const other = { ...account, email: "other@example.com" };
  const registered = await request("register", 201, other);
  const { token, user } = await request("login", 200, other);
  assert.deepEqual(user, registered.user);
  assert.deepEqual(await request("me", 200, undefined, token), registered);
  await request("logout", 204, undefined, token);
  await request("me", 401, undefined, token);
});
