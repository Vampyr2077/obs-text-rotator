"use strict";

const loadedFonts = new Map();
const loadedFontFaces = new Map();
let fontSequence = 0;
function iconSource(name, revision = 0) {
  return window.rotatorIconURLs?.get(name) || "data/icons/" + encodeURIComponent(name) + "?v=" + revision;
}
function rgbaColor(hex, opacity) {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${opacity})`;
}
function widgetBackground(config) {
  if (!config.backgroundEnabled || config.backgroundType === "none") return "transparent";
  const opacity = config.backgroundOpacity / 100;
  if (opacity <= 0) return "transparent";
  if (config.backgroundType === "solid") return rgbaColor(config.backgroundColor, opacity);
  if (config.backgroundType === "gradient") {
    return `linear-gradient(${config.gradientAngle}deg, ${rgbaColor(config.gradientStartColor, opacity)}, ${rgbaColor(config.gradientEndColor, opacity)})`;
  }
  if (config.backgroundType === "glass") {
    const shine = config.glassShine / 100 * opacity;
    return `linear-gradient(135deg, rgba(255, 255, 255, ${shine}), transparent 58%), ${rgbaColor(config.glassColor, opacity)}`;
  }
  const color = config.fadeColor;
  const clear = rgbaColor(color, 0);
  const solid = rgbaColor(color, opacity);
  const width = config.fadeWidth;
  if (config.fadeDirection === "left") return `linear-gradient(90deg, ${clear}, ${solid} ${width}%, ${solid} 100%)`;
  if (config.fadeDirection === "right") return `linear-gradient(90deg, ${solid} 0%, ${solid} ${100 - width}%, ${clear})`;
  return `linear-gradient(90deg, ${clear}, ${solid} ${width}%, ${solid} ${100 - width}%, ${clear})`;
}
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

function paintSeason(root, layer, season) {
  root.dataset.season = season;
  if (!layer?.replaceChildren) return;
  layer.replaceChildren();
  if (!RotatorConfig.seasonProfiles[season]) return;
  const count = season === "summer" ? 9 : 14;
  for (let i = 0; i < count; i++) {
    const particle = document.createElement("i");
    particle.className = "season-particle";
    particle.style.left = ((i * 47 + 7) % 100) + "%";
    particle.style.animationDelay = "-" + ((i * 1.37) % 8).toFixed(2) + "s";
    particle.style.animationDuration = (7 + (i % 6) * 1.4) + "s";
    const drift = (i % 2 ? 1 : -1) * (12 + (i % 5) * 9);
    const spin = (i % 2 ? 1 : -1) * (260 + (i % 4) * 90);
    particle.style.setProperty("--drift", drift + "px");
    particle.style.setProperty("--reverse-drift", -drift + "px");
    particle.style.setProperty("--spin", spin + "deg");
    particle.style.setProperty("--half-spin", spin / 2 + "deg");
    layer.append(particle);
  }
}

function setIdleMotion(style, speed, strength) {
  const motionRate = speed / 100;
  const intensity = strength / 100;
  const setMotionLength = (name, value) => style.setProperty(name, value + "px");
  style.setProperty("--idle-icon-duration", (4.8 / motionRate) + "s");
  style.setProperty("--idle-title-duration", (5.2 / motionRate) + "s");
  style.setProperty("--idle-subtitle-duration", (4.4 / motionRate) + "s");
  style.setProperty("--idle-subtitle-delay", (-2.2 / motionRate) + "s");
  style.setProperty("--idle-wave-duration", (2.6 / motionRate) + "s");
  style.setProperty("--idle-wave-delay-step", (0.16 / motionRate) + "s");
  style.setProperty("--idle-wave-delay-offset", (1.5 / motionRate) + "s");
  setMotionLength("--idle-icon-shift-negative", -3 * intensity);
  setMotionLength("--idle-icon-shift-positive", 3 * intensity);
  style.setProperty("--idle-icon-tilt-negative", (-3 * intensity) + "deg");
  style.setProperty("--idle-icon-tilt-positive", (3 * intensity) + "deg");
  setMotionLength("--idle-line-x-negative", -2 * intensity);
  setMotionLength("--idle-line-x-positive", 2 * intensity);
  setMotionLength("--idle-line-y-negative", -0.75 * intensity);
  setMotionLength("--idle-line-y-positive", 0.75 * intensity);
  style.setProperty("--idle-letter-shift-negative", (-0.025 * intensity).toFixed(4) + "em");
}

// Splits the track into letters only when needed, so polling does not restart the wave.
function paintMusicWave(caption) {
  const frame = caption.parentElement;
  const line = caption.firstElementChild;
  const text = line.textContent;
  const wave = frame.dataset?.idleMotion === "wave";
  const rate = Number(frame.dataset?.idleRate) || 1;
  const key = wave ? rate + "|" + text : "";
  if (!line.dataset || (line.dataset.wave || "") === key) return;
  line.dataset.wave = key;
  if (!wave) {
    line.textContent = text;
    return;
  }
  line.replaceChildren(...Array.from(new Intl.Segmenter().segment(text), ({ segment }, index) => {
    const span = document.createElement("span");
    span.className = "letter-motion";
    span.textContent = segment;
    span.style.animationDelay = (index * 0.16 - 1.5) / rate + "s";
    return span;
  }));
}

function paintMusicEffects(frame, config) {
  frame.dataset.idleMotion = config.musicIdleMotion;
  frame.dataset.idleRate = config.musicIdleMotionSpeed / 100;
  setIdleMotion(frame.style, config.musicIdleMotionSpeed, config.musicIdleMotionIntensity);
  let layer = frame.querySelector?.(".season-effects");
  if (!layer && frame.prepend) {
    layer = document.createElement("div");
    layer.className = "season-effects";
    layer.setAttribute("aria-hidden", "true");
    frame.prepend(layer);
  }
  if (layer && frame.dataset.season !== config.musicSeasonProfile) paintSeason(frame, layer, config.musicSeasonProfile);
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
  paintMusicEffects(frame, config);
  paintMusicWave(caption);
  fitMusicCaption(caption);
}

function fitMusicCaption(caption) {
  const size = Number(caption.dataset.musicSize);
  if (!size) return;
  const line = caption.firstElementChild;
  caption.style.fontSize = size + "px";
  const height = caption.parentElement?.clientHeight;
  if (height) caption.parentElement.style.setProperty("--season-fall", height + 24 + "px");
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
    delete this.line.dataset.wave;
    this.caption.parentElement.classList.toggle("music-empty", !this.target);
    paintMusicWave(this.caption);
    fitMusicCaption(this.caption);
  }

  enter() {
    this.effect = animateContent(this.caption, this.motion, true, event => {
      if (event.target === this.effect) this.effect = null;
    });
  }
}

class Rotator {
  constructor(root, onChange = () => {}) {
    this.root = root;
    this.onChange = onChange;
    root.classList.add("rotator");
    root.innerHTML = '<div class="season-effects" aria-hidden="true"></div><div class="content"><span class="icon-frame"><img alt="" hidden><video aria-hidden="true" muted loop playsinline hidden></video></span><div class="copy"><div class="eyebrow"></div><div class="headline"></div><div class="subtitle"></div></div></div>';
    this.seasonLayer = root.children?.[0] || root.firstChild;
    this.content = root.children?.[1] || root.firstChild;
    [this.iconFrame, this.copy] = this.content.children;
    this.icon = this.iconFrame.firstChild;
    this.iconVideo = this.iconFrame.querySelector?.("video") || {
      hidden: true, paused: true, style: {}, pause() { this.paused = true; },
      play() { this.paused = false; return Promise.resolve(); }, removeAttribute() {}, load() {}
    };
    this.iconSource = iconSource;
    this.icon.onload = this.icon.onerror = event => {
      this.icon.hidden = event.type === "error";
      this.fit();
      this.root.dispatchEvent(new Event("iconfit"));
    };
    this.iconVideo.onloadeddata = () => {
      this.iconVideo.hidden = false;
      this.iconVideo.play().catch(() => {});
      this.fit();
      this.root.dispatchEvent(new Event("iconfit"));
    };
    this.iconVideo.onerror = () => { this.iconVideo.hidden = true; };
    [this.eyebrow, this.title, this.subtitle] = this.copy.children;
    document.addEventListener("rotatorfont", () => {
      if (!this.config) return;
      const queue = this.queue;
      const index = this.index;
      this.configure(this.config, this.includeDisabled);
      this.queue = queue;
      this.index = index;
      this.root.dataset.idleMotion = this.currentIdleMotion ?? this.config.idleMotion;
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
    this.palette = RotatorConfig.seasonProfiles[config.seasonProfile] || null;
    this.setSeason(config.seasonProfile);
    this.includeDisabled = includeDisabled;
    this.queue = config.items.filter(item => (includeDisabled || item.enabled) && item.title.trim());
    const background = this.palette && !config.seasonBackgroundCustom ? this.palette : config;
    this.root.style.background = widgetBackground(background);
    const edgeOpacity = background.backgroundType === "glass" ? background.glassBorder / 100 : 0;
    this.root.style.setProperty("--panel-edge", edgeOpacity ? `inset 0 0 0 1px rgba(255, 255, 255, ${edgeOpacity})` : "none");
    this.root.style.setProperty("--panel-opacity", "1");
    this.root.style.textAlign = config.textAlign;
    this.root.style.width = config.width + "px";
    this.root.style.height = config.height + "px";
    const padX = Math.min(config.paddingX, Math.max(0, (config.width - 40) / 2));
    const padY = Math.min(config.paddingY, Math.max(0, (config.height - 24) / 2));
    this.root.style.padding = padY + "px " + padX + "px";
    this.innerHeight = config.height - 2 * padY;
    this.innerWidth = config.width - 2 * padX;
    this.contentScale = Math.max(0.5, Math.min(4, config.width / 500, config.height / 90));
    this.root.dataset.idleMotion = config.idleMotion;
    setIdleMotion(this.root.style, config.idleMotionSpeed, config.idleMotionIntensity);
    this.root.style.borderRadius = config.cornerRadius + "px";
    this.root.style.setProperty("--season-fall", (config.height + 24) + "px");
    this.eyebrow.style.color = this.palette?.accentColor || config.accentColor;
    this.title.style.color = this.palette?.textColor || config.textColor;
    this.subtitle.style.color = this.palette?.mutedColor || config.mutedColor;
    this.subtitle.style.textDecoration = config.subtitleUnderline ? "underline" : "none";
    this.title.style.letterSpacing = config.letterSpacing + "px";
    this.title.style.fontWeight = config.titleWeight;
    this.subtitle.style.fontWeight = config.subtitleWeight;
    const font = name => loadedFonts.has(name) ? loadedFonts.get(name) + ', "Segoe UI", sans-serif' : "inherit";
    this.title.style.fontFamily = font(config.titleFont);
    this.subtitle.style.fontFamily = font(config.separateSubtitleFont ? config.subtitleFont : config.titleFont);
  }

  setSeason(season) {
    if (season === this.activeSeason) return;
    this.activeSeason = season;
    paintSeason(this.root, this.seasonLayer, season);
  }

  show(item) {
    const src = item?.icon && this.iconSource(item.icon, this.config.fontRevision);
    const isVideo = Boolean(item?.icon && /\.webm$/i.test(item.icon));
    if (src !== this.currentIcon) {
      this.currentIcon = src;
      this.icon.hidden = true;
      this.iconVideo.hidden = true;
      this.iconVideo.pause();
      if (isVideo && src) {
        this.icon.removeAttribute("src");
        this.iconVideo.src = src;
        this.iconVideo.load();
      } else {
        this.iconVideo.removeAttribute("src");
        this.iconVideo.load();
        if (src) this.icon.src = src;
        else this.icon.removeAttribute("src");
      }
    }
    const mode = item?.iconMode || this.config.iconMode;
    let tint = "";
    if (mode === "title") tint = this.palette?.textColor || this.config.textColor;
    if (mode === "custom") tint = item?.iconMode && item.iconColor || this.palette?.iconColor || this.config.iconColor;
    if (isVideo) tint = ""; // video keeps its own colors
    this.iconFrame.style.backgroundColor = tint;
    this.iconFrame.style.maskImage = src && tint ? 'url("' + src + '")' : "";
    const iconHeight = Math.min(56 * this.contentScale, this.innerHeight - 6);
    this.iconFrame.style.height = iconHeight + "px";
    this.icon.style.opacity = tint ? "0" : "";
    this.iconVideo.style.opacity = "";
    this.iconFrame.style.marginRight = ((item?.iconGap ?? this.config.iconGap) * this.contentScale) + "px";
    for (const media of [this.icon, this.iconVideo]) {
      media.style.height = iconHeight + "px";
      media.style.maxWidth = Math.floor(this.innerWidth * 0.3) + "px";
    }
    this.currentIdleMotion = item?.idleMotion ?? this.config.idleMotion;
    this.root.dataset.idleMotion = this.currentIdleMotion;
    this.eyebrow.style.fontSize = (12 * this.contentScale) + "px";
    this.eyebrow.style.letterSpacing = this.contentScale + "px";
    this.eyebrow.textContent = item ? this.config.eyebrow.trim() : "";
    this.setTitle(item?.title || "");
    this.subtitle.textContent = item?.subtitle || "";
    this.subtitle.style.marginTop = (this.config.lineGap * this.contentScale) + "px";
    this.fit();
    this.onChange(item);
  }

  setTitle(text) {
    if (this.currentIdleMotion !== "wave") {
      this.title.textContent = text;
      return;
    }
    const parts = typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), part => part.segment)
      : Array.from(text);
    this.title.replaceChildren(...parts.map((character, index) => {
      const span = document.createElement("span");
      span.className = "letter-motion";
      span.textContent = character;
      const motionRate = this.config.idleMotionSpeed / 100;
      span.style.animationDelay = ((index * 0.16 - 1.5) / motionRate) + "s";
      return span;
    }));
  }

  fit() {
    if (!this.config) return;
    const { titleSize, subtitleSize, autoFit } = this.config;
    const lines = [this.title, this.subtitle];
    const sizes = [titleSize * this.contentScale, subtitleSize * this.contentScale];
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
    this.effect = this.content.animate(entering ? frames : frames.reverse(), { duration: motionDurationMs, easing: "ease" });
    this.effect.onfinish = event => {
      if (event.target === this.effect) done();
    };
  }
}
