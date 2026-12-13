"use strict";

const loadedFonts = new Map();
let fontSequence = 0;
function prepareFont(name, file) {
  if (!name || loadedFonts.has(name)) return;
  const family = "RotatorFont" + ++fontSequence;
  loadedFonts.set(name, family);
  const source = file ? file.arrayBuffer() : Promise.resolve('url("data/fonts/' + encodeURIComponent(name) + '")');
  source.then(data => new FontFace(family, data).load()).then(face => {
    if (loadedFonts.get(name) !== family) return;
    document.fonts.add(face);
    document.dispatchEvent(new Event("rotatorfont"));
  }).catch(() => {
    if (loadedFonts.get(name) === family) loadedFonts.delete(name);
    console.warn("Не удалось загрузить шрифт", name);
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
    document.addEventListener("rotatorfont", () => this.fit());
  }

  stop() {
    this.playing = false;
    this.pendingConfig = null;
    clearTimeout(this.timer);
    this.effect?.cancel();
    this.effect = null;
  }

  start(config, play = true, selection = -1) {
    this.stop();
    this.configure(config);
    this.index = 0;
    this.playing = play && this.queue.length > 1;
    const selected = config.items[selection];
    if (selected && this.queue.includes(selected)) this.index = this.queue.indexOf(selected);
    this.show(this.queue[this.index]);
    if (play && config.animateFirst && this.queue.length && config.animation !== "none") {
      this.animate(true, () => this.schedule());
    } else this.schedule();
  }

  updateConfig(config) {
    if (!this.playing) {
      this.start(config);
      return;
    }
    // Saving again can replace a pending edit or revert it before the transition.
    this.pendingConfig = JSON.stringify(config) === JSON.stringify(this.config) ? null : config;
  }

  configure(config) {
    this.config = config;
    this.queue = config.items.filter(item => item.enabled && item.title.trim());
    const opacity = config.backgroundEnabled ? config.backgroundOpacity / 100 : 0;
    this.root.style.backgroundColor = config.backgroundColor + Math.round(opacity * 255).toString(16).padStart(2, "0");
    this.root.style.textAlign = config.textAlign;
    this.eyebrow.style.color = config.accentColor;
    this.title.style.color = config.textColor;
    this.subtitle.style.color = config.mutedColor;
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
        if (this.pendingConfig) this.applyPendingConfig();
        if (!this.queue.length) return this.show(null);
        this.step(1);
        this.animate(true, () => this.schedule());
      });
    }, delay * 1000);
  }

  applyPendingConfig() {
    const current = this.queue[this.index];
    const oldPosition = this.config.items.indexOf(current);
    this.configure(this.pendingConfig);
    this.pendingConfig = null;
    this.playing = this.queue.length > 1;
    // Match the complete previous item first. A title alone is ambiguous when
    // multiple messages share a heading or messages have been reordered.
    const sameRow = this.config.items[oldPosition];
    const matches = item => item.title === current.title &&
      item.subtitle === current.subtitle &&
      item.enabled === current.enabled;
    const candidate = sameRow && matches(sameRow) ? sameRow :
      this.queue.find(matches);
    this.index = candidate ? this.queue.indexOf(candidate) : -1;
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
