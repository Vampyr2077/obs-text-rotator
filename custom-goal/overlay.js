"use strict";

const profileId = document.documentElement.dataset.profile;
const overlay = document.createElement("main");
const style = document.createElement("style");
document.head.append(style);
document.body.append(overlay);
document.body.style.cssText = "padding:0;align-items:center;height:100vh";
let currentConfig;
let goal;
let goalFile;

function fit() {
  if (!overlay.offsetWidth || !overlay.offsetHeight) return;
  const scale = Math.min(1, innerWidth / overlay.offsetWidth, innerHeight / overlay.offsetHeight);
  overlay.style.transform = "scale(" + scale + ")";
}

async function refreshStyle() {
  try {
    let config;
    try {
      const response = await fetch("data/config.json", { cache: "no-store" });
      if (!response.ok) throw Error("HTTP " + response.status);
      config = RotatorConfig.normalize(await response.json());
    } catch (error) {
      if (currentConfig) throw error;
      config = RotatorConfig.defaults();
    }
    const profile = config.barProfiles.find(item => item.id === profileId);
    if (!profile) {
      overlay.replaceChildren();
      currentConfig = null;
      return;
    }
    const appearance = { ...profile.style, titleFont: config.titleFont, fontRevision: config.fontRevision };
    const source = profile.file;
    const signature = JSON.stringify([source, appearance]);
    if (signature === currentConfig) return;
    if (goalFile !== source) {
      overlay.replaceChildren();
      currentConfig = null;
      goal = await loadProfileGoal(profile);
      goalFile = source;
    }
    draw(appearance);
    currentConfig = signature;
  } catch (error) {
    console.warn("Не удалось обновить профиль полоски", error);
  } finally {
    setTimeout(refreshStyle, 5000);
  }
}

function draw(config) {
  const font = config.barEmbedFont && config.titleFont
    ? { url: "data/fonts/" + encodeURIComponent(config.titleFont) + "?v=" + config.fontRevision }
    : null;
  const svg = config.barShape === "svg" && config.barSvg
    ? "data/svg/" + encodeURIComponent(config.barSvg) + "?v=4" : null;
  const outline = config.barOutlineFile ? "data/svg/" + encodeURIComponent(config.barOutlineFile) : null;
  style.textContent = BAR_BASE_CSS + goalCss(config, font, svg, outline);
  overlay.innerHTML = goalMarkup(config, goal, goal.raised_amount);
  setBarProgress(overlay.querySelector(".progress-fill"), goal.raised_amount / goal.goal_amount * 100);
  fit();
}

new ResizeObserver(fit).observe(overlay);
window.addEventListener("resize", fit);
refreshStyle();
