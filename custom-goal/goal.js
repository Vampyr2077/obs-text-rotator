"use strict";

async function loadGoal(source) {
  const response = source instanceof File ? source : await fetch(source, { cache: "no-store" });
  if (response instanceof Response && !response.ok) throw Error("HTTP " + response.status);
  return validateGoal(JSON.parse(await response.text()).data);
}

function validateGoal(data) {
  if (!Number.isFinite(data?.goal_amount) || data.goal_amount <= 0 ||
      !Number.isFinite(data.raised_amount) || data.raised_amount < 0 ||
      typeof data.title !== "string" || typeof data.currency !== "string") {
    throw Error("Некорректные данные сбора");
  }
  return data;
}

function loadProfileGoal(profile) {
  return loadGoal("custom-goal/" + encodeURIComponent(profile.file));
}

const BAR_TREE = [[50,0],[68,28],[58,28],[78,52],[64,52],[92,80],[58,80],[58,100],[42,100],[42,80],[8,80],[36,52],[22,52],[42,28],[32,28]];
// Высокая немецкая пивная кружка: широкая кромка, тяжёлое дно и большая ручка.
const BAR_MUG = [[18,0],[68,0],[72,3],[72,24],[81,24],[91,27],[97,34],[100,42],[100,58],[97,66],[91,73],[81,76],[72,76],[72,96],[68,100],[18,100],[14,96],[14,4]];
function barSelector(value, fallback) {
  const text = String(value || "").trim();
  return text && !/[{};<>\\]/.test(text) ? text : fallback;
}
function barPolygon(rotated) {
  return "polygon(" + BAR_TREE.map(([x,y]) => rotated ? (100-y)+"% "+x+"%" : x+"% "+y+"%").join(", ") + ")";
}
function barMugPolygon(rotated) {
  return "polygon(" + BAR_MUG.map(([x,y]) => rotated ? (100-y)+"% "+x+"%" : x+"% "+y+"%").join(", ") + ")";
}
function buildBarCss(c, font, svg) {
  const track = barSelector(c.barTrackSel, ".progress-track");
  const fill = barSelector(c.barFillSel, ".progress-fill");
  const text = barSelector(c.barTextSel, ".progress-text");
  const vertical = c.barFill === "vertical";
  const tree = c.barShape === "tree";
  const mug = c.barShape === "mug";
  const radius = tree || mug || c.barShape === "bar" ? "0" : c.barShape === "pill" ? "9999px" : c.barRadius + "px";
  const system = String(c.barFontFamily || "").trim();
  const family = font ? '"RotatorBarFont", sans-serif' : system ? '"' + system + '", sans-serif' : "";
  const rule = (selector, declarations) => selector + " {\n  " + declarations.map(line => line + " !important;").join("\n  ") + "\n}";
  const lines = [
    "/* Text Rotator · донат-полоска. Вставьте в «Пользовательский CSS» источника OBS. */",
    "body { background-color: rgba(0, 0, 0, 0); margin: 0px auto; overflow: hidden; }",
    ":root { --rt-w: " + c.barWidth + "px; --rt-h: " + c.barHeight + "px; --rt-track: " + c.barTrackColor +
      "; --rt-fill: " + c.barFillColor + "; --rt-fill-end: " + c.barFillEndColor + "; --rt-text: " + c.barTextColor + "; }"
  ];
  if (font) lines.push('@font-face { font-family: "RotatorBarFont"; src: url("' + font.url + '"); }');
  const masked = c.barShape === "svg" && svg;
  const box = vertical && !mug && !masked
    ? ["width: var(--rt-h)", "height: var(--rt-w)", "transform: rotate(-90deg)",
       "margin: calc((var(--rt-h) - var(--rt-w)) / 2) calc((var(--rt-w) - var(--rt-h)) / 2)"]
    : ["width: var(--rt-w)", "height: var(--rt-h)"];
  const trackRules = ["box-sizing: border-box", ...box, "background: var(--rt-track)", "border-radius: " + radius, "overflow: hidden"];
  if (c.barTextInside && !mug) trackRules.push("position: relative");
  if (masked) {
    const mask = 'url("' + svg + '") center / contain no-repeat';
    trackRules.push("position: relative", "border-radius: 0", "mask: " + mask, "-webkit-mask: " + mask);
  }
  else if (tree) trackRules.push("clip-path: " + barPolygon(vertical));
  else if (mug) trackRules.push("position: relative", "clip-path: " + barMugPolygon(false));
  else if (c.barGlow > 0) trackRules.push("box-shadow: 0 0 " + c.barGlow + "px var(--rt-fill)");
  lines.push(rule(track, trackRules));
  const fillRules = ["height: 100%", "background: linear-gradient(90deg, var(--rt-fill), var(--rt-fill-end))", "border-radius: 0"];
  if ((mug || masked) && vertical) {
    const ratio = (c.barHeight / c.barWidth).toFixed(4);
    fillRules.push("position: absolute", "left: 100%", "bottom: 0", "height: var(--rt-w)",
      "transform-origin: bottom left", "transform: rotate(-90deg) scaleX(" + ratio + ")");
  }
  lines.push(rule(fill, fillRules));
  if (mug) {
    const hole = ["left: 79%", "top: 32%", "width: 13%", "height: 36%"];
    lines.push(rule(track + "::after", ["content: \"\"", "position: absolute", ...hole,
      "background: var(--rt-track)", "border-radius: 9999px", "pointer-events: none"]));
  }
  const textRules = ["color: var(--rt-text)"];
  if (family) textRules.push("font-family: " + family);
  if (c.barTextInside) {
    if (mug) textRules.push(
      "position: absolute", "z-index: 2", "left: 17%", "top: 7%", "width: 52%", "height: 86%",
      "display: flex", "flex-direction: column", "align-items: center", "justify-content: center",
      "box-sizing: border-box", "margin: 0", "max-width: none", "padding: 4%",
      "font-size: clamp(8px, 4vw, 22px)", "line-height: 1.12", "text-align: center",
      "white-space: normal", "overflow: hidden", "overflow-wrap: anywhere", "word-break: normal"
    );
    else if (tree) {
      const area = vertical
        ? ["left: 20%", "top: 32%", "width: 22%", "height: 36%"]
        : ["left: 32%", "top: 58%", "width: 36%", "height: 22%"];
      textRules.push("position: absolute", "z-index: 2", ...area,
        "display: flex", "flex-direction: column", "align-items: center", "justify-content: center", "box-sizing: border-box",
        "margin: 0", "max-width: none", "padding: 2%", "font-size: clamp(8px, 2.5vw, 14px)",
        "line-height: 1.1", "white-space: normal", "overflow: hidden", "overflow-wrap: anywhere", "text-align: center");
      if (vertical) textRules.push("transform: rotate(90deg)");
    }
    else {
      textRules.push("position: absolute", "z-index: 2", "inset: 4%", "display: flex", "align-items: center",
        "justify-content: center", "box-sizing: border-box", "margin: 0", "max-width: none", "padding: 2%",
        "font-size: clamp(8px, 3vw, 22px)", "line-height: 1.12", "white-space: normal", "overflow: hidden",
        "overflow-wrap: anywhere", "text-align: center");
      if (vertical) textRules.push("transform: rotate(90deg)");
    }
  }
  if (!c.barTextInside) {
    textRules.push("width: var(--rt-w)",
      "max-width: none", "box-sizing: border-box", "text-align: center", "overflow-wrap: anywhere");
  }
  lines.push(rule(text, textRules));
  return lines.join("\n");
}

