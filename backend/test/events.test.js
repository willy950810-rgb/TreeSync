const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { once } = require("node:events");
let server, base;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api", require("../routes/events"));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port + "/api";
});
after(() => server.close());

async function request(method, path, status, body) {
  const result = await fetch(base + path, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  assert.equal(result.status, status);
  if (status !== 204) return result.json();
}

const group = "/groups/TEAM-2026/events";
const input = { title: "期末討論", date: "2026-12-21", startTime: "14:00", endTime: "15:00" };

test("POST 201 / GET 200 / PATCH 200 / DELETE 204", async () => {
  const event = await request("POST", group, 201, input);
  assert.ok(event.id);
  assert.equal(event.groupId, "TEAM-2026");
  assert.deepEqual(await request("GET", group, 200), [event]);
  const path = "/events/" + event.id;
  const updated = await request("PATCH", path, 200, { title: "期末展示" });
  assert.deepEqual(updated, { ...event, title: "期末展示" });
  assert.deepEqual(await request("GET", group, 200), [updated]);
  await request("DELETE", path, 204);
  assert.deepEqual(await request("GET", group, 200), []);
});

test("GET only lists events for the requested group", async () => {
  const event = await request("POST", group, 201, input);
  assert.deepEqual(await request("GET", "/groups/B/events", 200), []);
  await request("DELETE", "/events/" + event.id, 204);
});

test("400 invalid title, date, time or protected fields", async () => {
  for (const change of [{ title: " " }, { date: "2026-02-29" }, { startTime: "26:00" }, { id: "fake" }]) {
    await request("POST", group, 400, { ...input, ...change });
  }
  const event = await request("POST", group, 201, input);
  const path = "/events/" + event.id;
  await request("PATCH", path, 400, { endTime: "13:00" });
  await request("PATCH", path, 400, { groupId: "B" });
  assert.deepEqual(await request("GET", group, 200), [event]);
  await request("DELETE", path, 204);
});

test("404 PATCH and DELETE missing event", async () => {
  await request("PATCH", "/events/missing", 404, input);
  await request("DELETE", "/events/missing", 404);
});
