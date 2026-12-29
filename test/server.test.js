"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createApp } = require("../server/da-server.cjs");

test("server keeps profiles isolated, survives restart and revokes on delete", async t => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "da-")), "profiles.json");
  let time = 1000, amount = 10, down = false;
  const fetchGoal = async ({ goalId }) => {
    if (down) throw Error("DA недоступен");
    return { id: Number(goalId), title: "Тест", currency: "RUB", raised_amount: amount, goal_amount: 100 };
  };
  let app = createApp({ file, fetchGoal, now: () => time, log: () => {} });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const call = async (route, key, body) => {
    const response = await fetch("http://127.0.0.1:" + server.address().port + route, {
      method: body ? "POST" : "GET", headers: key ? { Authorization: "Bearer " + key } : {},
      body: body && JSON.stringify(body)
    });
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    return { status: response.status, ...await response.json() };
  };
  const create = id => call("/goal-data", null, { profileId: id, goalId: "7", token: "secret" });
  const sync = (id, key, extra) => call("/goal-sync", key, { profileId: id, action: "sync", seconds: 5, goalId: "7", ...extra });
  const read = (id, key) => call("/goal-data/" + id, key);

  const a = await create("a"), b = await create("b");
  assert.equal((await create("a")).status, 403);
  assert.equal((await sync("a", a.readKey)).status, 403);
  assert.equal((await sync("a", b.manageKey)).status, 403);
  assert.equal((await read("a", b.readKey)).status, 401);
  await sync("a", a.manageKey);
  await sync("b", b.manageKey);

  amount = 20;
  await app.tick();
  assert.equal((await read("a", a.readKey)).data.raised_amount, 20);
  down = true;
  time += 6000;
  await app.tick();
  assert.equal((await read("a", a.readKey)).data.raised_amount, 20);

  app = createApp({ file, fetchGoal, now: () => time, log: () => {} });
  down = false;
  amount = 30;
  await app.tick();
  assert.equal((await read("a", a.readKey)).data.raised_amount, 30);

  // Новый сбор не виден OBS до сохранения.
  await call("/goal-data", a.manageKey, { profileId: "a", goalId: "8", token: "secret" });
  assert.equal((await read("a", a.readKey)).data.id, 7);
  await sync("a", a.manageKey, { goalId: "8" });
  assert.equal((await read("a", a.readKey)).data.id, 8);

  const remove = () => call("/goal-sync", a.manageKey, { profileId: "a", action: "delete" });
  assert.equal((await remove()).ok, true);
  assert.equal((await remove()).ok, true);
  assert.equal((await read("a", a.readKey)).status, 401);
  assert.equal((await read("b", b.readKey)).status, 200);
  const stored = fs.readFileSync(file, "utf8");
  assert.ok(!stored.includes(a.readKey) && !stored.includes(b.manageKey));
});

test("access token is reused and renewed only when DA rejects it", async t => {
  const { requestGoal } = require("../custom-goal/donation-alerts.js");
  let logins = 0, expired = false;
  t.mock.method(global, "fetch", async (url, options) => {
    if (url.includes("token/widget")) return Response.json({ data: { token: "t" + ++logins } });
    if (expired && options.headers.Authorization === "Bearer t1") return Response.json({}, { status: 401 });
    return Response.json({ data: { id: 7 } });
  });
  const cache = new Map();
  await requestGoal({ goalId: "7", token: "w" }, cache);
  await requestGoal({ goalId: "7", token: "w" }, cache);
  assert.equal(logins, 1);
  expired = true;
  await requestGoal({ goalId: "7", token: "w" }, cache);
  assert.equal(logins, 2);
});

test("a new profile needs an invite code, an existing one does not", async t => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "da-")), "profiles.json");
  const fetchGoal = async () => ({ id: 7, title: "Тест", currency: "RUB", raised_amount: 1, goal_amount: 100 });
  const app = createApp({ file, fetchGoal, invites: ["code"] });
  const server = http.createServer(app.handle);
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const create = (invite, key) => fetch("http://127.0.0.1:" + server.address().port + "/goal-data", {
    method: "POST", headers: key ? { Authorization: "Bearer " + key } : {},
    body: JSON.stringify({ profileId: "a", goalId: "7", token: "secret", invite })
  });
  assert.equal((await create()).status, 403);
  assert.equal((await create("wrong")).status, 403);
  const created = await create("code");
  assert.equal(created.status, 200);
  assert.equal((await create(undefined, (await created.json()).manageKey)).status, 200);
});
