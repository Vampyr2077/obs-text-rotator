"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const configSource = fs.readFileSync(path.join(root, "assets/js/config.js"), "utf8");
const rotatorSource = fs.readFileSync(path.join(root, "assets/js/rotator.js"), "utf8");
const storageSource = fs.readFileSync(path.join(root, "assets/js/storage.js"), "utf8");

class FakeElement {
  constructor() {
    this.style = { setProperty() {} };
    this.dataset = {};
    this.children = [];
    this.classList = { add() {}, remove() {} };
    this.hidden = false;
    this.paused = true;
    this.clientWidth = 500;
    this.clientHeight = 90;
    this.scrollWidth = 0;
    this.offsetHeight = 10;
    this.textContent = "";
  }

  get firstChild() { return this.children[0]; }
  set firstChild(value) { this.children[0] = value; }
  dispatchEvent() {}

  set innerHTML(_html) {
    const content = new FakeElement();
    const frame = new FakeElement();
    const image = new FakeElement();
    const video = new FakeElement();
    video.pause = () => { video.paused = true; };
    video.play = async () => { video.paused = false; };
    video.load = () => {};
    frame.children = [image, video];
    const copy = new FakeElement();
    copy.children = [new FakeElement(), new FakeElement(), new FakeElement()];
    content.children = [frame, copy];
    this.firstChild = content;
  }

  querySelector(selector) {
    return selector === "video" ? this.children[1] : selector === "img" ? this.children[0] : null;
  }
  removeAttribute() {}

  animate() {
    throw new Error("Animations are disabled in scheduler tests.");
  }
}

class FakeFileHandle {
  constructor(name, value = "") { this.name = name; this.value = value; }
  async getFile() { return { text: async () => this.value }; }
  async createWritable() {
    let nextValue = this.value;
    return {
      write: async value => { nextValue = value; },
      close: async () => { this.value = nextValue; },
      abort: async () => {}
    };
  }
}

class FakeDirectory {
  constructor(name) { this.name = name; this.entries = new Map(); }
  async getFileHandle(name, options = {}) {
    let entry = this.entries.get(name);
    if (!entry && options.create) {
      entry = new FakeFileHandle(name);
      this.entries.set(name, entry);
    }
    if (!(entry instanceof FakeFileHandle)) {
      const error = new Error("File not found");
      error.name = "NotFoundError";
      throw error;
    }
    return entry;
  }
  async getDirectoryHandle(name, options = {}) {
    let entry = this.entries.get(name);
    if (!entry && options.create) {
      entry = new FakeDirectory(name);
      this.entries.set(name, entry);
    }
    if (!(entry instanceof FakeDirectory)) {
      const error = new Error("Directory not found");
      error.name = "NotFoundError";
      throw error;
    }
    return entry;
  }
  async *keys() { yield* this.entries.keys(); }
  async removeEntry(name) { this.entries.delete(name); }
}

function createHarness() {
  const timers = new Map();
  const listeners = new Map();
  let timerId = 0;
  let lockQueue = Promise.resolve();
  const document = {
    fonts: new Set(),
    addEventListener(name, listener) {
      const callbacks = listeners.get(name) || [];
      callbacks.push(listener);
      listeners.set(name, callbacks);
    },
    dispatchEvent(event) {
      for (const listener of listeners.get(event.type) || []) listener(event);
    }
  };
  const context = vm.createContext({
    document,
    window: { rotatorFontRevision: 0 },
    console: { warn() {} },
    Event: class Event { constructor(type) { this.type = type; } },
    CustomEvent: class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    Date: class FixedDate extends Date { static now() { return 1700000000000; } },
    location: { host: "", pathname: "/settings.html" },
    navigator: {
      locks: {
        request(_name, callback) {
          const result = lockQueue.then(callback);
          lockQueue = result.catch(() => {});
          return result;
        }
      }
    },
    setTimeout(callback, delay) {
      const id = ++timerId;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); }
  });
  vm.runInContext(configSource + "\nglobalThis.TestConfig = RotatorConfig;", context);
  vm.runInContext(rotatorSource + "\nglobalThis.TestRotator = Rotator;", context);
  vm.runInContext(storageSource + "\nglobalThis.TestProjectFolder = ProjectFolder;", context);
  return {
    Config: context.TestConfig,
    Rotator: context.TestRotator,
    ProjectFolder: context.TestProjectFolder,
    root: new FakeElement(),
    nextTimer() {
      const next = timers.entries().next();
      assert.equal(next.done, false, "expected a pending rotation timer");
      const [id, timer] = next.value;
      timers.delete(id);
      timer.callback();
      return timer.delay;
    },
    pendingDelays() { return [...timers.values()].map(timer => timer.delay); }
  };
}

