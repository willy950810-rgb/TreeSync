const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { once } = require("node:events");
const { createSession } = require("../middleware/auth");
const Event = require("../models/Event");
const Group = require("../models/Group");
const id = "0123456789abcdef01234567";
const token = createSession({ id }).token;

// Keep Mongoose casting and validation, replace database I/O only.
const groups = ["TEAM-2026", "B"].map(groupCode => new Group({ groupCode, ownerID: id, members: [{ userID: id, name: "Alice" }] }));
const rows = new Map();
Group.findOne = async ({ groupCode }) => groups.find(g => g.groupCode === groupCode);
Group.find = async ({ groupCode }) => groups.filter(g => groupCode.$in.includes(g.groupCode));
Group.findById = async id => groups.find(g => g._id.equals(id));
Event.collection.insertOne = async doc => {
  rows.set(String(doc._id), doc);
  return { insertedId: doc._id };
};
Event.collection.find = ({ groupIds }) => ({
  toArray: async () => [...rows.values()].filter(doc => doc.groupIds.some(id => id.equals(groupIds)))
});
Event.collection.findOne = async ({ _id }) => rows.get(String(_id)) ?? null;
Event.collection.updateOne = async ({ _id }, update) => {
  Object.assign(rows.get(String(_id)), update.$set);
  return { matchedCount: 1 };
};
Event.collection.findOneAndUpdate = async ({ _id }, update) => {
  const row = rows.get(String(_id));
  return row ? Object.assign(row, update.$set) : null;
};
Event.collection.findOneAndDelete = async ({ _id }) => {
  const row = rows.get(String(_id));
  rows.delete(String(_id));
  return row ?? null;
};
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

async function request(method, path, status, body, session = token) {
  const result = await fetch(base + path, {
    method, headers: { Authorization: "Bearer " + session, "Content-Type": "application/json" }, body: JSON.stringify(body)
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

test("anonymous requests cannot read or change events", async () => {
  for (const [method, path] of [["GET", group], ["POST", group], ["POST", "/events"],
    ...["GET", "PUT", "PATCH", "DELETE"].map(m => [m, "/events/0123456789abcdef01234567"])]) {
    assert.equal((await fetch(base + path, { method })).status, 401);
  }
});

test("optional times, group lookup and attendee conversion", async () => {
  await request("POST", "/groups/UNKNOWN/events", 404, input);
  const event = await request("POST", "/groups/team-2026/events", 201,
    { title: "Demo", date: input.date, attendees: "Alice,Bob" });
  assert.equal(event.startTime, "");
  assert.equal(event.groupId, "TEAM-2026");
  const path = "/events/" + event.id;
  const raw = (await request("GET", path, 200)).event;
  assert.deepEqual(raw.attendees, ["Alice", "Bob"]);
  assert.deepEqual(raw.groupIds, [String(groups[0]._id)]);
  const changed = await request("PATCH", path, 200, { attendees: "Bob" });
  assert.equal(changed.attendees, "Bob");
  await request("DELETE", path, 204);
  await request("DELETE", path, 404);
});

test("multi-group create and replace share the calendar collection", async () => {
  const { event } = await request("POST", "/events", 201,
    { ...input, groupCodes: ["team-2026", "B"], attendees: ["Alice"] });
  const path = "/events/" + event._id;
  assert.equal((await request("GET", group, 200))[0].id, event._id);
  await request("PUT", path, 200, { ...input, groupCodes: ["B"] });
  assert.deepEqual(await request("GET", group, 200), []);
  assert.equal((await request("GET", "/groups/B/events", 200))[0].id, event._id);
  await request("DELETE", path, 204);
});

test("outsider cannot read or change events, creator comes from session", async () => {
  const outsider = createSession({ id: "ffffffffffffffffffffffff" }).token;
  await request("POST", group, 400, { ...input, createdBy: id });
  const created = await request("POST", group, 201, input);
  const path = "/events/" + created.id;
  await request("GET", group, 403, undefined, outsider);
  await request("POST", group, 403, input, outsider);
  for (const method of ["GET", "PATCH", "DELETE"]) {
    await request(method, path, 404, method === "PATCH" ? input : undefined, outsider);
  }
  assert.equal((await request("GET", path, 200)).event.createdBy, id);
  await request("DELETE", path, 204);
});

test("a shared event requires all groups for writes", async t => {
  const userID = "aaaaaaaaaaaaaaaaaaaaaaaa";
  const second = createSession({ id: userID }).token;
  groups[0].members.push({ userID, name: "Bob" });
  t.after(() => groups[0].members.pop());
  const payload = { ...input, groupCodes: ["TEAM-2026", "B"] };
  await request("POST", "/events", 403, payload, second);
  const { event } = await request("POST", "/events", 201, payload);
  const path = "/events/" + event._id;
  await request("GET", path, 200, undefined, second);
  await request("PUT", path, 404, { ...input, groupCodes: ["TEAM-2026"] }, second);
  await request("PATCH", path, 404, input, second);
  await request("DELETE", path, 404, undefined, second);
  await request("DELETE", path, 204);
});
