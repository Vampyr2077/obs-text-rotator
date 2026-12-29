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
    this.style = { setProperty(key, value) { this[key] = String(value); } };
    this.dataset = {};
    this.children = [];
    this.classList = { add() {}, remove() {} };
    this.clientWidth = 500;
    this.clientHeight = 90;
    this.scrollWidth = 0;
    this.offsetHeight = 10;
    this.textContent = "";
  }

  set innerHTML(_html) {
    this.firstChild = new FakeElement();
    const copy = new FakeElement();
    copy.children = [new FakeElement(), new FakeElement(), new FakeElement()];
    const frame = new FakeElement();
    frame.firstChild = new FakeElement();
    frame.lastChild = new FakeElement();
    this.firstChild.children = [frame, copy];
  }

  removeAttribute(name) { delete this[name]; }
  hasAttribute(name) { return name in this; }
  pause() { this.paused = true; }
  play() { this.paused = false; return Promise.resolve(); }
  load() {}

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
    createElement(tag) {
      return tag === "canvas" ? { getContext: () => null } : new FakeElement();
    },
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
  vm.runInContext(rotatorSource + "\nglobalThis.TestRotator = Rotator; globalThis.TestMusicTransition = MusicTransition;", context);
  vm.runInContext(storageSource + "\nglobalThis.TestProjectFolder = ProjectFolder;", context);
  return {
    Config: context.TestConfig,
    Rotator: context.TestRotator,
    MusicTransition: context.TestMusicTransition,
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

test("music copies both phases of rotator transitions and keeps the latest track", () => {
  const h = createHarness();
  const player = new h.Rotator(h.root);
  const caption = new FakeElement();
  caption.firstElementChild = new FakeElement();
  caption.parentElement = { classList: { toggle() {} } };
  const music = new h.MusicTransition(caption);
  const record = (frames, options) => ({
    frames: JSON.stringify(frames), options: JSON.stringify(options),
    cancel() {}, finish() { this.onfinish({ target: this }); }
  });
  player.content.animate = caption.animate = caption.parentElement.animate = record;
  for (const [animation, direction] of [["slide", "horizontal"], ["slide", "vertical"], ["fade", "horizontal"], ["zoom", "horizontal"]]) {
    const cfg = config(h.Config, [], { animation, direction, motionDurationMs: 370 });
    Object.assign(cfg, h.Config.musicStyleFromRotator(cfg));
    player.config = cfg;
    music.show("", cfg);
    music.show("First", cfg);
    assert.equal(music.effect, null);
    music.show("Second", cfg);
    const exit = music.effect;
    player.animate(false, () => {});
    assert.equal(exit.frames, player.effect.frames);
    assert.equal(exit.options, player.effect.options);
    music.show("Third", cfg);
    assert.equal(music.effect, exit);
    assert.equal(caption.firstElementChild.textContent, "First");
    exit.finish();
    assert.equal(caption.firstElementChild.textContent, "Third");
    player.animate(true, () => {});
    assert.equal(music.effect.frames, player.effect.frames);
    assert.equal(music.effect.options, player.effect.options);
    const entry = music.effect;
    music.show("Third", cfg);
    assert.equal(music.effect, entry);
    music.show("", cfg);
    entry.finish();
    assert.equal(caption.firstElementChild.textContent, "");
    music.show("Paused", cfg);
    music.show("", cfg, { animateHide: true });
    const hide = music.effect;
    assert.equal(hide.frames, exit.frames);
    assert.equal(caption.firstElementChild.textContent, "Paused");
    music.show("", cfg, { animateHide: true });
    assert.equal(music.effect, hide);
    music.show("Paused", cfg);
    hide.finish();
    assert.equal(caption.firstElementChild.textContent, "Paused");
    music.show("", cfg, { animateHide: true });
    music.effect.finish();
    assert.equal(caption.firstElementChild.textContent, "");
  }
  const noMotion = h.Config.defaults();
  noMotion.musicAnimation = "none";
  music.show("First", noMotion);
  music.show("Second", noMotion);
  assert.equal(caption.firstElementChild.textContent, "Second");
  assert.equal(music.effect, null);
});

test("music scrolls overflowing text and stops scrolling when the caption fits", () => {
  const h = createHarness();
  const caption = new FakeElement();
  caption.parentElement = { classList: { toggle() {} } };
  const line = caption.firstElementChild = new FakeElement();
  caption.dataset.musicSize = "24";
  caption.dataset.musicAutoFit = "false";
  caption.clientWidth = 100;
  line.offsetWidth = 200;
  const music = new h.MusicTransition(caption);
  const cfg = h.Config.defaults();
  cfg.musicAnimation = "none";
  music.show("Long track", cfg);
  assert.equal(line.dataset.scroll, "Long track");
  music.show("Long track", cfg);
  assert.equal(line.dataset.scroll, "Long track");
  line.offsetWidth = 100;
  music.show("Fits", cfg);
  assert.equal(line.dataset.scroll, undefined);
});

test("background modes keep legacy colors, reset glass edges and fade only the panel", () => {
  const h = createHarness();
  const player = new h.Rotator(h.root);
  const style = h.root.style;
  const legacy = { items: [], backgroundEnabled: true, backgroundColor: "#234567", backgroundOpacity: 42 };
  const show = options => player.start(h.Config.normalize({ ...legacy, ...options }), false);
  show({});
  assert.equal(style["--panel-fill"], "#234567");
  assert.equal(style["--panel-opacity"], "0.42");
  show({ backgroundType: "glass" });
  assert.match(style["--panel-edge"], /inset/);
  show({ backgroundType: "gradient", gradientAngle: 90 });
  assert.match(style["--panel-fill"], /90deg/);
  assert.equal(style["--panel-edge"], "none");
  show({ backgroundType: "fade", fadeDirection: "right", fadeColor: "#123456", fadeWidth: 25 });
  assert.equal(style["--panel-fill"], "linear-gradient(to right, #123456, #123456 75%, #12345600)");
  assert.equal(style.opacity, undefined);
  show({ backgroundEnabled: false });
  assert.equal(style["--panel-opacity"], "0");
  assert.throws(() => show({ backgroundType: "unknown" }));
  assert.throws(() => show({ fadeWidth: 51 }));
});

test("rounded backgrounds and padding preserve legacy spacing and limit icon height", () => {
  const h = createHarness();
  const player = new h.Rotator(h.root);
  const items = [{ title: "Test", icon: "logo.svg" }];
  player.start(h.Config.normalize({ items }), false);
  assert.equal(h.root.style.padding, "3px 8px");
  assert.equal(h.root.style.borderRadius, "0px");
  player.start(config(h.Config, items, { cornerRadius: 16, paddingX: 18, paddingY: 20 }), false);
  assert.equal(h.root.style.padding, "20px 18px");
  assert.equal(h.root.style.borderRadius, "16px");
  assert.equal(player.icon.style.height, "50px");
  assert.throws(() => h.Config.normalize({ items, paddingX: -1 }));
});

test("legacy empty icon fields and GIF/WebM attachments survive JSON round trips", () => {
  const { Config } = createHarness();
  const cfg = Config.normalize({
    items: [{ title: "A", icon: "", iconMode: "", iconGap: null, iconColor: null },
      { title: "B", icon: "logo.GIF" }, { title: "C", icon: "video.webm" },
      { title: "D", icon: "../other.webm" }],
    iconNames: { "logo.GIF": "Logo", "video.webm": "Video" }, barShape: "mug"
  });
  assert.equal(cfg.items[0].iconMode, "");
  assert.equal(cfg.items[0].iconGap, null);
  assert.equal(cfg.items[0].iconColor, null);
  assert.equal(cfg.items[1].icon, "logo.GIF");
  assert.equal(cfg.items[2].icon, "video.webm");
  assert.equal(cfg.items[3].icon, "");
  assert.equal(cfg.iconNames["video.webm"], "Video");
  assert.equal(cfg.barShape, "mug");
  assert.equal(JSON.stringify(Config.normalize(JSON.parse(JSON.stringify(cfg)))), JSON.stringify(cfg));
});

test("WebM keeps its own colors, respects padding and releases playback on a GIF row", () => {
  const h = createHarness();
  const player = new h.Rotator(h.root);
  const cfg = config(h.Config, [{ title: "A", icon: "clip.webm" }, { title: "B", icon: "logo.gif" }],
    { iconMode: "custom", paddingY: 24 });
  player.start(cfg, false);
  assert.equal(player.iconVideo.muted, true);
  assert.equal(player.iconVideo.paused, false);
  assert.equal(player.iconVideo.style.height, "42px");
  assert.equal(player.iconFrame.style.maskImage, "");
  player.step(1);
  assert.equal(player.iconVideo.paused, true);
  assert.equal(player.iconVideo.hasAttribute("src"), false);
  assert.match(player.icon.src, /logo\.gif/);
  assert.equal(player.iconFrame.style.backgroundColor, cfg.iconColor);
});

test("icons use local filenames and allow a zero gap override", () => {
  const { Config } = createHarness();
  const cfg = Config.normalize({ items: [
    { title: "A", icon: "../other.svg" }, { title: "B", icon: "logo.svg", iconGap: 0 }
  ] });
  assert.equal(cfg.iconGap, 12);
  assert.equal(cfg.items[0].icon, "");
  assert.equal(cfg.items[0].iconGap, null);
  assert.equal(cfg.items[1].icon, "logo.svg");
  assert.equal(cfg.items[1].iconGap, 0);
  assert.throws(() => Config.normalize({ items: [{ title: "C", iconGap: -1 }] }));
});

test("icon labels survive export and tint overrides follow the selected message", () => {
  const h = createHarness();
  const player = new h.Rotator(h.root);
  const icon = "social.svg";
  const cfg = config(h.Config, [
    { title: "A", icon, iconColor: "#111111" },
    { title: "B", icon, iconMode: "title" },
    { title: "C", icon, iconMode: "custom", iconColor: "#abcdef" },
    { title: "D", icon, iconMode: "original" }
  ], { iconMode: "custom", iconColor: "#123456", iconNames: { [icon]: "Social" } });
  const restored = h.Config.normalize(JSON.parse(JSON.stringify(cfg)));
  assert.equal(restored.iconNames[icon], "Social");
  for (const [index, color] of ["#123456", cfg.textColor, "#abcdef", ""].entries()) {
    player.start(restored, false, index);
    assert.equal(player.iconFrame.style.backgroundColor, color);
    assert.equal(player.icon.style.opacity, color ? "0" : "");
  }
});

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

test("preview and widget both skip disabled rows even when selected", () => {
  const h = createHarness();
  const cfg = config(h.Config, [
    { id: "off", title: "Disabled", enabled: false },
    { id: "on", title: "Enabled", enabled: true }
  ]);
  const preview = new h.Rotator(h.root);
  preview.start(cfg, false, 0);
  assert.equal(preview.title.textContent, "Enabled");
  assert.equal(preview.queue.length, 1);

  const widget = new h.Rotator(new FakeElement());
  widget.start(cfg, true, 0);
  assert.equal(widget.title.textContent, "Enabled");
  assert.equal(widget.queue.length, 1);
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

test("resource usage covers hidden rows and inherited fonts, detaching keeps unrelated choices", () => {
  const { Config } = createHarness();
  const cfg = Config.normalize({
    items: [{ title: "Hidden", icon: "logo.svg", enabled: false }, { title: "Other", icon: "other.png" }],
    titleFont: "A.ttf", subtitleFont: "B.ttf", musicFont: "C.ttf", iconNames: { "logo.svg": "Logo" }
  });
  assert.match(Config.resourceUsage(cfg, "icons", "logo.svg")[0], /Hidden.*скрыта/);
  assert.equal(Config.musicFontName(cfg), "A.ttf");
  assert.equal(Config.resourceUsage(cfg, "fonts", "A.ttf").length, 3);
  assert.equal(Config.resourceUsage(cfg, "fonts", "B.ttf").length, 1);
  cfg.separateMusicFont = true;
  assert.equal(Config.musicFontName(cfg), "C.ttf");
  assert.equal(Config.resourceUsage(cfg, "fonts", "A.ttf").length, 2);
  Config.detachResource(cfg, "fonts", "C.ttf");
  assert.equal(Config.musicFontName(cfg), "");
  Config.detachResource(cfg, "icons", "logo.svg");
  Config.detachResource(cfg, "fonts", "A.ttf");
  assert.equal(cfg.items[0].icon, "");
  assert.equal(cfg.iconNames["logo.svg"], undefined);
  assert.equal(cfg.items[1].icon, "other.png");
  assert.equal(cfg.titleFont, "");
  assert.equal(cfg.subtitleFont, "B.ttf");
});

test("deletion requires an up-to-date config and an unchanged, unreferenced file", async () => {
  const h = createHarness();
  const dir = new FakeDirectory("data");
  dir.entries.set(".rotator", new FakeFileHandle(".rotator", "obs-text-rotator-v1"));
  const project = new h.ProjectFolder(dir);
  const cfg = await project.connect();
  const file = { name: "test.svg", size: 12, lastModified: 1 };
  const removals = [{ kind: "icons", file: { ...file } }];
  const handle = await project.icons.getFileHandle(file.name, { create: true });
  handle.getFile = async () => file;
  cfg.items[0].icon = file.name;
  assert.ok(await project.save(cfg, removals));
  assert.ok(project.icons.entries.has(file.name));
  cfg.items[0].icon = "";
  file.lastModified++;
  assert.match(await project.save(cfg, removals), /изменился/);
  assert.ok(project.icons.entries.has(file.name));
  file.lastModified--;
  const json = await dir.getFileHandle("config.json");
  json.value += " ";
  await assert.rejects(project.save(cfg, removals), /другом окне/);
  assert.ok(project.icons.entries.has(file.name));
  json.value = project.original;
  await project.save(cfg, removals);
  assert.ok(!project.icons.entries.has(file.name));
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