const BAR_BASE_CSS = '.progress-text{gap:.4em}.progress>.progress-text b{margin-inline-start:.4em}' +
    ':root{color-scheme:dark}html,body{margin:0}body{display:flex;justify-content:center;align-items:flex-start;padding:24px;font:16px "Segoe UI",sans-serif;color:#fff}' +
    ".progress-track{position:relative;background:#333}.progress-fill{height:100%;background:#888}" +
    ".progress-text{margin-bottom:8px;text-align:center}.progress-track .progress-text{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;margin:0;max-width:none;white-space:nowrap;overflow:hidden}";

function barTemplate(config, title, total) {
  const label = '<div class="progress-text"><span>' + title + '</span><b>' + total + '</b></div>';
  const inside = config.barTextInside;
  return '<div class="progress">' + (inside ? "" : label) +
    '<div class="progress-track"><div class="progress-fill"></div>' + (inside ? label : "") + "</div></div>";
}

function goalCss(config, font, svg) {
  return buildBarCss({
    ...config,
    barTrackSel: ".progress-track",
    barFillSel: ".progress-fill",
    barTextSel: ".progress-text"
  }, font, svg);
}

function goalTotal(goal, amount) {
  const format = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
  const currency = goal.currency === "RUB" ? "₽" : goal.currency;
  return format.format(amount) + " / " + format.format(goal.goal_amount) + " " + currency;
}

function goalMarkup(config, goal, amount) {
  const text = document.createElement("span");
  text.textContent = goal.title;
  const title = text.innerHTML;
  text.textContent = goalTotal(goal, amount);
  return barTemplate(config, title, text.innerHTML);
}