function config(Config, items, overrides = {}) {
  return Config.normalize({ ...Config.defaults(), animation: "none", animateFirst: false, items, ...overrides });
}

test("configuration normalizes stable IDs and rejects invalid dimensions and message counts", () => {
  const { Config } = createHarness();
  const legacy = { title: "Same", subtitle: "Text", enabled: true };
  const normalized = Config.normalize({ items: [legacy, legacy] });
  assert.notEqual(normalized.items[0].id, normalized.items[1].id);
  assert.equal(Config.normalize({ items: [legacy] }).items[0].id, normalized.items[0].id);
  assert.throws(() => Config.normalize({ items: [], width: 500.5 }), /width/);
  assert.throws(() => Config.normalize({ items: [], height: 51 }), /height/);
  assert.throws(() => Config.normalize({ items: Array.from({ length: 101 }, () => legacy) }), /100/);
});

test("personal profiles keep complete normalized settings without an arbitrary count limit", () => {
  const { Config } = createHarness();
  const base = Config.defaults();
  const profiles = [{ id: "valorant", name: "Valorant", settings: { ...base, width: 800, items: [{ id: "v", title: "Ranked" }] } }];
  const normalized = Config.normalize({ ...base, profiles });
  assert.equal(normalized.profiles.length, 1);
  assert.equal(normalized.profiles[0].settings.width, 800);
  assert.equal(normalized.profiles[0].settings.items[0].title, "Ranked");
  assert.equal("profiles" in normalized.profiles[0].settings, false);
  const manyProfiles = Array.from({ length: 6 }, (_, index) => ({ ...profiles[0], id: "p" + index, name: "Profile " + index }));
  assert.equal(Config.normalize({ ...base, profiles: manyProfiles }).profiles.length, 6);
  assert.throws(() => Config.normalize({ ...base, profiles: [profiles[0], { ...profiles[0], id: "other", name: "VALORANT" }] }), /уникальными/);
});

test("preview includes disabled rows while normal widget queue skips them", () => {
  const h = createHarness();
  const cfg = config(h.Config, [
    { id: "off", title: "Disabled", enabled: false },
    { id: "on", title: "Enabled", enabled: true }
  ]);
  const preview = new h.Rotator(h.root);
  preview.start(cfg, false, 0, true, false);
  assert.equal(preview.title.textContent, "Disabled");
  assert.equal(preview.queue.length, 2);

  const widget = new h.Rotator(new FakeElement());
  widget.start(cfg, true, 0);
  assert.equal(widget.title.textContent, "Enabled");
  assert.equal(widget.queue.length, 1);
});

test("GIF icons use the image layer and WebM icons use the video layer", () => {
  const h = createHarness();
  const gif = new h.Rotator(h.root);
  gif.start(config(h.Config, [{ id: "gif", title: "GIF", enabled: true, icon: "loop.gif" }]), false);
  assert.equal(gif.icon.src, "data/icons/loop.gif?v=0");
  gif.icon.onload({ type: "load" });
  assert.equal(gif.icon.hidden, false);

  const webm = new h.Rotator(new FakeElement());
  webm.start(config(h.Config, [{ id: "webm", title: "WebM", enabled: true, icon: "sticker.webm" }]), false);
  assert.equal(webm.iconVideo.src, "data/icons/sticker.webm?v=0");
  assert.equal(webm.icon.hidden, true);
  webm.iconVideo.onloadeddata();
  assert.equal(webm.iconVideo.hidden, false);
});

test("reordering identical messages follows their stable IDs", () => {
  const h = createHarness();
  const first = { id: "first", title: "Same", subtitle: "Same", enabled: true };
  const second = { id: "second", title: "Same", subtitle: "Same", enabled: true };
  const player = new h.Rotator(h.root);
  player.start(config(h.Config, [first, second]), true, 1);
  player.updateConfig(config(h.Config, [second, first]));
  h.nextTimer();
  assert.equal(player.queue[player.index].id, "first");
});

