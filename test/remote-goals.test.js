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
    const source = read(file).replace('const DA_API_BASE = "";', 'const DA_API_BASE = "' + address + '";');
    vm.runInContext(source, context);
  }
  return context;
}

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
  assert.deepEqual(requests[2].body, { profileId: "one", action: "sync", seconds: 5 });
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
