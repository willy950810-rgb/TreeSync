const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const app = require("../app");
const Group = require("../models/Group");
const user = { id: "0123456789abcdef01234567", name: "Alice" };
const token = require("../middleware/auth").createSession(user).token;
let server, base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port + "/api";
});
after(() => server.close());

async function check(path, status, body) {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body
  });
  assert.equal(response.status, status);
  const result = await response.json();
  if (status >= 400) assert.ok(result.error);
  return result;
}

test("health and unknown API return JSON", async () => {
  assert.equal((await check("/health", 200)).status, "ok");
  await check("/unknown", 404);
});
test("malformed and oversized JSON", async () => {
  await check("/groups", 400, "{");
  await check("/groups", 413, JSON.stringify({ text: "a".repeat(110000) }));
});
test("invalid groups do not reach storage", async t => {
  const create = t.mock.method(Group, "create", () => assert.fail());
  for (const value of [{}, {groupCode:"  "}, {groupCode:"A",members:[null]},
    {groupCode:"A",members:[{name:"A", color:"bad"}]}]) {
    await check("/groups", 400, JSON.stringify(value));
  }
  assert.equal(create.mock.callCount(), 0);
});
test("group creation normalizes code and reports duplicates", async t => {
  t.mock.method(Group, "create", async data => {
    if (data.groupCode === "OLD") throw Object.assign(new Error(), { code: 11000 });
    return data;
  });
  const created = await check("/groups", 201, JSON.stringify({groupCode:" demo "}));
  assert.equal(created.group.groupCode, "DEMO");
  assert.equal(created.group.ownerID, user.id);
  assert.deepEqual(created.group.members, [{ userID: user.id, name: user.name }]);
  const duplicate = await check("/groups", 409, JSON.stringify({groupCode:"old"}));
  assert.equal(duplicate.error, duplicate.message);
});
test("group lookup handles missing records and does not expose database errors", async t => {
  t.mock.method(Group, "findOne", async ({groupCode}) => {
    if (groupCode === "FAIL") throw new Error("internal details");
    return groupCode === "OK" ? {groupCode, members:[{userID:user.id}]} : null;
  });
  assert.equal((await check("/groups/ok", 200)).group.groupCode,"OK");
  await check("/groups/missing", 404);
  assert.doesNotMatch(JSON.stringify(await check("/groups/fail", 500)), /internal details/);
});

test("anonymous users cannot create, join or read groups", async () => {
  for (const [method, path] of [["POST", "/groups"], ["GET", "/groups/A"], ["POST", "/groups/A/join"]]) {
    assert.equal((await fetch(base + path, { method })).status, 401);
  }
});

test("lookup does not join, explicit join uses session identity once", async t => {
  const group = new Group({ groupCode: "A", ownerID: "123456789012345678901234", members: [] });
  t.mock.method(Group, "findOne", async () => group);
  t.mock.method(Group, "findOneAndUpdate", async (filter, update) => {
    assert.equal(filter.groupCode, "A");
    assert.equal(filter["members.userID"].$ne, user.id);
    if (group.members.length) return null;
    group.members.push(update.$push.members);
    await group.validate();
    return group;
  });
  await check("/groups/a", 403);
  await check("/groups/a/join", 200, JSON.stringify({ userID: group.ownerID, name: "fake" }));
  await check("/groups/a/join", 200, "{}");
  const result = await check("/groups/a", 200);
  assert.equal(result.group.members.length, 1);
  assert.equal(result.group.members[0].userID, user.id);
  assert.equal(result.group.members[0].name, user.name);
});
