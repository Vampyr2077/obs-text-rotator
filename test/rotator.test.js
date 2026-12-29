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
    this.style = { setProperty(name, value) { this[name] = value; } };
    this.dataset = {};
    this.children = [];
    this.classList = { add() {}, remove() {}, toggle() {} };
    this.hidden = false;
    this.paused = true;
    this.clientWidth = 500;
    this.clientHeight = 90;
    this.scrollWidth = 0;
    this.offsetHeight = 10;
    this.textContent = "";
  }

  get firstChild() { return this.children[0]; }
  get firstElementChild() { return this.children[0]; }
  set firstChild(value) { this.children[0] = value; }
  replaceChildren(...children) { this.children = children; }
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
    this.children = [new FakeElement(), content];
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

function createHarness({ supportsSegmenter = true } = {}) {
  const timers = new Map();
  const listeners = new Map();
  let timerId = 0;
  let lockQueue = Promise.resolve();
  const document = {
    fonts: new Set(),
    createElement() { return new FakeElement(); },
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
    Intl: supportsSegmenter ? Intl : {},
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

test("configuration normalizes stable IDs and rejects invalid dimensions and message counts", () => {
  const { Config } = createHarness();
  const legacy = { title: "Same", subtitle: "Text", enabled: true };
  const normalized = Config.normalize({ items: [legacy, legacy] });
  assert.notEqual(normalized.items[0].id, normalized.items[1].id);
  assert.equal(Config.normalize({ items: [legacy] }).items[0].id, normalized.items[0].id);
  assert.throws(() => Config.normalize({ items: [], width: 500.5 }), /width/);
  assert.throws(() => Config.normalize({ items: [], height: 51 }), /height/);
  assert.throws(() => Config.normalize({ items: Array.from({ length: 101 }, () => legacy) }), /100/);
  assert.equal(Config.normalize({ items: [], idleMotion: "wave" }).idleMotion, "wave");
  assert.throws(() => Config.normalize({ items: [], idleMotion: "shaky" }), /idleMotion/);
  assert.throws(() => Config.normalize({ items: [], idleMotionSpeed: 25 }), /idleMotionSpeed/);
  assert.throws(() => Config.normalize({ items: [], idleMotionIntensity: 301 }), /idleMotionIntensity/);
  assert.throws(() => Config.normalize({ items: [{ title: "Bad motion", idleMotion: "bounce" }] }), /движение надписи/);
});

test("wave title animation has a grapheme-safe fallback when Intl.Segmenter is unavailable", () => {
  const h = createHarness({ supportsSegmenter: false });
  const rotator = new h.Rotator(h.root);
  rotator.config = { idleMotion: "wave" };
  rotator.currentIdleMotion = "wave";
  rotator.setTitle("Hi 🙂");
  assert.equal(rotator.title.children.map(part => part.textContent).join(""), "Hi 🙂");
  assert.equal(rotator.title.children.length, 4);
  assert.equal(rotator.title.children[0].className, "letter-motion");
});

test("idle motion speed and intensity scale the gentle movement", () => {
  const h = createHarness();
  const rotator = new h.Rotator(h.root);
  const cfg = config(h.Config, [{ id: "one", title: "Hello" }], {
    idleMotion: "float", idleMotionSpeed: 200, idleMotionIntensity: 150
  });
  rotator.configure(cfg);
  assert.equal(h.root.style["--idle-icon-duration"], "2.4s");
  assert.equal(h.root.style["--idle-title-duration"], "2.6s");
  assert.equal(h.root.style["--idle-subtitle-duration"], "2.2s");
  assert.equal(h.root.style["--idle-subtitle-delay"], "-1.1s");
  assert.equal(h.root.style["--idle-icon-shift-positive"], "4.5px");
  assert.equal(h.root.style["--idle-icon-tilt-positive"], "4.5deg");
  assert.equal(h.root.style["--idle-letter-shift-negative"], "-0.0375em");
});

test("widget dimensions scale text and icon with the canvas", () => {
  const h = createHarness();
  h.root.clientWidth = 1000;
  h.root.clientHeight = 200;
  const rotator = new h.Rotator(h.root);
  const cfg = config(h.Config, [{ id: "one", title: "Hello", subtitle: "World" }], { width: 1000, height: 200 });
  rotator.configure(cfg);
  rotator.show(cfg.items[0]);
  assert.equal(rotator.contentScale, 2);
  assert.equal(rotator.title.style.fontSize, "64px");
  assert.equal(rotator.subtitle.style.fontSize, "32px");
  assert.equal(rotator.iconFrame.style.height, "112px");
});

test("each message can override idle movement without changing global transitions", () => {
  const h = createHarness();
  const cfg = config(h.Config, [
    { id: "global", title: "Global movement" },
    { id: "off", title: "No movement", idleMotion: "none" },
    { id: "wave", title: "Wave movement", idleMotion: "wave" }
  ], { animation: "fade" });
  const rotator = new h.Rotator(h.root);
  rotator.configure(cfg);
  rotator.show(cfg.items[1]);
  assert.equal(h.root.dataset.idleMotion, "none");
  rotator.show(cfg.items[2]);
  assert.equal(h.root.dataset.idleMotion, "wave");
  assert.equal(cfg.animation, "fade");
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

test("game presets restore matching bar styles without replacing live donation bindings", () => {
  const { Config } = createHarness();
  const base = Config.defaults();
  const first = {
    id: "first", name: "First", number: 2, goalId: "123", readKey: "r".repeat(43),
    style: { barWidth: 480, barSyncSeconds: 5 }
  };
  const preset = Config.normalizeSettings({ ...base, barProfiles: [first] });
  assert.equal(preset.barProfiles[0].readKey, undefined);
  assert.equal(preset.barProfiles[0].goalId, undefined);
  const current = Config.normalize({
    ...base, nextBarNumber: 8,
    barProfiles: [
      { ...first, goalId: "456", style: { barWidth: 360, barSyncSeconds: 10 } },
      { id: "second", name: "Second", number: 4, style: { barWidth: 600 } }
    ]
  });
  const restored = Config.applyPreset(current, preset);
  assert.equal(restored.barProfiles[0].style.barWidth, 480);
  assert.equal(restored.barProfiles[0].style.barSyncSeconds, 10);
  assert.equal(restored.barProfiles[0].goalId, "456");
  assert.equal(restored.barProfiles[0].readKey, first.readKey);
  assert.equal(restored.nextBarNumber, 8);
  assert.deepEqual(restored.barProfiles[1], current.barProfiles[1]);
  assert.deepEqual(Config.applyPreset(current, base).barProfiles, current.barProfiles);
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


test("music settings normalize and keep independent style defaults", () => {
  const { Config } = createHarness();
  const cfg = Config.normalize({
    ...Config.defaults(),
    items: [{ title: "Track" }],
    musicSyncSeconds: 3,
    musicPauseSeconds: 0,
    musicBrowser: true,
    musicAnimation: "fade",
    musicBackgroundType: "gradient",
    musicTextColor: "#abcdef",
  });
  assert.equal(cfg.musicSyncSeconds, 3);
  assert.equal(cfg.musicPauseSeconds, 0);
  assert.equal(cfg.musicBrowser, true);
  assert.equal(cfg.musicAnimation, "fade");
  assert.equal(cfg.musicBackgroundType, "gradient");
  assert.equal(cfg.musicTextColor, "#abcdef");
  assert.equal(Config.musicFontName(cfg), cfg.titleFont);
  assert.equal(Config.musicTextStyle(cfg).fontSize, cfg.musicTextSize + "px");
  assert.throws(() => Config.normalize({ ...cfg, musicSyncSeconds: 0 }), /musicSyncSeconds/);
  assert.throws(() => Config.normalize({ ...cfg, musicBackgroundType: "invalid" }), /musicBackgroundType/);
});

test("music appearance can inherit the current rotator style without changing rotator settings", () => {
  const { Config } = createHarness();
  const cfg = Config.normalize({
    ...Config.defaults(),
    items: [{ title: "Track" }],
    titleFont: "Example.ttf",
    animation: "zoom",
    titleSize: 42,
    textColor: "#123456",
    backgroundEnabled: true,
    backgroundType: "glass",
  });
  const music = Config.musicStyleFromRotator(cfg);
  assert.equal(music.musicFont, "Example.ttf");
  assert.equal(music.musicAnimation, "zoom");
  assert.equal(music.musicTextSize, 42);
  assert.equal(music.musicTextColor, "#123456");
  assert.equal(music.musicBackgroundType, "glass");
  assert.equal(cfg.animation, "zoom");
  assert.equal(cfg.titleSize, 42);
});

test("legacy music settings are migrated into config.json on connection", async () => {
  const { Config, ProjectFolder } = createHarness();
  const directory = new FakeDirectory("data");
  directory.entries.set(".rotator", new FakeFileHandle(".rotator", "obs-text-rotator-v1"));
  const raw = Config.defaults();
  raw.musicSyncSeconds = null;
  raw.musicPauseSeconds = null;
  directory.entries.set("config.json", new FakeFileHandle("config.json", JSON.stringify(raw)));
  directory.entries.set("music-settings.json", new FakeFileHandle("music-settings.json", JSON.stringify({
    syncSeconds: 4, pauseSeconds: 7
  })));
  const project = new ProjectFolder(directory);
  const loaded = await project.connect();
  assert.equal(loaded.musicSyncSeconds, 4);
  assert.equal(loaded.musicPauseSeconds, 7);
});


test("music transition displays and clears the current track when animation is disabled", () => {
  const h = createHarness();
  const caption = new FakeElement();
  caption.children = [new FakeElement()];
  caption.parentElement = new FakeElement();
  const transition = new h.MusicTransition(caption);
  const cfg = h.Config.defaults();
  cfg.musicAnimation = "none";
  transition.show("Artist — Track", cfg);
  assert.equal(caption.firstElementChild.textContent, "Artist — Track");
  assert.equal(caption.parentElement.classList.toggle instanceof Function, true);
  transition.show("", cfg);
  assert.equal(caption.firstElementChild.textContent, "");
});

test("music copies both phases of rotator transitions and keeps the latest track", () => {
  const h = createHarness();
  const player = new h.Rotator(h.root);
  const caption = new FakeElement();
  caption.children = [new FakeElement()];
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
  const line = new FakeElement();
  caption.children = [line];
  line.dataset = {};
  caption.dataset = {};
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

test("rounded backgrounds and padding preserve legacy spacing and limit icon height", () => {
  const h = createHarness();
  const player = new h.Rotator(h.root);
  const items = [{ title: "Test", icon: "logo.svg" }];
  player.start(h.Config.normalize({ items }), false);
  assert.equal(h.root.style.padding, "6px 12px");
  assert.equal(h.root.style.borderRadius, "8px");
  player.start(config(h.Config, items, { cornerRadius: 16, paddingX: 18, paddingY: 20 }), false);
  assert.equal(h.root.style.padding, "20px 18px");
  assert.equal(h.root.style.borderRadius, "16px");
  assert.equal(player.icon.style.height, "44px");
  assert.throws(() => h.Config.normalize({ items, paddingX: -1 }));
});

test("legacy empty icon fields and GIF/WebM attachments survive JSON round trips", () => {
  const { Config } = createHarness();
  const cfg = Config.normalize({
    items: [{ title: "A", icon: "", iconMode: "", iconGap: null, iconColor: null },
      { title: "B", icon: "logo.GIF" }, { title: "C", icon: "video.webm" },
      { title: "D", icon: "../other.webm" }],
    iconNames: { "logo.GIF": "Logo", "video.webm": "Video" }
  });
  assert.equal(cfg.items[0].iconMode, undefined);
  assert.equal(cfg.items[0].iconGap, undefined);
  assert.equal(cfg.items[0].iconColor, undefined);
  assert.equal(cfg.items[1].icon, "logo.GIF");
  assert.equal(cfg.items[2].icon, "video.webm");
  assert.equal(cfg.items[3].icon, undefined);
  assert.equal(cfg.iconNames["video.webm"], "Video");
  assert.equal(JSON.stringify(Config.normalize(JSON.parse(JSON.stringify(cfg)))), JSON.stringify(cfg));
});

test("WebM keeps its own colors, respects padding and releases playback on a GIF row", () => {
  const h = createHarness();
  const player = new h.Rotator(h.root);
  const cfg = config(h.Config, [{ title: "A", icon: "clip.webm" }, { title: "B", icon: "logo.gif" }],
    { iconMode: "custom", paddingY: 24 });
  player.start(cfg, false);
  player.iconVideo.onloadeddata();
  assert.equal(player.iconVideo.paused, false);
  assert.equal(player.iconVideo.style.height, "36px");
  assert.equal(player.iconFrame.style.maskImage, "");
  player.step(1);
  assert.equal(player.iconVideo.paused, true);
  assert.match(player.icon.src, /logo\.gif/);
  assert.equal(player.iconFrame.style.backgroundColor, cfg.iconColor);
});

test("icons use local filenames and allow a zero gap override", () => {
  const { Config } = createHarness();
  const cfg = Config.normalize({ items: [
    { title: "A", icon: "../other.svg" }, { title: "B", icon: "logo.svg", iconGap: 0 }
  ] });
  assert.equal(cfg.iconGap, 12);
  assert.equal(cfg.items[0].icon, undefined);
  assert.equal(cfg.items[0].iconGap, undefined);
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
  assert.equal(cfg.items[0].icon, undefined);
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

test("presets count as resource users and are detached too", () => {
  const { Config } = createHarness();
  const base = Config.defaults();
  const settings = { ...Config.normalizeSettings(base), titleFont: "A.ttf", items: [{ title: "P", icon: "p.png" }] };
  const cfg = Config.normalize({ ...base, profiles: [{ id: "p1", name: "Game", settings }] });
  assert.ok(Config.resourceUsage(cfg, "icons", "p.png")[0].includes("Game"));
  Config.detachResource(cfg, "icons", "p.png");
  Config.detachResource(cfg, "fonts", "A.ttf");
  assert.equal(Config.resourceUsage(cfg, "icons", "p.png").length, 0);
  assert.equal(Config.normalize(cfg).profiles[0].settings.titleFont, "");
});

test("copying the style to the music caption follows the active season", () => {
  const { Config } = createHarness();
  const cfg = Config.normalize({ ...Config.defaults(), seasonProfile: "winter" });
  const style = Config.musicStyleFromRotator(cfg);
  assert.equal(style.musicTextColor, Config.seasonProfiles.winter.textColor);
  assert.equal(style.musicBackgroundColor, Config.seasonProfiles.winter.backgroundColor);
});

test("copying the style carries the season effect and idle motion to the music caption", () => {
  const { Config } = createHarness();
  const cfg = Config.normalize({ ...Config.defaults(), seasonProfile: "autumn", idleMotion: "wave", idleMotionSpeed: 150, idleMotionIntensity: 200 });
  const music = Config.normalize({ ...cfg, ...Config.musicStyleFromRotator(cfg) });
  assert.equal(music.musicSeasonProfile, "autumn");
  assert.equal(music.musicIdleMotion, "wave");
  assert.equal(music.musicIdleMotionSpeed, 150);
  assert.equal(music.musicIdleMotionIntensity, 200);
});

test("chat settings accept a twitch link and reject junk", () => {
  const { Config } = createHarness();
  const read = value => Config.normalize({ ...Config.defaults(), chatChannel: value }).chatChannel;
  assert.equal(read("https://www.twitch.tv/Vampyr_1/about"), "vampyr_1");
  assert.equal(read("#Name"), "name");
  assert.equal(read("bad name"), "");
});
