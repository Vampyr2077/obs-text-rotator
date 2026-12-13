"use strict";

const loadedFonts = new Map();
const loadedFontFaces = new Map();
let fontSequence = 0;
function prepareFont(name, file, refresh = false) {
  if (!name || (loadedFonts.has(name) && !refresh)) return;
  const oldFamily = loadedFonts.get(name);
  const oldFace = loadedFontFaces.get(name);
  const family = "RotatorFont" + ++fontSequence;
  loadedFonts.set(name, family);
  const source = file ? file.arrayBuffer() : Promise.resolve('url("data/fonts/' + encodeURIComponent(name) + '?v=' + (window.rotatorFontRevision || 0) + '")');
  source.then(data => new FontFace(family, data).load()).then(face => {
    if (loadedFonts.get(name) !== family) return;
    document.fonts.add(face);
    if (oldFace) document.fonts.delete(oldFace);
    loadedFontFaces.set(name, face);
    document.dispatchEvent(new Event("rotatorfont"));
  }).catch(() => {
    if (loadedFonts.get(name) === family) {
      if (oldFamily) loadedFonts.set(name, oldFamily);
      else loadedFonts.delete(name);
      document.dispatchEvent(new Event("rotatorfont"));
    }
    console.warn("Не удалось загрузить шрифт", name);
    document.dispatchEvent(new CustomEvent("rotatorfonterror", { detail: { name } }));
  });
}

class Rotator {
  constructor(root, onChange = () => {}) {
    this.root = root;
    this.onChange = onChange;
    root.classList.add("rotator");
    root.innerHTML = '<div class="copy"><div class="eyebrow"></div><div class="headline"></div><div class="subtitle"></div></div>';
    this.copy = root.firstChild;
    [this.eyebrow, this.title, this.subtitle] = this.copy.children;
    document.addEventListener("rotatorfont", () => {
      if (!this.config) return;
      const queue = this.queue;
      const index = this.index;
      this.configure(this.config, this.includeDisabled);
      this.queue = queue;
      this.index = index;
      this.fit();
    });
  }

  stop() {
    this.playing = false;
    this.pendingConfig = null;
    clearTimeout(this.timer);
    this.effect?.cancel();
    this.effect = null;
  }

  start(config, play = true, selection = -1, includeDisabled = false, animateFirst = config.animateFirst) {
    this.stop();
    this.configure(config, includeDisabled);
    this.index = 0;
    this.playing = play && this.queue.length > 1;
    const selected = config.items[selection];
    if (selected && this.queue.includes(selected)) this.index = this.queue.indexOf(selected);
    this.show(this.queue[this.index]);
    if (play && animateFirst && this.queue.length && config.animation !== "none") {
      this.animate(true, () => this.schedule());
    } else this.schedule();
  }

  updateConfig(config) {
    if (!this.playing) {
      const current = this.queue?.[this.index];
      const selection = current ? config.items.findIndex(item => item.id === current.id) : -1;
      this.start(config, true, selection);
      return;
    }
    // Saving again can replace a pending edit or revert it before the transition.
    this.pendingConfig = JSON.stringify(config) === JSON.stringify(this.config) ? null : config;
  }

  configure(config, includeDisabled = this.includeDisabled || false) {
    this.config = config;
    this.includeDisabled = includeDisabled;
    this.queue = config.items.filter(item => (includeDisabled || item.enabled) && item.title.trim());
    const opacity = config.backgroundEnabled ? config.backgroundOpacity / 100 : 0;
    this.root.style.backgroundColor = config.backgroundColor + Math.round(opacity * 255).toString(16).padStart(2, "0");
    this.root.style.textAlign = config.textAlign;
    this.root.style.width = config.width + "px";
    this.root.style.height = config.height + "px";
    this.eyebrow.style.color = config.accentColor;
    this.title.style.color = config.textColor;
    this.subtitle.style.color = config.mutedColor;
    this.subtitle.style.textDecoration = config.subtitleUnderline ? "underline" : "none";
    this.title.style.letterSpacing = config.letterSpacing + "px";
    this.title.style.fontWeight = config.titleWeight;
    this.subtitle.style.fontWeight = config.subtitleWeight;
    const font = name => loadedFonts.has(name) ? loadedFonts.get(name) + ', "Segoe UI", sans-serif' : "inherit";
    this.title.style.fontFamily = font(config.titleFont);
    this.subtitle.style.fontFamily = font(config.separateSubtitleFont ? config.subtitleFont : config.titleFont);
  }