test("removing the current message advances to the next surviving row", () => {
  const h = createHarness();
  const items = ["a", "b", "c"].map(id => ({ id, title: id, enabled: true }));
  const player = new h.Rotator(h.root);
  player.start(config(h.Config, items), true);
  h.nextTimer();
  assert.equal(player.queue[player.index].id, "b");
  player.updateConfig(config(h.Config, [items[0], items[2]]));
  h.nextTimer();
  assert.equal(player.queue[player.index].id, "c");
});

test("adding a duplicate row keeps the current row and advances in the new order", () => {
  const h = createHarness();
  const a = { id: "a", title: "One", enabled: true };
  const duplicate = { id: "a-copy", title: "One", enabled: true };
  const b = { id: "b", title: "Two", enabled: true };
  const player = new h.Rotator(h.root);
  player.start(config(h.Config, [a, b]), true);
  player.updateConfig(config(h.Config, [a, duplicate, b]));
  h.nextTimer();
  assert.equal(player.queue[player.index].id, "a-copy");
});

test("empty queues stop cleanly and restart when a message is added", () => {
  const h = createHarness();
  const a = { id: "a", title: "One", enabled: true };
  const b = { id: "b", title: "Two", enabled: true };
  const player = new h.Rotator(h.root);
  player.start(config(h.Config, [a, b]), true);
  player.updateConfig(config(h.Config, [
    { ...a, enabled: false }, { ...b, enabled: false }
  ]));
  h.nextTimer();
  assert.equal(player.title.textContent, "");
  assert.deepEqual(h.pendingDelays(), []);

  player.updateConfig(config(h.Config, [{ id: "c", title: "Back", enabled: true }]));
  assert.equal(player.title.textContent, "Back");
  assert.equal(player.playing, false);
});

test("new interval values take effect on the next scheduled row", () => {
  const h = createHarness();
  const items = [
    { id: "a", title: "One", enabled: true, durationSeconds: 2 },
    { id: "b", title: "Two", enabled: true, durationSeconds: 3 }
  ];
  const player = new h.Rotator(h.root);
  player.start(config(h.Config, items), true);
  assert.deepEqual(h.pendingDelays(), [2000]);
  player.updateConfig(config(h.Config, [
    { ...items[0], durationSeconds: 5 }, { ...items[1], durationSeconds: 7 }
  ]));
  assert.equal(h.nextTimer(), 2000);
  assert.equal(player.queue[player.index].id, "b");
  assert.deepEqual(h.pendingDelays(), [7000]);
});

test("simultaneous editors reject stale writes instead of overwriting newer settings", async () => {
  const h = createHarness();
  const directory = new FakeDirectory("data");
  directory.entries.set(".rotator", new FakeFileHandle(".rotator", "obs-text-rotator-v1"));
  directory.entries.set("config.json", new FakeFileHandle("config.json", JSON.stringify(h.Config.defaults())));
  const first = new h.ProjectFolder(directory);
  const second = new h.ProjectFolder(directory);
  const [firstConfig, secondConfig] = await Promise.all([first.connect(), second.connect()]);
  firstConfig.items[0].title = "Saved by first editor";
  secondConfig.items[0].title = "Stale second draft";

  await first.save(firstConfig);
  await assert.rejects(second.save(secondConfig), /изменился в другом окне/);
  const configFile = await directory.getFileHandle("config.json");
  const stored = JSON.parse(await (await configFile.getFile()).text());
  assert.equal(stored.items[0].title, "Saved by first editor");
  assert.equal((await first.history()).length, 1);
});

test("rapid saves keep unique backups and retain the latest five", async () => {
  const h = createHarness();
  const directory = new FakeDirectory("data");
  directory.entries.set(".rotator", new FakeFileHandle(".rotator", "obs-text-rotator-v1"));
  directory.entries.set("config.json", new FakeFileHandle("config.json", JSON.stringify(h.Config.defaults())));
  const project = new h.ProjectFolder(directory);
  const cfg = await project.connect();

  for (let version = 1; version <= 7; version++) {
    cfg.items[0].title = `Version ${version}`;
    await project.save(cfg);
  }

  const names = await project.history();
  assert.equal(names.length, 5);
  assert.equal(new Set(names).size, 5);
  const previousTitles = await Promise.all(names.map(async name => {
    const file = await project.backups.getFileHandle(name);
    return JSON.parse(await (await file.getFile()).text()).items[0].title;
  }));
  assert.deepEqual(previousTitles, ["Version 6", "Version 5", "Version 4", "Version 3", "Version 2"], names.join(", "));
});
