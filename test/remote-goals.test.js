"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const base = "https://example.test/obs";
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function client(fetch, storage = new Map(), address = base) {
  const context = vm.createContext({
    URL, URLSearchParams, Response, File, AbortSignal, fetch,
    location: { protocol: "file:", origin: "null" },
    document: { getElementById: () => ({}) },
    $: () => ({}),
    storedEntry: async (key, value) => {
      if (value === undefined) return storage.get(key);
      if (value === null) storage.delete(key);
      else storage.set(key, value);
    }
  });
  for (const file of ["assets/js/config.js", "custom-goal/goal.js", "custom-goal/donation-alerts.js", "custom-goal/preview.js"]) {
    const source = read(file).replace(/const DA_API_BASE = [^\n]*;/, 'const DA_API_BASE = "' + address + '";');
    vm.runInContext(source, context);
  }
  return context;
}

test("an existing OBS source follows saved styles and SVGs even with stale HTML attributes", async () => {
  const profile = {
    id: "one", name: "Test", goalId: "123", readKey: "r".repeat(43),
    style: { barShape: "svg", barSvg: "bullet-engraved.svg", barWidth: 400 }
  };
  const config = { items: [], barProfiles: [profile] };
  const goal = { id: 123, title: "Test", currency: "RUB", raised_amount: 31, goal_amount: 100 };
  const obs = client(async url => Response.json(url === "data/config.json" ? config : { data: goal }));
  const fill = { style: {}, parentElement: { style: { setProperty() {} } } };
  const main = { style: {}, replaceChildren() {}, querySelector: () => fill };
  const sheet = {};
  const legacy = Buffer.from(JSON.stringify({ barWidth: 999 })).toString("base64");
  Object.assign(obs, {
    document: {
      documentElement: { dataset: { profile: "one", style: legacy, svg: "stale", outline: "stale" } },
      createElement: tag => tag === "main" ? main : tag === "style" ? sheet : {},
      head: { append() {} }, body: { append() {}, style: {} }
    },
    window: { addEventListener() {} }, ResizeObserver: class { observe() {} },
    setTimeout() {}, atob, escape, console
  });
  await vm.runInContext(read("custom-goal/overlay.js"), obs);
  assert.match(sheet.textContent, /bullet-engraved\.svg/);
  assert.match(sheet.textContent, /400px/);
  assert.doesNotMatch(sheet.textContent, /stale|999px/);
  Object.assign(profile.style, { barWidth: 500, barSvg: "gusli-engraved.svg", barOutlineFile: "gusli-outline.svg" });
  await obs.refreshStyle();
  assert.match(sheet.textContent, /gusli-engraved\.svg/);
  assert.match(sheet.textContent, /gusli-outline\.svg/);
  assert.match(sheet.textContent, /500px/);
  assert.equal(fill.style.width, "31%");
});

test("local editor and OBS use separate keys for two independent profiles", async () => {
  const requests = [];
  const storage = new Map();
  const fetch = async (url, options) => {
    const body = options.body && JSON.parse(options.body);
    requests.push({ url, body, headers: options.headers });
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    if (url.endsWith("/goal-sync")) return Response.json({ ok: true });
    const id = body?.profileId ?? url.split("/").pop();
    const data = { id: 123, title: "Тест", currency: "RUB", raised_amount: 31, goal_amount: 100 };
    if (!body) return Response.json({ data });
    return Response.json({ data, readKey: "r".repeat(43) + id, manageKey: "m".repeat(43) + id });
  };
  const editor = client(fetch, storage);
  const profiles = [];
  for (const id of ["one", "two"]) {
    const profile = { id, name: id, goalId: "123", style: {} };
    const result = await editor.connectRemoteGoal(profile, { goalId: "123", token: "test-widget-token" });
    profiles.push({ ...profile, readKey: result.readKey });
  }
  editor.input = { barProfiles: profiles };
  const config = vm.runInContext("RotatorConfig.normalize({...RotatorConfig.defaults(), ...input})", editor);
  const serialized = JSON.stringify(config);
  assert.ok(!serialized.includes("test-widget-token"));
  assert.ok(!serialized.includes("m".repeat(43)));
  assert.ok(!requests.some(request => request.url.includes("test-widget-token")));
  const reopened = client(fetch, storage);
  await reopened.syncSavedGoals(config);
  assert.deepEqual(requests[2].body, { profileId: "one", action: "sync", seconds: 5, goalId: "123" });
  assert.equal(requests[2].headers.Authorization, "Bearer " + "m".repeat(43) + "one");
  assert.equal(requests[3].body.profileId, "two");
  const obs = client(fetch);
  const goal = await obs.loadProfileGoal(JSON.parse(serialized).barProfiles[0]);
  assert.equal(goal.raised_amount, 31);
  assert.equal(requests[4].url, base + "/goal-data/one");
  assert.equal(requests[4].headers.Authorization, "Bearer " + "r".repeat(43) + "one");
  const next = JSON.parse(serialized);
  next.barProfiles.shift();
  await reopened.syncSavedGoals(next, [{ id: "one", remote: true }], config);
  assert.deepEqual(requests[5].body, { profileId: "one", action: "delete" });
  assert.equal(requests.length, 6);
  assert.equal(storage.size, 1);
});

test("remote client rejects insecure addresses and invalid access keys", async () => {
  let calls = 0;
  const fetch = async () => {
    calls++;
    return Response.json({
      data: { id: 123, title: "Тест", currency: "RUB", raised_amount: 31, goal_amount: 100 },
      readKey: "x".repeat(43), manageKey: "x".repeat(43)
    });
  };
  const link = { goalId: "123", token: "test" };
  await assert.rejects(client(fetch, new Map(), "http://example.test").connectRemoteGoal({ id: "one" }, link), /HTTPS/);
  assert.equal(calls, 0);
  const storage = new Map();
  await assert.rejects(client(fetch, storage).connectRemoteGoal({ id: "one" }, link), /ключ/);
  assert.equal(storage.size, 0);
});

function syncFixture(broken) {
  const calls = [];
  const fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push(body.action + ":" + body.profileId);
    if (broken.has(body.profileId)) return Response.json({}, { status: 503 });
    return Response.json({ ok: true });
  };
  const storage = new Map(["a", "b", "c"].map(id => ["da-management:" + base + ":" + id, "m".repeat(43)]));
  const profile = id => ({ id, goalId: "1", readKey: "r".repeat(43), style: { barSyncSeconds: 5 } });
  return { calls, editor: client(fetch, storage), profile };
}

test("one failing profile does not block other syncs and deletions", async () => {
  const { calls, editor, profile } = syncFixture(new Set(["a"]));
  await assert.rejects(editor.syncSavedGoals(
    { barProfiles: [profile("a"), profile("b")] }, [{ id: "c", remote: true }], { barProfiles: [] }), /503/);
  assert.deepEqual(calls, ["sync:a", "sync:b", "delete:c"]);
});

test("retry resyncs every profile and does not repeat a confirmed deletion", async () => {
  const broken = new Set(["a"]);
  const { calls, editor, profile } = syncFixture(broken);
  const config = { barProfiles: [profile("a"), profile("b")] };
  const removed = [{ id: "c", remote: true }];
  await assert.rejects(editor.syncSavedGoals(config, removed, { barProfiles: [] }));
  broken.clear();
  calls.length = 0;
  await editor.syncSavedGoals(config, removed, config, true);
  assert.deepEqual(calls, ["sync:a", "sync:b"]);
});
