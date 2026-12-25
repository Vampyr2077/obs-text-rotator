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

function paintPanelBackground(root, config) {
  let fill = config.backgroundColor;
  let edge = "none";
  if (config.backgroundType === "gradient") {
    fill = `linear-gradient(${config.gradientAngle}deg, ${config.gradientStartColor}, ${config.gradientEndColor})`;
  } else if (config.backgroundType === "glass") {
    const shine = config.glassShine / 100;
    const border = config.glassBorder / 100;
    fill = `linear-gradient(126deg, rgba(255,255,255,${shine}), transparent 32%, transparent 58%, rgba(220,242,255,${shine * 0.6})),
      linear-gradient(175deg, ${config.glassColor}c0, ${config.glassColor})`;
    edge = `inset 0 1px 0 rgba(255,255,255,${border}), inset 0 0 0 1px rgba(255,255,255,${border * 0.7}),
      inset 0 -8px 26px rgba(220,242,255,${shine * 0.35})`;
  } else if (config.backgroundType === "fade") {
    const { fadeColor: color, fadeWidth: width, fadeDirection } = config;
    const left = fadeDirection === "right" ? color : `${color}00, ${color} ${width}%`;
    const right = fadeDirection === "left" ? color : `${color} ${100 - width}%, ${color}00`;
    fill = `linear-gradient(to right, ${left}, ${right})`;
  }
  const { style } = root;
  style.setProperty("--panel-fill", fill);
  style.setProperty("--panel-edge", edge);
  style.setProperty("--panel-opacity", config.backgroundEnabled ? config.backgroundOpacity / 100 : 0);
}

function paintMusicCaption(caption, config) {
  const frame = caption.parentElement;
  frame.style.justifyContent = config.musicTextAlign;
  const { musicPaddingX: paddingX, musicPaddingY: paddingY } = config;
  frame.style.paddingInline = `min(${paddingX}px, 45%)`;
  frame.style.paddingBlock = `min(${paddingY}px, var(--music-padding-limit, ${paddingY}px))`;
  frame.style.borderRadius = config.musicCornerRadius + "px";
  paintPanelBackground(frame, {
    backgroundType: config.musicBackgroundType,
    backgroundEnabled: config.musicBackgroundType !== "none",
    backgroundColor: config.musicBackgroundColor,
    backgroundOpacity: config.musicBackgroundOpacity,
    gradientStartColor: config.musicGradientStartColor,
    gradientEndColor: config.musicGradientEndColor,
    gradientAngle: config.musicGradientAngle,
    glassColor: config.musicGlassColor,
    glassShine: config.musicGlassShine,
    glassBorder: config.musicGlassBorder,
    fadeColor: config.musicFadeColor,
    fadeDirection: config.musicFadeDirection,
    fadeWidth: config.musicFadeWidth,
  });
  Object.assign(caption.style, RotatorConfig.musicTextStyle(config));
  caption.dataset.musicSize = config.musicTextSize;
  caption.dataset.musicAutoFit = config.musicAutoFit;
  fitMusicCaption(caption);
}

function fitMusicCaption(caption) {
  const size = Number(caption.dataset.musicSize);
  if (!size) return;
  const line = caption.firstElementChild;
  caption.style.fontSize = size + "px";
  if (!caption.clientWidth) return;

  if (caption.dataset.musicAutoFit === "true" && line.offsetWidth > caption.clientWidth) {
    let low = 10;
    let high = Math.floor(size);
    while (low < high) {
      const candidate = Math.ceil((low + high) / 2);
      caption.style.fontSize = candidate + "px";
      if (line.offsetWidth <= caption.clientWidth) low = candidate;
      else high = candidate - 1;
    }
    caption.style.fontSize = low + "px";
  }
  if (line.offsetWidth > caption.clientWidth) {
    line.dataset.scroll = line.textContent;
    line.style.setProperty("--scroll-duration", (line.offsetWidth + 48) / 45 + "s");
  } else {
    delete line.dataset.scroll;
  }
}

function animateContent(content, config, entering, done) {
  const { animation, direction, motionDurationMs } = config;
  const axis = direction === "vertical" ? "Y" : "X";
  const transforms = {
    slide: "translate" + axis + "(" + (entering ? 36 : -36) + "px)",
    zoom: entering ? "scale(1.05)" : "scale(.94)",
    fade: "none"
  };
  const frames = [{ opacity: 0, transform: transforms[animation] }, { opacity: 1, transform: "none" }];
  const effect = content.animate(entering ? frames : frames.reverse(), { duration: motionDurationMs, easing: "ease" });
  effect.onfinish = done;
  return effect;
}