  show(item) {
    this.eyebrow.textContent = item ? this.config.eyebrow : "";
    this.title.textContent = item?.title || "";
    this.subtitle.textContent = item?.subtitle || "";
    this.fit();
    this.onChange(item);
  }

  fit() {
    if (!this.config) return;
    const { titleSize, subtitleSize, autoFit } = this.config;
    const lines = [this.title, this.subtitle];
    const sizes = [titleSize, subtitleSize];
    const overflow = line => line.scrollWidth > line.clientWidth;
    lines.forEach((line, i) => {
      line.style.fontSize = sizes[i] + "px";
      if (autoFit) {
        while (sizes[i] > 8 && overflow(line)) line.style.fontSize = --sizes[i] + "px";
      }
    });
    const tooHigh = () => this.copy.offsetHeight > this.root.clientHeight - 6;
    if (autoFit) {
      while (tooHigh() && Math.max(...sizes) > 8) {
        const i = sizes[0] >= sizes[1] ? 0 : 1;
        lines[i].style.fontSize = --sizes[i] + "px";
      }
    }
    this.root.dataset.clipped = String(tooHigh() || [...this.copy.children].some(overflow));
  }

  schedule() {
    if (!this.playing) return;
    const delay = this.queue[this.index].durationSeconds ?? this.config.intervalSeconds;
    this.timer = setTimeout(() => {
      this.animate(false, () => {
        const currentWasRemoved = this.pendingConfig ? this.applyPendingConfig() : false;
        if (!this.queue.length) return this.show(null);
        if (currentWasRemoved) this.show(this.queue[this.index]);
        else this.step(1);
        this.animate(true, () => this.schedule());
      });
    }, delay * 1000);
  }

  applyPendingConfig() {
    const current = this.queue[this.index];
    const oldQueue = this.queue;
    const oldPosition = oldQueue.indexOf(current);
    const nextConfig = this.pendingConfig;
    this.configure(nextConfig, this.includeDisabled);
    this.pendingConfig = null;
    this.playing = this.queue.length > 1;
    const currentIndex = current ? this.queue.findIndex(item => item.id === current.id) : -1;
    if (currentIndex >= 0) {
      this.index = currentIndex;
      return false;
    }
    for (let offset = 1; offset <= oldQueue.length; offset++) {
      const oldItem = oldQueue[(oldPosition + offset) % oldQueue.length];
      const successor = oldItem && this.queue.findIndex(item => item.id === oldItem.id);
      if (successor >= 0) {
        this.index = successor;
        return true;
      }
    }
    this.index = 0;
    return true;
  }

  step(delta) {
    const queue = this.queue;
    if (!queue.length) return;
    if (delta === 1 && this.index === queue.length - 1 && this.config.randomOrder && queue.length > 1) {
      const last = queue[this.index];
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
      if (queue[0] === last) [queue[0], queue[1]] = [queue[1], queue[0]];
    }
    this.index = (this.index + delta + queue.length) % queue.length;
    this.show(queue[this.index]);
  }

  animate(entering, done) {
    const { animation, direction, motionDurationMs } = this.config;
    if (animation === "none") return done();
    const axis = direction === "vertical" ? "Y" : "X";
    const transforms = {
      slide: "translate" + axis + "(" + (entering ? 36 : -36) + "px)",
      zoom: entering ? "scale(1.05)" : "scale(.94)",
      fade: "none"
    };
    const frames = [{ opacity: 0, transform: transforms[animation] }, { opacity: 1, transform: "none" }];
    this.effect = this.copy.animate(entering ? frames : frames.reverse(), { duration: motionDurationMs, easing: "ease" });
    this.effect.onfinish = event => {
      if (event.target === this.effect) done();
    };
  }
}
