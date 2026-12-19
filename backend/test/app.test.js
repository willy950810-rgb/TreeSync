const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const app = require("../app");
const Group = require("../models/Group");
let server, base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port + "/api";
});
after(() => server.close());

async function check(path, status, body) {
  const response = await fetch(base + path, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body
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
  const duplicate = await check("/groups", 409, JSON.stringify({groupCode:"old"}));
  assert.equal(duplicate.error, duplicate.message);
});
test("group lookup handles missing records and does not expose database errors", async t => {
  t.mock.method(Group, "findOne", async ({groupCode}) => {
    if (groupCode === "FAIL") throw new Error("internal details");
    return groupCode === "OK" ? {groupCode} : null;
  });
  assert.equal((await check("/groups/ok", 200)).group.groupCode,"OK");
  await check("/groups/missing", 404);
  assert.doesNotMatch(JSON.stringify(await check("/groups/fail", 500)), /internal details/);
});