class MusicTransition {
  constructor(caption) {
    this.caption = caption;
    this.line = caption.firstElementChild;
    this.target = this.line.textContent;
    this.effect = null;
  }

  show(text, config, { replay = false, animateHide = false } = {}) {
    if (!replay && text === this.target && !this.effect) return;
    this.motion = {
      animation: config.musicAnimation,
      direction: config.musicDirection,
      motionDurationMs: config.musicMotionDurationMs,
    };
    if ((!text && !animateHide) || this.motion.animation === "none") {
      this.target = text;
      this.effect?.cancel();
      this.effect = null;
      this.leaving = false;
      this.hiding = false;
      this.display();
      return;
    }
    if (!replay && text === this.target) return;
    this.target = text;
    if (this.hiding) {
      this.effect.cancel();
      this.effect = null;
      this.hiding = false;
      if (text === this.line.textContent) return;
    }
    if (!text) {
      this.effect?.cancel();
      this.leaving = false;
      this.hiding = true;
      this.effect = animateContent(this.caption.parentElement, this.motion, false, event => {
        if (event.target !== this.effect) return;
        this.hiding = false;
        this.effect = null;
        this.display();
      });
      return;
    }
    // Keep only the newest track while the previous title is leaving.
    if (this.leaving) return;
    this.effect?.cancel();
    if (!this.line.textContent) {
      this.display();
      if (config.musicAnimateFirst) this.enter();
      return;
    }
    this.leaving = true;
    this.effect = animateContent(this.caption, this.motion, false, event => {
      if (event.target !== this.effect) return;
      this.leaving = false;
      this.display();
      this.enter();
    });
  }

  display() {
    delete this.line.dataset.scroll;
    this.line.textContent = this.target;
    this.caption.parentElement.classList.toggle("music-empty", !this.target);
    fitMusicCaption(this.caption);
  }

  enter() {
    this.effect = animateContent(this.caption, this.motion, true, event => {
      if (event.target === this.effect) this.effect = null;
    });
  }
}

class Rotator {
  constructor(root, onChange = () => {}, iconSource = (name, revision) => "data/icons/" + encodeURIComponent(name) + "?v=" + revision) {
    this.root = root;
    this.measure = document.createElement("canvas").getContext("2d");
    this.baseline = document.createElement("span");
    this.baseline.style.display = "inline-block";
    this.onChange = onChange;
    root.classList.add("rotator");
    root.innerHTML = '<div class="content"><span class="icon-frame" hidden><img alt="" hidden><video muted loop playsinline hidden aria-hidden="true"></video></span><div class="copy"><div class="eyebrow"></div><div class="headline"></div><div class="subtitle"></div></div></div>';
    this.content = root.firstChild;
    [this.iconFrame, this.copy] = this.content.children;
    this.icon = this.iconFrame.firstChild;
    this.iconVideo = this.iconFrame.lastChild;
    this.iconVideo.muted = true;
    this.iconSource = iconSource;
    const mediaReady = event => {
      if (event.target !== this.media || !this.currentIcon) return;
      this.iconFrame.hidden = this.media.hidden = event.type === "error";
      this.fit();
      this.root.dispatchEvent(new Event("iconfit"));
    };
    this.icon.onload = this.icon.onerror = mediaReady;
    this.iconVideo.onloadeddata = this.iconVideo.onerror = mediaReady;
    [this.eyebrow, this.title, this.subtitle] = this.copy.children;
    document.addEventListener("rotatorfont", () => {
      if (!this.config) return;
      const queue = this.queue;
      const index = this.index;
      this.configure(this.config);
      this.queue = queue;
      this.index = index;
      this.fit();
    });
  }

  stop() {
    this.iconVideo.pause();
    this.playing = false;
    this.pendingConfig = null;
    clearTimeout(this.timer);
    this.effect?.cancel();
    this.effect = null;
  }

