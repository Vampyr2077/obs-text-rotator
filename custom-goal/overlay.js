"use strict";

const profileId = document.documentElement.dataset.profile;
const overlay = document.createElement("main");
const style = document.createElement("style");
document.head.append(style);
document.body.append(overlay);
document.body.style.cssText = "padding:0;align-items:center;height:100vh";
let currentConfig;
let currentAppearance;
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
    if (!profile || !(DA_API_BASE ? profile.readKey : profile.file)) {
      overlay.replaceChildren();
      currentConfig = null;
      currentAppearance = null;
      goalFile = null;
      return;
    }
    const appearance = { ...profile.style, titleFont: config.titleFont, fontRevision: config.fontRevision };
    const source = DA_API_BASE ? profile.id + ":" + profile.goalId : profile.file;
    if (goalFile !== source) {
      overlay.replaceChildren();
      currentConfig = null;
    }
    // Keep the last known amount while the server is temporarily unreachable.
    const nextGoal = await loadProfileGoal(profile).catch(error => {
      if (goalFile !== source || !goal) throw error;
      console.warn("Не удалось обновить сумму сбора", error);
      return goal;
    });
    const layout = JSON.stringify([source, appearance]);
    const signature = JSON.stringify([layout, nextGoal]);
    if (signature === currentConfig) return;
    goal = nextGoal;
    goalFile = source;
    if (layout !== currentAppearance) {
      draw(appearance);
      currentAppearance = layout;
    } else {
      overlay.querySelector(".progress-text span").textContent = goal.title;
      overlay.querySelector(".progress-text b").textContent = goalTotal(goal, goal.raised_amount);
    }
    setBarProgress(overlay.querySelector(".progress-fill"), goal.raised_amount / goal.goal_amount * 100);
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
  const svgUrl = name => "data/svg/" + encodeURIComponent(name) + "?v=" + config.fontRevision;
  const svg = config.barShape === "svg" && config.barSvg
    ? svgUrl(config.barSvg) : null;
  const outline = config.barOutlineFile
    ? svgUrl(config.barOutlineFile) : null;
  style.textContent = BAR_BASE_CSS + goalCss(config, font, svg, outline);
  overlay.innerHTML = goalMarkup(config, goal, goal.raised_amount);
  fit();
}

new ResizeObserver(fit).observe(overlay);
window.addEventListener("resize", fit);
refreshStyle();
