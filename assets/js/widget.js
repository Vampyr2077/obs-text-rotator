"use strict";

const player = new Rotator(document.getElementById("widget"), scaleToSource);

// Keep layout units independent of the OBS browser's render resolution.
function scaleToSource() {
  if (!player.config) return;
  const { width, height } = player.config;
  const zoom = Math.min(window.innerWidth / width, window.innerHeight / height);
  if (zoom > 0 && Number(player.root.style.zoom) !== zoom) {
    player.root.style.zoom = String(zoom);
    player.fit();
  }
}
window.addEventListener("resize", scaleToSource);
let latestConfig;
let visible = true;
let pollTimer;
let request;
let fontRevision = null;

async function refreshWidget() {
  clearTimeout(pollTimer);
  request?.abort();
  const controller = new AbortController();
  request = controller;
  try {
    const response = await fetch("data/config.json", { cache: "no-store", signal: controller.signal });
    if (!response.ok) throw Error("HTTP " + response.status);
    const config = RotatorConfig.normalize(await response.json());
    if (controller.signal.aborted) return;
    if (JSON.stringify(config) !== JSON.stringify(latestConfig)) {
      window.rotatorFontRevision = config.fontRevision;
      const refreshFonts = fontRevision !== null && fontRevision !== config.fontRevision;
      prepareFont(config.titleFont, null, refreshFonts);
      prepareFont(config.subtitleFont, null, refreshFonts);
      fontRevision = config.fontRevision;
      player.updateConfig(config);
      latestConfig = config;
    }
  } catch (error) {
    if (!controller.signal.aborted) console.warn("Не удалось прочитать data/config.json", error);
  } finally {
    if (visible && request === controller) {
      pollTimer = setTimeout(refreshWidget, (latestConfig?.pollSeconds ?? 5) * 1000);
    }
  }
}

window.addEventListener("obsSourceVisibleChanged", event => {
  visible = Boolean(event.detail?.visible ?? event.detail?.isVisible ?? true);
  if (!visible) {
    clearTimeout(pollTimer);
    request?.abort();
    player.stop();
    return;
  }
  if (latestConfig) player.start(latestConfig);
  refreshWidget();
});
refreshWidget();