  start(config, play = true, selection = -1, animateFirst = config.animateFirst) {
    this.stop();
    this.configure(config);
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

  configure(config) {
    this.config = config;
    this.queue = config.items.filter(item => item.enabled && item.title.trim());
    paintPanelBackground(this.root, config);
    this.root.style.textAlign = config.textAlign;
    this.content.style.justifySelf = config.textAlign;
    this.root.style.width = config.width + "px";
    this.root.style.height = config.height + "px";
    const padX = Math.min(config.paddingX, (config.width - 40) / 2);
    const padY = Math.min(config.paddingY, (config.height - 24) / 2);
    this.root.style.padding = padY + "px " + padX + "px";
    this.root.style.borderRadius = config.cornerRadius + "px";
    this.innerHeight = config.height - 2 * padY;
    this.innerWidth = config.width - 2 * padX;
    this.eyebrow.style.color = config.accentColor;
    this.title.style.color = config.textColor;
    this.subtitle.style.color = config.mutedColor;
    this.subtitle.style.textDecoration = config.subtitleUnderline ? "underline" : "none";
    this.subtitle.style.marginTop = config.lineGap + "px";
    this.title.style.letterSpacing = config.letterSpacing + "px";
    this.title.style.fontWeight = config.titleWeight;
    this.subtitle.style.fontWeight = config.subtitleWeight;
    const font = name => loadedFonts.has(name) ? loadedFonts.get(name) + ', "Segoe UI", sans-serif' : "inherit";
    this.title.style.fontFamily = font(config.titleFont);
    this.subtitle.style.fontFamily = font(config.separateSubtitleFont ? config.subtitleFont : config.titleFont);
  }

  show(item) {
    const src = item?.icon && this.iconSource(item.icon, this.config.fontRevision);
    const isVideo = /\.webm$/i.test(item?.icon || "");
    this.media = isVideo ? this.iconVideo : this.icon;
    if (src !== this.currentIcon) {
      this.currentIcon = src;
      this.iconFrame.hidden = this.icon.hidden = this.iconVideo.hidden = true;
      if (this.iconVideo.hasAttribute("src")) {
        this.iconVideo.pause();
        this.iconVideo.removeAttribute("src");
        this.iconVideo.load();
      }
      this.icon.removeAttribute("src");
      if (src) this.media.src = src;
    }
    if (src && isVideo) this.iconVideo.play().catch(() => {});
    const mode = isVideo ? "original" : item?.iconMode || this.config.iconMode;
    let tint = "";
    if (mode === "title") tint = this.config.textColor;
    if (mode === "custom") tint = item?.iconMode && item.iconColor || this.config.iconColor;
    this.iconFrame.style.backgroundColor = tint;
    this.iconFrame.style.maskImage = src && tint ? 'url("' + src + '")' : "";
    this.icon.style.opacity = tint ? "0" : "";
    this.iconFrame.style.marginRight = (item?.iconGap ?? this.config.iconGap) + "px";
    this.media.style.height = Math.min(56, this.innerHeight) + "px";
    this.media.style.maxWidth = Math.floor(this.innerWidth * 0.3) + "px";
    this.eyebrow.textContent = item ? this.config.eyebrow.trim() : "";
    this.title.textContent = item?.title || "";
    this.subtitle.textContent = item?.subtitle?.trim() || "";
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
    const tooHigh = () => this.copy.offsetHeight > this.innerHeight;
    if (autoFit) {
      while (tooHigh() && Math.max(...sizes) > 8) {
        const i = sizes[0] >= sizes[1] ? 0 : 1;
        lines[i].style.fontSize = --sizes[i] + "px";
      }
    }
    this.root.dataset.clipped = String(tooHigh() || [...this.copy.children].some(overflow));
    this.centerSingleTitle();
  }

  centerSingleTitle() {
    const line = this.title;
    line.style.top = "";
    if (!this.measure || !line.textContent || this.subtitle.textContent || this.eyebrow.textContent) return;

    // Measure ink relative to the actual DOM baseline, after fitting the font.
    const style = getComputedStyle(line);
    this.measure.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
    const metrics = this.measure.measureText(line.textContent);
    line.append(this.baseline);
    const baseline = this.baseline.offsetTop;
    this.baseline.remove();
    const center = baseline + (metrics.actualBoundingBoxDescent - metrics.actualBoundingBoxAscent) / 2;
    line.style.top = Math.round(line.offsetHeight / 2 - center) + "px";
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
    this.configure(nextConfig);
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
    if (this.config.animation === "none") return done();
    this.effect = animateContent(this.content, this.config, entering, event => {
      if (event.target === this.effect) done();
    });
  }
}
