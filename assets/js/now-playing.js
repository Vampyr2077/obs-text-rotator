"use strict";

const track = document.getElementById("track");
const transition = new MusicTransition(track);
let musicConfig = RotatorConfig.defaults();
const maxAge = 5000;
let lastState;
let hideTimer;
let musicFont = "";
let fontRevision;

function applyMusicFont() {
  const family = loadedFonts.get(musicFont);
  track.style.fontFamily = family ? family + ', "Segoe UI", sans-serif' : "";
  fitMusicCaption(track);
}

document.addEventListener("rotatorfont", applyMusicFont);
window.addEventListener("resize", () => fitMusicCaption(track));

async function refreshMusicStyle(signal) {
  const response = await fetch("data/config.json", { cache: "no-store", signal });
  if (!response.ok) return;
  const config = RotatorConfig.normalize(await response.json());
  musicConfig = config;
  musicFont = RotatorConfig.musicFontName(config);
  const refresh = fontRevision !== undefined && fontRevision !== config.fontRevision;
  fontRevision = window.rotatorFontRevision = config.fontRevision;
  prepareFont(musicFont, null, refresh);
  applyMusicFont();
  paintMusicCaption(track, config);
}

function seconds(value, min, fallback) {
  return Number.isInteger(value) && value >= min && value <= 60 ? value : fallback;
}

function renderTrack() {
  clearTimeout(hideTimer);
  const now = Date.now();
  const age = now - lastState?.updatedAt;
  const pausedFor = now - lastState?.pausedSince;
  const pauseDelay = seconds(lastState?.pauseSeconds, 0, 10) * 1000;
  const showTrack = lastState?.status === "Playing" ||
    (lastState?.status === "Paused" && pausedFor >= 0 && pausedFor < pauseDelay);
  const title = typeof lastState?.title === "string" ? lastState.title.trim() : "";
  const artist = typeof lastState?.artist === "string" ? lastState.artist.trim() : "";
  const text = showTrack && age >= 0 && age < maxAge && title
    ? [artist, title].filter(Boolean).join(" — ")
    : "";
  const animateHide = lastState?.status === "Paused" && pausedFor >= pauseDelay;
  transition.show(text, musicConfig, { animateHide });
  if (text && lastState.status === "Paused") {
    hideTimer = setTimeout(renderTrack, pauseDelay - pausedFor);
  }
}

async function refreshTrack() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  const styleRequest = refreshMusicStyle(controller.signal).catch(() => {});
  try {
    const response = await fetch("data/now-playing.json", {
      cache: "no-store",
      signal: controller.signal,
    });
    if (response.ok) lastState = await response.json();
  } catch {
    // Keep the last snapshot until it expires.
  } finally {
    await styleRequest;
    clearTimeout(timeout);
    renderTrack();
    setTimeout(refreshTrack, seconds(lastState?.syncSeconds, 1, 1) * 1000);
  }
}

refreshTrack();
